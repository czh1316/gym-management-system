<#
.SYNOPSIS
  停止由 start-all.ps1 启动的前后端进程。
#>
$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root 'logs'

foreach ($name in @('frontend', 'backend')) {
  $pidFile = Join-Path $logDir "$name.pid"
  if (Test-Path -LiteralPath $pidFile) {
    $processId = (Get-Content -LiteralPath $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1).Trim()
    if ($processId -match '^\d+$') {
      & taskkill /PID $processId /T /F 2>$null | Out-Null
      Write-Host "已尝试停止 $name（PID $processId）" -ForegroundColor DarkGray
    }
    Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
  }
}

foreach ($port in @(8081, 5173)) {
  $conn = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conn) {
    Write-Host "提示：端口 $port 仍被 PID $($conn.OwningProcess) 监听，如非本项目进程请勿手动结束。" -ForegroundColor Yellow
  }
}
