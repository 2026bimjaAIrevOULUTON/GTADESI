"""Eyeballs with a recessed iris and a separate clear cornea."""
import cv2
import numpy as np

import mh


def iris_texture(rng, col=(30, 17, 11), size=512, iris=0.47, glint=0.0, white=(158, 146, 140)):
    """Front-projected eye: radius 1 = the eyeball's silhouette."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    x, y = (x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1
    r, a = np.hypot(x, y), np.arctan2(y, x)
    scl = np.array(white, np.float32)
    img = np.ones((size, size, 3), np.float32) * scl
    img -= np.clip(r - 0.42, 0, 1)[..., None] * np.array([26, 62, 62], np.float32)
    v = np.zeros((size, size), np.uint8)
    for _ in range(46):
        t = rng.uniform(0, 2 * np.pi)
        if abs(np.sin(t)) > 0.75:
            continue
        p = [np.array([np.cos(t), np.sin(t)]) * 0.98]
        for _ in range(12):
            t += rng.normal(0, 0.05)
            p.append(np.array([np.cos(t), np.sin(t)]) * (np.linalg.norm(p[-1]) - rng.uniform(0.015, 0.04)))
        q = np.round((np.array(p) + 1) / 2 * size * 8).astype(np.int32)
        cv2.polylines(v, [q], False, int(rng.uniform(25, 80)), 1, cv2.LINE_AA, 3)
    img -= cv2.GaussianBlur(v, (0, 0), 0.9).astype(np.float32)[..., None] / 255 * np.array([30, 130, 130], np.float32)
    k = r / iris
    fib = np.zeros_like(r)
    for f, amp in ((37, 0.5), (71, 0.35), (113, 0.3)):
        fib += amp * np.sin(a * f + rng.uniform(0, 6) + 3 * np.sin(k * 5 + rng.uniform(0, 6)))
    c = np.array(col, np.float32)
    ir = c * (0.85 + 0.22 * fib)[..., None] * (1.25 - 0.45 * k)[..., None]
    ir += np.exp(-((k - 0.5) / 0.13) ** 2)[..., None] * c * 0.55
    ir *= (1 - 0.8 * np.clip((k - 0.8) / 0.2, 0, 1) ** 1.5)[..., None]
    pupil = np.clip((k - 0.34) / 0.05, 0, 1)[..., None]
    ir = ir * pupil + 4 * (1 - pupil)
    e = np.clip((k - 0.93) / 0.16, 0, 1)[..., None]
    e = e * e * (3 - 2 * e)
    out = ir * (1 - e) + img * e
    out *= (1 - 0.55 * np.clip((-y - 0.12) / 0.4, 0, 1))[..., None] * (1 - 0.35 * np.clip((np.abs(x) - 0.5) / 0.4, 0, 1))[..., None]  # lid shadow
    if glint:  # a painted catchlight keeps the eyes alive in rooms where no lamp happens to reflect in them
        for gx, gy, gr, ga in ((-0.11, -0.13, 0.035, 0.85 * glint), (0.09, 0.1, 0.02, 0.3 * glint)):
            g = np.exp(-(((x - gx * iris / 0.47) ** 2 + (y - gy * iris / 0.47) ** 2) / (gr * iris / 0.47) ** 2))[..., None] * ga
            out = out * (1 - g) + 245 * g
    return np.clip(out, 0, 255).astype(np.uint8)


def build(b):
    B, s = b.B, b.spec
    base = mh.base()
    r = np.random.default_rng(11)
    tex = iris_texture(r, s.get("eyes", {}).get("color", (30, 17, 11)))
    m = b.mat("eye", tex, roughness=0.45)
    mc = b.mat("cornea", factor=(0, 0, 0, 0.12), roughness=0.02, alphaMode="BLEND")
    IR = 0.47
    tex = iris_texture(r, s.get("eyes", {}).get("color", (30, 17, 11)), iris=IR * s.get("eyes", {}).get("iris", 1.0), glint=s.get("eyes", {}).get("glint", 0.0), white=s.get("eyes", {}).get("white", (158, 146, 140)))
    m = b.mat("eye", tex, roughness=0.45)
    for side in ("l", "r"):
        i = base.verts(f"helper-{side}-eye")
        v = B.v[i]
        c = (v.min(0) + v.max(0)) / 2
        rad = (v.max(0) - v.min(0)).mean() / 2
        bone = B.names.index(("left" if side == "l" else "right") + "Eye")
        B.joint[bone] = c
        for kind, mat in (("eye", m), ("cornea", mc)):
            nr, ns = (22, 40) if kind == "eye" else (14, 40)
            tmax = np.radians(115) if kind == "eye" else np.arcsin(IR * 1.18)
            V, N, U = [], [], []
            for a in range(nr + 1):
                t = tmax * a / nr
                for q in range(ns + 1):
                    ph = 2 * np.pi * q / ns
                    d = np.array([np.sin(t) * np.cos(ph), np.sin(t) * np.sin(ph), np.cos(t)])
                    k = np.sin(t) / IR if t < np.pi / 2 else 9
                    if kind == "eye":
                        p = d * rad * 0.985
                        dish = np.clip(1 - k * 1.02, 0, 1)
                        p[2] -= rad * 0.075 * (1 - np.exp(-dish * 6)) if dish > 0 else 0
                        n = d if k > 1 else np.array([-d[0] * 0.5, -d[1] * 0.5, 1])
                    else:
                        bulge = 0.075 * np.clip(1 - (k / 1.18) ** 2, 0, 1) ** 1.0
                        p = d * rad * (0.992 + bulge)
                        n = d * [1.5, 1.5, 1]
                    V.append(c + p)
                    N.append(n / np.linalg.norm(n))
                    U.append([0.5 + d[0] * 0.5, 0.5 - d[1] * 0.5])
            g = np.arange((nr + 1) * (ns + 1)).reshape(nr + 1, ns + 1)
            T = np.concatenate([np.stack([g[:-1, :-1], g[1:, :-1], g[1:, 1:]], -1).reshape(-1, 3), np.stack([g[:-1, :-1], g[1:, 1:], g[:-1, 1:]], -1).reshape(-1, 3)])
            n = len(V)
            idx = np.zeros((n, 4), np.uint8)
            idx[:, 0] = bone
            w = np.zeros((n, 4), np.float32)
            w[:, 0] = 1
            b.add(f"{kind}_{side}", mat, np.array(V), np.array(N), np.array(U), T, idx, w)
