param(
  [string]$Version = "",
  [string]$Notes = "Cap nhat tinh nang va sua loi cho Talos Office",
  [string]$BaseUrl = "https://raw.githubusercontent.com/taductoi1596-stack/OfficeX/main/ota",
  [switch]$SkipBuild,
  [switch]$SkipObfuscate
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$OtaDir = Join-Path $RootDir "ota"
$ManifestPath = Join-Path $OtaDir "ota-manifest.json"
$ZipPath = Join-Path $OtaDir "talos-office-ota.zip"
$StagingDir = Join-Path $OtaDir ".staging"

if (-not $Version) {
  if (Test-Path $ManifestPath) {
    $prev = Get-Content $ManifestPath -Raw | ConvertFrom-Json
    $parts = ($prev.version -split '\.') | ForEach-Object { [int]$_ }
    while ($parts.Count -lt 3) { $parts += 0 }
    $parts[2]++
    $Version = "$($parts[0]).$($parts[1]).$($parts[2])"
  } else {
    $Version = "1.0.0"
  }
}

if (-not $SkipBuild) {
  Write-Host "Building Talos Office apps for OTA v$Version..." -ForegroundColor Cyan
  $pkgs = @("@officex/icons", "@officex/registry", "@officex/updater", "@officex/launcher", "@officex/word", "@officex/excel", "@officex/powerpoint", "@officex/ai", "@officex/settings", "@officex/updater-ui", "@officex/recovery-ui")
  foreach ($p in $pkgs) {
    pnpm --filter $p build
    if ($LASTEXITCODE -ne 0) { throw "Build failed for $p" }
  }
}

if (Test-Path $StagingDir) { Remove-Item $StagingDir -Recurse -Force }
New-Item -ItemType Directory -Path $StagingDir -Force | Out-Null
New-Item -ItemType Directory -Path $OtaDir -Force | Out-Null

$apps = @("launcher", "word", "excel", "powerpoint", "ai", "settings", "updater", "recovery-ui")
foreach ($app in $apps) {
  $srcDist = Join-Path $RootDir "apps\$app\dist\renderer"
  if (Test-Path $srcDist) {
    $dstDist = Join-Path $StagingDir "$app\dist"
    New-Item -ItemType Directory -Path $dstDist -Force | Out-Null
    Copy-Item -Path "$srcDist\*" -Destination $dstDist -Recurse -Force
  }
}

if (-not $SkipObfuscate) {
  Write-Host "Obfuscating OTA staging bundles..." -ForegroundColor Cyan
  node (Join-Path $RootDir "scripts\obfuscate-release.mjs") "--target=dir:ota/.staging"
  if ($LASTEXITCODE -ne 0) { throw "OTA obfuscation failed" }
}

if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($StagingDir, $ZipPath, [System.IO.Compression.CompressionLevel]::Optimal, $false)
Remove-Item $StagingDir -Recurse -Force

$hash = (Get-FileHash -Path $ZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
$sizeBytes = (Get-Item $ZipPath).Length

$sigOut = (node (Join-Path $RootDir "scripts\sign-ota-manifest.mjs") $Version $hash) | Out-String
if ($LASTEXITCODE -ne 0) { throw "Failed to sign OTA manifest with Ed25519 key (.env.ota)" }
$signature = $sigOut.Trim()

$manifest = @{
  version    = $Version
  releasedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  notes      = $Notes
  bundleUrl  = "$BaseUrl/talos-office-ota.zip"
  sha256     = $hash
  signature  = $signature
  sizeBytes  = $sizeBytes
} | ConvertTo-Json -Depth 4

$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($ManifestPath, $manifest, $utf8NoBom)
Write-Host "Published signed Talos Office OTA v$Version -> $ZipPath ($([math]::Round($sizeBytes/1MB, 2)) MB, sha256=$hash, ed25519=OK)" -ForegroundColor Green
