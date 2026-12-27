<#
.SYNOPSIS
  构建并后台启动 Spring Boot 后端（默认 8081 端口）。
.EXAMPLE
  ./scripts/start-backend.ps1
  ./scripts/start-backend.ps1 -Port 8081 -SkipBuild
#>
param(
  [int]$Port = 8081,
  [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$serverDir = Join-Path $root 'gym-management-system'
$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$healthUrl = "http://localhost:$Port/api/health"
function Test-Backend {
  try {
    $r = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2 -ErrorAction Stop
    return ($r.code -eq 0 -and $r.data.status -eq 'UP')
  } catch { return $false }
}

if (Test-Backend) {
  Write-Host "后端已在 http://localhost:$Port 运行 ✔" -ForegroundColor Green
  exit 0
}

$listen = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listen) {
  Write-Host "端口 $Port 已被其它进程占用（PID $($listen.OwningProcess)），请释放端口或使用 -Port 指定其它端口。" -ForegroundColor Red
  exit 1
}

Push-Location $serverDir
try {
  if (-not $SkipBuild) {
    Write-Host '正在构建后端（mvn -q -DskipTests package）...' -ForegroundColor DarkGray
    & mvn -q -DskipTests package
    if ($LASTEXITCODE -ne 0) { throw 'Maven 构建失败' }
  }
  $jar = Get-ChildItem -LiteralPath (Join-Path $serverDir 'target') -Filter 'gym-management-system*.jar' |
    Where-Object { $_.Name -notmatch 'original' } | Select-Object -First 1
  if (-not $jar) { throw '未找到后端 jar，请先执行 mvn package' }

  $stdout = Join-Path $logDir 'backend.log'
  $stderr = Join-Path $logDir 'backend-error.log'
  $javaArgs = @('-Dfile.encoding=UTF-8', '-jar', $jar.FullName, "--server.port=$Port")
  $proc = Start-Process -FilePath 'java' -ArgumentList $javaArgs -WorkingDirectory $serverDir `
    -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Hidden -PassThru
  Set-Content -LiteralPath (Join-Path $logDir 'backend.pid') -Value $proc.Id -Encoding ascii

  Write-Host "后端启动中（PID $($proc.Id)），等待健康检查..." -ForegroundColor DarkGray
  $ok = $false
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 2
    if (Test-Backend) { $ok = $true; break }
    if ($proc.HasExited) { break }
  }
  if (-not $ok) {
    Write-Host "后端未能在预期时间内启动，请查看日志：$stdout" -ForegroundColor Red
    if (Test-Path $stderr) { Get-Content -LiteralPath $stderr -Tail 20 | ForEach-Object { Write-Host $_ -ForegroundColor DarkRed } }
    exit 1
  }
  Write-Host "后端已启动 ✔  http://localhost:$Port/api" -ForegroundColor Green
  Write-Host "日志：$stdout" -ForegroundColor DarkGray
}
finally {
  Pop-Location
}
