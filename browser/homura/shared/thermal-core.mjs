/**
 * Pure Thermal Tab Lifecycle state machine ("Ember" -> "Smolder" -> "Ash")
 * with Streaming Shield exemptions and Extinguish sweep planning.
 */

export const THERMAL_STATES = Object.freeze({
  EMBER: "ember",
  SMOLDER: "smolder",
  ASH: "ash",
});

export const DEFAULT_THERMAL_CONFIG = Object.freeze({
  smolderAfterMs: 2 * 60 * 1000,
  ashAfterMs: 10 * 60 * 1000,
  streamingShield: true,
  ramCeilingMb: 2048,
});

/**
 * Determine whether a tab is protected by Homura's Streaming Shield or user pin.
 * @param {{active?: boolean, pinned?: boolean, audioPlaying?: boolean, videoPlaying?: boolean, drmActive?: boolean, webrtcActive?: boolean, userShielded?: boolean}} tab
 * @param {{streamingShield?: boolean}} [config]
 * @returns {boolean}
 */
export function isTabShielded(tab, config = DEFAULT_THERMAL_CONFIG) {
  if (!tab) return false;
  if (tab.active || tab.pinned || tab.userShielded) return true;
  if (config.streamingShield === false) return false;
  return Boolean(tab.audioPlaying || tab.videoPlaying || tab.drmActive || tab.webrtcActive);
}

/**
 * Compute the target thermal state for a single tab at timestamp `nowMs`.
 * @param {{active?: boolean, discarded?: boolean, manualAsh?: boolean, lastActiveAt?: number, pinned?: boolean, audioPlaying?: boolean, videoPlaying?: boolean, drmActive?: boolean, webrtcActive?: boolean, userShielded?: boolean}} tab
 * @param {number} nowMs
 * @param {Partial<typeof DEFAULT_THERMAL_CONFIG>} [config]
 * @returns {"ember"|"smolder"|"ash"}
 */
export function evaluateTabThermalState(tab, nowMs, config = {}) {
  const cfg = { ...DEFAULT_THERMAL_CONFIG, ...config };
  if (tab.manualAsh || tab.discarded) {
    return THERMAL_STATES.ASH;
  }
  if (isTabShielded(tab, cfg)) {
    return THERMAL_STATES.EMBER;
  }
  const idleMs = Math.max(0, nowMs - (Number(tab.lastActiveAt) || nowMs));
  if (idleMs >= cfg.ashAfterMs) {
    return THERMAL_STATES.ASH;
  }
  if (idleMs >= cfg.smolderAfterMs) {
    return THERMAL_STATES.SMOLDER;
  }
  return THERMAL_STATES.EMBER;
}

/**
 * Plan a 1-click "Extinguish" sweep: returns tab IDs to demote to Smolder or Ash,
 * preserving active and Streaming-Shielded tabs.
 * @param {Array<{id: string, memoryBytes?: number, active?: boolean, discarded?: boolean, pinned?: boolean, audioPlaying?: boolean, videoPlaying?: boolean, drmActive?: boolean, webrtcActive?: boolean, userShielded?: boolean, lastActiveAt?: number}>} tabs
 * @param {{discardThresholdMb?: number}} [options]
 * @returns {{toAsh: string[], toSmolder: string[], protectedIds: string[]}}
 */
export function planExtinguishSweep(tabs, options = {}) {
  const discardThresholdBytes = (options.discardThresholdMb ?? 80) * 1024 * 1024;
  const toAsh = [];
  const toSmolder = [];
  const protectedIds = [];

  for (const tab of tabs) {
    if (tab.discarded) continue;
    if (isTabShielded(tab, DEFAULT_THERMAL_CONFIG)) {
      protectedIds.push(tab.id);
      continue;
    }
    if ((Number(tab.memoryBytes) || 0) >= discardThresholdBytes) {
      toAsh.push(tab.id);
    } else {
      toSmolder.push(tab.id);
    }
  }

  return { toAsh, toSmolder, protectedIds };
}

/**
 * Select oldest eligible unshielded tabs to put into Ash sleep when total RAM
 * exceeds the user's configured ceiling.
 * @param {Array<{id: string, memoryBytes: number, lastActiveAt: number, active?: boolean, discarded?: boolean, pinned?: boolean, audioPlaying?: boolean, videoPlaying?: boolean, drmActive?: boolean, webrtcActive?: boolean, userShielded?: boolean}>} tabs
 * @param {number} totalBytes
 * @param {number} ceilingMb
 * @returns {string[]}
 */
export function planCeilingEvictions(tabs, totalBytes, ceilingMb) {
  const ceilingBytes = Math.max(256, Number(ceilingMb) || 2048) * 1024 * 1024;
  if (totalBytes <= ceilingBytes) return [];

  const candidates = tabs
    .filter((t) => !t.discarded && !isTabShielded(t, DEFAULT_THERMAL_CONFIG))
    .sort((a, b) => (a.lastActiveAt || 0) - (b.lastActiveAt || 0));

  const victims = [];
  let projected = totalBytes;
  for (const tab of candidates) {
    if (projected <= ceilingBytes) break;
    victims.push(tab.id);
    projected -= Math.max(0, Number(tab.memoryBytes) || 0);
  }
  return victims;
}
