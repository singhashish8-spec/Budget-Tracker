"""Verify the source manifest and backup allowlists without an Android SDK."""
from pathlib import Path
from xml.etree import ElementTree

main = Path(__file__).resolve().parents[1] / 'android/app/src/main'
app = ElementTree.parse(main / 'AndroidManifest.xml').find('application')
ns = '{http://schemas.android.com/apk/res/android}'
if app.get(ns + 'allowBackup') != 'true':
    raise SystemExit('Android backup disabled')
for attribute, groups in [('fullBackupContent', ['.']), ('dataExtractionRules', ['cloud-backup', 'device-transfer'])]:
    resource = app.get(ns + attribute)
    if not resource or not resource.startswith('@xml/'):
        raise SystemExit(f'Missing manifest rule: {attribute}')
    root = ElementTree.parse(main / 'res' / (resource[1:] + '.xml'))
    for name in groups:
        group = root.find(name)
        if group is None or len(group) != 1 or group[0].tag != 'include' or group[0].attrib != {
            'domain': 'file', 'path': 'budget-tracker-autobackup.json'
        }:
            raise SystemExit(f'Unexpected Android backup rule: {attribute} {name}')
print('Verified source allowlists for legacy Android, cloud backup and device transfer')
