import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {cpSync,copyFileSync,readFileSync,readdirSync} from 'node:fs'
cpSync('public','dist',{recursive:true})
for(const [name,w] of [['fredoka',600],['nunito',700],['nunito',900]]){
 const p='node_modules/@fontsource/'+name+'/'
 copyFileSync(p+'files/'+name+'-latin-'+w+'-normal.woff2','dist/'+name+w+'.woff2')
 copyFileSync(p+'LICENSE','dist/'+name+'-license.txt')
}
copyFileSync('node_modules/three/LICENSE','dist/three-license.txt')
// A new take can have the same filename and text as the previous voice.
const audioHash=createHash('sha256')
for(const name of readdirSync('public/voice').filter(n=>n.endsWith('.mp3')).sort()){
 audioHash.update(name).update(readFileSync('public/voice/'+name))
}
const define={__VOICE_VERSION__:JSON.stringify(audioHash.digest('hex').slice(0,16))}
await build({define,entryPoints:['src/main.ts'],bundle:true,minify:true,format:'esm',outfile:'dist/game.js',target:'es2022'})
await build({define,entryPoints:['classic/main.ts'],bundle:true,minify:true,format:'esm',outfile:'dist/classic.js',target:'es2022'})
