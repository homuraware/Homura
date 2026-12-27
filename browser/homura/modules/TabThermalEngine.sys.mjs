/**
 * TabThermalEngine.sys.mjs — Privileged Thermal Lifecycle orchestrator driving
 * Ember -> Smolder -> Ash transitions, Streaming Shield, and 1-click Extinguish.
 */

import {
  THERMAL_STATES,
  evaluateTabThermalState,
  isTabShielded,
  planCeilingEvictions,
  planExtinguishSweep,
} from "resource://homura/shared/thermal-core.mjs";

export class TabThermalEngine {
  /**
   * @param {Window} chromeWindow
   * @param {import("./TabRamMonitor.sys.mjs").TabRamMonitor} ramMonitor
   */
  constructor(chromeWindow, ramMonitor) {
    this.win = chromeWindow;
    this.ramMonitor = ramMonitor;
    this._lastActiveByTab = new WeakMap();
    this._userShieldedTabs = new WeakSet();
    this._intervalId = null;
    this._onTabActive = null;
    this._memPressureObs = null;
    this._lastPressureSweepAt = 0;
  }

  start() {
    this.stop();
    const gBrowser = this.win.gBrowser;
    if (!gBrowser) return;

    this._onTabActive = (e) => {
      const tab = e.target?.closest?.("tab") || gBrowser.selectedTab;
      if (tab) {
        this._lastActiveByTab.set(tab, Date.now());
        this._applyState(tab, THERMAL_STATES.EMBER);
      }
    };

    gBrowser.tabContainer.addEventListener("TabSelect", this._onTabActive);
    gBrowser.tabContainer.addEventListener("TabOpen", this._onTabActive);

    this._memPressureObs = (_subject, _topic, data) => {
      if (this.win.closed) return;
      const now = Date.now();
      if (now - this._lastPressureSweepAt < 5000) return;
      this._lastPressureSweepAt = now;
      if (data === "low-memory" || data === "low-memory-ongoing" || data === "heap-minimize") {
        this.extinguishMemory();
      }
    };
    try {
      Services.obs.addObserver(this._memPressureObs, "memory-pressure");
    } catch {
      // Ignore if observer unavailable in minimal contexts
    }

    this._intervalId = this.win.setInterval(() => this.tick(), 15000);
    this.tick();
  }

  stop() {
    if (this._intervalId !== null) {
      this.win.clearInterval(this._intervalId);
      this._intervalId = null;
    }
    const gBrowser = this.win?.gBrowser;
    if (gBrowser?.tabContainer && this._onTabActive) {
      gBrowser.tabContainer.removeEventListener("TabSelect", this._onTabActive);
      gBrowser.tabContainer.removeEventListener("TabOpen", this._onTabActive);
    }
    this._onTabActive = null;
    if (this._memPressureObs) {
      try {
        Services.obs.removeObserver(this._memPressureObs, "memory-pressure");
      } catch {
        // Ignore already removed
      }
      this._memPressureObs = null;
    }
  }

  toggleUserShield(tab) {
    if (this._userShieldedTabs.has(tab)) {
      this._userShieldedTabs.delete(tab);
      tab.removeAttribute("homura-shielded");
    } else {
      this._userShieldedTabs.add(tab);
      tab.setAttribute("homura-shielded", "true");
    }
    this.tick();
  }

  /**
   * Toggle between Ash (0M sleep) and Ember (awake) when user clicks the tab's RAM pill.
   * @param {Element} tab
   */
  toggleSleepTab(tab) {
    if (tab.selected) return;
    if (tab.hasAttribute("pending") || tab.getAttribute("homura-thermal") === THERMAL_STATES.ASH) {
      this.win.gBrowser.reloadTab(tab);
      this._lastActiveByTab.set(tab, Date.now());
      this._applyState(tab, THERMAL_STATES.EMBER);
    } else {
      this._discardToAsh(tab);
    }
  }

  _isHostKeepAwake(tab) {
    const raw = Services.prefs.getStringPref("homura.thermal.keepAwakeHosts", "");
    if (!raw.trim()) return false;
    let host = "";
    try {
      host = new URL(tab?.linkedBrowser?.currentURI?.spec || "").hostname.toLowerCase();
    } catch {
      return false;
    }
    if (!host) return false;
    return raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .some((domain) => host === domain || host.endsWith(`.${domain}`));
  }

  /**
   * Run 1-click "Extinguish" sweep: sleep eligible idle tabs + force cross-process memory trim.
   */
  extinguishMemory() {
    const gBrowser = this.win.gBrowser;
    if (!gBrowser) return;

    const tabs = [...gBrowser.tabs].map((tab, idx) => ({
      id: String(idx),
      tab,
      active: tab.selected,
      pinned: tab.pinned,
      discarded: tab.hasAttribute("pending"),
      audioPlaying: tab.soundPlaying,
      videoPlaying: Boolean(tab.linkedBrowser?.audioMuted === false && tab.soundPlaying),
      drmActive: tab.hasAttribute("homura-drm"),
      userShielded: this._userShieldedTabs.has(tab) || this._isHostKeepAwake(tab),
      memoryBytes: Number(tab.getAttribute("homura-bytes")) || 0,
    }));

    const { toAsh, toSmolder } = planExtinguishSweep(tabs);
    for (const id of toAsh) {
      this._discardToAsh(tabs[Number(id)].tab);
    }
    for (const id of toSmolder) {
      this._enterSmolder(tabs[Number(id)].tab);
    }

    if (typeof ChromeUtils.homuraTrimTabMemory === "function") {
      ChromeUtils.homuraTrimTabMemory(0, true);
    } else {
      const memMgr = Cc["@mozilla.org/memory-reporter-manager;1"].getService(
        Ci.nsIMemoryReporterManager
      );
      memMgr.minimizeMemoryUsage(() => {});
    }
    this.ramMonitor?.sampleNow();
  }

  tick() {
    const gBrowser = this.win.gBrowser;
    if (!gBrowser) return;
    const now = Date.now();
    const smolderMs = Services.prefs.getIntPref("homura.thermal.smolderMinutes", 2) * 60 * 1000;
    const ashMs = Services.prefs.getIntPref("homura.thermal.ashMinutes", 10) * 60 * 1000;
    const streamingShield = Services.prefs.getBoolPref("homura.thermal.streamingShield", true);
    const ceilingMb = Services.prefs.getIntPref("homura.thermal.ramCeilingMb", 2048);
    const snapshot = this.ramMonitor?._lastSnapshot || null;
    const ceilingCandidates = [];

    for (const [idx, tab] of [...gBrowser.tabs].entries()) {
      if (!this._lastActiveByTab.has(tab)) {
        this._lastActiveByTab.set(tab, now);
      }
      const model = {
        id: String(idx),
        tab,
        active: tab.selected,
        pinned: tab.pinned,
        discarded: tab.hasAttribute("pending"),
        audioPlaying: tab.soundPlaying,
        drmActive: tab.hasAttribute("homura-drm"),
        userShielded: this._userShieldedTabs.has(tab) || this._isHostKeepAwake(tab),
        lastActiveAt: this._lastActiveByTab.get(tab),
        memoryBytes: Number(snapshot?.perTab?.get(tab)?.bytes ?? tab.getAttribute("homura-bytes")) || 0,
      };

      const shielded = isTabShielded(model, { streamingShield });
      if (typeof ChromeUtils.homuraSetStreamingShield === "function" && tab.linkedBrowser?.contentWindow) {
        ChromeUtils.homuraSetStreamingShield(tab.linkedBrowser.contentWindow, shielded);
      }

      const next = evaluateTabThermalState(model, now, {
        smolderAfterMs: smolderMs,
        ashAfterMs: ashMs,
        streamingShield,
      });

      if (next === THERMAL_STATES.ASH) {
        this._discardToAsh(tab);
      } else {
        ceilingCandidates.push(model);
        if (next === THERMAL_STATES.SMOLDER) {
          this._enterSmolder(tab);
        } else {
          this._applyState(tab, THERMAL_STATES.EMBER);
        }
      }
    }

    if (snapshot?.totalBytes && ceilingCandidates.length > 1) {
      const victimIds = planCeilingEvictions(ceilingCandidates, snapshot.totalBytes, ceilingMb);
      for (const vid of victimIds) {
        const victim = gBrowser.tabs[Number(vid)];
        if (victim) {
          this._discardToAsh(victim);
        }
      }
    }
  }

  _enterSmolder(tab) {
    if (tab.getAttribute("homura-thermal") === THERMAL_STATES.SMOLDER) return;
    this._applyState(tab, THERMAL_STATES.SMOLDER);
    const pid = tab.linkedBrowser?.browsingContext?.currentWindowGlobal?.osPid || 0;
    if (pid && typeof ChromeUtils.homuraTrimTabMemory === "function") {
      ChromeUtils.homuraTrimTabMemory(pid, false);
    }
  }

  _discardToAsh(tab) {
    if (tab.selected) return;
    this._applyState(tab, THERMAL_STATES.ASH);
    if (!tab.hasAttribute("pending")) {
      this.win.gBrowser.discardBrowser(tab);
    }
  }

  /**
   * Immediately hibernate an eligible background tab (used by Workspaces on switch).
   */
  sleepTabNow(tab) {
    if (!tab || tab.selected) return false;
    this._discardToAsh(tab);
    return true;
  }

  _applyState(tab, state) {
    tab.setAttribute("homura-thermal", state);
  }
}
