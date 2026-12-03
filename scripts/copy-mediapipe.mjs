// Bundles MediaPipe Tasks Vision (hand tracking) for offline use:
//   node_modules/@mediapipe/tasks-vision/wasm/*  ->  public/mediapipe/wasm/
//   hand_landmarker.task (if present locally)    ->  public/mediapipe/hand_landmarker.task
// If the model is not found locally the app falls back at runtime to Google's official CDN:
// https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
// Safe to run repeatedly; never fails the install / build.
import { existsSync, mkdirSync, readdirSync, copyFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const pkgDir = join('node_modules', '@mediapipe', 'tasks-vision');
const wasmSrc = join(pkgDir, 'wasm');
const outDir = join('public', 'mediapipe');
const wasmDest = join(outDir, 'wasm');
const modelDest = join(outDir, 'hand_landmarker.task');
const modelCandidates = [
  join('assets', 'hand_landmarker.task'),
  join('models', 'hand_landmarker.task'),
  join(pkgDir, 'hand_landmarker.task'),
];

const sameSize = (a, b) => existsSync(b) && statSync(a).size === statSync(b).size;

if (existsSync(wasmSrc)) {
  mkdirSync(wasmDest, { recursive: true });
  let n = 0;
  for (const f of readdirSync(wasmSrc)) {
    const from = join(wasmSrc, f);
    if (!statSync(from).isFile()) continue;
    const to = join(wasmDest, f);
    if (sameSize(from, to)) continue;
    copyFileSync(from, to);
    n++;
  }
  console.log(`[copy-mediapipe] wasm -> ${wasmDest}/ (${n} updated)`);
} else {
  console.warn('[copy-mediapipe] @mediapipe/tasks-vision not installed: run "npm install". Hand Control will load its wasm from the CDN.');
}

const model = modelCandidates.find((p) => existsSync(p));
if (model) {
  mkdirSync(outDir, { recursive: true });
  if (!sameSize(model, modelDest)) copyFileSync(model, modelDest);
  console.log(`[copy-mediapipe] hand_landmarker.task <- ${model}`);
} else if (existsSync(modelDest)) {
  console.log('[copy-mediapipe] hand_landmarker.task already in public/mediapipe/');
} else {
  console.log('[copy-mediapipe] hand_landmarker.task not found locally: Hand Control will download it from the Google MediaPipe CDN.');
}
