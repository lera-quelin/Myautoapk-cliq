import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileArchive,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Target,
  Terminal,
  TrendingUp,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import {
  type AuditRunRecord,
  type LatestProfileStars,
  type WorkflowKind,
  STARS_PER_CLICK,
  aggregateByTimeSlot,
  aggregateMetrics,
  buildCsvExport,
  clicksToStars,
  clicksToUsdt,
  computeGoalBreakdown,
  computeNewLikeRatePct,
  computeTargetEstimate,
  formatDateKeyLabel,
  formatDuration,
  formatEtaHours,
  formatStars,
  formatUsdt,
  getDateKey,
  isMeasuredRun,
  starsToUsdt,
} from '../utils/metrics';
import { DateSlotBreakdown } from './DateSlotBreakdown';
import { DivergingAuditChart } from './DivergingAuditChart';
import { LeraShowcaseVisual } from './LeraShowcaseVisual';
import { RunLogsPanel } from './RunLogsPanel';

type WorkflowFilter = 'all' | WorkflowKind;
type ChartMode = 'volume' | 'rate';

interface EarningsDashboardProps {
  runs: AuditRunRecord[];
  onUpdateRuns: (next: AuditRunRecord[]) => void;
  searchQuery?: string;
  livePolling: boolean;
  onToggleLivePolling: () => void;
  onDownloadZip: () => void;
  authToken: string;
  onUnauthorized?: () => void;
}

interface RunsApiResponse {
  fetchedAt: string;
  latestProfileStars: LatestProfileStars | null;
  runs: AuditRunRecord[];
}

const TARGET_PRESETS = [10, 25, 50, 100];
const DEFAULT_MONTHLY_TARGET_USDT = 50;
const TARGET_STORAGE_KEY = 'myautoapp_monthly_target_usdt_v2';

function loadSavedTargetUsdt(): number {
  try {
    const raw = window.localStorage.getItem(TARGET_STORAGE_KEY);
    if (!raw) return DEFAULT_MONTHLY_TARGET_USDT;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed >= 0.01 ? parsed : DEFAULT_MONTHLY_TARGET_USDT;
  } catch {
    return DEFAULT_MONTHLY_TARGET_USDT;
  }
}

function statusMeta(status: AuditRunRecord['status']) {
  switch (status) {
    case 'success':
      return {
        label: 'Terminé',
        className: 'text-emerald-700 dark:text-emerald-400',
        barColor: 'bg-emerald-500 dark:bg-emerald-400',
        Icon: CheckCircle2,
      };
    case 'in_progress':
      return {
        label: 'En cours',
        className: 'text-amber-600 dark:text-amber-400',
        barColor: 'bg-[#F3C644]',
        Icon: Clock,
      };
    case 'queued':
      return {
        label: 'En file',
        className: 'text-zinc-500 dark:text-slate-400',
        barColor: 'bg-zinc-400 dark:bg-slate-500',
        Icon: Clock,
      };
    case 'cancelled':
      return {
        label: 'Annulé',
        className: 'text-amber-700 dark:text-amber-300',
        barColor: 'bg-amber-400',
        Icon: AlertCircle,
      };
    case 'failure':
      return {
        label: 'Échec',
        className: 'text-red-600 dark:text-rose-400',
        barColor: 'bg-red-500 dark:bg-rose-500',
        Icon: XCircle,
      };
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

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function EarningsDashboard({
  runs,
  onUpdateRuns,
  searchQuery = '',
  livePolling,
  onToggleLivePolling,
  onDownloadZip,
  authToken,
  onUnauthorized,
}: EarningsDashboardProps) {
  const [filter, setFilter] = useState<WorkflowFilter>('all');
  const [chartMode, setChartMode] = useState<ChartMode>('volume');
  const [targetUsdt, setTargetUsdt] = useState<number>(() => loadSavedTargetUsdt());
  const [targetInputDraft, setTargetInputDraft] = useState<string>(() =>
    String(loadSavedTargetUsdt()).replace('.', ',')
  );
  const [customRateEnabled, setCustomRateEnabled] = useState(false);
  const [customRate, setCustomRate] = useState<number>(120);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [latestProfileStars, setLatestProfileStars] = useState<LatestProfileStars | null>(null);
  const [selectedLogRunId, setSelectedLogRunId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>('all');
  const [showAllRunsInTable, setShowAllRunsInTable] = useState(false);
  const [showSimulatorDrawer, setShowSimulatorDrawer] = useState(false);

  const runsRef = React.useRef(runs);
  runsRef.current = runs;

  useEffect(() => {
    try {
      window.localStorage.setItem(TARGET_STORAGE_KEY, String(targetUsdt));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [targetUsdt]);

  useEffect(() => {
    if (!showSimulatorDrawer) return;
    setTargetInputDraft(String(targetUsdt).replace('.', ','));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSimulatorDrawer(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSimulatorDrawer]);

  const applyTargetValue = useCallback((nextVal: number) => {
    const safe = Math.max(0.01, Number.isFinite(nextVal) ? Number(nextVal.toFixed(4)) : 1);
    setTargetUsdt(safe);
    setTargetInputDraft(String(safe).replace('.', ','));
  }, []);

  const syncFromServer = useCallback(async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      const resp = await fetch('/api/github/runs', {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (resp.status === 401) {
        onUnauthorized?.();
        return;
      }
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as RunsApiResponse;
      if (Array.isArray(data.runs) && data.runs.length > 0) {
        const prevById = new Map(runsRef.current.map((r) => [r.id, r]));
        const merged = data.runs.map((incoming) => {
          if (incoming.source === 'live_telemetry' || incoming.source === 'verified_log') {
            return incoming;
          }
          const prev = prevById.get(incoming.id);
          if (prev && prev.source === 'verified_log') {
            return {
              ...prev,
              status: incoming.status,
              completedAt: incoming.completedAt ?? prev.completedAt,
              url: incoming.url || prev.url,
              hasLogs: incoming.hasLogs,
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
      setSyncError('Synchronisation en direct temporairement indisponible : affichage des dernières données vérifiées.');
    } finally {
      setSyncing(false);
    }
  }, [onUpdateRuns, authToken, onUnauthorized]);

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
    const normalizedSearch = searchQuery.trim().toLowerCase();
    const base = filter === 'all' ? runs : runs.filter((r) => r.workflow === filter);
    const searched = normalizedSearch
      ? base.filter((r) => {
          const wfLabel = r.workflow === 'videos' ? 'Feed Videos' : 'Shorts';
          const haystack = `#${r.runNumber} ${r.workflow} ${wfLabel} ${r.status} ${getDateKey(r.startedAt)}`.toLowerCase();
          return haystack.includes(normalizedSearch);
        })
      : base;
    return [...searched].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  }, [runs, filter, searchQuery]);

  const metrics = useMemo(() => aggregateMetrics(filteredRuns), [filteredRuns]);

  const workflowCounts = useMemo(() => {
    let shorts = 0;
    let videos = 0;
    for (const r of filteredRuns) {
      if (!isMeasuredRun(r)) continue;
      if (r.workflow === 'videos') videos += r.likedConfirmed;
      else shorts += r.likedConfirmed;
    }
    return { shorts, videos };
  }, [filteredRuns]);

  const bestSlot = useMemo(() => {
    const slots = aggregateByTimeSlot(filteredRuns, 1);
    return [...slots].sort((a, b) => b.likedConfirmed - a.likedConfirmed)[0] ?? null;
  }, [filteredRuns]);

  const tableRuns = useMemo(() => {
    if (selectedDate === 'all') return filteredRuns;
    return filteredRuns.filter((r) => getDateKey(r.startedAt) === selectedDate);
  }, [filteredRuns, selectedDate]);

  const visibleTableRuns = useMemo(
    () => (showAllRunsInTable ? tableRuns : tableRuns.slice(0, 15)),
    [tableRuns, showAllRunsInTable]
  );

  const tableMetrics = useMemo(() => aggregateMetrics(tableRuns), [tableRuns]);

  const chartRuns = useMemo(() => {
    return filteredRuns
      .filter((r) => isMeasuredRun(r))
      .filter((r) => r.likedConfirmed > 0 || r.alreadyLiked > 0)
      .slice(0, 10)
      .reverse();
  }, [filteredRuns]);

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

  const goalBreakdown = useMemo(
    () => computeGoalBreakdown(filteredRuns, targetUsdt, new Date()),
    [filteredRuns, targetUsdt]
  );

  const paceBadge = (status: 'achieved' | 'on_track' | 'behind', context: 'month' | 'day') => {
    if (status === 'achieved') {
      return {
        label: 'Objectif atteint',
        className:
          'bg-emerald-500/15 text-emerald-700 border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25',
      };
    }
    if (status === 'on_track') {
      return {
        label: context === 'month' ? 'Dans les temps' : 'En bonne voie',
        className:
          'bg-sky-500/15 text-sky-700 border-sky-500/25 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-400/25',
      };
    }
    return {
      label: context === 'month' ? 'À accélérer' : 'À rattraper',
      className:
        'bg-amber-500/15 text-amber-800 border-amber-500/25 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/25',
    };
  };

  const dayBadge = paceBadge(goalBreakdown.todayPaceStatus, 'day');

  const formatCompactUsdt = (val: number) =>
    val >= 10 && Number.isInteger(Number(val.toFixed(2)))
      ? String(Math.round(val))
      : val >= 1
        ? formatUsdt(val, 2)
        : formatUsdt(val, 4);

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

  // Spline Chart geometry for Revenue-style overview card (compact single-glance)
  const splineW = 460;
  const splineH = 112;
  const sPadL = 14;
  const sPadR = 14;
  const sPadT = 26;
  const sPadB = 18;
  const sPlotW = splineW - sPadL - sPadR;
  const sPlotH = splineH - sPadT - sPadB;

  const splineValues = chartRuns.map((r) =>
    chartMode === 'volume' ? r.likedConfirmed : computeNewLikeRatePct(r)
  );
  const maxSplineVal = Math.max(10, ...splineValues);
  const splinePoints = chartRuns.map((run, idx) => {
    const x =
      chartRuns.length <= 1
        ? sPadL + sPlotW / 2
        : sPadL + (idx / (chartRuns.length - 1)) * sPlotW;
    const val = splineValues[idx] ?? 0;
    const y = sPadT + sPlotH - (val / maxSplineVal) * sPlotH;
    return { run, val, x, y };
  });

  const linePath = buildSmoothPath(splinePoints);
  const areaPath =
    splinePoints.length > 0
      ? `${linePath} L ${splinePoints[splinePoints.length - 1].x.toFixed(1)} ${(sPadT + sPlotH).toFixed(1)} L ${splinePoints[0].x.toFixed(1)} ${(sPadT + sPlotH).toFixed(1)} Z`
      : '';

  // Highlight hovered point or highest confirmed point cleanly
  const defaultFocusPoint =
    splinePoints.reduce<typeof splinePoints[number] | null>(
      (best, cur) => (!best || cur.val > best.val ? cur : best),
      null
    ) ?? null;
  const activePoint =
    splinePoints.find((p) => p.run.id === hoveredId) ?? defaultFocusPoint;

  // Semi-circular Gauge geometry (Project Status style)
  const gaugeR = 66;
  const gaugeCx = 90;
  const gaugeCy = 82;
  const semiCircumference = Math.PI * gaugeR;
  const progressClamped = Math.max(0, Math.min(100, targetEst.progressPct));
  const dashFilled = (progressClamped / 100) * semiCircumference;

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

  const shortsSharePct =
    metrics.totalConfirmed > 0
      ? Math.round((workflowCounts.shorts / metrics.totalConfirmed) * 100)
      : 0;
  const videosSharePct =
    metrics.totalConfirmed > 0
      ? Math.round((workflowCounts.videos / metrics.totalConfirmed) * 100)
      : 0;

  return (
    <div className="space-y-3.5">
      {/* Hero Header Row */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-[26px] font-semibold tracking-tight text-[#111113] dark:text-white leading-tight">
            Observabilité Production
          </h1>
          <p className="mt-0.5 text-[11px] sm:text-xs text-zinc-500 dark:text-slate-400 tabular-nums truncate">
            Suivi en direct de <span className="font-mono text-zinc-700 dark:text-sky-300">com.arround.afree</span> ·{' '}
            {activeRunsCount > 0 ? `${activeRunsCount} run(s) en cours` : 'Aucun run actif'}
            {lastSyncStr ? ` · Synchro ${lastSyncStr}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className="inline-flex items-center gap-0.5 rounded-full bg-[#EBEBED]/90 p-0.5 dark:border dark:border-white/[0.08] dark:bg-[#1B1F32]/90"
            role="group"
            aria-label="Filtrer par workflow"
          >
            {(
              [
                ['all', 'Tous'],
                ['shorts', 'Shorts'],
                ['videos', 'Videos'],
              ] as [WorkflowFilter, string][]
            ).map(([key, label]) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-all whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-[#111113] shadow-[0_1px_3px_rgba(17,17,19,0.08)] dark:bg-[#2C3250] dark:text-white dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                      : 'text-zinc-600 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRuns.length === 0}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#EBEBED]/90 px-3 py-1.5 text-[11px] font-medium text-[#111113] hover:bg-white hover:shadow-xs disabled:opacity-50 dark:border dark:border-white/10 dark:bg-[#1B1F32] dark:text-slate-200 dark:hover:border-violet-400/35 dark:hover:bg-[#242942] transition-all whitespace-nowrap shrink-0"
          >
            <Download className="h-3 w-3 text-zinc-600 dark:text-sky-400" aria-hidden="true" />
            <span>Exporter CSV</span>
          </button>

          <button
            type="button"
            onClick={onDownloadZip}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#EBEBED]/90 px-3 py-1.5 text-[11px] font-medium text-[#111113] hover:bg-white hover:shadow-xs dark:border dark:border-white/10 dark:bg-[#1B1F32] dark:text-slate-200 dark:hover:border-violet-400/35 dark:hover:bg-[#242942] transition-all whitespace-nowrap shrink-0"
          >
            <FileArchive className="h-3 w-3 text-zinc-600 dark:text-violet-400" aria-hidden="true" />
            <span>Exporter ZIP</span>
          </button>

          <button
            type="button"
            onClick={() => void syncFromServer()}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#111113] px-3.5 py-1.5 text-[11px] font-medium text-white shadow-[0_4px_14px_rgba(17,17,19,0.18)] hover:bg-zinc-800 disabled:opacity-60 dark:bg-gradient-to-r dark:from-violet-600 dark:to-indigo-500 dark:shadow-[0_6px_20px_-4px_rgba(139,92,246,0.55)] dark:hover:from-violet-500 dark:hover:to-indigo-400 transition-all whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{syncing ? 'Actualisation…' : 'Actualiser'}</span>
          </button>
        </div>
      </div>

      {syncError && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2 text-[11px] text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-200"
        >
          {syncError}
        </div>
      )}

      {/* Highlighted Monthly & Daily Goals Strip (strictly non-redundant) */}
      <section
        aria-label="Objectifs mensuel et journalier"
        className="grid grid-cols-1 gap-3.5 md:grid-cols-2"
      >
        {/* Objectif Mensuel — Budget en USDT */}
        <div className="rounded-[20px] border border-violet-500/20 bg-gradient-to-br from-violet-50/90 via-white to-indigo-50/60 p-4 shadow-[0_6px_26px_-8px_rgba(124,58,237,0.12)] dark:border-violet-400/25 dark:bg-[linear-gradient(145deg,#1C1D3A_0%,#15182C_65%,#221D42_100%)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_32px_-10px_rgba(124,58,237,0.28)] min-w-0 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                <Calendar className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-white truncate">
                  Objectif mensuel
                </h2>
                <p className="text-[10.5px] text-zinc-500 dark:text-slate-400 truncate tabular-nums">
                  {goalBreakdown.monthLabel} · Jour {goalBreakdown.dayOfMonth}/{goalBreakdown.daysInMonth}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSimulatorDrawer(true)}
              aria-label="Modifier l'objectif mensuel"
              title="Modifier l'objectif mensuel"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/80 text-zinc-700 hover:bg-white dark:border dark:border-white/10 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3.5 flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="font-mono text-2xl font-bold tracking-tight tabular-nums text-[#111113] dark:text-white">
                {formatCompactUsdt(goalBreakdown.monthEarnedUsdt)} $
              </span>
              <span className="font-mono text-xs font-medium tabular-nums text-zinc-500 dark:text-slate-400">
                / {formatCompactUsdt(goalBreakdown.monthlyTargetUsdt)} $
              </span>
            </div>
            <span className="font-mono text-sm font-bold tabular-nums text-violet-700 dark:text-violet-300 shrink-0">
              {goalBreakdown.monthProgressPct.toFixed(goalBreakdown.monthProgressPct < 10 ? 2 : 1).replace('.', ',')}%
            </span>
          </div>

          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-violet-500/15 dark:bg-violet-950/60">
            <div
              className="h-full rounded-full bg-gradient-to-r from-violet-600 via-fuchsia-500 to-indigo-400 dark:from-[#8B5CF6] dark:via-[#C084FC] dark:to-[#6366F1] shadow-[0_0_10px_rgba(139,92,246,0.4)] transition-all duration-300"
              style={{
                width: `${goalBreakdown.monthEarnedUsdt > 0 ? Math.max(2, goalBreakdown.monthProgressPct) : 0}%`,
              }}
            />
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-600 dark:text-slate-300">
            <span className="truncate">
              Reste {formatUsdt(goalBreakdown.monthRemainingUsdt, 2)} $
            </span>
            <span className="text-zinc-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              {goalBreakdown.daysRemainingInMonth} j restants
            </span>
          </div>
        </div>

        {/* Objectif du jour — Effort quotidien en clics */}
        <div className="rounded-[20px] border border-sky-500/20 bg-gradient-to-br from-sky-50/90 via-white to-cyan-50/60 p-4 shadow-[0_6px_26px_-8px_rgba(14,165,233,0.12)] dark:border-sky-400/25 dark:bg-[linear-gradient(145deg,#132238_0%,#14182B_65%,#14283A_100%)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_32px_-10px_rgba(56,189,248,0.24)] min-w-0 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                <Target className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-white truncate">
                  Objectif du jour
                </h2>
                <p className="text-[10.5px] text-zinc-500 dark:text-slate-400 truncate tabular-nums">
                  {formatDateKeyLabel(goalBreakdown.todayKey)} · cible {formatUsdt(goalBreakdown.dailyTargetUsdt, 2)} $/j
                </p>
              </div>
            </div>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap shrink-0 ${dayBadge.className}`}
            >
              {dayBadge.label}
            </span>
          </div>

          <div className="mt-3.5 flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="font-mono text-2xl font-bold tracking-tight tabular-nums text-[#111113] dark:text-white">
                {goalBreakdown.todayEarnedClicks.toLocaleString('fr-FR')}
              </span>
              <span className="font-mono text-xs font-medium tabular-nums text-zinc-500 dark:text-slate-400">
                / {goalBreakdown.dailyRequiredClicks.toLocaleString('fr-FR')} clics
              </span>
            </div>
            <span className="font-mono text-sm font-bold tabular-nums text-sky-700 dark:text-sky-300 shrink-0">
              {goalBreakdown.todayProgressPct.toFixed(goalBreakdown.todayProgressPct < 10 ? 2 : 1).replace('.', ',')}%
            </span>
          </div>

          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-sky-500/15 dark:bg-sky-950/60">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 via-cyan-400 to-emerald-400 dark:from-[#38BDF8] dark:via-[#22D3EE] dark:to-[#34D399] shadow-[0_0_10px_rgba(56,189,248,0.4)] transition-all duration-300"
              style={{
                width: `${goalBreakdown.todayEarnedClicks > 0 ? Math.max(2, goalBreakdown.todayProgressPct) : 0}%`,
              }}
            />
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-600 dark:text-slate-300">
            <span className="truncate">
              Cadence {effectiveRate.toFixed(1).replace('.', ',')}/h
            </span>
            <span className="text-sky-700 dark:text-sky-300 font-medium whitespace-nowrap shrink-0">
              requis {goalBreakdown.requiredClicksPerHourForDaily.toFixed(0)}/h
            </span>
          </div>
        </div>
      </section>

      {/* Signature 12-Column Asymmetric Bento Matrix */}
      <section
        aria-label="Synthèse visuelle en direct"
        className="grid grid-cols-1 gap-3.5 lg:grid-cols-12 items-stretch"
      >
        {/* Left Signature Gradient Card: Profil AFree & Exact Stars Wallet + Lera Animation */}
        <div className="lg:col-span-4 xl:col-span-3 rounded-[22px] border border-black/[0.045] bg-[linear-gradient(165deg,#DCEEFF_0%,#EDF5FB_42%,#FAF1E0_78%,#EAE2D3_100%)] p-4 shadow-[0_6px_28px_-6px_rgba(17,17,19,0.07)] dark:border-violet-400/25 dark:bg-[linear-gradient(155deg,#1F233E_0%,#181C30_52%,#262044_100%)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_14px_38px_-10px_rgba(124,58,237,0.34)] flex flex-col justify-between overflow-hidden min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-tight text-[#111113] dark:text-white">
                Solde Profil AFree
              </h2>
              <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-slate-300/85 leading-snug">
                Relevé exact en direct et conversion USDT instantanée.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void syncFromServer()}
              title="Rafraîchir le solde Profil"
              aria-label="Rafraîchir le solde Profil"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/75 text-zinc-700 hover:bg-white dark:border dark:border-white/10 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20 transition-colors"
            >
              <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>

          <div className="my-2 flex items-center justify-center">
            <LeraShowcaseVisual />
          </div>

          {/* Bottom Frosted Glass Wallet Card */}
          <div className="rounded-[16px] border border-white/80 bg-white/60 p-3 backdrop-blur-md shadow-[0_4px_20px_rgba(17,17,19,0.04)] dark:border-violet-300/15 dark:bg-[#111423]/75 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-zinc-600 dark:text-slate-400">Solde Stars vérifié</div>
                <div className="mt-0.5 font-mono text-xl font-bold tracking-tight tabular-nums text-[#111113] dark:text-white truncate">
                  {latestProfileStars ? formatStars(latestProfileStars.value) : 'En attente'}
                </div>
              </div>
              <div className="rounded-lg bg-[#F3C644] px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[#111113] shadow-xs whitespace-nowrap shrink-0">
                {latestProfileStars
                  ? `${formatUsdt(starsToUsdt(latestProfileStars.value), 4)} $`
                  : 'Sync auto'}
              </div>
            </div>

            <div className="mt-2 flex items-center gap-2 rounded-xl bg-white/55 px-2.5 py-1.5 border border-white/60 dark:border-white/[0.07] dark:bg-white/[0.05]">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-900/5 text-[#111113] dark:bg-violet-500/20 dark:text-violet-300">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
              </div>
              <div className="min-w-0 text-[10.5px] leading-tight text-zinc-600 dark:text-slate-300">
                {latestProfileStars ? (
                  <>
                    <div className="font-semibold text-[#111113] dark:text-white truncate">
                      Lu sur {latestProfileStars.workflow === 'videos' ? 'Feed Videos' : 'Shorts'} #{latestProfileStars.runNumber}
                    </div>
                    <div className="tabular-nums truncate dark:text-slate-400">
                      {latestProfileStars.delta !== null
                        ? `Variation Δ : ${latestProfileStars.delta >= 0 ? '+' : ''}${formatStars(latestProfileStars.delta)} stars`
                        : '1 clic confirmé = 0,1 star'}
                    </div>
                  </>
                ) : (
                  <div className="text-zinc-600 dark:text-slate-400 truncate">Lecture auto au prochain cycle</div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleViewLogs(selectedLogRunId ?? filteredRuns[0]?.id ?? '')}
              className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#111113] px-3 py-2 text-[11px] font-medium text-white hover:bg-zinc-800 dark:bg-gradient-to-r dark:from-violet-600 dark:to-indigo-500 dark:hover:from-violet-500 dark:hover:to-indigo-400 dark:shadow-[0_6px_18px_-4px_rgba(139,92,246,0.45)] transition-all"
            >
              <span>Ouvrir le flux live</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Right Bento Area */}
        <div className="lg:col-span-8 xl:col-span-9 grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-8 xl:grid-cols-9 min-w-0">
          {/* Card 1: Smooth Production Curve */}
          <div className="bento-card p-4 md:col-span-1 lg:col-span-5 xl:col-span-6 flex flex-col justify-between min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold tracking-tight text-[#111113] dark:text-white">
                Performance des runs
              </h2>
              <div className="flex items-center gap-1.5">
                <div className="inline-flex items-center rounded-full bg-[#F4F4F6] p-0.5 dark:border dark:border-white/10 dark:bg-[#141727]">
                  <button
                    type="button"
                    onClick={() => setChartMode('volume')}
                    className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-medium transition-all ${
                      chartMode === 'volume'
                        ? 'bg-white text-[#111113] shadow-xs dark:bg-[#2B314E] dark:text-white'
                        : 'text-zinc-500 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    Clics
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('rate')}
                    className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-medium transition-all ${
                      chartMode === 'rate'
                        ? 'bg-white text-[#111113] shadow-xs dark:bg-[#2B314E] dark:text-white'
                        : 'text-zinc-500 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    Taux %
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('slots-breakdown-panel');
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  aria-label="Voir le détail par créneau"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F4F4F6] text-zinc-700 hover:bg-[#EBEBED] dark:border dark:border-white/10 dark:bg-[#1A1E30] dark:text-slate-300 dark:hover:bg-[#252B44] transition-colors"
                >
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="text-[10.5px] text-zinc-500 dark:text-slate-400">Clics J&apos;aime confirmés</div>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-[#111113] dark:text-white">
                    {metrics.totalConfirmed.toLocaleString('fr-FR')}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    <TrendingUp className="h-3 w-3" aria-hidden="true" />
                    {metrics.newLikeRatePct.toFixed(1).replace('.', ',')}% neuf
                  </span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10.5px] text-zinc-500 dark:text-slate-400">Gains calculés (clics)</div>
                <div className="font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatUsdt(metrics.totalUsdt, 4)} USDT
                </div>
              </div>
            </div>

            {chartRuns.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-500 dark:text-slate-400">
                Aucun run mesuré pour ce filtre.
              </div>
            ) : (
              <div className="mt-2">
                <svg
                  viewBox={`0 0 ${splineW} ${splineH}`}
                  className="h-auto w-full"
                  role="img"
                  aria-label="Courbe de performance des derniers runs"
                >
                  <defs>
                    <linearGradient id="splineAreaGradLight" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#111113" stopOpacity="0.09" />
                      <stop offset="100%" stopColor="#111113" stopOpacity="0.0" />
                    </linearGradient>
                    <linearGradient id="splineAreaGradDark" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.26" />
                      <stop offset="65%" stopColor="#8B5CF6" stopOpacity="0.08" />
                      <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.0" />
                    </linearGradient>
                    <linearGradient id="splineStrokeDark" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#8B5CF6" />
                      <stop offset="55%" stopColor="#38BDF8" />
                      <stop offset="100%" stopColor="#34D399" />
                    </linearGradient>
                  </defs>

                  {areaPath && (
                    <path
                      d={areaPath}
                      className="fill-[url(#splineAreaGradLight)] dark:fill-[url(#splineAreaGradDark)]"
                    />
                  )}
                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      strokeWidth="2"
                      strokeLinecap="round"
                      className="stroke-[#111113] dark:stroke-[url(#splineStrokeDark)]"
                    />
                  )}

                  {activePoint && (
                    <g>
                      <line
                        x1={activePoint.x}
                        x2={activePoint.x}
                        y1={activePoint.y}
                        y2={sPadT + sPlotH}
                        strokeWidth="1"
                        strokeDasharray="3 3"
                        className="stroke-zinc-300 dark:stroke-violet-400/50"
                      />
                      <g
                        transform={`translate(${Math.min(splineW - 86, Math.max(4, activePoint.x - 42))}, ${Math.max(4, activePoint.y - 30)})`}
                      >
                        <rect
                          x="0"
                          y="0"
                          width="84"
                          height="22"
                          rx="7"
                          fill="#F3C644"
                        />
                        <text
                          x="42"
                          y="14.5"
                          textAnchor="middle"
                          className="fill-[#111113] font-mono text-[10px] font-semibold"
                        >
                          {`#${activePoint.run.runNumber} · ${
                            chartMode === 'volume'
                              ? `${activePoint.val}`
                              : `${activePoint.val.toFixed(1).replace('.', ',')}%`
                          }`}
                        </text>
                      </g>
                    </g>
                  )}

                  {splinePoints.map((pt) => {
                    const isFocused = activePoint?.run.id === pt.run.id;
                    return (
                      <g
                        key={pt.run.id}
                        onMouseEnter={() => setHoveredId(pt.run.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onClick={() => handleViewLogs(pt.run.id)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={pt.x - 16}
                          y={0}
                          width={32}
                          height={splineH}
                          fill="transparent"
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isFocused ? 4.5 : 3}
                          strokeWidth="1.5"
                          className={`${
                            pt.run.workflow === 'videos'
                              ? 'fill-orange-600 dark:fill-rose-400'
                              : 'fill-[#111113] dark:fill-sky-400'
                          } stroke-white dark:stroke-[#181B2C]`}
                        />
                        <text
                          x={pt.x}
                          y={splineH - 6}
                          textAnchor="middle"
                          className={`font-mono text-[9.5px] ${
                            isFocused
                              ? 'fill-[#111113] dark:fill-white font-semibold'
                              : 'fill-zinc-400 dark:fill-slate-400'
                          }`}
                        >
                          #{pt.run.runNumber}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>

          {/* Card 2: Semi-Circular Arc Gauge */}
          <div className="bento-card p-4 md:col-span-1 lg:col-span-3 xl:col-span-3 flex flex-col justify-between min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold tracking-tight text-[#111113] dark:text-white truncate">
                Solde Profil vs {formatCompactUsdt(targetUsdt)} $
              </h2>
              <button
                type="button"
                onClick={() => setShowSimulatorDrawer((v) => !v)}
                aria-label="Régler l'objectif USDT"
                aria-expanded={showSimulatorDrawer}
                aria-controls="target-settings-modal"
                title="Régler l'objectif USDT"
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
                  showSimulatorDrawer
                    ? 'bg-[#111113] text-white dark:bg-violet-600 dark:text-white ring-2 ring-violet-400/40'
                    : 'bg-[#F4F4F6] text-zinc-700 hover:bg-[#EBEBED] dark:border dark:border-white/10 dark:bg-[#1A1E30] dark:text-slate-300 dark:hover:bg-[#252B44]'
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>

            <div className="my-0.5 flex flex-col items-center">
              <svg viewBox="0 0 180 96" className="w-full max-w-[156px]" aria-hidden="true">
                <defs>
                  <linearGradient id="gaugeGoldGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#D97706" />
                    <stop offset="55%" stopColor="#F3C644" />
                    <stop offset="100%" stopColor="#FAE196" />
                  </linearGradient>
                  <linearGradient id="gaugeDarkGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#FB7185" />
                    <stop offset="50%" stopColor="#8B5CF6" />
                    <stop offset="100%" stopColor="#38BDF8" />
                  </linearGradient>
                </defs>
                <path
                  d={`M ${gaugeCx - gaugeR} ${gaugeCy} A ${gaugeR} ${gaugeR} 0 0 1 ${gaugeCx + gaugeR} ${gaugeCy}`}
                  fill="none"
                  strokeWidth="12"
                  strokeLinecap="round"
                  className="stroke-[#EFEFEF] dark:stroke-[#262B42]"
                />
                {progressClamped > 0 && (
                  <path
                    d={`M ${gaugeCx - gaugeR} ${gaugeCy} A ${gaugeR} ${gaugeR} 0 0 1 ${gaugeCx + gaugeR} ${gaugeCy}`}
                    fill="none"
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={`${dashFilled} ${semiCircumference}`}
                    className="stroke-[url(#gaugeGoldGrad)] dark:stroke-[url(#gaugeDarkGrad)]"
                  />
                )}
                <text
                  x={gaugeCx}
                  y={gaugeCy - 14}
                  textAnchor="middle"
                  className="fill-[#111113] dark:fill-white font-mono text-[20px] font-bold"
                >
                  {targetEst.progressPct.toFixed(1).replace('.', ',')}%
                </text>
                <text
                  x={gaugeCx}
                  y={gaugeCy + 4}
                  textAnchor="middle"
                  className="fill-zinc-500 dark:fill-slate-400 text-[9.5px] font-medium"
                >
                  Solde cumulé vérifié
                </text>
              </svg>
            </div>

            <div className="grid grid-cols-2 gap-x-2.5 gap-y-1 text-[10.5px] pt-1">
              <div className="flex items-center gap-1.5 text-zinc-600 dark:text-slate-400 truncate">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#D97706] dark:bg-violet-400" aria-hidden="true" />
                <span className="truncate">
                  Shorts <strong className="font-mono text-[#111113] dark:text-slate-100">({workflowCounts.shorts})</strong>
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-zinc-600 dark:text-slate-400 truncate">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#F3C644] dark:bg-sky-400" aria-hidden="true" />
                <span className="truncate">
                  Videos <strong className="font-mono text-[#111113] dark:text-slate-100">({workflowCounts.videos})</strong>
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-zinc-600 dark:text-slate-400 truncate">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#FCE194] dark:bg-rose-400" aria-hidden="true" />
                <span className="truncate">
                  Restants <strong className="font-mono text-[#111113] dark:text-slate-100">({targetEst.remainingClicks})</strong>
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-zinc-600 dark:text-slate-400 truncate">
                <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-300 dark:bg-slate-500" aria-hidden="true" />
                <span className="truncate">
                  ETA <strong className="font-mono text-[#111113] dark:text-slate-100">{formatEtaHours(targetEst.etaHours)}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Répartition des flux & Taux de performance */}
          <div className="bento-card p-4 md:col-span-1 lg:col-span-4 xl:col-span-3 flex flex-col justify-between min-w-0">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-[14px] font-semibold tracking-tight text-[#111113] dark:text-white truncate">
                    Répartition & Taux
                  </h2>
                  <p className="text-[10px] text-zinc-500 dark:text-slate-400 truncate">
                    Flux validés et taux de conversion
                  </p>
                </div>
                <span className="font-mono text-[10px] rounded-full bg-[#F4F4F6] dark:bg-white/10 px-2 py-0.5 text-zinc-600 dark:text-slate-300 tabular-nums shrink-0 font-medium">
                  {metrics.totalConfirmed.toLocaleString('fr-FR')} validés
                </span>
              </div>

              {/* Sous-section 1 : Répartition des likes validés (Shorts vs Feed) */}
              <div className="mt-3">
                <div className="flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-slate-400 mb-1.5">
                  <span>Part des likes validés</span>
                  <span className="font-mono tabular-nums">100% total</span>
                </div>

                <div className="space-y-2">
                  {/* Shorts validés */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-500 dark:bg-[#8B5CF6]" aria-hidden="true" />
                        <span className="font-medium text-zinc-700 dark:text-slate-200 truncate">Shorts validés</span>
                        <span className="text-[10px] text-zinc-600 dark:text-slate-300 font-mono">
                          ({workflowCounts.shorts.toLocaleString('fr-FR')})
                        </span>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-[#111113] dark:text-white">
                        {shortsSharePct}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-md bg-violet-500/10 dark:bg-violet-950/40">
                      <div
                        className="h-full rounded-md bg-gradient-to-r from-violet-600 to-indigo-500 dark:from-[#8B5CF6] dark:to-[#A78BFA] shadow-[0_0_8px_rgba(139,92,246,0.3)] transition-all duration-300"
                        style={{ width: `${Math.max(4, shortsSharePct)}%` }}
                      />
                    </div>
                  </div>

                  {/* Feed vidéos validés */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500 dark:bg-[#38BDF8]" aria-hidden="true" />
                        <span className="font-medium text-zinc-700 dark:text-slate-200 truncate">Feed vidéos validés</span>
                        <span className="text-[10px] text-zinc-600 dark:text-slate-300 font-mono">
                          ({workflowCounts.videos.toLocaleString('fr-FR')})
                        </span>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-[#111113] dark:text-white">
                        {videosSharePct}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-md bg-sky-500/10 dark:bg-sky-950/40">
                      <div
                        className="h-full rounded-md bg-gradient-to-r from-sky-500 to-cyan-400 dark:from-[#38BDF8] dark:to-[#06B6D4] shadow-[0_0_8px_rgba(56,189,248,0.3)] transition-all duration-300"
                        style={{ width: `${Math.max(4, videosSharePct)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Séparateur subtil */}
              <div className="my-2.5 border-t border-black/[0.05] dark:border-white/[0.08]" />

              {/* Sous-section 2 : Taux de performance globale */}
              <div>
                <div className="flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-slate-400 mb-1.5">
                  <span>Taux de performance</span>
                  <span className="font-mono tabular-nums text-[9px]">Global</span>
                </div>

                <div className="space-y-2">
                  {/* Confirmation clics (Shorts & Feed) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500 dark:bg-[#34D399]" aria-hidden="true" />
                        <span className="font-medium text-zinc-700 dark:text-slate-200 truncate">Confirmation clics</span>
                        <span className="text-[9.5px] text-emerald-600 dark:text-emerald-400 font-medium shrink-0">
                          (Shorts & Feed)
                        </span>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-[#111113] dark:text-white">
                        {metrics.confirmationRatePct.toFixed(0)}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-md bg-emerald-500/10 dark:bg-emerald-950/40">
                      <div
                        className="h-full rounded-md bg-gradient-to-r from-emerald-500 to-teal-400 dark:from-[#34D399] dark:to-[#10B981] shadow-[0_0_8px_rgba(52,211,153,0.3)] transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(6, metrics.confirmationRatePct))}%` }}
                      />
                    </div>
                  </div>

                  {/* Taux de nouveau like - Bleu saphir */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500 dark:bg-[#60A5FA]" aria-hidden="true" />
                        <span className="font-medium text-zinc-700 dark:text-slate-200 truncate">Taux de nouveau like</span>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-[#111113] dark:text-white">
                        {metrics.newLikeRatePct.toFixed(1).replace('.', ',')}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-md bg-blue-500/10 dark:bg-blue-950/40">
                      <div
                        className="h-full rounded-md bg-gradient-to-r from-blue-600 to-indigo-500 dark:from-[#60A5FA] dark:to-[#3B82F6] shadow-[0_0_8px_rgba(96,165,250,0.3)] transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(6, metrics.newLikeRatePct))}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Pied de carte avec total traité vs validé */}
            <div className="mt-2.5 pt-2 border-t border-black/[0.04] dark:border-white/[0.06] flex items-center justify-between text-[10px] text-zinc-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">{metrics.totalProcessed.toLocaleString('fr-FR')} observées</span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
                +{metrics.totalConfirmed.toLocaleString('fr-FR')} confirmées
              </span>
            </div>
          </div>

          {/* Card 4: Recent & Live Runs */}
          <div className="bento-card p-4 md:col-span-1 lg:col-span-4 xl:col-span-3 flex flex-col justify-between min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold tracking-tight text-[#111113] dark:text-white">
                Runs récents
              </h2>
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('runs-history-table');
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                aria-label="Voir tout l'historique"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F4F4F6] text-zinc-700 hover:bg-[#EBEBED] dark:border dark:border-white/10 dark:bg-[#1A1E30] dark:text-slate-300 dark:hover:bg-[#252B44] transition-colors"
              >
                <ArrowDown className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-2 space-y-1.5">
              {filteredRuns.slice(0, 4).map((run) => {
                const st = statusMeta(run.status);
                const rate = computeNewLikeRatePct(run);
                const barWidth =
                  run.status === 'in_progress'
                    ? 68
                    : Math.min(100, Math.max(18, Math.round(rate * 5 + 30)));
                return (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => handleViewLogs(run.id)}
                    className="w-full flex items-center gap-2.5 rounded-xl px-1.5 py-1 text-left hover:bg-[#F5F5F7] dark:hover:bg-white/[0.05] transition-colors"
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F6] text-[#111113] dark:border dark:border-white/10 dark:bg-[#232840] dark:text-sky-300">
                      {run.workflow === 'videos' ? (
                        <Video className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Play className="h-3 w-3" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#111113] dark:text-white truncate">
                          {run.workflow === 'videos' ? 'Feed Videos' : 'Shorts'} #{run.runNumber}
                        </span>
                        <span className="font-mono text-[10.5px] font-medium tabular-nums text-zinc-600 dark:text-slate-300 shrink-0">
                          {isMeasuredRun(run) ? `${run.likedConfirmed} clics` : st.label}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2">
                        <span className="text-[9.5px] text-zinc-400 dark:text-slate-400 truncate">
                          {formatRunDate(run.startedAt)}
                        </span>
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#EFEFEF] dark:bg-[#252A41]">
                          <div
                            className={`h-full rounded-full ${st.barColor}`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card 5: Right Mini Stack (Cadence Horaire + Meilleur Créneau) */}
          <div className="md:col-span-2 lg:col-span-8 xl:col-span-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3.5 min-w-0">
            {/* Top Mini Card: Cadence & Presets */}
            <div className="bento-card p-3.5 flex flex-col justify-between min-w-0">
              <div className="flex items-center justify-between gap-1">
                <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-white truncate">
                  Cadence réelle
                </h2>
                <button
                  type="button"
                  onClick={() => setShowSimulatorDrawer((v) => !v)}
                  aria-label="Configurer simulateur"
                  aria-expanded={showSimulatorDrawer}
                  aria-controls="target-settings-modal"
                  title="Configurer simulateur"
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                    showSimulatorDrawer
                      ? 'bg-[#111113] text-white dark:bg-violet-600 dark:text-white ring-2 ring-violet-400/40'
                      : 'bg-[#F4F4F6] text-zinc-700 hover:bg-[#EBEBED] dark:border dark:border-white/10 dark:bg-[#1A1E30] dark:text-slate-300 dark:hover:bg-[#252B44]'
                  }`}
                >
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
              <div className="my-1 font-mono text-xl font-semibold tracking-tight tabular-nums text-[#111113] dark:text-white">
                {metrics.clicksPerHour.toFixed(1).replace('.', ',')}
                <span className="ml-1 text-[11px] font-normal text-zinc-500 dark:text-slate-400">/h</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {TARGET_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyTargetValue(preset)}
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums transition-colors cursor-pointer ${
                      targetUsdt === preset
                        ? 'bg-[#111113] text-white dark:bg-violet-600 dark:text-white'
                        : 'bg-[#F4F4F6] text-zinc-600 hover:bg-[#E7E7EB] dark:bg-[#242942] dark:text-slate-300 dark:hover:bg-[#2F3555]'
                    }`}
                  >
                    {String(preset).replace('.', ',')}$
                  </button>
                ))}
              </div>
            </div>

            {/* Bottom Mini Card: Top Créneau Highlight */}
            <div className="bento-card p-3.5 flex flex-col justify-between min-w-0">
              <div className="flex items-center justify-between gap-1">
                <h2 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-white truncate">
                  Top créneau
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('slots-breakdown-panel');
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  aria-label="Ouvrir le meilleur créneau"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F4F4F6] text-zinc-700 hover:bg-[#EBEBED] dark:border dark:border-white/10 dark:bg-[#1A1E30] dark:text-slate-300 dark:hover:bg-[#252B44] transition-colors"
                >
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="flex -space-x-1.5 shrink-0">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white dark:border-[#191C2D] bg-[#111113] dark:bg-violet-600 font-mono text-[9.5px] font-semibold text-white">
                    S
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white dark:border-[#191C2D] bg-orange-600 dark:bg-rose-500 font-mono text-[9.5px] font-semibold text-white">
                    V
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white dark:border-[#191C2D] bg-[#F3C644] font-mono text-[9.5px] font-bold text-[#111113]">
                    ★
                  </span>
                </div>
                {bestSlot && (
                  <div className="max-w-full rounded-xl bg-[#F3C644] px-2.5 py-1 text-right shadow-xs shrink-0">
                    <div className="font-mono text-[10.5px] font-bold tabular-nums text-[#111113] whitespace-nowrap">
                      {bestSlot.likedConfirmed} validés
                    </div>
                    <div className="font-mono text-[9.5px] text-zinc-800 whitespace-nowrap">
                      {bestSlot.label}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Target Settings Modal (always visible in viewport on desktop, tablet & mobile) */}
      {showSimulatorDrawer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="target-modal-title"
          id="target-settings-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowSimulatorDrawer(false);
            }
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-black/[0.08] bg-white p-5 shadow-2xl dark:border-white/12 dark:bg-[#16192B]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="target-modal-title"
                  className="text-[15px] font-semibold tracking-tight text-[#111113] dark:text-white"
                >
                  Paramétrage de l&apos;objectif mensuel
                </h3>
                <p className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-slate-400">
                  L&apos;objectif journalier est calculé automatiquement selon le mois.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSimulatorDrawer(false)}
                aria-label="Fermer le paramétrage"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F4F4F6] text-zinc-600 hover:bg-[#E7E7EB] dark:border dark:border-white/10 dark:bg-[#222740] dark:text-slate-300 dark:hover:bg-[#2C3250] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Aperçu en direct */}
            <div className="mt-4 rounded-xl border border-black/[0.06] bg-[#F8F8FA] p-3.5 dark:border-white/10 dark:bg-[#111424]">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-2xl font-bold tabular-nums text-[#111113] dark:text-white">
                  {targetEst.progressPct.toFixed(1).replace('.', ',')}%
                </span>
                <span className="font-mono text-[11.5px] text-zinc-500 dark:text-slate-400 tabular-nums">
                  {formatStars(targetEst.requiredStars)} stars / mois
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-[#242942]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#D97706] via-[#F3C644] to-[#FAE196] dark:from-[#FB7185] dark:via-[#8B5CF6] dark:to-[#38BDF8] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, targetEst.progressPct))}%` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                <span>Soit {formatUsdt(goalBreakdown.dailyTargetUsdt, 2)} $ / jour</span>
                <span>{goalBreakdown.dailyRequiredClicks.toLocaleString('fr-FR')} clics/j</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums text-zinc-500 dark:text-slate-400">
                <span>{targetEst.remainingClicks.toLocaleString('fr-FR')} clics restants</span>
                <span>ETA {formatEtaHours(targetEst.etaHours)}</span>
              </div>
            </div>

            {/* Saisie objectif personnalisé */}
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="target-usdt"
                  className="text-xs font-semibold text-[#111113] dark:text-white"
                >
                  Objectif mensuel (USDT)
                </label>
                <div className="relative">
                  <input
                    id="target-usdt"
                    type="text"
                    inputMode="decimal"
                    value={targetInputDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setTargetInputDraft(raw);
                      const normalized = raw.replace(',', '.').trim();
                      const val = Number.parseFloat(normalized);
                      if (Number.isFinite(val) && val >= 0.01) {
                        setTargetUsdt(Number(val.toFixed(4)));
                      }
                    }}
                    onBlur={() => {
                      const normalized = targetInputDraft.replace(',', '.').trim();
                      const val = Number.parseFloat(normalized);
                      applyTargetValue(Number.isFinite(val) && val >= 0.01 ? val : targetUsdt);
                    }}
                    className="w-28 rounded-full border border-zinc-200 bg-[#F5F5F6] px-3 py-1.5 pr-7 text-right font-mono text-xs font-semibold tabular-nums text-[#111113] focus:border-violet-500 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-[#141727] dark:text-white dark:focus:border-violet-400 dark:focus:bg-[#1E233B]"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-zinc-400 dark:text-slate-400">
                    $
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {TARGET_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyTargetValue(preset)}
                    className={`rounded-full px-3 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors cursor-pointer ${
                      targetUsdt === preset
                        ? 'bg-[#111113] text-white dark:bg-violet-600 dark:text-white'
                        : 'bg-[#F4F4F6] text-zinc-600 hover:bg-[#E7E7EB] dark:bg-[#242942] dark:text-slate-300 dark:hover:bg-[#2F3555]'
                    }`}
                  >
                    {String(preset).replace('.', ',')} $
                  </button>
                ))}
              </div>
            </div>

            <div className="my-4 border-t border-black/[0.06] dark:border-white/10" />

            {/* Cadence simulée */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-slate-200 cursor-pointer min-w-0">
                  <input
                    type="checkbox"
                    checked={customRateEnabled}
                    onChange={(e) => setCustomRateEnabled(e.target.checked)}
                    className="h-4 w-4 shrink-0 rounded border-zinc-300 accent-[#111113] dark:border-slate-600 dark:bg-[#141727] dark:accent-violet-500"
                  />
                  <span className="truncate">Cadence simulée</span>
                </label>
                <span className="font-mono text-[11px] text-zinc-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                  {customRateEnabled
                    ? `${customRate} clics/h`
                    : `${metrics.clicksPerHour.toFixed(1).replace('.', ',')} clics/h (réelle)`}
                </span>
              </div>

              {customRateEnabled && (
                <div className="flex items-center gap-3 pt-1">
                  <span className="font-mono text-[10px] text-zinc-400 dark:text-slate-500">20</span>
                  <input
                    type="range"
                    min={20}
                    max={600}
                    step={10}
                    value={customRate}
                    aria-label="Cadence simulée en clics par heure"
                    onChange={(e) => setCustomRate(Number(e.target.value))}
                    className="w-full accent-[#111113] dark:accent-violet-500"
                  />
                  <span className="font-mono text-[10px] text-zinc-400 dark:text-slate-500">600</span>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="mt-5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  applyTargetValue(DEFAULT_MONTHLY_TARGET_USDT);
                  setCustomRateEnabled(false);
                }}
                className="rounded-full px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-[#F4F4F6] dark:text-slate-300 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                Réinitialiser ({DEFAULT_MONTHLY_TARGET_USDT} $)
              </button>
              <button
                type="button"
                onClick={() => {
                  const normalized = targetInputDraft.replace(',', '.').trim();
                  const val = Number.parseFloat(normalized);
                  if (Number.isFinite(val) && val >= 0.01) {
                    applyTargetValue(val);
                  }
                  setShowSimulatorDrawer(false);
                }}
                className="rounded-full bg-[#111113] px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-violet-600 dark:hover:bg-violet-500 transition-colors cursor-pointer"
              >
                Valider
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Diverging Histogram Chart (Confirmed Likes + vs Already Liked -) */}
      <DivergingAuditChart runs={filteredRuns} onViewLogs={handleViewLogs} />

      {/* Breakdown by Date & Time Slot (Créneaux) */}
      <div id="slots-breakdown-panel">
        <DateSlotBreakdown
          runs={filteredRuns}
          selectedDate={selectedDate}
          onSelectDate={(nextDate) => {
            setSelectedDate(nextDate);
            setShowAllRunsInTable(false);
          }}
          onViewLogs={handleViewLogs}
        />
      </div>

      {/* Runs History Data Table */}
      <section id="runs-history-table" className="bento-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.05] dark:border-white/[0.07] px-4 py-3">
          <div>
            <h2 className="text-[14px] font-semibold tracking-tight text-[#111113] dark:text-white">
              Historique des runs GitHub Actions
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500 dark:text-slate-400">
              <span className="tabular-nums">
                {visibleTableRuns.length === tableRuns.length
                  ? `${tableRuns.length} run(s) affiché(s)`
                  : `${visibleTableRuns.length} sur ${tableRuns.length} run(s)`}
              </span>
              {selectedDate !== 'all' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#111113] dark:text-white font-medium">
                    Date : {formatDateKeyLabel(selectedDate)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate('all');
                      setShowAllRunsInTable(false);
                    }}
                    className="text-[#111113] dark:text-sky-300 font-medium underline underline-offset-2"
                  >
                    Tout afficher
                  </button>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Taux neuf moyen : {tableMetrics.newLikeRatePct.toFixed(1).replace('.', ',')}%
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Confirmation : {tableMetrics.confirmationRatePct.toFixed(0)}%
              </span>
              {tableMetrics.avgOrangePct > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Preuve orange moy. : {tableMetrics.avgOrangePct.toFixed(1).replace('.', ',')}%
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-[11px]">
            <thead>
              <tr className="border-b border-black/[0.05] bg-[#F8F8FA] text-zinc-500 dark:border-white/[0.07] dark:bg-[#141727] dark:text-slate-400">
                <th className="py-2 pl-4 pr-2.5 font-medium">Run</th>
                <th className="px-2.5 py-2 font-medium">Workflow</th>
                <th className="px-2.5 py-2 font-medium">Statut</th>
                <th className="px-2.5 py-2 font-medium text-right">Confirmés</th>
                <th className="px-2.5 py-2 font-medium text-right">Déjà likés</th>
                <th className="px-2.5 py-2 font-medium text-right">Taux neuf</th>
                <th className="px-2.5 py-2 font-medium text-right">Durée active</th>
                <th className="px-2.5 py-2 font-medium text-right">Stars Profil</th>
                <th className="px-2.5 py-2 font-medium text-right">USDT (clics)</th>
                <th className="py-2 pl-2.5 pr-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.06]">
              {visibleTableRuns.map((run) => {
                const st = statusMeta(run.status);
                const StatusIcon = st.Icon;
                const isMeasured = isMeasuredRun(run);
                const usdt = clicksToUsdt(run.likedConfirmed);
                const newRate = computeNewLikeRatePct(run);
                const psEnd = run.profileStars?.end ?? run.profileStars?.start ?? null;

                return (
                  <tr
                    key={run.id}
                    className={`transition-colors ${
                      selectedLogRunId === run.id
                        ? 'bg-amber-50/40 dark:bg-violet-500/15'
                        : 'hover:bg-[#FAFAFB] dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <td className="py-2 pl-4 pr-2.5">
                      <div className="font-mono font-semibold text-[#111113] dark:text-white">
                        {run.runNumber > 0 ? `#${run.runNumber}` : 'Run'}
                      </div>
                      <div className="text-[10px] text-zinc-400 dark:text-slate-400 font-mono tabular-nums">
                        {formatRunDate(run.startedAt)}
                      </div>
                    </td>

                    <td className="px-2.5 py-2 text-zinc-700 dark:text-slate-300 whitespace-nowrap">
                      {run.workflow === 'videos' ? 'Feed Videos' : 'Shorts'}
                    </td>

                    <td className="px-2.5 py-2">
                      <span className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${st.className}`}>
                        <StatusIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {st.label}
                      </span>
                    </td>

                    <td className="px-2.5 py-2 text-right font-mono font-semibold tabular-nums text-[#111113] dark:text-white">
                      {isMeasured ? run.likedConfirmed.toLocaleString('fr-FR') : (
                        <span className="text-zinc-400 dark:text-slate-500 font-normal">--</span>
                      )}
                    </td>

                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                      {isMeasured ? run.alreadyLiked.toLocaleString('fr-FR') : (
                        <span className="text-zinc-400 dark:text-slate-500">--</span>
                      )}
                    </td>

                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                      {isMeasured && run.likedConfirmed + run.alreadyLiked > 0
                        ? `${newRate.toFixed(1).replace('.', ',')}%`
                        : <span className="text-zinc-400 dark:text-slate-500">--</span>}
                    </td>

                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300">
                      {run.activeBotSec > 0 ? formatDuration(run.activeBotSec) : (
                        <span className="text-zinc-400 dark:text-slate-500">--</span>
                      )}
                    </td>

                    <td className="px-2.5 py-2 text-right font-mono tabular-nums text-amber-600 dark:text-[#F3C644]">
                      {psEnd ? formatStars(psEnd.value) : (
                        <span className="text-zinc-400 dark:text-slate-500">--</span>
                      )}
                    </td>

                    <td className="px-2.5 py-2 text-right font-mono font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                      {isMeasured ? formatUsdt(usdt, 4) : (
                        <span className="text-zinc-400 dark:text-slate-500 font-normal">--</span>
                      )}
                    </td>

                    <td className="py-2 pl-2.5 pr-4 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleViewLogs(run.id)}
                          className="inline-flex items-center gap-1 text-zinc-700 hover:text-[#111113] dark:text-sky-300 dark:hover:text-white font-medium underline underline-offset-2 whitespace-nowrap"
                        >
                          <Terminal className="h-3 w-3 text-zinc-500 dark:text-sky-400" aria-hidden="true" />
                          <span>Voir log</span>
                        </button>
                        <a
                          href={run.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Ouvrir le run #${run.runNumber} sur GitHub`}
                          className="rounded-full p-1 text-zinc-400 hover:bg-[#F4F4F6] hover:text-[#111113] dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white transition-colors"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {visibleTableRuns.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-6 py-10 text-center text-zinc-500 dark:text-slate-400">
                    Aucun run enregistré pour ce filtre.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {tableRuns.length > 15 && (
          <div className="flex items-center justify-between border-t border-black/[0.05] bg-[#F8F8FA] px-6 py-3 text-xs dark:border-white/[0.07] dark:bg-[#141727]">
            <span className="text-zinc-500 dark:text-slate-400 font-mono tabular-nums">
              Affichage de {visibleTableRuns.length} sur {tableRuns.length} runs
            </span>
            <button
              type="button"
              onClick={() => setShowAllRunsInTable((v) => !v)}
              className="rounded-full bg-white px-3 py-1 font-medium text-[#111113] shadow-xs hover:bg-zinc-50 dark:border dark:border-white/10 dark:bg-[#232842] dark:text-white dark:hover:bg-[#2E3454] transition-colors"
            >
              {showAllRunsInTable
                ? 'Réduire à 15 runs'
                : `Afficher les ${tableRuns.length} runs`}
            </button>
          </div>
        )}
      </section>

      {/* Live & Historical Log Viewer */}
      <RunLogsPanel
        runs={filteredRuns.length > 0 ? filteredRuns : runs}
        selectedRunId={selectedLogRunId}
        onSelectRun={setSelectedLogRunId}
        livePolling={livePolling}
        onToggleLivePolling={onToggleLivePolling}
        lastSyncedAt={lastSyncedAt}
        authToken={authToken}
        onUnauthorized={onUnauthorized}
      />
    </div>
  );
}
