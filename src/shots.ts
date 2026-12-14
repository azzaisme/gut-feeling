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
