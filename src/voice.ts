import {dispatches} from './dispatches.ts'
import recorded from './recorded.json' with {type:'json'}
import studio from './lines.json' with {type:'json'}
const revision=typeof __VOICE_VERSION__==='string'?'?v='+__VOICE_VERSION__:''
const campaignLines={...studio,...dispatches}
export function narrator(book,enabled,lines=campaignLines){
 const audio=new Audio(),speech=window.speechSynthesis
 const caption=document.getElementById('caption')
 let introWord=null,queue=[],timer,playing='',serial=0,utterance=null,active=false,textOnly=false
 function refresh(){
  if(!active)return
  const c=book()
  const volume=Number.isFinite(c.volume)?Math.max(0,Math.min(1,c.volume)):.89
  audio.volume=volume
  if(utterance)utterance.volume=volume
  caption.hidden=!textOnly&&c.captions===false
 }
 function finish(){
  serial++;introWord=null;active=false;clearTimeout(timer)
  audio.onerror=audio.onended=audio.onplaying=null
  audio.pause()
  if(utterance){utterance=null;speech.cancel()}
  caption.hidden=true
 }
 function stop(){
  finish();playing='';queue=[]
 }
 function next(){
  if(playing||!queue.length)return
  while(queue.length&&!queue[0].relevant())queue.shift()
  if(!queue.length)return
  const k=playing=queue.shift().k,id=++serial
  const c=book()
  if(!c.history.includes(k))c.history.push(k)
  c.seen[k]=true
  active=true;textOnly=false
  caption.textContent=lines[k];refresh()
  function done(){
   if(id!==serial)return
   finish()
   const pause=k.startsWith('find')||k==='win'?3400:k==='intro'?480:1450
   timer=setTimeout(()=>{playing='';next()},pause)
  }
  function timeout(ms){
   clearTimeout(timer);timer=setTimeout(done,ms)
  }
  const reading=Math.max(k==='intro'?10500:5000,lines[k].length*68)
  timeout(reading)
  if(Object.hasOwn(dispatches,k)&&recorded[k]!==lines[k]){
   textOnly=true;refresh();return
  }
  if(!enabled()||c.silent)return
  // A media error and rejected play promise can describe the same failure.
  let recovered=false
  function fallback(){
   if(id!==serial||recovered)return
   recovered=true
   audio.onerror=audio.onended=audio.onplaying=null
   audio.pause()
   timeout(reading)
   function showText(){
    if(id!==serial)return
    utterance=null;textOnly=true;refresh();timeout(reading)
   }
   try{
    const voices=speech?.getVoices().filter(v=>v.localService&&/^en(-|_|$)/i.test(v.lang))||[]
    const voice=voices.find(v=>/^en[-_]AU$/i.test(v.lang))||voices[0]
    if(!voice||!window.SpeechSynthesisUtterance)return showText()
    const u=utterance=new window.SpeechSynthesisUtterance(lines[k])
    u.voice=voice;u.lang=voice.lang;u.volume=audio.volume;u.rate=.97
    // Track spoken words when the device provides boundary events.
    if(k==='intro')u.onboundary=e=>{
     if(id===serial&&utterance===u&&e.name==='word')introWord=e.charIndex
    }
    u.onstart=()=>{if(id===serial&&utterance===u)timeout(Math.max(18000,lines[k].length*125))}
    u.onend=()=>{if(id===serial&&utterance===u){utterance=null;done()}}
    u.onerror=showText
    speech.speak(u)
   }catch{showText()}
  }
  // An old MP3 with the same filename may have entirely different words.
  if(recorded[k]!==lines[k])return fallback()
  // A missing response may leave play() pending forever. Cancel the late clip
  // before speaking locally, and never restart a partially played line.
  clearTimeout(timer)
  timer=setTimeout(fallback,4000)
  audio.onended=done
  audio.onerror=fallback
  audio.onplaying=()=>{
   if(id!==serial||recovered)return
   audio.onerror=()=>{if(id===serial){audio.pause();textOnly=true;refresh();timeout(reading)}}
   timeout(Math.max(24000,lines[k].length*130))
  }
  try{
   audio.src='voice/'+k+'.mp3'+revision
   audio.play()?.catch(fallback)
  }catch{fallback()}
 }
 function say(k,priority=false,repeat=false,relevant=()=>true){
  if(!Object.hasOwn(lines,k)||(!repeat&&book().seen[k]))return
  // A quick player can finish several tasks during a single sentence.
  if(queue.length)queue=queue.filter(item=>item.relevant())
  if(!relevant()||(!repeat&&queue.some(item=>item.k===k)))return
  if(priority)stop()
  if(queue.length<2||k.startsWith('stage')){queue.push({k,relevant});next()}
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
 return {say,stop,refresh,lines,introWord:()=>introWord,introTime:()=>playing==='intro'&&active&&!audio.paused?audio.currentTime:null,speaking:()=>active&&!textOnly&&audio.volume>0&&enabled()&&!book().silent}
}
