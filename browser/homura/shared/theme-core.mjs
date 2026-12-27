/**
 * Homura Theme Forge — Chrome-only Universal Theme Engine core.
 * Provides curated vibrant twilight & fiery presets, schema sanitization,
 * CSS custom property generation, portable JSON serialization, and Day/Night theme scheduling.
 */

import { SCENE_STYLES, resolveSceneStyle, buildSceneSvgString } from "./backdrop-scenes.mjs";

export { SCENE_STYLES, resolveSceneStyle };

export const BAR_STYLE_OPTIONS = Object.freeze([
  { id: "obsidian-glass", label: "Obsidian Glass" },
  { id: "seamless-aurora", label: "Seamless Scene" },
  { id: "frosted-mica", label: "Frosted Mica" },
  { id: "ember-edge", label: "Ember Edge" },
  { id: "floating-strip", label: "Floating Strip" },
]);

export const TAB_STYLE_OPTIONS = Object.freeze([
  { id: "attached-glow", label: "Attached Glow" },
  { id: "floating-pills", label: "Floating Pills" },
  { id: "underline-minimal", label: "Minimal Line" },
  { id: "trapezoid-classic", label: "Sculpted Curve" },
]);

export const URLBAR_STYLE_OPTIONS = Object.freeze([
  { id: "pill-glass", label: "Glass Pill" },
  { id: "sleek-rect", label: "Architectural" },
  { id: "underline-focus", label: "Underline" },
]);

export const WALLPAPER_FIT_OPTIONS = Object.freeze([
  { id: "cover", label: "Cover (Fill Screen)" },
  { id: "contain", label: "Contain (Full Image)" },
  { id: "fill", label: "Stretch Fill" },
  { id: "tile", label: "Repeat Tile" },
]);

export const CHROME_GLITTER_OPTIONS = Object.freeze([
  { id: "auto", label: "Scene Match" },
  { id: "none", label: "Off" },
  { id: "fairy-dust", label: "Jewel Fairy Dust" },
  { id: "moving-stars", label: "Moving Starfield" },
]);

const BAR_STYLE_IDS = new Set(BAR_STYLE_OPTIONS.map((o) => o.id));
const TAB_STYLE_IDS = new Set(TAB_STYLE_OPTIONS.map((o) => o.id));
const URLBAR_STYLE_IDS = new Set(URLBAR_STYLE_OPTIONS.map((o) => o.id));
const WALLPAPER_FIT_IDS = new Set(WALLPAPER_FIT_OPTIONS.map((o) => o.id));
const CHROME_GLITTER_IDS = new Set(CHROME_GLITTER_OPTIONS.map((o) => o.id));

export function resolveChromeGlitter(theme) {
  const raw = String(theme?.effects?.chromeGlitter || "").trim();
  if (raw === "none" || raw === "fairy-dust" || raw === "moving-stars") {
    return raw;
  }
  const scene = resolveSceneStyle(theme);
  if (scene === "crystal-prism") return "fairy-dust";
  if (scene === "starry-cosmos") return "moving-stars";
  return "none";
}

export const THEME_PRESETS = Object.freeze({
  "dark-flames-night": {
    id: "dark-flames-night",
    name: "Dark Flames at Night",
    author: "Homura",
    version: 1,
    colors: {
      bgVoid: "#0F0E13",
      bgSurface: "#17151C",
      bgElevated: "#211E28",
      tabActiveBg: "#26232E",
      flamePrimary: "#EA582A",
      flameSecondary: "#E59A4B",
      flameCrimson: "#C23B4E",
      borderSubtle: "#2D2A37",
      textPrimary: "#F3F1F6",
      textMuted: "#9B96A6",
      ramCool: "#9CA3AF",
      ramWarm: "#E5A93C",
      ramHot: "#F0655B",
      ramAsh: "#6B6775",
    },
    gradient: {
      enabled: true,
      angleDeg: 180,
      start: "#18141E",
      mid: "#0F0E13",
      end: "#16121A",
      chromeImage: "",
      newTabImage: "",
    },
    geometry: {
      radiusPx: 8,
      tabHeightPx: 34,
      glowIntensity: 0.25,
      density: "compact",
      barStyle: "seamless-aurora",
      tabStyle: "floating-pills",
      urlbarStyle: "pill-glass",
    },
    effects: {
      windowsMica: true,
      emberParticles: true,
      chromeBlurPx: 16,
    },
    typography: {
      uiFont: "Segoe UI Variable, Segoe UI, system-ui, -apple-system, sans-serif",
      monoFont: "Cascadia Mono, Consolas, ui-monospace, monospace",
    },
  },
  "blood-moon-gothic": {
    id: "blood-moon-gothic",
    name: "Blood Moon Gothic",
    author: "Homura",
    version: 1,
    colors: {
      bgVoid: "#0D0512",
      bgSurface: "#190A20",
      bgElevated: "#26102E",
      tabActiveBg: "#391339",
      flamePrimary: "#FF2A6D",
      flameSecondary: "#FF85A1",
      flameCrimson: "#C9184A",
      borderSubtle: "#4A1B47",
      textPrimary: "#FFF5F9",
      textMuted: "#CCA3B9",
      ramCool: "#52F2B8",
      ramWarm: "#FFD166",
      ramHot: "#FF3B6B",
      ramAsh: "#9E788E",
    },
    gradient: {
      enabled: true,
      angleDeg: 145,
      start: "#31092B",
      mid: "#0E0514",
      end: "#420B24",
      chromeImage: "",
      newTabImage: "",
    },
    geometry: {
      radiusPx: 6,
      tabHeightPx: 36,
      glowIntensity: 0.9,
      density: "compact",
    },
    effects: {
      windowsMica: true,
      emberParticles: true,
      chromeBlurPx: 16,
    },
    typography: {
      uiFont: "Segoe UI Variable, Segoe UI, system-ui, sans-serif",
      monoFont: "Cascadia Mono, Consolas, monospace",
    },
  },
  "cinder-ash": {
    id: "cinder-ash",
    name: "Cinder & Ash",
    author: "Homura",
    version: 1,
    colors: {
      bgVoid: "#100E18",
      bgSurface: "#1B1829",
      bgElevated: "#26223A",
      tabActiveBg: "#33284A",
      flamePrimary: "#FF7A26",
      flameSecondary: "#FFD447",
      flameCrimson: "#E63E58",
      borderSubtle: "#3D3559",
      textPrimary: "#FBF9FF",
      textMuted: "#B6AECB",
      ramCool: "#6EF2B4",
      ramWarm: "#FFC857",
      ramHot: "#FF4D5A",
      ramAsh: "#8D86A6",
    },
    gradient: {
      enabled: true,
      angleDeg: 135,
      start: "#251E3D",
      mid: "#110F1B",
      end: "#321C29",
      chromeImage: "",
      newTabImage: "",
    },
    geometry: {
      radiusPx: 8,
      tabHeightPx: 36,
      glowIntensity: 0.72,
      density: "compact",
    },
    effects: {
      windowsMica: true,
      emberParticles: true,
      chromeBlurPx: 12,
    },
    typography: {
      uiFont: "Segoe UI Variable, Segoe UI, system-ui, sans-serif",
      monoFont: "Cascadia Mono, Consolas, monospace",
    },
  },
  "obsidian-frost": {
    id: "obsidian-frost",
    name: "Obsidian Blue Flame",
    author: "Homura",
    version: 1,
    colors: {
      bgVoid: "#070B18",
      bgSurface: "#0F172E",
      bgElevated: "#182447",
      tabActiveBg: "#1F2F5E",
      flamePrimary: "#2BE4FF",
      flameSecondary: "#B46EFF",
      flameCrimson: "#5A6BFF",
      borderSubtle: "#2A3E73",
      textPrimary: "#F4F9FF",
      textMuted: "#9FB7E0",
      ramCool: "#3DF5C1",
      ramWarm: "#FFD15C",
      ramHot: "#FF5C8D",
      ramAsh: "#7E94BF",
    },
    gradient: {
      enabled: true,
      angleDeg: 140,
      start: "#13214A",
      mid: "#070B18",
      end: "#291447",
      chromeImage: "",
      newTabImage: "",
    },
    geometry: {
      radiusPx: 8,
      tabHeightPx: 36,
      glowIntensity: 0.85,
      density: "compact",
    },
    effects: {
      windowsMica: true,
      emberParticles: true,
      chromeBlurPx: 14,
    },
    typography: {
      uiFont: "Segoe UI Variable, Segoe UI, system-ui, sans-serif",
      monoFont: "Cascadia Mono, Consolas, monospace",
    },
  },
  "neon-ember-arcade": {
    id: "neon-ember-arcade",
    name: "Neon Ember Arcade",
    author: "Homura",
    version: 1,
    colors: {
      bgVoid: "#0E061C",
      bgSurface: "#190B30",
      bgElevated: "#261247",
      tabActiveBg: "#391761",
      flamePrimary: "#FF5E1F",
      flameSecondary: "#FFE24A",
      flameCrimson: "#FF2688",
      borderSubtle: "#4C247A",
      textPrimary: "#FFF9FF",
      textMuted: "#C7AFE8",
      ramCool: "#33F7D4",
      ramWarm: "#FFE055",
      ramHot: "#FF3B7F",
      ramAsh: "#9B80C2",
    },
    gradient: {
      enabled: true,
      angleDeg: 125,
      start: "#310E57",
      mid: "#0E061C",
      end: "#4D1038",
      chromeImage: "",
      newTabImage: "",
    },
    geometry: {
      radiusPx: 10,
      tabHeightPx: 36,
      glowIntensity: 0.92,
      density: "compact",
    },
    effects: {
      windowsMica: true,
      emberParticles: true,
      chromeBlurPx: 16,
    },
    typography: {
      uiFont: "Segoe UI Variable, Segoe UI, system-ui, sans-serif",
      monoFont: "Cascadia Mono, Consolas, monospace",
    },
  },
  "sunset-phoenix": {
    id: "sunset-phoenix",
    name: "Sunset Phoenix",
    author: "Homura",
    version: 1,
    colors: {
      bgVoid: "#14081A",
      bgSurface: "#220F2B",
      bgElevated: "#31163D",
      tabActiveBg: "#451B4D",
      flamePrimary: "#FF6B35",
      flameSecondary: "#FFD166",
      flameCrimson: "#F72585",
      borderSubtle: "#54275E",
      textPrimary: "#FFF8F4",
      textMuted: "#D6B2CE",
      ramCool: "#42F2C8",
      ramWarm: "#FFD166",
      ramHot: "#FF3864",
      ramAsh: "#A883A2",
    },
    gradient: {
      enabled: true,
      angleDeg: 130,
      start: "#40123D",
      mid: "#15091B",
      end: "#4A1D12",
      chromeImage: "",
      newTabImage: "",
    },
    geometry: {
      radiusPx: 10,
      tabHeightPx: 36,
      glowIntensity: 0.88,
      density: "compact",
    },
    effects: {
      windowsMica: true,
      emberParticles: true,
      chromeBlurPx: 14,
    },
    typography: {
      uiFont: "Segoe UI Variable, Segoe UI, system-ui, sans-serif",
      monoFont: "Cascadia Mono, Consolas, monospace",
    },
  },
  "celestial-quartz": {
    id: "celestial-quartz",
    name: "Abyssal Prism",
    author: "Homura",
    version: 1,
    colors: {
      bgVoid: "#06080E",
      bgSurface: "#0B101B",
      bgElevated: "#121A2B",
      tabActiveBg: "#19243A",
      flamePrimary: "#10E8A5",
      flameSecondary: "#A855F7",
      flameCrimson: "#38BDF8",
      borderSubtle: "#1F2D47",
      textPrimary: "#ECFDF9",
      textMuted: "#8CA8C8",
      ramCool: "#10E8A5",
      ramWarm: "#38BDF8",
      ramHot: "#A855F7",
      ramAsh: "#64748B",
    },
    gradient: {
      enabled: true,
      angleDeg: 132,
      start: "#071A19",
      mid: "#070912",
      end: "#1A0D2E",
      chromeImage: "",
      newTabImage: "",
    },
    geometry: {
      radiusPx: 10,
      tabHeightPx: 36,
      glowIntensity: 0.86,
      density: "compact",
    },
    effects: {
      windowsMica: true,
      emberParticles: true,
      chromeBlurPx: 14,
      chromeGlitter: "auto",
    },
    typography: {
      uiFont: "Segoe UI Variable, Segoe UI, system-ui, sans-serif",
      monoFont: "Cascadia Mono, Consolas, monospace",
    },
  },
  "midnight-cosmos": {
    id: "midnight-cosmos",
    name: "Midnight Cosmos",
    author: "Homura",
    version: 1,
    colors: {
      bgVoid: "#000000",
      bgSurface: "#0A0A0F",
      bgElevated: "#13131C",
      tabActiveBg: "#1B1B26",
      flamePrimary: "#A855F7",
      flameSecondary: "#E2E8F0",
      flameCrimson: "#9400FF",
      borderSubtle: "#272734",
      textPrimary: "#FFFFFF",
      textMuted: "#A1A7B5",
      ramCool: "#38BDF8",
      ramWarm: "#FBBF24",
      ramHot: "#9400FF",
      ramAsh: "#6B7280",
    },
    gradient: {
      enabled: true,
      angleDeg: 180,
      start: "#000000",
      mid: "#050509",
      end: "#0C0714",
      chromeImage: "",
      newTabImage: "",
    },
    geometry: {
      radiusPx: 8,
      tabHeightPx: 34,
      glowIntensity: 0.78,
      density: "compact",
    },
    effects: {
      windowsMica: true,
      emberParticles: true,
      chromeBlurPx: 12,
      chromeGlitter: "auto",
    },
    typography: {
      uiFont: "Segoe UI Variable, Segoe UI, system-ui, sans-serif",
      monoFont: "Cascadia Mono, Consolas, monospace",
    },
  },
});

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;

function hexToRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function relativeLuminance(hex) {
  if (!HEX_COLOR_RE.test(hex)) return 0;
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const bright = Math.max(lumA, lumB);
  const dark = Math.min(lumA, lumB);
  return (bright + 0.05) / (dark + 0.05);
}

function mixHex(hexA, hexB, weightA) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightA));
  return (
    "#" +
    a
      .map((ch, idx) => Math.round(ch * w + b[idx] * (1 - w)).toString(16).padStart(2, "0"))
      .join("")
  );
}

/**
 * Derive AA-accessible primary button background, hover fill, and foreground
 * ink tokens from any theme's flame accent palette.
 */
function resolvePrimaryButtonTokens(primaryHex, crimsonHex, voidHex) {
  const p = cleanHex(primaryHex, "#EA582A");
  const c = cleanHex(crimsonHex, "#C23B4E");
  const v = cleanHex(voidHex, "#0F0E13");
  const lum = relativeLuminance(p);
  if (lum >= 0.25 && contrastRatio(p, v) >= 4.7) {
    return {
      bg: p,
      hover: mixHex(p, "#FFFFFF", 0.82),
      fg: v,
    };
  }
  const shadeTarget = mixHex(c, v, 0.7);
  let bg = p;
  for (let pct = 100; pct >= 15; pct -= 5) {
    const candidate = mixHex(p, shadeTarget, pct / 100);
    if (contrastRatio(candidate, "#FFFFFF") >= 4.7) {
      bg = candidate;
      break;
    }
  }
  if (contrastRatio(bg, "#FFFFFF") < 4.5 && contrastRatio(p, v) > contrastRatio(bg, "#FFFFFF")) {
    return { bg: p, hover: mixHex(p, "#FFFFFF", 0.84), fg: v };
  }
  return {
    bg,
    hover: mixHex(bg, c, 0.65),
    fg: "#FFFFFF",
  };
}

function cleanHex(value, fallback) {
  return typeof value === "string" && HEX_COLOR_RE.test(value.trim()) ? value.trim() : fallback;
}

function cleanNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function cleanFont(value, fallback) {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[;{}<>]/g, "").trim();
  return cleaned || fallback;
}

function cleanImageUrl(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^(https?:|chrome:|resource:|data:image\/(png|jpeg|jpg|webp|gif|avif|svg\+xml);base64,)/i.test(trimmed)) {
    return trimmed.replace(/["'()\\]/g, "");
  }
  return "";
}

/**
 * Validate and normalize an arbitrary theme object against Homura's default preset.
 * Prevents malformed CSS injection when importing community `.json` themes.
 * @param {Record<string, any>} raw
 * @returns {typeof THEME_PRESETS["dark-flames-night"]}
 */
export function sanitizeTheme(raw) {
  const base = THEME_PRESETS["dark-flames-night"];
  const input = raw && typeof raw === "object" ? raw : {};
  const colors = input.colors && typeof input.colors === "object" ? input.colors : {};
  const gradient = input.gradient && typeof input.gradient === "object" ? input.gradient : {};
  const geometry = input.geometry && typeof input.geometry === "object" ? input.geometry : {};
  const effects = input.effects && typeof input.effects === "object" ? input.effects : {};
  const typography = input.typography && typeof input.typography === "object" ? input.typography : {};

  return {
    id: String(input.id || "custom-theme").replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 48),
    name: String(input.name || "Custom Homura Theme").slice(0, 64),
    author: String(input.author || "User").slice(0, 48),
    version: 1,
    sceneStyle: resolveSceneStyle({ id: input.id, sceneStyle: input.sceneStyle }),
    colors: {
      bgVoid: cleanHex(colors.bgVoid, base.colors.bgVoid),
      bgSurface: cleanHex(colors.bgSurface, base.colors.bgSurface),
      bgElevated: cleanHex(colors.bgElevated, base.colors.bgElevated),
      tabActiveBg: cleanHex(colors.tabActiveBg, base.colors.tabActiveBg),
      flamePrimary: cleanHex(colors.flamePrimary, base.colors.flamePrimary),
      flameSecondary: cleanHex(colors.flameSecondary, base.colors.flameSecondary),
      flameCrimson: cleanHex(colors.flameCrimson, base.colors.flameCrimson),
      borderSubtle: cleanHex(colors.borderSubtle, base.colors.borderSubtle),
      textPrimary: cleanHex(colors.textPrimary, base.colors.textPrimary),
      textMuted: cleanHex(colors.textMuted, base.colors.textMuted),
      ramCool: cleanHex(colors.ramCool, base.colors.ramCool),
      ramWarm: cleanHex(colors.ramWarm, base.colors.ramWarm),
      ramHot: cleanHex(colors.ramHot, base.colors.ramHot),
      ramAsh: cleanHex(colors.ramAsh, base.colors.ramAsh),
    },
    gradient: {
      enabled: Boolean(gradient.enabled ?? base.gradient.enabled),
      angleDeg: cleanNumber(gradient.angleDeg, 0, 360, base.gradient.angleDeg),
      start: cleanHex(gradient.start, base.gradient.start),
      mid: cleanHex(gradient.mid, base.gradient.mid),
      end: cleanHex(gradient.end, base.gradient.end),
      chromeImage: cleanImageUrl(gradient.chromeImage),
      newTabImage: cleanImageUrl(gradient.newTabImage),
      chromeImageOpacity: cleanNumber(gradient.chromeImageOpacity, 0.1, 1, 0.48),
      newTabImageFit: WALLPAPER_FIT_IDS.has(gradient.newTabImageFit) ? gradient.newTabImageFit : "cover",
      newTabScrimPct: cleanNumber(gradient.newTabScrimPct, 0, 85, 48),
    },
    geometry: {
      radiusPx: cleanNumber(geometry.radiusPx, 0, 18, base.geometry.radiusPx),
      tabHeightPx: cleanNumber(geometry.tabHeightPx, 28, 48, base.geometry.tabHeightPx),
      glowIntensity: cleanNumber(geometry.glowIntensity, 0, 1, base.geometry.glowIntensity),
      density: ["compact", "normal", "cozy"].includes(geometry.density)
        ? geometry.density
        : base.geometry.density,
      barStyle: BAR_STYLE_IDS.has(geometry.barStyle)
        ? geometry.barStyle
        : !input.id || input.id === "dark-flames-night"
          ? base.geometry.barStyle
          : "obsidian-glass",
      tabStyle: TAB_STYLE_IDS.has(geometry.tabStyle)
        ? geometry.tabStyle
        : !input.id || input.id === "dark-flames-night"
          ? base.geometry.tabStyle
          : "attached-glow",
      urlbarStyle: URLBAR_STYLE_IDS.has(geometry.urlbarStyle)
        ? geometry.urlbarStyle
        : base.geometry.urlbarStyle,
    },
    effects: {
      windowsMica: Boolean(effects.windowsMica ?? base.effects.windowsMica),
      emberParticles: Boolean(effects.emberParticles ?? base.effects.emberParticles),
      chromeBlurPx: cleanNumber(effects.chromeBlurPx, 0, 32, base.effects.chromeBlurPx),
      chromeGlitter: CHROME_GLITTER_IDS.has(effects.chromeGlitter) ? effects.chromeGlitter : "auto",
    },
    typography: {
      uiFont: cleanFont(typography.uiFont, base.typography.uiFont),
      monoFont: cleanFont(typography.monoFont, base.typography.monoFont),
    },
  };
}

function buildMenuAtmosphereUrl(t, variant = "compact") {
  const svg = buildSceneSvgString(t, {
    variant: variant === "full" ? "menu-full" : "menu-compact",
    animate: false,
    idPrefix: variant === "full" ? "mf-" : "mc-",
  });
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/**
 * Convert a sanitized theme object into CSS custom property pairs for live chrome styling.
 * @param {ReturnType<typeof sanitizeTheme>} rawTheme
 * @returns {Record<string, string>}
 */
export function themeToCssVars(rawTheme) {
  const t = sanitizeTheme(rawTheme);
  const bgGradient = t.gradient.enabled
    ? `linear-gradient(${t.gradient.angleDeg}deg, ${t.gradient.start}, ${t.gradient.mid} 55%, ${t.gradient.end})`
    : t.colors.bgVoid;
  const primaryBtn = resolvePrimaryButtonTokens(
    t.colors.flamePrimary,
    t.colors.flameCrimson,
    t.colors.bgVoid
  );

  return {
    "--homura-bg-void": t.colors.bgVoid,
    "--homura-bg-surface": t.colors.bgSurface,
    "--homura-bg-elevated": t.colors.bgElevated,
    "--homura-tab-active-bg": t.colors.tabActiveBg,
    "--homura-flame-primary": t.colors.flamePrimary,
    "--homura-flame-secondary": t.colors.flameSecondary,
    "--homura-flame-crimson": t.colors.flameCrimson,
    "--homura-primary-btn-bg": primaryBtn.bg,
    "--homura-primary-btn-hover": primaryBtn.hover,
    "--homura-primary-btn-fg": primaryBtn.fg,
    "--homura-border-subtle": t.colors.borderSubtle,
    "--homura-text-primary": t.colors.textPrimary,
    "--homura-text-muted": t.colors.textMuted,
    "--homura-ram-cool": t.colors.ramCool,
    "--homura-ram-warm": t.colors.ramWarm,
    "--homura-ram-hot": t.colors.ramHot,
    "--homura-ram-ash": t.colors.ramAsh,
    "--homura-grad-start": t.gradient.start,
    "--homura-grad-mid": t.gradient.mid,
    "--homura-grad-end": t.gradient.end,
    "--homura-bg-gradient": bgGradient,
    "--homura-menu-bg-full": buildMenuAtmosphereUrl(t, "full"),
    "--homura-menu-bg-compact": buildMenuAtmosphereUrl(t, "compact"),
    "--homura-chrome-image": t.gradient.chromeImage ? `url("${t.gradient.chromeImage}")` : "none",
    "--homura-newtab-image": t.gradient.newTabImage ? `url("${t.gradient.newTabImage}")` : "none",
    "--homura-chrome-image-opacity": String(t.gradient.chromeImageOpacity),
    "--homura-newtab-size":
      t.gradient.newTabImageFit === "fill"
        ? "100% 100%"
        : t.gradient.newTabImageFit === "tile"
          ? "auto"
          : t.gradient.newTabImageFit,
    "--homura-newtab-repeat": t.gradient.newTabImageFit === "tile" ? "repeat" : "no-repeat",
    "--homura-wallpaper-scrim": (Number(t.gradient.newTabScrimPct) / 100).toFixed(2),
    "--homura-radius": `${t.geometry.radiusPx}px`,
    "--homura-tab-height": `${t.geometry.tabHeightPx}px`,
    "--homura-glow-alpha": String(t.geometry.glowIntensity),
    "--homura-blur": `${t.effects.chromeBlurPx}px`,
    "--homura-font-ui": t.typography.uiFont,
    "--homura-font-mono": t.typography.monoFont,
  };
}

/**
 * Resolve which theme ID should be active for a given Hour (0-23) when
 * Day/Night auto-switching is configured.
 * @param {{enabled: boolean, dayStartHour: number, nightStartHour: number, dayThemeId: string, nightThemeId: string}} schedule
 * @param {number} hour
 * @returns {string|null}
 */
export function resolveScheduledThemeId(schedule, hour) {
  if (!schedule?.enabled) return null;
  const h = ((Number(hour) % 24) + 24) % 24;
  const dayStart = Number(schedule.dayStartHour ?? 7);
  const nightStart = Number(schedule.nightStartHour ?? 19);
  const isDay = dayStart < nightStart ? h >= dayStart && h < nightStart : h >= dayStart || h < nightStart;
  return isDay ? schedule.dayThemeId : schedule.nightThemeId;
}
