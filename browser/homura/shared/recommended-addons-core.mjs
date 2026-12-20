/**
 * Pure catalog and helper utilities for Homura's curated about:addons
 * Recommendations view. All add-ons are zero-bloat, verified AMO extensions
 * selected to complement (never duplicate) Homura's built-in stack.
 */

export const CURATED_ADDON_CATEGORIES = Object.freeze([
  { id: "all", label: "All Curated" },
  { id: "privacy", label: "Privacy & Tracking" },
  { id: "streaming", label: "YouTube & Media" },
  { id: "security", label: "Vaults & Utility" },
]);

export const CURATED_RECOMMENDED_ADDONS = Object.freeze([
  {
    id: "sponsorBlocker@ajay.app",
    slug: "sponsorblock",
    name: "SponsorBlock",
    author: "Ajay Ramachandran",
    category: "streaming",
    categoryLabel: "YouTube & Media",
    ramBadge: "Featherlight",
    accent: "#ef4444",
    dailyUsersLabel: "830K+ users",
    summary:
      "Automatically skips in-video sponsors, intros, outros, and reminders on YouTube. Pairs with Streaming Shield & Video Grabber.",
    iconPaths: [
      "M12 2L4 5.5v6.5c0 5.1 3.4 9.6 8 10.9 4.6-1.3 8-5.8 8-10.9V5.5L12 2z",
      "M10 9.5l5 2.5-5 2.5V9.5z",
    ],
  },
  {
    id: "{446900e4-71c2-419f-a6a7-df9c091e268b}",
    slug: "bitwarden-password-manager",
    name: "Bitwarden Password Manager",
    author: "Bitwarden",
    category: "security",
    categoryLabel: "Vaults & Utility",
    ramBadge: "Low RAM",
    accent: "#3b82f6",
    dailyUsersLabel: "1M+ users",
    summary:
      "Open-source, zero-knowledge cross-device password and passkey manager. Complements Homura without Mozilla Cloud accounts.",
    iconPaths: [
      "M12 2.5L4.5 5.5v6.2c0 5 3.3 9.2 7.5 10.3 4.2-1.1 7.5-5.3 7.5-10.3V5.5L12 2.5z",
      "M12 6v12",
    ],
  },
  {
    id: "{74145f27-f039-47ce-a470-a662b129930a}",
    slug: "clearurls",
    name: "ClearURLs",
    author: "Kevin Roebert",
    category: "privacy",
    categoryLabel: "Privacy & Tracking",
    ramBadge: "~2 MB",
    accent: "#f59e0b",
    dailyUsersLabel: "510K+ users",
    summary:
      "Automatically strips 250+ affiliate, referrer, and click-tracking query parameters across every link and redirect in transit.",
    iconPaths: [
      "M10 13a5 5 0 0 0 7.54.54l2.12-2.12a5 5 0 0 0-7.07-7.07l-1.2 1.2",
      "M14 11a5 5 0 0 0-7.54-.54l-2.12 2.12a5 5 0 0 0 7.07 7.07l1.2-1.2",
      "M4 4l16 16",
    ],
  },
  {
    id: "{b86e4813-687a-43e6-ab65-0bde4ab75758}",
    slug: "localcdn-fork-of-decentraleyes",
    name: "LocalCDN",
    author: "nobody",
    category: "privacy",
    categoryLabel: "Privacy & Tracking",
    ramBadge: "Lightweight",
    accent: "#10b981",
    dailyUsersLabel: "19K+ users",
    summary:
      "Intercepts external Google, Cloudflare, and jsDelivr library calls and serves local cached bundles cleanly alongside uBlock Origin.",
    iconPaths: [
      "M13 2L4 14h7l-1 8 9-12h-7l1-8z",
    ],
  },
  {
    id: "CookieAutoDelete@kennydo.com",
    slug: "cookie-autodelete",
    name: "Cookie AutoDelete",
    author: "CAD Team",
    category: "privacy",
    categoryLabel: "Privacy & Tracking",
    ramBadge: "Featherlight",
    accent: "#fb923c",
    dailyUsersLabel: "155K+ users",
    summary:
      "Automatically purges unused site cookies and storage shortly after closing a tab while preserving your trusted allowlist.",
    iconPaths: [
      "M3 6h18",
      "M8 6V4h8v2",
      "M6 6l1 14h10l1-14",
      "M10 11v5",
      "M14 11v5",
    ],
  },
  {
    id: "gdpr@cavi.au.dk",
    slug: "consent-o-matic",
    name: "Consent-O-Matic",
    author: "CAVI Aarhus University",
    category: "privacy",
    categoryLabel: "Privacy & Tracking",
    ramBadge: "Featherlight",
    accent: "#8b5cf6",
    dailyUsersLabel: "140K+ users",
    summary:
      "Automatically fills out GDPR cookie consent popups on supported websites by selecting Necessary Only preferences cleanly.",
    iconPaths: [
      "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
      "M9 12l2 2 4-4",
    ],
  },
  {
    id: "simple-translate@sienori",
    slug: "simple-translate",
    name: "Simple Translate",
    author: "sienori",
    category: "security",
    categoryLabel: "Vaults & Utility",
    ramBadge: "Zero Idle RAM",
    accent: "#06b6d4",
    dailyUsersLabel: "250K+ users",
    summary:
      "Fast on-demand popup translation for highlighted text or pages without loading Firefox's heavy built-in local AI translation models.",
    iconPaths: [
      "M5 8l6 6",
      "M4 14l6-6 2-3",
      "M2 5h12",
      "M7 2h1",
      "M14 20l4-9 4 9",
      "M15.5 17h5",
    ],
  },
  {
    id: "deArrow@ajay.app",
    slug: "dearrow",
    name: "DeArrow",
    author: "Ajay Ramachandran",
    category: "streaming",
    categoryLabel: "YouTube & Media",
    ramBadge: "Featherlight",
    accent: "#ec4899",
    dailyUsersLabel: "35K+ users",
    summary:
      "Replaces sensationalized YouTube thumbnails and clickbait titles with clean community titles and real video frames.",
    iconPaths: [
      "M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z",
      "M9.5 15.5l2.5-7 2.5 7",
      "M10.3 13.5h3.4",
    ],
  },
  {
    id: "keepassxc-browser@keepassxc.org",
    slug: "keepassxc-browser",
    name: "KeePassXC-Browser",
    author: "KeePassXC Team",
    category: "security",
    categoryLabel: "Vaults & Utility",
    ramBadge: "Tiny",
    accent: "#22c55e",
    dailyUsersLabel: "160K+ users",
    summary:
      "100% local offline credential autofill linked directly to your encrypted KeePassXC .kdbx database with zero cloud dependencies.",
    iconPaths: [
      "M7 15a5 5 0 1 1 4.9-6H21v4h-3v3h-3v-3h-3.1A5 5 0 0 1 7 15z",
    ],
  },
  {
    id: "{aecec67f-0d10-4fa7-b7c7-609a2db280cf}",
    slug: "violentmonkey",
    name: "Violentmonkey",
    author: "gera2ld",
    category: "security",
    categoryLabel: "Vaults & Utility",
    ramBadge: "Tiny",
    accent: "#a855f7",
    dailyUsersLabel: "220K+ users",
    summary:
      "Open-source GPLv3 userscript manager with zero analytics. Tweak page layouts cleanly while keeping browser memory lean.",
    iconPaths: [
      "M8 6L3 12l5 6",
      "M16 6l5 6-5 6",
      "M14 4l-4 16",
    ],
  },
]);

export function getCuratedAddonById(id) {
  if (typeof id !== "string" || !id.trim()) return null;
  return CURATED_RECOMMENDED_ADDONS.find((item) => item.id === id.trim()) || null;
}

export function filterCuratedAddons(category = "all", query = "") {
  const cat = String(category || "all").toLowerCase().trim();
  const q = String(query || "").toLowerCase().trim();
  return CURATED_RECOMMENDED_ADDONS.filter((item) => {
    if (cat !== "all" && item.category !== cat) return false;
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.author.toLowerCase().includes(q) ||
      item.categoryLabel.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q)
    );
  });
}

export function buildAmoListingUrl(slug) {
  const clean = String(slug || "").trim().replace(/[^a-z0-9-]/gi, "");
  return clean ? `https://addons.mozilla.org/firefox/addon/${clean}/` : "https://addons.mozilla.org/";
}

export function buildAmoApiUrl(slug) {
  const clean = String(slug || "").trim().replace(/[^a-z0-9-]/gi, "");
  return clean ? `https://addons.mozilla.org/api/v5/addons/addon/${clean}/` : "";
}

export const ALLOWED_INTERNAL_THEMES = new Set([
  "default-theme@mozilla.org",
  "firefox-compact-dark@mozilla.org",
]);

const KNOWN_THEME_CONFLICTS = new Map([
  [
    "ATBC@EasonWong",
    {
      kind: "theme-extension",
      recommendedAction: "themeforge",
      recommendedLabel: "Open Theme Forge",
      detail:
        "Dynamically overrides toolbar & tab-bar colors, which conflicts with Homura's Theme Forge palettes and glass bars.",
    },
  ],
  [
    "FirefoxColor@mozilla.com",
    {
      kind: "theme-extension",
      recommendedAction: "themeforge",
      recommendedLabel: "Open Theme Forge",
      detail:
        "Replaces browser theme tokens & background artwork, breaking Theme Forge scenes and floating pill tabs.",
    },
  ],
  [
    "vivaldifox@vivaldifox.com",
    {
      kind: "theme-extension",
      recommendedAction: "themeforge",
      recommendedLabel: "Open Theme Forge",
      detail:
        "Rewrites tab & toolbar themes dynamically, conflicting with Homura's Theme Forge and thermal tab badges.",
    },
  ],
  [
    "addon@darkreader.org",
    {
      kind: "dark-mode-extension",
      recommendedAction: "obsidian",
      recommendedLabel: "Open Obsidian Settings",
      detail:
        "Duplicates Homura's built-in Obsidian Smart Dark Mode while adding significant per-tab RAM & CPU overhead.",
    },
  ],
  [
    "jid1-QoMgA23G3J5Ffw@jetpack",
    {
      kind: "dark-mode-extension",
      recommendedAction: "obsidian",
      recommendedLabel: "Open Obsidian Settings",
      detail:
        "Conflicts with Homura's built-in Obsidian Smart Dark Mode and Theme Forge surface tokens.",
    },
  ],
  [
    "{8c5c8c9e-e6c7-470c-85fb-e86cd58308ef}",
    {
      kind: "dark-mode-extension",
      recommendedAction: "obsidian",
      recommendedLabel: "Open Obsidian Settings",
      detail:
        "Conflicts with Homura's built-in Obsidian Smart Dark Mode.",
    },
  ],
  [
    "dark-background-light-text@khodzhaev",
    {
      kind: "dark-mode-extension",
      recommendedAction: "obsidian",
      recommendedLabel: "Open Obsidian Settings",
      detail:
        "Conflicts with Homura's built-in Obsidian Smart Dark Mode and increases page style memory usage.",
    },
  ],
]);

export function detectThemeCompatibilityConflict({
  id = "",
  type = "",
  name = "",
  permissions = [],
} = {}) {
  const cleanId = String(id || "").trim();
  const cleanType = String(type || "").toLowerCase().trim();
  const cleanName = String(name || "").trim();
  const permList = Array.isArray(permissions)
    ? permissions.map((p) => String(p).toLowerCase())
    : [];

  if (cleanId && ALLOWED_INTERNAL_THEMES.has(cleanId)) {
    return null;
  }

  if (cleanType === "theme") {
    const label = cleanName || "External Firefox Theme";
    return {
      conflict: true,
      kind: "theme",
      addonId: cleanId,
      addonName: label,
      title: "Incompatible Firefox Theme Blocked",
      reason: `"${label}" is an external Firefox theme that overrides Theme Forge's animated scenes, glass transparency, and floating pill tabs.`,
      recommendedAction: "themeforge",
      recommendedLabel: "Open Theme Forge",
    };
  }

  if (cleanId && KNOWN_THEME_CONFLICTS.has(cleanId)) {
    const info = KNOWN_THEME_CONFLICTS.get(cleanId);
    const label = cleanName || cleanId;
    return {
      conflict: true,
      kind: info.kind,
      addonId: cleanId,
      addonName: label,
      title:
        info.kind === "dark-mode-extension"
          ? "Redundant Appearance Extension Blocked"
          : "Theme-Changing Extension Blocked",
      reason: `"${label}" — ${info.detail}`,
      recommendedAction: info.recommendedAction,
      recommendedLabel: info.recommendedLabel,
    };
  }

  if (permList.includes("theme")) {
    const label = cleanName || "Theme Extension";
    return {
      conflict: true,
      kind: "theme-extension",
      addonId: cleanId,
      addonName: label,
      title: "Theme-Changing Extension Blocked",
      reason: `"${label}" requests browser theme permissions, which conflict with Homura's Theme Forge chrome styling and break transparent toolbars.`,
      recommendedAction: "themeforge",
      recommendedLabel: "Open Theme Forge",
    };
  }

  if (
    /^(?:adaptive tab bar color|firefox color|dark reader|midnight lizard|dark background and light text|vivaldifox|chrome mask)/i.test(
      cleanName
    )
  ) {
    const isDarkMode = /dark reader|midnight lizard|dark background/i.test(cleanName);
    return {
      conflict: true,
      kind: isDarkMode ? "dark-mode-extension" : "theme-extension",
      addonId: cleanId,
      addonName: cleanName,
      title: isDarkMode ? "Redundant Appearance Extension Blocked" : "Theme-Changing Extension Blocked",
      reason: isDarkMode
        ? `"${cleanName}" duplicates Homura's built-in Obsidian Smart Dark Mode and increases RAM usage across tabs.`
        : `"${cleanName}" modifies browser theme colors, which conflicts with Homura's Theme Forge palettes and glass bars.`,
      recommendedAction: isDarkMode ? "obsidian" : "themeforge",
      recommendedLabel: isDarkMode ? "Open Obsidian Settings" : "Open Theme Forge",
    };
  }

  return null;
}
