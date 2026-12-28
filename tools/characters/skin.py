"""Paints head and body skin texture sets by baking in UV space."""
import cv2
import numpy as np

import mh
import raster as R

HEAD_RECT = (0.636, 0.144, 0.999, 0.823)  # u0, v0, u1, v1 of the head island in hm08 UVs
LIPS_OUT = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
LIPS_IN = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191]
EYE_R = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246]
EYE_L = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466]


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(h, w, cell, seed):
    r = np.random.default_rng(seed)
    n = r.standard_normal((int(h / cell) + 3, int(w / cell) + 3)).astype(np.float32)
    return cv2.resize(n, (w, h), interpolation=cv2.INTER_CUBIC)


def lin(c):
    return np.power(np.asarray(c, np.float32) / 255, 2.2)


class HeadPainter:
    def __init__(self, body, spec, size=(1536, 2880), sheet=None, fit=None, mhskin=None):
        self.b, self.spec = body, spec
        w, h = size
        self.w, self.h = w, h
        b = mh.base()
        q = b.faces("body")
        uv = b.vt[b.fuv[q]]
        u0, v0, u1, v1 = HEAD_RECT
        c = uv.mean(1)
        # the head island, not the arm that also reaches this side of the sheet
        sel = (uv.min(1)[:, 0] > 0.638) & (uv.min(1)[:, 1] > 0.146) & (uv.max(1)[:, 1] < 0.82) & (b.v[b.f[q]].min(1)[:, 1] > 6.0)
        self.facesel = np.nonzero(q)[0][sel]
        f, fu = b.f[self.facesel], b.fuv[self.facesel]
        self.tr = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
        self.tu = np.concatenate([fu[:, [0, 1, 2]], fu[:, [0, 2, 3]]])
        self.uv = np.stack([(b.vt[:, 0] - u0) / (u1 - u0), 1 - (b.vt[:, 1] - v0) / (v1 - v0)], 1)
        px = self.uv * [w, h]
        ids, bar = R.raster(px, self.tu, w, h)
        self.mask = ids >= 0
        self.P = R.interp(ids, bar, self.tr, body.v.astype(np.float32))
        n = R.vertex_normals(body.v, np.concatenate([b.f[q][:, [0, 1, 2]], b.f[q][:, [0, 2, 3]]]))
        self.N = R.interp(ids, bar, self.tr, n.astype(np.float32))
        self.ids, self.bar = ids, bar
        self.sheet, self.fit, self.mhskin = sheet, fit, mhskin
        lm = spec.get("landmarks")
        if lm:
            tri, ba = np.array(lm["tri"]), np.array(lm["bar"])
            self.lm3 = dict(zip(lm["ids"], (body.v[tri] * ba[:, :, None]).sum(1)))

    def lmuv(self, idx):
        """Landmark pixel positions, found as the nearest painted texel to the 3D point."""
        from scipy.spatial import cKDTree
        if not hasattr(self, "_tree"):
            ys, xs = np.nonzero(self.mask & (self.N[..., 2] > 0.05))
            keep = slice(None, None, 3)
            self._tx = np.stack([xs, ys], 1)[keep]
            self._tree = cKDTree(self.P[ys, xs][keep])
        return self._tx[self._tree.query(np.array([self.lm3[i] for i in idx if i in self.lm3]))[1]].astype(np.float32)

    def polymask(self, idx, blur):
        m = np.zeros((self.h, self.w), np.uint8)
        cv2.fillPoly(m, [np.round(self.lmuv(idx)).astype(np.int32)], 255)
        return cv2.GaussianBlur(m, (0, 0), blur).astype(np.float32) / 255

    def project_sheet(self):
        """Lay the sheet views marked for texture onto the face. Returns colour (0-255) and weight."""
        s, f = self.sheet, self.fit
        P = self.P / (0.1 * self.b.k) + [0, self.b.y0, 0]
        ex = [R.interp(self.ids, self.bar, self.tr, mh.target(e).astype(np.float32)) for e in f["expr"]]
        col = np.zeros((self.h, self.w, 3), np.float32)
        wt = np.zeros((self.h, self.w), np.float32)
        for v in f["views"]:
            if not v["tex"]:
                continue
            Rm, sc, t, crop = np.array(v["R"], np.float32), v["s"], v["t"], v["crop"]
            q = (P + sum(a * float(e) for a, e in zip(ex, v["e"]))) @ Rm.T
            x = (q[..., 0] * sc + t[0]) * crop[2] + crop[0]
            y = -(q[..., 1] * sc + t[1]) * crop[2] + crop[1]
            c = cv2.remap(s, x.astype(np.float32), y.astype(np.float32), cv2.INTER_CUBIC).astype(np.float32)
            nz = np.clip((self.N @ Rm.T)[..., 2], 0, 1)
            w = ss(0.25, 0.7, nz) * self.mask * v["tex"]
            col += c * w[..., None]
            wt += w
        self.sharp = 960 * f["views"][0]["crop"][2] > 400  # big enough to show real brows, lashes and pores
        return col / np.maximum(wt, 1e-3)[..., None], np.clip(wt, 0, 1)


def blurm(img, mask, s):
    """Masked Gaussian blur at reduced size."""
    k = max(1, int(s // 4))
    m = mask.astype(np.float32)
    a = cv2.resize(img * (m[..., None] if img.ndim == 3 else m), None, fx=1 / k, fy=1 / k, interpolation=cv2.INTER_AREA)
    b = cv2.resize(m, None, fx=1 / k, fy=1 / k, interpolation=cv2.INTER_AREA)
    a, b = cv2.GaussianBlur(a, (0, 0), s / k), cv2.GaussianBlur(b, (0, 0), s / k)
    o = a / np.maximum(b, 1e-3)[..., None] if img.ndim == 3 else a / np.maximum(b, 1e-3)
    return cv2.resize(o, (img.shape[1], img.shape[0]), interpolation=cv2.INTER_LINEAR)


def dilate(img, mask, it=24):
    """Bleed colours past UV edges so mipmaps have no dark seams."""
    m = mask.astype(np.uint8)
    d, lab = cv2.distanceTransformWithLabels(1 - m, cv2.DIST_L2, 3, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(m)
    lut = np.zeros((lab.max() + 1, 2), np.int32)
    lut[lab[ys, xs]] = np.stack([ys, xs], 1)
    s = lut[lab]
    return img[s[..., 0], s[..., 1]]


OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
BROW_R = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46]
BROW_L = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]


def normal_from_height(h, strength):
    gx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3) / 8 * strength
    gy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3) / 8 * strength
    n = np.stack([-gx, gy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return np.clip(n * 127.5 + 127.5, 0, 255).astype(np.uint8)


def crop_mh(tex, rect, w, h):
    u0, v0, u1, v1 = rect
    n = tex.shape[0]
    M = np.array([[w / ((u1 - u0) * n), 0, -u0 * w / (u1 - u0)], [0, h / ((v1 - v0) * n), -(1 - v1) * h / (v1 - v0)]])
    return cv2.warpAffine(tex, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)


def flatten(img, mask, s, amount):
    """Reduce low-frequency tone changes that belong to the source photo set."""
    lo = blurm(img, mask, s)
    med = np.median(lo[mask], 0)
    return img - (lo - med) * amount


def lay_photo(H, pr, wt, base, tone):
    """Blend a close-up over the generic skin, keeping its real detail and taking most of its lighting out."""
    m = H.mask
    L = pr.mean(-1)
    skinpx = m & (wt > 0.5)
    core = skinpx & (H.polymask(OVAL, 6) > 0.9)
    ref = np.median(L[core])
    y = H.P[..., 1]
    x = np.abs(H.P[..., 0])
    edge = np.abs(H.lm3[127][0])
    brow = H.lm3[105][1]
    hair = blurm((L < ref * 0.62).astype(np.float32), m, 9)
    up = ss(brow - 0.004, brow + 0.008, y)                     # the real hairline is worth keeping
    side = ss(edge - 0.022, edge - 0.010, x)
    keep = 1 - ss(0.04, 0.3, hair) * side * (1 - up)
    # ...but not at the forehead corners: the photo's hair there falls its own way and shows as a flat grey patch under ours
    keep *= 1 - ss(0.04, 0.3, hair) * up * ss(edge * 0.5, edge * 0.72, x)
    chin = ss(H.lm3[152][1] - 0.012, H.lm3[152][1] + 0.012, y)
    a = ss(0.25, 1.0, wt) * keep * (1 - ss(edge - 0.012, edge + 0.004, x) * (1 - up)) * chin * (H.P[..., 2] > 0.0)
    a = blurm(a.astype(np.float32), m, 22)
    a = ss(0.25, 0.95, a) * np.clip(wt * 2, 0, 1)
    ok = m & (a > 0.3) & (hair < 0.05)
    lo = blurm(pr, ok, 70)
    med = np.median(lo[core], 0)
    r = np.clip(lo.mean(-1) / med.mean(), 0.55, 1.6)
    # shading made by the studio light goes; make-up and natural colour stay
    pr = pr / (1 + (r - 1) * np.where(r > 1, 0.85, 0.5))[..., None]
    mid = blurm(pr, ok, 22)
    r2 = np.clip(mid.mean(-1) / np.maximum(blurm(pr, ok, 70).mean(-1), 1), 0.5, 1)
    pr = pr / (1 + (r2 - 1) * 0.6)[..., None]              # eye sockets and under-eye shade: the game's own light adds those back
    sp = blurm(pr.mean(-1), ok, 6)
    hi = np.clip(sp / med.mean() - 1.03, 0, 1)
    pr = pr / (1 + hi * 0.9)[..., None]
    pr = pr * (np.array(tone, np.float32) / np.median(pr[core], 0))
    # skin folded away behind the open lids shows only in a blink; the photo has eyeball there
    for idx in (EYE_R, EYE_L):
        e = cv2.erode((H.polymask(idx, 1) * 255).astype(np.uint8), np.ones((5, 5), np.uint8))
        e = cv2.GaussianBlur(e, (0, 0), 1.5).astype(np.float32)[..., None] / 255
        ring = (cv2.dilate((e[..., 0] > 0.02).astype(np.uint8), np.ones((61, 61), np.uint8)) > 0) & (e[..., 0] < 0.02) & m
        pr = pr * (1 - e) + np.median(pr[ring], 0) * 0.8 * e
    for idx in (EYE_R, EYE_L):  # under-eye shade is taken down; the renderer shades the socket itself
        c3 = np.mean([H.lm3[i] for i in idx if i in H.lm3], 0)
        dq = (H.P - (c3 - [0, 0.012, 0])) / [0.022, 0.009, 0.03]
        under = np.exp(-((dq ** 2).sum(-1)) ** 1.5).astype(np.float32)
        fine, tgt = blurm(pr, ok, 9).mean(-1), blurm(pr, ok, 45).mean(-1)
        gain = np.clip(tgt / np.maximum(fine, 1), 1, 1.35)
        pr = pr * (1 + (gain - 1) * under * 0.65)[..., None]
    # carry the photo's own skin tone outwards so its edge never shows
    near = cv2.GaussianBlur(cv2.resize(ok.astype(np.float32), None, fx=0.125, fy=0.125, interpolation=cv2.INTER_AREA), (0, 0), 22)
    near = ss(0.02, 0.25, cv2.resize(near, (H.w, H.h)))[..., None]
    base = base + (blurm(pr, ok, 60) - blurm(base, m, 60)) * near
    return base * (1 - a[..., None]) + pr * a[..., None], a


def paint_head(H, tone, lip, liner=0.75, brow=1.0, bindi=None, seed=3, stubble=None, hair_mask=None, hair_col=(26, 18, 16), pores=1.0):
    """Returns albedo, normal, roughness (uint8). tone, lip: target sRGB colours."""
    m = H.mask
    mm = m[..., None]
    base = crop_mh(H.mhskin, HEAD_RECT, H.w, H.h)
    base = flatten(base, m, 160, 0.75)
    face = H.polymask(OVAL, 6)
    k_ = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (91, 91))
    face = cv2.GaussianBlur(cv2.erode(face, k_), (0, 0), 38)
    core = face > 0.9
    base = 128 + (base - np.median(base[core], 0)) * 0.55 - 128 + np.array(tone, np.float32)
    col = base
    pr, wt = None, None
    if H.sheet is not None:
        pr, wt = H.project_sheet()
        if H.sharp:
            col, face_a = lay_photo(H, pr, wt, base, tone)
        else:
            L = pr.mean(-1)
            lo = blurm(L, m & (wt > 0.2), 26)
            p = np.percentile(L[core & (wt > 0.5)], 62)
            over = np.clip(lo - p, 0, None) * 0.8           # take the studio highlights back out
            pr = pr * (1 - over / np.maximum(lo, 1))[..., None]
            sel = core & (wt > 0.6)
            gain = np.array(tone, np.float32) / np.median(pr[sel], 0)
            pr = pr * gain
            # lift the shadow the low-resolution lashes left around the eyes
            for idx in (EYE_R, EYE_L):
                e = cv2.GaussianBlur((H.polymask(idx, 3) * 255).astype(np.uint8), (0, 0), 30).astype(np.float32) / 255
                e = np.clip(e / e.max() * 1.25, 0, 1)[..., None] * 0.62
                lid = np.array(tone, np.float32) * [0.80, 0.72, 0.70]
                pr = pr * (1 - e) + lid * e
            a = face * ss(0.15, 0.6, wt)
            detail = base - blurm(base, m, 7)
            col = base * (1 - a[..., None]) + (pr + detail * 0.8) * a[..., None]
    sharp = pr is not None and H.sharp
    # mouth: crisp vermilion border over the soft colour
    lips = np.clip(H.polymask(LIPS_OUT, 3.2) , 0, 1)
    inner = H.polymask(LIPS_IN, 4)
    ln = noise(H.h, H.w, 5, seed + 1)
    creases = cv2.GaussianBlur(np.random.default_rng(seed).standard_normal((H.h, H.w)).astype(np.float32), (0, 0), sigmaX=9, sigmaY=1.4)
    creases /= creases.std()
    lc = np.array(lip, np.float32) * (1 + 0.045 * creases + 0.03 * ln)[..., None]
    if pr is not None:
        lc = lc * 0.6 + pr * 0.4
    lc = lc * (1 - 0.35 * inner)[..., None]
    la = 0.85 - 0.73 * face_a if sharp else 0.85  # a close-up already shows the real lips
    col = col * (1 - (la * lips)[..., None]) + lc * (la * lips)[..., None]
    # brows: single hairs, dense where the sheet is dark
    up = np.array([-1.0, 0.0])
    r = np.random.default_rng(seed)
    hairs = np.zeros((H.h, H.w), np.uint8)
    S = 4  # sub-pixel bits
    for side, idx in () if sharp else ((1, BROW_R), (-1, BROW_L)):
        poly = H.lmuv(idx)
        if pr is not None:
            bm = np.zeros((H.h, H.w), np.uint8)
            cv2.fillPoly(bm, [np.round(poly).astype(int)], 255)
            bm = cv2.dilate(bm, np.ones((41, 41), np.uint8)) > 0
            dk = np.clip(blurm(pr.mean(-1), m, 60) - pr.mean(-1) - 5, 0, 45) * bm
            # ignore lid shadow: keep the upper dark band only
            eye = H.lmuv(EYE_R if side == 1 else EYE_L)
            X = np.arange(H.w)[None]
            dk = dk * (X < eye[:, 0].min() - 34)
            prob = dk.ravel() / dk.sum()
            pts = r.choice(len(prob), int(360 * brow), p=prob)
            ys, xs = np.unravel_index(pts, dk.shape)
        else:
            top, bot = poly[:5], poly[5:][::-1]
            t = r.random(int(560 * brow)) ** 0.9
            q = np.sqrt(r.random(len(t))) * 0.5 * r.choice([-1, 1], len(t)) + 0.5
            k = t * 4
            i = np.clip(k.astype(int), 0, 3)
            fr = (k - i)[:, None]
            pp = (top[i] * (1 - fr) + top[i + 1] * fr) * (1 - q)[:, None] + (bot[i] * (1 - fr) + bot[i + 1] * fr) * q[:, None]
            xs, ys = pp[:, 0], pp[:, 1]
        yin, yout = poly[4, 1], poly[0, 1]
        for x, y in zip(xs, ys):
            t = np.clip((y - yin) / (yout - yin), 0, 1)
            ang = np.radians(72 - 78 * ss(0, 0.75, t) + r.normal(0, 7))
            out = np.sign(yout - yin)
            d = np.array([-np.sin(ang), out * np.cos(ang)])
            ln_ = r.uniform(17, 33) * (1 - 0.35 * t)
            p0 = np.array([x, y]) - d * ln_ * 0.4
            bend = np.array([0.0, out]) * ln_ * 0.12
            pts = np.array([p0, p0 + d * ln_ * 0.5 + bend * 0.4, p0 + d * ln_ + bend]) * (1 << S)
            cv2.polylines(hairs, [np.round(pts).astype(np.int32)], False, int(r.uniform(120, 235)), 1, cv2.LINE_AA, S)
    hm = cv2.GaussianBlur(hairs, (0, 0), 0.7).astype(np.float32) / 255
    soft = cv2.GaussianBlur(hairs, (0, 0), 6).astype(np.float32) / 255
    a = np.clip(hm * 0.8 + soft * 0.3, 0, 0.88)[..., None]
    col = col * (1 - a) + np.array([44, 29, 23], np.float32) * a
    # lash line
    for idx in (EYE_R, EYE_L):
        p = np.round(H.lmuv(idx) * 16).astype(np.int32)
        l = np.zeros((H.h, H.w), np.uint8)
        cv2.polylines(l, [p[8:]], False, 255, 9, cv2.LINE_AA, 4)
        cv2.polylines(l, [p[:9]], False, 60, 5, cv2.LINE_AA, 4)
        l = cv2.GaussianBlur(l, (0, 0), 2.6).astype(np.float32) / 255 * liner
        wide = cv2.GaussianBlur((l * 255).astype(np.uint8), (0, 0), 16).astype(np.float32) / 255 * (0.06 if sharp else 0.3)
        col = col * (1 - np.clip(l + wide, 0, 1))[..., None] + np.array([24, 14, 14], np.float32) * np.clip(l + wide, 0, 1)[..., None]
    if sharp:
        pores *= 1 - 0.55 * face_a
    n1 = noise(H.h, H.w, 1.6, seed + 5)
    n2 = noise(H.h, H.w, 3.4, seed + 6)
    n3 = noise(H.h, H.w, 40, seed + 7)
    pore = np.clip(-(n1 * 0.6 + n2 * 0.7) - 0.5, 0, 2)
    skinw = 1 - lips
    col = col * (1 - 0.022 * pores * pore * skinw + 0.012 * n3)[..., None]
    height = -pore * 0.4 * pores * skinw + creases * lips * 0.9 - (blurm(base.mean(-1), m, 8) - base.mean(-1)) * 0.03 * skinw + hm * 0.5
    if sharp:  # relief follows the photo: pores, lip creases, brow hairs
        g = col.mean(-1)
        height += np.clip(g - blurm(g, m, 4), -12, 12) * 0.045 * face_a
    if stubble is not None:
        d = np.clip(stubble(H) , 0, 1)
        dots = np.clip(noise(H.h, H.w, 1.5, seed + 9) - 0.55, 0, 1)
        k = np.clip(d * (0.24 + getattr(stubble, "dark", 0.0) + 0.5 * dots), 0, 0.92)
        col = col * (1 - k)[..., None] + np.array([34, 27, 26], np.float32) * k[..., None]
        height += dots * d * 0.5
    if hair_mask is not None:
        hmk = hair_mask(H)
        st = np.clip(0.5 + 0.5 * noise(H.h, H.w, 2.2, seed + 11), 0, 1)
        k = np.clip(hmk * 1.5 - st * 0.5, 0, 1)[..., None] * 0.96
        col = col * (1 - k) + np.array(hair_col, np.float32) * k
    rough = 0.6 + 0.03 * n3 + 0.03 * pore
    if hair_mask is not None:  # painted scalp under the hair is matte, or it shines grey through the roots
        rough = rough * (1 - k[..., 0]) + 0.95 * k[..., 0]
    if hasattr(H, "lm3"):
        nose = np.linalg.norm(H.P - H.lm3[4], axis=-1)
        fore = np.linalg.norm((H.P - H.lm3[9]) * [0.7, 1, 0.5], axis=-1)
        rough -= 0.09 * np.exp(-(nose / 0.022) ** 2) + 0.06 * np.exp(-(fore / 0.03) ** 2)
    rough = rough * (1 - lips) + 0.5 * lips
    if bindi:
        P0 = (H.lm3[9] * 0.45 + H.lm3[8] * 0.55) if not bindi.get("at") else H.lm3[bindi["at"]]
        d = np.hypot(H.P[..., 0] - P0[0], H.P[..., 1] - P0[1] - bindi.get("dy", 0)) + (H.P[..., 2] < 0.05) * 9
        k = 1 - ss(bindi["r"] - 0.0003, bindi["r"] + 0.0003, d)
        if pr is not None:  # find the one in the sheet and wipe it, then paint a crisp one there
            near = (np.linalg.norm(H.P - P0, axis=-1) < 0.014) & (np.abs(H.P[..., 0]) < 0.004)
            lum = blurm(pr.mean(-1), m, 6)
            q = H.P[near & (lum <= np.percentile(lum[near], 3))].mean(0)
            d = np.hypot(H.P[..., 0] - q[0] * 0.3, H.P[..., 1] - q[1]) + (H.P[..., 2] < 0.05) * 9
            k = 1 - ss(bindi["r"] - 0.0003, bindi["r"] + 0.0003, d)
            dd = np.exp(-(d / (bindi["r"] * 2.6)) ** 4)[..., None]
            col = col * (1 - dd) + np.median(col[(d < 0.012) & (d > 0.008)], 0) * dd
        col = col * (1 - k[..., None]) + np.array(bindi["color"], np.float32) * k[..., None]
        height += k * 3
        rough = rough * (1 - k) + 0.4 * k
    col = dilate(np.clip(col, 0, 255).astype(np.uint8), m)
    nm = dilate(normal_from_height(height.astype(np.float32), 1.0), m)
    return col, nm, dilate(np.clip(rough * 255, 0, 255).astype(np.uint8), m)


def paint_body(mhskin, tone, size=2048, nails=None, body=None, seed=9, hair=0, scalp=None, scalp_col=(26, 18, 16)):
    b = mh.base()
    q = np.nonzero(b.faces("body"))[0]
    f, fu = b.f[q], b.fuv[q]
    tr = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    tu = np.concatenate([fu[:, [0, 1, 2]], fu[:, [0, 2, 3]]])
    uv = np.stack([b.vt[:, 0], 1 - b.vt[:, 1]], 1) * size
    ids, bar = R.raster(uv, tu, size, size)
    m = ids >= 0
    P = R.interp(ids, bar, tr, body.v.astype(np.float32))
    img = cv2.resize(mhskin, (size, size), interpolation=cv2.INTER_CUBIC).astype(np.float32)
    img = flatten(img, m, 120, 0.7)
    ref = m & (P[..., 1] > 1.0) & (np.abs(P[..., 0]) < 0.2)
    img = (img - np.median(img[ref], 0)) * 0.6 + np.array(tone, np.float32)
    n1, n2, n3 = noise(size, size, 1.7, seed), noise(size, size, 5, seed + 1), noise(size, size, 60, seed + 2)
    img *= (1 + 0.006 * n1 + 0.004 * n2 + 0.012 * n3)[..., None]
    rough = 0.62 + 0.03 * n3
    height = 0.04 * n1 + (img.mean(-1) - blurm(img.mean(-1), m, 6)) * 0.03
    if nails:
        N = R.interp(ids, bar, tr, R.vertex_normals(body.v, tr).astype(np.float32))
        k = nail_mask(body, P, N, nails.get("toes", True))
        c = np.array(nails["color"], np.float32)
        img = img * (1 - k[..., None]) + c * k[..., None]
        rough = rough * (1 - k) + nails.get("rough", 0.18) * k
        height = height * (1 - k) + k * 1.2
    if scalp is not None:  # the head past the face texture gets the same painted roots, or pale skin shows through the hair there
        from types import SimpleNamespace
        st = np.clip(0.5 + 0.5 * noise(size, size, 2.2, seed + 11), 0, 1)
        k = np.clip(scalp(SimpleNamespace(P=P)) * m * 1.5 - st * 0.5, 0, 1) * 0.96
        img = img * (1 - k[..., None]) + np.array(scalp_col, np.float32) * k[..., None]
        rough = rough * (1 - k) + 0.95 * k
    return dilate(np.clip(img, 0, 255).astype(np.uint8), m), dilate(normal_from_height(height.astype(np.float32), 0.9), m), dilate(np.clip(rough * 255, 0, 255).astype(np.uint8), m)


def nail_mask(body, P, N, toes=True):
    raw = body.raw
    out = np.zeros(P.shape[:2], np.float32)
    for s in ("L", "R"):
        hand = body.fit(mh.bone_ends(raw, f"wrist.{s}")[0][None])[0]
        idx = [body.fit(mh.bone_ends(raw, f"finger{n}-1.{s}")[0][None])[0] for n in range(2, 6)]
        palm = np.cross(idx[0] - hand, idx[3] - hand)
        palm /= np.linalg.norm(palm)
        if palm[1] < 0 and s == "L" or palm[1] < 0:
            palm = -palm
        lst = [(f"finger{n}-3.{s}", palm, 0.0052, 0.0115) for n in range(1, 6)]
        for bone, up, rad, ln in lst:
            a, t = (body.fit(x[None])[0] for x in mh.bone_ends(raw, bone))
            ax = (t - a) / np.linalg.norm(t - a)
            if bone.startswith("finger1"):
                side = np.cross(ax, up)
                up = side * (1 if np.dot(side, idx[0] - a) < 0 else -1) * 0.75 + up * 0.5
            up = up - ax * np.dot(up, ax)
            up /= np.linalg.norm(up)
            w = np.cross(ax, up)
            d = P - t
            al, sd = d @ ax, d @ w
            facing = N @ up
            e = np.maximum(np.abs(sd) / rad, np.abs(al + ln * 0.35) / (ln * 0.62))
            e = np.hypot(np.abs(sd) / rad, np.clip(np.abs(al + ln * 0.35) / (ln * 0.62), 0, 9) ** 2)
            out = np.maximum(out, (1 - ss(0.92, 1.05, e)) * ss(0.35, 0.55, facing))
    return out
