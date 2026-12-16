import {canopy,fillLight} from './light'
import {behind,viewport} from './mucus'
import {T} from './art'
export const cradleLight={value:0},cradleGrowthLight={value:1}
// Only production objects render into the film. Excluding terrain prevents feedback.
export const film={value:null},filmSize={value:new T.Vector2()}
export function reflectFactory(root){
 root.traverse(o=>{if(o.isMesh&&o.material.isShaderMaterial)o.layers.enable(1)})
 return root
}
export function mirrorPose(cam,mirror){
 mirror.position.copy(cam.position);mirror.position.y*=-1
 mirror.rotation.set(-cam.rotation.x,cam.rotation.y,-cam.rotation.z,'YXZ')
 mirror.projectionMatrix.copy(cam.projectionMatrix)
 mirror.projectionMatrixInverse.copy(cam.projectionMatrixInverse)
 mirror.layers.set(1)
 mirror.updateMatrixWorld()
}
// Downsample light and estimate local cavity shadow from paired depth samples.
// All custom materials output display-referred colours.
export function optics(renderer){
 const mirror=new T.PerspectiveCamera(),reflections=new T.WebGLRenderTarget(1,1)
 film.value=reflections.texture
 const base=new T.WebGLRenderTarget(2,2,{depthTexture:new T.DepthTexture(2,2,T.UnsignedIntType)})
 const haze=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
 const stage=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const clip=new T.Vector2(),stepSize=new T.Vector2(),uniforms={titleLight:{value:0},canopy,fillLight,nursery:cradleLight,growth:cradleGrowthLight,aperture:{value:new T.Vector3()},clipRange:{value:clip},baseMap:{value:base.texture},zMap:{value:base.depthTexture},halo:{value:haze.texture},delta:{value:stepSize}}
 const pass=(body)=>new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
  vertexShader:'varying vec2 coord; void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:'varying vec2 coord; uniform sampler2D baseMap,halo; uniform highp sampler2D zMap; uniform float nursery,titleLight,growth; uniform vec3 aperture,canopy,fillLight; uniform vec2 delta,clipRange;\n'+body})
 const light=pass(`
 void main(){
 vec3 sum=vec3(0.);
 for(int i=0;i<9;i++){
 vec2 p=vec2(float(i%3)-1.,float(i/3)-1.)*delta*1.7;
 vec3 a=texture2D(baseMap,coord+p).rgb;
 // Isolate the wet highlights from the midtone pink membrane.
 sum+=a*smoothstep(.78,.98,dot(a,vec3(.36,.47,.17)));
 }
 // Accumulate light visibility in the low-resolution bloom alpha channel.
 float shafts=0.;
 if(aperture.z>0.){
  for(int i=0;i<16;i++){
   vec2 uv=mix(coord,aperture.xy,float(i)/20.);
   float depth=clipRange.x/(1.-texture2D(zMap,uv).x*clipRange.y);
   shafts+=smoothstep(8.,19.,depth)*smoothstep(.53,.97,texture2D(baseMap,uv).r);
  }
 }
 gl_FragColor=vec4(sum/9.,aperture.z*shafts/16.);
 }`)
 const composite=pass(`
 float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
 // Directional edge AA before grading, leaving low-contrast membrane detail alone.
 vec3 resolve(vec2 uv){
  vec3 raw=texture2D(baseMap,uv).rgb;
  vec2 d=delta*.72;
  float a=luma(texture2D(baseMap,uv-d).rgb);
  float b=luma(texture2D(baseMap,uv+vec2(d.x,-d.y)).rgb);
  float c=luma(texture2D(baseMap,uv+vec2(-d.x,d.y)).rgb);
  float e=luma(texture2D(baseMap,uv+d).rgb);
  float lo=min(min(a,b),min(c,e)),hi=max(max(a,b),max(c,e));
  if(hi-lo<max(.055,hi*.145))return raw;
  vec2 axis=vec2(c+e-a-b,a+c-b-e);
  axis=clamp(axis/(min(abs(axis.x),abs(axis.y))+.06),-6.,6.)*delta;
  vec3 inner=.5*(texture2D(baseMap,uv-axis/6.).rgb+texture2D(baseMap,uv+axis/6.).rgb);
  vec3 edge=.5*inner+.25*(texture2D(baseMap,uv-.5*axis).rgb+texture2D(baseMap,uv+.5*axis).rgb);
  return mix(raw,luma(edge)<lo||luma(edge)>hi?inner:edge,.77);
 }
 float z(vec2 p){return clipRange.x/(1.-texture2D(zMap,p).x*clipRange.y);}
 float nearWeight(float diff){return smoothstep(.014,.16,diff)*(1.-smoothstep(.22,.82,diff));}
 void main(){
 vec3 a=resolve(coord);
 vec3 scatter=vec3(0.);float weight=0.;
 float dist=z(coord);
 float ao=0.;
 vec3 bloom=texture2D(halo,coord).rgb*2.;
 vec2 p=vec2(1.,0.);
 // Each axis samples both signs. The next three axes would revisit the
 // same six neighbours, so reuse the occlusion and scatter calculation.
 float scale=1./(delta.y*max(dist,1.));
 for(int i=0;i<3;i++){
 vec2 off=p*delta*clamp(.041*scale,2.,22.);
 float l=z(coord-off)-dist,r=z(coord+off)-dist;
 ao+=2.*max(nearWeight(-l),nearWeight(-r))*(1.-smoothstep(-.12,-.003,l+r));
 // Gather light from nearby tissue, rejecting neighbours across open space.
 vec2 ray=p*delta*clamp(.019*scale,1.1,8.);
 float wl=1.-smoothstep(.021,.15,abs(z(coord-ray)-dist));
 float wr=1.-smoothstep(.021,.15,abs(z(coord+ray)-dist));
 scatter+=texture2D(baseMap,coord-ray).rgb*wl+texture2D(baseMap,coord+ray).rgb*wr;
 weight+=wl+wr;
 vec2 spread=p*delta*(.008+.002*float(i))/delta.y;
 bloom+=texture2D(halo,coord+spread).rgb+texture2D(halo,coord-spread).rgb;
 // The two bloom rings use different radii even on opposite axes.
 spread+=p*delta*.006/delta.y;
 bloom+=texture2D(halo,coord+spread).rgb+texture2D(halo,coord-spread).rgb;
 p=mat2(.5,.8660254,-.8660254,.5)*p;
 }
 float tissue=smoothstep(.04,.32,a.r-a.g)*smoothstep(.22,.55,a.r)*(1.-smoothstep(12.,21.,dist));
 vec3 bleed=scatter/max(weight,.5);
 a+=max(bleed-a,vec3(0.))*vec3(.30,.085,.047)*tissue;
 a*=1.-ao*vec3(.055,.075,.06);
 // Keep dark plum shadows and warm speculars distinct from the cyan streams.
 float lum=luma(a);
 float nearField=1.-smoothstep(6.,21.,dist);
 vec3 grade=mix(vec3(.93,.94,1.04),vec3(1.,.985,.935),smoothstep(.22,.89,lum));
 a=pow(max(a,vec3(0.)),vec3(1.17+.14*nearField))*grade;
 a=mix(vec3(luma(a)),a,.91);
 a+=vec3(.025,.011,.044)*(1.-lum);
 a+=bloom/14.*vec3(.34,.27,.19)*(1.-a);
 float hazeLight=texture2D(halo,coord).a*smoothstep(2.,13.,dist);
 a+=vec3(.17,.11,.059)*hazeLight*(1.-a);
 // The panorama does not write depth. Keep the warm ceiling aperture out
 // of the bank's purple haze while retaining the district colour wash.
 float geometry=1.-smoothstep(45.,90.,dist);
 float farBank=nursery*smoothstep(8.,20.,dist)*geometry;
 float dusk=smoothstep(.3,.88,luma(a));
 vec3 veil=mix(vec3(.09,.11,.22),vec3(.16,.11,.19),dusk)+fillLight*.12;
 a=mix(a,a*vec3(.62,.63,.77)+veil,farBank);
 a=mix(a,a*vec3(.89,.95,1.02),nursery*(1.-dusk)*geometry);
 // Foreground colours stay readable in every district.
 float depthBlend=smoothstep(5.,20.,dist);
 vec3 fogged=a*canopy+fillLight*(1.-.52*dusk);
 a=mix(a,fogged,depthBlend*(.74-.32*dusk));
 // Let the distant walls recede while keeping interactive objects vivid.
 float depleted=nursery*(1.-growth);
 float depthFade=smoothstep(7.,24.,dist);
 vec3 faded=mix(a,vec3(luma(a)) * vec3(.96,.84,1.),.29+.43*depthFade);
 a=mix(a,mix(faded,vec3(.23,.095,.20),.10+.45*depthFade),depleted);
 vec2 v=coord-.5;
 a*=1.-.17*smoothstep(.08,.55,dot(v,v));
 // Grade the title here to avoid compositing a CSS filter over the canvas.
 if(titleLight>0.){
  a=mix(vec3(dot(a,vec3(.213,.715,.072))),a,1.32);
  a=((a-.5)*1.12+.5)*titleLight;
  // Roll the brightest parts of the jelly and lamp into the display range.
  vec3 peak=max(a-.88,vec3(0.));
  a=min(a,vec3(.88))+.12*peak/(.12+peak);
 }
 gl_FragColor=vec4(a,1.);
 }`)
 const plane=new T.Mesh(new T.PlaneGeometry(2,2),light)
 plane.frustumCulled=false;stage.add(plane)
 const dims=new T.Vector2()
 let previousMode
 return (scene,cam,fluid,economy=false,titleLight=0)=>{
  uniforms.titleLight.value=titleLight
  const sun=uniforms.aperture.value.set(3,13,-23)
  cam.updateMatrixWorld()
  sun.project(cam)
  const fade=sun.z>1?0:1-T.MathUtils.smoothstep(Math.max(Math.abs(sun.x),Math.abs(sun.y)),.65,1.)
  sun.set(.5+.5*sun.x,.5+.5*sun.y,economy?0:fade)
  clip.set(cam.near,1-cam.near/cam.far)
  renderer.getDrawingBufferSize(dims)
  if(previousMode!==economy||!behind.value||base.width!==dims.x||base.height!==dims.y){
   behind.value?.dispose()
   behind.value=new T.FramebufferTexture(dims.x,dims.y)
   behind.value.minFilter=behind.value.magFilter=T.LinearFilter
   viewport.value.copy(dims)
   filmSize.value.copy(dims)
   previousMode=economy
   const divisor=economy?4:2
   reflections.setSize(Math.ceil(dims.x/divisor),Math.ceil(dims.y/divisor))
   base.setSize(dims.x,dims.y);haze.setSize(Math.ceil(dims.x/5),Math.ceil(dims.y/5));stepSize.set(1/dims.x,1/dims.y)
  }
  mirrorPose(cam,mirror)
  renderer.setRenderTarget(reflections);renderer.setClearColor(0,0);renderer.clear()
  renderer.render(scene,mirror)
  renderer.setClearColor(0x864152,1)
  renderer.setRenderTarget(base);renderer.clear();renderer.render(scene,cam)
  renderer.copyFramebufferToTexture(behind.value)
  renderer.render(fluid,cam)
  plane.material=light;renderer.setRenderTarget(haze);renderer.render(stage,camera)
  plane.material=composite;renderer.setRenderTarget(null);renderer.render(stage,camera)
 }
}
