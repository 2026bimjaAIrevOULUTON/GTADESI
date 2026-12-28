"""Fit a spec's face to a sheet of reference views of an original character.

    python fit_likeness.py specs/sonakshi.json sheet.jpg views.json

views.json is a list of {"crop":[x,y,size],"w":1,"expr":false,"tex":1}. The first view must
be a neutral front view. "w" weights the shape, "tex" the skin colour, and
"expr" lets that view smile without changing the neutral face.
Needs MediaPipe's face_landmarker.task (env FACE_TASK).
"""
import json
import os
import sys
from pathlib import Path

import cv2
import numpy as np
from scipy.optimize import least_squares, lsq_linear
from scipy.spatial.transform import Rotation

import mh
import raster as R
from skin import OVAL

ETH = ["macrodetails/%s-female-young", "macrodetails/%s-male-young"]
SMILE = ["expression/units/caucasian/mouth-corner-puller", "expression/units/caucasian/mouth-open"]
IRIS = np.arange(468, 478)


def landmarker():
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=os.environ.get("FACE_TASK", "/tmp/face.task")), num_faces=1, min_face_detection_confidence=0.2))

    def f(img):
        r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(img)))
        if not r.face_landmarks:
            return None
        k = img.shape[1]
        return np.array([[p.x * k, p.y * img.shape[0], -p.z * k] for p in r.face_landmarks[0]])
    return f


def pose_of(X, p, W):
    q = p * [1, -1, 1]
    w = W / W.sum()
    mx, mq = (X * w[:, None]).sum(0), (q * w[:, None]).sum(0)
    U, S, Vt = np.linalg.svd(((X - mx) * w[:, None]).T @ (q - mq))
    d = np.sign(np.linalg.det(Vt.T @ U.T))
    r = Vt.T @ np.diag([1, 1, d]) @ U.T
    s = (S * [1, 1, d]).sum() / ((X - mx) ** 2 * w[:, None]).sum()
    t = mq - s * r @ mx

    def f(a):
        y = np.exp(a[3]) * X @ Rotation.from_rotvec(a[:3]).as_matrix().T + [a[4], a[5], 0]
        return ((y - q)[:, :2] * W[:, None] / 300).ravel()
    a = least_squares(f, np.r_[Rotation.from_matrix(r).as_rotvec(), np.log(s), t[:2]], x_scale=[0.1, 0.1, 0.1, 0.05, 30, 30]).x
    return Rotation.from_rotvec(a[:3]).as_matrix(), np.exp(a[3]), a[4:6]


def shapes():
    T, names = mh.DATA / "targets", []
    for d in "cheek chin eyes forehead head mouth nose".split():
        for f in sorted((T / d).glob("*.target")):
            n = f.stem
            if n.startswith("r-") or "age" in n or "triangle" in n or (d != "eyes" and ("trans-in" in n or "trans-out" in n)):
                continue
            if d == "head" and any(x in n for x in ("trans", "angle", "back")):
                continue
            names.append([f"{d}/{n}"] if not n.startswith("l-") else [f"{d}/{n}", f"{d}/r-{n[2:]}"])
    return names


def main(spec_path, sheet, views_path, debug="fit-debug.jpg"):
    spec = json.load(open(spec_path))
    views = json.load(open(views_path))
    lm = spec["landmarks"]  # landmark positions on the hm08 surface, shared by every character
    tri, bar, ids = np.array(lm["tri"]), np.array(lm["bar"]), np.array(lm["ids"])
    det = landmarker()
    im = cv2.cvtColor(cv2.imread(sheet), cv2.COLOR_BGR2RGB)
    P = []
    for v in views:
        x, y, n = v["crop"]
        c = cv2.resize(im[y:y + n, x:x + n], (960, 960), interpolation=cv2.INTER_CUBIC)
        p = det(c)
        if p is None:
            raise SystemExit(f"no face found in view {v}")
        P.append(p[ids])
    sex = spec["macro"]["sex"]
    names = shapes()
    eth = [f"macrodetails/{e}-{sex}-young" for e in ("caucasian", "asian", "african")]
    D = [sum(mh.target(x) for x in n) for n in names]
    uni = mh.macro(sex, "young", {"caucasian": 1e-4}, weight=0.55)
    L = lambda a: (a[tri] * bar[:, :, None]).sum(1)
    B0 = L(mh.morph({k: w for k, w in uni.items() if "universal" in k}))
    Bs = np.stack([L(mh.target(e)) for e in eth] + [L(d) for d in D])
    Ex = np.stack([L(mh.target(e)) for e in SMILE])
    K, E, N, V = len(Bs), len(SMILE), len(tri), len(views)
    w = np.r_[0.45, 0.3, 0.25, np.zeros(len(D))]
    e = np.zeros((V, E))
    oval, iris = np.isin(ids, OVAL), np.isin(ids, IRIS)
    brow = np.isin(ids, [70, 63, 105, 66, 107, 300, 293, 334, 296, 336])
    pose = [None] * V
    for it in range(14):
        X = B0 + np.tensordot(w, Bs, 1)
        A, y = [], []
        for i, p in enumerate(P):
            W = np.ones(N) * views[i]["w"]
            W[oval] *= 0.5
            W[iris] = 0
            Xi = X + np.tensordot(e[i], Ex, 1)
            if views[i].get("turned"):  # cheek and outline points slide on turned heads; trust the features only
                W[oval | (np.abs(Xi[:, 0]) > 0.5) | (Xi[:, 1] > Xi[brow, 1].max())] = 0
            r, s, t = pose[i] = pose_of(Xi, p, W + 1e-6)
            q = (p[:, :2] * [1, -1] - t) / s
            for a in (0, 1):
                ex = np.zeros((N, V * E))
                if views[i].get("expr"):
                    ex[:, i * E:i * E + E] = (Ex @ r[a]).T
                A.append(np.c_[(Bs @ r[a]).T, ex] * W[:, None])
                y.append((q[:, a] - B0 @ r[a]) * W)
        lam = np.r_[[0.3] * 3, [1.0] * len(D), [0.3] * (V * E)] * 0.4
        prior = np.r_[0.45, 0.3, 0.25, np.zeros(len(D) + V * E)]
        A = np.vstack(A + [np.diag(lam), [[30] * 3 + [0] * (len(lam) - 3)]])
        y = np.concatenate(y + [lam * prior, [30]])
        z = lsq_linear(A, y, (0, 1.0), method="bvls", max_iter=2000).x
        w, e = z[:K], z[K:].reshape(V, E)
    X = B0 + np.tensordot(w, Bs, 1)
    res = np.zeros((N, 3))
    for k in range(N):
        A, y = [np.eye(3) * 0.35], [np.zeros(3)]
        for i, p in enumerate(P):
            g = views[i].get("res", 0)
            r, s, t = pose[i]
            if g:
                if views[i].get("turned") and (oval[k] or abs(X[k, 0]) > 0.5 or X[k, 1] > X[brow, 1].max()):
                    continue
                q = (p[k, :2] * [1, -1] - t) / s
                A.append(r[:2] * g)
                y.append((q - r[:2] @ (X[k] + e[i] @ Ex[:, k])) * g)
        res[k] = np.linalg.lstsq(np.vstack(A), np.concatenate(y), rcond=None)[0]
    spec["face"] = {q: round(float(x), 3) for n, x in zip([[a] for a in eth] + names, w) if x > 0.02 for q in n}
    lm["res"] = res.round(4).tolist()
    spec["likeness"] = {"sheet": Path(sheet).name, "expr": SMILE, "views": [
        {"R": r.round(6).tolist(), "s": round(float(s), 4), "t": np.round(t, 3).tolist(), "crop": [v["crop"][0], v["crop"][1], v["crop"][2] / 960], "e": e[i].round(3).tolist(), "tex": v.get("tex", 0)}
        for i, (v, (r, s, t)) in enumerate(zip(views, pose))]}
    json.dump(spec, open(spec_path, "w"), separators=(",", ":"))
    o = []
    for i, p in enumerate(P):
        r, s, t = pose[i]
        q = ((X + res + np.tensordot(e[i], Ex, 1)) @ r.T)[:, :2] * s + t
        d = np.hypot(*(q - p[:, :2] * [1, -1]).T)[~oval & (np.abs(X[:, 0]) < 0.5)] / s * 100
        print(f"view {i}: yaw {np.degrees(np.arctan2(r[0, 2], r[2, 2])):.0f} deg, mean error {d.mean():.1f} mm, expr {e[i].round(2)}, scale {s:.0f}")
        x, y, n = views[i]["crop"]
        c = cv2.resize(im[y:y + n, x:x + n], (960, 960))
        for a in p:
            cv2.circle(c, (int(a[0]), int(a[1])), 3, (0, 255, 0), -1)
        for a in q:
            cv2.circle(c, (int(a[0]), int(-a[1])), 3, (255, 0, 0), -1)
        o.append(cv2.resize(c, (480, 480)))
    while len(o) % 3:
        o.append(o[-1] * 0)
    cv2.imwrite(debug, cv2.cvtColor(np.vstack([np.hstack(o[j:j + 3]) for j in range(0, len(o), 3)]), cv2.COLOR_RGB2BGR))


if __name__ == "__main__":
    main(*sys.argv[1:4])
