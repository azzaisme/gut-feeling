import lines from './lines.json'
export function narrator(book,enabled){
 let audio=new Audio(),queue=[],timer,playing='',serial=0
 const caption=document.getElementById('caption')
 function stop(){
  serial++;audio.pause();clearTimeout(timer);playing='';queue=[];caption.hidden=true
 }
 function next(){
  if(playing||!queue.length)return
  let k=playing=queue.shift(),id=++serial
  const c=book()
  if(!c.history.includes(k))c.history.push(k)
  c.seen[k]=true
  caption.textContent=lines[k];caption.hidden=!c.captions&&c.captions!==undefined
  function done(){
   if(id!==serial)return
   clearTimeout(timer);caption.hidden=true;timer=setTimeout(()=>{playing='';next()},480)
  }
  timer=setTimeout(done,Math.max(5000,lines[k].length*68))
  if(!enabled()||c.silent)return
  audio.src='voice/'+k+'.mp3';audio.volume=c.volume??.89
  audio.onended=done
  audio.onplaying=()=>{if(id===serial)clearTimeout(timer)}
  audio.play().catch(()=>{})
 }
 function say(k,priority=false,repeat=false){
  if(!lines[k]||(!repeat&&(book().seen[k]||queue.includes(k))))return
  if(priority)stop()
  if(queue.length<2||k.startsWith('stage')){queue.push(k);next()}
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
 return {say,stop,lines}
}
