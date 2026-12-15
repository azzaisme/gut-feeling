// Title-only effects run outside the simulation. Dispose on entry, even from the slot picker.
export function titleEffects(still:()=>boolean){
 const mascot=document.getElementById('mascot')!, eyes=document.getElementById('eyes')!,drop=document.getElementById('drip')!
 mascot.hidden=false
 const controller=new AbortController()
 let timer:number, away=false
 const look=(x:number,y:number)=>eyes.style.transform='translate('+x+'%,'+y+'%)'
 document.addEventListener('pointermove',e=>{
  if(!away&&!still())look(7*Math.tanh((e.clientX/innerWidth-.85)*4),17*Math.tanh((e.clientY/innerHeight-.72)*4))
 },{signal:controller.signal})
 function schedule(){timer=window.setTimeout(drip,12000+Math.random()*16000)}
 function drip(){
  schedule()
  if(still()||document.hidden||document.querySelector('dialog[open]'))return
  away=true
  const fall=drop.animate([
   {transform:'none'}, {transform:'scale(.64,1.6)',offset:.55},
   {transform:'translateY(235%) scale(.8,1.1)',offset:.75},
   {transform:'translateY(248%) scale(1.7,.2)',opacity:0,offset:.8},
   {transform:'scale(.1)',opacity:0,offset:.81},{transform:'none',opacity:1}
  ],1800)
  eyes.animate({transform:['none','translate(-7%,-12%)','translate(-7%,14%)','translate(6%,0)','none']},2200)
  fall.oncancel=fall.onfinish=()=>{away=false}
 }
 schedule()
 return ()=>{
  clearTimeout(timer);controller.abort()
  if(still()){mascot.hidden=true;return}
  mascot.querySelector('i')!.animate([43,85,32,78,43].map(a=>({transform:'rotate('+a+'deg)'})),425)
  mascot.animate([{opacity:1,offset:.68},{opacity:0}],480).onfinish=()=>{mascot.hidden=true}
 }
}

export function menuFeedback(play:(hz:number,duration:number,gain:number,delay:number,slide:number)=>void){
 let last=-Infinity
 function feedback(e:Event){
  const button=(e.target as Element).closest('#panel button:enabled, #start button:enabled')
  if(!button||e instanceof MouseEvent&&e.relatedTarget instanceof Node&&button.contains(e.relatedTarget))return
  const now=performance.now()
  if(e.type==='click')play(305,.115,.19,0,.47)
  else if(now-last>110){last=now;play(680,.055,.075,0,1.45)}
 }
 for(const type of ['focusin','pointerover','click'])document.addEventListener(type,feedback,true)
}
