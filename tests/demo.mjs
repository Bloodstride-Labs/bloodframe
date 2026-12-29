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
  minimum:{value:'20',defaultValue:'20'},window:{value:'7',defaultValue:'7'},
  'reset-demo':{},cut:{},width:{},picked:{},summary:{},
  sample:table(),groups:table(),series:{fills:[],getContext(){return {
    clearRect:()=>this.fills=[],fillRect:(...args)=>this.fills.push(args)
  }}}
}
globalThis.document={activeElement:null,getElementById:id=>fields[id]}
globalThis.fetch=async url=>new Response(await readFile(url))
await import('../web/demo.mjs')
const {minimum,sample,groups,picked}=fields
const initial=structuredClone(groups.rows)
const initialFills=structuredClone(fields.series.fills)
const page=await readFile(new URL('../web/index.html',import.meta.url),'utf8')
assert.match(page,/<button id="reset-demo" type="button">Reset controls<\/button>/)
assert.equal(typeof fields['reset-demo'].onclick,'function')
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

minimum.value='90'
fields.window.value='2'
minimum.oninput()
fields.window.oninput()
assert.equal(sample.rows.length,0)
assert.equal(fields.width.value,2)
fields['reset-demo'].click=()=>fields['reset-demo'].onclick()
globalThis.document.activeElement=fields['reset-demo']
fields['reset-demo'].click()
assert.equal(minimum.value,minimum.defaultValue)
assert.equal(fields.window.value,fields.window.defaultValue)
assert.equal(fields.cut.value,20)
assert.equal(fields.width.value,7)
assert.equal(globalThis.document.activeElement,fields['reset-demo'])
assert.deepEqual(groups.rows,initial)
assert.deepEqual(fields.series.fills,initialFills)
assert.equal(sample.rows.length,10)
console.log('Demo reset restores defaults, recomputes results and keeps the reset control focused')
