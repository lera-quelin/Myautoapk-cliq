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
    repoName: 'Myautoapp-apk',
    workflowName: 'Daily APK Video Audit',
    packageName: 'com.exemple.videoaudit',
    mainActivity: '.MainActivity',
    apkSourceMode: 'secret_url',
    apkRepoPath: 'apk/app-release.apk',
    androidApiLevel: 33,
    cronExpression: '0 8 * * *',
    timezoneLabel: 'UTC (08:00 chaque matin)',
    enableManualDispatch: true,
    auditLoopCount: 15,
    screenWidth: 1080,
    screenHeight: 2400,
    steps: [
      {
        id: 'step-launch',
        type: 'launch_app',
        label: "Démarrer l'application d'audit",
        inAuditLoop: false,
      },
      {
        id: 'step-boot-wait',
        type: 'wait',
        label: 'Attendre le chargement initial',
        durationSec: 6,
        inAuditLoop: false,
      },
      {
        id: 'step-watch-wait',
        type: 'wait',
        label: 'Lecture de la vidéo à auditer',
        durationSec: 4,
        inAuditLoop: true,
      },
      {
        id: 'step-click-audit',
        type: 'tap_text',
        label: "Cliquer sur le bouton d'audit",
        targetText: 'Auditer la vidéo',
        inAuditLoop: true,
      },
      {
        id: 'step-confirm-coords',
        type: 'tap_coords',
        label: 'Confirmer la validation (bouton bas)',
        x: 540,
        y: 2170,
        inAuditLoop: true,
      },
      {
        id: 'step-screenshot',
        type: 'screenshot',
        label: "Capturer la preuve d'audit",
        inAuditLoop: true,
      },
      {
        id: 'step-next-video',
        type: 'swipe',
        label: 'Passer à la vidéo suivante',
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
    inAuditLoop: overrides.inAuditLoop ?? type !== 'launch_app',
    ...(type === 'wait' ? { durationSec: 3 } : {}),
    ...(type === 'tap_text' ? { targetText: 'Auditer' } : {}),
    ...(type === 'tap_id' ? { resourceId: 'btn_audit_video' } : {}),
    ...(type === 'tap_coords' ? { x: 540, y: 1800 } : {}),
    ...(type === 'swipe' ? { swipeDirection: 'up' } : {}),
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
    loop_steps: config.steps
      .filter((s) => s.inAuditLoop)
      .map(serializeStepForJson),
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
    ...(step.swipeDirection !== undefined ? { swipe_direction: step.swipeDirection } : {}),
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
    ? `\n  workflow_dispatch:\n    inputs:\n      loop_count:\n        description: "Nombre de vidéos à auditer"\n        required: false\n        default: "${config.auditLoopCount}"`
    : '';

  return `name: ${config.workflowName}

on:
  schedule:
    - cron: '${config.cronExpression}'${dispatchTrigger}

jobs:
  run-apk-audit:
    name: Exécuter l'audit APK sur émulateur Android
    runs-on: ubuntu-latest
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

      - name: Activer KVM pour l'émulateur Android
        run: |
          echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules
          sudo udevadm control --reload-rules
          sudo udevadm trigger --name-match=kvm

      - name: Démarrer l'émulateur Android et exécuter le bot
        uses: reactivecircus/android-emulator-runner@v2
        with:
          api-level: ${config.androidApiLevel}
          target: google_apis
          arch: x86_64
          profile: pixel_6
          emulator-options: -no-snapshot-save -no-window -gpu swiftshader_indirect -noaudio -no-boot-anim
          disable-animations: true
          script: |
            adb wait-for-device
            adb install -r -g app-target.apk
            mkdir -p artifacts
            LOOP_OVERRIDE="\${{ github.event.inputs.loop_count }}"
            python automation/audit_bot.py --config automation/config.json \${LOOP_OVERRIDE:+--loops "$LOOP_OVERRIDE"}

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
Démarre l'application Android cible et exécute les clics d'audit vidéo.
"""

import argparse
import json
import os
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

import uiautomator2 as u2


ARTIFACTS_DIR = Path("artifacts")


def log(message: str) -> None:
    timestamp = datetime.utcnow().strftime("%H:%M:%S")
    print(f"[{timestamp}] {message}", flush=True)


def run_adb(args: list[str]) -> str:
    cmd = ["adb", *args]
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        log(f"Avertissement ADB ({' '.join(cmd)}): {result.stderr.strip()}")
    return result.stdout.strip()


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

    elif step_type == "wait":
        duration = float(step.get("duration_sec", 3))
        time.sleep(duration)

    elif step_type == "tap_text":
        text = step.get("target_text", "")
        el = device(text=text)
        if el.wait(timeout=8.0):
            el.click()
        else:
            partial = device(textContains=text)
            if partial.wait(timeout=4.0):
                partial.click()
            else:
                raise RuntimeError(f"Bouton introuvable avec le texte : '{text}'")

    elif step_type == "tap_id":
        res_id = step.get("resource_id", "")
        full_id = res_id if ":id/" in res_id else f"{package_name}:id/{res_id}"
        el = device(resourceId=full_id)
        if el.wait(timeout=8.0):
            el.click()
        else:
            raise RuntimeError(f"Composant introuvable avec l'ID : '{full_id}'")

    elif step_type == "tap_coords":
        x = int(step.get("x", 540))
        y = int(step.get("y", 1800))
        run_adb(["shell", "input", "tap", str(x), str(y)])

    elif step_type == "swipe":
        direction = step.get("swipe_direction", "up")
        perform_swipe(direction, width, height)

    elif step_type == "screenshot":
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        safe_tag = iteration_label.replace("/", "-").replace(" ", "_")
        target_path = ARTIFACTS_DIR / f"audit_{safe_tag}_{int(time.time())}.png"
        device.screenshot(str(target_path))
        log(f"Capture enregistrée : {target_path}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Exécuteur d'audit APK automatisé")
    parser.add_argument("--config", default="automation/config.json", help="Chemin du fichier config.json")
    parser.add_argument("--loops", type=int, default=None, help="Surcharge du nombre d'itérations")
    args = parser.parse_args()

    with open(args.config, "r", encoding="utf-8") as fh:
        config = json.load(fh)

    loop_count = args.loops if args.loops is not None else int(config.get("audit_loop_count", 10))
    log(f"Connexion à l'émulateur via UIAutomator2 pour {config['package_name']}...")
    device = u2.connect()

    for step in config.get("setup_steps", []):
        execute_step(device, step, config, "init")

    loop_steps = config.get("loop_steps", [])
    success_count = 0

    for idx in range(1, loop_count + 1):
        iteration_label = f"video_{idx:03d}"
        try:
            for step in loop_steps:
                execute_step(device, step, config, iteration_label)
            success_count += 1
        except Exception as exc:
            log(f"Erreur à l'itération {iteration_label}: {exc}")
            ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
            device.screenshot(str(ARTIFACTS_DIR / f"error_{iteration_label}.png"))

    log(f"Session terminée : {success_count}/{loop_count} vidéos auditées avec succès.")
    return 0 if success_count > 0 else 1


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
3. Dans l'onglet **Actions** de \`${repoUrl}\`, activez les workflows puis testez un premier lancement avec **Run workflow**.

## Planification automatique

- **Fréquence Cron** : \`${config.cronExpression}\` (${config.timezoneLabel})
- **Vidéos auditées par exécution** : ${config.auditLoopCount}
- **Artefacts** : Les captures d'écran de preuve sont conservées 14 jours dans l'onglet Actions après chaque exécution.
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
