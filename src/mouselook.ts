// Native pointer lock is asynchronous. Only an unexpected loss should pause play.
export function mouseLook(doc,canvas,{available,mode,pause,turn}){
 let wanted=false,locked=false,pending=false,serial=0,deadline
 const captured=()=>doc.pointerLockElement===canvas
 function release(){
  clearTimeout(deadline)
  wanted=locked=pending=false
  serial++
  mode('cursor')
  if(captured())doc.exitPointerLock()
 }
 function lost(){
  const interrupted=locked&&wanted
  locked=false
  if(interrupted){release();if(available())pause()}
 }
 function fallback(){
  if(!pending||!wanted||captured())return
  clearTimeout(deadline)
  pending=false
  mode('window')
 }
 function acquire(){
  if(!available()||pending)return
  wanted=true
  if(captured()){locked=true;mode('locked');return}
  pending=true
  const attempt=++serial
  if(!canvas.requestPointerLock){fallback();return}
  // An embedded browser may never dispatch either pointer lock event.
  const denied=()=>{if(serial===attempt)fallback()}
  deadline=setTimeout(denied,1500)
  try{
   canvas.requestPointerLock()?.catch(denied)
  }catch{fallback()}
 }
 doc.addEventListener('pointerlockchange',()=>{
  if(!captured()){lost();return}
  if(!wanted||!available()){release();return}
  clearTimeout(deadline)
  locked=true;pending=false;mode('locked')
 })
 doc.addEventListener('pointerlockerror',fallback)
 // Mouse movement events continue at the viewport edge in pointer lock.
 doc.addEventListener('mousemove',e=>{
  if(!wanted||!available()||(!captured()&&(pending||e.target!==canvas)))return
  if(Number.isFinite(e.movementX)&&Number.isFinite(e.movementY))turn(e.movementX,e.movementY)
 })
 return {acquire,release}
}
