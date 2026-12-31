"""Debug WebView test for CI's disposable, synthetic Android emulator only."""
import json
import subprocess
import sys
import time
from urllib.request import urlopen
from websocket import create_connection, WebSocketException

package = 'com.budgettracker.app'

def adb(*args):
    return subprocess.check_output(['adb', '-e', *args], text=True).strip()

def launch(apk):
    if apk:
        assert 'Success' in adb('install', '-r', apk)
    for attempt in range(20):
        try:
            adb('shell','am','start','-W','-n',package+'/.MainActivity')
            break
        except subprocess.CalledProcessError as exc:
            print(exc.output,flush=True)
            if attempt==19:
                raise
            time.sleep(2)
    pid = adb('shell','pidof',package).split()[0]
    adb('forward','tcp:9222','localabstract:webview_devtools_remote_'+pid)
    for i in range(45):
        try:
            with urlopen('http://127.0.0.1:9222/json/list',timeout=2) as response:
                target=next(t for t in json.load(response) if t['type']=='page')
            return create_connection(target['webSocketDebuggerUrl'],suppress_origin=True,timeout=60)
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
    if apk:
        wait("document.body.innerText.includes('Choose your sources') && document.body.innerText.includes('Zepto') && document.body.innerText.includes('Google Play')",'commerce source consent')
        click('Continue without capture')
    wait("document.body.innerText.includes('Fixture Merchant') && document.body.innerText.includes('123.45')",'expense survives')
    for action in ('Open menu','Settings','App updates'):
        click(action)
    wait("document.body.innerText.includes('Bridge 2') && document.body.innerText.includes('Active sources · None')",'bridge and default privacy')
    stop()
for screen in ['Purchases','Subscriptions']:
    ws=launch(None)
    click('Open menu')
    click(screen)
    wait("document.body.innerText.includes('Import a receipt')",'new commerce screen '+screen)
    stop()
print('Offline debug upgrade and restart passed')

assert 'Success' in adb('install','-r',sys.argv[3])
ocr=adb('shell','am','instrument','-w','-e','class',package+'.ReceiptTest',
        package+'.test/androidx.test.runner.AndroidJUnitRunner')
assert 'OK (1 test)' in ocr,ocr
print('Offline invoice OCR passed')
def stage(fixture):
    result=adb('shell','am','instrument','-w','-e','fixture',fixture,'-e','class',package+'.AirStageTest',
               package+'.test/androidx.test.runner.AndroidJUnitRunner')
    assert 'OK (1 test)' in result,result
stage('prior.bt')
ws=launch(None)
for action in ('Open menu','Settings','App updates'):
    click(action)
wait("document.body.innerText.includes('Embedded version selected.') && document.body.innerText.includes('Web 1.9.0')",'reproduced embedded selection after 1.9.1')
stop()
stage('good.bt')
for expected in ['1.22.0','1.22.0','1.9.0']:
    if expected=='1.9.0':
        stage('bad.bt')
        ws=launch(None)
        wait("document.body.innerText.includes('Interrupted test')",'failed candidate started')
        stop()
    ws=launch(None)
    wait("document.body.innerText.includes('Fixture Merchant')",'ledger survived')
    for action in ('Open menu','Settings','App updates'):
        click(action)
    if expected=='1.22.0':
        wait("document.body.innerText.includes('Recovery options')",'new recovery controls')
    wait("document.body.innerText.includes('Web "+expected+"')",'verified version '+expected)
    stop()
    if expected=='1.22.0':
        ws=launch(None)
        click('Open menu')
        click('Subscriptions')
        wait("document.body.innerText.includes('Next 30 days')",'RC4 air renewal forecast')
        stop()
print('Signed activation, replay protection, tamper rejection, interrupted boot and offline rollback passed')

# Only the isolated CI emulator with the debug test package and fictional ledger.
if adb('shell','getprop','ro.boot.qemu')!='1' and adb('shell','getprop','ro.kernel.qemu')!='1':
    raise SystemExit('No emulator')
assert adb('shell','pm','path',package+'.test').startswith('package:')
ws=launch(None)
wait("document.body.innerText.includes('Fixture Merchant')",'reboot fixture')
time.sleep(7)
stop()
snapshot='files/budget-tracker-autobackup.json'
backup=subprocess.check_output(['adb','-e','exec-out','run-as',package,'cat',snapshot])
assert b'Fixture Merchant' in backup
adb('reboot')
subprocess.run(['adb','-e','wait-for-device'],check=True,timeout=120)
for _ in range(120):
    if adb('shell','getprop','sys.boot_completed')=='1':
        break
    time.sleep(1)
else:
    raise AssertionError('emulator boot timed out')
time.sleep(5)
adb('shell','input','keyevent','82')
def verify_after_restart(condition,label):
    global ws
    for attempt in range(4):
        try:
            ws=launch(None)
            wait(condition,label)
            return
        except (WebSocketException,OSError,IndexError) as exc:
            print('WebView reconnect',attempt,str(exc),flush=True)
            if attempt==3:
                raise
            time.sleep(5)

verify_after_restart("document.body.innerText.includes('Fixture Merchant') && document.body.innerText.includes('123.45')",'reboot persistence')
stop()
assert 'Success' in adb('shell','pm','clear',package)
adb('shell','run-as',package,'mkdir','-p','files')
subprocess.run(['adb','-e','shell','-T','run-as',package,'sh','-c',"'cat > "+snapshot+"'"],input=backup,check=True)
assert subprocess.check_output(['adb','-e','exec-out','run-as',package,'cat',snapshot])==backup
verify_after_restart("document.body.innerText.includes('Choose your sources')",'restored ledger requires fresh consent')
click('Continue without capture')
wait("document.body.innerText.includes('Fixture Merchant') && document.body.innerText.includes('123.45')",'restored expense')
stop()
print('Emulator reboot and clean app-data recovery passed')

# Upgrade the same synthetic ledger in place, without granting new sources.
ws=launch(sys.argv[4])
wait("document.body.innerText.includes('Fixture Merchant')",'RC6 preserved ledger')
click('Open menu')
click('Connected apps')
wait("['Netflix','JioHotstar','Prime Video','Amazon Prime','Amazon','Amazon Pay','Flipkart','Blinkit','FlickReels','DramaBox','BHIM'].every(n=>[...document.querySelectorAll('[role=switch]')].some(b=>b.getAttribute('aria-label')===n&&b.getAttribute('aria-checked')==='false'&&b.disabled))",'new sources require opt-in')
wait("!document.body.innerText.includes('Disconnect and delete pending alerts') && document.documentElement.scrollWidth<=innerWidth",'compact list without exposed destructive controls')
wait("""(()=>{const target=[...document.querySelectorAll('button[aria-expanded]')].find(b=>b.querySelector('b')?.textContent==='Amazon Pay');if(!target)return false;target.click();return true})()""",'tap Amazon Pay details separately from its switch')
wait("document.body.innerText.includes('Disconnect and delete pending alerts')",'source details')
wait("""(()=>{const target=[...document.querySelectorAll('button[aria-expanded]')].find(b=>b.querySelector('b')?.textContent==='Amazon Pay');if(!target)return false;target.click();return true})()""",'tap Amazon Pay details separately from its switch')
wait("!document.body.innerText.includes('Disconnect and delete pending alerts')",'collapse source details')
stop()
ws=launch(None)
for action in ('Open menu','Settings','App updates'):
    click(action)
wait("document.body.innerText.includes('Web 1.22.0') && document.body.innerText.includes('2.0.0-rc6')",'RC6 embedded version')
stop()
print('RC6 ledger, restart and opt-in sources passed')


# Only synthetic SMS on this isolated offline emulator.
def sync_source(label):
    wait("""(()=>{const d=document.querySelector('.activity-scroll .payment-sync');if(!d)return false;if(!d.open)d.querySelector('summary').click();return d.open})()""",'open unified sync')
    click(label)

def check_sms(amount,ref):
    global ws
    adb('shell','pm','grant',package,'android.permission.READ_SMS')
    if amount=='321.45':
        adb('emu','sms','send','5551234','Rs.1234567890123456 debited from A/c XX1234 towards TEST')
        time.sleep(2)
    adb('emu','sms','send','5551234','Rs.'+amount+' debited from A/c XX1234 via UPI to SHOP Ref '+ref)
    time.sleep(3)
    ws=launch(None)
    wait("document.body.innerText.includes('Fixture Merchant')",'fixture before SMS')
    click('Activity')
    sync_source('Sync SMS')
    for attempt in range(20):
        time.sleep(1)
        ws.send(json.dumps(dict(id=7,method='Runtime.evaluate',params=dict(expression='document.body.innerText',returnByValue=True))))
        while True:
            reply=json.loads(ws.recv())
            if reply.get('id')==7:break
        visible=reply['result']['result']['value']
        if attempt in (0,3,19):print('Synthetic Activity',visible[:800],flush=True)
        if amount in visible and 'SMS checked' in visible:break
    assert amount in visible and 'SMS checked' in visible,visible[:800]
    assert '1 failed during saving' in visible and '1 added' in visible,visible[:800]
    sync_source('Sync SMS')
    wait("document.body.innerText.includes('0 added')",'rescan does not duplicate SMS')
    stop()
check_sms('321.45','512345678901')

assert 'Success' in adb('install','-r','android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk')
restart=adb('shell','am','instrument','-w','-e','fixture','restart.bt','-e','class',package+'.AirRestartTest',
            package+'.test/androidx.test.runner.AndroidJUnitRunner')
assert 'OK (1 test)' in restart,restart
ws=launch(None)
wait("document.body.innerText.includes('Fixture Merchant') && document.body.innerText.includes('123.45')",'restart preserved existing expense')
for action in ('Open menu','Settings','App updates'):
    click(action)
wait("document.body.innerText.includes('Web 1.22.2')",'restarted into verified candidate')
stop()
print('Guarded restart, web boot confirmation and ledger continuity passed')

check_sms('456.78','512345678902')

# Recover a payment held by the previous review preference on the activated Air bundle.
ws=launch(None)
wait("document.body.innerText.includes('456.78')",'posted SMS survives restart')
wait("(()=>{let b=document.querySelector('.review-link');if(!b)return false;b.click();return true})()",'open review inbox')
def review_mode(enabled):
    checkbox="""[...document.querySelectorAll('label')].find(l=>l.innerText.includes('Review future SMS'))?.querySelector('input')"""
    wait("(()=>{let b="+checkbox+";if(!b||b.matches(':disabled'))return false;if(b.checked!=="+json.dumps(enabled)+")b.click();return true})()",'update review preference')
    time.sleep(1)
    wait("("+checkbox+")?.checked==="+json.dumps(enabled),'review preference saved')
review_mode(True)
stop()
adb('emu','sms','send','5551234','Rs.789.25 debited from A/c XX1234 via UPI to MARKET UPI Txn ID T261223ABC12345 UPI Ref No 512345678903')
time.sleep(3)
ws=launch(None)
click('Activity')
sync_source('Sync SMS')
click('Open Review inbox →')
review_mode(False)
wait("document.body.innerText.includes('512345678903') && document.body.innerText.includes('T261223ABC12345')",'both payment identifiers')
click('Accept all eligible (1)')
click('Confirm 1 SMS payments')
wait("document.body.innerText.includes('1 posted')",'pending payment posted')
stop()
ws=launch(None)
wait("document.body.innerText.includes('789.25')",'recovered SMS shown in Recent payments')
click('Activity')
sync_source('Sync SMS')
wait("document.body.innerText.includes('0 added') && document.body.innerText.includes('789.25')",'recovered payment survives rescan')
stop()

ws=launch(None)
click('Activity')
sync_source('Sync UPI')
wait("document.body.innerText.includes('Allow notification access first.') || document.body.innerText.includes('Enable your payment apps')",'UPI sync respects denied notification access')
wait("!document.body.innerText.includes('SMS checked')",'UPI check never starts inbox scan')
stop()
