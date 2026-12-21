# One-line install for Windows. Copy the command from the Lead Bot page; it looks like
#   $env:ZT_SETUP_CODE='ZT1....'; irm https://<team app>/api/bot/install.ps1 | iex
# No installer to download, nothing for SmartScreen to block, no admin rights needed. It
#   1. downloads the bot into %LOCALAPPDATA%\ZenTrades Lead Bot (your leads stay in its out\ folder);
#   2. asks for your name and, optionally, a HubSpot token (kept from last time on a reinstall);
#   3. gets Node.js 22 and the browser driver, and checks the setup;
#   4. starts the background agent now and at every sign-in, with no window: runs "Run now" from the Lead Bot page.
# Running it again updates the bot and keeps your settings. Remove with scripts\uninstall-windows.ps1.
& {
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$app = if ($env:ZT_APP_URL) { $env:ZT_APP_URL } else { "__ZT_APP__" }
$dir = if ($env:ZT_INSTALL_DIR) { $env:ZT_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA "ZenTrades Lead Bot" }
$taskName = "ZenTrades Lead Bot Agent"
function Say([string]$m) { Write-Host ""; Write-Host $m -ForegroundColor Cyan }
function EnvGet([string]$k) {
  $f = Join-Path $dir ".env"
  if (Test-Path $f) { foreach ($l in Get-Content $f) { if ($l -match "^$k=(.*)$") { $v = $Matches[1] } } }
  return $v
}
function Stop-Agent {
  Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  $lock = Join-Path $dir "data\agent.lock"
  if (Test-Path $lock) { Stop-Process -Id ([int](Get-Content $lock)) -Force -ErrorAction SilentlyContinue }
}

Say "ZenTrades Lead Bot: installing for $env:USERNAME"
$code = $env:ZT_SETUP_CODE
if (-not $code) { $code = Read-Host "Team setup code (from the Lead Bot page)" }
if (-not $code -or -not $code.Trim().StartsWith("ZT1.")) { throw "That team setup code is not valid: copy the whole command again from the Lead Bot page." }
$code = $code.Trim()

# 1. The bot's files.
$tmp = Join-Path $env:TEMP ("zt-bot-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force $tmp | Out-Null
try {
  if ($env:ZT_BUNDLE_DIR) {
    Copy-Item $env:ZT_BUNDLE_DIR (Join-Path $tmp "zt-lead-bot") -Recurse   # automated tests: a local copy
  } else {
    try { Invoke-WebRequest "$app/api/bot/bundle?os=windows" -Headers @{ Authorization = "Bearer $code" } -OutFile (Join-Path $tmp "bot.zip") -UseBasicParsing }
    catch { throw "Could not download the bot from $app ($($_.Exception.Message)). Check the internet connection, or copy the command again (the setup code may have changed)." }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $tmp "bot.zip"), $tmp)
  }
  Stop-Agent
  New-Item -ItemType Directory -Force $dir | Out-Null
  foreach ($d in "src", "scripts", "config", "test") { Remove-Item (Join-Path $dir $d) -Recurse -Force -ErrorAction SilentlyContinue }
  Copy-Item (Join-Path $tmp "zt-lead-bot\*") $dir -Recurse -Force
} finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }

# 2. Settings (.env).
$name = if ($env:ZT_SDR_NAME) { $env:ZT_SDR_NAME } else { EnvGet "ZT_SDR_NAME" }
$token = if ($env:HUBSPOT_TOKEN) { $env:HUBSPOT_TOKEN } else { EnvGet "HUBSPOT_TOKEN" }
# Runs start only from Run now on the Lead Bot page, unless a time is given at install ($env:ZT_RUN_AT="07:30").
$runAt = if ($env:ZT_RUN_AT) { $env:ZT_RUN_AT } else { "off" }
$mix = if (EnvGet "ZT_MIX") { EnvGet "ZT_MIX" } else { "even" }
while (-not $name) { $name = (Read-Host "Your name, as the team should see it").Trim() }
if (-not $token -and -not $env:ZT_SKIP_TOKEN_QUESTION) {
  $s = Read-Host "HubSpot token, optional: press Enter to skip (leads then aren't checked against HubSpot)" -AsSecureString
  $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)).Trim()
}
$envText = @(
  "# Your settings. Never share this file outside the team.",
  "HUBSPOT_TOKEN=$token", "ZT_SDR_NAME=$name", "ZT_SETUP_CODE=$code", "ZT_MIX=$mix",
  "# `"off`": runs start only when you press Run now on the Lead Bot page. A time (24h, e.g. 07:30) adds a daily run.",
  "ZT_RUN_AT=$runAt", ""
) -join "`r`n"
[IO.File]::WriteAllText((Join-Path $dir ".env"), $envText, (New-Object Text.UTF8Encoding $false))

# 3. Node.js, the browser driver, and the setup check.
Say "Getting what the bot needs (first time takes a minute or two)"
$setupArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", (Join-Path $dir "scripts\setup-windows.ps1"), "-NoSchedule")
if ($env:ZT_OFFLINE) { $setupArgs += "-Offline" }
& powershell.exe @setupArgs
if ($LASTEXITCODE -ne 0) { throw "Setup did not finish (see $dir\logs\setup.log)." }

# 4. The background agent: at every sign-in, no window, no time limit, also on battery.
$node = Join-Path $dir "node\node.exe"
if (-not (Test-Path $node)) { $node = (Get-Command node).Source }
Unregister-ScheduledTask -TaskName "ZenTrades Lead Bot" -Confirm:$false -ErrorAction SilentlyContinue   # the old daily-only task
$agentArgs = "--headless `"$node`" --experimental-strip-types --no-warnings src\agent.ts"
$registered = $false
try {
  $action = New-ScheduledTaskAction -Execute "conhost.exe" -Argument $agentArgs -WorkingDirectory $dir
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew -StartWhenAvailable
  $principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
    -Description "ZenTrades lead bot: Run now from the Lead Bot page. Files: $dir" -Force | Out-Null
  $registered = $true
} catch {
  # Some managed PCs don't let users add tasks: start from the Startup folder instead.
  Write-Warning "Could not add the sign-in task ($($_.Exception.Message)); using the Startup folder instead."
  $lnk = Join-Path ([Environment]::GetFolderPath("Startup")) "ZenTrades Lead Bot.lnk"
  $sc = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
  $sc.TargetPath = "conhost.exe"; $sc.Arguments = $agentArgs; $sc.WorkingDirectory = $dir; $sc.WindowStyle = 7; $sc.Save()
}
if (-not $env:ZT_NO_START) {
  if ($registered) { Start-ScheduledTask -TaskName $taskName }
  else { Start-Process conhost.exe -ArgumentList $agentArgs -WorkingDirectory $dir -WindowStyle Hidden }
}

Say "Done. The lead bot is installed and running in the background."
if ($runAt -eq "off") { Write-Host "  - It runs when you press Run now on the Lead Bot page:" }
else { Write-Host "  - It runs once a day (from $runAt, or when the PC is next on) and when you press Run now on the Lead Bot page:" }
Write-Host "      $app/lead-bot"
Write-Host "  - Leads land on that page and in: $dir\out"
Write-Host "  - Nothing to open or keep running: it starts by itself when you sign in."
Write-Host "  - To remove it:  powershell -ExecutionPolicy Bypass -File `"$dir\scripts\uninstall-windows.ps1`""
}
