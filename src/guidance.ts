import {defs,get,linkInfo,live} from './sim.ts'
import {viable} from './metabolism.ts'
import {throughput,diagnose} from './director.ts'

// The missing connection is inferred from the actual factory, including saves
// made between planting the nursery and finishing its supply.
export function unfinished(z){
 const pair=[null,['protein','water','fork'],['fermenter','gas','vent'],['fibre','fibre','splitter']][z.index]
 if(!pair)return
 const [kind,key,partner]=pair
 for(const n of z.nodes.filter(n=>n.kind===kind)){
  if(z.links.some(l=>l.key===key&&(key==='gas'?l.from:l.to)===n.id))continue
  for(const other of z.nodes.filter(o=>o.kind===partner)){
   const q=linkInfo(z,n,other,key)
   if(q.from)return {a:get(z,q.from),b:get(z,q.to),key,price:q.paid}
  }
 }
}
export const needsForestWater=z=>z.index===1&&z.nodes.some(n=>n.kind==='protein'&&!z.links.some(l=>l.key==='water'&&l.to===n.id))

export function guildReport(c){
 return ['colony','protein','fibre'].flatMap(kind=>{
  const candidates=c.zones.slice(0,4).flatMap(z=>z.nodes.filter(n=>n.kind===kind).map(n=>({z,n,ok:live(z,n)&&viable(n)})))
  if(!candidates.length)return []
  const {z,n,ok}=candidates.find(x=>x.ok)||candidates.find(x=>x.z.index===c.at)||candidates[0]
  const title=defs[kind].name
  const reason=n.paused?'Paused':n.integrity<20?'Repair needed':z.time<n.ready?'Growing':n.dormant?'Dormant':
   n.feed<.75?(n.note&&n.note!=='Working'?n.note:'Low feed'):n.vitality<55?'Building vitality':n.pop<40?'Growing population':'Stable'
  const key=n.note?.match(/Needs (\w+)/)?.[1]
  const line=key&&z.links.find(l=>l.key===key&&l.to===n.id)
  const source=line&&get(z,line.from)
  const demand=(defs[kind].input[key]||0)*(z.supply?.demand??1)*(key==='water'?(n.traits?.includes(0)?1.4:1)*(n.traits?.includes(1)?.5:1)*(n.traits?.includes(7)?1.2:1):1)
  const flow=key&&demand?(line?throughput(line).toFixed(2)+' of '+demand.toFixed(2)+'/s '+key:'Connect '+key):''
  let advice=''
  if(!ok&&line){
   const first=z.links.find(l=>l.from===source.id&&l.key===key)
   const priority=first===line?source.ratio:1-source.ratio
   advice=source.kind==='splitter'&&priority>=1?'Already at 100%. Check the digester for full outputs or an empty food supply. Store surplus '+key+' between meals.':diagnose(z,n).cause
  }
  return [{z,n,ok,title,reason,flow,advice,source}]
 })
}
export const guildStats=n=>'Vitality '+Math.floor(n.vitality)+'/55 · Population '+Math.floor(n.pop)+'/40 · Fed '+Math.floor(100*n.feed)+'% of 75% required'
export function shortage(c){
 const row=guildReport(c).find(r=>!r.ok)
 return row?row.title+' · '+row.reason+(row.flow?' · '+row.flow:''):'Grow another guild'
}
