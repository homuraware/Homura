/**
 * telemetry-core.mjs — Pure helpers for Homura's bottom status bar,
 * real-time transfer rate formatting, TLS badge classification, and
 * connection stall detection (shared by Chrome UI and unit tests).
 */

export const DEFAULT_STALL_THRESHOLD_MS = 4000;

export function formatTransferRate(bytesPerSec) {
  const rate = Math.max(0, Number(bytesPerSec) || 0);
  if (rate <= 0) return "0 B/s";
  if (rate < 1024) return `${Math.round(rate)} B/s`;
  if (rate < 1024 * 1024) return `${(rate / 1024).toFixed(rate < 10 * 1024 ? 1 : 0)} KB/s`;
  return `${(rate / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function computeSmoothedRate(prevBytes, nextBytes, elapsedMs, prevRate = 0) {
  const dtSec = Math.max(0.05, (Number(elapsedMs) || 0) / 1000);
  const delta = Math.max(0, (Number(nextBytes) || 0) - (Number(prevBytes) || 0));
  const instant = delta / dtSec;
  if (!Number.isFinite(prevRate) || prevRate <= 0) return instant;
  return prevRate * 0.45 + instant * 0.55;
}

/**
 * Determine tab / navbar flame throbber phase:
 *  - "idle": request complete
 *  - "stalled": active request has made zero byte progress for >= stalledThresholdMs
 *  - "transferring": receiving bytes actively
 *  - "negotiating": DNS lookup / TCP / TLS handshake prior to body transfer
 */
export function classifyConnectionPhase({
  busy = false,
  progress = false,
  lastActivityAt = 0,
  now = 0,
  stalledThresholdMs = DEFAULT_STALL_THRESHOLD_MS,
} = {}) {
  if (!busy) return "idle";
  if (lastActivityAt > 0 && now - lastActivityAt >= stalledThresholdMs) {
    return "stalled";
  }
  return progress ? "transferring" : "negotiating";
}

/**
 * Map Gecko nsIWebProgressListener security flags + URI into a clean badge.
 * State flags match Ci.nsIWebProgressListener:
 *  STATE_IS_INSECURE = 0x1, STATE_IS_BROKEN = 0x2, STATE_IS_SECURE = 0x4.
 */
export function classifySecurityBadge(stateFlags = 0, uriSpec = "") {
  const spec = String(uriSpec || "").trim().toLowerCase();
  if (!spec || spec === "about:blank" || /^(?:about|chrome|resource|moz-extension|view-source|file|data|blob):/.test(spec)) {
    return { label: "Internal", tone: "internal" };
  }
  const flags = Number(stateFlags) || 0;
  const STATE_IS_BROKEN = 0x2;
  const STATE_IS_SECURE = 0x4;
  if ((flags & STATE_IS_SECURE) !== 0 && (flags & STATE_IS_BROKEN) === 0) {
    return { label: "HTTPS TLS", tone: "secure" };
  }
  if ((flags & STATE_IS_BROKEN) !== 0) {
    return { label: "Mixed / Weak", tone: "warn" };
  }
  if (spec.startsWith("https://")) {
    return { label: "HTTPS", tone: "secure" };
  }
  return { label: "HTTP", tone: "insecure" };
}

export function formatTelemetryStatusUrl(rawUrl, fallbackStatus = "Ready") {
  const clean = String(rawUrl || "")
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .trim();
  if (clean) return clean;
  const fb = String(fallbackStatus || "").trim();
  return fb || "Ready";
}
