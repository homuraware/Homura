/**
 * Pure core helpers for Homura Sleep-Backed Workspaces and Ephemeral Closed-Tab Undo.
 */

export const DEFAULT_WORKSPACES = Object.freeze([
  { id: "general", name: "General", color: "#ea582a" },
  { id: "work", name: "Work", color: "#38bdf8" },
  { id: "media", name: "Media", color: "#f43f5e" },
  { id: "research", name: "Research", color: "#a78bfa" },
]);

export const WORKSPACE_COLORS = Object.freeze([
  "#ea582a",
  "#38bdf8",
  "#f43f5e",
  "#a78bfa",
  "#10b981",
  "#f59e0b",
]);

const DEFAULT_IDS = new Set(DEFAULT_WORKSPACES.map((w) => w.id));

export function parseCustomWorkspaces(rawJson) {
  let arr = [];
  if (Array.isArray(rawJson)) {
    arr = rawJson;
  } else if (typeof rawJson === "string" && rawJson.trim()) {
    try {
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      arr = [];
    }
  }
  const seen = new Set(DEFAULT_IDS);
  const out = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const rawId = String(item.id || "").trim().toLowerCase();
    const id = rawId.startsWith("ws-") && /^ws-[a-z0-9-]+$/.test(rawId) ? rawId : "";
    const name = String(item.name || "").trim().slice(0, 24);
    const color = /^#[0-9a-f]{6}$/i.test(String(item.color || ""))
      ? String(item.color)
      : WORKSPACE_COLORS[out.length % WORKSPACE_COLORS.length];
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name, color, custom: true });
    if (out.length >= 8) break;
  }
  return out;
}

export function getAllWorkspaces(customList = []) {
  return [...DEFAULT_WORKSPACES, ...parseCustomWorkspaces(customList)];
}

export function addCustomWorkspace(customList, name, color) {
  const existing = parseCustomWorkspaces(customList);
  const cleanName = String(name || "").trim().slice(0, 24);
  if (!cleanName || existing.length >= 8) return existing;
  const baseSlug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "group";
  let id = `ws-${baseSlug}`;
  let idx = 2;
  const used = new Set(existing.map((w) => w.id));
  while (used.has(id)) {
    id = `ws-${baseSlug}-${idx++}`;
  }
  const pickedColor = /^#[0-9a-f]{6}$/i.test(String(color || ""))
    ? String(color)
    : WORKSPACE_COLORS[(existing.length + 1) % WORKSPACE_COLORS.length];
  return [...existing, { id, name: cleanName, color: pickedColor, custom: true }];
}

export function removeCustomWorkspace(customList, id) {
  const target = String(id || "").trim().toLowerCase();
  if (!target || DEFAULT_IDS.has(target)) return parseCustomWorkspaces(customList);
  return parseCustomWorkspaces(customList).filter((w) => w.id !== target);
}

export function normalizeWorkspaceId(raw, customList = null) {
  const clean = String(raw || "").trim().toLowerCase();
  if (DEFAULT_IDS.has(clean)) return clean;
  if (clean.startsWith("ws-") && /^ws-[a-z0-9-]+$/.test(clean)) {
    if (!customList || customList.some((w) => w.id === clean)) {
      return clean;
    }
  }
  return "general";
}

export function getWorkspaceMeta(id, customList = null) {
  const all = customList ? getAllWorkspaces(customList) : DEFAULT_WORKSPACES;
  const normalized = normalizeWorkspaceId(id, all);
  return all.find((w) => w.id === normalized) || DEFAULT_WORKSPACES[0];
}

/**
 * Determine which tabs remain visible vs sleeping when switching active workspace.
 * Pinned tabs stay visible across every workspace; hidden tabs are eligible for Ash sleep.
 */
export function resolveWorkspaceTabVisibility(tabs, activeWorkspaceId, customList = null) {
  const all = customList ? getAllWorkspaces(customList) : null;
  const activeId = normalizeWorkspaceId(activeWorkspaceId, all);
  return (Array.isArray(tabs) ? tabs : []).map((tab) => {
    const tabWs = normalizeWorkspaceId(tab.workspaceId, all);
    const visible = Boolean(tab.pinned) || tabWs === activeId;
    return {
      id: tab.id,
      visible,
      shouldSleep: !visible && !tab.burner && !tab.shielded,
    };
  });
}

/**
 * Push a closed tab onto the RAM-only per-window undo stack.
 * Automatically ignores Burner tabs and non-http/internal blank pages.
 */
export function pushEphemeralClosedTab(stack, tabInfo, maxEntries = 15) {
  const next = Array.isArray(stack) ? [...stack] : [];
  if (!tabInfo || tabInfo.burner) return next;
  const url = String(tabInfo.url || "").trim();
  if (!/^https?:\/\//i.test(url)) return next;
  next.unshift({
    url,
    title: String(tabInfo.title || url).slice(0, 120),
    workspaceId: normalizeWorkspaceId(tabInfo.workspaceId),
    closedAt: Number(tabInfo.closedAt) || Date.now(),
  });
  return next.slice(0, Math.max(1, maxEntries));
}

export function popEphemeralClosedTab(stack) {
  const next = Array.isArray(stack) ? [...stack] : [];
  const item = next.shift() || null;
  return { item, stack: next };
}
