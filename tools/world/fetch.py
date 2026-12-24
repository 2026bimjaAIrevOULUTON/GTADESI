"""Download the open map data the world is built from. No account or API key.

    python tools/world/fetch.py --cache .world-cache

Source: Overture Maps Foundation (mostly OpenStreetMap), ODbL 1.0, plus the
public AWS Terrain Tiles for ground height. See world/ATTRIBUTION.md.
"""
import argparse, io, os, urllib.request
import numpy as np
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq
from PIL import Image

from area import BBOX, PLACES_BBOX, RELEASE, TERRAIN_ZOOM, terrain_tiles

COLUMNS = {
    "segment": ["names", "subtype", "class", "road_flags", "rail_flags", "level_rules", "width_rules", "geometry"],
    "water": ["subtype", "class", "geometry"],
    "land_use": ["names", "subtype", "class", "geometry"],
    "land": ["subtype", "class", "geometry"],
    "infrastructure": ["names", "subtype", "class", "geometry"],
    "place": ["basic_category", "confidence", "geometry"],
    "building": ["height", "num_floors", "is_underground", "subtype", "class", "geometry"],
}
THEME = {"segment": "transportation", "building": "buildings", "place": "places"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=".world-cache")
    cache = ap.parse_args().cache
    os.makedirs(cache, exist_ok=True)
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
    f = lambda k: pc.field("bbox", k)
    west, south, east, north = BBOX
    inside = (f("xmin") < east) & (f("xmax") > west) & (f("ymin") < north) & (f("ymax") > south)
    for kind, cols in COLUMNS.items():
        path = f"overturemaps-us-west-2/release/{RELEASE}/theme={THEME.get(kind, 'base')}/type={kind}/"
        where = inside
        if kind == "place":                 # shop points are only used round Noida, to find shopping streets
            w, so, e, n = PLACES_BBOX
            where = (f("xmin") > w) & (f("xmax") < e) & (f("ymin") > so) & (f("ymax") < n)
        table = ds.dataset(path, filesystem=s3).to_table(columns=cols, filter=where)
        pq.write_table(table, os.path.join(cache, f"raw_{kind}.parquet"), compression="zstd")
        print(f"{kind}: {table.num_rows}", flush=True)

    xs, ys = terrain_tiles()
    rows = []
    for y in ys:
        row = []
        for x in xs:
            url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{TERRAIN_ZOOM}/{x}/{y}.png"
            with urllib.request.urlopen(url) as r:
                a = np.asarray(Image.open(io.BytesIO(r.read())).convert("RGB")).astype(float)
            row.append(a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768)
        rows.append(np.hstack(row))
    np.save(os.path.join(cache, "dem.npy"), np.vstack(rows))
    print("terrain ok")


if __name__ == "__main__":
    main()
