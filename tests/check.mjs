import {createBloodframe} from '../web/bloodframe.mjs'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const f=await createBloodframe(await readFile(new URL('../web/bloodframe.wasm',import.meta.url)))
let seed=433
const next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0
for(let i=0;i<300;i++){
  const n=i%116, width=1+next()%21,g=1+next()%9
  const v=Int32Array.from({length:n},()=>next()%85-42)
  const k=Uint32Array.from(v,()=>next()%g), valid=Uint8Array.from(v,()=>next()%5)
  const ids=f.select(v,-12,30,valid)
  assert.deepEqual([...ids],Array.from(v.keys()).filter(j=>valid[j]&&v[j]>=-12&&v[j]<=30))
  const rows=f.group(k,v,ids,g)
  for(let j=0;j<g;j++){
    const a=[...ids].filter(x=>k[x]===j).map(x=>v[x])
    const exp=a.length?[a.length,a.reduce((x,y)=>x+y),Math.min(...a),Math.max(...a)]:[0,0,0,0]
    assert.deepEqual([...rows.slice(4*j,4*j+4)],exp.map(BigInt))
  }
  const rolling=f.rolling(v,width,valid)
  for(let j=0;j<n;j++){
    const a=Array.from(v).filter((x,r)=>r<=j&&r>j-width&&valid[r])
    assert.equal(rolling[2*j],BigInt(a.reduce((x,y)=>x+y,0)))
    assert.equal(rolling[2*j+1],BigInt(a.length))
  }
}
assert.throws(()=>f.select(Int32Array.of(1),7,4))
assert.throws(()=>f.rolling(Int32Array.of(1),0))
assert.throws(()=>f.group(Uint32Array.of(0),Int32Array.of(1),Uint32Array.of(1),1))
console.log('300 differential cases passed for selection, grouping and rolling windows')

{
  const valuesBuffer=Int32Array.of(99,3,-2,0,88)
  const keysBuffer=Uint32Array.of(99,0,1,1,88)
  const validBuffer=Uint8Array.of(9,1,0,1,8)
  const idsBuffer=Uint32Array.of(99,0,2,88)
  const values=valuesBuffer.subarray(1,4),keys=keysBuffer.subarray(1,4)
  const valid=validBuffer.subarray(1,4),ids=idsBuffer.subarray(1,3)
  const guarded=[valuesBuffer.slice(),keysBuffer.slice(),validBuffer.slice(),idsBuffer.slice()]

  assert.deepEqual([...f.select(values,0,3,valid)],[0,2])
  assert.deepEqual([...f.group(keys,values,ids,3)],[1n,3n,3n,3n,1n,0n,0n,0n,0n,0n,0n,0n])
  assert.deepEqual([...f.rolling(values,2,valid)],[3n,1n,3n,1n,0n,1n])
  assert.deepEqual([valuesBuffer,keysBuffer,validBuffer,idsBuffer],guarded)
}

for(let n=0;n<100;n++){
  const values=Int32Array.from({length:n+1},()=>next()|0).subarray(1)
  const valid=Uint8Array.from({length:n},()=>next()%3)
  const ids=Uint32Array.from({length:n*2},()=>next()%n)
  const result=f.gather(values,ids,valid)
  assert.deepEqual([...result.values],Array.from(ids,i=>values[i]))
  assert.deepEqual([...result.valid],Array.from(ids,i=>valid[i]))
}
{
  const values=Int32Array.of(7,8,0), ids=Uint32Array.of(9,2,1,0,2).subarray(1)
  const picked=f.gather(values,ids,new Uint8Array(3))
  assert.deepEqual([...picked.valid],[0,0,0,0])
  assert.deepEqual([...f.gather(values,ids).valid],[1,1,1,1])
  assert.deepEqual([...picked.values],[0,8,7,0])
  assert.throws(()=>f.gather(values,Uint32Array.of(1,3)),RangeError)
  assert.throws(()=>f.gather(values,ids,new Uint8Array(1)),RangeError)
  assert.throws(()=>f.gather(values,Int32Array.of(-1)),TypeError)
  assert.throws(()=>f.gather(new Int32Array(),Uint32Array.of(0)),RangeError)
}
console.log('100 gather reference cases and boundary checks passed')

for(let n=0;n<100;n++){
  const v=Int32Array.from({length:n},()=>next()%21-10)
  const flags=Uint8Array.from(v,()=>next()%3)
  const real=v.filter((_,i)=>flags[i])
  assert.deepEqual(f.profile(v,flags),{rows:n,missing:n-real.length,zeros:real.filter(x=>x===0).length,
    min:real.length?Math.min(...real):null,max:real.length?Math.max(...real):null})
}
assert.equal(f.profile(Int32Array.of(0,0)).zeros,2)
assert.equal(f.profile(Int32Array.of(0,0),new Uint8Array(2)).min,null)
assert.throws(()=>f.profile(Int32Array.of(1),new Uint8Array(2)))

for(const length of [...Array(100).keys(),127,128,129,1023,1024,1025,32769]){
  const v=Int32Array.from({length:length+1},(_,i)=>i%13===0?-2147483648:i%17===0?2147483647:(next()%11)-5).subarray(1)
  const ok=Uint8Array.from(v,()=>next()%3)
  const original=v.slice()
  for(const descending of [true,false])for(const nulls of ['first','last']){
    const expected=Array.from(v.keys()).sort((a,b)=>{
      if(!ok[a]&&!ok[b])return 0
      if(!ok[a]||!ok[b])return (!ok[a]?1:-1)*(nulls==='last'?1:-1)
      return (v[a]-v[b])*(descending?-1:1)
    })
    const ids=f.order(v,ok,{descending,nulls})
    assert.deepEqual([...ids],expected)
    assert.deepEqual(f.gather(v,ids,ok).valid,Uint8Array.from(expected,i=>ok[i]))
  }
  assert.deepEqual(v,original)
}
assert.deepEqual([...f.order(Int32Array.of(8,2,8))],[1,0,2])
assert.deepEqual([...f.order(Int32Array.of(3,1),new Uint8Array(2))],[0,1])
assert.throws(()=>f.order(Int32Array.of(1),undefined,{nulls:'middle'}))
assert.throws(()=>f.order(Int32Array.of(1),Uint8Array.of(0,1)))
console.log('428 stable order cases passed')

{
  const csv=new TextEncoder().encode('\uFEFFid,name,amount\r\n001,"Zoë, ""Z""",7\r\n002,"a\r\nb",\r\n003,北,-2')
  for(let i=0;i<=csv.length;i++){
    const reader=f.csvReader()
    reader.push(csv.subarray(0,i))
    reader.push(csv.subarray(i))
    const t=reader.finish()
    assert.deepEqual(t.schema.map(c=>c.type),['utf8','utf8','int32'])
    assert.deepEqual(t.column('name').values,['Zoë, "Z"','a\r\nb','北'])
    assert.deepEqual([...t.column('amount').valid],[1,0,1])
    assert.throws(()=>reader.finish())
  }
  const parse=text=>{
    const r=f.csvReader()
    for(const byte of new TextEncoder().encode(text))r.push(Uint8Array.of(byte))
    return r.finish()
  }
  assert.deepEqual(parse('a,b\n"",x\n1,').column('b').values,['x',''])
  assert.equal(parse('k\n1\n2\nx').schema[0].type,'utf8')
  for(const bad of ['','a,a\n1,2','a,b\n1','a\nx"','a\n"x"z'])assert.throws(()=>parse(bad))
  const truncated=new TextEncoder().encode('a\n"bad')
  for(let i=0;i<=truncated.length;i++){
    const r=f.csvReader()
    r.push(truncated.slice(0,i));r.push(truncated.slice(i))
    assert.throws(()=>r.finish(),/Truncated/)
  }
  const r=f.csvReader()
  r.push(Uint8Array.of(0xc2))
  assert.throws(()=>r.finish())
  assert.throws(()=>f.fromRows([['id'],['001']],{types:{id:'int32'}}),/row 2, column 1/)
  assert.throws(()=>f.table([{name:'a',type:'utf8',values:['s']},{name:'b',type:'int32',values:new Int32Array()}]))
  const left=parse('key\n7\n2\n7'),right=parse('key\n7\n7')
  left.column('key').values.fill(0)
  assert.deepEqual([...left.join(right,'key',{how:'left'})],[0,0,0,1,1,-1,2,0,2,1])
  assert.throws(()=>left.join(right,'key',{maxRows:3}))
  assert.throws(()=>f.join(new Int32Array(50000),new Int32Array(50000)))
  for(let k=0;k<200;k++){
    const a=Int32Array.from({length:k%39},()=>next()%11-5)
    const b=Int32Array.from({length:k%23},()=>next()%9-4)
    const lv=Uint8Array.from(a,()=>next()%3),rv=Uint8Array.from(b,()=>next()%3)
    for(const how of ['inner','left','anti']){
      const expected=[]
      a.forEach((x,i)=>{
        let matched=false
        b.forEach((y,j)=>{
          if(lv[i]&&rv[j]&&x===y){
            matched=true
            if(how!=='anti')expected.push(i,j)
          }
        })
        if(!matched&&how!=='inner')expected.push(i,-1)
      })
      assert.deepEqual([...f.join(a,b,{leftValid:lv,rightValid:rv,how})],expected)
    }
  }
  console.log('CSV split boundaries, schema checks and 600 differential joins passed')
}

for(let n=0;n<120;n++){
  const keys=Int32Array.from({length:n},()=>next()%8)
  const ok=Uint8Array.from(keys,()=>next()%3)
  for(const policy of ['first','last']){
    const expected=new Map()
    for(let i=0;i<n;i++)if(ok[i]&&(policy==='last'||!expected.has(keys[i])))expected.set(keys[i],i)
    assert.deepEqual([...f.unique(keys,ok,policy)],Array.from(keys.keys()).filter(i=>!ok[i]||expected.get(keys[i])===i))
  }
}
assert.deepEqual([...f.required(4,[Uint8Array.of(1,0,1,1),Uint8Array.of(1,1,0,1)])],[0,3])
assert.deepEqual([...f.required(2,[undefined,new Uint8Array()])],[0,1])
assert.deepEqual([...f.required(4,[new Uint8Array(4)])],[])
assert.throws(()=>f.required(2,[new Uint8Array(1)]))
const batch=f.csvReader()
for(const part of ['event\n9\n4\n','9\n2'])batch.push(new TextEncoder().encode(part))
assert.deepEqual([...f.unique(batch.finish().column('event').values)],[1,2,3])
console.log('240 duplicate-policy comparisons and required-field checks passed')

for(let n=0;n<100;n++){
  const keys=Uint32Array.from({length:n},(_,i)=>i%5)
  const valid=Uint8Array.from(keys,(_,i)=>i%3)
  const values=Int32Array.from(keys,(_,i)=>i%7-3)
  const counts=f.quality(keys,values,6,valid)
  const expected=new Uint32Array(18)
  for(let i=0;i<n;i++){
    expected[keys[i]*3]++
    if(!valid[i])expected[keys[i]*3+1]++
    else if(values[i]===0)expected[keys[i]*3+2]++
  }
  assert.deepEqual(counts,expected)
}

{
  const opts={nullMarker:'NULL',delimiter:'|',types:{code:'utf8',amount:'int32'}}
  const src=f.fromRows([['code','amount'],['01|α','0'],['','NULL'],['a"\nb','-1']],opts)
  const reader=f.csvReader(opts)
  for(const chunk of src.csvChunks({...opts,batchRows:1}))for(const byte of chunk)reader.push(Uint8Array.of(byte))
  const copy=reader.finish()
  for(const name of ['code','amount'])assert.deepEqual(copy.column(name),src.column(name))
  assert.throws(()=>[...src.csvChunks()],/Ambiguous/)
  assert.throws(()=>[...src.csvChunks({delimiter:'+'})])
}

{
  const opts={types:{'name, with comma':'utf8',amount:'int32'}}
  const source=f.fromRows([['name, with comma','amount']],opts)
  const reader=f.csvReader(opts)
  for(const chunk of source.csvChunks())reader.push(chunk)
  const roundTrip=reader.finish()
  assert.deepEqual(roundTrip.schema,[
    {name:'name, with comma',type:'utf8'},
    {name:'amount',type:'int32'}
  ])
  assert.deepEqual(roundTrip.column('name, with comma').values,[])
  assert.deepEqual(roundTrip.column('amount').values,new Int32Array())
  assert.deepEqual([...roundTrip.column('name, with comma').valid],[])
  assert.deepEqual([...roundTrip.column('amount').valid],[])
}

{
  const g=Uint32Array.of(0,1,0,0,1),c=Uint32Array.of(1,0,1,2,0)
  const v=Int32Array.of(3,-4,-3,100,-4),ok=Uint8Array.of(1,1,1,0,1)
  const result=f.pivot(g,c,v,2,3,{valid:ok})
  assert.deepEqual([...result.rows],[0,2,1,2,0,0])
  assert.deepEqual([...result.counts],[0,2,0,2,0,0])
  assert.deepEqual([...result.sums],[0n,0n,0n,-8n,0n,0n])
  const extremes=f.pivot(
    Uint32Array.of(0,0,0,0,0),
    Uint32Array.of(0,0,1,1,2),
    Int32Array.of(2147483647,2147483647,-2147483648,-2147483648,123),
    1,3,{valid:Uint8Array.of(1,1,1,1,0)}
  )
  assert.deepEqual([...extremes.rows],[2,2,1])
  assert.deepEqual([...extremes.counts],[2,2,0])
  assert.deepEqual([...extremes.sums],[4294967294n,-4294967296n,0n])
  assert.deepEqual(f.topByGroup(g,v,3,2,ok),[[0,2],[1,4],[]])
  assert.throws(()=>f.pivot(g,c,v,2,3,{maxCells:5}))
  assert.throws(()=>f.pivot(g,c,v,2,2))
  for(let t=0;t<100;t++){
    const a=Uint32Array.from({length:100},()=>next()%7)
    const b=Int32Array.from(a,()=>next()%25-12)
    const ids=f.topByGroup(a,b,7,4)
    for(let i=0;i<7;i++)assert.deepEqual(ids[i],Array.from(a.keys()).filter(j=>a[j]===i).sort((j,k)=>b[k]-b[j]).slice(0,4))
  }
}

{
  const t=f.fromRows([['id','a','b'],['X','1','3'],['Y','2',''],['Z','1','2'],['W','1','2']])
  const options={where:[{name:'a',min:1}],orderBy:[{name:'a'},{name:'b',descending:true}],project:['id','b']}
  const page=t.query({...options,offset:1,limit:2})
  assert.equal(page.total,4)
  assert.deepEqual([...page.ids],[2,3])
  assert.deepEqual(page.table.column('id').values,['Z','W'])
  assert.deepEqual([...t.query({orderBy:[{name:'b',nulls:'first'}]}).ids],[1,2,3,0])
  assert.equal(t.query({where:[{name:'a',min:9}]}).table.length,0)
  assert.throws(()=>t.query({where:[{name:'id'}]}))
  assert.throws(()=>t.query({project:['b','b']}))
}

{
  const l=f.fromRows([['id','name'],['1','one'],['2','two'],['','missing']])
  const r=f.fromRows([['code','name','price'],['1','A','0'],['1','B',''],['','C','4']])
  const {table,pairs}=l.merge(r,'id',{rightKey:'code',how:'left'})
  assert.deepEqual([...pairs],[0,0,0,1,1,-1,2,-1])
  assert.deepEqual(table.column('right_name').values,['A','B','',''])
  assert.deepEqual([...table.column('right_price').valid],[1,0,0,0])
  assert.deepEqual(l.merge(r,'id',{rightKey:'code',how:'anti'}).table.column('name').values,['two','missing'])
  assert.throws(()=>l.merge(r,'id',{rightKey:'code',prefix:''}))
  assert.throws(()=>l.merge(r,'id',{rightKey:'code',maxCells:3}))
  const empty=l.merge(r,'id',{rightKey:'code',include:['price']}).table
  assert.equal(empty.length,2)
}

// Group A has zero, null, null. Its last two windows have the same sum but different valid counts.
{
  const keys=Uint32Array.of(0,1,0,1,0,1)
  const values=Int32Array.of(0,5,99,7,99,11)
  const valid=Uint8Array.of(1,1,0,1,0,1)
  const got=f.groupedRolling(keys,values,2,2,valid)
  assert.deepEqual([...got],[
    0n,1n, 5n,1n,
    0n,1n, 12n,2n,
    0n,0n, 18n,2n
  ])
}

{
  for(let k=0;k<160;k++){
    const keys=Uint32Array.from({length:k},()=>next()%9)
    const values=Int32Array.from(keys,()=>next()|0)
    const valid=Uint8Array.from(keys,()=>next()%3?1:0)
    const width=k%11+1
    const got=f.groupedRolling(keys,values,10,width,valid)
    const queues=Array.from({length:10},()=>[])
    for(let i=0;i<keys.length;i++){
      const q=queues[keys[i]]
      q.push(valid[i]?values[i]:null)
      if(q.length>width)q.shift()
      const keep=q.filter(v=>v!==null)
      assert.equal(got[2*i],BigInt(keep.reduce((a,b)=>a+b,0)))
      assert.equal(got[2*i+1],BigInt(keep.length))
    }
  }
  assert.throws(()=>f.groupedRolling(Uint32Array.of(2),Int32Array.of(3),2,1))
}

// Compare the bounded heaps with a separate stable full sort of each group.
for(let trial=0;trial<750;trial++){
  const n=trial%181,groups=1+next()%19,k=[0,1,2,8,100,0xffffffff][trial%6]
  const values=Int32Array.from({length:n+2},()=>next()%11-5).subarray(1,n+1)
  if(n>=2){values[0]=-2147483648;values[1]=2147483647}
  const keys=Uint32Array.from(values,()=>next()%groups)
  const keyValid=Uint8Array.from(values,()=>next()%7)
  const valid=Uint8Array.from(values,()=>next()%5)
  for(let i=0;i<n;i++)if(!keyValid[i])keys[i]=0xffffffff
  const saved=[keys.slice(),values.slice(),keyValid.slice(),valid.slice()]
  const got=f.groupedTopK(keys,values,groups,k,{keyValid,valid})
  const ids=[],offsets=[0]
  for(let g=0;g<groups;g++){
    const rows=[...values.keys()].filter(i=>keyValid[i]&&keys[i]===g&&valid[i])
    ids.push(...rows.sort((a,b)=>values[b]-values[a]).slice(0,k))
    offsets.push(ids.length)
  }
  assert.deepEqual([...got.ids],ids)
  assert.deepEqual([...got.offsets],offsets)
  assert.deepEqual([keys,values,keyValid,valid],saved)
}
{
  const keys=Uint32Array.of(0,1,0,1,0), amounts=Int32Array.of(5,0,5,-2,7)
  const top=f.groupedTopK(keys,amounts,3,2)
  assert.deepEqual([...top.ids],[4,0,1,3])
  assert.deepEqual([...top.offsets],[0,2,4,4])
  assert.deepEqual([...f.gather(amounts,top.ids).values],[7,5,0,-2])
  assert.throws(()=>f.groupedTopK(keys,amounts,1,2))
  assert.throws(()=>f.groupedTopK(keys,amounts,2,1,{valid:Uint8Array.of(1)}))
  assert.throws(()=>f.groupedTopK(keys,amounts,2,1,{keyValid:new Int32Array(5)}))
  assert.throws(()=>f.groupedTopK(keys,amounts,2,-1))
  assert.throws(()=>f.groupedTopK(keys,amounts,2,0.5))
  assert.throws(()=>f.groupedTopK(keys,amounts,0xffffffff,0xffffffff))
}
console.log('750 stable grouped top-k comparisons passed')

for(let trial=0;trial<400;trial++){
  const n=trial%151
  const keys=Int32Array.from({length:n+2},()=>next()%11-5).subarray(1,n+1)
  if(n>2){keys[0]=-2147483648;keys[2]=2147483647}
  const valid=Uint8Array.from(keys,()=>trial%7 ? next()%5 : 0)
  const byKey=new Map()
  for(const [i,key] of keys.entries())if(valid[i]){
    if(!byKey.has(key))byKey.set(key,[])
    byKey.get(key).push(i)
  }
  const sorted=[...byKey.keys()].sort((a,b)=>a-b)
  const index=f.groupIndex(keys,valid)
  assert.deepEqual([...index.labels],sorted)
  assert.deepEqual([...index.ids],sorted.flatMap(k=>byKey.get(k)))
  assert.equal(index.offsets.length,sorted.length+1)
  assert.equal(index.offsets.at(-1),index.ids.length)
  for(let i=0;i<sorted.length;i++){
    const ids=index.ids.subarray(index.offsets[i],index.offsets[i+1])
    assert.deepEqual([...ids],byKey.get(sorted[i]))
  }
  assert.deepEqual([...index.codes],Array.from(keys,(k,i)=>valid[i]?sorted.indexOf(k):0xffffffff))
  keys.fill(0)
  assert.deepEqual([...index.labels],sorted)
}
{
  const index=f.groupIndex(Int32Array.of(-5,2,-5,42),Uint8Array.of(1,1,1,0))
  const amounts=Int32Array.of(3,4,8,90)
  assert.deepEqual([...f.group(index.codes,amounts,index.ids,2)],[2n,11n,3n,8n,1n,4n,4n,4n])
  assert.throws(()=>f.groupIndex(new Uint32Array(2)))
  assert.throws(()=>f.groupIndex(new Int32Array(2),new Uint8Array(1)))
}
console.log('400 sparse dictionary reference cases passed')

// Partition boundaries and merge order must not change exact results.
for(let trial=0;trial<250;trial++){
  const n=trial%119
  const keys=Int32Array.from({length:n},(_,i)=>i%11===0?-2147483648:next()%23-11)
  const values=Int32Array.from(keys,(_,i)=>i%5===0?2147483647:i%7===0?-2147483648:next()%91-45)
  const keyValid=Uint8Array.from(keys,()=>next()%5)
  const valid=Uint8Array.from(keys,()=>next()%3)
  const expected=new Map()
  for(let i=0;i<n;i++){
    if(!keyValid[i])continue
    if(!expected.has(keys[i]))expected.set(keys[i],[])
    if(valid[i])expected.get(keys[i]).push(values[i])
  }
  const labels=[...expected.keys()].sort((a,b)=>a-b)
  const stats=labels.flatMap(k=>{
    const rows=expected.get(k)
    return rows.length?[BigInt(rows.length),rows.reduce((a,v)=>a+BigInt(v),0n),
      BigInt(Math.min(...rows)),BigInt(Math.max(...rows))]:[0n,0n,0n,0n]
  })
  const partial=(a,b)=>f.partialGroups(keys.subarray(a,b),values.subarray(a,b),
    {keyValid:keyValid.subarray(a,b),valid:valid.subarray(a,b)})
  const parts=[partial(0,0)]
  for(let i=0;i<n;){
    const end=i+1+next()%13
    parts.push(partial(i,end))
    i=end
  }
  while(parts.length>1){
    const [a]=parts.splice(next()%parts.length,1)
    const [b]=parts.splice(next()%parts.length,1)
    parts.push(f.mergeGroups(a,b))
  }
  assert.deepEqual([...parts[0].labels],labels)
  assert.deepEqual([...parts[0].stats],stats)
  assert.deepEqual(parts[0],partial(0,n))
}
{
  const x=f.partialGroups(Int32Array.of(9),Int32Array.of(0))
  const empty=f.partialGroups(new Int32Array(),new Int32Array())
  const copy=f.mergeGroups(empty,x)
  copy.stats.fill(88n)
  assert.deepEqual([...x.stats],[1n,0n,0n,0n])
  assert.throws(()=>f.mergeGroups(x,{labels:x.labels,stats:BigInt64Array.of(4294967295n,0n,0n,0n)}),/uint32/)
  assert.throws(()=>f.mergeGroups(x,{labels:x.labels,stats:BigInt64Array.of(2n,1n,0n,0n)}))
  assert.throws(()=>f.mergeGroups(x,{labels:Int32Array.of(1,1),stats:new BigInt64Array(8)}))
  assert.throws(()=>f.partialGroups(Int32Array.of(1),new Int32Array()))
}
console.log('250 randomized partition trees matched exact per-key references')

{
  const schema=['store','amount','flag','extra'].map(name=>({name,type:'int32'}))
  const spec={where:[{name:'flag',min:1},{name:'amount',max:6}],project:['amount','store']}
  const plan=f.plan(schema,spec)
  const expected=[
    {op:'scan',columns:schema.slice(0,3).map(x=>({...x}))},
    {op:'filter',where:[{name:'flag',min:1,max:2147483647},{name:'amount',min:-2147483648,max:6}]},
    {op:'project',columns:['amount','store']}
  ]
  assert.deepEqual(plan.explain(),expected)
  spec.where[0].min=9
  spec.project.reverse()
  plan.explain()[0].columns.pop()
  assert.deepEqual(plan.explain(),expected)
  const input={store:[-7,2,3,-7,1],amount:[6,7,0,-2,3],flag:[1,1,0,2,1]}
  const reads=[]
  const source={length:5,column(name){
    reads.push(name)
    assert.notEqual(name,'extra')
    return {values:Int32Array.from(input[name]),valid:name==='flag'?Uint8Array.of(1,1,1,1,0):new Uint8Array()}
  }}
  const result=plan.runBatch(source)
  assert.deepEqual(reads,['flag','amount','store'])
  assert.deepEqual([...result.ids],[0,3])
  assert.deepEqual([...result.columns[0].values],[6,-2])
  assert.equal(result.bytesRead,65)
  const grouped=f.plan(schema,{project:['store','extra','amount'],aggregate:{by:'store',value:'amount'}})
  assert.deepEqual(grouped.explain().at(-1),{op:'aggregate',by:'store',value:'amount',metrics:['count','sum','min','max']})
  assert.deepEqual(grouped.runBatch(source).state.labels,Int32Array.of(-7,1,2,3))
  const none=f.plan(schema,{where:[{name:'amount',min:99}],project:['extra']})
  assert.equal(none.runBatch(source).selectedRows,0)
  for(const bad of [{project:[]},{project:['other']},{project:['amount','amount']},{limit:2},
    {where:[{name:'flag',min:2,max:1}]},{where:[{name:'flag',max:2**31}]},
    {project:['store'],aggregate:{by:'store',value:'amount'}}])assert.throws(()=>f.plan(schema,bad))
  assert.throws(()=>f.plan([...schema,schema[0]]))
  assert.throws(()=>plan.runBatch({length:1,column:()=>({values:new Int32Array(2)})}))
}
{
  const length=32768
  const data={keep:new Int32Array(length),filter:new Int32Array(length)}
  for(let i=0;i<64;i++)data['unused'+i]=new Int32Array(length)
  data.filter[3]=1;data.keep[3]=20
  const schema=Object.keys(data).map(name=>({name,type:'int32'}))
  const spec={where:[{name:'filter',min:1}],project:['keep']}
  const eager=f.table(schema.map(field=>({...field,values:data[field.name]}))).query(spec)
  let decoded=0
  const out=f.plan(schema,spec).runBatch({length,column(name){
    const values=data[name].slice()
    decoded+=values.byteLength
    return {values}
  }})
  assert.deepEqual(out.ids,eager.ids)
  assert.deepEqual(out.columns[0].values,eager.table.column('keep').values)
  assert.equal(decoded,2*length*4)
  assert.equal(out.bytesRead,decoded)
  assert.ok(decoded<schema.length*length*4)
}
console.log('Plan snapshots, predicate dependencies and projected column reads passed')

await import('./batches.mjs')

await import('./scan-csv.mjs')

// Exercise both sides of the compact-range cutoff with null-only keys.
for(let i=0;i<200;i++){
  const n=1+next()%250
  const k=Int32Array.from({length:n},()=>next()%41-20)
  if(i%2===0){k[0]=-2147483648;k[n-1]=2147483647}
  const v=Int32Array.from(k,()=>next()|0)
  const keyValid=Uint8Array.from(k,()=>Number(next()%5!==0))
  const valid=Uint8Array.from(k,()=>Number(next()%3!==0))
  const ref=new Map()
  for(let j=0;j<n;j++){
    if(!keyValid[j])continue
    if(!ref.has(k[j]))ref.set(k[j],[])
    if(valid[j])ref.get(k[j]).push(BigInt(v[j]))
  }
  const labels=[...ref.keys()].sort((a,b)=>a-b)
  const stats=labels.flatMap(key=>{
    const a=ref.get(key).sort((x,y)=>x===y?0:x<y?-1:1)
    return [BigInt(a.length),a.reduce((s,x)=>s+x,0n),a[0]??0n,a.at(-1)??0n]
  })
  const state=f.partialGroups(k,v,{keyValid,valid})
  assert.deepEqual([...state.labels],labels)
  assert.deepEqual([...state.stats],stats)
}
console.log('200 compact and sparse aggregation comparisons passed')

{
  const encode=s=>new TextEncoder().encode(s)
  const read=(s,o)=>f.numericCsv(encode(s),['a','b'],o)
  assert.deepEqual([...read('a,b\r\n-2147483648,"2147483647"\n0,-9').values],[-2147483648,2147483647,0,-9])
  assert.equal(read('a,b\n',{maxRows:0}).length,0)
  assert.equal(read('a|b\n1|2',{delimiter:'|'}).length,1)
  assert.throws(()=>read('b,a\n1,2'))
  assert.throws(()=>read('a,b\n1,2\n3,4',{maxRows:1}),/budget/)
  for(const s of ['1,','1,02','-0,1','1,2,3','1,"4','2147483648,9','-2147483649,3','2,3\r'])
    assert.throws(()=>read('a,b\n'+s))
  const row='1234567,"-5678"\r\n'
  for(const n of [65536,65537,98303]){
    const text='a,b\n'+row.repeat(n)
    const result=read(text,{maxRows:n})
    assert.equal(result.length,n)
    for(let j=0;j<n;j++)assert.ok(result.values[2*j]===1234567&&result.values[2*j+1]===-5678)
    assert.throws(()=>read(text+'0,3',{maxRows:n}),/budget/)
  }
  assert.throws(()=>read('a,b\n'+row.repeat(32768)+'2,bad\n'+row.repeat(32768)))
  const n=70000
  const keys=Int32Array.from({length:n},(_,i)=>(i%35000)*50003-875000000)
  const values=Int32Array.from(keys,(_,i)=>i)
  const result=f.partialGroups(keys,values)
  assert.equal(result.labels.length,35000)
  for(let i=0;i<35000;i++){
    assert.equal(result.labels[i],keys[i])
    assert.equal(result.stats[4*i+1],BigInt(i*2+35000))
  }
  console.log('Multi-block CSV and signed high-cardinality grouping passed')
}

{
  // A skewed partition has more distinct labels than its fixed output
  // slice. It must use the serial fallback without losing null groups.
  const n=262151
  const key=Int32Array.from({length:n},(_,i)=>i===0?-2147483648:i)
  const v=Int32Array.from(key,(_,i)=>-i)
  const valid=Uint8Array.from(key,(_,i)=>Number(i%19!==0))
  const state=f.partialGroups(key,v,{valid})
  assert.deepEqual(state.labels,key)
  for(let j=0;j<n;j++)assert.equal(state.stats[4*j+1],valid[j]?BigInt(-j):0n)
  const keys=Int32Array.from(key,(_,i)=>(i%1024-512)*4000001)
  const result=f.partialGroups(keys,v,{valid})
  const totals=Array.from({length:1024},()=>0n)
  for(let i=0;i<n;i++)if(valid[i])totals[i%1024]+=BigInt(v[i])
  assert.equal(result.labels.length,1024)
  for(let i=0;i<1024;i++){
    assert.equal(result.labels[i],keys[i])
    assert.equal(result.stats[i*4+1],totals[i])
  }
  console.log('Parallel partitions, sparse keys and skew fallback passed')
}
