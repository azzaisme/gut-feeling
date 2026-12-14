import {T,group,v,orb,solid,curve,ring,bake,lathe,leaf,glow,face,TAU,glass,range,pick,rand,mesh,shade,texture,rgb,ghostMat,clock} from './art'
import {defs,status,colours} from './sim'
const petal=0xffaa8e,rose=0xd76484,porcelain=0xffdab0,gold=0xf7ad49,pink=0xf08e9c,berry=0x922b65
const palette={digester:[0xffc23f,0xff8720],collector:[0xffae3a,0xe37430],colony:[0x55ffe4,0x17aab1],fermenter:[0xea80ff,0x9145e9],vent:[0x8dd5ff,0x6298dd]}
function root(g,k,r){
 const [light,dark]=palette[k]
 let stem=group(g);stem.scale.setScalar(r)
 lathe(stem,berry,0,0,0,[[.1,-.06],[.86,-.04],[.97,.03],[.92,.17],[.82,.28],[.73,.46],[.03,.48]])
 for(let j=0;j<10;j++){
  let a=group(stem);a.rotation.y=j*TAU/10
  let p=orb(a,j%2?rose:0xe67886,0,.175,.78,.268,.187,.317,.04);p.rotation.x=.47
  orb(a,petal,.02,.27,.78,.19,.086,.26,.04).rotation.x=.49
  orb(a,light,0,.26,.98,.052,.045,.057,.88,10)
  let t=group(a);t.rotation.y=.316
  curve(t,pink,[[0,.04,1.13],[0,.15,.94],[0,.31,.828],[0,.5,.66]],u=>.014+Math.sin(u*2.4)*.079,.06,9)
 }
 ring(stem,rose,0,.37,0,.81,.118);ring(stem,porcelain,0,.39,0,.853,.053)
 ring(stem,dark,0,.46,0,.79,.067);ring(stem,light,0,.476,0,.806,.038,.98)
}
function soup(g,y,r,high,c1,c2,amount=32){
 let a=group(g,0,y,0)
 // liquid with a flat meniscus and rounded underside
 const pts=[[0,-high],[r*.58,-high*.91],[r*.83,-high*.74],[r*.933,-high*.54],[r,-high*.23],[r,0],[r*.97,.038],[r*.9,.009],[.002,.009]]
 lathe(a,c2,0,0,0,pts,.63,44)
 orb(a,c1,0,.011,0,r*.995,.048,r*.995,.82,38)
 ring(a,0xfff5bc,0,.019,0,r*.98,.018,.91)
 for(let i=0;i<amount;i++){
  let u=rand()*TAU,t=range(.03,.9),rr=r*(1-.24*t*t),sz=range(.018,.094)*r
  let q=orb(a,i%3?c1:0xfff0aa,Math.sin(u)*rr,-high*t,Math.cos(u)*rr,sz,sz,sz,.95,10)
  if(i%4===0)orb(a,c1,range(-.52,.52)*r,.042,range(-.52,.52)*r,sz,sz,sz,1,9)
 }
}
function digester(g){
 root(g,'digester',1.61)
 const a=group(g,0,1.87,0)
 orb(a,glass(0xffd696,.105),0,0,0,1.46,1.57,1.46,0,52)
 soup(g,2.071,1.351,1.63,0xffd839,0xfa7604,58)
 for(let i=0;i<8;i++){
  let q=group(g);q.rotation.y=(i+.5)*TAU/8
  curve(q,petal,[[0,.47,1.33],[0,.91,1.24],[0,1.8,1.459],[0,2.51,1.318],[0,3.067,.94],[0,3.389,.431],[0,3.49,.31]],t=>.048+.147*Math.pow(Math.abs(2*t-1),4),.08,25,9)
  curve(q,porcelain,[[0,.76,1.335],[0,1.2,1.395],[0,1.77,1.51],[0,2.53,1.364],[0,3.12,.96],[0,3.43,.476]],.017,.37,21,6)
  curve(q,rose,[[-.541,.59,1.15],[-.22,.83,1.18],[0,1.17,1.32],[.22,.83,1.18],[.541,.59,1.15]],t=>.045+.05*Math.sin(Math.PI*t),.02,14)
  orb(q,0xffdd65,0,.82,1.34,.083,.103,.08,.95)
  orb(q,rose,0,3.337,.419,.173,.132,.26).rotation.x=.46
 }
 lathe(g,petal,0,3.24,0,[[.68,0],[.54,.12],[.32,.22],[.27,.33],[.27,.43],[.12,.45],[0,.42]],.1,48,.06)
 ring(g,porcelain,0,3.39,0,.488,.05);ring(g,rose,0,3.68,0,.279,.081)
 ring(g,0xffde54,0,3.731,0,.242,.042,1)
 orb(g,0xffcb58,0,3.7,0,.25,.094,.25,1)
}
function colony(g){
 root(g,'colony',1.27)
 orb(g,glass(0x95fff3,.105),0,1.276,0,1.142,1.246,1.142,0,42)
 soup(g,1.025,1.056,.719,0x68ffed,0x16bdb9,26)
 for(let i=0;i<7;i++){
  let a=group(g);a.rotation.y=(i+.5)*TAU/7
  orb(a,petal,0,.61,.966,.197,.371,.158).rotation.x=.294
  orb(a,0x65ffe5,0,.716,1.112,.072,.11,.049,.92)
 }
 for(let [x,y,z,r,c] of [[-.535,1.33,.3,.277,0xffcb5c],[.54,1.341,.18,.31,0xa6ea66],[0,1.54,.339,.425,0x58fadd]]){
  let p=group(g,x,y,z);p.rotation.z=-x*.49
  orb(p,c,0,0,0,r,r*1.2,r,.23,22);face(p,0,.065,r*.99,r)
  for(let a of [-1,1])orb(p,c,r*.91*a,-.09,0,r*.29,r*.17,r*.22,.19).rotation.z=a*.56
  leaf(p,0xa1f36a,0,r*1.09,0,r*.52,r*.17,.73,1.32)
 }
 for(let i=0;i<5;i++)leaf(g,i%2?0x6eeac7:0xabed6a,0,2.415,0,.425,.172,.63+i*.11,i*TAU/5)
 ring(g,rose,0,2.46,0,.323,.066)
}
function collector(g){
 root(g,'collector',1.06)
 let pts=[[.7,.42],[.76,.62],[.69,1.045],[.398,1.385],[.384,1.63],[.45,1.85],[.75,2.21],[1.015,2.43],[1.06,2.55],[1,2.61],[.902,2.536],[.68,2.34],[.25,1.89],[.01,1.8]]
 lathe(g,petal,0,0,0,pts,0,64,.044)
 for(let i=0;i<10;i++){
  let a=group(g);a.rotation.y=i*TAU/10
  curve(a,porcelain,[[0,.56,.718],[0,1,.712],[0,1.58,.39],[0,1.95,.54],[0,2.3,.885],[0,2.5,1.052]],t=>.035+t*t*.055)
  orb(a,0xf99032,0,.817,.662,.21,.393,.17,.52)
 }
 ring(g,porcelain,0,2.51,0,1.04,.116)
 ring(g,0xffbe46,0,2.556,0,.959,.079,.92)
 orb(g,0xffdb52,0,2.496,0,.941,.058,.94,1)
}
function fermenter(g){
 root(g,'fermenter',1.22)
 orb(g,0x642692,0,1.17,0,1.08,.84,1.08,.47,30)
 for(let i=0;i<12;i++){
  let a=group(g);a.rotation.y=i*TAU/12
  orb(a,glass(0xe894ff,.25),0,1.189,.823,.33,.797,.373,0,22)
  orb(a,i%2?0xbf4cec:0x992de3,0,1.14,.808,.276,.609,.316,.44,18)
  orb(a,0xff96fc,0,1.29,1.102,.066,.079,.049,.98)
  orb(a,0xdd72ff,.073,1.024,1.103,.13,.117,.095,.8)
  orb(a,0xf998b8,0,1.864,.658,.184,.237,.342).rotation.x=.45
 }
 ring(g,petal,0,1.937,0,.642,.113);ring(g,0xff93fa,0,2.046,0,.605,.046,.86)
 for(let i=0;i<16;i++){
  let a=group(g);a.rotation.y=i*2.4
  let d=range(.08,.52);orb(a,i%3?0xc559fa:0xff99fc,0,2.09,d,.127,.61-d*.65,.14,.39).rotation.x=d*1.6
 }
}
function vent(g){
 root(g,'vent',.86)
 for(let i=0;i<3;i++){
  let q=group(g);q.rotation.y=i*TAU/3
  let a=group(q,0,.42,.115);a.rotation.x=.25
  a.scale.setScalar(i===1?1:.78)
  lathe(a,i===1?0xffdfbb:petal,0,0,0,[[.28,0],[.19,.76],[.212,1.45],[.264,1.83],[.504,2.17],[.59,2.25],[.53,2.33],[.427,2.26],[.01,1.82]],0,48,.068)
  ring(a,0x7aedff,0,2.27,0,.56,.065,.67)
  orb(a,0x5687ab,0,2.18,0,.447,.07,.447,.47)
  for(let j=0;j<3;j++)ring(a,rose,0,.56+j*.19,0,.215,.041)
 }
}
// Each advanced species grows around the same wet basal collar.
for(const [k,d] of Object.entries(defs))if(d.tint)palette[k]=[d.tint,berry]
function organ(g,k){
 const d=defs[k],c=d.tint,h=d.height, guild=['protein','fibre'].includes(k)
 root(g,k,1.08)
 ring(g,c,0,.57,0,.91,.126,.44)
 if(guild){
  for(let i=0;i<5;i++){
   let b=group(g);b.rotation.y=i*TAU/5
   let a=group(b,0,.97,.57);orb(a,c,0,0,0,.387,.57,.39,.26);face(a,0,.04,.37,.38)
   for(let j of [-1,1])leaf(a,k==='fibre'?0xfafa81:0xff7686,.12*j,.49,0,.4,.15,.44,j*.41)
  }
  orb(g,glass(c,.22),0,1.38,0,.68,.8,.68)
  soup(g,1.52,.61,.76,c,c)
 }else if(k==='drain'){
  for(let i=0;i<6;i++)ring(g,i%2?c:rose,0,.56+i*.19,0,.45+i*.093,.113,.16)
  orb(g,berry,0,1.31,0,.81,.11,.81)
 }else{
  const R=k==='vault'?.99:k==='beacon'?.49:k==='pump'?.62:.8
  orb(g,glass(c,.19),0,h*.53,0,R,h*.445,R,0,40)
  soup(g,h*.59,R*.951,h*.44,c,k==='pump'?0x2479ed:c)
  let count={mixer:3,press:4,splitter:2,beacon:6,vault:8,gland:7,pump:5}[k]
  for(let j=0;j<count;j++){
   let a=group(g);a.rotation.y=TAU*j/count
   curve(a,j%2?c:porcelain,[[0,.46,.76],[.22,h*.39,R],[0,h*.685,R*.95],[-.15,h*.85,R*.54]],u=>.044+.044*Math.sin(u*3),.19,16)
   if(k==='gland'||k==='splitter')orb(a,c,0,h*.78,.57,.27,.42,.31,.37).rotation.x=.38
   if(k==='pump'||k==='press')leaf(a,c,0,h*.82,.33,.71,.18,.58,.42)
  }
  ring(g,porcelain,0,h*.84,0,R*.65,.075)
  if(k==='beacon')for(let j=0;j<3;j++)ring(g,c,0,h*(.74+j*.083),0,.85-.19*j,.045,1)
  orb(g,c,0,h*.91,0,.31,.31,.31,.9)
 }
}
export const generators={collector,digester,fermenter,colony,vent}
export function machine(kind){
 let a=group(null);if(defs[kind].tint)organ(a,kind);else generators[kind](a);return bake(a)
}
export function biomass(){
 let a=group(null)
 for(let j=0;j<8;j++)leaf(a,[0x9bd836,0x4bd695,0x298574][j%3],0,.01,0,.76,.193,range(.76,1.39),j*TAU/8)
 for(let j=0;j<5;j++){
  let b=group(a);b.rotation.y=j*TAU/5
  orb(b,j%2?0xb8f341:0x88eb35,0,.422,.284,.197,.338,.198,.29,18).rotation.x=.445
  orb(b,0xe2ff87,0,.512,.47,.048,.057,.033,.84,10)
 }
 orb(a,0xcaff40,0,.839,0,.269,.349,.268,.64,26)
 leaf(a,0x8fff72,.01,1.058,0,.398,.133,.955,1.466)
 leaf(a,0xb0ff39,0,1.053,0,.311,.108,.773,-1.717)
 return bake(a)
}
export function organism(scene,n,template){
 const g=group(scene,n.x,0,n.z),art=template.clone(),kind=n.kind,d=defs[kind],c=palette[kind][0]
 g.add(art)
 shade(g,0,0,d.r*3.5,d.r*3.2,.97);shade(g,-d.r*.6,d.r*.68,d.r*4,d.r*3,.41)
 let lamp=glow(g,0,.78,d.r*.81,c,d.r*3.2,.32)
 if(kind==='digester'){
  glow(g,0,1.32,1.41,0xff990e,3.7,.36)
  glow(g,-.29,.983,1.476,0xffbc25,2.6,.47)
 }
 let fx=group(g),h=d.height
 let top=glow(g,0,h-.11,0,c,d.r*2,.41)
 let sprites=[]
 if(['digester','collector','vent','fermenter'].includes(kind)){
  for(let i=0;i<(kind==='digester'?23:11);i++){
   let r=range(.029,.136),part=group(g)
   orb(part,glass(kind==='vent'?0xb5f5ff:c,.31),0,0,0,r,r,r,0,12)
   orb(part,0xfffada,-r*.34,r*.6,r*.69,r*.221,r*.18,r*.15,1,7)
   bake(part);sprites.push(part)
  }
 }
 let flowers=group(g)
 for(let j=0;j<6;j++){let a=group(flowers);a.rotation.y=j*TAU/6
   leaf(a,0x89f498,0,.146,d.r*.85,.73,.176,1.12,.2)
   leaf(a,0xc4fd71,0,.292,d.r*.91,.5,.183,.68,-.39)
 }
 bake(flowers)
 return {g,art,anim(t,s){
  let age=s.time-n.born,fired=s.time-n.last,working=status(n)==='Working',k=Math.min(1,Math.max(.01,age/.77))
  g.scale.setScalar(k===1?1:1-Math.pow(1-k,3)+.109*Math.sin(k*3.14159))
  art.scale.y=1+(working?.011:.003)*Math.sin(t*2.44+n.id)+.038*Math.exp(-fired*4)*Math.sin(fired*14)
  lamp.material.opacity=(working?.33:.14)+.13*Math.sin(t*2+n.id)+.29*Math.exp(-fired*6)
  top.material.opacity=working?.36+.08*Math.sin(2*t):.16
  flowers.visible=s.up;flowers.scale.setScalar(Math.min(1,.05+(s.time-s.speedTime)*.9))
  for(let i=0;i<sprites.length;i++){
   let m=sprites[i],f=(t*(.26+i%4*.045)+i*.427)%1,r=.54+.32*Math.sin(i*17)
   m.visible=working||fired<.85
   m.scale.setScalar(.05+Math.sin(f*Math.PI))
   m.position.set(Math.cos(i*2.4+t*.23)*r,h-.19+f*1.4,Math.sin(i*2.4+t*.23)*r)
   if(kind==='collector')m.position.y=h-.2+(1-f)*1.68
   if(kind==='digester'&&i<17)m.position.y=2.063+f*1.191
  }
 }}
}
export function tube(scene,a,b,l){
 let g=group(scene),col=colours[l.key],A=v(a.x,defs[a.kind].height*.38,a.z),B=v(b.x,defs[b.kind].height*.4,b.z)
 let dir=B.clone().sub(A);dir.y=0;dir.normalize()
 A.addScaledVector(dir,defs[a.kind].r*.754);B.addScaledVector(dir,-defs[b.kind].r*.758)
 let span=A.distanceTo(B),mid=A.clone().lerp(B,.5)
 mid.y+=Math.min(1.08,span*.29)
 let pts=[A,A.clone().lerp(mid,.34).setY(A.y+.09),mid,mid.clone().lerp(B,.34).setY(B.y+.097),B]
 const pipe=curve(g,glass(col,.26),pts,.167,0,52,14),path=pipe.userData.path
 curve(g,glass(0xfff0dc,.069),pts,.132,0,52,12)
 for(let [pt,side] of [[A,1],[B,-1]]){
  let q=group(g,pt.x,pt.y,pt.z);q.quaternion.setFromUnitVectors(v(0,1,0),dir.clone().multiplyScalar(side))
  lathe(q,rose,0,0,0,[[.34,-.22],[.338,.03],[.3,.14],[.24,.25],[.22,.31],[.135,.32]],0,24)
  ring(q,petal,0,.18,0,.263,.064);ring(q,porcelain,0,.266,0,.21,.037);ring(q,col,0,.308,0,.196,.033,.98)
 }
 for(let j=1;j<=3;j++){
  let t=j/4,pt=path.getPointAt(t),a=ring(g,petal,pt.x,pt.y,pt.z,.167,.013)
  a.quaternion.setFromUnitVectors(v(0,0,1),path.getTangentAt(t))
 }
 bake(g)
 const pulse=group(g)
 for(let j=0;j<7;j++)orb(pulse,j%3?col:0xffefad,0,0,0,j%3?.068:.112,undefined,undefined,.89,10)
 const flash=glow(pulse,0,0,0,col,.97,.63)
 return {g,anim(t,s){
   let elapsed=s.time-l.last,live=elapsed<2.65
   pulse.visible=live;let f=elapsed/2.69
   if(!live)return
   for(let j=0;j<7;j++){let x=(f+j*.157)%1,o=pulse.children[j];o.position.copy(path.getPointAt(x));o.scale.setScalar((j%3?.068:.11)*Math.min(1,Math.sin(x*Math.PI)*4))}
   flash.position.copy(pulse.children[0].position)
 }}
}
