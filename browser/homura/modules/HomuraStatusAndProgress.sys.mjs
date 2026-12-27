/**
 * HomuraStatusAndProgress.sys.mjs — Manages:
 *  1. Split Stop / Reload buttons + Connection-aware Flame Throbbers (DNS/TLS vs Transfer vs Stall)
 *  2. Persistent 24px Bottom Status & Live Telemetry Bar (#homura-status-bar)
 */

import {
  classifyConnectionPhase,
  classifySecurityBadge,
  computeSmoothedRate,
  formatTelemetryStatusUrl,
  formatTransferRate,
} from "resource://homura/shared/telemetry-core.mjs";
import { parseWaybackUrl } from "resource://homura/shared/time-travel-core.mjs";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
const PREF_SPLIT_STOP_RELOAD = "homura.ui.splitStopReload";
const PREF_STATUS_BAR = "homura.ui.statusBar.enabled";

const WINDOW_STATE = new WeakMap();
const monotonicNow = () =>
  typeof ChromeUtils !== "undefined" && typeof ChromeUtils.now === "function"
    ? ChromeUtils.now()
    : Date.now();

function makeFlameSvg(doc) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const p = doc.createElementNS(SVG_NS, "path");
  p.setAttribute(
    "d",
    "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"
  );
  svg.appendChild(p);
  return svg;
}

function getBrowserState(state, browser) {
  if (!browser) return null;
  let info = state.tabProgress.get(browser);
  if (!info) {
    info = {
      busy: false,
      progress: false,
      bytes: 0,
      lastProgressAt: 0,
      lastActivityAt: 0,
      rateBps: 0,
      statusText: "",
      securityState: 0,
      uriSpec: browser.currentURI?.spec || "",
    };
    state.tabProgress.set(browser, info);
  }
  return info;
}

function formatHoverLinkForBar(rawUrl) {
  const url = String(rawUrl || "").trim();
  if (!url) return "";
  if (Services.prefs.getBoolPref("homura.timeTravel.hideArchiveUrl", true)) {
    const parsed = parseWaybackUrl(url);
    if (parsed?.isWayback && parsed?.originalUrl) {
      return `${parsed.originalUrl}  [Archive ${parsed.snapshotLabel || parsed.snapshotTs}]`;
    }
  }
  return formatTelemetryStatusUrl(url);
}

function updateActiveWindowUi(win) {
  const state = WINDOW_STATE.get(win);
  if (!state || win.closed) return;

  const doc = win.document;
  const gBrowser = win.gBrowser;
  const selectedBrowser = gBrowser?.selectedBrowser;
  const selectedTab = gBrowser?.selectedTab;
  const info = getBrowserState(state, selectedBrowser);
  const now = monotonicNow();

  const phase = info
    ? classifyConnectionPhase({
        busy: info.busy,
        progress: info.progress,
        lastActivityAt: info.lastActivityAt,
        now,
      })
    : "idle";

  // Update navbar Flame Throbber
  if (state.navThrobber) {
    state.navThrobber.setAttribute("data-conn-state", phase);
    const labelMap = {
      idle: "Connection Idle — Click to reload page",
      negotiating: "Negotiating DNS / TLS handshake… (Click to stop)",
      transferring: "Transferring page data… (Click to stop)",
      stalled: "Connection stalled (no bytes received) — Click to stop or retry",
    };
    state.navThrobber.title = labelMap[phase] || labelMap.idle;
  }

  // Update selected tab attribute as well
  if (selectedTab) {
    if (phase === "idle") {
      selectedTab.removeAttribute("homura-conn-state");
    } else {
      selectedTab.setAttribute("homura-conn-state", phase);
    }
  }

  // Update bottom 24px Status & Telemetry Bar
  const bar = state.statusBar;
  if (!bar) return;

  const urlEl = state.sbUrl;
  if (urlEl) {
    if (state.hoverUrl) {
      urlEl.textContent = formatHoverLinkForBar(state.hoverUrl);
      urlEl.setAttribute("data-kind", "link");
    } else if (phase === "stalled") {
      urlEl.textContent = info?.statusText ? `Stalled — ${info.statusText}` : "Connection stalled — waiting for remote host…";
      urlEl.setAttribute("data-kind", "stalled");
    } else if (info?.busy && info?.statusText) {
      urlEl.textContent = info.statusText;
      urlEl.setAttribute("data-kind", "status");
    } else {
      urlEl.textContent = formatHoverLinkForBar(info?.uriSpec || selectedBrowser?.currentURI?.spec || "") || "Ready";
      urlEl.setAttribute("data-kind", "idle");
    }
  }

  const connEl = state.sbConn;
  if (connEl) {
    const uriSpec = info?.uriSpec || selectedBrowser?.currentURI?.spec || "";
    const secFlags = info?.securityState || selectedBrowser?.securityUI?.state || 0;
    const badge = phase === "stalled"
      ? { label: "Stalled", tone: "warn" }
      : classifySecurityBadge(secFlags, uriSpec);
    connEl.textContent = badge.label;
    connEl.setAttribute("data-tone", badge.tone);
  }

  const assetsEl = state.sbAssets;
  if (assetsEl) {
    const counts = selectedBrowser?.__homuraAssetCounts;
    if (counts) {
      assetsEl.textContent = `${counts.scripts} JS · ${counts.images} IMG`;
    } else {
      assetsEl.textContent = "0 JS · 0 IMG";
    }
  }

  const rateEl = state.sbRate;
  if (rateEl) {
    const rate = info?.busy ? info.rateBps : 0;
    rateEl.textContent = formatTransferRate(rate);
    rateEl.setAttribute("data-active", info?.busy && rate > 0 ? "true" : "false");
  }

  const shieldEl = state.sbShield;
  if (shieldEl) {
    const aiEnabled = Services.prefs.getBoolPref("homura.antiAi.enabled", true);
    const aiBlocked = Number(selectedBrowser?.getAttribute?.("homura-ai-blocked") || 0);
    const paramsStripped = Number(selectedBrowser?.getAttribute?.("homura-params-stripped") || 0);
    const total = aiBlocked + paramsStripped;
    shieldEl.textContent = !aiEnabled
      ? "Shield Off"
      : total > 0
        ? `Shield ${total}`
        : "Shield On";
    shieldEl.title = `Anti-AI: ${aiBlocked} · Trackers stripped: ${paramsStripped} (click to open Site Shield Inspector)`;
    shieldEl.setAttribute("data-active", aiEnabled ? "true" : "false");
  }
}

function ensureStallTimer(win, state) {
  const anyBusy = Array.from(win.gBrowser?.tabs || []).some((tab) => {
    const info = state.tabProgress.get(tab.linkedBrowser);
    return Boolean(info?.busy);
  });

  if (anyBusy && !state.stallTimer) {
    state.stallTimer = win.setInterval(() => {
      if (win.closed) return;
      const now = monotonicNow();
      let stillBusy = false;
      for (const tab of win.gBrowser?.tabs || []) {
        const info = state.tabProgress.get(tab.linkedBrowser);
        if (!info) continue;
        if (info.busy) {
          stillBusy = true;
          const phase = classifyConnectionPhase({
            busy: true,
            progress: info.progress,
            lastActivityAt: info.lastActivityAt,
            now,
          });
          tab.setAttribute("homura-conn-state", phase);
        } else {
          tab.removeAttribute("homura-conn-state");
        }
      }
      updateActiveWindowUi(win);
      if (!stillBusy && state.stallTimer) {
        win.clearInterval(state.stallTimer);
        state.stallTimer = null;
      }
    }, 500);
  } else if (!anyBusy && state.stallTimer) {
    win.clearInterval(state.stallTimer);
    state.stallTimer = null;
  }
}

export function syncSplitStopReloadPref(win) {
  const root = win?.document?.documentElement;
  if (!root) return;
  const enabled = Services.prefs.getBoolPref(PREF_SPLIT_STOP_RELOAD, true);
  root.setAttribute("homura-split-stop-reload", enabled ? "true" : "false");
}

export function syncStatusBarPref(win) {
  const root = win?.document?.documentElement;
  if (!root) return;
  const enabled = Services.prefs.getBoolPref(PREF_STATUS_BAR, true);
  root.setAttribute("homura-status-bar", enabled ? "on" : "off");
}

export function updateStatusBarRamTotal(win, formattedRam) {
  const state = WINDOW_STATE.get(win);
  if (state?.sbRam) {
    state.sbRam.textContent = formattedRam ? `RAM ${formattedRam}` : "RAM —";
  }
}

export function initStatusAndProgress(win) {
  if (!win || WINDOW_STATE.has(win)) return;
  const doc = win.document;
  if (!doc?.documentElement) return;

  const state = {
    tabProgress: new WeakMap(),
    stallTimer: null,
    hoverUrl: "",
    navThrobber: null,
    statusBar: null,
    sbUrl: null,
    sbConn: null,
    sbAssets: null,
    sbRate: null,
    sbShield: null,
    sbRam: null,
  };
  WINDOW_STATE.set(win, state);

  syncSplitStopReloadPref(win);
  syncStatusBarPref(win);

  // 1. Mount connection-aware Homura Flame Throbber right after #stop-reload-button
  const stopReloadItem = doc.getElementById("stop-reload-button");
  if (stopReloadItem?.parentElement && !doc.getElementById("homura-nav-throbber-item")) {
    const holder = doc.createXULElement("toolbaritem");
    holder.id = "homura-nav-throbber-item";
    holder.setAttribute("removable", "false");
    holder.setAttribute("overflows", "false");

    const throbberBtn = doc.createElementNS(HTML_NS, "button");
    throbberBtn.id = "homura-nav-throbber";
    throbberBtn.type = "button";
    throbberBtn.setAttribute("data-conn-state", "idle");
    throbberBtn.title = "Connection Idle — Click to reload page";
    throbberBtn.appendChild(makeFlameSvg(doc));
    throbberBtn.addEventListener("click", () => {
      const phase = throbberBtn.getAttribute("data-conn-state");
      if (phase && phase !== "idle") {
        doc.getElementById("Browser:Stop")?.doCommand?.();
      } else {
        doc.getElementById("Browser:ReloadOrDuplicate")?.doCommand?.();
      }
    });
    holder.appendChild(throbberBtn);
    stopReloadItem.parentElement.insertBefore(holder, stopReloadItem.nextSibling);
    state.navThrobber = throbberBtn;
  }

  // 2. Mount persistent 24px Bottom Status & Telemetry Bar below #browser
  const browserBox = doc.getElementById("browser");
  if (browserBox?.parentElement && !doc.getElementById("homura-status-bar")) {
    const bar = doc.createElementNS(HTML_NS, "div");
    bar.id = "homura-status-bar";
    bar.setAttribute("role", "status");

    const left = doc.createElementNS(HTML_NS, "div");
    left.className = "homura-sb-left";
    const urlSpan = doc.createElementNS(HTML_NS, "span");
    urlSpan.id = "homura-sb-url";
    urlSpan.textContent = "Ready";
    left.appendChild(urlSpan);

    const right = doc.createElementNS(HTML_NS, "div");
    right.className = "homura-sb-right";

    const mkChip = (id, title) => {
      const s = doc.createElementNS(HTML_NS, "span");
      s.id = id;
      s.className = "homura-sb-chip";
      if (title) s.title = title;
      return s;
    };

    const connChip = mkChip("homura-sb-conn", "TLS / Connection State");
    connChip.textContent = "Internal";
    const assetsChip = mkChip("homura-sb-assets", "Active scripts & images in current tab");
    assetsChip.textContent = "0 JS · 0 IMG";
    const rateChip = mkChip("homura-sb-rate", "Real-time network transfer speed");
    rateChip.textContent = "0 B/s";
    const shieldChip = mkChip("homura-sb-shield", "Site Shield Inspector (click for per-tab breakdown)");
    shieldChip.textContent = "Shield On";
    shieldChip.style.cursor = "pointer";
    shieldChip.addEventListener("click", (ev) => {
      ev.stopPropagation();
      doc.getElementById("homura-anti-ai-btn")?.click();
    });
    const ramChip = mkChip("homura-sb-ram", "Total Homura RAM (click to open Performance Settings)");
    ramChip.textContent = "RAM —";
    ramChip.style.cursor = "pointer";
    ramChip.addEventListener("click", () => win.openTrustedLinkIn?.("about:settings#performance", "tab"));

    const closeBtn = doc.createElementNS(HTML_NS, "button");
    closeBtn.id = "homura-sb-hide-btn";
    closeBtn.type = "button";
    closeBtn.title = "Hide Status Bar (Re-enable anytime in Settings -> Appearance)";
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => {
      Services.prefs.setBoolPref(PREF_STATUS_BAR, false);
    });

    right.append(connChip, assetsChip, rateChip, shieldChip, ramChip, closeBtn);
    bar.append(left, right);
    browserBox.parentElement.insertBefore(bar, browserBox.nextSibling);

    state.statusBar = bar;
    state.sbUrl = urlSpan;
    state.sbConn = connChip;
    state.sbAssets = assetsChip;
    state.sbRate = rateChip;
    state.sbShield = shieldChip;
    state.sbRam = ramChip;
  }

  // 3. Hook OverLink, Asset Counts, and gBrowser webProgress events
  const onOverLink = (ev) => {
    state.hoverUrl = String(ev?.detail?.url || "").trim();
    updateActiveWindowUi(win);
  };
  const onAssetCounts = (ev) => {
    if (ev?.detail?.browser === win.gBrowser?.selectedBrowser) {
      updateActiveWindowUi(win);
    }
  };
  const onAiBlocked = (ev) => {
    if (ev?.detail?.browser === win.gBrowser?.selectedBrowser) {
      updateActiveWindowUi(win);
    }
  };
  const onTabSelect = () => {
    state.hoverUrl = "";
    updateActiveWindowUi(win);
  };

  win.addEventListener("OverLink", onOverLink);
  win.addEventListener("HomuraAssetCounts", onAssetCounts);
  win.addEventListener("HomuraAiBlocked", onAiBlocked);
  win.gBrowser?.tabContainer?.addEventListener("TabSelect", onTabSelect);

  const progressListener = {
    onStateChange(browser, aWebProgress, _aRequest, aStateFlags, _aStatus) {
      if (!aWebProgress?.isTopLevel) return;
      const info = getBrowserState(state, browser);
      if (!info) return;
      const now = monotonicNow();
      const tab = win.gBrowser?.getTabForBrowser?.(browser);
      if (aStateFlags & Ci.nsIWebProgressListener.STATE_START) {
        info.busy = true;
        info.progress = false;
        info.bytes = 0;
        info.rateBps = 0;
        info.securityState = 0;
        info.lastProgressAt = now;
        info.lastActivityAt = now;
        info.statusText = "Connecting…";
        tab?.setAttribute("homura-conn-state", "negotiating");
      } else if (aStateFlags & Ci.nsIWebProgressListener.STATE_STOP) {
        info.busy = false;
        info.progress = false;
        info.rateBps = 0;
        info.statusText = "";
        tab?.removeAttribute("homura-conn-state");
      }
      ensureStallTimer(win, state);
      if (browser === win.gBrowser?.selectedBrowser) {
        updateActiveWindowUi(win);
      }
    },

    onProgressChange(browser, aWebProgress, _aRequest, curSelf, _maxSelf, curTotal, _maxTotal) {
      if (!aWebProgress?.isTopLevel) return;
      const info = getBrowserState(state, browser);
      if (!info) return;
      const now = monotonicNow();
      const nextBytes = Math.max(Number(curTotal) || 0, Number(curSelf) || 0);
      if (nextBytes > info.bytes) {
        const dt = info.lastProgressAt > 0 ? now - info.lastProgressAt : 200;
        info.rateBps = computeSmoothedRate(info.bytes, nextBytes, dt, info.rateBps);
        info.bytes = nextBytes;
        info.lastProgressAt = now;
        info.lastActivityAt = now;
        info.progress = true;
        const tab = win.gBrowser?.getTabForBrowser?.(browser);
        tab?.setAttribute("homura-conn-state", "transferring");
      }
      if (browser === win.gBrowser?.selectedBrowser) {
        updateActiveWindowUi(win);
      }
    },

    onStatusChange(browser, aWebProgress, _aRequest, _aStatus, aMessage) {
      if (aWebProgress && !aWebProgress.isTopLevel) return;
      const info = getBrowserState(state, browser);
      if (!info) return;
      info.statusText = String(aMessage || "").trim();
      info.lastActivityAt = monotonicNow();
      if (browser === win.gBrowser?.selectedBrowser) {
        updateActiveWindowUi(win);
      }
    },

    onSecurityChange(browser, aWebProgress, _aRequest, aState) {
      if (aWebProgress && !aWebProgress.isTopLevel) return;
      const info = getBrowserState(state, browser);
      if (!info) return;
      info.securityState = Number(aState) || 0;
      if (browser === win.gBrowser?.selectedBrowser) {
        updateActiveWindowUi(win);
      }
    },

    onLocationChange(browser, aWebProgress, _aRequest, aLocation) {
      if (aWebProgress && !aWebProgress.isTopLevel) return;
      const info = getBrowserState(state, browser);
      if (!info) return;
      info.uriSpec = aLocation?.spec || browser.currentURI?.spec || "";
      if (browser === win.gBrowser?.selectedBrowser) {
        state.hoverUrl = "";
        updateActiveWindowUi(win);
      }
    },
  };

  win.gBrowser?.addTabsProgressListener?.(progressListener);

  const prefObs = {
    observe(_s, _t, data) {
      if (data === PREF_SPLIT_STOP_RELOAD) syncSplitStopReloadPref(win);
      else if (data === PREF_STATUS_BAR) syncStatusBarPref(win);
    },
  };
  Services.prefs.addObserver(PREF_SPLIT_STOP_RELOAD, prefObs);
  Services.prefs.addObserver(PREF_STATUS_BAR, prefObs);

  win.addEventListener(
    "unload",
    () => {
      try {
        if (state.stallTimer) win.clearInterval(state.stallTimer);
        win.removeEventListener("OverLink", onOverLink);
        win.removeEventListener("HomuraAssetCounts", onAssetCounts);
        win.removeEventListener("HomuraAiBlocked", onAiBlocked);
        win.gBrowser?.tabContainer?.removeEventListener("TabSelect", onTabSelect);
        win.gBrowser?.removeTabsProgressListener?.(progressListener);
        Services.prefs.removeObserver(PREF_SPLIT_STOP_RELOAD, prefObs);
        Services.prefs.removeObserver(PREF_STATUS_BAR, prefObs);
      } catch {
        // Ignore teardown races
      }
    },
    { once: true }
  );

  updateActiveWindowUi(win);
}
