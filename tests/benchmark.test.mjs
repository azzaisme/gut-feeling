import test from 'node:test'
import assert from 'node:assert/strict'
import {benchmark,deviceInfo,report} from '../src/benchmark.ts'

test('FPS uses elapsed time and includes long frames in the tail',()=>{
 const b=benchmark()
 for(const ms of [NaN,Infinity,-1,0])b.add(ms)
 assert.equal(b.stats(),null)
 for(let i=0;i<98;i++)b.add(10)
 b.add(20);b.add(1000)
 assert.deepEqual(b.stats(),{count:100,seconds:2,fps:50,median:10,p99:20,worst:1000})
 b.clear()
 assert.equal(b.stats(),null)
})

test('Old frames roll out of a bounded sample even after buffer wrap',()=>{
 const b=benchmark()
 b.add(700)
 for(let i=0;i<18000;i++)b.add(5)
 assert.deepEqual(b.stats(),{count:6000,seconds:30,fps:200,median:5,p99:5,worst:5})
})

test('Report handles restricted hardware details and omits full user agent',()=>{
 const nav={userAgent:'Windows Chrome/140.1 Edg/141.2 Sensitive',hardwareConcurrency:8}
 const info=deviceInfo(nav,{getExtension(){throw Error('disabled')}})
 const text=report(null,null,info)
 assert.match(text,/Windows · Edge 141/)
 assert.match(text,/GPU · Unavailable/)
 assert.doesNotMatch(text,/Sensitive|undefined|FPS average/)
 const gl={getExtension:()=>({UNMASKED_RENDERER_WEBGL:7}),getParameter:id=>id===7?'Sample renderer':null}
 assert.ok(deviceInfo(nav,gl).includes('GPU · Sample renderer'))
})
