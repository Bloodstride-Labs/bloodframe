import {readFile} from 'node:fs/promises'
import {createInterface} from 'node:readline'
import {createHash} from 'node:crypto'
import {availableParallelism,cpus,endianness} from 'node:os'
import {createCsvPool} from '../web/parallel.mjs'

const raw=await readFile(process.argv[2])
const expected=process.argv[3]
const names=['row','customer','amount']
const workers=Math.min(12,availableParallelism())
if(endianness()!=='LE')throw Error('Use a little-endian host')
const start=performance.now()
const pool=await createCsvPool({workers,shared:true})
const setup=performance.now()-start
try{
  console.log(JSON.stringify({engine:'Bloodframe Wasm',version:process.version,cpu:cpus()[0].model,workers,setup_ms:setup}))
  for await(const line of createInterface({input:process.stdin})){
    if(line!=='parse')break
    const t=performance.now()
    const result=await pool.numericCsv(raw,names,{maxRows:1000000})
    const elapsed=performance.now()-t
    const digest=createHash('sha256').update(result.values).digest('hex')
    if(result.length!==1000000||digest!==expected)throw Error('Unexpected matrix')
    console.log(JSON.stringify(elapsed))
  }
}finally{await pool.close()}
