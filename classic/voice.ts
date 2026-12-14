import lines from './lines.json' with {type:'json'}
import {narrator as createNarrator} from '../src/voice.ts'

// Classic has its own recipes. Only use a recording if the words also match.
export function narrator(book,enabled){
 return createNarrator(book,enabled,lines)
}
