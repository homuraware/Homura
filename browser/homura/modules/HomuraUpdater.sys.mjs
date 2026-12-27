/**
 * HomuraUpdater.sys.mjs — Dual-Tier GitHub Release & Mandatory Security Updater.
 *
 * HomuraWare removes Mozilla/Firefox background updater binaries and pings,
 * and replaces them with transparent, opt-out GitHub release checks
 * (`homuraware/Homura`) that verify SHA-256 digests before staging updates
 * while preserving user profiles (`data/profile`).
 */

import {
  DEFAULT_MANIFEST_URL,
  DEFAULT_UPDATER_MODE,
  HOMURA_GECKO_BASE,
  HOMURA_VERSION,
  formatBytesCompact,
  getBuiltinReleaseChangelog,
  isTrustedUpdateUrl,
  normalizeReleaseInfo,
  parseSha256Text,
  shouldShowPostUpdateNotice,
  validateUpdateArchiveEntries,
} from "resource://homura/shared/updater-core.mjs";

const PREF_MODE = "homura.updater.mode";
const PREF_MANIFEST_URL = "homura.updater.manifestUrl";
const PREF_LAST_CHECKED = "homura.updater.lastChecked";
const PREF_DISMISSED_FEATURE_VER = "homura.updater.dismissedVersion";
const PREF_LAST_SEEN_VERSION = "homura.updater.lastSeenVersion";

const LAST_UPDATE_RECEIPT = "homura-last-update.json";

const APPLY_UPDATE_PS1 = `param(
  [Parameter(Mandatory = $true)]
  [string]$JobFile
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path -LiteralPath $JobFile)) {
  throw "Update job file not found: $JobFile"
}

$job = Get-Content -LiteralPath $JobFile -Raw -Encoding UTF8 | ConvertFrom-Json
$parentPid = [int]$job.parentPid
$appDir = [string]$job.appDir
$installRoot = [string]$job.installRoot
$updatesDir = [string]$job.updatesDir
$stagedDir = [string]$job.stagedDir
$mode = [string]$job.mode
$exePath = [string]$job.exePath
$profileDir = [string]$job.profileDir
$flatLayout = [bool]$job.flatLayout

# Release any inherited OS current-directory handle on appDir (e.g. Standard Install shortcut CWD) BEFORE Move-Item
$safeCwd = if (-not [string]::IsNullOrWhiteSpace($updatesDir) -and (Test-Path -LiteralPath $updatesDir)) { $updatesDir } else { $env:TEMP }
if ([string]::IsNullOrWhiteSpace($safeCwd) -or -not (Test-Path -LiteralPath $safeCwd)) { $safeCwd = $env:SystemRoot }
try {
  Set-Location -LiteralPath $safeCwd
  [System.Environment]::CurrentDirectory = $safeCwd
} catch {}

$logPath = if (-not [string]::IsNullOrWhiteSpace($updatesDir)) { Join-Path $updatesDir "last-apply.log" } else { Join-Path $env:TEMP "homura-last-apply.log" }
function Write-ApplyLog([string]$msg) {
  try {
    Add-Content -LiteralPath $logPath -Value ("[" + (Get-Date).ToString("o") + "] " + $msg) -Encoding UTF8 -ErrorAction SilentlyContinue
  } catch {}
}
Write-ApplyLog "Starting apply job version=$($job.version) mode=$mode appDir=$appDir flat=$flatLayout"

function Stop-DirProcesses([string]$targetDir) {
  if ([string]::IsNullOrWhiteSpace($targetDir)) { return }
  $normPrefix = $targetDir.TrimEnd('\\', '/') + '\\'
  for ($pass = 0; $pass -lt 24; $pass++) {
    $alive = @()
    try {
      $procs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
        $_.ProcessId -ne $PID -and $_.ExecutablePath -and $_.ExecutablePath.StartsWith($normPrefix, [System.StringComparison]::OrdinalIgnoreCase)
      }
      if ($procs) { $alive = @($procs) }
    } catch {
      $alive = @()
    }
    if ($alive.Count -eq 0) { break }
    if ($pass -ge 10) {
      foreach ($p in $alive) {
        try { Stop-Process -Id ([int]$p.ProcessId) -Force -ErrorAction SilentlyContinue } catch {}
      }
    }
    Start-Sleep -Milliseconds 250
  }
}

function Clear-ReadOnlyRecursive([string]$path) {
  if ([string]::IsNullOrWhiteSpace($path) -or -not (Test-Path -LiteralPath $path)) { return }
  try {
    Get-ChildItem -LiteralPath $path -Recurse -Force -ErrorAction SilentlyContinue | ForEach-Object {
      try {
        if ($_.Attributes -band [System.IO.FileAttributes]::ReadOnly) {
          $_.Attributes = $_.Attributes -band (-bnot [System.IO.FileAttributes]::ReadOnly)
        }
      } catch {}
    }
  } catch {}
}

function Remove-TreeSafe([string]$path) {
  if ([string]::IsNullOrWhiteSpace($path) -or -not (Test-Path -LiteralPath $path)) { return }
  Clear-ReadOnlyRecursive $path
  for ($r = 0; $r -lt 4; $r++) {
    try {
      Remove-Item -LiteralPath $path -Recurse -Force -ErrorAction Stop
      return
    } catch {
      Start-Sleep -Milliseconds 200
    }
  }
  Remove-Item -LiteralPath $path -Recurse -Force -ErrorAction SilentlyContinue
}

# Wait cleanly for the running browser process and any child processes inside appDir to exit
for ($i = 0; $i -lt 180; $i++) {
  $proc = Get-Process -Id $parentPid -ErrorAction SilentlyContinue
  if (-not $proc) { break }
  Start-Sleep -Milliseconds 250
}
Stop-DirProcesses $appDir
Start-Sleep -Milliseconds 350

function Preserve-Distribution([string]$oldApp, [string]$newApp) {
  $oldDist = Join-Path $oldApp "distribution"
  if (-not (Test-Path -LiteralPath $oldDist)) { return }
  $newDist = Join-Path $newApp "distribution"
  $newUblock = Join-Path $newDist "extensions\\uBlock0@raymondhill.net.xpi"
  $oldUblock = Join-Path $oldDist "extensions\\uBlock0@raymondhill.net.xpi"
  $newPol = Join-Path $newDist "policies.json"
  $oldPol = Join-Path $oldDist "policies.json"

  New-Item -ItemType Directory -Path (Join-Path $newDist "extensions") -Force | Out-Null
  if (-not (Test-Path -LiteralPath $newUblock) -and (Test-Path -LiteralPath $oldUblock)) {
    Copy-Item -LiteralPath $oldUblock -Destination $newUblock -Force
  }
  if (-not (Test-Path -LiteralPath $newPol) -and (Test-Path -LiteralPath $oldPol)) {
    Copy-Item -LiteralPath $oldPol -Destination $newPol -Force
  }
}

try {
$stagedApp = Join-Path $stagedDir "homura"
if (-not (Test-Path -LiteralPath $stagedApp)) {
  throw "Staged application directory missing: $stagedApp"
}
$stamp = Get-Date -Format "yyyyMMddHHmmss"
if ($mode -eq "full") {
  $backupApp = "$appDir.rollback.$stamp"
  $movedOld = $false
  if (-not $flatLayout) {
    Clear-ReadOnlyRecursive $appDir
    for ($try = 0; $try -lt 16; $try++) {
      try {
        Move-Item -LiteralPath $appDir -Destination $backupApp -Force
        $movedOld = $true
        break
      } catch {
        Stop-DirProcesses $appDir
        Start-Sleep -Milliseconds 300
      }
    }
  }

  if ($movedOld) {
    try {
      Preserve-Distribution $backupApp $stagedApp
      Move-Item -LiteralPath $stagedApp -Destination $appDir -Force
      foreach ($rootDoc in @("LICENSE", "NOTICE.md", "PRIVACY.md", "SECURITY.md", "TERMS.md", "Launch-Homura-Portable.bat")) {
        $cand = Join-Path $stagedDir $rootDoc
        if (Test-Path -LiteralPath $cand) {
          Copy-Item -LiteralPath $cand -Destination (Join-Path $installRoot $rootDoc) -Force
        }
      }
      Remove-TreeSafe $backupApp
    } catch {
      if ((Test-Path -LiteralPath $backupApp) -and -not (Test-Path -LiteralPath $appDir)) {
        Move-Item -LiteralPath $backupApp -Destination $appDir -Force -ErrorAction SilentlyContinue
      }
      throw
    }
  } else {
    # Fallback when root folder handle is held or using flat install layout: mirror stagedApp directly into appDir
    Preserve-Distribution $appDir $stagedApp
    & robocopy $stagedApp $appDir /E /IS /IT /R:4 /W:1 /NFL /NDL /NJH /NJS | Out-Null
    if ($LASTEXITCODE -gt 7) {
      throw "Failed copying staged full update into $appDir (robocopy exit=$LASTEXITCODE)."
    }
    foreach ($rootDoc in @("LICENSE", "NOTICE.md", "PRIVACY.md", "SECURITY.md", "TERMS.md", "Launch-Homura-Portable.bat")) {
      $cand = Join-Path $stagedDir $rootDoc
      if (Test-Path -LiteralPath $cand) {
        Copy-Item -LiteralPath $cand -Destination (Join-Path $installRoot $rootDoc) -Force -ErrorAction SilentlyContinue
      }
    }
  }
} else {
  $backupHotfix = "$appDir.hotfix-rollback.$stamp"
  New-Item -ItemType Directory -Path $backupHotfix -Force | Out-Null
  $files = Get-ChildItem -LiteralPath $stagedApp -Recurse -File
  try {
    foreach ($f in $files) {
      $rel = $f.FullName.Substring($stagedApp.Length).TrimStart("\\", "/")
      $dest = Join-Path $appDir $rel
      $destParent = Split-Path -Parent $dest
      if (-not (Test-Path -LiteralPath $destParent)) {
        New-Item -ItemType Directory -Path $destParent -Force | Out-Null
      }
      if (Test-Path -LiteralPath $dest) {
        $bakTarget = Join-Path $backupHotfix $rel
        $bakParent = Split-Path -Parent $bakTarget
        if (-not (Test-Path -LiteralPath $bakParent)) {
          New-Item -ItemType Directory -Path $bakParent -Force | Out-Null
        }
        Copy-Item -LiteralPath $dest -Destination $bakTarget -Force
      }
      $copied = $false
      for ($try = 0; $try -lt 12; $try++) {
        try {
          Copy-Item -LiteralPath $f.FullName -Destination $dest -Force
          $copied = $true
          break
        } catch {
          Start-Sleep -Milliseconds 250
        }
      }
      if (-not $copied) {
        throw "Could not overwrite locked file: $dest"
      }
    }
    foreach ($rootDoc in @("LICENSE", "NOTICE.md", "PRIVACY.md", "SECURITY.md", "TERMS.md")) {
      $cand = Join-Path $stagedDir $rootDoc
      if (Test-Path -LiteralPath $cand) {
        Copy-Item -LiteralPath $cand -Destination (Join-Path $installRoot $rootDoc) -Force
      }
    }
    Remove-Item -LiteralPath $backupHotfix -Recurse -Force -ErrorAction SilentlyContinue
  } catch {
    if (Test-Path -LiteralPath $backupHotfix) {
      Get-ChildItem -LiteralPath $backupHotfix -Recurse -File | ForEach-Object {
        $rel = $_.FullName.Substring($backupHotfix.Length).TrimStart("\\", "/")
        $restoreDest = Join-Path $appDir $rel
        Copy-Item -LiteralPath $_.FullName -Destination $restoreDest -Force -ErrorAction SilentlyContinue
      }
      Remove-Item -LiteralPath $backupHotfix -Recurse -Force -ErrorAction SilentlyContinue
    }
    throw
  }
}

$receipt = @{
  version = [string]$job.version
  previousVersion = [string]$job.previousVersion
  mode = $mode
  security = [bool]$job.security
  securityAdvisory = [string]$job.securityAdvisory
  title = [string]$job.title
  releaseNotes = [string]$job.releaseNotes
  htmlUrl = [string]$job.htmlUrl
  appliedAt = (Get-Date).ToString("o")
} | ConvertTo-Json -Compress -Depth 4
[System.IO.File]::WriteAllText((Join-Path $appDir "homura-last-update.json"), $receipt, (New-Object System.Text.UTF8Encoding($false)))

# Ensure Gecko invalidates startupCache/scriptCache even when updating within the same BuildID
try {
  $purgeDir = Join-Path $appDir "browser"
  if (Test-Path -LiteralPath $purgeDir) {
    [System.IO.File]::WriteAllText((Join-Path $purgeDir ".purgecaches"), "1", (New-Object System.Text.UTF8Encoding($false)))
  }
} catch {
  # Ignore if appDir/browser is read-only after move
}
if (-not [string]::IsNullOrWhiteSpace($profileDir)) {
  $profileStartupCache = Join-Path $profileDir "startupCache"
  if (Test-Path -LiteralPath $profileStartupCache) {
    Remove-Item -LiteralPath $profileStartupCache -Recurse -Force -ErrorAction SilentlyContinue
  }
}

if ([string]$job.archivePath -and (Test-Path -LiteralPath $job.archivePath)) {
  Remove-Item -LiteralPath $job.archivePath -Force -ErrorAction SilentlyContinue
}
if (Test-Path -LiteralPath $stagedDir) {
  Remove-TreeSafe $stagedDir
}
if (-not [string]::IsNullOrWhiteSpace($updatesDir) -and (Test-Path -LiteralPath $updatesDir)) {
  Get-ChildItem -LiteralPath $updatesDir -Directory -Filter "staged-*" -ErrorAction SilentlyContinue | ForEach-Object {
    Remove-TreeSafe $_.FullName
  }
  Get-ChildItem -LiteralPath $updatesDir -File -Filter "Homura-*.zip" -ErrorAction SilentlyContinue | ForEach-Object {
    Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
  }
}
if (-not [string]::IsNullOrWhiteSpace($installRoot) -and (Test-Path -LiteralPath $installRoot)) {
  Get-ChildItem -LiteralPath $installRoot -Directory -Filter "*.rollback.*" -ErrorAction SilentlyContinue | ForEach-Object {
    Remove-TreeSafe $_.FullName
  }
}
try {
  $regKey = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\HomuraBrowser"
  if (Test-Path -LiteralPath $regKey) {
    $regLoc = (Get-ItemProperty -LiteralPath $regKey -Name "InstallLocation" -ErrorAction SilentlyContinue).InstallLocation
    if ($regLoc -and ($regLoc.TrimEnd('\\') -eq $installRoot.TrimEnd('\\') -or $regLoc.TrimEnd('\\') -eq $appDir.TrimEnd('\\'))) {
      Set-ItemProperty -LiteralPath $regKey -Name "DisplayVersion" -Value ([string]$job.version) -ErrorAction SilentlyContinue
    }
  }
} catch {}
Write-ApplyLog "Apply completed successfully for version=$($job.version)"
} catch {
  Write-ApplyLog ("Apply failed: " + $_.Exception.ToString())
} finally {
  if (-not [string]::IsNullOrWhiteSpace($exePath) -and (Test-Path -LiteralPath $exePath)) {
    $launchArgs = @("--purgecaches")
    if (-not [string]::IsNullOrWhiteSpace($profileDir)) {
      $quotedProfile = '"' + $profileDir.Trim('"') + '"'
      $isPortableProfile = $profileDir.TrimEnd('\\').StartsWith($installRoot.TrimEnd('\\'), [System.StringComparison]::OrdinalIgnoreCase)
      if ($isPortableProfile) {
        $launchArgs = @("--no-remote", "--purgecaches", "--profile", $quotedProfile)
      } else {
        $launchArgs += @("--profile", $quotedProfile)
      }
    }
    $workDir = if (-not [string]::IsNullOrWhiteSpace($installRoot) -and (Test-Path -LiteralPath $installRoot)) { $installRoot } else { $appDir }
    Start-Process -FilePath $exePath -WorkingDirectory $workDir -ArgumentList $launchArgs | Out-Null
  }

  Remove-Item -LiteralPath $JobFile -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue
}
`;

function computeSha256Hex(bytes) {
  const hasher = Cc["@mozilla.org/security/hash;1"].createInstance(Ci.nsICryptoHash);
  hasher.init(Ci.nsICryptoHash.SHA256);
  hasher.update(bytes, bytes.length);
  const raw = hasher.finish(false);
  return Array.from(raw, (ch) => ch.charCodeAt(0).toString(16).padStart(2, "0")).join("");
}

function getGeckoBaseVersion() {
  const ver = String(Services.appinfo?.version || HOMURA_GECKO_BASE).trim();
  return ver || HOMURA_GECKO_BASE;
}

function getManifestOrigin(endpoint) {
  try {
    return new URL(String(endpoint || DEFAULT_MANIFEST_URL)).origin;
  } catch {
    return "";
  }
}

export const HomuraUpdater = {
  _lastCheckResult: null,
  _startupCheckStarted: false,
  _activeUpdatePromise: null,
  _progressState: {
    active: false,
    phase: "idle",
    pct: 0,
    receivedBytes: 0,
    totalBytes: 0,
    message: "",
  },

  getMode() {
    const raw = Services.prefs.getStringPref(PREF_MODE, DEFAULT_UPDATER_MODE);
    if (raw === "offline" || raw === "manual" || raw === "security_auto") {
      return raw;
    }
    return DEFAULT_UPDATER_MODE;
  },

  getInstallPaths() {
    let exeFile = null;
    try {
      exeFile = Services.dirsvc.get("XREExeF", Ci.nsIFile);
      exeFile?.normalize?.();
    } catch {
      exeFile = null;
    }
    const exeName = Services.appinfo.OS === "WINNT" ? "homura.exe" : "homura";
    let greDir = Services.dirsvc.get("GreD", Ci.nsIFile);
    try {
      greDir?.normalize?.();
    } catch {
      // ignore normalize failure
    }
    const appDir = exeFile ? PathUtils.parent(exeFile.path) : greDir.path;
    const flatLayout = PathUtils.filename(appDir).toLowerCase() !== "homura";
    const installRoot = flatLayout ? appDir : PathUtils.parent(appDir);
    return {
      appDir,
      installRoot,
      flatLayout,
      exePath: exeFile?.path || PathUtils.join(appDir, exeName),
      profileDir: PathUtils.profileDir,
      receiptPath: PathUtils.join(appDir, LAST_UPDATE_RECEIPT),
      tmpDir: Services.dirsvc.get("TmpD", Ci.nsIFile).path,
    };
  },

  async _cleanupOldUpdateArtifacts(dir) {
    try {
      const entries = await IOUtils.getChildren(dir);
      for (const child of entries) {
        const name = PathUtils.filename(child);
        if (/^(?:staged-|Homura-(?:full|hotfix)-.*\.zip$|homura-update-job-)/i.test(name)) {
          try {
            await IOUtils.remove(child, { recursive: true, ignoreAbsent: true });
          } catch {
            // Leftover files may have transient AV/Explorer locks; ignore cleanly because stage dirs use unique suffixes
          }
        }
      }
    } catch {
      // Best-effort sweep only
    }
  },

  async resolveWritableUpdatesDir() {
    const paths = this.getInstallPaths();
    const candidates = [
      PathUtils.join(paths.installRoot, "data", "updates"),
      PathUtils.join(paths.tmpDir, "homura-updates"),
    ];
    for (const dir of candidates) {
      try {
        await IOUtils.makeDirectory(dir, { ignoreExisting: true, createAncestors: true });
        const probeDir = PathUtils.join(dir, `.probe-${Services.appinfo.processID}-${Date.now()}`);
        await IOUtils.makeDirectory(probeDir, { createAncestors: true });
        await IOUtils.writeUTF8(PathUtils.join(probeDir, "t.tmp"), "ok");
        await IOUtils.remove(probeDir, { recursive: true, ignoreAbsent: true });
        return dir;
      } catch {
        // Fallback when folder or subfolder creation/cleanup is blocked
      }
    }
    throw new Error("Could not find a writable temporary updates folder.");
  },

  getLastResult() {
    return this._lastCheckResult;
  },

  getProgressState() {
    return { ...this._progressState };
  },

  isFeatureVersionDismissed(version) {
    const dismissed = Services.prefs.getStringPref(PREF_DISMISSED_FEATURE_VER, "");
    return Boolean(version && dismissed && dismissed === String(version));
  },

  dismissFeatureVersion(version) {
    if (!version) return;
    Services.prefs.setStringPref(PREF_DISMISSED_FEATURE_VER, String(version));
  },

  _emitProgress(partial) {
    this._progressState = { ...this._progressState, ...partial };
    try {
      Services.obs.notifyObservers(null, "homura-update-progress", JSON.stringify(this._progressState));
    } catch {
      // Ignore observer issues during shutdown
    }
  },

  getWhatsNewPayload(version = HOMURA_VERSION) {
    const builtin = getBuiltinReleaseChangelog(version);
    return {
      show: true,
      source: "manual",
      version: builtin.version || version,
      previousVersion: "",
      mode: "whats-new",
      security: false,
      securityAdvisory: "",
      title: builtin.title || `What's New in Homura ${version}`,
      releaseNotes: "",
      htmlUrl: `https://github.com/homuraware/Homura/releases/tag/v${builtin.version || version}`,
    };
  },

  async consumeLastUpdateNotice() {
    let receipt = null;
    try {
      const { receiptPath } = this.getInstallPaths();
      if (await IOUtils.exists(receiptPath)) {
        const raw = await IOUtils.readUTF8(receiptPath);
        await IOUtils.remove(receiptPath, { ignoreAbsent: true });
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version) {
          receipt = parsed;
        }
      }
    } catch {
      receipt = null;
    }

    const isGuest = Services.prefs.getBoolPref("homura.profile.isGuest", false);
    if (isGuest) return null;

    const welcomeCompleted = Services.prefs.getBoolPref("homura.welcome.completed", false);
    const lastSeenVersion = Services.prefs.getStringPref(PREF_LAST_SEEN_VERSION, "");
    const decision = shouldShowPostUpdateNotice({
      currentVersion: HOMURA_VERSION,
      lastSeenVersion,
      welcomeCompleted,
      isGuest,
      receipt,
    });

    if (lastSeenVersion !== HOMURA_VERSION) {
      Services.prefs.setStringPref(PREF_LAST_SEEN_VERSION, HOMURA_VERSION);
    }

    return decision.show ? decision : null;
  },

  async checkNow({ trigger = "manual" } = {}) {
    const mode = this.getMode();
    if (mode === "offline") {
      return {
        status: "offline",
        currentVersion: HOMURA_VERSION,
        currentGeckoBase: getGeckoBaseVersion(),
        updateAvailable: false,
        mandatorySecurity: false,
        message: "Offline update mode active — GitHub update checks are disabled.",
      };
    }
    if (trigger === "startup" && this._startupCheckStarted && this._lastCheckResult) {
      return this._lastCheckResult;
    }
    if (trigger === "startup") {
      this._startupCheckStarted = true;
    }

    const endpoint = Services.prefs.getStringPref(PREF_MANIFEST_URL, DEFAULT_MANIFEST_URL).trim() || DEFAULT_MANIFEST_URL;
    const allowOrigin = getManifestOrigin(endpoint);
    if (!isTrustedUpdateUrl(endpoint, { allowOrigin })) {
      return {
        status: "error",
        currentVersion: HOMURA_VERSION,
        updateAvailable: false,
        mandatorySecurity: false,
        message: "Blocked untrusted update manifest endpoint.",
      };
    }

    try {
      const resp = await fetch(endpoint, {
        credentials: "omit",
        cache: "no-store",
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": `Homura/${HOMURA_VERSION} (HomuraWare)`,
        },
      });
      if (!resp.ok) {
        const res = {
          status: resp.status === 404 ? "up-to-date" : "error",
          currentVersion: HOMURA_VERSION,
          currentGeckoBase: getGeckoBaseVersion(),
          updateAvailable: false,
          mandatorySecurity: false,
          message:
            resp.status === 404
              ? `Homura ${HOMURA_VERSION} (No published GitHub release tag found yet).`
              : `Release check returned HTTP ${resp.status}.`,
        };
        this._lastCheckResult = res;
        return res;
      }

      const releaseJson = await resp.json();
      let manifestAssetJson = null;
      const manifestAsset = Array.isArray(releaseJson?.assets)
        ? releaseJson.assets.find((a) => /^homura-update-manifest\.json$/i.test(String(a?.name || "")))
        : null;
      if (manifestAsset?.browser_download_url && isTrustedUpdateUrl(manifestAsset.browser_download_url, { allowOrigin })) {
        try {
          const mResp = await fetch(manifestAsset.browser_download_url, {
            credentials: "omit",
            cache: "no-store",
            headers: { "User-Agent": `Homura/${HOMURA_VERSION} (HomuraWare)` },
          });
          if (mResp.ok) {
            manifestAssetJson = await mResp.json();
          }
        } catch {
          // Fallback to releaseJson metadata cleanly
        }
      }

      const normalized = normalizeReleaseInfo({
        releaseJson,
        manifestAssetJson,
        currentVersion: HOMURA_VERSION,
        currentGeckoBase: getGeckoBaseVersion(),
        manifestUrl: endpoint,
      });

      const pkg = normalized.selectedPackage;
      if (pkg && !pkg.sha256 && pkg.sha256Url && isTrustedUpdateUrl(pkg.sha256Url, { allowOrigin })) {
        try {
          const sResp = await fetch(pkg.sha256Url, {
            credentials: "omit",
            cache: "no-store",
            headers: { "User-Agent": `Homura/${HOMURA_VERSION} (HomuraWare)` },
          });
          if (sResp.ok) {
            pkg.sha256 = parseSha256Text(await sResp.text());
          }
        } catch {
          // Checked again before download/apply
        }
      }

      const pkgTag = pkg
        ? `${pkg.kind === "hotfix" ? "UI Hotfix" : "Full Release"} (${formatBytesCompact(pkg.size)})`
        : "GitHub Release";

      const result = {
        ...normalized,
        status: normalized.updateAvailable ? "update-available" : "up-to-date",
        message: normalized.updateAvailable
          ? normalized.mandatorySecurity
            ? `Mandatory Security Patch ${normalized.latestVersion} available (${pkgTag}).`
            : `Homura ${normalized.latestVersion} is ready (${pkgTag}).`
          : `Up to date on Homura ${HOMURA_VERSION}.`,
      };

      this._lastCheckResult = result;
      Services.prefs.setStringPref(PREF_LAST_CHECKED, new Date().toLocaleString());
      try {
        Services.obs.notifyObservers(null, "homura-updater-state", JSON.stringify(result));
      } catch {
        // Ignore observer errors
      }
      return result;
    } catch (err) {
      return {
        status: "error",
        currentVersion: HOMURA_VERSION,
        currentGeckoBase: getGeckoBaseVersion(),
        updateAvailable: false,
        mandatorySecurity: false,
        message: `Update check unreachable (${err?.message || "offline"}).`,
      };
    }
  },

  async downloadAndApply({ releaseInfo = null, packageKind = "auto", dryRun = false, deferRestart = false } = {}) {
    if (this._activeUpdatePromise) {
      return this._activeUpdatePromise;
    }
    this._activeUpdatePromise = this._runDownloadAndApply({ releaseInfo, packageKind, dryRun, deferRestart }).finally(() => {
      this._activeUpdatePromise = null;
    });
    return this._activeUpdatePromise;
  },

  async _runDownloadAndApply({ releaseInfo = null, packageKind = "auto", dryRun = false, deferRestart = false }) {
    if (Services.appinfo.OS !== "WINNT" && !dryRun) {
      return { ok: false, error: "Automatic self-replacement is currently supported on Windows builds." };
    }
    const mode = this.getMode();
    if (mode === "offline") {
      return { ok: false, error: "Update downloads are disabled in Offline mode." };
    }

    const endpoint = Services.prefs.getStringPref(PREF_MANIFEST_URL, DEFAULT_MANIFEST_URL).trim() || DEFAULT_MANIFEST_URL;
    const allowOrigin = getManifestOrigin(endpoint);

    try {
      const info = releaseInfo || this._lastCheckResult || (await this.checkNow({ trigger: "manual" }));
      if (!info?.updateAvailable) {
        return { ok: false, error: info?.message || "No newer Homura update is available." };
      }

      let pkg = info.selectedPackage;
      if (packageKind === "full" && info.packages?.full) pkg = info.packages.full;
      else if (packageKind === "hotfix" && info.packages?.hotfix) pkg = info.packages.hotfix;

      if (!pkg?.url || !isTrustedUpdateUrl(pkg.url, { allowOrigin })) {
        throw new Error("Update release has no trusted Windows download package.");
      }

      this._emitProgress({
        active: true,
        phase: "verifying",
        pct: 4,
        receivedBytes: 0,
        totalBytes: pkg.size || 0,
        message: `Fetching SHA-256 verification manifest for ${info.latestVersion}...`,
      });

      let expectedSha = parseSha256Text(pkg.sha256 || "");
      if (!expectedSha && pkg.sha256Url && isTrustedUpdateUrl(pkg.sha256Url, { allowOrigin })) {
        const sResp = await fetch(pkg.sha256Url, { credentials: "omit", cache: "no-store" });
        if (sResp.ok) {
          expectedSha = parseSha256Text(await sResp.text());
        }
      }
      if (!expectedSha) {
        throw new Error("Release package is missing a valid SHA-256 verification checksum.");
      }

      this._emitProgress({
        active: true,
        phase: "downloading",
        pct: 8,
        receivedBytes: 0,
        totalBytes: pkg.size || 0,
        message: `Downloading ${pkg.name}...`,
      });

      const resp = await fetch(pkg.url, {
        credentials: "omit",
        cache: "no-store",
        headers: { "User-Agent": `Homura/${HOMURA_VERSION} (HomuraWare)` },
      });
      if (!resp.ok) {
        throw new Error(`Package download failed with HTTP ${resp.status}.`);
      }

      const hdrLen = Number(resp.headers.get("content-length") || pkg.size || 0);
      const chunks = [];
      let received = 0;

      if (resp.body?.getReader) {
        const reader = resp.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value?.byteLength) {
            chunks.push(value);
            received += value.byteLength;
            const total = hdrLen || received;
            const pct = total > 0 ? Math.min(82, Math.max(8, Math.round((received / total) * 74) + 8)) : 45;
            this._emitProgress({
              active: true,
              phase: "downloading",
              pct,
              receivedBytes: received,
              totalBytes: total,
              message: `Downloading ${pkg.name} (${formatBytesCompact(received)} / ${formatBytesCompact(total)})...`,
            });
          }
        }
      } else {
        const buf = new Uint8Array(await resp.arrayBuffer());
        chunks.push(buf);
        received = buf.byteLength;
      }

      const archiveBytes = new Uint8Array(received);
      let offset = 0;
      for (const c of chunks) {
        archiveBytes.set(c, offset);
        offset += c.byteLength;
      }

      this._emitProgress({
        active: true,
        phase: "verifying",
        pct: 86,
        receivedBytes: received,
        totalBytes: received,
        message: "Verifying SHA-256 package signature...",
      });

      const actualSha = computeSha256Hex(archiveBytes);
      if (actualSha !== expectedSha) {
        throw new Error(`SHA-256 mismatch: expected ${expectedSha.slice(0, 12)}, got ${actualSha.slice(0, 12)}.`);
      }

      const updatesDir = await this.resolveWritableUpdatesDir();
      await this._cleanupOldUpdateArtifacts(updatesDir);
      const safeVerTag = String(info.latestVersion || "update").replace(/[^a-zA-Z0-9._-]/g, "_");
      const attemptTag = `${Date.now()}-${Services.appinfo.processID}-${Math.random().toString(36).slice(2, 6)}`;
      const archivePath = PathUtils.join(updatesDir, `Homura-${pkg.kind}-${safeVerTag}-${attemptTag}.zip`);
      const stageDir = PathUtils.join(updatesDir, `staged-${safeVerTag}-${attemptTag}`);

      await IOUtils.write(archivePath, archiveBytes);

      this._emitProgress({
        active: true,
        phase: "extracting",
        pct: 92,
        receivedBytes: received,
        totalBytes: received,
        message: `Extracting ${pkg.kind === "hotfix" ? "UI Hotfix" : "Full Release"} files safely...`,
      });

      await IOUtils.makeDirectory(stageDir, { ignoreExisting: true, createAncestors: true });

      const zipFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      zipFile.initWithPath(archivePath);
      const zipReader = Cc["@mozilla.org/libjar/zip-reader;1"].createInstance(Ci.nsIZipReader);
      zipReader.open(zipFile);

      let validatedEntries = [];
      try {
        const rawEntries = [];
        const rawByNormalized = new Map();
        const en = zipReader.findEntries(null);
        while (en.hasMore()) {
          const rawName = en.getNext();
          rawEntries.push(rawName);
          const normName = String(rawName || "").replace(/\\/g, "/").replace(/^\.\//, "");
          rawByNormalized.set(normName, rawName);
        }
        validatedEntries = validateUpdateArchiveEntries(rawEntries, pkg.kind);

        for (const rel of validatedEntries) {
          const parts = rel.split("/").filter(Boolean);
          const outPath = PathUtils.join(stageDir, ...parts);
          await IOUtils.makeDirectory(PathUtils.parent(outPath), {
            ignoreExisting: true,
            createAncestors: true,
          });
          const outFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
          outFile.initWithPath(outPath);
          zipReader.extract(rawByNormalized.get(rel) || rel, outFile);
        }
      } finally {
        zipReader.close();
      }

      const paths = this.getInstallPaths();
      const ps1Path = PathUtils.join(updatesDir, `homura-apply-update-${attemptTag}.ps1`);
      const jobPath = PathUtils.join(updatesDir, `homura-update-job-${attemptTag}.json`);
      const jobPayload = {
        parentPid: Services.appinfo.processID,
        appDir: paths.appDir,
        installRoot: paths.installRoot,
        flatLayout: paths.flatLayout,
        updatesDir,
        stagedDir: stageDir,
        archivePath,
        mode: pkg.kind,
        version: info.latestVersion,
        previousVersion: HOMURA_VERSION,
        security: Boolean(info.mandatorySecurity),
        securityAdvisory: String(info.securityAdvisory || ""),
        title: String(info.title || ""),
        releaseNotes: String(info.releaseNotes || ""),
        htmlUrl: String(info.downloadUrl || ""),
        exePath: paths.exePath,
        profileDir: paths.profileDir,
      };
      await IOUtils.writeUTF8(ps1Path, APPLY_UPDATE_PS1);
      await IOUtils.writeUTF8(jobPath, JSON.stringify(jobPayload, null, 2));

      this._emitProgress({
        active: true,
        phase: "ready-to-restart",
        pct: 100,
        receivedBytes: received,
        totalBytes: received,
        message: `Update ${info.latestVersion} verified and staged. Restarting Homura...`,
      });

      if (dryRun) {
        return {
          ok: true,
          dryRun: true,
          kind: pkg.kind,
          version: info.latestVersion,
          sha256: actualSha,
          extractedCount: validatedEntries.length,
          stagedDir: stageDir,
          jobFile: jobPath,
          scriptFile: ps1Path,
        };
      }

      const launchApplyAndQuit = () => {
        const systemRoot = Services.env.get("SystemRoot") || "C:\\Windows";
        const psExePath = PathUtils.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
        const psFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        psFile.initWithPath(psExePath);
        const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
        proc.init(psFile);
        proc.run(
          false,
          [
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
            ps1Path,
            "-JobFile",
            jobPath,
          ],
          10
        );

        Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);
      };

      if (deferRestart) {
        return {
          ok: true,
          deferred: true,
          kind: pkg.kind,
          version: info.latestVersion,
          sha256: actualSha,
          extractedCount: validatedEntries.length,
          stagedDir: stageDir,
          jobFile: jobPath,
          scriptFile: ps1Path,
          applyNow: launchApplyAndQuit,
        };
      }

      launchApplyAndQuit();
      return { ok: true, kind: pkg.kind, version: info.latestVersion, sha256: actualSha };
    } catch (err) {
      const msg = String(err?.message || err);
      this._emitProgress({
        active: false,
        phase: "error",
        pct: 0,
        message: `Update failed: ${msg}`,
      });
      return { ok: false, error: msg };
    }
  },
};
