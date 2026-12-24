"""Cloth simulation in Blender's Python module, used once at build time. Results are cached."""
import hashlib
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

CACHE = Path(os.environ.get("DRAPE_CACHE", "/tmp/drape-cache"))


def drape(D, v, tri, pin, key, frames=26):
    from raster import quads_to_tris
    import mh
    b = mh.base()
    q = quads_to_tris(b.f[b.faces("body")])
    u, inv = np.unique(q, return_inverse=True)
    CACHE.mkdir(exist_ok=True)
    h = hashlib.sha1(b"3" + v.round(5).tobytes() + tri.tobytes() + np.asarray(pin).round(3).tobytes() + D.loose_form.v[u].round(5).tobytes() + str(frames).encode()).hexdigest()[:16]
    out = CACHE / f"{h}.npy"
    if not out.exists():
        with tempfile.NamedTemporaryFile(suffix=".npz", delete=False) as f:
            np.savez(f, v=v, tri=tri, pin=pin, bv=D.loose_form.v[u], bt=inv.reshape(-1, 3), frames=frames)
        subprocess.run([sys.executable, "-W", "ignore", __file__, f.name, str(out)], check=True, stdout=subprocess.DEVNULL)
        os.unlink(f.name)
    return np.load(out)


def main(src, dst):
    import bpy
    d = np.load(src)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.gravity = (0, 0, -9.81)
    z = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)  # y-up to z-up

    def obj(name, v, t):
        m = bpy.data.meshes.new(name)
        m.from_pydata(z(v).tolist(), [], t.tolist())
        o = bpy.data.objects.new(name, m)
        sc.collection.objects.link(o)
        return o
    body = obj("body", d["bv"], d["bt"])
    body.modifiers.new("c", "COLLISION")
    body.collision.thickness_outer = 0.004
    body.collision.cloth_friction = 12
    c = obj("cloth", d["v"], d["tri"])
    g = c.vertex_groups.new(name="pin")
    for i, w in enumerate(d["pin"]):
        if w > 0.01:
            g.add([i], float(w), "REPLACE")
    m = c.modifiers.new("cloth", "CLOTH")
    s = m.settings
    s.quality = 6
    s.mass = 0.18
    s.tension_stiffness = s.compression_stiffness = 14
    s.shear_stiffness = 5
    s.bending_stiffness = 0.35
    s.vertex_group_mass = "pin"
    s.pin_stiffness = 1
    s.air_damping = 2
    m.collision_settings.distance_min = 0.003
    m.collision_settings.collision_quality = 3
    n = int(d["frames"])
    sc.frame_end = n
    m.point_cache.frame_end = n
    for f in range(1, n + 1):
        sc.frame_set(f)
    e = c.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    p = np.empty(len(e.vertices) * 3)
    e.vertices.foreach_get("co", p)
    p = p.reshape(-1, 3)
    np.save(dst, np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
