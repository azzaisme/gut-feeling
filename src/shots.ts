// Authored camera rails in factory metres. Cubic ease gives each cut a hold.
export function shotPose(i,progress){
 const u=Math.max(0,Math.min(1,progress))
 const a=u*u*(3-2*u)
 const [x,y,z,fx,fy,fz]=[
  [2.1-2.1*a,4.9-3.11*a,9.8-3.14*a,-1+a,4.4-2.87*a,0],
  [-5.6+2.1*a,1.38+.65*a,5.35-.8*a,-2,1.75,0],
  [6.6-2.7*a,1.28+.73*a,3.2-.7*a,3.7,1.06,-1],
  [7.1-3.6*a,5.9-1.1*a,6.3+2.5*a,0,1.5,0],
  [-4.2+6.3*a,6.1+1.3*a,7.8,0,1,0]
 ][i]
 return {x,y,z,yaw:Math.atan2(x-fx,z-fz),pitch:Math.atan2(fy-y,Math.hypot(x-fx,z-fz))}
}

// A saved factory can occupy the original menu and tour rails. Keep the lens
// above nearby crowns, easing into the clearance zone before reaching a wall.
export function clearShot(pose,nodes,defs){
 let lift=0
 for(const n of nodes){
  const d=defs[n.kind]
  const gap=Math.hypot(n.x-pose.x,n.z-pose.z)-d.r-.55
  if(gap>=2)continue
  const u=1-Math.max(0,gap)/2
  lift=Math.max(lift,(d.height+.85-pose.y)*u*u*(3-2*u))
 }
 if(!lift)return pose
 const distance=Math.max(4,Math.hypot(pose.x,pose.z))
 return {...pose,y:pose.y+lift,pitch:Math.atan(Math.tan(pose.pitch)-lift/distance)}
}

export function tourPose(t){
 const a=.39*Math.sin(t*.135)+t*.046,r=8.9-1.63*Math.cos(t*.172),y=2.08+1.57*(1-Math.cos(t*.18))
 const x=Math.sin(a)*r,z=Math.cos(a)*r,fx=-.77+1.5*Math.sin(t*.208),fz=.46+.68*Math.sin(t*.12)
 return {x,y,z,yaw:Math.atan2(x-fx,z-fz),pitch:Math.atan2(1.44-y,Math.hypot(x-fx,z-fz))}
}

export function titlePose(t,still){
 return still?{x:0,z:7.65,y:1.64,yaw:.158,pitch:-.021}:
  {x:.36*Math.sin(t*.19),z:7.65,y:1.64+.13*Math.sin(t*.31),yaw:.158+.04*Math.cos(t*.18),pitch:-.021}
}
