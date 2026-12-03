import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Bot, Hand, Palette, Rocket } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';

const STORAGE_KEY = 'physics-engine-lab-intro-hidden';

/** True when the presenter asked not to see the intro automatically at start-up. */
export function readIntroHidden(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeIntroHidden(hidden: boolean): void {
  try {
    if (hidden) window.localStorage.setItem(STORAGE_KEY, '1');
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage blocked: the intro simply shows every time */
  }
}

const HIGHLIGHTS: { icon: React.ReactNode; title: string; text: string }[] = [
  { icon: <Activity className="w-5 h-5" aria-hidden="true" />, title: 'Otto Cycle Telemetry', text: 'Live P–V diagram, efficiency, net work, power and wall temperature.' },
  { icon: <Hand className="w-5 h-5" aria-hidden="true" />, title: 'AR Hand Gestures', text: 'Steer rpm, camera, explode view and gears with your webcam.' },
  { icon: <Bot className="w-5 h-5" aria-hidden="true" />, title: 'Offline Physics AI', text: 'A tutor that explains the engine and this app with no internet.' },
  { icon: <Palette className="w-5 h-5" aria-hidden="true" />, title: '6 Themes', text: 'Deep Space, Light, Red Room, Moss Green, thermal-reactive Ultra and festive Christmas.' },
];

interface IntroOverlayProps {
  open: boolean;
  onClose: () => void;
  badges: { file: string; title: string }[];
}

/** Full-screen glassmorphic launch / credits card. Colours come from the theme tokens, so it matches every theme. */
export const IntroOverlay: React.FC<IntroOverlayProps> = ({ open, onClose, badges }) => {
  const [dontShow, setDontShow] = useState<boolean>(readIntroHidden);
  const [leaving, setLeaving] = useState(false);
  const [mounted, setMounted] = useState(open);
  const launchRef = useRef<HTMLButtonElement>(null);

  // Mount on open, fade out on close, unmount after the fade
  useEffect(() => {
    if (open) {
      setMounted(true);
      setLeaving(false);
      setDontShow(readIntroHidden());
      return;
    }
    if (!mounted) return;
    setLeaving(true);
    const t = window.setTimeout(() => setMounted(false), 450);
    return () => window.clearTimeout(t);
  }, [open, mounted]);

  useEffect(() => {
    if (open) launchRef.current?.focus();
  }, [open, mounted]);

  const launch = useCallback(() => {
    soundEngine.unlockAudio(); // inside the click, so engine sound works immediately
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;
  const shown = open && !leaving;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="intro-title"
      className={`fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 transition-opacity duration-500 motion-reduce:transition-none ${
        shown ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
      style={{
        backgroundColor: 'rgb(var(--c-app) / 0.82)',
        backgroundImage:
          'radial-gradient(ellipse 70% 55% at 50% 38%, rgb(var(--c-accent) / 0.22), transparent 70%), radial-gradient(ellipse 100% 80% at 50% 100%, rgb(var(--c-brand) / 0.25), transparent 70%)',
        WebkitBackdropFilter: 'blur(14px)',
        backdropFilter: 'blur(14px)',
      }}
    >
      <div
        className={`w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-3xl border border-line-strong bg-panel/70 text-fg shadow-2xl p-5 sm:p-8 text-center transition-transform duration-500 motion-reduce:transition-none ${
          shown ? 'translate-y-0 scale-100' : 'translate-y-3 scale-95'
        }`}
        style={{
          WebkitBackdropFilter: 'blur(22px) saturate(150%)',
          backdropFilter: 'blur(22px) saturate(150%)',
          boxShadow: '0 24px 80px rgb(0 0 0 / 0.5), 0 0 40px rgb(var(--c-accent) / 0.18), inset 0 1px 0 rgb(255 255 255 / 0.08)',
        }}
      >
        <div className="flex items-center justify-center gap-3 sm:gap-4">
          {badges.map((b) => (
            <img
              key={b.file}
              src={`${import.meta.env.BASE_URL}${b.file}`}
              alt={b.title}
              title={b.title}
              draggable={false}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="w-14 h-14 sm:w-20 sm:h-20 rounded-full object-cover ring-1 ring-white/25 shadow-lg shrink-0"
            />
          ))}
        </div>

        <h1 id="intro-title" className="mt-4 sm:mt-5 text-2xl sm:text-4xl font-extrabold tracking-[0.18em] uppercase text-fg">
          Physics Engine Lab
        </h1>
        <p className="mt-2 text-xs sm:text-sm text-fg-soft leading-snug">
          Interactive 3D Four-Stroke V8 Thermodynamics Simulator · MNHS Main STEM · Group 6
        </p>

        <ul className="mt-5 sm:mt-6 space-y-2.5 text-left">
          {HIGHLIGHTS.map((h) => (
            <li key={h.title} className="flex items-start gap-3 rounded-xl border border-line bg-raised/60 px-3.5 py-2.5">
              <span className="mt-0.5 shrink-0 text-accent">{h.icon}</span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-fg">{h.title}</span>
                <span className="block text-xs text-fg-muted leading-snug">{h.text}</span>
              </span>
            </li>
          ))}
        </ul>

        <button
          ref={launchRef}
          type="button"
          onClick={launch}
          className="mt-6 w-full inline-flex items-center justify-center gap-2 min-h-[52px] rounded-xl bg-accent text-app text-base font-extrabold tracking-wide shadow-lg hover:brightness-110 active:scale-[0.99] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-fg"
        >
          <Rocket className="w-5 h-5" aria-hidden="true" />
          Launch Lab
        </button>

        <label className="mt-4 inline-flex items-center gap-2 text-xs text-fg-muted cursor-pointer select-none">
          <input
            type="checkbox"
            checked={dontShow}
            onChange={(e) => {
              setDontShow(e.target.checked);
              writeIntroHidden(e.target.checked);
            }}
            className="w-4 h-4 accent-[rgb(var(--c-accent))]"
          />
          Don&apos;t show automatically again
        </label>
        <p className="mt-2 text-[11px] text-fg-faint">Physics 2 Performance Task · Muntinlupa National High School</p>
      </div>
    </div>
  );
};
