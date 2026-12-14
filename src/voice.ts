import recorded from './recorded.json' with {type:'json'}
import lines from './lines.json' with {type:'json'}
export function narrator(book,enabled){
 let audio=new Audio(),queue=[],timer,playing='',serial=0
 const speech=window.speechSynthesis
 let utterance=null
 function cancelSpeech(){
  if(utterance){utterance=null;speech.cancel()}
 }
 const caption=document.getElementById('caption')
 function stop(){
  serial++;cancelSpeech();audio.pause();clearTimeout(timer);playing='';queue=[];caption.hidden=true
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
   serial++;cancelSpeech();clearTimeout(timer);caption.hidden=true
   const pause=k.startsWith('find')||k==='win'?3400:k==='intro'?480:1450
   timer=setTimeout(()=>{playing='';next()},pause)
  }
  timer=setTimeout(done,Math.max(5000,lines[k].length*68))
  if(!enabled()||c.silent)return
  // An old MP3 with the same filename may have entirely different words.
  if(recorded[k]!==lines[k]){
   const voices=speech?.getVoices().filter(v=>v.localService&&/^en(-|_|$)/i.test(v.lang))||[]
   const voice=voices.find(v=>/^en[-_]AU$/i.test(v.lang))||voices[0]
   if(!voice||!window.SpeechSynthesisUtterance)return
   const u=utterance=new SpeechSynthesisUtterance(lines[k])
   u.voice=voice;u.lang=voice.lang;u.volume=c.volume??.89;u.rate=.97
   u.onstart=()=>{if(id===serial){clearTimeout(timer);timer=setTimeout(done,Math.max(18000,lines[k].length*125))}}
   u.onend=()=>{if(id===serial){utterance=null;done()}}
   u.onerror=()=>{if(id===serial)utterance=null}
   try{speech.speak(u)}catch{utterance=null}
   return
  }
  audio.src='voice/'+k+'.mp3';audio.volume=c.volume??.89
  audio.onended=done
  audio.onplaying=()=>{if(id===serial){clearTimeout(timer);timer=setTimeout(done,Math.max(24000,lines[k].length*130))}}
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
