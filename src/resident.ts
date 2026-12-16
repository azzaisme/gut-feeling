import {orb,curve,leaf,group,bake,TAU,T} from './art'

// A visit starts inside the near ring. The wider exit ring prevents rapid
// repeat greetings when the player stops at the edge.
export function greeting(){
 let near=false,arrived=-10,heading=0,initialized=false
 return (t,dt,dx,dz,still)=>{
  const distance=Math.hypot(dx,dz)
  if(!near&&distance<2.65){near=true;arrived=t}
  if(distance>3.55)near=false
  const bearing=Math.atan2(dx,dz)
  if(!initialized||still||dt===0)heading=bearing
  else if(distance>.15){
   const turn=bearing-heading
   heading+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*7))
  }
  initialized=true
  const u=(t-arrived)/1.65
  const wave=still||!near||u<0||u>=1?0:Math.sin(u*Math.PI)**2
  return {heading,wave,lift:wave*(1.22+.42*Math.sin(6*Math.PI*u))}
 }
}

export function resident(root,r,h,col,i){
 const body=group(root)
 const pattern=i%3
 orb(body,col,0,h,0,r,h,r,.16,26)
 const fin=[0xffac73,0x7cf8e6,0xd8ff7f][pattern]
 const ink=0x221539
 const eyes=group(body,0,1.27*h,.929*r)
 const arm=group(body,r*.79,h*.86,r*.18)
 for(const s of [-1,1]){
  const hand=s===1?arm:group(body,-r*.79,h*.86,.18*r)
  orb(hand,col,s*r*.24,.06*r,.005,r*.36,r*.18,r*.24,.1,14).rotation.z=s*.33
  orb(hand,fin,s*r*.5,.155*r,.02,r*.082,r*.09,r*.13,.23,10)
  orb(body,col,s*r*.47,r*.14,r*.3,r*.342,r*.23,r*.413,0,12)
  orb(eyes,ink,s*r*.375,0,0,.105*r,.148*r,.074*r,.02,16)
  orb(eyes,0xfffbeb,(s*.375-.023)*r,.049*r,.064*r,r*.033,r*.036,r*.018,1,9)
  orb(body,0xff8190,s*r*.55,1.13*h,.83*r,.121*r,.055*r,.048*r,.24,10)
  for(let k=0;k<3;k++){
   const u=k*.1+.53
   orb(body,fin,s*r*u,1.47*h-k*r*.063,r*Math.sqrt(.78-u*u),.038*r,.034*r,.045*r,.55,8)
  }
 }
 curve(body,ink,[[-.158,0,.994],[0,-.091,1.01],[.158,0,.994]].map(([x,y,z])=>[x*r,h*1.11+y*r,z*r]),r*.033,0,10,6)
 if(pattern===0){
  // Lantern buds echo the two spires at the north gate.
  for(const s of [-1,1]){
   curve(body,col,[[s*.24*r,1.89*h,0],[s*.31*r,2*h+.15*r,0],[s*.53*r,2*h+.34*r,.05*r]],.063*r,.17,10,6)
   orb(body,0xffda65,s*.53*r,2*h+.34*r,.05*r,.113*r,.161*r,.115*r,.82,12)
  }
 }else if(pattern===1){
  for(let j=0;j<5;j++)leaf(body,fin,0,1.94*h,0,r*(j%2?.59:.47),.144*r,.72,j*TAU/5)
 }else{
  for(let j=-1;j<=1;j++)orb(body,fin,.32*j*r,1.95*h,0,.164*r,(.49-.14*Math.abs(j))*r,.173*r,.31,14).rotation.z=-j*.46
 }
 // Keep each resident in one draw. Only the small ranges occupied by the
 // forearm and eyelids need fresh vertex data during a gesture.
 const ranges=[]
 bake(body,(part,start,length)=>{
  if(part.parent===eyes||part.parent===arm)ranges.push({pivot:part.parent.position,hand:part.parent===arm,start,length})
 })
 const geo=body.children[0].geometry
 const {position,normal}=geo.attributes
 const rest=position.array.slice(),normals=normal.array.slice()
 position.setUsage(T.DynamicDrawUsage);normal.setUsage(T.DynamicDrawUsage)
 geo.computeBoundingSphere();geo.boundingSphere.radius+=.65*r
 let previousLift=0,previousBlink=1
 function gesture(lift,blink){
  if(lift===previousLift&&blink===previousBlink)return
  // Invisible residents may miss their GPU upload for many frames.
  position.clearUpdateRanges();normal.clearUpdateRanges()
  const c=Math.cos(lift),s=Math.sin(lift)
  for(const {pivot,hand,start,length} of ranges){
   position.addUpdateRange(3*start,3*length)
   normal.addUpdateRange(3*start,3*length)
   if(hand?lift===previousLift:blink===previousBlink)continue
   for(let i=start*3;i<(start+length)*3;i+=3){
    const x=rest[i]-pivot.x,y=rest[i+1]-pivot.y
    position.array[i]=pivot.x+(hand?c*x-s*y:x)
    position.array[i+1]=pivot.y+(hand?s*x+c*y:y*blink)
    normal.array[i]=hand?c*normals[i]-s*normals[i+1]:normals[i]
    normal.array[i+1]=hand?s*normals[i]+c*normals[i+1]:normals[i+1]/blink
   }
  }
  position.needsUpdate=normal.needsUpdate=true
  previousLift=lift;previousBlink=blink
 }
 const approach=greeting()
 return (t,dt,dx,dz,still,joy=0,growth=1)=>{
  const {wave,lift,heading}=approach(t,dt,dx,dz,still)
  root.rotation.y=heading
  const energy=.24+.76*growth
  root.rotation.z=still?0:energy*.066*Math.cos(1.66*t+i*4)-.105*wave
  root.scale.y=still?1:1+energy*.045*Math.sin(t*2.2+i*4)+.082*wave+.125*joy
  const cycle=(t+1.37*i)%(3.4+.27*i)
  gesture(Math.max(lift,1.5*joy),still?1:1-.93*Math.max(0,1-Math.abs(cycle-.14)/.106))
 }
}
