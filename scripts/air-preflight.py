"""Validate owner-requested air release metadata against the tested dist tree."""
import json,hashlib,sys,pathlib,re
root=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '.')
request=json.loads((root/'release/air-request.json').read_text())
version=(root/'web-version.txt').read_text().strip()
if not re.fullmatch(r'[1-9]\d{0,2}\.(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2})',version) or tuple(map(int,version.split('.')))<=(1,8,0):
    sys.exit('Require a higher three-part web version')
dist=pathlib.Path('dist')
files={p.relative_to(dist).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in dist.rglob('*') if p.is_file()}
digest=hashlib.sha256(json.dumps(files,sort_keys=True).encode()).hexdigest()
if 'index.html' not in files or request!={'version':version,'treeSha256':digest,'shell':10,'bridge':2,'schema':14,'backup':4}:
    sys.exit('Incorrect or stale air request')
print('Verified web',version,digest)
