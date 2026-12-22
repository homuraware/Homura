# Homura Browser — Privacy Policy

**Effective / Beta Revision:** December 20, 2026  
**Publisher / Maintainer Contact:** **HomuraWare** — https://github.com/HomuraWare/homura *(Contact via GitHub Security Advisories / Repository Discussions)*

Homura Browser (**"Homura"**) is built on a simple principle: **your browser should never spy on you, phone home to developer servers, or feed hidden AI pipelines.**

This Privacy Policy describes both what Homura **does not collect** and every **third-party network request** that the browser can send depending on the features you choose to keep on. It is written to provide clear transparency worldwide (including under the **EU/UK GDPR**, **California CCPA/CPRA**, **Canada PIPEDA**, **Brazil LGPD**, **Japan APPI**, and the **Australian Privacy Act**).

---

## 1. Zero First-Party Data Collection

- **No Developer Telemetry or Analytics:** Homura does **not** operate any telemetry, crash-reporting, A/B experimentation, account-sync, or ad-targeting servers. We do not receive, collect, store, sell, or rent your IP address, browsing history, search queries, bookmarks, crash dumps, or usage metrics.
- **Browsing History Off by Default:** `places.history.enabled` defaults to `false`. Visited URLs are not written to persistent browsing history unless you explicitly turn History on in Settings or the Welcome Tour. Recent closed tabs stay temporarily in volatile RAM (`Ctrl+Shift+T`) until the window closes.
- **Anti-Telemetry Engine Hardening:** Upstream telemetry, health reports, Studies, Pocket, Normandy experiments, `pingsender`, and `crashreporter` are disabled by preference/policy and stripped from portable packaging.

---

## 2. Data Stored Strictly Locally on Your Device

Everything Homura saves remains inside your portable `data/profile/` folder:
- Bookmarks, saved Theme Forge JSON presets, privacy/performance settings, Start Page city/topic configuration, site-shield bypass lists, optional password vault entries, and downloaded files.
- **Self-Wiping Burner Tabs** use isolated temporary containers and clear cookies, storage, and cache immediately upon closing.
- **Downloads Auto-Clean:** By default (`clearDownloadsOnExit`), completed downloads entries are cleared from the browser downloads list on exit while keeping your downloaded files intact on disk.

You maintain full control over all local data and can inspect, export (`JSON` backup), or delete it anytime via **Settings → Privacy & Security** (`Clear Site Data`) or by deleting the portable folder.

---

## 3. Exact Inventory of Third-Party Network Connections

Even with zero developer servers, **any web browser must contact third parties when resolving domain names, loading websites, or fetching optional widgets.** Every outbound connection in Homura's code is listed below:

| Feature | External Destination | When It Triggers | Data Shared | How to Disable |
|---|---|---|---|---|
| **Websites & Media You Visit** | Target website servers (including YouTube, Netflix, etc.) | Whenever you open a URL | Your IP address, cookies (partitioned per site via Total Cookie Protection), standard request headers | Navigate away or use **Burner Tabs** / **Site Shield → Clear Site Data** |
| **Encrypted DNS (DoH)** | Quad9 (`https://dns.quad9.net/dns-query`) | Resolving hostnames | Queried domain names + your IP address (subject to Quad9's no-log DNS policy) | **Settings → Privacy → DNS-over-HTTPS** |
| **Default Search Engine** | Startpage (default), DuckDuckGo, Brave Search, Qwant, Google Classic (`?udm=14`), or Bing | Only when you run a search | Search terms + your IP/browser headers sent directly to that search engine | Switch engine anytime in Search bar or Settings |
| **Local Weather & City Geocoding** | Open-Meteo (`geocoding-api.open-meteo.com`, `api.open-meteo.com`) | **Only after first-boot consent** & while *Show Local News & Weather* is enabled | Configured City/Region or rounded lat/lon + your IP address | Uncheck *Local Weather & Headlines* in Welcome Tour or Customize menu |
| **Local & Regional News RSS** | Bing News RSS (`bing.com/news/search`), any Custom RSS URLs you add, plus linked article pages for Open Graph (`og:image`) thumbnails | **Only after first-boot consent** & while *Show Local News & Weather* is enabled (10m local cache) | Search scope topic/city keywords + IP address; `credentials: omit` | Turn off *Show Local News & Weather* or switch Refresh Policy to *Manual Only* |
| **Location Auto-Detect** | GeoJS (`get.geojs.io/v1/ip/geo.json`) | **Only** when you explicitly click **Detect** | Your IP address | Never click Detect (enter any city manually or disable Weather) |
| **Time Travel Mode** | Internet Archive Wayback Machine (`archive.org`, `web.archive.org`) | **Only** when you explicitly turn **Time Travel** ON | Target website URLs + requested date + your IP | Leave **Time Travel** toggled OFF |
| **uBlock Origin Lists** | uBlock / EasyList / URLhaus filter hosts | Periodic filter updates when uBlock Origin is active | Standard HTTPS filter fetch headers + IP | Disable uBlock or uncheck Auto-Update inside uBlock Dashboard |
| **GitHub Release & Security Checks** | GitHub Releases (`api.github.com`, `github.com`) | Once at startup (when *Update Policy* allows) and whenever you click **Check for Updates Now** | Standard HTTPS release manifest + SHA-256 checksum query, IP address, `credentials: omit`, `Homura/<version>` header | Switch **Update Policy** to *Completely Offline* |
| **Video Grabber Tools (Opt-in)** | GitHub (`yt-dlp/yt-dlp`, `yt-dlp/FFmpeg-Builds`) | **Only** when you explicitly click **Install yt-dlp & FFmpeg** (never automatic) | HTTPS tool binary download + IP; target site URL strictly limited to YouTube & social posts | Disable **Video Grabber** in **Settings → Updates & Tools** |

Homura sets `credentials: "omit"` on background Start Page briefing requests so site cookies are never sent to weather, geo, or RSS endpoints.

---

## 4. Regional Privacy Rights (GDPR / CCPA / PIPEDA / LGPD)

- **EU / UK GDPR Legal Basis:** Zero personal data is processed by Homura developers on any server. Any optional third-party feed lookups (**Open-Meteo**, **News RSS**, **GeoJS**, **Time Travel**) occur solely under your explicit opt-in consent (**Art. 6(1)(a)**) or performance of your direct user request (**Art. 6(1)(b)**).
- **California CCPA/CPRA:** Homura does **not** sell or share personal information as defined under Cal. Civ. Code § 1798.100 et seq.
- **Children's Privacy:** Homura does not knowingly collect personal information from children or any user of any age because no user data is collected or transmitted to Homura.
- **Data Deletion & Access:** All persistent browser state resides locally on your storage medium; you may export JSON settings/bookmarks or wipe site data and profiles locally at any instant.

---

## 5. Policy Updates & Contact

Changes to Homura's third-party integrations or privacy posture will be documented in `PRIVACY.md` and `about:legal` alongside each release. For privacy inquiries before or after public release, contact the publisher listed at the top of this notice.
