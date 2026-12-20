#!/usr/bin/env bash
# Removes the ZenTrades lead bot from this Mac: stops the background agent and deletes the bot's files.
# Your leads (the out/ folder) are kept.   bash scripts/uninstall-mac.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="com.zentrades.leadbot"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
[[ -f "$ROOT/data/agent.lock" ]] && kill "$(cat "$ROOT/data/agent.lock")" 2>/dev/null || true
[[ -f "$ROOT/src/agent.ts" ]] || { echo "This does not look like the lead bot folder: $ROOT"; exit 1; }
cd "$ROOT"
for f in * .env .env.example .gitignore; do
  if [[ -e "$f" && "$f" != "out" ]]; then rm -rf "$f"; fi
done
echo "The lead bot is removed. Your leads are still in: $ROOT/out"
