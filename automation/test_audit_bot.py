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


class _FakeSelector:
    def __init__(self, should_match: bool) -> None:
        self._should_match = should_match
        self.clicked = False

    def wait(self, timeout: float = 0) -> bool:
        return self._should_match

    def click(self) -> None:
        self.clicked = True


class _FakeDevice:
    def __init__(self, match_desc: str | None = None) -> None:
        self.match_desc = match_desc
        self.selectors: list[_FakeSelector] = []

    def __call__(self, **kwargs):
        matched = False
        if self.match_desc is not None:
            matched = kwargs.get("description") == self.match_desc or kwargs.get("text") == self.match_desc
        sel = _FakeSelector(matched)
        self.selectors.append(sel)
        return sel


class TestRefreshAndAutoRestart(unittest.TestCase):
    def test_tap_text_candidates_adds_refresh_aliases(self) -> None:
        self.assertEqual(
            audit_bot._tap_text_candidates("Retry"),
            ["Retry", "Refresh", "Actualiser"],
        )
        self.assertEqual(audit_bot._tap_text_candidates("Shorts"), ["Shorts"])

    def test_tap_text_clicks_selector_when_present(self) -> None:
        fake_dev = _FakeDevice(match_desc="Retry")
        ok = audit_bot.tap_text_with_fallback(
            fake_dev,
            {"target_text": "Retry", "x": 985, "y": 198},
            1080,
            2400,
        )
        self.assertTrue(ok)
        self.assertTrue(any(s.clicked for s in fake_dev.selectors))

    def test_tap_text_falls_back_to_coords_when_selector_missing(self) -> None:
        tapped: list[list[str]] = []
        original_run_adb = audit_bot.run_adb
        audit_bot.run_adb = lambda args: (tapped.append(args) or "")
        try:
            fake_dev = _FakeDevice(match_desc=None)
            ok = audit_bot.tap_text_with_fallback(
                fake_dev,
                {"target_text": "Retry", "x": 985, "y": 198},
                1080,
                2400,
            )
        finally:
            audit_bot.run_adb = original_run_adb
        self.assertTrue(ok)
        self.assertEqual(tapped, [["shell", "input", "tap", "985", "198"]])

    def test_run_loop_section_stops_for_max_runtime_and_writes_flag(self) -> None:
        import tempfile

        executed: list[str] = []
        original_execute = audit_bot.execute_step
        original_monotonic = audit_bot.time.monotonic
        clock = {"t": 100.0}

        def fake_execute(_dev, step, _cfg, label) -> None:
            executed.append(f"{label}:{step['type']}")
            clock["t"] += 10.0

        audit_bot.execute_step = fake_execute
        audit_bot.time.monotonic = lambda: clock["t"]
        try:
            ok, completed, stopped = audit_bot.run_loop_section(
                None,
                {"package_name": "com.arround.afree", "main_activity": ".MainActivity"},
                [{"type": "wait"}],
                1000000,
                "short",
                max_runtime_sec=25.0,
                start_time=100.0,
            )
        finally:
            audit_bot.execute_step = original_execute
            audit_bot.time.monotonic = original_monotonic

        self.assertEqual(ok, 3)
        self.assertEqual(completed, 3)
        self.assertTrue(stopped)
        self.assertEqual(len(executed), 3)

        with tempfile.TemporaryDirectory() as tmpdir:
            flag_path = Path(tmpdir) / "needs_restart.flag"
            audit_bot.write_restart_flag(1000000 - completed, flag_path=flag_path)
            self.assertEqual(flag_path.read_text(encoding="utf-8"), "999997")


class _PixelFakeImage(_FakeImage):
    def convert(self, _mode: str) -> "_PixelFakeImage":
        return self

    def getpixel(self, xy: tuple[int, int]) -> tuple[int, int, int]:
        x, y = xy
        px = self._fill
        for (rx1, ry1, rx2, ry2), color in self._rects:
            if rx1 <= x < rx2 and ry1 <= y < ry2:
                px = color
        return px


class TestVideosModalAudit(unittest.TestCase):
    def test_videos_list_vs_modal_open_detection(self) -> None:
        list_xml = """
        <hierarchy>
          <node text="AtomicSamurai • 611 likes • 0 comments" bounds="[140,860][900,910]" />
          <node content-desc="Shorts" bounds="[0,2106][360,2185]" />
          <node content-desc="Videos" bounds="[360,2106][720,2185]" />
          <node content-desc="Channels" bounds="[720,2106][1080,2185]" />
        </hierarchy>
        """
        modal_xml = """
        <hierarchy>
          <node text="Vidéo sans titre" bounds="[40,920][600,980]" />
          <node text="615 likes • 0 comments" bounds="[40,1180][500,1230]" />
          <node text="Add a public comment" bounds="[120,1580][650,1640]" />
        </hierarchy>
        """
        self.assertTrue(audit_bot.is_videos_list_visible(list_xml))
        self.assertFalse(audit_bot.is_video_modal_open(list_xml))
        self.assertFalse(audit_bot.is_videos_list_visible(modal_xml))
        self.assertTrue(audit_bot.is_video_modal_open(modal_xml))

        # Vérifie l'indicateur visuel de l'onglet actif (trait orange sous Shorts vs Videos)
        shorts_img = _PixelFakeImage(1080, 2400, (255, 255, 255))
        shorts_img.paint_rect((0, 2106, 360, 2112), (255, 122, 0))
        self.assertFalse(audit_bot.is_videos_tab_active_visual(shorts_img))

        videos_img = _PixelFakeImage(1080, 2400, (255, 255, 255))
        videos_img.paint_rect((360, 2106, 720, 2112), (255, 122, 0))
        self.assertTrue(audit_bot.is_videos_tab_active_visual(videos_img))

    def test_detects_close_x_node_and_visual_cross(self) -> None:
        xml = """
        <hierarchy>
          <node content-desc="Close" clickable="true" bounds="[960,115][1050,200]" />
          <node text="Add a public comment" bounds="[120,1580][650,1640]" />
        </hierarchy>
        """
        self.assertEqual(
            audit_bot.find_modal_close_x_node(xml, 1080, 2400),
            (960, 115, 1050, 200),
        )

        # Visual white top header with dark X icon at (1005, 153)
        img = _PixelFakeImage(1080, 2400, (255, 255, 255))
        img.paint_rect((0, 225, 1080, 850), (15, 15, 15))  # video player below header
        img.paint_rect((990, 138, 1020, 168), (30, 30, 30))  # X glyph
        pos = audit_bot.find_modal_close_x_visual(img)
        self.assertIsNotNone(pos)
        assert pos is not None
        self.assertAlmostEqual(pos[0], 1005, delta=5)
        self.assertAlmostEqual(pos[1], 153, delta=5)

    def test_video_modal_like_pill_distinguishes_white_unliked_vs_orange_liked(self) -> None:
        modal_xml = """
        <hierarchy>
          <node text="615 likes • 0 comments" bounds="[40,1180][500,1230]" />
          <node text="Add a public comment" bounds="[120,1595][650,1655]" />
        </hierarchy>
        """
        # Capture 2 : pilule blanche (non likée)
        unliked_img = _PixelFakeImage(1080, 2400, (245, 246, 250))
        unliked_img.paint_rect((220, 1346, 402, 1454), (242, 243, 247))
        state_unliked = audit_bot.find_video_modal_like_pill(modal_xml, unliked_img, 1080, 2400)
        self.assertTrue(state_unliked["found"])
        self.assertFalse(state_unliked["already_liked"])
        self.assertLess(state_unliked["orange_ratio"], 0.05)

        # Capture 3 : ovale orange (déjà likée)
        liked_img = _PixelFakeImage(1080, 2400, (245, 246, 250))
        liked_img.paint_rect((220, 1346, 402, 1454), (255, 122, 0))
        liked_img.paint_rect((275, 1380, 315, 1420), (255, 255, 255))
        state_liked = audit_bot.find_video_modal_like_pill(modal_xml, liked_img, 1080, 2400)
        self.assertTrue(state_liked["found"])
        self.assertTrue(state_liked["already_liked"])
        self.assertGreater(state_liked["orange_ratio"], 0.40)

    def test_video_modal_audit_blocks_scroll_if_modal_stays_open(self) -> None:
        class _StubDevice:
            def __call__(self, **_kwargs):
                return type("_NoBtn", (), {"exists": lambda _s, timeout=0: False})()

            def dump_hierarchy(self) -> str:
                return '<hierarchy><node text="Add a public comment" bounds="[120,1580][650,1640]" /></hierarchy>'

            def screenshot(self, path=None):
                return _PixelFakeImage(1080, 2400, (255, 255, 255))

        swiped = []
        orig_run_adb = audit_bot.run_adb
        orig_scroll = audit_bot.scroll_videos_list_one_card
        orig_sleep = audit_bot.time.sleep
        audit_bot.run_adb = lambda _args: ""
        audit_bot.scroll_videos_list_one_card = lambda *a, **kw: swiped.append(True)
        audit_bot.time.sleep = lambda _s: None
        try:
            closed = audit_bot.close_video_modal_mandatory(_StubDevice(), {}, {}, "video_001")
            self.assertFalse(closed)
            with self.assertRaises(RuntimeError):
                audit_bot.perform_video_modal_audit(
                    _StubDevice(),
                    {"min_watch_sec": 0, "max_wait_sec": 1},
                    {},
                    "video_001",
                )
            self.assertEqual(swiped, [])
        finally:
            audit_bot.run_adb = orig_run_adb
            audit_bot.scroll_videos_list_one_card = orig_scroll
            audit_bot.time.sleep = orig_sleep


class TestProfileStarsAndTelemetry(unittest.TestCase):
    def test_extracts_inline_and_nearby_stars_from_profile_xml(self) -> None:
        inline_xml = '<hierarchy><node text="124.5 Stars" bounds="[100,400][400,460]" /></hierarchy>'
        info = audit_bot.extract_profile_stars_from_xml(inline_xml)
        self.assertIsNotNone(info)
        assert info is not None
        self.assertAlmostEqual(info["value"], 124.5)

        nearby_xml = """
        <hierarchy>
          <node text="350,2" bounds="[120,420][280,470]" />
          <node text="Stars" bounds="[120,475][280,520]" />
        </hierarchy>
        """
        info2 = audit_bot.extract_profile_stars_from_xml(nearby_xml)
        self.assertIsNotNone(info2)
        assert info2 is not None
        self.assertAlmostEqual(info2["value"], 350.2)

        guest_xml = """
        <hierarchy>
          <node text="0" bounds="[100,400][200,450]" />
          <node text="Followers" bounds="[100,455][240,500]" />
          <node text="Restart" bounds="[300,500][450,550]" />
        </hierarchy>
        """
        self.assertIsNone(audit_bot.extract_profile_stars_from_xml(guest_xml))

    def test_live_telemetry_publisher_tracks_counts_and_logs(self) -> None:
        pub = audit_bot.LiveTelemetryPublisher(
            run_id="99999",
            run_number=42,
            workflow="videos",
            repo_full="",
            token="",
            max_log_lines=4,
        )
        pub.record_log("[12:00:01] [video_001] J'aime Videos confirmé (ovale orange=60%).")
        pub.record_log("[12:00:10] [video_002] Déjà liké (ovale orange=70%, source=visual_orange)")
        pub.record_log("[12:00:20] [video_003] Clic J'aime envoyé (orange mesuré=0%).")
        pub.record_log("[12:00:30] [video_004] J'aime confirmé (cœur orange=74%).")
        pub.record_log("[12:00:40] [video_005] ALERTE : test")
        pub.set_profile_stars("start", {"value": 100.0, "raw_text": "100.0 Stars", "source": "inline_label"})
        pub.set_profile_stars("end", {"value": 100.2, "raw_text": "100.2 Stars", "source": "inline_label"})
        payload = pub.build_payload()
        self.assertEqual(payload["liked_confirmed"], 2)
        self.assertEqual(payload["already_liked"], 1)
        self.assertEqual(payload["liked_unconfirmed"], 1)
        self.assertEqual(payload["errors"], 1)
        self.assertEqual(payload["processed"], 5)
        self.assertAlmostEqual(payload["avg_orange_pct"], 67.0)
        self.assertAlmostEqual(payload["profile_stars"]["delta"], 0.2)
        self.assertEqual(len(payload["recent_logs"]), 4)


if __name__ == "__main__":
    unittest.main()
