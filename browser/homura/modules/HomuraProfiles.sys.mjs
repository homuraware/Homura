/**
 * HomuraProfiles.sys.mjs — Multi-Profile & Guest Mode manager + top-right
 * Profile Avatar Pill, Popover Switcher, and optional Startup Picker.
 *
 * Portable installs preserve `<installRoot>/data/profile` as "Primary" and
 * store extra profiles cleanly in `<installRoot>/data/profiles/`.
 * Standard installs store extra profiles under `<UAppData>/Profiles/`.
 */

import {
  addProfileToRegistry,
  AVATAR_PRESETS,
  getAvatarPreset,
  GUEST_AVATAR_PRESET,
  normalizeProfilePathKey,
  normalizeRegistry,
  removeProfileFromRegistry,
  resolveProfileByPath,
  shouldShowStartupPicker,
  updateProfileInRegistry,
} from "resource://homura/shared/profiles-core.mjs";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
const PREF_SHOW_PICKER = "homura.profiles.showPickerOnStartup";
const PREF_IS_GUEST = "homura.profile.isGuest";
const OBS_TOPIC = "homura-profiles-updated";

let _cleanupDone = false;
let _startupPickerConsumed = false;

function getNsFile(pathStr) {
  const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  f.initWithPath(pathStr);
  return f;
}

function getCurrentProfDir() {
  try {
    return Services.dirsvc.get("ProfD", Ci.nsIFile);
  } catch {
    return null;
  }
}

function detectProfileStoragePaths() {
  const profFile = getCurrentProfDir();
  const profPath = profFile?.path || "";
  const isGuest =
    Services.prefs.getBoolPref(PREF_IS_GUEST, false) ||
    profFile?.leafName?.startsWith("homura-guest-");

  let greDir = null;
  try {
    greDir = Services.dirsvc.get("GreD", Ci.nsIFile);
  } catch {
    greDir = null;
  }

  let installRoot = greDir;
  if (greDir && greDir.leafName.toLowerCase() === "homura" && greDir.parent) {
    installRoot = greDir.parent;
  }

  let portableDataDir = null;
  if (installRoot) {
    const candData = installRoot.clone();
    candData.append("data");
    const candProf = candData.clone();
    candProf.append("profile");
    const portableBat = installRoot.clone();
    portableBat.append("Launch-Homura-Portable.bat");
    if (
      candData.exists() ||
      candProf.exists() ||
      portableBat.exists() ||
      normalizeProfilePathKey(profPath).startsWith(normalizeProfilePathKey(candData.path))
    ) {
      portableDataDir = candData;
    }
  }

  if (portableDataDir) {
    const profilesBase = portableDataDir.clone();
    profilesBase.append("profiles");
    const registryFile = profilesBase.clone();
    registryFile.append("profiles.json");
    const primaryDefault = portableDataDir.clone();
    primaryDefault.append("profile");
    return {
      mode: "portable",
      isGuest: Boolean(isGuest),
      profPath,
      baseProfilesDir: profilesBase.path,
      registryPath: registryFile.path,
      primarySeedPath: isGuest ? primaryDefault.path : profPath || primaryDefault.path,
    };
  }

  let appDataDir = null;
  try {
    appDataDir = Services.dirsvc.get("UAppData", Ci.nsIFile);
  } catch {
    appDataDir = profFile?.parent?.parent || profFile;
  }
  const baseDir = appDataDir.clone();
  baseDir.append("Profiles");
  const regFile = appDataDir.clone();
  regFile.append("homura-profiles.json");
  return {
    mode: "standard",
    isGuest: Boolean(isGuest),
    profPath,
    baseProfilesDir: baseDir.path,
    registryPath: regFile.path,
    primarySeedPath: profPath,
  };
}

function readJsonSync(filePath) {
  try {
    const file = getNsFile(filePath);
    if (!file.exists()) return null;
    const istream = Cc["@mozilla.org/network/file-input-stream;1"].createInstance(Ci.nsIFileInputStream);
    istream.init(file, -1, 0, 0);
    const cstream = Cc["@mozilla.org/intl/converter-input-stream;1"].createInstance(
      Ci.nsIConverterInputStream
    );
    cstream.init(istream, "UTF-8", 0, 0);
    let raw = "";
    const out = {};
    while (cstream.readString(-1, out) !== 0) {
      raw += out.value;
    }
    cstream.close();
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJsonSync(filePath, obj) {
  const file = getNsFile(filePath);
  if (file.parent && !file.parent.exists()) {
    file.parent.create(Ci.nsIFile.DIRECTORY_TYPE, 0o755);
  }
  const data = `${JSON.stringify(obj, null, 2)}\n`;
  const ostream = Cc["@mozilla.org/network/file-output-stream;1"].createInstance(
    Ci.nsIFileOutputStream
  );
  ostream.init(file, 0x02 | 0x08 | 0x20, 0o644, 0);
  const cstream = Cc["@mozilla.org/intl/converter-output-stream;1"].createInstance(
    Ci.nsIConverterOutputStream
  );
  cstream.init(ostream, "UTF-8");
  cstream.writeString(data);
  cstream.close();
}

function ensureDirExists(dirPath) {
  const f = getNsFile(dirPath);
  if (!f.exists()) {
    f.create(Ci.nsIFile.DIRECTORY_TYPE, 0o755);
  }
  return f;
}

function spawnHomuraProfile(profileDirPath) {
  const exe = Services.dirsvc.get("XREExeF", Ci.nsIFile);
  ensureDirExists(profileDirPath);
  const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
  proc.init(exe);
  const args = ["--no-remote", "--profile", profileDirPath];
  proc.runw(false, args, args.length);
}

function makeAvatarSvg(doc, preset, size = 14) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of preset.paths || []) {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

export const HomuraProfiles = {
  getState() {
    const layout = detectProfileStoragePaths();
    const raw = readJsonSync(layout.registryPath);
    const seedPath = layout.isGuest ? layout.primarySeedPath : layout.profPath;
    const registry = normalizeRegistry(raw, seedPath);

    let currentProfile = null;
    if (layout.isGuest) {
      currentProfile = {
        id: "guest",
        name: "Guest",
        avatar: "guest",
        path: layout.profPath,
        isGuest: true,
        isPrimary: false,
      };
    } else {
      currentProfile =
        resolveProfileByPath(registry.profiles, layout.profPath) || registry.profiles[0] || null;
      if (!raw || raw.profiles?.length !== registry.profiles.length || raw.activeId !== registry.activeId) {
        try {
          writeJsonSync(layout.registryPath, registry);
        } catch {
          // Non-fatal if read-only media
        }
      }
    }

    return { layout, registry, currentProfile };
  },

  getShowPickerOnStartup() {
    const { registry } = this.getState();
    return Boolean(registry.showPickerOnStartup);
  },

  setShowPickerOnStartup(enabled) {
    const val = Boolean(enabled);
    const { layout, registry } = this.getState();
    registry.showPickerOnStartup = val;
    writeJsonSync(layout.registryPath, registry);
    Services.prefs.setBoolPref(PREF_SHOW_PICKER, val);
    Services.obs.notifyObservers(null, OBS_TOPIC, "picker");
    return val;
  },

  createProfile({ name, avatar = "nova", launch = true } = {}) {
    const { layout, registry } = this.getState();
    ensureDirExists(layout.baseProfilesDir);
    const res = addProfileToRegistry(registry, {
      name,
      avatar,
      baseProfilesDir: layout.baseProfilesDir,
    });
    ensureDirExists(res.created.path);

    // Pre-seed new profile to skip onboarding noise on secondary profiles? Keep onboarding or skip?
    // Keeping default experience while naming profile clearly.
    if (launch) {
      res.registry.skipStartupPickerUntil = Date.now() + 15000;
      res.registry.skipProfileId = res.created.id;
    }
    writeJsonSync(layout.registryPath, res.registry);
    Services.obs.notifyObservers(null, OBS_TOPIC, "created");

    if (launch) {
      spawnHomuraProfile(res.created.path);
    }
    return res.created;
  },

  updateProfile(profileId, { name, avatar } = {}) {
    const { layout, registry } = this.getState();
    const next = updateProfileInRegistry(registry, profileId, { name, avatar });
    writeJsonSync(layout.registryPath, next);
    Services.obs.notifyObservers(null, OBS_TOPIC, "updated");
    return next.profiles.find((p) => p.id === profileId) || null;
  },

  deleteProfile(profileId) {
    const { layout, registry } = this.getState();
    const res = removeProfileFromRegistry(registry, profileId, layout.profPath);
    if (!res.ok) return res;
    writeJsonSync(layout.registryPath, res.registry);
    try {
      const dir = getNsFile(res.removed.path);
      if (dir.exists()) {
        dir.remove(true);
      }
    } catch {
      // Directory may still be open or locked; metadata already removed cleanly.
    }
    Services.obs.notifyObservers(null, OBS_TOPIC, "deleted");
    return { ok: true };
  },

  launchProfile(profileId, { closeWin = null } = {}) {
    const { layout, registry } = this.getState();
    const target = registry.profiles.find((p) => p.id === profileId);
    if (!target) return false;
    target.lastUsedAt = Date.now();
    registry.activeId = target.id;
    registry.skipStartupPickerUntil = Date.now() + 15000;
    registry.skipProfileId = target.id;
    writeJsonSync(layout.registryPath, registry);
    spawnHomuraProfile(target.path);
    if (closeWin && !closeWin.closed) {
      closeWin.setTimeout(() => {
        try {
          closeWin.close();
        } catch {
          // ignore
        }
      }, 150);
    }
    return true;
  },

  launchGuestWindow({ closeWin = null } = {}) {
    const tmpDir = Services.dirsvc.get("TmpD", Ci.nsIFile);
    const guestDir = tmpDir.clone();
    guestDir.append(`homura-guest-${Date.now()}-${Math.floor(Math.random() * 10000)}`);
    guestDir.create(Ci.nsIFile.DIRECTORY_TYPE, 0o755);

    const userJs = guestDir.clone();
    userJs.append("user.js");
    const prefsText = [
      'user_pref("homura.welcome.completed", true);',
      'user_pref("homura.welcome.thanksShown", true);',
      'user_pref("homura.onboarding.completed", true);',
      'user_pref("homura.profile.isGuest", true);',
      'user_pref("homura.profile.name", "Guest");',
      'user_pref("places.history.enabled", false);',
      'user_pref("privacy.sanitize.sanitizeOnShutdown", true);',
      "",
    ].join("\n");
    const ostream = Cc["@mozilla.org/network/file-output-stream;1"].createInstance(
      Ci.nsIFileOutputStream
    );
    ostream.init(userJs, 0x02 | 0x08 | 0x20, 0o644, 0);
    const cstream = Cc["@mozilla.org/intl/converter-output-stream;1"].createInstance(
      Ci.nsIConverterOutputStream
    );
    cstream.init(ostream, "UTF-8");
    cstream.writeString(prefsText);
    cstream.close();

    spawnHomuraProfile(guestDir.path);
    if (closeWin && !closeWin.closed) {
      closeWin.setTimeout(() => {
        try {
          closeWin.close();
        } catch {
          // ignore
        }
      }, 150);
    }
    return guestDir.path;
  },

  openProfileFolder(profileId) {
    const { registry, currentProfile } = this.getState();
    const target =
      registry.profiles.find((p) => p.id === profileId) || currentProfile;
    if (!target?.path) return false;
    try {
      const f = getNsFile(target.path);
      if (f.exists()) {
        f.reveal();
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  },

  cleanupStaleGuestDirs() {
    if (_cleanupDone) return;
    _cleanupDone = true;
    try {
      const curProf = normalizeProfilePathKey(getCurrentProfDir()?.path || "");
      const tmp = Services.dirsvc.get("TmpD", Ci.nsIFile);
      const entries = tmp.directoryEntries;
      while (entries.hasMoreElements()) {
        const entry = entries.getNext().QueryInterface(Ci.nsIFile);
        if (!entry.isDirectory()) continue;
        if (!entry.leafName.startsWith("homura-guest-")) continue;
        if (normalizeProfilePathKey(entry.path) === curProf) continue;
        try {
          entry.remove(true);
        } catch {
          // Still running in another window (parent.lock locked by OS)
        }
      }
    } catch {
      // ignore cleanup failure
    }
  },
};

function clearNode(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function showStartupPickerOverlay(win, state) {
  const doc = win.document;
  if (doc.getElementById("homura-startup-picker")) return;

  const overlay = doc.createElementNS(HTML_NS, "div");
  overlay.id = "homura-startup-picker";
  overlay.addEventListener("click", (ev) => ev.stopPropagation());

  const card = doc.createElementNS(HTML_NS, "div");
  card.className = "homura-picker-card";

  const head = doc.createElementNS(HTML_NS, "div");
  head.className = "homura-picker-head";
  const title = doc.createElementNS(HTML_NS, "h2");
  title.textContent = "Who's Browsing Homura?";
  const sub = doc.createElementNS(HTML_NS, "p");
  sub.textContent = "Each profile keeps its own cookies, themes, extensions, passwords, and bookmarks.";
  head.append(title, sub);

  const grid = doc.createElementNS(HTML_NS, "div");
  grid.className = "homura-picker-grid";

  const { registry, currentProfile } = state;
  for (const prof of registry.profiles) {
    const preset = getAvatarPreset(prof.avatar);
    const tile = doc.createElementNS(HTML_NS, "button");
    tile.type = "button";
    tile.className = "homura-picker-tile";
    if (prof.id === currentProfile?.id) {
      tile.classList.add("is-current");
    }

    const avatarBox = doc.createElementNS(HTML_NS, "span");
    avatarBox.className = "homura-picker-avatar";
    avatarBox.style.setProperty("--homura-prof-color", preset.color);
    avatarBox.appendChild(makeAvatarSvg(doc, preset, 22));

    const nameEl = doc.createElementNS(HTML_NS, "strong");
    nameEl.textContent = prof.name;

    const tag = doc.createElementNS(HTML_NS, "small");
    tag.textContent = prof.id === currentProfile?.id ? "Continue" : prof.isPrimary ? "Primary" : "Switch";

    tile.append(avatarBox, nameEl, tag);
    tile.addEventListener("click", () => {
      if (prof.id === currentProfile?.id) {
        overlay.remove();
      } else {
        overlay.remove();
        HomuraProfiles.launchProfile(prof.id, { closeWin: win });
      }
    });
    grid.appendChild(tile);
  }

  // Guest tile
  const guestTile = doc.createElementNS(HTML_NS, "button");
  guestTile.type = "button";
  guestTile.className = "homura-picker-tile is-guest";
  const gBox = doc.createElementNS(HTML_NS, "span");
  gBox.className = "homura-picker-avatar";
  gBox.style.setProperty("--homura-prof-color", GUEST_AVATAR_PRESET.color);
  gBox.appendChild(makeAvatarSvg(doc, GUEST_AVATAR_PRESET, 22));
  const gName = doc.createElementNS(HTML_NS, "strong");
  gName.textContent = "Guest";
  const gTag = doc.createElementNS(HTML_NS, "small");
  gTag.textContent = "Auto-wiping session";
  guestTile.append(gBox, gName, gTag);
  guestTile.addEventListener("click", () => {
    overlay.remove();
    HomuraProfiles.launchGuestWindow({ closeWin: win });
  });
  grid.appendChild(guestTile);

  const foot = doc.createElementNS(HTML_NS, "div");
  foot.className = "homura-picker-foot";
  const chkLabel = doc.createElementNS(HTML_NS, "label");
  chkLabel.className = "homura-picker-chk";
  const chk = doc.createElementNS(HTML_NS, "input");
  chk.type = "checkbox";
  chk.checked = Boolean(registry.showPickerOnStartup);
  chk.addEventListener("change", () => {
    HomuraProfiles.setShowPickerOnStartup(chk.checked);
  });
  const chkSpan = doc.createElementNS(HTML_NS, "span");
  chkSpan.textContent = "Show profile picker on startup";
  chkLabel.append(chk, chkSpan);

  const skipBtn = doc.createElementNS(HTML_NS, "button");
  skipBtn.type = "button";
  skipBtn.className = "homura-picker-skip";
  skipBtn.textContent = "Continue Here";
  skipBtn.addEventListener("click", () => overlay.remove());

  foot.append(chkLabel, skipBtn);
  card.append(head, grid, foot);
  overlay.appendChild(card);
  doc.documentElement.appendChild(overlay);
}

function ensureProfileDrawer(win) {
  const doc = win.document;
  let drawer = doc.getElementById("homura-profile-drawer");
  if (drawer) return drawer;

  drawer = doc.createElementNS(HTML_NS, "div");
  drawer.id = "homura-profile-drawer";
  drawer.className = "homura-floating-card";
  drawer.hidden = true;
  drawer.addEventListener("click", (ev) => ev.stopPropagation());

  const head = doc.createElementNS(HTML_NS, "div");
  head.className = "homura-drawer-head";
  const titleWrap = doc.createElementNS(HTML_NS, "div");
  titleWrap.className = "homura-drawer-titlewrap";
  const titleText = doc.createElementNS(HTML_NS, "span");
  titleText.textContent = "Profiles & Guest Mode";
  titleWrap.appendChild(titleText);

  const closeBtn = doc.createElementNS(HTML_NS, "button");
  closeBtn.type = "button";
  closeBtn.className = "homura-chrome-btn";
  closeBtn.title = "Close";
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => {
    drawer.hidden = true;
  });
  head.append(titleWrap, closeBtn);

  const currentBox = doc.createElementNS(HTML_NS, "div");
  currentBox.id = "homura-profile-current-box";

  const editForm = doc.createElementNS(HTML_NS, "div");
  editForm.id = "homura-profile-edit-form";
  editForm.hidden = true;

  const list = doc.createElementNS(HTML_NS, "div");
  list.id = "homura-profile-list";

  const createWrap = doc.createElementNS(HTML_NS, "div");
  createWrap.id = "homura-profile-create-wrap";
  createWrap.hidden = true;

  let newAvatar = "nova";
  const newInput = doc.createElementNS(HTML_NS, "input");
  newInput.type = "text";
  newInput.className = "homura-drawer-search";
  newInput.placeholder = "New profile name (e.g. Work, Gaming)…";

  const avatarRow = doc.createElementNS(HTML_NS, "div");
  avatarRow.className = "homura-avatar-row";
  const renderAvatarChoices = (selectedId, onPick) => {
    clearNode(avatarRow);
    for (const preset of AVATAR_PRESETS) {
      const btn = doc.createElementNS(HTML_NS, "button");
      btn.type = "button";
      btn.className = "homura-avatar-choice";
      if (preset.id === selectedId) btn.classList.add("is-selected");
      btn.title = preset.label;
      btn.style.setProperty("--homura-prof-color", preset.color);
      btn.appendChild(makeAvatarSvg(doc, preset, 14));
      btn.addEventListener("click", () => onPick(preset.id));
      avatarRow.appendChild(btn);
    }
  };

  const createBtn = doc.createElementNS(HTML_NS, "button");
  createBtn.type = "button";
  createBtn.className = "homura-primary-mini";
  createBtn.textContent = "Create & Open Window";
  createBtn.addEventListener("click", () => {
    const val = newInput.value.trim();
    if (!val) {
      newInput.focus();
      return;
    }
    HomuraProfiles.createProfile({ name: val, avatar: newAvatar, launch: true });
    newInput.value = "";
    createWrap.hidden = true;
    drawer.hidden = true;
  });
  createWrap.append(newInput, avatarRow, createBtn);

  const footer = doc.createElementNS(HTML_NS, "div");
  footer.className = "homura-profile-footer";

  const addToggleBtn = doc.createElementNS(HTML_NS, "button");
  addToggleBtn.type = "button";
  addToggleBtn.className = "homura-site-action";
  const addLbl = doc.createElementNS(HTML_NS, "span");
  addLbl.textContent = "+ Add New Profile";
  const addBadge = doc.createElementNS(HTML_NS, "small");
  addBadge.textContent = "Isolated";
  addToggleBtn.append(addLbl, addBadge);
  addToggleBtn.addEventListener("click", () => {
    editForm.hidden = true;
    createWrap.hidden = !createWrap.hidden;
    if (!createWrap.hidden) {
      const selectNewAvatar = (id) => {
        newAvatar = id;
        renderAvatarChoices(newAvatar, selectNewAvatar);
      };
      renderAvatarChoices(newAvatar, selectNewAvatar);
      newInput.focus();
    }
  });

  const guestBtn = doc.createElementNS(HTML_NS, "button");
  guestBtn.type = "button";
  guestBtn.className = "homura-site-action";
  const guestLbl = doc.createElementNS(HTML_NS, "span");
  guestLbl.textContent = "Open Guest Window";
  const guestBadge = doc.createElementNS(HTML_NS, "small");
  guestBadge.textContent = "Auto-wipes";
  guestBtn.append(guestLbl, guestBadge);
  guestBtn.addEventListener("click", () => {
    drawer.hidden = true;
    HomuraProfiles.launchGuestWindow();
  });

  const pickerToggle = doc.createElementNS(HTML_NS, "label");
  pickerToggle.className = "homura-profile-picker-row";
  const pickerChk = doc.createElementNS(HTML_NS, "input");
  pickerChk.type = "checkbox";
  const pickerTxt = doc.createElementNS(HTML_NS, "span");
  pickerTxt.textContent = "Show profile picker on startup";
  pickerChk.addEventListener("change", () => {
    HomuraProfiles.setShowPickerOnStartup(pickerChk.checked);
  });
  pickerToggle.append(pickerChk, pickerTxt);

  footer.append(addToggleBtn, guestBtn, pickerToggle);
  drawer.append(head, currentBox, editForm, list, createWrap, footer);

  drawer._refresh = () => {
    const { layout, registry, currentProfile } = HomuraProfiles.getState();
    const curPreset = getAvatarPreset(currentProfile?.avatar);
    pickerChk.checked = Boolean(registry.showPickerOnStartup);
    addToggleBtn.hidden = Boolean(layout.isGuest);

    clearNode(currentBox);
    const curBadge = doc.createElementNS(HTML_NS, "span");
    curBadge.className = "homura-prof-avatar-lg";
    curBadge.style.setProperty("--homura-prof-color", curPreset.color);
    curBadge.appendChild(makeAvatarSvg(doc, curPreset, 18));

    const curMeta = doc.createElementNS(HTML_NS, "div");
    curMeta.className = "homura-prof-cur-meta";
    const curName = doc.createElementNS(HTML_NS, "strong");
    curName.textContent = currentProfile?.name || "Primary";
    const curSub = doc.createElementNS(HTML_NS, "small");
    curSub.textContent = layout.isGuest
      ? "Ephemeral Guest session — deletes on exit"
      : `${layout.mode === "portable" ? "Portable" : "Standard"} profile · Active`;
    curMeta.append(curName, curSub);
    currentBox.append(curBadge, curMeta);

    if (!layout.isGuest && currentProfile) {
      const editBtn = doc.createElementNS(HTML_NS, "button");
      editBtn.type = "button";
      editBtn.className = "homura-mini-btn";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => {
        createWrap.hidden = true;
        editForm.hidden = !editForm.hidden;
        if (!editForm.hidden) {
          clearNode(editForm);
          let chosenAvatar = currentProfile.avatar;
          const renameIn = doc.createElementNS(HTML_NS, "input");
          renameIn.type = "text";
          renameIn.className = "homura-drawer-search";
          renameIn.value = currentProfile.name;

          const editAvRow = doc.createElementNS(HTML_NS, "div");
          editAvRow.className = "homura-avatar-row";
          const syncRow = () => {
            clearNode(editAvRow);
            for (const preset of AVATAR_PRESETS) {
              const b = doc.createElementNS(HTML_NS, "button");
              b.type = "button";
              b.className = "homura-avatar-choice";
              if (preset.id === chosenAvatar) b.classList.add("is-selected");
              b.style.setProperty("--homura-prof-color", preset.color);
              b.appendChild(makeAvatarSvg(doc, preset, 14));
              b.addEventListener("click", () => {
                chosenAvatar = preset.id;
                syncRow();
              });
              editAvRow.appendChild(b);
            }
          };
          syncRow();

          const saveBtn = doc.createElementNS(HTML_NS, "button");
          saveBtn.type = "button";
          saveBtn.className = "homura-primary-mini";
          saveBtn.textContent = "Save Profile";
          saveBtn.addEventListener("click", () => {
            HomuraProfiles.updateProfile(currentProfile.id, {
              name: renameIn.value,
              avatar: chosenAvatar,
            });
            editForm.hidden = true;
            drawer._refresh();
          });
          editForm.append(renameIn, editAvRow, saveBtn);
          renameIn.focus();
        }
      });
      currentBox.appendChild(editBtn);

      const folderBtn = doc.createElementNS(HTML_NS, "button");
      folderBtn.type = "button";
      folderBtn.className = "homura-mini-btn";
      folderBtn.textContent = "Folder";
      folderBtn.title = "Open profile data folder";
      folderBtn.addEventListener("click", () => HomuraProfiles.openProfileFolder(currentProfile.id));
      currentBox.appendChild(folderBtn);
    }

    clearNode(list);
    for (const prof of registry.profiles) {
      if (!layout.isGuest && prof.id === currentProfile?.id) continue;
      const row = doc.createElementNS(HTML_NS, "div");
      row.className = "homura-profile-row";

      const switchBtn = doc.createElementNS(HTML_NS, "button");
      switchBtn.type = "button";
      switchBtn.className = "homura-profile-switch-btn";
      const av = doc.createElementNS(HTML_NS, "span");
      av.className = "homura-prof-avatar-sm";
      const pr = getAvatarPreset(prof.avatar);
      av.style.setProperty("--homura-prof-color", pr.color);
      av.appendChild(makeAvatarSvg(doc, pr, 13));
      const nm = doc.createElementNS(HTML_NS, "span");
      nm.className = "homura-profile-row-name";
      nm.textContent = prof.name;
      const tag = doc.createElementNS(HTML_NS, "small");
      tag.textContent = prof.isPrimary ? "Primary" : "Launch";
      switchBtn.append(av, nm, tag);
      switchBtn.addEventListener("click", () => {
        drawer.hidden = true;
        HomuraProfiles.launchProfile(prof.id);
      });
      row.appendChild(switchBtn);

      if (!prof.isPrimary && prof.id !== currentProfile?.id) {
        const delBtn = doc.createElementNS(HTML_NS, "button");
        delBtn.type = "button";
        delBtn.className = "homura-profile-del-btn";
        delBtn.title = `Delete profile "${prof.name}"`;
        delBtn.textContent = "×";
        delBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          HomuraProfiles.deleteProfile(prof.id);
          drawer._refresh();
        });
        row.appendChild(delBtn);
      }
      list.appendChild(row);
    }
  };

  doc.documentElement.appendChild(drawer);
  return drawer;
}

export function initProfilesUi(win, closeAllPopovers) {
  if (!win || win.__homuraProfilesUiInit) return;
  win.__homuraProfilesUiInit = true;
  const doc = win.document;

  HomuraProfiles.cleanupStaleGuestDirs();
  const state = HomuraProfiles.getState();

  const updateButtonPill = () => {
    const btn = doc.getElementById("homura-profile-btn");
    if (!btn) return;
    const { layout, currentProfile } = HomuraProfiles.getState();
    const preset = getAvatarPreset(currentProfile?.avatar);
    btn.style.setProperty("--homura-prof-color", preset.color);
    btn.setAttribute("data-guest", layout.isGuest ? "true" : "false");
    btn.title = layout.isGuest
      ? "Guest Mode (Ephemeral session) — Click to switch profile"
      : `Profile: ${currentProfile?.name || "Primary"} — Click to switch or open Guest`;

    const iconSlot = btn.querySelector(".homura-prof-btn-icon");
    const labelSlot = btn.querySelector(".homura-prof-btn-name");
    if (iconSlot) {
      clearNode(iconSlot);
      iconSlot.appendChild(makeAvatarSvg(doc, preset, 13));
    }
    if (labelSlot) {
      labelSlot.textContent = currentProfile?.name || "Primary";
    }
  };

  // Mount avatar button cleanly right before #PanelUI-button (#hamburger)
  const navBar = doc.getElementById("nav-bar");
  const panelBtn = doc.getElementById("PanelUI-button");
  if (navBar && !doc.getElementById("homura-profile-btn-item")) {
    const item = doc.createXULElement("toolbaritem");
    item.id = "homura-profile-btn-item";
    item.setAttribute("removable", "false");
    item.setAttribute("overflows", "false");

    const btn = doc.createElementNS(HTML_NS, "button");
    btn.id = "homura-profile-btn";
    btn.type = "button";
    const iconSlot = doc.createElementNS(HTML_NS, "span");
    iconSlot.className = "homura-prof-btn-icon";
    const labelSlot = doc.createElementNS(HTML_NS, "span");
    labelSlot.className = "homura-prof-btn-name";
    btn.append(iconSlot, labelSlot);

    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const drawer = ensureProfileDrawer(win);
      const willOpen = drawer.hidden;
      closeAllPopovers?.(win);
      if (willOpen) {
        drawer._refresh?.();
        drawer.hidden = false;
      }
    });

    item.appendChild(btn);
    if (panelBtn?.parentElement === navBar) {
      navBar.insertBefore(item, panelBtn);
    } else {
      (doc.getElementById("nav-bar-customization-target") || navBar).appendChild(item);
    }
    updateButtonPill();
  }

  const obs = {
    observe() {
      updateButtonPill();
      const drawer = doc.getElementById("homura-profile-drawer");
      if (drawer && !drawer.hidden) drawer._refresh?.();
    },
  };
  Services.obs.addObserver(obs, OBS_TOPIC);

  if (
    !_startupPickerConsumed &&
    shouldShowStartupPicker(state.registry, state.currentProfile?.id, {
      isGuest: state.layout.isGuest,
    })
  ) {
    _startupPickerConsumed = true;
    // Clear one-shot skip token once startup evaluation runs
    try {
      state.registry.skipStartupPickerUntil = 0;
      state.registry.skipProfileId = "";
      writeJsonSync(state.layout.registryPath, state.registry);
    } catch {
      // ignore
    }
    win.setTimeout(() => {
      if (!win.closed) {
        showStartupPickerOverlay(win, state);
      }
    }, 120);
  } else {
    _startupPickerConsumed = true;
    if (state.registry.skipStartupPickerUntil > 0) {
      try {
        state.registry.skipStartupPickerUntil = 0;
        state.registry.skipProfileId = "";
        writeJsonSync(state.layout.registryPath, state.registry);
      } catch {
        // ignore
      }
    }
  }

  win.addEventListener(
    "unload",
    () => {
      try {
        Services.obs.removeObserver(obs, OBS_TOPIC);
      } catch {
        // ignore
      }
    },
    { once: true }
  );
}
