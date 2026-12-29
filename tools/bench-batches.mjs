// Each measurement runs in a fresh process. maxRSS includes Node and Wasm.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {cpus} from 'node:os'
import {load} from '../node.mjs'

const total=16384
const widths=[1,64,4096]
function* source(width){
  for(let offset=0;offset<total;offset+=width){
    const length=Math.min(width,total-offset)
    yield {length,column(name){
      const values=new Int32Array(length)
      for(let j=0;j<length;j++){
        const i=offset+j
        values[j]=name==='shop'?i%32-16:i%997-498
      }
      return {values}
    }}
  }
}
async function run(width){
  assert.ok(widths.includes(width))
  const api=await load()
  const schema=['shop','amount'].map(name=>({name,type:'int32'}))
  const query=api.plan(schema,{where:[{name:'amount',min:0}],aggregate:{by:'shop',value:'amount'}})
  const start=performance.now()
  const result=await query.reduce(source(width),{maxBatchRows:width,maxGroups:32})
  const elapsed=performance.now()-start, rssKiB=process.resourceUsage().maxRSS
  // Independent reference, outside the measurement.
  const ref=Array.from({length:32},()=>[0,0,Infinity,-Infinity])
  for(let i=0;i<total;i++){
    const value=i%997-498
    if(value<0)continue
    const state=ref[i%32]
    state[0]++
    state[1]+=value
    state[2]=Math.min(value,state[2])
    state[3]=Math.max(value,state[3])
  }
  const {state,selectedRows,inputRows,batchCount,peakBatchBytes,bytesRead}=result
  assert.equal(inputRows,total)
  assert.equal(selectedRows,ref.reduce((sum,s)=>sum+s[0],0))
  assert.deepEqual([...state.labels],ref.map((_,i)=>i-16))
  assert.deepEqual([...state.stats],ref.flat().map(BigInt))
  return {width,inputRows,selectedRows,batchCount,peakBatchBytes,bytesRead,
          groupBytes:state.labels.byteLength+state.stats.byteLength,ms:+elapsed.toFixed(2),rssKiB}
}
if(process.argv[2]){
  console.log(JSON.stringify(await run(Number(process.argv[2]))))
}else{
  const runs=[]
  for(let trial=0;trial<3;trial++){
    for(const width of widths){
      const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),String(width)],{encoding:'utf8'})
      if(child.status!==0)throw child.error??Error(child.stderr)
      runs.push(JSON.parse(child.stdout))
    }
  }
  console.log(process.version,process.platform,process.arch,cpus()[0]?.model)
  console.table(runs)
}
