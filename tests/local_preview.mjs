import assert from 'node:assert/strict'
import {load} from '../node.mjs'
const api=await load()
const preview=api.localPreview()
const saved=globalThis.fetch
globalThis.fetch=()=>{ throw Error('Network access during local preview') }
try{
  const result=await preview.open(new Blob(['id,note,amount\r\n001,"one,\ntwo",0\r\n002,,-5']))
  assert.deepEqual(result,{names:['id','note','amount'],rows:[['001','one,\ntwo','0'],['002',null,'-5']],truncated:false})
  const csv=n=>new Blob(['value\n'+'1\n'.repeat(n)])
  assert.equal((await preview.open(csv(20))).truncated,false)
  const more=await preview.open(csv(21))
  assert.equal(more.truncated,true)
  assert.equal(more.rows.length,20)
  for(const bad of ['a,a\n1,2','x,y\n1','x\n"open','a\n'+'x'.repeat(65537)]){
    await assert.rejects(preview.open(new Blob([bad])))
  }
  await assert.rejects(preview.open(csv(1),{limit:21}))
  let stops=0
  class Pending extends Blob{
    stream(){return new ReadableStream({cancel(){stops++}})}
  }
  const first=preview.open(new Pending())
  const second=preview.open(csv(1))
  await assert.rejects(first,{name:'AbortError'})
  assert.deepEqual((await second).rows,[['1']])
  const third=preview.open(new Pending())
  preview.cancel()
  await assert.rejects(third,{name:'AbortError'})
  assert.equal(stops,2)
  class More extends Blob{
    stream(){
      return new ReadableStream({
        start(controller){controller.enqueue(new TextEncoder().encode('x\n'+'2\n'.repeat(21)))},
        cancel(){stops++}
      })
    }
  }
  assert.equal((await preview.open(new More())).truncated,true)
  assert.equal(stops,3)
  console.log('Local-only CSV preview, 20-row limit and replacement cancellation passed')
}finally{globalThis.fetch=saved}
