#!/usr/bin/env bash
# Runs one ZenTrades sourcing batch; for cron on macOS/Linux.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p logs
npm run daily --silent >> "logs/$(date +%F).log" 2>&1
