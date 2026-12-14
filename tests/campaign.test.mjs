import test from 'node:test'
import assert from 'node:assert/strict'
import {add,connect,evolve,harvest,plant,valid} from '../classic/sim.ts'
import {campaign,step,travel,attack,begin,task,stock} from '../classic/campaign.ts'
import fs from 'node:fs'
test('Every caption has a bundled voice track',()=>{
 for(let k in JSON.parse(fs.readFileSync('src/lines.json')))assert.ok(fs.statSync('public/voice/'+k+'.mp3').size>8000)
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
