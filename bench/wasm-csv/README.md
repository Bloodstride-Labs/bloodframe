# Repeated CSV ingestion in Blood WebAssembly

A warm pool of 12 workers parsed a million three-column records in **62.54 ms** at the median. Polars 2.2.0 took **76.08 ms** for the same input, a 17.8% reduction in elapsed time for Bloodframe. Bloodframe finished first in 92 of 96 pairs. These results are for repeated in-memory numeric imports on one Windows machine.

[Raw samples](measurements.json) · [Paired driver](../../tools/compare_wasm.py) · [Node worker harness](../../tools/wasm_trials.mjs) · [Parser](../../native/lib.blood)

| Fresh process pair | Pool setup | First Wasm parse | Warm Wasm median | Warm Polars median | Wasm wins |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 650.45 ms | 94.55 ms | 65.69 ms | 75.96 ms | 30 / 32 |
| 2 | 695.11 ms | 144.45 ms | 60.77 ms | 78.17 ms | 31 / 32 |
| 3 | 577.86 ms | 85.04 ms | 60.96 ms | 76.35 ms | 31 / 32 |

Pool setup includes module compilation, starting the workers and initializing their Wasm instances. It ran once per process. The first parse also allocates worker arenas. Setup costs can outweigh the measured benefit on a single file. Retain the pool across calls and close it when finished.

The earlier [million-row report](../million/README.md) measures a different build and launch schedule. Its absolute Polars time is lower than the current warm Wasm time. Compare engines in the same run because CPU frequency and other activity can shift host timings.

## Use a pool

~~~js
import {createCsvPool} from './web/parallel.mjs'
const pool = await createCsvPool({workers:4})
try {
  const input = new TextEncoder().encode('id,amount\n1,"-8"\n2,0\n')
  const result = await pool.numericCsv(input, ['id','amount'], {maxRows:100})
  console.log(result.length, [...result.values]) // 2 [1, -8, 2, 0]
} finally {
  await pool.close()
}
~~~

From an installed checkout, import createCsvPool from @bloodstride-labs/bloodframe/parallel. Use module workers in browsers. Pass 1 to 16 workers (default 4). The pool uses shared buffers when available and falls back to transferred partitions elsewhere. You can force the transfer path with shared set to false. Browsers require cross-origin isolation for shared buffers. The published timing is for Node with shared buffers. The transfer path was checked for correctness and has no speed claim here.

Only one parse can use a pool at once. Inputs are copied before control returns to the caller. Results are independent row-major Int32Arrays. In shared mode, workers copy their parsed values to non-overlapping offsets of a fresh SharedArrayBuffer after validating all partitions. Closing an active pool rejects the pending request. Invalid input leaves a pool reusable.

The plain UTF-8 header must match the supplied names. Each data field must be a canonical signed int32, optionally enclosed in quotes. The delimiter may be comma, semicolon, tab or pipe. Use LF or CRLF. Use the regular reader for missing cells, strings or multi-line values. The default maximum is one million rows. The bulk path enforces a 128 MiB budget for the input, estimated output and each worker's scratch space individually. Lower maxRows for wide files. The pool reuses its staging and Wasm arenas until closed.

## Measurement contract

The generator uses NumPy seed 31415 and produces exactly the 20,284,793-byte fixture used in the earlier report, including a quoted amount every seventeenth row. The benchmark driver compares SHA-256 digests of the complete 1,000,000 × 3 little-endian int32 matrices with an independently generated reference after each call. Header checks, parsing, copies, dispatch and result assembly are timed. File I/O, digest checks, process startup and worker setup are excluded. Both engines use 12 workers or threads. Polars reads bytes with an explicit Int32 schema and returns its default NumPy layout. Both sides serialize in row order for verification outside the timer.

Each process pair performs four warmup pairs followed by 32 timed pairs. The order reverses after each pair, with both runtimes resident and only one engine parsing at once. Pooling all three batches gives 96 calls per engine. The machine was a Core i5-13420H running Windows 11 x64, Node 26.2.0, Python 3.12.15, NumPy 2.5.5, Polars 2.2.0 and Blood 0.0.25 with optimization level 3.

~~~sh
python tools/compare_wasm.py million.csv
~~~

Run three times from a checkout with the bundled module. The driver also needs pandas and psutil from the original scale comparison. Use an unused CSV path on the first run to generate the deterministic input.

## Implementation

The Blood parser validates up to eight decimal bytes in a word and decodes pairs and groups of four digits. Short tails, signs, quotes, overflow and malformed records retain explicit checks. The native bf_csv_block entry point accepts a headerless, record-aligned slice with the same arguments as bf_csv_i32. It skips repartitioning inside a worker. On any failure the destination must be discarded. The coordinator splits only at line boundaries and preserves record order.
