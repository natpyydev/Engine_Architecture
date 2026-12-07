import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Send, Square, X, Wifi, WifiOff, Cpu, BookOpen, AlertTriangle, Volume2, VolumeX, ShieldCheck } from 'lucide-react';
import { JarvisCoreOrb, OrbState } from './JarvisCoreOrb';
import { EngineParams } from '../engine/engineParams';
import {
  ChatTurn,
  QUICK_ASKS,
  answerBinderExact,
  answerDeterministic,
  answerOffline,
  buildTelemetry,
  buildTutorRequest,
} from '../engine/physicsKnowledgeBase';
import {
  IDLE_STATUS,
  ModelStatus,
  PHYSICS_AI_MODELS,
  PhysicsAiClient,
  isModelCached,
} from '../workers/physicsAiClient';
import { isMobileDevice } from '../three/deviceProfile';
import { Speaker, isSpeechSupported, previewVoice, resolveVoice, saveVoiceName, subscribeToVoices } from '../engine/speech';

interface PhysicsAssistantProps {
  open: boolean;
  onClose: () => void;
  params: EngineParams;
  rpm: number;
}

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  source?: 'model' | 'knowledge-base' | 'calculator' | 'binder';
  /** The language model answered with Technical Binder excerpts in its prompt */
  grounded?: boolean;
  streaming?: boolean;
}

const MB = 1024 * 1024;

/** Compact dropdown text: "Microsoft Aria Online (Natural) - English (United States)" -> "Aria Online (Natural) · en-US" */
const voiceLabel = (v: SpeechSynthesisVoice): string =>
  `${v.name.replace(/^Microsoft\s+/i, '').replace(/\s+-\s+English.*$/i, '')} · ${v.lang.replace('_', '-')}`;

const WELCOME: ChatMessage = {
  id: 0,
  role: 'assistant',
  source: 'knowledge-base',
  content:
    'Hi! I am the Physics Engine Lab tutor. I can see your live engine settings (RPM, heat input, displacement, material) and explain the thermodynamics behind them. ' +
    'I also know every section of our Technical Binder, so try the gold Defense chips to rehearse your presentation. I work offline.',
};

/**
 * Collapsible tutor drawer. Answers come from a small language model running in a Web Worker once it has been
 * downloaded; until then (and when offline for the first time) the built-in knowledge base answers instantly.
 * Both read the live simulation numbers, so questions like "Why did my efficiency drop?" use your actual settings.
 */
export const PhysicsAssistant: React.FC<PhysicsAssistantProps> = React.memo(({ open, onClose, params, rpm }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [modelId, setModelId] = useState<string>(PHYSICS_AI_MODELS[0].id);
  const [status, setStatus] = useState<ModelStatus>(IDLE_STATUS);
  const [cached, setCached] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceName, setVoiceName] = useState<string>('');
  const [online, setOnline] = useState<boolean>(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  const clientRef = useRef<PhysicsAiClient | null>(null);
  const idRef = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const kbTimerRef = useRef<number | null>(null);
  const speakerRef = useRef<Speaker | null>(null);
  const autoSpeakRef = useRef(false);
  const ttsSupported = useMemo(() => isSpeechSupported(), []);
  const latest = useRef({ params, rpm, messages });
  latest.current = { params, rpm, messages };

  // English voices load asynchronously (Chrome / Android / Windows): refresh on 'voiceschanged'
  useEffect(() => {
    if (!ttsSupported) return;
    return subscribeToVoices((list) => {
      setVoices(list);
      setVoiceName(resolveVoice()?.name ?? ''); // saved choice if still installed, otherwise the clearest voice
    });
  }, [ttsSupported]);

  const getSpeaker = useCallback((): Speaker => {
    if (!speakerRef.current) speakerRef.current = new Speaker(setSpeakingId);
    return speakerRef.current;
  }, []);

  const getClient = useCallback((): PhysicsAiClient => {
    if (!clientRef.current) clientRef.current = new PhysicsAiClient(setStatus);
    return clientRef.current;
  }, []);

  // Online / offline indicator
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  // Is the chosen model already on this device? If so, load it straight from the cache (no network needed).
  const everOpened = useRef(false);
  useEffect(() => {
    if (open) everOpened.current = true;
    if (!everOpened.current) return;
    let cancelled = false;
    isModelCached(modelId).then((c) => {
      if (cancelled) return;
      setCached(c);
      if (c && status.phase === 'idle') getClient().load(modelId);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, modelId]);

  // Clean up the worker and any running offline "typing" timer
  useEffect(
    () => () => {
      clientRef.current?.dispose();
      clientRef.current = null;
      if (kbTimerRef.current !== null) window.clearInterval(kbTimerRef.current);
      speakerRef.current?.cancel();
    },
    []
  );

  // Stop talking as soon as the drawer is closed
  useEffect(() => {
    if (!open) speakerRef.current?.cancel();
  }, [open]);

  // Auto-Speak: follow the streaming answer and read each finished sentence
  useEffect(() => {
    if (!autoSpeakRef.current) return;
    const last = messages[messages.length - 1];
    if (last && last.role === 'assistant' && last.id !== 0) speakerRef.current?.update(last.id, last.content, !last.streaming);
  }, [messages]);

  // Escape closes the drawer
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (open && !isMobileDevice()) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const patchMessage = useCallback((id: number, patch: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>)) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m)));
  }, []);

  /** Shows the built-in answer word by word so it feels like the model's streaming. */
  const streamKnowledgeBase = useCallback(
    (id: number, text: string, done: () => void) => {
      const words = text.split(/(\s+)/);
      let i = 0;
      const step = Math.max(6, Math.ceil(words.length / 140)); // long binder answers stream in about 3.5 s
      kbTimerRef.current = window.setInterval(() => {
        const chunk = words.slice(i, i + step).join('');
        i += step;
        patchMessage(id, (m) => ({ content: m.content + chunk }));
        if (i >= words.length) {
          if (kbTimerRef.current !== null) window.clearInterval(kbTimerRef.current);
          kbTimerRef.current = null;
          patchMessage(id, { streaming: false });
          done();
        }
      }, 25);
    },
    [patchMessage]
  );

  const ask = useCallback(
    async (questionRaw: string) => {
      const question = questionRaw.trim();
      if (!question || busy) return;
      speakerRef.current?.cancel(); // a new question silences the previous answer
      setInput('');
      setBusy(true);

      const { params: p, rpm: r, messages: prior } = latest.current;
      const telemetry = buildTelemetry(p, r); // live numbers at the moment of the question
      const history: ChatTurn[] = prior
        .filter((m) => m.id !== 0 && !m.streaming)
        .map((m) => ({ role: m.role, content: m.content }));

      const userId = idRef.current++;
      const botId = idRef.current++;
      // Calculator / unit conversions are exact, so they never go through the small language model
      const exact = answerDeterministic(question);
      // Binder summary / section walk-through / roster come straight from the binder text (exact, no model needed)
      const exactBinder = exact ? null : answerBinderExact(question, telemetry);
      const useModel = status.phase === 'ready' && !exact && !exactBinder;
      if (autoSpeakRef.current) getSpeaker().start(botId);
      setMessages((prev) => [
        ...prev,
        { id: userId, role: 'user', content: question },
        { id: botId, role: 'assistant', content: '', streaming: true, source: useModel ? 'model' : exact ? 'calculator' : exactBinder ? 'binder' : 'knowledge-base' },
      ]);

      const fallback = () => {
        if (autoSpeakRef.current) getSpeaker().start(botId); // the text restarts, so restart the voice too
        patchMessage(botId, { content: '', source: exact ? 'calculator' : exactBinder ? 'binder' : 'knowledge-base', grounded: false, streaming: true });
        streamKnowledgeBase(botId, answerOffline(question, telemetry, p), () => setBusy(false));
      };

      if (!useModel) {
        fallback();
        return;
      }
      try {
        const req = buildTutorRequest(question, telemetry, history, p);
        if (req.grounded) patchMessage(botId, { grounded: true });
        const text = await getClient().generate(
          req.messages,
          req.context,
          (tok) => patchMessage(botId, (m) => ({ content: m.content + tok })),
          req.maxNewTokens
        );
        patchMessage(botId, (m) => ({ streaming: false, content: m.content.trim() ? m.content : text || 'I could not produce an answer. Please try rephrasing.' }));
        setBusy(false);
      } catch {
        fallback(); // the model failed: the offline knowledge base still answers
      }
    },
    [busy, status.phase, getClient, getSpeaker, patchMessage, streamKnowledgeBase]
  );

  const stop = useCallback(() => {
    speakerRef.current?.cancel();
    clientRef.current?.interrupt();
    if (kbTimerRef.current !== null) {
      window.clearInterval(kbTimerRef.current);
      kbTimerRef.current = null;
      setMessages((prev) => prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)));
      setBusy(false);
    }
  }, []);

  const toggleAutoSpeak = () => {
    const next = !autoSpeak;
    autoSpeakRef.current = next;
    setAutoSpeak(next);
    if (!next) speakerRef.current?.cancel();
  };

  const changeVoice = (name: string) => {
    saveVoiceName(name);
    setVoiceName(name);
    if (autoSpeakRef.current) {
      speakerRef.current?.cancel();
      previewVoice(name, 'Voice updated.'); // let the user hear the difference right away
    }
  };

  /** Speaker button on a bubble: replay that answer, or stop if it is being read. */
  const toggleSpeakMessage = (m: ChatMessage) => {
    const sp = getSpeaker();
    if (speakingId === m.id) sp.cancel();
    else sp.speakAll(m.id, m.content);
  };

  const changeModel = (id: string) => {
    if (busy || id === modelId) return;
    clientRef.current?.dispose();
    clientRef.current = null;
    setStatus(IDLE_STATUS);
    setModelId(id);
  };

  const live = useMemo(() => buildTelemetry(params, rpm), [params, rpm]);

  /* ---------------------------------------------------------------- status indicator */
  const modelBadge = (() => {
    switch (status.phase) {
      case 'ready':
        return { icon: <Cpu className="w-3.5 h-3.5" aria-hidden="true" />, text: 'AI model ready · runs offline', tone: 'text-good border-good/50 bg-good/10' };
      case 'downloading':
        return {
          icon: <Download className="w-3.5 h-3.5" aria-hidden="true" />,
          text: `Downloading model ${(status.progress * 100).toFixed(0)} % (${(status.loadedBytes / MB).toFixed(0)} / ${(status.totalBytes / MB).toFixed(0)} MB)`,
          tone: 'text-accent border-accent/50 bg-accent/10',
        };
      case 'loading':
        return { icon: <Cpu className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />, text: 'Loading model…', tone: 'text-accent border-accent/50 bg-accent/10' };
      case 'error':
        return { icon: <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />, text: 'Model unavailable · using knowledge base', tone: 'text-warm border-warm/50 bg-warm/10' };
      default:
        return { icon: <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />, text: 'Offline knowledge base active', tone: 'text-fg-soft border-line-strong bg-raised' };
    }
  })();

  const canDownload = status.phase === 'idle' || status.phase === 'error';
  const showDownload = canDownload && !cached;

  // Mini core orb in the header: pulses while the tutor streams an answer or reads it aloud
  const orbState: OrbState = speakingId !== null || busy ? 'speaking' : status.phase === 'downloading' || status.phase === 'loading' ? 'loading' : 'idle';

  return (
    <>
      {/* Dim backdrop, phones only */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className={`fixed inset-0 z-40 bg-black/50 lg:hidden transition-opacity ${open ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      />
      <aside
        id="physics-assistant"
        role="dialog"
        aria-label="Physics and thermodynamics tutor"
        aria-hidden={!open}
        className={`fixed z-50 flex flex-col bg-panel text-fg border-line shadow-2xl transition-transform duration-200
          inset-x-0 bottom-0 h-[80dvh] rounded-t-2xl border-t
          lg:inset-x-auto lg:right-0 lg:top-0 lg:bottom-auto lg:h-dvh lg:w-[26rem] lg:rounded-none lg:border-t-0 lg:border-l
          ${open ? 'translate-y-0 lg:translate-x-0' : 'translate-y-full lg:translate-y-0 lg:translate-x-full invisible'}`}
      >
        <header className="shrink-0 flex items-center justify-between gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] lg:pt-2 pb-2 border-b border-line">
          <div className="flex items-center gap-2 min-w-0">
            <JarvisCoreOrb size={36} state={orbState} isSpeaking={orbState === 'speaking'} />
            <h2 className="hidden sm:block text-sm font-extrabold uppercase tracking-widest truncate">Physics Tutor</h2>
          </div>
          <div className="flex items-center gap-1">
          {ttsSupported && (
            <select
              value={voiceName}
              onChange={(e) => changeVoice(e.target.value)}
              disabled={voices.length === 0}
              aria-label="Tutor voice"
              title="Choose the voice used to read answers aloud"
              className="h-10 w-[6.75rem] sm:w-36 rounded-lg border border-line-strong bg-raised px-1.5 text-xs text-fg truncate disabled:opacity-40"
            >
              {voices.length === 0 ? (
                <option value="">System voice</option>
              ) : (
                voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {voiceLabel(v)}
                  </option>
                ))
              )}
            </select>
          )}
          <button
            type="button"
            onClick={toggleAutoSpeak}
            disabled={!ttsSupported}
            aria-pressed={autoSpeak}
            title={ttsSupported ? 'Auto-Speak: read answers aloud while they appear (offline voice)' : 'Speech is not available on this device'}
            className={`inline-flex items-center gap-1.5 h-10 px-2.5 rounded-lg border text-xs font-semibold disabled:opacity-40 ${
              autoSpeak ? 'border-accent/60 bg-accent/15 text-accent' : 'border-line-strong bg-raised text-fg-soft hover:text-fg'
            }`}
          >
            {autoSpeak ? <Volume2 className="w-4 h-4" aria-hidden="true" /> : <VolumeX className="w-4 h-4" aria-hidden="true" />}
            Auto-Speak
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tutor"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-fg-soft hover:text-fg hover:bg-raised-hover"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
          </div>
        </header>

        {/* Status + model */}
        <div className="shrink-0 px-3 py-2 space-y-2 border-b border-line">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[11px] font-semibold ${modelBadge.tone}`} role="status">
              {modelBadge.icon}
              {modelBadge.text}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-fg-muted" title="Network connection (the tutor does not need it once the model is stored)">
              {online ? <Wifi className="w-3.5 h-3.5" aria-hidden="true" /> : <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />}
              {online ? 'Online' : 'Offline'}
            </span>
          </div>

          {status.phase === 'downloading' && (
            <div className="h-1.5 rounded-full bg-raised overflow-hidden" aria-hidden="true">
              <div className="h-full bg-accent transition-[width]" style={{ width: `${Math.max(2, status.progress * 100)}%` }} />
            </div>
          )}

          <div className="flex items-center gap-2">
            <select
              value={modelId}
              onChange={(e) => changeModel(e.target.value)}
              disabled={busy || status.phase === 'downloading' || status.phase === 'loading'}
              aria-label="Language model"
              className="min-w-0 flex-1 h-9 rounded-lg border border-line-strong bg-raised text-xs px-2 text-fg"
            >
              {PHYSICS_AI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            {showDownload && (
              <button
                type="button"
                onClick={() => getClient().load(modelId)}
                disabled={!online}
                title={online ? 'Download the model once; afterwards it works without internet' : 'Connect to the internet once to download the model'}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-accent text-white text-xs font-semibold disabled:opacity-40"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Get AI model
              </button>
            )}
            {canDownload && cached && (
              <button
                type="button"
                onClick={() => getClient().load(modelId)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-line-strong bg-raised text-xs font-semibold"
              >
                <Cpu className="w-4 h-4" aria-hidden="true" />
                Load
              </button>
            )}
          </div>
          {status.phase === 'error' && status.error && <p className="text-[11px] text-warm break-words">{status.error}</p>}
          {status.phase === 'idle' && !cached && (
            <p className="text-[11px] text-fg-muted">
              The built-in knowledge base answers without any download. The optional AI model is a one-time download that needs internet, then it is stored on this device.
            </p>
          )}
        </div>

        {/* Live readings the tutor can see */}
        <div className="shrink-0 px-3 py-1.5 text-[11px] font-mono text-fg-muted border-b border-line truncate" title="Live simulation values sent to the tutor with every question">
          {live.rpm.toFixed(0)} rpm · Q_in {live.qInJ.toFixed(0)} J · {live.displacementL.toFixed(2)} L · {live.materialLabel} · η {(live.etaIndicated * 100).toFixed(1)} % · {live.powerKw.toFixed(0)} kW
        </div>

        {/* Conversation */}
        <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3" aria-live="polite">
          {messages.map((m) => (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[92%] rounded-xl px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                  m.role === 'user' ? 'bg-accent text-white' : 'bg-raised border border-line text-fg'
                }`}
              >
                {m.content || (m.streaming ? <span className="text-fg-muted">Thinking…</span> : '')}
                {m.streaming && m.content && <span className="inline-block w-1.5 h-3.5 ml-0.5 align-middle bg-accent animate-pulse" aria-hidden="true" />}
                {m.role === 'assistant' && m.source && m.id !== 0 && !m.streaming && (
                  <div className="mt-1.5 text-[10px] uppercase tracking-wider text-fg-muted">
                    {m.source === 'model'
                      ? m.grounded
                        ? 'AI model · grounded in Technical Binder excerpts, double-check numbers'
                        : 'AI model · small model, double-check numbers'
                      : m.source === 'calculator'
                        ? 'Built-in calculator'
                        : m.source === 'binder'
                          ? 'Technical Binder · offline'
                          : 'Offline knowledge base'}
                  </div>
                )}
                {m.role === 'assistant' && ttsSupported && !m.streaming && m.content && (
                  <button
                    type="button"
                    onClick={() => toggleSpeakMessage(m)}
                    aria-label={speakingId === m.id ? 'Stop reading this answer' : 'Read this answer aloud'}
                    title={speakingId === m.id ? 'Stop' : 'Read aloud'}
                    className="mt-1.5 inline-flex items-center justify-center w-8 h-8 -ml-1 rounded-md text-fg-muted hover:text-fg hover:bg-raised-hover"
                  >
                    {speakingId === m.id ? <Square className="w-3.5 h-3.5" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Quick-ask chips */}
        <div className="shrink-0 px-3 pt-2 flex gap-2 overflow-x-auto" role="group" aria-label="Quick questions">
          {QUICK_ASKS.map((q) => (
            <button
              key={q.label}
              type="button"
              disabled={busy}
              onClick={() => void ask(q.question)}
              className={`shrink-0 min-h-[36px] px-3 rounded-full border text-xs disabled:opacity-40 whitespace-nowrap inline-flex items-center gap-1.5 ${
                q.defense
                  ? 'border-accent/60 bg-accent/10 text-accent hover:bg-accent/20 font-semibold'
                  : 'border-line-strong bg-raised hover:bg-raised-hover text-fg-soft hover:text-fg'
              }`}
            >
              {q.defense && <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />}
              {q.label}
            </button>
          ))}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
          className="shrink-0 flex items-end gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void ask(input);
              }
            }}
            rows={1}
            placeholder="Ask about your engine…"
            aria-label="Your question"
            className="flex-1 resize-none max-h-28 rounded-lg border border-line-strong bg-raised px-3 py-2.5 text-sm text-fg placeholder:text-fg-faint"
          />
          {busy ? (
            <button type="button" onClick={stop} aria-label="Stop answering" className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-bad text-white">
              <Square className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send question"
              className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-accent text-white disabled:opacity-40"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </form>
      </aside>
    </>
  );
});
PhysicsAssistant.displayName = 'PhysicsAssistant';
