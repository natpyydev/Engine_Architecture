import React, { useMemo } from 'react';
import { EngineParams } from '../engine/engineParams';
import { getCycleSummary, getOperatingPoint, WALL_MODEL, FUEL } from '../engine/thermodynamics';

interface ResultsPanelProps {
  params: EngineParams;
  rpm: number;
}

const STATUS = {
  ok: { text: 'text-emerald-300', badge: 'bg-emerald-900/60 border-emerald-500 text-emerald-300', label: 'WITHIN LIMIT' },
  hot: { text: 'text-amber-300', badge: 'bg-amber-900/60 border-amber-500 text-amber-300', label: 'NEAR LIMIT' },
  overheat: { text: 'text-red-400', badge: 'bg-red-900/60 border-red-500 text-red-300', label: 'OVERHEATING' },
} as const;

const Row: React.FC<{ label: string; value: string; unit: string; tone?: string; note?: string }> = ({
  label,
  value,
  unit,
  tone = 'text-white',
  note,
}) => (
  <div className="flex items-baseline justify-between gap-2 py-1">
    <div className="min-w-0">
      <div className="text-[12px] text-slate-300">{label}</div>
      {note && <div className="text-[10px] text-slate-500">{note}</div>}
    </div>
    <div className="shrink-0 text-right">
      <span data-result={label} className={`font-mono font-bold text-sm ${tone}`}>
        {value}
      </span>
      <span className="text-[11px] text-slate-400 ml-1">{unit}</span>
    </div>
  </div>
);

const Block: React.FC<{ title: string; formula?: string; children: React.ReactNode }> = ({ title, formula, children }) => (
  <section className="px-4 py-3 border-b border-slate-800">
    <h3 className="text-[11px] font-bold uppercase tracking-widest text-sky-400">{title}</h3>
    {formula && <p className="text-[10px] text-slate-500 font-mono mt-0.5 mb-1">{formula}</p>}
    <div className="divide-y divide-slate-800/70">{children}</div>
  </section>
);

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
        <Row label="Heat input Q_in" value={s.qInJ.toFixed(0)} unit="J" tone="text-amber-300" />
        <Row label="Heat rejected Q_out" value={s.qOutJ.toFixed(0)} unit="J" />
        <Row label="Net work W_net" value={s.netWorkJ.toFixed(0)} unit="J" tone="text-emerald-300" />
        <Row label="Thermal efficiency η" value={(s.etaIndicated * 100).toFixed(1)} unit="%" tone="text-emerald-300" note="η = W_net / Q_in = 1 − Q_out / Q_in" />
        <Row label="Heat-loss fraction f_loss" value={s.lossFraction.toFixed(3)} unit="" note="share of ideal work lost to wall heat loss" />
        <Row label="Peak gas temperature" value={s.peakTempK.toFixed(0)} unit="K" tone="text-amber-300" />
        <Row label="Peak gas pressure" value={s.peakPressureBar.toFixed(0)} unit="bar" tone="text-sky-300" />
      </Block>

      <Block title={`Whole engine at ${rpm.toFixed(0)} rpm`} formula="Power = W_net × 8 cylinders × (rpm / 120)">
        <Row label="Indicated power" value={op.indicatedPowerKw.toFixed(1)} unit="kW" tone="text-emerald-300" />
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
            <span className="text-[11px] text-slate-400">Wall heat map</span>
            <span data-result="Wall status" className={`text-[10px] font-bold px-2 py-0.5 rounded border ${st.badge}`}>
              {st.label}
            </span>
          </div>
          <div className="relative h-3 rounded-full" style={{ background: 'linear-gradient(to right, #2563eb, #06b6d4, #f59e0b, #ef4444)' }}>
            <div
              className="absolute top-[-3px] w-1.5 h-[18px] rounded bg-white border border-slate-900 shadow"
              style={{ left: `calc(${markerPct}% - 3px)` }}
            />
          </div>
          <div className="flex justify-between text-[9px] text-slate-500 mt-1">
            <span>cool (coolant {WALL_MODEL.coolantTempK} K)</span>
            <span>material limit</span>
          </div>
        </div>
      </Block>
    </div>
  );
};
