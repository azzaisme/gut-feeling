// Node-only recording desk. No runtime API calls, no secrets in the browser bundle.
import {ElevenLabsClient} from '@elevenlabs/elevenlabs-js'
import {readFileSync,writeFileSync,existsSync,mkdirSync,renameSync,copyFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {basename,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const lines=JSON.parse(readFileSync(new URL('../src/lines.json',import.meta.url),'utf8'))
const audition=['intro','pressure','find11-4']
const modelId='eleven_multilingual_v2'
export function requests(mode){
 if(!['audition','remaining','all'].includes(mode))throw Error('Choose audition, remaining or all')
 const keys=mode==='audition'?audition:Object.keys(lines)
 return keys.filter(key=>mode!=='remaining'||!audition.includes(key)).map(key=>{
  const quiet=key.startsWith('find')||['loss','idle','win','encore'].includes(key)
  return {key,body:{text:lines[key],modelId,outputFormat:'mp3_44100_128',voiceSettings:{
   speed:quiet?.91:key==='pressure'?1.02:.97,stability:quiet?.54:.44,
   similarityBoost:.78,useSpeakerBoost:true,style:.12
  }}}
 })
}
function jobsFor(mode,voice,folder){
 if(!/^[A-Za-z0-9_-]{8,80}$/.test(voice))throw Error('Choose an ElevenLabs voice ID')
 return requests(mode).map(({key,body})=>{
  const hash=createHash('sha256').update(JSON.stringify([voice,body])).digest('hex').slice(0,16)
  return {key,body,file:resolve(folder,key+'-'+hash+'.mp3')}
 })
}

export function review(voice,folder,mode='audition'){
 const jobs=jobsFor(mode,voice,folder)
 if(jobs.some(job=>!existsSync(job.file)))throw Error('Incomplete recordings')
 const cues={intro:'Relief at having company',pressure:'A matter-of-fact warning','find11-4':'A quiet moment with the family'}
 const tracks=jobs.map(({key,body,file},i)=>{
  const text=body.text.replaceAll('&','&amp;').replaceAll('<','&lt;')
  return `<section><h2>${i+1}. ${cues[key]||key}</h2><p>${text}</p>
<audio controls preload="none" src="${basename(file)}"></audio></section>`
 })
 const page=resolve(folder,mode+'-'+voice+'.html')
 writeFileSync(page,`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; media-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Gut Feeling · Narrator review</title>
<style>
body{margin:3rem auto;padding:0 1rem;max-width:38rem;background:#12282a;color:#fff6e5;font:1.1rem/1.5 system-ui}
h1,h2{line-height:1.2}h2{font-size:1.1rem;color:#9ce4cb}
section{border-top:1px solid #416061;margin-top:1.4rem;padding-top:.5rem}
audio{width:100%}button{font:inherit;border:0;border-radius:2rem;background:#ffb393;padding:.5rem 1rem;cursor:pointer}
</style>
<main>Gut Feeling · Private review<h1>Autonomic nervous system</h1>
<button>Play all ${jobs.length}</button>
${tracks.join('\n')}</main>
<script>
const clips=[...document.querySelectorAll('audio')]
let sequence=false
function start(clip){clip.currentTime=0;clip.play()}
document.querySelector('button').onclick=()=>{sequence=true;start(clips[0])}
clips.forEach((clip,i)=>{
 clip.onplay=()=>clips.forEach(other=>{if(other!==clip)other.pause()})
 clip.onended=()=>{if(sequence&&clips[i+1])start(clips[i+1]);else sequence=false}
})
</script></html>`,{mode:0o600})
 return page
}

export async function record({mode,voice,folder,client,apply=false}){
 const jobs=jobsFor(mode,voice,folder)
 mkdirSync(folder,{recursive:true,mode:0o700})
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
 if(cmd==='review'){
  console.log(review(voice,'.takes',mode))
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
