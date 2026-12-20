/**
 * TabRamBadge.mjs — Mounts and updates the interactive Flame RAM Badge on each
 * Homura tab, scaling heat tiers (ash -> cool -> warm -> hot -> critical)
 * visually via a two-layer flame icon, hover MB/GB details, and click-to-sleep.
 */

import {
  formatMemoryLabel,
  normalizeRamBadgeDisplayMode,
} from "resource://homura/shared/ram-core.mjs";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
const XUL_NS = "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul";

function readDisplayModePref() {
  try {
    return normalizeRamBadgeDisplayMode(Services.prefs.getStringPref("homura.ramBadge.displayMode", "flame"));
  } catch {
    return "flame";
  }
}

const HEAT_TITLES = Object.freeze({
  ash: "Ash · Sleeping",
  cool: "Cool",
  warm: "Warm",
  hot: "Hot",
  critical: "Critical",
});

export class TabRamBadgeController {
  /**
   * @param {Window} chromeWindow
   * @param {import("../modules/TabThermalEngine.sys.mjs").TabThermalEngine} thermalEngine
   */
  constructor(chromeWindow, thermalEngine) {
    this.win = chromeWindow;
    this.thermalEngine = thermalEngine;
    this.displayMode = readDisplayModePref();
    this._hoveredTab = null;
    this._hoveredBadge = null;
    this._installTabHoverGuard();
  }

  _installTabHoverGuard() {
    const doc = this.win.document;
    const gBrowser = this.win.gBrowser;
    const tc = gBrowser?.tabContainer;
    if (!tc || tc.__homuraRamHoverGuard) return;
    tc.__homuraRamHoverGuard = true;

    const isHoveringBadge = (node) =>
      Boolean(this._hoveredTab || node?.closest?.(".homura-tab-ram-badge") || doc.querySelector(".homura-tab-ram-badge:hover"));

    const wrapPreviewActivate = () => {
      const pp = tc.previewPanel;
      if (pp && typeof pp.activate === "function" && !pp.__homuraWrapped) {
        pp.__homuraWrapped = true;
        const origActivate = pp.activate.bind(pp);
        pp.activate = (tabOrGroup) => {
          if (tabOrGroup?._homuraRamHover || isHoveringBadge(null)) {
            return;
          }
          return origActivate(tabOrGroup);
        };
      }
    };

    if (typeof tc.ensureTabPreviewPanelLoaded === "function") {
      const origEnsure = tc.ensureTabPreviewPanelLoaded.bind(tc);
      tc.ensureTabPreviewPanelLoaded = (...args) => {
        const res = origEnsure(...args);
        wrapPreviewActivate();
        return res;
      };
    }
    wrapPreviewActivate();

    if (typeof tc.on_TabHoverStart === "function") {
      const origHoverStart = tc.on_TabHoverStart.bind(tc);
      tc.on_TabHoverStart = (ev) => {
        if (ev?.target?._homuraRamHover || isHoveringBadge(null)) {
          return;
        }
        return origHoverStart(ev);
      };
    }

    doc.getElementById("tab-preview-panel")?.addEventListener("popupshowing", (ev) => {
      if (isHoveringBadge(null)) {
        ev.preventDefault();
      }
    });

    doc.getElementById("tabbrowser-tab-tooltip")?.addEventListener("popupshowing", (ev) => {
      if (isHoveringBadge(ev.target?.triggerNode)) {
        ev.preventDefault();
      }
    });

    const hideAll = () => {
      if (this._hoveredTab) this._hoveredTab._homuraRamHover = false;
      this._hoveredTab = null;
      this._hoveredBadge = null;
      this._hideHoverCard();
    };
    tc.addEventListener("TabSelect", hideAll);
    tc.addEventListener("TabClose", hideAll);
    this.win.addEventListener("blur", hideAll);
  }

  _ensureHoverCard() {
    const doc = this.win.document;
    let panel = doc.getElementById("homura-ram-hover-panel");
    if (panel) return panel;

    panel = doc.createElementNS(XUL_NS, "panel");
    panel.id = "homura-ram-hover-panel";
    panel.setAttribute("noautofocus", "true");
    panel.setAttribute("norolluponanchor", "true");
    panel.setAttribute("consumeoutsideclicks", "false");
    panel.setAttribute("nonnative", "");
    panel.setAttribute("flip", "both");
    panel.setAttribute("role", "tooltip");

    const card = doc.createElementNS(HTML_NS, "div");
    card.id = "homura-ram-hover-card";

    const head = doc.createElementNS(HTML_NS, "div");
    head.className = "homura-ram-card-head";
    const left = doc.createElementNS(HTML_NS, "div");
    left.className = "homura-ram-card-titlewrap";
    const dot = doc.createElementNS(HTML_NS, "span");
    dot.className = "homura-ram-card-dot";
    const title = doc.createElementNS(HTML_NS, "strong");
    title.id = "homura-ram-card-title";
    left.append(dot, title);
    const stateTag = doc.createElementNS(HTML_NS, "small");
    stateTag.id = "homura-ram-card-state";
    head.append(left, stateTag);

    const grid = doc.createElementNS(HTML_NS, "div");
    grid.className = "homura-ram-card-grid";
    const mkMetric = (id, label) => {
      const box = doc.createElementNS(HTML_NS, "div");
      box.className = "homura-ram-card-metric";
      const k = doc.createElementNS(HTML_NS, "span");
      k.textContent = label;
      const v = doc.createElementNS(HTML_NS, "strong");
      v.id = id;
      box.append(k, v);
      return box;
    };
    grid.append(
      mkMetric("homura-ram-card-dom", "DOM"),
      mkMetric("homura-ram-card-js", "JS Heap"),
      mkMetric("homura-ram-card-media", "Media")
    );

    const meta = doc.createElementNS(HTML_NS, "div");
    meta.id = "homura-ram-card-meta";
    meta.hidden = true;

    const hint = doc.createElementNS(HTML_NS, "div");
    hint.id = "homura-ram-card-hint";

    card.append(head, grid, meta, hint);
    panel.appendChild(card);

    const popupSet = doc.getElementById("mainPopupSet") || doc.documentElement;
    popupSet.appendChild(panel);

    // Strip Gecko default XUL panel shadow-DOM frame margin/backdrop so only #homura-ram-hover-card renders
    const stripShadowFrame = () => {
      const slot = panel.shadowRoot?.querySelector?.('[part="content"], .panel-arrowcontent');
      if (slot) {
        slot.style.setProperty("margin", "0px", "important");
        slot.style.setProperty("padding", "0px", "important");
        slot.style.setProperty("background", "transparent", "important");
        slot.style.setProperty("border", "none", "important");
        slot.style.setProperty("box-shadow", "none", "important");
      }
    };
    stripShadowFrame();
    panel.addEventListener("popupshowing", stripShadowFrame);
    return panel;
  }

  _showHoverCard(tab, badge) {
    const doc = this.win.document;
    const panel = this._ensureHoverCard();
    const card = doc.getElementById("homura-ram-hover-card");
    const info = badge?._homuraInfo || {
      bytes: 0,
      label: "0M",
      heat: "cool",
      thermalState: "ember",
      shared: false,
      sharedCount: 1,
      processBytes: 0,
      breakdown: { dom: 0, js: 0, media: 0 },
    };

    const explicitTotal = formatMemoryLabel(info.bytes, "explicit", info.shared);
    const heatLabel = HEAT_TITLES[info.heat] || "Cool";
    const shielded = Boolean(badge?._homuraShielded || tab?.hasAttribute?.("homura-shielded"));

    panel.setAttribute("data-heat", info.heat);
    card?.setAttribute("data-heat", info.heat);
    const titleEl = doc.getElementById("homura-ram-card-title");
    const stateEl = doc.getElementById("homura-ram-card-state");
    const domEl = doc.getElementById("homura-ram-card-dom");
    const jsEl = doc.getElementById("homura-ram-card-js");
    const mediaEl = doc.getElementById("homura-ram-card-media");
    const metaEl = doc.getElementById("homura-ram-card-meta");
    const hintEl = doc.getElementById("homura-ram-card-hint");

    if (titleEl) titleEl.textContent = `${explicitTotal} · ${heatLabel}`;
    if (stateEl) stateEl.textContent = String(info.thermalState || "ember").toUpperCase();
    if (domEl) domEl.textContent = formatMemoryLabel(info.breakdown?.dom || 0, "explicit");
    if (jsEl) jsEl.textContent = formatMemoryLabel(info.breakdown?.js || 0, "explicit");
    if (mediaEl) mediaEl.textContent = formatMemoryLabel(info.breakdown?.media || 0, "explicit");

    if (metaEl) {
      const notes = [];
      if (info.shared) {
        notes.push(`Shared process (${info.sharedCount} tabs · ${formatMemoryLabel(info.processBytes, "explicit")})`);
      }
      if (shielded) {
        notes.push("Streaming Shield active");
      }
      metaEl.textContent = notes.join(" • ");
      metaEl.hidden = notes.length === 0;
    }

    if (hintEl) {
      hintEl.textContent =
        info.thermalState === "ash"
          ? "Tab is sleeping at 0 MB — click flame to wake"
          : "Click flame to sleep tab (0 MB)";
    }

    if (panel.state !== "open" && panel.state !== "showing") {
      try {
        panel.openPopup(badge, "bottomcenter topcenter", 0, 4, false, false);
      } catch {
        // Fallback when running outside full XUL popup manager
      }
    }
  }

  _hideHoverCard() {
    const panel = this.win.document.getElementById("homura-ram-hover-panel");
    try {
      panel?.hidePopup?.();
    } catch {
      // ignore
    }
  }

  _suppressTabPreview(tab) {
    const doc = this.win.document;
    const tc = this.win.gBrowser?.tabContainer;
    try {
      tc?.previewPanel?.deactivate?.(tab, { force: true });
    } catch {
      // ignore if panel not instantiated
    }
    doc.getElementById("tab-preview-panel")?.hidePopup?.();
    doc.getElementById("tabbrowser-tab-tooltip")?.hidePopup?.();
  }

  _buildFlameSvg(doc) {
    const svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "homura-tab-ram-flame");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");

    const outer = doc.createElementNS(SVG_NS, "path");
    outer.setAttribute("class", "homura-flame-outer");
    outer.setAttribute(
      "d",
      "M12.2 2.2C10.5 5.4 6.2 8.4 6.2 13.5C6.2 17.6 8.8 20.8 12 21.4C15.2 20.8 17.8 17.6 17.8 13.5C17.8 10.6 16.2 8.1 14.8 6.4C14.7 8.3 13.5 9.6 12.2 9.9C13.1 7.7 12.9 4.7 12.2 2.2Z"
    );

    const core = doc.createElementNS(SVG_NS, "path");
    core.setAttribute("class", "homura-flame-core");
    core.setAttribute(
      "d",
      "M12 12.2C10.4 13.9 9.6 15.6 9.6 17.2C9.6 19.1 10.7 20.4 12 20.7C13.3 20.4 14.4 19.1 14.4 17.2C14.4 15.6 13.6 13.9 12 12.2Z"
    );

    svg.append(outer, core);
    return svg;
  }

  ensureBadge(tab) {
    let badge = tab.querySelector(".homura-tab-ram-badge");
    if (badge) return badge;

    const doc = this.win.document;
    badge = doc.createElementNS(HTML_NS, "button");
    badge.className = "homura-tab-ram-badge";
    badge.setAttribute("type", "button");
    badge.setAttribute("data-heat", "cool");
    badge.setAttribute("data-thermal", "ember");
    badge.setAttribute("data-display", this.displayMode);

    const labelEl = doc.createElementNS(HTML_NS, "span");
    labelEl.className = "homura-tab-ram-text";
    labelEl.textContent = "—";
    badge.append(this._buildFlameSvg(doc), labelEl);

    badge.addEventListener("mouseenter", () => {
      this._hoveredTab = tab;
      this._hoveredBadge = badge;
      tab._homuraRamHover = true;
      this._suppressTabPreview(tab);
      this._showHoverCard(tab, badge);
    });

    badge.addEventListener("mouseleave", (ev) => {
      tab._homuraRamHover = false;
      if (this._hoveredBadge === badge) {
        this._hoveredBadge = null;
        this._hoveredTab = null;
        this._hideHoverCard();
      }
      const nextTarget = ev.relatedTarget;
      const tc = this.win.gBrowser?.tabContainer;
      if (nextTarget && tab.contains(nextTarget) && !nextTarget.closest?.(".tab-close-button")) {
        if (tc?._showTabHoverPreview) {
          try {
            tc.ensureTabPreviewPanelLoaded?.();
            tc.previewPanel?.activate?.(tab);
          } catch {
            // ignore
          }
        }
      }
    });

    badge.addEventListener("click", (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      this.thermalEngine.toggleSleepTab(tab);
    });

    badge.addEventListener("auxclick", (ev) => {
      if (ev.button === 1) {
        ev.stopPropagation();
        ev.preventDefault();
        this.thermalEngine.toggleSleepTab(tab);
      }
    });

    const content = tab.querySelector(".tab-content") || tab;
    const closeBtn = content.querySelector(".tab-close-button");
    if (closeBtn) {
      content.insertBefore(badge, closeBtn);
    } else {
      content.appendChild(badge);
    }
    return badge;
  }

  setDisplayMode(mode) {
    this.displayMode = normalizeRamBadgeDisplayMode(mode);
    const gBrowser = this.win.gBrowser;
    if (!gBrowser) return;
    for (const tab of gBrowser.tabs) {
      const badge = tab.querySelector(".homura-tab-ram-badge");
      if (badge) badge.setAttribute("data-display", this.displayMode);
    }
  }

  setAllVisible(visible) {
    const gBrowser = this.win.gBrowser;
    if (!gBrowser) return;
    for (const tab of gBrowser.tabs) {
      const badge = tab.querySelector(".homura-tab-ram-badge");
      if (badge) badge.hidden = !visible;
    }
    if (!visible) this._hideHoverCard();
  }

  applySnapshot(snapshot) {
    if (!snapshot) return;
    this.displayMode = readDisplayModePref();
    for (const [tab, info] of snapshot.perTab.entries()) {
      const badge = this.ensureBadge(tab);
      badge.hidden = false;
      badge.removeAttribute("title");
      badge.setAttribute("data-heat", info.heat);
      badge.setAttribute("data-thermal", info.thermalState);
      badge.setAttribute("data-display", this.displayMode);
      const shielded = tab.hasAttribute("homura-shielded");
      badge.setAttribute("data-shielded", shielded ? "true" : "false");
      badge._homuraInfo = info;
      badge._homuraShielded = shielded;

      const textEl = badge.querySelector(".homura-tab-ram-text");
      if (textEl) textEl.textContent = info.label;
      tab.setAttribute("homura-bytes", String(info.bytes));

      const domTxt = formatMemoryLabel(info.breakdown.dom, "explicit");
      const jsTxt = formatMemoryLabel(info.breakdown.js, "explicit");
      const mediaTxt = formatMemoryLabel(info.breakdown.media, "explicit");
      const sharedNote = info.shared
        ? ` | Shared process (${info.sharedCount} tabs, ${formatMemoryLabel(info.processBytes, "explicit")})`
        : "";
      const shieldNote = shielded ? " | Streaming Shield Active" : "";
      const summary = `RAM: ${info.label} (${info.thermalState.toUpperCase()}) | DOM ${domTxt} • JS ${jsTxt} • Media ${mediaTxt}${sharedNote}${shieldNote}`;
      badge.setAttribute("aria-label", `Tab memory ${info.label}. ${summary}`);

      if (this._hoveredBadge === badge) {
        this._showHoverCard(tab, badge);
      }
    }

    const totalEl = this.win.document.getElementById("homura-total-ram-value");
    const ramChip = this.win.document.getElementById("homura-ram-chip");
    if (totalEl) {
      if (totalEl.hasAttribute?.("value")) {
        totalEl.removeAttribute("value");
      }
      totalEl.textContent = snapshot.totalLabel;
      const totalMb = (Number(snapshot.totalBytes) || 0) / (1024 * 1024);
      const totalHeat = totalMb >= 4096 ? "hot" : totalMb >= 2048 ? "warm" : "cool";
      totalEl.setAttribute("data-heat", totalHeat);
      if (ramChip) {
        ramChip.setAttribute("data-heat", totalHeat);
        ramChip.title = `Total Browser RAM: ${snapshot.totalLabel} (${totalHeat.toUpperCase()}) — click to free idle tab memory`;
        ramChip.setAttribute("aria-label", `Total browser RAM ${snapshot.totalLabel}. Click to extinguish idle tabs`);
      }
    }
  }
}
