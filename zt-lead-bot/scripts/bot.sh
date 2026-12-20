#!/usr/bin/env bash
# ZenTrades lead bot launcher (Mac/Linux). Uses the installer's own Node (node/bin/node) when present, else Node on PATH.
#   bot.sh now | headed | daily | check | doctor [--offline] | upload [YYYY-MM-DD] | agent [--once]
set -uo pipefail
cd "$(dirname "$0")/.."
NODE="$PWD/node/bin/node"; [[ -x "$NODE" ]] || NODE="$(command -v node || true)"
[[ -n "$NODE" ]] || { echo "Node.js 22.6+ is not installed (https://nodejs.org)."; exit 1; }
run() { "$NODE" --experimental-strip-types --no-warnings "$@"; }
mkdir -p logs
mode="${1:-now}"; shift || true
case "$mode" in
  daily)  run src/cli.ts >> "logs/$(date +%F).log" 2>&1 ;;
  now)    run src/cli.ts ;;
  headed) run src/cli.ts --headed ;;
  check)  run src/check-hubspot.ts ;;
  doctor) run src/doctor.ts "$@" ;;
  agent)  exec "$NODE" --experimental-strip-types --no-warnings src/agent.ts "$@" ;;
  upload) if [[ -n "${1:-}" ]]; then run src/upload.ts --date "$1"; else run src/upload.ts; fi ;;
  *) echo "Unknown mode \"$mode\". Use: now, headed, daily, check, doctor, upload, agent"; exit 2 ;;
esac
