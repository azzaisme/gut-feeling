import test from 'node:test'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
import {newGame,add,defs} from '../src/sim.ts'

// Load the production shader materials and instancing code without requiring a GPU.
const bundle=buildSync({stdin:{contents:`export * from './src/goop.ts'; export {paintSize} from './src/soft.ts'`,resolveDir:process.cwd()},bundle:true,platform:'node',write:false,format:'esm',
 alias:{three:import.meta.resolve('three')},external:['file://*']})
const {slime,sources,dropState,paintSize}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'))

test('drips follow the arch of each elevated tube',()=>{
 const s=newGame()
 s.links=s.links.slice(0,1)
 const low=sources(s)
 s.links[0].raised=true
 const raised=sources(s)
 assert.deepEqual(raised.slice(0,-4),low.slice(0,-4))
 assert.ok(raised.at(-3)[1]>low.at(-3)[1]+1.4)
 assert.ok(raised.at(-2)[1]>low.at(-2)[1]+1.4)
})

test('gel draws only live droplets and splash rings across a full cycle',()=>{
 const s=newGame()
 for(const [j,k] of Object.keys(defs).entries())add(s,k,j%6-3,Math.floor(j/6))
 const gel=slime(null,s),anchors=sources(s)
 assert.equal(gel.root.children.filter(m=>!m.isInstancedMesh).length,2)
 let peak=0
 for(let j=0;j<120;j++){
  const t=j/10
  gel.animate(t,{x:0,z:6.66})
  let expected=anchors.length,instances=0,triangles=0
  for(const [,y,,id,,w] of anchors){
   const {age,fall,splash}=dropState(t,id,y,w)
   if(age>=0&&fall>0)expected+=2 // The droplet and its glint
   if(splash>=0&&splash<1)expected++
  }
  for(const m of gel.root.children){
   triangles+=(m.isInstancedMesh?m.count:1)*m.geometry.index.count/3
   if(!m.isInstancedMesh)continue
   instances+=m.count
   assert.equal(m.visible,m.count>0)
   for(let i=0;i<m.count;i++)assert.ok(m.instanceMatrix.array[i*16+13]>0)
  }
  assert.equal(instances,expected)
  peak=Math.max(peak,triangles)
 }
 assert.ok(peak<400000,'38-node gel triangle budget exceeded: '+peak)
})

test('fallback renderer budgets portrait and landscape pixels at high density',()=>{
 for(const [w,h] of [[3840,2160],[1080,2400],[1200,1200],[390,844],[3440,1440]]){
  const {width,height,bw,bh}=paintSize(w,h,3)
  assert.ok(width*height<=2280*1283)
  assert.ok(bw*bh<=1240*698)
  assert.ok(Math.abs((width/height)/(w/h)-1)<.003)
  assert.ok(Math.abs((bw/bh)/(w/h)-1)<.003)
 }
})
