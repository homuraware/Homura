/**
 * HomuraPagesChild.sys.mjs — Injects the privileged `window.HomuraHost` API into
 * Homura's internal pages (Nightfall Hearth, Theme Forge, Homura Settings) so UI
 * interactions manipulate real Gecko prefs, Bookmarks, Thermal Engine, and Updater.
 */

import { mountSceneIntoSvg, resolveSceneStyle } from "resource://homura/shared/backdrop-scenes.mjs";

const SVG_NS = "http://www.w3.org/2000/svg";
const ADDONS_PAGE_RE = /^about:addons(?:$|[?#])/i;
const ERROR_PAGE_RE = /^about:(?:neterror|certerror|blocked|restartrequired)(?:$|[?#])/i;
const TOOL_BACKDROP_RE =
  /^about:(?:logins|loginsimportreport|processes|debugging|support|config|memory|downloads|policies|profiles|certificate|telemetry|cache|networking)(?:$|[?#])/i;
const TOKEN_ONLY_RE =
  /^(?:chrome:\/\/(?:global\/content\/print\.html|devtools\/|browser\/content\/pageinfo\/|global\/content\/(?:common|select)Dialog\.xhtml|pippki\/)|about:devtools-toolbox|view-source:)/i;
const LOGINS_PAGE_RE = /^about:logins(?:$|[?#])/i;

function getPageKind(win) {
  if (!win) return "";
  const uri = win?.document?.documentURI || win?.location?.href || "";
  if (win === win.top) {
    if (ADDONS_PAGE_RE.test(uri)) return "addons";
    if (ERROR_PAGE_RE.test(uri)) return "neterror";
    if (TOOL_BACKDROP_RE.test(uri)) return "tool";
  }
  if (TOKEN_ONLY_RE.test(uri)) return "tokens";
  return "";
}

function getBackdropMeta(kind) {
  if (kind === "addons") {
    return { layerId: "homura-addons-backdrop", svgClass: "homura-addons-svg", idPrefix: "ad-" };
  }
  if (kind === "neterror") {
    return { layerId: "homura-neterror-backdrop", svgClass: "homura-neterror-svg", idPrefix: "ne-" };
  }
  return { layerId: "homura-page-backdrop", svgClass: "homura-page-svg", idPrefix: "hp-" };
}

export class HomuraPagesChild extends JSWindowActorChild {
  handleEvent(event) {
    const win = this.contentWindow;
    if (!win) return;
    const kind = getPageKind(win);
    const hasThemedSurface = Boolean(kind);

    if (event.type === "DOMWindowCreated") {
      if (hasThemedSurface) {
        this._initPageBackdrop(win);
      } else {
        this._exposeHostApi();
      }
    } else if (event.type === "DOMContentLoaded" && hasThemedSurface) {
      if (this._lastBackdropState) {
        this._applyBackdropPayload(win, this._lastBackdropState);
      }
      if (kind !== "tokens") {
        this._mountPageBackdrop(win.document, kind);
      }
      if (kind === "addons") {
        this._ensureAddonsThemeForgeSlot(win.document, win);
        win.addEventListener(
          "load",
          () => this._ensureAddonsThemeForgeSlot(win.document, win),
          { once: true }
        );
      } else if (kind === "tool" && LOGINS_PAGE_RE.test(win.document?.documentURI || win.location?.href || "")) {
        this._enhanceAboutLogins(win.document, win);
        win.addEventListener("load", () => this._enhanceAboutLogins(win.document, win), { once: true });
      }
    }
  }

  _applyBackdropPayload(win, payload) {
    const doc = win?.document;
    const root = doc?.documentElement;
    if (!root) return;
    const { theme, cssVars, atmosphericMenus, backdrop } = payload || {};
    for (const [k, v] of Object.entries(cssVars || {})) {
      root.style.setProperty(k, v);
    }
    if (theme?.geometry?.density) {
      root.setAttribute("homura-density", theme.geometry.density);
    }
    if (typeof atmosphericMenus === "boolean") {
      root.setAttribute("homura-menu-backdrop", atmosphericMenus ? "on" : "flat");
      root.setAttribute("homura-atmospheric-menus", atmosphericMenus ? "on" : "flat");
    }
    const kind = getPageKind(win);
    if (kind && kind !== "tokens") {
      const effectiveBackdrop =
        backdrop || this._lastBackdropState?.backdrop || doc.body?.getAttribute("data-backdrop") || "starry-ember";
      const scene = resolveSceneStyle(theme || this._lastBackdropState?.theme);
      root.setAttribute("data-backdrop", effectiveBackdrop);
      doc.body?.setAttribute("data-backdrop", effectiveBackdrop);
      root.setAttribute("data-theme-scene", scene);
      doc.body?.setAttribute("data-theme-scene", scene);
      const { layerId, idPrefix } = getBackdropMeta(kind);
      const layer = doc.getElementById(layerId);
      if (layer) {
        layer.toggleAttribute("data-has-custom-image", Boolean(theme?.gradient?.newTabImage));
        const svg = layer.querySelector("svg");
        if (svg) {
          this._syncBackdropSvgScene(svg, doc, theme || this._lastBackdropState?.theme, effectiveBackdrop, idPrefix);
        }
      }
    }
  }

  _syncBackdropSvgScene(svg, doc, theme, backdropMode, idPrefix = "ad-") {
    if (!svg || !doc) return;
    const t = theme || {};
    const scene = resolveSceneStyle(t);
    const mode = backdropMode || "starry-ember";
    const renderKey = [
      idPrefix,
      scene,
      mode,
      t.gradient?.enabled !== false ? "g1" : "g0",
      t.gradient?.start || "",
      t.gradient?.mid || "",
      t.gradient?.end || "",
      t.colors?.bgVoid || "",
      t.colors?.bgSurface || "",
      t.colors?.flamePrimary || "",
      t.colors?.flameSecondary || "",
      t.colors?.flameCrimson || "",
      t.colors?.textPrimary || "",
      t.geometry?.glowIntensity ?? "",
    ].join("|");
    if (svg.dataset.sceneKey === renderKey) return;
    mountSceneIntoSvg(svg, doc, t, { idPrefix, backdropMode: mode });
    svg.dataset.sceneKey = renderKey;
  }

  _initPageBackdrop(win) {
    this.sendQuery("HomuraPages:GetBackdropState")
      .then((state) => {
        this._lastBackdropState = state;
        this._applyBackdropPayload(win, state);
        const kind = getPageKind(win);
        if (win.document?.body && kind && kind !== "tokens") {
          this._mountPageBackdrop(win.document, kind);
        }
      })
      .catch(() => {});
  }

  _mountPageBackdrop(doc, kind = "addons") {
    if (!doc?.body || !kind || kind === "tokens") return;
    if (this._lastBackdropState && !doc.documentElement?.style?.getPropertyValue("--homura-flame-primary")) {
      this._applyBackdropPayload(doc.defaultView, this._lastBackdropState);
    }
    const effectiveBackdrop = this._lastBackdropState?.backdrop || "starry-ember";
    const theme = this._lastBackdropState?.theme;
    const scene = resolveSceneStyle(theme);
    doc.documentElement?.setAttribute("data-backdrop", effectiveBackdrop);
    doc.body.setAttribute("data-backdrop", effectiveBackdrop);
    doc.documentElement?.setAttribute("data-theme-scene", scene);
    doc.body.setAttribute("data-theme-scene", scene);

    const { layerId, svgClass, idPrefix } = getBackdropMeta(kind);

    const existingLayer = doc.getElementById(layerId);
    if (existingLayer) {
      existingLayer.toggleAttribute("data-has-custom-image", Boolean(theme?.gradient?.newTabImage));
      const existingSvg = existingLayer.querySelector("svg");
      if (existingSvg) {
        this._syncBackdropSvgScene(existingSvg, doc, theme, effectiveBackdrop, idPrefix);
      }
      if (kind === "addons") this._ensureAddonsThemeForgeSlot(doc, doc.defaultView);
      return;
    }

    const layer = doc.createElement("div");
    layer.id = layerId;
    layer.className = "homura-page-backdrop-layer";
    layer.setAttribute("aria-hidden", "true");
    layer.toggleAttribute("data-has-custom-image", Boolean(theme?.gradient?.newTabImage));

    const svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", svgClass);
    svg.setAttribute("viewBox", "0 0 1440 900");
    svg.setAttribute("preserveAspectRatio", "xMidYMid slice");

    this._syncBackdropSvgScene(svg, doc, theme, effectiveBackdrop, idPrefix);
    layer.appendChild(svg);
    doc.body.prepend(layer);
    if (kind === "addons") this._ensureAddonsThemeForgeSlot(doc, doc.defaultView);
  }

  _enhanceAboutLogins(doc, win) {
    if (!doc || !win) return;
    const applyBrandVault = () => {
      const intro = doc.querySelector("login-intro");
      const sr = intro?.shadowRoot;
      if (!sr) return false;

      // Replace Firefox fox padlock image with inline themed Homura vault shield SVG (CSP-safe)
      const oldIll = sr.querySelector("img.illustration");
      if (oldIll && !sr.querySelector(".homura-logins-emblem")) {
        const emblem = doc.createElementNS(SVG_NS, "svg");
        emblem.setAttribute("class", "illustration homura-logins-emblem");
        emblem.setAttribute("viewBox", "0 0 140 128");
        emblem.setAttribute("aria-hidden", "true");
        emblem.style.width = "140px";
        emblem.style.height = "128px";
        emblem.style.marginBottom = "8px";

        const defs = doc.createElementNS(SVG_NS, "defs");
        const lg = doc.createElementNS(SVG_NS, "linearGradient");
        lg.setAttribute("id", "hm-vault-grad");
        lg.setAttribute("x1", "0%");
        lg.setAttribute("y1", "0%");
        lg.setAttribute("x2", "100%");
        lg.setAttribute("y2", "100%");
        const s1 = doc.createElementNS(SVG_NS, "stop");
        s1.setAttribute("offset", "0%");
        s1.setAttribute("stop-color", "var(--homura-flame-secondary, #e59a4b)");
        const s2 = doc.createElementNS(SVG_NS, "stop");
        s2.setAttribute("offset", "55%");
        s2.setAttribute("stop-color", "var(--homura-flame-primary, #ea582a)");
        const s3 = doc.createElementNS(SVG_NS, "stop");
        s3.setAttribute("offset", "100%");
        s3.setAttribute("stop-color", "var(--homura-flame-crimson, #c23b4e)");
        lg.append(s1, s2, s3);
        defs.appendChild(lg);

        const shackle = doc.createElementNS(SVG_NS, "path");
        shackle.setAttribute("d", "M45 52 V37 a25 25 0 0 1 50 0 v15");
        shackle.setAttribute("fill", "none");
        shackle.setAttribute("stroke", "url(#hm-vault-grad)");
        shackle.setAttribute("stroke-width", "10");
        shackle.setAttribute("stroke-linecap", "round");

        const body = doc.createElementNS(SVG_NS, "rect");
        body.setAttribute("x", "30");
        body.setAttribute("y", "50");
        body.setAttribute("width", "80");
        body.setAttribute("height", "66");
        body.setAttribute("rx", "16");
        body.setAttribute("fill", "var(--homura-bg-surface, #17151c)");
        body.setAttribute("stroke", "url(#hm-vault-grad)");
        body.setAttribute("stroke-width", "3.5");

        const flame = doc.createElementNS(SVG_NS, "path");
        flame.setAttribute("d", "M70 63 C78 72 86 78 86 88 a16 16 0 0 1 -32 0 C54 79 62 72 70 63 Z M70 76 C66 81 64 85 64 90 a6 6 0 0 0 12 0 C76 85 74 81 70 76 Z");
        flame.setAttribute("fill", "url(#hm-vault-grad)");

        emblem.append(defs, shackle, body, flame);
        oldIll.replaceWith(emblem);
      }

      const fxaLi = sr.querySelector('[data-l10n-id="login-intro-instructions-fxa2"]');
      if (fxaLi) {
        fxaLi.removeAttribute("data-l10n-id");
        fxaLi.textContent = "All saved passwords remain encrypted locally on your machine with zero cloud sync or telemetry.";
      }
      const syncLi = sr.querySelector('[data-l10n-id="login-intro-instructions-fxa-settings"]');
      if (syncLi) {
        syncLi.removeAttribute("data-l10n-id");
        syncLi.textContent = "Use the + button or top-right menu to add logins, edit credentials, or import from CSV or another browser.";
      }
      return Boolean(sr.querySelector(".homura-logins-emblem"));
    };

    const fxaBtn = doc.querySelector("fxaccounts-button");
    if (fxaBtn) fxaBtn.setAttribute("hidden", "true");

    if (!applyBrandVault() && !this._loginsObsActive && doc.body) {
      this._loginsObsActive = true;
      const obs = new win.MutationObserver(() => {
        if (applyBrandVault()) {
          obs.disconnect();
          this._loginsObsActive = false;
        }
      });
      obs.observe(doc.body, { childList: true, subtree: true });
      win.setTimeout(() => {
        applyBrandVault();
        obs.disconnect();
        this._loginsObsActive = false;
      }, 2500);
    }
  }

  _ensureAddonsThemeForgeSlot(doc, win) {
    if (!doc || !win) return;

    const relabelCategoryTheme = () => {
      const btn = doc.getElementById("category-theme");
      if (!btn) return false;
      if (btn.hasAttribute("data-l10n-id")) btn.removeAttribute("data-l10n-id");
      if (btn.getAttribute("title") !== "Theme Forge") btn.setAttribute("title", "Theme Forge");
      const labelSpan = btn.querySelector("span");
      if (labelSpan) {
        if (labelSpan.hasAttribute("data-l10n-id")) labelSpan.removeAttribute("data-l10n-id");
        if (labelSpan.textContent !== "Theme Forge") labelSpan.textContent = "Theme Forge";
      }
      return true;
    };

    const ensureSlot = () => {
      if (!doc.body) return null;
      let slot = doc.getElementById("homura-themeforge-slot");
      if (!slot) {
        const content = doc.getElementById("content");
        if (!content) return null;
        slot = doc.createElement("div");
        slot.id = "homura-themeforge-slot";
        const frame = doc.createElement("iframe");
        frame.id = "homura-addons-themeforge-frame";
        frame.src = "chrome://homura/content/pages/themeforge/theme-forge.xhtml?embedded=addons";
        frame.setAttribute("title", "Theme Forge");
        const syncFrameHeight = () => {
          const layout = frame.contentDocument?.querySelector(".forge-layout");
          if (!layout) return;
          const h = Math.max(920, Math.ceil(layout.getBoundingClientRect().height + 24));
          frame.style.height = `${h}px`;
        };
        frame.addEventListener("load", () => {
          syncFrameHeight();
          const fWin = frame.contentWindow;
          const layout = frame.contentDocument?.querySelector(".forge-layout");
          if (layout && fWin?.ResizeObserver) {
            new fWin.ResizeObserver(() => syncFrameHeight()).observe(layout);
          }
          win.setTimeout(syncFrameHeight, 250);
          win.setTimeout(syncFrameHeight, 750);
        });
        slot.appendChild(frame);
        const main = doc.getElementById("main");
        if (main && main.parentNode === content) {
          main.insertAdjacentElement("afterend", slot);
        } else {
          content.appendChild(slot);
        }
      }
      return slot;
    };

    const filterRecommendedThemes = () => {
      const cards = doc.querySelectorAll("recommended-addon-card, addon-card");
      let hiddenCount = 0;
      for (const card of cards) {
        const typeAttr = (card.getAttribute("addon-type") || card.addon?.type || "").toLowerCase();
        const sr = card.shadowRoot;
        const buttons = [
          ...card.querySelectorAll("button, panel-item"),
          ...(sr ? sr.querySelectorAll("button, panel-item") : []),
        ];
        const hasInstallThemeBtn = buttons.some((b) =>
          /^install theme$/i.test((b.textContent || "").trim())
        );
        const hasThemeMarker = Boolean(
          card.querySelector('[action="install-theme"], .theme-enable-button, [data-l10n-id="install-theme-button"]') ||
            sr?.querySelector('[action="install-theme"], .theme-enable-button, [data-l10n-id="install-theme-button"]')
        );
        if (typeAttr === "theme" || hasInstallThemeBtn || hasThemeMarker) {
          card.setAttribute("data-homura-hidden-theme", "true");
          card.hidden = true;
          card.style.display = "none";
          hiddenCount += 1;
        }
      }

      // Clean "Extensions and themes... Firefox recommends" copy cleanly inside Recommendations
      for (const el of doc.querySelectorAll("p, div, span")) {
        if (el.children.length > 3) continue;
        const txt = (el.textContent || "").trim();
        if (txt.startsWith("Extensions and themes let you customize")) {
          el.textContent =
            "Recommended extensions curated for privacy, speed, and control in Homura. Use Theme Forge in the sidebar for Homura's built-in animated themes (legacy Firefox themes are disabled for compatibility).";
        }
      }

      // Hide "Find more add-ons" theme-specific links if present cleanly
      for (const footerLink of doc.querySelectorAll('a[href*="/themes"]')) {
        footerLink.style.display = "none";
      }
      return hiddenCount;
    };

    const syncSlotState = (detail = null) => {
      relabelCategoryTheme();
      ensureSlot();
      filterRecommendedThemes();
      const header = doc.getElementById("page-header");
      const viewType = detail?.type || header?.getAttribute("current-view") || "";
      const viewParam = detail?.param || header?.getAttribute("current-param") || "";
      const currentId = win.wrappedJSObject?.gViewController?.currentViewId || "";
      const isForge = detail?.type
        ? detail.type === "list" && detail.param === "theme"
        : currentId
          ? currentId === "addons://list/theme"
          : header?.getAttribute("type") === "theme";
      if (isForge) {
        doc.body?.setAttribute("data-homura-slot", "themeforge");
      } else {
        doc.body?.removeAttribute("data-homura-slot");
      }
    };

    const applyDeepLinkIfRequested = () => {
      const wantForge =
        /#themeforge(?:$|\?)/i.test(win.location?.href || "") ||
        /[?&]view=themeforge(?:&|$)/i.test(win.location?.search || "");
      if (!wantForge || win.__homuraForgeDeepLinkHandled) return;
      const vc = win.wrappedJSObject?.gViewController;
      const activate = () => {
        if (win.__homuraForgeDeepLinkHandled) return;
        win.__homuraForgeDeepLinkHandled = true;
        const activeVc = win.wrappedJSObject?.gViewController;
        if (activeVc && activeVc.currentViewId !== "addons://list/theme") {
          activeVc.loadView("addons://list/theme", true);
        }
        syncSlotState({ type: "list", param: "theme" });
      };
      if (vc?.readyForLoadView) {
        activate();
      } else {
        win.wrappedJSObject?.promiseInitialized?.then(activate);
      }
    };

    if (!win.__homuraAddonsSlotHooked) {
      win.__homuraAddonsSlotHooked = true;
      doc.addEventListener(
        "view-selected",
        (ev) => {
          const detail = ev?.detail ? { type: ev.detail.type, param: ev.detail.param } : null;
          syncSlotState(detail);
        },
        true
      );
      doc.addEventListener("view-loaded", () => syncSlotState(), true);
      win.addEventListener("hashchange", () => {
        win.__homuraForgeDeepLinkHandled = false;
        applyDeepLinkIfRequested();
      });
      win.addEventListener("message", (ev) => {
        if (typeof ev.data !== "string" || !ev.data.startsWith("{")) return;
        const frame = doc.getElementById("homura-addons-themeforge-frame");
        if (!frame) return;
        try {
          const msg = JSON.parse(ev.data);
          if (msg?.type === "homura-themeforge-height" && Number.isFinite(Number(msg.height))) {
            const px = Math.max(920, Math.min(8000, Math.ceil(Number(msg.height) + 12)));
            frame.style.height = `${px}px`;
          }
        } catch {
          // Ignore malformed resize events
        }
      });

      if (doc.body && !this._addonsNavObserving) {
        this._addonsNavObserving = true;
        let recObsScheduled = false;
        const obs = new win.MutationObserver(() => {
          relabelCategoryTheme();
          ensureSlot();
          if (!recObsScheduled) {
            recObsScheduled = true;
            win.requestAnimationFrame(() => {
              recObsScheduled = false;
              filterRecommendedThemes();
            });
          }
        });
        obs.observe(doc.body, { childList: true, subtree: true });
      }
    }

    syncSlotState();
    win.setTimeout(() => filterRecommendedThemes(), 350);
    win.setTimeout(() => filterRecommendedThemes(), 1100);
    applyDeepLinkIfRequested();
  }

  receiveMessage(msg) {
    if (msg?.name === "HomuraPages:ThemeUpdated") {
      const win = this.contentWindow;
      if (!win?.document?.documentElement) return;
      this._lastBackdropState = { ...(this._lastBackdropState || {}), ...(msg.data || {}) };
      this._applyBackdropPayload(win, this._lastBackdropState);
      const { theme, cssVars, atmosphericMenus } = msg.data || {};
      try {
        const detail = Cu.cloneInto({ theme, cssVars, atmosphericMenus }, win);
        win.dispatchEvent(new win.CustomEvent("homura-theme-updated", { detail }));
      } catch {
        // Ignore if page window is tearing down
      }
    }
  }

  _exposeHostApi() {
    const win = this.contentWindow;
    if (!win) return;
    const href = win.location?.href || "";
    if (!/^(about:(newtab|home|settings|preferences|themeforge|ember|timetravel|welcome|thanks|legal|privatebrowsing|scorch)|chrome:\/\/homura\/)/i.test(href)) {
      return;
    }

    const callParent = (name, data = null) =>
      new win.Promise((resolve, reject) => {
        this.sendQuery(name, data).then(
          (res) => resolve(Cu.cloneInto(res, win)),
          (err) => reject(Cu.cloneInto({ message: String(err) }, win))
        );
      });

    const hostBridge = Cu.cloneInto(
      {
        getTheme: () => callParent("HomuraPages:GetTheme"),
        saveTheme: (t) => callParent("HomuraPages:SaveTheme", t),
        getSavedThemes: () => callParent("HomuraPages:GetSavedThemes"),
        saveCustomTheme: (t) => callParent("HomuraPages:SaveCustomTheme", t),
        deleteSavedTheme: (id) => callParent("HomuraPages:DeleteSavedTheme", { id }),
        getSettings: () => callParent("HomuraPages:GetSettings"),
        saveSettings: (s) => callParent("HomuraPages:SaveSettings", s),
        getSystemFonts: () => callParent("HomuraPages:GetSystemFonts"),
        getBookmarks: () => callParent("HomuraPages:GetBookmarks"),
        addBookmark: (bm) => callParent("HomuraPages:AddBookmark", bm),
        removeBookmark: (id) => callParent("HomuraPages:RemoveBookmark", id),
        extinguish: () => callParent("HomuraPages:Extinguish"),
        openBurnerTab: () => callParent("HomuraPages:OpenBurnerTab"),
        checkUpdates: () => callParent("HomuraPages:CheckUpdates"),
        getMetrics: () => callParent("HomuraPages:GetMetrics"),
        getStartConfig: () => callParent("HomuraPages:GetStartConfig"),
        saveStartConfig: (cfg) => callParent("HomuraPages:SaveStartConfig", cfg),
        detectCity: () => callParent("HomuraPages:DetectCity"),
        discoverNewsSource: (payload) => callParent("HomuraPages:DiscoverNewsSource", payload),
        getLocalBriefing: (req) => callParent("HomuraPages:GetLocalBriefing", req),
        openUrl: (url) => callParent("HomuraPages:OpenUrl", { url }),
        clearAllSiteData: () => callParent("HomuraPages:ClearAllSiteData"),
        getSiteExceptions: () => callParent("HomuraPages:GetSiteExceptions"),
        resetSiteExceptions: () => callParent("HomuraPages:ResetSiteExceptions"),
        exportBackup: () => callParent("HomuraPages:ExportBackup"),
        importBackup: (bundle) => callParent("HomuraPages:ImportBackup", bundle),
        setTourSpotlight: (payload) => callParent("HomuraPages:SetTourSpotlight", payload),
        openUrlInBurner: (url) => callParent("HomuraPages:OpenUrlInBurner", { url }),
        getUblockState: () => callParent("HomuraPages:GetUblockState"),
        setUblockEnabled: (enabled) => callParent("HomuraPages:SetUblockEnabled", { enabled }),
        getArcadeState: () => callParent("HomuraPages:GetArcadeState"),
        saveArcadeState: (patch) => callParent("HomuraPages:SaveArcadeState", patch),
        getTimeTravelState: () => callParent("HomuraPages:GetTimeTravelState"),
        setTimeTravelState: (patch) => callParent("HomuraPages:SetTimeTravelState", patch),
        timeTravelBypassAndLoad: (url) => callParent("HomuraPages:TimeTravelBypassAndLoad", { url }),
        timeTravelNavigate: (opts) => callParent("HomuraPages:TimeTravelNavigate", opts),
        importBrowserData: (payload) => callParent("HomuraPages:ImportBrowserData", payload),
        getDefaultBrowserState: () => callParent("HomuraPages:GetDefaultBrowserState"),
        setDefaultBrowser: () => callParent("HomuraPages:SetDefaultBrowser"),
        getVideoGrabberState: () => callParent("HomuraPages:GetVideoGrabberState"),
        installVideoGrabberTools: () => callParent("HomuraPages:InstallVideoGrabberTools"),
      },
      win,
      { cloneFunctions: true }
    );

    const targetWin = win.wrappedJSObject || win;
    Object.defineProperty(targetWin, "HomuraHost", {
      value: hostBridge,
      configurable: false,
      enumerable: true,
    });
  }
}
