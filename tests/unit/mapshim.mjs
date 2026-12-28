// Lets world/loader.js read its <script> map tiles from disk under Node, for tests.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url), root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export function installMapShim() {
  globalThis.document = {
    createElement: () => ({ remove() {} }),
    head: { append(el) { queueMicrotask(() => { try { const f = path.resolve(root, el.src); delete require.cache[f]; require(f); } catch (e) { el.onerror?.(e); } }); } },
  };
}
