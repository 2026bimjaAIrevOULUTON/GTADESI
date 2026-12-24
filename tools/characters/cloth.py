"""Garment building blocks: cut body surface along smooth curves, offset, drape, thicken."""
import os
import cv2
import numpy as np
from scipy.sparse import csr_matrix
from scipy.spatial import cKDTree

import mh
import raster as R


def weld(v, tri, tol=1e-6):
    k = np.round(v / tol).astype(np.int64)
    _, i, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
    t = inv[tri]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    return i, t


def compact(tri, *attrs):
    u, inv = np.unique(tri, return_inverse=True)
    return (inv.reshape(-1, 3),) + tuple(a[u] for a in attrs)


def clip(tri, field, *attrs):
    """Keep the part of the mesh where field > 0, cutting triangles exactly on the curve."""
    tri = np.asarray(tri)
    n = len(field)
    f = np.where(np.abs(field) < 1e-9, 1e-9, field)
    inside = f[tri] > 0
    c = inside.sum(1)
    out = [tri[c == 3]]
    new, cache = [], {}

    def cut(a, b):
        k = (a, b) if a < b else (b, a)
        if k not in cache:
            t = f[k[0]] / (f[k[0]] - f[k[1]])
            cache[k] = n + len(new)
            new.append((k[0], k[1], t))
        return cache[k]
    extra = []
    for t, s in zip(tri[(c == 1) | (c == 2)], inside[(c == 1) | (c == 2)]):
        if s.sum() == 1:
            k = int(np.argmax(s))
            a, b, d = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
            extra.append([a, cut(a, b), cut(a, d)])
        else:
            k = int(np.argmin(s))
            a, b, d = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
            p, q = cut(a, b), cut(a, d)
            extra += [[p, b, d], [p, d, q]]
    if extra:
        out.append(np.array(extra))
    tri = np.concatenate(out)
    res = []
    if new:
        i0, i1, tt = (np.array(x) for x in zip(*new))
    for a in attrs:
        if new:
            w = tt.reshape((-1,) + (1,) * (a.ndim - 1))
            a = np.concatenate([a, a[i0] * (1 - w) + a[i1] * w])
        res.append(a)
    return compact(tri, *res)


def subdivide(tri, *attrs, keep=False):
    if os.environ.get("CHAR_LOD") in ("game", "walker") and not keep:  # the game export keeps the coarse cloth mesh
        return (tri, *attrs)
    e = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1)
    u, inv = np.unique(e, axis=0, return_inverse=True)
    n, m = len(attrs[0]), len(tri)
    a, b, c = n + inv[:m], n + inv[m:2 * m], n + inv[2 * m:]
    t = np.concatenate([np.stack([tri[:, 0], a, c], 1), np.stack([a, tri[:, 1], b], 1), np.stack([c, b, tri[:, 2]], 1), np.stack([a, b, c], 1)])
    return (t,) + tuple(np.concatenate([x, (x[u[:, 0]] + x[u[:, 1]]) / 2]) for x in attrs)


def lap(tri, n):
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    A = csr_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n))
    A.data[:] = 1
    d = np.asarray(A.sum(1)).ravel()
    return csr_matrix((1 / np.maximum(d, 1), (np.arange(n), np.arange(n))), (n, n)) @ A


def edges(tri):
    """Boundary edges in winding order."""
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    k = np.sort(e, 1)
    _, i, c = np.unique(k, axis=0, return_index=True, return_counts=True)
    return e[i[c == 1]]


def loops(tri):
    """Ordered boundary loops."""
    nx = {int(a): int(b) for a, b in edges(tri)}
    out = []
    while nx:
        a, b = nx.popitem()
        l = [a]
        while b != a and b in nx:
            l.append(b)
            b = nx.pop(b)
        out.append(np.array(l))
    return sorted(out, key=len, reverse=True)


def smooth(v, tri, it, k=0.5, fix=None, bnd=True):
    """Laplacian smoothing. Boundary vertices only move along their own loop."""
    L = lap(tri, len(v))
    v = v.copy()
    lp = loops(tri)
    b = np.zeros(len(v), bool)
    for l in lp:
        b[l] = True
    for _ in range(it):
        q = L @ v
        nv = v + (q - v) * k
        nv[b] = v[b]
        if bnd:
            for l in lp:
                p = v[l]
                nv[l] = p + ((np.roll(p, 1, 0) + np.roll(p, -1, 0)) / 2 - p) * k
        if fix is not None:
            nv[fix] = v[fix]
        v = nv
    return v


class Skin:
    """Closest-surface queries against the body."""

    def __init__(self, B):
        b = mh.base()
        q = R.quads_to_tris(b.f[b.faces("body")])
        self.n = R.vertex_normals(B.v, q)
        self.i = b.verts("body")
        self.p = np.concatenate([B.v[self.i], B.v[q].mean(1)])
        cn = np.cross(B.v[q[:, 1]] - B.v[q[:, 0]], B.v[q[:, 2]] - B.v[q[:, 0]])
        self.pn = np.concatenate([self.n[self.i], cn / np.maximum(np.linalg.norm(cn, axis=1, keepdims=True), 1e-12)])
        self.t = cKDTree(self.p)
        self.tv = cKDTree(B.v[self.i])
        self.B = B

    def dist(self, x):
        d, i = self.t.query(x, k=3)
        n = self.pn[i].mean(1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        return np.einsum("nki,nki->nk", x[:, None] - self.p[i], self.pn[i]).mean(1), n

    def push(self, x, off, it=3):
        for _ in range(it):
            sd, n = self.dist(x)
            x = x + n * np.clip(off - sd, 0, 0.03)[:, None]
        return x

    def weights(self, x, k=8, blur=None, it=6):
        d, i = self.tv.query(x, k=k)
        w = 1 / (d + 0.004) ** 2
        w /= w.sum(1, keepdims=True)
        W = np.einsum("nk,nkj->nj", w, self.B.W[self.i[i]])
        if blur is not None:
            L = lap(blur, len(x))
            for _ in range(it):
                W = 0.5 * W + 0.5 * (L @ W)
        return W


def rim(v, n, tri, thick):
    """Close a garment's open edges with a turned-in strip so it reads as real cloth."""
    e = edges(tri)
    k = len(v)
    u, inv = np.unique(e, return_inverse=True)
    inv = inv.reshape(-1, 2)
    add = v[u] - n[u] * thick
    q = np.concatenate([np.stack([e[:, 1], e[:, 0], k + inv[:, 0]], 1), np.stack([e[:, 1], k + inv[:, 0], k + inv[:, 1]], 1)])
    return u, add, q


def tangent_uv(v, scale):
    """World-scale cylindrical UVs, good enough for woven detail."""
    a = np.arctan2(v[:, 0], v[:, 2])
    return np.stack([a * 0.16 / scale, v[:, 1] / scale], 1)


def wrapblur(a, s):
    """Gaussian blur that tiles (OpenCV cannot wrap)."""
    from scipy.ndimage import gaussian_filter
    return gaussian_filter(a, s, mode="wrap")


def fabric(kind, size=512, seed=0):
    """Tiling weave height maps -> (albedo multiplier, normal map)."""
    r = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    if kind == "knit":
        n = 64
        h = np.abs(np.sin(np.pi * x * n)) ** 0.6 * (0.6 + 0.4 * np.sin(2 * np.pi * (y * n * 1.0 + 0.5 * np.abs(np.mod(x * n, 1) - 0.5) * 2)))
        st = 0.9
    elif kind == "weave":
        n = 72
        a, b = np.sin(2 * np.pi * x * n), np.sin(2 * np.pi * y * n)
        h = np.maximum(a * np.sign(np.sin(np.pi * y * n * 2)), b * np.sign(np.sin(np.pi * x * n * 2))) * 0.5
        st = 0.6
    elif kind == "twill":
        n = 60
        h = np.sin(2 * np.pi * (x + y) * n)
        st = 0.8
    else:  # leather
        g = wrapblur(r.standard_normal((size, size)).astype(np.float32), 3)
        h = -np.abs(g / g.std())
        st = 1.6
    fib = wrapblur(r.standard_normal((size, size)).astype(np.float32), 1)
    lo = wrapblur(r.standard_normal((size, size)).astype(np.float32), 14)
    from skin import normal_from_height
    alb = 1 + 0.05 * h + 0.06 * fib / fib.std() + 0.012 * lo / lo.std()
    return alb, normal_from_height((h * st + 0.2 * fib / fib.std()).astype(np.float32), 1.0)
