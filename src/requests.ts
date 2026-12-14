// Paid only for new work performed after accepting a request.
// Rate counters come from the same post-transfer recipe commit as normal production.
export const requests=[
 ['The midnight snack',1,'digester','Digest 32 food in the Cradle.',0,32,60,'food'],
 ['No leftovers',1,'uptake','Absorb 14 nutrients at Cradle tissue sockets.',0,14,65,'absorbed'],
 ['A growing concern',2,'protein','Feed the forest protein guild for 36 full meals.',1,36,65,'meals'],
 ['Every last drop',2,'recycler','Recycle waste in the forest for 10 full cycles. Route the residual to the waste drain.',1,10,90,'cycles'],
 ['Silent treatment',3,'vent','Vent 7 units of gas in the basin. Keep pressure below 40.',2,7,95,'gas'],
 ['A cultured response',3,'healing','Deliver 14 SCFA to the basin healing socket.',2,14,120,'SCFA'],
 ['Patch notes',4,'repair','Deliver 12 mucus to the distal barrier. Keep bloom below 35.',3,12,110,'mucus'],
 ['The night watch',4,'defence','Supply a defensive colony in the basin for 24 full meals.',2,24,100,'meals'],
 ['Room for dessert',5,'mixer','Run the Cradle mixer for 28 full cycles. Make room in your storage.',0,28,85,'cycles'],
 ['An inside job',6,'adaptive','Keep every district at 80 recovery or better for 60 seconds total without changing any lines.',-1,60,90,'seconds']
]
function topology(c){return c.zones.map(z=>z.links.map(l=>l.id).join('.')).join('/')}
export function accept(c,id){
 const r=requests[id]
 if(!r||c.job||c.trial!==null||c.result==='loss'||c.stage<r[1]||c.medals?.includes(id)||r[4]>=0&&!c.zones[r[4]]?.visited)return false
 c.job={id,work:0,left:r[6],topology:topology(c)};c.receipt=null
 return true
}
export function fulfil(c,signal){
 const j=c.job
 if(!j||c.trial!==null)return
 const [name,,kind,,loc,goal]=requests[j.id],z=c.zones[loc]
 j.left-=.25
 if(loc<0){
  if(topology(c)!==j.topology)j.left=0
  else if(c.zones.slice(0,4).every(q=>q.recovery>=80))j.work+=.25
 }else if((kind!=='vent'||z.pressure<40)&&(kind!=='repair'||z.bloom<35)){
  j.work+=z.nodes.reduce((n,a)=>n+(a.kind===kind?a.rate*.25:0),0)
 }
 const ok=j.work>=goal-1e-6
 if(!ok&&j.left>0)return
 if(ok){
  c.medals??=[];c.medals.push(j.id);c.points++;c.zones[c.at].bio+=18
 }
 c.receipt={id:j.id,ok,work:j.work}
 c.reports.unshift(name+(ok?' · Completed · +18 biomass and 1 AP':' · Retry available'))
 c.reports.length=Math.min(c.reports.length,12)
 c.job=null;signal(ok?'paid':'expired')
}
