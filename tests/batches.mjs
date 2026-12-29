import assert from 'node:assert/strict'
import {load} from '../node.mjs'

const api=await load()
const schema=['key','amount','flag'].map(name=>({name,type:'int32'}))
const where=[{name:'flag',min:1}]
const agg=api.plan(schema,{where,aggregate:{by:'key',value:'amount'}})
const rows=api.plan(schema,{where,project:['amount']})
const count=4111
const keys=Int32Array.from({length:count},(_,i)=>i%9-4)
const amounts=Int32Array.from(keys,(_,i)=>i%31-15)
const flags=Int32Array.from(keys,(_,i)=>Number(i%3!==1))
const keyValid=Uint8Array.from(keys,(_,i)=>Number(i%17!==0))
const valid=Uint8Array.from(keys,(k,i)=>Number(i%7!==0 && k!==2))
function batch(start,n){
  const end=start+n
  const data={
    key:{values:keys.subarray(start,end),valid:keyValid.subarray(start,end)},
    amount:{values:amounts.subarray(start,end),valid:valid.subarray(start,end)},
    flag:{values:flags.subarray(start,end)}
  }
  return {length:n,column:name=>data[name]}
}
async function* source(width){
  yield batch(0,0)
  for(let i=0;i<count;i+=width)yield batch(i,Math.min(count-i,width))
}

const ref=new Map(), expected=[]
for(let i=0;i<count;i++){
  if(!flags[i])continue
  expected.push(i)
  if(!keyValid[i])continue
  if(!ref.has(keys[i]))ref.set(keys[i],[])
  if(valid[i])ref.get(keys[i]).push(amounts[i])
}
const labels=[...ref.keys()].sort((a,b)=>a-b)
const stats=labels.flatMap(key=>{
  const arr=ref.get(key)
  return arr.length?[arr.length,arr.reduce((a,b)=>a+b,0),Math.min(...arr),Math.max(...arr)]:[0,0,0,0]
}).map(BigInt)
for(const width of [1,64,4096]){
  const result=await agg.reduce(source(width),{maxBatchRows:width,maxRows:count,maxGroups:9})
  assert.deepEqual([...result.state.labels],labels)
  assert.deepEqual([...result.state.stats],stats)
  assert.equal(result.selectedRows,expected.length)
  assert.equal(result.inputRows,count)
  assert.equal(result.peakBatchRows,width)
  assert.equal(result.peakBatchBytes,width*14)
  assert.equal(result.batchCount,1+Math.ceil(count/width))
  assert.equal(result.bytesRead,width===1?count*4+expected.length*10:count*14)
  const ids=[]
  for await(const {offset,ids:local,columns} of rows.batches(source(width))){
    for(const [j,id] of local.entries()){
      ids.push(offset+id)
      assert.equal(columns[0].valid[j],valid[offset+id])
      if(columns[0].valid[j])assert.equal(columns[0].values[j],amounts[offset+id])
    }
  }
  assert.deepEqual(ids,expected)
}

const empty=await agg.reduce([],{maxRows:0,maxGroups:0})
assert.equal(empty.batchCount,0)
assert.equal(empty.state.labels.length,0)
assert.equal(empty.state.stats.length,0)
await assert.rejects(rows.reduce([]),/aggregate/)
for(const [limits,reason] of [
  [{maxGroups:1},/maxGroups/],[{maxBatchRows:1},/maxBatchRows/],
  [{maxRows:3},/maxRows/],[{maxBatchBytes:27},/maxBatchBytes/],
  [{maxBatchBytes:7},/maxBatchBytes/],[{maxBatchRows:1000001},/maxBatchRows/],
  [{maxGroups:-1},/maxGroups/],[{maxRows:1.2},/maxRows/],[{limit:1},/option/]
]){
  let closed=false
  function* limited(){
    try{yield batch(2,2);yield batch(5,2)}
    finally{closed=true}
  }
  await assert.rejects(agg.reduce(limited(),limits),reason)
  if(limits.maxGroups===1||limits.maxRows===3||limits.maxBatchBytes===27)assert.equal(closed,true)
}
await assert.rejects(agg.reduce([batch(2,1),batch(3,1)],{maxGroups:1}),/maxGroups/)
await assert.rejects(agg.reduce([null]),/Invalid batch/)
await assert.rejects(agg.reduce([{length:1,column(){throw Error('source unavailable')}}]),/source unavailable/)
let reads=0,closed=0
async function* tracked(){
  try{
    reads++
    yield batch(2,2)
    reads++
    yield batch(5,2)
  }finally{closed++}
}
for await(const output of rows.batches(tracked())){
  assert.equal(output.offset,0)
  break
}
assert.deepEqual([reads,closed],[1,1])
const controller=new AbortController()
const iterator=rows.batches(tracked(),{signal:controller.signal})
await iterator.next()
controller.abort(Error('cancelled'))
await assert.rejects(iterator.next(),/cancelled/)
await assert.rejects(agg.reduce(tracked(),{signal:controller.signal}),/cancelled/)
assert.deepEqual([reads,closed],[2,2])
const reused=Int32Array.of(7)
const data={length:1,column:()=>({values:reused})}
const first=await rows.batches([data]).next()
reused[0]=12
assert.equal(first.value.columns[0].values[0],7)
console.log('Batch boundaries, nulls, offsets, cancellation, cleanup and resource limits passed')
