import assert from 'node:assert/strict'
import {load} from '@bloodstride-labs/bloodframe'
const api=await load()
assert.deepEqual([...api.quality(Uint32Array.of(0),Int32Array.of(0),1)],[1,0,1])
import {run} from '@bloodstride-labs/bloodframe/workflow'
assert.equal(typeof run,'function')
assert.throws(()=>api.quality(Uint32Array.of(1),Int32Array.of(0),1))
