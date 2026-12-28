// Every surface is drawn here in code, so nothing is downloaded and there is no
// photo or map imagery to license. RGB is colour; alpha is glass (used for shine
// and for lit windows at night).
export const LAYER = { PLOT: 0, DENSE: 1, TOWER_A: 2, TOWER_B: 3, GLASS: 4, OFFICE: 5, SHED: 6, CIVIC: 7, TEMPLE: 8, SHOPS_A: 9, SHOPS_B: 10, ROOF: 11, ROOF_TANKS: 12, BRICK: 13, WALL: 14, SOCIETY: 15, MALL: 16, LUXE: 17, ARCADE: 18 };
const COUNT = 19;
export const FACADE_BAYS = 4, FACADE_FLOORS = 4, BAY = 3.2, FLOOR = 3.2;

function rng(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function sheet(S) {
  const make = () => { const c = document.createElement("canvas"); c.width = c.height = S; return c.getContext("2d", { willReadFrequently: true }); };
  const col = make(), gl = make();
  gl.fillStyle = "#000"; gl.fillRect(0, 0, S, S);
  const k = S / 512;
  const api = {
    r: rng(1), S,
    box(x, y, w, h, c) { col.fillStyle = c; col.fillRect(x * k, y * k, w * k, h * k); },
    glass(x, y, w, h, c = "#3d5563", v = 255) {
      const g = col.createLinearGradient(0, y * k, 0, (y + h) * k);
      g.addColorStop(0, "#9fb6c2"); g.addColorStop(0.35, c); g.addColorStop(1, "#1d2a33");
      col.fillStyle = g; col.fillRect(x * k, y * k, w * k, h * k);
      gl.fillStyle = `rgb(${v},${v},${v})`; gl.fillRect(x * k, y * k, w * k, h * k);
    },
    solid(x, y, w, h, c) { api.box(x, y, w, h, c); gl.fillStyle = "#000"; gl.fillRect(x * k, y * k, w * k, h * k); },
    shade(x, y, w, h, a, up = false) {
      const g = col.createLinearGradient(0, y * k, 0, (y + h) * k);
      g.addColorStop(up ? 1 : 0, `rgba(12,14,22,${a})`); g.addColorStop(up ? 0 : 1, "rgba(12,14,22,0)");
      col.fillStyle = g; col.fillRect(x * k, y * k, w * k, h * k);
    },
    grime(n, a) {
      for (let i = 0; i < n; i++) {
        const x = api.r() * 512, y = api.r() * 512, h = 30 + api.r() * 120;
        const g = col.createLinearGradient(0, y * k, 0, (y + h) * k);
        g.addColorStop(0, `rgba(60,52,44,${a * api.r()})`); g.addColorStop(1, "rgba(60,52,44,0)");
        col.fillStyle = g; col.fillRect(x * k, y * k, (2 + api.r() * 9) * k, h * k);
      }
    },
    noise(a) {
      const d = col.getImageData(0, 0, S, S), p = d.data;
      for (let i = 0; i < p.length; i += 4) { const v = (api.r() - 0.5) * a; p[i] += v; p[i + 1] += v; p[i + 2] += v; }
      col.putImageData(d, 0, 0);
    },
    text(s, x, y, w, size, c) { col.fillStyle = c; col.font = `700 ${size * k}px "Noto Sans Devanagari","Nirmala UI",sans-serif`; col.textAlign = "center"; col.textBaseline = "middle"; col.fillText(s, x * k, y * k, w * k); },
    out() {
      const a = col.getImageData(0, 0, S, S).data, b = gl.getImageData(0, 0, S, S).data;
      for (let i = 3; i < a.length; i += 4) a[i] = b[i - 1];
      return a;
    },
  };
  return api;
}

const B = 128;            // one bay or one floor is 128 of 512 drawing units

function window_(s, x, y, w, h, frame, grille) {
  s.solid(x - 5, y - 5, w + 10, h + 10, frame);
  s.glass(x, y, w, h);
  s.solid(x + w / 2 - 1.5, y, 3, h, frame);
  s.shade(x, y, w, 14, 0.55);
  if (grille) { for (let i = 8; i < w; i += 9) s.box(x + i, y, 1.6, h, "rgba(225,222,214,.75)"); for (let i = 14; i < h; i += 22) s.box(x, y + i, w, 1.6, "rgba(225,222,214,.75)"); }
  s.solid(x - 9, y - 13, w + 18, 7, "#d9d4c9");         // sunshade over the window
  s.shade(x - 9, y - 6, w + 18, 16, 0.4);
}

function ac(s, x, y) { s.solid(x, y, 32, 21, "#dcdcd6"); s.box(x + 3, y + 3, 17, 15, "#8c8f8f"); s.box(x + 5, y + 5, 13, 11, "#5f6363"); s.shade(x, y + 21, 32, 16, 0.4); }

function balcony(s, x, y, w, rail) {
  s.solid(x, y, w, 100, "#8d877d"); s.shade(x, y, w, 60, 0.75);
  s.glass(x + 12, y + 22, w * 0.42, 78, "#33434d"); s.solid(x + 12 + w * 0.21, y + 22, 3, 78, "#e5e2da");
  if (s.r() > 0.45) for (let i = 0; i < 4; i++) s.solid(x + w * 0.55 + i * w * 0.1, y + 34 + s.r() * 5, w * 0.08, 24 + s.r() * 16, ["#b8423a", "#2f6f8f", "#e0b13c", "#e9e6df", "#5a8a55", "#a14f86"][Math.floor(s.r() * 6)]);
  if (rail === "glass") s.glass(x, y + 62, w, 38, "#6f8f98", 90);
  else { s.solid(x, y + 60, w, 5, "#4a4744"); for (let i = 3; i < w; i += 8) s.box(x + i, y + 62, 2.4, 38, "#4f4b47"); }
  s.solid(x - 3, y + 100, w + 6, 11, "#efece4"); s.shade(x - 3, y + 111, w + 6, 15, 0.5);
}

/** Main wall colour of Silicon City. The walk-in tower uses the same value. */
export const SOCIETY_WALL = "#CABCA8";

const PAINT = {
  [LAYER.PLOT](s) {
    s.box(0, 0, 512, 512, "#e6dfd2"); s.grime(60, 0.25);
    for (let f = 0; f < 4; f++) {
      s.solid(0, f * B + 118, 512, 10, "#f4f0e7"); s.shade(0, f * B, 512, 14, 0.35);
      for (let b = 0; b < 4; b++) {
        const x = b * B, y = f * B;
        if ((b + f * 3) % 4 === 1) { s.solid(x + 4, y, 120, 128, ["#b98f6c", "#a86d52", "#8f9a94", "#c4ae86"][f]); for (let i = 0; i < 128; i += 11) s.box(x + 4, y + i, 120, 1.3, "rgba(0,0,0,.22)"); window_(s, x + 36, y + 28, 56, 66, "#efeae0", true); }
        else if (b % 2 === 0) balcony(s, x + 8, y + 10, 112, f % 2 ? "glass" : "bars");
        else { window_(s, x + 26, y + 32, 70, 60, "#5a4636", true); if (s.r() > 0.4) ac(s, x + 88, y + 96); }
      }
    }
  },
  [LAYER.DENSE](s) {
    s.box(0, 0, 512, 512, "#d9cfbd");
    for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) {
      const x = b * B, y = f * B, c = ["#8fb7b5", "#d8a98f", "#c9c3b4", "#e3cf9b", "#a7b991", "#d9d2c5"][Math.floor(s.r() * 6)];
      s.box(x, y, B, B, c);
      if (s.r() > 0.6) brick(s, x, y, B, B, "#a4573d", "#8b7a6a");
      if (s.r() > 0.25) window_(s, x + 34, y + 38, 44 + s.r() * 20, 50, "#4c6b57", true); else s.solid(x + 38, y + 30, 46, 98, "#5b4a3b");
      if (s.r() > 0.6) ac(s, x + 90, y + 40);
      s.solid(x, y + 121, B, 7, "#b8b0a2"); s.shade(x, y, B, 16, 0.4);
    }
    s.grime(130, 0.4);
    for (let i = 0; i < 5; i++) s.box(s.r() * 512, 0, 4, 512, "#6d6a64");
  },
  [LAYER.TOWER_A](s) {
    s.box(0, 0, 512, 512, "#ece5d8"); s.box(256, 0, 128, 512, "#b9805c"); s.grime(30, 0.18);
    for (let f = 0; f < 4; f++) { const y = f * B; balcony(s, 6, y + 12, 116, "bars"); window_(s, 156, y + 34, 72, 58, "#f6f3ec", false); window_(s, 290, y + 34, 60, 58, "#f6f3ec", false); ac(s, 236, y + 88); balcony(s, 390, y + 12, 116, "bars"); s.solid(0, y + 123, 512, 5, "#fbf8f1"); }
  },
  [LAYER.TOWER_B](s) {
    s.box(0, 0, 512, 512, "#d6d8d6"); s.box(0, 0, 60, 512, "#6b7780"); s.box(250, 0, 70, 512, "#c2a27c"); s.grime(26, 0.18);
    for (let f = 0; f < 4; f++) { const y = f * B; window_(s, 72, y + 30, 50, 64, "#404a50", false); balcony(s, 134, y + 12, 112, "glass"); window_(s, 262, y + 34, 46, 58, "#404a50", false); balcony(s, 330, y + 12, 112, "glass"); window_(s, 456, y + 34, 42, 58, "#404a50", false); }
  },
  // Silicon City: beige render, white curved balconies on fat balusters, streaks, a few glazed in.
  [LAYER.SOCIETY](s) {
    s.box(0, 0, 512, 512, SOCIETY_WALL); s.box(228, 0, 56, 512, "#A39080"); s.shade(228, 0, 56, 512, 0.25); s.grime(90, 0.32);
    for (let f = 0; f < 4; f++) {
      const y = f * B;
      s.solid(0, y + 124, 512, 4, "#b5a591");
      window_(s, 146, y + 36, 58, 54, "#ece7db", true); window_(s, 304, y + 36, 58, 54, "#ece7db", true);
      s.solid(250, y + 40, 14, 26, "#4a4f50"); if (s.r() > 0.35) ac(s, 236, y + 84);
      for (const x of [8, 384]) {
        const shut = s.r() > 0.72;
        s.solid(x, y, 120, 96, "#75695b"); s.shade(x, y, 120, 56, 0.7);
        if (shut) { s.glass(x + 2, y + 10, 116, 54, "#5d7076", 190); for (let i = 0; i < 5; i++) s.solid(x + i * 29, y + 10, 3, 54, "#e8e4da"); }
        else { s.glass(x + 14, y + 20, 50, 74, "#33434d"); s.solid(x + 38, y + 20, 3, 74, "#e5e2da"); if (s.r() > 0.4) for (let i = 0; i < 4; i++) s.solid(x + 70 + i * 12, y + 30, 9, 20 + s.r() * 14, ["#b8423a", "#2f6f8f", "#e0b13c", "#e9e6df", "#5a8a55"][Math.floor(s.r() * 5)]); }
        // The balcony front bulges, so it is lighter in the middle than at the sides.
        s.solid(x - 5, y + 62, 130, 8, "#fbf8f1"); s.solid(x - 5, y + 98, 130, 16, "#f3efe6"); s.shade(x - 5, y + 114, 130, 14, 0.5);
        for (let i = 0; i < 11; i++) { const e = Math.abs(i - 5) / 5, c = Math.round(246 - e * e * 62); s.solid(x - 3 + i * 11.6, y + 70, 7.6, 28, `rgb(${c},${c - 4},${c - 12})`); s.box(x - 1 + i * 11.6, y + 78, 3.6, 12, "rgba(255,255,255,.45)"); }
        for (let i = 0; i < 3; i++) s.box(x + s.r() * 116, y + 100, 2 + s.r() * 4, 14 + s.r() * 12, "rgba(70,58,46,.3)");
      }
    }
  },
  // Mall: pale stone panels, a tall glass bay, poster bays and thin lit strips.
  [LAYER.MALL](s) {
    s.box(0, 0, 512, 512, "#d6cdbf"); s.grime(40, 0.14);
    for (let y = 0; y < 512; y += 64) s.box(0, y, 512, 1.6, "rgba(90,80,70,.4)");
    for (let x = 0; x < 512; x += 64) s.box(x, 0, 1.6, 512, "rgba(90,80,70,.35)");
    for (let f = 0; f < 4; f++) for (let i = 0; i < 3; i++) s.glass(20 + i * 52, f * B + 4, 48, 118, "#4f7488");
    s.solid(180, 0, 6, 512, "#8d5a2c"); s.solid(12, 0, 6, 512, "#8d5a2c");
    for (const [x, y, w, h] of [[228, 40, 252, 170], [228, 296, 120, 170]]) { s.glass(x, y, w, h, "#46697c"); for (let i = 42; i < w; i += 42) s.solid(x + i, y, 4, h, "#a9adad"); s.solid(x, y + h / 2, w, 4, "#a9adad"); s.shade(x, y, w, 40, 0.4); }
    s.solid(368, 296, 112, 170, "#7d3048"); s.box(378, 306, 92, 150, "#b5445f"); s.box(402, 330, 44, 70, "#f0c27a"); s.box(390, 418, 68, 9, "#f7e6cc");
    for (const y of [250, 506]) { s.glass(196, y, 316, 5, "#fff1cf"); s.box(196, y, 316, 5, "#fff1cf"); }
  },
  // Long orange and ochre block: cream bands, brown vertical strips, plain square windows.
  [LAYER.ARCADE](s) {
    s.box(0, 0, 512, 512, "#cf7a3a"); s.box(256, 0, 256, 512, "#d99a4c"); s.grime(60, 0.22);
    for (let f = 0; f < 4; f++) {
      const y = f * B; s.solid(0, y + 104, 512, 18, "#f0e4cd"); s.shade(0, y + 122, 512, 6, 0.35);
      for (let b = 0; b < 8; b++) { s.solid(b * 64 + 13, y + 31, 38, 50, "#f0e4cd"); s.glass(b * 64 + 17, y + 35, 30, 42, "#3f5560"); }
    }
    for (const x of [0, 192, 256, 448]) s.solid(x, 0, 11, 512, "#6d3f28");
  },
  // Dark curtain wall with bright fins, for new towers and showrooms.
  [LAYER.LUXE](s) {
    s.box(0, 0, 512, 512, "#1c262e");
    for (let f = 0; f < 4; f++) for (let b = 0; b < 8; b++) { s.glass(b * 64 + 3, f * B + 3, 58, 104, ["#335263", "#2c4757", "#3d6071"][Math.floor(s.r() * 3)]); s.solid(b * 64 + 3, f * B + 109, 58, 16, "#2a343b"); }
    for (const x of [0, 256]) s.solid(x, 0, 10, 512, "#c9cdd0");
  },
  [LAYER.GLASS](s) {
    s.box(0, 0, 512, 512, "#2c3b46");
    for (let f = 0; f < 4; f++) for (let b = 0; b < 8; b++) { s.glass(b * 64 + 2, f * B + 2, 60, 98, ["#48708a", "#3f6680", "#527c92"][Math.floor(s.r() * 3)]); s.glass(b * 64 + 2, f * B + 104, 60, 22, "#2b4455", 120); }
  },
  [LAYER.OFFICE](s) {
    s.box(0, 0, 512, 512, "#c9c5bc"); s.grime(50, 0.25);
    for (let f = 0; f < 4; f++) { const y = f * B; s.solid(0, y + 96, 512, 32, "#ddd9cf"); s.box(0, y + 96, 512, 2, "#fff"); s.glass(0, y + 24, 512, 70, "#395463"); s.shade(0, y + 24, 512, 20, 0.6); for (let i = 0; i < 512; i += 64) s.solid(i, y + 24, i % 128 ? 4 : 14, 72, "#b7b2a7"); if (s.r() > 0.3) ac(s, 24 + Math.floor(s.r() * 4) * 128, y + 100); }
  },
  [LAYER.SHED](s) {
    for (let x = 0; x < 512; x += 16) { s.box(x, 0, 8, 512, "#aeb7ba"); s.box(x + 8, 0, 3, 512, "#d4dadb"); s.box(x + 11, 0, 5, 512, "#87918f"); }
    for (let f = 0; f < 2; f++) { s.solid(0, f * 256 + 40, 512, 4, "#6c7779"); s.glass(40, f * 256 + 56, 432, 40, "#5f7a80", 150); for (let i = 40; i < 472; i += 36) s.solid(i, f * 256 + 56, 4, 40, "#7b8688"); }
    s.grime(90, 0.45);
  },
  [LAYER.CIVIC](s) {
    s.box(0, 0, 512, 512, "#d8c39a"); s.grime(50, 0.25);
    for (let f = 0; f < 4; f++) { const y = f * B; s.solid(0, y + 108, 512, 20, "#a4513a"); s.solid(0, y + 8, 512, 88, "#8d7d62"); s.shade(0, y + 8, 512, 80, 0.7); for (let b = 0; b < 4; b++) { s.glass(b * B + 40, y + 34, 62, 48, "#40525a"); s.solid(b * B, y + 8, 18, 100, "#e8d9b8"); } s.solid(0, y + 80, 512, 6, "#e8d9b8"); for (let i = 4; i < 512; i += 12) s.box(i, y + 86, 4, 22, "#e8d9b8"); }
  },
  [LAYER.TEMPLE](s) {
    s.box(0, 0, 512, 512, "#e7d3b3");
    for (let f = 0; f < 4; f++) { const y = f * B; for (let b = 0; b < 4; b++) { s.solid(b * B + 30, y + 30, 68, 86, "#7d4a34"); s.shade(b * B + 30, y + 30, 68, 60, 0.6); s.solid(b * B + 14, y + 20, 16, 100, "#f4e6cb"); s.solid(b * B + 98, y + 20, 16, 100, "#f4e6cb"); s.box(b * B + 46, y + 58, 36, 58, "#c8872f"); } s.solid(0, y, 512, 14, "#c9553b"); s.box(0, y + 14, 512, 4, "#e9b949"); }
    s.grime(20, 0.2);
  },
  [LAYER.SHOPS_A](s) { shops(s, ["किराना स्टोर", "MEDICOS", "चाय नाश्ता", "MOBILE REPAIR", "SWEETS", "TAILOR", "हार्डवेयर", "SALON", "BOOKS", "ढाबा", "OPTICALS", "जूस कॉर्नर", "ELECTRICALS", "BAKERY", "फल सब्ज़ी", "TYRES"]); },
  [LAYER.SHOPS_B](s) { shops(s, ["CLINIC", "साड़ी हाउस", "PROPERTY", "GYM", "COACHING", "FURNITURE", "ज्वैलर्स", "CAFE", "TRAVELS", "PIZZA", "फोटो स्टूडियो", "FOOTWEAR", "DAIRY", "LAUNDRY", "मिठाई", "PRINTING"]); },
  [LAYER.ROOF](s) { roof(s, false); },
  [LAYER.ROOF_TANKS](s) { roof(s, true); },
  [LAYER.WALL](s) { s.box(0, 0, 512, 512, "#e2d6bf"); for (let f = 0; f < 4; f++) { s.box(0, f * B, 512, 9, "#a4513a"); s.shade(0, f * B + 9, 512, 18, 0.35); s.box(0, f * B + 96, 512, 32, "#9b4f3b"); } for (let i = 0; i < 512; i += 128) { s.box(i, 0, 14, 512, "#d2c4aa"); s.box(i + 14, 0, 3, 512, "rgba(40,30,20,.25)"); } s.grime(120, 0.4); },
  [LAYER.BRICK](s) { brick(s, 0, 0, 512, 512, "#a65a3e", "#b7a999"); for (let f = 0; f < 4; f++) { s.solid(0, f * B + 112, 512, 16, "#b3aea4"); for (let b = 0; b < 4; b++) if (s.r() > 0.35) window_(s, b * B + 38, f * B + 34, 54, 56, "#6d5a46", true); } s.grime(60, 0.3); },
};

function brick(s, x, y, w, h, c, mortar) {
  s.box(x, y, w, h, mortar);
  for (let j = 0, r = 0; j < h; j += 5.12, r++) for (let i = r % 2 ? -5 : 0; i < w; i += 10.7) { const v = 0.8 + s.r() * 0.35, n = parseInt(c.slice(1), 16), a = Math.max(0, i), e = Math.min(w, i + 9.6); if (e > a) s.box(x + a, y + j, e - a, 4.1, `rgb(${(n >> 16) * v},${((n >> 8) & 255) * v},${(n & 255) * v})`); }
}

// Four rows of ground-floor shops. The shader picks one row per building.
function shops(s, names) {
  const sign = ["#c8342c", "#1f5fa8", "#e8b21e", "#1f7d4c", "#7a2f86", "#e5672a", "#f1eee6", "#14283c"];
  names.forEach((n, i) => {
    const x = (i % 4) * B, y = Math.floor(i / 4) * B, c = sign[(i * 5 + 3) % 8];
    s.box(x, y, B, B, "#6f675d"); s.solid(x + 2, y + 3, 124, 33, c); s.box(x + 2, y + 3, 124, 2, "rgba(255,255,255,.5)");
    s.text(n, x + 64, y + 20, 112, 21, c === "#e8b21e" || c === "#f1eee6" ? "#1b1b1b" : "#fff");
    s.shade(x, y + 36, B, 26, 0.75);
    if (i % 5 === 2) { s.solid(x + 5, y + 40, 118, 88, "#8b949a"); for (let j = 40; j < 128; j += 5) s.box(x + 5, y + j, 118, 1.4, "#5f686d"); }
    else { s.glass(x + 5, y + 42, 118, 86, "#6b5a3a"); for (let r = 0; r < 3; r++) for (let j = 0; j < 12; j++) s.box(x + 9 + j * 9.4, y + 56 + r * 22, 7.5, 13, sign[Math.floor(s.r() * 8)]); s.solid(x + 5, y + 118, 118, 10, "#4a4038"); }
    s.solid(x, y + 36, 5, 92, "#cfc7b8"); s.solid(x + 123, y + 36, 5, 92, "#cfc7b8");
  });
}

function roof(s, tanks) {
  s.box(0, 0, 512, 512, "#b9b2a6"); s.grime(120, 0.3);
  for (let i = 0; i < 40; i++) s.box(s.r() * 512, s.r() * 512, 20 + s.r() * 90, 10 + s.r() * 60, `rgba(${s.r() > 0.5 ? "90,82,74" : "214,208,198"},.18)`);
  for (let i = 0; i < 512; i += 128) { s.box(i, 0, 1.5, 512, "rgba(60,55,50,.5)"); s.box(0, i, 512, 1.5, "rgba(60,55,50,.5)"); }
  if (!tanks) return;
  for (const [x, y] of [[70, 90], [112, 90], [330, 300], [400, 120], [150, 400]]) { s.box(x + 8, y + 10, 34, 34, "rgba(20,20,26,.45)"); s.box(x, y, 34, 34, "#23262b"); s.box(x + 7, y + 7, 20, 20, "#3a3f46"); s.box(x + 13, y + 13, 8, 8, "#15171a"); }
  s.box(230, 60, 70, 100, "rgba(20,20,26,.45)"); s.box(222, 50, 70, 100, "#d8d0c2"); s.box(420, 330, 60, 84, "#203a63"); for (let i = 0; i < 4; i++) s.box(420, 330 + i * 21, 60, 1.5, "#b9c6d8");
}

/** All facades and roofs in one array texture, so a whole tile of buildings is one draw call. */
export function facadeArray(THREE, size = 512) {
  const data = new Uint8Array(size * size * 4 * COUNT);
  for (let i = 0; i < COUNT; i++) {
    const s = sheet(size); s.r = rng(i * 977 + 5); PAINT[i](s); s.noise(9);
    data.set(s.out(), i * size * size * 4);
  }
  return finish(THREE, new THREE.DataArrayTexture(data, size, size, COUNT));
}

export const GROUND = { ASPHALT: 0, PAVER: 1, SOIL: 2, GRASS: 3, FARM: 4, WATER: 5, CONCRETE: 6, BALLAST: 7 };
/** Tiling ground surfaces, 6 m a side. */
export function groundArray(THREE, size = 256) {
  const data = new Uint8Array(size * size * 4 * 8);
  const base = ["#55565a", "#a39a8d", "#a08d6f", "#66793f", "#8b8a4c", "#3f5d5c", "#a5a199", "#7d766c"];
  for (let i = 0; i < 8; i++) {
    const s = sheet(size); s.r = rng(i * 331 + 9);
    s.box(0, 0, 512, 512, base[i]);
    const speck = (n, a, big) => { for (let j = 0; j < n; j++) { const q = 1 + s.r() * big; s.box(s.r() * 512, s.r() * 512, q * 1.5, q, s.r() > 0.5 ? `rgba(255,250,235,${a * s.r()})` : `rgba(18,16,12,${a * s.r()})`); } };
    if (i === 0) { speck(5000, 0.22, 3); for (let j = 0; j < 5; j++) s.box(s.r() * 400, s.r() * 400, 50 + s.r() * 90, 40 + s.r() * 60, "rgba(25,25,28,.2)"); }
    if (i === 1) { for (let y = 0; y < 512; y += 32) for (let x = (y / 32) % 2 ? -32 : 0; x < 512; x += 64) { const c = s.r() > 0.75 ? "#a8604a" : "#aaa295"; for (const q of x < 0 ? [x, x + 512] : [x]) s.box(q + 1.5, y + 1.5, 61, 29, c); } speck(1500, 0.2, 3); }
    if (i === 2) speck(4200, 0.25, 5);
    if (i === 3) for (let j = 0; j < 9000; j++) s.box(s.r() * 512, s.r() * 512, 2, 4 + s.r() * 7, ["rgba(150,170,80,.4)", "rgba(50,72,28,.45)", "rgba(110,130,58,.4)"][Math.floor(s.r() * 3)]);
    if (i === 4) for (let y = 0; y < 512; y += 32) { s.box(0, y, 512, 13, "#6f7f36"); for (let j = 0; j < 60; j++) s.box(s.r() * 512, y + s.r() * 15, 5, 7, s.r() > 0.5 ? "#96a24b" : "#55692a"); }
    if (i === 5) for (let j = 0; j < 260; j++) s.box(s.r() * 512, s.r() * 512, 40 + s.r() * 90, 2, "rgba(170,200,195,.1)");
    if (i === 6) speck(2600, 0.14, 4);
    if (i === 7) speck(9000, 0.5, 7);
    s.noise(10);
    data.set(s.out(), i * size * size * 4);
  }
  return finish(THREE, new THREE.DataArrayTexture(data, size, size, 8));
}

function finish(THREE, t) {
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** A date palm: ringed trunk and a burst of drooping fronds. */
export function palmTexture(THREE, size = 256) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"), r = rng(41), k = size / 256;
  g.scale(k, k);
  for (let y = 80; y < 256; y += 5) { g.fillStyle = (y / 5) % 2 ? "#6f5b45" : "#59472f"; g.fillRect(121 - (y - 80) * 0.02, y, 13 + (y - 80) * 0.04, 5); }
  for (let i = 0; i < 26; i++) {
    const a = -Math.PI * (0.02 + 0.96 * (i / 25)) , L = 88 + r() * 26, ex = 128 + Math.cos(a) * L, ey = 80 + Math.sin(a) * L * 0.62 + 26, l = 0.7 + r() * 0.45, mx = 128 + Math.cos(a) * L * 0.55, my = 76 + Math.sin(a) * L * 0.85;
    for (let q = 0.12; q < 1; q += 0.035) {
      const x = (1 - q) ** 2 * 128 + 2 * q * (1 - q) * mx + q * q * ex, y = (1 - q) ** 2 * 82 + 2 * q * (1 - q) * my + q * q * ey, n = (1 - q * 0.6) * 15;
      g.strokeStyle = `rgb(${78 * l},${104 * l},${50 * l})`; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(x - n * 0.5, y + n * 0.75); g.lineTo(x, y); g.lineTo(x + n * 0.5, y + n * 0.75); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A neem-like tree: clumps of small leaves on a trunk, drawn on a transparent card. */
export function treeTexture(THREE, size = 256) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"), r = rng(77), k = size / 256;
  g.scale(k, k); g.strokeStyle = "#5d4a38"; g.lineCap = "round";
  for (const [x, y, w] of [[128, 110, 11], [92, 104, 6], [166, 98, 6], [120, 62, 5]]) { g.lineWidth = w; g.beginPath(); g.moveTo(128, 256); g.quadraticCurveTo(128, 175, x, y); g.stroke(); }
  for (const [x, y, R] of [[128, 78, 60], [80, 108, 44], [176, 104, 46], [104, 52, 38], [156, 50, 38], [128, 130, 40]])
    for (let i = 0; i < 520; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * R, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.8, l = 0.55 + 0.5 * (1 - py / 180) + (r() - 0.5) * 0.35;
      g.fillStyle = `rgb(${70 * l},${98 * l},${40 * l})`; g.beginPath(); g.ellipse(px, py, 5, 2.6, r() * 3, 0, 7); g.fill();
    }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
