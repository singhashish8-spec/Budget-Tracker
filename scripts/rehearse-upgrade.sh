#!/usr/bin/env bash
set -eu
previous="$RUNNER_TEMP/bt-previous"
candidate="$PWD/android/app/build/outputs/apk/debug/app-debug.apk"
old="$previous/android/app/build/outputs/apk/debug/app-debug.apk"
sdk="$ANDROID_HOME"
"$sdk/cmdline-tools/latest/bin/sdkmanager" "emulator" "system-images;android-35;google_apis;x86_64"
echo no | "$sdk/cmdline-tools/latest/bin/avdmanager" create avd -n paired -k "system-images;android-35;google_apis;x86_64"
"$sdk/emulator/emulator" @paired -no-window -no-audio -no-snapshot -no-boot-anim -gpu swiftshader_indirect > "$RUNNER_TEMP/emulator.log" 2>&1 &
pid=$!
trap 'kill "$pid" || true' EXIT
timeout 240 bash -c 'until adb -e shell getprop sys.boot_completed 2>/dev/null | grep -q 1; do sleep 3; done'
adb -e shell input keyevent 82
(cd "$previous" && npm ci --legacy-peer-deps --no-audit --no-fund && npm run build && npx cap sync android && cd android && bash gradlew --no-daemon :app:assembleDebug)
pip install playwright
python3 scripts/emulator-upgrade.py "$old" "$candidate"
