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
      <section className="bento-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/[0.05] dark:border-white/[0.07]">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold tracking-tight text-[#111113] dark:text-white">
              {isUsingAfreeCapture ? 'Écran réel AFree (Run #15)' : 'Aperçu et enregistreur'}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-slate-400">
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
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                recordingMode
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'bg-[#F4F4F6] dark:border dark:border-white/10 dark:bg-[#1E2338] text-[#111113] dark:text-slate-200 hover:bg-[#EBEBED] dark:hover:bg-[#262C46]'
              }`}
            >
              <Circle className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              <span>{recordingMode ? 'Arrêter' : 'Enregistrer'}</span>
            </button>
            <button
              type="button"
              onClick={onStartStop}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 ${
                isRunning
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-[#111113] dark:bg-[#8B5CF6] hover:bg-zinc-800 dark:hover:bg-[#7C3AED]'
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
              className="rounded-full bg-[#F4F4F6] dark:border dark:border-white/10 dark:bg-[#1E2338] p-1.5 text-zinc-600 dark:text-slate-300 hover:bg-[#EBEBED] dark:hover:bg-[#262C46] hover:text-[#111113] dark:hover:text-white transition-colors"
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
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F4F6] dark:border dark:border-white/10 dark:bg-[#1E2338] px-3 py-1 text-xs font-medium text-[#111113] dark:text-slate-200 hover:bg-[#EBEBED] dark:hover:bg-[#262C46] transition-colors whitespace-nowrap shrink-0"
            >
              <ImagePlus className="h-3.5 w-3.5 text-zinc-600 dark:text-slate-300" aria-hidden="true" />
              <span>{uploadedScreenshotUrl ? 'Changer la capture' : 'Autre capture'}</span>
            </button>
            {uploadedScreenshotUrl && (
              <button
                type="button"
                onClick={() => onUploadScreenshot(null)}
                aria-label="Revenir à la capture AFree par défaut"
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-zinc-500 dark:text-slate-400 hover:bg-[#F4F4F6] dark:hover:bg-white/10 hover:text-red-600 dark:hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Revenir à AFree</span>
              </button>
            )}
            {isUsingAfreeCapture && (
              <button
                type="button"
                onClick={() => setShowHotspots((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showHotspots
                    ? 'bg-[#F3C644] text-[#111113]'
                    : 'bg-[#F4F4F6] dark:border dark:border-white/10 dark:bg-[#1E2338] text-zinc-600 dark:text-slate-300 hover:bg-[#EBEBED] dark:hover:bg-[#262C46]'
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
                className="rounded-full bg-[#F4F4F6] dark:border dark:border-white/10 dark:bg-[#1E2338] px-2.5 py-1 text-xs font-medium text-[#111113] dark:text-slate-200 hover:bg-[#EBEBED] dark:hover:bg-[#262C46] whitespace-nowrap"
              >
                + Pause 3s
              </button>
              <button
                type="button"
                onClick={() => onRecordQuickAction('swipe')}
                className="rounded-full bg-[#F4F4F6] dark:border dark:border-white/10 dark:bg-[#1E2338] px-2.5 py-1 text-xs font-medium text-[#111113] dark:text-slate-200 hover:bg-[#EBEBED] dark:hover:bg-[#262C46] whitespace-nowrap"
              >
                + Swipe haut
              </button>
              <button
                type="button"
                onClick={() => onRecordQuickAction('screenshot')}
                className="inline-flex items-center gap-1 rounded-full bg-[#F4F4F6] dark:border dark:border-white/10 dark:bg-[#1E2338] px-2.5 py-1 text-xs font-medium text-[#111113] dark:text-slate-200 hover:bg-[#EBEBED] dark:hover:bg-[#262C46] whitespace-nowrap"
              >
                <Camera className="h-3 w-3" aria-hidden="true" />
                <span>+ Capture</span>
              </button>
            </div>
          )}
        </div>

        {/* Android phone frame (exact 9:20 ratio for 1080x2400) */}
        <div className="mt-3 flex flex-col items-center">
          <div className="w-[228px] rounded-[22px] border-[6px] border-[#111113] dark:border-[#2C3250] bg-[#0A0E17] p-1 shadow-[0_10px_28px_rgba(17,17,19,0.18)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.65)]">
            <div className="mx-auto mb-1 h-1 w-12 rounded-full bg-zinc-800" />

            <div
              ref={screenRef}
              data-testid="android-screen"
              onClick={handleScreenClick}
              className={`relative h-[480px] w-[216px] overflow-hidden rounded-[12px] bg-zinc-900 text-white select-none ${
                recordingMode
                  ? 'cursor-crosshair ring-2 ring-red-500'
                  : activeCoordPickStepId
                  ? 'cursor-crosshair ring-2 ring-[#F3C644]'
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
                  <div className="flex items-center justify-between px-3.5 pt-2 pb-1.5 text-[10px] font-mono text-zinc-300">
                    <span>08:00</span>
                    <span className="truncate max-w-[130px] text-zinc-400">{config.packageName}</span>
                    <span>ADB</span>
                  </div>

                  <div className="flex h-[calc(100%-28px)] flex-col justify-between p-3.5">
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
                      <div className="text-xs font-semibold text-zinc-100">
                        Audit Vidéo APK
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-zinc-400">
                        {isAppLaunched ? `Clip #${String(currentVideoIndex).padStart(2, '0')}` : 'Veille'}
                      </div>
                    </div>

                    <div className="my-3 flex flex-1 flex-col items-center justify-center rounded-xl border border-zinc-800 bg-[#0A0E17] p-4 text-center">
                      <Video
                        className={`h-8 w-8 ${
                          isAppLaunched ? 'text-[#F3C644]' : 'text-zinc-600'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="mt-2.5 text-xs font-medium text-zinc-200">
                        {isAppLaunched
                          ? `Vidéo en file d’audit #${currentVideoIndex}`
                          : 'Émulateur prêt (API ' + config.androidApiLevel + ')'}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-zinc-400">
                        {activeStep ? activeStep.label : "En attente du lancement de l'APK"}
                      </div>
                      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className="h-full bg-[#F3C644] transition-all duration-300"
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
                            ? 'bg-emerald-500 text-zinc-950 scale-[0.97]'
                            : 'bg-[#F3C644] text-[#111113]'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{primaryButtonLabel}</span>
                      </div>
                      <div
                        className={`flex items-center justify-center rounded-lg border px-3 py-2 text-xs font-medium transition-transform ${
                          isConfirmTapNow
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 scale-[0.97]'
                            : 'border-zinc-700 bg-zinc-800/80 text-zinc-300'
                        }`}
                      >
                        Confirmer / Suivant
                      </div>
                    </div>
                  </div>
                </>
              )}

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
                          : 'border-amber-300/60 bg-amber-400/10 hover:border-amber-300 hover:bg-amber-400/25'
                      }`}
                    />
                  );
                })}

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
                        : 'border-amber-300 bg-[#F3C644] text-[#111113]'
                    }`}
                  >
                    {i + 1}
                  </div>
                );
              })}

              {tapEffect && (
                <div
                  key={tapEffect.key}
                  style={{ left: `${tapEffect.xPct}%`, top: `${tapEffect.yPct}%` }}
                  className="pointer-events-none absolute h-10 w-10 rounded-full border-2 border-emerald-400 bg-emerald-400/25 animate-tap-ripple"
                />
              )}
            </div>
          </div>

          <div className="mt-2 min-h-[18px] text-center font-mono text-[11px] text-zinc-600 dark:text-slate-300">
            {hoveredEl ? (
              <span>
                {hoveredEl.label}
                {hoveredEl.resourceId ? ` · ID: ${hoveredEl.resourceId}` : ''}
                {hoveredEl.contentDesc ? ` · desc: ${hoveredEl.contentDesc}` : ''}
                {` · (${hoveredEl.center.x}, ${hoveredEl.center.y})`}
              </span>
            ) : lastClickedLabel ? (
              <span className="text-emerald-700 dark:text-emerald-400">Dernier clic : {lastClickedLabel}</span>
            ) : isUsingAfreeCapture ? (
              <span className="text-zinc-400 dark:text-slate-500">
                Capture Run #15 (1080×2400) : survolez ou cliquez un bouton
              </span>
            ) : null}
          </div>
        </div>

        {/* Simulation metrics row */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-[#F8F8FA] dark:border dark:border-white/[0.07] dark:bg-[#141727] px-2 py-2">
            <div className="text-[11px] text-zinc-500 dark:text-slate-400">Vidéos auditées</div>
            <div
              data-testid="audited-counter"
              className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#111113] dark:text-white"
            >
              {auditedCount} / {config.auditLoopCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#F8F8FA] dark:border dark:border-white/[0.07] dark:bg-[#141727] px-2 py-2">
            <div className="text-[11px] text-zinc-500 dark:text-slate-400">Vidéo active</div>
            <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#111113] dark:text-white">
              #{String(currentVideoIndex).padStart(2, '0')}
            </div>
          </div>
          <div className="rounded-xl bg-[#F8F8FA] dark:border dark:border-white/[0.07] dark:bg-[#141727] px-2 py-2">
            <div className="text-[11px] text-zinc-500 dark:text-slate-400">État</div>
            <div className="mt-0.5 text-xs font-semibold text-[#111113] dark:text-white">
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

      {/* Live ADB / UIAutomator simulation logs in obsidian frame */}
      <section className="bento-card overflow-hidden !bg-[#0A0E17]">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0F1523] px-5 py-2.5">
          <h3 className="text-xs font-semibold text-zinc-200">
            Journal d’exécution ADB / UIAutomator2
          </h3>
          <span className="font-mono text-[11px] tabular-nums text-zinc-400">
            {logs.length} entrée(s)
          </span>
        </div>
        <div
          data-testid="simulation-logs"
          className="terminal-scroll max-h-44 overflow-y-auto px-5 py-3 space-y-1 font-mono text-xs"
        >
          {logs.length === 0 ? (
            <p className="py-2 text-zinc-400">
              Cliquez sur un bouton AFree ou sur « Simuler » pour tester votre séquence.
            </p>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="flex items-start gap-2 leading-relaxed">
                <span className="shrink-0 tabular-nums text-zinc-500">{entry.timestamp}</span>
                <span
                  className={
                    entry.level === 'success'
                      ? 'text-emerald-400'
                      : entry.level === 'action'
                      ? 'text-amber-300'
                      : entry.level === 'warn'
                      ? 'text-orange-300'
                      : 'text-zinc-300'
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
