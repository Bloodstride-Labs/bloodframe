import assert from 'node:assert/strict'
import {load} from '@bloodstride-labs/bloodframe'
const api=await load()
assert.deepEqual([...api.quality(Uint32Array.of(0),Int32Array.of(0),1)],[1,0,1])
import {run} from '@bloodstride-labs/bloodframe/workflow'
assert.equal(typeof run,'function')
assert.throws(()=>api.quality(Uint32Array.of(1),Int32Array.of(0),1))

const plan=api.plan([{name:'id',type:'int32'}],{project:['id']})
assert.equal(plan.runBatch({length:1,column(){return {values:Int32Array.of(42)}}}).columns[0].values[0],42)

for await(const result of plan.batches([{length:1,column:()=>({values:Int32Array.of(7)})}])){
  assert.equal(result.columns[0].values[0],7)
}

const source=[new TextEncoder().encode('note,id\nabc,10\n')]
const scanned=await plan.batches(plan.csv(source)).next()
assert.equal(scanned.value.columns[0].values[0],10)

const compact=api.partialGroups(Int32Array.of(7,7),Int32Array.of(2147483647,2147483647))
assert.deepEqual([...compact.stats],[2n,4294967294n,2147483647n,2147483647n])

const numeric=api.numericCsv(new TextEncoder().encode('a,b\n2,0\n'),['a','b'])
assert.deepEqual([...numeric.values],[2,0])

import {createCsvPool} from '@bloodstride-labs/bloodframe/parallel'
const pool=await createCsvPool({workers:2})
try{
  const result=await pool.numericCsv(new TextEncoder().encode('x\n-1234567\n89123456\n'),['x'])
  assert.deepEqual([...result.values],[-1234567,89123456])
}finally{await pool.close()}

const pages=[]
for await(const page of api.numericCsvBatches([new TextEncoder().encode('x\n-7\n0')],['x'])){
  pages.push(...page.values)
}
assert.deepEqual(pages,[-7,0])
