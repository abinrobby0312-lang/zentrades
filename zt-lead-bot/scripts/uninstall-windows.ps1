# Removes the ZenTrades lead bot from this PC: stops the background agent and deletes the bot's files.
# Your leads (the out\ folder) are kept.
#   powershell -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\ZenTrades Lead Bot\scripts\uninstall-windows.ps1"
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $root "src\agent.ts"))) { throw "This does not look like the lead bot folder: $root" }
foreach ($t in "ZenTrades Lead Bot Agent", "ZenTrades Lead Bot") {
  Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $t -Confirm:$false -ErrorAction SilentlyContinue
}
Remove-Item (Join-Path ([Environment]::GetFolderPath("Startup")) "ZenTrades Lead Bot.lnk") -Force -ErrorAction SilentlyContinue
$lock = Join-Path $root "data\agent.lock"
if (Test-Path $lock) { Stop-Process -Id ([int](Get-Content $lock)) -Force -ErrorAction SilentlyContinue; Start-Sleep 2 }
Set-Location $env:TEMP
Get-ChildItem $root -Force | Where-Object { $_.Name -ne "out" } | Remove-Item -Recurse -Force -ErrorAction Continue
Write-Host "The lead bot is removed. Your leads are still in: $root\out"
