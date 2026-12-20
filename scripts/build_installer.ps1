<#
.SYNOPSIS
    Compiles Homura's custom Tour-themed WPF Windows Setup installer (Homura-Setup-win64.exe).
.DESCRIPTION
    Uses Windows built-in .NET Framework 4.8 C# compiler (csc.exe) so no external
    toolchain is required. When -PayloadZip is provided, embeds the entire compiled
    Homura-Portable-win64.zip offline payload inside Homura-Setup-win64.exe.
#>
param(
    [string]$PayloadZip = "",
    [string]$OutExe = "Homura-Setup-win64.exe",
    [switch]$AllowPreviewWithoutPayload = $false
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$Csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $Csc)) {
    throw ".NET Framework csc.exe not found at $Csc"
}

$WpfDir = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\WPF"
$SrcCs = Join-Path $RepoRoot "installer\HomuraSetup.cs"
$IconPath = Join-Path $RepoRoot "branding\homura\homura.ico"
$LogoPath = Join-Path $RepoRoot "branding\homura\default256.png"

if (-not (Test-Path $SrcCs)) { throw "Missing installer source: $SrcCs" }
if (-not (Test-Path $IconPath)) { throw "Missing icon: $IconPath" }
if (-not (Test-Path $LogoPath)) { throw "Missing logo PNG: $LogoPath" }

$args = @(
    "/nologo",
    "/target:winexe",
    "/optimize+",
    "/platform:x64",
    "/win32icon:$IconPath",
    "/out:$OutExe",
    "/r:System.dll",
    "/r:System.Core.dll",
    "/r:System.IO.Compression.dll",
    "/r:System.IO.Compression.FileSystem.dll",
    "/r:System.Xaml.dll",
    "/r:$WpfDir\PresentationCore.dll",
    "/r:$WpfDir\PresentationFramework.dll",
    "/r:$WpfDir\WindowsBase.dll",
    "/resource:$LogoPath,HomuraLogo.png"
)

if (-not [string]::IsNullOrWhiteSpace($PayloadZip)) {
    if (-not (Test-Path $PayloadZip)) {
        throw "Payload zip not found: $PayloadZip"
    }
    $absZip = (Resolve-Path $PayloadZip).Path
    $args += "/resource:$absZip,HomuraPayload.zip"
} elseif (-not $AllowPreviewWithoutPayload) {
    throw "Pass -PayloadZip <path> or -AllowPreviewWithoutPayload for standalone UI preview compilation."
}

$args += $SrcCs
Write-Host "==> Compiling custom Tour-themed Homura installer -> $OutExe" -ForegroundColor DarkRed
& $Csc @args
if ($LASTEXITCODE -ne 0) {
    throw "csc.exe failed compiling HomuraSetup.cs with exit code $LASTEXITCODE"
}

$sha = (Get-FileHash $OutExe -Algorithm SHA256).Hash.ToLower()
$name = [System.IO.Path]::GetFileName($OutExe)
"$sha  $name" | Out-File -Encoding ascii -NoNewline "$OutExe.sha256"
Write-Host "==> Built $OutExe ($([math]::Round((Get-Item $OutExe).Length / 1KB, 1)) KB, sha256=$($sha.Substring(0, 16))...)" -ForegroundColor Green
