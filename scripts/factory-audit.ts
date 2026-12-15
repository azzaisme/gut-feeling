import assert from 'node:assert/strict'
import {runSceneAudit,formatReport} from '../.agents/skills/opengame-scene-audit/helpers/scene-audit.js'
import {campaign,openWorld} from '../src/campaign'
import {newGame,valid,defs} from '../src/sim'
import {clearShot,shotPose,tourPose,titlePose} from '../src/shots'
import {walkFactory} from '../src/world'
import {T} from '../src/art'

// One solid per organism, excluding animated FX. Walking uses horizontal
// circles, so probe their radius and extrude to the height of the drawn mesh.
// The central floor slab gives the helper a grounded site for planted faults.
export function auditFactories(models){
 const book=campaign()
 openWorld(book)
 const totals=new Map()
 let samples=0
 const bounds=n=>{
  const model=models[n.kind].clone()
  model.rotation.y=n.yaw||0
  model.position.set(n.x,0,n.z)
  return new T.Box3().setFromObject(model,true)
 }
 for(const zone of book.zones){
  const parts=[{id:'ground',min:[-7,-.2,-7],max:[7,0,7],collider:true}],colliders=[],boxes=[]
  for(const n of zone.nodes){
   const p={x:n.x,z:n.z}
   walkFactory(p,[n],0,0)
   const r=Math.hypot(p.x-n.x,p.z-n.z)
   const box=bounds(n),id=n.kind+n.id
   boxes.push(box)
   parts.push({id,min:box.min.toArray(),max:box.max.toArray(),prop:true})
   colliders.push({id,min:[n.x-r,-.2,n.z-r],max:[n.x+r,box.max.y,n.z+r]})
  }
  const result=runSceneAudit({parts,colliders,groundY:0},{notApplicable:{stairs:'Flat factory floor with no stair routes'}})
  assert.ok(result.ok,'District '+zone.index+' '+formatReport(result))
  for(const c of result.checks)if(c.examined)totals.set(c.name,(totals.get(c.name)||0)+c.examined)
  const lens=new T.Sphere(new T.Vector3(),.14)
  function check(p){
   const pos=clearShot(p,zone.nodes,defs)
   lens.center.set(pos.x,pos.y,pos.z)
   assert.ok(!boxes.some(b=>b.intersectsSphere(lens)),'Camera intersects factory in district '+zone.index)
   samples++
  }
  check(titlePose(0,true))
  for(let i=0;i<5;i++)for(let j=0;j<=100;j++)check(shotPose(i,j/100))
  for(let j=0;j<1200;j++){check(tourPose(j/10));check(titlePose(j/10,false))}
 }
 // Place an allowed machine directly across the menu camera path.
 const z=newGame(0,6),p=titlePose(0,true),n={x:p.x,z:p.z,kind:'digester'}
 z.bio=200
 assert.ok(!valid(z,n.kind,n,{x:4,z:6}))
 const solid=bounds(n)
 assert.ok(solid.containsPoint(new T.Vector3(p.x,p.y,p.z)))
 for(let j=0;j<1200;j++){
  const q=clearShot(titlePose(j/10,false),[n],defs)
  assert.ok(solid.distanceToPoint(new T.Vector3(q.x,q.y,q.z))>.14)
 }
 console.log('Factory bounds, planted defects caught in all districts',Object.fromEntries(totals),'camera samples',samples)
}
