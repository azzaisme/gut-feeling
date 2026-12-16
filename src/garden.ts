import {sprout} from './recovery'
import {group,leaf,orb,curve,glow,bake,shade,TAU,range,rand} from './art'
export const bank=z=>-.32-.195*z+.42*Math.sin(z*1.24)
export const beds=[]
for(let i=0;i<36;i++){
 const z=-8+i*.46,sign=i%2?1:-1
 beds.push([bank(z)+sign*(.51+.1*Math.cos(i*7)),z,.14+.19*(1+Math.sin(i*21))*.5,i%3,i%5===1?0:.36+(i%7)*.092])
}
for(let i=0;i<40;i++){
 let a=2.4*i,r=7.2+Math.sin(i*4.51)*2.44
 beds.push([r*Math.sin(a),r*Math.cos(a),.48+.49*(.5+.5*Math.sin(i*5.3)),i%3,.24+i%8*.103])
}
beds.push([-3.52,2.66,.83,1,0],[4.19,1.84,.94,2,0],[-1.96,4.4,.59,0,0],[2.64,3.62,.77,1,0],[-4.33,-2.63,1.2,2,0],[1.6,-3.76,1.24,0,0])
export function flower(root,k){
 const colors=[[0x108697,0x4ee5cd,0xffec94],[0x862e80,0xf486c7,0xffc268],[0x538129,0xb6ea4c,0x9efbff]][k]
 for(let j=0;j<11;j++)leaf(root,colors[j%2],0,0,0,.35+.27*rand(),.064,.62+rand()*.89,j*2.4)
 for(let j=0;j<9;j++){
  let a=j*2.4,h=.55+.71*rand(),x=.43*Math.cos(a),z=.43*Math.sin(a)
  curve(root,colors[1],[[0,.012,0],[x*.43,h*.58,z*.44],[x,h,z]],.012,.41,7,4)
  orb(root,colors[2],x,h,z,.053,.089,.053,.99,9)
  orb(root,0xfff4c2,x,h+.033,z,.035,.049,.035,1,7)
 }
 return bake(root)
}
export function garden(scene){
 const models=[0,1,2].map(k=>flower(group(null),k))
 const spots=beds.map(([x,z,r,k,gate])=>{
  let q=group(scene,x,0,z);q.add(models[k].clone())
  if(r>.4){glow(q,0,.87,0,[0xffdc72,0xff819e,0x39ffc2][k],1.34,.39);shade(q,0,0,1.37,1.13,.81)}
  return {q,x,z,r,gate,age:0}
 })
 const stones=group(scene)
 for(let i=0;i<228;i++){
  let z=range(-9,9),r=range(.027,.117)
  orb(stones,[0xcf6571,0xef9781,0xffbc87,0xb13458][i%4],bank(z)+(i%2?1:-1)*range(.32,.49),-.018,z,r,r*.77,r*1.41,.07,9)
 }
 bake(stones)
 return (s,t,h,growth=1)=>{
  for(let a of spots){
   let {q,x,z,r,gate}=a
   const size=s.index===0?sprout(growth,gate*.79):Number(h>=gate)
   q.visible=size>.01&&!s.nodes.some(n=>Math.hypot(n.x-x,n.z-z)<1.14)
   if(!q.visible){a.age=0;continue}
   let age=Math.min(1,(t-(a.age||=t))*.92)
   q.scale.setScalar(r*(s.index===0?size:gate===0?1:.01+age*age*(3-2*age)))
   q.rotation.z=.119*Math.sin(t*1.77+z)+.062*Math.sin(t+x)
  }
 }
}
