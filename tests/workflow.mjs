import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {run} from '../tools/analyze.mjs'
const raw=await readFile(new URL('../examples/input.json',import.meta.url))
const input=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw))

const report=run(input)
assert.deepEqual(report.profile,{rows:4,missing:1,zeros:1,min:-3,max:12})
assert.deepEqual(report.groups[1],{group:'West',count:2,sum:'-3',min:-3,max:0})
assert.equal(run([{region:'A',amount:null}]).groups[0].min,null)
assert.throws(()=>run([{region:'A',amount:2147483648}]))
assert.deepEqual(run([]).groups,[])

console.log('bloodframe workflow checks passed')
