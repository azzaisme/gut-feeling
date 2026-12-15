import test from 'node:test'
import assert from 'node:assert/strict'
import recorded from '../src/recorded.json' with {type:'json'}
import {dispatches} from '../src/dispatches.ts'
import {narrator} from '../src/voice.ts'
import {stance,stride,heldAxis} from '../src/stride.ts'
import {mouseLook} from '../src/mouselook.ts'

// Exercise real MP3 callbacks using the archived script that matches those files.
function rig(t,script={...recorded,...dispatches}){
 t.mock.timers.enable({apis:['setTimeout']})
 const caption={},book={seen:{},history:[],captions:false},spoken=[]
 let audio
 globalThis.Audio=class{
  constructor(){audio=this}
  play(){this.paused=false;return Promise.resolve()}
  pause(){this.paused=true}
 }
 const local={localService:true,lang:'en-AU'}
 globalThis.document=Object.assign(new EventTarget(),{getElementById:()=>caption})
 globalThis.window={
  SpeechSynthesisUtterance:class{constructor(text){this.text=text}},
  speechSynthesis:{getVoices:()=>[{lang:'en-AU',localService:false},local],speak:u=>spoken.push(u),cancel(){}}
 }
 const voice=narrator(()=>book,()=>true,script??undefined)
 t.after(()=>{voice.stop();for(const key of ['Audio','window','document'])delete globalThis[key]})
 return {audio,book,voice,caption,spoken,local}
}
test('failed MP3 recovers once with local speech and advances the queue',async t=>{
 const {voice,audio,spoken,local}=rig(t)
 audio.play=()=>Promise.reject(Error('decode failure'))
 voice.say('intro');voice.say('brief')
 audio.onerror?.()
 await Promise.resolve()
 assert.equal(spoken.length,1)
 assert.equal(spoken[0].voice,local)
 assert.equal(spoken[0].text,voice.lines.intro)
 spoken[0].onend()
 t.mock.timers.tick(480)
 assert.equal(audio.src,'voice/brief.mp3')
})
test('a rejected play after priority replacement cannot speak stale text',async t=>{
 const {voice,audio,spoken}=rig(t)
 let reject
 audio.play=()=>new Promise((_,fail)=>{reject=fail})
 voice.say('intro')
 const fail=reject
 voice.say('brief',true)
 fail(Error('superseded'));await Promise.resolve()
 assert.deepEqual(spoken,[])
})
test('failed fallback shows text, then deliberate mute respects hidden captions',t=>{
 const {voice,audio,caption,book,spoken}=rig(t)
 voice.say('intro')
 audio.onerror()
 spoken[0].onerror()
 assert.equal(caption.hidden,false)
 book.silent=true
 voice.say('brief',true)
 assert.equal(caption.hidden,true)
 assert.equal(spoken.length,1)
})
test('volume and captions update during playback and timeout stops late audio',t=>{
 const {voice,book,audio,caption}=rig(t)
 book.volume=10
 voice.say('intro')
 assert.equal(audio.volume,1)
 book.volume=.35;book.captions=true
 voice.refresh()
 assert.equal(audio.volume,.35)
 assert.equal(caption.hidden,false)
 audio.onplaying()
 t.mock.timers.tick(24000)
 assert.equal(audio.paused,true)
 voice.refresh()
 assert.equal(caption.hidden,true)
})
test('reduced motion clears offsets on the next frame without suppressing movement',()=>{
 const m=stance(),p={x:0,y:1.79,z:0,yaw:0,vy:0}
 const frame=still=>stride(m,p,1/60,1,0,true,false,still,(x,z)=>{p.x+=x;p.z+=z},()=>{})
 frame(false)
 assert.ok(m.run>0)
 const old=p.x
 frame(true)
 assert.ok(p.x>old)
 for(const key of ['run','roll','bob','sway','dip'])assert.equal(m[key],0)
})
test('unanswered lock request restores window look, late grants respect release',t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 const canvas={requestPointerLock(){}},doc=new EventTarget(),log=[]
 doc.exitPointerLock=()=>{doc.pointerLockElement=null}
 const look=mouseLook(doc,canvas,{mode:m=>log.push(m),available:()=>true,pause(){},turn(){}})
 look.acquire()
 t.mock.timers.tick(2000)
 assert.deepEqual(log,['window'])
 look.release()
 doc.pointerLockElement=canvas;doc.dispatchEvent(new Event('pointerlockchange'))
 assert.equal(doc.pointerLockElement,null)
 assert.ok(!log.includes('locked'))
})
test('a stalled request recovers, but a broken partial line does not repeat',t=>{
 const {voice,audio,spoken,caption}=rig(t)
 audio.play=()=>{audio.paused=false;return new Promise(()=>{})}
 voice.say('intro')
 t.mock.timers.tick(4000)
 assert.equal(audio.paused,true)
 assert.equal(spoken.length,1)
 voice.say('pressure',true)
 audio.onplaying()
 t.mock.timers.tick(4100)
 assert.equal(audio.paused,false)
 audio.onerror()
 assert.equal(audio.paused,true)
 assert.equal(spoken.length,1)
 assert.equal(caption.hidden,false)
 assert.equal(caption.textContent,voice.lines.pressure)
})
test('written transmissions use captions without requesting a recording or browser voice',t=>{
 const {voice,audio,book,spoken,caption}=rig(t)
 voice.say('spice')
 assert.equal(audio.src,undefined)
 assert.equal(spoken.length,0)
 assert.equal(caption.hidden,false)
 assert.equal(voice.speaking(),false)
 assert.ok(book.seen.spice)
})

test('Gary intro ignores old takes and tracks local speech boundaries until interrupted',t=>{
 const {voice,audio,spoken}=rig(t,{intro:"Gary's awake. Test the local voice."})
 assert.match(voice.lines.intro,/Gary/)
 voice.say('intro')
 assert.equal(audio.src,undefined)
 assert.equal(spoken[0].text,voice.lines.intro)
 const charIndex=voice.lines.intro.indexOf('Gary')
 spoken[0].onboundary({name:'word',charIndex})
 assert.equal(voice.introWord(),charIndex)
 voice.stop()
 spoken[0].onboundary({name:'word',charIndex})
 assert.equal(voice.introWord(),null)
})

test('short movement taps retain their duration across frame rates and hitches',()=>{
 for(const dt of [1/30,1/60,1/144,.1]){
  const pulses={KeyW:.055}
  let travel=0
  for(let i=0;i<12;i++){
   const value=heldAxis({},pulses,'KeyW',dt)
   assert.ok(value>=0&&value<=1)
   travel+=value*dt
  }
  assert.ok(Math.abs(travel-.055)<1e-8)
  assert.deepEqual(pulses,{})
 }
})

test('sprinting against a wall settles the lens and stops footsteps',()=>{
 const m=stance(),p={x:0,y:1.79,z:0,yaw:0,vy:0}
 let steps=0
 const frame=dt=>stride(m,p,dt,0,1,true,false,false,(x,z)=>{p.z=Math.max(-3,p.z+z)},()=>steps++)
 for(let i=0;i<20;i++)frame(1/60)
 assert.ok(m.run>.5&&steps>0)
 frame(.1)
 const count=steps
 for(let i=0;i<120;i++)frame(1/120)
 assert.equal(steps,count)
 for(const k of ['bob','sway','run'])assert.ok(Math.abs(m[k])<.001)
})

test('resolved warnings leave room for the next line and can trigger later',t=>{
 const {voice,audio,book}=rig(t)
 let danger=true
 voice.say('intro')
 voice.say('pressure',false,false,()=>danger)
 voice.say('brief')
 danger=false
 audio.onended()
 t.mock.timers.tick(480)
 assert.equal(audio.src,'voice/brief.mp3')
 assert.equal(book.seen.pressure,undefined)
 book.volume=0
 voice.refresh()
 assert.equal(voice.speaking(),false)
 voice.say('pressure',true)
 assert.equal(audio.src,'voice/pressure.mp3')
})

test('obsolete First Shift prompts make room for the completed link',t=>{
 const {voice,audio,book}=rig(t)
 let step=1
 voice.say('intro')
 voice.say('brief',false,false,()=>step===1)
 voice.say('bud',false,false,()=>step<3)
 step=3
 voice.say('link')
 audio.onended()
 t.mock.timers.tick(480)
 assert.equal(audio.src,'voice/link.mp3')
 assert.deepEqual(book.history,['intro','link'])
})
