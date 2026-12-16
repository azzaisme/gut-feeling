// The first district settles at 55 before a viable colony raises its ceiling.
// Keep the opening clear, then stagger growth across the playable range.
export function cradleGrowth(zone:{index:number,recovery:number},title=false){
 if(title||zone.index!==0)return 1
 return Math.max(0,Math.min(1,(zone.recovery-55)/35))
}

// Start a fresh view at its own health. Ease live changes in either direction
// without carrying the title or the previous save into a newly loaded world.
export function recoveryView(){
 let previous,wasTitle=false,amount=0
 return (zone,title:boolean,still:boolean,dt:number)=>{
  const target=cradleGrowth(zone,title)
  if(zone!==previous||title!==wasTitle||still)amount=target
  else amount+=(target-amount)*(1-Math.exp(-1.6*dt))
  if(Math.abs(target-amount)<.001)amount=target
  previous=zone
  wasTitle=title
  return amount
 }
}

export function sprout(growth:number,start:number){
 const u=Math.max(0,Math.min(1,(growth-start)/.19))
 return u*u*(3-2*u)
}
// Authored order and a stable spread keep each patch in the same place
// when recovery falls and rises again.
export const patchSize=(growth:number,i:number)=>sprout(growth,.74*((i*13)%31)/31)
export const neighbourSize=(growth:number,i:number)=>i===0?.78+.22*growth:sprout(growth,.09+.07*(i-1))
