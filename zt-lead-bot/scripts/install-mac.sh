#!/usr/bin/env bash
# One-line install for Mac. Copy the command from the Lead Bot page; it looks like
#   curl -fsSL https://<team app>/api/bot/install.sh | bash -s -- ZT1....
# No app, no installer package, nothing for Gatekeeper to block. It
#   1. downloads the bot into ~/Library/Application Support/ZenTrades Lead Bot (your leads stay in its out/ folder);
#   2. asks for your name and, optionally, a HubSpot token (kept from last time on a reinstall);
#   3. gets Node.js 22 and the browser driver, and checks the setup;
#   4. starts the background agent now and at every login: runs "Run now" from the Lead Bot page.
# Running it again updates the bot and keeps your settings. Remove with scripts/uninstall-mac.sh.
set -euo pipefail
APP="${ZT_APP_URL:-__ZT_APP__}"
CODE="${1:-${ZT_SETUP_CODE:-}}"
DIR="${ZT_INSTALL_DIR:-$HOME/Library/Application Support/ZenTrades Lead Bot}"
LABEL="com.zentrades.leadbot"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ask() { # ask VAR "Question" [secret]; fails when there is no keyboard to ask (automated runs)
  local v=""
  ( : </dev/tty ) 2>/dev/null || return 1   # no keyboard: don't hang
  printf '%s: ' "$2" >/dev/tty              # the question itself (read -p would print it to stderr)
  if [[ -n "${3:-}" ]]; then read -r -s v </dev/tty || return 1; echo >/dev/tty
  else read -r v </dev/tty || return 1; fi
  printf -v "$1" '%s' "$v"
}
envget() { [[ -f "$DIR/.env" ]] && sed -n "s/^$1=//p" "$DIR/.env" | tail -1 || true; }

say "ZenTrades Lead Bot: installing for $(id -un)"
[[ -n "$CODE" ]] || ask CODE "Team setup code (from the Lead Bot page)" || true
[[ "$CODE" == ZT1.* ]] || { echo "That team setup code is not valid: copy the whole command again from the Lead Bot page."; exit 1; }

# 1. The bot's files.
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
if [[ -n "${ZT_BUNDLE_DIR:-}" ]]; then
  mkdir -p "$tmp/zt-lead-bot"; cp -R "$ZT_BUNDLE_DIR/." "$tmp/zt-lead-bot/"   # automated tests: a local copy
else
  curl -fsSL -H "Authorization: Bearer $CODE" "$APP/api/bot/bundle?os=mac" -o "$tmp/bot.zip" \
    || { echo "Could not download the bot from $APP. Check the internet connection, or copy the command again (the setup code may have changed)."; exit 1; }
  unzip -q "$tmp/bot.zip" -d "$tmp"
fi
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true   # stop the running agent before replacing its files
mkdir -p "$DIR"
rm -rf "$DIR/src" "$DIR/scripts" "$DIR/config" "$DIR/test"
cp -R "$tmp/zt-lead-bot/." "$DIR/"
chmod +x "$DIR"/scripts/*.sh

# 2. Settings (.env, readable only by you).
NAME="${ZT_SDR_NAME:-$(envget ZT_SDR_NAME)}"
TOKEN="${HUBSPOT_TOKEN:-$(envget HUBSPOT_TOKEN)}"
# Runs start only from Run now on the Lead Bot page, unless a time is given at install (ZT_RUN_AT=07:30).
RUN_AT="${ZT_RUN_AT:-off}"
MIX="$(envget ZT_MIX)"; MIX="${MIX:-even}"
while [[ -z "$NAME" ]]; do ask NAME "Your name, as the team should see it" || break; done
if [[ -z "$TOKEN" && -z "${ZT_SKIP_TOKEN_QUESTION:-}" ]]; then
  ask TOKEN "HubSpot token, optional: press Enter to skip (leads then aren't checked against HubSpot)" secret || true
fi
[[ -n "$NAME" ]] || { echo "Your name is needed. Run the command again in Terminal."; exit 1; }
umask 077
cat > "$DIR/.env" <<ENV
# Your settings. Never share this file outside the team.
HUBSPOT_TOKEN=$TOKEN
ZT_SDR_NAME=$NAME
ZT_SETUP_CODE=$CODE
ZT_MIX=$MIX
# "off": runs start only when you press Run now on the Lead Bot page. A time (24h, e.g. 07:30) adds a daily run.
ZT_RUN_AT=$RUN_AT
ENV
umask 022

# 3. Node.js, the browser driver, and the setup check.
say "Getting what the bot needs (first time takes a minute or two)"
bash "$DIR/scripts/setup-mac.sh" --no-schedule ${ZT_OFFLINE:+--offline}

# 4. The background agent: starts at login, restarts if it crashes.
NODE="$DIR/node/bin/node"; [[ -x "$NODE" ]] || NODE="$(command -v node)"
mkdir -p "$HOME/Library/LaunchAgents" "$DIR/logs"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$DIR/scripts/bot.sh</string><string>agent</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$(dirname "$NODE"):/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>60</integer>
  <key>StandardOutPath</key><string>$DIR/logs/agent.out</string>
  <key>StandardErrorPath</key><string>$DIR/logs/agent.out</string>
</dict></plist>
PL
plutil -lint "$PLIST" >/dev/null
if [[ -z "${ZT_NO_LAUNCHD:-}" ]]; then
  launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null || launchctl load -w "$PLIST"
fi

say "Done. The lead bot is installed and running in the background."
if [[ "$RUN_AT" == off ]]; then echo "  - It runs when you press Run now on the Lead Bot page:"
else echo "  - It runs once a day (from $RUN_AT, or when the Mac is next on) and when you press Run now on the Lead Bot page:"; fi
echo "      $APP/lead-bot"
echo "  - Leads land on that page and in: $DIR/out"
echo "  - Nothing to open or keep running: it starts by itself when you log in."
echo "  - To remove it:  bash \"$DIR/scripts/uninstall-mac.sh\""
