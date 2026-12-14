import {v,TAU} from './art'
import {active,rush} from './reflex'
import {defs,health,linkInfo,get,colours} from './sim'
export function tourPose(t){
 const a=.39*Math.sin(t*.135)+t*.046,r=8.9-1.63*Math.cos(t*.172),y=2.08+1.57*(1-Math.cos(t*.18))
 const x=Math.sin(a)*r,z=Math.cos(a)*r,fx=-.77+1.5*Math.sin(t*.208),fz=.46+.68*Math.sin(t*.12)
 return {x,y,z,yaw:Math.atan2(x-fx,z-fz),pitch:Math.atan2(1.44-y,Math.hypot(x-fx,z-fz))}
}
const layer=document.createElement('canvas')
layer.id='atmosphere';document.getElementById('view').after(layer)
const c=layer.getContext('2d')
const particles=[],projected=v()
const nodeColours={digester:'#ff9c2b',colony:'#4affdb',fermenter:'#f477ff',collector:'#ffbc55',vent:'#7effff'}
for(const [key,d] of Object.entries(defs))nodeColours[key]??='#'+d.tint.toString(16).padStart(6,'0')
export function burst(n,t,col,count=32){
 let y=defs[n.kind]?.height*.68||.64
 for(let i=0;i<count;i++){
  const a=TAU*i/count,r=Math.random()*.84+.16
  particles.push({n,t,col,y,dx:r*Math.sin(a),dz:r*Math.cos(a),dy:Math.random()*2+.51})
 }
}
export function atmosphere(cam,t,s,pose,src,target,strong,acc=0,port='',scan=false){
 let w=innerWidth,h=innerHeight
 if(w!==layer.width||h!==layer.height){layer.width=w;layer.height=h}
 c.clearRect(0,0,w,h)
 const f=h*.5/Math.tan(cam.fov*Math.PI/360),life=health(s)/100
 const pos=(x,y,z)=>{
  const p=projected.set(x,y,z).applyMatrix4(cam.matrixWorldInverse)
  return {x:w*.5-f*p.x/p.z,y:h*.5+f*p.y/p.z,k:-f/p.z,d:-p.z}
 }
 function light(x,y,r,col,alpha){
  if(r<1||!Number.isFinite(r)||x<-r||x>w+r||y<-r||y>h+r)return
  const g=c.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,col);g.addColorStop(.34,col+'61');g.addColorStop(1,col+'00')
  c.globalAlpha=alpha;c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);c.globalAlpha=1
 }
 // Project the actual source and destination so reverse picks draw in the right direction.
 function stitch(a,b,u,col,preview){
  const A=pos(a.x,defs[a.kind].height*.46,a.z),B=pos(b.x,defs[b.kind].height*.46,b.z)
  if(A.d<.2||B.d<.2)return
  const midX=(A.x+B.x)*.5,midY=(A.y+B.y)*.5-Math.min(150,Math.hypot(A.x-B.x,A.y-B.y)*.32)
  function point(f){
   const m=1-f
   return [m*m*A.x+2*m*f*midX+f*f*B.x,m*m*A.y+2*m*f*midY+f*f*B.y]
  }
  c.save();c.lineCap='round';c.lineWidth=preview?3:6;c.strokeStyle=col;c.shadowColor=col;c.shadowBlur=12
  if(preview){c.setLineDash([9,8]);c.lineDashOffset=-t*45}
  c.beginPath();c.moveTo(A.x,A.y)
  c.quadraticCurveTo(A.x+(midX-A.x)*u,A.y+(midY-A.y)*u,...point(u))
  c.stroke();c.setLineDash([])
  const at=preview?.15+.7*((t*.76)%1):u
  const [x,y]=point(at),[x0,y0]=point(at-.02)
  c.translate(x,y);c.rotate(Math.atan2(y-y0,x-x0))
  c.fillStyle='#fff8d4';c.beginPath();c.moveTo(10,0);c.lineTo(-7,-7);c.lineTo(-4,0);c.lineTo(-7,7);c.fill();c.restore()
 }
 if(scan&&target){
  for(const l of s.links){
   if(l.to!==target.id&&l.from!==target.id)continue
   const a=get(s,l.from),b=get(s,l.to)
   const col='#'+colours[l.key].toString(16).padStart(6,'0')
   stitch(a,b,1,col,true)
   const tap=l.to===target.id?a:b,p=pos(tap.x,defs[tap.kind].height*.53,tap.z)
   if(p.d>0)light(p.x,p.y,36,col,.46+.18*Math.sin(t*4))
  }
 }
 if(src&&target&&src!==target){
  const q=linkInfo(s,src,target,port,strong)
  if(q.key)stitch(get(s,q.from),get(s,q.to),1,'#'+colours[q.key].toString(16).padStart(6,'0'),true)
 }
 for(const l of s.links){
  const u=(s.time+acc-l.born)/.68
  if(u>=0&&u<1)stitch(get(s,l.from),get(s,l.to),1-(1-u)**3,'#fff1ae',false)
 }
 if(active(s)){
  const col=rush(s)?'#ffae43':'#59ffcc'
  const u=((s.time+acc-s.reflex.start)%3)/3
  c.save();c.globalAlpha=Math.sin(u*Math.PI)*.64;c.lineWidth=3;c.strokeStyle=col;c.shadowColor=col;c.shadowBlur=14
  let pathOpen=false; c.beginPath()
  for(let i=0;i<=100;i++){
   const a=TAU*i/100,p=pos(Math.cos(a)*u*13,.21,Math.sin(a)*u*13)
   if(p.d>.65){if(i&&pathOpen)c.lineTo(p.x,p.y);else c.moveTo(p.x,p.y);pathOpen=true}else pathOpen=false
  }
  c.stroke();c.restore()
 }
 let sun=pos(4.8,14,-28)
 if(sun.d>5&&sun.x>-w*.4&&sun.x<w*1.4){
  light(sun.x,sun.y,h*.5,'#ffcc77',.29)
  c.save();c.translate(sun.x,sun.y)
  for(let i=0;i<8;i++){
   c.save();c.rotate(.14+.079*i+.023*Math.sin(t*.28+i))
   let width=h*(.012+.042*Math.sin(i*34.7)**2)
   const g=c.createLinearGradient(0,0,0,h*.78)
   g.addColorStop(0,'#fff5cc35');g.addColorStop(1,'#ffab4f00')
   c.fillStyle=g;c.beginPath();c.moveTo(-width*.39,0);c.lineTo(width*.39,0);c.lineTo(width,h*.78);c.lineTo(-width,h*.78);c.fill();c.restore()
  }
  c.restore()
 }
 for(let n of s.nodes){
  let p=pos(n.x,defs[n.kind].height*.47,n.z)
  if(p.d<1.7)continue
  const bright=Math.exp(-Math.max(0,s.time-n.last)*2.45)
  const col=nodeColours[n.kind]
  light(p.x,p.y,Math.min(h*.48,p.k*defs[n.kind].r*1.46),col,.068+.32*bright)
 }
 for(let j=0;j<52;j++){
  let a=j*2.3999,r=5.2+4.6*Math.cos(j*54)
  let p=pos(r*Math.sin(a)+.19*Math.cos(t*.41+j),.42+(j*1.652+t*(.043+.081*(j%4)/4))%5.7,r*Math.cos(a))
  if(p.d<1||p.x<0||p.y<0||p.x>w||p.y>h)continue
  let b=Math.min(h*.046,p.k*(.028+.15*Math.sin(j*8.63)**4))
  if(b<2)continue
  c.globalAlpha=.52*Math.min(1,(p.d-1)*.8)
  let g=c.createRadialGradient(p.x,p.y,0,p.x,p.y,b)
  g.addColorStop(0,'#fff8ff00');g.addColorStop(.69,'#ff88cc09');g.addColorStop(.89,'#85f9ff37');g.addColorStop(1,'#fffdddac')
  c.fillStyle=g;c.beginPath();c.arc(p.x,p.y,b,0,TAU);c.fill()
  c.beginPath();c.arc(p.x,p.y,b*.77,3.68,4.67);c.strokeStyle='#fffbe6';c.lineCap='round';c.lineWidth=b*.14;c.stroke()
  c.globalAlpha=1
 }
 for(let i=particles.length-1;i>=0;i--){
  let q=particles[i],u=(t-q.t)/1.54
  if(u>=1){particles.splice(i,1);continue}
  let p=pos(q.n.x+q.dx*u*2,q.y+q.dy*u-u*u*.45,q.n.z+q.dz*u*2)
  if(p.d<.25)continue
  if(q.col==='#beff4f'){
   let f=Math.min(1,Math.max(0,(u-.14)/.66))**2
   p.x+=(w*.88-p.x)*f;p.y+=(h*.88-p.y)*f-h*.18*Math.sin(f*Math.PI)
   if(f===1)continue
  }
  let r=Math.min(8,p.k*.038)*(1-u)
  light(p.x,p.y,r*5,q.col,.93)
  c.fillStyle='#fff6cf';c.beginPath();c.arc(p.x,p.y,r,0,TAU);c.fill()
 }
 if(life>.32){
  for(let i=0;i<Math.round(52*life);i++){
   let a=i*2.4+.12*Math.sin(t*.43+i),r=4+3.8*Math.cos(i*4.8),p=pos(Math.sin(a)*r,1.18+.88*Math.sin(i+t*.76),Math.cos(a)*r)
   if(p.d>1)light(p.x,p.y,Math.min(22,p.k*.115),'#cbff74',.6+.32*Math.sin(i+t*2))
  }
 }
}
