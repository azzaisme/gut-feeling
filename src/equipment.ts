import {T,group,mesh,orb,ring,lathe,curve,bake,leaf,glow,face,glass,texture,v,TAU} from './art'
const shell=0xffd5b5,light=0x65fff1,rose=0xe36875,gold=0xffaf47,dark=0x4c2847,blue=0x126173
function scanner(a){
 lathe(a,dark,0,0,0,[[0,-2.85],[.59,-2.84],[.616,-1.34],[.731,-1.05],[.72,.28],[.53,.68],[.44,1.67],[.05,1.9]],.01,52)
 lathe(a,shell,0,0,0,[[.46,-2.33],[.748,-2.07],[.749,-1.41],[.798,-1.13],[.817,-.648],[.746,.28],[.606,.67],[.508,.76],[.426,.81]],.02,52)
 ring(a,rose,0,-1.53,0,.717,.144);ring(a,gold,0,-1.4,0,.766,.057)
 ring(a,rose,0,.67,0,.531,.104);ring(a,gold,0,.824,0,.476,.073)
 ring(a,light,0,.985,0,.479,.111,.9)
 ring(a,dark,0,1.131,0,.487,.065)
 lathe(a,rose,0,0,0,[[.444,1.15],[.628,1.22],[.676,1.43],[.65,1.57],[.486,1.641],[.43,1.7],[.412,1.99],[.214,2.05],[.01,2.05]],.021,48)
 ring(a,shell,0,1.51,0,.594,.113);ring(a,light,0,1.88,0,.424,.061,.99)
 ring(a,gold,0,2.013,0,.364,.058)
 orb(a,light,0,2.036,0,.297,.17,.297,.98)
 for(let i=0;i<7;i++){
  let q=group(a);q.rotation.y=(i+.5)*TAU/7
  orb(q,0xffb17a,0,1.32,.62,.095,.144,.053,.08)
  orb(q,dark,0,1.31,.672,.045,.064,.019,.08)
 }
 for(let side of [-1,1]){
  let r=group(a);r.rotation.y=side*1.317
  curve(r,rose,[[0,-1.71,.581],[0,-1.05,.799],[0,-.35,.832],[0,.345,.697],[0,.686,.497]],.16,0,18,10)
  curve(r,light,[[0,-1.13,.892],[0,-.595,.962],[0,-.14,.959],[0,.16,.918]],.056,.918)
  orb(r,gold,0,.173,.835,.111,.119,.144)
 }
 let d=group(a,0,-.24,.759)
 d.rotation.x=-.093
 orb(d,rose,0,0,-.055,.679,.828,.249,.04,34)
 orb(d,gold,0,.01,.029,.609,.739,.208,.08,32)
 orb(d,0x183647,0,.018,.069,.559,.686,.226,.053,38)
 let screen=group(d,0,.03,.302)
 for(let i=0;i<2;i++){
  orb(screen,light,i?.13:-.108,i?.145:.022,0,.095,.19,.02,.96,18).rotation.z=i?-.713:.91
 }
 curve(screen,light,[[0,-.24,0],[0,-.04,.01],[.115,.16,.01]],.024,.92)
 for(let j=-1;j<=1;j++)orb(screen,light,.106*j,-.38,-.022,.029,.031,.019,.84)
 for(let j=-1;j<=1;j++)orb(a,dark,.193*j,-1.263,.77-.017*Math.abs(j),.064,.038,.042)
}
function brain(a){
 const c=0xff83a4
 orb(a,c,0,0,0,.944,.768,.701,.21,32)
 for(let i=0;i<9;i++)orb(a,i%2?0xff84a1:0xff9ba3,Math.sin(TAU*i/9)*.744,Math.cos(TAU*i/9)*.576,-.099,.368,.377,.489,.21,18)
 for(let s of [-1,1]){
  orb(a,0xff98b3,.413*s,.384,.24,.416,.468,.432,.24,22)
  curve(a,0xffb1ab,[[s*.11,.451,.641],[s*.23,.684,.578],[s*.497,.641,.573],[s*.591,.501,.533]],.071,.24)
  orb(a,0xff7599,s*.431,-.71,.105,.162,.25,.179,.09).rotation.z=-s*.42
  orb(a,0xff9fb3,s*1.042,-.22,.195,.286,.144,.173,.16).rotation.z=s*.56
 }
 face(a,0,-.141,.72,.995)
 leaf(a,0x83e6a6,0,.76,0,.5,.147,.915,1.579)
 leaf(a,0xc9f681,0,.761,0,.386,.14,.729,-1.57)
}
function cable(g){
 let p=[[.594,.843,0],[-.39,.866,0],[-.648,.49,0],[-.43,.083,0],[.381,-.058,0],[.611,-.443,0],[.434,-.833,0],[-.536,-.832,0]]
 curve(g,0x5ce8de,p,.193,.299,36,12)
 for(let f of [-1,1]){
  let sg=group(g,.536*f,.839*f,0);sg.rotation.z=-f*Math.PI/2
  lathe(sg,rose,0,0,0,[[.233,-.253],[.337,-.136],[.345,.097],[.231,.162],[0,.16]])
  ring(sg,gold,0,.097,0,.293,.079)
  ring(sg,shell,0,-.179,0,.252,.054)
 }
}
export function renderIcons(renderer,models){
 let sc=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.1,36);cam.position.z=10
 renderer.setSize(192,192,false);renderer.setClearColor(0x000000,0);renderer.autoClear=true
 let icons={}
 for(let key of ['gather',...Object.keys(models),'link','brain']){
  let a=group(sc)
  if(key==='brain')brain(a)
  else if(key==='gather'){scanner(a);a.rotation.z=-.658;a.rotation.y=.06}
  else if(key==='link')cable(a)
  else a.add(models[key].clone())
  if(!models[key])bake(a)
  if(models[key])a.rotation.x=.246
  let bounds=new T.Box3().setFromObject(a),size=bounds.getSize(v()),k=1.847/Math.max(size.x,size.y)
  a.scale.setScalar(k);a.position.copy(bounds.getCenter(v())).multiplyScalar(-k)
  renderer.render(sc,cam)
  icons[key]=renderer.domElement.toDataURL()
  a.removeFromParent()
 }
 return icons
}
export function hand(models={}){
 let scene=new T.Scene(),cam=new T.OrthographicCamera(-5,5,5,-5,.1,60);cam.position.z=12;cam.position.y=6
 let g=group(scene),tool=group(g);scanner(tool);bake(tool)
 let lamp=glow(tool,0,.96,.529,0x5cfff3,1.91,.366);glow(tool,0,-.11,1.11,0x67ffe2,1.88,.206)
 tool.rotation.order='YXZ'
 tool.rotation.z=.842;tool.rotation.x=-.64;tool.rotation.y=-.38
 // A live seed sample floats inside the grow head. All samples share world geometry.
 const head=group(tool,0,2.14,0),link=group(head),grow=group(head),lens=group(head)
 const mint=0x75ffed,pink=0xff80de
 for(let i=0;i<3;i++){
  const claw=group(grow);claw.rotation.y=i*TAU/3
  curve(claw,gold,[[0,-.18,.34],[0,.06,.48],[0,.36,.56],[0,.57,.53]],.055)
  orb(claw,mint,0,.57,.53,.07,.085,.07,.92)
 }
 ring(grow,mint,0,.19,0,.51,.014,.9)
 for(let side of [-1,1]){
  const points=[]
  for(let j=0;j<=20;j++){
   const u=j/20,r=.32+.11*Math.sin(Math.PI*u)
   points.push([side*r*Math.sin(u*4),-.25+u*1.14,side*r*Math.cos(u*4)])
  }
  curve(link,side===1?pink:mint,points,.049,.73,38,9)
  orb(link,gold,...points[20],.108)
  glow(link,...points[20],side===1?pink:mint,.46,.78)
 }
 for(let j=0;j<3;j++){
  const blade=group(lens);blade.rotation.y=j*TAU/3
  ring(blade,mint,0,0,0,.52,.022,.97,1.65)
  orb(blade,shell,.52,0,0,.048)
 }
 bake(lens);bake(grow);bake(link)
 const sample=group(grow),samples=new Map()
 let last=''
 return function(renderer,aspect,t,motion,recoil,m,mode,still){
  cam.left=-aspect*5;cam.right=aspect*5;cam.updateProjectionMatrix()
  const k=aspect<1.12?.72:1
  if(mode!==last){
   last=mode;sample.clear()
   grow.visible=!!models[mode];link.visible=mode==='link'
   if(grow.visible){
    if(!samples.has(mode)){
     const mini=models[mode].clone(),bounds=new T.Box3().setFromObject(mini)
     const scale=.83/Math.max(...bounds.getSize(v()).toArray())
     mini.scale.multiplyScalar(scale);mini.position.copy(bounds.getCenter(v())).multiplyScalar(-scale)
     samples.set(mode,mini)
    }
    sample.add(samples.get(mode))
   }
  }
  const time=still?0:t,dip=Math.sin(m.swap*Math.PI)
  link.rotation.y=time*1.9;grow.rotation.y=-time*.62
  sample.rotation.y=time*1.84;sample.position.y=.69+.06*Math.sin(time*3)
  lens.visible=m.zoom>.025
  lens.rotation.y=time*2.7;lens.scale.setScalar(.69+.69*m.zoom)
  lens.position.y=m.zoom*(.29+.14*Math.sin(time*5))
  g.position.set(aspect*5-k*(1.37+.66*m.zoom)+m.sway*.16-m.turn*.89,
   2.21+Math.sin(time*2.4)*.033+motion*.105-recoil*.31+m.dip*2+m.lift-.68*dip-.34*m.run+.28*m.zoom,0)
  g.rotation.z=recoil*.158+m.turn*.27+m.roll*.07-.18*dip+.09*m.run
  g.scale.setScalar(k*1.281);lamp.material.opacity=.36+recoil+.42*m.zoom
  renderer.clearDepth();renderer.render(scene,cam)
 }
}
export {scanner,brain,cable}
