import {slots,saves} from './saves'
import {icon,issue,network,catalogue} from './interface'
import {campaign,step as simulate,travel,regions,skies,chapters,briefs,attack,begin,guilds,mean,stock,task} from './campaign'
import {narrator} from './voice'
import {slime} from './goop'
import {school} from './swarm'
import {optics} from './optics'
import {patrol} from './immune'
let jelly,swim,finish,guards
import {tourPose,atmosphere,burst} from './cinema'
let fly=false,flyTime=0
import {T,bake,ghostMat,clock,heal,sky,group,glow,shade,dispose,v,orb,rand,range,rgb} from './art'
import {machine,biomass,organism,tube} from './life'
import {hand,renderIcons} from './equipment'
import {world} from './world'
import {newGame,defs,goal,health,dist,cap,cost,valid,plant,harvest,get,linkInfo,connect,remove,evolve,status,period,active,connected,tick} from './sim'
import {software} from './soft'
let soft=null,ghost=null,clean=false,pulses={},decorations=[]
const $=id=>document.getElementById(id)
const canvas=$('view'),panel=$('panel')
const mobile=matchMedia('(pointer:coarse)').matches
const stages=['gather','collector','digester','fermenter','colony','vent','link']
const titles={gather:'Bio-scanner',link:'Link'}
const title=kind=>defs[kind]?.name||titles[kind]
let state=newGame(),player={x:0,z:innerWidth<innerHeight?9.48:6.66,y:1.79,yaw:0,pitch:-.04,vy:0}
let render,scene,cam,land,tool,models={},icons={},preview,ringLight,nodes=new Map(),lines=new Map(),buds=[],target,screen={x:0,y:0},pointer={x:0,y:0},lastTime=0,t=0,motion=0,recoil=0,step=0,oldGoal='',lastSave=0,mode='gather',src=null,curHover='',msgTime=0,acc=0,keys={},mouse=null,stick={x:0,y:0},markers=[],wonPending=false,lookLocked=false,zoom=1
let sound=true,context,master
let book=campaign(state),checkpoint=null,speed=1,opening=true,loaded=false,quality=1,ending=0,lastActivity=0
let slot=1,token=null,files,saveError='',listed=[]
const snapshot=()=>({book,player,sound,zoom,checkpoint,quality})
function install(a){
 book=a.book;state=book.zones[book.at];player={...a.player,vy:0,y:1.79}
 checkpoint=a.checkpoint||null;sound=a.sound??true;zoom=a.zoom||1;quality=a.quality??1;loaded=true
}
const voice=narrator(()=>book,()=>sound)
const say=voice.say
const names=Object.keys(defs)
let skyCache={}
async function backdrop(i){
 const pic=skies[i]
 if(!skyCache[pic])skyCache[pic]=new T.TextureLoader().loadAsync(pic+'.png')
 let tex=await skyCache[pic]
 if(book.at!==i)return
 tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping;sky.value=tex;soft?.setSky(tex.image)
}
function save(){
 if(opening)return true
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
 }catch{saveError='Storage unavailable. You can play but progress will be lost.'}
}
function manager(){
 if(!opening&&!save()){dialog('Save unavailable','<p>'+saveError+'</p>'+btn('close','Back'));return}
 try{listed=slots.map(i=>files.read(i))}
 catch{dialog('Save unavailable','<p>Allow local storage in this browser to use save files.</p>'+btn('close','Back'));return}
 let rows=listed.map(({broken,data},j)=>{
  let i=j+1,b=data?.book,here=!opening&&slot===i
  let info=b?(b.result==='win'?'Free build':b.trial!==null?'Dinner test':b.result==='loss'?'Dinner review':'Chapter '+b.stage+' of 6')+' · '+b.zones.reduce((n,z)=>n+z.nodes.length,0)+' organisms':'Start from the Cradle'
  let date=data?.savedAt?new Date(data.savedAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):''
  return '<section class="file '+(here?'current':'')+'"><div class="landscape" style="background-image:url('+skies[b?.at??0]+'.png)"></div><div class="fileinfo"><header>Slot '+i+(here?' · Playing':opening&&loaded&&slot===i?' · Last played':'')+'</header><h3>'+(broken?'Unreadable save':b?regions[b.at]:'Empty slot')+'</h3><small>'+(broken?'Cannot load this file':info)+'</small><small>'+date+'</small></div><div class="filebuttons">'+
  (b?btn(here?'close':'loadfile',here?'Resume':'Continue',i,true):broken?'':btn('newfile','New game',i,true))+
  (b||broken?btn('replace','Start over',i):!opening?btn('copyfile','Copy current',i):'')+'</div></section>'
 }).join('')
 dialog('Save files','<p>Each campaign autosaves in this browser. '+(opening?'Choose a slot to play.':'Copying switches you to the new copy.')+'</p>'+rows+btn('close',opening?'Back to title':'Back to game'),'files')
}
function openFile(i,mode){
 const entry=listed[i-1]
 if(!entry)return
 const fresh=mode==='newfile',copy=mode==='copyfile'
 const data=fresh?{book:campaign(),player:{x:0,y:1.79,z:innerWidth<innerHeight?9.48:6.66,pitch:-.04,yaw:0,vy:0},zoom:1,quality,sound}:copy?snapshot():entry.data
 if(!data)return
 let written
 try{written=files.write(i,data,entry.token)}
 catch{dialog('Couldn’t open slot '+i,'<p>Storage is unavailable or the save has changed. No progress was replaced.</p>'+btn('files','Back to saves'));return}
 voice.stop();clearInput()
 for(let a of nodes.values())dispose(a.g)
 for(let a of lines.values())dispose(a.g)
 nodes.clear();lines.clear()
 slot=i;token=written;install(data);speed=1;ending=0;motion=acc=recoil=0;lastSave=t;oldGoal=''
 $('guide').classList.remove('tucked');$('signals').replaceChildren();markers=[]
 backdrop(book.at).catch(()=>message('Panorama unavailable'));size();sync();soundIcon();choose('gather',false)
 panel.close();enter(fresh,copy);message('Slot '+slot+(copy?' · Copy saved':fresh?' · New campaign':' · Loaded'))
}
function enter(fresh=false,copy=false){
 opening=false;$('start').hidden=true;$('ui').hidden=false;startSound();lastActivity=t
 if(book.result==='loss'){action('report');return}
 if(!copy){if(!fresh&&loaded&&book.seen.intro)say('return',true,true);else{say('intro');say('brief')}}
 save()
}
function size(){
 let w=innerWidth,h=innerHeight
 if(render)render.setPixelRatio(Math.min(devicePixelRatio*quality,3,Math.sqrt(12500000/(w*h))))
 if(render)render.setSize(w,h,false)
 cam.aspect=w/h;cam.fov=Math.max(54,Math.min(84,2*Math.atan(1.075/cam.aspect)*180/Math.PI))/zoom;cam.updateProjectionMatrix();soft?.size()
}
function startSound(){
 if(!sound)return
 try{
 if(!context){
  context=new AudioContext();master=context.createGain();master.gain.value=.22;master.connect(context.destination)
 }
 if(context.state==='suspended')context.resume().catch(()=>{})
 }catch{}
}
function note(f=400,d=.14,g=.2,delay=0,slide=1){
 if(!sound||!context)return
 const o=context.createOscillator(),gain=context.createGain(),a=context.currentTime+delay
 o.type='sine';o.frequency.setValueAtTime(f,a);o.frequency.exponentialRampToValueAtTime(f*slide,a+d)
 gain.gain.setValueAtTime(.0001,a);gain.gain.exponentialRampToValueAtTime(g,a+.016);gain.gain.exponentialRampToValueAtTime(.0001,a+d)
 o.connect(gain);gain.connect(master);o.start(a);o.stop(a+d+.02)
}
let beat=0,nextPulse=0
function score(){
 if(!context||!sound||book.quiet||context.currentTime<nextPulse)return
 const danger=state.bloom>35||state.pressure>40,delay=danger?.43:book.phase==='sleep'?.94:.73
 const root=[130.81,146.83,110,164.81][book.at],i=beat%16
 const notes=[1,1.5,2,2.25,2.5,3,3.75]
 const harmony=[1,.75,.83333,.66667][Math.floor(beat/16)%4]
 if(i%4===0){
  note(74,.202,.19,0,.53);note(64,.176,.125,.202,.63)
  note(root*harmony,delay*4,.071,0,1.005)
  note(root*1.5*harmony,delay*3.7,.036,.164,.995)
 }
 if(i%3===0||danger){
  let f=root*notes[(i+book.at+Math.floor(beat/32))%7]*harmony
  note(f,delay*2.46,.085,0,1.002);note(f*2.006,delay*1.4,.028,.034,.998)
  note(f*1.5,.8,.024,delay*.75)
 }
 if(state.pressure>30)note(140,.34,.14,0,2.64)
 beat++;nextPulse=context.currentTime+delay
}
function flourish(f=330){[1,1.25,1.5,2].forEach((a,i)=>note(a*f,.52,.37,i*.094))}
function sync(){
 if(soft)return
 if(jelly){jelly.root.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.isMesh)o.geometry.dispose()});jelly.root.removeFromParent()}
 jelly=slime(scene,state)
 for(let [id,o] of nodes)if(!get(state,id)){dispose(o.g);nodes.delete(id)}
 for(let n of state.nodes)if(!nodes.has(n.id))nodes.set(n.id,organism(scene,n,models[n.kind]))
 for(let [id,o] of lines)if(!state.links.some(l=>l.id===id)){dispose(o.g);lines.delete(id)}
 for(let l of state.links)if(!lines.has(l.id))lines.set(l.id,tube(scene,get(state,l.from),get(state,l.to),l))
}
function makeBuds(){
 for(let [i,b] of state.buds.entries()){
  let g=group(scene,b.x,0,b.z),art=models.bud.clone();g.add(art)
  shade(g,0,0,1.85,1.68,.91);let light=glow(g,0,.94,.19,0xbbff33,2.24,.41)
  let fx=group(g)
  for(let j=0;j<7;j++)orb(fx,0xdcff71,.48*Math.sin(j*2.4),.66+.137*j,Math.cos(j*2.4)*.48,.032,.036,.031,1,7)
  bake(fx);buds.push((t,s)=>{
   let q=s.buds[i],scale=Math.min(1,.152+Math.max(0,(s.time-q.ready+1))*.9)
   art.scale.set(scale,scale*(1+.044*Math.sin(t*2.2+i)),scale)
   light.visible=fx.visible=q.ready<=s.time
   fx.position.y=Math.sin(i+t*1.72)*.169;fx.rotation.y=t*.7+i;light.material.opacity=.456+.12*Math.cos(t*2+i)
  })
 }
}
function initUI(){
 document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))
 $('next').onclick=e=>{
  e.stopPropagation()
  let k=task(book)[2]
  if(defs[k]||['link','gather'].includes(k))choose(k)
  else action(k==='map'||k==='free'?'atlas':k==='evolve'?'evolve':'flow')
 }
 $('brain').src=icons.brain;$('bioicon').src=icons.bud
 $('slots').innerHTML=stages.map((kind,i)=>'<button class="slot" data-slot="'+kind+'" aria-label="'+title(kind)+'"><span>'+(i===6?'F':i+1)+'</span><img draggable="false" src="'+icons[kind]+'" alt=""><small>'+title(kind)+'</small></button>').join('')
 $('slots').querySelectorAll('button').forEach(b=>{
  b.onclick=()=>choose(b.dataset.slot)
  b.onpointerenter=e=>{if(e.pointerType==='mouse')curHover=b.dataset.slot}
  b.onpointerleave=()=>curHover=''
 })
 document.querySelectorAll('[data-act]').forEach(a=>a.onclick=()=>action(a.dataset.act))
 choose('gather',false);soundIcon()
}
function choose(kind,beep=true){
 src=null;mode=kind;curHover=''
 if(preview)preview.removeFromParent()
 preview=null
 if(!soft&&defs[mode]){
  preview=models[mode].clone();preview.traverse(m=>{if(m.isMesh)m.material=ghostMat});scene.add(preview);preview.visible=false
 }
 for(let b of $('slots').children)b.classList.toggle('selected',b.dataset.slot===kind)
 if(beep){note(390,.142,.25,0,1.42);recoil=.36}
}
function soundIcon(){$('wave').setAttribute('d',sound?'M16.5 8.5q3 3.5 0 7 M19 5.5q6 6.5 0 13':'M16 9l6 6m0-6-6 6')}
function message(str,d=2.6){$('announce').hidden=false;$('announce').textContent=str;msgTime=t+d}
function place2d(q){
 let a=v(q.x,q.y,q.z).project(cam)
 return {x:(.5+.5*a.x)*innerWidth,y:(.5-.5*a.y)*innerHeight,behind:a.z>1||a.z<0}
}
function float(q,label,col='#d9ff99'){
 let p=place2d({x:q.x,y:defs[q.kind]?.height||1.24,z:q.z})
 if(p.behind)return
 let el=document.createElement('div');el.className='float';el.style.cssText='left:'+p.x+'px;top:'+p.y+'px;color:'+col;el.textContent=label
 $('signals').appendChild(el);setTimeout(()=>el.remove(),1700)
}
function marker(i,q,y,label){
 let el=markers[i]
 if(!el){el=document.createElement('div');el.className='marker';markers.push(el);$('signals').appendChild(el)}
 let a=place2d({...q,y})
 el.hidden=a.behind||a.x<15||a.x>innerWidth-15||a.y<27||a.y>innerHeight*.94
 if(el.hidden)return
 for(let j=0;j<i;j++){
   let o=markers[j]
   if(!o.hidden&&Math.abs(parseFloat(o.style.left)-a.x)<126&&Math.abs(parseFloat(o.style.top)-a.y)<55)a.y=parseFloat(o.style.top)+56
 }
 el.onclick=()=>{
  if(state.nodes.includes(q)&&mode==='link'){startSound();linkClick(q)}
  else if(mode==='gather'&&state.buds.includes(q)&&harvest(state,state.buds.indexOf(q))){
   startSound();burst(q,t,'#beff4f');float(q,'+6 biomass');flourish(445);save()
  }
 }
 el.style.left=a.x+'px';el.style.top=a.y+'px'
 if(el.dataset.label!==label){el.dataset.label=label;el.innerHTML=(label?'<span>'+label+'</span>':'')+'<svg width="27" height="23" viewBox="0 0 27 23"><path d="m4 8 9.5 8L23 8" stroke="#fff9d5" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
}
function setText(id,value){
 let q=$(id);if(q.textContent!==String(value))q.textContent=String(value)
}
function hud(){
 let h=health(state);
 setText('location',regions[book.at])
 setText('chapter',book.result==='win'?'Free build':'Chapter '+book.stage+' of 6')
 const count=state.nodes.filter(n=>issue(state,n)).length
 setText('alerts',count?count+' to check':'All clear')
 $('alerts').classList.toggle('warn',!!count)
 setText('weather',state.bloom>35?'Bloom · '+Math.round(state.bloom)+'%':state.pressure>40?'Pressure · '+Math.round(state.pressure)+'%':book.phase==='normal'?chapters[book.stage-1]:book.phase.toUpperCase()+'   ·   '+Math.round(state.hydration)+'% water')
 setText('rate',speed+'×')
 heal.value=h/100
 if(t>=msgTime)$('announce').hidden=true
 setText('pct',h+'%');$('meter').firstElementChild.style.width=h+'%'
 setText('bio',state.bio);setText('pts',state.pts?'Evolve':state.up?'2×':state.pts)
 $('adapt').classList.toggle('ready',!!state.pts)
 let [name,desc,which,sub]=task(book)
 if(name!==oldGoal){
  if(oldGoal&&state.harvests)note(488,.222,.13,0,1.45)
  oldGoal=name
 }
 setText('speaker',name+(sub&&sub.includes('/')?' · '+sub:''))
 let direct=defs[which]||['gather','link'].includes(which)
 $('next').hidden=!!direct&&mode===which
 setText('next',direct?'Select '+title(which):which==='map'||which==='free'?'Open atlas   ↗':which==='evolve'?'Evolve   ↗':'Check production   ↗')
 if(book.stage===1&&which==='link'&&mode==='link'&&src){
  const partner={sugar:['digester','colony'],food:['collector','digester'],gas:['fermenter','vent'],fibre:['digester','fermenter']}[sub]
  if(partner?.includes(src.kind))desc=title(src.kind)+' selected. Tap the '+title(partner.find(k=>k!==src.kind)).toLowerCase()+' or its label.'
 }
 setText('intro',desc)
 let ht=$('toolhint'),kind=curHover||mode
 ht.hidden=!(curHover||mode!=='gather')
 if(!ht.hidden){
  let help=defs[kind]?'<strong>'+title(kind)+' · '+cost(kind)+' biomass</strong><br>'+defs[kind].recipe:kind==='gather'?'Gather buds or inspect an organism':(src?'Link from <strong>'+title(src.kind)+'</strong> · Select the other end':'<strong>Link</strong> · Select two organisms to connect or unlink')
  if(ht.innerHTML!==help)ht.innerHTML=help
 }
 let i=0
 if(which==='gather'&&mode!=='gather')$('intro').textContent='Select the scanner in slot 1 and tap a glowing green bud to gather.'
 if(which==='gather'&&mode==='gather'){
  let opts=state.buds.filter(b=>b.ready<=state.time).sort((a,b)=>dist(a,player)-dist(b,player))
  let visible=opts.find(q=>{let p=place2d({...q,y:1.46});return !p.behind&&p.x>65&&p.x<innerWidth-65&&p.y>100&&p.y<innerHeight-116})
  if(visible)marker(i++,visible,1.42,'Biomass')
  else if(opts.length)$('intro').textContent='Turn towards the glowing green buds. Drag to look around, then tap a bud to gather.'
  else $('intro').textContent='The buds are regrowing. Your colonies also produce biomass when fed.'
 }
 if(mode==='link'){
  for(let n of state.nodes){
   if(n===src)continue
   let q=src&&linkInfo(state,src,n)
   if(q?.error)continue
   if(!src&&which==='link'&&![...defs[n.kind].inputs,...defs[n.kind].outputs].includes(sub))continue
   marker(i++,n,defs[n.kind].height+.18,indexName(n)+(q?.same?' · Unlink':''))
  }
 }
 for(;i<markers.length;i++)markers[i].hidden=true
}
function camera(pose){
 cam.rotation.order='YXZ';cam.rotation.set(pose.pitch,pose.yaw,0,'YXZ')
 cam.position.set(pose.x,pose.y+motion*.096,pose.z);cam.updateMatrixWorld()
}
function frame(now){
 let elapsed=Math.min(.35,(now-lastTime)/1000),dt=Math.min(.125,elapsed);lastTime=now
 if(!panel.open&&!document.hidden){
  t+=dt;clock.value=t;if(!fly&&!opening)move(dt);let pose=fly?tourPose(t-flyTime):opening?{x:.36*Math.sin(t*.19),z:7.65,y:1.64+.13*Math.sin(t*.31),yaw:.158+.04*Math.cos(t*.18),pitch:-.021}:player;camera(pose);if(!opening)acc+=elapsed*speed
  while(acc>=.1){simulate(book,event,signal);acc-=.1;if(panel.open){acc=0;break}}
  for(let a of nodes.values())a.anim(t,state)
  for(let a of lines.values())a.anim(t,state)
  for(let b of buds)b(t,state)
  if(land)land(t,pose,state)
  if(!opening){
   hud();aim();score()
   if(book.stage===1&&state.harvests)say('bud')
   if(state.nodes.some(n=>n.kind==='fermenter'&&n.inv.gas>=3))say('gas')
   if(state.pressure>45)say('pressure')
   if(t-lastActivity>72)say('idle')
   if(ending&&t>=ending){ending=0;cleanView(false);say('encore',true);action('report')}
  }
  if(soft)soft.draw(state,pose,t,recoil,motion,ghost,clean||opening)
  else {
  guards(state,t,pose);jelly.animate(t,pose);swim(t,pose,heal.value);finish(scene,cam,jelly.root);if(!clean&&!opening)tool(render,cam.aspect,t,motion,recoil)
  }
  atmosphere(cam,t,state,pose)
  recoil=Math.max(0,recoil-dt*3.65)
  if(t-lastSave>2){save();lastSave=t}
  if(wonPending){wonPending=false;action('win')}
 }
 requestAnimationFrame(frame)
}
async function boot(){
 restore()
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:true,powerPreference:'high-performance'})
 if(gl)render=new T.WebGLRenderer({canvas,context:gl,antialias:true,alpha:true})
 scene=new T.Scene();cam=new T.PerspectiveCamera(65,1,.044,100)
 await backdrop(book.at)
 if(!gl){soft=await software(canvas,cam,sky.value.image);icons=soft.urls;size()}
 else {
 for(let k of Object.keys(defs))models[k]=machine(k)
 models.bud=biomass();icons=renderIcons(render,models)
 render.autoClear=false;render.setClearColor(0x864152,1);size()
 land=world(scene);tool=hand();swim=school(scene);guards=patrol(scene);finish=optics(render);makeBuds();sync()}
 initUI();bind()
 window.addEventListener('resize',size)
 $('load').hidden=true;$('start').hidden=false;$('play').textContent=loaded?'Continue   ·   '+regions[book.at]:'Enter the biome';$('mascot').src=icons.brain;
 $('play').onclick=()=>enter()
 $('files').onclick=manager
 $('files').textContent='Save files  ·  Slot '+slot
 if(saveError)$('files').textContent=saveError
 requestAnimationFrame(frame)
}
boot().catch(e=>{$('load').innerHTML='<h2>Couldn’t grow the biome</h2><p>'+e.message+'</p><button onclick="location.reload()">Try again</button>';console.error(e)})
function event(kind,n){
 if(kind==='bio'){float(n,'+1');note(523,.16,.056,0,1.26)}
 if(kind==='acid'){burst(n,t,'#f79cff',9);float(n,'+1 acid','#ffe6e1');note(330,.176,.068,0,1.32)}
 if(kind==='point'){flourish(390);message('Adaptation ready · Evolve with the star',4)}
 if(kind==='puff'&&book.stage===1)say('release')
}
function walk(dx,dz){
 let p={x:player.x+dx,z:player.z+dz}
 for(let n of state.nodes){
  let r=defs[n.kind].r+.29,d=dist(p,n)
  if(d<r&&d>.0001){p.x=n.x+(p.x-n.x)*r/d;p.z=n.z+(p.z-n.z)*r/d}
 }
 let k=Math.min(1,11.34/(Math.hypot(p.x,p.z)||1));player.x=p.x*k;player.z=p.z*k
}
function move(dt){
 function held(code){
  if(keys[code]){delete pulses[code];return 1}
  if(pulses[code]){delete pulses[code];return .055/Math.max(.004,dt)}
  return 0
 }
 let x=(held('KeyD')-held('KeyA'))+stick.x,z=(held('KeyW')-held('KeyS'))-stick.y
 let speed=(keys.ShiftLeft||keys.ShiftRight?6.85:3.96)*dt/Math.max(1,Math.hypot(x,z))
 player.yaw+=dt*1.8*(held("ArrowLeft")-held("ArrowRight"))
 player.pitch=T.MathUtils.clamp(player.pitch+dt*1.32*(held("ArrowUp")-held("ArrowDown")),-1.14,.83)
 if(x||z){
  let c=Math.cos(player.yaw),s=Math.sin(player.yaw)
  for(let j=0;j<3;j++)walk((x*c-z*s)*speed/3,(-z*c-x*s)*speed/3)
  step+=speed*2.57;motion=Math.sin(step)*.26
 }else motion*=Math.exp(-dt*10)
 player.vy-=15*dt;player.y+=player.vy*dt
 if(player.y<1.79){player.y=1.79;player.vy=0}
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
 let best=Infinity,bud=-1,node=null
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
 if(mode!=='link')state.buds.forEach((b,i)=>{if(b.ready<=state.time&&test(b,.641,1.45)){bud=i;node=null}})
 return {p,node,bud}
}
function aim(){
 const pos=lookLocked?{x:0,y:0}:pointer
 const x=innerWidth*(1+pos.x)*.5,y=innerHeight*(1-pos.y)*.5
 let {p,node,bud}=target=hit(pos),el=$('tip'),info=''
 $('aim').style.left=x+'px';$('aim').style.top=y+'px'
 $('aim').hidden=!!curHover
 ghost=null
 if(defs[mode]){
  let error=valid(state,mode,p,player)
  if(p&&Math.hypot(p.x,p.z)<13){
   ghost={p,kind:mode,error}
   if(preview){preview.visible=true;preview.position.copy(p);ghostMat.uniforms.color.value.copy(rgb(error?0xff5368:0x65ffb3))}
  }else if(preview)preview.visible=false
  if(error)info=error
  if(bud!==-1&&state.bio<cost(mode))info='Harvest · +6 biomass'
 }else if(node){
  if(mode==='link'){
   let q=src&&linkInfo(state,src,node)
   info=!src?'Select '+title(node.kind):src===node?'Select another organism':q.error||((q.same?'Remove ':'Connect ')+q.key+' line')
  }else info='<strong>'+title(node.kind)+'</strong> · '+status(node)+'<br>Click to inspect'
 }else if(bud!==-1)info='<strong>Gather</strong> · +6 biomass'
 el.hidden=!info||curHover!==''||mobile||(!pos.x&&!pos.y&&!lookLocked&&mode==='gather')
 if(!el.hidden){
  if(el.innerHTML!==info)el.innerHTML=info;el.style.left=Math.min(innerWidth-134,Math.max(134,x))+'px'
  el.style.top=(y>innerHeight-242?y-84:y+27)+'px'
 }
}
function interact(pt){
 lastActivity=t
 if(panel.open)return
 const {node,p,bud}=hit(pt)
 recoil=1
 if(bud>=0&&(mode==='gather'||state.bio<cost(mode))){
  if(harvest(state,bud)){burst(state.buds[bud],t,'#beff4f');float(state.buds[bud],'+6 biomass');flourish(445);save()}
  return
 }
 if(defs[mode]){
  let issue=valid(state,mode,p,player)
  if(issue){if(state.bio<cost(mode))say('poor');message(issue);note(190,.139,.23,0,.61);return}
  let n=plant(state,mode,p,player)
  if(!n)return
  say(n.kind);burst(n,t,'#ffb780',51);sync();flourish(254);choose('link',false);src=n;save()
  message(title(n.kind)+' planted · Pick its partner',2.1)
  return
 }
 if(mode==='link'){
  if(!node){message('Select an organism at either end of the line');return}
  linkClick(node);return
 }
 if(node)inspect(node)
 else message('Select a glowing green bud or inspect an organism')
}
function linkClick(node){
 if(!src||src===node){src=src===node?null:node;note(527,.27,.34,0,1.2);return}
 let q=linkInfo(state,src,node)
 if(q.error){note(206,.23,.38,0,.85);message(q.error);return}
 if(q.same){action('unlink',q.same.id);return}
 burst(src,t,'#52fff9');burst(node,t,'#ffcf69');connect(state,src,node);sync();choose('gather',false);save();flourish(348)
 say('link');message('Connected · '+q.key+' line')
}
function clearInput(){
 keys={};pulses={};mouse=null;stick={x:0,y:0};$('stick').firstElementChild.style.transform=''
}
function tour(){
 if(!ending&&!fly)say('tour')
 if(fly){cleanView(false);return}
 cleanView(true);fly=true;flyTime=t;motion=0
 document.body.classList.add('tour')
 $('restore').textContent='Exit tour'
}
function cleanView(toggle){
 const skip=ending&&book.result==='win'
 fly=false;ending=0;document.body.classList.remove('tour');$('restore').textContent='Show interface'

 clean=toggle;choose('gather',false);$('ui').hidden=toggle
 $('restore').hidden=!toggle
 if(skip)action('report')
}
function bind(){
 $("guide").onclick=()=> $("guide").classList.toggle("tucked")
 $('restore').onclick=()=>cleanView(false)
 const coords=e=>({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight})
 window.addEventListener('pagehide',save)
 window.addEventListener('blur',clearInput)
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();save()}})
 document.addEventListener('pointerlockchange',()=>{lookLocked=document.pointerLockElement===canvas;pointer={x:0,y:0};mouse=null})
 window.addEventListener('pointerdown',startSound)
 canvas.addEventListener('contextmenu',e=>e.preventDefault())
 canvas.addEventListener('pointerdown',e=>{
  if(fly){cleanView(false);return}
  if(e.button===2){choose('gather');return}
  if(e.button!==0||panel.open)return
  mouse={x:e.clientX,y:e.clientY,id:e.pointerId,drag:false}
  if(!lookLocked){pointer=coords(e);canvas.setPointerCapture(e.pointerId)}
 })
 canvas.addEventListener('pointermove',e=>{
  if(panel.open)return
  if(lookLocked){look(e.movementX,e.movementY);return}
  if(!mouse){if(e.pointerType==='mouse')pointer=coords(e);return}
  if(mouse.id!==e.pointerId)return
  let dx=e.clientX-mouse.x,dy=e.clientY-mouse.y
  if(!mouse.drag&&Math.hypot(dx,dy)<4)return
  mouse.drag=true;mouse.x=e.clientX;mouse.y=e.clientY;look(dx,dy);pointer={x:0,y:0}
 })
 function look(dx,dy){let k=mobile?.0048:.00375;player.yaw-=dx*k;player.pitch=T.MathUtils.clamp(player.pitch-dy*k,-1.14,.83)}
 canvas.addEventListener('pointerup',e=>{
  if(!mouse||e.pointerId!==mouse.id)return
  if(!mouse.drag&&!clean)interact(lookLocked?{x:0,y:0}:coords(e))
  mouse=null;if(e.pointerType==='touch')pointer={x:0,y:0}
 })
 canvas.addEventListener('pointercancel',()=>mouse=null)
 canvas.addEventListener('pointerleave',()=>{pointer={x:0,y:0}})
 let lastWheel=-1
 canvas.addEventListener('wheel',e=>{if(t-lastWheel>.182&&!panel.open&&!clean){lastWheel=t;choose(stages[(stages.indexOf(mode)+Math.sign(e.deltaY)+7)%7])}},{passive:true})
 const pad=$('stick')
 function joystick(e){
  let a=pad.getBoundingClientRect(),x=e.clientX-a.left-a.width/2,y=e.clientY-a.top-a.height/2,k=Math.max(28,Math.hypot(x,y))
  stick={x:x/k,y:y/k};pad.firstElementChild.style.transform='translate('+stick.x*25+'px,'+stick.y*25+'px)'
 }
 pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);joystick(e)}
 pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))joystick(e)}
 pad.onpointerup=pad.onpointercancel=()=>{stick={x:0,y:0};pad.firstElementChild.style.transform=''}
 window.addEventListener('keydown',e=>{
  if(opening){if(!panel.open&&e.code==='Enter'&&document.activeElement!==$('files')){e.preventDefault();$('play').click()}return}
  lastActivity=t
  if(panel.open){
   let page={Tab:'flow',KeyB:'build',KeyR:'atlas',KeyJ:'journal'}[e.code]
   if(page&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&(e.code!=='Tab'||panel.dataset.menu==='flow')){e.preventDefault();if(panel.dataset.menu===page)panel.close();else action(page)}
   return
  }
  if(e.ctrlKey||e.metaKey||e.altKey)return
  if(['Space','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Tab','Escape'].includes(e.code))e.preventDefault()
  if(e.repeat)return
  startSound();keys[e.code]=true;pulses[e.code]=true
  if(e.code==='KeyV'){tour();return}
  if(clean&&!['KeyH','KeyP','Escape','KeyM','Space','KeyL'].includes(e.code))return
  if(/^Digit[1-7]$/.test(e.code))choose(stages[Number(e.code.slice(-1))-1])
  switch(e.code){
   case 'KeyR':action('atlas');break
   case 'KeyB':action('build');break
   case 'KeyJ':action('journal');break
   case 'KeyT':action('speed');break
   case 'KeyH':cleanView(!clean);break
   case 'KeyE':interact({x:0,y:0});break
   case 'KeyF':choose(mode==='link'?'gather':'link');break
   case 'KeyU':action('evolve');break
   case 'KeyM':action('sound');break
   case 'Tab':action('flow');break
   case 'Space':if(player.y<1.8){player.vy=5.42;say('jump')};break
   case 'KeyL':action('lock');break
   case 'KeyX':if(target?.node&&!target.node.base)action('remove',target.node.id);break
   case 'Escape':case 'KeyP':action('pause');break
  }
 })
 window.addEventListener('keyup',e=>delete keys[e.code])
 panel.addEventListener('click',e=>{
  let b=e.target.closest('button');if(b)action(b.dataset.cmd,Number(b.dataset.id))
  else if(e.target===panel){let r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)panel.close()}
 })
 panel.onclose=()=>{clearInput();pointer={x:0,y:0};save()}
}
const btn=(cmd,label,id=0,primary=false)=>'<button class="btn '+(primary?'primary':'')+'" data-cmd="'+cmd+'" data-id="'+id+'">'+label+'</button>'
function dialog(head,body,key=''){
 clearInput();curHover='';if(lookLocked)document.exitPointerLock()
 panel.dataset.menu=key
 panel.innerHTML='<button class="close" aria-label="Close" data-cmd="close">×</button><h2>'+head+'</h2>'+body
 if(!panel.open)panel.showModal()
 if(key==='flow'){
  for(let el of panel.querySelectorAll('[data-cmd="inspect"]')){
   const match=panel.querySelectorAll('[data-id="'+el.dataset.id+'"][data-cmd="inspect"]')
   el.onmouseenter=()=>match.forEach(q=>q.classList.add('lit'))
   el.onmouseleave=()=>match.forEach(q=>q.classList.remove('lit'))
  }
 }
 panel.scrollTop=0
}
const buffers=n=>[...defs[n.kind].inputs,...defs[n.kind].outputs].map(k=>k+' '+n.inv[k]+'/'+(n.kind==='vault'?40:cap(k))).join(' · ')
const indexName=n=>{let all=state.nodes.filter(q=>q.kind===n.kind);return title(n.kind)+(all.length>1?' '+(all.indexOf(n)+1):'')}
function row(n,cmd='inspect',meta=''){
 return '<button class="row" data-cmd="'+cmd+'" data-id="'+n.id+'"><img alt="" src="'+icons[n.kind]+'"><span><b>'+indexName(n)+'</b><small>'+buffers(n)+'</small></span><em>'+(meta||status(n))+'</em></button>'
}
function inspect(n){
 let links=state.links.filter(l=>l.from===n.id||l.to===n.id)
 let aa='<header>'+n.made+' batches</header><p>'+defs[n.kind].recipe+' One batch every '+period(state,n).toFixed(2)+' s.</p><strong>'+buffers(n)+'</strong>'
 aa+=links.map(l=>btn('unlink','Unlink '+l.key+' · '+indexName(get(state,l.to===n.id?l.from:l.to)),l.id)).join('')
 aa+=btn('connect','Connect to another organism',n.id,true)+btn('focus','Look at '+indexName(n),n.id)
 if(n.kind==='vault')aa+=btn('regulate',n.manual?'Release off · Enable automatic supply':'Auto supply · Hold reserves',n.id)
 if(n.kind==='beacon'&&state.index>=2)aa+=btn('attack','Dispatch · '+n.made+' / 4',book.at)
 aa+=btn('toggle',n.paused?'Resume production':'Pause production',n.id)
 if(!n.boost&&!['vault','pump','collector'].includes(n.kind)&&book.points)aa+=btn('boost','Boost speed 50% · 1 adaptation',n.id)
 if(!n.base)aa+=btn('remove','Reclaim '+cost(n.kind)+' biomass',n.id)
 dialog(indexName(n),'<div class="portrait"><img src="'+icons[n.kind]+'"><b>'+(issue(state,n)||status(n))+'</b></div>'+aa+btn('flow','← Production'),'detail')
}
function action(key,id){
 let n=get(state,id),[name,desc]=task(book)
 if(extra(key,id,n))return
 switch(key){
 case 'files':manager();return
 case 'loadfile':case 'newfile':case 'copyfile':openFile(id,key);return
 case 'replace':dialog('Replace slot '+id+'?','<p>This permanently replaces the campaign and its dinner checkpoint in slot '+id+'. Your other saves will stay intact.</p>'+btn('files','Keep this save',0,true)+btn('newfile','Replace slot '+id+' and start over',id));return
 case 'sound':sound=!sound;if(!sound)voice.stop();soundIcon();if(sound){startSound();note(484,.19,.29)}save();return
 case 'lock':
  panel.close()
  if(lookLocked){document.exitPointerLock();return}
  try{if(!canvas.requestPointerLock)throw Error();canvas.requestPointerLock()?.catch(()=>message('Mouse capture unavailable. Drag to look.'))}catch{message('Drag to look around')}
  return
 case 'close':panel.close();return
 case 'tour':panel.close();tour();return
 case 'clean':panel.close();cleanView(true);return
 case 'pause':
  if(clean)cleanView(false)
  dialog('Gut Feeling','<header>Game paused · Slot '+slot+'</header><p>'+name+'. '+desc+'</p><div class="about"><span>WASD · Move</span><span>Drag · Look</span><span>Shift · Run</span><span>Space · Jump</span><span>1–6 · Choose tool</span><span>F · Link</span><span>Click · Use tool</span><span>E · Use at centre</span><span>Right click · Cancel</span><span>Tab · Production</span><span>L · Capture mouse</span><span>U · Evolve</span></div>'+btn('close','Resume',0,true)+btn('files','Save files · Slot '+slot)+btn('atlas','Regional atlas · R')+btn('build','Grow organisms · B')+btn('journal','Narrator & captions · J')+btn('settings','Display & sound')+btn('flow','Production network')+btn('tour','Cinematic tour · V')+btn('clean','Hide interface · H')+btn('home','Return to starting view')+'<p>Progress saves in this browser. A tiny, fictional ecosystem.</p>');return
 case 'home':
  player.x=0;player.z=innerWidth<innerHeight?9.48:6.66;player.yaw=0;player.pitch=-.04;player.y=1.79;player.vy=0;walk(0,.001);panel.close();return
 case 'inspect':inspect(n);return
 case 'focus':
  player.yaw=Math.atan2(player.x-n.x,player.z-n.z);player.pitch=Math.atan2(defs[n.kind].height*.5-player.y,dist(player,n));panel.close();return
 case 'flow':
  dialog('Production','<header>'+regions[book.at]+' · '+state.nodes.length+(state.nodes.length===1?' organism':' organisms')+' · '+state.links.length+(state.links.length===1?' link':' links')+' · Simulation paused</header><p>Select an organism to manage its connections. Amber marks lines to check.</p>'+network(state,icons,indexName)+'<div class="foot">'+btn('evolve',state.up?'Twin digestion active':'Adaptation',0,!!state.pts)+btn('build','Grow organisms')+btn('close','Resume',0,true)+'</div>','flow');return
 case 'connect':
  choose('link');src=n
  dialog('Link '+indexName(n),'<p>Choose a partner or select one in the biome.</p>'+state.nodes.filter(q=>{let p=linkInfo(state,n,q);return !p.same&&!p.error}).map(q=>row(q,'to',linkInfo(state,n,q).key)).join('')+btn('close','Pick in the biome',0,true));return
 case 'to':panel.close();linkClick(n);return
 case 'unlink':{
  let l=state.links.find(l=>l.id===id)
  dialog('Unlink '+l.key+'?','<p>This will stop the flow between '+indexName(get(state,l.from))+' and '+indexName(get(state,l.to))+'. You can reconnect them at any time.</p>'+btn('disconnect','Unlink',id,true)+btn('close','Cancel'));return}
 case 'disconnect':say('cut');state.links=state.links.filter(l=>l.id!==id);panel.close();sync();choose('gather');message('Membrane removed');save();return
 case 'remove':dialog('Reclaim '+indexName(n)+'?','<p>All its links and stored contents will be lost. You’ll recover '+cost(n.kind)+' biomass.</p>'+btn('reclaim','Reclaim',id,true)+btn('close','Cancel'));return
 case 'reclaim':say('remove');remove(state,n);sync();choose('gather');panel.close();save();return
 case 'evolve':dialog('Twin digestion','<header>'+(state.up?'Adaptation active':state.pts?'1 adaptation point ready':'Adaptation locked')+'</header><p>Double the speed of every digester. To keep up with the next meal, split sugar and fibre between two colonies and two fermenters.</p>'+(state.pts?btn('upgrade','Evolve · 1 point',0,true):state.up?'<strong>All digesters now run at 2× speed.</strong>':'<strong>Produce 4 healing acids and vent gas.</strong><p>'+Math.min(4,state.acids)+' of 4 acids · '+(state.relief?'Gas released':'Needs gas vent')+'</p>')+btn('close','Back to the biome'));return
 case 'upgrade':if(evolve(state)){say('upgrade');flourish(494);message('Twin digestion · 2× speed',3.3);save()}panel.close();return
 case 'win':cleanView(false);dialog('Biome restored!','<header>Autonomic System</header><p>Stable. The system can take it from here. Look at all those little faces!</p><strong>'+state.acids+' acids · '+state.fed+' meals · '+state.relief+' gas releases</strong>'+btn('tour','Tour the biome')+btn('close','Keep growing',0,true)+btn('files','Save files'));save();return

 }
}

function signal(k){
 say(k,true,true)
 if(k.startsWith('stage')){
  flourish(460);message('Chapter '+book.stage+' · '+chapters[book.stage-1]+'   +30 biomass',6)
  save()
 }else if(k==='win'||k==='loss'){
  speed=1;cleanView(false);save()
  if(k==='win'){flourish(544);ending=t+30;tour()}else action('report')
 }else message(k.toUpperCase()+' · '+Math.ceil((3600-book.trial)/10)+' s remaining',4)
}
function arrive(i){
 if(!book.zones[i])return
 for(let a of nodes.values())dispose(a.g)
 for(let a of lines.values())dispose(a.g)
 nodes.clear();lines.clear();state=travel(book,i)
 backdrop(i).catch(()=>message('Panorama could not load'))
 choose('gather');sync();action('home');save();say(skies[i]);flourish(345)
 canvas.animate([{opacity:.15,filter:'blur(12px)'},{opacity:1,filter:'blur(0)'}],620)
}
function extra(k,id,n){
 const c=book,stage=c.stage
 const r=Math.round
 switch(k){
 case 'speed':speed=speed===1?2:speed===2?4:1;message('Simulation · '+speed+'×');break
 case 'settings':
  dialog('Display & sound','<header>'+(soft?'Compatibility renderer':'WebGL 2 · Refraction, scattering, bloom & occlusion')+'</header><p>Desktop controls · T changes simulation speed. L captures the mouse. Esc releases it.</p>'+
  (soft?'':btn('resolution','Render scale · '+Math.round(quality*100)+'%'))+btn('fov','Field of view · '+r(cam.fov)+'°')+btn('music',c.quiet?'Ambience off':'Ambience on')+btn('mix',sound?'Sound on':'Sound off')+btn('journal','Narrator & captions')+btn('close','Resume',0,true));break
 case 'resolution':quality=quality===1?1.25:quality===1.25?1.5:quality===1.5?.75:1;size();action('settings');break
 case 'fov':zoom=zoom===1?.83:zoom===.83?.72:1;size();action('settings');break
 case 'music':c.quiet=!c.quiet;action('settings');break
 case 'mix':action('sound');action('settings');break
 case 'journal':{
  const keys=Object.keys(voice.lines)
  dialog('Internal monologue','<header>Autonomic nervous system · '+c.history.length+' transmissions</header>'+btn('narration',c.silent?'Enable voice':'Mute voice')+btn('captions',c.captions===false?'Show captions':'Hide captions')+btn('volume','Voice level · '+r((c.volume??.89)*100)+'%')+
  [...c.history].reverse().map(x=>btn('playline','▷  '+voice.lines[x],keys.indexOf(x))).join('')+btn('close','Back'),'journal');break}
 case 'narration':voice.stop();c.silent=!c.silent;if(!c.silent&&!sound)action('sound');action('journal');break
 case 'captions':c.captions=c.captions===false;voice.stop();action('journal');break
 case 'volume':c.volume=(c.volume??.89)>=.99?.25:Math.min(1,(c.volume??.89)+.25);action('journal');break
 case 'playline':panel.close();if(!sound)action('sound');c.silent=false;say(Object.keys(voice.lines)[id],true,true);break
 case 'toggle':n.paused=!n.paused;inspect(n);break
 case 'regulate':n.manual=!n.manual;inspect(n);break
 case 'boost':if(!n.boost&&c.points){c.points--;n.boost=true;flourish()}inspect(n);break
 case 'filter':case 'build':{
  dialog('Grow organisms','<header>'+state.bio+' biomass available · '+c.points+' spare adaptations</header>'+catalogue(state,icons,stage,task(c)[2],k==='filter'?id:0),'build');break}
 case 'select':panel.close();choose(names[id]);break
 case 'visit':arrive(id);break
 case 'attack':
  if(attack(c.zones[id])){panel.close();say('strike',true);flourish(580);message('White cells deployed · '+regions[id]);save()}
  else dialog('Still charging','<p>Link an amino mill to an immune beacon. Allow four protein batches to charge.</p>'+btn('atlas','Atlas'));break
 case 'atlas':{
  let [w,m]=stock(c)
  dialog('Regional atlas','<header>Chapter '+stage+' · '+chapters[stage-1]+'   /   '+c.points+' spare adaptations</header><p>'+briefs[stage-1]+'</p>'+
   (stage>=5?'<header>'+w+' water · '+m+' rations · '+guilds(c).filter(Boolean).length+'/3 guilds · '+(c.trial!==null?r(mean(c))+'% mean':c.phase)+'</header>':'')+
   '<div class="districts">'+regions.map((name,i)=>{
    let z=c.zones[i],beacon=z?.nodes.find(n=>n.kind==='beacon')
    return '<section><button '+(!z?'disabled':'')+' class="district" style="background-image:linear-gradient(0deg,#260f2dfc 4%,#20102799 56%,transparent),url('+skies[i]+'.png)" data-cmd="visit" data-id="'+i+'"><small>'+(z?(c.at===i?'YOU ARE HERE':'TRAVEL  ↗'):'CHAPTER '+(i+1))+'</small><b>'+name+'</b>'+
    (z?'<span>'+health(z)+'% recovery · '+r(z.vitality)+' vitality<br>'+r(z.hydration)+' water · '+r(z.pressure)+' pressure'+(i>=2?'<br>'+r(z.lining)+' lining · '+r(z.bloom)+' bloom':'')+'</span>':'')+'</button>'+
     (z&&i>=2&&stage>=4?btn('attack',(z.immune?'Guarding':'Dispatch')+' · '+(beacon?.made||0)+'/4 charge',i,beacon?.made>=4&&!z.immune):'')+'</section>'
   }).join('')+'</div>'+
   (c.result?btn('report','Dinner results',0,true):stage===6&&c.trial===null?btn('prepare','Prepare for dinner',0,true):'')+btn('close','Resume'),'atlas');break}
 case 'prepare':
  dialog('Dinner service','<header>30 seconds to prepare · 6 minutes to survive</header><p>A heavy meal, a sleeping host, a dry spell, then morning. Each lasts 90 seconds. Automatic sacs spend rations during sleep and water during stress.</p><p>'+briefs[5]+'</p><p>We’ll save your factory here for retries.</p>'+btn('begin','Ring the dinner bell',0,true)+btn('atlas','Check readiness'));break
 case 'begin':checkpoint=JSON.stringify(c);begin(c);speed=1;panel.close();save();break
 case 'retry':case 'repair':
  if(checkpoint){
   let attempts=c.attempts,history=c.history,seen=c.seen
   book=JSON.parse(checkpoint);Object.assign(book,{attempts,history,seen})
   arrive(book.at);if(k==='retry')action('begin')
  }break
 case 'report':{
  const won=c.result==='win'
  dialog(won?'Gut Feeling':'Dinner review','<header>'+(won?'Biome restored · Tiny Worlds':'The host needs another run')+'</header><p>'+ (won?'Four districts breathing together. Three guilds eating in peace. One dog vindicated.':c.failed.join(' '))+'</p><strong>'+r(mean(c))+'% final mean · '+c.attempts+' attempts · '+c.zones.reduce((a,z)=>a+z.nodes.length,0)+' organisms</strong>'+
   (won?'<p>Created for Jamference 6 · Design by Aaron Annuscheit · Built with Three.js · Autonomic voice by Flite</p>'+btn('tour','Tour this factory')+btn('close','Keep building',0,true):btn('repair','Return to pre-dinner factory',0,true)+btn('retry','Retry checkpoint'))+btn('atlas','Regional atlas'));break}
 default:return false
 }
 return true
}
