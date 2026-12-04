import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, ChevronRight, Compass, Hand, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { Speaker, cleanForSpeech, isSpeechSupported } from '../engine/speech';
import type { CameraPresetId } from '../three/EngineCanvas';
import type { ViewMode } from '../engine/types';
import type { Theme } from '../theme';

/** Everything the app must set for one tour step (App.tsx implements it). */
export interface TourSetup {
  rpm: number;
  view: ViewMode;
  camera: CameraPresetId;
  theme: Theme;
  /** Experiment preset id from experimentPresets.ts; omitted = default engine (5.0 L, 100 % heat, aluminum alloy) */
  presetId?: string;
  /** Make sure the live results / P-V diagram are visible (opens the Results tab on phones, leaves Presentation mode) */
  showResults?: boolean;
}

interface TourStep {
  title: string;
  equation?: string;
  body: string;
  prompt?: string;
  setup: TourSetup;
}

const STEPS: TourStep[] = [
  {
    title: 'Four-Stroke V8 Kinematics',
    body: 'Intake, compression, power, exhaust: one cycle is 720° of crank rotation. Watch the pistons and the intake / exhaust valves open and close in time, running at 2,500 RPM in the cutaway view.',
    prompt: 'Try the 0.25x slow-motion button to see each stroke.',
    setup: { rpm: 2500, view: 'cutaway', camera: 'iso', theme: 'dark' },
  },
  {
    title: 'First Law & the Ideal Otto Cycle',
    equation: 'W_net = Q_in − Q_out',
    body: 'Over one full cycle the internal energy returns to its start (ΔU = 0), so the work we get is the heat we put in minus the heat rejected. That net work is the area enclosed by the live P-V diagram.',
    prompt: 'Raise Heat Input and watch the loop grow.',
    setup: { rpm: 2500, view: 'cutaway', camera: 'piston', theme: 'dark', showResults: true },
  },
  {
    title: 'Wall Conduction & Material Limits',
    equation: 'q = k · A · ΔT / d',
    body: 'Heat flows through the cylinder wall in proportion to its conductivity k and the temperature difference. The Thermal Overheat preset pushes the wall past its service limit, so the Ultra theme shifts from green to amber to crimson.',
    prompt: 'Switch the material to a better conductor and watch it cool back down.',
    setup: { rpm: 6500, view: 'cutaway', camera: 'iso', theme: 'ultra', presetId: 'thermal-overheat', showResults: true },
  },
  {
    title: 'Linear Thermal Expansion',
    equation: 'ΔL = α · L₀ · ΔT',
    body: 'Hotter metal grows. The bore expands by its expansion coefficient α times its length times the temperature rise, which is why piston clearances matter.',
    prompt: 'Click any 3D part to inspect its live temperature and expansion.',
    setup: { rpm: 3500, view: 'normal', camera: 'piston', theme: 'ultra', presetId: 'peak-efficiency' },
  },
  {
    title: 'AR Hand Controls & AI Tutor',
    body: 'Turn on Hand Control and steer the engine with your webcam: open hand for RPM, pinch to orbit, two hands to explode the view, thumbs up to shift, fist to pause. The offline AI Tutor answers questions from our Technical Binder.',
    setup: { rpm: 2500, view: 'cutaway', camera: 'iso', theme: 'dark' },
  },
];

interface GuidedTourProps {
  /** Applies a step's camera, theme and physics settings */
  onApply: (setup: TourSetup) => void;
  onExit: () => void;
  onOpenTutor: () => void;
  onOpenHandControl: () => void;
}

const isTyping = (el: HTMLElement | null): boolean => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/** Compact bottom-centre narration card: Previous / Next / Exit, one short defense step at a time. */
export const GuidedTour: React.FC<GuidedTourProps> = ({ onApply, onExit, onOpenTutor, onOpenHandControl }) => {
  const [index, setIndex] = useState(0);
  const [voiceOn, setVoiceOn] = useState<boolean>(true); // narration starts ON with the tour
  const [speaking, setSpeaking] = useState<boolean>(false);
  const applyRef = useRef(onApply);
  applyRef.current = onApply;
  const speakerRef = useRef<Speaker | null>(null);
  if (speakerRef.current === null) speakerRef.current = new Speaker((key) => setSpeaking(key !== null));
  const voiceSupported = isSpeechSupported();

  /** Reads one step aloud (title, equation, explanation); symbols and markdown are cleaned by the shared speech helper. */
  const narrate = useCallback((i: number) => {
    const st = STEPS[i];
    const text = cleanForSpeech(`Step ${i + 1}. ${st.title}. ${st.equation ?? ''}. ${st.body} ${st.prompt ?? ''}`);
    speakerRef.current?.speakAll(i, text);
  }, []);

  // Apply a step only when the step changes (not when the parent re-renders), so presenter tweaks are not undone
  useEffect(() => {
    applyRef.current(STEPS[index].setup);
  }, [index]);

  // Voiceover: speak whenever the step changes (Next / Previous / start) or the toggle is switched on; silence it when switched off
  useEffect(() => {
    if (voiceOn && voiceSupported) narrate(index);
    else speakerRef.current?.cancel();
  }, [index, voiceOn, voiceSupported, narrate]);

  // Stop speaking the moment the tour closes (Exit, Esc, Finish or the header button)
  useEffect(() => {
    const speaker = speakerRef.current;
    return () => speaker?.cancel();
  }, []);

  const exitTour = useCallback(() => {
    speakerRef.current?.cancel();
    onExit();
  }, [onExit]);

  const last = index === STEPS.length - 1;
  const next = useCallback(() => {
    speakerRef.current?.cancel();
    if (last) onExit();
    else setIndex((i) => i + 1);
  }, [last, onExit]);
  const prev = useCallback(() => {
    speakerRef.current?.cancel();
    setIndex((i) => Math.max(0, i - 1));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target as HTMLElement | null) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') exitTour();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, exitTour]);

  const step = STEPS[index];
  const btn =
    'inline-flex items-center justify-center gap-1 min-h-[40px] px-3 rounded-lg border border-line-strong text-xs font-semibold transition';

  return (
    <section
      role="dialog"
      aria-label="Guided defense tour"
      className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(34rem,calc(100%-1.5rem))] rounded-2xl border border-line-strong bg-panel/95 text-fg shadow-2xl backdrop-blur p-3 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-accent">
          <Compass className="w-4 h-4" aria-hidden="true" />
          Step {index + 1} of {STEPS.length}
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1" aria-hidden="true">
            {STEPS.map((_, i) => (
              <span key={i} className={`h-1.5 rounded-full transition-all ${i === index ? 'w-5 bg-accent' : 'w-1.5 bg-line-strong'}`} />
            ))}
          </div>
          {voiceSupported && (
            <>
              <button
                type="button"
                onClick={() => setVoiceOn((v) => !v)}
                aria-pressed={voiceOn}
                title={voiceOn ? 'Voice Narration is ON (click to mute)' : 'Voice Narration is OFF (click to turn on)'}
                className={`inline-flex items-center gap-1 min-h-[32px] px-2 rounded-lg border text-[11px] font-semibold transition ${
                  voiceOn ? 'border-accent bg-raised text-accent' : 'border-line-strong text-fg-muted hover:text-fg'
                }`}
              >
                {voiceOn ? <Volume2 className="w-4 h-4" aria-hidden="true" /> : <VolumeX className="w-4 h-4" aria-hidden="true" />}
                Voice Narration
              </button>
              <button
                type="button"
                onClick={() => narrate(index)}
                aria-label="Replay narration"
                title="Replay this step's narration"
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border border-line-strong transition hover:text-fg ${
                  speaking ? 'text-accent' : 'text-fg-muted'
                }`}
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
      <h2 className="mt-1.5 text-sm sm:text-base font-extrabold">{step.title}</h2>
      {step.equation && (
        <p className="mt-1 inline-block rounded-md bg-raised px-2 py-1 font-mono text-sm text-accent">{step.equation}</p>
      )}
      <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-fg-soft">{step.body}</p>
      {step.prompt && <p className="mt-1 text-xs font-semibold text-fg">{step.prompt}</p>}
      {last && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={onOpenHandControl} className={`${btn} bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover`}>
            <Hand className="w-4 h-4 text-accent" aria-hidden="true" />
            Try Hand Control
          </button>
          <button type="button" onClick={onOpenTutor} className={`${btn} bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover`}>
            <Bot className="w-4 h-4 text-accent" aria-hidden="true" />
            Open AI Tutor
          </button>
        </div>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        <button type="button" onClick={exitTour} className={`${btn} text-fg-muted hover:text-fg`}>
          <X className="w-4 h-4" aria-hidden="true" />
          Exit
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={prev}
            disabled={index === 0}
            className={`${btn} bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover disabled:opacity-40 disabled:pointer-events-none`}
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            Previous
          </button>
          <button type="button" onClick={next} className={`${btn} border-accent bg-accent text-app hover:opacity-90`}>
            {last ? 'Finish' : 'Next'}
            {!last && <ChevronRight className="w-4 h-4" aria-hidden="true" />}
          </button>
        </div>
      </div>
    </section>
  );
};
