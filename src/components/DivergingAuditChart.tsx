import React, { useMemo, useState } from 'react';
import { BarChart3, Terminal } from 'lucide-react';
import {
  type AuditRunRecord,
  type DivergingBarPoint,
  type DivergingViewMode,
  buildDivergingHistogramData,
  clicksToStars,
  clicksToUsdt,
  formatStars,
  formatUsdt,
} from '../utils/metrics';

interface DivergingAuditChartProps {
  runs: AuditRunRecord[];
  onViewLogs: (runId: string) => void;
}

type ScaleMode = 'adapted' | 'linear';

function computeNiceAxisMax(rawMax: number): number {
  const safe = Math.max(5, rawMax);
  const magnitude = Math.pow(10, Math.floor(Math.log10(safe)));
  const normalized = safe / magnitude;
  let niceNorm = 10;
  if (normalized <= 1) niceNorm = 1;
  else if (normalized <= 1.2) niceNorm = 1.2;
  else if (normalized <= 1.5) niceNorm = 1.5;
  else if (normalized <= 2) niceNorm = 2;
  else if (normalized <= 2.5) niceNorm = 2.5;
  else if (normalized <= 3) niceNorm = 3;
  else if (normalized <= 4) niceNorm = 4;
  else if (normalized <= 5) niceNorm = 5;
  else if (normalized <= 6) niceNorm = 6;
  else if (normalized <= 8) niceNorm = 8;
  return Math.ceil(niceNorm * magnitude);
}

export function DivergingAuditChart({ runs, onViewLogs }: DivergingAuditChartProps) {
  const [viewMode, setViewMode] = useState<DivergingViewMode>('by_run');
  const [slotHours, setSlotHours] = useState<1 | 2>(1);
  const [scaleMode, setScaleMode] = useState<ScaleMode>('adapted');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const items: DivergingBarPoint[] = useMemo(
    () =>
      buildDivergingHistogramData(runs, viewMode, {
        slotHours,
        maxRuns: 16,
      }),
    [runs, viewMode, slotHours]
  );

  const summary = useMemo(() => {
    let sumPos = 0;
    let sumNeg = 0;
    for (const item of items) {
      sumPos += item.positive;
      sumNeg += item.negative;
    }
    const denom = sumPos + sumNeg;
    const avgRate = denom > 0 ? Number(((sumPos / denom) * 100).toFixed(1)) : 0;
    return { sumPos, sumNeg, avgRate };
  }, [items]);

  const activeItem = useMemo(() => {
    if (items.length === 0) return null;
    if (hoveredKey) {
      const found = items.find((i) => i.key === hoveredKey);
      if (found) return found;
    }
    // Par défaut, mettre en avant le point avec le plus de nouveaux likes confirmés
    return items.reduce<DivergingBarPoint | null>(
      (best, cur) => (!best || cur.positive > best.positive ? cur : best),
      null
    );
  }, [items, hoveredKey]);

  // Géométrie SVG compacte du diagramme en barres divergentes
  const svgW = 860;
  const svgH = 224;
  const padL = 48;
  const padR = 16;
  const yTop = 20;
  const yBottom = 176;
  const plotW = svgW - padL - padR;

  const rawMaxPos = Math.max(10, ...items.map((i) => i.positive));
  const rawMaxNeg = Math.max(10, ...items.map((i) => i.negative));

  const yZero = scaleMode === 'linear' ? (yTop + yBottom) / 2 : yTop + 64;
  const posPlotH = yZero - yTop;
  const negPlotH = yBottom - yZero;

  const axisMaxPos =
    scaleMode === 'linear'
      ? computeNiceAxisMax(Math.max(rawMaxPos, rawMaxNeg))
      : computeNiceAxisMax(rawMaxPos);
  const axisMaxNeg =
    scaleMode === 'linear' ? axisMaxPos : computeNiceAxisMax(rawMaxNeg);

  const posTicks = [axisMaxPos, Math.round(axisMaxPos / 2)];
  const negTicks = [Math.round(axisMaxNeg / 2), axisMaxNeg];

  const colCount = Math.max(1, items.length);
  const slotW = plotW / colCount;
  const barW = Math.min(34, Math.max(10, slotW * 0.5));

  return (
    <section
      aria-label="Diagramme en barres divergentes des likes"
      className="bento-card p-4 min-w-0"
    >
      {/* En-tête et sélecteurs */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F4F4F6] text-[#111113] dark:border dark:border-violet-400/20 dark:bg-[#222740] dark:text-sky-300">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold tracking-tight text-[#111113] dark:text-white">
              Histogramme divergent : Nouveaux validés (+) vs Déjà likés
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-slate-400 tabular-nums">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                +{summary.sumPos.toLocaleString('fr-FR')} confirmés
              </span>
              <span aria-hidden="true"> · </span>
              <span className="font-semibold text-rose-600 dark:text-rose-400">
                {summary.sumNeg.toLocaleString('fr-FR')} déjà likés
              </span>
              <span aria-hidden="true"> · </span>
              <span className="font-medium text-zinc-700 dark:text-slate-200">
                {(summary.sumPos + summary.sumNeg).toLocaleString('fr-FR')} observés
              </span>
              <span aria-hidden="true"> · </span>
              <span>
                Taux neuf {summary.avgRate.toFixed(1).replace('.', ',')}%
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Switch principal : Par run vs Par créneau */}
          <div
            className="inline-flex items-center rounded-full bg-[#F4F4F6] p-1 dark:border dark:border-white/10 dark:bg-[#141727]"
            role="group"
            aria-label="Mode d'affichage du diagramme divergent"
          >
            <button
              type="button"
              onClick={() => setViewMode('by_run')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                viewMode === 'by_run'
                  ? 'bg-white text-[#111113] shadow-xs dark:bg-[#2C3250] dark:text-white'
                  : 'text-zinc-600 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Par run
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by_slot')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                viewMode === 'by_slot'
                  ? 'bg-white text-[#111113] shadow-xs dark:bg-[#2C3250] dark:text-white'
                  : 'text-zinc-600 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Par créneau
            </button>
          </div>

          {/* Pas horaire (visible en mode Par créneau) */}
          {viewMode === 'by_slot' && (
            <div
              className="inline-flex items-center rounded-full bg-[#F4F4F6] p-1 dark:border dark:border-white/10 dark:bg-[#141727]"
              role="group"
              aria-label="Durée du créneau"
            >
              <button
                type="button"
                onClick={() => setSlotHours(1)}
                className={`rounded-full px-2.5 py-1.5 font-mono text-[11px] font-medium transition-all whitespace-nowrap shrink-0 ${
                  slotHours === 1
                    ? 'bg-white text-[#111113] shadow-xs dark:bg-[#2C3250] dark:text-white'
                    : 'text-zinc-600 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                1h
              </button>
              <button
                type="button"
                onClick={() => setSlotHours(2)}
                className={`rounded-full px-2.5 py-1.5 font-mono text-[11px] font-medium transition-all whitespace-nowrap shrink-0 ${
                  slotHours === 2
                    ? 'bg-white text-[#111113] shadow-xs dark:bg-[#2C3250] dark:text-white'
                    : 'text-zinc-600 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                2h
              </button>
            </div>
          )}

          {/* Switch d'échelle : Adaptée vs 1:1 */}
          <div
            className="inline-flex items-center rounded-full bg-[#F4F4F6] p-1 dark:border dark:border-white/10 dark:bg-[#141727]"
            role="group"
            aria-label="Échelle de comparaison"
          >
            <button
              type="button"
              onClick={() => setScaleMode('adapted')}
              title="Adapte l'axe supérieur pour distinguer facilement les nouveaux likes"
              className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition-all whitespace-nowrap shrink-0 ${
                scaleMode === 'adapted'
                  ? 'bg-[#111113] text-white shadow-xs dark:bg-violet-600 dark:text-white'
                  : 'text-zinc-600 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Adaptée
            </button>
            <button
              type="button"
              onClick={() => setScaleMode('linear')}
              title="Même échelle pixel pour positif et négatif (1:1)"
              className={`rounded-full px-3 py-1.5 font-mono text-[11px] font-medium transition-all whitespace-nowrap shrink-0 ${
                scaleMode === 'linear'
                  ? 'bg-[#111113] text-white shadow-xs dark:bg-violet-600 dark:text-white'
                  : 'text-zinc-600 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              1:1
            </button>
          </div>
        </div>
      </div>

      {/* Corps du graphique SVG */}
      {items.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-[#F8F8FA] py-8 text-center text-xs text-zinc-500 dark:bg-[#141727] dark:text-slate-400">
          Aucune donnée mesurée disponible pour ce filtre.
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="h-auto w-full min-w-[540px]"
            role="img"
            aria-label="Diagramme en barres divergentes comparant nouveaux likes confirmés et déjà likés"
          >
            {/* Lignes de repère positives (+) */}
            {posTicks.map((tick) => {
              const y = yZero - (tick / axisMaxPos) * posPlotH;
              return (
                <g key={`pos-${tick}`}>
                  <line
                    x1={padL}
                    x2={svgW - padR}
                    y1={y}
                    y2={y}
                    strokeDasharray="3 3"
                    className="stroke-[#ECECEF] dark:stroke-white/[0.08]"
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-emerald-700 dark:fill-emerald-400 font-mono text-[10px] font-medium"
                  >
                    +{tick}
                  </text>
                </g>
              );
            })}

            {/* Lignes de repère négatives (-) */}
            {negTicks.map((tick) => {
              const y = yZero + (tick / axisMaxNeg) * negPlotH;
              return (
                <g key={`neg-${tick}`}>
                  <line
                    x1={padL}
                    x2={svgW - padR}
                    y1={y}
                    y2={y}
                    strokeDasharray="3 3"
                    className="stroke-[#ECECEF] dark:stroke-white/[0.08]"
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-rose-600 dark:fill-rose-400 font-mono text-[10px] font-medium"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Axe central zéro (0) */}
            <line
              x1={padL}
              x2={svgW - padR}
              y1={yZero}
              y2={yZero}
              strokeWidth="1.25"
              className="stroke-[#111113] dark:stroke-slate-300"
            />
            <text
              x={padL - 8}
              y={yZero + 3.5}
              textAnchor="end"
              className="fill-[#111113] dark:fill-slate-100 font-mono text-[10px] font-bold"
            >
              0
            </text>

            {/* Colonnes divergentes */}
            {items.map((item, idx) => {
              const cx = padL + idx * slotW + slotW / 2;
              const bx = cx - barW / 2;
              const isHovered = activeItem?.key === item.key;

              const posH =
                item.positive > 0
                  ? Math.max(4, (item.positive / axisMaxPos) * posPlotH)
                  : 0;
              const negH =
                item.negative > 0
                  ? Math.max(4, (item.negative / axisMaxNeg) * negPlotH)
                  : 0;

              const yPosBar = yZero - posH;
              const yNegBarEnd = yZero + negH;

              return (
                <g
                  key={item.key}
                  onMouseEnter={() => setHoveredKey(item.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() => {
                    if (item.runId) onViewLogs(item.runId);
                  }}
                  className={item.runId ? 'cursor-pointer' : 'cursor-default'}
                >
                  {/* Zone de survol élargie */}
                  <rect
                    x={padL + idx * slotW}
                    y={yTop - 16}
                    width={slotW}
                    height={svgH - (yTop - 16)}
                    rx="8"
                    className={
                      isHovered
                        ? 'fill-[#F4F4F6] opacity-65 dark:fill-white/[0.06] dark:opacity-100'
                        : 'fill-transparent'
                    }
                  />

                  {/* Barre positive (+) : Nouveaux clics J'aime confirmés */}
                  {posH > 0 && (
                    <>
                      <path
                        d={`M ${bx} ${yZero} L ${bx} ${yPosBar + 4} Q ${bx} ${yPosBar} ${bx + 4} ${yPosBar} L ${bx + barW - 4} ${yPosBar} Q ${bx + barW} ${yPosBar} ${bx + barW} ${yPosBar + 4} L ${bx + barW} ${yZero} Z`}
                        fill={isHovered ? '#059669' : '#10B981'}
                      />
                      <text
                        x={cx}
                        y={yPosBar - 4}
                        textAnchor="middle"
                        className={`font-mono text-[9.5px] tabular-nums ${
                          isHovered
                            ? 'fill-emerald-800 dark:fill-emerald-300 font-bold'
                            : 'fill-emerald-700 dark:fill-emerald-400 font-semibold'
                        }`}
                      >
                        +{item.positive}
                      </text>
                    </>
                  )}

                  {/* Barre négative : Déjà likés */}
                  {negH > 0 && (
                    <>
                      <path
                        d={`M ${bx} ${yZero} L ${bx} ${yNegBarEnd - 3} Q ${bx} ${yNegBarEnd} ${bx + 3} ${yNegBarEnd} L ${bx + barW - 3} ${yNegBarEnd} Q ${bx + barW} ${yNegBarEnd} ${bx + barW} ${yNegBarEnd - 3} L ${bx + barW} ${yZero} Z`}
                        fill={isHovered ? '#FB7185' : '#FDA4AF'}
                        className={isHovered ? 'dark:fill-rose-400' : 'dark:fill-rose-400/80'}
                      />
                      <text
                        x={cx}
                        y={yNegBarEnd + 10.5}
                        textAnchor="middle"
                        className={`font-mono text-[9.5px] tabular-nums ${
                          isHovered
                            ? 'fill-rose-700 dark:fill-rose-300 font-bold'
                            : 'fill-rose-600 dark:fill-rose-400 font-medium'
                        }`}
                      >
                        {item.negative}
                      </text>
                    </>
                  )}

                  {/* Étiquettes de l'axe X en bas */}
                  <text
                    x={cx}
                    y={203}
                    textAnchor="middle"
                    className={`font-mono text-[10px] ${
                      isHovered
                        ? 'fill-[#111113] dark:fill-white font-bold'
                        : 'fill-[#111113] dark:fill-slate-200 font-medium'
                    }`}
                  >
                    {item.label}
                  </text>
                  <text
                    x={cx}
                    y={215}
                    textAnchor="middle"
                    className={`font-mono text-[8.5px] ${
                      item.workflow === 'videos'
                        ? 'fill-orange-600 dark:fill-sky-400 font-semibold'
                        : 'fill-zinc-400 dark:fill-slate-400'
                    }`}
                  >
                    {item.subLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* Légende + Bandeau de détail au survol */}
      <div className="mt-2.5 flex flex-col gap-2 border-t border-black/[0.05] dark:border-white/[0.07] pt-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#10B981]" aria-hidden="true" />
            <span>Nouveaux validés (+)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#FDA4AF] dark:bg-rose-400/85" aria-hidden="true" />
            <span>Déjà likés</span>
          </span>
          <span className="text-[10.5px] text-zinc-400 dark:text-slate-500">
            {scaleMode === 'adapted'
              ? 'Échelle adaptée par demi-axe'
              : 'Échelle symétrique 1:1'}
          </span>
        </div>

        {activeItem && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-full bg-[#F8F8FA] px-3 py-1 text-[11px] dark:border dark:border-white/10 dark:bg-[#141727]">
            <span className="font-semibold text-[#111113] dark:text-white">{activeItem.fullLabel}</span>
            <span aria-hidden="true" className="text-zinc-300 dark:text-slate-600">
              ·
            </span>
            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              +{activeItem.positive}
            </span>
            <span className="font-mono font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
              {activeItem.negative} déjà likés
            </span>
            <span aria-hidden="true" className="text-zinc-300 dark:text-slate-600">
              ·
            </span>
            <span className="font-mono font-medium text-zinc-700 dark:text-slate-200 tabular-nums">
              {(activeItem.positive + activeItem.negative).toLocaleString('fr-FR')} vus
            </span>
            <span aria-hidden="true" className="text-zinc-300 dark:text-slate-600">
              ·
            </span>
            <span className="font-mono text-zinc-600 dark:text-slate-300 tabular-nums">
              {activeItem.newRatePct.toFixed(1).replace('.', ',')}% neuf
            </span>
            <span aria-hidden="true" className="text-zinc-300 dark:text-slate-600">
              ·
            </span>
            <span className="font-mono text-amber-600 dark:text-[#F3C644] tabular-nums">
              {formatStars(clicksToStars(activeItem.positive))} ★ ({formatUsdt(clicksToUsdt(activeItem.positive), 4)} $)
            </span>
            {activeItem.runId && (
              <button
                type="button"
                onClick={() => onViewLogs(activeItem.runId!)}
                className="ml-0.5 inline-flex items-center gap-1 font-medium text-[#111113] underline underline-offset-2 hover:text-zinc-700 dark:text-sky-300 dark:hover:text-white"
              >
                <Terminal className="h-3 w-3" aria-hidden="true" />
                <span>Log</span>
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
