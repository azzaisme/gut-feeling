import {jellyMaterials,lip} from './mucus'
import {T,group,bake,lathe,orb,glass,ring,TAU,curve,v} from './art'
import {defs,get} from './sim'
export function sources(s){
 const all=[]
 for(let n of s.nodes){
  const d=defs[n.kind]
  const [radius,height,count]=({digester:[1.38,.68,15],collector:[1.178,2.54,15],fermenter:[.8,1.96,11],colony:[1.14,.68,13],vent:[.73,.37,7]})[n.kind]||[d.fixed?.52:d.pass?.61:1,d.fixed?1:d.storage?1.63:.56,d.fixed?4:d.pass?6:11]
  for(let i=0;i<count;i++){
   let seed=n.id*53+i*13.34,a=(i+.266*Math.sin(seed*8))*TAU/count
   let r=radius+(n.kind==='digester'?.19:.035)
   all.push([n.x+Math.sin(a)*r,height,n.z+Math.cos(a)*r,seed,n.kind==='digester'||n.kind==='collector'?0:1,.052+.119*Math.cos(seed*3.22)**4])
  }
  if(n.kind==='digester'){
   for(let j=0;j<9;j++){
    let a=j*TAU/9
    all.push([n.x+Math.sin(a)*.48,3.389,n.z+Math.cos(a)*.48,j*7.42,0,.077])
   }
  }
 }
 for(let l of s.links){
  let a=get(s,l.from),b=get(s,l.to),vec=v(b.x-a.x,0,b.z-a.z).normalize()
  let A=v(a.x,defs[a.kind].height*.38,a.z).addScaledVector(vec,defs[a.kind].r*.754)
  let B=v(b.x,defs[b.kind].height*.4,b.z).addScaledVector(vec,-defs[b.kind].r*.758)
  let mid=A.clone().lerp(B,.5);mid.y+=Math.min(1.08,A.distanceTo(B)*.29)
  let line=new T.CatmullRomCurve3([A,A.clone().lerp(mid,.34).setY(A.y+.09),mid,mid.clone().lerp(B,.34).setY(B.y+.097),B])
  for(let j=0;j<4;j++){
   let p=line.getPointAt(.173+j*.223)
   all.push([p.x,p.y-.118,p.z,l.id*99+j*4.36,1,.066+.043*Math.sin(l.id+j)**2])
  }
 }
 return all
}
export function dropState(t,id,y,w){
 const u=(t/(6+Math.abs(Math.cos(id))*6)+Math.abs(Math.sin(id*13.85)))%1
 const hanging=Math.min(.71*y,w*(.84+5.4*Math.abs(Math.sin(id*7.3))**5))
 const stretch=Math.max(0,Math.min(1,(u-.59)/.154))
 const len=hanging*(.67+.33*Math.sin(u*3.1)+.37*stretch**3)
 const age=(u-.744)*8,flight=Math.sqrt(Math.max(.001,y-hanging*1.27)/4)
 return {len:age<0?len:hanging*(.42+.25*Math.min(1,age/2)),age,fall:y-hanging*1.27-4*age*age,splash:(age-flight)*2.1}
}
export function slime(scene,s){
 const root=group(null);for(let n of s.nodes)lip(root,n)
 const forms=[0xffc84e,0xacffb9].map((color,k)=>{
  const g=group(null)
  const pts=[[0,-1.04],[.31,-1.019],[.48,-.95],[.51,-.87],[.39,-.79],[.23,-.64],[.22,-.47],[.29,-.33],[.48,-.19],[.89,-.093],[1.37,-.027],[1.78,.025],[1.78,.084],[0,.117]]
  lathe(g,jellyMaterials[k],0,0,0,pts,0,24)
  return bake(g)
 })
 let blob=group(null);orb(blob,glass(0xcaffaa,.64),0,0,0,.56,.88,.56,0,12);orb(blob,0xffffdf,-.208,.32,.479,.103,.18,.081,1,7);bake(blob)
 let wave=group(null);ring(wave,glass(0xffebac,.62),0,0,0,1,.048);bake(wave)
 const pools=[]
 for(let k=0;k<2;k++){
  let list=sources(s).filter(o=>o[4]===k)
  if(!list.length)continue
  function instances(model){
   return model.children.map(a=>{
    const batch=new T.InstancedMesh(a.geometry,model===blob&&a.material.transparent?jellyMaterials[k]:a.material,list.length)
    batch.frustumCulled=false;batch.renderOrder=a.renderOrder;root.add(batch);return batch
   })
  }
  pools.push({list,strands:instances(forms[k]),drops:instances(blob),waves:instances(wave)})
 }
 const m=new T.Object3D()
 function stamp(set,i,x,y,z,r,sy,angle){
  m.position.set(x,y,z);m.scale.set(r,sy,r);m.rotation.y=angle;m.updateMatrix()
  for(let b of set)b.setMatrixAt(i,m.matrix)
 }
 return {root,animate(t,p){
  for(let {list,strands,drops,waves} of pools){
   for(let [i,[x,y,z,id,k,w]] of list.entries()){
    const {len,age,fall,splash}=dropState(t,id,y,w)
    let angle=Math.atan2(p.x-x,p.z-z)
    stamp(strands,i,x,y,z,w,len,angle)
    stamp(drops,i,x,age>=0&&fall>0?fall:-4,z,w,w*1.32,angle)
    stamp(waves,i,x,splash>=0&&splash<1?.023:-4,z,.032+.39*Math.max(0,splash),.047,0)
   }
   for(let b of [...strands,...drops,...waves])b.instanceMatrix.needsUpdate=true
  }
 }}
}
