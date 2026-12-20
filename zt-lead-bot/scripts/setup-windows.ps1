# Finishes a Windows install (run by the installer, or by hand from the install folder):
#   1. puts a private copy of Node.js 22 in .\node (downloaded from nodejs.org, checksum verified),
#      or uses Node 22.6+ already on this PC if the download is not possible;
#   2. gets the browser driver (playwright-core) with npm;
#   3. registers the daily scheduled task (unless -NoSchedule; the one-line install uses the background agent instead);
#   4. runs the setup check.
#   powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1 -At 07:30
param(
  [string]$At = "07:30",
  [switch]$NoSchedule,
  [switch]$Offline   # setup check skips HubSpot and team calls (used by automated tests)
)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"   # Invoke-WebRequest is very slow with the progress bar on
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$root = Split-Path -Parent $PSScriptRoot
$node = Join-Path $root "node\node.exe"
New-Item -ItemType Directory -Force (Join-Path $root "logs") | Out-Null
Start-Transcript -Path (Join-Path $root "logs\setup.log") -Force | Out-Null   # kept for troubleshooting

function Test-NodeOk([string]$exe) {
  try { return [version]((& $exe -v).TrimStart("v")) -ge [version]"22.6.0" } catch { return $false }
}

if (-not (Test-NodeOk $node)) {
  Write-Host "Getting Node.js 22 for the lead bot (one time, about 30 MB)..."
  try {
    $base = "https://nodejs.org/dist/latest-v22.x"
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "arm64" } else { "x64" }
    $sums = (Invoke-WebRequest "$base/SHASUMS256.txt" -UseBasicParsing).Content
    $line = ($sums -split "`n") | Where-Object { $_ -match "^[0-9a-f]{64}\s+node-v[\d.]+-win-$arch\.zip$" } | Select-Object -First 1
    if (-not $line) { throw "nodejs.org did not list a Windows $arch build" }
    $hash, $file = $line.Trim() -split "\s+"
    $tmp = Join-Path $env:TEMP "zt-$file"
    Invoke-WebRequest "$base/$file" -OutFile $tmp -UseBasicParsing
    # .NET directly, not Get-FileHash/Expand-Archive: those script cmdlets don't load when Windows PowerShell 5.1
    # is started from PowerShell 7 (inherited PSModulePath).
    $sha = [Security.Cryptography.SHA256]::Create()
    $fs = [IO.File]::OpenRead($tmp)
    try { $got = -join ($sha.ComputeHash($fs) | ForEach-Object { $_.ToString("x2") }) } finally { $fs.Dispose(); $sha.Dispose() }
    if ($got -ne $hash.ToLower()) { throw "the Node.js download did not match its checksum" }
    $unz = Join-Path $env:TEMP "zt-node-unzip"
    if (Test-Path $unz) { Remove-Item $unz -Recurse -Force }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($tmp, $unz)
    if (Test-Path (Join-Path $root "node")) { Remove-Item (Join-Path $root "node") -Recurse -Force }
    Move-Item (Join-Path $unz ($file -replace "\.zip$", "")) (Join-Path $root "node")
    Remove-Item $tmp, $unz -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host "Node.js $((& $node -v)) installed for the lead bot."
  } catch {
    $sys = Get-Command node -ErrorAction SilentlyContinue
    Write-Host "Node.js download failed: $($_.Exception.Message) [$($_.InvocationInfo.PositionMessage)]"
    if ($sys -and (Test-NodeOk $sys.Source)) { Write-Warning "Could not download Node.js ($($_.Exception.Message)); using Node $(node -v) already on this PC." }
    else { throw "Could not get Node.js: $($_.Exception.Message). Check the internet connection and run the installer again, or install Node.js 22 LTS from https://nodejs.org." }
  }
}

# The browser driver (playwright-core, about 10 MB). The bot drives Edge or Chrome already on this PC.
if (-not (Test-Path (Join-Path $root "node_modules\playwright-core\package.json"))) {
  Write-Host "Getting the browser driver (one time)..."
  $nodeDir = if (Test-NodeOk $node) { Split-Path -Parent $node } else { Split-Path -Parent (Get-Command node).Source }
  $env:Path = "$nodeDir;$env:Path"
  Push-Location $root
  try { & cmd.exe /c "`"$(Join-Path $nodeDir 'npm.cmd')`" install --omit=dev --no-audit --no-fund --no-update-notifier --loglevel=error" } finally { Pop-Location }
  if ($LASTEXITCODE -ne 0) { Write-Warning "Could not get the browser driver; the setup check below will say what to do." }
}

if (-not $NoSchedule) { & (Join-Path $PSScriptRoot "install-windows-task.ps1") -At $At }

Write-Host ""
Write-Host "Setup check:"
$env:ZT_NO_PAUSE = "1"
$doctorArgs = @(); if ($Offline) { $doctorArgs += "--offline" }
& cmd.exe /c "`"$(Join-Path $PSScriptRoot 'bot.cmd')`" doctor $doctorArgs"
if ($LASTEXITCODE -ne 0) { Write-Warning "The setup check found something to fix (see above). Fix it, then run: scripts\bot.cmd doctor" }
Stop-Transcript | Out-Null
exit 0
