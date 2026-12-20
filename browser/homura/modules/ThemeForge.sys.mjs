/**
 * ThemeForge.sys.mjs — Applies Homura Chrome-Only Universal Themes live across
 * all open browser windows, internal about:* pages, and Windows Mica prefs.
 */

import {
  THEME_PRESETS,
  resolveScheduledThemeId,
  sanitizeTheme,
  themeToCssVars,
} from "resource://homura/shared/theme-core.mjs";

const PREF_ACTIVE_THEME = "homura.theme.customJson";
const PREF_SCHEDULE = "homura.theme.scheduleJson";

export const ThemeForge = {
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
    Services.prefs.setBoolPref("widget.windows.mica", Boolean(clean.effects.windowsMica));
    this.applyToAllWindows(clean);
    return clean;
  },

  applyToWindow(win, themeObj = this.getActiveTheme()) {
    const doc = win?.document;
    if (!doc?.documentElement) return;
    const clean = sanitizeTheme(themeObj);
    const vars = themeToCssVars(clean);
    for (const [k, v] of Object.entries(vars)) {
      doc.documentElement.style.setProperty(k, v);
    }
    doc.documentElement.setAttribute("homura-density", clean.geometry.density);
    doc.documentElement.setAttribute("homura-bar-style", clean.geometry.barStyle);
    doc.documentElement.setAttribute("homura-tab-style", clean.geometry.tabStyle);
    doc.documentElement.setAttribute("homura-urlbar-style", clean.geometry.urlbarStyle);
    const atmPref = Services.prefs.getBoolPref("homura.ui.atmosphericMenus", true);
    const glowVal = Number(clean.geometry?.glowIntensity ?? 0.25);
    doc.documentElement.setAttribute("homura-atmospheric-menus", atmPref && glowVal > 0 ? "on" : "flat");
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
