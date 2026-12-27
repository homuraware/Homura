/**
 * ThemeForge.sys.mjs — Applies Homura Chrome-Only Universal Themes live across
 * all open browser windows, internal about:* pages, and Windows Mica prefs.
 */

import {
  THEME_PRESETS,
  resolveChromeGlitter,
  resolveSceneStyle,
  resolveScheduledThemeId,
  sanitizeTheme,
  themeToCssVars,
} from "resource://homura/shared/theme-core.mjs";

const PREF_ACTIVE_THEME = "homura.theme.customJson";
const PREF_SCHEDULE = "homura.theme.scheduleJson";

const MENU_RASTER_CACHE = new Map();
const MENU_RASTER_PENDING = new Set();

function extractDataSvgUri(cssUrlValue) {
  if (typeof cssUrlValue !== "string") return "";
  const m = cssUrlValue.match(/^url\("((?:data:image\/svg\+xml,)[^"]+)"\)$/);
  return m ? m[1] : "";
}

function getOrRasterizeMenuToken(win, varName, svgCssValue) {
  const rawUri = extractDataSvgUri(svgCssValue);
  if (!rawUri) return svgCssValue;
  const isFull = varName === "--homura-menu-bg-full";
  const cacheKey = `${isFull ? "full" : "compact"}|${rawUri}`;
  const cached = MENU_RASTER_CACHE.get(cacheKey);
  if (cached) return cached;

  if (!win || !win.Image || !win.document?.createElementNS || MENU_RASTER_PENDING.has(cacheKey)) {
    return svgCssValue;
  }
  MENU_RASTER_PENDING.add(cacheKey);
  try {
    const img = new win.Image();
    img.onload = () => {
      MENU_RASTER_PENDING.delete(cacheKey);
      try {
        let rasterCss = MENU_RASTER_CACHE.get(cacheKey);
        if (!rasterCss) {
          const w = isFull ? 768 : 512;
          const h = isFull ? 480 : 320;
          const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, w, h);
          let dataUrl = "";
          try {
            dataUrl = canvas.toDataURL("image/webp", 0.9);
          } catch {
            dataUrl = "";
          }
          if (!dataUrl.startsWith("data:image/webp")) {
            dataUrl = canvas.toDataURL("image/png");
          }
          rasterCss = `url("${dataUrl}")`;
          if (MENU_RASTER_CACHE.size >= 16) {
            const oldest = MENU_RASTER_CACHE.keys().next().value;
            MENU_RASTER_CACHE.delete(oldest);
          }
          MENU_RASTER_CACHE.set(cacheKey, rasterCss);
        }
        for (const wItem of Services.wm.getEnumerator(null)) {
          const rootStyle = wItem?.document?.documentElement?.style;
          if (rootStyle && rootStyle.getPropertyValue(varName) === svgCssValue) {
            rootStyle.setProperty(varName, rasterCss);
          }
        }
      } catch {
        // Keep SVG fallback on canvas restriction
      }
    };
    img.onerror = () => {
      MENU_RASTER_PENDING.delete(cacheKey);
    };
    img.src = rawUri;
  } catch {
    MENU_RASTER_PENDING.delete(cacheKey);
  }
  return svgCssValue;
}

export const ThemeForge = {
  resolveCssVars(themeObj = this.getActiveTheme(), win = null) {
    const clean = sanitizeTheme(themeObj);
    const vars = themeToCssVars(clean);
    const targetWin = win || Services.wm.getMostRecentWindow("navigator:browser");
    for (const key of ["--homura-menu-bg-compact", "--homura-menu-bg-full"]) {
      vars[key] = getOrRasterizeMenuToken(targetWin, key, vars[key]);
    }
    return vars;
  },
  getActiveTheme() {
    const raw = Services.prefs.getStringPref(PREF_ACTIVE_THEME, "");
    if (raw) {
      try {
        return sanitizeTheme(JSON.parse(raw));
      } catch {
        // Fall through to preset
      }
    }
    const presetId = Services.prefs.getStringPref("homura.theme.activePreset", "dark-flames-night");
    return sanitizeTheme(THEME_PRESETS[presetId] || THEME_PRESETS["dark-flames-night"]);
  },

  saveAndApplyTheme(themeObj) {
    const clean = sanitizeTheme(themeObj);
    Services.prefs.setStringPref(PREF_ACTIVE_THEME, JSON.stringify(clean));
    Services.prefs.setStringPref(
      "homura.theme.activePreset",
      THEME_PRESETS[clean.id] ? clean.id : "custom"
    );
    Services.prefs.setBoolPref(
      "widget.windows.mica",
      Boolean(clean.effects.windowsMica) && clean.geometry.barStyle === "frosted-mica"
    );
    this.applyToAllWindows(clean);
    return clean;
  },

  applyToWindow(win, themeObj = this.getActiveTheme()) {
    const doc = win?.document;
    if (!doc?.documentElement) return;
    const clean = sanitizeTheme(themeObj);
    const vars = themeToCssVars(clean);
    for (const [k, v] of Object.entries(vars)) {
      const resolved =
        k === "--homura-menu-bg-compact" || k === "--homura-menu-bg-full"
          ? getOrRasterizeMenuToken(win, k, v)
          : v;
      doc.documentElement.style.setProperty(k, resolved);
    }
    doc.documentElement.setAttribute("homura-theme-preset", clean.id);
    doc.documentElement.setAttribute("homura-scene-style", resolveSceneStyle(clean));
    const reduceMotion = Services.prefs.getBoolPref("homura.ui.reduceMotion", false);
    doc.documentElement.setAttribute("homura-reduce-motion", reduceMotion ? "true" : "false");
    doc.documentElement.setAttribute(
      "homura-chrome-glitter",
      reduceMotion ? "none" : resolveChromeGlitter(clean)
    );
    doc.documentElement.setAttribute("homura-density", clean.geometry.density);
    doc.documentElement.setAttribute("homura-bar-style", clean.geometry.barStyle);
    doc.documentElement.setAttribute("homura-tab-style", clean.geometry.tabStyle);
    doc.documentElement.setAttribute("homura-urlbar-style", clean.geometry.urlbarStyle);
    const atmPref = Services.prefs.getBoolPref("homura.ui.atmosphericMenus", true);
    const glowVal = Number(clean.geometry?.glowIntensity ?? 0.25);
    const atmMode = atmPref && glowVal > 0 ? "on" : "flat";
    doc.documentElement.setAttribute("homura-atmospheric-menus", atmMode);
    const wantMica = Boolean(clean.effects?.windowsMica) && clean.geometry?.barStyle === "frosted-mica";
    if (Services.prefs.getBoolPref("widget.windows.mica", false) !== wantMica) {
      Services.prefs.setBoolPref("widget.windows.mica", wantMica);
    }
    doc.documentElement.setAttribute("homura-menu-backdrop", atmMode);
  },

  applyToAllWindows(themeObj = this.getActiveTheme()) {
    const clean = sanitizeTheme(themeObj);
    for (const win of Services.wm.getEnumerator(null)) {
      this.applyToWindow(win, clean);
    }
    Services.obs.notifyObservers(null, "homura-theme-updated", JSON.stringify(clean));
  },

  evaluateSchedule() {
    const raw = Services.prefs.getStringPref(PREF_SCHEDULE, "");
    if (!raw) return;
    try {
      const schedule = JSON.parse(raw);
      const targetId = resolveScheduledThemeId(schedule, new Date().getHours());
      if (targetId && THEME_PRESETS[targetId]) {
        const current = this.getActiveTheme();
        if (current.id !== targetId) {
          this.saveAndApplyTheme(THEME_PRESETS[targetId]);
        }
      }
    } catch {
      // Ignore invalid schedule JSON
    }
  },
};
