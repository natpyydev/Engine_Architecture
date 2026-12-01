import React, { useEffect, useMemo, useRef } from 'react';
import { EngineParams, DEFAULT_ENGINE_PARAMS } from '../engine/engineParams';
import { generateReferenceOttoCycle } from '../engine/thermodynamics';
import { CylinderTelemetry } from '../engine/types';

interface PVDiagramProps {
  params: EngineParams;
  /** Live state of cylinder 1 (the moving dot) */
  cylinder: CylinderTelemetry | undefined;
}

const W = 300;
const H = 190;
const PAD = { left: 40, right: 10, top: 10, bottom: 28 };

/** Pressure-volume diagram of cylinder 1. Dashed grey = baseline engine, sky blue = current settings. */
export const PVDiagram: React.FC<PVDiagramProps> = ({ params, cylinder }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cycle = useMemo(() => generateReferenceOttoCycle(params, 2), [params]);
  const baseline = useMemo(() => generateReferenceOttoCycle(DEFAULT_ENGINE_PARAMS, 2), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== W * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Fixed axes so a change of settings is visible as a change of shape (not as a rescaled chart)
    const maxV = 880;
    const maxP = 200;
    const x = (v: number) => PAD.left + (v / maxV) * (W - PAD.left - PAD.right);
    const y = (p: number) => H - PAD.bottom - (p / maxP) * (H - PAD.top - PAD.bottom);

    // Grid + axes
    ctx.strokeStyle = 'rgba(148,163,184,0.18)';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '9px monospace';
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
    draw(baseline, 'rgba(148,163,184,0.7)', 1.2, [4, 3]);
    draw(cycle, '#38bdf8', 2, []);

    if (cylinder) {
      ctx.beginPath();
      ctx.arc(x(cylinder.cylinderVolumeCc), y(Math.min(cylinder.pressureBar, maxP)), 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }, [cycle, baseline, cylinder]);

  return (
    <section className="px-4 py-3">
      <h3 className="text-[11px] font-bold uppercase tracking-widest text-sky-400">P–V diagram (cylinder 1)</h3>
      <p className="text-[10px] text-slate-500 mt-0.5 mb-2">
        Area inside the loop = net work W_net. Blue = now, dashed grey = baseline, yellow dot = piston position.
      </p>
      <canvas ref={canvasRef} style={{ width: W, height: H }} className="block mx-auto" />
    </section>
  );
};
