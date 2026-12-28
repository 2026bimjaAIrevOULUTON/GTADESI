"""Small CPU triangle rasteriser used for texture baking and landmark work (numpy only)."""
import numpy as np


def raster(pts, tris, w, h, depth=None, cull=False):
    """pts: (n,2) pixel coordinates. depth: (n,) larger is nearer. Returns tri id map and barycentrics."""
    ids = np.full((h, w), -1, np.int32)
    bar = np.zeros((h, w, 3), np.float32)
    zb = np.full((h, w), -np.inf, np.float32)
    P = pts[tris]
    lo = np.floor(P.min(1)).astype(int)
    hi = np.ceil(P.max(1)).astype(int)
    a, b, c = P[:, 0], P[:, 1], P[:, 2]
    den = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
    for t in range(len(tris)):
        if abs(den[t]) < 1e-9 or (cull and den[t] >= 0):
            continue
        x0, y0 = max(lo[t, 0], 0), max(lo[t, 1], 0)
        x1, y1 = min(hi[t, 0], w - 1), min(hi[t, 1], h - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs = np.arange(x0, x1 + 1) + 0.5
        ys = (np.arange(y0, y1 + 1) + 0.5)[:, None]
        l0 = ((b[t, 1] - c[t, 1]) * (xs - c[t, 0]) + (c[t, 0] - b[t, 0]) * (ys - c[t, 1])) / den[t]
        l1 = ((c[t, 1] - a[t, 1]) * (xs - c[t, 0]) + (a[t, 0] - c[t, 0]) * (ys - c[t, 1])) / den[t]
        l2 = 1 - l0 - l1
        m = (l0 >= -1e-4) & (l1 >= -1e-4) & (l2 >= -1e-4)
        if not m.any():
            continue
        sl = (slice(y0, y1 + 1), slice(x0, x1 + 1))
        if depth is not None:
            z = l0 * depth[tris[t, 0]] + l1 * depth[tris[t, 1]] + l2 * depth[tris[t, 2]]
            m &= z > zb[sl]
            zb[sl][m] = z[m]
        ids[sl][m] = t
        bar[sl][m] = np.stack([l0, l1, l2], -1)[m]
    return ids, bar


def interp(ids, bar, tris, attr):
    out = np.zeros(ids.shape + attr.shape[1:], np.float32)
    m = ids >= 0
    out[m] = (attr[tris[ids[m]]] * bar[m][:, :, None]).sum(1)
    return out


def vertex_normals(v, tris):
    n = np.cross(v[tris[:, 1]] - v[tris[:, 0]], v[tris[:, 2]] - v[tris[:, 0]])
    out = np.zeros_like(v)
    for k in range(3):
        np.add.at(out, tris[:, k], n)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def quads_to_tris(f):
    t = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    return t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
