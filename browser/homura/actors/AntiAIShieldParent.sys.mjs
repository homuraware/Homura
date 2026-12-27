/**
 * AntiAIShieldParent.sys.mjs — Coordinates Anti-AI ruleset distribution,
 * blocked element counters per tab, and optional classic ?udm=14 Google redirect.
 */

import { maybeRewriteGoogleClassicWebUrl } from "resource://homura/shared/anti-ai-core.mjs";

export class AntiAIShieldParent extends JSWindowActorParent {
  static _rulesCache = null;

  static async loadRules() {
    if (this._rulesCache) return this._rulesCache;
    const resp = await fetch("chrome://homura/content/config/anti-ai-rules.json");
    this._rulesCache = await resp.json();
    return this._rulesCache;
  }

  static getPrefs() {
    let bypassHosts = [];
    try {
      bypassHosts = JSON.parse(Services.prefs.getStringPref("homura.antiAi.bypassHosts", "[]"));
    } catch {
      bypassHosts = [];
    }
    return {
      enabled: Services.prefs.getBoolPref("homura.antiAi.enabled", true),
      googleGeminiStrip: Services.prefs.getBoolPref("homura.antiAi.googleGeminiStrip", true),
      googleClassicWebUdm14: Services.prefs.getBoolPref("homura.antiAi.googleClassicWebUdm14", false),
      socialAndVideoStrip: Services.prefs.getBoolPref("homura.antiAi.socialAndVideoStrip", true),
      stripTrackingParams: Services.prefs.getBoolPref("homura.privacy.stripTrackingParams", true),
      bypassHosts,
    };
  }

  async receiveMessage(message) {
    if (message.name === "HomuraAntiAI:GetConfig") {
      const rules = await AntiAIShieldParent.loadRules();
      const prefs = AntiAIShieldParent.getPrefs();
      const rewritten = maybeRewriteGoogleClassicWebUrl(message.data?.url || "", prefs);
      return { rules, prefs, redirectUrl: rewritten };
    }

    if (message.name === "HomuraAntiAI:ReportBlocked") {
      const browser = this.browsingContext?.top?.embedderElement;
      if (browser) {
        const next = Number(browser.getAttribute("homura-ai-blocked") || 0) + (message.data?.count || 0);
        browser.setAttribute("homura-ai-blocked", String(next));
        browser.ownerGlobal?.dispatchEvent?.(
          new browser.ownerGlobal.CustomEvent("HomuraAiBlocked", {
            detail: { browser, count: next },
          })
        );
      }
    }

    if (message.name === "HomuraAntiAI:ReportParamsStripped") {
      const browser = this.browsingContext?.top?.embedderElement;
      if (browser) {
        const next = Number(browser.getAttribute("homura-params-stripped") || 0) + (message.data?.count || 0);
        browser.setAttribute("homura-params-stripped", String(next));
        browser.ownerGlobal?.dispatchEvent?.(
          new browser.ownerGlobal.CustomEvent("HomuraAiBlocked", {
            detail: { browser, paramsStripped: next },
          })
        );
      }
    }
    return null;
  }
}
