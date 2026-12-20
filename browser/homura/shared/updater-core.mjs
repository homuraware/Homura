/**
 * Pure preference-mapping & semantic version helpers shared by HomuraUpdater,
 * HomuraPagesParent, and automated unit tests.
 */

export const HOMURA_VERSION = "0.9.0-beta.1";
export const HOMURA_NEWTAB_URL = "chrome://homura/content/pages/newtab/nightfall-hearth.xhtml";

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

/**
 * Compare two semantic version strings (e.g., "0.2.0" vs "0.1.0-alpha").
 * Returns true strictly when `candidate` is newer than `current`.
 * @param {string} candidate
 * @param {string} current
 * @returns {boolean}
 */
export function isNewerVersion(candidate, current) {
  const parse = (ver) =>
    String(ver || "")
      .replace(/^v/i, "")
      .split("-")[0]
      .split(".")
      .map((n) => parseInt(n, 10) || 0);

  const a = parse(candidate);
  const b = parse(current);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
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
  "appearance.verticalTabs": { pref: "homura.ui.verticalTabs", type: "bool" },
  "appearance.pictureInPicture": { pref: "media.videocontrols.picture-in-picture.enabled", type: "bool" },
  "appearance.emberParticles": { pref: "homura.ui.emberParticles", type: "bool" },
  "appearance.atmosphericMenus": { pref: "homura.ui.atmosphericMenus", type: "bool" },
  "appearance.autoDarkMode": { pref: "homura.darkMode.mode", type: "string" },
  "appearance.autoDarkWarmth": { pref: "homura.darkMode.warmthPct", type: "int" },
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
