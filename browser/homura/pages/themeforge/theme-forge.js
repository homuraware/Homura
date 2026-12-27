import { HomuraBridge } from "../shared/homura-ui-bridge.js";
import {
  BAR_STYLE_OPTIONS,
  CHROME_GLITTER_OPTIONS,
  SCENE_STYLES,
  TAB_STYLE_OPTIONS,
  THEME_PRESETS,
  URLBAR_STYLE_OPTIONS,
  WALLPAPER_FIT_OPTIONS,
  resolveSceneStyle,
  sanitizeTheme,
  themeToCssVars,
} from "../../shared/theme-core.mjs";
import { getSparkProfile, mountSceneIntoSvg } from "../../shared/backdrop-scenes.mjs";

const COLOR_LABELS = [
  ["bgVoid", "Twilight Void"],
  ["bgSurface", "Chrome Surface"],
  ["bgElevated", "Elevated Panel"],
  ["tabActiveBg", "Active Tab"],
  ["flamePrimary", "Flame Primary"],
  ["flameSecondary", "Ember Glow"],
  ["flameCrimson", "Crimson Accent"],
  ["borderSubtle", "Hairline Border"],
  ["textPrimary", "Text Primary"],
  ["textMuted", "Text Muted"],
  ["ramCool", "RAM Cool"],
  ["ramWarm", "RAM Warm"],
  ["ramHot", "RAM Hot"],
  ["ramAsh", "RAM Ash (0M)"],
];

const PRESET_TAGLINES = {
  "dark-flames-night": "Twilight Indigo · Coral · Amber",
  "blood-moon-gothic": "Velvet Wine · Electric Rose",
  "cinder-ash": "Warm Slate · Tangerine · Gold",
  "obsidian-frost": "Aurora Sapphire · Cyan · Orchid",
  "neon-ember-arcade": "Synth Violet · Arcade Flame",
  "sunset-phoenix": "Golden Hour · Berry · Phoenix",
  "celestial-quartz": "Obsidian Black · Emerald · Sapphire · Purple",
  "midnight-cosmos": "Pitch Black · Moving Cosmos Starfield",
};

const IS_EMBEDDED_ADDONS = new URLSearchParams(window.location.search).get("embedded") === "addons";

if (IS_EMBEDDED_ADDONS) {
  document.documentElement.setAttribute("data-homura-embedded", "true");
}

function notifyEmbeddedHeight() {
  if (!IS_EMBEDDED_ADDONS || window.parent === window) return;
  const layout = document.querySelector(".forge-layout");
  if (!layout) return;
  const height = Math.max(760, Math.ceil(layout.getBoundingClientRect().height + 12));
  window.parent.postMessage(JSON.stringify({ type: "homura-themeforge-height", height }), "*");
}

let currentTheme = sanitizeTheme(HomuraBridge.loadTheme(THEME_PRESETS["dark-flames-night"]));
let schedule = HomuraBridge.loadSchedule();
let savedThemes = [];
let particlesEnabled = true;
let activeBackdropMode = "starry-ember";
let currentSparkProfile = getSparkProfile(currentTheme);
let scheduleEmberFrame = null;

function setStatus(message) {
  const el = document.getElementById("forge-status");
  if (el) el.textContent = message;
}

function applyBackdropScene(theme) {
  const resolved = sanitizeTheme(theme || currentTheme);
  const scene = resolveSceneStyle(resolved);
  document.body.setAttribute("data-theme-scene", scene);
  document.body.setAttribute("data-backdrop", activeBackdropMode || "starry-ember");
  document.body.toggleAttribute("data-has-custom-image", Boolean(resolved.gradient?.newTabImage));

  const svg = document.querySelector(".backdrop-svg");
  if (svg && !resolved.gradient?.newTabImage) {
    const key = [
      scene,
      activeBackdropMode,
      resolved.gradient?.enabled !== false ? "g1" : "g0",
      resolved.gradient?.start || "",
      resolved.gradient?.mid || "",
      resolved.gradient?.end || "",
      resolved.colors?.bgVoid || "",
      resolved.colors?.bgSurface || "",
      resolved.colors?.flamePrimary || "",
      resolved.colors?.flameSecondary || "",
      resolved.colors?.flameCrimson || "",
      resolved.colors?.textPrimary || "",
      resolved.geometry?.glowIntensity ?? "",
    ].join("|");
    if (svg.dataset.sceneKey !== key) {
      mountSceneIntoSvg(svg, document, resolved, {
        idPrefix: "tf-",
        backdropMode: activeBackdropMode,
      });
      svg.dataset.sceneKey = key;
    }
  }

  currentSparkProfile = getSparkProfile(resolved);
  if (typeof scheduleEmberFrame === "function") {
    scheduleEmberFrame();
  }
}

function updateChromePreviewStrip() {
  const strip = document.getElementById("chrome-preview-strip");
  if (!strip) return;
  strip.dataset.barStyle = currentTheme.geometry.barStyle || "obsidian-glass";
  strip.dataset.tabStyle = currentTheme.geometry.tabStyle || "attached-glow";
  strip.dataset.urlbarStyle = currentTheme.geometry.urlbarStyle || "pill-glass";
}

function updateWallpaperPreviews() {
  const setPreview = (elId, imgUrl, fallbackLabel) => {
    const el = document.getElementById(elId);
    if (!el) return;
    if (imgUrl) {
      el.classList.add("has-image");
      el.style.backgroundImage = `url("${imgUrl}")`;
    } else {
      el.classList.remove("has-image");
      el.style.backgroundImage = "none";
      const sp = el.querySelector("span");
      if (sp) sp.textContent = fallbackLabel;
    }
  };
  setPreview("newtab-image-preview", currentTheme.gradient.newTabImage, "Scene");
  setPreview("chrome-image-preview", currentTheme.gradient.chromeImage, "None");
}

function applyAndPersist() {
  currentTheme = sanitizeTheme(currentTheme);
  const vars = themeToCssVars(currentTheme);
  HomuraBridge.saveTheme(currentTheme, vars);
  applyBackdropScene(currentTheme);
  updateChromePreviewStrip();
  updateWallpaperPreviews();
  notifyEmbeddedHeight();
}

function renderPresets() {
  const grid = document.getElementById("preset-grid");
  grid.replaceChildren();

  const activePill = document.getElementById("active-theme-pill");
  if (activePill) {
    activePill.textContent = THEME_PRESETS[currentTheme.id]?.name || currentTheme.name || "Custom Theme";
  }

  for (const preset of Object.values(THEME_PRESETS)) {
    const isActive = currentTheme.id === preset.id;
    const card = document.createElement("button");
    card.type = "button";
    card.className = `preset-card ${isActive ? "active" : ""}`;
    card.style.setProperty("--preset-accent", preset.colors.flamePrimary);

    const bar = document.createElement("div");
    bar.className = "preset-bar";
    bar.style.background = `linear-gradient(90deg, ${preset.gradient.start}, ${preset.gradient.mid} 55%, ${preset.gradient.end})`;

    const titleRow = document.createElement("div");
    titleRow.className = "preset-title-row";
    const titleEl = document.createElement("strong");
    titleEl.textContent = preset.name;
    titleRow.appendChild(titleEl);

    if (isActive) {
      const badge = document.createElement("span");
      badge.className = "preset-active-badge";
      badge.textContent = "Active";
      titleRow.appendChild(badge);
    }

    const tagline = document.createElement("span");
    tagline.className = "preset-tagline";
    tagline.textContent = PRESET_TAGLINES[preset.id] || "Custom theme";

    const strip = document.createElement("div");
    strip.className = "swatch-strip";
    for (const hex of [
      preset.colors.bgVoid,
      preset.colors.bgElevated,
      preset.colors.flamePrimary,
      preset.colors.flameSecondary,
    ]) {
      const sw = document.createElement("span");
      sw.className = "swatch";
      sw.style.background = hex;
      strip.appendChild(sw);
    }

    card.append(bar, titleRow, tagline, strip);
    card.addEventListener("click", () => {
      currentTheme = sanitizeTheme(structuredClone(preset));
      applyAndPersist();
      syncFormValues();
      setStatus(`Applied "${preset.name}".`);
    });
    grid.appendChild(card);
  }
}

function renderSavedThemes() {
  const wrap = document.getElementById("saved-themes-wrap");
  const grid = document.getElementById("saved-themes-grid");
  if (!wrap || !grid) return;

  if (!Array.isArray(savedThemes) || savedThemes.length === 0) {
    wrap.classList.add("hidden");
    grid.replaceChildren();
    return;
  }

  wrap.classList.remove("hidden");
  grid.replaceChildren();
  for (const item of savedThemes) {
    const cleanItem = sanitizeTheme(item);
    const card = document.createElement("div");
    card.className = `saved-theme-card ${currentTheme.id === cleanItem.id ? "active" : ""}`;

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "saved-theme-apply";
    const strong = document.createElement("strong");
    strong.textContent = cleanItem.name || "Custom Theme";
    const sub = document.createElement("span");
    const sceneLabel = SCENE_STYLES.find((s) => s.id === resolveSceneStyle(cleanItem))?.label || "Custom";
    sub.textContent = cleanItem.gradient?.newTabImage ? "Custom Wallpaper" : sceneLabel;
    applyBtn.append(strong, sub);
    applyBtn.addEventListener("click", () => {
      currentTheme = sanitizeTheme(structuredClone(cleanItem));
      applyAndPersist();
      syncFormValues();
      setStatus(`Applied saved theme "${cleanItem.name}".`);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "saved-theme-delete";
    delBtn.title = "Delete saved theme";
    delBtn.textContent = "×";
    delBtn.addEventListener("click", async () => {
      savedThemes = await HomuraBridge.deleteSavedThemeAsync(cleanItem.id);
      renderSavedThemes();
      setStatus(`Deleted saved theme "${cleanItem.name}".`);
    });

    card.append(applyBtn, delBtn);
    grid.appendChild(card);
  }
}

function renderStyleChips() {
  const buildChips = (containerId, options, currentVal, onSelect) => {
    const host = document.getElementById(containerId);
    if (!host) return;
    host.replaceChildren();
    for (const opt of options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `style-chip ${currentVal === opt.id ? "active" : ""}`;
      btn.textContent = opt.label;
      btn.addEventListener("click", () => {
        markCustomIfPreset();
        onSelect(opt.id);
        applyAndPersist();
        syncFormValues();
      });
      host.appendChild(btn);
    }
  };

  buildChips("bar-style-group", BAR_STYLE_OPTIONS, currentTheme.geometry.barStyle, (val) => {
    currentTheme.geometry.barStyle = val;
    setStatus(`Top bar style changed to "${val}".`);
  });
  buildChips("tab-style-group", TAB_STYLE_OPTIONS, currentTheme.geometry.tabStyle, (val) => {
    currentTheme.geometry.tabStyle = val;
    setStatus(`Tab shape changed to "${val}".`);
  });
  buildChips("urlbar-style-group", URLBAR_STYLE_OPTIONS, currentTheme.geometry.urlbarStyle, (val) => {
    currentTheme.geometry.urlbarStyle = val;
    setStatus(`Address bar style changed to "${val}".`);
  });

  document.querySelectorAll("[data-density-opt]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.densityOpt === currentTheme.geometry.density);
  });
}

function markCustomIfPreset() {
  currentTheme.sceneStyle = resolveSceneStyle(currentTheme);
  if (THEME_PRESETS[currentTheme.id]) {
    currentTheme.id = "custom-theme";
    currentTheme.name = "Custom Homura Theme";
  }
}

function renderColorPickers() {
  const container = document.getElementById("color-controls");
  container.replaceChildren();
  for (const [key, label] of COLOR_LABELS) {
    const wrap = document.createElement("label");
    wrap.className = "color-item";

    const labelGroup = document.createElement("span");
    labelGroup.className = "color-label-group";
    const span = document.createElement("span");
    span.className = "color-name";
    span.textContent = label;
    const hexSpan = document.createElement("span");
    hexSpan.className = "color-hex";
    hexSpan.dataset.hexKey = key;
    hexSpan.textContent = currentTheme.colors[key];
    labelGroup.append(span, hexSpan);

    const input = document.createElement("input");
    input.type = "color";
    input.dataset.colorKey = key;
    input.value = currentTheme.colors[key];
    input.addEventListener("input", () => {
      markCustomIfPreset();
      currentTheme.colors[key] = input.value;
      hexSpan.textContent = input.value;
      const pill = document.getElementById("active-theme-pill");
      if (pill) pill.textContent = currentTheme.name || "Custom Theme";
      applyAndPersist();
      setStatus(`Updated ${label} to ${input.value.toUpperCase()}.`);
    });
    wrap.append(labelGroup, input);
    container.appendChild(wrap);
  }
}

function syncFormValues() {
  renderPresets();
  renderSavedThemes();
  renderStyleChips();
  updateChromePreviewStrip();
  updateWallpaperPreviews();

  document.querySelectorAll("[data-color-key]").forEach((el) => {
    el.value = currentTheme.colors[el.dataset.colorKey];
  });
  document.querySelectorAll("[data-hex-key]").forEach((el) => {
    el.textContent = currentTheme.colors[el.dataset.hexKey];
  });

  document.getElementById("grad-enabled").checked = currentTheme.gradient.enabled;
  document.getElementById("grad-angle").value = currentTheme.gradient.angleDeg;
  document.getElementById("grad-angle-val").textContent = currentTheme.gradient.angleDeg;
  document.getElementById("grad-start").value = currentTheme.gradient.start;
  document.getElementById("grad-mid").value = currentTheme.gradient.mid;
  document.getElementById("grad-end").value = currentTheme.gradient.end;
  document.getElementById("chrome-image").value = currentTheme.gradient.chromeImage;
  document.getElementById("newtab-image").value = currentTheme.gradient.newTabImage;
  document.getElementById("newtab-fit").value = currentTheme.gradient.newTabImageFit || "cover";
  document.getElementById("newtab-scrim").value = currentTheme.gradient.newTabScrimPct ?? 48;
  document.getElementById("newtab-scrim-val").textContent = String(currentTheme.gradient.newTabScrimPct ?? 48);
  const chromeOpPct = Math.round((currentTheme.gradient.chromeImageOpacity ?? 0.48) * 100);
  document.getElementById("chrome-image-opacity").value = chromeOpPct;
  document.getElementById("chrome-opacity-val").textContent = String(chromeOpPct);

  document.getElementById("geo-radius").value = currentTheme.geometry.radiusPx;
  document.getElementById("radius-val").textContent = currentTheme.geometry.radiusPx;
  document.getElementById("geo-tabheight").value = currentTheme.geometry.tabHeightPx;
  document.getElementById("tabheight-val").textContent = currentTheme.geometry.tabHeightPx;
  const glowPct = Math.round(currentTheme.geometry.glowIntensity * 100);
  document.getElementById("geo-glow").value = glowPct;
  document.getElementById("glow-val").textContent = glowPct;
  document.getElementById("eff-blur").value = currentTheme.effects.chromeBlurPx;
  document.getElementById("blur-val").textContent = currentTheme.effects.chromeBlurPx;
  document.getElementById("eff-mica").checked = currentTheme.effects.windowsMica;
  document.getElementById("eff-particles").checked = currentTheme.effects.emberParticles;
  const sceneSel = document.getElementById("scene-style");
  if (sceneSel) sceneSel.value = resolveSceneStyle(currentTheme);
  const glitterSel = document.getElementById("chrome-glitter");
  if (glitterSel) glitterSel.value = currentTheme.effects?.chromeGlitter || "auto";
  document.getElementById("ui-font").value = currentTheme.typography.uiFont;

  document.getElementById("sched-enabled").checked = schedule.enabled;
  document.getElementById("sched-day").value = schedule.dayThemeId;
  document.getElementById("sched-night").value = schedule.nightThemeId;
  document.getElementById("sched-day-hr").value = schedule.dayStartHour;
  document.getElementById("sched-night-hr").value = schedule.nightStartHour;
}

async function readImageFileAsDataUrl(file) {
  const isPreserveRaw =
    file.type === "image/gif" || file.type === "image/svg+xml" || file.size <= 350 * 1024;
  const rawDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("File read failed"));
    reader.readAsDataURL(file);
  });
  if (isPreserveRaw) return rawDataUrl;

  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = rawDataUrl;
    });
    const maxEdge = 1920;
    const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(1, Math.round((img.width || 1) * scale));
    const h = Math.max(1, Math.round((img.height || 1) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    const webp = canvas.toDataURL("image/webp", 0.84);
    if (webp.startsWith("data:image/webp")) return webp;
    return canvas.toDataURL("image/jpeg", 0.85);
  } catch {
    return rawDataUrl;
  }
}

function setupEmberParticles() {
  const canvas = document.getElementById("ember-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const sparks = Array.from({ length: 14 }, (_, idx) => ({
    idx,
    x: Math.random(),
    y: Math.random(),
    speed: 0.00038 + Math.random() * 0.00065,
    radius: 0.8 + Math.random() * 1.2,
    phase: Math.random() * Math.PI * 2,
    sway: 0.00012 + Math.random() * 0.00022,
    alpha: 0.14 + Math.random() * 0.22,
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
    currentTheme.effects?.emberParticles !== false &&
    activeBackdropMode !== "minimal" &&
    !reducedMotionQuery?.matches;

  const frame = () => {
    rafId = 0;
    if (!isRunningAllowed()) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    tick += 0.016;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const profile = currentSparkProfile || getSparkProfile(currentTheme);
    const palette = profile.colors?.length ? profile.colors : ["234, 88, 42", "229, 154, 75", "194, 59, 78"];
    const speedScale = Number(profile.speedScale || 1);
    const swayScale = Number(profile.swayScale || 1);
    const isDrift = profile.direction === "drift";

    for (const s of sparks) {
      if (isDrift) {
        s.x += s.speed * speedScale * 0.55;
        s.y -= s.speed * speedScale * 0.42;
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

function bindControls() {
  const sceneSelect = document.getElementById("scene-style");
  if (sceneSelect && sceneSelect.options.length === 0) {
    for (const s of SCENE_STYLES) {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.label;
      sceneSelect.appendChild(opt);
    }
  }

  const glitterSelect = document.getElementById("chrome-glitter");
  if (glitterSelect && glitterSelect.options.length === 0) {
    for (const g of CHROME_GLITTER_OPTIONS) {
      const opt = document.createElement("option");
      opt.value = g.id;
      opt.textContent = g.label;
      glitterSelect.appendChild(opt);
    }
  }

  const fitSelect = document.getElementById("newtab-fit");
  if (fitSelect && fitSelect.options.length === 0) {
    for (const f of WALLPAPER_FIT_OPTIONS) {
      const opt = document.createElement("option");
      opt.value = f.id;
      opt.textContent = f.label;
      fitSelect.appendChild(opt);
    }
  }

  const bindInput = (id, fn) => {
    document.getElementById(id)?.addEventListener("input", (ev) => {
      markCustomIfPreset();
      fn(ev.target);
      const pill = document.getElementById("active-theme-pill");
      if (pill) pill.textContent = currentTheme.name || "Custom Theme";
      applyAndPersist();
    });
  };

  bindInput("grad-enabled", (el) => { currentTheme.gradient.enabled = el.checked; });
  bindInput("grad-angle", (el) => {
    currentTheme.gradient.angleDeg = Number(el.value);
    document.getElementById("grad-angle-val").textContent = el.value;
  });
  bindInput("grad-start", (el) => { currentTheme.gradient.start = el.value; });
  bindInput("grad-mid", (el) => { currentTheme.gradient.mid = el.value; });
  bindInput("grad-end", (el) => { currentTheme.gradient.end = el.value; });
  bindInput("chrome-image", (el) => { currentTheme.gradient.chromeImage = el.value; });
  bindInput("newtab-image", (el) => { currentTheme.gradient.newTabImage = el.value; });
  bindInput("newtab-fit", (el) => { currentTheme.gradient.newTabImageFit = el.value; });
  bindInput("newtab-scrim", (el) => {
    currentTheme.gradient.newTabScrimPct = Number(el.value);
    document.getElementById("newtab-scrim-val").textContent = el.value;
  });
  bindInput("chrome-image-opacity", (el) => {
    currentTheme.gradient.chromeImageOpacity = Number(el.value) / 100;
    document.getElementById("chrome-opacity-val").textContent = el.value;
  });

  // Browse / Upload & Clear wallpaper image pickers
  const bindWallpaperPicker = (browseBtnId, clearBtnId, fileInputId, propKey, label) => {
    const fileInput = document.getElementById(fileInputId);
    document.getElementById(browseBtnId)?.addEventListener("click", () => fileInput?.click());
    fileInput?.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      setStatus(`Loading ${file.name}...`);
      const dataUrl = await readImageFileAsDataUrl(file);
      markCustomIfPreset();
      currentTheme.gradient[propKey] = dataUrl;
      applyAndPersist();
      syncFormValues();
      setStatus(`Applied custom ${label} image (${file.name}).`);
      fileInput.value = "";
    });
    document.getElementById(clearBtnId)?.addEventListener("click", () => {
      markCustomIfPreset();
      currentTheme.gradient[propKey] = "";
      applyAndPersist();
      syncFormValues();
      setStatus(`Cleared custom ${label} image.`);
    });
  };
  bindWallpaperPicker("browse-newtab-image-btn", "clear-newtab-image-btn", "newtab-image-file", "newTabImage", "New Tab wallpaper");
  bindWallpaperPicker("browse-chrome-image-btn", "clear-chrome-image-btn", "chrome-image-file", "chromeImage", "chrome strip");

  document.querySelectorAll("[data-density-opt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      markCustomIfPreset();
      currentTheme.geometry.density = btn.dataset.densityOpt;
      applyAndPersist();
      syncFormValues();
      setStatus(`Chrome density set to ${btn.dataset.densityOpt}.`);
    });
  });

  bindInput("geo-radius", (el) => {
    currentTheme.geometry.radiusPx = Number(el.value);
    document.getElementById("radius-val").textContent = el.value;
  });
  bindInput("geo-tabheight", (el) => {
    currentTheme.geometry.tabHeightPx = Number(el.value);
    document.getElementById("tabheight-val").textContent = el.value;
  });
  bindInput("geo-glow", (el) => {
    currentTheme.geometry.glowIntensity = Number(el.value) / 100;
    document.getElementById("glow-val").textContent = el.value;
  });
  bindInput("eff-blur", (el) => {
    currentTheme.effects.chromeBlurPx = Number(el.value);
    document.getElementById("blur-val").textContent = el.value;
  });
  bindInput("eff-mica", (el) => { currentTheme.effects.windowsMica = el.checked; });
  bindInput("eff-particles", (el) => { currentTheme.effects.emberParticles = el.checked; });
  bindInput("scene-style", (el) => { currentTheme.sceneStyle = resolveSceneStyle({ sceneStyle: el.value }); });
  bindInput("chrome-glitter", (el) => { currentTheme.effects.chromeGlitter = el.value; });
  bindInput("ui-font", (el) => { currentTheme.typography.uiFont = el.value; });

  document.getElementById("save-custom-btn")?.addEventListener("click", async () => {
    const nameInput = document.getElementById("custom-theme-name");
    const customName = nameInput?.value?.trim() || "My Forged Theme";
    const toSave = sanitizeTheme({
      ...structuredClone(currentTheme),
      id: `saved-${customName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24)}-${Date.now().toString(36)}`,
      name: customName,
      author: "User",
    });
    currentTheme = toSave;
    savedThemes = await HomuraBridge.saveCustomThemeAsync(toSave);
    if (nameInput) nameInput.value = "";
    applyAndPersist();
    syncFormValues();
    setStatus(`Saved "${toSave.name}" to My Themes.`);
  });

  for (const selId of ["sched-day", "sched-night"]) {
    const sel = document.getElementById(selId);
    for (const p of Object.values(THEME_PRESETS)) {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      sel.appendChild(opt);
    }
  }

  const updateSchedule = () => {
    schedule = {
      enabled: document.getElementById("sched-enabled").checked,
      dayThemeId: document.getElementById("sched-day").value,
      nightThemeId: document.getElementById("sched-night").value,
      dayStartHour: Number(document.getElementById("sched-day-hr").value),
      nightStartHour: Number(document.getElementById("sched-night-hr").value),
    };
    HomuraBridge.saveSchedule(schedule);
    setStatus(schedule.enabled ? "Day / Night theme schedule saved." : "Day / Night auto-switch paused.");
  };
  ["sched-enabled", "sched-day", "sched-night", "sched-day-hr", "sched-night-hr"].forEach((id) =>
    document.getElementById(id)?.addEventListener("change", updateSchedule)
  );

  document.getElementById("reset-preset-btn")?.addEventListener("click", () => {
    currentTheme = sanitizeTheme(structuredClone(THEME_PRESETS["dark-flames-night"]));
    applyAndPersist();
    syncFormValues();
    setStatus("Reset to vibrant Dark Flames at Night default.");
  });

  document.getElementById("export-json-btn")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(currentTheme, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${currentTheme.id || "homura-theme"}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setStatus(`Exported ${currentTheme.id || "homura-theme"}.json.`);
  });

  const fileInput = document.getElementById("import-json-file");
  document.getElementById("import-json-btn")?.addEventListener("click", () => fileInput.click());
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      currentTheme = sanitizeTheme(parsed);
      applyAndPersist();
      syncFormValues();
      setStatus(`Imported theme "${currentTheme.name}" cleanly.`);
    } catch {
      setStatus("Invalid theme JSON file.");
    }
  });
}

async function populateSystemFonts() {
  const fonts = await HomuraBridge.getSystemFontsAsync();
  const sel = document.getElementById("ui-font");
  if (!sel || !Array.isArray(fonts) || fonts.length === 0) return;
  const existing = new Set([...sel.options].map((o) => o.value));
  for (const fontName of fonts.slice(0, 60)) {
    const val = `"${fontName}", system-ui, sans-serif`;
    if (!existing.has(val)) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = fontName;
      sel.appendChild(opt);
    }
  }
  sel.value = currentTheme.typography.uiFont;
}

function setupEmbeddedResizeSync() {
  if (!IS_EMBEDDED_ADDONS) return;
  notifyEmbeddedHeight();
  const layout = document.querySelector(".forge-layout");
  if (layout && typeof ResizeObserver === "function") {
    new ResizeObserver(() => notifyEmbeddedHeight()).observe(layout);
  }
  window.addEventListener("load", notifyEmbeddedHeight, { once: true });
}

Promise.all([
  HomuraBridge.loadThemeAsync(THEME_PRESETS["dark-flames-night"]),
  HomuraBridge.getSavedThemesAsync(),
  HomuraBridge.loadStartConfigAsync?.() || Promise.resolve({ backdrop: "starry-ember" }),
  HomuraBridge.loadSettingsAsync(),
]).then(([loaded, saved, startCfg, settings]) => {
  currentTheme = sanitizeTheme(loaded);
  savedThemes = Array.isArray(saved) ? saved : [];
  activeBackdropMode = startCfg?.backdrop || "starry-ember";
  particlesEnabled = settings?.appearance?.emberParticles !== false;
  const atm = settings?.appearance?.atmosphericMenus !== false;
  HomuraBridge.applyThemeVarsToDocument(themeToCssVars(currentTheme), currentTheme.geometry.density, atm);
  applyBackdropScene(currentTheme);
  syncFormValues();
  notifyEmbeddedHeight();
});

HomuraBridge.subscribeUpdates((msg) => {
  if ((msg.type === "theme-updated" || msg.type === "homura-theme-updated") && msg.theme) {
    currentTheme = sanitizeTheme(msg.theme);
    HomuraBridge.applyThemeVarsToDocument(themeToCssVars(currentTheme), currentTheme.geometry.density, msg.atmosphericMenus ?? null);
    applyBackdropScene(currentTheme);
    syncFormValues();
    notifyEmbeddedHeight();
  }
});

HomuraBridge.applyThemeVarsToDocument(themeToCssVars(currentTheme), currentTheme.geometry.density);
applyBackdropScene(currentTheme);
renderColorPickers();
bindControls();
syncFormValues();
if (!IS_EMBEDDED_ADDONS) setupEmberParticles();
setupEmbeddedResizeSync();
populateSystemFonts();
