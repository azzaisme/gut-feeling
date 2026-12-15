// Only milestones that cannot be inferred from the factory belong in saves.
import {connected,get,linkInfo} from './sim.ts'

export function startShift(c){
 c.shift={walk:0,turn:0,checked:false}
}
export function lesson(c){
 const s=c.shift,z=c.zones[0]
 if(!s||c.at!==0||c.trial!==null||c.result)return null
 const [collector,digester]=z.nodes
 const out=key=>z.links.find(l=>l.from===digester.id&&l.key===key)
 const wire=(step,key,a,b,why)=>({step,key,a,b,why})
 if(!z.harvests&&!connected(z,digester,'food'))return {step:1}
 if(!connected(z,digester,'food'))return wire(2,'food',collector,digester,'The collector catches Gary’s meals.')
 if(s.walk<1)return {step:3}
 if(s.turn<.24)return {step:4}
 if(!s.checked)return {step:5,a:digester}
 const socket=(a,key)=>z.nodes.find(n=>n.kind==='uptake'&&linkInfo(z,a,n,key).from)
 if(!out('amino'))return wire(6,'amino',digester,socket(digester,'amino'),'Tissue takes nutrients to Gary.')
 const lipid=out('lipid')
 const store=lipid?get(z,lipid.to):z.nodes.find(n=>n.kind==='vacuole'&&n.key==='lipid'&&linkInfo(z,digester,n,'lipid').from)
 if(!lipid&&!store)return {step:7}
 if(!lipid)return wire(8,'lipid',digester,store,'The tank holds extra lipid.')
 if(store?.kind==='vacuole'&&!z.links.some(l=>l.from===store.id))
  return wire(9,'lipid',store,socket(store,'lipid'),'Give the tank an outlet before it fills.')
 if(!out('fibre'))return wire(10,'fibre',digester,z.nodes.find(n=>n.kind==='overflow'&&linkInfo(z,digester,n,'fibre').from),'A full output stops digestion.')
 return {step:11,a:digester}
}

export function coaching(l,{mobile,pad=false,locked,keys,move,mode,resource,src,label}){
 if(pad){
  switch(l.step){
   case 1:return ['Gather a green bud','Right stick to aim at a bud. Press A to gather.']
   case 3:return ['Walk a metre','Move with the left stick. Try a step to the side.']
   case 4:return ['Look around','Use the right stick to find the orange digester.']
   case 5:case 11:return [l.step===5?'Trace the food':'Check the flow','View opens Production. Use the D-pad to highlight Digester and A to inspect.']
   case 7:return ['Grow a lipid tank',mode==='vacuole'&&resource==='lipid'?'Aim at open ground with the right stick. Press A to grow.':'Press Y for Grow. Use the D-pad and A to choose Vacuole, then lipid.']
  }
 }
 if(mobile){
  switch(l.step){
   case 5:case 11:return [l.step===5?'Trace the food':'Check the flow','In Production, tap Digester.','Open production']
   case 7:return ['Lipid tank',mode==='vacuole'&&resource==='lipid'?'Tap clear ground to grow.':'Choose Vacuole, then lipid.','Choose vacuole']
  }
 }
 const use=mobile?'Tap':locked?'Aim and click':'Click'
 switch(l.step){
 case 1:return ['Gather a green bud',mobile?'Tap a bud for 6 biomass.':use+' a glowing bud for 6 biomass. You’ll spend it on storage.','Select scanner']
 case 3:return ['Walk a metre',mobile?'Push the left stick to walk around the bud.':'Use '+move+' to walk. Try a step to the side.']
 case 4:return ['Look around',mobile?'Drag outside the stick to turn. Find the orange digester.':(locked?'Move the mouse':'Drag the view')+' or use the arrow keys. Find the orange digester.']
 case 5:return ['Trace the food','Open Production and select Digester. Check which outputs still need a line.','Open production']
 case 7:return ['Grow a lipid tank',mode==='vacuole'&&resource==='lipid'?use+' open ground. Green fits. Red means move the tank.':'Choose Vacuole, then lipid. It costs 6 biomass.','Choose vacuole']
 case 11:return ['Check the flow','Open Production and inspect the Digester again. Check its output levels.','Open production']
 }
 const {a,b,key,why}=l
 if(!b)return ['Free an outlet',pad?'Press View for Production. Check for an occupied socket.':'Check Production for an occupied socket. Unlink it or route through storage.','Open production']
 const first=src===a?b:src===b?a:null
 const title=l.step===2?'Feed the digester':l.step===9?'Drain the tank':'Route '+key
 if(pad)return [title,first?'Aim at '+label(first)+' and press A.':(mode==='link'?'':'X for Link. ')+'Aim with the right stick. Press A on '+label(a)+', then '+label(b)+'.']
 if(mobile)return [title,first?'Tap '+label(first)+'.':(mode==='link'?'':'Tap Link. ')+label(a)+' → '+label(b)+'.','Link by list']
 const how=first?use+' '+label(first)+' to finish.':(mode!=='link'?(mobile?'Tap Link':'Press '+keys('KeyF'))+', then select ':'Select ')+label(a)+' → '+label(b)+'.'
 return [title,why+' '+how,'Link by list']
}

// The player may have built ahead, so read the current pipes for the puzzle.
export function traceOutputs(z,digester){
 return ['sugar','amino','lipid','fibre'].map(key=>{
  const line=z.links.find(l=>l.from===digester.id&&l.key===key)
  return {key,destination:line&&get(z,line.to),moved:line?.count>0}
 })
}
