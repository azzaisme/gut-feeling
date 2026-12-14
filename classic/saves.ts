import {campaign} from './campaign.ts'

export const slots=[1,2,3]
const lastKey='gut-feeling:last-slot'
function key(i){
 if(!slots.includes(i))throw Error('Unknown slot')
 // Keep the original key for the first campaign so upgrading never needs a second copy.
 return i===1?'gut-feeling:v4':'gut-feeling:v4:slot-'+i
}
export function saves(storage){
 function raw(i){
  return storage.getItem(key(i))??(i===1?storage.getItem('gut-feeling:v3'):null)
 }
 function read(i){
  const token=raw(i)
  if(token===null)return {token,data:null}
  let data
  try{
   data=JSON.parse(token)
   if(!data.book&&data.state?.ver===3)data.book=campaign(data.state)
   const b=data.book
   if(!b.zones[b.at]?.nodes||!b.seen||!b.history||!data.player||!Number.isInteger(b.stage))throw Error()
  }catch{return {token,broken:true,data:null}}
  return {token,data}
 }
 function write(i,data,expected){
  if(raw(i)!==expected)throw Error('This save changed in another tab. Reload to use its latest progress.')
  const token=JSON.stringify({...data,savedAt:Date.now()})
  storage.setItem(key(i),token)
  try{storage.setItem(lastKey,String(i))}catch{}
  return token
 }
 function current(){
  const last=Number(storage.getItem(lastKey))
  return [last,...slots].find(i=>slots.includes(i)&&read(i).data)||slots.find(i=>raw(i)===null)||1
 }
 return {read,write,current}
}
