import { HomuraBridge } from "../shared/homura-ui-bridge.js";
import { THEME_PRESETS, themeToCssVars } from "../../shared/theme-core.mjs";
import {
  formatWaybackTimestamp,
  normalizeDateStr,
  normalizeTimeStr,
  parseTimeTravelFallbackUrl,
} from "../../shared/time-travel-core.mjs";

const fallbackPreset = THEME_PRESETS["dark-flames-night"];
HomuraBridge.initLiveThemeSync(fallbackPreset, themeToCssVars);

const data = parseTimeTravelFallbackUrl(window.location.href) || {
  originalUrl: "",
  targetDate: "2012-06-15",
  targetTime: "12:00",
  closestUrl: "",
  closestLabel: "",
  earliestUrl: "",
  earliestLabel: "",
  reason: "not_archived",
};

document.getElementById("tt-site-url").textContent = data.originalUrl || "Unknown URL";
document.getElementById("tt-target-dt").textContent = `${data.targetDate || "2012-06-15"} · ${data.targetTime || "12:00"}`;

const dateInput = document.getElementById("tt-date-input");
const timeInput = document.getElementById("tt-time-input");
if (dateInput) dateInput.value = normalizeDateStr(data.targetDate);
if (timeInput) timeInput.value = normalizeTimeStr(data.targetTime);

const closestLabel = document.getElementById("tt-closest-label");
const closestBtn = document.getElementById("tt-closest-btn");
if (data.closestUrl) {
  closestLabel.textContent = `Closest capture found: ${data.closestLabel || data.closestTs}`;
  closestBtn.disabled = false;
  closestBtn.addEventListener("click", () => {
    HomuraBridge.timeTravelNavigateAsync({
      originalUrl: data.originalUrl,
      archiveUrl: data.closestUrl,
      timestamp: data.closestTs,
    });
  });
} else {
  closestLabel.textContent = "No nearby snapshot reported by the archive index.";
}

const earliestLabel = document.getElementById("tt-earliest-label");
const earliestBtn = document.getElementById("tt-earliest-btn");
if (data.earliestUrl) {
  earliestLabel.textContent = `Earliest capture recorded: ${data.earliestLabel || data.earliestTs}`;
  earliestBtn.disabled = false;
  earliestBtn.addEventListener("click", () => {
    HomuraBridge.timeTravelNavigateAsync({
      originalUrl: data.originalUrl,
      archiveUrl: data.earliestUrl,
      timestamp: data.earliestTs,
    });
  });
} else {
  earliestLabel.textContent = "No historical captures exist in Wayback Machine for this exact URL.";
}

document.getElementById("tt-custom-form")?.addEventListener("submit", (ev) => {
  ev.preventDefault();
  if (!data.originalUrl) return;
  const d = normalizeDateStr(dateInput?.value);
  const t = normalizeTimeStr(timeInput?.value);
  HomuraBridge.timeTravelNavigateAsync({
    originalUrl: data.originalUrl,
    targetDate: d,
    targetTime: t,
    timestamp: formatWaybackTimestamp(d, t),
  });
});

document.getElementById("tt-live-btn")?.addEventListener("click", () => {
  if (!data.originalUrl) return;
  HomuraBridge.timeTravelBypassAndLoadAsync(data.originalUrl);
});

document.getElementById("tt-disable-btn")?.addEventListener("click", async () => {
  await HomuraBridge.setTimeTravelStateAsync({ enabled: false });
  if (data.originalUrl) {
    window.location.href = data.originalUrl;
  } else {
    window.location.href = "about:newtab";
  }
});
