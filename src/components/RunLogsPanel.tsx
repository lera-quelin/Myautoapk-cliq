import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, RefreshCw, Search, Terminal } from 'lucide-react';
import {
  type AuditRunRecord,
  type LogFilterMode,
  filterLogLines,
} from '../utils/metrics';

interface RunLogsPanelProps {
  runs: AuditRunRecord[];
  selectedRunId: string | null;
  onSelectRun: (runId: string) => void;
  livePolling: boolean;
  onToggleLivePolling: () => void;
  lastSyncedAt: string | null;
  authToken: string;
  onUnauthorized?: () => void;
}

interface LogsApiResponse {
  runId: string;
  status: string | null;
  updatedAt: string | null;
  source: 'live_telemetry' | 'github_job_log' | 'github_job_steps' | 'unavailable';
  likedConfirmed: number | null;
  alreadyLiked: number | null;
  lines: string[];
}

function classifyLine(line: string): string {
  const low = line.toLowerCase();
  if (low.includes("j'aime confirmé") || low.includes("j'aime videos confirmé") || line.includes('▶')) {
    return 'text-emerald-400';
  }
  if (/alerte|runtimeerror|traceback|erreur|impossible/i.test(line) || line.includes('✕')) {
    return 'text-red-400';
  }
  if (low.includes('profile_stars') || line.includes('[info]')) {
    return 'text-amber-300';
  }
  if (low.includes('déjà liké') || line.includes('✓')) {
    return 'text-zinc-300';
  }
  return 'text-zinc-400';
}

export function RunLogsPanel({
  runs,
  selectedRunId,
  onSelectRun,
  livePolling,
  onToggleLivePolling,
  lastSyncedAt,
  authToken,
  onUnauthorized,
}: RunLogsPanelProps) {
  const [lines, setLines] = useState<string[]>([]);
  const [source, setSource] = useState<LogsApiResponse['source']>('unavailable');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<LogFilterMode>('all');
  const [query, setQuery] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const logBoxRef = useRef<HTMLDivElement | null>(null);

  const selectedRun = useMemo(
    () => runs.find((r) => r.id === selectedRunId) ?? runs[0] ?? null,
    [runs, selectedRunId]
  );

  const visibleSelectorRuns = useMemo(() => {
    const topRuns = runs.slice(0, 10);
    if (selectedRun && !topRuns.some((r) => r.id === selectedRun.id)) {
      return [selectedRun, ...topRuns.slice(0, 9)];
    }
    return topRuns;
  }, [runs, selectedRun]);

  const selectedRunIdValue = selectedRun?.id ?? null;

  useEffect(() => {
    if (!selectedRunIdValue) return;
    let cancelled = false;

    const loadLogs = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const resp = await fetch(`/api/github/runs/${encodeURIComponent(selectedRunIdValue)}/logs`, {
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
        const data = (await resp.json()) as LogsApiResponse;
        if (!cancelled) {
          setLines(Array.isArray(data.lines) ? data.lines : []);
          setSource(data.source);
          setUpdatedAt(data.updatedAt);
        }
      } catch {
        if (!cancelled) {
          setErrorMsg('Impossible de charger le journal pour ce run.');
          setLines([]);
          setSource('unavailable');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadLogs();
    if (!livePolling) {
      return () => {
        cancelled = true;
      };
    }

    const timer = window.setInterval(() => {
      void loadLogs();
    }, 10000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [selectedRunIdValue, livePolling, refreshTick, authToken, onUnauthorized]);

  const filteredLines = useMemo(
    () => filterLogLines(lines, filterMode, query),
    [lines, filterMode, query]
  );

  useEffect(() => {
    if (selectedRun?.status === 'in_progress' && logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [filteredLines.length, selectedRun?.status]);

  const formattedUpdated = updatedAt
    ? new Date(updatedAt).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : lastSyncedAt
      ? new Date(lastSyncedAt).toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      : null;

  return (
    <section
      id="live-logs-panel"
      aria-label="Journaux en direct des runs"
      className="bento-card overflow-hidden"
    >
      <div className="flex flex-col gap-3 border-b border-black/[0.05] px-6 py-4 dark:border-white/[0.07] lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-[#111113] dark:text-white">
            Logs en direct des runs (en cours et terminés)
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-slate-400">
            <span>
              {source === 'live_telemetry'
                ? 'Flux direct GitHub (sans import manuel)'
                : source === 'github_job_log'
                  ? 'Journal archivé GitHub'
                  : source === 'github_job_steps'
                    ? 'Étapes GitHub Actions en direct'
                    : 'En attente de télémétrie'}
            </span>
            {formattedUpdated && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">Mis à jour : {formattedUpdated}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{filteredLines.length} ligne(s)</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-slate-300 cursor-pointer whitespace-nowrap mr-1">
            <input
              type="checkbox"
              checked={livePolling}
              onChange={onToggleLivePolling}
              className="h-3.5 w-3.5 rounded border-zinc-300 text-[#111113] focus:ring-[#111113] dark:border-slate-600 dark:bg-[#141727] dark:accent-violet-500"
            />
            <span>Suivi live 10s</span>
          </label>

          <button
            type="button"
            onClick={() => setRefreshTick((v) => v + 1)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F4F6] px-3.5 py-1.5 text-xs font-medium text-[#111113] hover:bg-[#EBEBED] dark:border dark:border-white/10 dark:bg-[#1E2338] dark:text-slate-200 dark:hover:bg-[#272D47] transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-zinc-600 dark:text-sky-400 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Actualiser le log</span>
          </button>

          {selectedRun && (
            <a
              href={selectedRun.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#111113] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-violet-600 dark:hover:bg-violet-500 transition-colors whitespace-nowrap"
            >
              <span>Ouvrir sur GitHub</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      {/* Run selector & log filters */}
      <div className="flex flex-col gap-2.5 border-b border-black/[0.05] bg-[#F8F8FA] px-6 py-3 dark:border-white/[0.07] dark:bg-[#141727]">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {visibleSelectorRuns.map((run) => {
            const active = selectedRun?.id === run.id;
            const statusText =
              run.status === 'in_progress'
                ? 'Live'
                : run.status === 'queued'
                  ? 'File'
                  : run.status === 'cancelled'
                    ? 'Annulé'
                    : run.status === 'failure'
                      ? 'Échec'
                      : 'OK';
            return (
              <button
                key={run.id}
                type="button"
                onClick={() => onSelectRun(run.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap shrink-0 font-mono tabular-nums ${
                  active
                    ? 'bg-[#111113] text-white shadow-xs dark:bg-violet-600 dark:text-white'
                    : 'bg-white text-zinc-700 border border-black/[0.06] hover:bg-zinc-50 dark:border-white/10 dark:bg-[#1E2338] dark:text-slate-300 dark:hover:bg-[#272D47] dark:hover:text-white'
                }`}
              >
                {run.workflow === 'videos' ? 'Videos' : 'Shorts'} #{run.runNumber} · {statusText}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex flex-wrap items-center gap-0.5 rounded-full bg-[#EBEBED]/80 p-0.5 self-start dark:border dark:border-white/10 dark:bg-[#1A1E30]">
            {(
              [
                ['all', 'Tous'],
                ['confirmed', 'Confirmés'],
                ['already', 'Déjà likés'],
                ['errors', 'Erreurs'],
                ['profile', 'Profil'],
              ] as [LogFilterMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilterMode(mode)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                  filterMode === mode
                    ? 'bg-white text-[#111113] shadow-xs dark:bg-[#2C3250] dark:text-white'
                    : 'text-zinc-600 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400 dark:text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer (ex. video_005)"
              aria-label="Filtrer les lignes du log"
              className="w-full rounded-full border border-black/[0.06] bg-white py-1.5 pl-8 pr-3 text-xs text-[#111113] placeholder:text-zinc-400 focus:outline-none dark:border-white/10 dark:bg-[#1C2032] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-violet-400/50"
            />
          </div>
        </div>
      </div>

      {/* Obsidian Developer Console Frame */}
      <div className="bg-[#0A0E17] text-zinc-200">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0F1523] px-6 py-2 text-[11px] font-mono text-zinc-400">
          <span className="inline-flex items-center gap-2">
            <Terminal className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            <span>
              {selectedRun
                ? `run-${selectedRun.runNumber || selectedRun.id}.log (${selectedRun.workflow === 'videos' ? 'Feed Videos' : 'Shorts'})`
                : 'console.log'}
            </span>
          </span>
          <span className="tabular-nums text-zinc-500">
            UTF-8 · {filteredLines.length} ligne(s)
          </span>
        </div>

        <div
          ref={logBoxRef}
          className="terminal-scroll max-h-96 min-h-[240px] overflow-auto px-6 py-4 font-mono text-xs leading-relaxed"
        >
          {errorMsg ? (
            <p className="text-red-400">{errorMsg}</p>
          ) : filteredLines.length > 0 ? (
            filteredLines.map((line, i) => (
              <div
                key={`${i}-${line.slice(0, 16)}`}
                className={`whitespace-pre-wrap break-words py-[1px] ${classifyLine(line)}`}
              >
                {line}
              </div>
            ))
          ) : selectedRun?.status === 'in_progress' && source === 'unavailable' ? (
            <div className="space-y-1.5 text-zinc-300">
              <p className="font-medium text-white">
                Le run {selectedRun.workflow === 'videos' ? 'Feed Videos' : 'Shorts'} #{selectedRun.runNumber} est actuellement en cours sur GitHub Actions.
              </p>
              <p className="text-zinc-400">
                Il a été lancé avant l&apos;activation de la télémétrie en direct : son flux de logs en temps réel et la lecture du solde Stars dans Profil démarreront automatiquement dès le prochain cycle relancé.
              </p>
            </div>
          ) : (
            <p className="text-zinc-400">
              {loading
                ? 'Chargement des logs en cours…'
                : query || filterMode !== 'all'
                  ? 'Aucune ligne ne correspond à ce filtre.'
                  : 'Aucune ligne de journal disponible pour ce run.'}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
