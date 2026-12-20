# Registers a Windows Task Scheduler job that runs the ZenTrades lead bot every day.
# Usage (PowerShell, from the zt-lead-bot folder):
#   powershell -ExecutionPolicy Bypass -File scripts\install-windows-task.ps1 -At 07:30
# Remove it later with:  Unregister-ScheduledTask -TaskName "ZenTrades Lead Bot" -Confirm:$false
param(
  [string]$At = "07:30",
  [string]$TaskName = "ZenTrades Lead Bot"
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$cmd = Join-Path $root "scripts\run-daily.cmd"
$node = Join-Path $root "node\node.exe"   # the installer's own copy, if present
if (-not (Test-Path $node)) {
  $cmdNode = Get-Command node -ErrorAction SilentlyContinue
  if (-not $cmdNode) { throw "Node.js 22.6+ is not installed or not on PATH." }
  $node = $cmdNode.Source
}
$ver = [version]((& $node -v).TrimStart("v"))
if ($ver -lt [version]"22.6.0") { throw "Node $ver found; 22.6 or newer is required." }
if (-not (Test-Path (Join-Path $root ".env"))) { Write-Warning "No .env yet: copy .env.example to .env and add your keys before the first run." }

$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$cmd`"" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 3)
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Description "Daily ZenTrades lead sourcing (zt-lead-bot). Output: $root\out\<date>\" -Force | Out-Null
Write-Host "Scheduled '$TaskName' daily at $At. Files land in $root\out\<date>\, logs in $root\logs\."
Write-Host "Run it now with:  Start-ScheduledTask -TaskName `"$TaskName`""
