# Third-Party Licenses, Attributions & Legal Notices

**Homura Browser** is distributed under the **Mozilla Public License Version 2.0 (MPL-2.0)** (see [`LICENSE`](./LICENSE)).

---

## 1. Upstream Rendering Engine (MPL-2.0)

- **Gecko & Mozilla Platform Components**: Derived from Mozilla Firefox ESR / Gecko source code under **MPL-2.0**.
- **Corresponding Source Code Access (MPL-2.0 Section 3.1–3.2)**: Complete source code for Homura's modifications, patches, configuration files, and exact upstream Gecko baseline is maintained in the Homura source repository alongside release tags. Inside any running build, full engine component licenses can also be inspected via `about:license`.
- **Stage-1 Portable Note**: Stage-1 development builds assemble official ESR binaries with AutoConfig runtime overlays (`homura-runtime/`, `homura-chrome/`, policies) strictly for local testing/preview prior to full Path-3 source compilation. Public releases **must** be built from full unbranded Path-3 source compilation (without Mozilla/Firefox trademarks or signed proprietary metadata).

---

## 2. Bundled Extension — uBlock Origin (GPLv3)

- **Component**: `uBlock Origin` (`uBlock0@raymondhill.net`)
- **License**: GNU General Public License Version 3.0 (`GPL-3.0-or-later`)
- **Copyright**: Raymond Hill and contributors
- **Packaging**: Distributed as an **unmodified external signed `.xpi` package** inside `distribution/extensions/` (verified via SHA-256 checksum during build assembly) and never statically linked into MPL-2.0 binaries.
- **Source Code**: Available at <https://github.com/gorhill/uBlock>
- **Default Filter Lists**: Configured via local enterprise policies (`ublock-filters`, `ublock-badware`, `ublock-privacy`, `ublock-quick-fixes`, `ublock-unbreak`, `easylist`, `easyprivacy`, `urlhaus-1`, `plowe-0`, `ublock-annoyances`, `adguard-popup-overlays`).

---

## 3. External Services & APIs (Attribution)

When explicitly enabled or triggered by the user, Homura integrates with independent third-party services:

- **Internet Archive Wayback Machine** (`https://archive.org` / `https://web.archive.org`) — Snapshot lookup and replay when **Time Travel Mode** is turned on by the user. Subject to Internet Archive Terms of Use. Users are responsible for complying with Wayback rate limits.
- **Open-Meteo** (`https://open-meteo.com`) — Weather forecast and city geocoding when Start Page Weather & News feeds are consented to and enabled.
- **GeoJS** (`https://get.geojs.io`) — IP-to-city estimation triggered **strictly on click** when pressing **Detect** in location settings.
- **Quad9 DNS** (`https://dns.quad9.net/dns-query`) — Default DNS-over-HTTPS (DoH) resolver, switchable or turn-off-able in Settings.
- **Startpage, DuckDuckGo, Brave Search, Qwant, Google Classic, Bing** — User-selectable search engines and public RSS feeds.

---

## 4. Trademark & Proprietary DRM Notices

- **Trademarks**: Homura is an independent project and is **not affiliated with, endorsed by, or sponsored by Mozilla Corporation, Google LLC, Microsoft Corporation, Internet Archive, or uBlock Origin**. All third-party product names belong to their respective owners and are used solely for factual attribution and interoperability description.
- **Widevine CDM (DRM)**: Mozilla-signed Widevine DRM components in Stage-1 test environments are provided by upstream binaries under their respective proprietary license. Custom unbranded Path-3 compiled builds cannot legally or cryptographically reuse third-party Verified Media Path (VMP) certificates without obtaining a standalone CDM license directly from the CDM vendor.

---

**HomuraWare Source & Release Distribution:** Maintained and distributed by **HomuraWare** under the Mozilla Public License 2.0 (`LICENSE`) at `https://github.com/HomuraWare/homura`. Unbranded Path-3 beta builds do not ship proprietary third-party Widevine VMP keys unless licensed separately.
