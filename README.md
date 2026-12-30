# Bloodframe

Filter nullable integer columns, retrieve source rows, compute grouped statistics and summarize rolling windows in Blood. [Try the interactive table](https://bloodframe.vercel.app) or [pick a task](https://github.com/Bloodstride-Labs/bloodframe/issues).

[First import and streamed CSV batches](bench/first-import/README.md) · [Parallel WebAssembly CSV ingestion](bench/wasm-csv/README.md) · [Million-row joins, CSV and grouping](bench/million/README.md) · [Order analysis roadmap](ROADMAP.md) · [Nullable group reports compared with pandas and Polars](bench/README.md)

**Try it offline** · [Reconcile returns and missing orders](examples/first-run.mjs) · [Find an open starter task](https://github.com/Bloodstride-Labs/bloodframe/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+-linked%3Apr+label%3A%22good+first+issue%22)

A zero sale is a real observation. A blank amount is missing. From this checkout with Node.js 22+, run `node examples/first-run.mjs`. Expect `East 40, West 0, missing 1`.

**[Open the workbench · Join two CSV tables](https://bloodframe.vercel.app/workbench/)**

Match orders to customers, keep unmatched orders or isolate missing references. Export the original row IDs and both sets of source records. Both files need a header. Use signed integer keys. Empty keys do not match. Leading zeros are rejected to protect text identifiers. Limit 1 MiB per file and 50,000 pairs.

For a local preview, run `python -m http.server 8000 --bind 127.0.0.1 --directory web` from this checkout and open [the local workbench](http://127.0.0.1:8000/workbench/). Run `node tests/workbench.mjs` to exercise the sample and error cases.

## Reconcile orders before aggregation

[Open order cleaning](https://bloodframe.vercel.app/workbench/?mode=orders). Use the [example](examples/orders.csv) with event, region and amount headers. Choose the first or last occurrence, then reject incomplete rows. The default is last. Each region total lists its original zero-based source IDs. Download the accepted rows, rejected rows with reasons, or full JSON. Only open trusted CSV in spreadsheets.

| Source | Result with last-event-wins |
| --- | --- |
| 0 | Replaced by row 2 |
| 1 | Kept, zero is valid |
| 2 and 3 | Kept, East totals 45 − 5 = 40 |
| 4 | Replaced by row 5 even though row 5 is incomplete |
| 5 | Missing amount |
| 6 | Missing event ID |

[Expected output](examples/orders.expected.json). Invalid numeric text rejects the file. Empty fields represent nulls. The browser input is limited to 1 MiB.

For direct use, unique(keys, valid, policy) keeps stable source IDs for int32 keys. Null keys remain distinct. Pass all chunks through the CSV reader before deduplicating. required(rowCount, validityColumns) selects rows valid in every supplied byte column. Omitted or empty validity columns impose no constraint. Both return Uint32Array IDs for gather. Native bf_unique needs 2N unsigned slots, a 0 or 1 last flag, and separate input storage. bf_required uses column-major validity bytes and N slots. Both return the count or −1 on invalid dimensions or flags.

## Reconcile a two-level report

Run `node tools/analyze.mjs orders.json region amount category` on an array of records. The first dimension supplies subtotal rows in groups. The optional second dimension adds details and a global total. Both dimensions must be strings. Empty strings and null amounts count as missing. Zero is a measurement. Sums are decimal strings to preserve exact totals.

The quality array reports source rows, missing count, valid zeros and percent missing per group. Underlying bf_quality uses three unsigned slots per dense group in that order, with zeroed empty groups. Use separate buffers. Invalid keys or shapes return −1 before writing.

## Audit and summarize transaction exports by group

Read JSON records from Csvstride, profile a nullable integer column and calculate count, sum, minimum and maximum for each category. Missing amounts stay separate from zero and group totals keep their exact integer digits.

~~~sh
node tools/analyze.mjs examples/input.json region amount
~~~

Run from the repository root with Node.js 22 or newer. The result goes to standard output. Redirect it to a new file to use it in another tool. The command accepts regular files up to 8 MiB. Pass the group and amount field names after the filename. Blank strings and null are missing. The native bf_profile fills five int64 slots for row count, missing, zeros, minimum and maximum. Ignore extrema when all values are missing. Its JavaScript wrapper returns null extrema. Invalid shapes return −1 before writes. Supply non-overlapping buffers.

Import the named function `run` from `./tools/analyze.mjs` for programmatic use. See [the workflow tests](tests/workflow.mjs) for input and output examples.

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

## Look up source rows

Use `gather(values, ids, valid)` to retrieve a second column after filtering or to reorder rows for a report. With the `table` instance above, a repeated ID repeats its result.

```js
const amounts = Int32Array.of(25, 8, 0)
const ids = Uint32Array.of(2, 1, 0, 2)
const present = Uint8Array.of(1, 0, 1)
const picked = table.gather(amounts, ids, present)
console.log([...picked.values]) // [0, 8, 25, 0]
console.log([...picked.valid])  // [1, 0, 1, 1]
```

The second result is missing. Its stored payload of 8 must be ignored. The first and last zeros are valid amounts. Omitting validity or passing an empty array marks every source row valid. Otherwise the length must match the values, and the original validity bytes are preserved.

The native `bf_gather` accepts a signed 32-bit column, validity bytes and unsigned 32-bit row IDs. Both output buffers must hold at least the requested row count. Outputs must be disjoint from one another and all inputs. It checks lengths, capacity and every ID before writing. It returns the number gathered, including zero, or −1 on invalid input. The adapter throws on failure and returns two non-overlapping views of a fresh buffer on success.

## Sort nullable rows without losing their identity

Use the returned permutation with gather on each payload column. Equal values and missing rows keep their original order in either direction.

~~~js
const prices = Int32Array.of(7, 99, 7, 0)
const present = Uint8Array.of(1, 0, 1, 1)
const sorted = table.order(prices, present, {descending: true, nulls: 'last'})
console.log([...sorted]) // [0, 2, 3, 1]
console.log([...table.gather(prices, sorted, present).valid]) // [1, 1, 1, 0]
~~~

The default is ascending with nulls last. Pass nulls as first or last independently of direction. Omit validity for a fully populated column. The preview menu orders all matches before taking the first ten. It leaves group results unchanged.

Native bf_order takes 0 or 1 for descending and nulls-first. Supply a non-overlapping uint32 output of at least 2N elements. The first N hold source IDs, the rest are scratch. Stable merging takes O(N log N) time. Invalid lengths and flags return −1 before writes. The adapter returns a fresh N-element copy and applies its 128 MiB limit including scratch.

## Load CSV and join named tables

Use the table instance from the quickstart. This Node example reads two CSV files without joining the chunks into one string.

~~~js
import {createReadStream} from 'node:fs'
async function read(path) {
  const reader = table.csvReader({types: {customer: 'int32'}})
  for await (const chunk of createReadStream(path)) reader.push(chunk)
  return reader.finish()
}
const orders = await read('orders.csv')
const accounts = await read('accounts.csv')
const pairs = orders.join(accounts, 'customer', {how:'left', maxRows:100000})
const labels = accounts.column('name')
for (let i=0; i<pairs.length; i+=2) {
  const j = pairs[i+1]
  console.log(pairs[i], j<0 || !labels.valid[j] ? null : labels.values[j])
}
~~~

The CSV reader accepts UTF-8 byte chunks, commas, double-quoted fields and LF, CR or CRLF. The first record is a unique header. Quoted or unquoted empty fields are missing. Values infer as signed int32 only when every populated value is a canonical integer in range. Leading zeros, mixed types and entirely empty columns remain UTF-8. Strict overrides are int32 or utf8. The reader buffers rows for whole-column inference with limits of 16 MiB and 500,000 fields. Discard it after a parsing error.

Use table.fromRows with a header and string rows, or table.table with an array of named descriptors containing name, type, values and optional validity bytes in valid. Supply Int32Array or an array of well-formed strings. Equal lengths are mandatory. Construction and column access take independent copies.

Joins use int32 keys. Missing keys never match. Results are flat signed [left ID, right ID] pairs ordered by left row and then right row. Duplicate matches expand. Left joins retain unmatched rows with −1 on the right. Anti joins return only those misses. Inner is the default. Use rightKey for a different right column. The default cap is one million output pairs, subject to the 128 MiB adapter limit.

Native bf_csv_step accepts an input byte slice, a state initially zero and one action byte per input byte. Carry its returned state to the next chunk. At EOF state 2 is an unfinished quote. The source documents each action. Invalid calls return −1. Native bf_join takes mode 0, 1 or 2 for inner, left or anti and requires 5R+2 int32 scratch words for R right rows. Pass an empty output to size the join. Provide two slots per result pair in a separate buffer. Invalid arguments return −1, insufficient capacity or more than 2³¹−1 pairs return −2. Outputs must not alias inputs or scratch.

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

The current kernel is experimental. Further work includes native string storage, a query planner, bounded streaming and Python integration. Follow the [milestones](https://github.com/Bloodstride-Labs/bloodframe/milestones) for scope and dependencies. Before a stable release we need differential tests and reproducible latency and memory comparisons against pandas, Polars and DuckDB on equivalent workloads.

[Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)

## Install a local release candidate

Use Node.js 22+ and npm. From this checkout run `npm pack --ignore-scripts`. In a separate project install the resulting file with `npm install --offline --ignore-scripts /path/to/package.tgz`, replacing the path with the printed tarball name. The package is marked private to prevent accidental publication. No registry release is implied.

~~~js
import {load} from '@bloodstride-labs/bloodframe'
const api = await load()
console.log(Object.keys(api))
~~~

The workflow subpath exports run for the file workflow. Use `python tests/package_check.py` for a clean offline installation and consumer check.

## Stream a table to a delimited file

```js
import {load} from './node.mjs'
import {pipeline} from 'node:stream/promises'
import {createWriteStream} from 'node:fs'
const api = await load()
const options = {delimiter:'|', nullMarker:'NULL', types:{id:'utf8'}}
const table = api.fromRows([['id','note'],['001','a|b'],['002','NULL']],options)
await pipeline(table.csvChunks(options),createWriteStream('out.psv',{flags:'wx'}))
```

Pass the same options to csvReader for a round trip. The Blood writer always quotes fields and escapes quotes. Delimiters include comma, tab, pipe and semicolon. A real value matching the null marker is rejected. Empty strings count as missing by default. The table remains resident, while each encoded batch is limited to 4 MiB and 500,000 cells. Tune batchRows (default 512). For all-or-nothing delivery, write to a temporary file and rename after success.

## Pivot measures and rank rows within groups

Use `api.pivot(rowKeys,colKeys,values,height,width,{valid})` with zero-based Uint32Array category codes, Int32Array values and optional Uint8Array validity. At row-major position r × width + c, rows counts input rows, counts counts valid readings and sums holds an exact int64 total. This separates absent combinations from all-null cells and cancellation to zero. Out-of-range keys are rejected. The cell limit defaults to 250,000 and cannot exceed one million.

Use `api.topByGroup(rowKeys,values,height,k,valid)` for original row IDs in descending value order. Equal scores retain source order, missing values are excluded and empty groups remain empty. The Blood stable sort retains a full uint32 permutation (four bytes per input row) plus sort workspace. The result stores at most k IDs per group. Encode missing keys as a separate category before calling.

## Page a filtered table

```js
const page = table.query({
  where: [{name:'units',min:1}],
  orderBy: [{name:'amount',descending:true,nulls:'last'}, {name:'units'}],
  project: ['id','amount'], offset: 0, limit: 25
})
console.log(page.total, page.ids, page.table.column('id'))
```

The query uses Blood selection, gather and stable order. Filters are inclusive int32 ranges combined with AND and omit missing readings. Sorts accept int32 fields, with earlier keys taking precedence. Equal keys retain input order. Any field can be projected. The returned table owns the selected data and ids retain source positions. Total counts matches before pagination. The query materializes matching row indices before it applies the page limit.

## Materialize a joined table

```js
const result = orders.merge(customers, 'customer_id', {
  rightKey:'id', how:'left', include:['name','region'], prefix:'customer_'
})
console.log(result.table.column('customer_region'), result.pairs)
```

The Blood hash join returns original position pairs. The new table carries all left fields and selected right fields with independent validity masks. Unmatched right rows are missing, including string fields. Null keys never match. Inner, left and anti joins preserve source order and expand duplicate matches. An anti join emits left columns only. Choose nonconflicting names. Use maxRows and maxCells to reject expansion before allocating the result. Defaults are one million rows and five million cells.

## Roll through interleaved observations

`api.groupedRolling(keys,values,groups,width,valid)` emits pairs of int64 sums and valid counts in source order. Keys are dense Uint32Array codes, values are Int32Array, and validity is an optional Uint8Array. A width of three includes the current and previous two rows for that key. A null occupies a position but adds nothing. Partial first windows are included. Use the count to distinguish an all-null window from a measured zero. The native bf_group_window call uses n + groups uint32 scratch slots and 2n int64 output slots, with no per-group width allocation.

## Find the largest transactions per group

~~~js
import {load} from './node.mjs'
const api = await load()
const keys = Uint32Array.of(0, 1, 0, 1, 0)
const amounts = Int32Array.of(5, 0, 5, -2, 7)
const {offsets, ids} = api.groupedTopK(keys, amounts, 3, 2)
console.log([...offsets]) // [0, 2, 4, 4]
console.log([...ids])     // [4, 0, 1, 3]
console.log([...api.gather(amounts, ids).values]) // [7, 5, 0, -2]
~~~

Group g owns the IDs from offsets[g] up to offsets[g+1], excluding the latter. Empty groups have equal offsets. Values descend within a group. Equal amounts prefer the earlier source row, so row 0 wins the tie with row 2. Zero k returns no rows. The optional fifth argument accepts keyValid and valid byte arrays. Empty arrays mean all present. A zero byte excludes that row. Only missing keys may have a code outside the dense group range.

The [C example](examples/basic.c) uses bf_group_topk. Supply disjoint buffers with N rows, G positive groups and K requested rows per group. The function returns the count or −1 on invalid shapes, keys or capacity before writing. The destination contains G+1 offsets followed by original row IDs. Allocate **2G + 1 + min(N, G × K)** uint32 slots including scratch. The JavaScript adapter returns caller-owned views and keeps the 128 MiB per-call limit.

For one million rows, 100 groups and K = 10, the native destination needs 1,201 slots (4,804 bytes). The full bf_order index and merge scratch need 2,000,000 slots (8,000,000 bytes). These are buffer capacities, excluding input columns, host copies and runtime overhead. Full sorting also returns every row. For many sparse groups, the group counters can outweigh the savings.

## Group arbitrary signed IDs without allocating by maximum key

~~~js
import {load} from './node.mjs'
const api = await load()
const keys = Int32Array.of(-10, 250000, -10)
const {labels, ids, offsets, codes} = api.groupIndex(keys)
console.log([...labels], [...ids], [...offsets]) // [-10, 250000] [0, 2, 1] [0, 2, 3]
const totals = api.group(codes, Int32Array.of(3, 4, 8), ids, labels.length)
console.log(totals[1], totals[5]) // 11n 4n
~~~

Reuse the index across measures for the same source rows. Blood sorts keys in signed ascending order and keeps source order within each group. Group g owns ids from offsets[g] up to offsets[g+1], excluding the end. Supply an optional validity byte array to omit absent keys. Their codes are 0xffffffff and their IDs are excluded. For an empty dictionary offsets is [0]. Skip group aggregation in that case.

The C export bf_group_index requires 3N+1 disjoint uint32 output slots for N input keys. Row IDs start at zero, codes at N, and the G+1 boundaries at 2N. The last boundary is the number of valid IDs. The function returns G on success or −1 on an invalid shape or capacity. Sorting takes O(N log N) time and O(N) space regardless of the key range. The WebAssembly adapter copies results out of the module and enforces its 128 MiB allocation limit.

## Merge grouped results across partitions

~~~js
import {load} from './node.mjs'
const api = await load()
const west = api.partialGroups(Int32Array.of(-8, 4), Int32Array.of(-5, 9))
const east = api.partialGroups(Int32Array.of(-8, 10), Int32Array.of(7, 0))
const result = api.mergeGroups(west, east)
console.log([...result.labels])            // [-8, 4, 10]
console.log([...result.stats.slice(0, 4)]) // [2n, 2n, -5n, 7n]
~~~

Use one partial state per batch. The optional third argument takes keyValid and valid byte masks. Missing keys are skipped. A present key with no observed measures retains four zero slots. Distinguish it from a real zero by checking the count.

Each state has strictly increasing signed int32 labels and four int64 slots per label, in count, sum, minimum, maximum order. Merge any two states with the same measure and units. The result owns its storage. Empty partitions are valid. Merging is linear in the number of input groups.

The [C example](examples/basic.c) calls bf_merge_groups with separate label and statistics destinations. For A and B labels reserve A+B labels and 4(A+B) stats slots. The return value is the number of merged labels. Invalid shape, ordering, values or capacity return −1 before any writes. A merged count over 4,294,967,295 returns −2, keeping all sums of int32 amounts representable in signed int64. The browser adapter has a 128 MiB per-call limit.

## Explain and execute a column scan

~~~js
import {load} from './node.mjs'
const api = await load()
const data = api.table([
  {name:'shop', type:'int32', values:Int32Array.of(3, 7, 3)},
  {name:'amount', type:'int32', values:Int32Array.of(4, -1, 5)}
])
const query = api.plan(data.schema, {
  where:[{name:'amount', min:0}],
  aggregate:{by:'shop', value:'amount'}
})
console.log(query.explain())
console.log([...query.runBatch(data).state.stats]) // [2n, 9n, 4n, 5n]
~~~

Compile once with at most 1,024 named fields and 128 inclusive integer ranges. Filters are combined with AND. Missing filter values fail the predicate. Scan dependencies include filter-only columns and exclude unused fields. Only int32 fields can be selected or filtered. Unused utf8 fields may appear in the schema. Unsupported options and missing dependencies fail at planning time.

Use an existing table or supply a synchronous reader with a length and a column(name) method returning values and optional validity bytes. Each required field is fetched at most once per batch. Return stable buffers for the duration of the call. bytesRead counts the typed arrays returned by the reader. An existing in-memory table has already paid its initial decoding cost.

Without an aggregate, project selects the output columns in order. The result contains independent column arrays and batch-local source IDs. Grouping returns a mergeable state using the same missing-key and missing-value rules as partialGroups. With explicit projection, include both aggregation inputs. Additional projected fields unused by the aggregate are pruned. A second filter refines row IDs in Blood. The new C function bf_refine takes source values, validity bytes, prior IDs, inclusive bounds and a disjoint destination with room for all prior IDs. It returns the kept count or −1 before writes on invalid input.

## Scan a CSV file directly

Use a plan when you know the integer fields you need. This example reads the [order fixture](examples/orders.csv) in Node. It groups nonnegative amounts by event and skips missing keys. Text such as the quoted region name never enters the numeric batches.

~~~js
import {createReadStream} from 'node:fs'
import {load} from './node.mjs'
const api = await load()
const schema = ['event','amount'].map(name => ({name,type:'int32'}))
const query = api.plan(schema, {
  where:[{name:'amount', min:0}],
  aggregate:{by:'event', value:'amount'}
})
const input = createReadStream('examples/orders.csv')
const {state} = await query.reduce(query.csv(input, {batchRows:64}))
console.log([...state.labels]) // [4, 5, 9]
console.log([...state.stats.slice(-4)]) // [2n, 125n, 45n, 80n]
~~~

In a browser pass file.stream() as input. CSV input is an iterable of UTF-8 byte chunks. Include a unique header with all required names in any order. The scanner validates quoting and width across every record and converts the required fields to int32, even when a filter later excludes that row. Empty cells are missing by default. Set nullMarker or delimiter to match your file. For type inference and string columns use the buffered CSV reader.

The scanner accepts up to 1,024 columns and splits input into 64 KiB slices. Each page holds at most batchRows (default 4,096, maximum 65,536) and one million required cells. maxRecordBytes defaults to 1 MiB and can be raised to 16 MiB per record, including the first line terminator byte. These bounds apply to individual records and pages. Files may span any number of pages. Use the same signal on the source, scan and query for cancellation.

## Stream data through a query

Use batches to return one result at a time, or reduce to combine grouped counts, sums and extrema as input arrives. Both accept synchronous and asynchronous iterables.

~~~js
import {load} from './node.mjs'
const api = await load()
const schema = ['shop', 'amount'].map(name => ({name, type:'int32'}))
async function* pages() {
  for (const [shop, amount] of [[[3,7], [4,-1]], [[3,7], [5,0]]]) {
    yield api.table(schema.map(field => ({
      ...field, values:Int32Array.from(field.name === 'shop' ? shop : amount)
    })))
  }
}
const where = [{name:'amount', min:0}]
const query = api.plan(schema, {where, aggregate:{by:'shop', value:'amount'}})
const result = await query.reduce(pages(), {maxBatchRows:2, maxGroups:50})
console.log([...result.state.labels]) // [3, 7]
console.log([...result.state.stats])  // [2n, 9n, 4n, 5n, 1n, 0n, 0n, 0n]
const rows = api.plan(schema, {where, project:['amount']})
for await (const {offset, ids, columns} of rows.batches(pages())) {
  for (const [i,id] of ids.entries()) console.log(offset + id, columns[0].values[i])
}
~~~

Row IDs are local to the batch. Add the numeric offset to obtain the original row number. Empty pages produce empty outputs. If a consumer breaks early, the iterator is closed. Pass an AbortSignal as signal for cancellation between batches. Pass the same signal to your data source to interrupt pending I/O.

| Option | Default | Limit |
| --- | ---: | ---: |
| maxBatchRows | 65,536 | 1,000,000 |
| maxBatchBytes | 64 MiB | 128 MiB |
| maxRows | Number.MAX_SAFE_INTEGER | Number.MAX_SAFE_INTEGER |
| maxGroups (reduce only) | 100,000 | 500,000 |

All limits are nonnegative integers. The byte budget counts requested column values and validity bytes. A reader may allocate a column before its size is checked. The group limit applies to the retained state after each merge. A merge temporarily needs both inputs and space for their combined groups. Exceeding a limit rejects the query. Earlier streamed results remain valid. The source, retained results, runtime and temporary Blood buffers also contribute to process memory.

### Batch size measurements

Run `node tools/bench-batches.mjs` from the checkout. The benchmark generates 16,384 synthetic rows and filters on the amount. All nine runs matched an independent reference for 7,984 selected rows and 32 shops. Each final grouped state held 1,152 bytes.

| Rows per batch | Batches | Peak input bytes per batch | Median elapsed | Highest process RSS |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 16,384 | 8 | 654.74 ms | 52,956 KiB |
| 64 | 256 | 512 | 45.63 ms | 45,492 KiB |
| 4,096 | 4 | 32,768 | 21.16 ms | 44,792 KiB |

Three fresh Node 26.2.0 processes per size on Windows x64, Intel Core i5-13420H. Time covers generation, filtering and reduction. Peak RSS includes Node startup and WebAssembly through the end of reduction. Each process checks labels and every metric after measurement. Larger batches reduced per-call overhead here. Measure on your own data before choosing a size.
