// Wraps CC0 prop models (.glb) in script files the game can load from disk by double-click.
// Usage: node tools/pack-props.mjs <folder of .glb files>. Writes props/<name>.js and props/index.js. Sources: THIRD_PARTY.md.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const WANTED = ['sofa-large', 'coffee-table', 'dining-table', 'dining-chair', 'cushion', 'potted-plant-b', 'plastic-chair', 'ac-outdoor-unit', 'dustbin', 'trash-bag', 'cardboard-box'];
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const src = process.argv[2]; if (!src) { console.error('Usage: node tools/pack-props.mjs <folder of .glb files>'); process.exit(1); }
  const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'props'); mkdirSync(out, { recursive: true });
  const done = []; let total = 0;
  for (const name of WANTED) {
    const f = join(src, `${name}.glb`); if (!existsSync(f)) { console.warn(`missing: ${name}`); continue; }
    const text = `PROP(${JSON.stringify(name)}, ${JSON.stringify(readFileSync(f).toString('base64'))});\n`;
    writeFileSync(join(out, `${name}.js`), text); done.push(name); total += text.length;
  }
  writeFileSync(join(out, 'index.js'), `// Written by tools/pack-props.mjs: the prop models in this folder.\nPROPS(${JSON.stringify(done)});\n`);
  console.log(`${done.length} props, ${(total / 1048576).toFixed(1)} MB`);
}
