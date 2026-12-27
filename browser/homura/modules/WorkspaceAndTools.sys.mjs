/**
 * WorkspaceAndTools.sys.mjs — Everyday zero-bloat power tools for Homura:
 * 1. Sleep-backed Tab Workspaces + Ephemeral Memory-Only Closed-Tab Undo (Ctrl+Shift+T)
 * 2. Side-by-Side Split-Pane Tabs inside a single window
 * 3. Lightweight Downloads Drawer + Exit Hygiene
 * 4. One-Click Reader Mode (Ctrl+Alt+R) & Viewport PNG Screenshots (Ctrl+Shift+S)
 */

import {
  addCustomWorkspace,
  DEFAULT_WORKSPACES,
  getAllWorkspaces,
  getWorkspaceMeta,
  normalizeWorkspaceId,
  parseCustomWorkspaces,
  popEphemeralClosedTab,
  pushEphemeralClosedTab,
  removeCustomWorkspace,
  resolveWorkspaceTabVisibility,
  WORKSPACE_COLORS,
} from "resource://homura/shared/workspaces-core.mjs";
import { parseWaybackUrl } from "resource://homura/shared/time-travel-core.mjs";
import {
  ALLOWED_INTERNAL_THEMES,
  detectThemeCompatibilityConflict,
} from "resource://homura/shared/recommended-addons-core.mjs";

const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
const PREF_ACTIVE_WS = "homura.workspaces.active";
const PREF_CUSTOM_WS = "homura.workspaces.custom";
const PREF_CLEAR_DL_EXIT = "homura.downloads.clearOnExit";

function readCustomWorkspaces() {
  return parseCustomWorkspaces(Services.prefs.getStringPref(PREF_CUSTOM_WS, "[]"));
}

function readAllWorkspaces() {
  return getAllWorkspaces(readCustomWorkspaces());
}

let dlExitHookRegistered = false;
let dlViewHooked = false;
let hasUnseenDownloadDone = false;
let dlBroadcastTimer = null;
const externalDownloads = new Map();
const seenGeckoFinished = new WeakSet();

function revealOrLaunchPath(filePath, fallbackDir = "", launch = false) {
  try {
    if (filePath) {
      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      file.initWithPath(filePath);
      if (file.exists()) {
        if (launch) file.launch();
        else file.reveal();
        return;
      }
    }
    const targetDir = fallbackDir || (filePath ? PathUtils.parent(filePath) : "");
    if (targetDir) {
      const dir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      dir.initWithPath(targetDir);
      if (dir.exists()) dir.reveal();
    }
  } catch {
    // Ignore local explorer / player launch issues
  }
}

async function ensureGeckoDownloadsView() {
  if (dlViewHooked) return;
  dlViewHooked = true;
  try {
    const list = await Downloads.getList(Downloads.ALL);
    await list.addView({
      onDownloadAdded(dl) {
        if (dl?.succeeded) seenGeckoFinished.add(dl);
        notifyDownloadsUpdated(false);
      },
      onDownloadChanged(dl) {
        if (dl?.succeeded && !seenGeckoFinished.has(dl)) {
          seenGeckoFinished.add(dl);
          hasUnseenDownloadDone = true;
          notifyDownloadsUpdated(true);
          return;
        }
        notifyDownloadsUpdated(!!dl?.error);
      },
      onDownloadRemoved() {
        notifyDownloadsUpdated(true);
      },
    });
  } catch {
    dlViewHooked = false;
  }
}

async function computeDownloadBtnSummary() {
  let activeCount = 0;
  let pctSum = 0;
  let activeLabel = "";

  for (const ext of externalDownloads.values()) {
    if (ext.status === "downloading" || ext.status === "processing") {
      activeCount += 1;
      pctSum += Math.max(0, Math.min(100, Number(ext.progress || 0)));
      if (!activeLabel) activeLabel = ext.platformLabel || ext.filename || "";
    }
  }

  try {
    const list = await Downloads.getList(Downloads.ALL);
    for (const dl of await list.getAll()) {
      if (!dl.stopped && !dl.succeeded && !dl.error && !dl.canceled) {
        activeCount += 1;
        pctSum += Math.max(0, Math.min(100, Number(dl.progress || 0)));
      }
    }
  } catch {
    // Ignore list query error
  }

  return {
    activeCount,
    avgPct: activeCount > 0 ? Math.round(pctSum / activeCount) : 0,
    activeLabel,
  };
}

function applyDownloadBtnIndicator(doc, summary) {
  const dlBtn = doc?.getElementById("homura-downloads-btn");
  if (!dlBtn) return;
  if (summary.activeCount > 0) {
    dlBtn.dataset.dlState = "active";
    dlBtn.classList.add("is-active");
    dlBtn.title = `Downloads — ${summary.avgPct}%${summary.activeLabel ? ` (${summary.activeLabel})` : ""}`;
  } else if (hasUnseenDownloadDone) {
    dlBtn.dataset.dlState = "done";
    dlBtn.classList.remove("is-active");
    dlBtn.title = "Downloads — Completed (Click to view)";
  } else {
    delete dlBtn.dataset.dlState;
    dlBtn.classList.remove("is-active");
    dlBtn.title = "Downloads";
  }
}

async function broadcastDownloadsUiState() {
  const summary = await computeDownloadBtnSummary();
  let winEnum;
  try {
    winEnum = Services.wm.getEnumerator("navigator:browser");
  } catch {
    return;
  }
  const wins = [];
  while (winEnum.hasMoreElements()) {
    const w = winEnum.getNext();
    wins.push(w);
    const drawer = w.document?.getElementById("homura-downloads-drawer");
    if (drawer && !drawer.hidden) {
      // User is actively viewing Downloads, so clear unseen badge.
      hasUnseenDownloadDone = false;
    }
  }
  for (const w of wins) {
    applyDownloadBtnIndicator(w.document, summary);
    const drawer = w.document?.getElementById("homura-downloads-drawer");
    if (drawer && !drawer.hidden) {
      drawer._render?.(false);
    }
  }
}

export function notifyDownloadsUpdated(immediate = false) {
  const firstWin = Services.wm.getMostRecentWindow("navigator:browser");
  if (!firstWin) return;
  if (immediate) {
    if (dlBroadcastTimer) {
      firstWin.clearTimeout(dlBroadcastTimer);
      dlBroadcastTimer = null;
    }
    broadcastDownloadsUiState().catch(() => {});
    return;
  }
  if (dlBroadcastTimer) return;
  dlBroadcastTimer = firstWin.setTimeout(() => {
    dlBroadcastTimer = null;
    broadcastDownloadsUiState().catch(() => {});
  }, 140);
}

export function upsertExternalDownload(patch) {
  if (!patch?.id) return null;
  const prev = externalDownloads.get(patch.id);
  const next = {
    id: patch.id,
    sourceUrl: "",
    platformLabel: "Video",
    filename: "Video Download",
    targetPath: "",
    downloadsDir: "",
    status: "downloading",
    progress: 0,
    statusDetail: "",
    totalBytes: 0,
    errorMessage: "",
    createdAt: prev?.createdAt || Date.now(),
    ...prev,
    ...patch,
    updatedAt: Date.now(),
  };
  const statusChanged = !prev || prev.status !== next.status;
  if (statusChanged && next.status === "succeeded") {
    hasUnseenDownloadDone = true;
  }
  externalDownloads.set(next.id, next);

  // Cap stored records to keep drawer snappy over long sessions.
  if (externalDownloads.size > 40) {
    for (const [k, v] of externalDownloads) {
      if (externalDownloads.size <= 35) break;
      if (v.status === "succeeded" || v.status === "error") {
        externalDownloads.delete(k);
      }
    }
  }

  notifyDownloadsUpdated(statusChanged || next.status === "succeeded" || next.status === "error");
  return next;
}

export function clearFinishedExternalDownloads() {
  for (const [k, v] of externalDownloads) {
    if (v.status === "succeeded" || v.status === "error") {
      externalDownloads.delete(k);
    }
  }
  hasUnseenDownloadDone = false;
  notifyDownloadsUpdated(true);
}

function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getTabModels(win, allWs = readAllWorkspaces()) {
  const gBrowser = win.gBrowser;
  if (!gBrowser) return [];
  return [...gBrowser.tabs].map((tab, idx) => ({
    id: String(idx),
    tab,
    pinned: tab.pinned,
    burner: tab.hasAttribute("homura-burner"),
    shielded: tab.hasAttribute("homura-shielded") || tab.soundPlaying,
    workspaceId: normalizeWorkspaceId(tab.getAttribute("homura-workspace"), allWs),
  }));
}

export function applyWorkspaceVisibility(win, thermal) {
  const gBrowser = win.gBrowser;
  if (!gBrowser) return;
  const allWs = readAllWorkspaces();
  const activeWs = normalizeWorkspaceId(Services.prefs.getStringPref(PREF_ACTIVE_WS, "general"), allWs);
  const models = getTabModels(win, allWs);
  const plan = resolveWorkspaceTabVisibility(models, activeWs, allWs);

  for (const item of plan) {
    const tab = models[Number(item.id)]?.tab;
    if (!tab) continue;
    try {
      if (item.visible) {
        gBrowser.showTab(tab);
      } else {
        gBrowser.hideTab(tab);
        if (item.shouldSleep) {
          thermal?.sleepTabNow?.(tab);
        }
      }
    } catch {
      // Ignore tab visibility restriction edge cases
    }
  }

  // Ensure selected tab is visible in active workspace
  if (gBrowser.selectedTab?.hidden) {
    const firstVisible = [...gBrowser.tabs].find((t) => !t.hidden);
    if (firstVisible) {
      gBrowser.selectedTab = firstVisible;
    } else {
      const fresh = gBrowser.addTrustedTab("about:newtab", { inBackground: false });
      fresh.setAttribute("homura-workspace", activeWs);
    }
  }
  syncWorkspaceButton(win);
}

export function syncWorkspaceButton(win) {
  const doc = win?.document;
  if (!doc) return;
  const allWs = readAllWorkspaces();
  const activeWs = normalizeWorkspaceId(Services.prefs.getStringPref(PREF_ACTIVE_WS, "general"), allWs);
  const meta = getWorkspaceMeta(activeWs, allWs);
  const btn = doc.getElementById("homura-workspace-btn");
  const dot = doc.getElementById("homura-workspace-btn-dot");
  if (btn) {
    const label = `Workspaces: ${meta.name} (Inactive workspaces sleep at 0 MB)`;
    btn.title = label;
    btn.setAttribute("aria-label", label);
  }
  if (dot) dot.style.backgroundColor = meta.color;
}

export function switchWorkspace(win, thermal, wsId) {
  const allWs = readAllWorkspaces();
  const next = normalizeWorkspaceId(wsId, allWs);
  Services.prefs.setStringPref(PREF_ACTIVE_WS, next);
  if (win.gBrowser?.selectedTab && win.gBrowser.tabContainer?.querySelectorAll(":scope > tab:not([hidden])").length === 0) {
    // handled cleanly inside applyWorkspaceVisibility
  }
  exitSplitView(win);
  applyWorkspaceVisibility(win, thermal);
  // If no visible non-pinned tab in the destination workspace exists yet, focus or open one
  const gBrowser = win.gBrowser;
  if (gBrowser) {
    const hasWorkspaceTab = [...gBrowser.tabs].some(
      (t) => !t.pinned && normalizeWorkspaceId(t.getAttribute("homura-workspace"), allWs) === next
    );
    if (!hasWorkspaceTab) {
      const fresh = gBrowser.addTrustedTab("about:newtab", { inBackground: false });
      fresh.setAttribute("homura-workspace", next);
      gBrowser.selectedTab = fresh;
    } else if (gBrowser.selectedTab?.pinned) {
      const firstWs = [...gBrowser.tabs].find(
        (t) => !t.pinned && normalizeWorkspaceId(t.getAttribute("homura-workspace"), allWs) === next
      );
      if (firstWs) gBrowser.selectedTab = firstWs;
    }
  }
  syncWorkspaceButton(win);
}

export function moveTabToWorkspace(win, thermal, tab, wsId) {
  if (!tab) return;
  const allWs = readAllWorkspaces();
  const next = normalizeWorkspaceId(wsId, allWs);
  tab.setAttribute("homura-workspace", next);
  applyWorkspaceVisibility(win, thermal);
}

export function reopenClosedTabFromMemory(win, thermal) {
  const stack = win.__homuraClosedTabs || [];
  const { item, stack: rest } = popEphemeralClosedTab(stack);
  win.__homuraClosedTabs = rest;
  if (!item?.url) return false;
  const activeWs = normalizeWorkspaceId(Services.prefs.getStringPref(PREF_ACTIVE_WS, "general"));
  if (item.workspaceId !== activeWs) {
    Services.prefs.setStringPref(PREF_ACTIVE_WS, item.workspaceId);
  }
  const tab = win.gBrowser.addTrustedTab(item.url, { inBackground: false });
  tab.setAttribute("homura-workspace", item.workspaceId);
  applyWorkspaceVisibility(win, thermal);
  return true;
}

export function initWorkspacesAndUndo(win, thermal) {
  const gBrowser = win.gBrowser;
  if (!gBrowser || win.__homuraWsInitialized) return;
  win.__homuraWsInitialized = true;
  win.__homuraClosedTabs = [];

  const activeWs = normalizeWorkspaceId(Services.prefs.getStringPref(PREF_ACTIVE_WS, "general"));
  for (const tab of gBrowser.tabs) {
    if (!tab.hasAttribute("homura-workspace")) {
      tab.setAttribute("homura-workspace", activeWs);
    }
  }

  gBrowser.tabContainer.addEventListener("TabOpen", (ev) => {
    const tab = ev.target;
    const curWs = normalizeWorkspaceId(Services.prefs.getStringPref(PREF_ACTIVE_WS, "general"));
    if (!tab.hasAttribute("homura-workspace")) {
      tab.setAttribute("homura-workspace", curWs);
    }
    syncWorkspaceButton(win);
  });

  gBrowser.tabContainer.addEventListener("TabClose", (ev) => {
    const tab = ev.target;
    const rawSpec = tab?.linkedBrowser?.currentURI?.spec || "";
    const parsedWb = parseWaybackUrl(rawSpec);
    const cleanUrl = parsedWb.isWayback ? parsedWb.originalUrl : rawSpec;
    win.__homuraClosedTabs = pushEphemeralClosedTab(win.__homuraClosedTabs, {
      url: cleanUrl,
      title: tab.label || cleanUrl,
      workspaceId: tab.getAttribute("homura-workspace") || "general",
      burner: tab.hasAttribute("homura-burner"),
    });
    if (tab.hasAttribute("homura-split-tab")) {
      const otherSplit = [...gBrowser.tabs].find(
        (t) => t !== tab && t.hasAttribute("homura-split-tab")
      );
      if (otherSplit && gBrowser.selectedTab === tab) {
        gBrowser.selectedTab = otherSplit;
      }
      exitSplitView(win);
    }
  });

  syncWorkspaceButton(win);
}

export function ensureWorkspacesDrawer(win, thermal) {
  const doc = win.document;
  let drawer = doc.getElementById("homura-workspaces-drawer");
  if (drawer) return drawer;

  drawer = doc.createElementNS(HTML_NS, "div");
  drawer.id = "homura-workspaces-drawer";
  drawer.className = "homura-floating-card";
  drawer.hidden = true;
  drawer.addEventListener("click", (ev) => ev.stopPropagation());

  const head = doc.createElementNS(HTML_NS, "div");
  head.className = "homura-drawer-head";
  const titleWrap = doc.createElementNS(HTML_NS, "div");
  titleWrap.className = "homura-drawer-titlewrap";
  const wsSvg = doc.createElementNS(SVG_NS, "svg");
  wsSvg.setAttribute("viewBox", "0 0 24 24");
  for (const d of ["M12 2L2 7l10 5 10-5-10-5z", "M2 17l10 5 10-5", "M2 12l10 5 10-5"]) {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    wsSvg.appendChild(p);
  }
  const title = doc.createElementNS(HTML_NS, "span");
  title.textContent = "Workspaces";
  titleWrap.append(wsSvg, title);

  const headActions = doc.createElementNS(HTML_NS, "div");
  headActions.className = "homura-drawer-head-actions";
  const undoBtn = doc.createElementNS(HTML_NS, "button");
  undoBtn.id = "homura-ws-undo-btn";
  undoBtn.type = "button";
  undoBtn.className = "homura-drawer-pill";
  undoBtn.textContent = "Reopen";
  undoBtn.title = "Reopen recently closed tab (RAM-only undo · Ctrl+Shift+T)";
  undoBtn.addEventListener("click", () => {
    reopenClosedTabFromMemory(win, thermal);
    refresh();
  });

  const closeBtn = doc.createElementNS(HTML_NS, "button");
  closeBtn.id = "homura-ws-close-btn";
  closeBtn.type = "button";
  closeBtn.className = "homura-icon-btn";
  closeBtn.title = "Close";
  const closeSvg = doc.createElementNS(SVG_NS, "svg");
  closeSvg.setAttribute("viewBox", "0 0 24 24");
  for (const d of ["M18 6 6 18", "M6 6l12 12"]) {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    closeSvg.appendChild(p);
  }
  closeBtn.appendChild(closeSvg);
  closeBtn.addEventListener("click", () => {
    drawer.hidden = true;
  });

  headActions.append(undoBtn, closeBtn);
  head.append(titleWrap, headActions);

  const list = doc.createElementNS(HTML_NS, "div");
  list.className = "homura-ws-list";

  const addRow = doc.createElementNS(HTML_NS, "form");
  addRow.className = "homura-ws-add-row";
  let pickedColorIdx = 4;
  const colorBtn = doc.createElementNS(HTML_NS, "button");
  colorBtn.type = "button";
  colorBtn.id = "homura-ws-color-btn";
  colorBtn.className = "homura-ws-color-pick";
  colorBtn.title = "Cycle workspace badge color";
  colorBtn.style.backgroundColor = WORKSPACE_COLORS[pickedColorIdx];
  colorBtn.addEventListener("click", () => {
    pickedColorIdx = (pickedColorIdx + 1) % WORKSPACE_COLORS.length;
    colorBtn.style.backgroundColor = WORKSPACE_COLORS[pickedColorIdx];
  });

  const nameInput = doc.createElementNS(HTML_NS, "input");
  nameInput.id = "homura-ws-new-input";
  nameInput.type = "text";
  nameInput.maxLength = 24;
  nameInput.placeholder = "+ New workspace name…";
  nameInput.className = "homura-ws-new-input";

  const createBtn = doc.createElementNS(HTML_NS, "button");
  createBtn.id = "homura-ws-create-btn";
  createBtn.type = "submit";
  createBtn.className = "homura-ws-move-btn";
  createBtn.textContent = "Add";

  addRow.append(colorBtn, nameInput, createBtn);

  const refresh = () => {
    const customList = readCustomWorkspaces();
    const allWs = getAllWorkspaces(customList);
    const activeWs = normalizeWorkspaceId(Services.prefs.getStringPref(PREF_ACTIVE_WS, "general"), allWs);
    const tabs = [...(win.gBrowser?.tabs || [])];
    const closedCount = (win.__homuraClosedTabs || []).length;
    undoBtn.hidden = closedCount === 0;
    undoBtn.textContent = closedCount > 0 ? `Reopen (${closedCount})` : "Reopen";
    addRow.hidden = customList.length >= 8;
    list.replaceChildren();

    for (const ws of allWs) {
      const isActive = ws.id === activeWs;
      const count = tabs.filter((t) => !t.pinned && normalizeWorkspaceId(t.getAttribute("homura-workspace"), allWs) === ws.id).length;
      const row = doc.createElementNS(HTML_NS, "div");
      row.className = `homura-ws-row${isActive ? " active" : ""}`;

      const switchBtn = doc.createElementNS(HTML_NS, "button");
      switchBtn.type = "button";
      switchBtn.className = "homura-ws-switch";
      const dot = doc.createElementNS(HTML_NS, "span");
      dot.className = "homura-ws-dot";
      dot.style.backgroundColor = ws.color;
      const name = doc.createElementNS(HTML_NS, "strong");
      name.textContent = ws.name;
      const badge = doc.createElementNS(HTML_NS, "small");
      badge.textContent = isActive ? `${count} active` : count > 0 ? `${count} · 0M` : "Empty";
      switchBtn.append(dot, name, badge);
      switchBtn.addEventListener("click", () => {
        switchWorkspace(win, thermal, ws.id);
        drawer.hidden = true;
      });

      row.appendChild(switchBtn);
      if (!isActive && !win.gBrowser?.selectedTab?.pinned) {
        const moveBtn = doc.createElementNS(HTML_NS, "button");
        moveBtn.type = "button";
        moveBtn.className = "homura-ws-move-btn";
        moveBtn.textContent = "Send Tab";
        moveBtn.title = `Move active tab to ${ws.name}`;
        moveBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          moveTabToWorkspace(win, thermal, win.gBrowser?.selectedTab, ws.id);
          refresh();
        });
        row.appendChild(moveBtn);
      }
      if (ws.custom) {
        const delBtn = doc.createElementNS(HTML_NS, "button");
        delBtn.type = "button";
        delBtn.className = "homura-drawer-remove";
        delBtn.textContent = "×";
        delBtn.title = `Delete workspace ${ws.name} (tabs move to General)`;
        delBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          for (const t of win.gBrowser?.tabs || []) {
            if (normalizeWorkspaceId(t.getAttribute("homura-workspace"), allWs) === ws.id) {
              t.setAttribute("homura-workspace", "general");
            }
          }
          const remaining = removeCustomWorkspace(customList, ws.id);
          Services.prefs.setStringPref(PREF_CUSTOM_WS, JSON.stringify(remaining));
          if (activeWs === ws.id) {
            switchWorkspace(win, thermal, "general");
          } else {
            applyWorkspaceVisibility(win, thermal);
          }
          refresh();
        });
        row.appendChild(delBtn);
      }
      list.appendChild(row);
    }
  };

  addRow.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const rawName = nameInput.value.trim();
    if (!rawName) return;
    const nextList = addCustomWorkspace(readCustomWorkspaces(), rawName, WORKSPACE_COLORS[pickedColorIdx]);
    Services.prefs.setStringPref(PREF_CUSTOM_WS, JSON.stringify(nextList));
    nameInput.value = "";
    pickedColorIdx = (pickedColorIdx + 1) % WORKSPACE_COLORS.length;
    colorBtn.style.backgroundColor = WORKSPACE_COLORS[pickedColorIdx];
    applyWorkspaceVisibility(win, thermal);
    refresh();
  });

  drawer._refresh = refresh;
  drawer.append(head, list, addRow);
  doc.documentElement.appendChild(drawer);
  return drawer;
}

/* ================= Split-Pane Side-by-Side Tabs ================= */

function keepSplitLayersActive(win) {
  const gBrowser = win?.gBrowser;
  const doc = win?.document;
  if (!gBrowser || !doc?.getElementById("tabbrowser-tabpanels")?.hasAttribute("homura-splitting")) return;
  for (const tab of gBrowser.tabs) {
    if (!tab.hasAttribute("homura-split-tab")) continue;
    const panel = doc.getElementById(tab.linkedPanel);
    panel?.classList.add("deck-selected");
    const b = tab.linkedBrowser;
    if (!b) continue;
    try {
      b.docShellIsActive = true;
      b.renderLayers = true;
      b.preserveLayers?.(true);
    } catch {
      // ignore closed docshell
    }
  }
}

const SPLIT_RATIOS = [50, 65, 35];

function applySplitRatio(win, rawPct = 50) {
  const doc = win?.document;
  const tpp = doc?.getElementById("tabbrowser-tabpanels");
  if (!tpp) return 50;
  const clamped = Math.max(25, Math.min(75, Math.round(Number(rawPct) || 50)));
  tpp.style.setProperty("--homura-split-pct", `${clamped}%`);
  tpp.dataset.homuraSplitPct = String(clamped);
  const ratioLabel = doc.querySelector("#homura-split-ratio-btn span");
  if (ratioLabel) {
    ratioLabel.textContent = `${clamped}/${100 - clamped}`;
  }
  return clamped;
}

function ensureSplitResizer(win) {
  const doc = win.document;
  const tpp = doc.getElementById("tabbrowser-tabpanels");
  if (!tpp) return null;
  let handle = doc.getElementById("homura-split-resizer");
  if (handle) return handle;

  handle = doc.createElementNS(HTML_NS, "div");
  handle.id = "homura-split-resizer";
  handle.title = "Drag to resize split panes (Double-click resets 50/50)";
  handle.hidden = true;

  handle.addEventListener("dblclick", (ev) => {
    ev.stopPropagation();
    applySplitRatio(win, 50);
  });

  handle.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || !tpp.hasAttribute("homura-splitting")) return;
    ev.preventDefault();
    ev.stopPropagation();
    tpp.setAttribute("homura-split-dragging", "true");
    try {
      handle.setPointerCapture?.(ev.pointerId);
    } catch {
      // ignore synthetic events
    }

    const onMove = (moveEv) => {
      const rect = tpp.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = ((moveEv.clientX - rect.left) / rect.width) * 100;
      applySplitRatio(win, pct);
    };

    const onUp = (upEv) => {
      tpp.removeAttribute("homura-split-dragging");
      try {
        handle.releasePointerCapture?.(upEv.pointerId);
      } catch {
        // ignore
      }
      win.removeEventListener("pointermove", onMove);
      win.removeEventListener("pointerup", onUp);
      win.removeEventListener("pointercancel", onUp);
    };

    win.addEventListener("pointermove", onMove);
    win.addEventListener("pointerup", onUp);
    win.addEventListener("pointercancel", onUp);
  });

  tpp.appendChild(handle);
  return handle;
}

function ensureSplitControlsBar(win) {
  const doc = win.document;
  let bar = doc.getElementById("homura-split-controls");
  if (bar) return bar;

  bar = doc.createElementNS(HTML_NS, "div");
  bar.id = "homura-split-controls";
  bar.hidden = true;

  const mkBtn = (id, text, title, paths, onClick) => {
    const btn = doc.createElementNS(HTML_NS, "button");
    btn.id = id;
    btn.type = "button";
    btn.className = "homura-split-btn";
    btn.title = title;
    const svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    for (const d of paths) {
      const p = doc.createElementNS(SVG_NS, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    }
    const span = doc.createElementNS(HTML_NS, "span");
    span.textContent = text;
    btn.append(svg, span);
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      onClick();
    });
    return btn;
  };

  const ratioBtn = mkBtn(
    "homura-split-ratio-btn",
    "50/50",
    "Cycle split pane ratio (50/50, 65/35, 35/65)",
    ["M9 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4", "M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4", "M12 3v18"],
    () => {
      const tpp = doc.getElementById("tabbrowser-tabpanels");
      const cur = Number(tpp?.dataset.homuraSplitPct || 50);
      const idx = SPLIT_RATIOS.indexOf(cur);
      const next = SPLIT_RATIOS[(idx + 1) % SPLIT_RATIOS.length];
      applySplitRatio(win, next);
    }
  );

  const swapBtn = mkBtn(
    "homura-split-swap-btn",
    "Swap",
    "Swap left and right split tabs",
    ["M7 16V4m0 0L3 8m4-4 4 4", "M17 8v12m0 0 4-4m-4 4-4-4"],
    () => {
      const tabs = [...(win.gBrowser?.tabs || [])];
      const leftTab = tabs.find((t) => t.getAttribute("homura-split-tab") === "left");
      const rightTab = tabs.find((t) => t.getAttribute("homura-split-tab") === "right");
      if (!leftTab || !rightTab) return;
      const pL = doc.getElementById(leftTab.linkedPanel);
      const pR = doc.getElementById(rightTab.linkedPanel);
      if (!pL || !pR) return;
      leftTab.setAttribute("homura-split-tab", "right");
      rightTab.setAttribute("homura-split-tab", "left");
      pL.setAttribute("homura-split-pane", "right");
      pR.setAttribute("homura-split-pane", "left");
      keepSplitLayersActive(win);
    }
  );

  const unsplitBtn = mkBtn(
    "homura-split-unsplit-btn",
    "Unsplit",
    "Exit Split View and keep both tabs open (Ctrl+Alt+S)",
    ["M15 3h6v6", "M9 21H3v-6", "M21 3l-7 7", "M3 21l7-7"],
    () => exitSplitView(win)
  );

  const closeActiveBtn = mkBtn(
    "homura-split-close-btn",
    "Close Pane",
    "Close active split tab and return to the other tab",
    ["M18 6 6 18", "M6 6l12 12"],
    () => {
      const gBrowser = win.gBrowser;
      const active = gBrowser?.selectedTab;
      if (!gBrowser || !active) return;
      const partner = [...gBrowser.tabs].find((t) => t !== active && t.hasAttribute("homura-split-tab"));
      if (partner) {
        gBrowser.selectedTab = partner;
      }
      exitSplitView(win);
      if (gBrowser.tabs.length > 1) {
        gBrowser.removeTab(active);
      }
    }
  );
  closeActiveBtn.classList.add("danger");

  bar.append(ratioBtn, swapBtn, unsplitBtn, closeActiveBtn);
  doc.documentElement.appendChild(bar);
  return bar;
}

export function exitSplitView(win) {
  const doc = win?.document;
  const gBrowser = win?.gBrowser;
  const tpp = doc?.getElementById("tabbrowser-tabpanels");
  const bar = doc?.getElementById("homura-split-controls");
  const resizer = doc?.getElementById("homura-split-resizer");
  if (bar) bar.hidden = true;
  if (resizer) resizer.hidden = true;
  if (!tpp) return;
  tpp.removeAttribute("homura-splitting");
  tpp.removeAttribute("homura-split-dragging");
  tpp.style.removeProperty("--homura-split-pct");
  delete tpp.dataset.homuraSplitPct;
  for (const el of doc.querySelectorAll("[homura-split-pane]")) {
    el.removeAttribute("homura-split-pane");
    el.removeAttribute("homura-split-active");
    if (gBrowser?.selectedTab?.linkedPanel !== el.id) {
      el.classList.remove("deck-selected");
    }
  }
  for (const tab of gBrowser?.tabs || []) {
    if (tab.hasAttribute("homura-split-tab")) {
      tab.removeAttribute("homura-split-tab");
      const b = tab.linkedBrowser;
      if (b) {
        try {
          b.preserveLayers?.(false);
          if (tab !== gBrowser.selectedTab) {
            b.docShellIsActive = false;
            b.renderLayers = false;
          }
        } catch {
          // ignore
        }
      }
    }
  }
}

export function toggleSplitView(win, explicitPartnerTab = null) {
  const doc = win?.document;
  const gBrowser = win?.gBrowser;
  const tpp = doc?.getElementById("tabbrowser-tabpanels");
  if (!doc || !gBrowser || !tpp) return false;

  if (tpp.hasAttribute("homura-splitting") && !explicitPartnerTab) {
    exitSplitView(win);
    return false;
  }

  exitSplitView(win);

  const leftTab = gBrowser.selectedTab;
  let rightTab = explicitPartnerTab && explicitPartnerTab !== leftTab ? explicitPartnerTab : null;
  if (!rightTab) {
    const visibleOthers = [...gBrowser.tabs].filter((t) => !t.hidden && t !== leftTab);
    rightTab = visibleOthers[visibleOthers.length - 1] || null;
  }
  if (!rightTab) {
    const activeWs = normalizeWorkspaceId(Services.prefs.getStringPref(PREF_ACTIVE_WS, "general"));
    rightTab = gBrowser.addTrustedTab("about:newtab", { inBackground: true });
    rightTab.setAttribute("homura-workspace", activeWs);
  }
  if (rightTab.hidden) gBrowser.showTab(rightTab);
  if (rightTab.hasAttribute("pending")) gBrowser.reloadTab(rightTab);

  const panelL = doc.getElementById(leftTab.linkedPanel);
  const panelR = doc.getElementById(rightTab.linkedPanel);
  if (!panelL || !panelR || panelL === panelR) return false;

  leftTab.setAttribute("homura-split-tab", "left");
  rightTab.setAttribute("homura-split-tab", "right");
  panelL.setAttribute("homura-split-pane", "left");
  panelR.setAttribute("homura-split-pane", "right");
  panelL.setAttribute("homura-split-active", "true");
  tpp.setAttribute("homura-splitting", "true");

  if (!win.__homuraSplitSelectBound) {
    win.__homuraSplitSelectBound = true;
    gBrowser.tabContainer.addEventListener("TabSelect", () => {
      win.setTimeout(() => keepSplitLayersActive(win), 0);
    });
  }
  keepSplitLayersActive(win);
  win.setTimeout(() => keepSplitLayersActive(win), 80);

  const bindFocus = (panel, tab, otherPanel) => {
    if (panel.__homuraSplitBound) return;
    panel.__homuraSplitBound = true;
    panel.addEventListener("mousedown", () => {
      if (!tpp.hasAttribute("homura-splitting")) return;
      if (gBrowser.selectedTab !== tab) gBrowser.selectedTab = tab;
      panel.setAttribute("homura-split-active", "true");
      otherPanel?.removeAttribute("homura-split-active");
      keepSplitLayersActive(win);
    });
  };
  bindFocus(panelL, leftTab, panelR);
  bindFocus(panelR, rightTab, panelL);
  ensureSplitControlsBar(win).hidden = false;
  applySplitRatio(win, 50);
  const resizer = ensureSplitResizer(win);
  if (resizer) resizer.hidden = false;
  return true;
}

/* ================= Reader Mode & Built-In Capture ================= */

export function toggleReaderMode(win) {
  const doc = win?.document;
  const gBrowser = win?.gBrowser;
  const spec = gBrowser?.selectedBrowser?.currentURI?.spec || "";
  if (!spec) return false;

  if (spec.startsWith("about:reader")) {
    try {
      const target = new URL(spec).searchParams.get("url");
      if (target && /^https?:\/\//i.test(target)) {
        win.openTrustedLinkIn(target, "current");
        return true;
      }
    } catch {
      // fall through
    }
  }

  const builtInBtn = doc.getElementById("reader-mode-button");
  if (builtInBtn && !builtInBtn.hidden) {
    builtInBtn.click();
    return true;
  }

  if (/^https?:\/\//i.test(spec)) {
    win.openTrustedLinkIn(`about:reader?url=${encodeURIComponent(spec)}`, "current");
    return true;
  }
  return false;
}

export async function capturePageScreenshot(win) {
  const doc = win?.document;
  const bc = win?.gBrowser?.selectedBrowser?.browsingContext;
  if (!doc || !bc?.currentWindowGlobal) return { ok: false, error: "No active page" };

  try {
    const scale = Math.min(2, Math.max(1, win.devicePixelRatio || 1));
    const bitmap = await bc.currentWindowGlobal.drawSnapshot(null, scale, "#0e0c14");
    const canvas = doc.createElementNS(HTML_NS, "canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close?.();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return { ok: false, error: "PNG export failed" };
    const buf = new Uint8Array(await blob.arrayBuffer());

    const dlDir = await Downloads.getPreferredDownloadsDirectory();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const filename = `homura-shot-${stamp}.png`;
    const filePath = PathUtils.join(dlDir, filename);
    await IOUtils.write(filePath, buf);

    try {
      const item = new win.ClipboardItem({ "image/png": blob });
      await win.navigator.clipboard.write([item]);
    } catch {
      // Clipboard write optional when headless lacks clipboard focus
    }

    const dlBtn = doc.getElementById("homura-downloads-btn");
    if (dlBtn) {
      dlBtn.classList.add("is-active");
      win.setTimeout(() => dlBtn.classList.remove("is-active"), 2200);
    }
    return { ok: true, filePath, filename };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

/* ================= Lightweight Downloads Drawer ================= */

export function registerDownloadsExitHygiene() {
  ensureGeckoDownloadsView().catch(() => {});
  if (dlExitHookRegistered) return;
  dlExitHookRegistered = true;
  Services.obs.addObserver(async () => {
    if (!Services.prefs.getBoolPref(PREF_CLEAR_DL_EXIT, true)) return;
    try {
      externalDownloads.clear();
      const list = await Downloads.getList(Downloads.ALL);
      await list.removeFinished();
    } catch {
      // Ignore cleanup errors on shutdown
    }
  }, "quit-application-granted", false);
}

export function ensureDownloadsDrawer(win) {
  const doc = win.document;
  let drawer = doc.getElementById("homura-downloads-drawer");
  if (drawer) return drawer;

  ensureGeckoDownloadsView().catch(() => {});

  drawer = doc.createElementNS(HTML_NS, "div");
  drawer.id = "homura-downloads-drawer";
  drawer.className = "homura-floating-card";
  drawer.hidden = true;
  drawer.addEventListener("click", (ev) => ev.stopPropagation());

  const head = doc.createElementNS(HTML_NS, "div");
  head.className = "homura-drawer-head";
  const titleWrap = doc.createElementNS(HTML_NS, "div");
  titleWrap.className = "homura-drawer-titlewrap";
  const dlSvg = doc.createElementNS(SVG_NS, "svg");
  dlSvg.setAttribute("viewBox", "0 0 24 24");
  for (const d of ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "M7 10l5 5 5-5", "M12 15V3"]) {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    dlSvg.appendChild(p);
  }
  const heading = doc.createElementNS(HTML_NS, "span");
  heading.textContent = "Downloads";
  titleWrap.append(dlSvg, heading);

  const headActions = doc.createElementNS(HTML_NS, "div");
  headActions.className = "homura-drawer-head-actions";
  const clearBtn = doc.createElementNS(HTML_NS, "button");
  clearBtn.id = "homura-dl-clear-btn";
  clearBtn.type = "button";
  clearBtn.className = "homura-drawer-pill";
  clearBtn.textContent = "Clear Done";
  const closeBtn = doc.createElementNS(HTML_NS, "button");
  closeBtn.id = "homura-dl-close-btn";
  closeBtn.type = "button";
  closeBtn.className = "homura-icon-btn";
  closeBtn.title = "Close";
  const cSvg = doc.createElementNS(SVG_NS, "svg");
  cSvg.setAttribute("viewBox", "0 0 24 24");
  for (const d of ["M18 6 6 18", "M6 6l12 12"]) {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    cSvg.appendChild(p);
  }
  closeBtn.appendChild(cSvg);
  closeBtn.addEventListener("click", () => {
    drawer.hidden = true;
  });
  headActions.append(clearBtn, closeBtn);
  head.append(titleWrap, headActions);

  const listEl = doc.createElementNS(HTML_NS, "div");
  listEl.className = "homura-drawer-list";

  clearBtn.addEventListener("click", async () => {
    try {
      const list = await Downloads.getList(Downloads.ALL);
      await list.removeFinished();
      clearFinishedExternalDownloads();
      await refresh(true);
    } catch {
      // ignore
    }
  });

  const refresh = async (fromOpen = false) => {
    if (fromOpen && hasUnseenDownloadDone) {
      hasUnseenDownloadDone = false;
      computeDownloadBtnSummary()
        .then((summary) => applyDownloadBtnIndicator(doc, summary))
        .catch(() => {});
    }

    listEl.replaceChildren();
    const merged = [];

    for (const ext of externalDownloads.values()) {
      merged.push({
        sortTime: Number(ext.createdAt) || 0,
        isExternal: true,
        ext,
      });
    }

    try {
      const list = await Downloads.getList(Downloads.ALL);
      for (const dl of await list.getAll()) {
        const rawTime = dl.startTime?.getTime ? dl.startTime.getTime() : Number(dl.startTime || 0);
        merged.push({
          sortTime: Number.isFinite(rawTime) ? rawTime : 0,
          isExternal: false,
          dl,
        });
      }
    } catch {
      // ignore Gecko list failure
    }

    merged.sort((a, b) => b.sortTime - a.sortTime);
    const visible = merged.slice(0, 25);

    if (visible.length === 0) {
      const empty = doc.createElementNS(HTML_NS, "div");
      empty.className = "homura-drawer-empty";
      empty.textContent = "No active or recent downloads.";
      listEl.appendChild(empty);
      return;
    }

    for (const item of visible) {
      const row = doc.createElementNS(HTML_NS, "div");
      row.className = "homura-drawer-row homura-dl-row";

      const openBtn = doc.createElementNS(HTML_NS, "button");
      openBtn.type = "button";
      openBtn.className = "homura-drawer-item homura-dl-item";

      const topRow = doc.createElementNS(HTML_NS, "div");
      topRow.className = "homura-dl-top";
      const t = doc.createElementNS(HTML_NS, "strong");
      const badge = doc.createElementNS(HTML_NS, "span");
      badge.className = "homura-dl-badge";
      const sub = doc.createElementNS(HTML_NS, "small");
      sub.className = "homura-dl-sub";

      let isActive = false;
      let isProcessing = false;
      let pct = 0;

      if (item.isExternal) {
        const ext = item.ext;
        t.textContent = ext.filename || ext.platformLabel || "Video Download";
        openBtn.title = ext.errorMessage || ext.targetPath || ext.sourceUrl || ext.filename || "";
        pct = Math.max(0, Math.min(100, Number(ext.progress || 0)));

        if (ext.status === "downloading") {
          isActive = true;
          badge.textContent = `${Math.round(pct)}%`;
          sub.textContent = ext.statusDetail
            ? `${ext.platformLabel} · ${ext.statusDetail}`
            : `${ext.platformLabel} · Downloading...`;
        } else if (ext.status === "processing") {
          isActive = true;
          isProcessing = true;
          pct = Math.max(pct, 96);
          badge.textContent = "Muxing";
          badge.classList.add("is-processing");
          sub.textContent = `${ext.platformLabel} · ${ext.statusDetail || "Converting & merging..."}`;
        } else if (ext.status === "error") {
          badge.textContent = "Failed";
          badge.classList.add("is-error");
          const shortErr = String(ext.errorMessage || "Download failed").slice(0, 56);
          sub.textContent = `${ext.platformLabel} · ${shortErr}`;
        } else {
          const isAudio = /\.mp3$/i.test(ext.targetPath || ext.filename || "");
          badge.textContent = isAudio ? "MP3" : "MP4";
          badge.classList.add("is-done");
          const sz = formatBytes(ext.totalBytes);
          sub.textContent = `${ext.platformLabel} · ${sz || "Completed — Click to open"}`;
        }

        openBtn.addEventListener("click", () => {
          if (ext.status === "succeeded") {
            revealOrLaunchPath(ext.targetPath, ext.downloadsDir, true);
          } else {
            revealOrLaunchPath(ext.targetPath, ext.downloadsDir, false);
          }
        });
      } else {
        const dl = item.dl;
        const fileName = PathUtils.filename(dl.target?.path || "") || dl.source?.url || "Download";
        t.textContent = fileName;
        openBtn.title = dl.target?.path || dl.source?.url || fileName;
        const sizeStr = formatBytes(dl.totalBytes || dl.currentBytes);

        if (dl.succeeded) {
          badge.textContent = "Done";
          badge.classList.add("is-done");
          sub.textContent = sizeStr || "Completed";
        } else if (dl.error) {
          badge.textContent = "Failed";
          badge.classList.add("is-error");
          sub.textContent = "Download failed";
        } else if (dl.canceled) {
          badge.textContent = "Paused";
          sub.textContent = sizeStr || "Paused";
        } else {
          isActive = true;
          pct = Math.max(0, Math.min(100, Number(dl.progress || 0)));
          badge.textContent = `${Math.round(pct)}%`;
          sub.textContent = sizeStr ? `${formatBytes(dl.currentBytes) || "0 KB"} / ${sizeStr}` : "Downloading...";
        }

        openBtn.addEventListener("click", () => {
          if (dl.succeeded) dl.launch?.();
          else if (dl.canceled) dl.start?.();
          else dl.showContainingDirectory?.();
        });
      }

      topRow.append(t, badge);
      openBtn.append(topRow, sub);

      if (isActive) {
        const track = doc.createElementNS(HTML_NS, "div");
        track.className = `homura-dl-progress${isProcessing ? " is-processing" : ""}`;
        const fill = doc.createElementNS(HTML_NS, "div");
        fill.className = "homura-dl-progress-fill";
        fill.style.width = `${Math.max(4, Math.min(100, Math.round(pct)))}%`;
        track.appendChild(fill);
        openBtn.appendChild(track);
      }

      const dirBtn = doc.createElementNS(HTML_NS, "button");
      dirBtn.type = "button";
      dirBtn.className = "homura-drawer-remove";
      dirBtn.textContent = "Dir";
      dirBtn.title = "Open containing folder";
      dirBtn.addEventListener("click", () => {
        if (item.isExternal) {
          revealOrLaunchPath(item.ext.targetPath, item.ext.downloadsDir, false);
        } else {
          item.dl.showContainingDirectory?.();
        }
      });

      row.append(openBtn, dirBtn);
      listEl.appendChild(row);
    }
  };

  drawer._render = refresh;
  drawer._refresh = () => refresh(true);
  drawer.append(head, listEl);
  doc.documentElement.appendChild(drawer);
  return drawer;
}

/* ============== Theme & Appearance Extension Compatibility Guard ============== */

let themeGuardRegistered = false;

export function showThemeConflictPopup(win, conflict) {
  const targetWin = win || Services.wm.getMostRecentBrowserWindow();
  const doc = targetWin?.document;
  if (!doc?.documentElement || !conflict?.conflict) return;

  doc.getElementById("homura-theme-conflict-overlay")?.remove();

  const overlay = doc.createElementNS(HTML_NS, "div");
  overlay.id = "homura-theme-conflict-overlay";

  const card = doc.createElementNS(HTML_NS, "div");
  card.id = "homura-theme-conflict-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");

  const header = doc.createElementNS(HTML_NS, "div");
  header.className = "homura-conflict-head";

  const iconWrap = doc.createElementNS(HTML_NS, "div");
  iconWrap.className = "homura-conflict-icon";
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  for (const d of [
    "M12 2L4 5.5v6.5c0 5.1 3.4 9.6 8 10.9 4.6-1.3 8-5.8 8-10.9V5.5L12 2z",
    "M12 8v5",
    "M12 16h.01",
  ]) {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  iconWrap.appendChild(svg);

  const titleBox = doc.createElementNS(HTML_NS, "div");
  titleBox.className = "homura-conflict-titlebox";
  const h3 = doc.createElementNS(HTML_NS, "h3");
  h3.textContent = conflict.title || "Incompatible Appearance Add-on Blocked";
  const pill = doc.createElementNS(HTML_NS, "span");
  pill.className = "homura-conflict-name-pill";
  pill.textContent = conflict.addonName || "External Theme / Extension";
  titleBox.append(h3, pill);

  const closeBtn = doc.createElementNS(HTML_NS, "button");
  closeBtn.type = "button";
  closeBtn.className = "homura-icon-btn";
  closeBtn.title = "Close";
  const closeSvg = doc.createElementNS(SVG_NS, "svg");
  closeSvg.setAttribute("viewBox", "0 0 24 24");
  for (const d of ["M18 6 6 18", "M6 6l12 12"]) {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    closeSvg.appendChild(p);
  }
  closeBtn.appendChild(closeSvg);

  header.append(iconWrap, titleBox, closeBtn);

  const msg = doc.createElementNS(HTML_NS, "p");
  msg.className = "homura-conflict-msg";
  msg.textContent =
    conflict.reason ||
    "External Firefox themes and theme-changing extensions break Homura's Theme Forge styling and transparent glass chrome.";

  const tip = doc.createElementNS(HTML_NS, "div");
  tip.className = "homura-conflict-tip";
  tip.textContent =
    conflict.recommendedAction === "obsidian"
      ? "Use Homura's built-in Obsidian Smart Dark Mode in Settings -> Appearance for crisp low-RAM site darkening."
      : "Use Theme Forge inside Add-ons Manager (or Ctrl+Shift+T menu) for built-in palettes, custom wallpapers, and glass tab shapes.";

  const actions = doc.createElementNS(HTML_NS, "div");
  actions.className = "homura-conflict-actions";

  const dismiss = () => {
    overlay.remove();
    doc.removeEventListener("keydown", onKey, true);
  };
  const onKey = (ev) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      dismiss();
    }
  };
  doc.addEventListener("keydown", onKey, true);
  overlay.addEventListener("click", (ev) => {
    if (ev.target === overlay) dismiss();
  });
  closeBtn.addEventListener("click", dismiss);

  const dismissBtn = doc.createElementNS(HTML_NS, "button");
  dismissBtn.type = "button";
  dismissBtn.className = "homura-conflict-sec-btn";
  dismissBtn.textContent = "Got It";
  dismissBtn.addEventListener("click", dismiss);

  const primaryBtn = doc.createElementNS(HTML_NS, "button");
  primaryBtn.type = "button";
  primaryBtn.className = "homura-conflict-pri-btn";
  primaryBtn.textContent = conflict.recommendedLabel || "Open Theme Forge";
  primaryBtn.addEventListener("click", () => {
    dismiss();
    const targetUrl =
      conflict.recommendedAction === "obsidian" ? "about:settings" : "about:addons#themeforge";
    try {
      targetWin.openTrustedLinkIn?.(targetUrl, "tab");
    } catch {
      // Ignore link fallback issues
    }
  });

  actions.append(dismissBtn, primaryBtn);
  card.append(header, msg, tip, actions);
  overlay.appendChild(card);
  doc.documentElement.appendChild(overlay);
}

function inspectAddonConflict(addon) {
  if (!addon) return null;
  const perms = addon.userPermissions?.permissions || addon.permissions || [];
  return detectThemeCompatibilityConflict({
    id: addon.id,
    type: addon.type,
    name: addon.name,
    permissions: perms,
  });
}

async function neutralizeEnabledConflict(addon) {
  try {
    if (addon.type === "theme" && !ALLOWED_INTERNAL_THEMES.has(addon.id)) {
      const darkBase = await AddonManager.getAddonByID("firefox-compact-dark@mozilla.org");
      await darkBase?.enable?.();
    }
    if (addon.userDisabled === false && typeof addon.disable === "function") {
      await addon.disable();
    }
  } catch {
    // Non-fatal fallback
  }
}

export function registerThemeExtensionGuard() {
  if (themeGuardRegistered) return;
  themeGuardRegistered = true;

  try {
    AddonManager.addInstallListener({
      onDownloadEnded(install) {
        const conflict = inspectAddonConflict(install?.addon);
        if (!conflict) return true;
        try {
          install.cancel();
        } catch {
          // Ignore cancel error
        }
        showThemeConflictPopup(Services.wm.getMostRecentBrowserWindow(), conflict);
        return false;
      },
      onInstallStarted(install) {
        const conflict = inspectAddonConflict(install?.addon);
        if (!conflict) return true;
        try {
          install.cancel();
        } catch {
          // Ignore cancel error
        }
        showThemeConflictPopup(Services.wm.getMostRecentBrowserWindow(), conflict);
        return false;
      },
    });

    AddonManager.addAddonListener({
      onInstalled(addon) {
        if (!addon || addon.isBuiltin || addon.locationName === "app-builtin") {
          return;
        }
        const conflict = inspectAddonConflict(addon);
        if (!conflict) return;
        neutralizeEnabledConflict(addon);
        showThemeConflictPopup(Services.wm.getMostRecentBrowserWindow(), conflict);
      },
      onEnabled(addon) {
        const conflict = inspectAddonConflict(addon);
        if (!conflict) return;
        neutralizeEnabledConflict(addon);
        showThemeConflictPopup(Services.wm.getMostRecentBrowserWindow(), conflict);
      },
    });

    // Enforce cleanly on startup if an older profile already had an incompatible theme enabled.
    AddonManager.getAddonsByTypes(["theme", "extension"])
      .then((addons) => {
        for (const addon of addons || []) {
          if (!addon?.isActive) continue;
          const conflict = inspectAddonConflict(addon);
          if (conflict) {
            neutralizeEnabledConflict(addon);
          }
        }
      })
      .catch(() => {});
  } catch {
    themeGuardRegistered = false;
  }
}
