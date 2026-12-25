/**
 * HomuraUpdaterUi.sys.mjs — Chrome prompts for GitHub push updates:
 *  - Mandatory Security Update Modal + persistent Top Security Strip
 *  - Non-security Feature Update 1-click toast banner
 *  - Post-restart "Updated to Homura X.Y.Z" confirmation toast
 */

import { HomuraUpdater } from "resource://homura/HomuraUpdater.sys.mjs";
import {
  formatBytesCompact,
  HOMURA_VERSION,
  parseReleaseNotesItems,
} from "resource://homura/shared/updater-core.mjs";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";

function createSvgIcon(doc, paths) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

function formatPackageBadge(releaseInfo) {
  const pkg = releaseInfo?.selectedPackage;
  if (!pkg) return `v${releaseInfo?.latestVersion || ""}`;
  const kindLabel = pkg.kind === "hotfix" ? "UI Hotfix" : "Full Release";
  return `${releaseInfo.latestVersion} · ${kindLabel} (${formatBytesCompact(pkg.size)})`;
}

function ensureSecurityStrip(win, releaseInfo) {
  const doc = win?.document;
  if (!doc) return null;
  let strip = doc.getElementById("homura-security-update-strip");
  if (!strip) {
    strip = doc.createElementNS(HTML_NS, "div");
    strip.id = "homura-security-update-strip";
    strip.className = "homura-security-update-strip";
    const toolbox = doc.getElementById("navigator-toolbox");
    const browserBox = doc.getElementById("browser");
    if (toolbox?.parentElement && browserBox) {
      toolbox.parentElement.insertBefore(strip, browserBox);
    } else {
      doc.documentElement.appendChild(strip);
    }
  }
  strip.textContent = "";

  const label = doc.createElementNS(HTML_NS, "span");
  label.className = "homura-security-strip-text";
  label.textContent = `Mandatory Security Update Available (${releaseInfo.latestVersion}) — Click to Download & Apply`;

  const actionBtn = doc.createElementNS(HTML_NS, "button");
  actionBtn.type = "button";
  actionBtn.className = "homura-security-strip-btn";
  actionBtn.textContent = "Install Patch";
  actionBtn.addEventListener("click", () => {
    strip.hidden = true;
    showMandatorySecurityModal(win, releaseInfo);
  });

  strip.append(
    createSvgIcon(doc, ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"]),
    label,
    actionBtn
  );
  strip.hidden = false;
  return strip;
}

export function showMandatorySecurityModal(win, releaseInfo) {
  const doc = win?.document;
  if (!doc || !releaseInfo?.updateAvailable) return null;

  doc.getElementById("homura-security-update-modal")?.remove();
  doc.getElementById("homura-feature-update-banner")?.remove();
  const existingStrip = doc.getElementById("homura-security-update-strip");
  if (existingStrip) existingStrip.hidden = true;

  const overlay = doc.createElementNS(HTML_NS, "div");
  overlay.id = "homura-security-update-modal";
  overlay.className = "homura-conflict-overlay homura-security-modal-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");

  const card = doc.createElementNS(HTML_NS, "div");
  card.className = "homura-conflict-card homura-security-modal-card";

  const header = doc.createElementNS(HTML_NS, "div");
  header.className = "homura-conflict-head";

  const iconWrap = doc.createElementNS(HTML_NS, "div");
  iconWrap.className = "homura-conflict-icon homura-security-modal-icon";
  iconWrap.appendChild(
    createSvgIcon(doc, ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", "M12 8v4", "M12 16h.01"])
  );

  const titleBox = doc.createElementNS(HTML_NS, "div");
  titleBox.className = "homura-conflict-titlebox";
  const heading = doc.createElementNS(HTML_NS, "h3");
  heading.textContent = "Mandatory Security Patch Required";
  const pill = doc.createElementNS(HTML_NS, "span");
  pill.className = "homura-conflict-name-pill homura-security-pill";
  pill.textContent = `${releaseInfo.currentVersion} -> ${formatPackageBadge(releaseInfo)}`;
  titleBox.append(heading, pill);
  header.append(iconWrap, titleBox);

  const msg = doc.createElementNS(HTML_NS, "p");
  msg.className = "homura-conflict-msg";
  msg.textContent =
    releaseInfo.securityAdvisory ||
    releaseInfo.releaseNotes ||
    "A critical security patch was published to GitHub for Homura. Security updates are mandatory to keep your browser protected.";

  const tip = doc.createElementNS(HTML_NS, "div");
  tip.className = "homura-conflict-tip";
  tip.textContent =
    "Packages are SHA-256 verified before extraction. Your bookmarks, passwords, extensions, and Theme Forge settings stay untouched.";

  const progWrap = doc.createElementNS(HTML_NS, "div");
  progWrap.className = "homura-updater-progress-wrap";
  progWrap.hidden = true;
  const progTrack = doc.createElementNS(HTML_NS, "div");
  progTrack.className = "homura-updater-progress-track";
  const progBar = doc.createElementNS(HTML_NS, "div");
  progBar.className = "homura-updater-progress-fill";
  progTrack.appendChild(progBar);
  const progMsg = doc.createElementNS(HTML_NS, "div");
  progMsg.className = "homura-updater-progress-msg";
  progWrap.append(progTrack, progMsg);

  const actions = doc.createElementNS(HTML_NS, "div");
  actions.className = "homura-conflict-actions";

  const minimizeBtn = doc.createElementNS(HTML_NS, "button");
  minimizeBtn.type = "button";
  minimizeBtn.className = "homura-conflict-sec-btn";
  minimizeBtn.textContent = "Minimize to Top Bar";

  const applyBtn = doc.createElementNS(HTML_NS, "button");
  applyBtn.type = "button";
  applyBtn.className = "homura-conflict-pri-btn homura-security-apply-btn";
  applyBtn.textContent = "Download & Apply Security Update";

  const onProgress = (_subj, _topic, data) => {
    try {
      const p = JSON.parse(data || "{}");
      progWrap.hidden = false;
      progBar.style.width = `${Math.max(4, Math.min(100, Number(p.pct || 0)))}%`;
      progMsg.textContent = p.message || "";
      if (p.phase === "error") {
        progMsg.classList.add("is-error");
        applyBtn.disabled = false;
        applyBtn.textContent = "Retry Security Update";
        minimizeBtn.disabled = false;
      } else {
        progMsg.classList.remove("is-error");
      }
    } catch {
      // Ignore parse errors
    }
  };
  Services.obs.addObserver(onProgress, "homura-update-progress");

  const cleanup = () => {
    try {
      Services.obs.removeObserver(onProgress, "homura-update-progress");
    } catch {
      // Ignore
    }
  };
  win.addEventListener("unload", cleanup, { once: true });

  minimizeBtn.addEventListener("click", () => {
    cleanup();
    overlay.remove();
    ensureSecurityStrip(win, releaseInfo);
  });

  applyBtn.addEventListener("click", async () => {
    applyBtn.disabled = true;
    minimizeBtn.disabled = true;
    applyBtn.textContent = "Installing Update...";
    progWrap.hidden = false;
    progBar.style.width = "6%";
    progMsg.textContent = "Starting verified download...";
    const res = await HomuraUpdater.downloadAndApply({ releaseInfo });
    if (!res?.ok && res?.error) {
      progMsg.textContent = res.error;
      progMsg.classList.add("is-error");
      applyBtn.disabled = false;
      applyBtn.textContent = "Retry Security Update";
      minimizeBtn.disabled = false;
    }
  });

  actions.append(minimizeBtn, applyBtn);
  card.append(header, msg, tip, progWrap, actions);
  overlay.appendChild(card);
  doc.documentElement.appendChild(overlay);
  return overlay;
}

export function showFeatureUpdateBanner(win, releaseInfo) {
  const doc = win?.document;
  if (!doc || !releaseInfo?.updateAvailable || releaseInfo.mandatorySecurity) return null;
  if (doc.getElementById("homura-security-update-modal")) return null;

  doc.getElementById("homura-feature-update-banner")?.remove();

  const card = doc.createElementNS(HTML_NS, "div");
  card.id = "homura-feature-update-banner";
  card.className = "homura-floating-card homura-update-toast";

  const head = doc.createElementNS(HTML_NS, "div");
  head.className = "homura-update-toast-head";
  const badge = doc.createElementNS(HTML_NS, "span");
  badge.className = "homura-update-toast-pill";
  badge.textContent = releaseInfo.selectedPackage?.kind === "hotfix" ? "UI Hotfix" : "Update Ready";
  const title = doc.createElementNS(HTML_NS, "strong");
  title.textContent = `Homura ${releaseInfo.latestVersion} Ready`;
  head.append(badge, title);

  const summary = doc.createElementNS(HTML_NS, "p");
  summary.className = "homura-update-toast-msg";
  const firstNote = String(releaseInfo.releaseNotes || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^#+\s*/, "").trim())
    .find(Boolean);
  summary.textContent = firstNote || `Includes ${formatPackageBadge(releaseInfo)}.`;

  const progWrap = doc.createElementNS(HTML_NS, "div");
  progWrap.className = "homura-updater-progress-wrap";
  progWrap.hidden = true;
  const progTrack = doc.createElementNS(HTML_NS, "div");
  progTrack.className = "homura-updater-progress-track";
  const progBar = doc.createElementNS(HTML_NS, "div");
  progBar.className = "homura-updater-progress-fill";
  progTrack.appendChild(progBar);
  const progMsg = doc.createElementNS(HTML_NS, "div");
  progMsg.className = "homura-updater-progress-msg";
  progWrap.append(progTrack, progMsg);

  const actions = doc.createElementNS(HTML_NS, "div");
  actions.className = "homura-update-toast-actions";

  const laterBtn = doc.createElementNS(HTML_NS, "button");
  laterBtn.type = "button";
  laterBtn.className = "homura-conflict-sec-btn";
  laterBtn.textContent = "Later";

  const installBtn = doc.createElementNS(HTML_NS, "button");
  installBtn.type = "button";
  installBtn.className = "homura-conflict-pri-btn";
  installBtn.textContent = releaseInfo.selectedPackage
    ? `Update & Restart (${formatBytesCompact(releaseInfo.selectedPackage.size)})`
    : "View Release";

  const onProgress = (_subj, _topic, data) => {
    try {
      const p = JSON.parse(data || "{}");
      progWrap.hidden = false;
      progBar.style.width = `${Math.max(4, Math.min(100, Number(p.pct || 0)))}%`;
      progMsg.textContent = p.message || "";
      if (p.phase === "error") {
        progMsg.classList.add("is-error");
        installBtn.disabled = false;
        installBtn.textContent = "Retry Update";
        laterBtn.disabled = false;
      }
    } catch {
      // Ignore
    }
  };
  Services.obs.addObserver(onProgress, "homura-update-progress");

  const cleanup = () => {
    try {
      Services.obs.removeObserver(onProgress, "homura-update-progress");
    } catch {
      // Ignore
    }
  };
  win.addEventListener("unload", cleanup, { once: true });

  laterBtn.addEventListener("click", () => {
    cleanup();
    HomuraUpdater.dismissFeatureVersion(releaseInfo.latestVersion);
    card.remove();
  });

  installBtn.addEventListener("click", async () => {
    if (!releaseInfo.selectedPackage && releaseInfo.downloadUrl) {
      win.openTrustedLinkIn?.(releaseInfo.downloadUrl, "tab");
      return;
    }
    installBtn.disabled = true;
    laterBtn.disabled = true;
    installBtn.textContent = "Downloading...";
    progWrap.hidden = false;
    const res = await HomuraUpdater.downloadAndApply({ releaseInfo });
    if (!res?.ok && res?.error) {
      progMsg.textContent = res.error;
      progMsg.classList.add("is-error");
      installBtn.disabled = false;
      installBtn.textContent = "Retry Update";
      laterBtn.disabled = false;
    }
  });

  actions.append(laterBtn, installBtn);
  card.append(head, summary, progWrap, actions);
  doc.documentElement.appendChild(card);
  return card;
}

export function showWhatsNewModal(win, notice) {
  const doc = win?.document;
  if (!doc || !notice?.version) return null;

  doc.getElementById("homura-whats-new-modal")?.remove();
  doc.getElementById("homura-post-update-toast")?.remove();

  const overlay = doc.createElementNS(HTML_NS, "div");
  overlay.id = "homura-whats-new-modal";
  overlay.className = "homura-whatsnew-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", `What's New in Homura ${notice.version}`);

  const card = doc.createElementNS(HTML_NS, "div");
  card.className = "homura-whatsnew-card";
  card.addEventListener("click", (ev) => ev.stopPropagation());

  const head = doc.createElementNS(HTML_NS, "div");
  head.className = "homura-whatsnew-head";

  const iconBox = doc.createElementNS(HTML_NS, "div");
  iconBox.className = "homura-whatsnew-icon";
  if (notice.security) iconBox.classList.add("is-security");
  iconBox.appendChild(
    createSvgIcon(doc, [
      "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z",
    ])
  );

  const titleWrap = doc.createElementNS(HTML_NS, "div");
  titleWrap.className = "homura-whatsnew-titlewrap";

  const badgeRow = doc.createElementNS(HTML_NS, "div");
  badgeRow.className = "homura-whatsnew-badges";
  const badge = doc.createElementNS(HTML_NS, "span");
  badge.className = notice.security
    ? "homura-update-toast-pill homura-security-pill"
    : "homura-update-toast-pill";
  badge.textContent = notice.security
    ? "Security Patch Applied"
    : notice.mode === "hotfix"
      ? "UI Hotfix Applied"
      : notice.mode === "whats-new"
        ? "Release Highlights"
        : "Updated cleanly";
  badgeRow.appendChild(badge);

  if (notice.previousVersion && notice.previousVersion !== notice.version) {
    const verDelta = doc.createElementNS(HTML_NS, "span");
    verDelta.className = "homura-whatsnew-ver-delta";
    verDelta.textContent = `${notice.previousVersion} → ${notice.version}`;
    badgeRow.appendChild(verDelta);
  }

  const h2 = doc.createElementNS(HTML_NS, "h2");
  h2.textContent = `What's New in Homura ${notice.version}`;

  const sub = doc.createElementNS(HTML_NS, "p");
  sub.className = "homura-whatsnew-sub";
  sub.textContent =
    notice.title && !/^homura\s+v?/i.test(notice.title)
      ? `${notice.title} — bookmarks, extensions, and Theme Forge settings stay untouched.`
      : "Your profile, extensions, passwords, and Theme Forge palette are ready.";

  titleWrap.append(badgeRow, h2, sub);

  const closeBtn = doc.createElementNS(HTML_NS, "button");
  closeBtn.type = "button";
  closeBtn.className = "homura-whatsnew-close";
  closeBtn.title = "Close (Esc)";
  closeBtn.textContent = "×";

  head.append(iconBox, titleWrap, closeBtn);
  card.appendChild(head);

  if (notice.security && notice.securityAdvisory) {
    const adv = doc.createElementNS(HTML_NS, "div");
    adv.className = "homura-whatsnew-advisory";
    adv.textContent = notice.securityAdvisory;
    card.appendChild(adv);
  }

  const list = doc.createElementNS(HTML_NS, "div");
  list.className = "homura-whatsnew-list";
  const items = parseReleaseNotesItems(notice.releaseNotes, notice.version, {
    security: Boolean(notice.security),
  });
  for (const item of items) {
    const row = doc.createElementNS(HTML_NS, "div");
    row.className = "homura-whatsnew-item";

    const itemHead = doc.createElementNS(HTML_NS, "div");
    itemHead.className = "homura-whatsnew-item-head";
    const tag = doc.createElementNS(HTML_NS, "span");
    tag.className = "homura-whatsnew-tag";
    tag.textContent = item.tag || "NEW";
    const itemTitle = doc.createElementNS(HTML_NS, "strong");
    itemTitle.textContent = item.title;
    itemHead.append(tag, itemTitle);
    row.appendChild(itemHead);

    if (item.body) {
      const p = doc.createElementNS(HTML_NS, "p");
      p.textContent = item.body;
      row.appendChild(p);
    }
    list.appendChild(row);
  }
  card.appendChild(list);

  const foot = doc.createElementNS(HTML_NS, "div");
  foot.className = "homura-whatsnew-footer";

  const leftBtns = doc.createElementNS(HTML_NS, "div");
  leftBtns.className = "homura-whatsnew-foot-left";
  const ghBtn = doc.createElementNS(HTML_NS, "button");
  ghBtn.type = "button";
  ghBtn.className = "homura-conflict-sec-btn";
  ghBtn.textContent = "GitHub Notes";
  ghBtn.addEventListener("click", () => {
    const url =
      notice.htmlUrl ||
      `https://github.com/homuraware/Homura/releases/tag/v${notice.version || HOMURA_VERSION}`;
    win.openTrustedLinkIn?.(url, "tab");
    dismiss();
  });
  const updBtn = doc.createElementNS(HTML_NS, "button");
  updBtn.type = "button";
  updBtn.className = "homura-conflict-sec-btn";
  updBtn.textContent = "Update Settings";
  updBtn.addEventListener("click", () => {
    win.openTrustedLinkIn?.("about:settings#updates", "tab");
    dismiss();
  });
  leftBtns.append(ghBtn, updBtn);

  const doneBtn = doc.createElementNS(HTML_NS, "button");
  doneBtn.type = "button";
  doneBtn.id = "homura-whats-new-done-btn";
  doneBtn.className = "homura-conflict-pri-btn";
  doneBtn.textContent = "Got It, Let's Browse";

  foot.append(leftBtns, doneBtn);
  card.appendChild(foot);
  overlay.appendChild(card);

  const onKeyDown = (ev) => {
    if (ev.key === "Escape") {
      ev.stopPropagation();
      dismiss();
    }
  };
  const dismiss = () => {
    win.removeEventListener("keydown", onKeyDown, true);
    overlay.remove();
  };

  overlay.addEventListener("click", dismiss);
  closeBtn.addEventListener("click", dismiss);
  doneBtn.addEventListener("click", dismiss);
  win.addEventListener("keydown", onKeyDown, true);
  win.addEventListener("unload", () => win.removeEventListener("keydown", onKeyDown, true), { once: true });

  doc.documentElement.appendChild(overlay);
  return overlay;
}

export function initWindowUpdaterUi(win) {
  if (!win || win.__homuraUpdaterUiBound) return;
  win.__homuraUpdaterUiBound = true;

  const onStateUpdate = (_subj, _topic, data) => {
    try {
      const result = JSON.parse(data || "{}");
      if (!result?.updateAvailable) return;
      if (result.mandatorySecurity) {
        showMandatorySecurityModal(win, result);
      } else if (!HomuraUpdater.isFeatureVersionDismissed(result.latestVersion)) {
        showFeatureUpdateBanner(win, result);
      }
    } catch {
      // Ignore
    }
  };
  const onShowWhatsNew = () => {
    if (win.closed) return;
    if (Services.wm.getMostRecentWindow("navigator:browser") === win) {
      showWhatsNewModal(win, HomuraUpdater.getWhatsNewPayload());
    }
  };
  Services.obs.addObserver(onStateUpdate, "homura-updater-state");
  Services.obs.addObserver(onShowWhatsNew, "homura-show-whats-new");
  win.addEventListener(
    "unload",
    () => {
      try {
        Services.obs.removeObserver(onStateUpdate, "homura-updater-state");
        Services.obs.removeObserver(onShowWhatsNew, "homura-show-whats-new");
      } catch {
        // Ignore
      }
    },
    { once: true }
  );

  // Show on-theme What's New & Patch Notes popup right after updating
  HomuraUpdater.consumeLastUpdateNotice().then((notice) => {
    if (notice && !win.closed) {
      win.setTimeout(() => {
        if (!win.closed) {
          showWhatsNewModal(win, notice);
        }
      }, 420);
    }
  });

  // Perform single startup GitHub Releases check after initial UI settles
  const mode = HomuraUpdater.getMode();
  if (mode === "security_auto") {
    win.setTimeout(async () => {
      if (win.closed) return;
      const res = await HomuraUpdater.checkNow({ trigger: "startup" });
      if (win.closed || !res?.updateAvailable) return;
      if (res.mandatorySecurity) {
        showMandatorySecurityModal(win, res);
      } else if (!HomuraUpdater.isFeatureVersionDismissed(res.latestVersion)) {
        showFeatureUpdateBanner(win, res);
      }
    }, 5000);
  }
}
