/**
 * Shared Homura top-right toolbar button catalog and pin-state helpers.
 * Used by HomuraBootstrap, HomuraPagesParent, Settings UI, and unit tests.
 */

export const TOOLBAR_BUTTON_DEFS = Object.freeze([
  {
    id: "workspaces",
    domId: "homura-workspace-btn",
    label: "Workspaces",
    desc: "Switch sleep-backed 0 MB tab groups",
    defaultPinned: true,
  },
  {
    id: "ram",
    domId: "homura-ram-chip",
    label: "Total RAM & Extinguish",
    desc: "Memory gauge — hover for total, click to free idle RAM",
    defaultPinned: true,
  },
  {
    id: "bookmarks",
    domId: "homura-bookmarks-btn",
    label: "Bookmarks Hub",
    desc: "Saved sites, + Add & folder filters",
    defaultPinned: true,
  },
  {
    id: "downloads",
    domId: "homura-downloads-btn",
    label: "Downloads",
    desc: "Active downloads & quick file open",
    defaultPinned: true,
  },
  {
    id: "shield",
    domId: "homura-anti-ai-btn",
    label: "Site Shield",
    desc: "Anti-AI, Auto Dark, Streaming Lock, Calls & Nuke",
    defaultPinned: true,
  },
  {
    id: "timetravel",
    domId: "homura-timetravel-btn",
    label: "Time Travel",
    desc: "Wayback archive popdown & URL masking",
    defaultPinned: true,
  },
  {
    id: "darkmode",
    domId: "homura-darkmode-btn",
    label: "Auto Dark Mode",
    desc: "1-click Obsidian Web toggle for current host",
    defaultPinned: false,
  },
  {
    id: "burner",
    domId: "homura-burner-btn",
    label: "Burner Tab",
    desc: "Self-wiping isolated tab",
    defaultPinned: false,
  },
  {
    id: "split",
    domId: "homura-split-btn",
    label: "Split View",
    desc: "Side-by-side tab panes (Ctrl+Alt+S)",
    defaultPinned: false,
  },
  {
    id: "reader",
    domId: "homura-reader-btn",
    label: "Reader Mode",
    desc: "Clean article view (Ctrl+Alt+R)",
    defaultPinned: false,
  },
  {
    id: "screenshot",
    domId: "homura-screenshot-btn",
    label: "Screenshot PNG",
    desc: "Capture viewport to Downloads (Ctrl+Shift+S)",
    defaultPinned: false,
  },
  {
    id: "themeforge",
    domId: "homura-themeforge-btn",
    label: "Theme Forge",
    desc: "Live palette & chrome studio",
    defaultPinned: false,
  },
  {
    id: "settings",
    domId: "homura-settings-btn",
    label: "Settings",
    desc: "Privacy, Performance & Engine Internals",
    defaultPinned: false,
  },
]);

export const DEFAULT_PINNED_TOOLBAR_BUTTONS = Object.freeze(
  TOOLBAR_BUTTON_DEFS.filter((b) => b.defaultPinned).map((b) => b.id)
);

const VALID_TOOLBAR_IDS = new Set(TOOLBAR_BUTTON_DEFS.map((b) => b.id));

/**
 * Normalize a JSON string or array of pinned toolbar button IDs cleanly.
 * Preserves an explicit empty array when the user unpins all icons.
 * @param {string|string[]|null|undefined} raw
 * @returns {string[]}
 */
export function parsePinnedToolbarButtons(raw) {
  let list = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        list = JSON.parse(trimmed);
      } catch {
        return [...DEFAULT_PINNED_TOOLBAR_BUTTONS];
      }
    } else if (/^[a-z0-9_,\s-]+$/i.test(trimmed)) {
      list = trimmed.split(",").map((s) => s.trim()).filter(Boolean);
    } else {
      return [...DEFAULT_PINNED_TOOLBAR_BUTTONS];
    }
  }
  if (!Array.isArray(list)) {
    return [...DEFAULT_PINNED_TOOLBAR_BUTTONS];
  }
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const id = String(item || "").trim();
    if (VALID_TOOLBAR_IDS.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/**
 * Toggle or explicitly set pin state for a toolbar button, returning canonical order.
 * @param {string|string[]} currentList
 * @param {string} buttonId
 * @param {boolean} [pinned]
 * @returns {string[]}
 */
export function toggleToolbarButtonPin(currentList, buttonId, pinned) {
  const cur = new Set(parsePinnedToolbarButtons(currentList));
  if (!VALID_TOOLBAR_IDS.has(buttonId)) return TOOLBAR_BUTTON_DEFS.map((d) => d.id).filter((id) => cur.has(id));
  const shouldPin = pinned === undefined ? !cur.has(buttonId) : Boolean(pinned);
  if (shouldPin) cur.add(buttonId);
  else cur.delete(buttonId);
  return TOOLBAR_BUTTON_DEFS.map((d) => d.id).filter((id) => cur.has(id));
}
