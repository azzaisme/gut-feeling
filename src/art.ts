import * as T from 'three'
export const perfusion={value:0}
export {T}
export const TAU=Math.PI*2, v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
export const rgb=c=>new T.Color(c).convertLinearToSRGB()
let seed=358349
export const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
export const range=(a,b)=>a+(b-a)*rand(), pick=a=>a[Math.floor(rand()*a.length)]
export const clock={value:0}, heal={value:0}, sky={value:null}, lights={value:new T.Vector3(-2.25,0,.1)}, hint={value:new T.Vector4(0,0,0,0)}
export function group(parent,x=0,y=0,z=0){
 let g=new T.Group();g.position.set(x,y,z);parent?.add(g);return g
}
export function mesh(p,geo,mat,x=0,y=0,z=0){
 let m=new T.Mesh(geo,mat);m.position.set(x,y,z);p.add(m);return m
}
const vertexShader=`
attribute vec4 tissue;
varying vec4 tint;
varying vec3 wp,wn;
void main(){
 tint=tissue;
 mat4 transformMat=modelMatrix;
 #ifdef USE_INSTANCING
 transformMat=modelMatrix*instanceMatrix;
 #endif
 vec4 p=transformMat*vec4(position,1.);
 wp=p.xyz;
 mat3 basis=mat3(transformMat);
 wn=normalize(basis*(normal/max(vec3(.0000001),vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2])))));
 gl_Position=projectionMatrix*viewMatrix*p;
}`
const fragmentShader=`
uniform float pulse;
uniform sampler2D sky;
uniform float time;
uniform vec4 hint;
varying vec4 tint;
varying vec3 wp,wn;
void main(){
 vec3 n=normalize(wn),eye=normalize(cameraPosition-wp);
 vec3 L=normalize(vec3(.55,.78,-.45)),H=normalize(L+eye);
 float rim=1.-abs(dot(n,eye));
 float spec=max(0.,dot(H,n)),sun=dot(L,n);
 vec3 albedo=tint.rgb;
 float glow=clamp(tint.w,0.,1.);
 vec3 bounce=vec3(1.,.42,.26)*(.067*max(-n.y,0.));
 vec3 col=albedo*(vec3(.33,.165,.353)+vec3(.7,.727,.546)*(.5+.5*n.y)+.22*sun)+bounce;
 col+=vec3(.06,.011,.057)*(.5-.5*sun);
 col=mix(col,albedo*1.07,glow*.88);
 vec3 edge=vec3(1.,.82,.54)*max(0.,sun+.46)+vec3(.25,.19,.33);
 col+=edge*(rim*rim*.54+.18*pow(spec,9.))*(1.-.4*glow);
 col+=vec3(.7,.88,1.)*.115*max(dot(n,vec3(-.86,.36,.35)),0.);
 vec3 ref=reflect(-eye,n);
 vec3 reflection=texture2D(sky,vec2(.5+ref.x*.48,clamp(ref.y*.56+.46,.01,.99))).rgb;
 float gloss=tint.w<-.5?.04:1.;
 float glint=pow(max(0.,dot(n,normalize(eye+vec3(-.65,.9,.32)))),74.);
 col+=(vec3(1.,.9,.78)*(1.13*pow(spec,100.)+.27*glint)+.28*pow(max(0.,dot(n,normalize(eye+vec3(.51,1.,1.)))),280.)+reflection*reflection*(.089+.16*rim*rim))*gloss;
 col+=max(0.,glow-.6)*albedo*.22;
 col*=.72+.28*smoothstep(.01,.64,wp.y);
 col+=vec3(.23,.091,.01)*max(0.,1.-distance(wp,vec3(-2.25,1.32,.1))*.51);
 col=mix(col,col*vec3(1.12,1.,1.)+vec3(.095,.05,.0),smoothstep(.3,.92,glow));
 
 col=mix(col,vec3(1.,.59,.61),smoothstep(6.,35.,distance(cameraPosition,wp))*.64);
 vec3 wetRef=reflect(-eye,normalize(n+.017*sin(wp.yzx*37.+sin(wp.zxy*19.+time*.51))));
 float slick=pow(max(0.,dot(wetRef,normalize(vec3(-.56,.81,.19)))),27.);
 float streak=pow(max(0.,1.-abs(wetRef.y-.59)),37.)*smoothstep(.08,.8,wetRef.x);
 vec3 wetEnv=texture2D(sky,vec2(.5+.486*wetRef.x,.5+.48*wetRef.y)).rgb;
 col*=vec3(.925,.865,.9);
 col+=vec3(1.,.94,.84)*(.55*slick+.56*streak)+vec3(.84,.93,1.)*pow(max(0.,wetEnv.g),7.)*.55;
 float flesh=smoothstep(.015,.28,albedo.r-albedo.g)*smoothstep(.16,.66,albedo.r);
 float back=pow(max(0.,dot(-eye,normalize(L+n*.44))),3.);
 float thin=pow(max(0.,1.-abs(sun)),3.);
 col+=vec3(1.,.31,.127)*flesh*(.27*back+.155*thin+.28*rim*rim)*(1.-glow);
 col+=vec3(.065,.018,.009)*pulse*flesh;
 col=mix(col,hint.rgb,hint.w);
 gl_FragColor=vec4(col,1.);
}`
export const tissue=new T.ShaderMaterial({uniforms:{sky,time:clock,hint,pulse:perfusion},vertexShader,fragmentShader})
export const ghostMat=new T.ShaderMaterial({uniforms:{color:{value:rgb(0x7affa4)}},vertexShader,fragmentShader:`uniform vec3 color;varying vec3 wn,wp;
void main(){float r=1.-abs(dot(normalize(cameraPosition-wp),normalize(wn)));gl_FragColor=vec4(color*(.84+r*.6),.37+r*.55);}`,transparent:true,depthWrite:false})
const glassMap=new Map()
export function glass(color,opacity=.22){
 const k=color+'-'+opacity;if(glassMap.has(k))return glassMap.get(k)
 let m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{sky,base:{value:rgb(color)},opacity:{value:opacity}},vertexShader,
 fragmentShader:`varying vec3 wp,wn;uniform sampler2D sky;uniform vec3 base;uniform float opacity;
 void main(){
  vec3 n=normalize(wn),V=normalize(cameraPosition-wp),R=reflect(-V,n);
  vec3 env=texture2D(sky,vec2(R.x*.46+.5,R.y*.49+.5)).rgb;
  float f=pow(1.-abs(dot(V,n)),2.);
  float s=pow(max(dot(R,normalize(vec3(-.62,.78,.5))),0.),90.)+pow(max(0.,dot(R,normalize(vec3(.56,.5,-.38)))),22.);
  float l=pow(abs(sin(atan(R.x,R.z)*3.+1.8)),84.)*smoothstep(.25,.86,R.y);
  vec3 c=mix(base,env,.38)+f*.38+(.5*s+.7*l)+vec3(.06,.03,.06);
  gl_FragColor=vec4(c,clamp(opacity+.67*f+.94*s+l+.37*pow(env.g,4.),0.,1.));
 }`})
 glassMap.set(k,m);return m
}
const cache=new Map()
function cached(key,fn){if(!cache.has(key))cache.set(key,fn());return cache.get(key)}
export function solid(g,geo,c,x,y,z,e=0){
 let m=mesh(g,geo,typeof c==='number'?tissue:c,x,y,z)
 if(m.material===tissue){let b=rgb(c);m.userData.paint=[b.r,b.g,b.b,e]}
 else m.renderOrder=3
 return m
}
export function orb(g,c,x,y,z,a,b=a,d=a,e=0,seg=14){
 const o=solid(g,cached('s'+seg,()=>new T.SphereGeometry(1,seg,Math.max(6,Math.ceil(seg*.66)))),c,x,y,z,e)
 o.scale.set(a,b,d);return o
}
export function ring(g,c,x,y,z,r,t,e=0,arc=TAU,seg=36){
 const o=solid(g,cached(['r',r,t,arc,seg].join(),()=>new T.TorusGeometry(r,t,8,seg,arc)),c,x,y,z,e);o.rotation.x=Math.PI/2;return o
}
export function lathe(g,c,x,y,z,points,e=0,seg=40,flute=0){
 const geo=new T.LatheGeometry(points.map(p=>new T.Vector2(...p)),seg)
 if(flute){const pos=geo.attributes.position;for(let i=0;i<pos.count;i++){
  let k=1+flute*Math.sin(10*Math.atan2(pos.getX(i),pos.getZ(i)));pos.setXYZ(i,pos.getX(i)*k,pos.getY(i),pos.getZ(i)*k)
 }geo.computeVertexNormals()}
 return solid(g,geo,c,x,y,z,e)
}
export function curve(g,c,pts,r,e=0,seg=14,sides=7){
 const path=new T.CatmullRomCurve3(pts.map(a=>Array.isArray(a)?v(...a):a))
 let geo=new T.TubeGeometry(path,seg,typeof r==='function'?1:r,sides,false)
 if(typeof r==='function'){
  let p=geo.attributes.position
  for(let i=0;i<=seg;i++){let t=i/seg,k=r(t),pt=path.getPointAt(t)
   for(let j=0;j<=sides;j++){let h=i*(sides+1)+j,w=v().fromBufferAttribute(p,h).sub(pt).multiplyScalar(k).add(pt);p.setXYZ(h,w.x,w.y,w.z)}
  }geo.computeVertexNormals()
 }
 let m=solid(g,geo,c,0,0,0,e);m.userData.path=path;return m
}
// Batch by material, baking the hierarchy and per-piece pigment into each vertex.
export function bake(root,recordRange=null){
 root.updateWorldMatrix(true,true);let inv=root.matrixWorld.clone().invert(),sets=new Map(),all=[]
 root.traverse(m=>{
  if(!m.isMesh||!m.material.isShaderMaterial||m.userData.done)return
  if(!sets.has(m.material))sets.set(m.material,[])
  sets.get(m.material).push(m);all.push(m)
 })
 for(let [mat,items] of sets){
  let size=0,ni=0;for(let m of items){size+=m.geometry.attributes.position.count;ni+=m.geometry.index?.count||m.geometry.attributes.position.count}
  let pos=new Float32Array(size*3),nor=new Float32Array(size*3),col=new Uint8Array(size*4),idx=new Uint32Array(ni),p=0,q=0
  const temp=v(),matrix=new T.Matrix4(),norm=new T.Matrix3()
  for(let m of items){
   const {position,normal}=m.geometry.attributes,ix=m.geometry.index,a=m.userData.paint||[1,1,1,0]
   if(recordRange)recordRange(m,p,position.count)
   matrix.multiplyMatrices(inv,m.matrixWorld);norm.getNormalMatrix(matrix)
   const mirrored=matrix.determinant()<0
   for(let j=0;j<(ix?.count||position.count);j++){
    // The GPU can no longer infer a mirrored transform after baking.
    const k=mirrored?j+2-2*(j%3):j
    idx[q++]=p+(ix?ix.getX(k):k)
   }
   for(let j=0;j<position.count;j++){
    temp.fromBufferAttribute(position,j).applyMatrix4(matrix).toArray(pos,p*3);temp.fromBufferAttribute(normal,j).applyNormalMatrix(norm).toArray(nor,p*3)
    for(let k=0;k<4;k++)col[p*4+k]=Math.max(0,Math.min(255,Math.round(a[k]*255)))
    p++
   }
  }
  let geo=new T.BufferGeometry()
  geo.setIndex(new T.BufferAttribute(idx,1));geo.setAttribute('position',new T.BufferAttribute(pos,3));geo.setAttribute('normal',new T.BufferAttribute(nor,3));geo.setAttribute('tissue',new T.BufferAttribute(col,4,true))
  let out=mesh(root,geo,mat);out.userData.done=true;if(mat.transparent)out.renderOrder=3
 }
 for(let m of all)m.removeFromParent()
 function clean(p){for(let ch of p.children.slice()){if(ch.isGroup){clean(ch);if(!ch.children.length)ch.removeFromParent()}}}
 clean(root);return root
}
export function texture(size,fn){
 let cv=document.createElement('canvas');cv.width=cv.height=size;fn(cv.getContext('2d'),size)
 let tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;return tex
}
let glowTex,shadowTex
export function glow(g,x,y,z,color,size,alpha=.6){
 glowTex??=texture(128,(ctx,s)=>{let gr=ctx.createRadialGradient(64,64,0,64,64,64);[1,.62,.35,.13,.05,0].forEach((n,i)=>gr.addColorStop([0,.09,.21,.43,.68,1][i],'rgba(255,255,255,'+n+')'));ctx.fillStyle=gr;ctx.fillRect(0,0,s,s)})
 let sp=new T.Sprite(new T.SpriteMaterial({map:glowTex,color,blending:T.AdditiveBlending,transparent:true,opacity:alpha,depthWrite:false}))
 sp.scale.set(size,size,1);sp.position.set(x,y,z);sp.renderOrder=5;g.add(sp);return sp
}
export function shade(g,x,z,w,d=w,a=.76){
 shadowTex??=texture(128,(ctx)=>{let gr=ctx.createRadialGradient(64,64,0,64,64,64);gr.addColorStop(0,'#fff');gr.addColorStop(.35,'#fffffff0');gr.addColorStop(.72,'#ffffff56');gr.addColorStop(1,'#ffffff00');ctx.fillStyle=gr;ctx.fillRect(0,0,128,128)})
 let o=mesh(g,cached('p',()=>new T.PlaneGeometry(1,1)),new T.MeshBasicMaterial({map:shadowTex,color:0x531436,transparent:true,opacity:a,depthWrite:false}),x,.014,z)
 o.rotation.x=-Math.PI/2;o.scale.set(w,d,1);o.renderOrder=-3;return o
}
export function dispose(g){
 g.traverse(o=>{if(o.isMesh&&o.userData.done&&!o.userData.sharedGeometry)o.geometry.dispose();if(o.userData.uniqueMaterial||o.isSprite||o.material?.isMeshBasicMaterial)o.material.dispose()})
 g.removeFromParent()
}
export function face(g,x,y,z,r,blink=false){
 let a=group(g,x,y,z);a.scale.setScalar(r)
 for(let f of [-1,1]){
  if(blink)curve(a,0x301637,[[.48*f,.04,-.08],[.38*f,.11,-.05],[.27*f,.04,-.03]],.039)
  else{orb(a,0x210f32,f*.375,.07,-.045,.084,.124,.061,0,12)
  orb(a,0xffffff,f*.375-.018,.119,.011,.026,.026,.018,1,8)}
  orb(a,0xff7f93,f*.565,-.114,-.153,.135,.061,.046,.48,10)
 }
 curve(a,0x3a183b,[[-.16,-.109,-.004],[0,-.192,.015],[.16,-.109,-.004]],.038,0,9,6)
}
export function leaf(g,c,x,y,z,len,w,lean,angle){
 let u=group(g,x,y,z);u.rotation.y=angle
 let q=group(u);q.rotation.x=lean
 let b=orb(q,c,0,len*.46,0,w,len*.55,w*.54,.09,12)
 curve(q,0xffec9b,[[0,0,0],[0,len*.42,w*.53],[0,len*.85,w*.34]],t=>.015*(1-t)+.002,.23,7,4)
 return b
}
