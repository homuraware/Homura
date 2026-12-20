/**
 * Homura Adaptive Obsidian Dark Engine ("Obsidian Web") core rules.
 * Pure WCAG luminance inspection, calibrated pre-paint CSS darkening with
 * media/video preservation, and per-site bypass toggling.
 */

export { toggleBypassHost as toggleDarkBypassHost } from "./anti-ai-core.mjs";

/**
 * Parse a CSS `rgb(...)` or `rgba(...)` string into channel + alpha values.
 * @param {string} colorStr
 * @returns {{r: number, g: number, b: number, a: number}|null}
 */
export function parseCssRgb(colorStr) {
  const m = String(colorStr || "")
    .trim()
    .match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
  if (!m) return null;
  let a = 1;
  if (m[4] !== undefined) {
    a = m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  }
  return {
    r: Math.min(255, Math.max(0, Number(m[1]))),
    g: Math.min(255, Math.max(0, Number(m[2]))),
    b: Math.min(255, Math.max(0, Number(m[3]))),
    a: Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 1,
  };
}

/**
 * Compute WCAG relative luminance in [0, 1] for an opaque sRGB triple.
 * @param {{r: number, g: number, b: number}} rgb
 * @returns {number}
 */
export function computeRelativeLuminance(rgb) {
  const toLin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLin(rgb.r) + 0.7152 * toLin(rgb.g) + 0.0722 * toLin(rgb.b);
}

/**
 * Decide whether an HTTP(S) page should receive adaptive dark CSS.
 * In "smart" mode, skips sites whose root/body already renders dark or declares dark color-scheme.
 * @param {{
 *   mode?: "smart"|"always"|"off",
 *   url?: string,
 *   bypassHosts?: string[],
 *   docBgColor?: string,
 *   bodyBgColor?: string,
 *   prefersDarkDeclared?: boolean
 * }} opts
 * @returns {boolean}
 */
export function shouldAutoDarkenPage(opts = {}) {
  const mode = opts.mode || "smart";
  if (mode === "off") return false;

  let host = "";
  try {
    const u = new URL(opts.url || "");
    if (!["http:", "https:"].includes(u.protocol)) return false;
    host = u.hostname.toLowerCase();
  } catch {
    return false;
  }

  const bypass = new Set((opts.bypassHosts || []).map((h) => h.toLowerCase()));
  if (bypass.has(host)) return false;

  if (mode === "always") return true;

  if (opts.prefersDarkDeclared) return false;

  const bodyRgb = parseCssRgb(opts.bodyBgColor);
  if (bodyRgb && bodyRgb.a >= 0.35) {
    return computeRelativeLuminance(bodyRgb) > 0.38;
  }

  const htmlRgb = parseCssRgb(opts.docBgColor);
  if (htmlRgb && htmlRgb.a >= 0.35) {
    return computeRelativeLuminance(htmlRgb) > 0.38;
  }

  // Unstyled pages in Chromium/Gecko default to a white canvas unless hinted dark
  return true;
}

/**
 * Generate lightweight calibrated Obsidian Dark CSS while re-inverting images,
 * video streams, SVG artwork, and canvas so media keeps true natural colors.
 * @param {{contrastPct?: number, brightnessPct?: number, warmthPct?: number}} [opts]
 * @returns {string}
 */
export function buildAutoDarkCss(opts = {}) {
  const contrast = Math.min(115, Math.max(85, Number(opts.contrastPct) || 95)) / 100;
  const brightness = Math.min(115, Math.max(75, Number(opts.brightnessPct) || 96)) / 100;
  const warmth = Math.min(30, Math.max(0, Number(opts.warmthPct) || 0)) / 100;

  return `/* Homura Obsidian Web Auto-Dark */
html, :root {
  color-scheme: light !important;
  background-color: #ffffff !important;
  min-height: 100% !important;
  filter: invert(0.92) hue-rotate(180deg) contrast(${contrast.toFixed(2)}) brightness(${brightness.toFixed(2)}) sepia(${warmth.toFixed(2)}) !important;
}

body {
  min-height: 100vh !important;
}

img,
picture,
video,
canvas,
embed,
object,
[style*="background-image"]:not(body):not(html),
.video-stream,
.html5-video-player video {
  filter: invert(1) hue-rotate(180deg) !important;
}

video:fullscreen {
  filter: none !important;
}
`;
}

export function buildCinemaDimmerCss() {
  return `/* Homura Cinema Lights-Out Focus */
html, body {
  background-color: #050408 !important;
}
body *:not(:has(video)):not(video) {
  transition: opacity 180ms ease;
}
`;
}
