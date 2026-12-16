import {membranePath,membraneSkin,membraneState} from './belts'
import {pigment} from './specimens'
import {motionOf,active,rush} from './reflex'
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
  // Keep the trumpet rims inside the walk clearance even at jump height.
  let a=group(q,0,.42,.115);a.rotation.x=.105
  a.scale.setScalar(i===1?1:.78);a.scale.x*=.88;a.scale.z*=.88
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
 // Fittings read as valves, branching polyps, or miniature neural trees at a distance.
 if(d.fixed){
  root(g,k,.52)
  lathe(g,rose,0,0,0,[[.38,.2],[.27,.45],[.29,.73],[.56,.92],[.51,1.02],[.37,.92],[.14,.65]],.11,24,.055)
  ring(g,porcelain,0,.87,0,.46,.061)
  ring(g,c,0,1,0,.49,.081,.81)
  orb(g,berry,0,.8,0,.36,.08,.36)
  for(let j=0;j<8;j++){
   let a=group(g);a.rotation.y=TAU*j/8
   let p=orb(a,c,0,1.04,.42,.108,.17,.11,.46);p.rotation.x=.62
  }
  return
 }
 if(d.controls){
  root(g,k,.83)
  for(let j=0;j<d.controls;j++){
   let a=group(g);a.rotation.y=j*TAU/d.controls
   let l=j%2?1.56:1.93
   curve(a,c,[[0,.39,.28],[.18,.86,.57],[0,l-.31,.88],[0,l,.77]],u=>.105-.057*u,.34,18)
   orb(a,porcelain,0,l,.77,.147,.19,.147,.4)
   orb(a,c,0,l+.08,.86,.084,.097,.11,.96)
  }
  lathe(g,berry,0,0,0,[[.4,.2],[.29,.83],[.14,1.33],[.55,1.66]],.13,24,.09)
  for(let j=0;j<3;j++)ring(g,j%2?c:petal,0,.73+j*.29,0,.35,.069,.56)
  orb(g,glass(c,.31),0,1.94,0,.81,.72,.81,0,28)
  for(let j=0;j<14;j++){
   let a=j*2.399,r=.46*Math.sin(j*Math.PI/14)
   orb(g,j%3?c:petal,r*Math.sin(a),1.94+.06*(j-7),r*Math.cos(a),.254,.23,.26,.43,16)
  }
  face(g,0,1.92,.71,.52)
  return
 }
 if(d.pass&&!d.storage){
  root(g,k,.67)
  lathe(g,rose,0,0,0,[[.52,.22],[.32,.8],[.43,1.15],[.21,1.46]],.12,22,.068)
  for(let j=0;j<3;j++)ring(g,j%2?porcelain:c,0,.41+.16*j,0,.43-.03*j,.067,.28)
  if(k==='valve'){
   orb(g,glass(c,.3),0,1.36,0,.57,.58,.57,0,26)
   let wheel=group(g,0,1.39,.42)
   ring(wheel,c,0,0,0,.54,.076,.56).rotation.x=0
   for(let j=0;j<6;j++){
    let a=group(wheel);a.rotation.z=TAU*j/6
    orb(a,porcelain,0,.28,0,.054,.31,.072,.28)
    orb(a,petal,0,.55,0,.112,.112,.111,.14)
   }
   orb(wheel,c,0,0,.09,.18,.18,.18,.9)
  }else{
   const count=k==='relay'?1:k==='merger'?3:2
   for(let j=0;j<count;j++){
    let x=(j-(count-1)/2)*(count===3?.52:.88),y=1.7+(k==='splitter'&&j?.26:0)
    curve(g,c,[[0,.77,0],[x*.47,1.11,.02],[x,1.43,.03],[x,y,.02]],u=>.21+.06*Math.sin(7*u),.21,18,12)
    ring(g,porcelain,x,y,0,.231,.07,.24)
    orb(g,glass(c,.38),x,y+.05,0,.26,.33,.26,0,20)
    orb(g,c,x,y+.12,0,.145,.17,.145,.86)
   }
  }
  return
 }
 if(d.storage){
  root(g,k,.77)
  lathe(g,glass(c,.31),0,0,0,[[.35,.27],[.61,.56],[.63,1.47],[.49,1.72],[.18,1.87],[0,1.95]],0,32,.024)
  for(let j=0;j<6;j++){
   let a=group(g);a.rotation.y=TAU*j/6
   curve(a,petal,[[0,.31,.44],[0,.69,.65],[0,1.36,.64],[.09,1.72,.49],[0,1.88,.26]],.049,.16,18)
  }
  for(let y of [.45,1.61,1.78])ring(g,porcelain,0,y,0,y>1.7?.43:.57,.073,.17)
  if(k==='vault')for(let j=0;j<3;j++)ring(g,c,0,.76+j*.26,0,.63,.027,.69)
  orb(g,c,0,1.93,0,.23,.14,.23,.66)
  return
 }
 if(d.defence){
  root(g,k,1)
  orb(g,c,0,1.16,0,.86,.84,.86,.23,26)
  for(let j=0;j<12;j++){
   let a=group(g,0,1.16,0);a.rotation.y=j*TAU/12
   orb(a,porcelain,0,.56,.57,.24,.45,.26,.23).rotation.x=.54
   orb(a,c,0,.9,.8,.105,.1,.12,.81)
  }
  face(g,0,1.19,.82,.77)
  return
 }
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
  let count={mixer:3,press:4,splitter:2,beacon:6,vault:8,gland:7,pump:5}[d.skin]||3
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
// Independent moving parts sit inside the housing, leaving ports fixed.
function mechanism(art,kind){
 if(!Object.hasOwn(generators,kind))return
 const rotor=group(art)
 const [height,radius,count]={
  collector:[2.59,.78,9],digester:[2.59,.79,4],colony:[1.57,.67,5],
  fermenter:[2.13,.67,6],vent:[1.65,.61,3]
 }[kind]
 for(let j=0;j<count;j++){
  const arm=group(rotor);arm.rotation.y=j*TAU/count
  if(kind==='collector'){
   curve(arm,porcelain,[[0,0,.19],[.12,.075,.5],[.08,.04,radius]],u=>.022+.048*Math.sin(Math.PI*u),.12,10)
   orb(arm,gold,.08,.05,radius,.06,.08,.06,.58,9)
  }else if(kind==='digester'){
   curve(arm,rose,[[0,.53,0],[.19,.21,.42],[0,0,radius],[-.19,-.48,.63]],.053,.08,18)
   orb(arm,porcelain,0,0,radius,.11,.23,.078,.27,12).rotation.z=-.45
  }else if(kind==='colony'){
   orb(arm,0x168783,0,0,radius,.155,.12,.185,.18,12)
   orb(arm,0x9dfff6,0,.037,radius+.1,.11,.085,.105,.73,10)
  }else if(kind==='fermenter'){
   orb(arm,0xe88bff,0,0,radius,.087,.16,.12,.38,10).rotation.x=.5
   orb(arm,porcelain,0,.14,radius+.07,.044,.05,.05,.81,8)
  }else{
   curve(arm,0x8feeff,[[0,-.32,.49],[.23,-.16,radius],[.31,.04,.5]],.035,.62,16)
  }
 }
 bake(rotor)
 return (work,drive)=>{
  rotor.rotation.y=work*(kind==='collector'?-.38:.62)
  rotor.position.y=height+drive*.12*Math.sin(work*3)
  rotor.scale.setScalar(1+drive*.065*Math.sin(work*4))
 }
}
export function organism(scene,n,template){
 const g=group(scene,n.x,0,n.z),art=template.clone(),kind=n.kind,d=defs[kind],c=palette[kind][0]
 // The template owns the baked buffers shared by all siblings and the tool.
 art.traverse(o=>{if(o.isMesh)o.userData.sharedGeometry=true})
 art.rotation.y=n.yaw||0;if(d.pass||d.fixed)art.scale.setScalar(1);g.add(art)
 shade(g,0,0,d.r*3.5,d.r*3.2,.97);shade(g,-d.r*.6,d.r*.68,d.r*4,d.r*3,.41)
 let lamp=glow(g,0,.78,d.r*.81,c,d.r*3.2,.32)
 if(kind==='digester'){
  glow(g,0,1.32,1.41,0xff990e,3.7,.36)
  glow(g,-.29,.983,1.476,0xffbc25,2.6,.47)
 }
 let fx=group(g),h=d.height
 const fill=group(g,0,.41,0)
 if(d.storage){
  const hue=colours[n.key]
  lathe(fill,hue,0,0,0,[[.33,0],[.49,.09],[.515,.91],[.482,1],[0,1.01]],.36,28)
  ring(fill,0xfffbd2,0,1,0,.45,.028,.87)
  for(let j=0;j<15;j++)orb(fill,hue,.35*Math.sin(j*2.4),1,.35*Math.cos(j*2.4),.084,.06+(j%3)*.021,.084,.58,8)
  bake(fill)
 }
 const crown=group(g,0,h+.08,0)
 if(d.controls||kind==='beacon'){
  for(let i=0;i<5;i++){
   let a=group(crown);a.rotation.y=i*TAU/5
   orb(a,0xb1ffef,0,0,.56,.085,.083,.083,.94)
  }
  bake(crown)
 }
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
 // A sprung intake valve rides the actual rate of work.
 const moveCore=mechanism(art,kind)
 const valve=group(g)
 if(['digester','vent','fermenter','collector'].includes(kind)){
  const radius={digester:.45,vent:.32,fermenter:.38,collector:.58}[kind]
  for(let j=0;j<8;j++){
   let arm=group(valve);arm.rotation.y=j*TAU/8
   let lip=orb(arm,j%2?rose:petal,0,0,radius,.155,.13,.21,.12,12)
   lip.rotation.x=.4
   orb(arm,c,0,.087,radius+.075,.066,.047,.077,.8,9)
  }
  bake(valve)
 }
 let flowers=group(g)
 for(let j=0;j<6;j++){let a=group(flowers);a.rotation.y=j*TAU/6
   leaf(a,0x89f498,0,.146,d.r*.85,.73,.176,1.12,.2)
   leaf(a,0xc4fd71,0,.292,d.r*.91,.5,.183,.68,-.39)
 }
 bake(flowers)
 const halo=d.yield?[0,1].map(i=>glow(g,0,d.height,0,0xffffff,1.24,.74)):[]
 return {g,art,anim(t,s,acc=0){
  halo.forEach((h,i)=>{
   const trait=n.traits?.[i]
   h.visible=trait!==undefined
   if(h.visible){
    const a=t*1.4+i*Math.PI
    h.material.color.setHex(pigment[trait])
    h.position.set(.59*Math.cos(a),d.height+.13*Math.sin(2*a),.59*Math.sin(a))
   }
  })
  let age=s.time+acc-n.born,fired=s.time+acc-n.last,working=status(n)==='Working',k=Math.min(1,Math.max(.01,age/Math.max(.1,n.ready-n.born)))
  g.scale.setScalar(k===1?1:1-Math.pow(1-k,3)+.109*Math.sin(k*3.14159))
  art.scale.y=1+(working?.011:.003)*Math.sin(t*2.44+n.id)+.038*Math.exp(-fired*4)*Math.sin(fired*14)
  lamp.material.opacity=(working?.33:.14)+.13*Math.sin(t*2+n.id)+.29*Math.exp(-fired*6)
  top.material.opacity=working?.36+.08*Math.sin(2*t):.16
  if(d.storage){
   fill.visible=n.inv[n.key]>.001
   fill.scale.y=.04+1.48*n.inv[n.key]/(n.capacity||d.storage)+.014*Math.sin(t*2)
   fill.rotation.y=t*.21
  }
  if(d.controls||kind==='beacon'){
   crown.rotation.y=t*(kind==='beacon'?1+n.charge*.012:1)
   crown.position.y=h+.04+.085*Math.cos(t*2)
   crown.scale.setScalar(kind==='beacon'?.22+.78*n.charge/100:n.rules.length?1:.44)
  }
  if(d.yield||d.defence)art.scale.y*=.82+.0021*n.pop
  art.scale.x=art.scale.z=d.yield||d.defence?.82+.0021*n.pop:1
  // Collectors export directly, so their production counter stays at zero.
  const volume=kind==='collector'?s.links.reduce((sum,l)=>l.from===n.id?sum+l.count:sum,0):n.made
  const work=motionOf(n,t,volume),drive=n.paused?0:Math.max(work.drive,working&&n.rate>0?.32:0)
  moveCore?.(work.value,drive)
  const beat=work.value*4.5+t*2.35+n.id*2.4
  const wave=Math.sin(beat),compression=drive*(.035*wave-.048*Math.cos(beat*2))
  const ageVisual=Math.max(0,age)
  const emerge=ageVisual<2?Math.sin(ageVisual*9)*Math.exp(-ageVisual*2.4):0
  art.scale.y*=1+compression+.19*emerge
  art.scale.x*=1-compression*.52-.095*emerge;art.scale.z=art.scale.x
  art.rotation.z=.032*drive*Math.sin(beat-.5)+emerge*.092
  if(n.paused||n.integrity<20)art.scale.y*=.67
  valve.position.y=h*art.scale.y-.15+.08*drive*wave
  valve.scale.setScalar(.9+.24*drive*Math.cos(beat-.7))
  valve.rotation.y=.22*Math.sin(beat)+work.value*.25
  if(active(s)){
   top.material.color.setHex(rush(s)?0xff982e:0x67ffbc)
   top.material.opacity=.48+.26*Math.cos(t*6-Math.hypot(n.x,n.z)*.8)
  }else top.material.color.setHex(c)
  flowers.visible=s.up&&!d.fixed&&!d.pass;flowers.scale.setScalar(Math.min(1,.05+(s.time-s.speedTime)*.9))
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
// A living belt grows four or five little feet instead of hovering like a hose.
function rootBelt(g,path,span,raised,col){
 const count=Math.max(2,Math.min(8,Math.ceil(span/.94)))
 const foot=raised?0x853951:0x963b57,filament=0xd77e83,tip=0xeaa39a
 for(let j=0;j<count;j++){
  const t=.16+j*.68/Math.max(1,count-1)
  const p=path.getPointAt(t),tangent=path.getTangentAt(t)
  if(raised&&p.y>1.3&&j!==1&&j!==count-2)continue
  const node=group(g,p.x,.014,p.z)
  node.rotation.y=Math.atan2(tangent.x,tangent.z)
  const spread=raised?.49:.46,top=Math.max(.12,p.y-.13)
  orb(node,foot,0,.059,0,.31,.068,.37,.015,12)
  curve(node,foot,[[0,.03,-.10],[-.055,top*.53,0],[0,top+.03,.03]],u=>.035+.105*Math.sin(.47+u*1.94),.03,8,7)
  for(const side of [-1,1]){
   const skew=(j%2===0?.10:-.06)*side
   curve(node,filament,[[0,top+.035,.02],[side*.17,top*.51,skew],[side*spread,.045,skew+.15],[side*(spread+.10),.019,skew+.29]],u=>.015+(1-u)*.063,.035,10,6)
   orb(node,tip,side*.29,.077,skew+.09,.086,.043,.122,.018,9).rotation.y=side*.60
   if(!raised&&j%2===0)orb(node,col,side*.185,.102,skew-.09,.048,.034,.051,.35,8)
  }
 }
}

function flowMarkings(parent,path,color,span){
 const pts=[],p=v(),forward=v(),across=v(),count=Math.min(10,Math.max(2,Math.floor(span/.58)))
 for(let i=0;i<count;i++){
  const t=.17+.66*(i+.5)/count
  path.getPointAt(t,p);p.y+=.17
  path.getTangentAt(t,forward);forward.y=0;forward.normalize()
  across.set(-forward.z,0,forward.x)
  // Broad, shallow arrowheads sit inside the trough only in the survey view.
  for(const [along,side] of [[.133,0],[-.12,.103],[-.07,0],[.133,0],[-.07,0],[-.12,-.103]]){
   pts.push(p.x+forward.x*along+across.x*side,p.y,p.z+forward.z*along+across.z*side)
  }
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 const hint=mesh(parent,geo,new T.MeshBasicMaterial({color,side:T.DoubleSide,transparent:true,depthWrite:false}))
 hint.userData.done=true;hint.renderOrder=2
 return hint
}

export function tube(scene,a,b,l,lane=0){
 const g=group(scene),col=colours[l.key]
 const {A,B,dir,path,span}=membranePath(a,b,l.raised,lane)
 // Keep this in a separate unbaked subtree: its vertex shader needs each ring centre.
 const skin=group(null)
 const uniforms=membraneSkin(skin,path,span,col)
 const couplings=[]
 for(const [pt,side] of [[A,1],[B,-1]]){
  const q=group(g,pt.x,pt.y,pt.z)
  q.quaternion.setFromUnitVectors(v(0,1,0),dir.clone().multiplyScalar(side))
  lathe(q,berry,0,0,0,[[.34,-.22],[.34,-.06],[.29,.09],[.245,.17],[.205,.27],[.165,.32]],.02,24)
  ring(q,rose,0,.12,0,.261,.055)
  ring(q,petal,0,.246,0,.212,.033)
  ring(q,col,0,.305,0,.191,.022,.64)
  bake(q);couplings.push(q)
 }
 rootBelt(g,path,span,!!l.raised,col)
 bake(g);g.add(skin)
 const cargo=group(g),pods=[]
 const amount=Math.max(3,Math.min(8,Math.round(span*.64)))
 for(let j=0;j<amount;j++){
  const pod=group(cargo)
  orb(pod,col,0,0,0,.106,.082,.159,.79,12)
  orb(pod,0xffffcb,.028,.063,.041,.044,.021,.065,.87,9)
  bake(pod);pods.push(pod)
 }
 const forward=v(0,0,1),point=v(),tangent=v()
 let hints=null
 function surveyTrace(show,highlighted=false){
  if(show&&!hints)hints=flowMarkings(g,path,col,span)
  if(!hints)return
  hints.visible=show
  hints.material.opacity=highlighted?.97:l.rate>.001?.75:.29
 }
 return {g,raised:!!l.raised,lane,anchor:path.getPointAt(.51),surveyTrace,anim(t,s,acc=0,eye=null,still=false){
  for(const end of couplings){
   const d=eye?end.position.distanceTo(eye):Infinity
   end.scale.setScalar(Math.min(1,d*.56))
  }
  const motion=motionOf(l,t,l.count)
  const status=membraneState(s,a,b,l),flowing=status==='Flowing'
  const moving=!still&&(flowing||motion.drive>.03&&s.time+acc-l.last<.42)
  uniforms.wave.value=(motion.value*1.25)%1
  uniforms.drive.value=moving?Math.min(.94,.24+motion.drive*.62):0
  uniforms.jam.value=status==='Destination full'?1:0
  cargo.visible=flowing||moving||status==='Destination full'
  if(!cargo.visible)return
  const count=flowing||moving?Math.min(amount,Math.max(2,Math.ceil(amount*Math.min(1,.27+l.rate*.31)))):1
  for(let j=0;j<pods.length;j++){
   const pod=pods[j];pod.visible=j<count
   if(!pod.visible)continue
   const u=status==='Destination full'?.87:still?(.12+j*.75/count):((motion.value*.42+j/count)%1)
   pod.position.copy(path.getPointAt(u,point));pod.position.y+=.063
   pod.quaternion.setFromUnitVectors(forward,path.getTangentAt(u,tangent))
   const edge=Math.min(1,u*9,(1-u)*9)
   pod.scale.set(edge,edge,edge*(1+(moving?.29*motion.drive:0)))
  }
 }}
}
