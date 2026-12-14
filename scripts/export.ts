import {specimens} from '../src/specimens'
import {mirrorPose,reflectFactory} from '../src/optics'
import {immuneModels} from '../src/immune'
import {crown} from '../src/habitat'
import {campaign} from '../src/campaign'
import {swimmer} from '../src/swarm'
import {T,bake,group,v,orb,range,rand} from '../src/art'
import {machine,biomass,organism,tube} from '../src/life'
import {world,field,friend} from '../src/world'
import {scanner,brain,cable} from '../src/equipment'
import {newGame,defs} from '../src/sim'
import {flower} from '../src/garden'
import fs from 'node:fs'
const where=process.argv[2]||'/tmp/gut-art'
fs.mkdirSync(where,{recursive:true})
const mock={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:d=>fs.writeFileSync(where+'/noise.bin',d.data),createRadialGradient:()=>({addColorStop(){}}),fillRect(){}}
globalThis.document={createElement:()=>({getContext:()=>mock})}
let id=0,programs=[],code=new Map(),draw=[],results=[]
function output(root,name,cam,w,h){
 cam.updateMatrixWorld()
 root.updateMatrixWorld()
 let items=[]
 root.traverseVisible(m=>{
  if(!cam.layers.test(m.layers)||!m.isMesh||!m.material?.isShaderMaterial)return
  let {geometry:g,material:mat}=m
  if(!code.has(mat)){
    let uni={};for(let [key,{value}] of Object.entries(mat.uniforms)){
     if(value?.toArray)uni[key]=value.toArray();else if(typeof value==='number')uni[key]=value
    }
    code.set(mat,programs.length);programs.push({vert:mat.vertexShader,frag:mat.fragmentShader,uni})
  }
  let data={}
  for(let key of ['position','normal','tissue']){
   let a=g.attributes[key]
   if(!a)continue
   let p=where+'/'+id++ +'.bin';fs.writeFileSync(p,a.array);data[key]=p
  }
  if(!g.index)return
  let index=where+'/'+id++ +'.bin';fs.writeFileSync(index,new Uint32Array(g.index.array))
  items.push({program:code.get(mat),data,index,alpha:mat.transparent,back:mat.side===T.BackSide,modelMatrix:m.matrixWorld.elements,modelViewMatrix:new T.Matrix4().multiplyMatrices(cam.matrixWorldInverse,m.matrixWorld).elements})
 })
 items.sort((a,b)=>Number(a.alpha)-Number(b.alpha))
 results.push({w,h,name,items,projectionMatrix:cam.projectionMatrix.elements,viewMatrix:cam.matrixWorldInverse.elements,cameraPosition:cam.position.toArray()})
}
function sprite(m,name,X=1,Y=1,ax=0,ay=0,az=0){
 const g=group(null)
 g.add(m);m.rotation.set(ax,ay,az,'YXZ')
 let box=new T.Box3().setFromObject(m),size=box.getSize(v()),c=box.getCenter(v())
 m.position.sub(c)
 const a=size.x*.517,b=size.y*.517
 const cam=new T.OrthographicCamera(-a,a,b,-b,.1,36)
 cam.position.z=9
 let y=Math.round(768*b/Math.max(a,b)),x=Math.round(768*a/Math.max(a,b))
 output(g,name,cam,x,y)
}
const scene=new T.Scene()
const models={}
for(let k in defs)models[k]=machine(k)
let s=campaign().zones[0]
world(scene)(1,{x:0,z:6.66},s)
for(let n of s.nodes){let o=organism(scene,n,models[n.kind]);reflectFactory(o.g);o.anim(1,s)}
for(let l of s.links){let o=tube(scene,s.nodes.find(n=>n.id===l.from),s.nodes.find(n=>n.id===l.to),l);reflectFactory(o.g);o.anim(.1,s)}
for(let b of s.buds){let a=biomass();reflectFactory(a);scene.add(a);a.position.set(b.x,0,b.z)}
specimens(scene)(1,s,{found:[]})
const cam=new T.PerspectiveCamera(62.32,16/9,.044,100)
cam.position.set(0,1.79,6.66);cam.rotation.x=-.04
const mirror=new T.PerspectiveCamera()
mirrorPose(cam,mirror)
output(scene,'reflection',mirror,800,450)
output(scene,'scene',cam,1600,900)
const plane=new T.OrthographicCamera(-15,15,15,-15,.1,70);plane.position.y=20;plane.rotation.x=-Math.PI/2;const floor=group(null);floor.add(scene.children[0]);output(floor,'floor',plane,2048,2048)
for(let k in defs)sprite(models[k],k,1,1,.077)
for(let i=0;i<4;i++)sprite(crown(null,i,2),'crown'+i,1,1,.05)
for(let i=0;i<3;i++)sprite(flower(group(null),i),'flower'+i,1,1,.161)
for(let i=0;i<3;i++)sprite(swimmer(i),'swimmer'+i)
for(let [k,m] of Object.entries(immuneModels()))sprite(m,k)
sprite(biomass(),'bud',1,1,.15)
for(let [k,fn] of Object.entries({gather:scanner,link:cable,brain,hand:scanner})){
 let n=group(null);fn(n);bake(n)
 if(k==='hand')sprite(n,k,1,1,-.64,-.38,.842)
 else sprite(n,k,1,1,0,0,k==='gather'?-.658:0)
}
for(let i=0;i<4;i++){
 let a=group(null)
 field(a,0,0,0,1,i,true);bake(a);sprite(a,'field'+i,1,1,.22)
}
for(let j=0;j<5;j++){
 let a=group(null)
 friend(a,0,0,0,.49,[0x62eece,0x94d8ff,0xffcf57,0xd486ff,0xfc82a9][j],j,0)
 bake(a);sprite(a,'friend'+j,1,1,.051)
}
fs.writeFileSync(where+'/index.json',JSON.stringify({programs,results}))
