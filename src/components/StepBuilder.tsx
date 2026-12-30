import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Crosshair,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ApkAutomationConfig,
  AutomationStep,
  StepType,
  ValidationIssue,
} from '../utils/types';
import { parseApkFileBuffer, type ParsedApkMetadata } from '../utils/apkParser';
import { STEP_TYPE_META } from '../utils/workflowGenerator';

interface StepBuilderProps {
  config: ApkAutomationConfig;
  issues: ValidationIssue[];
  activeCoordPickStepId: string | null;
  activeSimStepId: string | null;
  onUpdateConfig: (patch: Partial<ApkAutomationConfig>) => void;
  onUpdateStep: (stepId: string, patch: Partial<AutomationStep>) => void;
  onAddStep: (type: StepType) => void;
  onRemoveStep: (stepId: string) => void;
  onMoveStep: (index: number, direction: -1 | 1) => void;
  onTogglePickCoords: (stepId: string) => void;
  onRestorePreset: () => void;
  onApkImported?: (meta: ParsedApkMetadata, fileName: string) => void;
}

const STEP_TYPES_ORDER: StepType[] = [
  'launch_app',
  'login_afree',
  'like_unliked',
  'wait',
  'tap_text',
  'tap_id',
  'tap_coords',
  'swipe',
  'screenshot',
];

export function StepBuilder({
  config,
  issues,
  activeCoordPickStepId,
  activeSimStepId,
  onUpdateConfig,
  onUpdateStep,
  onAddStep,
  onRemoveStep,
  onMoveStep,
  onTogglePickCoords,
  onRestorePreset,
  onApkImported,
}: StepBuilderProps) {
  const apkInputRef = useRef<HTMLInputElement | null>(null);
  const [apkStatus, setApkStatus] = useState<{
    fileName: string;
    meta?: ParsedApkMetadata;
    error?: string;
  } | null>(null);

  const issueForField = (field: string) => issues.find((i) => i.field === field)?.message;

  const handleApkFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const meta = await parseApkFileBuffer(buffer);
      onUpdateConfig({
        ...(meta.packageName ? { packageName: meta.packageName } : {}),
        ...(meta.mainActivity ? { mainActivity: meta.mainActivity } : {}),
        apkSourceMode: 'repo_path',
        apkRepoPath: file.name,
      });
      setApkStatus({ fileName: file.name, meta });
      onApkImported?.(meta, file.name);
    } catch (err) {
      setApkStatus({
        fileName: file.name,
        error: err instanceof Error ? err.message : "Impossible d'analyser cet APK.",
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Application Android cible */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Application Android cible
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Importez votre <span className="font-mono text-xs">app.apk</span> pour détecter automatiquement son identifiant, ou saisissez-le ci-dessous.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <input
              ref={apkInputRef}
              type="file"
              accept=".apk,application/vnd.android.package-archive"
              aria-label="Importer un fichier APK"
              onChange={handleApkFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => apkInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Analyser app.apk</span>
            </button>
          </div>
        </div>

        {apkStatus && (
          <div className="mt-3 text-xs">
            {apkStatus.error ? (
              <p className="text-red-600">{apkStatus.fileName} · {apkStatus.error}</p>
            ) : (
              <p className="text-emerald-700">
                {apkStatus.fileName} analysé · Package{' '}
                <span className="font-mono">{apkStatus.meta?.packageName ?? 'inconnu'}</span> · Activité{' '}
                <span className="font-mono">{apkStatus.meta?.mainActivity ?? 'inconnue'}</span>
                {apkStatus.meta?.versionName ? ` · v${apkStatus.meta.versionName}` : ''}
              </p>
            )}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1.45fr_0.65fr]">
          <div>
            <label htmlFor="apk-package-name" className="block text-xs font-medium text-slate-700">
              Package ID Android
            </label>
            <input
              id="apk-package-name"
              type="text"
              value={config.packageName}
              onChange={(e) => onUpdateConfig({ packageName: e.target.value })}
              placeholder="com.exemple.videoaudit"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            {issueForField('packageName') && (
              <p className="mt-1 text-xs text-red-600">{issueForField('packageName')}</p>
            )}
          </div>

          <div>
            <label htmlFor="apk-main-activity" className="block text-xs font-medium text-slate-700">
              Activité principale
            </label>
            <input
              id="apk-main-activity"
              type="text"
              value={config.mainActivity}
              onChange={(e) => onUpdateConfig({ mainActivity: e.target.value })}
              placeholder=".MainActivity"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            {issueForField('mainActivity') && (
              <p className="mt-1 text-xs text-red-600">{issueForField('mainActivity')}</p>
            )}
          </div>

          <div>
            <label htmlFor="apk-loop-count" className="block text-xs font-medium text-slate-700">
              Vidéos à auditer par session
            </label>
            <input
              id="apk-loop-count"
              type="number"
              min={1}
              max={500}
              value={config.auditLoopCount}
              onChange={(e) =>
                onUpdateConfig({
                  auditLoopCount: Math.max(1, Number.parseInt(e.target.value || '1', 10) || 1),
                })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono tabular-nums text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            {issueForField('auditLoopCount') && (
              <p className="mt-1 text-xs text-red-600">{issueForField('auditLoopCount')}</p>
            )}
          </div>
        </div>
      </section>

      {/* Séquence d'actions automatisées */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Séquence d’actions automatiques
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Définissez le démarrage initial puis les clics répétés pour chaque vidéo auditée.
            </p>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {config.steps.filter((s) => !s.inAuditLoop).length} init ·{' '}
            {config.steps.filter((s) => s.inAuditLoop).length} boucle
          </span>
        </div>

        <label className="mt-3 flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={config.includeVideosTab !== false}
            onChange={(e) => onUpdateConfig({ includeVideosTab: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
          />
          <span>
            Enchaîner automatiquement sur <span className="font-medium text-slate-900">Accueil → Videos</span> après{' '}
            <span className="font-medium text-slate-900">Shorts</span> (lecture + J’aime dès que le cœur n’est plus grisé)
          </span>
        </label>

        {config.steps.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-slate-900">Aucune étape configurée</p>
            <p className="mt-1 text-sm text-slate-500">
              Ajoutez une action ci-dessous ou restaurez la séquence d’audit vidéo par défaut.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onAddStep('launch_app')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ajouter un lancement</span>
              </button>
              <button
                type="button"
                onClick={onRestorePreset}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restaurer le modèle vidéo</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {config.steps.map((step, index) => {
              const meta = STEP_TYPE_META[step.type];
              const stepIssue = issueForField(`step:${step.id}`);
              const isPicking = activeCoordPickStepId === step.id;
              const isSimActive = activeSimStepId === step.id;

              return (
                <div
                  key={step.id}
                  data-testid="step-row"
                  className={`py-4 transition-colors ${
                    isSimActive ? 'bg-blue-50/60 -mx-5 px-5' : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 sm:gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-xs font-semibold tabular-nums text-slate-700">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-medium text-slate-700">{meta.shortLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{step.inAuditLoop ? "Boucle d'audit vidéo" : 'Démarrage unique'}</span>
                          {isSimActive && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-blue-700">En cours</span>
                            </>
                          )}
                        </div>
                        <input
                          type="text"
                          aria-label={`Libellé de l'étape ${index + 1}`}
                          value={step.label}
                          onChange={(e) => onUpdateStep(step.id, { label: e.target.value })}
                          className="mt-1 w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 -ml-1.5 text-sm font-medium text-slate-900 hover:border-slate-200 focus:border-blue-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 pl-10 sm:pl-0">
                      <button
                        type="button"
                        onClick={() => onUpdateStep(step.id, { inAuditLoop: !step.inAuditLoop })}
                        aria-label={`Basculer mode boucle pour ${step.label}`}
                        className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          step.inAuditLoop
                            ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {step.inAuditLoop ? 'Dans la boucle' : 'Init unique'}
                      </button>
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => onMoveStep(index, -1)}
                        aria-label={`Monter l'étape ${step.label}`}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:pointer-events-none"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={index === config.steps.length - 1}
                        onClick={() => onMoveStep(index, 1)}
                        aria-label={`Descendre l'étape ${step.label}`}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:pointer-events-none"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveStep(step.id)}
                        aria-label={`Supprimer l'étape ${step.label}`}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Step specific parameters */}
                  <div className="mt-3 pl-10">
                    {step.type === 'login_afree' && (
                      <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                        <p className="text-xs text-slate-600">
                          Séquence : <span className="font-medium text-slate-900">{step.profileTabText ?? 'Profile'}</span> →{' '}
                          <span className="font-medium text-slate-900">{step.signInButtonText ?? 'Sign in'}</span> → Email &amp; Mot de passe → calcul{' '}
                          <span className="font-medium text-slate-900">« {step.captchaHintText ?? 'Solve the sum'} »</span> →{' '}
                          <span className="font-medium text-slate-900">{step.signInButtonText ?? 'Sign in'}</span>.
                        </p>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor={`email-secret-${step.id}`}
                              className="block text-[11px] font-medium text-slate-600"
                            >
                              Secret GitHub (Email)
                            </label>
                            <input
                              id={`email-secret-${step.id}`}
                              type="text"
                              value={step.emailSecretName ?? 'AFREE_EMAIL'}
                              onChange={(e) =>
                                onUpdateStep(step.id, { emailSecretName: e.target.value.toUpperCase() })
                              }
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`pw-secret-${step.id}`}
                              className="block text-[11px] font-medium text-slate-600"
                            >
                              Secret GitHub (Mot de passe)
                            </label>
                            <input
                              id={`pw-secret-${step.id}`}
                              type="text"
                              value={step.passwordSecretName ?? 'AFREE_PASSWORD'}
                              onChange={(e) =>
                                onUpdateStep(step.id, { passwordSecretName: e.target.value.toUpperCase() })
                              }
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          <div>
                            <label
                              htmlFor={`profile-tab-${step.id}`}
                              className="block text-[11px] font-medium text-slate-600"
                            >
                              Onglet initial
                            </label>
                            <input
                              id={`profile-tab-${step.id}`}
                              type="text"
                              value={step.profileTabText ?? 'Profile'}
                              onChange={(e) =>
                                onUpdateStep(step.id, { profileTabText: e.target.value })
                              }
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`signin-btn-${step.id}`}
                              className="block text-[11px] font-medium text-slate-600"
                            >
                              Bouton connexion
                            </label>
                            <input
                              id={`signin-btn-${step.id}`}
                              type="text"
                              value={step.signInButtonText ?? 'Sign in'}
                              onChange={(e) =>
                                onUpdateStep(step.id, { signInButtonText: e.target.value })
                              }
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`captcha-hint-${step.id}`}
                              className="block text-[11px] font-medium text-slate-600"
                            >
                              Libellé captcha
                            </label>
                            <input
                              id={`captcha-hint-${step.id}`}
                              type="text"
                              value={step.captchaHintText ?? 'Solve the sum'}
                              onChange={(e) =>
                                onUpdateStep(step.id, { captchaHintText: e.target.value })
                              }
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Vos identifiants ne sont jamais stockés ici ni dans le dépôt : ajoutez{' '}
                          <span className="font-mono">{step.emailSecretName ?? 'AFREE_EMAIL'}</span> et{' '}
                          <span className="font-mono">{step.passwordSecretName ?? 'AFREE_PASSWORD'}</span> dans GitHub → Settings → Secrets.
                        </p>
                      </div>
                    )}

                    {step.type === 'like_unliked' && (
                      <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          <div>
                            <label
                              htmlFor={`like-resid-${step.id}`}
                              className="block text-[11px] font-medium text-slate-600"
                            >
                              Resource-ID cœur
                            </label>
                            <input
                              id={`like-resid-${step.id}`}
                              type="text"
                              value={step.resourceId ?? 'short-like'}
                              onChange={(e) =>
                                onUpdateStep(step.id, { resourceId: e.target.value })
                              }
                              placeholder="short-like"
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`like-watch-${step.id}`}
                              className="block text-[11px] font-medium text-slate-600"
                            >
                              Lecture min (s)
                            </label>
                            <input
                              id={`like-watch-${step.id}`}
                              type="number"
                              min={1}
                              max={60}
                              value={step.minWatchSec ?? 3}
                              onChange={(e) =>
                                onUpdateStep(step.id, {
                                  minWatchSec: Math.max(1, Number.parseInt(e.target.value || '1', 10) || 1),
                                })
                              }
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono tabular-nums text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`like-wait-${step.id}`}
                              className="block text-[11px] font-medium text-slate-600"
                            >
                              Attente cœur actif (s)
                            </label>
                            <input
                              id={`like-wait-${step.id}`}
                              type="number"
                              min={5}
                              max={90}
                              value={step.maxWaitSec ?? 20}
                              onChange={(e) =>
                                onUpdateStep(step.id, {
                                  maxWaitSec: Math.max(5, Number.parseInt(e.target.value || '5', 10) || 5),
                                })
                              }
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono tabular-nums text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Attend que le bouton J’aime soit non grisé, ignore si déjà en cœur blanc sur cercle orange, sinon clique.
                        </p>
                      </div>
                    )}

                    {step.type === 'tap_text' && (
                      <div className="flex flex-wrap items-center gap-3">
                        <label
                          htmlFor={`text-${step.id}`}
                          className="text-xs font-medium text-slate-600"
                        >
                          Texte exact du bouton :
                        </label>
                        <input
                          id={`text-${step.id}`}
                          type="text"
                          value={step.targetText ?? ''}
                          onChange={(e) => onUpdateStep(step.id, { targetText: e.target.value })}
                          placeholder="Auditer la vidéo"
                          className="w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                      </div>
                    )}

                    {step.type === 'tap_id' && (
                      <div className="flex flex-wrap items-center gap-3">
                        <label
                          htmlFor={`resid-${step.id}`}
                          className="text-xs font-medium text-slate-600"
                        >
                          Resource-ID Android :
                        </label>
                        <input
                          id={`resid-${step.id}`}
                          type="text"
                          value={step.resourceId ?? ''}
                          onChange={(e) => onUpdateStep(step.id, { resourceId: e.target.value })}
                          placeholder="btn_audit_video"
                          className="w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                      </div>
                    )}

                    {step.type === 'tap_coords' && (
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1.5">
                          <label htmlFor={`x-${step.id}`} className="text-xs text-slate-600">
                            X
                          </label>
                          <input
                            id={`x-${step.id}`}
                            type="number"
                            min={0}
                            max={config.screenWidth}
                            value={step.x ?? 540}
                            onChange={(e) =>
                              onUpdateStep(step.id, {
                                x: Number.parseInt(e.target.value || '0', 10) || 0,
                              })
                            }
                            className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono tabular-nums text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label htmlFor={`y-${step.id}`} className="text-xs text-slate-600">
                            Y
                          </label>
                          <input
                            id={`y-${step.id}`}
                            type="number"
                            min={0}
                            max={config.screenHeight}
                            value={step.y ?? 1800}
                            onChange={(e) =>
                              onUpdateStep(step.id, {
                                y: Number.parseInt(e.target.value || '0', 10) || 0,
                              })
                            }
                            className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono tabular-nums text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => onTogglePickCoords(step.id)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            isPicking
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isPicking ? 'Cliquez sur l’écran →' : "Pointer sur l'écran"}</span>
                        </button>
                      </div>
                    )}

                    {step.type === 'wait' && (
                      <div className="flex flex-wrap items-center gap-3">
                        <label
                          htmlFor={`wait-${step.id}`}
                          className="text-xs font-medium text-slate-600"
                        >
                          Durée (secondes) :
                        </label>
                        <input
                          id={`wait-${step.id}`}
                          type="number"
                          min={1}
                          max={120}
                          value={step.durationSec ?? 3}
                          onChange={(e) =>
                            onUpdateStep(step.id, {
                              durationSec: Math.max(1, Number.parseInt(e.target.value || '1', 10) || 1),
                            })
                          }
                          className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono tabular-nums text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                    )}

                    {step.type === 'swipe' && (
                      <div className="flex flex-wrap items-center gap-3">
                        <label
                          htmlFor={`swipe-${step.id}`}
                          className="text-xs font-medium text-slate-600"
                        >
                          Direction :
                        </label>
                        <select
                          id={`swipe-${step.id}`}
                          value={step.swipeDirection ?? 'up'}
                          onChange={(e) =>
                            onUpdateStep(step.id, {
                              swipeDirection: e.target.value as 'up' | 'down' | 'left' | 'right',
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        >
                          <option value="up">Vers le haut (vidéo suivante)</option>
                          <option value="down">Vers le bas (vidéo précédente)</option>
                          <option value="left">Vers la gauche</option>
                          <option value="right">Vers la droite</option>
                        </select>
                      </div>
                    )}

                    {stepIssue && <p className="mt-1.5 text-xs text-red-600">{stepIssue}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Quick add toolbar */}
        <div className="mt-4 border-t border-slate-200 pt-4">
          <div className="text-xs font-medium text-slate-600 mb-2.5">Ajouter une étape :</div>
          <div className="flex flex-wrap gap-2">
            {STEP_TYPES_ORDER.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => onAddStep(type)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>{STEP_TYPE_META[type].title}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
