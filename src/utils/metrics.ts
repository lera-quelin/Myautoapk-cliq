export type WorkflowKind = 'shorts' | 'videos';

export type RunStatus = 'success' | 'cancelled' | 'failure' | 'in_progress' | 'queued';

export interface ProfileStarSnapshot {
  value: number;
  raw_text: string;
  source: string;
  captured_at: string;
}

export interface RunProfileStars {
  start: ProfileStarSnapshot | null;
  end: ProfileStarSnapshot | null;
  delta: number | null;
}

export interface LatestProfileStars {
  value: number;
  rawText: string;
  source: string;
  capturedAt: string;
  stage: 'start' | 'end';
  runNumber: number;
  workflow: WorkflowKind;
  delta: number | null;
  startValue: number | null;
}

export interface AuditRunRecord {
  id: string;
  runNumber: number;
  workflow: WorkflowKind;
  name: string;
  status: RunStatus;
  startedAt: string;
  completedAt: string | null;
  updatedAt?: string;
  durationSec: number;
  activeBotSec: number;
  likedConfirmed: number;
  alreadyLiked: number;
  likedUnconfirmed: number;
  processed: number;
  proofCaptures: number;
  errors: number;
  avgOrangePct: number;
  url: string;
  source: 'verified_log' | 'live_telemetry' | 'imported_log' | 'github_live';
  hasLogs?: boolean;
  profileStars?: RunProfileStars | null;
  note?: string;
}

export const STARS_PER_CLICK = 0.1;
export const STARS_PER_USDT = 1000;
export const USDT_PER_CLICK = STARS_PER_CLICK / STARS_PER_USDT; // 0.0001
export const CLICKS_PER_USDT = STARS_PER_USDT / STARS_PER_CLICK; // 10000

export const GITHUB_REPO_OWNER = 'lera-quelin';
export const GITHUB_REPO_NAME = 'Myautoapk-cliq';

/**
 * Données réelles vérifiées à partir des journaux GitHub Actions
 * de lera-quelin/Myautoapk-cliq (2026-12-31).
 */
export const INITIAL_VERIFIED_RUNS: AuditRunRecord[] = [
  {
    id: '52957312697',
    runNumber: 38,
    workflow: 'shorts',
    name: 'Daily APK Shorts Videos Audit',
    status: 'success',
    startedAt: '2026-12-31T11:35:00Z',
    completedAt: '2026-12-31T12:18:21Z',
    durationSec: 2601,
    activeBotSec: 2404,
    likedConfirmed: 18,
    alreadyLiked: 227,
    likedUnconfirmed: 0,
    processed: 245,
    proofCaptures: 245,
    errors: 0,
    avgOrangePct: 73.7,
    url: 'https://github.com/lera-quelin/Myautoapk-cliq/actions/runs/52957312697',
    source: 'verified_log',
    hasLogs: true,
  },
  {
    id: '52951211482',
    runNumber: 37,
    workflow: 'shorts',
    name: 'Daily APK Shorts Videos Audit',
    status: 'success',
    startedAt: '2026-12-31T10:51:00Z',
    completedAt: '2026-12-31T11:34:57Z',
    durationSec: 2637,
    activeBotSec: 2389,
    likedConfirmed: 22,
    alreadyLiked: 181,
    likedUnconfirmed: 0,
    processed: 203,
    proofCaptures: 203,
    errors: 0,
    avgOrangePct: 74.1,
    url: 'https://github.com/lera-quelin/Myautoapk-cliq/actions/runs/52951211482',
    source: 'verified_log',
    hasLogs: true,
  },
  {
    id: '52945081397',
    runNumber: 36,
    workflow: 'shorts',
    name: 'Daily APK Shorts Videos Audit',
    status: 'success',
    startedAt: '2026-12-31T10:06:51Z',
    completedAt: '2026-12-31T10:50:48Z',
    durationSec: 2637,
    activeBotSec: 2406,
    likedConfirmed: 40,
    alreadyLiked: 144,
    likedUnconfirmed: 0,
    processed: 184,
    proofCaptures: 184,
    errors: 0,
    avgOrangePct: 74.1,
    url: 'https://github.com/lera-quelin/Myautoapk-cliq/actions/runs/52945081397',
    source: 'verified_log',
  },
  {
    id: '52939023586',
    runNumber: 35,
    workflow: 'shorts',
    name: 'Daily APK Shorts Videos Audit',
    status: 'success',
    startedAt: '2026-12-31T09:23:20Z',
    completedAt: '2026-12-31T10:06:44Z',
    durationSec: 2604,
    activeBotSec: 2411,
    likedConfirmed: 96,
    alreadyLiked: 136,
    likedUnconfirmed: 0,
    processed: 232,
    proofCaptures: 232,
    errors: 0,
    avgOrangePct: 73.9,
    url: 'https://github.com/lera-quelin/Myautoapk-cliq/actions/runs/52939023586',
    source: 'verified_log',
  },
  {
    id: '52956177839',
    runNumber: 1,
    workflow: 'videos',
    name: 'Daily APK Feed Videos Audit',
    status: 'cancelled',
    startedAt: '2026-12-31T11:26:38Z',
    completedAt: '2026-12-31T11:54:06Z',
    durationSec: 1648,
    activeBotSec: 1458,
    likedConfirmed: 0,
    alreadyLiked: 0,
    likedUnconfirmed: 0,
    processed: 109,
    proofCaptures: 0,
    errors: 0,
    avgOrangePct: 0,
    url: 'https://github.com/lera-quelin/Myautoapk-cliq/actions/runs/52956177839',
    source: 'verified_log',
    note: 'Corrigé sur le run #2 (détection liste Videos)',
  },
];

export function clicksToStars(confirmedClicks: number): number {
  const safe = Math.max(0, Number.isFinite(confirmedClicks) ? confirmedClicks : 0);
  return Number((safe * STARS_PER_CLICK).toFixed(4));
}

export function starsToUsdt(stars: number): number {
  const safe = Math.max(0, Number.isFinite(stars) ? stars : 0);
  return Number((safe / STARS_PER_USDT).toFixed(6));
}

export function clicksToUsdt(confirmedClicks: number): number {
  return starsToUsdt(clicksToStars(confirmedClicks));
}

export function formatStars(stars: number): string {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(stars);
}

export function formatUsdt(usdt: number, decimals = 4): string {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(usdt);
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function formatEtaHours(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours) || hours <= 0) return '—';
  if (hours < 1) return `~${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `~${hours.toFixed(1).replace('.', ',')} h`;
  const days = hours / 24;
  if (days < 60) return `~${days.toFixed(1).replace('.', ',')} j`;
  return `~${Math.round(days)} j`;
}

export function computeNewLikeRatePct(run: Pick<AuditRunRecord, 'likedConfirmed' | 'alreadyLiked'>): number {
  const denom = run.likedConfirmed + run.alreadyLiked;
  if (denom <= 0) return 0;
  return Number(((run.likedConfirmed / denom) * 100).toFixed(1));
}

export interface AggregatedMetrics {
  runCount: number;
  completedRunCount: number;
  activeRunCount: number;
  totalConfirmed: number;
  totalAlreadyLiked: number;
  totalUnconfirmed: number;
  totalProcessed: number;
  totalErrors: number;
  totalDurationSec: number;
  totalActiveBotSec: number;
  totalStars: number;
  totalUsdt: number;
  newLikeRatePct: number;
  confirmationRatePct: number;
  clicksPerHour: number;
  starsPerHour: number;
  usdtPerHour: number;
  projected24hClicks: number;
  projected24hUsdt: number;
  avgOrangePct: number;
}

export function aggregateMetrics(runs: AuditRunRecord[]): AggregatedMetrics {
  const measured = runs.filter(
    (r) =>
      r.source === 'verified_log' ||
      r.source === 'live_telemetry' ||
      r.source === 'imported_log'
  );
  const totalConfirmed = measured.reduce((acc, r) => acc + Math.max(0, r.likedConfirmed), 0);
  const totalAlreadyLiked = measured.reduce((acc, r) => acc + Math.max(0, r.alreadyLiked), 0);
  const totalUnconfirmed = measured.reduce((acc, r) => acc + Math.max(0, r.likedUnconfirmed), 0);
  const totalProcessed = measured.reduce((acc, r) => acc + Math.max(0, r.processed), 0);
  const totalErrors = measured.reduce((acc, r) => acc + Math.max(0, r.errors), 0);
  const totalDurationSec = measured.reduce((acc, r) => acc + Math.max(0, r.durationSec), 0);
  const totalActiveBotSec = measured.reduce((acc, r) => acc + Math.max(0, r.activeBotSec), 0);

  const totalStars = clicksToStars(totalConfirmed);
  const totalUsdt = starsToUsdt(totalStars);

  const seenDenom = totalConfirmed + totalAlreadyLiked;
  const newLikeRatePct = seenDenom > 0 ? Number(((totalConfirmed / seenDenom) * 100).toFixed(1)) : 0;

  const clickDenom = totalConfirmed + totalUnconfirmed;
  const confirmationRatePct =
    clickDenom > 0 ? Number(((totalConfirmed / clickDenom) * 100).toFixed(1)) : 0;

  const productiveMeasured = measured.filter(
    (r) => !(r.status === 'cancelled' && r.likedConfirmed === 0 && r.alreadyLiked === 0)
  );
  const productiveActiveSec = productiveMeasured.reduce(
    (acc, r) => acc + Math.max(0, r.activeBotSec),
    0
  );
  const hoursBasis = productiveActiveSec > 0 ? productiveActiveSec / 3600 : 0;
  const clicksPerHour = hoursBasis > 0 ? Number((totalConfirmed / hoursBasis).toFixed(1)) : 0;
  const starsPerHour = clicksToStars(clicksPerHour);
  const usdtPerHour = starsToUsdt(starsPerHour);

  const projected24hClicks = Math.round(clicksPerHour * 24);
  const projected24hUsdt = clicksToUsdt(projected24hClicks);

  const weightedOrangeSum = measured.reduce(
    (acc, r) => acc + (r.likedConfirmed > 0 ? r.avgOrangePct * r.likedConfirmed : 0),
    0
  );
  const avgOrangePct =
    totalConfirmed > 0 ? Number((weightedOrangeSum / totalConfirmed).toFixed(1)) : 0;

  return {
    runCount: runs.length,
    completedRunCount: runs.filter((r) => r.status !== 'in_progress' && r.status !== 'queued').length,
    activeRunCount: runs.filter((r) => r.status === 'in_progress' || r.status === 'queued').length,
    totalConfirmed,
    totalAlreadyLiked,
    totalUnconfirmed,
    totalProcessed,
    totalErrors,
    totalDurationSec,
    totalActiveBotSec,
    totalStars,
    totalUsdt,
    newLikeRatePct,
    confirmationRatePct,
    clicksPerHour,
    starsPerHour,
    usdtPerHour,
    projected24hClicks,
    projected24hUsdt,
    avgOrangePct,
  };
}

export interface TargetEstimate {
  targetUsdt: number;
  requiredStars: number;
  requiredClicks: number;
  currentClicks: number;
  remainingClicks: number;
  progressPct: number;
  etaHours: number | null;
}

export function computeTargetEstimate(
  targetUsdt: number,
  currentConfirmedClicks: number,
  rateClicksPerHour: number
): TargetEstimate {
  const safeTarget = Math.max(0.01, Number.isFinite(targetUsdt) ? targetUsdt : 1);
  const safeCurrent = Math.max(0, currentConfirmedClicks);
  const requiredStars = Number((safeTarget * STARS_PER_USDT).toFixed(1));
  const requiredClicks = Math.ceil(safeTarget * CLICKS_PER_USDT);
  const remainingClicks = Math.max(0, requiredClicks - safeCurrent);
  const progressPct = Math.min(100, Number(((safeCurrent / requiredClicks) * 100).toFixed(2)));
  const etaHours =
    remainingClicks === 0
      ? 0
      : rateClicksPerHour > 0
        ? remainingClicks / rateClicksPerHour
        : null;

  return {
    targetUsdt: safeTarget,
    requiredStars,
    requiredClicks,
    currentClicks: safeCurrent,
    remainingClicks,
    progressPct,
    etaHours,
  };
}

export interface ParsedAuditLog {
  workflow: WorkflowKind;
  likedConfirmed: number;
  alreadyLiked: number;
  likedUnconfirmed: number;
  processed: number;
  proofCaptures: number;
  errors: number;
  avgOrangePct: number;
  activeBotSec: number;
  startedAt: string;
  completedAt: string | null;
  stars: number;
  usdt: number;
}

/**
 * Analyse un journal brut GitHub Actions (Shorts ou Feed Videos) et extrait
 * uniquement les clics J'aime réellement confirmés (cœur/ovale orange).
 */
export function parseAuditLogText(rawText: string): ParsedAuditLog {
  const text = rawText || '';

  const shortConfirmed = [...text.matchAll(/J'aime confirmé\s*\(cœur orange=(\d+)%\)/gi)];
  const videoConfirmed = [...text.matchAll(/J'aime Videos confirmé\s*\(ovale orange=(\d+)%\)/gi)];
  const allConfirmedMatches = [...shortConfirmed, ...videoConfirmed];

  const likedConfirmed = allConfirmedMatches.length;
  const avgOrangePct =
    likedConfirmed > 0
      ? Number(
          (
            allConfirmedMatches.reduce((sum, m) => sum + Number(m[1] || 0), 0) /
            likedConfirmed
          ).toFixed(1)
        )
      : 0;

  const alreadyLiked = (text.match(/Déjà liké/gi) || []).length;
  const likedUnconfirmed = (text.match(/Clic J'aime envoyé\s*\(/gi) || []).length;
  const errors = (text.match(/ALERTE :|RuntimeError|Traceback/g) || []).length;

  const itemIds = new Set<string>();
  for (const m of text.matchAll(/\[((?:short|video)_\d+)\]/g)) {
    itemIds.add(m[1]);
  }
  const processed = Math.max(itemIds.size, likedConfirmed + alreadyLiked + likedUnconfirmed);

  const captureSet = new Set<string>();
  for (const m of text.matchAll(/artifacts\/audit_(?:short|video)_\d+_\d+\.png/g)) {
    captureSet.add(m[0]);
  }

  // Détection du workflow
  const hasVideoTag = /\[video_\d+\]|J'aime Videos confirmé|video_modal_audit/i.test(text);
  const hasShortTag = /\[short_\d+\]|Shorts : lire puis liker/i.test(text);
  const workflow: WorkflowKind = hasVideoTag && !hasShortTag ? 'videos' : hasVideoTag && videoConfirmed.length >= shortConfirmed.length ? 'videos' : 'shorts';

  // Calcul durée via timestamps ISO GitHub ou horodatage [HH:MM:SS]
  const isoMatches = [...text.matchAll(/(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)/g)].map(
    (m) => m[1]
  );
  let activeBotSec = 0;
  let startedAt = new Date().toISOString();
  let completedAt: string | null = null;

  if (isoMatches.length >= 2) {
    const startMs = Date.parse(isoMatches[0]);
    const endMs = Date.parse(isoMatches[isoMatches.length - 1]);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      activeBotSec = Math.round((endMs - startMs) / 1000);
      startedAt = new Date(startMs).toISOString();
      completedAt = new Date(endMs).toISOString();
    }
  } else {
    const clockMatches = [...text.matchAll(/\[(\d{2}):(\d{2}):(\d{2})\]/g)].map(
      (m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
    );
    if (clockMatches.length >= 2) {
      let diff = clockMatches[clockMatches.length - 1] - clockMatches[0];
      if (diff < 0) diff += 86400; // Passage minuit
      activeBotSec = diff;
    }
  }

  const stars = clicksToStars(likedConfirmed);
  return {
    workflow,
    likedConfirmed,
    alreadyLiked,
    likedUnconfirmed,
    processed,
    proofCaptures: captureSet.size,
    errors,
    avgOrangePct,
    activeBotSec,
    startedAt,
    completedAt,
    stars,
    usdt: starsToUsdt(stars),
  };
}

export interface GitHubApiRunItem {
  id: number;
  run_number: number;
  name: string;
  status: string;
  conclusion: string | null;
  created_at: string;
  updated_at: string;
  html_url: string;
}

export function mergeGitHubRuns(
  existing: AuditRunRecord[],
  apiRuns: GitHubApiRunItem[]
): AuditRunRecord[] {
  const byId = new Map<string, AuditRunRecord>();
  for (const r of existing) {
    byId.set(r.id, r);
  }

  for (const api of apiRuns) {
    if (
      api.name !== 'Daily APK Shorts Videos Audit' &&
      api.name !== 'Daily APK Video Audit' &&
      api.name !== 'Daily APK Feed Videos Audit'
    ) {
      continue;
    }
    const id = String(api.id);
    const workflow: WorkflowKind = api.name.includes('Feed Videos') ? 'videos' : 'shorts';
    const mappedStatus: RunStatus =
      api.status === 'in_progress'
        ? 'in_progress'
        : api.status === 'queued'
          ? 'queued'
          : api.conclusion === 'success'
            ? 'success'
            : api.conclusion === 'cancelled'
              ? 'cancelled'
              : 'failure';

    const prev = byId.get(id);
    if (prev) {
      // Conserver les métriques déjà vérifiées ou importées ; ne mettre à jour que le statut et la fin si nécessaire
      byId.set(id, {
        ...prev,
        status: mappedStatus,
        completedAt: prev.completedAt ?? (api.status === 'completed' ? api.updated_at : null),
        url: api.html_url || prev.url,
      });
    } else {
      const startMs = Date.parse(api.created_at);
      const endMs = Date.parse(api.updated_at);
      const dur =
        Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
          ? Math.round((endMs - startMs) / 1000)
          : 0;
      byId.set(id, {
        id,
        runNumber: api.run_number,
        workflow,
        name: api.name,
        status: mappedStatus,
        startedAt: api.created_at,
        completedAt: api.status === 'completed' ? api.updated_at : null,
        durationSec: dur,
        activeBotSec: 0,
        likedConfirmed: 0,
        alreadyLiked: 0,
        likedUnconfirmed: 0,
        processed: 0,
        proofCaptures: 0,
        errors: 0,
        avgOrangePct: 0,
        url: api.html_url,
        source: 'github_live',
        note: mappedStatus === 'in_progress' ? 'En cours sur GitHub Actions' : 'Importer le log pour compter les clics confirmés',
      });
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)
  );
}

export function buildCsvExport(runs: AuditRunRecord[]): string {
  const header = [
    'run_id',
    'workflow',
    'run_number',
    'statut',
    'source',
    'debut_utc',
    'duree_active_sec',
    'clics_confirmes',
    'deja_likes',
    'non_confirmes',
    'taux_nouveaux_pct',
    'stars',
    'usdt',
    'url',
  ].join(',');

  const rows = runs.map((r) => {
    const stars = clicksToStars(r.likedConfirmed);
    const usdt = starsToUsdt(stars);
    const rate = computeNewLikeRatePct(r);
    return [
      r.id,
      r.workflow,
      r.runNumber,
      r.status,
      r.source,
      r.startedAt,
      r.activeBotSec,
      r.likedConfirmed,
      r.alreadyLiked,
      r.likedUnconfirmed,
      rate.toFixed(1),
      stars.toFixed(2),
      usdt.toFixed(6),
      `"${r.url}"`,
    ].join(',');
  });

  return [header, ...rows].join('\n');
}

export type LogFilterMode = 'all' | 'confirmed' | 'already' | 'errors' | 'profile';

export function filterLogLines(
  lines: string[],
  mode: LogFilterMode,
  query = ''
): string[] {
  const needle = query.trim().toLowerCase();
  return lines.filter((line) => {
    const low = line.toLowerCase();
    if (mode === 'confirmed' && !low.includes("j'aime confirmé") && !low.includes("j'aime videos confirmé")) {
      return false;
    }
    if (mode === 'already' && !low.includes('déjà liké')) {
      return false;
    }
    if (mode === 'errors' && !/alerte|erreur|runtimeerror|traceback|échec|impossible/i.test(line)) {
      return false;
    }
    if (mode === 'profile' && !low.includes('profile_stars') && !low.includes('profil')) {
      return false;
    }
    if (needle && !low.includes(needle)) {
      return false;
    }
    return true;
  });
}
