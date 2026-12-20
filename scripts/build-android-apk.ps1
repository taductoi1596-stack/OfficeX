# Build Talos Office Android APK / AAB
param(
  [string]$Version = '',
  [switch]$Release,
  [switch]$Bundle,
  [switch]$SkipWebBuild
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$mobileDir = Join-Path $root 'apps\mobile'
$androidDir = Join-Path $mobileDir 'android'
$releaseDir = Join-Path $root 'release'
$pkgJsonPath = Join-Path $mobileDir 'package.json'

# Read default version from apps/mobile/package.json
if (-not $Version) {
  if (-not (Test-Path $pkgJsonPath)) { throw "package.json not found at $pkgJsonPath" }
  $pkg = Get-Content -Path $pkgJsonPath -Raw | ConvertFrom-Json
  if (-not $pkg.version) { throw "Missing version field in $pkgJsonPath" }
  $Version = [string]$pkg.version
}

# Validate version consistency with build.gradle and PlatformBridge.ts
$gradlePath = Join-Path $androidDir 'app\build.gradle'
if (Test-Path $gradlePath) {
  $gradleContent = Get-Content -Path $gradlePath -Raw
  if ($gradleContent -match 'versionName\s+["'']([^"'']+)["'']') {
    $gradleVersion = $Matches[1]
    if ($gradleVersion -ne $Version) {
      throw "Version mismatch: -Version '$Version' disagrees with build.gradle versionName '$gradleVersion'"
    }
  }
}
$bridgePath = Join-Path $mobileDir 'src\bridge\PlatformBridge.ts'
if (Test-Path $bridgePath) {
  $bridgeContent = Get-Content -Path $bridgePath -Raw
  if ($bridgeContent -match 'export\s+const\s+APP_VERSION\s*=\s*["'']([^"'']+)["'']') {
    $bridgeVersion = $Matches[1]
    if ($bridgeVersion -ne $Version) {
      throw "Version mismatch: -Version '$Version' disagrees with PlatformBridge.ts APP_VERSION '$bridgeVersion'"
    }
  }
}

# Respect existing JDK 21 JAVA_HOME, otherwise fall back to installed Adoptium / Android Studio JBR
$selectedJdk = $null
if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $jv = & (Join-Path $env:JAVA_HOME 'bin\java.exe') -version 2>&1 | Out-String
  $ErrorActionPreference = $prevPref
  if ($jv -match '"21\.') { $selectedJdk = $env:JAVA_HOME }
}
if (-not $selectedJdk) {
  $candidates = @(
    'C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot',
    'C:\Program Files\Android\Android Studio\jbr'
  )
  $adoptium = Get-ChildItem 'C:\Program Files\Eclipse Adoptium' -Directory -Filter 'jdk-21*' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($adoptium) { $candidates = @($adoptium.FullName) + $candidates }
  $selectedJdk = $candidates | Where-Object { Test-Path (Join-Path $_ 'bin\java.exe') } | Select-Object -First 1
}
if (-not $selectedJdk) { throw 'JDK 21 not found! Set JAVA_HOME to a JDK 21 installation.' }

$env:JAVA_HOME = $selectedJdk
$env:PATH = "$selectedJdk\bin;$env:PATH"

$sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
if (-not (Test-Path $sdk)) { throw "Android SDK not found at $sdk" }
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk

Write-Host "[INFO] Version = v$Version" -ForegroundColor Cyan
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
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

if ($Bundle) {
  Write-Host '[INFO] Running Gradle bundleRelease...' -ForegroundColor Cyan
  .\gradlew.bat bundleRelease --no-daemon
  if ($LASTEXITCODE -ne 0) { throw "Gradle bundleRelease failed ($LASTEXITCODE)" }

  $builtArtifact = Join-Path $androidDir 'app\build\outputs\bundle\release\app-release.aab'
  if (-not (Test-Path $builtArtifact)) { throw "AAB not found at $builtArtifact" }
  $destArtifact = Join-Path $releaseDir "Talos-Office-v$Version-release.aab"
} elseif ($Release) {
  Write-Host '[INFO] Running Gradle assembleRelease...' -ForegroundColor Cyan
  .\gradlew.bat assembleRelease --no-daemon
  if ($LASTEXITCODE -ne 0) { throw "Gradle assembleRelease failed ($LASTEXITCODE)" }

  $signedApk = Join-Path $androidDir 'app\build\outputs\apk\release\app-release.apk'
  $unsignedApk = Join-Path $androidDir 'app\build\outputs\apk\release\app-release-unsigned.apk'
  if (Test-Path $signedApk) {
    $builtArtifact = $signedApk
    $destArtifact = Join-Path $releaseDir "Talos-Office-v$Version-release.apk"
  } elseif (Test-Path $unsignedApk) {
    $builtArtifact = $unsignedApk
    $destArtifact = Join-Path $releaseDir "Talos-Office-v$Version-release-unsigned.apk"
    Write-Host '[WARN] Release keystore not configured; output is unsigned.' -ForegroundColor Yellow
  } else {
    throw "Release APK not found in app\build\outputs\apk\release\"
  }
} else {
  Write-Host '[INFO] Running Gradle assembleDebug...' -ForegroundColor Cyan
  .\gradlew.bat assembleDebug --no-daemon
  if ($LASTEXITCODE -ne 0) { throw "Gradle assembleDebug failed ($LASTEXITCODE)" }

  $builtArtifact = Join-Path $androidDir 'app\build\outputs\apk\debug\app-debug.apk'
  if (-not (Test-Path $builtArtifact)) { throw "APK not found at $builtArtifact" }
  $destArtifact = Join-Path $releaseDir "Talos-Office-v$Version-debug.apk"
}

Copy-Item -Path $builtArtifact -Destination $destArtifact -Force

$sizeMb = [Math]::Round((Get-Item $destArtifact).Length / 1MB, 2)
$hash = (Get-FileHash -Path $destArtifact -Algorithm SHA256).Hash.ToLower()
Write-Host "[OK] Built artifact: $destArtifact ($sizeMb MB)" -ForegroundColor Green
Write-Host "[OK] SHA-256: $hash" -ForegroundColor Green
