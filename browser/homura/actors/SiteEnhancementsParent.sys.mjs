/**
 * SiteEnhancementsParent.sys.mjs — Distributes Smart Auto Dark Mode and web
 * annoyance/Google One-Tap suppression rules to content tabs.
 */

import { TimeTravelEngine } from "resource://homura/TimeTravelEngine.sys.mjs";

export class SiteEnhancementsParent extends JSWindowActorParent {
  static getConfig() {
    let bypassHosts = [];
    try {
      bypassHosts = JSON.parse(Services.prefs.getStringPref("homura.darkMode.bypassHosts", "[]"));
    } catch {
      bypassHosts = [];
    }
    return {
      mode: Services.prefs.getStringPref("homura.darkMode.mode", "smart"),
      warmthPct: Services.prefs.getIntPref("homura.darkMode.warmthPct", 6),
      bypassHosts,
      blockGoogleOneTap: Services.prefs.getBoolPref("homura.privacy.blockGoogleOneTap", true),
      timeTravelStripBanner: Services.prefs.getBoolPref("homura.timeTravel.stripBanner", true),
    };
  }

  receiveMessage(message) {
    if (message.name === "HomuraSite:GetConfig") {
      return SiteEnhancementsParent.getConfig();
    }
    if (message.name === "HomuraSite:ReportDarkState") {
      const browser = this.browsingContext?.top?.embedderElement;
      if (browser) {
        browser.setAttribute("homura-dark-state", String(message.data?.state || "off"));
      }
    }
    if (message.name === "HomuraSite:ReportWaybackMiss") {
      const browser = this.browsingContext?.top?.embedderElement;
      if (browser) {
        TimeTravelEngine.reportSoftArchiveMiss(browser, message.data?.url || "");
      }
    }
    if (message.name === "HomuraSite:ReportAssetCounts") {
      const browser = this.browsingContext?.top?.embedderElement;
      if (browser) {
        const counts = {
          scripts: Math.max(0, Number(message.data?.scripts) || 0),
          images: Math.max(0, Number(message.data?.images) || 0),
          url: String(message.data?.url || ""),
        };
        browser.__homuraAssetCounts = counts;
        const chromeWin = browser.ownerGlobal;
        chromeWin?.dispatchEvent?.(
          new chromeWin.CustomEvent("HomuraAssetCounts", {
            detail: { browser, ...counts },
          })
        );
      }
    }
    return null;
  }
}
