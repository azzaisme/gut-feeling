"""Run after npm run build. Requires Python Playwright and Chromium."""
import http.server,threading,os,json,shutil,subprocess,sys
from pathlib import Path
capture=Path(sys.argv[2]).resolve() if sys.argv[1:2]==["--opening"] else None
if capture:capture.mkdir(exist_ok=True,parents=True)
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
  if '--jelly' in sys.argv:
   p.emulate_media(reduced_motion='reduce')
   p.goto(url+'?compat')
   def ready():
    p.wait_for_selector('#play:visible')
    p.evaluate('document.fonts.ready')
   def activate(selector):
    p.locator(selector).first.focus()
    press('Enter')
   ready()
   assert p.inner_text('#play')=='Start game'
   assert p.locator('#start').evaluate('s=>!s.getAnimations({subtree:true}).length')
   activate('#files')
   assert p.locator('a[href="classic.html"]').count()==1
   activate('[data-cmd=newfile][data-id="2"]')
   p.wait_for_selector('#start',state='hidden')
   assert saved(2)
   p.reload()
   ready()
   assert '02 · The Cradle' in p.inner_text('#files')
   original=saved(2)
   activate('#files')
   activate('[data-cmd=replace]')
   assert p.evaluate('document.activeElement.textContent')=='Cancel'
   press('Enter')
   press('Escape')
   assert p.evaluate('document.activeElement.id')=='files'
   activate('[data-act=settings]')
   activate('[data-cmd=controls]')
   activate('[data-cmd=invert]')
   press('Escape')
   activate('[data-act=credits]')
   press('Escape')
   p.eval_on_selector('#slotInfo',"(e)=>e.textContent='02 · The Lantern Choir'")
   for w,h in [(1920,1080),(1366,768),(1280,720),(2560,1440),(3440,1440),(1818,865),(960,540),(375,667),(812,375)]:
    p.set_viewport_size(dict(width=w,height=h))
    assert p.locator('#start').evaluate('''s=>s.scrollHeight<=innerHeight&&
      Array.from(s.querySelectorAll('button')).every(b=>b.offsetHeight>=44&&b.scrollWidth<=b.offsetWidth)'''),(w,h)
   assert saved(2)==original
   p.set_viewport_size(dict(width=1280,height=720))
   p.reload()
   ready()
   activate('#play')
   p.wait_for_selector('#start',state='hidden')
   assert p.evaluate("localStorage.getItem('gut-feeling:v7:last-slot')")=='2'
   p.evaluate("localStorage.setItem('gut-feeling:v7:slot-3','broken')")
   p.reload()
   ready()
   click('#files')
   with p.expect_download() as download:
    click('[data-cmd=exportfile][data-id="3"]')
   assert download.value.path().read_text()=='broken'
   assert not errors,errors
   print('Title sizing, keyboard navigation, slot 2, cancel and recovery passed')
   sys.exit()
  if '--fps' in sys.argv:
   p.context.grant_permissions(['clipboard-read','clipboard-write'],origin=url.rstrip('/'))
   p.set_viewport_size({'width':800,'height':540})
   for mode in ['?compat','']:
    p.goto(url+mode)
    boot()
    p.wait_for_selector('#landing',state='hidden')
    assert p.evaluate("!!document.querySelector('#view').getContext('webgl2')")==bool(not mode)
    p.wait_for_timeout(1000)
    assert p.locator('#fps').is_hidden()
    press('p');cmd('settings')
    assert p.get_by_text('FPS overlay · Off',exact=True).is_visible()
    cmd('fps');cmd('close')
    p.wait_for_selector('#fps:visible')
    assert float(p.inner_text('#fps').split()[0])>0
    print(mode or 'WebGL',p.inner_text('#fps'))
    press('p');cmd('settings');cmd('benchmark')
    report=p.locator('#benchText').input_value()
    assert all(word in report for word in ['GPU','Logical processors','FPS average','P99','Canvas 2D' if mode else 'WebGL 2']),report
    cmd('copyBenchmark')
    p.wait_for_selector('#copyStatus:text("Benchmark copied")')
    assert p.evaluate('navigator.clipboard.readText()')==report
    cmd('startBenchmark')
    p.wait_for_selector('#fps:visible')
    press('h');p.wait_for_selector('#fps',state='hidden')
    press('h');p.wait_for_selector('#fps:visible')
    p.reload();boot()
    p.wait_for_selector('#fps:visible')
    press('p');cmd('settings')
    assert p.locator('#fps').is_hidden()
    assert p.get_by_text('FPS overlay · On',exact=True).is_visible()
    cmd('fps');cmd('close')
    p.wait_for_timeout(1100)
    assert p.locator('#fps').is_hidden()
    assert not errors,errors
   print('FPS settings, visibility and persistence passed')
   sys.exit()
  p.goto(url if capture else url+'?compat')
  if capture:
   p.set_default_timeout(90000)
   p.wait_for_selector('#play:visible')
   p.screenshot(path=capture/'title.png')
  boot()
  p.wait_for_selector('#landing:visible')
  p.wait_for_selector('#assignment:text("Worker 02 selected")')
  assert saved()['book']['clock']==0
  assert p.locator('#caption').is_visible()
  p.wait_for_selector('#caption:text("Gary")')
  p.wait_for_selector('#landing',state='hidden')
  print('Narrated worker selection reached the Cradle')
  p.wait_for_selector('#speaker:text("Gather a green bud")')
  if capture:
   assert p.evaluate("!!document.getElementById('view').getContext('webgl2')")
   p.screenshot(path=capture/'cradle.png')
  p.wait_for_selector('.marker:visible:has-text("Gather · +6 biomass")')
  assert not p.locator('#tip').is_visible()
  if not capture:
   press('j');cmd('watchIntro')
   p.wait_for_selector('#landing:visible')
   press('Space')
   p.wait_for_selector('#landing',state='hidden')
  press('e')
  p.wait_for_function("document.querySelector('#bio').textContent==='51'")
  assert saved()['book']['zones'][0]['harvests']==1
  press('l')
  p.wait_for_function("!document.pointerLockElement && !document.body.classList.contains('fps')")
  press('f')
  p.wait_for_function("document.querySelector('#intro').textContent.startsWith('Select the Collector')")
  if capture:p.screenshot(path=capture/'link.png')
  p.locator('.marker:visible').filter(has_text='Collector').first.click()
  p.wait_for_function("document.querySelector('#intro').textContent.startsWith('Select the Digester')")
  p.locator('.marker:visible').filter(has_text='Digester').first.click()
  p.wait_for_function("document.querySelector('#speaker').textContent==='Route amino'")
  assert saved()['book']['zones'][0]['bio']==49
  print('gathered and linked using tutorial markers')
  if capture:
   p.screenshot(path=capture/'route.png')
   assert not errors,errors
   sys.exit()
  press('m');cmd('vitals')
  assert p.locator('.gutscope meter').count()==5
  cmd('cleaners')
  assert saved()['book']['zones'][0]['cleaners']
  cmd('close')
  print('tissue monitor and saved maintenance setting passed')
  press('y')
  cards=p.locator('.zoneCard').evaluate_all('(cards)=>cards.map(c=>getComputedStyle(c).backgroundImage)')
  assert len(cards)==8 and all(f'districts/{i}-atlas.webp' in card for i,card in enumerate(cards,4))
  assert p.locator('.tideChart').inner_text().find('On arrival')>=0
  cmd('outpost');cmd('close')
  p.wait_for_function("document.querySelector('#weather').textContent.includes('Syrup surge')")
  p.wait_for_function("performance.getEntriesByType('resource').some(e=>e.name.endsWith('/districts/4-sprite.webp')&&e.decodedBodySize>0)")
  press('m');cmd('vitals')
  assert p.get_by_text('Food ×2.2',exact=False).count()>0
  cmd('close')
  print('District cards, compatibility landmark, tide countdown and forecast passed')
  press('y');cmd('descend')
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
  if p.locator('#landing').is_visible():
   p.evaluate('tapPad(0)')
   p.wait_for_selector('#landing',state='hidden')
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
  p.wait_for_selector('#landing',state='hidden')
  p.wait_for_selector('#speaker:text("Gather a green bud")')
  print('WebGL opening reached first objective')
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
  fixture=subprocess.check_output(['node','../scripts/epilogue-fixture.mjs'],text=True)
  for finale in [0,1]:
   p.goto(url+'?compat')
   p.wait_for_selector('#play')
   p.evaluate("value=>{localStorage.clear();localStorage.setItem('gut-feeling:v7',value)}",fixture)
   p.reload();boot()
   press('m');cmd('legacy')
   click('[data-cmd="askFinale"][data-id="%s"]'%finale)
   cmd('finale')
   assert saved()['book']['finale']==finale
   p.reload();boot()
   press('m');cmd('legacy')
   p.wait_for_selector('[data-cmd="replay"]')
   assert p.locator('[data-cmd="askFinale"]').count()==0
   assert saved()['book']['finale']==finale
  assert not errors,errors
  print('both finale choices survived reload in completed-campaign fixtures')
 except Exception:
  print('Last visible screen',p.inner_text('body')[-1000:],errors)
  raise
 finally:
  b.close()
  s.shutdown()
