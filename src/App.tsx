import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  CalendarClock,
  Clock,
  FileArchive,
  FolderCode,
  LayoutGrid,
  Lock,
  Menu,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { AndroidSimulator } from './components/AndroidSimulator';
import { CoverPinGate, type PinGateMode } from './components/CoverPinGate';
import { EarningsDashboard } from './components/EarningsDashboard';
import { RepoFilesViewer } from './components/RepoFilesViewer';
import { ScheduleDeployView } from './components/ScheduleDeployView';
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

type WorkspaceTab = 'dashboard' | 'editor' | 'files' | 'schedule';

const NAV_ITEMS: { id: WorkspaceTab; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Tableau de bord', Icon: LayoutGrid },
  { id: 'editor', label: 'Scénario Bot', Icon: SlidersHorizontal },
  { id: 'files', label: 'Fichiers Dépôt', Icon: FolderCode },
  { id: 'schedule', label: 'Planification', Icon: CalendarClock },
];

const STORAGE_KEY = 'myautoapp_apk_config_v4';
const PREV_STORAGE_KEY = 'myautoapp_apk_config_v3';
const LEGACY_STORAGE_KEY = 'myautoapp_apk_config_v2';
const RUNS_STORAGE_KEY = 'myautoapp_production_runs_v1';
const THEME_STORAGE_KEY = 'myautoapp_theme_v1';

type ThemeMode = 'dark' | 'light';

function loadInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage read error
  }
  return 'dark';
}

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
      parsed.steps = parsed.steps.map((s) =>
        s.id === 'step-open-shorts' && (s.x === undefined || s.y === undefined)
          ? { ...s, x: 180, y: 2145 }
          : s
      );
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

function BrandMark() {
  const gradId = React.useId();
  return (
    <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#A78BFA" />
          <stop offset="55%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#F3C644" />
        </linearGradient>
      </defs>
      <path
        d="M14 2.5C15.1 9.6 18.4 12.9 25.5 14C18.4 15.1 15.1 18.4 14 25.5C12.9 18.4 9.6 15.1 2.5 14C9.6 12.9 12.9 9.6 14 2.5Z"
        className="fill-[#111113] dark:hidden"
      />
      <path
        d="M14 2.5C15.1 9.6 18.4 12.9 25.5 14C18.4 15.1 15.1 18.4 14 25.5C12.9 18.4 9.6 15.1 2.5 14C9.6 12.9 12.9 9.6 14 2.5Z"
        fill={`url(#${gradId})`}
        className="hidden dark:block"
      />
      <circle cx="14" cy="14" r="2.6" className="fill-[#F5F5F6] dark:fill-[#131520]" />
    </svg>
  );
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);
  const [config, setConfig] = useState<ApkAutomationConfig>(loadInitialConfig);
  const [runs, setRuns] = useState<AuditRunRecord[]>(loadInitialRuns);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [livePolling, setLivePolling] = useState(true);
  const [activeCoordPickStepId, setActiveCoordPickStepId] = useState<string | null>(null);
  const [recordingMode, setRecordingMode] = useState(false);
  const [uploadedScreenshotUrl, setUploadedScreenshotUrl] = useState<string | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<PinGateMode>('loading');
  const [authSource, setAuthSource] = useState<'env' | 'setup' | 'none'>('none');

  const checkAuthStatus = useCallback(async () => {
    setAuthMode('loading');
    try {
      const resp = await fetch('/api/auth/status', { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as {
        configured?: boolean;
        source?: 'env' | 'setup' | 'none';
      };
      const nextSource = data.source ?? (data.configured ? 'setup' : 'none');
      setAuthSource(nextSource);
      setAuthMode(data.configured ? 'unlock' : 'setup');
    } catch {
      setAuthMode('error');
    }
  }, []);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  const handleUnlocked = useCallback((token: string, source: 'env' | 'setup') => {
    setAuthSource(source);
    setAuthToken(token);
  }, []);

  const handleUnauthorized = useCallback(() => {
    setAuthToken(null);
    void checkAuthStatus();
  }, [checkAuthStatus]);

  const handleLock = useCallback(async () => {
    const token = authToken;
    setAuthToken(null);
    setMobileMenuOpen(false);
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
      } catch {
        // Ignore network failure during logout cleanup
      }
    }
    void checkAuthStatus();
  }, [authToken, checkAuthStatus]);

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write error
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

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

    if (el.resourceId) {
      setConfig((prev) => ({
        ...prev,
        steps: addStep(prev.steps, 'tap_id', {
          label: `Cliquer sur ${el.label}`,
          resourceId: el.resourceId,
          inAuditLoop: true,
        }),
      }));
      appendLog('action', `[AFree] + tap_id("${el.resourceId}") (${el.label})`);
    } else if (el.contentDesc) {
      setConfig((prev) => ({
        ...prev,
        steps: addStep(prev.steps, 'tap_text', {
          label: `Cliquer sur ${el.label}`,
          targetText: el.contentDesc,
          inAuditLoop: true,
        }),
      }));
      appendLog('action', `[AFree] + tap_text("${el.contentDesc}") (${el.label})`);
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
      appendLog('action', `[AFree] + tap_coords(${el.center.x}, ${el.center.y}) (${el.label})`);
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
    a.download = `${config.repoName || 'Myautoapk-cliq'}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const scrollToSection = (sectionId: string) => {
    setActiveTab('dashboard');
    window.setTimeout(() => {
      const el = document.getElementById(sectionId);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const activeRunsCount = runs.filter(
    (r) => r.status === 'in_progress' || r.status === 'queued'
  ).length;

  if (!authToken) {
    return (
      <CoverPinGate
        mode={authMode}
        source={authSource}
        onRetryStatus={() => void checkAuthStatus()}
        onUnlocked={handleUnlocked}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F5F6] text-[#111113] dark:bg-transparent dark:text-slate-100 flex overflow-x-clip">
      {/* Desktop Left Circular Icon Rail */}
      <aside
        aria-label="Barre de navigation latérale"
        className="hidden md:flex w-[68px] shrink-0 flex-col items-center justify-between py-4 sticky top-0 h-screen"
      >
        <div className="flex flex-col items-center gap-7">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            title={config.repoName || 'Myautoapk-cliq'}
            aria-label="Retour au tableau de bord"
            className="flex h-10 w-10 items-center justify-center rounded-full transition-transform hover:scale-105"
          >
            <BrandMark />
          </button>

          <nav aria-label="Navigation principale" className="flex flex-col items-center gap-3">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  title={label}
                  aria-label={label}
                  aria-current={active ? 'page' : undefined}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-all ${
                    active
                      ? 'bg-[#111113] text-white shadow-[0_4px_12px_rgba(17,17,19,0.22)] dark:bg-gradient-to-br dark:from-violet-600 dark:to-indigo-500 dark:shadow-[0_6px_18px_rgba(139,92,246,0.45)]'
                      : 'bg-white/90 text-zinc-600 shadow-[0_1px_3px_rgba(17,17,19,0.06)] hover:bg-white hover:text-[#111113] dark:border dark:border-white/10 dark:bg-[#1B1F32] dark:text-slate-400 dark:hover:border-violet-400/35 dark:hover:bg-[#232841] dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
              );
            })}

            <div className="my-1 h-px w-6 bg-zinc-300/70 dark:bg-white/10" aria-hidden="true" />

            <button
              type="button"
              onClick={() => scrollToSection('slots-breakdown-panel')}
              title="Détails par date et créneau"
              aria-label="Aller aux créneaux horaires"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-zinc-600 shadow-[0_1px_3px_rgba(17,17,19,0.06)] hover:bg-white hover:text-[#111113] dark:border dark:border-white/10 dark:bg-[#1B1F32] dark:text-slate-400 dark:hover:border-sky-400/35 dark:hover:bg-[#232841] dark:hover:text-sky-300 transition-all"
            >
              <Clock className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('live-logs-panel')}
              title="Logs en direct"
              aria-label="Aller aux journaux en direct"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-zinc-600 shadow-[0_1px_3px_rgba(17,17,19,0.06)] hover:bg-white hover:text-[#111113] dark:border dark:border-white/10 dark:bg-[#1B1F32] dark:text-slate-400 dark:hover:border-sky-400/35 dark:hover:bg-[#232841] dark:hover:text-sky-300 transition-all"
            >
              <Terminal className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </nav>
        </div>

        <button
          type="button"
          onClick={handleDownloadZip}
          title="Exporter le dépôt ZIP"
          aria-label="Exporter l'archive ZIP"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-zinc-600 shadow-[0_1px_3px_rgba(17,17,19,0.06)] hover:bg-[#111113] hover:text-white dark:border dark:border-white/10 dark:bg-[#1B1F32] dark:text-slate-300 dark:hover:bg-violet-600 dark:hover:text-white transition-all"
        >
          <FileArchive className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Header (compact < 58px) */}
        <header className="sticky top-0 z-30 border-b border-black/[0.06] bg-[#F5F5F6]/95 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#131520]/90 md:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="inline-flex items-center gap-2 font-semibold text-sm text-[#111113] dark:text-white whitespace-nowrap"
            >
              <BrandMark />
              <span>{config.repoName || 'Myautoapk-cliq'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
                title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-zinc-700 shadow-xs dark:border dark:border-violet-400/25 dark:bg-[#1E2235] dark:text-[#F3C644]"
              >
                {theme === 'dark' ? (
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleLock()}
                aria-label="Verrouiller le tableau de bord"
                title="Verrouiller"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-zinc-700 shadow-xs dark:border dark:border-white/10 dark:bg-[#1E2235] dark:text-slate-200"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleDownloadZip}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#111113] px-3 py-1.5 text-xs font-medium text-white dark:bg-violet-600 dark:hover:bg-violet-500 whitespace-nowrap"
              >
                <FileArchive className="h-3.5 w-3.5" aria-hidden="true" />
                <span>ZIP</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label={mobileMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
                aria-expanded={mobileMenuOpen}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-zinc-700 shadow-xs dark:border dark:border-white/10 dark:bg-[#1E2235] dark:text-slate-200"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Menu className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <nav
              aria-label="Navigation mobile"
              className="border-t border-black/[0.06] bg-white px-4 py-2 dark:border-white/10 dark:bg-[#181B2C]"
            >
              <div className="flex flex-col divide-y divide-zinc-100 dark:divide-white/[0.06]">
                {NAV_ITEMS.map(({ id, label, Icon }) => {
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setActiveTab(id);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex items-center gap-2.5 py-2.5 text-left text-sm font-medium ${
                        active
                          ? 'text-[#111113] dark:text-violet-300 font-semibold'
                          : 'text-zinc-500 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          )}
        </header>

        {/* Desktop Top Utility Row (Search Pill + Workspace Switcher + Theme Toggle + Utility Icons) */}
        <div className="mx-auto w-full max-w-[1400px] px-3 pt-3 sm:px-5 lg:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Search Pill */}
            <div className="relative w-full sm:w-[300px] lg:w-[360px]">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400 dark:text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  if (activeTab !== 'dashboard' && e.target.value.trim().length > 0) {
                    setActiveTab('dashboard');
                  }
                }}
                placeholder="Rechercher un run (#83), Shorts, Videos…"
                aria-label="Rechercher un run ou filtrer l'observabilité"
                className="w-full rounded-full bg-[#EBEBED]/90 py-2 pl-9 pr-3.5 text-xs font-medium text-[#111113] placeholder:text-zinc-500 transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-black/10 dark:border dark:border-white/10 dark:bg-[#1C2032]/90 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-violet-400/50 dark:focus:bg-[#22273E] dark:focus:ring-violet-500/25"
              />
            </div>

            {/* Subtle Desktop Quick View Tabs + Circular Action Icons */}
            <div className="hidden sm:flex items-center gap-2">
              <nav
                aria-label="Changement rapide de vue"
                className="hidden xl:flex items-center gap-1 rounded-full bg-[#EBEBED]/80 p-1 dark:border dark:border-white/[0.07] dark:bg-[#1A1E30]/90"
              >
                {NAV_ITEMS.map(({ id, label }) => {
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveTab(id)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                        active
                          ? 'bg-white text-[#111113] shadow-[0_1px_3px_rgba(17,17,19,0.08)] dark:bg-[#2B314E] dark:text-white dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                          : 'text-zinc-600 hover:text-[#111113] dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </nav>

              <button
                type="button"
                onClick={toggleTheme}
                title={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
                aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EBEBED]/90 text-zinc-700 hover:bg-white hover:text-[#111113] dark:border dark:border-violet-400/25 dark:bg-[#1C2032] dark:text-[#F3C644] dark:hover:border-violet-400/45 dark:hover:bg-[#252A42] transition-colors"
              >
                {theme === 'dark' ? (
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('live-logs-panel')}
                title="Ouvrir les logs en direct"
                aria-label="Ouvrir les logs en direct"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EBEBED]/90 text-zinc-700 hover:bg-white hover:text-[#111113] dark:border dark:border-white/10 dark:bg-[#1C2032] dark:text-slate-300 dark:hover:bg-[#252A42] dark:hover:text-white transition-colors"
              >
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setLivePolling((v) => !v)}
                title={livePolling ? 'Suivi automatique actif (15s)' : 'Suivi automatique en pause'}
                aria-label="Basculer le suivi automatique"
                className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                  livePolling
                    ? 'bg-white text-[#111113] shadow-[0_1px_3px_rgba(17,17,19,0.08)] dark:border dark:border-emerald-400/30 dark:bg-[#1C2032] dark:text-emerald-400'
                    : 'bg-[#EBEBED]/90 text-zinc-500 hover:bg-white dark:border dark:border-white/10 dark:bg-[#1C2032] dark:text-slate-400 dark:hover:bg-[#252A42]'
                }`}
              >
                {activeRunsCount > 0 ? (
                  <Activity className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                ) : (
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleLock()}
                title="Verrouiller le tableau de bord"
                aria-label="Verrouiller le tableau de bord"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EBEBED]/90 text-zinc-700 hover:bg-white hover:text-[#111113] dark:border dark:border-white/10 dark:bg-[#1C2032] dark:text-slate-300 dark:hover:border-cyan-400/35 dark:hover:bg-[#252A42] dark:hover:text-cyan-300 transition-colors cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <div
                title={`${config.repoOwner}/${config.repoName}`}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#111113] font-mono text-[11px] font-semibold text-white select-none dark:bg-gradient-to-br dark:from-violet-600 dark:to-sky-500 dark:shadow-[0_4px_14px_rgba(56,189,248,0.3)]"
              >
                {(config.repoOwner || 'LQ').slice(0, 2).toUpperCase()}
              </div>
            </div>
          </div>
        </div>

        {/* Main Workspace Canvas */}
        <main className="flex-1 min-w-0">
          <div className="mx-auto w-full max-w-[1400px] px-3 pt-3 pb-7 sm:px-5 lg:px-6">
            {activeTab === 'dashboard' && (
              <EarningsDashboard
                runs={runs}
                onUpdateRuns={setRuns}
                searchQuery={globalSearch}
                livePolling={livePolling}
                onToggleLivePolling={() => setLivePolling((v) => !v)}
                onDownloadZip={handleDownloadZip}
                authToken={authToken}
                onUnauthorized={handleUnauthorized}
              />
            )}

            {activeTab === 'editor' && (
              <div className="space-y-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#111113] dark:text-white">
                      Studio de scénario Android
                    </h1>
                    <p className="mt-1 text-xs sm:text-sm text-zinc-500 dark:text-slate-400">
                      {config.repoOwner}/{config.repoName} · {config.packageName} · {config.steps.length} étapes configurées ({issues.length === 0 ? 'Valide' : `${issues.length} alerte(s)`})
                    </p>
                  </div>
                </div>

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
                  <div className="xl:col-span-5 xl:sticky xl:top-6">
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
              </div>
            )}

            {activeTab === 'files' && (
              <div className="space-y-6">
                <div>
                  <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#111113] dark:text-white">
                    Code source du dépôt GitHub Actions
                  </h1>
                  <p className="mt-1 text-xs sm:text-sm text-zinc-500 dark:text-slate-400">
                    {config.repoOwner}/{config.repoName} · {repoFiles.length} fichiers prêts pour la synchronisation
                  </p>
                </div>
                <RepoFilesViewer files={repoFiles} />
              </div>
            )}

            {activeTab === 'schedule' && (
              <div className="space-y-6">
                <div>
                  <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#111113] dark:text-white">
                    Planification et déploiement GitHub
                  </h1>
                  <p className="mt-1 text-xs sm:text-sm text-zinc-500 dark:text-slate-400">
                    {config.repoOwner}/{config.repoName} · Émulateur API {config.androidApiLevel} · Cron {config.cronExpression}
                  </p>
                </div>
                <ScheduleDeployView
                  config={config}
                  issues={issues}
                  onUpdateConfig={handleUpdateConfig}
                />
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
