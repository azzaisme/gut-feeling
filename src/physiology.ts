import {dt} from './sim.ts'

// These are game values. Heat, acid load and toxins run from 0 to 100.
// A normal meal lets the lining recover. The next event inherits the load.
export const incidents={
 spice:['Chilli oil',3,60,'Heat and acid build together. Keep colonies watered and send SCFA to tissue.'],
 run:['Uphill run',2,60,'Guilds eat 20% faster. Water falls and heat rises. Open stores.'],
 sweets:['Sugar rush',2,60,'Sugar floods in for 35 seconds. Save food for the 25-second crash.'],
 toxin:['Food poisoning',4,60,'Toxins build quickly. Drain waste and residuals to protect the lining.'],
 course:['Antibiotic course',4,60,'Unarmoured cultures lose 22% of feeding capacity. Check strain traits.'],
 infection:['Infection',4,60,'New nests in visited core regions. Feed defenders or deploy white cells.'],
 alcohol:['Late drinks',5,60,'Water falls by half. Route waste to drains to clear toxins.']
}
export function hostLoad(id,left){
 const rush=id==='sweets'&&left>25
 return {
  demand:id==='run'?1.2:1,water:id==='run'?.75:id==='alcohol'?.5:1,
  food:rush?2:id==='sweets'?.25:1,mix:rush?[.74,.1,.06,.1]:null,
  heat:id==='spice'?1.85:id==='run'?1.35:0,
  acid:id==='spice'?1.55:rush?1.25:0,
  toxin:id==='toxin'?1.8:id==='alcohol'?1.32:0,
  growth:id==='infection'?2:1
 }
}
const bounded=x=>Math.min(100,Math.max(0,x))
export function tissueLoad(z,w,drained){
 const {W,scfa}=z.metrics
 z.heat=bounded((z.heat||0)+dt*((w.heat||0)-.32-.94*W))
 z.acidLoad=bounded((z.acidLoad||0)+dt*((w.acid||0)-.3-4*scfa))
 z.toxins=bounded((z.toxins||0)+dt*((w.toxin||0)-.21)-drained*4)
 // The threshold is shared with the instrument panel.
 z.lining=bounded(z.lining-dt*.005*Math.max(0,z.heat-60,z.acidLoad-60,z.toxins-60))
}
export function crew(z,wallet=z){
 if(!z.cleaners||z.time%5!==0||wallet.bio<11)return
 let target
 for(const n of z.nodes)if(n.integrity<75&&(!target||n.integrity<target.integrity))target=n
 if(target){target.integrity=Math.min(100,target.integrity+15);wallet.bio--}
}
export function buffered(z,id){
 if(id==='toxin'||id==='alcohol')return z.toxins<=60
 if(id==='spice')return Math.max(z.heat,z.acidLoad)<=60
 if(id==='infection')return z.bloom<=35
 return null
}
