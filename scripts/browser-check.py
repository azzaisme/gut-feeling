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
 def emulate_pad():
  p.evaluate('''() => {
   const buttons=Array.from({length:17},()=>({pressed:false}))
   navigator.getGamepads=()=>[{mapping:'standard',axes:[0,0,0,0],buttons}]
   window.tapPad=i=>new Promise(resolve=>{
    buttons[i].pressed=true
    requestAnimationFrame(()=>requestAnimationFrame(()=>{buttons[i].pressed=false;requestAnimationFrame(resolve)}))
   })
  }''')
 press=p.keyboard.press
 try:
  if '--front' in sys.argv:
   p.add_init_script("""window.progress=[]
   document.addEventListener('readystatechange',()=>{
    const bar=document.querySelector('#growth')
    if(!bar||window.observed)return
    window.observed=true
    new MutationObserver(()=>progress.push(parseInt(bar.style.width))).observe(bar,{attributes:true})
   })""")
   p.goto(url+'?compat')
   p.wait_for_selector('#play:visible')
   progress=p.evaluate('progress')
   assert progress and progress[-1]==100 and progress==sorted(progress),progress
   click('#start [data-act=settings]')
   p.wait_for_selector('#panel:visible')
   assert p.evaluate("""async()=>{
    const el=document.querySelector('#panel .close'),r=el.getBoundingClientRect()
    for(let i=0;i<12;i++){
     await new Promise(requestAnimationFrame)
     const next=el.getBoundingClientRect()
     if(next.x!==r.x||next.y!==r.y)return false
    }
    return true
   }""")
   for name in ['fps','fov','music','mix']:
    p.locator('[data-cmd="'+name+'"]').focus()
    press('Enter')
    assert p.evaluate("document.activeElement.dataset.cmd")==name,name
   p.reload()
   p.wait_for_selector('#play:visible')
   click('#start [data-act=settings]')
   for name,value in [('fps','On'),('fov','80°'),('music','off'),('mix','off')]:
    assert value in p.inner_text('[data-cmd="'+name+'"]'),name
   assert not p.is_visible('#fps')
   cmd('close')
   boot()
   p.wait_for_selector('#landing:visible')
   click('#landing')
   p.wait_for_selector('#skipShift:visible')
   p.wait_for_selector('#fps:visible')
   press('p')
   p.wait_for_selector('#fps',state='hidden')
   assert not errors,errors
   print('Loading progress, stable controls, focus, reload, intro and FPS visibility passed')
   sys.exit()
  if '--objects' in sys.argv:
   p.emulate_media(reduced_motion='reduce')
   p.goto(url+'?compat')
   boot()
   press('l');p.wait_for_function("!document.pointerLockElement")
   click('#skipShift')
   press('q')
   p.wait_for_selector('#bed .you',state='attached')
   icon=p.locator('#bed .you svg').bounding_box()
   assert icon and min(icon['width'],icon['height'])>=12,icon
   press('Escape')
   p.wait_for_selector('#bed',state='hidden')
   press('c')
   click('[data-cmd=track][data-id="1"]')
   p.wait_for_selector('.marker:visible:has-text("Salt spring")')
   p.keyboard.down('w')
   try:p.wait_for_selector('.marker:visible:has-text("Sample")',timeout=4500)
   finally:p.keyboard.up('w')
   p.wait_for_timeout(350)
   assert p.evaluate("document.elementFromPoint(640,401).id==='view'")
   p.mouse.click(640,401)
   p.wait_for_selector('dialog[open]')
   assert 1 in saved()['book']['eco']['found']
   assert not errors,errors
   print('Microscope player icon visible and direct helix click collected Salt spring')
   sys.exit()
  if '--shift-input' in sys.argv:
   p.emulate_media(reduced_motion='reduce')
   p.goto(url+'?compat')
   boot()
   p.wait_for_selector('#skipShift:visible')
   press('l')
   p.wait_for_function("!document.pointerLockElement")
   p.evaluate("""()=>{
    window.writes=0
    new MutationObserver(l=>writes+=l.length).observe(document.querySelector('#shiftMeter'),{attributes:true})
   }""")
   p.wait_for_timeout(750)
   assert p.evaluate('writes')==0
   press('e');press('f')
   click('.marker:visible:has-text("Collector")')
   click('.marker:visible:has-text("Digester")')
   p.wait_for_function("document.querySelector('#shiftMeter').value===3")
   def xpos():
    press('p');cmd('files')
    x=saved()['player']['x']
    cmd('close')
    return x
   start=xpos()
   for i in range(12):
    press('a' if i%2 else 'd')
    p.wait_for_timeout(350)
    end=xpos()
    assert (end-start)*(-1 if i%2 else 1)>0,(i,start,end)
    start=end
   print('Idle meter, quick link and 12 immediate post-dialog taps passed')
   p.close()
   p=b.new_page(viewport={'width':320,'height':568},is_mobile=True,has_touch=True)
   p.on('pageerror',lambda e:errors.append(str(e)))
   p.emulate_media(reduced_motion='reduce')
   p.goto(url+'?compat')
   boot()
   p.tap('.marker:visible:has-text("Tap bud")')
   p.wait_for_function("document.querySelector('#shiftMeter').value===2")
   for w,h in [(320,568),(375,667),(390,844),(844,390)]:
    p.set_viewport_size(dict(width=w,height=h))
    p.wait_for_timeout(350)
    assert p.evaluate("""()=>{
     const guide=document.querySelector('#guide')
     const buttons=[document.querySelector('#next'),document.querySelector('#skipShift')]
     const markers=[...document.querySelectorAll('.marker:not([hidden])')]
     return guide.scrollHeight<=guide.clientHeight+1&&markers.length>0&&buttons.concat(markers).every(el=>{
      const r=el.getBoundingClientRect()
      return r.height>=44&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
     })
    }"""),(w,h)
   p.tap('#next')
   p.wait_for_selector('.shiftTarget')
   assert not errors,errors
   p.set_viewport_size(dict(width=320,height=568))
   p.tap('.shiftTarget')
   p.wait_for_selector('#announce:visible')
   p.wait_for_selector('#caption:visible')
   assert p.evaluate('''()=>{
    const a=document.querySelector('#announce').getBoundingClientRect()
    const c=document.querySelector('#caption').getBoundingClientRect()
    return a.bottom<=c.top&&a.left>=0&&a.right<=innerWidth
   }''')
   assert p.locator('.marker:visible:has-text("North")').count()==0
   print('Touch targets and link list passed at four sizes, captions clear of feedback')
   p.close()
   p=b.new_page(viewport={'width':1280,'height':720})
   p.on('pageerror',lambda e:errors.append(str(e)))
   p.emulate_media(reduced_motion='reduce')
   p.goto(url+'?compat')
   p.wait_for_selector('#play')
   emulate_pad()
   p.evaluate('tapPad(0)')
   p.wait_for_selector('#skipShift:visible')
   assert 'Press A' in p.inner_text('#intro')
   p.evaluate('tapPad(0)')
   p.wait_for_function("document.querySelector('#shiftMeter').value===2")
   assert 'X for Link' in p.inner_text('#intro')
   p.evaluate('tapPad(2)')
   assert p.inner_text('.slot.selected span')=='X'
   p.keyboard.press('f')
   p.wait_for_function("document.querySelector('[data-slot=link] span').textContent==='F'")
   assert not errors,errors
   print('Controller hints and return to keyboard passed')
   sys.exit()
  if '--shift' in sys.argv or '--forest' in sys.argv:
    p.set_default_timeout(45000)
    p.emulate_media(reduced_motion='reduce')
    def step(n):
     p.wait_for_function('n=>document.querySelector("#shiftMeter").value===n&&!document.querySelector("#shiftMeter").hidden',arg=n,timeout=15000)
     print(n,p.inner_text('#speaker'),p.inner_text('#intro'))
    def wire():
     click('#next');click('.shiftTarget')
    p.goto(url+'?compat')
    boot()
    step(1)
    press('l')
    p.wait_for_function("!document.pointerLockElement")
    press('e')
    step(2)
    press('f')
    click('.marker:visible:has-text("Collector")')
    click('.marker:visible:has-text("Digester")')
    step(3)
    p.keyboard.down('d');step(4);p.keyboard.up('d')
    p.keyboard.down('ArrowRight');p.wait_for_timeout(300);p.keyboard.up('ArrowRight')
    step(4)
    click('#locate');step(5)
    press('Tab')
    p.wait_for_selector('.mapnode.lessonPoint')
    if '--forest' in sys.argv:
     p.set_viewport_size(dict(width=320,height=568))
     p.wait_for_timeout(300)
     assert p.locator('.mapnode.lessonPoint').evaluate('''e=>{
      const label=getComputedStyle(e,'::after')
      return parseFloat(label.width)>45&&label.whiteSpace==='nowrap'
     }''')
    click('.mapnode.lessonPoint')
    if '--forest' in sys.argv:p.set_viewport_size(dict(width=1280,height=720))
    click('[data-cmd=diagnose][data-id="0"]')
    assert 'goes to' in p.inner_text('#shiftTip')
    click('[data-cmd=diagnose][data-id="1"]')
    step(6)
    press('p');cmd('files');cmd('close')
    p.reload();boot();step(6);press('l')
    p.wait_for_function("!document.pointerLockElement")
    wire()
    step(7)
    click('#next');click('.shiftTarget')
    p.mouse.click(625,540)
    step(8)
    wire()
    step(9)
    wire()
    step(10)
    wire()
    step(11)
    press('Tab');click('.shiftTarget');click('.shiftNote button')
    p.wait_for_selector('#skipShift',state='hidden')
    if '--forest' in sys.argv:
     press('t');press('t')
     p.wait_for_selector('#speaker:has-text("Visit Villus Forest")')
     click('#next');click('[data-cmd=visit][data-id="1"]')
     p.wait_for_selector('#next:has-text("Forest plan")')
     assert not saved()['book']['seen'].get('forest')
     click('#next')
     assert 'water line' in p.inner_text('dialog[open]')
     cmd('growplan')
     p.wait_for_selector('#speaker:has-text("Finish the water line")')
     wire()
     p.wait_for_selector('#next:has-text("Check guilds")')
     click('#next')
     assert 'Population' in p.inner_text('dialog[open]')
     assert not errors,errors
     print('First shift to Forest plan, final water line and guild diagnostics passed')
     sys.exit()
    press('p')
    baseline=saved()['book']
    cmd('practice')
    step(1)
    press('e');step(2)
    p.wait_for_timeout(2600)
    assert saved()['book']==baseline
    press('p');cmd('leaveShift')
    p.wait_for_selector('#skipShift',state='hidden')
    press('p');cmd('files')
    assert len(saved()['book']['zones'][0]['links'])==11
    assert 'shift' not in saved()['book']
    # Check an explicit skip on a second slot without replacing slot one.
    click('[data-cmd=newfile][data-id="2"]')
    step(1)
    press('p');cmd('leaveShift')
    assert saved(2)['book']['dismissedShift']
    p.reload();boot()
    p.wait_for_selector('#speaker:visible')
    assert p.locator('#skipShift').is_hidden()
    assert len(saved()['book']['zones'][0]['links'])==11
    assert not errors,errors
    print('First shift, mid-lesson reload, diagnosis, building and isolated replay passed')
    sys.exit()
  if '--profiles' in sys.argv:
   import statistics
   p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
   p.on('pageerror',lambda e:errors.append(str(e)))
   p.emulate_media(reduced_motion='reduce')
   p.goto(url+'?compat')
   boot()
   p.wait_for_selector('#landing',state='hidden')
   p.keyboard.press('n')
   p.wait_for_selector('.jobs')
   for w,h in [(320,568),(390,844),(844,390),(1024,768)]:
    p.set_viewport_size(dict(width=w,height=h))
    p.wait_for_timeout(350)
    assert p.evaluate("""[...document.querySelectorAll('#panel,.job,.job button')].every(e=>e.scrollWidth<=e.clientWidth+2)"""),w
   cmd('close')
   print('Request cards fit four touch viewports')
   p.set_viewport_size(dict(width=844,height=390))
   session=p.context.new_cdp_session(p)
   pad=p.locator('#stick').bounding_box()
   assert pad
   def touch(points):
    session.send('Input.dispatchTouchEvent',dict(type='touchStart' if points else 'touchCancel',touchPoints=points))
   first=dict(x=pad['x']+15,y=pad['y']+40,id=1)
   touch([first])
   def position():return p.locator('#stick i').evaluate('e=>e.style.transform')
   original=position()
   touch([first,dict(x=pad['x']+70,y=pad['y']+35,id=2)])
   assert original and original==position()
   touch([])
   assert not position()
   print('Joystick ownership and cancellation passed')
   for rate in (1,2,4):
    session.send('Emulation.setCPUThrottlingRate',{'rate':rate})
    p.wait_for_timeout(750)
    frames=p.evaluate("""new Promise(resolve=>{
     let start,last,ms=[]
     function tick(t){
      if(last)ms.push(t-last)
      start??=t;last=t
      if(t-start>=5000)resolve(ms)
      else requestAnimationFrame(tick)
     }
     requestAnimationFrame(tick)
    })""")
    print(f'Canvas 844x390, CPU slowdown {rate}x, {1000/statistics.mean(frames):.1f} fps, median {statistics.median(frames):.1f} ms, p95 {sorted(frames)[int(len(frames)*.95)]:.1f} ms')
   assert not errors,errors
   sys.exit()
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
   # Count draws separately from any frame timing. Input polling must stay live.
   p.evaluate('''()=>{
    const ctx=document.getElementById('atmosphere').getContext('2d')
    const clear=ctx.clearRect.bind(ctx)
    window.draws=0
    ctx.clearRect=(...args)=>{window.draws++;clear(...args)}
   }''')
   p.wait_for_timeout(350)
   idle=p.evaluate('draws')
   p.wait_for_timeout(350)
   assert p.evaluate('draws')==idle
   p.set_viewport_size(dict(width=1000,height=600))
   p.wait_for_function('draws>'+str(idle))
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
   activate('[data-cmd=bindings]')
   p.locator('[data-cmd=bind]').filter(has_text='Build · KeyB').press('Enter')
   press('f')
   assert 'Link · KeyB' in p.inner_text('#panel')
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
   assert p.inner_text('#grow kbd')=='F'
   assert p.inner_text('[data-slot=link] span')=='B'
   press('f')
   p.wait_for_selector('#panel[data-menu=build][open]')
   press('Escape')
   press('b')
   p.wait_for_selector('[data-slot=link].selected')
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
  p.wait_for_function("document.querySelector('#speaker').textContent==='Walk a metre'")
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
  emulate_pad()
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
