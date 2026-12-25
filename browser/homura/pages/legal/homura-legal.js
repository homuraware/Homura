import { HomuraBridge } from "../shared/homura-ui-bridge.js";
import { THEME_PRESETS, themeToCssVars } from "../../shared/theme-core.mjs";
import { HOMURA_VERSION } from "../../shared/updater-core.mjs";

function hydrateBrandingAndTheme() {
  if (HomuraBridge.hasGeckoHost()) {
    const fav = document.querySelector('link[rel="icon"]');
    if (fav) fav.href = "chrome://branding/content/favicon.ico";
    document.querySelectorAll("[data-homura-icon]").forEach((img) => {
      img.src = `chrome://branding/content/${img.dataset.homuraIcon}`;
    });
  }
  const badge = document.getElementById("hl-version-badge");
  if (badge) badge.textContent = `Homura ${HOMURA_VERSION}`;

  HomuraBridge.initLiveThemeSync(THEME_PRESETS["dark-flames-night"], themeToCssVars);
}

function bindTabs() {
  const tabs = Array.from(document.querySelectorAll("[data-hl-tab]"));
  const panels = Array.from(document.querySelectorAll(".hl-panel"));
  const activate = (id) => {
    const clean = panels.some((p) => p.id === `hl-panel-${id}`) ? id : "privacy";
    tabs.forEach((t) => t.classList.toggle("active", t.dataset.hlTab === clean));
    panels.forEach((p) => p.classList.toggle("active", p.id === `hl-panel-${clean}`));
  };
  tabs.forEach((btn) => btn.addEventListener("click", () => activate(btn.dataset.hlTab)));
  const hashTab = (window.location.hash || "").replace(/^#/, "");
  if (hashTab) activate(hashTab);
}

async function initConsentControl() {
  const toggle = document.getElementById("hl-toggle-local-feed");
  const statusEl = document.getElementById("hl-consent-status");
  if (!toggle || !statusEl) return;

  const cfg = await HomuraBridge.getStartConfigAsync();
  const isFeedOn = Boolean(cfg.networkConsentGiven && cfg.localFeedEnabled !== false);
  toggle.checked = isFeedOn;
  statusEl.textContent = !cfg.networkConsentGiven
    ? "First-run consent pending: 0 weather or news RSS requests have been sent."
    : isFeedOn
      ? "Enabled: Start Page fetches city weather (Open-Meteo) & regional RSS with credentials omitted."
      : "Disabled: Start Page remains strictly offline with 0 weather or RSS requests.";

  toggle.addEventListener("change", async () => {
    const next = Boolean(toggle.checked);
    await HomuraBridge.saveStartConfigAsync({
      networkConsentGiven: true,
      localFeedEnabled: next,
    });
    statusEl.textContent = next
      ? "Enabled: Start Page fetches city weather (Open-Meteo) & regional RSS with credentials omitted."
      : "Disabled: Start Page remains strictly offline with 0 weather or RSS requests.";
  });
}

function bindRoutes() {
  document.querySelectorAll("[data-hl-route]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const route = btn.dataset.hlRoute;
      if (route) HomuraBridge.openInternalTab(route);
    });
  });
}

hydrateBrandingAndTheme();
bindTabs();
initConsentControl();
bindRoutes();
