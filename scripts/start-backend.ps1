# Start Talos Office Backend API (port 4000) for Desktop & Android
param(
  [switch]$Build,
  [switch]$CheckHealthOnly,
  [int]$WaitForMongoSeconds = 0,
  [string]$LogFile = ""
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root 'apps\backend'
$envFile = Join-Path $backendDir '.env'

function Write-BackendLog {
  param([string]$Message, [string]$Color = 'White')
  $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $Message"
  if ($LogFile) {
    $logDir = Split-Path -Parent $LogFile
    if ($logDir -and -not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
  } else {
    Write-Host $Message -ForegroundColor $Color
  }
}

function Test-TcpPort {
  param([string]$HostName, [int]$Port, [int]$TimeoutMs = 1000)
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $iar = $client.BeginConnect($HostName, $Port, $null, $null)
    $ok = $iar.AsyncWaitHandle.WaitOne($TimeoutMs, $false)
    if ($ok -and $client.Connected) {
      $client.EndConnect($iar)
      $client.Close()
      return $true
    }
    $client.Close()
    return $false
  } catch {
    return $false
  }
}

function Test-ApiHealth {
  param([string]$Url)
  try {
    $res = Invoke-RestMethod -Uri $Url -Method Get -TimeoutSec 8
    Write-BackendLog "[OK] $Url -> $($res | ConvertTo-Json -Compress)" 'Green'
    return $true
  } catch {
    Write-BackendLog "[FAIL] $Url -> $($_.Exception.Message)" 'Yellow'
    return $false
  }
}

if ($CheckHealthOnly) {
  $localOk = Test-ApiHealth 'http://127.0.0.1:4000/api/v1/health'
  $publicOk = Test-ApiHealth 'https://office-api.downloadtainguyen.com/api/v1/health'
  if ($localOk -and $publicOk) { exit 0 } else { exit 1 }
}

if (-not (Test-Path $envFile)) {
  Write-BackendLog "[ERROR] Missing $envFile. Copy .env.example and configure DATABASE_URL, JWT_SECRET, CORS_ORIGINS before starting." 'Red'
  throw "Missing $envFile. Copy .env.example and configure DATABASE_URL, JWT_SECRET, CORS_ORIGINS before starting."
}

$existingConn = Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue
if ($existingConn) {
  Write-BackendLog "[INFO] Port 4000 is already listening (PID $($existingConn[0].OwningProcess)). Checking health..." 'Yellow'
  if (Test-ApiHealth 'http://127.0.0.1:4000/api/v1/health') { exit 0 }
}

if ($WaitForMongoSeconds -gt 0) {
  $deadline = (Get-Date).AddSeconds($WaitForMongoSeconds)
  $mongoReady = $false
  while ((Get-Date) -lt $deadline) {
    if (Test-TcpPort '127.0.0.1' 27017 1000) {
      $mongoReady = $true
      break
    }
    Start-Sleep -Seconds 2
  }
  if ($mongoReady) {
    Write-BackendLog '[INFO] MongoDB (127.0.0.1:27017) is ready.' 'Green'
  } else {
    Write-BackendLog "[WARN] MongoDB not reachable after ${WaitForMongoSeconds}s; starting backend anyway (Prisma will retry)." 'Yellow'
  }
}

Set-Location $backendDir
if ($Build -or -not (Test-Path (Join-Path $backendDir 'dist\main.js'))) {
  Write-BackendLog '[INFO] Building @officex/backend...' 'Cyan'
  node (Join-Path $backendDir 'node_modules\@nestjs\cli\bin\nest.js') build
  if ($LASTEXITCODE -ne 0) { throw "Backend build failed with code $LASTEXITCODE" }
}

if (-not $env:NODE_ENV) { $env:NODE_ENV = 'production' }
Write-BackendLog "[INFO] Starting Talos Office Backend on port 4000 (NODE_ENV=$env:NODE_ENV)..." 'Cyan'
if ($LogFile) {
  $logDir = Split-Path -Parent $LogFile
  if ($logDir -and -not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
  & node (Join-Path $backendDir 'dist\main.js') *>> $LogFile
} else {
  node (Join-Path $backendDir 'dist\main.js')
}
