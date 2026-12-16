import {meter,active} from './reflex'
import {requests} from './requests.ts'
import {get,defs,inputs,outputs,cap,valid,plant,linkInfo,connect,resources,colours,pads,harvest,undo,status} from './sim.ts'
import {diagnose,urgent,effects,throughput} from './director.ts'
import {regions,chapters,task,events,weather} from './campaign.ts'
const $=id=>document.getElementById(id)
const hex=k=>'#'+colours[k].toString(16).padStart(6,'0')
const num=x=>(x||0).toFixed(1)
const loc=x=>50+4*x
const pos=n=>'left:'+loc(n.x)+'%;top:'+loc(n.z)+'%'
const button=(key,text,id=0,cl='')=>'<button class="'+cl+'" data-s="'+key+'" data-i="'+id+'">'+text+'</button>'
function curve(a,b){
 let x=loc(a.x),y=loc(a.z),u=loc(b.x),v=loc(b.z)
 return 'M'+x+' '+y+' Q'+((x+u)*.5+(v-y)*.085)+' '+((y+v)*.5-(u-x)*.085)+' '+u+' '+v
}
export function microscope({campaign,player,icons:art,dialog,action,commit,tone,speed}){
 let focus=0,from=0,to=0,build='',resource='',kind='',filter='',held=false,last='',layout='',notice='',expires=0,reinforce=false
 const names=Object.keys(defs),panel=$('panel')
 const inside=()=>panel.open&&panel.dataset.menu==='scope'
 function announce(x){notice=x;expires=Date.now()+4000}
 function show(){
  let c=campaign(),z=c.zones[c.at]
  focus=from=to=0;build=resource=kind=filter=notice=layout=last='';held=false
  dialog('Live microscope','<section class="micro"><aside id="bioleft"><header>'+regions[c.at]+'</header><div id="readings"></div><div id="watch"></div><div id="triage"></div></aside>'+
  '<main><div class="scopeHead"><b id="scopeStock"></b>'+button('reflex','Reflex')+button('hold','Pause')+button('speed',speed()+'×')+button('undo','Undo')+'</div><div id="dish"><div id="bed"></div><div id="cross"></div></div><div id="scopeMsg"></div></main>'+
  '<aside id="bioright"><div class="modes">'+button('inspect','Inspect')+button('build','Grow')+button('wire','Link')+'</div><div id="tools"></div><div id="detail"></div></aside></section>'+
  '<div class="microFoot"><span id="microGoal"></span>'+button('requests','Requests')+button('plans','Field plans')+button('flow','Production')+button('atlas','Atlas')+button('close','Back to biome')+'</div>','scope')
  const root=panel.querySelector('.micro')
  for(let element of [root,panel.querySelector('.microFoot')])element.onclick=e=>{
   const b=e.target.closest('[data-s]')
   if(b){e.stopPropagation();click(b.dataset.s,Number(b.dataset.i));return}
   if(e.target.closest('#dish'))ground(e)
  }
  $('dish').onpointermove=ghost
  $('dish').onpointerleave=()=>$('cross').hidden=true
  $('dish').oncontextmenu=e=>{e.preventDefault();click('inspect',0)}
  refresh()
 }
 function point(e){
  const r=$('dish').getBoundingClientRect()
  return {x:Math.round(((e.clientX-r.left)/r.width-.5)*50)*.5,z:Math.round(((e.clientY-r.top)/r.height-.5)*50)*.5}
 }
 function ghost(e){
  const z=campaign().zones[campaign().at],p=point(e),el=$('cross')
  el.hidden=!build;if(!build)return
  el.style.cssText=pos(p)+';width:'+defs[build].r*8+'%;color:'+(valid(z,build,p,{...player(),reach:24})?'#ff7991':'#bdff86')
 }
 function ground(e){
  const c=campaign(),z=c.zones[c.at]
  if(build){
   const p=point(e),a={...player(),reach:24},err=valid(z,build,p,a)
   if(err){announce(err);refresh();return}
   const n=plant(z,build,p,a,resource)
   focus=n.id;build='';from=n.id;kind='wire';commit();tone()
  }else{focus=from=to=0;kind=''}
  refresh()
 }
 function click(k,id){
  const c=campaign(),z=c.zones[c.at]
  notice=''
  if(['reflex','flow','atlas','plans','requests','close','targets'].includes(k)){action(k);return}
  if(k==='more'){action('inspect',focus);return}
  if(k==='hold')held=!held
  if(k==='speed')speed(true)
  if(k==='undo'){if(undo(z)){focus=from=to=0;commit();tone()}else announce('Nothing to undo within ten seconds.')}
  if(k==='harvest'){if(harvest(z,id)){commit(false);tone();announce('+6 biomass')}else announce('Regrowing')}
  if(k==='pause'){let n=get(z,focus);n.paused=!n.paused;commit(false)}
  if(k==='inspect'||k==='build'||k==='wire'){
   build='';kind=k==='inspect'?'':k;from=k==='wire'?focus:0;to=0
   if(k==='build')focus=0
  }
  if(k==='filter')filter=id<0?'':resources[id]
  if(k==='reinforce')reinforce=!reinforce
  if(k==='select'||k==='trace'){
   if(k==='trace'){kind='';build='';from=to=0}
   if(kind==='wire'&&from&&from!==id)to=id
   else{focus=id;from=kind==='wire'?id:0;to=0;kind=from?'wire':'';build=''}
  }
  if(k==='plant'){build=names[id];resource=defs[build].select?.[0]||'water';tone(280)}
  if(k==='material')resource=resources[id]
  if(k==='join'){
   let q=connect(z,get(z,from),get(z,to),resources[id],reinforce&&c.stage>=5)
   if(q.id){tone(500);commit();announce('Connected '+q.key+' · '+q.paid+' biomass');focus=to;to=from=0;kind=''}
   else announce(q.error||'Already connected')
  }
  refresh()
 }
 function refresh(){
  if(!inside())return
  const c=campaign(),z=c.zones[c.at],n=get(z,focus)
  $('cross').hidden=true
  let hasWire=kind==='wire',d=defs[build]
  for(let b of panel.querySelectorAll('.modes button'))b.classList.toggle('on',b.dataset.s===(kind||'inspect'))
  panel.querySelector('[data-s=hold]').textContent=held?'Resume':'Pause'
  panel.querySelector('[data-s=speed]').textContent=speed()+'×'
  const icons=art()
  let content=''
  if(kind==='build'){
   if(build)content='<h3>'+d.name+' · '+d.cost+'</h3><p>'+d.recipe+'</p>'+(d.select?.map(k=>button('material',k,resources.indexOf(k),resource===k?'on':'')).join('')||'')+button('build','← Catalogue')
   else content=names.map((k,i)=>defs[k].fixed||defs[k].stage>c.stage?'':button('plant','<img src="'+icons[k]+'" alt="">'+defs[k].name+'<b>'+defs[k].cost+'</b>',i,'machine')).join('')
  }else if(hasWire){
   const a=get(z,from),b=get(z,to)
   content='<header>'+(a?defs[a.kind].name+' → '+(b?defs[b.kind].name:'…'):'Select a source')+'</header>'
   if(c.stage>=5)content+=button('reinforce',reinforce?'Reinforced · 3/s':'Standard membrane')
   if(a&&!b){
    const options=z.nodes.map(n=>({n,q:linkInfo(z,a,n,'',reinforce&&c.stage>=5)}))
     .filter(({q})=>q.key).sort((a,b)=>a.q.length-b.q.length)
    content+='<p>'+(options.length?'Choose a highlighted partner. You’ll review the resource and cost before connecting.':'No free matching ports in range. Try a relay or distributor.')+'</p>'
    content+=options.slice(0,6).map(({n,q})=>button('select',(q.from===a.id?'→ ':'← ')+defs[n.kind].name+' · '+q.key+' · '+q.paid,n.id,'partner')).join('')
   }
   if(a&&b){
    const routes=resources.map(k=>linkInfo(z,a,b,k,reinforce&&c.stage>=5)).filter(q=>q.from)
    content+=routes.map(q=>button('join',(q.from===a.id?'Send ':'Receive ')+q.key+' · '+q.paid+' biomass',resources.indexOf(q.key),'join')).join('')||'<p>'+(linkInfo(z,a,b).error||'Already connected. Inspect to unlink.')+'</p>'
   }
  }else{
   content='<header>Trace a resource</header>'+button('filter','All',-1,!filter?'on':'')+[...new Set(z.links.map(l=>l.key))].map(k=>button('filter','<i style="background:'+hex(k)+'"></i>'+k,resources.indexOf(k),filter===k?'on':'')).join('')
   if(n)content+='<div class="selected"><img src="'+icons[n.kind]+'" alt=""><h3>'+defs[n.kind].name+'</h3></div>'+button('more','Manage')+button('pause',n.paused?'Resume':'Suspend')
   else content+='<p>Select an organism for its buffers and supply chain. Pick glowing buds to harvest them.</p>'
   if(c.stage>=4)content+=button('targets','Immune orders')
  }
  $('tools').innerHTML=content
  layout='';last='';update()
 }
 function update(){
  if(!inside())return
  let c=campaign(),z=c.zones[c.at],n=get(z,focus),w=weather(c),issues=urgent(z).slice(0,5)
  let key=[c.clock,Math.floor(Date.now()/500)].join()
  if(key===last)return
  last=key
  let path=n?diagnose(z,n):null
  let id=[z.nodes.length,z.links.length,z.buds.map(b=>+(b.ready<=z.time)).join(''),z.patches.map(p=>p.id),issues.map(q=>q.id+status(q)),path?.chain,c.stage].join('/')
  if(id!==layout){
   const icons=art()
   layout=id
   let wires=z.links.map(l=>{
    let a=get(z,l.from),b=get(z,l.to),co=hex(l.key),faded=filter&&filter!==l.key
    return '<g style="opacity:'+(faded?.075:1)+'"><path d="'+curve(a,b)+'" stroke="#1a0e21" stroke-width="1.22"/><path d="'+curve(a,b)+'" stroke="'+co+'" stroke-width=".74" opacity=".52"/><path id="edge'+l.id+'" class="run" d="'+curve(a,b)+'" stroke="'+co+'" stroke-width=".65"/></g>'
   }).join('')
   let circles=z.nodes.map(a=>{
    const match=kind==='wire'&&from&&from!==a.id&&linkInfo(z,get(z,from),a,'',reinforce&&c.stage>=5)
    const suggestion=match?.key?' compatible':''
    let r=defs[a.kind].r,lit=focus===a.id||to===a.id,problem=issues.includes(a)
    return '<button data-s="select" data-i="'+a.id+'" class="lens '+suggestion+' '+(lit?'hot':problem?'fault':path?.chain.includes(a.id)?'trail':'')+'" style="'+pos(a)+';width:'+Math.max(5.1,r*7.5)+'%" title="'+defs[a.kind].name+(suggestion?' · '+match.key+' · '+match.paid+' biomass':'')+'" aria-label="'+defs[a.kind].name+'"><img alt="" src="'+icons[a.kind]+'"></button>'
   }).join('')
   let buds=z.buds.map((b,j)=>b.ready<=z.time?'<button title="Harvest 6 biomass" class="bud" data-s="harvest" data-i="'+j+'" style="'+pos(b)+'"><img alt="Harvest" src="'+icons.bud+'"></button>':'').join('')
   let targets=z.patches.map(p=>'<button data-s="targets" class="nest" title="Immune orders" style="'+pos(p)+'" aria-label="Immune orders"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="8" r="5"/><path d="M0 8h5m6 0h5M8 0v5m0 6v5"/></svg></button>').join('')
   let marks=build&&defs[build].pad?pads[defs[build].pad].map(([x,z])=>'<span class="pad" style="'+pos({x,z})+'">+</span>').join(''):''
   $('bed').innerHTML='<svg viewBox="0 0 100 100" fill="none">'+wires+'</svg>'+marks+buds+targets+circles+'<span class="you" style="'+pos(player())+';rotate:'+(-player().yaw)+'rad"><svg width="14" height="14" viewBox="0 0 14 14"><path fill="currentColor" d="M7 0L14 14 7 11 0 14Z"/></svg></span>'
   $('triage').innerHTML='<header>Check first</header>'+(issues.map(a=>button('trace',defs[a.kind].name+' · '+status(a),a.id,'issue')).join('')||'<p>No sustained stalls.</p>')
   $('cross').hidden=true
  }
  for(let l of z.links){
   let e=$('edge'+l.id);if(!e)continue
   e.style.opacity=l.rate>0?'1':'0';e.style.animationPlayState=held?'paused':'running'
   e.style.animationDuration=(1.4/(.47+l.rate))+'s'
  }
  const reflex=panel.querySelector('[data-s=reflex]')
  reflex.textContent=meter(z)
  reflex.classList.toggle('on',z.chargeBuds===3||active(z))
  $('scopeStock').textContent=Math.floor(z.bio)+' biomass'
  $('microGoal').textContent='0'+c.stage+'   /   '+task(c)[0]
  $('scopeMsg').textContent=notice&&Date.now()<expires?notice:build?'Click to grow '+defs[build].name+' · right click to cancel':kind==='wire'?from?'Choose the second organism and a resource.':'Choose the first organism.':held?'Factory paused':'Live · '+z.nodes.length+' organisms · '+z.links.length+' membranes'
  const logs=z.trace||[],v=logs.at(-1)
  const plot=idx=>logs.map((a,i)=>(i?'L':'M')+(90-logs.length+i)*2+' '+(51-.48*a[idx])).join(' ')
  $('readings').innerHTML='<h2>'+Math.round(z.recovery)+'% <small>recovery</small></h2><svg viewBox="0 0 180 55"><path d="M0 20H180" stroke="#fff3" stroke-dasharray="3 3"/>'+[0,1,2].map((k,i)=>'<path stroke="'+['#caff90','#ff879b','#70eafa'][i]+'" fill="none" stroke-width="1.8" d="'+plot(k)+'"/>').join('')+'</svg><small>Last 90 seconds</small>'+['Bloom','Water','Pressure','Lining','Nutrition'].map((k,i)=>'<div class="reading">'+k+'<b>'+Math.round([z.bloom,z.hydration,z.pressure,z.lining,z.nutrients][i])+'</b></div>').join('')+'<p>'+num(v?.[5])+' food/s digested<br>'+num(v?.[6])+' food/s spilled</p>'
  let event=c.trial!==null?w.id:c.event.mode==='quiet'?'normal':c.event.id
  $('watch').innerHTML='<header>'+(events[event]?.[0]||'Gary’s resting')+'</header><p>'+(effects[event]||'Build reserves before the next meal.')+'</p>'
  if(c.job){
   let j=c.job,r=requests[j.id]
   $('watch').innerHTML+='<header>'+r[0]+'</header><p>'+num(j.work)+' / '+r[5]+' '+r[7]+' · '+(c.trial!==null?'on hold':Math.ceil(j.left)+'s left')+'</p>'
  }
  let detail=''
  if(n&&!kind){
   let keys=[...new Set([...inputs(n),...outputs(n)])]
   detail='<p>'+status(n)+' · '+num(n.rate)+'/s</p>'+keys.map(k=>'<div class="reading">'+k+'<b>'+num(n.inv[k])+' / '+cap(k,n)+'</b></div><div class="gauge"><i style="width:'+100*n.inv[k]/cap(k,n)+'%;background:'+hex(k)+'"></i></div>').join('')+
    (n.blocked>=5||n.integrity<20?'<p class="fix">'+path.chain.map(id=>defs[get(z,id).kind].name).join(' → ')+'<br>'+path.cause+'</p>':'')+
    '<header>10 s flow</header>'+z.links.filter(l=>l.from===n.id||l.to===n.id).map(l=>'<div class="reading">'+(l.from===n.id?'Out ':'In ')+l.key+'<b>'+num(throughput(l))+'/s</b></div>').join('')
  }
  $('detail').innerHTML=detail
 }
 return {show,update,inside,announce,refresh,running:()=>inside()&&!held}
}
