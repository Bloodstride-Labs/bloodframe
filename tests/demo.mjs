import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

function table(){
  return {rows:[],replaceChildren(){this.rows=[]},insertRow(){
    const cells=[]
    this.rows.push(cells)
    return {insertCell(){const c={};cells.push(c);return c}}
  }}
}
const fields={
  order:{value:'source'},
  minimum:{value:'20'},window:{value:'7'},cut:{},width:{},picked:{},summary:{},
  sample:table(),groups:table(),series:{getContext(){return {clearRect(){},fillRect(){}}}}
}
globalThis.document={getElementById:id=>fields[id]}
globalThis.fetch=async url=>new Response(await readFile(url))
await import('../web/demo.mjs')
const {minimum,sample,groups,picked}=fields
const initial=structuredClone(groups.rows)
const expected=Array.from({length:120},(_,i)=>[i,(i*41+i*i*13)%107-20])
  .filter(([i,v])=>i%13!==0&&v>=20)
assert.deepEqual(sample.rows.map(r=>[+r[0].textContent,+r[2].textContent]),expected.slice(0,10))
assert.match(picked.textContent,new RegExp('10 of '+expected.length+' matches'))
minimum.value='90'
minimum.oninput()
assert.equal(sample.rows.length,0)
assert.match(picked.textContent,/No readings/)
minimum.value='20'
minimum.oninput()
assert.equal(sample.rows.length,10)
assert.deepEqual(groups.rows,initial)
console.log('Source row preview, missing readings, empty filter and restoration passed')

for(const mode of ['asc','desc']){
  fields.order.value=mode
  fields.order.onchange()
  const ordered=expected.slice().sort((a,b)=>(mode==='asc'?1:-1)*(a[1]-b[1]))
  assert.deepEqual(sample.rows.map(r=>[+r[0].textContent,+r[2].textContent]),ordered.slice(0,10))
  assert.deepEqual(groups.rows,initial)
}
