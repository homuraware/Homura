# Homura Browser (`0.9.0-beta.1` Prototype)

A lightweight, zero-AI, zero-telemetry, history-free-by-default **Windows Portable** browser forked from Gecko, built around a **"dark flames at night"** gothic aesthetic.

## Key Features
- **Zero AI, Zero Telemetry, Zero History Default**: AI/ML modules, Pocket, Normandy studies, Crash Reporter, background updaters, and disk history recording (`places.history.enabled = false`) are stripped/disabled; address bar suggestions stay local to bookmarks + open tabs + private search.
- **Anti-AI Shield**: Pre-paint CSS hiding + live DOM node collapsing for Google Gemini / AI Overviews (`&udm=14` classic web option included), YouTube Ask, Amazon Rufus, Reddit Answers, Bing Copilot, and WebNN (`navigator.ml`) blocking.
- **Thermal Tab Lifecycle (`Ember` → `Smolder` → `Ash`)**:
  - **Streaming Shield**: Hardware-accelerated video/audio/DRM/WebRTC tabs stay full-speed in `Ember`.
  - **Workspaces & 0M Sleep**: Isolated workspaces (`General`, `Work`, `Media`, `Research`) freeze background tab groups down to `0 MB` with volatile in-memory `Ctrl+Shift+T` undo.
  - **Per-Tab Flame RAM Gauge**: Live thermal flame icon in every tab with exclusive XUL hover breakdown, **Extinguish** sweep, and global RAM monitor.
- **Everyday Power Tools**: **Side-by-Side Split View** with floating `Swap / Unsplit / Close Pane` bar, **Time Travel** (Wayback Machine popdown with clean URL masking), **Theme Forge**, **Obsidian Web Auto Dark**, **Site Shield** (Mic/Cam permissions, 300% audio boost, 1-click site nuke), **Burner Tabs**, **Reader Mode**, **PNG Capture**, **Ctrl+K** palette, **Nightfall Hearth** local news/weather (consent-gated), and hidden **Ember Flight** offline arcade (`about:ember`).
- **On-Demand Updates Only**: Never polls or downloads updates in the background unless explicitly triggered in Settings.

## Compliance, Privacy & Licensing (`about:legal`)
- [`LICENSE`](./LICENSE) — **Mozilla Public License Version 2.0 (MPL-2.0)**
- [`NOTICE.md`](./NOTICE.md) — Upstream Gecko & external **uBlock Origin (GPLv3)** attributions (`ublock_seed.json` verified via SHA-256)
- [`PRIVACY.md`](./PRIVACY.md) — Global privacy policy (GDPR / CCPA / PIPEDA / LGPD) with full third-party endpoint disclosures & first-boot network consent gate
- [`TERMS.md`](./TERMS.md) — Multi-jurisdiction Terms of Use with AS-IS limits preserving statutory consumer rights worldwide
- [`SECURITY.md`](./SECURITY.md) — Vulnerability disclosure & manual-update security policy

*(Before publishing a public release beyond local prototype testing: compile full native Path-3 binaries so no vendor signatures/EXEs remain from Stage-1 preview builds, confirm Widevine CDM licensing or open-DRM policy, and replace the placeholder publisher contact details in `PRIVACY.md`, `TERMS.md`, and `SECURITY.md`.)*

## Local Verification & Interactive Preview
1. Run all unit, Gecko integrator, icon builder, HTTP server, and compliance audits:
   ```powershell
   node --test harness/tests/*.test.mjs
   ```
2. Launch the interactive **Homura Browser Simulator**:
   ```powershell
   node harness/server.js
   ```
   Open `http://127.0.0.1:4177/` in your browser.

## Building & Staging
- **Stage-1 Portable Gecko Prototype (Windows x64)**: Run `.\scripts\assemble_stage1_portable.ps1` (stages Gecko runtime, strips `crashreporter`/`updater`/`pingsender`, verifies uBlock Origin SHA-256, bundles legal docs, and configures branding/icons).
- **Full Path-3 C++/Rust Source Compile (Held Off Until Beta Cut)**: Push to GitHub and trigger `.github/workflows/build-win64-portable.yml`, or run `.\scripts\build_local.ps1` against `C:\gecko-dev`.
