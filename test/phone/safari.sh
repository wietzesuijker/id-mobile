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
flow() { maestro --device "$device" test --no-ansi --test-output-dir "$out/$1" "test/phone/$1.yaml"; }

# On a busy runner the test tool can stop answering on its first try.
flow safari-1-download || { echo "::warning::The Safari download needed a second try"; flow safari-1-download; }
kill $server
xcrun simctl terminate "$device" com.apple.mobilesafari
flow safari-2-site-down
