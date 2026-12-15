// One ripple per district. Never replay gestures from a save.
const picks=new WeakMap()
export function picked(state,{x,z},t){picks.set(state,{x,z,t})}
export function cheer(state,x,z,t,still){
 const p=picks.get(state)
 if(still||!p||t-p.t>1.4)return 0
 const d=Math.hypot(x-p.x,z-p.z),u=(t-p.t-d*.09)/.8
 return d<6&&u>0&&u<1?(1-d/6)*Math.sin(Math.PI*u)**2:0
}
