import test from 'node:test'
import assert from 'node:assert/strict'
import {mouseLook} from '../src/mouselook.ts'
function rig(){
 const doc=new EventTarget(),canvas={},log=[]
 const fire=k=>doc.dispatchEvent(new Event(k))
 const move=()=>doc.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:12,movementY:-5}))
 const grant=()=>{doc.pointerLockElement=canvas;fire('pointerlockchange')}
 doc.exitPointerLock=()=>{doc.pointerLockElement=null;fire('pointerlockchange')}
 canvas.requestPointerLock=grant
 const mouse=mouseLook(doc,canvas,{available:()=>true,mode:m=>log.push(m),pause:()=>log.push('paused'),turn:(x,y)=>log.push([x,y])})
 return {mouse,doc,canvas,log,move,grant}
}
test('relative mouse motion without a button, intentional menu release and resume',()=>{
 const {mouse,log,move}=rig()
 mouse.acquire();move();mouse.release();move();mouse.acquire();move()
 assert.deepEqual(log,['locked',[12,-5],'cursor','locked',[12,-5]])
})
test('browser escape pauses once and a late grant cannot steal menu input',()=>{
 const {mouse,doc,canvas,log,grant}=rig()
 mouse.acquire();doc.exitPointerLock()
 assert.deepEqual(log,['locked','cursor','paused'])
 canvas.requestPointerLock=()=>{}
 mouse.acquire();mouse.release();grant()
 assert.equal(doc.pointerLockElement,null)
 assert.equal(log.filter(x=>x==='paused').length,1)
})
test('rejected and unsupported pointer lock both enable window mouse look',async()=>{
 const {mouse,canvas,log}=rig()
 canvas.requestPointerLock=()=>Promise.reject(Error('denied'))
 mouse.acquire();await Promise.resolve();mouse.release()
 delete canvas.requestPointerLock;mouse.acquire()
 assert.deepEqual(log,['window','cursor','window'])
})
