/**
 * Pure cross-environment memory attribution, formatting, and thermal heat-tier
 * helpers shared by Gecko chrome modules, the UI preview, and unit tests.
 */

export const DEFAULT_HEAT_THRESHOLDS_MB = Object.freeze({
  warm: 100,
  hot: 300,
  critical: 650,
});

export const RAM_BADGE_DISPLAY_MODES = Object.freeze(["flame", "flame-hover", "hybrid", "number"]);

/**
 * Normalize a tab RAM badge display mode preference into a supported preset.
 * @param {string} mode
 * @returns {"flame"|"flame-hover"|"hybrid"|"number"}
 */
export function normalizeRamBadgeDisplayMode(mode) {
  const clean = String(mode || "").trim().toLowerCase();
  return RAM_BADGE_DISPLAY_MODES.includes(clean) ? clean : "flame";
}

/**
 * Format memory bytes into compact ("48M", "1.2G") or explicit ("48 MB") form.
 * @param {number} bytes
 * @param {"compact"|"explicit"} [unitMode="compact"]
 * @param {boolean} [isShared=false]
 * @returns {string}
 */
export function formatMemoryLabel(bytes, unitMode = "compact", isShared = false) {
  const safeBytes = Math.max(0, Number(bytes) || 0);
  if (safeBytes === 0) {
    return unitMode === "explicit" ? "0 MB" : "0M";
  }
  const mb = safeBytes / (1024 * 1024);
  const prefix = isShared ? "~" : "";

  if (mb >= 1024) {
    const gb = (mb / 1024).toFixed(1);
    return unitMode === "explicit" ? `${prefix}${gb} GB` : `${prefix}${gb}G`;
  }
  const roundedMb = Math.max(1, Math.round(mb));
  return unitMode === "explicit" ? `${prefix}${roundedMb} MB` : `${prefix}${roundedMb}M`;
}

/**
 * Classify a tab's memory footprint and thermal state into a CSS heat tier.
 * @param {number} bytes
 * @param {"ember"|"smolder"|"ash"} thermalState
 * @param {{warm: number, hot: number, critical: number}} [thresholds]
 * @returns {"ash"|"cool"|"warm"|"hot"|"critical"}
 */
export function classifyRamHeatTier(bytes, thermalState, thresholds = DEFAULT_HEAT_THRESHOLDS_MB) {
  if (thermalState === "ash" || bytes <= 0) {
    return "ash";
  }
  const mb = bytes / (1024 * 1024);
  if (mb >= thresholds.critical) return "critical";
  if (mb >= thresholds.hot) return "hot";
  if (mb >= thresholds.warm) return "warm";
  return "cool";
}

/**
 * Attribute child process memory across open tabs cleanly.
 * Dedicated processes yield exact bytes; shared content processes distribute
 * proportionally using tab weight hints while preserving shared process metadata.
 *
 * @param {Array<{id: string, discarded?: boolean, thermalState?: string, weightHint?: number}>} tabs
 * @param {Array<{pid: number, memoryBytes: number, tabIds: string[], domBytes?: number, jsBytes?: number, mediaBytes?: number}>} processes
 * @returns {Map<string, {bytes: number, shared: boolean, sharedCount: number, processBytes: number, pid: number|null, breakdown: {dom: number, js: number, media: number}}>}
 */
export function attributeProcessMemory(tabs, processes) {
  const result = new Map();
  const tabById = new Map(tabs.map((t) => [t.id, t]));

  for (const tab of tabs) {
    result.set(tab.id, {
      bytes: 0,
      shared: false,
      sharedCount: 0,
      processBytes: 0,
      pid: null,
      breakdown: { dom: 0, js: 0, media: 0 },
    });
  }

  for (const proc of processes) {
    const activeIds = (proc.tabIds || []).filter((id) => {
      const tab = tabById.get(id);
      return tab && !tab.discarded && tab.thermalState !== "ash";
    });
    if (activeIds.length === 0) continue;

    const procBytes = Math.max(0, Number(proc.memoryBytes) || 0);
    const shared = activeIds.length > 1;
    const weights = activeIds.map((id) => Math.max(0.25, Number(tabById.get(id)?.weightHint) || 1));
    const totalWeight = weights.reduce((acc, w) => acc + w, 0);

    const baseDom = Number(proc.domBytes ?? Math.round(procBytes * 0.28));
    const baseJs = Number(proc.jsBytes ?? Math.round(procBytes * 0.44));
    const baseMedia = Number(proc.mediaBytes ?? Math.max(0, procBytes - baseDom - baseJs));

    activeIds.forEach((id, idx) => {
      const share = weights[idx] / totalWeight;
      const bytes = Math.round(procBytes * share);
      result.set(id, {
        bytes,
        shared,
        sharedCount: activeIds.length,
        processBytes: procBytes,
        pid: proc.pid ?? null,
        breakdown: {
          dom: Math.round(baseDom * share),
          js: Math.round(baseJs * share),
          media: Math.round(baseMedia * share),
        },
      });
    });
  }

  return result;
}
