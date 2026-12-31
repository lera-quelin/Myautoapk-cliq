import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REPO_OWNER = 'lera-quelin';
const REPO_NAME = 'Myautoapk-cliq';
const TELEMETRY_BRANCH = 'live-telemetry';
const RUN_ID_RE = /^\d{5,20}$/;

const CACHE_TTL_LIST_AUTH_MS = 10_000;
const CACHE_TTL_LIST_ANON_MS = 60_000;
const CACHE_TTL_TELEMETRY_MS = 10_000;
const CACHE_TTL_JOB_LOG_MS = 30_000;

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
const cachedJobLogs = new Map<string, CacheEntry<string[]>>();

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
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/runs?per_page=25`,
      { headers: githubHeaders(), cache: 'no-store' }
    );
    const quota = parseQuota(listResp.headers);

    if (listResp.ok) {
      const listJson = (await listResp.json()) as { workflow_runs?: GitHubRunItem[] };
      const all = listJson.workflow_runs || [];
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

async function fetchRunTelemetry(runId: string): Promise<TelemetryPayload | null> {
  if (!RUN_ID_RE.test(runId)) return null;
  const now = Date.now();
  const cached = cachedTelemetry.get(runId);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }

  // Raw CDN endpoint avoids consuming api.github.com quota for telemetry/log reads.
  const rawUrl = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${TELEMETRY_BRANCH}/runs/${runId}.json?ts=${Math.floor(now / 10_000)}`;
  try {
    const resp = await fetch(rawUrl, { headers: rawHeaders(), cache: 'no-store' });
    if (resp.status === 404) {
      // Negative-cache missing files briefly so in-progress pre-telemetry runs don't hammer GitHub.
      cachedTelemetry.set(runId, { value: null, expiresAt: now + 30_000 });
      return null;
    }
    if (!resp.ok) {
      return cached?.value ?? null;
    }
    const payload = (await resp.json()) as TelemetryPayload;
    cachedTelemetry.set(runId, { value: payload, expiresAt: now + CACHE_TTL_TELEMETRY_MS });
    return payload;
  } catch {
    return cached?.value ?? null;
  }
}

async function fetchOfficialGitHubJobLogLines(runId: string): Promise<string[] | null> {
  const token = getGitHubToken();
  if (!token || !RUN_ID_RE.test(runId)) return null;
  const now = Date.now();
  const cached = cachedJobLogs.get(runId);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }
  const jobsData = await fetchJson<{ jobs?: Array<{ id: number }> }>(
    `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/runs/${runId}/jobs`,
    githubHeaders()
  );
  const jobId = jobsData?.jobs?.[0]?.id;
  if (!jobId) return null;
  try {
    const resp = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/jobs/${jobId}/logs`,
      { headers: githubHeaders(), redirect: 'follow', cache: 'no-store' }
    );
    if (!resp.ok) return null;
    const text = await resp.text();
    const botLines: string[] = [];
    for (const raw of text.split(/\r?\n/)) {
      const m = raw.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z\s+(\[\d{2}:\d{2}:\d{2}\].*)$/);
      if (m) botLines.push(m[1]);
    }
    const lines = botLines.length > 0 ? botLines.slice(-400) : text.split(/\r?\n/).slice(-250);
    cachedJobLogs.set(runId, { value: lines, expiresAt: now + CACHE_TTL_JOB_LOG_MS });
    return lines;
  } catch {
    return null;
  }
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
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/github/runs', async (_req, res) => {
    try {
      const { runs: allWorkflowRuns, quota, rateLimited, stale } = await fetchWorkflowRunsList();
      const relevant = allWorkflowRuns.filter(
        (r) =>
          r.name === 'Daily APK Shorts Videos Audit' ||
          r.name === 'Daily APK Video Audit' ||
          r.name === 'Daily APK Feed Videos Audit'
      );

      // Fetch live telemetry JSON for each run in parallel (safe, non-failing)
      const telemetryEntries = await Promise.all(
        relevant.map(async (r) => {
          const t = await fetchRunTelemetry(String(r.id));
          return [String(r.id), t] as const;
        })
      );
      const telemetryMap = new Map<string, TelemetryPayload | null>(telemetryEntries);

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
          activeBotSec: t?.active_bot_sec ?? 0,
          likedConfirmed: t?.liked_confirmed ?? 0,
          alreadyLiked: t?.already_liked ?? 0,
          likedUnconfirmed: t?.liked_unconfirmed ?? 0,
          processed: t?.processed ?? 0,
          proofCaptures: t?.processed ?? 0,
          errors: t?.errors ?? 0,
          avgOrangePct: t?.avg_orange_pct ?? 0,
          url: api.html_url,
          source: t ? ('live_telemetry' as const) : ('github_live' as const),
          hasLogs: Boolean(t?.recent_logs && t.recent_logs.length > 0),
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

  app.get('/api/github/runs/:runId/logs', async (req, res) => {
    const runId = String(req.params.runId || '');
    if (!RUN_ID_RE.test(runId)) {
      return res.status(400).json({ error: 'Identifiant de run invalide.' });
    }

    const telemetry = await fetchRunTelemetry(runId);
    let lines: string[] = telemetry?.recent_logs ?? [];
    let source: 'live_telemetry' | 'github_job_log' | 'unavailable' =
      lines.length > 0 ? 'live_telemetry' : 'unavailable';

    if (lines.length === 0) {
      const official = await fetchOfficialGitHubJobLogLines(runId);
      if (official && official.length > 0) {
        lines = official;
        source = 'github_job_log';
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      runId,
      status: telemetry?.status ?? null,
      updatedAt: telemetry?.updated_at ?? null,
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
