/**
 * HomuraVideoGrabber.sys.mjs — Opt-in best-quality MP4 video downloader for
 * YouTube and allowlisted social platforms only. Blocks movie, TV, and DRM sites.
 */

import {
  buildYtDlpCommandArgs,
  deriveDisplayFilenameFromPath,
  isAllowedSocialVideoUrl,
  parseYtDlpOutputLine,
} from "resource://homura/shared/video-grabber-core.mjs";
import { upsertExternalDownload } from "resource://homura/WorkspaceAndTools.sys.mjs";

const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");

const PREF_ENABLED = "homura.videoGrabber.enabled";
const PREF_QUALITY = "homura.videoGrabber.quality";

const YTDLP_RELEASE_URL = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe";
const FFMPEG_ZIP_URL =
  "https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip";

const XHTML_NS = "http://www.w3.org/1999/xhtml";

function ensureToastBox(win) {
  const doc = win?.document;
  if (!doc) return null;
  let box = doc.getElementById("homura-video-grabber-toast");
  if (box) return box;

  box = doc.createElementNS(XHTML_NS, "div");
  box.id = "homura-video-grabber-toast";
  box.style.cssText = [
    "position: fixed",
    "right: 18px",
    "bottom: 20px",
    "z-index: 2147483640",
    "min-width: 280px",
    "max-width: 390px",
    "padding: 12px 14px",
    "border-radius: 12px",
    "background-color: var(--homura-bg-surface, rgba(20, 17, 29, 0.96))",
    "background-image: linear-gradient(155deg, color-mix(in srgb, var(--homura-bg-surface, #17151c) 58%, transparent), color-mix(in srgb, var(--homura-bg-void, #0d0b14) 72%, transparent)), var(--homura-menu-bg-compact, none)",
    "background-size: cover",
    "background-position: center",
    "backdrop-filter: blur(12px)",
    "color: var(--homura-text-primary, #f3f1f6)",
    "border: 1px solid var(--homura-flame-primary, #ea582a)",
    "box-shadow: 0 12px 28px rgba(0, 0, 0, 0.52)",
    "font: 12.5px/1.45 'Segoe UI', system-ui, sans-serif",
    "display: none",
  ].join("; ");

  const titleEl = doc.createElementNS(XHTML_NS, "div");
  titleEl.id = "homura-vg-title";
  titleEl.style.cssText = "font-weight: 700; margin-bottom: 4px; color: var(--homura-flame-secondary, #fb923c);";

  const msgEl = doc.createElementNS(XHTML_NS, "div");
  msgEl.id = "homura-vg-msg";
  msgEl.style.cssText = "opacity: 0.92; word-break: break-word;";

  const actionRow = doc.createElementNS(XHTML_NS, "div");
  actionRow.id = "homura-vg-actions";
  actionRow.style.cssText = "display: flex; gap: 8px; margin-top: 9px; flex-wrap: wrap;";

  box.append(titleEl, msgEl, actionRow);
  (doc.documentElement || doc.body)?.appendChild(box);
  return box;
}

function showGrabberToast(win, { title, message, actions = [], autoHideMs = 0 } = {}) {
  const doc = win?.document;
  if (!doc) return;
  const box = ensureToastBox(win);
  if (!box) return;

  if (box._hideTimer) {
    win.clearTimeout(box._hideTimer);
    box._hideTimer = null;
  }

  box.querySelector("#homura-vg-title").textContent = title || "Homura Video Grabber";
  box.querySelector("#homura-vg-msg").textContent = message || "";
  const row = box.querySelector("#homura-vg-actions");
  row.textContent = "";

  for (const act of actions) {
    const btn = doc.createElementNS(XHTML_NS, "button");
    btn.type = "button";
    btn.textContent = act.label;
    btn.style.cssText = act.primary
      ? "padding: 5px 11px; border-radius: 8px; border: 0; cursor: pointer; font-weight: 600; font-size: 11.5px; color: #fff; background: var(--homura-flame-primary, #ea582a);"
      : "padding: 5px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.22); cursor: pointer; font-size: 11.5px; color: inherit; background: rgba(255,255,255,0.08);";
    btn.addEventListener("click", () => {
      try {
        act.onClick?.();
      } catch (err) {
        console.error("HomuraVideoGrabber toast action failed:", err);
      }
    });
    row.appendChild(btn);
  }

  const dismiss = doc.createElementNS(XHTML_NS, "button");
  dismiss.type = "button";
  dismiss.textContent = "Close";
  dismiss.style.cssText =
    "padding: 5px 9px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.14); cursor: pointer; font-size: 11.5px; color: inherit; background: transparent; margin-left: auto;";
  dismiss.addEventListener("click", () => {
    box.style.display = "none";
  });
  row.appendChild(dismiss);

  box.style.display = "block";
  if (autoHideMs > 0) {
    box._hideTimer = win.setTimeout(() => {
      box.style.display = "none";
    }, autoHideMs);
  }
}

function getLocalToolsDirPath() {
  return PathUtils.join(PathUtils.profileDir, "homura-tools");
}

function getBundledToolsDirPath() {
  try {
    const appDir = Services.dirsvc.get("CurProcD", Ci.nsIFile).path;
    return PathUtils.join(appDir, "tools");
  } catch {
    return "";
  }
}

async function resolveExecutable(name, extraDirs = []) {
  const exeName = Services.appinfo.OS === "WINNT" ? `${name}.exe` : name;
  for (const dir of extraDirs) {
    if (!dir) continue;
    const candidate = PathUtils.join(dir, exeName);
    try {
      if (await IOUtils.exists(candidate)) return candidate;
    } catch {
      // ignore
    }
  }
  try {
    return await Subprocess.pathSearch(exeName);
  } catch {
    return "";
  }
}

export const HomuraVideoGrabber = {
  _installingTools: false,

  isEnabled() {
    return Services.prefs.getBoolPref(PREF_ENABLED, true);
  },

  getQuality() {
    return Services.prefs.getStringPref(PREF_QUALITY, "best");
  },

  async getToolsStatus() {
    const localDir = getLocalToolsDirPath();
    const bundledDir = getBundledToolsDirPath();
    const ytDlpPath = await resolveExecutable("yt-dlp", [localDir, bundledDir]);
    const ffmpegPath = await resolveExecutable("ffmpeg", [localDir, bundledDir]);
    return {
      enabled: this.isEnabled(),
      quality: this.getQuality(),
      toolsDir: localDir,
      hasYtDlp: Boolean(ytDlpPath),
      hasFfmpeg: Boolean(ffmpegPath),
      ytDlpPath,
      ffmpegPath,
      installing: this._installingTools,
    };
  },

  async installTools(win = null) {
    if (this._installingTools) {
      return { ok: false, error: "Tool installation is already running." };
    }
    this._installingTools = true;
    const localDir = getLocalToolsDirPath();

    try {
      await IOUtils.makeDirectory(localDir, { ignoreExisting: true, createAncestors: true });

      if (win) {
        showGrabberToast(win, {
          title: "Setting Up Homura Video Tools",
          message: "Downloading official yt-dlp (1/2) into your local homura-tools folder...",
        });
      }

      const ytResp = await fetch(YTDLP_RELEASE_URL);
      if (!ytResp.ok) throw new Error(`yt-dlp download failed: HTTP ${ytResp.status}`);
      const ytBytes = new Uint8Array(await ytResp.arrayBuffer());
      const ytDest = PathUtils.join(localDir, "yt-dlp.exe");
      await IOUtils.write(ytDest, ytBytes);

      if (win) {
        showGrabberToast(win, {
          title: "Setting Up Homura Video Tools",
          message: "Downloading official FFmpeg essentials (2/2) for 1080p/4K MP4 merging...",
        });
      }

      const ffResp = await fetch(FFMPEG_ZIP_URL);
      if (!ffResp.ok) throw new Error(`FFmpeg download failed: HTTP ${ffResp.status}`);
      const ffBytes = new Uint8Array(await ffResp.arrayBuffer());
      const tempZip = PathUtils.join(localDir, "ffmpeg-download.tmp.zip");
      await IOUtils.write(tempZip, ffBytes);

      const zipFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      zipFile.initWithPath(tempZip);
      const reader = Cc["@mozilla.org/libjar/zip-reader;1"].createInstance(Ci.nsIZipReader);
      reader.open(zipFile);
      try {
        const entries = reader.findEntries("*/bin/ffmpeg.exe");
        let extracted = false;
        while (entries.hasMore()) {
          const entryName = entries.getNext();
          const outFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
          outFile.initWithPath(PathUtils.join(localDir, "ffmpeg.exe"));
          reader.extract(entryName, outFile);
          extracted = true;
          break;
        }
        if (!extracted) {
          throw new Error("Could not find ffmpeg.exe inside FFmpeg archive.");
        }
      } finally {
        reader.close();
        await IOUtils.remove(tempZip, { ignoreAbsent: true });
      }

      const status = await this.getToolsStatus();
      if (win) {
        showGrabberToast(win, {
          title: "Video Grabber Ready",
          message: "yt-dlp + ffmpeg installed. Right-click any YouTube or social video/link to save best MP4!",
          autoHideMs: 5500,
        });
      }
      return { ok: true, ...status };
    } catch (err) {
      if (win) {
        showGrabberToast(win, {
          title: "Video Tool Setup Failed",
          message: String(err?.message || err),
          autoHideMs: 8000,
        });
      }
      return { ok: false, error: String(err?.message || err) };
    } finally {
      this._installingTools = false;
    }
  },

  async downloadVideo(win, rawUrl, options = {}) {
    if (!this.isEnabled()) {
      return { ok: false, error: "Homura Video Grabber is disabled in Settings." };
    }

    const verdict = isAllowedSocialVideoUrl(rawUrl, options);
    if (!verdict.allowed) {
      if (win) {
        showGrabberToast(win, {
          title: "Blocked Site / Unsupported URL",
          message: verdict.reason || "Downloads are restricted strictly to YouTube and social media sites.",
          autoHideMs: 6000,
        });
      }
      return { ok: false, error: verdict.reason };
    }

    const downloadsDir = await Downloads.getPreferredDownloadsDirectory();

    // Fast path for direct non-blob social CDN MP4 streams
    if (verdict.directStream) {
      try {
        const fileName = `homura-${verdict.platform}-${Date.now()}.mp4`;
        const destPath = PathUtils.join(downloadsDir, fileName);
        const list = await Downloads.getList(Downloads.ALL);
        const dl = await Downloads.createDownload({
          source: verdict.cleanUrl,
          target: destPath,
        });
        await list.add(dl);
        dl.start().catch(() => {});
        showGrabberToast(win, {
          title: `Downloading ${verdict.label} Video`,
          message: `Saving ${fileName} to Downloads...`,
          actions: [
            {
              label: "Open Downloads",
              primary: true,
              onClick: () => {
                const dir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
                dir.initWithPath(downloadsDir);
                dir.reveal();
              },
            },
          ],
          autoHideMs: 5500,
        });
        return { ok: true, fileName, platform: verdict.platform };
      } catch (err) {
        return { ok: false, error: String(err) };
      }
    }

    const status = await this.getToolsStatus();
    if (!status.hasYtDlp) {
      if (win) {
        showGrabberToast(win, {
          title: `One-Time Setup Required (${verdict.label})`,
          message:
            "Converting YouTube / Social streams to best-quality MP4 needs yt-dlp + ffmpeg in your local profile.",
          actions: [
            {
              label: "Install Tools & Download Now",
              primary: true,
              onClick: async () => {
                const res = await this.installTools(win);
                if (res.ok) {
                  await this.downloadVideo(win, rawUrl, options);
                }
              },
            },
            {
              label: "Open Settings",
              onClick: () => win.openTrustedLinkIn("about:settings#updates", "tab"),
            },
          ],
        });
      }
      return { ok: false, needsSetup: true };
    }

    const quality = this.getQuality();
    const ffmpegDir = status.hasFfmpeg ? PathUtils.parent(status.ffmpegPath) : "";
    const args = buildYtDlpCommandArgs({
      url: verdict.cleanUrl,
      outputDir: downloadsDir,
      ffmpegDir,
      hasFfmpeg: status.hasFfmpeg,
      quality,
    });

    const targetExt = quality === "audio_mp3" ? "mp3" : "mp4";
    const downloadId = `vg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    let displayFilename = `${verdict.label} Video.${targetExt}`;
    let finalPath = "";
    let candidatePath = "";
    let destinationCount = 0;
    let highestProgress = 2;

    upsertExternalDownload({
      id: downloadId,
      sourceUrl: verdict.cleanUrl,
      platformLabel: verdict.label,
      filename: displayFilename,
      downloadsDir,
      status: "downloading",
      progress: highestProgress,
      statusDetail: "Starting...",
    });

    if (win) {
      showGrabberToast(win, {
        title: `Grabbing Best ${quality === "audio_mp3" ? "MP3" : "MP4"} (${verdict.label})`,
        message: status.hasFfmpeg
          ? "Fetching highest video + audio stream and muxing cleanly to MP4..."
          : "Fetching progressive MP4 stream (install FFmpeg in Settings for 1080p/4K merging)...",
      });
    }

    try {
      const proc = await Subprocess.call({
        command: status.ytDlpPath,
        arguments: args,
        stdout: "pipe",
        stderr: "pipe",
      });

      let lastPctLabel = "";
      let stderrTail = "";
      let stdoutBuf = "";

      const handleStdoutLine = (line) => {
        const parsed = parseYtDlpOutputLine(line);
        if (!parsed) return;

        if (parsed.kind === "already") {
          finalPath = parsed.path;
          displayFilename = deriveDisplayFilenameFromPath(parsed.path, targetExt) || displayFilename;
          highestProgress = 100;
          upsertExternalDownload({
            id: downloadId,
            filename: displayFilename,
            targetPath: finalPath,
            status: "processing",
            progress: 100,
            statusDetail: "Already downloaded — verifying...",
          });
          return;
        }

        if (parsed.kind === "destination") {
          if (parsed.isFinal) {
            finalPath = parsed.path;
            displayFilename = deriveDisplayFilenameFromPath(parsed.path, targetExt) || displayFilename;
            highestProgress = Math.max(highestProgress, 97);
            if (win) {
              const msgEl = win.document?.getElementById("homura-vg-msg");
              if (msgEl) msgEl.textContent = parsed.phase || "Muxing highest quality streams...";
            }
            upsertExternalDownload({
              id: downloadId,
              filename: displayFilename,
              targetPath: finalPath,
              status: "processing",
              progress: highestProgress,
              statusDetail: parsed.phase || "Muxing format...",
            });
          } else {
            destinationCount += 1;
            candidatePath = parsed.path;
            const nextName = deriveDisplayFilenameFromPath(parsed.path, targetExt);
            if (nextName && (destinationCount === 1 || /\.(mp4|mkv|webm|mp3)$/i.test(nextName))) {
              displayFilename = nextName;
            }
            const isSecondStream = destinationCount >= 2;
            highestProgress = Math.max(highestProgress, isSecondStream ? 89 : 4);
            upsertExternalDownload({
              id: downloadId,
              filename: displayFilename,
              targetPath: candidatePath,
              status: "downloading",
              progress: highestProgress,
              statusDetail: isSecondStream ? "Fetching audio track..." : "Fetching video track...",
            });
          }
          return;
        }

        if (parsed.kind === "progress") {
          const isAdaptivePrimary = destinationCount <= 1 && /\.f\d+\./i.test(candidatePath);
          let scaledPct;
          if (destinationCount >= 2) {
            scaledPct = 89 + Math.round(parsed.percent * 0.08);
          } else if (isAdaptivePrimary) {
            scaledPct = Math.round(parsed.percent * 0.88);
          } else {
            scaledPct = Math.round(parsed.percent);
          }
          highestProgress = Math.max(highestProgress, Math.min(99, scaledPct));

          const pctStr = `${Math.round(parsed.percent)}%`;
          if (pctStr !== lastPctLabel) {
            lastPctLabel = pctStr;
            if (win) {
              const msgEl = win.document?.getElementById("homura-vg-msg");
              if (msgEl) msgEl.textContent = `Downloading best quality from ${verdict.label}: ${pctStr}`;
            }
          }

          const detailParts = [
            pctStr,
            parsed.totalStr || "",
            parsed.speedStr || "",
            parsed.etaStr ? `ETA ${parsed.etaStr}` : "",
          ].filter(Boolean);
          upsertExternalDownload({
            id: downloadId,
            filename: displayFilename,
            targetPath: finalPath || candidatePath,
            status: "downloading",
            progress: highestProgress,
            statusDetail: detailParts.join(" · "),
          });
        }
      };

      const readStdout = proc.stdout
        ? (async () => {
            while (true) {
              const chunk = await proc.stdout.readString();
              if (!chunk) break;
              stdoutBuf += chunk;
              const lines = stdoutBuf.split(/\r?\n/);
              stdoutBuf = lines.pop() || "";
              for (const line of lines) {
                handleStdoutLine(line);
              }
            }
            if (stdoutBuf.trim()) {
              handleStdoutLine(stdoutBuf);
            }
          })()
        : Promise.resolve();
      const readStderr = proc.stderr
        ? (async () => {
            while (true) {
              const chunk = await proc.stderr.readString();
              if (!chunk) break;
              stderrTail = (stderrTail + chunk).slice(-400);
            }
          })()
        : Promise.resolve();

      const [{ exitCode }] = await Promise.all([proc.wait(), readStdout, readStderr]);
      if (exitCode !== 0) {
        throw new Error(stderrTail.trim() || `yt-dlp exited with code ${exitCode}`);
      }

      const resolvedPath = finalPath || candidatePath || "";
      let totalBytes = 0;
      if (resolvedPath) {
        try {
          const stat = await IOUtils.stat(resolvedPath);
          totalBytes = Number(stat?.size || 0);
          const exactName = PathUtils.filename(resolvedPath);
          if (exactName) displayFilename = exactName;
        } catch {
          // Non-fatal if file already moved
        }
      }

      upsertExternalDownload({
        id: downloadId,
        filename: displayFilename,
        targetPath: resolvedPath,
        downloadsDir,
        status: "succeeded",
        progress: 100,
        totalBytes,
        statusDetail: quality === "audio_mp3" ? "MP3 Completed" : "MP4 Completed",
      });

      if (win) {
        showGrabberToast(win, {
          title: `${verdict.label} Video Saved`,
          message: `Saved ${displayFilename} (${quality === "audio_mp3" ? "MP3" : "MP4"}) to your Downloads folder.`,
          actions: [
            {
              label: "Open Downloads Folder",
              primary: true,
              onClick: () => {
                const target = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
                target.initWithPath(resolvedPath || downloadsDir);
                if (target.exists()) {
                  target.reveal();
                } else {
                  const dir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
                  dir.initWithPath(downloadsDir);
                  dir.reveal();
                }
              },
            },
          ],
          autoHideMs: 7000,
        });
      }
      return { ok: true, platform: verdict.platform, targetPath: resolvedPath };
    } catch (err) {
      upsertExternalDownload({
        id: downloadId,
        filename: displayFilename,
        targetPath: finalPath || candidatePath || "",
        downloadsDir,
        status: "error",
        errorMessage: String(err?.message || err),
        statusDetail: "Failed",
      });
      if (win) {
        showGrabberToast(win, {
          title: "Video Download Failed",
          message: String(err?.message || err),
          autoHideMs: 8500,
        });
      }
      return { ok: false, error: String(err?.message || err) };
    }
  },
};
