import {signature,tracer} from './districts'
import {nurseryLights,signalPearls} from './cradle'
import {frontiers} from './frontier'
// Each district has a different living skyline. Build only the districts the player visits.
import {group,orb,lathe,ring,curve,leaf,bake,glow,glass,TAU,T} from './art'
export const habitat={value:new T.Vector4()}
const ivory=0xffedb0,rose=0xf0788b,teal=0x57f8d8
const tones=[0xffb251,0x7affcf,0x70deff,0xfb8cc7]
export function throat(g,i){
 const skin=[0xe05b75,0x69cfa3,0xba72c0,0xc24b82][i],light=tones[i]
 // Folded muscular arches over the entrance, each lined with tiny luminous cilia.
 for(let j=0;j<3;j++){
  const lip=group(g,0,.08,-12.6-j*1.1)
  lip.scale.set(1+.14*j,1.34+.14*j,1)
  let shape=(r,z)=>Array.from({length:23},(_,k)=>{
   let a=k*Math.PI/22,s=r+.15*Math.cos(6*a+j)
   return [Math.cos(a)*s,Math.sin(a)*s,z+.36*Math.sin(3*a+j)]
  })
  curve(lip,skin,shape(4.9,0),u=>.49+.14*Math.sin(16*u+j),.04,80,16)
  curve(lip,light,shape(4.53,.28),.103,.62,75,10)
  curve(lip,ivory,shape(4.71,.43),.047,.28,75,8)
  for(let [k,[x,y,z]] of shape(4.26,.27).entries()){
   let b=group(lip,x,y,z);b.rotation.z=Math.PI*k/22-Math.PI/2
   orb(b,k%3?skin:rose,0,.04,0,.25,.51,.24,.09)
   orb(b,light,0,-.36,.11,.13,.16,.15,.69)
   if(j===0&&k%2){
    const l=.49+.9*(.5+.5*Math.cos(k*1.2))
    curve(lip,glass(light,.46),[[x,y,z],[x,y-l*.5,z+.09],[x+.02,y-l,z+.14]],u=>.025+.14*(1-u)**5,.2,12)
    orb(lip,glass(light,.55),x+.02,y-l,z+.14,.081,.14,.081)
   }
  }
 }
}
export function crown(parent,i,j){
 const g=group(parent),c=tones[i],h=3.3+2.2*Math.cos(j*2.8)**2
 if(i===0){
  // Sweet, amber-coloured seed lanterns cupped by a whorl of fleshy petals.
  lathe(g,rose,0,0,0,[[1.18,0],[.57,h*.42],[.93,h*.55],[.32,h*.67]],.12,28,.058)
  orb(g,glass(0xffad53,.36),0,h*.82,0,.96,1.37,.96,0,32)
  for(let k=0;k<18;k++){
   let a=k*2.4,r=.46*Math.sin(Math.PI*k/18)
   orb(g,k%3?0xffad31:ivory,r*Math.cos(a),h*.82+(k-9)*.107,r*Math.sin(a),.24,.25,.24,.64)
  }
  for(let k=0;k<9;k++){let petal=group(g);petal.rotation.y=k*TAU/9;leaf(petal,k%2?0xff826e:0xffb973,0,h*.54,.44,1.55,.35,.68,.1)}
 }else if(i===1){
  for(let k=0;k<6;k++){
   let a=k*2.4,r=k===0?0:1.05,f=group(g,r*Math.cos(a),0,r*Math.sin(a))
   f.rotation.z=.22*Math.cos(a);f.rotation.x=.18*Math.sin(a)
   let len=h*(k?1.15+.39*Math.cos(k*4+j):1.96)
   lathe(f,k%2?0x46ac9a:0x79db9a,0,0,0,[[.56,0],[.35,len*.41],[.55,len*.84],[.48,len*.95],[.3,len],[0,len+.12]],.09,20,.035)
   for(let l=0;l<11;l++){
    let p=group(f,0,len*(.45+.05*l),0);p.rotation.y=l*2.4
    leaf(p,l%2?0xacfa78:teal,0,0,.31,1.02,.21,.68,.23)
    orb(p,ivory,0,.34,.54,.084,.16,.085,.66)
   }
   orb(f,c,0,len,0,.37,.32,.38,.55)
  }
 }else if(i===2){
  for(let k=0;k<5;k++){
   let a=k*2.4,f=group(g,.95*Math.cos(a),0,.95*Math.sin(a)),l=h*(.51+.6*Math.sin(a+j)**2)
   f.rotation.z=.21*Math.sin(a)
   lathe(f,0xa15492,0,0,0,[[.62,0],[.37,l*.5],[.61,l*.93],[.77,l],[.52,l],[.39,l*.66]],.16,24,.072)
   ring(f,0xffad73,0,l,0,.63,.153,.61)
   orb(f,c,0,l-.04,0,.6,.27,.6,.77)
   for(let q=0;q<6;q++)orb(f,ivory,.5*Math.cos(q*1.047),l*.87,.5*Math.sin(q*1.047),.11,.13,.11,.41)
  }
 }else{
  for(let k=0;k<6;k++){
   const x=k*.52-1.3,y=h*(1.1+.25*Math.sin(k*2+j))
   curve(g,0xb34979,[[x,0,0],[x+.28,y*.41,.22],[x-.16,y*.82,0],[x,y,-.2]],u=>.36-.11*u,.04,24,12)
   orb(g,rose,x,y,-.2,.31,.44,.31,.12)
   for(let q=0;q<6;q++)orb(g,q%2?c:ivory,x+.18*Math.sin(q),y*(.32+.1*q),.36,.085,.15,.1,.52)
  }
 }
 bake(g);return g
}
export function districtArt(scene){
 const cache=[]
 function make(index,site){
  let root=group(scene),landmark=group(root),spires=[],lights=[]
  root.name="district-skyline"
  const lamps=!index&&!site?nurseryLights():null
  const animate=signature(root,site?.index??index)
  if(!animate)throat(landmark,index)
  lamps?.passage(root)
  const signals=lamps&&signalPearls(root,frontiers)
  for(let side of [-1,1]){
   let arch=group(landmark,side*11.75,0,0);arch.rotation.y=-side*Math.PI/2
   for(let row=0;row<3;row++){
    let loop=ring(arch,row===0?tones[index]:rose,0,.08,-row*.52,2.2+row*.22,row?.38:.17,.48,Math.PI,56)
    loop.rotation.x=0;loop.scale.y=1.51
   }
  }
  bake(landmark)
  for(let j=0;j<12;j++){
   let a=(j+.5)*TAU/12
   if(Math.abs(Math.cos(a))>.95||Math.cos(a)<-.93)continue
   const x=12.6*Math.sin(a),z=12.6*Math.cos(a)
   let p=group(root,x,0,z);p.rotation.y=a
   let g=lamps?lamps.grow(p,j):crown(p,index,j);spires.push(g)
   // Sway and growth are local XY only. Bound the inward reach of the
   // baked leaves on local Z, keeping the jump corridor clear as they grow.
   let inward=0
   g.traverse(m=>{
    if(!m.isMesh)return
    m.geometry.computeBoundingBox()
    inward=Math.max(inward,-m.geometry.boundingBox.min.z)
   })
   const radius=Math.max(12.6,11.60+inward)
   p.position.set(radius*Math.sin(a),0,radius*Math.cos(a))
   lights.push(glow(p,0,3.3,0,tones[index],4.8,.25))
  }
  const spheres=new T.InstancedMesh(new T.SphereGeometry(1,12,9),new T.MeshPhysicalMaterial({color:tones[index],roughness:.1,transparent:true,opacity:.38,depthWrite:false,emissive:tones[index],emissiveIntensity:.83}),96)
  spheres.frustumCulled=false;root.add(spheres)
  if(site){
   spheres.material.emissive.setHex(site.color)
   spheres.material.color.setHex(site.color)
   spheres.material.opacity=.67
   spheres.material.emissiveIntensity=1.45
  }
  const stars=[]
  if(site)for(let j=0;j<5;j++){
   const a=.42+j*.57,p=group(root,Math.cos(a)*2,Math.sin(a)*2.55+1,-11.88)
   orb(p,site.color,0,0,0,.23,.33,.23,.95);glow(p,0,0,0,site.color,2.25,.55)
   stars.push(p)
  }
  return {root,spires,lights,spheres,stars,lamps,signals,animate}
 }
 let prev,previousTime,life=.35
 const b=new T.Object3D()
 return (t,z,still=false,zones,growth=1)=>{
  const i=frontiers[z.index-4]?.skin??z.index
  const id=z.index
  if(prev!==id){if(cache[prev])cache[prev].root.visible=false;prev=id;life=z.recovery/100}
  const {root,spires,lights,spheres,stars,lamps,signals,animate}=cache[id]??=make(i,frontiers[id-4])
  stars.forEach((p,j)=>{p.visible=j<(z.voyage?.level||0)})
  root.visible=true
  // Let colour settle at the same rate on 30 and 120 Hz displays.
  // Independent stills may sample different recovery values at the same time.
  if(previousTime===undefined||t<=previousTime||still)life=z.recovery/100
  else life+=(z.recovery/100-life)*(1-Math.exp(-1.46*(t-previousTime)))
  previousTime=t
  if(id===0)life=growth
  const sy=animate?.(t,z,still)
  lamps?.update(t,life,still)
  signals?.(zones,t,still)
  habitat.value.set(i,life,Math.min(1,(z.metrics?.m||0)*4),z.bloom/100)
  if(still)t=0
  for(let [j,g] of spires.entries()){
   g.scale.y=(.60+life*.48+.018*Math.sin(t*1.78+j))*(.14+.86*growth)
   g.rotation.z=.042*Math.sin(t*.83+j*3)+(.5-life*.5)*.32*Math.cos(j*3.3)
   lights[j].material.opacity=growth*(.09+life*.25+.063*Math.cos(t*2+j))
  }
  spheres.count=Math.round(96*growth)
  for(let j=0;j<spheres.count;j++){
   let f=(t*(.089+.04*Math.cos(j*1.3))+j*.618)%1,a=j*2.4,r=9+2.9*Math.sin(j*13)
   if(i===2)r=11+1.8*Math.sin(j*1.4)
   b.position.set(r*Math.cos(a)+.3*Math.sin(t+j),f*8+(i===2?2:.1),r*Math.sin(a)+.5*Math.cos(t+j))
   b.scale.setScalar((i===2?.19:.055)*Math.sin(Math.PI*f)*(.4+Math.sin(j*3.47)**2))
   if(animate&&j>=32)tracer(b,j,t,z,sy)
   b.updateMatrix();spheres.setMatrixAt(j,b.matrix)
  }
  spheres.instanceMatrix.needsUpdate=true
 }
}
