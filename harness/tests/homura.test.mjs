import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_UPDATER_MODE,
  HOMURA_GECKO_BASE,
  HOMURA_NEWTAB_URL,
  detectSecurityRelease,
  getBuiltinReleaseChangelog,
  isNewerVersion,
  isTrustedUpdateUrl,
  normalizeReleaseInfo,
  parseHomepagePref,
  parseReleaseNotesItems,
  parseSha256Text,
  resolveHomepagePref,
  selectUpdatePackage,
  shouldShowPostUpdateNotice,
  validateUpdateArchiveEntries,
} from "../../browser/homura/shared/updater-core.mjs";
import {
  buildYtDlpCommandArgs,
  deriveDisplayFilenameFromPath,
  isAllowedSocialVideoUrl,
  parseYtDlpOutputLine,
  resolveSocialVideoTarget,
} from "../../browser/homura/shared/video-grabber-core.mjs";
import {
  ALLOWED_INTERNAL_THEMES,
  CURATED_ADDON_CATEGORIES,
  CURATED_RECOMMENDED_ADDONS,
  buildAmoApiUrl,
  buildAmoListingUrl,
  detectThemeCompatibilityConflict,
  filterCuratedAddons,
  getCuratedAddonById,
} from "../../browser/homura/shared/recommended-addons-core.mjs";
import {
  attributeProcessMemory,
  classifyRamHeatTier,
  formatMemoryLabel,
  normalizeRamBadgeDisplayMode,
} from "../../browser/homura/shared/ram-core.mjs";
import {
  THERMAL_STATES,
  evaluateTabThermalState,
  isTabShielded,
  planCeilingEvictions,
  planExtinguishSweep,
} from "../../browser/homura/shared/thermal-core.mjs";
import {
  CHROME_GLITTER_OPTIONS,
  THEME_PRESETS,
  resolveChromeGlitter,
  resolveScheduledThemeId,
  sanitizeTheme,
  themeToCssVars,
} from "../../browser/homura/shared/theme-core.mjs";
import {
  decryptBackupBundle,
  encryptBackupBundle,
  isEncryptedBackupEnvelope,
} from "../../browser/homura/shared/backup-crypto-core.mjs";
import {
  PRESET_SCENE_MAP,
  SCENE_STYLES,
  buildSceneSvgString,
  getSparkProfile,
  resolveSceneStyle,
} from "../../browser/homura/shared/backdrop-scenes.mjs";
import {
  buildPrePaintAntiAiCss,
  findCollapsibleAiWrapper,
  matchAntiAiRules,
  maybeRewriteGoogleClassicWebUrl,
  toggleBypassHost,
} from "../../browser/homura/shared/anti-ai-core.mjs";
import {
  buildFallbackBriefing,
  buildRssFeedDescriptors,
  cleanNewsHeadline,
  CURATED_NEWS_SOURCES,
  normalizeNewsSourceInput,
  extractAlternateRssFromHtml,
  buildSearchUrl,
  dedupeAndFilterArticles,
  extractOgImageFromHtml,
  formatRelativeTime,
  formatTemp,
  inferCityFromTimezone,
  isSectionIndexHeadline,
  isSponsoredNewsItem,
  SEARCH_PROVIDERS,
  stripHtmlTags,
  unwrapNewsRedirectUrl,
  wmoWeatherInfo,
} from "../../browser/homura/shared/startpage-core.mjs";
import {
  BIRD_X,
  createInitialGameState,
  createPerchedPhoenixButton,
  createRovingPhoenixEasterEgg,
  flapBird,
  GROUND_Y,
  stepGame,
} from "../../browser/homura/shared/ember-flight.mjs";
import {
  buildAutoDarkCss,
  computeRelativeLuminance,
  parseCssRgb,
  shouldAutoDarkenPage,
  toggleDarkBypassHost,
} from "../../browser/homura/shared/dark-mode-core.mjs";
import { stripTrackingParams } from "../../browser/homura/shared/url-hygiene-core.mjs";
import { ENGINE_INTERNALS_GROUPS } from "../../browser/homura/shared/internals-core.mjs";
import {
  buildTimeTravelFallbackUrl,
  buildWaybackUrl,
  ERA_PRESETS,
  formatWaybackTimestamp,
  isSearchQueryUrl,
  maskWaybackUrlForDisplay,
  normalizeDateStr,
  parseTimeTravelFallbackUrl,
  parseWaybackUrl,
  shouldInterceptTimeTravel,
} from "../../browser/homura/shared/time-travel-core.mjs";
import {
  chromeTimeToDate,
  parseChromeLocalStateProfiles,
  parseChromiumBookmarksJson,
  parseLoginsCsv,
  parseNetscapeBookmarksHtml,
  parseProfilesIniText,
  prTimeToDate,
} from "../../browser/homura/shared/importer-core.mjs";
import {
  decryptNssLoginField,
  unlockNssMasterKey,
  unlockNssMasterKeys,
} from "../../browser/homura/shared/nss-pbe.mjs";
import {
  addCustomWorkspace,
  DEFAULT_WORKSPACES,
  getAllWorkspaces,
  parseCustomWorkspaces,
  popEphemeralClosedTab,
  pushEphemeralClosedTab,
  removeCustomWorkspace,
  resolveWorkspaceTabVisibility,
} from "../../browser/homura/shared/workspaces-core.mjs";
import {
  classifyConnectionPhase,
  classifySecurityBadge,
  computeSmoothedRate,
  DEFAULT_STALL_THRESHOLD_MS,
  formatTelemetryStatusUrl,
  formatTransferRate,
} from "../../browser/homura/shared/telemetry-core.mjs";
import {
  addProfileToRegistry,
  createInitialRegistry,
  normalizeRegistry,
  removeProfileFromRegistry,
  shouldShowStartupPicker,
  slugifyProfileId,
  updateProfileInRegistry,
} from "../../browser/homura/shared/profiles-core.mjs";
import { parseCacheHeadersText } from "../../browser/homura/modules/PageInfoEnhancer.sys.mjs";
import {
  DEFAULT_PINNED_TOOLBAR_BUTTONS,
  parsePinnedToolbarButtons,
  TOOLBAR_BUTTON_DEFS,
  toggleToolbarButtonPin,
} from "../../browser/homura/shared/toolbar-core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RULES_PATH = path.resolve(__dirname, "../../browser/homura/config/anti-ai-rules.json");
const ANTI_AI_RULES = JSON.parse(fs.readFileSync(RULES_PATH, "utf-8"));

test("RAM Core: formats compact and explicit memory sizes and shared markers", () => {
  assert.equal(formatMemoryLabel(0, "compact"), "0M");
  assert.equal(formatMemoryLabel(0, "explicit"), "0 MB");
  assert.equal(formatMemoryLabel(48 * 1024 * 1024, "compact", false), "48M");
  assert.equal(formatMemoryLabel(48 * 1024 * 1024, "compact", true), "~48M");
  assert.equal(formatMemoryLabel(1536 * 1024 * 1024, "explicit", false), "1.5 GB");
});

test("RAM Core: classifies thermal heat tiers, display modes, and splits shared processes cleanly", () => {
  assert.equal(normalizeRamBadgeDisplayMode(), "flame");
  assert.equal(normalizeRamBadgeDisplayMode("flame-hover"), "flame-hover");
  assert.equal(normalizeRamBadgeDisplayMode("HYBRID"), "hybrid");
  assert.equal(normalizeRamBadgeDisplayMode("number"), "number");
  assert.equal(normalizeRamBadgeDisplayMode("invalid"), "flame");
  assert.equal(classifyRamHeatTier(50 * 1024 * 1024, "ember"), "cool");
  assert.equal(classifyRamHeatTier(150 * 1024 * 1024, "ember"), "warm");
  assert.equal(classifyRamHeatTier(420 * 1024 * 1024, "ember"), "hot");
  assert.equal(classifyRamHeatTier(700 * 1024 * 1024, "ember"), "critical");
  assert.equal(classifyRamHeatTier(200 * 1024 * 1024, "ash"), "ash");

  const tabs = [
    { id: "a", weightHint: 1 },
    { id: "b", weightHint: 1 },
    { id: "c", discarded: true, thermalState: "ash" },
  ];
  const procs = [{ pid: 42, memoryBytes: 120 * 1024 * 1024, tabIds: ["a", "b", "c"] }];
  const map = attributeProcessMemory(tabs, procs);

  assert.equal(map.get("a").shared, true);
  assert.equal(map.get("a").sharedCount, 2);
  assert.equal(map.get("a").bytes, 60 * 1024 * 1024);
  assert.equal(map.get("c").bytes, 0);
});

test("Thermal Engine: transitions Ember -> Smolder -> Ash while protecting Streaming Shield", () => {
  const now = 1_000_000;
  assert.equal(
    evaluateTabThermalState({ active: false, lastActiveAt: now - 30_000 }, now),
    THERMAL_STATES.EMBER
  );
  assert.equal(
    evaluateTabThermalState({ active: false, lastActiveAt: now - 3 * 60_000 }, now),
    THERMAL_STATES.SMOLDER
  );
  assert.equal(
    evaluateTabThermalState({ active: false, lastActiveAt: now - 11 * 60_000 }, now),
    THERMAL_STATES.ASH
  );
  // Active streaming video/DRM stays protected in Ember indefinitely
  assert.equal(
    evaluateTabThermalState(
      { active: false, drmActive: true, videoPlaying: true, lastActiveAt: now - 60 * 60_000 },
      now
    ),
    THERMAL_STATES.EMBER
  );
  assert.equal(isTabShielded({ active: false, audioPlaying: true }), true);
});

test("Thermal Engine: Extinguish sweep and RAM ceiling eviction skip shielded tabs", () => {
  const tabs = [
    { id: "active", active: true, memoryBytes: 300 * 1024 * 1024, lastActiveAt: 10 },
    { id: "stream", videoPlaying: true, memoryBytes: 500 * 1024 * 1024, lastActiveAt: 1 },
    { id: "heavyIdle", memoryBytes: 220 * 1024 * 1024, lastActiveAt: 2 },
    { id: "lightIdle", memoryBytes: 40 * 1024 * 1024, lastActiveAt: 5 },
  ];
  const sweep = planExtinguishSweep(tabs);
  assert.deepEqual(sweep.toAsh, ["heavyIdle"]);
  assert.deepEqual(sweep.toSmolder, ["lightIdle"]);
  assert.deepEqual(sweep.protectedIds, ["active", "stream"]);

  const victims = planCeilingEvictions(tabs, 1060 * 1024 * 1024, 900);
  assert.deepEqual(victims, ["heavyIdle"]);
});

test("Theme Forge: sanitizes untrusted JSON, builds CSS tokens, and resolves Day/Night schedule", () => {
  const dirty = {
    name: "Bad;Injection",
    colors: { flamePrimary: "red;background:url(evil)", bgVoid: "#110912" },
    gradient: { chromeImage: "javascript:alert(1)" },
    geometry: { radiusPx: 999 },
  };
  const clean = sanitizeTheme(dirty);
  assert.equal(clean.colors.bgVoid, "#110912");
  assert.equal(clean.colors.flamePrimary, THEME_PRESETS["dark-flames-night"].colors.flamePrimary);
  assert.equal(clean.gradient.chromeImage, "");
  assert.equal(clean.geometry.radiusPx, 18);

  const vars = themeToCssVars(clean);
  assert.equal(vars["--homura-bg-void"], "#110912");
  assert.equal(vars["--homura-radius"], "18px");

  const sched = { enabled: true, dayStartHour: 7, nightStartHour: 19, dayThemeId: "cinder-ash", nightThemeId: "dark-flames-night" };
  assert.equal(resolveScheduledThemeId(sched, 13), "cinder-ash");
  assert.equal(resolveScheduledThemeId(sched, 23), "dark-flames-night");
});

test("Theme Forge: all 6 Twilight Ember presets sanitize cleanly and match theme-tokens.css defaults", () => {
  const expectedIds = [
    "dark-flames-night",
    "blood-moon-gothic",
    "cinder-ash",
    "obsidian-frost",
    "neon-ember-arcade",
    "sunset-phoenix",
  ];
  for (const id of expectedIds) {
    const preset = THEME_PRESETS[id];
    assert.ok(preset, `Missing preset ${id}`);
    const clean = sanitizeTheme(preset);
    assert.equal(clean.id, id);
    assert.deepEqual(clean.colors, preset.colors);
    const cssVars = themeToCssVars(preset);
    assert.equal(cssVars["--homura-bg-void"], preset.colors.bgVoid);
    assert.equal(cssVars["--homura-flame-primary"], preset.colors.flamePrimary);
    assert.equal(cssVars["--homura-text-primary"], preset.colors.textPrimary);
  }

  const defaultVars = themeToCssVars(THEME_PRESETS["dark-flames-night"]);
  const tokensCss = fs.readFileSync(
    path.resolve(__dirname, "../../browser/homura/styles/theme-tokens.css"),
    "utf-8"
  );
  const norm = (s) => String(s).replace(/["']/g, "").trim().toLowerCase();
  for (const [token, val] of Object.entries(defaultVars)) {
    if (
      token === "--homura-chrome-image" ||
      token === "--homura-newtab-image" ||
      token === "--homura-menu-bg-full" ||
      token === "--homura-menu-bg-compact"
    ) {
      continue;
    }
    const match = tokensCss.match(new RegExp(`${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\\s*([^;]+);`));
    assert.ok(match, `theme-tokens.css missing ${token}`);
    assert.equal(
      norm(match[1]),
      norm(val),
      `Mismatch for ${token} between theme-core.mjs and theme-tokens.css`
    );
  }

  // Verify dynamic atmospheric menu SVGs reflect selected theme palette & block CSS injection
  const blueVars = themeToCssVars(THEME_PRESETS["obsidian-frost"]);
  assert.match(blueVars["--homura-menu-bg-full"], /^url\("data:image\/svg\+xml,/);
  assert.match(decodeURIComponent(blueVars["--homura-menu-bg-full"]), /#2BE4FF/i);
  assert.match(decodeURIComponent(blueVars["--homura-menu-bg-compact"]), /#5A6BFF/i);

  const bloodVars = themeToCssVars(THEME_PRESETS["blood-moon-gothic"]);
  assert.match(decodeURIComponent(bloodVars["--homura-menu-bg-full"]), /#FF2A6D/i);
  assert.match(decodeURIComponent(bloodVars["--homura-menu-bg-compact"]), /#C9184A/i);

  const dirtyVars = themeToCssVars({
    colors: { flamePrimary: 'red" onload="alert(1)' },
    gradient: { start: "<script>" },
  });
  assert.ok(!decodeURIComponent(dirtyVars["--homura-menu-bg-full"]).includes("alert(1)"));
  assert.ok(!decodeURIComponent(dirtyVars["--homura-menu-bg-full"]).includes("<script>"));
});

test("Anti-AI Shield: matches Google Gemini & YouTube rules, respects bypass list, and rewrites ?udm=14 safely", () => {
  const matchedGoogle = matchAntiAiRules("https://www.google.com/search?q=firefox", ANTI_AI_RULES, {
    enabled: true,
    googleGeminiStrip: true,
  });
  assert.equal(matchedGoogle.length, 1);
  assert.equal(matchedGoogle[0].siteKey, "google_search");

  const css = buildPrePaintAntiAiCss(matchedGoogle);
  assert.match(css, /#m-x-content/);
  assert.match(css, /display: none !important/);
  assert.match(css, /min-height: 0 !important/);
  assert.match(css, /margin: 0 !important/);

  // Verify wrapper climbing collapses outer AI container + divider while stopping before organic results
  const mkNode = (tag, id = "", text = "", attrs = {}) => ({
    tagName: tag,
    id,
    textContent: text,
    children: [],
    parentElement: null,
    getAttribute: (k) => attrs[k] || "",
    querySelector: () => attrs._organic || null,
  });
  const rso = mkNode("DIV", "rso");
  const aiMjj = mkNode("DIV", "", "");
  const aiInner = mkNode("DIV", "m-x-content", "AI Overview summary");
  const aiFooter = mkNode("DIV", "", "Generative AI is experimental");
  aiMjj.children = [aiInner, aiFooter];
  aiInner.parentElement = aiMjj;
  aiFooter.parentElement = aiMjj;
  const orgMjj = mkNode("DIV", "", "Mozilla Support", { _organic: { tagName: "H3" } });
  rso.children = [aiMjj, orgMjj];
  aiMjj.parentElement = rso;
  orgMjj.parentElement = rso;
  assert.equal(findCollapsibleAiWrapper(aiInner), aiMjj);

  const bypassed = matchAntiAiRules("https://www.google.com/search?q=firefox", ANTI_AI_RULES, {
    enabled: true,
    bypassHosts: ["www.google.com"],
  });
  assert.equal(bypassed.length, 0);

  assert.equal(
    maybeRewriteGoogleClassicWebUrl("https://www.google.com/search?q=homura", {
      enabled: true,
      googleClassicWebUdm14: true,
    }),
    "https://www.google.com/search?q=homura&udm=14"
  );
  // Preserve explicit Images/Videos/tbm queries
  assert.equal(
    maybeRewriteGoogleClassicWebUrl("https://www.google.com/search?q=homura&tbm=isch", {
      enabled: true,
      googleClassicWebUdm14: true,
    }),
    null
  );

  const toggledOn = toggleBypassHost([], "https://www.google.com/search?q=homura");
  assert.equal(toggledOn.bypassed, true);
  assert.deepEqual(toggledOn.bypassHosts, ["www.google.com"]);
  const toggledOff = toggleBypassHost(toggledOn.bypassHosts, "www.google.com");
  assert.equal(toggledOff.bypassed, false);
  assert.deepEqual(toggledOff.bypassHosts, []);
});

test("Start Page Core: infers region from timezone cleanly, unwraps redirects, and filters sponsored cards", () => {
  const nl = inferCityFromTimezone("America/St_Johns");
  assert.equal(nl.city, "St. John's");
  assert.equal(nl.country, "CA");

  assert.equal(formatTemp(0, "C"), "0°C");
  assert.equal(formatTemp(20, "F"), "68°F");
  assert.equal(wmoWeatherInfo(71).icon, "snow");

  assert.equal(
    unwrapNewsRedirectUrl("https://www.bing.com/news/apiclick.aspx?ref=FexRss&url=https%3a%2f%2fwww.cbc.ca%2fnews%2fcanada"),
    "https://www.cbc.ca/news/canada"
  );
  assert.equal(isSponsoredNewsItem({ title: "Save 20% Today", source: "Sponsored Partner" }), true);
  assert.equal(isSponsoredNewsItem({ title: "Harbor Weather Update", source: "CBC News" }), false);

  const preview = buildFallbackBriefing(nl, "C");
  assert.ok(preview.articles.length >= 3);
  assert.equal(preview.offline, true);
});

test("Obsidian Dark Engine: detects white vs native dark pages, preserves media, and toggles site bypasses", () => {
  const white = parseCssRgb("rgb(255, 255, 255)");
  assert.ok(computeRelativeLuminance(white) > 0.9);
  const dark = parseCssRgb("rgb(15, 14, 19)");
  assert.ok(computeRelativeLuminance(dark) < 0.02);

  assert.equal(
    shouldAutoDarkenPage({ mode: "smart", url: "https://example.com", bodyBgColor: "rgb(255, 255, 255)" }),
    true
  );
  assert.equal(
    shouldAutoDarkenPage({ mode: "smart", url: "https://github.com", bodyBgColor: "rgb(13, 17, 23)" }),
    false
  );
  assert.equal(
    shouldAutoDarkenPage({ mode: "smart", url: "https://youtube.com", prefersDarkDeclared: true }),
    false
  );
  assert.equal(
    shouldAutoDarkenPage({ mode: "smart", url: "https://example.com", bodyBgColor: "rgb(255, 255, 255)", bypassHosts: ["example.com"] }),
    false
  );

  const css = buildAutoDarkCss({ warmthPct: 8 });
  assert.match(css, /invert\(0\.92\)/);
  assert.match(css, /img,\s*picture,\s*video/i);
  assert.equal(toggleDarkBypassHost([], "https://docs.python.org/3/").bypassed, true);
});

test("URL Hygiene & Internals Directory: strips tracking params and exposes clean about:* routes", () => {
  assert.equal(
    stripTrackingParams("https://example.com/article?utm_source=x&utm_medium=social&id=42&fbclid=abc"),
    "https://example.com/article?id=42"
  );
  assert.equal(
    stripTrackingParams("https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=track123&t=45"),
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=45"
  );
  assert.equal(
    stripTrackingParams("https://example.org/search?q=homura&si=2"),
    "https://example.org/search?q=homura&si=2"
  );

  const allRoutes = ENGINE_INTERNALS_GROUPS.flatMap((g) => g.items);
  assert.ok(allRoutes.some((i) => i.url === "about:config"));
  assert.ok(allRoutes.some((i) => i.url === "about:processes"));
  for (const item of allRoutes) {
    assert.ok(item.url.startsWith("about:"));
    assert.equal(/\b(firefox|mozilla)\b/i.test(`${item.title} ${item.desc}`), false);
  }
});

test("Optional Browsing History & Welcome Tour: history defaults off, tour covers 6 steps + Chrome spotlight", () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const cfg = fs.readFileSync(path.join(rootDir, "browser", "homura", "autoconfig", "homura.cfg"), "utf8");
  assert.match(cfg, /defaultPref\("places\.history\.enabled",\s*false\)/);
  assert.equal(/lockPref\("places\.history\.enabled"/.test(cfg), false);

  const newtabXhtml = fs.readFileSync(
    path.join(rootDir, "browser", "homura", "pages", "newtab", "nightfall-hearth.xhtml"),
    "utf8"
  );
  assert.match(newtabXhtml, /id="tour-history-enabled"/);
  assert.match(newtabXhtml, /class="welcome-divider-svg"/);
  for (let i = 0; i <= 5; i += 1) {
    assert.ok(newtabXhtml.includes(`data-slide="${i}"`), `missing slide ${i}`);
  }

  const settingsXhtml = fs.readFileSync(
    path.join(rootDir, "browser", "homura", "pages", "settings", "homura-settings.xhtml"),
    "utf8"
  );
  assert.match(settingsXhtml, /data-pref="privacy\.historyEnabled"/);
  assert.match(settingsXhtml, /id="replay-welcome-btn"/);

  const bootstrap = fs.readFileSync(
    path.join(rootDir, "browser", "homura", "modules", "HomuraBootstrap.sys.mjs"),
    "utf8"
  );
  assert.match(bootstrap, /export function setTourSpotlight/);
  assert.match(bootstrap, /homura-history/);
  assert.match(bootstrap, /about:neterror\?\*/);
});

test("Multi-Scope News & Promoted Search Providers: builds city/province/blend/national feeds, dedupes, and filters", () => {
  assert.equal(SEARCH_PROVIDERS[0].id, "Startpage");
  assert.equal(SEARCH_PROVIDERS[0].tier, "private");
  assert.ok(SEARCH_PROVIDERS.some((p) => p.id === "Google" && p.tier === "classic"));
  assert.ok(SEARCH_PROVIDERS.some((p) => p.id === "Bing" && p.tier === "classic"));
  assert.match(buildSearchUrl("Google Classic (No AI)", "linux"), /udm=14/);
  assert.match(buildSearchUrl("Bing", "homura"), /bing\.com\/search/);

  const baseLoc = {
    city: "Mount Pearl",
    region: "Newfoundland & Labrador",
    country: "CA",
    activeTopic: "local",
    interests: ["Gaming", "Space"],
    customFeeds: [
      { url: "https://www.cbc.ca/webfeed/rss/rss-canada-newfoundland", label: "CBC NL" },
      { url: "javascript:alert(1)", label: "Bad" },
    ],
  };

  const cityFeeds = buildRssFeedDescriptors({ ...baseLoc, newsScope: "city" });
  assert.equal(cityFeeds[0].tag, "Mount Pearl");
  assert.ok(cityFeeds.some((f) => f.tag === "Gaming" && f.isInterest));
  assert.ok(cityFeeds.some((f) => f.tag === "Space" && f.isInterest));
  assert.ok(cityFeeds.some((f) => f.tag === "CBC NL"));
  assert.equal(cityFeeds.some((f) => f.tag === "Bad"), false);

  const provFeeds = buildRssFeedDescriptors({ ...baseLoc, newsScope: "province" });
  assert.equal(provFeeds[0].tag, "Newfoundland & Labrador");
  assert.match(decodeURIComponent(provFeeds[0].primaryUrl), /Newfoundland & Labrador/);

  const blendFeeds = buildRssFeedDescriptors({ ...baseLoc, newsScope: "blend" });
  assert.ok(blendFeeds.some((f) => f.tag === "Mount Pearl"));
  assert.ok(blendFeeds.some((f) => f.tag === "Newfoundland & Labrador"));

  const natFeeds = buildRssFeedDescriptors({ ...baseLoc, newsScope: "national" });
  assert.equal(natFeeds[0].tag, "Canada");
  assert.match(decodeURIComponent(natFeeds[0].primaryUrl), /Canada news/i);
  assert.match(natFeeds[0].fallbackUrl, /bing\.com\/news\/search/i);

  assert.ok(Array.isArray(CURATED_NEWS_SOURCES) && CURATED_NEWS_SOURCES.length >= 12);
  assert.ok(CURATED_NEWS_SOURCES.some((s) => s.id === "bbc"));
  assert.ok(CURATED_NEWS_SOURCES.some((s) => s.id === "reuters"));

  const normDomain = normalizeNewsSourceInput("bbc.com", "BBC News");
  assert.equal(normDomain?.kind, "domain");
  assert.equal(normDomain?.host, "bbc.com");
  assert.equal(normDomain?.label, "BBC News");

  const normOutlet = normalizeNewsSourceInput("Associated Press");
  assert.equal(normOutlet?.kind, "outlet");
  assert.equal(normOutlet?.label, "Associated Press");

  const normRss = normalizeNewsSourceInput("https://news.example.org/rss.xml");
  assert.equal(normRss?.kind, "rss");
  assert.equal(normRss?.url, "https://news.example.org/rss.xml");

  assert.equal(normalizeNewsSourceInput("javascript:alert(1)"), null);

  assert.equal(
    extractAlternateRssFromHtml(
      '<head><link rel="alternate" type="application/rss+xml" title="Tech Feed" href="/feed.xml"></head>',
      "https://news.example.org/article"
    ),
    "https://news.example.org/feed.xml"
  );
  assert.equal(
    extractAlternateRssFromHtml(
      '<head><link href="https://atom.example.org/all.atom" type="application/atom+xml" rel="alternate" /></head>',
      "https://example.org"
    ),
    "https://atom.example.org/all.atom"
  );

  const srcOnlyFeeds = buildRssFeedDescriptors({
    ...baseLoc,
    newsScope: "blend",
    selectedSources: ["bbc", "arstechnica"],
    sourceMode: "sources_only",
    customFeeds: [
      { kind: "outlet", label: "CBC NL", url: "cbc.ca", enabled: true },
    ],
  });
  assert.ok(srcOnlyFeeds.some((f) => f.tag === "BBC World"));
  assert.ok(srcOnlyFeeds.some((f) => f.tag === "Ars Technica"));
  assert.ok(srcOnlyFeeds.some((f) => f.tag === "CBC NL" && decodeURIComponent(f.primaryUrl).includes("site:cbc.ca")));
  assert.equal(srcOnlyFeeds.some((f) => f.tag === "Mount Pearl"), false);

  const focusedFeeds = buildRssFeedDescriptors({
    ...baseLoc,
    newsScope: "blend",
    sourceMode: "blended",
    activeInterestFilter: "Gaming",
  });
  assert.equal(focusedFeeds[0].tag, "Gaming");
  assert.equal(focusedFeeds[0].isInterest, true);
  assert.equal(focusedFeeds.some((f) => f.tag === "Space"), false);

  const filtered = dedupeAndFilterArticles([
    { title: "Storm Warning for Avalon Peninsula Today", source: "CBC News", url: "https://cbc.ca/story1?utm_x=1", pubDateMs: 200 },
    { title: "Storm Warning for Avalon Peninsula Today", source: "Yahoo Mirror", url: "https://cbc.ca/story1/", pubDateMs: 190 },
    { title: "Noisy Gossip Tabloid Story", source: "Tabloid Daily", url: "https://tabloid.example/1", pubDateMs: 300 },
    { title: "Tech Hub Opens Downtown", source: "Local Wire", url: "https://localwire.example/tech", pubDateMs: 100 },
  ], {
    mutedSources: ["tabloid"],
    mutedKeywords: ["downtown"],
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].source, "CBC News");

  const withThumbsOnly = dedupeAndFilterArticles([
    { title: "Story Without Any Thumbnail Image", source: "Wire A", url: "https://a.example/1", imageUrl: "", pubDateMs: 300 },
    { title: "Story With Real Hero Photo", source: "Wire B", url: "https://b.example/2", imageUrl: "http://cdn.example/photo.jpg", pubDateMs: 200 },
  ], { requireThumbnails: true });
  assert.equal(withThumbsOnly.length, 1);
  assert.equal(withThumbsOnly[0].source, "Wire B");

  assert.equal(
    stripHtmlTags("Eyedrops recalled &amp;nbsp;&nbsp; &ldquo;Health Canada&rdquo; says &#39;unlikely&#x2019; &ndash; CBC"),
    "Eyedrops recalled \"Health Canada\" says 'unlikely’ – CBC"
  );

  assert.equal(
    extractOgImageFromHtml('<meta property="og:image" content="/hero/storm.jpg">', "https://cbc.ca/news/local"),
    "https://cbc.ca/hero/storm.jpg"
  );
  assert.equal(
    extractOgImageFromHtml('<meta content="https://cdn.example/card.jpg" name="twitter:image">', "https://example.com"),
    "https://cdn.example/card.jpg"
  );
  assert.equal(
    extractOgImageFromHtml('<meta property="og:image" content="data:image/png;base64,AAA">', "https://example.com"),
    ""
  );

  const many = Array.from({ length: 30 }, (_, i) => ({
    title: `Unique Local Headline Number ${i + 100} Extended`,
    source: "Wire",
    url: `https://wire.example/item-${i}`,
    pubDateMs: 1000 + i,
  }));
  assert.equal(dedupeAndFilterArticles(many, { maxItems: 48 }).length, 30);

  // Reject junk section/hub headlines, strip duplicate trailing source suffix, format recent timestamps
  assert.equal(isSectionIndexHeadline("Canada News", "https://nationalpost.com/category/news/canada/"), true);
  assert.equal(isSectionIndexHeadline("Canada News Stories, Updates ad Headlines | Toronto Sun", "https://torontosun.com/category/news/canada/"), true);
  assert.equal(isSectionIndexHeadline("Head-on collision in St. John's sends multiple people to hospital", "https://ntv.ca/story-123"), false);
  assert.equal(cleanNewsHeadline("Storm hits coast | CBC News", "CBC News"), "Storm hits coast");
  const nowRef = Date.UTC(2026, 11, 21, 5, 0, 0);
  assert.equal(formatRelativeTime(new Date(nowRef - 15_000).toUTCString(), nowRef), "Just now");
  assert.equal(formatRelativeTime(new Date(nowRef - 3_600_000).toUTCString(), nowRef), "1h ago");
  const cleanedArticles = dedupeAndFilterArticles([
    { title: "Canada News", source: "National Post", url: "https://nationalpost.com/news/canada", pubDateMs: 300 },
    { title: "Canada News Stories, Updates ad Headlines | Toronto Sun", source: "Toronto Sun", url: "https://torontosun.com/canada", pubDateMs: 250 },
    { title: "Real Hydro Plant Contract Announced | Wire", source: "Wire", url: "https://wire.example/contract", pubDateMs: 200 },
  ]);
  assert.equal(cleanedArticles.length, 1);
  assert.equal(cleanedArticles[0].title, "Real Hydro Plant Contract Announced");
});

test("Ember Flight 16-bit Arcade: flaps, scores passing pillars cleanly, persists high score, and roving bird cycles", () => {
  assert.equal(typeof createPerchedPhoenixButton, "function");
  assert.equal(typeof createRovingPhoenixEasterEgg, "function");

  let scheduledFn = null;
  let rafFn = null;
  let clicks = 0;
  let removed = false;
  const fakeListeners = {};
  const fakeEl = () => ({
    style: {},
    setAttribute() {},
    appendChild() {},
    addEventListener(type, fn) {
      fakeListeners[type] = fn;
    },
    getContext() {
      return { clearRect() {}, fillRect() {}, fillStyle: "" };
    },
    remove() {
      removed = true;
    },
  });
  const fakeDoc = {
    documentElement: { clientWidth: 1280, clientHeight: 720 },
    defaultView: {
      innerWidth: 1280,
      innerHeight: 720,
      setTimeout(fn) {
        scheduledFn = fn;
        return 1;
      },
      clearTimeout() {
        scheduledFn = null;
      },
      requestAnimationFrame(fn) {
        rafFn = fn;
        return 2;
      },
      cancelAnimationFrame() {
        rafFn = null;
      },
      performance: { now: () => 1000 },
    },
    createElementNS: () => fakeEl(),
  };

  const roving = createRovingPhoenixEasterEgg(fakeDoc, () => {
    clicks += 1;
  });
  assert.equal(roving.getState().phase, "resting");
  scheduledFn?.();
  assert.equal(roving.getState().phase, "flying");
  assert.equal(roving.element.style.pointerEvents, "auto");
  rafFn?.(2200);
  assert.ok(roving.element.style.left.endsWith("px"));
  assert.ok(roving.element.style.transform.includes("scaleX("));
  fakeListeners.click?.({ preventDefault() {}, stopPropagation() {} });
  assert.equal(clicks, 1);
  assert.equal(roving.getState().paused, true);
  assert.equal(roving.getState().phase, "resting");
  roving.resume();
  assert.equal(roving.getState().paused, false);
  roving.destroy();
  assert.equal(removed, true);
  const state = createInitialGameState(2);
  assert.equal(state.phase, "idle");

  const fl = flapBird(state, () => 0.5);
  assert.equal(fl.event, "flap");
  assert.equal(state.phase, "playing");

  // Force one pillar just ahead of BIRD_X that will cross behind BIRD_X smoothly
  state.pipes.push({ x: BIRD_X - 31, gapTop: 60, gapBottom: 140, scored: false });
  state.birdY = 95;
  state.birdVy = 0;
  const resScore = stepGame(state, () => 0.5);
  assert.equal(resScore.event, "score");
  assert.equal(state.score, 1);

  // Advance until bird falls to ground and triggers gameover cleanly
  state.birdY = GROUND_Y - 1;
  const resCrash = stepGame(state, () => 0.5);
  assert.equal(resCrash.event, "gameover");
  assert.equal(state.phase, "gameover");
  assert.equal(state.bestScore, 2);
});

test("Time Travel Core: timestamps, Wayback wrapping/unwrapping, search bypass, and top-bar URL masking", () => {
  assert.ok(ERA_PRESETS.some((e) => e.label === "2012"));
  assert.equal(normalizeDateStr("1985-01-01"), "1996-01-01");
  assert.equal(formatWaybackTimestamp("2012-06-15", "14:30", { useUtc: true }), "20120615143000");

  const parsed = parseWaybackUrl("https://web.archive.org/web/20110615143022id_/http://example.com:80/old-page?x=1");
  assert.equal(parsed.isWayback, true);
  assert.equal(parsed.snapshotTs, "20110615143022");
  assert.equal(parsed.snapshotLabel, "Jun 15, 2011");
  assert.equal(parsed.originalUrl, "http://example.com/old-page?x=1");

  // Prevent recursive double-wrapping of existing Wayback URLs
  const rewrapped = buildWaybackUrl(
    "https://web.archive.org/web/20080101000000/https://www.wikipedia.org/",
    "20160515120000"
  );
  assert.equal(rewrapped, "https://web.archive.org/web/20160515120000/https://www.wikipedia.org/");

  const masked = maskWaybackUrlForDisplay(
    "https://web.archive.org/web/20080910120000/https://www.wikipedia.org/wiki/Fire",
    { hideArchiveUrl: true }
  );
  assert.equal(masked.masked, true);
  assert.equal(masked.displayUrl, "www.wikipedia.org/wiki/Fire");
  assert.equal(masked.fullOriginalUrl, "https://www.wikipedia.org/wiki/Fire");
  assert.equal(masked.snapshotLabel, "Sep 10, 2008");

  assert.equal(isSearchQueryUrl("https://www.startpage.com/do/search?query=retro"), true);
  assert.equal(isSearchQueryUrl("https://www.google.com/search?q=homura"), true);
  assert.equal(isSearchQueryUrl("https://www.google.com/"), false);

  assert.equal(shouldInterceptTimeTravel("https://example.com/blog", { enabled: true, bypassSearches: true }), true);
  assert.equal(shouldInterceptTimeTravel("https://www.google.com/search?q=homura", { enabled: true, bypassSearches: true }), false);
  assert.equal(shouldInterceptTimeTravel("https://www.google.com/", { enabled: true, bypassSearches: true }), true);
  assert.equal(shouldInterceptTimeTravel("http://localhost:3000/", { enabled: true }), false);
  assert.equal(shouldInterceptTimeTravel("https://web.archive.org/web/2012/https://example.com", { enabled: true }), false);
  assert.equal(shouldInterceptTimeTravel("https://example.com/home", { enabled: true, bypassHosts: ["example.com"] }), false);

  const missUrl = buildTimeTravelFallbackUrl({
    originalUrl: "https://example.com/missing",
    targetDate: "2001-09-11",
    closestUrl: "https://web.archive.org/web/20020101000000/https://example.com/missing",
    closestLabel: "Jan 1, 2002",
  });
  const decoded = parseTimeTravelFallbackUrl(missUrl);
  assert.equal(decoded.originalUrl, "https://example.com/missing");
  assert.equal(decoded.closestLabel, "Jan 1, 2002");
});

test("Day-1 Browser Migration: parses Chromium Bookmarks JSON, Netscape HTML, and Login CSV cleanly", () => {
  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
    <DL><p><DT><H3>Work Docs</H3><DL><p>
      <DT><A HREF="https://mdn.dev/">MDN Web Docs</A>
      <DT><A HREF="javascript:alert(1)">Bad</A>
    </DL></DL>`;
  const htmlParsed = parseNetscapeBookmarksHtml(html);
  assert.equal(htmlParsed.length, 1);
  assert.equal(htmlParsed[0].folder, "Work Docs");
  assert.equal(htmlParsed[0].url, "https://mdn.dev/");

  const chromeJson = JSON.stringify({
    roots: {
      bookmark_bar: {
        children: [
          { type: "url", name: "GitHub", url: "https://github.com/" },
          {
            type: "folder",
            name: "Streams",
            children: [{ type: "url", name: "Twitch", url: "https://www.twitch.tv/" }],
          },
        ],
      },
    },
  });
  const jsonParsed = parseChromiumBookmarksJson(chromeJson);
  assert.equal(jsonParsed.length, 2);
  assert.equal(jsonParsed[0].folder, "Favorites");
  assert.equal(jsonParsed[1].folder, "Streams");

  const csv = 'name,url,username,password\n"Proton, Inc",https://mail.proton.me/login,ada,"pass""word"\n';
  const logins = parseLoginsCsv(csv);
  assert.equal(logins.length, 1);
  assert.equal(logins[0].origin, "https://mail.proton.me");
  assert.equal(logins[0].username, "ada");
  assert.equal(logins[0].password, 'pass"word');
});

test("Workspaces, Ephemeral Ctrl+Shift+T Undo, Call Permissions, & Expanded 8-Step Tour", () => {
  assert.ok(DEFAULT_WORKSPACES.some((w) => w.id === "work"));
  const plan = resolveWorkspaceTabVisibility(
    [
      { id: "0", pinned: true, workspaceId: "general" },
      { id: "1", pinned: false, workspaceId: "work" },
      { id: "2", pinned: false, workspaceId: "media", burner: false, shielded: false },
      { id: "3", pinned: false, workspaceId: "media", shielded: true },
    ],
    "work"
  );
  assert.equal(plan[0].visible, true);
  assert.equal(plan[1].visible, true);
  assert.equal(plan[2].visible, false);
  assert.equal(plan[2].shouldSleep, true);
  assert.equal(plan[3].visible, false);
  assert.equal(plan[3].shouldSleep, false);

  let stack = pushEphemeralClosedTab([], { url: "https://burner.site", burner: true });
  assert.equal(stack.length, 0);
  stack = pushEphemeralClosedTab(stack, { url: "https://docs.example.org/guide", title: "Guide", workspaceId: "work" });
  assert.equal(stack.length, 1);
  const popped = popEphemeralClosedTab(stack);
  assert.equal(popped.item.url, "https://docs.example.org/guide");
  assert.equal(popped.item.workspaceId, "work");
  assert.equal(popped.stack.length, 0);

  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const policies = JSON.parse(fs.readFileSync(path.join(rootDir, "browser", "homura", "config", "homura_policies.json"), "utf8"));
  assert.equal(policies.policies.Permissions.Camera.BlockNewRequests, false);
  assert.equal(policies.policies.Permissions.Microphone.BlockNewRequests, false);
  assert.equal(policies.policies.Permissions.Location.BlockNewRequests, false);
  assert.equal(policies.policies.Permissions.Notifications.BlockNewRequests, true);

  const newtabXhtml = fs.readFileSync(
    path.join(rootDir, "browser", "homura", "pages", "newtab", "nightfall-hearth.xhtml"),
    "utf8"
  );
  for (let i = 0; i <= 7; i += 1) {
    assert.ok(newtabXhtml.includes(`data-slide="${i}"`), `missing tour slide ${i}`);
  }
  assert.match(newtabXhtml, /id="tour-tt-enabled"/);
  assert.match(newtabXhtml, /id="tour-import-auto-btn"/);
  assert.match(newtabXhtml, /id="tour-restore-session"/);
  assert.match(newtabXhtml, /id="tour-homepage-mode"/);
  assert.match(newtabXhtml, /id="tour-make-default-btn"/);
  assert.match(newtabXhtml, /id="welcome-dont-show-btn"/);

  assert.deepEqual(parseHomepagePref(HOMURA_NEWTAB_URL), { mode: "homura", customUrl: "" });
  assert.deepEqual(parseHomepagePref("about:blank"), { mode: "blank", customUrl: "" });
  assert.deepEqual(parseHomepagePref("https://example.org/home"), { mode: "custom", customUrl: "https://example.org/home" });
  assert.equal(resolveHomepagePref("blank"), "about:blank");
  assert.equal(resolveHomepagePref("custom", "startpage.com"), "https://startpage.com");
  assert.equal(resolveHomepagePref("homura"), HOMURA_NEWTAB_URL);
  assert.equal("Homepage" in policies.policies, false);
});

test("Toolbar Core: Slim 6 default pins, JSON/CSV normalization, empty preserve, and toggle", () => {
  assert.deepEqual(DEFAULT_PINNED_TOOLBAR_BUTTONS, ["workspaces", "ram", "bookmarks", "downloads", "shield", "timetravel"]);
  assert.equal(TOOLBAR_BUTTON_DEFS.length, 13);
  assert.deepEqual(parsePinnedToolbarButtons("workspaces, ram, invalid, shield, ram"), ["workspaces", "ram", "shield"]);
  assert.deepEqual(parsePinnedToolbarButtons("[]"), []);
  assert.deepEqual(parsePinnedToolbarButtons(""), []);
  assert.deepEqual(parsePinnedToolbarButtons("not-valid{"), [...DEFAULT_PINNED_TOOLBAR_BUTTONS]);

  const added = toggleToolbarButtonPin(DEFAULT_PINNED_TOOLBAR_BUTTONS, "burner", true);
  assert.ok(added.includes("burner"));
  assert.equal(added.length, 7);
  const removed = toggleToolbarButtonPin(added, "timetravel", false);
  assert.equal(removed.includes("timetravel"), false);
  assert.equal(removed.length, 6);
});

test("Custom Workspaces: creates unique slugs, preserves defaults, and deletes safely", () => {
  let list = parseCustomWorkspaces("[]");
  list = addCustomWorkspace(list, "Gaming", "#10b981");
  list = addCustomWorkspace(list, "Gaming", "#38bdf8");
  assert.equal(list.length, 2);
  assert.equal(list[0].id, "ws-gaming");
  assert.equal(list[1].id, "ws-gaming-2");

  const merged = getAllWorkspaces(list);
  assert.equal(merged.length, DEFAULT_WORKSPACES.length + 2);

  const vis = resolveWorkspaceTabVisibility(
    [
      { id: "a", pinned: false, workspaceId: "general" },
      { id: "b", pinned: false, workspaceId: "ws-gaming" },
      { id: "c", pinned: true, workspaceId: "work" },
    ],
    "ws-gaming",
    list
  );
  assert.deepEqual(
    vis.map((v) => v.visible),
    [false, true, true]
  );

  // Removing a default workspace must be a no-op; removing custom deletes only that item
  assert.equal(removeCustomWorkspace(list, "general").length, 2);
  assert.equal(removeCustomWorkspace(list, "ws-gaming").length, 1);
  assert.equal(removeCustomWorkspace(list, "ws-gaming")[0].id, "ws-gaming-2");
});

test("Per-Theme Scene Artwork: distinct animated scenes per preset while dark-flames-night stays unchanged", () => {
  assert.equal(SCENE_STYLES.length, 8);
  assert.equal(resolveSceneStyle(THEME_PRESETS["dark-flames-night"]), "nightfall-default");
  assert.equal(resolveSceneStyle(THEME_PRESETS["blood-moon-gothic"]), "blood-moon");
  assert.equal(resolveSceneStyle(THEME_PRESETS["cinder-ash"]), "cinder-forge");
  assert.equal(resolveSceneStyle(THEME_PRESETS["obsidian-frost"]), "aurora-frost");
  assert.equal(resolveSceneStyle(THEME_PRESETS["neon-ember-arcade"]), "synth-grid");
  assert.equal(resolveSceneStyle(THEME_PRESETS["sunset-phoenix"]), "phoenix-halo");
  assert.equal(resolveSceneStyle(THEME_PRESETS["celestial-quartz"]), "crystal-prism");
  assert.equal(resolveSceneStyle(THEME_PRESETS["midnight-cosmos"]), "starry-cosmos");

  // Explicit override + unsafe value fallback
  assert.equal(
    resolveSceneStyle({ id: "custom-theme", sceneStyle: "aurora-frost" }),
    "aurora-frost"
  );
  assert.equal(
    resolveSceneStyle({ id: "custom-theme", sceneStyle: "\"><script>alert(1)</script>" }),
    "nightfall-default"
  );

  // Default theme sparks stay strictly classic orange/amber/crimson; non-default matches preset colors
  const defaultSparks = getSparkProfile(THEME_PRESETS["dark-flames-night"]);
  assert.deepEqual(defaultSparks.colors, ["234, 88, 42", "229, 154, 75", "194, 59, 78"]);
  assert.equal(defaultSparks.direction, "up");

  const frostSparks = getSparkProfile(THEME_PRESETS["obsidian-frost"]);
  assert.equal(frostSparks.scene, "aurora-frost");
  assert.equal(frostSparks.direction, "drift");
  assert.notDeepEqual(frostSparks.colors, defaultSparks.colors);

  const crystalSparks = getSparkProfile(THEME_PRESETS["celestial-quartz"]);
  assert.equal(crystalSparks.scene, "crystal-prism");
  assert.equal(crystalSparks.direction, "drift");
  assert.equal(crystalSparks.twinkle, true);
  assert.ok(crystalSparks.colors.includes("16, 232, 165"));
  assert.ok(crystalSparks.colors.includes("168, 85, 247"));

  const cosmosSparks = getSparkProfile(THEME_PRESETS["midnight-cosmos"]);
  assert.equal(cosmosSparks.scene, "starry-cosmos");
  assert.equal(cosmosSparks.direction, "drift");
  assert.equal(cosmosSparks.twinkle, true);
  assert.ok(cosmosSparks.colors.includes("255, 255, 255"));

  assert.equal(CHROME_GLITTER_OPTIONS.length, 4);
  assert.equal(resolveChromeGlitter(THEME_PRESETS["celestial-quartz"]), "fairy-dust");
  assert.equal(resolveChromeGlitter(THEME_PRESETS["midnight-cosmos"]), "moving-stars");
  assert.equal(resolveChromeGlitter(THEME_PRESETS["dark-flames-night"]), "none");

  // Default Nightfall menu SVG keeps static crescent with zero <animate>
  const defaultSvg = buildSceneSvgString(THEME_PRESETS["dark-flames-night"], {
    variant: "menu-full",
    animate: true,
    idPrefix: "df-",
  });
  assert.ok(defaultSvg.includes("backdrop-crescent"));
  assert.equal(defaultSvg.includes("<animate"), false);

  // Every non-default theme produces distinct geometry and SMIL animations for menu SVGs
  const signatures = new Map();
  for (const [presetId, sceneId] of Object.entries(PRESET_SCENE_MAP)) {
    if (sceneId === "nightfall-default") continue;
    const svg = buildSceneSvgString(THEME_PRESETS[presetId], {
      variant: "menu-full",
      animate: true,
      idPrefix: `${sceneId}-`,
    });
    assert.ok(svg.includes("<animate"), `${presetId} menu SVG should contain animation primitives`);
    assert.equal(svg.includes("<script"), false);
    signatures.set(sceneId, svg);

    const vars = themeToCssVars(THEME_PRESETS[presetId]);
    assert.ok(vars["--homura-menu-bg-full"].startsWith('url("data:image/svg+xml,'));
    assert.ok(vars["--homura-menu-bg-compact"].startsWith('url("data:image/svg+xml,'));
    const fullMenuSvg = decodeURIComponent(vars["--homura-menu-bg-full"]);
    const compactMenuSvg = decodeURIComponent(vars["--homura-menu-bg-compact"]);
    assert.equal(fullMenuSvg.includes("<animate"), false, `${presetId} CSS menu SVG must remain static for zero CPU lag`);
    assert.equal(compactMenuSvg.includes("<animate"), false, `${presetId} CSS compact menu SVG must remain static for zero CPU lag`);
    assert.equal(compactMenuSvg.includes("feGaussianBlur"), false, `${presetId} CSS compact menu SVG should avoid costly feGaussianBlur passes`);
  }
  assert.ok(signatures.get("blood-moon").includes("blood-moon-umbraSphere"));
  assert.ok(signatures.get("blood-moon").includes("feGaussianBlur"));
  assert.ok(signatures.get("cinder-forge").includes("cinder-forge-lavaBloom"));
  assert.ok(signatures.get("aurora-frost").includes("aurora-frost-auroraEdgeMask"));
  assert.ok(signatures.get("aurora-frost").includes("M-300,320"));
  assert.ok(signatures.get("synth-grid").includes("synth-grid-sunMask"));
  assert.ok(signatures.get("synth-grid").includes("#synth-grid-gridStroke"));
  assert.ok(signatures.get("phoenix-halo").includes("phoenix-halo-wingOuter"));
  assert.ok(signatures.get("phoenix-halo").includes("scene-corona-group"));
  assert.ok(signatures.get("crystal-prism").includes("crystal-prism-rainbowSweep"));
  assert.ok(signatures.get("crystal-prism").includes("crystal-prism-quartzLeft"));
  assert.ok(signatures.get("crystal-prism").includes("crystal-prism-quartzRight"));
  assert.ok(signatures.get("crystal-prism").includes("crystal-prism-starDust"));

  const prismChromeCss = fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "browser", "homura", "styles", "dark-flames.css"),
    "utf8"
  );
  assert.match(prismChromeCss, /homura-scene-style="crystal-prism"/);
  assert.match(prismChromeCss, /homuraCrystalDustA/);
  assert.match(prismChromeCss, /homuraCrystalDustB/);

  const beta092Notes = getBuiltinReleaseChangelog("0.9.2-beta.4");
  assert.equal(beta092Notes.version, "0.9.2-beta.4");
  assert.match(beta092Notes.title, /Celestial Quartz/i);

  // Default Dark Flames at Night ("style 1") uses Seamless Scene bar + Floating Pills tab shape
  const defaultClean = sanitizeTheme(THEME_PRESETS["dark-flames-night"]);
  assert.equal(defaultClean.geometry.barStyle, "seamless-aurora");
  assert.equal(defaultClean.geometry.tabStyle, "floating-pills");
  assert.equal(sanitizeTheme({ id: "dark-flames-night" }).geometry.barStyle, "seamless-aurora");
  assert.equal(sanitizeTheme({ id: "dark-flames-night" }).geometry.tabStyle, "floating-pills");

  // Extended Theme Forge schema: bar/tab/urlbar styles, wallpaper fit/scrim/GIF upload, safe fallbacks
  const customStyled = sanitizeTheme({
    id: "custom-theme",
    sceneStyle: "synth-grid",
    gradient: {
      newTabImage: "data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs=",
      chromeImageOpacity: 0.72,
      newTabImageFit: "tile",
      newTabScrimPct: 62,
    },
    geometry: {
      barStyle: "floating-strip",
      tabStyle: "floating-pills",
      urlbarStyle: "sleek-rect",
    },
  });
  assert.equal(customStyled.geometry.barStyle, "floating-strip");
  assert.equal(customStyled.geometry.tabStyle, "floating-pills");
  assert.equal(customStyled.geometry.urlbarStyle, "sleek-rect");
  assert.equal(customStyled.gradient.newTabImageFit, "tile");
  assert.equal(customStyled.gradient.newTabScrimPct, 62);
  assert.ok(customStyled.gradient.newTabImage.startsWith("data:image/gif;base64,"));

  const styledVars = themeToCssVars(customStyled);
  assert.equal(styledVars["--homura-newtab-repeat"], "repeat");
  assert.equal(styledVars["--homura-wallpaper-scrim"], "0.62");
  assert.equal(styledVars["--homura-chrome-image-opacity"], "0.72");

  // Manage History / Library (places.xhtml), integrated about:addons Theme Forge slot & roving neterror Firebird checks
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const tfSys = fs.readFileSync(path.join(rootDir, "browser", "homura", "modules", "ThemeForge.sys.mjs"), "utf8");
  const bootSys = fs.readFileSync(path.join(rootDir, "browser", "homura", "modules", "HomuraBootstrap.sys.mjs"), "utf8");
  const chromeCss = fs.readFileSync(path.join(rootDir, "browser", "homura", "styles", "dark-flames.css"), "utf8");
  const pagesChild = fs.readFileSync(path.join(rootDir, "browser", "homura", "actors", "HomuraPagesChild.sys.mjs"), "utf8");
  const netErrChild = fs.readFileSync(path.join(rootDir, "browser", "homura", "actors", "NetErrorGameChild.sys.mjs"), "utf8");
  assert.ok(tfSys.includes("Services.wm.getEnumerator(null)"));
  assert.ok(bootSys.includes("browser\\/content\\/places\\/"));
  assert.ok(bootSys.includes("allFrames: true"));
  assert.ok(chromeCss.includes('@-moz-document url-prefix("chrome://browser/content/places/")'));
  assert.ok(chromeCss.includes("--organizer-focus-selected-background"));
  assert.equal(chromeCss.includes("homura-addons-themeforge-btn"), false);
  assert.equal(chromeCss.includes("#category-theme"), false);
  assert.ok(chromeCss.includes("#homura-themeforge-slot"));
  assert.ok(chromeCss.includes("#homura-addons-themeforge-frame"));
  assert.ok(pagesChild.includes('getElementById("category-theme")'));
  assert.ok(pagesChild.includes("homura-themeforge-slot"));
  assert.equal(pagesChild.includes("homura-addons-themeforge-btn"), false);
  assert.ok(netErrChild.includes("createRovingPhoenixEasterEgg"));
  assert.equal(netErrChild.includes("homura-bird-anchor"), false);
  assert.ok(chromeCss.includes('url-prefix("about:neterror")'));
  assert.ok(chromeCss.includes("#homura-neterror-backdrop"));
  assert.ok(chromeCss.includes("#neterrorTryAgainButton"));
  assert.ok(chromeCss.includes("--homura-primary-btn-bg"));
  assert.ok(chromeCss.includes("--homura-primary-btn-fg"));
  assert.ok(chromeCss.includes("padding: 32px 36px !important"));
  assert.equal(chromeCss.includes("button.primary:hover {\n    background-color: var(--homura-flame-secondary)"), false);

  const hexLum = (hex) => {
    const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const lin = ch.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  const crRatio = (a, b) => {
    const la = hexLum(a);
    const lb = hexLum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };
  for (const preset of Object.values(THEME_PRESETS)) {
    const vars = themeToCssVars(preset);
    assert.ok(vars["--homura-primary-btn-bg"]);
    assert.ok(vars["--homura-primary-btn-hover"]);
    assert.ok(vars["--homura-primary-btn-fg"]);
    assert.ok(
      crRatio(vars["--homura-primary-btn-bg"], vars["--homura-primary-btn-fg"]) >= 4.5,
      `${preset.id} primary button must meet WCAG AA 4.5:1 contrast`
    );
    assert.ok(
      crRatio(vars["--homura-primary-btn-hover"], vars["--homura-primary-btn-fg"]) >= 4.5,
      `${preset.id} primary button hover must meet WCAG AA 4.5:1 contrast`
    );
  }
  assert.equal(themeToCssVars(THEME_PRESETS["obsidian-frost"])["--homura-primary-btn-fg"], "#070B18");
  assert.ok(chromeCss.includes('url-prefix("about:logins")'));
  assert.ok(chromeCss.includes('url-prefix("chrome://global/content/print.html")'));
  assert.ok(chromeCss.includes('url-prefix("chrome://devtools/")'));
  assert.ok(chromeCss.includes('url-prefix("about:devtools-toolbox")'));
  assert.ok(chromeCss.includes("panelmultiview panelview"));
  assert.ok(chromeCss.includes("#customization-container"));
  assert.ok(chromeCss.includes("#homura-page-backdrop"));
  assert.ok(pagesChild.includes("TOOL_BACKDROP_RE"));
  assert.ok(pagesChild.includes("TOKEN_ONLY_RE"));
  assert.ok(pagesChild.includes("homura-logins-emblem"));
  assert.ok(bootSys.includes("AUX_CHROME_DOC_RE"));

  assert.ok(chromeCss.includes("#homura-addons-brand"));
  assert.ok(chromeCss.includes("menupopup:not(#ContentSelectDropdown > menupopup)::part(content)"));
  assert.ok(bootSys.includes("chrome-document-interactive"));
  assert.ok(pagesChild.includes("homura-addons-brand"));
  assert.ok(pagesChild.includes("Homura Themes & Extensions"));
  assert.ok(pagesChild.includes('button[name="theme"]'));
  assert.ok(buildSceneSvgString(THEME_PRESETS["dark-flames-night"], { variant: "menu-compact" }).includes("backdrop-crescent"));
  assert.ok(buildSceneSvgString(THEME_PRESETS["blood-moon-gothic"], { variant: "menu-compact", animate: true, idPrefix: "mc-" }).includes("mc-bloodMoonGrad"));

  // Injection-safe SVG escaping when dirty color strings are passed directly
  const dirtySvg = buildSceneSvgString(
    {
      id: "obsidian-frost",
      colors: { flamePrimary: '#112233" onload="alert(1)' },
    },
    { variant: "menu-full", animate: true }
  );
  assert.equal(dirtySvg.includes("onload="), false);
  assert.equal(dirtySvg.includes("<script"), false);
});

test("Add-ons Theme Filter & Social/YT Video Grabber: hides Firefox themes and enforces strict YouTube + Socials allowlist", () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const pagesChild = fs.readFileSync(path.join(rootDir, "browser", "homura", "actors", "HomuraPagesChild.sys.mjs"), "utf8");
  const chromeCss = fs.readFileSync(path.join(rootDir, "browser", "homura", "styles", "dark-flames.css"), "utf8");
  assert.ok(pagesChild.includes("filterRecommendedThemes"));
  assert.ok(pagesChild.includes("data-homura-hidden-theme"));
  assert.ok(chromeCss.includes('recommended-addon-card[data-homura-hidden-theme="true"]'));

  // Allowlisted YouTube & social posts pass and strip tracking params
  for (const goodUrl of [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=abc123&t=42",
    "https://youtube.com/shorts/abc123xyz",
    "https://youtu.be/dQw4w9WgXcQ?utm_source=share",
    "https://www.instagram.com/reel/Cxample123/?igshid=trackme",
    "https://www.facebook.com/reel/123456789?fbclid=xyz",
    "https://fb.watch/abc123/",
    "https://www.tiktok.com/@creator/video/7300000000000",
    "https://x.com/user/status/1800000000000?s=20",
    "https://www.reddit.com/r/videos/comments/abc123/test/",
    "https://www.threads.net/@user/post/C123",
    "https://bsky.app/profile/handle.bsky.social/post/3kabc",
  ]) {
    const res = isAllowedSocialVideoUrl(goodUrl);
    assert.equal(res.allowed, true, `Expected allowed URL: ${goodUrl}`);
    assert.equal(res.cleanUrl.includes("igshid="), false);
    assert.equal(res.cleanUrl.includes("fbclid="), false);
    assert.equal(res.cleanUrl.includes("utm_source="), false);
  }
  // Preserves YouTube timestamp t=
  assert.ok(isAllowedSocialVideoUrl("https://www.youtube.com/watch?v=abc&t=42&si=track").cleanUrl.includes("t=42"));

  // Movie, TV, streaming, piracy, and arbitrary non-social domains are blocked strictly
  for (const blockedUrl of [
    "https://www.netflix.com/watch/80057281",
    "https://www.disneyplus.com/video/123",
    "https://www.hulu.com/watch/abc",
    "https://play.max.com/video/watch/abc",
    "https://www.primevideo.com/detail/xyz",
    "https://tv.apple.com/us/episode/123",
    "https://www.crunchyroll.com/watch/G63K",
    "https://tubitv.com/movies/123",
    "https://fmovies.to/watch/123",
    "https://example.com/movie.mp4",
    "blob:https://www.youtube.com/1234-5678",
    "javascript:alert(1)",
  ]) {
    const res = isAllowedSocialVideoUrl(blockedUrl);
    assert.equal(res.allowed, false, `Expected blocked URL: ${blockedUrl}`);
  }

  // Feed/root URLs without specific video links are denied unless linkUrl points to video post
  assert.equal(isAllowedSocialVideoUrl("https://www.youtube.com/").allowed, false);
  assert.equal(
    resolveSocialVideoTarget({
      pageUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      mediaUrl: "blob:https://www.youtube.com/uuid-here",
      onVideo: true,
    }).allowed,
    true
  );
  assert.equal(
    resolveSocialVideoTarget({
      pageUrl: "https://www.instagram.com/",
      linkUrl: "https://www.instagram.com/reel/Abc123/?igshid=zzz",
    }).platform,
    "instagram"
  );

  // Command arg builder validates output dir, passes --, and throws on movie sites
  const args = buildYtDlpCommandArgs({
    url: "https://youtu.be/dQw4w9WgXcQ",
    outputDir: "C:\\Users\\Test\\Downloads",
    ffmpegDir: "C:\\tools",
    hasFfmpeg: true,
    quality: "best",
  });
  assert.ok(args.includes("--merge-output-format"));
  assert.equal(args[args.length - 2], "--");
  assert.throws(() =>
    buildYtDlpCommandArgs({ url: "https://www.netflix.com/watch/1", outputDir: "C:\\Downloads" })
  );

  // yt-dlp line parser & display filename helper extract live download progress & final path
  const p1 = parseYtDlpOutputLine("[download]  42.3% of   15.20MiB at    2.45MiB/s ETA 00:03");
  assert.equal(p1?.kind, "progress");
  assert.equal(p1?.percent, 42.3);
  assert.equal(p1?.totalStr, "15.20MiB");
  assert.equal(p1?.speedStr, "2.45MiB/s");
  assert.equal(p1?.etaStr, "00:03");

  const d1 = parseYtDlpOutputLine("[download] Destination: C:\\Users\\Test\\Downloads\\Demo [abc].f137.mp4");
  assert.equal(d1?.kind, "destination");
  assert.equal(d1?.isFinal, false);
  assert.equal(deriveDisplayFilenameFromPath(d1?.path, "mp4"), "Demo [abc].mp4");

  const m1 = parseYtDlpOutputLine('[Merger] Merging formats into "C:\\Users\\Test\\Downloads\\Demo [abc].mp4"');
  assert.equal(m1?.kind, "destination");
  assert.equal(m1?.isFinal, true);
  assert.equal(m1?.path, "C:\\Users\\Test\\Downloads\\Demo [abc].mp4");

  const e1 = parseYtDlpOutputLine("[ExtractAudio] Destination: C:\\Users\\Test\\Downloads\\Track [id].mp3");
  assert.equal(e1?.kind, "destination");
  assert.equal(e1?.isFinal, true);

  const a1 = parseYtDlpOutputLine("[download] C:\\Users\\Test\\Downloads\\Saved.mp4 has already been downloaded");
  assert.equal(a1?.kind, "already");
  assert.equal(a1?.percent, 100);
});

test("Curated Recommended Add-ons: non-empty zero-bloat catalog, categories, and AMO URL builders", () => {
  assert.equal(CURATED_RECOMMENDED_ADDONS.length, 10);
  assert.ok(CURATED_ADDON_CATEGORIES.some((c) => c.id === "privacy"));
  assert.ok(CURATED_ADDON_CATEGORIES.some((c) => c.id === "streaming"));
  assert.ok(CURATED_ADDON_CATEGORIES.some((c) => c.id === "security"));

  const ids = new Set(CURATED_RECOMMENDED_ADDONS.map((a) => a.id));
  assert.equal(ids.size, 10);
  assert.ok(ids.has("sponsorBlocker@ajay.app"));
  assert.ok(ids.has("{446900e4-71c2-419f-a6a7-df9c091e268b}"));
  assert.ok(ids.has("{74145f27-f039-47ce-a470-a662b129930a}"));
  assert.ok(!ids.has("uBlock0@raymondhill.net"));

  const sponsor = getCuratedAddonById("sponsorBlocker@ajay.app");
  assert.equal(sponsor?.slug, "sponsorblock");
  assert.equal(buildAmoListingUrl(sponsor.slug), "https://addons.mozilla.org/firefox/addon/sponsorblock/");
  assert.equal(buildAmoApiUrl(sponsor.slug), "https://addons.mozilla.org/api/v5/addons/addon/sponsorblock/");

  const privacyOnly = filterCuratedAddons("privacy");
  assert.ok(privacyOnly.length >= 4);
  assert.ok(privacyOnly.every((item) => item.category === "privacy"));
  assert.equal(filterCuratedAddons("all", "bitwarden").length, 1);
  assert.equal(getCuratedAddonById("unknown@evil"), null);

  // Theme & appearance extension conflict guard
  assert.ok(ALLOWED_INTERNAL_THEMES.has("firefox-compact-dark@mozilla.org"));
  assert.equal(
    detectThemeCompatibilityConflict({ id: "firefox-compact-dark@mozilla.org", type: "theme", name: "Dark" }),
    null
  );
  assert.equal(
    detectThemeCompatibilityConflict({ id: sponsor.id, type: "extension", name: sponsor.name, permissions: ["storage"] }),
    null
  );

  const extTheme = detectThemeCompatibilityConflict({
    id: "twilight-city@amo",
    type: "theme",
    name: "Twilight Cityscape",
  });
  assert.equal(extTheme?.conflict, true);
  assert.equal(extTheme?.recommendedAction, "themeforge");

  const permTheme = detectThemeCompatibilityConflict({
    id: "custom-recolor@example",
    type: "extension",
    name: "Random Tab Styler",
    permissions: ["tabs", "theme"],
  });
  assert.equal(permTheme?.conflict, true);
  assert.equal(permTheme?.recommendedAction, "themeforge");

  const atbc = detectThemeCompatibilityConflict({
    id: "ATBC@EasonWong",
    type: "extension",
    name: "Adaptive Tab Bar Color",
  });
  assert.equal(atbc?.conflict, true);
  assert.equal(atbc?.recommendedAction, "themeforge");

  const dr = detectThemeCompatibilityConflict({
    id: "addon@darkreader.org",
    type: "extension",
    name: "Dark Reader",
  });
  assert.equal(dr?.conflict, true);
  assert.equal(dr?.recommendedAction, "obsidian");
});

test("Theme Forge embedded iframe inside about:addons receives HomuraHost early via DOMDocElementInserted", () => {
  const repoRoot = path.resolve(__dirname, "../..");
  const bootstrapSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/modules/HomuraBootstrap.sys.mjs"), "utf8");
  const childSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/actors/HomuraPagesChild.sys.mjs"), "utf8");
  const themeForgeModSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/modules/ThemeForge.sys.mjs"), "utf8");

  assert.match(
    bootstrapSrc,
    /HomuraPages[\s\S]*events:\s*\{\s*DOMWindowCreated:\s*\{\},\s*DOMDocElementInserted:\s*\{\},\s*DOMContentLoaded:\s*\{\}/,
    "HomuraPages actor must subscribe to DOMDocElementInserted for same-principal chrome iframes"
  );
  assert.match(
    childSrc,
    /event\.type\s*===\s*"DOMWindowCreated"\s*\|\|\s*event\.type\s*===\s*"DOMDocElementInserted"[\s\S]*else\s+if\s*\(event\.type\s*===\s*"DOMContentLoaded"\)\s*\{\s*if\s*\(!hasThemedSurface\)\s*\{\s*this\._exposeHostApi\(\)/,
    "HomuraPagesChild must expose HomuraHost on DOMDocElementInserted and DOMContentLoaded for chrome subframes"
  );
  assert.match(
    childSrc,
    /Object\.getOwnPropertyDescriptor\(targetWin,\s*"HomuraHost"\)/,
    "_exposeHostApi must remain idempotent across multiple lifecycle events"
  );
  assert.match(
    themeForgeModSrc,
    /homura\.theme\.activePreset/,
    "ThemeForge.saveAndApplyTheme should keep homura.theme.activePreset synced alongside customJson"
  );
});

test("Deep Audit regressions: about:downloads backdrop, Task Manager CPU flame bar, about:timetravel chrome URIs, initial thermal tick, and pref defaults", () => {
  const repoRoot = path.resolve(__dirname, "../..");
  const cssSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/styles/dark-flames.css"), "utf8");
  const pagesChildSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/actors/HomuraPagesChild.sys.mjs"), "utf8");
  const ttXhtml = fs.readFileSync(path.join(repoRoot, "browser/homura/pages/timetravel/time-travel.xhtml"), "utf8");
  const thermalSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/modules/TabThermalEngine.sys.mjs"), "utf8");
  const prefsSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/config/homura_prefs.js"), "utf8");

  assert.match(cssSrc, /window#contentAreaDownloadsView #downloadsListBox:empty/);
  assert.match(cssSrc, /window#contentAreaDownloadsView #downloadsListEmptyDescription/);
  assert.match(pagesChildSrc, /there\.is\.only\.xul[\s\S]*?createElementNS\("http:\/\/www\.w3\.org\/1999\/xhtml",\s*"div"\)/);
  assert.match(ttXhtml, /chrome:\/\/homura\/content\/pages\/timetravel\/time-travel\.js/);
  assert.doesNotMatch(ttXhtml, /src=["']\.\/|href=["']\.\//);
  assert.match(cssSrc, /\.cpu\s*\{[^}]*--blue-40:/);
  assert.match(thermalSrc, /setInterval\(\(\)\s*=>\s*this\.tick\(\),\s*15000\);\s*this\.tick\(\);/);
  assert.match(prefsSrc, /pref\("homura\.thermal\.ramCeilingMb",\s*2048\)/);
  assert.match(prefsSrc, /pref\("extensions\.autoDisableScopes",\s*0\)/);
});

test("GitHub Push Updater: semver, security detection, dual-tier package selection, and archive traversal protection", () => {
  assert.equal(DEFAULT_UPDATER_MODE, "security_auto");
  assert.equal(isNewerVersion("0.9.0", "0.9.0-beta.1"), true);
  assert.equal(isNewerVersion("0.9.0-beta.2", "0.9.0-beta.1"), true);
  assert.equal(isNewerVersion("0.9.0-beta.1", "0.9.0-beta.1"), false);
  assert.equal(isNewerVersion("0.9.0-beta.1", "0.9.0"), false);

  assert.equal(isTrustedUpdateUrl("https://github.com/homuraware/Homura/releases/download/v0.9.1/Homura-Hotfix-win64.zip"), true);
  assert.equal(isTrustedUpdateUrl("https://objects.githubusercontent.com/some/asset.zip"), true);
  assert.equal(isTrustedUpdateUrl("https://evil.example/Homura.zip"), false);
  assert.equal(isTrustedUpdateUrl("http://github.com/homuraware/Homura/releases/latest"), false);
  assert.equal(isTrustedUpdateUrl("http://127.0.0.1:8080/a.zip", { allowOrigin: "http://127.0.0.1:8080" }), true);

  assert.equal(parseSha256Text("ABCDEF0123456789".repeat(4) + "  Homura-Hotfix-win64.zip"), "abcdef0123456789".repeat(4));
  assert.equal(detectSecurityRelease({ releaseNotes: "Fixes CVE-2026-9001 in JIT" }, "0.9.0-beta.1"), true);
  assert.equal(detectSecurityRelease({ releaseTitle: "Dark Flames UI polish", releaseNotes: "New cards" }, "0.9.0-beta.1"), false);

  const shaA = "a".repeat(64);
  const shaB = "b".repeat(64);
  const manifestCompatible = {
    schema: 1,
    version: "0.9.1",
    mandatorySecurity: true,
    securityAdvisory: "Urgent engine CVE fix",
    packages: {
      hotfix: {
        name: "Homura-Hotfix-win64.zip",
        url: "https://github.com/homuraware/Homura/releases/download/v0.9.1/Homura-Hotfix-win64.zip",
        sha256: shaA,
        size: 24000000,
        requiresBaseVersion: HOMURA_GECKO_BASE,
      },
      full: {
        name: "Homura-Portable-win64.zip",
        url: "https://github.com/homuraware/Homura/releases/download/v0.9.1/Homura-Portable-win64.zip",
        sha256: shaB,
        size: 104000000,
      },
    },
  };

  const relHotfix = normalizeReleaseInfo({ manifestAssetJson: manifestCompatible, currentVersion: "0.9.0-beta.1" });
  assert.equal(relHotfix.updateAvailable, true);
  assert.equal(relHotfix.mandatorySecurity, true);
  assert.equal(relHotfix.selectedPackage?.kind, "hotfix");

  const relGeckoUpgrade = normalizeReleaseInfo({
    manifestAssetJson: {
      ...manifestCompatible,
      packages: {
        ...manifestCompatible.packages,
        hotfix: { ...manifestCompatible.packages.hotfix, requiresBaseVersion: "140.18.0" },
      },
    },
    currentVersion: "0.9.0-beta.1",
    currentGeckoBase: HOMURA_GECKO_BASE,
  });
  assert.equal(relGeckoUpgrade.selectedPackage?.kind, "full");
  assert.equal(selectUpdatePackage(relHotfix.packages, "0.9.0-beta.1", HOMURA_GECKO_BASE)?.kind, "hotfix");

  // Validate fallback parsing directly from raw GitHub Release API assets
  const rawGh = normalizeReleaseInfo({
    releaseJson: {
      tag_name: "v0.9.2",
      name: "[SECURITY] Homura 0.9.2",
      body: "Addresses critical CVE-2026-4411.",
      html_url: "https://github.com/homuraware/Homura/releases/tag/v0.9.2",
      assets: [
        {
          name: "Homura-Hotfix-win64.zip",
          browser_download_url: "https://github.com/homuraware/Homura/releases/download/v0.9.2/Homura-Hotfix-win64.zip",
          size: 24100000,
        },
        {
          name: "Homura-Hotfix-win64.zip.sha256",
          browser_download_url: "https://github.com/homuraware/Homura/releases/download/v0.9.2/Homura-Hotfix-win64.zip.sha256",
        },
        {
          name: "Homura-Portable-win64.zip",
          browser_download_url: "https://github.com/homuraware/Homura/releases/download/v0.9.2/Homura-Portable-win64.zip",
          size: 104100000,
        },
        {
          name: "Homura-Portable-win64.zip.sha256",
          browser_download_url: "https://github.com/homuraware/Homura/releases/download/v0.9.2/Homura-Portable-win64.zip.sha256",
        },
      ],
    },
    currentVersion: "0.9.0-beta.1",
  });
  assert.equal(rawGh.mandatorySecurity, true);
  assert.equal(rawGh.selectedPackage?.kind, "hotfix");
  assert.ok(rawGh.selectedPackage?.sha256Url?.endsWith(".sha256"));

  // Validate archive safety rules: never overwrite data/profile, reject path traversal
  assert.throws(() => validateUpdateArchiveEntries(["../evil.dll", "homura/homura.exe"], "full"), /Unsafe archive entry/);
  assert.throws(() => validateUpdateArchiveEntries(["homura/browser/omni.ja"], "full"), /missing homura\/homura\.exe/);
  assert.throws(() => validateUpdateArchiveEntries(["LICENSE"], "hotfix"), /missing homura\/browser\/omni\.ja/);
  const filtered = validateUpdateArchiveEntries(
    ["data/profile/prefs.js", "homura/browser/omni.ja", "LICENSE"],
    "hotfix"
  );
  assert.deepEqual(filtered, ["homura/browser/omni.ja", "LICENSE"]);
});

test("0.9.1-beta.2 Telemetry Core & Page Info Cache Parsing", () => {
  assert.equal(formatTransferRate(0), "0 B/s");
  assert.equal(formatTransferRate(842), "842 B/s");
  assert.equal(formatTransferRate(4096), "4.0 KB/s");
  assert.equal(formatTransferRate(3 * 1024 * 1024), "3.00 MB/s");

  const smoothed = computeSmoothedRate(1000, 11000, 500, 10000);
  assert.ok(smoothed > 10000 && smoothed < 25000);

  const now = 10000;
  assert.equal(classifyConnectionPhase({ busy: false, progress: false, lastActivityAt: 0, now }), "idle");
  assert.equal(classifyConnectionPhase({ busy: true, progress: false, lastActivityAt: now - 500, now }), "negotiating");
  assert.equal(classifyConnectionPhase({ busy: true, progress: true, lastActivityAt: now - 200, now }), "transferring");
  assert.equal(
    classifyConnectionPhase({
      busy: true,
      progress: true,
      lastActivityAt: now - DEFAULT_STALL_THRESHOLD_MS - 100,
      now,
    }),
    "stalled"
  );

  assert.equal(classifySecurityBadge(0x4, "https://example.com").label, "HTTPS TLS");
  assert.equal(classifySecurityBadge(0x2, "https://mixed.example").tone, "warn");
  assert.equal(classifySecurityBadge(0, "about:settings").label, "Internal");
  assert.equal(classifySecurityBadge(0x4, "data:text/html,hi").label, "Internal");
  assert.equal(formatTelemetryStatusUrl("\u202ehttps://example.com/path "), "https://example.com/path");

  const parsedHeaders = parseCacheHeadersText(
    "HTTP/2 200\r\ncache-control: public, max-age=3600\r\netag: \"abc123\"\r\nexpires: Wed, 21 Oct 2026 07:28:00 GMT\r\n"
  );
  assert.ok(parsedHeaders.includes("Cache-Control: public, max-age=3600"));
  assert.ok(parsedHeaders.includes('ETag: "abc123"'));
  assert.ok(parsedHeaders.includes("Expires:"));
});

test("0.9.1-beta.2 Multi-Profile Registry & about:legal Internal Routes", () => {
  const reg0 = createInitialRegistry({ primaryPath: "F:\\Homura-Portable\\data\\profile", now: 1000 });
  assert.equal(reg0.profiles.length, 1);
  assert.equal(reg0.profiles[0].isPrimary, true);
  assert.equal(reg0.profiles[0].name, "Primary");

  // Preserves existing Primary profile case-insensitively on Windows paths
  const normalized = normalizeRegistry(reg0, "f:\\homura-portable\\data\\profile\\", 2000);
  assert.equal(normalized.profiles.length, 1);
  assert.equal(normalized.activeId, "primary");

  assert.equal(slugifyProfileId("Guest", []), "guest-2");
  assert.equal(slugifyProfileId("Work Profile", ["work-profile"]), "work-profile-2");

  const added = addProfileToRegistry(normalized, {
    name: "Work",
    avatar: "shield",
    baseProfilesDir: "F:\\Homura-Portable\\data\\profiles",
    now: 3000,
  });
  assert.equal(added.registry.profiles.length, 2);
  assert.equal(added.created.id, "work");
  assert.equal(added.created.path, "F:\\Homura-Portable\\data\\profiles\\work");

  const renamed = updateProfileInRegistry(added.registry, "work", { name: "Studio", avatar: "bolt" });
  assert.equal(renamed.profiles[1].name, "Studio");
  assert.equal(renamed.profiles[1].avatar, "bolt");

  // Primary cannot be removed; secondary cannot be removed if active
  assert.equal(removeProfileFromRegistry(renamed, "primary").ok, false);
  assert.equal(removeProfileFromRegistry(renamed, "work", added.created.path).ok, false);
  const removed = removeProfileFromRegistry(renamed, "work", reg0.profiles[0].path);
  assert.equal(removed.ok, true);
  assert.equal(removed.registry.profiles.length, 1);

  assert.equal(shouldShowStartupPicker({ ...renamed, showPickerOnStartup: true }, "primary", { isGuest: true, now: 5000 }), false);
  assert.equal(shouldShowStartupPicker({ ...renamed, showPickerOnStartup: true, skipStartupPickerUntil: 9000, skipProfileId: "primary" }, "primary", { now: 5000 }), false);
  assert.equal(shouldShowStartupPicker({ ...renamed, showPickerOnStartup: true, skipStartupPickerUntil: 1000 }, "primary", { now: 5000 }), true);

  const rootDir = path.resolve(__dirname, "../..");
  const legalJs = fs.readFileSync(path.join(rootDir, "browser/homura/pages/legal/homura-legal.js"), "utf-8");
  const legalXhtml = fs.readFileSync(path.join(rootDir, "browser/homura/pages/legal/homura-legal.xhtml"), "utf-8");
  assert.ok(legalXhtml.includes('data-hl-route="about:settings#privacy"'));
  assert.ok(legalXhtml.includes('data-hl-route="about:policies"'));
  assert.ok(legalJs.includes("HomuraBridge.openInternalTab(route)"));
});

function makeDerTlv(tag, payload) {
  const bytes = Uint8Array.from(payload);
  let lenBytes;
  if (bytes.length < 128) {
    lenBytes = [bytes.length];
  } else {
    lenBytes = [0x82, (bytes.length >> 8) & 0xff, bytes.length & 0xff];
  }
  return Uint8Array.from([tag, ...lenBytes, ...bytes]);
}

function makeDerSeq(...items) {
  const joined = items.flatMap((x) => Array.from(x));
  return makeDerTlv(0x30, joined);
}

test("0.9.1-beta.3 Post-Update What's New Trigger & Release Notes Parser", () => {
  const parsed = parseReleaseNotesItems(
    "### Homura 0.9.1-beta.3\n- **Browser Importer**: Brings bookmarks, passwords & search history cleanly.\n- **What's New Modal**: Styled with active Theme Forge tokens.\n",
    "0.9.1-beta.3"
  );
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].title, "Browser Importer");
  assert.match(parsed[0].body, /search history/i);
  assert.equal(parsed[1].tag, "FEATURE");

  const fallbackItems = parseReleaseNotesItems("", "0.9.1-beta.3");
  assert.ok(fallbackItems.length >= 2);
  assert.ok(getBuiltinReleaseChangelog("0.9.1-beta.3").highlights.length >= 2);

  // Fresh install runs Welcome Tour instead of What's New
  assert.equal(
    shouldShowPostUpdateNotice({ currentVersion: "0.9.1-beta.3", lastSeenVersion: "", welcomeCompleted: false }).show,
    false
  );
  // Same version does not re-trigger
  assert.equal(
    shouldShowPostUpdateNotice({ currentVersion: "0.9.1-beta.3", lastSeenVersion: "0.9.1-beta.3", welcomeCompleted: true }).show,
    false
  );
  // Guest window never shows What's New
  assert.equal(
    shouldShowPostUpdateNotice({ currentVersion: "0.9.1-beta.3", lastSeenVersion: "0.9.0-beta.1", welcomeCompleted: true, isGuest: true }).show,
    false
  );
  // Existing profile upgrade triggers cleanly
  const upgradeNotice = shouldShowPostUpdateNotice({
    currentVersion: "0.9.1-beta.3",
    lastSeenVersion: "0.9.1-beta.2",
    welcomeCompleted: true,
  });
  assert.equal(upgradeNotice.show, true);
  assert.equal(upgradeNotice.source, "version-upgrade");
  assert.equal(upgradeNotice.previousVersion, "0.9.1-beta.2");

  // Wireless update receipt triggers with full GitHub release metadata
  const receiptNotice = shouldShowPostUpdateNotice({
    currentVersion: "0.9.1-beta.3",
    lastSeenVersion: "0.9.1-beta.3",
    welcomeCompleted: true,
    receipt: {
      version: "0.9.1-beta.3",
      previousVersion: "0.9.1-beta.2",
      mode: "hotfix",
      security: false,
      title: "Homura v0.9.1-beta.3",
      releaseNotes: "- **New Feature**: Detailed notes",
    },
  });
  assert.equal(receiptNotice.show, true);
  assert.equal(receiptNotice.source, "receipt");
  assert.equal(receiptNotice.mode, "hotfix");
});

test("0.9.1-beta.3 Cross-Browser Importer Helpers & NSS key4 PBES2 / 3DES Decryption", async () => {
  // Timestamps & INI / Local State discovery parsers
  const cDate = chromeTimeToDate("13380000000000000");
  assert.ok(cDate instanceof Date && cDate.getUTCFullYear() >= 2024);
  const pDate = prTimeToDate(1735000000000000);
  assert.ok(pDate instanceof Date && pDate.getUTCFullYear() >= 2024);

  const ini = "[Profile0]\nName=default-release\nIsRelative=1\nPath=Profiles/abc.default-release\nDefault=1\n";
  const parsedIni = parseProfilesIniText(ini, "C:\\Users\\Test\\AppData\\Roaming\\Mozilla\\Firefox");
  assert.equal(parsedIni.length, 1);
  assert.equal(parsedIni[0].path, "C:\\Users\\Test\\AppData\\Roaming\\Mozilla\\Firefox\\Profiles\\abc.default-release");
  assert.equal(parsedIni[0].isDefault, true);

  const localState = JSON.stringify({
    profile: {
      info_cache: {
        Default: { name: "Personal", user_name: "a@example.com" },
        "Profile 1": { name: "Work" },
      },
    },
  });
  const lsProfiles = parseChromeLocalStateProfiles(localState);
  assert.equal(lsProfiles.length, 2);
  assert.equal(lsProfiles[1].name, "Work");

  // Synthesize a valid NSS key4.db PBES2 blob + logins.json 3DES-CBC field and verify clean decryption
  const globalSalt = crypto.randomBytes(20);
  const entrySalt = crypto.randomBytes(32);
  const iterations = 2;
  const masterKey24 = crypto.randomBytes(24);
  const sha1Key = crypto.createHash("sha1").update(globalSalt).digest();
  const aesKey = crypto.pbkdf2Sync(sha1Key, entrySalt, iterations, 32, "sha256");

  function wrapNssPbes2(plaintextBuf) {
    const iv14 = crypto.randomBytes(14);
    const iv16 = Buffer.concat([Buffer.from([0x04, 0x0e]), iv14]);
    const cipher = crypto.createCipheriv("aes-256-cbc", aesKey, iv16);
    const enc = Buffer.concat([cipher.update(plaintextBuf), cipher.final()]);

    // OID constants in DER
    const oidPbes2 = makeDerTlv(0x06, [0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x05,0x0d]);
    const oidPbkdf2 = makeDerTlv(0x06, [0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x05,0x0c]);
    const oidHmacSha256 = makeDerTlv(0x06, [0x2a,0x86,0x48,0x86,0xf7,0x0d,0x02,0x09]);
    const oidAes256Cbc = makeDerTlv(0x06, [0x60,0x86,0x48,0x01,0x65,0x03,0x04,0x01,0x2a]);

    const kdf = makeDerSeq(
      oidPbkdf2,
      makeDerSeq(
        makeDerTlv(0x04, entrySalt),
        makeDerTlv(0x02, [iterations]),
        makeDerTlv(0x02, [32]),
        makeDerSeq(oidHmacSha256)
      )
    );
    const encScheme = makeDerSeq(oidAes256Cbc, makeDerTlv(0x04, iv14));
    const algId = makeDerSeq(oidPbes2, makeDerSeq(kdf, encScheme));
    return makeDerSeq(algId, makeDerTlv(0x04, enc));
  }

  const pwCheckBlob = wrapNssPbes2(Buffer.from("password-check", "utf8"));
  const a11Blob = wrapNssPbes2(masterKey24);

  const wrongUnlock = await unlockNssMasterKey({
    globalSaltBytes: globalSalt,
    passwordCheckBlob: pwCheckBlob,
    a11Blob,
    masterPassword: "wrong-primary-password",
  });
  assert.equal(wrongUnlock.ok, false);
  assert.equal(wrongUnlock.lockedByPrimaryPassword, true);

  const unlocked = await unlockNssMasterKey({
    globalSaltBytes: globalSalt,
    passwordCheckBlob: pwCheckBlob,
    a11Blob,
    masterPassword: "",
  });
  assert.equal(unlocked.ok, true);
  assert.equal(Buffer.from(unlocked.key24).equals(masterKey24), true);

  const iv8 = crypto.randomBytes(8);
  const desCipher = crypto.createCipheriv("des-ede3-cbc", masterKey24, iv8);
  const encPass = Buffer.concat([desCipher.update(Buffer.from("S3cur3P@ss!Homura", "utf8")), desCipher.final()]);
  const oid3Des = makeDerTlv(0x06, [0x2a,0x86,0x48,0x86,0xf7,0x0d,0x03,0x07]);
  const loginAsn1 = makeDerSeq(
    makeDerTlv(0x04, [0xf8, 0x00]),
    makeDerSeq(oid3Des, makeDerTlv(0x04, iv8)),
    makeDerTlv(0x04, encPass)
  );
  const decrypted = await decryptNssLoginField(Buffer.from(loginAsn1).toString("base64"), unlocked.key24);
  assert.equal(decrypted, "S3cur3P@ss!Homura");

  // Also test modern Gecko AES-256-CBC (32-byte key in nssPrivate.a11)
  const aesMaster32 = crypto.randomBytes(32);
  const a11AesBlob = wrapNssPbes2(aesMaster32);
  const unlockedBoth = await unlockNssMasterKeys({
    globalSaltBytes: globalSalt,
    passwordCheckBlob: pwCheckBlob,
    a11Blobs: [a11Blob, a11AesBlob],
    masterPassword: "",
  });
  assert.equal(unlockedBoth.ok, true);
  assert.equal(unlockedBoth.desKeys.length, 1);
  assert.equal(unlockedBoth.aesKeys.length, 1);

  const iv16 = crypto.randomBytes(16);
  const aesLoginCipher = crypto.createCipheriv("aes-256-cbc", aesMaster32, iv16);
  const encAesPass = Buffer.concat([aesLoginCipher.update(Buffer.from("Aes256L0gin!", "utf8")), aesLoginCipher.final()]);
  const oidAes256Sdr = makeDerTlv(0x06, [0x60,0x86,0x48,0x01,0x65,0x03,0x04,0x01,0x2a]);
  const aesLoginAsn1 = makeDerSeq(
    makeDerTlv(0x04, [0xf8, 0x01]),
    makeDerSeq(oidAes256Sdr, makeDerTlv(0x04, iv16)),
    makeDerTlv(0x04, encAesPass)
  );
  const decAes = await decryptNssLoginField(Buffer.from(aesLoginAsn1).toString("base64"), unlockedBoth);
  assert.equal(decAes, "Aes256L0gin!");
});

test("Launch Welcome Tour resets dismissal flags, bypasses preloaded newtab, and has 0.9.1-beta.4 notes", () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const settingsJs = fs.readFileSync(
    path.join(repoRoot, "browser", "homura", "pages", "settings", "homura-settings.js"),
    "utf8"
  );
  assert.match(settingsJs, /replay-welcome-btn/);
  assert.match(settingsJs, /welcomeCompleted:\s*false[\s\S]{0,60}tourDismissedThisLaunch:\s*false/);
  assert.match(settingsJs, /openInternalTab\(["']about:newtab#tour["']\)/);

  const welcomeJs = fs.readFileSync(
    path.join(repoRoot, "browser", "homura", "pages", "welcome", "homura-welcome.js"),
    "utf8"
  );
  assert.match(welcomeJs, /openRoute\(["']about:newtab#tour["']\)/);

  const newtabJs = fs.readFileSync(
    path.join(repoRoot, "browser", "homura", "pages", "newtab", "nightfall-hearth.js"),
    "utf8"
  );
  assert.match(newtabJs, /function isTourHash/);
  assert.match(newtabJs, /addEventListener\(["']hashchange["']/);
  assert.match(newtabJs, /startedHiddenForPreload/);
  assert.match(newtabJs, /searchTotal/);

  const beta4Notes = getBuiltinReleaseChangelog("0.9.1-beta.4");
  assert.equal(beta4Notes.version, "0.9.1-beta.4");
  assert.ok(Array.isArray(beta4Notes.highlights) && beta4Notes.highlights.length >= 2);
});

test("1.0.0-beta.1 Features: 153.9.0esr base, encrypted .homura-backup roundtrip, Tour-style What's New, 4s security auto-close, Thermal v2, Split Resizer, Accessibility", async () => {
  assert.equal(HOMURA_GECKO_BASE, "153.9.0");
  const nextBetaNotes = getBuiltinReleaseChangelog("1.0.0-beta.1");
  assert.equal(nextBetaNotes.version, "1.0.0-beta.1");
  assert.ok(nextBetaNotes.highlights.length >= 4);

  // Encrypted PBKDF2-SHA256 + AES-GCM-256 backup bundle verification
  const sampleBundle = {
    exportedAt: "2026-12-26T00:00:00Z",
    settings: { privacy: { httpsOnly: true } },
    bookmarks: [{ title: "Homura", url: "https://example.org" }],
    logins: [{ origin: "https://example.org", username: "u", password: "secret" }],
  };
  const encrypted = await encryptBackupBundle(sampleBundle, "StrongPass!2026");
  assert.equal(isEncryptedBackupEnvelope(encrypted), true);
  assert.equal(encrypted.cipher, "AES-GCM-256");
  assert.ok(encrypted.ciphertextB64 && !JSON.stringify(encrypted).includes("StrongPass!2026"));

  await assert.rejects(() => decryptBackupBundle(encrypted, "wrong-pass"), /passphrase|corrupt/i);
  const decrypted = await decryptBackupBundle(encrypted, "StrongPass!2026");
  assert.deepEqual(decrypted.logins, sampleBundle.logins);
  assert.deepEqual(decrypted.bookmarks, sampleBundle.bookmarks);

  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const thermalSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/modules/TabThermalEngine.sys.mjs"), "utf8");
  assert.match(thermalSrc, /memory-pressure/);
  assert.match(thermalSrc, /planCeilingEvictions/);

  const updaterSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/modules/HomuraUpdater.sys.mjs"), "utf8");
  assert.match(updaterSrc, /deferRestart/);
  const updaterUiSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/modules/HomuraUpdaterUi.sys.mjs"), "utf8");
  assert.match(updaterUiSrc, /homura-whatsnew-sheet/);
  assert.match(updaterUiSrc, /startAutoCloseCountdown/);
  assert.match(updaterUiSrc, /For your security, Homura needs to apply/);

  const wsSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/modules/WorkspaceAndTools.sys.mjs"), "utf8");
  assert.match(wsSrc, /homura-split-resizer/);
  assert.match(wsSrc, /--homura-split-pct/);

  const bootSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/modules/HomuraBootstrap.sys.mjs"), "utf8");
  assert.match(bootSrc, /toggleVerticalTabs/);
  assert.match(bootSrc, /syncAccessibilityPrefs/);
  assert.match(bootSrc, /homura-shield-stat-params/);
});

test("1.0.0-beta.2 Updater Hardening & Setup Auto-Locator: lock-free staging, CWD release, robocopy fallback, forced relaunch, Auto-Find", () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

  const beta2Notes = getBuiltinReleaseChangelog("1.0.0-beta.2");
  assert.equal(beta2Notes.version, "1.0.0-beta.2");
  assert.ok(Array.isArray(beta2Notes.highlights) && beta2Notes.highlights.length >= 3);

  const updaterSrc = fs.readFileSync(path.join(repoRoot, "browser/homura/modules/HomuraUpdater.sys.mjs"), "utf8");
  assert.match(updaterSrc, /Set-Location -LiteralPath \$safeCwd/);
  assert.match(updaterSrc, /\[System\.Environment\]::CurrentDirectory\s*=\s*\$safeCwd/);
  assert.match(updaterSrc, /function Stop-DirProcesses/);
  assert.match(updaterSrc, /function Remove-TreeSafe/);
  assert.match(updaterSrc, /& robocopy \$stagedApp \$appDir/);
  assert.match(updaterSrc, /\}\s*finally\s*\{[\s\S]{0,1200}Start-Process -FilePath \$exePath -WorkingDirectory \$workDir/);
  assert.match(updaterSrc, /_cleanupOldUpdateArtifacts/);
  assert.match(updaterSrc, /resolveWritableUpdatesDir/);
  assert.match(updaterSrc, /staged-\$\{safeVerTag\}-\$\{attemptTag\}/);
  assert.match(updaterSrc, /Homura-\$\{pkg\.kind\}-\$\{safeVerTag\}-\$\{attemptTag\}\.zip/);
  assert.match(updaterSrc, /Services\.dirsvc\.get\("XREExeF"/);
  assert.match(updaterSrc, /flatLayout/);

  const setupSrc = fs.readFileSync(path.join(repoRoot, "installer/HomuraSetup.cs"), "utf8");
  assert.match(setupSrc, /void ScanExistingInstalls\(\)/);
  assert.match(setupSrc, /DetectedInstall InspectCandidateDir\(/);
  assert.match(setupSrc, /void CleanStuckUpdatesDir\(/);
  assert.match(setupSrc, /void StopProcessesInDirectory\(/);
  assert.match(setupSrc, /"Auto-Find"/);
  assert.match(setupSrc, /Upgrade Homura/);
});
