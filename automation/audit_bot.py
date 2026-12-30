#!/usr/bin/env python3
"""
Bot d'automatisation APK généré pour lera-quelin/Myautoapk-cliq.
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

_BOUNDS_RE = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")
_MATH_RE = re.compile(r"(\d+)\s*([+\-×xX*÷/])\s*(\d+)\s*(?:=\s*\??)?")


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
    # Liké : fond du coeur orange. Non liké : fond blanc/gris, coeur contour gris.
    # Un crop qui manque la pilule (fond vidéo sombre/coloré) donne peu de blanc
    # ET peu d'orange : on le traite comme "indéterminé" = non liké (is_orange=False).
    is_orange = orange_ratio >= 0.30 and white_ratio < 0.55
    return is_orange, orange_ratio, white_ratio


def is_like_button_orange(image: Any, bounds: tuple[int, int, int, int]) -> tuple[bool, float, float]:
    """Extrait la zone circulaire supérieure du bouton J'aime puis délègue à is_orange_like_rgb."""
    x1, y1, x2, y2 = bounds
    w = max(1, x2 - x1)
    h = max(1, y2 - y1)
    # Le coeur occupe la moitié gauche de la pilule ; le compteur de likes
    # est à droite et diluerait le signal de couleur si on l'incluait.
    crop_x1 = max(0, min(image.width - 1, x1 + int(w * 0.10)))
    crop_x2 = max(crop_x1 + 1, min(image.width, x1 + int(w * 0.48)))
    crop_y1 = max(0, min(image.height - 1, y1 + int(h * 0.12)))
    crop_y2 = max(crop_y1 + 1, min(image.height, y1 + int(h * 0.85)))

    crop = image.crop((crop_x1, crop_y1, crop_x2, crop_y2)).convert("RGB")
    return is_orange_like_rgb(crop.getdata())


def is_video_detail_screen(xml_str: str, width: int = 1080, height: int = 2400) -> bool:
    """Détecte si l'écran actuel est la vue détaillée d'une vidéo (lecteur + bouton fermer ✕ + commentaires)."""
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
                # Bouton fermer ✕ en haut à droite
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
    """Identifie les coordonnées de la pilule 'J'aime' dans la vue détaillée d'une vidéo."""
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
            # Zone de la pilule Like dans la rangée d'actions (y ~ 50% à 66%, x ~ 12% à 48%)
            if int(width * 0.12) <= cx <= int(width * 0.48) and int(height * 0.50) <= cy <= int(height * 0.66):
                text = node.attrib.get("text", "").strip()
                desc = node.attrib.get("content-desc", "").strip()
                res_id = node.attrib.get("resource-id", "").strip()
                w_pill = x2 - x1
                h_pill = y2 - y1
                like_signal = bool(re.match(r"^\d+$", text)) or "like" in text.lower() or "like" in desc.lower() or "like" in res_id or "heart" in res_id
                plausible_size = (int(width * 0.15) <= w_pill <= int(width * 0.45)) and h_pill <= int(height * 0.12)
                if like_signal and plausible_size:
                    candidates.append((bounds, w_pill * h_pill))
        if candidates:
            candidates.sort(key=lambda c: c[1], reverse=True)
            return candidates[0][0]
    except Exception:
        pass

    # Coordonnées mesurées précisément d'après les captures de l'utilisateur (720x1520 -> WxH)
    return (int(width * 0.20), int(height * 0.56), int(width * 0.38), int(height * 0.61))


def close_video_detail_screen(device: u2.Device, width: int = 1080, height: int = 2400) -> None:
    """Ferme la vue détaillée de la vidéo (via ✕ ou keyevent 4) pour revenir à la liste."""
    close_x = int(width * 0.93)
    close_y = int(height * 0.043)
    run_adb(["shell", "input", "tap", str(close_x), str(close_y)])
    time.sleep(0.8)
    xml_check = device.dump_hierarchy()
    if is_video_detail_screen(xml_check, width, height):
        run_adb(["shell", "input", "keyevent", "4"])
        time.sleep(0.8)


def open_top_video_from_list(device: u2.Device, width: int = 1080, height: int = 2400) -> None:
    """Ouvre la vidéo en haut de la liste de l'onglet Videos."""
    tap_x = width // 2
    tap_y = int(height * 0.22)
    run_adb(["shell", "input", "tap", str(tap_x), str(tap_y)])
    time.sleep(2.5)


def find_like_nodes(xml_str: str, preferred_id: str = "short-like") -> list[tuple[ET.Element, tuple[int, int, int, int]]]:
    """Trouve les boutons Like visibles dans la hiérarchie Android (Shorts ou Videos)."""
    root = ET.fromstring(xml_str)
    exact_id_matches: list[tuple[ET.Element, tuple[int, int, int, int]]] = []
    fuzzy_matches: list[tuple[ET.Element, tuple[int, int, int, int]]] = []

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
    # Cœur gris (non liké) = pixels blancs dominants sans orange significatif
    is_gray = white_ratio >= 0.45 and orange_ratio < 0.30
    # 'selected'/'checked' sont peu fiables sur des nœuds génériques : un cœur
    # visiblement gris ne doit jamais être considéré comme déjà liké.
    already_liked = (selected or checked or ("unlike" in desc) or is_orange) and not is_gray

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
    Exécute l'audit pour une vidéo (Shorts ou Videos) :
    - Sur Videos : ouvre la vignette, attend la lecture, vérifie la pilule J'aime (déjà orange = ignorer, gris = liker),
      enregistre la capture puis referme la vidéo pour revenir sur la liste.
    - Sur Shorts : attend le bouton cœur actif, vérifie la couleur (déjà orange = ignorer, gris = liker).
    """
    preferred_id = step.get("resource_id", "short-like") or "short-like"
    min_watch_sec = float(step.get("min_watch_sec", 3))
    max_wait_sec = float(step.get("max_wait_sec", 20))
    allow_open_card = bool(step.get("allow_open_card", False))
    width = config.get("screen_resolution", {}).get("width", 1080)
    height = config.get("screen_resolution", {}).get("height", 2400)

    dismiss_system_dialogs(device)
    xml_early = device.dump_hierarchy()
    is_detail = is_video_detail_screen(xml_early, width, height)

    # Si on est sur l'onglet Videos (liste de cartes) sans vue détaillée ouverte, ouvrir la première vidéo
    if not is_detail and (allow_open_card or "video" in iteration_label.lower() or "video" in step.get("id", "")):
        log(f"[{iteration_label}] Sur la liste Videos — ouverture de la vidéo visible en haut...")
        open_top_video_from_list(device, width, height)
        dismiss_system_dialogs(device)
        xml_early = device.dump_hierarchy()
        is_detail = is_video_detail_screen(xml_early, width, height)

    # === CAS 1 : VUE DÉTAILLÉE VIDÉO (ONGLET VIDEOS) ===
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
                result = "liked"
            else:
                log(f"[{iteration_label}] Clic envoyé mais pilule toujours grise (orange={now_ratio:.0%}) — NON confirmé, vérifier les bounds/le ciblage.")
                result = "click_unconfirmed"

        # Capture de preuve pendant que la vidéo est encore ouverte
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        safe_tag = iteration_label.replace("/", "-").replace(" ", "_")
        target_path = ARTIFACTS_DIR / f"audit_{safe_tag}_{int(time.time())}.png"
        device.screenshot(str(target_path))
        log(f"[{iteration_label}] Preuve enregistrée : {target_path}")

        # Fermer la vue détaillée pour revenir sur la liste de vidéos
        log(f"[{iteration_label}] Fermeture de la vue détaillée (retour sur la liste Videos)...")
        close_video_detail_screen(device, width, height)
        time.sleep(1.2)
        return result

    # === CAS 2 : FORMAT SHORTS (PLEIN ÉCRAN DIRECT) ===
    if min_watch_sec > 0:
        log(f"[{iteration_label}] Lecture Shorts ({min_watch_sec:.0f}s)...")
        time.sleep(min_watch_sec)

    deadline = time.time() + max_wait_sec
    last_state: dict = {"found": False, "ready": False, "already_liked": False, "bounds": None}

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

            log(f"[{iteration_label}] Cœur actif non grisé — clic aux coordonnées {state['bounds']}.")
            _tap_bounds_center(state["bounds"])
            time.sleep(1.3)
            confirm_img = device.screenshot()
            is_now_orange, now_ratio, _ = is_like_button_orange(confirm_img, state["bounds"])
            if is_now_orange:
                log(f"[{iteration_label}] J'aime confirmé (orange={now_ratio:.0%}).")
                return "liked"
            log(f"[{iteration_label}] Clic envoyé mais cœur toujours gris (orange={now_ratio:.0%}) — NON confirmé.")
            return "click_unconfirmed"

        time.sleep(0.8)

    if not last_state["found"]:
        log(f"[{iteration_label}] Bouton J'aime non détecté dans le délai ({max_wait_sec:.0f}s).")
        return "not_found"
    log(f"[{iteration_label}] Bouton J'aime resté grisé/désactivé.")
    return "disabled_timeout"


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


def run_loop_section(
    device: u2.Device,
    config: dict,
    steps: list[dict],
    loop_count: int,
    section_prefix: str,
) -> int:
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
    total_ok = run_loop_section(device, config, loop_steps, loop_count, "video")

    log(f"Session terminée : {total_ok}/{loop_count} vidéos (onglet Videos) auditées avec succès.")
    return 0 if total_ok > 0 else 1


if __name__ == "__main__":
    sys.exit(main())
