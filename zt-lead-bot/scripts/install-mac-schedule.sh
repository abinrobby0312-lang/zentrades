#!/usr/bin/env bash
# Schedules the ZenTrades lead bot to run every day on macOS (launchd).
# Usage, from the zt-lead-bot folder:   bash scripts/install-mac-schedule.sh 07:30
# Remove it later with:                 bash scripts/install-mac-schedule.sh --remove
# If the Mac is asleep at that time, launchd runs the job when it wakes.
set -euo pipefail
LABEL="com.zentrades.leadbot"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [[ "${1:-}" == "--remove" ]]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"; echo "Removed the daily ZenTrades lead bot job."; exit 0
fi

AT="${1:-07:30}"
[[ "$AT" =~ ^([01]?[0-9]|2[0-3]):([0-5][0-9])$ ]] || { echo "Time must be HH:MM, e.g. 07:30"; exit 1; }
HOUR=$((10#${BASH_REMATCH[1]})); MIN=$((10#${BASH_REMATCH[2]}))

NODE="$ROOT/node/bin/node"   # the installer's own copy, if present
[[ -x "$NODE" ]] || NODE="$(command -v node || true)"
[[ -n "$NODE" ]] || { echo "Node.js 22.6+ is not installed (https://nodejs.org)."; exit 1; }
VER="$("$NODE" -v | tr -d v)"
"$NODE" -e 'const [a,b]=process.argv[1].split(".").map(Number);process.exit(a>22||(a===22&&b>=6)?0:1)' "$VER" \
  || { echo "Node $VER found; 22.6 or newer is required."; exit 1; }
[[ -f "$ROOT/.env" ]] || echo "Warning: no .env yet. Add your HubSpot token and name to .env before the first run."
chmod +x "$ROOT/scripts/run-daily.sh" "$ROOT/scripts/bot.sh"

mkdir -p "$HOME/Library/LaunchAgents" "$ROOT/logs"
# launchd starts with a bare PATH, so the folder holding node/npm is written in.
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$ROOT/scripts/run-daily.sh</string></array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$(dirname "$NODE"):/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string></dict>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>$HOUR</integer><key>Minute</key><integer>$MIN</integer></dict>
  <key>StandardOutPath</key><string>$ROOT/logs/launchd.log</string>
  <key>StandardErrorPath</key><string>$ROOT/logs/launchd.log</string>
</dict></plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Scheduled the ZenTrades lead bot daily at $AT. Files land in $ROOT/out/<date>/, logs in $ROOT/logs/."
echo "Run it now with:  launchctl kickstart gui/$(id -u)/$LABEL"
