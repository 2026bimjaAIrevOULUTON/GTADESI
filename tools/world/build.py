"""Turn the downloaded map data into small game tiles.

    python tools/world/build.py --cache .world-cache --out world/data

Geometry stays minimal on purpose: most buildings are one rotated box, and the
look comes from textures. Real footprints, roads, water and parks; heights and
building types are estimated wherever the map does not record them (see
guess_buildings), because only about 1 in 200 NCR buildings has a height.
"""
import argparse, base64, json, math, os, shutil, struct, zlib
from collections import defaultdict

import numpy as np
import pyarrow.parquet as pq
import shapely
from scipy.ndimage import gaussian_filter, map_coordinates
from shapely import STRtree

import landmarks
import sector76
from area import BBOX, REGION, RELEASE, TERRAIN_STEP, TILE, to_lonlat, to_xz, terrain_pixel

# road class -> (id, full width, narrowest width, colliding buildings are cut back to this half width)
ROADS = {
    "motorway": (0, 15.0, 11.0), "trunk": (1, 14.0, 10.5), "primary": (2, 12.0, 9.0),
    "secondary": (3, 10.5, 7.5), "tertiary": (4, 8.5, 6.0), "unclassified": (5, 6.5, 4.5),
    "residential": (6, 6.0, 3.6), "unknown": (6, 6.0, 3.6), "living_street": (7, 5.0, 3.4),
    "service": (8, 5.0, 3.4), "pedestrian": (9, 5.0, 3.0), "track": (10, 4.0, 3.0),
    "path": (11, 2.4, 1.2), "footway": (11, 2.4, 1.2),
}
METRO, RAILWAY = 20, 21
BRIDGE, LINK = 1, 2
AREAS = {"park": 0, "grass": 1, "wood": 2, "farm": 3, "water": 4, "paved": 5, "sand": 6, "pitch": 7, "garden": 8, "court": 9}
HOUSE, TOWER, OFFICE, RETAIL, SHED, CIVIC, TEMPLE, DENSE, WALL, SOCIETY, MALL, LUXE, ARCADE = range(13)
SHOP = 0x40       # ground floor is shops
SIGNAL, LAMP, BUS_STOP, PYLON = range(4)


AROUND, AT = None, (0, 0)


def load(cache, kind):
    t = pq.read_table(os.path.join(cache, f"raw_{kind}.parquet"))
    g = shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))
    if AROUND:
        w, n = to_lonlat(AT[0] - AROUND, AT[1] - AROUND); e, s = to_lonlat(AT[0] + AROUND, AT[1] + AROUND)
        near = shapely.intersects(g, shapely.box(w, s, e, n))
        t, g = t.filter(near), g[near]
    g = shapely.transform(g, lambda c: np.column_stack(to_xz(c[:, 0], c[:, 1])))
    return t, g


def flags(col):
    return [set(v for r in (x or []) for v in (r["values"] or [])) for x in col.to_pylist()]


def names(col):
    return [(x or {}).get("primary") for x in col.to_pylist()]


# ---------------------------------------------------------------- roads

def read_roads(cache):
    t, g = load(cache, "segment")
    cls, sub = t["class"].to_pylist(), t["subtype"].to_pylist()
    rf, lf, nm = flags(t["road_flags"]), flags(t["rail_flags"]), names(t["names"])
    lv = [max([r["value"] or 0 for r in x]) if x else 0 for x in t["level_rules"].to_pylist()]
    roads, rails = [], []
    for i in range(len(g)):
        if sub[i] == "road":
            if cls[i] not in ROADS or rf[i] & {"is_tunnel", "is_under_construction", "is_indoor", "is_abandoned"} or lv[i] < 0:
                continue
            k, w, lo = ROADS[cls[i]]
            fl = (BRIDGE if "is_bridge" in rf[i] else 0) | (LINK if "is_link" in rf[i] else 0)
            if fl & LINK:
                w, lo = min(w, 7.0), min(lo, 5.0)
            roads.append((g[i], k, w, lo, fl, nm[i]))
        elif sub[i] == "rail":
            if lf[i] & {"is_tunnel", "is_under_construction", "is_disused", "is_abandoned"} or lv[i] < 0:
                continue
            up = "is_bridge" in lf[i]
            if cls[i] == "subway" and not up:
                continue            # underground metro
            rails.append((g[i], METRO if up else RAILWAY, 9.0 if up else 3.4, 0, BRIDGE if up else 0, nm[i]))
    return roads, rails


# ------------------------------------------------------------ buildings

def guess_buildings(cache, g, t, roads):
    """Kind and height for each building: tags first, then land use, size and place."""
    n = len(g)
    c = shapely.centroid(g)
    x, z = shapely.get_x(c), shapely.get_y(c)
    lon, lat = to_lonlat(x, z)
    area = shapely.area(g)
    h01 = ((np.round(x * 10).astype(np.int64) * 73856093 ^ np.round(z * 10).astype(np.int64) * 19349663) % 1000) / 1000.0

    lu, lg = load(cache, "land_use")
    lsub, lcls, lname = lu["subtype"].to_pylist(), lu["class"].to_pylist(), names(lu["names"])
    zone, named = np.full(n, "", dtype=object), np.zeros(n, bool)
    poly = shapely.get_dimensions(lg) == 2
    order = np.argsort(-shapely.area(lg))           # small zones win
    order = order[poly[order]]
    bi, li = STRtree(lg[order]).query(c, predicate="within")
    s = np.argsort(li, kind="stable")
    zone[bi[s]] = np.array(lsub, dtype=object)[order][li[s]]
    is_home = np.array([k == "residential" for k in lsub])[order][li[s]]
    zcls = np.full(n, "", dtype=object)
    zcls[bi[s]] = np.array([k or "" for k in lcls], dtype=object)[order][li[s]]
    compound = np.array([bool(v) for v in lname])[order][li[s]] & is_home & (shapely.area(lg)[order][li[s]] < 250000)
    named[bi[s]] = compound

    cls = np.array([v or "" for v in t["class"].to_pylist()], dtype=object)
    sub = np.array([v or "" for v in t["subtype"].to_pylist()], dtype=object)
    new_town = (lon > 77.30) & (lat < 28.70) | (lat < 28.505) & (lon < 77.115)       # Noida, Greater Noida West, Gurgaon
    kind = np.full(n, HOUSE)
    kind[area < 55] = DENSE
    kind[np.isin(zone, ["education", "medical", "military"])] = CIVIC
    kind[np.isin(zcls, ["industrial", "works"])] = SHED
    kind[(zcls == "retail")] = RETAIL
    kind[(zcls == "commercial") & (area > 120)] = OFFICE
    slab = new_town & (area > 330) & (area < 2600) & np.isin(kind, [HOUSE])
    kind[slab & (named | (zone == "residential") | (lon > 77.37))] = TOWER
    kind[(area > 2600) & (kind == HOUSE)] = SHED
    for v, k in (("apartments", TOWER), ("commercial", OFFICE), ("office", OFFICE), ("retail", RETAIL), ("industrial", SHED),
                 ("warehouse", SHED), ("school", CIVIC), ("college", CIVIC), ("hospital", CIVIC), ("university", CIVIC), ("house", HOUSE)):
        kind[cls == v] = k
    for v, k in (("religious", TEMPLE), ("education", CIVIC), ("medical", CIVIC), ("civic", CIVIC)):
        kind[sub == v] = k

    r = h01
    fl = np.select(
        [kind == HOUSE, kind == DENSE, kind == TOWER, kind == OFFICE, kind == RETAIL, kind == SHED, kind == CIVIC, kind == TEMPLE],
        [np.where(area < 90, 2, 3) + (r > .45) + (r > .92), 1 + (r > .3) + (r > .75),
         np.where(new_town, np.where(area > 330, 14 + np.floor(r * 11), 4), 4 + np.floor(r * 3)),
         np.where(area > 900, 7 + np.floor(r * 9), 3 + np.floor(r * 3)) + np.where(new_town & (area > 1200), 5, 0),
         2 + (r > .4) + (r > .85), 2 + (r > .7), 3 + (r > .5), 2 + (r > .7)]).astype(float)
    tagged = np.array([v or 0 for v in t["num_floors"].to_pylist()], float)
    fl = np.where((tagged > 0) & (tagged < 90), tagged, fl)
    h = fl * 3.2 + 0.6
    th = np.array([v or 0 for v in t["height"].to_pylist()], float)
    h = np.where((th > 2) & (th < 330), th, h)

    big = [q[0] for q in roads if q[1] <= 4]
    near = np.zeros(n, bool)
    near[np.unique(STRtree(big).query(g, predicate="dwithin", distance=16)[0])] = True
    shop = (near & np.isin(kind, [HOUSE, DENSE, OFFICE]) & (r < .8)) | (kind == RETAIL) | (np.isin(kind, [HOUSE, DENSE]) & (r > .93))
    return kind | np.where(shop, SHOP, 0), np.clip(np.round(h), 3, 255).astype(int), (tagged > 0) | (th > 2)


def find_compounds(cache, g, t):
    """Gated societies: residential areas with several mapped apartment blocks."""
    lu, lg = load(cache, "land_use")
    lg = np.array([shapely.Polygon(q.exterior) if q.geom_type == "Polygon" else q for q in shapely.make_valid(lg)], dtype=object)
    home = np.array([k == "residential" for k in lu["subtype"].to_pylist()]) & (shapely.get_dimensions(lg) == 2) & (shapely.area(lg) < 300000)
    lg = lg[home]
    flat = np.array([v == "apartments" for v in t["class"].to_pylist()])
    c = shapely.centroid(g)
    ci, li = STRtree(lg).query(c, predicate="within")
    n = np.bincount(li[flat[ci]], minlength=len(lg))
    return lg, n >= 2, ci, li, flat


def settle_compounds(comp, g, t, kind, height, known):
    """Inside a society: untagged towers copy the mapped height next to them, and the tiny
    machine-traced shapes (parked cars, shades, trees) are dropped."""
    lg, gated, ci, li, flat = comp
    keep = np.ones(len(g), bool)
    area = shapely.area(g)
    for k in np.where(gated)[0]:
        m = ci[li == k]
        tall = m[known[m] & (height[m] >= 15)]
        if len(tall):
            f = m[flat[m] & ~known[m]]
            height[f] = int(np.median(height[tall]))
        keep[m[~flat[m] & (area[m] < 260) & ~known[m]]] = False
    return keep


def walls(comp, roads, g):
    """Boundary walls with an opening and posts wherever a road goes through."""
    lg, gated, *_ = comp
    lines = np.array([r[0] for r in roads], dtype=object)
    wide = [max(r[2], 6) if r[1] < 11 else 3 for r in roads]
    tree, blocks = STRtree(lines), STRtree(g)
    out = []
    for q in lg[gated]:
        for ring in (shapely.get_exterior_ring(p) for p in shapely.get_parts(q)):
            ring = shapely.simplify(ring, 1.0)
            cut = [shapely.buffer(lines[i], wide[i] / 2 + 0.8, cap_style="flat") for i in tree.query(ring, predicate="intersects")]
            hits = [shapely.buffer(g[i], 0.3) for i in blocks.query(ring, predicate="intersects")]
            rest = shapely.difference(ring, shapely.union_all(cut + hits)) if cut or hits else ring
            road_cut = shapely.union_all(cut) if cut else None
            for ln in shapely.get_parts(shapely.line_merge(rest)) if rest.geom_type != "LineString" else [rest]:
                co = shapely.get_coordinates(ln)
                if len(co) < 2:
                    continue
                for a, b in zip(co[:-1], co[1:]):
                    d = math.hypot(*(b - a))
                    for i in range(max(1, math.ceil(d / 30))):
                        n = max(1, math.ceil(d / 30))
                        out.append((a + (b - a) * i / n, a + (b - a) * (i + 1) / n, 0.25, 2))
                if road_cut is not None:
                    for e in (co[0], co[-1]):
                        if road_cut.distance(shapely.Point(e)) < 0.1:
                            out.append((e - (0.4, 0), e + (0.4, 0), 0.8, 4))
    return out


def cut_for_roads(g, roads):
    """Real footprints are often traced over the lane. Trim them so every road is drivable,
    then let each lane be as wide as the gap between buildings allows."""
    lines = np.array([r[0] for r in roads], dtype=object)
    half = np.array([r[3] / 2 for r in roads])
    core = shapely.buffer(lines, half, quad_segs=2)
    ri, bi = STRtree(g).query(core, predicate="intersects")
    hit = defaultdict(list)
    for a, b in zip(ri, bi):
        hit[b].append(a)
    g, keep, cut = g.copy(), np.ones(len(g), bool), 0
    for b, rs in hit.items():
        d = shapely.difference(g[b], shapely.union_all(core[rs]))
        parts = shapely.get_parts(d)
        parts = parts[shapely.get_dimensions(parts) == 2]
        if not len(parts):
            keep[b] = False
            continue
        p = max(parts, key=shapely.area)
        if shapely.area(p) < 22:
            keep[b] = False
        else:
            big = [q for q in parts if shapely.area(q) >= 90]       # a road through an archway leaves two blocks
            g[b] = shapely.MultiPolygon(big) if len(big) > 1 else p
            cut += 1
    print(f"trimmed {cut} buildings and removed {int((~keep).sum())} that sat on roads")
    idx = np.where(keep)[0]
    tree = STRtree(g[idx])
    q, d = tree.query_nearest(lines, max_distance=9, return_distance=True, all_matches=False)
    width = np.array([r[2] for r in roads])
    gap = np.full(len(roads), 99.0)
    gap[q[0]] = d
    width = np.clip(np.minimum(width, gap * 2), half * 2, width)
    return g, keep, width


# --------------------------------------------------------------- output

def dm(a):
    """Metres to whole decimetres, the unit every tile coordinate is stored in."""
    return np.round(np.asarray(a, float) * 10).astype(np.int64)


def planes(a):
    """16-bit values as all low bytes, then all high bytes: compresses much better."""
    a = np.asarray(a, np.int64).ravel() & 0xFFFF
    return (a & 255).astype("u1").tobytes() + (a >> 8).astype("u1").tobytes()


def tile_bytes(t):
    """Layout is read back by decodeTile in world/loader.js. Keep the two in step."""
    out = []
    w = out.append
    count = lambda v: w(struct.pack("<H", len(v)))
    R = sorted(t["rects"])
    count(R)
    if R:
        a = np.array(R, float)
        w(planes(np.diff(dm(a[:, 0]).clip(0, 5000), prepend=0))); w(planes(dm(a[:, 1]).clip(0, 5000)))
        w(planes(dm(a[:, 2]).clip(1, 65535))); w(planes(dm(a[:, 3]).clip(1, 65535)))
        for k in (4, 5, 6):
            w(a[:, k].astype("u1").tobytes())
    count(t["polys"])
    for cx, cz, pts, h, k in t["polys"]:
        w(struct.pack("<HHBBB", *dm([cx, cz]).clip(0, 5000), h, k, len(pts)))
        w(planes(dm(pts).clip(-32768, 32767)))
    count(t["roads"])
    for k, fl, wd, nm, pts in t["roads"]:
        w(struct.pack("<BBBHB", k, fl, int(round(wd * 10)), nm, len(pts)))
    if t["roads"]:
        q = np.vstack([np.diff(dm(r[4]).clip(0, 5000), axis=0, prepend=0) for r in t["roads"]])
        w(planes(q[:, 0])); w(planes(q[:, 1]))
    count(t["junctions"])
    if t["junctions"]:
        j = np.array(t["junctions"])
        w(planes(dm(j[:, :2]))); w(dm(j[:, 2]).astype("u1").tobytes())
    count(t["areas"])
    for k, tri in t["areas"]:
        w(struct.pack("<BH", k, len(tri) // 3)); w(planes(dm(tri).clip(0, 5000)))
    count(t["props"])
    for k, x, z in t["props"]:
        w(struct.pack("<BHH", k, *dm([x, z])))
    return b"".join(out)


def split_lines(lines):
    """Clip lines to tiles: yields (source index, tx, tz, points)."""
    for i, ln in enumerate(lines):
        x0, z0, x1, z1 = ln.bounds
        a, b, c, d = (math.floor(v / TILE) for v in (x0, x1, z0, z1))
        for tx in range(a, b + 1):
            for tz in range(c, d + 1):
                q = ln if a == b and c == d else shapely.clip_by_rect(ln, tx * TILE, tz * TILE, (tx + 1) * TILE, (tz + 1) * TILE)
                for p in shapely.get_parts(q):
                    if p.geom_type == "LineString" and p.length > .5:
                        co = shapely.get_coordinates(p) - (tx * TILE, tz * TILE)
                        for s in range(0, len(co) - 1, 250):
                            yield i, tx, tz, co[s:s + 251]


def read_stations(cache, rails):
    """Elevated metro stations, turned to follow their track."""
    t, g = load(cache, "infrastructure")
    up = [r for r in rails if r[1] == METRO]
    out = []
    for q, c, n in zip(g, t["class"].to_pylist(), names(t["names"])):
        if c != "subway_station" or not up:
            continue
        p = q.centroid
        r = min(up, key=lambda k: k[0].distance(p))
        if r[0].distance(p) > 25 or any(math.hypot(p.x - o["x"], p.y - o["z"]) < 200 for o in out):
            continue
        at = r[0].project(p)
        a, b = r[0].interpolate(max(0, at - 20)), r[0].interpolate(min(r[0].length, at + 20))
        out.append({"name": n or "Metro", "x": round(p.x, 1), "z": round(p.y, 1), "heading": round(math.atan2(b.x - a.x, b.y - a.y), 3)})
    return out


def split_towers(q):
    """Cut a block of joined towers across its length, folding slivers into a neighbour."""
    env = shapely.get_coordinates(shapely.oriented_envelope(q))
    o, u, v = env[0], env[1] - env[0], env[3] - env[0]
    nu, nv = (max(1, round(math.hypot(*e) / sector76.TOWER_LENGTH)) for e in (u, v))
    parts = []
    for i in range(nu):
        for j in range(nv):
            cell = shapely.Polygon([o + u * a / nu + v * b / nv for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))])
            parts += [p for p in shapely.get_parts(shapely.intersection(q, cell)) if p.geom_type == "Polygon" and p.area > 1]
    while len(parts) > 1:
        s = min(parts, key=lambda p: p.area)
        if s.area >= 420:
            break
        rest = [p for p in parts if p is not s]
        n = max(rest, key=lambda p: shapely.intersection(p, s).length)
        m = shapely.union_all([n, s], grid_size=0.01)
        if m.geom_type != "Polygon":
            break
        parts = [p for p in rest if p is not n] + [m]
    return parts


def mark_shops(cache, g, kind, height):
    """Buildings that hold several listed shops get shopfronts. Only counts are used, never names."""
    path = os.path.join(cache, "raw_place.parquet")
    if not os.path.exists(path):
        return
    t = pq.read_table(path)
    p = shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))
    p = shapely.points(*to_xz(shapely.get_x(p), shapely.get_y(p)))
    at, dist = shapely.STRtree(g).query_nearest(p, max_distance=8, return_distance=True, all_matches=False)
    n = np.bincount(at[1], minlength=len(g))
    area = shapely.area(g)
    low = np.isin(kind & 15, (HOUSE, DENSE)) & (n >= 2) & (height < 20)
    kind[low] = kind[low] & 15 | SHOP
    big = np.isin(kind & 15, (OFFICE, RETAIL)) & (n >= 3) & (area < 9000)
    kind[big] |= SHOP
    print(int(low.sum() + big.sum()), "buildings with listed shops")


def wall_board(q, x, z, w, h, y):
    """Lay a board flat on the wall of q nearest to x, z. Returns centre, height and heading."""
    co = shapely.get_coordinates(shapely.orient_polygons(q, exterior_cw=False))
    best = None
    for a, b in zip(co[:-1], co[1:]):
        l = math.hypot(*(b - a))
        if l < min(w, 10):
            continue
        u = (b - a) / l
        s = min(max((np.array([x, z]) - a) @ u, w / 2), max(l - w / 2, w / 2))
        p = a + u * s
        d = math.hypot(x - p[0], z - p[1])
        if best is None or d < best[0]:
            nx, nz = u[1], -u[0]
            best = d, p[0] + nx * .35, p[1] + nz * .35, math.atan2(nx, nz)
    if best is None:
        return None
    return {"x": round(best[1], 1), "z": round(best[2], 1), "y": y, "w": w, "h": h, "heading": round(best[3], 3)}


def landmark_signs(shape, market):
    """Boards for the famous places. shape maps a key to the outline that was written to the tiles,
    market lists the outlines of the Sector 76 shop rows."""
    signs = []
    for key, sector, x, z, kind, h, front in landmarks.PLACES:
        if key not in shape or front is None:
            continue
        big = kind in ("mall", "arcade")
        s = wall_board(shape[key], *front, 26 if big else 15, 5 if big else 3, h - (4 if big else 5) if h > 9 else 3.6)
        text, sub = landmarks.NAMES[key]
        if s:
            signs.append({**s, "text": text, "sub": sub, "style": "mall" if big else "plain"})
    for text, x, z in landmarks.SHOPS:
        s = wall_board(market[int(np.argmin([shapely.distance(q, shapely.Point(x, z)) for q in market]))], x, z, 5.6, .95, 2.72)
        if s:
            signs.append({**s, "text": text, "sub": "", "style": "shop"})
    if "clubs38" in shape:
        for n, (x, z) in enumerate(landmarks.CLUB_FRONTS):
            s = wall_board(shape["clubs38"], x, z, 9, 1.9, 3.4 if n % 2 else 8.8)
            if s:
                signs.append({**s, "text": landmarks.CLUBS[n % len(landmarks.CLUBS)], "sub": "", "style": "neon"})
    return signs


def landmark_features(shape, roads):
    out = [{"kind": k, "x": x, "z": z, "w": w, "d": d, "status": "position is a guess"} for k, x, z, w, d in landmarks.FEATURES]
    out += [{"kind": "stall", "text": n, "x": x, "z": z, "w": 2, "d": 1.2, "heading": r} for n, x, z, r in landmarks.STALLS]
    for x, z, n in landmarks.CARTS:
        near = [r for r in roads if r[1] >= 3 and r[0].distance(shapely.Point(x, z)) < 60 and r[0].length > 40]
        if not near:
            continue
        r = min(near, key=lambda q: q[0].distance(shapely.Point(x, z)))
        at = r[0].project(shapely.Point(x, z))
        others = shapely.union_all([q[0] for q in roads if q is not r and q[0].distance(shapely.Point(x, z)) < 60] or [shapely.Point(1e6, 0)])
        def spot(s, side):
            p, q = r[0].interpolate(s), r[0].interpolate(s + 1)
            o = side * (r[2] / 2 + 1.5)
            return shapely.Point(p.x - (q.y - p.y) * o, p.y + (q.x - p.x) * o)
        side = max((1, -1), key=lambda k: others.distance(spot(min(max(at, 5), r[0].length - 5), k)))
        for i in range(n):
            s = at + (i - n / 2) * 6.5
            if not 5 < s < r[0].length - 5:
                continue
            p = spot(s, side)
            out.append({"kind": "stall", "text": "", "x": round(p.x, 1), "z": round(p.y, 1), "w": 2, "d": 1.2, "heading": 0})
    if "clubs38" in shape:
        q = shapely.simplify(shapely.buffer(shape["clubs38"], 2.6, join_style="mitre"), 1)
        c = q.centroid
        out.append({"kind": "terraces", "x": round(c.x, 1), "z": round(c.y, 1), "levels": [5.6, 11, 16.4], "outline": np.round(shapely.get_coordinates(q)[:-1], 1).tolist()})
    if "mall75" in shape:
        for z in (-820, -757, -700):
            b = wall_board(shape["mall75"], -440, z, 12, 14, 0)
            out.append({"kind": "arch", "x": b["x"], "z": b["z"], "w": 12, "d": 14, "heading": b["heading"]})
    return out


def build_estates(roads):
    """Invented farmhouse and villa plots. Adds a driveway to roads; returns buildings, walls, ground and index notes."""
    out = {"buildings": [], "walls": [], "ground": [], "features": [], "index": [], "signs": []}
    look = {"house": HOUSE, "shed": SHED, "bar": LUXE, "tower": LUXE, "hotel": CIVIC}
    tree = STRtree([r[0] for r in roads]) if roads else None
    for key, e in landmarks.ESTATES.items():
        c = shapely.Point(e["x"], e["z"])
        if tree is None:
            continue
        r = roads[tree.nearest(c)]
        if r[0].distance(c) > 200:
            continue                        # a --around test build somewhere else
        p = r[0].interpolate(r[0].project(c))
        f = np.array([p.x - c.x, p.y - c.y]); f /= np.hypot(*f)
        u = np.array([-f[1], f[0]])
        at = lambda a, b: np.array([c.x, c.y]) + u * a + f * b
        rect = lambda w, d, a, b: shapely.Polygon([at(a - w / 2, b - d / 2), at(a + w / 2, b - d / 2), at(a + w / 2, b + d / 2), at(a - w / 2, b + d / 2)])
        W, D = e["plot"]
        house = e["parts"][0]
        door = house[4] + house[2] / 2 + 5
        roads.append((shapely.LineString([(p.x, p.y), tuple(at(0, door))]), 8, 4.0, 3.0, 0, ""))
        for what, w, d, a, b, h in e["parts"]:
            out["buildings"].append((rect(w, d, a, b), look[what], h))
        for text, sub, style, sw, sh, sy in e.get("signs", []):
            q = at(house[3], house[4] + house[2] / 2 + 0.3)
            out["signs"].append({"x": round(q[0], 1), "z": round(q[1], 1), "y": sy, "w": sw, "h": sh, "heading": round(math.atan2(f[0], f[1]), 3), "text": text, "sub": sub, "style": style})
        for (a0, b0), (a1, b1) in () if e.get("wall") is False else (((-W / 2, D / 2), (-4, D / 2)), ((4, D / 2), (W / 2, D / 2)), ((W / 2, D / 2), (W / 2, -D / 2)), ((W / 2, -D / 2), (-W / 2, -D / 2)), ((-W / 2, -D / 2), (-W / 2, D / 2))):
            out["walls"].append((at(a0, b0), at(a1, b1), 0.3, 2.6, WALL))
        for k, w, d, a, b in e["ground"]:
            out["ground"].append((rect(w, d, a, b), k))
        for k, w, d, a, b in e["features"]:
            q = at(a, b)
            out["features"].append({"kind": k, "x": round(q[0], 1), "z": round(q[1], 1), "w": w, "d": d, "status": "invented place"})
        g = at(0, D / 2)
        out["index"].append({"key": key, "name": e["name"], "x": e["x"], "z": e["z"], "gate": [round(g[0], 1), round(g[1], 1)], "door": [round(v, 1) for v in at(0, door - 5)],
                             "heading": round(math.atan2(f[0], f[1]), 3), "status": "invented: stands on a plot that is empty in the map"})
    return out


def society_features(g, height, mine):
    """Shapes the view draws from sector76.GROUNDS and MARKETS: canopies, clubhouse, pool, courts and so on."""
    out = [{"kind": k, "x": x, "z": z, "w": w, "d": d, "status": "position is a guess"} for k, x, z, w, d in sector76.GROUNDS]
    for _, x, z, fl in sector76.MARKETS:
        q = g[np.argmin(shapely.distance(g, shapely.Point(x, z)))]
        ring = shapely.orient_polygons(shapely.simplify(shapely.buffer(q, 1.7, join_style="mitre"), 0.8))
        out.append({"kind": "canopies", "x": x, "z": z, "floors": fl, "outline": np.round(shapely.get_coordinates(ring)[:-1], 1).tolist()})
    caps = [i for i in np.where(mine)[0] if g[i].area > 420]
    for i in caps[::3]:
        p = shapely.point_on_surface(g[i])
        if math.hypot(p.x - sector76.E_TOWER["x"], p.y - sector76.E_TOWER["z"]) < 75:
            continue                        # the game puts its walk-in tower there
        out.append({"kind": "cap", "x": round(p.x, 1), "z": round(p.y, 1), "w": 9, "d": 9, "y": int(height[i])})
    return out


def gate_facing(x, z, roads):
    """Direction and width of the road through a gate."""
    p = shapely.Point(x, z)
    r = min((q for q in roads if q[0].distance(p) < 15), key=lambda q: q[0].distance(p), default=None)
    if r is None:                           # only in a --around test build somewhere else
        return {"heading": 0, "width": 6}
    at = r[0].project(p)
    a, b = r[0].interpolate(max(0, at - 2)), r[0].interpolate(min(r[0].length, at + 2))
    return {"heading": round(math.atan2(b.x - a.x, b.y - a.y), 3), "width": r[2]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=".world-cache")
    ap.add_argument("--out", default="world/data")
    ap.add_argument("--around", type=float, metavar="M", help="quick test build: only this many metres around --at")
    ap.add_argument("--at", default="0,0", metavar="X,Z")
    a = ap.parse_args()
    global AROUND, AT
    AROUND = a.around
    AT = tuple(map(float, a.at.split(",")))

    x0, z1 = to_xz(BBOX[0], BBOX[1]); x1, z0 = to_xz(BBOX[2], BBOX[3])
    TX, TZ = (math.ceil(x0 / TILE), math.floor(x1 / TILE)), (math.ceil(z0 / TILE), math.floor(z1 / TILE))
    inside = lambda tx, tz: TX[0] <= tx < TX[1] and TZ[0] <= tz < TZ[1]
    tiles = defaultdict(lambda: {k: [] for k in ("rects", "polys", "roads", "junctions", "areas", "props")})

    roads, rails = read_roads(a.cache)
    estates = build_estates(roads)
    print(len(roads), "roads", len(rails), "rail pieces")
    t, g = load(a.cache, "building")
    g = shapely.make_valid(g)
    ok = (shapely.get_dimensions(g) == 2) & (shapely.area(g) >= 22) & ~np.array(t["is_underground"].to_pylist(), bool)
    t, g = t.filter(ok), g[ok]
    extra = [shapely.Polygon(p) for _, p in landmarks.ADD]
    ok = ~np.any([shapely.contains(p, shapely.centroid(g)) for p in extra], axis=0)
    ok &= ~np.any([(shapely.distance(p, g) < 8) & (shapely.area(g) < 500) for p in extra], axis=0)       # huts on the forecourt
    t, g = t.filter(ok), g[ok]
    kind, height, known = guess_buildings(a.cache, g, t, roads)
    mark_shops(a.cache, g, kind, height)
    for x, z, r in landmarks.NO_HOMES:
        kind[(shapely.distance(g, shapely.Point(x, z)) < r) & np.isin(kind & 15, (HOUSE, DENSE))] = CIVIC
    for _, x, z, fl in sector76.MARKETS:
        i = np.argmin(shapely.distance(g, shapely.Point(x, z)))
        kind[i], height[i], known[i] = RETAIL | SHOP, round(fl * 3.2), True
    comp = find_compounds(a.cache, g, t)
    home = [k for k in np.where(comp[1])[0] if comp[0][k].contains(shapely.Point(sector76.SOCIETY_POINT))]
    mine = np.zeros(len(g), bool)
    for k in home:
        m = comp[2][comp[3] == k]
        mine[m[comp[4][m]]] = True
        known[mine] = True
    keep = settle_compounds(comp, g, t, kind, height, known)
    g, kind, height, known, mine = g[keep], kind[keep], height[keep], known[keep], mine[keep]
    g, keep, widths = cut_for_roads(g, roads)
    g, kind, height, known, mine = g[keep], kind[keep], height[keep], known[keep], mine[keep]
    blocks = [max(shapely.get_parts(q), key=shapely.area) for q in g[mine]]
    towers = [{"x": round(q.centroid.x, 1), "z": round(q.centroid.y, 1), "area": round(q.area),
               "outline": np.round(shapely.get_coordinates(shapely.simplify(q, 0.5)), 1).tolist()} for q in blocks]
    for i in np.where(shapely.contains(comp[0][home[0]], shapely.centroid(g)) & ~mine)[0] if len(home) else []:
        if any(shapely.distance(g[i], shapely.Point(p)) < 3 for p in sector76.LOW):
            kind[i], height[i], known[i] = CIVIC, 7, True
        elif kind[i] == TOWER and g[i].area > 380:
            mine[i] = True
    # One entry per separate block, and one per tower inside the society.
    ng, src = [], []
    for i, q in enumerate(g):
        for p in shapely.get_parts(q) if q.geom_type != "Polygon" else [q]:
            if shapely.get_dimensions(p) == 2:
                cut = split_towers(p) if mine[i] else [p]
                ng += cut; src += [i] * len(cut)
    g = np.empty(len(ng), dtype=object); g[:] = ng
    kind, height, known, mine = kind[src], height[src], known[src], mine[src]
    order = sorted(np.where(mine)[0], key=lambda i: (round(g[i].centroid.y / 60), g[i].centroid.x))
    for n, i in enumerate(order):
        c = g[i].centroid
        fl = next((f for x, z, f in sector76.MAPPED_FLOORS if math.hypot(c.x - x, c.y - z) < 45), sector76.FLOORS[n % len(sector76.FLOORS)])
        height[i], kind[i] = round(fl * 3.2), SOCIETY
    parts = [{"x": round(g[i].centroid.x, 1), "z": round(g[i].centroid.y, 1), "floors": round(height[i] / 3.2)} for i in order]
    print(len(parts), "towers in the society")
    features = society_features(g, height, mine)
    places = {}
    for p in extra:
        g = np.append(g, p); kind = np.append(kind, LUXE); height = np.append(height, 20); known = np.append(known, False)
    for key, sector, x, z, k, h, front in landmarks.PLACES:
        away = shapely.distance(g, shapely.Point(x, z))
        i = int(np.argmin(away))
        if away[i] > 40:
            continue
        kind[i], height[i], known[i] = {"mall": MALL, "arcade": ARCADE, "luxe": LUXE, "civic": CIVIC, "temple": TEMPLE, "retail": RETAIL | SHOP, None: kind[i]}[k], h or height[i], False
        places[i] = key
    for p, k, h in estates["buildings"]:
        g = np.append(g, p); kind = np.append(kind, k); height = np.append(height, h); known = np.append(known, False)
    written, market = {}, []
    for _, x, z, _ in sector76.MARKETS:
        q = g[int(np.argmin(shapely.distance(g, shapely.Point(x, z))))]
        market.append(shapely.oriented_envelope(q))
    fence = [(*f, WALL) for f in walls(comp, roads, g)]
    x0_, z0_, x1_, z1_ = sector76.OPEN_FRONT
    fence = [f for f in fence if not (x0_ < (f[0][0] + f[1][0]) / 2 < x1_ and z0_ < (f[0][1] + f[1][1]) / 2 < z1_)]
    for xa, za, xb, zb, deep, h in sector76.STRIPS:
        fence.append((np.array([xa, za + deep / 2]), np.array([xb, zb + deep / 2]), deep, h, RETAIL | SHOP))
        market.append(shapely.buffer(shapely.LineString([(xa, za + deep / 2), (xb, zb + deep / 2)]), deep / 2, cap_style="flat"))
    fence += estates["walls"]
    lawn = [comp[0][k] for k in home]
    print(int(comp[1].sum()), "gated societies,", len(fence), "wall pieces")
    box = shapely.oriented_envelope(g)
    fill = shapely.area(g) / np.maximum(shapely.area(box), 1)
    simple = shapely.simplify(shapely.polygons(shapely.get_exterior_ring(g)), 0.9)
    area = shapely.area(g)
    # Turning a footprint into a box or a simpler outline can push it back over a lane that
    # cut_for_roads had cleared. Find the buildings where that could happen and trim those again.
    lanes = shapely.buffer(np.array([r[0] for r in roads if r[1] <= 8], dtype=object), 1.25, quad_segs=2)
    bi, li = STRtree(lanes).query(box, predicate="intersects")
    risky = defaultdict(list)
    for b, l in zip(bi, li):
        risky[b].append(l)
    nbox = fixed = dropped = 0
    for i in range(len(g)):
        zone = shapely.union_all(lanes[risky[i]]) if i in risky else None
        as_box = (fill[i] > .8 or area[i] < 90) and i not in places
        if as_box:
            c = shapely.get_coordinates(box[i])
            k = math.sqrt(min(1, max(fill[i], .6)))      # keep the real floor area
            mid = (c[0] + c[2]) / 2
            if zone is not None and shapely.intersects(shapely.Polygon(mid + (c[:4] - mid) * k), zone):
                as_box = False
        if as_box:
            e, f = c[1] - c[0], c[2] - c[1]
            w, d = math.hypot(*e), math.hypot(*f)
            cx, cz = mid
            ang = math.atan2(e[1], e[0]) % math.pi
            if ang >= math.pi / 2:
                ang, w, d = ang - math.pi / 2, d, w
            q = int(round(ang / (math.pi / 2) * 256))
            if q == 256:
                q, w, d = 0, d, w
            rec, name = (w * k, d * k, q, height[i], kind[i]), "rects"
            nbox += 1
        else:
            p = simple[i]
            tol = 1.5
            while shapely.get_num_coordinates(p) > 24 and tol < 20:
                p = shapely.simplify(simple[i], tol); tol *= 1.6
            if zone is not None and shapely.intersects(p, zone):
                bits = [q for q in shapely.get_parts(shapely.difference(p, zone)) if q.geom_type == "Polygon"]
                p = max(bits, key=lambda q: q.area, default=shapely.Polygon())
                if p.area < 12:
                    dropped += 1
                    continue
                p, fixed = shapely.Polygon(p.exterior), fixed + 1
            if p.is_empty or p.geom_type != "Polygon":
                continue
            p = shapely.orient_polygons(p)
            co = shapely.get_coordinates(p)[:-1][:255]
            if i in places:
                written[places[i]] = shapely.Polygon(co)
            cx, cz = (co.min(0) + co.max(0)) / 2
            rec, name = (co - (cx, cz), int(height[i]), int(kind[i])), "polys"
        tx, tz = math.floor(cx / TILE), math.floor(cz / TILE)
        if inside(tx, tz):
            tiles[tx, tz][name].append((cx - tx * TILE, cz - tz * TILE, *rec))
    for p, q, thick, h, what in fence:
        c, d = (p + q) / 2, q - p
        w, ang = math.hypot(*d), math.atan2(d[1], d[0]) % math.pi
        if w < 0.3:
            continue
        w, th = w + 0.2, thick
        if ang >= math.pi / 2:
            ang, w, th = ang - math.pi / 2, thick, w
        k = int(round(ang / (math.pi / 2) * 256))
        if k == 256:
            k, w, th = 0, th, w
        tx, tz = math.floor(c[0] / TILE), math.floor(c[1] / TILE)
        if inside(tx, tz):
            tiles[tx, tz]["rects"].append((c[0] - tx * TILE, c[1] - tz * TILE, w, th, k, h, what))
    print(f"trimmed {fixed} more buildings off lanes and dropped {dropped}")
    print(f"{len(g)} buildings, {nbox} as boxes, {int(known.sum())} with a mapped height")

    # Roads. Names go in a table per data file.
    region = lambda tx, tz: (tx // REGION, tz // REGION)
    table = defaultdict(lambda: {"": 0})
    every = roads + rails
    allw = list(widths) + [r[2] for r in rails]
    lines = shapely.simplify(np.array([r[0] for r in every], dtype=object), 0.4)
    for i, tx, tz, pts in split_lines(lines):
        if inside(tx, tz):
            tb = table[region(tx, tz)]
            tiles[tx, tz]["roads"].append((every[i][1], every[i][4], allw[i], tb.setdefault(every[i][5] or "", len(tb)), pts))
    ends = defaultdict(list)
    for i, r in enumerate(roads):
        co = np.round(shapely.get_coordinates(r[0]), 1)
        for p in (tuple(co[0]), tuple(co[-1])):
            ends[p].append(allw[i])
    for (x, z), ws in ends.items():
        tx, tz = math.floor(x / TILE), math.floor(z / TILE)
        if len(ws) != 1 and inside(tx, tz):
            tiles[tx, tz]["junctions"].append((x - tx * TILE, z - tz * TILE, min(25, max(ws) / 2)))

    # Parks, water and so on, cut along the ground triangles so they lie flat on it.
    def area_kind(layer, sub, cls):
        if layer == "water":
            return None if cls in ("swimming_pool", "drain", "ditch", "spring", "waterfall") else "water"
        if cls in ("pitch", "playground"): return "pitch"
        if cls in ("park", "garden", "golf_course", "recreation_ground", "cemetery", "green", "fairway"): return "park"
        if cls in ("grass", "grassland", "meadow", "wetland", "scrub", "shrub", "village_green", "flowerbed"): return "grass"
        if cls in ("wood", "forest"): return "wood"
        if cls in ("farmland", "orchard", "farmyard", "plant_nursery", "greenhouse_horticulture"): return "farm"
        if cls in ("construction", "brownfield", "bunker", "sand", "bare_rock", "landfill"): return "sand"
        if cls in ("commercial", "retail", "industrial", "pedestrian", "plaza"): return "paved"
        return None
    H, S = TILE, TERRAIN_STEP

    def lay(q, k):
        q = shapely.simplify(q, 1.2)
        b = q.bounds
        for ix in range(math.floor(b[0] / S), math.floor(b[2] / S) + 1):
            for iz in range(math.floor(b[1] / S), math.floor(b[3] / S) + 1):
                tx, tz = ix * S // H, iz * S // H
                if not inside(tx, tz):
                    continue
                X, Z = ix * S, iz * S
                for tri in (((X, Z), (X, Z + S), (X + S, Z)), ((X + S, Z), (X, Z + S), (X + S, Z + S))):
                    cell = shapely.Polygon(tri)
                    if not shapely.intersects(q, cell):
                        continue
                    piece = shapely.intersection(q, cell)
                    out = []
                    for p in shapely.get_parts(piece):
                        if p.geom_type == "Polygon" and p.area > 4:
                            for tr in shapely.get_parts(shapely.constrained_delaunay_triangles(p)):
                                out.extend(shapely.get_coordinates(shapely.orient_polygons(tr))[:3] - (tx * H, tz * H))
                    if out:
                        tiles[tx, tz]["areas"].append((AREAS[k], np.array(out)))

    for p, k in estates["ground"]:
        lay(p, k)
    for p in sector76.PAVING:
        lay(shapely.Polygon(p), "paved")
    for k, x, z, w, d in sector76.GROUNDS:
        if k in ("court", "play", "sand"):
            lay(shapely.box(x - w / 2, z - d / 2, x + w / 2, z + d / 2), "court" if k == "court" else "sand")
    for layer in ("land_use", "land", "water"):
        t, lg = load(a.cache, layer)
        lg = shapely.make_valid(lg)
        for q, s, c in zip(lg, t["subtype"].to_pylist(), t["class"].to_pylist()):
            k = area_kind(layer, s, c)
            if k is None:
                continue
            if shapely.get_dimensions(q) == 1 and layer == "water":
                q = shapely.buffer(q, 9 if c == "river" else 4, quad_segs=2)
            if shapely.get_dimensions(q) != 2 or q.area < 60:
                continue
            lay(q, k)
    for q in comp[0][comp[1]]:
        lay(q, "garden")

    t, pg = load(a.cache, "infrastructure")
    P = {"traffic_signals": SIGNAL, "street_lamp": LAMP, "bus_stop": BUS_STOP, "power_tower": PYLON}
    for q, c in zip(pg, t["class"].to_pylist()):
        if c in P and q.geom_type == "Point":
            tx, tz = math.floor(q.x / TILE), math.floor(q.y / TILE)
            if inside(tx, tz):
                tiles[tx, tz]["props"].append((P[c], q.x - tx * TILE, q.y - tz * TILE))

    # Ground heights, smoothed hard: the source also sees rooftops and trees.
    dem = gaussian_filter(np.load(os.path.join(a.cache, "dem.npy")), 5)
    m = TILE // TERRAIN_STEP
    gx = np.arange(TX[0] * m, TX[1] * m + 1) * TERRAIN_STEP
    gz = np.arange(TZ[0] * m, TZ[1] * m + 1) * TERRAIN_STEP
    lonlat = [[to_lonlat(x, z) for x in gx] for z in gz]
    px = np.array([[terrain_pixel(*q) for q in row] for row in lonlat])
    ground = map_coordinates(dem, [px[..., 1], px[..., 0]], order=1)
    base = ground[np.argmin(abs(gz)), np.argmin(abs(gx))]
    ground = np.round((ground - base) * 10).clip(-32768, 32767).astype("<i2")

    shutil.rmtree(a.out, ignore_errors=True)
    os.makedirs(a.out)
    regions = defaultdict(list)
    for (tx, tz), v in tiles.items():
        regions[region(tx, tz)].append((tx, tz, tile_bytes(v)))
    total = 0
    for (rx, rz), ts in regions.items():
        head, at = [], 0
        for tx, tz, b in sorted(ts):
            head.append([tx, tz, at, len(b)]); at += len(b)
        z = zlib.compressobj(9, zlib.DEFLATED, -15)
        raw = z.compress(b"".join(b for *_, b in sorted(ts))) + z.flush()
        tb = table[rx, rz]
        doc = {"names": list(tb), "tiles": head, "data": base64.b64encode(raw).decode()}
        s = f'WORLD_REGION("{rx}_{rz}",{json.dumps(doc, ensure_ascii=False, separators=(",", ":"))});\n'
        with open(os.path.join(a.out, f"{rx}_{rz}.js"), "w", encoding="utf-8") as f:
            f.write(s)
        total += len(s)
    index = {
        "source": f"Overture Maps {RELEASE}", "attribution": "© OpenStreetMap contributors, Overture Maps Foundation",
        "tile": TILE, "region": REGION, "regions": sorted(f"{x}_{z}" for x, z in regions),
        "bounds": [TX[0] * TILE, TZ[0] * TILE, TX[1] * TILE, TZ[1] * TILE],
        "terrain": {"step": TERRAIN_STEP, "x0": int(gx[0]), "z0": int(gz[0]), "nx": len(gx), "nz": len(gz),
                    "data": base64.b64encode(ground.tobytes()).decode()},
        "places": {k: [round(v) for v in to_xz(*p)] for k, p in {
            "Sector 76, Noida": (77.3845, 28.5665), "Connaught Place, Delhi": (77.2195, 28.6327),
            "Saket, Delhi": (77.2190, 28.5245), "Cyber City, Gurgaon": (77.0885, 28.4950)}.items()} | landmarks.VISIT | {e["name"]: e["gate"] for e in estates["index"]},
        "stations": read_stations(a.cache, rails),
        "landmarks": [{"key": k, "sector": s, "name": landmarks.NAMES.get(k, ("",))[0], "x": x, "z": z, "height": h, "status": "height is a guess"} for k, s, x, z, _, h, _ in landmarks.PLACES],
        "signs": landmark_signs(written, market) + estates["signs"],
        "features": landmark_features(written, roads) + estates["features"],
        "estates": estates["index"],
        "sector76": {
            "towers": towers, "parts": parts, "clear": [[a - 1, -6, b + 1, 20] for a, b in sector76.KEEP_CLEAR], "features": features,
            "outline": np.round(shapely.get_coordinates(shapely.simplify(lawn[0].exterior, 1)), 1).tolist() if lawn else [], "eTower": sector76.E_TOWER,
            "gates": [{"number": n, "x": x, "z": z, "numberStatus": st, **gate_facing(x, z, roads)} for n, x, z, st in sector76.GATES],
            "shops": [{"kind": k, "market": m, "x": x, "z": z} for k, m, x, z in sector76.SHOPS]},
    }
    with open(os.path.join(a.out, "index.js"), "w", encoding="utf-8") as f:
        f.write(f"WORLD_INDEX({json.dumps(index, ensure_ascii=False, separators=(',', ':'))});\n")
    print(f"{len(tiles)} tiles in {len(regions)} files, {total / 1e6:.1f} MB; ground {ground.min() / 10} to {ground.max() / 10} m")


if __name__ == "__main__":
    main()
