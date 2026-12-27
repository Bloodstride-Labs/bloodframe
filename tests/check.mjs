import {createBloodframe} from '../web/bloodframe.mjs'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const f=await createBloodframe(await readFile(new URL('../web/bloodframe.wasm',import.meta.url)))
let seed=433
const next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0
for(let i=0;i<300;i++){
  const n=i%116, width=1+next()%21,g=1+next()%9
  const v=Int32Array.from({length:n},()=>next()%85-42)
  const k=Uint32Array.from(v,()=>next()%g), valid=Uint8Array.from(v,()=>next()%5)
  const ids=f.select(v,-12,30,valid)
  assert.deepEqual([...ids],Array.from(v.keys()).filter(j=>valid[j]&&v[j]>=-12&&v[j]<=30))
  const rows=f.group(k,v,ids,g)
  for(let j=0;j<g;j++){
    const a=[...ids].filter(x=>k[x]===j).map(x=>v[x])
    const exp=a.length?[a.length,a.reduce((x,y)=>x+y),Math.min(...a),Math.max(...a)]:[0,0,0,0]
    assert.deepEqual([...rows.slice(4*j,4*j+4)],exp.map(BigInt))
  }
  const rolling=f.rolling(v,width,valid)
  for(let j=0;j<n;j++){
    const a=Array.from(v).filter((x,r)=>r<=j&&r>j-width&&valid[r])
    assert.equal(rolling[2*j],BigInt(a.reduce((x,y)=>x+y,0)))
    assert.equal(rolling[2*j+1],BigInt(a.length))
  }
}
assert.throws(()=>f.select(Int32Array.of(1),7,4))
assert.throws(()=>f.rolling(Int32Array.of(1),0))
assert.throws(()=>f.group(Uint32Array.of(0),Int32Array.of(1),Uint32Array.of(1),1))
console.log('300 differential cases passed for selection, grouping and rolling windows')
