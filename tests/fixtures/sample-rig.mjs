// Builds the smallest useful rigged model for tests: a 1.8 m box on two bones, with idle, walk and run clips.
export function sampleRig() {
  const chunks = [], views = [], accessors = []; let at = 0;
  const add = (typed, type, comp, count, extra = {}) => {
    const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength), pad = (4 - (bytes.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: at, byteLength: bytes.length }); chunks.push(bytes, Buffer.alloc(pad)); at += bytes.length + pad;
    accessors.push({ bufferView: views.length - 1, componentType: comp, count, type, ...extra }); return accessors.length - 1;
  };
  const P = [], J = [], W = [];
  for (const y of [0, 1.8]) for (const [x, z] of [[-0.2, -0.12], [0.2, -0.12], [0.2, 0.12], [-0.2, 0.12]]) { P.push(x, y, z); J.push(y ? 1 : 0, 0, 0, 0); W.push(1, 0, 0, 0); }
  const I = [0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, 4, 5, 6, 4, 6, 7, 0, 2, 1, 0, 3, 2];
  const pos = add(new Float32Array(P), 'VEC3', 5126, 8, { min: [-0.2, 0, -0.12], max: [0.2, 1.8, 0.12] });
  const joints = add(new Uint8Array(J), 'VEC4', 5121, 8), weights = add(new Float32Array(W), 'VEC4', 5126, 8), index = add(new Uint16Array(I), 'SCALAR', 5123, 36);
  const ibm = add(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -0.9, 0, 1]), 'MAT4', 5126, 2);
  const clip = (name, len, lean) => {
    const q = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
    const t = add(new Float32Array([0, len / 2, len]), 'SCALAR', 5126, 3, { min: [0], max: [len] }), r = add(new Float32Array([...q(lean), ...q(-lean), ...q(lean)]), 'VEC4', 5126, 3);
    return { name, samplers: [{ input: t, output: r, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }] };
  };
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0, skin: 0, name: 'body' }, { name: 'hips', children: [2] }, { name: 'chest', translation: [0, 0.9, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: pos, JOINTS_0: joints, WEIGHTS_0: weights }, indices: index, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.2, 0.6, 0.9, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    skins: [{ joints: [1, 2], inverseBindMatrices: ibm }],
    animations: [clip('Idle', 2, 0.03), clip('Walk', 1, 0.25), clip('Run', 0.6, 0.5)],
    buffers: [{ byteLength: at }], bufferViews: views, accessors,
  };
  let text = Buffer.from(JSON.stringify(json)); text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks), head = Buffer.alloc(12), h1 = Buffer.alloc(8), h2 = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + bin.length, 8);
  h1.writeUInt32LE(text.length, 0); h1.writeUInt32LE(0x4e4f534a, 4); h2.writeUInt32LE(bin.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, h1, text, h2, bin]);
}
