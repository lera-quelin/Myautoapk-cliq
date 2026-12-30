#!/usr/bin/env python3
"""Tests unitaires pour captcha, champs de connexion, EULA et détection cœur orange."""

import sys
import types
import unittest
from pathlib import Path

# Mock uiautomator2 uniquement pour importer les fonctions pures hors émulateur
if "uiautomator2" not in sys.modules:
    fake_u2 = types.ModuleType("uiautomator2")
    fake_u2.Device = object
    sys.modules["uiautomator2"] = fake_u2

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audit_bot  # noqa: E402


class _FakeImage:
    def __init__(self, width: int, height: int, fill: tuple[int, int, int]) -> None:
        self.width = width
        self.height = height
        self._fill = fill
        self._rects: list[tuple[tuple[int, int, int, int], tuple[int, int, int]]] = []

    def paint_rect(self, box: tuple[int, int, int, int], color: tuple[int, int, int]) -> None:
        self._rects.append((box, color))

    def crop(self, box: tuple[int, int, int, int]) -> "_FakeCrop":
        x1, y1, x2, y2 = box
        pixels: list[tuple[int, int, int]] = []
        for y in range(y1, y2):
            for x in range(x1, x2):
                px = self._fill
                for (rx1, ry1, rx2, ry2), color in self._rects:
                    if rx1 <= x < rx2 and ry1 <= y < ry2:
                        px = color
                pixels.append(px)
        return _FakeCrop(pixels)


class _FakeCrop:
    def __init__(self, pixels: list[tuple[int, int, int]]) -> None:
        self._pixels = pixels

    def convert(self, _mode: str) -> "_FakeCrop":
        return self

    def getdata(self) -> list[tuple[int, int, int]]:
        return self._pixels


class TestMathCaptcha(unittest.TestCase):
    def test_addition(self) -> None:
        self.assertEqual(audit_bot.solve_math_captcha("9+4=?"), "13")
        self.assertEqual(audit_bot.solve_math_captcha("12 + 7 = ?"), "19")
        self.assertEqual(audit_bot.solve_math_captcha("Solve: 3+8"), "11")

    def test_subtraction_multiplication_division(self) -> None:
        self.assertEqual(audit_bot.solve_math_captcha("15 - 6 = ?"), "9")
        self.assertEqual(audit_bot.solve_math_captcha("4 × 5 = ?"), "20")
        self.assertEqual(audit_bot.solve_math_captcha("6 x 7 = ?"), "42")
        self.assertEqual(audit_bot.solve_math_captcha("12 ÷ 3 = ?"), "4")

    def test_invalid_or_division_by_zero(self) -> None:
        self.assertIsNone(audit_bot.solve_math_captcha("No math here"))
        self.assertIsNone(audit_bot.solve_math_captcha("8 / 0 = ?"))
        self.assertIsNone(audit_bot.solve_math_captcha("7 / 2 = ?"))
        self.assertIsNone(audit_bot.solve_math_captcha(""))


class TestLoginFieldExtraction(unittest.TestCase):
    def test_extracts_fields_by_metadata_and_solves_captcha(self) -> None:
        xml = """
        <hierarchy>
          <node class="android.widget.EditText" hint="Email address" bounds="[80,600][1000,720]" />
          <node class="android.widget.EditText" password="true" hint="Password" bounds="[80,780][1000,900]" />
          <node class="android.widget.TextView" text="9+4=?" bounds="[80,960][300,1040]" />
          <node class="android.widget.EditText" hint="Solve the sum" bounds="[320,940][1000,1060]" />
        </hierarchy>
        """
        result = audit_bot.extract_login_fields_and_captcha(xml)
        self.assertEqual(result["email_bounds"], (80, 600, 1000, 720))
        self.assertEqual(result["password_bounds"], (80, 780, 1000, 900))
        self.assertEqual(result["captcha_bounds"], (320, 940, 1000, 1060))
        self.assertEqual(result["captcha_expr"], "9+4=?")
        self.assertEqual(result["captcha_answer"], "13")

    def test_fallback_positional_extraction_when_hints_missing(self) -> None:
        xml = """
        <hierarchy>
          <node class="android.widget.EditText" text="" bounds="[80,500][1000,620]" />
          <node class="android.widget.EditText" text="" bounds="[80,700][1000,820]" />
          <node class="android.widget.TextView" content-desc="11 + 2 = ?" bounds="[80,900][350,980]" />
          <node class="android.widget.EditText" text="" bounds="[80,1000][1000,1120]" />
        </hierarchy>
        """
        result = audit_bot.extract_login_fields_and_captcha(xml)
        self.assertEqual(result["email_bounds"], (80, 500, 1000, 620))
        self.assertEqual(result["password_bounds"], (80, 700, 1000, 820))
        self.assertEqual(result["captcha_bounds"], (80, 1000, 1000, 1120))
        self.assertEqual(result["captcha_answer"], "13")


class TestLikeAndTermsDetection(unittest.TestCase):
    def test_detects_orange_liked_circle_vs_dark_unliked_circle(self) -> None:
        img = _FakeImage(1080, 2400, (20, 20, 20))
        bounds = (933, 1191, 1049, 1360)

        # Cas non liké : cercle sombre avec petit contour blanc
        img.paint_rect((943, 1198, 1039, 1294), (55, 55, 55))
        img.paint_rect((980, 1235, 1000, 1255), (245, 245, 245))
        is_orange_unliked, ratio_unliked, white_unliked = audit_bot.is_like_button_orange(img, bounds)
        self.assertFalse(is_orange_unliked)
        self.assertLess(ratio_unliked, 0.05)
        self.assertGreater(white_unliked, 0.02)

        # Cas déjà liké : cercle orange (#FF7A00) avec cœur blanc au centre
        img.paint_rect((943, 1198, 1039, 1294), (255, 122, 0))
        img.paint_rect((975, 1226, 1007, 1258), (255, 255, 255))
        is_orange_liked, ratio_liked, white_liked = audit_bot.is_like_button_orange(img, bounds)
        self.assertTrue(is_orange_liked)
        self.assertGreater(ratio_liked, 0.40)
        self.assertGreater(white_liked, 0.05)

    def test_find_like_nodes_respects_short_like_and_enabled_state(self) -> None:
        xml_disabled = """
        <hierarchy>
          <node resource-id="short-like" enabled="false" clickable="true" bounds="[933,1191][1049,1360]" />
        </hierarchy>
        """
        img = _FakeImage(1080, 2400, (40, 40, 40))
        state = audit_bot._inspect_like_state(None, "short-like", img, xml_disabled)
        self.assertTrue(state["found"])
        self.assertFalse(state["ready"])
        self.assertFalse(state["already_liked"])

        xml_ready = """
        <hierarchy>
          <node resource-id="short-like" enabled="true" clickable="true" bounds="[933,1191][1049,1360]" />
        </hierarchy>
        """
        state_ready = audit_bot._inspect_like_state(None, "short-like", img, xml_ready)
        self.assertTrue(state_ready["found"])
        self.assertTrue(state_ready["ready"])
        self.assertFalse(state_ready["already_liked"])

    def test_terms_continue_enabled_detection(self) -> None:
        xml_off = '<hierarchy><node text="Continue" enabled="false" bounds="[80,2100][1000,2220]" /></hierarchy>'
        xml_on = '<hierarchy><node text="Continue" enabled="true" bounds="[80,2100][1000,2220]" /></hierarchy>'
        self.assertFalse(audit_bot._is_continue_enabled(xml_off))
        self.assertTrue(audit_bot._is_continue_enabled(xml_on))


class TestVideoDetailScreenAndBounds(unittest.TestCase):
    def test_video_detail_screen_detection(self) -> None:
        # Écran détail avec bouton '✕' en haut à droite
        xml_detail = '<hierarchy><node text="✕" bounds="[980,50][1050,120]" /><node text="Add a public comment" bounds="[40,1500][600,1580]" /></hierarchy>'
        self.assertTrue(audit_bot.is_video_detail_screen(xml_detail, 1080, 2400))

        # Écran liste (aucun bouton ✕ ni champ commentaire)
        xml_list = '<hierarchy><node text="Shorts" /><node text="Videos" /><node text="Channels" /></hierarchy>'
        self.assertFalse(audit_bot.is_video_detail_screen(xml_list, 1080, 2400))

    def test_video_detail_like_bounds(self) -> None:
        xml = '<hierarchy><node class="android.view.ViewGroup" clickable="true" text="615" bounds="[210,1350][400,1460]" /></hierarchy>'
        bounds = audit_bot.get_video_detail_like_bounds(xml, 1080, 2400)
        self.assertEqual(bounds, (210, 1350, 400, 1460))


if __name__ == "__main__":
    unittest.main()
