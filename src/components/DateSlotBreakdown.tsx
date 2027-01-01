import React, { useMemo, useState } from 'react';
import { Calendar, ChevronDown, ChevronRight, Clock, ExternalLink, Terminal } from 'lucide-react';
import {
  type AuditRunRecord,
  aggregateByDate,
  aggregateByTimeSlot,
  clicksToStars,
  clicksToUsdt,
  formatDateKeyLabel,
  formatDuration,
  formatRunSlotWindow,
  formatStars,
  formatUsdt,
  getDateKey,
  isMeasuredRun,
} from '../utils/metrics';

type BreakdownViewMode = 'slot_1h' | 'slot_2h' | 'by_date';

interface DateSlotBreakdownProps {
  runs: AuditRunRecord[];
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
  onViewLogs: (runId: string) => void;
}

export function DateSlotBreakdown({
  runs,
  selectedDate,
  onSelectDate,
  onViewLogs,
}: DateSlotBreakdownProps) {
  const [viewMode, setViewMode] = useState<BreakdownViewMode>('slot_1h');
  const [hideEmptySlots, setHideEmptySlots] = useState(true);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState<number | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const dailyRowsAll = useMemo(() => aggregateByDate(runs), [runs]);

  const effectiveSelectedDate = useMemo(() => {
    if (selectedDate === 'all') return 'all';
    return dailyRowsAll.some((d) => d.dateKey === selectedDate) ? selectedDate : 'all';
  }, [dailyRowsAll, selectedDate]);

  const scopedRuns = useMemo(() => {
    if (effectiveSelectedDate === 'all') return runs;
    return runs.filter((r) => getDateKey(r.startedAt) === effectiveSelectedDate);
  }, [runs, effectiveSelectedDate]);

  const slotHours: 1 | 2 = viewMode === 'slot_2h' ? 2 : 1;
  const slotRows = useMemo(
    () => aggregateByTimeSlot(scopedRuns, slotHours),
    [scopedRuns, slotHours]
  );

  const displayedSlotRows = useMemo(() => {
    if (!hideEmptySlots) return slotRows;
    return slotRows.filter((s) => s.runCount > 0 || s.likedConfirmed > 0);
  }, [slotRows, hideEmptySlots]);

  const activeSlot = useMemo(() => {
    if (selectedSlotIndex !== null) {
      const found = slotRows.find((s) => s.slotIndex === selectedSlotIndex);
      if (found && found.runCount > 0) return found;
    }
    const withConfirmed = [...slotRows].reverse().find((s) => s.likedConfirmed > 0);
    return withConfirmed ?? [...slotRows].reverse().find((s) => s.runCount > 0) ?? null;
  }, [slotRows, selectedSlotIndex]);

  const activeDateDetail = useMemo(() => {
    if (effectiveSelectedDate !== 'all') {
      return dailyRowsAll.find((d) => d.dateKey === effectiveSelectedDate) ?? null;
    }
    return dailyRowsAll[0] ?? null;
  }, [dailyRowsAll, effectiveSelectedDate]);

  const scopedConfirmedTotal = useMemo(
    () =>
      scopedRuns.reduce(
        (sum, r) => sum + (isMeasuredRun(r) ? Math.max(0, r.likedConfirmed) : 0),
        0
      ),
    [scopedRuns]
  );
  const scopedStarsTotal = clicksToStars(scopedConfirmedTotal);
  const scopedUsdtTotal = clicksToUsdt(scopedConfirmedTotal);

  const chartItems = useMemo(() => {
    if (viewMode === 'by_date') {
      return [...dailyRowsAll]
        .slice(0, 14)
        .reverse()
        .map((d) => ({
          key: d.dateKey,
          label: d.shortDateLabel.slice(0, 5),
          fullLabel: d.dateLabel,
          shorts: d.shortsConfirmed,
          videos: d.videosConfirmed,
          total: d.likedConfirmed,
          runCount: d.runCount,
          onClick: () => {
            onSelectDate(d.dateKey);
            setViewMode('slot_1h');
            setSelectedSlotIndex(null);
          },
          isSelected: effectiveSelectedDate === d.dateKey,
        }));
    }

    return slotRows.map((s) => ({
      key: `slot-${s.slotIndex}`,
      label: slotHours === 1 ? `${String(s.startHour).padStart(2, '0')}h` : `${String(s.startHour).padStart(2, '0')}-${String(s.endHour === 24 ? 0 : s.endHour).padStart(2, '0')}`,
      fullLabel: s.label,
      shorts: s.shortsConfirmed,
      videos: s.videosConfirmed,
      total: s.likedConfirmed,
      runCount: s.runCount,
      onClick: () => {
        if (s.runCount > 0) {
          setSelectedSlotIndex(s.slotIndex);
        }
      },
      isSelected: activeSlot?.slotIndex === s.slotIndex,
    }));
  }, [viewMode, dailyRowsAll, slotRows, slotHours, effectiveSelectedDate, activeSlot, onSelectDate]);

  const hoveredItem = chartItems.find((i) => i.key === hoveredKey) ?? null;

  const svgW = 760;
  const svgH = 148;
  const padL = 34;
  const padR = 10;
  const padT = 16;
  const padB = 26;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const maxVal = Math.max(10, ...chartItems.map((i) => i.total));
  const step = maxVal <= 20 ? 5 : maxVal <= 60 ? 15 : maxVal <= 140 ? 25 : 50;
  const yMax = Math.ceil(maxVal / step) * step;
  const yTicks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, idx) => idx * step);
  const slotW = chartItems.length > 0 ? plotW / chartItems.length : plotW;
  const barW = Math.min(26, Math.max(10, slotW * 0.54));

  return (
    <section
      aria-label="Détails par date et par créneau horaire"
      className="bento-card overflow-hidden min-w-0"
    >
      {/* Section Header & Controls */}
      <div className="flex flex-col gap-2.5 border-b border-black/[0.05] px-4 py-3 dark:border-white/[0.07] lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold tracking-tight text-[#111113] dark:text-white">
            Détails des clics J&apos;aime validés par date et par créneau
          </h2>
          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-slate-400 tabular-nums">
            {effectiveSelectedDate === 'all'
              ? `${dailyRowsAll.length} journée(s) · ${scopedRuns.length} run(s)`
              : `${formatDateKeyLabel(effectiveSelectedDate, true)} · ${scopedRuns.length} run(s)`}{' '}
            ·{' '}
            <span className="font-semibold text-[#111113] dark:text-white">
              {scopedConfirmedTotal.toLocaleString('fr-FR')} validés
            </span>{' '}
            ({formatStars(scopedStarsTotal)} stars · {formatUsdt(scopedUsdtTotal, 4)} USDT)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex items-center">
            <Calendar
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-zinc-400 dark:text-slate-400"
              aria-hidden="true"
            />
            <select
              aria-label="Filtrer par date"
              value={effectiveSelectedDate}
              onChange={(e) => {
                onSelectDate(e.target.value);
                setSelectedSlotIndex(null);
              }}
              className="rounded-full border border-black/[0.06] bg-[#F5F5F7] py-1.5 pl-8 pr-7 text-xs font-medium text-[#111113] hover:bg-white focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#1A1E30] dark:text-slate-100 dark:hover:bg-[#232840] dark:focus:bg-[#232840]"
            >
              <option value="all">Toutes les dates ({dailyRowsAll.length})</option>
              {dailyRowsAll.map((d) => (
                <option key={d.dateKey} value={d.dateKey}>
                  {d.shortDateLabel} : {d.likedConfirmed} validés ({d.runCount} runs)
                </option>
              ))}
            </select>
          </div>

          <div
            className="inline-flex items-center gap-0.5 rounded-full bg-[#F4F4F6] p-0.5 dark:border dark:border-white/10 dark:bg-[#141727]"
            role="group"
            aria-label="Regroupement des clics validés"
          >
            {(
              [
                ['slot_1h', 'Créneaux 1h'],
                ['slot_2h', 'Créneaux 2h'],
                ['by_date', 'Par date'],
              ] as [BreakdownViewMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                  viewMode === mode
                    ? 'bg-white text-[#111113] shadow-[0_1px_2px_rgba(17,17,19,0.07)] dark:bg-[#2C3250] dark:text-white'
                    : 'text-zinc-600 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Date Selector Bar */}
      {dailyRowsAll.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-black/[0.04] bg-[#F9F9FB] px-4 py-2 dark:border-white/[0.07] dark:bg-[#141727]">
          <button
            type="button"
            onClick={() => {
              onSelectDate('all');
              setSelectedSlotIndex(null);
            }}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-all whitespace-nowrap shrink-0 tabular-nums ${
              effectiveSelectedDate === 'all'
                ? 'bg-[#111113] text-white shadow-xs dark:bg-violet-600 dark:text-white'
                : 'bg-white text-zinc-700 border border-black/[0.06] hover:bg-zinc-50 dark:border-white/10 dark:bg-[#1E2338] dark:text-slate-300 dark:hover:bg-[#272D47] dark:hover:text-white'
            }`}
          >
            Toutes ({dailyRowsAll.reduce((s, d) => s + d.likedConfirmed, 0)})
          </button>
          {dailyRowsAll.map((d) => {
            const active = effectiveSelectedDate === d.dateKey;
            return (
              <button
                key={d.dateKey}
                type="button"
                onClick={() => {
                  onSelectDate(d.dateKey);
                  setSelectedSlotIndex(null);
                }}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-all whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'bg-[#111113] text-white shadow-xs dark:bg-violet-600 dark:text-white'
                    : 'bg-white text-zinc-700 border border-black/[0.06] hover:bg-zinc-50 dark:border-white/10 dark:bg-[#1E2338] dark:text-slate-300 dark:hover:bg-[#272D47] dark:hover:text-white'
                }`}
              >
                {d.shortDateLabel} · {d.likedConfirmed} validés
              </button>
            );
          })}
        </div>
      )}

      {/* Visual Chart */}
      <div className="px-4 pt-3 pb-2">
        {chartItems.length === 0 ? (
          <div className="py-6 text-center text-xs text-zinc-500 dark:text-slate-400">
            Aucun clic confirmé disponible pour cette sélection.
          </div>
        ) : (
          <>
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="h-auto w-full min-w-[520px]"
                role="img"
                aria-label={
                  viewMode === 'by_date'
                    ? 'Graphique des clics confirmés par date'
                    : 'Graphique des clics confirmés par créneau horaire'
                }
              >
                {yTicks.map((tick) => {
                  const y = padT + plotH - (tick / yMax) * plotH;
                  return (
                    <g key={tick}>
                      <line
                        x1={padL}
                        x2={svgW - padR}
                        y1={y}
                        y2={y}
                        strokeWidth="1"
                        strokeDasharray={tick === 0 ? undefined : '2 3'}
                        className={
                          tick === 0
                            ? 'stroke-zinc-300 dark:stroke-slate-400/40'
                            : 'stroke-[#ECECEF] dark:stroke-white/[0.07]'
                        }
                      />
                      <text
                        x={padL - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-zinc-400 dark:fill-slate-400 font-mono text-[10px]"
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}

                {chartItems.map((item, idx) => {
                  const cx = padL + slotW * idx + slotW / 2;
                  const x = cx - barW / 2;
                  const shortsH = (item.shorts / yMax) * plotH;
                  const videosH = (item.videos / yMax) * plotH;
                  const yShorts = padT + plotH - shortsH;
                  const yVideos = yShorts - videosH;
                  const isHovered = hoveredKey === item.key;

                  return (
                    <g
                      key={item.key}
                      onMouseEnter={() => setHoveredKey(item.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                      onClick={item.onClick}
                      className={item.runCount > 0 ? 'cursor-pointer' : 'cursor-default'}
                    >
                      <rect
                        x={padL + slotW * idx}
                        y={padT}
                        width={slotW}
                        height={plotH}
                        rx="6"
                        className={
                          item.isSelected
                            ? 'fill-[#FFF8E3] dark:fill-violet-500/15'
                            : isHovered
                              ? 'fill-[#F5F5F7] dark:fill-white/[0.06]'
                              : 'fill-transparent'
                        }
                      />
                      {shortsH > 0 && (
                        <rect
                          x={x}
                          y={yShorts}
                          width={barW}
                          height={shortsH}
                          rx="3"
                          className="fill-[#111113] dark:fill-[#8B5CF6]"
                        />
                      )}
                      {videosH > 0 && (
                        <rect
                          x={x}
                          y={yVideos}
                          width={barW}
                          height={videosH}
                          rx="3"
                          className="fill-[#F3C644] dark:fill-[#38BDF8]"
                        />
                      )}
                      {item.total > 0 && (
                        <text
                          x={cx}
                          y={Math.max(padT + 8, yVideos - 4)}
                          textAnchor="middle"
                          className="fill-zinc-700 dark:fill-slate-100 font-mono text-[9px] font-medium"
                        >
                          {item.total}
                        </text>
                      )}
                      <text
                        x={cx}
                        y={svgH - 8}
                        textAnchor="middle"
                        className={`font-mono text-[9px] ${
                          item.isSelected
                            ? 'fill-[#D97706] dark:fill-[#F3C644] font-semibold'
                            : item.runCount > 0
                              ? 'fill-zinc-600 dark:fill-slate-300'
                              : 'fill-zinc-300 dark:fill-slate-600'
                        }`}
                      >
                        {item.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.04] dark:border-white/[0.07] pt-2 text-[11px] text-zinc-600 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#111113] dark:bg-[#8B5CF6]" aria-hidden="true" />
                  Shorts validés
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#F3C644] dark:bg-[#38BDF8]" aria-hidden="true" />
                  Feed Videos validés
                </span>
              </div>

              {hoveredItem ? (
                <div className="font-mono tabular-nums text-[#111113] dark:text-white">
                  {hoveredItem.fullLabel} · {hoveredItem.total} validés ({hoveredItem.shorts} Shorts / {hoveredItem.videos} Videos) · {formatStars(clicksToStars(hoveredItem.total))} stars · {formatUsdt(clicksToUsdt(hoveredItem.total))} USDT
                </div>
              ) : (
                <div className="text-zinc-400 dark:text-slate-500">
                  {viewMode === 'by_date'
                    ? 'Cliquez une journée pour voir ses créneaux horaires'
                    : 'Cliquez un créneau pour détailler les runs associés'}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Structured Breakdown Table */}
      {viewMode === 'by_date' ? (
        <div className="border-t border-black/[0.05] dark:border-white/[0.07] overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-black/[0.05] bg-[#F8F8FA] text-zinc-500 dark:border-white/[0.07] dark:bg-[#141727] dark:text-slate-400">
                <th className="py-3 pl-6 pr-3 font-medium">Date</th>
                <th className="px-3 py-3 font-medium text-right">Runs</th>
                <th className="px-3 py-3 font-medium text-right">Shorts validés</th>
                <th className="px-3 py-3 font-medium text-right">Videos validés</th>
                <th className="px-3 py-3 font-medium text-right">Total validés</th>
                <th className="px-3 py-3 font-medium text-right">Déjà likés</th>
                <th className="px-3 py-3 font-medium text-right">Taux neuf</th>
                <th className="px-3 py-3 font-medium text-right">Cadence</th>
                <th className="px-3 py-3 font-medium text-right">Stars</th>
                <th className="px-3 py-3 font-medium text-right">USDT</th>
                <th className="py-3 pl-3 pr-6 font-medium text-right">Détail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.06]">
              {dailyRowsAll.map((row) => {
                const selected = effectiveSelectedDate === row.dateKey;
                return (
                  <tr
                    key={row.dateKey}
                    className={
                      selected
                        ? 'bg-amber-50/45 dark:bg-violet-500/15'
                        : 'hover:bg-[#FAFAFB] dark:hover:bg-white/[0.03]'
                    }
                  >
                    <td className="py-3 pl-6 pr-3 font-medium text-[#111113] dark:text-white whitespace-nowrap">
                      {row.dateLabel}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300 whitespace-nowrap">
                      {row.runCount}{' '}
                      <span className="text-zinc-400 dark:text-slate-500">
                        ({row.shortsRuns}S / {row.videosRuns}V)
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-800 dark:text-violet-300">
                      {row.shortsConfirmed.toLocaleString('fr-FR')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-600 dark:text-sky-300">
                      {row.videosConfirmed.toLocaleString('fr-FR')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-[#111113] dark:text-white">
                      {row.likedConfirmed.toLocaleString('fr-FR')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                      {row.alreadyLiked.toLocaleString('fr-FR')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                      {row.likedConfirmed + row.alreadyLiked > 0
                        ? `${row.newLikeRatePct.toFixed(1).replace('.', ',')}%`
                        : <span className="text-zinc-400 dark:text-slate-500">--</span>}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                      {row.clicksPerHour > 0 ? `${row.clicksPerHour.toFixed(1).replace('.', ',')}/h` : (
                        <span className="text-zinc-400 dark:text-slate-500">--</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-800 dark:text-[#F3C644]">
                      {formatStars(row.stars)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatUsdt(row.usdt, 4)}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectDate(row.dateKey);
                          setViewMode('slot_1h');
                          setSelectedSlotIndex(null);
                        }}
                        className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-[#111113] dark:text-sky-300 dark:hover:text-white underline underline-offset-2 whitespace-nowrap"
                      >
                        <Clock className="h-3 w-3 text-zinc-500 dark:text-sky-400" aria-hidden="true" />
                        <span>Voir créneaux</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.05] bg-[#F8F8FA] px-4 py-2 text-[11px] dark:border-white/[0.07] dark:bg-[#141727]">
            <span className="font-medium text-zinc-700 dark:text-slate-200 tabular-nums">
              Créneaux horaires ({slotRows.filter((s) => s.runCount > 0).length} actif(s) sur{' '}
              {slotRows.length})
            </span>
            <label className="inline-flex items-center gap-2 text-zinc-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={hideEmptySlots}
                onChange={(e) => setHideEmptySlots(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-300 text-[#111113] focus:ring-[#111113] dark:border-slate-600 dark:bg-[#141727] dark:accent-violet-500"
              />
              <span>Masquer les créneaux sans run</span>
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-t border-b border-black/[0.05] bg-[#F8F8FA] text-zinc-500 dark:border-white/[0.07] dark:bg-[#141727] dark:text-slate-400">
                  <th className="py-2 pl-4 pr-2.5 font-medium">Créneau</th>
                  <th className="px-2.5 py-2 font-medium text-right">Runs</th>
                  <th className="px-2.5 py-2 font-medium text-right">Shorts validés</th>
                  <th className="px-2.5 py-2 font-medium text-right">Videos validés</th>
                  <th className="px-2.5 py-2 font-medium text-right">Total validés</th>
                  <th className="px-2.5 py-2 font-medium text-right">Déjà likés</th>
                  <th className="px-2.5 py-2 font-medium text-right">Taux neuf</th>
                  <th className="px-2.5 py-2 font-medium text-right">Durée active</th>
                  <th className="px-2.5 py-2 font-medium text-right">Stars</th>
                  <th className="px-2.5 py-2 font-medium text-right">USDT</th>
                  <th className="py-2 pl-2.5 pr-4 font-medium text-right">Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.06]">
                {displayedSlotRows.map((slot) => {
                  const isOpen = activeSlot?.slotIndex === slot.slotIndex;
                  return (
                    <tr
                      key={slot.slotIndex}
                      className={
                        isOpen
                          ? 'bg-amber-50/45 dark:bg-violet-500/15'
                          : 'hover:bg-[#FAFAFB] dark:hover:bg-white/[0.03]'
                      }
                    >
                      <td className="py-2.5 pl-6 pr-3 font-mono font-medium text-[#111113] dark:text-white whitespace-nowrap">
                        {slot.label}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300 whitespace-nowrap">
                        {slot.runCount > 0 ? (
                          <>
                            {slot.runCount}{' '}
                            <span className="text-zinc-400 dark:text-slate-500">
                              ({slot.shortsRuns}S / {slot.videosRuns}V)
                            </span>
                          </>
                        ) : (
                          '0'
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-800 dark:text-violet-300">
                        {slot.runCount > 0 ? slot.shortsConfirmed.toLocaleString('fr-FR') : (
                          <span className="text-zinc-400 dark:text-slate-500">--</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-600 dark:text-sky-300">
                        {slot.runCount > 0 ? slot.videosConfirmed.toLocaleString('fr-FR') : (
                          <span className="text-zinc-400 dark:text-slate-500">--</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[#111113] dark:text-white">
                        {slot.runCount > 0 ? slot.likedConfirmed.toLocaleString('fr-FR') : (
                          <span className="text-zinc-400 dark:text-slate-500 font-normal">--</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                        {slot.runCount > 0 ? slot.alreadyLiked.toLocaleString('fr-FR') : (
                          <span className="text-zinc-400 dark:text-slate-500">--</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                        {slot.likedConfirmed + slot.alreadyLiked > 0
                          ? `${slot.newLikeRatePct.toFixed(1).replace('.', ',')}%`
                          : <span className="text-zinc-400 dark:text-slate-500">--</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                        {slot.activeBotSec > 0 ? formatDuration(slot.activeBotSec) : (
                          <span className="text-zinc-400 dark:text-slate-500">--</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-800 dark:text-[#F3C644]">
                        {slot.runCount > 0 ? formatStars(slot.stars) : (
                          <span className="text-zinc-400 dark:text-slate-500">--</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                        {slot.runCount > 0 ? formatUsdt(slot.usdt, 4) : (
                          <span className="text-zinc-400 dark:text-slate-500 font-normal">--</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 pr-6 text-right">
                        {slot.runCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => setSelectedSlotIndex(slot.slotIndex)}
                            className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${
                              isOpen
                                ? 'text-amber-700 dark:text-[#F3C644]'
                                : 'text-zinc-700 hover:text-[#111113] dark:text-slate-300 dark:hover:text-white'
                            }`}
                          >
                            {isOpen ? (
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{isOpen ? 'Affiché' : 'Détailler'}</span>
                          </button>
                        ) : (
                          <span className="text-zinc-300 dark:text-slate-600">--</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {displayedSlotRows.length === 0 && (
                  <tr>
                    <td colSpan={11} className="px-6 py-8 text-center text-zinc-500 dark:text-slate-400">
                      Aucun créneau actif pour cette journée.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Inline Drilldown of Exact Runs in the Selected Créneau */}
          {activeSlot && activeSlot.runs.length > 0 && (
            <div className="border-t border-black/[0.05] bg-[#F8F8FA] px-6 py-4 dark:border-white/[0.07] dark:bg-[#131625]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#111113] dark:text-white tabular-nums">
                  Détail du créneau {activeSlot.label}
                  {effectiveSelectedDate !== 'all'
                    ? ` · ${formatDateKeyLabel(effectiveSelectedDate)}`
                    : activeDateDetail
                      ? ` · ${activeSlot.runs.length} run(s)`
                      : ''}
                </div>
                <div className="font-mono text-xs text-zinc-600 dark:text-slate-300 tabular-nums">
                  {activeSlot.likedConfirmed.toLocaleString('fr-FR')} validés ·{' '}
                  {formatStars(activeSlot.stars)} stars · {formatUsdt(activeSlot.usdt, 4)} USDT
                </div>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[700px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/[0.06] text-zinc-500 dark:border-white/[0.08] dark:text-slate-400">
                      <th className="py-2 pr-3 font-medium">Date et heure exacte</th>
                      <th className="px-3 py-2 font-medium">Run</th>
                      <th className="px-3 py-2 font-medium">Workflow</th>
                      <th className="px-3 py-2 font-medium text-right">J&apos;aime validés</th>
                      <th className="px-3 py-2 font-medium text-right">Déjà likés</th>
                      <th className="px-3 py-2 font-medium text-right">Orange moy.</th>
                      <th className="px-3 py-2 font-medium text-right">Stars</th>
                      <th className="px-3 py-2 font-medium text-right">USDT</th>
                      <th className="py-2 pl-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.06]">
                    {activeSlot.runs.map((run) => {
                      const measured = isMeasuredRun(run);
                      return (
                        <tr key={run.id} className="hover:bg-white/80 dark:hover:bg-white/[0.04]">
                          <td className="py-2 pr-3 font-mono tabular-nums text-zinc-700 dark:text-slate-300 whitespace-nowrap">
                            {formatDateKeyLabel(getDateKey(run.startedAt))} · {formatRunSlotWindow(run)}
                          </td>
                          <td className="px-3 py-2 font-mono font-semibold text-[#111113] dark:text-white whitespace-nowrap">
                            #{run.runNumber}
                            {run.status === 'in_progress' && (
                              <span className="ml-1.5 text-amber-600 dark:text-amber-400">(Live)</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-zinc-700 dark:text-slate-300 whitespace-nowrap">
                            {run.workflow === 'videos' ? 'Feed Videos' : 'Shorts'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-[#111113] dark:text-white">
                            {measured ? run.likedConfirmed.toLocaleString('fr-FR') : (
                              <span className="text-zinc-400 dark:text-slate-500 font-normal">--</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                            {measured ? run.alreadyLiked.toLocaleString('fr-FR') : (
                              <span className="text-zinc-400 dark:text-slate-500">--</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                            {run.avgOrangePct > 0 ? `${run.avgOrangePct.toFixed(1).replace('.', ',')}%` : (
                              <span className="text-zinc-400 dark:text-slate-500">--</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-800 dark:text-[#F3C644]">
                            {measured ? formatStars(clicksToStars(run.likedConfirmed)) : (
                              <span className="text-zinc-400 dark:text-slate-500">--</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                            {measured ? formatUsdt(clicksToUsdt(run.likedConfirmed), 4) : (
                              <span className="text-zinc-400 dark:text-slate-500 font-normal">--</span>
                            )}
                          </td>
                          <td className="py-2 pl-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onViewLogs(run.id)}
                                className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-[#111113] dark:text-sky-300 dark:hover:text-white underline underline-offset-2 whitespace-nowrap"
                              >
                                <Terminal className="h-3 w-3 text-zinc-500 dark:text-sky-400" aria-hidden="true" />
                                <span>Voir log</span>
                              </button>
                              <a
                                href={run.url}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Ouvrir le run #${run.runNumber} sur GitHub`}
                                className="rounded-full p-0.5 text-zinc-400 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white"
                              >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
