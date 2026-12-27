<#
.SYNOPSIS
    Builds, bumps, and optionally publishes dual-tier Homura Browser releases
    (UI Hotfix ~23 MB and/or Full Core Zip + Setup EXE) plus `homura-update-manifest.json`
    for wireless GitHub push updates to friends' portable & installed builds.
.EXAMPLE
    # Build a small wireless UI hotfix from current repo changes (no full C++ compile):
    .\scripts\publish_release.ps1 -Version 0.9.1-beta.1 -Mode hotfix -Notes "New Theme Forge cards"
.EXAMPLE
    # Build and push a mandatory security patch with full binaries to GitHub Releases:
    .\scripts\publish_release.ps1 -Version 0.9.2 -Mode full -SecurityPatch -Advisory "Core security fixes (Gecko ESR 140.18)." -Publish
#>
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$')]
    [string]$Version,

    [ValidateSet("hotfix", "full")]
    [string]$Mode = "hotfix",

    [string]$GeckoDir = "F:\gecko-dev",
    [string]$PortableDir = "F:\Homura-Portable",
    [string]$RepoSlug = "homuraware/Homura",

    [switch]$SecurityPatch = $false,
    [string]$Advisory = "",
    [string]$Notes = "",
    [string]$MinCompatibleVersion = "",
    [switch]$SkipBuild = $false,
    [switch]$CompileFull = $false,
    [switch]$Publish = $false,
    [switch]$PushTag = $false,
    [string]$GitHubToken = $env:GITHUB_TOKEN
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Update-VersionConstants([string]$newVer) {
    $updaterCore = Join-Path $RepoRoot "browser\homura\shared\updater-core.mjs"
    $coreTxt = [System.IO.File]::ReadAllText($updaterCore, (New-Object System.Text.UTF8Encoding($false)))
    $coreTxt = [regex]::Replace($coreTxt, 'export const HOMURA_VERSION = "[^"]+";', "export const HOMURA_VERSION = `"$newVer`";", 1)
    [System.IO.File]::WriteAllText($updaterCore, $coreTxt, (New-Object System.Text.UTF8Encoding($false)))

    $bridge = Join-Path $RepoRoot "browser\homura\pages\shared\homura-ui-bridge.js"
    $bridgeTxt = [System.IO.File]::ReadAllText($bridge, (New-Object System.Text.UTF8Encoding($false)))
    $bridgeTxt = [regex]::Replace($bridgeTxt, 'currentVersion: "[^"]+",', "currentVersion: `"$newVer (Gecko Engine)`",", 1)
    [System.IO.File]::WriteAllText($bridge, $bridgeTxt, (New-Object System.Text.UTF8Encoding($false)))

    $settingsHtml = Join-Path $RepoRoot "browser\homura\pages\settings\homura-settings.xhtml"
    $htmlTxt = [System.IO.File]::ReadAllText($settingsHtml, (New-Object System.Text.UTF8Encoding($false)))
    $htmlTxt = [regex]::Replace($htmlTxt, '(<strong id="current-version-label">)[^<]*(</strong>)', "`${1}$newVer`${2}", 1)
    [System.IO.File]::WriteAllText($settingsHtml, $htmlTxt, (New-Object System.Text.UTF8Encoding($false)))

    $legalHtml = Join-Path $RepoRoot "browser\homura\pages\legal\homura-legal.xhtml"
    if (Test-Path -LiteralPath $legalHtml) {
        $legalTxt = [System.IO.File]::ReadAllText($legalHtml, (New-Object System.Text.UTF8Encoding($false)))
        $legalTxt = [regex]::Replace($legalTxt, '(<span[^>]*id="hl-version-badge"[^>]*>)Homura [^<]*(</span>)', "`${1}Homura $newVer`${2}", 1)
        [System.IO.File]::WriteAllText($legalHtml, $legalTxt, (New-Object System.Text.UTF8Encoding($false)))
    }

    $setupCs = Join-Path $RepoRoot "installer\HomuraSetup.cs"
    if (Test-Path -LiteralPath $setupCs) {
        $csTxt = [System.IO.File]::ReadAllText($setupCs, (New-Object System.Text.UTF8Encoding($false)))
        $csTxt = [regex]::Replace($csTxt, 'key\.SetValue\("DisplayVersion",\s*"[^"]+"\);', "key.SetValue(`"DisplayVersion`", `"$newVer`");", 1)
        [System.IO.File]::WriteAllText($setupCs, $csTxt, (New-Object System.Text.UTF8Encoding($false)))
    }
}

function Invoke-MozillaBuild([string]$bashCmd) {
    $env:USE_MINTTY = "0"
    $env:MSYS2_PATH_TYPE = "inherit"
    if (-not $env:MOZILLABUILD) { $env:MOZILLABUILD = "F:\mozilla-build" }
    if (-not $env:MOZBUILD_STATE_PATH) { $env:MOZBUILD_STATE_PATH = "F:\.mozbuild" }
    if (-not $env:RUSTUP_HOME) { $env:RUSTUP_HOME = "F:\rust\.rustup" }
    if (-not $env:CARGO_HOME) { $env:CARGO_HOME = "F:\rust\.cargo" }
    $env:MACH_HIDE_DEV_DRIVE_SUGGESTION = "1"
    if (-not $env:VC_PATH) {
        $msvcRoot = Get-ChildItem "C:\Program Files\Microsoft Visual Studio\2022\*\VC\Tools\MSVC\*" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
        if ($msvcRoot) { $env:VC_PATH = $msvcRoot.FullName }
    }
    if (-not $env:WINDOWSSDKDIR -and (Test-Path "C:\Program Files (x86)\Windows Kits\10\Include")) {
        $env:WINDOWSSDKDIR = "C:\Program Files (x86)\Windows Kits\10"
    }
    $env:PATH = "F:\rust\.cargo\bin;F:\tools\llvm\bin;F:\tools\nasm;F:\tools\make\bin;$env:PATH"
    & "$env:MOZILLABUILD\start-shell.bat" -c $bashCmd
    if ($LASTEXITCODE -ne 0) {
        throw "MozillaBuild command failed with exit code ${LASTEXITCODE}: $bashCmd"
    }
}

function Write-Sha256File([string]$filePath) {
    $sha = (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash.ToLower()
    $name = [System.IO.Path]::GetFileName($filePath)
    "$sha  $name" | Out-File -Encoding ascii -NoNewline "$filePath.sha256"
    return $sha
}

function Get-IniVersion([string]$appDir) {
    $ini = Join-Path $appDir "application.ini"
    if (Test-Path -LiteralPath $ini) {
        foreach ($line in (Get-Content -LiteralPath $ini)) {
            if ($line -match '^Version=(.+)$') { return $Matches[1].Trim() }
        }
    }
    return "153.9.0"
}

Write-Host "==> Preparing Homura release v$Version (mode=$Mode, security=$($SecurityPatch.IsPresent))" -ForegroundColor Cyan
Update-VersionConstants $Version

Set-Location $RepoRoot
node --test harness/tests/*.test.mjs
if ($LASTEXITCODE -ne 0) { throw "Unit tests failed after version bump." }
python scripts/audit_prefs.py
if ($LASTEXITCODE -ne 0) { throw "Preference audit failed." }

$geckoUnix = $GeckoDir -replace '\\', '/'
$mirrorTarget = Join-Path $GeckoDir "browser\components\homura"
$objDistZip = Get-ChildItem (Join-Path $GeckoDir "obj-homura-win64\dist\homura-*.win64.zip") -ErrorAction SilentlyContinue | Select-Object -First 1

if (-not $SkipBuild) {
    if (-not (Test-Path -LiteralPath $GeckoDir)) {
        throw "Gecko source directory not found: $GeckoDir (pass -SkipBuild to package from existing $PortableDir)"
    }
    robocopy (Join-Path $RepoRoot "browser\homura") $mirrorTarget /MIR /NFL /NDL /NJH /NJS | Out-Null
    if ($LASTEXITCODE -gt 7) { throw "robocopy mirror failed ($LASTEXITCODE)" }

    if ($Mode -eq "full" -and $CompileFull) {
        Invoke-MozillaBuild "cd '$geckoUnix' && ./mach build && F:/tools/make/bin/make.exe -C obj-homura-win64/browser/installer make-package-internal"
    } else {
        Invoke-MozillaBuild "cd '$geckoUnix' && ./mach build faster && F:/tools/make/bin/make.exe -C obj-homura-win64/browser/installer make-package-internal"
    }
    $objDistZip = Get-ChildItem (Join-Path $GeckoDir "obj-homura-win64\dist\homura-*.win64.zip") -ErrorAction SilentlyContinue | Select-Object -First 1
}

$tmpWork = Join-Path $RepoRoot ".release_tmp"
if (Test-Path -LiteralPath $tmpWork) { Remove-Item -LiteralPath $tmpWork -Recurse -Force }
New-Item -ItemType Directory -Path $tmpWork -Force | Out-Null

try {
    $appSourceDir = Join-Path $tmpWork "app_src\homura"
    if ($objDistZip -and -not $SkipBuild) {
        $extractZip = Join-Path $tmpWork "dist_unpack"
        Expand-Archive -LiteralPath $objDistZip.FullName -DestinationPath $extractZip -Force
        New-Item -ItemType Directory -Path (Split-Path -Parent $appSourceDir) -Force | Out-Null
        Move-Item -LiteralPath (Join-Path $extractZip "homura") -Destination $appSourceDir -Force
        $ublockXpi = Join-Path $PortableDir "homura\distribution\extensions\uBlock0@raymondhill.net.xpi"
        New-Item -ItemType Directory -Path (Join-Path $appSourceDir "distribution\extensions") -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path $RepoRoot "browser\homura\config\homura_policies.json") -Destination (Join-Path $appSourceDir "distribution\policies.json") -Force
        if (Test-Path -LiteralPath $ublockXpi) {
            Copy-Item -LiteralPath $ublockXpi -Destination (Join-Path $appSourceDir "distribution\extensions\uBlock0@raymondhill.net.xpi") -Force
        }
        & (Join-Path $RepoRoot "scripts\set_pe_icon.ps1") -ExePath (Join-Path $appSourceDir "homura.exe") -IcoPath (Join-Path $RepoRoot "branding\homura\homura.ico")
    } elseif (Test-Path -LiteralPath (Join-Path $PortableDir "homura\homura.exe")) {
        Copy-Item -LiteralPath (Join-Path $PortableDir "homura") -Destination $appSourceDir -Recurse -Force
    } else {
        throw "No compiled homura application found to package."
    }

    $geckoBase = Get-IniVersion $appSourceDir
    $tag = "v$Version"
    $dlBase = "https://github.com/$RepoSlug/releases/download/$tag"

    # Always generate lightweight UI/omni hotfix package (fast ~23 MB wireless updates)
    $hotfixStage = Join-Path $tmpWork "hotfix_stage"
    New-Item -ItemType Directory -Path (Join-Path $hotfixStage "homura\browser") -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $hotfixStage "homura\distribution") -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $appSourceDir "omni.ja") -Destination (Join-Path $hotfixStage "homura\omni.ja") -Force
    Copy-Item -LiteralPath (Join-Path $appSourceDir "browser\omni.ja") -Destination (Join-Path $hotfixStage "homura\browser\omni.ja") -Force
    [System.IO.File]::WriteAllText((Join-Path $hotfixStage "homura\browser\.purgecaches"), "1", (New-Object System.Text.UTF8Encoding($false)))
    Copy-Item -LiteralPath (Join-Path $RepoRoot "browser\homura\config\homura_policies.json") -Destination (Join-Path $hotfixStage "homura\distribution\policies.json") -Force
    foreach ($legal in @("LICENSE", "NOTICE.md", "PRIVACY.md", "SECURITY.md", "TERMS.md")) {
        Copy-Item -LiteralPath (Join-Path $RepoRoot $legal) -Destination (Join-Path $hotfixStage $legal) -Force
    }
    $hotfixZip = Join-Path $RepoRoot "Homura-Hotfix-win64.zip"
    if (Test-Path -LiteralPath $hotfixZip) { Remove-Item -LiteralPath $hotfixZip -Force }
    [System.IO.Compression.ZipFile]::CreateFromDirectory($hotfixStage, $hotfixZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
    $hotfixSha = Write-Sha256File $hotfixZip
    $hotfixSize = (Get-Item -LiteralPath $hotfixZip).Length
    Write-Host "==> Built Hotfix package: Homura-Hotfix-win64.zip ($([math]::Round($hotfixSize / 1MB, 1)) MB)" -ForegroundColor Green

    $packagesObj = [ordered]@{
        hotfix = [ordered]@{
            name = "Homura-Hotfix-win64.zip"
            url = "$dlBase/Homura-Hotfix-win64.zip"
            sha256 = $hotfixSha
            sha256Url = "$dlBase/Homura-Hotfix-win64.zip.sha256"
            size = $hotfixSize
            requiresBaseVersion = $geckoBase
            minCompatibleVersion = $MinCompatibleVersion
        }
    }

    $uploadAssets = @(
        $hotfixZip,
        "$hotfixZip.sha256"
    )

    if ($Mode -eq "full") {
        $fullStage = Join-Path $tmpWork "full_stage"
        New-Item -ItemType Directory -Path (Join-Path $fullStage "data\profile") -Force | Out-Null
        Copy-Item -LiteralPath $appSourceDir -Destination (Join-Path $fullStage "homura") -Recurse -Force
        Copy-Item -LiteralPath (Join-Path $RepoRoot "scripts\portable_launcher.bat") -Destination (Join-Path $fullStage "Launch-Homura-Portable.bat") -Force
        foreach ($legal in @("LICENSE", "NOTICE.md", "PRIVACY.md", "SECURITY.md", "TERMS.md")) {
            Copy-Item -LiteralPath (Join-Path $RepoRoot $legal) -Destination (Join-Path $fullStage $legal) -Force
        }
        node (Join-Path $RepoRoot "scripts\audit_portable_release.mjs") --dir (Join-Path $fullStage "homura") --portable-root $fullStage --require-legal-root
        if ($LASTEXITCODE -ne 0) { throw "Portable release audit failed on full stage." }

        $fullZip = Join-Path $RepoRoot "Homura-Portable-win64.zip"
        if (Test-Path -LiteralPath $fullZip) { Remove-Item -LiteralPath $fullZip -Force }
        [System.IO.Compression.ZipFile]::CreateFromDirectory($fullStage, $fullZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
        $fullSha = Write-Sha256File $fullZip
        $fullSize = (Get-Item -LiteralPath $fullZip).Length

        $setupExe = Join-Path $RepoRoot "Homura-Setup-win64.exe"
        & (Join-Path $RepoRoot "scripts\build_installer.ps1") -PayloadZip $fullZip -OutExe $setupExe

        $packagesObj["full"] = [ordered]@{
            name = "Homura-Portable-win64.zip"
            url = "$dlBase/Homura-Portable-win64.zip"
            sha256 = $fullSha
            sha256Url = "$dlBase/Homura-Portable-win64.zip.sha256"
            size = $fullSize
        }
        $uploadAssets += @($fullZip, "$fullZip.sha256", $setupExe, "$setupExe.sha256")
    }

    $manifest = [ordered]@{
        schema = 1
        version = $Version
        geckoVersion = $geckoBase
        title = if ($SecurityPatch) { "Homura $tag [SECURITY]" } else { "Homura $tag" }
        channel = if ($SecurityPatch) { "security" } else { "beta" }
        mandatorySecurity = [bool]$SecurityPatch
        minSafeVersion = if ($SecurityPatch) { $Version } else { "" }
        securityAdvisory = if ($Advisory) { $Advisory } elseif ($SecurityPatch) { "Critical security update for Homura Browser (core engine $geckoBase)." } else { "" }
        releaseNotes = if ($Notes) { $Notes } else { "Homura $Version wireless update package." }
        publishedAt = (Get-Date).ToUniversalTime().ToString("o")
        htmlUrl = "https://github.com/$RepoSlug/releases/tag/$tag"
        packages = $packagesObj
    }

    $manifestPath = Join-Path $RepoRoot "homura-update-manifest.json"
    [System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
    $uploadAssets += $manifestPath
    Write-Host "==> Wrote manifest: $manifestPath" -ForegroundColor Cyan

    if ($PushTag) {
        git -C $RepoRoot add browser/homura/shared/updater-core.mjs browser/homura/pages/shared/homura-ui-bridge.js browser/homura/pages/settings/homura-settings.xhtml
        git -C $RepoRoot commit -m "Release $tag" | Out-Null
        git -C $RepoRoot tag -a $tag -m "$($manifest.title)"
        git -C $RepoRoot push origin HEAD --tags
        Write-Host "==> Pushed git tag $tag to origin." -ForegroundColor Green
    }

    if ($Publish) {
        if ([string]::IsNullOrWhiteSpace($GitHubToken)) {
            $ghExe = Get-Command gh -ErrorAction SilentlyContinue
            if ($ghExe) {
                Write-Host "==> Publishing release $tag via authenticated GitHub CLI (gh)..." -ForegroundColor Yellow
                $relNotes = if ($SecurityPatch) { "[SECURITY] $($manifest.securityAdvisory)`n`n$($manifest.releaseNotes)" } else { $manifest.releaseNotes }
                $exists = $false
                & $ghExe.Source release view $tag --repo $RepoSlug 2>$null | Out-Null
                if ($LASTEXITCODE -eq 0) { $exists = $true }
                if ($exists) {
                    & $ghExe.Source release upload $tag @uploadAssets --repo $RepoSlug --clobber
                } else {
                    & $ghExe.Source release create $tag @uploadAssets --repo $RepoSlug --title $manifest.title --notes $relNotes
                }
                if ($LASTEXITCODE -ne 0) { throw "gh release publish failed with exit code $LASTEXITCODE" }
                Write-Host "==> Published GitHub Release: https://github.com/$RepoSlug/releases/tag/$tag" -ForegroundColor Green
                return
            }
            throw "Sign into GitHub CLI ('gh auth login') or set `$env:GITHUB_TOKEN (or pass -GitHubToken) to publish releases."
        }
        $headers = @{
            Authorization = "Bearer $GitHubToken"
            Accept = "application/vnd.github+json"
            "User-Agent" = "Homura-Release-Publisher"
        }
        $relBody = @{
            tag_name = $tag
            name = $manifest.title
            body = $(if ($SecurityPatch) { "[SECURITY] $($manifest.securityAdvisory)`n`n$($manifest.releaseNotes)" } else { $manifest.releaseNotes })
            draft = $false
            prerelease = $false
        } | ConvertTo-Json -Depth 4
        $rel = Invoke-RestMethod -Method Post -Uri "https://api.github.com/repos/$RepoSlug/releases" -Headers $headers -Body $relBody -ContentType "application/json"
        $uploadBase = ($rel.upload_url -replace '\{\?name,label\}$', '')
        foreach ($assetPath in $uploadAssets) {
            $assetName = [System.IO.Path]::GetFileName($assetPath)
            Write-Host "  Uploading $assetName..." -ForegroundColor Yellow
            Invoke-RestMethod -Method Post -Uri "$uploadBase?name=$([uri]::EscapeDataString($assetName))" -Headers @{
                Authorization = "Bearer $GitHubToken"
                "Content-Type" = "application/octet-stream"
                "User-Agent" = "Homura-Release-Publisher"
            } -InFile $assetPath | Out-Null
        }
        Write-Host "==> Published GitHub Release: $($rel.html_url)" -ForegroundColor Green
    } else {
        Write-Host "`nRelease files ready in $RepoRoot :" -ForegroundColor Yellow
        foreach ($f in $uploadAssets) {
            Write-Host "  - $([System.IO.Path]::GetFileName($f))"
        }
        Write-Host "To push wirelessly to friends, upload those files to https://github.com/$RepoSlug/releases/tag/$tag (or re-run with -Publish & `$env:GITHUB_TOKEN)." -ForegroundColor Gray
    }
} finally {
    if (Test-Path -LiteralPath $tmpWork) { Remove-Item -LiteralPath $tmpWork -Recurse -Force -ErrorAction SilentlyContinue }
}
