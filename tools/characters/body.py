"""Body, head, eyes, teeth, lashes, skeleton and face morphs for one character."""
import numpy as np
from scipy.interpolate import RBFInterpolator

import mh
import raster as R

# game bone -> (parent, MakeHuman head joint owner, MakeHuman bones merged into it)
F = {"Thumb": 1, "Index": 2, "Middle": 3, "Ring": 4, "Little": 5}
SEG = ["Proximal", "Intermediate", "Distal"]


def bone_table():
    t = [
        ("hips", None, "root", ["root", "pelvis.L", "pelvis.R", "spine05"]),
        ("spine", "hips", "spine04", ["spine04"]),
        ("chest", "spine", "spine03", ["spine03", "spine02"]),
        ("upperChest", "chest", "spine01", ["spine01", "breast.L", "breast.R"]),
        ("neck", "upperChest", "neck01", ["neck01", "neck02", "neck03"]),
        ("head", "neck", "head", []),
    ]
    for S, s in (("left", "L"), ("right", "R")):
        t += [
            (f"{S}Eye", "head", f"eye.{s}", [f"eye.{s}"]),
            (f"{S}Shoulder", "upperChest", f"clavicle.{s}", [f"clavicle.{s}", f"shoulder01.{s}"]),
            (f"{S}UpperArm", f"{S}Shoulder", f"upperarm01.{s}", [f"upperarm01.{s}", f"upperarm02.{s}"]),
            (f"{S}LowerArm", f"{S}UpperArm", f"lowerarm01.{s}", [f"lowerarm01.{s}"]),
            (f"{S}LowerArmTwist", f"{S}LowerArm", f"lowerarm02.{s}", [f"lowerarm02.{s}"]),
            (f"{S}Hand", f"{S}LowerArm", f"wrist.{s}", [f"wrist.{s}"] + [f"metacarpal{i}.{s}" for i in range(1, 5)]),
            (f"{S}UpperLeg", "hips", f"upperleg01.{s}", [f"upperleg01.{s}", f"upperleg02.{s}"]),
            (f"{S}LowerLeg", f"{S}UpperLeg", f"lowerleg01.{s}", [f"lowerleg01.{s}", f"lowerleg02.{s}"]),
            (f"{S}Foot", f"{S}LowerLeg", f"foot.{s}", [f"foot.{s}"]),
            (f"{S}Toes", f"{S}Foot", f"toe2-1.{s}", [f"toe{a}-{b}.{s}" for a in range(1, 6) for b in range(1, 4)]),
        ]
        for f, n in F.items():
            for k, seg in enumerate(SEG):
                par = f"{S}Hand" if k == 0 else f"{S}{f}{SEG[k - 1]}"
                t.append((f"{S}{f}{seg}", par, f"finger{n}-{k + 1}.{s}", [f"finger{n}-{k + 1}.{s}"]))
    return t


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


ARKIT = {
    # name: [(expression unit, gain, side)]  side: 0 both, 1 character left, -1 character right
    "eyeBlinkLeft": [("eye-left-closure", 1, 0)], "eyeBlinkRight": [("eye-right-closure", 1, 0)],
    "eyeWideLeft": [("eye-left-opened-up", 1, 0)], "eyeWideRight": [("eye-right-opened-up", 1, 0)],
    "eyeSquintLeft": [("eye-left-slit", 1, 0)], "eyeSquintRight": [("eye-right-slit", 1, 0)],
    "browDownLeft": [("eyebrows-left-down", 1, 0)], "browDownRight": [("eyebrows-right-down", 1, 0)],
    "browInnerUp": [("eyebrows-left-inner-up", 1, 0), ("eyebrows-right-inner-up", 1, 0)],
    "browOuterUpLeft": [("eyebrows-left-extern-up", 1, 0)], "browOuterUpRight": [("eyebrows-right-extern-up", 1, 0)],
    "jawOpen": [("mouth-open", 1, 0)],
    "mouthSmileLeft": [("mouth-corner-puller", 1, 1)], "mouthSmileRight": [("mouth-corner-puller", 1, -1)],
    "mouthFrownLeft": [("mouth-depression", 1, 1)], "mouthFrownRight": [("mouth-depression", 1, -1)],
    "mouthStretchLeft": [("mouth-retraction", 1, 1)], "mouthStretchRight": [("mouth-retraction", 1, -1)],
    "mouthPucker": [("mouth-pursing", 1, 0)], "mouthFunnel": [("mouth-protusion", 1, 0)],
    "mouthPress": [("mouth-compression", 1, 0)], "mouthPart": [("mouth-parling", 1, 0)],
    "mouthUpperUp": [("mouth-elevation", 1, 0)], "mouthLowerDown": [("mouth-part-later", 1, 0)],
    "noseSneerLeft": [("nose-left-elevation", 1, 0)], "noseSneerRight": [("nose-right-elevation", 1, 0)],
    "nostrilFlare": [("nose-left-dilatation", 1, 0), ("nose-right-dilatation", 1, 0)],
    "neckTense": [("neck-platysma", 1, 0)],
}


class Body:
    """All arrays are in metres, feet on y = 0, facing +z, character's left at +x."""

    def __init__(self, spec):
        b = mh.base()
        m = dict(mh.macro(**spec["macro"]))
        eth = [k for k in m if any(k.startswith(f"macrodetails/{e}-") for e in ("caucasian", "asian", "african"))]
        face = spec.get("face", {})
        if any(k.startswith("macrodetails/") for k in face):  # fitted ethnicity mix wins
            for k in eth:
                m.pop(k)
        for src in (spec.get("body", {}), face):
            for k, w in src.items():
                m[k] = m.get(k, 0) + w
        v = mh.morph(m)
        if spec.get("landmarks") and "res" in spec["landmarks"]:
            v = self._warp(v, spec["landmarks"])
        self.targets = m
        body = b.verts("body")
        self.scale = 0.1
        self.y0 = v[body][:, 1].min()
        h = (v[body][:, 1].max() - self.y0) * 0.1
        self.k = spec["height"] / h
        self.v = self.fit(v)
        self.raw = v
        self.table = bone_table()
        self.names = [t[0] for t in self.table]
        self.parent = [self.names.index(t[1]) if t[1] else -1 for t in self.table]
        self.joint = np.array([self.fit(mh.bone_ends(v, t[2])[0][None])[0] for t in self.table])
        self._weights(b)
        self._morphs(spec)

    def fit(self, v):
        return (v - [0, self.y0, 0]) * 0.1 * self.k

    def _warp(self, v, lm):
        """Move the face so fitted landmarks land exactly; falls off smoothly away from the face."""
        tri, bar, res = np.array(lm["tri"]), np.array(lm["bar"]), np.array(lm["res"])
        p = (v[tri] * bar[:, :, None]).sum(1)
        oval = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
        res = res * np.where(np.isin(lm["ids"], oval)[:, None], [lm.get("outline", 0), 0, 0], 1)  # outline points slide up and down, so only their width counts
        # symmetrise using mirrored copies so the face stays balanced
        pts = np.concatenate([p, p * [-1, 1, 1]])
        val = np.concatenate([res, res * [-1, 1, 1]])
        f = RBFInterpolator(pts, val, neighbors=60, smoothing=2e-2, kernel="linear")
        head = np.nonzero(v[:, 1] > 5.2)[0]
        from scipy.spatial import cKDTree
        d = cKDTree(pts).query(v[head])[0]
        w = 1 - smoothstep(0.1, 0.9, d)
        out = v.copy()
        out[head] += np.clip(f(v[head]), -0.08, 0.08) * w[:, None]
        for br in lm.get("sculpt", []):
            self._brush(out, tri, bar, lm["ids"], br)
        if lm.get("lids", 1):
            self._lids(out, tri, bar, lm["ids"], open_=lm.get("lidOpen", 1.0))
        return out

    def _brush(self, v, tri, bar, ids, br):
        """One sculpt stroke, mirrored: {"at": landmark id, "r": radius, "move": [x,y,z] and/or "inflate": a}.
        Lengths are in the base mesh's decimetres; "move" x is outward on both sides."""
        b = mh.base()
        ids = list(ids)
        c = (v[tri[ids.index(br["at"])]] * bar[ids.index(br["at"])][:, None]).sum(0)
        head = np.nonzero(v[:, 1] > 5.2)[0]
        full = R.quads_to_tris(b.f[b.faces("body")])
        n = R.vertex_normals(v, full)
        for side in ((1, -1) if abs(c[0]) > 0.05 else (1,)):
            cc = c * [side, 1, 1]
            w = 1 - smoothstep(0.0, br["r"], np.linalg.norm(v[head] - cc, axis=1))
            mv = np.array(br.get("move", [0, 0, 0]), float) * [np.sign(cc[0]) if abs(c[0]) > 0.05 else 0, 1, 1]
            v[head] += w[:, None] * (mv + br.get("inflate", 0.0) * n[head])

    def _lids(self, v, tri, bar, ids, S=700, win=0.36, bins=120, open_=1.0):
        """Reshape each eye opening to the outline seen in the reference. Landmarks alone leave the lid edge a little off."""
        import cv2
        import raster as R
        b = mh.base()
        P = (v[tri] * bar[:, :, None]).sum(1)
        body = R.quads_to_tris(b.f[b.faces("body")])
        move = np.setdiff1d(np.arange(len(v)), np.concatenate([b.verts("helper-l-eye"), b.verts("helper-r-eye")]))
        n = int(2 * win * S)
        th = (np.arange(bins) + 0.5) / bins * 2 * np.pi
        for ring, helper in (((33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246), "helper-r-eye"), ((263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466), "helper-l-eye")):
            poly = np.array([P[ids.index(i)][:2] for i in ring if i in ids])
            if len(poly) < 12:
                continue
            c = poly.mean(0)
            poly = c + (poly - c) * [1, open_]
            px = lambda p: np.stack([(p[:, 0] - c[0] + win) * S, (c[1] + win - p[:, 1]) * S], 1)
            eye = R.quads_to_tris(b.f[b.faces(helper)])
            ctr = v[body].mean(1)
            near = body[(np.abs(ctr[:, 0] - c[0]) < win * 1.2) & (np.abs(ctr[:, 1] - c[1]) < win * 1.2) & (ctr[:, 2] > 0.9)]
            t = np.concatenate([near, eye])
            idm, _ = R.raster(px(v), t, n, n, v[:, 2])
            opening = (idm >= len(near)).astype(np.uint8)
            want = np.zeros((n, n), np.uint8)
            cv2.fillPoly(want, [np.round(px(poly)).astype(np.int32)], 1)
            if opening.sum() < 50:
                continue
            rr = np.arange(1, n // 2)

            def radius(m):
                x = np.clip((n / 2 + np.cos(th)[:, None] * rr).astype(int), 0, n - 1)
                y = np.clip((n / 2 - np.sin(th)[:, None] * rr).astype(int), 0, n - 1)
                return m[y, x].sum(1) / S
            rm, rp = radius(opening), radius(want)
            d = np.clip(rp - rm, -0.07, 0.07)
            d = (np.roll(d, 1) + d * 2 + np.roll(d, -1)) / 4
            i = move[(np.abs(v[move, 0] - c[0]) < win) & (np.abs(v[move, 1] - c[1]) < win) & (v[move, 2] > 0.9)]
            q = v[i, :2] - c
            rv, a = np.linalg.norm(q, axis=1), np.arctan2(q[:, 1], q[:, 0]) % (2 * np.pi)
            k = (a / (2 * np.pi) * bins).astype(int) % bins
            w = 1 - smoothstep(0.0, 0.17, rv - rm[k])
            v[i, :2] += q / np.maximum(rv, 1e-6)[:, None] * (d[k] * w)[:, None]

    def _weights(self, b):
        W = np.zeros((len(b.v), len(self.names)))
        owner = {}
        for i, t in enumerate(self.table):
            for x in t[3]:
                owner[x] = i
        head = self.names.index("head")
        for bone, lst in mh.weights().items():
            a = np.array(lst)
            if len(a):
                W[a[:, 0].astype(int), owner.get(bone, head)] += a[:, 1]
        # helpers without weights (tights, skirt) copy the nearest body vertex
        empty = np.nonzero(W.sum(1) < 1e-6)[0]
        if len(empty):
            from scipy.spatial import cKDTree
            body = b.verts("body")
            W[empty] = W[body[cKDTree(self.v[body]).query(self.v[empty])[1]]]
        for s in ("l", "r"):
            S = "left" if s == "l" else "right"
            i = b.verts(f"helper-{s}-eye")
            W[i] = 0
            W[i, self.names.index(S + "Eye")] = 1
        self.W = W / W.sum(1, keepdims=True)

    def _morphs(self, spec):
        self.morphs = {}
        gain = spec.get("morphGain", {})
        x = self.v[:, 0]
        left = smoothstep(-0.012, 0.012, x)
        for name, parts in ARKIT.items():
            d = 0
            for unit, g, side in parts:
                t = mh.target(f"expression/units/caucasian/{unit}") * g
                if side:
                    t = t * (left if side > 0 else 1 - left)[:, None]
                d = d + t
            self.morphs[name] = d * 0.1 * self.k * gain.get(name, 1)

    def surface(self, tri, bar):
        return (self.v[tri] * bar[:, :, None]).sum(1)


def top4(W):
    idx = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, idx, 1)
    w[w < 0.004] = 0
    w /= w.sum(1, keepdims=True)
    idx[w == 0] = 0
    return idx.astype("uint8"), w.astype("float32")


def split_by_uv(tris, tuv, uv):
    """Unique (vertex, uv) pairs -> vertex source index, uv, new triangles."""
    key = np.stack([tris.ravel(), tuv.ravel()], 1)
    u, inv = np.unique(key, axis=0, return_inverse=True)
    return u[:, 0], uv[u[:, 1]], inv.reshape(-1, 3)


def subdivide(f, fu, nv, keep=0.5):
    """One Catmull-Clark step as sparse matrices, so positions, weights and morphs all follow it.

    Returns (S, U, f2, fu2): S maps old vertex rows to new ones, U the same for UVs.
    """
    from scipy.sparse import csr_matrix
    e = np.concatenate([np.sort(np.stack([f[:, k], f[:, (k + 1) % 4]], 1), 1) for k in range(4)])
    ue, inv, cnt = np.unique(e, axis=0, return_inverse=True, return_counts=True)
    nf, ne = len(f), len(ue)
    fi = np.tile(np.arange(nf), 4)
    rows, cols, vals = [], [], []

    def put(r, c, v):
        rows.append(np.asarray(r).ravel()); cols.append(np.asarray(c).ravel()); vals.append(np.broadcast_to(v, np.asarray(r).shape).ravel())
    FP = csr_matrix((np.full(nf * 4, 0.25), (np.repeat(np.arange(nf), 4), f.ravel())), (nf, nv))
    EM = csr_matrix((np.full(ne * 2, 0.5), (np.repeat(np.arange(ne), 2), ue.ravel())), (ne, nv))
    EF = csr_matrix((1 / cnt[inv], (inv, fi)), (ne, nf))
    inner = (cnt == 2).astype(float)
    from scipy.sparse import diags, vstack, identity
    EP = EM - diags(inner * 0.5) @ EM + diags(inner * 0.5) @ (EF @ FP)
    n = np.bincount(f.ravel(), minlength=nv).astype(float)
    VF = csr_matrix((np.ones(nf * 4), (f.ravel(), np.repeat(np.arange(nf), 4))), (nv, nf))
    ve = csr_matrix((np.ones(ne * 2), (ue.ravel(), np.repeat(np.arange(ne), 2))), (nv, ne))
    bnd = np.zeros(nv, bool)
    bnd[ue[cnt == 1].ravel()] = True
    ok = (n > 2) & ~bnd
    d = np.where(ok, 1 / np.maximum(n, 1), 0)
    VP = diags(d * d) @ (VF @ FP) + diags(2 * d * d) @ (ve @ EM) + diags(np.where(ok, (n - 3) * d, 1)) @ identity(nv)
    VP = diags(np.where(ok, 1 - keep, 1)) @ VP + diags(np.where(ok, keep, 0)) @ identity(nv)
    S = vstack([VP, EP, FP]).tocsr()
    ei = nv + inv.reshape(4, nf).T
    fp = nv + ne + np.arange(nf)
    f2 = np.concatenate([np.stack([f[:, k], ei[:, k], fp, ei[:, (k + 3) % 4]], 1) for k in range(4)])
    nu = fu.max() + 1
    eu = np.concatenate([np.sort(np.stack([fu[:, k], fu[:, (k + 1) % 4]], 1), 1) for k in range(4)])
    uu, iu = np.unique(eu, axis=0, return_inverse=True)
    U = vstack([identity(nu), csr_matrix((np.full(len(uu) * 2, 0.5), (np.repeat(np.arange(len(uu)), 2), uu.ravel())), (len(uu), nu)),
                csr_matrix((np.full(nf * 4, 0.25), (np.repeat(np.arange(nf), 4), fu.ravel())), (nf, nu))]).tocsr()
    eiu = nu + iu.reshape(4, nf).T
    fpu = nu + len(uu) + np.arange(nf)
    fu2 = np.concatenate([np.stack([fu[:, k], eiu[:, k], fpu, eiu[:, (k + 3) % 4]], 1) for k in range(4)])
    return S, U, f2, fu2
