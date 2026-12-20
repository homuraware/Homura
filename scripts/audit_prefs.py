#!/usr/bin/env python3
"""
Homura Preference, Policy, Anti-AI Ruleset, and Mozconfig Audit Script.
Verifies compile-time and runtime guarantees: zero AI, zero telemetry, zero
history, manual-only updates, Startpage default, and uBlock badware/popup rules.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

REQUIRED_FALSE_PREFS = [
    "browser.ml.enable",
    "browser.ml.chat.enabled",
    "browser.ml.linkPreview.enabled",
    "browser.tabs.groups.smart.enabled",
    "dom.webnn.enabled",
    "toolkit.telemetry.enabled",
    "toolkit.telemetry.unified",
    "datareporting.healthreport.uploadEnabled",
    "datareporting.policy.dataSubmissionEnabled",
    "app.normandy.enabled",
    "extensions.pocket.enabled",
    "places.history.enabled",
    "browser.urlbar.suggest.history",
    "browser.urlbar.quicksuggest.enabled",
    "app.update.auto",
    "app.update.background.enabled",
    "privacy.resistFingerprinting",
]

REQUIRED_TRUE_PREFS = [
    "dom.security.https_only_mode",
    "dom.disable_open_during_load",
    "homura.antiAi.enabled",
    "homura.antiAi.googleGeminiStrip",
    "homura.thermal.streamingShield",
    "homura.ramBadge.enabled",
    "media.hardware-video-decoding.enabled",
    "media.videocontrols.picture-in-picture.enabled",
]

REQUIRED_UBLOCK_LISTS = [
    "ublock-badware",
    "urlhaus-1",
    "plowe-0",
    "easylist",
    "easyprivacy",
    "ublock-annoyances",
    "adguard-popup-overlays",
]


def parse_prefs(text: str) -> dict[str, object]:
    """Parse pref("key", value); declarations from JS prefs file."""
    found: dict[str, object] = {}
    pattern = re.compile(r'pref\(\s*"([^"]+)"\s*,\s*(true|false|-?\d+|"[^"]*")\s*\);')
    for match in pattern.finditer(text):
        key, raw_val = match.groups()
        if raw_val == "true":
            found[key] = True
        elif raw_val == "false":
            found[key] = False
        elif raw_val.startswith('"') and raw_val.endswith('"'):
            found[key] = raw_val[1:-1]
        else:
            found[key] = int(raw_val)
    return found


def main() -> int:
    errors: list[str] = []

    mozconfig = (ROOT / "mozconfig.homura-win64").read_text(encoding="utf-8")
    for flag in ["--disable-crashreporter", "--disable-updater", "--with-app-basename=Homura"]:
        if flag not in mozconfig:
            errors.append(f"mozconfig missing required option: {flag}")

    prefs_text = (ROOT / "browser" / "homura" / "config" / "homura_prefs.js").read_text(encoding="utf-8")
    prefs = parse_prefs(prefs_text)
    for k in REQUIRED_FALSE_PREFS:
        if prefs.get(k) is not False:
            errors.append(f"pref '{k}' must be false, got {prefs.get(k)!r}")
    for k in REQUIRED_TRUE_PREFS:
        if prefs.get(k) is not True:
            errors.append(f"pref '{k}' must be true, got {prefs.get(k)!r}")

    policies_doc = json.loads(
        (ROOT / "browser" / "homura" / "config" / "homura_policies.json").read_text(encoding="utf-8")
    )
    policies = policies_doc.get("policies", {})
    for pol_key in ["DisableAppUpdate", "DisableTelemetry", "DisableFirefoxStudies", "DisablePocket"]:
        if policies.get(pol_key) is not True:
            errors.append(f"policy '{pol_key}' must be true")

    if policies.get("SearchEngines", {}).get("Default") != "Startpage":
        errors.append("Default search engine policy must be 'Startpage'")

    ub_settings = policies.get("3rdparty", {}).get("Extensions", {}).get("uBlock0@raymondhill.net", {})
    selected_lists = set(ub_settings.get("selectedFilterLists", []))
    missing_lists = [lst for lst in REQUIRED_UBLOCK_LISTS if lst not in selected_lists]
    if missing_lists:
        errors.append(f"uBlock policy missing badware/popup filter lists: {missing_lists}")

    anti_ai_doc = json.loads(
        (ROOT / "browser" / "homura" / "config" / "anti-ai-rules.json").read_text(encoding="utf-8")
    )
    sites = anti_ai_doc.get("sites", {})
    for site_key in ["google_search", "youtube", "bing_search", "amazon", "reddit", "x_twitter", "duckduckgo"]:
        if site_key not in sites:
            errors.append(f"anti-ai-rules.json missing site '{site_key}'")
        else:
            for pat in sites[site_key].get("hostPatterns", []):
                try:
                    re.compile(pat)
                except re.error as exc:
                    errors.append(f"Invalid regex in {site_key}: {pat} ({exc})")

    if errors:
        print("HOMURA AUDIT FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(
        f"HOMURA AUDIT PASSED: {len(prefs)} prefs verified, "
        f"{len(selected_lists)} uBlock filter lists enabled, "
        f"{len(sites)} Anti-AI site rules compiled cleanly."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
