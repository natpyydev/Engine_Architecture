import React, { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import { EngineParams, CylinderMaterialId, getTotalDisplacementL } from '../engine/engineParams';
import { CYLINDER_MATERIAL_ORDER, CYLINDER_MATERIALS } from '../engine/cylinderMaterials';
import { getWallThermalState } from '../engine/thermodynamics';

interface MaterialCompareModalProps {
  params: EngineParams;
  rpm: number;
  onSelect: (id: CylinderMaterialId) => void;
  onClose: () => void;
}

/** Side-by-side comparison of every cylinder material at the current live heat input and displacement. */
export const MaterialCompareModal: React.FC<MaterialCompareModalProps> = ({ params, rpm, onSelect, onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rows = useMemo(
    () =>
      CYLINDER_MATERIAL_ORDER.map((id) => ({
        spec: CYLINDER_MATERIALS[id],
        wall: getWallThermalState({ ...params, material: id }),
      })),
    [params]
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Compare cylinder materials"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90vh] overflow-auto rounded-xl border border-line-strong bg-panel text-fg shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-line">
          <div>
            <h2 className="text-sm font-bold">Cylinder material comparison</h2>
            <p className="text-[11px] text-fg-muted font-mono">
              {rpm.toFixed(0)} rpm · Q_in {params.heatInputPct.toFixed(0)}% · {getTotalDisplacementL(params).toFixed(2)} L · click a row to select
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison"
            className="shrink-0 p-1.5 rounded-lg border border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover transition"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px] tabular-nums">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wide text-fg-muted border-b border-line">
                <th className="px-3 py-2 font-semibold">Material</th>
                <th className="px-3 py-2 font-semibold text-right">k (W/m·K)</th>
                <th className="px-3 py-2 font-semibold text-right">T_max (K)</th>
                <th className="px-3 py-2 font-semibold text-right">T_wall (K)</th>
                <th className="px-3 py-2 font-semibold text-right">Margin (K)</th>
                <th className="px-3 py-2 font-semibold text-right">ΔL (mm)</th>
                <th className="px-3 py-2 font-semibold text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ spec, wall }) => {
                const safe = wall.marginK >= 0;
                const selected = spec.id === params.material;
                return (
                  <tr
                    key={spec.id}
                    tabIndex={0}
                    onClick={() => onSelect(spec.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelect(spec.id);
                      }
                    }}
                    aria-selected={selected}
                    className={`cursor-pointer border-b border-line transition hover:bg-raised-hover focus:outline-none focus:bg-raised-hover ${selected ? 'bg-raised' : ''}`}
                  >
                    <td className="px-3 py-2 font-semibold whitespace-nowrap">
                      {spec.label}
                      {selected && <span className="ml-1.5 text-[10px] text-accent">● current</span>}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{spec.conductivityWmK}</td>
                    <td className="px-3 py-2 text-right font-mono">{spec.maxServiceTempK}</td>
                    <td className="px-3 py-2 text-right font-mono">{wall.wallTempK.toFixed(0)}</td>
                    <td className={`px-3 py-2 text-right font-mono font-bold ${safe ? 'text-good' : 'text-bad'}`}>
                      {safe ? '+' : ''}
                      {wall.marginK.toFixed(0)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{wall.boreGrowthMm.toFixed(3)}</td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border ${
                          safe ? 'bg-good/15 border-good text-good' : 'bg-bad/15 border-bad text-bad'
                        }`}
                      >
                        {safe ? 'SAFE' : 'OVERHEAT'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-2.5 text-[11px] text-fg-muted font-mono">
          T_wall = T_gas,eff − q″/h_g · Margin = T_max − T_wall · ΔL = α·L₀·(T_wall − 298 K), L₀ = bore
        </p>
      </div>
    </div>
  );
};
