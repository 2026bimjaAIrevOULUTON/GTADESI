import os
"""Garments for each character, built from the spec's "outfit" list."""
import numpy as np

import cloth as C
import mh
import raster as R
from body import smoothstep, top4


def J(B, n):
    return B.joint[B.names.index(n)]


class Dress:
    def __init__(self, b):
        self.b, self.B = b, b.B
        self.skin = C.Skin(b.B)
        m = mh.base()
        q = np.nonzero(m.faces("body"))[0]
        self.tri = R.quads_to_tris(m.f[q])
        # head island is never part of a garment
        self.tri = self.tri[self.B.v[self.tri][:, :, 1].max(1) < J(self.B, "head")[1] - 0.01]
        self.v = self.B.v
        self.n = self.skin.n
        b.covered = np.zeros(len(self.v), bool)
        b.cloth_points = []
        self.W = self.B.W
        idx = lambda *k: [self.B.names.index(x) for x in k]
        arms = [i for i, n in enumerate(self.B.names) if any(x in n for x in ("UpperArm", "LowerArm", "Hand", "Thumb", "Index", "Middle", "Ring", "Little"))]
        self.arm = self.W[:, arms].sum(1)
        self.fore = self.W[:, [i for i in arms if "UpperArm" not in self.B.names[i]]].sum(1)
        tight, self.skin = self.dress_form(14)
        self.loose_form, self.loose = self.dress_form(50)
        self.form, self.v, self.n = tight, tight.v, self.skin.n

    def dress_form(self, it):
        """Clothes are fitted to a smoothed form, like a tailor's dummy, so cloth spans the chest and the top of the legs instead of tracing the body."""
        import copy
        v, n = self.B.v, self.skin.n
        x, y, z = v.T
        K = self.b.spec.get("height", 1.65) / 1.65
        regions = [smoothstep(1.07 * K, 1.14 * K, y) * smoothstep(1.35 * K, 1.28 * K, y) * smoothstep(-0.01, 0.04, z) * (self.arm < 0.3),
                   smoothstep(0.66 * K, 0.72 * K, y) * smoothstep(0.92 * K, 0.85 * K, y) * smoothstep(0.11, 0.07, np.abs(x))]
        L = C.lap(self.tri, len(v))
        f = v.copy()
        for ri, w in enumerate(regions):
            g = f.copy()
            for _ in range(it):
                g += (w * 0.6)[:, None] * (L @ g - g)
            r = ((v - g) * n).sum(1)[w > 0.5]
            g += n * ((np.maximum(r, 0).max() + 0.001 if ri == 0 else np.percentile(np.maximum(r, 0), 97)) * w)[:, None]  # sized back up so nothing pokes through; over the chest that means past the highest point, so the form has no point at all
            f = g
        form = copy.copy(self.B)
        form.v = f
        return form, C.Skin(form)

    def clear(self, q, margin=0.004, it=3):
        """Keep an outer garment outside everything already worn."""
        from scipy.spatial import cKDTree
        for p, n in self.b.cloth_points:
            t = cKDTree(p)
            for _ in range(it):
                d, i = t.query(q, k=3)
                m = n[i].mean(1)
                m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
                sd = np.einsum("nki,nki->nk", q[:, None] - p[i], n[i]).mean(1)
                q = q + m * np.where(d[:, 0] < 0.03, np.clip(margin - sd, 0, 0.03), 0)[:, None]
        return q

    def hang(self, q, a, zmid, step=0.012, side=0.19):
        """Front panels fall like cloth from the shoulders: a straight line to the fullest point of the chest, then straight down."""
        front = (a < 0.3) & (q[:, 2] > zmid) & (np.abs(q[:, 0]) < side + 0.03)
        xs = np.arange(-side - 0.03, side + 0.031, step)
        ys = np.linspace(q[front, 1].min(), q[front, 1].max(), 80)
        Z = np.full((len(xs), len(ys)), -1.0)
        for i, x0 in enumerate(xs):
            m = front & (np.abs(q[:, 0] - x0) < step)
            if m.sum() < 6:
                continue
            p = q[m][:, 1:]
            p = p[np.argsort(p[:, 0])]
            hull = []
            for pt in p:  # upper hull of height against depth
                while len(hull) > 1 and (hull[-1][0] - hull[-2][0]) * (pt[1] - hull[-2][1]) - (hull[-1][1] - hull[-2][1]) * (pt[0] - hull[-2][0]) >= 0:
                    hull.pop()
                hull.append(pt)
            hull = np.array(hull)
            Z[i] = np.interp(ys, hull[:, 0], hull[:, 1])
        ok = Z[:, 0] > -1
        from scipy.interpolate import RegularGridInterpolator
        Zs = Z[ok]
        Zs = (np.roll(Zs, 1, 0) + 2 * Zs + np.roll(Zs, -1, 0)) / 4 if len(Zs) > 3 else Zs
        Zs[0], Zs[-1] = Z[ok][0], Z[ok][-1]
        from scipy import ndimage
        Zg = ndimage.gaussian_filter(Zs, (1.5, 3), mode="nearest")  # the fall is one soft span: no corner or point where it leaves the chest
        Zs = Zg + 0.6 * max(0.0, float((Zs - Zg).max()))
        f = RegularGridInterpolator((xs[ok], ys), Zs, bounds_error=False, fill_value=None)
        z = f(q[:, [0, 1]])
        k = front * smoothstep(side + 0.03, side - 0.03, np.abs(q[:, 0]))
        out = q.copy()
        out[:, 2] = np.where(front, q[:, 2] + np.clip(z - q[:, 2], 0, 0.08) * k, q[:, 2])
        return out

    def along(self, a, c, v=None):
        """Signed distance along a bone, measured from its start."""
        v = self.v if v is None else v
        a, c = J(self.B, a), J(self.B, c)
        d = (c - a) / np.linalg.norm(c - a)
        return (v - a) @ d

    def emit(self, name, mat, v, tri, uv, W=None, thick=0.0025, color=None, n=None, collide=False, vn=None):
        n = R.vertex_normals(v, tri) if n is None else n
        W = self.skin.weights(v, blur=tri) if W is None else W
        if thick:
            u, add, q = C.rim(v, n, tri, thick)
            v = np.concatenate([v, add])
            n = np.concatenate([n, n[u]])
            uv = np.concatenate([uv, uv[u] + 0.002])
            W = np.concatenate([W, W[u]])
            if color is not None:
                color = np.concatenate([color, color[u] * 0.8])
            tri = np.concatenate([tri, q])
        i, w = top4(W)
        self.b.add(name, mat, v, n, uv, tri, i, w, color=color)
        if collide:
            self.b.cloth_points.append((v, n))

    def material(self, name, color, kind, tile=None, rough=0.85, sheen=0.35, normal=1.0, spec=0.45, metal=0.0):
        alb, nm = C.fabric(kind, seed=len(name))
        c = np.clip(alb[..., None] * np.array(color, np.float32), 0, 255).astype(np.uint8)
        m = self.b.mat(name, c, nm, roughness=rough, metal=metal, doubleSided=True, extras={"sheen": sheen, "spec": spec, "sheenColor": int("%02x%02x%02x" % tuple(int(min(255, x * 0.6 + 60)) for x in color), 16)})
        self.b.g.j["materials"][m]["normalTexture"]["scale"] = normal
        return m

    def folds(self, v, n, amp, seed=0, freq=26, mask=None):
        """Low-frequency cloth folds pushed along the normal."""
        r = np.random.default_rng(seed)
        f = np.zeros(len(v))
        for _ in range(7):
            d = r.normal(0, 1, 3) * [1, 0.55, 1]
            d /= np.linalg.norm(d)
            w = v @ d * freq * r.uniform(0.7, 2.0) + r.uniform(0, 6) + 1.2 * np.sin(v[:, 1] * freq * 0.6 + r.uniform(0, 6))
            f += (1 - np.abs(np.sin(w))) ** 2.2
        f = f / 7 - 0.28
        return v + n * (f * amp * (1 if mask is None else mask))[:, None]

    # ------------------------------------------------------------------
    def leggings(self, o):
        v = self.v
        waist, ankle = o.get("waist", 1.035), o.get("ankle", 0.115)
        s = np.minimum(waist - v[:, 1] - 0.006 * np.cos(np.arctan2(v[:, 0], v[:, 2])), v[:, 1] - ankle)
        s = np.where(self.arm > 0.3, -0.05, s)
        t, p, n = C.clip(self.tri, s, v, self.n)
        t, p, n = C.subdivide(t, p, n)
        q = C.smooth(p, t, 5, 0.5)
        q = (self.loose if o.get("loose") else self.skin).push(q, np.full(len(q), o.get("loose", 0.0028)))
        if o.get("loose"):  # trousers hang straighter than the leg under them
            sm = C.smooth(q, t, 40, 0.5)
            q = sm + R.vertex_normals(sm, t) * (o["loose"] * 1.2)
            q = self.loose.push(q, np.full(len(q), o["loose"] * 0.8))  # smoothing must not shrink the leg
        # the front panel between the hips spans flat like real fabric under tension; cloth never outlines the body there
        hy = J(self.B, "leftUpperLeg")[1]
        w = smoothstep(hy - 0.075, hy - 0.035, q[:, 1]) * smoothstep(hy + 0.15, hy + 0.09, q[:, 1]) * smoothstep(0.11, 0.06, np.abs(q[:, 0])) * (q[:, 2] > 0)
        sel = np.nonzero(w > 0)[0]
        if len(sel):
            zb = q[:, 2].copy()
            bins = np.floor((q[sel, 1] - q[sel, 1].min()) / 0.006).astype(int)
            for b_ in np.unique(bins):
                ii = sel[bins == b_]
                zb[ii] = q[ii, 2].max()
            q[:, 2] += w * (zb - q[:, 2])
            keep = q.copy()
            sm = C.smooth(q, t, 30, 0.5)
            q = keep + (sm - keep) * np.clip(w * 1.5, 0, 1)[:, None]
            q[:, 2] += 0.004 * w
        n = R.vertex_normals(q, t)
        # bunching at the ankle, pull lines behind the knee and at the hip crease
        y = q[:, 1]
        k = 0.9 * smoothstep(ankle + 0.09, ankle, y) + 0.5 * np.exp(-((y - J(self.B, "leftLowerLeg")[1]) / 0.05) ** 2) + 0.3 * np.exp(-((y - J(self.B, "leftUpperLeg")[1]) / 0.05) ** 2)
        q = q + n * (0.0022 * k * np.sin(y * 520 + 2 * np.sin(np.arctan2(q[:, 0] - np.sign(q[:, 0]) * 0.13, q[:, 2]) * 2)))[:, None]
        # waistband ridge
        q += n * (0.0014 * smoothstep(waist - 0.047, waist - 0.044, y))[:, None]
        n = R.vertex_normals(q, t)
        col = np.ones((len(q), 3))
        col *= (1 - 0.35 * np.exp(-((y - (waist - 0.0455)) / 0.0018) ** 2))[:, None]
        m = self.material("cloth_leggings", o["color"], o.get("fabric", "knit"), rough=0.92, sheen=o.get("sheen", 0.5), normal=o.get("normal", 0.45))
        self.emit("leggings", m, q, t, C.tangent_uv(q, 0.09) * [1, 1], color=col, collide=bool(o.get("loose")))
        self.b.covered |= (s > 0.012)

    def croptop(self, o):
        v = self.v
        x, y, z = v.T
        lo, neck = o.get("low", 1.115), o.get("neck", 1.285)
        front = z > J(self.B, "leftUpperArm")[2] - 0.0
        ax = np.abs(x)
        scoop = np.where(front, neck, neck + 0.02) + 3.2 * np.clip(ax - 0.045, 0, 0.1)
        strap = np.minimum(0.118 - ax, ax - 0.02 + 10 * (scoop - y > 0))
        arm = 0.128 + 0.25 * np.clip(1.25 - y, 0, 0.1) - ax
        if o.get("sides"):  # a blouse closes up to the arm; no open side
            arm = np.full(len(v), 1.0)
        s = np.minimum.reduce([y - lo, scoop - y, arm + 0.0 * strap])
        s = np.where(self.arm > (0.35 if o.get("sides") else 0.5), -0.03, s)
        t, p = C.clip(self.tri, s, v)
        t, p = C.subdivide(t, p)
        q = C.smooth(p, t, 30, 0.6)  # cut on the smoothed dress form, so the cloth shows a soft shape and no detail of the body
        q = self.loose.push(q, np.full(len(q), 0.014))  # well clear of the body, which is removed under it
        q = C.smooth(q, t, 10, 0.5)
        q = self.loose.push(q, np.full(len(q), 0.012))
        q = C.smooth(q, t, 4, 0.5)
        # the chest is one soft span: each level is pulled out to its convex outline, then ironed, so no small shape of the body shows
        from scipy.spatial import ConvexHull
        K = self.b.spec.get("height", 1.65) / 1.65
        w = smoothstep(1.08 * K, 1.14 * K, q[:, 1]) * smoothstep(1.37 * K, 1.32 * K, q[:, 1]) * smoothstep(-0.03, 0.02, q[:, 2])
        _, wid = np.unique(np.round(q / 2e-5).astype(np.int64), axis=0, return_inverse=True)  # seams in the base mesh are not edges of the garment
        wid = wid.ravel()
        e = np.sort(wid[np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])], 1)
        ue, cnt = np.unique(e, axis=0, return_counts=True)
        onb = np.isin(wid, np.unique(ue[cnt == 1]))
        if o.get("sides"):  # a blouse's hem is ironed with the rest, so the span runs clean to its lower edge
            hemv = onb & (q[:, 1] <= lo * K + 0.03)
            hemy = q[hemv, 1].copy()
            onb &= q[:, 1] > lo * K + 0.03
        w[onb] = 0  # the cut edges stay where they are
        L = C.lap(t, len(q))
        from scipy.spatial import cKDTree
        bd = cKDTree(q[onb]).query(q)[0]
        w = w * (smoothstep(0.012, 0.03, bd) if o.get("sides") else smoothstep(0.02, 0.055, bd))
        edge = np.ones(len(q))
        edge[onb] = 0
        for _ in range(8):
            edge = np.minimum(edge, L @ edge)
        for _ in range(3):
            w = np.minimum(w, L @ w + 0.0)
        for rep in range(2):
            bins = np.round(q[:, 1] / 0.006).astype(int)
            for bb in np.unique(bins[w > 0]):
                i = np.where(bins == bb)[0]
                if len(i) < 8:
                    continue
                P = q[i][:, [0, 2]]
                c = P.mean(0)
                try:
                    H = P[ConvexHull(P).vertices]
                except Exception:
                    continue
                d = P - c
                r = np.linalg.norm(d, axis=1)
                u = d / np.maximum(r, 1e-9)[:, None]
                A, Bv = H, np.roll(H, -1, 0) - H
                # distance along each ray to the hull outline
                rh = r.copy()
                for a0, b0 in zip(A, Bv):
                    den = u[:, 0] * b0[1] - u[:, 1] * b0[0]
                    ok = np.abs(den) > 1e-12
                    tt = np.where(ok, ((a0[0] - c[0]) * b0[1] - (a0[1] - c[1]) * b0[0]) / np.where(ok, den, 1), -1)
                    ss = np.where(ok, ((a0[0] - c[0]) * u[:, 1] - (a0[1] - c[1]) * u[:, 0]) / np.where(ok, den, 1), -1)
                    hit = (tt > 0) & (ss >= -1e-6) & (ss <= 1 + 1e-6)
                    rh = np.where(hit, np.maximum(rh, tt), rh)
                P2 = c + u * (r + (rh - r) * w[i])[:, None]
                q[i, 0], q[i, 2] = P2[:, 0], P2[:, 1]
            # a wide blur of the depth, so the front is one rounded span with no peak
            from scipy.spatial import cKDTree
            fr = np.where(w > 0)[0]
            pts = q[fr][:, :2]
            nb = cKDTree(q[q[:, 2] > 0][:, :2])
            zz = q[q[:, 2] > 0][:, 2]
            dd, ii = nb.query(pts, k=min(400, len(zz)), distance_upper_bound=0.09)
            ok = np.isfinite(dd)
            g = np.exp(-0.5 * (dd / 0.03) ** 2) * ok
            zs = (g * zz[np.where(ok, ii, 0)]).sum(1) / np.maximum(g.sum(1), 1e-9)
            q[fr, 2] += (zs - q[fr, 2]) * w[fr]
            for _ in range(20):
                q += (w * 0.5)[:, None] * (L @ q - q)
        if o.get("sides"):
            q[hemv, 1] = hemy  # the hem keeps its straight cut
        q += R.vertex_normals(q, t) * (0.006 * w)[:, None]
        near = bd < 0.05  # by the armholes and neck the skin is still there underneath: stay outside it
        if near.any():
            q[near] = self.skin.push(q[near], np.full(int(near.sum()), 0.004))
        n = R.vertex_normals(q, t)
        yy = q[:, 1]
        q += n * (0.0012 * smoothstep(lo + 0.03, lo + 0.027, yy))[:, None]
        col = np.ones((len(q), 3)) * (1 - 0.3 * np.exp(-((yy - (lo + 0.0285)) / 0.0016) ** 2))[:, None]
        m = self.material("cloth_top", o["color"], "knit", rough=0.8, sheen=0.4, normal=0.35)
        self.emit("top", m, q, t, C.tangent_uv(q, 0.08), color=col, collide=True)
        cov = s > np.where((y > lo + 0.03) & (y < 1.3 * (self.b.spec.get("height", 1.65) / 1.65)) & (z > 0), 0.005, 0.012)  # on the chest the skin goes almost to the armhole, so none of it can show through the cloth
        from scipy.spatial import cKDTree as _T
        dd, _ = _T(v[cov]).query(v, distance_upper_bound=1e-4)
        self.b.covered |= cov | (np.isfinite(dd) & (s > 0.004))  # the base mesh has doubled vertices along its seams

    def shirt(self, o):
        """Shirt with real folds. open: worn open at the front."""
        B, v = self.B, self.v
        x, y, z = v.T
        hem, neck = o.get("hem", 0.84), J(B, "neck")[1]
        K = self.b.spec.get("height", 1.65) / 1.65  # heights below were set on a 1.65 m figure
        ease = o.get("ease", 0.016)
        sl = o.get("sleeve", 0.06)  # how far past the elbow
        S = {s: self.along(f"{s}LowerArm", f"{s}Hand") for s in ("left", "right")}
        side = np.where(x > 0, S["left"], S["right"])
        on_arm = self.arm > 0.5
        cz = J(B, "neck")[2]
        # neckline: circle round the neck, lower at the front
        nr = np.hypot(x / 0.072, (z - cz - 0.012) / 0.078)
        plane = neck - 0.028 + 0.012 * np.clip((cz - z) / 0.05, -1, 1) - 0.02 * smoothstep(0.0, 0.09, z - cz)
        neckf = np.maximum(plane - y, np.minimum((nr - 1) * 0.05, neck - 0.012 - y))
        body = np.minimum(y - (hem - 0.02), neckf)
        s = np.where(on_arm, sl - side, body)
        s = np.where((y < hem + 0.1) & (self.arm > 0.02) & (np.abs(x) > 0.24), -0.05, s) if hem < 0.8 else s
        t, p, a = C.clip(self.tri, s, v, self.arm[:, None])
        t, p, a = C.subdivide(t, p, a, keep=True)  # the draped shirt needs its full mesh
        a = a[:, 0]
        q = C.smooth(p, t, 30, 0.6)
        # hangs from chest and shoulder blades: below the bust the cloth falls straight
        yy = q[:, 1]
        down = smoothstep(1.2 * K, hem, yy) * (1 - a)
        q = self.loose.push(q, ease * (0.45 + 0.55 * smoothstep(1.36 * K, 1.2 * K, yy)) + a * 0.004 + down * o.get("flare", 0.014))
        q = C.smooth(q, t, 14, 0.5)
        q = self.loose.push(q, np.full(len(q), 0.007))
        if o.get("sim", True):
            import drape
            q = drape.drape(self, q, t, pin=smoothstep(1.27 * K, 1.33 * K, q[:, 1]) * (1 - a), key=(self.b.spec["id"], "shirt"), frames=o.get("frames", 26))
            q = self.loose.push(q, np.full(len(q), 0.004), 2)
        n = R.vertex_normals(q, t)
        waist = np.exp(-((q[:, 1] - 1.02 * K) / 0.12) ** 2)
        q = self.folds(q, n, o.get("folds", 0.007), seed=5, freq=24, mask=0.35 + 0.65 * np.maximum(waist, a))
        q = self.loose.push(q, np.full(len(q), 0.004), 2)
        q = self.clear(q)
        q = self.hang(q, a, J(B, "chest")[2] + 0.03)
        sd_ = np.abs(q[:, 0]) > 0.1  # at the sides, under the arm, the shirt stays outside the top worn under it
        q[sd_] = self.clear(q[sd_], margin=0.007, it=4)
        q = C.smooth(q, t, 3, 0.4)
        if o.get("open"):
            w0, w1 = o["open"]
            cut = np.abs(q[:, 0]) - np.interp(q[:, 1], [hem, 1.05 * K, 1.25 * K, neck], [w1, (w0 + w1) / 2, w0, w0 * 1.02])
            fld = np.where(q[:, 2] > 0.03, cut, 0.05)
        else:
            fld = np.full(len(q), 0.05)
        # shirt-tail hem: longer front and back, higher at the side seams
        ang = np.abs(np.arctan2(q[:, 0], q[:, 2] - 0.02))
        fld = np.minimum(fld, np.where(a > 0.3, 0.05, q[:, 1] - hem - 0.022 * np.sin(ang) ** 4))
        t, q, a = C.clip(t, fld, q, a[:, None])
        a = a[:, 0]
        q = C.smooth(q, t, 1, 0.3)
        n = R.vertex_normals(q, t)
        col = np.ones((len(q), 3))
        m = self.material("cloth_shirt", o["color"], "weave", rough=0.88, sheen=o.get("sheen", 0.25), normal=0.4, spec=0.3)
        uv = C.tangent_uv(q, 0.11)
        self.emit("shirt", m, q, t, uv, color=col, thick=0.003, collide=True)
        self.shirt_mesh = (q, t, n)
        self.cuffs(m, q, t, a, o)
        self.collar(m, q, t, o)
        if o.get("buttons", True):
            self.buttons(q, t, o)
        deep = np.where(on_arm, sl - side, np.minimum(y - hem - 0.03, neckf)) > 0.02
        if o.get("open"):
            deep &= ~((z > 0.02) & (np.abs(x) < o["open"][1] + 0.05) & ~on_arm)
        self.b.covered |= deep

    def strip(self, name, m, path, prof, closed, W=None, uvs=0.11, thick=0.0):
        """Sweep a 2D profile (out, up) list along a path. path: (n,3); frames from out/up arrays."""
        P, O, U = path
        k = len(prof)
        V = np.concatenate([P + O * a[..., None] + U * b[..., None] for a, b in prof]) if isinstance(prof[0][0], np.ndarray) else np.concatenate([P + O * a + U * b for a, b in prof])
        n = len(P)
        g = np.arange(n * k).reshape(k, n)
        j = np.arange(n) if closed else np.arange(n - 1)
        j1 = (j + 1) % n
        q = np.concatenate([np.concatenate([np.stack([g[i, j], g[i, j1], g[i + 1, j1]], 1), np.stack([g[i, j], g[i + 1, j1], g[i + 1, j]], 1)]) for i in range(k - 1)])
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        uv = np.stack([np.tile(s, k), np.repeat(np.arange(k) * 0.012, n)], 1) / uvs
        W = self.skin.weights(V, blur=q) if W is None else W
        self.emit(name, m, V, q, uv, W=W, thick=0, color=np.ones((len(V), 3)))
        return V, q

    def cuffs(self, m, q, t, a, o):
        for s, sg in (("left", 1), ("right", -1)):
            best = None
            for l in C.loops(t):
                if len(l) > 12 and a[l].mean() > 0.6 and np.sign(q[l][:, 0].mean()) == sg:
                    best = l
                    break
            if best is None:
                continue
            P = resample(q[best], 48)
            ax = J(self.B, f"{s}Hand") - J(self.B, f"{s}LowerArm")
            ax /= np.linalg.norm(ax)
            c = P.mean(0)
            rad = P - c
            rad -= ax * (rad @ ax)[:, None]
            r = np.linalg.norm(rad, axis=1, keepdims=True)
            O = rad / r
            # settle the ring to a clean band square to the arm
            P = c + O * (r * 0.4 + r.mean() * 0.6) - ax * 0.002
            P = self.skin.push(P, np.full(len(P), 0.006))
            U = np.tile(-ax, (len(P), 1))
            h = o.get("cuff", 0.045)
            wob = 0.0012 * np.sin(np.linspace(0, 2 * np.pi * 5, len(P)))[:, None]
            P = P + O * wob
            prof = [(-0.002, 0.004), (0.0005, -0.002), (0.0045, -0.002), (0.0065, 0.003), (0.0068, h * 0.5), (0.0062, h - 0.002), (0.0035, h), (0.0, h - 0.004)]
            self.strip(f"cuff_{s}", m, (P, O, U), prof, True)

    def collar(self, m, q, t, o):
        B = self.B
        cz = J(B, "neck")[2]
        ny = J(B, "neck")[1]
        w0 = o["open"][0] if o.get("open") else 0.0
        p = q[np.unique(C.edges(t))]  # the neck edge of the shirt itself, sampled by angle
        p = p[(np.hypot(p[:, 0], p[:, 2] - cz - 0.01) < 0.125) & (p[:, 1] > ny - 0.13)]
        p = p[~((np.abs(p[:, 0]) < w0 + 0.004) & (p[:, 2] > cz + 0.03))]
        an = np.arctan2(p[:, 0], -(p[:, 2] - cz - 0.01))  # 0 = back of the neck
        bins = np.linspace(-np.pi, np.pi, 49)
        k = np.digitize(an, bins)
        P = np.array([p[k == i][np.argsort(-p[k == i][:, 1])[:4]].mean(0) for i in range(1, 49) if (k == i).any()])
        P = resample(P, 56, closed=False)
        for _ in range(5):
            P = np.concatenate([P[:1], (P[:-2] + P[1:-1] * 2 + P[2:]) / 4, P[-1:]])
        P = self.skin.push(P, np.full(len(P), 0.007))
        c = np.array([0, 0, cz + 0.006])
        O = P - c
        O[:, 1] = 0
        O /= np.linalg.norm(O, axis=1, keepdims=True)
        U = np.tile([0, 1.0, 0], (len(P), 1))
        s = np.linspace(-1, 1, len(P))
        e = np.abs(s)
        end = smoothstep(1.0, 0.86, e)                       # the collar runs out to nothing at the front edges
        stand = 0.020 * end
        fall = (0.030 + 0.008 * smoothstep(0.5, 0.9, e)) * end
        spread = (0.010 + 0.008 * smoothstep(0.5, 0.9, e)) * end
        one = np.ones(len(P))
        prof = [(0.0 * one, -0.003 * one), (-0.002 * one, stand * 0.55), (-0.002 * one, stand), (0.002 * one, stand + 0.004), (0.007 * one, stand + 0.001),
                (0.010 * one + spread * 0.35, stand - fall * 0.45), (0.010 * one + spread, stand - fall), (0.007 * one + spread, stand - fall - 0.001), (0.006 * one + spread * 0.3, stand - fall * 0.45)]
        V, tri = self.strip("collar", m, (P, O, U), prof, False)

    def buttons(self, q, t, o):
        hem = o.get("hem", 0.84)
        m = self.b.mat("button", factor=(0.012, 0.012, 0.014, 1), roughness=0.3)
        w0, w1 = o.get("open", (0.0, 0.0))
        front = q[:, 2] > 0.05
        V, N, T = [], [], []
        ys = np.arange(hem + 0.06, 1.30, 0.082)
        n = R.vertex_normals(q, t)
        for y in ys:
            x = np.interp(y, [hem, 1.05, 1.25, 1.4], [w1, (w0 + w1) / 2, w0, w0]) + 0.011 if o.get("open") else 0.0
            i = np.nonzero(front)[0][np.argmin(np.hypot(q[front][:, 0] - x, q[front][:, 1] - y))]
            c, nn = q[i] + n[i] * 0.001, n[i]
            u = np.cross([0, 1, 0], nn)
            u /= np.linalg.norm(u)
            w = np.cross(nn, u)
            k = sum(len(a) for a in V)
            a = np.linspace(0, 2 * np.pi, 13)[:-1]
            ring = lambda r, h: c + nn * h + r * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w)
            V.append(np.concatenate([ring(0.0052, 0), ring(0.0052, 0.0018), ring(0.0040, 0.0024), (c + nn * 0.0015)[None]]))
            N.append(np.concatenate([(ring(1, 0) - c), nn * 0.6 + (ring(1, 0) - c) * 0.6, np.tile(nn, (12, 1)), nn[None]]))
            f = []
            for r in range(2):
                for j in range(12):
                    j2 = (j + 1) % 12
                    f += [[r * 12 + j, r * 12 + j2, (r + 1) * 12 + j2], [r * 12 + j, (r + 1) * 12 + j2, (r + 1) * 12 + j]]
            f += [[24 + j, 24 + (j + 1) % 12, 36] for j in range(12)]
            T.append(np.array(f) + k)
        V, N, T = np.concatenate(V), np.concatenate(N), np.concatenate(T)
        N /= np.linalg.norm(N, axis=1, keepdims=True)
        self.emit("buttons", m, V, T, np.zeros((len(V), 2)), thick=0, n=N)

    def sari(self, o):
        """Sari: a pleated wrap from the waist to the feet and a pallu from the right hip over the left shoulder, with a woven border."""
        import cv2
        B, v = self.B, self.v
        K = self.b.spec.get("height", 1.65) / 1.65
        wh, hem = o.get("waist", 0.985) * K, o.get("hem", 0.035)
        m = self.material("cloth_sari", o["color"], o.get("fabric", "weave"), rough=o.get("rough", 0.55), sheen=o.get("sheen", 0.7), normal=0.3)
        mb = self.material("cloth_sari_border", o.get("border", [176, 132, 52]), "weave", rough=0.42, sheen=0.9, normal=0.5, metal=0.55)
        on = np.zeros(len(v), bool)
        on[np.unique(self.tri)] = True
        bv = v[on & (self.arm < 0.1) & (v[:, 1] < wh + 0.08)]
        cz = J(B, "hips")[2]
        hp0 = J(B, "leftUpperLeg")[1]
        na = 120
        th = np.linspace(0, 2 * np.pi, na, endpoint=False)  # 0 is the front
        ray = np.stack([np.sin(th), np.cos(th)], 1)
        ys = np.linspace(wh, hem, int((wh - hem) / 0.03) + 1)
        rr = []
        for y in ys:
            yb = max(y, 0.16)  # the hem hangs from the ankles; feet show under it
            pts = bv[np.abs(bv[:, 1] - yb) < (0.04 if wh - y < 0.05 and not o.get("follow") else 0.022)][:, [0, 2]] - [0, cz]
            # the body rests with its legs apart but stands with them together: measure the wrap round the standing legs
            inn = max(0.0, hp0 - yb) * o.get("legsIn", 0.0)
            pts[:, 0] -= np.sign(pts[:, 0]) * np.minimum(np.abs(pts[:, 0]) * 0.85, inn)
            hull = cv2.convexHull((pts * 1000).astype(np.float32))[:, 0].astype(np.float64) / 1000
            e0, e1 = hull, np.roll(hull, -1, 0)
            ed = e1 - e0
            den = ray[:, None, 0] * ed[None, :, 1] - ray[:, None, 1] * ed[None, :, 0]
            den = np.where(np.abs(den) < 1e-12, 1e-12, den)
            tt = (e0[None, :, 0] * ed[None, :, 1] - e0[None, :, 1] * ed[None, :, 0]) / den
            uu = (e0[None, :, 0] * ray[:, None, 1] - e0[None, :, 1] * ray[:, None, 0]) / den
            tt = np.where((tt > 0) & (uu >= -1e-6) & (uu <= 1 + 1e-6), tt, np.inf).min(1)
            r = np.where(np.isfinite(tt), tt, np.nanmedian(tt[np.isfinite(tt)])) + o.get("ease", 0.012) * np.interp(wh - y, [0, 0.03, 0.12], [o.get("topEase", 1.8), 0.5 + 0.5 * o.get("topEase", 1.8), 1])
            r = r + 0.012 * smoothstep(0.03, 0.2, wh - y)  # stands a little off the hips
            r = r + o.get("backEase", 0.03) * smoothstep(0.02, 0.14, wh - y) * np.clip(-np.cos(th), 0, 1) ** 0.6  # and hangs loose behind: the wrap never outlines the body
            if rr:
                r = np.maximum(r, rr[-1])  # cloth falls straight from the widest point; it never follows the legs in
            rr.append(r)
        Rr = np.array(rr)
        for _ in range(3):
            Rr = (np.roll(Rr, 1, 1) + 2 * Rr + np.roll(Rr, -1, 1)) / 4
        for _ in range(3):
            Rr[1:-1] = (Rr[:-2] + 2 * Rr[1:-1] + Rr[2:]) / 4
        d = (wh - ys)[:, None]
        front = np.exp(-((np.where(th > np.pi, th - 2 * np.pi, th) + 0.12) / 0.42) ** 2)[None]
        Rr = Rr + o.get("flare", 0.035) * smoothstep(0.45 * K, 0.95 * K, d) + o.get("aline", 0.0) * d + front * (0.016 * np.sin(th * 26)[None] + 0.02) * smoothstep(0.04, 0.35, d) * o.get("pleats", 1.0)
        Rr = Rr + 0.004 * np.sin(th * 9 + 1.3)[None] * smoothstep(0.1, 0.6, d)
        V = np.stack([ray[None, :, 0] * Rr, np.repeat(ys[:, None], na, 1), cz + ray[None, :, 1] * Rr], -1)
        nr = len(ys)
        g = np.arange(nr * na).reshape(nr, na)
        g2 = np.roll(g, -1, 1)
        quads = lambda a, b: np.concatenate([np.stack([g[a:b - 1], g2[a:b - 1], g2[a + 1:b]], -1).reshape(-1, 3), np.stack([g[a:b - 1], g2[a + 1:b], g[a + 1:b]], -1).reshape(-1, 3)])
        band = o.get("band", 0.085)
        nb = int(np.searchsorted(-ys, -(hem + band))) if band else nr - 1  # rings from here down are the border
        P = V.reshape(-1, 3)
        if o.get("follow"):
            P = self.clear(P, margin=0.004, it=3)
        uv = np.stack([np.tile(th / (2 * np.pi) * 12, nr), np.repeat(ys, na) * 9], 1)
        W = self.skin.weights(P, blur=quads(0, nr))
        # below the hips the wrap is one tube: it follows both legs, blended across the middle, so a stride never splits it
        W2 = np.zeros_like(W)
        ix = {k: B.names.index(k) for k in ("hips", "leftUpperLeg", "rightUpperLeg", "leftLowerLeg", "rightLowerLeg")}
        kn, hp = J(B, "leftLowerLeg")[1], J(B, "leftUpperLeg")[1]
        sl = smoothstep(-0.11, 0.11, P[:, 0])
        low = smoothstep(kn + 0.09, kn - 0.09, P[:, 1])
        hip = smoothstep(hp - o.get("hipband", 0.22), hp - 0.02, P[:, 1])
        W2[:, ix["hips"]] = hip
        for sd, k in (("left", sl), ("right", 1 - sl)):
            W2[:, ix[f"{sd}UpperLeg"]] = (1 - hip) * (1 - low) * k
            W2[:, ix[f"{sd}LowerLeg"]] = (1 - hip) * low * k
        if o.get("follow"):  # a skirt worn under a top: its waist moves with the torso, so the two never part when she leans
            W0 = W.copy()
            for i2, nm in enumerate(B.names):
                if "Arm" in nm or "Hand" in nm or "Shoulder" in nm or any(f in nm for f in ("Thumb", "Index", "Middle", "Ring", "Little")):
                    W0[:, i2] = 0
            W0 /= np.maximum(W0.sum(1, keepdims=True), 1e-9)
            k2 = smoothstep(hp + 0.0, hp + 0.08, P[:, 1])[:, None]
            W2 = W2 * (1 - k2) + W0 * k2
        W = W2  # nothing from the arms, which hang beside the waist in the rest pose
        for name, mat, a, b in ((("sari", m, 0, nb + 1), ("sari_border", mb, nb, nr)) if band else (("sari", m, 0, nr),)):
            used = g[a:b].ravel()
            T = quads(a, b) - used[0]
            self.emit(name, mat, P[used], T, uv[used], W=W[used], thick=0, collide=True)
        self.b.covered |= (v[:, 1] < wh - 0.055) & (v[:, 1] > max(0.15, hem + 0.06)) & (self.arm < 0.3)
        if not o.get("pallu", True):  # a plain skirt
            return
        # pallu: from the right hip across the chest, over the left shoulder, down the back
        sh = J(B, "leftUpperArm")
        tor = v[on & (self.arm < 0.1) & (np.abs(v[:, 0]) < 0.16)]
        fz = cz + 0.13
        zb = min(tor[np.abs(tor[:, 1] - 1.2 * K) < 0.05][:, 2].min(), tor[np.abs(tor[:, 1] - 0.9 * K) < 0.06][:, 2].min()) - 0.025  # clear of the back and the hips
        zb = min(zb, V[ys > 0.5 * K][..., 2].min() - 0.018)  # and of the wrap itself
        xb = sh[0] - 0.075
        ctl = np.array([[-0.09, wh - 0.02, fz], [-0.04, wh + 0.09 * K, fz + 0.02], [0.03, sh[1] - 0.14 * K, fz + 0.03], [sh[0] - 0.045, sh[1] + 0.035, sh[2] + 0.03],
                        [sh[0] - 0.05, sh[1] + 0.02, sh[2] - 0.06], [xb, sh[1] - 0.2 * K, zb], [xb, 0.5 * K, zb - 0.01]])
        seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ctl, axis=0), axis=1))]
        n = 60
        t = np.linspace(0, seg[-1], n)
        from scipy.interpolate import PchipInterpolator
        C0 = PchipInterpolator(seg, ctl)(t)
        Tn = np.gradient(C0, axis=0)
        Tn /= np.linalg.norm(Tn, axis=1, keepdims=True)
        u = t / seg[-1]
        top = smoothstep(0.42, 0.55, u) * smoothstep(0.75, 0.62, u)
        outw = np.stack([np.zeros(n), top, np.where(u < 0.58, 1.0, -1.0) * (1 - top)], 1) + 1e-6
        Wd = np.cross(Tn, outw)
        Wd /= np.linalg.norm(Wd, axis=1, keepdims=True)
        width = np.interp(u, [0, 0.3, 0.5, 0.6, 1], [0.25, 0.24, 0.15, 0.15, 0.2]) * K
        nc = 15
        sx = np.linspace(-0.5, 0.5, nc)
        Q = (C0[:, None] + Wd[:, None] * (sx[None, :, None] * width[:, None, None])).reshape(-1, 3)
        flat = Q.copy()
        off = np.repeat(np.interp(u, [0, 0.5, 0.62, 1], [0.012, 0.012, 0.012, 0.03]), nc)
        for _ in range(5):  # lay it on the figure: in to the cloth line where it floats, out where it cuts in
            sd, nn = self.loose.dist(Q)
            Q = Q - nn * np.clip(sd - off, -0.03, 0.03)[:, None]
        Q = self.clear(Q)
        sd, nn = self.loose.dist(Q)
        from scipy import ndimage
        G, F = Q.reshape(n, nc, 3).copy(), flat.reshape(n, nc, 3)
        # across the chest the cloth spans from high point to high point; it never dips in to follow the figure
        fr = u < 0.5
        zf = ndimage.gaussian_filter(ndimage.grey_dilation(G[fr, :, 2], size=(15, 9), mode="nearest"), (3, 2), mode="nearest") + 0.014
        k = smoothstep(0.0, 0.14, u[fr])[:, None]  # tucked flat at the waist, free above it
        G[fr, :, 2] = np.maximum(G[fr, :, 2] * (1 - k) + zf * k + 0.005 * np.sin(sx * 26)[None] * k, G[fr, :, 2] + 0.012)
        # behind the shoulder it hangs free as a flat panel
        hk = smoothstep(0.66, 0.76, u)[:, None, None]
        G = G * (1 - hk) + F * hk
        G[..., 2] += (0.004 * np.sin(sx * 22)[None] * hk[..., 0])
        for ax in (0, 1, 2):
            G[..., ax] = ndimage.gaussian_filter(G[..., ax], (1.5, 0.8), mode="nearest")
        Q = self.clear(G.reshape(-1, 3), margin=0.012, it=5)  # the blouse never shows through
        gp = np.arange(n * nc).reshape(n, nc)
        qd = lambda a, b: np.concatenate([np.stack([gp[:-1, a:b - 1], gp[1:, a:b - 1], gp[1:, a + 1:b]], -1).reshape(-1, 3), np.stack([gp[:-1, a:b - 1], gp[1:, a + 1:b], gp[:-1, a + 1:b]], -1).reshape(-1, 3)])
        uvp = np.stack([np.repeat(t, nc) * 9, np.tile(sx, n) * 3], 1)
        Wp = self.skin.weights(Q, blur=qd(0, nc))
        qr = lambda r0, r1, a, b: np.concatenate([np.stack([gp[r0:r1 - 1, a:b - 1], gp[r0 + 1:r1, a:b - 1], gp[r0 + 1:r1, a + 1:b]], -1).reshape(-1, 3), np.stack([gp[r0:r1 - 1, a:b - 1], gp[r0 + 1:r1, a + 1:b], gp[r0:r1 - 1, a + 1:b]], -1).reshape(-1, 3)])
        ne = n - 6  # the last hand's width of the pallu is woven border too
        for name, mat, r0, r1, a, b in (("pallu", m, 0, ne + 1, 2, nc - 2), ("pallu_border_a", mb, 0, n, 0, 3), ("pallu_border_b", mb, 0, n, nc - 3, nc), ("pallu_end", mb, ne, n, 2, nc - 2)):
            used = gp[r0:r1, a:b].ravel()
            re = np.full(n * nc, -1)
            re[used] = np.arange(len(used))
            T = re[qr(r0, r1, a, b)]
            fn = np.cross(Q[used][T[:, 1]] - Q[used][T[:, 0]], Q[used][T[:, 2]] - Q[used][T[:, 0]])
            if (fn * nn[used][T[:, 0]]).sum() < 0:
                T = T[:, ::-1]
            self.emit(name, mat, Q[used], T, uvp[used], W=Wp[used], thick=0, collide=True)

    def boots(self, o):
        """Ankle boots: the foot and lower shin wrapped in one smooth leather shell on a thick sole."""
        B, v = self.B, self.v
        H, top = o.get("sole", 0.03), o.get("top", 0.2)
        self.b.lift = H
        m = self.material("cloth_boot", o["color"], "leather", rough=o.get("rough", 0.4), sheen=0.1, normal=0.5)
        mo = self.material("cloth_boot_sole", o.get("soleColor", [22, 20, 19]), "leather", rough=0.9, sheen=0, normal=0.6)
        import cv2
        s = np.where(self.arm > 0.3, -0.05, top - v[:, 1])
        self.b.covered |= (s > 0.012)
        ys = np.concatenate([[0.0, 0.006], np.linspace(0.014, 0.1, 9), np.linspace(0.115, top, 6)])
        th = np.linspace(0, 2 * np.pi, 36, endpoint=False)
        ray = np.stack([np.cos(th), np.sin(th)], 1)
        soles = {}
        for sd in ("left", "right"):  # stacked outlines: each is the hull of the foot and shin above that height, so toes never show
            sg = 1 if sd == "left" else -1
            on = np.zeros(len(v), bool)
            on[np.unique(self.tri)] = True  # the body surface only, not the base mesh's helper geometry
            fv = v[on & (v[:, 0] * sg > 0) & (v[:, 1] < top + 0.1) & (self.arm < 0.1)]
            rings = []
            for y in ys:
                pts = fv[fv[:, 1] >= min(y, 0.012) - 0.002][:, [0, 2]] if y < 0.1 else fv[(fv[:, 1] >= y - 0.05) & (fv[:, 1] <= y + 0.07)][:, [0, 2]]
                if y < 0.1:
                    pts = fv[fv[:, 1] >= max(y - 0.006, 0)][:, [0, 2]]
                assert len(pts) > 3, (sd, y, len(fv), float(fv[:, 1].min()) if len(fv) else None)
                hull = cv2.convexHull((pts * 1000).astype(np.float32))[:, 0].astype(np.float64) / 1000
                c = hull.mean(0)
                e0, e1 = hull, np.roll(hull, -1, 0)
                ed = e1 - e0
                den = ray[:, None, 0] * ed[None, :, 1] - ray[:, None, 1] * ed[None, :, 0]
                den = np.where(np.abs(den) < 1e-12, 1e-12, den)
                w0 = e0[None] - c
                tt = (w0[..., 0] * ed[None, :, 1] - w0[..., 1] * ed[None, :, 0]) / den
                uu = (w0[..., 0] * ray[:, None, 1] - w0[..., 1] * ray[:, None, 0]) / den
                tt = np.where((tt > 0) & (uu >= -1e-6) & (uu <= 1 + 1e-6), tt, np.inf)
                r = tt.min(1)
                r = np.where(np.isfinite(r), r, np.nanmedian(r[np.isfinite(r)])) + o.get("ease", 0.008) * (0.6 if y < 0.01 else 1)
                nar = o.get("narrow", 0.9) if y < 0.1 else 1.0  # a boot is narrower than a bare, spread foot
                rings.append(np.stack([c[0] + ray[:, 0] * r * nar, np.full(36, y), c[1] + ray[:, 1] * r], 1))
            Rg = np.array(rings)
            for _ in range(2):  # soften steps between outlines
                Rg[1:-1, :, [0, 2]] = (Rg[:-2, :, [0, 2]] + 2 * Rg[1:-1, :, [0, 2]] + Rg[2:, :, [0, 2]]) / 4
            Rg[-1] = Rg[-1].mean(0) + (Rg[-1] - Rg[-1].mean(0)) * [1.04, 1, 1.04]
            nr, m_ = Rg.shape[:2]
            g = np.arange(nr * m_).reshape(nr, m_)
            g2 = np.roll(g, -1, 1)
            T = np.concatenate([np.stack([g[:-1], g2[:-1], g2[1:]], -1).reshape(-1, 3), np.stack([g[:-1], g2[1:], g[1:]], -1).reshape(-1, 3)])
            V = Rg.reshape(-1, 3)
            fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
            if (fn * (V[T[:, 0]] - V.mean(0)) * [1, 0, 1]).sum() < 0:
                T = T[:, ::-1]
            uv = np.stack([np.tile(th / (2 * np.pi), nr) * 3, np.repeat(ys, m_) * 8], 1)
            self.emit(f"boot_{sd}", m, V, T, uv, collide=True, thick=0.003)
            soles[sd] = Rg[0][:, [0, 2]]
        for sd in ("left", "right"):  # sole: the boot outline near the ground, extruded down
            sg = 1 if sd == "left" else -1
            hull = soles[sd]
            c = hull.mean(0)
            hull = c + (hull - c) * 1.03
            k = len(hull)
            ring = lambda y: np.stack([hull[:, 0], np.full(k, y), hull[:, 1]], 1)
            V = np.concatenate([ring(0.004), ring(-H), [[c[0], -H, c[1]]]])
            i = np.arange(k)
            j = (i + 1) % k
            T = np.concatenate([np.stack([i, j, k + j], 1), np.stack([i, k + j, k + i], 1), np.stack([k + j, k + i, np.full(k, 2 * k)], 1)])
            fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
            if (fn[:k] * (V[T[:k, 0]] - [c[0], 0, c[1]])).sum() < 0:
                T = T[:, ::-1]
            W = np.zeros((len(V), len(B.names)))
            W[:, B.names.index(f"{sd}Foot")] = 1
            self.emit(f"bootsole_{sd}", mo, V, T, V[:, [0, 2]] * 8, W=W, thick=0)

    def sandals(self, o):
        B, v = self.B, self.v
        H = o.get("sole", 0.026)
        self.b.lift = H
        ms = self.material("cloth_sandal_strap", o["color"], "leather", rough=0.62, sheen=0.1, normal=0.9)
        mf = self.material("cloth_sandal_bed", o.get("bed", [92, 66, 48]), "leather", rough=0.85, sheen=0.1, normal=0.8)
        mo = self.material("cloth_sandal_sole", o.get("soleColor", [38, 30, 26]), "leather", rough=0.9, sheen=0, normal=0.6)
        mb = self.b.mat("buckle", factor=(0.32, 0.27, 0.2, 1), metal=1.0, roughness=0.38)
        import cv2
        for s in ("left", "right"):
            a, toe = J(B, f"{s}Foot"), J(B, f"{s}Toes")
            d = (toe - a) * [1, 0, 1]
            d /= np.linalg.norm(d)
            w = np.array([d[2], 0, -d[0]])
            ft = (np.sign(v[:, 0]) == np.sign(a[0])) & (v[:, 1] < 0.11) & (self.arm < 0.1)
            i = np.unique(self.tri[ft[self.tri].all(1)])
            p = v[i][v[i][:, 1] < 0.035]
            uv2 = np.stack([(p - a) @ d, (p - a) @ w], 1).astype(np.float32)
            hull = cv2.convexHull(uv2)[:, 0]
            c = hull.mean(0)
            hull = resample(np.c_[hull, np.zeros(len(hull))], 72)[:, :2]
            for _ in range(8):
                hull = (np.roll(hull, 1, 0) + hull * 2 + np.roll(hull, -1, 0)) / 4
            nr = hull - np.roll(hull, 1, 0)
            nr = np.stack([nr[:, 1], -nr[:, 0]], 1)
            nr *= np.sign(((hull - c) * nr).sum(1).mean())
            nr /= np.linalg.norm(nr, axis=1, keepdims=True)
            to3 = lambda h, y: a * [1, 0, 1] + h[:, :1] * d + h[:, 1:2] * w + np.array([0, 1, 0]) * np.asarray(y).reshape(-1, 1)
            heel = smoothstep(0.03, -0.05, hull[:, 0])
            lip = 0.004 + 0.007 * heel + 0.004 * np.exp(-((hull[:, 0] - 0.07) / 0.03) ** 2)
            rings = [(hull + nr * 0.004, -H * np.ones(72)), (hull + nr * 0.0075, -H * 0.85 * np.ones(72)), (hull + nr * 0.0075, -H * 0.45 * np.ones(72)), (hull + nr * 0.0065, -0.001 * np.ones(72)), (hull + nr * 0.0055, lip), (hull + nr * 0.002, lip), (hull - nr * 0.004, 0.0005 * np.ones(72)), (hull * 0.5 + c * 0.5, -0.0005 * np.ones(72)), (np.tile(c, (72, 1)), -0.0005 * np.ones(72))]
            fw = np.zeros((1, len(B.names)))
            for nm, r0, r1, mt in (("sole", 0, 4, mo), ("bed", 4, 9, mf)):
                r0 = max(0, r0 - 1) if nm == "bed" else r0
                rr = rings[r0:r1]
                V = np.concatenate([to3(h, y) for h, y in rr])
                k = len(rr)
                g = np.arange(72 * k).reshape(k, 72)
                g1 = np.roll(g, -1, 1)
                T = np.concatenate([np.concatenate([np.stack([g[j].ravel(), g1[j + 1].ravel(), g1[j].ravel()], 1), np.stack([g[j].ravel(), g[j + 1].ravel(), g1[j + 1].ravel()], 1)]) for j in range(k - 1)])
                n = R.vertex_normals(V, T)
                if n[g[min(1, k - 1)]].mean(0) @ np.array([0, 1, 0]) < -0.9 or (nm == "sole" and ((V[g[1]] - V[g[1]].mean(0)) * n[g[1]]).sum() < 0) or (nm == "bed" and n[g[-2]][:, 1].mean() < 0):
                    T = T[:, ::-1]
                along = (V - a) @ d
                W = np.zeros((len(V), len(B.names)))
                bend = smoothstep((toe - a) @ d - 0.03, (toe - a) @ d + 0.03, along)
                W[:, B.names.index(f"{s}Toes")] = bend
                W[:, B.names.index(f"{s}Foot")] = 1 - bend
                self.emit(f"{nm}_{s}", mt, V, T, np.stack([(V - a) @ d, (V - a) @ w + V[:, 1]], 1) / 0.12, W=W, thick=0)
            al, ac = (v - a) @ d, (v - a) @ w
            tl = (toe - a) @ d
            for bi, (cc, hw) in enumerate(((tl - 0.012, 0.0165), (tl - 0.066, 0.0165))):
                fld = np.minimum(hw - np.abs(al - cc - 0.10 * ac * np.sign(a[0]) * -1), v[:, 1] - 0.002)
                fld = np.where(ft & (self.n[:, 1] > -0.75), fld, -0.05)
                t, q = C.clip(self.tri, fld, v)
                t, q = C.subdivide(t, q)
                q = C.smooth(q, t, 12, 0.5)
                q = self.skin.push(q, np.full(len(q), 0.0035))
                q = C.smooth(q, t, 2, 0.4)
                q[:, 1] = np.maximum(q[:, 1], 0.0)
                self.emit(f"strap_{s}{bi}", ms, q, t, np.stack([(q - a) @ d, (q - a) @ w + q[:, 1]], 1) / 0.1, thick=0.0035)
                # buckle on the outer side
                nq = R.vertex_normals(q, t)
                out = np.sign(a[0]) * np.sign(w[0])
                tgt = np.argmin(np.abs((q - a) @ d - cc) + 1.0 * np.abs((q - a) @ w * out - 0.024) + 0.0 * q[:, 1])
                self.buckle(f"buckle_{s}{bi}", mb, q[tgt] + nq[tgt] * 0.001, nq[tgt], d, f"{s}Foot")

    def buckle(self, name, m, c, n, d, bone):
        d = d - n * (d @ n)
        d /= np.linalg.norm(d)
        w = np.cross(n, d)
        V, T = [], []
        r = 0.0014
        hw, hl = 0.0175, 0.0085
        cor = [c + d * hw + w * hl, c - d * hw + w * hl, c - d * hw - w * hl, c + d * hw - w * hl]
        seg = [(cor[i], cor[(i + 1) % 4]) for i in range(4)] + [(c - d * 0.002 + w * hl, c - d * 0.002 - w * hl)]
        for p0, p1 in seg:
            ax = (p1 - p0) / np.linalg.norm(p1 - p0)
            u = n
            z = np.cross(ax, u)
            k = sum(len(x) for x in V)
            a = np.linspace(0, 2 * np.pi, 7)[:-1]
            ring = np.cos(a)[:, None] * u + np.sin(a)[:, None] * z
            V.append(np.concatenate([p0 - ax * r + ring * r, p1 + ax * r + ring * r]))
            T += [[k + j, k + (j + 1) % 6, k + 6 + (j + 1) % 6] for j in range(6)] + [[k + j, k + 6 + (j + 1) % 6, k + 6 + j] for j in range(6)]
        V = np.concatenate(V)
        W = np.zeros((len(V), len(self.B.names)))
        W[:, self.B.names.index(bone)] = 1
        self.emit(name, m, V, np.array(T), np.zeros((len(V), 2)), W=W, thick=0)

    def lobes(self):
        """Lowest front point of each ear."""
        hy, i = J(self.B, "head")[1], mh.base().verts("body")
        p = self.v[i]
        wide = np.percentile(np.abs(p[p[:, 1] > hy + 0.09][:, 0]), 99) + 0.002
        for s, sg in (("L", 1), ("R", -1)):
            e = p[(p[:, 0] * sg > wide) & (p[:, 1] > hy - 0.03) & (p[:, 1] < hy + 0.09)]
            low = e[e[:, 1] < e[:, 1].min() + 0.012]
            yield s, sg, low[np.argmax(low[:, 0] * sg)]

    def helmet(self, o):
        """Open-face helmet: a shell over the skull, cut level above the brows and lower at the back."""
        B, v = self.B, self.v
        hd = v[self.b.B.W[:, B.names.index("head")] > 0.6] if hasattr(self.b.B, "W") else v
        top = hd[:, 1].max()
        up = hd[hd[:, 1] > top - 0.09]
        c = np.array([0.0, top - 0.108, (up[:, 2].min() + up[:, 2].max()) / 2])
        r = np.array([0.104, 0.124, (up[:, 2].max() - up[:, 2].min()) / 2 + 0.022]) * o.get("scale", 1.0)
        a, bb = np.linspace(0, 2 * np.pi, 33), np.linspace(0, np.pi * 0.62, 12)
        A, Bt = np.meshgrid(a, bb, indexing="ij")
        N = np.stack([np.sin(Bt) * np.sin(A), np.cos(Bt), np.sin(Bt) * np.cos(A)], -1)
        V = c + N * r
        front = np.clip(N[..., 2], 0, 1)
        V[..., 1] = np.maximum(V[..., 1], c[1] + 0.035 * front - 0.045 * (1 - front))  # brow line in front, nape behind
        g = np.arange(33 * 12).reshape(33, 12)
        T = np.concatenate([np.stack([g[:-1, :-1], g[1:, :-1], g[1:, 1:]], -1).reshape(-1, 3), np.stack([g[:-1, :-1], g[1:, 1:], g[:-1, 1:]], -1).reshape(-1, 3)])
        V, N = V.reshape(-1, 3), N.reshape(-1, 3)
        f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
        if (f * N[T[:, 0]]).sum() < 0:
            T = T[:, ::-1]
        W = np.zeros((len(V), len(B.names)))
        W[:, B.names.index("head")] = 1
        m = self.b.mat("helmet", factor=(*[float((x / 255) ** 2.2) for x in o.get("color", [200, 40, 30])], 1), metal=0.0, roughness=0.3, doubleSided=True)
        i, w = top4(W)
        self.b.add("helmet", m, V, N, np.zeros((len(V), 2)), T, i, w)

    def bag(self, o):
        """Delivery box on the back, carried on the chest bone. Plain colour, no brand."""
        B, v = self.B, self.v
        K = self.b.spec.get("height", 1.65) / 1.65
        on = np.zeros(len(v), bool)
        on[np.unique(self.tri)] = True
        tor = v[on & (self.arm < 0.1) & (np.abs(v[:, 0]) < 0.14) & (np.abs(v[:, 1] - 1.2 * K) < 0.12)]
        zb = tor[:, 2].min() - 0.03
        sx, sy, sz = o.get("size", [0.36, 0.38, 0.26])
        c = np.array([0, 1.2 * K, zb - sz / 2])
        V, N, T = [], [], []
        for ax in range(3):
            for sg in (-1, 1):
                u, w_ = [k for k in range(3) if k != ax]
                nrm = np.zeros(3)
                nrm[ax] = sg
                q = []
                for du, dw in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    p = np.zeros(3)
                    p[ax], p[u], p[w_] = sg, du, dw
                    q.append(c + p * [sx / 2, sy / 2, sz / 2])
                b0 = len(V)
                V += q
                N += [nrm] * 4
                t = [[b0, b0 + 1, b0 + 2], [b0, b0 + 2, b0 + 3]]
                if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), nrm) < 0:
                    t = [x[::-1] for x in t]
                T += t
        V, N, T = np.array(V), np.array(N), np.array(T)
        W = np.zeros((len(V), len(B.names)))
        W[:, B.names.index("chest")] = 1
        m = self.material("cloth_bag", o.get("color", [210, 90, 20]), "weave", rough=0.8, sheen=0.1, normal=0.4)
        i, w = top4(W)
        uv = np.stack([V[:, 0] + V[:, 2], V[:, 1]], 1) * 6
        self.b.add("bag", m, V, N, uv, T, i, w)

    def hoops(self, o):
        """Small gold hoops, set through the lobe."""
        m = self.b.mat("jewel", factor=(*[float((x / 255) ** 2.2) for x in o.get("color", [214, 162, 74])], 1), metal=1.0, roughness=0.24)
        r, w = o.get("r", 0.0058), o.get("w", 0.0011)
        a, b = np.linspace(0, 2 * np.pi, 25), np.linspace(0, 2 * np.pi, 9)
        for s, sg, c in self.lobes():
            A, Bb = np.meshgrid(a, b, indexing="ij")
            tw = w * (1 + 0.18 * np.sin(A * 14))
            C_ = np.stack([np.zeros_like(A), np.cos(A), np.sin(A)], -1)
            X = np.array([1.0, 0, 0])
            N = C_ * np.cos(Bb)[..., None] + X * np.sin(Bb)[..., None]
            V = c + [0.0, 0.003 - r * 0.8, 0] + C_ * r * np.array([1, 1.15, 1]) + N * tw[..., None]
            k = sg * o.get("turn", 0.9)  # turned to face partly forward, as hoops hang
            Ry = np.array([[np.cos(k), 0, np.sin(k)], [0, 1, 0], [-np.sin(k), 0, np.cos(k)]])
            V, N = c + (V - c) @ Ry.T + [sg * 0.002, 0, 0], N @ Ry.T
            g = np.arange(25 * 9).reshape(25, 9)
            T = np.concatenate([np.stack([g[:-1, :-1], g[1:, :-1], g[1:, 1:]], -1).reshape(-1, 3), np.stack([g[:-1, :-1], g[1:, 1:], g[:-1, 1:]], -1).reshape(-1, 3)])
            V, N = V.reshape(-1, 3), N.reshape(-1, 3)
            f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
            if (f * N[T[:, 0]]).sum() < 0:
                T = T[:, ::-1]
            W = np.zeros((len(V), len(self.B.names)))
            W[:, self.B.names.index("head")] = 1
            self.emit(f"hoop_{s}", m, V, T, np.zeros((len(V), 2)), W=W, thick=0, n=N)

    def studs(self, o):
        m = self.b.mat("jewel", factor=(*[float((x / 255) ** 2.2) for x in o.get("color", [214, 168, 92])], 1), metal=1.0, roughness=0.22)
        for s in ("L", "R"):
            sg = 1 if s == "L" else -1
            b = mh.base()
            i = b.verts("body")
            p = self.v[i]
            hy = J(self.B, "head")[1]
            e = p[(p[:, 0] * sg > np.percentile(np.abs(p[p[:, 1] > hy + 0.09][:, 0]), 99) + 0.002) & (p[:, 1] > hy - 0.03) & (p[:, 1] < hy + 0.09)]
            low = e[e[:, 1] < e[:, 1].min() + 0.012]
            c = low[np.argmax(low[:, 0] * sg)] + [0, 0.003, 0]
            sph(self, f"stud_{s}", m, c + [sg * 0.001, 0, 0.001], o.get("r", 0.0034), "head")


def sph(D, name, m, c, r, bone, squash=(1, 1, 1)):
    a = np.linspace(0, np.pi, 9)
    b = np.linspace(0, 2 * np.pi, 15)
    N = np.array([[np.sin(i) * np.cos(j), np.cos(i), np.sin(i) * np.sin(j)] for i in a for j in b])
    g = np.arange(9 * 15).reshape(9, 15)
    T = np.concatenate([np.stack([g[:-1, :-1], g[1:, 1:], g[1:, :-1]], -1).reshape(-1, 3), np.stack([g[:-1, :-1], g[:-1, 1:], g[1:, 1:]], -1).reshape(-1, 3)])
    W = np.zeros((len(N), len(D.B.names)))
    W[:, D.B.names.index(bone)] = 1
    D.emit(name, m, c + N * r * np.array(squash), T, np.zeros((len(N), 2)), W=W, thick=0, n=N)


def resample(p, n, closed=True):
    q = np.concatenate([p, p[:1]]) if closed else p
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n + 1)[:-1] if closed else np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, q[:, k]) for k in range(q.shape[1])], 1)


def build(b):
    D = Dress(b)
    for o in b.spec["outfit"]:
        getattr(D, o["type"])(o)
    return D
