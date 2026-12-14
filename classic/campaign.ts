import {newGame,add,active,connected,tick,defs,health,goal} from './sim.ts'
export const regions=['The Cradle','Villus Forest','Fermentation Basin','Distal Barrier']
export const skies=['cavern','forest','basin','barrier']
export const chapters=['First responders','A thirsty forest','Under pressure','The last line','Rainy day fund','Dinner service']
export const briefs=[
 'Gather green buds. Connect a fermenter and vent, evolve digestion, then split both outputs. Feed two colonies 25 meals in total.',
 'Travel to Villus Forest. Link Collector → Amino mill → Protein guild. Give the guild a second line from a Water pump. Keep both districts fed for 60 seconds.',
 'In the Basin, build Collector → Fibre press. Split the press between a Fermenter → Gas vent and a Fibre guild fed by a Water pump. Make 35 acids here and stay below 60 pressure for 90 seconds.',
 'Protect BOTH the Basin and Distal Barrier. In each, connect Collector → Amino mill → Immune beacon. Dispatch white cells from the atlas. Connect Water pump → Mucus gland → Drain. Hold both linings above 65 and blooms below 25 for 90 seconds.',
 'In any district link Collector → Meal blender → Reserve sac. Feed it a Water pump too. Hold 30 water and 30 rations for 15 seconds with every district above 65 and all three guilds fed.',
 'Start dinner from the atlas. Keep every district at 55 or more, blooms at 35 or less, all guilds fed and the final 30-second mean at 75 or more. Reserve sacs on Auto share supplies across districts.'
]
function district(i,s=newGame()){
 if(i){
  s.nodes=[];s.links=[];s.next=1;s.up=true
  add(s,'collector',[-6,-4,3.6,-3][i],[-2,-1,-2,-3][i]).base=true
 }
 return Object.assign(s,{index:i,lining:i>=2?30:100,bloom:0,pressure:0,hydration:85,immune:false,vitality:s.won?100:25})
}
export function campaign(old=newGame()){
 let c={zones:[district(0,old)],at:0,stage:1,hold:0,points:0,clock:0,phase:'normal',trial:null,average:[],history:[],seen:{},result:'',attempts:0}
 if(old.won&&old.fed>=25)unlock(c)
 return c
}
function unlock(c){
 const s=c.zones[c.at]
 c.stage++;c.hold=0;s.bio+=30;c.points++
 if(c.stage<=4)c.zones.push(district(c.stage-1))
 if(c.stage===4)for(let z of c.zones.slice(2))z.bloom=55
}
export function travel(c,i){
 const a=c.zones[c.at],b=c.zones[i]
 if(!b)return a
 b.bio=a.bio;c.at=i;return b
}
export function attack(z){
 const tower=z.nodes.find(n=>n.kind==='beacon'&&n.made>=4&&!n.paused)
 if(!tower||z.index<2)return false
 tower.made=0;z.immune=true;z.bloom=Math.max(0,z.bloom-85);return true
}
const clamp=x=>Math.max(0,Math.min(100,x))
const working=(z,k)=>active(z,k)>0
export const guilds=c=>['colony','protein','fibre'].map((k,i)=>!!c.zones[i]&&working(c.zones[i],k)&&c.zones[i].vitality>=60)
export const reserves=c=>c.zones.flatMap(z=>z.nodes.filter(n=>n.kind==='vault'&&!n.paused&&connected(z,n,'mixed')&&connected(z,n,'water')))
export const stock=c=>reserves(c).reduce((a,n)=>[a[0]+n.inv.water,a[1]+n.inv.mixed],[0,0])
export const mean=c=>c.average.reduce((a,b)=>a+b,0)/Math.max(1,c.average.length)
export function begin(c){
 if(c.stage!==6||c.trial!==null||c.result)return false
 c.trial=-300;c.attempts++;c.average=[];return true
}
function audit(c){
 const failed=[]
 if(mean(c)<75)failed.push('Average recovery below 75. Check water and pressure.')
 guilds(c).forEach((fed,i)=>{if(!fed)failed.push(regions[i]+' needs a fed guild with 60 vitality.')})
 for(const z of c.zones){
  if(z.recovery<55)failed.push(regions[z.index]+' fell below 55 recovery.')
  if(z.bloom>35)failed.push(regions[z.index]+' needs immune support.')
 }
 return failed
}
export function step(c,emit=()=>{},signal=()=>{}){
 if(c.result==='loss')return
 const local=c.zones[c.at],dt=.1
 c.clock++
 let phase='normal'
 if(c.trial!==null){
  let t=c.trial++
  phase=t<0?'forecast':t<900?'dinner':t<1800?'sleep':t<2700?'dry':'morning'
 }else if(c.stage===5)phase=c.clock%1200<300?'dry':'mixed'
 if(phase==='dinner'&&c.phase!=='dinner'){
  for(const z of c.zones.slice(2)){
   z.bloom=clamp(z.bloom+45)
   if(z.immune)attack(z)
  }
 }
 if(phase!==c.phase){c.phase=phase;if(c.trial!==null)signal(phase)}
 const dry=phase==='dry',sleep=phase==='sleep',dinner=phase==='dinner'
 const bags=reserves(c).filter(n=>!n.manual)
 if((sleep||dry)&&c.clock%30===0){
  let key=dry?'water':'mixed',bag=bags.find(n=>n.inv[key]>0)
  if(bag){bag.inv[key]--;c.buffer=c.clock+30}
 }
 let covered=c.clock<(c.buffer||0)
 for(const z of c.zones){
  z.foodRate=dinner?3.75:sleep&&!covered?.35:1
  z.waterRate=dry&&!covered?.35:sleep?.65:dinner?1.35:phase==='morning'&&c.trial<3000?1.5:1
  let old=z.bio
  tick(z,dt,z===local?emit:()=>{})
  if(z!==local)local.bio+=z.bio-old
  const i=z.index,lined=working(z,'gland')&&working(z,'drain'),vented=working(z,'vent')
  const blocked=z.nodes.some(n=>n.kind==='fermenter'&&(!connected(z,n,'gas')||n.inv.gas>=4))
  z.pressure=clamp(z.pressure+dt*(blocked?3:vented?-2:dinner&&i===2?1:-.1))
  const fed=i<3?working(z,['colony','protein','fibre'][i]):lined
  z.hydration=clamp(z.hydration+dt*(dry&&!covered?-1.65:fed?.86:-.42))
  z.vitality=clamp(z.vitality+dt*(fed&&z.hydration>15?2.3:-1.65))
  if(i>=2&&c.stage>=4){
   const guarded=z.immune&&z.nodes.some(n=>n.kind==='beacon'&&n.made>=4&&!n.paused&&connected(z,n,'protein'))
   z.bloom=clamp(z.bloom+dt*(guarded&&lined?-.86:(dry?1.25:sleep?.75:1)*(lined?.18:.54)))
   z.lining=clamp(z.lining+dt*(lined?1.25:-.49)-dt*z.bloom*.009)
  }
  if(c.stage>1)z.recovery=clamp(.48*z.vitality+.22*z.hydration+.30*(i===2&&c.stage===3?100:z.lining)-.48*z.bloom-.5*z.pressure)
 }
 const [a,b,d,e]=c.zones,gs=guilds(c),[water,mix]=stock(c)
 let ok=false,duration=0
 switch(c.stage){
  case 1:ok=a.won&&a.fed>=25&&gs[0];break
  case 2:ok=gs[0]&&gs[1];duration=600;break
  case 3:ok=gs[2]&&d.pressure<60&&working(d,'fermenter')&&working(d,'vent');duration=900;break
  case 4:ok=[d,e].every(z=>z.immune&&z.bloom<=25&&z.lining>=65&&working(z,'drain')&&working(z,'gland'));duration=900;break
  case 5:ok=gs.every(Boolean)&&water>=30&&mix>=30&&c.zones.every(z=>z.recovery>=65);duration=150;break
 }
 c.hold=ok?c.hold+1:0
 if(ok&&c.hold>=duration&&(c.stage!==3||d.acids>=35)){unlock(c);signal('stage'+c.stage)}
 if(c.trial!==null){
  c.average.push(c.zones.reduce((v,z)=>v+z.recovery,0)/4)
  if(c.average.length>300)c.average.shift()
  if(c.trial>=3600){
   c.failed=audit(c);c.result=c.failed.length?'loss':'win';c.trial=null;c.phase='normal';signal(c.result)
  }
 }
}
export function task(c){
 const z=c.zones[c.at],stage=c.stage
 if(stage===1&&!z.won){
  const a=goal(z)
  if(a[0]==='Restore the biome')a[0]='Recover the Cradle'
  return a
 }
 if(c.result)return [c.result==='win'?'Free build':'Dinner review','Open the atlas to review your results.','free']
 if(c.trial!==null)return [c.phase.toUpperCase()+' · '+Math.ceil((c.trial<0?-c.trial:3600-c.trial)/10)+'s','Mean recovery '+Math.round(mean(c))+'% · '+guilds(c).filter(Boolean).length+'/3 guilds fed. Open the atlas for live diagnostics.','check']
 const go=i=>['Travel to '+regions[i],'Press R to open your atlas. Your factories keep working while you’re away.','map']
 const hold=sec=>Math.floor(c.hold/10)+' / '+sec+' s'
 const need=(k,key,source)=>{
  let list=z.nodes.filter(n=>n.kind===k)
  if(!list.length)return z.bio<defs[k].cost?['Gather biomass','Collect glowing green buds with slot 1 to grow a '+defs[k].name+'.','gather']:['Grow '+defs[k].name,'Press B to select it, then plant on open ground. '+defs[k].recipe,k]
  if(key&&!list.some(n=>connected(z,n,key)))return ['Link '+source+' → '+defs[k].name,'Press F and pick both ends. You can also connect organisms from Tab.','link',key]
 }
 if(stage===1)return ['Feed the survivors','Keep both lines flowing for 25 sugar meals and 60 vitality.','wait',z.fed+' / 25']
 if(stage<4&&c.at!==stage-1)return go(stage-1)
 if(stage===2)return need('splitter','food','Collector')||need('pump')||need('protein','protein','Amino mill')||need('protein','water','Water pump')||['Keep both guilds fed','Maintain 60 vitality in the Cradle and Forest. Check the atlas with R.','wait',hold(60)]
 if(stage===3)return need('press','food','Collector')||need('fermenter','fibre','Fibre press')||need('vent','gas','Fermenter')||need('pump')||need('fibre','fibre','Fibre press')||need('fibre','water','Water pump')||['Stabilise the basin',Math.min(35,z.acids)+'/35 acids · '+Math.round(z.pressure)+' pressure. Keep it below 60 with a fed fibre guild.','wait',hold(90)]
 if(stage===4){
  const unfinished=c.zones.slice(2).find(s=>!s.immune||!working(s,'drain')||!working(s,'gland'))
  if(c.at<2||unfinished&&z.immune&&working(z,'drain')&&working(z,'gland'))return go(unfinished?.index||2)
  return need('splitter','food','Collector')||need('beacon','protein','Amino mill')||(!z.immune&&['Dispatch white cells','Charge the beacon with four protein batches. Press R and target this district.','map'])||need('pump')||need('gland','water','Water pump')||need('drain','waste','Mucus gland')||['Protect both linings','Keep lining ≥65 and bloom ≤25 in the Basin and Barrier. Check R for trouble.','wait',hold(90)]
 }
 if(stage===5){
  let i=c.zones.findIndex(s=>s.nodes.some(n=>n.kind==='vault'))
  if(i>=0&&i!==c.at)return go(i)
  let [w,m]=stock(c)
  return need('mixer','food','Collector')||need('pump')||need('vault','mixed','Meal blender')||need('vault','water','Water pump')||['Build reserves',w+'/30 water · '+m+'/30 rations. All districts need 65 recovery and fed guilds.','wait',hold(15)]
 }
 return ['Ready for dinner?','Open the atlas with R to start the six-minute test. Leave your reserve sac on Auto.','map']
}
