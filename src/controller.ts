// Standard gamepads use logical actions independently of physical key remaps.
const axis=n=>Math.abs(n)>.18?Math.sign(n)*(Math.abs(n)-.18)/.82:0
export function controller(){
 let previous=[],active=false
 const move={x:0,y:0,run:false}
 function poll(pad,menu,hollow,dt,turn,press){
  const held=pad?pad.buttons.map(b=>b.pressed):[]
  const hit=i=>held[i]&&!previous[i]
  move.x=move.y=0;move.run=false
  if(!pad){
   previous=[]
   if(active&&!menu)press('KeyP')
   active=false
   return
  }
  if(held.some(Boolean)||pad.axes.some(v=>Math.abs(v)>.18))active=true
  if(menu){
   if(hit(1)||hit(9))press('back')
   else if(hit(0))press('accept')
   else if(hit(12)||hit(14))press('previous')
   else if(hit(13)||hit(15))press('next')
  }else{
   move.x=axis(pad.axes[0]);move.y=axis(pad.axes[1]);move.run=!!held[10]
   const x=axis(pad.axes[2]),y=axis(pad.axes[3])
   if(x||y)turn(x*dt*680,y*dt*500)
   const map=hollow?
    ['KeyE','KeyY','KeyF','KeyQ','Tab','KeyR',null,'KeyE','Tab','KeyP',null,null,'Space']:
    ['KeyE','cancel','KeyF','KeyB','KeyM','Space','KeyQ','KeyE','Tab','KeyP',null,null,'KeyY','KeyJ','KeyR','KeyC']
   const index=map.findIndex((code,i)=>code&&hit(i))
   if(index>=0)press(map[index])
  }
  previous=held
 }
 return {move,poll}
}
