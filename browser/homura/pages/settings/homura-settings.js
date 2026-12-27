import { HomuraBridge } from "../shared/homura-ui-bridge.js";
import { THEME_PRESETS, themeToCssVars } from "../../shared/theme-core.mjs";
import { ENGINE_INTERNALS_GROUPS } from "../../shared/internals-core.mjs";
import { ERA_PRESETS } from "../../shared/time-travel-core.mjs";
import { formatBytesCompact } from "../../shared/updater-core.mjs";
import {
  decryptBackupBundle,
  encryptBackupBundle,
  isEncryptedBackupEnvelope,
} from "../../shared/backup-crypto-core.mjs";
import {
  DEFAULT_PINNED_TOOLBAR_BUTTONS,
  parsePinnedToolbarButtons,
  TOOLBAR_BUTTON_DEFS,
  toggleToolbarButtonPin,
} from "../../shared/toolbar-core.mjs";

let settings = HomuraBridge.loadSettings();

function applyTheme() {
  HomuraBridge.initLiveThemeSync(THEME_PRESETS["dark-flames-night"], themeToCssVars);
}

function getNested(obj, dottedPath) {
  return dottedPath.split(".").reduce((acc, part) => acc?.[part], obj);
}

function setNested(obj, dottedPath, value) {
  const parts = dottedPath.split(".");
  let cursor = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!cursor[parts[i]] || typeof cursor[parts[i]] !== "object") {
      cursor[parts[i]] = {};
    }
    cursor = cursor[parts[i]];
  }
  cursor[parts[parts.length - 1]] = value;
}

function syncUI() {
  document.querySelectorAll("[data-pref]").forEach((el) => {
    const val = getNested(settings, el.dataset.pref);
    if (el.type === "checkbox") {
      el.checked = Boolean(val);
    } else {
      el.value = val ?? "";
    }
  });
  const verEl = document.getElementById("current-version-label");
  if (verEl) verEl.textContent = settings.updates.currentVersion;
  const checkedEl = document.getElementById("last-checked-label");
  if (checkedEl) checkedEl.textContent = settings.updates.lastChecked;

  const updateBtn = document.getElementById("manual-update-btn");
  if (updateBtn) {
    updateBtn.disabled = settings.updates.mode === "offline";
  }

  const hpRow = document.getElementById("settings-homepage-url-row");
  if (hpRow) {
    hpRow.style.display = settings.appearance?.homepageMode === "custom" ? "" : "none";
  }

  renderToolbarPins();
  renderTimeTravelEras();
}

function renderTimeTravelEras() {
  const host = document.getElementById("settings-tt-eras");
  if (!host) return;
  const curDate = settings.timeTravel?.targetDate || "";
  host.replaceChildren();
  for (const preset of ERA_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "era-chip" + (preset.date === curDate ? " active" : "");
    btn.textContent = preset.label;
    btn.title = `${preset.date} ${preset.time}`;
    btn.addEventListener("click", () => {
      setNested(settings, "timeTravel.targetDate", preset.date);
      setNested(settings, "timeTravel.targetTime", preset.time);
      HomuraBridge.saveSettings(settings);
      syncUI();
    });
    host.appendChild(btn);
  }
}

function renderToolbarPins() {
  const grid = document.getElementById("settings-toolbar-grid");
  if (!grid) return;
  const pinned = new Set(parsePinnedToolbarButtons(settings.appearance?.toolbarButtons));
  grid.replaceChildren();

  for (const def of TOOLBAR_BUTTON_DEFS) {
    const label = document.createElement("label");
    label.className = "toolbar-pin-item";

    const meta = document.createElement("div");
    meta.className = "toolbar-pin-meta";
    const strong = document.createElement("strong");
    strong.textContent = def.label;
    const small = document.createElement("small");
    small.textContent = def.desc;
    meta.append(strong, small);

    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.dataset.toolbarPin = def.id;
    chk.checked = pinned.has(def.id);
    chk.addEventListener("change", () => {
      const next = toggleToolbarButtonPin(settings.appearance?.toolbarButtons, def.id, chk.checked);
      setNested(settings, "appearance.toolbarButtons", next);
      HomuraBridge.saveSettings(settings);
    });

    label.append(meta, chk);
    grid.appendChild(label);
  }
}

async function refreshSiteExceptions() {
  const el = document.getElementById("site-exceptions-summary");
  if (!el) return;
  const ex = await HomuraBridge.getSiteExceptionsAsync();
  const aiCount = ex.antiAi?.length || 0;
  const dmCount = ex.darkMode?.length || 0;
  if (aiCount === 0 && dmCount === 0) {
    el.textContent = "No sites paused — Anti-AI Shield and Auto Dark Mode apply across all websites.";
    return;
  }
  const parts = [];
  if (aiCount > 0) parts.push(`Anti-AI paused on: ${ex.antiAi.join(", ")}`);
  if (dmCount > 0) parts.push(`Auto Dark paused on: ${ex.darkMode.join(", ")}`);
  el.textContent = parts.join(" · ");
}

function renderInternalsDirectory(filterQuery = "") {
  const root = document.getElementById("internals-groups");
  if (!root) return;
  const q = filterQuery.trim().toLowerCase();
  root.replaceChildren();

  for (const grp of ENGINE_INTERNALS_GROUPS) {
    const matched = grp.items.filter(
      (item) =>
        !q ||
        item.url.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q)
    );
    if (matched.length === 0) continue;

    const card = document.createElement("div");
    card.className = "card";
    const h2 = document.createElement("h2");
    h2.textContent = grp.group;
    card.appendChild(h2);

    for (const item of matched) {
      const row = document.createElement("div");
      row.className = "internals-row";

      const meta = document.createElement("div");
      meta.className = "internals-meta";
      const title = document.createElement("strong");
      title.textContent = item.title;
      const code = document.createElement("span");
      code.className = "route-code";
      code.textContent = item.url;
      title.appendChild(code);

      const desc = document.createElement("p");
      desc.textContent = item.desc;
      meta.append(title, desc);

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "ghost-btn";
      openBtn.textContent = "Open";
      openBtn.addEventListener("click", () => HomuraBridge.openInternalTab(item.url));

      row.append(meta, openBtn);
      card.appendChild(row);
    }

    root.appendChild(card);
  }
}

function activateSettingsTab(tabId) {
  let clean = String(tabId || "").replace(/^#/, "").trim().toLowerCase();
  const focusImporter = clean === "general-migrate" || clean === "migrate" || clean === "import";
  if (focusImporter) clean = "updates";
  const targetBtn = document.querySelector(`.nav-btn[data-tab="${clean}"]`);
  const targetPanel = document.getElementById(`panel-${clean}`);
  if (!targetBtn || !targetPanel) return false;
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
  document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
  targetBtn.classList.add("active");
  targetPanel.classList.add("active");
  if (clean === "updates") {
    refreshImporterSources();
  }
  if (focusImporter) {
    const card = document.getElementById("settings-importer-card");
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      card.classList.add("is-highlighted");
      setTimeout(() => card.classList.remove("is-highlighted"), 2200);
    }
  }
  return true;
}

window.gotoPref = (paneId) => activateSettingsTab(paneId);

let detectedImportSources = [];
async function refreshImporterSources() {
  const selectEl = document.getElementById("import-source-select");
  if (!selectEl) return;
  selectEl.disabled = true;
  selectEl.textContent = "";
  const loadingOpt = document.createElement("option");
  loadingOpt.value = "";
  loadingOpt.textContent = "Scanning installed browser profiles…";
  selectEl.appendChild(loadingOpt);

  detectedImportSources = await HomuraBridge.discoverBrowserSourcesAsync();
  selectEl.textContent = "";
  if (!detectedImportSources.length) {
    const noneOpt = document.createElement("option");
    noneOpt.value = "";
    noneOpt.textContent = "No external browser profile auto-detected (use HTML / CSV below)";
    selectEl.appendChild(noneOpt);
    selectEl.disabled = true;
    return;
  }

  for (const src of detectedImportSources) {
    const caps = [];
    if (src.capabilities?.bookmarks) caps.push("Bookmarks");
    if (src.capabilities?.passwords) caps.push("Passwords");
    if (src.capabilities?.history) caps.push("History");
    if (src.capabilities?.searchHistory) caps.push("Search");
    const opt = document.createElement("option");
    opt.value = src.id;
    opt.textContent = `${src.label} [${caps.join(", ")}]`;
    selectEl.appendChild(opt);
  }
  selectEl.disabled = false;
}

function bindEvents() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => activateSettingsTab(btn.dataset.tab));
  });

  const initialHash = window.location.hash.replace(/^#/, "").trim().toLowerCase();
  if (initialHash) {
    activateSettingsTab(initialHash);
  }

  document.querySelectorAll("[data-pref]").forEach((el) => {
    el.addEventListener("change", () => {
      const value =
        el.type === "checkbox"
          ? el.checked
          : el.type === "number"
            ? Number(el.value)
            : el.value;
      setNested(settings, el.dataset.pref, value);
      HomuraBridge.saveSettings(settings);
      syncUI();
    });
  });

  document.getElementById("launch-forge-btn")?.addEventListener("click", () => {
    HomuraBridge.openInternalTab("about:addons#themeforge");
  });

  document.getElementById("open-legal-hub-btn")?.addEventListener("click", () => {
    HomuraBridge.openInternalTab("about:legal");
  });

  document.getElementById("open-passwords-btn")?.addEventListener("click", () => {
    HomuraBridge.openInternalTab("about:logins");
  });

  document.getElementById("reset-toolbar-pins-btn")?.addEventListener("click", () => {
    setNested(settings, "appearance.toolbarButtons", [...DEFAULT_PINNED_TOOLBAR_BUTTONS]);
    HomuraBridge.saveSettings(settings);
    syncUI();
  });

  document.getElementById("replay-welcome-btn")?.addEventListener("click", async () => {
    await HomuraBridge.saveStartConfigAsync({
      welcomeCompleted: false,
      tourDismissedThisLaunch: false,
    });
    HomuraBridge.openInternalTab("about:newtab#tour");
  });

  document.getElementById("view-whats-new-btn")?.addEventListener("click", () => {
    HomuraBridge.openWhatsNew();
  });

  document.getElementById("manual-update-btn")?.addEventListener("click", async () => {
    if (settings.updates.mode === "offline") return;
    const statusEl = document.getElementById("update-status-msg");
    statusEl.textContent = "Checking GitHub releases…";
    const res = await HomuraBridge.checkUpdatesNow();
    const stamp = new Date().toLocaleString();
    settings.updates.lastChecked = `${stamp} (${res.status})`;
    HomuraBridge.saveSettings(settings);
    syncUI();
    statusEl.textContent = res.message;
    renderUpdateResult(res);
  });

  document.getElementById("apply-update-btn")?.addEventListener("click", async () => {
    const applyBtn = document.getElementById("apply-update-btn");
    const progWrap = document.getElementById("update-progress-wrap");
    const progFill = document.getElementById("update-progress-fill");
    const progMsg = document.getElementById("update-progress-msg");
    if (!applyBtn || !progWrap) return;

    applyBtn.disabled = true;
    applyBtn.textContent = "Installing Update…";
    progWrap.hidden = false;
    progFill.style.width = "6%";
    progMsg.textContent = "Downloading & verifying SHA-256 package…";

    let active = true;
    const pollId = window.setInterval(async () => {
      if (!active) return;
      const st = await HomuraBridge.getUpdaterStateAsync();
      if (st?.progress) {
        progFill.style.width = `${Math.max(4, Math.min(100, Number(st.progress.pct || 0)))}%`;
        if (st.progress.message) progMsg.textContent = st.progress.message;
      }
    }, 250);

    const res = await HomuraBridge.applyUpdateAsync({ packageKind: "auto" });
    active = false;
    window.clearInterval(pollId);
    if (!res?.ok) {
      progMsg.textContent = res?.error || "Update installation failed.";
      applyBtn.disabled = false;
      applyBtn.textContent = "Retry Download & Apply";
    } else {
      progFill.style.width = "100%";
      progMsg.textContent = "Update staged! Restarting Homura…";
    }
  });

  document.getElementById("reset-exceptions-btn")?.addEventListener("click", async () => {
    await HomuraBridge.resetSiteExceptionsAsync();
    await refreshSiteExceptions();
    const msg = document.getElementById("privacy-action-msg");
    if (msg) msg.textContent = "Cleared per-site Anti-AI and Auto Dark exceptions.";
  });

  document.getElementById("clear-site-data-btn")?.addEventListener("click", async () => {
    const ok = await HomuraBridge.clearAllSiteDataAsync();
    const msg = document.getElementById("privacy-action-msg");
    if (msg) msg.textContent = ok ? "Cleared all cookies, cache, and site storage." : "Could not clear site storage.";
  });

  document.getElementById("export-backup-btn")?.addEventListener("click", async () => {
    const msg = document.getElementById("backup-status-msg");
    const passphrase = document.getElementById("backup-passphrase")?.value || "";
    const includeLogins = Boolean(document.getElementById("backup-include-logins")?.checked ?? true);
    const bundle = await HomuraBridge.exportBackupAsync({ includeLogins });
    const outObj = await encryptBackupBundle(bundle, passphrase);
    const isEncrypted = Boolean(outObj.encrypted);
    const blob = new Blob([JSON.stringify(outObj, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = isEncrypted
      ? `homura-snapshot-${new Date().toISOString().slice(0, 10)}.homura-backup`
      : `homura-backup-${new Date().toISOString().slice(0, 10)}.homura-backup.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    if (msg) {
      msg.textContent = isEncrypted
        ? `Exported AES-256 encrypted .homura-backup (${bundle.bookmarks?.length || 0} bookmarks, ${bundle.logins?.length || 0} logins, ${bundle.workspaces?.custom?.length || 0} workspaces).`
        : `Exported Homura backup JSON (${bundle.bookmarks?.length || 0} bookmarks, ${bundle.logins?.length || 0} logins). Tip: Add a passphrase to encrypt saved passwords.`;
    }
  });

  const fileInput = document.getElementById("import-backup-file");
  document.getElementById("import-backup-btn")?.addEventListener("click", () => fileInput?.click());
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const msg = document.getElementById("backup-status-msg");
    try {
      const parsedRaw = JSON.parse(await file.text());
      let passphrase = document.getElementById("backup-passphrase")?.value || "";
      if (isEncryptedBackupEnvelope(parsedRaw) && !passphrase.trim()) {
        passphrase = window.prompt("Enter backup passphrase to unlock this encrypted .homura-backup:", "") || "";
      }
      const decrypted = await decryptBackupBundle(parsedRaw, passphrase);
      const res = await HomuraBridge.importBackupAsync(decrypted);
      settings = await HomuraBridge.loadSettingsAsync();
      syncUI();
      await refreshSiteExceptions();
      const c = res?.counts || {};
      if (msg) {
        msg.textContent = `Restored backup (${c.bookmarks || 0} bookmarks, ${c.logins || 0} logins, ${c.workspaces || 0} workspaces, theme & preferences).`;
      }
    } catch (err) {
      if (msg) msg.textContent = err?.message || "Invalid backup file or wrong passphrase.";
    } finally {
      fileInput.value = "";
    }
  });

  document.getElementById("refresh-import-sources-btn")?.addEventListener("click", () => {
    refreshImporterSources();
  });

  document.getElementById("run-browser-migration-btn")?.addEventListener("click", async () => {
    const selectEl = document.getElementById("import-source-select");
    const msg = document.getElementById("backup-status-msg");
    const notesEl = document.getElementById("migration-notes-msg");
    const runBtn = document.getElementById("run-browser-migration-btn");
    const sourceId = selectEl?.value || "";
    if (!sourceId) {
      if (msg) msg.textContent = "Select a detected browser profile or use the .html / .csv importers below.";
      return;
    }

    const types = {
      bookmarks: Boolean(document.getElementById("import-opt-bookmarks")?.checked),
      passwords: Boolean(document.getElementById("import-opt-passwords")?.checked),
      history: Boolean(document.getElementById("import-opt-history")?.checked),
      searchHistory: Boolean(document.getElementById("import-opt-search")?.checked),
      formData: Boolean(document.getElementById("import-opt-search")?.checked),
    };

    if (runBtn) {
      runBtn.disabled = true;
      runBtn.textContent = "Importing…";
    }
    if (msg) msg.textContent = "Reading browser databases safely and importing selected data…";
    if (notesEl) {
      notesEl.hidden = true;
      notesEl.textContent = "";
    }

    const res = await HomuraBridge.runBrowserMigrationAsync({
      sourceId,
      types,
      enableHistoryIfImported: true,
    });
    if (runBtn) {
      runBtn.disabled = false;
      runBtn.textContent = "Import Selected Data";
    }

    if (!res?.ok) {
      if (msg) msg.textContent = res?.error || "Browser import could not read the selected profile.";
      return;
    }

    const c = res.counts || {};
    const summaryParts = [
      `${c.bookmarks || 0} bookmarks`,
      `${c.passwords || 0} logins`,
      `${c.history || 0} history visits`,
      `${(c.searchHistory || 0) + (c.formData || 0)} search/form terms`,
    ];
    if (msg) {
      msg.textContent = `Imported from ${res.sourceLabel}: ${summaryParts.join(", ")}.${res.enabledHistoryPref ? " Browsing & search history enabled so imported items appear immediately." : ""}`;
    }
    if (res.notes?.length && notesEl) {
      notesEl.textContent = res.notes.join("  ");
      notesEl.hidden = false;
    }
    if (res.enabledHistoryPref) {
      settings = await HomuraBridge.loadSettingsAsync();
      syncUI();
    }
  });

  document.getElementById("import-browser-auto-btn")?.addEventListener("click", async () => {
    const msg = document.getElementById("backup-status-msg");
    const notesEl = document.getElementById("migration-notes-msg");
    if (msg) msg.textContent = "Importing bookmarks, logins & search history across detected browsers…";
    if (notesEl) notesEl.hidden = true;
    const res = await HomuraBridge.importBrowserDataAsync({ kind: "autodetect", enableHistory: true });
    if (res.ok) {
      const c = res.counts || {};
      if (msg) {
        msg.textContent = `Auto-import complete: ${c.bookmarks || 0} bookmarks, ${c.passwords || 0} logins, ${c.searchHistory || 0} searches (${res.sourcesDetected?.join(" · ") || "none"}).`;
      }
      if (res.notes?.length && notesEl) {
        notesEl.textContent = res.notes.join("  ");
        notesEl.hidden = false;
      }
      settings = await HomuraBridge.loadSettingsAsync();
      syncUI();
    } else if (msg) {
      msg.textContent = "No external browser profile found — use Import .html / Passwords .csv.";
    }
  });

  const bmFile = document.getElementById("import-browser-bm-file");
  document.getElementById("import-browser-bm-btn")?.addEventListener("click", () => bmFile?.click());
  bmFile?.addEventListener("change", async () => {
    const file = bmFile.files?.[0];
    if (!file) return;
    const msg = document.getElementById("backup-status-msg");
    const res = await HomuraBridge.importBrowserDataAsync({ kind: "bookmarks_file", content: await file.text() });
    if (msg) msg.textContent = `Imported ${res.importedCount || 0} of ${res.totalFound || 0} bookmarks from ${file.name}.`;
  });

  const csvFile = document.getElementById("import-browser-csv-file");
  document.getElementById("import-browser-csv-btn")?.addEventListener("click", () => csvFile?.click());
  csvFile?.addEventListener("change", async () => {
    const file = csvFile.files?.[0];
    if (!file) return;
    const msg = document.getElementById("backup-status-msg");
    const res = await HomuraBridge.importBrowserDataAsync({ kind: "logins_csv", content: await file.text() });
    if (msg) msg.textContent = `Imported ${res.importedCount || 0} of ${res.totalFound || 0} saved logins into vault.`;
  });

  document.getElementById("make-default-browser-btn")?.addEventListener("click", async () => {
    const res = await HomuraBridge.setDefaultBrowserAsync();
    renderDefaultBrowserState(res);
  });

  document.getElementById("internals-filter")?.addEventListener("input", (ev) => {
    renderInternalsDirectory(ev.target.value);
  });

  document.getElementById("settings-ublock-toggle-btn")?.addEventListener("click", async () => {
    const btn = document.getElementById("settings-ublock-toggle-btn");
    const wantEnabled = btn?.dataset.enabled !== "true";
    if (btn) btn.disabled = true;
    const state = await HomuraBridge.setUblockEnabledAsync(wantEnabled);
    renderUblockState(state);
  });

  document.getElementById("vg-install-tools-btn")?.addEventListener("click", async () => {
    const btn = document.getElementById("vg-install-tools-btn");
    const msgEl = document.getElementById("vg-status-msg");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Installing Tools…";
    }
    if (msgEl) msgEl.textContent = "Downloading official yt-dlp + FFmpeg into your local profile (homura-tools/)…";
    const res = await HomuraBridge.installVideoGrabberToolsAsync();
    const state = res?.ok ? res : await HomuraBridge.getVideoGrabberStateAsync();
    renderVideoGrabberState(state, res?.ok ? "yt-dlp + FFmpeg ready! Right-click any YouTube or social video/link to save best MP4." : res?.error);
  });
}

function renderUblockState(state) {
  const statusEl = document.getElementById("settings-ublock-status");
  const btn = document.getElementById("settings-ublock-toggle-btn");
  const noteEl = document.getElementById("settings-ublock-note");
  if (!statusEl || !btn) return;
  if (!state?.installed) {
    statusEl.textContent = "uBlock Origin (Not staged in this dev build)";
    btn.textContent = "Unavailable";
    btn.disabled = true;
    return;
  }
  const enabled = Boolean(state.enabled);
  const ver = state.version ? ` v${state.version}` : "";
  btn.disabled = false;
  btn.dataset.enabled = enabled ? "true" : "false";
  statusEl.textContent = enabled
    ? `uBlock Origin${ver} — Enabled (Ads, Popups & URLhaus Active)`
    : `uBlock Origin${ver} — Disabled`;
  btn.textContent = enabled ? "Disable uBlock" : "Enable uBlock";
  if (noteEl) {
    noteEl.textContent = enabled
      ? "Works alongside Homura Anti-AI Shield & URL Tracker Stripper (toggle off anytime)."
      : "uBlock Origin is currently off. Homura Anti-AI Shield & URL Tracker Stripper remain active separately.";
  }
}

HomuraBridge.subscribeUpdates((msg) => {
  if (msg.type === "theme-updated" || msg.type === "homura-theme-updated") {
    HomuraBridge.applyThemeVarsToDocument(msg.cssVars, msg.theme?.geometry?.density);
  }
});

function renderDefaultBrowserState(state) {
  const st = document.getElementById("default-browser-status");
  const btn = document.getElementById("make-default-browser-btn");
  if (!st || !btn) return;
  if (!state?.supported) {
    st.textContent = "Portable standalone mode (OS integration unavailable)";
    btn.disabled = true;
    return;
  }
  st.textContent = state.isDefault ? "Homura is your default browser" : "Not set as OS default yet";
  btn.textContent = state.isDefault ? "Default Active" : "Set Homura as Default";
  btn.disabled = Boolean(state.isDefault);
}

function renderVideoGrabberState(state, customMsg = "") {
  const statusEl = document.getElementById("vg-tools-status");
  const btn = document.getElementById("vg-install-tools-btn");
  const msgEl = document.getElementById("vg-status-msg");
  if (!statusEl || !btn) return;
  const yt = Boolean(state?.hasYtDlp);
  const ff = Boolean(state?.hasFfmpeg);
  if (yt && ff) {
    statusEl.textContent = "Ready (yt-dlp + FFmpeg installed)";
    btn.textContent = "Update Video Tools";
  } else if (yt) {
    statusEl.textContent = "Partial (yt-dlp ready, FFmpeg missing)";
    btn.textContent = "Install FFmpeg + Update yt-dlp";
  } else {
    statusEl.textContent = "Not Installed (Opt-in download)";
    btn.textContent = "Install yt-dlp & FFmpeg";
  }
  btn.disabled = Boolean(state?.installing);
  if (msgEl && customMsg) {
    msgEl.textContent = customMsg;
  }
}

function renderUpdateResult(res) {
  const box = document.getElementById("update-details-box");
  const badge = document.getElementById("update-kind-badge");
  const title = document.getElementById("update-release-title");
  const notes = document.getElementById("update-release-notes");
  const applyBtn = document.getElementById("apply-update-btn");
  const linkEl = document.getElementById("update-release-link");
  if (!box || !badge || !title || !notes || !applyBtn) return;

  if (!res?.updateAvailable) {
    box.hidden = true;
    return;
  }

  box.hidden = false;
  badge.classList.toggle("is-security", Boolean(res.mandatorySecurity));
  badge.textContent = res.mandatorySecurity ? "Mandatory Security Patch" : "Feature Release";

  const pkg = res.selectedPackage;
  const pkgInfo = pkg ? ` · ${pkg.kind === "hotfix" ? "UI Hotfix" : "Full Release"} (${formatBytesCompact(pkg.size)})` : "";
  title.textContent = `${res.releaseTitle || res.latestVersion}${pkgInfo}`;
  notes.textContent = res.securityAdvisory || res.releaseNotes || "Includes updates pushed from GitHub.";

  if (pkg?.url) {
    applyBtn.hidden = false;
    applyBtn.disabled = false;
    applyBtn.textContent = res.mandatorySecurity
      ? "Download & Apply Security Update"
      : `Download & Apply (${formatBytesCompact(pkg.size)})`;
  } else {
    applyBtn.hidden = true;
  }

  if (linkEl && res.downloadUrl) {
    linkEl.href = res.downloadUrl;
    linkEl.hidden = false;
  } else if (linkEl) {
    linkEl.hidden = true;
  }
}

HomuraBridge.loadSettingsAsync().then((loaded) => {
  settings = loaded;
  syncUI();
});
HomuraBridge.getUpdaterStateAsync().then((st) => {
  if (st?.lastResult) {
    renderUpdateResult(st.lastResult);
  }
});
HomuraBridge.getUblockStateAsync().then(renderUblockState);
HomuraBridge.getDefaultBrowserStateAsync().then(renderDefaultBrowserState);
HomuraBridge.getVideoGrabberStateAsync().then((st) => renderVideoGrabberState(st));
applyTheme();
syncUI();
refreshSiteExceptions();
renderInternalsDirectory("");
bindEvents();
window.addEventListener("hashchange", () => {
  const nextHash = window.location.hash.replace(/^#/, "").trim().toLowerCase();
  if (nextHash) activateSettingsTab(nextHash);
});
