import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,statSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {requests,record,review} from '../scripts/record.mjs'
test('installed track manifest covers each script key and audition takes can be reused',async()=>{
 const recorded=JSON.parse(readFileSync('src/recorded.json','utf8'))
 const script=requests('all')
 assert.equal(script.length,126)
 const lines=JSON.parse(readFileSync('src/lines.json','utf8'))
 assert.deepEqual(Object.keys(recorded).sort(),Object.keys(lines).sort())
 for(const [key,text] of Object.entries(lines)){
  assert.equal(script.find(row=>row.key===key)?.body.text,text)
  assert.ok(recorded[key].trim())
  assert.ok(statSync('public/voice/'+key+'.mp3').size>1024)
 }
 const folder=mkdtempSync(join(tmpdir(),'gut-voice-'))
 try{
  let calls=0
  const options={folder,voice:'mockVoice123',mode:'audition',client:{textToSpeech:{async convert(){
   calls++;return Buffer.concat([Buffer.from('ID3'),Buffer.alloc(2048)])
  }}}}
  await record(options);await record(options)
  assert.equal(calls,3)
  await assert.rejects(record({...options,mode:'all',apply:true}))
  assert.equal(calls,3)
  await assert.rejects(record({...options,mode:'unexpected'}))
 }finally{rmSync(folder,{recursive:true,force:true})}
})

test('remaining excludes audition even with an empty cache and review stays offline',async t=>{
 const folder=mkdtempSync(join(tmpdir(),'gut-review-'))
 t.after(()=>rmSync(folder,{recursive:true,force:true}))
 const voice='mockVoice123',calls=[]
 const options={voice,folder,client:{textToSpeech:{async convert(id,body){
  calls.push(body.text)
  return Buffer.concat([Buffer.from('ID3'),Buffer.alloc(2048)])
 }}}}
 const audition=requests('audition')
 assert.deepEqual(audition.map(r=>r.key),['intro','pressure','find11-4'])
 await record({...options,mode:'remaining'})
 assert.deepEqual(calls,requests('all').filter(r=>!audition.some(a=>a.key===r.key)).map(r=>r.body.text))
 assert.throws(()=>review(voice,folder,'all'),/Incomplete/)
 const files=await record({...options,mode:'audition'})
 assert.throws(()=>review('otherVoice',folder),/Incomplete/)
 const html=readFileSync(review(voice,folder),'utf8')
 const sources=[...html.matchAll(/<audio [^>]*src="([^"]+)"/g)].map(m=>join(folder,m[1]))
 assert.deepEqual(sources,files)
 assert.doesNotMatch(html,/https?:|ELEVENLABS_API_KEY/)
 assert.equal(readFileSync(review(voice,folder,'all'),'utf8').match(/<audio /g).length,126)
 assert.equal(calls.length,126)
})
