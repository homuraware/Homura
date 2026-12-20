import { HomuraBridge } from "../shared/homura-ui-bridge.js";
import { THEME_PRESETS, themeToCssVars } from "../../shared/theme-core.mjs";
import { mountEmberFlightWidget } from "../../shared/ember-flight.mjs";

function safeStorageGet(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    return val === null ? fallback : val;
  } catch {
    return fallback;
  }
}

const syncTheme = HomuraBridge.loadTheme(THEME_PRESETS["dark-flames-night"]);
HomuraBridge.applyThemeVarsToDocument(themeToCssVars(syncTheme), syncTheme.geometry?.density);

const stage = document.getElementById("ember-arcade-stage");
const widget = mountEmberFlightWidget(stage, {
  bestScore: Number(safeStorageGet("homura.arcade.bestScore", "0")) || 0,
  sfxEnabled: safeStorageGet("homura.arcade.sfxEnabled", "true") !== "false",
  onBestScore: (bestScore) => HomuraBridge.saveArcadeStateAsync({ bestScore }),
  onSfxToggle: (sfxEnabled) => HomuraBridge.saveArcadeStateAsync({ sfxEnabled }),
});

document.getElementById("back-newtab-btn")?.addEventListener("click", () => {
  HomuraBridge.openRoute("about:newtab");
});

(async () => {
  const theme = await HomuraBridge.loadThemeAsync(THEME_PRESETS["dark-flames-night"]);
  HomuraBridge.applyThemeVarsToDocument(themeToCssVars(theme), theme.geometry?.density);
  const arcadeState = await HomuraBridge.getArcadeStateAsync();
  widget?.syncPrefs(arcadeState);
})();
