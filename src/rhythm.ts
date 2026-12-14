// Simulation seconds. The same clock drives the inlet, forecast and visible flow.
export const surge=z=>z.time%60<20
export const secondsLeft=z=>Math.ceil((surge(z)?20:60)-z.time%60)
export function tideLabel(z){
 if(![4,8,11].includes(z.index))return null
 return rhythm(z)[0]+' · '+secondsLeft(z)+'s'
}
export function rhythm(z){
 const high=surge(z),until=secondsLeft(z)
 switch(z.index){
 case 1:return ['Hydration',z.hydration,'Keep guilds supplied with water to raise the canopy.']
 case 2:return ['Gas pressure',z.pressure,'Connect gas to a working vent to lower pressure.']
 case 3:return ['Lining',z.lining,'Supply the barrier socket with mucus and drain waste.']
 case 4:return [high?'Syrup surge':'Lean tide',null,(high?'Food ×2.2':'Food ×0.62')+' for '+until+' s. '+(high?'Store the excess.':'Open reserves.')]
 case 5:return ['Double water',null,'Water ×2 and food ×0.68. Watch the food buffer.']
 case 6:return ['Gas pressure',z.pressure,'Pressure rises by an extra 1.32/s. Keep vents fed.']
 case 7:return ['Lantern Choir',null,'Guild demand falls by 5%. Boost digestion with enzymes.']
 case 8:return [high?'Reservoir filling':'Low water',null,(high?'Water ×2':'Water ×0.42')+' for '+until+' s. Guild demand is 12% higher.']
 case 9:return ['Protein feast',null,'The meal is 45% amino and only 7% lipid. Save lipid for glands.']
 case 10:return ['Reef bloom',z.bloom,'Patch growth ×1.6. Repair the lining and feed defenders.']
 case 11:return [high?'Heart surge':'Quiet beat',null,(high?'Water ×1.4 and +2.4 pressure/s':'Water ×0.46 and +0.2 pressure/s')+' for '+until+' s.']
 default:return null
 }
}
