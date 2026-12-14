import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {frontiers,cell,objective,walkPassage,explore,attune,delve,project} from './frontier.ts'

// Only show the next few steps of a sonar pulse, so the player can still get lost.
export function pathTo(m,start,end){
 const queue=[start],prev=new Map([[start,-1]])
 for(let j=0;j<queue.length;j++){
  const n=queue[j]
  if(n===end)break
  for(const d of [1,-1,m.size,-m.size])if(m.tiles[n+d]&&!prev.has(n+d)){
   queue.push(n+d);prev.set(n+d,n)
  }
 }
 const path=[]
 for(let n=end;n>=0;n=prev.get(n))path.push(n)
 return path.reverse()
}

export function grotto(m){
 const f=frontiers[m.i],scene=new T.Scene(),eye=new T.PerspectiveCamera(73,1,.045,60)
 const tint=new T.Color(f.color),dark=new T.Color(0x27112c).lerp(tint,.047)
 scene.background=dark;scene.fog=new T.FogExp2(dark,.085)
 const key=new T.PointLight(f.color,22,12),fill=new T.PointLight(0xff7c98,12,9)
 scene.add(new T.HemisphereLight(0xffccdb,0x934488,1.5),key,fill)
 const membrane=new T.MeshPhysicalMaterial({color:new T.Color(0xb33963).lerp(tint,.22),roughness:.33,clearcoat:1,clearcoatRoughness:.11})
 const floor=new T.MeshPhysicalMaterial({color:0x65213f,roughness:.2,clearcoat:1})
 const juice=new T.MeshPhysicalMaterial({color:f.color,emissive:f.color,emissiveIntensity:.55,roughness:.17,clearcoat:1})
 const pulse={value:0}
 for(const mat of [membrane,floor]){
  mat.onBeforeCompile=s=>{
   s.uniforms.pulse=pulse
   s.vertexShader='varying vec3 dermis;\n'+s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
    dermis=(modelMatrix *
    #ifdef USE_INSTANCING
     instanceMatrix *
    #endif
    vec4(transformed,1.)).xyz;`)
   s.fragmentShader='uniform float pulse; varying vec3 dermis;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec3 q=dermis*3.5;
    float vein=sin(q.x+sin(q.y*1.4)+cos(q.z))+sin(q.z*1.3+sin(q.x)+cos(q.y*.7));
    diffuseColor.rgb*=.82+.19*sin(vein*2.+pulse*.5)+.15*smoothstep(.0,.22,abs(vein));`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    normal=normalize(normal+.052*sin(q.zxy*2.1+vein+pulse*.35));`)
  }
 }
 const extent=cell*m.size
 for(const y of [0,4.2]){
  const sheet=new T.Mesh(new T.PlaneGeometry(extent,extent),y?membrane:floor)
  sheet.position.set(extent/2-cell/2,y,extent/2-cell/2);sheet.rotation.x=y?Math.PI/2:-Math.PI/2;scene.add(sheet)
 }
 const blocks=[],lobes=[],dew=[],dots=[],obj=new T.Object3D()
 for(let n=0;n<m.tiles.length;n++){
  const {x,z}=m.point(n)
  if(!m.tiles[n]){
   if(![1,-1,m.size,-m.size].some(d=>m.tiles[n+d]))continue
   blocks.push([x,2,z,1,1,1])
   continue
  }
  for(const d of [1,-1,m.size,-m.size]){
   if(m.tiles[n+d])continue
   const dx=d===1||d===-1?d:0,dz=dx?0:Math.sign(d)
   for(let j=-2;j<=2;j++){
    const u=x+1.76*dx+j*.71*dz,w=z+1.76*dz+j*.71*dx,h=.45+.38*Math.sin(j*13+n*53+m.i)
    lobes.push([u,0,w,.48,h+.44,.48],[u,4.2,w,.4,h*1.6+.44,.4])
    dew.push([u-.26*dx,h+.19,w-.26*dz,.12,.12+h*.19,.12])
    if(j===0)dew.push([u-.32*dx,4.03-h,w-.32*dz,.075,h+.38,.075])
   }
  }
  for(let j=0;j<5;j++)dots.push(x+Math.sin(n+j*2)*1.5,2+1.9*Math.cos(n*32+j),z+Math.cos(n+j*7)*1.5)
 }
 function batch(geo,mat,items){
  const inst=new T.InstancedMesh(geo,mat,items.length)
  items.forEach(([x,y,z,w,h,d],i)=>{obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.updateMatrix();inst.setMatrixAt(i,obj.matrix)})
  scene.add(inst)
 }
 batch(new RoundedBoxGeometry(cell+.055,5,cell+.055,3,.34),membrane,blocks)
 batch(new T.SphereGeometry(1,10,7),membrane,lobes)
 batch(new T.SphereGeometry(1,9,6),juice,dew)
 const motes=new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(dots,3)),new T.PointsMaterial({color:f.color,size:.042,transparent:true,opacity:.7,blending:T.AdditiveBlending}))
 scene.add(motes)
 const beacons=[...m.seals,m.relic,m.cache].map(n=>{
  const group=new T.Group(),p=m.point(n),mat=new T.MeshStandardMaterial({color:0xffffff,emissive:f.color,roughness:.1})
  group.position.set(p.x,1.53,p.z)
  group.add(new T.Mesh(n===m.relic?new T.TorusKnotGeometry(.38,.14,100,12):new T.OctahedronGeometry(n===m.cache?.33:.43,1),mat))
  for(let j=0;j<2+m.i%3;j++){
   const orbit=new T.Mesh(new T.TorusGeometry(.6+.09*j,.028,8,60),mat)
   orbit.rotation.set(.6*j,.9*j,0);group.add(orbit)
  }
  scene.add(group);return {n,mat,group}
 })
 return {draw(renderer,r,t){
  pulse.value=t;eye.aspect=innerWidth/innerHeight;eye.updateProjectionMatrix()
  eye.position.set(r.x,1.63,r.z);eye.rotation.set(r.pitch,r.yaw,0,'YXZ')
  key.position.copy(eye.position);fill.position.set(r.x-Math.sin(r.yaw)*2,2.82,r.z-Math.cos(r.yaw)*2)
  motes.position.y=.2*Math.sin(t)
  for(const {n,mat,group} of beacons){
   group.rotation.set(t*.36,t*.8,t*.16);group.position.y=1.54+.14*Math.sin(t*2)
   mat.emissive.set(n===objective(m,r)?f.color:n===m.cache?0xffaa39:0x441539)
   group.visible=!r.lit.includes(n)&&!(n===m.cache&&r.cache)
  }
  renderer.setRenderTarget(null);renderer.clear();renderer.render(scene,eye)
 },dispose(){
  scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose();if(o.isInstancedMesh)o.dispose()})
 }}
}

function software(canvas,m,r,f,t){
 const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height,half=w/2,H=h*(.5+r.pitch*.45),sn=Math.sin(r.yaw),cs=Math.cos(r.yaw)
 g.save();g.resetTransform()
 const fade=g.createLinearGradient(0,0,0,h)
 fade.addColorStop(0,'#8c3052');fade.addColorStop(.5,'#200f27');fade.addColorStop(1,'#762750')
 g.fillStyle=fade;g.fillRect(0,0,w,h)
 const depth=[]
 for(let i=0;i<w;i+=3){
  const a=(i-half)/(h*.68),dx=-sn+cs*a,dz=-cs-sn*a
  let d=.02
  while(d<29&&m.tiles[m.at(r.x+dx*d,r.z+dz*d)])d+=.048
  depth.push(d)
  const u=h*.68/d,b=.5+.5*Math.sin((r.x+dx*d+r.z+dz*d)*8)
  g.fillStyle='hsl(338 51% '+(12+38*(.7+b*.3)/(1+d*.22))+'%)';g.fillRect(i,H-2.58*u,3,4.24*u)
  g.fillStyle=f.hex;g.globalAlpha=.48/(1+d*.2);g.fillRect(i,H+(1.26-b*.19)*u,3,.18*u);g.fillRect(i,H-2.57*u,3,b*.78*u)
  g.globalAlpha=1
 }
 for(const n of [...m.seals,m.cache,m.relic]){
  if(r.lit.includes(n)||n===m.cache&&r.cache)continue
  const p=m.point(n),x=p.x-r.x,z=p.z-r.z,d=-x*sn-z*cs,X=half+(x*cs-z*sn)*h*.68/d
  if(d<.6||!(depth[Math.floor(X/3)]>d))continue
  g.save();g.translate(X,H+Math.sin(t*2)*h*.08/d);g.rotate(t);g.shadowColor=g.fillStyle=n===m.cache?'#ffbf50':n===objective(m,r)?f.hex:'#aa6480';g.shadowBlur=24
  const size=h*.26/d;g.fillRect(-size,-size,size*2,size*2);g.strokeStyle='#fff';g.strokeRect(-1.3*size,-1.3*size,2.6*size,2.6*size);g.restore()
 }
 g.restore()
}

export function enterHollow(book,canvas,renderer,leave,sound,say){
 const z=book.zones[book.at],m=delve(z)
 if(!m)return
 const f=frontiers[m.i],r=z.voyage.route,view=renderer?grotto(m):null
 const hud=document.createElement('canvas'),g=hud.getContext('2d')
 hud.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:100;width:100%;height:100%'
 document.body.append(hud);document.body.classList.add('inHollow')
 let big=false,notice='',left=0,ping=0
 function use(){
  const result=attune(book,m)
  if(result==='relic'){leave(true);return}
  if(result==='cache')say('firstCache')
  if(result==='seal')say('firstSignal')
  notice={cache:'Secret found   +16 biomass   +1 insight',seal:'Signal attuned',locked:'Follow the numbered signals in order',empty:'Stand on a signal to attune it'}[result]
  left=2.4;sound(result==='seal'?560:result==='cache'?715:148)
 }
 function map(w,h,n,next){
  const dim=big?Math.min(w-42,h-180):Math.min(w*.28,h*.33,262)
  const unit=dim/(big?m.size:13),x=big?(w-dim)/2:w-dim-24,y=big?(h-dim)/2:24
  const X=a=>x+unit*(big?a% m.size+.5:6.5+a%m.size-r.x/cell)
  const Y=a=>y+unit*(big?Math.floor(a/m.size)+.5:6.5+Math.floor(a/m.size)-r.z/cell)
  g.save();g.beginPath();g.roundRect(x,y,dim,dim,18);g.clip();g.fillStyle='#170e20dd';g.fillRect(x,y,dim,dim)
  for(const a of r.visited){
   g.fillStyle='#6a4765';g.fillRect(X(a)-unit*.51,Y(a)-unit*.51,unit*1.02,unit*1.02)
   for(const d of [1,-1,m.size,-m.size])if(m.tiles[a+d]&&!r.visited.includes(a+d)){
    g.fillStyle='#432d45';g.fillRect(X(a+d)-unit*.5,Y(a+d)-unit*.5,unit,unit)
   }
  }
  if(ping>0)for(let a of pathTo(m,n,next).slice(1,8)){
   g.fillStyle=f.hex;g.beginPath();g.arc(X(a),Y(a),unit*.15,0,7);g.fill()
  }
  function glyph(a,s,c){
   g.textAlign='center';g.fillStyle=c;g.font='900 '+Math.max(12,unit*.85)+'px Nunito';g.fillText(s,X(a),Y(a)+unit*.29)
  }
  m.seals.forEach((a,i)=>glyph(a,r.lit.includes(a)?'✓':i+1,a===next?f.hex:'#c5a2c6'))
  glyph(m.relic,'◆',next===m.relic?f.hex:'#cc88ac')
  if(!r.cache)glyph(m.cache,'✦','#ffbf50')
  g.translate(big?x+(r.x/cell+.5)*unit:x+dim/2,big?y+(r.z/cell+.5)*unit:y+dim/2)
  g.rotate(-r.yaw);g.fillStyle='#fff';g.beginPath();g.moveTo(0,-9);g.lineTo(7,7);g.lineTo(0,4);g.lineTo(-7,7);g.fill();g.restore()
 }
 function draw(dt,t,keys,still){
  const down=k=>Number(!!keys[k])
  r.yaw+=dt*2*(down('ArrowLeft')-down('ArrowRight'))
  r.pitch=T.MathUtils.clamp(r.pitch+dt*(down('ArrowUp')-down('ArrowDown')),-1.32,1.32)
  const a=down('KeyD')-down('KeyA'),b=down('KeyW')-down('KeyS'),d=dt*(keys.ShiftLeft||keys.ShiftRight?7:4.4)/Math.max(1,Math.hypot(a,b))
  walkPassage(m,r,d*(a*Math.cos(r.yaw)-b*Math.sin(r.yaw)),d*(-b*Math.cos(r.yaw)-a*Math.sin(r.yaw)))
  const n=explore(m,r),next=objective(m,r),p=m.point(next)
  if(view)view.draw(renderer,r,still?0:t)
  else software(canvas,m,r,f,still?0:t)
  left-=dt;ping-=dt
  const w=innerWidth,h=innerHeight
  if(hud.width!==w||hud.height!==h){hud.width=w;hud.height=h}
  g.clearRect(0,0,w,h)
  g.font='900 16px Nunito';g.textAlign='left';g.fillStyle='#190d22df'
  g.beginPath();g.roundRect(20,24,Math.min(410,w*.6),96,18);g.fill()
  g.fillStyle=f.hex;g.fillText(f.name+'    /    '+project(m.i,m.level).name,38,52,w*.55)
  g.fillStyle='white';g.fillText(f.plural+'   '+r.lit.length+' / '+m.seals.length+'     '+(r.cache?'✦ Cache found':'✦ Hidden cache'),38,79,w*.55)
  g.fillText((next===m.relic?'Recover the relic':'Attune signal '+(r.lit.length+1))+'   ·   '+Math.ceil(Math.hypot(p.x-r.x,p.z-r.z))+' m away',38,104)
  map(w,h,n,next)
  g.textAlign='center';g.fillStyle='#1b0d22e8';g.beginPath();g.roundRect(w/2-315,h-90,630,70,20);g.fill()
  const prompt=n===next?(next===m.relic?'E   Recover relic':'E   Attune signal'):n===m.cache&&!r.cache?'E   Open hidden cache':'Find the numbered signals, then the diamond ◆'
  g.fillStyle=f.hex;g.fillText(left>0?notice:prompt,w/2,h-61,w-24)
  g.fillStyle='white';g.font='700 14px Nunito';g.fillText('WASD   Move      Shift   Sprint      Tab   Map      Space   Sonar      Y   Surface',w/2,h-36,w-24)
  if(!big){g.beginPath();g.arc(w/2,h/2,3,0,7);g.fill()}
 }
 return {draw,use,r,key(code){
  if(code==='KeyE')use()
  if(code==='Tab')big=!big
  if(code==='Space'){ping=6;sound(395)}
  if(['Escape','KeyY','KeyP'].includes(code))leave(false)
 },dispose(){view?.dispose();hud.remove();document.body.classList.remove('inHollow')}}
}
