import {build} from 'esbuild'
import {cpSync,copyFileSync} from 'node:fs'
cpSync('public','dist',{recursive:true})
for(const [name,w] of [['fredoka',600],['nunito',700],['nunito',900]]){
 const p='node_modules/@fontsource/'+name+'/'
 copyFileSync(p+'files/'+name+'-latin-'+w+'-normal.woff2','dist/'+name+w+'.woff2')
 copyFileSync(p+'LICENSE','dist/'+name+'-license.txt')
}
copyFileSync('node_modules/three/LICENSE','dist/three-license.txt')
await build({entryPoints:['src/main.ts'],bundle:true,minify:true,format:'esm',outfile:'dist/game.js',target:'es2022'})
await build({entryPoints:['classic/main.ts'],bundle:true,minify:true,format:'esm',outfile:'dist/classic.js',target:'es2022'})
