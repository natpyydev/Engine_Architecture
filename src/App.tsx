import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EngineCanvas, EngineCanvasHandle } from './three/EngineCanvas';
import { ControlPanel, ANIMATION_SPEEDS, RPM_RANGE } from './components/ControlPanel';
import { HandControlOverlay, HandViewMode } from './components/HandControlOverlay';
import type { GestureActions } from './vision/handTracker';
import { ResultsPanel, TelemetryPill } from './components/ResultsPanel';
import { GearboxSection } from './components/GearboxSection';
import { useMediaQuery } from './useMediaQuery';
import { PVDiagram } from './components/PVDiagram';
import { computeAllCylindersTelemetry } from './engine/firingOrder';
import {
  EngineParams,
  DEFAULT_ENGINE_PARAMS,
  sanitizeEngineParams,
  getTotalDisplacementL,
} from './engine/engineParams';
import { ViewMode } from './engine/types';
import { EXPERIMENT_PRESETS, ExperimentPreset, presetEngineParams } from './engine/experimentPresets';
import { ThemeToggle } from './components/ThemeToggle';
import { Theme, ultraStageFor, useTheme } from './theme';
import { getCycleSummary, getWallThermalState } from './engine/thermodynamics';
import { PhysicsAssistant } from './components/PhysicsAssistant';
import { AudioControls } from './components/AudioControls';
import { JarvisMicButton, JarvisPill, useJarvisVoice } from './components/JarvisVoiceControl';
import { EXPLODE_COMMAND_AMOUNT, JarvisCommand, LAUNCH_SHIFT_RPM, RPM_MAX, buildStatusReport, jarvisText, sayJarvis } from './voice/jarvisCommands';
import { IntroOverlay, readIntroHidden } from './components/IntroOverlay';
import { GuidedTour, TourSetup } from './components/GuidedTour';
import { GravityOrbitsSandbox } from './components/GravityOrbitsSandbox';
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
import { Pause, Play, SlidersHorizontal, BarChart3, Bot, Hand, Cog, ChevronUp, ChevronDown, Eye, EyeOff, Maximize2, Minimize2, HelpCircle, Compass } from 'lucide-react';

const DEFAULT_RPM = 3000;
/** Safety stop for a launch pull that cannot reach the redline window (e.g. very low heat input). */
const LAUNCH_TIMEOUT_MS = 90000;

/** Circular school / group badges shown beside the title (files live in /public; a missing file hides itself). */
const HEADER_BADGES: { file: string; title: string }[] = [
  { file: 'mnhs-logo.png', title: 'Muntinlupa National High School' },
  { file: 'stem-logo.png', title: 'MNHS Main - STEM Strand' },
  { file: 'group6-logo.png', title: 'Group 6 · Physics 2 Performance Task' },
];

/** Presentation slow-motion: scales the crank animation (and the engine pitch) so each stroke can be inspected. */
const TIME_SCALES: { value: number; label: string }[] = [
  { value: 0.25, label: '0.25x' },
  { value: 0.5, label: '0.5x' },
  { value: 1, label: '1x' },
];

type MobileTab = 'controls' | 'gearbox' | 'results';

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
  const [timeScale, setTimeScale] = useState<number>(1);
  const [viewMode, setViewMode] = useState<ViewMode>('cutaway');
  const [explodeAmount, setExplodeAmount] = useState<number>(0.7);
  const [tab, setTab] = useState<MobileTab>('controls'); // phones: one panel at a time in the bottom sheet
  const [sheetOpen, setSheetOpen] = useState<boolean>(false); // collapsed by default: the engine gets the screen
  const [sheetTall, setSheetTall] = useState<boolean>(false);
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [zen, setZen] = useState<boolean>(false); // desktop Presentation / Zen HUD mode
  const { theme, setTheme, visualTheme, setUltraStage } = useTheme();
  // Ultra: live thermal stress ratio = wall temperature / material service limit (updates with heat input, material, displacement)
  const thermalRatio = useMemo(() => {
    const w = getWallThermalState(params);
    return w.wallTempK / w.maxServiceTempK;
  }, [params]);
  useEffect(() => {
    setUltraStage(ultraStageFor(thermalRatio)); // < 0.75 moss green, 0.75..1 amber, >= 1 red-room crimson (cools back automatically)
  }, [thermalRatio, setUltraStage]);
  useEffect(() => {
    soundEngine.setAmbience(visualTheme); // Red Room / Ultra overheat -> dark synth BGM, Moss / Ultra -> organic pad, Christmas -> MP3 bells, Night/Dark -> Deep Space pad
  }, [visualTheme]);
  const [introOpen, setIntroOpen] = useState<boolean>(() => !readIntroHidden()); // launch card on first open, unless the presenter turned it off
  const closeIntro = useCallback(() => setIntroOpen(false), []);
  const [eggOpen, setEggOpen] = useState<boolean>(false); // Deep Space Earth / Moon Easter egg: Gravity & Orbits sandbox
  const openEgg = useCallback(() => setEggOpen(true), []);
  const closeEgg = useCallback(() => setEggOpen(false), []);
  const [tourOpen, setTourOpen] = useState<boolean>(false); // Guided Defense Tour
  const themeBeforeTour = useRef<Theme>('dark');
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

  const loopState = useRef({ playing, rpm, animationFactor, timeScale, heatPct: params.heatInputPct, torqueNm: 0 });
  loopState.current = {
    playing,
    rpm,
    animationFactor,
    timeScale,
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

  // ---- Launch control: automatic 1st -> 6th redline pull ------------------------------------------------------
  // `expected` is the gear the sequence last selected; any other gear (manual shift, reset) cancels the pull.
  const launchRef = useRef<{ expected: Gear; startedAt: number } | null>(null);

  const endLaunch = useCallback(
    (msg: string): boolean => {
      if (!launchRef.current) return false;
      launchRef.current = null;
      showGearNotice(msg);
      sayJarvis(msg);
      return true;
    },
    [showGearNotice]
  );

  /** Runs every animation frame: shifts up at the redline window, finishes in 6th, cancels on manual gear change, pause or timeout. */
  const launchStepRef = useRef<(now: number) => void>(() => undefined);
  launchStepRef.current = (now: number) => {
    const l = launchRef.current;
    if (!l) return;
    const age = now - l.startedAt;
    if (gearRef.current !== l.expected || age > LAUNCH_TIMEOUT_MS || (age > 500 && !loopState.current.playing)) {
      endLaunch(jarvisText('launchAbort'));
      return;
    }
    const d = driveRef.current;
    if (d.rpm < LAUNCH_SHIFT_RPM || d.shiftT > 0) return;
    const i = GEAR_ORDER.indexOf(gearRef.current);
    if (i < 1 || i >= GEAR_ORDER.length - 1) return;
    requestGear(GEAR_ORDER[i + 1]);
    l.expected = gearRef.current;
    if (gearRef.current === 6) endLaunch(jarvisText('launchDone'));
  };

  const startLaunch = useCallback(() => {
    const d = driveRef.current;
    d.speedMps = 0; // launch from a standstill so first gear is always allowed
    loopState.current.playing = true; // the next render confirms it; makes the shift below play the clutch / gear audio
    setPlaying(true);
    setRpm(RPM_MAX); // rev demand: the engine pulls towards 7000 rpm
    requestGear(1);
    launchRef.current = { expected: gearRef.current, startedAt: performance.now() };
  }, [requestGear]);

  const handleResetAll = useCallback(() => {
    setParams(DEFAULT_ENGINE_PARAMS);
    setRpm(DEFAULT_RPM);
    requestGear('N');
  }, [requestGear]);

  // One-click "Physics Experiment" presets: engine speed + the thermal / geometry / material parameters together
  const applyPreset = useCallback((preset: ExperimentPreset) => {
    setRpm(preset.rpm);
    setParams(sanitizeEngineParams(presetEngineParams(preset)));
  }, []);

  // Guided Defense Tour: one step = camera angle + view + theme + RPM + physics preset
  const applyTourSetup = useCallback(
    (s: TourSetup) => {
      const preset = s.presetId ? EXPERIMENT_PRESETS.find((p) => p.id === s.presetId) : undefined;
      if (preset) applyPreset(preset);
      else setParams(DEFAULT_ENGINE_PARAMS);
      setRpm(s.rpm);
      setPlaying(true);
      setViewMode(s.view);
      setTheme(s.theme);
      engineRef.current?.setCameraPreset(s.camera);
      setZen(false);
      if (s.showResults && isMobile) {
        setTab('results');
        setSheetOpen(true);
      }
    },
    [applyPreset, setTheme, isMobile]
  );
  const startTour = useCallback(() => {
    themeBeforeTour.current = theme;
    setIntroOpen(false);
    setAssistantOpen(false);
    setHandControl(false);
    setTourOpen(true);
  }, [theme]);
  const exitTour = useCallback(() => {
    setTourOpen(false);
    setTheme(themeBeforeTour.current);
  }, [setTheme]);
  const tourOpenTutor = useCallback(() => setAssistantOpen(true), []);
  const tourOpenHand = useCallback(() => setHandControl(true), []);

  // J.A.R.V.I.S. voice commands: runs a parsed command and may return a different spoken reply
  const runVoiceCommand = useCallback(
    (cmd: JarvisCommand): string | void => {
      const a = cmd.action;
      switch (a.kind) {
        case 'ar':
          setHandControl(a.on);
          if (a.on) setHandMode('ar');
          break;
        case 'view':
          setViewMode(a.view);
          setExplodeAmount(a.view === 'exploded' ? EXPLODE_COMMAND_AMOUNT : a.view === 'normal' ? 0 : explodeAmount);
          break;
        case 'shift':
          if (a.dir > 0) shiftUp();
          else shiftDown();
          break;
        case 'rpm':
          setRpm(a.value);
          break;
        case 'gear':
          requestGear(a.gear);
          if (gearRef.current !== a.gear) return jarvisText('gearBlocked');
          break;
        case 'heat':
          handleChangeParams({ heatInputPct: a.value });
          break;
        case 'material':
          handleChangeParams({ material: a.id });
          break;
        case 'launch':
          if (a.on) {
            startLaunch();
            break;
          }
          if (!launchRef.current) return jarvisText('launchNone');
          launchRef.current = null; // the spoken reply (abort confirmation) comes from the command itself
          showGearNotice(jarvisText('launchAbort'));
          break;
        case 'status': {
          const cycle = getCycleSummary(params);
          return buildStatusReport({
            rpm: engineRpm,
            gear,
            wallTempK: cycle.wall.wallTempK,
            efficiencyPct: cycle.etaIndicated * 100,
            overLimit: cycle.wall.status === 'overheat',
          });
        }
        case 'theme':
          setTheme(a.theme);
          break;
        case 'preset': {
          const p = EXPERIMENT_PRESETS.find((x) => x.id === a.id);
          if (p) applyPreset(p);
          break;
        }
        case 'play':
          setPlaying(a.on);
          break;
        case 'timeScale':
          setTimeScale(a.value);
          break;
        case 'ui':
          if (isMobile) return 'Presentation mode is for larger screens.';
          setZen(a.hidden);
          break;
        case 'tour':
          startTour();
          break;
      }
    },
    [applyPreset, showGearNotice, engineRpm, explodeAmount, gear, handleChangeParams, isMobile, params, requestGear, setTheme, shiftDown, shiftUp, startLaunch, startTour]
  );
  const voice = useJarvisVoice(runVoiceCommand, { arOn: handControl, rpm, view: viewMode });

  // Keyboard: E = shift up, Q = shift down (ignored while typing in a field)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (introOpen || eggOpen || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const k = e.key.toLowerCase();
      if (e.key === ' ') {
        if (el && el.tagName === 'BUTTON') return; // Space already activates a focused button
        e.preventDefault();
        setPlaying((v) => !v);
      } else if (k === 'e') shiftUp();
      else if (k === 'q') shiftDown();
      else if (k === 'h' && window.matchMedia('(min-width: 768px)').matches) setZen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shiftUp, shiftDown, introOpen, eggOpen]);

  // Click / slider sounds, audio unlock on first gesture, background suspend
  useEffect(() => soundEngine.install(), []);
  useEffect(
    () => () => {
      if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    },
    []
  );

  // Animation loop: the crank turns at (engine rpm x 6 degrees per second) x the slow-motion factor x the time scale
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
        angle = (angle + d.rpm * 6 * s.animationFactor * s.timeScale * dt) % 720;
        setCrankAngle(angle);
      }
      launchStepRef.current(now);
      if (now - lastPublish > 80) {
        lastPublish = now;
        publishDrive();
      }
      if (now - lastAudio > 33) {
        lastAudio = now;
        soundEngine.updateEngine({ rpm: d.rpm, heatPct: s.heatPct, load: d.load, running: s.playing, timeScale: s.timeScale });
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

  const gearboxProps = {
    gear,
    engineRpm,
    speedKmh: driveView.speedKmh,
    shifting: driveView.shifting,
    notice: gearNotice,
    onShiftTo: requestGear,
    onShiftUp: shiftUp,
    onShiftDown: shiftDown,
  };

  const controlPanel = (embedded: boolean) => (
    <ControlPanel
      embedded={embedded}
      hideGearbox={embedded}
      params={params}
      onChangeParams={handleChangeParams}
      rpm={rpm}
      onChangeRpm={setRpm}
      onApplyPreset={applyPreset}
      playing={playing}
      onTogglePlaying={togglePlaying}
      animationFactor={animationFactor}
      onChangeAnimationFactor={setAnimationFactor}
      viewMode={viewMode}
      onChangeViewMode={setViewMode}
      explodeAmount={explodeAmount}
      onChangeExplodeAmount={setExplodeAmount}
      onResetAll={handleResetAll}
      gearbox={gearboxProps}
    />
  );

  const resultsContent = (
    <>
      <ResultsPanel params={params} rpm={engineRpm} gear={gear} />
      <PVDiagram params={params} cylinder={cylinder1} />
    </>
  );

  const sheetTab = (id: MobileTab, label: string, icon: React.ReactNode) => {
    const selected = sheetOpen && tab === id;
    return (
      <button
        key={id}
        type="button"
        role="tab"
        id={`sheet-tab-${id}`}
        aria-selected={selected}
        aria-controls="sheet-panel"
        onClick={() => {
          if (selected) setSheetOpen(false);
          else {
            setTab(id);
            setSheetOpen(true);
          }
        }}
        className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[48px] text-sm font-semibold transition border-t-2 ${
          selected ? 'text-accent border-accent bg-raised' : 'text-fg-muted border-transparent hover:text-fg'
        }`}
      >
        {icon}
        {label}
      </button>
    );
  };

  return (
    <div className="flex flex-col h-dvh w-full bg-app text-fg font-sans transition-colors duration-500">
      <header className="tabular-nums transition-colors duration-500 shrink-0 min-h-12 pl-[max(0.75rem,env(safe-area-inset-left))] md:pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] flex items-center justify-between gap-2 md:gap-3 border-b border-line bg-panel">
        <div className="min-w-0 shrink flex items-center gap-2 sm:gap-3 py-1.5">
          <h1 className="text-sm sm:text-base font-extrabold tracking-widest uppercase text-fg truncate">Physics Engine Lab</h1>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {HEADER_BADGES.map((b) => (
              <img
                key={b.file}
                src={`${import.meta.env.BASE_URL}${b.file}`}
                alt={b.title}
                title={b.title}
                draggable={false}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover ring-1 ring-white/20 shadow-sm shrink-0"
              />
            ))}
          </div>
          <span className="hidden sm:inline text-xs text-fg-muted whitespace-nowrap">
            Four-stroke V8 · {getTotalDisplacementL(params).toFixed(2)} L · Otto cycle
          </span>
        </div>
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 py-1 overflow-x-auto no-scrollbar [&>*]:shrink-0">
          <span className="hidden 2xl:inline text-[11px] text-fg-faint">Physics 2 Performance Task · Group 6</span>
          <AudioControls />
          <JarvisMicButton voice={voice} />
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
          <button
            type="button"
            onClick={() => setZen((v) => !v)}
            aria-pressed={zen}
            aria-keyshortcuts="H"
            title={zen ? 'Show the control panels (H)' : 'Hide the panels: Presentation mode (H)'}
            className={`hidden md:inline-flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 rounded-lg border transition ${
              zen
                ? 'border-accent bg-raised text-accent'
                : 'border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover'
            }`}
          >
            {zen ? <Eye className="w-[18px] h-[18px]" aria-hidden="true" /> : <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />}
            <span className="hidden lg:inline text-xs font-semibold">{zen ? 'Show UI' : 'Hide UI'}</span>
          </button>
          <button
            type="button"
            onClick={tourOpen ? exitTour : startTour}
            aria-pressed={tourOpen}
            title="Guided Tour: a 5-step walkthrough for the defense"
            className={`inline-flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 rounded-lg border transition ${
              tourOpen
                ? 'border-accent bg-raised text-accent'
                : 'border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover'
            }`}
          >
            <Compass className="w-[18px] h-[18px] text-accent" aria-hidden="true" />
            <span className="hidden sm:inline text-xs font-semibold">Guided Tour</span>
          </button>
          <button
            type="button"
            onClick={() => setIntroOpen(true)}
            aria-label="About / Intro"
            title="About / Intro: reopen the credits card"
            className="inline-flex items-center justify-center h-10 w-10 rounded-lg border border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover transition"
          >
            <HelpCircle className="w-[18px] h-[18px] text-accent" aria-hidden="true" />
          </button>
          <ThemeToggle />
        </div>
      </header>

      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Desktop / tablet: controls column */}
        {!isMobile && !zen && controlPanel(false)}

        {/* 3D engine: fills everything the panels leave free */}
        <main aria-label="3D engine view" className="relative isolate flex-1 min-h-0 min-w-0 bg-app transition-colors duration-500">
          {handControl && (
            <HandControlOverlay mode={handMode} onModeChange={setHandMode} onClose={closeHandControl} actions={gestureActions} />
          )}
          <JarvisPill voice={voice} isHandControlActive={handControl} />
          <EngineCanvas
            ref={engineRef}
            transparent={handControl && handMode === 'ar'}
            telemetryList={telemetry}
            crankAngle={crankAngle}
            viewMode={viewMode}
            explodedProgress={viewMode === 'exploded' ? explodeAmount : 0}
            engineParams={params}
            theme={visualTheme}
            onEasterEgg={openEgg}
          />
          {theme === 'red' && <div aria-hidden="true" className="red-vignette absolute inset-0 z-[2] pointer-events-none" />}
          {theme === 'moss' && <div aria-hidden="true" className="moss-vignette absolute inset-0 z-[2] pointer-events-none" />}
          {theme === 'ultra' && <div aria-hidden="true" className="ultra-vignette absolute inset-0 z-[2] pointer-events-none" />}
          {theme === 'christmas' && <div aria-hidden="true" className="christmas-vignette absolute inset-0 z-[2] pointer-events-none" />}
          {!zen && <div aria-hidden="true" className="hud-frame absolute inset-1.5 z-[3] pointer-events-none" />}
          <div className="absolute top-3 right-3 z-10 flex flex-col-reverse items-end gap-2 xl:flex-row xl:items-center">
            <div
              role="group"
              aria-label="Simulation speed"
              className="inline-flex items-center p-0.5 rounded-full border border-line-strong bg-panel/90 text-fg shadow-lg backdrop-blur"
            >
              {TIME_SCALES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setTimeScale(t.value)}
                  aria-pressed={timeScale === t.value}
                  title={t.value === 1 ? 'Normal simulation speed' : `Slow motion ${t.label}: inspect intake, compression, spark and exhaust`}
                  className={`min-h-[36px] min-w-[2.6rem] px-2 rounded-full text-xs font-bold font-mono tabular-nums transition ${
                    timeScale === t.value ? 'bg-accent text-app' : 'text-fg-soft hover:text-fg'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={togglePlaying}
              aria-label={playing ? 'Pause animation' : 'Play animation'}
              title={playing ? 'Pause animation' : 'Play animation'}
              className="inline-flex items-center justify-center w-11 h-11 rounded-full border border-line-strong bg-panel/90 text-fg hover:bg-raised-hover shadow-lg backdrop-blur transition"
            >
              {playing ? <Pause className="w-5 h-5" aria-hidden="true" /> : <Play className="w-5 h-5" aria-hidden="true" />}
            </button>
          </div>
          {tourOpen && <GuidedTour onApply={applyTourSetup} onExit={exitTour} onOpenTutor={tourOpenTutor} onOpenHandControl={tourOpenHand} />}
          {!isMobile && zen && (
            <TelemetryPill
              params={params}
              rpm={engineRpm}
              gear={gear === 'N' ? 'N' : String(gear)}
              className="absolute bottom-16 left-1/2 -translate-x-1/2 z-10 max-w-[calc(100%-2rem)]"
            />
          )}
        </main>

        {/* Desktop / tablet: results column */}
        {!isMobile && !zen && (
          <aside aria-label="Results" className="h-full w-60 lg:w-72 xl:w-80 shrink-0 overflow-y-auto bg-panel border-l border-line pb-[env(safe-area-inset-bottom)]">
            {resultsContent}
          </aside>
        )}

        {/* Phones: one collapsible bottom sheet with three tabs */}
        {isMobile && (
          <section
            aria-label="Engine panels"
            className="shrink-0 bg-panel border-t border-line-strong rounded-t-2xl shadow-[0_-6px_20px_rgb(0_0_0/0.35)] pb-[env(safe-area-inset-bottom)] overflow-hidden"
          >
            <div className="flex items-stretch">
              <div role="tablist" aria-label="Panels" className="flex flex-1 min-w-0">
                {sheetTab('controls', 'Controls', <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />)}
                {sheetTab('gearbox', 'Gearbox', <Cog className="w-4 h-4" aria-hidden="true" />)}
                {sheetTab('results', 'Results', <BarChart3 className="w-4 h-4" aria-hidden="true" />)}
              </div>
              {sheetOpen && (
                <button
                  type="button"
                  onClick={() => setSheetTall((v) => !v)}
                  aria-label={sheetTall ? 'Make the panel smaller' : 'Make the panel taller'}
                  className="w-11 inline-flex items-center justify-center text-fg-muted hover:text-fg"
                >
                  {sheetTall ? <Minimize2 className="w-4 h-4" aria-hidden="true" /> : <Maximize2 className="w-4 h-4" aria-hidden="true" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSheetOpen((v) => !v)}
                aria-expanded={sheetOpen}
                aria-label={sheetOpen ? 'Collapse panels' : 'Expand panels'}
                className="w-11 inline-flex items-center justify-center text-fg-muted hover:text-fg"
              >
                {sheetOpen ? <ChevronDown className="w-5 h-5" aria-hidden="true" /> : <ChevronUp className="w-5 h-5" aria-hidden="true" />}
              </button>
            </div>
            {sheetOpen && (
              <div
                id="sheet-panel"
                role="tabpanel"
                aria-labelledby={`sheet-tab-${tab}`}
                className={`${sheetTall ? 'h-[46dvh]' : 'h-[22dvh] min-h-[150px]'} overflow-y-auto overscroll-contain border-t border-line`}
              >
                {tab === 'controls' && controlPanel(true)}
                {tab === 'gearbox' && <GearboxSection {...gearboxProps} />}
                {tab === 'results' && resultsContent}
              </div>
            )}
          </section>
        )}
      </div>

      <PhysicsAssistant open={assistantOpen} onClose={closeAssistant} params={params} rpm={engineRpm} />
      {eggOpen && <GravityOrbitsSandbox onClose={closeEgg} />}
      <IntroOverlay open={introOpen} onClose={closeIntro} badges={HEADER_BADGES} />
    </div>
  );
};

export default App;
