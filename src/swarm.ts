import {sprout} from './recovery'
import {T,orb,face,group,curve,glow,bake,glass,v,TAU} from './art'
export function swimmer(k){
 const g=group(null),col=[0x3edad3,0xff9185,0xc58af3][k]
 orb(g,col,0,0,0,.44,.391,.404,.16,24)
 orb(g,glass(0xbbfffd,.079),0,.051,0,.485,.417,.442,0,24)
 face(g,0,.011,.405,.428)
 for(let j=0;j<7;j++){
  let q=group(g);q.rotation.y=j*TAU/7
  orb(q,j%2?0xffdda2:col,0,-.29,.242,.117,.126,.122,.19)
 }
 for(let f of [-1,1]){
  curve(g,col,[[f*.09,.315,0],[f*.122,.48,0],[f*.238,.534,0]],.021)
  orb(g,0xffe69a,f*.238,.534,0,.056,.056,.056,.95)
 }
 return bake(g)
}
export function shoal(t,life,callback,growth?:number){
 const count=growth===undefined?4+Math.floor(life*10):14
 for(let i=0;i<count;i++){
  const size=growth===undefined?1:sprout(growth,.06+i*.057)
  if(size<.01)continue
  let a=i*2.4+.34*Math.sin(t*.31+i),r=5+2*Math.cos(i*5)
  let x=Math.cos(a)*r,z=Math.sin(a)*r,y=2.23+.63*Math.sin(i+t*.77)
  if(i===0){x=2.12+1.54*Math.sin(.34*t);z=.73+.73*Math.sin(.31*t);y=3.22+.31*Math.sin(t*1.54)}
  if(i===1){x=-4.64+.72*Math.sin(.78*t);z=-.71;y=3.13+.42*Math.cos(t*1.22)}
  callback(i,x,y,z,size*(i===0?.74:.4+.159*Math.cos(i)),t*3.53+i)
 }
}
export function school(scene){
 const forms=[0,1,2].map(swimmer),swimmers=[]
 for(let i=0;i<14;i++){
  let root=group(scene);root.add(forms[i%3].clone())
  let wings=[-1,1].map(f=>{
   const g=group(root,.36*f,0,0)
   orb(g,0xffdea3,.166*f,0,0,.244,.097,.13,.33)
   return bake(g)
  })
  glow(root,0,.024,-.24,0xffe896,1.96,.42)
  swimmers.push({root,wings})
 }
 return (t,P,h,growth?:number)=>{
  for(let s of swimmers)s.root.visible=false
  shoal(t,h,(i,x,y,z,r,w)=>{
   let {root,wings}=swimmers[i],dist=Math.hypot(P.x-x,P.z-z,P.y-y)
   root.visible=dist>1;root.position.set(x,y,z)
   root.rotation.set(.15*Math.sin(.6*w),Math.atan2(P.x-x,P.z-z)+.29*Math.cos(w*.37),.16*Math.sin(.58*w),'YXZ')
   root.scale.setScalar(r*Math.min(1,dist-1));root.scale.y*=1+.073*Math.sin(w)
   wings[0].rotation.z=.83*Math.sin(w*1.8);wings[1].rotation.z=-wings[0].rotation.z
  },growth)
 }
}
