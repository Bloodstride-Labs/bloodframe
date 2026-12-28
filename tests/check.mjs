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

for(let n=0;n<100;n++){
  const values=Int32Array.from({length:n+1},()=>next()|0).subarray(1)
  const valid=Uint8Array.from({length:n},()=>next()%3)
  const ids=Uint32Array.from({length:n*2},()=>next()%n)
  const result=f.gather(values,ids,valid)
  assert.deepEqual([...result.values],Array.from(ids,i=>values[i]))
  assert.deepEqual([...result.valid],Array.from(ids,i=>valid[i]))
}
{
  const values=Int32Array.of(7,8,0), ids=Uint32Array.of(9,2,1,0,2).subarray(1)
  const picked=f.gather(values,ids,new Uint8Array(3))
  assert.deepEqual([...picked.valid],[0,0,0,0])
  assert.deepEqual([...f.gather(values,ids).valid],[1,1,1,1])
  assert.deepEqual([...picked.values],[0,8,7,0])
  assert.throws(()=>f.gather(values,Uint32Array.of(1,3)),RangeError)
  assert.throws(()=>f.gather(values,ids,new Uint8Array(1)),RangeError)
  assert.throws(()=>f.gather(values,Int32Array.of(-1)),TypeError)
  assert.throws(()=>f.gather(new Int32Array(),Uint32Array.of(0)),RangeError)
}
console.log('100 gather reference cases and boundary checks passed')

for(let n=0;n<100;n++){
  const v=Int32Array.from({length:n},()=>next()%21-10)
  const flags=Uint8Array.from(v,()=>next()%3)
  const real=v.filter((_,i)=>flags[i])
  assert.deepEqual(f.profile(v,flags),{rows:n,missing:n-real.length,zeros:real.filter(x=>x===0).length,
    min:real.length?Math.min(...real):null,max:real.length?Math.max(...real):null})
}
assert.equal(f.profile(Int32Array.of(0,0)).zeros,2)
assert.equal(f.profile(Int32Array.of(0,0),new Uint8Array(2)).min,null)
assert.throws(()=>f.profile(Int32Array.of(1),new Uint8Array(2)))

for(const length of [...Array(100).keys(),127,128,129,1023,1024,1025,32769]){
  const v=Int32Array.from({length:length+1},(_,i)=>i%13===0?-2147483648:i%17===0?2147483647:(next()%11)-5).subarray(1)
  const ok=Uint8Array.from(v,()=>next()%3)
  const original=v.slice()
  for(const descending of [true,false])for(const nulls of ['first','last']){
    const expected=Array.from(v.keys()).sort((a,b)=>{
      if(!ok[a]&&!ok[b])return 0
      if(!ok[a]||!ok[b])return (!ok[a]?1:-1)*(nulls==='last'?1:-1)
      return (v[a]-v[b])*(descending?-1:1)
    })
    const ids=f.order(v,ok,{descending,nulls})
    assert.deepEqual([...ids],expected)
    assert.deepEqual(f.gather(v,ids,ok).valid,Uint8Array.from(expected,i=>ok[i]))
  }
  assert.deepEqual(v,original)
}
assert.deepEqual([...f.order(Int32Array.of(8,2,8))],[1,0,2])
assert.deepEqual([...f.order(Int32Array.of(3,1),new Uint8Array(2))],[0,1])
assert.throws(()=>f.order(Int32Array.of(1),undefined,{nulls:'middle'}))
assert.throws(()=>f.order(Int32Array.of(1),Uint8Array.of(0,1)))
console.log('428 stable order cases passed')
