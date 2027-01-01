#!/usr/bin/env bash
# Runs the web version in Safari on an iPhone simulator, and opens it again when the site cannot be reached.
set -euo pipefail
cd "$(dirname "$0")/../.."
out=phone-results
export MAESTRO_DRIVER_STARTUP_TIMEOUT=600000 MAESTRO_CLI_NO_ANALYTICS=1
mkdir -p "$out"
node test/web/serve.mjs &
server=$!
device=$(xcrun simctl list devices available -j | jq -r '[.devices[][] | select(.name | startswith("iPhone"))][0].udid')
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device" -b
trap 'xcrun simctl io "$device" screenshot "$out/last.png" || true; kill $server 2> /dev/null || true' EXIT
# The test tool can also die without exiting, so each try gets 15 minutes.
# Its output goes to a file and not a pipe, which a program it leaves behind could hold open.
flow() {
  local status=0
  perl -e 'alarm shift; exec @ARGV' 900 maestro --device "$device" test --no-ansi --test-output-dir "$out/$1" "test/phone/$1.yaml" > "$out/$1.txt" 2>&1 || status=$?
  cat "$out/$1.txt"
  return $status
}

# On a busy runner the test tool can stop answering on its first try.
# The next try starts on a clean phone, because a tab left open would hold the saved data.
flow safari-1-download || {
  echo "::warning::The Safari download needed a second try"
  xcrun simctl shutdown "$device"
  xcrun simctl erase "$device"
  xcrun simctl bootstatus "$device" -b
  flow safari-1-download
}
kill $server
xcrun simctl terminate "$device" com.apple.mobilesafari
flow safari-2-site-down || {
  # The tool can also die halfway, or the simulator can take too long to open Safari (error 60).
  # Then no step has failed, or the tool's own error ended it, and the page was not at fault.
  grep -qE 'Exception in thread "main"|NSPOSIXErrorDomain, code=60' "$out/safari-2-site-down.txt" \
    || ! grep -rqsE '"status" ?: ?"FAILED"' "$out/safari-2-site-down" || exit 1
  echo "::warning::The test tool died with the site down, and runs again"
  flow safari-2-site-down
}
