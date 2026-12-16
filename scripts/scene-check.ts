import {auditFactories} from "./factory-audit"
import {membranePath,membraneState,laneOffset} from '../src/belts'
import {greeting} from '../src/resident'
import {specimens} from '../src/specimens'
// Exercise the actual Three.js hierarchy without requiring a display or GPU.
import assert from 'node:assert/strict'
import {T,dispose,mesh,bake,tissue} from '../src/art'
import {world,walkFactory} from '../src/world'
import {machine,organism,tube} from '../src/life'
import {campaign} from '../src/campaign'
import {defs,add,newGame,get} from '../src/sim'
import {slime} from '../src/goop'
import {patrol} from '../src/immune'
const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},createRadialGradient:()=>({addColorStop(){}}),fillRect(){}}
globalThis.document={createElement:()=>({getContext:()=>ctx})}
const scene=new T.Scene(),land=world(scene),guard=patrol(scene),pose={x:0,y:1.79,z:6.66,yaw:0,pitch:0}
const fieldwork=specimens(scene)
const models=Object.fromEntries(Object.keys(defs).map(k=>[k,machine(k)]))
auditFactories(models)
// Probe actual baked collars. Reject a frozen full-size collar close to the eye,
// and also check that it returns to full size as the player moves away.
{
 const z=newGame(),l=z.links[0],root=new T.Group()
 const pipe=tube(root,get(z,l.from),get(z,l.to),l)
 const ends=pipe.g.children.filter(m=>m.isGroup&&m.position.length()>0)
 assert.equal(ends.length,2)
 for(const end of ends){
  const eye=end.position.clone().add(new T.Vector3(0,.6,0))
  function radius(){
   end.updateWorldMatrix(true,true)
   let r=0
   end.traverseVisible(m=>{
    if(!m.isMesh)return
    const p=m.geometry.attributes.position,v=new T.Vector3()
    for(let i=0;i<p.count;i++)r=Math.max(r,v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).distanceTo(end.position))
   })
   return r
  }
  const normal=radius()
  const clear=()=>radius()>0&&radius()<eye.distanceTo(end.position)*.3
  assert.ok(normal>.31&&!clear(),'uncorrected collar must fail')
  pipe.anim(1,z,0,eye)
  assert.ok(clear(),'close collar blocks camera')
  pipe.anim(2,z,0,pose)
  assert.ok(Math.abs(radius()-normal)<1e-6)
 }
 dispose(root)
 console.log('Both pipe collars passed near-camera and return probes')
}
// Probe baked vertices after world transforms, independently of design bounds.
function envelope(root){
 root.updateWorldMatrix(true,true)
 const p=new T.Vector3()
 let bottom=Infinity,outer=0,inner=Infinity,count=0
 root.traverseVisible(m=>{
  if(!m.isMesh||m.isInstancedMesh)return // drifting particles have no collision
  const pos=m.geometry.attributes.position
  for(let j=0;j<pos.count;j++){
   p.fromBufferAttribute(pos,j).applyMatrix4(m.matrixWorld)
   bottom=Math.min(bottom,p.y);count++
   if(p.y>=1.55&&p.y<=3.1){
    const r=p.x*p.x+p.z*p.z
    outer=Math.max(outer,r);inner=Math.min(inner,r)
   }
  }
 })
 assert.ok(count>0)
 return {bottom,outer:Math.sqrt(outer),inner:Math.sqrt(inner)}
}
function checkBody(model,kind){
 const {bottom,outer}=envelope(model)
 assert.ok(bottom<=.01&&bottom>=-.15,kind+' footing '+bottom)
 assert.ok(outer<defs[kind].r+.20,kind+' intrudes on camera '+outer)
}
// A negative transform baked into positions reverses vertex winding.
for(const indexed of [true,false]){
 const root=new T.Group(),box=new T.BoxGeometry()
 mesh(root,indexed?box:box.toNonIndexed(),tissue).scale.x=-1
 const geo=bake(root).children[0].geometry
 const point=j=>new T.Vector3().fromBufferAttribute(geo.attributes.position,geo.index.getX(j))
 for(let j=0;j<geo.index.count;j+=3){
  const normal=new T.Vector3().fromBufferAttribute(geo.attributes.normal,geo.index.getX(j))
  assert.ok(point(j+1).sub(point(j)).cross(point(j+2).sub(point(j))).dot(normal)>0)
 }
}
const planted=models.vent.clone()
planted.position.y=.3
assert.throws(()=>checkBody(planted,'vent'),/footing/)
planted.position.y=0;planted.scale.set(1.5,1,1.5)
assert.throws(()=>checkBody(planted,'vent'),/intrudes/)
for(const [kind,model] of Object.entries(models))checkBody(model,kind)
function checkBank(root){
 const {inner}=envelope(root)
 assert.ok(Number.isFinite(inner)&&inner>11.45,'skyline intrudes on camera '+inner)
}
const twig=new T.Mesh(new T.BoxGeometry(.1,.25,.1))
twig.position.set(11.3,2,0)
assert.throws(()=>checkBank(twig),/skyline/)

function walkCheck(nodes,player,dx,dz){
 walkFactory(player,nodes,dx,dz)
 assert.ok(Math.hypot(player.x,player.z)<=11.340001)
 for(const n of nodes)assert.ok(Math.hypot(player.x-n.x,player.z-n.z)>=defs[n.kind].r+.289999)
 return player
}
const valve={kind:'valve',x:0,z:0}
walkCheck([valve],{x:0,z:0},0,0)
assert.ok(walkCheck([valve],{x:-3,z:0},6,0).x<0)
const pair=[{...valve,x:-.8},{...valve,x:.8}]
for(const order of [pair,pair.slice().reverse()]){
 const player={x:0,z:2}
 for(let i=0;i<80;i++)walkCheck(order,player,0,-.06)
 assert.ok(player.z>0&&player.z<.6)
}
walkCheck([{kind:'digester',x:9.14,z:0}],{x:11.28,z:0},.6,0)
assert.ok(walkCheck([],{x:10,z:0},1,0).x>10.42)
// Removing one organism must not discard its siblings' GPU buffers.
const probeState=campaign(newGame()).zones[0]
// Verify the real render graph and the simulation-driven belt readout.
{
 const beltState=newGame(),[a,b]=beltState.nodes
 const l={key:'food',rate:0,count:0,last:-100}
 const path=membranePath(a,b,false)
 assert.ok(path.path.getPointAt(0).equals(path.A)&&path.path.getPointAt(1).distanceTo(path.B)<1e-7)
 assert.ok(path.path.getPoint(.5).y<.4,'standard belts should hug the lining')
 assert.ok(membranePath(a,b,true).path.getPoint(.5).y>path.path.getPoint(.5).y+2)
 assert.ok(membranePath(a,b,false,laneOffset(1,1,2)).path.getPoint(.5).distanceTo(path.path.getPoint(.5))>.6)
 assert.equal(laneOffset(1,2,1),-laneOffset(1,1,2))
 const belt=tube(scene,a,b,l)
 let mat,materialDisposed=false,geometryDisposed=false
 belt.g.traverse(o=>{
  if(!o.userData.uniqueMaterial)return
  mat=o.material
  assert.equal(o.geometry.attributes.axis.count,o.geometry.attributes.position.count)
  assert.equal(o.geometry.attributes.masks.count,o.geometry.attributes.position.count)
  assert.ok(o.geometry.attributes.masks.array.some((v,i)=>i%2&&v===1),'the channel needs a distinct wet bed')
  assert.ok(o.geometry.attributes.position.array.every(Number.isFinite))
  o.material.addEventListener('dispose',()=>materialDisposed=true)
  o.geometry.addEventListener('dispose',()=>geometryDisposed=true)
 })
 assert.equal(membraneState(beltState,a,b,l),'Waiting for food')
 l.rate=2;l.count=1
 belt.anim(.14,beltState,0)
 assert.ok(mat.uniforms.drive.value>0)
 belt.anim(.15,beltState,0,null,true)
 assert.equal(mat.uniforms.drive.value,0)
 l.rate=0;b.inv.food=1e6
 belt.anim(2,beltState,0)
 assert.equal(mat.uniforms.jam.value,1)
 assert.equal(membraneState(beltState,a,b,l),'Destination full')
 dispose(belt.g)
 assert.ok(materialDisposed&&geometryDisposed)
}
const probe=organism(scene,probeState.nodes[0],models.collector)
let shared=0,released=0
probe.g.traverse(o=>{
 if(!o.isMesh||!o.userData.done)return
 if(o.parent===probe.art){
  shared++
  o.geometry.addEventListener('dispose',()=>assert.fail('released shared geometry'))
 }else o.geometry.addEventListener('dispose',()=>released++)
})
dispose(probe.g)
assert.ok(shared>0&&released>0)
// The title previews full recovery. Entering play, improving and relapsing
// must reuse the same residents and leave a fresh Cradle sparse again.
const neighbours=()=>scene.children.filter(o=>o.name==='flora-friend'&&o.visible)
land(0,pose,probeState,true,undefined,undefined,1)
const thriving=neighbours()
assert.ok(thriving.length>=8)
for(const [recovery,count] of [[55,1],[90,thriving.length],[35,1]]){
 probeState.recovery=recovery
 land(0,pose,probeState,true)
 assert.equal(neighbours().length,count)
 assert.ok(neighbours().every(n=>thriving.includes(n)))
}
land(0,pose,probeState)
const resident=scene.children.find(o=>o.name==='flora-friend'&&o.visible)
assert.ok(resident)
const respond=greeting()
respond(0,.1,0,2,false)
assert.ok(respond(.75,.1,0,2,false).lift>1)
assert.equal(respond(2,.1,0,2.75,false).lift,0)
assert.equal(respond(2.75,.1,0,2,false).lift,0)
respond(3,.1,0,4,false)
respond(4,.1,0,2,false)
assert.ok(respond(4.75,.1,0,2,false).lift>1)
assert.equal(respond(4.75,.1,0,2,true).lift,0)
const {x,z}=resident.position
add(probeState,'fork',x,z)
land(.1,pose,probeState)
assert.equal(resident.visible,false)
probeState.nodes.pop()
land(.2,pose,probeState)
assert.equal(resident.visible,true)
const visitor={...pose,x,z:z+1.5}
const rig=resident.children[0].children[0].geometry
const vertices=rig.attributes.position
land(.24,pose,probeState,true)
const neutral=vertices.array.slice()
for(let j=0;j<120;j++)land(.3+j/120,visitor,probeState)
assert.ok(vertices.array.some((v,j)=>Math.abs(v-neutral[j])>.04))
assert.ok(vertices.updateRanges.length>0&&vertices.updateRanges.length<=8)
land(1.4,visitor,probeState,true)
assert.ok(vertices.array.every((v,j)=>Math.abs(v-neutral[j])<.00001))
const pearls=scene.getObjectByName('relay-pearls')
assert.equal(pearls.visible,false)
const regions=Array.from({length:12},()=>({voyage:{relay:false}}))
for(const [i,count] of [[4,1],[6,2],[5,14],[7,26],[8,27],[9,39],[10,40],[11,52]]){
 regions[i].voyage.relay=true
 land(1.6,pose,probeState,false,undefined,regions)
 assert.equal(pearls.count,count)
}
land(1.7,pose,probeState)
assert.equal(pearls.visible,false)
console.log('Greeting, reduced motion and bounded buffer updates passed')
console.log('Model contact, camera clearance, resident occupancy, disposal and movement probes passed')
for(const i of [0,1,2,3,4,5,6,7,8,9,10,11,0]){
 const z=campaign(newGame(i,6)).zones[0],local=new T.Group()
 scene.add(local)
 for(const [j,k] of Object.keys(defs).entries()){
  const n=add(z,k,j%6-3,Math.floor(j/6))
  if(defs[k].storage)n.inv.water=18
  if(defs[k].yield)n.traits=[0,2]
  n.charge=78
 }
 const anim=z.nodes.map(n=>organism(local,n,models[n.kind]))
 z.voyage={level:5}
 z.wild={kind:'colony',size:55}
 for(const l of z.links)l.raised=true
 for(const l of z.links)anim.push(tube(local,get(z,l.from),get(z,l.to),l))
 const gel=slime(local,z)
 for(const t of [1,9,17]){
  z.time=t;z.recovery=t*5
  for(const a of anim)a.anim(t,z)
  fieldwork(t,z,{found:t===17?[0,1,2]:[]});land(t,pose,z,t===17);guard(z,t,pose);gel.animate(t,pose)
  scene.updateMatrixWorld(true)
  const banks=scene.children.filter(o=>o.name==='district-skyline'&&o.visible)
  assert.equal(banks.length,1)
  checkBank(banks[0])
  const landmark=banks[0].getObjectByName('landmark-'+i)
  assert.equal(!!landmark,i!==0)
  if(landmark)assert.ok(landmark.scale.y>.6&&landmark.scale.y<1.2)
  const tunnel=banks[0].getObjectByName('amber-passage')
  assert.equal(!!tunnel,i===0)
  if(tunnel){
   const {position,uv}=tunnel.geometry.attributes
   for(let j=0;j<position.count;j++){
    assert.ok(position.getZ(j)<-13)
    if(uv.getY(j)===1)assert.ok(Math.abs(position.getX(j)-3)<1e-5&&Math.abs(position.getY(j)-3.6)<1e-5)
   }
  }
  scene.traverseVisible(m=>{
   assert.ok(m.matrixWorld.elements.every(Number.isFinite),m.type)
   if(m.isInstancedMesh)assert.ok(m.instanceMatrix.array.every(Number.isFinite))
   if(t===1&&m.geometry)assert.ok(m.geometry.attributes.position.array.every(Number.isFinite))
  })
 }
 scene.remove(local)
 console.log('Scene passed',i,Object.keys(models).length,'models')
}

import {hand} from '../src/equipment'
import {stance} from '../src/stride'
const draw=hand(models)
const renderer={clearDepth(){},render(scene,cam){
 scene.updateMatrixWorld(true)
 scene.traverseVisible(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)))
 assert.ok(cam.projectionMatrix.elements.every(Number.isFinite))
}}
for(const mode of ['gather','link',...Object.keys(models),'gather']){
 for(const time of [0,.2,1])draw(renderer,1.77,time,.3,.5,{...stance(),zoom:time,swap:time},mode,false)
}
console.log('Tool transitions passed')

import {mirrorPose} from '../src/optics'
const eye=new T.PerspectiveCamera(76,1.8,.044,100),mirror=new T.PerspectiveCamera()
eye.position.set(1.7,2.1,-3)
for(const pitch of [-1.4,-.2,.1,.8])for(const yaw of [0,1.1,3.7]){
 eye.rotation.set(pitch,yaw,.017,'YXZ');eye.updateMatrixWorld()
 mirrorPose(eye,mirror)
 const p=new T.Vector3(1,0,5),a=p.clone().project(eye),b=p.project(mirror)
 assert.ok(Math.abs(a.x-b.x)+Math.abs(a.y+b.y)<1e-7)
}
console.log('Wet floor alignment passed')
