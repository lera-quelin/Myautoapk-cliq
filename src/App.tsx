import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileArchive, Menu } from 'lucide-react';
import { AndroidSimulator } from './components/AndroidSimulator';
import { EarningsDashboard } from './components/EarningsDashboard';
import { RepoFilesViewer } from './components/RepoFilesViewer';
import { ScheduleDeployView } from './components/ScheduleDeployView';
import { Sidebar, type WorkspaceTab } from './components/Sidebar';
import { StepBuilder } from './components/StepBuilder';
import {
  INITIAL_VERIFIED_RUNS,
  type AuditRunRecord,
} from './utils/metrics';
import type {
  ApkAutomationConfig,
  AutomationStep,
  SimulationLogEntry,
  StepType,
} from './utils/types';
import {
  addStep,
  createDefaultConfig,
  generateAllRepoFiles,
  removeStep,
  reorderSteps,
  validateConfig,
} from './utils/workflowGenerator';
import { buildZipArchive } from './utils/zipBuilder';
import type { AfreeUiElement } from './utils/afreeElements';

const STORAGE_KEY = 'myautoapp_apk_config_v4';
const PREV_STORAGE_KEY = 'myautoapp_apk_config_v3';
const LEGACY_STORAGE_KEY = 'myautoapp_apk_config_v2';
const RUNS_STORAGE_KEY = 'myautoapp_production_runs_v1';

function loadInitialRuns(): AuditRunRecord[] {
  try {
    const raw = window.localStorage.getItem(RUNS_STORAGE_KEY);
    if (!raw) return INITIAL_VERIFIED_RUNS;
    const parsed = JSON.parse(raw) as AuditRunRecord[];
    if (!Array.isArray(parsed) || parsed.length === 0) return INITIAL_VERIFIED_RUNS;
    return parsed;
  } catch {
    return INITIAL_VERIFIED_RUNS;
  }
}

function loadInitialConfig(): ApkAutomationConfig {
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem(PREV_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return createDefaultConfig();
    const parsed = JSON.parse(raw) as ApkAutomationConfig;
    if (!parsed || !Array.isArray(parsed.steps)) return createDefaultConfig();
    if (parsed.repoName === 'Myautoapp-apk') {
      parsed.repoName = 'Myautoapk-cliq';
    }
    if (parsed.packageName === 'com.exemple.videoaudit') {
      parsed.packageName = 'com.arround.afree';
      parsed.mainActivity = 'com.arround.afree.MainActivity';
    }
    if (parsed.packageName === 'com.arround.afree') {
      const defaults = createDefaultConfig();
      const hasV4 = Boolean(window.localStorage.getItem(STORAGE_KEY));
      if (!hasV4) {
        return {
          ...parsed,
          auditLoopCount: parsed.auditLoopCount === 15 ? defaults.auditLoopCount : parsed.auditLoopCount,
          includeVideosTab: false,
          steps: defaults.steps,
        };
      }
      parsed.includeVideosTab = false;
    }
    return parsed;
  } catch {
    return createDefaultConfig();
  }
}

function nowTimeStr(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

export default function App() {
  const [config, setConfig] = useState<ApkAutomationConfig>(loadInitialConfig);
  const [runs, setRuns] = useState<AuditRunRecord[]>(loadInitialRuns);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeCoordPickStepId, setActiveCoordPickStepId] = useState<string | null>(null);
  const [recordingMode, setRecordingMode] = useState(false);
  const [uploadedScreenshotUrl, setUploadedScreenshotUrl] = useState<string | null>(null);

  // Simulation state
  const [simRunning, setSimRunning] = useState(false);
  const [activeSimStepId, setActiveSimStepId] = useState<string | null>(null);
  const [currentVideoIndex, setCurrentVideoIndex] = useState(1);
  const [auditedCount, setAuditedCount] = useState(0);
  const [tapEffect, setTapEffect] = useState<{ xPct: number; yPct: number; key: number } | null>(null);
  const [logs, setLogs] = useState<SimulationLogEntry[]>([]);

  const simTimerRef = useRef<number | null>(null);
  const simCursorRef = useRef<{ phase: 'setup' | 'loop'; stepIdx: number; loopIter: number }>({
    phase: 'setup',
    stepIdx: 0,
    loopIter: 1,
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RUNS_STORAGE_KEY, JSON.stringify(runs));
    } catch {
      // Ignore storage quota errors
    }
  }, [runs]);

  const issues = useMemo(() => validateConfig(config), [config]);
  const repoFiles = useMemo(() => generateAllRepoFiles(config), [config]);

  const appendLog = useCallback((level: SimulationLogEntry['level'], message: string) => {
    setLogs((prev) => [
      ...prev.slice(-80),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTimeStr(),
        level,
        message,
      },
    ]);
  }, []);

  const stopSimulationTimer = useCallback(() => {
    if (simTimerRef.current !== null) {
      window.clearTimeout(simTimerRef.current);
      simTimerRef.current = null;
    }
  }, []);

  const resetSimulation = useCallback(() => {
    stopSimulationTimer();
    setSimRunning(false);
    setActiveSimStepId(null);
    setCurrentVideoIndex(1);
    setAuditedCount(0);
    setTapEffect(null);
    setLogs([]);
    simCursorRef.current = { phase: 'setup', stepIdx: 0, loopIter: 1 };
  }, [stopSimulationTimer]);

  useEffect(() => {
    if (!simRunning) {
      stopSimulationTimer();
      return;
    }

    const setupSteps = config.steps.filter((s) => !s.inAuditLoop);
    const loopSteps = config.steps.filter((s) => s.inAuditLoop);
    const totalLoops = Math.max(1, config.auditLoopCount);

    if (setupSteps.length === 0 && loopSteps.length === 0) {
      setSimRunning(false);
      return;
    }

    const scheduleNext = () => {
      const cursor = simCursorRef.current;
      let currentStep: AutomationStep | undefined;

      if (cursor.phase === 'setup') {
        if (cursor.stepIdx < setupSteps.length) {
          currentStep = setupSteps[cursor.stepIdx];
          cursor.stepIdx += 1;
        } else {
          cursor.phase = 'loop';
          cursor.stepIdx = 0;
        }
      }

      if (!currentStep && cursor.phase === 'loop') {
        if (loopSteps.length === 0 || cursor.loopIter > totalLoops) {
          setSimRunning(false);
          setActiveSimStepId(null);
          appendLog(
            'success',
            `Session terminée : ${totalLoops}/${totalLoops} vidéos auditées avec succès.`
          );
          return;
        }
        currentStep = loopSteps[cursor.stepIdx];
        cursor.stepIdx += 1;
      }

      if (!currentStep) {
        simTimerRef.current = window.setTimeout(scheduleNext, 100);
        return;
      }

      const activeIter = cursor.phase === 'loop' ? cursor.loopIter : 0;
      setActiveSimStepId(currentStep.id);
      if (activeIter > 0) {
        setCurrentVideoIndex(activeIter);
      }

      // Log and trigger visual cue
      const prefix = activeIter > 0 ? `[vidéo ${activeIter}/${totalLoops}]` : '[init]';
      if (currentStep.type === 'launch_app') {
        appendLog(
          'info',
          `${prefix} adb shell am start -W -n ${config.packageName}/${config.mainActivity}`
        );
      } else if (currentStep.type === 'login_afree') {
        appendLog(
          'action',
          `${prefix} ${currentStep.profileTabText ?? 'Profile'} → ${currentStep.signInButtonText ?? 'Sign in'} → ${currentStep.emailSecretName ?? 'AFREE_EMAIL'} / ${currentStep.passwordSecretName ?? 'AFREE_PASSWORD'} (masqués) → captcha → EULA Continue → Accueil`
        );
        setTapEffect({ xPct: 90, yPct: 94.5, key: Date.now() });
      } else if (currentStep.type === 'like_unliked') {
        appendLog(
          'action',
          `${prefix} Lecture ${currentStep.minWatchSec ?? 3}s → vérification '${currentStep.resourceId ?? 'short-like'}' actif & non orange → J'aime`
        );
        setTapEffect({ xPct: 92, yPct: 53, key: Date.now() });
      } else if (currentStep.type === 'wait') {
        appendLog(
          'info',
          `${prefix} Pause ${currentStep.durationSec ?? 3}s (${currentStep.label})`
        );
      } else if (currentStep.type === 'tap_text') {
        appendLog(
          'action',
          `${prefix} u2(text="${currentStep.targetText ?? ''}").click()`
        );
        const tx = currentStep.x ?? (currentStep.targetText?.toLowerCase() === 'retry' ? 985 : undefined);
        const ty = currentStep.y ?? (currentStep.targetText?.toLowerCase() === 'retry' ? 198 : undefined);
        setTapEffect({
          xPct: tx !== undefined ? (tx / config.screenWidth) * 100 : 50,
          yPct: ty !== undefined ? (ty / config.screenHeight) * 100 : 76,
          key: Date.now(),
        });
      } else if (currentStep.type === 'tap_id') {
        appendLog(
          'action',
          `${prefix} u2(resourceId="${currentStep.resourceId ?? ''}").click()`
        );
        setTapEffect({ xPct: 50, yPct: 76, key: Date.now() });
      } else if (currentStep.type === 'tap_coords') {
        const x = currentStep.x ?? 540;
        const y = currentStep.y ?? 1800;
        appendLog('action', `${prefix} adb shell input tap ${x} ${y}`);
        setTapEffect({
          xPct: (x / config.screenWidth) * 100,
          yPct: (y / config.screenHeight) * 100,
          key: Date.now(),
        });
      } else if (currentStep.type === 'swipe') {
        appendLog(
          'action',
          `${prefix} Balayage écran (${currentStep.swipeDirection ?? 'up'}) → vidéo suivante`
        );
      } else if (currentStep.type === 'screenshot') {
        appendLog(
          'success',
          `${prefix} Capture enregistrée → artifacts/audit_video_${String(Math.max(1, activeIter)).padStart(3, '0')}.png`
        );
      }

      // Advance loop iteration after last loop step
      if (cursor.phase === 'loop' && cursor.stepIdx >= loopSteps.length) {
        const completed = cursor.loopIter;
        setAuditedCount(completed);
        cursor.stepIdx = 0;
        cursor.loopIter += 1;
      }

      const stepDelayMs = currentStep.type === 'wait' ? 650 : 520;
      simTimerRef.current = window.setTimeout(scheduleNext, stepDelayMs);
    };

    simTimerRef.current = window.setTimeout(scheduleNext, 180);
    return () => stopSimulationTimer();
  }, [
    simRunning,
    config.steps,
    config.auditLoopCount,
    config.packageName,
    config.mainActivity,
    config.screenWidth,
    config.screenHeight,
    appendLog,
    stopSimulationTimer,
  ]);

  const handleToggleSimulation = () => {
    if (simRunning) {
      setSimRunning(false);
      appendLog('warn', 'Simulation mise en pause par l’utilisateur.');
      return;
    }
    if (auditedCount >= config.auditLoopCount) {
      resetSimulation();
    }
    if (logs.length === 0) {
      appendLog(
        'info',
        `Connexion UIAutomator2 à l'émulateur Android API ${config.androidApiLevel}...`
      );
    }
    setSimRunning(true);
  };

  const handleUpdateConfig = (patch: Partial<ApkAutomationConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleUpdateStep = (stepId: string, patch: Partial<AutomationStep>) => {
    setConfig((prev) => ({
      ...prev,
      steps: prev.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)),
    }));
  };

  const handleAddStep = (type: StepType) => {
    setConfig((prev) => ({
      ...prev,
      steps: addStep(prev.steps, type),
    }));
  };

  const handleRemoveStep = (stepId: string) => {
    if (activeCoordPickStepId === stepId) {
      setActiveCoordPickStepId(null);
    }
    setConfig((prev) => ({
      ...prev,
      steps: removeStep(prev.steps, stepId),
    }));
  };

  const handleMoveStep = (index: number, direction: -1 | 1) => {
    setConfig((prev) => ({
      ...prev,
      steps: reorderSteps(prev.steps, index, index + direction),
    }));
  };

  const handlePickScreenCoords = (x: number, y: number) => {
    setTapEffect({
      xPct: (x / config.screenWidth) * 100,
      yPct: (y / config.screenHeight) * 100,
      key: Date.now(),
    });

    if (activeCoordPickStepId) {
      handleUpdateStep(activeCoordPickStepId, { x, y });
      setActiveCoordPickStepId(null);
      return;
    }

    if (recordingMode) {
      setConfig((prev) => ({
        ...prev,
        steps: addStep(prev.steps, 'tap_coords', {
          label: `Clic manuel (${x}, ${y})`,
          x,
          y,
          inAuditLoop: true,
        }),
      }));
      appendLog('action', `[enregistreur] + Clic tactile enregistré (${x}, ${y})`);
    }
  };

  const handleToggleRecording = () => {
    if (!recordingMode) {
      setSimRunning(false);
      setActiveCoordPickStepId(null);
      setRecordingMode(true);
      appendLog(
        'info',
        "Mode enregistrement actif : cliquez sur l'écran pour enregistrer vos gestes."
      );
    } else {
      setRecordingMode(false);
      appendLog('success', 'Enregistrement manuel terminé.');
    }
  };

  const handleClickAfreeElement = (el: AfreeUiElement) => {
    setTapEffect({
      xPct: (el.center.x / config.screenWidth) * 100,
      yPct: (el.center.y / config.screenHeight) * 100,
      key: Date.now(),
    });

    // Clicking any AFree button automatically enables recording feedback and appends the smartest step
    if (el.resourceId) {
      setConfig((prev) => ({
        ...prev,
        steps: addStep(prev.steps, 'tap_id', {
          label: `Cliquer sur ${el.label}`,
          resourceId: el.resourceId,
          inAuditLoop: true,
        }),
      }));
      appendLog('action', `[AFree] + tap_id("${el.resourceId}") — ${el.label}`);
    } else if (el.contentDesc) {
      setConfig((prev) => ({
        ...prev,
        steps: addStep(prev.steps, 'tap_text', {
          label: `Cliquer sur ${el.label}`,
          targetText: el.contentDesc,
          inAuditLoop: true,
        }),
      }));
      appendLog('action', `[AFree] + tap_text("${el.contentDesc}") — ${el.label}`);
    } else {
      setConfig((prev) => ({
        ...prev,
        steps: addStep(prev.steps, 'tap_coords', {
          label: `Cliquer sur ${el.label}`,
          x: el.center.x,
          y: el.center.y,
          inAuditLoop: true,
        }),
      }));
      appendLog('action', `[AFree] + tap_coords(${el.center.x}, ${el.center.y}) — ${el.label}`);
    }
  };

  const handleRecordQuickAction = (action: 'wait' | 'swipe' | 'screenshot') => {
    if (action === 'wait') {
      setConfig((prev) => ({
        ...prev,
        steps: addStep(prev.steps, 'wait', {
          label: 'Pause enregistrée (3s)',
          durationSec: 3,
          inAuditLoop: true,
        }),
      }));
      appendLog('info', '[enregistreur] + Pause 3s ajoutée');
    } else if (action === 'swipe') {
      setConfig((prev) => ({
        ...prev,
        steps: addStep(prev.steps, 'swipe', {
          label: 'Swipe vers le haut',
          swipeDirection: 'up',
          inAuditLoop: true,
        }),
      }));
      appendLog('action', '[enregistreur] + Swipe haut ajouté');
    } else {
      setConfig((prev) => ({
        ...prev,
        steps: addStep(prev.steps, 'screenshot', {
          label: "Capturer la preuve d'audit",
          inAuditLoop: true,
        }),
      }));
      appendLog('success', "[enregistreur] + Capture d'écran ajoutée");
    }
  };

  const handleResetDefaults = () => {
    resetSimulation();
    setRecordingMode(false);
    setActiveCoordPickStepId(null);
    setConfig(createDefaultConfig());
  };

  const handleDownloadZip = () => {
    const archive = buildZipArchive(
      repoFiles.map((file) => ({ path: file.path, content: file.content }))
    );
    const copy = new Uint8Array(archive.length);
    copy.set(archive);
    const blob = new Blob([copy.buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.repoName || 'Myautoapp-apk'}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        config={config}
        issueCount={issues.length}
        onResetDefaults={handleResetDefaults}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean SaaS Dashboard Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir le menu"
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 truncate">
                {config.repoOwner}
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {config.repoName}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FileArchive className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Télécharger le ZIP</span>
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">
            {/* Page title & unboxed metadata */}
            <div className="mb-6">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                {activeTab === 'dashboard' && 'Dashboard des clics J’aime confirmés'}
                {activeTab === 'editor' && "Studio d'automatisation APK"}
                {activeTab === 'files' && 'Fichiers du dépôt GitHub Actions'}
                {activeTab === 'schedule' && 'Planification & Déploiement GitHub'}
              </h1>
              <div className="mt-1 flex flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2 text-xs text-slate-500">
                <span>github.com/{config.repoOwner}/{config.repoName}</span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                {activeTab === 'dashboard' ? (
                  <span className="tabular-nums">1 clic confirmé = 0,1 star · 1 000 stars = 1 USDT</span>
                ) : (
                  <span className="tabular-nums">
                    {config.auditLoopCount.toLocaleString('fr-FR')} vidéos / exécution · <span className="font-mono">{config.cronExpression}</span>
                  </span>
                )}
              </div>
            </div>

            {activeTab === 'dashboard' && (
              <EarningsDashboard
                runs={runs}
                onUpdateRuns={setRuns}
              />
            )}

            {activeTab === 'editor' && (
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
                <div className="xl:col-span-7">
                  <StepBuilder
                    config={config}
                    issues={issues}
                    activeCoordPickStepId={activeCoordPickStepId}
                    activeSimStepId={activeSimStepId}
                    onUpdateConfig={handleUpdateConfig}
                    onUpdateStep={handleUpdateStep}
                    onAddStep={handleAddStep}
                    onRemoveStep={handleRemoveStep}
                    onMoveStep={handleMoveStep}
                    onTogglePickCoords={(id) => {
                      setRecordingMode(false);
                      setActiveCoordPickStepId((prev) => (prev === id ? null : id));
                    }}
                    onRestorePreset={handleResetDefaults}
                    onApkImported={(meta, fileName) => {
                      appendLog(
                        'success',
                        `${fileName} analysé : ${meta.packageName ?? 'package inconnu'} / ${meta.mainActivity ?? 'activité inconnue'}`
                      );
                    }}
                  />
                </div>
                <div className="xl:col-span-5 xl:sticky xl:top-24">
                  <AndroidSimulator
                    config={config}
                    isRunning={simRunning}
                    recordingMode={recordingMode}
                    uploadedScreenshotUrl={uploadedScreenshotUrl}
                    activeStep={
                      config.steps.find((s) => s.id === activeSimStepId) ?? null
                    }
                    currentVideoIndex={currentVideoIndex}
                    auditedCount={auditedCount}
                    tapEffect={tapEffect}
                    activeCoordPickStepId={activeCoordPickStepId}
                    logs={logs}
                    onStartStop={handleToggleSimulation}
                    onReset={resetSimulation}
                    onToggleRecording={handleToggleRecording}
                    onUploadScreenshot={setUploadedScreenshotUrl}
                    onPickScreenCoords={handlePickScreenCoords}
                    onClickAfreeElement={handleClickAfreeElement}
                    onRecordQuickAction={handleRecordQuickAction}
                  />
                </div>
              </div>
            )}

            {activeTab === 'files' && (
              <RepoFilesViewer files={repoFiles} />
            )}

            {activeTab === 'schedule' && (
              <ScheduleDeployView
                config={config}
                issues={issues}
                onUpdateConfig={handleUpdateConfig}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
