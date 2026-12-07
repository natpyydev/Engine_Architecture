import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { EngineParams, getDerivedGeometry, getTotalDisplacementL } from '../engine/engineParams';
import { getCylinderMaterial } from '../engine/cylinderMaterials';
import { getCycleSummary, getOperatingPoint, WALL_MODEL, FUEL } from '../engine/thermodynamics';

interface ResultsPanelProps {
  params: EngineParams;
  rpm: number;
  /** Current gearbox gear ('N' = neutral), included in the CSV export */
  gear?: string | number;
}

const csvCell = (v: string | number): string => {
  const t = String(v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** Builds the lab-data CSV (inputs + calculated outputs) from the same functions the panel uses. */
function buildLabCsv(params: EngineParams, rpm: number, gear: string | number): string {
  const s = getCycleSummary(params);
  const op = getOperatingPoint(params, rpm);
  const geo = getDerivedGeometry(params);
  const mat = getCylinderMaterial(params.material);
  const rows: (string | number)[][] = [
    ['Section', 'Quantity', 'Value', 'Unit'],
    ['Input', 'Gear', gear === 'N' ? 'N (Neutral)' : gear, ''],
    ['Input', 'Engine speed', rpm.toFixed(0), 'rpm'],
    ['Input', 'Heat input', params.heatInputPct.toFixed(0), '% of baseline'],
    ['Input', 'Displacement', getTotalDisplacementL(params).toFixed(2), 'L'],
    ['Input', 'Cylinder material', mat.label, ''],
    ['Input', 'Thermal conductivity k', mat.conductivityWmK, 'W/(m*K)'],
    ['Output', 'Bore', params.boreMm.toFixed(1), 'mm'],
    ['Output', 'Stroke', params.strokeMm.toFixed(1), 'mm'],
    ['Output', 'Compression ratio', geo.compressionRatio.toFixed(1), ':1'],
    ['Output', 'Heat input Q_in (per cylinder, per cycle)', s.qInJ.toFixed(1), 'J'],
    ['Output', 'Heat rejected Q_out', s.qOutJ.toFixed(1), 'J'],
    ['Output', 'Net work W_net', s.netWorkJ.toFixed(1), 'J'],
    ['Output', 'Thermal efficiency', (s.etaIndicated * 100).toFixed(2), '%'],
    ['Output', 'Heat-loss fraction', s.lossFraction.toFixed(3), ''],
    ['Output', 'Indicated power', op.indicatedPowerKw.toFixed(1), 'kW'],
    ['Output', 'Indicated power', (op.indicatedPowerKw * 1.34102).toFixed(1), 'hp'],
    ['Output', 'Indicated torque', s.indicatedTorqueNm.toFixed(0), 'N*m'],
    ['Output', 'Peak gas temperature', s.peakTempK.toFixed(0), 'K'],
    ['Output', 'Peak gas pressure', s.peakPressureBar.toFixed(0), 'bar'],
    ['Output', 'Wall temperature', s.wall.wallTempK.toFixed(0), 'K'],
    ['Output', 'Conductive heat flux through wall (heat loss)', s.wall.heatFluxKWm2.toFixed(0), 'kW/m2'],
    ['Output', 'Margin to material limit', s.wall.marginK.toFixed(0), 'K'],
    ['Output', 'Wall status', s.wall.status, ''],
    ['Output', 'Bore growth (thermal expansion)', s.wall.boreGrowthMm.toFixed(3), 'mm'],
  ];
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const CSV_FILENAME = 'physics-engine-lab-data.csv';

/** Android APK (Capacitor), Tauri desktop shell or an Android WebView: <a download> on a blob URL is silently ignored there. */
function isEmbeddedShell(): boolean {
  const w = window as unknown as { Capacitor?: unknown; __TAURI__?: unknown; __TAURI_INTERNALS__?: unknown };
  return !!(w.Capacitor || w.__TAURI__ || w.__TAURI_INTERNALS__ || /; wv\)|\bwv\b/.test(navigator.userAgent));
}

function anchorDownload(csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = CSV_FILENAME;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* permission denied in this WebView: try the legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Exports the CSV and returns a short message to show as a toast (or null when nothing needs saying).
 * Browsers: normal <a download>. Android APK / Tauri / WebViews, or when the click throws: share sheet with a
 * .csv File (navigator.share), else copy the CSV text to the clipboard.
 */
async function exportCsv(csv: string): Promise<string | null> {
  if (!isEmbeddedShell()) {
    try {
      anchorDownload(csv);
      return null;
    } catch {
      /* blocked: fall through to the share / clipboard fallback */
    }
  }
  try {
    const file = new File([csv], CSV_FILENAME, { type: 'text/csv' });
    if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Physics Engine Lab data' });
      return null;
    }
  } catch (err) {
    if ((err as { name?: string } | null)?.name === 'AbortError') return null; // the person closed the share sheet
  }
  if (await copyText(csv)) return 'Copied CSV!';
  try {
    anchorDownload(csv); // last resort on a desktop shell where nothing else worked
    return null;
  } catch {
    return 'Export is not available here';
  }
}

const STATUS = {
  ok: { text: 'text-good', badge: 'bg-good/15 border-good text-good', label: 'WITHIN LIMIT' },
  hot: { text: 'text-warm', badge: 'bg-warm/15 border-warm text-warm', label: 'NEAR LIMIT' },
  overheat: { text: 'text-bad', badge: 'bg-bad/15 border-bad text-bad', label: 'OVERHEATING' },
} as const;

const Row: React.FC<{ label: string; value: string; unit: string; tone?: string; note?: string; formula?: string[] }> = ({
  label,
  value,
  unit,
  tone = 'text-fg',
  note,
  formula,
}) => {
  const [open, setOpen] = useState(false);
  const body = (
    <>
      <div className="min-w-0 text-left">
        <div className="text-[13px] max-md:text-sm text-fg-soft">
          {label}
          {formula && (
            <span aria-hidden="true" className="ml-1 text-[10px] text-accent">
              {open ? '▾' : 'ƒ'}
            </span>
          )}
        </div>
        {note && <div className="text-[11px] text-fg-muted">{note}</div>}
      </div>
      <div className="shrink-0 text-right">
        <span data-result={label} className={`font-mono font-bold text-sm max-md:text-base ${tone}`}>
          {value}
        </span>
        <span className="text-[11px] text-fg-muted ml-1">{unit}</span>
      </div>
    </>
  );
  const rowClass = 'flex w-full items-baseline justify-between gap-2 py-1 max-md:py-1.5';
  return (
    <div>
      {formula ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          title="Click to show the equation with live numbers"
          className={`${rowClass} cursor-pointer hover:bg-raised-hover rounded transition`}
        >
          {body}
        </button>
      ) : (
        <div className={rowClass}>{body}</div>
      )}
      {formula && open && (
        <div className="mb-1.5 px-2 py-1.5 rounded-lg border border-line bg-raised font-mono text-[11px] text-fg-soft space-y-0.5 break-words">
          {formula.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </div>
      )}
    </div>
  );
};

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
      className={`tabular-nums flex flex-wrap items-center justify-center gap-y-1 py-1.5 rounded-2xl border border-line-strong bg-panel/70 backdrop-blur-md shadow-lg divide-x divide-line ${className}`}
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
export const ResultsPanel: React.FC<ResultsPanelProps> = ({ params, rpm, gear = 'N' }) => {
  const s = useMemo(() => getCycleSummary(params), [params]);
  const op = useMemo(() => getOperatingPoint(params, rpm), [params, rpm]);
  const st = STATUS[s.wall.status];
  const heatPos = (s.wall.wallTempK - WALL_MODEL.coolantTempK) / (s.wall.maxServiceTempK - WALL_MODEL.coolantTempK);
  const markerPct = Math.max(0, Math.min(1, heatPos)) * 100;
  const nCyl = getDerivedGeometry(params).numCylinders;
  const mat = getCylinderMaterial(params.material);
  const resistance = 1 / WALL_MODEL.gasSideH + WALL_MODEL.wallThicknessM / mat.conductivityWmK + 1 / WALL_MODEL.coolantH;
  const f0 = (n: number) => n.toFixed(0);
  const fEta = [
    `η = W_net / Q_in = ${f0(s.netWorkJ)} J / ${f0(s.qInJ)} J = ${(s.etaIndicated * 100).toFixed(1)} %`,
    `also η = η_Otto (1 − f_loss) = ${s.etaOtto.toFixed(3)} × (1 − ${s.lossFraction.toFixed(3)})`,
  ];
  const fWork = [`W_net = Q_in − Q_out = ${f0(s.qInJ)} J − ${f0(s.qOutJ)} J = ${f0(s.netWorkJ)} J`];
  const fPower = [
    `P = W_net × N_cyl × rpm / 120 = ${f0(s.netWorkJ)} J × ${nCyl} × ${f0(rpm)} / 120 = ${op.indicatedPowerKw.toFixed(1)} kW`,
  ];
  const fWall = [
    `q″ = (T_gas − T_c) / (1/h_g + t/k + 1/h_c) = (${f0(s.wall.gasEffectiveTempK)} K − ${WALL_MODEL.coolantTempK} K) / ${resistance.toExponential(2)} = ${f0(s.wall.heatFluxKWm2)} kW/m²`,
    `T_wall = T_gas − q″/h_g = ${f0(s.wall.gasEffectiveTempK)} K − ${f0(s.wall.heatFluxKWm2 * 1000)} / ${WALL_MODEL.gasSideH} = ${f0(s.wall.wallTempK)} K`,
  ];
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    []
  );
  const onExport = useCallback(() => {
    void exportCsv(buildLabCsv(params, rpm, gear)).then((msg) => {
      if (!msg) return;
      setToast(msg);
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), 2200);
    });
  }, [params, rpm, gear]);

  return (
    <div className="tabular-nums">
      <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-line">
        <h2 className="text-sm font-bold text-fg">Results</h2>
        <button
          type="button"
          onClick={onExport}
          title="Download the current inputs and results as physics-engine-lab-data.csv"
          className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg border border-line-strong bg-raised text-xs font-semibold text-fg-soft hover:text-fg hover:bg-raised-hover transition"
        >
          <Download className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
          Export CSV
        </button>
      </div>
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full border border-line-strong bg-panel text-fg text-sm font-semibold shadow-lg pointer-events-none"
        >
          {toast}
        </div>
      )}
      <Block title="One cylinder, one cycle" formula="First Law over a cycle (ΔU = 0): W_net = Q_in − Q_out">
        <Row label="Heat input Q_in" value={s.qInJ.toFixed(0)} unit="J" tone="text-warm" />
        <Row label="Heat rejected Q_out" value={s.qOutJ.toFixed(0)} unit="J" />
        <Row label="Net work W_net" value={s.netWorkJ.toFixed(0)} unit="J" tone="text-good" formula={fWork} />
        <Row label="Thermal efficiency η" value={(s.etaIndicated * 100).toFixed(1)} unit="%" tone="text-good" note="η = W_net / Q_in = 1 − Q_out / Q_in" formula={fEta} />
        <Row label="Heat-loss fraction f_loss" value={s.lossFraction.toFixed(3)} unit="" note="share of ideal work lost to wall heat loss" />
        <Row label="Peak gas temperature" value={s.peakTempK.toFixed(0)} unit="K" tone="text-warm" />
        <Row label="Peak gas pressure" value={s.peakPressureBar.toFixed(0)} unit="bar" tone="text-accent" />
      </Block>

      <Block title={`Whole engine at ${rpm.toFixed(0)} rpm`} formula="Power = W_net × 8 cylinders × (rpm / 120)">
        <Row label="Indicated power" value={op.indicatedPowerKw.toFixed(1)} unit="kW" tone="text-good" formula={fPower} />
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
        <Row label="Wall temperature" value={s.wall.wallTempK.toFixed(0)} unit={`K (${(s.wall.wallTempK - 273.15).toFixed(0)} °C)`} tone={st.text} formula={fWall} />
        <Row label="Heat flux through wall" value={s.wall.heatFluxKWm2.toFixed(0)} unit="kW/m²" formula={fWall} />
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
