"""Builds one game character: python build.py specs/ira.json out.glb

Everything is generated from the spec, the CC0 MakeHuman data (MH_DATA, MH_SKINS)
and, when the spec has a likeness, the character sheet it was fitted to.
"""
import io
import json
import os
import sys
from pathlib import Path

import cv2
import numpy as np

import ao as ao_
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import mh
import raster as R
import skin
from body import Body, split_by_uv, subdivide, top4
from glb import GLB

SKINS = Path(os.environ.get("MH_SKINS", "/tmp/mh/md/package/public/data/skins"))


def rgb(path):
    return cv2.cvtColor(cv2.imread(str(path)), cv2.COLOR_BGR2RGB)


def jpg(a, q=90):
    f = io.BytesIO()
    Image.fromarray(a).save(f, "JPEG", quality=q, subsampling=0 if q >= 90 else 2)
    return f.getvalue(), "image/jpeg"


def png(a):
    f = io.BytesIO()
    Image.fromarray(a).save(f, "PNG")
    return f.getvalue(), "image/png"


def webp(a, q=88):
    f = io.BytesIO()
    Image.fromarray(a).save(f, "WEBP", quality=q, method=4)
    return f.getvalue(), "image/webp"


class Builder:
    def __init__(self, spec, root):
        self.spec, self.root = spec, root
        self.B = Body(spec)
        self.g = GLB()
        self.prims = []  # (name, dict)
        self.extra_bones = []  # (name, parent name, world position)

    def add(self, name, mat, v, n, uv, tri, idx, w, morphs=None, color=None):
        self.prims.append(dict(name=name, mat=mat, v=v, n=n, uv=uv, tri=tri, idx=idx, w=w, morphs=morphs or {}, color=color))

    def tex(self, a, kind="jpg", q=90):
        d, mime = {"jpg": lambda: jpg(a, q), "png": lambda: png(a), "webp": lambda: webp(a, q)}[kind]()
        return self.g.image(d, mime)

    def mat(self, name, color=None, normal=None, rough=None, factor=(1, 1, 1, 1), roughness=1.0, metal=0.0, q=88, ao=None, **kw):
        pbr = {"baseColorFactor": list(factor), "metallicFactor": metal, "roughnessFactor": roughness}
        m = {"name": name, "pbrMetallicRoughness": pbr}
        if color is not None:
            pbr["baseColorTexture"] = {"index": self.tex(color, "webp" if color.shape[2] == 4 else "jpg", q)}
        if normal is not None:
            m["normalTexture"] = {"index": self.tex(normal, "jpg", 90)}
        if rough is not None:
            orm = np.stack([np.full_like(rough, 255) if ao is None else ao, rough, np.zeros_like(rough)], -1)
            pbr["metallicRoughnessTexture"] = {"index": self.tex(orm, "jpg", 80)}
            if ao is not None:
                m["occlusionTexture"] = dict(pbr["metallicRoughnessTexture"])
        m.update(kw)
        return self.g.material(**m)

    # ---- body parts -------------------------------------------------
    def skin_parts(self, sheet=None, fit=None):
        s, B, b = self.spec, self.B, mh.base()
        sk = s["skin"]
        tex = rgb(SKINS / sk["base"])
        H = skin.HeadPainter(B, s, size=tuple(sk.get("headSize", (1536, 2880))), sheet=sheet, fit=fit, mhskin=tex)
        self.H = H
        import hair
        hm = hair.scalp_mask(B, s["hair"]) if s.get("hair") else None
        # painted roots sit in full light while the cards above shade themselves, so the paint is darker than the root colour
        scalp_col = tuple(np.array(s.get("hair", {}).get("root", (26, 18, 16))) * s.get("hair", {}).get("scalpDark", 0.6))
        c, n, r = skin.paint_head(H, sk["tone"], sk["lip"], liner=sk.get("liner", 0.3), brow=sk.get("brow", 1), bindi=sk.get("bindi"),
                                  stubble=hair.beard_mask(B, s["beard"]) if s.get("beard") else None, hair_mask=hm, hair_col=scalp_col, pores=sk.get("pores", 1))
        self.debug = c
        if os.environ.get("CHAR_DEBUG"):
            cv2.imwrite(os.environ["CHAR_DEBUG"], cv2.resize(cv2.rotate(c[..., ::-1], cv2.ROTATE_180 if c.shape[1] > c.shape[0] else cv2.ROTATE_90_COUNTERCLOCKWISE), None, fx=0.5, fy=0.5))
        full = R.quads_to_tris(b.f[b.faces("body")])
        vn = R.vertex_normals(B.v, full)
        up = np.unique(b.f[H.facesel])
        near = full[B.v[full][:, :, 1].min(1) > B.v[up][:, 1].min() - 0.12]
        occ = np.ones(len(B.v), np.float32)
        occ[up] = ao_.occlusion(B.v, vn, near, B.v[up], vn[up])
        a = np.clip(R.interp(H.ids, H.bar, H.tr, occ[:, None])[..., 0], 0, 1) ** 0.6
        cap = os.environ.get("CHAR_TEX")
        if cap and os.environ.get("CHAR_TEX_HEAD"):  # the face keeps more detail than the clothes
            os.environ["CHAR_TEX"] = os.environ["CHAR_TEX_HEAD"]
        mhead = self.mat("skin_head", c, n, r, ao=skin.dilate((a * 255).astype(np.uint8), H.mask))
        if cap:
            os.environ["CHAR_TEX"] = cap
        c, n, r = skin.paint_body(tex, sk.get("bodyTone", sk["tone"]), nails=sk.get("nails"), body=B, size=sk.get("bodySize", 2048), scalp=hm, scalp_col=scalp_col)
        mbody = self.mat("skin_body", c, n, r)
        allf = np.nonzero(b.faces("body"))[0]
        tris = R.quads_to_tris(b.f[allf])
        self.N = R.vertex_normals(B.v, tris)
        # outer and inner faces
        inner = self.inner_mouth(allf)
        hide = self.hidden_faces(allf)
        head = np.isin(allf, H.facesel)
        mor = B.morphs
        for name, sel, mat, uvs in (("head", head & ~inner, mhead, H.uv), ("body", ~head & ~inner & ~hide, mbody, np.stack([b.vt[:, 0], 1 - b.vt[:, 1]], 1))):
            f, fu = b.f[allf[sel]], b.fuv[allf[sel]]
            V, Nn, W, M = B.v, self.N, B.W, (mor if name == "head" else None)
            if name == "head" and self.spec.get("subdivide", True) and os.environ.get("CHAR_LOD") not in ("game", "walker"):
                S, U, f, fu = subdivide(f, fu, len(b.v))
                V, W, uvs = S @ B.v, S @ B.W, U @ uvs[: U.shape[1]]
                M = {k: S @ d for k, d in mor.items()}
                Nn = R.vertex_normals(V, R.quads_to_tris(f))
                edge = np.intersect1d(b.f[allf[sel]], b.f[allf[~head]])
                Nn[edge] = self.N[edge]  # keep the neck seam invisible
            tr = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
            tu = np.concatenate([fu[:, [0, 1, 2]], fu[:, [0, 2, 3]]])
            src, uv, t = split_by_uv(tr, tu, uvs)
            i, w = top4(W[src])
            self.add(name, mat, V[src], Nn[src], uv, t, i, w, {k: d[src] for k, d in M.items()} if M else None)
        self.mouth(allf[inner])
        self.lashes()
        self.eyes()

    def inner_mouth(self, allf):
        b = mh.base()
        uv = b.vt[b.fuv[allf]].mean(1)
        return (uv[:, 0] > 0.757) & (uv[:, 1] < 0.137)

    def hidden_faces(self, allf):
        """Skin fully under clothes is dropped; it can never show or poke through."""
        b = mh.base()
        cover = getattr(self, "covered", np.zeros(len(b.v), bool))
        uv = b.vt[b.fuv[allf]].mean(1)
        sock = (uv[:, 0] < 0.152) & (uv[:, 1] > 0.546) & (uv[:, 1] < 0.634)
        return cover[b.f[allf]].all(1) | sock

    def plain(self, name, mat, faces, uvs=None, morph=True, normals=None):
        b, B = mh.base(), self.B
        f, fu = b.f[faces], b.fuv[faces]
        tr = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
        tu = np.concatenate([fu[:, [0, 1, 2]], fu[:, [0, 2, 3]]])
        ok = (tr[:, 0] != tr[:, 1]) & (tr[:, 1] != tr[:, 2]) & (tr[:, 0] != tr[:, 2])
        tr, tu = tr[ok], tu[ok]
        n = R.vertex_normals(B.v, tr) if normals is None else normals
        src, uv, t = split_by_uv(tr, tu, np.stack([b.vt[:, 0], 1 - b.vt[:, 1]], 1) if uvs is None else uvs)
        i, w = top4(B.W[src])
        self.add(name, mat, B.v[src], n[src], uv, t, i, w, {k: d[src] for k, d in B.morphs.items()} if morph else None)

    def mouth(self, inner):
        b, B = mh.base(), self.B
        dark = self.mat("mouth_inner", factor=(0.07, 0.014, 0.014, 1), roughness=1.0)
        self.plain("mouth", dark, inner)
        if os.environ.get("CHAR_LOD") == "walker":
            return
        teeth = self.mat("teeth", factor=(0.60, 0.56, 0.48, 1), roughness=0.3)
        gum = self.mat("gum", factor=(0.50, 0.17, 0.17, 1), roughness=0.4)
        for g in ("helper-upper-teeth", "helper-lower-teeth"):
            up = "upper" in g
            u = np.unique(b.f[np.nonzero(b.faces(g))[0]])
            # the base mesh only has a block here; real teeth are built along its arch, a little inside the lips
            P = B.v[u] * [0.92, 1, 1] - [0, 0.0050 if up else 0.0040, 0.005]
            V, N, T, C_, G = self.teeth_arch(P, up)
            from scipy.spatial import cKDTree
            k = cKDTree(P).query(V)[1]
            i, w = top4(B.W[u][k])
            mor = {m: d[u][k] for m, d in B.morphs.items()}
            tooth = ~G[T[:, 0]]
            for nm, mat_, sel in ((g[7:], teeth, tooth), (g[7:].replace("teeth", "gum"), gum, ~tooth)):
                used = np.unique(T[sel])
                re = np.full(len(V), -1)
                re[used] = np.arange(len(used))
                self.add(nm, mat_, V[used], N[used], np.zeros((len(used), 2)), re[T[sel]], i[used], w[used], {m: d[used] for m, d in mor.items()}, color=C_[used])
        fi = np.nonzero(b.faces("helper-tongue"))[0]
        u, V = np.unique(b.f[fi]), B.v
        B.v = V.copy()
        B.v[u] = V[u] - [0, 0.008, 0.012]
        self.plain("tongue", self.mat("tongue", factor=(0.42, 0.13, 0.13, 1), roughness=0.42), np.nonzero(b.faces("helper-tongue"))[0])
        B.v = V

    def lighten(self, budget):
        """Street extras: no face morphs, no corneas, every surface simplified to fit a triangle budget."""
        import pyfqmr
        from scipy.spatial import cKDTree
        self.prims = [p for p in self.prims if not p["name"].startswith(("cornea", "lash", "buttons"))]
        if any(o["type"] == "shirt" and not o.get("open") for o in self.spec["outfit"]):  # nothing shows under a closed shirt
            self.prims = [p for p in self.prims if p["name"] != "top"]
        far = budget < 10000  # seen from 15 m and more: only the silhouette and colours matter
        if far:
            self.prims = [p for p in self.prims if not p["name"].startswith(("collar", "mouth", "buckle", "cuff", "strap"))]
        keep = sum(len(p["tri"]) for p in self.prims if p["name"] == "hair")
        rest = sum(len(p["tri"]) for p in self.prims if p["name"] != "hair")
        ratio = min(1.0, max(0.05, (budget - keep) / max(rest, 1)))
        for p in self.prims:
            p["morphs"] = {}
            if p["name"] in ("hair", "collar", "mouth") or p["name"].startswith("pallu") or len(p["tri"]) < (40 if far else 120):
                continue
            want = {"head": 1.7, "body": 1.0}.get(p["name"], 0.5 if p["name"].startswith("eye") else 0.9) * ratio
            if p["name"] in ("shirt", "top"):  # a coarse shirt must hang as one smooth surface, with no pinches
                # weld seam copies first, or the simplifier treats seams as open edges and leaves spikes there
                _, first, inv = np.unique(np.round(p["v"] / 0.0012), axis=0, return_index=True, return_inverse=True)
                for a in ("v", "n", "uv", "idx", "w", "color", "strand"):
                    if p.get(a) is not None:
                        p[a] = p[a][first]
                t = inv.ravel()[p["tri"]]
                p["tri"] = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
                if p.get("color") is not None:  # contact shadows baked at full detail turn into dark specks on a coarse mesh
                    p["color"] = self.relax(p["v"], p["tri"], 10, p["color"])
                p["v"] = self.relax(p["v"], p["tri"], 14)
                p["v"] = p["v"] + R.vertex_normals(p["v"], p["tri"]) * 0.007  # smoothing shrinks; stay clear of what is worn under it
            sp = pyfqmr.Simplify()
            sp.setMesh(p["v"].astype(np.float64), p["tri"].astype(np.int32))
            sp.simplify_mesh(target_count=max(40, int(len(p["tri"]) * min(1, want))), aggressiveness=5, preserve_border=True, verbose=False)
            v, t, _ = sp.getMesh()
            k = cKDTree(p["v"]).query(v)[1]  # every kept vertex takes the attributes of the original one beside it
            for a in ("uv", "idx", "w", "color", "strand"):
                if p.get(a) is not None:
                    p[a] = p[a][k]
            if p["name"] in ("shirt", "top"):
                t = self.fill_holes(v, self.drop_fins(v, t, p["n"][k]))
            fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
            flip = (fn * p["n"][k][t].sum(1)).sum(1) < 0  # the simplifier can turn a triangle over
            t[flip] = t[flip][:, ::-1]
            vn = R.vertex_normals(v, t)
            if p["name"] in ("shirt", "top"):  # a vertex whose surface turned away from where it faced sits in a folded flap: pull it flat
                import scipy.sparse as sps
                e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
                A = sps.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v), len(v))).tocsr()
                A = ((A + A.T) > 0).astype(float)
                deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
                once = np.asarray((A.multiply(A.T)).sum(1)).ravel()
                bad = (vn * p["n"][k]).sum(1) < 0.55
                bad = (A @ bad.astype(float)) + bad > 0
                for _ in range(12):
                    v = np.where(bad[:, None], (A @ v) / deg[:, None], v)
                vn = R.vertex_normals(v, t)
            p["n"] = np.where((vn * p["n"][k]).sum(1, keepdims=True) > 0.2, vn, p["n"][k])
            p["v"], p["tri"] = v, t

    @staticmethod
    def drop_fins(v, t, facing):
        """Where three or more triangles meet on one edge, keep the two that face the way the cloth did."""
        for _ in range(4):
            e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1)
            owner = np.tile(np.arange(len(t)), 3)
            u, inv, c = np.unique(e, axis=0, return_inverse=True, return_counts=True)
            inv = inv.ravel()
            if not (c > 2).any():
                break
            fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
            fn /= np.linalg.norm(fn, axis=1)[:, None] + 1e-12
            score = np.abs((fn * facing[t].mean(1)).sum(1)) * np.sqrt(np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1))
            kill = np.zeros(len(t), bool)
            for ei in np.nonzero(c > 2)[0]:
                own = owner[inv == ei]
                kill[own[np.argsort(score[own])[:-2]]] = True
            t = t[~kill]
        return t

    @staticmethod
    def fill_holes(v, t, most=12, girth=0.08):
        """Close small gaps (seam ends, dart tips) with a fan; real openings like hems and cuffs are far larger."""
        e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
        key = {}
        for a, b in e:
            key[(min(a, b), max(a, b))] = key.get((min(a, b), max(a, b)), 0) + 1
        nxt = {}
        for a, b in e:
            if key[(min(a, b), max(a, b))] == 1:
                nxt[b] = a  # walk the opening against the surface's winding, so the fan faces outward
        add, seen = [], set()
        for s0 in list(nxt):
            if s0 in seen:
                continue
            loop, c = [s0], nxt[s0]
            while c != s0 and c in nxt and c not in seen and len(loop) <= most:
                loop.append(c)
                seen.add(c)
                c = nxt[c]
            seen.add(s0)
            if c == s0 and 3 <= len(loop) <= most and np.linalg.norm(np.diff(v[loop + [s0]], axis=0), axis=1).sum() < girth:
                add += [[loop[0], loop[i], loop[i + 1]] for i in range(1, len(loop) - 1)]
        return np.concatenate([t, np.array(add, t.dtype).reshape(-1, 3)]) if add else t

    @staticmethod
    def relax(v, tri, it, val=None):
        """Laplacian smoothing that keeps open edges where they are."""
        import scipy.sparse as sps
        from scipy.spatial import cKDTree
        _, inv = np.unique(np.round(v, 5), axis=0, return_inverse=True)  # seam copies move together
        inv = inv.ravel()
        t = inv[tri]
        e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
        n = inv.max() + 1
        A = sps.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
        A = ((A + A.T) > 0).astype(float)
        once = (sps.coo_matrix((np.ones(len(e)), (e.min(1), e.max(1))), (n, n)).tocsr()).tocoo()
        edge = np.zeros(n, bool)
        edge[once.row[once.data == 1]] = True
        edge[once.col[once.data == 1]] = True
        val = v if val is None else val
        q = np.zeros((n, val.shape[1]))
        q[inv] = val
        deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]
        for _ in range(it):
            q = np.where(edge[:, None] & (val is v), q, q * 0.4 + (A @ q) / deg * 0.6)
        return q[inv]

    def teeth_arch(self, P, upper):
        """Fourteen separate teeth and a gum ridge along the arch of the base mesh's tooth block."""
        zf, zb, half = P[:, 2].max(), P[:, 2].min(), np.abs(P[:, 0]).max()
        tip = P[:, 1].min() if upper else P[:, 1].max()
        widths = np.array([8.5, 6.5, 7.5, 7.0, 7.0, 10.0, 10.0] if upper else [5.3, 5.9, 6.8, 7.0, 7.0, 10.5, 10.0]) / 1000
        heights = np.array([10.0, 8.6, 10.0, 8.0, 7.5, 6.8, 6.4] if upper else [8.6, 8.6, 9.6, 8.0, 7.5, 6.8, 6.4]) / 1000
        thick = np.array([3.2, 3.0, 4.0, 4.6, 4.8, 5.2, 5.2]) / 1000
        xs = np.linspace(0, half, 400)
        zs = zf - (zf - zb) * (xs / half) ** 2
        arc = np.concatenate([[0], np.cumsum(np.hypot(np.diff(xs), np.diff(zs)))])
        widths = widths * min(1.08, arc[-1] / widths.sum())
        sgn = -1.0 if upper else 1.0  # direction from tip to gum is up for upper teeth, down for lower
        rng = np.random.default_rng(3)
        V, N, T, Cc, G = [], [], [], [], []
        nu, nv = 10, 6
        for side in (1, -1):
            s0 = 0.0
            for wd, ht, th in zip(widths, heights, thick):
                sc = s0 + wd / 2
                s0 += wd
                x = np.interp(sc, arc, xs)
                z = zf - (zf - zb) * (x / half) ** 2
                dz = -2 * (zf - zb) * x / half ** 2
                tan = np.array([1.0, 0, dz]) / np.hypot(1, dz)
                out = np.array([-tan[2], 0, tan[0]])  # outward, towards the lips
                c = np.array([side * x, tip, z]) - out * [side, 1, 1] * th * 0.5
                tan, out = tan * [side, 1, 1], out * [side, 1, 1]
                base = len(V)
                shade = rng.uniform(0.92, 1.0) * (1 - 0.55 * (x / half) ** 1.3)  # the mouth is darker towards the back
                for j in range(nv):
                    v = j / (nv - 1)  # 0 at the biting edge, 1 at the gum
                    r = 0.72 + 0.28 * np.sin(np.clip(v * 1.6 + 0.25, 0, 1) * np.pi / 2)  # edges round over at the tip
                    y = tip - sgn * 0 + (-sgn) * 0
                    yy = tip + (1 if upper else -1) * ht * (v ** 0.8) 
                    for i in range(nu):
                        a = 2 * np.pi * i / nu
                        ca, sa = np.cos(a), np.sin(a)
                        px = np.sign(ca) * abs(ca) ** 0.6 * wd * 0.49 * r
                        pz = np.sign(sa) * abs(sa) ** 0.7 * th * 0.5 * (0.6 + 0.4 * v if j == 0 else 1) * (0.75 + 0.25 * v)
                        V.append(c + tan * px + out * pz + [0, yy - tip, 0])
                        nn = tan * ca / (wd * 0.5) + out * sa / (th * 0.5)
                        nn = nn / np.linalg.norm(nn) + [0, (-0.5 if upper else 0.5) * (1 - v), 0]
                        N.append(nn / np.linalg.norm(nn))
                        Cc.append([shade * (0.9 + 0.1 * (1 - v)), shade * (0.88 + 0.1 * (1 - v)), shade * (0.82 + 0.14 * (1 - v))])
                        G.append(False)
                for j in range(nv - 1):
                    for i in range(nu):
                        p, q = base + j * nu + i, base + j * nu + (i + 1) % nu
                        T += [[p, q, q + nu], [p, q + nu, p + nu]]
                cap = len(V)  # biting edge
                V.append(c + [0, 0, 0])
                N.append(np.array([0, -1.0 if upper else 1.0, 0]))
                Cc.append([shade] * 3)
                G.append(False)
                T += [[cap, base + (i + 1) % nu, base + i] for i in range(nu)]
        # gum ridge: a soft band over the roots, outside and inside
        gy0, gy1 = tip + (1 if upper else -1) * 0.0072, tip + (1 if upper else -1) * 0.022
        ss = np.linspace(-arc[-1], arc[-1], 41)
        base = len(V)
        for sv in ss:
            x = np.interp(abs(sv), arc, xs)
            z = zf - (zf - zb) * (x / half) ** 2
            dz = -2 * (zf - zb) * x / half ** 2
            out = np.array([-dz, 0, 1.0]) / np.hypot(1, dz) * [np.sign(sv) if sv else 1, 1, 1]
            p = np.array([np.sign(sv) * x, 0, z])
            for yv, off in ((gy0, 0.0012), ((gy0 + gy1) / 2, 0.0022), (gy1, 0.0008)):
                V.append(p + out * off + [0, yv, 0])
                N.append(out)
                Cc.append([1, 1, 1])
                G.append(True)
        for i in range(len(ss) - 1):
            for j in range(2):
                p = base + i * 3 + j
                T += [[p, p + 3, p + 4], [p, p + 4, p + 1]]
        V, N, T = np.array(V), np.array(N), np.array(T)
        fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
        flip = (fn * N[T].mean(1)).sum(1) < 0
        T[flip] = T[flip][:, ::-1]
        return V, N, T, np.array(Cc), np.array(G)

    def lashes(self):
        b = mh.base()
        L = self.spec.get("lashes", 1.0)
        W, Hh = 512, 256
        img = np.zeros((Hh, W), np.uint8)
        r = np.random.default_rng(5)
        for k in range(int(110 * L)):
            x = r.uniform(6, W - 6)
            ln = Hh * r.uniform(0.3, 0.62)
            lean = (x / W - 0.5) * 60 + r.normal(0, 7)
            p = np.array([[x, Hh], [x + lean * 0.35, Hh - ln * 0.55], [x + lean, Hh - ln]])
            t = np.linspace(0, 1, 12)[:, None]
            c = (1 - t) ** 2 * p[0] + 2 * t * (1 - t) * p[1] + t * t * p[2]
            for i in range(11):
                cv2.line(img, tuple(np.round(c[i] * 8).astype(int).tolist()), tuple(np.round(c[i + 1] * 8).astype(int).tolist()), 255, max(1, int(5 * (1 - i / 11))), cv2.LINE_AA, 3)
        tex = np.dstack([np.full((Hh, W, 3), (14, 9, 8), np.uint8), img])
        m = self.mat("lashes", tex, roughness=0.6, alphaMode="BLEND", doubleSided=True)
        for s in ("l", "r"):
            for part in (1, 2):
                g = f"helper-{s}-eyelashes-{part}"
                fi = np.nonzero(b.faces(g))[0]
                u = np.unique(b.fuv[fi])
                q = b.vt[u]
                # normalise the strip's own UVs to 0..1; root edge is the one touching the eyelid
                uv = np.zeros((len(b.vt), 2))
                lo, hi = q.min(0), q.max(0)
                uv[u] = (q - lo) / (hi - lo)
                uv[:, 1] = uv[:, 1] if part == 2 else 1 - uv[:, 1]
                if self.lash_flip(fi, uv):
                    uv[:, 1] = 1 - uv[:, 1]
                self.plain(f"lash_{s}{part}", m, fi, uvs=uv)

    def lash_flip(self, fi, uv):
        b, B = mh.base(), self.B
        v, t = b.f[fi].ravel(), b.fuv[fi].ravel()
        # root (v=1 at the bottom of the texture) must be nearer the face, so has smaller z
        z = B.v[v][:, 2]
        k = uv[t][:, 1]
        return z[k > 0.8].mean() > z[k < 0.2].mean()

    def eyes(self):
        import eyes
        eyes.build(self)

    # ---- output -----------------------------------------------------
    def save(self, path):
        g, B = self.g, self.B
        names = list(B.names)
        parents = list(B.parent)
        pos = [p for p in B.joint]
        for n, p, x in self.extra_bones:
            parents.append(names.index(p))
            names.append(n)
            pos.append(np.array(x))
        pos = np.array(pos)
        lift = np.array([0, getattr(self, "lift", 0.0), 0])
        pos = pos + lift
        for p in self.prims:
            p["v"] = p["v"] + lift
        root = g.node(name=self.spec["id"], children=[])
        ids = []
        for i, n in enumerate(names):
            t = pos[i] - (pos[parents[i]] if parents[i] >= 0 else 0)
            ids.append(g.node(name=n, translation=[float(x) for x in t]))
        for i, p in enumerate(parents):
            (g.j["nodes"][ids[p]] if p >= 0 else g.j["nodes"][root]).setdefault("children", []).append(ids[i])
        ibm = np.tile(np.eye(4, dtype=np.float32), (len(names), 1, 1))
        ibm[:, 3, :3] = -pos  # column-major layout
        skin_ = {"joints": ids, "inverseBindMatrices": g.acc(ibm.reshape(-1, 16)), "skeleton": ids[0]}
        g.j["skins"] = [skin_]
        mocap = os.environ.get("CHAR_MOCAP")
        if mocap and Path(mocap).is_dir():
            import motion
            self.clips = motion.add_clips(g, ids, names, parents, pos, self.spec.get("clips", motion.DEFAULT), mocap, stance=self.spec.get("stance", 1.0))
        if os.environ.get("CHAR_LOD") == "walker":
            self.lighten(int(os.environ.get("CHAR_TRIS", 18000)))
        mn = list(B.morphs)
        stats = {}
        for p in self.prims:
            n = len(p["v"])
            at = {"POSITION": g.acc(p["v"].astype("float32"), 34962, True), "NORMAL": g.acc(p["n"].astype("float32"), 34962), "TEXCOORD_0": g.acc(p["uv"].astype("float32"), 34962),
                  "JOINTS_0": g.acc(p["idx"].astype("uint8"), 34962)}
            small = os.environ.get("CHAR_LOD") in ("game", "walker")  # game files carry weights and colours as bytes
            if small:
                wq = np.round(np.asarray(p["w"], np.float64) / np.maximum(p["w"].sum(1, keepdims=True), 1e-9) * 255).astype(np.int32)
                wq[np.arange(n), wq.argmax(1)] += 255 - wq.sum(1)
                at["WEIGHTS_0"] = g.acc(wq.astype("uint8"), 34962, normalized=True)
            else:
                at["WEIGHTS_0"] = g.acc(p["w"].astype("float32"), 34962)
            if p["color"] is not None:
                if small:
                    cq = np.concatenate([np.clip(p["color"][:, :3], 0, 1), np.ones((n, 1))], 1)
                    at["COLOR_0"] = g.acc(np.round(cq * 255).astype("uint8"), 34962, normalized=True)
                else:
                    at["COLOR_0"] = g.acc(p["color"].astype("float32"), 34962)
            if p.get("strand") is not None:
                at["_STRAND"] = g.acc(p["strand"].astype("float32"), 34962)
            prim = {"attributes": at, "indices": g.acc(p["tri"].ravel().astype("uint16" if n < 65536 else "uint32"), 34963), "material": p["mat"]}
            mesh = {"name": p["name"], "primitives": [prim]}
            if p["morphs"]:
                use = [k for k in mn if np.abs(p["morphs"][k]).max() > 2e-5]
                if use:
                    # normals are recomputed from the moved surface so smiles and blinks shade correctly
                    base = R.vertex_normals(p["v"], p["tri"])
                    prim["targets"] = [{"POSITION": g.sparse(p["morphs"][k], 1e-5), "NORMAL": g.sparse(R.vertex_normals(p["v"] + p["morphs"][k], p["tri"]) - base, 1e-3)} for k in use]
                    rest = self.spec.get("rest", {})  # a resting expression, e.g. a hint of a smile; loaders start from these weights
                    mesh["weights"] = [float(rest.get(k, 0.0)) for k in use]
                    mesh["extras"] = {"targetNames": use}
            g.j["meshes"].append(mesh)
            nid = g.node(name=p["name"], mesh=len(g.j["meshes"]) - 1, skin=0)
            g.j["nodes"][root]["children"].append(nid)
            stats[p["name"]] = len(p["tri"])
        g.j["nodes"][root]["extras"] = {"character": {"id": self.spec["id"], "name": self.spec["name"], "format": 1, "height": self.spec["height"], "meta": self.spec.get("meta", {})}}
        g.j["scenes"][0]["nodes"] = [root]
        g.save(path)
        return stats


def main(spec_path, out, extra=None):
    spec = json.load(open(spec_path))
    B = Builder(spec, Path(spec_path).parent)
    sheet = fit = None
    if spec.get("likeness"):
        L = spec["likeness"]
        p = Path(os.environ.get("CHAR_SHEETS", Path(__file__).parent / "sheets")) / L["sheet"]
        if p.exists():
            sheet, fit = rgb(p), L
    if spec.get("outfit"):
        import outfit
        outfit.build(B)
    B.skin_parts(sheet, fit)
    if spec.get("hair"):
        import hair
        hair.build(B)
    st = B.save(out)
    print(out, os.path.getsize(out) // 1024, "KB", sum(st.values()), "triangles", st)
    return B


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
