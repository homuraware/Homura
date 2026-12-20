#!/usr/bin/env python3
"""
Homura Fork Overlay & Patch Applicator

Applies Homura's compile-time C++/Rust patches, branding files, chrome UI
overlay, security policies, and pre-bundled uBlock Origin staging onto a clean
mozilla-esr / gecko-dev checkout.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def sha256_file(path: Path) -> str:
    """Compute SHA-256 hex digest of a file."""
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def copy_tree(src: Path, dst: Path) -> int:
    """Recursively copy overlay directory files into destination, returning file count."""
    copied = 0
    for item in src.rglob("*"):
        if item.is_file():
            rel = item.relative_to(src)
            target = dst / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(item, target)
            copied += 1
    return copied


def stage_ublock_xpi(ublock_dir: Path, seed_file: Path, dry_run: bool = False) -> None:
    """Verify or download pinned uBlock Origin .xpi with strict SHA-256 enforcement."""
    seed = json.loads(seed_file.read_text(encoding="utf-8"))
    expected = seed.get("sha256", "").strip().lower()
    if len(expected) != 64 or any(c not in "0123456789abcdef" for c in expected):
        raise RuntimeError(
            f"ublock_seed.json missing pinned 64-char SHA-256 digest (got: {expected!r})"
        )

    target_xpi = ublock_dir / f"{seed['extension_id']}.xpi"
    if target_xpi.exists():
        digest = sha256_file(target_xpi).lower()
        if digest != expected:
            target_xpi.unlink(missing_ok=True)
            raise RuntimeError(
                f"Existing staged uBlock Origin SHA-256 mismatch! expected={expected}, got={digest}"
            )
        print(f"[ublock] Verified staged XPI ({target_xpi.name}, sha256={digest[:16]}...)")
        return

    if dry_run:
        print(f"[ublock] Dry-run: would fetch {seed['download_url']} (sha256={expected[:16]}...) -> {target_xpi}")
        return

    ublock_dir.mkdir(parents=True, exist_ok=True)
    print(f"[ublock] Downloading official uBlock Origin from {seed['download_url']}...")
    req = urllib.request.Request(
        seed["download_url"],
        headers={"User-Agent": "Homura-Builder/1.0"},
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        data = resp.read()
    target_xpi.write_bytes(data)
    digest = sha256_file(target_xpi).lower()
    if digest != expected:
        target_xpi.unlink(missing_ok=True)
        raise RuntimeError(
            f"uBlock Origin SHA-256 mismatch! expected={expected}, got={digest}"
        )
    print(f"[ublock] Staged verified uBlock Origin ({len(data)} bytes, sha256={digest})")


def apply_git_patches(gecko_dir: Path, patch_dir: Path, dry_run: bool) -> None:
    """Invoke Homura's semantic Gecko integrator (supporting --check dry-run mode)."""
    integrator = ROOT / "scripts" / "integrate_gecko.mjs"
    if shutil.which("node") and integrator.exists():
        cmd = ["node", str(integrator), "--gecko-dir", str(gecko_dir)]
        if dry_run:
            cmd.append("--check")
        print(f"[integrate] {'Checking' if dry_run else 'Running'} semantic Gecko source integrator (integrate_gecko.mjs)...")
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"integrate_gecko.mjs failed:\n{res.stderr or res.stdout}")
        print(res.stdout)
        return

    patches = sorted(patch_dir.glob("*.patch"))
    for patch in patches:
        cmd = ["git", "-C", str(gecko_dir), "apply", "--check" if dry_run else "--3way", str(patch)]
        print(f"[patch] {'Checking' if dry_run else 'Applying'} {patch.name}...")
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"Patch {patch.name} failed:\n{res.stderr or res.stdout}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Apply Homura overlay & patches to Gecko source.")
    parser.add_argument("--gecko-dir", type=Path, required=True, help="Path to gecko-dev / mozilla-esr checkout")
    parser.add_argument("--dry-run", action="store_true", help="Verify patches without modifying gecko-dir")
    parser.add_argument("--fetch-ublock", action="store_true", help="Download official uBlock Origin XPI into staging")
    args = parser.parse_args()

    if not args.gecko_dir.exists():
        print(f"Error: gecko directory does not exist: {args.gecko_dir}", file=sys.stderr)
        return 2

    apply_git_patches(args.gecko_dir, ROOT / "patches" / "cpp", args.dry_run)

    if args.dry_run:
        print("[overlay] Dry-run complete; skipping file copy.")
        return 0

    shutil.copy2(ROOT / "mozconfig.homura-win64", args.gecko_dir / "mozconfig")
    n_brand = copy_tree(ROOT / "branding" / "homura", args.gecko_dir / "browser" / "branding" / "homura")
    n_homura = copy_tree(ROOT / "browser" / "homura", args.gecko_dir / "browser" / "components" / "homura")

    dist_dir = args.gecko_dir / "browser" / "app" / "distribution"
    dist_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ROOT / "browser" / "homura" / "config" / "homura_policies.json", dist_dir / "policies.json")

    if args.fetch_ublock:
        stage_ublock_xpi(
            dist_dir / "extensions",
            ROOT / "browser" / "homura" / "config" / "ublock_seed.json",
            dry_run=False,
        )

    print(f"[overlay] Installed mozconfig, {n_brand} branding files, and {n_homura} Homura component files.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
