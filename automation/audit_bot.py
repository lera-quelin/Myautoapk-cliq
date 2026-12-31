#!/usr/bin/env python3
"""
Bot d'automatisation APK généré pour lera-quelin/Myautoapk-cliq.
Démarre l'application Android cible, gère l'authentification initiale
(Secrets GitHub + captcha mathématique + acceptation EULA) et exécute
l'audit vidéo sur Shorts uniquement (attente cœur non grisé + vérification
qu'il n'est pas déjà orange/liké avant de cliquer, puis bouton actualiser en haut à droite).
"""

import argparse
import base64
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from collections import deque
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

import uiautomator2 as u2


ARTIFACTS_DIR = Path("artifacts")
RESTART_FLAG_FILE = ARTIFACTS_DIR / "needs_restart.flag"

_BOUNDS_RE = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")
_MATH_RE = re.compile(r"(\d+)\s*([+\-×xX*÷/])\s*(\d+)\s*(?:=\s*\??)?")
_STAR_NUM_RE = re.compile(r"(\d[\d\s.,]*)")
_ACTIVE_TELEMETRY: Any = None


def log(message: str) -> None:
    timestamp = datetime.utcnow().strftime("%H:%M:%S")
    line = f"[{timestamp}] {message}"
    print(line, flush=True)
    if _ACTIVE_TELEMETRY is not None:
        try:
            _ACTIVE_TELEMETRY.record_log(line)
        except Exception:
            pass


def extract_profile_stars_from_xml(xml_str: str) -> dict[str, Any] | None:
    """
    Extrait le solde exact de Stars affiché sur l'écran Profile connecté d'AFree.
    Recherche un nœud contenant 'star' / 'stars' / 'étoile' (avec le chiffre intégré ou adjacent).
    """
    if not xml_str:
        return None
    try:
        root = ET.fromstring(xml_str)
    except ET.ParseError:
        return None

    def _parse_number(raw: str) -> float | None:
        m = _STAR_NUM_RE.search(raw or "")
        if not m:
            return None
        token = m.group(1).strip().replace(" ", "").replace("\u00a0", "")
        if "," in token and "." in token:
            if token.rfind(",") > token.rfind("."):
                token = token.replace(".", "").replace(",", ".")
            else:
                token = token.replace(",", "")
        elif "," in token:
            parts = token.split(",")
            token = "".join(parts) if len(parts[-1]) == 3 and len(parts) > 1 else ".".join(parts)
        try:
            val = float(token)
        except ValueError:
            return None
        return round(val, 4) if val >= 0 else None

    nodes: list[tuple[str, tuple[int, int, int, int] | None]] = []
    for node in root.iter("node"):
        txt = (node.attrib.get("text") or "").strip()
        desc = (node.attrib.get("content-desc") or "").strip()
        label = txt or desc
        if not label:
            continue
        nodes.append((label, _parse_bounds(node.attrib.get("bounds", ""))))

    # 1) Direct match containing star/étoile + number in the same label (ex: "15.8 Stars", "Stars: 120,4")
    for label, _ in nodes:
        low = label.lower()
        if any(k in low for k in ("stars", "star", "étoiles", "étoile", "etoiles", "etoile")):
            if any(skip in low for skip in ("restart", "start", "startup", "unstar")):
                continue
            val = _parse_number(label)
            if val is not None:
                return {"value": val, "raw_text": label, "source": "inline_label"}

    # 2) Label 'Stars' with numeric value in a nearby node (same column or row)
    for label, b in nodes:
        low = label.lower().strip(": •·-")
        if low not in ("star", "stars", "étoile", "étoiles", "etoile", "etoiles", "my stars", "mes stars", "solde stars"):
            continue
        if not b:
            continue
        lx, ly = (b[0] + b[2]) // 2, (b[1] + b[3]) // 2
        best: tuple[float, float, str] | None = None
        for other, ob in nodes:
            if other == label or not ob:
                continue
            if not re.fullmatch(r"[\d\s.,kK]+", other.strip()):
                continue
            val = _parse_number(other)
            if val is None:
                continue
            if other.strip().lower().endswith("k"):
                val = round(val * 1000, 4)
            ox, oy = (ob[0] + ob[2]) // 2, (ob[1] + ob[3]) // 2
            dist = ((ox - lx) ** 2 + (oy - ly) ** 2) ** 0.5
            if dist <= 260 and (best is None or dist < best[0]):
                best = (dist, val, f"{label}: {other}")
        if best is not None:
            return {"value": best[1], "raw_text": best[2], "source": "nearby_node"}

    return None


class LiveTelemetryPublisher:
    """
    Publie en direct les logs récents, les compteurs de clics confirmés et le solde Stars
    du profil AFree sur la branche dédiée `live-telemetry` (`runs/<run_id>.json`).
    Conçu pour ne jamais interrompre l'audit si le réseau ou l'API GitHub échoue.
    """

    def __init__(
        self,
        *,
        run_id: str,
        run_number: int,
        workflow: str,
        repo_full: str,
        token: str,
        branch: str = "live-telemetry",
        flush_interval_sec: float = 20.0,
        max_log_lines: int = 160,
    ) -> None:
        self.run_id = str(run_id)
        self.run_number = int(run_number)
        self.workflow = workflow  # "shorts" | "videos"
        self.repo_full = repo_full
        self.token = token
        self.branch = branch
        self.flush_interval_sec = max(5.0, float(flush_interval_sec))
        self.logs: deque[str] = deque(maxlen=max_log_lines)
        self.started_at = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
        self.status = "in_progress"
        self.liked_confirmed = 0
        self.already_liked = 0
        self.liked_unconfirmed = 0
        self.errors = 0
        self.orange_sum = 0.0
        self.orange_count = 0
        self.items_seen: set[str] = set()
        self.profile_stars_start: dict[str, Any] | None = None
        self.profile_stars_end: dict[str, Any] | None = None
        self._last_flush = 0.0
        self._remote_sha: str | None = None
        self._branch_checked = False
        self.enabled = bool(self.run_id and self.repo_full and self.token)

    def record_log(self, line: str) -> None:
        self.logs.append(line)
        m_item = re.search(r"\[((?:short|video)_\d+)\]", line)
        if m_item:
            self.items_seen.add(m_item.group(1))
        m_short = re.search(r"J'aime confirmé\s*\(cœur orange=(\d+)%\)", line)
        m_video = re.search(r"J'aime Videos confirmé\s*\(ovale orange=(\d+)%\)", line)
        if m_short or m_video:
            self.liked_confirmed += 1
            pct = float((m_short or m_video).group(1))
            self.orange_sum += pct
            self.orange_count += 1
        elif "Déjà liké" in line:
            self.already_liked += 1
        elif "Clic J'aime envoyé (" in line:
            self.liked_unconfirmed += 1
        elif "ALERTE :" in line or "RuntimeError" in line or "Traceback" in line:
            self.errors += 1

        if self.enabled and (time.monotonic() - self._last_flush) >= self.flush_interval_sec:
            self.flush(force=False)

    def set_profile_stars(self, stage: str, info: dict[str, Any] | None) -> None:
        if not info:
            return
        stamped = {
            "value": info["value"],
            "raw_text": info.get("raw_text", ""),
            "source": info.get("source", ""),
            "captured_at": datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        if stage == "start":
            self.profile_stars_start = stamped
        else:
            self.profile_stars_end = stamped
        if self.enabled:
            self.flush(force=True)

    def build_payload(self) -> dict[str, Any]:
        avg_orange = round(self.orange_sum / self.orange_count, 1) if self.orange_count > 0 else 0.0
        delta = None
        if self.profile_stars_start is not None and self.profile_stars_end is not None:
            delta = round(self.profile_stars_end["value"] - self.profile_stars_start["value"], 4)
        active_sec = max(
            0,
            int(
                (
                    datetime.utcnow()
                    - datetime.strptime(self.started_at, "%Y-%m-%dT%H:%M:%SZ")
                ).total_seconds()
            ),
        )
        return {
            "id": self.run_id,
            "run_number": self.run_number,
            "workflow": self.workflow,
            "name": (
                "Daily APK Feed Videos Audit"
                if self.workflow == "videos"
                else "Daily APK Shorts Videos Audit"
            ),
            "status": self.status,
            "started_at": self.started_at,
            "updated_at": datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
            "active_bot_sec": active_sec,
            "liked_confirmed": self.liked_confirmed,
            "already_liked": self.already_liked,
            "liked_unconfirmed": self.liked_unconfirmed,
            "processed": max(
                len(self.items_seen),
                self.liked_confirmed + self.already_liked + self.liked_unconfirmed,
            ),
            "errors": self.errors,
            "avg_orange_pct": avg_orange,
            "profile_stars": {
                "start": self.profile_stars_start,
                "end": self.profile_stars_end,
                "delta": delta,
            },
            "recent_logs": list(self.logs),
        }

    def _gh_request(self, method: str, path: str, body: dict | None = None) -> dict:
        url = f"https://api.github.com/repos/{self.repo_full}{path}"
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json",
            "User-Agent": "myautoapp-live-telemetry",
        }
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        with urllib.request.urlopen(req, timeout=8) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}

    def _ensure_branch(self) -> bool:
        if self._branch_checked:
            return True
        try:
            self._gh_request("GET", f"/git/ref/heads/{self.branch}")
            self._branch_checked = True
            return True
        except urllib.error.HTTPError as exc:
            if exc.code != 404:
                return False
            # Create orphan commit with minimal README if branch doesn't exist yet
            try:
                blob = self._gh_request("POST", "/git/blobs", {
                    "content": "# Live telemetry data for Myautoapk-cliq\n",
                    "encoding": "utf-8",
                })
                tree = self._gh_request("POST", "/git/trees", {
                    "tree": [{"path": "README.md", "mode": "100644", "type": "blob", "sha": blob["sha"]}],
                })
                commit = self._gh_request("POST", "/git/commits", {
                    "message": "Initialize live-telemetry branch",
                    "tree": tree["sha"],
                    "parents": [],
                })
                self._gh_request("POST", "/git/refs", {
                    "ref": f"refs/heads/{self.branch}",
                    "sha": commit["sha"],
                })
                self._branch_checked = True
                return True
            except Exception:
                return False
        except Exception:
            return False

    def flush(self, *, force: bool = False) -> None:
        if not self.enabled:
            return
        if not force and (time.monotonic() - self._last_flush) < self.flush_interval_sec:
            return
        self._last_flush = time.monotonic()
        try:
            if not self._ensure_branch():
                return
            rel_path = f"runs/{self.run_id}.json"
            if self._remote_sha is None:
                try:
                    existing = self._gh_request("GET", f"/contents/{rel_path}?ref={self.branch}")
                    self._remote_sha = existing.get("sha")
                except urllib.error.HTTPError as exc:
                    if exc.code != 404:
                        return
            encoded = base64.b64encode(
                json.dumps(self.build_payload(), ensure_ascii=False, indent=2).encode("utf-8")
            ).decode("ascii")
            body: dict[str, Any] = {
                "message": f"telemetry: {self.workflow} #{self.run_number} ({self.liked_confirmed} confirmed)",
                "content": encoded,
                "branch": self.branch,
            }
            if self._remote_sha:
                body["sha"] = self._remote_sha
            resp = self._gh_request("PUT", f"/contents/{rel_path}", body)
            self._remote_sha = resp.get("content", {}).get("sha") or self._remote_sha
        except urllib.error.HTTPError as exc:
            if exc.code == 409:
                self._remote_sha = None
        except Exception:
            pass


def capture_profile_stars(
    device: u2.Device,
    config: dict,
    stage: str = "start",
) -> dict[str, Any] | None:
    """
    Ouvre brièvement l'onglet 'Profile' du compte AFree connecté, enregistre la capture
    + le XML (profile_stars_<stage>.png/.xml) et extrait le solde exact de Stars.
    Ne bloque jamais l'exécution en cas de variation d'interface.
    """
    width = int(config.get("screen_resolution", {}).get("width", 1080))
    height = int(config.get("screen_resolution", {}).get("height", 2400))
    try:
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        tap_text_with_fallback(
            device,
            {"target_text": "Profile", "x": int(width * 0.90), "y": int(height * 0.936)},
            width,
            height,
        )
        time.sleep(2.2)
        dismiss_system_dialogs(device)
        xml_str = device.dump_hierarchy()
        device.screenshot(str(ARTIFACTS_DIR / f"profile_stars_{stage}.png"))
        (ARTIFACTS_DIR / f"profile_stars_{stage}.xml").write_text(xml_str, encoding="utf-8")
        info = extract_profile_stars_from_xml(xml_str)
        if info:
            log(f"[profile_stars] Solde compte ({stage}) : {info['value']} stars ({info['raw_text']}).")
            if _ACTIVE_TELEMETRY is not None:
                _ACTIVE_TELEMETRY.set_profile_stars(stage, info)
        else:
            log(f"[profile_stars] Capture profil ({stage}) enregistrée — libellé Stars non détecté automatiquement.")
        if stage == "start":
            tap_text_with_fallback(
                device,
                {"target_text": "Feed", "x": int(width * 0.10), "y": int(height * 0.936)},
                width,
                height,
            )
            time.sleep(1.8)
        return info
    except Exception as exc:
        log(f"[profile_stars] Lecture profil ({stage}) ignorée : {exc}")
        return None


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
    cx = (x1 + x2) // 2
    cy = (y1 + y2) // 2
    run_adb(["shell", "input", "tap", str(cx), str(cy)])


def _is_keyboard_visible() -> bool:
    out = run_adb(["shell", "dumpsys", "input_method"])
    return "mInputShown=true" in out


def _hide_keyboard_if_open() -> None:
    if _is_keyboard_visible():
        run_adb(["shell", "input", "keyevent", "4"])
        time.sleep(0.5)


def _find_matching_nodes(
    root: ET.Element,
    label_query: str,
    *,
    exact: bool = False,
) -> list[tuple[ET.Element, tuple[int, int, int, int]]]:
    query = label_query.strip().lower()
    if not query:
        return []
    matches: list[tuple[ET.Element, tuple[int, int, int, int]]] = []
    for node in root.iter("node"):
        text = node.attrib.get("text", "").strip().lower()
        desc = node.attrib.get("content-desc", "").strip().lower()
        bounds = _parse_bounds(node.attrib.get("bounds", ""))
        if not bounds:
            continue
        if exact:
            if text == query or desc == query:
                matches.append((node, bounds))
        else:
            if query in text or query in desc:
                matches.append((node, bounds))
    return matches


def _click_label_button(
    device: u2.Device,
    label_text: str,
    *,
    prefer_bottom: bool = False,
    timeout: float = 6.0,
) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        dismiss_system_dialogs(device)
        xml_str = device.dump_hierarchy()
        try:
            root = ET.fromstring(xml_str)
        except ET.ParseError:
            time.sleep(0.5)
            continue

        matches = _find_matching_nodes(root, label_text, exact=True)
        if not matches:
            matches = _find_matching_nodes(root, label_text, exact=False)

        if matches:
            def sort_key(item: tuple[ET.Element, tuple[int, int, int, int]]) -> tuple[int, int]:
                node, bounds = item
                clickable_score = 1 if node.attrib.get("clickable") == "true" else 0
                cy = (bounds[1] + bounds[3]) // 2
                y_score = cy if prefer_bottom else -cy
                return (clickable_score, y_score)

            matches.sort(key=sort_key, reverse=True)
            _, target_bounds = matches[0]
            _tap_bounds_center(target_bounds)
            return True
        time.sleep(0.6)
    return False


def _bounds_overlap(
    a: tuple[int, int, int, int],
    b: tuple[int, int, int, int],
) -> bool:
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    return ax1 < bx2 and ax2 > bx1 and ay1 < by2 and ay2 > by1


def _set_edittext_value(
    device: u2.Device,
    bounds: tuple[int, int, int, int],
    value: str,
    *,
    field_index: int | None = None,
    is_secret: bool = False,
) -> None:
    """Saisit une valeur dans l'EditText EXACT correspondant à `bounds` / `field_index`."""
    _hide_keyboard_if_open()
    time.sleep(0.2)

    target_el = None
    candidates = []
    if field_index is not None:
        candidates.append(device(className="android.widget.EditText", instance=field_index))
    for el in device(className="android.widget.EditText"):
        candidates.append(el)

    for el in candidates:
        try:
            if not el.exists(timeout=0.6):
                continue
            eb = el.info.get("bounds") or {}
            el_bounds = (
                int(eb.get("left", 0)),
                int(eb.get("top", 0)),
                int(eb.get("right", 0)),
                int(eb.get("bottom", 0)),
            )
            if _bounds_overlap(el_bounds, bounds):
                target_el = el
                bounds = el_bounds
                break
        except Exception:
            continue

    if target_el is not None:
        try:
            target_el.click()
            time.sleep(0.3)
            target_el.set_text(value)
            time.sleep(0.3)
            return
        except Exception:
            pass

    _tap_bounds_center(bounds)
    time.sleep(0.4)
    focused = device(focused=True)
    if focused.exists(timeout=1.5):
        fb = focused.info.get("bounds") or {}
        f_bounds = (
            int(fb.get("left", 0)),
            int(fb.get("top", 0)),
            int(fb.get("right", 0)),
            int(fb.get("bottom", 0)),
        )
        if _bounds_overlap(f_bounds, bounds):
            focused.set_text(value)
            time.sleep(0.3)
            return
        raise RuntimeError("Le focus n'est pas sur le champ attendu — saisie annulée.")

    if is_secret:
        raise RuntimeError("Impossible de saisir le secret dans le champ ciblé via UIAutomator2.")

    safe_value = re.sub(r"[^0-9A-Za-z._@+\-]", "", value)
    if safe_value:
        run_adb(["shell", "input", "text", safe_value])
        time.sleep(0.25)


def extract_login_fields_and_captcha(
    xml_str: str,
    captcha_hint: str = "solve the sum",
) -> dict:
    """Identifie les champs Email, Password, Captcha et résout l'opération mathématique."""
    root = ET.fromstring(xml_str)
    edit_texts: list[tuple[int, ET.Element, tuple[int, int, int, int]]] = []
    captcha_expr: str | None = None
    captcha_answer: str | None = None
    captcha_y: int | None = None
    raw_idx = 0

    for node in root.iter("node"):
        bounds = _parse_bounds(node.attrib.get("bounds", ""))
        cls = node.attrib.get("class", "")
        text = node.attrib.get("text", "").strip()
        desc = node.attrib.get("content-desc", "").strip()

        if cls == "android.widget.EditText" and bounds:
            edit_texts.append((raw_idx, node, bounds))
            raw_idx += 1

        if captcha_answer is None:
            for candidate_text in (text, desc):
                ans = solve_math_captcha(candidate_text)
                if ans is not None:
                    captcha_expr = candidate_text
                    captcha_answer = ans
                    if bounds:
                        captcha_y = (bounds[1] + bounds[3]) // 2
                    break

    edit_texts.sort(key=lambda item: item[2][1])

    email_item: tuple[int, tuple[int, int, int, int]] | None = None
    password_item: tuple[int, tuple[int, int, int, int]] | None = None
    captcha_item: tuple[int, tuple[int, int, int, int]] | None = None
    used_indices: set[int] = set()

    hint_tokens = [t for t in re.split(r"\s+", captcha_hint.lower()) if len(t) >= 3]

    for pos, (inst_idx, node, bounds) in enumerate(edit_texts):
        meta = _node_meta_text(node)
        is_pw = node.attrib.get("password") == "true"
        if email_item is None and any(k in meta for k in ("email", "e-mail", "mail", "user")):
            email_item = (inst_idx, bounds)
            used_indices.add(pos)
        elif password_item is None and (is_pw or any(k in meta for k in ("password", "pass", "mot de passe"))):
            password_item = (inst_idx, bounds)
            used_indices.add(pos)
        elif captcha_item is None and (
            any(k in meta for k in ("solve", "sum", "captcha", "calcul", "answer", "result"))
            or (hint_tokens and all(tok in meta for tok in hint_tokens[:2]))
        ):
            captcha_item = (inst_idx, bounds)
            used_indices.add(pos)

    remaining = [(pos, inst_idx, bounds) for pos, (inst_idx, _, bounds) in enumerate(edit_texts) if pos not in used_indices]
    if email_item is None and remaining:
        _, inst_idx, bounds = remaining.pop(0)
        email_item = (inst_idx, bounds)
    if password_item is None and remaining:
        _, inst_idx, bounds = remaining.pop(0)
        password_item = (inst_idx, bounds)
    if captcha_item is None and remaining:
        if captcha_y is not None:
            remaining.sort(key=lambda item: abs(((item[2][1] + item[2][3]) // 2) - captcha_y))
        _, inst_idx, bounds = remaining.pop(0)
        captcha_item = (inst_idx, bounds)

    return {
        "email_bounds": email_item[1] if email_item else None,
        "email_index": email_item[0] if email_item else None,
        "password_bounds": password_item[1] if password_item else None,
        "password_index": password_item[0] if password_item else None,
        "captcha_bounds": captcha_item[1] if captcha_item else None,
        "captcha_index": captcha_item[0] if captcha_item else None,
        "captcha_expr": captcha_expr,
        "captcha_answer": captcha_answer,
        "edit_text_count": len(edit_texts),
    }


def _read_edittext_text(device: u2.Device, bounds: tuple[int, int, int, int]) -> str:
    for el in device(className="android.widget.EditText"):
        try:
            eb = el.info.get("bounds") or {}
            el_bounds = (
                int(eb.get("left", 0)),
                int(eb.get("top", 0)),
                int(eb.get("right", 0)),
                int(eb.get("bottom", 0)),
            )
            if _bounds_overlap(el_bounds, bounds):
                return str(el.info.get("text") or "")
        except Exception:
            continue
    return ""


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
    """
    Si l'écran 'Terms of Service' apparaît après Sign in, coche
    'I agree to the End User License Agreement' puis clique sur 'Continue'.
    """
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

    agree_matches = _find_matching_nodes(root, "i agree", exact=False)
    if not agree_matches:
        agree_matches = _find_matching_nodes(root, "end user license agreement", exact=False)

    if agree_matches:
        # Cible la case à cocher / ligne 'I agree...'
        agree_matches.sort(key=lambda item: item[1][0])
        _, bounds = agree_matches[0]
        _tap_bounds_center(bounds)
        time.sleep(0.8)

        # Si 'Continue' reste désactivé, tente la zone carrée à gauche (incluse ou adjacente)
        if not _is_continue_enabled(device.dump_hierarchy()):
            cy = (bounds[1] + bounds[3]) // 2
            candidate_x = max(48, bounds[0] - 48) if bounds[0] > 110 else max(85, bounds[0] + 45)
            log(f"Clic direct sur la case à cocher ({candidate_x}, {cy})...")
            run_adb(["shell", "input", "tap", str(candidate_x), str(cy)])
            time.sleep(0.8)
            if not _is_continue_enabled(device.dump_hierarchy()) and bounds[0] > 110:
                alt_x = bounds[0] + 45
                run_adb(["shell", "input", "tap", str(alt_x), str(cy)])
                time.sleep(0.8)
    else:
        # Recherche d'un CheckBox / élément cochable standard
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
    """
    Analyse une collection de pixels (R, G, B) du cercle supérieur du bouton J'aime.
    Retourne (is_orange, orange_ratio, bright_white_ratio).
    Un cœur déjà liké dans AFree est un cœur blanc dans un cercle orange (~R:255, G:116-128, B:0).
    """
    total = 0
    orange_count = 0
    white_count = 0

    for pixel in rgb_pixels:
        r, g, b = pixel[:3]
        total += 1
        if r >= 180 and 50 <= g <= 185 and b <= 105 and (r - b) >= 85 and (r - g) >= 25:
            orange_count += 1
        elif r >= 205 and g >= 205 and b >= 205:
            white_count += 1

    denom = max(1, total)
    orange_ratio = orange_count / denom
    white_ratio = white_count / denom
    return orange_ratio >= 0.16, orange_ratio, white_ratio


def is_like_button_orange(image: Any, bounds: tuple[int, int, int, int]) -> tuple[bool, float, float]:
    """Extrait la zone circulaire supérieure du bouton J'aime puis délègue à is_orange_like_rgb."""
    x1, y1, x2, y2 = bounds
    w = max(1, x2 - x1)
    h = max(1, y2 - y1)
    crop_x1 = max(0, min(image.width - 1, x1 + int(w * 0.08)))
    crop_x2 = max(crop_x1 + 1, min(image.width, x2 - int(w * 0.08)))
    crop_y1 = max(0, min(image.height - 1, y1 + int(h * 0.04)))
    crop_y2 = max(crop_y1 + 1, min(image.height, y1 + int(h * 0.70)))

    crop = image.crop((crop_x1, crop_y1, crop_x2, crop_y2)).convert("RGB")
    return is_orange_like_rgb(crop.getdata())


def find_like_nodes(xml_str: str, preferred_id: str = "short-like") -> list[tuple[ET.Element, tuple[int, int, int, int]]]:
    """Trouve les boutons Like visibles dans la hiérarchie Android."""
    root = ET.fromstring(xml_str)
    exact_id_matches: list[tuple[ET.Element, tuple[int, int, int, int]]] = []
    fuzzy_matches: list[tuple[ET.Element, tuple[int, int, int, int]]] = []

    for node in root.iter("node"):
        bounds = _parse_bounds(node.attrib.get("bounds", ""))
        if not bounds:
            continue
        x1, y1, x2, y2 = bounds
        # Ignore les zones hors zone utile (barre système en haut / barre de nav tout en bas)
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

        if (
            "like" in res_id
            or "heart" in res_id
            or desc in ("like", "unlike", "j'aime", "jaime")
            or text in ("like", "unlike", "j'aime", "jaime")
        ):
            fuzzy_matches.append((node, bounds))

    matches = exact_id_matches or fuzzy_matches
    matches.sort(key=lambda item: item[1][1])
    return matches


def _inspect_like_state(
    device: u2.Device,
    preferred_id: str,
    screen_img: Any,
    xml_str: str,
) -> dict:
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

    # Actif dès que XML enabled+clickable (et pas figé/invisible) ou déjà orange
    ready = enabled and clickable
    return {
        "found": True,
        "ready": ready,
        "already_liked": already_liked,
        "bounds": bounds,
        "orange_ratio": orange_ratio,
        "white_ratio": white_ratio,
    }


def perform_like_if_unliked(device: u2.Device, step: dict, config: dict, iteration_label: str) -> str:
    """
    Lit la vidéo au moins `min_watch_sec`, attend que le bouton J'aime soit visible
    et cliquable (non grisé), vérifie s'il est déjà liké (cœur blanc dans cercle orange) :
    - si déjà liké : ignore le clic et passe au suivant ;
    - sinon : clique sur J'aime et vérifie la prise en compte.
    """
    preferred_id = step.get("resource_id", "short-like") or "short-like"
    min_watch_sec = float(step.get("min_watch_sec", 3))
    max_wait_sec = float(step.get("max_wait_sec", 20))
    allow_open_card = bool(step.get("allow_open_card", False))

    if min_watch_sec > 0:
        log(f"[{iteration_label}] Lecture de la vidéo ({min_watch_sec:.0f}s) avant vérification J'aime...")
        time.sleep(min_watch_sec)

    deadline = time.time() + max_wait_sec
    last_state: dict = {"found": False, "ready": False, "already_liked": False, "bounds": None}
    opened_detail = False

    def cleanup_and_return(result: str) -> str:
        if opened_detail:
            log(f"[{iteration_label}] Fermeture de la vue détaillée (retour grille via keyevent 4)...")
            run_adb(["shell", "input", "keyevent", "4"])
            time.sleep(1.2)
        return result

    while time.time() < deadline:
        dismiss_system_dialogs(device)
        xml_str = device.dump_hierarchy()
        screen_img = device.screenshot()
        state = _inspect_like_state(device, preferred_id, screen_img, xml_str)
        last_state = state

        if state["found"] and state["ready"]:
            if state["already_liked"]:
                log(
                    f"[{iteration_label}] Déjà liké (cœur orange={state['orange_ratio']:.0%}) "
                    "— aucun clic, passage direct à la vidéo suivante."
                )
                return cleanup_and_return("skipped_already_liked")

            log(
                f"[{iteration_label}] Bouton J'aime actif (non grisé, orange={state['orange_ratio']:.0%}) "
                f"— clic aux coordonnées {state['bounds']}."
            )
            _tap_bounds_center(state["bounds"])
            time.sleep(1.3)

            # Vérifie que le cœur est bien devenu orange après clic
            confirm_img = device.screenshot()
            is_now_orange, now_orange_ratio, _ = is_like_button_orange(confirm_img, state["bounds"])
            if is_now_orange:
                log(f"[{iteration_label}] J'aime confirmé (cœur orange={now_orange_ratio:.0%}).")
            else:
                log(f"[{iteration_label}] Clic J'aime envoyé (orange mesuré={now_orange_ratio:.0%}).")

            return cleanup_and_return("liked")

        # Dans l'onglet Videos, si c'est une liste de vignettes sans bouton cœur direct, ouvre la 1ère vidéo
        if allow_open_card and not state["found"] and not opened_detail and (deadline - time.time()) < (max_wait_sec - 3.0):
            width = config.get("screen_resolution", {}).get("width", 1080)
            height = config.get("screen_resolution", {}).get("height", 2400)
            log(f"[{iteration_label}] Aucun cœur visible dans la liste Videos — ouverture de la vidéo en haut...")
            run_adb(["shell", "input", "tap", str(width // 2), str(int(height * 0.36))])
            opened_detail = True
            time.sleep(2.5)
            continue

        time.sleep(0.8)

    if not last_state["found"]:
        log(f"[{iteration_label}] Bouton J'aime non détecté dans le délai ({max_wait_sec:.0f}s) — passage au suivant.")
        return cleanup_and_return("not_found")
    log(f"[{iteration_label}] Bouton J'aime resté grisé/désactivé — passage au suivant.")
    return cleanup_and_return("disabled_timeout")


def is_pill_orange(image: Any, bounds: tuple[int, int, int, int]) -> tuple[bool, float, float]:
    """
    Analyse la totalité d'une pilule ovale J'aime (cœur + compteur côte à côte, onglet Videos).
    Retourne (is_orange, orange_ratio, white_ratio).
    Capture 2 (non liké) : ~0% orange / ~96% blanc.
    Capture 3 (déjà liké) : ~65% orange / ~31% blanc.
    """
    x1, y1, x2, y2 = bounds
    w = max(1, x2 - x1)
    h = max(1, y2 - y1)
    crop_x1 = max(0, min(image.width - 1, x1 + int(w * 0.04)))
    crop_x2 = max(crop_x1 + 1, min(image.width, x2 - int(w * 0.04)))
    crop_y1 = max(0, min(image.height - 1, y1 + int(h * 0.06)))
    crop_y2 = max(crop_y1 + 1, min(image.height, y2 - int(h * 0.06)))
    crop = image.crop((crop_x1, crop_y1, crop_x2, crop_y2)).convert("RGB")
    return is_orange_like_rgb(crop.getdata())


def is_videos_list_visible(xml_str: str) -> bool:
    """
    Retourne True lorsque la liste Feed → Videos est affichée (barre Shorts/Videos/Channels visible).
    IMPORTANT : ne JAMAIS rejeter sur 'likes •' car chaque vignette de la liste affiche
    'Auteur • 611 likes • 0 comments' (Capture 1). Seul 'Add a public comment' (ou la
    disparition de la barre d'onglets) caractérise le modal de lecture ouvert.
    """
    if not xml_str:
        return False
    lower = xml_str.lower()
    if "add a public comment" in lower or "public comment" in lower:
        return False
    try:
        root = ET.fromstring(xml_str)
    except ET.ParseError:
        return False
    found_tabs: set[str] = set()
    for node in root.iter("node"):
        text = node.attrib.get("text", "").strip().lower()
        desc = node.attrib.get("content-desc", "").strip().lower()
        for label in (text, desc):
            if label in ("shorts", "videos", "channels"):
                found_tabs.add(label)
    return len(found_tabs) >= 2 and "videos" in found_tabs


def is_video_modal_open(xml_str: str) -> bool:
    """Retourne True si le modal de lecture d'une vidéo Feed est actuellement ouvert."""
    if not xml_str:
        return False
    lower = xml_str.lower()
    if "add a public comment" in lower or "public comment" in lower:
        return True
    return not is_videos_list_visible(xml_str)


def is_videos_tab_active_visual(image: Any) -> bool:
    """
    Vérifie visuellement que le trait orange de l'onglet actif se trouve bien sous 'Videos'
    (tiers central de l'écran, y ≈ 86.5%..89.5%) et non sous 'Shorts' (tiers gauche).
    """
    w = image.width
    h = image.height
    y_start = int(h * 0.865)
    y_end = int(h * 0.895)
    rgb = image.convert("RGB")

    def count_orange(x1: int, x2: int) -> int:
        cnt = 0
        for y in range(max(0, y_start), min(h, y_end)):
            for x in range(max(0, x1), min(w, x2), 4):
                r, g, b = rgb.getpixel((x, y))[:3]
                if r >= 180 and 50 <= g <= 185 and b <= 105 and (r - b) >= 85 and (r - g) >= 25:
                    cnt += 1
        return cnt

    shorts_orange = count_orange(0, int(w * 0.333))
    videos_orange = count_orange(int(w * 0.333), int(w * 0.666))
    return videos_orange >= 40 and videos_orange > shorts_orange * 2


def _save_debug_snapshot(device: u2.Device, tag: str, xml_str: str | None = None) -> None:
    try:
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        device.screenshot(str(ARTIFACTS_DIR / f"{tag}.png"))
        if xml_str is not None:
            (ARTIFACTS_DIR / f"{tag}.xml").write_text(xml_str, encoding="utf-8")
    except Exception:
        pass


def _find_add_comment_y(root: ET.Element) -> int | None:
    for node in root.iter("node"):
        text = node.attrib.get("text", "").strip().lower()
        desc = node.attrib.get("content-desc", "").strip().lower()
        if "add a public comment" in text or "add a public comment" in desc or "public comment" in text:
            b = _parse_bounds(node.attrib.get("bounds", ""))
            if b:
                return b[1]
    return None


def find_modal_close_x_node(
    xml_str: str,
    width: int,
    height: int,
) -> tuple[int, int, int, int] | None:
    """Recherche le bouton 'X' en haut à droite du modal de lecture vidéo dans l'arbre XML."""
    try:
        root = ET.fromstring(xml_str)
    except ET.ParseError:
        return None

    named_candidates: list[tuple[int, tuple[int, int, int, int]]] = []
    pos_candidates: list[tuple[int, tuple[int, int, int, int]]] = []
    min_x = int(width * 0.78)
    min_y = int(height * 0.015)
    max_y = int(height * 0.16)

    for node in root.iter("node"):
        b = _parse_bounds(node.attrib.get("bounds", ""))
        if not b:
            continue
        x1, y1, x2, y2 = b
        nw, nh = x2 - x1, y2 - y1
        if x1 < min_x or y1 < min_y or y2 > max_y:
            continue
        if nw < 20 or nh < 20 or nw > int(width * 0.24) or nh > int(height * 0.11):
            continue

        meta = _node_meta_text(node)
        cx = (x1 + x2) // 2
        if any(k in meta for k in ("close", "dismiss", "fermer", "cancel", "modal-close")) or meta in ("x", "×", "✕", "✖"):
            named_candidates.append((cx, b))
        elif node.attrib.get("clickable") == "true":
            pos_candidates.append((cx, b))

    if named_candidates:
        named_candidates.sort(key=lambda item: item[0], reverse=True)
        return named_candidates[0][1]
    if pos_candidates:
        pos_candidates.sort(key=lambda item: (item[0], -item[1][1]), reverse=True)
        return pos_candidates[0][1]
    return None


def find_modal_close_x_visual(image: Any) -> tuple[int, int] | None:
    """
    Détecte visuellement la croix sombre 'X' sur le bandeau supérieur blanc
    à droite du modal (évite la barre vidéo noire située juste en dessous).
    """
    w = image.width
    h = image.height
    x_start = int(w * 0.85)
    x_end = int(w * 0.99)
    y_start = int(h * 0.045)
    y_end = int(h * 0.145)
    rgb = image.convert("RGB")
    dark_xs: list[int] = []
    dark_ys: list[int] = []

    for y in range(y_start, y_end):
        row_pixels = [rgb.getpixel((x, y)) for x in range(x_start, x_end)]
        if not row_pixels:
            continue
        # Ignore les lignes du lecteur vidéo noir (on veut uniquement l'en-tête clair)
        bright_count = sum(1 for r, g, b in row_pixels if r >= 210 and g >= 210 and b >= 210)
        if bright_count < len(row_pixels) * 0.55:
            continue
        for idx, (r, g, b) in enumerate(row_pixels):
            if r < 95 and g < 95 and b < 95:
                dark_xs.append(x_start + idx)
                dark_ys.append(y)

    if len(dark_xs) < 12:
        return None
    return (min(dark_xs) + max(dark_xs)) // 2, (min(dark_ys) + max(dark_ys)) // 2


def _find_orange_pill_visual(
    image: Any,
    x_min: int,
    x_max: int,
    y_min: int,
    y_max: int,
) -> tuple[tuple[int, int, int, int], float] | None:
    """Détecte visuellement l'ovale orange du bouton J'aime déjà liké dans le modal Videos."""
    rgb = image.convert("RGB")
    ox: list[int] = []
    oy: list[int] = []
    step = 2 if image.width >= 600 else 1

    for y in range(max(0, y_min), min(image.height, y_max), step):
        for x in range(max(0, x_min), min(image.width, x_max), step):
            r, g, b = rgb.getpixel((x, y))[:3]
            if r >= 180 and 50 <= g <= 185 and b <= 105 and (r - b) >= 85 and (r - g) >= 25:
                ox.append(x)
                oy.append(y)

    if len(ox) < 25:
        return None
    x1, x2 = min(ox), max(ox)
    y1, y2 = min(oy), max(oy)
    bw, bh = x2 - x1, y2 - y1
    if bw < int(image.width * 0.08) or bh < int(image.height * 0.018):
        return None
    _, ratio, _ = is_pill_orange(image, (x1, y1, x2, y2))
    if ratio < 0.20:
        return None
    return (x1, y1, x2, y2), ratio


def find_video_modal_like_pill(
    xml_str: str,
    screen_img: Any,
    width: int,
    height: int,
    preferred_id: str = "video-like",
) -> dict:
    """
    Localise et inspecte la pilule J'aime dans le modal Videos :
    1) Détection XML précise (exclut le texte récapitulatif '615 likes • 0 comments').
    2) Secours visuel : ovale orange (déjà liké) ou pilule blanche gauche au-dessus de 'Add a public comment'.
    """
    comment_y: int | None = None
    try:
        root = ET.fromstring(xml_str)
        comment_y = _find_add_comment_y(root)
    except ET.ParseError:
        root = None

    if root is not None:
        exact_nodes: list[tuple[ET.Element, tuple[int, int, int, int]]] = []
        fuzzy_nodes: list[tuple[ET.Element, tuple[int, int, int, int]]] = []
        for node in root.iter("node"):
            b = _parse_bounds(node.attrib.get("bounds", ""))
            if not b:
                continue
            x1, y1, x2, y2 = b
            nw, nh = x2 - x1, y2 - y1
            if nw < 40 or nh < 30 or nw > int(width * 0.45) or nh > int(height * 0.14):
                continue
            if y2 <= int(height * 0.30) or y1 >= int(height * 0.85):
                continue
            res_id = node.attrib.get("resource-id", "").strip().lower()
            desc = node.attrib.get("content-desc", "").strip().lower()
            text = node.attrib.get("text", "").strip().lower()
            combined = f"{text} {desc}"
            if any(bad in res_id or bad in combined for bad in ("comment", "share", "partag", "report", "dislike", "•", "·")):
                continue
            if preferred_id and (res_id == preferred_id.lower() or res_id.endswith(f":id/{preferred_id.lower()}")):
                exact_nodes.append((node, b))
            elif (
                ("like" in res_id or "heart" in res_id or desc in ("like", "unlike", "j'aime", "jaime"))
                and x1 < int(width * 0.50)
            ):
                fuzzy_nodes.append((node, b))

        chosen = exact_nodes or fuzzy_nodes
        if chosen:
            chosen.sort(key=lambda item: (item[1][0], item[1][1]))
            node, bounds = chosen[0]
            enabled = node.attrib.get("enabled", "true") == "true"
            clickable = node.attrib.get("clickable", "true") == "true"
            selected = node.attrib.get("selected", "false") == "true"
            checked = node.attrib.get("checked", "false") == "true"
            desc = node.attrib.get("content-desc", "").strip().lower()
            is_orange, orange_ratio, white_ratio = is_pill_orange(screen_img, bounds)
            return {
                "found": True,
                "ready": enabled and clickable,
                "already_liked": selected or checked or ("unlike" in desc) or is_orange,
                "bounds": bounds,
                "orange_ratio": orange_ratio,
                "white_ratio": white_ratio,
                "source": "xml",
            }

    # Secours visuel : scan ovale orange dans la zone d'actions à gauche
    scan_y_min = max(int(height * 0.38), (comment_y - int(height * 0.16)) if comment_y else int(height * 0.44))
    scan_y_max = min(int(height * 0.80), (comment_y - int(height * 0.01)) if comment_y else int(height * 0.74))
    orange_hit = _find_orange_pill_visual(screen_img, int(width * 0.12), int(width * 0.46), scan_y_min, scan_y_max)
    if orange_hit is not None:
        bounds, ratio = orange_hit
        return {
            "found": True,
            "ready": True,
            "already_liked": True,
            "bounds": bounds,
            "orange_ratio": ratio,
            "white_ratio": 0.0,
            "source": "visual_orange",
        }

    # Sinon : pilule blanche (non likée) positionnée par rapport à 'Add a public comment' ou gabarit mesuré
    if comment_y is not None:
        cy = comment_y - int(height * 0.082)
        half_h = int(height * 0.028)
        est_bounds = (int(width * 0.20), max(0, cy - half_h), int(width * 0.375), min(height, cy + half_h))
        source = "comment_anchor"
    else:
        est_bounds = (int(width * 0.20), int(height * 0.555), int(width * 0.375), int(height * 0.610))
        source = "default_coords"

    is_orange, orange_ratio, white_ratio = is_pill_orange(screen_img, est_bounds)
    return {
        "found": True,
        "ready": True,
        "already_liked": is_orange,
        "bounds": est_bounds,
        "orange_ratio": orange_ratio,
        "white_ratio": white_ratio,
        "source": source,
    }


def close_video_modal_mandatory(
    device: u2.Device,
    config: dict,
    step: dict,
    iteration_label: str,
) -> bool:
    """
    Ferme obligatoirement le modal de lecture vidéo via le bouton 'X' en haut à droite
    et vérifie que la liste Feed → Videos est bien revenue avant tout scroll.
    """
    width = int(config.get("screen_resolution", {}).get("width", 1080))
    height = int(config.get("screen_resolution", {}).get("height", 2400))
    fallback_x = int(step.get("close_x", int(width * 0.931)))
    fallback_y = int(step.get("close_y", int(height * 0.064)))

    for attempt in range(1, 5):
        dismiss_system_dialogs(device)
        xml_str = device.dump_hierarchy()
        if is_videos_list_visible(xml_str):
            if attempt > 1:
                log(f"[{iteration_label}] Modal vidéo fermé et liste Videos vérifiée.")
            return True

        if attempt == 1:
            x_bounds = find_modal_close_x_node(xml_str, width, height)
            if x_bounds is not None:
                log(f"[{iteration_label}] Fermeture modal via bouton 'X' XML {x_bounds}.")
                _tap_bounds_center(x_bounds)
            else:
                img = device.screenshot()
                visual_xy = find_modal_close_x_visual(img)
                if visual_xy is not None:
                    log(f"[{iteration_label}] Fermeture modal via croix 'X' détectée visuellement {visual_xy}.")
                    run_adb(["shell", "input", "tap", str(visual_xy[0]), str(visual_xy[1])])
                else:
                    log(f"[{iteration_label}] Fermeture modal via coordonnées 'X' ({fallback_x}, {fallback_y}).")
                    run_adb(["shell", "input", "tap", str(fallback_x), str(fallback_y)])
        elif attempt == 2:
            img = device.screenshot()
            visual_xy = find_modal_close_x_visual(img)
            tx, ty = visual_xy if visual_xy is not None else (fallback_x, int(height * 0.075))
            log(f"[{iteration_label}] Nouvelle tentative fermeture modal via 'X' ({tx}, {ty}).")
            run_adb(["shell", "input", "tap", str(tx), str(ty)])
        elif attempt == 3:
            alt_y = int(height * 0.088)
            log(f"[{iteration_label}] Tentative fermeture modal via 'X' ajusté ({fallback_x}, {alt_y}).")
            run_adb(["shell", "input", "tap", str(fallback_x), str(alt_y)])
        else:
            log(f"[{iteration_label}] Ultime tentative fermeture modal via bouton Retour Android.")
            run_adb(["shell", "input", "keyevent", "4"])

        time.sleep(1.3)

    final_xml = device.dump_hierarchy()
    closed = is_videos_list_visible(final_xml)
    if not closed:
        log(f"[{iteration_label}] ALERTE : modal toujours ouvert après 4 tentatives — scroll ANNULÉ.")
    return closed


def scroll_videos_list_one_card(width: int, height: int, device: u2.Device | None = None) -> None:
    """Scrolle la liste Feed → Videos d'environ 1 carte (pas mesuré ≈ 33.3% de la hauteur)."""
    cx = width // 2
    start_y = int(height * 0.72)
    end_y = int(height * 0.37)
    if device is not None and hasattr(device, "swipe"):
        device.swipe(cx, start_y, cx, end_y, duration=0.45)
    else:
        run_adb(["shell", "input", "swipe", str(cx), str(start_y), str(cx), str(end_y), "450"])


def perform_video_modal_audit(
    device: u2.Device,
    step: dict,
    config: dict,
    iteration_label: str,
) -> str:
    """
    Flux complet pour l'onglet Feed → Videos :
    1) S'assure d'être sur la liste Videos (ferme un éventuel modal résiduel via 'X').
    2) Ouvre la première vidéo visible de la liste.
    3) Lit la vidéo puis inspecte la pilule J'aime (cœur blanc vs ovale orange).
    4) Si non likée : clique puis vérifie l'ovale orange ; si déjà orange : ne clique pas.
    5) Enregistre la capture de preuve.
    6) Ferme obligatoirement le modal via le bouton 'X' en haut à droite et vérifie le retour sur la liste.
    7) Seulement après fermeture vérifiée : scrolle vers la vidéo suivante.
    """
    width = int(config.get("screen_resolution", {}).get("width", 1080))
    height = int(config.get("screen_resolution", {}).get("height", 2400))
    preferred_id = step.get("resource_id", "video-like") or "video-like"
    min_watch_sec = float(step.get("min_watch_sec", 3))
    max_wait_sec = float(step.get("max_wait_sec", 18))
    card_x = int(step.get("card_tap_x", width // 2))
    card_y = int(step.get("card_tap_y", int(height * 0.185)))
    scroll_wait_sec = float(step.get("scroll_wait_sec", 1.5))

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

    is_first_debug = iteration_label in ("video_001", "video_002")

    # 1) Garantir qu'on part bien de la liste Feed → Videos
    xml_before = device.dump_hierarchy()
    if not is_videos_list_visible(xml_before):
        if is_first_debug:
            _save_debug_snapshot(device, f"debug_{iteration_label}_not_list", xml_before)
        log(f"[{iteration_label}] Modal déjà ouvert en début d'itération — fermeture préalable via 'X'.")
        if not close_video_modal_mandatory(device, config, step, iteration_label):
            raise RuntimeError("Impossible de fermer le modal vidéo avant ouverture de la vidéo suivante.")
        xml_before = device.dump_hierarchy()

    # S'assurer visuellement que le sous-onglet actif est bien 'Videos' (et non 'Shorts')
    try:
        list_img = device.screenshot()
        if not is_videos_tab_active_visual(list_img):
            log(f"[{iteration_label}] Sous-onglet actif différent de 'Videos' — clic sur 'Videos' (540, 2145).")
            tap_text_with_fallback(
                device,
                {"target_text": "Videos", "x": int(width * 0.5), "y": int(height * 0.894)},
                width,
                height,
            )
            time.sleep(2.5)
            xml_before = device.dump_hierarchy()
    except Exception:
        pass

    if is_first_debug:
        _save_debug_snapshot(device, f"debug_{iteration_label}_list", xml_before)

    # 2) Ouvrir la vidéo en haut de la liste
    log(f"[{iteration_label}] Ouverture de la vidéo en haut de la liste ({card_x}, {card_y})...")
    run_adb(["shell", "input", "tap", str(card_x), str(card_y)])
    time.sleep(2.8)
    dismiss_system_dialogs(device)

    xml_modal = device.dump_hierarchy()
    if is_first_debug:
        _save_debug_snapshot(device, f"debug_{iteration_label}_after_tap", xml_modal)
    if not is_video_modal_open(xml_modal):
        alt_y = int(height * 0.25)
        log(f"[{iteration_label}] Modal non détecté — deuxième clic vignette ({card_x}, {alt_y})...")
        run_adb(["shell", "input", "tap", str(card_x), str(alt_y)])
        time.sleep(2.8)
        xml_modal = device.dump_hierarchy()
        if not is_video_modal_open(xml_modal):
            if is_first_debug:
                _save_debug_snapshot(device, f"debug_{iteration_label}_modal_missing", xml_modal)
            scroll_videos_list_one_card(width, height, device=device)
            time.sleep(scroll_wait_sec)
            return "modal_not_opened"

    # 3) Lecture minimale avant inspection du cœur
    if min_watch_sec > 0:
        log(f"[{iteration_label}] Lecture de la vidéo ({min_watch_sec:.0f}s)...")
        time.sleep(min_watch_sec)

    # 4) Inspecter la pilule J'aime (cœur blanc vs ovale orange)
    deadline = time.time() + max(2.0, max_wait_sec)
    result = "not_found"
    while time.time() < deadline:
        dismiss_system_dialogs(device)
        xml_modal = device.dump_hierarchy()
        screen_img = device.screenshot()
        state = find_video_modal_like_pill(xml_modal, screen_img, width, height, preferred_id=preferred_id)
        if state["found"] and state["ready"]:
            if state["already_liked"]:
                log(
                    f"[{iteration_label}] Déjà liké (ovale orange={state['orange_ratio']:.0%}, source={state['source']}) "
                    "— aucun clic sur J'aime."
                )
                result = "skipped_already_liked"
                break

            log(
                f"[{iteration_label}] Cœur non liké détecté (orange={state['orange_ratio']:.0%}, "
                f"source={state['source']}) — clic sur {state['bounds']}."
            )
            _tap_bounds_center(state["bounds"])
            time.sleep(1.5)
            confirm_img = device.screenshot()
            is_now_orange, now_orange_ratio, _ = is_pill_orange(confirm_img, state["bounds"])
            if not is_now_orange:
                xml_after = device.dump_hierarchy()
                recheck = find_video_modal_like_pill(xml_after, confirm_img, width, height, preferred_id=preferred_id)
                is_now_orange = bool(recheck["already_liked"])
                now_orange_ratio = max(now_orange_ratio, float(recheck.get("orange_ratio", 0.0)))
            if is_now_orange:
                log(f"[{iteration_label}] J'aime Videos confirmé (ovale orange={now_orange_ratio:.0%}).")
                result = "liked"
            else:
                log(f"[{iteration_label}] Clic J'aime envoyé (orange mesuré={now_orange_ratio:.0%}).")
                result = "liked_unconfirmed"
            break
        time.sleep(0.8)

    # 5) Capture de preuve dans le modal
    try:
        proof_path = ARTIFACTS_DIR / f"audit_{iteration_label}_{int(time.time())}.png"
        device.screenshot(str(proof_path))
        log(f"[{iteration_label}] Preuve enregistrée : {proof_path}")
    except Exception as exc:
        log(f"[{iteration_label}] Avertissement capture ignorée : {exc}")

    # 6) FERMETURE OBLIGATOIRE via bouton 'X' en haut à droite AVANT tout scroll
    if not close_video_modal_mandatory(device, config, step, iteration_label):
        raise RuntimeError(f"[{iteration_label}] Modal vidéo non fermé — scroll bloqué par sécurité.")

    # 7) Scroll vers la vidéo suivante uniquement après fermeture confirmée
    log(f"[{iteration_label}] Modal fermé — scroll vers la vidéo suivante dans la liste Videos.")
    scroll_videos_list_one_card(width, height, device=device)
    time.sleep(max(0.5, scroll_wait_sec))
    return result


def perform_login(device: u2.Device, step: dict, config: dict) -> None:
    """
    Exécute la connexion AFree :
    Profile -> Sign in -> Email -> Password -> Solve the sum -> Sign in -> EULA -> Feed.
    Les identifiants proviennent exclusivement des secrets GitHub (variables d'env).
    """
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    email_env = step.get("email_secret_name", "AFREE_EMAIL")
    password_env = step.get("password_secret_name", "AFREE_PASSWORD")
    profile_label = step.get("profile_tab_text", "Profile")
    signin_label = step.get("sign_in_button_text", "Sign in")
    captcha_hint = step.get("captcha_hint_text", "Solve the sum")

    email = os.environ.get(email_env, "").strip()
    password = os.environ.get(password_env, "")
    if not email or not password:
        raise RuntimeError(
            f"Secrets manquants : définissez '{email_env}' et '{password_env}' "
            "dans GitHub -> Settings -> Secrets and variables -> Actions."
        )

    width = config.get("screen_resolution", {}).get("width", 1080)
    height = config.get("screen_resolution", {}).get("height", 2400)

    dismiss_system_dialogs(device)
    log(f"Ouverture de l'onglet '{profile_label}'...")
    if not _click_label_button(device, profile_label, timeout=5.0):
        fallback_x = int(width * 0.9)
        fallback_y = int(height * 0.9446)
        log(f"Bouton '{profile_label}' non trouvé par sélecteur, clic de secours ({fallback_x}, {fallback_y}).")
        run_adb(["shell", "input", "tap", str(fallback_x), str(fallback_y)])

    time.sleep(2.5)
    dismiss_system_dialogs(device)
    device.screenshot(str(ARTIFACTS_DIR / "login_profile_screen.png"))

    log(f"Recherche du bouton '{signin_label}'...")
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
        log(
            f"Formulaire analysé : {fields['edit_text_count']} champ(s), "
            f"email={'ok' if fields['email_bounds'] else 'non'}, "
            f"pwd={'ok' if fields['password_bounds'] else 'non'}, "
            f"captcha={'ok' if fields['captcha_bounds'] else 'non'}."
        )

        if not fields["email_bounds"] or not fields["password_bounds"]:
            raise RuntimeError("Champs Email/Password introuvables sur l'écran de connexion.")

        _set_edittext_value(
            device,
            fields["email_bounds"],
            email,
            field_index=fields["email_index"],
            is_secret=True,
        )
        log("Champ Email rempli (valeur masquée).")

        _set_edittext_value(
            device,
            fields["password_bounds"],
            password,
            field_index=fields["password_index"],
            is_secret=True,
        )
        log("Champ Password rempli (valeur masquée).")

        captcha_expr = fields["captcha_expr"]
        captcha_answer = fields["captcha_answer"]
        captcha_bounds = fields["captcha_bounds"]
        captcha_index = fields["captcha_index"]
        if not captcha_answer or not captcha_bounds:
            time.sleep(0.8)
            _hide_keyboard_if_open()
            xml_retry = device.dump_hierarchy()
            fields_retry = extract_login_fields_and_captcha(xml_retry, captcha_hint=captcha_hint)
            captcha_expr = captcha_expr or fields_retry["captcha_expr"]
            captcha_answer = captcha_answer or fields_retry["captcha_answer"]
            captcha_bounds = captcha_bounds or fields_retry["captcha_bounds"]
            captcha_index = captcha_index if captcha_index is not None else fields_retry["captcha_index"]

        if not captcha_answer or not captcha_bounds:
            raise RuntimeError(
                "Captcha mathématique ('Solve the sum') introuvable ou illisible sur l'écran de connexion."
            )

        log(f"Captcha détecté : '{captcha_expr}' -> réponse calculée = {captcha_answer}")
        _set_edittext_value(
            device,
            captcha_bounds,
            captcha_answer,
            field_index=captcha_index,
            is_secret=False,
        )
        _hide_keyboard_if_open()
        time.sleep(0.4)

        captcha_seen = _read_edittext_text(device, captcha_bounds).strip()
        log(f"Vérification captcha : valeur lue = '{captcha_seen}' (attendu '{captcha_answer}').")
        if captcha_seen != captcha_answer:
            log("Re-tentative de saisie directe dans 'Solve the sum'...")
            _tap_bounds_center(captcha_bounds)
            time.sleep(0.35)
            run_adb(["shell", "input", "keyevent", "123"])
            for _ in range(6):
                run_adb(["shell", "input", "keyevent", "67"])
            run_adb(["shell", "input", "text", captcha_answer])
            time.sleep(0.3)
            _hide_keyboard_if_open()
            captcha_seen = _read_edittext_text(device, captcha_bounds).strip()
            log(f"Re-vérification captcha : valeur lue = '{captcha_seen}'.")

        pw_seen_len = len(_read_edittext_text(device, fields["password_bounds"]))
        log(f"Vérification longueur champ Password : {pw_seen_len} caractère(s) masqué(s).")

        time.sleep(0.4)
        log(f"Validation via '{signin_label}'...")
        if not _click_label_button(device, signin_label, prefer_bottom=True, timeout=6.0):
            raise RuntimeError(f"Bouton de soumission '{signin_label}' introuvable après remplissage.")

        time.sleep(4.5)
        dismiss_system_dialogs(device)
        device.screenshot(str(ARTIFACTS_DIR / "login_after_submit.png"))
        accept_terms_if_present(device, timeout=6.0)

    # Retourne sur l'onglet Accueil ('Feed') après connexion / EULA
    log("Retour vers l'onglet Accueil ('Feed')...")
    if not _click_label_button(device, "Feed", timeout=5.0):
        run_adb(["shell", "input", "tap", str(int(width * 0.1)), str(int(height * 0.9446))])
    time.sleep(2.5)
    dismiss_system_dialogs(device)
    device.screenshot(str(ARTIFACTS_DIR / "post_login_feed.png"))
    log("Connexion et retour sur Accueil terminés.")
    capture_profile_stars(device, config, stage="start")


def perform_swipe(direction: str, width: int, height: int, device: u2.Device | None = None) -> None:
    safe_x = int(width * 0.2)
    cy = height // 2
    if direction == "up":
        if device is not None and hasattr(device, "swipe"):
            device.swipe(safe_x, int(height * 0.78), safe_x, int(height * 0.20), duration=0.35)
            time.sleep(1.5)
        else:
            run_adb(["shell", "input", "swipe", str(safe_x), str(int(height * 0.78)), str(safe_x), str(int(height * 0.20)), "350"])
    elif direction == "down":
        if device is not None and hasattr(device, "swipe"):
            device.swipe(safe_x, int(height * 0.25), safe_x, int(height * 0.78), duration=0.35)
            time.sleep(1.5)
        else:
            run_adb(["shell", "input", "swipe", str(safe_x), str(int(height * 0.25)), str(safe_x), str(int(height * 0.78)), "350"])
    elif direction == "left":
        run_adb(["shell", "input", "swipe", str(int(width * 0.85)), str(cy), str(int(width * 0.15)), str(cy), "320"])
    else:
        run_adb(["shell", "input", "swipe", str(int(width * 0.15)), str(cy), str(int(width * 0.85)), str(cy), "320"])


def _tap_text_candidates(target_text: str) -> list[str]:
    clean = (target_text or "").strip()
    if not clean:
        return []
    candidates = [clean]
    if clean.lower() in ("retry", "refresh", "actualiser", "reload"):
        for alias in ("Retry", "Refresh", "Actualiser"):
            if alias.lower() != clean.lower():
                candidates.append(alias)
    return candidates


def tap_text_with_fallback(
    device: u2.Device,
    step: dict,
    width: int,
    height: int,
) -> bool:
    """Clique sur un bouton par texte/description (avec alias Retry/Refresh) ou secours X/Y."""
    text = str(step.get("target_text", "")).strip()
    for candidate in _tap_text_candidates(text):
        for selector in (
            device(text=candidate),
            device(description=candidate),
            device(textContains=candidate),
            device(descriptionContains=candidate),
        ):
            try:
                if selector.wait(timeout=1.5):
                    selector.click()
                    return True
            except Exception:
                continue

    if step.get("x") is not None and step.get("y") is not None:
        fx = max(0, min(width - 1, int(step["x"])))
        fy = max(0, min(height - 1, int(step["y"])))
        log(f"Sélecteur '{text}' absent — clic de secours aux coordonnées ({fx}, {fy}).")
        run_adb(["shell", "input", "tap", str(fx), str(fy)])
        return True

    raise RuntimeError(f"Bouton introuvable avec le texte ou description : '{text}'")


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

    elif step_type == "video_modal_audit":
        perform_video_modal_audit(device, step, config, iteration_label)

    elif step_type == "wait":
        duration = float(step.get("duration_sec", 3))
        time.sleep(duration)

    elif step_type == "tap_text":
        dismiss_system_dialogs(device)
        tap_text_with_fallback(device, step, width, height)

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
        perform_swipe(direction, width, height, device=device)

    elif step_type == "screenshot":
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        safe_tag = iteration_label.replace("/", "-").replace(" ", "_")
        target_path = ARTIFACTS_DIR / f"audit_{safe_tag}_{int(time.time())}.png"
        try:
            device.screenshot(str(target_path))
            log(f"Capture enregistrée : {target_path}")
        except Exception as exc:
            log(f"Avertissement capture ignorée ({iteration_label}): {exc}")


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
    (ARTIFACTS_DIR / "app_logcat.txt").write_text("\n".join(filtered), encoding="utf-8")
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


def write_restart_flag(remaining_loops: int, flag_path: Path = RESTART_FLAG_FILE) -> None:
    """Enregistre le nombre de Shorts restants pour déclencher la relance automatique."""
    flag_path.parent.mkdir(parents=True, exist_ok=True)
    flag_path.write_text(str(max(0, int(remaining_loops))), encoding="utf-8")


def run_loop_section(
    device: u2.Device,
    config: dict,
    steps: list[dict],
    loop_count: int,
    section_prefix: str,
    *,
    max_runtime_sec: float = 0.0,
    start_time: float | None = None,
) -> tuple[int, int, bool]:
    """Exécute la boucle d'audit et s'arrête proprement à `max_runtime_sec` si défini."""
    success_count = 0
    completed_idx = 0
    stopped_for_time = False
    origin = time.monotonic() if start_time is None else start_time

    for idx in range(1, loop_count + 1):
        if max_runtime_sec > 0 and (time.monotonic() - origin) >= max_runtime_sec:
            stopped_for_time = True
            log(
                f"Limite de durée atteinte ({max_runtime_sec:.0f}s) avant {section_prefix}_{idx:03d} "
                "— arrêt propre pour relance automatique."
            )
            break

        iteration_label = f"{section_prefix}_{idx:03d}"
        try:
            for step in steps:
                execute_step(device, step, config, iteration_label)
            success_count += 1
        except Exception as exc:
            log(f"Erreur à l'itération {iteration_label}: {exc}")
            ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
            try:
                device.screenshot(str(ARTIFACTS_DIR / f"error_{iteration_label}.png"))
            except Exception:
                pass
        completed_idx = idx

        if max_runtime_sec > 0 and idx < loop_count and (time.monotonic() - origin) >= max_runtime_sec:
            stopped_for_time = True
            log(
                f"Limite de durée atteinte ({max_runtime_sec:.0f}s) après {iteration_label} "
                "— arrêt propre pour relance automatique."
            )
            break

    return success_count, completed_idx, stopped_for_time


def main() -> int:
    start_time = time.monotonic()
    parser = argparse.ArgumentParser(description="Exécuteur d'audit APK automatisé")
    parser.add_argument("--config", default="automation/config.json", help="Chemin du fichier config.json")
    parser.add_argument("--mode", choices=["audit", "discover"], default="audit", help="Mode d'exécution")
    parser.add_argument("--loops", type=int, default=None, help="Surcharge du nombre d'itérations")
    parser.add_argument(
        "--section",
        choices=["short", "video"],
        default="short",
        help="Préfixe des journaux/captures (short ou video)",
    )
    parser.add_argument(
        "--max-runtime-sec",
        type=float,
        default=2460.0,
        help="Durée maximale d'exécution du bot avant arrêt propre et relance auto (0 = illimité)",
    )
    args = parser.parse_args()

    if RESTART_FLAG_FILE.exists():
        RESTART_FLAG_FILE.unlink()

    with open(args.config, "r", encoding="utf-8") as fh:
        config = json.load(fh)

    global _ACTIVE_TELEMETRY
    gh_token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") or ""
    gh_run_id = os.environ.get("GITHUB_RUN_ID", "")
    gh_run_num_raw = os.environ.get("GITHUB_RUN_NUMBER", "0")
    gh_repo = os.environ.get("GITHUB_REPOSITORY", "")
    workflow_kind = "videos" if args.section == "video" else "shorts"
    if gh_token and gh_run_id and gh_repo:
        try:
            gh_run_num = int(gh_run_num_raw)
        except ValueError:
            gh_run_num = 0
        _ACTIVE_TELEMETRY = LiveTelemetryPublisher(
            run_id=gh_run_id,
            run_number=gh_run_num,
            workflow=workflow_kind,
            repo_full=gh_repo,
            token=gh_token,
        )

    config = resolve_apk_identity(config)
    log(f"Connexion à l'émulateur via UIAutomator2 pour {config['package_name']}...")
    device = u2.connect()

    if args.mode == "discover":
        discover_ui(device, config)
        return 0

    loop_count = args.loops if args.loops is not None else int(config.get("audit_loop_count", 1000000))

    for step in config.get("setup_steps", []):
        execute_step(device, step, config, "init")

    loop_steps = config.get("loop_steps", [])
    total_ok, completed_idx, stopped_for_time = run_loop_section(
        device,
        config,
        loop_steps,
        loop_count,
        args.section,
        max_runtime_sec=max(0.0, float(args.max_runtime_sec)),
        start_time=start_time,
    )

    capture_profile_stars(device, config, stage="end")

    section_label = "Vidéos" if args.section == "video" else "Shorts"
    remaining = max(0, loop_count - completed_idx)
    if stopped_for_time and remaining > 0:
        write_restart_flag(remaining)
        log(
            f"Pause automatique après ~45 min : {total_ok}/{completed_idx} {section_label} traités, "
            f"{remaining} restants (flag créé : {RESTART_FLAG_FILE})."
        )
        if _ACTIVE_TELEMETRY is not None:
            _ACTIVE_TELEMETRY.status = "success"
            _ACTIVE_TELEMETRY.flush(force=True)
        return 0

    log(f"Session terminée : {total_ok}/{loop_count} {section_label} audités avec succès.")
    if _ACTIVE_TELEMETRY is not None:
        _ACTIVE_TELEMETRY.status = "success" if total_ok > 0 else "failure"
        _ACTIVE_TELEMETRY.flush(force=True)
    return 0 if total_ok > 0 else 1


if __name__ == "__main__":
    sys.exit(main())
