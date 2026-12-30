#!/usr/bin/env python3
"""
Enregistreur d'actions manuelles ADB pour lera-quelin/Myautoapk-cliq.
Lance app.apk sur un téléphone Android (USB) ou émulateur local, écoute vos
clics manuels via 'adb shell getevent' + UIAutomator2 et génère automation/config.json.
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
    m = re.search(r"(\d+)x(\d+)", out)
    if m:
        return int(m.group(1)), int(m.group(2))
    return 1080, 2400


def get_touch_max_bounds() -> tuple[int, int]:
    out = subprocess.check_output(["adb", "shell", "getevent", "-p"], text=True)
    max_x, max_y = 1080, 2400
    mx = re.search(r"0035\s*:.*?max\s+(\d+)", out)
    my = re.search(r"0036\s*:.*?max\s+(\d+)", out)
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
            m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", bounds)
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
    parser.add_argument("--package", default="com.arround.afree", help="Package ID Android")
    parser.add_argument("--activity", default="com.arround.afree.MainActivity", help="Activité principale")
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

    print("\nEnregistrement actif ! Effectuez vos clics manuellement sur l'écran Android.")
    print("Appuyez sur Ctrl+C dès que vous avez terminé une boucle complète d'audit.\n")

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
        print("\nArrêt de l'enregistrement...")
    finally:
        proc.terminate()

    output = {
        "project": "lera-quelin/Myautoapp-apk",
        "package_name": args.package,
        "main_activity": args.activity,
        "audit_loop_count": 15,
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
