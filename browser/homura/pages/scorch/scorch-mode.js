import { HomuraBridge } from "../shared/homura-ui-bridge.js";
import { SEARCH_PROVIDERS } from "../../shared/startpage-core.mjs";

let activeSearchProvider = SEARCH_PROVIDERS[0];

function resolveSearchProvider(nameOrId) {
  const needle = String(nameOrId || "").trim().toLowerCase();
  return (
    SEARCH_PROVIDERS.find(
      (p) => p.id.toLowerCase() === needle || p.label.toLowerCase() === needle
    ) || SEARCH_PROVIDERS[0]
  );
}

function normalizeQueryOrUrl(raw) {
  const text = String(raw || "").trim();
  if (!text) return "";
  if (/^[a-zA-Z][a-zA-Z\d+.-]*:\/\/\S+$/.test(text)) return text;
  if (/^(about|chrome):/i.test(text)) return text;
  if (!/\s/.test(text) && /^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(text)) {
    return `https://${text}`;
  }
  return `${activeSearchProvider.searchUrl}${encodeURIComponent(text)}`;
}

async function initScorchPage() {
  const engineTag = document.getElementById("sm-engine-tag");
  const searchForm = document.getElementById("sm-search-form");
  const searchInput = document.getElementById("sm-search-input");
  const ublockPill = document.getElementById("sm-ublock-pill");
  const antiAiPill = document.getElementById("sm-anti-ai-pill");

  try {
    const [cfg, settings, ublock] = await Promise.all([
      HomuraBridge.getStartConfigAsync(),
      HomuraBridge.loadSettingsAsync(),
      HomuraBridge.getUblockStateAsync(),
    ]);
    activeSearchProvider = resolveSearchProvider(
      cfg?.searchEngine || settings?.updates?.defaultSearch || "Startpage"
    );
    if (engineTag) {
      engineTag.textContent = activeSearchProvider.label;
    }
    if (searchInput) {
      searchInput.placeholder = `Search with ${activeSearchProvider.label} in Scorch Mode or enter URL…`;
    }
    if (ublockPill) {
      const ubActive = Boolean(ublock?.enabled && ublock?.installed !== false);
      ublockPill.textContent = ubActive ? "uBlock Origin Active" : "uBlock Paused";
      ublockPill.classList.toggle("is-ok", ubActive);
    }
    if (antiAiPill) {
      const aiActive = settings?.privacy?.antiAiEnabled !== false;
      antiAiPill.textContent = aiActive ? "Anti-AI Active" : "Anti-AI Off";
      antiAiPill.classList.toggle("is-ok", aiActive);
    }
  } catch {
    if (engineTag) engineTag.textContent = activeSearchProvider.label;
  }

  searchForm?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const target = normalizeQueryOrUrl(searchInput?.value);
    if (target) {
      window.location.href = target;
    }
  });

  document.getElementById("sm-open-settings-btn")?.addEventListener("click", () => {
    HomuraBridge.openUrlAsync("about:settings");
  });
  document.getElementById("sm-open-legal-btn")?.addEventListener("click", () => {
    HomuraBridge.openUrlAsync("about:legal");
  });
}

document.addEventListener("DOMContentLoaded", initScorchPage);
