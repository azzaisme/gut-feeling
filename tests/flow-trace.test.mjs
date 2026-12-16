import{test}from'node:test'
import assert from'node:assert/strict'
import{terminalNames}from'../src/flowTrace.ts'
test('trace follows one cargo through branching distributors, not other resources',()=>{
 const nodes=[{id:1,kind:'digester'},{id:2,kind:'fork'},{id:3,kind:'colony'},{id:4,kind:'uptake'},{id:5,kind:'vent'}]
 const links=[{from:1,to:2,key:'sugar'},{from:2,to:3,key:'sugar'},{from:2,to:4,key:'sugar'},{from:2,to:5,key:'gas'}]
 assert.deepEqual(terminalNames({nodes,links},links[0]),['Generalist','Tissue uptake'])
})
test('a recirculating branch cannot obscure a terminal on the other branch',()=>{
 const nodes=[{id:1,kind:'digester'},{id:2,kind:'fork'},{id:3,kind:'relay'},{id:4,kind:'uptake'}]
 const links=[{from:1,to:2,key:'sugar'},{from:2,to:3,key:'sugar'},{from:3,to:2,key:'sugar'},{from:2,to:4,key:'sugar'}]
 assert.deepEqual(terminalNames({nodes,links},links[0]),['Tissue uptake'])
})
