/**
 * HomuraUpdater.sys.mjs — Strict On-Demand Update Checker.
 * Never starts background timers or pings update servers automatically.
 * Executes a single manifest check strictly when the user clicks "Check for Updates Now".
 */

import { HOMURA_VERSION, isNewerVersion } from "resource://homura/shared/updater-core.mjs";

const DEFAULT_MANIFEST_URL = "https://api.github.com/repos/HomuraWare/homura/releases/latest";

export const HomuraUpdater = {
  async checkNow() {
    const mode = Services.prefs.getStringPref("homura.updater.mode", "manual");
    if (mode === "offline") {
      return {
        status: "offline",
        currentVersion: HOMURA_VERSION,
        message: "Offline update mode active — network update checks are disabled.",
      };
    }

    const endpoint = Services.prefs.getStringPref("homura.updater.manifestUrl", DEFAULT_MANIFEST_URL);
    try {
      const resp = await fetch(endpoint, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": `Homura/${HOMURA_VERSION}` },
      });
      if (!resp.ok) {
        return {
          status: resp.status === 404 ? "up-to-date" : "error",
          currentVersion: HOMURA_VERSION,
          message:
            resp.status === 404
              ? `Homura ${HOMURA_VERSION} (Pre-release Beta — no newer public release tag found; verify releases & SHA-256 manually).`
              : `Release check returned HTTP ${resp.status}.`,
        };
      }
      const data = await resp.json();
      const latestTag = data.tag_name || data.version || HOMURA_VERSION;
      const updateAvailable = isNewerVersion(latestTag, HOMURA_VERSION);
      return {
        status: updateAvailable ? "update-available" : "up-to-date",
        currentVersion: HOMURA_VERSION,
        latestVersion: latestTag,
        releaseNotes: (data.body || "").slice(0, 600),
        downloadUrl: data.html_url || "",
        message: updateAvailable
          ? `New portable release ${latestTag} available (download only when you choose).`
          : `Up to date on Homura ${HOMURA_VERSION}.`,
      };
    } catch (err) {
      return {
        status: "error",
        currentVersion: HOMURA_VERSION,
        message: `Manual update check unreachable (${err?.message || "offline"}).`,
      };
    }
  },
};
