import {cradleGrowth,patchSize,neighbourSize,sprout} from './recovery'
import {cheer} from './cheer'
import {laneOffset,membranePath,membraneState} from './belts'
import {palette} from './light'
import {tracer,bankHeight} from './districts'
import {frontiers} from './frontier'
import {pigment} from './specimens'
import {sites} from './ecology'
import {motionOf,active,rush} from './reflex'
import {orbit} from './immune'
import {dropState} from './goop'
import {shoal} from './swarm'
import {beds,bank} from './garden'
import {health} from './sim'
// Compatibility renderer for browsers without WebGL2. Perspective and object positions
// come from the same Three.js scene, with impostors baked from its meshes and shaders.
import {v,rand,range,TAU,T} from './art'
import {get,defs,status,colours} from './sim'
const names=['bug','cell','crown0','crown1','crown2','crown3','swimmer0','swimmer1','swimmer2','flower0','flower1','flower2',...Object.keys(defs),'gather','link','hand','bud',...Array.from({length:4},(_,i)=>'field'+i),...Array.from({length:5},(_,i)=>'friend'+i),'floor']
const plants=[[-3.47,3.82,1.03,2],[-2.51,4.09,.65,1],[-5.9,2.34,1.14,0],[-5.41,1.69,.71,1],[-7.49,.24,.79,3],[5.54,2.13,1.24,1],[6.1,1.676,1.28,2],[4.949,1.999,.94,0],[4.5,1.645,.53,3],[5.84,-.81,.72,0],[1.75,-5.1,1.21,1],[-3.474,-4.439,1.29,0],[.29,-6.87,.89,2],[6.54,7.25,.94,2],[-1.26,10.74,1.21,1],[-6.28,8.221,1.67,0],[8.53,-5.71,1,2]]
const critters=[[-2.56,3.587,.83,0],[-3.27,3.174,.96,1],[-2.03,3.992,.6,2],[4.7,1.29,1.04,3],[4.096,1.344,.66,2],[4.58,1.9,.82,0],[-5.422,1.286,.75,4],[.96,-4.701,.87,0],[1.66,-5.427,.95,1],[4,9.6,1.38,4],[-4,9.24,1.3,0]]
function sheet(w,h){let q=document.createElement('canvas');q.width=w;q.height=h;return q}
// The painter touches each backdrop pixel in JS. Keep the existing 16:9
// landscape budget even on portrait or split-screen views.
export function paintSize(w,h,dpr){
 const scale=Math.min(2.2,dpr,2280/Math.max(w,h),Math.sqrt(2280*1283/(w*h)))
 const width=Math.max(1,Math.floor(w*scale)),height=Math.max(1,Math.floor(h*scale))
 const backdropScale=Math.min(1,1240/Math.max(width,height),Math.sqrt(1240*698/(width*height)))
 return {width,height,bw:Math.max(1,Math.floor(width*backdropScale)),bh:Math.max(1,Math.floor(height*backdropScale))}
}
export async function software(canvas,cam,bg,initial=0,onReady=()=>{},progress=(_fraction:number)=>{}){
 let c=canvas.getContext('2d',{alpha:false}),images={},urls={},width,height,f,lightmap={},floorTex,backCanvas=sheet(4,4),bc=backCanvas.getContext('2d'),last=''
 let decoded=0
 await Promise.all(names.map(async key=>{let img=new Image();img.src=urls[key]='art/'+key+'.webp';await img.decode();images[key]=img;progress(++decoded/names.length)}))
 let q=sheet(2048,2048),ct=q.getContext('2d');ct.drawImage(images.floor,0,0)
 // Grade the baked membrane once. Preserve the cool water channels while
 // increasing contrast in the pink tissue under the warm work lights.
 const floor=ct.getImageData(0,0,2048,2048).data
 const tissue=Uint8ClampedArray.from({length:256},(_,i)=>255*Math.pow(i/255,1.48))
 for(let i=0;i<floor.length;i+=4){
  const weight=Math.min(1,Math.max(0,(floor[i]-floor[i+1])/55))
  for(let j=i;j<i+3;j++)floor[j]+=weight*(tissue[floor[j]]-floor[j])
 }
 floorTex=new Uint32Array(floor.buffer)
 // The same spherical projection as the GPU sky. A lookup table keeps steep
 // pitch angles affordable without a singularity when looking at the ceiling.
 const angles=Float32Array.from({length:4097},(_,i)=>Math.atan(i/4096))
 function angle(y,x){
  const a=Math.abs(x),b=Math.abs(y)
  const r=a>=b?angles[(4096*b/a)|0]:Math.PI/2-angles[(4096*a/b)|0]
  const u=x<0?Math.PI-r:r
  return y<0?-u:u
 }
 // Reuse the existing canvas only while a reduced-motion view is stationary.
 // Simulation, controls, captions and HUD still update independently.
 let heldView=null
 function invalidate(){heldView=null}
 let panorama,projectedSky,skyView=''
 const particle=new T.Object3D()
 function setSky(img,index){
  const landmark=images['bank'+index]??=new Image()
  invalidate()
  landmark.onload=()=>{invalidate();onReady()}
  if(!landmark.src)landmark.src='districts/'+index+'-sprite.webp'
  const source=sheet(2048,1024),paint=source.getContext('2d')
  paint.drawImage(img,0,0,2048,1024)
  // Apply distant light once on travel, outside the per-pixel projection.
  if(index){
   const [gain,fill]=palette[index]
   paint.globalCompositeOperation='multiply'
   paint.globalAlpha=.54
   paint.fillStyle='#'+gain.getHexString(T.LinearSRGBColorSpace)
   paint.fillRect(0,0,2048,1024)
   paint.globalCompositeOperation='screen'
   paint.fillStyle='#'+fill.getHexString(T.LinearSRGBColorSpace)
   paint.fillRect(0,0,2048,1024)
  }
  panorama=new Uint32Array(paint.getImageData(0,0,2048,1024).data.buffer)
  last=skyView=''
 }
 setSky(bg,initial)
 let rows=[],sparks=[]
 for(let j=0;j<125;j++){let a=j*2.4,r=range(10.75,14.07);rows.push([Math.cos(a)*r,Math.sin(a)*r,range(.58,1.51),j%4])}
 for(let j=0;j<190;j++)sparks.push([range(-12,12),range(0,9),range(-12,12),range(.43,1.5)])
 let data,pixels,tmp,tc
 function size(){
  const next=paintSize(Math.max(1,innerWidth),Math.max(1,innerHeight),devicePixelRatio)
  f=next.height*.5/Math.tan(cam.fov*Math.PI/360)
  if(width===next.width&&height===next.height)return
  invalidate()
  width=canvas.width=next.width; height=canvas.height=next.height
  backCanvas.width=width;backCanvas.height=height
  tmp=sheet(next.bw,next.bh);tc=tmp.getContext('2d')
  data=tc.createImageData(tmp.width,tmp.height);pixels=new Uint32Array(data.data.buffer);last=skyView=''
  projectedSky=new Uint32Array(pixels.length)
 }
 function backdrop(P,growth){
  let str=[P.x,P.z,P.yaw,P.pitch,P.y,f].join(',')
  if(str!==last){
   last=str
   let yaw=P.yaw,pitch=P.pitch,si=Math.sin(yaw),co=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch)
   const w=tmp.width,h=tmp.height,ff=f*w/width,k=2048/30
   // Walking changes the floor projection but leaves the distant sky fixed.
   // Cache lazily, including pixels revealed at the edge of the floor.
   const view=[yaw,pitch,ff].join(',')
   if(view!==skyView){projectedSky.fill(0);skyView=view}
   const heading=.53-yaw*2/Math.PI
   for(let y=0;y<h;y++){
    const vy=(h*.5-y)/ff,dy=vy*cp+sp,forward=cp-vy*sp
    const d=dy<-.001?-P.y/dy:0,dz=-forward*d,dx=-w*.5*d/ff
    let px=k*(P.x+dx*co+dz*si+15),pz=k*(P.z+dz*co-dx*si+15)
    const ix=k*d*co/ff,iz=-k*d*si/ff
    for(let x=0;x<w;x++,px+=ix,pz+=iz){
     if(d&&(px-1024)**2+(pz-1024)**2<=910*910){
      pixels[y*w+x]=floorTex[(pz|0)*2048+(px|0)]
      continue
     }
     const offset=y*w+x
     if(projectedSky[offset]){pixels[offset]=projectedSky[offset];continue}
     const vx=(x-w*.5)/ff
     const u=heading+angle(vx,forward)*2/Math.PI
     const v=.281+angle(dy,Math.sqrt(vx*vx+forward*forward))*1.255
     const tx=(1-Math.abs(u-2*Math.floor(u*.5)-1))*2047
     const ty=Math.abs(v-2*Math.floor(v*.5)-1)*1023
     const col=panorama[(ty|0)*2048+(tx|0)]
     if(v<.95){pixels[offset]=projectedSky[offset]=col;continue}
     const fade=Math.min(1,(v-.95)*.86)
     pixels[offset]=projectedSky[offset]=0xff000000|((col&255)*(1-fade)+fade*110)|(((col>>8&255)*(1-fade)+fade*42)<<8)|(((col>>16&255)*(1-fade)+fade*68)<<16)
    }
   }
   tc.putImageData(data,0,0);bc.drawImage(tmp,0,0,width,height)
  }
  c.drawImage(backCanvas,0,0)
  if(growth<1){
    const mist=c.createLinearGradient(0,height*(.5+Math.tan(P.pitch)*f/height),0,height*(.85+Math.tan(P.pitch)*f/height))
    mist.addColorStop(0,'rgba(47,25,53,.69)')
    mist.addColorStop(1,'rgba(60,34,62,.37)')
    c.globalAlpha=1-growth
    c.fillStyle=mist;c.fillRect(0,0,width,height)
    c.globalAlpha=1
  }
 }
 function aura(x,y,r,color,alpha=1,ry=r){
  if(r===ry&&r>height*.48)r=ry=height*.48
  if(!lightmap[color]){
   let a=sheet(128,128),b=a.getContext('2d'),gr=b.createRadialGradient(64,64,0,64,64,64)
   gr.addColorStop(0,color);gr.addColorStop(.26,color+'aa');gr.addColorStop(.7,color+'32');gr.addColorStop(1,color+'00')
   b.fillStyle=gr;b.fillRect(0,0,128,128);lightmap[color]=a
  }
  c.globalAlpha=alpha;c.drawImage(lightmap[color],x-r,y-ry,r*2,ry*2);c.globalAlpha=1
 }
 const projected=v(),bead={}
 function pos(x,y,z){
  let a=projected.set(x,y,z).applyMatrix4(cam.matrixWorldInverse),d=-a.z
  return {x:width/2+a.x*f/d,y:height/2-a.y*f/d,k:f/d,d}
 }
 function dot(x,y,r,col){
  if(r<=0||r>512)return
  c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=col;c.fill()
 }
 function syrup(X,Y,W,H,n,time){
  let settings={collector:[.127,.456,11],digester:[.805,.449,13],colony:[.746,.367,10],vent:[.867,.278,7],fermenter:[.272,.338,10]}[n.kind]||[.78,.36,10]
  let [top,r,count]=settings
  let warm=n.kind==='collector'||n.kind==='digester'
  function film(w){
   const g=c.createLinearGradient(-w,0,w,0)
   let colors=warm?['#984c0cce','#ffb118bd','#fffcc7ec','#ffae119e','#ff9219c7','#fff5a0e8']:['#34775dce','#b4e047db','#f7ffd8f4','#eaf88778','#91cf64c5','#f6ffa5ea']
   colors.forEach((col,i)=>g.addColorStop([0,.14,.26,.43,.81,1][i],col))
   return g
  }
  c.save()
  c.translate(X,Y-H+H*top)
  c.lineCap='round'
  for(let j=0;j<count;j++){
   let a=(j+.5+.21*Math.cos(j*5))*Math.PI/count,seed=j*7.14+n.id*11.371
   let x=Math.cos(a)*W*r,y=Math.sin(a)*H*.018
   let w=W*r*(.035+.056*Math.cos(seed*3.59)**4),h=H*(1-top)-y
   let {len,age,fall,splash}=dropState(time,seed,h/H,w/H*1.23,bead)
   let d=len*H
   c.save();c.translate(x,y)
   c.fillStyle=film(w);c.beginPath();c.moveTo(-2.1*w,-.12*w)
   c.bezierCurveTo(-.22*w,.14*w,-.25*w,d*.41,-.48*w,d*.67)
   c.bezierCurveTo(-1.41*w,d+w,.92*w,d+w,.54*w,d*.77)
   c.bezierCurveTo(.29*w,d*.44,.17*w,0,2*w,-.18*w)
   c.closePath();c.fill()
   c.beginPath();c.moveTo(-w*.74,.36*w);c.quadraticCurveTo(-w*.21,.53*w,-.32*w,d*.66)
   c.lineWidth=Math.max(.66,w*.15);c.strokeStyle='#fffed7ca';c.stroke()
   dot(-.319*w,d*.88,w*.163,'#ffffee')
   if(age>=0&&fall>0){
    let y=h-fall*H;c.fillStyle=film(w*.55);c.beginPath();c.ellipse(0,y,w*.56,w*.86,0,0,TAU);c.fill();dot(-w*.22,y-w*.26,w*.16,'#ffffec')
   }
   if(splash>0&&splash<1){
    c.beginPath();c.ellipse(0,h,w*(.6+3*splash),w*(.22+.42*splash),0,0,TAU);c.globalAlpha=1-splash;c.stroke()
   }
   c.restore()
  }
  c.beginPath();c.ellipse(0,0,W*r,H*.018,0,0,Math.PI)
  c.strokeStyle=warm?'#ffc13bcc':'#b5e75bac';c.lineWidth=.026*H;c.stroke()
  c.strokeStyle='#fffedacc';c.lineWidth=.006*H;c.stroke();c.restore()
 }
 const belts=new WeakMap()
 function draw(s,P,t,recoil,motion,ghost,clean,acc=0,m,mode,still,eco,growth=cradleGrowth(s)){
  const cacheable=still&&!clean&&!ghost&&!recoil&&!motion&&!m.swap&&!m.zoom&&
   !s.nodes.some(n=>s.time-n.born<.7)
  if(cacheable){
   const v=heldView
   if(v&&v.zone===s&&v.growth===growth&&v.tick===s.time&&v.mode===mode&&v.x===P.x&&v.y===P.y&&v.z===P.z&&
      v.yaw===P.yaw&&v.pitch===P.pitch&&v.fov===cam.fov&&v.bio===s.bio&&v.found===eco.found.length)return
   heldView={zone:s,growth,tick:s.time,mode,x:P.x,y:P.y,z:P.z,yaw:P.yaw,pitch:P.pitch,fov:cam.fov,bio:s.bio,found:eco.found.length}
  }else invalidate()
  const clock=t
  if(still)t=0
  f=height*.5/Math.tan(cam.fov*Math.PI/360)
  backdrop(P,growth)
  let tasks=[]
  const put=(dep,fn)=>tasks.push({dep,fn})
  function spr(key,x,z,high,base=0,scale=1,n=null,ghosting=false){
   if(scale<=.01)return
   let p=pos(x,base,z),a=pos(x,high+base,z)
   if(p.d<.23||a.d<.1)return
   let H=Math.min(p.y-a.y,high*p.k*1.36)*scale*(n?1.083:1)
   if(H<2)return
   let image=images[key],W=H*image.width/image.height
   if(p.x<-W||p.x>width+W||p.y<-10||a.y>height*1.46)return
   if(n){
    const work=motionOf(n,t,n.made)
    const beat=work.value*4.5+t*2.35+n.id*2.4
    const squeeze=work.drive*(.035*Math.sin(beat)-.048*Math.cos(beat*2))
    H*=1+squeeze;W*=1-squeeze*.52
   }
   let X=(p.x+a.x)*.5,Y=p.y+H*(key.startsWith('flower')?.147:.026)
   if(!key.startsWith('swimmer'))aura(X,Y-1,W*.709,'#350d2a',.92,W*.157)
   put(p.d,()=>{
    if(ghosting)c.globalAlpha=.53
    c.drawImage(image,X-W*.5,Y-H,W,H);c.globalAlpha=1
    n?.traits?.forEach((trait,i)=>{
     const a=t*1.4+i*Math.PI
     aura(X+W*.29*Math.cos(a),Y-H*.98+H*.057*Math.sin(a),H*.24,'#'+pigment[trait].toString(16).padStart(6,'0'),.86)
    })
    if(ghosting){aura(X,Y-H*.38,W*.53,ghost.error?'#ef234c':'#4fffc3',.62);return}
    let col=key==='digester'||key==='collector'?'#ffac22':key==='bud'?'#c3ff30':key==='fermenter'?'#e35bff':'#61ffed'
    if(n&&defs[key].storage){
     const u=n.inv[n.key]/(n.capacity||defs[key].storage)
     col='#'+colours[n.key].toString(16).padStart(6,'0')
     if(u>.001){
      const y=Y-H*(.18+.54*u+.008*Math.sin(t*2))
      aura(X,y,W*.34,col,.65,W*.1)
      for(let j=0;j<6;j++)dot(X+.19*W*Math.sin(t+j*7),y+H*.03*Math.sin(t+j),W*.016,'#fff9cf')
     }
    }
    if(n&&active(s))aura(X,Y-H*.62,W*.68,rush(s)?'#ffac25':'#5fffb7',.26+.14*Math.sin(t*6+n.id))
    if(n)syrup(X,Y,W,H,n,t)
    if(n||key==='bud'&&scale>.8){
     if(key==='digester'){
      c.globalCompositeOperation='lighter';aura(X,Y-H*.31,W*.56,'#ff970c',.29)
      aura(X,Y-H*.19,W*.43,'#ffba23',.17)
     }
     c.globalCompositeOperation='lighter'
     aura(X,Y-H*.35,W*.63,col,(n&&status(n)!=='Working'?.089:.226)+.026*Math.sin(t*2))
     c.globalCompositeOperation='source-over'
     if(!n||status(n)==='Working'){
      for(let j=0;j<13;j++){
       let u=(t*(.19+j*.005)+j*.361)%1
       let x1=X+W*.271*Math.sin(j*9.63+t*.61),y1=Y-H*((key==='digester'?.38:.68)+u*.59)
       let r=Math.min(22,W*(.009+.013*Math.cos(j)**2)*Math.sin(u*Math.PI))
       dot(x1,y1,r,col+'73');dot(x1-r*.34,y1-r*.42,r*.325,'#fff6c9')
       if(r>2){c.lineWidth=.82;c.strokeStyle='#fffbd376';c.beginPath();c.arc(x1,y1,r,0,TAU);c.stroke()}
      }
     }
     if(n&&s.up){aura(X,Y-H*.95,W*.28,col,.5);dot(X,Y-H*.96,W*.028,'#fff6a1')}
    }
   })
  }
  // Project narrow strips into the depth queue so the far bank stays
  // anchored when the player turns or approaches it from the side.
  const img=images['bank'+s.index]
  const tint='#'+palette[s.index][2].getHexString(T.LinearSRGBColorSpace)
  if(img?.complete&&img.naturalWidth){
    const pulse=Math.exp(-14*(t%.82)),sy=s.index?bankHeight(s,t,still,pulse):1
    const edge=x=>[pos(x,14*sy,-14.5),pos(x,-2*sy,-14.5)]
    let left=edge(-16)
    for(let j=0;j<64;j++){
     const [a,b]=left,[d,e]=left=edge((j+1)/2-16)
     if(Math.min(a.d,b.d,d.d,e.d)<.15||Math.max(a.x,b.x,d.x,e.x)<0||Math.min(a.x,b.x,d.x,e.x)>width)continue
     put((a.d+b.d+d.d+e.d)/4,()=>{
      c.save()
      c.transform((d.x-a.x)*1.025,(d.y-a.y)*1.025,b.x-a.x,b.y-a.y,a.x,a.y)
      c.drawImage(img,j*16,0,16,512,0,0,1,1)
      c.restore()
     })
    }
    if(s.index)for(let j=32;j<96;j++){
     tracer(particle,j,still?0:t,s,sy)
     const {x,y,z}=particle.position,p=pos(x,y,z)
     if(p.d<.25||p.x<0||p.x>width||p.y<0||p.y>height)continue
     const r=p.k*particle.scale.x
     put(Math.min(p.d,pos(x,y,-14.5).d-.01),()=>{
      aura(p.x,p.y,4*r,tint,.53)
      dot(p.x,p.y,r,tint)
     })
    }
  }
  for(const [i,[x,z,h,j]] of rows.entries())spr('field'+j,x,z,h,0,patchSize(growth,i))
  for(const [i,[x,z,h,j]] of plants.entries())spr('field'+j,x,z,h,0,patchSize(growth,i))
  const hp=s.index===0?growth:health(s)/100
  const skin=frontiers[s.index-4]?.skin??s.index
  for(let j=0;j<12;j++){let a=(j+.5)*Math.PI/6;if(Math.cos(a)<-.93)continue;spr('crown'+skin,12.5*Math.sin(a),12.5*Math.cos(a),[4,7,5,6][skin]*(.64+.48*hp+.02*Math.cos(t+j))*(.14+.86*growth),0)}
  shoal(t,hp,(i,x,y,z,r,w)=>spr('swimmer'+i%3,x,z,r,y-r*.5,1+.059*Math.sin(w)),s.index===0?growth:undefined)
  for(const [x,z,r,k,g] of beds){
   const size=s.index===0?sprout(growth,g*.79):hp<g?0:g?Math.min(1,.16+(hp-g)*16):1
   if(size>.01&&!s.nodes.some(n=>Math.hypot(n.x-x,n.z-z)<1.14))spr('flower'+k,x+.041*Math.sin(t*1.7+z)*r,z,r*1.16,0,size)
  }
  for(let j=0;j<Math.round(95*growth);j++){
   let z=(j*.958+t*.35)%18-9,p=pos(bank(z)+Math.sin(j*44.271)*.245,.046,z)
   if(p.d<1.21||p.y>height||p.x<0||p.x>width)continue
   let rad=p.k*(.012+.008*Math.sin(j+t*2))
   aura(p.x,p.y,rad*5,s.index?tint:'#94fef5',.46);dot(p.x,p.y,rad,'#d7fff9')
  }
  for(const [i,[x,z,h,j]] of critters.entries()){
   const size=neighbourSize(growth,i)
   if(size>.01)spr('friend'+j,x,z,h,.085*size,size*(still?1:1+Math.sin(t*2.7+x)*.038*(.24+.76*growth)+.125*cheer(s,x,z,t,still)))
  }
  for(let i=0;i<12;i++){
   const size=s.index===0?sprout(growth,.08+i*.065):Number(i<Math.floor(s.acids*.65))
   if(size<.01)continue
   let a=i*2.4,x=Math.cos(a)*9.25,z=Math.sin(a)*9.25
   if(!s.index&&s.nodes.some(n=>Math.hypot(n.x-x,n.z-z)<defs[n.kind].r+1.14))continue
   spr('friend'+(i%5),x+.15*Math.sin(t+i),z,.73,.02,size*(1+.078*Math.sin(t*2+i)))
   spr('field'+(i%4),x+.71,z+.35,.67,0,size)
  }
  for(let i=0;i<27;i++){
   const q=orbit(s,i,t,P)
   if(q)spr(i<24?'bug':'cell',q.x,q.z,q.r*1.22,q.y-q.r*.61)
  }
  for(const a of sites)if(a.region===s.index){
   if(eco.found.includes(a.id)){
    const p=pos(a.x,.12,a.z),col=['#ffd562','#5ddfff','#86ffa2'][a.id%3]
    if(p.d>.6&&p.x>-200&&p.x<width+200)put(p.d,()=>{
     aura(p.x,p.y,.94*p.k,col,.88,.26*p.k)
     for(let j=0;j<7;j++)dot(p.x+p.k*.31*Math.sin(j*2.4+t),p.y-p.k*(.12+j*.11+.08*Math.cos(t*3)),p.k*.045,col)
    })
    continue
   }
   spr('flower'+a.id%3,a.x,a.z,1)
   const mid=pos(a.x,1.46,a.z)
   if(mid.d<.32||mid.x<-200||mid.x>width+200)continue
   put(mid.d,()=>{
    aura(mid.x,mid.y,mid.k*.83,'#78ffd7',.52)
    for(let i=0;i<=26;i++){
     const u=i/26,r=.21*Math.sin(Math.PI*u),b=t*1.6+u*9
     for(const side of [-1,1])dot(mid.x+side*mid.k*r*Math.cos(b),mid.y+mid.k*(.6-1.2*u+.08*Math.sin(t*2)),mid.k*.038,side===1?'#99ffdc':'#fff0be')
    }
   })
  }
  if(s.wild?.size>1){
   const n=s.nodes.find(q=>q.kind===s.wild.kind)||s.nodes[0]
   for(let j=0;j<Math.ceil(s.wild.size*.18);j++)spr('flower2',n.x+Math.sin(2.4*j)*1.38,n.z+Math.cos(2.4*j)*1.38,.71)
  }
  for(let b of s.buds)spr('bud',b.x,b.z,1.381,0,b.ready<=s.time?1+Math.sin(t*2+b.x)*.026:.176)
  for(let n of s.nodes)spr(n.kind,n.x,n.z,defs[n.kind].height,0,Math.min(1,.13+1.42*(s.time+acc-n.born))*(1+.009*Math.sin(t*2+n.id)),n)
  if(ghost?.p)spr(ghost.kind,ghost.p.x,ghost.p.z,defs[ghost.kind].height,0,1,null,true)
  const paired=new Map()
  for(let l of s.links){
   const a=get(s,l.from),b=get(s,l.to),id=Math.min(a.id,b.id)+':'+Math.max(a.id,b.id)
   const slot=paired.get(id)||0;paired.set(id,slot+1)
   const lane=laneOffset(slot,a.id,b.id)
   let cache=belts.get(l)
   if(!cache||cache.lane!==lane||cache.raised!==!!l.raised){
    const {path,span}=membranePath(a,b,l.raised,lane)
    const samples=path.getSpacedPoints(28)
    const roots=samples.filter((p,i)=>i>0&&i%5===0&&i<27&&p.y<1.05)
    cache={lane,raised:!!l.raised,samples,roots}
    belts.set(l,cache)
   }
   const label=membraneState(s,a,b,l),jam=label==='Destination full'
   const color=jam?'#e7964a':'#'+colours[l.key].toString(16).padStart(6,'0')
   const flow=motionOf(l,clock,l.count)
   const points=cache.samples.map(p=>pos(p.x,p.y,p.z))
   const roots=cache.roots.map(p=>[pos(p.x,p.y,p.z),pos(p.x,.035,p.z)])
   // Leave clipped mouths off the near plane.
   const visible=points.filter(p=>p.d>.62)
   if(visible.length<2)continue
   let mid=visible[Math.floor(visible.length*.5)],k=Math.min(mid.k,height*.31)
   put(mid.d,()=>{
    c.lineCap='round';c.lineJoin='round'
    for(const [top,base] of roots)if(top.d>.62&&base.d>.62){
     c.beginPath();c.moveTo(top.x,top.y);c.lineTo(base.x,base.y)
     c.lineWidth=Math.max(1,base.k*.20);c.strokeStyle='#93405c';c.stroke()
     c.beginPath();c.ellipse(base.x,base.y,base.k*.25,base.k*.07,0,0,TAU)
     c.fillStyle='#73304b';c.fill()
    }
    for(let [rad,cl,dy] of [[.78,'#7c3a52',0],[.66,'#dd9c95',-.025],[.55,'#f1bdad',-.04],[.31,color+'cc',-.047],[.046,'#fff1cd',-.07]]){
     c.beginPath()
     for(let p of visible)c.lineTo(p.x,p.y+dy*Math.min(p.k,height*.31))
     c.strokeStyle=cl;c.lineWidth=Math.max(.9,k*rad);c.stroke()
    }
    const count=jam?1:label==='Flowing'?4:0
    for(let j=0;j<count;j++){
     const u=jam?.87:still?.12+j*.75/count:(flow.value*.42+j/count)%1
     const v=u*(points.length-1),p=points[Math.floor(v)],q=points[Math.floor(v)+1]
     if(!q||p.d<=.62||q.d<=.62)continue
     let x=p.x+(q.x-p.x)*(v%1),y=p.y+(q.y-p.y)*(v%1)
     aura(x,y,k*.29,color,.6);dot(x,y,k*(j%2?.048:.083),'#ffefaa');dot(x-k*.021,y-k*.028,k*.031,'#fffde3')
    }
    for(const end of [points[0],points[points.length-1]]){
     if(end.d<=.62)continue
     const p={...end,k:Math.min(end.k,height*.23)}
     dot(p.x,p.y,p.k*.216,'#ae5461');dot(p.x,p.y,p.k*.182,'#ffddab');dot(p.x,p.y,p.k*.139,color);dot(p.x,p.y,p.k*.081,'#fff8d2')
    }
   })
  }
  tasks.sort((a,b)=>b.dep-a.dep);for(let a of tasks)a.fn()
  if(!still)for(let i=0;i<sparks.length*growth;i++){
   const [x,y,z,size]=sparks[i]
   let p=pos(x+.26*Math.sin(t+x),(y+t*size*.11)%8,z)
   if(p.d<1||p.x<0||p.x>width||p.y<0||p.y>height)continue
   let r=Math.min(4,p.k*.013*size)
   aura(p.x,p.y,r*4,frontiers[s.index-4]?.hex??'#ffe07c',.52);dot(p.x,p.y,r,'#ffefbf')
  }
  if(!still)for(let j=0;j<13*growth;j++){
   let a=pos(Math.sin(j*3.844)*8.6, .4+(j*1.617+t*.115)%5, Math.cos(j*3.844)*8.6)
   if(a.d<2.5)continue
   let r=a.k*(.043+.093*(j%5)/4)
   c.lineWidth=Math.max(.6,r*.088);c.strokeStyle='#ffe0c174';c.beginPath();c.arc(a.x,a.y,r,0,TAU);c.stroke()
   dot(a.x-r*.37,a.y-r*.62,r*.145,'#fff3d9cc')
  }
  if(clean)return
  let H=Math.min(height*.49,width*.552),W=H*images.hand.width/images.hand.height
  const dip=Math.sin(m.swap*Math.PI),time=still?0:t
  c.save()
  c.translate(width+H*(m.sway*.035-m.turn*.18-m.zoom*.15),
    height+H*(.15*dip-.45*m.dip-.22*m.lift+.071*m.run-.067*m.zoom))
  c.rotate(-m.turn*.22-m.roll*.06+.14*dip)
  const y=-H*(.789-motion*.025-recoil*.075+.009*Math.sin(time*2.3))
  c.drawImage(images.hand,-W*.801,y,W,H)
  if(mode!=='gather'||m.zoom>.05){
   const x=-W*.633,top=y+H*.193
   aura(x,top,H*.22,mode==='link'?'#ff93df':'#60ffea',.52)
   c.strokeStyle='#acfff4';c.lineWidth=H*.005
   for(let i=0;i<3;i++){
    const a=time*2+i*TAU/3
    c.beginPath();c.arc(x,top,H*(.097+.031*m.zoom),a,a+1.5);c.stroke()
   }
   if(mode!=='gather'&&images[mode])c.drawImage(images[mode],x-H*.075,top-H*.075,H*.15,H*.15)
  }
  c.restore()
 }
 return {size,draw,urls,setSky,invalidate}
}
