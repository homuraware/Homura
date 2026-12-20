<#
.SYNOPSIS
    Assembles a runnable Stage-1 Portable Homura Gecko browser on Windows x64.
.DESCRIPTION
    Fetches official Mozilla Firefox ESR (or uses a local -InstallerPath),
    strips telemetry/crashreporter/updater/pingsender executables, stages
    Homura's AutoConfig runtime, Dark Flames UI, policies, uBlock Origin XPI,
    custom icons, and creates a standalone portable directory + desktop launcher.
#>
param(
    [string]$OutputDir = "",
    [string]$InstallerPath = "",
    [switch]$SkipUblock = $false
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
if (-not $OutputDir) {
    $OutputDir = Join-Path $RepoRoot "dist\Homura-Portable-Stage1"
}

$EngineDir = Join-Path $OutputDir "homura"
$ProfileDir = Join-Path $OutputDir "data\profile"
$TempDir = Join-Path $OutputDir "_tmp_extract"

Write-Host "==> Preparing Homura Stage-1 Portable at $OutputDir" -ForegroundColor DarkYellow
New-Item -ItemType Directory -Force -Path $OutputDir, $ProfileDir | Out-Null

# 1. Refresh icons from custom logo/favicon if present
node "$RepoRoot\scripts\build_branding_icons.mjs"

# 2. Obtain and extract Firefox ESR Windows x64 base runtime
if (-not (Test-Path (Join-Path $EngineDir "firefox.exe")) -and -not (Test-Path (Join-Path $EngineDir "homura.exe"))) {
    if (-not $InstallerPath) {
        $InstallerPath = Join-Path $OutputDir "_firefox-esr-setup.exe"
        $EsrUrl = "https://download.mozilla.org/?product=firefox-esr-latest-ssl&os=win64&lang=en-US"
        Write-Host "==> Downloading clean Mozilla Firefox ESR x64 base..." -ForegroundColor Cyan
        curl.exe -L --fail --retry 3 -o $InstallerPath $EsrUrl
    }
    if (-not (Test-Path $InstallerPath)) {
        throw "Firefox ESR installer not found at $InstallerPath"
    }

    if (Test-Path $TempDir) { Remove-Item -Recurse -Force $TempDir }
    New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
    Write-Host "==> Extracting Gecko engine files..." -ForegroundColor Cyan
    Start-Process -Wait -FilePath $InstallerPath -ArgumentList "/ExtractDir=$TempDir"

    $CoreSource = Join-Path $TempDir "core"
    if (-not (Test-Path $CoreSource)) { $CoreSource = $TempDir }
    New-Item -ItemType Directory -Force -Path $EngineDir | Out-Null
    Copy-Item -Path "$CoreSource\*" -Destination $EngineDir -Recurse -Force
    Remove-Item -Recurse -Force $TempDir
}

# 3. Strip unwanted Mozilla telemetry, crashreporter, updater, and unused Firefox artifacts
foreach ($bloat in @(
    "crashreporter.exe",
    "crashhelper.exe",
    "pingsender.exe",
    "updater.exe",
    "maintenanceservice.exe",
    "maintenanceservice_installer.exe",
    "default-browser-agent.exe",
    "private_browsing.exe",
    "private_browsing.VisualElementsManifest.xml",
    "firefox.VisualElementsManifest.xml",
    "firefox.exe.sig",
    "update-settings.ini",
    "updater.ini"
)) {
    $target = Join-Path $EngineDir $bloat
    if (Test-Path $target) {
        Remove-Item -Force $target
        Write-Host "  [stripped] $bloat" -ForegroundColor DarkGray
    }
}
foreach ($bloatDir in @("desktop-launcher", "uninstall", "browser\VisualElements")) {
    $targetDir = Join-Path $EngineDir $bloatDir
    if (Test-Path $targetDir) {
        Remove-Item -Recurse -Force $targetDir
        Write-Host "  [stripped-dir] $bloatDir" -ForegroundColor DarkGray
    }
}

# Rename firefox.exe -> homura.exe in portable directory
$FxExe = Join-Path $EngineDir "firefox.exe"
$HomuraExe = Join-Path $EngineDir "homura.exe"
if ((Test-Path $FxExe) -and -not (Test-Path $HomuraExe)) {
    Move-Item -Force $FxExe $HomuraExe
}

# 4. Stage AutoConfig, Enterprise Policies, and Homura Runtime/Chrome
$PrefDir = Join-Path $EngineDir "defaults\pref"
$DistDir = Join-Path $EngineDir "distribution"
$ExtDir = Join-Path $DistDir "extensions"
$RuntimeDir = Join-Path $EngineDir "homura-runtime"
$ChromeDir = Join-Path $EngineDir "homura-chrome"
$EngineVisualDir = Join-Path $EngineDir "VisualElements"

foreach ($stale in @($RuntimeDir, $ChromeDir, $EngineVisualDir)) {
    if (Test-Path $stale) { Remove-Item -Recurse -Force $stale }
}

$ChromeBrandDir = Join-Path $ChromeDir "branding"
$ChromeBrandLocaleDir = Join-Path $ChromeDir "branding-locale"
$ChromeL10nDir = Join-Path $ChromeDir "l10n\en-US"
$ChromeL10nBrandDir = Join-Path $ChromeL10nDir "branding"
$ChromeL10nToolkitBrandDir = Join-Path $ChromeL10nDir "toolkit\branding"
$ChromeL10nBrowserDir = Join-Path $ChromeL10nDir "browser"
New-Item -ItemType Directory -Force -Path $PrefDir, $DistDir, $ExtDir, $RuntimeDir, "$RuntimeDir\actors", "$RuntimeDir\shared", $ChromeDir, "$ChromeDir\shared", $ChromeBrandDir, $ChromeBrandLocaleDir, $ChromeL10nBrandDir, $ChromeL10nToolkitBrandDir, $ChromeL10nBrowserDir | Out-Null

Copy-Item "$RepoRoot\browser\homura\autoconfig\homura-autoconfig.js" (Join-Path $PrefDir "homura-autoconfig.js") -Force
Copy-Item "$RepoRoot\browser\homura\autoconfig\homura.cfg" (Join-Path $EngineDir "homura.cfg") -Force
Copy-Item "$RepoRoot\browser\homura\config\homura_policies.json" (Join-Path $DistDir "policies.json") -Force

Copy-Item "$RepoRoot\browser\homura\modules\*.sys.mjs" $RuntimeDir -Force
Copy-Item "$RepoRoot\browser\homura\components\*.mjs" $RuntimeDir -Force
Copy-Item "$RepoRoot\browser\homura\actors\*.sys.mjs" "$RuntimeDir\actors" -Force
Copy-Item "$RepoRoot\browser\homura\shared\*.mjs" "$RuntimeDir\shared" -Force

Copy-Item "$RepoRoot\browser\homura\shared\*.mjs" "$ChromeDir\shared" -Force
Copy-Item "$RepoRoot\browser\homura\styles" "$ChromeDir\styles" -Recurse -Force
Copy-Item "$RepoRoot\browser\homura\pages" "$ChromeDir\pages" -Recurse -Force
Copy-Item "$RepoRoot\browser\homura\config" "$ChromeDir\config" -Recurse -Force

foreach ($sz in @(16, 22, 24, 32, 48, 64, 128, 256, 512)) {
    Copy-Item "$RepoRoot\branding\homura\default$sz.png" (Join-Path $ChromeBrandDir "icon$sz.png") -Force
}
Copy-Item "$RepoRoot\branding\homura\favicon.ico" (Join-Path $ChromeBrandDir "favicon.ico") -Force
Copy-Item "$RepoRoot\branding\homura\document.ico" (Join-Path $ChromeBrandDir "document.ico") -Force
Copy-Item "$RepoRoot\branding\homura\homura-logo.svg" (Join-Path $ChromeBrandDir "about-logo.svg") -Force
Copy-Item "$RepoRoot\branding\homura\homura.ico" (Join-Path $EngineDir "homura.ico") -Force
Copy-Item "$RepoRoot\branding\homura\document.ico" (Join-Path $EngineDir "document.ico") -Force
Copy-Item "$RepoRoot\branding\homura\homura.VisualElementsManifest.xml" (Join-Path $EngineDir "homura.VisualElementsManifest.xml") -Force
Copy-Item "$RepoRoot\branding\homura\VisualElements" $EngineVisualDir -Recurse -Force

$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# Stage Homura wordmark SVG & dark About dialog stylesheet
$WordmarkSvg = @'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 359 80">
  <path fill="context-fill #FBF7FF" fill-rule="evenodd" d="M10 14h10v21h18V14h10v52H38V45H20v21H10z M72 14h28a8 8 0 0 1 8 8v36a8 8 0 0 1-8 8H72a8 8 0 0 1-8-8V22a8 8 0 0 1 8-8zm2 10v32h24V24z M124 14h11l15 24 15-24h11v52h-10V32l-16 25-16-25v34h-10z M192 14h10v38a4 4 0 0 0 4 4h14a4 4 0 0 0 4-4V14h10v42a10 10 0 0 1-10 10h-22a10 10 0 0 1-10-10z M250 14h32a12 12 0 0 1 12 12v6a12 12 0 0 1-9 11.6L296 66h-11.5L274 44h-14v22h-10V14zm10 10v11h20a4 4 0 0 0 4-4v-3a4 4 0 0 0-4-4z M325 14h10l17 52h-10.5l-3.2-11h-16.6l-3.2 11H308l17-52zm5 14l-5.8 18h11.6z" />
</svg>
'@
[System.IO.File]::WriteAllText((Join-Path $ChromeBrandDir "homura-wordmark.svg"), $WordmarkSvg, $Utf8NoBom)

$AboutDialogCss = @'
#aboutDialogContainer {
  background: radial-gradient(circle at top left, #1F1238 0%, #0B0814 65%);
  color: #FBF7FF;
  color-scheme: dark;
}

#rightBox {
  background-size: auto 44px;
  margin-inline: 30px;
  padding-top: 76px;
}

#bottomBox {
  background-color: #140E22;
  padding: 15px 10px;
  border-top: 1px solid rgba(255, 84, 46, 0.25);
}

#trademark {
  font-size: 11px;
  color: #C4B5DC;
  text-align: center;
  margin-block: 8px;
}

#communityDesc,
#contributeDesc,
#aboutDialogHelpLink,
#submit-feedback,
#bottomBox > hbox {
  display: none !important;
}
'@
[System.IO.File]::WriteAllText((Join-Path $ChromeBrandDir "aboutDialog.css"), $AboutDialogCss, $Utf8NoBom)

# Stage branding-locale/ (chrome://branding/locale/*) and Fluent l10n/ overrides
Copy-Item "$RepoRoot\branding\homura\locales\en-US\*" $ChromeBrandLocaleDir -Force
$StagedBrandFtl = Join-Path $ChromeBrandLocaleDir "brand.ftl"
$BrandFtlText = Get-Content -LiteralPath $StagedBrandFtl -Raw -Encoding UTF8
if ($BrandFtlText -notmatch "(?m)^-brand-shortcut-name\s*=") {
    $BrandFtlText = $BrandFtlText.TrimEnd() + "`n-brand-shortcut-name = Homura`n"
    [System.IO.File]::WriteAllText($StagedBrandFtl, $BrandFtlText, $Utf8NoBom)
}
Copy-Item $StagedBrandFtl (Join-Path $ChromeL10nBrandDir "brand.ftl") -Force

$BrandingsFtl = @'
-facebook-container-brand-name = Container Isolation
-monitor-brand-name = Homura Monitor
-monitor-brand-short-name = Monitor
-mozmonitor-brand-name = Homura Monitor
-pocket-brand-name = Saved Pages
-send-brand-name = Homura Send
-screenshots-brand-name = Homura Screenshots
-mozilla-vpn-brand-name = Homura VPN
-profiler-brand-name = Homura Profiler
-translations-brand-name = Homura Translations
-focus-brand-name = Homura Focus
-relay-brand-name = Homura Relay
-relay-brand-short-name = Relay
-fakespot-brand-name = Review Guard
-solo-ai-brand-name = Solo
-thunderbird-brand-name = Mail Client
-thunderbird-brand-short-name = Mail
-mdn-brand-name = MDN Web Docs
-yelp-brand-name = Yelp
-fakespot-website-name = Review Guard
-fakespot-brand-full-name = Review Guard
-firefox-suggest-brand-name = Homura Suggest
-firefox-home-brand-name = Nightfall Hearth
-firefoxview-brand-name = Homura View
-firefoxlabs-brand-name = Homura Labs
'@
[System.IO.File]::WriteAllText((Join-Path $ChromeL10nToolkitBrandDir "brandings.ftl"), $BrandingsFtl, $Utf8NoBom)

$AboutDialogFtl = @'
aboutDialog-title =
    .title = About { -brand-full-name }
releaseNotes-link = Release Notes
update-checkForUpdatesButton =
    .label = Check for updates
    .accesskey = C
update-updateButton =
    .label = Restart to Update { -brand-shorter-name }
    .accesskey = R
update-checkingForUpdates = Checking for updates...
update-policy-disabled = Manual updates only (portable edition)
update-noUpdatesFound = { -brand-short-name } is up to date
aboutdialog-channel-description = Release channel: <label data-l10n-name="current-channel">{ $channel }</label>
aboutdialog-help-user = { -brand-product-name } Guide
aboutdialog-submit-feedback = Feedback
community-2 = { -brand-full-name } — Dark Flames Portable Edition (<label data-l10n-name="community-mozillaLink">Zero AI</label>, <label data-l10n-name="community-creditsLink">Zero Telemetry</label>).
helpus = Built for fast streaming and low RAM (<label data-l10n-name="helpus-donateLink">Nightfall Hearth</label>, <label data-l10n-name="helpus-getInvolvedLink">Theme Forge</label>).
bottomLinks-license = Licensing
bottom-links-terms = Terms
bottom-links-privacy = Privacy
aboutDialog-version = { $version } ({ $bits }-bit)
aboutdialog-version-arch = { $version } ({ $arch })
'@
[System.IO.File]::WriteAllText((Join-Path $ChromeL10nBrowserDir "aboutDialog.ftl"), $AboutDialogFtl, $Utf8NoBom)

@"
content homura homura-chrome/ contentaccessible=yes
locale branding en-US homura-chrome/branding-locale/
override chrome://branding/content/icon16.png chrome://homura/content/branding/icon16.png
override chrome://branding/content/icon32.png chrome://homura/content/branding/icon32.png
override chrome://branding/content/icon48.png chrome://homura/content/branding/icon48.png
override chrome://branding/content/icon64.png chrome://homura/content/branding/icon64.png
override chrome://branding/content/icon128.png chrome://homura/content/branding/icon128.png
override chrome://branding/content/about-logo.png chrome://homura/content/branding/icon256.png
override chrome://branding/content/about-logo@2x.png chrome://homura/content/branding/icon512.png
override chrome://branding/content/about-logo-private.png chrome://homura/content/branding/icon256.png
override chrome://branding/content/about-logo-private@2x.png chrome://homura/content/branding/icon512.png
override chrome://branding/content/about-logo.svg chrome://homura/content/branding/about-logo.svg
override chrome://branding/content/about.png chrome://homura/content/branding/icon256.png
override chrome://branding/content/about-wordmark.svg chrome://homura/content/branding/homura-wordmark.svg
override chrome://branding/content/firefox-wordmark.svg chrome://homura/content/branding/homura-wordmark.svg
override chrome://branding/content/aboutDialog.css chrome://homura/content/branding/aboutDialog.css
override chrome://branding/content/document.ico chrome://homura/content/branding/document.ico
override chrome://branding/content/document_pdf.svg chrome://homura/content/branding/about-logo.svg
override chrome://branding/content/favicon.ico chrome://homura/content/branding/favicon.ico
override chrome://activity-stream/content/data/content/assets/splash-logo.svg chrome://homura/content/branding/about-logo.svg
override chrome://global/skin/illustrations/no-connection.svg chrome://homura/content/branding/about-logo.svg
override chrome://global/skin/illustrations/error-malformed-url.svg chrome://homura/content/branding/about-logo.svg
override chrome://global/skin/illustrations/kit-in-circle.svg chrome://homura/content/branding/about-logo.svg
override chrome://branding/locale/brand.ftl chrome://homura/content/branding-locale/brand.ftl
override chrome://branding/locale/brand.dtd chrome://homura/content/branding-locale/brand.dtd
override chrome://branding/locale/brand.properties chrome://homura/content/branding-locale/brand.properties
"@ | Set-Content -Encoding Ascii (Join-Path $EngineDir "homura-chrome.manifest")

# 5. Stage & SHA-256 verify external uBlock Origin XPI (GPLv3 external extension)
if (-not $SkipUblock) {
    $Seed = Get-Content "$RepoRoot\browser\homura\config\ublock_seed.json" -Raw | ConvertFrom-Json
    $XpiPath = Join-Path $ExtDir "$($Seed.extension_id).xpi"
    if (-not (Test-Path $XpiPath)) {
        Write-Host "==> Downloading verified uBlock Origin XPI..." -ForegroundColor Cyan
        curl.exe -L --fail --retry 3 -o $XpiPath $Seed.download_url
    }
    if ($Seed.sha256 -and ($Seed.sha256 -ne "verify-on-release")) {
        $ActualHash = (Get-FileHash -Algorithm SHA256 $XpiPath).Hash.ToLowerInvariant()
        $ExpectedHash = $Seed.sha256.ToLowerInvariant()
        if ($ActualHash -ne $ExpectedHash) {
            Remove-Item -Force $XpiPath
            throw "uBlock Origin XPI SHA-256 mismatch! Expected $ExpectedHash, got $ActualHash"
        }
        Write-Host "  [verified] uBlock Origin SHA-256 OK" -ForegroundColor Green
    }
}

# 5b. Stage Open-Source License, Legal & Privacy Notices into portable root
foreach ($docFile in @("LICENSE", "NOTICE.md", "PRIVACY.md", "TERMS.md", "SECURITY.md")) {
    $docSrc = Join-Path $RepoRoot $docFile
    if (Test-Path $docSrc) {
        Copy-Item $docSrc (Join-Path $OutputDir $docFile) -Force
    }
}

# 6. Create portable launcher + branded Windows shortcut
Copy-Item "$RepoRoot\scripts\portable_launcher.bat" (Join-Path $OutputDir "Launch-Homura-Portable.bat") -Force

$Wsh = New-Object -ComObject WScript.Shell
$Shortcut = $Wsh.CreateShortcut((Join-Path $OutputDir "Homura Portable.lnk"))
$Shortcut.TargetPath = (Join-Path $OutputDir "homura\homura.exe")
$Shortcut.Arguments = "--no-remote --profile `"$ProfileDir`""
$Shortcut.WorkingDirectory = (Join-Path $OutputDir "homura")
$Shortcut.IconLocation = (Join-Path $EngineDir "homura.ico")
$Shortcut.Description = "Homura Browser — Dark Flames Portable Edition"
$Shortcut.Save()

# 7. Embed Homura PE icon directly into homura.exe (must run after any exe rename and while homura.exe is not running)
if (Test-Path $HomuraExe) {
    & "$PSScriptRoot\set_pe_icon.ps1" -ExePath $HomuraExe -IcoPath "$RepoRoot\branding\homura\homura.ico"
}

Write-Host "`n==> Homura Stage-1 Portable assembled cleanly!" -ForegroundColor Green
Write-Host "    Launch via: $OutputDir\Homura Portable.lnk  (or Launch-Homura-Portable.bat)" -ForegroundColor Green
