import {total,frontiers,project,accessible} from './frontier.ts'
import {defs,live} from './sim.ts'

// Build one neural relay in each northern district using the same commodity
// the first order teaches. Never consume a protected reserve or partial order.
export function relay(c,i,build=false){
 const z=c.zones[i+4],key=project(i,0).keys[0],cost=8
 const tanks=(z?.nodes||[]).filter(n=>defs[n.kind].storage&&n.key===key&&live(z,n))
 const spare=n=>Math.max(0,n.inv[key]-n.reserve)
 const available=tanks.reduce((s,n)=>s+spare(n),0)
 const ready=c.result==='win'&&!c.eco?.run&&z?.voyage?.level>0&&!z.voyage.relay&&available>=cost
 if(build&&ready){
  let left=cost
  for(const tank of tanks){
   const take=Math.min(left,spare(tank))
   tank.inv[key]-=take;left-=take
  }
  z.voyage.relay=true
 }
 return {ready,available,cost,key}
}
export function legacy(c){
 const links=frontiers.filter(f=>c.zones[f.index]?.voyage?.relay).length
 const count=total(c)
 return {links,count,chapter:links<8?7:8,ready:links===8&&count===40&&c.result==='win'&&!c.eco?.run}
}
export const finales=[
 ['The night shift','Keep the network awake. Relays help the host clear toxins twice as quickly.','The kettle clicks off. He fills a second mug, then takes both upstairs. For the first time in weeks, nobody asks how his stomach feels.'],
 ['The quiet morning','Let the colonies regulate their own pressure. Every district gains passive venting.','He misses the bus. He runs for the next one. Halfway down the hill he starts laughing. Somewhere below his ribs, eight little lights go out for the day.']
]
export function finishLegacy(c,id){
 if(!legacy(c).ready||c.finale!==undefined||![0,1].includes(id))return false
 c.finale=id
 return true
}
export function legacyPanel(c,btn){
 const {chapter,links,count,ready}=legacy(c)
 const end=finales[c.finale]
 if(end)return '<header>Chapter 8 · '+end[0]+'</header><p>'+end[2]+'</p><p>'+end[1]+'</p>'+btn('replay','Watch the districts')+btn('credits','Credits')+btn('close','Keep building')
 const cards=frontiers.map(f=>{
  const z=c.zones[f.index],v=z?.voyage
  const {key,cost,available,ready}=relay(c,f.i)
  const info=v?.relay?(c.zones[f.index^1]?.voyage?.relay?'Paired · strong suppression':'Pair with '+frontiers[f.i^1].name):!v?.level?'Complete first restoration':Math.floor(available)+' / '+cost+' '+key+' above reserve'
  return '<section><b>'+f.name+'</b><p>'+info+' · '+(v?.level||0)+'/5</p>'+
   (ready?btn('growRelay','Connect · '+cost+' '+key,f.i,true):'')+
   (accessible(c,f.index)?btn('frontier','Open orders',f.index):'')+'</section>'
 }).join('')
 return '<header>Chapter '+chapter+' · '+(chapter===7?'The long nerve':'The last meal')+'</header>'+
  '<p>'+links+'/8 relays · '+count+'/40 restorations</p>'+
  (ready?'<p>All eight signals are coming through. Choose one permanent ending for this save.</p>'+finales.map(([title,detail],i)=>'<p>'+detail+'</p>'+btn('askFinale',title,i,true)).join(''):
   '<p>Connect a relay from each local storage surplus to suppress local bloom. Paired relays amplify each other. Their lights meet at the north gate in the Cradle. Finish all 40 restorations to decide how the host wakes up.</p><div class="gutscope">'+cards+'</div>')+
  btn('frontier','Expeditions')+btn('close','Resume')
}
