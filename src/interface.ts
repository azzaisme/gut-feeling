import {inputs,outputs,connected,defs,colours,status,cap,get} from './sim.ts'
const paths={
 atlas:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16m6 2V5',
 build:'M12 21v-8C12 6 18 4 22 4c0 7-3 11-10 11M12 18C5 18 2 14 2 8c5 0 9 2 10 7',
 journal:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
 flow:'M5 8a3 3 0 1 0 0-.01M19 8a3 3 0 1 0 0-.01M12 21a3 3 0 1 0 0-.01M8 5h8M6 8l5 7m2 0 5-7',
 speed:'M4 6l7 6-7 6m9-12 7 6-7 6',
 pulse:'M2 12h5l3-8 4 16 3-8h5',
 goal:'M18 13a7 7 0 1 1-7-7M11 13l9-9m-4 4V4l3-2v3h3l-2 3z'
}
export const icon=k=>'<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>'
export function issue(s,n){
 if(n.paused)return 'Paused'
 const d=defs[n.kind]
 if(n.integrity<20)return 'Repair'
 if(d.fixed||d.controls)return ''
 if(n.blocked>=5)return n.note
 for(const k of inputs(n).filter(k=>k!=='enzyme'||n.kind!=='digester').filter(k=>!d.yield||k==='water'||k!=='mixed'&&!connected(s,n,'mixed')))if(!s.links.some(l=>l.to===n.id&&l.key===k))return 'Link '+k+' input'
 for(const k of outputs(n))if(!d.storage)if(!s.links.some(l=>l.from===n.id&&l.key===k))return 'Route '+k
 const st=status(n)
 if(s.time-n.last>Math.max(5,d.period*2)&&s.time-n.born>3&&(st.endsWith(' full')||st.startsWith('Needs')))return st
 return ''
}
export function network(s,icons,label){
 const sorted=[...s.nodes].sort((a,b)=>b.blocked-a.blocked||Number(!!issue(s,b))-Number(!!issue(s,a)))
 const center=k=>{
  let coords=s.nodes.map(n=>n[k])
  return (Math.min(...coords)+Math.max(...coords))/2
 }
 const cx=center('x'),cz=center('z')
 const scale=40/Math.max(3,...s.nodes.map(n=>Math.hypot(n.x-cx,n.z-cz)))
 const pos=n=>[50+scale*(n.x-cx),50+scale*(n.z-cz)]
 const edges=s.links.map(l=>{
  const a=get(s,l.from),b=get(s,l.to),[x,y]=pos(a),[u,v]=pos(b)
  const ang=Math.atan2(v-y,u-x)*180/Math.PI
  return '<g style="color:#'+colours[l.key].toString(16).padStart(6,'0')+'" opacity="'+(s.time-l.last>6?.43:1)+'"><path stroke="currentColor" stroke-width=".7" d="M'+x+' '+y+'L'+u+' '+v+'"/><path transform="translate('+(x+u)/2+' '+(y+v)/2+') rotate('+ang+')" fill="currentColor" d="M1.2 0L-1 -1.35V1.35Z"/></g>'
 }).join('')
 const signals=s.nodes.flatMap(n=>n.rules.map(r=>{
  const [x,y]=pos(n),[u,v]=pos(get(s,r.valve))
  return '<path stroke="#fff7ae" stroke-dasharray="1 1" stroke-width=".45" d="M'+x+' '+y+'L'+u+' '+v+'"/>'
 })).join('')
 const buttons=s.nodes.map(n=>{
  const [x,y]=pos(n)
  return '<button data-cmd="inspect" data-id="'+n.id+'" class="mapnode '+(issue(s,n)?'warn':'')+'" style="left:'+x+'%;top:'+y+'%" title="'+label(n)+' · '+(issue(s,n)||status(n))+'"><img src="'+icons[n.kind]+'" alt="'+label(n)+'"></button>'
 }).join('')
 const legend=[...new Set(s.links.map(l=>l.key))].map(k=>'<span><i style="background:#'+colours[k].toString(16).padStart(6,'0')+'"></i>'+k+'</span>').join('')
 const rows=sorted.map(n=>{
  let warning=issue(s,n),d=defs[n.kind]
  const kind=n.paused?'pause':n.integrity<20?'damage':warning?.endsWith(' full')?'full':'need'
  const detail=kind==='damage'?'Damaged · Repair':warning||status(n)
  let chips=[...new Set([...inputs(n),...outputs(n)])].map(k=>'<small>'+k+' '+n.inv[k].toFixed(1)+'/'+cap(k,n)+'</small>').join(' ')
  return '<button class="row" data-cmd="inspect" data-id="'+n.id+'"><img src="'+icons[n.kind]+'" alt=""><span><b>'+label(n)+'</b><aside>'+chips+'</aside></span><em class="'+(warning?'warn '+kind:'ok')+'">'+detail+'</em></button>'
 }).join('')
 return '<div class="network"><div><div class="plot" style="--node:'+Math.min(18,scale*2.25)+'%" ><svg viewBox="0 0 100 100">'+edges+signals+'</svg>'+buttons+'</div><div class="legend">'+legend+'</div></div><div><div class="totals"><span><b>' +Math.floor(s.fed)+'</b>Meals</span><span><b>' +Math.floor(s.acids)+'</b>Acids</span><span><b>' +Math.floor(s.relief)+'</b>Vented</span></div><div class="lines">'+rows+'</div></div></div>'
}
export function catalogue(s,icons,stage,suggested,filter){
 const entries=Object.entries(defs)
 let cats=['Available','Processing','Growth','Transport','Storage','Defence','Automation','Locked']
 function category(k){let d=defs[k];return d.yield?2:d.storage?4:d.pass?3:d.controls?6:['beacon','gland','defence'].includes(k)?5:1}
 let tabs=cats.map((label,i)=>'<button data-cmd="filter" data-id="'+i+'" aria-pressed="'+(filter===i)+'">'+label+'</button>').join('')
 let cards=entries.map(([k,d],i)=>{
  if(d.fixed)return "";let locked=d.stage>stage
  if(locked!==(filter===7)||(!locked&&filter&&category(k)!==filter))return ''
  let recipe=d.select?'Choose resource':d.controls?'Neural control':d.sink?'Host uptake':d.yield?'Biomass':(d.inputs.join(' + ')||'Host')+' → '+(d.outputs.join(' + ')||'Support')
  return '<button class="speciesCard '+(suggested===k?'picked':'')+'" data-cmd="'+(locked?'lockedSpecies':'select')+'" data-id="'+i+'" '+(locked?'aria-label="Locked. '+d.name+'. Chapter '+d.stage+'" data-locked=""':'')+'><div><img src="'+icons[k]+'" alt=""><span><b>'+d.name+'</b><small>'+recipe+'</small></span></div><p>'+d.recipe+'</p><footer>'+(locked?'Chapter '+d.stage:'<img src="'+icons.bud+'" alt="">'+d.cost+' biomass')+'<strong>'+(locked?'🔒 Locked':s.bio<d.cost?'Need '+Math.ceil(d.cost-s.bio)+' more':suggested===k?'Next task':'Grow')+'</strong></footer></button>'
 }).join('')
 return '<nav class="filters">'+tabs+'</nav><div class="cards">'+(cards||'<p>All species unlocked.</p>')+'</div>'
}
