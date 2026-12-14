import {group,orb,face,glass,bake,TAU,glow,curve} from './art'
// Swarms are a direct readout of the regional bloom and beacon.
export function patrol(scene){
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
 const squad=Array.from({length:24},(_,i)=>{
  const a=group(scene);a.add((i%3?bug:cell).clone())
  glow(a,0,0,0,i%3?0xfa4bcc:0x7bfff1,2,.26);return a
 })
 return (s,t,p)=>{
  for(let [i,a] of squad.entries()){
   let j=Math.floor(i/3),hostile=i%3,theta=j*2.4+t*.18,r=6.5+2*Math.cos(j+t*.36)
   let size=hostile?Math.max(0,Math.min(1,(s.bloom-j*11)/13)):s.immune?.79:0
   a.visible=size>.01
   if(!a.visible)continue
   let orbit=theta+t*1.7+i*2.1,delta=hostile?.61:s.bloom>3?1.37+.53*Math.sin(t*3):2.3
   let x=r*Math.cos(theta)+delta*Math.cos(orbit),z=r*Math.sin(theta)+delta*Math.sin(orbit)
   a.position.set(x,2.79+.56*Math.sin(theta*2)+.45*Math.sin(orbit*2),z)
   a.rotation.y=Math.atan2(p.x-x,p.z-z);a.rotation.z=.25*Math.sin(orbit)
   a.scale.setScalar(size*(.72+.08*Math.cos(orbit*3))*Math.min(1,Math.hypot(p.x-x,p.z-z)*.52))
  }
 }
}
