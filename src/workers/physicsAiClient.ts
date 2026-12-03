/**
 * Main-thread side of the physics AI worker: owns the Worker, turns its messages into
 * simple callbacks, and answers "is the model already cached on this device?".
 */
import type { AiChatMessage, AiContext, AiWorkerRequest, AiWorkerResponse } from './physicsAiWorker';

export const PHYSICS_AI_MODELS = [
  { id: 'HuggingFaceTB/SmolLM2-135M-Instruct', label: 'SmolLM2 135M (fastest)' },
  { id: 'HuggingFaceTB/SmolLM2-360M-Instruct', label: 'SmolLM2 360M (better answers)' },
] as const;

export type ModelPhase = 'idle' | 'downloading' | 'loading' | 'ready' | 'error';

export interface ModelStatus {
  phase: ModelPhase;
  /** 0..1 while downloading */
  progress: number;
  loadedBytes: number;
  totalBytes: number;
  modelId: string | null;
  error?: string;
}

export const IDLE_STATUS: ModelStatus = { phase: 'idle', progress: 0, loadedBytes: 0, totalBytes: 0, modelId: null };

/** True when transformers.js has already stored files of this model in the Cache API. */
export async function isModelCached(modelId: string): Promise<boolean> {
  try {
    if (typeof caches === 'undefined') return false;
    if (!(await caches.has('transformers-cache'))) return false;
    const cache = await caches.open('transformers-cache');
    const keys = await cache.keys();
    return keys.some((r) => r.url.includes(modelId) && r.url.includes('.onnx'));
  } catch {
    return false;
  }
}

/** Ask the browser not to evict the downloaded model when storage runs low (best effort). */
export function requestPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.();
  } catch {
    /* ignore */
  }
}

export class PhysicsAiClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private status: ModelStatus = IDLE_STATUS;
  private currentModel: string | null = null;
  private triedCdn = false;
  private pending = new Map<number, { onToken: (t: string) => void; resolve: (text: string) => void; reject: (e: Error) => void }>();

  constructor(private onStatus: (s: ModelStatus) => void) {}

  private setStatus(patch: Partial<ModelStatus>) {
    this.status = { ...this.status, ...patch };
    this.onStatus(this.status);
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('./physicsAiWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<AiWorkerResponse>) => this.handle(e.data);
    w.onerror = (e) => this.fail(e.message || 'The AI worker crashed.');
    this.worker = w;
    return w;
  }

  private handle(msg: AiWorkerResponse) {
    switch (msg.type) {
      case 'progress':
        this.setStatus({ phase: 'downloading', progress: msg.progress, loadedBytes: msg.loadedBytes, totalBytes: msg.totalBytes });
        break;
      case 'loading':
        if (this.status.phase !== 'ready') this.setStatus({ phase: this.status.progress > 0 && this.status.progress < 1 ? 'downloading' : 'loading' });
        break;
      case 'ready':
        this.setStatus({ phase: 'ready', progress: 1, modelId: msg.modelId, error: undefined });
        break;
      case 'token':
        this.pending.get(msg.id)?.onToken(msg.text);
        break;
      case 'done': {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        p?.resolve(msg.text);
        break;
      }
      case 'error':
        if (msg.id !== undefined) {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          p?.reject(new Error(msg.message));
        } else if (!this.triedCdn && msg.cdnBase && navigator.onLine && /backend|wasm|dynamically imported|fetch/i.test(msg.message)) {
          // The local runtime files were not found (for example "npm install" has not copied them yet).
          // ONNX Runtime cannot recover inside the same worker, so start a fresh one that uses the CDN once.
          this.triedCdn = true;
          this.worker?.terminate();
          this.worker = null;
          this.startLoad(this.currentModel ?? '', msg.cdnBase);
        } else {
          this.fail(msg.message);
        }
        break;
    }
  }

  private fail(message: string) {
    this.setStatus({ phase: 'error', error: message });
    this.pending.forEach((p) => p.reject(new Error(message)));
    this.pending.clear();
  }

  /** Download (first time) or load from cache (afterwards) the model. */
  load(modelId: string): void {
    requestPersistentStorage();
    this.currentModel = modelId;
    this.triedCdn = false;
    this.setStatus({ phase: 'loading', progress: 0, loadedBytes: 0, totalBytes: 0, modelId: null, error: undefined });
    // ONNX Runtime files live next to index.html (copied into public/ by scripts/copy-ort-wasm.mjs)
    this.startLoad(modelId, new URL('./', document.baseURI).href);
  }

  private startLoad(modelId: string, wasmBase: string): void {
    const req: AiWorkerRequest = { type: 'load', modelId, wasmBase };
    this.ensureWorker().postMessage(req);
  }

  /** Streams the answer through onToken and resolves with the full text. */
  generate(messages: AiChatMessage[], context: AiContext, onToken: (t: string) => void, maxNewTokens = 256): Promise<string> {
    const id = this.nextId++;
    return new Promise<string>((resolve, reject) => {
      this.pending.set(id, { onToken, resolve, reject });
      const req: AiWorkerRequest = { type: 'generate', id, messages, context, maxNewTokens };
      this.ensureWorker().postMessage(req);
    });
  }

  interrupt(): void {
    const req: AiWorkerRequest = { type: 'interrupt' };
    this.worker?.postMessage(req);
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }
}
