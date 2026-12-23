#!/usr/bin/env bash
set -eu
base=android/app/src/main/java/com/budgettracker/app
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
export PASS=android KEY_PASS=android ALIAS=androiddebugkey
ks=${1:-"$temp/test.jks"}
if [ -z "${1:-}" ]; then
  keytool -genkeypair -alias "$ALIAS" -keyalg RSA -keystore "$ks" -storepass android -dname CN=Test -validity 1
fi
java -m jdk.compiler/com.sun.tools.javac.Main -d "$temp" "$base/AirPackage.java" scripts/{SignAir,TestAir}.java
java -cp "$temp" com.budgettracker.app.SignAir "$ks" dist 1.18.0 "$temp/test.bt"
java -cp "$temp" com.budgettracker.app.TestAir "$ks" "$temp/test.bt"
if [ -n "${2:-}" ]; then
  mkdir -p "$2"
  java -cp "$temp" com.budgettracker.app.SignAir "$ks" "$RUNNER_TEMP/prior-web/dist" 1.9.1 "$2/prior.bt"
  cp "$temp/test.bt" "$2/good.bt"
  if [ -n "${3:-}" ]; then
    mkdir -p android/app/src/androidTest/assets
    java -cp "$temp" com.budgettracker.app.SignAir "$ks" "$3" 1.18.2 android/app/src/androidTest/assets/restart.bt
  fi
  mkdir "$temp/bad"
  echo '<html>Interrupted test</html>' >"$temp/bad/index.html"
  cp dist/favicon.svg "$temp/bad/"
  java -cp "$temp" com.budgettracker.app.SignAir "$ks" "$temp/bad" 1.18.1 "$2/bad.bt"
fi

python3 - <<'PY'
import pathlib, hashlib, json
d = pathlib.Path('dist')
files = {p.relative_to(d).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in d.rglob('*') if p.is_file()}
print('Candidate tree:', hashlib.sha256(json.dumps(files,sort_keys=True).encode()).hexdigest())
PY
