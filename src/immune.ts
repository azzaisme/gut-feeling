import {group,orb,face,glass,bake,TAU,glow,curve} from './art'
// Swarms are a direct readout of the regional bloom and beacon.
export function immuneModels(){
 const bug=group(null),cell=group(null)
 orb(bug,0x703680,0,0,0,.36,.32,.34,.12,24)
 orb(bug,glass(0xce56ff,.22),0,0,0,.4,.36,.4)
 for(let j=0;j<10;j++){
  let a=group(bug);a.rotation.z=TAU*j/10
  orb(a,0x99308b,0,.399,0,.037,.13,.042,.15)
  orb(a,0xee78ff,0,.525,0,.07,.075,.07,.62)
 }
 for(let sign of [-1,1]){
  orb(bug,0xf2ff6a,sign*.13,.03,.325,.081,.045,.035,.89).rotation.z=.48*sign
  orb(bug,0x301134,sign*.121,.03,.36,.019,.04,.015)
 }
 curve(bug,0xffa4ed,[[-.08,-.135,.31],[0,-.109,.33],[.08,-.135,.31]],.012,.14,10)
 orb(cell,glass(0xb9fffa,.39),0,0,0,.53,.49,.53)
 for(let i=0;i<9;i++){
  let a=group(cell);a.rotation.z=TAU*i/9
  orb(a,0xe8fff4,0,.325,0,.203,.209,.24,.27)
 }
 orb(cell,0x70ddf6,0,0,0,.39,.39,.39,.31)
 face(cell,0,.02,.4,.49)
 bake(bug);bake(cell)
 return {bug,cell}
}
export function orbit(s,i,t,p){
 const patch=i<24?s.patches[Math.floor(i/3)]:s.patches.find(a=>a.id===s.order?.id)
 if(!patch)return
 let u=i>=24?1-s.order.eta/4:1,angle=t*(i>=24?1.9:.55)+i*2.094
 const x=-8*(1-u)+u*(patch.x+(i>=24?.86:.32)*Math.cos(angle)),z=patch.z*u+.55*Math.sin(angle)
 const y=1+.25*Math.sin(angle*2)+Math.sin(u*Math.PI)*2
 const r=(i>=24?.86:Math.min(1,.2+patch.strength/38))*(.75+.08*Math.cos(angle*3))*Math.min(1,Math.hypot(p.x-x,p.z-z)*.52)
 return {x,y,z,r,angle}
}
export function patrol(scene){
 const {bug,cell}=immuneModels()
 const squad=Array.from({length:27},(_,i)=>{
  const a=group(scene);a.add((i<24?bug:cell).clone())
  glow(a,0,0,0,i<24?0xfa4bcc:0x7bfff1,2,.26);return a
 })
 return (s,t,p)=>{
  for(let [i,a] of squad.entries()){
   const q=orbit(s,i,t,p)
   a.visible=!!q
   if(!q)continue
   const {x,y,z,r,angle}=q
   a.position.set(x,y,z)
   a.rotation.y=Math.atan2(p.x-x,p.z-z);a.rotation.z=.25*Math.sin(angle)
   a.scale.setScalar(r)
  }
 }
}
