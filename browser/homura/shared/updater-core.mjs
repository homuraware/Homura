/**
 * Pure preference-mapping, release manifest parsing, package selection,
 * and semantic version helpers shared by HomuraUpdater, HomuraPagesParent,
 * HomuraUpdaterUi, and automated unit tests.
 */

export const HOMURA_VERSION = "1.0.0-beta.2";
export const HOMURA_GECKO_BASE = "153.9.0";
export const HOMURA_NEWTAB_URL = "chrome://homura/content/pages/newtab/nightfall-hearth.xhtml";
export const DEFAULT_GITHUB_REPO = "homuraware/Homura";
export const DEFAULT_MANIFEST_URL = `https://api.github.com/repos/${DEFAULT_GITHUB_REPO}/releases/latest`;
export const DEFAULT_UPDATER_MODE = "security_auto";

const TRUSTED_UPDATE_HOSTS = new Set([
  "github.com",
  "api.github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "codeload.github.com",
  "raw.githubusercontent.com",
]);

const SECURITY_TEXT_RE =
  /(?:\[(?:CRITICAL[\s_-]*)?SECURITY(?:\s*PATCH)?\]|\bCRITICAL[\s_-]+SECURITY\b|\bMANDATORY[\s_-]+SECURITY\b|\bSECURITY[\s_-]+PATCH\b|\bCVE-\d{4}-\d{4,}\b)/i;

export function parseHomepagePref(rawPref) {
  const val = String(rawPref || "").trim();
  if (!val || val === HOMURA_NEWTAB_URL || val === "about:newtab" || val === "about:home") {
    return { mode: "homura", customUrl: "" };
  }
  if (val === "about:blank") {
    return { mode: "blank", customUrl: "" };
  }
  return { mode: "custom", customUrl: val };
}

export function resolveHomepagePref(mode, customUrl = "") {
  if (mode === "blank") return "about:blank";
  if (mode === "custom") {
    let raw = String(customUrl || "").trim();
    if (!raw) return HOMURA_NEWTAB_URL;
    if (!/^(https?:\/\/|about:)/i.test(raw)) {
      raw = `https://${raw}`;
    }
    if (/^(https?:\/\/\S+|about:[a-z0-9?&=._-]+)$/i.test(raw)) {
      return raw;
    }
    return HOMURA_NEWTAB_URL;
  }
  return HOMURA_NEWTAB_URL;
}

function parseSemverParts(ver) {
  const clean = String(ver || "").trim().replace(/^v/i, "");
  const dashIdx = clean.indexOf("-");
  const coreStr = dashIdx === -1 ? clean : clean.slice(0, dashIdx);
  const preStr = dashIdx === -1 ? "" : clean.slice(dashIdx + 1).trim().toLowerCase();
  const core = coreStr.split(".").map((n) => parseInt(n, 10) || 0);
  const preTokens = preStr
    ? preStr.split(".").map((tok) => (/^\d+$/.test(tok) ? Number(tok) : tok))
    : [];
  return { core, preTokens };
}

/**
 * Compare two semantic version strings (e.g., "0.2.0" vs "0.1.0-alpha",
 * or "0.9.0" vs "0.9.0-beta.1"). Returns true strictly when `candidate` > `current`.
 * @param {string} candidate
 * @param {string} current
 * @returns {boolean}
 */
export function isNewerVersion(candidate, current) {
  const a = parseSemverParts(candidate);
  const b = parseSemverParts(current);
  const len = Math.max(a.core.length, b.core.length, 3);
  for (let i = 0; i < len; i++) {
    const av = a.core[i] ?? 0;
    const bv = b.core[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  // Same core numbers: stable release (no prerelease) beats prerelease
  if (a.preTokens.length === 0 && b.preTokens.length > 0) return true;
  if (a.preTokens.length > 0 && b.preTokens.length === 0) return false;
  const preLen = Math.max(a.preTokens.length, b.preTokens.length);
  for (let i = 0; i < preLen; i++) {
    const ap = a.preTokens[i];
    const bp = b.preTokens[i];
    if (ap === undefined && bp !== undefined) return false;
    if (ap !== undefined && bp === undefined) return true;
    if (typeof ap === "number" && typeof bp === "number") {
      if (ap > bp) return true;
      if (ap < bp) return false;
    } else {
      const as = String(ap);
      const bs = String(bp);
      if (as > bs) return true;
      if (as < bs) return false;
    }
  }
  return false;
}

export function isTrustedUpdateUrl(rawUrl, options = {}) {
  try {
    const parsed = new URL(String(rawUrl || "").trim());
    const allowOrigin = String(options.allowOrigin || "").trim();
    if (allowOrigin && parsed.origin === allowOrigin) {
      return parsed.protocol === "https:" || parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
    }
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return TRUSTED_UPDATE_HOSTS.has(host) || host.endsWith(".githubusercontent.com");
  } catch {
    return false;
  }
}

export function parseSha256Text(rawText) {
  const m = String(rawText || "")
    .trim()
    .match(/\b([0-9a-fA-F]{64})\b/);
  return m ? m[1].toLowerCase() : "";
}

export function formatBytesCompact(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return "Unknown size";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function detectSecurityRelease(meta = {}, currentVersion = HOMURA_VERSION) {
  if (meta.mandatorySecurity === true) return true;
  if (String(meta.channel || "").toLowerCase() === "security") return true;
  if (meta.minSafeVersion && isNewerVersion(meta.minSafeVersion, currentVersion)) {
    return true;
  }
  const haystack = `${meta.releaseTitle || ""}\n${meta.releaseNotes || ""}\n${meta.securityAdvisory || ""}`;
  return SECURITY_TEXT_RE.test(haystack);
}

function findMatchingAsset(assets, pattern) {
  if (!Array.isArray(assets)) return null;
  return assets.find((a) => pattern.test(String(a?.name || ""))) || null;
}

function buildAssetEntry(kind, zipAsset, shaAsset, manifestPkg, allowOrigin) {
  const url = String(manifestPkg?.url || zipAsset?.browser_download_url || "").trim();
  if (!url || !isTrustedUpdateUrl(url, { allowOrigin })) {
    return null;
  }
  const rawSha = parseSha256Text(manifestPkg?.sha256 || "");
  const shaUrlCandidate = String(manifestPkg?.sha256Url || shaAsset?.browser_download_url || "").trim();
  const sha256Url = shaUrlCandidate && isTrustedUpdateUrl(shaUrlCandidate, { allowOrigin }) ? shaUrlCandidate : "";
  return {
    kind,
    name: String(manifestPkg?.name || zipAsset?.name || (kind === "hotfix" ? "Homura-Hotfix-win64.zip" : "Homura-Portable-win64.zip")),
    url,
    sha256: rawSha,
    sha256Url,
    size: Number(manifestPkg?.size || zipAsset?.size || 0),
    requiresBaseVersion: String(manifestPkg?.requiresBaseVersion || "").trim(),
    minCompatibleVersion: String(manifestPkg?.minCompatibleVersion || "").trim(),
  };
}

/**
 * Choose between lightweight UI/omni hotfix package and full binary release package.
 */
export function selectUpdatePackage(packages = {}, currentVersion = HOMURA_VERSION, currentGeckoBase = HOMURA_GECKO_BASE) {
  const hotfix = packages?.hotfix || null;
  const full = packages?.full || null;

  if (hotfix && (hotfix.sha256 || hotfix.sha256Url)) {
    const baseOk = !hotfix.requiresBaseVersion || hotfix.requiresBaseVersion === currentGeckoBase;
    const compatOk = !hotfix.minCompatibleVersion || !isNewerVersion(hotfix.minCompatibleVersion, currentVersion);
    if (baseOk && compatOk) {
      return hotfix;
    }
  }
  if (full && (full.sha256 || full.sha256Url)) {
    return full;
  }
  return hotfix || full || null;
}

/**
 * Normalize either a GitHub Releases API object (+ optional manifest asset JSON)
 * or a direct Homura update-manifest JSON document.
 */
export function normalizeReleaseInfo({
  releaseJson = {},
  manifestAssetJson = null,
  currentVersion = HOMURA_VERSION,
  currentGeckoBase = HOMURA_GECKO_BASE,
  manifestUrl = DEFAULT_MANIFEST_URL,
} = {}) {
  let allowOrigin = "";
  try {
    allowOrigin = new URL(String(manifestUrl || DEFAULT_MANIFEST_URL)).origin;
  } catch {
    allowOrigin = "";
  }

  const directManifest = manifestAssetJson || (releaseJson?.schema && releaseJson?.packages ? releaseJson : null);
  const assets = Array.isArray(releaseJson?.assets) ? releaseJson.assets : [];

  const latestVersion = String(
    directManifest?.version || releaseJson?.tag_name || releaseJson?.version || currentVersion
  ).trim();
  const geckoVersion = String(directManifest?.geckoVersion || releaseJson?.geckoVersion || "").trim();
  const releaseTitle = String(directManifest?.title || releaseJson?.name || latestVersion).trim();
  const releaseNotes = String(directManifest?.releaseNotes || releaseJson?.body || "").trim();
  const securityAdvisory = String(directManifest?.securityAdvisory || "").trim();

  const hotfixZipAsset = findMatchingAsset(assets, /^Homura-Hotfix-win64\.zip$/i);
  const hotfixShaAsset = findMatchingAsset(assets, /^Homura-Hotfix-win64\.zip\.sha256$/i);
  const fullZipAsset = findMatchingAsset(assets, /^Homura-Portable-win64\.zip$/i);
  const fullShaAsset = findMatchingAsset(assets, /^Homura-Portable-win64\.zip\.sha256$/i);

  const packages = {
    hotfix: buildAssetEntry(
      "hotfix",
      hotfixZipAsset,
      hotfixShaAsset,
      directManifest?.packages?.hotfix,
      allowOrigin
    ),
    full: buildAssetEntry(
      "full",
      fullZipAsset,
      fullShaAsset,
      directManifest?.packages?.full,
      allowOrigin
    ),
  };

  const selectedPackage = selectUpdatePackage(packages, currentVersion, currentGeckoBase);
  const updateAvailable = isNewerVersion(latestVersion, currentVersion);
  const mandatorySecurity =
    updateAvailable &&
    detectSecurityRelease(
      {
        mandatorySecurity: directManifest?.mandatorySecurity,
        channel: directManifest?.channel,
        minSafeVersion: directManifest?.minSafeVersion,
        releaseTitle,
        releaseNotes,
        securityAdvisory,
      },
      currentVersion
    );

  const htmlUrlRaw = String(releaseJson?.html_url || directManifest?.htmlUrl || "").trim();
  const downloadUrl = isTrustedUpdateUrl(htmlUrlRaw, { allowOrigin }) ? htmlUrlRaw : "";

  return {
    schema: Number(directManifest?.schema || 1),
    currentVersion,
    currentGeckoBase,
    latestVersion,
    geckoVersion,
    releaseTitle,
    releaseNotes: releaseNotes.slice(0, 1200),
    securityAdvisory: securityAdvisory.slice(0, 400),
    mandatorySecurity,
    updateAvailable,
    downloadUrl,
    publishedAt: String(releaseJson?.published_at || directManifest?.publishedAt || ""),
    packages,
    selectedPackage,
  };
}

/**
 * Validate archive entries before extraction so path traversal and user profile
 * overwrites (`data/profile/*`) are rejected deterministically.
 * @param {string[]} entryPaths
 * @param {"hotfix" | "full"} mode
 */
export function validateUpdateArchiveEntries(entryPaths = [], mode = "full") {
  const safeAppFiles = [];
  let sawExe = false;
  let sawOmni = false;

  for (const rawEntry of entryPaths) {
    const normalized = String(rawEntry || "").replace(/\\/g, "/").replace(/^\.\//, "");
    if (!normalized || normalized.endsWith("/")) continue;
    if (
      normalized.startsWith("/") ||
      /^[a-zA-Z]:/.test(normalized) ||
      normalized.split("/").some((seg) => seg === "..")
    ) {
      throw new Error(`Unsafe archive entry rejected: ${rawEntry}`);
    }
    // Never overwrite user data/profile files during any wireless update
    if (/^data(?:\/|$)/i.test(normalized)) {
      continue;
    }
    if (/^homura\/homura\.exe$/i.test(normalized)) sawExe = true;
    if (/^homura\/(?:browser\/)?omni\.ja$/i.test(normalized)) sawOmni = true;
    safeAppFiles.push(normalized);
  }

  if (safeAppFiles.length === 0) {
    throw new Error("Update archive contains no installable application files.");
  }
  if (mode === "full" && !sawExe) {
    throw new Error("Full update archive is missing homura/homura.exe.");
  }
  if (mode === "hotfix" && !sawOmni) {
    throw new Error("Hotfix archive is missing homura/browser/omni.ja or homura/omni.ja.");
  }
  return safeAppFiles;
}

/**
 * Declarative table mapping Homura Settings UI keys to real Firefox/Gecko prefs.
 */
export const SETTINGS_PREF_MAP = Object.freeze({
  "privacy.httpsOnly": { pref: "dom.security.https_only_mode", type: "bool" },
  "privacy.webrtcGuard": { pref: "media.peerconnection.ice.no_host", type: "bool" },
  "privacy.strictAntiFingerprinting": { pref: "privacy.resistFingerprinting", type: "bool" },
  "privacy.clearOnExit": { pref: "privacy.sanitize.sanitizeOnShutdown", type: "bool" },
  "privacy.drmEnabled": { pref: "media.eme.enabled", type: "bool" },
  "privacy.passwordVault": { pref: "signon.rememberSignons", type: "bool" },
  "privacy.antiAiEnabled": { pref: "homura.antiAi.enabled", type: "bool" },
  "privacy.antiAiGoogleGeminiStrip": { pref: "homura.antiAi.googleGeminiStrip", type: "bool" },
  "privacy.antiAiGoogleClassicUdm14": { pref: "homura.antiAi.googleClassicWebUdm14", type: "bool" },
  "privacy.antiAiSocialVideoStrip": { pref: "homura.antiAi.socialAndVideoStrip", type: "bool" },
  "privacy.antiAiBlockWebNN": { pref: "homura.antiAi.blockWebNN", type: "bool" },
  "privacy.stripTrackingParams": { pref: "homura.privacy.stripTrackingParams", type: "bool" },
  "privacy.blockGoogleOneTap": { pref: "homura.privacy.blockGoogleOneTap", type: "bool" },
  "performance.smolderMinutes": { pref: "homura.thermal.smolderMinutes", type: "int" },
  "performance.ashMinutes": { pref: "homura.thermal.ashMinutes", type: "int" },
  "performance.streamingShield": { pref: "homura.thermal.streamingShield", type: "bool" },
  "performance.ramCeilingMb": { pref: "homura.thermal.ramCeilingMb", type: "int" },
  "performance.keepAwakeHosts": { pref: "homura.thermal.keepAwakeHosts", type: "string" },
  "performance.ramBadgeEnabled": { pref: "homura.ramBadge.enabled", type: "bool" },
  "performance.ramBadgeDisplayMode": { pref: "homura.ramBadge.displayMode", type: "string" },
  "performance.ramBadgeUnitMode": { pref: "homura.ramBadge.unitMode", type: "string" },
  "performance.ramBadgeRefreshMs": { pref: "homura.ramBadge.refreshMs", type: "int" },
  "performance.hardwareVideoDecode": { pref: "media.hardware-video-decoding.enabled", type: "bool" },
  "performance.bfcachePages": { pref: "browser.sessionhistory.max_total_viewers", type: "int" },
  "performance.http3Enabled": { pref: "network.http.http3.enable", type: "bool" },
  "privacy.crossOriginReferrerTrim": { pref: "network.http.referer.XOriginTrimmingPolicy", type: "int" },
  "appearance.verticalTabs": { pref: "homura.ui.verticalTabs", type: "bool" },
  "appearance.uiScalePct": { pref: "homura.ui.scalePct", type: "int" },
  "appearance.highContrastFocus": { pref: "homura.ui.highContrastFocus", type: "bool" },
  "appearance.reduceMotion": { pref: "homura.ui.reduceMotion", type: "bool" },
  "appearance.pictureInPicture": { pref: "media.videocontrols.picture-in-picture.enabled", type: "bool" },
  "appearance.emberParticles": { pref: "homura.ui.emberParticles", type: "bool" },
  "appearance.atmosphericMenus": { pref: "homura.ui.atmosphericMenus", type: "bool" },
  "appearance.autoDarkMode": { pref: "homura.darkMode.mode", type: "string" },
  "appearance.autoDarkWarmth": { pref: "homura.darkMode.warmthPct", type: "int" },
  "appearance.splitStopReload": { pref: "homura.ui.splitStopReload", type: "bool" },
  "appearance.statusBarEnabled": { pref: "homura.ui.statusBar.enabled", type: "bool" },
  "updates.mode": { pref: "homura.updater.mode", type: "string" },
  "updates.downloadAskAlways": { pref: "browser.download.always_ask_before_handling_new_types", type: "bool" },
  "updates.videoGrabberEnabled": { pref: "homura.videoGrabber.enabled", type: "bool" },
  "updates.videoGrabberQuality": { pref: "homura.videoGrabber.quality", type: "string" },
  "timeTravel.enabled": { pref: "homura.timeTravel.enabled", type: "bool" },
  "timeTravel.targetDate": { pref: "homura.timeTravel.targetDate", type: "string" },
  "timeTravel.targetTime": { pref: "homura.timeTravel.targetTime", type: "string" },
  "timeTravel.hideArchiveUrl": { pref: "homura.timeTravel.hideArchiveUrl", type: "bool" },
  "timeTravel.stripBanner": { pref: "homura.timeTravel.stripBanner", type: "bool" },
  "timeTravel.bypassSearches": { pref: "homura.timeTravel.bypassSearches", type: "bool" },
  "performance.restoreNonBurnerSession": { pref: "homura.session.restoreNonBurner", type: "bool" },
  "privacy.clearDownloadsOnExit": { pref: "homura.downloads.clearOnExit", type: "bool" },
});

/**
 * Bundled release highlights shown on Setup/Portable version upgrades or when
 * remote release markdown has no detailed bullet list.
 */
export const RELEASE_CHANGELOG = Object.freeze({
  "1.0.0-beta.2": {
    title: "Windows Self-Updater Reliability Fix & Setup Auto-Install Locator",
    highlights: [
      {
        tag: "UPDATER FIX",
        title: "Fixed Silent No-Relaunch Bug from Shortcut Working Directory Locks",
        body: "Self-update scripts now release inherited Windows current-directory handles out of the app folder, stop lingering child processes cleanly, use robocopy fallback if a directory handle stays open, and guarantee browser relaunch inside a try/finally guard.",
      },
      {
        tag: "UPDATER FIX",
        title: "Unique Attempt Staging & Non-Fatal Cleanup Eliminating Directory Errors",
        body: "Stopped reusing fixed data/updates/staged-* paths across retries (fixing NS_ERROR_FILE_DIR_NOT_EMPTY when stale or read-only folders remain locked) and moved leftover cleanup to best-effort background sweeps.",
      },
      {
        tag: "INSTALLER",
        title: "Automatic Existing-Install Finder & Profile-Safe In-Place Upgrade in Setup",
        body: "Homura-Setup-win64.exe now scans Uninstall Registry keys, Desktop/Start Menu shortcuts, running instances, and drives to auto-locate existing Standard or Portable installs (with an Auto-Find button), clears stuck update folders, and preserves bookmarks, passwords, and Theme Forge settings.",
      },
    ],
  },
  "1.0.0-beta.1": {
    title: "Gecko 153.9.0esr Security Rebase, Midnight Cosmos, Abyssal Prism & Thermal Engine v2",
    highlights: [
      {
        tag: "SECURITY",
        title: "Full C++/Rust Rebase onto Gecko 153.9.0esr + 4s Auto-Close Security Patcher",
        body: "Rebuilt Homura's core engine onto upstream 153.9.0esr security fixes with TLS 1.2+ floor, OCSP validation, strict cross-origin referrer trimming, and a fast 4-second auto-close mandatory security update countdown.",
      },
      {
        tag: "THEME FORGE",
        title: "New Midnight Cosmos Starfield & Dark Abyssal Prism Themes + Universal Top-Bar FX",
        body: "Added GPU-composited Midnight Cosmos animated starfield and dark Abyssal Prism (emerald, sapphire, royal amethyst, obsidian) presets, plus universal animated Fairy Dust and Moving Stars top-bar effects across any theme.",
      },
      {
        tag: "PERFORMANCE",
        title: "Thermal Engine v2, Memory-Pressure Sweeper, HTTP/3 QUIC & Instant Back/Forward",
        body: "Connected live RAM ceiling eviction and OS memory-pressure relief inside TabThermalEngine alongside shader pre-caching, HTTP/3 QUIC, and fast 1-page bfcache navigation.",
      },
      {
        tag: "EASE OF ACCESS",
        title: "Tour-Style What's New, Live Shield Inspector, Encrypted Backup Sync & Vertical Tabs",
        body: "Added a Welcome-Tour-grade on-theme Patch Notes showcase, live site Shield & certificate stats, AES-256-GCM encrypted .homura-backup portable sync, Alt+V Vertical Tabs, draggable Split View ratio divider, UI scaling, and high-contrast focus rings.",
      },
    ],
  },
  "0.9.2-beta.4": {
    title: "Celestial Quartz Theme Forge Preset & Pastel Fairy Dust",
    highlights: [
      {
        tag: "THEME FORGE",
        title: "New Celestial Quartz Preset (Crystals, Stars & Rainbow Pastel)",
        body: "Added Celestial Quartz to Theme Forge: cool stormy grey surfaces paired with bright pearl-white faceted quartz crystals, twinkling 4-point stars, seafoam teal highlights, and a soft rainbow pastel gradient sweep across Start Page, Add-ons, Settings, and menus.",
      },
      {
        tag: "CHROME FX",
        title: "Ultra-Light Animated Fairy-Dust Top Bar Glitter",
        body: "Added GPU-composited pinpoint white and rainbow pastel fairy-dust glints that twinkle gently across the browser top bar without impacting menu hover responsiveness.",
      },
      {
        tag: "0.9.1-BETA",
        title: "Includes All Recent Fixes & Features",
        body: "Includes fixed Welcome Tour replay in Settings -> Updates, Theme Forge What's New popup, full multi-browser bookmarks/passwords/history/search importer, Multi-Profile switcher, Status Telemetry Bar, Flame throbbers, and working about:legal buttons.",
      },
    ],
  },
  "0.9.1-beta.4": {
    title: "Welcome Tour Replay Fix & Updater Reliability",
    highlights: [
      {
        tag: "FIX",
        title: "Launch Welcome Tour Fixed After Dismissing Onboarding",
        body: "Clicking Launch Welcome Tour inside Settings -> Updates & Backup now always opens the interactive Welcome Tour cleanly even after selecting Don't show again or Not now.",
      },
      {
        tag: "IMPORTER",
        title: "Unified Welcome Tour Auto-Import Summary",
        body: "Updated the Welcome Tour quick importer to reflect bookmarks, logins, and search history imported across Edge, Chrome, Brave, Opera, Vivaldi, and Gecko profiles.",
      },
      {
        tag: "0.9.1-BETA",
        title: "Multi-Browser Importer, What's New Popup & Status Telemetry",
        body: "Includes full 0.9.1-beta features: Theme Forge What's New release popup, Multi-Profile switcher & Guest Window, persistent 24px Status Telemetry Bar, Split Stop/Reload Flame throbbers, and working about:legal actions.",
      },
    ],
  },
  "0.9.1-beta.3": {
    title: "What's New Upgrade Popup & Full Browser Importer",
    highlights: [
      {
        tag: "IMPORTER",
        title: "Full Multi-Browser Bookmarks, Passwords, History & Search Importer",
        body: "Fixed cross-browser migration in Settings and File/Bookmarks menus: import bookmarks, logins/passwords, browsing history, search history, and form autofill from Edge, Chrome, Brave, Opera, Vivaldi, and Firefox profiles — even while open.",
      },
      {
        tag: "RELEASE UI",
        title: "On-Theme What's New Popup After Updates",
        body: "Whenever Homura finishes a wireless hotfix, Setup upgrade, or version update, an interactive Theme Forge-styled card showcases the new features and patch notes automatically (re-open anytime in Settings -> Updates).",
      },
      {
        tag: "0.9.1-BETA",
        title: "Multi-Profile Switcher, Status Telemetry Bar & Flame Throbbers",
        body: "Includes isolated Profiles & Guest Window, persistent 24px Status Telemetry Bar, Split Stop/Reload with DNS/TLS Flame throbbers, Page Info Media Cache + Bulk Save, and working about:legal buttons.",
      },
    ],
  },
  "0.9.1-beta.2": {
    title: "Profiles, Status Telemetry Bar & Flame Throbbers",
    highlights: [
      {
        tag: "PROFILES",
        title: "Multi-Profile Switcher & Guest Window",
        body: "Create isolated profiles with custom avatars beside the main menu, keep Portable data/profile as Primary, and open auto-wiping Guest windows.",
      },
      {
        tag: "STATUS BAR",
        title: "Persistent 24px Bottom Telemetry Bar",
        body: "Shows full unwrapped hover URLs, HTTPS TLS status, active script & image counts, live transfer speed, Anti-AI Shield status, and total RAM.",
      },
      {
        tag: "PROGRESS",
        title: "Split Stop/Reload & Connection Flame Throbbers",
        body: "Dedicated Stop and Reload buttons plus Flame tab & toolbar throbbers distinguishing DNS/TLS negotiation, active transfer, and stalled connections.",
      },
      {
        tag: "PAGE INFO",
        title: "Standalone view-source & Page Info Media Cache + Bulk Save",
        body: "Separate Source Viewer windows, View Image Info caching headers (Cache-Control, ETag, Expires), and 1-click Save All Media.",
      },
      {
        tag: "LEGAL",
        title: "Working about:legal Quick Actions",
        body: "Open Privacy Settings and Inspect Active Policies buttons launch straight into about:settings#privacy and about:policies.",
      },
    ],
  },
});

export function getBuiltinReleaseChangelog(version = HOMURA_VERSION) {
  const clean = String(version || "").trim().replace(/^v/i, "");
  if (clean && RELEASE_CHANGELOG[clean]) {
    return { version: clean, ...RELEASE_CHANGELOG[clean] };
  }
  const latestKey = Object.keys(RELEASE_CHANGELOG)[0];
  return latestKey
    ? { version: clean || latestKey, ...RELEASE_CHANGELOG[latestKey] }
    : { version: clean || HOMURA_VERSION, title: `Homura ${clean || HOMURA_VERSION}`, highlights: [] };
}

function inferHighlightTag(title, body, security = false) {
  const text = `${title} ${body}`.toLowerCase();
  if (security || /\b(?:cve-|security|vulnerability|patch|tls)\b/.test(text)) return "SECURITY";
  if (/\b(?:profile|guest|avatar|picker)\b/.test(text)) return "PROFILES";
  if (/\b(?:status bar|telemetry|transfer rate|hover url)\b/.test(text)) return "TELEMETRY";
  if (/\b(?:throbber|stop|reload)\b/.test(text)) return "PROGRESS";
  if (/\b(?:view-source|page info|media|image info|cache)\b/.test(text)) return "PAGE INFO";
  if (/\b(?:legal|policy|policies|privacy)\b/.test(text)) return "PRIVACY";
  if (/\b(?:fix|bug|crash|lag)\b/.test(text)) return "FIX";
  return "FEATURE";
}

/**
 * Parse Markdown release notes into concise feature highlight items, falling back
 * to built-in release highlights when notes are plain or empty.
 */
export function parseReleaseNotesItems(releaseNotesText, version = HOMURA_VERSION, { security = false } = {}) {
  const raw = String(releaseNotesText || "").trim();
  const parsed = [];
  if (raw) {
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*[-*•]\s+(.+)$/);
      if (!m) continue;
      const clean = m[1]
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .trim();
      const boldSplit = clean.match(/^\*\*([^*]+)\*\*\s*(?:[:—–-]\s*(.*))?$/);
      if (boldSplit) {
        const title = boldSplit[1].replace(/\*\*/g, "").trim();
        const body = (boldSplit[2] || "").replace(/\*\*/g, "").trim();
        parsed.push({ tag: inferHighlightTag(title, body, security), title, body });
        continue;
      }
      const colonIdx = clean.indexOf(":");
      if (colonIdx > 3 && colonIdx < 68) {
        const title = clean.slice(0, colonIdx).replace(/\*\*/g, "").trim();
        const body = clean.slice(colonIdx + 1).replace(/\*\*/g, "").trim();
        parsed.push({ tag: inferHighlightTag(title, body, security), title, body });
      } else {
        const text = clean.replace(/\*\*/g, "").trim();
        parsed.push({ tag: inferHighlightTag(text, "", security), title: text, body: "" });
      }
      if (parsed.length >= 8) break;
    }
  }

  if (parsed.length > 0) return parsed;

  const builtin = getBuiltinReleaseChangelog(version);
  if (raw) {
    // Include single-line summary banner first if no bullet list existed, then builtin highlights
    const summaryLine = raw
      .replace(/^#+\s*/gm, "")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\*\*/g, "")
      .trim();
    if (builtin.highlights?.length) {
      return builtin.highlights;
    }
    if (summaryLine) {
      return [{ tag: security ? "SECURITY" : "UPDATE", title: `Homura ${version}`, body: summaryLine }];
    }
  }
  return builtin.highlights || [];
}

/**
 * Determine whether the post-update What's New modal should display for a profile
 * right after startup (covers both wireless update receipts AND Setup/Portable upgrades).
 */
export function shouldShowPostUpdateNotice({
  currentVersion = HOMURA_VERSION,
  lastSeenVersion = "",
  welcomeCompleted = false,
  isGuest = false,
  receipt = null,
} = {}) {
  if (isGuest) return { show: false };

  if (receipt && typeof receipt === "object" && receipt.version) {
    const prev = String(receipt.previousVersion || lastSeenVersion || "").trim();
    return {
      show: true,
      source: "receipt",
      version: String(receipt.version || currentVersion).trim(),
      previousVersion: prev,
      mode: String(receipt.mode || "hotfix"),
      security: Boolean(receipt.security),
      securityAdvisory: String(receipt.securityAdvisory || "").trim(),
      title: String(receipt.title || "").trim(),
      releaseNotes: String(receipt.releaseNotes || "").trim(),
      htmlUrl:
        String(receipt.htmlUrl || "").trim() ||
        `https://github.com/${DEFAULT_GITHUB_REPO}/releases/tag/v${receipt.version}`,
    };
  }

  const prevVer = String(lastSeenVersion || "").trim();
  const curVer = String(currentVersion || "").trim();
  if (!curVer || !welcomeCompleted) {
    return { show: false };
  }

  const upgraded = prevVer === "" || isNewerVersion(curVer, prevVer);
  if (!upgraded) {
    return { show: false };
  }

  const builtin = getBuiltinReleaseChangelog(curVer);
  return {
    show: true,
    source: "version-upgrade",
    version: curVer,
    previousVersion: prevVer,
    mode: "upgrade",
    security: false,
    securityAdvisory: "",
    title: builtin.title || `Updated to Homura ${curVer}`,
    releaseNotes: "",
    htmlUrl: `https://github.com/${DEFAULT_GITHUB_REPO}/releases/tag/v${curVer}`,
  };
}
