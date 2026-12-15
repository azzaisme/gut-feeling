// Integrate in world space. A turn changes aim immediately, with momentum only on the feet.
export const stance=()=>({vx:0,vz:0,phase:0,step:0,bob:0,sway:0,dip:0,impact:0,zoom:0,run:0,turn:0,lift:0,queue:0,roll:0,swap:0})
const damp=(a,b,k,dt)=>b+(a-b)*Math.exp(-k*dt)
const floor=1.79
export function stride(m,p,dt,x,z,sprint,focus,still,walk,sound){
 const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
 const pace=(focus?2.45:sprint?8:5)/Math.max(1,Math.hypot(x,z))
 const dx=(x*c-z*s)*pace,dz=(-z*c-x*s)*pace
 const count=Math.ceil(dt*120),h=dt/count
 for(let i=0;i<count;i++){
  const ground=p.y<=floor&&p.vy<=0
  if(ground&&m.queue>0){p.vy=6.3;m.queue=0;sound('jump',1)}
  m.queue=Math.max(0,m.queue-h)
  const accel=ground?(x||z?23:29):7
  m.vx=damp(m.vx,dx,accel,h);m.vz=damp(m.vz,dz,accel,h)
  const a=p.x,b=p.z
  if(Math.abs(m.vx)+Math.abs(m.vz)>.001)walk(m.vx*h,m.vz*h)
  const distance=Math.hypot(p.x-a,p.z-b),speed=distance/h
  if(!ground||p.vy>0){
   p.y+=p.vy*h-9*h*h;p.vy-=18*h
   if(p.y<=floor){
    p.y=floor;m.impact=-Math.min(3.1,-p.vy*.5);p.vy=0
    sound('land',1);m.phase=Math.ceil(m.phase/Math.PI)*Math.PI
   }
  }else{
   const beat=Math.floor(m.phase/Math.PI)
   m.phase+=distance*(sprint&&!focus?1.77:2.25)
   if(Math.floor(m.phase/Math.PI)>beat)sound('step',Math.min(1,speed/8))
  }
  m.impact-=h*(320*m.dip+26*m.impact);m.dip+=m.impact*h
  m.zoom=damp(m.zoom,focus?1:0,17,h)
  m.run=damp(m.run,!still&&sprint&&!focus?Math.min(1,speed/8):0,sprint&&!focus?8:13,h)
  const weight=still||!ground?0:Math.min(speed/7,1)
  m.bob=damp(m.bob,-Math.cos(2*m.phase)*weight,22,h)
  m.sway=damp(m.sway,Math.sin(m.phase)*weight,18,h)
  m.roll=damp(m.roll,still?0:Math.max(-1,Math.min(1,((p.x-a)*c-(p.z-b)*s)/h/8)),9,h)
  m.turn=damp(m.turn,0,11,h);m.lift=damp(m.lift,0,11,h)
  m.swap=Math.max(0,m.swap-h*4.5)
  if(still)m.bob=m.sway=m.run=m.roll=m.dip=m.impact=m.swap=m.lift=m.turn=0
 }
}

// A tap entirely between frames still gets 55 ms of travel. Spread it across
// fast frames so the movement speed limit doesn't discard part of the input.
export function heldAxis(keys,pulses,code,dt){
 if(keys[code]){delete pulses[code];return 1}
 const remaining=pulses[code]
 if(!remaining||dt<=0)return 0
 if(remaining>dt){pulses[code]-=dt;return 1}
 delete pulses[code]
 return remaining/dt
}
