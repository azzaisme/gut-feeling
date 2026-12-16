import {get,defs} from './sim.ts'

// Follow the selected material through real outgoing belts. Stop at consumers
// and never get stuck following a reclaimed or recirculating branch.
export function terminalNames(s,l){
 const terminals=new Set(),seen=new Set(),pending=[l.to]
 const edges=new Map()
 for(const q of s.links)if(q.key===l.key){
  const list=edges.get(q.from)||[]
  list.push(q.to);edges.set(q.from,list)
 }
 while(pending.length){
  const id=pending.pop()
  if(seen.has(id))continue
  seen.add(id)
  const n=get(s,id);if(!n)continue
  const exits=edges.get(id)
  if(exits?.length)pending.push(...exits)
  else terminals.add(defs[n.kind].name)
 }
 return [...terminals].sort()
}
