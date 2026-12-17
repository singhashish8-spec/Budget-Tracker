"""CI only. Drive two debug APKs on a fresh, offline emulator with synthetic data."""
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

package = 'com.budgettracker.app'

def adb(*args):
    return subprocess.check_output(['adb', '-e', *args], text=True).strip()

def launch(pw, apk):
    if apk:
        assert 'Success' in adb('install', '-r', apk)
    adb('shell','am','start','-W','-n',package+'/.MainActivity')
    pid = adb('shell','pidof',package).split()[0]
    adb('forward','tcp:9222','localabstract:webview_devtools_remote_'+pid)
    for i in range(40):
        try:
            browser=pw.chromium.connect_over_cdp('http://127.0.0.1:9222',timeout=3000)
            page=browser.contexts[0].pages[0]
            page.set_default_timeout(30000)
            return page
        except Exception:
            if i==39:
                raise
            time.sleep(1)

def stop():
    adb('shell','am','force-stop',package)
    adb('forward','--remove','tcp:9222')

if adb('shell','getprop','ro.kernel.qemu')!='1':
    raise SystemExit('Requires isolated emulator')
adb('shell','svc','wifi','disable')
adb('shell','svc','data','disable')
with sync_playwright() as pw:
    p=launch(pw,sys.argv[1])
    for action in ('Get started','Continue','Start tracking','Add a transaction'):
        p.get_by_role('button',name=action,exact=True).click()
    p.get_by_text('Add manually',exact=True).click()
    p.get_by_placeholder('0',exact=True).fill('123.45')
    p.get_by_placeholder('What was it for? (optional)').fill('Fixture Merchant')
    p.get_by_role('button',name='Add spend',exact=True).click()
    p.get_by_text('Fixture Merchant',exact=True).first.wait_for()
    stop()
    for apk in [sys.argv[2],None]:
        p=launch(pw,apk)
        p.get_by_text('Fixture Merchant',exact=True).first.wait_for()
        p.get_by_text('123.45').first.wait_for()
        p.get_by_role('button',name='Open menu').click()
        p.get_by_text('Settings',exact=True).first.click()
        p.get_by_text('App updates',exact=True).first.click()
        p.get_by_text('Bridge 2',exact=False).wait_for()
        p.get_by_text('Active sources · None',exact=False).wait_for()
        stop()
print('Offline debug upgrade and restart passed')
