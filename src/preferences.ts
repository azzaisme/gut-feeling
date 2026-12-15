// Device choices override legacy save fields only after a player changes them.
export const choices={
 fov:[65,70,75,80,85,90,95,100],
 sensitivity:[.5,.75,1,1.25,1.5,1.75,2],
 scale:[.85,1,1.15,1.3],
 quality:[.75,1,1.25,1.5]
}
export function cycle(key:keyof typeof choices,current:number){
 const list=choices[key]
 return list[(list.indexOf(current)+1)%list.length]
}
export function options(raw,coarse=false,reduced=false){
 const data=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{}
 const result:any={fps:false,economy:coarse,still:reduced,scale:1,fov:75,sensitivity:1,bindings:{}}
 for(const [key,list] of Object.entries(choices))if(list.includes(data[key]))result[key]=data[key]
 for(const key of ['fps','economy','still','invert','reach','quiet','sound','captions','silent'])
  if(typeof data[key]==='boolean')result[key]=data[key]
 if(Number.isFinite(data.volume)&&data.volume>=0&&data.volume<=1)result.volume=data.volume
 // A swap is a permutation. A partial or duplicate map can strand an action.
 const map=data.bindings
 if(map&&typeof map==='object'&&!Array.isArray(map)){
  const keys=Object.keys(map)
  if(keys.every(k=>/^(Key[A-Y]|AltLeft|Space|Tab)$/.test(k)&&keys.includes(map[k]))&&
     new Set(Object.values(map)).size===keys.length)result.bindings={...map}
 }
 return result
}
