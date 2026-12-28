$ErrorActionPreference = "Stop"

Write-Host "=== Building STRYX release binaries ===" -ForegroundColor Cyan
cargo build --release --bin stryx --bin stryx-uninstall
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== Building STRYX Setup installer ===" -ForegroundColor Cyan
cargo build --release --features installer --bin stryx-setup
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$dist = Join-Path $PSScriptRoot "..\dist"
New-Item -ItemType Directory -Force -Path $dist | Out-Null

# Setup-only distribution (no portable exe)
Remove-Item (Join-Path $dist "stryx-portable-x64.exe") -Force -ErrorAction SilentlyContinue
Copy-Item "target\release\stryx-setup.exe" (Join-Path $dist "STRYX-Setup-x64.exe") -Force

Write-Host "=== Artifacts ===" -ForegroundColor Green
Get-ChildItem $dist | Select-Object Name, @{Name="MB"; Expression={[Math]::Round($_.Length / 1MB, 2)}}
