import {surge} from './rhythm.ts'
import {T,TAU,group,mesh,curve,orb,ring,lathe,leaf,bake,perfusion} from './art'

// Local coordinates for the far bank. Keep the ground-level building circle
// free even at full growth and with the camera at the jump apex.
const mint=0x78ffda,peach=0xffb76b,ivory=0xffedb0,plum=0x642249
const sin=Math.sin,cos=Math.cos
const points=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n))
function vein(g,c,path,r,e=.15,steps=30){
 return curve(g,c,path,r,e,steps,8)
}

function forest(g){
 // Paired fiddleheads shelter three generations of smaller fronds.
 for(const side of [-1,1])for(let j=0;j<4;j++){
  const stem=group(g,side*(4.25+j*2.55),0,-.9+j*.46)
  const h=[8.9,5.8,10.4,7.1][j]*(side<0?1:.88)
  stem.scale.x=side
  stem.rotation.y=side*(j-1)*.13
  const path=points(32,u=>{
   const a=u*TAU*1.13-1.12,r=2.1*(1-u)+.16
   return [r*cos(a)-1.42,h+r*sin(a),.25*sin(a)]
  })
  path.unshift([0,0,0],[.53,h*.32,0],[.2,h*.59,0])
  const axis=vein(stem,0x1f8383,path,u=>.085+.48*(1-u)**1.3,.12,82).userData.path
  vein(stem,0xb3ffa4,path.map(([x,y,z])=>[x-.13,y,z+.17]),.045,.65,72)
  for(let k=0;k<20;k++){
   const u=.12+.032*k
   const p=axis.getPointAt(u),v=axis.getTangentAt(u),sign=k%2?-1:1
   const arm=group(stem,p.x,p.y,p.z);arm.rotation.z=Math.atan2(v.y,v.x)-Math.PI/2
   const len=2.22*(1-u)+.42
   leaf(arm,k%3?0x3ac098:0xa7dd73,0,0,0,len,.26*len,1.12,sign*1.22)
   orb(arm,mint,sign*.79*len,.43*len,.32*len,.081,.12,.078,.8,8)
  }
  const tip=path.at(-1)
  orb(stem,0xf6ff99,...tip,.31,.33,.31,.95,16)
 }
}
function basin(g){
 // Porous chimneys rise around a central gas outlet. Each crown is hollow.
 for(let k=-5;k<=5;k++){
  const x=k*2.14,h=1.8+5.84*sin(.78*k)**2+1.4*sin(4*k)**2
  const tube=group(g,x,-.22,-.86*cos(k*3))
  tube.rotation.z=.13*sin(3.95*k)
  const r=k===0?1.57:.77+.22*cos(k*2)
  tube.scale.set(r,1,r)
  lathe(tube,0x663277,0,0,0,[[1.58,0],[.84,h*.33],[.69,h*.64],[1,h-.3],[1.07,h],[.76,h],[.69,h-.6],[.01,h-1.2]],.14,36,.069)
  ring(tube,peach,0,h,0,.93,.138,.8)
  orb(tube,0x8cd9ff,0,h-.17,0,.81,.32,.81,.83,20)
  for(let j=0;j<6;j++){
   const a=TAU*j/6
   vein(tube,j%2?0xcc55a5:0x92539a,points(9,u=>{
    const b=a+u*.85,r=1.01+.27*cos(u*TAU)-.21*u
    return [r*cos(b),u*(h-.22),r*sin(b)]
   }),u=>.075+.16*(1-u),.26,18)
   orb(tube,0xffac69,.94*cos(a),h-.32,.94*sin(a),.13,.18,.13,.7,10)
  }
 }
}
function barrier(g){
 // Layers of interlocking scutes seal the outer wall.
 for(let j=0;j<3;j++)for(const side of [-1,1]){
  const rib=group(g,0,0,-1.65*j)
  const path=points(18,u=>[side*(2.7+4.45*j+2*sin(u*3.7)-u*2.15),u*(8.4+.82*j),.85*sin(u*4)])
  vein(rib,0xae335f,path,u=>.74-.42*u,.05,40)
  for(let k=0;k<10;k++){
   const [x,y,z]=path[k+5]
   const shield=group(rib,x,y,z)
   shield.rotation.z=-side*(.68+.4*sin(k*.46))
   orb(shield,k%2?0xd8739b:0x80335e,0,0,0,.78,1.74,.46,.14,18)
   orb(shield,0xffd8a0,0,.15,.46,.11,1.39,.083,.38,10)
   for(const sign of [-1,1])for(let l=0;l<3;l++)
    orb(shield,0xff9772,.34*sign,.47*(l-1),.43,.093,.19,.086,.6,9)
  }
 }
}

function amber(g){
 for(const side of [-1,1])for(let i=0;i<8;i++){
  const height=4.7+4.13*sin(i*1.35+side)**2
  const p=group(g,side*(3.9+i*1.1),-.2,-.6*cos(i*2.6))
  p.rotation.z=side*(.18+.15*sin(i*3.6))
  const radius=.56+.36*cos(i*3.15)**2
  lathe(p,i%2?0xdf7225:0xffad36,0,0,0,[[radius,0],[radius*.88,height*.7],[radius,height*.86],[0,height]],.35,6)
  for(let k=0;k<6;k++){
   const a=TAU*k/6
   const x=radius*sin(a),z=radius*cos(a)
   vein(p,ivory,[[x,0,z],[x*.88,height*.7,z*.88],[x,height*.86,z],[0,height,0]],.026,.8,12)
  }
 }
 for(let j=0;j<3;j++){
  const h=6.4+j
  vein(g,peach,[[-4,h,-1],[-2,h-.7,-.5],[0,h-.82,0],[2,h-.43,-.4],[5,h,-1]],u=>.065+.22*(2*u-1)**2,.38)
  const x=2.05*(j-1)
  vein(g,0xffac23,[[x,h-.54,0],[x,h-1.24,0],[x,h-1.71,0]],u=>.052+.13*(1-u)**3,.67)
  orb(g,0xffc44d,x,h-1.81,0,.24,.43,.24,.88)
 }
}
function delta(g){
 // Flared bowls feed a series of progressively lower basins.
 for(let i=-4;i<=4;i++){
  const p=group(g,i*2.62,0,.52*cos(i*4))
  const h=1.3+1.89*Math.abs(i)
  lathe(p,0x258f9d,0,0,0,[[1.01,0],[.54,h*.45],[.7,h*.68],[1.78,h-.2],[1.79,h],[1.52,h],[0,h-.61]],.18,40,.045)
  ring(p,mint,0,h,0,1.7,.102,.71)
  orb(p,0x55e5ed,0,h-.1,0,1.72,.19,1.72,.55,24)
  if(!i)continue
  const dir=-Math.sign(i)
  for(let j=0;j<7;j++){
   const z=.205*j-.615
   vein(p,j%2?0x63f5ff:0xa6fdee,points(10,u=>[dir*(1.46+u*.95),h+.09-1.98*u*u,z+.38]),.115,.56,14)
  }
 }
}
function cinders(g){
 for(const side of [-1,1])for(let j=0;j<4;j++){
  const h=3.5+4*sin(j*2.27+side)**2
  const p=group(g,side*(2.75+j*2.88),0,-.5*j)
  p.rotation.z=side*(.12+.15*sin(j*5))
  lathe(p,0x4b244a,0,0,0,[[1.9,0],[1.16,h*.56],[.75,h-.51],[1.14,h],[.78,h],[0,h-.83]],.01,28,.16)
  for(let i=0;i<8;i++){
   const a=i*TAU/8
   vein(p,i%2?0xff7137:0xb74942,points(12,u=>{
    const b=a+.14*sin(u*13+i),r=1.75-.9*u+.28*u**8
    return [cos(b)*r,h*u,sin(b)*r]
   }),u=>.025+.09*u,.78,16)
  }
  ring(p,0xff6431,0,h,0,.92,.17,.86)
  orb(p,0xffcc52,0,h,0,.83,.21,.83,.97,16)
 }
}
function choir(g){
 for(let j=-6;j<=6;j++){
  const h=4.7+3.55*cos(.74*j)**2
  const p=group(g,1.73*j,h,-.65*cos(j))
  vein(p,0x6547ab,[[0,8,0],[.47,4,0],[0,1,0],[0,.27,0]],.077,.13)
  lathe(p,j%2?0x8345ab:0xad3f99,0,0,0,[[.01,.61],[.43,.31],[.52,-.43],[.87,-.95],[.95,-1.11],[.78,-1.07],[.46,-.88],[0,-.74]],.31,32,.08)
  ring(p,0xf3acff,0,-1,0,.86,.086,.81)
  for(let i=-1;i<=1;i++){
   const x=i*.45,y=-1.77+.34*i*i
   vein(p,0xff9beb,[[x,-1,0],[x,y,0]],.034,.64,6)
   orb(p,i?mint:ivory,x,y,0,.126,.26,.126,.94,10)
  }
 }
}

function silk(g){
 // Braided suspension bridges meet at a suspended water sac.
 for(const side of [-1,1]){
  const root=group(g,side*8.7,0,-.4)
  lathe(root,0x658aca,0,0,0,[[1.94,0],[.71,6],[.9,8],[.26,11],[0,11.45]],.27,32,.14)
  for(let j=0;j<12;j++){
   const a=TAU*j/12
   vein(root,j%3?0xb8cfff:ivory,points(32,u=>[
    -side*8.65*u+.26*cos(a+u*17),
    10.7-.24*j-3.7*sin(u*2.24)+.3*sin(a+u*17)+u*1.23,
    .24*j-1.34+sin(a+u*21)*.34]),.049,.5,48)
  }
 }
 for(let j=-3;j<=3;j++){
  const x=j*1.82,y=3.87+.29*j*j
  vein(g,ivory,[[x,y,0],[x,y+2.56,0]],.035,.5,7)
  orb(g,0x7fcaff,x,y,0,.33,.66,.32,.67,16)
 }
}
function market(g){
 // Rows of marrow kiosks with fluted caps and strings of nutrient pearls.
 for(let j=-4;j<=4;j++){
  const y=4.22+2.1*sin(j*2.6)**2
  const p=group(g,j*2.76,0,-.52*cos(j*2))
  lathe(p,0xb35c63,0,0,0,[[.91,0],[.41,y*.4],[.52,y*.85],[.86,y]],.06,20,.1)
  lathe(p,j%2?0xf8699a:0xffb57a,0,y,0,[[0,-.19],[1.76,-.28],[1.83,-.17],[1.3,.35],[.49,.66],[.18,1.11],[0,1.24]],.27,40,.086)
  for(let k=0;k<9;k++){
   const a=k*.345
   orb(p,k%2?0xffd68d:0xff729d,1.58*cos(a),y-.44,1.58*sin(a),.17,.21,.17,.71,10)
  }
  if(j<4){
   const dy=4.22+2.1*sin((j+1)*2.6)**2-y
   const chain=points(12,u=>[2.76*u,y+dy*u-1.71-.75*sin(Math.PI*u),1.11])
   vein(p,plum,chain,.054,.18)
   chain.forEach(([x,b,z],k)=>orb(p,k%2?mint:ivory,x,b,z,.108,.14,.11,.78,8))
  }
 }
}
function reef(g){
 function branch(p,x,y,z,len,angle,depth){
  const a=group(p,x,y,z)
  a.rotation.z=angle
  vein(a,depth?0x348675:0x99c441,[[0,0,0],[.11*len,len*.45,0],[0,len,0]],u=>len*(.129-.052*u),.16,10)
  if(depth){
   branch(a,0,len,0,len*.68,.62,depth-1)
   branch(a,0,len,0,len*.76,-.53,depth-1)
  }else{
   orb(a,0xb4fb63,0,len,0,.22,.32,.23,.59,10)
   orb(a,0xfdffad,.033,len+.16,.133,.087,.119,.089,.87,8)
  }
 }
 for(const s of [-1,1])for(let k=0;k<4;k++)
  branch(g,s*(3.87+k*2.19),0,-.3*k,3+.84*sin(k*4+s),-.19*s,3)
}
function heart(g){
 // A suspended four-lobed pump held by muscular cords.
 const core=group(g,0,5.23,0)
 for(const side of [-1,1]){
  const lobe=group(core,side*1.07,0,0)
  lobe.rotation.z=-.43*side
  orb(lobe,side>0?0xe34269:0xdd4a56,0,0,0,1.84,3.12,1.58,.15,36)
  orb(lobe,0xb72e59,0,1.7,-.74,1.62,1.71,1.3,.09,24)
  for(let j=0;j<4;j++){
   const path=points(22,u=>{
    const a=.48+j*.58+.62*sin(u*3)
    return [1.89*cos(a)*sin(u*Math.PI),-3.06*cos(u*Math.PI),1.61*sin(a)*sin(u*Math.PI)]
   })
   vein(lobe,j===2?ivory:0xf68486,path,u=>.03+.09*u,j===2?.62:.26)
  }
  for(let j=0;j<3;j++){
   vein(g,j===1?0x4f507d:0xaa3752,[[side*(1+j),5.4+j,-.83],[side*4.7,6.2+j,-1],[side*7,2+j,-1],[side*11,3+2*j,-.86],[side*15,9,-2]],u=>.65-.23*sin(u*Math.PI),.08,40)
  }
 }
}

const builders=[null,forest,basin,barrier,amber,delta,cinders,choir,silk,market,reef,heart]
export function bankHeight(z,t,still,pulse){
 const drive=[0,z.hydration,z.pressure,z.lining,65,z.hydration,z.pressure,72,z.hydration,82,z.bloom,85][z.index]/100
 return .71+.41*drive+(still?0:.018*sin(t*1.3)-(z.index===11 ? .087*pulse : 0))
}
export function signature(root,id){
 if(!builders[id])return
 const body=group(root,0,0,-14.5)
 body.name='landmark-'+id
 // Low shelf closes the horizon beneath the structures.
 for(let k=-6;k<=6;k++)
  orb(body,k%2?0x883557:0x9f496b,2*k,-.22,.35,2.32,1.41+.41*cos(k*4),1.83,.04,14)
 builders[id](body)
 bake(body)
 return (t,z,still)=>{
  const pulse=still?0:perfusion.value
  body.scale.y=bankHeight(z,t,still,pulse)
  if(id===11)body.scale.x=1+.048*pulse
  return body.scale.y
 }
}

// Reuse the existing drifting-particle batch. The last 64 particles above
// the far bank describe the local process, with no extra draw submissions.
export function tracer(b,j,t,z,sy){
 const id=z.index
 const u=(t*(.23+.055*sin(j*7))+j*.618)%1
 const a=TAU*u,k=j%9-4,sign=j%2?1:-1
 const peak=surge(z),p=b.position
 const size=.058+.055*cos(j*2.47)**2
 let r=size*Math.max(0,sin(Math.PI*u)),stretch=1
 switch(id){
 case 1:
  p.set(sign*(3.4+j%12*.59)+.24*sin(a),8*(1-u*u),1.36+sin(j))
  stretch=1+u*1.52;r*=.19+z.hydration*.012
  break
 case 2:{
  const x=j%11-5,h=1.8+5.84*sin(.78*x)**2+1.4*sin(4*x)**2
  p.set(x*2.14+.26*sin(a+j)-h*sin(.13*sin(3.95*x)),h+u*4-.22,-.86*cos(x*3)+.5*cos(j))
  r*=.7+z.pressure*.026
  break
 }
 case 3:
  p.set(sign*(2.7+2*sin(3.7*u)-2.15*u),8.4*u,1.6)
  r*=z.lining*.015
  break
 case 4:
  p.set(k*.47,5.55+.33*cos(j)-5.3*u*u,.83*sin(j))
  stretch=1+2*u;r*=peak?1.35:.48
  break
 case 5:{
  const step=1+Math.floor(j/2)%4
  p.set(sign*(step*2.62-1.46-u*.95),1.56+step*1.89-1.98*u*u,1.02+.56*cos(j))
  break
 }
 case 6:{
  const n=Math.floor(j/2)%4,h=3.5+4*sin(n*2.27+sign)**2
  p.set(sign*(2.75+n*2.88-h*sin(.12+.15*sin(n*5))+.71*u*sin(j)),h+3.4*u,-n*.5+.5*cos(j))
  stretch=1.78;r*=.54+z.pressure*.012
  break
 }
 case 7:{
  const i=j%13-6,h=4.7+3.55*cos(.74*i)**2
  p.set(1.73*i+.42*sin(a+i),h-1.7-2.2*u,.85*cos(j))
  r*=1.42+.49*sin(3*t-i)
  break
 }
 case 8:
  p.set(sign*8.65*(1-u),10.7-.24*(j%12)-3.7*sin(u*2.24)+u*1.23+.27,1.73)
  r*=peak?1.41:.46
  break
 case 9:
  p.set(22*u-11,2.4+.57*cos(u*TAU*4)+.24*sin(j),1.5+sin(j))
  break
 case 10:
  p.set(sign*(4.5+j%8)+.68*sin(a+j),1+u*7,1.34*cos(j))
  r*=.23+z.bloom*.019
  break
 case 11:
  p.set(sign*(11-8*u),4.28+cos(u*TAU)+sin(j),.77*sin(j))
  r*=peak?1.74:.72
  break
 }
 p.y*=sy;p.z-=14.5
 b.scale.set(r,r*stretch,r)
}
