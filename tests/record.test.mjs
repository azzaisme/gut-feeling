import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,statSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {requests,record} from '../scripts/record.mjs'
test('installed tracks match their scripts and audition takes can be reused without more requests',async()=>{
 const recorded=JSON.parse(readFileSync('src/recorded.json','utf8'))
 const script=requests('all')
 assert.equal(script.length,126)
 for(const [key,text] of Object.entries(recorded)){
  assert.equal(script.find(row=>row.key===key)?.body.text,text)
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
