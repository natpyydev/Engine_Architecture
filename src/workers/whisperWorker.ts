/// <reference lib="webworker" />
/**
 * Offline speech-to-text worker (Whisper tiny.en, ~40 MB quantised).
 *
 * Same runtime setup as physicsAiWorker.ts: ONNX Runtime wasm files are served from the app's own origin
 * (public/ort), and the model is kept in the browser Cache API by transformers.js after the first download,
 * so later sessions (Airplane Mode, VS Code Simple Browser, Android APK, Tauri) work fully offline.
 */
import { pipeline, env } from '@huggingface/transformers';

export type WhisperRequest = { type: 'load'; wasmBase?: string } | { type: 'transcribe'; id: number; audio: Float32Array };

export type WhisperResponse =
  | { type: 'loading' }
  | { type: 'progress'; progress: number; loadedBytes: number; totalBytes: number }
  | { type: 'ready'; modelId: string }
  | { type: 'result'; id: number; text: string }
  | { type: 'error'; id?: number; message: string };

interface Transcriber {
  (audio: Float32Array, options: Record<string, unknown>): Promise<unknown>;
}
const createPipeline = pipeline as unknown as (task: string, model: string, options: Record<string, unknown>) => Promise<Transcriber>;
const looseEnv = env as unknown as {
  allowLocalModels: boolean;
  allowRemoteModels: boolean;
  useBrowserCache: boolean;
  backends: { onnx: { wasm?: { wasmPaths?: string; numThreads?: number; proxy?: boolean } } };
};

const MODELS: { id: string; options: Record<string, unknown> }[] = [
  { id: 'onnx-community/whisper-tiny.en', options: { dtype: 'q8' } },
  { id: 'Xenova/whisper-tiny.en', options: { quantized: true } },
];

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (msg: WhisperResponse) => ctx.postMessage(msg);

let transcriber: Transcriber | null = null;
let loading: Promise<void> | null = null;

function configureEnv(wasmBase?: string) {
  looseEnv.allowLocalModels = false;
  looseEnv.allowRemoteModels = true;
  looseEnv.useBrowserCache = true; // Cache API: offline after the first download
  const wasm = looseEnv.backends.onnx.wasm;
  if (wasm) {
    wasm.wasmPaths = wasmBase ?? new URL(import.meta.env.BASE_URL, ctx.location.href).href; // own origin, not a CDN
    wasm.numThreads = 1; // WebViews are not cross-origin isolated
    wasm.proxy = false; // already in a worker
  }
}

function loadModel(wasmBase?: string): Promise<void> {
  if (transcriber) {
    post({ type: 'ready', modelId: 'whisper-tiny.en' });
    return Promise.resolve();
  }
  if (loading) return loading;
  loading = (async () => {
    try {
      configureEnv(wasmBase);
      const files = new Map<string, { loaded: number; total: number }>();
      let lastPost = 0;
      const onProgress = (e: { status?: string; file?: string; loaded?: number; total?: number }) => {
        if (e.status !== 'progress' || !e.file || typeof e.loaded !== 'number' || typeof e.total !== 'number') return;
        files.set(e.file, { loaded: e.loaded, total: e.total });
        const now = performance.now();
        if (now - lastPost < 120) return;
        lastPost = now;
        let loaded = 0;
        let total = 0;
        files.forEach((f) => {
          loaded += f.loaded;
          total += f.total;
        });
        post({ type: 'progress', progress: total > 0 ? loaded / total : 0, loadedBytes: loaded, totalBytes: total });
      };
      let lastError: unknown = null;
      for (const m of MODELS) {
        try {
          files.clear();
          transcriber = await createPipeline('automatic-speech-recognition', m.id, { ...m.options, device: 'wasm', progress_callback: onProgress });
          post({ type: 'ready', modelId: m.id });
          return;
        } catch (err) {
          lastError = err;
        }
      }
      throw lastError;
    } catch (err) {
      transcriber = null;
      post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      loading = null;
    }
  })();
  return loading;
}

async function transcribe(id: number, audio: Float32Array) {
  if (!transcriber) {
    post({ type: 'error', id, message: 'The offline voice model is not loaded.' });
    return;
  }
  try {
    const out = await transcriber(audio, { return_timestamps: false });
    const first = Array.isArray(out) ? out[0] : out;
    const text = first && typeof (first as { text?: unknown }).text === 'string' ? (first as { text: string }).text : '';
    post({ type: 'result', id, text });
  } catch (err) {
    post({ type: 'error', id, message: err instanceof Error ? err.message : String(err) });
  }
}

ctx.addEventListener('message', (event: MessageEvent<WhisperRequest>) => {
  const msg = event.data;
  if (msg.type === 'load') {
    post({ type: 'loading' });
    void loadModel(msg.wasmBase);
  } else {
    void transcribe(msg.id, msg.audio);
  }
});
