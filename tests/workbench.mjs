import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {execute} from '../web/workbench/operation.mjs'
import {config} from '../web/workbench/config.mjs'
const sample=Object.fromEntries(config.fields.map(f=>[f.id,f.value]))
const check=(values={})=>execute({...sample,sample:true,...values},url=>readFile(url))
const result=await check()
assert.ok(result.report!==undefined||result.file)

assert.equal(result.rows.length,6)
assert.deepEqual(result.rows.map(x=>x.right),[0,1,null,0,1,null])
assert.equal(result.report.left.order[0],'001')
assert.equal((await check({how:'anti'})).rows.length,2)
await assert.rejects(check({key:'order'}))

console.log('Bloodframe workbench checks passed')

const orders=await check({mode:'orders'})
const fixture=JSON.parse(await readFile(new URL('../examples/orders.expected.json',import.meta.url)))
assert.deepEqual(orders.report.groups,fixture.groups)
assert.deepEqual(orders.report.accepted.map(r=>r.source),fixture.accepted)
assert.deepEqual(orders.report.rejected.map(r=>[r.source,r.reason]),fixture.rejected)
assert.equal((await check({mode:'orders',policy:'first'})).report.accepted[0].amount,80)
assert.equal((await check({mode:'orders',orders:'event,region,amount\n1,A,'})).rows.length,0)
await assert.rejects(check({mode:'orders',orders:'event,region,amount\n1,A,x'}))
const {createBloodframe}=await import('../web/bloodframe.mjs')
const api=await createBloodframe(await readFile(new URL('../web/bloodframe.wasm',import.meta.url)))
const source=[]
for(const file of orders.audit){
  const reader=api.csvReader()
  reader.push(new TextEncoder().encode(file))
  const t=reader.finish()
  source.push(...t.column('source').values)
  if(file===orders.audit[0]){
    assert.equal(t.column('region').values[0],'West, HQ')
    assert.equal(t.column('amount').values[0],0)
  }else assert.equal(t.column('amount').valid[2],0)
}
assert.deepEqual(source.sort(),[0,1,2,3,4,5,6])
