#!/usr/bin/env bash
# Runs the release build on an iOS simulator. A simulator shares the Mac's connection, so this does not go offline.
set -euo pipefail
cd "$(dirname "$0")/../.."
app=io.github.wietzesuijker.namelywild
out=phone-results
# The first start on a fresh simulator takes minutes.
export MAESTRO_DRIVER_STARTUP_TIMEOUT=600000 MAESTRO_CLI_NO_ANALYTICS=1
mkdir -p "$out"
device=$(xcrun simctl list devices available -j | jq -r '[.devices[][] | select(.name | startswith("iPhone"))][0].udid')
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device" -b
trap 'xcrun simctl io "$device" screenshot "$out/last.png" || true' EXIT
xcrun simctl install "$device" build/Build/Products/Release-iphonesimulator/*.app
for flow in 1-download 2-identify 3-restart; do
  maestro --device "$device" test --no-ansi --test-output-dir "$out/$flow" "test/phone/$flow.yaml"
  xcrun simctl terminate "$device" $app || true
done

# A crash between two steps can pass unseen.
if grep -l "$app" ~/Library/Logs/DiagnosticReports/*.ips 2> /dev/null; then
  cp ~/Library/Logs/DiagnosticReports/*.ips "$out/"
  echo "The app crashed"
  exit 1
fi
