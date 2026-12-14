import {dispatches} from '../src/dispatches.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {add,connect,evolve,harvest,plant,valid} from '../classic/sim.ts'
import {campaign,step,travel,attack,begin,task,stock} from '../classic/campaign.ts'
import fs from 'node:fs'
import {narrator} from '../src/voice.ts'
import {narrator as classicNarrator} from '../classic/voice.ts'
test('Every caption uses matching audio, local speech or silent text without requesting stale clips',t=>{
 const caption={},book={seen:{},history:[]}
 let clip='',spoken
 const local={localService:true,lang:'en-AU'}
 globalThis.Audio=class{pause(){} play(){return Promise.resolve()} set src(path){clip=path}}
 globalThis.document={getElementById:()=>caption,addEventListener(){}}
 globalThis.window={speechSynthesis:{getVoices:()=>[{lang:'en-US',localService:false},local],speak:u=>{spoken=u},cancel(){}}}
 window.SpeechSynthesisUtterance=globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text}}
 t.after(()=>{for(const key of ['Audio','document','window','SpeechSynthesisUtterance'])delete globalThis[key]})
 for(const createVoice of [narrator,classicNarrator]){
  const voice=createVoice(()=>book,()=>true)
  assert.match(voice.lines.intro,/Gary/)
  assert.match(voice.lines.beacon,createVoice===classicNarrator?/protein/:/enzyme/)
  window.speechSynthesis.getVoices=()=>[local]
  const recorded=JSON.parse(fs.readFileSync('src/recorded.json'))
  for(const [k,text] of Object.entries(voice.lines)){
   clip='';spoken=null;voice.say(k,true,true)
   assert.equal(caption.textContent,text)
   if(recorded[k]===text)assert.equal(clip,'voice/'+k+'.mp3')
   else if(Object.hasOwn(dispatches,k)){assert.equal(clip,'');assert.equal(spoken,null);assert.equal(caption.hidden,false)}
   else{assert.equal(clip,'');assert.equal(spoken.text,text);assert.equal(spoken.voice,local)}
  }
  window.speechSynthesis.getVoices=()=>[]
  voice.say('intro',true,true)
  assert.equal(caption.hidden,false)
  assert.equal(caption.textContent,voice.lines.intro)
  voice.stop()
 }
})
test('Full dinner, background production, failure, checkpoint and retry',()=>{
 let c=campaign(),s=c.zones[0]
 function run(seconds){for(let i=0;i<seconds*10;i++){step(c);if(i%10===0)assert.ok(task(c)[0])}}
 function grow(k,...parents){
  if(s.bio<20)for(let i=0;i<10;i++)harvest(s,i)
  for(let z=-6;z<=8;z++)for(let x=-6;x<=8;x++){
   let p={x,z}
   if(!valid(s,k,p)&&parents.every(n=>Math.hypot(n.x-x,n.z-z)<17)){
    let a=plant(s,k,p);for(let b of parents)assert.ok(connect(s,a,b).id);return a
   }
  }
  throw Error(k)
 }
 let d=s.nodes[1],f=grow('fermenter',d),v=grow('vent',f)
 run(25);assert.ok(evolve(s));grow('colony',d);grow('fermenter',d,v);run(65)
 assert.equal(c.stage,2)
 s=travel(c,1);grow('protein',grow('splitter',s.nodes[0]),grow('pump'));run(95)
 assert.equal(c.stage,3)
 s=travel(c,2);let press=grow('press',s.nodes[0]);grow('vent',grow('fermenter',press));grow('fibre',press,grow('pump'));run(120)
 assert.equal(c.stage,4)
 for(let i of [2,3]){
  s=travel(c,i);grow('beacon',grow('splitter',s.nodes[0]));assert.ok(!attack(s));run(20);assert.ok(attack(s))
  grow('drain',grow('gland',grow('pump')))
 }
 run(170);assert.equal(c.stage,5)
 grow('vault',grow('mixer',s.nodes[0]),grow('pump'));run(110)
 assert.equal(c.stage,6);assert.ok(stock(c)[0]>=30)
 let saved=JSON.stringify(c);assert.ok(begin(c));s.links=[];run(390);assert.equal(c.result,'loss')
 c=JSON.parse(saved);assert.ok(begin(c));run(389);assert.equal(c.result,'');run(1);assert.equal(c.result,'win',JSON.stringify(c.failed))
})
