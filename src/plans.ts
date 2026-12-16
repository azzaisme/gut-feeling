import {defs,valid,plant,connect,unlink,get,dist,pads} from './sim.ts'
import {unfinished} from './guidance.ts'
import {program} from './metabolism.ts'
export const plans=[
 ['Starter overflow',1,0,'Connect the meal and move unused nutrients to tissue. Split sugar to keep the digester running.'],
 ['Forest nursery',2,1,'Grow the protein guild with local water, amino acids, sugar and drainage.'],
 ['Basin fermenter',3,2,'Ferment fibre, vent gas and feed a generalist. Route SCFA to healing tissue.'],
 ['Basin lining',4,2,'Extend the basin plan with mucus, drainage and a beacon. Target a patch after charging.'],
 ['Distal restoration',4,3,'Grow a fibre guild. Use its SCFA for mucus and establish local immune support.'],
 ['Dinner reserves',5,0,'Extend the starter layout. Fill separate water and mixed vaults with regulator-controlled backup feed.']
]
export function layout(z,index,player,assisted=false){
 const [name,stage,where]=plans[index]
 if(player)player={...player,reach:24}
 if(z.index!==where||z.stage<stage)throw Error('Wrong region or stage')
 let s=structuredClone(z),original=s.bio
 s.bio=10000
 const find=(k,i=0)=>s.nodes.filter(n=>n.kind===k)[i],c=find('collector'),out=find('outlet')
 function grow(k,key='water'){
  const pad=defs[k].pad
  let places=pad?pads[pad].map(([x,z])=>({x,z})):[]
  if(!pad){
   for(let x=-8;x<=8;x+=.5)for(let z=-8;z<=8;z+=.5)places.push({x,z})
   places.sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z))
  }
  let p=places.find(p=>!valid(s,k,p,player)&&!Object.values(pads).flat().some(([x,z])=>!pad&&dist(p,{x,z})<2)&&dist(p,{x:0,z:6.66})>1.8)
  if(!p)throw Error('Clear space for '+defs[k].name)
  return plant(s,k,p,player,key)
 }
 function line(a,b,k){
  if(!a||!b)throw Error('Missing '+k+' partner. Build the preceding plan first.')
  if(s.links.some(l=>l.from===a.id&&l.to===b.id&&l.key===k))return
  let l=connect(s,a,b,k);if(!l.id)throw Error(k+' · '+(l.error||'Port in use'))
 }
 function cut(a,b,k){
  let l=s.links.find(l=>l.from===a?.id&&l.to===b?.id&&l.key===k)
  if(l)unlink(s,l.id)
 }
 function branch(src,k,a,b,ratio=.5){
  cut(src,a,k)
  const f=grow(ratio===.5?'fork':'splitter',k);f.ratio=ratio
  line(src,f,k);line(f,a,k);line(f,b,k);return f
 }
 const sinks=s.nodes.filter(n=>n.kind==='uptake'),taken=new Map()
 for(let n of sinks){let l=s.links.find(l=>l.to===n.id);if(l)taken.set(l.key,n)}
 for(let k of ['amino','lipid','sugar'])if(!taken.has(k))taken.set(k,sinks.find(n=>![...taken.values()].includes(n)))
 const sink=k=>taken.get(k)
 let d=find('digester')||grow('digester'),g=find('colony'),water=find('fork')
 if(index<3||index===4){
  line(c,d,'food')
  if(index!==0){
   g=grow(index===1?'protein':index===4?'fibre':'colony')
   water=branch(c,'water',d,g)
  }
  if(index===4)branch(d,'sugar',sink('sugar'),grow('absorb','sugar'))
  else if(index!==0||!s.links.some(l=>l.from===d.id&&l.key==='sugar'&&get(s,l.to)?.kind==='fork'))branch(d,'sugar',g,sink('sugar'),index===1?.24:.5)
  if(index===1){branch(d,'amino',g,sink('amino'),1);line(g,out,'waste')}
  else line(d,sink('amino'),'amino')
  const tank=get(s,s.links.find(l=>l.from===d.id&&l.key==='lipid')?.to)
  if(index===0&&tank?.kind==='vacuole')line(tank,sink('lipid'),'lipid')
  else line(d,sink('lipid'),'lipid')
  if(index<2)line(d,find('overflow'),'fibre')
  if(index===2){
   let f=grow('fermenter')
   branch(water,'water',g,f)
   line(d,f,'fibre');line(f,find('healing'),'scfa');line(f,out,'waste');line(f,grow('vent'),'gas')
  }
  if(index===4)branch(d,'fibre',g,find('overflow'),1)
 }
 if(index===3||index===4){
  const f=find('fermenter')||find('fibre')
  if(!f||!g)throw Error('Build the fermentation plan first.')
  let m=grow('gland'),e=grow('enzyme'),b=grow('beacon')
  let source=s.links.find(l=>l.to===g.id&&l.key==='water')
  branch(get(s,source?.from),'water',g,m)
  branch(d,'lipid',m,sinkAfterCut('lipid'),1)
  function sinkAfterCut(k){cut(d,sink(k),k);return sink(k)}
  if(index===3){cut(f,find('healing'),'scfa');branch(f,'scfa',m,find('healing'),1)}
  else line(f,m,'scfa')
  line(m,find('repair'),'mucus');line(m,index===3?grow('drain'):out,'waste')
  branch(d,'amino',e,sinkAfterCut('amino'),1)
  const sugar=get(s,s.links.find(l=>l.to===sink('sugar').id&&l.key==='sugar')?.from)
  const shared=branch(sugar,'sugar',sink('sugar'),grow('fork','sugar'),0)
  let supply=get(s,s.links.find(l=>l.from===shared.id&&l.to!==sink('sugar').id).to)
  line(supply,b,'sugar');line(supply,e,'sugar')
  line(e,b,'enzyme');line(e,grow('drain'),'waste')
 }
 if(index===5){
  let mixer=grow('mixer'),w=grow('vault','water'),v=grow('vault','mixed'),valve=grow('valve','mixed'),reg=grow('regulator')
  let source=get(s,s.links.find(l=>l.to===g.id&&l.key==='water')?.from)
  const feed=grow('fork','water')
  branch(source,'water',g,feed);line(feed,w,'water');line(feed,mixer,'water')
  let sugar=get(s,s.links.find(l=>l.to===g.id&&l.key==='sugar')?.from)
  if(sugar===d)sugar=branch(d,'sugar',g,sink('sugar'))
  branch(sugar,'sugar',sink('sugar'),mixer,0)
  for(let k of ['amino','fibre']){
   let t=k==='amino'?sink(k):find('overflow')
   cut(d,t,k);branch(d,k,mixer,t,1)
  }
  line(mixer,out,'waste');line(mixer,v,'mixed');line(v,valve,'mixed');line(valve,g,'mixed')
  v.reserve=35;v.auto=true;valve.limit=0;w.reserve=30
  program(s,reg,{valve:valve.id,sensor:g.id,key:'sugar',threshold:3,above:false,rate:1,event:'sleep'})
 }
 // Leave the final connection for the player and refund its exact cost.
 let wire
 const finish={1:['protein','water'],2:['fermenter','gas'],4:['fibre','fibre']}[index]
 if(assisted&&finish){
  const [kind,key]=finish
  const l=s.links.find(l=>l.id>=z.next&&l.key===key&&get(s,key==='gas'?l.from:l.to)?.kind===kind)
  if(!l)throw Error('Missing final '+key+' line')
  unlink(s,l.id)
  // The restored branch will be second, after the overflow outlet.
  if(index===4)get(s,l.from).ratio=0
  wire=unfinished(s)
  if(!wire||wire.a.id!==l.from||wire.b.id!==l.to)throw Error('Finish the existing '+key+' route first')
 }
 let price=10000-s.bio;s.bio=original-price;s.undo=null
 return {price,s,wire}
}
