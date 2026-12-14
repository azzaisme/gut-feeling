// Node-only recording desk. No runtime API calls, no secrets in the browser bundle.
import {ElevenLabsClient} from '@elevenlabs/elevenlabs-js'
import {readFileSync,writeFileSync,existsSync,mkdirSync,renameSync,copyFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const lines=JSON.parse(readFileSync(new URL('../src/lines.json',import.meta.url),'utf8'))
const audition=['intro','pressure','find11-4']
const modelId='eleven_multilingual_v2'
export function requests(mode){
 if(!['audition','all'].includes(mode))throw Error('Choose audition or all')
 return (mode==='audition'?audition:Object.keys(lines)).map(key=>{
  const quiet=key.startsWith('find')||['loss','idle','win','encore'].includes(key)
  return {key,body:{text:lines[key],modelId,outputFormat:'mp3_44100_128',voiceSettings:{
   speed:quiet?.91:key==='pressure'?1.02:.97,stability:quiet?.54:.44,
   similarityBoost:.78,useSpeakerBoost:true,style:.12
  }}}
 })
}
export async function record({mode,voice,folder,client,apply=false}){
 if(!/^[A-Za-z0-9_-]{8,80}$/.test(voice))throw Error('Choose an ElevenLabs voice ID')
 mkdirSync(folder,{recursive:true})
 const jobs=requests(mode).map(({key,body})=>{
  const hash=createHash('sha256').update(JSON.stringify([voice,body])).digest('hex').slice(0,16)
  return {key,body,file:resolve(folder,key+'-'+hash+'.mp3')}
 })
 for(const {body,file} of jobs){
  if(existsSync(file))continue
  if(apply)throw Error('Missing recording. Record this version before applying.')
  const stream=await client.textToSpeech.convert(voice,body,{maxRetries:0})
  const bytes=Buffer.from(await new Response(stream).arrayBuffer())
  if(bytes.length<1024||!(bytes.toString('ascii',0,3)==='ID3'||bytes[0]===255&&(bytes[1]&224)===224))throw Error('Invalid audio')
  writeFileSync(file+'.part',bytes)
  renameSync(file+'.part',file)
 }
 if(apply){
  const manifest=new URL('../src/recorded.json',import.meta.url)
  const recorded=JSON.parse(readFileSync(manifest,'utf8'))
  for(const {file,key} of jobs){
   copyFileSync(file,new URL('../public/voice/'+key+'.mp3',import.meta.url))
   recorded[key]=lines[key]
  }
  writeFileSync(manifest,JSON.stringify(recorded,null,2)+'\n')
 }
 return jobs.map(j=>j.file)
}
async function main(){
 const [cmd='plan',mode='audition',voice]=process.argv.slice(2)
 if(cmd==='plan'){
  for(const set of ['audition','all']){
   const rows=requests(set)
   console.log(set, rows.length,'clips,',rows.reduce((n,r)=>n+r.body.text.length,0),'characters before caching')
   if(set==='audition')for(const {key,body} of rows)console.log(key,body.text)
  }
  return
 }
 if(!['record','voices','apply'].includes(cmd))throw Error()
 let client
 if(cmd!=='apply'){
  if(!process.env.ELEVENLABS_API_KEY)throw Error()
  client=new ElevenLabsClient()
 }
 if(cmd==='voices'){
  const result=await client.voices.search({accent:'australian',gender:'male',pageSize:50})
  for(const v of result.voices)console.log(v.voiceId,v.name,v.labels?.age||'')
  if(!result.voices.length)console.log('Save an Australian male voice in My Voices or supply its ID directly.')
  return
 }
 const files=await record({mode,voice,folder:'.takes',client,apply:cmd==='apply'})
 console.log(cmd==='apply'?'Installed in public/voice':files.join('\n'))
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 main().catch(e=>{
  console.error('Recording desk stopped.',e.statusCode||'','Check setup, voice ID, permissions and available takes. See README.')
  process.exitCode=1
 })
}
