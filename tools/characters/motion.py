import os
"""Motion clips: BVH motion capture retargeted onto the character skeleton.

Each bone takes the world direction of the matching captured bone, so the result does not
depend on the two rest poses agreeing (the capture rests with legs apart, ours in an A-pose).
Clips are in place: the hips keep their height and sway but do not travel.
"""
import json
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation as Rot
from scipy.ndimage import gaussian_filter1d

MAP = {"hips": "Hips", "spine": "LowerBack", "chest": "Spine", "upperChest": "Spine1", "neck": "Neck", "head": "Head"}
for s, S in (("left", "Left"), ("right", "Right")):
    MAP.update({f"{s}UpperArm": f"{S}Arm", f"{s}LowerArm": f"{S}ForeArm", f"{s}Hand": f"{S}Hand",
                f"{s}UpperLeg": f"{S}UpLeg", f"{s}LowerLeg": f"{S}Leg", f"{s}Foot": f"{S}Foot", f"{s}Toes": f"{S}ToeBase"})
# the child whose direction defines each bone
AIM = {"hips": "spine", "spine": "chest", "chest": "upperChest", "upperChest": "neck", "neck": "head"}
for s in ("left", "right"):
    AIM.update({f"{s}Shoulder": f"{s}UpperArm", f"{s}UpperArm": f"{s}LowerArm", f"{s}LowerArm": f"{s}Hand", f"{s}Hand": f"{s}MiddleProximal", f"{s}UpperLeg": f"{s}LowerLeg", f"{s}LowerLeg": f"{s}Foot", f"{s}Foot": f"{s}Toes"})
SRC_AIM = {"Hips": "LowerBack", "LowerBack": "Spine", "Spine": "Spine1", "Spine1": "Neck", "Neck": "Head"}
for S in ("Left", "Right"):
    SRC_AIM.update({f"{S}Shoulder": f"{S}Arm", f"{S}Arm": f"{S}ForeArm", f"{S}ForeArm": f"{S}Hand", f"{S}Hand": f"{S}HandIndex1", f"{S}UpLeg": f"{S}Leg", f"{S}Leg": f"{S}Foot", f"{S}Foot": f"{S}ToeBase"})


class Bvh:
    def __init__(self, path):
        tok = Path(path).read_text().split()
        self.names, self.parent, self.offset, self.chan = [], [], [], []
        stack, i = [], 0
        while tok[i] != "MOTION":
            t = tok[i]
            if t in ("ROOT", "JOINT"):
                self.names.append(tok[i + 1])
                self.parent.append(stack[-1] if stack else -1)
                stack.append(len(self.names) - 1)
                i += 2
            elif t == "End":
                self.names.append(None)
                self.parent.append(stack[-1])
                self.chan.append([])
                stack.append(len(self.names) - 1)
                i += 2
            elif t == "OFFSET":
                self.offset.append([float(x) for x in tok[i + 1:i + 4]])
                i += 4
            elif t == "CHANNELS":
                n = int(tok[i + 1])
                self.chan.append(tok[i + 2:i + 2 + n])
                i += 2 + n
            elif t == "}":
                stack.pop()
                i += 1
            else:
                i += 1
        n = int(tok[i + 2])
        self.dt = float(tok[i + 5])
        d = np.array(tok[i + 6:], dtype=np.float64).reshape(n, -1)
        self.offset = np.array(self.offset)
        self.rest = np.zeros_like(self.offset)
        for j, p in enumerate(self.parent):
            self.rest[j] = self.offset[j] + (self.rest[p] if p >= 0 else 0)
        self.world, self.pos, c = [None] * len(self.names), [None] * len(self.names), 0
        for j, ch in enumerate(self.chan):
            p = self.parent[j]
            loc, tr = Rot.identity(n), np.tile(self.offset[j], (n, 1))
            if ch:
                rc = [k for k in ch if k.endswith("rotation")]
                if len(ch) == 6:
                    tr = np.stack([d[:, c + ch.index(a + "position")] for a in "XYZ"], 1)
                loc = Rot.from_euler("".join(k[0] for k in rc), np.stack([d[:, c + ch.index(k)] for k in rc], 1), degrees=True)  # intrinsic, in channel order
                c += len(ch)
            if p < 0:
                self.world[j], self.pos[j] = loc, tr
            else:
                self.world[j], self.pos[j] = self.world[p] * loc, self.pos[p] + self.world[p].apply(tr)
        self.n = n

    def i(self, name):
        return self.names.index(name)


def align(a, b):
    """Smallest rotation taking direction a to direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    ax = np.cross(a, b)
    s, c = np.linalg.norm(ax), float(a @ b)
    return Rot.identity() if s < 1e-8 else Rot.from_rotvec(ax / s * np.arctan2(s, c))


def retarget(bvh, names, parents, joints, start=0.0, end=None, fps=30, loop=False, travel=False, relax=0.0, head_up=0.22, narrow=0.0, plant=False, stance=1.0, upright=1.0, arms_down=0.0):
    """Local rotations (frames, bones, xyzw) and hips positions for one clip."""
    step = max(1, int(round(1 / fps / bvh.dt)))
    a = int(start / bvh.dt)
    b = bvh.n if end is None else min(bvh.n, int(end / bvh.dt))
    fr = np.arange(a, b, step)
    fwd = bvh.world[bvh.i("Hips")][fr].apply([0, 0, 1.0])
    f0 = fwd.mean(0) if loop else fwd[: max(1, fps // 3)].mean(0)
    Y = Rot.from_euler("y", -np.arctan2(f0[0], f0[2]))  # every clip starts facing forward
    world = {}
    for i, n in enumerate(names):  # parents come first
        if n in MAP and MAP[n] in bvh.names:
            s = bvh.i(MAP[n])
            A = Rot.identity()
            if n in AIM and AIM[n] in names:
                dt = joints[names.index(AIM[n])] - joints[i]
                ds = bvh.rest[bvh.i(SRC_AIM[MAP[n]])] - bvh.rest[s]
                if n in ("hips", "spine", "chest", "upperChest", "neck"):
                    ds, dt = np.array([0, 1.0, 0]), np.array([0, 1.0, 0])  # the trunk keeps its own curve
                A = align(dt, ds)
            world[i] = Y * bvh.world[s][fr] * A
            if n == "head":  # the capture's head joint rests tilted down; lift the gaze back to level
                world[i] = world[i] * Rot.from_euler("x", -head_up)
        elif n.startswith("hair"):  # hair hangs with gravity: it turns with the head but does not tilt with it
            f = world[names.index("head")].apply([0, 0, 1.0])
            world[i] = Rot.from_rotvec(np.stack([0 * f[:, 0], np.arctan2(f[:, 0], f[:, 2]), 0 * f[:, 0]], 1))
        else:
            world[i] = world[parents[i]] if parents[i] >= 0 else Rot.identity(len(fr))
    if plant:  # talking and gesturing: the capture's wandering legs are replaced by a quiet stand; the upper body keeps its motion
        hi = names.index("hips")
        world[hi] = Rot.from_rotvec(world[hi].as_rotvec() * 0.3)
        sway = world[hi].as_rotvec()
        for S, sg in (("left", 1), ("right", -1)):
            d0 = joints[names.index(f"{S}Foot")] - joints[names.index(f"{S}UpperLeg")]
            up = align(d0, np.array([-sg * (0.1 * stance - 0.04), -1.0, 0.0]))  # legs straight down under the hips, feet a little apart
            for x in (f"{S}UpperLeg", f"{S}LowerLeg", f"{S}Foot", f"{S}Toes"):
                if x in names:
                    world[names.index(x)] = Rot.from_rotvec(sway * [0, 1, 0]) * (up if "Leg" in x else Rot.identity())
        narrow = 0.0
    if plant:  # the captured actor slouches; the mean lean of each trunk bone is taken out, so she stands straight and only the movement stays
        ci = names.index("upperChest")
        def level(R):
            m = R.as_rotvec().mean(0) * [1, 0, 1]
            return Rot.from_rotvec(-m)
        Cc = level(world[ci])
        for i, n in enumerate(names):
            if n in ("hips", "spine", "chest", "upperChest", "neck", "head"):
                world[i] = level(world[i]) * world[i]
            elif not n.startswith("hair") and "Leg" not in n and "Foot" not in n and "Toes" not in n:
                j, under = i, False
                while j >= 0:
                    if j == ci:
                        under = True
                        break
                    j = parents[j]
                if under:
                    world[i] = Cc * world[i]
    if arms_down > 0:  # at rest the arms hang by the sides with a soft elbow, not held out in front as the capture has them
        for S, sg in (("left", 1), ("right", -1)):
            ua, la, ha = (names.index(f"{S}{x}") for x in ("UpperArm", "LowerArm", "Hand"))
            tu = align(joints[la] - joints[ua], np.array([sg * 0.27, -1.0, 0.0]))
            tl = align(joints[ha] - joints[la], np.array([sg * 0.17, -1.0, 0.14]))
            for i, tg in ((ua, tu), (la, tl)):
                world[i] = tg * Rot.from_rotvec((tg.inv() * world[i]).as_rotvec() * (1 - arms_down))
            kids = [i for i, n in enumerate(names) if n.startswith(S) and any(f in n for f in ("Hand", "Thumb", "Index", "Middle", "Ring", "Little"))]
            turn = Rot.from_rotvec(np.array([0, sg * 0.5, 0]))  # palm toward the thigh
            for i in kids:
                world[i] = tl * turn * Rot.identity(len(fr))
    if upright < 1.0:  # a big stage bend is brought back toward standing: the trunk leans a fraction as far and the arms ride on it
        ci = names.index("upperChest")
        T = world[ci]
        Cc = Rot.from_rotvec(T.as_rotvec() * upright) * T.inv()
        for i, n in enumerate(names):
            if n in ("spine", "chest"):
                world[i] = Rot.from_rotvec(world[i].as_rotvec() * upright)
            elif not n.startswith("hair"):
                j, under = i, False
                while j >= 0:
                    if j == ci:
                        under = True
                        break
                    j = parents[j]
                if under:
                    world[i] = Cc * world[i]
    arms_in = 0.04 if (narrow or plant) else 0.0
    if narrow:  # standing clips: legs come in under the hips so the feet are close, as a person stands at rest
        for S, sg in (("left", 1), ("right", -1)):
            for x in (f"{S}UpperLeg", f"{S}LowerLeg"):
                if x in names:
                    world[names.index(x)] = Y * Rot.from_euler("z", -sg * narrow) * Y.inv() * world[names.index(x)]
    if arms_in:  # the arms hang closer to the body
        for S, sg in (("left", 1), ("right", -1)):
            for x in (f"{S}UpperArm", f"{S}LowerArm", f"{S}Hand"):
                if x in names:
                    world[names.index(x)] = Y * Rot.from_euler("z", -sg * arms_in) * Y.inv() * world[names.index(x)]
    def swing(a, b):  # per-frame smallest rotation from fixed direction a to directions b
        a = a / np.linalg.norm(a)
        b = b / np.linalg.norm(b, axis=1, keepdims=True)
        ax = np.cross(a, b)
        sn = np.linalg.norm(ax, axis=1, keepdims=True)
        return Rot.from_rotvec(ax / np.maximum(sn, 1e-9) * np.arctan2(sn, (b @ a)[:, None]))
    for S in ("left", "right"):
        need = [f"{S}Shoulder", f"{S}UpperArm", f"{S}LowerArm", f"{S}Hand", "upperChest"]
        if not all(x in names for x in need):
            continue
        sh, ua, la, ha, ch = (names.index(x) for x in need)
        # shoulder rhythm: the collarbone follows the arm up and forward, about a third of the way
        c0 = joints[ua] - joints[sh]
        c0 = c0 / np.linalg.norm(c0)
        a0 = joints[la] - joints[ua]
        d = (world[ch].inv() * world[ua]).apply(a0 / np.linalg.norm(a0))
        lift = np.clip(d[:, 1] + 0.35, 0, 1.35)
        tgt = c0 + np.stack([0 * lift, 0.42 * lift, 0.22 * np.clip(d[:, 2], -0.5, 1)], 1)
        tgt = gaussian_filter1d(tgt, 1.5, axis=0, mode="nearest")
        world[sh] = world[ch] * swing(c0, tgt)
        # forearm twist: half of the hand's turn about the forearm goes to the twist joint, so the wrist does not pinch
        tw = f"{S}LowerArmTwist"
        if tw in names:
            ax = joints[ha] - joints[la]
            ax = ax / np.linalg.norm(ax)
            ql = (world[la].inv() * world[ha]).as_quat()
            pr = ql[:, :3] @ ax
            ang = 2 * np.arctan2(pr, ql[:, 3])
            ang = (ang + np.pi) % (2 * np.pi) - np.pi
            world[names.index(tw)] = world[la] * Rot.from_rotvec(ax[None] * (0.5 * ang)[:, None])
    q = np.zeros((len(fr), len(names), 4))
    for i in range(len(names)):
        loc = world[i] if parents[i] < 0 else world[parents[i]].inv() * world[i]
        q[:, i] = loc.as_quat()
    for i, n in enumerate(names):  # relaxed, slightly curled fingers; capture has no finger data
        for f, c in (("Index", 0.28), ("Middle", 0.34), ("Ring", 0.4), ("Little", 0.46)):
            for seg, w in (("Proximal", 1.0), ("Intermediate", 1.2), ("Distal", 0.7)):
                if n in (f"left{f}{seg}", f"right{f}{seg}"):
                    # fingers breathe a little, each on its own rhythm, so the hands are not frozen
                    live = 1 + 0.22 * np.sin(2 * np.pi * np.arange(len(fr)) / len(fr) * (1 + (loop is False)) + c * 9 + (1.3 if n.startswith("left") else 0))
                    q[:, i] = Rot.from_rotvec(np.stack([0 * live, 0 * live, (-1 if n.startswith("left") else 1) * c * w * live], 1)).as_quat()
    # hips: scale by leg length, stay in place
    L = lambda J, c: sum(np.linalg.norm(J[c[k + 1]] - J[c[k]]) for k in range(len(c) - 1))
    tl = L(joints, [names.index(x) for x in ("leftUpperLeg", "leftLowerLeg", "leftFoot")])
    sc = [bvh.i(x) for x in ("LeftUpLeg", "LeftLeg", "LeftFoot")]
    sl = L(bvh.rest, sc)
    k = tl / sl
    hp = Y.apply(bvh.pos[bvh.i("Hips")][fr])
    ank = np.minimum(bvh.pos[sc[2]][:, 1], bvh.pos[bvh.i("RightFoot")][:, 1])
    stand = np.percentile(ank, 5) + sl - (bvh.rest[sc[0]][1] - bvh.rest[bvh.i("Hips")][1])
    hips = joints[names.index("hips")]
    t = np.zeros((len(fr), 3))
    t[:, 1] = hips[1] + (hp[:, 1] - stand) * k - (joints[names.index("leftFoot")][1] - 0) * 0
    path = hp[:, [0, 2]] if travel else gaussian_filter1d(hp[:, [0, 2]], max(1, fps * 0.6), axis=0, mode="nearest")
    if not travel:
        t[:, [0, 2]] = hips[[0, 2]] + (hp[:, [0, 2]] - path) * k
    else:
        t[:, [0, 2]] = hips[[0, 2]] + (hp[:, [0, 2]] - hp[0, [0, 2]]) * k
    if plant:
        t[:, [0, 2]] = hips[[0, 2]]
        d0 = joints[names.index("leftFoot")] - joints[names.index("leftUpperLeg")]
        t[:, 1] = hips[1] + (np.linalg.norm(d0) * 0.9994 + d0[1])
    if loop:  # ease the last frames into the first
        m = min(len(fr) // 3, int(fps * 0.4))
        w = np.linspace(0, 1, m + 2)[1:-1]
        for j, wj in enumerate(w):
            f = len(fr) - m + j
            for i in range(len(names)):
                q0, q1 = q[f, i], q[0, i] * (1 if q[f, i] @ q[0, i] >= 0 else -1)
                v = q0 * (1 - wj) + q1 * wj
                q[f, i] = v / np.linalg.norm(v)
            t[f] = t[f] * (1 - wj) + t[0] * wj
    for i in range(len(names)):  # keep quaternions on one side so they interpolate the short way
        for f in range(1, len(fr)):
            if q[f, i] @ q[f - 1, i] < 0:
                q[f, i] *= -1
    return q.astype(np.float32), t.astype(np.float32), np.arange(len(fr), dtype=np.float32) / fps


def best_loop(bvh, start, min_len, max_len):
    """End time that makes the pose return closest to the one at start."""
    a = int(start / bvh.dt)
    keys = [bvh.i(x) for x in ("LeftFoot", "RightFoot", "LeftHand", "RightHand", "Head")]
    root = bvh.pos[bvh.i("Hips")]
    P = np.stack([bvh.pos[k] - root for k in keys], 1)
    lo, hi = a + int(min_len / bvh.dt), min(bvh.n - 2, a + int(max_len / bvh.dt))
    d = np.linalg.norm(P[lo:hi] - P[a], axis=2).sum(1) + 8 * np.linalg.norm((P[lo + 1:hi + 1] - P[lo:hi]) - (P[a + 1] - P[a]), axis=2).sum(1)
    return (lo + int(np.argmin(d))) * bvh.dt


def add_clips(g, node_ids, names, parents, joints, clips, folder, stance=1.0):
    """Write clips into the glTF. clips: {name: {file, start, end | loop: [min, max]}}."""
    anims = []
    for name, c in clips.items():
        p = Path(folder) / c["file"]
        if not p.exists():
            continue
        bvh = Bvh(p)
        start, end, loop = c.get("start", 0.0), c.get("end"), False
        if c.get("loop"):
            end, loop = best_loop(bvh, start, *c["loop"]), True
        q, t, time = retarget(bvh, names, parents, joints, start, end, c.get("fps", 30), loop, narrow=c.get("narrow", 0.0) * stance, plant=c.get("plant", False), stance=stance, upright=c.get("upright", 1.0), arms_down=c.get("armsDown", 0.0))
        ti = g.acc(time, minmax=True)
        samplers, channels = [], []
        moving = [i for i in range(len(names)) if names[i] in MAP or names[i].endswith(("Shoulder", "LowerArmTwist")) or names[i].startswith("hair") or any(f in names[i] for f in ("Index", "Middle", "Ring", "Little"))]
        for i in moving:
            samplers.append({"input": ti, "output": g.acc(np.round(np.clip(q[:, i], -1, 1) * 32767).astype("int16"), normalized=True) if os.environ.get("CHAR_LOD") in ("game", "walker") else g.acc(q[:, i]), "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": node_ids[i], "path": "rotation"}})
        samplers.append({"input": ti, "output": g.acc(t), "interpolation": "LINEAR"})
        channels.append({"sampler": len(samplers) - 1, "target": {"node": node_ids[names.index("hips")], "path": "translation"}})
        anims.append({"name": name, "samplers": samplers, "channels": channels})
    if anims:
        g.j["animations"] = anims
    return [a["name"] for a in anims]


DEFAULT = json.loads((Path(__file__).parent / "clips.json").read_text()) if (Path(__file__).parent / "clips.json").exists() else {}
