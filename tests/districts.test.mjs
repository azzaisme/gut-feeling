import assert from 'node:assert/strict'
import test from 'node:test'
import {localWeather} from '../src/frontier.ts'
import {rhythm,surge,tideLabel} from '../src/rhythm.ts'
import {landscape} from '../src/campaign.ts'
import {readFileSync} from 'node:fs'

test('Tide HUD, tissue forecast and inlet agree across fast-forward boundaries',()=>{
 for(const [time,peak,left] of [[0,true,20],[19.75,true,1],[20,false,40],[59.75,false,1],[60,true,20],[360020,false,40]]){
  for(const index of [4,8,11]){
   const z={index,time,voyage:{}}
   const w=localWeather(z,{food:1,water:1,pressure:0,demand:1})
   assert.equal(surge(z),peak)
   const [label,,forecast]=rhythm(z)
   assert.equal(tideLabel(z),label+' · '+left+'s')
   assert.ok(forecast.includes('for '+left+' s.'))
   assert.ok(forecast.includes(index===4?'Food ×'+w.food:'Water ×'+w.water))
   if(index===11)assert.ok(forecast.includes('+'+w.pressure+' pressure/s'))
  }
 }
 for(const index of [0,1,2,3,5,6,7,9,10])assert.equal(tideLabel({index,time:2}),null)
})

test('Every atlas image and compatibility bank is a distinct WebP',()=>{
 const assets=new Set()
 for(let i=0;i<12;i++){
  for(const file of [landscape(i).slice(4,-1),'districts/'+i+'-sprite.webp']){
   const data=readFileSync('public/'+file)
   assert.equal(data.toString('ascii',8,12),'WEBP')
   assets.add(data.toString('base64'))
  }
 }
 assert.equal(assets.size,24)
})

import {campaign,openWorld,weather,inletForecast} from '../src/campaign.ts'
import {supply} from '../src/metabolism.ts'
import {dt} from '../src/sim.ts'

test('Expedition comparison matches inlet accounting with grafts and water relic',()=>{
 const c=campaign()
 const arrival=inletForecast(c,4)
 assert.equal(arrival.visited,false)
 assert.equal(arrival.left,20)
 assert.equal(c.zones.length,1)
 openWorld(c)
 for(const index of [4,8,11]){
  const z=c.zones[index]
  z.visited=true
  z.relics=[1]
  c.zones[4+(index-4+6)%8].voyage.grafts=[1,2]
  for(const time of [19.75,59.75]){
   z.time=time
   const before=JSON.stringify(c)
   const estimate=inletForecast(c,index)
   assert.equal(JSON.stringify(c),before)
   for(const rate of [estimate.now,estimate.next]){
    const key=index===4?'host':'waterIn',base=z[key]
    supply(z,localWeather(z,weather(c),c))
    assert.ok(Math.abs((z[key]-base)/dt-rate)<1e-8)
    z.time+=dt
   }
  }
 }
})
