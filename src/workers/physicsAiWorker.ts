/// <reference lib="webworker" />
/**
 * Physics AI tutor worker.
 *
 * All model loading and token generation happens here, off the main thread, so the 3D V8 simulation
 * and the React UI never stall while the language model works.
 *
 * Model files are downloaded once (only when the user asks for it) and then kept in the browser's
 * Cache API by transformers.js ("transformers-cache"), so later sessions load them fully offline.
 * The ONNX Runtime wasm files are served from the app itself (public/ort, see scripts/copy-ort-wasm.mjs).
 */
import { APP_PROMPT_FACTS, APP_PROMPT_FACTS_BRIEF } from '../engine/appKnowledge';
import { pipeline, TextStreamer, InterruptableStoppingCriteria, env } from '@huggingface/transformers';

/* ---------------------------------------------------------------- message protocol */

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Extra context the main thread gives the model for one question. */
export interface AiContext {
  /** Live V8 simulation readings: only sent when the question is about the simulation */
  telemetry?: string;
  /** Short reference notes retrieved from the offline knowledge base (may include numbers computed from the simulator code) */
  facts?: string;
  /** Technical Binder / app-manual excerpts retrieved for this question (lightweight RAG), each tagged with its section */
  binder?: string;
  /** Defense mode: the student is explaining the project, so the answer must stay grounded in the binder excerpts */
  defense?: boolean;
}

export type AiWorkerRequest =
  | { type: 'load'; modelId: string; wasmBase: string }
  | { type: 'generate'; id: number; messages: AiChatMessage[]; context: AiContext; maxNewTokens: number }
  | { type: 'interrupt' };

export type AiWorkerResponse =
  | { type: 'progress'; progress: number; loadedBytes: number; totalBytes: number }
  | { type: 'loading' }
  | { type: 'ready'; modelId: string }
  | { type: 'token'; id: number; text: string }
  | { type: 'done'; id: number; text: string; interrupted: boolean }
  | { type: 'error'; id?: number; message: string; cdnBase?: string };

/* ---------------------------------------------------------------- loose typings (API drift safe) */

interface TextGenerator {
  tokenizer: unknown;
  (messages: AiChatMessage[], options: Record<string, unknown>): Promise<unknown>;
}
const createPipeline = pipeline as unknown as (
  task: string,
  model: string,
  options: Record<string, unknown>
) => Promise<TextGenerator>;
const StreamerClass = TextStreamer as unknown as new (tokenizer: unknown, options: Record<string, unknown>) => unknown;
const looseEnv = env as unknown as {
  allowLocalModels: boolean;
  allowRemoteModels: boolean;
  useBrowserCache: boolean;
  backends: { onnx: { wasm?: { wasmPaths?: string; numThreads?: number; proxy?: boolean } } };
};

/* ---------------------------------------------------------------- system prompt */

const SYSTEM_PROMPT =
  'You are Lab Buddy, a friendly, helpful AI assistant inside the Physics Engine Lab app, made for students. ' +
  'You can answer any kind of question: greetings and small talk, math, coding, general knowledge, study help, science and engineering. ' +
  'Be accurate, clear and concise (usually under 120 words), use simple language and a short example when it helps. ' +
  'For math, work step by step. If you are not sure or do not know, say so instead of guessing. ' +
  'Write plain text only: no markdown, no LaTeX; write formulas like η = 1 − r^(1−γ). For code, give a short plain code snippet.\n\n' +
  APP_PROMPT_FACTS;

const DEFENSE_RULES =
  'DEFENSE MODE: the student is preparing to defend this project in front of a teacher. Answer in 3 to 6 short lines. ' +
  'Copy formulas, constants and numbers exactly as written in the BINDER EXCERPTS or the LIVE SIMULATION; if a value is not there, say it is not in the binder instead of inventing it. ' +
  'Name the binder section you used (for example "Section 2.3"). Never change a formula. If asked to defend a claim that the numbers contradict, say so politely and explain what the numbers show.';

function buildSystemMessage(context: AiContext): AiChatMessage {
  // With binder excerpts the context window is tight (small models): use the short app summary instead of the long one
  let content = context.binder ? SYSTEM_PROMPT.replace(APP_PROMPT_FACTS, '') + APP_PROMPT_FACTS_BRIEF : SYSTEM_PROMPT;
  if (context.defense) content += `\n\n${DEFENSE_RULES}`;
  if (context.telemetry) {
    content +=
      '\n\nLIVE V8 ENGINE SIMULATION (the numbers the student is looking at right now; use them when the question is about the engine or simulation, and never invent other numbers):\n' +
      context.telemetry;
  }
  if (context.facts) content += `\n\nREFERENCE NOTES (use if relevant):\n${context.facts}`;
  if (context.binder) content += `\n\nBINDER EXCERPTS (Group 6 Technical Binder and app manual; authoritative, answer from these):\n${context.binder}`;
  return { role: 'system', content };
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (msg: AiWorkerResponse) => ctx.postMessage(msg);

/* ---------------------------------------------------------------- state */

let generator: TextGenerator | null = null;
let loadedModelId: string | null = null;
let loading: Promise<void> | null = null;
let busy = false;
let interruptRequested = false;
const stopping = new InterruptableStoppingCriteria();

function configureEnv(wasmBase: string) {
  looseEnv.allowLocalModels = false; // models come from the Hugging Face Hub the first time, then from the cache
  looseEnv.allowRemoteModels = true;
  looseEnv.useBrowserCache = true; // Cache API: works offline after the first download
  const wasm = looseEnv.backends.onnx.wasm;
  if (wasm) {
    wasm.wasmPaths = wasmBase; // own origin, not a CDN
    wasm.numThreads = 1; // Android WebView / Tauri are not cross-origin isolated, so no SharedArrayBuffer threads
    wasm.proxy = false; // we are already in a worker
  }
}

async function loadModel(modelId: string, wasmBase: string) {
  if (generator && loadedModelId === modelId) {
    post({ type: 'ready', modelId });
    return;
  }
  if (loading) return loading;
  loading = (async () => {
    try {
      configureEnv(wasmBase);
      generator = null;
      loadedModelId = null;

      // Aggregate download progress over all files of the model
      const files = new Map<string, { loaded: number; total: number }>();
      let lastPost = 0;
      const onProgress = (e: { status?: string; file?: string; loaded?: number; total?: number }) => {
        if (e.status === 'progress' && e.file && typeof e.loaded === 'number' && typeof e.total === 'number') {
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
        } else if (e.status === 'ready') {
          post({ type: 'loading' });
        }
      };

      generator = await createPipeline('text-generation', modelId, {
        dtype: 'q4', // 4-bit quantised weights: small download, fast on CPU/wasm
        device: 'wasm',
        progress_callback: onProgress,
      });
      loadedModelId = modelId;
      post({ type: 'ready', modelId });
    } catch (err) {
      generator = null;
      loadedModelId = null;
      const version = (env as unknown as { version?: string }).version;
      post({
        type: 'error',
        message: `${err instanceof Error ? err.message : String(err)} (runtime path: ${wasmBase})`,
        // Same CDN location transformers.js itself uses by default; the client only tries it while online
        cdnBase: version ? `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${version}/dist/` : undefined,
      });
    } finally {
      loading = null;
    }
  })();
  return loading;
}

async function generate(id: number, messages: AiChatMessage[], context: AiContext, maxNewTokens: number) {
  if (!generator) {
    post({ type: 'error', id, message: 'The language model is not loaded.' });
    return;
  }
  if (busy) {
    post({ type: 'error', id, message: 'The tutor is still answering the previous question.' });
    return;
  }
  busy = true;
  stopping.reset();
  interruptRequested = false;
  let text = '';
  try {
    const streamer = new StreamerClass(generator.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: (chunk: string) => {
        text += chunk;
        post({ type: 'token', id, text: chunk });
      },
    });
    await generator([buildSystemMessage(context), ...messages], {
      max_new_tokens: maxNewTokens,
      do_sample: false, // deterministic: physics answers should not vary run to run
      repetition_penalty: context.defense ? 1.05 : 1.15, // formulas and numbers legitimately repeat in defense answers
      streamer,
      stopping_criteria: stopping,
    });
    post({ type: 'done', id, text: text.trim(), interrupted: interruptRequested });
  } catch (err) {
    post({ type: 'error', id, message: err instanceof Error ? err.message : String(err) });
  } finally {
    busy = false;
  }
}

ctx.addEventListener('message', (event: MessageEvent<AiWorkerRequest>) => {
  const msg = event.data;
  switch (msg.type) {
    case 'load':
      post({ type: 'loading' });
      void loadModel(msg.modelId, msg.wasmBase);
      break;
    case 'generate':
      void generate(msg.id, msg.messages, msg.context, msg.maxNewTokens);
      break;
    case 'interrupt':
      interruptRequested = true;
      stopping.interrupt();
      break;
  }
});
