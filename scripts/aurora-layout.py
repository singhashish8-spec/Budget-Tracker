"""Capture public-facing web views in an isolated mobile profile with a synthetic ledger."""
import http.server
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

os.chdir(Path(__file__).resolve().parents[1] / 'dist')

class Silent(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

with http.server.ThreadingHTTPServer(('127.0.0.1',0),Silent) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_BIN'])
    page=browser.new_page(viewport={'width':384,'height':810},reduced_motion='reduce')
    page.set_default_timeout(5000)
    errors=[]
    page.on('pageerror',lambda error:errors.append(error))
    def button(name):
        return page.get_by_role('button',name=name,exact=True)
    def shot(name):
        page.wait_for_timeout(400)
        for width in (320,384,430):
            page.set_viewport_size({'width':width,'height':810})
            clipped=page.evaluate("""()=>[...document.querySelectorAll('.screen-enter button')].filter(el=>{
                if(el.closest(".bt-hscroll"))return false; const r=el.getBoundingClientRect()
                return r.width>0 && (r.right>innerWidth+2 || r.x < -2 || el.scrollWidth>el.clientWidth+3)
            }).map(el=>el.innerText.slice(0,40))""")
            if clipped:
                errors.append(('Clipped controls',name,width,clipped))
            if width==384:
                page.screenshot(path='aurora-view-'+name+'.png')
        page.set_viewport_size({'width':384,'height':810})
    page.goto(f'http://127.0.0.1:{server.server_port}')
    button('Get started').wait_for()
    shot('Welcome')
    for label in ('Get started','Continue','Start tracking','Add a transaction'):
        button(label).click()
    page.get_by_text('Add manually',exact=True).click()
    page.get_by_placeholder('0',exact=True).fill('480')
    page.get_by_placeholder('What was it for? (optional)').fill('Zepto')
    page.get_by_text('Groceries',exact=True).last.click()
    shot('Add')
    button('Add spend').click()
    button('Open history for Zepto').wait_for()
    shot('Home')
    button('Open history for Zepto').click()
    shot('Merchant')
    page.reload()
    button('Category breakdown for Groceries').click()
    page.get_by_text('See full breakdown',exact=False).first.click()
    shot('Detail')
    for name in ('Activity','Insights'):
        page.reload()
        button(name).click()
        shot(name)
        if name=='Activity':
            assert page.locator('.bt-collapse[inert] button').count()>0
            page.locator('.txn-title').first.click()
            page.get_by_role('region',name='Payment details').wait_for()
            shot('Expanded-payment')
    page.reload()
    button('Explore').click()
    button('Settings').click()
    shot('Settings')
    page.get_by_text('Money',exact=True).click()
    button('On').first.click()
    page.get_by_text('Envelopes is in your menu',exact=False).wait_for()
    page.wait_for_timeout(400)
    page.reload()
    button('Explore').click()
    items=page.locator('.tool-entry').all_inner_texts()
    assert len(items)==18,items
    for name in items:
        page.locator('.tool-entry').get_by_text(name,exact=True).click()
        shot(name.replace(' ','-'))
        page.reload()
        button('Explore').click()
    assert not errors,errors
    browser.close()
    server.shutdown()
