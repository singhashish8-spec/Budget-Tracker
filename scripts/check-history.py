"""Check the staged index against BASE, or a revision range BASE HEAD."""
import re
import subprocess
import sys

def git(*args):
    return subprocess.check_output(["git", *args])

base, *target = sys.argv[1:]
span = [base, target[0]] if target else ["--cached", base]
paths = git("diff", "--no-renames", "--name-only", "-z", *span, "--").decode().split("\0")
added = False
for path in paths:
    if not path.startswith("docs/history/sessions/"):
        continue
    if not re.fullmatch(r"docs/history/sessions/\d{4}-\d{2}-\d{2}-session-\d+[-\w]*\.md", path):
        sys.exit("Use a dated session filename per docs/history/README.md")
    before = git("show", f"{base}:{path}") if git("ls-tree", base, "--", path) else b""
    revision = target[0] if target else ""
    exists = git("ls-tree", revision, "--", path) if revision else git("ls-files", "--stage", "--", path)
    if not exists:
        sys.exit("Do not remove session records")
    after = git("show", f"{revision}:{path}")
    if not after.startswith(before):
        sys.exit("Preserve earlier session text. Append corrections.")
    added |= bool(after[len(before):].strip())
if not added or "docs/history/status.md" not in paths:
    sys.exit("Add a dated session entry and update docs/history/status.md")
print("Session addition and status update found")
