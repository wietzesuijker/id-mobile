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
touch "$out/started"
# A crash can end a step, or pass unseen between two.
finish() {
  local status=$?
  xcrun simctl io "$device" screenshot "$out/last.png" || true
  xcrun simctl spawn "$device" log show --last 60m --predicate 'subsystem == "com.facebook.react.log"' > "$out/app-log.txt" || true
  local crashes
  crashes=$(find ~/Library/Logs/DiagnosticReports -name '*.ips' -newer "$out/started" -exec grep -l "$app" {} + 2> /dev/null || true)
  if [ -n "$crashes" ]; then
    echo "$crashes" | while IFS= read -r report; do cp "$report" "$out/"; done
    echo "::error::The app crashed"
    exit 1
  fi
  exit $status
}
trap finish EXIT
xcrun simctl install "$device" build/Build/Products/Release-iphonesimulator/*.app
# Maestro can hang for good when the simulator is slow to answer. macOS has no timeout command, and the alarm outlives exec.
# Its output goes to a file and not a pipe, which a program it leaves behind could hold open.
flow() {
  local status=0
  perl -e 'alarm shift; exec @ARGV' 900 maestro --device "$device" test --no-ansi --test-output-dir "$out/$1" "test/phone/$1.yaml" > "$out/$1.txt" 2>&1 || status=$?
  cat "$out/$1.txt"
  return $status
}
for flow in 1-download 2-identify 3-restart; do
  status=0
  flow "$flow" || status=$?
  # The tool can hang, or lose its driver before or during a flow. Then no step has failed, and the app was not at fault.
  # If the app crashed, `finish` still finds the report.
  if [ $status != 0 ]; then
    ! grep -rqsE '"status" ?: ?"FAILED"' "$out/$flow" || exit $status
    echo "::warning::The test tool died in $flow, and runs again"
    # A name given before the tool died would count twice, and the first flow starts from an empty app.
    [ "$flow" != 2-identify ] || flow 1-download
    flow "$flow"
  fi
  xcrun simctl terminate "$device" $app || true
done
