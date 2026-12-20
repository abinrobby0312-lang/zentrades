#!/usr/bin/env bash
# Finishes a Mac install (the app runs it after asking for your settings; you can also run it by hand):
#   1. puts a private copy of Node.js 22 in ./node (downloaded from nodejs.org, checksum verified),
#      or uses Node 22.6+ already on this Mac if the download is not possible;
#   2. gets the browser driver (playwright-core) with npm;
#   3. schedules the daily run (unless --no-schedule; the one-line install uses the background agent instead);
#   4. runs the setup check.
#   bash scripts/setup-mac.sh [--at 07:30] [--no-schedule] [--offline]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
AT="07:30"; SCHEDULE=1; OFFLINE=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --at) AT="$2"; shift 2 ;;
    --no-schedule) SCHEDULE=0; shift ;;
    --offline) OFFLINE="--offline"; shift ;;
    *) echo "Unknown option $1"; exit 2 ;;
  esac
done
chmod +x "$ROOT"/scripts/*.sh

node_ok() { [[ -n "$1" && -x "$1" ]] && "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=6)?0:1)' 2>/dev/null; }
NODE="$ROOT/node/bin/node"
if ! node_ok "$NODE"; then
  echo "Getting Node.js 22 for the lead bot (one time, about 45 MB)..."
  arch=x64; [[ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" == "1" ]] && arch=arm64
  base="https://nodejs.org/dist/latest-v22.x"
  line="$(curl -fsSL "$base/SHASUMS256.txt" 2>/dev/null | grep -E "^[0-9a-f]{64}  node-v[0-9.]+-darwin-$arch\.tar\.gz$" | head -1 || true)"
  if [[ -n "$line" ]]; then
    sum="${line%% *}"; file="${line##* }"; tmp="$(mktemp -d)"
    curl -fL --progress-bar "$base/$file" -o "$tmp/$file"
    [[ "$(shasum -a 256 "$tmp/$file" | cut -d' ' -f1)" == "$sum" ]] || { echo "The Node.js download did not match its checksum. Try again."; rm -rf "$tmp"; exit 1; }
    tar -xzf "$tmp/$file" -C "$tmp"
    rm -rf "$ROOT/node"; mv "$tmp/${file%.tar.gz}" "$ROOT/node"; rm -rf "$tmp"
    echo "Node.js $("$NODE" -v) installed for the lead bot."
  elif node_ok "$(command -v node || true)"; then
    echo "Could not download Node.js; using $(node -v) already on this Mac."
  else
    echo "Could not get Node.js. Check the internet connection and try again, or install Node.js 22 LTS from https://nodejs.org."
    exit 1
  fi
fi

# The browser driver (playwright-core, about 10 MB). The bot drives Chrome or Edge already on this Mac.
if [[ ! -f "$ROOT/node_modules/playwright-core/package.json" ]]; then
  echo "Getting the browser driver (one time)..."
  NODE_BIN="$(dirname "$NODE")"; node_ok "$NODE" || NODE_BIN="$(dirname "$(command -v node)")"
  (cd "$ROOT" && PATH="$NODE_BIN:$PATH" npm install --omit=dev --no-audit --no-fund --no-update-notifier --loglevel=error) \
    || echo "Could not get the browser driver; the setup check below will say what to do."
fi

if [[ "$SCHEDULE" == 1 ]]; then bash "$ROOT/scripts/install-mac-schedule.sh" "$AT"; fi

echo; echo "Setup check:"
"$ROOT/scripts/bot.sh" doctor $OFFLINE || echo "The setup check found something to fix (see above). Fix it, then run: bash \"$ROOT/scripts/bot.sh\" doctor"
exit 0
