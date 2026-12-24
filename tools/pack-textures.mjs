// Wraps photo textures in script files the game can load from disk by double-click (fetch is blocked there).
// Usage: node tools/pack-textures.mjs <folder with <material>/color.jpg, normal.jpg, orm.jpg and textures.json>
// Writes textures/<material>.js for the materials listed below, and textures/index.js. Sources and licences: THIRD_PARTY.md.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// material: [maps to ship, metres one repeat covers]. Ground surfaces ship colour only: they are drawn through the map's own shader.
export const WANTED = {
  'plaster-painted': [['color', 'normal', 'orm'], 2.0], 'plaster-interior': [['color', 'normal'], 2.0], 'tile-vitrified': [['color', 'normal', 'orm'], 4.8], 'wood-teak': [['color', 'normal', 'orm'], 1.0],
  'asphalt-plain': [['color'], 2.08], 'pavers-interlock': [['color'], 1.92], 'dirt': [['color'], 2.0], 'grass-patchy': [['color'], 2.1], 'concrete-floor': [['color'], 3.0],
};
export const SKIES = ['haze-day', 'dusk-clear', 'night-city-glow'];
export function pack(dir, name, [maps, size]) {
  const info = { size };
  for (const m of maps) info[m] = 'data:image/jpeg;base64,' + readFileSync(join(dir, name, `${m}.jpg`)).toString('base64');
  return `TEXTURE(${JSON.stringify(name)}, ${JSON.stringify(info)});\n`;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const src = process.argv[2]; if (!src) { console.error('Usage: node tools/pack-textures.mjs <texture folder>'); process.exit(1); }
  const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'textures'); mkdirSync(out, { recursive: true });
  const done = []; let total = 0;
  for (const [name, spec] of Object.entries(WANTED)) {
    if (!existsSync(join(src, name))) { console.warn(`missing: ${name}`); continue; }
    const text = pack(src, name, spec); writeFileSync(join(out, `${name}.js`), text); done.push(name); total += text.length;
  }
  // Skies, used only to light the scene and for reflections; the sky you see is drawn by the game.
  for (const name of SKIES) {
    const file = join(src, 'sky', `${name}.hdr`); if (!existsSync(file)) { console.warn(`missing sky: ${name}`); continue; }
    const text = `TEXTURE(${JSON.stringify('sky-' + name)}, ${JSON.stringify({ hdr: readFileSync(file).toString('base64') })});\n`;
    writeFileSync(join(out, `sky-${name}.js`), text); done.push('sky-' + name); total += text.length;
  }
  writeFileSync(join(out, 'index.js'), `// Written by tools/pack-textures.mjs: the photo textures in this folder.\nTEXTURES(${JSON.stringify(done)});\n`);
  console.log(`${done.length} materials, ${(total / 1048576).toFixed(1)} MB`);
}
