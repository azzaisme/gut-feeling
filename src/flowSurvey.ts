import {terminalNames} from './flowTrace.ts'
import {defs,colours,get} from './sim.ts'
import {membraneState} from './belts'
import {v} from './art'

export const resourceLabel={
 food:'Food',mixed:'Mixed nutrients',water:'Water',sugar:'Sugar',amino:'Amino acids',
 lipid:'Lipids',fibre:'Fibre',enzyme:'Enzymes',scfa:'Fatty acids',mucus:'Mucus',
 gas:'Gas',waste:'Waste',residual:'Residue'
}
const label=k=>resourceLabel[k]||k
const meaning={
 food:'Material from the meal, ready for digestion.',
 water:'Keeps organisms hydrated so they can keep working.',
 sugar:'Fuel for the living colonies.',
 amino:'Building blocks for repaired tissue.',
 lipid:'Fats sent to tissue or stored for later.',
 fibre:'Feed for the fermenter, if it has room.',
 enzyme:'Helps processors break down their inputs.',
 scfa:'Fermentation products used by the lining.',
 mucus:'Protective gel carried to the barrier.',
 gas:'Fermentation by-product. Route it to a vent.',
 waste:'Material to clear or feed into a recycler.',
 residual:'Leftovers to route out of the system.'
}
export function routeReadout(s,l){
 const a=get(s,l.from),b=get(s,l.to)
 if(!a||!b)return null
 return {from:defs[a.kind].name,to:defs[b.kind].name,resource:label(l.key),
  status:membraneState(s,a,b,l),rate:l.rate>0?l.rate:0,meaning:meaning[l.key]||'Follow this belt to its destination.'}
}
export function surveyCamera(player,elapsed,distance,aspect,still){
 const y=distance*Math.max(1,1.24/Math.max(.44,aspect)),z=y*.56
 const target={x:0,y,z,yaw:0,pitch:-Math.atan2(y,z)}
 const p=still?1:Math.max(0,Math.min(1,elapsed/.68))
 const blend=p*p*(3-2*p)
 const delta=Math.atan2(Math.sin(-player.yaw),Math.cos(-player.yaw))
 return {x:player.x*(1-blend),y:player.y+(y-player.y)*blend,z:player.z+(z-player.z)*blend,
  yaw:player.yaw+delta*blend,pitch:player.pitch+(target.pitch-player.pitch)*blend,survey:true}
}
const tint=k=>'#'+colours[k].toString(16).padStart(6,'0')
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e}
export function flowSurvey(root){
 const pins=root.querySelector('.flow-pins'),chips=root.querySelector('.flow-resources')
 const info=root.querySelector('.flow-card-copy'),card=root.querySelector('.flow-card'),caption=root.querySelector('.flow-meta'),routes=root.querySelector('.flow-route-picker')
 const cache=new Map(),position=v()
 let filter='',active=0,lastTopology='',lastRead='',lastPaint=0
 function button(text,click){
  const e=el('button',text);e.type='button';e.onclick=click;return e
 }
 function pick(s){
  return s.links.find(l=>l.id===active&&(!filter||l.key===filter))
   ||s.links.find(l=>(!filter||l.key===filter)&&l.rate>.001)||s.links.find(l=>!filter||l.key===filter)
 }
 function rebuild(s){
  const materials=[...new Set(s.links.map(l=>l.key))]
  if(filter&&!materials.includes(filter))filter=''
  chips.replaceChildren(...['',...materials].map(k=>{
   const b=button(k?label(k):'All cargo',()=>{filter=k;active=0;lastTopology='';lastRead=''})
   b.setAttribute('aria-pressed',String(filter===k))
   if(k)b.style.setProperty('--cargo',tint(k))
   return b
  }))
  pins.replaceChildren();cache.clear();routes.replaceChildren()
  for(const l of s.links){
   if(filter&&filter!==l.key)continue
   const route=routeReadout(s,l);if(!route)continue
   const b=button(route.resource,()=>{active=l.id;lastRead=''})
   b.style.setProperty('--cargo',tint(l.key))
   b.setAttribute('aria-label',route.resource+': '+route.from+' to '+route.to)
   b.title=route.from+' → '+route.to
   pins.append(b);cache.set(l.id,b)
   const option=el('option',route.resource+': '+route.from+' → '+route.to);option.value=String(l.id);routes.append(option)
  }
  routes.disabled=!routes.options.length
  routes.onchange=()=>{active=Number(routes.value);lastRead=''}
 }
 return {
  show(){filter='';active=0;lastTopology='';lastRead='';root.hidden=false},
  hide(){root.hidden=true},
  update(s,cam,lines,t){
   const key=s.index+'|'+s.links.map(l=>l.id+':'+l.key).join('|')
   if(key!==lastTopology){lastTopology=key;rebuild(s)}
   const selected=pick(s),data=selected&&routeReadout(s,selected)
   for(const link of s.links){
    const o=lines.get(link.id)
    if(o){o.g.visible=!filter||filter===link.key;o.surveyTrace(o.g.visible,link.id===selected?.id)}
   }
   if(data){
    const terminals=terminalNames(s,selected),destinations=terminals.length>1||terminals[0]!==data.to?terminals.join(' · '):''
    if(routes.value!==String(selected.id))routes.value=String(selected.id)
    const text=destinations+'|'+data.resource+'|'+data.from+'|'+data.to+'|'+data.status+'|'+data.rate.toFixed(1)
    if(text!==lastRead){
     lastRead=text
     card.style.setProperty('--cargo',tint(selected.key))
     info.replaceChildren(el('h3',data.resource),el('p',data.from+' → '+data.to,'flow-direction'),
      el('span',data.rate>0?data.rate.toFixed(1)+' units/s':data.status,'flow-state'),
      el('p',data.meaning,'flow-purpose'))
     if(destinations)info.append(el('p','Ultimately feeds: '+destinations,'flow-terminal'))
    }
   }else if(lastRead!=='empty'){
    lastRead='empty'
    info.replaceChildren(el('h3','No belts yet'),el('p','Connect two organisms to see their cargo here.'))
   }
   if(t-lastPaint>.26||!lastPaint){
    lastPaint=t
    const visible=filter?s.links.filter(l=>l.key===filter):s.links
    caption.textContent=s.nodes.length+' organisms · '+visible.length+' belts · '+visible.filter(l=>l.rate>.001).length+' flowing'
   }
   const placed=[],width=innerWidth,height=innerHeight
   const ranked=[...s.links].sort((a,b)=>Number(b.id===selected?.id)-Number(a.id===selected?.id)||Number(b.rate>0)-Number(a.rate>0)||a.id-b.id)
   for(const l of ranked){
    const b=cache.get(l.id),p=lines.get(l.id)?.anchor;if(!b||!p)continue
    position.copy(p);position.y+=.32;position.project(cam)
    const x=(1+position.x)*width/2,y=(1-position.y)*height/2
    const picked=l.id===selected?.id
    b.hidden=position.z>1||x<54||x>width-54||y<104||y>height-112||placed.some(([px,py])=>Math.abs(px-x)<112&&Math.abs(py-y)<34)
    b.classList.toggle('selected',picked)
    b.classList.toggle('waiting',l.rate<=.001)
    if(!b.hidden){b.style.left=x+'px';b.style.top=y+'px';placed.push([x,y])}
   }
  }
 }
}
