# Security Policy & Vulnerability Disclosure

## 1. Beta Security Architecture & Manual Updates

- Homura enforces **On-Demand Updates Only** (`app.update.auto = false`) and disables silent background update services (`updater.exe`, `maintenanceservice.exe`, `pingsender.exe`).
- **User Responsibility:** Because silent background patching is intentionally disabled, security fixes in upstream Gecko or Homura require checking `Settings → Updates & Backup → Check for Updates Now` (or switching **Update Policy** away from Offline) and downloading verified releases.
- **Supply-Chain Verification:**
  - Bundled external extensions (`uBlock0@raymondhill.net`) are pinned by **SHA-256 checksum** in [`browser/homura/config/ublock_seed.json`](./browser/homura/config/ublock_seed.json) and verified by [`scripts/apply_patches.py`](./scripts/apply_patches.py) and [`scripts/audit_portable_release.mjs`](./scripts/audit_portable_release.mjs).
  - Release builds publish `Homura-Portable-win64.zip.sha256` checksums verified cleanly before release upload.

---

## 2. Cryptographic Classification Notice

Homura uses standard open-source **Network Security Services (NSS)** TLS/HTTPS implementations, encrypted **DNS-over-HTTPS (Quad9 default)**, and OS-standard password vault encryption for web transport security. Homura implements no proprietary or restricted cryptographic ciphers.

---

## 3. Reporting a Vulnerability

Use **GitHub Private Vulnerability Reporting** on the **HomuraWare** repository so security findings remain confidential until patched:

- **Private Disclosure Channel:** [GitHub Security Advisories (`HomuraWare/homura`)](https://github.com/HomuraWare/homura/security/advisories/new)
- **Please Do Not** open public issues for exploitable memory corruption, SOP/origin bypasses, sandbox escapes, or privileged `HomuraHost` actor vulnerabilities.
- Include:
  1. Affected Homura build version & target OS (`about:support` / `about:settings`)
  2. Minimal reproduction steps or proof-of-concept
  3. Assessment of whether an active external website can trigger the issue across privilege boundaries (`about:*` / `chrome://` vs content origin).
