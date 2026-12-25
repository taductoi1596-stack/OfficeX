param(
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$vbsPath = Join-Path $PSScriptRoot 'start-backend-hidden.vbs'
$startupDir = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startupDir 'Talos Office Backend (Hidden).lnk'

if ($Uninstall) {
  if (Test-Path $shortcutPath) {
    Remove-Item $shortcutPath -Force
    Write-Host "[OK] Removed startup shortcut: $shortcutPath" -ForegroundColor Green
  } else {
    Write-Host "[INFO] Startup shortcut not found: $shortcutPath" -ForegroundColor Yellow
  }
  exit 0
}

if (-not (Test-Path $vbsPath)) {
  throw "Missing $vbsPath"
}

$wsh = New-Object -ComObject WScript.Shell
$lnk = $wsh.CreateShortcut($shortcutPath)
$lnk.TargetPath = "$env:SystemRoot\System32\wscript.exe"
$lnk.Arguments = "//B //Nologo `"$vbsPath`""
$lnk.WorkingDirectory = $root
$lnk.WindowStyle = 7
$lnk.Description = "Auto-start Talos Office Backend API (port 4000) hidden on Windows login"
$lnk.Save()

Write-Host "[OK] Installed hidden auto-start shortcut:" -ForegroundColor Green
Write-Host "     $shortcutPath" -ForegroundColor Cyan
Write-Host "     Target: $($lnk.TargetPath) $($lnk.Arguments)" -ForegroundColor Gray
