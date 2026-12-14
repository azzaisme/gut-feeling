"""Optional Linux Mesa smoke check of the terrain, tissue and gel shader pairs."""
import ctypes as C
import os,re
from pathlib import Path
os.environ.setdefault('EGL_PLATFORM','surfaceless')
egl=C.CDLL('libEGL.so.1')
try:
 gl=C.CDLL('libGLESv2.so.2')
except OSError:
 # GLVND also dispatches to the active EGL ES context via libGL.
 gl=C.CDLL('libGL.so.1')
P=C.c_void_p
I=C.c_int
A=lambda *a:(I*len(a))(*a)
egl.eglGetDisplay.restype=P
d=P(egl.eglGetDisplay(None))
assert egl.eglInitialize(d,None,None)
config=P()
count=I()
assert egl.eglChooseConfig(d,A(0x3033,1,0x3040,0x40,0x3038),C.byref(config),1,C.byref(count)) and count.value
egl.eglCreateContext.restype=P
ctx=P(egl.eglCreateContext(d,config,None,A(0x3098,3,0x3038)))
assert ctx and egl.eglMakeCurrent(d,None,None,ctx)
def compile_pair(v,f,inst):
 program=gl.glCreateProgram()
 for src,vertex in [(v,True),(f,False)]:
  common='#version 300 es\nprecision highp float;\n#define texture2D texture\nuniform vec3 cameraPosition;uniform mat4 viewMatrix;\n'
  if vertex:
   common+='#define varying out\n#define attribute in\nuniform mat4 modelMatrix,projectionMatrix;in vec3 position,normal;in vec2 uv;in vec4 color;uniform mat4 modelViewMatrix;uniform mat3 normalMatrix;\n'
   if inst:common+='#define USE_INSTANCING\nin mat4 instanceMatrix;in vec3 instanceColor;\n'
  else:common+='#define varying in\nout vec4 colour;\n#define gl_FragColor colour\n'
  shader=gl.glCreateShader(0x8B31 if vertex else 0x8B30)
  code=C.c_char_p((common+src).encode())
  gl.glShaderSource(shader,1,C.byref(code),None)
  gl.glCompileShader(shader)
  result=I()
  gl.glGetShaderiv(shader,0x8B81,C.byref(result))
  buf=C.create_string_buffer(4096)
  gl.glGetShaderInfoLog(shader,4096,None,buf)
  assert result.value,buf.value
  gl.glAttachShader(program,shader)
 gl.glLinkProgram(program)
 gl.glGetProgramiv(program,0x8B82,C.byref(result))
 gl.glGetProgramInfoLog(program,4096,None,buf)
 assert result.value,buf.value
 return program
for name in ['world','art','mucus']:
 src=Path('src/'+name+'.ts').read_text()
 v,f=re.findall(r'(?:vertexShader|fragmentShader|vs|fs)[:=]`([^`]+)`',src)[:2]
 for inst in ([False,True] if name!='world' else [False]):
  compile_pair(v,f,inst)
  print(name,'instanced' if inst else 'ordinary','compiled and linked')
post=Path('src/optics.ts').read_text()
quad=re.search(r"vertexShader:'([^']+)'",post)[1]
header=re.search(r"fragmentShader:'([^']+)'",post)[1].replace('\\n','\n')
passes=re.findall(r'const (\w+)=pass\(`([^`]+)`\)',post)
assert len(passes)==2
post_programs=[compile_pair(quad,header+body,False) for name,body in passes]
print('optics',*[name for name,body in passes],'compiled and linked')

for source in ['cradle','circulation']:
 src=Path('src/'+source+'.ts').read_text()
 pairs=re.findall(r'vertexShader:`([^`]+)`,\s*fragmentShader:`([^`]+)`',src)
 assert len(pairs)==(3 if source=="cradle" else 2)
 for i,(v,f) in enumerate(pairs):
  compile_pair(v,f,'instanceMatrix' in v)
  print(source,i,'compiled and linked')
