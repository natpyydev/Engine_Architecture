// Copies exactly ONE ONNX Runtime WebAssembly pair (.mjs + .wasm) used by the offline AI tutor (transformers.js)
// into public/, so it is served from the app's own origin (Vite dev, GitHub Pages, Capacitor, Tauri) instead of a CDN.
// Every other variant (threaded / asyncify / jspi / jsep duplicates) is skipped and stale copies are deleted,
// which keeps dist/ and the Android APK small.
//
// Which pair? The one the installed @huggingface/transformers bundle really asks for:
//   - ort-wasm-simd-threaded.{mjs,wasm}        (plain build, ~11 MB wasm)  preferred, used when the runtime requests it
//   - ort-wasm-simd-threaded.jsep.{mjs,wasm}   (WebGPU build, ~21 MB wasm) used when the runtime only knows this name
// transformers.js 3.8.x bundles the WebGPU runtime and requests the .jsep pair; copying the plain pair there would 404.
// Source folders, first match wins (so versions are never mixed):
//   1. @huggingface/transformers/dist   2. @huggingface/transformers/node_modules/onnxruntime-web/dist   3. onnxruntime-web/dist
// Safe to run repeatedly; it never fails the install/build if nothing is found.
import { existsSync, mkdirSync, readdirSync, readFileSync, copyFileSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const PLAIN = 'ort-wasm-simd-threaded';
const JSEP = 'ort-wasm-simd-threaded.jsep';
const dest = 'public';
const transformersDist = join('node_modules', '@huggingface', 'transformers', 'dist');
const candidates = [
  transformersDist,
  join('node_modules', '@huggingface', 'transformers', 'node_modules', 'onnxruntime-web', 'dist'),
  join('node_modules', 'onnxruntime-web', 'dist'),
];

// Does the installed transformers.js bundle request the .jsep file name?
let wantsJsep = true;
try {
  const bundle = join(transformersDist, 'transformers.web.js');
  if (existsSync(bundle)) wantsJsep = readFileSync(bundle, 'utf8').includes(`${JSEP}.wasm`);
} catch {
  /* keep the safe default */
}
const order = wantsJsep ? [JSEP, PLAIN] : [PLAIN, JSEP];

let done = false;
for (const dir of candidates) {
  if (!existsSync(dir)) continue;
  const base = order.find((b) => existsSync(join(dir, `${b}.wasm`)) && existsSync(join(dir, `${b}.mjs`)));
  if (!base) continue;
  mkdirSync(dest, { recursive: true });
  let copied = 0;
  for (const ext of ['wasm', 'mjs']) {
    const from = join(dir, `${base}.${ext}`);
    const to = join(dest, `${base}.${ext}`);
    if (existsSync(to) && statSync(to).size === statSync(from).size) continue; // already up to date
    copyFileSync(from, to);
    copied++;
  }
  // Remove any other ort-wasm* file left over from earlier installs
  for (const f of readdirSync(dest)) {
    if (/^ort-wasm.*\.(wasm|mjs)$/.test(f) && !f.startsWith(`${base}.`)) unlinkSync(join(dest, f));
  }
  const mb = (statSync(join(dest, `${base}.wasm`)).size / 1048576).toFixed(1);
  console.log(`[copy-ort-wasm] ${base}.{wasm,mjs} (${mb} MB) from ${dir} -> ${dest}/ (${copied} updated)`);
  done = true;
  break;
}
if (!done) console.warn('[copy-ort-wasm] No ort-wasm-simd-threaded files found: run "npm install" first. The tutor will fall back to the CDN while online.');
