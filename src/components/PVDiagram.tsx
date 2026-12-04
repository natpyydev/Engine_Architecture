import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EngineParams, DEFAULT_ENGINE_PARAMS } from '../engine/engineParams';
import { generateReferenceOttoCycle } from '../engine/thermodynamics';
import { CylinderTelemetry } from '../engine/types';
import { VisualTheme as Theme, useTheme } from '../theme';

interface PVDiagramProps {
  params: EngineParams;
  /** Live state of cylinder 1 (the moving dot) */
  cylinder: CylinderTelemetry | undefined;
}

const MIN_W = 240;
const MAX_W = 560;
const ASPECT = 0.63;

const CHART_COLORS: Record<Theme, { grid: string; text: string; baseline: string; line: string; dot: string; dotEdge: string }> = {
  dark: { grid: 'rgba(148,163,184,0.18)', text: '#94a3b8', baseline: 'rgba(148,163,184,0.7)', line: '#38bdf8', dot: '#fbbf24', dotEdge: '#0f172a' },
  light: { grid: 'rgba(71,85,105,0.18)', text: '#475569', baseline: 'rgba(71,85,105,0.65)', line: '#0369a1', dot: '#d97706', dotEdge: '#ffffff' },
  red: { grid: 'rgba(255,107,129,0.16)', text: '#c8929c', baseline: 'rgba(200,146,156,0.7)', line: '#ff1e42', dot: '#ff9a6e', dotEdge: '#080305' },
  moss: { grid: 'rgba(74,222,128,0.16)', text: '#86b898', baseline: 'rgba(134,184,152,0.7)', line: '#4ade80', dot: '#4ade80', dotEdge: '#06100a' },
  amber: { grid: 'rgba(245,158,11,0.18)', text: '#c4a674', baseline: 'rgba(196,166,116,0.7)', line: '#f59e0b', dot: '#fde047', dotEdge: '#140d03' },
  christmas: { grid: 'rgba(251,191,36,0.15)', text: '#a9b8e0', baseline: 'rgba(169,184,224,0.7)', line: '#fbbf24', dot: '#ef4444', dotEdge: '#070d24' },
};
const PAD = { left: 40, right: 10, top: 10, bottom: 28 };

/** Pressure-volume diagram of cylinder 1. Dashed grey = baseline engine, sky blue = current settings. */
export const PVDiagram: React.FC<PVDiagramProps> = ({ params, cylinder }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const { visualTheme: theme } = useTheme(); // Ultra resolves to moss / amber / red from the live thermal state
  const [width, setWidth] = useState<number>(272);
  const cycle = useMemo(() => generateReferenceOttoCycle(params, 2), [params]);
  const baseline = useMemo(() => generateReferenceOttoCycle(DEFAULT_ENGINE_PARAMS, 2), []);

  // Follow the width of the panel (phones are wider or narrower than the desktop sidebar)
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const update = () => {
      const w = Math.round(Math.max(MIN_W, Math.min(MAX_W, wrap.clientWidth)));
      setWidth((prev) => (prev === w ? prev : w));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = width;
    const H = Math.round(width * ASPECT);
    const colors = CHART_COLORS[theme];
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Fixed axes so a change of settings is visible as a change of shape (not as a rescaled chart)
    const maxV = 880;
    const maxP = 200;
    const x = (v: number) => PAD.left + (v / maxV) * (W - PAD.left - PAD.right);
    const y = (p: number) => H - PAD.bottom - (p / maxP) * (H - PAD.top - PAD.bottom);

    // Grid + axes
    ctx.strokeStyle = colors.grid;
    ctx.fillStyle = colors.text;
    ctx.font = '10px monospace';
    ctx.lineWidth = 1;
    for (let p = 0; p <= maxP; p += 50) {
      ctx.beginPath();
      ctx.moveTo(PAD.left, y(p));
      ctx.lineTo(W - PAD.right, y(p));
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(String(p), PAD.left - 4, y(p) + 3);
    }
    for (let v = 0; v <= maxV; v += 200) {
      ctx.textAlign = 'center';
      ctx.fillText(String(v), x(v), H - PAD.bottom + 11);
    }
    ctx.fillText('Volume (cc)', (PAD.left + W - PAD.right) / 2, H - 4);
    ctx.save();
    ctx.translate(9, (PAD.top + H - PAD.bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText('Pressure (bar)', 0, 0);
    ctx.restore();

    const draw = (pts: typeof cycle, color: string, width: number, dash: number[]) => {
      ctx.beginPath();
      pts.forEach((pt, i) => {
        const px = x(pt.volumeCc);
        const py = y(Math.min(pt.pressureBar, maxP));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    draw(baseline, colors.baseline, 1.4, [4, 3]);
    draw(cycle, colors.line, 2.2, []);

    if (cylinder) {
      ctx.beginPath();
      ctx.arc(x(cylinder.cylinderVolumeCc), y(Math.min(cylinder.pressureBar, maxP)), 4.5, 0, Math.PI * 2);
      ctx.fillStyle = colors.dot;
      ctx.fill();
      ctx.strokeStyle = colors.dotEdge;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }, [cycle, baseline, cylinder, width, theme]);

  const peakBar = useMemo(() => Math.round(Math.max(...cycle.map((pt) => pt.pressureBar))), [cycle]);

  return (
    <section className="px-4 py-3">
      <h3 className="text-[11px] font-bold uppercase tracking-widest text-accent">P–V diagram (cylinder 1)</h3>
      <p className="text-[11px] text-fg-muted mt-0.5 mb-2 leading-snug">
        Area inside the loop = net work W_net. Solid line = now, dashed = baseline, dot = piston position.
      </p>
      <div ref={wrapRef} className="w-full">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Pressure–volume diagram of cylinder 1. Peak pressure about ${peakBar} bar. The area inside the loop is the net work per cycle.`}
          style={{ width, height: Math.round(width * ASPECT) }}
          className="block mx-auto"
        />
      </div>
    </section>
  );
};
