/**
 * HomuraPagesChild.sys.mjs — Injects the privileged `window.HomuraHost` API into
 * Homura's internal pages (Nightfall Hearth, Theme Forge, Homura Settings) so UI
 * interactions manipulate real Gecko prefs, Bookmarks, Thermal Engine, and Updater.
 */

import { mountSceneIntoSvg, resolveSceneStyle } from "resource://homura/shared/backdrop-scenes.mjs";
import {
  CURATED_ADDON_CATEGORIES,
  CURATED_RECOMMENDED_ADDONS,
  buildAmoListingUrl,
  detectThemeCompatibilityConflict,
  filterCuratedAddons,
} from "resource://homura/shared/recommended-addons-core.mjs";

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

    if (event.type === "DOMWindowCreated" || event.type === "DOMDocElementInserted") {
      if (hasThemedSurface) {
        this._initPageBackdrop(win);
      } else {
        this._exposeHostApi();
      }
    } else if (event.type === "DOMContentLoaded") {
      if (!hasThemedSurface) {
        this._exposeHostApi();
        return;
      }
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
    if (this._backdropInitRequested) return;
    this._backdropInitRequested = true;
    this.sendQuery("HomuraPages:GetBackdropState")
      .then((state) => {
        this._lastBackdropState = state;
        this._applyBackdropPayload(win, state);
        const kind = getPageKind(win);
        const isXul = Boolean(win.document?.documentElement?.namespaceURI?.includes("there.is.only.xul"));
        const mountTarget =
          win.document?.body ||
          (win.document?.readyState !== "loading" && isXul ? win.document.documentElement : null);
        if (mountTarget && kind && kind !== "tokens") {
          this._mountPageBackdrop(win.document, kind);
        }
      })
      .catch(() => {
        this._backdropInitRequested = false;
      });
  }

  _mountPageBackdrop(doc, kind = "addons") {
    const isXul = Boolean(doc?.documentElement?.namespaceURI?.includes("there.is.only.xul"));
    const mountRoot = doc?.body || (isXul ? doc.documentElement : null);
    if (!mountRoot || !kind || kind === "tokens") return;
    if (this._lastBackdropState && !doc.documentElement?.style?.getPropertyValue("--homura-flame-primary")) {
      this._applyBackdropPayload(doc.defaultView, this._lastBackdropState);
    }
    const effectiveBackdrop = this._lastBackdropState?.backdrop || "starry-ember";
    const theme = this._lastBackdropState?.theme;
    const scene = resolveSceneStyle(theme);
    doc.documentElement?.setAttribute("data-backdrop", effectiveBackdrop);
    doc.body?.setAttribute("data-backdrop", effectiveBackdrop);
    doc.documentElement?.setAttribute("data-theme-scene", scene);
    doc.body?.setAttribute("data-theme-scene", scene);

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

    const layer = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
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
    mountRoot.prepend(layer);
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

    const getThemeCategoryBtn = () =>
      doc.getElementById("category-theme") ||
      doc.querySelector('#categories button[name="theme"], #categories button[viewid="addons://list/theme"], button[name="theme"]');

    const ensureSidebarBrand = () => {
      const sidebar = doc.getElementById("sidebar");
      const cats = doc.getElementById("categories");
      if (!sidebar || !cats || doc.getElementById("homura-addons-brand")) return;

      const brand = doc.createElement("div");
      brand.id = "homura-addons-brand";
      brand.className = "homura-addons-brand";

      const emblem = doc.createElementNS(SVG_NS, "svg");
      emblem.setAttribute("class", "homura-addons-brand-logo");
      emblem.setAttribute("viewBox", "0 0 24 24");
      emblem.setAttribute("aria-hidden", "true");

      const defs = doc.createElementNS(SVG_NS, "defs");
      const grad = doc.createElementNS(SVG_NS, "linearGradient");
      grad.setAttribute("id", "hm-addons-flame-grad");
      grad.setAttribute("x1", "0%");
      grad.setAttribute("y1", "100%");
      grad.setAttribute("x2", "100%");
      grad.setAttribute("y2", "0%");
      for (const [offset, col] of [
        ["0%", "var(--homura-flame-crimson, #c23b4e)"],
        ["50%", "var(--homura-flame-primary, #ea582a)"],
        ["100%", "var(--homura-flame-secondary, #e59a4b)"],
      ]) {
        const stop = doc.createElementNS(SVG_NS, "stop");
        stop.setAttribute("offset", offset);
        stop.setAttribute("stop-color", col);
        grad.appendChild(stop);
      }
      defs.appendChild(grad);

      const outerFlame = doc.createElementNS(SVG_NS, "path");
      outerFlame.setAttribute(
        "d",
        "M12 2c2.2 3.3 5.5 5.8 5.5 9.8a5.5 5.5 0 1 1-11 0c0-2.3 1.1-4.3 2.5-5.8.2 1.7 1.1 2.9 2.4 3.4-.5-2.6.1-5.1.6-7.4Z"
      );
      outerFlame.setAttribute("fill", "url(#hm-addons-flame-grad)");

      const innerCore = doc.createElementNS(SVG_NS, "path");
      innerCore.setAttribute(
        "d",
        "M12 10.6c1.2 1.5 2.1 2.7 2.1 4.4a2.1 2.1 0 1 1-4.2 0c0-1.1.5-2.1 1.2-2.9.2.9.6 1.4 1.1 1.6-.2-.9-.1-2-.2-3.1Z"
      );
      innerCore.setAttribute("fill", "#fff5eb");
      innerCore.setAttribute("opacity", "0.85");

      emblem.append(defs, outerFlame, innerCore);

      const titleWrap = doc.createElement("div");
      titleWrap.className = "homura-addons-brand-text";
      const titleEl = doc.createElement("span");
      titleEl.className = "homura-addons-brand-title";
      titleEl.textContent = "Homura Themes & Extensions";
      titleWrap.appendChild(titleEl);

      brand.append(emblem, titleWrap);
      sidebar.insertBefore(brand, cats);
    };

    const relabelCategoryTheme = () => {
      ensureSidebarBrand();
      const btn = getThemeCategoryBtn();
      if (!btn) return false;
      if (btn.hasAttribute("data-l10n-id")) btn.removeAttribute("data-l10n-id");
      if (btn.getAttribute("title") !== "Theme Forge") btn.setAttribute("title", "Theme Forge");
      if (btn.getAttribute("aria-label") !== "Theme Forge") btn.setAttribute("aria-label", "Theme Forge");
      const labelSpan = btn.querySelector(".category-name, span");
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
        const addonObj = card.addon || card.discoAddon || {};
        const idAttr = card.getAttribute("addon-id") || card.addonId || addonObj.id || "";
        const typeAttr = (card.getAttribute("addon-type") || addonObj.type || "").toLowerCase();
        const nameText = (
          card.querySelector(".addon-name, .disco-addon-name, h3")?.textContent ||
          addonObj.name ||
          ""
        ).trim();
        const perms = addonObj.userPermissions?.permissions || addonObj.permissions || [];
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
        const conflict =
          typeAttr === "theme" || hasInstallThemeBtn || hasThemeMarker
            ? detectThemeCompatibilityConflict({ id: idAttr, type: "theme", name: nameText, permissions: perms }) || {
                conflict: true,
                kind: "theme",
                addonId: idAttr,
                addonName: nameText || "External Firefox Theme",
                title: "Incompatible Firefox Theme Blocked",
                reason:
                  "Legacy Firefox themes override Homura's Theme Forge palettes, animated scenes, and glass toolbars.",
                recommendedAction: "themeforge",
                recommendedLabel: "Open Theme Forge",
              }
            : detectThemeCompatibilityConflict({
                id: idAttr,
                type: typeAttr,
                name: nameText,
                permissions: perms,
              });

        if (!conflict) continue;

        if (card.tagName?.toLowerCase() === "recommended-addon-card" || typeAttr === "theme" || hasInstallThemeBtn) {
          card.setAttribute("data-homura-hidden-theme", "true");
          card.hidden = true;
          card.style.display = "none";
          hiddenCount += 1;
        } else {
          card.classList.add("homura-conflict-card");
          if (!card.querySelector(".homura-conflict-badge")) {
            const badge = doc.createElement("span");
            badge.className = "homura-conflict-badge";
            badge.textContent = "Incompatible w/ Theme Forge";
            card.querySelector(".addon-name-container")?.appendChild(badge);
          }
        }

        if (!card.dataset.homuraConflictHooked) {
          card.dataset.homuraConflictHooked = "true";
          card.addEventListener(
            "click",
            (ev) => {
              const target = ev.target?.closest?.(
                '[action="install-addon"], [action="install-theme"], [action="toggle-disabled"], [action="enable"], moz-toggle, input[type="checkbox"], button.disco-cta-button'
              );
              if (!target) return;
              ev.preventDefault();
              ev.stopPropagation();
              ev.stopImmediatePropagation?.();
              this.sendQuery("HomuraPages:ShowThemeConflict", conflict).catch(() => {});
            },
            true
          );
        }
      }

      // Clean "Extensions and themes... Firefox recommends" copy cleanly inside Recommendations
      for (const el of doc.querySelectorAll('span[data-l10n-id="discopane-intro3"], discovery-pane header p')) {
        if (el.id === "main" || el.querySelector("discovery-pane, recommended-addon-list, header")) continue;
        const txt = (el.textContent || "").trim();
        if (txt.startsWith("Extensions and themes let you customize")) {
          el.removeAttribute("data-l10n-id");
          el.textContent =
            "Curated privacy, low-RAM, and YouTube extensions tailored for Homura. Use Theme Forge in the sidebar for Homura's built-in animated themes.";
        }
      }

      // Hide "Find more add-ons" theme-specific links if present cleanly
      for (const footerLink of doc.querySelectorAll('a[href*="/themes"]')) {
        footerLink.style.display = "none";
      }
      return hiddenCount;
    };

    const curatedStates = (this._curatedAddonStates = this._curatedAddonStates || new Map());
    let activeCategory = this._curatedActiveCategory || "all";

    const findCuratedCard = (id) => {
      for (const el of doc.querySelectorAll(".homura-curated-card")) {
        if (el.dataset.curatedId === id) return el;
      }
      return null;
    };

    const updateCuratedCardUi = (id) => {
      const card = findCuratedCard(id);
      if (!card) return;
      const btn = card.querySelector(".homura-curated-install-btn");
      const statusPill = card.querySelector(".homura-curated-installed-pill");
      const st = curatedStates.get(id);
      const pending = card.dataset.pending === "true";

      if (st?.installed) {
        card.classList.add("is-installed");
        if (statusPill) {
          statusPill.hidden = false;
          statusPill.textContent = st.enabled ? "Installed ✓" : "Installed (Disabled)";
        }
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Manage";
          btn.dataset.mode = "manage";
        }
      } else {
        card.classList.remove("is-installed");
        if (statusPill) statusPill.hidden = true;
        if (btn) {
          btn.disabled = pending;
          btn.textContent = pending ? "Opening prompt..." : "Add to Homura";
          btn.dataset.mode = "install";
        }
      }
    };

    this._onCuratedAddonEvent = (ev) => {
      if (!ev?.id) return;
      const card = findCuratedCard(ev.id);
      if (card) {
        delete card.dataset.pending;
      }
      if (ev.kind === "addon-changed") {
        curatedStates.set(ev.id, {
          installed: Boolean(ev.installed),
          enabled: Boolean(ev.enabled),
          version: ev.version || "",
        });
      } else if (ev.kind === "install-error" && card) {
        const errEl = card.querySelector(".homura-curated-err");
        if (errEl) {
          errEl.textContent = ev.error || "Install failed — open on Mozilla Add-ons instead.";
          errEl.hidden = false;
        }
      }
      updateCuratedCardUi(ev.id);
    };

    const renderCuratedRecommendations = () => {
      const pane = doc.querySelector("discovery-pane");
      if (!pane) return;

      let section = doc.getElementById("homura-curated-addons");
      if (!section) {
        section = doc.createElement("section");
        section.id = "homura-curated-addons";
        section.className = "homura-curated-section";

        const builtInNote = doc.createElement("div");
        builtInNote.id = "homura-curated-builtin-note";
        builtInNote.className = "homura-curated-banner";
        builtInNote.textContent =
          "Built-In in Homura: uBlock Origin Ad & Tracker Shield, Obsidian Smart Dark Mode, Screenshot Capture, Time Travel Archive, and Social Video Grabber are already included.";

        const filterRow = doc.createElement("div");
        filterRow.className = "homura-curated-filters";
        for (const cat of CURATED_ADDON_CATEGORIES) {
          const pill = doc.createElement("button");
          pill.type = "button";
          pill.className = `homura-curated-filter-btn${cat.id === activeCategory ? " is-active" : ""}`;
          pill.dataset.cat = cat.id;
          const count = cat.id === "all" ? CURATED_RECOMMENDED_ADDONS.length : filterCuratedAddons(cat.id).length;
          pill.textContent = `${cat.label} (${count})`;
          pill.addEventListener("click", () => {
            activeCategory = cat.id;
            this._curatedActiveCategory = cat.id;
            for (const b of filterRow.querySelectorAll(".homura-curated-filter-btn")) {
              b.classList.toggle("is-active", b.dataset.cat === activeCategory);
            }
            populateCards();
          });
          filterRow.appendChild(pill);
        }

        const grid = doc.createElement("div");
        grid.id = "homura-curated-grid";
        grid.className = "homura-curated-grid";

        const populateCards = () => {
          grid.replaceChildren();
          const items = filterCuratedAddons(activeCategory);
          for (const item of items) {
            const card = doc.createElement("article");
            card.className = "homura-curated-card";
            card.dataset.curatedId = item.id;
            card.style.setProperty("--curated-accent", item.accent);

            const head = doc.createElement("div");
            head.className = "homura-curated-card-head";

            const iconBox = doc.createElement("div");
            iconBox.className = "homura-curated-icon";
            const svg = doc.createElementNS(SVG_NS, "svg");
            svg.setAttribute("viewBox", "0 0 24 24");
            for (const d of item.iconPaths) {
              const p = doc.createElementNS(SVG_NS, "path");
              p.setAttribute("d", d);
              svg.appendChild(p);
            }
            iconBox.appendChild(svg);

            const titleWrap = doc.createElement("div");
            titleWrap.className = "homura-curated-titlewrap";
            const titleEl = doc.createElement("h3");
            titleEl.textContent = item.name;
            const metaEl = doc.createElement("div");
            metaEl.className = "homura-curated-meta";
            metaEl.textContent = `by ${item.author} · ${item.dailyUsersLabel}`;
            titleWrap.append(titleEl, metaEl);

            const badges = doc.createElement("div");
            badges.className = "homura-curated-badges";
            const ramBadge = doc.createElement("span");
            ramBadge.className = "homura-curated-pill";
            ramBadge.textContent = item.ramBadge;
            const instBadge = doc.createElement("span");
            instBadge.className = "homura-curated-installed-pill";
            instBadge.hidden = true;
            badges.append(ramBadge, instBadge);

            head.append(iconBox, titleWrap, badges);

            const summary = doc.createElement("p");
            summary.className = "homura-curated-summary";
            summary.textContent = item.summary;

            const errMsg = doc.createElement("div");
            errMsg.className = "homura-curated-err";
            errMsg.hidden = true;

            const footer = doc.createElement("div");
            footer.className = "homura-curated-actions";

            const catTag = doc.createElement("span");
            catTag.className = "homura-curated-cat";
            catTag.textContent = item.categoryLabel;

            const amoLink = doc.createElement("a");
            amoLink.className = "homura-curated-amo-link";
            amoLink.href = buildAmoListingUrl(item.slug);
            amoLink.target = "_blank";
            amoLink.rel = "noopener noreferrer";
            amoLink.textContent = "AMO Page";

            const installBtn = doc.createElement("button");
            installBtn.type = "button";
            installBtn.className = "homura-curated-install-btn";
            installBtn.textContent = "Add to Homura";
            installBtn.addEventListener("click", async () => {
              if (installBtn.dataset.mode === "manage") {
                const vc = win.wrappedJSObject?.gViewController;
                vc?.loadView?.(`detail/${item.id}`);
                return;
              }
              errMsg.hidden = true;
              card.dataset.pending = "true";
              updateCuratedCardUi(item.id);
              try {
                const res = await this.sendQuery("HomuraPages:InstallCuratedAddon", { id: item.id });
                if (!res?.ok) {
                  delete card.dataset.pending;
                  errMsg.textContent = res?.error || "Could not start installer — click AMO Page to install.";
                  errMsg.hidden = false;
                  updateCuratedCardUi(item.id);
                }
              } catch (err) {
                delete card.dataset.pending;
                errMsg.textContent = String(err?.message || err);
                errMsg.hidden = false;
                updateCuratedCardUi(item.id);
              }
            });

            footer.append(catTag, amoLink, installBtn);
            card.append(head, summary, errMsg, footer);
            grid.appendChild(card);
            updateCuratedCardUi(item.id);
          }
        };

        populateCards();
        section.append(builtInNote, filterRow, grid);

        const recList = pane.querySelector("recommended-addon-list");
        if (recList) {
          recList.hidden = true;
          recList.insertAdjacentElement("afterend", section);
        } else {
          pane.appendChild(section);
        }
        const emptyFooter = pane.querySelector("footer[is='recommended-footer']");
        if (emptyFooter) {
          const footerHint = doc.createElement("span");
          footerHint.className = "homura-curated-foot-note";
          footerHint.textContent = "All installs pull directly from verified Mozilla Add-ons (addons.mozilla.org) with native permission prompts.";
          if (!emptyFooter.querySelector(".homura-curated-foot-note")) {
            emptyFooter.prepend(footerHint);
          }
        }

        this.sendQuery("HomuraPages:GetCuratedAddonsState")
          .then((res) => {
            if (!res) return;
            if (res.ublockInstalled) {
              builtInNote.textContent = res.ublockActive
                ? "Built-In in Homura: uBlock Origin (Active ✓), Obsidian Smart Dark Mode, Screenshot Capture, Time Travel Archive, and Social Video Grabber are already included."
                : "Built-In in Homura: uBlock Origin (Paused — re-enable in Settings or Extensions), Obsidian Smart Dark Mode, Screenshot Capture, Time Travel Archive, and Social Video Grabber are included.";
            }
            for (const [id, st] of Object.entries(res.states || {})) {
              curatedStates.set(id, st);
              updateCuratedCardUi(id);
            }
          })
          .catch(() => {});
      }
    };

    const syncSlotState = (detail = null) => {
      relabelCategoryTheme();
      ensureSlot();
      filterRecommendedThemes();
      renderCuratedRecommendations();
      const themeBtn = getThemeCategoryBtn();
      const header = doc.getElementById("page-header");
      const viewType = detail?.type || header?.getAttribute("current-view") || "";
      const viewParam = detail?.param || header?.getAttribute("current-param") || "";
      const currentId = win.wrappedJSObject?.gViewController?.currentViewId || "";
      const isForge =
        (detail?.type && detail.type === "list" && detail.param === "theme") ||
        currentId === "addons://list/theme" ||
        (viewType === "list" && viewParam === "theme") ||
        header?.getAttribute("type") === "theme" ||
        Boolean(themeBtn?.hasAttribute("selected"));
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
              renderCuratedRecommendations();
            });
          }
        });
        obs.observe(doc.body, { childList: true, subtree: true });
      }
    }

    syncSlotState();
    win.setTimeout(() => {
      relabelCategoryTheme();
      filterRecommendedThemes();
      renderCuratedRecommendations();
      syncSlotState();
    }, 350);
    win.setTimeout(() => {
      relabelCategoryTheme();
      filterRecommendedThemes();
      renderCuratedRecommendations();
      syncSlotState();
    }, 1100);
    applyDeepLinkIfRequested();
  }

  receiveMessage(msg) {
    if (msg?.name === "HomuraPages:CuratedAddonEvent") {
      this._onCuratedAddonEvent?.(msg.data);
      return;
    }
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
        getUpdaterState: () => callParent("HomuraPages:GetUpdaterState"),
        applyUpdate: (opts) => callParent("HomuraPages:ApplyUpdate", opts),
        openWhatsNew: () => callParent("HomuraPages:OpenWhatsNew"),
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
        exportBackup: (opts) => callParent("HomuraPages:ExportBackup", opts),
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
        discoverBrowserSources: () => callParent("HomuraPages:DiscoverBrowserSources"),
        runBrowserMigration: (opts) => callParent("HomuraPages:RunBrowserMigration", opts),
        getDefaultBrowserState: () => callParent("HomuraPages:GetDefaultBrowserState"),
        setDefaultBrowser: () => callParent("HomuraPages:SetDefaultBrowser"),
        getVideoGrabberState: () => callParent("HomuraPages:GetVideoGrabberState"),
        installVideoGrabberTools: () => callParent("HomuraPages:InstallVideoGrabberTools"),
      },
      win,
      { cloneFunctions: true }
    );

    const targetWin = win.wrappedJSObject || win;
    try {
      if (Object.getOwnPropertyDescriptor(targetWin, "HomuraHost")) {
        return;
      }
    } catch {
      // ignore descriptor inspection failure and define below
    }
    Object.defineProperty(targetWin, "HomuraHost", {
      value: hostBridge,
      configurable: false,
      enumerable: true,
    });
  }
}
