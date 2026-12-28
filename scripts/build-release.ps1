$ErrorActionPreference = "Stop"

# Read version directly from Cargo.toml so installer always includes the version number!
$cargoToml = Get-Content (Join-Path $PSScriptRoot "..\Cargo.toml") -Raw
if ($cargoToml -match '(?m)^version\s*=\s*"([^"]+)"') {
  $version = $matches[1]
} else {
  Write-Error "Unable to read version from Cargo.toml"
  exit 1
}

Write-Host "=== Building STRYX v$version release binaries ===" -ForegroundColor Cyan
cargo build --release --bin stryx --bin stryx-uninstall
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== Building STRYX v$version Setup installer ===" -ForegroundColor Cyan
cargo build --release --features installer --bin stryx-setup
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$dist = Join-Path $PSScriptRoot "..\dist"
New-Item -ItemType Directory -Force -Path $dist | Out-Null

# Clean old unversioned or previous installer binaries in dist/
Get-ChildItem $dist -Filter "*.exe" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue

$installerName = "STRYX-Setup-$version-x64.exe"
Copy-Item "target\release\stryx-setup.exe" (Join-Path $dist $installerName) -Force

Write-Host "=== Artifacts ===" -ForegroundColor Green
Get-ChildItem $dist | Select-Object Name, @{Name="MB"; Expression={[Math]::Round($_.Length / 1MB, 2)}}
