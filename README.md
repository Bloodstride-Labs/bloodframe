# Bloodframe

Build a columnar analytics engine in Blood. The first working layer filters nullable integer columns, computes grouped statistics and summarizes rolling windows. [Try the interactive table](https://bloodstride-labs.vercel.app/bloodframe) or [pick a task](https://github.com/Bloodstride-Labs/bloodframe/issues).

## Run the example

Use Node 22+ and Python 3 from the checkout root.

```sh
node tests/check.mjs
python -m http.server 8000 --bind 127.0.0.1 --directory web
```

Open http://127.0.0.1:8000/ and change the minimum or window size. The browser uses the bundled Blood WebAssembly module.

```js
import {createBloodframe} from './bloodframe.mjs'
const table = await createBloodframe()
const v = Int32Array.of(3, -1, 4)
const valid = Uint8Array.of(1, 0, 1)
const rows = table.select(v, 0, 4, valid) // [0, 2]
const groups = table.group(Uint32Array.of(0, 0, 1), v, rows, 2)
console.log([...groups]) // 1n, 3n, 3n, 3n, 1n, 4n, 4n, 4n
console.log([...table.rolling(v, 3, valid)]) // 3n, 1n, 3n, 1n, 7n, 2n
```

### Why filtering first changes a rolling mean

A missing row still takes up a position in a three-row window. The second
zero here is a real measurement. At index 3 the original window contains a
missing value, 30 and 0. Filtering first pulls 10 back into that window.

Save this as `check-example.mjs` at the repository root and run
`node check-example.mjs`.

```js
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createBloodframe} from './web/bloodframe.mjs'
const lib = await createBloodframe(await readFile('./web/bloodframe.wasm'))
const values = Int32Array.of(10, 0, 30, 0, 50)
const valid = Uint8Array.of(1, 0, 1, 1, 1)
function mean(pairs, i) {
  const count = pairs[2*i + 1]
  return count === 0n ? null : Number(pairs[2*i]) / Number(count)
}
const original = lib.rolling(values, 3, valid)
assert.equal(mean(original, 2), 20)
assert.equal(mean(original, 3), 15)
const compact = values.filter((_, i) => valid[i])
assert.equal(mean(lib.rolling(compact, 3), 2), 40 / 3)
assert.equal(mean(lib.rolling(values, 3, new Uint8Array(5)), 2), null)
```

## API contract

- Selection uses inclusive signed 32-bit bounds and preserves input order. The validity byte array may be empty or omitted for all valid. Zero marks a missing row. Output capacity must cover all rows.
- Group keys are dense unsigned integers below the group count. Pass the selected row IDs. Each group emits count, sum, minimum and maximum as signed 64-bit values. Ignore extrema for groups with zero count. Repeated IDs count repeatedly.
- Rolling windows include the current row and the previous width minus one rows. They return pairs of sum and valid count, including partial windows. A missing value occupies a row but contributes nothing.
- Native functions return the number of selected rows, groups or window pairs. Invalid inputs return −1. Use non-overlapping output storage as specified by [the C header](bloodframe.h). The JS adapter copies typed arrays and limits temporary storage to 128 MiB per call.

## Build from source

Use Blood 0.0.25, Clang 16+ and wasm-ld. Use the Windows SDK, MSVC build tools and lld-link on Windows. From native run the following.

```sh
blood check
blood lint
blood test
blood build bloodframe --emit cdylib --opt 3 --emit-header ../bloodframe.h -o ../bloodframe.so
blood build bloodframe --emit cdylib --opt 3 --target wasm32-unknown-unknown -o ../web/bloodframe.wasm
cd ..
clang -I. examples/basic.c ./bloodframe.so -o basic
LD_LIBRARY_PATH="$PWD" ./basic
node tests/check.mjs
```

On Windows use .dll for the shared library and link the example with bloodframe.lib.

## Roadmap

The current kernel is experimental. Table schemas, strings, file readers, joins, a query planner, streaming and Python integration are planned. Follow the [milestones](https://github.com/Bloodstride-Labs/bloodframe/milestones) for scope and dependencies. Before a stable release we need differential tests and reproducible latency and memory comparisons against pandas, Polars and DuckDB on equivalent workloads.

[Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
