<#
.SYNOPSIS
  初始化「健身房管理系统」MySQL 数据库与演示数据（会先删除同名数据库，请勿用于生产环境）。
.EXAMPLE
  ./scripts/init-db.ps1
  ./scripts/init-db.ps1 -MySqlPath "D:\My_Sql\mysql-8.0.46-winx64\bin\mysql.exe" -DbPassword "123456"
#>
param(
  [string]$MySqlPath = '',
  [string]$DbUser = 'root',
  [string]$DbPassword = '123456',
  [string]$SqlFile = ''
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $SqlFile) { $SqlFile = Join-Path $root 'gym_management_system.sql' }

if (-not (Test-Path -LiteralPath $SqlFile)) {
  Write-Host "找不到 SQL 文件：$SqlFile" -ForegroundColor Red
  exit 1
}

$candidates = @()
if ($MySqlPath) { $candidates += $MySqlPath }
$cmd = Get-Command mysql -ErrorAction SilentlyContinue
if ($cmd) { $candidates += $cmd.Source }
$candidates += @(
  'D:\My_Sql\mysql-8.0.46-winx64\bin\mysql.exe',
  'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe',
  'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe'
)
$mysql = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if (-not $mysql) {
  Write-Host '找不到 mysql.exe，请通过 -MySqlPath 指定 MySQL 客户端完整路径。' -ForegroundColor Red
  exit 1
}

Write-Host "使用 MySQL 客户端：$mysql" -ForegroundColor DarkGray
Write-Host "导入 SQL：$SqlFile" -ForegroundColor DarkGray

$forward = $SqlFile.Replace('\', '/')
$oldPwd = $env:MYSQL_PWD
try {
  $env:MYSQL_PWD = $DbPassword
  & $mysql -u $DbUser --default-character-set=utf8mb4 -e "SOURCE $forward;"
  if ($LASTEXITCODE -ne 0) {
    throw "mysql 导入失败，退出码 $LASTEXITCODE"
  }

  $check = & $mysql -u $DbUser --default-character-set=utf8mb4 -N -e "SELECT CONCAT('members=', (SELECT COUNT(*) FROM gym_management_system.member), ' coaches=', (SELECT COUNT(*) FROM gym_management_system.coach), ' classes=', (SELECT COUNT(*) FROM gym_management_system.fitness_class), ' payments=', (SELECT COUNT(*) FROM gym_management_system.payment_order));"
  if ($LASTEXITCODE -ne 0) { throw '数据库校验查询失败' }
  Write-Host "数据库初始化完成 ✔  $check" -ForegroundColor Green
  Write-Host '演示账号：admin / 123456（管理员），coach01 / 123456（教练），M1001 / 123456（会员）；原源码账号 1001、202100788 等也可登录' -ForegroundColor Cyan
}
finally {
  if ($null -eq $oldPwd) { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue } else { $env:MYSQL_PWD = $oldPwd }
}
