/**
 * SiteEnhancementsChild.sys.mjs — Pre-paint Smart Auto Dark Mode (Obsidian Web),
 * Google One-Tap Sign-In popup blocking, and Cinema Lights-Out video dimmer.
 */

import {
  buildAutoDarkCss,
  buildCinemaDimmerCss,
  shouldAutoDarkenPage,
} from "resource://homura/shared/dark-mode-core.mjs";

const ONE_TAP_CSS = `
#credential_picker_container,
iframe[src*="accounts.google.com/gsi"] {
  display: none !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

const WAYBACK_BANNER_CSS = `
#wm-ipp-base,
#wm-ipp,
#wm-ipp-print,
#donato,
#wb-pp {
  display: none !important;
  visibility: hidden !important;
  height: 0 !important;
  min-height: 0 !important;
  overflow: hidden !important;
  pointer-events: none !important;
}
`;

export class SiteEnhancementsChild extends JSWindowActorChild {
  constructor() {
    super();
    this._darkSheetUri = null;
    this._cinemaSheetUri = null;
    this._oneTapApplied = false;
    this._wbBannerApplied = false;
    this._reportedWbMiss = false;
    this._audioCtx = null;
    this._audioNodes = new WeakMap();
    this._boostPct = 100;
  }

  handleEvent(event) {
    if (event.type === "DOMContentLoaded") {
      this._apply(true);
    } else if (event.type === "DOMWindowCreated") {
      this._apply(false);
    }
  }

  receiveMessage(message) {
    if (message.name === "HomuraSite:RefreshDark") {
      this._apply(true);
    } else if (message.name === "HomuraSite:ToggleCinema") {
      this._toggleCinema();
    } else if (message.name === "HomuraSite:SetAudioBoost") {
      this._applyAudioBoost(Number(message.data?.boostPct) || 100);
    }
    return null;
  }

  _applyAudioBoost(boostPct) {
    const win = this.contentWindow;
    const doc = this.document;
    this._boostPct = Math.max(100, Math.min(300, Number(boostPct) || 100));
    if (!win || !doc || (this._boostPct === 100 && !this._audioCtx)) return;
    const gainVal = this._boostPct / 100;
    try {
      for (const el of doc.querySelectorAll("video, audio")) {
        let entry = this._audioNodes.get(el);
        if (!entry) {
          if (!this._audioCtx) {
            const Ctx = win.AudioContext || win.webkitAudioContext;
            if (!Ctx) return;
            this._audioCtx = new Ctx();
          }
          const src = this._audioCtx.createMediaElementSource(el);
          const gain = this._audioCtx.createGain();
          src.connect(gain);
          gain.connect(this._audioCtx.destination);
          entry = { gain };
          this._audioNodes.set(el, entry);
        }
        entry.gain.gain.value = gainVal;
        if (this._audioCtx.state === "suspended") {
          this._audioCtx.resume().catch(() => {});
        }
      }
    } catch {
      // Cross-origin CORS media element restriction safe fallback
    }
  }

  _removeSheet(win, uriProp) {
    if (!this[uriProp] || !win?.windowUtils) return;
    try {
      const io = Services.io || null;
      if (io) {
        win.windowUtils.removeSheet(io.newURI(this[uriProp]), win.windowUtils.USER_SHEET);
      } else {
        win.windowUtils.removeSheetUsingURIString(this[uriProp], win.windowUtils.USER_SHEET);
      }
    } catch {
      try {
        win.windowUtils.removeSheetUsingURIString(this[uriProp], win.windowUtils.USER_SHEET);
      } catch {
        // Sheet already detached
      }
    }
    this[uriProp] = null;
  }

  _loadSheet(win, cssText, uriProp) {
    this._removeSheet(win, uriProp);
    if (!cssText || !win?.windowUtils) return;
    const uriStr = `data:text/css;charset=utf-8,${encodeURIComponent(cssText)}`;
    win.windowUtils.loadSheetUsingURIString(uriStr, win.windowUtils.USER_SHEET);
    this[uriProp] = uriStr;
  }

  _toggleCinema() {
    const win = this.contentWindow;
    if (!win) return;
    if (this._cinemaSheetUri) {
      this._removeSheet(win, "_cinemaSheetUri");
    } else {
      this._loadSheet(win, buildCinemaDimmerCss(), "_cinemaSheetUri");
    }
  }

  async _apply(isLoaded) {
    const win = this.contentWindow;
    const doc = this.document;
    if (!win || !doc || win !== win.top) return;

    const url = doc.location?.href || "";
    if (isLoaded) {
      try {
        const scripts = doc.scripts ? doc.scripts.length : doc.querySelectorAll("script").length;
        const images = doc.images ? doc.images.length : doc.querySelectorAll("img").length;
        this.sendAsyncMessage("HomuraSite:ReportAssetCounts", {
          scripts,
          images,
          url,
        });
      } catch {
        // Ignore detached document
      }
    }

    if (!/^https?:/i.test(url)) return;

    const cfg = await this.sendQuery("HomuraSite:GetConfig");
    if (!cfg) return;

    if (cfg.blockGoogleOneTap && !this._oneTapApplied && win.windowUtils) {
      const uriStr = `data:text/css;charset=utf-8,${encodeURIComponent(ONE_TAP_CSS)}`;
      win.windowUtils.loadSheetUsingURIString(uriStr, win.windowUtils.USER_SHEET);
      this._oneTapApplied = true;
    }

    const isWayback = /^https?:\/\/web\.archive\.org\/web\//i.test(url);
    if (isWayback && cfg.timeTravelStripBanner !== false && !this._wbBannerApplied && win.windowUtils) {
      const wbUri = `data:text/css;charset=utf-8,${encodeURIComponent(WAYBACK_BANNER_CSS)}`;
      win.windowUtils.loadSheetUsingURIString(wbUri, win.windowUtils.USER_SHEET);
      this._wbBannerApplied = true;
    }

    if (!isLoaded) return;

    if (isWayback && !this._reportedWbMiss) {
      const errText = (doc.getElementById("error")?.textContent || "").trim();
      if (/has not archived that url|url has been excluded|wayback machine.*blocked|failed to load/i.test(errText)) {
        this._reportedWbMiss = true;
        this.sendAsyncMessage("HomuraSite:ReportWaybackMiss", { url });
        return;
      }
    }

    const metaScheme = doc.querySelector('meta[name="color-scheme"]')?.getAttribute("content") || "";
    const prefersDarkDeclared = /\bdark\b/i.test(metaScheme);
    const docBgColor = win.getComputedStyle?.(doc.documentElement)?.backgroundColor || "";
    const bodyBgColor = doc.body ? win.getComputedStyle?.(doc.body)?.backgroundColor || "" : "";

    const shouldDarken = shouldAutoDarkenPage({
      mode: cfg.mode,
      url,
      bypassHosts: cfg.bypassHosts,
      docBgColor,
      bodyBgColor,
      prefersDarkDeclared,
    });

    if (shouldDarken) {
      this._loadSheet(win, buildAutoDarkCss({ warmthPct: cfg.warmthPct }), "_darkSheetUri");
      this.sendAsyncMessage("HomuraSite:ReportDarkState", { state: "darkened" });
    } else {
      this._removeSheet(win, "_darkSheetUri");
      this.sendAsyncMessage("HomuraSite:ReportDarkState", {
        state: cfg.mode === "off" ? "off" : "skipped",
      });
    }
  }
}
