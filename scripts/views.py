from playwright.sync_api import sync_playwright
from pathlib import Path
from PIL import Image
import base64,sys,numpy as np
import subprocess,shutil
out=Path(sys.argv[1])
out.mkdir(exist_ok=True,parents=True)
subprocess.run(['node_modules/.bin/esbuild','scripts/views.ts','--bundle','--outfile='+str(out/'views.js')],check=True)
errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
 page=b.new_page()
 page.on('console',lambda m:errors.append(m.text[:600]) if m.type=='error' else None)
 def route(r):
  name=r.request.url.split('/')[-1]
  if not name:r.fulfill(content_type='text/html',body='<html></html>')
  elif name.endswith('.webp'):r.fulfill(path='public/'+name,content_type='image/webp')
  elif name.endswith('.png'):r.fulfill(path='public/'+name,content_type='image/png')
  else:r.abort()
 page.route('**/*',route)
 page.goto('http://localhost/')
 page.add_script_tag(path=out/'views.js')
 if '--reel' in sys.argv:
  for shot in range(5):
   for frame in range(72):
    path=out/('%03d.jpg'%(shot*72+frame))
    data=page.evaluate('(a)=>window.take(...a)',[shot,frame,72])
    assert not errors,errors
    path.write_bytes(base64.b64decode(data.split(',')[1]))
   print('Captured shot',shot,flush=True)
  b.close()
  sys.exit()
 economy='--performance' in sys.argv
 specs=[arg for arg in sys.argv[2:] if arg!='--performance']
 if '--districts' in specs:
  specs=[f'{i}/atlas' for i in range(12)]+[f'{i}/sprite' for i in range(12)]
 for spec in specs or map(str,range(12)):
  district,station,recovery=(spec.split('/')+['',''])[:3]
  i=int(district)
  info,img=page.evaluate('(args)=>window.sample(...args)',[i,economy,station or "start",int(recovery or 35)])
  path=out/(spec.replace('/','-')+('.webp' if station in ('atlas','sprite') else '.png'))
  path.write_bytes(base64.b64decode(img.split(',')[1]))
  rgb=np.asarray(Image.open(path))[:,:,:3]
  if station=='sprite':
   alpha=np.asarray(Image.open(path))[:,:,3]
   assert not errors and alpha.min()==0 and alpha.max()==255,(errors,i)
   print(spec,path.stat().st_size,flush=True)
   continue
  l=rgb@np.array([.299,.587,.114])
  assert not errors and l.std()>18 and (l>246).mean()<.1,(errors,i)
  print(spec,info['calls'],info['triangles'],np.round(np.percentile(l,[1,50,99]),1),round(100*(l>246).mean(),2),round(100*(l<8).mean(),2),flush=True)
 b.close()
