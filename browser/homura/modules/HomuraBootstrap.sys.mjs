/**
 * HomuraBootstrap.sys.mjs — Initializes Homura's Thermal RAM Engine, Per-Tab
 * RAM Badges, Theme Forge, Burner Tabs, Anti-AI & SiteEnhancements Actors,
 * toolbar icon cluster, Bookmarks popover (+ Add & folders), Site Shield /
 * Site Nuke popover, Cinema Video Dimmer, and Ctrl+K Command Palette.
 */

import { TabRamMonitor } from "resource://homura/TabRamMonitor.sys.mjs";
import { TabThermalEngine } from "resource://homura/TabThermalEngine.sys.mjs";
import { ThemeForge } from "resource://homura/ThemeForge.sys.mjs";
import { BurnerTabs } from "resource://homura/BurnerTabs.sys.mjs";
import { TimeTravelEngine } from "resource://homura/TimeTravelEngine.sys.mjs";
import { HomuraVideoGrabber } from "resource://homura/HomuraVideoGrabber.sys.mjs";
import { HomuraUpdater } from "resource://homura/HomuraUpdater.sys.mjs";
import { initWindowUpdaterUi } from "resource://homura/HomuraUpdaterUi.sys.mjs";
import { initPageInfoEnhancements } from "resource://homura/PageInfoEnhancer.sys.mjs";
import { initStatusAndProgress, updateStatusBarRamTotal } from "resource://homura/HomuraStatusAndProgress.sys.mjs";
import { HomuraProfiles, initProfilesUi } from "resource://homura/HomuraProfiles.sys.mjs";
import { resolveSocialVideoTarget } from "resource://homura/shared/video-grabber-core.mjs";
import {
  applyWorkspaceVisibility,
  capturePageScreenshot,
  ensureDownloadsDrawer,
  ensureWorkspacesDrawer,
  exitSplitView,
  initWorkspacesAndUndo,
  moveTabToWorkspace,
  registerDownloadsExitHygiene,
  registerThemeExtensionGuard,
  reopenClosedTabFromMemory,
  switchWorkspace,
  toggleReaderMode,
  toggleSplitView,
} from "resource://homura/WorkspaceAndTools.sys.mjs";
import { DEFAULT_WORKSPACES, getAllWorkspaces, parseCustomWorkspaces } from "resource://homura/shared/workspaces-core.mjs";
import { TabRamBadgeController } from "resource://homura/TabRamBadge.mjs";
import { toggleBypassHost } from "resource://homura/shared/anti-ai-core.mjs";
import { toggleDarkBypassHost } from "resource://homura/shared/dark-mode-core.mjs";
import { stripTrackingParams } from "resource://homura/shared/url-hygiene-core.mjs";
import { ENGINE_INTERNALS_GROUPS } from "resource://homura/shared/internals-core.mjs";
import {
  DEFAULT_PINNED_TOOLBAR_BUTTONS,
  parsePinnedToolbarButtons,
  TOOLBAR_BUTTON_DEFS,
  toggleToolbarButtonPin,
} from "resource://homura/shared/toolbar-core.mjs";
import {
  buildWaybackUrl,
  ERA_PRESETS,
  normalizeDateStr,
  normalizeHostToken,
  normalizeTimeStr,
  parseWaybackUrl,
} from "resource://homura/shared/time-travel-core.mjs";

const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";

let actorsRegistered = false;
let chromeSheetLoaded = false;
let windowHooksRegistered = false;

const AUX_CHROME_DOC_RE = /^(?:chrome:\/\/(?:browser\/content\/places\/|devtools\/|browser\/content\/pageinfo\/|global\/content\/(?:print\.html|(?:common|select)Dialog\.xhtml)|pippki\/|browser\/content\/aboutDialog\.xhtml)|about:devtools-toolbox)/i;

function routeImportWizardToHomura(sourceWin) {
  const browserWin =
    Services.wm.getMostRecentWindow("navigator:browser") ||
    sourceWin?.opener?.top ||
    sourceWin;
  if (typeof browserWin?.switchToTabHavingURI === "function") {
    browserWin.switchToTabHavingURI("about:settings#general-migrate", true, {
      ignoreFragment: "whenComparingAndReplace",
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    });
    browserWin.focus?.();
  } else {
    browserWin?.openTrustedLinkIn?.("about:settings#general-migrate", "tab");
    browserWin?.focus?.();
  }
}

function hookMigrationWizardRedirects(win) {
  try {
    if (win?.MigrationUtils && !win.MigrationUtils.__homuraRedirected) {
      win.MigrationUtils.__homuraRedirected = true;
      win.MigrationUtils.showMigrationWizard = () => {
        routeImportWizardToHomura(win);
        return Promise.resolve();
      };
    }
    const doc = win?.document;
    for (const cmdId of [
      "cmd_file_importFromAnotherBrowser",
      "cmd_help_importFromAnotherBrowser",
      "placesCmd_importFromBrowser",
    ]) {
      const el = doc?.getElementById(cmdId);
      if (el && !el.__homuraImportHooked) {
        el.__homuraImportHooked = true;
        el.addEventListener(
          "command",
          (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            routeImportWizardToHomura(win);
          },
          true
        );
      }
    }
  } catch {
    // Safe fallback outside full chrome container
  }
}

function initAuxiliaryChromeWindow(win) {
  if (!win || win.__homuraAuxChromeInitialized) return;
  win.__homuraAuxChromeInitialized = true;
  ensureChromeStylesheet();
  ThemeForge.applyToWindow(win);
  const href = win.document?.documentURI || win.location?.href || "";
  if (href.startsWith("chrome://browser/content/pageinfo/")) {
    initPageInfoEnhancements(win);
  }
  if (href.startsWith("chrome://browser/content/places/")) {
    hookMigrationWizardRedirects(win);
  }

  const auxObserver = {
    observe(_s, topic, data) {
      if (topic === "homura-theme-updated" || data === "homura.ui.atmosphericMenus") {
        ThemeForge.applyToWindow(win);
      }
    },
  };
  Services.prefs.addObserver("homura.ui.atmosphericMenus", auxObserver);
  Services.obs.addObserver(auxObserver, "homura-theme-updated");
  win.addEventListener(
    "unload",
    () => {
      try {
        Services.prefs.removeObserver("homura.ui.atmosphericMenus", auxObserver);
        Services.obs.removeObserver(auxObserver, "homura-theme-updated");
      } catch {
        // Ignore teardown races
      }
    },
    { once: true }
  );
}

export function registerHomuraWindowHooks() {
  if (windowHooksRegistered) return;
  windowHooksRegistered = true;
  const maybeAttachAux = (win) => {
    try {
      const href = win?.document?.documentURI || win?.location?.href || "";
      if (!AUX_CHROME_DOC_RE.test(href)) return false;
      if (win.document?.readyState === "interactive" || win.document?.readyState === "complete") {
        initAuxiliaryChromeWindow(win);
      } else {
        win.addEventListener?.("DOMContentLoaded", () => initAuxiliaryChromeWindow(win), { once: true });
      }
      return true;
    } catch {
      return false;
    }
  };
  try {
    const chromeGlobalObserver = {
      observe(subject) {
        try {
          const win =
            subject?.defaultView ||
            (typeof subject?.document !== "undefined" ? subject : null);
          if (!win) return;
          if (!maybeAttachAux(win)) {
            win.addEventListener?.("DOMContentLoaded", () => maybeAttachAux(win), { once: true });
          }
        } catch {
          // Ignore closing window
        }
      },
    };
    Services.obs.addObserver(chromeGlobalObserver, "chrome-document-global-created");
    Services.obs.addObserver(chromeGlobalObserver, "chrome-document-interactive");
    for (const win of Services.wm.getEnumerator(null)) {
      maybeAttachAux(win);
    }
  } catch {
    // Safe fallback outside full XPCOM container
  }
}

export function registerHomuraActors() {
  if (actorsRegistered) return;
  actorsRegistered = true;

  const actors = [
    [
      "AntiAIShield",
      {
        parent: { esModuleURI: "resource://homura/actors/AntiAIShieldParent.sys.mjs" },
        child: {
          esModuleURI: "resource://homura/actors/AntiAIShieldChild.sys.mjs",
          events: { DOMContentLoaded: {}, DOMWindowCreated: {} },
        },
        allFrames: false,
      },
    ],
    [
      "SiteEnhancements",
      {
        parent: { esModuleURI: "resource://homura/actors/SiteEnhancementsParent.sys.mjs" },
        child: {
          esModuleURI: "resource://homura/actors/SiteEnhancementsChild.sys.mjs",
          events: { DOMContentLoaded: {}, DOMWindowCreated: {} },
        },
        allFrames: false,
      },
    ],
    [
      "HomuraPages",
      {
        parent: { esModuleURI: "resource://homura/actors/HomuraPagesParent.sys.mjs" },
        child: {
          esModuleURI: "resource://homura/actors/HomuraPagesChild.sys.mjs",
          events: { DOMWindowCreated: {}, DOMDocElementInserted: {}, DOMContentLoaded: {} },
        },
        includeChrome: true,
        allFrames: true,
      },
    ],
    [
      "NetErrorGame",
      {
        parent: { esModuleURI: "resource://homura/actors/NetErrorGameParent.sys.mjs" },
        child: {
          esModuleURI: "resource://homura/actors/NetErrorGameChild.sys.mjs",
          events: { DOMContentLoaded: {} },
        },
        matches: ["about:neterror", "about:neterror?*"],
        allFrames: false,
      },
    ],
  ];

  for (const [name, def] of actors) {
    try {
      ChromeUtils.registerWindowActor(name, def);
    } catch {
      // Already registered in this process
    }
  }
}

function ensureChromeStylesheet() {
  if (chromeSheetLoaded) return;
  try {
    const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
    const uri = Services.io.newURI("chrome://homura/content/styles/dark-flames.css");
    if (!sss.sheetRegistered(uri, sss.USER_SHEET)) {
      sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
    }
    chromeSheetLoaded = true;
  } catch {
    // Safe fallback when outside full XPCOM container
  }
}

function makeSvgIcon(doc, paths) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  for (const d of paths) {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

function makeIconButton(doc, { id, title, paths, onClick }) {
  const btn = doc.createElementNS(HTML_NS, "button");
  btn.id = id;
  btn.type = "button";
  btn.className = "homura-icon-btn";
  btn.title = title;
  btn.setAttribute("aria-label", title);
  if (paths) btn.appendChild(makeSvgIcon(doc, paths));
  btn.addEventListener("click", onClick);
  return btn;
}

function getPrefJsonList(prefName) {
  try {
    return JSON.parse(Services.prefs.getStringPref(prefName, "[]"));
  } catch {
    return [];
  }
}

function getActiveHttpHost(win) {
  const rawSpec = win.gBrowser?.selectedBrowser?.currentURI?.spec || "";
  const parsedWb = parseWaybackUrl(rawSpec);
  const spec = parsedWb.isWayback && parsedWb.originalUrl ? parsedWb.originalUrl : rawSpec;
  if (!/^https?:/i.test(spec)) return { spec, rawSpec, host: "", wayback: parsedWb };
  try {
    return { spec, rawSpec, host: new URL(spec).hostname.toLowerCase(), wayback: parsedWb };
  } catch {
    return { spec, rawSpec, host: "", wayback: parsedWb };
  }
}

function syncBrandIdentityLabel(win) {
  const doc = win?.document;
  if (!doc) return;
  const idLabel = doc.getElementById("identity-icon-label");
  if (idLabel) {
    const val = idLabel.getAttribute("value") || idLabel.textContent || "";
    if (/\b(firefox|mozilla)\b/i.test(val)) {
      idLabel.setAttribute("value", "Homura");
      idLabel.textContent = "Homura";
    }
  }
  if (/\b(Mozilla Firefox|Firefox)\b/i.test(doc.title || "")) {
    doc.title = doc.title.replace(/Mozilla Firefox|Firefox/gi, "Homura");
  }
}

function syncAntiAiButton(win, btn) {
  if (!btn) return;
  const { host } = getActiveHttpHost(win);
  const bypassed = host ? getPrefJsonList("homura.antiAi.bypassHosts").map((h) => h.toLowerCase()).includes(host) : false;
  const enabled = Services.prefs.getBoolPref("homura.antiAi.enabled", true);
  btn.classList.toggle("is-active", enabled && !bypassed);
  btn.title = !enabled
    ? "Site Shield & Anti-AI disabled (click to manage)"
    : bypassed
      ? `Site Shield — Anti-AI paused on ${host}`
      : "Site Shield & Anti-AI active (click for controls)";
}

function syncDarkModeButton(win, btn) {
  if (!btn) return;
  const { host } = getActiveHttpHost(win);
  const mode = Services.prefs.getStringPref("homura.darkMode.mode", "smart");
  const bypassed = host ? getPrefJsonList("homura.darkMode.bypassHosts").map((h) => h.toLowerCase()).includes(host) : false;
  const active = mode !== "off" && !bypassed;
  btn.classList.toggle("is-active", active);
  btn.title =
    mode === "off"
      ? "Auto Dark Mode off (enable in Settings)"
      : bypassed
        ? `Auto Dark paused on ${host} (click to resume)`
        : "Auto Dark Mode (click to toggle for this site)";
}

function toggleDarkModeForActiveSite(win, btn) {
  const { spec, host } = getActiveHttpHost(win);
  if (!host) {
    win.openTrustedLinkIn("about:settings", "tab");
    return;
  }
  const next = toggleDarkBypassHost(getPrefJsonList("homura.darkMode.bypassHosts"), spec);
  Services.prefs.setStringPref("homura.darkMode.bypassHosts", JSON.stringify(next.bypassHosts));
  syncDarkModeButton(win, btn);
  try {
    win.gBrowser?.selectedBrowser?.browsingContext?.currentWindowGlobal
      ?.getActor("SiteEnhancements")
      ?.sendAsyncMessage("HomuraSite:RefreshDark", {});
  } catch {
    win.gBrowser.reloadTab(win.gBrowser.selectedTab);
  }
}

function toggleAntiAiForActiveSite(win, btn) {
  const { spec, host } = getActiveHttpHost(win);
  if (!host) return;
  const next = toggleBypassHost(getPrefJsonList("homura.antiAi.bypassHosts"), spec);
  Services.prefs.setStringPref("homura.antiAi.bypassHosts", JSON.stringify(next.bypassHosts));
  syncAntiAiButton(win, btn);
  win.gBrowser.reloadTab(win.gBrowser.selectedTab);
}

function closeAllPopovers(win) {
  const doc = win.document;
  for (const id of [
    "homura-bookmarks-drawer",
    "homura-site-drawer",
    "homura-workspaces-drawer",
    "homura-downloads-drawer",
    "homura-timetravel-drawer",
    "homura-profile-drawer",
    "homura-cmd-palette",
  ]) {
    const el = doc.getElementById(id);
    if (el) el.hidden = true;
  }
}

function copyCleanActiveLink(win) {
  const { spec } = getActiveHttpHost(win);
  if (!spec) return "";
  const clean = stripTrackingParams(spec);
  try {
    const clip = Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper);
    clip.copyString(clean);
  } catch {
    win.navigator?.clipboard?.writeText?.(clean).catch(() => {});
  }
  return clean;
}

function nukeSiteDataForHost(host) {
  if (!host) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      Services.clearData.deleteDataFromHost(
        host,
        true,
        Ci.nsIClearDataService.CLEAR_ALL_CACHES |
          Ci.nsIClearDataService.CLEAR_COOKIES |
          Ci.nsIClearDataService.CLEAR_DOM_STORAGES,
        () => resolve(true)
      );
    } catch {
      resolve(false);
    }
  });
}

async function fetchBookmarksSnapshot() {
  const items = [];
  const folders = [
    { guid: PlacesUtils.bookmarks.toolbarGuid, title: "Favorites" },
    { guid: PlacesUtils.bookmarks.menuGuid, title: "Bookmarks Menu" },
    { guid: PlacesUtils.bookmarks.unfiledGuid, title: "Other" },
  ];

  try {
    const tree = await PlacesUtils.promiseBookmarksTree(PlacesUtils.bookmarks.rootGuid);
    const rootBuckets = new Map([
      [PlacesUtils.bookmarks.toolbarGuid, "Favorites"],
      [PlacesUtils.bookmarks.menuGuid, "Bookmarks Menu"],
      [PlacesUtils.bookmarks.unfiledGuid, "Other"],
    ]);
    const walk = (node, folderGuid, folderTitle) => {
      for (const child of node.children || []) {
        if (child.uri) {
          items.push({
            id: child.guid,
            title: child.title || child.uri,
            url: child.uri,
            folderGuid,
            folderTitle,
          });
        } else if (Array.isArray(child.children)) {
          const isRoot = rootBuckets.has(child.guid);
          const nextTitle = isRoot ? rootBuckets.get(child.guid) : child.title || "Folder";
          if (!isRoot) {
            folders.push({ guid: child.guid, title: nextTitle });
          }
          walk(child, child.guid, nextTitle);
        }
      }
    };
    walk(tree, PlacesUtils.bookmarks.toolbarGuid, "Favorites");
    return { items, folders };
  } catch {
    for (const root of folders) {
      await PlacesUtils.bookmarks.fetch({ parentGuid: root.guid }, (bm) => {
        if (bm.url) {
          items.push({
            id: bm.guid,
            title: bm.title || bm.url.host,
            url: bm.url.href,
            folderGuid: root.guid,
            folderTitle: root.title,
          });
        }
      });
    }
    return { items, folders };
  }
}

async function saveOpenTabsToFolder(win) {
  const tabs = [...(win.gBrowser?.tabs || [])].filter((t) => {
    const s = t.linkedBrowser?.currentURI?.spec || "";
    return /^https?:/i.test(s);
  });
  if (tabs.length === 0) return 0;

  const stamp = new Date().toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const folder = await PlacesUtils.bookmarks.insert({
    type: PlacesUtils.bookmarks.TYPE_FOLDER,
    parentGuid: PlacesUtils.bookmarks.toolbarGuid,
    title: `Saved Tabs (${stamp})`,
  });
  for (const t of tabs) {
    const spec = t.linkedBrowser?.currentURI?.spec;
    await PlacesUtils.bookmarks.insert({
      parentGuid: folder.guid,
      title: t.label || spec,
      url: spec,
    });
  }
  return tabs.length;
}

function ensureBookmarksDrawer(win) {
  const doc = win.document;
  let drawer = doc.getElementById("homura-bookmarks-drawer");
  if (drawer) return drawer;

  let activeFolderGuid = "ALL";
  let showAddForm = false;

  drawer = doc.createElementNS(HTML_NS, "div");
  drawer.id = "homura-bookmarks-drawer";
  drawer.className = "homura-floating-card";
  drawer.hidden = true;
  drawer.addEventListener("click", (ev) => ev.stopPropagation());

  const head = doc.createElementNS(HTML_NS, "div");
  head.className = "homura-drawer-head";
  const bmTitleWrap = doc.createElementNS(HTML_NS, "div");
  bmTitleWrap.className = "homura-drawer-titlewrap";
  const heading = doc.createElementNS(HTML_NS, "span");
  heading.textContent = "Bookmarks";
  bmTitleWrap.append(makeSvgIcon(doc, ["M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"]), heading);

  const headActions = doc.createElementNS(HTML_NS, "div");
  headActions.className = "homura-drawer-head-actions";

  const addToggleBtn = doc.createElementNS(HTML_NS, "button");
  addToggleBtn.id = "homura-bookmarks-add-btn";
  addToggleBtn.type = "button";
  addToggleBtn.className = "homura-drawer-pill primary";
  addToggleBtn.textContent = "+ Add";
  addToggleBtn.title = "Bookmark current site or enter a URL";

  const saveTabsBtn = doc.createElementNS(HTML_NS, "button");
  saveTabsBtn.id = "homura-bookmarks-savetabs-btn";
  saveTabsBtn.type = "button";
  saveTabsBtn.className = "homura-drawer-pill";
  saveTabsBtn.textContent = "Save Tabs";
  saveTabsBtn.title = "Save open web tabs into a bookmark folder (zero history)";

  const closeBtn = makeIconButton(doc, {
    id: "homura-bookmarks-close-btn",
    title: "Close",
    paths: ["M18 6 6 18", "M6 6l12 12"],
    onClick: () => {
      drawer.hidden = true;
    },
  });
  headActions.append(addToggleBtn, saveTabsBtn, closeBtn);
  head.append(bmTitleWrap, headActions);

  // Inline "+ Add Bookmark" Form
  const addForm = doc.createElementNS(HTML_NS, "form");
  addForm.id = "homura-bookmarks-add-form";
  addForm.className = "homura-add-form";
  addForm.hidden = true;

  const titleInput = doc.createElementNS(HTML_NS, "input");
  titleInput.type = "text";
  titleInput.className = "homura-drawer-input";
  titleInput.placeholder = "Site name";
  titleInput.required = true;

  const urlInput = doc.createElementNS(HTML_NS, "input");
  urlInput.type = "url";
  urlInput.className = "homura-drawer-input";
  urlInput.placeholder = "https://example.com";
  urlInput.required = true;

  const folderSelect = doc.createElementNS(HTML_NS, "select");
  folderSelect.className = "homura-drawer-select";

  const addBtns = doc.createElementNS(HTML_NS, "div");
  addBtns.className = "homura-add-actions";
  const cancelAddBtn = doc.createElementNS(HTML_NS, "button");
  cancelAddBtn.type = "button";
  cancelAddBtn.className = "homura-drawer-pill";
  cancelAddBtn.textContent = "Cancel";
  const saveAddBtn = doc.createElementNS(HTML_NS, "button");
  saveAddBtn.type = "submit";
  saveAddBtn.className = "homura-drawer-pill primary";
  saveAddBtn.textContent = "Save Bookmark";
  addBtns.append(cancelAddBtn, saveAddBtn);
  addForm.append(titleInput, urlInput, folderSelect, addBtns);

  const search = doc.createElementNS(HTML_NS, "input");
  search.type = "text";
  search.className = "homura-drawer-search";
  search.placeholder = "Filter bookmarks…";

  const folderBar = doc.createElementNS(HTML_NS, "div");
  folderBar.className = "homura-folder-bar";

  const list = doc.createElementNS(HTML_NS, "div");
  list.className = "homura-drawer-list";

  const syncAddFormDefaults = () => {
    const tab = win.gBrowser?.selectedTab;
    const spec = tab?.linkedBrowser?.currentURI?.spec || "";
    if (/^https?:/i.test(spec)) {
      titleInput.value = tab.label || "";
      urlInput.value = spec;
    } else {
      titleInput.value = "";
      urlInput.value = "";
    }
  };

  const renderList = async () => {
    const { items, folders } = await fetchBookmarksSnapshot();

    folderSelect.replaceChildren();
    for (const f of folders) {
      const opt = doc.createElementNS(HTML_NS, "option");
      opt.value = f.guid;
      opt.textContent = f.title;
      folderSelect.appendChild(opt);
    }

    folderBar.replaceChildren();
    const chips = [{ guid: "ALL", title: "All" }, ...folders.filter((f) => items.some((b) => b.folderGuid === f.guid) || f.guid === PlacesUtils.bookmarks.toolbarGuid)];
    for (const c of chips) {
      const chip = doc.createElementNS(HTML_NS, "button");
      chip.type = "button";
      chip.className = `homura-folder-chip${activeFolderGuid === c.guid ? " active" : ""}`;
      chip.textContent = c.title;
      chip.addEventListener("click", () => {
        activeFolderGuid = c.guid;
        renderList();
      });
      folderBar.appendChild(chip);
    }

    const query = search.value.trim().toLowerCase();
    const filtered = items.filter((b) => {
      if (activeFolderGuid !== "ALL" && b.folderGuid !== activeFolderGuid) return false;
      if (!query) return true;
      return b.title.toLowerCase().includes(query) || b.url.toLowerCase().includes(query);
    });

    list.replaceChildren();
    if (filtered.length === 0) {
      const empty = doc.createElementNS(HTML_NS, "span");
      empty.className = "homura-drawer-empty";
      empty.textContent = query ? "No matching bookmarks." : "No saved bookmarks yet — click + Add to save a site.";
      list.appendChild(empty);
      return;
    }

    for (const bm of filtered) {
      const row = doc.createElementNS(HTML_NS, "div");
      row.className = "homura-drawer-row";

      const openBtn = doc.createElementNS(HTML_NS, "button");
      openBtn.type = "button";
      openBtn.className = "homura-drawer-item";

      const glyph = doc.createElementNS(HTML_NS, "span");
      glyph.className = "homura-bm-glyph";
      glyph.textContent = (bm.title || "B").slice(0, 1).toUpperCase();

      const meta = doc.createElementNS(HTML_NS, "div");
      meta.className = "homura-bm-meta";
      const label = doc.createElementNS(HTML_NS, "span");
      label.textContent = bm.title;
      const host = doc.createElementNS(HTML_NS, "small");
      try {
        host.textContent = new URL(bm.url).hostname.replace(/^www\./, "");
      } catch {
        host.textContent = bm.url;
      }
      meta.append(label, host);
      openBtn.append(glyph, meta);
      openBtn.addEventListener("click", () => {
        drawer.hidden = true;
        win.openTrustedLinkIn(bm.url, "tab");
      });

      const delBtn = doc.createElementNS(HTML_NS, "button");
      delBtn.type = "button";
      delBtn.className = "homura-bm-del";
      delBtn.textContent = "×";
      delBtn.title = "Remove bookmark";
      delBtn.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        await PlacesUtils.bookmarks.remove(bm.id);
        renderList();
      });

      row.append(openBtn, delBtn);
      list.appendChild(row);
    }
  };

  addToggleBtn.addEventListener("click", () => {
    showAddForm = !showAddForm;
    addForm.hidden = !showAddForm;
    if (showAddForm) {
      syncAddFormDefaults();
      (urlInput.value ? titleInput : urlInput).focus();
    }
  });

  cancelAddBtn.addEventListener("click", () => {
    showAddForm = false;
    addForm.hidden = true;
  });

  addForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const rawUrl = urlInput.value.trim();
    const rawTitle = titleInput.value.trim() || rawUrl;
    if (!rawUrl) return;
    const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    await PlacesUtils.bookmarks.insert({
      parentGuid: folderSelect.value || PlacesUtils.bookmarks.toolbarGuid,
      title: rawTitle,
      url: normalized,
    });
    showAddForm = false;
    addForm.hidden = true;
    addForm.reset();
    renderList();
  });

  saveTabsBtn.addEventListener("click", async () => {
    const count = await saveOpenTabsToFolder(win);
    saveTabsBtn.textContent = count > 0 ? `Saved ${count}` : "No web tabs";
    setTimeout(() => {
      saveTabsBtn.textContent = "Save Tabs";
    }, 1500);
    renderList();
  });

  search.addEventListener("input", renderList);
  drawer._refresh = () => {
    showAddForm = false;
    addForm.hidden = true;
    return renderList();
  };
  drawer.append(head, addForm, search, folderBar, list);
  doc.documentElement.appendChild(drawer);
  return drawer;
}

function ensureSiteControlsDrawer(win, thermal, antiAiBtn, darkBtn) {
  const doc = win.document;
  let drawer = doc.getElementById("homura-site-drawer");
  if (drawer) return drawer;

  drawer = doc.createElementNS(HTML_NS, "div");
  drawer.id = "homura-site-drawer";
  drawer.className = "homura-floating-card";
  drawer.hidden = true;
  drawer.addEventListener("click", (ev) => ev.stopPropagation());

  const head = doc.createElementNS(HTML_NS, "div");
  head.className = "homura-drawer-head";
  const siteTitleWrap = doc.createElementNS(HTML_NS, "div");
  siteTitleWrap.className = "homura-drawer-titlewrap";
  const hostTitle = doc.createElementNS(HTML_NS, "span");
  hostTitle.id = "homura-site-host-label";
  hostTitle.textContent = "Site Shield";
  siteTitleWrap.append(makeSvgIcon(doc, ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"]), hostTitle);
  const closeBtn = makeIconButton(doc, {
    id: "homura-site-close-btn",
    title: "Close",
    paths: ["M18 6 6 18", "M6 6l12 12"],
    onClick: () => {
      drawer.hidden = true;
    },
  });
  head.append(siteTitleWrap, closeBtn);

  const list = doc.createElementNS(HTML_NS, "div");
  list.className = "homura-site-actions";

  const statsBox = doc.createElementNS(HTML_NS, "div");
  statsBox.id = "homura-site-shield-stats";
  statsBox.className = "homura-site-shield-stats";
  const mkStat = (id, labelTxt) => {
    const cell = doc.createElementNS(HTML_NS, "div");
    cell.className = "homura-shield-stat-cell";
    const val = doc.createElementNS(HTML_NS, "strong");
    val.id = id;
    val.textContent = "0";
    const lbl = doc.createElementNS(HTML_NS, "span");
    lbl.textContent = labelTxt;
    cell.append(val, lbl);
    return { cell, val };
  };
  const aiStat = mkStat("homura-shield-stat-ai", "AI Stripped");
  const paramStat = mkStat("homura-shield-stat-params", "Trackers");
  const protoStat = mkStat("homura-shield-stat-proto", "Protection");
  protoStat.val.textContent = "HTTPS";
  statsBox.append(aiStat.cell, paramStat.cell, protoStat.cell);

  const makeRow = (id, title, onClick) => {
    const b = doc.createElementNS(HTML_NS, "button");
    b.id = id;
    b.type = "button";
    b.className = "homura-site-action";
    const lbl = doc.createElementNS(HTML_NS, "span");
    lbl.textContent = title;
    const badge = doc.createElementNS(HTML_NS, "small");
    b.append(lbl, badge);
    b.addEventListener("click", () => onClick(b, badge));
    list.appendChild(b);
    return { btn: b, badge };
  };

  const antiAiRow = makeRow("homura-site-antiai", "Anti-AI Shield on Site", () => {
    toggleAntiAiForActiveSite(win, antiAiBtn);
    refreshSiteDrawer();
  });
  const darkRow = makeRow("homura-site-dark", "Auto Dark Mode on Site", () => {
    toggleDarkModeForActiveSite(win, darkBtn);
    refreshSiteDrawer();
  });
  const awakeRow = makeRow("homura-site-awake", "Keep Tab Awake (Streaming Shield)", () => {
    if (win.gBrowser?.selectedTab) {
      thermal.toggleUserShield(win.gBrowser.selectedTab);
      refreshSiteDrawer();
    }
  });
  const cinemaRow = makeRow("homura-site-cinema", "Cinema Lights-Out Dimmer", (_b, badge) => {
    try {
      win.gBrowser?.selectedBrowser?.browsingContext?.currentWindowGlobal
        ?.getActor("SiteEnhancements")
        ?.sendAsyncMessage("HomuraSite:ToggleCinema", {});
      badge.textContent = badge.textContent === "On" ? "Off" : "On";
    } catch {
      badge.textContent = "Web only";
    }
  });
  const cleanCopyRow = makeRow("homura-site-copyclean", "Copy Clean Link (Strip Trackers)", (_b, badge) => {
    const res = copyCleanActiveLink(win);
    badge.textContent = res ? "Copied" : "N/A";
    setTimeout(() => {
      badge.textContent = "Strip utm/fbclid";
    }, 1400);
  });
  const ttBypassRow = makeRow("homura-site-ttbypass", "Time Travel for This Site", (_b, badge) => {
    const { spec, host } = getActiveHttpHost(win);
    if (!host) return;
    const res = TimeTravelEngine.toggleBypassHost(spec, win, true);
    badge.textContent = res.bypassed ? "Live Now" : "Archived";
    win.setTimeout(() => refreshSiteDrawer(), 120);
  });

  const cycleSitePerm = (permName, badge) => {
    const principal = win.gBrowser?.selectedBrowser?.contentPrincipal;
    if (!principal || principal.isNullPrincipal) {
      badge.textContent = "Web only";
      return;
    }
    const cur = Services.perms.testPermissionFromPrincipal(principal, permName);
    if (cur === Ci.nsIPermissionManager.UNKNOWN_ACTION) {
      Services.perms.addFromPrincipal(principal, permName, Ci.nsIPermissionManager.ALLOW_ACTION);
    } else if (cur === Ci.nsIPermissionManager.ALLOW_ACTION) {
      Services.perms.addFromPrincipal(principal, permName, Ci.nsIPermissionManager.DENY_ACTION);
    } else {
      Services.perms.removeFromPrincipal(principal, permName);
    }
    refreshSiteDrawer();
  };

  const micPermRow = makeRow("homura-site-mic", "Microphone Access", (_b, badge) => cycleSitePerm("microphone", badge));
  const camPermRow = makeRow("homura-site-cam", "Camera Access", (_b, badge) => cycleSitePerm("camera", badge));

  const boostLevels = [100, 150, 200, 300];
  const audioBoostRow = makeRow("homura-site-audioboost", "Tab Audio Volume Boost", (_b, badge) => {
    const cur = Number(win.gBrowser?.selectedTab?.getAttribute("homura-audio-boost") || 100);
    const idx = boostLevels.indexOf(cur);
    const next = boostLevels[(idx + 1) % boostLevels.length];
    win.gBrowser?.selectedTab?.setAttribute("homura-audio-boost", String(next));
    try {
      win.gBrowser?.selectedBrowser?.browsingContext?.currentWindowGlobal
        ?.getActor("SiteEnhancements")
        ?.sendAsyncMessage("HomuraSite:SetAudioBoost", { boostPct: next });
    } catch {
      // ignore internal pages
    }
    badge.textContent = `${next}%`;
  });

  const pageInfoRow = makeRow("homura-site-pageinfo", "Site Certificates & Media Info", () => {
    drawer.hidden = true;
    win.BrowserCommands?.pageInfo?.();
  });

  const nukeRow = makeRow("homura-site-nuke", "Clear Cookies & Data for Site", async (_b, badge) => {
    const { host } = getActiveHttpHost(win);
    if (!host) return;
    badge.textContent = "Clearing…";
    await nukeSiteDataForHost(host);
    badge.textContent = "Cleared";
    win.gBrowser.reloadTab(win.gBrowser.selectedTab);
  });
  nukeRow.btn.classList.add("danger");

  const permLabel = (permName) => {
    const principal = win.gBrowser?.selectedBrowser?.contentPrincipal;
    if (!principal || !/^https?:/i.test(win.gBrowser?.selectedBrowser?.currentURI?.spec || "")) return "N/A";
    const state = Services.perms.testPermissionFromPrincipal(principal, permName);
    if (state === Ci.nsIPermissionManager.ALLOW_ACTION) return "Allowed";
    if (state === Ci.nsIPermissionManager.DENY_ACTION) return "Blocked";
    return "Ask";
  };

  const refreshSiteDrawer = () => {
    const browser = win.gBrowser?.selectedBrowser;
    const { host, spec } = getActiveHttpHost(win);
    hostTitle.textContent = host || "Homura Page";
    const aiCount = Number(browser?.getAttribute?.("homura-ai-blocked") || 0);
    const paramCount = Number(browser?.getAttribute?.("homura-params-stripped") || 0);
    aiStat.val.textContent = String(aiCount);
    paramStat.val.textContent = String(paramCount);
    const httpsOnly = Services.prefs.getBoolPref("dom.security.https_only_mode", true);
    const tcp = Services.prefs.getIntPref("network.cookie.cookieBehavior", 5) === 5;
    protoStat.val.textContent = !host
      ? "Local"
      : `${/^https:/i.test(spec || "") ? "HTTPS" : httpsOnly ? "HTTP*" : "HTTP"}${tcp ? " · dFPI" : ""}`;
    pageInfoRow.badge.textContent = host ? "Inspect" : "Page Info";
    pageInfoRow.badge.dataset.tone = "muted";
    const aiBypassed = host ? getPrefJsonList("homura.antiAi.bypassHosts").map((h) => h.toLowerCase()).includes(host) : false;
    const dmBypassed = host ? getPrefJsonList("homura.darkMode.bypassHosts").map((h) => h.toLowerCase()).includes(host) : false;
    const dmMode = Services.prefs.getStringPref("homura.darkMode.mode", "smart");
    const shielded = Boolean(win.gBrowser?.selectedTab?.hasAttribute("homura-shielded"));
    const ttState = TimeTravelEngine.getState();
    const ttBypassed = host ? ttState.bypassHosts.includes(normalizeHostToken(host)) : false;
    const curBoost = Number(win.gBrowser?.selectedTab?.getAttribute("homura-audio-boost") || 100);

    antiAiRow.badge.textContent = !host ? "N/A" : aiBypassed ? "Paused" : "Active";
    antiAiRow.badge.dataset.tone = !host ? "muted" : aiBypassed ? "muted" : "accent";
    darkRow.badge.textContent = !host ? "N/A" : dmMode === "off" ? "Off" : dmBypassed ? "Paused" : "Active";
    darkRow.badge.dataset.tone = !host || dmMode === "off" || dmBypassed ? "muted" : "accent";
    awakeRow.badge.textContent = shielded ? "Locked On" : "Auto";
    awakeRow.badge.dataset.tone = shielded ? "accent" : "muted";
    cinemaRow.badge.textContent = cinemaRow.badge.textContent === "On" ? "On" : "Toggle";
    cinemaRow.badge.dataset.tone = cinemaRow.badge.textContent === "On" ? "accent" : "muted";
    cleanCopyRow.badge.textContent = "Strip Trackers";
    cleanCopyRow.badge.dataset.tone = "muted";
    ttBypassRow.btn.hidden = !ttState.enabled || !host;
    ttBypassRow.badge.textContent = ttBypassed ? "Live Now" : ttState.targetLabel;
    ttBypassRow.badge.dataset.tone = ttBypassed ? "warn" : "accent";
    micPermRow.badge.textContent = permLabel("microphone");
    micPermRow.badge.dataset.tone = micPermRow.badge.textContent === "Allowed" ? "ok" : micPermRow.badge.textContent === "Blocked" ? "danger" : "muted";
    camPermRow.badge.textContent = permLabel("camera");
    camPermRow.badge.dataset.tone = camPermRow.badge.textContent === "Allowed" ? "ok" : camPermRow.badge.textContent === "Blocked" ? "danger" : "muted";
    audioBoostRow.badge.textContent = `${curBoost}%`;
    audioBoostRow.badge.dataset.tone = curBoost > 100 ? "accent" : "muted";
    nukeRow.badge.textContent = host ? "Nuke Host" : "N/A";
    nukeRow.badge.dataset.tone = "danger";
  };

  drawer._refresh = refreshSiteDrawer;
  drawer.append(head, statsBox, list);
  doc.documentElement.appendChild(drawer);
  return drawer;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function ensureTimeTravelDrawer(win) {
  const doc = win.document;
  let drawer = doc.getElementById("homura-timetravel-drawer");
  if (drawer) return drawer;

  drawer = doc.createElementNS(HTML_NS, "div");
  drawer.id = "homura-timetravel-drawer";
  drawer.className = "homura-floating-card";
  drawer.hidden = true;
  drawer.addEventListener("click", (ev) => ev.stopPropagation());

  const head = doc.createElementNS(HTML_NS, "div");
  head.className = "homura-drawer-head";

  const titleWrap = doc.createElementNS(HTML_NS, "div");
  titleWrap.className = "homura-tt-pop-title";
  const titleTxt = doc.createElementNS(HTML_NS, "span");
  titleTxt.textContent = "Time Travel";
  const statusPill = doc.createElementNS(HTML_NS, "span");
  statusPill.id = "homura-tt-status-sub";
  statusPill.className = "homura-tt-status-pill";
  statusPill.textContent = "Off";
  titleWrap.append(
    makeSvgIcon(doc, ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5", "M12 7v5l3 2"]),
    titleTxt,
    statusPill
  );

  const headActions = doc.createElementNS(HTML_NS, "div");
  headActions.className = "homura-drawer-head-actions";

  const toggleBtn = doc.createElementNS(HTML_NS, "button");
  toggleBtn.id = "homura-tt-enable-btn";
  toggleBtn.type = "button";
  toggleBtn.className = "homura-mini-switch";
  toggleBtn.setAttribute("role", "switch");
  toggleBtn.setAttribute("aria-checked", "false");
  toggleBtn.title = "Enable or disable Time Travel (Wayback Archive)";

  const closeBtn = makeIconButton(doc, {
    id: "homura-tt-close-btn",
    title: "Close",
    paths: ["M18 6 6 18", "M6 6l12 12"],
    onClick: () => {
      drawer.hidden = true;
    },
  });
  headActions.append(toggleBtn, closeBtn);
  head.append(titleWrap, headActions);

  // Segmented Date & Time card (no clunky number spinners)
  const dtGrid = doc.createElementNS(HTML_NS, "div");
  dtGrid.className = "homura-tt-dt-grid";

  const dateGroup = doc.createElementNS(HTML_NS, "div");
  dateGroup.className = "homura-tt-dt-card";
  const dateLbl = doc.createElementNS(HTML_NS, "div");
  dateLbl.className = "homura-tt-dt-label";
  dateLbl.textContent = "Archive Date";
  const dateFields = doc.createElementNS(HTML_NS, "div");
  dateFields.className = "homura-tt-segments";

  const moSelect = doc.createElementNS(HTML_NS, "select");
  moSelect.id = "homura-tt-month";
  moSelect.className = "homura-tt-seg-select";
  moSelect.setAttribute("aria-label", "Month");
  MONTHS_SHORT.forEach((lbl, idx) => {
    const opt = doc.createElementNS(HTML_NS, "option");
    opt.value = String(idx + 1);
    opt.textContent = lbl;
    moSelect.appendChild(opt);
  });

  const dyInp = doc.createElementNS(HTML_NS, "input");
  dyInp.id = "homura-tt-day";
  dyInp.className = "homura-tt-seg-num w-2";
  dyInp.type = "number";
  dyInp.min = "1";
  dyInp.max = "31";
  dyInp.setAttribute("aria-label", "Day");

  const yrInp = doc.createElementNS(HTML_NS, "input");
  yrInp.id = "homura-tt-year";
  yrInp.className = "homura-tt-seg-num w-4";
  yrInp.type = "number";
  yrInp.min = "1996";
  yrInp.max = "2026";
  yrInp.setAttribute("aria-label", "Year");

  const commaSep = doc.createElementNS(HTML_NS, "span");
  commaSep.className = "homura-tt-seg-sep";
  commaSep.textContent = "/";

  dateFields.append(moSelect, dyInp, commaSep, yrInp);
  dateGroup.append(dateLbl, dateFields);

  const timeGroup = doc.createElementNS(HTML_NS, "div");
  timeGroup.className = "homura-tt-dt-card";
  const timeLbl = doc.createElementNS(HTML_NS, "div");
  timeLbl.className = "homura-tt-dt-label";
  timeLbl.textContent = "Time (24h)";
  const timeFields = doc.createElementNS(HTML_NS, "div");
  timeFields.className = "homura-tt-segments";

  const hrInp = doc.createElementNS(HTML_NS, "input");
  hrInp.id = "homura-tt-hour";
  hrInp.className = "homura-tt-seg-num w-2";
  hrInp.type = "number";
  hrInp.min = "0";
  hrInp.max = "23";
  hrInp.setAttribute("aria-label", "Hour");

  const colonSep = doc.createElementNS(HTML_NS, "span");
  colonSep.className = "homura-tt-seg-sep";
  colonSep.textContent = ":";

  const mnInp = doc.createElementNS(HTML_NS, "input");
  mnInp.id = "homura-tt-min";
  mnInp.className = "homura-tt-seg-num w-2";
  mnInp.type = "number";
  mnInp.min = "0";
  mnInp.max = "59";
  mnInp.setAttribute("aria-label", "Minute");

  timeFields.append(hrInp, colonSep, mnInp);
  timeGroup.append(timeLbl, timeFields);
  dtGrid.append(dateGroup, timeGroup);

  // Era preset strip
  const eraRow = doc.createElementNS(HTML_NS, "div");
  eraRow.className = "homura-tt-eras";
  for (const preset of ERA_PRESETS) {
    const chip = doc.createElementNS(HTML_NS, "button");
    chip.type = "button";
    chip.className = "homura-tt-era-btn";
    chip.dataset.eraDate = preset.date;
    chip.textContent = preset.label;
    chip.addEventListener("click", () => {
      TimeTravelEngine.setDateTime(preset.date, preset.time, TimeTravelEngine.getState().enabled ? win : null);
      refreshDrawer();
      win.gURLBar?.setURI?.();
      syncTimeTravelBadge(win);
    });
    eraRow.appendChild(chip);
  }

  // Clean toggle rows matching Site Shield popover style
  const switchesWrap = doc.createElementNS(HTML_NS, "div");
  switchesWrap.className = "homura-tt-switches";

  const mkToggleRow = (id, titleText, subText, prefKey) => {
    const btn = doc.createElementNS(HTML_NS, "button");
    btn.id = id;
    btn.type = "button";
    btn.className = "homura-tt-switch-row";

    const txt = doc.createElementNS(HTML_NS, "div");
    txt.className = "homura-tt-switch-txt";
    const strong = doc.createElementNS(HTML_NS, "strong");
    strong.textContent = titleText;
    const small = doc.createElementNS(HTML_NS, "small");
    small.textContent = subText;
    txt.append(strong, small);

    const pill = doc.createElementNS(HTML_NS, "span");
    pill.className = "homura-mini-switch";
    pill.setAttribute("aria-hidden", "true");

    btn.append(txt, pill);
    btn.addEventListener("click", () => {
      const next = !TimeTravelEngine.getState()[prefKey];
      TimeTravelEngine.setBooleanPref(prefKey, next);
      refreshDrawer();
      win.gURLBar?.setURI?.();
      syncTimeTravelBadge(win);
    });
    switchesWrap.appendChild(btn);
    return { btn, pill };
  };

  const maskRow = mkToggleRow("homura-tt-opt-mask", "Hide Archive URL in Top Bar", "Show clean website address", "hideArchiveUrl");
  const bannerRow = mkToggleRow("homura-tt-opt-banner", "Hide Wayback Banner", "Strip archive bar inside pages", "stripBanner");
  const searchRow = mkToggleRow("homura-tt-opt-search", "Keep Searches Live", "Google & Startpage stay in present", "bypassSearches");

  // Footer CTA buttons
  const actionsRow = doc.createElementNS(HTML_NS, "div");
  actionsRow.className = "homura-tt-actions";
  const jumpBtn = doc.createElementNS(HTML_NS, "button");
  jumpBtn.id = "homura-tt-apply-btn";
  jumpBtn.type = "button";
  jumpBtn.className = "homura-tt-action primary";
  jumpBtn.textContent = "Enable & Travel";

  const bypassBtn = doc.createElementNS(HTML_NS, "button");
  bypassBtn.id = "homura-tt-bypass-btn";
  bypassBtn.type = "button";
  bypassBtn.className = "homura-tt-action";
  bypassBtn.textContent = "View Live Site";
  actionsRow.append(jumpBtn, bypassBtn);

  const readInputsToDateTime = () => {
    const y = String(Math.max(1996, Math.min(2026, Number(yrInp.value) || 2012))).padStart(4, "0");
    const m = String(Math.max(1, Math.min(12, Number(moSelect.value) || 6))).padStart(2, "0");
    const d = String(Math.max(1, Math.min(31, Number(dyInp.value) || 15))).padStart(2, "0");
    const h = String(Math.max(0, Math.min(23, Number(hrInp.value) || 0))).padStart(2, "0");
    const min = String(Math.max(0, Math.min(59, Number(mnInp.value) || 0))).padStart(2, "0");
    return {
      date: normalizeDateStr(`${y}-${m}-${d}`),
      time: normalizeTimeStr(`${h}:${min}`),
    };
  };

  let applyTimer = null;
  for (const field of [yrInp, moSelect, dyInp, hrInp, mnInp]) {
    field.addEventListener("change", () => {
      if (applyTimer) win.clearTimeout(applyTimer);
      applyTimer = win.setTimeout(() => {
        const { date, time } = readInputsToDateTime();
        TimeTravelEngine.setDateTime(date, time, null);
        refreshDrawer();
        win.gURLBar?.setURI?.();
        syncTimeTravelBadge(win);
      }, 150);
    });
  }

  toggleBtn.addEventListener("click", () => {
    const cur = TimeTravelEngine.getState();
    if (!cur.enabled) {
      const { date, time } = readInputsToDateTime();
      TimeTravelEngine.setDateTime(date, time, null);
    }
    TimeTravelEngine.setEnabled(!cur.enabled, win);
    refreshDrawer();
    win.gURLBar?.setURI?.();
    syncTimeTravelBadge(win);
  });

  jumpBtn.addEventListener("click", () => {
    const { date, time } = readInputsToDateTime();
    Services.prefs.setBoolPref("homura.timeTravel.enabled", true);
    TimeTravelEngine.setDateTime(date, time, win);
    refreshDrawer();
    win.gURLBar?.setURI?.();
    syncTimeTravelBadge(win);
    drawer.hidden = true;
  });

  bypassBtn.addEventListener("click", () => {
    const { spec, host } = getActiveHttpHost(win);
    if (!host) return;
    TimeTravelEngine.toggleBypassHost(spec, win, true);
    refreshDrawer();
    win.gURLBar?.setURI?.();
    syncTimeTravelBadge(win);
    drawer.hidden = true;
  });

  const refreshDrawer = () => {
    const st = TimeTravelEngine.getState();
    const [y, m, d] = st.targetDate.split("-").map(Number);
    const [hh, mm] = st.targetTime.split(":").map(Number);
    yrInp.value = String(y);
    moSelect.value = String(m || 6);
    dyInp.value = String(d);
    hrInp.value = String(hh).padStart(2, "0");
    mnInp.value = String(mm).padStart(2, "0");

    toggleBtn.classList.toggle("is-on", st.enabled);
    toggleBtn.setAttribute("aria-checked", String(Boolean(st.enabled)));
    statusPill.classList.toggle("is-active", st.enabled);

    const { host, wayback } = getActiveHttpHost(win);
    const bypassed = host ? st.bypassHosts.includes(normalizeHostToken(host)) : false;

    if (wayback?.isWayback) {
      statusPill.textContent = `Capture · ${wayback.snapshotLabel || st.targetLabel}`;
    } else if (st.enabled) {
      statusPill.textContent = `Active · ${MONTHS_SHORT[(m || 1) - 1]} ${d}, ${y}`;
    } else {
      statusPill.textContent = `Standby · ${MONTHS_SHORT[(m || 1) - 1]} ${y}`;
    }

    for (const chip of eraRow.querySelectorAll(".homura-tt-era-btn")) {
      chip.classList.toggle("active", chip.dataset.eraDate === st.targetDate);
    }

    maskRow.pill.classList.toggle("is-on", st.hideArchiveUrl);
    maskRow.btn.setAttribute("aria-pressed", String(Boolean(st.hideArchiveUrl)));
    bannerRow.pill.classList.toggle("is-on", st.stripBanner);
    bannerRow.btn.setAttribute("aria-pressed", String(Boolean(st.stripBanner)));
    searchRow.pill.classList.toggle("is-on", st.bypassSearches);
    searchRow.btn.setAttribute("aria-pressed", String(Boolean(st.bypassSearches)));

    jumpBtn.textContent = st.enabled ? "Load Selected Date" : "Enable & Travel";
    bypassBtn.hidden = !host || !st.enabled;
    bypassBtn.textContent = bypassed ? `Resume Archive (${host})` : `View Live (${host})`;
  };

  drawer._refresh = refreshDrawer;
  drawer.append(head, dtGrid, eraRow, switchesWrap, actionsRow);
  doc.documentElement.appendChild(drawer);
  return drawer;
}

function ensureCommandPalette(win, thermal, antiAiBtn, darkBtn) {
  const doc = win.document;
  let modal = doc.getElementById("homura-cmd-palette");
  if (modal) return modal;

  modal = doc.createElementNS(HTML_NS, "div");
  modal.id = "homura-cmd-palette";
  modal.hidden = true;
  modal.addEventListener("click", (ev) => {
    if (ev.target === modal) modal.hidden = true;
  });

  const panel = doc.createElementNS(HTML_NS, "div");
  panel.className = "homura-cmd-sheet";
  panel.addEventListener("click", (ev) => ev.stopPropagation());

  const input = doc.createElementNS(HTML_NS, "input");
  input.type = "text";
  input.className = "homura-cmd-input";
  input.placeholder = "Switch tabs, open bookmark, or run command… (Esc to close)";

  const results = doc.createElementNS(HTML_NS, "div");
  results.className = "homura-cmd-list";

  let entries = [];
  let selectedIdx = 0;

  const buildCommands = async () => {
    const { items } = await fetchBookmarksSnapshot();
    const list = [];
    for (const tab of win.gBrowser?.tabs || []) {
      const ram = tab.querySelector(".homura-tab-ram-text")?.textContent || tab.querySelector(".homura-tab-ram-badge")?.textContent || "0M";
      list.push({
        kind: `Tab · ${ram}`,
        title: tab.label || tab.linkedBrowser?.currentURI?.spec || "Tab",
        sub: tab.linkedBrowser?.currentURI?.spec || "",
        run: () => {
          win.gBrowser.selectedTab = tab;
        },
      });
    }
    list.push(
      { kind: "Action", title: "Extinguish Idle Tabs (Free RAM)", sub: "Sleep inactive tabs now", run: () => thermal.extinguishMemory() },
      { kind: "Action", title: "Toggle Vertical Tabs Sidebar (Alt+V)", sub: "Switch between top tabs and compact left sidebar", run: () => toggleVerticalTabs(win) },
      { kind: "Action", title: "Split View Side-by-Side (Ctrl+Alt+S)", sub: "Compare two tabs in one window", run: () => toggleSplitView(win) },
      { kind: "Action", title: "Toggle Distraction-Free Reader (Ctrl+Alt+R)", sub: "Strip sidebars and scripts cleanly", run: () => toggleReaderMode(win) },
      { kind: "Action", title: "Capture Page Screenshot PNG (Ctrl+Shift+S)", sub: "Save to Downloads & copy to clipboard", run: () => capturePageScreenshot(win) },
      { kind: "Action", title: "Reopen Closed Tab in Memory (Ctrl+Shift+T)", sub: "RAM-only undo without saving disk history", run: () => reopenClosedTabFromMemory(win, thermal) },
      { kind: "Action", title: "Open Time Travel Popdown", sub: "Configure Wayback Web Archive date, era & URL masking", run: () => { const d = ensureTimeTravelDrawer(win); closeAllPopovers(win); d._refresh?.(); d.hidden = false; } },
      { kind: "Action", title: "Toggle Time Travel Mode", sub: "Enable or disable Wayback Web Archive routing", run: () => TimeTravelEngine.setEnabled(!TimeTravelEngine.getState().enabled, win) },
      { kind: "Action", title: "Switch Workspace", sub: "Open sleep-backed Workspaces & move tabs", run: () => { const d = ensureWorkspacesDrawer(win, thermal); closeAllPopovers(win); d._refresh?.(); d.hidden = false; } },
      { kind: "Action", title: "Open Downloads Drawer", sub: "Inspect active & recent downloads", run: () => { const d = ensureDownloadsDrawer(win); closeAllPopovers(win); d._refresh?.(); d.hidden = false; } },
      { kind: "Action", title: "New Burner Tab", sub: "Isolated session cleared on close", run: () => BurnerTabs.openBurnerTab(win, "about:newtab") },
      { kind: "Action", title: "New Scorch Window", sub: "Open isolated private Scorch Mode window (Ctrl+Shift+P)", run: () => win.OpenBrowserWindow?.({ private: true }) },
      { kind: "Action", title: "Toggle Auto Dark Mode on Current Site", sub: "Pause or resume Obsidian Web", run: () => toggleDarkModeForActiveSite(win, darkBtn) },
      { kind: "Action", title: "Toggle Anti-AI Shield on Current Site", sub: "Pause or resume Gemini/AI blocking", run: () => toggleAntiAiForActiveSite(win, antiAiBtn) },
      { kind: "Action", title: "Mute / Unmute Active Tab", sub: "Silence or restore audio from the current tab immediately", run: () => win.gBrowser?.selectedTab?.toggleMuteAudio?.() },
      { kind: "Action", title: "Copy Clean Link", sub: "Copy current URL with tracking params stripped", run: () => copyCleanActiveLink(win) },
      { kind: "Action", title: "Save Open Tabs as Bookmark Folder", sub: "Snapshot open pages without history", run: () => saveOpenTabsToFolder(win) },
      { kind: "Page", title: "Saved Passwords Vault", sub: "about:logins", run: () => win.openTrustedLinkIn("about:logins", "tab") },
      { kind: "Page", title: "Theme Forge", sub: "about:addons (Theme Forge slot)", run: () => win.openTrustedLinkIn("about:addons#themeforge", "tab") },
      { kind: "Page", title: "Homura Settings & Internals", sub: "about:settings", run: () => win.openTrustedLinkIn("about:settings", "tab") },
      { kind: "Page", title: "Privacy Policy, Terms & Licenses", sub: "about:legal", run: () => win.openTrustedLinkIn("about:legal", "tab") }
    );
    for (const bm of items.slice(0, 40)) {
      list.push({ kind: "Bookmark", title: bm.title, sub: bm.url, run: () => win.openTrustedLinkIn(bm.url, "tab") });
    }
    for (const grp of ENGINE_INTERNALS_GROUPS) {
      for (const route of grp.items) {
        list.push({ kind: "Internal", title: `${route.title} (${route.url})`, sub: route.desc, run: () => win.openTrustedLinkIn(route.url, "tab") });
      }
    }
    return list;
  };

  const renderResults = () => {
    const q = input.value.trim().toLowerCase();
    const matched = entries.filter((e) => !q || e.title.toLowerCase().includes(q) || e.sub.toLowerCase().includes(q) || e.kind.toLowerCase().includes(q)).slice(0, 14);
    selectedIdx = Math.min(selectedIdx, Math.max(0, matched.length - 1));
    results.replaceChildren();
    matched.forEach((entry, i) => {
      const btn = doc.createElementNS(HTML_NS, "button");
      btn.type = "button";
      btn.className = `homura-cmd-item${i === selectedIdx ? " selected" : ""}`;
      const main = doc.createElementNS(HTML_NS, "div");
      const t = doc.createElementNS(HTML_NS, "strong");
      t.textContent = entry.title;
      const s = doc.createElementNS(HTML_NS, "small");
      s.textContent = entry.sub;
      main.append(t, s);
      const tag = doc.createElementNS(HTML_NS, "span");
      tag.className = "homura-cmd-tag";
      tag.textContent = entry.kind;
      btn.append(main, tag);
      btn.addEventListener("click", () => {
        modal.hidden = true;
        entry.run();
      });
      results.appendChild(btn);
    });
    modal._matched = matched;
  };

  input.addEventListener("input", () => {
    selectedIdx = 0;
    renderResults();
  });
  input.addEventListener("keydown", (ev) => {
    const matched = modal._matched || [];
    if (ev.key === "Escape") {
      modal.hidden = true;
    } else if (ev.key === "ArrowDown") {
      ev.preventDefault();
      if (matched.length > 0) selectedIdx = (selectedIdx + 1) % matched.length;
      renderResults();
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      if (matched.length > 0) selectedIdx = (selectedIdx - 1 + matched.length) % matched.length;
      renderResults();
    } else if (ev.key === "Enter" && matched[selectedIdx]) {
      ev.preventDefault();
      modal.hidden = true;
      matched[selectedIdx].run();
    }
  });

  modal._open = async () => {
    input.value = "";
    selectedIdx = 0;
    entries = await buildCommands();
    renderResults();
    modal.hidden = false;
    input.focus();
  };

  panel.append(input, results);
  modal.appendChild(panel);
  doc.documentElement.appendChild(modal);
  return modal;
}

function mountToolbarControls(win, thermal) {
  const doc = win.document;
  if (doc.getElementById("homura-controls-item")) return;

  const navTarget = doc.getElementById("nav-bar-customization-target") || doc.getElementById("nav-bar");
  if (!navTarget) return;

  const item = doc.createXULElement("toolbaritem");
  item.id = "homura-controls-item";
  item.setAttribute("removable", "false");
  item.setAttribute("overflows", "false");

  const pill = doc.createElementNS(HTML_NS, "div");
  pill.id = "homura-total-ram-pill";

  const ramChip = makeIconButton(doc, {
    id: "homura-ram-chip",
    title: "Total Browser RAM — click to free idle tab memory",
    paths: ["M12 14l4-4", "M12 14h.01", "M3.34 19a10 10 0 1 1 17.32 0"],
    onClick: () => thermal.extinguishMemory(),
  });
  ramChip.setAttribute("data-heat", "cool");
  const ramHeatDot = doc.createElementNS(HTML_NS, "span");
  ramHeatDot.id = "homura-ram-heat-dot";
  ramHeatDot.setAttribute("aria-hidden", "true");
  const ramVal = doc.createElementNS(HTML_NS, "span");
  ramVal.id = "homura-total-ram-value";
  ramVal.className = "homura-sr-only";
  ramVal.textContent = "—";
  ramChip.append(ramHeatDot, ramVal);

  const bookmarksBtn = makeIconButton(doc, {
    id: "homura-bookmarks-btn",
    title: "Bookmarks (+ Add & Folders)",
    paths: ["M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"],
    onClick: (ev) => {
      ev.stopPropagation();
      const drawer = ensureBookmarksDrawer(win);
      const willOpen = drawer.hidden;
      closeAllPopovers(win);
      if (willOpen) {
        drawer.hidden = false;
        drawer._refresh?.();
        drawer.querySelector(".homura-drawer-search")?.focus();
      }
    },
  });

  const darkBtn = makeIconButton(doc, {
    id: "homura-darkmode-btn",
    title: "Auto Dark Mode (Obsidian Web)",
    paths: ["M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"],
    onClick: () => toggleDarkModeForActiveSite(win, darkBtn),
  });

  const antiAiBtn = makeIconButton(doc, {
    id: "homura-anti-ai-btn",
    title: "Site Shield & Privacy Controls",
    paths: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"],
    onClick: (ev) => {
      ev.stopPropagation();
      const drawer = ensureSiteControlsDrawer(win, thermal, antiAiBtn, darkBtn);
      const willOpen = drawer.hidden;
      closeAllPopovers(win);
      if (willOpen) {
        drawer._refresh?.();
        drawer.hidden = false;
      }
    },
  });

  const timeTravelBtn = makeIconButton(doc, {
    id: "homura-timetravel-btn",
    title: "Time Travel (Wayback Archive)",
    paths: ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5", "M12 7v5l3 2"],
    onClick: (ev) => {
      ev.stopPropagation();
      const drawer = ensureTimeTravelDrawer(win);
      const willOpen = drawer.hidden;
      closeAllPopovers(win);
      if (willOpen) {
        drawer._refresh?.();
        drawer.hidden = false;
      }
    },
  });
  const ttBtnDot = doc.createElementNS(HTML_NS, "span");
  ttBtnDot.id = "homura-timetravel-btn-dot";
  ttBtnDot.setAttribute("aria-hidden", "true");
  timeTravelBtn.appendChild(ttBtnDot);

  const burnerBtn = makeIconButton(doc, {
    id: "homura-burner-btn",
    title: "New Burner Tab (isolates & clears on close)",
    paths: ["M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"],
    onClick: () => BurnerTabs.openBurnerTab(win, "about:newtab"),
  });

  const forgeBtn = makeIconButton(doc, {
    id: "homura-themeforge-btn",
    title: "Theme Forge",
    paths: ["M12 2a10 10 0 1 0 0 20c1.4 0 2.5-1.1 2.5-2.5 0-.6-.2-1.2-.6-1.6-.4-.4-.6-1-.6-1.6 0-1.4 1.1-2.5 2.5-2.5H18a4 4 0 0 0 4-4c0-5-4.5-7.8-10-7.8z"],
    onClick: () => win.openTrustedLinkIn("about:addons#themeforge", "tab"),
  });

  const settingsBtn = makeIconButton(doc, {
    id: "homura-settings-btn",
    title: "Homura Settings & Internals",
    paths: [
      "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
      "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.78 1.04 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
    ],
    onClick: () => win.openTrustedLinkIn("about:settings", "tab"),
  });

  const wsBtn = makeIconButton(doc, {
    id: "homura-workspace-btn",
    title: "Workspaces: General (Inactive workspaces sleep at 0 MB)",
    paths: ["M12 2L2 7l10 5 10-5-10-5z", "M2 17l10 5 10-5", "M2 12l10 5 10-5"],
    onClick: (ev) => {
      ev.stopPropagation();
      const drawer = ensureWorkspacesDrawer(win, thermal);
      const willOpen = drawer.hidden;
      closeAllPopovers(win);
      if (willOpen) {
        drawer._refresh?.();
        drawer.hidden = false;
      }
    },
  });
  const wsDot = doc.createElementNS(HTML_NS, "span");
  wsDot.id = "homura-workspace-btn-dot";
  wsDot.setAttribute("aria-hidden", "true");
  wsBtn.appendChild(wsDot);

  const readerBtn = makeIconButton(doc, {
    id: "homura-reader-btn",
    title: "Reader Mode (Ctrl+Alt+R — low-RAM clean article view)",
    paths: ["M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z", "M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"],
    onClick: () => toggleReaderMode(win),
  });

  const splitBtn = makeIconButton(doc, {
    id: "homura-split-btn",
    title: "Side-by-Side Split Tabs (Ctrl+Alt+S)",
    paths: ["M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", "M12 3v18"],
    onClick: () => toggleSplitView(win),
  });

  const shotBtn = makeIconButton(doc, {
    id: "homura-screenshot-btn",
    title: "Capture Screenshot PNG (Ctrl+Shift+S — saves to Downloads)",
    paths: ["M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z", "M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"],
    onClick: () => capturePageScreenshot(win),
  });

  const downloadsBtn = makeIconButton(doc, {
    id: "homura-downloads-btn",
    title: "Downloads",
    paths: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "M7 10l5 5 5-5", "M12 15V3"],
    onClick: (ev) => {
      ev.stopPropagation();
      const drawer = ensureDownloadsDrawer(win);
      const willOpen = drawer.hidden;
      closeAllPopovers(win);
      if (willOpen) {
        drawer._refresh?.();
        drawer.hidden = false;
      }
    },
  });

  pill.append(
    wsBtn,
    ramChip,
    bookmarksBtn,
    downloadsBtn,
    antiAiBtn,
    timeTravelBtn,
    darkBtn,
    burnerBtn,
    splitBtn,
    readerBtn,
    shotBtn,
    forgeBtn,
    settingsBtn
  );
  item.appendChild(pill);
  navTarget.appendChild(item);

  // Clean right-click menu on any Homura toolbar icon to hide/customize pins
  const tbMenu = doc.createXULElement("menupopup");
  tbMenu.id = "homura-toolbar-ctx";
  let ctxButtonDef = null;
  const hideItem = doc.createXULElement("menuitem");
  hideItem.id = "homura-tb-ctx-hide";
  hideItem.addEventListener("command", () => {
    if (!ctxButtonDef) return;
    const next = toggleToolbarButtonPin(
      Services.prefs.getStringPref("homura.ui.toolbarButtons", DEFAULT_PINNED_TOOLBAR_BUTTONS.join(",")),
      ctxButtonDef.id,
      false
    );
    Services.prefs.setStringPref("homura.ui.toolbarButtons", next.join(","));
  });
  const customItem = doc.createXULElement("menuitem");
  customItem.setAttribute("label", "Customize Toolbar Buttons…");
  customItem.addEventListener("command", () => win.openTrustedLinkIn("about:settings#appearance", "tab"));
  const resetItem = doc.createXULElement("menuitem");
  resetItem.setAttribute("label", "Reset Toolbar Defaults (6 Icons)");
  resetItem.addEventListener("command", () => {
    Services.prefs.setStringPref("homura.ui.toolbarButtons", DEFAULT_PINNED_TOOLBAR_BUTTONS.join(","));
  });
  tbMenu.append(hideItem, doc.createXULElement("menuseparator"), customItem, resetItem);
  (doc.getElementById("mainPopupSet") || doc.documentElement).appendChild(tbMenu);

  pill.addEventListener("contextmenu", (ev) => {
    const btn = ev.target?.closest?.("button");
    const def = TOOLBAR_BUTTON_DEFS.find((d) => d.domId === btn?.id);
    if (!def) return;
    ev.preventDefault();
    ev.stopPropagation();
    ctxButtonDef = def;
    hideItem.setAttribute("label", `Remove "${def.label}" from Toolbar (Use ☰ Menu)`);
    tbMenu.openPopupAtScreen(ev.screenX, ev.screenY, true);
  });

  syncToolbarButtonVisibility(win);

  doc.addEventListener("click", () => closeAllPopovers(win));
  win.addEventListener("keydown", (ev) => {
    const key = ev.key.toLowerCase();
    if (ev.key === "Escape") {
      closeAllPopovers(win);
    } else if ((ev.ctrlKey || ev.metaKey) && key === "k" && !ev.altKey) {
      ev.preventDefault();
      const cmd = ensureCommandPalette(win, thermal, antiAiBtn, darkBtn);
      closeAllPopovers(win);
      cmd._open();
    } else if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && key === "p") {
      ev.preventDefault();
      const cmd = ensureCommandPalette(win, thermal, antiAiBtn, darkBtn);
      closeAllPopovers(win);
      cmd._open();
    } else if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && key === "t" && !ev.altKey) {
      if (reopenClosedTabFromMemory(win, thermal)) {
        ev.preventDefault();
      }
    } else if ((ev.ctrlKey || ev.metaKey) && ev.altKey && key === "r") {
      ev.preventDefault();
      toggleReaderMode(win);
    } else if ((ev.ctrlKey || ev.metaKey) && ev.altKey && key === "s") {
      ev.preventDefault();
      toggleSplitView(win);
    } else if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && key === "s" && !ev.altKey) {
      ev.preventDefault();
      capturePageScreenshot(win);
    } else if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && key === "v") {
      ev.preventDefault();
      toggleVerticalTabs(win);
    }
  });

  const syncActiveTab = () => {
    syncAntiAiButton(win, antiAiBtn);
    syncDarkModeButton(win, darkBtn);
    syncBrandIdentityLabel(win);
    syncTimeTravelBadge(win);
  };
  win.gBrowser?.tabContainer?.addEventListener("TabSelect", syncActiveTab);
  win.gBrowser?.addTabsProgressListener?.({
    onLocationChange(browser) {
      if (browser === win.gBrowser?.selectedBrowser) {
        syncActiveTab();
      }
    },
  });

  installTimeTravelUrlMasking(win);
  mountUnifiedHamburgerMenu(win, thermal, antiAiBtn, darkBtn);

  const idLabel = doc.getElementById("identity-icon-label");
  if (idLabel && typeof win.MutationObserver === "function") {
    const idObs = new win.MutationObserver(() => syncBrandIdentityLabel(win));
    idObs.observe(idLabel, { attributes: true, childList: true, characterData: true, subtree: true });
  }
  syncActiveTab();
}

function syncTimeTravelBadge(win) {
  const doc = win?.document;
  if (!doc) return;

  const state = TimeTravelEngine.getState();
  const rawSpec = win.gBrowser?.selectedBrowser?.currentURI?.spec || "";
  const parsed = parseWaybackUrl(rawSpec);

  const ttBtn = doc.getElementById("homura-timetravel-btn");
  if (ttBtn) {
    ttBtn.classList.toggle("is-active", Boolean(state.enabled));
    ttBtn.setAttribute("data-snapshot", parsed.isWayback ? "true" : "false");
    const tip = parsed.isWayback
      ? `Time Travel Snapshot: ${parsed.snapshotFullLabel || parsed.snapshotTs} (Target: ${state.targetDate})`
      : state.enabled
        ? `Time Travel Active: ${state.targetDate} ${state.targetTime} (Click to adjust)`
        : "Time Travel (Wayback Archive — Off)";
    ttBtn.title = tip;
    ttBtn.setAttribute("aria-label", tip);
  }

  const drawer = doc.getElementById("homura-timetravel-drawer");
  if (drawer && !drawer.hidden) {
    drawer._refresh?.();
  }

  const badge = doc.getElementById("homura-timetravel-badge");
  if (!badge) return;
  const labelEl = doc.getElementById("homura-timetravel-badge-label");

  if (parsed.isWayback) {
    badge.hidden = false;
    badge.classList.add("is-snapshot");
    badge.classList.toggle("is-active", state.enabled);
    if (labelEl) labelEl.textContent = parsed.snapshotLabel || state.targetLabel;
    badge.setAttribute(
      "tooltiptext",
      `Homura Time Travel — Target: ${state.targetDate} ${state.targetTime} | Loaded capture: ${parsed.snapshotFullLabel || parsed.snapshotTs} (Click to manage)`
    );
  } else if (state.enabled) {
    badge.hidden = false;
    badge.classList.remove("is-snapshot");
    badge.classList.add("is-active");
    if (labelEl) labelEl.textContent = state.targetDate;
    badge.setAttribute(
      "tooltiptext",
      `Homura Time Travel Active — Destination date: ${state.targetDate} ${state.targetTime} (Click to open Time Travel controls)`
    );
  } else {
    badge.hidden = true;
    badge.classList.remove("is-snapshot", "is-active");
  }
}

const HOMURA_NEWTAB_URL = "chrome://homura/content/pages/newtab/nightfall-hearth.xhtml";

function isHomuraNewTabSpec(urlStr) {
  if (!urlStr || typeof urlStr !== "string") return false;
  const base = urlStr.split(/[?#]/)[0];
  return base === HOMURA_NEWTAB_URL;
}

function installInitialNewTabBlanking(win) {
  if (!win) return;
  try {
    if (Array.isArray(win.gInitialPages) && !win.gInitialPages.includes(HOMURA_NEWTAB_URL)) {
      win.gInitialPages.push(HOMURA_NEWTAB_URL);
    }
    if (typeof win.isBlankPageURL === "function" && !win.__homuraBlankWrapped) {
      const origIsBlank = win.isBlankPageURL.bind(win);
      win.__homuraBlankWrapped = true;
      win.isBlankPageURL = (url) => origIsBlank(url) || isHomuraNewTabSpec(url);
    }
    const spec = win.gBrowser?.currentURI?.spec || "";
    if (isHomuraNewTabSpec(spec) && !win.gURLBar?.hasAttribute("usertyping")) {
      win.gURLBar?.setURI?.({ dueToTabSwitch: false });
      win.gIdentityHandler?.refreshIdentity?.();
    }
  } catch {
    // Ignore early/teardown window edge cases
  }
}

function installTimeTravelUrlMasking(win) {
  const doc = win?.document;
  const urlbar = win?.gURLBar;
  if (!doc || !urlbar || urlbar.__homuraTimeTravelWrapped) return;
  urlbar.__homuraTimeTravelWrapped = true;

  const origMakeURIReadable = urlbar.makeURIReadable?.bind(urlbar);
  if (origMakeURIReadable) {
    urlbar.makeURIReadable = (uri) => {
      if (uri && Services.prefs.getBoolPref("homura.timeTravel.hideArchiveUrl", true)) {
        const parsed = parseWaybackUrl(uri.spec || uri.displaySpec || "");
        if (parsed.isWayback && parsed.originalUrl) {
          try {
            return origMakeURIReadable(Services.io.newURI(parsed.originalUrl));
          } catch {
            // Fall back to default readable URI
          }
        }
      }
      return origMakeURIReadable(uri);
    };
  }

  const origSetURI = urlbar.setURI?.bind(urlbar);
  if (origSetURI) {
    urlbar.setURI = (opts = {}) => {
      const rawUri = opts?.uri || win.gBrowser?.currentURI;
      if (rawUri && Services.prefs.getBoolPref("homura.timeTravel.hideArchiveUrl", true)) {
        const parsed = parseWaybackUrl(rawUri.spec || rawUri.displaySpec || "");
        if (parsed.isWayback && parsed.originalUrl) {
          try {
            return origSetURI({ ...opts, uri: Services.io.newURI(parsed.originalUrl) });
          } catch {
            // Fall back cleanly
          }
        }
      }
      return origSetURI(opts);
    };
  }

  // Mount compact amber Time Travel indicator pill inside the URL bar
  const pageActions = doc.getElementById("page-action-buttons");
  const inputContainer =
    doc.getElementById("urlbar-input-container") ||
    doc.querySelector("#urlbar .urlbar-input-container") ||
    pageActions?.parentElement ||
    doc.getElementById("urlbar");
  if (inputContainer && !doc.getElementById("homura-timetravel-badge")) {
    const badge = doc.createElementNS(HTML_NS, "button");
    badge.id = "homura-timetravel-badge";
    badge.type = "button";
    badge.hidden = true;
    const icon = makeSvgIcon(doc, [
      "M5 22h14",
      "M5 2h14",
      "M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22",
      "M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2",
    ]);
    const label = doc.createElementNS(HTML_NS, "span");
    label.id = "homura-timetravel-badge-label";
    label.textContent = "Time Travel";
    badge.append(icon, label);
    badge.addEventListener("click", (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      const drawer = ensureTimeTravelDrawer(win);
      const willOpen = drawer.hidden;
      closeAllPopovers(win);
      if (willOpen) {
        drawer._refresh?.();
        drawer.hidden = false;
      }
    });

    if (pageActions && pageActions.parentElement === inputContainer) {
      inputContainer.insertBefore(badge, pageActions);
    } else {
      inputContainer.appendChild(badge);
    }
  }

  syncTimeTravelBadge(win);
}

function mountUnifiedHamburgerMenu(win, thermal, antiAiBtn, darkBtn) {
  const doc = win?.document;
  const panelUi = win?.PanelUI;
  if (!doc || !panelUi || panelUi.__homuraUnifiedMounted) return;
  panelUi.__homuraUnifiedMounted = true;

  const buildOrSyncUnifiedMenu = () => {
    const mainView = panelUi.mainView;
    const body = mainView?.querySelector(".panel-subview-body");
    if (!body) return;

    let wrap = doc.getElementById("homura-appmenu-unified");
    if (!wrap) {
      wrap = doc.createElementNS(HTML_NS, "div");
      wrap.id = "homura-appmenu-unified";

      // Guard clicks inside interactive HTML controls from dismissing XUL panel unexpectedly
      wrap.addEventListener("mousedown", (ev) => ev.stopPropagation());
      wrap.addEventListener("click", (ev) => ev.stopPropagation());

      // Compact, non-overflowing Homura quick-settings grid inside native #appMenu-mainView
      const quickSection = doc.createElementNS(HTML_NS, "div");
      quickSection.id = "homura-menu-quickgrid";
      quickSection.className = "homura-menu-quickgrid";

      const mkTile = (id, title, subText, paths, onRun) => {
        const btn = doc.createElementNS(HTML_NS, "button");
        btn.id = id;
        btn.type = "button";
        btn.className = "homura-menu-tile";
        const ic = makeSvgIcon(doc, paths);
        const txt = doc.createElementNS(HTML_NS, "div");
        txt.className = "homura-menu-tile-txt";
        const st = doc.createElementNS(HTML_NS, "strong");
        st.textContent = title;
        const sm = doc.createElementNS(HTML_NS, "small");
        sm.id = `${id}-sub`;
        sm.textContent = subText;
        txt.append(st, sm);
        btn.append(ic, txt);
        btn.addEventListener("click", onRun);
        return btn;
      };

      const settingsTile = mkTile(
        "homura-qm-settings",
        "Settings",
        "Privacy & Internals",
        [
          "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
          "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.78 1.04 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
        ],
        () => {
          panelUi.hide?.();
          win.openTrustedLinkIn("about:settings", "tab");
        }
      );

      const forgeTile = mkTile(
        "homura-qm-forge",
        "Theme Forge",
        "Colors & Fonts",
        ["M12 2a10 10 0 1 0 0 20c1.4 0 2.5-1.1 2.5-2.5 0-.6-.2-1.2-.6-1.6-.4-.4-.6-1-.6-1.6 0-1.4 1.1-2.5 2.5-2.5H18a4 4 0 0 0 4-4c0-5-4.5-7.8-10-7.8z"],
        () => {
          panelUi.hide?.();
          win.openTrustedLinkIn("about:addons#themeforge", "tab");
        }
      );

      const timeTravelTile = mkTile(
        "homura-qm-timetravel",
        "Time Travel",
        "Wayback Off",
        ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5", "M12 7v5l3 2"],
        () => {
          panelUi.hide?.();
          const drawer = ensureTimeTravelDrawer(win);
          closeAllPopovers(win);
          drawer._refresh?.();
          drawer.hidden = false;
        }
      );

      const workspacesTile = mkTile(
        "homura-qm-workspaces",
        "Workspaces",
        "Sleep idle groups",
        ["M12 2L2 7l10 5 10-5-10-5z", "M2 17l10 5 10-5", "M2 12l10 5 10-5"],
        () => {
          panelUi.hide?.();
          const drawer = ensureWorkspacesDrawer(win, thermal);
          closeAllPopovers(win);
          drawer._refresh?.();
          drawer.hidden = false;
        }
      );

      const burnerTile = mkTile(
        "homura-qm-burner",
        "Burner Tab",
        "Zero-trace tab",
        ["M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"],
        () => {
          panelUi.hide?.();
          BurnerTabs.openBurnerTab(win, "about:newtab");
        }
      );

      const ramTile = mkTile(
        "homura-qm-ram",
        "Free Idle RAM",
        "Extinguish tabs",
        ["M22 12h-4l-3 9L9 3l-3 9H2"],
        () => {
          thermal.extinguishMemory();
          panelUi.hide?.();
        }
      );

      const shieldTile = mkTile(
        "homura-qm-antiai",
        "Anti-AI Shield",
        "Active",
        ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"],
        () => {
          const { host } = getActiveHttpHost(win);
          if (host) {
            toggleAntiAiForActiveSite(win, antiAiBtn);
          } else {
            const cur = Services.prefs.getBoolPref("homura.antiAi.enabled", true);
            Services.prefs.setBoolPref("homura.antiAi.enabled", !cur);
          }
          syncMenuState();
        }
      );

      const darkTile = mkTile(
        "homura-qm-dark",
        "Auto Dark Web",
        "Smart",
        ["M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"],
        () => {
          toggleDarkModeForActiveSite(win, darkBtn);
          syncMenuState();
        }
      );

      const splitTile = mkTile(
        "homura-qm-split",
        "Split View",
        "Side-by-side",
        ["M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", "M12 3v18"],
        () => {
          panelUi.hide?.();
          toggleSplitView(win);
        }
      );

      const shotTile = mkTile(
        "homura-qm-shot",
        "Screenshot PNG",
        "Save & Copy",
        ["M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z", "M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"],
        () => {
          panelUi.hide?.();
          capturePageScreenshot(win);
        }
      );

      quickSection.append(
        settingsTile,
        forgeTile,
        timeTravelTile,
        workspacesTile,
        burnerTile,
        ramTile,
        shieldTile,
        darkTile,
        splitTile,
        shotTile
      );

      const sep = doc.createXULElement("toolbarseparator");
      sep.id = "homura-appmenu-separator";
      wrap.append(quickSection, sep);
      body.insertBefore(wrap, body.firstChild);
    }

    function syncMenuState() {
      const { host } = getActiveHttpHost(win);

      const ttSub = doc.getElementById("homura-qm-timetravel-sub");
      const ttState = TimeTravelEngine.getState();
      if (ttSub) ttSub.textContent = ttState.enabled ? ttState.targetDate : "Off · Click icon";

      const ramSub = doc.getElementById("homura-qm-ram-sub");
      const topRam = doc.getElementById("homura-total-ram-value")?.textContent;
      if (ramSub && topRam && topRam !== "—") ramSub.textContent = `${topRam} total`;

      const aiSub = doc.getElementById("homura-qm-antiai-sub");
      const aiEnabled = Services.prefs.getBoolPref("homura.antiAi.enabled", true);
      const aiBypassed = host ? getPrefJsonList("homura.antiAi.bypassHosts").map((h) => h.toLowerCase()).includes(host) : false;
      if (aiSub) aiSub.textContent = !aiEnabled ? "Off" : aiBypassed ? "Paused" : "Active";

      const dmSub = doc.getElementById("homura-qm-dark-sub");
      const dmMode = Services.prefs.getStringPref("homura.darkMode.mode", "smart");
      const dmBypassed = host ? getPrefJsonList("homura.darkMode.bypassHosts").map((h) => h.toLowerCase()).includes(host) : false;
      if (dmSub) dmSub.textContent = dmMode === "off" ? "Off" : dmBypassed ? "Paused" : dmMode === "always" ? "Force All" : "Smart";
    }

    syncMenuState();
  };

  Promise.resolve(panelUi.ensureReady?.())
    .then(() => {
      buildOrSyncUnifiedMenu();
      panelUi.panel?.addEventListener("popupshowing", buildOrSyncUnifiedMenu);
      panelUi.mainView?.addEventListener("ViewShowing", buildOrSyncUnifiedMenu);
    })
    .catch(() => {
      panelUi.panel?.addEventListener("popupshowing", () => {
        Promise.resolve(panelUi.ensureReady?.()).then(buildOrSyncUnifiedMenu);
      });
    });
}

function mountTabContextMenu(win, thermal) {
  const doc = win.document;
  const menu = doc.getElementById("tabContextMenu");
  if (!menu || doc.getElementById("homura-ctx-sleep")) return;

  const sep = doc.createXULElement("menuseparator");
  const sleepItem = doc.createXULElement("menuitem");
  sleepItem.id = "homura-ctx-sleep";
  sleepItem.setAttribute("label", "Sleep / Wake Tab (0M)");
  sleepItem.addEventListener("command", () => {
    const tab = win.TabContextMenu?.contextTab;
    if (tab) thermal.toggleSleepTab(tab);
  });

  const shieldItem = doc.createXULElement("menuitem");
  shieldItem.id = "homura-ctx-shield";
  shieldItem.setAttribute("label", "Toggle Keep Awake Shield");
  shieldItem.addEventListener("command", () => {
    const tab = win.TabContextMenu?.contextTab;
    if (tab) thermal.toggleUserShield(tab);
  });

  const muteItem = doc.createXULElement("menuitem");
  muteItem.id = "homura-ctx-mute";
  muteItem.setAttribute("label", "Mute / Unmute Tab");
  muteItem.addEventListener("command", () => {
    const tab = win.TabContextMenu?.contextTab;
    tab?.toggleMuteAudio?.();
  });

  const copyCleanItem = doc.createXULElement("menuitem");
  copyCleanItem.id = "homura-ctx-copy-clean";
  copyCleanItem.setAttribute("label", "Copy Clean Link (Strip Trackers)");
  copyCleanItem.addEventListener("command", () => {
    const tab = win.TabContextMenu?.contextTab;
    const spec = tab?.linkedBrowser?.currentURI?.spec || "";
    if (!spec) return;
    const clean = stripTrackingParams(spec);
    try {
      Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(clean);
    } catch {
      // ignore
    }
  });

  const burnerItem = doc.createXULElement("menuitem");
  burnerItem.id = "homura-ctx-burner";
  burnerItem.setAttribute("label", "Reopen in Burner Tab");
  burnerItem.addEventListener("command", () => {
    const tab = win.TabContextMenu?.contextTab;
    const url = tab?.linkedBrowser?.currentURI?.spec || "about:newtab";
    BurnerTabs.openBurnerTab(win, url);
  });

  const splitItem = doc.createXULElement("menuitem");
  splitItem.id = "homura-ctx-split";
  splitItem.setAttribute("label", "Split Beside Current Tab");
  splitItem.addEventListener("command", () => {
    const tab = win.TabContextMenu?.contextTab;
    if (tab) toggleSplitView(win, tab);
  });

  const wsMenu = doc.createXULElement("menu");
  wsMenu.id = "homura-ctx-ws";
  wsMenu.setAttribute("label", "Move to Workspace");
  const wsPopup = doc.createXULElement("menupopup");
  wsMenu.appendChild(wsPopup);

  const rebuildWsPopup = () => {
    const ctxTab = win.TabContextMenu?.contextTab;
    if (ctxTab) {
      muteItem.setAttribute("label", ctxTab.muted ? "Unmute Tab" : "Mute Tab");
    }
    wsPopup.replaceChildren();
    let custom = [];
    try {
      custom = parseCustomWorkspaces(Services.prefs.getStringPref("homura.workspaces.custom", "[]"));
    } catch {
      custom = [];
    }
    for (const ws of getAllWorkspaces(custom)) {
      const wsItem = doc.createXULElement("menuitem");
      wsItem.setAttribute("label", ws.name);
      wsItem.addEventListener("command", () => {
        const tab = win.TabContextMenu?.contextTab;
        if (tab) moveTabToWorkspace(win, thermal, tab, ws.id);
      });
      wsPopup.appendChild(wsItem);
    }
  };
  rebuildWsPopup();
  menu.addEventListener("popupshowing", rebuildWsPopup);

  menu.append(sep, sleepItem, shieldItem, muteItem, splitItem, wsMenu, copyCleanItem, burnerItem);
}

function resolveCleanContextUrl(rawUrl) {
  const raw = String(rawUrl || "").trim();
  if (!raw) return "";
  const parsed = parseWaybackUrl(raw);
  return parsed.isWayback ? parsed.originalUrl : raw;
}

function mountPageContextMenu(win) {
  const doc = win.document;
  const menu = doc.getElementById("contentAreaContextMenu");
  if (!menu || doc.getElementById("homura-page-ctx-sep")) return;

  const sep = doc.createXULElement("menuseparator");
  sep.id = "homura-page-ctx-sep";

  const burnerLink = doc.createXULElement("menuitem");
  burnerLink.id = "homura-page-ctx-burner";
  burnerLink.setAttribute("label", "Open Link in Burner Tab");

  const splitLink = doc.createXULElement("menuitem");
  splitLink.id = "homura-page-ctx-split";
  splitLink.setAttribute("label", "Open Link in Side-by-Side Split");

  const copyClean = doc.createXULElement("menuitem");
  copyClean.id = "homura-page-ctx-copy-clean";
  copyClean.setAttribute("label", "Copy Clean Link (Strip Trackers)");

  const timeTravelLink = doc.createXULElement("menuitem");
  timeTravelLink.id = "homura-page-ctx-timetravel";
  timeTravelLink.setAttribute("label", "Open in Time Travel Snapshot");

  const grabVideoItem = doc.createXULElement("menuitem");
  grabVideoItem.id = "homura-page-ctx-grab-video";
  grabVideoItem.setAttribute("label", "Download Best Quality Video (MP4)");

  const getTargetContext = () => {
    const ctx = win.gContextMenu;
    const onLink = Boolean(ctx?.onLink && ctx?.linkURL);
    const pageUrl = win.gBrowser?.selectedBrowser?.currentURI?.spec || "";
    const rawTarget = onLink ? ctx.linkURL : pageUrl;
    const resolved = resolveCleanContextUrl(rawTarget);
    const isHttp = /^https?:\/\//i.test(resolved);
    const videoTarget = HomuraVideoGrabber.isEnabled()
      ? resolveSocialVideoTarget({
          pageUrl: resolveCleanContextUrl(pageUrl),
          linkUrl: onLink ? resolved : "",
          mediaUrl: ctx?.mediaURL || "",
          onVideo: Boolean(ctx?.onVideo),
        })
      : { allowed: false };
    return { onLink, resolved, isHttp, videoTarget, pageUrl: resolveCleanContextUrl(pageUrl) };
  };

  burnerLink.addEventListener("command", () => {
    const { onLink, resolved } = getTargetContext();
    if (onLink && resolved) {
      BurnerTabs.openBurnerTab(win, resolved);
    }
  });

  splitLink.addEventListener("command", () => {
    const { onLink, resolved } = getTargetContext();
    const gBrowser = win.gBrowser;
    if (!onLink || !resolved || !gBrowser) return;
    const rightTab = gBrowser.addTrustedTab(resolved, { inBackground: true });
    rightTab.setAttribute("homura-workspace", Services.prefs.getStringPref("homura.workspaces.active", "general"));
    toggleSplitView(win, rightTab);
  });

  copyClean.addEventListener("command", () => {
    const { resolved, isHttp } = getTargetContext();
    if (!isHttp || !resolved) return;
    const clean = stripTrackingParams(resolved);
    try {
      Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(clean);
    } catch {
      // ignore clipboard errors
    }
  });

  timeTravelLink.addEventListener("command", () => {
    const { resolved, isHttp } = getTargetContext();
    if (!isHttp || !resolved) return;
    const tt = TimeTravelEngine.getState();
    const wbUrl = buildWaybackUrl(resolved, tt.targetDate || "2012-06-15", tt.targetTime || "12:00");
    if (wbUrl) {
      win.openTrustedLinkIn(wbUrl, "tab");
    }
  });

  grabVideoItem.addEventListener("command", () => {
    const { videoTarget } = getTargetContext();
    if (!videoTarget?.allowed || !videoTarget.cleanUrl) return;
    HomuraVideoGrabber.downloadVideo(win, videoTarget.cleanUrl, {
      directStream: videoTarget.directStream,
      parentPagePlatform: videoTarget.platform,
      parentPageLabel: videoTarget.label,
    }).catch((err) => console.error("HomuraVideoGrabber failed:", err));
  });

  menu.addEventListener("popupshowing", () => {
    const { onLink, isHttp, videoTarget } = getTargetContext();
    burnerLink.hidden = !onLink || !isHttp;
    splitLink.hidden = !onLink || !isHttp;
    copyClean.hidden = !isHttp;
    copyClean.setAttribute("label", onLink ? "Copy Clean Link (Strip Trackers)" : "Copy Clean Page URL (Strip Trackers)");
    timeTravelLink.hidden = !isHttp;
    timeTravelLink.setAttribute("label", onLink ? "Open Link in Time Travel" : "View Page in Time Travel");
    grabVideoItem.hidden = !videoTarget?.allowed;
    if (videoTarget?.allowed) {
      grabVideoItem.setAttribute(
        "label",
        `Download ${videoTarget.label} Video (${HomuraVideoGrabber.getQuality() === "audio_mp3" ? "Best MP3" : "Best MP4"})`
      );
    }
    sep.hidden = burnerLink.hidden && splitLink.hidden && copyClean.hidden && timeTravelLink.hidden && grabVideoItem.hidden;
  });

  const anchor = doc.getElementById("context-sep-open");
  if (anchor && anchor.parentNode === menu) {
    menu.insertBefore(sep, anchor);
    menu.insertBefore(burnerLink, anchor);
    menu.insertBefore(splitLink, anchor);
    menu.insertBefore(copyClean, anchor);
    menu.insertBefore(timeTravelLink, anchor);
    menu.insertBefore(grabVideoItem, anchor);
  } else {
    menu.append(sep, burnerLink, splitLink, copyClean, timeTravelLink, grabVideoItem);
  }
}

const XHTML_NS = "http://www.w3.org/1999/xhtml";

function ensureTourCallout(doc) {
  let box = doc.getElementById("homura-tour-callout");
  if (box) return box;

  box = doc.createElementNS(XHTML_NS, "div");
  box.id = "homura-tour-callout";
  box.hidden = true;

  const arrow = doc.createElementNS(XHTML_NS, "div");
  arrow.id = "homura-tour-callout-arrow";

  const title = doc.createElementNS(XHTML_NS, "div");
  title.id = "homura-tour-callout-title";

  const detail = doc.createElementNS(XHTML_NS, "div");
  detail.id = "homura-tour-callout-detail";

  box.append(arrow, title, detail);
  (doc.documentElement || doc.body)?.appendChild(box);
  return box;
}

export function setTourSpotlight(win, payload) {
  const doc = win?.document;
  if (!doc) return;

  for (const el of doc.querySelectorAll(".homura-tour-spotlight")) {
    el.classList.remove("homura-tour-spotlight");
  }

  const callout = ensureTourCallout(doc);
  if (!payload || !Array.isArray(payload.ids) || !payload.ids.length) {
    callout.hidden = true;
    return;
  }

  let primaryRect = null;
  for (const id of payload.ids) {
    const target = doc.getElementById(id);
    if (!target || target.hidden) continue;
    const rect = target.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) continue;
    // Strictly spotlight ONE visible target at a time so users see exactly what the callout points to.
    target.classList.add("homura-tour-spotlight");
    primaryRect = rect;
    break;
  }
  if (!primaryRect) {
    const fallback = doc.getElementById("PanelUI-menu-button");
    const rect = fallback?.getBoundingClientRect();
    if (fallback && rect && rect.width > 0 && rect.height > 0) {
      fallback.classList.add("homura-tour-spotlight");
      primaryRect = rect;
    }
  }

  if (!primaryRect || (!payload.title && !payload.detail)) {
    callout.hidden = true;
    return;
  }

  const titleEl = doc.getElementById("homura-tour-callout-title");
  const detailEl = doc.getElementById("homura-tour-callout-detail");
  const arrowEl = doc.getElementById("homura-tour-callout-arrow");
  if (titleEl) titleEl.textContent = String(payload.title || "");
  if (detailEl) detailEl.textContent = String(payload.detail || "");

  const maxW = 280;
  const anchorX = primaryRect.left + primaryRect.width / 2;
  const left = Math.max(12, Math.min((win.innerWidth || 1024) - maxW - 12, anchorX - maxW / 2));
  const top = Math.max(44, primaryRect.bottom + 10);
  callout.style.left = `${Math.round(left)}px`;
  callout.style.top = `${Math.round(top)}px`;
  if (arrowEl) {
    const arrowLeft = Math.max(16, Math.min(maxW - 26, anchorX - left - 5));
    arrowEl.style.left = `${Math.round(arrowLeft)}px`;
  }
  callout.hidden = false;
}

function syncToolbarButtonVisibility(win) {
  const doc = win?.document;
  if (!doc) return;
  const pinned = new Set(
    parsePinnedToolbarButtons(
      Services.prefs.getStringPref("homura.ui.toolbarButtons", DEFAULT_PINNED_TOOLBAR_BUTTONS.join(","))
    )
  );
  for (const def of TOOLBAR_BUTTON_DEFS) {
    const btn = doc.getElementById(def.domId);
    if (btn) btn.hidden = !pinned.has(def.id);
  }
}

function syncHistoryAttribute(win) {
  const doc = win?.document?.documentElement;
  if (!doc) return;
  const enabled = Services.prefs.getBoolPref("places.history.enabled", false);
  doc.setAttribute("homura-history", enabled ? "enabled" : "disabled");
}

function toggleVerticalTabs(win) {
  const next = !Services.prefs.getBoolPref("homura.ui.verticalTabs", false);
  Services.prefs.setBoolPref("homura.ui.verticalTabs", next);
  Services.prefs.setBoolPref("sidebar.verticalTabs", next);
  syncToolbarButtonVisibility(win);
  return next;
}

function syncAccessibilityPrefs(win, applyTheme = true) {
  const root = win?.document?.documentElement;
  if (!root) return;
  const rawScale = Services.prefs.getIntPref("homura.ui.scalePct", 100);
  const scale = [90, 100, 110, 125].includes(rawScale) ? rawScale : 100;
  root.setAttribute("homura-ui-scale", String(scale));
  const hc = Services.prefs.getBoolPref("homura.ui.highContrastFocus", false);
  root.setAttribute("homura-high-contrast-focus", hc ? "true" : "false");
  const rm = Services.prefs.getBoolPref("homura.ui.reduceMotion", false);
  root.setAttribute("homura-reduce-motion", rm ? "true" : "false");
  if (applyTheme) {
    ThemeForge.applyToWindow(win);
  }
}

function rewritePrivateCopy(text) {
  const s = String(text || "");
  if (!s) return s;
  return s
    .replace(/Homura Browser Private Browsing/gi, "Homura Scorch Mode")
    .replace(/Open Link in New Private Window/gi, "Open Link in Scorch Mode")
    .replace(/Open in New Private Window/gi, "Open in Scorch Mode")
    .replace(/New Private Window/gi, "New Scorch Window")
    .replace(/Private Windows/gi, "Scorch Mode Windows")
    .replace(/Private Window/gi, "Scorch Mode")
    .replace(/private windows/gi, "Scorch Mode windows")
    .replace(/Private Browsing/gi, "Scorch Mode")
    .replace(/Private browsing/g, "Scorch Mode")
    .replace(/^Homura Scorch Mode\s*[—–-]\s*(?:Homura\s+)?Scorch Mode$/i, "Homura Scorch Mode");
}

function applyScorchNode(el, { labelText = null, bodyText = null, valueAttr = false, tooltipText = null, keepL10n = false } = {}) {
  if (!el) return;
  if (!keepL10n) {
    el.removeAttribute("data-l10n-id");
    el.removeAttribute("data-l10n-args");
  }
  if (labelText !== null) {
    el.setAttribute("label", labelText);
  }
  if (valueAttr && bodyText !== null) {
    el.setAttribute("value", bodyText);
  }
  if (bodyText !== null && !el.children?.length) {
    el.textContent = bodyText;
  }
  if (tooltipText !== null) {
    el.setAttribute("tooltiptext", tooltipText);
    el.setAttribute("title", tooltipText);
  }
}

function applyScorchModeLabels(win) {
  const doc = win?.document;
  if (!doc) return;

  const exactButtonLabels = [
    ["#menu_newPrivateWindow", "New Scorch Window"],
    ["#appMenu-new-private-window-button2", "New Scorch Window"],
    ["#appMenu-new-private-window-button", "New Scorch Window"],
    ["#context-openlinkprivate", "Open Link in Scorch Mode"],
    ["#sidebar-history-context-open-in-private-window", "Open in Scorch Mode"],
    ["#sidebar-synced-tabs-context-open-in-private-window", "Open in Scorch Mode"],
    ["#sidebar-bookmarks-context-open-in-private-window", "Open in Scorch Mode"],
    ['[id="placesContext_open:newprivatewindow"]', "Open in Scorch Mode"],
    ["#urlbarView-context-menu-open-in-private-window", "Open in Scorch Mode"],
    ['[data-l10n-id="search-one-offs-context-set-as-default-private"]', "Set as Default Search Engine for Scorch Mode"],
  ];

  for (const [selector, text] of exactButtonLabels) {
    for (const el of doc.querySelectorAll(selector)) {
      applyScorchNode(el, { labelText: text });
    }
  }

  for (const el of doc.querySelectorAll('toolbarbutton[command="Tools:PrivateBrowsing"]')) {
    applyScorchNode(el, { labelText: "New Scorch Window" });
  }

  const searchSel = doc.getElementById("context-searchselect-private");
  if (searchSel) {
    const lbl = searchSel.getAttribute("label");
    if (lbl && /private/i.test(lbl)) {
      searchSel.setAttribute("label", rewritePrivateCopy(lbl));
    }
  }

  applyScorchNode(doc.getElementById("privateWindowTitle"), { bodyText: "Homura Scorch Mode" });
  applyScorchNode(doc.getElementById("privateWindowSuffixForContent"), { bodyText: "Scorch Mode" });

  for (const lbl of doc.querySelectorAll(".private-browsing-indicator-label, #private-browsing-indicator-with-label label")) {
    lbl.removeAttribute("value");
    applyScorchNode(lbl, { bodyText: "Scorch Mode" });
  }
  for (const tip of doc.querySelectorAll('[data-l10n-id="private-browsing-indicator-tooltip"], .private-browsing-indicator-with-label image')) {
    applyScorchNode(tip, { tooltipText: "Homura Scorch Mode" });
  }
  for (const box of doc.querySelectorAll(".private-browsing-indicator-with-label, #private-browsing-indicator-with-label")) {
    box.setAttribute("tooltiptext", "Homura Scorch Mode — Isolated ephemeral window");
  }
  for (const dlMsg of doc.querySelectorAll('[data-l10n-id="downloads-private-browsing-message"]')) {
    applyScorchNode(dlMsg, {
      bodyText: "Anyone using this device can see downloads, even when you close all Scorch Mode windows.",
    });
  }

  for (const menuEl of doc.querySelectorAll(
    '#appMenu-popup [label*="Private" i], #contentAreaContextMenu [label*="Private" i], #main-menubar [label*="Private" i]'
  )) {
    const nextLbl = rewritePrivateCopy(menuEl.getAttribute("label"));
    if (nextLbl !== menuEl.getAttribute("label")) {
      applyScorchNode(menuEl, {
        labelText: nextLbl,
        keepL10n: menuEl.id === "context-searchselect-private",
      });
    }
  }

  if (doc.documentElement?.getAttribute("privatebrowsingmode") === "temporary" && doc.title) {
    const fixed = rewritePrivateCopy(doc.title);
    if (fixed !== doc.title) doc.title = fixed;
  }
}

function mountScorchModeChrome(win) {
  const doc = win?.document;
  if (!doc || win.__homuraScorchMounted) return;
  win.__homuraScorchMounted = true;

  applyScorchModeLabels(win);
  doc.l10n?.ready?.then(() => {
    applyScorchModeLabels(win);
    win.gBrowser?.updateTitlebar?.();
  });

  if (win.gBrowser && typeof win.gBrowser.updateTitlebar === "function" && !win.gBrowser.__homuraScorchTitlePatched) {
    win.gBrowser.__homuraScorchTitlePatched = true;
    const origUpdateTitlebar = win.gBrowser.updateTitlebar.bind(win.gBrowser);
    win.gBrowser.updateTitlebar = function (...args) {
      const ret = origUpdateTitlebar(...args);
      if (doc.documentElement?.getAttribute("privatebrowsingmode") === "temporary" && doc.title) {
        const clean = rewritePrivateCopy(doc.title);
        if (clean !== doc.title) doc.title = clean;
      }
      return ret;
    };
  }

  doc.addEventListener(
    "popupshowing",
    (ev) => {
      const target = ev?.target;
      if (!target || target.localName === "tooltip" || target._homuraScorchLabeled) {
        return;
      }
      target._homuraScorchLabeled = true;
      applyScorchModeLabels(win);
      doc.defaultView?.setTimeout?.(() => applyScorchModeLabels(win), 0);
    },
    true
  );
}

export const HomuraBootstrap = {
  initWindow(win) {
    if (!win || win.__homuraInitialized) return;
    win.__homuraInitialized = true;

    registerHomuraActors();
    registerHomuraWindowHooks();
    TimeTravelEngine.ensureStarted();
    registerDownloadsExitHygiene();
    registerThemeExtensionGuard();
    ensureChromeStylesheet();
    Services.prefs.setBoolPref("sidebar.verticalTabs.dragToPinPromo.dismissed", true);
    ThemeForge.applyToWindow(win);
    ThemeForge.evaluateSchedule();
    syncAccessibilityPrefs(win, false);
    syncHistoryAttribute(win);
    installInitialNewTabBlanking(win);
    BurnerTabs.init(win);
    Services.prefs.setIntPref("browser.startup.page", Services.prefs.getBoolPref("homura.session.restoreNonBurner", false) ? 3 : 1);

    const monitor = new TabRamMonitor(win);
    const thermal = new TabThermalEngine(win, monitor);
    const badges = new TabRamBadgeController(win, thermal);

    monitor.onUpdate = (snapshot) => {
      badges.applySnapshot(snapshot);
      updateStatusBarRamTotal(win, snapshot?.totalLabel);
    };
    mountToolbarControls(win, thermal);
    initStatusAndProgress(win);
    initProfilesUi(win, closeAllPopovers);
    hookMigrationWizardRedirects(win);
    initWorkspacesAndUndo(win, thermal);
    mountTabContextMenu(win, thermal);
    mountPageContextMenu(win);
    mountScorchModeChrome(win);

    monitor.start();
    thermal.start();

    const prefObserver = {
      observe(_subject, _topic, data) {
        if (data === "homura.ramBadge.enabled") {
          const enabled = Services.prefs.getBoolPref("homura.ramBadge.enabled", true);
          badges.setAllVisible(enabled);
          if (enabled) monitor.start();
          else monitor.stop();
        } else if (data === "homura.ramBadge.refreshMs") {
          monitor.start();
        } else if (data === "homura.ramBadge.unitMode") {
          monitor.sampleNow();
        } else if (data === "homura.ramBadge.displayMode") {
          badges.setDisplayMode(Services.prefs.getStringPref("homura.ramBadge.displayMode", "flame"));
          monitor.sampleNow();
        } else if (data === "homura.ui.verticalTabs") {
          const vert = Services.prefs.getBoolPref("homura.ui.verticalTabs", false);
          Services.prefs.setBoolPref("sidebar.verticalTabs", vert);
        } else if (data === "homura.ui.toolbarButtons") {
          syncToolbarButtonVisibility(win);
        } else if (data === "homura.ui.scalePct" || data === "homura.ui.highContrastFocus" || data === "homura.ui.reduceMotion") {
          syncAccessibilityPrefs(win, true);
          if (data === "homura.ui.reduceMotion") {
            Services.obs.notifyObservers(null, "homura-theme-updated", JSON.stringify(ThemeForge.getActiveTheme()));
          }
        } else if (data === "homura.ui.atmosphericMenus") {
          ThemeForge.applyToWindow(win);
          Services.obs.notifyObservers(null, "homura-theme-updated", JSON.stringify(ThemeForge.getActiveTheme()));
        } else if (data === "homura.antiAi.enabled" || data === "homura.antiAi.bypassHosts") {
          syncAntiAiButton(win, win.document.getElementById("homura-anti-ai-btn"));
        } else if (data.startsWith("homura.timeTravel.")) {
          syncTimeTravelBadge(win);
          win.gURLBar?.setURI?.();
        } else if (data === "homura.session.restoreNonBurner") {
          const restore = Services.prefs.getBoolPref("homura.session.restoreNonBurner", false);
          Services.prefs.setIntPref("browser.startup.page", restore ? 3 : 1);
        } else if (data === "homura.workspaces.active") {
          applyWorkspaceVisibility(win, thermal);
        } else if (data === "homura.darkMode.mode" || data === "homura.darkMode.bypassHosts" || data === "homura.darkMode.warmthPct") {
          syncDarkModeButton(win, win.document.getElementById("homura-darkmode-btn"));
          try {
            win.gBrowser?.selectedBrowser?.browsingContext?.currentWindowGlobal
              ?.getActor("SiteEnhancements")
              ?.sendAsyncMessage("HomuraSite:RefreshDark", {});
          } catch {
            // ignore
          }
        }
      },
    };
    Services.prefs.addObserver("homura.", prefObserver);

    const historyObserver = {
      observe() {
        syncHistoryAttribute(win);
      },
    };
    Services.prefs.addObserver("places.history.enabled", historyObserver);

    const onTabSelect = () => {
      const spec = win.gBrowser?.selectedBrowser?.currentURI?.spec || "";
      if (!spec.startsWith("about:newtab") && !isHomuraNewTabSpec(spec)) {
        setTourSpotlight(win, null);
      }
    };
    win.gBrowser?.tabContainer?.addEventListener("TabSelect", onTabSelect);

    win.HomuraRuntime = { monitor, thermal, badges, ThemeForge, BurnerTabs, HomuraUpdater, HomuraProfiles };
    initWindowUpdaterUi(win);
    win.addEventListener(
      "unload",
      () => {
        Services.prefs.removeObserver("homura.", prefObserver);
        Services.prefs.removeObserver("places.history.enabled", historyObserver);
        win.gBrowser?.tabContainer?.removeEventListener("TabSelect", onTabSelect);
        monitor.stop();
        thermal.stop();
      },
      { once: true }
    );
  },
};
