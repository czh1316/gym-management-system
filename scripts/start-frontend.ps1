<#
.SYNOPSIS
  启动 Vite 前端开发服务器（默认 5173 端口）。
.EXAMPLE
  ./scripts/start-frontend.ps1
#>
param(
  [int]$Port = 5173,
  [int]$BackendPort = 8081
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$webDir = Join-Path $root 'frontend'
$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$url = "http://localhost:$Port"
function Test-Frontend {
  try {
    $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
    return $r.StatusCode -eq 200
  } catch { return $false }
}

if (Test-Frontend) {
  Write-Host "前端已在 $url 运行 ✔" -ForegroundColor Green
  exit 0
}

$listen = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listen) {
  Write-Host "端口 $Port 已被占用（PID $($listen.OwningProcess)），请释放端口或使用 -Port。" -ForegroundColor Red
  exit 1
}

Push-Location $webDir
try {
  if (-not (Test-Path -LiteralPath (Join-Path $webDir 'node_modules'))) {
    Write-Host '未检测到 node_modules，正在安装依赖（npm install）...' -ForegroundColor DarkGray
    & npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'npm install 失败' }
  }

  $npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
  if (-not $npm) { $npm = 'npm.cmd' }
  $env:VITE_API_TARGET = "http://localhost:$BackendPort"
  $stdout = Join-Path $logDir 'frontend.log'
  $stderr = Join-Path $logDir 'frontend-error.log'
  $proc = Start-Process -FilePath $npm -ArgumentList @('run', 'dev', '--', '--host', '0.0.0.0', '--port', "$Port") `
    -WorkingDirectory $webDir -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Hidden -PassThru
  Set-Content -LiteralPath (Join-Path $logDir 'frontend.pid') -Value $proc.Id -Encoding ascii

  Write-Host "前端启动中（PID $($proc.Id)）..." -ForegroundColor DarkGray
  $ok = $false
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    if (Test-Frontend) { $ok = $true; break }
  }
  if (-not $ok) {
    Write-Host "前端未能在预期时间内启动，请查看日志：$stdout" -ForegroundColor Red
    if (Test-Path $stderr) { Get-Content -LiteralPath $stderr -Tail 20 | ForEach-Object { Write-Host $_ -ForegroundColor DarkRed } }
    exit 1
  }
  Write-Host "前端已启动 ✔  $url" -ForegroundColor Green
  Write-Host "日志：$stdout" -ForegroundColor DarkGray
}
finally {
  Pop-Location
}
