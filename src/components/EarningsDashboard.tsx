import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  RefreshCw,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  type AuditRunRecord,
  type LatestProfileStars,
  type WorkflowKind,
  CLICKS_PER_USDT,
  STARS_PER_CLICK,
  STARS_PER_USDT,
  aggregateMetrics,
  buildCsvExport,
  clicksToStars,
  clicksToUsdt,
  computeNewLikeRatePct,
  computeTargetEstimate,
  formatDuration,
  formatEtaHours,
  formatStars,
  formatUsdt,
  starsToUsdt,
} from '../utils/metrics';
import { RunLogsPanel } from './RunLogsPanel';

type WorkflowFilter = 'all' | WorkflowKind;
type ChartMode = 'volume' | 'rate';

interface EarningsDashboardProps {
  runs: AuditRunRecord[];
  onUpdateRuns: (next: AuditRunRecord[]) => void;
}

interface RunsApiResponse {
  fetchedAt: string;
  latestProfileStars: LatestProfileStars | null;
  runs: AuditRunRecord[];
}

const TARGET_PRESETS = [0.5, 1, 5, 10];

function statusMeta(status: AuditRunRecord['status']) {
  switch (status) {
    case 'success':
      return { label: 'Terminé', className: 'text-emerald-700', Icon: CheckCircle2 };
    case 'in_progress':
      return { label: 'En cours', className: 'text-blue-700', Icon: Clock };
    case 'queued':
      return { label: 'En file', className: 'text-slate-600', Icon: Clock };
    case 'cancelled':
      return { label: 'Annulé', className: 'text-amber-700', Icon: AlertCircle };
    case 'failure':
      return { label: 'Échec', className: 'text-red-700', Icon: XCircle };
  }
}

function formatRunDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function EarningsDashboard({
  runs,
  onUpdateRuns,
}: EarningsDashboardProps) {
  const [filter, setFilter] = useState<WorkflowFilter>('all');
  const [chartMode, setChartMode] = useState<ChartMode>('volume');
  const [targetUsdt, setTargetUsdt] = useState<number>(1);
  const [customRateEnabled, setCustomRateEnabled] = useState(false);
  const [customRate, setCustomRate] = useState<number>(120);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [livePolling, setLivePolling] = useState(true);
  const [latestProfileStars, setLatestProfileStars] = useState<LatestProfileStars | null>(null);
  const [selectedLogRunId, setSelectedLogRunId] = useState<string | null>(null);

  const runsRef = React.useRef(runs);
  runsRef.current = runs;

  const syncFromServer = useCallback(async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      const resp = await fetch('/api/github/runs', { cache: 'no-store' });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as RunsApiResponse;
      if (Array.isArray(data.runs) && data.runs.length > 0) {
        // Merge with existing verified stats if a live run lacks telemetry yet
        const prevById = new Map(runsRef.current.map((r) => [r.id, r]));
        const merged = data.runs.map((incoming) => {
          if (incoming.source === 'live_telemetry') return incoming;
          const prev = prevById.get(incoming.id);
          if (prev && prev.source === 'verified_log') {
            return {
              ...prev,
              status: incoming.status,
              completedAt: incoming.completedAt ?? prev.completedAt,
              url: incoming.url || prev.url,
            };
          }
          return incoming;
        });
        onUpdateRuns(merged);
        setSelectedLogRunId((prev) => prev ?? merged[0]?.id ?? null);
      }
      setLatestProfileStars(data.latestProfileStars ?? null);
      setLastSyncedAt(data.fetchedAt || new Date().toISOString());
    } catch {
      setSyncError('Synchronisation en direct temporairement indisponible — affichage des dernières données vérifiées.');
    } finally {
      setSyncing(false);
    }
  }, [onUpdateRuns]);

  useEffect(() => {
    void syncFromServer();
  }, [syncFromServer]);

  useEffect(() => {
    if (!livePolling) return;
    const timer = window.setInterval(() => {
      void syncFromServer();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [livePolling, syncFromServer]);

  const filteredRuns = useMemo(() => {
    const base = filter === 'all' ? runs : runs.filter((r) => r.workflow === filter);
    return [...base].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  }, [runs, filter]);

  const metrics = useMemo(() => aggregateMetrics(filteredRuns), [filteredRuns]);

  const chartRuns = useMemo(() => {
    return filteredRuns
      .filter(
        (r) =>
          r.source === 'verified_log' ||
          r.source === 'live_telemetry' ||
          r.source === 'imported_log'
      )
      .filter((r) => r.likedConfirmed > 0 || r.alreadyLiked > 0)
      .slice(0, 12)
      .reverse();
  }, [filteredRuns]);

  const hoveredRun = chartRuns.find((r) => r.id === hoveredId) ?? null;

  const effectiveRate = customRateEnabled
    ? Math.max(0, customRate)
    : metrics.clicksPerHour;

  const targetBaseClicks = latestProfileStars
    ? Math.round(latestProfileStars.value / STARS_PER_CLICK)
    : metrics.totalConfirmed;

  const targetEst = useMemo(
    () => computeTargetEstimate(targetUsdt, targetBaseClicks, effectiveRate),
    [targetUsdt, targetBaseClicks, effectiveRate]
  );

  const handleViewLogs = (runId: string) => {
    setSelectedLogRunId(runId);
    const el = document.getElementById('live-logs-panel');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleExportCsv = () => {
    const csv = buildCsvExport(filteredRuns);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `production-clics-${filter}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Chart geometry
  const svgW = 640;
  const svgH = 260;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 42;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const maxVolume = Math.max(
    40,
    ...chartRuns.map((r) => r.likedConfirmed + r.alreadyLiked)
  );
  const volStep = maxVolume <= 100 ? 25 : maxVolume <= 300 ? 50 : 100;
  const yMax = chartMode === 'volume' ? Math.ceil(maxVolume / volStep) * volStep : 100;
  const yTicks =
    chartMode === 'volume'
      ? Array.from({ length: Math.round(yMax / volStep) + 1 }, (_, i) => i * volStep)
      : [0, 25, 50, 75, 100];

  const slotW = chartRuns.length > 0 ? plotW / chartRuns.length : plotW;
  const barW = Math.min(44, Math.max(16, slotW * 0.56));

  const lastSyncStr = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  const activeRunsCount = runs.filter(
    (r) => r.status === 'in_progress' || r.status === 'queued'
  ).length;

  return (
    <div className="space-y-6">
      {/* Controls & Filters Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 self-start"
          role="group"
          aria-label="Filtrer par workflow"
        >
          {(
            [
              ['all', 'Tous'],
              ['shorts', 'Shorts'],
              ['videos', 'Feed Videos'],
            ] as [WorkflowFilter, string][]
          ).map(([key, label]) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="w-full text-xs text-slate-500 tabular-nums sm:mr-1 sm:w-auto">
            {activeRunsCount > 0
              ? `${activeRunsCount} run(s) en cours`
              : 'Aucun run actif'}
            {lastSyncStr ? ` · Synchro ${lastSyncStr}` : ''}
          </span>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRuns.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exporter CSV</span>
          </button>

          <button
            type="button"
            onClick={() => void syncFromServer()}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{syncing ? 'Actualisation…' : 'Actualiser en direct'}</span>
          </button>
        </div>
      </div>

      {syncError && (
        <div
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"
        >
          {syncError}
        </div>
      )}

      {/* 4-Column KPI Strip — includes real AFree Profile Star balance */}
      <section
        aria-label="Indicateurs de production"
        className="grid grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="border-b border-slate-200 p-5 sm:border-r lg:border-b-0">
          <div className="text-xs font-medium text-slate-500">Solde Stars (Profil AFree)</div>
          {latestProfileStars ? (
            <>
              <div className="mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums text-orange-600">
                {formatStars(latestProfileStars.value)}
              </div>
              <div className="mt-2 text-xs text-slate-500 tabular-nums">
                {formatUsdt(starsToUsdt(latestProfileStars.value), 4)} USDT
                {latestProfileStars.delta !== null
                  ? ` · Δ run #${latestProfileStars.runNumber} : ${latestProfileStars.delta >= 0 ? '+' : ''}${formatStars(latestProfileStars.delta)}`
                  : ` · Lu sur ${latestProfileStars.workflow === 'videos' ? 'Videos' : 'Shorts'} #${latestProfileStars.runNumber}`}
              </div>
            </>
          ) : (
            <>
              <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-400">
                En attente
              </div>
              <div className="mt-2 text-xs text-slate-500">
                Lecture auto du Profil activée dès le prochain cycle relancé (#40 / #3)
              </div>
            </>
          )}
        </div>

        <div className="border-b border-slate-200 p-5 lg:border-b-0 lg:border-r">
          <div className="text-xs font-medium text-slate-500">Clics J&apos;aime confirmés</div>
          <div className="mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums text-slate-900">
            {metrics.totalConfirmed.toLocaleString('fr-FR')}
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {metrics.totalAlreadyLiked.toLocaleString('fr-FR')} déjà likés · {metrics.totalProcessed.toLocaleString('fr-FR')} traités
          </div>
        </div>

        <div className="border-b border-slate-200 p-5 sm:border-b-0 sm:border-r">
          <div className="text-xs font-medium text-slate-500">Gains calculés (clics)</div>
          <div className="mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums text-emerald-700">
            {formatUsdt(metrics.totalUsdt, 4)}
            <span className="ml-1.5 text-sm font-normal text-slate-500">USDT</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {formatStars(metrics.totalStars)} stars · {STARS_PER_CLICK.toString().replace('.', ',')} / clic · {STARS_PER_USDT.toLocaleString('fr-FR')} = 1 USDT
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Cadence horaire</div>
          <div className="mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums text-slate-900">
            {metrics.clicksPerHour.toFixed(1).replace('.', ',')}
            <span className="ml-1.5 text-sm font-normal text-slate-500">clics/h</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {formatUsdt(metrics.usdtPerHour, 4)} USDT/h · proj. 24h : {formatUsdt(metrics.projected24hUsdt, 4)} USDT
          </div>
        </div>
      </section>

      {/* Main 2-Column Analytical Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Chart Panel */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Performance par run
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {chartMode === 'volume'
                  ? 'Comparaison des nouveaux clics confirmés et des vidéos déjà likées'
                  : 'Taux de nouveaux likes (%) pour détecter la saturation de la liste'}
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setChartMode('volume')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  chartMode === 'volume'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Volume
              </button>
              <button
                type="button"
                onClick={() => setChartMode('rate')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  chartMode === 'rate'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Taux neuf (%)
              </button>
            </div>
          </div>

          {chartRuns.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-14 text-center">
              <p className="text-sm font-medium text-slate-700">
                Aucun run mesuré pour ce filtre
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Les données apparaîtront automatiquement dès que la télémétrie en direct du workflow sera publiée.
              </p>
            </div>
          ) : (
            <div className="mt-4 flex-1">
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="h-auto w-full min-w-[420px]"
                  role="img"
                  aria-label="Graphique de performance des runs"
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
                          stroke="#E2E8F0"
                          strokeWidth="1"
                        />
                        <text
                          x={padL - 8}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-400 font-mono text-[10px]"
                        >
                          {chartMode === 'rate' ? `${tick}%` : tick}
                        </text>
                      </g>
                    );
                  })}

                  {chartRuns.map((run, idx) => {
                    const cx = padL + slotW * idx + slotW / 2;
                    const x = cx - barW / 2;
                    const isHovered = hoveredId === run.id;
                    const confirmedColor = run.workflow === 'videos' ? '#EA580C' : '#0F172A';

                    if (chartMode === 'volume') {
                      const alreadyH = (run.alreadyLiked / yMax) * plotH;
                      const confH = (run.likedConfirmed / yMax) * plotH;
                      const yConf = padT + plotH - confH;
                      const yAlready = yConf - alreadyH;
                      return (
                        <g
                          key={run.id}
                          onMouseEnter={() => setHoveredId(run.id)}
                          onMouseLeave={() => setHoveredId(null)}
                          onClick={() => handleViewLogs(run.id)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={padL + slotW * idx}
                            y={padT}
                            width={slotW}
                            height={plotH}
                            fill={isHovered ? '#F8FAFC' : 'transparent'}
                          />
                          {alreadyH > 0 && (
                            <rect
                              x={x}
                              y={yAlready}
                              width={barW}
                              height={alreadyH}
                              rx="2"
                              fill="#CBD5E1"
                            />
                          )}
                          {confH > 0 && (
                            <rect
                              x={x}
                              y={yConf}
                              width={barW}
                              height={confH}
                              rx="2"
                              fill={confirmedColor}
                            />
                          )}
                          <text
                            x={cx}
                            y={Math.max(padT + 10, (confH + alreadyH > 0 ? yAlready : padT + plotH) - 6)}
                            textAnchor="middle"
                            className="fill-slate-700 font-mono text-[10px] font-medium"
                          >
                            {run.likedConfirmed}
                          </text>
                          <text
                            x={cx}
                            y={svgH - 20}
                            textAnchor="middle"
                            className="fill-slate-600 font-mono text-[10px]"
                          >
                            #{run.runNumber || '?'}
                          </text>
                          <text
                            x={cx}
                            y={svgH - 7}
                            textAnchor="middle"
                            className="fill-slate-400 text-[9px]"
                          >
                            {run.workflow === 'videos' ? 'Videos' : 'Shorts'}
                          </text>
                        </g>
                      );
                    }

                    const rate = computeNewLikeRatePct(run);
                    const rateH = (rate / 100) * plotH;
                    const yRate = padT + plotH - rateH;
                    return (
                      <g
                        key={run.id}
                        onMouseEnter={() => setHoveredId(run.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onClick={() => handleViewLogs(run.id)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={padL + slotW * idx}
                          y={padT}
                          width={slotW}
                          height={plotH}
                          fill={isHovered ? '#F8FAFC' : 'transparent'}
                        />
                        <rect
                          x={x}
                          y={yRate}
                          width={barW}
                          height={rateH}
                          rx="3"
                          fill={confirmedColor}
                        />
                        <text
                          x={cx}
                          y={Math.max(padT + 10, yRate - 6)}
                          textAnchor="middle"
                          className="fill-slate-700 font-mono text-[10px] font-medium"
                        >
                          {rate.toFixed(1).replace('.', ',')}%
                        </text>
                        <text
                          x={cx}
                          y={svgH - 20}
                          textAnchor="middle"
                          className="fill-slate-600 font-mono text-[10px]"
                        >
                          #{run.runNumber || '?'}
                        </text>
                        <text
                          x={cx}
                          y={svgH - 7}
                          textAnchor="middle"
                          className="fill-slate-400 text-[9px]"
                        >
                          {run.workflow === 'videos' ? 'Videos' : 'Shorts'}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-slate-900" aria-hidden="true" />
                    Shorts confirmés
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-orange-600" aria-hidden="true" />
                    Feed Videos confirmés
                  </span>
                  {chartMode === 'volume' && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-slate-300" aria-hidden="true" />
                      Déjà likés
                    </span>
                  )}
                </div>

                {hoveredRun ? (
                  <div className="font-mono tabular-nums text-slate-900">
                    #{hoveredRun.runNumber} · {hoveredRun.likedConfirmed} conf. ({computeNewLikeRatePct(hoveredRun).toFixed(1).replace('.', ',')}%) · {formatStars(clicksToStars(hoveredRun.likedConfirmed))} stars · {formatUsdt(clicksToUsdt(hoveredRun.likedConfirmed))} USDT
                  </div>
                ) : (
                  <div className="text-slate-400">Cliquez une barre pour ouvrir son log</div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Objective / Target Calculator */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Simulateur d&apos;objectif USDT
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Basé sur {latestProfileStars ? 'le solde exact du Profil AFree' : 'les clics confirmés vérifiés'} et la cadence horaire réelle.
            </p>

            <div className="mt-4">
              <label htmlFor="target-usdt" className="block text-xs font-medium text-slate-700">
                Objectif en USDT
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="target-usdt"
                  type="number"
                  min={0.01}
                  step={0.1}
                  value={targetUsdt}
                  onChange={(e) => {
                    const val = Number.parseFloat(e.target.value);
                    setTargetUsdt(Number.isFinite(val) && val > 0 ? val : 0.01);
                  }}
                  className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  {TARGET_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTargetUsdt(preset)}
                      className={`rounded-md border px-2.5 py-1.5 font-mono text-xs tabular-nums transition-colors whitespace-nowrap ${
                        targetUsdt === preset
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {String(preset).replace('.', ',')} $
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600">Progression actuelle</span>
                <span className="font-mono font-medium tabular-nums text-slate-900">
                  {targetEst.progressPct.toFixed(2).replace('.', ',')}%
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-transform duration-200 origin-left"
                  style={{ width: `${Math.max(targetEst.progressPct > 0 ? 2 : 0, targetEst.progressPct)}%` }}
                />
              </div>
            </div>

            <dl className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Stars requises</dt>
                <dd className="font-mono font-medium tabular-nums text-slate-900">
                  {formatStars(targetEst.requiredStars)} stars
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Clics confirmés requis</dt>
                <dd className="font-mono font-medium tabular-nums text-slate-900">
                  {CLICKS_PER_USDT * targetEst.targetUsdt >= 1
                    ? targetEst.requiredClicks.toLocaleString('fr-FR')
                    : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Clics restants</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-900">
                  {targetEst.remainingClicks.toLocaleString('fr-FR')}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Temps estimé (cadence continue)</dt>
                <dd className="font-mono font-semibold tabular-nums text-emerald-700">
                  {formatEtaHours(targetEst.etaHours)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={customRateEnabled}
                onChange={(e) => setCustomRateEnabled(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              <span>Simuler une cadence personnalisée (ex. Shorts + Videos)</span>
            </label>
            {customRateEnabled && (
              <div className="mt-2.5 flex items-center gap-3">
                <input
                  type="range"
                  min={20}
                  max={600}
                  step={10}
                  value={customRate}
                  aria-label="Cadence simulée en clics par heure"
                  onChange={(e) => setCustomRate(Number(e.target.value))}
                  className="flex-1 accent-orange-600"
                />
                <span className="w-24 text-right font-mono text-xs font-medium tabular-nums text-slate-900">
                  {customRate} clics/h
                </span>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Runs History Data Table */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Historique des runs GitHub Actions
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="tabular-nums">{filteredRuns.length} run(s) affiché(s)</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Taux neuf moyen : {metrics.newLikeRatePct.toFixed(1).replace('.', ',')}%</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Confirmation : {metrics.confirmationRatePct.toFixed(0)}%</span>
              {metrics.avgOrangePct > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Preuve orange moy. : {metrics.avgOrangePct.toFixed(1).replace('.', ',')}%</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="py-2.5 pl-5 pr-3 font-medium">Run</th>
                <th className="px-3 py-2.5 font-medium">Workflow</th>
                <th className="px-3 py-2.5 font-medium">Statut</th>
                <th className="px-3 py-2.5 font-medium text-right">Confirmés</th>
                <th className="px-3 py-2.5 font-medium text-right">Déjà likés</th>
                <th className="px-3 py-2.5 font-medium text-right">Taux neuf</th>
                <th className="px-3 py-2.5 font-medium text-right">Durée active</th>
                <th className="px-3 py-2.5 font-medium text-right">Stars Profil</th>
                <th className="px-3 py-2.5 font-medium text-right">USDT (clics)</th>
                <th className="py-2.5 pl-3 pr-5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRuns.map((run) => {
                const st = statusMeta(run.status);
                const StatusIcon = st.Icon;
                const isMeasured =
                  run.source === 'verified_log' ||
                  run.source === 'live_telemetry' ||
                  run.source === 'imported_log';
                const usdt = clicksToUsdt(run.likedConfirmed);
                const newRate = computeNewLikeRatePct(run);
                const psEnd = run.profileStars?.end ?? run.profileStars?.start ?? null;

                return (
                  <tr
                    key={run.id}
                    className={`transition-colors ${
                      selectedLogRunId === run.id ? 'bg-slate-50' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3 pl-5 pr-3">
                      <div className="font-mono font-medium text-slate-900">
                        {run.runNumber > 0 ? `#${run.runNumber}` : 'Run'}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {formatRunDate(run.startedAt)}
                      </div>
                    </td>

                    <td className="px-3 py-3 text-slate-700">
                      {run.workflow === 'videos' ? 'Feed Videos' : 'Shorts'}
                    </td>

                    <td className="px-3 py-3">
                      <span className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${st.className}`}>
                        <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {st.label}
                      </span>
                    </td>

                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {isMeasured ? run.likedConfirmed.toLocaleString('fr-FR') : '—'}
                    </td>

                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600">
                      {isMeasured ? run.alreadyLiked.toLocaleString('fr-FR') : '—'}
                    </td>

                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600">
                      {isMeasured && run.likedConfirmed + run.alreadyLiked > 0
                        ? `${newRate.toFixed(1).replace('.', ',')}%`
                        : '—'}
                    </td>

                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600">
                      {run.activeBotSec > 0 ? formatDuration(run.activeBotSec) : '—'}
                    </td>

                    <td className="px-3 py-3 text-right font-mono tabular-nums text-orange-700">
                      {psEnd ? formatStars(psEnd.value) : '—'}
                    </td>

                    <td className="px-3 py-3 text-right font-mono font-medium tabular-nums text-emerald-700">
                      {isMeasured ? formatUsdt(usdt, 4) : '—'}
                    </td>

                    <td className="py-3 pl-3 pr-5 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleViewLogs(run.id)}
                          className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium underline underline-offset-2 whitespace-nowrap"
                        >
                          <Terminal className="h-3 w-3" aria-hidden="true" />
                          <span>Voir log</span>
                        </button>
                        <a
                          href={run.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Ouvrir le run #${run.runNumber} sur GitHub`}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredRuns.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-slate-500">
                    Aucun run enregistré pour ce filtre.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live & Historical Log Viewer */}
      <RunLogsPanel
        runs={filteredRuns.length > 0 ? filteredRuns : runs}
        selectedRunId={selectedLogRunId}
        onSelectRun={setSelectedLogRunId}
        livePolling={livePolling}
        onToggleLivePolling={() => setLivePolling((v) => !v)}
        lastSyncedAt={lastSyncedAt}
      />
    </div>
  );
}
