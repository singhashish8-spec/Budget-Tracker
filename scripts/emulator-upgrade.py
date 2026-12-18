"""Debug WebView test for CI's disposable, synthetic Android emulator only."""
import json
import subprocess
import sys
import time
from urllib.request import urlopen
from websocket import create_connection

package = 'com.budgettracker.app'

def adb(*args):
    return subprocess.check_output(['adb', '-e', *args], text=True).strip()

def launch(apk):
    if apk:
        assert 'Success' in adb('install', '-r', apk)
    adb('shell','am','start','-W','-n',package+'/.MainActivity')
    pid = adb('shell','pidof',package).split()[0]
    adb('forward','tcp:9222','localabstract:webview_devtools_remote_'+pid)
    for i in range(45):
        try:
            with urlopen('http://127.0.0.1:9222/json/list',timeout=2) as response:
                target=next(t for t in json.load(response) if t['type']=='page')
            return create_connection(target['webSocketDebuggerUrl'],suppress_origin=True,timeout=8)
        except Exception:
            if i==44:
                raise
            time.sleep(1)

def wait(expression, label):
    print('Checking',label,flush=True)
    for _ in range(60):
        ws.send(json.dumps(dict(id=1,method='Runtime.evaluate',params=dict(expression=expression,returnByValue=True))))
        while True:
            result=json.loads(ws.recv())
            if result.get('id')==1:
                break
        if result.get('result',{}).get('result',{}).get('value'):
            return
        time.sleep(.5)
    raise AssertionError(label)

def click(text):
    wait("""(()=>{let el=[...document.querySelectorAll('button,[role=button],span,div,b')]
    .reverse().find(e=>e.getBoundingClientRect().width && (e.innerText?.trim()===%s || e.getAttribute('aria-label')===%s));
    if(!el)return false;el.click();return true})()"""%(json.dumps(text),json.dumps(text)),text)

def fill(placeholder,value):
    wait("""(()=>{let el=document.querySelector('input[placeholder="%s"]');if(!el)return false;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,%s);
    el.dispatchEvent(new Event('input',{bubbles:true}));return true})()"""%(placeholder,json.dumps(value)),placeholder)

def stop():
    ws.close()
    adb('shell','am','force-stop',package)
    adb('forward','--remove','tcp:9222')

if adb('shell','getprop','ro.kernel.qemu')!='1' and adb('shell','getprop','ro.boot.qemu')!='1':
    raise SystemExit('Requires isolated emulator')
adb('shell','svc','wifi','disable')
adb('shell','svc','data','disable')
ws=launch(sys.argv[1])
for action in ('Get started','Continue','Start tracking','Add a transaction','Add manually'):
    click(action)
    if action=='Start tracking': click('Continue without capture')
fill('0','123.45')
fill('What was it for? (optional)','Fixture Merchant')
click('Add spend')
wait("document.body.innerText.includes('Fixture Merchant')",'prior expense')
stop()
for apk in [sys.argv[2],None]:
    ws=launch(apk)
    wait("document.body.innerText.includes('Fixture Merchant') && document.body.innerText.includes('123.45')",'expense survives')
    for action in ('Open menu','Settings','App updates'):
        click(action)
    wait("document.body.innerText.includes('Bridge 2') && document.body.innerText.includes('Active sources · None')",'bridge and default privacy')
    stop()
print('Offline debug upgrade and restart passed')

assert 'Success' in adb('install','-r','android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk')
def stage(fixture):
    result=adb('shell','am','instrument','-w','-e','fixture',fixture,'-e','class',package+'.AirStageTest',
               package+'.test/androidx.test.runner.AndroidJUnitRunner')
    assert 'OK (1 test)' in result,result
stage('good.bt')
for expected in ['1.8.1','1.8.1','1.8.0']:
    if expected=='1.8.0':
        stage('bad.bt')
        ws=launch(None)
        wait("document.body.innerText.includes('Interrupted test')",'failed candidate started')
        stop()
    ws=launch(None)
    wait("document.body.innerText.includes('Fixture Merchant')",'ledger survived')
    for action in ('Open menu','Settings','App updates'):
        click(action)
    wait("document.body.innerText.includes('Web "+expected+"')",'verified version '+expected)
    stop()
print('Signed activation, replay protection, tamper rejection, interrupted boot and offline rollback passed')
