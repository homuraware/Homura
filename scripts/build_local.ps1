<#
.SYNOPSIS
    Local Windows Build Helper for Homura (Path 3 C++/Rust Source Fork).
.DESCRIPTION
    Applies Homura patches and overlay to a local gecko-dev checkout, runs audit checks,
    and invokes MozillaBuild mach to produce a Windows x64 Portable zip.
#>
param(
    [string]$GeckoDir = "C:\gecko-dev",
    [string]$MozillaBuild = "C:\mozilla-build",
    [switch]$FetchUblock = $true
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot

Write-Host "==> Auditing Homura prefs, policies, and branding icons..." -ForegroundColor DarkRed
node "$RepoRoot\scripts\build_branding_icons.mjs"
node --test "$RepoRoot\harness\tests\*.test.mjs"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if (-not (Test-Path $MozillaBuild)) {
    Write-Warning "MozillaBuild not found at $MozillaBuild. Use the GitHub Actions workflow (.github/workflows/build-win64-portable.yml) or install MozillaBuild + VS C++ + Rust first."
    exit 1
}

if (-not (Test-Path $GeckoDir)) {
    Write-Warning "Gecko checkout not found at $GeckoDir. Clone mozilla-esr before building locally."
    exit 1
}

$fetchFlag = if ($FetchUblock) { "--fetch-ublock" } else { "" }
python "$RepoRoot\scripts\apply_patches.py" --gecko-dir $GeckoDir $fetchFlag

Write-Host "==> Launching mach build inside MozillaBuild..." -ForegroundColor DarkYellow
& "$MozillaBuild\start-shell.bat" -c "cd '$GeckoDir' && ./mach build && ./mach package"
