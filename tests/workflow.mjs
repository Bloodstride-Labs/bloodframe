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

const orders=[
  {region:'A/B',category:'C',amount:null},{region:'A',category:'B/C',amount:0},
  {region:'A/B',category:'C',amount:''},{region:'A',category:'B/C',amount:0},
  {region:'South',category:'D',amount:-5},{region:'South',category:'D',amount:12}]
const report2=run(orders,'region','amount','category')
assert.deepEqual(report2.total,{count:4,sum:'7'})
assert.equal(report2.details.length,3)
assert.equal(report2.quality[0].missingPercent,100)
assert.equal(report2.quality[1].zeros,2)
assert.deepEqual(report2.groups[0],{group:'A/B',count:0,sum:'0',min:null,max:null})
assert.equal(report2.groups[1].min,0)
assert.equal(JSON.parse(JSON.stringify(report2)).details[2].sum,'7')
assert.throws(()=>run(orders,'region','amount','absent'))
assert.deepEqual(run([],'region','amount','category').total,{count:0,sum:'0'})

// Keep the README example executable from a fresh checkout.
await import('../examples/first-run.mjs')
