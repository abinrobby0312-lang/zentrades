#!/usr/bin/env bash
# Builds ZenTrades-Lead-Bot.pkg. Runs on a Mac (pkgbuild and productbuild come with macOS); CI uses a macOS runner.
#   bash installer/mac/build-pkg.sh [output.pkg]
set -euo pipefail
BOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-$BOT/build/ZenTrades-Lead-Bot.pkg}"
VERSION="$(node -p "require('$BOT/package.json').version")"
W="$BOT/build/mac"
APPDIR="$W/root/Applications/ZenTrades Lead Bot.app"
rm -rf "$W"; mkdir -p "$APPDIR/Contents/MacOS" "$APPDIR/Contents/Resources" "$(dirname "$OUT")"

sed "s/@VERSION@/$VERSION/g" "$BOT/installer/mac/Info.plist" > "$APPDIR/Contents/Info.plist"
cp "$BOT/installer/mac/launcher.sh" "$APPDIR/Contents/MacOS/ZenTrades Lead Bot"
chmod 755 "$APPDIR/Contents/MacOS/ZenTrades Lead Bot"
node "$BOT/installer/stage.mjs" --os mac --out "$APPDIR/Contents/Resources/bot"
chmod 755 "$APPDIR/Contents/Resources/bot/scripts/"*.sh
plutil -lint "$APPDIR/Contents/Info.plist"

# Install exactly at /Applications (not wherever an older copy happens to be).
pkgbuild --analyze --root "$W/root" "$W/components.plist"
plutil -replace 0.BundleIsRelocatable -bool NO "$W/components.plist"
pkgbuild --root "$W/root" --component-plist "$W/components.plist" --identifier com.zentrades.leadbot \
  --version "$VERSION" --install-location / "$W/LeadBot-component.pkg"
sed "s/@VERSION@/$VERSION/g" "$BOT/installer/mac/distribution.xml" > "$W/distribution.xml"
productbuild --distribution "$W/distribution.xml" --resources "$BOT/installer/mac/resources" --package-path "$W" "$OUT"
echo "Built $OUT ($(du -h "$OUT" | cut -f1))"
