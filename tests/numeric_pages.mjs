import assert from 'node:assert/strict'
import {load} from '../node.mjs'

const api=await load()
const names=['time','value']
const encoder=new TextEncoder()
const bytes=s=>encoder.encode(s)
const source=bytes('time,value\r\n-2147483648,"1"\r\n0,2\n123456789,0\r\n3,-9\n4,2147483647')
const reference=api.numericCsv(source,names)
async function collect(chunks,options={},fields=names){
  let n=0
  const data=[]
  for await(const page of api.numericCsvBatches(chunks,fields,options)){
    assert.equal(page.offset,n)
    assert.deepEqual(page.names,fields)
    assert.equal(page.values.length,page.length*fields.length)
    assert.ok(page.length>0)
    n+=page.length
    data.push(...page.values)
  }
  return Int32Array.from(data)
}
for(const size of [1,29,30,36,51,1024]){
  for(let cut=0;cut<=source.length;cut++){
    assert.deepEqual(await collect([source.subarray(0,cut),new Uint8Array(),source.subarray(cut)],
      {blockBytes:size,maxRows:5}),reference.values)
  }
}
async function* singleBytes(input){
  const buf=new Uint8Array(1)
  for(const v of input){buf[0]=v;yield buf}
}
assert.deepEqual(await collect(singleBytes(source),{blockBytes:32}),reference.values)
assert.deepEqual(await collect(singleBytes(bytes('北|β\n1|-4\n')),{delimiter:'|'},['北','β']),Int32Array.of(1,-4))
for(const end of ['','\n','\r\n'])assert.equal((await collect([bytes('time,value'+end)])).length,0)
for(const text of ['','time,','time,value\r','time,value\n1,','time,value\n01,2',
  'time,value\n-0,4','time,value\n1,3\n2,4\r','time,value\n1,2\n3,4\n5,2147483648\n',
  'time,value\n1,"2\n3"\n','time,value\n'+'4'.repeat(60)]){
  await assert.rejects(collect(singleBytes(bytes(text)),{blockBytes:29}))
}
await assert.rejects(collect([source],{blockBytes:30,maxRows:4}),/budget/)
await assert.rejects(collect([source],{maxRows:0}),/budget/)
await assert.rejects(collect([source],{blockBytes:0}),/block size/)
await assert.rejects(collect([source],{blockBytes:4194305}),/block size/)
await assert.rejects(collect([source],{delimiter:'!'}))
await assert.rejects(collect(['not bytes']),/byte chunks/)
let pulls=0,closed=0
async function* pages(){
  try{
    pulls++
    yield bytes('time,value\n'+'1,2\n'.repeat(50))
    pulls++
    yield bytes('8,9\n')
  }finally{closed++}
}
let held
for await(const page of api.numericCsvBatches(pages(),names,{blockBytes:32})){
  held=page
  break
}
assert.deepEqual([pulls,closed],[1,1])
const abort=new AbortController()
const reader=api.numericCsvBatches(pages(),names,{blockBytes:32,signal:abort.signal})
await reader.next()
abort.abort(Error('cancelled'))
await assert.rejects(reader.next(),/cancelled/)
assert.deepEqual([pulls,closed],[2,2])
await assert.rejects(collect(pages(),{signal:abort.signal}),/cancelled/)
assert.deepEqual([pulls,closed],[2,2])
assert.deepEqual(held.values,Int32Array.from({length:16},(_,i)=>1+i%2))
console.log('All split points, offsets, UTF-8 headers, reused buffers, limits and cancellation passed')
