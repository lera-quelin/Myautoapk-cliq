import React, { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Circle,
  Crosshair,
  ImagePlus,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Video,
} from 'lucide-react';
import {
  AFREE_DEFAULT_SCREEN_URL,
  AFREE_ELEMENTS,
  AFREE_SCREEN_HEIGHT,
  AFREE_SCREEN_WIDTH,
  type AfreeUiElement,
} from '../utils/afreeElements';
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
  onClickAfreeElement: (element: AfreeUiElement) => void;
  onRecordQuickAction: (action: 'wait' | 'swipe' | 'screenshot') => void;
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
  onClickAfreeElement,
  onRecordQuickAction,
}: AndroidSimulatorProps) {
  const screenRef = useRef<HTMLDivElement | null>(null);
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);
  const [showHotspots, setShowHotspots] = useState(true);
  const [hoveredEl, setHoveredEl] = useState<AfreeUiElement | null>(null);
  const [lastClickedLabel, setLastClickedLabel] = useState<string | null>(null);

  const isUsingAfreeCapture = !uploadedScreenshotUrl && config.packageName === 'com.arround.afree';
  const displayScreenUrl = uploadedScreenshotUrl ?? (isUsingAfreeCapture ? AFREE_DEFAULT_SCREEN_URL : null);

  const primaryTapTextStep = config.steps.find((s) => s.type === 'tap_text');
  const likeStep = config.steps.find((s) => s.type === 'like_unliked');
  const primaryButtonLabel =
    likeStep?.label?.trim() || primaryTapTextStep?.targetText?.trim() || "J'aime (vidéo active)";

  const coordSteps = config.steps.filter((s) => s.type === 'tap_coords');
  const isScreenInteractive = Boolean(activeCoordPickStepId || recordingMode || isUsingAfreeCapture);

  const handleScreenClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!screenRef.current) return;
    if (!recordingMode && !activeCoordPickStepId) return;
    const rect = screenRef.current.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const androidX = Math.round(relX * config.screenWidth);
    const androidY = Math.round(relY * config.screenHeight);
    setLastClickedLabel(`Position libre (${androidX}, ${androidY})`);
    onPickScreenCoords(androidX, androidY);
  };

  const handleElementClick = (e: React.MouseEvent<HTMLButtonElement>, el: AfreeUiElement) => {
    e.stopPropagation();
    const selectorHint = el.resourceId
      ? `ID: ${el.resourceId}`
      : el.contentDesc
      ? `desc: ${el.contentDesc}`
      : `(${el.center.x}, ${el.center.y})`;
    setLastClickedLabel(`${el.label} · ${selectorHint}`);
    if (activeCoordPickStepId) {
      onPickScreenCoords(el.center.x, el.center.y);
      return;
    }
    onClickAfreeElement(el);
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
    activeStep?.type === 'tap_text' ||
    activeStep?.type === 'tap_id' ||
    activeStep?.type === 'like_unliked';
  const isConfirmTapNow = activeStep?.type === 'tap_coords';
  const isAppLaunched = activeStep !== null || auditedCount > 0 || logs.length > 0;

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              {isUsingAfreeCapture ? 'Écran réel AFree (Run #15)' : 'Aperçu & Enregistreur Écran'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {activeCoordPickStepId
                ? 'Mode ciblage : cliquez sur le bouton voulu pour enregistrer (X, Y).'
                : recordingMode
                ? 'Enregistrement actif : cliquez sur les boutons AFree.'
                : isUsingAfreeCapture
                ? 'Cliquez directement sur un bouton ou activez l’enregistrement.'
                : 'Simule l’APK ou enregistre vos clics sur une capture réelle.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleRecording}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                recordingMode
                  ? 'border-red-600 bg-red-600 text-white hover:bg-red-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Circle className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              <span>{recordingMode ? 'Arrêter' : 'Enregistrer'}</span>
            </button>
            <button
              type="button"
              onClick={onStartStop}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 ${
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
                  <span>Simuler</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onReset}
              aria-label="Réinitialiser la simulation"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Screenshot & recording helper toolbar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{uploadedScreenshotUrl ? 'Changer la capture' : 'Autre capture'}</span>
            </button>
            {uploadedScreenshotUrl && (
              <button
                type="button"
                onClick={() => onUploadScreenshot(null)}
                aria-label="Revenir à la capture AFree par défaut"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Revenir à AFree</span>
              </button>
            )}
            {isUsingAfreeCapture && (
              <button
                type="button"
                onClick={() => setShowHotspots((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showHotspots
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Zones cliquables ({AFREE_ELEMENTS.length})</span>
              </button>
            )}
          </div>
          {recordingMode && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onRecordQuickAction('wait')}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                + Pause 3s
              </button>
              <button
                type="button"
                onClick={() => onRecordQuickAction('swipe')}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                + Swipe haut
              </button>
              <button
                type="button"
                onClick={() => onRecordQuickAction('screenshot')}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Camera className="h-3 w-3" aria-hidden="true" />
                <span>+ Capture</span>
              </button>
            </div>
          )}
        </div>

        {/* Android phone frame (exact 9:20 ratio for 1080x2400) */}
        <div className="mt-3 flex flex-col items-center">
          <div className="w-[228px] rounded-[18px] border-[6px] border-slate-900 bg-slate-950 p-1 shadow-sm">
            {/* Speaker notch */}
            <div className="mx-auto mb-1 h-1 w-12 rounded-full bg-slate-800" />

            {/* Screen viewport (216 x 480 = exact 1080 x 2400 ratio) */}
            <div
              ref={screenRef}
              data-testid="android-screen"
              onClick={handleScreenClick}
              className={`relative h-[480px] w-[216px] overflow-hidden rounded-[8px] bg-slate-900 text-white select-none ${
                recordingMode
                  ? 'cursor-crosshair ring-2 ring-red-500'
                  : activeCoordPickStepId
                  ? 'cursor-crosshair ring-2 ring-blue-500'
                  : isScreenInteractive
                  ? 'cursor-pointer'
                  : ''
              }`}
            >
              {displayScreenUrl ? (
                <img
                  src={displayScreenUrl}
                  alt={
                    isUsingAfreeCapture
                      ? "Capture réelle de l'application AFree (com.arround.afree)"
                      : "Capture d'écran de l'application APK"
                  }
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
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                      <div className="text-xs font-semibold text-slate-100">
                        Audit Vidéo APK
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-slate-400">
                        {isAppLaunched ? `Clip #${String(currentVideoIndex).padStart(2, '0')}` : 'Veille'}
                      </div>
                    </div>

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

              {/* Interactive AFree UI hotspots from Run #15 */}
              {isUsingAfreeCapture &&
                showHotspots &&
                AFREE_ELEMENTS.map((el) => {
                  const left = (el.bounds.x1 / AFREE_SCREEN_WIDTH) * 100;
                  const top = (el.bounds.y1 / AFREE_SCREEN_HEIGHT) * 100;
                  const width = ((el.bounds.x2 - el.bounds.x1) / AFREE_SCREEN_WIDTH) * 100;
                  const height = ((el.bounds.y2 - el.bounds.y1) / AFREE_SCREEN_HEIGHT) * 100;
                  const isHovered = hoveredEl?.id === el.id;
                  return (
                    <button
                      key={el.id}
                      type="button"
                      data-testid={`afree-btn-${el.id}`}
                      aria-label={`Bouton AFree : ${el.label} (${el.center.x}, ${el.center.y})`}
                      title={`${el.label}${el.resourceId ? ` · ID: ${el.resourceId}` : el.contentDesc ? ` · ${el.contentDesc}` : ''} · (${el.center.x}, ${el.center.y})`}
                      onClick={(e) => handleElementClick(e, el)}
                      onMouseEnter={() => setHoveredEl(el)}
                      onMouseLeave={() => setHoveredEl(null)}
                      style={{
                        left: `${left}%`,
                        top: `${top}%`,
                        width: `${width}%`,
                        height: `${height}%`,
                      }}
                      className={`absolute rounded-md border transition-colors cursor-pointer ${
                        isHovered
                          ? 'border-emerald-400 bg-emerald-400/25'
                          : recordingMode
                          ? 'border-red-400/75 bg-red-500/10 hover:border-emerald-400 hover:bg-emerald-400/25'
                          : 'border-sky-300/60 bg-sky-400/10 hover:border-sky-300 hover:bg-sky-400/25'
                      }`}
                    />
                  );
                })}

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
                        : 'border-amber-300 bg-amber-500/90 text-slate-950'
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

          {/* Live element readout below phone frame */}
          <div className="mt-2 min-h-[18px] text-center font-mono text-[11px] text-slate-600">
            {hoveredEl ? (
              <span>
                {hoveredEl.label}
                {hoveredEl.resourceId ? ` · ID: ${hoveredEl.resourceId}` : ''}
                {hoveredEl.contentDesc ? ` · desc: ${hoveredEl.contentDesc}` : ''}
                {` · (${hoveredEl.center.x}, ${hoveredEl.center.y})`}
              </span>
            ) : lastClickedLabel ? (
              <span className="text-emerald-700">Dernier clic : {lastClickedLabel}</span>
            ) : isUsingAfreeCapture ? (
              <span className="text-slate-400">
                Capture Run #15 (1080×2400) — survolez ou cliquez un bouton
              </span>
            ) : null}
          </div>
        </div>

        {/* Simulation metrics row */}
        <div className="mt-3 grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 py-2 text-center">
          <div className="px-2">
            <div className="text-[11px] text-slate-500">Vidéos auditées</div>
            <div
              data-testid="audited-counter"
              className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900"
            >
              {auditedCount} / {config.auditLoopCount}
            </div>
          </div>
          <div className="px-2">
            <div className="text-[11px] text-slate-500">Vidéo active</div>
            <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
              #{String(currentVideoIndex).padStart(2, '0')}
            </div>
          </div>
          <div className="px-2">
            <div className="text-[11px] text-slate-500">État</div>
            <div className="mt-0.5 text-xs font-semibold text-slate-900">
              {recordingMode
                ? 'Enregistrement'
                : isRunning
                ? 'Exécution'
                : auditedCount > 0
                ? 'Terminé / Pause'
                : 'Prêt'}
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
              Cliquez sur un bouton AFree ou sur « Simuler » pour tester votre séquence.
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
