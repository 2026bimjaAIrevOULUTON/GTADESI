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
        c, n, r = skin.paint_head(H, sk["tone"], sk["lip"], liner=sk.get("liner", 0.3), brow=sk.get("brow", 1), bindi=sk.get("bindi"),
                                  stubble=hair.beard_mask(B, s["beard"]) if s.get("beard") else None, hair_mask=hm, hair_col=s.get("hair", {}).get("root", (26, 18, 16)), pores=sk.get("pores", 1))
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
        mhead = self.mat("skin_head", c, n, r, ao=skin.dilate((a * 255).astype(np.uint8), H.mask))
        c, n, r = skin.paint_body(tex, sk.get("bodyTone", sk["tone"]), nails=sk.get("nails"), body=B, size=sk.get("bodySize", 2048))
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
            if name == "head" and self.spec.get("subdivide", True) and os.environ.get("CHAR_LOD") != "game":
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
        teeth = self.mat("teeth", factor=(0.78, 0.73, 0.64, 1), roughness=0.25)
        for g in ("helper-upper-teeth", "helper-lower-teeth"):
            fi = np.nonzero(b.faces(g))[0]  # kept a little inside the lips so the corners never show through
            u, V = np.unique(b.f[fi]), B.v
            B.v = V.copy()
            B.v[u] = V[u] * [0.92, 1, 1] - [0, 0.0025 if "upper" in g else 0.001, 0.005]
            self.plain(g[7:], teeth, fi)
            B.v = V
        fi = np.nonzero(b.faces("helper-tongue"))[0]
        u, V = np.unique(b.f[fi]), B.v
        B.v = V.copy()
        B.v[u] = V[u] - [0, 0.005, 0.009]
        self.plain("tongue", self.mat("tongue", factor=(0.42, 0.13, 0.13, 1), roughness=0.42), np.nonzero(b.faces("helper-tongue"))[0])
        B.v = V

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
            self.clips = motion.add_clips(g, ids, names, parents, pos, self.spec.get("clips", motion.DEFAULT), mocap)
        mn = list(B.morphs)
        stats = {}
        for p in self.prims:
            n = len(p["v"])
            at = {"POSITION": g.acc(p["v"].astype("float32"), 34962, True), "NORMAL": g.acc(p["n"].astype("float32"), 34962), "TEXCOORD_0": g.acc(p["uv"].astype("float32"), 34962),
                  "JOINTS_0": g.acc(p["idx"].astype("uint8"), 34962), "WEIGHTS_0": g.acc(p["w"].astype("float32"), 34962)}
            if p["color"] is not None:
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
                    mesh["weights"] = [0.0] * len(use)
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
