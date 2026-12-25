import { HomuraBridge } from "../shared/homura-ui-bridge.js";
import { THEME_PRESETS, resolveSceneStyle, themeToCssVars } from "../../shared/theme-core.mjs";
import { getSparkProfile, mountSceneIntoSvg } from "../../shared/backdrop-scenes.mjs";
import {
  buildFallbackBriefing,
  buildSearchUrl,
  CURATED_NEWS_SOURCES,
  getSearchProvider,
  inferCityFromTimezone,
  INTEREST_PRESETS,
  NEWS_TOPICS,
  SEARCH_PROVIDERS,
} from "../../shared/startpage-core.mjs";

const TINTS = ["sky", "crimson", "violet", "mint", "amber", "coral"];

const STARTER_TILES = [
  { id: "starter-sp", title: "Startpage", url: "https://www.startpage.com/", glyph: "SP", tint: "sky" },
  { id: "starter-yt", title: "YouTube", url: "https://www.youtube.com/", glyph: "YT", tint: "crimson" },
  { id: "starter-tw", title: "Twitch", url: "https://www.twitch.tv/", glyph: "TW", tint: "violet" },
  { id: "starter-gh", title: "GitHub", url: "https://github.com/", glyph: "GH", tint: "mint" },
  { id: "starter-wk", title: "Wikipedia", url: "https://en.wikipedia.org/", glyph: "WK", tint: "amber" },
  { id: "starter-pm", title: "Proton Mail", url: "https://mail.proton.me/", glyph: "PM", tint: "coral" },
];

const SVG_NS = "http://www.w3.org/2000/svg";
let particlesEnabled = true;
let startConfig = HomuraBridge.loadStartConfigSync();
let currentActiveTheme = THEME_PRESETS["dark-flames-night"];
let currentSparkProfile = getSparkProfile(currentActiveTheme);
let scheduleEmberFrame = null;
let tourIndex = 0;
let visibleNewsCount = 9;
let lastBriefingData = null;
let deepFetchDone = false;
let startedHiddenForPreload = Boolean(document.hidden);
let startConfigInitialized = false;

function isTourHash(hash) {
  return hash === "#tour" || hash === "#welcome";
}

function stripTourHashFromLocation() {
  if (!isTourHash(window.location.hash)) return;
  try {
    history.replaceState(null, "", window.location.href.split("#")[0]);
  } catch {
    // ignore history state restrictions on internal URLs
  }
}
let briefingReqSeq = 0;
let isLoadingMoreNews = false;

function makeWeatherSvg(iconKind) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");

  const add = (tag, attrs) => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  };

  if (iconKind === "clear") {
    svg.setAttribute("stroke", "#f5b041");
    add("circle", { cx: "12", cy: "12", r: "4.5", fill: "rgba(245, 176, 65, 0.25)" });
    add("path", { d: "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" });
  } else if (iconKind === "rain" || iconKind === "storm") {
    svg.setAttribute("stroke", "#7dd3fc");
    add("path", { d: "M18 14.5A4 4 0 0 0 17 6.7a5.5 5.5 0 0 0-10.5 1.5A3.5 3.5 0 0 0 7 15h10.5" });
    add("path", { d: "M9 18l-1 3M13 18l-1 3M17 18l-1 3" });
  } else if (iconKind === "snow") {
    svg.setAttribute("stroke", "#e0f2fe");
    add("path", { d: "M18 14.5A4 4 0 0 0 17 6.7a5.5 5.5 0 0 0-10.5 1.5A3.5 3.5 0 0 0 7 15h10.5" });
    add("circle", { cx: "9", cy: "19", r: "1", fill: "#e0f2fe" });
    add("circle", { cx: "13", cy: "20.5", r: "1", fill: "#e0f2fe" });
    add("circle", { cx: "16.5", cy: "19", r: "1", fill: "#e0f2fe" });
  } else {
    svg.setAttribute("stroke", "#d8d4e2");
    add("circle", { cx: "9", cy: "8", r: "3", stroke: "#f5b041" });
    add("path", { d: "M18 16.5A3.5 3.5 0 0 0 17 9.7a5 5 0 0 0-9.6 1.3A3.5 3.5 0 0 0 7.5 18H18z", fill: "rgba(255,255,255,0.08)" });
  }
  return svg;
}

function applyBackdropScene(theme) {
  const resolvedTheme = theme || currentActiveTheme || THEME_PRESETS["dark-flames-night"];
  currentActiveTheme = resolvedTheme;
  const scene = resolveSceneStyle(resolvedTheme);
  document.body.setAttribute("data-theme-scene", scene);
  document.body.toggleAttribute("data-has-custom-image", Boolean(resolvedTheme.gradient?.newTabImage));

  const backdropMode =
    document.body.getAttribute("data-backdrop") || startConfig?.backdrop || "starry-ember";
  const svg = document.querySelector(".backdrop-svg");
  if (svg && !resolvedTheme.gradient?.newTabImage) {
    const renderKey = [
      scene,
      backdropMode,
      resolvedTheme.gradient?.enabled !== false ? "g1" : "g0",
      resolvedTheme.gradient?.start || "",
      resolvedTheme.gradient?.mid || "",
      resolvedTheme.gradient?.end || "",
      resolvedTheme.colors?.bgVoid || "",
      resolvedTheme.colors?.bgSurface || "",
      resolvedTheme.colors?.flamePrimary || "",
      resolvedTheme.colors?.flameSecondary || "",
      resolvedTheme.colors?.flameCrimson || "",
      resolvedTheme.colors?.textPrimary || "",
      resolvedTheme.geometry?.glowIntensity ?? "",
    ].join("|");
    if (svg.dataset.sceneKey !== renderKey) {
      mountSceneIntoSvg(svg, document, resolvedTheme, {
        idPrefix: "nt-",
        backdropMode,
      });
      svg.dataset.sceneKey = renderKey;
    }
  }

  currentSparkProfile = getSparkProfile(resolvedTheme);
  if (typeof scheduleEmberFrame === "function") {
    scheduleEmberFrame();
  }
}

function applyInitialThemeSync() {
  const initialTheme = HomuraBridge.loadTheme(THEME_PRESETS["dark-flames-night"]);
  HomuraBridge.applyThemeVarsToDocument(themeToCssVars(initialTheme), initialTheme.geometry?.density);
  applyBackdropScene(initialTheme);
}

async function syncThemeAndSettings() {
  const [activeTheme, settings] = await Promise.all([
    HomuraBridge.loadThemeAsync(THEME_PRESETS["dark-flames-night"]),
    HomuraBridge.loadSettingsAsync(),
  ]);
  const atm = settings?.appearance?.atmosphericMenus !== false;
  HomuraBridge.applyThemeVarsToDocument(themeToCssVars(activeTheme), activeTheme.geometry?.density, atm);

  particlesEnabled = Boolean(settings.appearance?.emberParticles && activeTheme.effects?.emberParticles);
  applyBackdropScene(activeTheme);
  const engineId = settings.updates?.defaultSearch || "Startpage";
  const provider = getSearchProvider(engineId);
  const badge = document.getElementById("search-engine-badge");
  if (badge) {
    badge.textContent = provider.label;
  }
  const searchInput = document.getElementById("search-input");
  if (searchInput) {
    searchInput.placeholder =
      provider.tier === "private"
        ? `Search privately with ${provider.label} or enter address`
        : `Search with ${provider.label} or enter address`;
  }
}

async function pollLiveGeckoMetrics() {
  if (!HomuraBridge.hasGeckoHost()) return;
  const m = await HomuraBridge.getMetricsAsync();
  if (!m) return;
  document.getElementById("hearth-total-ram").textContent = m.totalLabel;
  document.getElementById("hearth-ember-count").textContent = String(m.emberCount);
  document.getElementById("hearth-smolder-count").textContent = String(m.smolderCount);
  document.getElementById("hearth-ash-count").textContent = String(m.ashCount);
  document.getElementById("hearth-blocked-count").textContent = String(m.blockedCount);
}

function buildFavoriteTile({ title, url, glyph, tint, actionText, actionTitle, onAction }) {
  const card = document.createElement("a");
  card.className = "fav-tile";
  card.href = url;
  card.title = url;
  card.addEventListener("click", (ev) => {
    ev.preventDefault();
    HomuraBridge.openRoute(url);
  });

  const icon = document.createElement("span");
  icon.className = "fav-icon";
  if (tint) icon.dataset.tint = tint;
  icon.textContent = glyph;

  try {
    const parsed = new URL(url);
    if (/^https?:$/i.test(parsed.protocol)) {
      const img = document.createElement("img");
      img.className = "fav-favicon";
      img.alt = "";
      img.setAttribute("referrerpolicy", "no-referrer");
      img.src = `${parsed.origin}/favicon.ico`;
      img.addEventListener("error", () => img.remove());
      icon.appendChild(img);
    }
  } catch {
    // Ignore non-HTTP URLs cleanly
  }

  const label = document.createElement("span");
  label.className = "fav-label";
  label.textContent = title;

  const actionBtn = document.createElement("button");
  actionBtn.type = "button";
  actionBtn.className = "fav-action";
  actionBtn.textContent = actionText;
  actionBtn.title = actionTitle;
  actionBtn.addEventListener("click", async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    await onAction();
  });

  card.append(icon, label, actionBtn);
  return card;
}

function createAddTile() {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "fav-tile";
  btn.title = "Add Shortcut";
  btn.addEventListener("click", () => {
    document.getElementById("sigil-dialog")?.showModal();
  });

  const icon = document.createElement("span");
  icon.className = "fav-icon add";
  icon.textContent = "+";

  const label = document.createElement("span");
  label.className = "fav-label";
  label.textContent = "Add Shortcut";

  btn.append(icon, label);
  return btn;
}

function renderBookmarkItems(grid, items, isStarter) {
  grid.replaceChildren();
  items.slice(0, 7).forEach((item, idx) => {
    grid.appendChild(
      buildFavoriteTile({
        title: item.title,
        url: item.url,
        glyph: (item.glyph || item.title.slice(0, 2)).toUpperCase(),
        tint: item.tint || TINTS[idx % TINTS.length],
        actionText: isStarter ? "+" : "×",
        actionTitle: isStarter ? `Pin ${item.title}` : "Remove Shortcut",
        onAction: async () => {
          if (isStarter) {
            await HomuraBridge.addBookmarkAsync({
              id: `bm-${Date.now().toString(36)}-${item.glyph.toLowerCase()}`,
              title: item.title,
              url: item.url,
              glyph: item.glyph,
            });
          } else {
            await HomuraBridge.removeBookmarkAsync(item.id);
          }
          renderBookmarks();
        },
      })
    );
  });
  grid.appendChild(createAddTile());
}

async function renderBookmarks() {
  const grid = document.getElementById("sigils-grid");
  if (!grid) return;
  const cached = HomuraBridge.loadBookmarks();
  const initial = cached && cached.length > 0 ? cached : STARTER_TILES;
  renderBookmarkItems(grid, initial, !cached || cached.length === 0);

  const bookmarks = await HomuraBridge.loadBookmarksAsync();
  const isStarter = !bookmarks || bookmarks.length === 0;
  renderBookmarkItems(grid, isStarter ? STARTER_TILES : bookmarks, isStarter);
}

function syncScopeButtons() {
  const activeScope = startConfig.newsScope || "blend";
  document.querySelectorAll("#news-scope-bar [data-news-scope]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.newsScope === activeScope);
  });
}

function renderInlineInterestsBar() {
  const strip = document.getElementById("news-interests-strip");
  if (!strip) return;
  const interests = Array.isArray(startConfig.interests) ? startConfig.interests : [];
  const activeFilter = String(startConfig.activeInterestFilter || "").trim();
  strip.replaceChildren();

  const makePill = (label, filterVal, extraCls = "") => {
    const btn = document.createElement("button");
    btn.type = "button";
    const isActive = extraCls !== "add-pill" && activeFilter.toLowerCase() === filterVal.toLowerCase();
    btn.className = `news-interest-pill${isActive ? " active" : ""}${extraCls ? ` ${extraCls}` : ""}`;
    btn.textContent = label;
    btn.dataset.interestVal = filterVal;
    btn.addEventListener("click", async () => {
      if (extraCls === "add-pill") {
        const form = document.getElementById("news-inline-interest-form");
        const inp = document.getElementById("news-inline-interest-input");
        form?.classList.toggle("hidden");
        if (form && !form.classList.contains("hidden")) inp?.focus();
        return;
      }
      startConfig.activeInterestFilter = filterVal;
      renderInlineInterestsBar();
      startConfig = await HomuraBridge.saveStartConfigAsync({ activeInterestFilter: filterVal });
      await refreshBriefing(true);
    });
    return btn;
  };

  strip.appendChild(makePill("All Mix", ""));
  for (const interest of interests) {
    strip.appendChild(makePill(interest, interest));
  }
  if (interests.length === 0) {
    for (const quick of INTEREST_PRESETS.slice(0, 3)) {
      strip.appendChild(makePill(quick, quick));
    }
  }
  strip.appendChild(makePill("+ Add Interest", "__add__", "add-pill"));
}

function renderActiveFilterChips() {
  renderInlineInterestsBar();
  const row = document.getElementById("news-active-filters");
  if (!row) return;
  const chips = [];
  const topic = startConfig.activeTopic || "local";
  if (topic && topic !== "local") {
    const found = NEWS_TOPICS.find((t) => t.id === topic);
    if (found) chips.push(`Topic: ${found.label}`);
  }
  if (startConfig.sourceMode === "sources_only") {
    chips.push("Sources-Only Mode");
  }
  if (Array.isArray(startConfig.selectedSources) && startConfig.selectedSources.length > 0) {
    chips.push(`${startConfig.selectedSources.length} Followed Sources`);
  }
  if (startConfig.customTopicKeyword) chips.push(`Keyword: ${startConfig.customTopicKeyword}`);
  if (Array.isArray(startConfig.customFeeds) && startConfig.customFeeds.length > 0) {
    chips.push(`${startConfig.customFeeds.length} Custom Sources`);
  }
  if (Array.isArray(startConfig.mutedSources) && startConfig.mutedSources.length > 0) {
    chips.push(`${startConfig.mutedSources.length} Muted`);
  }
  if (startConfig.openInBurner) chips.push("Opens in Burner");
  if (startConfig.showThumbnails === false) chips.push("Text-Only");

  row.replaceChildren();
  chips.forEach((label) => {
    const span = document.createElement("span");
    span.className = "news-filter-pill";
    span.textContent = label;
    row.appendChild(span);
  });
  row.classList.toggle("hidden", chips.length === 0);
}

function renderSavedRegionChips(containerEl, onPick) {
  if (!containerEl) return;
  containerEl.replaceChildren();
  const list = Array.isArray(startConfig.savedRegions) ? startConfig.savedRegions : [];
  list.slice(0, 6).forEach((entry, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "saved-region-chip";
    btn.textContent = entry.region ? `${entry.city} (${entry.region})` : entry.city;
    btn.title = "Switch to this saved region";
    btn.addEventListener("click", () => onPick(entry, idx));
    containerEl.appendChild(btn);
  });
}

function makeCardActionBtn(label, title, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "news-act-btn";
  btn.textContent = label;
  btn.title = title;
  btn.addEventListener("click", async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    await onClick(btn);
  });
  return btn;
}

function renderLocalBriefing(data) {
  const weatherCard = document.getElementById("weather-card");
  const newsSection = document.getElementById("news-section");
  const enabled = startConfig.localFeedEnabled !== false;

  if (weatherCard) weatherCard.classList.toggle("hidden", !enabled);
  if (newsSection) newsSection.classList.toggle("hidden", !enabled);
  if (!enabled || !data) return;

  syncScopeButtons();
  renderActiveFilterChips();
  renderSavedRegionChips(document.getElementById("weather-saved-regions"), async (entry) => {
    startConfig = await HomuraBridge.saveStartConfigAsync({
      city: entry.city,
      region: entry.region || "",
      country: entry.country || "",
      lat: "",
      lon: "",
    });
    document.getElementById("weather-popover")?.classList.add("hidden");
    await refreshBriefing(true);
  });

  const cityEl = document.getElementById("weather-city");
  const tempEl = document.getElementById("weather-temp");
  const rangeEl = document.getElementById("weather-range");
  const iconEl = document.getElementById("weather-icon");
  const locTag = document.getElementById("news-location-tag");

  if (cityEl) cityEl.textContent = startConfig.city || data.weatherLocationLabel || "Your Area";
  if (tempEl) tempEl.textContent = data.weather?.tempLabel || "—";
  if (rangeEl) {
    rangeEl.textContent = `${data.weather?.condition || ""} · ↑${data.weather?.highLabel || "—"} ↓${data.weather?.lowLabel || "—"}`;
  }
  if (iconEl) {
    iconEl.replaceChildren(makeWeatherSvg(data.weather?.icon || "partly"));
  }
  const layoutMode = startConfig.newsLayout || "magazine";
  if (locTag) {
    if (layoutMode === "weather_only") {
      locTag.textContent = "Weather-Only Mode (Click News Settings to show news)";
    } else if (data.manualHold) {
      locTag.textContent = `${data.locationLabel} · Manual Refresh`;
    } else {
      locTag.textContent = data.offline
        ? `${data.locationLabel} · Preview`
        : `${data.locationLabel} · Live`;
    }
  }

  const grid = document.getElementById("news-grid");
  const loadMoreWrap = document.getElementById("news-load-more-wrap");
  const loadMoreBtn = document.getElementById("news-load-more-btn");
  const autoLoadChk = document.getElementById("news-autoload-toggle");
  if (!grid) return;
  lastBriefingData = data;
  grid.classList.toggle("hidden", layoutMode === "weather_only");
  grid.classList.toggle("is-compact", layoutMode === "compact");
  grid.classList.toggle("no-thumbs", startConfig.showThumbnails === false);
  grid.replaceChildren();
  if (layoutMode === "weather_only") {
    loadMoreWrap?.classList.add("hidden");
    return;
  }

  const isCompact = layoutMode === "compact";
  const baseBatch = isCompact ? 12 : 9;
  const maxShow = Math.max(baseBatch, visibleNewsCount);
  const articles = data.articles || [];
  if (autoLoadChk) autoLoadChk.checked = Boolean(startConfig.autoLoadMore);
  if (loadMoreWrap && loadMoreBtn) {
    const showBar = !data.offline && articles.length > 0;
    loadMoreWrap.classList.toggle("hidden", !showBar);
    const remaining = Math.max(0, articles.length - maxShow);
    if (remaining > 0) {
      loadMoreBtn.disabled = false;
      loadMoreBtn.textContent = `Load More News (${remaining} ready)`;
    } else if (!deepFetchDone) {
      loadMoreBtn.disabled = false;
      loadMoreBtn.textContent = "Load More News";
    } else {
      loadMoreBtn.disabled = true;
      loadMoreBtn.textContent = "All Stories Loaded";
    }
  }
  articles.slice(0, maxShow).forEach((art, idx) => {
    const card = document.createElement("a");
    card.className = isCompact ? "news-card compact-row" : idx === 0 ? "news-card lead" : "news-card";
    card.href = art.url;
    card.addEventListener("click", (ev) => {
      ev.preventDefault();
      if (startConfig.openInBurner) HomuraBridge.openUrlInBurner(art.url);
      else HomuraBridge.openRoute(art.url);
    });

    if (!isCompact && startConfig.showThumbnails !== false) {
      const thumb = document.createElement("div");
      thumb.className = "news-thumb";
      if (art.accentTone) thumb.dataset.tone = art.accentTone;

      const fb = document.createElement("span");
      fb.className = "news-thumb-fallback";
      fb.textContent = (art.source || "NEWS").slice(0, 3).toUpperCase();
      thumb.appendChild(fb);

      if (art.imageUrl) {
        const img = document.createElement("img");
        img.alt = "";
        img.loading = idx < 12 ? "eager" : "lazy";
        img.setAttribute("referrerpolicy", "no-referrer");
        img.src = art.imageUrl;
        img.addEventListener("error", () => {
          img.remove();
          if (!data.offline && grid.querySelectorAll(".news-card").length > 3) {
            const wasLead = card.classList.contains("lead");
            card.remove();
            if (wasLead && !isCompact && grid.firstElementChild) {
              grid.firstElementChild.classList.add("lead");
            }
          }
        });
        thumb.appendChild(img);
      }
      card.appendChild(thumb);
    }

    const body = document.createElement("div");
    body.className = "news-card-body";

    const meta = document.createElement("div");
    meta.className = "news-meta";
    const srcEl = document.createElement("span");
    srcEl.className = "news-source";
    srcEl.textContent = art.source || "News";
    meta.appendChild(srcEl);
    if (art.feedTag) {
      const tagEl = document.createElement("span");
      tagEl.className = "news-feed-badge";
      tagEl.textContent = art.feedTag;
      tagEl.title = art.feedTag;
      meta.appendChild(tagEl);
    }
    const timeEl = document.createElement("span");
    timeEl.className = "news-time";
    timeEl.textContent = art.publishedAgo || "";
    meta.appendChild(timeEl);

    const titleEl = document.createElement("h3");
    titleEl.className = "news-title";
    titleEl.textContent = art.title;
    body.append(meta, titleEl);

    if (!isCompact && idx === 0 && art.summary) {
      const sumEl = document.createElement("p");
      sumEl.className = "news-summary";
      sumEl.textContent = art.summary;
      body.appendChild(sumEl);
    }

    const actions = document.createElement("div");
    actions.className = "news-card-actions";
    actions.append(
      makeCardActionBtn("Burner", "Open in disposable Burner Tab", () => HomuraBridge.openUrlInBurner(art.url)),
      makeCardActionBtn("Pin", "Save to Bookmarks", async (b) => {
        await HomuraBridge.addBookmarkAsync({
          id: `bm-${Date.now().toString(36)}`,
          title: art.title.slice(0, 64),
          url: art.url,
          glyph: (art.source || "NW").slice(0, 2).toUpperCase(),
        });
        b.textContent = "Pinned";
        renderBookmarks();
      }),
      makeCardActionBtn("Copy", "Copy clean URL", async (b) => {
        try {
          await navigator.clipboard?.writeText(art.url);
          b.textContent = "Copied";
          setTimeout(() => {
            b.textContent = "Copy";
          }, 1200);
        } catch {
          // ignore
        }
      }),
      makeCardActionBtn("Follow", `Follow ${art.source || "this outlet"}`, async (b) => {
        const srcName = String(art.source || "").trim();
        if (!srcName) return;
        const matched = CURATED_NEWS_SOURCES.find((s) => s.label.toLowerCase() === srcName.toLowerCase());
        if (matched) {
          const curSel = Array.isArray(startConfig.selectedSources) ? startConfig.selectedSources : [];
          if (!curSel.includes(matched.id)) {
            startConfig = await HomuraBridge.saveStartConfigAsync({
              selectedSources: [...curSel, matched.id],
            });
          }
        } else {
          const curCustom = Array.isArray(startConfig.customFeeds) ? startConfig.customFeeds : [];
          if (!curCustom.some((f) => String(f?.label || f?.url || "").toLowerCase() === srcName.toLowerCase())) {
            startConfig = await HomuraBridge.saveStartConfigAsync({
              customFeeds: [...curCustom, { url: srcName, label: srcName, kind: "outlet" }],
            });
          }
        }
        b.textContent = "Following";
        renderActiveFilterChips();
      }),
      makeCardActionBtn("Mute", `Hide stories from ${art.source}`, async () => {
        const cur = Array.isArray(startConfig.mutedSources) ? startConfig.mutedSources : [];
        if (art.source && !cur.includes(art.source)) {
          startConfig = await HomuraBridge.saveStartConfigAsync({
            mutedSources: [...cur, art.source],
          });
          await refreshBriefing(true);
        }
      })
    );
    body.appendChild(actions);

    card.appendChild(body);
    grid.appendChild(card);
  });
}

async function refreshBriefing(force = false, opts = {}) {
  if (startConfig.localFeedEnabled === false) {
    renderLocalBriefing(null);
    return;
  }
  const seq = ++briefingReqSeq;
  const keepCount = Boolean(opts?.keepCount);
  const deepFetch = Boolean(opts?.deepFetch);
  if (!keepCount) {
    visibleNewsCount = (startConfig.newsLayout || "magazine") === "compact" ? 12 : 9;
    deepFetchDone = false;
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const inferred = inferCityFromTimezone(tz);
  const city = startConfig.city || inferred.city;
  const region = startConfig.region ?? (startConfig.city ? "" : inferred.region || "");
  const country = startConfig.country ?? (startConfig.city ? "" : inferred.country || "");
  if (!keepCount) {
    renderLocalBriefing(buildFallbackBriefing({ city, region }, startConfig.tempUnit || "C"));
  }
  if (!startConfig.networkConsentGiven && !force) {
    const tagEl = document.getElementById("news-location-tag");
    if (tagEl) tagEl.textContent = "Offline Preview · 0 External Requests";
    return;
  }
  if (force && !startConfig.networkConsentGiven) {
    startConfig = await HomuraBridge.saveStartConfigAsync({
      networkConsentGiven: true,
      localFeedEnabled: true,
    });
  }

  const live = await HomuraBridge.getLocalBriefingAsync({
    city,
    region,
    country,
    lat: startConfig.lat,
    lon: startConfig.lon,
    newsScope: startConfig.newsScope || "blend",
    newsLayout: startConfig.newsLayout || "magazine",
    activeTopic: startConfig.activeTopic || "local",
    customTopicKeyword: startConfig.customTopicKeyword || "",
    customFeeds: startConfig.customFeeds || [],
    interests: startConfig.interests || [],
    mutedSources: startConfig.mutedSources || [],
    mutedKeywords: startConfig.mutedKeywords || [],
    unit: startConfig.tempUnit || "C",
    showThumbnails: startConfig.showThumbnails !== false,
    force,
    deepFetch,
  });
  if (seq !== briefingReqSeq) return;
  if (deepFetch) deepFetchDone = true;
  if (live) {
    if (live.resolvedRegion && !startConfig.region) startConfig.region = live.resolvedRegion;
    if (live.resolvedCountry && !startConfig.country) startConfig.country = live.resolvedCountry;
    renderLocalBriefing(live);
  }
}

async function loadMoreNewsStep() {
  if (isLoadingMoreNews) return;
  const btn = document.getElementById("news-load-more-btn");
  const curArticles = lastBriefingData?.articles || [];
  if (visibleNewsCount < curArticles.length) {
    visibleNewsCount += 8;
    renderLocalBriefing(lastBriefingData);
    return;
  }
  if (deepFetchDone || lastBriefingData?.offline) return;
  isLoadingMoreNews = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Loading deeper headlines…";
  }
  try {
    visibleNewsCount += 8;
    await refreshBriefing(true, { keepCount: true, deepFetch: true });
  } finally {
    isLoadingMoreNews = false;
  }
}

function applyBackdropStyle(styleId) {
  const mode = styleId || "starry-ember";
  document.body.setAttribute("data-backdrop", mode);
  document.querySelectorAll("[data-backdrop-choice], [data-welcome-backdrop]").forEach((btn) => {
    const val = btn.dataset.backdropChoice || btn.dataset.welcomeBackdrop;
    btn.classList.toggle("active", val === mode);
  });
  applyBackdropScene(currentActiveTheme);
}

const TOUR_STEPS = [
  {
    tag: "Homura Portable",
    displayLines: ["Pure Speed.", "Zero Tracking."],
    panelTitle: "Welcome to Homura",
    panelSub: "Private, lightweight, and history-free by default.",
    spotlightHint: "Highlighted top-right Workspaces button; 6 focused tools stay pinned by default",
    spotlight: {
      ids: ["homura-workspace-btn", "PanelUI-menu-button"],
      title: "Workspaces & Clean Chrome",
      detail: "Group tabs cleanly here while keeping only 6 focused icons pinned up top — Reader View, Split Tabs, Theme Forge & Settings live inside ≡.",
    },
  },
  {
    tag: "Memory & Workspaces",
    displayLines: ["0 MB Sleep.", "Instant Undo."],
    panelTitle: "Tab RAM, Workspaces & Recovery",
    panelSub: "Put idle tab groups to sleep at 0 MB; undo closes with Ctrl+Shift+T.",
    spotlightHint: "Highlighted top-right RAM Gauge sweeps idle tabs; Workspaces sits right beside it",
    spotlight: {
      ids: ["homura-ram-chip", "homura-workspace-btn"],
      title: "Live Thermal RAM Gauge",
      detail: "Click to sweep idle tabs anytime, hover any tab flame for a live breakdown, or click Workspaces right beside it to freeze tab groups at 0 MB.",
    },
  },
  {
    tag: "Shield, Calls & Privacy",
    displayLines: ["No AI Clutter.", "Zero History."],
    panelTitle: "uBlock, Anti-AI, Calls & History",
    panelSub: "Blocks Gemini boxes & ads; Mic/Cam calls prompt normally when needed.",
    spotlightHint: "Highlighted Shield opens Anti-AI, Auto Dark, Mic/Cam access & 300% audio boost",
    spotlight: {
      ids: ["homura-anti-ai-btn", "PanelUI-menu-button"],
      title: "Site Shield & Call Controls",
      detail: "Toggle Anti-AI per host, manage Mic & Camera cleanly for calls, boost tab volume up to 300%, or clear site cookies in one click.",
    },
  },
  {
    tag: "Time Travel (Wayback)",
    displayLines: ["Browse Any", "Past Era."],
    panelTitle: "Time Travel & Clean Top Bar",
    panelSub: "Load old website versions while keeping clean normal URLs in the top bar.",
    spotlightHint: "Highlighted Time Travel clock icon opens the Wayback archive popdown",
    spotlight: {
      ids: ["homura-timetravel-btn", "PanelUI-menu-button"],
      title: "Time Travel Popdown",
      detail: "Click this clock icon anytime to turn Time Travel ON, pick any date & era down to the minute, and browse with normal clean URLs.",
    },
  },
  {
    tag: "Everyday Flow Tools",
    displayLines: ["Reader. Split.", "Quick Capture."],
    panelTitle: "Reader, Split Tabs, Shots & Downloads",
    panelSub: "Low-RAM Reader articles, side-by-side split view, PNG shots & clean downloads.",
    spotlightHint: "Highlighted Downloads tray; Reader, Split View & Screenshot open inside ≡",
    spotlight: {
      ids: ["homura-downloads-btn", "PanelUI-menu-button"],
      title: "Downloads Hub",
      detail: "View saved files and PNG captures here. Use Ctrl+Alt+R for Reader Mode, Ctrl+Alt+S for Split View, or open them inside ≡.",
    },
  },
  {
    tag: "Day-1 Migration",
    displayLines: ["Import Favorites.", "Burner Tabs."],
    panelTitle: "Import Bookmarks & Burner Tabs",
    panelSub: "Migrate Chrome/Edge favorites in one click or isolate sketchy links.",
    spotlightHint: "Highlighted Bookmarks icon (+ Add & folders); Burner Tabs live inside ≡",
    spotlight: {
      ids: ["homura-bookmarks-btn", "PanelUI-menu-button"],
      title: "Bookmarks Hub",
      detail: "Save pages, search folders, or stash open tabs together—and launch self-wiping Burner Tabs anytime from ≡.",
    },
  },
  {
    tag: "Visual Craft",
    displayLines: ["Adaptive Dark.", "Custom Flame."],
    panelTitle: "Auto Dark & Theme Forge",
    panelSub: "Configure Smart Dark Mode and live Theme Forge colors.",
    spotlightHint: "Highlighted ≡ menu opens Theme Forge palettes, Settings & Toolbar pins",
    spotlight: {
      ids: ["PanelUI-menu-button"],
      title: "Theme Forge Inside ≡",
      detail: "Open ≡ anytime for Theme Forge live palettes and toolbar button pins; per-site Auto Dark toggles inside Site Shield.",
    },
  },
  {
    tag: "Start Page & Engine",
    displayLines: ["Your City.", "Your Rules."],
    panelTitle: "Weather, News, Search & Internals",
    panelSub: "Pick your city feed, search provider, or press Ctrl+K anytime.",
    spotlightHint: "Highlighted Address Bar runs private search; press Ctrl+K for Command Palette",
    spotlight: {
      ids: ["urlbar", "PanelUI-menu-button"],
      title: "Smart Address Bar & Ctrl+K",
      detail: "Search with Startpage or Google Classic (No AI), or press Ctrl+K anytime for tabs, Time Travel, and Engine Internals.",
    },
  },
];

let tourSettingsDraft = null;

function setStageLines(el, lines) {
  if (!el) return;
  el.textContent = "";
  lines.forEach((line, idx) => {
    if (idx > 0) el.appendChild(document.createElementNS("http://www.w3.org/1999/xhtml", "br"));
    el.appendChild(document.createTextNode(line));
  });
}

let selectedTourSearchEngine = "Startpage";

function renderTourUblockState(state) {
  const pillEl = document.getElementById("stage-ublock-pill");
  const statusEl = document.getElementById("tour-ublock-status");
  const btn = document.getElementById("tour-ublock-toggle-btn");
  const noteEl = document.getElementById("tour-ublock-note");
  if (!btn || !statusEl) return;

  if (!state?.installed) {
    statusEl.textContent = "uBlock Origin is optional and not staged in this dev build.";
    btn.textContent = "Not Bundled";
    btn.disabled = true;
    if (pillEl) pillEl.textContent = "uBlock Origin: Not Staged in Dev Build";
    return;
  }

  const enabled = Boolean(state.enabled);
  btn.disabled = false;
  btn.dataset.enabled = enabled ? "true" : "false";
  btn.textContent = enabled ? "Disable uBlock" : "Enable uBlock";
  statusEl.textContent = enabled
    ? `Enabled (v${state.version || "1.61.2"}) · Ads, popups & URLhaus malware active`
    : "Disabled · Built-in Anti-AI Shield & Tracker Stripper remain active";
  if (noteEl) {
    noteEl.textContent = enabled
      ? "Recommended ON. You can disable uBlock Origin here or in Settings anytime."
      : "Turned off. Homura's built-in Anti-AI & URL hygiene filters remain active.";
  }
  if (pillEl) {
    pillEl.textContent = enabled
      ? "uBlock Origin: Active (Ads & Popups Blocked)"
      : "uBlock Origin: Paused (Anti-AI Still Active)";
  }
}

function renderTourDefaultBrowserState(state) {
  const st = document.getElementById("tour-default-browser-status");
  const btn = document.getElementById("tour-make-default-btn");
  if (!st || !btn) return;
  if (!state?.supported) {
    st.textContent = "Default Browser (Portable Standalone)";
    btn.textContent = "Portable Mode";
    btn.disabled = true;
    return;
  }
  st.textContent = state.isDefault ? "Default Browser: Active" : "Default Browser";
  btn.textContent = state.isDefault ? "Default Active" : "Set Homura as Default";
  btn.disabled = Boolean(state.isDefault);
}

function renderTourSearchPicker(activeId) {
  selectedTourSearchEngine = getSearchProvider(activeId).id;
  const host = document.getElementById("tour-search-picker");
  if (!host) return;
  host.replaceChildren();

  const renderTier = (title, items) => {
    const label = document.createElement("div");
    label.className = "tour-search-tier-label";
    label.textContent = title;
    const row = document.createElement("div");
    row.className = "tour-search-tier";
    for (const p of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `tour-search-btn ${p.tier === "private" ? "tier-private" : "tier-classic"}`;
      if (p.id === selectedTourSearchEngine) btn.classList.add("active");
      btn.textContent = p.tier === "private" ? `${p.label} · ${p.badge}` : p.label;
      btn.title = p.tagline;
      btn.addEventListener("click", () => {
        selectedTourSearchEngine = p.id;
        host.querySelectorAll(".tour-search-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        saveTourSettingsDraft();
      });
      row.appendChild(btn);
    }
    host.append(label, row);
  };

  renderTier(
    "Privacy & Anti-Tracking (Promoted)",
    SEARCH_PROVIDERS.filter((p) => p.tier === "private")
  );
  renderTier(
    "Classic Options (Server Logging Applies)",
    SEARCH_PROVIDERS.filter((p) => p.tier === "classic")
  );
}

function updateTourStageLiveBadges() {
  const histEl = document.getElementById("stage-history-pill");
  if (histEl) {
    const on = Boolean(document.getElementById("tour-history-enabled")?.checked);
    histEl.textContent = on ? "Browsing History: Opted In (Enabled)" : "Browsing History: Off (Default)";
  }
  const darkEl = document.getElementById("stage-dark-pill");
  if (darkEl) {
    const val = document.getElementById("tour-dark-mode")?.value || "smart";
    darkEl.textContent = val === "force" ? "Force All" : val === "off" ? "Off" : "Smart";
  }
  const cityEl = document.getElementById("stage-city-pill");
  if (cityEl) {
    const cityVal = document.getElementById("welcome-city-input")?.value.trim();
    cityEl.textContent = cityVal || "Local Weather";
  }
  const searchEl = document.getElementById("stage-search-pill");
  if (searchEl) {
    searchEl.textContent = selectedTourSearchEngine || "Startpage";
  }
  const ttPill = document.getElementById("stage-tt-pill");
  if (ttPill) {
    const dt = document.getElementById("tour-tt-date")?.value || "2012-06-15";
    const enabled = Boolean(document.getElementById("tour-tt-enabled")?.checked);
    ttPill.textContent = enabled ? `${dt} · Live` : dt;
  }
}

function saveTourSettingsDraft() {
  if (!tourSettingsDraft) return;
  const profile = document.getElementById("tour-sleep-profile")?.value || "balanced";
  const sleepMap = {
    aggressive: { smolderMinutes: 1, ashMinutes: 4 },
    balanced: { smolderMinutes: 2, ashMinutes: 10 },
    relaxed: { smolderMinutes: 5, ashMinutes: 20 },
    off: { smolderMinutes: 9999, ashMinutes: 9999 },
  };
  const chosenSleep = sleepMap[profile] || sleepMap.balanced;
  const cleanPrompts = document.getElementById("tour-clean-prompts")?.checked !== false;

  tourSettingsDraft.updates.mode = document.getElementById("tour-update-mode")?.value || "security_auto";
  tourSettingsDraft.updates.defaultSearch = selectedTourSearchEngine || "Startpage";
  tourSettingsDraft.performance.ramBadgeEnabled = document.getElementById("tour-ram-badge")?.checked !== false;
  tourSettingsDraft.performance.streamingShield = document.getElementById("tour-streaming-shield")?.checked !== false;
  tourSettingsDraft.performance.restoreNonBurnerSession = Boolean(document.getElementById("tour-restore-session")?.checked);
  tourSettingsDraft.performance.smolderMinutes = chosenSleep.smolderMinutes;
  tourSettingsDraft.performance.ashMinutes = chosenSleep.ashMinutes;
  tourSettingsDraft.privacy.antiAiEnabled = document.getElementById("tour-anti-ai")?.checked !== false;
  tourSettingsDraft.privacy.stripTrackingParams = document.getElementById("tour-strip-params")?.checked !== false;
  tourSettingsDraft.privacy.blockGoogleOneTap = cleanPrompts;
  tourSettingsDraft.privacy.blockNotifications = cleanPrompts;
  tourSettingsDraft.privacy.historyEnabled = Boolean(document.getElementById("tour-history-enabled")?.checked);
  tourSettingsDraft.privacy.clearDownloadsOnExit = document.getElementById("tour-clear-dl")?.checked !== false;
  tourSettingsDraft.appearance.bookmarksBar = Boolean(document.getElementById("tour-bookmarks-bar")?.checked);
  tourSettingsDraft.appearance.autoDarkMode = document.getElementById("tour-dark-mode")?.value || "smart";
  tourSettingsDraft.appearance.darkPdf = document.getElementById("tour-dark-pdf")?.checked !== false;
  tourSettingsDraft.appearance.homepageMode = document.getElementById("tour-homepage-mode")?.value || "homura";
  tourSettingsDraft.appearance.homepageUrl = document.getElementById("tour-homepage-url")?.value?.trim() || "";
  const tourHpUrl = document.getElementById("tour-homepage-url");
  if (tourHpUrl) {
    tourHpUrl.hidden = tourSettingsDraft.appearance.homepageMode !== "custom";
  }
  tourSettingsDraft.timeTravel = tourSettingsDraft.timeTravel || {};
  tourSettingsDraft.timeTravel.enabled = Boolean(document.getElementById("tour-tt-enabled")?.checked);
  tourSettingsDraft.timeTravel.targetDate = document.getElementById("tour-tt-date")?.value || "2012-06-15";
  tourSettingsDraft.timeTravel.targetTime = document.getElementById("tour-tt-time")?.value || "12:00";
  const ttClean = document.getElementById("tour-tt-clean")?.checked !== false;
  tourSettingsDraft.timeTravel.hideArchiveUrl = ttClean;
  tourSettingsDraft.timeTravel.stripBanner = ttClean;

  HomuraBridge.saveSettings(tourSettingsDraft);
  updateTourStageLiveBadges();
  syncThemeAndSettings();
}

function renderTourPresets(activePresetId) {
  const host = document.getElementById("tour-theme-presets");
  if (!host) return;
  host.textContent = "";
  for (const preset of Object.values(THEME_PRESETS)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tour-preset-btn" + (preset.id === activePresetId ? " active" : "");
    btn.textContent = preset.name.split(" ")[0];
    btn.title = preset.name;
    btn.addEventListener("click", () => {
      const vars = themeToCssVars(preset);
      HomuraBridge.saveTheme(preset, vars);
      HomuraBridge.applyThemeVarsToDocument(vars, preset.geometry?.density);
      applyBackdropScene(preset);
      host.querySelectorAll(".tour-preset-btn").forEach((el) => el.classList.remove("active"));
      btn.classList.add("active");
    });
    host.appendChild(btn);
  }
}

function setTourStep(idx) {
  const slides = Array.from(document.querySelectorAll(".tour-slide"));
  const stageCards = Array.from(document.querySelectorAll("#welcome-stage-cards .stage-card"));
  const dots = Array.from(document.querySelectorAll("#welcome-step-dots .step-dot"));
  tourIndex = Math.max(0, Math.min(slides.length - 1, idx));

  slides.forEach((s, i) => s.classList.toggle("active", i === tourIndex));
  stageCards.forEach((c, i) => c.classList.toggle("active", i === tourIndex));
  dots.forEach((d, i) => d.classList.toggle("active", i === tourIndex));

  const stepMeta = TOUR_STEPS[tourIndex] || TOUR_STEPS[0];
  const tagEl = document.getElementById("stage-step-tag");
  if (tagEl) tagEl.textContent = stepMeta.tag;
  setStageLines(document.getElementById("stage-display"), stepMeta.displayLines);
  const pTitle = document.getElementById("welcome-title");
  if (pTitle) pTitle.textContent = stepMeta.panelTitle;
  const pSub = document.getElementById("welcome-panel-sub");
  if (pSub) pSub.textContent = stepMeta.panelSub;
  const hintEl = document.getElementById("stage-spotlight-text");
  if (hintEl) hintEl.textContent = stepMeta.spotlightHint;
  const counterEl = document.getElementById("welcome-step-counter");
  if (counterEl) counterEl.textContent = `${tourIndex + 1} / ${slides.length}`;

  const modal = document.getElementById("welcome-modal");
  if (modal && !modal.classList.contains("hidden")) {
    HomuraBridge.setTourSpotlight(stepMeta.spotlight || null);
  }

  const backBtn = document.getElementById("welcome-back-btn");
  const nextBtn = document.getElementById("welcome-next-btn");
  const finishBtn = document.getElementById("welcome-finish-btn");
  if (backBtn) backBtn.disabled = tourIndex === 0;
  if (nextBtn) nextBtn.classList.toggle("hidden", tourIndex === slides.length - 1);
  if (finishBtn) finishBtn.classList.toggle("hidden", tourIndex !== slides.length - 1);
}

async function openWelcomeTour() {
  const modal = document.getElementById("welcome-modal");
  if (!modal) return;
  tourSettingsDraft = await HomuraBridge.loadSettingsAsync();
  const activeTheme = await HomuraBridge.loadThemeAsync(THEME_PRESETS["dark-flames-night"]);

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };
  const setChk = (id, checked) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(checked);
  };

  setVal("tour-update-mode", tourSettingsDraft.updates?.mode || "security_auto");
  setChk("tour-ram-badge", tourSettingsDraft.performance?.ramBadgeEnabled !== false);
  setChk("tour-streaming-shield", tourSettingsDraft.performance?.streamingShield !== false);
  setChk("tour-restore-session", Boolean(tourSettingsDraft.performance?.restoreNonBurnerSession));
  const smolder = Number(tourSettingsDraft.performance?.smolderMinutes ?? 2);
  setVal(
    "tour-sleep-profile",
    smolder >= 999 ? "off" : smolder <= 1 ? "aggressive" : smolder >= 5 ? "relaxed" : "balanced"
  );
  setChk("tour-anti-ai", tourSettingsDraft.privacy?.antiAiEnabled !== false);
  setChk("tour-strip-params", tourSettingsDraft.privacy?.stripTrackingParams !== false);
  setChk(
    "tour-clean-prompts",
    tourSettingsDraft.privacy?.blockGoogleOneTap !== false &&
      tourSettingsDraft.privacy?.blockNotifications !== false
  );
  setChk("tour-history-enabled", Boolean(tourSettingsDraft.privacy?.historyEnabled));
  setChk("tour-clear-dl", tourSettingsDraft.privacy?.clearDownloadsOnExit !== false);
  setChk("tour-tt-enabled", Boolean(tourSettingsDraft.timeTravel?.enabled));
  setVal("tour-tt-date", tourSettingsDraft.timeTravel?.targetDate || "2012-06-15");
  setVal("tour-tt-time", tourSettingsDraft.timeTravel?.targetTime || "12:00");
  setChk("tour-tt-clean", tourSettingsDraft.timeTravel?.hideArchiveUrl !== false);
  setChk("tour-bookmarks-bar", Boolean(tourSettingsDraft.appearance?.bookmarksBar));
  setVal("tour-dark-mode", tourSettingsDraft.appearance?.autoDarkMode || "smart");
  setChk("tour-dark-pdf", tourSettingsDraft.appearance?.darkPdf !== false);
  const hpMode = tourSettingsDraft.appearance?.homepageMode || "homura";
  setVal("tour-homepage-mode", hpMode);
  setVal("tour-homepage-url", tourSettingsDraft.appearance?.homepageUrl || "");
  const tourHpUrlEl = document.getElementById("tour-homepage-url");
  if (tourHpUrlEl) tourHpUrlEl.hidden = hpMode !== "custom";
  renderTourSearchPicker(tourSettingsDraft.updates?.defaultSearch || "Startpage");
  HomuraBridge.getUblockStateAsync().then(renderTourUblockState);
  HomuraBridge.getDefaultBrowserStateAsync().then(renderTourDefaultBrowserState);

  renderTourPresets(activeTheme?.id || "dark-flames-night");

  const inferred = inferCityFromTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const cityInput = document.getElementById("welcome-city-input");
  const regionInput = document.getElementById("welcome-region-input");
  const scopeSelect = document.getElementById("welcome-scope-select");
  const feedToggle = document.getElementById("welcome-feed-toggle");
  const unitSel = document.getElementById("welcome-unit-select");
  if (cityInput) cityInput.value = startConfig.city || inferred.city;
  if (regionInput) regionInput.value = startConfig.region || (!startConfig.city ? inferred.region || "" : "");
  if (scopeSelect) scopeSelect.value = startConfig.newsScope || "blend";
  if (feedToggle) feedToggle.checked = startConfig.localFeedEnabled !== false;
  if (unitSel) unitSel.value = startConfig.tempUnit || "C";
  applyBackdropStyle(startConfig.backdrop);
  updateTourStageLiveBadges();
  modal.classList.remove("hidden");
  setTourStep(0);
}

async function initStartConfigAndTour() {
  startConfig = await HomuraBridge.getStartConfigAsync();
  startConfigInitialized = true;
  if (!document.hidden) {
    startedHiddenForPreload = false;
  }
  const inferred = inferCityFromTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (!startConfig.city) {
    startConfig.city = inferred.city;
    startConfig.region = startConfig.region || inferred.region || "";
    startConfig.country = startConfig.country || inferred.country || "";
  }
  applyBackdropStyle(startConfig.backdrop || "starry-ember");
  syncScopeButtons();
  renderInlineInterestsBar();
  const feedToggle = document.getElementById("toggle-local-feed");
  if (feedToggle) feedToggle.checked = startConfig.localFeedEnabled !== false;
  const cityInput = document.getElementById("weather-city-input");
  if (cityInput) cityInput.value = startConfig.city;
  const regionInput = document.getElementById("weather-region-input");
  if (regionInput) regionInput.value = startConfig.region || "";

  const forceTour = isTourHash(window.location.hash);
  if (forceTour || (!startConfig.welcomeCompleted && !startConfig.tourDismissedThisLaunch)) {
    await openWelcomeTour();
    stripTourHashFromLocation();
  } else if (window.location.hash === "#news-feeds") {
    document.getElementById("news-customize-btn")?.click();
  }
  await refreshBriefing(false);
}

function setupSearch() {
  const form = document.getElementById("startpage-form");
  const input = document.getElementById("search-input");
  const badgeBtn = document.getElementById("search-engine-badge");
  const menu = document.getElementById("search-engine-menu");

  const renderSearchMenu = async () => {
    if (!menu) return;
    const settings = await HomuraBridge.loadSettingsAsync();
    const curId = getSearchProvider(settings.updates?.defaultSearch).id;
    menu.replaceChildren();

    const buildGroup = (title, items) => {
      const grpTitle = document.createElement("div");
      grpTitle.className = "search-menu-group";
      grpTitle.textContent = title;
      menu.appendChild(grpTitle);
      for (const p of items) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "search-menu-item" + (p.id === curId ? " active" : "");
        const left = document.createElement("span");
        left.textContent = p.label;
        const tag = document.createElement("span");
        tag.className = "search-menu-tag";
        tag.textContent = p.badge;
        item.append(left, tag);
        item.addEventListener("click", async () => {
          const curSettings = await HomuraBridge.loadSettingsAsync();
          curSettings.updates.defaultSearch = p.id;
          HomuraBridge.saveSettings(curSettings);
          menu.classList.add("hidden");
          syncThemeAndSettings();
        });
        menu.appendChild(item);
      }
    };

    buildGroup("Recommended — Private & Anti-Tracking", SEARCH_PROVIDERS.filter((p) => p.tier === "private"));
    buildGroup("Classic Search Options", SEARCH_PROVIDERS.filter((p) => p.tier === "classic"));
  };

  badgeBtn?.addEventListener("click", async (ev) => {
    ev.stopPropagation();
    await renderSearchMenu();
    menu?.classList.toggle("hidden");
  });
  menu?.addEventListener("click", (ev) => ev.stopPropagation());
  document.addEventListener("click", () => menu?.classList.add("hidden"));

  form?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const raw = input.value.trim();
    if (!raw) return;

    if (/^https?:\/\//i.test(raw) || (/^[\w-]+\.[a-z]{2,}/i.test(raw) && !raw.includes(" "))) {
      const target = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      HomuraBridge.openRoute(target);
      return;
    }
    const settings = HomuraBridge.loadSettings();
    const engine = settings.updates?.defaultSearch || "Startpage";
    HomuraBridge.openRoute(buildSearchUrl(engine, raw));
  });
}

function setupEmberParticles() {
  const canvas = document.getElementById("ember-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const sparks = Array.from({ length: 16 }, (_, idx) => ({
    idx,
    x: Math.random(),
    y: Math.random(),
    speed: 0.0004 + Math.random() * 0.0007,
    radius: 0.8 + Math.random() * 1.3,
    phase: Math.random() * Math.PI * 2,
    sway: 0.00012 + Math.random() * 0.00022,
    alpha: 0.14 + Math.random() * 0.24,
  }));

  const resize = () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  };
  resize();
  window.addEventListener("resize", resize);

  let tick = 0;
  let rafId = 0;

  const isRunningAllowed = () =>
    !document.hidden &&
    particlesEnabled &&
    document.body.getAttribute("data-backdrop") !== "minimal" &&
    !reducedMotionQuery?.matches;

  const frame = () => {
    rafId = 0;
    if (!isRunningAllowed()) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    tick += 0.016;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const profile = currentSparkProfile || getSparkProfile(currentActiveTheme);
    const palette = profile.colors?.length ? profile.colors : ["234, 88, 42", "229, 154, 75", "194, 59, 78"];
    const speedScale = Number(profile.speedScale || 1);
    const swayScale = Number(profile.swayScale || 1);
    const isDrift = profile.direction === "drift";

    for (const s of sparks) {
      if (isDrift) {
        s.x += s.speed * speedScale * 0.55;
        s.y -= s.speed * speedScale * 0.42;
        s.y += Math.cos(tick + s.phase) * s.sway * swayScale * 0.5;
        if (s.x > 1.03) {
          s.x = -0.03;
          s.y = Math.random();
        } else if (s.y < -0.03) {
          s.y = 1.03;
        }
      } else {
        s.y -= s.speed * speedScale;
        s.x += Math.sin(tick + s.phase) * s.sway * swayScale;
        if (s.y < -0.03) {
          s.y = 1.03;
          s.x = Math.random();
        }
      }
      const rgb = palette[s.idx % palette.length];
      const tw = profile.twinkle ? 0.45 + 0.55 * Math.sin(tick * 2.2 + s.phase) : 1;
      ctx.beginPath();
      ctx.arc(s.x * canvas.width, s.y * canvas.height, s.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgb}, ${(s.alpha * tw).toFixed(3)})`;
      ctx.fill();
    }
    rafId = requestAnimationFrame(frame);
  };

  scheduleEmberFrame = () => {
    if (isRunningAllowed()) {
      if (!rafId) rafId = requestAnimationFrame(frame);
    } else {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  document.addEventListener("visibilitychange", scheduleEmberFrame);
  reducedMotionQuery?.addEventListener?.("change", scheduleEmberFrame);
  scheduleEmberFrame();
}

function bindActions() {
  document.querySelectorAll("[data-route]").forEach((btn) => {
    btn.addEventListener("click", () => HomuraBridge.openRoute(btn.dataset.route));
  });

  document.getElementById("open-burner-btn")?.addEventListener("click", () => {
    HomuraBridge.requestBurnerTab();
  });

  const extinguishBtn = document.getElementById("extinguish-btn");
  extinguishBtn?.addEventListener("click", () => {
    HomuraBridge.requestExtinguish();
    extinguishBtn.textContent = "Sweeping…";
    setTimeout(() => {
      extinguishBtn.textContent = "Free RAM";
      pollLiveGeckoMetrics();
    }, 900);
  });

  const weatherPop = document.getElementById("weather-popover");
  const customPop = document.getElementById("customize-popover");

  document.getElementById("weather-menu-btn")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    customPop?.classList.add("hidden");
    weatherPop?.classList.toggle("hidden");
  });
  document.getElementById("weather-loc-btn")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    customPop?.classList.add("hidden");
    weatherPop?.classList.toggle("hidden");
  });
  document.getElementById("customize-btn")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    weatherPop?.classList.add("hidden");
    customPop?.classList.toggle("hidden");
  });
  weatherPop?.addEventListener("click", (ev) => ev.stopPropagation());
  customPop?.addEventListener("click", (ev) => ev.stopPropagation());
  document.addEventListener("click", () => {
    weatherPop?.classList.add("hidden");
    customPop?.classList.add("hidden");
  });

  document.getElementById("weather-apply-btn")?.addEventListener("click", async () => {
    const city = document.getElementById("weather-city-input")?.value.trim();
    const region = document.getElementById("weather-region-input")?.value.trim() || "";
    if (!city) return;
    startConfig = await HomuraBridge.saveStartConfigAsync({
      city,
      region,
      lat: "",
      lon: "",
      localFeedEnabled: true,
    });
    weatherPop?.classList.add("hidden");
    await refreshBriefing(true);
  });

  document.getElementById("weather-pin-region-btn")?.addEventListener("click", async () => {
    const city = document.getElementById("weather-city-input")?.value.trim() || startConfig.city;
    const region = document.getElementById("weather-region-input")?.value.trim() || startConfig.region || "";
    if (!city) return;
    const existing = Array.isArray(startConfig.savedRegions) ? startConfig.savedRegions : [];
    if (!existing.some((r) => r.city.toLowerCase() === city.toLowerCase() && (r.region || "").toLowerCase() === region.toLowerCase())) {
      startConfig = await HomuraBridge.saveStartConfigAsync({
        savedRegions: [...existing, { city, region, country: startConfig.country || "" }],
      });
      renderLocalBriefing({ weather: null, articles: [], locationLabel: startConfig.city });
      await refreshBriefing(false);
    }
  });

  document.getElementById("weather-detect-btn")?.addEventListener("click", async () => {
    const detected = await HomuraBridge.detectCityAsync();
    const fallback = inferCityFromTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    const city = detected?.city || fallback.city;
    const region = detected?.region || fallback.region || "";
    const country = detected?.country || fallback.country || "";
    startConfig = await HomuraBridge.saveStartConfigAsync({
      city,
      region,
      country,
      lat: detected?.lat ?? "",
      lon: detected?.lon ?? "",
    });
    const ci = document.getElementById("weather-city-input");
    if (ci) ci.value = city;
    const ri = document.getElementById("weather-region-input");
    if (ri) ri.value = region;
    await refreshBriefing(true);
  });

  document.getElementById("weather-unit-btn")?.addEventListener("click", async () => {
    const nextUnit = startConfig.tempUnit === "F" ? "C" : "F";
    startConfig = await HomuraBridge.saveStartConfigAsync({ tempUnit: nextUnit });
    await refreshBriefing(false);
  });

  document.querySelectorAll("#news-scope-bar [data-news-scope]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const scope = btn.dataset.newsScope;
      startConfig.newsScope = scope;
      syncScopeButtons();
      startConfig = await HomuraBridge.saveStartConfigAsync({ newsScope: scope });
      syncScopeButtons();
      await refreshBriefing(true);
    });
  });

  document.getElementById("news-refresh-btn")?.addEventListener("click", () => refreshBriefing(true));

  // News Configuration & Filters Dialog
  const newsDialog = document.getElementById("news-config-dialog");
  const newsForm = document.getElementById("news-config-form");
  const renderNewsConfigChips = () => {
    const savedHost = document.getElementById("nc-saved-regions");
    if (savedHost) {
      savedHost.replaceChildren();
      (startConfig.savedRegions || []).forEach((item, idx) => {
        const chip = document.createElement("span");
        chip.className = "nc-chip";
        const lbl = document.createElement("span");
        lbl.textContent = item.region ? `${item.city}, ${item.region}` : item.city;
        const rm = document.createElement("button");
        rm.type = "button";
        rm.textContent = "×";
        rm.addEventListener("click", () => {
          startConfig.savedRegions = (startConfig.savedRegions || []).filter((_, i) => i !== idx);
          renderNewsConfigChips();
        });
        chip.append(lbl, rm);
        savedHost.appendChild(chip);
      });
    }

    const rssHost = document.getElementById("nc-rss-list");
    if (rssHost) {
      rssHost.replaceChildren();
      (startConfig.customFeeds || []).forEach((feed, idx) => {
        const chip = document.createElement("span");
        chip.className = "nc-chip";
        const lbl = document.createElement("span");
        lbl.textContent = feed.label || feed.url;
        lbl.title = feed.url;
        const rm = document.createElement("button");
        rm.type = "button";
        rm.textContent = "×";
        rm.addEventListener("click", () => {
          startConfig.customFeeds = (startConfig.customFeeds || []).filter((_, i) => i !== idx);
          renderNewsConfigChips();
        });
        chip.append(lbl, rm);
        rssHost.appendChild(chip);
      });
    }

    const muteHost = document.getElementById("nc-muted-list");
    if (muteHost) {
      muteHost.replaceChildren();
      const addChips = (arr, kind) => {
        (arr || []).forEach((val, idx) => {
          const chip = document.createElement("span");
          chip.className = "nc-chip";
          const lbl = document.createElement("span");
          lbl.textContent = `${kind}: ${val}`;
          const rm = document.createElement("button");
          rm.type = "button";
          rm.textContent = "×";
          rm.addEventListener("click", () => {
            if (kind === "Source") {
              startConfig.mutedSources = (startConfig.mutedSources || []).filter((_, i) => i !== idx);
            } else {
              startConfig.mutedKeywords = (startConfig.mutedKeywords || []).filter((_, i) => i !== idx);
            }
            renderNewsConfigChips();
          });
          chip.append(lbl, rm);
          muteHost.appendChild(chip);
        });
      };
      addChips(startConfig.mutedSources, "Source");
      addChips(startConfig.mutedKeywords, "Word");
    }

    const activeInterests = Array.isArray(startConfig.interests) ? startConfig.interests : [];
    const presetHost = document.getElementById("nc-interest-presets");
    if (presetHost) {
      presetHost.replaceChildren();
      for (const preset of INTEREST_PRESETS) {
        const isOn = activeInterests.some((i) => i.toLowerCase() === preset.toLowerCase());
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "nc-preset-pill" + (isOn ? " active" : "");
        btn.textContent = isOn ? `✓ ${preset}` : `+ ${preset}`;
        btn.addEventListener("click", () => {
          const cur = Array.isArray(startConfig.interests) ? startConfig.interests : [];
          if (isOn) {
            startConfig.interests = cur.filter((i) => i.toLowerCase() !== preset.toLowerCase());
          } else {
            startConfig.interests = [...cur, preset];
          }
          renderNewsConfigChips();
        });
        presetHost.appendChild(btn);
      }
    }

    const intHost = document.getElementById("nc-interests-list");
    if (intHost) {
      intHost.replaceChildren();
      activeInterests.forEach((val, idx) => {
        const chip = document.createElement("span");
        chip.className = "nc-chip";
        const lbl = document.createElement("span");
        lbl.textContent = val;
        const rm = document.createElement("button");
        rm.type = "button";
        rm.textContent = "×";
        rm.addEventListener("click", () => {
          startConfig.interests = (startConfig.interests || []).filter((_, i) => i !== idx);
          renderNewsConfigChips();
        });
        chip.append(lbl, rm);
        intHost.appendChild(chip);
      });
    }

    const srcHost = document.getElementById("nc-curated-sources");
    if (srcHost) {
      const selected = Array.isArray(startConfig.selectedSources) ? startConfig.selectedSources : [];
      srcHost.replaceChildren();
      for (const src of CURATED_NEWS_SOURCES) {
        const isOn = selected.includes(src.id);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "nc-preset-pill" + (isOn ? " active" : "");
        btn.textContent = isOn ? `✓ ${src.label}` : `+ ${src.label}`;
        btn.title = `${src.category} · ${src.siteHost}`;
        btn.dataset.curatedSource = src.id;
        btn.addEventListener("click", () => {
          const cur = Array.isArray(startConfig.selectedSources) ? startConfig.selectedSources : [];
          startConfig.selectedSources = isOn ? cur.filter((id) => id !== src.id) : [...cur, src.id];
          renderNewsConfigChips();
        });
        srcHost.appendChild(btn);
      }
    }
  };

  const openNewsSettingsDialog = () => {
    document.getElementById("nc-city-input").value = startConfig.city || "";
    document.getElementById("nc-region-input").value = startConfig.region || "";
    document.getElementById("nc-country-input").value = startConfig.country || "";
    document.getElementById("nc-scope-select").value = startConfig.newsScope || "blend";
    document.getElementById("nc-topic-select").value = startConfig.activeTopic || "local";
    document.getElementById("nc-custom-topic").value = startConfig.customTopicKeyword || "";
    const srcModeSel = document.getElementById("nc-source-mode");
    if (srcModeSel) srcModeSel.value = startConfig.sourceMode === "sources_only" ? "sources_only" : "blended";
    const srcStatus = document.getElementById("nc-source-status");
    if (srcStatus) srcStatus.textContent = "";
    document.getElementById("nc-layout-select").value = startConfig.newsLayout || "magazine";
    document.getElementById("nc-refresh-select").value = startConfig.refreshPolicy || "auto";
    document.getElementById("nc-thumbs-toggle").checked = startConfig.showThumbnails !== false;
    document.getElementById("nc-burner-toggle").checked = Boolean(startConfig.openInBurner);
    const autoLoadNc = document.getElementById("nc-autoload-toggle");
    if (autoLoadNc) autoLoadNc.checked = Boolean(startConfig.autoLoadMore);
    renderNewsConfigChips();
    newsDialog?.showModal();
  };

  document.getElementById("news-customize-btn")?.addEventListener("click", openNewsSettingsDialog);
  document.getElementById("customize-news-settings-btn")?.addEventListener("click", () => {
    customPop?.classList.add("hidden");
    openNewsSettingsDialog();
  });

  document.getElementById("news-inline-interest-cancel")?.addEventListener("click", () => {
    document.getElementById("news-inline-interest-form")?.classList.add("hidden");
  });
  document.getElementById("news-inline-interest-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const inp = document.getElementById("news-inline-interest-input");
    const val = inp?.value.trim() || "";
    if (!val) return;
    const cur = Array.isArray(startConfig.interests) ? startConfig.interests : [];
    const nextInterests = cur.some((i) => i.toLowerCase() === val.toLowerCase()) ? cur : [...cur, val];
    startConfig = await HomuraBridge.saveStartConfigAsync({
      interests: nextInterests,
      activeInterestFilter: val,
      networkConsentGiven: true,
    });
    if (inp) inp.value = "";
    document.getElementById("news-inline-interest-form")?.classList.add("hidden");
    renderActiveFilterChips();
    await refreshBriefing(true);
  });

  document.getElementById("nc-interest-add-btn")?.addEventListener("click", () => {
    const input = document.getElementById("nc-interest-input");
    const val = input?.value.trim() || "";
    if (!val) return;
    const cur = Array.isArray(startConfig.interests) ? startConfig.interests : [];
    if (!cur.some((i) => i.toLowerCase() === val.toLowerCase())) {
      startConfig.interests = [...cur, val];
    }
    if (input) input.value = "";
    renderNewsConfigChips();
  });

  const bindEnterAction = (inputId, btnId) => {
    document.getElementById(inputId)?.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        document.getElementById(btnId)?.click();
      }
    });
  };
  bindEnterAction("nc-interest-input", "nc-interest-add-btn");
  bindEnterAction("nc-rss-url", "nc-rss-add-btn");
  bindEnterAction("nc-rss-label", "nc-rss-add-btn");
  bindEnterAction("nc-mute-input", "nc-mute-kw-btn");

  document.getElementById("news-load-more-btn")?.addEventListener("click", () => loadMoreNewsStep());
  document.getElementById("news-autoload-toggle")?.addEventListener("change", async (ev) => {
    startConfig = await HomuraBridge.saveStartConfigAsync({ autoLoadMore: ev.target.checked });
    if (ev.target.checked) loadMoreNewsStep();
  });

  const loadMoreTarget = document.getElementById("news-load-more-wrap");
  if (loadMoreTarget && typeof IntersectionObserver === "function") {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && startConfig.autoLoadMore) {
          loadMoreNewsStep();
        }
      },
      { rootMargin: "160px" }
    );
    io.observe(loadMoreTarget);
  }

  document.getElementById("nc-close-btn")?.addEventListener("click", () => newsDialog?.close());
  document.getElementById("nc-detect-btn")?.addEventListener("click", async () => {
    const det = await HomuraBridge.detectCityAsync();
    const fb = inferCityFromTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    document.getElementById("nc-city-input").value = det?.city || fb.city;
    document.getElementById("nc-region-input").value = det?.region || fb.region || "";
    document.getElementById("nc-country-input").value = det?.country || fb.country || "";
  });

  document.getElementById("nc-pin-region-btn")?.addEventListener("click", () => {
    const city = document.getElementById("nc-city-input")?.value.trim();
    const region = document.getElementById("nc-region-input")?.value.trim() || "";
    const country = document.getElementById("nc-country-input")?.value.trim() || "";
    if (!city) return;
    const list = Array.isArray(startConfig.savedRegions) ? startConfig.savedRegions : [];
    startConfig.savedRegions = [...list, { city, region, country }];
    renderNewsConfigChips();
  });

  document.getElementById("nc-rss-add-btn")?.addEventListener("click", async () => {
    const urlInput = document.getElementById("nc-rss-url");
    const labelInput = document.getElementById("nc-rss-label");
    const addBtn = document.getElementById("nc-rss-add-btn");
    const statusEl = document.getElementById("nc-source-status");
    const rawUrl = urlInput?.value.trim() || "";
    if (!rawUrl) {
      if (statusEl) statusEl.textContent = "Enter an outlet name, site domain (e.g. bbc.com), or https:// RSS link.";
      return;
    }
    if (addBtn) addBtn.disabled = true;
    if (statusEl) statusEl.textContent = "Checking source or feed…";
    try {
      const discovered = await HomuraBridge.discoverNewsSourceAsync(rawUrl, labelInput?.value.trim() || "");
      if (!discovered?.ok) {
        if (statusEl) statusEl.textContent = discovered?.error || "Could not add that news source.";
        return;
      }
      const list = Array.isArray(startConfig.customFeeds) ? startConfig.customFeeds : [];
      if (!list.some((f) => String(f?.url || "").toLowerCase() === String(discovered.url).toLowerCase())) {
        startConfig.customFeeds = [
          ...list,
          { url: discovered.url, label: discovered.label, kind: discovered.kind },
        ];
      }
      if (urlInput) urlInput.value = "";
      if (labelInput) labelInput.value = "";
      if (statusEl) {
        statusEl.textContent =
          discovered.kind === "rss" && discovered.itemCount > 0
            ? `Added verified RSS source: ${discovered.label} (${discovered.itemCount} stories)`
            : `Added news outlet source: ${discovered.label}`;
      }
      renderNewsConfigChips();
    } finally {
      if (addBtn) addBtn.disabled = false;
    }
  });

  const addMuteItem = (kind) => {
    const input = document.getElementById("nc-mute-input");
    const val = input?.value.trim() || "";
    if (!val) return;
    if (kind === "source") {
      startConfig.mutedSources = [...(startConfig.mutedSources || []), val];
    } else {
      startConfig.mutedKeywords = [...(startConfig.mutedKeywords || []), val];
    }
    if (input) input.value = "";
    renderNewsConfigChips();
  };
  document.getElementById("nc-mute-src-btn")?.addEventListener("click", () => addMuteItem("source"));
  document.getElementById("nc-mute-kw-btn")?.addEventListener("click", () => addMuteItem("keyword"));

  newsForm?.addEventListener("submit", async () => {
    const nextCity = document.getElementById("nc-city-input")?.value.trim() || startConfig.city;
    const nextRegion = document.getElementById("nc-region-input")?.value.trim() || "";
    const nextCountry = document.getElementById("nc-country-input")?.value.trim() || "";
    const cityChanged = nextCity !== startConfig.city;
    startConfig = await HomuraBridge.saveStartConfigAsync({
      city: nextCity,
      region: nextRegion,
      country: nextCountry,
      lat: cityChanged ? "" : startConfig.lat,
      lon: cityChanged ? "" : startConfig.lon,
      newsScope: document.getElementById("nc-scope-select")?.value || "blend",
      activeTopic: document.getElementById("nc-topic-select")?.value || "local",
      customTopicKeyword: document.getElementById("nc-custom-topic")?.value.trim() || "",
      newsLayout: document.getElementById("nc-layout-select")?.value || "magazine",
      refreshPolicy: document.getElementById("nc-refresh-select")?.value || "auto",
      showThumbnails: Boolean(document.getElementById("nc-thumbs-toggle")?.checked),
      openInBurner: Boolean(document.getElementById("nc-burner-toggle")?.checked),
      autoLoadMore: Boolean(document.getElementById("nc-autoload-toggle")?.checked),
      savedRegions: startConfig.savedRegions || [],
      customFeeds: startConfig.customFeeds || [],
      selectedSources: startConfig.selectedSources || [],
      sourceMode: document.getElementById("nc-source-mode")?.value === "sources_only" ? "sources_only" : "blended",
      interests: startConfig.interests || [],
      mutedSources: startConfig.mutedSources || [],
      mutedKeywords: startConfig.mutedKeywords || [],
    });
    const ci = document.getElementById("weather-city-input");
    if (ci) ci.value = startConfig.city;
    const ri = document.getElementById("weather-region-input");
    if (ri) ri.value = startConfig.region || "";
    await refreshBriefing(true);
  });

  document.querySelectorAll("[data-backdrop-choice]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const style = btn.dataset.backdropChoice;
      applyBackdropStyle(style);
      startConfig = await HomuraBridge.saveStartConfigAsync({ backdrop: style });
    });
  });

  document.getElementById("toggle-local-feed")?.addEventListener("change", async (ev) => {
    const enabled = Boolean(ev.target.checked);
    startConfig = await HomuraBridge.saveStartConfigAsync({
      localFeedEnabled: enabled,
      ...(enabled ? { networkConsentGiven: true } : {}),
    });
    await refreshBriefing(enabled);
  });

  document.getElementById("tour-legal-btn")?.addEventListener("click", () => {
    HomuraBridge.openInternalTab("about:legal");
  });

  document.getElementById("replay-tour-btn")?.addEventListener("click", () => {
    customPop?.classList.add("hidden");
    openWelcomeTour();
  });

  // Welcome Tour bindings
  document.getElementById("welcome-back-btn")?.addEventListener("click", () => setTourStep(tourIndex - 1));
  document.getElementById("welcome-next-btn")?.addEventListener("click", () => setTourStep(tourIndex + 1));
  document.querySelectorAll("#welcome-step-dots [data-step-jump]").forEach((dot) => {
    dot.addEventListener("click", () => setTourStep(Number(dot.dataset.stepJump || 0)));
  });

  [
    "tour-update-mode",
    "tour-ram-badge",
    "tour-streaming-shield",
    "tour-restore-session",
    "tour-sleep-profile",
    "tour-anti-ai",
    "tour-strip-params",
    "tour-clean-prompts",
    "tour-history-enabled",
    "tour-clear-dl",
    "tour-tt-enabled",
    "tour-tt-date",
    "tour-tt-time",
    "tour-tt-clean",
    "tour-bookmarks-bar",
    "tour-dark-mode",
    "tour-dark-pdf",
    "tour-homepage-mode",
    "tour-homepage-url",
  ].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", () => saveTourSettingsDraft());
  });
  document.getElementById("tour-make-default-btn")?.addEventListener("click", async () => {
    const res = await HomuraBridge.setDefaultBrowserAsync();
    renderTourDefaultBrowserState(res);
  });
  document.getElementById("welcome-city-input")?.addEventListener("input", () => updateTourStageLiveBadges());

  document.getElementById("tour-import-auto-btn")?.addEventListener("click", async () => {
    const st = document.getElementById("tour-import-status");
    if (st) st.textContent = "Scanning local Chrome, Edge, Brave, Opera, Vivaldi & Gecko profiles…";
    const res = await HomuraBridge.importBrowserDataAsync({ kind: "autodetect" });
    if (st) {
      const c = res.counts || {};
      const total = res.importedCount || 0;
      const searchTotal = (c.searchHistory || 0) + (c.formData || 0);
      st.textContent = total > 0
        ? `Imported ${c.bookmarks || 0} bookmarks, ${c.passwords || 0} logins, ${searchTotal} searches (${res.sourcesDetected?.join(" · ") || "ready"}) cleanly!`
        : res.totalFound > 0
          ? "Your existing browser bookmarks, logins & searches are already in Homura."
          : "No local external browser profile found — import files anytime in Settings.";
    }
  });
  const tourImportFile = document.getElementById("tour-import-file");
  document.getElementById("tour-import-file-btn")?.addEventListener("click", () => tourImportFile?.click());
  tourImportFile?.addEventListener("change", async () => {
    const f = tourImportFile.files?.[0];
    if (!f) return;
    const res = await HomuraBridge.importBrowserDataAsync({ kind: "bookmarks_file", content: await f.text() });
    const st = document.getElementById("tour-import-status");
    if (st) st.textContent = `Imported ${res.importedCount || 0} bookmarks from ${f.name}.`;
  });

  document.getElementById("tour-ublock-toggle-btn")?.addEventListener("click", async () => {
    const btn = document.getElementById("tour-ublock-toggle-btn");
    const wantEnabled = btn?.dataset.enabled !== "true";
    if (btn) btn.disabled = true;
    const state = await HomuraBridge.setUblockEnabledAsync(wantEnabled);
    renderTourUblockState(state);
  });

  document.querySelectorAll("[data-welcome-backdrop]").forEach((btn) => {
    btn.addEventListener("click", () => applyBackdropStyle(btn.dataset.welcomeBackdrop));
  });

  document.getElementById("welcome-detect-btn")?.addEventListener("click", async () => {
    const detected = await HomuraBridge.detectCityAsync();
    const fallback = inferCityFromTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    const city = detected?.city || fallback.city;
    const region = detected?.region || fallback.region || "";
    const input = document.getElementById("welcome-city-input");
    if (input) input.value = city;
    const regInput = document.getElementById("welcome-region-input");
    if (regInput) regInput.value = region;
    startConfig = {
      ...startConfig,
      city,
      region,
      country: detected?.country || fallback.country || "",
      lat: detected?.lat ?? "",
      lon: detected?.lon ?? "",
    };
    updateTourStageLiveBadges();
  });

  const completeWelcome = async (applyChoices, dontShowAgain = false) => {
    HomuraBridge.setTourSpotlight(null);
    const shouldShowThanksPage = !startConfig?.thanksShown;
    const patch = {
      tourDismissedThisLaunch: true,
      welcomeCompleted: Boolean(dontShowAgain),
      thanksShown: true,
    };
    if (applyChoices) {
      saveTourSettingsDraft();
      patch.networkConsentGiven = true;
      const city = document.getElementById("welcome-city-input")?.value.trim();
      const region = document.getElementById("welcome-region-input")?.value.trim();
      const scope = document.getElementById("welcome-scope-select")?.value;
      const feed = document.getElementById("welcome-feed-toggle")?.checked;
      const unit = document.getElementById("welcome-unit-select")?.value;
      const style = document.body.getAttribute("data-backdrop") || "starry-ember";
      if (city && city !== startConfig.city) {
        patch.city = city;
        patch.lat = "";
        patch.lon = "";
      }
      if (region !== undefined) patch.region = region;
      if (scope) patch.newsScope = scope;
      patch.localFeedEnabled = Boolean(feed);
      patch.tempUnit = unit === "F" ? "F" : "C";
      patch.backdrop = style;
    }
    startConfig = await HomuraBridge.saveStartConfigAsync(patch);
    document.getElementById("welcome-modal")?.classList.add("hidden");
    if (shouldShowThanksPage) {
      HomuraBridge.openRoute("about:welcome");
      return;
    }
    const ci = document.getElementById("weather-city-input");
    if (ci) ci.value = startConfig.city;
    const ri = document.getElementById("weather-region-input");
    if (ri) ri.value = startConfig.region || "";
    const toggle = document.getElementById("toggle-local-feed");
    if (toggle) toggle.checked = startConfig.localFeedEnabled !== false;
    await refreshBriefing(true);
  };

  window.addEventListener("pagehide", () => HomuraBridge.setTourSpotlight(null));
  window.addEventListener("hashchange", async () => {
    if (isTourHash(window.location.hash)) {
      await openWelcomeTour();
      stripTourHashFromLocation();
    } else if (window.location.hash === "#news-feeds") {
      document.getElementById("news-customize-btn")?.click();
    }
  });
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) {
      HomuraBridge.setTourSpotlight(null);
      return;
    }
    if (startedHiddenForPreload && startConfigInitialized) {
      startedHiddenForPreload = false;
      const modalEl = document.getElementById("welcome-modal");
      if (modalEl && modalEl.classList.contains("hidden")) {
        const latest = await HomuraBridge.getStartConfigAsync();
        startConfig = latest;
        if (!latest.welcomeCompleted && !latest.tourDismissedThisLaunch) {
          await openWelcomeTour();
        }
      }
    }
    const modal = document.getElementById("welcome-modal");
    if (modal && !modal.classList.contains("hidden")) {
      HomuraBridge.setTourSpotlight(TOUR_STEPS[tourIndex]?.spotlight || null);
    }
  });

  document.getElementById("welcome-skip-btn")?.addEventListener("click", () => completeWelcome(false, false));
  document.getElementById("welcome-finish-btn")?.addEventListener("click", () => completeWelcome(true, false));
  document.getElementById("welcome-dont-show-btn")?.addEventListener("click", () => completeWelcome(false, true));

  // Shortcut Modal
  const dialog = document.getElementById("sigil-dialog");
  const cancelBtn = document.getElementById("sigil-cancel");
  const sigilForm = document.getElementById("sigil-form");
  cancelBtn?.addEventListener("click", () => dialog?.close());
  sigilForm?.addEventListener("submit", async () => {
    const title = document.getElementById("sigil-title").value.trim();
    const url = document.getElementById("sigil-url").value.trim();
    if (!title || !url) return;
    await HomuraBridge.addBookmarkAsync({
      id: `bm-${Date.now().toString(36)}`,
      title,
      url,
      glyph: title.slice(0, 2).toUpperCase(),
    });
    sigilForm.reset();
    renderBookmarks();
  });
}

HomuraBridge.subscribeUpdates((msg) => {
  if (msg.type === "theme-updated" || msg.type === "homura-theme-updated") {
    HomuraBridge.applyThemeVarsToDocument(
      msg.cssVars,
      msg.theme?.geometry?.density,
      typeof msg.atmosphericMenus === "boolean" ? msg.atmosphericMenus : null
    );
    if (msg.theme) applyBackdropScene(msg.theme);
    syncThemeAndSettings();
  }
  if (msg.type === "settings-updated" || msg.type === "homura-settings-updated") {
    syncThemeAndSettings();
  }
  if (msg.type === "homura-runtime-metrics") {
    const m = msg.metrics;
    if (!m) return;
    document.getElementById("hearth-total-ram").textContent = m.totalLabel;
    document.getElementById("hearth-ember-count").textContent = String(m.emberCount);
    document.getElementById("hearth-smolder-count").textContent = String(m.smolderCount);
    document.getElementById("hearth-ash-count").textContent = String(m.ashCount);
    document.getElementById("hearth-blocked-count").textContent = String(m.blockedCount);
  }
});

applyInitialThemeSync();
syncThemeAndSettings();
renderBookmarks();
setupSearch();
bindActions();
setupEmberParticles();
initStartConfigAndTour();
pollLiveGeckoMetrics();
setInterval(pollLiveGeckoMetrics, 2500);
