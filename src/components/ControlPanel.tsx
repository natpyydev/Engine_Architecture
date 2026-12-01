import React from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import {
  EngineParams,
  DEFAULT_ENGINE_PARAMS,
  ENGINE_PARAM_LIMITS,
  CylinderMaterialId,
  getDerivedGeometry,
  getTotalDisplacementL,
  withDisplacement,
} from '../engine/engineParams';
import { CYLINDER_MATERIAL_ORDER, CYLINDER_MATERIALS, getCylinderMaterial } from '../engine/cylinderMaterials';
import { getCycleSummary } from '../engine/thermodynamics';
import { ViewMode } from '../engine/types';

export const RPM_RANGE = { min: 500, max: 7000, step: 100 } as const;
export const ANIMATION_SPEEDS: { label: string; factor: number }[] = [
  { label: 'Very slow', factor: 0.01 },
  { label: 'Slow', factor: 0.03 },
  { label: 'Medium', factor: 0.1 },
];

interface ControlPanelProps {
  params: EngineParams;
  onChangeParams: (patch: Partial<EngineParams>) => void;
  rpm: number;
  onChangeRpm: (rpm: number) => void;
  playing: boolean;
  onTogglePlaying: () => void;
  animationFactor: number;
  onChangeAnimationFactor: (factor: number) => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  explodeAmount: number;
  onChangeExplodeAmount: (amount: number) => void;
  onResetAll: () => void;
}

const Slider: React.FC<{
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  accent: string;
  valueClass?: string;
  minText?: string;
  maxText?: string;
}> = ({ label, valueText, min, max, step, value, onChange, accent, valueClass = 'text-white', minText, maxText }) => (
  <div>
    <div className="flex items-baseline justify-between mb-1.5">
      <span className="text-[12px] text-slate-300">{label}</span>
      <span className={`text-sm font-bold font-mono ${valueClass}`}>{valueText}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className={`w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer ${accent}`}
    />
    {(minText || maxText) && (
      <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-1">
        <span>{minText}</span>
        <span>{maxText}</span>
      </div>
    )}
  </div>
);

const Section: React.FC<{ tag?: string; title: string; subtitle?: string; children: React.ReactNode }> = ({
  tag,
  title,
  subtitle,
  children,
}) => (
  <section className="px-4 py-3.5 border-b border-slate-800">
    <div className="mb-2.5">
      {tag && <div className="text-[10px] font-bold uppercase tracking-widest text-sky-400">{tag}</div>}
      <h2 className="text-[13px] font-bold text-white">{title}</h2>
      {subtitle && <p className="text-[11px] text-slate-400 leading-snug mt-0.5">{subtitle}</p>}
    </div>
    <div className="space-y-3">{children}</div>
  </section>
);

const Segmented: React.FC<{
  options: { label: string; active: boolean; onClick: () => void }[];
}> = ({ options }) => (
  <div className="flex rounded-lg overflow-hidden border border-slate-700">
    {options.map((o) => (
      <button
        key={o.label}
        onClick={o.onClick}
        className={`flex-1 py-1.5 text-[11px] font-semibold transition ${
          o.active ? 'bg-sky-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800'
        }`}
      >
        {o.label}
      </button>
    ))}
  </div>
);

/** The only control panel: engine run, the three required controls, and the view mode. */
export const ControlPanel: React.FC<ControlPanelProps> = (p) => {
  const L = ENGINE_PARAM_LIMITS;
  const geo = getDerivedGeometry(p.params);
  const dispL = getTotalDisplacementL(p.params);
  const summary = getCycleSummary(p.params);
  const material = getCylinderMaterial(p.params.material);
  const isDefault =
    p.params.boreMm === DEFAULT_ENGINE_PARAMS.boreMm &&
    p.params.strokeMm === DEFAULT_ENGINE_PARAMS.strokeMm &&
    p.params.heatInputPct === DEFAULT_ENGINE_PARAMS.heatInputPct &&
    p.params.material === DEFAULT_ENGINE_PARAMS.material;

  return (
    <aside className="w-80 shrink-0 h-full overflow-y-auto bg-slate-950 border-r border-slate-800">
      {/* Engine */}
      <Section title="Engine" subtitle="Full-load (wide-open throttle) operation of the 8 cylinders.">
        <button
          onClick={p.onTogglePlaying}
          className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold text-sm border transition ${
            p.playing
              ? 'bg-slate-800 border-slate-600 text-white hover:bg-slate-700'
              : 'bg-emerald-600 border-emerald-400 text-white hover:bg-emerald-500'
          }`}
        >
          {p.playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          {p.playing ? 'Pause animation' : 'Play animation'}
        </button>
        <Slider
          label="Engine speed"
          valueText={`${p.rpm.toFixed(0)} rpm`}
          min={RPM_RANGE.min}
          max={RPM_RANGE.max}
          step={RPM_RANGE.step}
          value={p.rpm}
          onChange={p.onChangeRpm}
          accent="accent-rose-500"
          minText={`${RPM_RANGE.min}`}
          maxText={`${RPM_RANGE.max}`}
        />
        <div>
          <div className="text-[12px] text-slate-300 mb-1.5">Animation speed (slow motion)</div>
          <Segmented
            options={ANIMATION_SPEEDS.map((s) => ({
              label: s.label,
              active: p.animationFactor === s.factor,
              onClick: () => p.onChangeAnimationFactor(s.factor),
            }))}
          />
          <p className="text-[10px] text-slate-500 mt-1">
            Engine speed sets power and fuel use. The animation is slowed so you can watch the four strokes.
          </p>
        </div>
      </Section>

      {/* Control 1 */}
      <Section
        tag="Control 1 · Thermal"
        title="Heat Input (Q in)"
        subtitle="Fuel energy released per cycle, as a % of the baseline (100%)."
      >
        <Slider
          label="Heat input"
          valueText={`${p.params.heatInputPct.toFixed(0)} %`}
          min={L.heatInputPct.min}
          max={L.heatInputPct.max}
          step={L.heatInputPct.step}
          value={p.params.heatInputPct}
          onChange={(v) => p.onChangeParams({ heatInputPct: v })}
          accent="accent-amber-500"
          valueClass="text-amber-400"
          minText={`${L.heatInputPct.min}%`}
          maxText={`${L.heatInputPct.max}%`}
        />
        <div className="text-[12px] text-slate-300">
          Q<sub>in</sub> = <span className="font-mono font-bold text-white">{summary.qInJ.toFixed(0)} J</span> per cylinder per cycle
        </div>
      </Section>

      {/* Control 2 */}
      <Section
        tag="Control 2 · Mechanical"
        title="Displacement (piston stroke & bore)"
        subtitle="Bigger displacement = longer piston stroke and wider cylinders = more air and fuel per cycle."
      >
        <Slider
          label="Engine displacement"
          valueText={`${dispL.toFixed(2)} L`}
          min={L.displacementL.min}
          max={L.displacementL.max}
          step={L.displacementL.step}
          value={Math.min(L.displacementL.max, Math.max(L.displacementL.min, dispL))}
          onChange={(v) => p.onChangeParams(withDisplacement(p.params, v))}
          accent="accent-sky-500"
          valueClass="text-sky-400"
          minText={`${L.displacementL.min} L`}
          maxText={`${L.displacementL.max} L`}
        />
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
          <span className="text-slate-400">Bore</span>
          <span className="text-right font-mono text-white">{p.params.boreMm.toFixed(1)} mm</span>
          <span className="text-slate-400">Stroke (piston travel)</span>
          <span className="text-right font-mono text-white">{p.params.strokeMm.toFixed(1)} mm</span>
          <span className="text-slate-400">Volume per cylinder</span>
          <span className="text-right font-mono text-white">{geo.displacementPerCylCc.toFixed(0)} cc</span>
        </div>
      </Section>

      {/* Control 3 */}
      <Section
        tag="Control 3 · Material"
        title="Cylinder Material"
        subtitle="Changes how fast heat flows through the cylinder wall (thermal conductivity k)."
      >
        <select
          value={p.params.material}
          onChange={(e) => p.onChangeParams({ material: e.target.value as CylinderMaterialId })}
          className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500 cursor-pointer"
          aria-label="Cylinder material"
        >
          {CYLINDER_MATERIAL_ORDER.map((id) => (
            <option key={id} value={id}>
              {CYLINDER_MATERIALS[id].label}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
          <span className="text-slate-400">Conductivity k</span>
          <span className="text-right font-mono text-white">{material.conductivityWmK} W/m·K</span>
          <span className="text-slate-400">Max wall temperature</span>
          <span className="text-right font-mono text-white">
            {material.maxServiceTempK} K ({(material.maxServiceTempK - 273.15).toFixed(0)} °C)
          </span>
          <span className="text-slate-400">Expansion α</span>
          <span className="text-right font-mono text-white">{(material.expansionPerK * 1e6).toFixed(1)} ×10⁻⁶ /K</span>
        </div>
      </Section>

      {/* View */}
      <Section title="3D view">
        <Segmented
          options={[
            { label: 'Normal', active: p.viewMode === 'normal', onClick: () => p.onChangeViewMode('normal') },
            { label: 'Cutaway', active: p.viewMode === 'cutaway', onClick: () => p.onChangeViewMode('cutaway') },
            { label: 'Exploded', active: p.viewMode === 'exploded', onClick: () => p.onChangeViewMode('exploded') },
          ]}
        />
        {p.viewMode === 'exploded' && (
          <Slider
            label="Explode amount"
            valueText={`${(p.explodeAmount * 100).toFixed(0)} %`}
            min={0.1}
            max={1}
            step={0.05}
            value={p.explodeAmount}
            onChange={p.onChangeExplodeAmount}
            accent="accent-sky-400"
          />
        )}
      </Section>

      <div className="p-4">
        <button
          onClick={p.onResetAll}
          disabled={isDefault && p.rpm === 3000}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-lg border border-slate-600 text-sm text-slate-200 hover:text-white hover:bg-slate-800 disabled:opacity-40 disabled:hover:bg-transparent transition"
        >
          <RotateCcw className="w-4 h-4" />
          Reset everything to baseline
        </button>
      </div>
    </aside>
  );
};
