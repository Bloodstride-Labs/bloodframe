// Read-only, local BloodKit ABI pilot for Bloodframe issue #47.
// No WebAssembly instantiation; only validate and inspect function exports.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {spawnSync} from 'node:child_process'

const args = process.argv.slice(2)
assert.equal(args.length, 3, 'Usage: node tests/abi-pilot.mjs BLOODKIT_CLI BASE.wasm CANDIDATE.wasm')
const [cli, basePath, candidatePath] = args.map(p => resolve(p))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const base = readFileSync(basePath)
const candidate = readFileSync(candidatePath)
const temp = mkdtempSync(join(tmpdir(), 'bloodframe-abi-'))

// Only the export section of a validated local baseline is changed. The
// function bodies and other sections are unchanged. u32 LEB128 is bounded.
function readU(bytes, offset, limit) {
  let n = 0
  for (let i = 0; i < 5; i++) {
    assert.ok(offset < limit, 'Truncated LEB128')
    const b = bytes[offset++]
    n += (b & 127) * 2 ** (7 * i)
    if (!(b & 128)) {
      assert.ok(n <= 0xffffffff, 'LEB128 overflow')
      return [n, offset]
    }
  }
  throw Error('Invalid u32 LEB128')
}
function u(n) {
  assert.ok(Number.isInteger(n) && n >= 0 && n <= 0xffffffff)
  const out = []
  do {
    const b = n % 128
    n = Math.floor(n / 128)
    out.push(b | (n ? 128 : 0))
  } while (n)
  return Buffer.from(out)
}
const addedName = 'bf_abi_pilot_fixture'
function fixture(mode) {
  const pieces = [base.subarray(0, 8)]
  let found = false
  for (let p = 8; p < base.length;) {
    const kind = base[p]
    const [size, start] = readU(base, p + 1, base.length)
    const end = start + size
    assert.ok(end <= base.length, 'Truncated section')
    if (kind !== 7) pieces.push(base.subarray(p, end))
    else {
      assert.ok(!found, 'Duplicate export section')
      found = true
      const [count, first] = readU(base, start, end)
      let q = first
      let entries = []
      for (let i = 0; i < count; i++) {
        const [len, nameStart] = readU(base, q, end)
        assert.ok(nameStart + len < end, 'Truncated export')
        const name = base.subarray(nameStart, nameStart + len)
        const k = base[nameStart + len]
        const [index, next] = readU(base, nameStart + len + 1, end)
        entries.push({name, k, index})
        q = next
      }
      assert.equal(q, end)
      const gather = entries.find(e => e.k === 0 && e.name.toString() === 'bf_gather')
      const profile = entries.find(e => e.k === 0 && e.name.toString() === 'bf_profile')
      assert.ok(gather && profile, 'Pilot requires bf_gather and bf_profile in the baseline')
      if (mode === 'add') {
        assert.ok(!entries.some(e => e.name.toString() === addedName), 'Fixture name collides')
        entries.push({name: Buffer.from(addedName), k: 0, index: profile.index})
      } else if (mode === 'remove') entries = entries.filter(e => e !== gather)
      else if (mode === 'change') gather.index = profile.index
      else throw Error('Unknown fixture mode')
      const data = Buffer.concat([u(entries.length), ...entries.flatMap(e =>
        [u(e.name.length), e.name, Buffer.from([e.k]), u(e.index)])])
      pieces.push(Buffer.from([7]), u(data.length), data)
    }
    p = end
  }
  assert.ok(found, 'Missing export section')
  return Buffer.concat(pieces)
}

function run(params) {
  const res = spawnSync(process.execPath, [cli, ...params], {
    encoding: 'utf8', timeout: 30000, maxBuffer: 1024 * 1024,
  })
  if (res.error) throw res.error
  assert.ok(res.status === 0 || res.status === 1, 'Unexpected BloodKit termination')
  let diagnostic
  try { diagnostic = JSON.parse(res.stdout) } catch {
    throw Error('BloodKit did not return JSON: ' + res.stderr)
  }
  return {exitCode: res.status, diagnostic}
}

function inspect(name, bytes) {
  assert.ok(WebAssembly.validate(bytes), name + ': invalid Wasm')
  const wasm = join(temp, name + '.wasm')
  const manifest = join(temp, name + '.json')
  writeFileSync(wasm, bytes)
  const result = run(['inspect', wasm])
  assert.equal(result.exitCode, 0, name + ': inspect failed')
  assert.ok(Array.isArray(result.diagnostic), 'Expected a function export array')
  const exports = result.diagnostic.filter(e => e.name.startsWith('bf_'))
  assert.ok(exports.length > 0, name + ': no public bf_* function exports')
  assert.equal(new Set(exports.map(e => e.name)).size, exports.length)
  writeFileSync(manifest, JSON.stringify({exports}))
  return {manifest, summary: {bytes: bytes.length, sha256: hash(bytes), exports}}
}

try {
  // Validate before the baseline is used to create fixtures.
  const baseline = inspect('base', base)
  const proposed = inspect('candidate', candidate)
  const results = {base: baseline.summary, candidate: proposed.summary, fixtures: {}}
  const compare = other => {
    const result = run(['abi-check', baseline.manifest, other.manifest])
    assert.equal(typeof result.diagnostic.compatible, 'boolean', 'Missing ABI diagnostic')
    for (const name of ['removed', 'changed', 'added'])
      assert.ok(Array.isArray(result.diagnostic[name]), 'Missing diagnostic field ' + name)
    assert.equal(result.exitCode, result.diagnostic.compatible ? 0 : 1)
    return result
  }
  const expected = {
    unchanged: {compatible: true, removed: [], changed: [], added: []},
    add: {compatible: true, removed: [], changed: [], added: [addedName]},
    remove: {compatible: false, removed: ['bf_gather'], changed: [], added: []},
    change: {compatible: false, removed: [], changed: ['bf_gather'], added: []},
  }
  for (const mode of Object.keys(expected)) {
    const item = mode === 'unchanged' ? baseline : inspect(mode, fixture(mode))
    const actual = compare(item)
    assert.deepEqual(actual.diagnostic, expected[mode], mode + ' fixture diagnostic')
    results.fixtures[mode] = {...item.summary, ...actual}
  }
  results.comparison = compare(proposed)
  console.log(JSON.stringify(results, null, 2))
  // A genuine candidate ABI break must fail CI, not merely print a warning.
  process.exitCode = results.comparison.exitCode
} finally {
  rmSync(temp, {recursive: true, force: true})
}
