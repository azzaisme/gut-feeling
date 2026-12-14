"""Bake the Three.js meshes to transparent fallback textures under Mesa."""
import numpy as np, moderngl as gl,json,sys,pathlib
from PIL import Image
out=pathlib.Path('public/art')
where=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '/tmp/gut-art')
ctx=gl.create_standalone_context(backend='egl')
scene=json.load(open(where/'index.json'))
sky=Image.open('public/cavern.png').convert('RGB').transpose(Image.Transpose.FLIP_TOP_BOTTOM)
tex=ctx.texture(sky.size,3,sky.tobytes())
noise=ctx.texture((512,512),4,(where/'noise.bin').read_bytes());noise.build_mipmaps()
programs=[]
for m in scene['programs']:
 vertex='#version 330\nin vec3 position,normal;uniform mat4 viewMatrix,projectionMatrix,modelMatrix,modelViewMatrix;\n'+m['vert'].replace('attribute ','in ').replace('varying ','out ')
 frag='#version 330\nuniform vec3 cameraPosition;out vec4 colour;\n'+m['frag'].replace('varying ','in ').replace('gl_FragColor','colour').replace('texture2D','texture')
 p=ctx.program(vertex_shader=vertex,fragment_shader=frag)
 programs.append(p)
 for k,val in m['uni'].items():
  if k in p:p[k].value=val
 if 'sky' in p:p['sky'].value=0
 if 'tex' in p:p['tex'].value=1
ctx.enable(gl.CULL_FACE|gl.DEPTH_TEST)
ctx.blend_func=gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA
for job in scene['results']:
 w,h,name=job['w'],job['h'],job['name']
 fb=ctx.simple_framebuffer((w,h),components=4)
 fb.use();fb.depth_mask=True;fb.clear(0,0,0,0)
 tex.use(0);noise.use(1)
 for o in job['items']:
  p=programs[o['program']]
  for k in ['viewMatrix','projectionMatrix','cameraPosition','modelMatrix','modelViewMatrix']:
   if k in p:p[k].write(np.array(job.get(k,o.get(k)),dtype='f4').tobytes())
  ctx.cull_face='front' if o['back'] else 'back'
  if o['alpha']:ctx.enable(gl.BLEND)
  else:ctx.disable(gl.BLEND)
  fb.depth_mask=not o['alpha']
  buffers=[]
  for k,file in o['data'].items():
   if k in p:buffers.append((ctx.buffer(open(file,'rb').read()),'4f1' if k=='tissue' else '3f',k))
  indices=ctx.buffer(open(o['index'],'rb').read())
  arr=ctx.vertex_array(p,buffers,indices);arr.render()
  arr.release();indices.release()
  for b,*_ in buffers:b.release()
 img=Image.frombytes('RGBA',(w,h),fb.read(components=4),'raw','RGBA',0,-1)
 if name=='scene':img.save(where/'scene.png')
 else:
  if name!='floor':
   alpha=np.asarray(img).astype('f4')
   alpha[:,:,:3]*=255/np.maximum(alpha[:,:,3:],1)
   img=Image.fromarray(np.minimum(alpha,255).astype('uint8'))
   if name.startswith(('friend','field','swimmer')) or name in ('brain','gather','link','bud'):img.thumbnail((320,320),Image.Resampling.LANCZOS)
  img.save(out/(name+'.webp'),quality=92)
 fb.release()
