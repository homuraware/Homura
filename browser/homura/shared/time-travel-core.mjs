/**
 * Pure core helpers for Homura Time Travel:
 * Wayback Machine URL construction/parsing, top-bar URL masking, search-query
 * bypass rules, and archive fallback serialization.
 */

export const ERA_PRESETS = Object.freeze([
  { id: "1999", label: "1999", date: "1999-10-15", time: "12:00" },
  { id: "2004", label: "2004", date: "2004-06-15", time: "12:00" },
  { id: "2008", label: "2008", date: "2008-09-10", time: "12:00" },
  { id: "2012", label: "2012", date: "2012-06-15", time: "12:00" },
  { id: "2016", label: "2016", date: "2016-05-15", time: "12:00" },
  { id: "2020", label: "2020", date: "2020-03-15", time: "12:00" },
]);

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WAYBACK_URL_RE = /^https?:\/\/web\.archive\.org\/web\/(\d{4,14})([a-z_*]{0,6})\/(.+)$/i;

function pad2(n) {
  return String(n).padStart(2, "0");
}

function isPrivateOrLocalHost(hostname) {
  const h = String(hostname || "").trim().toLowerCase();
  if (!h) return true;
  if (
    h === "localhost" ||
    h === "::1" ||
    h === "[::1]" ||
    h.endsWith(".local") ||
    h.endsWith(".localhost") ||
    h.endsWith(".internal")
  ) {
    return true;
  }
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  const m172 = h.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

export function normalizeDateStr(dateStr) {
  const raw = String(dateStr || "").trim();
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "2012-06-15";
  let year = Math.max(1996, Math.min(2099, Number(m[1])));
  let month = Math.max(1, Math.min(12, Number(m[2])));
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  let day = Math.max(1, Math.min(maxDay, Number(m[3])));
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

export function normalizeTimeStr(timeStr) {
  const raw = String(timeStr || "").trim();
  const m = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return "12:00";
  const hh = Math.max(0, Math.min(23, Number(m[1])));
  const mm = Math.max(0, Math.min(59, Number(m[2])));
  return `${pad2(hh)}:${pad2(mm)}`;
}

/**
 * Convert user-selected date (YYYY-MM-DD) & time (HH:MM) to Wayback UTC timestamp (YYYYMMDDHHmmss).
 */
export function formatWaybackTimestamp(dateStr, timeStr = "12:00", opts = {}) {
  const d = normalizeDateStr(dateStr);
  const t = normalizeTimeStr(timeStr);
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = t.split(":").map(Number);

  if (opts.useUtc) {
    return `${String(y).padStart(4, "0")}${pad2(m)}${pad2(day)}${pad2(hh)}${pad2(mm)}00`;
  }
  const dt = new Date(y, m - 1, day, hh, mm, 0);
  if (!Number.isFinite(dt.getTime())) {
    return `${String(y).padStart(4, "0")}${pad2(m)}${pad2(day)}${pad2(hh)}${pad2(mm)}00`;
  }
  return (
    String(dt.getUTCFullYear()).padStart(4, "0") +
    pad2(dt.getUTCMonth() + 1) +
    pad2(dt.getUTCDate()) +
    pad2(dt.getUTCHours()) +
    pad2(dt.getUTCMinutes()) +
    "00"
  );
}

/**
 * Parse a 4..14-digit Wayback timestamp into human-readable date/time parts.
 */
export function parseWaybackTimestamp(ts) {
  const clean = String(ts || "").replace(/\D/g, "");
  if (clean.length < 4) {
    return { valid: false, timestamp: "", isoDate: "", label: "", fullLabel: "" };
  }
  const y = Number(clean.slice(0, 4)) || 2012;
  const m = Math.max(1, Math.min(12, Number(clean.slice(4, 6)) || 1));
  const d = Math.max(1, Math.min(31, Number(clean.slice(6, 8)) || 1));
  const hh = Math.max(0, Math.min(23, Number(clean.slice(8, 10)) || 0));
  const mm = Math.max(0, Math.min(59, Number(clean.slice(10, 12)) || 0));
  const mon = MONTHS_SHORT[m - 1] || "Jan";
  const label = `${mon} ${d}, ${y}`;
  const fullLabel = clean.length >= 12 ? `${label} · ${pad2(hh)}:${pad2(mm)} UTC` : label;
  return {
    valid: true,
    timestamp: clean.padEnd(14, "0").slice(0, 14),
    isoDate: `${String(y).padStart(4, "0")}-${pad2(m)}-${pad2(d)}`,
    label,
    fullLabel,
  };
}

function normalizeArchivedInnerUrl(rawTarget) {
  let target = String(rawTarget || "").trim();
  if (!target) return "";
  if (target.startsWith("//")) {
    target = `https:${target}`;
  } else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) {
    target = `https://${target}`;
  }
  try {
    const parsed = new URL(target);
    if ((parsed.protocol === "http:" && parsed.port === "80") || (parsed.protocol === "https:" && parsed.port === "443")) {
      parsed.port = "";
    }
    return parsed.href;
  } catch {
    return target;
  }
}

/**
 * Unwrap a web.archive.org/web/<ts>/<url> link into its original site URL and snapshot info.
 */
export function parseWaybackUrl(spec) {
  const raw = String(spec || "").trim();
  const match = raw.match(WAYBACK_URL_RE);
  if (!match) {
    return {
      isWayback: false,
      snapshotTs: "",
      modifier: "",
      snapshotLabel: "",
      snapshotFullLabel: "",
      originalUrl: raw,
    };
  }
  const tsInfo = parseWaybackTimestamp(match[1]);
  // Handle nested wayback references defensively if an archived page re-linked another archive URL
  let inner = normalizeArchivedInnerUrl(match[3]);
  const nested = inner.match(WAYBACK_URL_RE);
  if (nested) {
    inner = normalizeArchivedInnerUrl(nested[3]);
  }
  return {
    isWayback: true,
    snapshotTs: match[1],
    modifier: String(match[2] || ""),
    snapshotLabel: tsInfo.label,
    snapshotFullLabel: tsInfo.fullLabel,
    originalUrl: inner,
  };
}

export function buildWaybackUrl(targetUrl, timestamp, modifier = "") {
  const parsed = parseWaybackUrl(targetUrl);
  const cleanTarget = normalizeArchivedInnerUrl(parsed.isWayback ? parsed.originalUrl : targetUrl);
  if (!cleanTarget || !/^https?:\/\//i.test(cleanTarget)) return "";
  const cleanTs = String(timestamp || "20120615120000").replace(/\D/g, "").slice(0, 14) || "20120615120000";
  const mod = String(modifier || "").replace(/[^a-z_*]/gi, "");
  return `https://web.archive.org/web/${cleanTs}${mod}/${cleanTarget}`;
}

/**
 * Detect active search result URLs so searches stay in the present when bypassSearches is on.
 */
export function isSearchQueryUrl(spec) {
  let parsed;
  try {
    parsed = new URL(String(spec || ""));
  } catch {
    return false;
  }
  if (!/^https?:$/i.test(parsed.protocol)) return false;
  const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
  const path = parsed.pathname.toLowerCase();
  const sp = parsed.searchParams;

  if (host === "startpage.com" && (path.includes("/search") || sp.has("query") || sp.has("q"))) return true;
  if ((host === "duckduckgo.com" || host === "html.duckduckgo.com" || host === "lite.duckduckgo.com") && sp.has("q")) return true;
  if (host.startsWith("google.") && path.startsWith("/search") && sp.has("q")) return true;
  if (host === "bing.com" && path.startsWith("/search") && sp.has("q")) return true;
  if (host === "search.brave.com" && path.startsWith("/search") && sp.has("q")) return true;
  if (host === "qwant.com" && sp.has("q")) return true;
  if (host === "kagi.com" && path.startsWith("/search") && sp.has("q")) return true;
  return false;
}

export function normalizeHostToken(urlOrHost) {
  const raw = String(urlOrHost || "").trim();
  if (!raw) return "";
  try {
    const parsed = raw.includes("://") ? new URL(raw) : new URL(`https://${raw}`);
    return parsed.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return raw.replace(/^www\./i, "").toLowerCase();
  }
}

export function shouldInterceptTimeTravel(spec, opts = {}) {
  if (!opts.enabled) return false;
  let parsed;
  try {
    parsed = new URL(String(spec || "").trim());
  } catch {
    return false;
  }
  if (!/^https?:$/i.test(parsed.protocol)) return false;

  const host = parsed.hostname.toLowerCase();
  if (host === "archive.org" || host.endsWith(".archive.org")) return false;
  if (isPrivateOrLocalHost(host)) return false;

  if (opts.bypassSearches !== false && isSearchQueryUrl(parsed.href)) {
    return false;
  }

  const bypassHosts = Array.isArray(opts.bypassHosts) ? opts.bypassHosts : [];
  const normHost = host.replace(/^www\./, "");
  if (bypassHosts.some((entry) => normalizeHostToken(entry) === normHost)) {
    return false;
  }
  return true;
}

/**
 * Mask Wayback archive prefix in the browser top URL bar while preserving clean URL structure.
 */
export function maskWaybackUrlForDisplay(spec, opts = {}) {
  const hideArchiveUrl = opts.hideArchiveUrl !== false;
  const info = parseWaybackUrl(spec);
  if (!info.isWayback) {
    return {
      masked: false,
      displayUrl: String(spec || ""),
      fullOriginalUrl: String(spec || ""),
      snapshotTs: "",
      snapshotLabel: "",
      snapshotFullLabel: "",
    };
  }
  if (!hideArchiveUrl) {
    return {
      masked: false,
      displayUrl: String(spec || ""),
      fullOriginalUrl: info.originalUrl,
      snapshotTs: info.snapshotTs,
      snapshotLabel: info.snapshotLabel,
      snapshotFullLabel: info.snapshotFullLabel,
    };
  }

  let displayUrl = info.originalUrl;
  if (opts.trimProtocol !== false) {
    try {
      const parsed = new URL(info.originalUrl);
      const isRoot = (parsed.pathname === "/" || parsed.pathname === "") && !parsed.search && !parsed.hash;
      const suffix = isRoot ? "" : `${parsed.pathname}${parsed.search}${parsed.hash}`;
      displayUrl = `${parsed.host}${suffix}`;
    } catch {
      displayUrl = info.originalUrl.replace(/^https?:\/\//i, "").replace(/\/$/, "");
    }
  }

  return {
    masked: true,
    displayUrl,
    fullOriginalUrl: info.originalUrl,
    snapshotTs: info.snapshotTs,
    snapshotLabel: info.snapshotLabel,
    snapshotFullLabel: info.snapshotFullLabel,
  };
}

export function buildTimeTravelFallbackUrl(payload = {}) {
  const cleanPayload = {
    originalUrl: String(payload.originalUrl || ""),
    targetDate: String(payload.targetDate || ""),
    targetTime: String(payload.targetTime || ""),
    targetTs: String(payload.targetTs || ""),
    closestUrl: String(payload.closestUrl || ""),
    closestTs: String(payload.closestTs || ""),
    closestLabel: String(payload.closestLabel || ""),
    earliestUrl: String(payload.earliestUrl || ""),
    earliestTs: String(payload.earliestTs || ""),
    earliestLabel: String(payload.earliestLabel || ""),
    reason: String(payload.reason || "not_archived"),
  };
  return `about:timetravel?data=${encodeURIComponent(JSON.stringify(cleanPayload))}`;
}

export function parseTimeTravelFallbackUrl(spec) {
  const raw = String(spec || "");
  const qIdx = raw.indexOf("?data=");
  if (!raw.startsWith("about:timetravel") || qIdx === -1) return null;
  try {
    return JSON.parse(decodeURIComponent(raw.slice(qIdx + 6)));
  } catch {
    return null;
  }
}
