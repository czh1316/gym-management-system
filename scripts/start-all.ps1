<#
.SYNOPSIS
  一键启动后端与前端（需先执行 init-db.ps1 初始化数据库）。
.EXAMPLE
  ./scripts/start-all.ps1
  ./scripts/start-all.ps1 -InitDb
#>
param(
  [switch]$InitDb,
  [int]$BackendPort = 8081,
  [int]$FrontendPort = 5173
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if ($InitDb) {
  & (Join-Path $PSScriptRoot 'init-db.ps1')
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
& (Join-Path $PSScriptRoot 'start-backend.ps1') -Port $BackendPort
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& (Join-Path $PSScriptRoot 'start-frontend.ps1') -Port $FrontendPort -BackendPort $BackendPort
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ''
Write-Host '====================================================' -ForegroundColor DarkGray
Write-Host "  前端入口：http://localhost:$FrontendPort" -ForegroundColor Green
Write-Host "  后端接口：http://localhost:$BackendPort/api" -ForegroundColor Green
Write-Host '  演示账号：admin / 123456 · coach01 / 123456 · M1001 / 123456（源码账号 1001、202100788 也可登录）' -ForegroundColor Cyan
Write-Host '====================================================' -ForegroundColor DarkGray
