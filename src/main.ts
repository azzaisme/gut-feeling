import {recoveryView} from './recovery'
import {startShift,lesson,coaching,traceOutputs} from './shift'
import {picked} from './cheer'
import {titleEffects,menuFeedback} from './jelly'
import {flowSurvey,surveyCamera} from './flowSurvey'
import {laneOffset,membraneState,previewMembrane} from './belts'
import {shiftStory} from './shiftStory'
import {benchmark,deviceInfo,report} from './benchmark'
import {rhythm,tideLabel} from './rhythm'
import {shotPose,clearShot,tourPose,titlePose} from './shots'
import {dispatches} from './dispatches'
import {legacy,legacyPanel,finales,finishLegacy,relay} from './legacy'
import {soundscape} from './soundscape'
import {critical,instruments} from './triage'
import './accessibility'
import {controller} from './controller'
const padInput=controller()
import {accessible,exits,frontiers,passageKey} from './frontier'
import {enterHollow} from './hollow'
import {expedition} from './expeditions'
let passage=null
function surface(recovered=false){
 passage?.dispose();passage=null;clearInput();save()
 if(recovered){flourish(690);say('find'+book.at+'-'+state.voyage.level,true,true)}
 action('frontier',book.at)
}
function descendHollow(){
 clearInput();choose('gather',false)
 passage=enterHollow(book,canvas,render,surface,flourish,say,preferences.bindings)
 if(passage){resumeView();save()}
}
import {sites,ecosystem,deposits,gateEntry,routine,routines} from './ecology'
import {biomeUI} from './biomeUI'
import {specimens} from './specimens'
let samples
import {stance,stride,heldAxis} from './stride'
import {ports,scan} from './field'
const gait=stance()
let focusing=false,port='',portNode=null
import {mouseLook} from './mouselook'
import {trigger,meter,active} from './reflex'
import {requests,accept,requestPace,notes} from './requests'
import {diagnose,urgent,effects} from './director'
import {microscope} from './scope'
import {unfinished,needsForestWater,guildReport,guildStats} from './guidance'
import {layout,plans} from './plans'
import {program} from './metabolism'
import {weather,events,buy,respec,ready,audit} from './campaign'
import {inputs,outputs,pads,unlink,undo,reclaim,resources,upgrades,blueprint,stamp,configure} from './sim'
import {parseSave} from './saves'
import {slots,saves} from './saves'
import {icon,issue,network,catalogue} from './interface'
import {campaign,step as simulate,travel,regions,skies,landscape,chapters,briefs,attack,begin,guilds,mean,stock,task} from './campaign'
import {narrator} from './voice'
import {slime} from './goop'
import {school} from './swarm'
import {optics,reflectFactory} from './optics'
import {patrol} from './immune'
let jelly,swim,finish,guards
import {atmosphere,burst} from './cinema'
let fly=false,flyTime=0
import {T,bake,ghostMat,clock,heal,sky,group,glow,shade,dispose,v,orb,rand,range,rgb} from './art'
import {machine,biomass,organism,tube} from './life'
import {hand,renderIcons} from './equipment'
import {world,walkFactory} from './world'
import {newGame,defs,health,dist,cap,cost,valid,plant,harvest,get,linkInfo,connect,remove,status,connected} from './sim'
import {software} from './soft'
let soft=null,ghost=null,clean=false,pulses={},decorations=[]
const $=id=>document.getElementById(id)
const canvas=$('view'),panel=$('panel')
const mobile=matchMedia('(pointer:coarse)').matches
const stages=['gather','collector','digester','vacuole','colony','fork','link','relay']
let yaw=0,resource='water',strong=false,pin=0,copySettings=null,selection=[],stampIndex=-1,pendingStamp,partners=[],pendingFile,remapping=''
const num=x=>Number(x||0).toFixed(1)
const fmt=x=>Math.round(x*100)/100
import {options,cycle} from './preferences'
let stored,optionsError=false
try{stored=JSON.parse(localStorage.getItem('gut-options'))}catch{optionsError=true}
const preferences=options(stored,mobile,matchMedia('(prefers-reduced-motion: reduce)').matches)
let titleDirty=true,titleHeld=false,titleSample=0,titleFrames=0
function applyMotion(){
 titleDirty=true
 document.documentElement.classList.toggle('still',!!preferences.still)
 if(preferences.still&&opening){
  for(const el of document.querySelectorAll('#eyes,#drip'))for(const a of el.getAnimations())a.cancel()
  $('eyes').style.transform=''
 }
}
function persist(){
 applyMotion();updateKeys()
 try{localStorage.setItem('gut-options',JSON.stringify(preferences));optionsError=false}
 catch{optionsError=true}
}
function remember(key,value){
 preferences[key]=value
 persist()
}
function applyDeviceOptions(){
 sound=preferences.sound??sound
 quality=preferences.quality??quality
 for(const key of ['quiet','silent','captions','volume'])if(preferences[key]!==undefined)book[key]=preferences[key]
}
const actions={KeyY:"Expeditions",KeyC:'Living biome',KeyG:'Reflex',KeyN:'Gary’s requests',KeyQ:'Microscope',KeyO:'Factory view',KeyW:'Forward',KeyA:'Left',KeyS:'Back',KeyD:'Right',KeyE:'Use',KeyF:'Link',KeyR:'Rotate',KeyB:'Build',KeyM:'Atlas',KeyJ:'Log',KeyT:'Time',KeyL:'Toggle free cursor',KeyU:'Adaptations',KeyX:'Remove',KeyV:'Tour',KeyH:'Hide interface',KeyP:'Pause',AltLeft:'Flow overlay',Space:'Jump',Tab:'Production'}
const mapped=code=>preferences.bindings?.[code]||code
function scaleUI(){for(let id of ['panel','guide','toolbar','vitals','dock','caption'])$(id).style.zoom=preferences.scale||1}
const titles={gather:'Bio-scanner',link:'Link'}
const title=kind=>defs[kind]?.name||titles[kind]
let state=newGame(),player={x:0,z:innerWidth<innerHeight?9.48:6.66,y:1.79,yaw:0,pitch:-.04,vy:0}
let render,scene,cam,land,tool,models={},icons={},preview,ringLight,nodes=new Map(),lines=new Map(),buds=[],target,screen={x:0,y:0},pointer={x:0,y:0},lastTime=0,t=0,motion=0,recoil=0,oldGoal='',lastSave=0,mode='gather',src=null,curHover='',msgTime=0,acc=0,keys={},mouse=null,stickOwner=null,stick={x:0,y:0},markers=[],wonPending=false,lookLocked=false,zoom=1
let sound=true,context,master
let book=campaign(state),checkpoint=null,speed=1,opening=true,loaded=false,quality=1,ending=0,lastActivity=0
let practice=null
let slot=1,token=null,files,saveError='',listed=[]
const snapshot=()=>({book,player,sound,zoom,checkpoint,quality,underground:!!passage})
function install(a){
 book=a.book;state=book.zones[book.at];player={...a.player,vy:0,y:1.79}
 underground=!!a.underground&&!!state.voyage?.route;checkpoint=a.checkpoint||null;sound=a.sound??true;zoom=a.zoom||1;quality=a.quality??1;loaded=true
 applyDeviceOptions()
}
const voice=narrator(()=>book,()=>sound)
const say=voice.say
const needsBud=()=>book.at===0&&firstLink()&&!state.harvests&&!book.dismissedShift
const coachBud=()=>say('brief',false,false,needsBud)
const names=Object.keys(defs)
let skyCache={}
let underground=false
const hints=new Map()
const keyName=code=>{
 if(!hints.has(code))hints.set(code,passageKey(preferences.bindings,code))
 return hints.get(code)
}
function firstLink(){
 return book.stage===1&&book.at===0&&!connected(state,state.nodes[1],'food')
}
const ecoUI=biomeUI({campaign:()=>book,player:()=>player,icons:()=>icons,dialog,resume:resumeView,save,tone:flourish,refresh,say,scanner:()=>choose('gather',false)})
const lens=microscope({campaign:()=>book,player:()=>player,icons:()=>icons,dialog,action,
 commit:(changed=true)=>{if(book.trial!==null)book.interventions++;if(changed){choose('gather',false);sync()}save()},
 tone:(f=385)=>flourish(f),speed:change=>{if(change)speed=speed===1?2:speed===2?4:1;return speed}})
async function loadSky(pic){
 // Retry once from the original texture if the compact asset fails or stalls.
 for(const ext of ['webp','png']){
  const abort=new AbortController()
  const timer=setTimeout(()=>abort.abort(),12000)
  try{
   const response=await fetch(pic+'.'+ext,{signal:abort.signal})
   if(!response.ok)continue
   const url=URL.createObjectURL(await response.blob())
   try{return await new T.TextureLoader().loadAsync(url)}
   finally{URL.revokeObjectURL(url)}
  }catch(error){if(ext==='png')throw error}
  finally{clearTimeout(timer)}
 }
 throw Error('Panorama unavailable')
}
async function backdrop(i){
 const pic=skies[i]
 const pending=skyCache[pic]??=loadSky(pic)
 try{
  const tex=await pending
  if(state.index!==i)return
  tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping;sky.value=tex;soft?.setSky(tex.image,i)
 }catch(error){
  if(skyCache[pic]===pending)delete skyCache[pic]
  throw error
 }
}
function downloadSave(text){
 const a=document.createElement('a')
 a.download='Gut-Feeling-slot-'+slot+'-recovery.json'
 a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}))
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function save(){
 if(opening||halted||practice)return true
 try{
  token=files.write(slot,snapshot(),token);saveError='';return true
 }catch(e){
  saveError=e.message?.startsWith('This save')?e.message:'Cannot save. Check available space and browser storage permissions.'
  message(saveError,5);return false
 }
}
function restore(){
 try{
  files=saves(localStorage);slot=files.current()
  const entry=files.read(slot)
  if(entry.data){token=entry.token;install(entry.data)}
  else if(entry.broken)saveError='Unreadable saves · Choose a slot to replace'
 }catch{saveError='Storage unavailable. You can play but progress will be lost.'}
}
const slotPlace=i=>listed[i-1]?.data?regions[listed[i-1].data.book.at]:listed[i-1]?.broken?'Unreadable save':'Empty slot'
function manager(){
 if(practice){action('pause');return}
 if(!opening&&!save()){dialog('Save unavailable','<p>'+saveError+'</p>'+btn('recover','Download current progress',0,true)+btn('close','Back'));return}
 try{listed=slots.map(i=>files.read(i))}
 catch{dialog('Save unavailable','<p>Allow local storage in this browser to use save files.</p><a class="btn" href="classic.html">Classic saves</a>'+btn('close','Back'));return}
 let rows=listed.map(({broken,data},j)=>{
  let i=j+1,b=data?.book,here=!opening&&slot===i
  let info=b?(b.result==='win'?'Free build':b.trial!==null?'Dinner test':b.result==='loss'?'Dinner review':'Chapter '+b.stage+' of 8')+' · '+Math.round(b.zones[b.at].recovery)+'% recovery':'Start from the Cradle'
  if(b)info+='<br>'+(data.underground?'Resume underground':b.job?requests[b.job.id][0]+' · '+Math.ceil(b.job.left)+'s left':task(b)[0])
  let date=data?.savedAt?new Date(data.savedAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):''
  return '<section class="file '+(here?'current':'')+'"><div class="landscape" style="background-image:'+landscape(b?.at??0)+'"></div><div class="fileinfo"><header>Slot '+i+(here?' · Playing':opening&&loaded&&slot===i?' · Last played':'')+'</header><h3>'+(broken?'Unreadable save':b?regions[b.at]:'Empty slot')+'</h3><small>'+(broken?'Cannot load this file':info)+'</small><small>'+date+'</small></div><div class="filebuttons">'+
  (b?btn(here?'close':'loadfile',here?'Resume':'Continue',i,i===slot):broken?'':btn('newfile','New game',i,i===slot))+
  (b||broken?btn('replace','Start over',i):!opening?btn('copyfile','Copy current',i):'')+btn('importfile','Import',i)+(b||broken?btn('exportfile','Export',i):'')+'</div></section>'
 }).join('')
 dialog('Save files','<p>Each campaign autosaves in this browser. '+(opening?'Choose a slot to play.':'Copying switches you to the new copy.')+ '</p>'+rows+'<a class="btn" href="classic.html">Classic saves</a>'+btn('close',opening?'Back to title':'Back to game'),'files')
}
function openFile(i,mode){
 if(practice)return
 const entry=listed[i-1]
 if(!entry)return
 const fresh=mode==='newfile',copy=mode==='copyfile'
 const data=fresh?{book:campaign(),player:{x:0,y:1.79,z:innerWidth<innerHeight?9.48:6.66,pitch:-.04,yaw:0,vy:0},zoom:1,quality,sound}:copy?snapshot():entry.data
 if(!data)return
 if(fresh)startShift(data.book)
 let written
 try{written=files.write(i,data,entry.token)}
 catch{dialog('Couldn’t open slot '+i,'<p>Storage is unavailable or the save has changed. No progress was replaced.</p>'+btn('files','Back to saves'));return}
 voice.stop();clearInput();strong=false;pin=0;selection=[];stampIndex=-1;copySettings=null
 for(let a of nodes.values())dispose(a.g)
 for(let a of lines.values())dispose(a.g)
 nodes.clear();lines.clear()
 slot=i;token=written;install(data);speed=1;ending=0;motion=acc=recoil=0;lastSave=t;oldGoal=''
 $('guide').classList.remove('tucked');$('signals').replaceChildren();markers=[]
 backdrop(book.at).catch(()=>message('Panorama unavailable'));size();sync();soundIcon();choose('gather',false)
 resumeView();enter(fresh,copy);message('Slot '+slot+(copy?' · Copy saved':fresh?' · New campaign':' · Loaded'))
}
let descent=null
const introPhrases=voice.lines.intro.trim().split(/(?<=[.!?])\s+/)
// John's Multilingual v2 take. Align the scanner with "Number two" and
// the launch with "You take the gut", keeping the descent at normal speed.
const phraseStarts=[.731,1.985,3.170,4.203,5.805]
function nurseryTime(seconds){
 const select=phraseStarts[1],launch=phraseStarts[4]
 if(seconds<select)return seconds*3.35/select
 if(seconds<launch)return 3.35+(seconds-select)*4.25/(launch-select)
 return 7.6+seconds-launch
}
const wordStarts=introPhrases.slice(1).map(phrase=>voice.lines.intro.indexOf(phrase))
function startIntro(replay){
  descent={start:performance.now(),elapsed:0,last:0,cue:0,replay}
  $('nursery').hidden=false
  $('nursery').style.opacity='1'
  $('assignment').textContent='Any volunteers?'
  window.paintNursery(0)
  document.body.classList.add('descending')
  $('landing').hidden=false
  note(92,.58,.48,0,.42);note(65,.5,.35,.24,.55);note(172,1.55,.15,.65,.29)
}
function skipDescent(completed=false){
 if(descent!==null){
  if(!completed)voice.stop()
  if(!descent.replay)coachBud()
 }
 if(descent)window.releaseNursery?.()
 descent=null
 $('nursery').hidden=true
 document.body.classList.remove('descending')
 $('landing').hidden=true
}
let leaveTitle
function enter(fresh=false,copy=false){
 if(opening&&!loaded&&!book.clock)startShift(book)
 if(opening)leaveTitle?.()
 skipDescent()
 if(master)master.gain.value=sound?.22:0
 opening=false;$('start').hidden=true;$('ui').hidden=false;startSound();lastActivity=t
 if(book.result==='loss'){action('report');return}
 if(underground){underground=false;descendHollow()}
 if(!mobile){
  viewMouse.acquire()
  if(!firstLink()&&!passage)message('Mouse to look · Hold RMB to scan · '+keyName('KeyL')+' for cursor · Esc to pause',4)
 }
 if(window.paintNursery&&!preferences.still&&!book.seen.intro&&!copy&&book.clock===0&&!passage){
  startIntro(false)
 }
 if(!copy){if(!fresh&&loaded&&book.seen.intro)say(book.trial!==null?'backDinner':passage?'backHollow':book.result==='win'?'backWin':'return',true,true);else{say('intro');if(!descent)coachBud()}}
 save()
}
function size(){
 titleDirty=true
 let w=innerWidth,h=innerHeight
 if(render)render.setPixelRatio(Math.min(devicePixelRatio*quality,3,Math.sqrt((preferences.economy?1555200:12500000)/(w*h))))
 if(render)render.setSize(w,h,false)
 cam.aspect=w/h;cam.fov=preferences.fov||75;cam.updateProjectionMatrix();soft?.size()
}
let ambience
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)context?.suspend().catch(()=>{})
 else if(sound&&!opening)startSound()
})
function startSound(){
 if(!sound)return
 try{
 if(!context){
  context=new AudioContext();master=context.createGain();master.gain.value=.22;master.connect(context.destination)
  if(context.createStereoPanner)ambience=soundscape(context,master)
 }
 if(context.state==='suspended'||context.state==='interrupted')context.resume().catch(()=>{})
 }catch{}
}
function note(f=400,d=.14,g=.2,delay=0,slide=1){
 if(!sound||!context)return
 const o=context.createOscillator(),gain=context.createGain(),a=context.currentTime+delay
 o.type='sine';o.frequency.setValueAtTime(f,a);o.frequency.exponentialRampToValueAtTime(f*slide,a+d)
 gain.gain.setValueAtTime(.0001,a);gain.gain.exponentialRampToValueAtTime(g,a+.016);gain.gain.exponentialRampToValueAtTime(.0001,a+d)
 o.connect(gain);gain.connect(master);o.start(a);o.stop(a+d+.02)
}
let beat=0,nextPulse=0,lastThump=-10
function score(){
 if(context?.state!=='running'||!sound||book.quiet||context.currentTime<nextPulse)return
 const duck=voice.speaking()?.32:1
 const danger=state.bloom>35||state.pressure>40,delay=danger?.43:book.phase==='sleep'?.94:.73
 const root=[130.81,146.83,110,164.81][book.at%4],i=beat%16
 const notes=[1,1.5,2,2.25,2.5,3,3.75]
 const harmony=[1,.75,.83333,.66667][Math.floor(beat/16)%4]
 if(i%4===0){
  lastThump=context.currentTime
  note(74,.202,.19,0,.53);note(64,.176,.125,.202,.63)
  note(root*harmony,delay*4,.071*duck,0,1.005)
  note(root*1.5*harmony,delay*3.7,.036*duck,.164,.995)
 }
 if(i%3===0||danger){
  let f=root*notes[(i+book.at+Math.floor(beat/32))%7]*harmony
  note(f,delay*2.46,.085*duck,0,1.002);note(f*2.006,delay*1.4,.028*duck,.034,.998)
  note(f*1.5,.8,.024*duck,delay*.75)
 }
 if(state.pressure>30)note(140,.34,.14,0,2.64)
 beat++;nextPulse=context.currentTime+delay
}
function flourish(f=330){[1,1.25,1.5,2].forEach((a,i)=>note(a*f,.52,.37,i*.094))}
let pathPreview=null,previewKey=''
function hidePath(){
 pathPreview?.dispose();pathPreview=null;previewKey=''
}
const samePair=(l,from,to)=>(l.from===from&&l.to===to)||(l.from===to&&l.to===from)
function showPath(q){
 if(soft||!q?.from){hidePath();return}
 const affordable=state.bio>=q.paid,key=[state.index,q.from,q.to,q.key,affordable,state.links.length].join(':')
 if(key===previewKey)return
 hidePath();previewKey=key
 const lane=laneOffset(state.links.filter(l=>samePair(l,q.from,q.to)).length,q.from,q.to)
 pathPreview=previewMembrane(scene,get(state,q.from),get(state,q.to),q,lane,affordable)
}
function sync(){
 if(soft){soft.invalidate();return}
 if(jelly){jelly.root.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.isMesh)o.geometry.dispose()});jelly.root.removeFromParent()}
 jelly=slime(scene,state)
 for(let [id,o] of nodes)if(!get(state,id)){dispose(o.g);nodes.delete(id)}
 for(let n of state.nodes)if(!nodes.has(n.id)){
  const o=organism(scene,n,models[n.kind]);reflectFactory(o.g);nodes.set(n.id,o)
 }
 for(let [id,o] of lines)if(!state.links.some(l=>l.id===id)){dispose(o.g);lines.delete(id)}
 const pairs=new Map()
 for(const l of state.links){
  const id=[Math.min(l.from,l.to),Math.max(l.from,l.to)].join(':')
  const slot=pairs.get(id)||0; pairs.set(id,slot+1)
  const lane=laneOffset(slot,l.from,l.to),old=lines.get(l.id)
  if(old&&old.raised===!!l.raised&&old.lane===lane)continue
  if(old)dispose(old.g)
  const o=tube(scene,get(state,l.from),get(state,l.to),l,lane);reflectFactory(o.g);lines.set(l.id,o)
 }
}
function makeBuds(){
 for(let [i,b] of state.buds.entries()){
  let g=group(scene,b.x,0,b.z),art=models.bud.clone();g.add(art)
  shade(g,0,0,1.85,1.68,.91);let light=glow(g,0,.94,.19,0xbbff33,2.24,.41)
  let fx=group(g)
  for(let j=0;j<7;j++)orb(fx,0xdcff71,.48*Math.sin(j*2.4),.66+.137*j,Math.cos(j*2.4)*.48,.032,.036,.031,1,7)
  bake(fx);reflectFactory(g);buds.push((t,s)=>{
   let q=s.buds[i],u=Math.max(0,Math.min(1,s.time+acc-q.ready+1)),scale=.152+.848*(1+2.5*(u-1)**3+1.5*(u-1)**2)
   art.scale.set(scale,scale*(1+.044*Math.sin(t*2.2+i)),scale)
   light.visible=fx.visible=q.ready<=s.time
   fx.position.y=Math.sin(i+t*1.72)*.169;fx.rotation.y=t*.7+i;light.material.opacity=.456+.12*Math.cos(t*2+i)
  })
 }
}
let inputDevice=mobile?'touch':'keyboard'
const padHints={KeyF:'X',KeyB:'Y',KeyM:'LB',KeyJ:'↓',KeyC:'→',KeyY:'↑',KeyQ:'LT',Tab:'View',KeyE:'A'}
const hudKey=code=>inputDevice==='pad'?padHints[code]:keyName(code)
function useDevice(device){
 if(inputDevice===device)return
 inputDevice=device
 updateKeys()
}
function updateKeys(){
 hints.clear()
 for(const button of document.querySelectorAll('#ui button[title]')){
  const template=button.dataset.tip??=button.title
  button.title=template.replace(/\(([A-Y])\)/,(_,key)=>'('+keyName('Key'+key)+')')
 }
 const link=$('slots').querySelector('[data-slot="link"] span')
 if(link)link.textContent=hudKey('KeyF')
 for(const hint of $('slots').querySelectorAll('button:not([data-slot="link"]) span'))hint.hidden=inputDevice==='pad'
 for(const [action,code] of Object.entries({flow:'Tab',atlas:'KeyM',journal:'KeyJ',build:'KeyB',scope:'KeyQ',factoryview:'KeyO'})){
  const key=document.querySelector('[data-act="'+action+'"] kbd')
  if(key)key.textContent=hudKey(code)
 }
 $('keys').innerHTML=inputDevice==='pad'?'<kbd>Left stick</kbd> Move <b></b> Right stick to look <b></b> A to interact':'<kbd></kbd> Move <b></b> Mouse to look <b></b> Click to interact'
 if(inputDevice!=='pad')$('keys').querySelector('kbd').textContent=movementKeys()
 $('frontButton').textContent='Expeditions'+(mobile?'':' · '+hudKey('KeyY'))
 cursorHint()
}
const movementKeys=()=>['KeyW','KeyA','KeyS','KeyD'].map(keyName).join(' ')
function cursorHint(){
 $('cursorMode').hidden=mobile||inputDevice==='pad'
 $('cursorMode').textContent=keyName('KeyL')+(lookLocked?' · Free cursor':' · Mouse look')
}
// Practice runs a separate campaign. Keep the active slot's token and world
// untouched, including any in-memory progress when storage is unavailable.
function rehearse(){
 if(practice)return
 practice={...snapshot(),speed,acc,pin,strong,selection,mode,resource,yaw,src,freeCursor}
 const fresh=campaign()
 startShift(fresh)
 for(const key of ['silent','quiet','captions','volume'])fresh[key]=book[key]
 fresh.seen.intro=true
 switchShift({book:fresh,player:{x:0,z:innerWidth<innerHeight?9.48:6.66,pitch:-.04,yaw:0},speed:1,acc:0,quality,sound,zoom:1})
 say('brief',true)
}
function switchShift(data){
 voice.stop();clearInput()
 pin=0;selection=[];strong=false;ending=0;oldGoal='';lastActivity=lastSave=t
 install(data);speed=data.speed;acc=data.acc
 $('guide').classList.remove('tucked');$('signals').replaceChildren();markers=[]
 backdrop(book.at).catch(()=>message('Panorama unavailable'))
 size();refresh();soundIcon();resumeView()
}
function leaveShift(done=false){
 if(practice){
  const original=practice
  freeCursor=original.freeCursor
  switchShift(original)
  ;({pin,strong,selection,resource,yaw}=original)
  choose(original.mode,false);src=original.src
  practice=null
  message((done?'Practice complete':'Practice ended')+' · Back in '+regions[book.at],4)
 }else{
  delete book.shift
  if(!done){book.dismissedShift=true;say('skip',true,true)}
  save();resumeView()
  message(done?'First shift complete · Your colony keeps growing':'First shift skipped · Replay from Pause',4)
 }
 if(done)flourish(490)
}
function initUI(){
 $('skipShift').onclick=e=>{e.stopPropagation();leaveShift()}
 document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))
 $('next').onclick=e=>{
  e.stopPropagation()
  const l=lesson(book)
  if(l){
   if(l.step===1){choose('gather');return}
   if(l.step===7){pick('vacuole');return}
   if(l.b){action('connect',l.a.id);return}
   action('flow');return
  }
  let k=task(book)[2]
  if(k==='guilds')return action('guilds')
  if(k==='nursery')return book.at===1?action('previewplan',1):action('atlas')
  if(k==='wire')return action('connect',unfinished(state).a.id)
  if(defs[k]||['link','gather'].includes(k))choose(k)
  else action(k==='legacy'?'legacy':k==='frontier'?'frontier':k==='map'||k==='free'?'atlas':k==='evolve'?'evolve':'flow')
 }
 $('brain').src='art/host.webp';$('bioicon').src=icons.bud
 $('slots').innerHTML=stages.map((kind,i)=>'<button class="slot" data-slot="'+kind+'" aria-label="'+title(kind)+'"><span>'+(i===6?'F':i+1)+'</span><img draggable="false" src="'+icons[kind]+'" alt=""><small>'+title(kind)+'</small></button>').join('')
 $('slots').querySelectorAll('button').forEach(b=>{
  b.onclick=()=>defs[b.dataset.slot]?pick(b.dataset.slot):choose(b.dataset.slot)
  b.onpointerenter=e=>{if(e.pointerType==='mouse')curHover=b.dataset.slot}
  b.onpointerleave=()=>curHover=''
  b.onfocus=()=>curHover=b.dataset.slot
  b.onblur=()=>curHover=''
 })
 document.querySelectorAll('[data-act]').forEach(a=>a.onclick=()=>action(a.dataset.act))
 updateKeys();choose('gather',false);soundIcon()
}
function choose(kind,beep=true){
 hidePath()
 stampIndex=-1;copySettings=null
 if(mode!==kind)gait.swap=1
 focusing=false;port='';portNode=null
 src=null;mode=kind;curHover=''
 if(preview)preview.removeFromParent()
 preview=null
 if(!soft&&defs[mode]){
  preview=models[mode].clone();preview.traverse(m=>{if(m.isMesh)m.material=ghostMat});scene.add(preview);preview.visible=false
 }
 for(let b of $('slots').children)b.classList.toggle('selected',b.dataset.slot===kind)
 if(beep){note(390,.142,.25,0,1.42);recoil=.36}
}
function soundIcon(){$('sound').setAttribute('aria-pressed',String(sound));$('wave').setAttribute('d',sound?'M16.5 8.5q3 3.5 0 7 M19 5.5q6 6.5 0 13':'M16 9l6 6m0-6-6 6')}
function message(str,d=2.6){
 const toast=$('announce')
 toast.hidden=false
 if(!preferences.still&&/^(Need|Too far|No matching)|occupied/.test(str))toast.animate([{scale:'1'},{scale:'1.02 .9'},{scale:'1'}],175)
 $('announce').textContent=str;msgTime=t+d}
function place2d(q){
 let a=v(q.x,q.y,q.z).project(cam)
 return {x:(.5+.5*a.x)*innerWidth,y:(.5-.5*a.y)*innerHeight,behind:a.z>1||a.z<0}
}
function gathered(bud){
 if(!preferences.still)picked(state,bud,t)
 if(!preferences.still)burst(bud,t,'#beff4f',12)
 float(bud,'+6 biomass');flourish(445);save()
}
const gains=new Map()
function float(q,label,col='#d9ff99'){
 const now=performance.now(),prev=gains.get(label)
 if(prev?.el.isConnected&&now-prev.at<650){
  prev.el.textContent=label.replace(/\d+/,v=>String(Number(v)*++prev.count))
  return
 }
 let p=place2d({x:q.x,y:defs[q.kind]?.height||1.24,z:q.z})
 if(p.behind)return
 let el=document.createElement('div');el.className='float';el.style.cssText='left:'+p.x+'px;top:'+p.y+'px;color:'+col;el.textContent=label
 gains.set(label,{el,count:1,at:now})
 $('signals').appendChild(el);setTimeout(()=>el.remove(),1700)
 if(!preferences.still&&!clean&&label==='+6 biomass'){
  const box=$('biobtn').getBoundingClientRect()
  for(let i=-1;i<=1;i++){
   const cell=document.createElement('i')
   cell.className='rewardCell';$('signals').append(cell)
   const move=(x,y)=>({transform:'translate('+x+'px,'+y+'px)'})
   cell.animate([move(p.x,p.y),move(p.x+38*i,p.y-44),move(box.x+box.width/2-5,box.y+box.height/2-5)],{duration:410+i*36,easing:'ease-in'}).onfinish=()=>cell.remove()
  }
 }
}
let located=null,locateUntil=0,objective=null
function recordTurn(angle){
 const s=book.shift
 if(s?.walk>=1&&s.turn<.24&&book.at===0)s.turn=Math.min(.23,s.turn+Math.abs(angle))
}
function faceTarget(q){
 if(!q)return
 if(q===state.nodes[1])recordTurn(.23)
 located=q;locateUntil=t+5
 player.yaw=Math.atan2(player.x-q.x,player.z-q.z)
 player.pitch=Math.atan2((q.kind?defs[q.kind].height*.5:1.38)-player.y,dist(player,q))
}
function objectiveNode(l,wire,eco){
 if(wire?.b)return src===wire.a?wire.b:wire.a
 if(l?.a)return l.a
 if(l?.step===4)return state.nodes[1]
 if(l?.step===1)return state.buds.filter(b=>b.ready<=state.time).sort((a,b)=>dist(a,player)-dist(b,player))[0]
 return sites.find(a=>a.region===book.at&&a.id===eco.track&&!eco.found.includes(a.id))
}
function marker(i,q,y,label,guided=false){
 let el=markers[i]
 if(!el){el=document.createElement('div');el.className='marker';markers.push(el);$('signals').appendChild(el)}
 const anchor=place2d({...q,y})
 let a={...anchor}
 el.classList.toggle('objective',guided)
 if(guided&&(a.behind||a.x<60||a.x>innerWidth-60||a.y<65||a.y>innerHeight*.91)){
  const delta=Math.atan2(player.x-q.x,player.z-q.z)-player.yaw
  const left=Math.sin(delta)>0
  label=(left?'Left · ':'Right · ')+indexName(q)
  a={behind:false,x:left?90:innerWidth-90,y:innerHeight*.58}
 }
 hide(el,a.behind||a.x<15||a.x>innerWidth-15||a.y<27||a.y>innerHeight*.94)
 if(el.hidden)return
 // Keep touch targets below the left controls or the lesson card, even
 // when portrait scaling places a machine directly under Actions.
 if((book.shift||guided)&&document.documentElement.classList.contains('compact')&&label){
  const left=$('actionsToggle').getBoundingClientRect(),right=$('guide').getBoundingClientRect()
  const half=label.length*3.6+14
  a.x=Math.max(half,Math.min(innerWidth-half,a.x))
  if(a.x-half<left.right)a.y=Math.max(a.y,left.bottom+59)
  if(a.x+half>right.left)a.y=Math.max(a.y,right.bottom+59)
 }
 for(let j=0;j<i;j++){
   let o=markers[j]
   if(!o.hidden&&Math.abs(parseFloat(o.style.left)-a.x)<126&&Math.abs(parseFloat(o.style.top)-a.y)<55)a.y=parseFloat(o.style.top)+56
 }
 // A clamped label is a shortcut, not a pointer to the object below it.
 const displaced=anchor.behind||Math.hypot(anchor.x-a.x,anchor.y-a.y)>14
 el.classList.toggle('displaced',displaced)
 el.subject=q
 el.onclick=()=>{
  if(guided&&mode!=='link')faceTarget(q)
  if(sites.includes(q)&&!ecosystem(book).found.includes(q.id))action(dist(q,player)<=2.7?'collect':'track',q.id)
  else if(q.gate!==undefined)arrive(q.gate)
  else if(state.patches.includes(q))targets()
  else if(guided&&mode==='gather'&&!firstLink()){if(lesson(book)?.step!==4)inspect(q);return}
  else if(state.nodes.includes(q)&&(mode==='link'||firstLink())){startSound();if(mode!=='link')choose('link',false);linkClick(q)}
  else if(mode==='gather'&&state.buds.includes(q)&&harvest(state,state.buds.indexOf(q))){
   startSound();gathered(q)
  }
 }
 el.style.left=a.x+'px';el.style.top=a.y+'px'
 if(el.dataset.label!==label){el.dataset.label=label;el.innerHTML=(label?'<span>'+label+'</span>':'')+'<svg width="27" height="23" viewBox="0 0 27 23"><path d="m4 8 9.5 8L23 8" stroke="#fff9d5" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
}
function hide(el,hidden){
 if(el.hidden!==hidden)el.hidden=hidden
}
function setText(id,value){
 let q=$(id);if(q.textContent!==String(value))q.textContent=String(value)
}
const backedUp=n=>n.kind==='digester'&&n.blocked>8&&n.note?.endsWith(' full')
function hud(){
 let h=health(state)
 const ecology=ecosystem(book),run=ecology.run
 const ecoLabel=run?'Mastery · '+Math.ceil(240-run.time)+'s':book.trial!==null?'Living biome':book.stage===1?'Fieldwork':routines[routine(ecology)][0]+' · '+Math.round(ecology.health)+'%'
 setText('ecoButton',ecoLabel+(mobile?'':' · '+hudKey('KeyC')))
 setText('location',regions[book.at])
 const lessonNow=lesson(book)
 setText('chapter',lessonNow?(practice?'Practice':'First shift')+' · '+lessonNow.step+'/11':book.result==='win'?(book.finale===undefined?'Chapter '+legacy(book).chapter+' of 8':'Free build'):'Chapter '+book.stage+' of 8')
 const count=state.nodes.filter(n=>issue(state,n)).length
 setText('alerts',count?count+' to check':'All clear')
 $('alerts').classList.toggle('warn',!!count)
 const warning=critical(state)
 const tide=book.phase==='normal'||book.phase==='first'?tideLabel(state):null
 const outlook=book.phase==='normal'?chapters[book.stage-1]:book.phase.toUpperCase()+'   ·   '+Math.round(state.hydration)+'% water'
 setText('weather',warning?warning[0]+' '+Math.round(warning[1])+(mobile?'':' · '+keyName('KeyM')):state.bloom>35?'Bloom · '+Math.round(state.bloom)+'%':state.pressure>40?'Pressure · '+Math.round(state.pressure)+'%':(tide??outlook))
 setText('rate',speed+'×')
 hide($('request'),book.trial!==null)
 setText('request',jobText(book))
 setText('reflex',meter(state)+(mobile||inputDevice==='pad'?'':'   ['+keyName('KeyG')+']'))
 $('reflex').classList.toggle('charged',state.chargeBuds===3&&!active(state))
 $('reflex').classList.toggle('firing',active(state))
 if(state.chargeBuds===3&&!active(state))say('charged',false,false,()=>state.chargeBuds===3&&!active(state))
 $('request').classList.toggle('busy',!!book.job)
 hide($('timeline'),book.trial===null)
 if(book.trial!==null){
  $('timeline').style.setProperty('--elapsed',Math.max(0,book.trial/3.6)+'%')
  let i=0
  for(let e of $('timeline').children)e.classList.toggle('now',i++===Math.floor(book.trial/90))
 }
 if(state.nodes.some(n=>n.integrity<20))say('repairNow',false,false,()=>state.nodes.some(n=>n.integrity<20))
 if(state.nodes.some(backedUp))say('overflow',false,false,()=>state.nodes.some(backedUp))
 if(state.nodes.some(n=>n.kind==='vault'&&n.inv[n.key]>=cap(n.key,n)-.001))say('vaultFull')
 if(state.nodes.some(n=>n.rules.some(r=>r.on)))say('feedback')
 if(state.hydration<37&&state.visited&&state.time>60)say('low',false,false,()=>state.hydration<37&&state.visited&&state.time>60)
 if(!book.shift&&book.stage===1&&state.time>40&&!book.seen.scope)say('guideQ')
 heal.value=h/100
 if(t>=msgTime)hide($('announce'),true)
 setText('pct',h+'%');$('meter').firstElementChild.style.width=h+'%'
 setText('bio',Math.floor(state.bio));setText('pts',book.points+' AP')
 setText('forecast',forecastText()+(state.bio<12?' · Emergency +0.15/s':''))
 let pinned=get(state,pin)
 hide($('pinned'),!pinned)
 if(pinned)setText('pinned',indexName(pinned)+' · '+status(pinned)+' · '+num(pinned.rate)+'/s')
 $('adapt').classList.toggle('ready',!!book.points)
 let [name,desc,which,sub]=task(book)
 const guideLink=firstLink(),firstBud=guideLink&&!state.harvests&&mode==='gather'&&!book.dismissedShift&&(!!lessonNow||state.time<30)
 $('ui').classList.toggle('firstLink',guideLink&&state.time<60&&!mobile&&!book.job)
 if(firstBud){
  name='Gather a green bud'
  desc=mobile?'Tap a glowing bud for 6 biomass.':'Aim at a glowing bud. Click or press '+keyName('KeyE')+' for 6 biomass.'
 }else if(guideLink){
  desc=mode!=='link'?(mobile?'Tap Link':('Press '+keyName('KeyF')))+' to connect the Collector to the Digester.':
   src===state.nodes[0]?'Select the Digester to deliver food.':src===state.nodes[1]?'Select the Collector to supply food.':src?'Select a partner or deselect the source.':'Select the Collector, then the Digester.'
 }
 const wire=lessonNow?.b?lessonNow:which==='wire'?unfinished(state):null
 objective=objectiveNode(lessonNow,wire,ecology)
 if(!objective&&which==='guilds')objective=guildReport(book).find(r=>!r.ok&&r.z===state)?.n
 hide($('locate'),!objective||lessonNow?.step===1)
 if(objective&&!$('locate').hidden){
  const p=place2d({...objective,y:objective.kind?defs[objective.kind].height*.5:1.4})
  const side=Math.sin(Math.atan2(player.x-objective.x,player.z-objective.z)-player.yaw)>0?'Left':'Right'
  setText('locate',p.behind||p.x<0||p.x>innerWidth?'Locate · '+side:'Locate')
 }
 let next
 if(lessonNow){
  const l=lessonNow
  const pad=inputDevice==='pad',touch=inputDevice==='touch'
  ;[name,desc,next]=coaching(l,{mobile:touch,pad,locked:lookLocked,keys:keyName,move:movementKeys(),mode,resource,src,label:indexName})
  sub=l.key
  if(l.key)which='link'
  if(pad)next=''
  if(l.step===1&&mode==='gather'){next='';if(lookLocked&&!pad&&!touch)desc+=' Press '+keyName('KeyL')+' for the cursor.'}
  if(l.step===4)desc=touch?'Drag to centre the orange Digester, or tap Locate.':pad?'Centre the Digester with the right stick.':'Centre the orange Digester with the arrow keys, or choose Locate.'
  if(l.step===7&&mode==='vacuole'&&resource==='lipid')next=''
  if(!pad&&!touch&&l.step===2&&mode==='link'&&!src)desc='Select the Collector, then the Digester.'
  if(!pad&&!touch&&l.step===2&&src===state.nodes[0])desc='Select the Digester to deliver food.'
  if(!pad&&!touch&&l.step===2&&src===state.nodes[1])desc='Select the Collector to supply food.'
  if(!pad&&!touch&&(l.step===5||l.step===11))desc=desc.replace('Open Production','Open Production'+(mobile?'':' ('+keyName('Tab')+')'))
 }
 if($('next').hasAttribute('aria-label')&&(!lessonNow||!document.documentElement.classList.contains('compact')))$('next').removeAttribute('aria-label')
 hide($('shiftMeter'),!lessonNow);hide($('skipShift'),!lessonNow)
 if(lessonNow){
  if($('shiftMeter').value!==lessonNow.step)$('shiftMeter').value=lessonNow.step
  const compact=document.documentElement.classList.contains('compact')
  const skip=practice?'End practice':'Skip tutorial'
  setText('skipShift',compact?(practice?'End':'Skip'):skip)
  if($('skipShift').ariaLabel!==skip)$('skipShift').ariaLabel=skip
  if(compact&&next){
   const short={'Open production':'Inspect','Choose vacuole':'Grow','Select scanner':'Scan','Link by list':'Link list'}
   if($('next').ariaLabel!==next)$('next').ariaLabel=next
   next=short[next]||next
  }
 }
 if(!lessonNow&&mobile&&which==='link'&&sub==='food')desc='Tap Link and select Collector, then Digester.'
 const goal=which==='guilds'||which==='map'?name.replace(/\d+\/\d+s/g,''):name
 if(goal!==oldGoal){
  if(oldGoal&&state.harvests)note(488,.222,.13,0,1.45)
  oldGoal=goal
 }
 setText('speaker',name+(sub&&sub.includes('/')?' · '+sub:''))
 let direct=defs[which]||['gather','link'].includes(which)
 hide($('next'),lessonNow?!next:!!direct&&mode===which)
 setText('next',lessonNow?next||'':which==='guilds'?'Check guilds':which==='wire'?'Link list':which==='nursery'&&book.at===1?'Forest plan':which==='nursery'?'Open atlas':firstBud?'Skip to linking':direct?'Select '+title(which):which==='legacy'?'Night shift':which==='frontier'?'Expeditions · '+keyName('KeyY'):which==='map'||which==='free'?'Open atlas':which==='evolve'?'Evolve':'Check production')
 setText('intro',desc)
 $('shiftHook').hidden=book.stage!==1||!guideLink
 let ht=$('toolhint'),kind=curHover||mode
 hide(ht,!(curHover||mode!=='gather'))
 if(!ht.hidden){
  let help=defs[kind]?'<strong>'+title(kind)+' · '+cost(kind)+' biomass</strong><br>'+defs[kind].recipe:kind==='gather'?'Gather buds or inspect an organism':(src?'Link from <strong>'+title(src.kind)+'</strong> · Select the other end':'<strong>Link</strong> · Select two organisms to connect or unlink')
  if(defs[kind])help+=inputDevice==='pad'?'<br>A to grow · D-pad left to rotate':inputDevice==='touch'?'<br>Tap open ground to grow':'<br>Click to grow · '+keyName('KeyR')+' to rotate'
  if(ht.innerHTML!==help)ht.innerHTML=help
 }
 let i=0
 const focusTarget=t<locateUntil&&state.nodes.includes(located)?located:objective
 if(mode==='gather'&&!guideLink&&state.nodes.includes(focusTarget)&&!wire)
  marker(i++,focusTarget,defs[focusTarget.kind].height+.18,indexName(focusTarget),true)
 if(mode==='gather')for(const a of sites){
  if(a.region!==book.at)continue
  if(ecology.found.includes(a.id)){
   if(focusing)marker(i++,a,1.08,deposits[a.id%3][0]+' · 3.5 m radius')
   continue
  }
  const d=dist(a,player)
  if(d<=2.7||a.id===ecology.track||focusing)marker(i++,a,2.35,a.name+(d<=2.7?(mobile?' · Tap to sample':' · '+hudKey('KeyE')+' Sample'):' · '+d.toFixed(1)+' m'))
 }
 if(!lessonNow&&which==='gather'&&mode!=='gather')$('intro').textContent='Select the scanner in slot 1 and tap a glowing green bud to gather.'
 if(guideLink&&!firstBud&&mode==='gather'&&!focusing){
  for(const n of state.nodes.slice(0,2))marker(i++,n,defs[n.kind].height+.18,title(n.kind))
 }
 if(firstBud||which==='gather'&&mode==='gather'){
  let opts=state.buds.filter(b=>b.ready<=state.time).sort((a,b)=>dist(a,player)-dist(b,player))
  let visible=opts.find(q=>{let p=place2d({...q,y:1.46});return !p.behind&&p.x>65&&p.x<innerWidth-65&&p.y>100&&p.y<innerHeight-116})
  if(visible)marker(i++,visible,1.42,inputDevice==='pad'?'A · Gather':inputDevice==='touch'?'Tap bud':firstBud?'Gather · +6 biomass':'Biomass')
  else if(opts.length)setText('intro',inputDevice==='pad'?'Aim at a glowing bud with the right stick. Press A.':lookLocked?'Look for a glowing bud. Centre the reticle on it and click.':'Drag to look around, then select a glowing bud.')
  else $('intro').textContent='The buds are regrowing. Your colonies also produce biomass when fed.'
 }
 if(mode==='gather'&&!lessonNow)for(let side of [-1,1]){
  let gate=exits(book)[side<0?0:1]
  if(book.zones[gate])marker(i++,{x:side*10.75,z:0,gate},2.5,'Gate · '+regions[gate])
 }
 const north=exits(book)[2]
 if(mode==='gather'&&!lessonNow&&north>=0&&(!guideLink||state.time>=60))marker(i++,{x:0,z:-10.6,gate:north},3.1,'North · '+regions[north]+(mobile?'':' · '+hudKey('KeyY')))
 if(mode==='gather'&&book.stage>=4&&state.bloom>0)for(let p of state.patches)marker(i++,p,1.85,p.kind+' · '+Math.ceil(p.strength))
 if(defs[mode]?.pad)for(let [x,z] of pads[defs[mode].pad])marker(i++,{x,z},.45,defs[mode].pad+' pad')
 if(keys.AltLeft||keys.AltRight)for(let l of state.links){
  let a=get(state,l.from),b=get(state,l.to)
  marker(i++,{x:(a.x+b.x)/2,z:(a.z+b.z)/2},l.raised?3.55:.66,l.key+' · '+(l.rate>.001?fmt(l.rate)+'/s':membraneState(state,a,b,l)))
 }
 if(mode==='link'){
  const preferred=wire&&state.nodes.includes(objective)?objective:null
  for(let n of preferred?[preferred,...state.nodes.filter(o=>o!==preferred)]:state.nodes){
   if(n===src)continue
   if(lessonNow?.b&&src&&(src===lessonNow.a||src===lessonNow.b)&&n!==preferred)continue
   let q=src&&linkInfo(state,src,n,n===portNode?port:'',strong)
   if(q?.error)continue
   if(!src&&guideLink&&!state.nodes.slice(0,2).includes(n))continue
   if(!src&&which==='link'&&![...inputs(n),...outputs(n)].includes(sub))continue
   const guided=n===preferred
   marker(i++,n,defs[n.kind].height+.18,(guided?'Target · ':'')+indexName(n)+(guided?'':q?.same?' · Unlink':q?' · '+(q.from===src.id?'→ ':'← ')+q.key+' · '+q.paid+' biomass':''),guided)
  }
 }
 for(;i<markers.length;i++)hide(markers[i],true)
}
let surveying=false,surveyStart=0,surveyZoom=17.8,surveyDistance=17.8
const overhead=flowSurvey($('flowSurvey'))
function shiftSurveyZoom(n){
 surveyZoom=Math.min(29,Math.max(10.6,surveyZoom+n))
}
function factoryView(toggle=!surveying){
 if(toggle){
  if(opening||ending||passage||descent!==null)return
  if(soft){action('scope');return}
  if(panel.open)resumeView()
  cleanView(true);$('restore').hidden=true
  clearInput();surveying=true;surveyStart=t;surveyZoom=surveyDistance=17.8
  viewMouse.release();setText('flowRegion',regions[state.index])
  document.body.classList.add('factory-view');overhead.show()
  $('flowReturn').focus({preventScroll:true})
 }else if(surveying){
  surveying=false;overhead.hide()
  document.body.classList.remove('factory-view')
  for(const o of lines.values()){o.g.visible=true;o.surveyTrace(false)}
  cleanView(false);clearInput()
  if(canLook())viewMouse.acquire()
 }
}
function camera(pose){
 cam.rotation.order='YXZ';cam.rotation.set(pose.pitch,pose.yaw,soft?0:-gait.roll*.011,'YXZ')
 const base=preferences.fov||75
 const fov=pose.survey?64:base*(1-.35*gait.zoom)+gait.run*6
 if(cam.fov!==fov){cam.fov=fov;cam.updateProjectionMatrix()}
 cam.position.set(pose.x,pose.y,pose.z);cam.updateMatrixWorld()
}
let halted=false
function padPress(code){
 if(descent!==null){skipDescent();return}
 if(panel.open||opening){
  if(code==='back'){if(panel.open)resumeView();return}
  const root=panel.open?panel:$('start')
  const items=Array.from(root.querySelectorAll('button:enabled,a[href],select:enabled,input:enabled')).filter(el=>el.getClientRects().length)
  if(!items.length)return
  const i=items.indexOf(document.activeElement)
  if(code==='accept'){(items[i]||items[0]).click();return}
  const next=i<0?0:(i+(code==='next'?1:-1)+items.length)%items.length
  items[next].focus({focusVisible:true})
  return
 }
 lastActivity=t
 if(surveying){if(code==='back'||code==='cancel')factoryView(false);return}
 if(fly||clean){cleanView(false);return}
 if(passage){passage.key(code);return}
 if(code==='cancel'){choose('gather');return}
 if(code==='KeyE'){useAtCentre();return}
 if(code==='KeyF'){choose(mode==='link'?'gather':'link');return}
 if(code==='KeyR'){yaw=(yaw+Math.PI/4)%(2*Math.PI);return}
 if(code==='Space'){gait.queue=.14;return}
 const cmd={KeyP:'pause',KeyQ:'scope',KeyB:'build',KeyM:'atlas',Tab:'flow',KeyJ:'journal',KeyY:'frontier',KeyC:'ecohub'}[code]
 if(cmd)action(cmd)
}
let padAvailable=!!navigator.getGamepads
function pollPad(dt){
 if(!padAvailable||document.hidden||!document.hasFocus())return
 let pad
 try{pad=Array.from(navigator.getGamepads()).find(p=>p?.mapping==='standard')}
 catch{padAvailable=false;return}
 if(pad&&(pad.buttons.some(b=>b.pressed)||pad.axes.some(x=>Math.abs(x)>.18)))useDevice('pad')
 else if(!pad&&inputDevice==='pad')useDevice(mobile?'touch':'keyboard')
 padInput.poll(pad,opening||panel.open,!!passage,dt,look,padPress)
}

// Count rendered intervals using the raw animation timestamp. Simulation
// speed and the movement delta clamp must not affect the reading.
const fpsBadge=$('fps')
let sampleStart=null,frameCount=0,previousFrame=null
const samplesFps=benchmark()
let sampleScene=null
function clearBenchmark(){
 samplesFps.clear()
 sampleScene=null
 resetFps()
}
function recordSurface(now){
 const s=sampleScene
 if(!s||s.state!==state||s.width!==canvas.width||s.height!==canvas.height||
    s.preset!==preferences.economy||s.scale!==quality||s.speed!==speed||s.fov!==preferences.fov||
    s.w!==innerWidth||s.h!==innerHeight||s.dpr!==devicePixelRatio){
  clearBenchmark()
  sampleScene={state,width:canvas.width,height:canvas.height,preset:preferences.economy,
   scale:quality,speed,fov:preferences.fov,w:innerWidth,h:innerHeight,dpr:devicePixelRatio,
   lines:[regions[state.index]+' · '+speed+'× simulation · '+(preferences.fov||75)+'° FOV',
    soft?'Canvas 2D · Compatibility':'WebGL 2 · '+(preferences.economy?'Performance':'High')+' · Scale '+Math.round(100*quality)+'%',
    'Viewport '+innerWidth+'×'+innerHeight+' · DPR '+devicePixelRatio.toFixed(2)+' · Canvas '+canvas.width+'×'+canvas.height]}
 }
 if(previousFrame!==null)samplesFps.add(now-previousFrame)
 previousFrame=now
}
function resetFps(){
 previousFrame=null
 sampleStart=null
 frameCount=0
 fpsBadge.hidden=true
}
function measureFps(now){
 if(!passage)recordSurface(now)
 else previousFrame=null
 if(sampleStart===null){sampleStart=now;return}
 frameCount++
 const ms=now-sampleStart
 if(ms<750)return
 const rate=1000*frameCount/ms
 setText('fps',rate.toFixed(rate<10?1:0)+' FPS')
 fpsBadge.classList.toggle('belowTarget',Math.round(rate)<60)
 if(fpsBadge.hidden)fpsBadge.hidden=false
 sampleStart=now
 frameCount=0
}
// Follow John's recording until the launch. Keep moving if playback stalls,
// narration is muted, or the browser switches to local speech.
function rollCall(now){
 const d=descent,wall=Math.max(0,(now-d.start)/1000),audio=voice.introTime()
 const elapsed=d.elapsed=Math.max(d.elapsed,wall-1.5,audio??(d.elapsed+wall-d.last))
 d.last=wall
 const animation=nurseryTime(elapsed)
 const phase=animation<3.35?0:animation<7.6?1:2
 if(phase!==d.cue){
  d.cue=phase
  if(phase===1){
   setText('assignment','Worker 02 selected')
   note(523,.32,.18);note(659,.31,.15,.095);note(784,.62,.13,.19)
  }else{
   setText('assignment','Next stop · '+regions[state.index])
   note(128,.88,.19,0,3.6)
  }
 }
 if(d.replay||!book.seen.brief){
  let part=0
  const word=voice.introWord()
  if(word===null){while(elapsed>=phraseStarts[part])part++}
  else{while(word>=wordStarts[part])part++}
  setText('caption',introPhrases.length===phraseStarts.length+1?introPhrases[part]:voice.lines.intro)
 }
 const handoff=animation-8.6
 if(handoff<.55){
  window.paintNursery(preferences.still?(phase===0?1:4):Math.min(animation,8.65))
  if(handoff>=0)$('nursery').style.opacity=String(1-handoff/.55)
 }else $('nursery').hidden=true
 if(handoff>=2.4)skipDescent(true)
 return handoff
}
const growthForView=recoveryView()
function frame(now,prime=false){
 if(halted)return
 if(preferences.fps&&!opening&&!clean&&!panel.open&&!document.hidden&&descent===null)measureFps(now)
 else if(sampleStart!==null)resetFps()
 let elapsed=Math.min(.35,(now-lastTime)/1000),dt=Math.min(.125,elapsed);lastTime=now
 if(!prime)pollPad(dt)
 // Keep gamepad polling live while the compositor holds a still title frame.
 // A menu never needs a second simulation. Keep the world behind its
 // controls on the last complete frame if the live title misses 30 Hz.
 if(opening&&!document.hidden){
  if(titleDirty||panel.open){titleSample=0;titleFrames=0}
  else if(!titleHeld&&!soft&&!preferences.still){
   if(!titleSample)titleSample=now
   else if(++titleFrames>=12){
    titleHeld=(now-titleSample)>titleFrames*1000/30
    titleSample=0;titleFrames=0
   }
  }
 }
 if(opening&&!titleDirty&&(soft||titleHeld||preferences.still||panel.open||document.hidden)){
  requestAnimationFrame(frame)
  return
 }
 ambience?.(state,player,sound&&!book.quiet&&!opening&&!panel.open&&!document.hidden&&!fly,voice.speaking(),!!passage)
 const handoff=descent&&!document.hidden&&!panel.open?rollCall(now):0
 if(handoff<0){requestAnimationFrame(frame);return}
 if(passage&&!document.hidden&&!panel.open){
  t+=dt;acc+=elapsed*speed
  while(acc>=.25){simulate(book,event,signal);acc-=.25}
  passage.draw(dt,t,keys,preferences.still,padInput.move.x||padInput.move.y?padInput.move:stick);score()
  if(t-lastSave>2){save();lastSave=t}
 }else if(lens.inside()&&!document.hidden){
  if(lens.running()){
   t+=dt;acc+=elapsed*speed
   while(acc>=.25&&lens.running()){simulate(book,event,signal);acc-=.25}
   if(t-lastSave>2){save();lastSave=t}
   score()
  }
  lens.update()
 }else if((!panel.open||opening)&&!document.hidden){
  if(ending){
   if(t>=ending){cleanView(false);say('encore',true);requestAnimationFrame(frame);return}
   reel(Math.min(3,Math.floor((t-flyTime)/7.5)))
  }
  if(!opening||!preferences.still)t+=dt
  clock.value=t
  const landing=descent!==null
  if(!fly&&!opening&&!landing&&!surveying){
   const x=player.x,z=player.z,zone=state
   move(dt)
   if(book.shift&&state===zone&&book.at===0){
    book.shift.walk=Math.min(1,book.shift.walk+Math.hypot(x-player.x,z-player.z))

   }
  }
  let pose
  if(landing&&preferences.still)pose=player
  else if(landing&&descent.replay){
   // Rejoin the player's own view without moving them or crossing a machine.
   const ease=(1-handoff/2.4)**2
   pose={...player,y:player.y+.45*ease,pitch:player.pitch-.22*ease}
  }else if(landing)pose=shotPose(0,handoff/2.4)
  else if(fly&&ending)pose=shotPose([1,3,4,3][shot],preferences.still?.5:((t-flyTime)%7.5)/7.5)
  else if(fly)pose=tourPose(t-flyTime)
  else if(opening)pose=titlePose(t,preferences.still)
  else pose={...player,y:player.y+motion*.033+gait.dip}
  if(opening||fly)pose=clearShot(pose,state.nodes,defs)
  if(surveying){
   surveyDistance=preferences.still?surveyZoom:surveyDistance+(surveyZoom-surveyDistance)*(1-Math.exp(-dt*9))
   pose=surveyCamera(player,t-surveyStart,surveyDistance,cam.aspect,preferences.still)
  }
  camera(pose)
  if(!landing&&!opening&&!fly&&!surveying&&book.shift?.walk>=1&&book.at===0&&book.shift.turn>=.02&&book.shift.turn<.24){
   const d=state.nodes[1],p=place2d({...d,y:defs[d.kind].height*.5})
   if(!p.behind&&Math.abs(p.x/innerWidth-.5)<.09&&Math.abs(p.y/innerHeight-.5)<.23)book.shift.turn=.24
  }
  if(opening)titleDirty=false
  if(!opening&&!ending&&!landing)acc+=elapsed*speed
  while(!opening&&acc>=.25&&!ending&&!landing){simulate(book,event,signal);acc-=.25;if(panel.open){acc=0;break}}
  for(let a of nodes.values())a.anim(t,state,acc)
  for(let a of lines.values())a.anim(t,state,acc,pose,preferences.still)
  for(let b of buds)b(t,state)
  if(clean||opening||landing)hidePath()
  const growth=growthForView(state,opening,preferences.still,dt)
  if(land)land(t,pose,state,preferences.still,!opening&&sound&&!book.quiet&&context?.state==="running"?context.currentTime-lastThump:undefined,book.zones,growth)
  if(!opening&&!ending&&!landing){
   if(surveying)overhead.update(state,cam,lines,t);else{hud();aim()}
   score()
   if(book.stage===1&&state.harvests&&firstLink())say('bud',false,false,firstLink)
   if(state.nodes.some(n=>n.kind==='fermenter'&&n.inv.gas>=3))say('gas')
   if(state.pressure>45)say('pressure',false,false,()=>state.pressure>45)
   if(state.relief>1)say('release')
   for(let k of ['protein','fibre','drain'])if(state.nodes.some(n=>n.kind===k&&n.made>0))say(k)
   if(t-lastActivity>72)say('idle',false,false,()=>t-lastActivity>72)
  }
  if(soft)soft.draw(state,pose,t,recoil,motion,ghost,clean||opening||landing,acc,gait,mode,preferences.still,ecosystem(book),growth)
  else {
  samples(t,state,ecosystem(book))
  guards(state,t,pose);jelly.animate(t,pose);swim(preferences.still?0:t,pose,heal.value,state.index===0?growth:undefined);finish(scene,cam,jelly.root,preferences.economy,opening?1.015+heal.value*.1:0);if(!clean&&!opening&&!landing)tool(render,cam.aspect,t,motion,recoil,gait,mode,preferences.still)
  }
  atmosphere(cam,t,state,pose,!clean&&mode==='link'?src:null,target?.node,strong,acc,port,focusing&&!clean,preferences.still)
  recoil=Math.max(0,recoil-dt*3.65)
  if(!landing&&t-lastSave>2){save();lastSave=t}
  if(wonPending){wonPending=false;action('win')}
 }
 if(!prime)requestAnimationFrame(frame)
}
function loadStage(label,progress){
 setText('loadStatus',label+' · '+progress+'%')
 $('growth').style.width=progress+'%'
}
async function loading(label,progress){
 loadStage(label,progress)
 // Give the browser a paint between synchronous model-building stages.
 if(!document.hidden)await new Promise(resolve=>{
  // A tab can become hidden after scheduling the paint. Keep boot moving.
  const frame=requestAnimationFrame(()=>{clearTimeout(limit);setTimeout(resolve,0)})
  const limit=setTimeout(()=>{cancelAnimationFrame(frame);resolve()},250)
 })
}
async function boot(){
 restore()
 applyDeviceOptions()
 const gl=!new URLSearchParams(location.search).has('compat')&&canvas.getContext('webgl2',{antialias:true,alpha:true,powerPreference:'high-performance'})
 if(gl)render=new T.WebGLRenderer({canvas,context:gl,antialias:true,alpha:true})
 scene=new T.Scene();cam=new T.PerspectiveCamera(65,1,.044,100)
 await loading('Opening the membrane',32)
 await backdrop(book.at)
 await loading('Waking the colony',59)
 if(!gl){soft=await software(canvas,cam,sky.value.image,book.at,()=>{titleDirty=true},fraction=>loadStage('Waking the colony',59+Math.floor(31*fraction)));icons=soft.urls;size()}
 else {
 for(let k of Object.keys(defs))models[k]=machine(k)
 models.bud=biomass();icons=renderIcons(render,models)
 await loading('Growing the tissue',82)
 render.autoClear=false;render.setClearColor(0x864152,1);size()
 land=world(scene);samples=specimens(scene);tool=hand(models);swim=school(scene);guards=patrol(scene);finish=optics(render);makeBuds();sync()}
 initUI();scaleUI()
 await loading('Lighting the Cradle',94)
 heal.value=health(state)/100
 // Compile and draw the first full frame beneath the loading cover.
 frame(performance.now(),true)
 bind()
 window.addEventListener('resize',size)
 if(gl)canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault()
  const ok=save()
  halted=true
  resetFps()
  clearInput();voice.stop();viewMouse.release();context?.suspend().catch(()=>{})
  if(panel.open)closePanel()
  showRecovery('Graphics interrupted',opening?'The graphics device disconnected.':ok?'Progress saved in slot '+slot+'. Reload to continue.':'Saving failed. Download your progress before reloading.',!ok)
 },{once:true})
 loadStage('Ready for the night shift',100)
 window.dispatchEvent(new Event('biome-ready'))
 window.releaseNursery?.();$('nursery').hidden=true;$('load').hidden=true;$('start').hidden=false;
 $('playLabel').textContent=loaded?'Continue':saveError&&files?'Check saves':'Start game'
 $('slotInfo').textContent=loaded?String(slot).padStart(2,'0')+' · '+regions[book.at]:'Choose a slot'
 $('saveWarning').textContent=saveError||''
 leaveTitle=titleEffects(()=>preferences.still)
 $('play').onclick=()=>{if(saveError&&files&&!loaded)manager();else enter()}
 $('files').onclick=manager
 requestAnimationFrame(frame)
}
function showRecovery(title,detail,offerBackup=false){
 $('nursery').hidden=true
 const screen=$('load')
 screen.hidden=false;screen.style.zIndex='1000'
 const heading=document.createElement('h2'),p=document.createElement('p')
 heading.textContent=title;p.textContent=detail
 screen.replaceChildren(heading,p)
 function button(text,click){
  const b=document.createElement('button')
  b.className='btn primary';b.textContent=text;b.onclick=click;screen.append(b)
 }
 if(offerBackup)button('Download current progress',()=>downloadSave(JSON.stringify(snapshot())))
 button('Try again',()=>location.reload())
 const url=new URL(location.href)
 if(!url.searchParams.has('compat')){
  url.searchParams.set('compat','1')
  button('Use compatibility graphics',()=>location.assign(url))
 }
 screen.querySelector('button').focus()
}
boot().catch(e=>{
 showRecovery('Couldn’t grow the biome','Check your connection or try compatibility graphics.')
 console.error(e)
})
function event(kind,n){
 if(kind==='incident'){
  say(n==='spice'&&book.seen.spice?'secondSpice':n)
  message(events[n][0]+' · '+effects[n],8)
  note(164,.36,.21,0,.75);note(246,.4,.18,.25,.75)
 }
 if(kind==='host')say(n)
 if(kind==='bio'){float(n,'+1');note(523,.16,.056,0,1.26)}
 if(kind==='acid'){burst(n,t,'#f79cff',9);float(n,'+1 acid','#ffe6e1');note(330,.176,.068,0,1.32)}
 if(kind==='point'){flourish(390);message('Adaptation ready · Evolve with the star',4)}
 if(kind==='puff'&&book.stage===1)say('release')
}
function walk(dx,dz){walkFactory(player,state.nodes,dx,dz)}
function move(dt){
 const held=code=>heldAxis(keys,pulses,code,dt)
 player.reach=preferences.reach?20:12;let x=(held('KeyD')-held('KeyA'))+stick.x+padInput.move.x,z=(held('KeyW')-held('KeyS'))-stick.y-padInput.move.y

 const turn=dt*1.8*(held("ArrowLeft")-held("ArrowRight"))
 recordTurn(turn);player.yaw+=turn
 player.pitch=T.MathUtils.clamp(player.pitch+dt*1.32*(held("ArrowUp")-held("ArrowDown")),-1.48,1.48)
 stride(gait,player,dt,x,z,keys.ShiftLeft||keys.ShiftRight||padInput.move.run,focusing,preferences.still,walk,footfall)
 motion=gait.bob
 if(Math.abs(player.x)>10.42&&Math.abs(player.z)<1.65&&exits(book)[player.x<0?0:1]>=0){clearInput();arrive(exits(book)[player.x<0?0:1],true);return}
 if(player.z< -10.42&&Math.abs(player.x)<1.65&&exits(book)[2]>=0){clearInput();arrive(exits(book)[2]);return}
}
function footfall(kind,force){
 if(kind==='jump'){note(112,.12,.12,0,1.85);say('jump');return}
 const land=kind==='land',pitch=land?93:126+Math.random()*22
 note(pitch,.155,land?.24:.11*force,0,.42)
 note(pitch*1.72,.092,land?.105:.054*force,.032,1.64)
}
const ray=new T.Raycaster(),ground=new T.Plane(v(0,1,0),0)
function hit(pt){
 ray.setFromCamera(pt,cam)
 let p=ray.ray.intersectPlane(ground,v())
 if(p&&p.distanceTo(cam.position)>18)p=null
 if(p){
  p.x=Math.round(p.x*4)/4;p.z=Math.round(p.z*4)/4
  if(defs[mode]&&valid(state,mode,p,player)&&state.bio>=cost(mode)){
   snap:for(let radius=.25;radius<1.65;radius+=.25){
    for(let i=0;i<16;i++){
     let q=p.clone();q.x+=Math.round(4*radius*Math.sin(i*Math.PI/8))*.25;q.z+=Math.round(4*radius*Math.cos(i*Math.PI/8))*.25
     if(!valid(state,mode,q,player)){p=q;break snap}
    }
   }
  }
 }
 let best=Infinity,bud=-1,node=null,sample=null
 function test(q,r,h){
  let origin=cam.position.clone().sub(v(q.x,h*.48,q.z)),dir=ray.ray.direction.clone(),dim=v(r,h*.554,r)
  origin.divide(dim);dir.divide(dim)
  let b=dir.dot(origin),a=dir.lengthSq(),k=b*b-a*(origin.lengthSq()-1)
  if(k<0)return false
  let f=(-b-Math.sqrt(k))/a
  if(f<0||f>best||f>17)return false
  best=f;return true
 }
 for(let n of state.nodes)if(test(n,defs[n.kind].r,defs[n.kind].height))node=n
 if(mode==='link'&&state.nodes.includes(objective)&&node!==objective&&(lesson(book)?.b||unfinished(state))){
  // A foreground neighbour can overlap the guided end. Require an actual
  // intersection with the target rather than redirecting arbitrary clicks.
  best=Infinity
  if(test(objective,defs[objective.kind].r,defs[objective.kind].height))node=objective
 }
 if(mode!=='link')state.buds.forEach((b,i)=>{if((b.ready<=state.time||focusing)&&test(b,.641,b.ready<=state.time?1.45:.65)){bud=i;node=null}})
 if(mode==='gather'&&stampIndex<0){
  const eco=ecosystem(book)
  for(const a of sites)if(a.region===book.at&&!eco.found.includes(a.id)&&test(a,.52,2.25)){sample=a;bud=-1;node=null}
 }
 return {p,node,bud,sample}
}
function aim(){
 const pos=lookLocked?{x:0,y:0}:pointer
 const x=innerWidth*(1+pos.x)*.5,y=innerHeight*(1-pos.y)*.5
 let {p,node,bud}=target=hit(pos),el=$('tip'),info='',proposed=null
 if(portNode!==node){portNode=node;port=''}
 $('aim').classList.toggle('scanning',focusing)
 el.classList.toggle('scanCard',focusing&&!!node)
 $('aim').style.left=x+'px';$('aim').style.top=y+'px'
 $('aim').hidden=!!curHover
 $('aim').classList.toggle('onTarget',!!node||bud!==-1)
 ghost=null
 if(defs[mode]){
  let error=valid(state,mode,p,player)
  if(p&&Math.hypot(p.x,p.z)<13){
   ghost={p,kind:mode,error}
   if(preview){preview.visible=true;preview.rotation.y=yaw;preview.position.copy(p);ghostMat.uniforms.color.value.copy(rgb(error?0xff5368:0x65ffb3))}
  }else if(preview)preview.visible=false
  if(error)info=error
  if(bud!==-1&&state.bio<cost(mode))info='Harvest · +6 biomass'
 }else if(node){
  if(mode==='link'){
   const choices=ports(state,src,node,strong)
   if(!choices.includes(port))port=''
   let q=src&&linkInfo(state,src,node,port,strong)
   if(q?.from&&!curHover)proposed=q
   info=!src?'Select '+title(node.kind):src===node?'Select another organism':q.error||((q.same?'Remove ':'Grow ')+(q.same||q).key+' belt · '+(q.same||q).paid+' biomass')
   if(proposed&&state.bio<proposed.paid)info+='<br>Need '+(proposed.paid-Math.floor(state.bio))+' more biomass'
   else if(proposed)info+='<br>'+indexName(get(state,q.from))+' → '+indexName(get(state,q.to))
   if(proposed&&!firstLink()&&!mobile)info+='<br>Hold Shift to keep the first organism selected'
   if(firstLink()&&!src&&!state.nodes.slice(0,2).includes(node))info=''
   if(choices.length>1)info+='<br>Wheel · '+choices.join(' / ')
  }else if(focusing)info=scan(state,node,indexName)
  else info='<strong>'+title(node.kind)+'</strong> · '+status(node)+(inputDevice==='pad'?'<br>A to inspect':'<br>Click to inspect'+(lookLocked?' · Hold RMB to scan':''))
 }else if(bud!==-1)info=state.buds[bud].ready>state.time?'Regrowing · '+Math.ceil(state.buds[bud].ready-state.time)+'s':'<strong>'+(inputDevice==='pad'?'A':'Click')+' to gather</strong> · +6 biomass'
 else if(focusing)info='Aim at an organism to scan'
 if(bud!==-1&&mode==='gather'&&!state.harvests&&markers.some(m=>!m.hidden&&state.buds.includes(m.subject)))info=''
 showPath(proposed)
 el.hidden=!info||(!lookLocked&&mode==='link'&&(!pos.x&&!pos.y||!canvas.matches(':hover')))||curHover!==''||mobile||(!pos.x&&!pos.y&&!lookLocked&&mode==='gather')
 if(!el.hidden){
  if(el.innerHTML!==info)el.innerHTML=info
  if(focusing&&node){
   el.style.left=Math.max(158,Math.min(innerWidth-158,x+(x>innerWidth-340?-205:205)))+'px'
   el.style.top=Math.max(12,Math.min(innerHeight-el.offsetHeight-12,y-el.offsetHeight/2))+'px'
   return
  }
  el.style.left=Math.min(innerWidth-134,Math.max(134,x))+'px'
  el.style.top=(y>innerHeight-242?y-84:y+27)+'px'
 }
}
function useAtCentre(){
 const sample=mode==='gather'&&stampIndex<0&&sites.find(a=>a.region===book.at&&!ecosystem(book).found.includes(a.id)&&dist(a,player)<=2.7)
 if(sample)action('collect',sample.id)
 else interact({x:0,y:0})
}
function interact(pt){
 if(passage){passage.use();return}
 lastActivity=t
 if(panel.open)return
 const {node,p,bud,sample}=hit(pt)
 if(sample){action(dist(sample,player)<=2.7?'collect':'track',sample.id);return}
 if(stampIndex>=0&&p){
  try{
   pendingStamp=stamp(state,book.plans[stampIndex],p.x,p.z,player)
   dialog('Grow '+book.plans[stampIndex].name+'?', '<p>'+Math.round(state.bio-pendingStamp.bio)+' biomass · '+(pendingStamp.nodes.length-state.nodes.length)+' organisms · '+(pendingStamp.links.length-state.links.length)+' lines</p>'+btn('confirmstamp','Grow here',0,true)+btn('cancelstamp','Cancel'))
  }catch(e){message(e.message)}return
 }
 recoil=1
 if(bud>=0&&(mode==='gather'||state.bio<cost(mode))){
  if(harvest(state,bud)){gathered(state.buds[bud])}
  return
 }
 if(defs[mode]){
  let issue=valid(state,mode,p,player)
  if(issue){if(state.bio<cost(mode))say('poor');message(issue);note(190,.139,.23,0,.61);return}
  let n=plant(state,mode,{...p,yaw},player,resource)
  if(n&&copySettings)configure(n,copySettings)
  if(!n)return
  if(book.trial!==null)book.interventions++;if(['fermenter','vent','gland','vault','beacon'].includes(n.kind))say(n.kind);burst(n,t,'#ffb780',51);sync();flourish(254);choose('link',false);src=n;save()
  message(title(n.kind)+' planted · Pick its partner',2.1)
  return
 }
 if(mode==='link'){
  if(!node){message(objective?.kind?'Find '+indexName(objective)+' with Locate':'Select an organism at either end of the line');return}
  linkClick(node,node===portNode?port:'');return
 }
 if(node)inspect(node)
 else message('Select a glowing green bud or inspect an organism')
}
function linkClick(node,want=''){
 if(!src||src===node){
  src=src===node?null:node
  // Selecting a source changes the target list. Retire the old hit areas immediately.
  for(const marker of markers)hide(marker,true)
  note(527,.27,.34,0,1.2)
  return
 }
 const wire=lesson(book)||unfinished(state)
 if(wire?.b&&((src===wire.a&&node===wire.b)||(src===wire.b&&node===wire.a)))want=wire.key
 let q=linkInfo(state,src,node,want,strong)
 if(q.error){note(206,.23,.38,0,.85);message(q.error);return}
 if(q.same){action('unlink',q.same.id);return}
 const multiLink=!firstLink()
 const l=connect(state,src,node,q.key,strong)
 if(!l.id){message(state.bio<q.paid?'Need '+Math.ceil(q.paid-state.bio)+' more biomass.':l.error||'Already connected');return}
 if(book.trial!==null)book.interventions++
 const origin=src,keep=multiLink&&!book.shift&&(keys.ShiftLeft||keys.ShiftRight)
 if(!preferences.still){burst(src,t,'#52fff9');burst(node,t,'#ffcf69')}
 sync();choose(keep?'link':'gather',false);if(keep)src=origin
 save();flourish(348)
 say('link',false,false,()=>state.links.includes(l));message('Grew '+q.key+' belt · '+q.paid+' biomass'+(keep?' · Source retained':''))
}
function clearInput(){
 focusing=false;motion=0;Object.assign(gait,stance())
 keys={};pulses={};mouse=null;stickOwner=null;stick={x:0,y:0};$('stick').firstElementChild.style.transform=''
}
// Switch the rendered district only. Travel would transfer biomass and change the save.
let shot=-1
function setView(z){
 if(state===z)return
 for(let a of nodes.values())dispose(a.g)
 for(let a of lines.values())dispose(a.g)
 nodes.clear();lines.clear();state=z
 backdrop(z.index).catch(()=>message('Panorama unavailable'))
 sync()
 if(!preferences.still)canvas.animate([{opacity:.1,filter:'blur(9px)'},{opacity:1,filter:'blur(0)'}],780)
}
function reel(i){
 if(shot===i)return
 shot=i
 const z=book.zones[i]
 setView(z)
 const card=$('endCard')
 card.hidden=false
 card.innerHTML='<small>0'+(i+1)+'  /  04 &nbsp; · &nbsp; '+Math.round(z.recovery)+'% recovery</small><strong>'+regions[i]+'</strong>'+[
  Math.floor(z.sugar)+' sugar delivered',
  Math.round(z.fed)+' meals served',
  Math.floor(z.relief)+' gas vented',
  Math.round(z.lining)+'% lining integrity'
 ][i]+' &nbsp; · &nbsp; '+z.links.length+' membranes'
 if(!preferences.still)card.animate([{opacity:0,transform:'translateY(18px)'},{opacity:1,offset:.14},{opacity:1,offset:.84},{opacity:0}],{duration:7450,fill:'forwards'})
}
function tour(){
 if(!ending&&!fly)say('tour')
 if(fly){cleanView(false);return}
 const finishAt=ending;ending=0;clearInput();cleanView(true);ending=finishAt;fly=true;flyTime=t;motion=0
 viewMouse.release()
 document.body.classList.add('tour')
 $('restore').textContent='Exit tour'
}
function cleanView(toggle){
 const wasFlying=fly,skip=ending&&book.result==='win'
 fly=false;ending=0;document.body.classList.remove('tour');$('restore').textContent='Show interface'

 clean=toggle;choose('gather',false);$('ui').hidden=toggle
 $('restore').hidden=!toggle
 if(shot!==-1){shot=-1;$('endCard').hidden=true;setView(book.zones[book.at])}
 if(skip)action('report')
 else if(wasFlying&&!toggle)viewMouse.acquire()
}
let freeCursor=mobile
const canLook=()=>!opening&&!panel.open&&!fly&&!surveying&&!document.hidden&&!freeCursor
const viewMouse=mouseLook(document,canvas,{
 available:canLook,
 pause:()=>action('pause'),
 turn(dx,dy){look(dx,dy);if(dx||dy)lastActivity=t},
 mode(kind){
  focusing=false;lookLocked=kind!=='cursor';pointer={x:0,y:0};mouse=null;curHover=''
  document.body.classList.toggle('windowLook',kind==='window')
  document.body.classList.toggle('fps',lookLocked)
  cursorHint()
  if(kind==='window'&&!firstLink())message('Mouse look limited to this window · '+keyName('KeyL')+' for cursor',3)
 }
})
function look(dx,dy){
 if(descent!==null)return
 const k=(mobile?.0048:.00375)*(preferences.sensitivity||1)*(1-.42*gait.zoom)
 if(passage){
  const r=passage.r;r.yaw-=dx*k;r.pitch=T.MathUtils.clamp(r.pitch-dy*k*(preferences.invert?-1:1),-1.32,1.32);return
 }
 if(!preferences.still){
  gait.turn=T.MathUtils.clamp(gait.turn+dx*k,-.32,.32)
  gait.lift=T.MathUtils.clamp(gait.lift+dy*k,-.26,.26)
 }

 recordTurn(Math.hypot(dx,dy)*k)
 player.yaw-=dx*k
 player.pitch=T.MathUtils.clamp(player.pitch-dy*k*(preferences.invert?-1:1),-1.48,1.48)
}
// Native close events arrive after later keydowns. Clear the old input
// synchronously, before gameplay can accept the first post-menu tap.
function closePanel(){
 if(!panel.open)return
 remapping='';clearInput();pointer={x:0,y:0}
 panel.close()
}
function resumeView(){
 if(!panel.open)return
 closePanel()
 if(canLook())viewMouse.acquire()
}
function bind(){
 window.addEventListener('pointerdown',e=>useDevice(mobile||e.pointerType==='touch'?'touch':'keyboard'),true)
 window.addEventListener('keydown',()=>useDevice('keyboard'),true)
 $('guideToggle').onclick=()=>$('guide').classList.toggle('tucked')
 $('locate').onclick=()=>{
  const wire=lesson(book)||unfinished(state)
  if(wire?.b&&mode!=='link')choose('link',false)
  faceTarget(objective)
 }
 $('speaker').onclick=()=>{if(!$('locate').hidden)$('locate').click()}
 $('restore').onclick=()=>cleanView(false)
 $('flowReturn').onclick=()=>factoryView(false)
 $('flowNear').onclick=()=>shiftSurveyZoom(-2.1)
 $('flowFar').onclick=()=>shiftSurveyZoom(2.1)
 const coords=e=>({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight})
 window.addEventListener('pagehide',save)
 window.addEventListener('blur',()=>{clearInput();Object.assign(padInput.move,{x:0,y:0,run:false})})
 document.addEventListener('visibilitychange',()=>{lastTime=performance.now();resetFps();if(document.hidden){
   if(descent)descent.interrupted=true
   clearInput();save()
  }else if(descent?.interrupted)skipDescent()
 })
 panel.addEventListener('cancel',e=>{e.preventDefault();resumeView()})
 $('cursorMode').hidden=mobile
 applyMotion()
 menuFeedback((...args)=>{if(navigator.userActivation?.isActive&&!context)startSound();note(...args)})
 window.addEventListener('pointerdown',startSound)
 $('landing').onclick=()=>skipDescent()
 canvas.addEventListener('contextmenu',e=>e.preventDefault())
 canvas.addEventListener('pointerdown',e=>{
  if(surveying)return
  if(descent!==null){skipDescent();return}
  if(passage&&e.button!==0)return
  if(fly){cleanView(false);return}
  if(e.button===1&&target?.node&&!defs[target.node.kind].fixed){
   let n=target.node;choose(n.kind);resource=n.key;yaw=n.yaw;copySettings=n;message('Copied '+title(n.kind));return
  }
  if(e.button===2){
   if(mode==='gather'&&stampIndex<0&&lookLocked&&!clean&&!panel.open){focusing=true;note(615,.12,.13,0,1.56)}
   else choose('gather')
   return
  }
  if(e.button!==0||panel.open||mouse)return
  mouse={x:e.clientX,y:e.clientY,id:e.pointerId,drag:false}
  if(!lookLocked){pointer=coords(e);canvas.setPointerCapture(e.pointerId)}
 })
 canvas.addEventListener('pointermove',e=>{
  if(panel.open)return
  if(lookLocked)return
  if(!mouse){if(e.pointerType==='mouse')pointer=coords(e);return}
  if(mouse.id!==e.pointerId)return
  let dx=e.clientX-mouse.x,dy=e.clientY-mouse.y
  if(!mouse.drag&&Math.hypot(dx,dy)<4)return
  mouse.drag=true;mouse.x=e.clientX;mouse.y=e.clientY;look(dx,dy);pointer={x:0,y:0}
 })
 window.addEventListener('pointerup',e=>{if(e.button===2||!(e.buttons&2))focusing=false})
 // Pointer events report only the first and last button. Keep simultaneous scan/use independent.
 canvas.addEventListener('mousedown',e=>{
  if(e.button===0&&focusing&&lookLocked&&!mouse&&!panel.open)interact({x:0,y:0})
 })
 window.addEventListener('mouseup',e=>{if(e.button===2)focusing=false})
 canvas.addEventListener('pointerup',e=>{
  if(e.button!==0)return
  if(!mouse||e.pointerId!==mouse.id)return
  if(!mouse.drag&&!clean)interact(lookLocked?{x:0,y:0}:coords(e))
  mouse=null;if(e.pointerType==='touch')pointer={x:0,y:0}
 })
 function cancelPointer(e){
  if(mouse&&e.pointerId!==mouse.id)return
  mouse=null;focusing=false;pointer={x:0,y:0}
 }
 canvas.addEventListener('pointercancel',cancelPointer)
 canvas.addEventListener('lostpointercapture',cancelPointer)
 canvas.addEventListener('pointerleave',()=>{pointer={x:0,y:0}})
 let lastWheel=-1
 canvas.addEventListener('wheel',e=>{if(surveying){shiftSurveyZoom(Math.sign(e.deltaY)*1.15);return}if(!passage&&t-lastWheel>.182&&!panel.open&&!clean){lastWheel=t
   const opts=ports(state,src,target?.node,strong)
   if(mode==='link'&&opts.length>1){
    port=opts[(Math.max(0,opts.indexOf(port))+Math.sign(e.deltaY)+opts.length)%opts.length]
    portNode=target.node;note(450,.085,.12,0,1.17);return
   }
   choose(stages[(stages.indexOf(mode)+Math.sign(e.deltaY)+stages.length)%stages.length])}},{passive:true})
 const pad=$('stick')
 function joystick(e){
  let a=pad.getBoundingClientRect(),x=e.clientX-a.left-a.width/2,y=e.clientY-a.top-a.height/2,k=Math.max(28,Math.hypot(x,y))
  stick={x:x/k,y:y/k};pad.firstElementChild.style.transform='translate('+stick.x*25+'px,'+stick.y*25+'px)'
 }
 pad.onpointerdown=e=>{
  if(stickOwner!==null)return
  pad.setPointerCapture(e.pointerId);stickOwner=e.pointerId;joystick(e)
 }
 pad.onpointermove=e=>{if(stickOwner===e.pointerId&&pad.hasPointerCapture(e.pointerId))joystick(e)}
 pad.onpointerup=pad.onlostpointercapture=pad.onpointercancel=e=>{if(stickOwner!==e.pointerId)return;stickOwner=null;stick={x:0,y:0};pad.firstElementChild.style.transform=''}
 window.addEventListener('keydown',e=>{
  if(descent!==null){if(!e.repeat)skipDescent();e.preventDefault();return}
  if(remapping){
   e.preventDefault()
   if(e.code!=='Escape'){
    if(!/^(Key[A-Y]|AltLeft|Space|Tab)$/.test(e.code))return
    const map=preferences.bindings??={}
    let old=Object.keys(map).find(k=>map[k]===remapping)||remapping
    map[old]=mapped(e.code);map[e.code]=remapping;persist()
   }
   remapping='';action('bindings');return
  }
  const code=mapped(e.code)
  if(halted)return
  if(opening){if(!panel.open&&code==='Enter'&&!document.activeElement.closest('button,a')){e.preventDefault();$('play').click()}return}
  lastActivity=t
  if(surveying){
   if(!e.repeat&&(code==='Escape'||code==='KeyO')){e.preventDefault();factoryView(false)}
   return
  }
  if(panel.open&&code==='KeyO'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.target.closest('input,select,textarea,[contenteditable]')){e.preventDefault();factoryView(true);return}
  if(panel.open){
   if(['SELECT','INPUT'].includes(e.target.tagName))return
   if(code==='KeyY'&&!e.repeat&&panel.dataset.menu==='expedition'){resumeView();return}
   if(code==='KeyC'&&!e.repeat&&panel.dataset.menu==='ecology'){resumeView();return}
   if(code==='KeyG'&&!e.repeat&&lens.inside()){action('reflex');return}
   if(code==='KeyQ'&&!e.repeat&&lens.inside()){resumeView();return}
   if(e.code==='Tab')return
   let page={KeyB:'build',KeyM:'atlas',KeyJ:'journal'}[code]
   if(page&&!e.repeat&&!e.ctrlKey&&!e.metaKey){e.preventDefault();if(panel.dataset.menu===page)resumeView();else action(page)}
   return
  }
  if(ending){if(['Escape','KeyV','Space','Enter'].includes(code)){e.preventDefault();cleanView(false)}return}
  if(passage){
   if(e.ctrlKey||e.metaKey)return
   e.preventDefault();keys[code]=true;if(!e.repeat)passage.key(code);return
  }
  if(code==='KeyZ'&&e.ctrlKey){e.preventDefault();if(undo(state)){refresh();message('Action undone')}else message('No safe undo available');return}
  if(code==='AltLeft'||code==='AltRight'){e.preventDefault();keys[code]=true;return}
  if(e.ctrlKey||e.metaKey||e.altKey&&code!=='AltLeft')return
  if(['Space','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Tab','Escape'].includes(code))e.preventDefault()
  if(e.repeat)return
  startSound();keys[code]=true;pulses[code]=.055
  if(code==='KeyV'){tour();return}
  if(code==='KeyO'){e.preventDefault();factoryView();return}
  if(clean&&!['KeyH','KeyP','Escape','KeyM','Space','KeyL'].includes(code))return
  if(/^Digit[1-8]$/.test(code)){let k=stages[Number(code.slice(-1))-1];defs[k]?pick(k):choose(k)}
  switch(code){
   case 'KeyC':action(book.stage===1?'survey':'host');break
   case 'KeyG':action('reflex');break
   case 'KeyN':action('requests');break
   case 'KeyQ':action('scope');break
   case 'KeyR':if(defs[mode])yaw=(yaw+Math.PI/4)%(2*Math.PI);else action('atlas');break
   case 'KeyB':action('build');break
   case 'KeyJ':action('journal');break
   case 'KeyT':action('speed');break
   case 'KeyH':cleanView(!clean);break
   case 'KeyE':useAtCentre();break
   case 'KeyF':{
    const n=hit({x:0,y:0}).node
    if(mode==='gather'&&n&&lookLocked&&(!firstLink()||state.nodes.slice(0,2).includes(n))){choose('link');linkClick(n)}
    else if(mode==='link'&&n&&lookLocked)linkClick(n,n===portNode?port:'')
    else choose(mode==='link'?'gather':'link')
    break
   }
   case 'KeyU':action('evolve');break
   case 'KeyY':action('frontier');break
   case 'KeyM':action('atlas');break
   case 'Tab':action('flow');break
   case 'Space':gait.queue=.14;break
   case 'KeyL':action('lock');break
   case 'KeyX':if(target?.node&&!target.node.base)action('remove',target.node.id);break
   case 'Escape':case 'KeyP':action('pause');break
  }
 })
 window.addEventListener('keyup',e=>delete keys[mapped(e.code)])
 panel.addEventListener('click',e=>{
  let b=e.target.closest('button');if(b)action(b.dataset.cmd,Number(b.dataset.id))
  else if(e.target===panel){let r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)resumeView()}
 })
 panel.onclose=save
}
const btn=(cmd,label,id=0,primary=false)=>'<button class="btn '+(primary?'primary':'')+'" data-cmd="'+cmd+'" data-id="'+id+'">'+label+'</button>'
function dialog(head,body,key=''){
 if(surveying)factoryView(false)
 // Rebuilding a settings row must not send pad/keyboard users back to Close.
 const focus=panel.open&&panel.querySelector('h2')?.textContent===head?document.activeElement?.dataset?.cmd:null
 hidePath();clearInput();curHover='';viewMouse.release()
 panel.dataset.menu=key
 panel.innerHTML='<button class="close" aria-label="Close" data-cmd="close">×</button><h2>'+head+'</h2>'+body
 if(optionsError){
  const warning=document.createElement('p')
  warning.setAttribute('role','alert')
  warning.textContent='Browser settings unavailable. Changes may be lost on reload.'
  panel.querySelector('h2').after(warning)
 }
 if(!panel.open)panel.showModal()
 if(key==='overwrite')panel.querySelector('[data-cmd="files"]').focus()
 const l=lesson(book)||unfinished(state)
 if(l){
  let target
  if(key==='flow'&&[5,11].includes(l.step)){
   target=panel.querySelector('.row[data-id="'+l.a.id+'"]')
   const point=panel.querySelector('.mapnode[data-id="'+l.a.id+'"]')
   if(point){point.classList.add('lessonPoint');point.setAttribute('aria-label','Inspect Digester')}
  }
  if(key==='build'&&l.step===7)target=panel.querySelector('[data-cmd=key][data-id="'+resources.indexOf('lipid')+'"]')
  if(l.b&&src===l.a){
   const i=partners.findIndex(({q,p})=>q===l.b&&p.key===l.key)
   target=panel.querySelector('[data-cmd=to][data-id="'+i+'"]')||target
  }
  if(target)target.classList.add('shiftTarget')
 }
 if(key==='flow'){
  for(let el of panel.querySelectorAll('[data-cmd="inspect"]')){
   const match=panel.querySelectorAll('[data-id="'+el.dataset.id+'"][data-cmd="inspect"]')
   el.onfocus=el.onmouseenter=()=>match.forEach(q=>q.classList.add('lit'))
   el.onblur=el.onmouseleave=()=>match.forEach(q=>q.classList.remove('lit'))
  }
 }
 panel.scrollTop=0
 if(focus&&key!=='overwrite'){
  const matches=panel.querySelectorAll('[data-cmd="'+CSS.escape(focus)+'"]')
  if(matches.length===1)matches[0].focus({focusVisible:true})
 }
}
const buffers=n=>[...new Set([...inputs(n),...outputs(n)])].map(k=>k+' '+num(n.inv[k])+'/'+cap(k,n)).join(' · ')
const indexName=n=>{let all=state.nodes.filter(q=>q.kind===n.kind);return title(n.kind)+(all.length>1?' '+(all.indexOf(n)+1):'')}
function row(n,cmd='inspect',meta=''){
 return '<button class="row" data-cmd="'+cmd+'" data-id="'+n.id+'"><img alt="" src="'+icons[n.kind]+'"><span><b>'+indexName(n)+'</b><small>'+buffers(n)+'</small></span><em>'+(meta||status(n))+'</em></button>'
}
function action(key,id){
 if(passage){if(key==='pause')surface();else if(key==='skipvoice')voice.stop();return}
 if(expedition(key,id,{book,player,btn,dialog,arrive,enter:descendHollow,replaceZone,save,flourish,chirp:()=>{note(528,.21,.3);note(792,.33,.3,.11)},say,bindings:preferences.bindings}))return
 let n=get(state,id),[name,desc]=task(book)
 if(book.trial!==null&&['toggle','disconnect','reclaim','fix','attack','setrule','limit','manual'].includes(key))book.interventions++
 if(ecoUI(key==='ecohub'?(book.stage===1?'survey':'host'):key,id)||manage(key,id,n)||extra(key,id,n))return
 switch(key){
 case 'guilds':{
  const reset=book.guildReset
  dialog('Guild health','<p>Keep two different guilds healthy for 60 seconds. More than one second below target resets the timer.</p>'+
   (reset?'<p>Last reset at '+reset.seconds+'s · '+reset.reason+'</p>':'')+
   guildReport(book).map(({z,n,ok,title,reason,flow,advice,source},i)=>'<section class="shiftNote"><b>'+title+' · '+regions[z.index]+' · '+reason+'</b><p>'+guildStats(n)+'</p>'+
    (flow?'<p>'+flow+'. '+advice+'</p>':'')+btn('guildInspect','Inspect guild',i,!ok)+btn('guildLocate','Locate',i)+(source?btn('guildSource','Check '+defs[source.kind].name,i):'')+'</section>').join('')+btn('close','Resume'))
  return
 }
 case 'guildInspect':case 'guildLocate':case 'guildSource':{
  const row=guildReport(book)[id]
  if(!row)return
  if(row.z!==state)arrive(row.z.index)
  if(key==='guildLocate'){resumeView();faceTarget(row.n)}
  else inspect(key==='guildSource'?row.source:row.n)
  return
 }
 case 'diagnose':{
  const l=lesson(book)
  if(l?.step!==5)return
  const rows=traceOutputs(state,l.a),row=rows[id]
  if(row?.destination&&rows.some(r=>!r.destination)){
   setText('shiftTip','That line goes to '+indexName(row.destination)+'. Find a nutrient with no outlet.')
   return
  }
  book.shift.checked=true
  save();resumeView();flourish(390);return
 }
 case 'practice':rehearse();return
 case 'leaveShift':leaveShift();return
 case 'finishOverflow':{
  if(lesson(book)?.step!==11)return
  const result=starterDrain()
  if(!result||result.s.bio<0)return
  replaceZone(result.s);leaveShift(true);return
 }
 case 'finishShift':if(lesson(book)?.step===11)leaveShift(true);return
 case 'reflex':{
  const z=state,ready=z.chargeBuds===3&&!active(z)
  const option=(cmd,label,desc,disabled=false)=>'<section><h3>'+label+'</h3><p>'+desc+'</p>'+(ready&&!disabled?btn(cmd,'Activate '+label,0,true):'')+'</section>'
  dialog('Gut reflex','<header>'+regions[z.index]+' · '+meter(z)+'</header><p>Harvest three green buds here to charge one reflex. You keep the biomass. Each reflex lasts 15 seconds. You can charge the next one while it runs.</p><div class="reflexes">'+
   option('rush','Rush','Process and transport up to 50% faster. Costs 10 pressure immediately. Supply, colony appetite and valve settings stay fixed.'+(z.pressure>90?' Pressure too high. Vent first.':''),z.pressure>90)+
   option('mend','Mend','Release 20 pressure and restore 25 integrity to every machine. Regrow lining and slow pathogen growth.')+'</div><p>Pressure '+num(z.pressure)+' · Lining '+num(z.lining)+' · '+z.nodes.filter(n=>n.integrity<100).length+' damaged</p>'+btn('scope','Open microscope')+btn('close','Return'),'reflex')
  return
 }
 case 'rush':case 'mend':{
  if(!trigger(book,key)){action('reflex');return}
  resumeView();save();recoil=1
  const fast=key==='rush'
  for(const n of state.nodes)burst(n,t,fast?'#ffba54':'#68ffdb',8)
  note(fast?95:220,.52,.32,0,fast?3:1.5);flourish(fast?310:220)
  message((fast?'Rush':'Mend')+' · 15s · Pressure '+num(state.pressure),3)
  say(fast?'rushOn':'mendOn',true);return
 }
 case 'factoryview':factoryView();return
 case 'scope':lens.show();say('scope');return
 case 'requests':board();return
 case 'take':if(accept(book,id)){resumeView();say('order');flourish(424);save()}else board();return
 case 'dropjob':book.job=null;save();board();return
 case 'skipvoice':voice.stop();return
 case 'recover':downloadSave(JSON.stringify(snapshot()));return
 case 'files':manager();return
 case 'loadfile':case 'newfile':case 'copyfile':openFile(id,key);return
 case 'replace':dialog('Replace slot '+id+' · '+slotPlace(id)+'?','<p>This permanently replaces the campaign and its dinner checkpoint in slot '+id+'. Your other saves will stay intact.</p>'+btn('files','Cancel',0,true)+btn('newfile','Replace slot '+id+' and start over',id),'overwrite');return
 case 'sound':sound=!sound;remember('sound',sound);if(master)master.gain.value=sound?.22:0;if(!sound)voice.stop();soundIcon();if(sound){startSound();note(484,.19,.29)}save();return
 case 'lock':
  resumeView()
  freeCursor=!freeCursor
  if(freeCursor)viewMouse.release()
  else viewMouse.acquire()
  return
 case 'close':resumeView();return
 case 'replay':closePanel();ending=t+30;tour();return
 case 'tour':closePanel();tour();return
 case 'clean':resumeView();cleanView(true);return
 case 'pause':
  if(clean)cleanView(false)
  if(practice){
   dialog('First shift','<header>Practice · Your campaign is paused</header><p>Nothing you do here changes your save.</p>'+btn('close','Resume practice',0,true)+btn('home','Reset view')+btn('leaveShift','Return to campaign'));return
  }
  dialog('Gut Feeling','<header>Game paused · Slot '+slot+'</header><p>'+name+'. '+desc+'</p>'+(mobile?'<p>Left stick to move. Drag to look. Tap a bud to gather or an organism to inspect. Choose Link and tap both ends. Locate centres the objective.</p>':inputDevice==='pad'?'<p>Sticks move and look. A interacts, X links, Y builds. View opens Production.</p>':'<div class="about"><span>'+keyName('KeyY')+' · Expeditions</span><span>'+movementKeys()+' · Move</span><span>Mouse · Look</span><span>Hold RMB · Scan in gather mode</span><span>Wheel · Choose matching port</span><span>Shift · Run</span><span>'+keyName('Space')+' · Jump</span><span>1–8 · Choose tool</span><span>'+keyName('KeyF')+' · Link</span><span>Click · Use tool</span><span>'+keyName('KeyE')+' · Use at centre</span><span>Right click · Cancel</span><span>'+keyName('Tab')+' · Production</span><span>'+keyName('KeyL')+' · Toggle cursor</span><span>'+keyName('KeyU')+' · Evolve</span><span>'+keyName('KeyC')+' · Living biome</span></div>')+btn('close','Resume',0,true)+(book.shift?btn('leaveShift','Skip tutorial'):'')+btn('practice','Replay first shift · 5 min')+btn('files','Save files · Slot '+slot)+btn('atlas','Regional atlas'+(mobile?'':' · '+keyName('KeyM')))+btn('build','Grow organisms'+(mobile?'':' · '+keyName('KeyB')))+btn('journal','Narrator & captions'+(mobile?'':' · '+keyName('KeyJ')))+btn('settings','Display & sound')+btn('flow','Production network')+btn('tour','Cinematic tour'+(mobile?'':' · '+keyName('KeyV')))+btn('clean','Hide interface'+(mobile?'':' · '+keyName('KeyH')))+btn('plans','Field plans')+btn('main','Save and return to title')+btn('home','Return to starting view')+'<p>Progress saves in this browser. A tiny, fictional ecosystem.</p>');return
 case 'home':
  player.x=0;player.z=innerWidth<innerHeight?9.48:6.66;player.yaw=0;player.pitch=-.04;player.y=1.79;player.vy=0;walk(0,.001);resumeView();return
 case 'inspect':inspect(n);return
 case 'focus':
  faceTarget(n);resumeView();return
 case 'legacy':
  if(book.result==='win')dialog('Night shift',legacyPanel(book,btn))
  return
 case 'growRelay':
  if(relay(book,id,true).ready){
   const line={1:'relayFirst',4:'relayHalf',8:'relayLast'}[legacy(book).links]
   if(line)say(line)
   flourish(327);save()
  }
  action('legacy');return
 case 'askFinale':
  dialog(finales[id][0],'<p>'+finales[id][1]+' This choice lasts for the rest of this save.</p>'+btn('finale','Choose this ending',id,true)+btn('legacy','Go back'));return
 case 'finale':
  if(finishLegacy(book,id)){
   say(id?'dawn':'vigil',true,true);save();flourish(440)
  }
  action('legacy');return
 case 'cleaners':
  if(book.trial!==null)book.interventions++
  state.cleaners=!state.cleaners
  if(state.cleaners)say('firstCare')
  save()
  action('vitals');return
 case 'vitals':{
  const danger=critical(state),local=rhythm(state)
  dialog('Tissue monitor','<header>'+regions[book.at]+' · '+forecastText()+'</header><p>'+
   (danger?danger[0]+' is high. '+danger[3]+'. ':'')+
   (effects[book.trial!==null?book.phase:book.event.mode==='quiet'?'normal':book.event.id]||'Gary’s resting.')+'</p>'+
   (local?'<p><b>'+local[0]+(local[1]===null?'':' · '+Math.round(local[1])+'%')+'</b>　'+local[2]+'</p>':'')+
   instruments(state)+'<p>Heat, acid or toxins above 60 erode the lining. Local cleaners spend 1 biomass every 5 seconds to repair the weakest machine below 75% by 15 points. They leave 10 biomass in reserve.</p>'+
   btn('cleaners','Repair colony · '+(state.cleaners?'On':'Off'),0,!!state.cleaners)+btn('flow','Production')+btn('atlas','Regional atlas')+btn('close','Resume'))
  return
 }
 case 'flow':
  dialog('Production','<header>'+regions[book.at]+' · '+state.nodes.length+(state.nodes.length===1?' organism':' organisms')+' · '+state.links.length+(state.links.length===1?' link':' links')+' · Simulation paused</header><p>Select an organism to manage its nutrient belts. Amber marks routes to check.</p>'+network(state,icons,indexName)+'<div class="foot">'+btn('vitals','Tissue monitor')+btn('scope','Live microscope')+btn('evolve','Adaptations',0,!!book.points)+btn('build','Grow organisms')+btn('close','Resume',0,true)+'</div>','flow');return
 case 'connect':
  choose('link');src=n
  partners=[]
  for(let q of state.nodes)for(let key of resources){
   const p=linkInfo(state,n,q,key,strong)
   if(p.from)partners.push({q,p})
  }
  dialog('Link '+indexName(n),'<p>Choose a resource and direction or select a partner in the biome.</p>'+partners.map(({q,p},i)=>'<button class="row" data-cmd="to" data-id="'+i+'"><span><b>'+indexName(q)+'</b><small>'+(p.from===n.id?'Send ':'Receive ')+p.key+'</small></span><em>'+p.paid+' biomass</em></button>').join('')+btn('close','Pick in the biome',0,true));return
 case 'to':resumeView();linkClick(partners[id].q,partners[id].p.key);return
 case 'unlink':{
  let l=state.links.find(l=>l.id===id)
  dialog('Unlink '+l.key+'?','<p>This will stop the flow between '+indexName(get(state,l.from))+' and '+indexName(get(state,l.to))+'. You can reconnect them at any time.</p>'+btn('disconnect','Unlink',id,true)+btn('close','Cancel'));return}
 case 'disconnect':say('cut');unlink(state,id);resumeView();sync();choose('gather');message('Nutrient belt removed');save();return
 case 'remove':dialog('Reclaim '+indexName(n)+'?','<p>Contents move to the local stash. Links are refunded. You’ll recover '+cost(n.kind)+' biomass.</p>'+btn('reclaim','Reclaim',id,true)+btn('close','Cancel'));return
 case 'reclaim':say('remove');remove(state,n);sync();choose('gather');resumeView();save();return

 }
}

function signal(k){
 if(k==='guildReset'){
  const {seconds,reason}=book.guildReset
  const text='Timer reset after '+seconds+'s · '+reason
  message(text,7)
  if(lens.inside())lens.announce(text)
  return
 }
 if(['mastered','relapsed','migration','mutation'].includes(k)){
  const e=ecosystem(book)
  const text=k==='mastered'?'Mastery '+e.level+' passed · +4 insight · +30 biomass':k==='relapsed'?'Mastery interrupted · C to review':e.news[0]
  say(k);message(text,5);if(lens.inside())lens.announce(text)
  if(k==='mastered'||k==='mutation')flourish(485)
  return
 }
 if(k==='paid'||k==='expired'){
  const ok=k==='paid'
  say(k,true,true);message(ok?'Request filled  ·  +18 biomass  +1 AP':'Request expired  ·  Retry from the request board',6)
  if(lens.inside())lens.announce(ok?'Delivered · +18 biomass · +1 AP':'Expired · Retry from Requests')
  if(ok)flourish(645)
  return
 }
 say(k,true,true)
 if(k.startsWith('stage')){
  if(lens.inside()){lens.announce('Chapter '+book.stage+' · '+chapters[book.stage-1]);lens.refresh()}
  sync();flourish(460);message('Chapter '+book.stage+' · '+chapters[book.stage-1]+'   +30 biomass',6)
  save()
 }else if(k==='win'||k==='loss'){
  speed=1;cleanView(false);save()
  if(k==='win'){closePanel();flourish(544);ending=t+30;tour()}else action('report')
 }else message(k.toUpperCase()+' · '+Math.ceil(360-book.trial)+' s remaining',4)
}
function arrive(i,walking=false){
 if(practice){message('End practice from Pause to travel');return}
 const side=Math.sign(i-book.at),lane=player.z
 if(!accessible(book,i))return;pin=0;selection=[]
 if(i!==0&&book.stage>1)delete book.shift
 if(i!==book.at)voice.stop()
 for(let a of nodes.values())dispose(a.g)
 for(let a of lines.values())dispose(a.g)
 nodes.clear();lines.clear();state=travel(book,i)
 backdrop(i).catch(()=>message('Panorama could not load'))
 choose('gather');sync()
 const entry=walking&&gateEntry(state,side,lane)
 if(entry){Object.assign(player,entry,{y:1.79,vy:0});resumeView()}
 else action('home')
 save()
 if(i>=4)say('front'+i,true)
 else if(i!==1)say(skies[i])
 else say('forest',false,false,()=>needsForestWater(state))
 flourish(345)
 if(!preferences.still)canvas.animate([{opacity:.15,filter:'blur(12px)'},{opacity:1,filter:'blur(0)'}],620)
}
function extra(k,id,n){
 const c=book,stage=c.stage
 const r=Math.round
 switch(k){
 case 'speed':speed=speed===1?2:speed===2?4:1;message('Simulation · '+speed+'×');break
 case 'settings':
  dialog('Display & sound','<header>'+(soft?'Compatibility renderer':'WebGL 2 · Refraction, scattering, bloom & occlusion')+'</header><p>Desktop controls · '+keyName('KeyT')+' changes simulation speed. Mouse look starts automatically. '+keyName('KeyL')+' toggles the cursor. Esc pauses.</p>'+
  (soft?'':btn('economy',preferences.economy?'Graphics · Performance':'Graphics · High')+btn('resolution','Render scale · '+Math.round(quality*100)+'%'))+btn('fps','FPS overlay · '+(preferences.fps?'On':'Off'))+btn('benchmark','FPS benchmark')+btn('fov','Field of view · '+r(preferences.fov||75)+'°')+btn('music',c.quiet?'Ambience off':'Ambience on')+btn('controls','Controls & accessibility')+btn('mix',sound?'Sound on':'Sound off')+btn('journal','Narrator & captions')+btn('close',opening?'Back to title':'Resume',0,true));break
 case 'benchmark':{
  const stats=samplesFps.stats()
  dialog('FPS benchmark','<p>Records the last 30 seconds of surface play with the FPS overlay on. Pauses and hollows are excluded. Changing district, speed or display settings starts a new sample.</p>'+
   '<textarea id="benchText" readonly aria-label="Benchmark report" rows="9"></textarea>'+
   '<p id="copyStatus" role="status">'+(!stats?'Start a sample and return here after playing.':stats.seconds<10?'Short sample. Play for at least 10 seconds for a steadier reading.':'Review your device details before sharing. Nothing is sent automatically.')+'</p>'+
   (stats?btn('copyBenchmark','Copy report',0,true):'')+btn('startBenchmark',stats?'Restart sample':'Start sample',0,!stats)+btn('settings','Back')+btn('close','Resume'))
  $('benchText').value=report(stats,sampleScene?.lines,deviceInfo(navigator,render?.getContext()))
  break
 }
 case 'startBenchmark':
  preferences.fps=true;clearBenchmark();persist();resumeView();break
 case 'copyBenchmark':{
  const box=$('benchText'),status=$('copyStatus')
  const fallback=()=>{box.focus();box.select();status.textContent='Report selected. Use your device’s Copy command.'}
  if(!navigator.clipboard?.writeText)fallback()
  else navigator.clipboard.writeText(box.value).then(()=>status.textContent='Benchmark copied.',fallback)
  break
 }
 case 'fps':preferences.fps=!preferences.fps;clearBenchmark();persist();action('settings');break
 case 'economy':preferences.economy=!preferences.economy;persist();size();action('settings');break
 case 'resolution':quality=cycle('quality',quality);remember('quality',quality);size();action('settings');break
 case 'fov':preferences.fov=cycle('fov',preferences.fov);persist();size();action('settings');break
 case 'music':c.quiet=!c.quiet;remember('quiet',c.quiet);action('settings');break
 case 'mix':action('sound');action('settings');break
 case 'watchIntro':
  resumeView();startIntro(true);say('intro',true,true);return
 case 'journal':{
  const keys=Object.keys(voice.lines)
  const story=shiftStory(c).reverse().map(([heading,body])=>'<p><b>'+heading+'</b><br>'+body+'</p>').join('')
  dialog('Shift log','<details class="shift-story" open><summary>Upstairs · the story so far</summary>'+story+'</details><p>'+forecastText()+'<br>'+c.reports.join('<br>')+'</p><header>Autonomic nervous system · '+c.history.length+' transmissions</header>'+(!opening&&window.paintNursery&&c.seen.intro?btn('watchIntro','Replay worker selection'):'')+btn('narration',c.silent?'Enable voice':'Mute voice')+btn('captions',c.captions===false?'Show captions':'Hide captions')+btn('volume','Voice level · '+r((c.volume??.89)*100)+'%')+
  [...c.history].reverse().map(x=>btn('playline',(Object.hasOwn(dispatches,x)?'Written · ':'▷  ')+voice.lines[x],keys.indexOf(x))).join('')+btn('close','Back'),'journal');break}
 case 'narration':voice.stop();c.silent=!c.silent;remember('silent',c.silent);if(!c.silent&&!sound)action('sound');save();action('journal');break
 case 'captions':c.captions=c.captions===false;remember('captions',c.captions);voice.refresh();save();action('journal');break
 case 'volume':c.volume=(c.volume??.89)>=.99?.25:Math.min(1,(c.volume??.89)+.25);remember('volume',c.volume);voice.refresh();save();action('journal');break
 case 'playline':{
  const line=Object.keys(voice.lines)[id]
  resumeView()
  if(!Object.hasOwn(dispatches,line)){if(!sound)action('sound');c.silent=false}
  say(line,true,true);break
 }
 case 'toggle':n.paused=!n.paused;inspect(n);break
 case 'filter':case 'build':{
  dialog('Grow organisms','<header>'+Math.floor(state.bio)+' biomass available · '+c.points+' spare adaptations</header>'+btn('plans','Field plans & blueprints')+btn('strength',strong?'Reinforced links · switch to basic':'Standard links · 1 biomass per 5 m')+catalogue(state,icons,stage,task(c)[2],k==='filter'?id:0),'build');break}
 case 'lockedSpecies':dialog(defs[names[id]].name,'<p>Reach chapter '+defs[names[id]].stage+' to grow this organism.</p>'+btn('filter','Back to locked organisms',7,true));break
 case 'select':pick(names[id]);break
 case 'visit':arrive(id);break
 case 'attack':
  if(attack(c,c.at,id)){resumeView();say('strike',true);flourish(580);message('White cells deployed · '+regions[c.at]);save()}
  else dialog('Still charging','<p>Connect sugar and enzyme. Wait for full charge and cooldown. Only one order per region and two globally.</p>'+btn('atlas','Atlas'));break
 case 'atlas':{
  let [w,m]=stock(c).map(num),feed=weather(c)
  dialog('Regional atlas','<header>Chapter '+stage+' · '+chapters[stage-1]+'   /   '+c.points+' spare adaptations</header>'+
   '<div class="districts">'+regions.slice(0,4).map((name,i)=>{
    let z=i<c.stage?c.zones[i]:null,beacon=z?.nodes.find(n=>n.kind==='beacon')
    return '<section><button '+(!z?'disabled':'')+' class="district" style="background-image:linear-gradient(0deg,#260f2dfc 4%,#20102799 56%,transparent),'+landscape(i)+'" data-cmd="visit" data-id="'+i+'"><small>'+(z?(c.at===i?'YOU ARE HERE':'TRAVEL'):'CHAPTER '+(i+1))+'</small><b>'+name+'</b>'+
    (z?'<span>'+health(z)+'% recovery · '+r(z.nodes.filter(n=>defs[n.kind].yield).reduce((x,n)=>Math.max(x,n.vitality),0))+' peak vitality<br>'+r(z.hydration)+' water · '+r(z.pressure)+' pressure'+(i>=2?'<br>'+r(z.lining)+' lining · '+r(z.bloom)+' bloom':'')+'</span>':'')+'</button>'+
     '</section>'
   }).join('')+'</div>'+
   '<p>'+forecastText()+' · '+fmt(feed.food)+' food/s · '+fmt(feed.water)+' water/s per district</p><p>'+(effects[c.trial!==null?feed.id:c.event.mode==='quiet'?'normal':c.event.id]||'Gary’s resting.')+'</p><p>'+briefs[stage-1]+'</p>'+(c.result==='win'?btn('legacy','Night shift',0,true):'')+btn('vitals','Tissue monitor',0,!!critical(state))+btn('frontier','Beyond the villi'+(mobile?'':' · '+keyName('KeyY')),0,true)+btn('host','Living biome',0,true)+btn('survey','Fieldwork')+btn('plans','Field plans',0,true)+btn('scope','Live microscope')+btn('requests','Gary’s requests')+btn('flow','Production')+(stage>=4?btn('targets','Immune targets'):'')+
   (stage>=5?'<header>'+w+' water · '+m+' rations · '+guilds(c).filter(Boolean).length+'/3 guilds · '+(c.trial!==null?r(mean(c))+'% mean':c.phase)+'</header>':'')+
   (c.result?btn('report','Dinner results',0,true):stage===6&&c.trial===null?btn('prepare','Prepare for dinner',0,true):'')+btn('close','Resume'),'atlas');break}
 case 'prepare':
  dialog('Dinner service','<header>30 seconds to prepare · 6 minutes to survive</header><p>Keep Gary fed through dinner, sleep, a dry spell and the morning. Each phase lasts 90 seconds. Connect reserve outputs to consumers and set release policies.</p><p>'+briefs[5]+'</p><p>We’ll save your factory here for retries.</p>'+btn('begin','Ring the dinner bell',0,true)+btn('atlas','Check readiness'));break
 case 'begin':if(!ready(c)){dialog('Restore readiness','<p>'+briefs[4]+'</p>'+btn('atlas','Atlas'));break}checkpoint=JSON.stringify(c);begin(c);speed=1;resumeView();save();break
 case 'repair':c.result='';c.failed=[];resumeView();save();break
 case 'retry':
  if(checkpoint){
   let attempts=c.attempts,history=c.history,seen=c.seen
   book=JSON.parse(checkpoint);Object.assign(book,{attempts,history,seen})
   arrive(book.at);if(k==='retry')action('begin')
  }break
 case 'report':{
  const won=c.result==='win'
  dialog(won?'Gut Feeling':'Dinner review','<header>'+(won?'Biome restored · Tiny Worlds':'Gary needs another go')+'</header><p>'+ (won?'Gary finishes breakfast and heads out. The dog gets an apology.':c.failed.join(' '))+'</p><strong>'+r(mean(c))+'% final mean · '+c.attempts+' attempts · '+c.zones.reduce((a,z)=>a+z.nodes.length,0)+' organisms · '+c.buffered+' events buffered · '+c.interventions+' interventions · '+(c.medals?.length||0)+' requests for Gary</strong>'+
   (won?btn('legacy','Night shift',0,true)+'<p>Created for Jamference 6 · Design by Aaron Annuscheit · Built with Three.js · Autonomic nervous system</p>'+btn('mastery','Host mastery',0,true)+btn('replay','Replay the four districts')+btn('close','Keep building',0,true):btn('repair','Keep current factory and rebuild',0,true)+btn('retry','Retry checkpoint'))+btn('atlas','Regional atlas'));break}
 default:return false
 }
 return true
}
function refresh(){
 for(let a of nodes.values())dispose(a.g)
 for(let a of lines.values())dispose(a.g)
 nodes.clear();lines.clear();choose('gather',false);sync();save()
}
function replaceZone(z){
 if(book.trial!==null)book.interventions++
 book.zones[book.at]=state=z;selection=[];refresh();resumeView();flourish();message('Network grown · '+Math.floor(z.bio)+' biomass left')
}
function forecastText(){
 let e=book.event
 const e2=ecosystem(book)
 if(e2.run)return hazards[e2.run.hazard][0]+' · '+Math.ceil(60-e2.run.time%60)+'s · '+Math.floor(e2.run.good)+'/180 stable'
 if(book.trial!==null)return 'Dinner test · '+book.phase+' · '+Math.ceil(book.trial<0?-book.trial:360-book.trial)+' s'
 if(e.mode==='quiet')return 'Gary’s resting · '+num(state.supply?.food)+' food/s'
 return events[e.id][0]+(e.id==='pulse'?' · centre lines ½ speed':'')+' · '+(e.mode==='forecast'?'in ':e.mode+' ')+Math.ceil(e.left)+' s'
}
function starterDrain(){
 const d=state.nodes[1]
 if(!state.links.some(l=>l.from===d.id&&l.to===state.nodes[2].id&&l.key==='sugar'))return
 try{return layout(state,0,player)}catch{return}
}
function inspect(n){
 let d=defs[n.kind],id=n.id,k=n.kind
 const button=(cmd,label)=>btn(cmd,label,id)
 let links=state.links.filter(l=>l.from===id||l.to===id)
 const l=lesson(book)
 let help=''
 if(l?.a===n&&l.step===5){
  const rows=traceOutputs(state,n),missing=rows.some(r=>!r.destination)
  help='<section class="shiftNote"><b>First shift · Follow the food</b><p>One full output can stop digestion. Here’s where the food goes.</p>'+
   rows.map(r=>'<div>'+r.key+' → '+(r.destination?indexName(r.destination):'No outlet')+'</div>').join('')+
   '<p id="shiftTip" role="status">'+(missing?'Which nutrient needs an outlet?':'All four have outlets. Check the flow next.')+'</p>'+
   (missing?rows.map(({key},i)=>btn('diagnose',key,i)).join(''):btn('diagnose','Continue',0,true))+'</section>'
  say('scope')
 }else if(l?.a===n&&l.step===11){
  const drain=starterDrain()
  const moved=traceOutputs(state,n).filter(r=>r.moved).map(r=>r.key)
  help='<section class="shiftNote"><b>First shift · Check the outputs</b><p>'+(moved.length?'Flow recorded for '+moved.join(', ')+'. ':'Resume to let food move. ')+(drain?'Sugar can back up. Split the excess to tissue.':'Check any full buffer and its outlet.')+'</p>'+
   (drain&&drain.s.bio>=0?btn('finishOverflow','Split sugar & finish · '+drain.price+' biomass',0,true):'')+btn('finishShift',practice?'Finish practice':drain?'Finish without splitting':'Finish first shift',0,!drain)+'</section>'
 }
 let aa=help+'<div class="portrait"><img src="'+icons[k]+'"><div><b>'+status(n)+'</b><br>'+num(n.integrity)+'% integrity · '+fmt(n.rate)+'/s<br>'+d.recipe+'</div></div>'
 if(d.yield)aa+=button('lab','Strains · '+(n.traits?.map(g=>genes[g][0]).join(' + ')||'Culture a trait'))
 if(d.storage||links.length)aa+=btn('cargo','Regional freight & raised lines')
 if(d.yield||d.defence)aa+='<p>Vitality '+num(n.vitality)+' · Population '+num(n.pop)+' · '+Math.round(100*n.feed)+'% fed · '+Math.round(n.suit*100)+'% suitability</p>'
 aa+='<p>In · '+(inputs(n).join(', ')||'—')+'<br>Out · '+(outputs(n).join(', ')||'—')+'</p><strong>'+buffers(n)+'</strong>'
 if(n.inv.food>0)aa+='<p>Food mix · '+n.food.map((x,i)=>Math.round(100*x/n.inv.food)+'% '+['sugar','amino','lipid','fibre'][i]).join(' · ')+'</p>'
 if(n.blocked>=5||n.integrity<20){
  const path=diagnose(state,n),end=path.chain.at(-1)
  aa+='<p class="diagnosis">'+path.chain.map(i=>indexName(get(state,i))).join(' → ')+'<br>'+path.cause+'</p>'+(end!==n.id?btn('inspect','Inspect '+indexName(get(state,end)),end):'')
 }
 if(k==='collector')aa+='<p>Spilled to waste · '+num(state.spilled)+'</p>'
 if(k==='beacon')aa+=button('targets','Immune targets · '+num(n.charge)+'% · '+Math.ceil(Math.max(0,n.cool-state.time))+'s cooldown')
 if(d.storage)aa+=button('reserve','Hold '+n.reserve+' · increase by 5 or wrap to zero')+((k==='vault'||book.mods.includes(11))?button('auto','Release on sleep or dry · '+(n.auto?'On':'Off')):'')
 if(k==='splitter')aa+=button('ratio','First branch '+Math.round(100*n.ratio)+'% · adjust 10%')+button('spill','Reroute overflow · '+(n.spill?'On':'Off'))
 if(k==='valve')aa+='<p>'+ (n.reason||'Manual')+' · '+fmt(n.effective??n.limit)+'/s</p>'+button('limit','Manual rate '+n.limit+' · adjust 0.5/s')+button('threshold','Minimum buffer '+(n.threshold||0)+' · adjust 2')+button('manual',n.manual?'Resume control':'Override regulator')
 if(d.controls)aa+=button('rules','Neural rules · '+n.rules.length+'/'+d.controls)
 if(d.yield&&book.stage>=5)aa+=button('diet',n.mixedFirst?'Prefer mixed · switch':'Prefer primary · switch')
 if(d.select&&!links.length&&!resources.some(k=>n.inv[k]>.000001))aa+=button('type','Change resource · '+n.key)
 if(n.integrity<100)aa+=button('fix','Repair 30 integrity · 2 biomass')
 if(!d.controls)aa+=btn('connect','Connect a line',id,true)
 aa+=links.map(l=>btn('unlink','Unlink '+l.key+' '+(l.from===id?'→ ':'← ')+indexName(get(state,l.to===id?l.from:l.to))+' · '+(l.rate>.001?fmt(l.rate)+'/s':membraneState(state,get(state,l.from),get(state,l.to),l))+' · +'+l.paid,l.id)).join('')
 aa+=button('focus','Look at organism')+button('pin',pin===id?'Unpin':'Pin readout')+button('toggle',n.paused?'Resume production':'Pause production')
 if(state.stash.length)aa+=button('stash','Recover compatible local supplies')
 if(!n.base)aa+=button('remove','Reclaim '+n.paid+' biomass')
 dialog(indexName(n),aa+btn('scope','Live microscope')+btn('flow','← Production'),'detail')
}
let selecting='',editing=0
function pick(kind,id=0){
 selecting=kind;editing=id
 if(defs[kind].select){
  dialog(title(kind),'<p>Choose the single resource for this organism.</p><div class="cards">'+defs[kind].select.map(k=>btn('key',k,resources.indexOf(k))).join('')+'</div>','build')
 }else{choose(kind);resumeView()}
}
function targets(){
 let z=state
 dialog('Immune orders','<header>'+regions[book.at]+' · '+num(z.bloom)+' bloom</header><p>Orders take 4 seconds to arrive. A full beacon removes up to 30 strength in 15 seconds. Emergency support removes 15 after 20 seconds above 75 bloom without a working beacon.</p>'+
 z.nodes.filter(n=>n.kind==='beacon').map(n=>'<strong>'+num(n.charge)+'% charge · '+Math.ceil(Math.max(0,n.cool-z.time))+' s cooldown</strong><br>').join('')+
 (z.order?'<p>Target '+z.order.id+' · ETA '+num(z.order.eta)+'s · '+num(z.order.left)+'s remaining</p>':'')+
 (z.patches.map(p=>btn('attack',p.kind+' '+p.id+' · '+num(p.strength)+' strength · '+num(p.x)+', '+num(p.z)+(p.coat?' · coated':''),p.id)).join('')||'<p>No active patches.</p>')+btn('atlas','Atlas'))
}
function rules(n){
 const valves=state.nodes.filter(v=>v.kind==='valve')
 const sensors=state.nodes.flatMap(v=>[...new Set([...inputs(v),...outputs(v)])].map(k=>'<option value="'+v.id+' '+k+'">'+indexName(v)+' · '+k+' ('+num(v.inv[k])+')</option>'))
 const fields='<label>Observe <select id="sensor">'+sensors.join('')+'</select></label><label>When <select id="compare"><option>below</option><option>above</option></select> <input id="level" type="number" min="0" max="125" value="8"></label><label>Control <select id="valve">'+valves.map(v=>'<option value="'+v.id+'">'+indexName(v)+' · '+v.key+'</option>').join('')+'</select></label><label>Set rate <select id="setrate">'+[0,.5,1,1.5,2].map(x=>'<option>'+x+'</option>').join('')+'</select> /s</label>'+(n.kind==='adaptive'?'<label>Also trigger during <select id="eventname">'+Object.keys(events).map(k=>'<option value="'+k+'">'+events[k][0]+'</option>').join('')+'</select></label>':'')
 dialog('Neural rules','<p>When the condition ends the manual rate returns. Allow 5 units of hysteresis and 3 seconds between changes. Manual override comes first.</p>'+
 (valves.length?btn('backup','Preset · Open first valve for a low receiving buffer',n.id):'')+
 n.rules.map((r,i)=>btn('unrule','Remove · '+indexName(get(state,r.valve))+' · '+r.key+(r.above?' > ':' < ')+r.threshold+' → '+r.rate+'/s · '+(get(state,r.valve).reason||'pending'),n.id*10+i)).join('')+
 (valves.length?'<div class="rule">'+fields+'</div>'+btn('setrule','Apply rule',n.id,true):'<p>Build a valve here first.</p>')+btn('inspect','Back',n.id))
}
function field(){
 let list=plans.map(([name,stage,i,desc],j)=>{
  if(stage>book.stage)return ''
  return '<button class="row" data-cmd="'+(i===book.at?'previewplan':'visit')+'" data-id="'+(i===book.at?j:i)+'"><span><b>'+name+'</b><small>'+desc+'</small></span><em>'+(i===book.at?'Review':regions[i])+'</em></button>'
 }).join('')
 const custom=book.stage<3?'':btn('selection','Capture custom blueprint · '+selection.length+'/8')+book.plans.map((p,i)=>btn('stamp','Stamp '+p.name,i)).join('')
 dialog('Field plans','<p>Optional layouts use normal construction costs. Review the cost before growing. Plans need free ports and space.</p>'+list+custom+btn('build','Catalogue'),'build')
}
function manage(k,id,n){
 const c=book,z=state
 switch(k){
 case 'main':if(save())location.reload();else dialog('Unsaved progress','<p>'+saveError+'</p>'+btn('recover','Download current progress',0,true)+btn('close','Resume'));break
 case 'credits':dialog('Gut Feeling','<p>Design by Aaron Annuscheit · Tiny Worlds · Three.js · Narration by John via ElevenLabs · Procedural organic models and generated panoramas.</p><p>A stylised fictional digestive ecosystem.</p>'+btn('close','Back'));break
 case 'bindings':remapping='';dialog('Keyboard bindings','<p>Select an action and press a key. Shared keys swap.</p>'+Object.keys(actions).map((a,i)=>btn('bind',actions[a]+' · '+(Object.keys(preferences.bindings||{}).find(k=>mapped(k)===a)||a),i)).join('')+btn('defaults','Restore defaults')+btn('controls','Back'));break
 case 'bind':remapping=Object.keys(actions)[id];dialog('Press a key','<p>'+actions[remapping]+' · A–Y, Space, Tab or left Alt.</p>'+btn('bindings','Cancel'));break
 case 'defaults':preferences.bindings={};persist();action('bindings');break
 case 'uiscale':preferences.scale=cycle('scale',preferences.scale);persist();scaleUI();action('controls');break
 case 'controls':dialog('Controls & accessibility','<p>Move with '+movementKeys()+' · Mouse to look · '+keyName('KeyE')+' to interact · '+keyName('KeyL')+' for cursor · Esc to pause.<br>Controller · Sticks move and look. A uses, B cancels, X links, Y builds. Start pauses. Use the D-pad and A in menus.</p>'+btn('bindings','Remap keyboard')+btn('uiscale','UI size · '+Math.round((preferences.scale||1)*100)+'%')+btn('invert','Invert Y · '+!!preferences.invert)+btn('still','Disable bob · '+!!preferences.still)+btn('reach','Extended reach · '+!!preferences.reach)+btn('sensitivity','Sensitivity · '+(preferences.sensitivity||1))+btn('full','Toggle fullscreen')+btn('settings','Back'));break
 case 'full':if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.().catch(()=>message('Fullscreen unavailable'));break
 case 'sensitivity':preferences.sensitivity=cycle('sensitivity',preferences.sensitivity);persist();action('controls');break
 case 'invert':case 'still':case 'reach':preferences[k]=!preferences[k];persist();action('controls');break
 case 'targets':targets();break
 case 'plans':field();break
 case 'previewplan':case 'growplan':try{
  const {s,price,wire}=layout(z,id,player,true)
  if(k==='growplan'&&s.bio>=(wire?.price||0)){
   replaceZone(s);save()
   if(wire){
    choose('link',false);src=wire.a
    faceTarget(wire.b)
    message('Finish '+wire.key+' · '+indexName(wire.a)+' → '+indexName(wire.b),6)
    if(id===1)say('forest',false,false,()=>needsForestWater(state))
   }else if(id===5)say('vault')
   break
  }
  dialog(plans[id][0],'<p>'+plans[id][3]+'</p><strong>'+price+' biomass · '+(s.nodes.length-z.nodes.length)+' new · '+s.links.length+' total lines</strong><p>'+s.nodes.slice(z.nodes.length).map(x=>title(x.kind)).join(' · ')+'</p>'+(wire?'<p>Finish the '+wire.key+' line yourself for '+wire.price+' more biomass. '+defs[wire.a.kind].name+' → '+defs[wire.b.kind].name+'.</p>':'')+(s.bio>=(wire?.price||0)?btn('growplan',wire?'Plant and finish the line':'Grow network',id,true):'<p>Gather '+Math.ceil((wire?.price||0)-s.bio)+' more biomass.</p>')+btn('plans','Back'))
 }catch(e){dialog('Layout unavailable','<p>'+e.message+'</p>'+btn('flow','Check network')+btn('plans','Back'))}break
 case 'selection':case 'toggleplan':
  if(k==='toggleplan')selection=selection.includes(id)?selection.filter(x=>x!==id):[...selection,id].slice(0,8)
  dialog('Capture cluster','<p>Select up to eight organisms. Only their internal links and configuration are copied.</p>'+z.nodes.filter(q=>!q.base).map(q=>row(q,'toggleplan',selection.includes(q.id)?'✓ Selected':'Add')).join('')+'<input id="planName" maxlength="28" placeholder="Blueprint name">'+btn('capture','Save blueprint',0,true)+btn('plans','Back'));break
 case 'capture':try{c.plans.push(blueprint(z,selection,$('planName').value.replace(/[^a-zA-Z0-9 _-]/g,'')||'Cluster '+(c.plans.length+1)));selection=[];field()}catch(e){dialog('Cannot capture','<p>'+e.message+'</p>'+btn('selection','Back'))}break
 case 'confirmstamp':if(pendingStamp){replaceZone(pendingStamp);pendingStamp=null}break
 case 'cancelstamp':pendingStamp=null;choose('gather');resumeView();break
 case 'stamp':choose('gather');stampIndex=id;resumeView();message('Click ground to stamp · right click cancels',6);break
 case 'pin':pin=pin===id?0:id;resumeView();break
 case 'strength':if(c.stage>=5)strong=!strong;else{dialog('Reinforcement','<p>Unlock 3 units/s links in chapter 5. Double membrane cost.</p>'+btn('build','Back'));break}action('build');break
 case 'type':pick(n.kind,n.id);break
 case 'key':resource=resources[id];if(editing){let a=get(z,editing);a.key=resource;inspect(a)}else{choose(selecting);resumeView()}break
 case 'rules':rules(n);break
 case 'unrule':{let a=get(z,Math.floor(id/10));a.rules.splice(id%10,1);rules(a);break}
 case 'backup':{
  const v=z.nodes.find(v=>v.kind==='valve'),a=get(z,z.links.find(l=>l.from===v.id)?.to)
  if(a&&program(z,n,{sensor:a.id,key:v.key,valve:v.id,above:false,threshold:5,rate:2,event:'dry'})){v.limit=0;rules(n)}
  else dialog('Connect the valve','<p>Connect a consumer and remove other controllers on this valve first.</p>'+btn('rules','Back',id))
  break}
 case 'setrule':{
  const [a,key]=$('sensor').value.split(' ')
  if(program(z,n,{sensor:+a,key,valve:+$('valve').value,above:$('compare').value==='above',threshold:+$('level').value,rate:+$('setrate').value,event:$('eventname')?.value||'dry'}))rules(n)
  else dialog('Invalid rule','<p>Check the limit, threshold and whether a different regulator owns this valve.</p>'+btn('rules','Back',id))
  break}
 case 'evolve':
  dialog('Neural adaptations',btn('science','Specialist research · '+ecosystem(c).insight+' insight')+
   '<header>'+c.points+' AP available</header><div class="buds">'+upgrades.map(([name,p,stage],i)=>{
    const type=c.mods.includes(i)?'owned':stage>c.stage?'locked':p>c.points?'short':'available'
    const label={owned:'✓ Active',locked:'Chapter '+stage,short:'Need '+(p-c.points)+' more AP',available:p+' AP'}[type]
    return '<button class="row '+type+'" data-cmd="askbuy" data-id="'+i+'" '+(type==='available'?'':'disabled')+'><span><b>'+name+'</b></span><em>'+label+'</em></button>'
   }).join('')+'</div>'+(c.stage===6&&!c.respec?btn('refund','Refund all AP once'):'')+btn('close','Resume'));break
 case 'askbuy':dialog(upgrades[id][0],btn('buy','Spend '+upgrades[id][1]+' AP',id,true)+btn('evolve','Back'));break
 case 'buy':if(buy(c,id)){flourish();say('upgrade')}action('evolve');break
 case 'refund':if(respec(c))action('evolve');else dialog('Cannot refund','<p>Shorten long lines, reduce extra storage and finish any active trial.</p>'+btn('evolve','Back'));break
 case 'fix':case 'limit':case 'threshold':case 'reserve':case 'ratio':case 'manual':case 'diet':case 'spill':case 'auto':case 'stash':
  if(k==='fix'){if(z.bio>=2){z.bio-=2;n.integrity=Math.min(100,n.integrity+30)}else{dialog('Repair','<p>Gather 2 biomass.</p>'+btn('close','Back'));break}}
  else if(k==='limit')n.limit=(n.limit+.5)%2.5
  else if(k==='threshold')n.threshold=((n.threshold||0)+2)%14
  else if(k==='reserve')n.reserve=(n.reserve+5)%(cap(n.key,n)+5)
  else if(k==='ratio')n.ratio=(Math.round(n.ratio*10)+1)%11/10
  else if(k==='diet')n.mixedFirst=!n.mixedFirst
  else if(k==='stash')reclaim(z,n)
  else n[k]=!n[k]
  inspect(n);break
 case 'importfile':{
  let f=document.createElement('input');f.type='file';f.accept='.json'
  f.onchange=async()=>{try{
   if(f.files[0].size>=8388608)throw Error()
   pendingFile=parseSave(await f.files[0].text())
   dialog('Import over slot '+id+' · '+slotPlace(id)+'?','<p>Chapter '+pendingFile.book.stage+' · This replaces any progress in this slot.</p>'+btn('files','Cancel',0,true)+btn('confirmimport','Import campaign',id),'overwrite')
  }catch{dialog('Cannot import','<p>Choose an intact version 7 save under 8 MB. Your saves are unchanged.</p>'+btn('files','Back'))}}
  f.click();break}
 case 'confirmimport':if(pendingFile){listed[id-1].data=pendingFile;pendingFile=null;openFile(id,'loadfile')}break
 case 'exportfile':{
  let a=document.createElement('a')
  a.download='Gut-Feeling-slot-'+id+'.json'
  a.href=URL.createObjectURL(new Blob([listed[id-1].token],{type:'application/json'}))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);break}
 default:return false
 }
 return true
}

function jobText(c){
 if(!c.job)return 'Gary’s requests   ·   '+(c.medals?.length||0)+' / '+requests.length+(mobile||inputDevice==='pad'?'':'   ['+keyName('KeyN')+']')
 let j=c.job,r=requests[j.id]
 return r[0]+'   '+Math.floor(j.work)+'/'+r[5]+'   ·   '+Math.ceil(j.left)+'s'
}
function board(){
 const c=book
 const medals=c.medals||[]
 let html='<header>Autonomic dispatch · '+medals.length+' of '+requests.length+' completed</header><p>Accept one optional request at a time. Only new production counts. Each pays 18 biomass and 1 adaptation point once. Timers pause during dinner. Retry as often as you like.</p>'
 if(c.receipt)html+='<p class="diagnosis">'+requests[c.receipt.id][0]+(c.receipt.ok?' · Delivered. Payment received.':' · Time ran out at '+num(c.receipt.work)+'. You can try again.')+'</p>'
 if(c.job)html+='<strong>'+jobText(c)+'</strong>'+btn('dropjob','Abandon request')
 html+='<div class="jobs">'+requests.map(([name,stage,k,desc,i,goal,time,unit],id)=>{
  let done=medals.includes(id),inProgress=c.job?.id===id,wait=c.stage<stage||i>=0&&!c.zones[i]?.visited
  return '<section class="job '+(done?'done':inProgress?'active':'')+'"><img src="'+icons[k]+'" alt=""><small>'+(regions[i]||'Four core districts')+' · '+time+'s</small><h3>'+name+'</h3><p class="aside">“'+notes[id]+'”</p><p>'+desc+'</p>'+
  (!wait&&!done?'<small>'+requestPace(c,id)+'</small>'+(i===c.at?btn('flow','Check production'):''):'')+
  (done?'<strong>✓ Delivered</strong>':wait?'<small>'+(c.stage<stage?'Chapter '+stage:'Visit district first')+'</small>':inProgress?'<strong>'+num(c.job.work)+' / '+goal+' '+unit+'</strong>':!c.job&&c.trial===null?btn('take','Accept request',id,true):'')+'</section>'
 }).join('')+'</div>'
 dialog('Gary’s requests',html+btn('close','Return to the biome'),'build')
}
