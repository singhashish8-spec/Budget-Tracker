"""Compare every expected web asset with the synced directory or compiled APK."""
import hashlib
import json
import pathlib
import sys
import zipfile

root = pathlib.Path('dist')
expected = {p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in root.rglob('*') if p.is_file()}
if 'index.html' not in expected:
    sys.exit('Build web assets first')
if len(sys.argv) == 2:
    with zipfile.ZipFile(sys.argv[1]) as apk:
        for path, digest in expected.items():
            key = 'assets/public/' + path
            if apk.namelist().count(key) != 1 or hashlib.sha256(apk.read(key)).hexdigest() != digest:
                sys.exit('Unexpected APK asset ' + path)
else:
    for path, digest in expected.items():
        if hashlib.sha256((pathlib.Path('android/app/src/main/assets/public') / path).read_bytes()).hexdigest() != digest:
            sys.exit('Unexpected synced asset ' + path)
print(json.dumps({'files': len(expected), 'web': pathlib.Path('web-version.txt').read_text().strip(),
                  'treeSha256': hashlib.sha256(json.dumps(expected, sort_keys=True).encode()).hexdigest()}))
