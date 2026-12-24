"""MakeHuman hm08 data access: base mesh, morph targets, rig joints and weights.

Source data is CC0 and is not committed. See README.md in this folder for how to fetch it.
Units here are decimetres, as in the source files; build.py converts to metres.
"""
import json
import os
from functools import lru_cache
from pathlib import Path

import numpy as np

DATA = Path(os.environ.get("MH_DATA", "/tmp/mh/s/makehuman-master/makehuman/data"))


class Base:
    def __init__(self, path=DATA / "3dobjs/base.obj"):
        v, vt, faces, fuv, fgroup, groups = [], [], [], [], [], []
        group = None
        for line in open(path):
            p = line.split()
            if not p:
                continue
            if p[0] == "v":
                v.append([float(x) for x in p[1:4]])
            elif p[0] == "vt":
                vt.append([float(x) for x in p[1:3]])
            elif p[0] == "g":
                group = p[1]
                if group not in groups:
                    groups.append(group)
            elif p[0] == "f":
                c = [q.split("/") for q in p[1:]]
                if len(c) == 3:
                    c.append(c[0])
                faces.append([int(q[0]) - 1 for q in c])
                fuv.append([int(q[1]) - 1 for q in c])
                fgroup.append(groups.index(group))
        self.v = np.array(v)
        self.vt = np.array(vt)
        self.f = np.array(faces)
        self.fuv = np.array(fuv)
        self.fg = np.array(fgroup)
        self.groups = groups

    def faces(self, name):
        return self.fg == self.groups.index(name)

    def verts(self, name):
        return np.unique(self.f[self.faces(name)])


@lru_cache(None)
def base():
    return Base()


@lru_cache(None)
def target(name):
    """Dense delta array for a target path such as 'nose/nose-hump-incr'."""
    d = np.zeros((len(base().v), 3))
    for line in open(DATA / "targets" / f"{name}.target"):
        if line.startswith("#") or not line.strip():
            continue
        i, x, y, z = line.split()
        d[int(i)] = float(x), float(y), float(z)
    return d


def morph(weights):
    v = base().v.copy()
    for name, w in weights.items():
        if w:
            v += w * target(name)
    return v


def macro(sex="female", age="young", ethnic=None, muscle=0.5, weight=0.5, height=0.5, ideal=0.5, cup=None, firm=0.5):
    """Macro targets combined the way MakeHuman's own sliders combine them."""
    out = {}
    ages = age if isinstance(age, dict) else {age: 1.0}

    def tri(x, lo, mid, hi):
        return {lo: max(0, 1 - 2 * x), mid: 1 - abs(2 * x - 1), hi: max(0, 2 * x - 1)}

    mus = tri(muscle, "minmuscle", "averagemuscle", "maxmuscle")
    wei = tri(weight, "minweight", "averageweight", "maxweight")
    for a, aw in ages.items():
        for e, w in (ethnic or {"caucasian": 1}).items():
            out[f"macrodetails/{e}-{sex}-{a}"] = aw * w
        for m, mw in mus.items():
            for q, qw in wei.items():
                if mw * qw * aw == 0:
                    continue
                out[f"macrodetails/universal-{sex}-{a}-{m}-{q}"] = aw * mw * qw
                if height != 0.5:
                    h = "maxheight" if height > 0.5 else "minheight"
                    out[f"macrodetails/height/{sex}-{a}-{m}-{q}-{h}"] = aw * mw * qw * abs(height - 0.5) * 2
                if ideal != 0.5:
                    p = "idealproportions" if ideal > 0.5 else "uncommonproportions"
                    out[f"macrodetails/proportions/{sex}-{a}-{m}-{q}-{p}"] = aw * mw * qw * abs(ideal - 0.5) * 2
                if cup is not None and sex == "female":
                    cups = tri(cup, "mincup", "averagecup", "maxcup")
                    firms = tri(firm, "minfirmness", "averagefirmness", "maxfirmness")
                    for c, cw in cups.items():
                        for f, fw in firms.items():
                            n = f"breast/{sex}-{a}-{m}-{q}-{c}-{f}"
                            if cw * fw and (DATA / "targets" / f"{n}.target").exists():
                                out[n] = aw * mw * qw * cw * fw
    return {k: w for k, w in out.items() if (DATA / "targets" / f"{k}.target").exists()}


@lru_cache(None)
def rig():
    return json.load(open(DATA / "rigs/default.mhskel"))


@lru_cache(None)
def weights():
    return json.load(open(DATA / "rigs/default_weights.mhw"))["weights"]


def joint(v, name):
    return v[rig()["joints"][name]].mean(0)


def bone_ends(v, bone):
    b = rig()["bones"][bone]
    return joint(v, b["head"]), joint(v, b["tail"])
