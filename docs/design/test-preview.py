from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=__import__('shutil').which('google-chrome'))
 for w in [320,384,430]:
  p=b.new_page(viewport={'width':w,'height':820})
  p.set_default_timeout(5000)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(Path('docs/design/BudgetTracker-Preview.html').resolve().as_uri())
  def tap(a):
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   p.locator('[data-a="'+a+'"]:visible').last.click()
  if w==384:p.screenshot(path='home56.png')
  tap('review');tap('link')
  assert 'Linked bill' in p.locator('dialog').inner_text()
  tap('close')
  assert p.locator('.money').first.inner_text()=='₹20,000'
  tap('Subscriptions')
  assert '₹1,445' in p.locator('dialog').inner_text()
  tap('close');tap('Add');p.fill('[name=amount]','100');p.fill('[name=merchant]','Cafe');p.locator('form button').click();tap('close')
  assert p.locator('.money').first.inner_text()=='₹19,900'
  tap('Explore');p.fill('input','sms');tap('Apps');tap('close');tap('Activity');p.fill('input','Cafe');tap('tx0');tap('close');tap('Insights');tap('catFood')
  assert not errors,errors
  print(w,'passed')
