import { HomuraBridge } from "../shared/homura-ui-bridge.js";
import { THEME_PRESETS, themeToCssVars } from "../../shared/theme-core.mjs";

const MOCK_TABS = {
  start: {
    url: "homura://start · History Disabled",
    desc: "Nightfall Hearth loads locally in milliseconds with city weather, private search, and regional headlines — zero remote telemetry.",
  },
  video: {
    url: "www.youtube.com/watch · Gemini & Ask Stripped · Streaming Shield Active",
    desc: "Hardware video decode + Streaming Shield keep high-FPS 4K video and live calls active while background idle tabs fall asleep.",
  },
  search: {
    url: "www.google.com/search?q=privacy&udm=14 · AI Overviews Collapsed (0px gap)",
    desc: "Anti-AI Shield strips Google Gemini summary cards cleanly with zero blank whitespace, backed by pre-armed uBlock Origin filters.",
  },
  sleep: {
    url: "workspace://work · Tab Hibernated cleanly down to 0 MB",
    desc: "Switch between General, Work, Media, and Research workspaces anytime to freeze entire background tab groups to 0 MB.",
  },
};

const STEPPER_CONTENT = [
  {
    tag: "DAY-1 MIGRATION",
    title: "Move your favorites locally in one click.",
    body: "No cloud sync, no login walls, and zero data leaves your drive. Pull Chrome, Edge, or Brave bookmarks straight into Homura's clean Bookmarks Hub.",
    chips: ["Chrome / Edge Auto-Scan", "HTML Export Import", "+ Add Any Folder"],
    route: "about:settings",
    cta: "Open Importer in Settings →",
  },
  {
    tag: "PRIVATE SEARCH & NEWS",
    title: "Search privately and blend local + regional feeds.",
    body: "Choose Startpage, DuckDuckGo, Qwant, Brave Search, or AI-stripped Google Classic, and tailor city, province, and national news with zero sponsored tiles.",
    chips: ["Startpage Recommended", "City + Province News", "0 Sponsored Ads"],
    route: "about:newtab",
    cta: "Configure on Start Page →",
  },
  {
    tag: "THEME FORGE",
    title: "Re-skin chrome & flame heat in real time.",
    body: "Pick Dark Flames at Night, Blood Moon Gothic, Obsidian Blue Flame, or customize every accent pixel live without altering websites you visit.",
    chips: ["6 Hand-Crafted Presets", "JSON Import / Export", "Windows Mica Glass"],
    route: "about:addons#themeforge",
    cta: "Launch Theme Forge →",
  },
];

function hydrateIcons() {
  if (HomuraBridge.hasGeckoHost()) {
    const iconLink = document.querySelector('link[rel="icon"]');
    if (iconLink) iconLink.href = "chrome://branding/content/favicon.ico";
    document.querySelectorAll("[data-homura-icon]").forEach((img) => {
      img.src = `chrome://branding/content/${img.dataset.homuraIcon}`;
    });
  }
}

async function hydrateLiveRuntime() {
  try {
    const [theme, settings, ublock, metrics] = await Promise.all([
      HomuraBridge.loadThemeAsync(THEME_PRESETS["dark-flames-night"]),
      HomuraBridge.loadSettingsAsync(),
      HomuraBridge.getUblockStateAsync(),
      HomuraBridge.getMetricsAsync(),
    ]);
    if (theme) {
      HomuraBridge.applyThemeVarsToDocument(themeToCssVars(theme), theme.geometry?.density);
    }
    const ramEl = document.getElementById("hw-live-ram");
    const tabsEl = document.getElementById("hw-live-tabs");
    if (ramEl && metrics?.totalLabel) {
      ramEl.textContent = metrics.totalLabel;
    }
    if (tabsEl && metrics) {
      tabsEl.textContent = `${metrics.emberCount || 1} active · ${metrics.ashCount || 0} sleeping`;
    }
    const searchEl = document.getElementById("hw-live-search");
    if (searchEl) {
      searchEl.textContent = settings?.updates?.defaultSearch || "Startpage";
    }
    const histEl = document.getElementById("hw-live-history");
    if (histEl) {
      histEl.textContent = settings?.privacy?.historyEnabled ? "Opted In (Active)" : "Off by Default";
    }
    const ublockEl = document.getElementById("hw-live-ublock");
    if (ublockEl) {
      ublockEl.textContent = ublock?.installed
        ? ublock.enabled
          ? `uBlock ON v${ublock.version || "1.77"}`
          : "uBlock Paused"
        : "Anti-AI Shield ON";
    }
  } catch {
    // Graceful fallback outside full host container
  }
}

function bindMockTabs() {
  const tabs = Array.from(document.querySelectorAll(".hw-mock-tab"));
  const urlEl = document.getElementById("hw-mock-url");
  const descEl = document.getElementById("hw-mock-tab-desc");
  tabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.mockTab;
      const meta = MOCK_TABS[key];
      if (!meta) return;
      tabs.forEach((t) => t.classList.toggle("active", t === btn));
      if (urlEl) urlEl.textContent = meta.url;
      if (descEl) descEl.textContent = meta.desc;
    });
  });
}

function bindStepper() {
  const stepBtns = Array.from(document.querySelectorAll(".hw-step-num"));
  const tagEl = document.getElementById("hw-step-tag");
  const titleEl = document.getElementById("hw-step-title");
  const bodyEl = document.getElementById("hw-step-body");
  const chipsEl = document.getElementById("hw-step-chips");
  const ctaEl = document.getElementById("hw-step-cta");

  stepBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Math.max(0, Math.min(STEPPER_CONTENT.length - 1, Number(btn.dataset.hwStep || 0)));
      const item = STEPPER_CONTENT[idx];
      stepBtns.forEach((b, i) => b.classList.toggle("active", i === idx));
      if (tagEl) tagEl.textContent = item.tag;
      if (titleEl) titleEl.textContent = item.title;
      if (bodyEl) bodyEl.textContent = item.body;
      if (ctaEl) {
        ctaEl.textContent = item.cta;
        ctaEl.dataset.openRoute = item.route;
      }
      if (chipsEl) {
        chipsEl.replaceChildren();
        for (const ch of item.chips) {
          const span = document.createElement("span");
          span.textContent = ch;
          chipsEl.appendChild(span);
        }
      }
    });
  });
}

async function triggerAutoImport() {
  const st = document.getElementById("hw-import-status");
  if (st) st.textContent = "Scanning local Chrome, Edge, Brave & Gecko profiles…";
  const res = await HomuraBridge.importBrowserDataAsync({ kind: "autodetect" });
  if (st) {
    const c = res.counts || {};
    const total = res.importedCount || 0;
    st.textContent =
      total > 0
        ? `Imported ${c.bookmarks || 0} bookmarks, ${c.passwords || 0} logins (${res.sourcesDetected?.join(", ") || "ready"}) cleanly!`
        : res.totalFound > 0
          ? "Your existing browser bookmarks & logins are already synced cleanly!"
          : "No external browser profile found — import files anytime in Settings.";
  }
}

async function replayTour() {
  await HomuraBridge.saveStartConfigAsync({
    welcomeCompleted: false,
    tourDismissedThisLaunch: false,
  });
  HomuraBridge.openRoute("about:newtab#tour");
}

function bindActions() {
  document.querySelectorAll("[data-open-route]").forEach((el) => {
    el.addEventListener("click", () => {
      const route = el.dataset.openRoute;
      if (route) HomuraBridge.openRoute(route);
    });
  });

  document.getElementById("hw-auto-import-btn")?.addEventListener("click", triggerAutoImport);
  document.getElementById("hw-footer-import-btn")?.addEventListener("click", triggerAutoImport);
  document.getElementById("hw-replay-tour-nav")?.addEventListener("click", replayTour);
  document.getElementById("hw-footer-tour-btn")?.addEventListener("click", replayTour);
}

hydrateIcons();
hydrateLiveRuntime();
bindMockTabs();
bindStepper();
bindActions();
