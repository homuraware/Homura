/**
 * AntiAIShieldChild.sys.mjs — Scoped content-side actor that injects pre-paint
 * CSS suppression before layout, removes matched AI nodes from DOM, and
 * disables browser-exposed WebNN / local AI APIs (`navigator.ml`, `window.ai`).
 */

import {
  buildPrePaintAntiAiCss,
  findCollapsibleAiWrapper,
  matchAntiAiRules,
} from "resource://homura/shared/anti-ai-core.mjs";
import { stripTrackingParams } from "resource://homura/shared/url-hygiene-core.mjs";

export class AntiAIShieldChild extends JSWindowActorChild {
  handleEvent(event) {
    if (event.type === "DOMWindowCreated") {
      this._hardenPageGlobals();
      this._activate();
    } else if (event.type === "DOMContentLoaded") {
      this._activate();
    }
  }

  _hardenPageGlobals() {
    const win = this.contentWindow;
    if (!win || win.location?.protocol === "about:" || win.location?.protocol === "chrome:") return;
    try {
      const wrapped = win.wrappedJSObject;
      if (wrapped && "ml" in wrapped) {
        Object.defineProperty(wrapped, "ml", { value: undefined, configurable: false });
      }
      if (wrapped && "ai" in wrapped) {
        Object.defineProperty(wrapped, "ai", { value: undefined, configurable: false });
      }
    } catch {
      // Safe fallback when page globals are already locked
    }
  }

  async _activate() {
    const win = this.contentWindow;
    const doc = this.document;
    if (!win || !doc || win !== win.top) return;

    const url = doc.location?.href || "";
    if (!/^https?:/i.test(url)) return;

    const config = await this.sendQuery("HomuraAntiAI:GetConfig", { url });
    if (!config) return;

    if (config.redirectUrl && doc.location.href !== config.redirectUrl) {
      doc.location.replace(config.redirectUrl);
      return;
    }

    if (config.prefs?.stripTrackingParams && win.history?.replaceState) {
      const cleanedUrl = stripTrackingParams(url);
      if (cleanedUrl && cleanedUrl !== url) {
        let strippedCount = 1;
        try {
          const origCount = [...new URL(url).searchParams.keys()].length;
          const cleanCount = [...new URL(cleanedUrl).searchParams.keys()].length;
          strippedCount = Math.max(1, origCount - cleanCount);
        } catch {
          strippedCount = 1;
        }
        try {
          win.history.replaceState(win.history.state, "", cleanedUrl);
          this.sendAsyncMessage("HomuraAntiAI:ReportParamsStripped", { count: strippedCount });
        } catch {
          // Cross-origin or sandboxed history frames stay untouched
        }
      }
    }

    const matched = matchAntiAiRules(url, config.rules, config.prefs);
    if (matched.length === 0) return;

    const cssText = buildPrePaintAntiAiCss(matched);
    if (cssText && win.windowUtils) {
      const dataUri = `data:text/css;charset=utf-8,${encodeURIComponent(cssText)}`;
      win.windowUtils.loadSheetUsingURIString(dataUri, win.windowUtils.USER_SHEET);
    }

    const collapseAiNode = (node) => {
      const target = findCollapsibleAiWrapper(node);
      if (!target || !target.isConnected) return false;
      target.setAttribute?.("data-homura-ai-hidden", "true");
      if (target.style) {
        target.style.setProperty("display", "none", "important");
        target.style.setProperty("height", "0", "important");
        target.style.setProperty("min-height", "0", "important");
        target.style.setProperty("margin", "0", "important");
        target.style.setProperty("padding", "0", "important");
        target.style.setProperty("border", "0", "important");
      }
      target.remove();
      return true;
    };

    const purge = () => {
      let removed = 0;
      for (const { rule } of matched) {
        for (const sel of rule.hideSelectors || []) {
          for (const el of doc.querySelectorAll(sel)) {
            if (collapseAiNode(el)) removed++;
          }
        }
        for (const det of rule.textHeadingDetectors || []) {
          for (const box of doc.querySelectorAll(det.containerSelector)) {
            const heading = box.querySelector(det.headingSelector);
            const txt = heading?.textContent?.trim() || "";
            const isAiText = (det.exactOrPrefixText || []).some((prefix) =>
              txt.toLowerCase().startsWith(prefix.toLowerCase())
            );
            if (isAiText && (!det.maxContainerHeightPx || box.offsetHeight <= det.maxContainerHeightPx)) {
              if (collapseAiNode(box)) removed++;
            }
          }
        }
      }

      // Collapse empty top-of-results placeholder shells left when async AI Overview skeletons vacate
      for (const spacer of doc.querySelectorAll("#taw > div, #topstuff > div, #center_col > div:not(#search):not(#botstuff), #rso > div")) {
        if (!spacer.isConnected) continue;
        const txt = (spacer.textContent || "").trim();
        const isEmptyOrAiStub =
          txt === "" ||
          (txt.length < 90 && /ai overview|generative ai|ai responses|feedback|learn more/i.test(txt));
        if (
          !spacer.querySelector("a[href] h3, .yuRUbf, h1, h2, h3, img, video, canvas, input, iframe, form") &&
          isEmptyOrAiStub &&
          spacer.offsetHeight > 24
        ) {
          spacer.style.setProperty("display", "none", "important");
          spacer.style.setProperty("height", "0", "important");
          spacer.style.setProperty("min-height", "0", "important");
          spacer.style.setProperty("margin", "0", "important");
          spacer.style.setProperty("padding", "0", "important");
          spacer.style.setProperty("border", "0", "important");
        }
      }

      if (removed > 0) {
        this.sendAsyncMessage("HomuraAntiAI:ReportBlocked", { count: removed });
      }
    };

    purge();
    let queued = false;
    const observer = new win.MutationObserver(() => {
      if (queued) return;
      queued = true;
      win.requestAnimationFrame(() => {
        queued = false;
        purge();
      });
    });
    if (doc.documentElement) {
      observer.observe(doc.documentElement, { childList: true, subtree: true });
    }
  }
}
