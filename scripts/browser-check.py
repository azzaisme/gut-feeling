"""Run after npm run build. Requires Python Playwright and Chromium."""
import http.server,threading,os,json,shutil
from playwright.sync_api import sync_playwright
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
os.chdir('dist')
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=s.serve_forever,daemon=True).start()
url='http://127.0.0.1:%s/'%s.server_port
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio','--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':1280,'height':720})
 p.set_default_timeout(45000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def click(sel):
  p.locator(sel).first.click()
 def cmd(name):click('[data-cmd="'+name+'"]')
 def boot():
  p.wait_for_selector('#play:visible')
  click('#play')
  p.wait_for_selector('#start',state='hidden')
 def saved(i=1):
  return p.evaluate('k=>JSON.parse(localStorage.getItem(k))','gut-feeling:v7'+('' if i==1 else ':slot-'+str(i)))
 press=p.keyboard.press
 try:
  p.goto(url+'?compat')
  boot()
  p.wait_for_selector('#speaker:text("Gather a green bud")')
  press('e')
  p.wait_for_function("document.querySelector('#bio').textContent==='51'")
  assert saved()['book']['zones'][0]['harvests']==1
  press('l')
  p.wait_for_function("!document.pointerLockElement && !document.body.classList.contains('fps')")
  press('f')
  p.wait_for_function("document.querySelector('#intro').textContent.startsWith('Select the Collector')")
  p.locator('.marker:visible').filter(has_text='Collector').first.click()
  p.wait_for_function("document.querySelector('#intro').textContent.startsWith('Select the Digester')")
  p.locator('.marker:visible').filter(has_text='Digester').first.click()
  p.wait_for_function("document.querySelector('#speaker').textContent==='Route amino'")
  assert saved()['book']['zones'][0]['bio']==49
  print('gathered and linked using tutorial markers')
  press('y');cmd('outpost');cmd('descend')
  p.wait_for_selector('body.inHollow',state='attached')
  p.keyboard.down('w');p.wait_for_timeout(550);p.keyboard.up('w')
  p.reload();boot()
  p.wait_for_selector('body.inHollow',state='attached')
  assert saved()['underground'] and saved()['book']['zones'][4]['voyage']['route']
  press('y');cmd('close');press('p');cmd('files')
  cmd('copyfile')
  assert saved(2)['book']['at']==4
  press('p');cmd('files')
  with p.expect_download() as dl:cmd('exportfile')
  path=dl.value.path()
  with p.expect_file_chooser() as fc:click('[data-cmd="importfile"][data-id="3"]')
  fc.value.set_files(path)
  cmd('confirmimport')
  assert [saved(i)['book']['at'] for i in [1,2,3]]==[4,4,4]
  assert saved(3)['book']['zones'][4]['voyage']['route']
  p.evaluate("localStorage.setItem('gut-feeling:v7:slot-3','changed')")
  press('p');cmd('files')
  with p.expect_download() as dl:cmd('recover')
  assert json.loads(dl.value.path().read_text())['book']['at']==4
  print('stale write prevented and progress exported')
  assert p.evaluate("localStorage.getItem('gut-feeling:v7:slot-3')")== 'changed'
  p.evaluate('localStorage.clear()')
  p.reload()
  p.wait_for_selector('#play')
  p.evaluate('''() => {
   const buttons=Array.from({length:17},()=>({pressed:false}))
   navigator.getGamepads=()=>[{mapping:'standard',axes:[0,0,0,0],buttons}]
   window.tapPad=i=>new Promise(resolve=>{
    buttons[i].pressed=true
    requestAnimationFrame(()=>requestAnimationFrame(()=>{buttons[i].pressed=false;requestAnimationFrame(resolve)}))
   })
  }''')
  p.evaluate('tapPad(0)')
  p.wait_for_selector('#start',state='hidden')
  p.evaluate('tapPad(9)')
  p.wait_for_selector('#panel:visible')
  p.evaluate('tapPad(13)')
  assert p.evaluate('document.activeElement.tagName')=='BUTTON'
  p.evaluate('tapPad(1)')
  p.wait_for_selector('#panel',state='hidden')
  print('emulated controller entered game, paused, navigated and resumed')
  p.route('**/game.js',lambda route:route.abort())
  p.reload()
  p.wait_for_selector('#load button')
  print('bundle failure offers retry')
  p.unroute('**/game.js')
  p.route('**/cavern.webp',lambda route:route.abort())
  p.evaluate('localStorage.clear()')
  with p.expect_response('**/cavern.png') as original:
   p.goto(url)
  assert original.value.ok
  boot()
  print('original panorama loaded on failed WebP')
  p.wait_for_function("document.querySelector('#bio').textContent==='45'")
  p.evaluate("document.querySelector('#view').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()")
  p.wait_for_selector('#load:visible')
  assert 'Progress saved' in p.inner_text('#load')
  assert saved()['book']['at']==0
  p.get_by_text('Use compatibility graphics',exact=True).click()
  boot()
  assert '?compat' in p.url
  assert not errors,errors
  print('WebGL context loss saved progress, compatibility mode resumed')
 except Exception:
  print('Last visible screen',p.inner_text('body')[-1000:],errors)
  raise
 finally:
  b.close()
  s.shutdown()
