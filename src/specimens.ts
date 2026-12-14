import {group,curve,ring,orb,leaf,bake,glow,TAU,shade} from './art'
import {sites} from './ecology'
import {reflectFactory} from './optics'
export const pigment=[0xffbe4c,0x69fff2,0xfbb3ff,0x89fc9a,0x88aaff,0xdf86ff,0xdcff52,0xffafa1,0xffffff]
export function specimens(scene){
 const samples=sites.map(a=>{
  const g=group(scene,a.x,0,a.z),bulb=group(g),tint=pigment[a.gene]
  shade(g,0,0,1.8)
  for(let j=0;j<9;j++)leaf(bulb,j%2?0xb54475:tint,0,.07,0,.53+.25*(j%3),.19,.79+.27*(j%2),TAU*j/9)
  ring(bulb,0xffbd69,0,.38,0,.38,.065,.24)
  orb(bulb,tint,0,.47,0,.32,.35,.32,.71)
  bake(bulb)
  const dna=group(g,0,.87,0)
  for(const side of [1,-1]){
   let pts=[]
   for(let i=0;i<=40;i++){
    const b=i*.23,r=.22*Math.sin(i/40*Math.PI)+.025,x=r*Math.cos(b),z=r*Math.sin(b)
    pts.push([side*x,i*.03,side*z])
    if(i%4===2&&side===1)curve(dna,0xffeca0,[[x,i*.03,z],[0,i*.03,0],[-x,i*.03,-z]],.022,.63)
   }
   curve(dna,side===1?tint:0xfff1dd,pts,.037,.85,60,7)
  }
  bake(dna);glow(g,0,1.32,0,tint,2.3,.45);reflectFactory(g)
  const pool=group(scene,a.x,.036,a.z),col=[0xffd562,0x5ddfff,0x86ffa2][a.id%3]
  orb(pool,col,0,0,0,.58,.068,.58,.68)
  for(let j=0;j<10;j++){
   const u=j*TAU/10
   orb(pool,j%2?0xf89189:0xffd9a8,.56*Math.sin(u),.03,.56*Math.cos(u),.155,.093,.155)
  }
  ring(pool,col,0,.088,0,.405,.025,.88);bake(pool)
  glow(pool,0,.2,0,col,1.77,.44)
  const motes=group(pool)
  for(let i=0;i<7;i++)orb(motes,col,.31*Math.sin(i*2.4),.1+i*.11,.31*Math.cos(i*2.4),.055,.084,.055,.92)
  bake(motes)
  return {a,g,dna,pool,motes}
 })
 const moss=group(scene)
 for(let j=0;j<30;j++){
  const clump=group(moss,Math.sin(j*2.4)*(1+j/30),0,Math.cos(j*2.4)*(1+j/30))
  orb(clump,0x7a486d,0,.11,0,.28,.2,.28)
  orb(clump,0x72b361,0,.32,0,.17,.36,.17,.17)
  orb(clump,0xe3f945,0,.63,0,.13,.15,.13,.62)
 }
 bake(moss)
 return (t,state,e)=>{
  for(const {g,a,dna,pool,motes} of samples){
   pool.visible=state.index===a.region&&e.found.includes(a.id)
   motes.rotation.y=t;motes.position.y=.09*Math.sin(t*3)
   g.visible=state.index===a.region&&!e.found.includes(a.id)
   dna.rotation.y=t*1.6;dna.position.y=.91+.11*Math.sin(t*2+a.id)
  }
  const n=state.nodes.find(q=>q.kind===state.wild?.kind)||state.nodes[0]
  moss.visible=state.wild?.size>1
  moss.position.set(n.x,0,n.z)
  moss.scale.setScalar(.45+(state.wild?.size||0)*.011)
  moss.rotation.y=.09*Math.sin(t*.43)
 }
}
