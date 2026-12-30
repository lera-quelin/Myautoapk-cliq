import type {
  ApkAutomationConfig,
  AutomationStep,
  GeneratedRepoFile,
  StepType,
  ValidationIssue,
} from './types';

export const STEP_TYPE_META: Record<
  StepType,
  { title: string; shortLabel: string; description: string }
> = {
  launch_app: {
    title: "Lancer l'APK",
    shortLabel: 'Lancement',
    description: "Démarre l'application Android cible via ADB / UIAutomator2.",
  },
  login_afree: {
    title: 'Connexion AFree (+ Captcha + EULA)',
    shortLabel: 'Connexion',
    description:
      "Clique sur Profile → Sign in, saisit vos secrets GitHub, résout « Solve the sum », accepte les conditions (Continue) et revient sur Accueil.",
  },
  like_unliked: {
    title: 'Liker si non liké (Cœur)',
    shortLabel: 'Like cœur',
    description:
      "Lit la vidéo, attend que le cœur soit actif (non grisé), vérifie qu'il n'est pas déjà orange (liké) puis clique J'aime.",
  },
  wait: {
    title: 'Pause / Attente',
    shortLabel: 'Attente',
    description: 'Attend le chargement vidéo ou la transition écran.',
  },
  tap_text: {
    title: 'Cliquer par Texte',
    shortLabel: 'Clic Texte',
    description: "Recherche un bouton par son libellé exact et clique dessus.",
  },
  tap_id: {
    title: 'Cliquer par Resource-ID',
    shortLabel: 'Clic ID',
    description: 'Cible un composant Android via son identifiant XML.',
  },
  tap_coords: {
    title: 'Cliquer par Coordonnées',
    shortLabel: 'Clic X/Y',
    description: "Simule un appui tactile précis aux coordonnées (X, Y).",
  },
  swipe: {
    title: 'Balayer / Défiler',
    shortLabel: 'Swipe',
    description: 'Glisse sur l’écran pour passer à la vidéo suivante.',
  },
  screenshot: {
    title: "Capture d'écran",
    shortLabel: 'Capture',
    description: 'Enregistre une preuve visuelle dans les artifacts GitHub.',
  },
};

export function createDefaultConfig(): ApkAutomationConfig {
  return {
    repoOwner: 'lera-quelin',
    repoName: 'Myautoapk-cliq',
    workflowName: 'Daily APK Video Audit',
    packageName: 'com.arround.afree',
    mainActivity: 'com.arround.afree.MainActivity',
    apkSourceMode: 'repo_path',
    apkRepoPath: 'app.apk',
    androidApiLevel: 34,
    cronExpression: '0 8 * * *',
    timezoneLabel: 'UTC (08:00 chaque matin)',
    enableManualDispatch: true,
    auditLoopCount: 15,
    includeVideosTab: true,
    screenWidth: 1080,
    screenHeight: 2400,
    steps: [
      {
        id: 'step-launch',
        type: 'launch_app',
        label: "Démarrer l'application AFree",
        inAuditLoop: false,
      },
      {
        id: 'step-boot-wait',
        type: 'wait',
        label: 'Attendre le chargement initial',
        durationSec: 5,
        inAuditLoop: false,
      },
      {
        id: 'step-login-afree',
        type: 'login_afree',
        label: 'Connexion AFree + Conditions (Profile → Sign in → Captcha → EULA → Accueil)',
        emailSecretName: 'AFREE_EMAIL',
        passwordSecretName: 'AFREE_PASSWORD',
        profileTabText: 'Profile',
        signInButtonText: 'Sign in',
        captchaHintText: 'Solve the sum',
        inAuditLoop: false,
      },
      {
        id: 'step-open-shorts',
        type: 'tap_text',
        label: "Ouvrir l'onglet Shorts (Accueil)",
        targetText: 'Shorts',
        inAuditLoop: false,
      },
      {
        id: 'step-like-short',
        type: 'like_unliked',
        label: 'Lire puis liker dès cœur actif (ignorer si déjà orange)',
        resourceId: 'short-like',
        minWatchSec: 3,
        maxWaitSec: 20,
        inAuditLoop: true,
      },
      {
        id: 'step-screenshot-short',
        type: 'screenshot',
        label: 'Capturer la preuve vidéo',
        inAuditLoop: true,
      },
      {
        id: 'step-next-short',
        type: 'swipe',
        label: 'Passer à la vidéo suivante (scroll bas)',
        swipeDirection: 'up',
        inAuditLoop: true,
      },
    ],
  };
}

export function validateConfig(config: ApkAutomationConfig): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!config.repoOwner.trim()) {
    issues.push({
      field: 'repoOwner',
      message: 'Le propriétaire GitHub est requis.',
    });
  }
  if (!config.repoName.trim()) {
    issues.push({
      field: 'repoName',
      message: 'Le nom du dépôt GitHub est requis.',
    });
  }
  if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(config.packageName.trim())) {
    issues.push({
      field: 'packageName',
      message: 'Le Package ID Android doit être au format com.domaine.app.',
    });
  }
  if (!config.mainActivity.trim()) {
    issues.push({
      field: 'mainActivity',
      message: "L'activité principale (ex: .MainActivity) est requise.",
    });
  }
  if (config.apkSourceMode === 'repo_path' && !config.apkRepoPath.trim()) {
    issues.push({
      field: 'apkRepoPath',
      message: 'Le chemin du fichier APK dans le dépôt est requis.',
    });
  }
  if (!Number.isInteger(config.auditLoopCount) || config.auditLoopCount < 1 || config.auditLoopCount > 500) {
    issues.push({
      field: 'auditLoopCount',
      message: 'Le nombre de vidéos par session doit être compris entre 1 et 500.',
    });
  }

  const cronParts = config.cronExpression.trim().split(/\s+/);
  if (cronParts.length !== 5) {
    issues.push({
      field: 'cronExpression',
      message: "L'expression Cron doit contenir exactement 5 champs (ex: 0 8 * * *).",
    });
  }

  if (config.steps.length === 0) {
    issues.push({
      field: 'steps',
      message: "Ajoutez au moins une étape d'automatisation.",
    });
  }

  for (const step of config.steps) {
    if (step.type === 'tap_text' && !step.targetText?.trim()) {
      issues.push({
        field: `step:${step.id}`,
        message: `L'étape « ${step.label} » nécessite un texte de bouton cible.`,
      });
    }
    if (step.type === 'tap_id' && !step.resourceId?.trim()) {
      issues.push({
        field: `step:${step.id}`,
        message: `L'étape « ${step.label} » nécessite un Resource-ID Android.`,
      });
    }
    if (step.type === 'like_unliked' && !step.resourceId?.trim()) {
      issues.push({
        field: `step:${step.id}`,
        message: `L'étape « ${step.label} » nécessite un Resource-ID du cœur (ex: short-like).`,
      });
    }
    if (step.type === 'tap_coords') {
      const x = step.x ?? -1;
      const y = step.y ?? -1;
      if (x < 0 || x > config.screenWidth || y < 0 || y > config.screenHeight) {
        issues.push({
          field: `step:${step.id}`,
          message: `Coordonnées hors écran pour « ${step.label} » (${x}, ${y}).`,
        });
      }
    }
    if (step.type === 'login_afree') {
      const secretPattern = /^[A-Z][A-Z0-9_]*$/;
      const emailSecret = step.emailSecretName?.trim() || 'AFREE_EMAIL';
      const passwordSecret = step.passwordSecretName?.trim() || 'AFREE_PASSWORD';
      if (!secretPattern.test(emailSecret) || !secretPattern.test(passwordSecret)) {
        issues.push({
          field: `step:${step.id}`,
          message:
            'Les noms de secrets GitHub doivent être en MAJUSCULES avec underscore (ex: AFREE_EMAIL, AFREE_PASSWORD).',
        });
      }
    }
  }

  return issues;
}

export function addStep(
  steps: AutomationStep[],
  type: StepType,
  overrides: Partial<AutomationStep> = {}
): AutomationStep[] {
  const meta = STEP_TYPE_META[type];
  const id = `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const defaults: AutomationStep = {
    id,
    type,
    label: overrides.label ?? meta.title,
    inAuditLoop: overrides.inAuditLoop ?? (type !== 'launch_app' && type !== 'login_afree'),
    ...(type === 'wait' ? { durationSec: 3 } : {}),
    ...(type === 'like_unliked'
      ? { resourceId: 'short-like', minWatchSec: 3, maxWaitSec: 20 }
      : {}),
    ...(type === 'tap_text' ? { targetText: 'Shorts' } : {}),
    ...(type === 'tap_id' ? { resourceId: 'short-like' } : {}),
    ...(type === 'tap_coords' ? { x: 540, y: 1800 } : {}),
    ...(type === 'swipe' ? { swipeDirection: 'up' } : {}),
    ...(type === 'login_afree'
      ? {
          emailSecretName: 'AFREE_EMAIL',
          passwordSecretName: 'AFREE_PASSWORD',
          profileTabText: 'Profile',
          signInButtonText: 'Sign in',
          captchaHintText: 'Solve the sum',
        }
      : {}),
    ...overrides,
  };
  return [...steps, defaults];
}

export function removeStep(steps: AutomationStep[], stepId: string): AutomationStep[] {
  return steps.filter((step) => step.id !== stepId);
}

export function reorderSteps(
  steps: AutomationStep[],
  fromIndex: number,
  toIndex: number
): AutomationStep[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= steps.length ||
    toIndex >= steps.length ||
    fromIndex === toIndex
  ) {
    return steps;
  }
  const next = [...steps];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function computeEstimatedDurationSec(config: ApkAutomationConfig): number {
  const stepCost = (step: AutomationStep): number => {
    switch (step.type) {
      case 'launch_app':
        return 4;
      case 'login_afree':
        return 18;
      case 'like_unliked':
        return Math.max(2, step.minWatchSec ?? 3) + 2;
      case 'wait':
        return Math.max(1, step.durationSec ?? 2);
      case 'tap_text':
      case 'tap_id':
      case 'tap_coords':
        return 1.5;
      case 'swipe':
        return 1.2;
      case 'screenshot':
        return 1.5;
    }
  };

  const setupSec = config.steps
    .filter((s) => !s.inAuditLoop)
    .reduce((acc, s) => acc + stepCost(s), 0);

  const loopSec = config.steps
    .filter((s) => s.inAuditLoop)
    .reduce((acc, s) => acc + stepCost(s), 0);

  return Math.round(setupSec + loopSec * config.auditLoopCount);
}

export function generateAutomationJson(config: ApkAutomationConfig): string {
  const loopSteps = config.steps.filter((s) => s.inAuditLoop).map(serializeStepForJson);

  const payload = {
    project: `${config.repoOwner}/${config.repoName}`,
    package_name: config.packageName.trim(),
    main_activity: config.mainActivity.trim(),
    audit_loop_count: config.auditLoopCount,
    screen_resolution: {
      width: config.screenWidth,
      height: config.screenHeight,
    },
    setup_steps: config.steps
      .filter((s) => !s.inAuditLoop)
      .map(serializeStepForJson),
    loop_steps: loopSteps,
    ...(config.includeVideosTab !== false
      ? {
          videos_loop_steps: [
            {
              id: 'step-video-like',
              type: 'like_unliked',
              label:
                'Vidéos : ouvrir vignette grille, lire puis liker dès cœur actif (ignorer si déjà orange)',
              resource_id: 'like',
              min_watch_sec: 3,
              max_wait_sec: 20,
              allow_open_card: true,
            },
            {
              id: 'step-video-screenshot',
              type: 'screenshot',
              label: 'Capturer la preuve Vidéos',
            },
            {
              id: 'step-video-next',
              type: 'swipe',
              label: 'Passer à la vidéo suivante (scroll bas)',
              swipe_direction: 'up',
            },
          ],
        }
      : {}),
  };
  return JSON.stringify(payload, null, 2);
}

function serializeStepForJson(step: AutomationStep) {
  return {
    id: step.id,
    type: step.type,
    label: step.label,
    ...(step.targetText !== undefined ? { target_text: step.targetText } : {}),
    ...(step.resourceId !== undefined ? { resource_id: step.resourceId } : {}),
    ...(step.x !== undefined ? { x: step.x } : {}),
    ...(step.y !== undefined ? { y: step.y } : {}),
    ...(step.durationSec !== undefined ? { duration_sec: step.durationSec } : {}),
    ...(step.minWatchSec !== undefined ? { min_watch_sec: step.minWatchSec } : {}),
    ...(step.maxWaitSec !== undefined ? { max_wait_sec: step.maxWaitSec } : {}),
    ...(step.allowOpenCard !== undefined ? { allow_open_card: step.allowOpenCard } : {}),
    ...(step.swipeDirection !== undefined ? { swipe_direction: step.swipeDirection } : {}),
    ...(step.emailSecretName !== undefined ? { email_secret_name: step.emailSecretName } : {}),
    ...(step.passwordSecretName !== undefined ? { password_secret_name: step.passwordSecretName } : {}),
    ...(step.profileTabText !== undefined ? { profile_tab_text: step.profileTabText } : {}),
    ...(step.signInButtonText !== undefined ? { sign_in_button_text: step.signInButtonText } : {}),
    ...(step.captchaHintText !== undefined ? { captcha_hint_text: step.captchaHintText } : {}),
  };
}

export function generateGithubWorkflowYaml(config: ApkAutomationConfig): string {
  const apkStep =
    config.apkSourceMode === 'secret_url'
      ? `      - name: Télécharger l'APK cible
        env:
          APK_DOWNLOAD_URL: \${{ secrets.APK_DOWNLOAD_URL }}
        run: |
          if [ -z "$APK_DOWNLOAD_URL" ]; then
            echo "Erreur : Le secret APK_DOWNLOAD_URL n'est pas défini dans les paramètres du dépôt."
            exit 1
          fi
          curl -fSL "$APK_DOWNLOAD_URL" -o app-target.apk`
      : `      - name: Vérifier le fichier APK local
        run: |
          if [ ! -f "${config.apkRepoPath}" ]; then
            echo "Erreur : APK introuvable à ${config.apkRepoPath}"
            exit 1
          fi
          cp "${config.apkRepoPath}" app-target.apk`;

  const dispatchTrigger = config.enableManualDispatch
    ? `\n  workflow_dispatch:\n    inputs:\n      mode:\n        description: "Mode (audit = boucle auto, discover = capture écran + liste des boutons)"\n        required: false\n        default: "audit"\n        type: choice\n        options:\n          - audit\n          - discover\n      loop_count:\n        description: "Nombre de vidéos à auditer"\n        required: false\n        default: "${config.auditLoopCount}"`
    : '';

  const loginSecretNames = Array.from(
    new Set(
      config.steps
        .filter((s) => s.type === 'login_afree')
        .flatMap((s) => [
          s.emailSecretName?.trim() || 'AFREE_EMAIL',
          s.passwordSecretName?.trim() || 'AFREE_PASSWORD',
        ])
        .filter((name) => /^[A-Z][A-Z0-9_]*$/.test(name))
    )
  );
  const loginEnvLines = loginSecretNames
    .map((name) => `\n          ${name}: \${{ secrets.${name} }}`)
    .join('');

  return `name: ${config.workflowName}

on:
  schedule:
    - cron: '${config.cronExpression}'${dispatchTrigger}

jobs:
  run-apk-audit:
    name: Exécuter l'audit APK sur émulateur Android
    runs-on: ubuntu-22.04
    timeout-minutes: 45

    steps:
      - name: Récupérer le dépôt
        uses: actions/checkout@v4

      - name: Configurer Python 3.11
        uses: actions/setup-python@v5
        with:
          python-version: '3.11'

      - name: Installer les dépendances d'automatisation
        run: |
          python -m pip install --upgrade pip
          pip install -r automation/requirements.txt

${apkStep}

      - name: Libérer de l'espace disque pour l'émulateur
        run: |
          df -h
          sudo rm -rf /usr/share/dotnet /opt/ghc /usr/local/share/boost /usr/local/.ghcup /usr/local/lib/android/sdk/ndk /opt/hostedtoolcache/CodeQL || true
          sudo apt-get clean || true
          df -h

      - name: Activer et vérifier KVM pour l'émulateur Android
        run: |
          echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules
          sudo udevadm control --reload-rules
          sudo udevadm trigger --name-match=kvm
          if [ -e /dev/kvm ]; then
            sudo chmod 666 /dev/kvm || true
            ls -la /dev/kvm
          else
            echo "ATTENTION : /dev/kvm introuvable sur ce runner"
          fi

      - name: Démarrer l'émulateur Android et exécuter le bot
        uses: reactivecircus/android-emulator-runner@v2
        env:
          AUDIT_MODE: \${{ github.event.inputs.mode || 'audit' }}
          AUDIT_LOOP_OVERRIDE: \${{ github.event.inputs.loop_count }}${loginEnvLines}
        with:
          api-level: ${config.androidApiLevel}
          target: google_apis_playstore
          arch: x86_64
          profile: pixel_6
          ram-size: '3072M'
          disk-size: '3G'
          cores: 2
          emulator-port: 5554
          emulator-boot-timeout: 600
          emulator-options: -no-snapshot -no-window -gpu swiftshader_indirect -noaudio -no-boot-anim -no-metrics -camera-back none -camera-front none
          disable-animations: true
          script: |
            adb wait-for-device
            adb shell 'while [ "$(getprop sys.boot_completed)" != "1" ]; do sleep 2; done'
            echo "ABIs supportés par l'émulateur : $(adb shell getprop ro.product.cpu.abilist)"
            adb shell input keyevent 82 || true
            python automation/patch_extract_native_libs.py app-target.apk app-patched.apk
            adb install -r -g --abi arm64-v8a app-patched.apk
            adb shell 'ls -l $(dirname $(pm path ${config.packageName} | sed "s/^package://"))/lib/arm64 2>/dev/null | head -n 15 || true'
            mkdir -p artifacts
            python automation/audit_bot.py --config automation/config.json --mode "\${AUDIT_MODE:-audit}" \${AUDIT_LOOP_OVERRIDE:+--loops "\$AUDIT_LOOP_OVERRIDE"}

      - name: Diagnostics en cas d'échec
        if: failure()
        run: |
          ADB_BIN="$(command -v adb || echo /usr/local/lib/android/sdk/platform-tools/adb)"
          echo "=== État ADB ==="
          "$ADB_BIN" devices -l || true
          echo "=== État KVM ==="
          ls -la /dev/kvm || true
          echo "=== Espace disque ==="
          df -h || true

      - name: Publier les captures et journaux d'audit
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: apk-audit-artifacts-\${{ github.run_number }}
          path: artifacts/
          retention-days: 14
`;
}

export function generatePythonAuditScript(config: ApkAutomationConfig): string {
  return `#!/usr/bin/env python3
"""
Bot d'automatisation APK généré pour ${config.repoOwner}/${config.repoName}.
Démarre l'application Android cible, gère l'authentification initiale
(Secrets GitHub + captcha mathématique + acceptation EULA) et exécute
l'audit vidéo sur Shorts puis Videos (attente cœur non grisé + vérification
qu'il n'est pas déjà orange/liké avant de cliquer).
"""

import argparse
import json
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

import uiautomator2 as u2


ARTIFACTS_DIR = Path("artifacts")

_BOUNDS_RE = re.compile(r"\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]")
_MATH_RE = re.compile(r"(\\d+)\\s*([+\\-×xX*÷/])\\s*(\\d+)\\s*(?:=\\s*\\??)?")


def log(message: str) -> None:
    timestamp = datetime.utcnow().strftime("%H:%M:%S")
    print(f"[{timestamp}] {message}", flush=True)


def run_adb(args: list[str]) -> str:
    cmd = ["adb", *args]
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        log(f"Avertissement ADB ({' '.join(cmd)}): {result.stderr.strip()}")
    return result.stdout.strip()


def solve_math_captcha(text: str) -> str | None:
    """Résout une opération arithmétique simple (ex: '9+4=?' -> '13') sans eval()."""
    if not text:
        return None
    match = _MATH_RE.search(text)
    if not match:
        return None
    left_raw, op, right_raw = match.groups()
    left = int(left_raw)
    right = int(right_raw)
    if op == "+":
        return str(left + right)
    if op == "-":
        return str(left - right)
    if op in ("*", "x", "X", "×"):
        return str(left * right)
    if op in ("/", "÷"):
        if right == 0 or left % right != 0:
            return None
        return str(left // right)
    return None


def _parse_bounds(bounds: str) -> tuple[int, int, int, int] | None:
    match = _BOUNDS_RE.match(bounds or "")
    if not match:
        return None
    x1, y1, x2, y2 = map(int, match.groups())
    return x1, y1, x2, y2


def _node_meta_text(node: ET.Element) -> str:
    parts = [
        node.attrib.get("text", ""),
        node.attrib.get("hint", ""),
        node.attrib.get("content-desc", ""),
        node.attrib.get("resource-id", ""),
    ]
    return " ".join(p.strip() for p in parts if p.strip()).lower()


def _tap_bounds_center(bounds: tuple[int, int, int, int]) -> None:
    x1, y1, x2, y2 = bounds
    run_adb(["shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2)])


def _hide_keyboard_if_open() -> None:
    if "mInputShown=true" in run_adb(["shell", "dumpsys", "input_method"]):
        run_adb(["shell", "input", "keyevent", "4"])
        time.sleep(0.5)


def _find_matching_nodes(root: ET.Element, label_query: str, *, exact: bool = False):
    query = label_query.strip().lower()
    if not query:
        return []
    matches = []
    for node in root.iter("node"):
        text = node.attrib.get("text", "").strip().lower()
        desc = node.attrib.get("content-desc", "").strip().lower()
        bounds = _parse_bounds(node.attrib.get("bounds", ""))
        if not bounds:
            continue
        if (text == query or desc == query) if exact else (query in text or query in desc):
            matches.append((node, bounds))
    return matches


def _click_label_button(device: u2.Device, label_text: str, *, prefer_bottom: bool = False, timeout: float = 6.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        dismiss_system_dialogs(device)
        try:
            root = ET.fromstring(device.dump_hierarchy())
        except ET.ParseError:
            time.sleep(0.5)
            continue
        matches = _find_matching_nodes(root, label_text, exact=True) or _find_matching_nodes(root, label_text, exact=False)
        if matches:
            matches.sort(
                key=lambda item: (
                    1 if item[0].attrib.get("clickable") == "true" else 0,
                    ((item[1][1] + item[1][3]) // 2) if prefer_bottom else -((item[1][1] + item[1][3]) // 2),
                ),
                reverse=True,
            )
            _tap_bounds_center(matches[0][1])
            return True
        time.sleep(0.6)
    return False


def _bounds_overlap(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> bool:
    return a[0] < b[2] and a[2] > b[0] and a[1] < b[3] and a[3] > b[1]


def _read_edittext_text(device: u2.Device, bounds: tuple[int, int, int, int]) -> str:
    for el in device(className="android.widget.EditText"):
        try:
            eb = el.info.get("bounds") or {}
            el_bounds = (int(eb.get("left", 0)), int(eb.get("top", 0)), int(eb.get("right", 0)), int(eb.get("bottom", 0)))
            if _bounds_overlap(el_bounds, bounds):
                return str(el.info.get("text") or "")
        except Exception:
            continue
    return ""


def _set_edittext_value(device: u2.Device, bounds: tuple[int, int, int, int], value: str, *, field_index: int | None = None, is_secret: bool = False) -> None:
    _hide_keyboard_if_open()
    time.sleep(0.2)
    candidates = ([device(className="android.widget.EditText", instance=field_index)] if field_index is not None else []) + list(device(className="android.widget.EditText"))
    for el in candidates:
        try:
            if not el.exists(timeout=0.6):
                continue
            eb = el.info.get("bounds") or {}
            el_bounds = (int(eb.get("left", 0)), int(eb.get("top", 0)), int(eb.get("right", 0)), int(eb.get("bottom", 0)))
            if _bounds_overlap(el_bounds, bounds):
                el.click()
                time.sleep(0.3)
                el.set_text(value)
                time.sleep(0.3)
                return
        except Exception:
            continue
    _tap_bounds_center(bounds)
    time.sleep(0.4)
    focused = device(focused=True)
    if focused.exists(timeout=1.5):
        fb = focused.info.get("bounds") or {}
        f_bounds = (int(fb.get("left", 0)), int(fb.get("top", 0)), int(fb.get("right", 0)), int(fb.get("bottom", 0)))
        if _bounds_overlap(f_bounds, bounds):
            focused.set_text(value)
            time.sleep(0.3)
            return
        raise RuntimeError("Le focus n'est pas sur le champ attendu — saisie annulée.")
    if is_secret:
        raise RuntimeError("Impossible de saisir le secret dans le champ ciblé via UIAutomator2.")
    safe_value = re.sub(r"[^0-9A-Za-z._@+\\-]", "", value)
    if safe_value:
        run_adb(["shell", "input", "text", safe_value])
        time.sleep(0.25)


def extract_login_fields_and_captcha(xml_str: str, captcha_hint: str = "solve the sum") -> dict:
    root = ET.fromstring(xml_str)
    edit_texts = []
    captcha_expr = None
    captcha_answer = None
    captcha_y = None
    raw_idx = 0
    for node in root.iter("node"):
        bounds = _parse_bounds(node.attrib.get("bounds", ""))
        if node.attrib.get("class", "") == "android.widget.EditText" and bounds:
            edit_texts.append((raw_idx, node, bounds))
            raw_idx += 1
        if captcha_answer is None:
            for cand in (node.attrib.get("text", "").strip(), node.attrib.get("content-desc", "").strip()):
                ans = solve_math_captcha(cand)
                if ans is not None:
                    captcha_expr = cand
                    captcha_answer = ans
                    captcha_y = (bounds[1] + bounds[3]) // 2 if bounds else None
                    break
    edit_texts.sort(key=lambda item: item[2][1])
    email_item = pw_item = cap_item = None
    used = set()
    hint_tokens = [t for t in re.split(r"\\s+", captcha_hint.lower()) if len(t) >= 3]
    for pos, (inst_idx, node, bounds) in enumerate(edit_texts):
        meta = _node_meta_text(node)
        if email_item is None and any(k in meta for k in ("email", "e-mail", "mail", "user")):
            email_item = (inst_idx, bounds)
            used.add(pos)
        elif pw_item is None and (node.attrib.get("password") == "true" or any(k in meta for k in ("password", "pass", "mot de passe"))):
            pw_item = (inst_idx, bounds)
            used.add(pos)
        elif cap_item is None and (any(k in meta for k in ("solve", "sum", "captcha", "calcul", "answer", "result")) or (hint_tokens and all(tok in meta for tok in hint_tokens[:2]))):
            cap_item = (inst_idx, bounds)
            used.add(pos)
    rem = [(p, i, b) for p, (i, _, b) in enumerate(edit_texts) if p not in used]
    if email_item is None and rem:
        _, i, b = rem.pop(0)
        email_item = (i, b)
    if pw_item is None and rem:
        _, i, b = rem.pop(0)
        pw_item = (i, b)
    if cap_item is None and rem:
        if captcha_y is not None:
            rem.sort(key=lambda item: abs(((item[2][1] + item[2][3]) // 2) - captcha_y))
        _, i, b = rem.pop(0)
        cap_item = (i, b)
    return {
        "email_bounds": email_item[1] if email_item else None,
        "email_index": email_item[0] if email_item else None,
        "password_bounds": pw_item[1] if pw_item else None,
        "password_index": pw_item[0] if pw_item else None,
        "captcha_bounds": cap_item[1] if cap_item else None,
        "captcha_index": cap_item[0] if cap_item else None,
        "captcha_expr": captcha_expr,
        "captcha_answer": captcha_answer,
        "edit_text_count": len(edit_texts),
    }


def _is_continue_enabled(xml_str: str) -> bool:
    try:
        root = ET.fromstring(xml_str)
    except ET.ParseError:
        return False
    for node in root.iter("node"):
        text = node.attrib.get("text", "").strip().lower()
        desc = node.attrib.get("content-desc", "").strip().lower()
        if text == "continue" or desc == "continue":
            if node.attrib.get("enabled", "true") == "true":
                return True
    return False


def accept_terms_if_present(device: u2.Device, timeout: float = 6.0) -> bool:
    deadline = time.time() + timeout
    found_terms = False
    xml_str = ""
    while time.time() < deadline:
        dismiss_system_dialogs(device)
        xml_str = device.dump_hierarchy()
        lower = xml_str.lower()
        if "end user license agreement" in lower or "terms of service" in lower or "i agree" in lower:
            found_terms = True
            break
        time.sleep(0.6)
    if not found_terms:
        return False
    log("Écran 'Terms of Service' détecté — acceptation automatique...")
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    device.screenshot(str(ARTIFACTS_DIR / "terms_screen.png"))
    (ARTIFACTS_DIR / "terms_hierarchy.xml").write_text(xml_str, encoding="utf-8")
    try:
        root = ET.fromstring(xml_str)
    except ET.ParseError:
        return False
    agree_matches = _find_matching_nodes(root, "i agree", exact=False) or _find_matching_nodes(root, "end user license agreement", exact=False)
    if agree_matches:
        agree_matches.sort(key=lambda item: item[1][0])
        _, bounds = agree_matches[0]
        _tap_bounds_center(bounds)
        time.sleep(0.8)
        if not _is_continue_enabled(device.dump_hierarchy()):
            cy = (bounds[1] + bounds[3]) // 2
            candidate_x = max(48, bounds[0] - 48) if bounds[0] > 110 else max(85, bounds[0] + 45)
            run_adb(["shell", "input", "tap", str(candidate_x), str(cy)])
            time.sleep(0.8)
            if not _is_continue_enabled(device.dump_hierarchy()) and bounds[0] > 110:
                run_adb(["shell", "input", "tap", str(bounds[0] + 45), str(cy)])
                time.sleep(0.8)
    else:
        for node in root.iter("node"):
            if "CheckBox" in node.attrib.get("class", "") or node.attrib.get("checkable") == "true":
                b = _parse_bounds(node.attrib.get("bounds", ""))
                if b:
                    _tap_bounds_center(b)
                    time.sleep(0.8)
                    break
    if not _click_label_button(device, "Continue", prefer_bottom=True, timeout=5.0):
        raise RuntimeError("Bouton 'Continue' introuvable après acceptation des conditions.")
    time.sleep(3.5)
    dismiss_system_dialogs(device)
    device.screenshot(str(ARTIFACTS_DIR / "terms_after_continue.png"))
    log("Conditions acceptées ('Continue' validé).")
    return True


def is_orange_like_rgb(rgb_pixels: Iterable[tuple[int, int, int]]) -> tuple[bool, float, float]:
    total = orange_count = white_count = 0
    for pixel in rgb_pixels:
        r, g, b = pixel[:3]
        total += 1
        if r >= 180 and 50 <= g <= 185 and b <= 105 and (r - b) >= 85 and (r - g) >= 25:
            orange_count += 1
        elif r >= 205 and g >= 205 and b >= 205:
            white_count += 1
    denom = max(1, total)
    orange_ratio = orange_count / denom
    return orange_ratio >= 0.16, orange_ratio, white_count / denom


def is_like_button_orange(image: Any, bounds: tuple[int, int, int, int]) -> tuple[bool, float, float]:
    x1, y1, x2, y2 = bounds
    w = max(1, x2 - x1)
    h = max(1, y2 - y1)
    crop_x1 = max(0, min(image.width - 1, x1 + int(w * 0.08)))
    crop_x2 = max(crop_x1 + 1, min(image.width, x2 - int(w * 0.08)))
    crop_y1 = max(0, min(image.height - 1, y1 + int(h * 0.04)))
    crop_y2 = max(crop_y1 + 1, min(image.height, y1 + int(h * 0.70)))
    crop = image.crop((crop_x1, crop_y1, crop_x2, crop_y2)).convert("RGB")
    return is_orange_like_rgb(crop.getdata())


def is_video_detail_screen(xml_str: str, width: int = 1080, height: int = 2400) -> bool:
    try:
        root = ET.fromstring(xml_str)
        for node in root.iter("node"):
            text = node.attrib.get("text", "").strip().lower()
            desc = node.attrib.get("content-desc", "").strip().lower()
            bounds = _parse_bounds(node.attrib.get("bounds", ""))
            if bounds:
                x1, y1, x2, y2 = bounds
                cx = (x1 + x2) // 2
                cy = (y1 + y2) // 2
                if cx >= int(width * 0.85) and cy <= int(height * 0.10):
                    if text in ("✕", "x", "close", "fermer") or desc in ("close", "fermer", "back", "dismiss"):
                        return True
                    if (x2 - x1) <= int(width * 0.16) and (y2 - y1) <= int(height * 0.09):
                        return True
            if "add a public comment" in text or "ajouter un commentaire" in text:
                return True
            if "likes •" in text or "likes •" in desc:
                return True
    except Exception:
        pass
    return False


def get_video_detail_like_bounds(xml_str: str, width: int = 1080, height: int = 2400) -> tuple[int, int, int, int]:
    try:
        root = ET.fromstring(xml_str)
        candidates = []
        for node in root.iter("node"):
            bounds = _parse_bounds(node.attrib.get("bounds", ""))
            if not bounds:
                continue
            x1, y1, x2, y2 = bounds
            cx = (x1 + x2) // 2
            cy = (y1 + y2) // 2
            if int(width * 0.12) <= cx <= int(width * 0.48) and int(height * 0.50) <= cy <= int(height * 0.66):
                text = node.attrib.get("text", "").strip()
                desc = node.attrib.get("content-desc", "").strip()
                clickable = node.attrib.get("clickable") == "true"
                if re.match(r"^\\d+$", text) or "like" in text.lower() or "like" in desc.lower() or clickable:
                    candidates.append((bounds, (x2 - x1) * (y2 - y1)))
        if candidates:
            candidates.sort(key=lambda c: c[1], reverse=True)
            return candidates[0][0]
    except Exception:
        pass
    return (int(width * 0.20), int(height * 0.56), int(width * 0.38), int(height * 0.61))


def close_video_detail_screen(device: u2.Device, width: int = 1080, height: int = 2400) -> None:
    close_x = int(width * 0.93)
    close_y = int(height * 0.043)
    run_adb(["shell", "input", "tap", str(close_x), str(close_y)])
    time.sleep(0.8)
    xml_check = device.dump_hierarchy()
    if is_video_detail_screen(xml_check, width, height):
        run_adb(["shell", "input", "keyevent", "4"])
        time.sleep(0.8)


def open_top_video_from_list(device: u2.Device, width: int = 1080, height: int = 2400) -> None:
    tap_x = width // 2
    tap_y = int(height * 0.22)
    run_adb(["shell", "input", "tap", str(tap_x), str(tap_y)])
    time.sleep(2.5)


def find_like_nodes(xml_str: str, preferred_id: str = "short-like") -> list[tuple[ET.Element, tuple[int, int, int, int]]]:
    root = ET.fromstring(xml_str)
    exact_id_matches = []
    fuzzy_matches = []
    for node in root.iter("node"):
        bounds = _parse_bounds(node.attrib.get("bounds", ""))
        if not bounds:
            continue
        x1, y1, x2, y2 = bounds
        if y2 <= 130 or y1 >= 2100 or (x2 - x1) <= 10 or (y2 - y1) <= 10:
            continue
        res_id = node.attrib.get("resource-id", "").strip().lower()
        desc = node.attrib.get("content-desc", "").strip().lower()
        text = node.attrib.get("text", "").strip().lower()
        if preferred_id and (res_id == preferred_id.lower() or res_id.endswith(f":id/{preferred_id.lower()}")):
            exact_id_matches.append((node, bounds))
            continue
        if any(bad in res_id or bad in desc for bad in ("comment", "share", "partag", "mute", "report", "dislike")):
            continue
        if "like" in res_id or "heart" in res_id or desc in ("like", "unlike", "j'aime", "jaime") or text in ("like", "unlike", "j'aime", "jaime"):
            fuzzy_matches.append((node, bounds))
    matches = exact_id_matches or fuzzy_matches
    matches.sort(key=lambda item: item[1][1])
    return matches


def _inspect_like_state(device: u2.Device, preferred_id: str, screen_img: Any, xml_str: str) -> dict:
    nodes = find_like_nodes(xml_str, preferred_id=preferred_id)
    if not nodes:
        return {"found": False, "ready": False, "already_liked": False, "bounds": None}
    node, bounds = nodes[0]
    enabled = node.attrib.get("enabled", "true") == "true"
    clickable = node.attrib.get("clickable", "true") == "true"
    selected = node.attrib.get("selected", "false") == "true"
    checked = node.attrib.get("checked", "false") == "true"
    desc = node.attrib.get("content-desc", "").strip().lower()
    is_orange, orange_ratio, white_ratio = is_like_button_orange(screen_img, bounds)
    already_liked = selected or checked or ("unlike" in desc) or is_orange
    return {
        "found": True,
        "ready": enabled and clickable,
        "already_liked": already_liked,
        "bounds": bounds,
        "orange_ratio": orange_ratio,
        "white_ratio": white_ratio,
    }


def perform_like_if_unliked(device: u2.Device, step: dict, config: dict, iteration_label: str) -> str:
    preferred_id = step.get("resource_id", "short-like") or "short-like"
    min_watch_sec = float(step.get("min_watch_sec", 3))
    max_wait_sec = float(step.get("max_wait_sec", 20))
    allow_open_card = bool(step.get("allow_open_card", False))
    width = config.get("screen_resolution", {}).get("width", 1080)
    height = config.get("screen_resolution", {}).get("height", 2400)

    dismiss_system_dialogs(device)
    xml_early = device.dump_hierarchy()
    is_detail = is_video_detail_screen(xml_early, width, height)

    if not is_detail and (allow_open_card or "video" in iteration_label.lower() or "video" in step.get("id", "")):
        log(f"[{iteration_label}] Sur la liste Videos — ouverture de la vidéo visible en haut...")
        open_top_video_from_list(device, width, height)
        dismiss_system_dialogs(device)
        xml_early = device.dump_hierarchy()
        is_detail = is_video_detail_screen(xml_early, width, height)

    if is_detail:
        if min_watch_sec > 0:
            log(f"[{iteration_label}] Lecture de la vidéo ({min_watch_sec:.0f}s)...")
            time.sleep(min_watch_sec)

        screen_img = device.screenshot()
        xml_detail = device.dump_hierarchy()
        like_bounds = get_video_detail_like_bounds(xml_detail, width, height)
        is_orange, orange_ratio, _ = is_like_button_orange(screen_img, like_bounds)

        result = "skipped_already_liked"
        if is_orange:
            log(f"[{iteration_label}] Déjà liké (pilule orange={orange_ratio:.0%}) — aucun clic, like conservé.")
        else:
            log(f"[{iteration_label}] Non liké (pilule grise={orange_ratio:.0%}) — clic J'aime aux coordonnées {like_bounds}.")
            _tap_bounds_center(like_bounds)
            time.sleep(1.3)
            confirm_img = device.screenshot()
            is_now_orange, now_ratio, _ = is_like_button_orange(confirm_img, like_bounds)
            if is_now_orange:
                log(f"[{iteration_label}] J'aime confirmé (pilule orange={now_ratio:.0%}).")
            else:
                log(f"[{iteration_label}] Clic J'aime envoyé (orange mesuré={now_ratio:.0%}).")
            result = "liked"

        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        safe_tag = iteration_label.replace("/", "-").replace(" ", "_")
        target_path = ARTIFACTS_DIR / f"audit_{safe_tag}_{int(time.time())}.png"
        device.screenshot(str(target_path))
        log(f"[{iteration_label}] Preuve enregistrée : {target_path}")

        log(f"[{iteration_label}] Fermeture de la vue détaillée (retour sur la liste Videos)...")
        close_video_detail_screen(device, width, height)
        time.sleep(1.2)
        return result

    if min_watch_sec > 0:
        log(f"[{iteration_label}] Lecture Shorts ({min_watch_sec:.0f}s)...")
        time.sleep(min_watch_sec)
    deadline = time.time() + max_wait_sec
    last_state = {"found": False, "ready": False, "already_liked": False, "bounds": None}

    while time.time() < deadline:
        dismiss_system_dialogs(device)
        xml_str = device.dump_hierarchy()
        screen_img = device.screenshot()
        state = _inspect_like_state(device, preferred_id, screen_img, xml_str)
        last_state = state
        if state["found"] and state["ready"]:
            if state["already_liked"]:
                log(f"[{iteration_label}] Déjà liké (cœur orange={state['orange_ratio']:.0%}) — aucun clic.")
                return "skipped_already_liked"
            log(f"[{iteration_label}] Bouton J'aime actif (non grisé) — clic aux coordonnées {state['bounds']}.")
            _tap_bounds_center(state["bounds"])
            time.sleep(1.3)
            confirm_img = device.screenshot()
            is_now_orange, now_orange_ratio, _ = is_like_button_orange(confirm_img, state["bounds"])
            log(f"[{iteration_label}] J'aime envoyé (cœur orange={'oui' if is_now_orange else 'non'}, {now_orange_ratio:.0%}).")
            return "liked"
        time.sleep(0.8)
    if not last_state["found"]:
        log(f"[{iteration_label}] Bouton J'aime non détecté dans le délai ({max_wait_sec:.0f}s).")
        return "not_found"
    log(f"[{iteration_label}] Bouton J'aime resté grisé/désactivé — passage au suivant.")
    return "disabled_timeout"


def perform_login(device: u2.Device, step: dict, config: dict) -> None:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    email_env = step.get("email_secret_name", "AFREE_EMAIL")
    password_env = step.get("password_secret_name", "AFREE_PASSWORD")
    profile_label = step.get("profile_tab_text", "Profile")
    signin_label = step.get("sign_in_button_text", "Sign in")
    captcha_hint = step.get("captcha_hint_text", "Solve the sum")
    email = os.environ.get(email_env, "").strip()
    password = os.environ.get(password_env, "")
    if not email or not password:
        raise RuntimeError(f"Secrets manquants : définissez '{email_env}' et '{password_env}' dans GitHub Secrets.")
    width = config.get("screen_resolution", {}).get("width", 1080)
    height = config.get("screen_resolution", {}).get("height", 2400)
    dismiss_system_dialogs(device)
    if not _click_label_button(device, profile_label, timeout=5.0):
        run_adb(["shell", "input", "tap", str(int(width * 0.9)), str(int(height * 0.9446))])
    time.sleep(2.5)
    dismiss_system_dialogs(device)
    device.screenshot(str(ARTIFACTS_DIR / "login_profile_screen.png"))
    if not _click_label_button(device, signin_label, timeout=6.0):
        log(f"Bouton '{signin_label}' absent — l'application semble déjà connectée.")
        accept_terms_if_present(device, timeout=3.0)
    else:
        time.sleep(2.5)
        dismiss_system_dialogs(device)
        device.screenshot(str(ARTIFACTS_DIR / "login_form_empty.png"))
        xml_str = device.dump_hierarchy()
        (ARTIFACTS_DIR / "login_form_empty.xml").write_text(xml_str, encoding="utf-8")
        fields = extract_login_fields_and_captcha(xml_str, captcha_hint=captcha_hint)
        if not fields["email_bounds"] or not fields["password_bounds"]:
            raise RuntimeError("Champs Email/Password introuvables sur l'écran de connexion.")
        _set_edittext_value(device, fields["email_bounds"], email, field_index=fields["email_index"], is_secret=True)
        log("Champ Email rempli (valeur masquée).")
        _set_edittext_value(device, fields["password_bounds"], password, field_index=fields["password_index"], is_secret=True)
        log("Champ Password rempli (valeur masquée).")
        if not fields["captcha_answer"] or not fields["captcha_bounds"]:
            raise RuntimeError("Captcha mathématique ('Solve the sum') introuvable.")
        log(f"Captcha détecté : '{fields['captcha_expr']}' -> réponse calculée = {fields['captcha_answer']}")
        _set_edittext_value(device, fields["captcha_bounds"], fields["captcha_answer"], field_index=fields["captcha_index"], is_secret=False)
        _hide_keyboard_if_open()
        time.sleep(0.4)
        captcha_seen = _read_edittext_text(device, fields["captcha_bounds"]).strip()
        log(f"Vérification captcha : valeur lue = '{captcha_seen}' (attendu '{fields['captcha_answer']}').")
        if captcha_seen != fields["captcha_answer"]:
            _tap_bounds_center(fields["captcha_bounds"])
            time.sleep(0.35)
            run_adb(["shell", "input", "keyevent", "123"])
            for _ in range(6):
                run_adb(["shell", "input", "keyevent", "67"])
            run_adb(["shell", "input", "text", fields["captcha_answer"]])
            time.sleep(0.3)
            _hide_keyboard_if_open()
        log(f"Vérification longueur champ Password : {len(_read_edittext_text(device, fields['password_bounds']))} caractère(s) masqué(s).")
        if not _click_label_button(device, signin_label, prefer_bottom=True, timeout=6.0):
            raise RuntimeError(f"Bouton de soumission '{signin_label}' introuvable.")
        time.sleep(4.5)
        dismiss_system_dialogs(device)
        device.screenshot(str(ARTIFACTS_DIR / "login_after_submit.png"))
        accept_terms_if_present(device, timeout=6.0)
    log("Retour vers l'onglet Accueil ('Feed')...")
    if not _click_label_button(device, "Feed", timeout=5.0):
        run_adb(["shell", "input", "tap", str(int(width * 0.1)), str(int(height * 0.9446))])
    time.sleep(2.5)
    dismiss_system_dialogs(device)
    device.screenshot(str(ARTIFACTS_DIR / "post_login_feed.png"))


def perform_swipe(direction: str, width: int, height: int) -> None:
    cx = width // 2
    cy = height // 2
    if direction == "up":
        run_adb(["shell", "input", "swipe", str(cx), str(int(height * 0.78)), str(cx), str(int(height * 0.25)), "320"])
    elif direction == "down":
        run_adb(["shell", "input", "swipe", str(cx), str(int(height * 0.25)), str(cx), str(int(height * 0.78)), "320"])
    elif direction == "left":
        run_adb(["shell", "input", "swipe", str(int(width * 0.85)), str(cy), str(int(width * 0.15)), str(cy), "320"])
    else:
        run_adb(["shell", "input", "swipe", str(int(width * 0.15)), str(cy), str(int(width * 0.85)), str(cy), "320"])


def execute_step(device: u2.Device, step: dict, config: dict, iteration_label: str) -> None:
    step_type = step["type"]
    label = step.get("label", step_type)
    package_name = config["package_name"]
    main_activity = config["main_activity"]
    width = config.get("screen_resolution", {}).get("width", 1080)
    height = config.get("screen_resolution", {}).get("height", 2400)

    log(f"[{iteration_label}] {label} ({step_type})")

    if step_type == "launch_app":
        component = f"{package_name}/{main_activity}"
        run_adb(["shell", "am", "start", "-W", "-n", component])
        device.app_wait(package_name, timeout=20.0)

    elif step_type == "login_afree":
        perform_login(device, step, config)

    elif step_type == "like_unliked":
        perform_like_if_unliked(device, step, config, iteration_label)

    elif step_type == "wait":
        duration = float(step.get("duration_sec", 3))
        time.sleep(duration)

    elif step_type == "tap_text":
        dismiss_system_dialogs(device)
        text = step.get("target_text", "")
        for selector in (
            device(text=text),
            device(description=text),
            device(textContains=text),
            device(descriptionContains=text),
        ):
            if selector.wait(timeout=3.0):
                selector.click()
                return
        raise RuntimeError(f"Bouton introuvable avec le texte ou description : '{text}'")

    elif step_type == "tap_id":
        dismiss_system_dialogs(device)
        res_id = step.get("resource_id", "")
        candidates = [res_id] if ":id/" in res_id else [res_id, f"{package_name}:id/{res_id}"]
        for cand in candidates:
            el = device(resourceId=cand)
            if el.wait(timeout=4.0):
                el.click()
                return
        raise RuntimeError(f"Composant introuvable avec l'ID : '{res_id}'")

    elif step_type == "tap_coords":
        x = int(step.get("x", 540))
        y = int(step.get("y", 1800))
        run_adb(["shell", "input", "tap", str(x), str(y)])

    elif step_type == "swipe":
        direction = step.get("swipe_direction", "up")
        xml_check = device.dump_hierarchy()
        if is_video_detail_screen(xml_check, width, height):
            close_video_detail_screen(device, width, height)
            time.sleep(1.0)
        perform_swipe(direction, width, height)
        time.sleep(1.5)

    elif step_type == "screenshot":
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        safe_tag = iteration_label.replace("/", "-").replace(" ", "_")
        target_path = ARTIFACTS_DIR / f"audit_{safe_tag}_{int(time.time())}.png"
        device.screenshot(str(target_path))
        log(f"Capture enregistrée : {target_path}")


def resolve_apk_identity(config: dict) -> dict:
    """Si package_name est un modèle d'exemple, détecte automatiquement le vrai APK installé."""
    pkg = config.get("package_name", "")
    if pkg and pkg != "com.exemple.videoaudit":
        return config

    packages_out = run_adb(["shell", "pm", "list", "packages", "-3"])
    candidates = [
        line.replace("package:", "").strip()
        for line in packages_out.splitlines()
        if line.startswith("package:")
        and "uiautomator" not in line
        and "test" not in line
    ]
    if candidates:
        detected_pkg = candidates[0]
        resolved = run_adb([
            "shell", "cmd", "package", "resolve-activity", "--brief",
            "-a", "android.intent.action.MAIN",
            "-c", "android.intent.category.LAUNCHER",
            detected_pkg,
        ])
        lines = [l.strip() for l in resolved.splitlines() if "/" in l]
        detected_act = lines[-1].split("/", 1)[1] if lines else config.get("main_activity", ".MainActivity")
        config["package_name"] = detected_pkg
        config["main_activity"] = detected_act
        log(f"APK détecté automatiquement : {detected_pkg}/{detected_act}")
    return config


def dismiss_system_dialogs(device: u2.Device) -> None:
    """Ferme automatiquement les boîtes système ANR ('isn't responding') si présentes."""
    for _ in range(3):
        btn = device(resourceId="android:id/aerr_close")
        if btn.exists(timeout=0.4):
            log("Fermeture automatique d'une alerte ANR ('Close app').")
            btn.click()
            time.sleep(0.6)
            continue
        wait_btn = device(resourceId="android:id/aerr_wait")
        if wait_btn.exists(timeout=0.2):
            log("Fermeture automatique d'une alerte ANR ('Wait').")
            wait_btn.click()
            time.sleep(0.6)
            continue
        break


def discover_ui(device: u2.Device, config: dict) -> None:
    """Lance l'APK, capture l'écran et exporte tous les boutons cliquables (texte, ID, X/Y)."""
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    package_name = config["package_name"]
    main_activity = config["main_activity"]
    run_adb(["shell", "settings", "put", "global", "anr_show_background", "0"])
    run_adb(["logcat", "-c"])
    run_adb(["shell", "am", "start", "-W", "-n", f"{package_name}/{main_activity}"])
    if not device.app_wait(package_name, timeout=10.0):
        run_adb(["shell", "monkey", "-p", package_name, "-c", "android.intent.category.LAUNCHER", "1"])
        device.app_wait(package_name, timeout=15.0)
    time.sleep(5)
    dismiss_system_dialogs(device)
    device.screenshot(str(ARTIFACTS_DIR / "screen_early.png"))
    time.sleep(10)
    dismiss_system_dialogs(device)
    time.sleep(1)

    crash_log = run_adb(["logcat", "-d", "-b", "crash"])
    (ARTIFACTS_DIR / "crash_logcat.txt").write_text(crash_log, encoding="utf-8")
    if crash_log:
        log("=== CRASH LOGCAT ===")
        for ln in crash_log.splitlines()[:80]:
            log(ln)

    full_log = run_adb(["logcat", "-d", "-t", "600"])
    filtered = [
        ln for ln in full_log.splitlines()
        if any(k in ln.lower() for k in ("arround", "afree", "androidruntime", "fatal", "unsatisfiedlink", "dlopen", "sigsegv", "sigabrt", "ndk_translation", "reactnative", "hermes", "soloader"))
    ]
    (ARTIFACTS_DIR / "app_logcat.txt").write_text("\\n".join(filtered), encoding="utf-8")
    if filtered and not crash_log:
        log("=== APP LOGCAT (filtered) ===")
        for ln in filtered[-60:]:
            log(ln)

    current_app = device.app_current()
    log(f"Application au premier plan : {current_app}")
    (ARTIFACTS_DIR / "current_app.json").write_text(
        json.dumps(current_app, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    device.screenshot(str(ARTIFACTS_DIR / "screen_launch.png"))
    xml_str = device.dump_hierarchy()
    (ARTIFACTS_DIR / "ui_hierarchy.xml").write_text(xml_str, encoding="utf-8")

    buttons = []
    root = ET.fromstring(xml_str)
    for node in root.iter("node"):
        clickable = node.attrib.get("clickable") == "true"
        text = node.attrib.get("text", "").strip()
        res_id = node.attrib.get("resource-id", "").strip()
        desc = node.attrib.get("content-desc", "").strip()
        bounds = node.attrib.get("bounds", "")
        if not (clickable or text or res_id):
            continue
        parsed_bounds = _parse_bounds(bounds)
        center = None
        if parsed_bounds:
            x1, y1, x2, y2 = parsed_bounds
            center = {"x": (x1 + x2) // 2, "y": (y1 + y2) // 2}
        buttons.append({
            "text": text,
            "resource_id": res_id,
            "content_desc": desc,
            "clickable": clickable,
            "center": center,
        })

    (ARTIFACTS_DIR / "clickable_buttons.json").write_text(
        json.dumps(buttons, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    log(f"Découverte UI terminée : {len(buttons)} éléments exportés dans artifacts/")


def run_loop_section(device: u2.Device, config: dict, steps: list[dict], loop_count: int, section_prefix: str) -> int:
    success_count = 0
    for idx in range(1, loop_count + 1):
        iteration_label = f"{section_prefix}_{idx:03d}"
        try:
            for step in steps:
                execute_step(device, step, config, iteration_label)
            success_count += 1
        except Exception as exc:
            log(f"Erreur à l'itération {iteration_label}: {exc}")
            ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
            device.screenshot(str(ARTIFACTS_DIR / f"error_{iteration_label}.png"))
    return success_count


def main() -> int:
    parser = argparse.ArgumentParser(description="Exécuteur d'audit APK automatisé")
    parser.add_argument("--config", default="automation/config.json", help="Chemin du fichier config.json")
    parser.add_argument("--mode", choices=["audit", "discover"], default="audit", help="Mode d'exécution")
    parser.add_argument("--loops", type=int, default=None, help="Surcharge du nombre d'itérations")
    args = parser.parse_args()

    with open(args.config, "r", encoding="utf-8") as fh:
        config = json.load(fh)

    config = resolve_apk_identity(config)
    log(f"Connexion à l'émulateur via UIAutomator2 pour {config['package_name']}...")
    device = u2.connect()

    if args.mode == "discover":
        discover_ui(device, config)
        return 0

    loop_count = args.loops if args.loops is not None else int(config.get("audit_loop_count", 10))
    width = config.get("screen_resolution", {}).get("width", 1080)
    height = config.get("screen_resolution", {}).get("height", 2400)

    for step in config.get("setup_steps", []):
        execute_step(device, step, config, "init")

    loop_steps = config.get("loop_steps", [])
    total_ok = run_loop_section(device, config, loop_steps, loop_count, "short")
    total_expected = loop_count

    videos_steps = config.get("videos_loop_steps", [])
    if videos_steps:
        log("Basculement vers l'onglet Accueil -> Videos...")
        _click_label_button(device, "Feed", timeout=3.0)
        time.sleep(1.0)
        if not _click_label_button(device, "Videos", timeout=5.0):
            run_adb(["shell", "input", "tap", str(width // 2), str(int(height * 0.8938))])
        time.sleep(3.0)
        dismiss_system_dialogs(device)
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        device.screenshot(str(ARTIFACTS_DIR / "videos_tab_initial.png"))
        total_ok += run_loop_section(device, config, videos_steps, loop_count, "video")
        total_expected += loop_count

    log(f"Session terminée : {total_ok}/{total_expected} vidéos auditées avec succès (Shorts + Videos).")
    return 0 if total_ok > 0 else 1


if __name__ == "__main__":
    sys.exit(main())
`;
}

export function generateReadmeMarkdown(config: ApkAutomationConfig): string {
  const repoUrl = `https://github.com/${config.repoOwner}/${config.repoName}`;
  const sourceSection =
    config.apkSourceMode === 'secret_url'
      ? `1. Ouvrez **Settings → Secrets and variables → Actions** dans votre dépôt [\`${config.repoOwner}/${config.repoName}\`](${repoUrl}).
2. Créez un nouveau secret nommé \`APK_DOWNLOAD_URL\` contenant le lien direct de téléchargement de votre fichier \`.apk\`.`
      : `1. Déposez votre fichier APK dans le dépôt à l'emplacement \`${config.apkRepoPath}\`.
2. Validez et poussez le fichier sur la branche principale (\`main\`).`;

  return `# ${config.repoName}

Automatisation quotidienne d'application Android (\`.apk\`) via **GitHub Actions** et **UIAutomator2 / ADB** pour lancer l'application et cliquer automatiquement sur les boutons d'audit vidéo.

## Architecture du projet

- \`.github/workflows/apk-audit-bot.yml\` — Pipeline GitHub Actions qui démarre un émulateur Android (API ${config.androidApiLevel}), installe l'APK et exécute la séquence.
- \`automation/audit_bot.py\` — Script Python pilotant l'émulateur via \`uiautomator2\` et \`adb\`.
- \`automation/config.json\` — Paramètres de l'application (\`${config.packageName}\`) et séquence des ${config.steps.length} actions configurées.
- \`automation/requirements.txt\` — Dépendances Python requises sur le runner.

## Mise en route sur GitHub

${sourceSection}
3. Si l'étape de connexion AFree est activée, ajoutez également les secrets \`AFREE_EMAIL\` et \`AFREE_PASSWORD\` dans **Settings → Secrets and variables → Actions** (ne jamais écrire vos identifiants dans le dépôt).
4. Dans l'onglet **Actions** de \`${repoUrl}\`, activez les workflows puis testez un premier lancement avec **Run workflow**.

## Planification automatique

- **Fréquence Cron** : \`${config.cronExpression}\` (${config.timezoneLabel})
- **Vidéos auditées par exécution** : ${config.auditLoopCount}
- **Artefacts** : Les captures d'écran de preuve sont conservées 14 jours dans l'onglet Actions après chaque exécution.
`;
}

export function generateRecorderScript(config: ApkAutomationConfig): string {
  return `#!/usr/bin/env python3
"""
Enregistreur d'actions manuelles ADB pour ${config.repoOwner}/${config.repoName}.
Lance l'APK sur un téléphone Android (USB) ou émulateur local, écoute vos clics
manuels via 'adb shell getevent' + UIAutomator2 et génère automation/config.json.
"""

import argparse
import json
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

import uiautomator2 as u2


def get_screen_size() -> tuple[int, int]:
    out = subprocess.check_output(["adb", "shell", "wm", "size"], text=True)
    m = re.search(r"(\\d+)x(\\d+)", out)
    if m:
        return int(m.group(1)), int(m.group(2))
    return 1080, 2400


def get_touch_max_bounds() -> tuple[int, int]:
    out = subprocess.check_output(["adb", "shell", "getevent", "-p"], text=True)
    max_x, max_y = 1080, 2400
    mx = re.search(r"0035\\s*:.*?max\\s+(\\d+)", out)
    my = re.search(r"0036\\s*:.*?max\\s+(\\d+)", out)
    if mx:
        max_x = int(mx.group(1))
    if my:
        max_y = int(my.group(1))
    return max(1, max_x), max(1, max_y)


def find_node_at(device: u2.Device, x: int, y: int) -> dict | None:
    try:
        xml_str = device.dump_hierarchy()
        root = ET.fromstring(xml_str)
        best = None
        best_area = 10**12
        for node in root.iter("node"):
            bounds = node.attrib.get("bounds", "")
            m = re.match(r"\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]", bounds)
            if not m:
                continue
            x1, y1, x2, y2 = map(int, m.groups())
            if x1 <= x <= x2 and y1 <= y <= y2:
                area = (x2 - x1) * (y2 - y1)
                if area < best_area:
                    best_area = area
                    best = {
                        "text": node.attrib.get("text", "").strip(),
                        "resource_id": node.attrib.get("resource-id", "").strip(),
                    }
        return best
    except Exception:
        return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Enregistreur d'actions manuelles sur APK")
    parser.add_argument("--apk", default="app.apk", help="Chemin vers le fichier APK")
    parser.add_argument("--package", default="${config.packageName}", help="Package ID Android")
    parser.add_argument("--activity", default="${config.mainActivity}", help="Activité principale")
    parser.add_argument("--out", default="automation/config.json", help="Fichier JSON de sortie")
    args = parser.parse_args()

    if Path(args.apk).exists():
        print(f"Installation de {args.apk}...")
        subprocess.run(["adb", "install", "-r", "-g", args.apk], check=False)

    print(f"Lancement de {args.package}/{args.activity}...")
    subprocess.run(["adb", "shell", "am", "start", "-W", "-n", f"{args.package}/{args.activity}"], check=False)

    device = u2.connect()
    screen_w, screen_h = get_screen_size()
    max_x, max_y = get_touch_max_bounds()

    recorded_steps = [
        {"id": "step-launch", "type": "launch_app", "label": "Démarrer l'application"},
        {"id": "step-boot-wait", "type": "wait", "label": "Chargement initial", "duration_sec": 5},
    ]

    print("\\nEnregistrement actif ! Effectuez vos clics manuellement sur l'écran Android.")
    print("Appuyez sur Ctrl+C dès que vous avez terminé une boucle complète d'audit.\\n")

    proc = subprocess.Popen(["adb", "shell", "getevent", "-lt"], stdout=subprocess.PIPE, text=True)
    raw_x, raw_y = None, None
    last_time = time.time()
    step_idx = 1

    try:
        assert proc.stdout is not None
        for line in proc.stdout:
            if "ABS_MT_POSITION_X" in line:
                raw_x = int(line.strip().split()[-1], 16)
            elif "ABS_MT_POSITION_Y" in line:
                raw_y = int(line.strip().split()[-1], 16)
            elif "BTN_TOUCH" in line and "UP" in line and raw_x is not None and raw_y is not None:
                px = int((raw_x / max_x) * screen_w)
                py = int((raw_y / max_y) * screen_h)
                elapsed = max(1, round(time.time() - last_time))
                last_time = time.time()

                recorded_steps.append({
                    "id": f"rec-wait-{step_idx}",
                    "type": "wait",
                    "label": f"Attendre {elapsed}s",
                    "duration_sec": elapsed,
                })

                node = find_node_at(device, px, py)
                if node and node.get("text"):
                    step = {
                        "id": f"rec-tap-{step_idx}",
                        "type": "tap_text",
                        "label": f"Cliquer sur '{node['text']}'",
                        "target_text": node["text"],
                    }
                elif node and node.get("resource_id"):
                    step = {
                        "id": f"rec-tap-{step_idx}",
                        "type": "tap_id",
                        "label": f"Cliquer sur {node['resource_id']}",
                        "resource_id": node["resource_id"],
                    }
                else:
                    step = {
                        "id": f"rec-tap-{step_idx}",
                        "type": "tap_coords",
                        "label": f"Clic tactile ({px}, {py})",
                        "x": px,
                        "y": py,
                    }
                recorded_steps.append(step)
                print(f"  + Étape enregistrée : {step}")
                step_idx += 1
                raw_x, raw_y = None, None
    except KeyboardInterrupt:
        print("\\nArrêt de l'enregistrement...")
    finally:
        proc.terminate()

    output = {
        "project": "${config.repoOwner}/${config.repoName}",
        "package_name": args.package,
        "main_activity": args.activity,
        "audit_loop_count": ${config.auditLoopCount},
        "screen_resolution": {"width": screen_w, "height": screen_h},
        "setup_steps": recorded_steps[:2],
        "loop_steps": recorded_steps[2:],
    }
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Séquence enregistrée dans {args.out} ({len(recorded_steps)} étapes).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
`;
}

export function generateAllRepoFiles(config: ApkAutomationConfig): GeneratedRepoFile[] {
  return [
    {
      path: '.github/workflows/apk-audit-bot.yml',
      language: 'yaml',
      description: 'Workflow GitHub Actions avec émulateur Android et exécution quotidienne',
      content: generateGithubWorkflowYaml(config),
    },
    {
      path: 'automation/audit_bot.py',
      language: 'python',
      description: "Script d'automatisation UIAutomator2 + ADB",
      content: generatePythonAuditScript(config),
    },
    {
      path: 'automation/record_actions.py',
      language: 'python',
      description: "Enregistreur local d'actions manuelles sur APK via ADB",
      content: generateRecorderScript(config),
    },
    {
      path: 'automation/config.json',
      language: 'json',
      description: 'Configuration structurée des étapes et coordonnées',
      content: generateAutomationJson(config),
    },
    {
      path: 'automation/requirements.txt',
      language: 'text',
      description: 'Dépendances Python pour le runner GitHub',
      content: 'uiautomator2==3.2.8\nPillow>=10.0.0\n',
    },
    {
      path: 'README.md',
      language: 'markdown',
      description: 'Documentation et guide de configuration du dépôt',
      content: generateReadmeMarkdown(config),
    },
  ];
}
