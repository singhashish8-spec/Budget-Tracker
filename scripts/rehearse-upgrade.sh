#!/usr/bin/env bash
set -euo pipefail
cd "$RUNNER_TEMP/bt-previous"
npm ci --legacy-peer-deps --no-audit --no-fund
npm run build
npx cap sync android
cd android
bash gradlew :app:assembleDebug
bash gradlew --stop
pip install websocket-client
