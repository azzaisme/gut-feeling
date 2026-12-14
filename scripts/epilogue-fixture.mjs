// UI-only fixture. The natural production path through the first eight
// projects and all relays is tested separately by soak.mjs --relays.
import {campaign,openWorld} from '../src/campaign.ts'
import {parseSave} from '../src/saves.ts'
const book=campaign()
book.stage=book.zones[0].stage=6
openWorld(book)
book.result='win'
book.relics=Array.from({length:8},(_,i)=>i)
book.seen.intro=true
for(const z of book.zones){
 z.visited=true
 if(z.voyage)Object.assign(z.voyage,{relay:true,level:5,charted:[1,2,3,4,5]})
}
const packet={book,player:{x:0,y:1.79,z:6.66,yaw:0,pitch:0,vy:0},quality:1,zoom:1}
console.log(JSON.stringify(parseSave(JSON.stringify(packet))))
