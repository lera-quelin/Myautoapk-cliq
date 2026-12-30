export type StepType =
  | 'launch_app'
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
  swipeDirection?: 'up' | 'down' | 'left' | 'right';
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
