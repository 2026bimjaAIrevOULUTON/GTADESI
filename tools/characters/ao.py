"""Ambient occlusion per vertex: how much sky each point sees, found by drawing the body from many sides."""
import numpy as np

import raster as R


def occlusion(v, n, tri, pts=None, nrm=None, dirs=90, size=420, eps=0.004):
    pts, nrm = (v, n) if pts is None else (pts, nrm)
    k = np.arange(dirs) + 0.5
    ph, y = np.pi * (1 + 5 ** 0.5) * k, 1 - 2 * k / dirs
    D = np.stack([np.cos(ph) * np.sqrt(1 - y * y), y, np.sin(ph) * np.sqrt(1 - y * y)], 1)
    c = (v.max(0) + v.min(0)) / 2
    r = np.linalg.norm(v - c, axis=1).max() * 1.01
    seen, tot = np.zeros(len(pts)), np.zeros(len(pts))
    for d in D:
        a = np.cross([0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0], d)
        a /= np.linalg.norm(a)
        b = np.cross(d, a)
        to = lambda p: np.stack([(p - c) @ a / r * size / 2 + size / 2, (p - c) @ b / r * size / 2 + size / 2], 1)
        z = (v - c) @ d
        ids, bar = R.raster(to(v), tri, size, size, z)
        depth = np.where(ids >= 0, (z[tri[np.maximum(ids, 0)]] * bar).sum(-1), -9)
        cs = np.clip(nrm @ d, 0, 1)
        q = np.clip(to(pts + nrm * eps).astype(int), 0, size - 1)
        vis = (pts + nrm * eps - c) @ d > depth[q[:, 1], q[:, 0]] - eps
        seen += cs * vis
        tot += cs
    return seen / np.maximum(tot, 1e-6)
