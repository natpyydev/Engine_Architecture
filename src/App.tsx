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

const DEFAULT_RPM = 3000;

export const App: React.FC = () => {
  // The four things the user can change (Controls 1-3 live in `params`)
  const [params, setParams] = useState<EngineParams>(DEFAULT_ENGINE_PARAMS);
  const [rpm, setRpm] = useState<number>(DEFAULT_RPM);

  // Animation and view
  const [playing, setPlaying] = useState<boolean>(true);
  const [animationFactor, setAnimationFactor] = useState<number>(ANIMATION_SPEEDS[1].factor);
  const [viewMode, setViewMode] = useState<ViewMode>('cutaway');
  const [explodeAmount, setExplodeAmount] = useState<number>(0.7);
  const [crankAngle, setCrankAngle] = useState<number>(0); // 0..720 degrees = one four-stroke cycle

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
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, []);

  const telemetry = useMemo(() => computeAllCylindersTelemetry(crankAngle, params), [crankAngle, params]);
  const cylinder1 = telemetry.find((c) => c.id === 1);

  return (
    <div className="flex flex-col h-full w-full bg-[#07090e] text-slate-100 font-sans">
      <header className="shrink-0 h-12 px-4 flex items-center justify-between border-b border-slate-800 bg-slate-950">
        <div className="flex items-baseline gap-3">
          <h1 className="text-base font-extrabold tracking-widest uppercase text-white">Physics Engine Lab</h1>
          <span className="hidden sm:inline text-xs text-slate-400">
            Four-stroke V8 · {getTotalDisplacementL(params).toFixed(2)} L · Otto cycle
          </span>
        </div>
        <span className="hidden md:inline text-[11px] text-slate-500">Physics 2 Performance Task · Group 6</span>
      </header>

      <div className="flex-1 min-h-0 flex">
        <ControlPanel
          params={params}
          onChangeParams={handleChangeParams}
          rpm={rpm}
          onChangeRpm={setRpm}
          playing={playing}
          onTogglePlaying={() => setPlaying((v) => !v)}
          animationFactor={animationFactor}
          onChangeAnimationFactor={setAnimationFactor}
          viewMode={viewMode}
          onChangeViewMode={setViewMode}
          explodeAmount={explodeAmount}
          onChangeExplodeAmount={setExplodeAmount}
          onResetAll={handleResetAll}
        />

        <main className="relative flex-1 min-w-0 h-full">
          <EngineCanvas
            telemetryList={telemetry}
            crankAngle={crankAngle}
            viewMode={viewMode}
            explodedProgress={viewMode === 'exploded' ? explodeAmount : 0}
            engineParams={params}
          />
        </main>

        <aside className="w-80 shrink-0 h-full overflow-y-auto bg-slate-950 border-l border-slate-800">
          <ResultsPanel params={params} rpm={rpm} />
          <PVDiagram params={params} cylinder={cylinder1} />
        </aside>
      </div>
    </div>
  );
};

export default App;
