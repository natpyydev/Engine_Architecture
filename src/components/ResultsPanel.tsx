import React, { useMemo } from 'react';
import { EngineParams } from '../engine/engineParams';
import { getCycleSummary, getOperatingPoint, WALL_MODEL, FUEL } from '../engine/thermodynamics';

interface ResultsPanelProps {
  params: EngineParams;
  rpm: number;
}

const STATUS = {
  ok: { text: 'text-good', badge: 'bg-good/15 border-good text-good', label: 'WITHIN LIMIT' },
  hot: { text: 'text-warm', badge: 'bg-warm/15 border-warm text-warm', label: 'NEAR LIMIT' },
  overheat: { text: 'text-bad', badge: 'bg-bad/15 border-bad text-bad', label: 'OVERHEATING' },
} as const;

const Row: React.FC<{ label: string; value: string; unit: string; tone?: string; note?: string }> = ({
  label,
  value,
  unit,
  tone = 'text-fg',
  note,
}) => (
  <div className="flex items-baseline justify-between gap-2 py-1 max-md:py-1.5">
    <div className="min-w-0">
      <div className="text-[13px] max-md:text-sm text-fg-soft">{label}</div>
      {note && <div className="text-[11px] text-fg-muted">{note}</div>}
    </div>
    <div className="shrink-0 text-right">
      <span data-result={label} className={`font-mono font-bold text-sm max-md:text-base ${tone}`}>
        {value}
      </span>
      <span className="text-[11px] text-fg-muted ml-1">{unit}</span>
    </div>
  </div>
);

const Block: React.FC<{ title: string; formula?: string; children: React.ReactNode }> = ({ title, formula, children }) => (
  <section className="px-4 py-3 border-b border-line">
    <h3 className="text-[11px] font-bold uppercase tracking-widest text-accent">{title}</h3>
    {formula && <p className="text-[11px] text-fg-muted font-mono mt-0.5 mb-1 break-words">{formula}</p>}
    <div className="divide-y divide-line">{children}</div>
  </section>
);

/**
 * Translucent floating readout used by Presentation / Zen mode (the sidebars are hidden): live rpm, gear,
 * power, efficiency and wall temperature, from the same thermodynamics functions as the Results panel.
 */
export const TelemetryPill: React.FC<{ params: EngineParams; rpm: number; gear: string; className?: string }> = ({
  params,
  rpm,
  gear,
  className = '',
}) => {
  const s = useMemo(() => getCycleSummary(params), [params]);
  const op = useMemo(() => getOperatingPoint(params, rpm), [params, rpm]);
  const st = STATUS[s.wall.status];
  const item = (label: string, value: string, tone = 'text-fg') => (
    <div className="flex flex-col items-center px-3 min-w-[4.5rem]">
      <span className="text-[10px] uppercase tracking-widest text-fg-muted">{label}</span>
      <span className={`font-mono font-bold text-sm md:text-base leading-tight ${tone}`}>{value}</span>
    </div>
  );
  return (
    <div
      role="status"
      aria-label="Live engine telemetry"
      className={`flex flex-wrap items-center justify-center gap-y-1 py-1.5 rounded-2xl border border-line-strong bg-panel/70 backdrop-blur-md shadow-lg divide-x divide-line ${className}`}
    >
      {item('RPM', rpm.toFixed(0), 'text-accent')}
      {item('Gear', gear)}
      {item('Power', `${op.indicatedPowerKw.toFixed(0)} kW`, 'text-good')}
      {item('Efficiency', `${(s.etaIndicated * 100).toFixed(1)}%`, 'text-good')}
      {item('Wall', `${(s.wall.wallTempK - 273.15).toFixed(0)} °C`, st.text)}
    </div>
  );
};

/**
 * Every number here comes from src/engine/thermodynamics.ts.
 * Per-cylinder values are for ONE cylinder and ONE four-stroke cycle at full load.
 */
export const ResultsPanel: React.FC<ResultsPanelProps> = ({ params, rpm }) => {
  const s = useMemo(() => getCycleSummary(params), [params]);
  const op = useMemo(() => getOperatingPoint(params, rpm), [params, rpm]);
  const st = STATUS[s.wall.status];
  const heatPos = (s.wall.wallTempK - WALL_MODEL.coolantTempK) / (s.wall.maxServiceTempK - WALL_MODEL.coolantTempK);
  const markerPct = Math.max(0, Math.min(1, heatPos)) * 100;

  return (
    <div>
      <Block title="One cylinder, one cycle" formula="First Law over a cycle (ΔU = 0): W_net = Q_in − Q_out">
        <Row label="Heat input Q_in" value={s.qInJ.toFixed(0)} unit="J" tone="text-warm" />
        <Row label="Heat rejected Q_out" value={s.qOutJ.toFixed(0)} unit="J" />
        <Row label="Net work W_net" value={s.netWorkJ.toFixed(0)} unit="J" tone="text-good" />
        <Row label="Thermal efficiency η" value={(s.etaIndicated * 100).toFixed(1)} unit="%" tone="text-good" note="η = W_net / Q_in = 1 − Q_out / Q_in" />
        <Row label="Heat-loss fraction f_loss" value={s.lossFraction.toFixed(3)} unit="" note="share of ideal work lost to wall heat loss" />
        <Row label="Peak gas temperature" value={s.peakTempK.toFixed(0)} unit="K" tone="text-warm" />
        <Row label="Peak gas pressure" value={s.peakPressureBar.toFixed(0)} unit="bar" tone="text-accent" />
      </Block>

      <Block title={`Whole engine at ${rpm.toFixed(0)} rpm`} formula="Power = W_net × 8 cylinders × (rpm / 120)">
        <Row label="Indicated power" value={op.indicatedPowerKw.toFixed(1)} unit="kW" tone="text-good" />
        <Row label="Indicated torque" value={s.indicatedTorqueNm.toFixed(0)} unit="N·m" />
        <Row label="Fuel use" value={op.fuelLitersPerHour.toFixed(1)} unit="L/h" />
        <Row
          label="Fuel cost"
          value={op.costPhpPerHour.toFixed(0)}
          unit="₱/h"
          note={`at ₱${FUEL.pricePhpPerLiter.toFixed(2)} per liter`}
        />
        <Row label="Cost per kWh of work" value={op.costPhpPerKwh.toFixed(2)} unit="₱/kWh" />
      </Block>

      <Block title="Cylinder wall" formula="q″ = (T_gas − T_coolant) / (1/h_g + t/k + 1/h_c)">
        <Row label="Wall temperature" value={s.wall.wallTempK.toFixed(0)} unit={`K (${(s.wall.wallTempK - 273.15).toFixed(0)} °C)`} tone={st.text} />
        <Row label="Heat flux through wall" value={s.wall.heatFluxKWm2.toFixed(0)} unit="kW/m²" />
        <Row
          label="Margin to material limit"
          value={`${s.wall.marginK >= 0 ? '+' : ''}${s.wall.marginK.toFixed(0)}`}
          unit="K"
          tone={st.text}
          note={`limit ${s.wall.maxServiceTempK} K`}
        />
        <Row label="Bore growth ΔL = α L₀ ΔT" value={s.wall.boreGrowthMm.toFixed(2)} unit="mm" />
        <div className="pt-2.5">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs text-fg-muted">Wall heat map</span>
            <span role="status" data-result="Wall status" className={`text-[11px] font-bold px-2 py-0.5 rounded border ${st.badge}`}>
              {st.label}
            </span>
          </div>
          <div aria-hidden="true" className="relative h-3 rounded-full" style={{ background: 'linear-gradient(to right, #2563eb, #06b6d4, #f59e0b, #ef4444)' }}>
            <div
              className="absolute top-[-3px] w-1.5 h-[18px] rounded bg-white border border-slate-900 shadow"
              style={{ left: `calc(${markerPct}% - 3px)` }}
            />
          </div>
          <div className="flex justify-between gap-2 text-[10px] text-fg-muted mt-1">
            <span>cool (coolant {WALL_MODEL.coolantTempK} K)</span>
            <span>material limit</span>
          </div>
        </div>
      </Block>
    </div>
  );
};
