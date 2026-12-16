// Written alongside, rather than over, the recorded performance. No new save fields.
export const shifts=[
 ['The empty chair','Gary’s been eating toast on the couch since he got sick. Tonight he wants to sit at the table. Start small: feed one living colony.'],
 ['The first appetite','He just asked what was for dinner. Keep a second colony fed instead of asking the first one to do all the work.'],
 ['Something worth keeping','He’s set the table early. Turn the fibre we’ve been throwing away into food for the lining; give the gas somewhere else to go.'],
 ['A little room to breathe','He’s stayed at the table long enough to finish a whole conversation. Patch the sore spots before the next meal.'],
 ['Set something aside','Dinner won’t wait for a perfect factory. Store a little food and water now so the colonies can eat after he goes to sleep.'],
 ['Dinner service','The plates are down. Watch what backs up at dinner, then see if the old network can keep working when the food stops.']
]
const close=['The ordinary morning','Breakfast. Keys. Out the door. No one upstairs noticed the little world that stayed awake to make it possible.']
export function shiftStory(c){
 const n=Math.max(1,Math.min(shifts.length,c.stage||1))
 const entries=shifts.slice(0,n)
 if(c.result==='win')entries.push(close)
 return entries
}
