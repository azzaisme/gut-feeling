import {legacy,relay} from '../src/legacy.ts'
// Non-rendered endurance run. No inventory injection or time stepping shortcuts.
import assert from 'node:assert/strict'
import {campaign,step,travel,attack,begin,ready} from '../src/campaign.ts'
import {layout} from '../src/plans.ts'
import {harvest,resources,cap} from '../src/sim.ts'
import {parseSave} from '../src/saves.ts'
import {pathTo} from '../src/hollow.ts'
import {nursery,delve,attune,walkPassage,deliver,complete} from '../src/frontier.ts'
const hours=Number(process.argv[2]||15)
assert.ok(Number.isInteger(hours)&&hours>0)
let book=campaign()
const player={x:0,z:6.66,pitch:0,yaw:0}
for(const [index,region] of [0,1,2,2,3,0].entries()){
 const zone=travel(book,region)
 book.zones[region]=layout(zone,index,player).s
 const goal=[2,3,4,4,5,6][index]
 for(let tick=0;tick<2200&&book.stage<goal;tick++){
  if(tick%40===0)zone.buds.forEach((_,i)=>harvest(book.zones[region],i))
  step(book)
  if(book.stage===4&&!book.orders)for(const z of book.zones)
   if(z.patches.length&&attack(book,z.index,z.patches[0].id))break
 }
 assert.equal(book.stage,goal)
}
assert.ok(ready(book))
const checkpoint=JSON.stringify(book)
assert.ok(begin(book))
for(let i=0;i<1560;i++)step(book)
assert.equal(book.result,'win')
console.log('Scripted core win at',book.clock/4,'simulated seconds')
for(let i=4;i<12;i++){
 const z=travel(book,i)
 assert.equal(z.index,i)
 const kit=nursery(z,player)
 assert.ok(kit.s.bio>=0)
 book.zones[i]=kit.s
 const m=delve(kit.s),r=kit.s.voyage.route
 for(const target of [m.cache,...m.seals,m.relic]){
  for(const cell of pathTo(m,m.at(r.x,r.z),target).slice(1)){
   const q=m.point(cell)
   walkPassage(m,r,q.x-r.x,q.z-r.z)
   step(book);step(book);step(book)
  }
  assert.ok(['graft','seal','relic'].includes(attune(book,m,target===m.cache)))
 }
 for(let tick=0;tick<3600;tick++){
  step(book)
  if(tick%40===39){
   deliver(kit.s,0);deliver(kit.s,1)
   if(complete(book))break
  }
 }
 assert.equal(kit.s.voyage.level,1,'project '+i)
 console.log('Restored',i,'at',book.clock/4)
}
if(process.argv.includes('--relays')){
 for(let tick=0;tick<3600&&legacy(book).links<8;tick++){
  if(tick%4===0)for(let i=0;i<8;i++)relay(book,i,true)
  step(book)
 }
 console.log('Relays grown',legacy(book).links,book.zones.slice(4).map(z=>!!z.voyage.relay))
 assert.equal(legacy(book).links,8)
}
let bytes=0
for(let minute=1;minute<=hours*60;minute++){
 for(let t=0;t<240;t++)step(book)
 for(const z of book.zones)for(const n of z.nodes)for(const k of resources)
  assert.ok(n.inv[k]>=0&&n.inv[k]<=cap(k,n)+1e-5)
 if(minute%10===0){
  const raw=JSON.stringify({book,checkpoint,player,quality:1,zoom:1})
  book=parseSave(raw).book
  bytes=Math.max(bytes,Buffer.byteLength(raw))
 }
 if(minute%60===0)console.log(minute/60,'hours, max bytes',bytes, 'bloom >35',book.zones.filter(z=>z.bloom>35).map(z=>z.index).join(',')||'none')
}
