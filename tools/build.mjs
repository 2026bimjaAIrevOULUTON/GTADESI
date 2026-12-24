// Bundles src/ into one self-contained index.html, so the game opens by double-click with no server.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const font = (pkg, file, family, weight, range) => {
  const data = readFileSync(join(root, 'node_modules/@fontsource', pkg, 'files', file)).toString('base64');
  return `@font-face{font-family:"${family}";font-weight:${weight};font-style:normal;font-display:block;src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:${range}}`;
};
const DEVA = 'U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+25CC,U+A830-A839,U+A8E0-A8FF', LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212';

export async function bundle() {
  const out = await build({ entryPoints: [join(root, 'src/main.js')], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none' });
  // Faces of one family must share the exact same weight value, or the browser will not combine their scripts.
  const fonts = [
    font('khand', 'khand-latin-500-normal.woff2', 'Khand', 500, LATIN), font('khand', 'khand-latin-700-normal.woff2', 'Khand', 700, LATIN),
    font('khand', 'khand-devanagari-700-normal.woff2', 'Khand', 700, DEVA),
    font('hind', 'hind-latin-400-normal.woff2', 'Hind', 400, LATIN), font('hind', 'hind-latin-600-normal.woff2', 'Hind', 600, LATIN),
  ].join('\n');
  const js = out.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
  const html = readFileSync(join(root, 'src/index.template.html'), 'utf8').replace('/*FONTS*/', () => fonts).replace('/*BUNDLE*/', () => js);
  writeFileSync(join(root, 'index.html'), html);
  return html.length;
}

const size = await bundle();
console.log(`index.html written, ${(size / 1024).toFixed(0)} KB`);
if (process.argv.includes('--serve')) {
  createServer(async (req, res) => { try { await bundle(); } catch (e) { console.error(e.message); } res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(readFileSync(join(root, 'index.html'))); }).listen(5173, () => console.log('Rebuilds on every reload: http://localhost:5173'));
}
