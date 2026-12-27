/**
 * Shared Per-Theme Scene Artwork Generator for Homura.
 * Generates bespoke, injection-safe SVG vector scenes and particle profiles for:
 *  - New Tab (Nightfall Hearth) inline <svg>
 *  - Add-ons Manager (about:addons) inline <svg>
 *  - Chrome & Page Menu Box SVG backgrounds (--homura-menu-bg-full / --homura-menu-bg-compact)
 *
 * Keeps `dark-flames-night` (sceneStyle: "nightfall-default") visually identical
 * to the original Nightfall Hearth design.
 */

const SVG_NS = "http://www.w3.org/2000/svg";
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export const SCENE_STYLES = Object.freeze([
  { id: "nightfall-default", label: "Nightfall Hearth Dusk (Default)" },
  { id: "blood-moon", label: "Blood Moon Gothic Eclipse" },
  { id: "cinder-forge", label: "Cinder & Ash Molten Forge" },
  { id: "aurora-frost", label: "Obsidian Polar Aurora & Ice" },
  { id: "synth-grid", label: "Neon Synthwave Sun & Grid" },
  { id: "phoenix-halo", label: "Sunset Phoenix Wing Halo" },
  { id: "crystal-prism", label: "Abyssal Prism Dark Quartz & Stars" },
  { id: "starry-cosmos", label: "Midnight Cosmos Deep Starfield" },
]);

export const PRESET_SCENE_MAP = Object.freeze({
  "dark-flames-night": "nightfall-default",
  "blood-moon-gothic": "blood-moon",
  "cinder-ash": "cinder-forge",
  "obsidian-frost": "aurora-frost",
  "neon-ember-arcade": "synth-grid",
  "sunset-phoenix": "phoenix-halo",
  "celestial-quartz": "crystal-prism",
  "midnight-cosmos": "starry-cosmos",
});

const VALID_SCENE_IDS = new Set(SCENE_STYLES.map((s) => s.id));

const DEFAULT_STAR_COORDS = [
  [140, 110, 1.2, 0.45],
  [290, 72, 1, 0.35],
  [430, 165, 1.4, 0.3],
  [620, 94, 1.1, 0.42],
  [810, 148, 1.3, 0.28],
  [980, 82, 1.2, 0.48],
  [1160, 130, 1, 0.36],
  [1310, 92, 1.5, 0.3],
  [210, 240, 1, 0.22],
  [520, 220, 1.2, 0.25],
  [1090, 215, 1.1, 0.26],
];

const MENU_STAR_COORDS = [
  [160, 115, 1.9, 0.48],
  [360, 82, 1.7, 0.36],
  [620, 152, 2.0, 0.32],
  [880, 96, 1.8, 0.44],
  [1130, 140, 2.1, 0.36],
  [1290, 88, 1.9, 0.46],
  [260, 260, 1.6, 0.28],
  [1040, 255, 1.8, 0.28],
  [750, 340, 1.6, 0.24],
];

function safeHex(hex, fallback) {
  const s = String(hex || "").trim();
  return HEX_RE.test(s) ? s.slice(0, 7) : fallback;
}

export function hexToRgbTuple(hex, fallback = "234, 88, 42") {
  const clean = safeHex(hex, "");
  if (!clean) return fallback;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `${r}, ${g}, ${b}`;
}

export function resolveSceneStyle(theme) {
  const explicit = String(theme?.sceneStyle || "").trim();
  if (explicit && VALID_SCENE_IDS.has(explicit)) return explicit;
  const presetId = String(theme?.id || "").trim();
  return PRESET_SCENE_MAP[presetId] || "nightfall-default";
}

export function getSparkProfile(theme) {
  const scene = resolveSceneStyle(theme);
  if (scene === "nightfall-default") {
    return {
      scene,
      colors: ["234, 88, 42", "229, 154, 75", "194, 59, 78"],
      speedScale: 1,
      swayScale: 1,
      direction: "up",
    };
  }
  const c = theme?.colors || {};
  const colors = [
    hexToRgbTuple(c.flamePrimary, "234, 88, 42"),
    hexToRgbTuple(c.flameSecondary, "229, 154, 75"),
    hexToRgbTuple(c.flameCrimson, "194, 59, 78"),
  ];
  const profiles = {
    "aurora-frost": { speedScale: 0.72, swayScale: 2.15, direction: "drift" },
    "blood-moon": { speedScale: 0.82, swayScale: 1.5, direction: "up" },
    "cinder-forge": { speedScale: 1.15, swayScale: 1.75, direction: "up" },
    "synth-grid": { speedScale: 1.25, swayScale: 0.55, direction: "up" },
    "phoenix-halo": { speedScale: 1.08, swayScale: 2.25, direction: "up" },
    "crystal-prism": {
      speedScale: 0.62,
      swayScale: 1.75,
      direction: "drift",
      twinkle: true,
      colors: ["16, 232, 165", "56, 189, 248", "168, 85, 247", "226, 232, 240"],
    },
    "starry-cosmos": {
      speedScale: 0.45,
      swayScale: 0.85,
      direction: "drift",
      twinkle: true,
      colors: ["255, 255, 255", "226, 232, 240", "192, 132, 252", "147, 197, 253"],
    },
  };
  const chosen = profiles[scene] || { speedScale: 1, swayScale: 1, direction: "up" };
  return {
    scene,
    colors,
    ...chosen,
  };
}

function n(tag, attrs = {}, children = []) {
  return { tag, attrs, children };
}

function smilOpacity(values, dur = "8s", begin = "0s") {
  return n("animate", {
    attributeName: "opacity",
    values,
    dur,
    begin,
    repeatCount: "indefinite",
  });
}

function smilTranslate(values, dur = "12s") {
  return n("animateTransform", {
    attributeName: "transform",
    type: "translate",
    values,
    dur,
    repeatCount: "indefinite",
  });
}

function resolvePalette(theme, variant, backdropMode) {
  const colors = theme?.colors || {};
  const grad = theme?.gradient || {};
  const scene = resolveSceneStyle(theme);
  const isDefaultPage = scene === "nightfall-default" && variant === "page";
  const isMinimal = backdropMode === "minimal";
  const isSolar = backdropMode === "solar-flame";

  let top = grad.enabled !== false ? safeHex(grad.start, "#18141E") : safeHex(colors.bgVoid, "#0F0E13");
  let mid = grad.enabled !== false ? safeHex(grad.mid, "#0F0E13") : safeHex(colors.bgVoid, "#0F0E13");
  let bot = grad.enabled !== false ? safeHex(grad.end, "#16121A") : safeHex(colors.tabActiveBg, "#26232E");

  if (isDefaultPage) {
    top = "#0b0914";
    mid = "#19122b";
    bot = "#241328";
  }
  if (scene === "crystal-prism" && !isMinimal && !isSolar && grad.enabled !== false) {
    top = safeHex(grad.start, "#071A19");
    mid = safeHex(grad.mid, "#070912");
    bot = safeHex(grad.end, "#1A0D2E");
  }
  if (scene === "starry-cosmos" && !isMinimal && !isSolar && grad.enabled !== false) {
    top = safeHex(grad.start, "#000000");
    mid = safeHex(grad.mid, "#050509");
    bot = safeHex(grad.end, "#0C0714");
  }
  if (isSolar && variant === "page") {
    top = "#7c3f0c";
    mid = "#5c2017";
    bot = "#2b1236";
  }
  if (isMinimal) {
    const voidHex = safeHex(colors.bgVoid, "#0f0e13");
    top = voidHex;
    mid = voidHex;
    bot = voidHex;
  }

  return {
    scene,
    isMinimal,
    voidHex: safeHex(colors.bgVoid, "#0F0E13"),
    surfHex: safeHex(colors.bgSurface, "#17151C"),
    p: safeHex(colors.flamePrimary, "#EA582A"),
    s: safeHex(colors.flameSecondary, "#E59A4B"),
    c: safeHex(colors.flameCrimson, "#C23B4E"),
    star: safeHex(colors.textPrimary, "#F3F1F6"),
    top,
    mid,
    bot,
    glow: Math.max(0.16, Math.min(0.68, 0.24 + Number(theme?.geometry?.glowIntensity ?? 0.25) * 0.36)),
  };
}

function buildStarsGroup(coords, color, animate, isMinimal, customShape = false) {
  const starNodes = coords.map(([cx, cy, r, op], idx) => {
    const finalOp = isMinimal ? 0.08 : op;
    const kids = animate && !isMinimal
      ? [
          smilOpacity(
            `${(finalOp * 0.45).toFixed(2)};${Math.min(0.85, finalOp * 1.45).toFixed(2)};${(finalOp * 0.45).toFixed(2)}`,
            `${6 + (idx % 4) * 2}s`,
            `${(idx * 0.6).toFixed(1)}s`
          ),
        ]
      : [];
    const cls = idx % 2 === 0 ? "scene-star scene-twinkle-a" : "scene-star scene-twinkle-b";
    if (customShape && idx % 3 === 0) {
      const sz = r * 2.2;
      return n(
        "path",
        {
          class: cls,
          d: `M${cx} ${cy - sz} L${cx + r * 0.6} ${cy - r * 0.6} L${cx + sz} ${cy} L${cx + r * 0.6} ${cy + r * 0.6} L${cx} ${cy + sz} L${cx - r * 0.6} ${cy + r * 0.6} L${cx - sz} ${cy} L${cx - r * 0.6} ${cy - r * 0.6} Z`,
          opacity: finalOp,
        },
        kids
      );
    }
    return n("circle", { class: cls, cx, cy, r, opacity: finalOp }, kids);
  });
  return n("g", { class: "backdrop-stars", fill: color }, starNodes);
}

/**
 * Build a complete scene SVG element tree (`defs` + scene artwork layers) shared across
 * inline DOM backgrounds and CSS data-URI SVG menu surfaces.
 */
export function buildSceneTree(theme, opts = {}) {
  const variant = opts.variant || "page"; // "page" | "menu-full" | "menu-compact"
  const idPrefix = String(opts.idPrefix || "hs-").replace(/[^a-zA-Z0-9_-]/g, "");
  const backdropMode = opts.backdropMode || "starry-ember";
  const pal = resolvePalette(theme, variant, backdropMode);
  const isCompactMenu = variant === "menu-compact";
  const isPage = variant === "page";
  const shouldSmil = Boolean(opts.animate) && pal.scene !== "nightfall-default" && !pal.isMinimal;
  const starCoords = isPage ? DEFAULT_STAR_COORDS : MENU_STAR_COORDS;

  const id = (name) => `${idPrefix}${name}`;
  const defs = [];
  const layers = [];

  const skyOpTop = isPage ? "1" : "0.97";
  const skyOpMid = isPage ? "1" : "0.96";
  defs.push(
    n("linearGradient", { id: id("sky"), x1: "0%", y1: "0%", x2: "100%", y2: "100%" }, [
      n("stop", { offset: "0%", class: "bg-stop-top", "stop-color": pal.top, "stop-opacity": skyOpTop }),
      n("stop", { offset: "55%", class: "bg-stop-mid", "stop-color": pal.mid, "stop-opacity": skyOpMid }),
      n("stop", { offset: "100%", class: "bg-stop-bot", "stop-color": pal.bot, "stop-opacity": skyOpTop }),
    ])
  );

  layers.push(n("rect", { width: "1440", height: "900", fill: `url(#${id("sky")})` }));

  const auraCx = pal.scene === "blood-moon" ? "20%" : pal.scene === "phoenix-halo" ? "76%" : "72%";
  const auraCy = pal.scene === "blood-moon" ? "24%" : "86%";
  defs.push(
    n("radialGradient", { id: id("aura"), cx: auraCx, cy: auraCy, r: "56%" }, [
      n("stop", { offset: "0%", "stop-color": pal.p, "stop-opacity": pal.isMinimal ? "0.06" : pal.glow.toFixed(2) }),
      n("stop", { offset: "48%", "stop-color": pal.c, "stop-opacity": pal.isMinimal ? "0.03" : (pal.glow * 0.45).toFixed(2) }),
      n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0" }),
    ])
  );
  layers.push(n("rect", { width: "1440", height: "900", fill: `url(#${id("aura")})` }));

  const dimOp = pal.isMinimal ? "0.08" : null;

  if (pal.scene === "nightfall-default") {
    // Preserve classic default Nightfall Hearth visual geometry cleanly
    defs.push(
      n("linearGradient", { id: id("waveEmber"), x1: "0%", y1: "0%", x2: "100%", y2: "0%" }, [
        n("stop", { offset: "0%", "stop-color": pal.c, "stop-opacity": "0.38" }),
        n("stop", { offset: "50%", "stop-color": pal.p, "stop-opacity": "0.46" }),
        n("stop", { offset: "100%", "stop-color": pal.s, "stop-opacity": "0.34" }),
      ]),
      n("linearGradient", { id: id("waveDeep"), x1: "0%", y1: "0%", x2: "100%", y2: "100%" }, [
        n("stop", { offset: "0%", "stop-color": "#1d1430", "stop-opacity": "0.72" }),
        n("stop", { offset: "100%", "stop-color": "#0d0a14", "stop-opacity": "0.94" }),
      ])
    );
    layers.push(buildStarsGroup(starCoords, pal.star, shouldSmil, pal.isMinimal, false));
    layers.push(
      n("path", {
        class: "backdrop-crescent",
        d: "M128 118a32 32 0 1 0 38 42 26 26 0 1 1-38-42z",
        fill: pal.s,
        opacity: dimOp || (isPage ? "0.16" : isCompactMenu ? "0.22" : "0.28"),
      }),
      n("path", {
        d: "M0,515 C280,435 540,605 860,510 C1120,432 1280,490 1440,455 L1440,900 L0,900 Z",
        fill: `url(#${id("waveEmber")})`,
        opacity: dimOp || (isCompactMenu ? "0.34" : "0.48"),
      }),
      n("path", {
        d: "M0,565 C340,490 640,645 990,545 C1200,485 1340,545 1440,520 L1440,900 L0,900 Z",
        fill: `url(#${id("waveDeep")})`,
        opacity: dimOp || (isPage ? "1" : isCompactMenu ? "0.72" : "0.84"),
      }),
      n("path", {
        d: "M0,655 C380,610 720,730 1100,645 C1260,610 1370,645 1440,625 L1440,900 L0,900 Z",
        fill: "#0d0b12",
        opacity: dimOp || (isCompactMenu ? "0.76" : "0.88"),
      })
    );
    return { defs, layers, pal };
  }

  const useFilters = (opts.useFilters !== undefined ? Boolean(opts.useFilters) : Boolean(opts.animate)) && !pal.isMinimal;
  const blurRadiusLarge = isPage ? 20 : isCompactMenu ? 8 : 13;
  const blurRadiusMed = isPage ? 12 : isCompactMenu ? 5 : 8;

  if (pal.scene === "blood-moon") {
    if (useFilters) {
      defs.push(
        n("filter", { id: id("bloodBlur"), x: "-35%", y: "-35%", width: "170%", height: "170%" }, [
          n("feGaussianBlur", { stdDeviation: String(blurRadiusLarge) }),
        ]),
        n("filter", { id: id("mistBlur"), x: "-15%", y: "-40%", width: "130%", height: "180%" }, [
          n("feGaussianBlur", { stdDeviation: String(blurRadiusMed) }),
        ])
      );
    }
    defs.push(
      n("radialGradient", { id: id("coronaGlow"), cx: "50%", cy: "50%", r: "50%" }, [
        n("stop", { offset: "0%", "stop-color": pal.s, "stop-opacity": "0.52" }),
        n("stop", { offset: "45%", "stop-color": pal.p, "stop-opacity": "0.3" }),
        n("stop", { offset: "100%", "stop-color": pal.c, "stop-opacity": "0" }),
      ]),
      n("radialGradient", { id: id("bloodMoonGrad"), cx: "30%", cy: "70%", r: "78%" }, [
        n("stop", { offset: "0%", "stop-color": "#ffe0e8", "stop-opacity": "0.98" }),
        n("stop", { offset: "45%", "stop-color": pal.s, "stop-opacity": "0.92" }),
        n("stop", { offset: "85%", "stop-color": pal.p, "stop-opacity": "0.78" }),
        n("stop", { offset: "100%", "stop-color": pal.c, "stop-opacity": "0.35" }),
      ]),
      n("radialGradient", { id: id("umbraSphere"), cx: "38%", cy: "62%", r: "65%" }, [
        n("stop", { offset: "0%", "stop-color": pal.c, "stop-opacity": "0.42" }),
        n("stop", { offset: "65%", "stop-color": pal.top, "stop-opacity": "0.78" }),
        n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0.86" }),
      ]),
      useFilters
        ? n("linearGradient", { id: id("bloodMist"), x1: "0%", y1: "0%", x2: "100%", y2: "0%" }, [
            n("stop", { offset: "0%", "stop-color": pal.c, "stop-opacity": "0.3" }),
            n("stop", { offset: "50%", "stop-color": pal.p, "stop-opacity": "0.24" }),
            n("stop", { offset: "100%", "stop-color": pal.c, "stop-opacity": "0.32" }),
          ])
        : n("linearGradient", { id: id("bloodMist"), x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, [
            n("stop", { offset: "0%", "stop-color": pal.p, "stop-opacity": "0" }),
            n("stop", { offset: "42%", "stop-color": pal.c, "stop-opacity": "0.26" }),
            n("stop", { offset: "100%", "stop-color": pal.c, "stop-opacity": "0.38" }),
          ])
    );
    layers.push(buildStarsGroup(starCoords, pal.star, shouldSmil, pal.isMinimal, false));
    layers.push(
      n(
        "g",
        { class: "scene-corona-group", opacity: dimOp || (isCompactMenu ? "0.78" : "1") },
        [
          n(
            "circle",
            {
              cx: "258",
              cy: "186",
              r: "148",
              fill: `url(#${id("coronaGlow")})`,
              filter: useFilters ? `url(#${id("bloodBlur")})` : undefined,
              opacity: isCompactMenu ? "0.72" : "0.9",
            },
            shouldSmil ? [smilOpacity("0.65;1;0.65", "9s")] : []
          ),
          n("circle", {
            cx: "258",
            cy: "186",
            r: "68",
            fill: `url(#${id("umbraSphere")})`,
            opacity: isPage ? "0.9" : isCompactMenu ? "0.7" : "0.78",
          }),
          n("circle", { cx: "238", cy: "202", r: "13", fill: pal.voidHex, opacity: "0.22" }),
          n("circle", { cx: "254", cy: "176", r: "18", fill: pal.voidHex, opacity: "0.16" }),
          n("circle", { cx: "282", cy: "210", r: "8", fill: pal.voidHex, opacity: "0.2" }),
          n("path", {
            d: "M224,127 A68,68 0 0,0 310,230 A94,94 0 0,1 224,127 Z",
            fill: `url(#${id("bloodMoonGrad")})`,
            filter: useFilters ? `url(#${id("mistBlur")})` : undefined,
            opacity: isPage ? "0.52" : isCompactMenu ? "0.34" : "0.42",
          }),
          n("path", {
            d: "M224,127 A68,68 0 0,0 310,230 A82,82 0 0,1 224,127 Z",
            fill: `url(#${id("bloodMoonGrad")})`,
            opacity: isPage ? "0.94" : isCompactMenu ? "0.72" : "0.8",
          }),
          n("circle", {
            cx: "258",
            cy: "186",
            r: "68",
            fill: "none",
            stroke: pal.s,
            "stroke-width": "1.2",
            opacity: "0.28",
          }),
        ]
      ),
      n(
        "g",
        { class: "scene-drift-slow", opacity: dimOp || (isCompactMenu ? "0.72" : "1") },
        [
          n(
            "path",
            {
              d: "M-120,660 C240,590 540,680 900,615 C1180,565 1380,635 1560,605 L1560,900 L-120,900 Z",
              fill: `url(#${id("bloodMist")})`,
              filter: useFilters ? `url(#${id("mistBlur")})` : undefined,
              opacity: "0.85",
            },
            shouldSmil ? [smilTranslate("-16 0; 18 0; -16 0", "16s")] : []
          ),
        ]
      ),
      n("path", {
        d: "M-20,765 L55,752 L74,648 L92,742 L130,734 L148,592 L166,734 L218,748 C258,708 298,708 338,748 L430,764 C470,732 515,732 555,764 L710,770 L726,655 L742,768 L890,772 C945,734 1005,734 1060,770 L1185,754 L1206,612 L1228,748 L1275,742 L1292,670 L1310,746 L1460,762 L1460,900 L-20,900 Z",
        fill: pal.surfHex,
        opacity: dimOp || (isCompactMenu ? "0.66" : "0.78"),
      }),
      n("g", { fill: pal.s, opacity: dimOp || (isCompactMenu ? "0.26" : "0.34") }, [
        n("rect", { x: "145", y: "662", width: "6", height: "18", rx: "3" }),
        n("rect", { x: "723", y: "702", width: "5", height: "14", rx: "2.5" }),
        n("rect", { x: "1203", y: "676", width: "6", height: "18", rx: "3" }),
      ]),
      n("path", {
        d: "M-20,805 C320,752 680,828 1040,775 C1240,746 1370,778 1460,768 L1460,900 L-20,900 Z",
        fill: pal.voidHex,
        opacity: dimOp || (isCompactMenu ? "0.84" : "0.96"),
      })
    );
    return { defs, layers, pal };
  }

  if (pal.scene === "cinder-forge") {
    if (useFilters) {
      defs.push(
        n("filter", { id: id("forgeBlur"), x: "-30%", y: "-30%", width: "160%", height: "160%" }, [
          n("feGaussianBlur", { stdDeviation: String(blurRadiusLarge) }),
        ]),
        n("filter", { id: id("lavaBloom"), x: "-20%", y: "-50%", width: "140%", height: "200%" }, [
          n("feGaussianBlur", { stdDeviation: String(blurRadiusMed) }),
        ])
      );
    } else {
      defs.push(
        n("radialGradient", { id: id("forgeBeamGlow"), cx: "76%", cy: "22%", r: "56%" }, [
          n("stop", { offset: "0%", "stop-color": pal.s, "stop-opacity": "0.26" }),
          n("stop", { offset: "45%", "stop-color": pal.p, "stop-opacity": "0.14" }),
          n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0" }),
        ])
      );
    }
    defs.push(
      n("radialGradient", { id: id("furnaceAura"), cx: "82%", cy: "18%", r: "65%" }, [
        n("stop", { offset: "0%", "stop-color": pal.s, "stop-opacity": "0.36" }),
        n("stop", { offset: "45%", "stop-color": pal.p, "stop-opacity": "0.18" }),
        n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0" }),
      ]),
      n("linearGradient", { id: id("forgeBeamSoft"), x1: "90%", y1: "0%", x2: "25%", y2: "100%" }, [
        n("stop", { offset: "0%", "stop-color": pal.s, "stop-opacity": "0.26" }),
        n("stop", { offset: "50%", "stop-color": pal.p, "stop-opacity": "0.12" }),
        n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0" }),
      ]),
      n("linearGradient", { id: id("lavaSeam"), x1: "0%", y1: "0%", x2: "100%", y2: "0%" }, [
        n("stop", { offset: "0%", "stop-color": pal.c, "stop-opacity": "0.4" }),
        n("stop", { offset: "45%", "stop-color": pal.s, "stop-opacity": "0.95" }),
        n("stop", { offset: "75%", "stop-color": pal.p, "stop-opacity": "0.8" }),
        n("stop", { offset: "100%", "stop-color": pal.c, "stop-opacity": "0.35" }),
      ])
    );
    layers.push(buildStarsGroup(starCoords, pal.star, shouldSmil, pal.isMinimal, false));
    layers.push(
      n(
        "g",
        { class: "scene-breathe-glow", opacity: dimOp || (isCompactMenu ? "0.72" : "0.9") },
        [
          n("rect", { width: "1440", height: "900", fill: `url(#${id("furnaceAura")})` }),
          useFilters
            ? n(
                "path",
                {
                  d: "M820,-60 L1420,-60 L920,860 L440,860 Z",
                  fill: `url(#${id("forgeBeamSoft")})`,
                  filter: `url(#${id("forgeBlur")})`,
                  opacity: isCompactMenu ? "0.55" : "0.75",
                },
                shouldSmil ? [smilOpacity("0.45;0.85;0.45", "9s")] : []
              )
            : n("rect", { width: "1440", height: "900", fill: `url(#${id("forgeBeamGlow")})` }),
        ]
      ),
      n("path", {
        d: "M-20,665 L180,585 L370,645 L620,560 L840,630 L1080,545 L1310,618 L1460,575 L1460,900 L-20,900 Z",
        fill: pal.mid,
        opacity: dimOp || (isCompactMenu ? "0.66" : "0.78"),
      }),
      n(
        "g",
        { class: "scene-breathe-glow", opacity: dimOp || (isCompactMenu ? "0.74" : "0.88") },
        [
          n("path", {
            d: "M-20,705 Q280,638 560,672 T1120,642 Q1290,625 1460,668",
            fill: "none",
            stroke: `url(#${id("lavaSeam")})`,
            "stroke-width": isPage ? "16" : useFilters ? "18" : "10",
            filter: useFilters ? `url(#${id("lavaBloom")})` : undefined,
            opacity: useFilters ? "0.65" : "0.22",
          }),
          n(
            "path",
            {
              d: "M-20,705 Q280,638 560,672 T1120,642 Q1290,625 1460,668",
              fill: "none",
              stroke: `url(#${id("lavaSeam")})`,
              "stroke-width": isPage ? "2.8" : "3.8",
              opacity: "0.9",
            },
            shouldSmil ? [smilOpacity("0.55;0.98;0.55", "6.5s")] : []
          ),
        ]
      ),
      n("path", {
        d: "M-20,725 L260,655 L520,715 L810,652 L1140,705 L1460,665 L1460,900 L-20,900 Z",
        fill: pal.voidHex,
        opacity: dimOp || (isCompactMenu ? "0.84" : "0.95"),
      })
    );
    return { defs, layers, pal };
  }

  if (pal.scene === "aurora-frost") {
    const auroraStd = isPage ? 20 : isCompactMenu ? 8 : 13;
    if (useFilters) {
      defs.push(
        n("filter", { id: id("auroraBlur"), x: "-25%", y: "-45%", width: "150%", height: "190%" }, [
          n("feGaussianBlur", { stdDeviation: String(auroraStd) }),
        ]),
        n("linearGradient", { id: id("edgeFadeGrad"), x1: "0%", y1: "0%", x2: "100%", y2: "0%" }, [
          n("stop", { offset: "0%", "stop-color": "#000000" }),
          n("stop", { offset: "10%", "stop-color": "#ffffff" }),
          n("stop", { offset: "90%", "stop-color": "#ffffff" }),
          n("stop", { offset: "100%", "stop-color": "#000000" }),
        ]),
        n(
          "mask",
          { id: id("auroraEdgeMask"), maskUnits: "userSpaceOnUse", x: "-320", y: "-40", width: "2080", height: "720" },
          [n("rect", { x: "-320", y: "-40", width: "2080", height: "720", fill: `url(#${id("edgeFadeGrad")})` })]
        )
      );
    } else {
      defs.push(
        n("linearGradient", { id: id("auroraHorizon"), x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, [
          n("stop", { offset: "0%", "stop-color": pal.p, "stop-opacity": "0" }),
          n("stop", { offset: "50%", "stop-color": pal.p, "stop-opacity": "0.14" }),
          n("stop", { offset: "100%", "stop-color": pal.p, "stop-opacity": "0" }),
        ])
      );
    }
    defs.push(
      n("linearGradient", { id: id("auroraA"), x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, [
        n("stop", { offset: "0%", "stop-color": pal.p, "stop-opacity": "0" }),
        n("stop", { offset: "45%", "stop-color": pal.p, "stop-opacity": "0.34" }),
        n("stop", { offset: "82%", "stop-color": "#3df5c1", "stop-opacity": "0.28" }),
        n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0" }),
      ]),
      n("linearGradient", { id: id("auroraB"), x1: "0%", y1: "0%", x2: "100%", y2: "100%" }, [
        n("stop", { offset: "0%", "stop-color": pal.s, "stop-opacity": "0" }),
        n("stop", { offset: "42%", "stop-color": pal.c, "stop-opacity": "0.28" }),
        n("stop", { offset: "78%", "stop-color": pal.p, "stop-opacity": "0.22" }),
        n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0" }),
      ]),
      n("linearGradient", { id: id("ridgeSnow"), x1: "0%", y1: "0%", x2: "100%", y2: "100%" }, [
        n("stop", { offset: "0%", "stop-color": pal.p, "stop-opacity": "0.38" }),
        n("stop", { offset: "100%", "stop-color": pal.surfHex, "stop-opacity": "0.06" }),
      ]),
      n("linearGradient", { id: id("iceGrad"), x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, [
        n("stop", { offset: "0%", "stop-color": pal.surfHex, "stop-opacity": "0.9" }),
        n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0.98" }),
      ])
    );
    const ribbonOp = useFilters ? undefined : dimOp || (isCompactMenu ? "0.74" : "0.95");
    layers.push(buildStarsGroup(starCoords, pal.star, shouldSmil, pal.isMinimal, useFilters));
    layers.push(
      n(
        "g",
        {
          class: "scene-aurora-sway",
          mask: useFilters ? `url(#${id("auroraEdgeMask")})` : undefined,
          filter: useFilters ? `url(#${id("auroraBlur")})` : undefined,
          opacity: useFilters ? dimOp || (isCompactMenu ? "0.74" : "1") : undefined,
        },
        [
          n(
            "path",
            {
              d: useFilters
                ? "M-300,320 C40,120 380,340 720,165 C1060,-10 1380,255 1740,105 L1740,475 C1380,555 1040,335 700,490 C360,645 20,440 -300,535 Z"
                : "M-60,305 C140,150 420,330 720,175 C1020,25 1280,240 1500,120 L1500,465 C1240,540 980,350 700,485 C420,620 140,445 -60,520 Z",
              fill: `url(#${id("auroraA")})`,
              opacity: ribbonOp,
            },
            shouldSmil ? [smilTranslate("-22 0; 22 -8; -22 0", "13s")] : []
          ),
          n(
            "path",
            {
              d: useFilters
                ? "M-260,415 C110,205 460,405 840,225 C1160,75 1440,240 1740,155 L1740,495 C1400,535 1120,385 800,510 C450,645 100,485 -260,575 Z"
                : "M-60,400 C180,220 480,395 820,235 C1120,95 1340,230 1500,165 L1500,485 C1240,525 1020,390 780,505 C490,625 180,485 -60,560 Z",
              fill: `url(#${id("auroraB")})`,
              opacity: ribbonOp,
            },
            shouldSmil ? [smilTranslate("18 0; -18 6; 18 0", "16s")] : []
          ),
        ]
      ),
      n("path", {
        d: "M-20,665 L145,565 L325,650 L545,540 L735,645 L970,555 L1185,515 L1460,620 L1460,900 L-20,900 Z",
        fill: pal.mid,
        opacity: dimOp || (isCompactMenu ? "0.72" : "0.86"),
      }),
      n("rect", {
        x: "-40",
        y: "585",
        width: "1520",
        height: "130",
        fill: useFilters ? pal.p : `url(#${id("auroraHorizon")})`,
        opacity: useFilters ? dimOp || "0.08" : dimOp || "1",
        filter: useFilters ? `url(#${id("auroraBlur")})` : undefined,
      }),
      n("path", {
        d: "M-20,735 L165,610 L360,720 L585,585 L815,715 L1035,600 L1245,555 L1460,665 L1460,900 L-20,900 Z",
        fill: `url(#${id("iceGrad")})`,
        opacity: dimOp || (isCompactMenu ? "0.82" : "0.94"),
      }),
      n("g", { fill: `url(#${id("ridgeSnow")})`, opacity: dimOp || (isCompactMenu ? "0.68" : "0.85") }, [
        n("polygon", { points: "165,610 102,718 165,710" }),
        n("polygon", { points: "585,585 480,715 585,698" }),
        n("polygon", { points: "1035,600 945,715 1035,700" }),
        n("polygon", { points: "1245,555 1140,705 1245,688" }),
      ]),
      n("path", {
        d: "M-20,785 L215,690 L420,795 L670,695 L930,805 L1190,690 L1460,765 L1460,900 L-20,900 Z",
        fill: pal.voidHex,
        opacity: dimOp || (isCompactMenu ? "0.88" : "0.98"),
      })
    );
    return { defs, layers, pal };
  }

  if (pal.scene === "synth-grid") {
    const sunCx = 1030;
    const sunCy = 490;
    const sunR = 166;
    const scanSlats = [
      [482, 4],
      [506, 6],
      [532, 9],
      [560, 12],
      [590, 16],
      [622, 20],
    ].map(([y, height]) =>
      n("rect", {
        x: String(sunCx - sunR - 12),
        y: String(y),
        width: String((sunR + 12) * 2),
        height: String(height),
        fill: "#000000",
      })
    );

    if (useFilters) {
      defs.push(
        n("filter", { id: id("synthGlow"), x: "-35%", y: "-35%", width: "170%", height: "170%" }, [
          n("feGaussianBlur", { stdDeviation: String(blurRadiusMed) }),
        ])
      );
    } else {
      defs.push(
        n("radialGradient", { id: id("synthSunHalo"), cx: "50%", cy: "50%", r: "50%" }, [
          n("stop", { offset: "0%", "stop-color": pal.p, "stop-opacity": "0.34" }),
          n("stop", { offset: "60%", "stop-color": pal.p, "stop-opacity": "0.14" }),
          n("stop", { offset: "100%", "stop-color": pal.p, "stop-opacity": "0" }),
        ])
      );
    }
    defs.push(
      n("linearGradient", { id: id("synthSun"), x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, [
        n("stop", { offset: "0%", "stop-color": "#ffe270", "stop-opacity": "0.96" }),
        n("stop", { offset: "45%", "stop-color": pal.s, "stop-opacity": "0.92" }),
        n("stop", { offset: "80%", "stop-color": pal.p, "stop-opacity": "0.88" }),
        n("stop", { offset: "100%", "stop-color": pal.c, "stop-opacity": "0.85" }),
      ]),
      useFilters
        ? n(
            "mask",
            {
              id: id("sunMask"),
              maskUnits: "userSpaceOnUse",
              x: String(sunCx - sunR - 8),
              y: String(sunCy - sunR - 8),
              width: String((sunR + 8) * 2),
              height: String((sunR + 8) * 2),
            },
            [
              n("circle", { cx: String(sunCx), cy: String(sunCy), r: String(sunR), fill: "#ffffff" }),
              ...scanSlats,
            ]
          )
        : n(
            "clipPath",
            { id: id("sunClip") },
            [
              [320, 162],
              [486, 20],
              [512, 20],
              [541, 19],
              [572, 18],
              [606, 16],
              [642, 22],
            ].map(([y, height]) =>
              n("rect", {
                x: String(sunCx - sunR - 8),
                y: String(y),
                width: String((sunR + 8) * 2),
                height: String(height),
              })
            )
          ),
      n("linearGradient", { id: id("gridStroke"), x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, [
        n("stop", { offset: "0%", "stop-color": pal.c, "stop-opacity": "0.78" }),
        n("stop", { offset: "55%", "stop-color": pal.p, "stop-opacity": "0.35" }),
        n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0.06" }),
      ])
    );
    layers.push(buildStarsGroup(starCoords, pal.star, shouldSmil, pal.isMinimal, useFilters));
    const gridLines = [];
    const xCols = useFilters
      ? [-540, -210, 110, 415, 720, 1025, 1330, 1650, 1980]
      : [-180, 120, 420, 720, 1020, 1320, 1620];
    const yRows = useFilters ? [640, 668, 706, 756, 822] : [642, 676, 724, 788];
    for (const xBottom of xCols) {
      gridLines.push(n("line", { x1: "720", y1: "620", x2: String(xBottom), y2: "900" }));
    }
    for (const yHoriz of yRows) {
      gridLines.push(n("line", { x1: "0", y1: String(yHoriz), x2: "1440", y2: String(yHoriz) }));
    }
    const sunGroupOp = dimOp || (isCompactMenu ? "0.78" : "0.94");
    layers.push(
      n(
        "g",
        { class: "scene-breathe-glow", opacity: useFilters ? sunGroupOp : undefined },
        [
          n(
            "circle",
            {
              cx: String(sunCx),
              cy: String(sunCy),
              r: "230",
              fill: useFilters ? pal.p : `url(#${id("synthSunHalo")})`,
              filter: useFilters ? `url(#${id("synthGlow")})` : undefined,
              opacity: useFilters ? "0.22" : sunGroupOp,
            },
            shouldSmil ? [smilOpacity("0.14;0.3;0.14", "7s")] : []
          ),
          n("circle", {
            cx: String(sunCx),
            cy: String(sunCy),
            r: String(sunR),
            fill: `url(#${id("synthSun")})`,
            mask: useFilters ? `url(#${id("sunMask")})` : undefined,
            "clip-path": useFilters ? undefined : `url(#${id("sunClip")})`,
            opacity: useFilters ? undefined : sunGroupOp,
          }),
        ]
      ),
      n("polygon", {
        points: "-20,620 135,510 285,575 470,485 655,620 845,620 1125,525 1295,585 1460,515 1460,620",
        fill: pal.surfHex,
        opacity: dimOp || (isCompactMenu ? "0.8" : "0.92"),
      }),
      n("rect", { x: "0", y: "620", width: "1440", height: "280", fill: pal.voidHex, opacity: dimOp || (isCompactMenu ? "0.85" : "0.96") }),
      n("line", {
        x1: "0",
        y1: "620",
        x2: "1440",
        y2: "620",
        stroke: pal.c,
        "stroke-width": isPage ? "7" : useFilters ? "9" : "7",
        filter: useFilters ? `url(#${id("synthGlow")})` : undefined,
        opacity: useFilters ? dimOp || "0.55" : dimOp || "0.22",
      }),
      n("line", {
        x1: "0",
        y1: "620",
        x2: "1440",
        y2: "620",
        stroke: pal.star,
        "stroke-width": isPage ? "1.6" : "2.2",
        opacity: dimOp || "0.75",
      }),
      n(
        "g",
        {
          stroke: useFilters ? `url(#${id("gridStroke")})` : pal.c,
          "stroke-width": isPage ? "1.4" : "1.8",
          opacity: useFilters ? dimOp || (isCompactMenu ? "0.68" : "0.86") : dimOp || (isCompactMenu ? "0.34" : "0.45"),
        },
        gridLines
      )
    );
    return { defs, layers, pal };
  }

  if (pal.scene === "crystal-prism") {
    if (useFilters) {
      defs.push(
        n("filter", { id: id("prismBlur"), x: "-30%", y: "-30%", width: "160%", height: "160%" }, [
          n("feGaussianBlur", { stdDeviation: String(blurRadiusLarge) }),
        ])
      );
    }
    defs.push(
      n("linearGradient", { id: id("rainbowSweep"), x1: "0%", y1: "12%", x2: "100%", y2: "88%" }, [
        n("stop", { offset: "0%", "stop-color": "#059669", "stop-opacity": "0.24" }),
        n("stop", { offset: "28%", "stop-color": "#10E8A5", "stop-opacity": "0.14" }),
        n("stop", { offset: "56%", "stop-color": "#1D4ED8", "stop-opacity": "0.20" }),
        n("stop", { offset: "80%", "stop-color": "#6D28D9", "stop-opacity": "0.24" }),
        n("stop", { offset: "100%", "stop-color": "#38BDF8", "stop-opacity": "0.16" }),
      ]),
      n("linearGradient", { id: id("prismVeil"), x1: "10%", y1: "80%", x2: "90%", y2: "15%" }, [
        n("stop", { offset: "0%", "stop-color": "#059669", "stop-opacity": "0.16" }),
        n("stop", { offset: "45%", "stop-color": "#2563EB", "stop-opacity": "0.20" }),
        n("stop", { offset: "78%", "stop-color": "#7E22CE", "stop-opacity": "0.20" }),
        n("stop", { offset: "100%", "stop-color": "#06080E", "stop-opacity": "0" }),
      ]),
      n("radialGradient", { id: id("crystalHaloL"), cx: "16%", cy: "78%", r: "34%" }, [
        n("stop", { offset: "0%", "stop-color": "#10E8A5", "stop-opacity": "0.34" }),
        n("stop", { offset: "42%", "stop-color": "#047857", "stop-opacity": "0.18" }),
        n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0" }),
      ]),
      n("radialGradient", { id: id("crystalHaloR"), cx: "86%", cy: "74%", r: "36%" }, [
        n("stop", { offset: "0%", "stop-color": "#A855F7", "stop-opacity": "0.30" }),
        n("stop", { offset: "42%", "stop-color": "#1D4ED8", "stop-opacity": "0.20" }),
        n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0" }),
      ]),
      n("linearGradient", { id: id("quartzDark"), x1: "0%", y1: "0%", x2: "100%", y2: "100%" }, [
        n("stop", { offset: "0%", "stop-color": "#1E293B", "stop-opacity": "0.94" }),
        n("stop", { offset: "52%", "stop-color": "#0F172A", "stop-opacity": "0.92" }),
        n("stop", { offset: "100%", "stop-color": "#05070D", "stop-opacity": "0.96" }),
      ]),
      n("linearGradient", { id: id("quartzEmerald"), x1: "0%", y1: "0%", x2: "100%", y2: "100%" }, [
        n("stop", { offset: "0%", "stop-color": "#34D399", "stop-opacity": "0.72" }),
        n("stop", { offset: "45%", "stop-color": "#059669", "stop-opacity": "0.52" }),
        n("stop", { offset: "100%", "stop-color": "#062A24", "stop-opacity": "0.86" }),
      ]),
      n("linearGradient", { id: id("quartzAmethyst"), x1: "0%", y1: "0%", x2: "100%", y2: "100%" }, [
        n("stop", { offset: "0%", "stop-color": "#38BDF8", "stop-opacity": "0.62" }),
        n("stop", { offset: "48%", "stop-color": "#6D28D9", "stop-opacity": "0.62" }),
        n("stop", { offset: "100%", "stop-color": "#160B2E", "stop-opacity": "0.88" }),
      ])
    );

    const prismOp = dimOp || (isCompactMenu ? "0.78" : "0.96");
    layers.push(
      n("rect", { width: "1440", height: "900", fill: `url(#${id("rainbowSweep")})`, opacity: dimOp || (isCompactMenu ? "0.64" : "0.88") }),
      n(
        "path",
        {
          class: "scene-aurora-sway",
          d: "M-80,310 C220,165 560,295 880,155 C1150,40 1350,185 1520,105 L1520,420 C1220,485 930,315 620,440 C310,565 60,415 -80,470 Z",
          fill: `url(#${id("prismVeil")})`,
          filter: useFilters ? `url(#${id("prismBlur")})` : undefined,
          opacity: dimOp || (isCompactMenu ? "0.62" : "0.86"),
        },
        shouldSmil ? [smilTranslate("-14 0; 14 -6; -14 0", "14s")] : []
      ),
      n("rect", { width: "1440", height: "900", fill: `url(#${id("crystalHaloL")})` }),
      n("rect", { width: "1440", height: "900", fill: `url(#${id("crystalHaloR")})` })
    );

    layers.push(buildStarsGroup(starCoords, "#E2E8F0", shouldSmil, pal.isMinimal, true));
    const darkJewelDustCoords = [
      [88, 155, 1.3, "#E2E8F0", 0.72],
      [195, 58, 1.1, "#10E8A5", 0.7],
      [258, 198, 1.4, "#A855F7", 0.66],
      [345, 128, 1.0, "#38BDF8", 0.65],
      [485, 76, 1.3, "#10E8A5", 0.58],
      [562, 182, 1.1, "#E2E8F0", 0.66],
      [698, 62, 1.4, "#38BDF8", 0.64],
      [755, 165, 1.0, "#A855F7", 0.56],
      [895, 58, 1.2, "#10E8A5", 0.64],
      [942, 194, 1.3, "#E2E8F0", 0.62],
      [1045, 118, 1.1, "#A855F7", 0.66],
      [1218, 72, 1.4, "#38BDF8", 0.68],
      [1272, 192, 1.1, "#10E8A5", 0.58],
      [1378, 148, 1.3, "#E2E8F0", 0.72],
      [148, 322, 1.1, "#38BDF8", 0.52],
      [1285, 315, 1.2, "#A855F7", 0.56],
    ];
    layers.push(
      n(
        "g",
        { id: id("starDust"), class: "backdrop-stars", opacity: dimOp || (isCompactMenu ? "0.74" : "0.95") },
        darkJewelDustCoords.map(([cx, cy, r, fill, op], idx) =>
          n(
            "circle",
            {
              class: idx % 2 === 0 ? "scene-star scene-twinkle-a" : "scene-star scene-twinkle-b",
              cx,
              cy,
              r,
              fill,
              opacity: op,
            },
            shouldSmil ? [smilOpacity(`${(op * 0.32).toFixed(2)};${op.toFixed(2)};${(op * 0.32).toFixed(2)}`, `${5 + (idx % 4)}s`, `${(idx * 0.4).toFixed(1)}s`)] : []
          )
        )
      )
    );

    const crystalShard = (pts, ridgePts, fillUrl, rimColor = "#38BDF8", op = "0.90") =>
      n("g", { opacity: dimOp || op }, [
        n("polygon", {
          points: pts,
          fill: fillUrl,
          stroke: rimColor,
          "stroke-opacity": "0.55",
          "stroke-width": "1.2",
          "stroke-linejoin": "round",
        }),
        n("polyline", {
          points: ridgePts,
          fill: "none",
          stroke: "#E2E8F0",
          "stroke-opacity": "0.46",
          "stroke-width": "1",
        }),
      ]);

    layers.push(
      n("g", { id: id("quartzLeft"), class: "scene-breathe-glow", opacity: prismOp }, [
        crystalShard("24,845 78,560 142,615 112,845", "78,560 94,700 80,845", `url(#${id("quartzDark")})`, "#10E8A5", "0.92"),
        crystalShard("96,855 156,625 224,675 186,855", "156,625 168,740 152,855", `url(#${id("quartzEmerald")})`, "#34D399", "0.86"),
        crystalShard("168,865 232,685 288,735 245,865", "232,685 234,775 216,865", `url(#${id("quartzAmethyst")})`, "#38BDF8", "0.84"),
        crystalShard("-10,855 44,660 94,710 66,855", "44,660 52,760 36,855", `url(#${id("quartzAmethyst")})`, "#A855F7", "0.80"),
      ]),
      n("g", { id: id("quartzRight"), class: "scene-breathe-glow", opacity: prismOp }, [
        crystalShard("1308,850 1372,540 1435,595 1408,850", "1372,540 1364,695 1378,850", `url(#${id("quartzDark")})`, "#A855F7", "0.92"),
        crystalShard("1232,855 1296,605 1358,660 1326,855", "1296,605 1298,730 1282,855", `url(#${id("quartzAmethyst")})`, "#38BDF8", "0.86"),
        crystalShard("1162,865 1222,670 1278,722 1244,865", "1222,670 1226,768 1210,865", `url(#${id("quartzEmerald")})`, "#10E8A5", "0.82"),
      ]),
      crystalShard("318,242 332,216 346,242 332,272", "332,216 332,272", `url(#${id("quartzEmerald")})`, "#10E8A5", "0.62"),
      crystalShard("1108,214 1124,186 1140,214 1124,246", "1124,186 1124,246", `url(#${id("quartzAmethyst")})`, "#A855F7", "0.60"),
      n("path", {
        d: "M-20,705 C260,645 580,745 920,675 C1180,625 1340,680 1460,655 L1460,900 L-20,900 Z",
        fill: pal.surfHex,
        opacity: dimOp || (isCompactMenu ? "0.80" : "0.90"),
      }),
      n("path", {
        d: "M-20,765 C360,720 710,810 1120,730 C1280,698 1390,728 1460,712 L1460,900 L-20,900 Z",
        fill: pal.voidHex,
        opacity: dimOp || (isCompactMenu ? "0.90" : "0.97"),
      })
    );
    return { defs, layers, pal };
  }

  if (pal.scene === "starry-cosmos") {
    defs.push(
      n("radialGradient", { id: id("cosmosNebulaA"), cx: "24%", cy: "28%", r: "52%" }, [
        n("stop", { offset: "0%", "stop-color": pal.c, "stop-opacity": "0.18" }),
        n("stop", { offset: "48%", "stop-color": "#1E1B4B", "stop-opacity": "0.12" }),
        n("stop", { offset: "100%", "stop-color": "#000000", "stop-opacity": "0" }),
      ]),
      n("radialGradient", { id: id("cosmosNebulaB"), cx: "80%", cy: "76%", r: "48%" }, [
        n("stop", { offset: "0%", "stop-color": pal.p, "stop-opacity": "0.16" }),
        n("stop", { offset: "50%", "stop-color": "#0F172A", "stop-opacity": "0.10" }),
        n("stop", { offset: "100%", "stop-color": "#000000", "stop-opacity": "0" }),
      ])
    );
    layers.push(
      n("rect", { width: "1440", height: "900", fill: `url(#${id("cosmosNebulaA")})` }),
      n("rect", { width: "1440", height: "900", fill: `url(#${id("cosmosNebulaB")})` }),
      buildStarsGroup(starCoords, "#FFFFFF", shouldSmil, pal.isMinimal, true)
    );
    const cosmosField = [
      [62, 84, 1.4, "#FFFFFF", 0.85], [174, 192, 1.0, "#CBD5E1", 0.55], [248, 46, 1.6, "#FFFFFF", 0.78],
      [338, 288, 1.1, "#C084FC", 0.52], [412, 118, 1.5, "#FFFFFF", 0.82], [496, 368, 1.0, "#93C5FD", 0.45],
      [578, 54, 1.2, "#FFFFFF", 0.68], [668, 232, 1.7, "#FFFFFF", 0.88], [744, 114, 1.0, "#E2E8F0", 0.52],
      [838, 304, 1.3, "#A855F7", 0.58], [916, 48, 1.5, "#FFFFFF", 0.84], [1004, 184, 1.0, "#CBD5E1", 0.54],
      [1088, 86, 1.6, "#FFFFFF", 0.80], [1168, 292, 1.1, "#93C5FD", 0.48], [1248, 152, 1.5, "#FFFFFF", 0.86],
      [1332, 58, 1.2, "#C084FC", 0.62], [1396, 236, 1.4, "#FFFFFF", 0.74], [134, 520, 1.1, "#FFFFFF", 0.46],
      [392, 610, 1.3, "#CBD5E1", 0.42], [712, 560, 1.2, "#FFFFFF", 0.50], [1032, 635, 1.4, "#A855F7", 0.45],
      [1296, 545, 1.2, "#FFFFFF", 0.52],
    ];
    layers.push(
      n(
        "g",
        { id: id("cosmosStarfield"), class: "backdrop-stars", opacity: dimOp || (isCompactMenu ? "0.78" : "0.98") },
        cosmosField.map(([cx, cy, r, fill, op], idx) =>
          n(
            "circle",
            {
              class: idx % 2 === 0 ? "scene-star scene-twinkle-a" : "scene-star scene-twinkle-b",
              cx,
              cy,
              r,
              fill,
              opacity: op,
            },
            shouldSmil ? [smilOpacity(`${(op * 0.25).toFixed(2)};${op.toFixed(2)};${(op * 0.25).toFixed(2)}`, `${4 + (idx % 5)}s`, `${(idx * 0.35).toFixed(1)}s`)] : []
          )
        )
      )
    );
    return { defs, layers, pal };
  }

  // phoenix-halo (Sunset Phoenix — solar crest + soft silk flame wing plumes)
  if (useFilters) {
    defs.push(
      n("filter", { id: id("phoenixBlur"), x: "-30%", y: "-30%", width: "160%", height: "160%" }, [
        n("feGaussianBlur", { stdDeviation: String(blurRadiusLarge) }),
      ]),
      n("filter", { id: id("plumeSilk"), x: "-25%", y: "-25%", width: "150%", height: "150%" }, [
        n("feGaussianBlur", { stdDeviation: String(blurRadiusMed) }),
      ])
    );
  }
  defs.push(
    n("linearGradient", { id: id("wingOuter"), x1: "100%", y1: "100%", x2: "0%", y2: "0%" }, [
      n("stop", { offset: "0%", "stop-color": pal.s, "stop-opacity": "0.4" }),
      n("stop", { offset: "45%", "stop-color": pal.p, "stop-opacity": "0.28" }),
      n("stop", { offset: "82%", "stop-color": pal.c, "stop-opacity": "0.08" }),
      n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0" }),
    ]),
    n("linearGradient", { id: id("wingInner"), x1: "92%", y1: "96%", x2: "10%", y2: "8%" }, [
      n("stop", { offset: "0%", "stop-color": pal.s, "stop-opacity": "0.42" }),
      n("stop", { offset: "42%", "stop-color": pal.p, "stop-opacity": "0.22" }),
      n("stop", { offset: "78%", "stop-color": pal.c, "stop-opacity": "0.06" }),
      n("stop", { offset: "100%", "stop-color": pal.voidHex, "stop-opacity": "0" }),
    ]),
    n("radialGradient", { id: id("phoenixSun"), cx: "50%", cy: "50%", r: "50%" }, [
      n("stop", { offset: "0%", "stop-color": "#ffe29a", "stop-opacity": "0.86" }),
      n("stop", { offset: "45%", "stop-color": pal.s, "stop-opacity": "0.52" }),
      n("stop", { offset: "78%", "stop-color": pal.p, "stop-opacity": "0.24" }),
      n("stop", { offset: "100%", "stop-color": pal.c, "stop-opacity": "0" }),
    ])
  );
  layers.push(buildStarsGroup(starCoords, pal.star, shouldSmil, pal.isMinimal, false));
  layers.push(
    n(
      "circle",
      {
        class: "scene-corona-group",
        cx: "1060",
        cy: "495",
        r: "225",
        fill: `url(#${id("phoenixSun")})`,
        filter: useFilters ? `url(#${id("phoenixBlur")})` : undefined,
        opacity: dimOp || (isCompactMenu ? "0.72" : "0.9"),
      },
      shouldSmil ? [smilOpacity("0.68;0.96;0.68", "9s")] : []
    ),
    n(
      "g",
      {
        class: "scene-aurora-sway",
        filter: useFilters ? `url(#${id("plumeSilk")})` : undefined,
        opacity: useFilters ? dimOp || (isCompactMenu ? "0.72" : "0.88") : undefined,
      },
      [
        n("path", {
          d: "M1080,530 C910,490 660,360 320,160 C520,335 760,500 1045,575 Z",
          fill: `url(#${id("wingOuter")})`,
          opacity: useFilters ? undefined : dimOp || (isCompactMenu ? "0.72" : "0.88"),
        }),
        n(
          "path",
          {
            d: "M1085,530 C935,445 730,275 450,95 C610,255 815,445 1055,562 Z",
            fill: `url(#${id("wingInner")})`,
            opacity: useFilters ? "0.78" : dimOp || (isCompactMenu ? "0.56" : "0.7"),
          },
          shouldSmil ? [smilTranslate("0 0; -14 -6; 0 0", "11s")] : []
        ),
        n(
          "path",
          {
            d: "M1070,525 C985,390 880,195 725,45 C835,210 945,395 1060,545 Z",
            fill: `url(#${id("wingInner")})`,
            opacity: useFilters ? "0.64" : dimOp || (isCompactMenu ? "0.46" : "0.58"),
          },
          shouldSmil ? [smilTranslate("0 0; 10 -8; 0 0", "13s")] : []
        ),
        n("path", {
          d: "M1090,530 C1210,445 1350,310 1480,175 C1390,320 1260,470 1110,565 Z",
          fill: `url(#${id("wingOuter")})`,
          opacity: useFilters ? "0.58" : dimOp || (isCompactMenu ? "0.42" : "0.52"),
        }),
      ]
    ),
    n("path", {
      d: "M-20,655 C340,565 690,695 1060,595 C1240,545 1370,585 1460,565 L1460,900 L-20,900 Z",
      fill: pal.surfHex,
      opacity: dimOp || (isCompactMenu ? "0.74" : "0.86"),
    }),
    n("path", {
      d: "M-20,735 C380,680 730,785 1130,695 C1280,660 1390,692 1460,678 L1460,900 L-20,900 Z",
      fill: pal.voidHex,
      opacity: dimOp || (isCompactMenu ? "0.84" : "0.95"),
    })
  );
  return { defs, layers, pal };
}

function attrsToXml(attrs) {
  return Object.entries(attrs || {})
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => ` ${k}="${String(v).replace(/["&<>]/g, "")}"`)
    .join("");
}

function nodeToXml(node) {
  const open = `<${node.tag}${attrsToXml(node.attrs)}`;
  if (!node.children || node.children.length === 0) {
    return `${open}/>`;
  }
  return `${open}>${node.children.map(nodeToXml).join("")}</${node.tag}>`;
}

/**
 * Serialize a pure `<svg>` markup string for CSS `url("data:image/svg+xml,...")`.
 */
export function buildSceneSvgString(theme, opts = {}) {
  const { defs, layers } = buildSceneTree(theme, opts);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">` +
    `<defs>${defs.map(nodeToXml).join("")}</defs>` +
    layers.map(nodeToXml).join("") +
    `</svg>`
  );
}

/**
 * Mount the active theme scene directly into an inline DOM `<svg>` element without `innerHTML`.
 */
export function mountSceneIntoSvg(svgEl, doc, theme, opts = {}) {
  if (!svgEl || !doc) return;
  const { defs, layers } = buildSceneTree(theme, { ...opts, variant: "page", animate: false });

  const toDom = (node) => {
    const el = doc.createElementNS(SVG_NS, node.tag);
    for (const [k, v] of Object.entries(node.attrs || {})) {
      if (v !== undefined && v !== null) {
        el.setAttribute(k, String(v));
      }
    }
    for (const child of node.children || []) {
      el.appendChild(toDom(child));
    }
    return el;
  };

  const defsEl = doc.createElementNS(SVG_NS, "defs");
  for (const d of defs) defsEl.appendChild(toDom(d));

  const fragment = doc.createDocumentFragment();
  fragment.appendChild(defsEl);
  for (const layer of layers) fragment.appendChild(toDom(layer));
  svgEl.replaceChildren(fragment);
}
