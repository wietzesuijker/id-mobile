#!/usr/bin/env bash
# Runs the release build on the connected Android device: download, lose the connection, decide, die, come back.
set -euo pipefail
cd "$(dirname "$0")/../.."
app=io.github.wietzesuijker.namelywild
out=phone-results
export MAESTRO_CLI_NO_ANALYTICS=1
mkdir -p "$out"
log=
trap 'kill $log 2> /dev/null || true; adb exec-out screencap -p > "$out/last.png" || true' EXIT
# A file and not a pipe, which a program the test tool leaves behind could hold open.
try() {
  local status=0
  maestro test --no-ansi --test-output-dir "$results" "test/phone/$1.yaml" > "$results.txt" 2>&1 || status=$?
  cat "$results.txt"
  return $status
}
flow() {
  local results="$out/${2:-}$1"
  try "$1" && return
  # An emulator can drop its connection for a moment, and its launcher can freeze behind a dialog that covers the app.
  # Any other failure is the app's. A try that broke off after its first decision fails again, as the feed has moved on.
  grep -rqsE --include=maestro.log --include='*.json' --include='*.txt' \
    "device offline|Device server died|is unreachable during|UNAVAILABLE|Launcher isn.t responding" "$results" "$results.txt" || return 1
  echo "::warning::The emulator, not the app, got in the way of $1, which runs again"
  timeout 120 adb wait-for-device
  # The test tool clears the log, and with it any crash from the run that broke off.
  adb logcat -d >> "$out/logcat-broken-off.txt"
  adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null
  try "$1"
}
new=android/app/build/outputs/apk/release/app-release.apk

# The launcher can freeze on a slow emulator, and its dialog would cover the app.
adb shell settings put global hide_error_dialogs 1

# What was decided in the released app outlives an update.
adb install released.apk
flow 1-download update-
flow 2-identify update-
adb install -r $new
# Written as it comes, because the test tool clears the phone's log before every flow.
while true; do adb wait-for-device logcat || sleep 1; done > "$out/logcat.txt" 2> /dev/null &
log=$!
flow 3-restart update-
adb uninstall $app

adb install $new
flow 1-download

adb shell cmd connectivity airplane-mode enable
adb shell dumpsys gfxinfo $app reset > /dev/null
flow 2-identify
adb shell dumpsys gfxinfo $app > "$out/frames.txt"
adb shell dumpsys meminfo $app > "$out/memory.txt"
adb shell am force-stop $app
flow 3-restart

for _ in 1 2 3 4 5; do
  adb shell am force-stop $app
  adb shell am start -W -n $app/.MainActivity | grep TotalTime
done | tee "$out/cold-start.txt"

# Two runs measured 1313 and 1818 ms, and 114 MB. Runners differ that much, so this only catches a large step back.
start=$(grep -oE '[0-9]+' "$out/cold-start.txt" | sort -n | sed -n 3p)
memory=$(($(grep -oE 'TOTAL PSS: +[0-9]+' "$out/memory.txt" | grep -oE '[0-9]+') / 1024))
echo "Median cold start $start ms (at most 3000), memory $memory MB (at most 250)"
((start <= 3000 && memory <= 250)) || { echo "Over the limit"; exit 1; }

adb shell settings put system font_scale 2.0
adb shell cmd uimode night yes
flow 4-large-text

# With error dialogs off, a crash can pass unseen.
[ -s "$out/logcat.txt" ] || { echo "The phone's log is empty"; exit 1; }
if grep -E "Process: $app,|ANR in $app|>>> $app <<<" "$out"/logcat*.txt; then
  echo "The app crashed or froze"
  exit 1
fi
