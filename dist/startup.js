// Independent of the game bundle so a failed download can still offer recovery.
(()=>{
 const screen=document.getElementById('load')
 const status=screen.querySelector('span')
 const retry=document.createElement('button')
 retry.className='btn primary'
 retry.textContent='Reload game'
 retry.onclick=()=>location.reload()
 function warn(text){
  if(screen.hidden)return
  status.textContent=text
  screen.append(retry)
 }
 let timer
 function progress(){
  clearTimeout(timer)
  retry.remove()
  timer=setTimeout(()=>warn('Still loading. Check your connection if this continues.'),25000)
 }
 const steps=new MutationObserver(progress)
 steps.observe(document.getElementById('growth'),{attributes:true,attributeFilter:['style']})
 progress()
 window.addEventListener('error',event=>{
  if(event.target instanceof HTMLScriptElement||event.error){
   clearTimeout(timer)
   warn('The game could not start. Check your connection and try again.')
  }
 },true)
 window.addEventListener('biome-ready',()=>{steps.disconnect();clearTimeout(timer)},{once:true})
})()
