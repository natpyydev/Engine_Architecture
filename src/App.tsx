import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EngineCanvas } from './three/EngineCanvas';
import { ControlPanel, ANIMATION_SPEEDS } from './components/ControlPanel';
import { ResultsPanel } from './components/ResultsPanel';
import { PVDiagram } from './components/PVDiagram';
import { computeAllCylindersTelemetry } from './engine/firingOrder';
import {
  EngineParams,
  DEFAULT_ENGINE_PARAMS,
  sanitizeEngineParams,
  getTotalDisplacementL,
} from './engine/engineParams';
import { ViewMode } from './engine/types';
import { ThemeToggle } from './components/ThemeToggle';
import { useTheme } from './theme';
import { PhysicsAssistant } from './components/PhysicsAssistant';
import { Pause, Play, SlidersHorizontal, BarChart3, Bot } from 'lucide-react';

const DEFAULT_RPM = 3000;

type MobileTab = 'controls' | 'results';

/** Start paused for people who asked their OS to reduce motion. */
const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const App: React.FC = () => {
  // The four things the user can change (Controls 1-3 live in `params`)
  const [params, setParams] = useState<EngineParams>(DEFAULT_ENGINE_PARAMS);
  const [rpm, setRpm] = useState<number>(DEFAULT_RPM);

  // Animation and view
  const [playing, setPlaying] = useState<boolean>(() => !prefersReducedMotion());
  const [animationFactor, setAnimationFactor] = useState<number>(ANIMATION_SPEEDS[1].factor);
  const [viewMode, setViewMode] = useState<ViewMode>('cutaway');
  const [explodeAmount, setExplodeAmount] = useState<number>(0.7);
  const [tab, setTab] = useState<MobileTab>('controls'); // phones/tablets show one panel at a time
  const { theme } = useTheme();
  const [crankAngle, setCrankAngle] = useState<number>(0); // 0..720 degrees = one four-stroke cycle
  const [assistantOpen, setAssistantOpen] = useState<boolean>(false);
  const closeAssistant = useCallback(() => setAssistantOpen(false), []);

  const handleChangeParams = useCallback((patch: Partial<EngineParams>) => {
    setParams((prev) => sanitizeEngineParams({ ...prev, ...patch }));
  }, []);

  const handleResetAll = useCallback(() => {
    setParams(DEFAULT_ENGINE_PARAMS);
    setRpm(DEFAULT_RPM);
  }, []);

  // Animation loop: the crank turns at (rpm x 6 degrees per second) x the slow-motion factor
  const loopState = useRef({ playing, rpm, animationFactor });
  loopState.current = { playing, rpm, animationFactor };
  useEffect(() => {
    let last = performance.now();
    let angle = 0;
    let frameId = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = loopState.current;
      if (s.playing) {
        angle = (angle + s.rpm * 6 * s.animationFactor * dt) % 720;
        setCrankAngle(angle);
      }
      frameId = requestAnimationFrame(tick);
    };
    // Stop ticking (and re-rendering React) while the page / Android app is in the background
    const handleVisibility = () => {
      cancelAnimationFrame(frameId);
      if (!document.hidden) {
        last = performance.now();
        frameId = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    if (!document.hidden) frameId = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      cancelAnimationFrame(frameId);
    };
  }, []);

  const telemetry = useMemo(() => computeAllCylindersTelemetry(crankAngle, params), [crankAngle, params]);
  const cylinder1 = telemetry.find((c) => c.id === 1);

  const togglePlaying = useCallback(() => setPlaying((v) => !v), []);

  const tabBtn = (id: MobileTab, label: string, icon: React.ReactNode) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      aria-pressed={tab === id}
      className={`flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] text-sm font-semibold transition border-b-2 ${
        tab === id
          ? 'text-accent border-accent bg-raised'
          : 'text-fg-muted border-transparent hover:text-fg hover:bg-raised'
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="flex flex-col h-dvh w-full bg-app text-fg font-sans">
      <header className="shrink-0 min-h-12 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] flex items-center justify-between gap-3 border-b border-line bg-panel">
        <div className="min-w-0 flex items-baseline gap-3 py-2">
          <h1 className="text-sm sm:text-base font-extrabold tracking-widest uppercase text-fg truncate">Physics Engine Lab</h1>
          <span className="hidden sm:inline text-xs text-fg-muted whitespace-nowrap">
            Four-stroke V8 · {getTotalDisplacementL(params).toFixed(2)} L · Otto cycle
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden xl:inline text-[11px] text-fg-faint">Physics 2 Performance Task · Group 6</span>
          <button
            type="button"
            onClick={() => setAssistantOpen((v) => !v)}
            aria-expanded={assistantOpen}
            aria-controls="physics-assistant"
            title="Physics and thermodynamics tutor (works offline)"
            className="inline-flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 rounded-lg border border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover transition"
          >
            <Bot className="w-[18px] h-[18px] text-accent" aria-hidden="true" />
            <span className="hidden sm:inline text-xs font-semibold">AI Tutor</span>
          </button>
          <ThemeToggle />
        </div>
      </header>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row max-lg:landscape:flex-row">
        {/* 3D engine: top of the screen on phones, centre column on desktop */}
        <main
          aria-label="3D engine view"
          className="relative shrink-0 min-w-0 h-[40dvh] min-h-[220px] lg:h-auto lg:flex-1 lg:order-2 max-lg:landscape:h-auto max-lg:landscape:flex-1 bg-app"
        >
          <EngineCanvas
            telemetryList={telemetry}
            crankAngle={crankAngle}
            viewMode={viewMode}
            explodedProgress={viewMode === 'exploded' ? explodeAmount : 0}
            engineParams={params}
            theme={theme}
          />
          <button
            type="button"
            onClick={togglePlaying}
            aria-label={playing ? 'Pause animation' : 'Play animation'}
            title={playing ? 'Pause animation' : 'Play animation'}
            className="absolute top-3 right-3 z-10 inline-flex items-center justify-center w-11 h-11 rounded-full border border-line-strong bg-panel/90 text-fg hover:bg-raised-hover shadow-lg backdrop-blur transition"
          >
            {playing ? <Pause className="w-5 h-5" aria-hidden="true" /> : <Play className="w-5 h-5" aria-hidden="true" />}
          </button>
        </main>

        {/* Panels: stacked under the 3D view on phones (switch with the tabs), side columns on desktop */}
        <div className="flex-1 min-h-0 min-w-0 flex flex-col lg:contents max-lg:landscape:flex-none max-lg:landscape:w-[min(24rem,48vw)] max-lg:landscape:border-l max-lg:landscape:border-line">
          <div className="lg:hidden shrink-0 flex border-y border-line bg-panel max-lg:landscape:border-t-0">
            {tabBtn('controls', 'Controls', <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />)}
            {tabBtn('results', 'Results', <BarChart3 className="w-4 h-4" aria-hidden="true" />)}
          </div>

          <ControlPanel
            className={tab === 'controls' ? '' : 'hidden lg:block'}
            params={params}
            onChangeParams={handleChangeParams}
            rpm={rpm}
            onChangeRpm={setRpm}
            playing={playing}
            onTogglePlaying={togglePlaying}
            animationFactor={animationFactor}
            onChangeAnimationFactor={setAnimationFactor}
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            explodeAmount={explodeAmount}
            onChangeExplodeAmount={setExplodeAmount}
            onResetAll={handleResetAll}
          />

          <aside
            aria-label="Results"
            className={`${tab === 'results' ? '' : 'hidden lg:block'} flex-1 min-h-0 overflow-y-auto bg-panel pb-[env(safe-area-inset-bottom)] lg:flex-none lg:h-full lg:w-72 xl:w-80 lg:shrink-0 lg:order-3 lg:border-l lg:border-line`}
          >
            <ResultsPanel params={params} rpm={rpm} />
            <PVDiagram params={params} cylinder={cylinder1} />
          </aside>
        </div>
      </div>

      <PhysicsAssistant open={assistantOpen} onClose={closeAssistant} params={params} rpm={rpm} />
    </div>
  );
};

export default App;
