import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EngineCanvas, EngineCanvasHandle } from './three/EngineCanvas';
import { ControlPanel, ANIMATION_SPEEDS, RPM_RANGE } from './components/ControlPanel';
import { HandControlOverlay, HandViewMode } from './components/HandControlOverlay';
import type { GestureActions } from './vision/handTracker';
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
import { AudioControls } from './components/AudioControls';
import { soundEngine } from './audio/soundEngine';
import {
  Gear,
  GEAR_ORDER,
  INITIAL_DRIVETRAIN,
  DrivetrainState,
  IDLE_RPM,
  REDLINE_RPM,
  SHIFT_TIME_S,
  canShiftTo,
  estimateTorqueNm,
  kmh,
  lockedRpm,
  stepDrivetrain,
} from './engine/drivetrain';
import { Pause, Play, SlidersHorizontal, BarChart3, Bot, Hand } from 'lucide-react';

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

  // Optional webcam hand-gesture mode (off by default)
  const [handControl, setHandControl] = useState<boolean>(false);
  const [handMode, setHandMode] = useState<HandViewMode>('ar');
  const engineRef = useRef<EngineCanvasHandle>(null);
  const closeHandControl = useCallback(() => setHandControl(false), []);

  const handleChangeParams = useCallback((patch: Partial<EngineParams>) => {
    setParams((prev) => sanitizeEngineParams({ ...prev, ...patch }));
  }, []);

  // ---- Drivetrain: 6-speed gearbox that couples road speed to engine rpm --------------------------------------
  // The state lives in refs (stepped every animation frame); React only gets a throttled copy for the readouts.
  const [gear, setGear] = useState<Gear>('N');
  const gearRef = useRef<Gear>('N');
  const driveRef = useRef<DrivetrainState>({ ...INITIAL_DRIVETRAIN, rpm: DEFAULT_RPM });
  const [driveView, setDriveView] = useState({ rpm: DEFAULT_RPM, speedKmh: 0, shifting: false });
  const [gearNotice, setGearNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const engineRpm = driveView.rpm; // actual engine speed (what the physics, the animation and the tutor use)

  const publishDrive = useCallback(() => {
    const d = driveRef.current;
    const next = { rpm: Math.round(d.rpm / 10) * 10, speedKmh: Math.round(kmh(d.speedMps)), shifting: d.shiftT > 0 };
    setDriveView((prev) => (prev.rpm === next.rpm && prev.speedKmh === next.speedKmh && prev.shifting === next.shifting ? prev : next));
  }, []);

  const showGearNotice = useCallback((msg: string) => {
    setGearNotice(msg);
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setGearNotice(null), 2200);
  }, []);

  const loopState = useRef({ playing, rpm, animationFactor, heatPct: params.heatInputPct, torqueNm: 0 });
  loopState.current = {
    playing,
    rpm,
    animationFactor,
    heatPct: params.heatInputPct,
    torqueNm: estimateTorqueNm(getTotalDisplacementL(params), params.heatInputPct),
  };

  const requestGear = useCallback(
    (target: Gear) => {
      const current = gearRef.current;
      if (target === current) return;
      const d = driveRef.current;
      if (!canShiftTo(d.speedMps, target)) {
        showGearNotice(`Shift to ${target} blocked: the engine would exceed ${REDLINE_RPM} rpm. Slow down first.`);
        return;
      }
      const direction = GEAR_ORDER.indexOf(target) > GEAR_ORDER.indexOf(current) ? 'up' : 'down';
      gearRef.current = target;
      setGear(target);
      if (loopState.current.playing) {
        d.shiftT = target === 'N' ? 0 : SHIFT_TIME_S; // clutch-open time, the rpm glides into the new ratio
        soundEngine.playShift(direction);
      } else {
        // Paused: no motion, so just jump to the rpm the new gear gives at this road speed
        d.rpm = target === 'N' ? Math.max(IDLE_RPM, loopState.current.rpm) : Math.max(IDLE_RPM, Math.min(REDLINE_RPM, lockedRpm(d.speedMps, target)));
        d.shiftT = 0;
      }
      publishDrive();
    },
    [publishDrive, showGearNotice]
  );

  const shiftUp = useCallback(() => {
    const i = GEAR_ORDER.indexOf(gearRef.current);
    if (i < GEAR_ORDER.length - 1) requestGear(GEAR_ORDER[i + 1]);
  }, [requestGear]);

  const shiftDown = useCallback(() => {
    const i = GEAR_ORDER.indexOf(gearRef.current);
    if (i > 0) requestGear(GEAR_ORDER[i - 1]);
  }, [requestGear]);

  const handleResetAll = useCallback(() => {
    setParams(DEFAULT_ENGINE_PARAMS);
    setRpm(DEFAULT_RPM);
    requestGear('N');
  }, [requestGear]);

  // Keyboard: E = shift up, Q = shift down (ignored while typing in a field)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const k = e.key.toLowerCase();
      if (k === 'e') shiftUp();
      else if (k === 'q') shiftDown();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shiftUp, shiftDown]);

  // Click / slider sounds, audio unlock on first gesture, background suspend
  useEffect(() => soundEngine.install(), []);
  useEffect(
    () => () => {
      if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    },
    []
  );

  // Animation loop: the crank turns at (engine rpm x 6 degrees per second) x the slow-motion factor
  useEffect(() => {
    let last = performance.now();
    let angle = 0;
    let frameId = 0;
    let lastPublish = 0;
    let lastAudio = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = loopState.current;
      const d = driveRef.current;
      if (s.playing) {
        stepDrivetrain(d, dt, gearRef.current, s.rpm, s.torqueNm);
        angle = (angle + d.rpm * 6 * s.animationFactor * dt) % 720;
        setCrankAngle(angle);
      }
      if (now - lastPublish > 80) {
        lastPublish = now;
        publishDrive();
      }
      if (now - lastAudio > 33) {
        lastAudio = now;
        soundEngine.updateEngine({ rpm: d.rpm, heatPct: s.heatPct, load: d.load, running: s.playing });
      }
      frameId = requestAnimationFrame(tick);
    };
    // Stop ticking (and re-rendering React) while the page / Android app is in the background
    const handleVisibility = () => {
      cancelAnimationFrame(frameId);
      if (document.hidden) {
        const s = loopState.current;
        soundEngine.updateEngine({ rpm: driveRef.current.rpm, heatPct: s.heatPct, load: 0, running: false });
      } else {
        last = performance.now();
        frameId = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    if (!document.hidden) frameId = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      cancelAnimationFrame(frameId);
      soundEngine.updateEngine({ rpm: driveRef.current.rpm, heatPct: loopState.current.heatPct, load: 0, running: false });
    };
  }, [publishDrive]);

  const telemetry = useMemo(() => computeAllCylindersTelemetry(crankAngle, params), [crankAngle, params]);
  const cylinder1 = telemetry.find((c) => c.id === 1);

  const togglePlaying = useCallback(() => setPlaying((v) => !v), []);

  const gestureActions = useMemo<GestureActions>(
    () => ({
      orbit: (dx, dy) => engineRef.current?.orbit(dx, dy),
      setExplode: (amount) => {
        setExplodeAmount(Math.min(1, Math.max(0, amount)));
        if (amount > 0.02) setViewMode('exploded');
      },
      setRpm: (value) => setRpm(Math.round(Math.min(RPM_RANGE.max, Math.max(RPM_RANGE.min, value)))),
      shiftUp,
      togglePlay: togglePlaying,
    }),
    [shiftUp, togglePlaying]
  );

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
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <span className="hidden 2xl:inline text-[11px] text-fg-faint">Physics 2 Performance Task · Group 6</span>
          <AudioControls />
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
          <button
            type="button"
            onClick={() => setHandControl((v) => !v)}
            aria-pressed={handControl}
            title="Hand Control: steer the engine with webcam hand gestures (optional)"
            className={`inline-flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 rounded-lg border transition ${
              handControl
                ? 'border-accent bg-raised text-accent'
                : 'border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover'
            }`}
          >
            <Hand className="w-[18px] h-[18px] text-accent" aria-hidden="true" />
            <span className="hidden sm:inline text-xs font-semibold">Hand Control</span>
          </button>
          <ThemeToggle />
        </div>
      </header>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row max-lg:landscape:flex-row">
        {/* 3D engine: top of the screen on phones, centre column on desktop */}
        <main
          aria-label="3D engine view"
          className="relative isolate shrink-0 min-w-0 h-[40dvh] min-h-[220px] lg:h-auto lg:flex-1 lg:order-2 max-lg:landscape:h-auto max-lg:landscape:flex-1 bg-app"
        >
          {handControl && (
            <HandControlOverlay mode={handMode} onModeChange={setHandMode} onClose={closeHandControl} actions={gestureActions} />
          )}
          <EngineCanvas
            ref={engineRef}
            transparent={handControl && handMode === 'ar'}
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
            gearbox={{
              gear,
              engineRpm,
              speedKmh: driveView.speedKmh,
              shifting: driveView.shifting,
              notice: gearNotice,
              onShiftTo: requestGear,
              onShiftUp: shiftUp,
              onShiftDown: shiftDown,
            }}
          />

          <aside
            aria-label="Results"
            className={`${tab === 'results' ? '' : 'hidden lg:block'} flex-1 min-h-0 overflow-y-auto bg-panel pb-[env(safe-area-inset-bottom)] lg:flex-none lg:h-full lg:w-72 xl:w-80 lg:shrink-0 lg:order-3 lg:border-l lg:border-line`}
          >
            <ResultsPanel params={params} rpm={engineRpm} />
            <PVDiagram params={params} cylinder={cylinder1} />
          </aside>
        </div>
      </div>

      <PhysicsAssistant open={assistantOpen} onClose={closeAssistant} params={params} rpm={engineRpm} />
    </div>
  );
};

export default App;
