// The places "Laal Bahi" adds to Sector 76, along the market side of the main road. Everything here is invented.
import { Place } from '../world/places.js';

const FACE = -3.0845;                                   // the market frontage faces north, a little west
const wallZ = (x) => 3.5 - (x + 198) * 0.0571;          // the compound wall behind the frontage
const DEEP = -30;

/** Where people stand, in world metres. y is found from the ground. h is the way they face. */
export const SPOTS = {
  ravi: { x: -190.6, z: -21.4, h: 0.6 },
  shambhu: { x: -186.6, z: -28.6, h: 1.3 },
  moth: { x: -214, z: wallZ(-214) - 1.6, h: FACE + 0.3 },
};

export function makePlaces() {
  // ---------- chai stall outside Gate 3 ----------
  const chai = new Place({ name: 'Chai stall', x: -192.6, z: -22.4, heading: 0.1, hw: 1.6, hd: 1.1 });
  chai.box(0, 0, 0, 2.2, 0.95, 0.9, 0x2f6f8f).box(0, 0.95, 0, 2.3, 0.05, 1, 0xb8bec2, { solid: false });
  for (const s of [-1, 1]) chai.box(s * 1.1, 0.95, -0.4, 0.06, 1.35, 0.06, 0x5a4632, { solid: false }).box(s * 1.1, 0.95, 0.45, 0.06, 1.2, 0.06, 0x5a4632, { solid: false });
  chai.box(0, 2.2, 0.05, 2.7, 0.06, 1.6, 0xd9480f, { solid: false, bottom: true, mat: 'cloth' });
  chai.box(-0.6, 1, 0, 0.34, 0.3, 0.34, 0x9aa1a6, { solid: false }).box(0.1, 1, 0.1, 0.5, 0.04, 0.3, 0x6b4a2f, { solid: false });
  for (let i = 0; i < 5; i++) chai.box(-0.08 + i * 0.09, 1.04, 0.1, 0.05, 0.09, 0.05, 0xc58a4a, { solid: false });
  chai.box(0.8, 1, 0, 0.25, 0.4, 0.25, 0xf2c14e, { solid: false }).box(0, 2.08, 0.4, 0.12, 0.12, 0.12, 0xfff0c0, { mat: 'glow', solid: false });
  chai.label(0, 0.5, 0.46, 0, 1, 2, 0.6, '#f2c14e', [['UDHAAR BAND HAI', 92, '#7a1f12'], ['(Raghu chhod ke)', 50, '#7a1f12']]);

  chai.light(0, 2.1, 1.1, 0xffd9a0, 9, 11);

  const plot = (x, back) => ({ x: x - 0.057 * back, z: wallZ(x) - back, heading: FACE });
  // ---------- flower stall ----------
  const flowers = new Place({ name: 'Phool stall', ...plot(-232, 1.2), hw: 2, hd: 1 });
  flowers.box(0, 0, -0.1, 3, 0.5, 1.2, 0x6b4a2f, { mat: 'wood' }).box(0, 0.5, -0.4, 3, 0.35, 0.6, 0x6b4a2f, { mat: 'wood' });
  const heaps = [[-1.1, 0xc0162c], [-0.38, 0xff9a12], [0.36, 0xfaf6e6], [1.1, 0xf4f7ff]];
  heaps.forEach(([x, c], k) => { for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) { const u = ((i * 7 + j * 3 + k) % 5) / 5; flowers.box(x - 0.24 + (i % 3) * 0.24, 0.5 + (j === 2 ? 0.35 : 0) + u * 0.05, 0.36 - Math.floor(i / 3) * 0.13 - (j === 2 ? 0.5 : 0), 0.17, 0.12 + u * 0.06, 0.12, j === 1 && k !== 1 ? 0x2f6b2f : c, { solid: false, mat: 'cloth' }); } });
  for (const s of [-1, 1]) flowers.box(s * 1.5, 0, 0.4, 0.07, 2.4, 0.07, 0x5a4632, { solid: false }).box(s * 1.5, 0, -0.7, 0.07, 2.6, 0.07, 0x5a4632, { solid: false });
  flowers.box(0, 2.42, -0.1, 3.4, 0.06, 1.9, 0x1f7a5a, { solid: false, bottom: true, mat: 'cloth' });
  for (let i = 0; i < 11; i++) for (let j = 0; j < 5; j++) flowers.box(-1.4 + i * 0.28, 2.3 - j * 0.1 - Math.abs(Math.sin(i * 1.3)) * 0.06, 0.62, 0.085, 0.085, 0.085, (i + j) % 3 ? 0xff9a12 : 0xf2c41e, { solid: false, mat: 'cloth' });
  flowers.box(0, 2.3, 0, 0.14, 0.14, 0.14, 0xfff0c0, { mat: 'glow', solid: false });
  flowers.label(0, 2.78, 0.8, 0, 1, 3.2, 0.62, '#14532d', [['छाया फूल भंडार', 104, '#ffd34d'], ['CHHAYA PHOOL BHANDAR', 58, '#fff7e0']]);

  flowers.light(0, 1.9, 2.2, 0xffd9a0, 9, 12);

  // ---------- Mallika's boutique: the front ----------
  const front = (name, x, w, wall, trim) => {
    const p = new Place({ name, ...plot(x, 1.05), hw: w / 2, hd: 0.95 });
    p.box(0, 0, -0.1, w, 3.7, 1.5, wall).box(0, 3.7, 0, w + 0.3, 0.16, 1.9, trim, { solid: false, bottom: true });
    return p;
  };
  const shop = front('Mallika Boutique', -256, 7, 0x6b1a2a, 0xc9a13b);
  shop.box(0, 0, 0.67, 1.25, 2.4, 0.06, 0x3a2016, { solid: false, mat: 'wood' }).box(0.45, 1.05, 0.72, 0.06, 0.3, 0.06, 0xc9a13b, { solid: false });
  for (const s of [-1, 1]) {
    shop.box(s * 2.1, 0.45, 0.665, 2.1, 1.95, 0.04, 0xa87038, { mat: 'glow', solid: false }).box(s * 2.1, 0.35, 0.72, 2.3, 0.1, 0.12, 0xc9a13b, { solid: false });
    [[0xb3122b, -0.62], [0x1f6f6a, 0], [0xd9a514, 0.62]].forEach(([c, o]) => { shop.box(s * 2.1 + o, 0.7, 0.7, 0.34, 1.2, 0.04, c, { solid: false, mat: 'glow' }).box(s * 2.1 + o, 0.7, 0.725, 0.34, 0.07, 0.03, 0xe8c25a, { solid: false, mat: 'glow' }); });
  }
  shop.label(0, 3.12, 0.66, 0, 1, 6.4, 0.95, '#2a0a12', [['मल्लिका', 116, '#ffd98a'], ['MALLIKA BOUTIQUE', 74, '#ffd98a']]);
  shop.light(0, 2.7, 2.2, 0xffd9a0, 14, 13);
  // Masterji's table beside it.
  const tailor = new Place({ name: 'Masterji', ...plot(-248.6, 1.3), hw: 1.4, hd: 1 });
  tailor.box(0, 0, 0.1, 1.8, 0.76, 0.7, 0x6b4a2f, { mat: 'wood' }).box(-0.3, 0.76, 0.1, 0.5, 0.06, 0.2, 0x15171a, { solid: false }).box(-0.12, 0.82, 0.1, 0.12, 0.26, 0.14, 0x15171a, { solid: false }).box(-0.34, 1.0, 0.1, 0.5, 0.09, 0.12, 0x15171a, { solid: false }).box(0.5, 0.76, 0.1, 0.5, 0.16, 0.4, 0xb3122b, { solid: false, mat: 'cloth' });
  tailor.label(0, 0.42, 0.46, 0, 1, 1.6, 0.5, '#efe3c4', [['मास्टरजी', 110, '#5a1f12'], ['BLOUSE · FALL · PICO', 60, '#5a1f12']]);

  // ---------- Club Jhilmil: the back door ----------
  const back = front('Club Jhilmil', -308, 6, 0x23202c, 0x5a2f7a);
  back.box(0, 0, 0.67, 1.3, 2.3, 0.06, 0x3b4048, { solid: false }).box(0.45, 1, 0.72, 0.06, 0.2, 0.06, 0xb8bec2, { solid: false });
  back.box(-2.1, 0, 1.15, 0.9, 1.1, 0.7, 0x2f5a3a).box(2.1, 2.5, 0.68, 1.4, 0.05, 0.05, 0xff4fa0, { mat: 'glow', solid: false }).box(0, 2.42, 0.7, 1.5, 0.05, 0.05, 0xff4fa0, { mat: 'glow', solid: false });
  back.label(0, 3.1, 0.66, 0, 1, 5.4, 0.9, '#120a1e', [['CLUB JHILMIL', 118, '#ff7ac0'], ['STAFF ENTRY · Main gate doosri taraf', 58, '#c9b8ff']]).label(1.9, 1.5, 0.66, 0, 1, 1.2, 0.8, '#e8e4da', [['NO', 90, '#b3122b'], ['SELFIE WITH GUARD', 44, '#22262a']]);

  back.light(0, 2.6, 2.2, 0xff8ac8, 13, 13);

  // ---------- inside the boutique ----------
  const inn = new Place({ name: 'Mallika Boutique', x: shop.x, z: shop.z, y: DEEP, heading: FACE, hw: 4.2, hd: 3.7, indoor: true, camera: 2.6 });
  shell(inn, 4, 3.5, 3.1, 0x7a2536, 0xe9d9b8, 'tile', 0xf3e3d0);
  inn.box(0, 0, 3.42, 1.2, 2.3, 0.1, 0x3a2016, { mat: 'wood' });
  inn.box(1.7, 0, -1.9, 2.6, 0.95, 0.7, 0x4a2a1c, { mat: 'wood' }).box(1.7, 0.95, -1.9, 2.7, 0.05, 0.8, 0xe8d9c0, { solid: false }).box(2.5, 1, -1.9, 0.3, 0.12, 0.3, 0xc9a13b, { solid: false });   // counter, brass bowl
  inn.box(0, 0.004, -0.2, 3.2, 0.01, 2.6, 0x8a2338, { solid: false, mat: 'cloth' }).box(0, 0.008, -0.2, 2.8, 0.01, 2.2, 0xc9a13b, { solid: false, mat: 'cloth' }).box(0, 0.012, -0.2, 2.66, 0.01, 2.06, 0x5f1626, { solid: false, mat: 'cloth' });
  const silks = [0xb3122b, 0x1f6f6a, 0xd9a514, 0x5b3a7a, 0xe07a5f, 0x1f4f8a, 0x2f6b4a, 0xc75b7a, 0xe9dcc0, 0x7a1f3a];
  for (let r = 0; r < 4; r++) for (let i = 0; i < 11; i++) inn.box(-2.6 + i * 0.52, 0.7 + r * 0.52, -3.25, 0.44, 0.3, 0.3, silks[(i * 3 + r * 7) % 10], { solid: false, mat: 'cloth' });
  for (let r = 0; r < 5; r++) inn.box(0, 0.62 + r * 0.52, -3.25, 6, 0.05, 0.42, 0x4a2a1c, { solid: r === 0, mat: 'wood' });
  for (const s of [-1, 1]) { inn.box(s * 3.55, 1.95, 0.6, 0.05, 0.05, 3.2, 0xc9a13b, { solid: false }); for (let i = 0; i < 7; i++) inn.box(s * 3.55, 0.5, -0.8 + i * 0.46, 0.09, 1.45, 0.34, silks[(i * 3 + (s > 0 ? 4 : 0)) % 10], { solid: i === 3, mat: 'cloth' }).box(s * 3.5, 0.5, -0.8 + i * 0.46, 0.12, 0.09, 0.35, 0xe8c25a, { solid: false }); }
  inn.box(-3.3, 0, -2.4, 0.4, 0.5, 0.4, 0x2a2a2a).box(-3.3, 0.5, -2.4, 0.16, 0.42, 0.16, 0xc0162c, { solid: false });                          // the fire extinguisher
  for (const [x, z] of [[-1.6, 0.8], [1.6, 0.8], [0, -1.8]]) inn.box(x, 2.98, z, 0.5, 0.06, 0.5, 0xffe9c4, { mat: 'glow', solid: false });
  inn.label(0, 2.86, -3.36, 0, 1, 3.2, 0.42, '#2a0a12', [['JO NAAM SE BULAAYE, USSE 10% OFF', 110, '#ffd98a']]);
  inn.light(0.3, 2.6, -0.4, 0xffd9a0, 17, 11).light(-0.8, 2.3, 1.4, 0xffc890, 8, 8).light(2.2, 2.4, -2.4, 0xffb870, 8, 7);

  // ---------- inside the club ----------
  const club = new Place({ name: 'Club Jhilmil', x: back.x, z: back.z + 9, y: DEEP, heading: FACE, hw: 13.2, hd: 9.2, indoor: true, camera: 3.7 });
  shell(club, 13, 9, 4.4, 0x2a2338, 0x14121c, 'tile', 0x4a4458);
  const W = 0x3a3150, wall = (x, z, sx, sz) => club.box(x, 0, z, sx, 4.4, sz, W);
  // Service passage by the back door (south-west), open to the hall at its far end.
  wall(-7, 6.85, 0.2, 4.3); wall(-9, 3.2, 4.2, 0.2); club.box(-12, 0, 8.93, 1.3, 2.3, 0.14, 0x3b4048);
  club.box(-8, 0, 8, 1.4, 1.1, 1.2, 0x7a5a3c, { mat: 'wood' }).box(-8, 1.1, 8, 1, 0.8, 0.9, 0x8a6a4a, { mat: 'wood' }).box(-9.8, 0, 3.8, 1.6, 0.9, 0.7, 0x9aa1a6);
  // Office (north-east): one door, on its south wall.
  wall(6, -6.4, 0.2, 5.2); wall(6.9, -3.8, 1.8, 0.2); wall(11.1, -3.8, 4, 0.2); club.box(8.45, 2.3, -3.8, 1.3, 2.1, 0.2, W);
  club.box(10.2, 0, -7.2, 2, 0.78, 0.9, 0x3d2a1c, { mat: 'wood' }).box(10.2, 0, -8.3, 0.7, 1.2, 0.5, 0x15171a).box(6.6, 0, -8.4, 0.9, 1.9, 0.8, 0x4a5058).box(10.9, 0.78, -7.2, 0.06, 0.34, 0.06, 0xc9a13b, { solid: false }).box(10.9, 1.1, -7.2, 0.3, 0.2, 0.3, 0xffc070, { mat: 'glow', solid: false });
  club.label(9.5, 2.5, -8.86, 0, 1, 2.8, 0.9, '#efe3c4', [['LOVELY CHADHA', 110, '#7a1f12'], ['Employee of the Month (72 baar)', 62, '#7a1f12']], 0.3).label(8.45, 2.62, -3.68, 0, 1, 1.1, 0.4, '#1c1826', [['OFFICE', 150, '#ff7ac0']]);
  // Stage along the north wall, with the light board at its left as you face it.
  club.box(0, 0, -7.4, 8, 0.5, 3, 0x1c1826).box(0, 0.5, -7.2, 2.4, 0.95, 0.8, 0x2a2a34).box(0, 1.45, -7.2, 2.2, 0.06, 0.6, 0x4fd6ff, { mat: 'glow', solid: false });
  for (const s of [-1, 1]) club.box(s * 3.2, 0.5, -7.6, 1, 1.9, 0.9, 0x0f0f14).box(s * 3.2, 0.75, -7.13, 0.6, 0.6, 0.04, 0x33303f, { solid: false }).box(s * 3.2, 1.6, -7.13, 0.5, 0.5, 0.04, 0x33303f, { solid: false });
  club.label(0, 3.1, -8.86, 0, 1, 7, 1.2, '#120a1e', [['झिलमिल', 190, '#ff5fb0']], 1);
  club.box(-7.6, 0, -7, 1.6, 1, 0.7, 0x23202c).box(-7.6, 1, -7, 1.5, 0.05, 0.6, 0x19d3c5, { mat: 'glow', solid: false });
  for (let i = 0; i < 8; i++) club.box(-8.2 + i * 0.17, 1.05, -6.95, 0.07, 0.05, 0.3, 0xffa51f, { mat: 'glow', solid: false });
  // Bar (south-east), sofas and pillars: things to hide behind.
  club.box(10, 0, 5.4, 4.6, 1.15, 0.8, 0x4a2a1c, { mat: 'wood' }).box(10, 1.15, 5.4, 4.8, 0.06, 1, 0xffa85a, { mat: 'glow', solid: false });
  for (let i = 0; i < 12; i++) club.box(8 + i * 0.36, 1.7 + (i % 2) * 0.5, 8.8, 0.12, 0.34, 0.12, [0x2f8f5a, 0xd9a514, 0xb3122b, 0x4fa0d6][i % 4], { mat: 'glow', solid: false });
  for (const [x, z] of [[-5.4, 1.4], [5.4, 1.4], [5.4, -2], [-5.4, -3.4]]) club.box(x, 0, z, 0.8, 4.4, 0.8, 0x2f2842).box(x, 1.9, z, 0.84, 0.08, 0.84, 0xff5fb0, { mat: 'glow', solid: false });
  for (const [x, z, sx, sz] of [[-11.9, -1.2, 1, 3], [-9.5, -1.2, 1, 2.2], [0, 7.9, 4, 1], [11.9, 1, 1, 3], [8.6, 1.4, 1, 2.2]]) club.box(x, 0, z, sx, 0.5, sz, 0x6b2150, { mat: 'cloth' }).box(x + (sx < 2 ? Math.sign(x) * 0.35 : 0), 0.5, z + (sx > 2 ? 0.35 : 0), sx < 2 ? 0.3 : sx, 1.05, sx < 2 ? sz : 0.3, 0x7a2a5c, { mat: 'cloth' });
  // Dance floor.
  for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) club.box(-3.85 + i * 1.1, 0.004, -3.75 + j * 1.1, 1.02, 0.02, 1.02, [0x5a1f6a, 0x15505a, 0x6a2a1f, 0x24246a][(i * 2 + j * 3) % 4], { mat: 'glow', solid: false });
  club.light(0, 3.4, -1, 0xff4fa0, 60, 15, 1).light(-7.4, 3.2, -3.5, 0x19d3c5, 34, 13, 2).light(8.6, 3.2, 2, 0xffa050, 36, 13).light(-10, 3.2, 6, 0xffe0b0, 24, 10).light(9.6, 3, -6.2, 0xffe6c4, 30, 10).light(0, 3.4, 5, 0x6a5cff, 34, 13, 1);
  return { chai, flowers, shop, tailor, back, inn, club };
}

/** Four walls, a floor and a ceiling. */
function shell(p, hw, hd, h, wall, floor, mat, ceil) {
  p.box(0, -0.1, 0, hw * 2 + 0.4, 0.1, hd * 2 + 0.4, floor, { mat, solid: false }).box(0, h, 0, hw * 2 + 0.4, 0.15, hd * 2 + 0.4, ceil, { bottom: true });
  p.box(0, 0, -hd - 0.1, hw * 2 + 0.4, h, 0.2, wall).box(0, 0, hd + 0.1, hw * 2 + 0.4, h, 0.2, wall).box(-hw - 0.1, 0, 0, 0.2, h, hd * 2, wall).box(hw + 0.1, 0, 0, 0.2, h, hd * 2, wall);
}

/** Points inside the club, in its own frame. */
export const CLUB = {
  entry: [-12, 7.9], exit: [-12, 8.2], board: [-7.6, -6.1], door: [8.45, -3.8], desk: [10.2, -6.3],
  floor: { x0: -4.4, x1: 4.4, z0: -4.3, z1: 2.3 },                       // where the crowd hides you
  hall: [[-6.2, 4.6, 1], [-6.2, -4.8, 1.2], [4.6, -4.9, 1], [4.6, 4.2, 1.4]],  // round the dance floor
  office: [[8.4, -2.6, 5], [7, -0.6, 1.5], [10.2, -1.6, 2]],                    // in front of the office door
  toBoard: [[6.7, -2.4], [5.6, -3.05], [4.9, -3.6], [4.6, -4.9], [-6.2, -5.1], [-6.6, -5.6]],
  lovely: [[7, 4, 2], [0, 4.6, 2.5], [7, 4, 1], [7.4, -1, 2]],
};
