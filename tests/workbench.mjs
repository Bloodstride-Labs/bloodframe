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
