import assert from 'node:assert/strict'
import {createCsvPool} from '../web/parallel.mjs'
import {load} from '../node.mjs'

const api=await load()
const names=['row','delta','amount']
const encode=text=>new TextEncoder().encode(text)
const rows=Array.from({length:3217},(_,i)=>[
  i, i%5===0?-2147483648:i%7===0?2147483647:i-512,
  (i*7919)%123456789-45000
])
const expected=Int32Array.from(rows.flat())

for(const workers of [1,4])for(const shared of [false,true]){
  const pool=await createCsvPool({workers,shared})
  try{
    for(const d of [',','\t',';','|']){
      for(const eol of ['\n','\r\n']){
        const lines=rows.map((r,i)=>r.map((v,j)=>((i+j)%3===0?'"'+v+'"':String(v))).join(d))
        const raw=Buffer.from('skip'+[names.join(d),...lines].join(eol)+'END').subarray(4,-3)
        const saved=Buffer.from(raw)
        const result=await pool.numericCsv(raw,names,{delimiter:d,maxRows:rows.length})
        assert.deepEqual(raw,saved)
        assert.equal(result.length,rows.length)
        assert.deepEqual(result.values,expected)
        assert.deepEqual(result.values,api.numericCsv(raw,names,{delimiter:d}).values)
        await assert.rejects(pool.numericCsv(raw,names,{delimiter:d,maxRows:rows.length-1}),/budget/)
      }
    }
    for(const bad of ['0,12,3,4','0,01,3','0,,3','0,1,"3','1,2,-0','1,2,2147483648','1,2,42x','3,4,5\rX','1,2,"3\n4"']){
      const raw=encode('row,delta,amount\n1,2,3\n'+bad+'\n5,6,7')
      await assert.rejects(pool.numericCsv(raw,names))
    }
    const good=encode('row,delta,amount\n1234567,-1234,1\n')
    assert.equal((await pool.numericCsv(encode('row,delta,amount'),names)).length,0)
    const task=pool.numericCsv(good,names)
    const overlap=pool.numericCsv(good,names)
    good.fill(0)
    await assert.rejects(overlap,/busy/)
    const completed=await task
    const saved=completed.values.slice()
    assert.deepEqual([...saved],[1234567,-1234,1])
    await pool.numericCsv(encode('row,delta,amount\n7,8,9'),names)
    assert.deepEqual(completed.values,saved)
  }finally{await pool.close()}
  await assert.rejects(pool.numericCsv(encode('a\n1'),['a']),/closed/)
}
await assert.rejects(createCsvPool({workers:0}))
await assert.rejects(createCsvPool({workers:17}))
const pending=await createCsvPool({workers:2})
const work=pending.numericCsv(encode('a\n'+'1\n'.repeat(5000)),['a'])
const closing=pending.close()
await assert.rejects(work,/closed/)
await closing
console.log('Shared and transferable CSV workers passed boundaries, isolation, budget and termination checks')
