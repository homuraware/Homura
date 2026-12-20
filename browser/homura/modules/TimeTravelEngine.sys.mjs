/**
 * TimeTravelEngine.sys.mjs — Main-process Wayback Machine navigation router,
 * snapshot resolver, and per-session live bypass controller for Homura Time Travel.
 */

import {
  buildTimeTravelFallbackUrl,
  buildWaybackUrl,
  formatWaybackTimestamp,
  normalizeDateStr,
  normalizeHostToken,
  normalizeTimeStr,
  parseWaybackTimestamp,
  parseWaybackUrl,
  shouldInterceptTimeTravel,
} from "resource://homura/shared/time-travel-core.mjs";

const PREF_ENABLED = "homura.timeTravel.enabled";
const PREF_DATE = "homura.timeTravel.targetDate";
const PREF_TIME = "homura.timeTravel.targetTime";
const PREF_HIDE_URL = "homura.timeTravel.hideArchiveUrl";
const PREF_STRIP_BANNER = "homura.timeTravel.stripBanner";
const PREF_BYPASS_SEARCHES = "homura.timeTravel.bypassSearches";

let started = false;
const SESSION_BYPASS_HOSTS = new Set();
const FALLBACK_COOLDOWN = new Map();

function readState() {
  const targetDate = normalizeDateStr(Services.prefs.getStringPref(PREF_DATE, "2012-06-15"));
  const targetTime = normalizeTimeStr(Services.prefs.getStringPref(PREF_TIME, "12:00"));
  const targetTs = formatWaybackTimestamp(targetDate, targetTime);
  const parsedTs = parseWaybackTimestamp(targetTs);
  return {
    enabled: Services.prefs.getBoolPref(PREF_ENABLED, false),
    targetDate,
    targetTime,
    targetTs,
    targetLabel: parsedTs.label || targetDate,
    hideArchiveUrl: Services.prefs.getBoolPref(PREF_HIDE_URL, true),
    stripBanner: Services.prefs.getBoolPref(PREF_STRIP_BANNER, true),
    bypassSearches: Services.prefs.getBoolPref(PREF_BYPASS_SEARCHES, true),
    bypassHosts: Array.from(SESSION_BYPASS_HOSTS),
  };
}

function openUrlInBrowser(browser, spec) {
  if (!browser || !spec) return;
  try {
    const uri = Services.io.newURI(spec);
    browser.loadURI(uri, {
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
      loadFlags: Ci.nsIWebNavigation.LOAD_FLAGS_REPLACE_HISTORY,
    });
  } catch (err) {
    Cu.reportError(err);
  }
}

async function fetchJsonOmit(url, timeoutMs = 4500) {
  try {
    const resp = await fetch(url, {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

export async function lookupClosestSnapshots(originalUrl, targetTs) {
  const cleanOriginal = parseWaybackUrl(originalUrl).originalUrl || originalUrl;
  const out = {
    originalUrl: cleanOriginal,
    closestUrl: "",
    closestTs: "",
    closestLabel: "",
    earliestUrl: "",
    earliestTs: "",
    earliestLabel: "",
  };
  if (!cleanOriginal || !/^https?:\/\//i.test(cleanOriginal)) return out;

  const availUrl = `https://archive.org/wayback/available?url=${encodeURIComponent(cleanOriginal)}&timestamp=${encodeURIComponent(targetTs)}`;
  const cdxUrl = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(cleanOriginal)}&output=json&limit=1&filter=statuscode:200&collapse=timestamp:6`;

  const [avail, cdx] = await Promise.all([fetchJsonOmit(availUrl, 4500), fetchJsonOmit(cdxUrl, 4500)]);

  const snap = avail?.archived_snapshots?.closest;
  if (snap?.available && snap?.url) {
    out.closestTs = String(snap.timestamp || "");
    out.closestUrl = buildWaybackUrl(cleanOriginal, out.closestTs);
    out.closestLabel = parseWaybackTimestamp(out.closestTs).label;
  }

  if (Array.isArray(cdx) && cdx.length > 1 && Array.isArray(cdx[0]) && Array.isArray(cdx[1])) {
    const tsIdx = cdx[0].indexOf("timestamp");
    const firstTs = tsIdx >= 0 ? String(cdx[1][tsIdx] || "") : "";
    if (firstTs) {
      out.earliestTs = firstTs;
      out.earliestUrl = buildWaybackUrl(cleanOriginal, firstTs);
      out.earliestLabel = parseWaybackTimestamp(firstTs).label;
    }
  }
  return out;
}

function handleMissResponse(browser, waybackSpec, reason = "not_archived") {
  if (!browser) return;
  const parsed = parseWaybackUrl(waybackSpec);
  if (!parsed.isWayback || !parsed.originalUrl) return;

  const dedupeKey = `${parsed.originalUrl}|${parsed.snapshotTs}`;
  const prev = FALLBACK_COOLDOWN.get(dedupeKey) || 0;
  if (Date.now() - prev < 2500) return;
  FALLBACK_COOLDOWN.set(dedupeKey, Date.now());

  const state = readState();
  // Jump asynchronously after checking closest/earliest metadata so UI renders immediately on return
  Promise.resolve()
    .then(async () => {
      const resolved = await lookupClosestSnapshots(parsed.originalUrl, state.targetTs);
      const fallbackSpec = buildTimeTravelFallbackUrl({
        originalUrl: parsed.originalUrl,
        targetDate: state.targetDate,
        targetTime: state.targetTime,
        targetTs: state.targetTs,
        closestUrl: resolved.closestUrl,
        closestTs: resolved.closestTs,
        closestLabel: resolved.closestLabel,
        earliestUrl: resolved.earliestUrl,
        earliestTs: resolved.earliestTs,
        earliestLabel: resolved.earliestLabel,
        reason,
      });
      openUrlInBrowser(browser, fallbackSpec);
    })
    .catch((err) => Cu.reportError(err));
}

const channelObserver = {
  observe(subject, topic) {
    let channel;
    try {
      channel = subject.QueryInterface(Ci.nsIHttpChannel);
    } catch {
      return;
    }
    if (!channel?.loadInfo) return;
    if (channel.loadInfo.externalContentPolicyType !== Ci.nsIContentPolicy.TYPE_DOCUMENT) {
      return;
    }

    const spec = channel.URI?.spec || "";
    const state = readState();

    if (topic === "http-on-modify-request") {
      if (state.enabled && channel.requestMethod === "GET" && shouldInterceptTimeTravel(spec, state)) {
        const archiveUrl = buildWaybackUrl(spec, state.targetTs);
        if (archiveUrl) {
          try {
            channel.loadFlags |= Ci.nsIRequest.LOAD_ANONYMOUS;
            channel.redirectTo(Services.io.newURI(archiveUrl));
          } catch (err) {
            Cu.reportError(err);
          }
        }
      } else if (/^https?:\/\/web\.archive\.org\/web\//i.test(spec)) {
        // Keep Wayback requests clean of tracking cookies/referers
        channel.loadFlags |= Ci.nsIRequest.LOAD_ANONYMOUS;
      }
      return;
    }

    if (topic === "http-on-examine-response") {
      if (!state.enabled) return;
      const parsed = parseWaybackUrl(spec);
      if (!parsed.isWayback) return;

      const status = channel.responseStatus || 0;
      if (status === 404 || status === 410 || status === 502 || status === 503) {
        const browser = channel.loadInfo.browsingContext?.top?.embedderElement;
        if (browser) {
          try {
            channel.cancel(Cr.NS_BINDING_ABORTED);
          } catch {
            // ignore cancel timing error
          }
          handleMissResponse(browser, spec, `http_${status}`);
        }
      }
    }
  },
};

export const TimeTravelEngine = {
  ensureStarted() {
    if (started) return;
    started = true;
    Services.obs.addObserver(channelObserver, "http-on-modify-request", false);
    Services.obs.addObserver(channelObserver, "http-on-examine-response", false);
  },

  getState() {
    return readState();
  },

  setEnabled(enabled, win = null) {
    this.ensureStarted();
    const next = Boolean(enabled);
    Services.prefs.setBoolPref(PREF_ENABLED, next);
    const activeBrowser = win?.gBrowser?.selectedBrowser;
    const curSpec = activeBrowser?.currentURI?.spec || "";

    if (next) {
      const state = readState();
      if (shouldInterceptTimeTravel(curSpec, state)) {
        const wayback = buildWaybackUrl(curSpec, state.targetTs);
        if (wayback) openUrlInBrowser(activeBrowser, wayback);
      }
    } else {
      const parsed = parseWaybackUrl(curSpec);
      if (parsed.isWayback && parsed.originalUrl) {
        openUrlInBrowser(activeBrowser, parsed.originalUrl);
      }
    }
    return readState();
  },

  setDateTime(dateStr, timeStr, win = null) {
    this.ensureStarted();
    const cleanDate = normalizeDateStr(dateStr);
    const cleanTime = normalizeTimeStr(timeStr);
    Services.prefs.setStringPref(PREF_DATE, cleanDate);
    Services.prefs.setStringPref(PREF_TIME, cleanTime);

    const state = readState();
    const activeBrowser = win?.gBrowser?.selectedBrowser;
    const curSpec = activeBrowser?.currentURI?.spec || "";
    if (state.enabled && activeBrowser && /^https?:/i.test(curSpec)) {
      const parsed = parseWaybackUrl(curSpec);
      const target = parsed.isWayback ? parsed.originalUrl : curSpec;
      if (shouldInterceptTimeTravel(target, state)) {
        const archiveUrl = buildWaybackUrl(target, state.targetTs);
        if (archiveUrl) openUrlInBrowser(activeBrowser, archiveUrl);
      }
    }
    return readState();
  },

  toggleBypassHost(urlOrHost, win = null, navigateNow = true) {
    const token = normalizeHostToken(urlOrHost);
    if (!token) return readState();
    let bypassed = false;
    if (SESSION_BYPASS_HOSTS.has(token)) {
      SESSION_BYPASS_HOSTS.delete(token);
      bypassed = false;
    } else {
      SESSION_BYPASS_HOSTS.add(token);
      bypassed = true;
    }

    const activeBrowser = win?.gBrowser?.selectedBrowser;
    const curSpec = activeBrowser?.currentURI?.spec || "";
    if (navigateNow && activeBrowser) {
      const parsed = parseWaybackUrl(curSpec);
      if (bypassed && parsed.isWayback && parsed.originalUrl) {
        openUrlInBrowser(activeBrowser, parsed.originalUrl);
      } else if (!bypassed && readState().enabled && /^https?:/i.test(curSpec) && !parsed.isWayback) {
        const archiveUrl = buildWaybackUrl(curSpec, readState().targetTs);
        if (archiveUrl) openUrlInBrowser(activeBrowser, archiveUrl);
      }
    }
    return { ...readState(), bypassed };
  },

  bypassAndLoadLive(originalUrl, browser = null) {
    const token = normalizeHostToken(originalUrl);
    if (token) SESSION_BYPASS_HOSTS.add(token);
    if (browser && originalUrl) {
      openUrlInBrowser(browser, originalUrl);
    }
  },

  reportSoftArchiveMiss(browser, waybackSpec) {
    handleMissResponse(browser, waybackSpec, "not_archived");
  },

  setBooleanPref(key, value) {
    const map = {
      hideArchiveUrl: PREF_HIDE_URL,
      stripBanner: PREF_STRIP_BANNER,
      bypassSearches: PREF_BYPASS_SEARCHES,
    };
    const pref = map[key];
    if (pref) Services.prefs.setBoolPref(pref, Boolean(value));
    return readState();
  },

  lookupClosestSnapshots,
};
