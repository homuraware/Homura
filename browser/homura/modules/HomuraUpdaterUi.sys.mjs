/**
 * HomuraUpdaterUi.sys.mjs — Chrome prompts for GitHub push updates:
 *  - Mandatory Security Update Modal + persistent Top Security Strip
 *  - Non-security Feature Update 1-click toast banner
 *  - Post-restart "Updated to Homura X.Y.Z" confirmation toast
 */

import { HomuraUpdater } from "resource://homura/HomuraUpdater.sys.mjs";
import { ThemeForge } from "resource://homura/ThemeForge.sys.mjs";
import {
  formatBytesCompact,
  HOMURA_VERSION,
  parseReleaseNotesItems,
} from "resource://homura/shared/updater-core.mjs";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
let ACTIVE_SECURITY_UPDATE_PROMISE = null;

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

export function showMandatorySecurityModal(win, releaseInfo, opts = {}) {
  const doc = win?.document;
  if (!doc || !releaseInfo?.updateAvailable) return null;

  const autoEnforce = opts.autoEnforce !== false;
  const countdownSecTotal = Math.max(1, Number(opts.countdownSeconds ?? 4));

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
  heading.textContent = "Critical Security Update Required";
  const pill = doc.createElementNS(HTML_NS, "span");
  pill.className = "homura-conflict-name-pill homura-security-pill";
  pill.textContent = `${releaseInfo.currentVersion} -> ${formatPackageBadge(releaseInfo)}`;
  titleBox.append(heading, pill);
  header.append(iconWrap, titleBox);

  const noticeBox = doc.createElementNS(HTML_NS, "div");
  noticeBox.className = "homura-security-countdown";
  noticeBox.textContent =
    "For your security, Homura needs to apply a critical security update and automatically close to restart.";

  const msg = doc.createElementNS(HTML_NS, "p");
  msg.className = "homura-conflict-msg";
  msg.textContent =
    releaseInfo.securityAdvisory ||
    releaseInfo.releaseNotes ||
    "A critical upstream or Homura security patch was released. Your bookmarks, passwords, extensions, and Theme Forge palette remain preserved.";

  const tip = doc.createElementNS(HTML_NS, "div");
  tip.className = "homura-conflict-tip";
  tip.textContent =
    "Packages are SHA-256 verified before extraction. Homura will relaunch automatically right after replacing binary files.";

  const progWrap = doc.createElementNS(HTML_NS, "div");
  progWrap.className = "homura-updater-progress-wrap";
  progWrap.hidden = !autoEnforce;
  const progTrack = doc.createElementNS(HTML_NS, "div");
  progTrack.className = "homura-updater-progress-track";
  const progBar = doc.createElementNS(HTML_NS, "div");
  progBar.className = "homura-updater-progress-fill";
  progBar.style.width = autoEnforce ? "8%" : "0%";
  progTrack.appendChild(progBar);
  const progMsg = doc.createElementNS(HTML_NS, "div");
  progMsg.className = "homura-updater-progress-msg";
  progMsg.textContent = autoEnforce ? "Preparing verified security download..." : "";
  progWrap.append(progTrack, progMsg);

  const actions = doc.createElementNS(HTML_NS, "div");
  actions.className = "homura-conflict-actions";

  const minimizeBtn = doc.createElementNS(HTML_NS, "button");
  minimizeBtn.type = "button";
  minimizeBtn.className = "homura-conflict-sec-btn";
  minimizeBtn.textContent = "Minimize to Top Bar";
  minimizeBtn.disabled = autoEnforce;

  const applyBtn = doc.createElementNS(HTML_NS, "button");
  applyBtn.type = "button";
  applyBtn.id = "homura-security-apply-now-btn";
  applyBtn.className = "homura-conflict-pri-btn homura-security-apply-btn";
  applyBtn.textContent = autoEnforce ? "Applying Security Update..." : "Download & Apply Security Update";
  applyBtn.disabled = autoEnforce;

  let countdownTimer = null;
  let pendingApplyNow = null;

  const clearTimers = () => {
    if (countdownTimer !== null) {
      win.clearInterval(countdownTimer);
      countdownTimer = null;
    }
  };

  const onProgress = (_subj, _topic, data) => {
    try {
      const p = JSON.parse(data || "{}");
      progWrap.hidden = false;
      progBar.style.width = `${Math.max(4, Math.min(100, Number(p.pct || 0)))}%`;
      progMsg.textContent = p.message || "";
      if (p.phase === "error") {
        clearTimers();
        progMsg.classList.add("is-error");
        noticeBox.textContent =
          "Automatic security download could not finish. Retry now or minimize while offline.";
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
    clearTimers();
    try {
      Services.obs.removeObserver(onProgress, "homura-update-progress");
    } catch {
      // Ignore
    }
  };
  win.addEventListener("unload", cleanup, { once: true });

  const startAutoCloseCountdown = (applyFn) => {
    clearTimers();
    pendingApplyNow = applyFn;
    let remaining = countdownSecTotal;
    const renderTick = () => {
      noticeBox.textContent = `For your security, Homura needs to apply this critical security update — closing automatically in ${remaining}s...`;
      applyBtn.disabled = false;
      applyBtn.textContent = `Restart & Update Now (${remaining}s)`;
    };
    progWrap.hidden = false;
    progBar.style.width = "100%";
    progMsg.textContent = "Verified and staged cleanly. Closing browser safely...";
    renderTick();
    countdownTimer = win.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearTimers();
        cleanup();
        pendingApplyNow?.();
        return;
      }
      renderTick();
    }, 1000);
  };

  const beginSecurityInstall = async () => {
    if (pendingApplyNow) {
      cleanup();
      pendingApplyNow();
      return;
    }
    applyBtn.disabled = true;
    minimizeBtn.disabled = true;
    applyBtn.textContent = "Downloading & Verifying...";
    progWrap.hidden = false;
    progBar.style.width = "8%";
    progMsg.classList.remove("is-error");
    progMsg.textContent = "Starting SHA-256 verified security update...";
    noticeBox.textContent =
      "For your security, Homura is installing a critical security update and will restart automatically once verified.";

    if (!ACTIVE_SECURITY_UPDATE_PROMISE) {
      ACTIVE_SECURITY_UPDATE_PROMISE = HomuraUpdater.downloadAndApply({
        releaseInfo,
        deferRestart: true,
      }).finally(() => {
        ACTIVE_SECURITY_UPDATE_PROMISE = null;
      });
    }
    const res = await ACTIVE_SECURITY_UPDATE_PROMISE;
    if (res?.ok && typeof res.applyNow === "function") {
      startAutoCloseCountdown(res.applyNow);
      return;
    }
    clearTimers();
    progMsg.textContent = res?.error || "Security update failed.";
    progMsg.classList.add("is-error");
    noticeBox.textContent =
      "For your security, please retry the mandatory update once connected.";
    applyBtn.disabled = false;
    applyBtn.textContent = "Retry Security Update";
    minimizeBtn.disabled = false;
  };

  minimizeBtn.addEventListener("click", () => {
    cleanup();
    overlay.remove();
    ensureSecurityStrip(win, releaseInfo);
  });

  applyBtn.addEventListener("click", () => {
    beginSecurityInstall();
  });

  actions.append(minimizeBtn, applyBtn);
  card.append(header, noticeBox, msg, tip, progWrap, actions);
  overlay.appendChild(card);
  doc.documentElement.appendChild(overlay);

  if (autoEnforce) {
    beginSecurityInstall();
  }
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

function iconPathsForHighlightTag(tag) {
  const t = String(tag || "").toUpperCase();
  if (t.includes("SEC") || t.includes("PRIV")) {
    return ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", "M9 12l2 2 4-4"];
  }
  if (t.includes("THEME") || t.includes("CHROME") || t.includes("FX") || t.includes("RELEASE")) {
    return ["M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8L12 14.6 7 18.2l1.9-5.8L4 8.8h6.1z"];
  }
  if (t.includes("PERF") || t.includes("THERM") || t.includes("PROGR")) {
    return ["M12 14l4-4", "M3.34 19a10 10 0 1 1 17.32 0"];
  }
  if (t.includes("IMPORT") || t.includes("BACKUP") || t.includes("SYNC")) {
    return ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "M7 10l5 5 5-5", "M12 15V3"];
  }
  return [
    "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z",
  ];
}

export function showWhatsNewModal(win, notice) {
  const doc = win?.document;
  if (!doc || !notice?.version) return null;

  doc.getElementById("homura-whats-new-modal")?.remove();
  doc.getElementById("homura-post-update-toast")?.remove();

  let activeThemeName = "Dark Flames at Night";
  try {
    activeThemeName = ThemeForge.getActiveTheme()?.name || activeThemeName;
  } catch {
    // fallback safely
  }

  const items = parseReleaseNotesItems(notice.releaseNotes, notice.version, {
    security: Boolean(notice.security),
  });
  let selectedIdx = 0;

  const overlay = doc.createElementNS(HTML_NS, "div");
  overlay.id = "homura-whats-new-modal";
  overlay.className = "homura-whatsnew-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", `What's New in Homura ${notice.version}`);

  const sheet = doc.createElementNS(HTML_NS, "div");
  sheet.className = "homura-whatsnew-card homura-whatsnew-sheet";
  sheet.addEventListener("click", (ev) => ev.stopPropagation());

  // Left Welcome-Tour-style Stage Showcase (100% synced with Theme Forge tokens)
  const stage = doc.createElementNS(HTML_NS, "div");
  stage.className = "homura-whatsnew-stage";

  const glowA = doc.createElementNS(HTML_NS, "span");
  glowA.className = "homura-whatsnew-glow-a";
  glowA.setAttribute("aria-hidden", "true");
  const glowB = doc.createElementNS(HTML_NS, "span");
  glowB.className = "homura-whatsnew-glow-b";
  glowB.setAttribute("aria-hidden", "true");
  const accentPill = doc.createElementNS(HTML_NS, "span");
  accentPill.className = "homura-whatsnew-confetti-pill";
  accentPill.setAttribute("aria-hidden", "true");
  const accentDot = doc.createElementNS(HTML_NS, "span");
  accentDot.className = "homura-whatsnew-confetti-dot";
  accentDot.setAttribute("aria-hidden", "true");

  const stageTop = doc.createElementNS(HTML_NS, "div");
  stageTop.className = "homura-whatsnew-stage-top";
  const themeTag = doc.createElementNS(HTML_NS, "span");
  themeTag.className = "homura-whatsnew-theme-pill";
  themeTag.textContent = `Theme: ${activeThemeName}`;
  const counterEl = doc.createElementNS(HTML_NS, "span");
  counterEl.className = "homura-whatsnew-stage-counter";
  stageTop.append(themeTag, counterEl);

  const stageHero = doc.createElementNS(HTML_NS, "div");
  stageHero.className = "homura-whatsnew-stage-hero";
  const stageEmblem = doc.createElementNS(HTML_NS, "div");
  stageEmblem.className = "homura-whatsnew-stage-emblem";
  if (notice.security) stageEmblem.classList.add("is-security");
  const stageBadge = doc.createElementNS(HTML_NS, "span");
  stageBadge.className = "homura-whatsnew-stage-tag";
  const stageTitle = doc.createElementNS(HTML_NS, "h3");
  const stageDesc = doc.createElementNS(HTML_NS, "p");
  stageHero.append(stageEmblem, stageBadge, stageTitle, stageDesc);

  const dotsRow = doc.createElementNS(HTML_NS, "div");
  dotsRow.className = "homura-whatsnew-dots";

  stage.append(glowA, glowB, accentPill, accentDot, stageTop, stageHero, dotsRow);

  // Right Interactive Patch Notes Panel
  const panel = doc.createElementNS(HTML_NS, "div");
  panel.className = "homura-whatsnew-panel";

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
        ? "Release Showcase"
        : "Updated Cleanly";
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
      ? `${notice.title} — bookmarks, passwords, extensions, and Theme Forge palette stay preserved.`
      : "Your bookmarks, passwords, extensions, and Theme Forge palette are ready.";

  titleWrap.append(badgeRow, h2, sub);

  const closeBtn = doc.createElementNS(HTML_NS, "button");
  closeBtn.type = "button";
  closeBtn.className = "homura-whatsnew-close";
  closeBtn.title = "Close (Esc)";
  closeBtn.textContent = "×";

  head.append(iconBox, titleWrap, closeBtn);
  panel.appendChild(head);

  if (notice.security && notice.securityAdvisory) {
    const adv = doc.createElementNS(HTML_NS, "div");
    adv.className = "homura-whatsnew-advisory";
    adv.textContent = notice.securityAdvisory;
    panel.appendChild(adv);
  }

  const list = doc.createElementNS(HTML_NS, "div");
  list.className = "homura-whatsnew-list";

  const rowEls = [];
  const dotEls = [];

  const selectHighlight = (idx) => {
    const count = items.length || 1;
    selectedIdx = ((idx % count) + count) % count;
    const item = items[selectedIdx] || {
      tag: "NEW",
      title: `Homura ${notice.version}`,
      body: "Updated and ready to browse.",
    };
    counterEl.textContent = `${selectedIdx + 1} / ${count}`;
    stageBadge.textContent = item.tag || "UPDATE";
    stageTitle.textContent = item.title;
    stageDesc.textContent = item.body || "Verified and ready to explore inside Homura.";
    stageEmblem.replaceChildren(createSvgIcon(doc, iconPathsForHighlightTag(item.tag)));
    rowEls.forEach((el, i) => el.classList.toggle("is-active", i === selectedIdx));
    dotEls.forEach((el, i) => el.classList.toggle("is-active", i === selectedIdx));
  };

  items.forEach((item, idx) => {
    const row = doc.createElementNS(HTML_NS, "button");
    row.type = "button";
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
    row.addEventListener("click", () => selectHighlight(idx));
    rowEls.push(row);
    list.appendChild(row);

    const dot = doc.createElementNS(HTML_NS, "button");
    dot.type = "button";
    dot.className = "homura-whatsnew-dot";
    dot.setAttribute("aria-label", item.title);
    dot.addEventListener("click", () => selectHighlight(idx));
    dotEls.push(dot);
    dotsRow.appendChild(dot);
  });
  panel.appendChild(list);

  const foot = doc.createElementNS(HTML_NS, "div");
  foot.className = "homura-whatsnew-footer";

  const leftBtns = doc.createElementNS(HTML_NS, "div");
  leftBtns.className = "homura-whatsnew-foot-left";

  const forgeBtn = doc.createElementNS(HTML_NS, "button");
  forgeBtn.type = "button";
  forgeBtn.className = "homura-conflict-sec-btn";
  forgeBtn.textContent = "Theme Forge";
  forgeBtn.addEventListener("click", () => {
    win.openTrustedLinkIn?.("about:addons#themeforge", "tab");
    dismiss();
  });

  const updBtn = doc.createElementNS(HTML_NS, "button");
  updBtn.type = "button";
  updBtn.className = "homura-conflict-sec-btn";
  updBtn.textContent = "Settings";
  updBtn.addEventListener("click", () => {
    win.openTrustedLinkIn?.("about:settings#updates", "tab");
    dismiss();
  });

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

  leftBtns.append(forgeBtn, updBtn, ghBtn);

  const doneBtn = doc.createElementNS(HTML_NS, "button");
  doneBtn.type = "button";
  doneBtn.id = "homura-whats-new-done-btn";
  doneBtn.className = "homura-conflict-pri-btn homura-whatsnew-done-btn";
  doneBtn.textContent = "Got It, Let's Browse";

  foot.append(leftBtns, doneBtn);
  panel.appendChild(foot);

  sheet.append(stage, panel);
  overlay.appendChild(sheet);

  const onKeyDown = (ev) => {
    if (ev.key === "Escape") {
      ev.stopPropagation();
      dismiss();
    } else if (ev.key === "ArrowDown" || ev.key === "ArrowRight") {
      selectHighlight(selectedIdx + 1);
    } else if (ev.key === "ArrowUp" || ev.key === "ArrowLeft") {
      selectHighlight(selectedIdx - 1);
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

  selectHighlight(0);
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
