import {specimens} from '../src/specimens'
// Exercise the actual Three.js hierarchy without requiring a display or GPU.
import assert from 'node:assert/strict'
import {T} from '../src/art'
import {world} from '../src/world'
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
 z.wild={kind:'colony',size:55}
 for(const l of z.links)l.raised=true
 for(const l of z.links)anim.push(tube(local,get(z,l.from),get(z,l.to),l))
 const gel=slime(local,z)
 for(const t of [1,9,17]){
  z.time=t;z.recovery=t*5
  for(const a of anim)a.anim(t,z)
  fieldwork(t,z,{found:t===17?[0,1,2]:[]});land(t,pose,z);guard(z,t,pose);gel.animate(t,pose)
  scene.updateMatrixWorld(true)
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
