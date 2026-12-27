/**
 * HomuraPagesParent.sys.mjs — Bridges Homura internal pages (Nightfall Hearth,
 * Theme Forge, Homura Settings) directly to real Gecko Services.prefs,
 * PlacesUtils.bookmarks, nsIFontEnumerator, ThermalEngine, and HomuraUpdater.
 */

import {
  HOMURA_NEWTAB_URL,
  HOMURA_VERSION,
  parseHomepagePref,
  resolveHomepagePref,
  SETTINGS_PREF_MAP,
} from "resource://homura/shared/updater-core.mjs";
import { setTourSpotlight } from "resource://homura/HomuraBootstrap.sys.mjs";
import {
  buildFallbackBriefing,
  buildRssFeedDescriptors,
  cleanNewsHeadline,
  dedupeAndFilterArticles,
  extractAlternateRssFromHtml,
  extractOgImageFromHtml,
  formatRelativeTime,
  formatTemp,
  getSearchProvider,
  inferCityFromTimezone,
  isSectionIndexHeadline,
  isSponsoredNewsItem,
  normalizeCountryName,
  normalizeNewsSourceInput,
  sanitizeImageUrl,
  stripHtmlTags,
  unwrapNewsRedirectUrl,
  wmoWeatherInfo,
} from "resource://homura/shared/startpage-core.mjs";
import { ThemeForge } from "resource://homura/ThemeForge.sys.mjs";
import { HomuraProfiles } from "resource://homura/HomuraProfiles.sys.mjs";
import { BrowserMigrationEngine } from "resource://homura/BrowserMigrationEngine.sys.mjs";
import { sanitizeTheme } from "resource://homura/shared/theme-core.mjs";
import { HomuraUpdater } from "resource://homura/HomuraUpdater.sys.mjs";
import { BurnerTabs } from "resource://homura/BurnerTabs.sys.mjs";
import { TimeTravelEngine } from "resource://homura/TimeTravelEngine.sys.mjs";
import { HomuraVideoGrabber } from "resource://homura/HomuraVideoGrabber.sys.mjs";
import { buildWaybackUrl, formatWaybackTimestamp } from "resource://homura/shared/time-travel-core.mjs";
import {
  parseChromiumBookmarksJson,
  parseLoginsCsv,
  parseNetscapeBookmarksHtml,
} from "resource://homura/shared/importer-core.mjs";
import {
  DEFAULT_PINNED_TOOLBAR_BUTTONS,
  parsePinnedToolbarButtons,
} from "resource://homura/shared/toolbar-core.mjs";
import {
  CURATED_RECOMMENDED_ADDONS,
  buildAmoApiUrl,
  buildAmoListingUrl,
  detectThemeCompatibilityConflict,
  getCuratedAddonById,
} from "resource://homura/shared/recommended-addons-core.mjs";
import { showThemeConflictPopup } from "resource://homura/WorkspaceAndTools.sys.mjs";

const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
const { setTimeout, clearTimeout } = ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
const BRIEFING_CACHE = new Map();
const BRIEFING_TTL_MS = 10 * 60_000;
const TONES = ["ember", "sky", "crimson", "violet"];
const UBLOCK_ADDON_ID = "uBlock0@raymondhill.net";
let TOUR_DISMISSED_THIS_LAUNCH = false;
const ACTIVE_THEME_PARENTS = new Set();
let THEME_OBS_REGISTERED = false;

function broadcastThemeToOpenPages(rawThemeJson) {
  let theme = ThemeForge.getActiveTheme();
  if (rawThemeJson) {
    try {
      theme = JSON.parse(rawThemeJson);
    } catch {
      // fall back to active theme
    }
  }
  const atmPref = Services.prefs.getBoolPref("homura.ui.atmosphericMenus", true);
  const atmosphericMenus = atmPref && Number(theme?.geometry?.glowIntensity ?? 0.25) > 0;
  const backdrop = Services.prefs.getStringPref("homura.startpage.backdrop", "starry-ember");
  const payload = {
    theme,
    cssVars: ThemeForge.resolveCssVars(theme),
    atmosphericMenus,
    backdrop,
  };
  for (const parent of [...ACTIVE_THEME_PARENTS]) {
    if (!parent?.browsingContext || parent.browsingContext.isDiscarded) {
      ACTIVE_THEME_PARENTS.delete(parent);
      continue;
    }
    try {
      parent.sendAsyncMessage("HomuraPages:ThemeUpdated", payload);
    } catch {
      ACTIVE_THEME_PARENTS.delete(parent);
    }
  }
}

function ensureThemeBroadcastObserver() {
  if (THEME_OBS_REGISTERED) return;
  THEME_OBS_REGISTERED = true;
  Services.obs.addObserver((_subject, _topic, data) => {
    broadcastThemeToOpenPages(data);
  }, "homura-theme-updated");
}

function getJsonPref(prefName, fallback = []) {
  try {
    const parsed = JSON.parse(Services.prefs.getStringPref(prefName, "[]"));
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function setJsonPref(prefName, value) {
  Services.prefs.setStringPref(prefName, JSON.stringify(Array.isArray(value) ? value : []));
}

async function getUblockAddon() {
  try {
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    return await AddonManager.getAddonByID(UBLOCK_ADDON_ID);
  } catch {
    return null;
  }
}

async function readUblockState() {
  const addon = await getUblockAddon();
  if (!addon) {
    return { installed: false, enabled: false, version: "" };
  }
  return {
    installed: true,
    enabled: Boolean(addon.isActive || !addon.userDisabled),
    version: String(addon.version || ""),
  };
}

async function syncDefaultSearchEngine(engineId) {
  try {
    await Services.search.init();
    const provider = getSearchProvider(engineId);
    const engines = await Services.search.getEngines();
    const want = provider.id.toLowerCase();
    let target = engines.find((e) => e.name.toLowerCase() === want);
    if (!target && provider.id === "Google Classic (No AI)") {
      target = engines.find((e) => e.name.toLowerCase().includes("google classic"));
    }
    if (!target && provider.urlTemplate && typeof Services.search.addUserEngine === "function") {
      try {
        target = await Services.search.addUserEngine({
          name: provider.id,
          url: provider.urlTemplate,
        });
      } catch {
        // Ignore if runtime build uses a different signature
      }
    }
    if (target && typeof Services.search.setDefault === "function") {
      await Services.search.setDefault(target, Ci.nsISearchService.CHANGE_REASON_USER);
    }
  } catch {
    // Safe fallback if Services.search isn't initialized yet
  }
}

async function fetchOmit(url, chromeWin, asJson, timeoutMs = 4500) {
  const fetchFn = typeof fetch === "function" ? fetch : chromeWin?.fetch?.bind(chromeWin);
  if (!fetchFn) return asJson ? null : "";
  const AbortCtrl = typeof AbortController === "function" ? AbortController : chromeWin?.AbortController;
  const ctrl = AbortCtrl ? new AbortCtrl() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const opts = { credentials: "omit", cache: "no-store" };
    if (ctrl) opts.signal = ctrl.signal;
    const resp = await fetchFn(url, opts);
    if (!resp.ok) return asJson ? null : "";
    return asJson ? await resp.json() : await resp.text();
  } catch {
    return asJson ? null : "";
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

function parseRssArticles(xmlText, chromeWin, opts = {}) {
  if (!xmlText) return [];
  const ParserCtor = typeof DOMParser !== "undefined" ? DOMParser : chromeWin?.DOMParser;
  if (!ParserCtor) return [];
  const xmlDoc = new ParserCtor().parseFromString(xmlText, "text/xml");
  const rssItems = Array.from(xmlDoc.getElementsByTagName("item"));
  const items = rssItems.length > 0 ? rssItems : Array.from(xmlDoc.getElementsByTagName("entry"));
  const limit = Math.max(1, Number(opts.maxItems) || 8);
  const articles = [];
  for (const item of items) {
    const rawTitle = stripHtmlTags(item.getElementsByTagName("title")[0]?.textContent || "");
    const linkEl = item.getElementsByTagName("link")[0];
    const rawLink = (linkEl?.getAttribute?.("href") || linkEl?.textContent || "").trim();
    const rawDesc =
      item.getElementsByTagName("description")[0]?.textContent ||
      item.getElementsByTagName("summary")[0]?.textContent ||
      item.getElementsByTagName("content")[0]?.textContent ||
      "";
    const pubDate =
      item.getElementsByTagName("pubDate")[0]?.textContent ||
      item.getElementsByTagName("published")[0]?.textContent ||
      item.getElementsByTagName("updated")[0]?.textContent ||
      "";
    let source = stripHtmlTags(
      item.getElementsByTagName("News:Source")[0]?.textContent ||
      item.getElementsByTagName("source")[0]?.textContent ||
      item.getElementsByTagName("author")[0]?.textContent ||
      ""
    );
    let title = rawTitle;
    if (!source && rawTitle.includes(" - ")) {
      const idx = rawTitle.lastIndexOf(" - ");
      if (idx > 12) {
        source = rawTitle.slice(idx + 3).trim();
        title = rawTitle.slice(0, idx).trim();
      }
    }
    const url = unwrapNewsRedirectUrl(rawLink);
    if (!title || !url) continue;
    if (!source) {
      try {
        source = new URL(url).hostname.replace(/^www\./, "");
      } catch {
        source = "News";
      }
    }
    title = cleanNewsHeadline(title, source);
    if (!title || isSectionIndexHeadline(title, url)) continue;
    const contentEncoded =
      item.getElementsByTagName("content:encoded")[0]?.textContent ||
      item.getElementsByTagNameNS("*", "encoded")[0]?.textContent ||
      "";
    const imgMatch = `${rawDesc} ${contentEncoded}`.match(/<img[^>]+src=["']([^"']+)["']/i);
    const nsImage =
      item.getElementsByTagName("News:Image")[0]?.textContent ||
      item.getElementsByTagNameNS("*", "Image")[0]?.textContent ||
      "";
    const mediaContent =
      item.getElementsByTagName("media:content")[0]?.getAttribute("url") ||
      item.getElementsByTagNameNS("*", "content")[0]?.getAttribute("url") ||
      "";
    const mediaThumb =
      item.getElementsByTagName("media:thumbnail")[0]?.getAttribute("url") ||
      item.getElementsByTagNameNS("*", "thumbnail")[0]?.getAttribute("url") ||
      "";
    const encEl = item.getElementsByTagName("enclosure")[0];
    const encType = String(encEl?.getAttribute("type") || "").toLowerCase();
    const encUrl = !encType || encType.startsWith("image/") ? encEl?.getAttribute("url") || "" : "";
    const itunesImg =
      item.getElementsByTagName("itunes:image")[0]?.getAttribute("href") ||
      item.getElementsByTagNameNS("*", "image")[0]?.getAttribute("href") ||
      "";
    let rawImage = String(nsImage || mediaContent || mediaThumb || encUrl || itunesImg || imgMatch?.[1] || "").trim();
    if (rawImage && !/^https?:\/\//i.test(rawImage)) {
      try {
        rawImage = new URL(rawImage, url).href;
      } catch {
        rawImage = "";
      }
    }
    const parsedTs = Date.parse(pubDate);
    const entry = {
      title,
      summary: stripHtmlTags(rawDesc).slice(0, 170),
      source,
      publishedAgo: formatRelativeTime(pubDate),
      pubDateMs: Number.isFinite(parsedTs) ? parsedTs : Date.now(),
      feedTag: String(opts.feedTag || "").trim(),
      url,
      imageUrl: sanitizeImageUrl(rawImage),
      accentTone: TONES[articles.length % TONES.length],
    };
    if (isSponsoredNewsItem(entry)) continue;
    articles.push(entry);
    if (articles.length >= limit) break;
  }
  return articles;
}

/**
 * Hydrate missing RSS thumbnails from publisher OpenGraph / Twitter card metadata.
 */
async function hydrateArticleThumbnails(articles, chromeWin, maxHydrate = 18) {
  if (!Array.isArray(articles) || articles.length === 0) return;
  const targets = [];
  for (const art of articles) {
    if (!art || art.imageUrl || !art.url) continue;
    try {
      const host = new URL(art.url).hostname.toLowerCase();
      if (host.endsWith("news.google.com")) continue;
    } catch {
      continue;
    }
    targets.push(art);
    if (targets.length >= maxHydrate) break;
  }
  if (targets.length === 0) return;

  await Promise.allSettled(
    targets.map(async (art) => {
      const html = await fetchOmit(art.url, chromeWin, false, 2400);
      const found = extractOgImageFromHtml(html, art.url);
      if (found) art.imageUrl = found;
    })
  );
}

function readPrefValue(spec) {
  if (spec.type === "bool") return Services.prefs.getBoolPref(spec.pref, false);
  if (spec.type === "int") return Services.prefs.getIntPref(spec.pref, 0);
  return Services.prefs.getStringPref(spec.pref, "");
}

function writePrefValue(spec, value) {
  if (spec.type === "bool") Services.prefs.setBoolPref(spec.pref, Boolean(value));
  else if (spec.type === "int") Services.prefs.setIntPref(spec.pref, Number(value) || 0);
  else Services.prefs.setStringPref(spec.pref, String(value ?? ""));
}

export class HomuraPagesParent extends JSWindowActorParent {
  actorCreated() {
    ensureThemeBroadcastObserver();
    ACTIVE_THEME_PARENTS.add(this);
  }

  didDestroy() {
    ACTIVE_THEME_PARENTS.delete(this);
    if (this._curatedAddonListener) {
      try {
        const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
        AddonManager.removeAddonListener(this._curatedAddonListener);
      } catch {
        // Ignore shutdown errors
      }
      this._curatedAddonListener = null;
    }
  }

  _sendCuratedEvent(payload) {
    try {
      if (!this.browsingContext || this.browsingContext.isDiscarded) return;
      this.sendAsyncMessage("HomuraPages:CuratedAddonEvent", payload);
    } catch {
      // Ignore if actor already tore down
    }
  }

  _ensureCuratedAddonListener() {
    if (this._curatedAddonListener) return;
    try {
      const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
      const curatedIds = new Set(CURATED_RECOMMENDED_ADDONS.map((a) => a.id));
      const notify = (addon, overrides = {}) => {
        if (!addon?.id) return;
        if (addon.id !== UBLOCK_ADDON_ID && !curatedIds.has(addon.id)) return;
        this._sendCuratedEvent({
          kind: "addon-changed",
          id: addon.id,
          installed: true,
          enabled: Boolean(addon.isActive),
          version: addon.version || "",
          ...overrides,
        });
      };
      this._curatedAddonListener = {
        onInstalled: (addon) => notify(addon),
        onUninstalled: (addon) => notify(addon, { installed: false, enabled: false }),
        onEnabled: (addon) => notify(addon),
        onDisabled: (addon) => notify(addon),
      };
      AddonManager.addAddonListener(this._curatedAddonListener);
    } catch {
      // Ignore listener registration errors
    }
  }

  _getChromeWindow() {
    return this.browsingContext?.top?.embedderElement?.ownerGlobal || Services.wm.getMostRecentBrowserWindow();
  }

  _readStartConfig() {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const inferred = inferCityFromTimezone(tz);
    const savedCity = Services.prefs.getStringPref("homura.startpage.city", "");
    const savedRegion = Services.prefs.getStringPref("homura.startpage.region", "");
    const savedCountry = Services.prefs.getStringPref("homura.startpage.country", "");
    return {
      welcomeCompleted: Services.prefs.getBoolPref("homura.welcome.completed", false),
      thanksShown: Services.prefs.getBoolPref("homura.welcome.thanksShown", false),
      networkConsentGiven: Services.prefs.getBoolPref("homura.startpage.networkConsentGiven", false),
      tourDismissedThisLaunch: TOUR_DISMISSED_THIS_LAUNCH,
      city: savedCity || inferred.city,
      region: savedRegion || (savedCity ? "" : inferred.region || ""),
      country: savedCountry || (savedCity ? "" : inferred.country || ""),
      lat: Services.prefs.getStringPref("homura.startpage.lat", "") || (inferred.lat ?? ""),
      lon: Services.prefs.getStringPref("homura.startpage.lon", "") || (inferred.lon ?? ""),
      localFeedEnabled: Services.prefs.getBoolPref("homura.startpage.localFeedEnabled", true),
      newsScope: Services.prefs.getStringPref("homura.startpage.newsScope", "blend"),
      newsLayout: Services.prefs.getStringPref("homura.startpage.newsLayout", "magazine"),
      showThumbnails: Services.prefs.getBoolPref("homura.startpage.showThumbnails", true),
      refreshPolicy: Services.prefs.getStringPref("homura.startpage.refreshPolicy", "auto"),
      activeTopic: Services.prefs.getStringPref("homura.startpage.activeTopic", "local"),
      customTopicKeyword: Services.prefs.getStringPref("homura.startpage.customTopicKeyword", ""),
      openInBurner: Services.prefs.getBoolPref("homura.startpage.openInBurner", false),
      savedRegions: getJsonPref("homura.startpage.savedRegions", []),
      customFeeds: getJsonPref("homura.startpage.customFeeds", []),
      selectedSources: getJsonPref("homura.startpage.selectedSources", []),
      sourceMode: Services.prefs.getStringPref("homura.startpage.sourceMode", "blended"),
      activeInterestFilter: Services.prefs.getStringPref("homura.startpage.activeInterestFilter", ""),
      interests: getJsonPref("homura.startpage.interests", []),
      autoLoadMore: Services.prefs.getBoolPref("homura.startpage.autoLoadMore", false),
      mutedSources: getJsonPref("homura.startpage.mutedSources", []),
      mutedKeywords: getJsonPref("homura.startpage.mutedKeywords", []),
      tempUnit: Services.prefs.getStringPref("homura.startpage.tempUnit", "C"),
      backdrop: Services.prefs.getStringPref("homura.startpage.backdrop", "starry-ember"),
      inferredRegion: inferred.region || "",
      inferredCountry: inferred.country || "",
    };
  }

  _readAllSettings() {
    const out = { privacy: {}, performance: {}, appearance: {}, updates: {}, timeTravel: {} };
    for (const [dotted, spec] of Object.entries(SETTINGS_PREF_MAP)) {
      const [sec, key] = dotted.split(".");
      out[sec][key] = readPrefValue(spec);
    }
    out.privacy.totalCookieProtection = Services.prefs.getIntPref("network.cookie.cookieBehavior", 5) === 5;
    out.privacy.historyEnabled = Services.prefs.getBoolPref("places.history.enabled", false);
    out.privacy.blockNotifications = Services.prefs.getIntPref("permissions.default.desktop-notification", 2) === 2;
    out.privacy.blockAutoplay = Services.prefs.getIntPref("media.autoplay.default", 5) === 5;
    const trrMode = Services.prefs.getIntPref("network.trr.mode", 2);
    out.privacy.dohProvider =
      trrMode === 5 ? "disabled" : Services.prefs.getStringPref("network.trr.uri", "https://dns.quad9.net/dns-query");
    out.performance.processMode = Services.prefs.getBoolPref("fission.autostart", false)
      ? "strict-fission"
      : "pooled-low-ram";
    out.appearance.darkPdf = Services.prefs.getIntPref("pdfjs.viewerCssTheme", 2) === 2;
    out.appearance.bookmarksBar = Services.prefs.getStringPref("browser.toolbars.bookmarks.visibility", "never") === "always";
    const hp = parseHomepagePref(Services.prefs.getStringPref("browser.startup.homepage", HOMURA_NEWTAB_URL));
    out.appearance.homepageMode = hp.mode;
    out.appearance.homepageUrl = hp.customUrl;
    out.appearance.toolbarButtons = parsePinnedToolbarButtons(
      Services.prefs.getStringPref("homura.ui.toolbarButtons", DEFAULT_PINNED_TOOLBAR_BUTTONS.join(","))
    );
    try {
      out.appearance.showPickerOnStartup = HomuraProfiles.getShowPickerOnStartup();
    } catch {
      out.appearance.showPickerOnStartup = Services.prefs.getBoolPref("homura.profiles.showPickerOnStartup", false);
    }
    out.updates.currentVersion = HOMURA_VERSION;
    out.updates.defaultSearch = Services.prefs.getStringPref("homura.search.default", "Startpage");
    out.updates.aboutConfigUnlocked = !Services.prefs.getBoolPref("browser.aboutConfig.showWarning", true);
    out.updates.lastChecked = Services.prefs.getStringPref("homura.updater.lastChecked", "Never (On-demand only)");
    return out;
  }

  _applySettings(payload) {
    if (!payload) return;
    for (const [dotted, spec] of Object.entries(SETTINGS_PREF_MAP)) {
      const [sec, key] = dotted.split(".");
      if (payload[sec] && key in payload[sec]) {
        writePrefValue(spec, payload[sec][key]);
      }
    }
    if (payload.privacy) {
      Services.prefs.setIntPref("network.cookie.cookieBehavior", payload.privacy.totalCookieProtection ? 5 : 4);
      if ("historyEnabled" in payload.privacy) {
        const hist = Boolean(payload.privacy.historyEnabled);
        Services.prefs.setBoolPref("places.history.enabled", hist);
        Services.prefs.setBoolPref("browser.formfill.enable", hist);
        Services.prefs.setBoolPref("browser.urlbar.suggest.history", hist);
      }
      if ("blockNotifications" in payload.privacy) {
        Services.prefs.setIntPref("permissions.default.desktop-notification", payload.privacy.blockNotifications ? 2 : 0);
      }
      if ("blockAutoplay" in payload.privacy) {
        Services.prefs.setIntPref("media.autoplay.default", payload.privacy.blockAutoplay ? 5 : 1);
      }
      if (payload.privacy.dohProvider === "disabled") {
        Services.prefs.setIntPref("network.trr.mode", 5);
      } else if (payload.privacy.dohProvider) {
        Services.prefs.setIntPref("network.trr.mode", 2);
        Services.prefs.setStringPref("network.trr.uri", payload.privacy.dohProvider);
      }
    }
    if (payload.performance?.processMode) {
      const strict = payload.performance.processMode === "strict-fission";
      Services.prefs.setBoolPref("fission.autostart", strict);
      Services.prefs.setIntPref("dom.ipc.processCount", strict ? 8 : 4);
    }
    if (payload.appearance) {
      if ("verticalTabs" in payload.appearance) {
        Services.prefs.setBoolPref("sidebar.verticalTabs", Boolean(payload.appearance.verticalTabs));
      }
      if ("darkPdf" in payload.appearance) {
        Services.prefs.setIntPref("pdfjs.viewerCssTheme", payload.appearance.darkPdf ? 2 : 0);
      }
      if ("bookmarksBar" in payload.appearance) {
        Services.prefs.setStringPref(
          "browser.toolbars.bookmarks.visibility",
          payload.appearance.bookmarksBar ? "always" : "never"
        );
      }
      if ("homepageMode" in payload.appearance || "homepageUrl" in payload.appearance) {
        const curHp = parseHomepagePref(Services.prefs.getStringPref("browser.startup.homepage", HOMURA_NEWTAB_URL));
        const mode = payload.appearance.homepageMode ?? curHp.mode;
        const customUrl = payload.appearance.homepageUrl ?? curHp.customUrl;
        Services.prefs.setStringPref("browser.startup.homepage", resolveHomepagePref(mode, customUrl));
      }
      if ("toolbarButtons" in payload.appearance) {
        const nextBtns = parsePinnedToolbarButtons(payload.appearance.toolbarButtons);
        Services.prefs.setStringPref("homura.ui.toolbarButtons", nextBtns.join(","));
      }
      if ("atmosphericMenus" in payload.appearance) {
        ThemeForge.applyToAllWindows();
      }
      if ("showPickerOnStartup" in payload.appearance) {
        try {
          HomuraProfiles.setShowPickerOnStartup(Boolean(payload.appearance.showPickerOnStartup));
        } catch {
          Services.prefs.setBoolPref("homura.profiles.showPickerOnStartup", Boolean(payload.appearance.showPickerOnStartup));
        }
      }
    }
    if (payload.updates) {
      if (payload.updates.defaultSearch) {
        Services.prefs.setStringPref("homura.search.default", payload.updates.defaultSearch);
        syncDefaultSearchEngine(payload.updates.defaultSearch);
      }
      if ("aboutConfigUnlocked" in payload.updates) {
        Services.prefs.setBoolPref("browser.aboutConfig.showWarning", !payload.updates.aboutConfigUnlocked);
      }
    }
  }

  async _getBookmarks() {
    const items = [];
    for (const parentGuid of [
      PlacesUtils.bookmarks.toolbarGuid,
      PlacesUtils.bookmarks.menuGuid,
      PlacesUtils.bookmarks.unfiledGuid,
    ]) {
      await PlacesUtils.bookmarks.fetch({ parentGuid }, (bm) => {
        if (bm.url) {
          items.push({
            id: bm.guid,
            title: bm.title || bm.url.host,
            url: bm.url.href,
            glyph: (bm.title || bm.url.host || "BM").slice(0, 2).toUpperCase(),
          });
        }
      });
    }
    return items;
  }

  async receiveMessage(message) {
    switch (message.name) {
      case "HomuraPages:GetTheme":
        return ThemeForge.getActiveTheme();

      case "HomuraPages:SaveTheme":
        return ThemeForge.saveAndApplyTheme(message.data);

      case "HomuraPages:GetSavedThemes": {
        try {
          const raw = Services.prefs.getStringPref("homura.theme.savedCustomListJson", "[]");
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed.map((t) => sanitizeTheme(t)) : [];
        } catch {
          return [];
        }
      }

      case "HomuraPages:SaveCustomTheme": {
        const clean = sanitizeTheme(message.data);
        const safeId =
          clean.id && clean.id !== "custom-theme"
            ? clean.id
            : `saved-${String(clean.name || "theme").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24)}-${Date.now().toString(36)}`;
        clean.id = safeId.slice(0, 48);
        let list = [];
        try {
          const prev = JSON.parse(Services.prefs.getStringPref("homura.theme.savedCustomListJson", "[]"));
          if (Array.isArray(prev)) list = prev.map((t) => sanitizeTheme(t));
        } catch {
          list = [];
        }
        const filtered = list.filter((item) => item.id !== clean.id);
        const next = [clean, ...filtered].slice(0, 12);
        Services.prefs.setStringPref("homura.theme.savedCustomListJson", JSON.stringify(next));
        return next;
      }

      case "HomuraPages:DeleteSavedTheme": {
        const targetId = String(message.data?.id || "");
        let list = [];
        try {
          const prev = JSON.parse(Services.prefs.getStringPref("homura.theme.savedCustomListJson", "[]"));
          if (Array.isArray(prev)) list = prev.map((t) => sanitizeTheme(t));
        } catch {
          list = [];
        }
        const next = list.filter((item) => item.id !== targetId);
        Services.prefs.setStringPref("homura.theme.savedCustomListJson", JSON.stringify(next));
        return next;
      }

      case "HomuraPages:GetBackdropState": {
        const theme = ThemeForge.getActiveTheme();
        const atmPref = Services.prefs.getBoolPref("homura.ui.atmosphericMenus", true);
        return {
          theme,
          cssVars: ThemeForge.resolveCssVars(theme),
          atmosphericMenus: atmPref && Number(theme?.geometry?.glowIntensity ?? 0.25) > 0,
          backdrop: Services.prefs.getStringPref("homura.startpage.backdrop", "starry-ember"),
        };
      }

      case "HomuraPages:GetSettings":
        return this._readAllSettings();

      case "HomuraPages:SaveSettings":
        this._applySettings(message.data);
        return this._readAllSettings();

      case "HomuraPages:GetSystemFonts": {
        const enumSvc = Cc["@mozilla.org/gfx/fontenumerator;1"].createInstance(Ci.nsIFontEnumerator);
        return enumSvc.EnumerateAllFonts({});
      }

      case "HomuraPages:GetBookmarks":
        return this._getBookmarks();

      case "HomuraPages:AddBookmark": {
        const { title, url } = message.data || {};
        if (!url) return this._getBookmarks();
        await PlacesUtils.bookmarks.insert({
          parentGuid: PlacesUtils.bookmarks.toolbarGuid,
          title: title || url,
          url,
        });
        return this._getBookmarks();
      }

      case "HomuraPages:RemoveBookmark": {
        const { id } = message.data || {};
        if (id) await PlacesUtils.bookmarks.remove(id);
        return this._getBookmarks();
      }

      case "HomuraPages:Extinguish":
        this._getChromeWindow()?.HomuraRuntime?.thermal?.extinguishMemory();
        return true;

      case "HomuraPages:OpenBurnerTab":
        return Boolean(BurnerTabs.openBurnerTab(this._getChromeWindow(), "about:newtab"));

      case "HomuraPages:CheckUpdates": {
        const res = await HomuraUpdater.checkNow({ trigger: "manual" });
        return res;
      }

      case "HomuraPages:GetUpdaterState": {
        return {
          mode: HomuraUpdater.getMode(),
          currentVersion: HOMURA_VERSION,
          currentGeckoBase: Services.appinfo?.version || "",
          lastResult: HomuraUpdater.getLastResult(),
          progress: HomuraUpdater.getProgressState(),
        };
      }

      case "HomuraPages:ApplyUpdate": {
        const data = message.data || {};
        return await HomuraUpdater.downloadAndApply({
          packageKind: data.packageKind || "auto",
          dryRun: Boolean(data.dryRun),
        });
      }

      case "HomuraPages:OpenWhatsNew": {
        this._getChromeWindow()?.focus?.();
        Services.obs.notifyObservers(null, "homura-show-whats-new", "");
        return true;
      }

      case "HomuraPages:GetMetrics": {
        const win = this._getChromeWindow();
        const gBrowser = win?.gBrowser;
        const monitor = win?.HomuraRuntime?.monitor;
        const snapshot = monitor?._lastSnapshot || (await monitor?.sampleNow());
        let ember = 0;
        let smolder = 0;
        let ash = 0;
        let blocked = 0;
        if (gBrowser) {
          for (const tab of gBrowser.tabs) {
            const st = tab.getAttribute("homura-thermal") || "ember";
            if (st === "ash" || tab.hasAttribute("pending")) ash++;
            else if (st === "smolder") smolder++;
            else ember++;
            blocked += Number(tab.linkedBrowser?.getAttribute("homura-ai-blocked") || 0);
          }
        }
        return {
          totalLabel: snapshot?.totalLabel || "—",
          emberCount: ember,
          smolderCount: smolder,
          ashCount: ash,
          blockedCount: blocked,
        };
      }

      case "HomuraPages:GetStartConfig": {
        return this._readStartConfig();
      }

      case "HomuraPages:SaveStartConfig": {
        const cfg = message.data || {};
        if ("welcomeCompleted" in cfg) {
          const completed = Boolean(cfg.welcomeCompleted);
          Services.prefs.setBoolPref("homura.welcome.completed", completed);
          if (!completed) {
            TOUR_DISMISSED_THIS_LAUNCH = false;
          }
        }
        if ("thanksShown" in cfg) {
          Services.prefs.setBoolPref("homura.welcome.thanksShown", Boolean(cfg.thanksShown));
        }
        if ("networkConsentGiven" in cfg) {
          Services.prefs.setBoolPref("homura.startpage.networkConsentGiven", Boolean(cfg.networkConsentGiven));
        }
        if ("tourDismissedThisLaunch" in cfg) {
          TOUR_DISMISSED_THIS_LAUNCH = Boolean(cfg.tourDismissedThisLaunch);
        }
        if ("city" in cfg) Services.prefs.setStringPref("homura.startpage.city", String(cfg.city || "").trim());
        if ("region" in cfg) Services.prefs.setStringPref("homura.startpage.region", String(cfg.region || "").trim());
        if ("country" in cfg) Services.prefs.setStringPref("homura.startpage.country", String(cfg.country || "").trim());
        if ("lat" in cfg) Services.prefs.setStringPref("homura.startpage.lat", String(cfg.lat ?? ""));
        if ("lon" in cfg) Services.prefs.setStringPref("homura.startpage.lon", String(cfg.lon ?? ""));
        if ("localFeedEnabled" in cfg) {
          Services.prefs.setBoolPref("homura.startpage.localFeedEnabled", Boolean(cfg.localFeedEnabled));
        }
        if ("newsScope" in cfg) Services.prefs.setStringPref("homura.startpage.newsScope", String(cfg.newsScope || "blend"));
        if ("newsLayout" in cfg) Services.prefs.setStringPref("homura.startpage.newsLayout", String(cfg.newsLayout || "magazine"));
        if ("showThumbnails" in cfg) {
          Services.prefs.setBoolPref("homura.startpage.showThumbnails", Boolean(cfg.showThumbnails));
        }
        if ("refreshPolicy" in cfg) {
          Services.prefs.setStringPref("homura.startpage.refreshPolicy", cfg.refreshPolicy === "manual" ? "manual" : "auto");
        }
        if ("activeTopic" in cfg) {
          Services.prefs.setStringPref("homura.startpage.activeTopic", String(cfg.activeTopic || "local"));
        }
        if ("customTopicKeyword" in cfg) {
          Services.prefs.setStringPref("homura.startpage.customTopicKeyword", String(cfg.customTopicKeyword || "").trim());
        }
        if ("openInBurner" in cfg) {
          Services.prefs.setBoolPref("homura.startpage.openInBurner", Boolean(cfg.openInBurner));
        }
        if ("savedRegions" in cfg) setJsonPref("homura.startpage.savedRegions", cfg.savedRegions);
        if ("customFeeds" in cfg) setJsonPref("homura.startpage.customFeeds", cfg.customFeeds);
        if ("selectedSources" in cfg) setJsonPref("homura.startpage.selectedSources", cfg.selectedSources);
        if ("sourceMode" in cfg) {
          Services.prefs.setStringPref("homura.startpage.sourceMode", cfg.sourceMode === "sources_only" ? "sources_only" : "blended");
        }
        if ("activeInterestFilter" in cfg) {
          Services.prefs.setStringPref("homura.startpage.activeInterestFilter", String(cfg.activeInterestFilter || "").trim());
        }
        if ("interests" in cfg) setJsonPref("homura.startpage.interests", cfg.interests);
        if ("autoLoadMore" in cfg) {
          Services.prefs.setBoolPref("homura.startpage.autoLoadMore", Boolean(cfg.autoLoadMore));
        }
        if ("mutedSources" in cfg) setJsonPref("homura.startpage.mutedSources", cfg.mutedSources);
        if ("mutedKeywords" in cfg) setJsonPref("homura.startpage.mutedKeywords", cfg.mutedKeywords);
        if ("tempUnit" in cfg) {
          Services.prefs.setStringPref("homura.startpage.tempUnit", cfg.tempUnit === "F" ? "F" : "C");
        }
        if ("backdrop" in cfg) {
          Services.prefs.setStringPref("homura.startpage.backdrop", String(cfg.backdrop || "starry-ember"));
          broadcastThemeToOpenPages();
        }
        BRIEFING_CACHE.clear();
        return this._readStartConfig();
      }

      case "HomuraPages:DetectCity": {
        const chromeWin = this._getChromeWindow();
        const geo = await fetchOmit("https://get.geojs.io/v1/ip/geo.json", chromeWin, true, 4000);
        if (geo?.city) {
          return {
            city: geo.city,
            region: geo.region || "",
            country: geo.country_code || "",
            lat: Number(geo.latitude) || "",
            lon: Number(geo.longitude) || "",
          };
        }
        return inferCityFromTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
      }

      case "HomuraPages:DiscoverNewsSource": {
        const chromeWin = this._getChromeWindow();
        const spec = normalizeNewsSourceInput(message.data?.input, message.data?.label);
        if (!spec) {
          return { ok: false, error: "Enter a news website, outlet name, or https:// RSS feed URL." };
        }
        if (spec.kind === "rss" || spec.kind === "domain") {
          for (const candidate of spec.candidates || [spec.url]) {
            const body = await fetchOmit(candidate, chromeWin, false, 3600);
            if (!body) continue;
            const parsed = parseRssArticles(body, chromeWin, { feedTag: spec.label, maxItems: 10 });
            if (parsed.length > 0) {
              return { ok: true, kind: "rss", url: candidate, label: spec.label, itemCount: parsed.length };
            }
            if (candidate === spec.baseUrl || spec.kind === "domain") {
              const altFeed = extractAlternateRssFromHtml(body, candidate);
              if (altFeed) {
                const altXml = await fetchOmit(altFeed, chromeWin, false, 3600);
                const altParsed = parseRssArticles(altXml, chromeWin, { feedTag: spec.label, maxItems: 10 });
                if (altParsed.length > 0) {
                  return { ok: true, kind: "rss", url: altFeed, label: spec.label, itemCount: altParsed.length };
                }
              }
            }
          }
          if (spec.host) {
            return { ok: true, kind: "outlet", url: spec.host, label: spec.label, itemCount: 0 };
          }
        }
        return { ok: true, kind: "outlet", url: spec.url, label: spec.label, itemCount: 0 };
      }

      case "HomuraPages:GetLocalBriefing": {
        const req = message.data || {};
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const inferred = inferCityFromTimezone(tz);
        const savedCity = Services.prefs.getStringPref("homura.startpage.city", "");
        const city = (req.city || savedCity || inferred.city).trim();
        let region = (
          req.region ??
          (Services.prefs.getStringPref("homura.startpage.region", "") || (savedCity ? "" : inferred.region || ""))
        ).trim();
        let country = (
          req.country ??
          (Services.prefs.getStringPref("homura.startpage.country", "") || (savedCity ? "" : inferred.country || ""))
        ).trim();
        const newsScope = req.newsScope || Services.prefs.getStringPref("homura.startpage.newsScope", "blend");
        const newsLayout = req.newsLayout || Services.prefs.getStringPref("homura.startpage.newsLayout", "magazine");
        const refreshPolicy = Services.prefs.getStringPref("homura.startpage.refreshPolicy", "auto");
        const activeTopic = req.activeTopic || Services.prefs.getStringPref("homura.startpage.activeTopic", "local");
        const customTopicKeyword = req.customTopicKeyword ?? Services.prefs.getStringPref("homura.startpage.customTopicKeyword", "");
        const customFeeds = Array.isArray(req.customFeeds) ? req.customFeeds : getJsonPref("homura.startpage.customFeeds", []);
        const selectedSources = Array.isArray(req.selectedSources) ? req.selectedSources : getJsonPref("homura.startpage.selectedSources", []);
        const sourceMode = req.sourceMode || Services.prefs.getStringPref("homura.startpage.sourceMode", "blended");
        const activeInterestFilter =
          req.activeInterestFilter ?? Services.prefs.getStringPref("homura.startpage.activeInterestFilter", "");
        const interests = Array.isArray(req.interests) ? req.interests : getJsonPref("homura.startpage.interests", []);
        const mutedSources = Array.isArray(req.mutedSources) ? req.mutedSources : getJsonPref("homura.startpage.mutedSources", []);
        const mutedKeywords = Array.isArray(req.mutedKeywords) ? req.mutedKeywords : getJsonPref("homura.startpage.mutedKeywords", []);
        const unit = (req.unit || Services.prefs.getStringPref("homura.startpage.tempUnit", "C")) === "F" ? "F" : "C";
        const showThumbnails =
          req.showThumbnails !== undefined
            ? Boolean(req.showThumbnails)
            : Services.prefs.getBoolPref("homura.startpage.showThumbnails", true);
        const forceRefresh = Boolean(req.force);
        const deepFetch = Boolean(req.deepFetch);
        const consentGiven =
          forceRefresh || Services.prefs.getBoolPref("homura.startpage.networkConsentGiven", false);
        if (!consentGiven) {
          const offlineFallback = buildFallbackBriefing({ city, region }, unit);
          return {
            locationLabel: region ? `${city}, ${region}` : city,
            weatherLocationLabel: region ? `${city}, ${region}` : city,
            resolvedRegion: region,
            resolvedCountry: country,
            newsScope,
            offline: true,
            consentRequired: true,
            manualHold: false,
            weather: offlineFallback.weather,
            articles: offlineFallback.articles,
          };
        }

        const cacheKey = JSON.stringify([
          city.toLowerCase(),
          region.toLowerCase(),
          country.toLowerCase(),
          newsScope,
          newsLayout,
          activeTopic,
          customTopicKeyword.toLowerCase(),
          customFeeds,
          selectedSources,
          sourceMode,
          activeInterestFilter.toLowerCase(),
          interests,
          mutedSources,
          mutedKeywords,
          unit,
          showThumbnails ? "thumbs" : "nothumbs",
          deepFetch ? "deep" : "std",
        ]);
        const cached = BRIEFING_CACHE.get(cacheKey);
        if (!forceRefresh && cached && Date.now() - cached.ts < BRIEFING_TTL_MS) {
          return cached.data;
        }

        const chromeWin = this._getChromeWindow();
        let lat = Number(req.lat || Services.prefs.getStringPref("homura.startpage.lat", ""));
        let lon = Number(req.lon || Services.prefs.getStringPref("homura.startpage.lon", ""));
        let regionLabel = region ? `${city}, ${region}` : city;

        if (!Number.isFinite(lat) || !Number.isFinite(lon) || (!lat && !lon) || !region) {
          const geoData = await fetchOmit(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&format=json`,
            chromeWin,
            true
          );
          const hit = geoData?.results?.[0];
          if (hit) {
            if (!Number.isFinite(lat) || !Number.isFinite(lon) || (!lat && !lon)) {
              lat = hit.latitude;
              lon = hit.longitude;
            }
            if (!region && hit.admin1) region = hit.admin1;
            if (!country && (hit.country_code || hit.country)) country = hit.country_code || hit.country;
            regionLabel = region ? `${hit.name || city}, ${region}` : hit.name || city;
          } else if (Number.isFinite(inferred.lat) && Number.isFinite(inferred.lon) && city === inferred.city) {
            lat = inferred.lat;
            lon = inferred.lon;
            if (!region) region = inferred.region || "";
            if (!country) country = inferred.country || "";
            regionLabel = region ? `${inferred.city}, ${region}` : inferred.city;
          }
        }

        const fallback = buildFallbackBriefing({ city, region }, unit);
        let weather = fallback.weather;
        if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
          const wx = await fetchOmit(
            `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`,
            chromeWin,
            true
          );
          if (wx?.current) {
            const info = wmoWeatherInfo(wx.current.weather_code);
            weather = {
              tempLabel: formatTemp(wx.current.temperature_2m, unit),
              highLabel: formatTemp(wx.daily?.temperature_2m_max?.[0], unit),
              lowLabel: formatTemp(wx.daily?.temperature_2m_min?.[0], unit),
              condition: info.label,
              icon: info.icon,
            };
          }
        }

        let collected = [];
        if (refreshPolicy !== "manual" || forceRefresh) {
          const descriptors = buildRssFeedDescriptors({
            city,
            region,
            country,
            newsScope,
            activeTopic,
            customTopicKeyword,
            customFeeds,
            selectedSources,
            sourceMode,
            activeInterestFilter,
            interests,
          });
          const settled = await Promise.allSettled(
            descriptors.map(async (desc) => {
              const xml1 = await fetchOmit(desc.primaryUrl, chromeWin, false, 5000);
              let parsed = parseRssArticles(xml1, chromeWin, {
                feedTag: desc.tag,
                maxItems: desc.maxItems,
              });
              const thumbCount = parsed.filter((a) => Boolean(a.imageUrl)).length;
              // When thumbnails are sparse or user requests Load More (deepFetch), pull supplemental Bing headlines
              if ((parsed.length < 10 || thumbCount < 6 || (deepFetch && parsed.length < 24)) && desc.fallbackUrl) {
                const xml2 = await fetchOmit(desc.fallbackUrl, chromeWin, false, 5000);
                const extra = parseRssArticles(xml2, chromeWin, {
                  feedTag: desc.tag,
                  maxItems: desc.maxItems,
                });
                parsed = [...parsed, ...extra];
              }
              return parsed;
            })
          );
          for (const res of settled) {
            if (res.status === "fulfilled" && Array.isArray(res.value)) {
              collected.push(...res.value);
            }
          }
        }

        const prefiltered = dedupeAndFilterArticles(collected, {
          mutedSources,
          mutedKeywords,
          maxItems: 52,
          requireThumbnails: false,
        });
        if (showThumbnails) {
          await hydrateArticleThumbnails(prefiltered, chromeWin, 24);
        }

        let articles = dedupeAndFilterArticles(prefiltered, {
          mutedSources,
          mutedKeywords,
          maxItems: 48,
          requireThumbnails: showThumbnails,
        });
        if (showThumbnails && articles.length < 4 && (refreshPolicy !== "manual" || forceRefresh)) {
          const broaderGeo = normalizeCountryName(country) || region || "World";
          const supUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(`${broaderGeo} breaking news`)}&count=30&format=rss`;
          const supXml = await fetchOmit(supUrl, chromeWin, false, 4500);
          const supParsed = parseRssArticles(supXml, chromeWin, {
            feedTag: broaderGeo,
            maxItems: 20,
          });
          if (supParsed.length > 0) {
            await hydrateArticleThumbnails(supParsed, chromeWin, 12);
            articles = dedupeAndFilterArticles([...prefiltered, ...supParsed], {
              mutedSources,
              mutedKeywords,
              maxItems: 48,
              requireThumbnails: true,
            });
          }
        }

        const scopeLabel =
          newsScope === "province"
            ? region || city
            : newsScope === "national"
              ? normalizeCountryName(country) || region || city
              : newsScope === "blend" && region
                ? `${city} & ${region}`
                : regionLabel;

        const result = {
          locationLabel: scopeLabel,
          weatherLocationLabel: regionLabel,
          resolvedRegion: region,
          resolvedCountry: country,
          newsScope,
          offline: articles.length === 0,
          manualHold: refreshPolicy === "manual" && !forceRefresh && articles.length === 0,
          weather,
          articles: articles.length > 0 ? articles : fallback.articles,
        };
        if (articles.length > 0) {
          BRIEFING_CACHE.set(cacheKey, { ts: Date.now(), data: result });
        }
        return result;
      }

      case "HomuraPages:OpenUrlInBurner": {
        const url = String(message.data?.url || "").trim();
        return Boolean(BurnerTabs.openBurnerTab(this._getChromeWindow(), url || "about:newtab"));
      }

      case "HomuraPages:GetUblockState":
        return await readUblockState();

      case "HomuraPages:SetUblockEnabled": {
        const wantEnabled = Boolean(message.data?.enabled);
        const addon = await getUblockAddon();
        if (addon) {
          try {
            if (wantEnabled) await addon.enable();
            else await addon.disable();
          } catch {
            // Protected by policy or already in target state
          }
        }
        return await readUblockState();
      }

      case "HomuraPages:GetArcadeState":
        return {
          bestScore: Services.prefs.getIntPref("homura.arcade.bestScore", 0),
          sfxEnabled: Services.prefs.getBoolPref("homura.arcade.sfxEnabled", true),
        };

      case "HomuraPages:SaveArcadeState": {
        const patch = message.data || {};
        if ("bestScore" in patch) {
          const next = Math.max(0, Number(patch.bestScore) || 0);
          const cur = Services.prefs.getIntPref("homura.arcade.bestScore", 0);
          if (next > cur) Services.prefs.setIntPref("homura.arcade.bestScore", next);
        }
        if ("sfxEnabled" in patch) {
          Services.prefs.setBoolPref("homura.arcade.sfxEnabled", Boolean(patch.sfxEnabled));
        }
        return {
          bestScore: Services.prefs.getIntPref("homura.arcade.bestScore", 0),
          sfxEnabled: Services.prefs.getBoolPref("homura.arcade.sfxEnabled", true),
        };
      }

      case "HomuraPages:OpenUrl": {
        const url = String(message.data?.url || "").trim();
        if (url) {
          this._getChromeWindow()?.openTrustedLinkIn(url, "tab");
        }
        return true;
      }

      case "HomuraPages:SetTourSpotlight": {
        setTourSpotlight(this._getChromeWindow(), message.data || null);
        return true;
      }

      case "HomuraPages:ClearAllSiteData":
        return new Promise((resolve) => {
          try {
            Services.clearData.deleteData(
              Ci.nsIClearDataService.CLEAR_COOKIES |
                Ci.nsIClearDataService.CLEAR_ALL_CACHES |
                Ci.nsIClearDataService.CLEAR_DOM_STORAGES,
              () => resolve(true)
            );
          } catch {
            resolve(false);
          }
        });

      case "HomuraPages:GetSiteExceptions": {
        let antiAi = [];
        let darkMode = [];
        try {
          antiAi = JSON.parse(Services.prefs.getStringPref("homura.antiAi.bypassHosts", "[]"));
        } catch {
          antiAi = [];
        }
        try {
          darkMode = JSON.parse(Services.prefs.getStringPref("homura.darkMode.bypassHosts", "[]"));
        } catch {
          darkMode = [];
        }
        return { antiAi, darkMode };
      }

      case "HomuraPages:ResetSiteExceptions": {
        Services.prefs.setStringPref("homura.antiAi.bypassHosts", "[]");
        Services.prefs.setStringPref("homura.darkMode.bypassHosts", "[]");
        return { antiAi: [], darkMode: [] };
      }

      case "HomuraPages:ExportBackup": {
        const includeLogins = message.data?.includeLogins !== false;
        const bookmarks = await this._getBookmarks();
        let logins = [];
        if (includeLogins) {
          try {
            const rawLogins = await Services.logins.getAllLoginsAsync?.() || Services.logins.getAllLogins();
            logins = rawLogins.map((l) => ({
              origin: String(l.origin || ""),
              httpRealm: l.httpRealm ? String(l.httpRealm) : null,
              formActionOrigin: l.formActionOrigin ? String(l.formActionOrigin) : null,
              username: String(l.username || ""),
              password: String(l.password || ""),
              usernameField: String(l.usernameField || ""),
              passwordField: String(l.passwordField || ""),
            }));
          } catch {
            logins = [];
          }
        }
        return {
          version: 2,
          exportedAt: new Date().toISOString(),
          theme: ThemeForge.getActiveTheme(),
          settings: this._readAllSettings(),
          bookmarks,
          logins,
          workspaces: {
            active: Services.prefs.getStringPref("homura.workspaces.active", "general"),
            custom: getJsonPref("homura.workspaces.customJson", []),
          },
          exceptions: {
            antiAi: Services.prefs.getStringPref("homura.antiAi.bypassHosts", "[]"),
            darkMode: Services.prefs.getStringPref("homura.darkMode.bypassHosts", "[]"),
          },
          startpage: {
            city: Services.prefs.getStringPref("homura.startpage.city", ""),
            region: Services.prefs.getStringPref("homura.startpage.region", ""),
            country: Services.prefs.getStringPref("homura.startpage.country", ""),
            tempUnit: Services.prefs.getStringPref("homura.startpage.tempUnit", "C"),
            backdrop: Services.prefs.getStringPref("homura.startpage.backdrop", "starry-ember"),
            localFeedEnabled: Services.prefs.getBoolPref("homura.startpage.localFeedEnabled", true),
            newsScope: Services.prefs.getStringPref("homura.startpage.newsScope", "blend"),
            newsLayout: Services.prefs.getStringPref("homura.startpage.newsLayout", "magazine"),
            showThumbnails: Services.prefs.getBoolPref("homura.startpage.showThumbnails", true),
            refreshPolicy: Services.prefs.getStringPref("homura.startpage.refreshPolicy", "auto"),
            activeTopic: Services.prefs.getStringPref("homura.startpage.activeTopic", "local"),
            openInBurner: Services.prefs.getBoolPref("homura.startpage.openInBurner", false),
            savedRegions: getJsonPref("homura.startpage.savedRegions", []),
            customFeeds: getJsonPref("homura.startpage.customFeeds", []),
            interests: getJsonPref("homura.startpage.interests", []),
            autoLoadMore: Services.prefs.getBoolPref("homura.startpage.autoLoadMore", false),
            mutedSources: getJsonPref("homura.startpage.mutedSources", []),
            mutedKeywords: getJsonPref("homura.startpage.mutedKeywords", []),
          },
        };
      }

      case "HomuraPages:ImportBackup": {
        const data = message.data || {};
        if (data.theme) ThemeForge.saveAndApplyTheme(data.theme);
        if (data.settings) this._applySettings(data.settings);
        if (data.exceptions) {
          if (typeof data.exceptions.antiAi === "string") {
            Services.prefs.setStringPref("homura.antiAi.bypassHosts", data.exceptions.antiAi);
          }
          if (typeof data.exceptions.darkMode === "string") {
            Services.prefs.setStringPref("homura.darkMode.bypassHosts", data.exceptions.darkMode);
          }
        }
        if (data.startpage) {
          if ("city" in data.startpage) Services.prefs.setStringPref("homura.startpage.city", String(data.startpage.city || ""));
          if ("region" in data.startpage) Services.prefs.setStringPref("homura.startpage.region", String(data.startpage.region || ""));
          if ("country" in data.startpage) Services.prefs.setStringPref("homura.startpage.country", String(data.startpage.country || ""));
          if ("tempUnit" in data.startpage) Services.prefs.setStringPref("homura.startpage.tempUnit", data.startpage.tempUnit === "F" ? "F" : "C");
          if ("backdrop" in data.startpage) Services.prefs.setStringPref("homura.startpage.backdrop", String(data.startpage.backdrop || "starry-ember"));
          if ("localFeedEnabled" in data.startpage) Services.prefs.setBoolPref("homura.startpage.localFeedEnabled", Boolean(data.startpage.localFeedEnabled));
          if ("newsScope" in data.startpage) Services.prefs.setStringPref("homura.startpage.newsScope", String(data.startpage.newsScope || "blend"));
          if ("newsLayout" in data.startpage) Services.prefs.setStringPref("homura.startpage.newsLayout", String(data.startpage.newsLayout || "magazine"));
          if ("showThumbnails" in data.startpage) Services.prefs.setBoolPref("homura.startpage.showThumbnails", Boolean(data.startpage.showThumbnails));
          if ("refreshPolicy" in data.startpage) Services.prefs.setStringPref("homura.startpage.refreshPolicy", data.startpage.refreshPolicy === "manual" ? "manual" : "auto");
          if ("activeTopic" in data.startpage) Services.prefs.setStringPref("homura.startpage.activeTopic", String(data.startpage.activeTopic || "local"));
          if ("openInBurner" in data.startpage) Services.prefs.setBoolPref("homura.startpage.openInBurner", Boolean(data.startpage.openInBurner));
          if ("savedRegions" in data.startpage) setJsonPref("homura.startpage.savedRegions", data.startpage.savedRegions);
          if ("customFeeds" in data.startpage) setJsonPref("homura.startpage.customFeeds", data.startpage.customFeeds);
          if ("interests" in data.startpage) setJsonPref("homura.startpage.interests", data.startpage.interests);
          if ("autoLoadMore" in data.startpage) Services.prefs.setBoolPref("homura.startpage.autoLoadMore", Boolean(data.startpage.autoLoadMore));
          if ("mutedSources" in data.startpage) setJsonPref("homura.startpage.mutedSources", data.startpage.mutedSources);
          if ("mutedKeywords" in data.startpage) setJsonPref("homura.startpage.mutedKeywords", data.startpage.mutedKeywords);
          BRIEFING_CACHE.clear();
        }
        let bmAdded = 0;
        if (Array.isArray(data.bookmarks)) {
          const existing = new Set((await this._getBookmarks()).map((b) => b.url));
          for (const bm of data.bookmarks) {
            if (bm?.url && !existing.has(bm.url)) {
              await PlacesUtils.bookmarks.insert({
                parentGuid: PlacesUtils.bookmarks.toolbarGuid,
                title: bm.title || bm.url,
                url: bm.url,
              });
              bmAdded += 1;
            }
          }
        }
        let loginsAdded = 0;
        if (Array.isArray(data.logins)) {
          const existingKeys = new Set();
          try {
            const curLogins = await Services.logins.getAllLoginsAsync?.() || Services.logins.getAllLogins();
            for (const l of curLogins) {
              existingKeys.add(`${l.origin}||${l.username || ""}`);
            }
          } catch {
            // ignore read failure
          }
          for (const row of data.logins) {
            if (!row?.origin || row.password == null) continue;
            const k = `${row.origin}||${row.username || ""}`;
            if (existingKeys.has(k)) continue;
            try {
              const info = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
              info.init(
                String(row.origin),
                row.formActionOrigin ?? (row.httpRealm ? null : String(row.origin)),
                row.httpRealm || null,
                String(row.username || ""),
                String(row.password || ""),
                String(row.usernameField || ""),
                String(row.passwordField || "")
              );
              await Services.logins.addLoginAsync(info);
              existingKeys.add(k);
              loginsAdded += 1;
            } catch {
              // skip invalid/duplicate
            }
          }
        }
        let wsRestored = 0;
        if (data.workspaces && typeof data.workspaces === "object") {
          if (Array.isArray(data.workspaces.custom)) {
            setJsonPref("homura.workspaces.customJson", data.workspaces.custom);
            wsRestored = data.workspaces.custom.length;
          }
          if (typeof data.workspaces.active === "string" && data.workspaces.active) {
            Services.prefs.setStringPref("homura.workspaces.active", data.workspaces.active);
          }
        }
        return { ok: true, counts: { bookmarks: bmAdded, logins: loginsAdded, workspaces: wsRestored } };
      }

      case "HomuraPages:GetTimeTravelState":
        return TimeTravelEngine.getState();

      case "HomuraPages:SetTimeTravelState": {
        const patch = message.data || {};
        if ("targetDate" in patch || "targetTime" in patch) {
          const cur = TimeTravelEngine.getState();
          TimeTravelEngine.setDateTime(patch.targetDate ?? cur.targetDate, patch.targetTime ?? cur.targetTime, null);
        }
        if ("hideArchiveUrl" in patch) TimeTravelEngine.setBooleanPref("hideArchiveUrl", patch.hideArchiveUrl);
        if ("stripBanner" in patch) TimeTravelEngine.setBooleanPref("stripBanner", patch.stripBanner);
        if ("bypassSearches" in patch) TimeTravelEngine.setBooleanPref("bypassSearches", patch.bypassSearches);
        if ("enabled" in patch) TimeTravelEngine.setEnabled(Boolean(patch.enabled), this._getChromeWindow());
        return TimeTravelEngine.getState();
      }

      case "HomuraPages:TimeTravelBypassAndLoad": {
        const targetUrl = String(message.data?.url || "").trim();
        const browser = this.browsingContext?.top?.embedderElement;
        if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
          TimeTravelEngine.bypassAndLoadLive(targetUrl, browser);
        }
        return true;
      }

      case "HomuraPages:TimeTravelNavigate": {
        const d = message.data || {};
        const browser = this.browsingContext?.top?.embedderElement;
        if (d.targetDate || d.targetTime) {
          const cur = TimeTravelEngine.getState();
          TimeTravelEngine.setDateTime(d.targetDate ?? cur.targetDate, d.targetTime ?? cur.targetTime, null);
        }
        let dest = String(d.archiveUrl || "").trim();
        if (!dest && d.originalUrl) {
          const ts = d.timestamp || formatWaybackTimestamp(d.targetDate || "2012-06-15", d.targetTime || "12:00");
          dest = buildWaybackUrl(d.originalUrl, ts);
        }
        if (browser && dest && /^https?:\/\//i.test(dest)) {
          try {
            browser.loadURI(Services.io.newURI(dest), {
              triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
            });
          } catch (err) {
            Cu.reportError(err);
          }
        }
        return true;
      }

      case "HomuraPages:DiscoverBrowserSources": {
        return await BrowserMigrationEngine.discoverSources();
      }

      case "HomuraPages:RunBrowserMigration": {
        return await BrowserMigrationEngine.migrateFromSource(message.data || {});
      }

      case "HomuraPages:ImportBrowserData": {
        const d = message.data || {};
        const kind = String(d.kind || "bookmarks_file");

        if (kind === "logins_csv") {
          const entries = parseLoginsCsv(d.content || "");
          let added = 0;
          for (const row of entries) {
            try {
              const info = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
              info.init(row.origin, row.origin, null, row.username, row.password, "", "");
              await Services.logins.addLoginAsync(info);
              added += 1;
            } catch {
              // Duplicate or invalid entry
            }
          }
          return { ok: true, kind, importedCount: added, totalFound: entries.length };
        }

        if (kind === "autodetect") {
          return await BrowserMigrationEngine.migrateAllDetected({
            enableHistoryIfImported: Boolean(d.enableHistory),
          });
        }

        let parsed = [];
        let sourcesDetected = [];
        {
          const txt = String(d.content || "");
          parsed = txt.trim().startsWith("{") ? parseChromiumBookmarksJson(txt) : parseNetscapeBookmarksHtml(txt);
        }

        const existing = new Set((await this._getBookmarks()).map((b) => b.url));
        const folderGuids = new Map();
        let added = 0;

        for (const item of parsed) {
          if (!item?.url || existing.has(item.url)) continue;
          existing.add(item.url);
          let parentGuid = PlacesUtils.bookmarks.toolbarGuid;
          const folderName = String(item.folder || "Imported").trim();
          if (folderName) {
            if (!folderGuids.has(folderName)) {
              try {
                const created = await PlacesUtils.bookmarks.insert({
                  type: PlacesUtils.bookmarks.TYPE_FOLDER,
                  parentGuid: PlacesUtils.bookmarks.toolbarGuid,
                  title: folderName,
                });
                folderGuids.set(folderName, created.guid);
              } catch {
                folderGuids.set(folderName, PlacesUtils.bookmarks.toolbarGuid);
              }
            }
            parentGuid = folderGuids.get(folderName) || PlacesUtils.bookmarks.toolbarGuid;
          }
          try {
            await PlacesUtils.bookmarks.insert({
              parentGuid,
              title: item.title || item.url,
              url: item.url,
            });
            added += 1;
          } catch {
            // Skip invalid URL
          }
        }

        return { ok: true, kind, importedCount: added, totalFound: parsed.length, sourcesDetected };
      }

      case "HomuraPages:GetDefaultBrowserState": {
        try {
          const { ShellService } = ChromeUtils.importESModule("resource:///modules/ShellService.sys.mjs");
          return {
            supported: Boolean(ShellService),
            isDefault: Boolean(ShellService?.isDefaultBrowser?.(false, false)),
          };
        } catch {
          return { supported: false, isDefault: false };
        }
      }

      case "HomuraPages:SetDefaultBrowser": {
        try {
          const { ShellService } = ChromeUtils.importESModule("resource:///modules/ShellService.sys.mjs");
          await ShellService?.setDefaultBrowser?.(true, false);
          return {
            ok: true,
            isDefault: Boolean(ShellService?.isDefaultBrowser?.(false, false)),
          };
        } catch (err) {
          return { ok: false, error: String(err), isDefault: false };
        }
      }

      case "HomuraPages:GetVideoGrabberState": {
        return await HomuraVideoGrabber.getToolsStatus();
      }

      case "HomuraPages:InstallVideoGrabberTools": {
        const win = this.browsingContext?.topChromeWindow || Services.wm.getMostRecentWindow("navigator:browser");
        return await HomuraVideoGrabber.installTools(win);
      }

      case "HomuraPages:GetCuratedAddonsState": {
        this._ensureCuratedAddonListener();
        const states = {};
        let ublockInstalled = false;
        let ublockActive = false;
        try {
          const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
          const queryIds = [UBLOCK_ADDON_ID, ...CURATED_RECOMMENDED_ADDONS.map((a) => a.id)];
          const found = await AddonManager.getAddonsByIDs(queryIds);
          queryIds.forEach((id, idx) => {
            const addon = found?.[idx];
            if (!addon) return;
            if (id === UBLOCK_ADDON_ID) {
              ublockInstalled = true;
              ublockActive = Boolean(addon.isActive);
            } else {
              states[id] = {
                installed: true,
                enabled: Boolean(addon.isActive),
                version: addon.version || "",
              };
            }
          });
        } catch {
          // Return empty states if AddonManager unavailable
        }
        return { ublockInstalled, ublockActive, states };
      }

      case "HomuraPages:ShowThemeConflict": {
        const win = this._getChromeWindow();
        if (win && msg.data?.conflict) {
          showThemeConflictPopup(win, msg.data);
        }
        return { ok: true };
      }

      case "HomuraPages:InstallCuratedAddon": {
        const id = String(msg.data?.id || "");
        const entry = getCuratedAddonById(id);
        if (!entry) {
          return { ok: false, error: "Extension is not in Homura's curated allowlist." };
        }
        const preConflict = detectThemeCompatibilityConflict({
          id: entry.id,
          type: "extension",
          name: entry.name,
        });
        if (preConflict) {
          showThemeConflictPopup(this._getChromeWindow(), preConflict);
          return { ok: false, error: preConflict.reason };
        }
        const fallbackUrl = buildAmoListingUrl(entry.slug);
        try {
          const apiUrl = buildAmoApiUrl(entry.slug);
          const resp = await fetch(apiUrl, {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(12_000),
          });
          if (!resp.ok) {
            return { ok: false, fallbackUrl, error: `Mozilla Add-ons returned HTTP ${resp.status}` };
          }
          const data = await resp.json();
          const fileObj = data?.current_version?.file;
          const xpiUrl = String(fileObj?.url || "");
          if (!xpiUrl.startsWith("https://addons.mozilla.org/")) {
            return { ok: false, fallbackUrl, error: "Unexpected package host from Mozilla Add-ons" };
          }

          const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
          this._ensureCuratedAddonListener();
          const install = await AddonManager.getInstallForURL(xpiUrl, {
            id: entry.id,
            hash: typeof fileObj?.hash === "string" ? fileObj.hash : undefined,
            name: entry.name,
            type: "extension",
            telemetryInfo: { source: "homura-curated" },
          });

          const self = this;
          const listener = {
            onDownloadFailed(inst) {
              inst.removeListener(listener);
              self._sendCuratedEvent({ kind: "install-error", id: entry.id, error: "Download failed" });
            },
            onInstallFailed(inst) {
              inst.removeListener(listener);
              self._sendCuratedEvent({ kind: "install-error", id: entry.id, error: "Install failed" });
            },
            onInstallCancelled(inst) {
              inst.removeListener(listener);
              self._sendCuratedEvent({ kind: "install-cancelled", id: entry.id });
            },
            onInstallEnded(inst, addon) {
              inst.removeListener(listener);
              self._sendCuratedEvent({
                kind: "addon-changed",
                id: entry.id,
                installed: true,
                enabled: Boolean(addon?.isActive),
                version: addon?.version || "",
              });
            },
          };
          install.addListener(listener);

          const browser = this.browsingContext?.top?.embedderElement;
          if (!browser) {
            return { ok: false, fallbackUrl, error: "Browser window reference unavailable" };
          }
          await AddonManager.installAddonFromWebpage(
            "application/x-xpinstall",
            browser,
            Services.scriptSecurityManager.getSystemPrincipal(),
            install
          );
          return { ok: true, id: entry.id, fallbackUrl };
        } catch (err) {
          return { ok: false, fallbackUrl, error: String(err?.message || err) };
        }
      }

      default:
        return null;
    }
  }
}
