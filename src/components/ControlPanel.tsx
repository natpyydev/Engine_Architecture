import React, { useEffect, useId, useState } from 'react';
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
import { EXPERIMENT_PRESETS, ExperimentPreset, presetEngineParams } from '../engine/experimentPresets';
import { GearboxSection, GearboxSectionProps } from './GearboxSection';
import { CollapsibleSection } from './CollapsibleSection';
import { MaterialCompareModal } from './MaterialCompareModal';

export const RPM_RANGE = { min: 500, max: 7000, step: 100 } as const;
export const ANIMATION_SPEEDS: { label: string; factor: number }[] = [
  { label: 'Very slow', factor: 0.01 },
  { label: 'Slow', factor: 0.03 },
  { label: 'Medium', factor: 0.1 },
];

interface ControlPanelProps {
  /** Rendered inside the phone bottom sheet: no sidebar chrome, the sheet scrolls it */
  embedded?: boolean;
  /** The phone sheet shows the transmission on its own tab */
  hideGearbox?: boolean;
  params: EngineParams;
  onChangeParams: (patch: Partial<EngineParams>) => void;
  rpm: number;
  onChangeRpm: (rpm: number) => void;
  /** One-click physics experiment: sets rpm, heat input, displacement and cylinder material together */
  onApplyPreset: (preset: ExperimentPreset) => void;
  playing: boolean;
  onTogglePlaying: () => void;
  animationFactor: number;
  onChangeAnimationFactor: (factor: number) => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  explodeAmount: number;
  onChangeExplodeAmount: (amount: number) => void;
  onResetAll: () => void;
  /** Transmission state + shift handlers */
  gearbox: GearboxSectionProps;
}

type SliderTone = 'rose' | 'warm' | 'accent';
const TONE_VAR: Record<SliderTone, string> = { rose: '--c-rose', warm: '--c-warm', accent: '--c-accent' };

/**
 * Number box that sits next to a slider. Type an exact value and press Enter (or leave the box)
 * to apply it. Out-of-range values are clamped, Escape cancels, and invalid text is ignored.
 */
const NumberField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  decimals: number;
  unit: string;
  onCommit: (v: number) => void;
  valueClass: string;
}> = ({ label, value, min, max, decimals, unit, onCommit, valueClass }) => {
  const shown = value.toFixed(decimals);
  const [draft, setDraft] = useState<string | null>(null);

  // Drop any half-typed text if the value is changed from elsewhere (slider, reset button)
  useEffect(() => {
    setDraft(null);
  }, [shown]);

  const commit = () => {
    if (draft === null) return;
    const parsed = parseFloat(draft.replace(',', '.'));
    setDraft(null);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(max, Math.max(min, parsed));
    const factor = Math.pow(10, decimals);
    onCommit(Math.round(clamped * factor) / factor);
  };

  return (
    <span className="flex items-baseline gap-1 shrink-0">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={`${label}, type an exact value (${min} to ${max} ${unit})`}
        value={draft ?? shown}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(null);
            e.currentTarget.blur();
          }
        }}
        className={`w-[4.75rem] max-md:w-24 max-md:min-h-[44px] max-md:text-base text-right text-sm font-bold font-mono bg-raised border border-line-strong rounded-md px-1.5 py-0.5 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent ${valueClass}`}
      />
      <span aria-hidden="true" className="text-xs max-md:text-sm font-mono text-fg-muted w-6">
        {unit}
      </span>
    </span>
  );
};

const Slider: React.FC<{
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  tone: SliderTone;
  valueClass?: string;
  minText?: string;
  maxText?: string;
  /** Unit shown beside the number box */
  unit: string;
  /** Digits kept when a value is typed (and shown in the box) */
  decimals?: number;
  /** Multiplier from the slider's value to the number shown in the box (e.g. 100 for a 0-1 fraction shown as %) */
  displayFactor?: number;
}> = ({
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange,
  tone,
  valueClass = 'text-fg',
  minText,
  maxText,
  unit,
  decimals = 0,
  displayFactor = 1,
}) => {
  const id = useId();
  const fill = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-[13px] max-md:text-sm text-fg-soft">
          {label}
        </label>
        <NumberField
          label={label}
          value={value * displayFactor}
          min={min * displayFactor}
          max={max * displayFactor}
          decimals={decimals}
          unit={unit}
          onCommit={(v) => onChange(v / displayFactor)}
          valueClass={valueClass}
        />
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        aria-valuetext={valueText}
        className="lab-range"
        style={{ '--fill': `${fill}%`, '--range-color': `rgb(var(${TONE_VAR[tone]}))` } as React.CSSProperties}
      />
      {(minText || maxText) && (
        <div aria-hidden="true" className="flex justify-between text-[11px] text-fg-faint font-mono -mt-0.5">
          <span>{minText}</span>
          <span>{maxText}</span>
        </div>
      )}
    </div>
  );
};

const Section: React.FC<{ tag?: string; title: string; subtitle?: string; children: React.ReactNode }> = ({
  tag,
  title,
  subtitle,
  children,
}) => (
  <section className="px-4 py-3.5 border-b border-line">
    <div className="mb-2.5">
      {tag && <div className="text-[11px] font-bold uppercase tracking-widest text-accent">{tag}</div>}
      <h2 className="text-sm font-bold text-fg">{title}</h2>
      {subtitle && <p className="text-xs text-fg-muted leading-snug mt-0.5">{subtitle}</p>}
    </div>
    <div className="space-y-3">{children}</div>
  </section>
);

const Segmented: React.FC<{
  label: string;
  options: { label: string; active: boolean; onClick: () => void }[];
}> = ({ label, options }) => (
  <div role="group" aria-label={label} className="flex rounded-lg overflow-hidden border border-line-strong">
    {options.map((o) => (
      <button
        key={o.label}
        type="button"
        onClick={o.onClick}
        aria-pressed={o.active}
        className={`flex-1 min-h-[44px] md:min-h-[36px] px-1 text-xs max-md:text-sm font-semibold transition ${
          o.active ? 'bg-brand text-white' : 'bg-raised text-fg-muted hover:text-fg hover:bg-raised-hover'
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
  const [compareOpen, setCompareOpen] = useState(false);
  const geo = getDerivedGeometry(p.params);
  const dispL = getTotalDisplacementL(p.params);
  const summary = getCycleSummary(p.params);
  const material = getCylinderMaterial(p.params.material);
  const isDefault =
    p.params.boreMm === DEFAULT_ENGINE_PARAMS.boreMm &&
    p.params.strokeMm === DEFAULT_ENGINE_PARAMS.strokeMm &&
    p.params.heatInputPct === DEFAULT_ENGINE_PARAMS.heatInputPct &&
    p.params.material === DEFAULT_ENGINE_PARAMS.material;

  const activePreset = EXPERIMENT_PRESETS.find((preset) => {
    const target = presetEngineParams(preset);
    return (
      p.rpm === preset.rpm &&
      p.params.heatInputPct === target.heatInputPct &&
      p.params.material === target.material &&
      Math.abs(dispL - preset.displacementL) < 0.02
    );
  });

  return (
    <aside
      aria-label="Controls"
      className={
        p.embedded
          ? 'bg-panel tabular-nums'
          : 'tabular-nums h-full w-60 lg:w-72 xl:w-80 shrink-0 overflow-y-auto bg-panel border-r border-line pb-[env(safe-area-inset-bottom)]'
      }
    >
      {/* Quick Presets: one-click physics experiments */}
      <CollapsibleSection title="Quick Presets" tag="Experiments" summary={activePreset?.label ?? 'Custom'}>
        <div className="grid grid-cols-2 gap-1.5">
          {EXPERIMENT_PRESETS.map((preset) => {
            const target = presetEngineParams(preset);
            const active =
              p.rpm === preset.rpm &&
              p.params.heatInputPct === target.heatInputPct &&
              p.params.material === target.material &&
              Math.abs(dispL - preset.displacementL) < 0.02;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => p.onApplyPreset(preset)}
                aria-pressed={active}
                title={preset.hint}
                className={`min-h-[40px] px-2 rounded-lg border text-xs font-semibold leading-tight transition ${
                  active
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </CollapsibleSection>

      {/* Engine */}
      <Section title="Engine" subtitle="Full-load (wide-open throttle) operation of the 8 cylinders.">
        <button
          type="button"
          onClick={p.onTogglePlaying}
          className={`w-full flex items-center justify-center gap-2 min-h-[44px] rounded-lg font-bold text-sm border transition ${
            p.playing
              ? 'bg-raised-hover border-line-strong text-fg hover:bg-line-strong/40'
              : 'bg-emerald-700 border-emerald-500 text-white hover:bg-emerald-600'
          }`}
        >
          {p.playing ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
          {p.playing ? 'Pause animation' : 'Play animation'}
        </button>
        <Slider
          label={p.gearbox.gear === 'N' ? 'Engine speed' : 'Engine speed target (throttle)'}
          valueText={`${p.rpm.toFixed(0)} rpm`}
          min={RPM_RANGE.min}
          max={RPM_RANGE.max}
          step={RPM_RANGE.step}
          value={p.rpm}
          onChange={p.onChangeRpm}
          unit="rpm"
          tone="rose"
          minText={`${RPM_RANGE.min}`}
          maxText={`${RPM_RANGE.max}`}
        />
        <div>
          <div id="anim-speed-label" className="text-[13px] text-fg-soft mb-1.5">Animation speed (slow motion)</div>
          <Segmented
            label="Animation speed"
            options={ANIMATION_SPEEDS.map((s) => ({
              label: s.label,
              active: p.animationFactor === s.factor,
              onClick: () => p.onChangeAnimationFactor(s.factor),
            }))}
          />
          <p className="text-[11px] text-fg-muted mt-1.5 leading-snug">
            Engine speed sets power and fuel use. The animation is slowed so you can watch the four strokes.
          </p>
        </div>
      </Section>

      {!p.hideGearbox && <GearboxSection {...p.gearbox} />}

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
          unit="%"
          tone="warm"
          valueClass="text-warm"
          minText={`${L.heatInputPct.min}%`}
          maxText={`${L.heatInputPct.max}%`}
        />
        <div className="text-[13px] text-fg-soft">
          Q<sub>in</sub> = <span className="font-mono font-bold text-fg">{summary.qInJ.toFixed(0)} J</span> per cylinder per cycle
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
          unit="L"
          decimals={2}
          tone="accent"
          valueClass="text-accent"
          minText={`${L.displacementL.min} L`}
          maxText={`${L.displacementL.max} L`}
        />
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[13px]">
          <span className="text-fg-muted">Bore</span>
          <span className="text-right font-mono text-fg">{p.params.boreMm.toFixed(1)} mm</span>
          <span className="text-fg-muted">Stroke (piston travel)</span>
          <span className="text-right font-mono text-fg">{p.params.strokeMm.toFixed(1)} mm</span>
          <span className="text-fg-muted">Volume per cylinder</span>
          <span className="text-right font-mono text-fg">{geo.displacementPerCylCc.toFixed(0)} cc</span>
        </div>
      </Section>

      {/* Control 3 */}
      <Section
        tag="Control 3 · Material"
        title="Cylinder Material"
        subtitle="Changes how fast heat flows through the cylinder wall (thermal conductivity k)."
      >
        <div className="flex items-stretch gap-2">
          <select
            value={p.params.material}
            onChange={(e) => p.onChangeParams({ material: e.target.value as CylinderMaterialId })}
            className="min-w-0 flex-1 min-h-[44px] bg-raised border border-line-strong rounded-lg px-3 py-2 text-base lg:text-sm text-fg cursor-pointer"
            aria-label="Cylinder material"
          >
            {CYLINDER_MATERIAL_ORDER.map((id) => (
              <option key={id} value={id}>
                {CYLINDER_MATERIALS[id].label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            title="Compare all cylinder materials at the current rpm, heat input and displacement"
            className="shrink-0 min-h-[44px] px-3 rounded-lg border border-line-strong bg-raised text-xs font-semibold text-fg-soft hover:text-fg hover:bg-raised-hover transition"
          >
            Compare All
          </button>
        </div>
        {compareOpen && (
          <MaterialCompareModal
            params={p.params}
            rpm={p.rpm}
            onSelect={(id) => {
              p.onChangeParams({ material: id });
              setCompareOpen(false);
            }}
            onClose={() => setCompareOpen(false)}
          />
        )}
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[13px]">
          <span className="text-fg-muted">Conductivity k</span>
          <span className="text-right font-mono text-fg">{material.conductivityWmK} W/m·K</span>
          <span className="text-fg-muted">Max wall temperature</span>
          <span className="text-right font-mono text-fg">
            {material.maxServiceTempK} K ({(material.maxServiceTempK - 273.15).toFixed(0)} °C)
          </span>
          <span className="text-fg-muted">Expansion α</span>
          <span className="text-right font-mono text-fg">{(material.expansionPerK * 1e6).toFixed(1)} ×10⁻⁶ /K</span>
        </div>
      </Section>

      {/* View */}
      <Section title="3D view">
        <Segmented
          label="3D view mode"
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
            unit="%"
            displayFactor={100}
            tone="accent"
          />
        )}
      </Section>

      <div className="p-4">
        <button
          type="button"
          onClick={p.onResetAll}
          disabled={isDefault && p.rpm === 3000 && p.gearbox.gear === 'N'}
          className="w-full flex items-center justify-center gap-2 min-h-[44px] rounded-lg border border-line-strong text-sm text-fg-soft hover:text-fg hover:bg-raised-hover disabled:opacity-50 disabled:hover:bg-transparent transition"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          Reset everything to baseline
        </button>
      </div>
    </aside>
  );
};
