"""Minimal binary glTF writer (numpy arrays in, .glb out)."""
import os
import json
import struct

import numpy as np

CT = {np.dtype("float32"): 5126, np.dtype("uint32"): 5125, np.dtype("uint16"): 5123, np.dtype("uint8"): 5121, np.dtype("int16"): 5122, np.dtype("int8"): 5120}
TY = {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4"}


class GLB:
    def __init__(self, generator="GTADESI character builder"):
        self.j = {"asset": {"version": "2.0", "generator": generator}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "materials": [], "accessors": [], "bufferViews": [], "buffers": [{}]}
        self.bin = bytearray()

    def view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(data)}
        if target:
            v["target"] = target
        self.bin += data
        self.j["bufferViews"].append(v)
        return len(self.j["bufferViews"]) - 1

    def acc(self, a, target=None, minmax=False, normalized=False):
        a = np.ascontiguousarray(a)
        n = 1 if a.ndim == 1 else a.shape[1]
        d = {"bufferView": self.view(a.tobytes(), target), "componentType": CT[a.dtype], "count": len(a), "type": TY[n]}
        if normalized:
            d["normalized"] = True
        if minmax:
            d["min"] = np.atleast_1d(a.min(0)).tolist()
            d["max"] = np.atleast_1d(a.max(0)).tolist()
        self.j["accessors"].append(d)
        return len(self.j["accessors"]) - 1

    def sparse(self, a, tol):
        """Sparse float VEC3 accessor for a morph delta."""
        idx = np.nonzero(np.abs(a).max(1) > tol)[0]
        if len(idx) == 0:
            idx = np.array([0])
        val = a[idx].astype("float32")
        full_min = np.minimum(val.min(0), 0).tolist()
        full_max = np.maximum(val.max(0), 0).tolist()
        d = {"componentType": 5126, "count": len(a), "type": "VEC3", "min": full_min, "max": full_max,
             "sparse": {"count": len(idx), "indices": {"bufferView": self.view(idx.astype("uint32").tobytes()), "componentType": 5125},
                        "values": {"bufferView": self.view(val.tobytes())}}}
        self.j["accessors"].append(d)
        return len(self.j["accessors"]) - 1

    def image(self, data, mime):
        cap = int(os.environ.get("CHAR_TEX", 0))
        if cap:  # game export: textures no larger than the budget
            import cv2
            im = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)
            if max(im.shape[:2]) > cap:
                k = cap / max(im.shape[:2])
                im = cv2.resize(im, (int(im.shape[1] * k), int(im.shape[0] * k)), interpolation=cv2.INTER_AREA)
                data = cv2.imencode(".jpg", im, [cv2.IMWRITE_JPEG_QUALITY, 88])[1].tobytes() if mime == "image/jpeg" else cv2.imencode(".png", im)[1].tobytes()
            if mime == "image/webp" and os.environ.get("CHAR_LOD") == "walker":  # street extras: lossy strand atlas
                small = cv2.imencode(".webp", im, [cv2.IMWRITE_WEBP_QUALITY, 82])[1].tobytes()
                data = small if len(small) < len(data) else data
        if os.environ.get("CHAR_LOD") == "game" and mime == "image/jpeg":  # game files: WebP is about half the size of JPEG at the same look
            import cv2
            im = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)
            small = cv2.imencode(".webp", im, [cv2.IMWRITE_WEBP_QUALITY, 84])[1].tobytes()
            if len(small) < len(data):
                data, mime = small, "image/webp"
        self.j.setdefault("images", []).append({"bufferView": self.view(data), "mimeType": mime})
        self.j.setdefault("samplers", [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}])
        self.j.setdefault("textures", []).append({"source": len(self.j["images"]) - 1, "sampler": 0})
        return len(self.j["textures"]) - 1

    def material(self, **m):
        self.j["materials"].append(m)
        return len(self.j["materials"]) - 1

    def node(self, **n):
        self.j["nodes"].append(n)
        return len(self.j["nodes"]) - 1

    def save(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j["buffers"][0]["byteLength"] = len(self.bin)
        js = json.dumps(self.j, separators=(",", ":")).encode()
        js += b" " * (-len(js) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.bin)))
            f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
            f.write(struct.pack("<II", len(self.bin), 0x004E4942) + self.bin)
