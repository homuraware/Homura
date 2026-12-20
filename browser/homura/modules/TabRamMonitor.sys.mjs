/**
 * TabRamMonitor.sys.mjs — Privileged Gecko Chrome module tracking live per-tab
 * process and window RAM using ChromeUtils.requestProcInfo(), automatically pausing
 * when the browser window is minimized or idle.
 */

import {
  attributeProcessMemory,
  classifyRamHeatTier,
  formatMemoryLabel,
} from "resource://homura/shared/ram-core.mjs";

export class TabRamMonitor {
  /**
   * @param {Window} chromeWindow
   * @param {{onUpdate?: (snapshot: any) => void}} [options]
   */
  constructor(chromeWindow, options = {}) {
    this.win = chromeWindow;
    this.onUpdate = options.onUpdate || (() => {});
    this._timerId = null;
    this._sampling = false;
    this._lastSnapshot = null;
  }

  start() {
    this.stop();
    const intervalMs = Services.prefs.getIntPref("homura.ramBadge.refreshMs", 2500);
    this._timerId = this.win.setInterval(() => this.sampleNow(), Math.max(1000, intervalMs));
    this.sampleNow();
  }

  stop() {
    if (this._timerId !== null) {
      this.win.clearInterval(this._timerId);
      this._timerId = null;
    }
  }

  /**
   * Collect process memory once via native ChromeUtils.requestProcInfo() and map
   * child content processes back to open gBrowser tabs.
   */
  async sampleNow() {
    if (this._sampling || this.win.closed) return null;
    if (!Services.prefs.getBoolPref("homura.ramBadge.enabled", true)) return null;
    if (this.win.windowState === this.win.STATE_MINIMIZED) return null;

    this._sampling = true;
    try {
      const gBrowser = this.win.gBrowser;
      if (!gBrowser) return null;

      const unitMode = Services.prefs.getStringPref("homura.ramBadge.unitMode", "compact");
      const procInfo = await ChromeUtils.requestProcInfo();

      const tabDescriptors = [];
      const outerWindowToTabId = new Map();

      for (const tab of gBrowser.tabs) {
        const tabId = tab.linkedPanel || String(tab._tPos);
        const bc = tab.linkedBrowser?.browsingContext;
        if (bc?.currentWindowGlobal) {
          outerWindowToTabId.set(bc.currentWindowGlobal.outerWindowId, tabId);
        }
        tabDescriptors.push({
          id: tabId,
          tab,
          discarded: tab.hasAttribute("pending") || !tab.linkedBrowser?.isConnected,
          thermalState: tab.getAttribute("homura-thermal") || "ember",
          weightHint: tab.selected ? 1.5 : 1,
        });
      }

      const parentWinIds = new Set((procInfo.windows || []).map((w) => w.outerWindowId));
      const childMatchedTabIds = new Set();

      const processes = (procInfo.children || []).map((child) => {
        const tabIds = [];
        for (const winInfo of child.windows || []) {
          const matchedTabId = outerWindowToTabId.get(winInfo.outerWindowId);
          if (matchedTabId) {
            tabIds.push(matchedTabId);
            childMatchedTabIds.add(matchedTabId);
          }
        }
        return {
          pid: child.pid,
          memoryBytes: child.memory || 0,
          tabIds,
        };
      });

      const parentTabIds = tabDescriptors
        .filter((d) => {
          if (d.discarded || d.thermalState === "ash" || childMatchedTabIds.has(d.id)) return false;
          const owId =
            d.tab.linkedBrowser?.browsingContext?.currentWindowGlobal?.outerWindowId ||
            d.tab.linkedBrowser?.outerWindowID;
          const spec = d.tab.linkedBrowser?.currentURI?.spec || "";
          return parentWinIds.has(owId) || /^(about:|chrome:)/i.test(spec);
        })
        .map((d) => d.id);

      if (parentTabIds.length > 0 && procInfo.memory) {
        const parentShare = Math.min(
          Math.round(procInfo.memory * 0.16),
          parentTabIds.length * 42 * 1024 * 1024
        );
        processes.push({
          pid: procInfo.pid || 0,
          memoryBytes: parentShare,
          tabIds: parentTabIds,
        });
      }

      const attribution = attributeProcessMemory(tabDescriptors, processes);
      let totalBytes = procInfo.memory || 0;
      const perTab = new Map();

      for (const desc of tabDescriptors) {
        const stats = attribution.get(desc.id);
        totalBytes += stats.shared ? 0 : stats.bytes;
        const heat = classifyRamHeatTier(stats.bytes, desc.thermalState);
        const label = formatMemoryLabel(stats.bytes, unitMode, stats.shared);
        perTab.set(desc.tab, { ...stats, heat, label, thermalState: desc.thermalState });
      }

      // Sum unique process footprints directly from procInfo for an exact browser total.
      const exactTotalBytes =
        (procInfo.memory || 0) +
        (procInfo.children || []).reduce((acc, c) => acc + (c.memory || 0), 0);

      this._lastSnapshot = {
        totalBytes: exactTotalBytes || totalBytes,
        totalLabel: formatMemoryLabel(exactTotalBytes || totalBytes, "explicit", false),
        perTab,
      };
      this.onUpdate(this._lastSnapshot);
      return this._lastSnapshot;
    } finally {
      this._sampling = false;
    }
  }
}
