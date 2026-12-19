# Start Talos Office Backend API (port 4000) for Desktop & Android
param(
  [switch]$Build,
  [switch]$CheckHealthOnly
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root 'apps\backend'

function Test-ApiHealth {
  param([string]$Url)
  try {
    $res = Invoke-RestMethod -Uri $Url -Method Get -TimeoutSec 8
    Write-Host "[OK] $Url -> $($res | ConvertTo-Json -Compress)" -ForegroundColor Green
    return $true
  } catch {
    Write-Host "[FAIL] $Url -> $($_.Exception.Message)" -ForegroundColor Yellow
    return $false
  }
}

if ($CheckHealthOnly) {
  $localOk = Test-ApiHealth 'http://127.0.0.1:4000/api/v1/health'
  $publicOk = Test-ApiHealth 'https://office-api.downloadtainguyen.com/api/v1/health'
  if ($localOk -and $publicOk) { exit 0 } else { exit 1 }
}

Set-Location $backendDir
if ($Build -or -not (Test-Path (Join-Path $backendDir 'dist\main.js'))) {
  Write-Host '[INFO] Building @officex/backend...' -ForegroundColor Cyan
  node (Join-Path $backendDir 'node_modules\@nestjs\cli\bin\nest.js') build
  if ($LASTEXITCODE -ne 0) { throw "Backend build failed with code $LASTEXITCODE" }
}

Write-Host '[INFO] Starting Talos Office Backend on port 4000...' -ForegroundColor Cyan
node (Join-Path $backendDir 'dist\main.js')
