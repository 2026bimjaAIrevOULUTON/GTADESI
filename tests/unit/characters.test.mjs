import test from 'node:test';
import assert from 'node:assert/strict';
import { pack } from '../../tools/pack-character.mjs';
import { sampleRig } from '../fixtures/sample-rig.mjs';

test('a .glb is packed into a script the game can load from disk', () => {
  const glb = sampleRig(), text = pack(glb, 'sample', 1.62, 'Sample');
  let got = null; new Function('CHARACTER', text)((id, data) => { got = { id, data }; });
  assert.equal(got.id, 'sample'); assert.equal(got.data.height, 1.62);
  assert.deepEqual(Buffer.from(got.data.glb, 'base64'), glb);
  assert.equal(glb.readUInt32LE(8), glb.length, 'the sample model states its own length');
});

test('packing refuses the wrong kind of file and unsafe ids', () => {
  assert.throws(() => pack(Buffer.from('not a model at all'), 'x'), /binary glTF/);
  assert.throws(() => pack(sampleRig(), '../x'), /id may only/);
});
