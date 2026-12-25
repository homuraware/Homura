/**
 * profiles-core.mjs — Pure helpers for Homura's multi-profile registry,
 * avatar presets, slug generation, and startup picker resolution.
 */

export const DEFAULT_PROFILE_NAME = "Primary";
export const GUEST_PROFILE_NAME = "Guest";

export const AVATAR_PRESETS = Object.freeze([
  {
    id: "flame",
    label: "Flame",
    color: "#ff5a1f",
    paths: [
      "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z",
    ],
  },
  {
    id: "nova",
    label: "Nova",
    color: "#f43f5e",
    paths: [
      "M12 2v4",
      "M12 18v4",
      "M4.93 4.93l2.83 2.83",
      "M16.24 16.24l2.83 2.83",
      "M2 12h4",
      "M18 12h4",
      "M4.93 19.07l2.83-2.83",
      "M16.24 7.76l2.83-2.83",
    ],
  },
  {
    id: "shield",
    label: "Shield",
    color: "#8b5cf6",
    paths: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"],
  },
  {
    id: "bolt",
    label: "Bolt",
    color: "#f59e0b",
    paths: ["M13 2 3 14h9l-1 8 10-12h-9l1-8z"],
  },
  {
    id: "moon",
    label: "Moon",
    color: "#38bdf8",
    paths: ["M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"],
  },
  {
    id: "spark",
    label: "Spark",
    color: "#ec4899",
    paths: [
      "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z",
    ],
  },
  {
    id: "leaf",
    label: "Leaf",
    color: "#10b981",
    paths: [
      "M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z",
      "M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12",
    ],
  },
  {
    id: "crown",
    label: "Crown",
    color: "#fb923c",
    paths: ["M2 17h20l-2-9-5 4-3-6-3 6-5-4-2 9z", "M4 21h16"],
  },
]);

export const GUEST_AVATAR_PRESET = Object.freeze({
  id: "guest",
  label: "Guest",
  color: "#a78bfa",
  paths: [
    "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2",
    "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  ],
});

export function getAvatarPreset(avatarId) {
  if (avatarId === "guest") return GUEST_AVATAR_PRESET;
  return AVATAR_PRESETS.find((p) => p.id === avatarId) || AVATAR_PRESETS[0];
}

export function normalizeProfilePathKey(pathStr) {
  return String(pathStr || "")
    .trim()
    .replace(/[\\/]+/g, "\\")
    .replace(/\\+$/, "")
    .toLowerCase();
}

export function sanitizeProfileName(raw, fallback = DEFAULT_PROFILE_NAME) {
  const cleaned = String(raw || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 36);
  return cleaned || fallback;
}

export function slugifyProfileId(name, existingIds = []) {
  const used = new Set((existingIds || []).map((id) => String(id).toLowerCase()));
  used.add("guest");
  used.add("default");

  let base = String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28);
  if (!base) base = "profile";
  if (!used.has(base)) return base;

  let n = 2;
  while (used.has(`${base}-${n}`)) {
    n += 1;
  }
  return `${base}-${n}`;
}

export function createInitialRegistry({
  primaryPath,
  primaryName = DEFAULT_PROFILE_NAME,
  primaryAvatar = "flame",
  now = Date.now(),
} = {}) {
  const entry = {
    id: "primary",
    name: sanitizeProfileName(primaryName, DEFAULT_PROFILE_NAME),
    avatar: getAvatarPreset(primaryAvatar).id,
    path: String(primaryPath || "").trim(),
    isPrimary: true,
    createdAt: now,
    lastUsedAt: now,
  };
  return {
    version: 1,
    showPickerOnStartup: false,
    activeId: entry.id,
    skipStartupPickerUntil: 0,
    skipProfileId: "",
    profiles: [entry],
  };
}

export function normalizeRegistry(raw, currentPath, now = Date.now()) {
  const fallbackPath = String(currentPath || "").trim();
  const rawProfiles = Array.isArray(raw?.profiles) ? raw.profiles : [];
  const cleanProfiles = [];
  const seenIds = new Set();

  for (const item of rawProfiles) {
    if (!item || typeof item !== "object") continue;
    const itemPath = String(item.path || "").trim();
    if (!itemPath) continue;
    const id = String(item.id || "").trim() || slugifyProfileId(item.name, [...seenIds]);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    cleanProfiles.push({
      id,
      name: sanitizeProfileName(item.name, id === "primary" ? DEFAULT_PROFILE_NAME : "Profile"),
      avatar: getAvatarPreset(item.avatar).id,
      path: itemPath,
      isPrimary: Boolean(item.isPrimary || id === "primary"),
      createdAt: Number(item.createdAt) || now,
      lastUsedAt: Number(item.lastUsedAt) || now,
    });
  }

  if (!cleanProfiles.length) {
    return createInitialRegistry({ primaryPath: fallbackPath, now });
  }

  if (!cleanProfiles.some((p) => p.isPrimary)) {
    cleanProfiles[0].isPrimary = true;
  }

  let active = resolveProfileByPath(cleanProfiles, fallbackPath);
  if (!active && fallbackPath) {
    const newId = slugifyProfileId("profile", [...seenIds]);
    active = {
      id: newId,
      name: "Imported Profile",
      avatar: "nova",
      path: fallbackPath,
      isPrimary: false,
      createdAt: now,
      lastUsedAt: now,
    };
    cleanProfiles.push(active);
  } else if (active) {
    active.lastUsedAt = now;
  }

  return {
    version: 1,
    showPickerOnStartup: Boolean(raw?.showPickerOnStartup),
    activeId: active?.id || cleanProfiles[0].id,
    skipStartupPickerUntil: Number(raw?.skipStartupPickerUntil) || 0,
    skipProfileId: String(raw?.skipProfileId || ""),
    profiles: cleanProfiles,
  };
}

export function resolveProfileByPath(profiles, targetPath) {
  const key = normalizeProfilePathKey(targetPath);
  if (!key || !Array.isArray(profiles)) return null;
  return profiles.find((p) => normalizeProfilePathKey(p.path) === key) || null;
}

export function joinProfileChildPath(baseDir, id) {
  const cleanBase = String(baseDir || "").replace(/[\\/]+$/, "");
  const sep = cleanBase.includes("\\") ? "\\" : "/";
  return `${cleanBase}${sep}${id}`;
}

export function addProfileToRegistry(
  registry,
  { name, avatar = "nova", baseProfilesDir, now = Date.now() }
) {
  const cleanName = sanitizeProfileName(name, "New Profile");
  const existingIds = (registry?.profiles || []).map((p) => p.id);
  const id = slugifyProfileId(cleanName, existingIds);
  const created = {
    id,
    name: cleanName,
    avatar: getAvatarPreset(avatar).id,
    path: joinProfileChildPath(baseProfilesDir, id),
    isPrimary: false,
    createdAt: now,
    lastUsedAt: now,
  };
  const next = {
    ...registry,
    profiles: [...(registry?.profiles || []), created],
  };
  return { registry: next, created };
}

export function updateProfileInRegistry(registry, profileId, { name, avatar } = {}) {
  const profiles = (registry?.profiles || []).map((p) => {
    if (p.id !== profileId) return p;
    return {
      ...p,
      name: name !== undefined ? sanitizeProfileName(name, p.name) : p.name,
      avatar: avatar !== undefined ? getAvatarPreset(avatar).id : p.avatar,
    };
  });
  return { ...registry, profiles };
}

export function removeProfileFromRegistry(registry, profileId, activePath = "") {
  const target = (registry?.profiles || []).find((p) => p.id === profileId);
  if (!target) {
    return { ok: false, reason: "Profile not found", registry };
  }
  if (target.isPrimary) {
    return { ok: false, reason: "Primary profile cannot be removed", registry };
  }
  if (activePath && normalizeProfilePathKey(target.path) === normalizeProfilePathKey(activePath)) {
    return { ok: false, reason: "Cannot delete the currently open profile", registry };
  }
  const remaining = (registry?.profiles || []).filter((p) => p.id !== profileId);
  const nextActiveId = registry.activeId === profileId ? remaining[0]?.id || "primary" : registry.activeId;
  return {
    ok: true,
    removed: target,
    registry: {
      ...registry,
      activeId: nextActiveId,
      profiles: remaining,
    },
  };
}

export function shouldShowStartupPicker(registry, currentProfileId, { isGuest = false, now = Date.now() } = {}) {
  if (isGuest || !registry?.showPickerOnStartup) return false;
  if (!Array.isArray(registry.profiles) || registry.profiles.length === 0) return false;
  const until = Number(registry.skipStartupPickerUntil) || 0;
  if (until > now) {
    if (!registry.skipProfileId || registry.skipProfileId === currentProfileId) {
      return false;
    }
  }
  return true;
}
