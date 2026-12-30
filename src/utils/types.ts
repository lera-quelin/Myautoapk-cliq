export type StepType =
  | 'launch_app'
  | 'login_afree'
  | 'like_unliked'
  | 'wait'
  | 'tap_text'
  | 'tap_id'
  | 'tap_coords'
  | 'swipe'
  | 'screenshot';

export type ApkSourceMode = 'secret_url' | 'repo_path';

export interface AutomationStep {
  id: string;
  type: StepType;
  label: string;
  targetText?: string;
  resourceId?: string;
  x?: number;
  y?: number;
  durationSec?: number;
  minWatchSec?: number;
  maxWaitSec?: number;
  allowOpenCard?: boolean;
  swipeDirection?: 'up' | 'down' | 'left' | 'right';
  emailSecretName?: string;
  passwordSecretName?: string;
  profileTabText?: string;
  signInButtonText?: string;
  captchaHintText?: string;
  inAuditLoop: boolean;
}

export interface ApkAutomationConfig {
  repoOwner: string;
  repoName: string;
  workflowName: string;
  packageName: string;
  mainActivity: string;
  apkSourceMode: ApkSourceMode;
  apkRepoPath: string;
  androidApiLevel: number;
  cronExpression: string;
  timezoneLabel: string;
  enableManualDispatch: boolean;
  auditLoopCount: number;
  includeVideosTab?: boolean;
  screenWidth: number;
  screenHeight: number;
  steps: AutomationStep[];
}

export interface ValidationIssue {
  field: string;
  message: string;
}

export interface SimulationLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'action' | 'success' | 'warn';
  message: string;
}

export interface GeneratedRepoFile {
  path: string;
  language: 'yaml' | 'python' | 'json' | 'markdown' | 'text';
  description: string;
  content: string;
}
