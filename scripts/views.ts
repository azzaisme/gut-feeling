import {T,sky,clock} from '../src/art'
import {slime} from '../src/goop'
import {world} from '../src/world'
import {optics,reflectFactory} from '../src/optics'
import {defs,get,newGame} from '../src/sim'
import {machine,organism,tube} from '../src/life'
import {skies,campaign} from '../src/campaign'
const renderer=new T.WebGLRenderer({preserveDrawingBuffer:true})
renderer.setSize(960,540)
renderer.autoClear=false
renderer.info.autoReset=false
const cam=new T.PerspectiveCamera(75,960/540,.044,100)
cam.position.set(0,1.79,6.66)
cam.rotation.set(-.04,0,0,'YXZ')
cam.updateMatrixWorld()
const scene=new T.Scene(),land=world(scene),finish=optics(renderer)
const models=Object.fromEntries(Object.keys(defs).map(k=>[k,machine(k)])),cache={}
import {nurseryLights} from '../src/cradle'
import {throat} from '../src/habitat'
import {bake} from '../src/art'
import {signature} from '../src/districts'
let transparent
function sprite(i){
 if(!transparent){
  transparent=new T.WebGLRenderer({alpha:true,preserveDrawingBuffer:true,antialias:true})
  transparent.setSize(1024,512)
 }
 const bank=new T.Scene(),lens=new T.OrthographicCamera(-16,16,14,-2,.1,60)
 lens.position.z=8
 if(i)signature(bank,i)
 else{
  throat(bank,0)
  bake(bank)
  const lamps=nurseryLights()
  lamps.passage(bank)
  lamps.update(2,.35,true)
 }
 transparent.render(bank,lens)
 return transparent.domElement.toDataURL('image/webp',.89)
}
const stations={
 atlas:[0,2.4,-4,0,.19],
 sprite:[0,0,0,0,0],
 start:[0,1.79,6.66,0,-.04],
 resident:[-2.5,1.79,5.24,.036,-.52],
 relays:[0,1.79,-6.5,0,.29],
 threshold:[0,1.79,-9.9,0,.48],
 bank:[7,1.79,-5,-.25,.38],
 west:[-7.3,1.79,.1,1.47,.13],
 reverse:[0,1.79,-6,Math.PI,0]
}
window.sample=async(i,economy=false,station='start',recovery=35)=>{
 if(!Number.isInteger(i)||!skies[i]||!Object.hasOwn(stations,station)||!Number.isFinite(recovery)||recovery<0||recovery>100)throw Error('Invalid district, camera or recovery')
 const [x,y,z0,yaw,pitch]=stations[station]
 cam.position.set(x,y,z0)
 cam.rotation.set(pitch,yaw,0,'YXZ')
 cam.updateMatrixWorld()
 const name=skies[i]
 if(!cache[name])cache[name]=await new T.TextureLoader().loadAsync(name+'.png')
 sky.value=cache[name];sky.value.wrapS=sky.value.wrapT=T.MirroredRepeatWrapping
 if(station==='sprite')return [{calls:1,triangles:0},sprite(i)]
 const w=station==='atlas'?480:960
 if(renderer.domElement.width!==w)renderer.setSize(w,w*9/16)
 const local=new T.Group();scene.add(local)
 const z=campaign(newGame(i,6)).zones[0],gel=slime(null,z)
 z.recovery=recovery
 clock.value=z.time=2
 for(let n of z.nodes)organism(local,n,models[n.kind]).anim(2,z)
 for(let l of z.links)tube(local,get(z,l.from),get(z,l.to),l).anim(2,z)
 reflectFactory(local)
 const zones=station==='relays'?Array.from({length:12},()=>({voyage:{relay:true}})):undefined
 land(2,cam.position,z,false,undefined,zones);gel.animate(2,cam.position)
 renderer.info.reset();finish(scene,cam,gel.root,economy)
 scene.remove(local)
 return [renderer.info.render,station==='atlas'?renderer.domElement.toDataURL('image/webp',.84):renderer.domElement.toDataURL()]
}

// Offline cut uses the production renderer, real machines and field plans.
import {shotPose} from '../src/shots'
import {layout} from '../src/plans'
import {metabolism,baseMix} from '../src/metabolism'
let set
window.take=async(shot,frame,frames)=>{
 const i=[0,0,0,1,2][shot]
 if(!frame){
  if(set)scene.remove(set.local)
  const local=new T.Group();scene.add(local)
  const name=skies[i]
  if(!cache[name])cache[name]=await new T.TextureLoader().loadAsync(name+'.webp')
  sky.value=cache[name];sky.value.wrapS=sky.value.wrapT=T.MirroredRepeatWrapping
  let z=campaign(newGame(i,6)).zones[0]
  z.bio=200
  if(shot>0)z=layout(z,i,{x:0,z:6.66}).s
  const gel=slime(null,z)
  const actors=z.nodes.map(n=>organism(local,n,models[n.kind]))
  for(let l of z.links)actors.push(tube(local,get(z,l.from),get(z,l.to),l))
  reflectFactory(local)
  set={z,local,actors,gel}
 }
 const {z,actors,gel}=set,t=shot*3+frame/24
 const pose=shotPose(shot,frame/(frames-1))
 cam.position.set(pose.x,pose.y,pose.z);cam.rotation.set(pose.pitch,pose.yaw,0,'YXZ')
 cam.updateMatrixWorld()
 clock.value=t
 while(z.time<22+frame/24){
  z.time+=.25
  metabolism(z,{id:'normal',food:1.5,water:1,mix:baseMix,dry:0,demand:1,pressure:0})
 }
 for(const a of actors)a.anim(t,z,(frame%6)/24)
 land(t,pose,z);gel.animate(t,pose);finish(scene,cam,gel.root)
 return renderer.domElement.toDataURL('image/jpeg',.96)
}
