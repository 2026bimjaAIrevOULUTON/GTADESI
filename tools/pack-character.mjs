// Wraps a rigged .glb in a script file the game can load from disk by double-click.
// Usage: node tools/pack-character.mjs <model.glb> <id> [height in metres] [display name]
// Writes characters/<id>.js. Then name the id in src/theme.js (characters).
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export function pack(glb, id, height, name) {
  if (!/^[a-z0-9_-]+$/i.test(id)) throw new Error('The id may only use letters, digits, - and _');
  if (glb.readUInt32LE(0) !== 0x46546c67) throw new Error('Not a binary glTF (.glb) file');
  const info = { glb: glb.toString('base64') }; if (height) info.height = height; if (name) info.name = name;
  return `CHARACTER(${JSON.stringify(id)}, ${JSON.stringify(info)});\n`;
}

/** Rewrites characters/index.js, the list of characters the game may ask for. */
export function writeList(dir) {
  const ids = readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'index.js').map((f) => f.slice(0, -3)).sort();
  writeFileSync(join(dir, 'index.js'), `// Written by tools/pack-character.mjs: the characters in this folder.\nCHARACTERS(${JSON.stringify(ids)});\n`);
  return ids;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, id, height, name] = process.argv.slice(2);
  if (!file || !id) { console.error('Usage: node tools/pack-character.mjs <model.glb> <id> [height in metres] [display name]'); process.exit(1); }
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'characters'); mkdirSync(dir, { recursive: true });
  const text = pack(readFileSync(file), id, height ? Number(height) : undefined, name);
  writeFileSync(join(dir, `${id}.js`), text);
  writeList(dir);
  console.log(`characters/${id}.js written, ${(text.length / 1024).toFixed(0)} KB`);
}
