import { attributeProcessMemory, classifyRamHeatTier, formatMemoryLabel } from "/homura/shared/ram-core.mjs";
import { THERMAL_STATES, evaluateTabThermalState, isTabShielded, planExtinguishSweep } from "/homura/shared/thermal-core.mjs";
import { THEME_PRESETS, themeToCssVars } from "/homura/shared/theme-core.mjs";
import { buildPrePaintAntiAiCss, matchAntiAiRules, maybeRewriteGoogleClassicWebUrl, toggleBypassHost } from "/homura/shared/anti-ai-core.mjs";
import { HomuraBridge } from "/homura/pages/shared/homura-ui-bridge.js";

const ROUTES = {
  "about:newtab": "/homura/pages/newtab/nightfall-hearth.xhtml",
  "about:themeforge": "/homura/pages/themeforge/theme-forge.xhtml",
  "about:settings": "/homura/pages/settings/homura-settings.xhtml",
};

const LAB_SCENES = {
  google: {
    label: "Google Search",
    url: "https://www.google.com/search?q=what+is+gecko+browser+engine",
    aiHtml: `<div id="m-x-content" class="gemini-box" data-attrid="wa:/description"><strong>✨ Gemini AI Overview</strong><p>Auto-generated Gemini summary &amp; follow-up popup.</p></div>`,
    organicHtml: `<div class="search-result"><h3>Gecko (software) — Clean Web Result</h3><p>Open-source layout engine powering Homura.</p></div><div class="search-result"><h3>Startpage Private Search</h3><p>Default search engine in Homura with zero tracking.</p></div>`,
  },
  youtube: {
    label: "YouTube Watch",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    aiHtml: `<div class="gemini-box"><ytd-engagement-panel-section-list-renderer target-id="engagement-panel-ai-summary"><strong>✨ YouTube Ask AI &amp; Comment Topic Summary</strong><p>AI chat panel and generated comment digest.</p></ytd-engagement-panel-section-list-renderer></div>`,
    organicHtml: `<div class="search-result"><h3>1080p60 AV1 Hardware Stream Player</h3><p>Streaming Shield keeps playback buttery smooth without throttling.</p></div>`,
  },
  amazon: {
    label: "Amazon Product",
    url: "https://www.amazon.com/dp/B0EXAMPLE",
    aiHtml: `<div id="cr-product-insights-cards" class="gemini-box"><strong>✨ Amazon Rufus AI Assistant &amp; Review Summary</strong><p>Ask Rufus popup &amp; AI summary chips.</p></div>`,
    organicHtml: `<div class="search-result"><h3>Clean Product Specs &amp; Verified Customer Reviews</h3><p>Only genuine specs and user reviews displayed.</p></div>`,
  },
  reddit: {
    label: "Reddit Search",
    url: "https://www.reddit.com/search/?q=low+ram+browser",
    aiHtml: `<div data-testid="reddit-answers-card" class="gemini-box"><strong>✨ Reddit Answers AI Digest</strong><p>Auto-summarized Reddit AI box.</p></div>`,
    organicHtml: `<div class="search-result"><h3>r/browsers — Homura Thermal Lifecycle Discussion</h3><p>Direct human thread links without AI clutter.</p></div>`,
  },
};

const now = Date.now();
const tabs = [
  { id: "t1", title: "Nightfall Hearth", route: "about:newtab", bytes: 42 * 1024 * 1024, thermal: "ember", lastActiveAt: now, audioPlaying: false, videoPlaying: false, userShielded: false, burner: false },
  { id: "t2", title: "Twitch 1080p60 Stream", route: "demo:stream", bytes: 410 * 1024 * 1024, thermal: "ember", lastActiveAt: now - 300000, audioPlaying: true, videoPlaying: true, userShielded: false, burner: false },
  { id: "t3", title: "uBlock Lists", route: "https://github.com/gorhill/uBlock", bytes: 145 * 1024 * 1024, thermal: "smolder", lastActiveAt: now - 150000, audioPlaying: false, videoPlaying: false, userShielded: false, burner: false },
  { id: "t4", title: "Theme Forge", route: "about:themeforge", bytes: 58 * 1024 * 1024, thermal: "ember", lastActiveAt: now - 20000, audioPlaying: false, videoPlaying: false, userShielded: false, burner: false },
  { id: "t5", title: "Anti-AI Shield Lab", route: "demo:anti-ai", bytes: 120 * 1024 * 1024, thermal: "ember", lastActiveAt: now - 10000, audioPlaying: false, videoPlaying: false, userShielded: false, burner: false },
];

let activeTabId = "t1";
let activeLabScene = "google";
let verticalMode = false;
let blockedCount = 42;
let antiAiRules = null;
let contextTargetId = null;
let bypassHosts = [];

function getActiveTheme() {
  return HomuraBridge.loadTheme(THEME_PRESETS["dark-flames-night"]);
}

function applySavedTheme() {
  const t = getActiveTheme();
  HomuraBridge.applyThemeVarsToDocument(themeToCssVars(t), t.geometry?.density);
}

async function initRules() {
  const resp = await fetch("/homura/config/anti-ai-rules.json");
  antiAiRules = await resp.json();
}

function computeSnapshot() {
  const settings = HomuraBridge.loadSettings();
  const unitMode = settings.performance.ramBadgeUnitMode || "compact";
  const processes = tabs.map((t, i) => ({
    pid: 1000 + i,
    memoryBytes: t.thermal === "ash" ? 0 : t.bytes,
    tabIds: [t.id],
  }));
  const attr = attributeProcessMemory(
    tabs.map((t) => ({ id: t.id, discarded: t.thermal === "ash", thermalState: t.thermal })),
    processes
  );
  let totalBytes = 68 * 1024 * 1024;
  for (const t of tabs) {
    if (t.thermal !== "ash") totalBytes += t.bytes;
  }
  return {
    attr,
    unitMode,
    totalBytes,
    totalLabel: formatMemoryLabel(totalBytes, "explicit"),
  };
}

function showRamPopover(badgeEl, tab, info, shielded) {
  const pop = document.getElementById("ram-popover");
  const dom = formatMemoryLabel(info.breakdown.dom, "explicit");
  const js = formatMemoryLabel(info.breakdown.js, "explicit");
  const media = formatMemoryLabel(info.breakdown.media, "explicit");
  pop.replaceChildren();

  const titleEl = document.createElement("strong");
  titleEl.textContent = tab.title;
  const stateLine = document.createElement("div");
  stateLine.textContent = `State: ${tab.thermal.toUpperCase()}${shielded ? " · 🛡️ Shielded" : ""}`;
  const breakdownLine = document.createElement("div");
  breakdownLine.textContent = `DOM: ${dom} · JS: ${js} · Media: ${media}`;
  const pidHint = document.createElement("small");
  pidHint.style.color = "var(--homura-text-muted)";
  pidHint.textContent = `PID ${info.pid ?? "—"} · Click pill to sleep/wake`;

  pop.append(titleEl, stateLine, breakdownLine, pidHint);
  const rect = badgeEl.getBoundingClientRect();
  pop.style.left = `${Math.min(window.innerWidth - 246, rect.left)}px`;
  pop.style.top = `${rect.bottom + 6}px`;
  pop.classList.remove("hidden");
}

function hideRamPopover() {
  document.getElementById("ram-popover").classList.add("hidden");
}

function syncNavHighlights() {
  const active = tabs.find((t) => t.id === activeTabId);
  const route = active?.route || "";
  document.getElementById("nav-newtab")?.classList.toggle("is-active", route === "about:newtab");
  document.getElementById("nav-anti-ai-lab")?.classList.toggle("is-active", route === "demo:anti-ai");
  document.getElementById("nav-forge")?.classList.toggle("is-active", route === "about:themeforge");
  document.getElementById("nav-settings")?.classList.toggle("is-active", route === "about:settings");
  document.getElementById("vertical-toggle-btn")?.classList.toggle("is-active", verticalMode);

  const shieldPill = document.getElementById("shield-status-pill");
  if (shieldPill) {
    const activeUrl = route === "demo:anti-ai" ? LAB_SCENES[activeLabScene].url : route;
    let bypassed = false;
    if (/^https?:/i.test(activeUrl)) {
      try {
        const host = new URL(activeUrl).hostname.toLowerCase();
        bypassed = bypassHosts.includes(host);
      } catch {
        bypassed = false;
      }
    }
    shieldPill.dataset.bypassed = bypassed ? "true" : "false";
    shieldPill.textContent = bypassed ? "uBO ON · Anti-AI PAUSED" : "uBO + Anti-AI ON";
  }
}

function renderTabs() {
  const { attr, unitMode, totalBytes, totalLabel } = computeSnapshot();
  const container = document.getElementById("tabs-container");
  const sidebar = document.getElementById("vertical-sidebar");
  container.replaceChildren();
  sidebar.replaceChildren();

  let emberCount = 0;
  let smolderCount = 0;
  let ashCount = 0;

  for (const tab of tabs) {
    if (tab.thermal === "ember") emberCount++;
    else if (tab.thermal === "smolder") smolderCount++;
    else ashCount++;

    const info = attr.get(tab.id);
    const heat = classifyRamHeatTier(info.bytes, tab.thermal);
    const label = formatMemoryLabel(info.bytes, unitMode, info.shared);
    const shielded = isTabShielded({ ...tab, active: tab.id === activeTabId });

    const el = document.createElement("div");
    el.className = `sim-tab ${tab.id === activeTabId ? "active" : ""}`;
    el.dataset.thermal = tab.thermal;
    if (tab.burner) el.dataset.burner = "true";

    if (tab.route.startsWith("about:")) {
      const fav = document.createElement("img");
      fav.className = "tab-favicon";
      fav.src = "/branding/default32.png";
      fav.alt = "";
      el.appendChild(fav);
    }

    const titleSpan = document.createElement("span");
    titleSpan.textContent = `${tab.burner ? "🔥 " : ""}${tab.audioPlaying ? "🔊 " : ""}${tab.userShielded ? "🛡️ " : ""}${tab.title}`;

    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "homura-tab-ram-badge";
    badge.dataset.heat = heat;
    badge.textContent = label;
    badge.addEventListener("mouseenter", () => showRamPopover(badge, tab, info, shielded));
    badge.addEventListener("mouseleave", hideRamPopover);
    badge.addEventListener("click", (ev) => {
      ev.stopPropagation();
      hideRamPopover();
      if (tab.id === activeTabId) return;
      tab.thermal = tab.thermal === "ash" ? "ember" : "ash";
      tab.lastActiveAt = Date.now();
      renderTabs();
    });

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "tab-close";
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      closeTab(tab.id);
    });

    el.append(titleSpan, badge, closeBtn);
    el.addEventListener("click", () => {
      activeTabId = tab.id;
      tab.thermal = "ember";
      tab.lastActiveAt = Date.now();
      loadActiveTab();
    });

    el.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      contextTargetId = tab.id;
      const menu = document.getElementById("tab-context-menu");
      menu.style.left = `${ev.clientX}px`;
      menu.style.top = `${ev.clientY}px`;
      menu.classList.remove("hidden");
    });

    if (verticalMode) sidebar.appendChild(el);
    else container.appendChild(el);
  }

  sidebar.classList.toggle("hidden", !verticalMode);
  const totalRamEl = document.getElementById("sim-total-ram");
  totalRamEl.textContent = totalLabel;
  totalRamEl.dataset.heat = classifyRamHeatTier(totalBytes, "ember");

  syncNavHighlights();

  const frame = document.getElementById("sim-frame");
  frame.contentWindow?.postMessage(
    {
      type: "homura-runtime-metrics",
      metrics: { totalLabel, emberCount, smolderCount, ashCount, blockedCount },
    },
    "*"
  );
}

function closeTab(tabId) {
  if (tabs.length <= 1) return;
  const idx = tabs.findIndex((t) => t.id === tabId);
  if (idx === -1) return;
  tabs.splice(idx, 1);
  if (activeTabId === tabId) activeTabId = tabs[Math.max(0, idx - 1)].id;
  loadActiveTab();
}

function renderAntiAiLab() {
  const settings = HomuraBridge.loadSettings();
  const pane = document.getElementById("anti-ai-lab-pane");
  const scene = LAB_SCENES[activeLabScene];
  const rewritten = maybeRewriteGoogleClassicWebUrl(scene.url, {
    enabled: settings.privacy.antiAiEnabled,
    googleClassicWebUdm14: settings.privacy.antiAiGoogleClassicUdm14,
  });

  const matched = antiAiRules
    ? matchAntiAiRules(scene.url, antiAiRules, {
        enabled: settings.privacy.antiAiEnabled,
        googleGeminiStrip: settings.privacy.antiAiGoogleGeminiStrip,
        socialAndVideoStrip: settings.privacy.antiAiSocialVideoStrip,
        bypassHosts,
      })
    : [];

  const prePaintCss = buildPrePaintAntiAiCss(matched);
  const stripped = matched.length > 0;

  const tabButtons = Object.entries(LAB_SCENES)
    .map(
      ([k, val]) =>
        `<button type="button" class="chip-btn ${k === activeLabScene ? "is-active" : ""}" data-lab-scene="${k}">${val.label}</button>`
    )
    .join("");

  pane.innerHTML = `
    <div class="demo-banner">
      <div>
        <strong>Anti-AI Shield Multi-Site Test Lab — ${scene.label}</strong><br/>
        <small>URL: <code>${rewritten || scene.url}</code> | Matched Rules: ${matched.length} | AI Markup Stripped: <strong>${stripped ? "YES (0ms pre-paint)" : "NO (Disabled)"}</strong></small>
      </div>
      <button type="button" id="toggle-anti-ai-demo" class="mini-flame-btn">
        ${settings.privacy.antiAiEnabled ? "Disable Anti-AI to Compare" : "Enable Anti-AI Shield"}
      </button>
    </div>
    <div class="lab-tabs">${tabButtons}</div>
    ${stripped ? "" : scene.aiHtml}
    ${scene.organicHtml}
    <pre class="lab-css-preview">Pre-paint CSS generated by anti-ai-core.mjs:\n${prePaintCss || "(Bypassed / Disabled)"}</pre>
  `;

  pane.querySelectorAll("[data-lab-scene]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeLabScene = btn.dataset.labScene;
      renderAntiAiLab();
      syncNavHighlights();
    });
  });

  document.getElementById("toggle-anti-ai-demo")?.addEventListener("click", () => {
    const cur = HomuraBridge.loadSettings();
    cur.privacy.antiAiEnabled = !cur.privacy.antiAiEnabled;
    if (cur.privacy.antiAiEnabled) blockedCount += 3;
    HomuraBridge.saveSettings(cur);
    renderAntiAiLab();
  });
}

function renderStreamDemo() {
  const pane = document.getElementById("stream-demo-pane");
  pane.innerHTML = `
    <div class="demo-banner">
      <div>
        <strong>Streaming Shield Live Demo — Twitch 1080p60 AV1</strong><br/>
        <small>Hardware D3D11/AV1 decode active. Protected from Smolder &amp; Ash even when you click <strong>Extinguish</strong> or <strong>Idle +2m</strong>.</small>
      </div>
      <button type="button" id="launch-pip-btn" class="mini-flame-btn">Pop Out Picture-in-Picture</button>
    </div>
    <div class="pip-video stream-demo-stage">
      <div class="pip-pulse"></div>
      <strong>1080p60 Video Stream Playing</strong>
      <small>Try clicking "Idle +2m" or "Extinguish" in the top bar: background non-streaming tabs sleep while this stream stays at full Ember power.</small>
    </div>
  `;
  document.getElementById("launch-pip-btn")?.addEventListener("click", () => {
    document.getElementById("pip-window").classList.remove("hidden");
  });
}

function syncBookmarkStar() {
  const active = tabs.find((t) => t.id === activeTabId);
  const starBtn = document.getElementById("sim-bookmark-star");
  if (!starBtn || !active) return;
  const list = HomuraBridge.loadBookmarks();
  const isPinned = list.some((b) => b.url === active.route);
  starBtn.textContent = isPinned ? "★" : "☆";
  starBtn.dataset.pinned = isPinned ? "true" : "false";
}

function toggleActiveBookmark() {
  const active = tabs.find((t) => t.id === activeTabId);
  if (!active || active.route.startsWith("about:")) return;
  const list = HomuraBridge.loadBookmarks();
  const exists = list.some((b) => b.url === active.route);
  const updated = exists
    ? list.filter((b) => b.url !== active.route)
    : [...list, { id: `bm-${Date.now().toString(36)}`, title: active.title, url: active.route, glyph: active.title.slice(0, 2).toUpperCase() }];
  HomuraBridge.saveBookmarks(updated);
  syncBookmarkStar();
  renderBookmarksDrawer();
}

function renderBookmarksDrawer() {
  const listEl = document.getElementById("bookmarks-drawer-list");
  const filterVal = (document.getElementById("bookmarks-filter")?.value || "").trim().toLowerCase();
  if (!listEl) return;
  const items = HomuraBridge.loadBookmarks().filter(
    (b) => !filterVal || b.title.toLowerCase().includes(filterVal) || b.url.toLowerCase().includes(filterVal)
  );
  listEl.replaceChildren();

  if (items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "bm-empty";
    empty.textContent = filterVal
      ? "No saved bookmarks match your filter."
      : "No bookmarks pinned yet. Click ☆ on any site to save it here.";
    listEl.appendChild(empty);
    return;
  }

  for (const bm of items) {
    const row = document.createElement("div");
    row.className = "bm-row";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "bm-open";
    openBtn.title = bm.url;

    const nameEl = document.createElement("span");
    nameEl.className = "bm-name";
    nameEl.textContent = bm.title;

    const urlEl = document.createElement("span");
    urlEl.className = "bm-url";
    urlEl.textContent = bm.url;

    openBtn.append(nameEl, urlEl);
    openBtn.addEventListener("click", () => {
      document.getElementById("bookmarks-popover").classList.add("hidden");
      navigateActive(bm.url);
    });

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "bm-remove";
    removeBtn.title = "Remove bookmark";
    removeBtn.textContent = "×";
    removeBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const updated = HomuraBridge.loadBookmarks().filter((item) => item.id !== bm.id);
      HomuraBridge.saveBookmarks(updated);
      syncBookmarkStar();
      renderBookmarksDrawer();
    });

    row.append(openBtn, removeBtn);
    listEl.appendChild(row);
  }
}

function renderShieldPopover() {
  const settings = HomuraBridge.loadSettings();
  const active = tabs.find((t) => t.id === activeTabId);
  const activeUrl = active?.route === "demo:anti-ai" ? LAB_SCENES[activeLabScene].url : active?.route || "";
  let host = "(Internal Page)";
  let isBypassed = false;
  try {
    if (/^https?:/i.test(activeUrl)) {
      host = new URL(activeUrl).hostname.toLowerCase();
      isBypassed = bypassHosts.includes(host);
    }
  } catch {
    host = "(Internal Page)";
  }
  const body = document.getElementById("shield-popover-body");
  body.replaceChildren();

  const row1 = document.createElement("div");
  row1.className = "download-row";
  const row1Top = document.createElement("span");
  row1Top.textContent = `Site: ${host}`;
  const row1Sub = document.createElement("small");
  row1Sub.textContent = "uBlock Badware/Popup Lists + Quad9 DoH";
  row1.append(row1Top, row1Sub);

  const row2 = document.createElement("div");
  row2.className = "download-row";
  const row2Top = document.createElement("span");
  row2Top.textContent = `AI & Trackers Blocked: ${blockedCount}`;
  const row2Sub = document.createElement("small");
  row2Sub.textContent = `WebNN Locked: ${settings.privacy.antiAiBlockWebNN ? "YES" : "NO"}`;
  row2.append(row2Top, row2Sub);

  body.append(row1, row2);

  if (/^https?:/i.test(activeUrl)) {
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.id = "pop-toggle-bypass-btn";
    toggleBtn.className = "mini-flame-btn";
    toggleBtn.textContent = isBypassed ? "Resume Anti-AI on this site" : "Pause Anti-AI on this site";
    toggleBtn.addEventListener("click", () => {
      const res = toggleBypassHost(bypassHosts, activeUrl);
      bypassHosts = res.bypassHosts;
      renderShieldPopover();
      syncNavHighlights();
      if (active?.route === "demo:anti-ai") renderAntiAiLab();
    });
    body.appendChild(toggleBtn);
  }
}

function buildFallbackTabDoc(route) {
  const vars = themeToCssVars(getActiveTheme());
  const bg = vars["--homura-bg-void"];
  const surface = vars["--homura-bg-surface"];
  const border = vars["--homura-border-subtle"];
  const fg = vars["--homura-text-primary"];
  const muted = vars["--homura-text-muted"];
  const accent = vars["--homura-flame-secondary"];
  const font = vars["--homura-font-ui"];
  const mono = vars["--homura-font-mono"];
  const safeRoute = route.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!DOCTYPE html>
<html>
<body style="margin:0;min-height:100vh;background:${bg};color:${fg};font-family:${font};padding:40px;">
  <div style="max-width:640px;padding:24px 28px;border-radius:12px;background:${surface};border:1px solid ${border};">
    <h2 style="margin:0 0 10px;color:${accent};">Homura Tab</h2>
    <p style="margin:0 0 8px;">Target: <code style="font-family:${mono};color:${accent};">${safeRoute}</code></p>
    <p style="margin:0;color:${muted};">Bookmark-only navigation · Zero browsing history recorded.</p>
  </div>
</body>
</html>`;
}

function loadActiveTab() {
  const active = tabs.find((t) => t.id === activeTabId) || tabs[0];
  document.getElementById("sim-urlbar").value = active.route;
  syncBookmarkStar();
  const frame = document.getElementById("sim-frame");
  const lab = document.getElementById("anti-ai-lab-pane");
  const stream = document.getElementById("stream-demo-pane");

  frame.classList.add("hidden");
  lab.classList.add("hidden");
  stream.classList.add("hidden");

  if (active.route === "demo:anti-ai") {
    lab.classList.remove("hidden");
    renderAntiAiLab();
  } else if (active.route === "demo:stream") {
    stream.classList.remove("hidden");
    renderStreamDemo();
  } else if (ROUTES[active.route]) {
    frame.classList.remove("hidden");
    frame.src = ROUTES[active.route];
  } else {
    frame.classList.remove("hidden");
    frame.srcdoc = buildFallbackTabDoc(active.route);
  }
  renderTabs();
}

function navigateActive(route) {
  const active = tabs.find((t) => t.id === activeTabId);
  if (!active) return;
  active.route = route;
  if (route === "about:themeforge") active.title = "Theme Forge";
  else if (route === "about:settings") active.title = "Settings";
  else if (route === "about:newtab") active.title = "Nightfall Hearth";
  else if (route === "demo:anti-ai") active.title = "Anti-AI Shield Lab";
  else if (route === "demo:stream") active.title = "Twitch 1080p60 Stream";
  else active.title = route.replace(/^https?:\/\//, "").slice(0, 26);
  loadActiveTab();
}

function setupUrlBarAutocomplete() {
  const input = document.getElementById("sim-urlbar");
  const drop = document.getElementById("urlbar-autocomplete");
  const form = document.getElementById("sim-urlbar-form");

  const showSuggestions = () => {
    const q = input.value.trim().toLowerCase();
    const bookmarks = HomuraBridge.loadBookmarks();
    const builtIns = [
      { title: "Nightfall Hearth", url: "about:newtab", tag: "Internal" },
      { title: "Homura Theme Forge", url: "about:themeforge", tag: "Internal" },
      { title: "Homura Settings", url: "about:settings", tag: "Internal" },
      { title: "Anti-AI Shield Test Lab", url: "demo:anti-ai", tag: "Demo" },
    ];
    const pool = [
      ...bookmarks.map((b) => ({ title: b.title, url: b.url, tag: "Bookmark" })),
      ...builtIns,
    ].filter((item) => !q || item.title.toLowerCase().includes(q) || item.url.toLowerCase().includes(q));

    if (pool.length === 0) {
      drop.classList.add("hidden");
      return;
    }
    drop.replaceChildren();
    for (const item of pool.slice(0, 6)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ac-item";

      const left = document.createElement("span");
      left.textContent = `${item.title} `;
      const urlSmall = document.createElement("small");
      urlSmall.style.color = "var(--homura-text-muted)";
      urlSmall.textContent = item.url;
      left.appendChild(urlSmall);

      const tag = document.createElement("span");
      tag.className = "ac-tag";
      tag.textContent = item.tag;

      btn.append(left, tag);
      btn.addEventListener("mousedown", (ev) => {
        ev.preventDefault();
        drop.classList.add("hidden");
        navigateActive(item.url);
      });
      drop.appendChild(btn);
    }
    drop.classList.remove("hidden");
  };

  input.addEventListener("focus", showSuggestions);
  input.addEventListener("input", showSuggestions);
  input.addEventListener("blur", () => setTimeout(() => drop.classList.add("hidden"), 120));

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    drop.classList.add("hidden");
    const raw = input.value.trim();
    if (!raw) return;
    if (ROUTES[raw] || raw.startsWith("demo:") || /^https?:\/\//i.test(raw)) {
      navigateActive(raw);
    } else if (/^[\w-]+\.[a-z]{2,}/i.test(raw) && !raw.includes(" ")) {
      navigateActive(`https://${raw}`);
    } else {
      navigateActive(`https://www.startpage.com/do/search?query=${encodeURIComponent(raw)}`);
    }
  });
}

document.getElementById("nav-crest-btn").addEventListener("click", () => navigateActive("about:newtab"));
document.getElementById("nav-newtab").addEventListener("click", () => navigateActive("about:newtab"));
document.getElementById("nav-bookmarks-btn").addEventListener("click", (ev) => {
  ev.stopPropagation();
  renderBookmarksDrawer();
  document.getElementById("bookmarks-popover").classList.toggle("hidden");
  document.getElementById("downloads-popover").classList.add("hidden");
  document.getElementById("shield-popover").classList.add("hidden");
});
document.getElementById("drawer-pin-btn").addEventListener("click", toggleActiveBookmark);
document.getElementById("close-bookmarks-btn").addEventListener("click", () => {
  document.getElementById("bookmarks-popover").classList.add("hidden");
});
document.getElementById("bookmarks-filter").addEventListener("input", renderBookmarksDrawer);
document.getElementById("bookmarks-popover").addEventListener("click", (ev) => ev.stopPropagation());

document.getElementById("shield-status-pill").addEventListener("click", (ev) => {
  ev.stopPropagation();
  renderShieldPopover();
  document.getElementById("shield-popover").classList.toggle("hidden");
  document.getElementById("downloads-popover").classList.add("hidden");
  document.getElementById("bookmarks-popover").classList.add("hidden");
});
document.getElementById("close-shield-btn").addEventListener("click", () => {
  document.getElementById("shield-popover").classList.add("hidden");
});
document.getElementById("shield-popover").addEventListener("click", (ev) => ev.stopPropagation());

document.getElementById("sim-bookmark-star").addEventListener("click", toggleActiveBookmark);

document.getElementById("nav-anti-ai-lab").addEventListener("click", () => navigateActive("demo:anti-ai"));
document.getElementById("nav-forge").addEventListener("click", () => navigateActive("about:themeforge"));
document.getElementById("nav-settings").addEventListener("click", () => navigateActive("about:settings"));

document.getElementById("nav-downloads-btn").addEventListener("click", (ev) => {
  ev.stopPropagation();
  document.getElementById("downloads-popover").classList.toggle("hidden");
  document.getElementById("bookmarks-popover").classList.add("hidden");
  document.getElementById("shield-popover").classList.add("hidden");
});
document.getElementById("clear-downloads-btn").addEventListener("click", () => {
  document.getElementById("downloads-popover").classList.add("hidden");
});
document.getElementById("close-pip-btn").addEventListener("click", () => {
  document.getElementById("pip-window").classList.add("hidden");
});

document.getElementById("new-tab-btn").addEventListener("click", () => {
  const id = `t-${Date.now().toString(36)}`;
  tabs.push({ id, title: "Nightfall Hearth", route: "about:newtab", bytes: 38 * 1024 * 1024, thermal: "ember", lastActiveAt: Date.now(), audioPlaying: false, videoPlaying: false, userShielded: false, burner: false });
  activeTabId = id;
  loadActiveTab();
});

document.getElementById("new-burner-btn").addEventListener("click", () => {
  const id = `b-${Date.now().toString(36)}`;
  tabs.push({ id, title: "Burner Tab (Incinerates on Close)", route: "demo:anti-ai", bytes: 64 * 1024 * 1024, thermal: "ember", lastActiveAt: Date.now(), audioPlaying: false, videoPlaying: false, userShielded: false, burner: true });
  activeTabId = id;
  loadActiveTab();
});

document.getElementById("vertical-toggle-btn").addEventListener("click", () => {
  verticalMode = !verticalMode;
  renderTabs();
});

document.getElementById("sim-idle-btn").addEventListener("click", () => {
  const nowTs = Date.now();
  const settings = HomuraBridge.loadSettings();
  const cfg = {
    smolderAfterMs: (settings.performance.smolderMinutes || 2) * 60_000,
    ashAfterMs: (settings.performance.ashMinutes || 10) * 60_000,
    streamingShield: settings.performance.streamingShield,
  };
  for (const t of tabs) {
    if (t.id === activeTabId) continue;
    t.lastActiveAt -= 2 * 60_000;
    t.thermal = evaluateTabThermalState(
      {
        active: false,
        discarded: t.thermal === "ash",
        lastActiveAt: t.lastActiveAt,
        audioPlaying: t.audioPlaying,
        videoPlaying: t.videoPlaying,
        userShielded: t.userShielded,
      },
      nowTs,
      cfg
    );
  }
  renderTabs();
});

document.getElementById("sim-extinguish-btn").addEventListener("click", () => {
  const plan = planExtinguishSweep(
    tabs.map((t) => ({ ...t, active: t.id === activeTabId, discarded: t.thermal === "ash", memoryBytes: t.bytes }))
  );
  for (const id of plan.toAsh) {
    const t = tabs.find((x) => x.id === id);
    if (t) t.thermal = THERMAL_STATES.ASH;
  }
  for (const id of plan.toSmolder) {
    const t = tabs.find((x) => x.id === id);
    if (t) t.thermal = THERMAL_STATES.SMOLDER;
  }
  renderTabs();
});

document.querySelectorAll("#tab-context-menu [data-ctx]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = tabs.find((t) => t.id === contextTargetId);
    document.getElementById("tab-context-menu").classList.add("hidden");
    if (!target) return;
    if (btn.dataset.ctx === "sleep" && target.id !== activeTabId) {
      target.thermal = target.thermal === "ash" ? "ember" : "ash";
    } else if (btn.dataset.ctx === "shield") {
      target.userShielded = !target.userShielded;
      if (target.userShielded) target.thermal = "ember";
    } else if (btn.dataset.ctx === "burner") {
      const id = `b-${Date.now().toString(36)}`;
      tabs.push({ ...target, id, title: `Burner: ${target.title}`, burner: true, thermal: "ember", lastActiveAt: Date.now() });
      activeTabId = id;
      loadActiveTab();
      return;
    } else if (btn.dataset.ctx === "close") {
      closeTab(target.id);
      return;
    }
    renderTabs();
  });
});

document.addEventListener("click", () => {
  document.getElementById("tab-context-menu").classList.add("hidden");
  document.getElementById("downloads-popover").classList.add("hidden");
  document.getElementById("bookmarks-popover").classList.add("hidden");
  document.getElementById("shield-popover").classList.add("hidden");
});

window.addEventListener("message", (ev) => {
  if (ev.data?.type === "homura-theme-updated") {
    HomuraBridge.applyThemeVarsToDocument(ev.data.cssVars, ev.data.theme?.geometry?.density);
  } else if (ev.data?.type === "homura-navigate" && ev.data.url) {
    navigateActive(ev.data.url);
  } else if (ev.data?.type === "homura-open-burner") {
    document.getElementById("new-burner-btn").click();
  } else if (ev.data?.type === "homura-extinguish-ram") {
    document.getElementById("sim-extinguish-btn").click();
  } else if (ev.data?.type === "homura-settings-updated") {
    renderTabs();
  }
});

applySavedTheme();
setupUrlBarAutocomplete();
await initRules();
loadActiveTab();
