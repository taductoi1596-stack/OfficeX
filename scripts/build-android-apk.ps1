# Build Talos Office Android debug APK (sideload)
param(
  [switch]$SkipWebBuild
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$mobileDir = Join-Path $root 'apps\mobile'
$androidDir = Join-Path $mobileDir 'android'
$releaseDir = Join-Path $root 'release'

# Pin JDK 21 (required by Capacitor 7 / Android Gradle Plugin 8.x)
$jdk21 = 'C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot'
if (-not (Test-Path $jdk21)) {
  $jbr = 'C:\Program Files\Android\Android Studio\jbr'
  if (Test-Path $jbr) { $jdk21 = $jbr } else { throw 'JDK 21 not found!' }
}
$env:JAVA_HOME = $jdk21
$env:PATH = "$jdk21\bin;$env:PATH"

$sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
if (-not (Test-Path $sdk)) { throw "Android SDK not found at $sdk" }
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk

Write-Host "[INFO] JAVA_HOME = $env:JAVA_HOME" -ForegroundColor Cyan
Write-Host "[INFO] ANDROID_HOME = $env:ANDROID_HOME" -ForegroundColor Cyan

Set-Location $mobileDir
if (-not $SkipWebBuild) {
  Write-Host '[INFO] Building Vite web bundle...' -ForegroundColor Cyan
  .\node_modules\.bin\vite.cmd build
  if ($LASTEXITCODE -ne 0) { throw "Vite build failed ($LASTEXITCODE)" }
}

Write-Host '[INFO] Syncing Capacitor Android assets...' -ForegroundColor Cyan
.\node_modules\.bin\cap.cmd sync android
if ($LASTEXITCODE -ne 0) { throw "Capacitor sync failed ($LASTEXITCODE)" }

# Ensure local.properties points to SDK
$escapedSdk = $sdk.Replace('\', '\\')
Set-Content -Path (Join-Path $androidDir 'local.properties') -Value "sdk.dir=$escapedSdk" -Encoding ASCII

Set-Location $androidDir
Write-Host '[INFO] Running Gradle assembleDebug...' -ForegroundColor Cyan
.\gradlew.bat assembleDebug --no-daemon
if ($LASTEXITCODE -ne 0) { throw "Gradle assembleDebug failed ($LASTEXITCODE)" }

$builtApk = Join-Path $androidDir 'app\build\outputs\apk\debug\app-debug.apk'
if (-not (Test-Path $builtApk)) { throw "APK not found at $builtApk" }

New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
$destApk = Join-Path $releaseDir 'Talos-Office-v1.0.0-debug.apk'
Copy-Item -Path $builtApk -Destination $destApk -Force

$sizeMb = [Math]::Round((Get-Item $destApk).Length / 1MB, 2)
$hash = (Get-FileHash -Path $destApk -Algorithm SHA256).Hash.ToLower()
Write-Host "[OK] Built APK: $destApk ($sizeMb MB)" -ForegroundColor Green
Write-Host "[OK] SHA-256: $hash" -ForegroundColor Green
