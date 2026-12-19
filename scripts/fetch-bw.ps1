$ErrorActionPreference = "Stop"

$Version = "2026.11.2"
$Url = "https://github.com/bitwarden/clients/releases/download/cli-v$Version/bw-oss-windows-$Version.zip"
$Root = Split-Path -Parent $PSScriptRoot
$BinDir = Join-Path $Root "src-tauri\binaries"
$ZipPath = Join-Path $env:TEMP "bw-oss-windows-$Version.zip"
$ExtractDir = Join-Path $env:TEMP "bw-oss-windows-$Version"

New-Item -ItemType Directory -Force -Path $BinDir | Out-Null

Write-Host "Downloading official Bitwarden CLI v$Version..."
Invoke-WebRequest -Uri $Url -OutFile $ZipPath

if (Test-Path $ExtractDir) { Remove-Item $ExtractDir -Recurse -Force }
Expand-Archive -Path $ZipPath -DestinationPath $ExtractDir -Force

$BwExe = Join-Path $ExtractDir "bw.exe"
if (-not (Test-Path $BwExe)) {
    throw "bw.exe was not found inside the downloaded archive."
}

Copy-Item $BwExe (Join-Path $BinDir "bw-x86_64-pc-windows-msvc.exe") -Force
Copy-Item $BwExe (Join-Path $BinDir "bw-x86_64-pc-windows-gnu.exe") -Force

Remove-Item $ZipPath -Force -ErrorAction SilentlyContinue
Remove-Item $ExtractDir -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "Done. Bundled sidecar binaries placed in src-tauri\binaries\"
