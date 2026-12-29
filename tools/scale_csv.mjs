// Existing streaming plan and optional bulk reader on the same in-memory CSV.
import {load} from '../node.mjs'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const raw=await readFile(process.argv[2])
const names=['row','customer','amount']
const api=await load()
const plan=api.plan(names.map(name=>({name,type:'int32'})))
const n=1000000
async function stream(){
  const values=new Int32Array(3*n)
  let at=0
  for await(const batch of plan.csv([raw])){
    const [a,b,c]=names.map(name=>batch.column(name).values)
    for(let i=0;i<a.length;i++){
      values[at++]=a[i]
      values[at++]=b[i]
      values[at++]=c[i]
    }
  }
  assert.equal(at,3*n)
  return values
}
const reference=await stream()
const runs={}
for(const mode of ['stream','bulk']){
  if(mode==='bulk'&&!api.numericCsv)continue
  const data=[]
  for(let i=-1;i<7;i++){
    const start=performance.now()
    const values=mode==='stream'?await stream():api.numericCsv(raw,names,{maxRows:n}).values
    const ms=performance.now()-start
    assert.deepEqual(values,reference)
    if(i>=0)data.push(ms)
  }
  runs[mode]={samples_ms:data,median_ms:data.toSorted((a,b)=>a-b)[3]}
}
console.log(JSON.stringify({node:process.version,runs}))
