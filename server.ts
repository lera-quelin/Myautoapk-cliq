import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createPinAuthService, isValidPin } from './server/pinAuth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const pinAuth = createPinAuthService({
  storeFilePath: path.resolve(__dirname, '.data', 'pin-hash.json'),
});

const REPO_OWNER = 'lera-quelin';
const REPO_NAME = 'Myautoapk-cliq';
const TELEMETRY_BRANCH = 'live-telemetry';
const RUN_ID_RE = /^\d{5,20}$/;

const CACHE_TTL_LIST_AUTH_MS = 10_000;
const CACHE_TTL_LIST_ANON_MS = 60_000;
const CACHE_TTL_TELEMETRY_LIVE_MS = 10_000;
const CACHE_TTL_TELEMETRY_DONE_MS = 1_800_000;
const CACHE_TTL_JOB_LOG_DONE_MS = 1_800_000;
const CACHE_TTL_JOB_STEPS_MS = 15_000;

interface ProfileStarSnapshot {
  value: number;
  raw_text: string;
  source: string;
  captured_at: string;
}

interface TelemetryPayload {
  id: string;
  run_number: number;
  workflow: 'shorts' | 'videos';
  name: string;
  status: string;
  started_at: string;
  updated_at: string;
  active_bot_sec: number;
  liked_confirmed: number;
  already_liked: number;
  liked_unconfirmed: number;
  processed: number;
  errors: number;
  avg_orange_pct: number;
  profile_stars?: {
    start: ProfileStarSnapshot | null;
    end: ProfileStarSnapshot | null;
    delta: number | null;
  };
  recent_logs?: string[];
}

interface ParsedJobLogData {
  lines: string[];
  likedConfirmed: number;
  alreadyLiked: number;
  likedUnconfirmed: number;
  processed: number;
  errors: number;
  avgOrangePct: number;
  activeBotSec: number;
}

interface GitHubRunItem {
  id: number;
  run_number: number;
  name: string;
  status: string;
  conclusion: string | null;
  created_at: string;
  updated_at: string;
  html_url: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface RateLimitInfo {
  limit: number | null;
  remaining: number | null;
}

let cachedRunsList: CacheEntry<{ runs: GitHubRunItem[]; quota: RateLimitInfo }> | null = null;
const cachedTelemetry = new Map<string, CacheEntry<TelemetryPayload | null>>();
const cachedJobLogs = new Map<string, CacheEntry<ParsedJobLogData | null>>();
const cachedJobSteps = new Map<string, CacheEntry<{ updatedAt: string | null; lines: string[] }>>();

function getGitHubToken(): string {
  return (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
}

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'myautoapp-dashboard-server',
  };
  const token = getGitHubToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function rawHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'myautoapp-dashboard-server',
    'Cache-Control': 'no-cache',
  };
  const token = getGitHubToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchJson<T>(url: string, headers: Record<string, string>): Promise<T | null> {
  try {
    const resp = await fetch(url, { headers, cache: 'no-store' });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

function parseQuota(headers: Headers): RateLimitInfo {
  const limitRaw = headers.get('x-ratelimit-limit');
  const remRaw = headers.get('x-ratelimit-remaining');
  const limit = limitRaw && /^\d+$/.test(limitRaw) ? Number(limitRaw) : null;
  const remaining = remRaw && /^\d+$/.test(remRaw) ? Number(remRaw) : null;
  return { limit, remaining };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const runWorker = async () => {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      results[i] = await worker(items[i]);
    }
  };
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, () =>
    runWorker()
  );
  await Promise.all(workers);
  return results;
}

async function fetchWorkflowRunsList(): Promise<{
  runs: GitHubRunItem[];
  quota: RateLimitInfo;
  rateLimited: boolean;
  stale: boolean;
}> {
  const now = Date.now();
  const hasToken = Boolean(getGitHubToken());
  const ttlMs = hasToken ? CACHE_TTL_LIST_AUTH_MS : CACHE_TTL_LIST_ANON_MS;

  if (cachedRunsList && now < cachedRunsList.expiresAt) {
    return {
      runs: cachedRunsList.value.runs,
      quota: cachedRunsList.value.quota,
      rateLimited: false,
      stale: false,
    };
  }

  try {
    const listResp = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/runs?per_page=100&page=1`,
      { headers: githubHeaders(), cache: 'no-store' }
    );
    let quota = parseQuota(listResp.headers);

    if (listResp.ok) {
      const listJson = (await listResp.json()) as {
        total_count?: number;
        workflow_runs?: GitHubRunItem[];
      };
      let all = listJson.workflow_runs || [];
      if (hasToken && (listJson.total_count ?? 0) > 100) {
        const page2Resp = await fetch(
          `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/runs?per_page=100&page=2`,
          { headers: githubHeaders(), cache: 'no-store' }
        );
        if (page2Resp.ok) {
          quota = parseQuota(page2Resp.headers);
          const page2Json = (await page2Resp.json()) as { workflow_runs?: GitHubRunItem[] };
          all = [...all, ...(page2Json.workflow_runs || [])];
        }
      }
      cachedRunsList = { value: { runs: all, quota }, expiresAt: now + ttlMs };
      return { runs: all, quota, rateLimited: false, stale: false };
    }

    const rateLimited = listResp.status === 403 || listResp.status === 429;
    if (cachedRunsList) {
      return {
        runs: cachedRunsList.value.runs,
        quota,
        rateLimited,
        stale: true,
      };
    }
    throw new Error(`HTTP ${listResp.status}`);
  } catch (err) {
    if (cachedRunsList) {
      return {
        runs: cachedRunsList.value.runs,
        quota: cachedRunsList.value.quota,
        rateLimited: false,
        stale: true,
      };
    }
    throw err;
  }
}

async function fetchRunTelemetry(
  runId: string,
  isCompleted = false
): Promise<TelemetryPayload | null> {
  if (!RUN_ID_RE.test(runId)) return null;
  const now = Date.now();
  const cached = cachedTelemetry.get(runId);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }

  const token = getGitHubToken();
  const successTtl = isCompleted ? CACHE_TTL_TELEMETRY_DONE_MS : CACHE_TTL_TELEMETRY_LIVE_MS;

  try {
    // Use GitHub Contents API with raw media type when authenticated: zero Fastly 5-min CDN lag!
    const url = token
      ? `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/runs/${runId}.json?ref=${TELEMETRY_BRANCH}`
      : `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${TELEMETRY_BRANCH}/runs/${runId}.json?ts=${now}`;
    const headers: Record<string, string> = token
      ? {
          ...githubHeaders(),
          Accept: 'application/vnd.github.raw+json',
        }
      : rawHeaders();

    const resp = await fetch(url, { headers, cache: 'no-store' });
    if (resp.status === 404) {
      cachedTelemetry.set(runId, {
        value: null,
        expiresAt: now + (isCompleted ? 60_000 : 10_000),
      });
      return null;
    }
    if (!resp.ok) {
      return cached?.value ?? null;
    }
    const payload = (await resp.json()) as TelemetryPayload;
    const finalized =
      isCompleted ||
      payload.status === 'success' ||
      payload.status === 'cancelled' ||
      payload.status === 'failure';
    cachedTelemetry.set(runId, {
      value: payload,
      expiresAt: now + (finalized ? CACHE_TTL_TELEMETRY_DONE_MS : successTtl),
    });
    return payload;
  } catch {
    return cached?.value ?? null;
  }
}

function parseOfficialJobLogText(rawText: string): ParsedJobLogData {
  const botLines: string[] = [];
  const isoTimestamps: number[] = [];
  const itemsSeen = new Set<string>();
  let likedConfirmed = 0;
  let alreadyLiked = 0;
  let likedUnconfirmed = 0;
  let errors = 0;
  let orangeSum = 0;
  let orangeCount = 0;

  for (const raw of rawText.split(/\r?\n/)) {
    const m = raw.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\s+(\[\d{2}:\d{2}:\d{2}\].*)$/);
    if (!m) continue;
    const ts = Date.parse(m[1]);
    if (Number.isFinite(ts)) isoTimestamps.push(ts);
    const line = m[2];
    botLines.push(line);

    const itemMatch = line.match(/\[((?:short|video)_\d+)\]/);
    if (itemMatch) itemsSeen.add(itemMatch[1]);

    const shortConf = line.match(/J'aime confirmé\s*\(cœur orange=(\d+)%\)/i);
    const videoConf = line.match(/J'aime Videos confirmé\s*\(ovale orange=(\d+)%\)/i);
    if (shortConf || videoConf) {
      likedConfirmed += 1;
      orangeSum += Number((shortConf || videoConf)?.[1] || 0);
      orangeCount += 1;
    } else if (/Déjà liké/i.test(line)) {
      alreadyLiked += 1;
    } else if (/Clic J'aime envoyé\s*\(/i.test(line)) {
      likedUnconfirmed += 1;
    } else if (/ALERTE :|RuntimeError|Traceback/.test(line)) {
      errors += 1;
    }
  }

  const activeBotSec =
    isoTimestamps.length >= 2
      ? Math.max(0, Math.round((isoTimestamps[isoTimestamps.length - 1] - isoTimestamps[0]) / 1000))
      : 0;

  const lines = botLines.length > 0 ? botLines.slice(-400) : rawText.split(/\r?\n/).slice(-250);
  const processed = Math.max(itemsSeen.size, likedConfirmed + alreadyLiked + likedUnconfirmed);
  const avgOrangePct = orangeCount > 0 ? Number((orangeSum / orangeCount).toFixed(1)) : 0;

  return {
    lines,
    likedConfirmed,
    alreadyLiked,
    likedUnconfirmed,
    processed,
    errors,
    avgOrangePct,
    activeBotSec,
  };
}

async function fetchOfficialGitHubJobLogData(runId: string): Promise<ParsedJobLogData | null> {
  const token = getGitHubToken();
  if (!token || !RUN_ID_RE.test(runId)) return null;
  const now = Date.now();
  const cached = cachedJobLogs.get(runId);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }
  const jobsData = await fetchJson<{ jobs?: Array<{ id: number; status?: string }> }>(
    `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/runs/${runId}/jobs`,
    githubHeaders()
  );
  const job = jobsData?.jobs?.[0];
  if (!job?.id || job.status !== 'completed') return null;
  try {
    const resp = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/jobs/${job.id}/logs`,
      { headers: githubHeaders(), redirect: 'follow', cache: 'no-store' }
    );
    if (!resp.ok) {
      cachedJobLogs.set(runId, { value: null, expiresAt: now + 60_000 });
      return null;
    }
    const text = await resp.text();
    const parsed = parseOfficialJobLogText(text);
    cachedJobLogs.set(runId, { value: parsed, expiresAt: now + CACHE_TTL_JOB_LOG_DONE_MS });
    return parsed;
  } catch {
    return cached?.value ?? null;
  }
}

async function fetchLiveJobStepLines(
  runId: string
): Promise<{ updatedAt: string | null; lines: string[] } | null> {
  const token = getGitHubToken();
  if (!token || !RUN_ID_RE.test(runId)) return null;
  const now = Date.now();
  const cached = cachedJobSteps.get(runId);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }

  const jobsData = await fetchJson<{
    jobs?: Array<{
      id: number;
      name?: string;
      status?: string;
      started_at?: string;
      runner_name?: string;
      steps?: Array<{
        number: number;
        name: string;
        status: string;
        conclusion: string | null;
        started_at: string | null;
        completed_at: string | null;
      }>;
    }>;
  }>(
    `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/runs/${runId}/jobs`,
    githubHeaders()
  );

  const job = jobsData?.jobs?.[0];
  if (!job || !Array.isArray(job.steps)) return null;

  const fmtTime = (iso: string | null) => {
    if (!iso) return '--:--:--';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '--:--:--';
    return d.toISOString().slice(11, 19);
  };

  const lines: string[] = [
    `[${fmtTime(job.started_at ?? null)}] Job GitHub Actions (${job.runner_name || 'runner'}) : ${job.status || 'in_progress'}`,
  ];

  let latestIso = job.started_at ?? null;
  for (const s of job.steps) {
    if (s.started_at) latestIso = s.started_at;
    if (s.completed_at) latestIso = s.completed_at;
    if (s.status === 'completed') {
      const icon = s.conclusion === 'success' ? '✓' : s.conclusion === 'skipped' ? '–' : '✕';
      let dur = '';
      if (s.started_at && s.completed_at) {
        const sec = Math.max(0, Math.round((Date.parse(s.completed_at) - Date.parse(s.started_at)) / 1000));
        dur = ` (${sec}s)`;
      }
      lines.push(`[${fmtTime(s.completed_at || s.started_at)}] ${icon} Étape ${s.number} : ${s.name}${dur}`);
    } else if (s.status === 'in_progress') {
      const elapsedMin = s.started_at
        ? Math.max(0, Math.round((Date.now() - Date.parse(s.started_at)) / 60000))
        : 0;
      lines.push(
        `[${fmtTime(s.started_at)}] ▶ Étape ${s.number} EN COURS : ${s.name} (depuis ${elapsedMin} min)`
      );
    } else {
      lines.push(`[--:--:--] • Étape ${s.number} en attente : ${s.name}`);
    }
  }

  lines.push(
    `[info] La diffusion ligne par ligne ([short_XXX] / [video_XXX]) et le solde Stars Profil proviennent de live-telemetry dès le démarrage du nouveau script.`
  );

  const result = { updatedAt: latestIso || new Date().toISOString(), lines };
  cachedJobSteps.set(runId, { value: result, expiresAt: now + CACHE_TTL_JOB_STEPS_MS });
  return result;
}

function mapRunStatus(api: GitHubRunItem): 'success' | 'cancelled' | 'failure' | 'in_progress' | 'queued' {
  if (api.status === 'in_progress') return 'in_progress';
  if (api.status === 'queued') return 'queued';
  if (api.conclusion === 'success') return 'success';
  if (api.conclusion === 'cancelled') return 'cancelled';
  return 'failure';
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '128kb' }));

  const getClientKey = (req: express.Request): string =>
    (req.ip || req.socket.remoteAddress || 'unknown').trim();

  const requireDashboardAuth: express.RequestHandler = (req, res, next) => {
    if (!pinAuth.isAuthenticated(req.headers.authorization)) {
      return res.status(401).json({
        error: 'Accès verrouillé. Veuillez saisir votre code PIN à 6 chiffres.',
      });
    }
    return next();
  };

  app.get('/api/auth/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json(pinAuth.getStatus(req.headers.authorization));
  });

  app.post('/api/auth/setup', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const clientKey = getClientKey(req);
    const limit = pinAuth.checkRateLimit(clientKey);
    if (!limit.allowed) {
      return res.status(429).json({
        error: `Trop de tentatives. Réessayez dans ${limit.retryAfterSec} s.`,
        retryAfterSec: limit.retryAfterSec,
      });
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const confirmPin =
      typeof req.body?.confirmPin === 'string' ? req.body.confirmPin.trim() : pin;

    if (!isValidPin(pin)) {
      return res.status(400).json({
        error: 'Le code PIN doit contenir exactement 6 chiffres.',
      });
    }
    if (pin !== confirmPin) {
      return res.status(400).json({
        error: 'Les deux codes PIN ne correspondent pas.',
      });
    }

    const result = pinAuth.setupFirstPin(pin);
    if (!result.ok) {
      if (result.reason === 'already_configured') {
        return res.status(409).json({
          error: 'Un code PIN est déjà configuré. Veuillez le saisir pour déverrouiller.',
        });
      }
      return res.status(500).json({
        error: "Impossible d'enregistrer le code PIN pour le moment.",
      });
    }

    pinAuth.clearFailures(clientKey);
    return res.status(201).json({
      token: result.session.token,
      expiresAt: result.session.expiresAt,
      source: 'setup',
    });
  });

  app.post('/api/auth/verify', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const clientKey = getClientKey(req);
    const limit = pinAuth.checkRateLimit(clientKey);
    if (!limit.allowed) {
      return res.status(429).json({
        error: `Trop de tentatives. Patientez ${limit.retryAfterSec} s avant de réessayer.`,
        retryAfterSec: limit.retryAfterSec,
      });
    }

    if (pinAuth.getPinSource() === 'none') {
      return res.status(409).json({
        error: "Aucun code PIN n'est encore défini. Créez-en un pour sécuriser le tableau de bord.",
        setupRequired: true,
      });
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!isValidPin(pin)) {
      return res.status(400).json({
        error: 'Saisissez un code PIN à 6 chiffres.',
      });
    }

    if (!pinAuth.verifyPin(pin)) {
      const fail = pinAuth.recordFailure(clientKey);
      if (fail.locked) {
        return res.status(429).json({
          error: `Code PIN incorrect. Accès bloqué temporairement (${fail.retryAfterSec} s).`,
          retryAfterSec: fail.retryAfterSec,
        });
      }
      return res.status(401).json({
        error: `Code PIN incorrect (${fail.remainingAttempts} essai${fail.remainingAttempts > 1 ? 's' : ''} restant${fail.remainingAttempts > 1 ? 's' : ''}).`,
        remainingAttempts: fail.remainingAttempts,
      });
    }

    pinAuth.clearFailures(clientKey);
    const session = pinAuth.createSession();
    return res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      source: pinAuth.getPinSource(),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    pinAuth.revokeSession(req.headers.authorization);
    return res.json({ ok: true });
  });

  app.get('/api/github/runs', requireDashboardAuth, async (_req, res) => {
    try {
      const { runs: allWorkflowRuns, quota, rateLimited, stale } = await fetchWorkflowRunsList();
      const relevant = allWorkflowRuns.filter(
        (r) =>
          r.name === 'Daily APK Shorts Videos Audit' ||
          r.name === 'Daily APK Video Audit' ||
          r.name === 'Daily APK Feed Videos Audit'
      );

      // Fetch live telemetry JSON for each run with bounded concurrency
      const telemetryEntries = await mapWithConcurrency(relevant, 12, async (r) => {
        const isCompleted = r.status === 'completed';
        const t = await fetchRunTelemetry(String(r.id), isCompleted);
        return [String(r.id), t] as const;
      });
      const telemetryMap = new Map<string, TelemetryPayload | null>(telemetryEntries);

      // For completed runs missing live-telemetry, parse full official job log (bounded concurrency)
      const jobLogEntries = await mapWithConcurrency(relevant, 8, async (r) => {
        const id = String(r.id);
        if (r.status !== 'completed' || telemetryMap.get(id)) {
          return [id, null] as const;
        }
        const parsed = await fetchOfficialGitHubJobLogData(id);
        return [id, parsed] as const;
      });
      const jobLogMap = new Map<string, ParsedJobLogData | null>(jobLogEntries);

      let latestProfileStars: {
        value: number;
        rawText: string;
        source: string;
        capturedAt: string;
        stage: 'start' | 'end';
        runNumber: number;
        workflow: 'shorts' | 'videos';
        delta: number | null;
        startValue: number | null;
      } | null = null;

      const runs = relevant.map((api) => {
        const id = String(api.id);
        const t = telemetryMap.get(id) ?? null;
        const j = jobLogMap.get(id) ?? null;
        const workflow: 'shorts' | 'videos' = api.name.includes('Feed Videos')
          ? 'videos'
          : 'shorts';
        const status = mapRunStatus(api);

        const ps = t?.profile_stars;
        const latestSnap = ps?.end ?? ps?.start ?? null;
        if (latestSnap) {
          const candidateTs = Date.parse(latestSnap.captured_at || '');
          const currentTs = latestProfileStars
            ? Date.parse(latestProfileStars.capturedAt || '')
            : -1;
          if (!latestProfileStars || candidateTs > currentTs) {
            latestProfileStars = {
              value: latestSnap.value,
              rawText: latestSnap.raw_text,
              source: latestSnap.source,
              capturedAt: latestSnap.captured_at,
              stage: ps?.end ? 'end' : 'start',
              runNumber: api.run_number,
              workflow,
              delta: ps?.delta ?? null,
              startValue: ps?.start?.value ?? null,
            };
          }
        }

        const startMs = Date.parse(api.created_at);
        const endMs = Date.parse(api.updated_at);
        const wallDur =
          Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
            ? Math.round((endMs - startMs) / 1000)
            : 0;

        return {
          id,
          runNumber: api.run_number,
          workflow,
          name: api.name,
          status,
          startedAt: t?.started_at || api.created_at,
          completedAt: api.status === 'completed' ? (t?.updated_at || api.updated_at) : null,
          updatedAt: t?.updated_at || api.updated_at,
          durationSec: wallDur,
          activeBotSec: t?.active_bot_sec ?? j?.activeBotSec ?? 0,
          likedConfirmed: t?.liked_confirmed ?? j?.likedConfirmed ?? 0,
          alreadyLiked: t?.already_liked ?? j?.alreadyLiked ?? 0,
          likedUnconfirmed: t?.liked_unconfirmed ?? j?.likedUnconfirmed ?? 0,
          processed: t?.processed ?? j?.processed ?? 0,
          proofCaptures: t?.processed ?? j?.processed ?? 0,
          errors: t?.errors ?? j?.errors ?? 0,
          avgOrangePct: t?.avg_orange_pct ?? j?.avgOrangePct ?? 0,
          url: api.html_url,
          source: t ? ('live_telemetry' as const) : j ? ('verified_log' as const) : ('github_live' as const),
          hasLogs: Boolean((t?.recent_logs && t.recent_logs.length > 0) || (j?.lines && j.lines.length > 0)),
          profileStars: t?.profile_stars ?? null,
        };
      });

      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        fetchedAt: new Date().toISOString(),
        latestProfileStars,
        apiQuota: quota,
        rateLimited,
        stale,
        runs,
      });
    } catch {
      return res.status(502).json({
        error: 'Impossible de contacter GitHub Actions pour le moment.',
      });
    }
  });

  app.get('/api/github/runs/:runId/logs', requireDashboardAuth, async (req, res) => {
    const runId = String(req.params.runId || '');
    if (!RUN_ID_RE.test(runId)) {
      return res.status(400).json({ error: 'Identifiant de run invalide.' });
    }

    const telemetry = await fetchRunTelemetry(runId);
    let lines: string[] = telemetry?.recent_logs ?? [];
    let source: 'live_telemetry' | 'github_job_log' | 'github_job_steps' | 'unavailable' =
      lines.length > 0 ? 'live_telemetry' : 'unavailable';
    let updatedAt: string | null = telemetry?.updated_at ?? null;

    if (lines.length === 0) {
      const official = await fetchOfficialGitHubJobLogData(runId);
      if (official && official.lines.length > 0) {
        lines = official.lines;
        source = 'github_job_log';
      }
    }

    if (lines.length === 0) {
      const steps = await fetchLiveJobStepLines(runId);
      if (steps && steps.lines.length > 0) {
        lines = steps.lines;
        updatedAt = steps.updatedAt;
        source = 'github_job_steps';
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      runId,
      status: telemetry?.status ?? null,
      updatedAt,
      source,
      likedConfirmed: telemetry?.liked_confirmed ?? null,
      alreadyLiked: telemetry?.already_liked ?? null,
      profileStars: telemetry?.profile_stars ?? null,
      lines,
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
