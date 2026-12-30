#!/usr/bin/env python3
"""Tests unitaires pour le parseur captcha et l'extraction des champs de connexion."""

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


if __name__ == "__main__":
    unittest.main()
