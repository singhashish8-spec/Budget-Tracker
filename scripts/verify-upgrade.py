"""Fail closed before replacing a signed release. Requires SDK build tools on PATH."""
import re
import subprocess
import sys
from pathlib import Path

def inspect(path):
    output = subprocess.check_output(['apksigner','verify','--print-certs',path], text=True)
    signers = re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([a-fA-F0-9]{64})$',output,re.M)
    manifest = subprocess.check_output(['aapt','dump','badging',path],text=True)
    info = re.search(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'",manifest)
    if len(signers)!=1 or not info or 'application-debuggable' in manifest:
        raise ValueError('Expected one verified signer and a release build')
    return info[1],int(info[2]),info[3],signers[0]

def verify(old,new,gradle):
    if old[0]!=new[0] or new[0]!='com.budgettracker.app' or new[3]!=old[3]:
        raise ValueError('Package or signer mismatch')
    if new[1]<=old[1] or new[1]!=int(re.search(r'versionCode\s+(\d+)',gradle)[1]):
        raise ValueError('Unexpected or stale version code')
    if new[2]!=re.search(r'versionName\s+"([^"]+)"',gradle)[1] or '-' in new[2]:
        raise ValueError('Candidate or wrong release version')

if __name__=='__main__':
    verify(inspect(sys.argv[1]),inspect(sys.argv[2]),Path('android/app/build.gradle').read_text())
    subprocess.run([sys.executable,'scripts/check-pair.py',sys.argv[2]],check=True)
    print('Package, signer, version and paired assets match')
