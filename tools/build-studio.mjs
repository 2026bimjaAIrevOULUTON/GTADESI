// Bundles the character studio into one self-contained studio.html (open by double-click; load a .glb by drag and drop).
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = await build({ entryPoints: [join(root, 'src/studio/main.js')], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none' });
const js = out.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const html = readFileSync(join(root, 'src/studio/template.html'), 'utf8').replace('/*BUNDLE*/', () => js);
writeFileSync(join(root, 'studio.html'), html);
console.log(`studio.html written, ${(html.length / 1024).toFixed(0)} KB`);
