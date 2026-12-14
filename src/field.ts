import {outputs,inputs,linkInfo,colours,cap,status,get} from './sim.ts'
import {diagnose} from './director.ts'

// Start with the default affordable direction, then allow cycling through all valid resources.
export function ports(s,a,b,strong=false){
 if(!a||!b||a===b)return []
 const keys=new Set([...outputs(a),...outputs(b)])
 const list=Array.from(keys,k=>linkInfo(s,a,b,k,strong)).filter(q=>!q.error)
 return [...list.filter(q=>!q.same),...list.filter(q=>q.same)].map(q=>(q.same||q).key)
}
export function scan(s,n,name){
 const ins=inputs(n),outs=outputs(n)
 const rows=[...new Set([...ins,...outs])].map(k=>{
  const amount=n.inv[k],limit=cap(k,n),percent=Math.min(100,100*amount/limit)
  const ink='#'+colours[k].toString(16).padStart(6,'0')
  return '<div class="reading"><span>'+(ins.includes(k)?outs.includes(k)?'↔':'→':'←')+' '+k+'</span><i><b style="width:'+percent+'%;background:'+ink+'"></b></i><span>'+amount.toFixed(1)+' / '+limit+'</span></div>'
 }).join('')
 const trace=diagnose(s,n)
 const route=trace.chain.slice(1).map(id=>name(get(s,id))).join(' → ')
 return '<header>'+name(n)+'<small>'+Math.round(n.integrity)+'% intact</small></header><strong>'+status(n)+' · '+(n.rate||0).toFixed(2)+'/s</strong>'+rows+
 ((n.blocked||n.integrity<20||n.paused||!n.rate)&&trace.cause!==status(n)?'<p>'+(route?route+'<br>':'')+trace.cause+'</p>':'')+'<footer>E Inspect　 F Start link</footer>'
}
