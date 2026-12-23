param(
    [string]$Target = "win",
    [switch]$Rebuild,
    [switch]$SkipHardening
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot

if ($Rebuild) {
    Write-Host "Cleaning apps/desktop/dist before fresh rebuild..." -ForegroundColor Cyan
    $deskDist = Join-Path $RootDir "apps\desktop\dist"
    if (Test-Path $deskDist) { Remove-Item $deskDist -Recurse -Force }
    $deskTsInfo = Join-Path $RootDir "apps\desktop\tsconfig.tsbuildinfo"
    if (Test-Path $deskTsInfo) { Remove-Item $deskTsInfo -Force }

    Write-Host "Rebuilding workspace packages for installer..." -ForegroundColor Cyan
    $pkgs = @("@officex/icons", "@officex/registry", "@officex/api-client", "@officex/desktop-runtime", "@officex/window-manager", "@officex/updater", "@officex/spreadsheet-core", "@officex/presentation-core", "@officex/launcher", "@officex/word", "@officex/excel", "@officex/powerpoint", "@officex/ai", "@officex/settings", "@officex/updater-ui", "@officex/recovery-ui", "@officex/desktop")
    foreach ($p in $pkgs) {
        pnpm --filter $p build
        if ($LASTEXITCODE -ne 0) { throw "Build failed for $p" }
    }
}

if (-not $SkipHardening) {
    Write-Host "[HARDEN] Obfuscating preload & renderer release bundles..." -ForegroundColor Cyan
    node (Join-Path $RootDir "scripts\obfuscate-release.mjs") "--target=all"
    if ($LASTEXITCODE -ne 0) { throw "Obfuscation failed" }

    Write-Host "[HARDEN] Compiling main process to Bytenode V8 bytecode (.jsc)..." -ForegroundColor Cyan
    node (Join-Path $RootDir "scripts\compile-bytenode.mjs")
    if ($LASTEXITCODE -ne 0) { throw "Bytenode compilation failed" }
} else {
    Write-Host "[WARN] -SkipHardening enabled; building unhardened installer." -ForegroundColor Yellow
}

Write-Host "Building Talos Office Installer for $Target..."
if ($env:CSC_LINK) {
    Write-Host "[SIGN] Code Signing certificate detected via CSC_LINK." -ForegroundColor Green
} else {
    Write-Host "[INFO] CSC_LINK not set - building unsigned installer." -ForegroundColor Yellow
}

if ($Target -eq "win") {
    pnpm --filter @officex/desktop exec electron-builder --win --x64
    if ($LASTEXITCODE -eq 0) {
        $builtExe = Join-Path (Split-Path -Parent $PSScriptRoot) "release\TalosOffice-Installer.exe"
        $setupExe = Join-Path (Split-Path -Parent $PSScriptRoot) "release\Setup.exe"
        if (Test-Path $builtExe) {
            if (Test-Path $setupExe) { Remove-Item $setupExe -Force }
            Move-Item -Path $builtExe -Destination $setupExe -Force
            Write-Host "Renamed installer -> $setupExe" -ForegroundColor Green
        }
        $blockmap = "$builtExe.blockmap"
        if (Test-Path $blockmap) { Remove-Item $blockmap -Force }
    }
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
