#!/bin/bash
# "ZenTrades Lead Bot.app" — first launch asks for your settings and sets up the bot; later launches show a menu.
# The program lives in the app; your settings, leads and Node live in ~/Library/Application Support/ZenTrades Lead Bot.
# Automated test mode: ZT_CI_SETUP=1 with ZT_SDR_NAME, HUBSPOT_TOKEN, ZT_SETUP_CODE set skips all dialogs.
set -uo pipefail
TITLE="ZenTrades Lead Bot"
RES="$(cd "$(dirname "$0")/../Resources" && pwd)"
DIR="${ZT_HOME:-$HOME/Library/Application Support/ZenTrades Lead Bot}"
ENVF="$DIR/.env"

# --- dialogs (arguments go to AppleScript as data, never pasted into code) ---
ask() { # prompt default [hidden]
  osascript - "$1" "$2" "${3:-}" "$TITLE" 2>/dev/null <<'AS'
on run argv
  if (item 3 of argv) is "hidden" then
    set r to display dialog (item 1 of argv) default answer (item 2 of argv) with hidden answer with title (item 4 of argv) buttons {"Cancel", "OK"} default button "OK"
  else
    set r to display dialog (item 1 of argv) default answer (item 2 of argv) with title (item 4 of argv) buttons {"Cancel", "OK"} default button "OK"
  end if
  return text returned of r
end run
AS
}
tell_user() { osascript - "$1" "$TITLE" >/dev/null 2>&1 <<'AS'
on run argv
  display dialog (item 1 of argv) with title (item 2 of argv) buttons {"OK"} default button "OK"
end run
AS
}
choose() { osascript - "$TITLE" "$@" 2>/dev/null <<'AS'
on run argv
  set opts to items 2 thru -1 of argv
  set r to choose from list opts with title (item 1 of argv) with prompt "What would you like to do?" default items {item 1 of opts} OK button name "Go"
  if r is false then return ""
  return item 1 of r
end run
AS
}
# Runs a bot command in a Terminal window, so you can watch it (a .command file needs no extra permissions).
in_terminal() {
  local f; f="$(mktemp -t ztbot).command"
  printf '#!/bin/bash\ncd %q || exit 1\n%s\necho\necho "Done. Leads are in: %s/out"\n' "$DIR" "$1" "$DIR" > "$f"
  chmod +x "$f"; open -a Terminal "$f"
}

env_get() { [[ -f "$ENVF" ]] && grep -E "^$1=" "$ENVF" | tail -1 | cut -d= -f2- || true; }
env_set() { # key value (empty value removes the line)
  local tmp; tmp="$(mktemp)"
  [[ -f "$ENVF" ]] && grep -vE "^$1=" "$ENVF" > "$tmp" || true
  [[ -n "$2" ]] && printf '%s=%s\n' "$1" "$2" >> "$tmp"
  mv "$tmp" "$ENVF"; chmod 600 "$ENVF"
}

# --- keep the program in the support folder in step with this app (settings, leads, history, logs, Node kept) ---
mkdir -p "$DIR/out"
rsync -a --delete --exclude /.env --exclude /out --exclude /data --exclude /logs --exclude /node "$RES/bot/" "$DIR/" \
  || { tell_user "Could not copy the lead bot into $DIR."; exit 1; }
chmod +x "$DIR"/scripts/*.sh

settings() {
  local name token code at
  name="$(ask "Your name, as the team will see it:" "$(env_get ZT_SDR_NAME)")" || return 1
  [[ -n "$name" ]] || { tell_user "Your name is needed."; return 1; }
  token="$(ask "Your HubSpot private-app token (read-only scopes):" "$(env_get HUBSPOT_TOKEN)" hidden)" || return 1
  [[ -n "$token" ]] || { tell_user "The HubSpot token is needed."; return 1; }
  code="$(ask "Team setup code (on the Lead Bot page after you sign in; starts with ZT1.):" "$(env_get ZT_SETUP_CODE)")" || return 1
  [[ "$code" == ZT1.* ]] || { tell_user "That team setup code doesn't look right: it starts with ZT1. Copy it again from the Lead Bot page."; return 1; }
  at="$(ask "Run every day at (24-hour clock, HH:MM). Leave empty to run it yourself:" "$(cat "$DIR/.schedule" 2>/dev/null || echo 07:30)")" || return 1
  if [[ -n "$at" && ! "$at" =~ ^([01]?[0-9]|2[0-3]):[0-5][0-9]$ ]]; then tell_user "Please enter the time as HH:MM, for example 07:30."; return 1; fi
  [[ -f "$ENVF" ]] || printf '# Lead bot settings. Change them from the app (Change settings).\n# Holds your HubSpot token and the team key: never share this file outside the team.\nZT_MIX=even\n' > "$ENVF"
  env_set ZT_SDR_NAME "$name"; env_set HUBSPOT_TOKEN "$token"; env_set ZT_SETUP_CODE "$code"
  env_set ZT_TEAM_URL ""; env_set ZT_TEAM_KEY ""
  if [[ -n "$at" ]]; then echo "$at" > "$DIR/.schedule"; in_terminal "bash scripts/setup-mac.sh --at $at"
  else rm -f "$DIR/.schedule"; bash "$DIR/scripts/install-mac-schedule.sh" --remove >/dev/null 2>&1; in_terminal "bash scripts/setup-mac.sh --no-schedule"; fi
}

if [[ -n "${ZT_CI_SETUP:-}" ]]; then
  [[ -f "$ENVF" ]] || printf 'ZT_MIX=even\n' > "$ENVF"
  env_set ZT_SDR_NAME "${ZT_SDR_NAME:?}"; env_set HUBSPOT_TOKEN "${HUBSPOT_TOKEN:?}"; env_set ZT_SETUP_CODE "${ZT_SETUP_CODE:?}"
  exec bash "$DIR/scripts/setup-mac.sh" --no-schedule --offline
fi

if [[ ! -s "$ENVF" || -z "$(env_get HUBSPOT_TOKEN)" ]]; then
  tell_user "Welcome! The lead bot needs three things once: your name, your HubSpot token, and the team setup code from the Lead Bot page. It uses Google Chrome (or Microsoft Edge), so have one of them installed."
  settings; exit 0
fi

case "$(choose "Run lead bot now" "Run with the browser visible" "Check HubSpot dedupe" "Open leads folder" "Check setup" "Change settings or daily time" "Turn off the daily run")" in
  "Run lead bot now") in_terminal "./scripts/bot.sh now" ;;
  "Run with the browser visible") in_terminal "./scripts/bot.sh headed" ;;
  "Check HubSpot dedupe") in_terminal "./scripts/bot.sh check" ;;
  "Open leads folder") open "$DIR/out" ;;
  "Check setup") in_terminal "./scripts/bot.sh doctor" ;;
  "Change settings or daily time") settings ;;
  "Turn off the daily run") bash "$DIR/scripts/install-mac-schedule.sh" --remove >/dev/null 2>&1; rm -f "$DIR/.schedule"; tell_user "The daily run is off. Turn it back on with 'Change settings or daily time'." ;;
  *) ;;
esac
exit 0
