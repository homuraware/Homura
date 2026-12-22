<div align="center">
  <img src="./docs/screenshots/homura-badge.png" alt="Homura Browser Logo" width="112" height="112"/>

  <h1>Homura Browser</h1>

  <p>
    <strong>Warm, fiery &amp; gothic-dark. Zero AI. Zero telemetry. History-free by default.</strong><br/>
    A lightweight Windows Portable C++/Rust Gecko fork engineered by <strong>HomuraWare</strong> for ultra-low RAM overhead, distraction-free web browsing, and uninterrupted video streaming.
  </p>

  <p>
    <a href="https://github.com/homuraware/Homura/actions/workflows/build-win64-portable.yml">
      <img src="https://github.com/homuraware/Homura/actions/workflows/build-win64-portable.yml/badge.svg" alt="Build Homura Portable (Windows x64)"/>
    </a>
    <img src="https://img.shields.io/badge/Engine-Gecko%20esr140%20(Path%203)-EA582A?style=flat-square&logoColor=white" alt="Engine: Gecko esr140"/>
    <img src="https://img.shields.io/badge/Platform-Windows%20x64%20Portable-C23B4E?style=flat-square" alt="Platform: Windows x64 Portable"/>
    <img src="https://img.shields.io/badge/License-MPL--2.0-8B5CF6?style=flat-square" alt="License: MPL-2.0"/>
    <img src="https://img.shields.io/badge/Telemetry%20%26%20History-Zero%20by%20Default-10B981?style=flat-square" alt="Zero Telemetry & History"/>
  </p>

  <p>
    <a href="https://github.com/homuraware/Homura/releases/latest/download/Homura-Setup-win64.exe">
      <img src="https://img.shields.io/badge/Download%20Beta-Homura%20Installer%20(.exe)-EA582A?style=for-the-badge&logo=windows&logoColor=white" alt="Download Homura Setup Installer"/>
    </a>
    <a href="https://github.com/homuraware/Homura/releases/latest/download/Homura-Portable-win64.zip">
      <img src="https://img.shields.io/badge/Download%20Portable-Windows%20x64%20(.zip)-C23B4E?style=for-the-badge" alt="Download Homura Portable Zip"/>
    </a>
  </p>

  <p>
    <a href="#signature-features">Features</a> &bull;
    <a href="#custom-windows-installer--portable-edition">Installer</a> &bull;
    <a href="#themes--visual-overhaul">Theme Forge &amp; Scenes</a> &bull;
    <a href="#path-3-architecture--c-gecko-fork">Path-3 Architecture</a> &bull;
    <a href="#built-in-about-pages">Internal Pages</a> &bull;
    <a href="#building--testing">Build &amp; Test</a> &bull;
    <a href="#privacy-security--legal">Privacy &amp; Legal</a>
  </p>
</div>

<br/>

<div align="center">
  <img src="./docs/screenshots/hero-nightfall-hearth.png" alt="Homura Browser — Dark Flames at Night Start Page (Nightfall Hearth)" width="100%"/>
  <br/>
  <sub><em><b>Nightfall Hearth</b> (`about:home` / `about:newtab`) — Dark Flames at Night backdrop, floating-pill tabs, Seamless Scene chrome bar, consent-gated local weather &amp; news, and bottom Thermal RAM / Burner bar.</em></sub>
</div>

---

## Why Homura Exists

Modern desktop browsers routinely ship bundled generative AI sidebars, sponsored home feeds, silent background telemetry uploaders, persistent update services, and bloated tab processes that consume gigabytes while idle. **Homura** strips those subsystems out at compile time and replaces the interface with a fast, cohesive dark-flame workstation built specifically for **Windows Portable** drives.

| Design Pillar | Homura Default | Upstream Stock Browser |
| :--- | :--- | :--- |
| **Generative AI & ML** | Compile-time `genai`, Pocket & shopping stripped + WebNN (`navigator.ml`) disabled | Bundled AI chatbots, sidebars & prompts |
| **Telemetry & Crash Uploads** | `--disable-crashreporter`, `MOZ_TELEMETRY_REPORTING=`, `MOZ_GLEAN_DISABLED=True`, no `pingsender.exe` | Telemetry, Glean, Studies & Crash Reporter active |
| **History Recording** | `places.history.enabled = false` + History menu/`Ctrl+H` removed (optional toggle in `about:settings`) | Persistent SQLite disk history on every visit |
| **Idle Tab Memory** | **Ember &rarr; Smolder &rarr; Ash (0 MB)** lifecycle + `ChromeUtils.homuraTrimTabMemory` C++ hook | Background tabs linger at hundreds of MBs |
| **Streaming Protection** | **Streaming Shield** protects playing video/audio/DRM/WebRTC tabs from throttling or discard | Background tab unloaders risk interrupting media |
| **Update Philosophy** | `--disable-updater`, `app.update.auto = false` — updates checked **only** when clicked by the user | Background `updater.exe` & maintenance service |

---

## Custom Windows Installer & Portable Edition

Choose between a guided **Tour-themed Setup (`Homura-Setup-win64.exe`)** or a **zero-install Portable archive (`Homura-Portable-win64.zip`)** built straight from our Path-3 CI release pipeline:

<div align="center">
  <img src="./docs/screenshots/feature-installer-setup.png" alt="Homura Tour-Themed Custom Windows Setup Installer" width="88%"/>
  <br/>
  <sub><em>Custom WPF Windows Setup (<code>Homura-Setup-win64.exe</code>) styled after Dark Flames at Night &amp; Homura's Welcome Tour &mdash; supports <b>Standard Per-User Install</b> (no UAC needed, clean Add/Remove Programs uninstaller) and <b>Portable Extract</b> mode.</em></sub>
</div>

<br/>

| Edition | Direct Link | Best For |
| :--- | :--- | :--- |
| **Windows Setup Installer** | [`Homura-Setup-win64.exe`](https://github.com/homuraware/Homura/releases/latest/download/Homura-Setup-win64.exe) | 1-click guided install with Start Menu, Desktop shortcut &amp; Windows Uninstall support |
| **Portable Edition** | [`Homura-Portable-win64.zip`](https://github.com/homuraware/Homura/releases/latest/download/Homura-Portable-win64.zip) | USB drives, secondary folders, zero Registry footprint (`Launch-Homura-Portable.bat`) |
| **Checksums & Releases** | [GitHub Releases (`latest`)](https://github.com/homuraware/Homura/releases/latest) | `.sha256` verification manifests for every beta cut |

---

## Signature Features

### 1. Nightfall Hearth Start Page & Multi-Scope Local News
Privacy-first Startpage search box, custom quick shortcuts, Open-Meteo local weather widget (consent-gated — zero network calls until opted in), and a configurable cookie-free RSS magazine grid supporting **City**, **Province / State**, **Blended**, and **National** scopes, custom interests, 1-click outlet pinning, keyword muting, thumbnail hiding, and **Burner Tab** opening.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-live-news.png" alt="Multi-Scope Local & National News Grid"/>
      <br/><sub><b>Multi-Scope Live Headlines</b> &mdash; City, Province/State, Blended &amp; National pills with full article thumbnails</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-news-settings.png" alt="News Settings, Sources & Interests Modal"/>
      <br/><sub><b>News Settings, Sources &amp; Interests</b> &mdash; Topic focuses, custom RSS URLs, outlet mutes &amp; layout options</sub>
    </td>
  </tr>
</table>

---

### 2. Anti-AI Shield & Bundled uBlock Origin Protection
Blocks and collapses AI clutter pre-paint (`document-start` + `MutationObserver`) so removed AI cards leave **zero giant empty boxes**:
- **Search & Content Filters:** Google AI Overviews / Gemini (`&udm=14` classic web rewrite toggle included), YouTube Ask cards, Amazon Rufus, Reddit Answers, Bing Copilot, and customizable regex/CSS rules ([anti-ai-rules.json](./browser/homura/config/anti-ai-rules.json)).
- **SHA-256 Verified uBlock Origin + Filter List:** Stages official `uBlock0@raymondhill.net.xpi` verified against a 64-char SHA-256 digest in [`ublock_seed.json`](./browser/homura/config/ublock_seed.json), pre-wired with [`homura_ublock_anti_ai.txt`](./browser/homura/config/homura_ublock_anti_ai.txt).
- **URL Tracking Hygiene:** Automatically strips `utm_*`, `fbclid`, `gclid`, `mc_cid`, `igshid`, and redirect wrappers before navigation commits.

<div align="center">
  <img src="./docs/screenshots/feature-welcome-tour.png" alt="8-Step Guided Tour & Chrome Spotlight"/>
  <br/>
  <sub><em>Interactive <b>8-Step Welcome &amp; Setup Tour</b> with Chrome Spotlights, consent-first network toggles, uBlock controls &amp; browser importer.</em></sub>
</div>

---

### 3. Thermal Tab Lifecycle, Side-by-Side Split View & Command Palette
- **Ember &rarr; Smolder &rarr; Ash Lifecycle:** Idle background tabs step down timers & purge offscreen image/surface memory via C++ `ChromeUtils.homuraTrimTabMemory`, then freeze cleanly to **0 MB** while preserving tab state.
- **Per-Tab Flame RAM Gauge:** Live thermal color flame in every tab (`Cool`, `Warm`, `Hot`, `Ash 0M`) with exclusive hover RAM breakdown tooltip and bottom bar **Extinguish (Free RAM)** sweep.
- **Side-by-Side Split View (`Ctrl+Alt+S`):** Pin any two tabs side-by-side inside a single window with a floating `Swap / Unsplit / Close Pane` controller.
- **Workspaces & Volatile `Ctrl+Shift+T` Undo:** Isolate groups (`General`, `Work`, `Media`, `Research`, plus custom user workspaces) cleanly while keeping recently closed tab restore strictly in volatile memory (erased on exit).
- **Command Palette (`Ctrl+K`):** Jump across open tabs, workspaces, Split View, Reader Mode, Time Travel, PNG Screenshots, and `about:*` tools from the keyboard.

<table>
  <tr>
    <td width="56%" align="center">
      <img src="./docs/screenshots/feature-split-view.png" alt="Side-by-Side Split View"/>
      <br/><sub><b>Side-by-Side Split View</b> &mdash; `about:settings` + `Nightfall Hearth` in one window with Workspace &amp; RAM pills</sub>
    </td>
    <td width="44%" align="center">
      <img src="./docs/screenshots/feature-command-palette.png" alt="Ctrl+K Command Palette"/>
      <br/><sub><b>`Ctrl+K` Command Palette</b> &mdash; Instant tab switching, RAM sweeps &amp; power actions</sub>
    </td>
  </tr>
</table>

---

### 4. Time Travel Mode (Masked Wayback Machine Integration)
Pick any historical date &amp; time down to the minute inside the dedicated **Time Travel** toolbar popdown (or `about:timetravel`). Homura transparently routes navigations through the closest Internet Archive snapshot, **strips Wayback top banners**, and **masks `web.archive.org/web/<timestamp>/` prefixes** so the address bar displays the normal site URL alongside a compact amber era badge.

<div align="center">
  <img src="./docs/screenshots/feature-timetravel-bar.png" alt="Active Time Travel URL Bar Badge (2010-06-15)"/>
  <br/>
  <sub><em>Active Time Travel era indicator (`2010-06-15`) &amp; hourglass tab badge keeping the destination URL clean in the top bar.</em></sub>
</div>

<br/>

<div align="center">
  <img src="./docs/screenshots/feature-tour-timetravel.png" alt="Time Travel Guided Setup Tour"/>
</div>

---

## Themes & Visual Overhaul

**Theme Forge** completely replaces stock browser themes and lives natively inside `about:addons` (`Themes &rarr; Theme Forge`). Every UI surface mirrors your active palette and atmospheric scene in real time across New Tab, Menus, Drawers, Library popups, Passwords, Print Preview, Developer Tools, Task Manager, and Network Error pages.

### Six Built-In Animated Backdrops
<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/theme-obsidian-frost.png" alt="Obsidian Blue Flame Theme"/>
      <br/><sub><b>Obsidian Blue Flame</b> &mdash; Aurora sapphire ribbons &amp; alpine ridges</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/theme-blood-moon.png" alt="Blood Moon Gothic Theme"/>
      <br/><sub><b>Blood Moon Gothic</b> &mdash; Lunar eclipse &amp; cathedral skyline</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/theme-cinder-ash.png" alt="Cinder & Ash Theme"/>
      <br/><sub><b>Cinder &amp; Ash</b> &mdash; Volcanic embers &amp; forged magma glow</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/theme-sunset-phoenix.png" alt="Sunset Phoenix Theme"/>
      <br/><sub><b>Sunset Phoenix</b> &mdash; Solar halo plumes &amp; dusk clouds</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="./docs/screenshots/theme-neon-ember.png" alt="Neon Ember Arcade Theme"/>
      <br/><sub><b>Neon Ember Arcade</b> &mdash; Synthwave horizon sunset &amp; glowing perspective grid</sub>
    </td>
  </tr>
</table>

### Theme Forge Inside `about:addons` & Custom Wallpapers
<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-themeforge-addons.png" alt="Theme Forge inside about:addons"/>
      <br/><sub><b>Native Add-ons Slot</b> &mdash; Theme presets, custom theme saving, Chrome Bar &amp; Floating Tab shape controls</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-themeforge-wallpapers.png" alt="Custom Wallpaper & Top Chrome Strip Picker"/>
      <br/><sub><b>Custom Image &amp; Scrim Studio</b> &mdash; Browse local PNG/JPG/WebP/GIF backgrounds &amp; independent toolbar strip art</sub>
    </td>
  </tr>
</table>

### Unified Styling Across Drawers, Passwords, Print, DevTools & Task Manager
<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-bookmarks-weather.png" alt="Atmospheric Frosted Bookmarks & Weather Drawers"/>
      <br/><sub><b>Bookmarks &amp; Weather Drawers</b> &mdash; Atmospheric glass panels syncing colors per active theme</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-library-popup.png" alt="Blood Moon Themed Bookmarks & Library Window"/>
      <br/><sub><b>Manage Bookmarks / Library (`Places:Organizer`)</b> &mdash; Zero stark grey panes or default cyan highlights</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-passwords-vault.png" alt="Offline Encrypted Passwords Vault (about:logins)"/>
      <br/><sub><b>Local-Only Password Vault (`about:logins`)</b> &mdash; Flame padlock identity &amp; zero cloud Sync prompts</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-print-dialog.png" alt="Themed Print Preview & Controls Dialog"/>
      <br/><sub><b>Print Preview Dialog</b> &mdash; Live paper preview paired with theme-matched atmospheric sidebar</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-devtools.png" alt="Inspect Element Developer Tools Under Blood Moon Gothic"/>
      <br/><sub><b>Inspect Element / DevTools</b> &mdash; Matching editor surfaces, inspector selections &amp; accent rings</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-task-manager.png" alt="about:processes Task Manager"/>
      <br/><sub><b>Task Manager (`about:processes`)</b> &mdash; Frosted table over scene artwork with live CPU/RAM accents</sub>
    </td>
  </tr>
</table>

### Hidden Offline Easter Egg: Ember Flight 16-Bit Arcade
When a site is offline (`about:neterror`), error text remains clean and readable while a 16-bit pixel **Firebird** periodically flies across the themed starry sky. Clicking the Firebird mid-flight launches full-screen **Ember Flight** (`about:ember`).

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-neterror-bird.png" alt="Themed Server Not Found with Roving 16-bit Firebird"/>
      <br/><sub><b>Themed Offline Error Page</b> &mdash; Active aurora scene &amp; roving pixel Firebird easter egg</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/feature-ember-arcade.png" alt="Ember Flight 16-bit Mini-Game"/>
      <br/><sub><b>Ember Flight (`about:ember`)</b> &mdash; 16-bit retro pixel obstacle arcade with persistent high score</sub>
    </td>
  </tr>
</table>

---

## Path-3 Architecture & C++ Gecko Fork

Homura is structured as a **full Path-3 C++/Rust Gecko overlay** targeting upstream `https://github.com/mozilla-firefox/firefox.git` (`esr140`) on **Windows x64** (`x86_64-pc-windows-msvc`), verified cleanly in CI via [`scripts/integrate_gecko.mjs`](./scripts/integrate_gecko.mjs) and [`scripts/audit_portable_release.mjs`](./scripts/audit_portable_release.mjs):

<details>
<summary><strong>Click to expand Path-3 C++/WebIDL Hooks, Build Pipeline &amp; Repository Layout</strong></summary>

1. **Compile-Time Stripping (`browser/components/moz.build`, `toolkit/components/telemetry/moz.build`, `browser/installer/package-manifest.in`):**
   - Strips `"genai"`, `"pocket"`, and `"shopping"` modules and appends `"homura"` into the build graph.
   - Injects `DEFINES["MOZ_HOMURA_ZERO_TELEMETRY"] = True` and `DEFINES["MOZ_GLEAN_DISABLED"] = True`.
   - Removes legacy mascot assets (`confused_fox.pdf`) and disables Crash Reporter (`--disable-crashreporter`), Mozilla Updater (`--disable-updater`), and Mozilla Telemetry (`MOZ_TELEMETRY_REPORTING=`).
2. **Native C++ / WebIDL Performance Hooks (`dom/chrome-webidl/ChromeUtils.webidl`, `dom/base/ChromeUtils.{h,cpp}`):**
   - Exposes `ChromeUtils.homuraTrimTabMemory(aProcessId, aAggressive)` calling `imgLoader::ClearCache()` and `nsIMemoryReporterManager::MinimizeMemoryUsage(nullptr)` across active content processes.
   - Exposes `[ChromeOnly] ChromeUtils.homuraSetStreamingShield(aWindow, aShielded)` to coordinate Streaming Shield state natively alongside Gecko media wake locks.
3. **Bootstrap & Chrome Integration (`browser/base/content/browser-init.js`, `browser/base/content/browser.xhtml`, `browser/components/about/AboutRedirector.cpp`):**
   - Imports `resource:///modules/homura/HomuraBootstrap.sys.mjs` during startup and injects `chrome://homura/content/styles/dark-flames.css`.
   - Re-maps `about:newtab`, `about:home`, `about:settings`, `about:preferences`, `about:welcome`, `about:privatebrowsing` (to **Scorch Mode**), and registers `about:themeforge`, `about:timetravel`, `about:thanks`, `about:legal`, and `about:ember`.
4. **Post-Compile Release Audit Gate ([`scripts/audit_portable_release.mjs`](./scripts/audit_portable_release.mjs)):**
   - Verifies `homura.exe`, `xul.dll`, `application.ini` (`Vendor=Homura`/`HomuraWare`, `Name=Homura`, zero Mozilla crash/update endpoints), `distribution/policies.json`, SHA-256 matched uBlock Origin XPI, and clean legal documentation (`LICENSE`, `NOTICE.md`, `PRIVACY.md`, `TERMS.md`, `SECURITY.md`).
   - Fails the build automatically if `firefox.exe`, `crashreporter.exe`, `pingsender.exe`, `updater.exe`, `maintenanceservice.exe`, `default-browser-agent.exe`, or `confused_fox.pdf` exist anywhere in the output.

```text
homura/
├── .github/workflows/
│   └── build-win64-portable.yml    # GitHub Actions Win64 MSVC + Rust + esr140 CI compiler
├── branding/homura/                # Homura logos, multi-res ICO/PNG icons & clean en-US brand locales
├── browser/homura/
│   ├── actors/                     # Process-isolated JSWindowActors (Anti-AI, Site Dark, Error Game, Pages)
│   ├── config/                     # homura_prefs.js, policies.json, anti-ai-rules.json, ublock_seed.json
│   ├── modules/                    # Bootstrap, Thermal Engine, RAM Monitor, Theme Forge, Time Travel, Updater
│   ├── pages/                      # Self-hosted XHTML/CSS/JS UI surfaces (New Tab, Settings, Forge, Legal, etc.)
│   ├── shared/                     # Pure ES modules tested standalone in Node
│   └── styles/                     # Theme CSS tokens & global Gecko UI theming rules
├── docs/screenshots/               # Cropped verification renders for GitHub documentation
├── harness/                        # Interactive browser simulator + Node test suite (29/29 tests)
├── patches/cpp/                    # Reference C++ / packaging patches
├── scripts/                        # Semantic Gecko integrator, patch runner, icon builder & release auditor
└── mozconfig.homura-win64          # Windows x64 MSVC Portable build configuration
```

</details>

---

## Built-In `about:*` Pages

| Route | Purpose |
| :--- | :--- |
| `about:newtab` / `about:home` | **Nightfall Hearth** &mdash; Consent-gated local news/weather, private search & shortcuts |
| `about:settings` / `about:preferences` | **Homura Settings** &mdash; Privacy, AI shields, RAM thermal tiers, Time Travel & Hidden Internals |
| `about:addons` *(Theme Forge slot)* / `about:themeforge` | **Theme Forge** &mdash; Animated presets, custom wallpapers, Chrome Bar & Floating Pill styles |
| `about:timetravel` | **Time Travel Dashboard** &mdash; Wayback Machine snapshot date/time controller & clean URL bar toggle |
| `about:scorch` / `about:privatebrowsing` | **Scorch Mode** &mdash; Zero-trace ephemeral private browsing |
| `about:welcome` / `about:thanks` | **First-Boot Guided Setup** &mdash; Interactive 8-step tour, privacy guarantees & engine choices |
| `about:ember` | **Ember Flight** &mdash; 16-bit Pixel Firebird offline arcade (`about:neterror` easter egg) |
| `about:legal` | **Legal, Privacy & Compliance Center** &mdash; Full MPL-2.0, GPLv3, GDPR/CCPA/PIPEDA & DRM disclosures |

---

## Building & Testing

### 1. Run Local Automated Audits & Unit Tests
Requires Node.js 20+ (and Python 3.12+ for `audit_prefs.py`):

```powershell
# Run all 29 unit, semantic Gecko integrator, icon builder, release audit & manifest tests
node --test harness/tests/*.test.mjs

# Run preference, policy & telemetry lockout audit
python scripts/audit_prefs.py

# Launch the interactive UI simulator locally (http://127.0.0.1:4177/)
node harness/server.js
```

### 2. Compile Full Native Path-3 Binary via GitHub Actions *(Recommended)*
Because full C++/Rust Gecko compilation needs a Visual Studio 2022 + MozillaBuild + Rust x64 toolchain (~16+ GB RAM recommended locally), pushing to GitHub runs automated CI checks on every commit, and manually dispatching **Build Homura Portable (Windows x64)** produces a verified `Homura-Portable-win64.zip` + `.sha256` artifact:
1. Open **[Actions &rarr; Build Homura Portable (Windows x64)](https://github.com/homuraware/Homura/actions/workflows/build-win64-portable.yml)**.
2. Click **Run workflow** (defaults: `gecko_ref: esr140`, `include_ublock: true`).
3. Download **`Homura-Portable-win64.zip`** and extract it to any folder or USB drive, then run **`Launch-Homura-Portable.bat`** (all profile data stays self-contained inside `data\profile\`).

### 3. Optional Local Workstation Build (`16+ GB RAM`)
If you already have **MozillaBuild**, **Visual Studio C++ x64**, **Rust (`stable-x86_64-pc-windows-msvc`)**, and a Gecko `esr140` checkout at `C:\gecko-dev`:

```powershell
# Validate semantic upstream anchors without mutating C:\gecko-dev
python scripts/apply_patches.py --gecko-dir C:\gecko-dev --dry-run

# Apply patches, compile binary, package zip & stage Portable folder
.\scripts\build_local.ps1 -GeckoDir C:\gecko-dev
```

---

## Privacy, Security & Legal

Maintained by **HomuraWare** at **[github.com/homuraware/Homura](https://github.com/homuraware/Homura)**:

- **License ([`LICENSE`](./LICENSE)):** Mozilla Public License Version 2.0 (**MPL-2.0**).
- **Third-Party Notices ([`NOTICE.md`](./NOTICE.md)):** Attributes upstream Mozilla Gecko and bundled **uBlock Origin (`GPLv3`)**; unbranded Path-3 beta builds compiled without proprietary vendor VMP keys do not bundle third-party Verified Media Path DRM certificates.
- **Privacy Policy ([`PRIVACY.md`](./PRIVACY.md)):** Documents zero developer telemetry and lists every opt-in/on-demand endpoint (`Open-Meteo`, cookie-free RSS feeds, `Wayback Machine`, `Startpage`/`DuckDuckGo`, `api.github.com` **only** on manual update checks).
- **Terms of Use ([`TERMS.md`](./TERMS.md)):** Preserves mandatory statutory consumer protections worldwide and clarifies zero DRM circumvention support.
- **Vulnerability Disclosure ([`SECURITY.md`](./SECURITY.md)):** Report security vulnerabilities confidentially via **[GitHub Private Vulnerability Reporting](https://github.com/homuraware/Homura/security/advisories/new)**.
