import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { ApkAutomationConfig, ValidationIssue } from '../utils/types';

interface ScheduleDeployViewProps {
  config: ApkAutomationConfig;
  issues: ValidationIssue[];
  onUpdateConfig: (patch: Partial<ApkAutomationConfig>) => void;
}

const CRON_PRESETS = [
  { label: 'Tous les jours à 08:00 UTC', cron: '0 8 * * *', tz: 'UTC (08:00 chaque matin)' },
  { label: 'Tous les jours à 18:30 UTC', cron: '30 18 * * *', tz: 'UTC (18:30 chaque soir)' },
  { label: 'Du lundi au vendredi à 09:00 UTC', cron: '0 9 * * 1-5', tz: 'UTC (Lun-Ven 09:00)' },
  { label: 'Toutes les 6 heures', cron: '0 */6 * * *', tz: 'UTC (Toutes les 6 heures)' },
];

export function ScheduleDeployView({
  config,
  issues,
  onUpdateConfig,
}: ScheduleDeployViewProps) {
  const issueFor = (field: string) => issues.find((i) => i.field === field)?.message;
  const repoUrl = `https://github.com/${config.repoOwner}/${config.repoName}`;

  return (
    <div className="space-y-6">
      {/* Schedule & APK source configuration */}
      <section className="bento-card p-6">
        <h2 className="text-[15px] font-semibold tracking-tight text-[#111113] dark:text-white">
          Planification quotidienne et source APK
        </h2>
        <p className="mt-0.5 text-xs text-zinc-500 dark:text-slate-400">
          Configurez l’horaire automatique GitHub Actions et la méthode de récupération du fichier APK.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="repo-owner" className="block text-xs font-medium text-zinc-700 dark:text-slate-300">
              Propriétaire GitHub
            </label>
            <input
              id="repo-owner"
              type="text"
              value={config.repoOwner}
              onChange={(e) => onUpdateConfig({ repoOwner: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-[#F8F8FA] px-3 py-2 font-mono text-sm text-[#111113] focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#141727] dark:text-white dark:focus:border-violet-400/50 dark:focus:bg-[#1C2138]"
            />
            {issueFor('repoOwner') && (
              <p className="mt-1 text-xs text-red-600 dark:text-rose-400">{issueFor('repoOwner')}</p>
            )}
          </div>

          <div>
            <label htmlFor="repo-name" className="block text-xs font-medium text-zinc-700 dark:text-slate-300">
              Nom du dépôt GitHub
            </label>
            <input
              id="repo-name"
              type="text"
              value={config.repoName}
              onChange={(e) => onUpdateConfig({ repoName: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-[#F8F8FA] px-3 py-2 font-mono text-sm text-[#111113] focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#141727] dark:text-white dark:focus:border-violet-400/50 dark:focus:bg-[#1C2138]"
            />
            {issueFor('repoName') && (
              <p className="mt-1 text-xs text-red-600 dark:text-rose-400">{issueFor('repoName')}</p>
            )}
          </div>

          <div>
            <label htmlFor="cron-preset" className="block text-xs font-medium text-zinc-700 dark:text-slate-300">
              Fréquence prédéfinie
            </label>
            <select
              id="cron-preset"
              value={
                CRON_PRESETS.some((p) => p.cron === config.cronExpression)
                  ? config.cronExpression
                  : 'custom'
              }
              onChange={(e) => {
                const found = CRON_PRESETS.find((p) => p.cron === e.target.value);
                if (found) {
                  onUpdateConfig({ cronExpression: found.cron, timezoneLabel: found.tz });
                }
              }}
              className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-[#F8F8FA] px-3 py-2 text-sm text-[#111113] focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#141727] dark:text-white dark:focus:border-violet-400/50 dark:focus:bg-[#1C2138]"
            >
              {CRON_PRESETS.map((preset) => (
                <option key={preset.cron} value={preset.cron}>
                  {preset.label}
                </option>
              ))}
              <option value="custom">Expression Cron personnalisée</option>
            </select>
          </div>

          <div>
            <label htmlFor="cron-raw" className="block text-xs font-medium text-zinc-700 dark:text-slate-300">
              Expression Cron (UTC)
            </label>
            <input
              id="cron-raw"
              type="text"
              value={config.cronExpression}
              onChange={(e) =>
                onUpdateConfig({
                  cronExpression: e.target.value,
                  timezoneLabel: `UTC (${e.target.value})`,
                })
              }
              className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-[#F8F8FA] px-3 py-2 font-mono text-sm text-[#111113] focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#141727] dark:text-white dark:focus:border-violet-400/50 dark:focus:bg-[#1C2138]"
            />
            {issueFor('cronExpression') && (
              <p className="mt-1 text-xs text-red-600 dark:text-rose-400">{issueFor('cronExpression')}</p>
            )}
          </div>

          <div>
            <label htmlFor="api-level" className="block text-xs font-medium text-zinc-700 dark:text-slate-300">
              Version émulateur Android
            </label>
            <select
              id="api-level"
              value={config.androidApiLevel}
              onChange={(e) =>
                onUpdateConfig({ androidApiLevel: Number.parseInt(e.target.value, 10) })
              }
              className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-[#F8F8FA] px-3 py-2 text-sm text-[#111113] focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#141727] dark:text-white dark:focus:border-violet-400/50 dark:focus:bg-[#1C2138]"
            >
              <option value={34}>Android 14 (API 34)</option>
              <option value={33}>Android 13 (API 33, Recommandé)</option>
              <option value={31}>Android 12 (API 31)</option>
            </select>
          </div>

          <div>
            <label htmlFor="apk-source-mode" className="block text-xs font-medium text-zinc-700 dark:text-slate-300">
              Source du fichier APK
            </label>
            <select
              id="apk-source-mode"
              value={config.apkSourceMode}
              onChange={(e) =>
                onUpdateConfig({
                  apkSourceMode: e.target.value as 'secret_url' | 'repo_path',
                })
              }
              className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-[#F8F8FA] px-3 py-2 text-sm text-[#111113] focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#141727] dark:text-white dark:focus:border-violet-400/50 dark:focus:bg-[#1C2138]"
            >
              <option value="secret_url">Secret GitHub (APK_DOWNLOAD_URL)</option>
              <option value="repo_path">Fichier commité dans le dépôt</option>
            </select>
          </div>

          {config.apkSourceMode === 'repo_path' && (
            <div className="md:col-span-2">
              <label htmlFor="apk-repo-path" className="block text-xs font-medium text-zinc-700 dark:text-slate-300">
                Chemin relatif de l’APK dans le dépôt
              </label>
              <input
                id="apk-repo-path"
                type="text"
                value={config.apkRepoPath}
                onChange={(e) => onUpdateConfig({ apkRepoPath: e.target.value })}
                placeholder="apk/app-release.apk"
                className="mt-1.5 w-full rounded-xl border border-black/[0.08] bg-[#F8F8FA] px-3 py-2 font-mono text-sm text-[#111113] focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#141727] dark:text-white dark:focus:border-violet-400/50 dark:focus:bg-[#1C2138]"
              />
              {issueFor('apkRepoPath') && (
                <p className="mt-1 text-xs text-red-600 dark:text-rose-400">{issueFor('apkRepoPath')}</p>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center gap-2.5">
          <input
            id="manual-dispatch"
            type="checkbox"
            checked={config.enableManualDispatch}
            onChange={(e) => onUpdateConfig({ enableManualDispatch: e.target.checked })}
            className="h-4 w-4 rounded border-zinc-300 text-[#111113] focus:ring-[#111113] dark:border-slate-600 dark:bg-[#141727] dark:accent-violet-500"
          />
          <label htmlFor="manual-dispatch" className="text-sm text-zinc-700 dark:text-slate-300">
            Autoriser le déclenchement manuel depuis l’onglet Actions (<span className="font-mono text-xs text-sky-600 dark:text-sky-300">workflow_dispatch</span>)
          </label>
        </div>
      </section>

      {/* Step-by-step GitHub deployment guide */}
      <section className="bento-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-black/[0.05] dark:border-white/[0.07]">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight text-[#111113] dark:text-white">
              Mise en ligne sur {config.repoOwner}/{config.repoName}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-slate-400">
              Les fichiers <span className="font-mono text-zinc-700 dark:text-sky-300">.github/workflows/apk-audit-bot.yml</span> et{' '}
              <span className="font-mono text-zinc-700 dark:text-sky-300">automation/</span> sont prêts pour votre dépôt GitHub.
            </p>
          </div>
          <a
            href={repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#111113] px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-violet-600 dark:hover:bg-violet-500 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Ouvrir le dépôt</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>

        <ol className="mt-4 divide-y divide-black/[0.05] dark:divide-white/[0.07] text-sm text-zinc-700 dark:text-slate-300">
          <li className="py-3 flex gap-3">
            <span className="font-mono text-xs font-semibold text-zinc-500 dark:text-violet-400 pt-0.5">01.</span>
            <div>
              <span className="font-medium text-[#111113] dark:text-white">Pousser le projet vers GitHub :</span>{' '}
              connectez ce studio à <span className="font-mono text-xs text-sky-700 dark:text-sky-300">{repoUrl}</span> ou téléchargez l’archive ZIP générée et déposez-la sur la branche <span className="font-mono text-xs">main</span>.
            </div>
          </li>
          <li className="py-3 flex gap-3">
            <span className="font-mono text-xs font-semibold text-zinc-500 dark:text-violet-400 pt-0.5">02.</span>
            <div>
              <span className="font-medium text-[#111113] dark:text-white">Fournir l’APK cible :</span>{' '}
              {config.apkSourceMode === 'secret_url'
                ? 'dans Settings / Secrets and variables / Actions, ajoutez le secret APK_DOWNLOAD_URL pointant vers votre fichier .apk.'
                : `placez votre fichier APK à l'emplacement ${config.apkRepoPath} dans le dépôt.`}
            </div>
          </li>
          {config.steps.some((s) => s.type === 'login_afree') && (
            <li className="py-3 flex gap-3">
              <span className="font-mono text-xs font-semibold text-zinc-500 dark:text-violet-400 pt-0.5">03.</span>
              <div>
                <span className="font-medium text-[#111113] dark:text-white">Ajouter vos identifiants en secrets GitHub :</span>{' '}
                dans <strong>Settings / Secrets and variables / Actions</strong>, créez{' '}
                <span className="font-mono text-xs">AFREE_EMAIL</span> et{' '}
                <span className="font-mono text-xs">AFREE_PASSWORD</span> (jamais écrits en clair dans le code).
              </div>
            </li>
          )}
          <li className="py-3 flex gap-3">
            <span className="font-mono text-xs font-semibold text-zinc-500 dark:text-violet-400 pt-0.5">
              {config.steps.some((s) => s.type === 'login_afree') ? '04.' : '03.'}
            </span>
            <div>
              <span className="font-medium text-[#111113] dark:text-white">Tester immédiatement :</span>{' '}
              ouvrez l’onglet <strong>Actions</strong> sur GitHub, choisissez <strong>{config.workflowName}</strong> puis cliquez sur <strong>Run workflow</strong>.
            </div>
          </li>
          <li className="py-3 flex gap-3">
            <span className="font-mono text-xs font-semibold text-zinc-500 dark:text-violet-400 pt-0.5">
              {config.steps.some((s) => s.type === 'login_afree') ? '05.' : '04.'}
            </span>
            <div>
              <span className="font-medium text-[#111113] dark:text-white">Vérifier les captures :</span>{' '}
              à la fin de chaque exécution quotidienne, récupérez les preuves d’audit vidéo dans la section <strong>Artifacts</strong> du job.
            </div>
          </li>
        </ol>
      </section>
    </div>
  );
}
