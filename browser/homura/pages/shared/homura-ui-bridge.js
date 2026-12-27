/**
 * Shared UI Bridge for Homura internal pages (Nightfall Hearth, Theme Forge,
 * and Homura Settings). Connects to real Gecko privileged APIs when `window.HomuraHost`
 * is present, or seamlessly runs against localStorage + BroadcastChannel in preview mode.
 */

import { DEFAULT_PINNED_TOOLBAR_BUTTONS } from "../../shared/toolbar-core.mjs";

const THEME_STORAGE_KEY = "homura.preview.theme";
const SETTINGS_STORAGE_KEY = "homura.preview.settings";
const BOOKMARKS_STORAGE_KEY = "homura.preview.bookmarks";
const SCHEDULE_STORAGE_KEY = "homura.preview.schedule";
const START_CONFIG_STORAGE_KEY = "homura.preview.startconfig";
const CHANNEL_NAME = "homura-ui-sync";
let memoryStartConfig = null;

const DEFAULT_BOOKMARKS = [
  { id: "bm-1", title: "Startpage", url: "https://www.startpage.com/", glyph: "SP" },
  { id: "bm-2", title: "YouTube", url: "https://www.youtube.com/", glyph: "YT" },
  { id: "bm-3", title: "Twitch", url: "https://www.twitch.tv/", glyph: "TW" },
  { id: "bm-4", title: "GitHub", url: "https://github.com/", glyph: "GH" },
  { id: "bm-5", title: "uBlock Lists", url: "https://github.com/gorhill/uBlock", glyph: "UB" },
];

const DEFAULT_SETTINGS = {
  privacy: {
    totalCookieProtection: true,
    historyEnabled: false,
    httpsOnly: true,
    webrtcGuard: true,
    dohProvider: "https://dns.quad9.net/dns-query",
    strictAntiFingerprinting: false,
    clearOnExit: false,
    drmEnabled: true,
    passwordVault: true,
    antiAiEnabled: true,
    antiAiGoogleGeminiStrip: true,
    antiAiGoogleClassicUdm14: false,
    antiAiSocialVideoStrip: true,
    antiAiBlockWebNN: true,
    stripTrackingParams: true,
    blockGoogleOneTap: true,
    blockNotifications: true,
    blockAutoplay: true,
    clearDownloadsOnExit: true,
  },
  performance: {
    smolderMinutes: 2,
    ashMinutes: 10,
    streamingShield: true,
    ramCeilingMb: 2048,
    keepAwakeHosts: "",
    ramBadgeEnabled: true,
    ramBadgeDisplayMode: "flame",
    ramBadgeUnitMode: "compact",
    ramBadgeRefreshMs: 2500,
    processMode: "pooled-low-ram",
    hardwareVideoDecode: true,
    restoreNonBurnerSession: false,
  },
  appearance: {
    verticalTabs: false,
    pictureInPicture: true,
    emberParticles: true,
    autoDarkMode: "smart",
    autoDarkWarmth: 6,
    darkPdf: true,
    bookmarksBar: false,
    homepageMode: "homura",
    homepageUrl: "",
    atmosphericMenus: true,
    toolbarButtons: [...DEFAULT_PINNED_TOOLBAR_BUTTONS],
  },
  updates: {
    mode: "security_auto",
    currentVersion: "1.0.0-beta.2 (Gecko Engine)",
    lastChecked: "Never (Auto security checks active)",
    defaultSearch: "Startpage",
    downloadAskAlways: true,
    aboutConfigUnlocked: false,
    videoGrabberEnabled: true,
    videoGrabberQuality: "best",
  },
  timeTravel: {
    enabled: false,
    targetDate: "2012-06-15",
    targetTime: "12:00",
    hideArchiveUrl: true,
    stripBanner: true,
    bypassSearches: true,
  },
};

function getSyncChannel() {
  return typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL_NAME) : null;
}

export const HomuraBridge = {
  hasGeckoHost() {
    return typeof window.HomuraHost !== "undefined";
  },

  applyThemeVarsToDocument(themeVars, density = "compact", atmosphericMenus = null) {
    const root = document.documentElement;
    for (const [key, value] of Object.entries(themeVars || {})) {
      root.style.setProperty(key, value);
    }
    root.setAttribute("homura-density", density);
    const atmPref =
      typeof atmosphericMenus === "boolean"
        ? atmosphericMenus
        : this.loadSettings()?.appearance?.atmosphericMenus !== false;
    const glowAlpha = Number(themeVars?.["--homura-glow-alpha"] ?? 0.25);
    const atmMode = atmPref && glowAlpha > 0 ? "on" : "flat";
    root.setAttribute("homura-menu-backdrop", atmMode);
    root.setAttribute("homura-atmospheric-menus", atmMode);
    if (this.hasGeckoHost()) {
      const iconLink = document.querySelector('link[rel="icon"]');
      if (iconLink) iconLink.href = "chrome://branding/content/favicon.ico";
      document.querySelectorAll("[data-homura-icon]").forEach((img) => {
        img.src = `chrome://branding/content/${img.dataset.homuraIcon}`;
      });
    }
  },

  initLiveThemeSync(fallbackTheme, themeToCssVarsFn, onThemeUpdated = null) {
    if (typeof themeToCssVarsFn === "function") {
      const syncTheme = this.loadTheme(fallbackTheme);
      this.applyThemeVarsToDocument(themeToCssVarsFn(syncTheme), syncTheme?.geometry?.density);
      Promise.all([this.loadThemeAsync(fallbackTheme), this.loadSettingsAsync()]).then(([theme, settings]) => {
        const atm = settings?.appearance?.atmosphericMenus !== false;
        const vars = themeToCssVarsFn(theme);
        this.applyThemeVarsToDocument(vars, theme?.geometry?.density, atm);
        if (typeof onThemeUpdated === "function") onThemeUpdated(theme, vars, atm);
      });
    }

    const handleLive = (theme, cssVars, atm) => {
      if (!cssVars && typeof themeToCssVarsFn === "function" && theme) {
        cssVars = themeToCssVarsFn(theme);
      }
      if (cssVars) {
        this.applyThemeVarsToDocument(cssVars, theme?.geometry?.density || "compact", atm ?? null);
      }
      if (typeof onThemeUpdated === "function") onThemeUpdated(theme, cssVars, atm);
    };

    const ch = getSyncChannel();
    ch?.addEventListener("message", (ev) => {
      const msg = ev.data || {};
      if (msg.type === "theme-updated") {
        handleLive(msg.theme, msg.cssVars, null);
      } else if (msg.type === "settings-updated" && msg.settings?.appearance) {
        const atm = msg.settings.appearance.atmosphericMenus !== false ? "on" : "flat";
        document.documentElement.setAttribute("homura-menu-backdrop", atm);
        document.documentElement.setAttribute("homura-atmospheric-menus", atm);
      }
    });

    window.addEventListener("homura-theme-updated", (ev) => {
      const { theme, cssVars, atmosphericMenus } = ev.detail || {};
      handleLive(theme, cssVars, atmosphericMenus);
    });
  },

  loadTheme(fallbackTheme) {
    try {
      const raw = localStorage.getItem(THEME_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore storage errors
    }
    return fallbackTheme;
  },

  async loadThemeAsync(fallbackTheme) {
    if (this.hasGeckoHost()) {
      try {
        return await window.HomuraHost.getTheme();
      } catch {
        // fall through
      }
    }
    return this.loadTheme(fallbackTheme);
  },

  saveTheme(themeObj, cssVars) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(themeObj));
    } catch {
      // ignore
    }
    if (this.hasGeckoHost()) {
      window.HomuraHost.saveTheme(themeObj).catch(() => {});
    }
    this.applyThemeVarsToDocument(cssVars, themeObj?.geometry?.density);
    const ch = getSyncChannel();
    ch?.postMessage({ type: "theme-updated", theme: themeObj, cssVars });
    ch?.close();
    window.parent?.postMessage({ type: "homura-theme-updated", theme: themeObj, cssVars }, "*");
  },

  async getSavedThemesAsync() {
    if (this.hasGeckoHost() && typeof window.HomuraHost.getSavedThemes === "function") {
      try {
        return await window.HomuraHost.getSavedThemes();
      } catch {
        // fallback to localStorage
      }
    }
    try {
      const raw = localStorage.getItem("homura.savedThemes");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  async saveCustomThemeAsync(themeObj) {
    if (this.hasGeckoHost() && typeof window.HomuraHost.saveCustomTheme === "function") {
      try {
        const list = await window.HomuraHost.saveCustomTheme(themeObj);
        try {
          localStorage.setItem("homura.savedThemes", JSON.stringify(list));
        } catch {}
        return list;
      } catch {
        // fallback
      }
    }
    const prev = await this.getSavedThemesAsync();
    const id =
      themeObj?.id && themeObj.id !== "custom-theme"
        ? themeObj.id
        : `saved-${Date.now().toString(36)}`;
    const item = { ...themeObj, id };
    const next = [item, ...prev.filter((p) => p.id !== item.id)].slice(0, 12);
    try {
      localStorage.setItem("homura.savedThemes", JSON.stringify(next));
    } catch {}
    return next;
  },

  async deleteSavedThemeAsync(id) {
    if (this.hasGeckoHost() && typeof window.HomuraHost.deleteSavedTheme === "function") {
      try {
        const list = await window.HomuraHost.deleteSavedTheme(id);
        try {
          localStorage.setItem("homura.savedThemes", JSON.stringify(list));
        } catch {}
        return list;
      } catch {
        // fallback
      }
    }
    const prev = await this.getSavedThemesAsync();
    const next = prev.filter((p) => p.id !== id);
    try {
      localStorage.setItem("homura.savedThemes", JSON.stringify(next));
    } catch {}
    return next;
  },

  loadSchedule() {
    try {
      const raw = localStorage.getItem(SCHEDULE_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return {
      enabled: false,
      dayStartHour: 7,
      nightStartHour: 19,
      dayThemeId: "cinder-ash",
      nightThemeId: "dark-flames-night",
    };
  },

  saveSchedule(schedule) {
    try {
      localStorage.setItem(SCHEDULE_STORAGE_KEY, JSON.stringify(schedule));
    } catch {
      // ignore
    }
  },

  loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          privacy: { ...DEFAULT_SETTINGS.privacy, ...parsed.privacy },
          performance: { ...DEFAULT_SETTINGS.performance, ...parsed.performance },
          appearance: { ...DEFAULT_SETTINGS.appearance, ...parsed.appearance },
          updates: { ...DEFAULT_SETTINGS.updates, ...parsed.updates },
        };
      }
    } catch {
      // ignore
    }
    return structuredClone(DEFAULT_SETTINGS);
  },

  async loadSettingsAsync() {
    if (this.hasGeckoHost()) {
      try {
        const remote = await window.HomuraHost.getSettings();
        return {
          privacy: { ...DEFAULT_SETTINGS.privacy, ...remote.privacy },
          performance: { ...DEFAULT_SETTINGS.performance, ...remote.performance },
          appearance: { ...DEFAULT_SETTINGS.appearance, ...remote.appearance },
          updates: { ...DEFAULT_SETTINGS.updates, ...remote.updates },
        };
      } catch {
        // fall through
      }
    }
    return this.loadSettings();
  },

  saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
    if (this.hasGeckoHost()) {
      window.HomuraHost.saveSettings(settings).catch(() => {});
    }
    const ch = getSyncChannel();
    ch?.postMessage({ type: "settings-updated", settings });
    ch?.close();
    window.parent?.postMessage({ type: "homura-settings-updated", settings }, "*");
  },

  loadBookmarks() {
    try {
      const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return structuredClone(DEFAULT_BOOKMARKS);
  },

  async loadBookmarksAsync() {
    if (this.hasGeckoHost()) {
      try {
        return await window.HomuraHost.getBookmarks();
      } catch {
        // fall through
      }
    }
    return this.loadBookmarks();
  },

  async addBookmarkAsync(bm) {
    if (this.hasGeckoHost()) {
      return await window.HomuraHost.addBookmark(bm);
    }
    const list = this.loadBookmarks();
    list.push(bm);
    this.saveBookmarks(list);
    return list;
  },

  async removeBookmarkAsync(id) {
    if (this.hasGeckoHost()) {
      return await window.HomuraHost.removeBookmark(id);
    }
    const list = this.loadBookmarks().filter((item) => item.id !== id);
    this.saveBookmarks(list);
    return list;
  },

  saveBookmarks(bookmarks) {
    try {
      localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
    } catch {
      // ignore
    }
  },

  async getSystemFontsAsync() {
    if (this.hasGeckoHost()) {
      try {
        return await window.HomuraHost.getSystemFonts();
      } catch {
        return [];
      }
    }
    return [];
  },

  async getMetricsAsync() {
    if (this.hasGeckoHost()) {
      try {
        return await window.HomuraHost.getMetrics();
      } catch {
        return null;
      }
    }
    return null;
  },

  async checkUpdatesNow() {
    if (this.hasGeckoHost()) {
      return await window.HomuraHost.checkUpdates();
    }
    return {
      status: "up-to-date",
      message: "Check complete: Homura Portable is on the latest build.",
    };
  },

  async getUpdaterStateAsync() {
    if (this.hasGeckoHost() && typeof window.HomuraHost.getUpdaterState === "function") {
      try {
        return await window.HomuraHost.getUpdaterState();
      } catch {
        // fallback
      }
    }
    return null;
  },

  async applyUpdateAsync(opts = {}) {
    if (this.hasGeckoHost() && typeof window.HomuraHost.applyUpdate === "function") {
      try {
        return await window.HomuraHost.applyUpdate(opts);
      } catch (err) {
        return { ok: false, error: String(err?.message || err) };
      }
    }
    return { ok: false, error: "Desktop runtime required to apply wireless updates." };
  },

  openWhatsNew() {
    if (this.hasGeckoHost() && typeof window.HomuraHost.openWhatsNew === "function") {
      window.HomuraHost.openWhatsNew().catch(() => {});
    }
  },

  loadStartConfigSync() {
    try {
      const raw = localStorage.getItem(START_CONFIG_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return {
      welcomeCompleted: false,
      thanksShown: false,
      networkConsentGiven: false,
      city: "",
      region: "",
      country: "",
      lat: "",
      lon: "",
      localFeedEnabled: true,
      newsScope: "blend",
      newsLayout: "magazine",
      showThumbnails: true,
      refreshPolicy: "auto",
      activeTopic: "local",
      customTopicKeyword: "",
      openInBurner: false,
      savedRegions: [],
      customFeeds: [],
      selectedSources: [],
      sourceMode: "blended",
      activeInterestFilter: "",
      interests: [],
      autoLoadMore: false,
      mutedSources: [],
      mutedKeywords: [],
      tempUnit: "C",
      backdrop: "starry-ember",
    };
  },

  async getStartConfigAsync() {
    if (this.hasGeckoHost()) {
      try {
        const remote = await window.HomuraHost.getStartConfig();
        if (remote && typeof remote === "object") {
          memoryStartConfig = remote;
          return remote;
        }
      } catch {
        // fall through
      }
    }
    let sessionDismissed = false;
    try {
      sessionDismissed = sessionStorage.getItem("homura.preview.tourDismissed") === "true";
    } catch {
      sessionDismissed = false;
    }
    const merged = { ...(memoryStartConfig || this.loadStartConfigSync()), tourDismissedThisLaunch: sessionDismissed };
    memoryStartConfig = merged;
    return merged;
  },

  async saveStartConfigAsync(patch) {
    const cleanPatch = patch || {};
    if (this.hasGeckoHost()) {
      try {
        const updated = await window.HomuraHost.saveStartConfig(cleanPatch);
        if (updated && typeof updated === "object") {
          memoryStartConfig = updated;
          return updated;
        }
      } catch {
        // fall through to in-memory merge
      }
    }
    const base = memoryStartConfig || this.loadStartConfigSync();
    const { tourDismissedThisLaunch: _ignored, ...persistable } = { ...base, ...cleanPatch };
    try {
      localStorage.setItem(START_CONFIG_STORAGE_KEY, JSON.stringify(persistable));
      if ("tourDismissedThisLaunch" in cleanPatch) {
        sessionStorage.setItem("homura.preview.tourDismissed", String(Boolean(cleanPatch.tourDismissedThisLaunch)));
      } else if ("welcomeCompleted" in cleanPatch && !cleanPatch.welcomeCompleted) {
        sessionStorage.removeItem("homura.preview.tourDismissed");
      }
    } catch {
      // ignore
    }
    const result = {
      ...persistable,
      tourDismissedThisLaunch: Boolean(cleanPatch.tourDismissedThisLaunch ?? base.tourDismissedThisLaunch),
    };
    memoryStartConfig = result;
    return result;
  },

  async detectCityAsync() {
    if (this.hasGeckoHost()) {
      try {
        return await window.HomuraHost.detectCity();
      } catch {
        return null;
      }
    }
    return null;
  },

  async discoverNewsSourceAsync(input, label = "") {
    if (this.hasGeckoHost() && window.HomuraHost.discoverNewsSource) {
      try {
        return await window.HomuraHost.discoverNewsSource({ input, label });
      } catch {
        return { ok: false, error: "Could not resolve source." };
      }
    }
    const clean = String(input || "").trim();
    if (!clean) return { ok: false, error: "Enter an outlet, site, or RSS URL." };
    const isHttps = /^https:\/\//i.test(clean);
    return {
      ok: true,
      kind: isHttps ? "rss" : "outlet",
      url: clean,
      label: String(label || "").trim() || clean.replace(/^https?:\/\/(www\.)?/i, "").split("/")[0],
      itemCount: 0,
    };
  },

  async getLocalBriefingAsync(req) {
    if (this.hasGeckoHost()) {
      try {
        return await window.HomuraHost.getLocalBriefing(req);
      } catch {
        return null;
      }
    }
    return null;
  },

  requestExtinguish() {
    if (this.hasGeckoHost()) {
      window.HomuraHost.extinguish().catch(() => {});
      return;
    }
    const ch = getSyncChannel();
    ch?.postMessage({ type: "extinguish-ram" });
    ch?.close();
    window.parent?.postMessage({ type: "homura-extinguish-ram" }, "*");
  },

  requestBurnerTab() {
    if (this.hasGeckoHost()) {
      window.HomuraHost.openBurnerTab().catch(() => {});
      return;
    }
    window.parent?.postMessage({ type: "homura-open-burner" }, "*");
  },

  openRoute(route) {
    if (this.hasGeckoHost() || window.parent === window) {
      window.location.href = route;
      return;
    }
    window.parent?.postMessage({ type: "homura-navigate", url: route }, "*");
  },

  openInternalTab(route) {
    if (this.hasGeckoHost()) {
      window.HomuraHost.openUrl(route).catch(() => {
        window.location.href = route;
      });
      return;
    }
    this.openRoute(route);
  },

  async clearAllSiteDataAsync() {
    if (this.hasGeckoHost()) {
      return await window.HomuraHost.clearAllSiteData();
    }
    return true;
  },

  async getSiteExceptionsAsync() {
    if (this.hasGeckoHost()) {
      return await window.HomuraHost.getSiteExceptions();
    }
    return { antiAi: [], darkMode: [] };
  },

  async resetSiteExceptionsAsync() {
    if (this.hasGeckoHost()) {
      return await window.HomuraHost.resetSiteExceptions();
    }
    return { antiAi: [], darkMode: [] };
  },

  async exportBackupAsync(opts = {}) {
    if (this.hasGeckoHost()) {
      return await window.HomuraHost.exportBackup(opts);
    }
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      theme: this.loadTheme(null),
      settings: this.loadSettings(),
      bookmarks: this.loadBookmarks(),
      startpage: this.loadStartConfigSync(),
    };
  },

  async importBackupAsync(bundle) {
    if (this.hasGeckoHost()) {
      return await window.HomuraHost.importBackup(bundle);
    }
    if (bundle?.settings) this.saveSettings(bundle.settings);
    if (bundle?.bookmarks) this.saveBookmarks(bundle.bookmarks);
    return true;
  },

  setTourSpotlight(payload) {
    if (this.hasGeckoHost()) {
      window.HomuraHost.setTourSpotlight?.(payload).catch(() => {});
    }
  },

  openUrlInBurner(url) {
    if (this.hasGeckoHost() && window.HomuraHost.openUrlInBurner) {
      window.HomuraHost.openUrlInBurner(url).catch(() => {});
      return;
    }
    this.requestBurnerTab();
  },

  async getUblockStateAsync() {
    if (this.hasGeckoHost() && window.HomuraHost.getUblockState) {
      try {
        return await window.HomuraHost.getUblockState();
      } catch {
        // fallback below
      }
    }
    return { installed: true, enabled: true, version: "1.61.2" };
  },

  async setUblockEnabledAsync(enabled) {
    if (this.hasGeckoHost() && window.HomuraHost.setUblockEnabled) {
      try {
        return await window.HomuraHost.setUblockEnabled(Boolean(enabled));
      } catch {
        // ignore
      }
    }
    return { installed: true, enabled: Boolean(enabled), version: "1.61.2" };
  },

  async getArcadeStateAsync() {
    if (this.hasGeckoHost() && window.HomuraHost.getArcadeState) {
      try {
        return await window.HomuraHost.getArcadeState();
      } catch {
        // fallback below
      }
    }
    try {
      return {
        bestScore: Number(localStorage.getItem("homura.arcade.bestScore") || 0) || 0,
        sfxEnabled: localStorage.getItem("homura.arcade.sfxEnabled") !== "false",
      };
    } catch {
      return { bestScore: 0, sfxEnabled: true };
    }
  },

  async saveArcadeStateAsync(patch = {}) {
    try {
      if ("bestScore" in patch) {
        const cur = Number(localStorage.getItem("homura.arcade.bestScore") || 0) || 0;
        if (patch.bestScore > cur) localStorage.setItem("homura.arcade.bestScore", String(patch.bestScore));
      }
      if ("sfxEnabled" in patch) {
        localStorage.setItem("homura.arcade.sfxEnabled", String(Boolean(patch.sfxEnabled)));
      }
    } catch {
      // Null-principal about: pages rely cleanly on HomuraHost parent prefs
    }
    if (this.hasGeckoHost() && window.HomuraHost.saveArcadeState) {
      try {
        return await window.HomuraHost.saveArcadeState(patch);
      } catch {
        // ignore
      }
    }
    return this.getArcadeStateAsync();
  },

  async getTimeTravelStateAsync() {
    if (this.hasGeckoHost() && window.HomuraHost.getTimeTravelState) {
      try {
        return await window.HomuraHost.getTimeTravelState();
      } catch {
        // fallback
      }
    }
    return { ...DEFAULT_SETTINGS.timeTravel, bypassHosts: [] };
  },

  async setTimeTravelStateAsync(patch = {}) {
    if (this.hasGeckoHost() && window.HomuraHost.setTimeTravelState) {
      try {
        return await window.HomuraHost.setTimeTravelState(patch);
      } catch {
        // fallback
      }
    }
    return { ...DEFAULT_SETTINGS.timeTravel, ...patch, bypassHosts: [] };
  },

  async timeTravelBypassAndLoadAsync(url) {
    if (this.hasGeckoHost() && window.HomuraHost.timeTravelBypassAndLoad) {
      try {
        return await window.HomuraHost.timeTravelBypassAndLoad(url);
      } catch {
        // fallback
      }
    }
    if (url) window.location.href = url;
    return true;
  },

  async timeTravelNavigateAsync(opts = {}) {
    if (this.hasGeckoHost() && window.HomuraHost.timeTravelNavigate) {
      try {
        return await window.HomuraHost.timeTravelNavigate(opts);
      } catch {
        // fallback
      }
    }
    if (opts.archiveUrl) window.location.href = opts.archiveUrl;
    return true;
  },

  async importBrowserDataAsync(payload = {}) {
    if (this.hasGeckoHost() && window.HomuraHost.importBrowserData) {
      try {
        return await window.HomuraHost.importBrowserData(payload);
      } catch (err) {
        return { ok: false, error: String(err), importedCount: 0 };
      }
    }
    return { ok: false, importedCount: 0, totalFound: 0 };
  },

  async discoverBrowserSourcesAsync() {
    if (this.hasGeckoHost() && typeof window.HomuraHost.discoverBrowserSources === "function") {
      try {
        return await window.HomuraHost.discoverBrowserSources();
      } catch {
        return [];
      }
    }
    return [];
  },

  async runBrowserMigrationAsync(opts = {}) {
    if (this.hasGeckoHost() && typeof window.HomuraHost.runBrowserMigration === "function") {
      try {
        return await window.HomuraHost.runBrowserMigration(opts);
      } catch (err) {
        return { ok: false, error: String(err), counts: {} };
      }
    }
    return { ok: false, error: "Desktop runtime required for full browser migration.", counts: {} };
  },

  async getDefaultBrowserStateAsync() {
    if (this.hasGeckoHost() && window.HomuraHost.getDefaultBrowserState) {
      try {
        return await window.HomuraHost.getDefaultBrowserState();
      } catch {
        // ignore
      }
    }
    return { supported: false, isDefault: false };
  },

  async setDefaultBrowserAsync() {
    if (this.hasGeckoHost() && window.HomuraHost.setDefaultBrowser) {
      try {
        return await window.HomuraHost.setDefaultBrowser();
      } catch (err) {
        return { ok: false, error: String(err) };
      }
    }
    return { ok: false, isDefault: false };
  },

  async getVideoGrabberStateAsync() {
    if (this.hasGeckoHost() && window.HomuraHost.getVideoGrabberState) {
      try {
        return await window.HomuraHost.getVideoGrabberState();
      } catch {
        // ignore
      }
    }
    return { enabled: true, hasYtDlp: false, hasFfmpeg: false };
  },

  async installVideoGrabberToolsAsync() {
    if (this.hasGeckoHost() && window.HomuraHost.installVideoGrabberTools) {
      try {
        return await window.HomuraHost.installVideoGrabberTools();
      } catch (err) {
        return { ok: false, error: String(err) };
      }
    }
    return { ok: false, error: "Desktop Gecko runtime required for tool installation." };
  },

  subscribeUpdates(handler) {
    const ch = getSyncChannel();
    if (ch) {
      ch.onmessage = (ev) => handler(ev.data);
    }
    const msgHandler = (ev) => {
      if (ev.data?.type?.startsWith("homura-")) handler(ev.data);
    };
    const geckoThemeHandler = (ev) => {
      if (ev.detail) handler({ type: "homura-theme-updated", ...ev.detail });
    };
    window.addEventListener("message", msgHandler);
    window.addEventListener("homura-theme-updated", geckoThemeHandler);
    return () => {
      ch?.close();
      window.removeEventListener("message", msgHandler);
      window.removeEventListener("homura-theme-updated", geckoThemeHandler);
    };
  },
};
