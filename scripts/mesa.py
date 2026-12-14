"""Rebuild fallback assets from exported Three.js geometry with EGL and OpenGL ES 3."""
from pathlib import Path
import numpy as np,json,sys
from PIL import Image
exec(Path('scripts/shader-check.py').read_text())
src=Path('/tmp/gut-art')
data=json.loads((src/'index.json').read_text())
output=Path('public/art')
def texture(index,w,h,buf):
 gl.glActiveTexture(33984+index)
 tex=I()
 gl.glGenTextures(1,C.byref(tex));gl.glBindTexture(3553,tex)
 gl.glTexImage2D(3553,0,6408,w,h,0,6408,5121,buf)
 gl.glTexParameteri(3553,10241,9729);gl.glTexParameteri(3553,10240,9729)
 gl.glTexParameteri(3553,10242,33071);gl.glTexParameteri(3553,10243,33071)
 return tex
sky=Image.open('public/cavern.png').convert('RGBA').transpose(Image.Transpose.FLIP_TOP_BOTTOM)
texture(0,*sky.size,sky.tobytes())
texture(1,512,512,(src/'noise.bin').read_bytes())
programs=[]
for m in data['programs']:
 prog=compile_pair(m['vert'],m['frag'],False)
 programs.append(prog)
 gl.glUseProgram(prog)
 for k,v in m['uni'].items():
  loc=gl.glGetUniformLocation(prog,k.encode())
  if loc>=0:
   if isinstance(v,list):getattr(gl,'glUniform%df'%len(v))(loc,*map(C.c_float,v))
   else:gl.glUniform1f(loc,C.c_float(v))
 gl.glUniform1i(gl.glGetUniformLocation(prog,b'tex'),1)
gl.glEnable(2884);gl.glEnable(2929);gl.glBlendFuncSeparate(770,771,1,771)
def buffer(target,path):
 buf=I();gl.glGenBuffers(1,C.byref(buf));gl.glBindBuffer(target,buf)
 raw=Path(path).read_bytes()
 gl.glBufferData(target,C.c_ssize_t(len(raw)),raw,35044)
 return (buf,len(raw))
for job in data['results']:
 w,h,name=job['w'],job['h'],job['name']
 if len(sys.argv)>1 and name not in sys.argv[1:] and not (name=='reflection' and 'scene' in sys.argv):continue
 fb=I();gl.glGenFramebuffers(1,C.byref(fb));gl.glBindFramebuffer(36160,fb)
 col=texture(2,w,h,None);gl.glFramebufferTexture2D(36160,36064,3553,col,0)
 depth=texture(3,w,h,None)
 gl.glTexImage2D(3553,0,33190,w,h,0,6402,5125,None)
 gl.glTexParameteri(3553,10241,9728);gl.glTexParameteri(3553,10240,9728)
 gl.glFramebufferTexture2D(36160,36096,3553,depth,0)
 assert gl.glCheckFramebufferStatus(36160)==36053
 gl.glViewport(0,0,w,h);gl.glDepthMask(1);gl.glClear(16640)
 for o in job['items']:
  prog=programs[o['program']];gl.glUseProgram(prog)
  gl.glUniform1i(gl.glGetUniformLocation(prog,b'filmMap'),6)
  gl.glUniform2f(gl.glGetUniformLocation(prog,b'filmSize'),C.c_float(w if name=='scene' else 0),C.c_float(h))
  for k in ['viewMatrix','projectionMatrix','cameraPosition','modelMatrix','modelViewMatrix']:
   loc=gl.glGetUniformLocation(prog,k.encode())
   if loc<0:continue
   val=job.get(k,o.get(k))
   if len(val)==16:gl.glUniformMatrix4fv(loc,1,0,(C.c_float*16)(*val))
   else:gl.glUniform3f(loc,*map(C.c_float,val))
  gl.glCullFace(1028 if o['back'] else 1029)
  (gl.glEnable if o['alpha'] else gl.glDisable)(3042)
  gl.glDepthMask(int(not o['alpha']))
  buffers=[]
  for k,path in o['data'].items():
   loc=gl.glGetAttribLocation(prog,k.encode())
   if loc<0:continue
   buffers.append(buffer(34962,path)[0])
   gl.glEnableVertexAttribArray(loc)
   if k=='tissue':gl.glVertexAttribPointer(loc,4,5121,1,0,None)
   else:gl.glVertexAttribPointer(loc,3,5126,0,0,None)
  indices,n=buffer(34963,o['index']);buffers.append(indices)
  gl.glDrawElements(4,n//4,5125,None)
  assert gl.glGetError()==0,name
  for b in buffers:gl.glDeleteBuffers(1,C.byref(b))
 if name=='scene':
  gl.glDisable(2929);gl.glDisable(3042);gl.glDisable(2884)
  gl.glFramebufferTexture2D(36160,36096,3553,0,0)
  quad_data=np.array([[-1,-1,0,0],[3,-1,2,0],[-1,3,0,2]],dtype='f4')
  quadbuf=I();gl.glGenBuffers(1,C.byref(quadbuf));gl.glBindBuffer(34962,quadbuf)
  gl.glBufferData(34962,quad_data.nbytes,P(quad_data.ctypes.data),35044)
  for index,program in enumerate(post_programs):
   tw,th=(w,h) if index else (w//5,h//5)
   target=texture(4+index,tw,th,None)
   gl.glFramebufferTexture2D(36160,36064,3553,target,0)
   gl.glViewport(0,0,tw,th);gl.glUseProgram(program)
   for k,unit in [(b'baseMap',2),(b'zMap',3),(b'halo',4)]:
    gl.glUniform1i(gl.glGetUniformLocation(program,k),unit)
   gl.glUniform2f(gl.glGetUniformLocation(program,b'delta'),C.c_float(1/w),C.c_float(1/h))
   for attr,offset in [(b'position',0),(b'uv',8)]:
    loc=gl.glGetAttribLocation(program,attr)
    gl.glEnableVertexAttribArray(loc);gl.glVertexAttribPointer(loc,2,5126,0,16,P(offset))
   gl.glDrawArrays(4,0,3)
   assert gl.glGetError()==0,'post'
  gl.glEnable(2929);gl.glEnable(2884)
  gl.glDeleteBuffers(1,C.byref(quadbuf))
 pixels=np.empty((h,w,4),dtype='uint8')
 gl.glReadPixels(0,0,w,h,6408,5121,P(pixels.ctypes.data))
 assert pixels[:,:,3].max()>0,name
 rgba=pixels[::-1].astype('f4')
 rgba[:,:,:3]*=255/np.maximum(rgba[:,:,3:],1)
 image=Image.fromarray(np.minimum(rgba,255).astype('uint8'))
 if name=='reflection':texture(6,w,h,P(pixels.ctypes.data))
 elif name=='scene':image.save(src/'scene.png')
 else:image.save(output/(name+'.webp'),quality=92)
 gl.glDeleteFramebuffers(1,C.byref(fb));gl.glDeleteTextures(1,C.byref(depth));gl.glDeleteTextures(1,C.byref(col))
 print(name,flush=True)
