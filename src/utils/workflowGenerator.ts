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
    ? `\n  workflow_dispatch:\n    inputs:\n      mode:\n        description: "Mode (audit = boucle auto, discover = capture écran + liste des boutons)"\n        required: false\n        default: "audit"\n        type: choice\n        options:\n          - audit\n          - discover\n      loop_count:\n        description: "Nombre de vidéos à auditer"\n        required: false\n        default: "${config.auditLoopCount}"`
    : '';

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
          AUDIT_LOOP_OVERRIDE: \${{ github.event.inputs.loop_count }}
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
        dismiss_system_dialogs(device)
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
    import xml.etree.ElementTree as ET
    import re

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
        m = re.match(r"\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]", bounds)
        center = None
        if m:
            x1, y1, x2, y2 = map(int, m.groups())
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
