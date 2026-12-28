"""Hair as strand cards grown from the scalp and draped over the head and shoulders."""
import os

import cv2
import numpy as np
from scipy.spatial import cKDTree

import mh
import raster as R
from body import smoothstep, top4


def frame(B):
    """Skull centre and reference heights used by every style."""
    b = mh.base()
    v = B.v
    head = b.verts("body")
    head = head[v[head][:, 1] > B.joint[B.names.index("head")][1] + 0.02]
    p = v[head]
    top = p[:, 1].max()
    eye = v[b.verts("helper-l-eye")].mean(0)
    chin_y = eye[1] - (top - eye[1]) * 0.98
    back, front = p[:, 2].min(), p[p[:, 1] > eye[1] + 0.02][:, 2].max()
    c = np.array([0, eye[1] + (top - eye[1]) * 0.18, (back + front) / 2])
    return dict(c=c, top=top, eye=eye, chin=chin_y, back=back, front=front, h=top - eye[1])


def hairline(B, h):
    """Height of the hairline as a function of azimuth (0 = front, pi = back)."""
    f = frame(B)
    H = f["h"]
    e = f["eye"][1]
    up = h.get("lineUp", 0.0)
    pts = h.get("line", [[0, 0.60], [22, 0.585], [40, 0.50], [54, 0.32], [66, 0.12], [78, -0.10], [90, 0.10], [104, 0.02], [122, -0.42], [150, -0.62], [180, -0.66]])
    a = np.radians([q[0] for q in pts])
    y = np.array([e + (q[1] + up) * H for q in pts])
    from scipy.interpolate import PchipInterpolator
    g = PchipInterpolator(a, y)
    return lambda az: g(np.clip(np.abs(az), 0, np.pi)), f


def azimuth(p, c):
    return np.arctan2(p[..., 0] - c[0], p[..., 2] - c[2])


def scalp_mask(B, h):
    line, f = hairline(B, h)

    def paint(H):
        az = azimuth(H.P, f["c"])
        d = H.P[..., 1] - line(az)
        rag = 0.0045 * (0.6 * np.sin(az * 63) + 0.4 * np.sin(az * 141 + 1))
        # where the line runs steeply down the temple, measure across it and not straight up, or the edge is a hard cut
        slope = (line(np.abs(az) + 0.02) - line(np.abs(az) - 0.02)) / (0.04 * 0.085)
        d = d / np.sqrt(1 + np.minimum(slope * slope, 30.0))
        soft = h.get("soft", 0.018) * (1 + h.get("templeSoft", 0.0) * smoothstep(0.5, 2.0, np.abs(slope)))
        m = smoothstep(-0.004, soft, d + rag).astype(np.float32)
        # no paint on the ear itself; the cut is soft and stops above the ear, or it leaves a bare wedge at the temple
        xm = np.abs(B.v[:, 0][(B.v[:, 1] > f["eye"][1])]).max()
        ear = smoothstep(xm - 0.016, xm - 0.008, np.abs(H.P[..., 0])) * (1 - smoothstep(f["eye"][1] + 0.02, f["eye"][1] + 0.045, H.P[..., 1]))
        m = (m * (1 - ear)).astype(np.float32)
        return m * h.get("rootPaint", 1.0) * (1 - h.get("templeFade", 0.0) * smoothstep(0.5, 2.0, np.abs(slope)) * (1 - smoothstep(0.004, 0.02, d)))
    return paint


def beard_mask(B, h):
    """Stubble / beard shadow: jaw, chin and moustache areas from the face landmarks."""
    f = frame(B)

    def paint(H):
        P = H.P
        L = H.lm3
        m = 0
        jaw = L[152][1]
        az = np.abs(azimuth(P, f["c"]))
        top = np.interp(np.degrees(az), [0, 18, 35, 55, 75, 90], [L[17][1] - 0.004, L[17][1] - 0.002, L[61][1] - 0.002, L[61][1] + 0.012, L[4][1] + 0.01, L[4][1] + 0.04])
        m = smoothstep(0.006, -0.008, P[..., 1] - top) * smoothstep(jaw - 0.045, jaw - 0.015, P[..., 1]) * smoothstep(1.62, 1.45, az)
        # moustache band between nose and upper lip
        x = np.abs(P[..., 0])
        w = abs(L[61][0] - L[0][0]) + 0.006
        mid = L[164][1] + (L[61][1] - L[164][1]) * np.clip(x / w, 0, 1) ** 1.5
        mo = np.exp(-((P[..., 1] - mid) / 0.0065) ** 4) * smoothstep(w + 0.004, w - 0.006, x) * (P[..., 2] > f["c"][2] + 0.05)
        side = smoothstep(w + 0.013, w + 0.003, x) * smoothstep(w - 0.007, w + 0.001, x) * smoothstep(L[61][1] + 0.006, L[61][1] - 0.004, P[..., 1]) * smoothstep(jaw, jaw + 0.015, P[..., 1])
        soul = np.exp(-(x / 0.006) ** 4) * smoothstep(L[17][1] + 0.002, L[17][1] - 0.004, P[..., 1])
        out = h.get("jaw", 1.0) * m + h.get("moustache", 1.0) * mo + h.get("jaw", 1.0) * h.get("side", 0.6) * side + h.get("chin", 0.6) * soul * smoothstep(jaw - 0.01, jaw, P[..., 1])
        return np.clip(out * h.get("density", 0.6), 0, 1).astype(np.float32)
    paint.dark = h.get("dark", 0.0)  # 0 is stubble, towards 0.5 a full dark beard
    return paint


def strand_texture(seed=1, w=1024, h=1024, cols=4, density=1.0, curl=0.0, tip=0.35):
    """Atlas of strand clumps. RGB is a grey strand value (tinted by the material), A is coverage."""
    r = np.random.default_rng(seed)
    a = np.zeros((h, w), np.uint8)
    g = np.full((h, w), 110, np.uint8)
    cw = w / cols
    for c in range(cols):
        n = int([330, 250, 170, 100][c % 4] * density)
        for _ in range(n):
            u = np.clip(r.normal(0.5, 0.2), 0.05, 0.95)
            conv = r.normal(0, 0.05)
            t = np.linspace(0, 1, 26)
            end = 1 - tip * r.random() ** 1.6
            x = (c + 0.5 + (u - 0.5) * (1 - 0.28 * t) + conv * t * t + 0.014 * np.sin(t * r.uniform(5, 13) + r.uniform(0, 6))
                 + curl * 0.12 * np.sin(t * 34 + r.normal(0, 0.5))) * cw
            x = np.clip(x, c * cw + 5, (c + 1) * cw - 6)
            st = 0.07 * r.random() ** 1.5  # strands start at different heights so a card never begins with a straight edge
            p = np.round(np.stack([x, (st + t * (end - st)) * h], 1) * 8).astype(np.int32)
            th = 2 if r.random() < 0.35 else 1
            cv2.polylines(a, [p], False, 255, th, cv2.LINE_AA, 3)
            cv2.polylines(g, [p], False, int(np.clip(r.normal(112, 34), 30, 230)), th, cv2.LINE_AA, 3)
    a = np.clip(a.astype(np.float32) * 1.15, 0, 255).astype(np.uint8)
    return np.dstack([g, g, g, a])


def scalp_roots(B, line, f, n, rng, line_pad=0.0):
    b = mh.base()
    q = b.f[b.faces("body")]
    t = R.quads_to_tris(q)
    p = B.v[t]
    ctr = p.mean(1)
    N = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    ar = np.linalg.norm(N, axis=1)
    Nn = N / np.maximum(ar[:, None], 1e-12)
    az = azimuth(ctr, f["c"])
    out = ((ctr - f["c"]) * Nn).sum(1) > 0
    earx = np.abs(ctr[:, 0]) > np.percentile(np.abs(B.v[b.verts("body")][:, 0][B.v[b.verts("body")][:, 1] > f["eye"][1] + 0.05]), 99.9) + 0.002
    ok = (ctr[:, 1] > line(az) + line_pad) & out & ~earx
    w = ar * ok
    i = rng.choice(len(t), n, p=w / w.sum())
    u = rng.random((n, 2))
    s = np.sqrt(u[:, :1])
    bc = np.concatenate([1 - s, s * (1 - u[:, 1:]), s * u[:, 1:]], 1)
    return (p[i] * bc[:, :, None]).sum(1), Nn[i]


class Collider:
    def __init__(self, B, extra=None):
        b = mh.base()
        q = R.quads_to_tris(b.f[b.faces("body")])
        n = R.vertex_normals(B.v, q)
        i = b.verts("body")
        sk = np.abs(B.v[i][:, 0][B.v[i][:, 1] > B.v[b.verts("helper-l-eye")][:, 1].mean() + 0.045]).max() + 0.003
        head_y = B.joint[B.names.index("head")][1] - 0.01
        ear = lambda p: (np.abs(p[:, 0]) > sk) & (p[:, 1] > head_y)
        f = frame(B)

        def bad(p, m):  # ears, and the creases behind them whose normals point into the head
            r = (p - f["c"]) * [1, 0, 1]
            r /= np.maximum(np.linalg.norm(r, axis=1, keepdims=True), 1e-9)
            return ear(p) | ((np.abs(p[:, 0]) > 0.05) & (np.abs(p[:, 1] - f["eye"][1] + 0.015) < 0.06) & ((m * r).sum(1) < 0.55))
        i = i[~bad(B.v[i], n[i])]
        cn = np.cross(B.v[q[:, 1]] - B.v[q[:, 0]], B.v[q[:, 2]] - B.v[q[:, 0]])
        q = q[~bad(B.v[q].mean(1), cn / np.maximum(np.linalg.norm(cn, axis=1, keepdims=True), 1e-12))]
        P, N = [B.v[i]], [n[i]]
        c = B.v[q].mean(1)
        P.append(c)
        cn = np.cross(B.v[q[:, 1]] - B.v[q[:, 0]], B.v[q[:, 2]] - B.v[q[:, 0]])
        N.append(cn / np.maximum(np.linalg.norm(cn, axis=1, keepdims=True), 1e-12))
        self.cloth = (cKDTree(np.concatenate([a for a, _ in extra])), np.concatenate([a for _, a in extra])) if extra else None
        self.p, self.n = np.concatenate(P), np.concatenate(N)
        e = B.v[b.verts("body")]
        e = e[ear(e) & (e[:, 1] < head_y + 0.14)]
        self.ear_top, self.ear_back = e[:, 1].max() + 0.006, e[:, 2].min() - 0.006
        self.t = cKDTree(self.p)

    def shell(self, f, pad=0.010):
        """Smooth skull ellipsoid, so hair slides over the ears instead of snagging on them."""
        c = f["c"]
        m = (self.p[:, 1] > f["eye"][1] + 0.045)
        self.e = np.array([np.abs(self.p[m][:, 0]).max() + pad, f["top"] - c[1] + 0.001, max(f["front"] - c[2], c[2] - f["back"]) - 0.004])
        self.c = c

    def push(self, x, off, stick=0):
        if hasattr(self, "e"):
            q = (x - self.c) / (self.e + off[:, None] * 0.6)
            room = 1 - q[:, 1] ** 2                       # how wide the shell is at this height
            h2 = q[:, 0] ** 2 + q[:, 2] ** 2
            inside = (room > 0) & (h2 < room) & (np.abs(x[:, 0]) > 0.045)
            k = np.where(inside, np.minimum(np.sqrt(np.maximum(room, 0) / np.maximum(h2, 1e-6)), 1.6), 1)
            x = np.stack([self.c[0] + (x[:, 0] - self.c[0]) * k, x[:, 1], self.c[2] + (x[:, 2] - self.c[2]) * k], 1)
        d, i = self.t.query(x, k=4)
        n = self.n[i].mean(1)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        sd = np.einsum("nki,nki->nk", x[:, None] - self.p[i], self.n[i]).mean(1)
        near = d[:, 0] < 0.09
        need = np.where(near, np.clip(off - sd, 0, 0.05), 0)
        need = need - np.where(near, np.clip(sd - off, 0, 0.03), 0) * stick
        x, hit = x + n * need[:, None], np.abs(need) > 1e-5
        if self.cloth:  # only when really touching, or open necklines would throw hair outwards
            t, cn = self.cloth
            d, i = t.query(x, k=3)
            m = cn[i].mean(1)
            m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
            sd = np.einsum("nki,nki->nk", x[:, None] - t.data[i], cn[i]).mean(1)
            need = np.where(d[:, 0] < 0.022, np.clip(off * 0.7 + 0.004 - sd, 0, 0.03), 0)
            x = x + m * need[:, None]
            c = need > 1e-5
            n, hit = np.where(c[:, None], m, n), hit | c
        return x, n, hit


def nrm(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def grow(B, roots, normals, h, f, col, rng, length, lift, group):
    """March every guide at once. Returns (cards, steps, 3) points and outward normals."""
    n = len(roots)
    steps = h.get("steps", 22)
    ds = (length / (steps - 1))[:, None]
    part = h.get("part", 0.0)
    side = np.sign(roots[:, 0] - part + rng.normal(0, h.get("partSoft", 0.0), n) + 1e-6)
    x = roots + normals * 0.002
    az = np.abs(azimuth(roots, f["c"]))
    style = h["style"]
    G = np.tile([0.0, -1.0, 0.0], (n, 1))
    if style in ("long", "bob"):
        d = np.stack([side * 1.0, np.full(n, 0.12), np.interp(az, [0, 1.0, 2.2, np.pi], [-h.get("sweep", 0.62), -0.5 * (1 + h.get("sweep", 0.62)) / 1.62, -0.5, -0.4])], 1)
        low = smoothstep(f["c"][1] + 0.06, f["c"][1] - 0.01, roots[:, 1])[:, None] * smoothstep(1.2, 1.7, az)[:, None]
        d = d * (1 - low) + np.stack([side * 0.05, np.full(n, -1.0), np.full(n, -0.12)], 1) * low  # hair behind the ears hangs straight down
        low = low[:, 0]
    elif style == "back":  # combed back (bun, braid, slick)
        d = np.stack([(roots[:, 0] - part) * 1.5, np.full(n, 0.15), np.full(n, -1.0)], 1)
    else:  # short: comb direction from the spec
        d = np.array(h.get("comb", [0.35, 0.2, 0.8]), float) * np.stack([side if h.get("mirror", True) else np.ones(n), np.ones(n), np.ones(n)], 1)
        d = np.tile(d, (1, 1)) + rng.normal(0, h.get("mess", 0.25), (n, 3))
    d = nrm(d - normals * (d * normals).sum(1, keepdims=True) + normals * (h.get("rise", 0.25) * (1 - 0.8 * low) if style in ("long", "bob") else h.get("rise", 0.25))[..., None] if style in ("long", "bob") else d - normals * (d * normals).sum(1, keepdims=True) + normals * h.get("rise", 0.25))
    pts, nn = [x.copy()], [normals.copy()]
    grav = h.get("gravity", 0.2)
    phase, amp = rng.uniform(0, 6.28, n), h.get("wave", 0.0)
    for k in range(1, steps):
        t = k / (steps - 1)
        below = np.clip((f["eye"][1] - x[:, 1]) / 0.12, 0, 1)[:, None]
        g = G.copy()
        if style == "long":
            neck = np.clip((f["chin"] + 0.02 - x[:, 1]) / 0.06, 0, 1)
            g[:, 2] += np.where(group > 0, 0.12, -0.75) * neck * (x[:, 1] > f["chin"] - 0.16)
            g[:, 0] += side * np.where(group > 0, 0.30, np.where(az > 2.0, -0.10, 0.10)) * neck
        if style == "back":
            tgt = np.array(h["tie"]) * [1, 0, 1] + [0, f["eye"][1] + h["tie"][1], 0]
            g = nrm(tgt - x)
        a = grav + (0.7 - grav) * below[:, 0] if style in ("long", "bob") else np.full(n, grav)
        d = nrm(d * (1 - a[:, None]) + nrm(g) * a[:, None])
        if amp:
            sw = np.cross(d, nn[-1])
            d = nrm(d + sw * (amp * np.sin(t * h.get("waves", 5) * 6.28 + phase))[:, None] + nn[-1] * (amp * 0.5 * np.cos(t * h.get("waves", 5) * 6.28 + phase))[:, None])
        x = x + d * ds
        off = lift * np.minimum(1, k / 3)
        hug = h.get("hug", 0.55) * np.clip((x[:, 1] - f["eye"][1] + 0.01) / 0.04, 0, 1) if style in ("long", "bob", "back") else h.get("hug", 0.0)
        x, cn, hit = col.push(x, off, hug)
        if style == "long":  # front locks fall beside the neck, never across the throat
            nk = (x[:, 1] < f["chin"] + 0.05) & (x[:, 2] > f["c"][2] - 0.01)
            lim = 0.066 + 0.012 * lift / max(lift.max(), 1e-6)
            x[:, 0] = np.where(nk & (np.abs(x[:, 0]) < lim), side * np.minimum(lim, np.abs(x[:, 0]) + ds[:, 0] * 0.8), x[:, 0])
            # in front of the ears hair never drops below their tops: it runs back along the head, then falls behind them
            if h.get("tuck"):
                # the line the hair may not cross rises from the ear top towards the temple, so it sweeps back over the temple instead of dropping in front of it
                top = col.ear_top + h.get("tuckSlope", 0.8) * np.clip(x[:, 2] - col.ear_back - 0.015, 0, 0.07)
                blk = (x[:, 1] < top) & (x[:, 2] > col.ear_back) & (pts[-1][:, 1] > f["chin"]) & (np.abs(x[:, 0]) > 0.03)
                y = np.maximum(top - h.get("tuckSlope", 0.8) * ds[:, 0], np.minimum(pts[-1][:, 1], x[:, 1] + ds[:, 0]))
                tuck = np.stack([pts[-1][:, 0] + side * ds[:, 0] * h.get("tuckOut", 0.05), y, pts[-1][:, 2] - ds[:, 0] * 0.94], 1)
                tuck, cn2, _ = col.push(tuck, off * h.get("tuckFlat", 0.3), 1.0)
                x, cn, hit = np.where(blk[:, None], tuck, x), np.where(blk[:, None], cn2, cn), hit | blk
            else:  # hair hangs beside the face, over the ears, leaving the cheeks clear
                lvl = (x[:, 1] >= f["chin"] + 0.02) & (x[:, 1] < f["eye"][1] + 0.045) & (x[:, 2] > f["c"][2] - 0.045)
                wide = col.e[0] - h.get("frame", 0.004) + 0.25 * lift
                x[:, 0] = np.where(lvl & (np.abs(x[:, 0]) < wide), side * np.minimum(wide, np.abs(x[:, 0]) + ds[:, 0] * 0.9), x[:, 0])
        dd = x - pts[-1]
        d = np.where(hit[:, None], nrm(dd * 0.7 + d * ds * 0.3), d)
        x = pts[-1] + nrm(x - pts[-1]) * ds
        pts.append(x.copy())
        out = np.where(hit[:, None], cn, nn[-1])
        out = nrm(out - d * (out * d).sum(1, keepdims=True))
        nn.append(nrm(nn[-1] * 0.4 + out * 0.6))
    return np.stack(pts, 1), np.stack(nn, 1)


def smooth_guides(p, it=2):
    q = p.copy()
    for _ in range(it):
        q[:, 1:-1] = q[:, 1:-1] * 0.5 + (q[:, :-2] + q[:, 2:]) * 0.25
    return q


def ribbons(P, N, width, colpick, cols, rng, taper=0.55, twist=0.25, v0=0.0, v1=1.0):
    n, s = P.shape[:2]
    T = nrm(np.gradient(P, axis=1))
    W = nrm(np.cross(T, N))
    tw = rng.normal(0, twist, n)[:, None, None]
    W = nrm(W * np.cos(tw) + N * np.sin(tw))
    t = np.linspace(0, 1, s)
    ww = width[:, None] * np.interp(t, [0, 0.12, 0.6, 1], [0.75, 1, 1, taper])[None]
    V = np.stack([P - W * ww[..., None] / 2, P + W * ww[..., None] / 2], 2)
    NN = np.stack([nrm(N - W * 0.45), nrm(N + W * 0.45)], 2)
    u0 = colpick / cols + 0.006
    U = np.zeros((n, s, 2, 2))
    U[..., 0, 0], U[..., 1, 0] = u0[:, None], u0[:, None] + 1 / cols - 0.012
    U[..., 1] = (v0 + (v1 - v0) * t)[None, :, None]
    TT = np.repeat(T[:, :, None], 2, 2)
    g = np.arange(n * s * 2).reshape(n, s, 2)
    q = np.concatenate([np.stack([g[:, :-1, 0], g[:, 1:, 0], g[:, 1:, 1]], -1).reshape(-1, 3), np.stack([g[:, :-1, 0], g[:, 1:, 1], g[:, :-1, 1]], -1).reshape(-1, 3)])
    return V.reshape(-1, 3), NN.reshape(-1, 3), U.reshape(-1, 2), TT.reshape(-1, 3), q


def hair_bones(b, f, h):
    """Three spring chains: front left, front right and back."""
    B = b.B
    lv = np.linspace(f["chin"] + 0.03, f["chin"] + 0.03 - h["length"] * 0.62, 4)
    zf, zb = B.joint[B.names.index("neck")][2] + 0.075, f["back"] + 0.0
    ch = {"hairL": (0.085, zf), "hairR": (-0.085, zf), "hairB": (0.0, zb - 0.01)}
    base = len(B.names)
    out = {}
    for name, (x, z) in ch.items():
        par = "head"
        for k in range(4):
            y = lv[k]
            b.extra_bones.append((f"{name}{k + 1}", par, [x * (1 + 0.12 * k), y, z + (0.02 * k if name != "hairB" else -0.004 * k)]))
            par = f"{name}{k + 1}"
            out[(name, k)] = base + len(b.extra_bones) - 1
    return lv, out


def hair_weights(V, b, f, h, lv, ids):
    B = b.B
    nb = len(B.names) + len(b.extra_bones)
    W = np.zeros((len(V), nb))
    hd = B.names.index("head")
    y = V[:, 1]
    k = np.interp(-y, -lv, np.arange(4))
    free = smoothstep(lv[0] + 0.035, lv[0] - 0.02, y)
    az = np.degrees(azimuth(V, np.array([0, 0, B.joint[B.names.index("neck")][2] + 0.005])))
    back = smoothstep(85, 125, np.abs(az))
    left = smoothstep(-0.02, 0.02, V[:, 0])
    share = {"hairB": back, "hairL": (1 - back) * left, "hairR": (1 - back) * (1 - left)}
    i0 = np.clip(np.floor(k).astype(int), 0, 2)
    fr = np.clip(k - i0, 0, 1)
    r = np.arange(len(V))
    for c, s in share.items():
        m = np.array([ids[(c, j)] for j in range(4)])
        W[r, m[i0]] += free * s * (1 - fr)
        W[r, m[i0 + 1]] += free * s * fr
    W[:, hd] += 1 - free
    return W


def build(b):
    B, h = b.B, dict(b.spec["hair"])
    if os.environ.get("CHAR_LOD") in ("game", "walker"):  # fewer, wider cards with fewer segments
        h.update(cards=int(h.get("cards", 420) * 0.4), steps=16, width=h.get("width", 0.026) * 1.4, partCards=70, edgeCards=140)
    if os.environ.get("CHAR_LOD") == "walker":  # street extras are only seen from a few metres
        far = 0.45 if int(os.environ.get("CHAR_TRIS", 18000)) < 10000 else 1.0  # the far version is a silhouette
        h.update(cards=int(b.spec["hair"].get("cards", 420) * (0.3 if h["style"] == "long" else 0.13) * far), steps=(11 if h["style"] == "long" else 9) - (3 if far < 1 else 0), width=b.spec["hair"].get("width", 0.026) * (2.3 if far == 1 else 3.4), partCards=int(24 * far), edgeCards=int(50 * far))
    rng = np.random.default_rng(h.get("seed", 4))
    line, f = hairline(B, h)
    extra = [(p, n) for p, n in getattr(b, "cloth_points", [])]
    col = Collider(B, extra)
    col.shell(f)
    n = h.get("cards", 420)
    roots, normals = scalp_roots(B, line, f, n, rng, h.get("pad", 0.002))
    # denser rows along the parting and hairline hide the scalp edge
    pr, pn = scalp_roots(B, line, f, 9000, rng, h.get("pad", 0.002))
    near = np.abs(pr[:, 0] - h.get("part", 0)) < 0.007 if h["style"] in ("long", "bob") else np.zeros(len(pr), bool)
    edge = (pr[:, 1] - line(azimuth(pr, f["c"])) < 0.012) & (np.abs(azimuth(pr, f["c"])) < 1.3)
    pick = np.concatenate([np.nonzero(near & (pr[:, 2] > f["c"][2] - 0.05))[0][: h.get("partCards", 70)], np.nonzero(edge)[0][: h.get("edgeCards", 60)]])
    roots, normals = np.concatenate([roots, pr[pick]]), np.concatenate([normals, pn[pick]])
    n = len(roots)
    az = np.abs(azimuth(roots, f["c"]))
    layer = rng.random(n)
    lift = h.get("lift", 0.004) + layer * h.get("volume", 0.014)
    length = h["length"] * (1 - h.get("vary", 0.18) * rng.random(n))
    group = np.zeros(n)
    if h["style"] == "long":
        group = (az < np.radians(h.get("frontAngle", 78))) & (rng.random(n) < h.get("frontShare", 0.72))
        length = np.where(group, length * h.get("frontLength", 0.92), length)
    P, N = grow(B, roots, normals, h, f, col, rng, length, lift, group.astype(int))
    if h["style"] == "long" and h.get("calm", 0):  # below the shoulders strands hang down; none may kick out sideways off the collar
        sy = f["chin"] - 0.06
        for i in range(1, P.shape[1]):
            low = P[:, i, 1] < sy
            d = P[:, i, [0, 2]] - P[:, i - 1, [0, 2]]
            lim = h["calm"] * np.linalg.norm(P[:, i] - P[:, i - 1], axis=1)
            dn = np.linalg.norm(d, axis=1)
            k = np.where(low & (dn > lim), lim / np.maximum(dn, 1e-9), 1.0)
            P[:, i:, [0, 2]] -= (d * (1 - k)[:, None])[:, None, :]
        for i in range(1, P.shape[1]):  # and still outside the collar and the back
            P[:, i] = col.push(P[:, i], lift + 0.008, 0)[0]
    P = smooth_guides(P, h.get("smooth", 2))
    width = h.get("width", 0.026) * rng.uniform(0.75, 1.25, n)
    cp = np.where(layer < 0.45, 0, np.where(layer < 0.75, 1, np.where(layer < 0.92, 2, 3)))
    if h.get("wispy", 0):  # along the hairline the cards are thin and sparse, so the edge shows strands and not a cut line
        dl = roots[:, 1] - line(azimuth(roots, f["c"]))
        fr = (dl < h["wispy"]) & (az < 1.6)
        cp = np.where(fr, np.where(rng.random(n) < 0.6, 3, 2), cp)
        width = np.where(fr, width * 0.75, width)
    V, NN, U, T, tri = ribbons(P, N, width, cp, 4, rng, h.get("taper", 0.5), h.get("twist", 0.25))
    s = P.shape[1]
    # occlusion: inner layers and roots are darker
    t = np.tile(np.repeat(np.linspace(0, 1, s), 2), n)
    ao = (0.45 + 0.55 * np.repeat(layer, s * 2)) * (0.62 + 0.38 * smoothstep(0, 0.25, t))
    ends = np.array(h.get("endTint", [1.25, 1.05, 1.0]))
    c = ao[:, None] * (1 + (ends - 1) * smoothstep(0.35, 1, t)[:, None])
    if h.get("streak"):
        st = h["streak"]
        a = np.degrees(azimuth(roots, f["c"]))
        sel = (a > st["az"][0]) & (a < st["az"][1]) & (roots[:, 1] > st.get("minY", 0)) & (rng.random(n) < st.get("share", 1))
        rel = np.array(st["color"], float) / np.maximum(np.array(h["color"], float), 1)
        rel = np.power(rel, 2.2)
        m = np.repeat(sel, s * 2)
        c[m] = (0.6 + 0.4 * ao[m])[:, None] * rel
    if h["style"] == "long":
        lv, ids = hair_bones(b, f, h)
        W = hair_weights(V, b, f, h, lv, ids)
    else:
        W = np.zeros((len(V), len(B.names) + len(b.extra_bones)))
        W[:, B.names.index("head")] = 1
    i, w = top4(W)
    tex = strand_texture(h.get("seed", 4), density=h.get("density", 1.0), curl=h.get("curl", 0), tip=h.get("tip", 0.35))
    lin = [float((x / 255) ** 2.2) * 4.2 for x in h["color"]]
    glow = [float(x) for x in h.get("glow", [0.26, 0.17, 0.13])]
    m = b.mat("hair", tex, factor=(*np.clip(lin, 0, 1), 1), roughness=1.0, alphaMode="MASK", alphaCutoff=0.4, doubleSided=True, extras={"glow": glow})
    b.add("hair", m, V, NN, U, tri, i, w, color=np.clip(c, 0, 4))
    b.prims[-1]["strand"] = T
