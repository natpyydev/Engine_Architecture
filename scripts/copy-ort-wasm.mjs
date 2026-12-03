// Copies the ONNX Runtime WebAssembly runtime used by the offline AI tutor (transformers.js)
// into public/, so it is served from the app's own origin (Vite dev, GitHub Pages, Capacitor, Tauri)
// instead of a CDN, and so the default lookup  <origin>/ort-wasm-simd-threaded.*.mjs  always resolves.
//
// Source priority (the first folder that has matching files wins, so versions are never mixed):
//   1. @huggingface/transformers/dist             (the exact runtime that version ships with)
//   2. @huggingface/transformers/node_modules/onnxruntime-web/dist   (nested copy)
//   3. onnxruntime-web/dist                       (hoisted copy)
// Safe to run repeatedly; it never fails the install/build if nothing is found.
import { existsSync, mkdirSync, readdirSync, copyFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const candidates = [
  join('node_modules', '@huggingface', 'transformers', 'dist'),
  join('node_modules', '@huggingface', 'transformers', 'node_modules', 'onnxruntime-web', 'dist'),
  join('node_modules', 'onnxruntime-web', 'dist'),
];
const dest = 'public';
const wanted = /^ort-wasm.*\.(wasm|mjs)$/;

let copied = 0;
for (const dir of candidates) {
  if (!existsSync(dir)) continue;
  const files = readdirSync(dir).filter((f) => wanted.test(f));
  if (files.length === 0) continue;
  mkdirSync(dest, { recursive: true });
  for (const f of files) {
    const to = join(dest, f);
    const from = join(dir, f);
    // skip when already up to date
    if (existsSync(to) && statSync(to).size === statSync(from).size) continue;
    copyFileSync(from, to);
    copied++;
  }
  console.log(`[copy-ort-wasm] ${files.length} ONNX Runtime file(s) from ${dir} -> ${dest}/ (${copied} updated)`);
  process.exit(0);
}
console.warn('[copy-ort-wasm] No ort-wasm* files found: run "npm install" first. The tutor will fall back to the CDN while online.');
