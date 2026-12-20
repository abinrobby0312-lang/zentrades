#!/usr/bin/env bash
# Runs one ZenTrades sourcing batch and appends the output to logs/YYYY-MM-DD.log (used by launchd/cron).
exec "$(dirname "$0")/bot.sh" daily
