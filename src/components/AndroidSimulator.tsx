import React, { useRef } from 'react';
import {
  CheckCircle2,
  Circle,
  ImagePlus,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Video,
} from 'lucide-react';
import type { ApkAutomationConfig, AutomationStep, SimulationLogEntry } from '../utils/types';

interface AndroidSimulatorProps {
  config: ApkAutomationConfig;
  isRunning: boolean;
  recordingMode: boolean;
  uploadedScreenshotUrl: string | null;
  activeStep: AutomationStep | null;
  currentVideoIndex: number;
  auditedCount: number;
  tapEffect: { xPct: number; yPct: number; key: number } | null;
  activeCoordPickStepId: string | null;
  logs: SimulationLogEntry[];
  onStartStop: () => void;
  onReset: () => void;
  onToggleRecording: () => void;
  onUploadScreenshot: (url: string | null) => void;
  onPickScreenCoords: (x: number, y: number) => void;
  onRecordQuickAction: (action: 'wait' | 'swipe') => void;
}

export function AndroidSimulator({
  config,
  isRunning,
  recordingMode,
  uploadedScreenshotUrl,
  activeStep,
  currentVideoIndex,
  auditedCount,
  tapEffect,
  activeCoordPickStepId,
  logs,
  onStartStop,
  onReset,
  onToggleRecording,
  onUploadScreenshot,
  onPickScreenCoords,
  onRecordQuickAction,
}: AndroidSimulatorProps) {
  const screenRef = useRef<HTMLDivElement | null>(null);
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);

  const primaryTapTextStep = config.steps.find((s) => s.type === 'tap_text');
  const primaryButtonLabel = primaryTapTextStep?.targetText?.trim() || 'Auditer la vidéo';

  const coordSteps = config.steps.filter((s) => s.type === 'tap_coords');
  const isScreenInteractive = Boolean(activeCoordPickStepId || recordingMode);

  const handleScreenClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isScreenInteractive || !screenRef.current) return;
    const rect = screenRef.current.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const androidX = Math.round(relX * config.screenWidth);
    const androidY = Math.round(relY * config.screenHeight);
    onPickScreenCoords(androidX, androidY);
  };

  const handleScreenshotChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUploadScreenshot(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const isAuditingTapNow =
    activeStep?.type === 'tap_text' || activeStep?.type === 'tap_id';
  const isConfirmTapNow = activeStep?.type === 'tap_coords';
  const isAppLaunched = activeStep !== null || auditedCount > 0 || logs.length > 0;

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Aperçu & Enregistreur Écran
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {activeCoordPickStepId
                ? 'Mode ciblage actif : cliquez sur l’écran ci-dessous pour enregistrer (X, Y).'
                : recordingMode
                ? 'Enregistrement actif : cliquez sur votre écran Android pour enregistrer chaque geste.'
                : 'Simule le lancement de l’APK ou enregistre vos clics sur une capture réelle.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleRecording}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                recordingMode
                  ? 'border-red-600 bg-red-600 text-white hover:bg-red-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Circle className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>{recordingMode ? 'Arrêter enregistrement' : 'Enregistrer mes clics'}</span>
            </button>
            <button
              type="button"
              onClick={onStartStop}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 ${
                isRunning
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {isRunning ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Lancer la simulation</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onReset}
              aria-label="Réinitialiser la simulation"
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Screenshot & recording helper toolbar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <input
              ref={screenshotInputRef}
              type="file"
              accept="image/*"
              aria-label="Importer une capture d'écran de l'APK"
              onChange={handleScreenshotChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => screenshotInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{uploadedScreenshotUrl ? 'Changer la capture' : 'Importer capture APK'}</span>
            </button>
            {uploadedScreenshotUrl && (
              <button
                type="button"
                onClick={() => onUploadScreenshot(null)}
                aria-label="Supprimer la capture d'écran importée"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retirer</span>
              </button>
            )}
          </div>
          {recordingMode && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onRecordQuickAction('wait')}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                + Pause 3s
              </button>
              <button
                type="button"
                onClick={() => onRecordQuickAction('swipe')}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                + Swipe haut
              </button>
            </div>
          )}
        </div>

        {/* Simulation metrics row */}
        <div className="mt-4 grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 py-2.5 text-center">
          <div className="px-2">
            <div className="text-xs text-slate-500">Vidéos auditées</div>
            <div
              data-testid="audited-counter"
              className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900"
            >
              {auditedCount} / {config.auditLoopCount}
            </div>
          </div>
          <div className="px-2">
            <div className="text-xs text-slate-500">Vidéo active</div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
              #{String(currentVideoIndex).padStart(2, '0')}
            </div>
          </div>
          <div className="px-2">
            <div className="text-xs text-slate-500">État</div>
            <div className="mt-0.5 text-sm font-semibold text-slate-900">
              {isRunning ? 'Exécution' : auditedCount > 0 ? 'Terminé / Pause' : 'Inactif'}
            </div>
          </div>
        </div>

        {/* Android phone frame */}
        <div className="mt-4 flex justify-center">
          <div className="w-[238px] rounded-[26px] border-[6px] border-slate-900 bg-slate-950 p-1.5 shadow-sm">
            {/* Speaker notch */}
            <div className="mx-auto mb-1.5 h-1.5 w-14 rounded-full bg-slate-800" />

            {/* Screen viewport (scaled Android frame) */}
            <div
              ref={screenRef}
              data-testid="android-screen"
              onClick={handleScreenClick}
              className={`relative h-[395px] w-full overflow-hidden rounded-[18px] bg-slate-900 text-white select-none ${
                recordingMode
                  ? 'cursor-crosshair ring-2 ring-red-500'
                  : activeCoordPickStepId
                  ? 'cursor-crosshair ring-2 ring-blue-500'
                  : ''
              }`}
            >
              {uploadedScreenshotUrl ? (
                <img
                  src={uploadedScreenshotUrl}
                  alt="Capture d'écran de l'application APK"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-fill pointer-events-none"
                />
              ) : (
                <>
                  {/* Android status bar */}
                  <div className="flex items-center justify-between px-3.5 pt-2 pb-1.5 text-[10px] font-mono text-slate-300">
                    <span>08:00</span>
                    <span className="truncate max-w-[130px] text-slate-400">{config.packageName}</span>
                    <span>ADB</span>
                  </div>

                  {/* Simulated APK UI */}
                  <div className="flex h-[calc(100%-28px)] flex-col justify-between p-3.5">
                    {/* App header */}
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                      <div className="text-xs font-semibold text-slate-100">
                        Audit Vidéo APK
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-slate-400">
                        {isAppLaunched ? `Clip #${String(currentVideoIndex).padStart(2, '0')}` : 'Veille'}
                      </div>
                    </div>

                    {/* Video preview area */}
                    <div className="my-3 flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-950/90 p-4 text-center">
                      <Video
                        className={`h-8 w-8 ${
                          isAppLaunched ? 'text-blue-400' : 'text-slate-600'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="mt-2.5 text-xs font-medium text-slate-200">
                        {isAppLaunched
                          ? `Vidéo en file d’audit #${currentVideoIndex}`
                          : 'Émulateur prêt (API ' + config.androidApiLevel + ')'}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-400">
                        {activeStep ? activeStep.label : "En attente du lancement de l'APK"}
                      </div>
                      {/* Progress bar */}
                      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-blue-500 transition-all duration-300"
                          style={{
                            width: isAppLaunched
                              ? `${Math.min(100, Math.round((auditedCount / Math.max(1, config.auditLoopCount)) * 100))}%`
                              : '0%',
                          }}
                        />
                      </div>
                    </div>

                    {/* Target interactive APK buttons */}
                    <div className="space-y-2 pb-2">
                      <div
                        className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-transform ${
                          isAuditingTapNow
                            ? 'bg-emerald-500 text-slate-950 scale-[0.97]'
                            : 'bg-blue-600 text-white'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{primaryButtonLabel}</span>
                      </div>
                      <div
                        className={`flex items-center justify-center rounded-lg border px-3 py-2 text-xs font-medium transition-transform ${
                          isConfirmTapNow
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 scale-[0.97]'
                            : 'border-slate-700 bg-slate-800/80 text-slate-300'
                        }`}
                      >
                        Confirmer / Suivant
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Saved tap coordinate markers */}
              {coordSteps.map((step, i) => {
                const xPct = ((step.x ?? 540) / config.screenWidth) * 100;
                const yPct = ((step.y ?? 1800) / config.screenHeight) * 100;
                const selected = activeCoordPickStepId === step.id;
                return (
                  <div
                    key={step.id}
                    title={`${step.label} (${step.x}, ${step.y})`}
                    style={{ left: `${xPct}%`, top: `${yPct}%` }}
                    className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full border font-mono text-[10px] font-bold ${
                      selected
                        ? 'border-white bg-blue-600 text-white ring-4 ring-blue-500/40'
                        : 'border-amber-300 bg-amber-500/80 text-slate-950'
                    }`}
                  >
                    {i + 1}
                  </div>
                );
              })}

              {/* Tap ripple animation */}
              {tapEffect && (
                <div
                  key={tapEffect.key}
                  style={{ left: `${tapEffect.xPct}%`, top: `${tapEffect.yPct}%` }}
                  className="pointer-events-none absolute h-10 w-10 rounded-full border-2 border-emerald-400 bg-emerald-400/25 animate-tap-ripple"
                />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Live ADB / UIAutomator simulation logs */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-200">
          <h3 className="text-xs font-semibold text-slate-700">
            Journal d’exécution ADB / UIAutomator2
          </h3>
          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            {logs.length} entrée(s)
          </span>
        </div>
        <div
          data-testid="simulation-logs"
          className="mt-2.5 max-h-44 overflow-y-auto space-y-1 font-mono text-xs"
        >
          {logs.length === 0 ? (
            <p className="py-3 text-slate-400">
              Cliquez sur « Lancer la simulation » pour tester le déroulement complet du bot.
            </p>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="flex items-start gap-2 leading-relaxed">
                <span className="shrink-0 tabular-nums text-slate-400">{entry.timestamp}</span>
                <span
                  className={
                    entry.level === 'success'
                      ? 'text-emerald-700'
                      : entry.level === 'action'
                      ? 'text-blue-700'
                      : entry.level === 'warn'
                      ? 'text-amber-700'
                      : 'text-slate-700'
                  }
                >
                  {entry.message}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
