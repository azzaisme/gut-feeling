// Run after the build. A stale file left in dist would also go to itch.
import {readdirSync,statSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
function files(dir){
 return readdirSync(dir,{recursive:true}).filter(name=>statSync(dir+'/'+name).isFile()).sort()
}
const copied=files('public'), shipped=files('dist')
const generated=['game.js','classic.js','fredoka600.woff2','nunito700.woff2','nunito900.woff2','fredoka-license.txt','nunito-license.txt','three-license.txt']
assert.deepEqual(shipped,[...copied,...generated].sort(),'Missing or unexpected distribution files')
const hash=createHash('sha256')
let bytes=0
for(const name of shipped){
 const data=readFileSync('dist/'+name)
 assert.ok(data.length>0,name)
 assert.ok(!/(^|\/)\.|\.(env|map|pem|key)$/i.test(name),name)
 if(copied.includes(name))assert.ok(data.equals(readFileSync('public/'+name)),name)
 if(name.endsWith('.html')){
  for(const [,url] of data.toString().matchAll(/(?:src|href)="([^"]+)"/g))
   assert.ok(shipped.includes(url.split(/[?#]/)[0]),url)
 }
 bytes+=data.length
 hash.update(name+'\0'+data.length+'\0').update(data)
}
console.log(shipped.length,'files,',bytes,'bytes, SHA-256',hash.digest('hex'))
