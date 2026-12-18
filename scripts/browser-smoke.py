"""Run after npm run build using Playwright and a fresh Chromium profile."""
import http.server
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

os.chdir(Path(__file__).resolve().parents[1] / 'dist')


class Silent(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


with http.server.ThreadingHTTPServer(('127.0.0.1', 0), Silent) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_BIN'))
    page = browser.new_page(viewport={'width': 360, 'height': 800})
    errors = []
    page.on('pageerror', lambda error: errors.append(error))
    page.set_default_timeout(10000)
    page.goto(f'http://127.0.0.1:{server.server_port}')
    for action in ('Get started', 'Continue', 'Start tracking', 'Add a transaction'):
        page.get_by_role('button', name=action, exact=True).click()
    page.get_by_text('Add manually', exact=True).click()
    page.get_by_placeholder('0', exact=True).fill('123.45')
    page.get_by_placeholder('What was it for? (optional)').fill('Sample Store')
    page.get_by_role('button', name='Add spend', exact=True).click()
    for attempt in range(2):
        page.get_by_text('Sample Store', exact=True).first.wait_for()
        page.get_by_text('123.45').first.wait_for()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if not attempt:
            page.reload()
    page.locator('html[data-surface=aurora]').wait_for()
    page.get_by_text('No income recorded for this period',exact=True).wait_for()
    for width, mode in [(320,'light'),(384,'dark'),(430,'light')]:
        page.set_viewport_size({'width':width,'height':810})
        page.emulate_media(color_scheme=mode)
        page.locator('.home-tools').wait_for()
        assert page.evaluate('Array.from(document.querySelectorAll(".home-tools button, .aurora-nav button")).every(b=>b.scrollWidth<=b.clientWidth+1 && b.getBoundingClientRect().right<=innerWidth)')
        if os.getenv('AURORA_PREVIEW'):
            page.screenshot(path=f'aurora-{width}.png')
    page.set_viewport_size({'width':360,'height':800})
    page.get_by_role('button',name='Explore',exact=True).click()
    page.get_by_label('Search tools').fill('zepto')
    page.locator('.tool-entry').get_by_text('Purchases',exact=True).click()
    page.get_by_text('Import a receipt', exact=True).wait_for()
    page.reload()
    page.locator('.home-tools').get_by_text('Subscriptions',exact=True).click()
    page.get_by_text('Next 30 days',exact=False).first.wait_for()
    page.reload()
    def open_tool(name):
        page.get_by_role('button', name='Open menu').click()
        page.get_by_text('Settings', exact=True).first.click()
        page.get_by_text(name, exact=True).first.click()

    open_tool('Until payday')
    from datetime import date, timedelta
    page.locator('input[type=date]').fill((date.today()+timedelta(days=15)).isoformat())
    for label, value in [('Cleared spendable','42000'),('Protected savings','5000'),('Safety buffer','3000'),('Other unpaid','24000'),('Uncertain payments','0')]:
        page.get_by_label(label).fill(value)
    page.get_by_text('I verified',exact=False).click()
    page.get_by_text('Available ₹10,000',exact=False).wait_for()
    page.get_by_label('Uncertain payments').fill('1')
    assert not page.get_by_text('Available ₹10,000').count()
    page.reload()
    open_tool('Shopping review')
    page.get_by_label('Amazon').click()
    page.get_by_label('Order CSV').set_input_files({'name':'test.csv','mimeType':'text/csv','buffer':b'merchant,reference,date,amount,status,refund\nAmazon,A1,2026-12-01,123.45,delivered,0'})
    page.get_by_text('Import new orders only').click()
    page.get_by_label('Review an order').select_option('Amazon/A1')
    page.get_by_label('Recorded payment').select_option(index=1)
    page.get_by_text('Link without posting again').click()
    page.get_by_text('Net ₹123.45',exact=False).wait_for()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.reload()
    open_tool('Review inbox')
    page.get_by_text('No pending items').wait_for()
    page.get_by_label('Review future SMS').click()
    from playwright.sync_api import expect
    expect(page.get_by_label('Review future SMS')).to_be_checked()
    page.reload()
    open_tool('EMI history')
    page.get_by_text('Create a Loan',exact=False).wait_for()
    page.reload()
    page.get_by_role('button', name='Open menu').click()
    page.get_by_text('Bill reminders',exact=True).first.click()
    page.get_by_text('Loan / EMI',exact=True).click()
    page.get_by_placeholder('e.g. Car loan').fill('Sample Loan')
    page.get_by_placeholder('Monthly instalment ₹').fill('6000.50')
    page.locator('input[type=date]').fill(date.today().isoformat())
    page.get_by_text('Add EMI',exact=True).click()
    page.get_by_text('Sample Loan',exact=True).first.wait_for()
    page.reload()
    open_tool('EMI history')
    page.get_by_label('Payment amount').fill('3000.25')
    page.get_by_text('Record payment',exact=True).click()
    page.get_by_text('Partial',exact=False).first.wait_for()
    page.reload()
    open_tool('EMI history')
    page.get_by_text('Recorded ₹3,000.25 of ₹6,000.5',exact=False).wait_for()
    page.get_by_text('Remove evidence only').click()
    page.get_by_text('No confirmed payments recorded.').wait_for()
    def open_upi():
        page.reload()
        page.get_by_role('button',name='Open menu').click()
        page.get_by_text('UPI activity',exact=True).first.click()
    open_upi()
    page.get_by_text('Import UPI history',exact=True).click()
    page.get_by_label('UPI statement').set_input_files({'name':'upi.csv','mimeType':'text/csv','buffer':b'Date,Merchant,Amount,App,Bank,Reference\n2026-12-01,Market,-450.25,PhonePe,HDFC Bank,123456789012\n2026-12-01,Market,-450.25,PhonePe,HDFC Bank,123456789012'})
    page.get_by_text('Confirm payment',exact=True).click()
    page.get_by_text('Reference already recorded',exact=True).wait_for()
    page.get_by_text('Link without adding',exact=False).click()
    page.get_by_text('PhonePe · HDFC Bank',exact=True).wait_for()
    page.get_by_text('Edit labels', exact=True).first.wait_for()
    open_upi()
    page.get_by_text('1 confirmed · Sent ₹450.25',exact=True).wait_for()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    for name, sample, result in [('Purchases','Zepto order ZX1234\nMilk ₹450.25\nGrand total ₹450.25\nUPI Ref 123456789012','ZX1234'),
                                 ('Subscriptions','DramaBox Weekly subscription ₹199','DramaBox')]:
        page.reload()
        page.get_by_role('button',name='Open menu').click()
        page.locator('.tool-entry').get_by_text(name,exact=True).first.click()
        page.get_by_text('Import a receipt',exact=True).click()
        page.get_by_placeholder('Paste receipt text').fill(sample)
        page.get_by_text('Save receipt details',exact=True).click()
        page.get_by_text('Details saved in',exact=False).wait_for()
        page.reload()
        page.get_by_role('button',name='Open menu').click()
        page.locator('.tool-entry').get_by_text(name,exact=True).first.click()
        page.get_by_text(result,exact=False).filter(visible=True).first.wait_for()
        if name=='Purchases':
            page.get_by_text('Matched by · Same UPI reference').wait_for()
            page.get_by_text('1 receipt line').last.click()
            page.get_by_label('Category for Milk').select_option('Groceries')
            expect(page.get_by_label('Category for Milk')).to_have_value('Groceries')
            page.get_by_text('Unlink receipt',exact=True).click()
            review=page.get_by_text('Review receipt links',exact=False)
            review.wait_for()
            if not review.evaluate('el=>el.parentElement.open'):
                review.click()
            page.get_by_role('button',name='Link Market',exact=False).click()
            page.get_by_text('Matched by · Your selection').wait_for()
            page.get_by_text('Spending by product category').click()
            page.get_by_text('Groceries · ₹450.25',exact=True).wait_for()
            page.get_by_placeholder('Search service, item, order or payment').fill('Bread')
            expect(page.get_by_text('Order ZX1234').last).to_be_hidden()
        else:
            page.get_by_text('Next 30 days',exact=False).wait_for()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    open_upi()
    page.get_by_text('1 confirmed · Sent ₹450.25',exact=True).wait_for()
    print('Zepto and subscription import and restart passed')
    # Use a second recorded credit to exercise actual SQL links and cold restart.
    page.get_by_text('Import UPI history',exact=True).click()
    page.get_by_label('UPI statement').set_input_files({'name':'credit.csv','mimeType':'text/csv','buffer':b'Date,Merchant,Amount,App,Bank,Reference\n2026-12-02,Market refund,150.15,PhonePe,HDFC Bank,123456789013'})
    page.get_by_text('Confirm payment',exact=True).click()
    page.get_by_text('Received ₹150.15',exact=True).wait_for()
    def corrections():
        page.reload()
        page.get_by_role('button',name='Explore',exact=True).click()
        page.locator('.tool-entry').get_by_text('Review inbox',exact=True).click()
        page.get_by_text('Correct posted payments',exact=False).click()
    corrections()
    page.get_by_label('Find original by merchant').fill('123456789012')
    page.get_by_label('Original payment').select_option(index=1)
    page.get_by_label('Recorded credit').select_option(index=1)
    page.get_by_role('button', name='Confirm correction').click()
    page.get_by_text('Undo correction',exact=True).wait_for()
    corrections()
    page.get_by_text('Undo correction',exact=True).click()
    page.get_by_text('Correct posted payments · 0 linked',exact=True).wait_for()
    print('Credit reconciliation, cold restart and undo passed')
    assert not errors, errors
    browser.close()
    server.shutdown()
    print('Mobile entry and reload passed')
