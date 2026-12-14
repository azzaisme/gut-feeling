// District charge and duration use simulated time. One banked pulse, no stacking.
export const active=(z,offset=0)=>z.reflex?.until>z.time-offset
export const rush=(z,offset=0)=>active(z,offset)&&z.reflex.kind==='rush'
export function meter(z){
 const count=z.chargeBuds||0
 if(active(z))return (rush(z)?'Rush':'Mending')+' · '+Math.ceil(z.reflex.until-z.time)+'s'
 return count===3?'Reflex ready':'Reflex · '+count+'/3'
}
export function trigger(c,kind){
 const z=c.zones[c.at]
 if(!['rush','mend'].includes(kind)||z.chargeBuds!==3||active(z)||c.result==='loss')return false
 if(kind==='rush'&&z.pressure>90)return false
 z.chargeBuds=0
 z.reflex={kind,start:z.time,until:z.time+15}
 if(kind==='rush')z.pressure+=10
 else{
  z.pressure=Math.max(0,z.pressure-20)
  for(const n of z.nodes)n.integrity=Math.min(100,n.integrity+25)
 }
 if(c.trial!==null)c.interventions++
 return true
}
// Quarter-second commits are eased toward their real cumulative quantity, even at 4x.
const tracks=new WeakMap()
export function motionOf(item,t,quantity){
 let m=tracks.get(item)
 if(!m||t<m.t||t-m.t>1||quantity<m.amount){
  m={t,amount:quantity,value:quantity,drive:0};tracks.set(item,m)
 }
 const dt=Math.max(0,t-m.t),ease=1-Math.exp(-dt*8)
 m.t=t;m.amount=quantity
 const gap=quantity-m.value
 m.value+=gap*ease
 m.drive+=(Math.min(1,gap*12)-m.drive)*ease
 return m
}
