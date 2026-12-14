import {defs} from './sim.ts'

// The listener faces -Z at yaw zero. A housing between listener and source
// rolls off the high end. Only the three loudest machines get voices.
export function audible(z,p){
 const sounds=[]
 for(const n of z.nodes){
  if(n.paused||n.integrity<20||n.ready>z.time||!(n.rate>0||n.kind==='collector'))continue
  const x=n.x-p.x,y=n.z-p.z,d=Math.hypot(x,y)
  if(d>9)continue
  const pan=(x*Math.cos(p.yaw)-y*Math.sin(p.yaw))/Math.max(.1,d)
  const level=Math.min(1,.36+n.rate)*(1-d/9)**2
  sounds.push({n,x,y,d,pan,level})
 }
 return sounds.sort((a,b)=>b.level-a.level).slice(0,3).map(({n,x,y,d,pan,level})=>{
  const muted=z.nodes.some(other=>{
   if(other===n||defs[other.kind].height<1.4)return false
   const a=other.x-p.x,b=other.z-p.z,u=(a*x+b*y)/(d*d||1)
   return u>0&&u<1&&Math.hypot(a-u*x,b-u*y)<defs[other.kind].r
  })
  const pitch={collector:155,digester:92,colony:275,vent:490,fermenter:187}[n.kind]||210
  return {pan,level:level*(muted?.44:1),pitch,muffled:muted}
 })
}

export function soundscape(ctx,master){
 const mix=ctx.createGain()
 mix.gain.value=0;mix.connect(master)
 const noise=ctx.createBuffer(1,2*ctx.sampleRate,ctx.sampleRate)
 const samples=noise.getChannelData(0)
 let last=0
 for(let i=0;i<samples.length;i++)samples[i]=last=.91*last+.09*(Math.random()*2-1)
 const flow=ctx.createBufferSource()
 flow.buffer=noise;flow.loop=true
 const bed=ctx.createBiquadFilter()
 bed.type='bandpass';bed.Q.value=1.2
 flow.connect(bed);bed.connect(mix);flow.start()
 const channels=Array.from({length:3},()=>{
  const o=ctx.createOscillator(),g=ctx.createGain(),p=ctx.createStereoPanner(),f=ctx.createBiquadFilter()
  o.type='triangle';g.gain.value=0
  o.connect(f);f.connect(p);p.connect(g);g.connect(mix);o.start()
  return {o,g,p,f}
 })
 let next=0
 return (z,pose,enabled,speaking,cave)=>{
  const now=ctx.currentTime
  if(now<next)return
  next=now+.08
  const ease=(param,value)=>param.setTargetAtTime(value,now,.07)
  ease(mix.gain,enabled?(speaking?.16:.66):0)
  if(!enabled)return
  ease(bed.frequency,cave?119:220+z.index*31+z.pressure*2+45*Math.sin(now*.8))
  const voices=cave?[]:audible(z,pose)
  channels.forEach(({o,g,p,f},i)=>{
   const v=voices[i]
   ease(g.gain,v?v.level*(.088+.034*Math.sin(now*5+i)):0)
   if(!v)return
   ease(o.frequency,v.pitch*(1+.04*Math.sin(now*2.7+i)))
   ease(f.frequency,v.muffled?132:1500)
   ease(p.pan,Math.min(1,Math.max(-1,v.pan)))
  })
 }
}
