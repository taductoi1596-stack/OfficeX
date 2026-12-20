param(
    [string]$Target = "win",
    [switch]$Rebuild
)

$ErrorActionPreference = "Stop"

if ($Rebuild) {
    Write-Host "Rebuilding workspace packages for installer..." -ForegroundColor Cyan
    $pkgs = @("@officex/icons", "@officex/registry", "@officex/api-client", "@officex/desktop-runtime", "@officex/updater", "@officex/launcher", "@officex/word", "@officex/excel", "@officex/powerpoint", "@officex/ai", "@officex/settings", "@officex/updater-ui", "@officex/recovery-ui", "@officex/desktop")
    foreach ($p in $pkgs) {
        pnpm --filter $p build
        if ($LASTEXITCODE -ne 0) { throw "Build failed for $p" }
    }
}

Write-Host "Building Talos Office Installer for $Target..."
if ($env:CSC_LINK) {
    Write-Host "[SIGN] Code Signing certificate detected via CSC_LINK." -ForegroundColor Green
} else {
    Write-Host "[INFO] CSC_LINK not set - building unsigned installer." -ForegroundColor Yellow
}

if ($Target -eq "win") {
    pnpm --filter @officex/desktop exec electron-builder --win --x64
} elseif ($Target -eq "mac") {
    pnpm --filter @officex/desktop exec electron-builder --mac
} elseif ($Target -eq "linux") {
    pnpm --filter @officex/desktop exec electron-builder --linux --x64
} else {
    Write-Host "Unknown target: $Target (supported: win, mac, linux)"
    exit 1
}

if ($LASTEXITCODE -eq 0) {
    Write-Host "Installer built successfully!" -ForegroundColor Green
} else {
    Write-Host "Build failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
}
