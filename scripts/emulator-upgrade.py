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
fill('0','123.45')
fill('What was it for? (optional)','Fixture Merchant')
click('Add spend')
wait("document.body.innerText.includes('Fixture Merchant')",'prior expense')
stop()
for apk in [sys.argv[2],None]:
    ws=launch(apk)
    if apk:
        wait("document.body.innerText.includes('Choose your sources') && document.body.innerText.includes('Permission history')",'fresh consent')
        click('Continue without capture')
    wait("document.body.innerText.includes('Fixture Merchant') && document.body.innerText.includes('123.45')",'expense survives')
    for action in ('Open menu','Settings','App updates'):
        click(action)
    wait("document.body.innerText.includes('Bridge 2') && document.body.innerText.includes('Active sources · None')",'bridge and default privacy')
    stop()
print('Offline debug upgrade and restart passed')
