import test from 'node:test'
import assert from 'node:assert/strict'
import {campaign,openWorld,step,travel} from '../src/campaign.ts'
import {supplyHint,attune,delve,deliver,frontiers,graftTarget,localWeather,maze,nursery,objective,project,walkPassage,cell} from '../src/frontier.ts'
import {pathTo,recall,walkingDistance} from '../src/hollow.ts'
import {parseSave} from '../src/saves.ts'
import {harvest} from '../src/sim.ts'

function roundTrip(book){
 return parseSave(JSON.stringify({book,player:{x:0,z:6,yaw:0,pitch:0},quality:1,zoom:1})).book
}
function walkTo(m,r,dest){
 const path=pathTo(m,m.at(r.x,r.z),dest)
 assert.ok(path.length)
 for(const n of path.slice(1)){
  const point=m.point(n)
  walkPassage(m,r,point.x-r.x,point.z-r.z)
  assert.equal(m.at(r.x,r.z),n)
 }
}

test('each hollow has alternative routes, reachable objectives and a safe signal recall',()=>{
 for(const f of frontiers)for(let level=0;level<5;level++){
  const m=maze(f.i,level),{tiles,size}=m
  const reachable=new Set([m.start])
  let edges=0
  for(const n of reachable)for(const d of [1,-1,size,-size]){
   if(!tiles[n+d])continue
   assert.ok(n%size>0&&n%size<size-1&&n>=size&&n<tiles.length-size)
   reachable.add(n+d)
   if(d>0)edges++
  }
  assert.equal(reachable.size,tiles.reduce((a,b)=>a+b))
  assert.ok(edges>=reachable.size,'needs at least one loop in '+f.name)
  assert.equal(new Set([m.start,...m.seals,m.cache,m.relic]).size,m.seals.length+3)
  const r={...m.point(m.start),visited:[],lit:[]}
  for(const anchor of [m.start,...m.seals]){
   if(anchor!==m.start)r.lit.push(anchor)
   walkTo(m,r,m.cache)
   recall(m,r)
   assert.equal(m.at(r.x,r.z),anchor)
   const path=pathTo(m,anchor,objective(m,r))
   assert.equal(walkingDistance(m,r,path),Math.ceil((path.length-1)*cell))
   walkPassage(m,r,-cell*Math.sin(r.yaw),-cell*Math.cos(r.yaw))
   assert.equal(m.at(r.x,r.z),path[1])
  }
 }
})

test('a cache supports either the current factory or its northern neighbour, once and across reloads',()=>{
 const c=campaign(),z=travel(c,4),m=delve(z),r=z.voyage.route
 const bio=z.bio,insight=c.eco.insight
 walkTo(m,r,m.cache)
 const harvestRun=structuredClone(c)
 assert.equal(attune(harvestRun,m),'cache')
 assert.equal(harvestRun.zones[4].bio,bio+16)
 assert.equal(harvestRun.eco.insight,insight+1)
 assert.equal(attune(harvestRun,m,true),'empty')
 assert.equal(attune(c,m,true),'graft')
 assert.equal(z.bio,bio)
 assert.equal(c.eco.insight,insight)
 const saved=roundTrip(c)
 assert.equal(attune(saved,m),'empty')
 assert.deepEqual(saved.zones[4].voyage.grafts,[0])
 const w={food:10,water:20,pressure:0}
 for(let i=0;i<8;i++){
  const dest=4+graftTarget(i)
  assert.equal(dest,i<6?i+6:i-2)
  const q=saved.zones[dest]
  saved.zones[i+4].voyage.grafts=[0]
  const regular=localWeather(q,w,harvestRun),boosted=localWeather(q,w,saved)
  assert.ok(Math.abs(boosted.food-regular.food*1.1)<1e-6)
  assert.ok(Math.abs(boosted.water-regular.water*1.1)<1e-6)
 }
 c.zones[4].voyage.grafts.push(0)
 assert.throws(()=>roundTrip(c))
})

test('all eight first projects run on legal starter networks without injected supply or work',()=>{
 // Isolate the factory from campaign unlocks. Delivery and production use normal ticks.
 const times=[]
 for(const f of frontiers){
  const c=campaign()
  c.stage=c.zones[0].stage=f.chapter
  openWorld(c)
  const z=c.zones[f.index]
  z.visited=true;c.at=f.index
  const cost=nursery(z).cost
  for(let j=0;j<z.buds.length&&z.bio<cost;j++)harvest(z,j)
  assert.ok(cost<=z.bio)
  const {s}=nursery(z),p=project(f.i,0),v=s.voyage
  c.zones[f.index]=s
  for(let t=0;t<3600;t++){
   step(c)
   if(t%40===39){deliver(s,0);deliver(s,1)}
   if(v.work>=p.work&&v.paid.every((x,j)=>x>=p.goals[j]-1e-6))break
  }
  assert.deepEqual(v.paid,p.goals,f.name)
  assert.equal(v.work,p.work,f.name)
  times.push(c.clock/4)
 }
 console.log('First project supply seconds, districts 4–11',times.join(', '))
})

test('each delivery has an unlocked producer and the board explains empty tanks',()=>{
 for(const f of frontiers)for(let level=0;level<5;level++){
  const {stage,keys}=project(f.i,level)
  for(const key of keys)assert.doesNotMatch(supplyHint({stage,nodes:[]},key),/^Supply →/)
 }
 const z=travel(campaign(),4),s=nursery(z).s
 const tank=s.nodes.find(n=>n.kind==='vacuole'&&n.key==='water')
 s.time=10
 assert.equal(supplyHint(s,'water'),'Waiting for water')
 s.links=s.links.filter(l=>l.to!==tank.id)
 assert.equal(supplyHint(s,'water'),'Connect the water supply')
 tank.inv.water=tank.reserve=3
 assert.equal(supplyHint(s,'water'),'Stock held in reserve')
})

test('Sonar points along walkable cache routes from every starting heading',async()=>{
 const {bearing}=await import('../src/hollow.ts')
 for(let i=0;i<8;i++)for(let j=0;j<5;j++){
  const m=maze(i,j),path=pathTo(m,m.start,m.cache)
  assert.ok(path.length>1)
  const a=m.point(path[0]),b=m.point(path[1]),yaw=Math.atan2(a.x-b.x,a.z-b.z)
  ;['Ahead','Right','Behind you','Left'].forEach((label,k)=>{
   assert.equal(bearing(m,{yaw:yaw+k*Math.PI/2},path),label)
  })
 }
})
