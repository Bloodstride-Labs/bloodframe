import assert from 'node:assert/strict'
import {load} from '../node.mjs'

const api=await load(), encoder=new TextEncoder()
const schema=['amount','shop'].map(name=>({name,type:'int32'}))
const plan=api.plan(schema,{aggregate:{by:'shop',value:'amount'}})
const bytes=encoder.encode('\uFEFFshop,notes,amount\r\n1,"Zoë, ""Z""",4\r\n,skip,66\r\n1,"a\r\nb",-2\r\n2,北,\r\n3,ok,0')
for(let i=0;i<=bytes.length;i++){
  const pages=plan.csv([bytes.subarray(0,i),bytes.subarray(i)],{batchRows:2})
  const {state,inputRows,batchCount}=await plan.reduce(pages)
  assert.deepEqual([...state.labels],[1,2,3])
  assert.deepEqual([...state.stats],[2n,2n,-2n,4n,0n,0n,0n,0n,1n,0n,0n,0n])
  assert.equal(inputRows,5)
  assert.equal(batchCount,3)
}
const parse=(text,opts)=>plan.reduce(plan.csv([encoder.encode(text)],opts))
assert.equal((await parse('shop,amount')).batchCount,0)
const custom=await parse('amount|shop\nNA|1\n-2147483648|1\n2147483647|1',{delimiter:'|',nullMarker:'NA'})
assert.deepEqual([...custom.state.stats],[2n,-1n,-2147483648n,2147483647n])
for(const [input,pattern,opts] of [
  ['',/header/],['shop,x',/Missing CSV/],['shop,amount,shop',/unique/],
  ['shop,amount\n2',/width at row 2/],['shop,amount\n1,2\n2,003',/row 3, column 2/,{batchRows:1}],
  ['shop,amount\n1,2147483648',/Invalid int32/],['shop,amount\n"abc',/Truncated/],
  ['shop,amount\n1,2',/batchRows/,{batchRows:0}],['shop,amount\n1,2',/nullMarker/,{nullMarker:1}],
  ['shop,amount\n1,"0000000000000000000"',/maxRecordBytes at row 2/,{maxRecordBytes:12}],
  ['shop,amount\n1,2',/option/,{typo:2}],['x,'.repeat(1024)+'z',/1024/]
])await assert.rejects(parse(input,opts),pattern)
await assert.rejects(plan.reduce(plan.csv([Uint8Array.of(0xc2)])))
await assert.rejects(plan.reduce(plan.csv(['text'])),/byte chunks/)

let closed=false
async function* pages(){
  try{
    yield encoder.encode('shop,amount\n1,2\n3,4\n')
    assert.fail('source should be closed before the next pull')
  }finally{closed=true}
}
const abort=new AbortController()
const stream=plan.csv(pages(),{batchRows:1,signal:abort.signal})
const {value}=await stream.next()
assert.equal(value.column('shop').values[0],1)
assert.throws(()=>value.column('unused'),/outside scan/)
abort.abort(Error('stopped'))
await assert.rejects(stream.next(),/stopped/)
assert.equal(closed,true)

const projection=api.plan(schema,{project:['amount']})
const blocks=[]
for await(const b of projection.csv([encoder.encode('amount,notes\n1,a\n2,b\n3,z')],{batchRows:2})){
  blocks.push(b)
}
assert.deepEqual([...blocks[0].column('amount').values],[1,2])
assert.deepEqual([...blocks[1].column('amount').values],[3])
assert.throws(()=>blocks[0].column('notes'),/outside scan/)
// Check output pages even when quoted text spans the scanner's internal slice.
const long=await parse('shop,desc,amount\n-3,"'+'é'.repeat(65536)+'",0\n')
assert.deepEqual([...long.state.stats],[1n,0n,0n,0n])
// Exceed the buffered reader's file limit without allocating a complete CSV.
const part=encoder.encode(('3,"'+'x'.repeat(1000)+'",1\r\n').repeat(500))
function* large(){
  yield encoder.encode('shop,comment,amount\r\n')
  for(let i=0;i<48;i++)yield part
}
const big=await plan.reduce(plan.csv(large(),{batchRows:64}))
assert.equal(big.batchCount,375)
assert.deepEqual([...big.state.stats],[24000n,24000n,1n,1n])
console.log('CSV scan boundaries, selective columns, invalid data and cancellation passed')
