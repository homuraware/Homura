#!/usr/bin/env node
/**
 * Post-compile legal separation, branding, and binary hygiene verifier for
 * Homura Portable Windows builds (Path 3).
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const FORBIDDEN_FILENAMES = new Set([
  "firefox.exe",
  "crashreporter.exe",
  "pingsender.exe",
  "updater.exe",
  "maintenanceservice.exe",
  "maintenanceservice_installer.exe",
  "default-browser-agent.exe",
  "confused_fox.pdf",
]);

const LEGAL_FILES = ["LICENSE", "NOTICE.md", "PRIVACY.md", "TERMS.md", "SECURITY.md"];

const FORBIDDEN_PLACEHOLDERS = [
  "[Insert Publisher Legal Name",
  "security@example.com",
  "homura-browser/homura",
];

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex").toLowerCase();
}

/**
 * Audit a staged/compiled Homura application directory (and optional outer portable root).
 * @param {string} appDir
 * @param {{
 *   portableRoot?: string,
 *   requireLegalRoot?: boolean,
 *   requireUblock?: boolean,
 *   expectedUblockSha256?: string
 * }} [options]
 */
export function auditPortableDirectory(appDir, options = {}) {
  const resolvedApp = path.resolve(appDir);
  const portableRoot = path.resolve(options.portableRoot || resolvedApp);
  const requireLegalRoot = Boolean(options.requireLegalRoot);
  const requireUblock = options.requireUblock !== false;

  const errors = [];
  const checks = [];

  if (!fs.existsSync(resolvedApp) || !fs.statSync(resolvedApp).isDirectory()) {
    return {
      ok: false,
      errors: [`Application directory does not exist: ${resolvedApp}`],
      checks,
    };
  }

  // 1. Verify required compiled application artifacts
  for (const rel of ["homura.exe", "xul.dll", "application.ini", "distribution/policies.json"]) {
    const target = path.join(resolvedApp, rel);
    if (!fs.existsSync(target)) {
      errors.push(`Missing required application file: ${rel}`);
    } else {
      checks.push(`present:${rel}`);
    }
  }

  // 2. Scan recursively for forbidden Mozilla / telemetry / updater binaries
  const allAppFiles = walkFiles(resolvedApp);
  for (const full of allAppFiles) {
    const base = path.basename(full).toLowerCase();
    if (FORBIDDEN_FILENAMES.has(base)) {
      errors.push(`Forbidden legacy/telemetry binary present: ${path.relative(resolvedApp, full)}`);
    }
  }
  checks.push(`scanned:${allAppFiles.length}-files`);

  // 3. Validate application.ini identity and absence of Mozilla crash/update endpoints
  const iniPath = path.join(resolvedApp, "application.ini");
  if (fs.existsSync(iniPath)) {
    const ini = fs.readFileSync(iniPath, "utf-8");
    if (!/^Name=Homura\r?$/m.test(ini)) {
      errors.push("application.ini missing Name=Homura");
    }
    if (!/^Vendor=(Homura|HomuraWare)\r?$/m.test(ini)) {
      errors.push("application.ini missing Vendor=Homura or Vendor=HomuraWare");
    }
    if (/\b(crash-stats\.mozilla\.com|aus5\.mozilla\.org|services\.addons\.mozilla\.org)\b/i.test(ini) ||
        /^ServerURL=https?:\/\/.*mozilla/im.test(ini)) {
      errors.push("application.ini contains Mozilla crash-reporter or updater URL");
    }
    checks.push("application.ini:clean");
  }

  // 4. Validate distribution/policies.json telemetry & AI lockouts
  const policiesPath = path.join(resolvedApp, "distribution", "policies.json");
  if (fs.existsSync(policiesPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(policiesPath, "utf-8"));
      const pol = parsed?.policies || {};
      if (pol.DisableTelemetry !== true || pol.DisableFirefoxStudies !== true || pol.DisablePocket !== true) {
        errors.push("policies.json must enforce DisableTelemetry, DisableFirefoxStudies, and DisablePocket");
      }
      checks.push("policies.json:enforced");
    } catch (ex) {
      errors.push(`Invalid JSON in distribution/policies.json: ${ex.message}`);
    }
  }

  // 5. Validate bundled uBlock Origin XPI hash against ublock_seed.json
  if (requireUblock) {
    const xpiPath = path.join(resolvedApp, "distribution", "extensions", "uBlock0@raymondhill.net.xpi");
    let expectedHash = (options.expectedUblockSha256 || "").trim().toLowerCase();
    if (!expectedHash) {
      const seedFile = path.join(REPO_ROOT, "browser", "homura", "config", "ublock_seed.json");
      if (fs.existsSync(seedFile)) {
        const seed = JSON.parse(fs.readFileSync(seedFile, "utf-8"));
        expectedHash = String(seed.sha256 || "").trim().toLowerCase();
      }
    }
    if (!fs.existsSync(xpiPath)) {
      errors.push("Missing bundled uBlock Origin XPI (distribution/extensions/uBlock0@raymondhill.net.xpi)");
    } else if (!/^[0-9a-f]{64}$/.test(expectedHash)) {
      errors.push("Invalid or missing expected 64-char SHA-256 hash for uBlock Origin");
    } else {
      const actualHash = sha256File(xpiPath);
      if (actualHash !== expectedHash) {
        errors.push(`uBlock Origin XPI SHA-256 mismatch: expected=${expectedHash}, got=${actualHash}`);
      } else {
        checks.push(`ublock:${actualHash.slice(0, 16)}`);
      }
    }
  }

  // 6. Verify legal & launcher files in portable root when packaging for public release
  if (requireLegalRoot) {
    const launcher = path.join(portableRoot, "Launch-Homura-Portable.bat");
    if (!fs.existsSync(launcher)) {
      errors.push("Missing Launch-Homura-Portable.bat in portable root");
    }
    for (const legalName of LEGAL_FILES) {
      const fullLegal = path.join(portableRoot, legalName);
      if (!fs.existsSync(fullLegal)) {
        errors.push(`Missing required release legal file: ${legalName}`);
        continue;
      }
      const text = fs.readFileSync(fullLegal, "utf-8");
      for (const placeholder of FORBIDDEN_PLACEHOLDERS) {
        if (text.includes(placeholder)) {
          errors.push(`Unresolved placeholder "${placeholder}" in ${legalName}`);
        }
      }
    }
    checks.push("legal-root:verified");
  }

  return {
    ok: errors.length === 0,
    appDir: resolvedApp,
    portableRoot,
    errors,
    checks,
  };
}

function main() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const i = args.indexOf(flag);
    return i !== -1 ? args[i + 1] : null;
  };
  const dir = getArg("--dir");
  if (!dir) {
    console.error(
      "Usage: node scripts/audit_portable_release.mjs --dir <app-dir> [--portable-root <dir>] [--require-legal-root] [--no-ublock]"
    );
    process.exit(2);
  }
  const portableRoot = getArg("--portable-root") || dir;
  const requireLegalRoot = args.includes("--require-legal-root");
  const requireUblock = !args.includes("--no-ublock");

  const report = auditPortableDirectory(dir, {
    portableRoot,
    requireLegalRoot,
    requireUblock,
  });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
) {
  main();
}
