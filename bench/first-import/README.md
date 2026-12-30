# Reading numeric CSV without starting a worker pool

Use numericCsvBatches for a bounded preview or a one-off scan. It accepts an iterable of byte chunks, checks the header once and yields complete records as independent row-major Int32Array pages. No workers are created. The parsing step runs on the calling thread.

~~~js
import {createReadStream} from 'node:fs'
import {load} from './node.mjs'

const api = await load()
const input = createReadStream('million.csv')
const names = ['row','customer','amount']
for await (const page of api.numericCsvBatches(input, names)) {
  console.log(page.offset, page.length, page.values.slice(0, 3))
  break
}
~~~

In a browser, pass file.stream() as input. Each page has names, offset (zero-based row count before the page), length and values. Reading row i and field j uses values[i * names.length + j]. Breaking out closes the input iterator. Earlier pages remain valid if a later record is malformed.

## Bounds and validation

- Use the same signed integer grammar as [numericCsv](../million/README.md). Supply the exact plain UTF-8 header. Values may be quoted. Use LF or CRLF between records. The last row may omit its final newline.
- The optional third argument accepts delimiter, maxRows, blockBytes and signal. The default row budget is one million across the entire input. Pass a nonnegative integer up to 2,147,483,647. The default block size is 262,144 bytes, with a maximum of 4 MiB. Small requests are raised to the size of one worst-case row, 14 bytes per field plus one byte. Up to 1,024 columns and a 1 MiB header are supported.
- The reader retains a block and the unfinished record within it. Returned arrays, Wasm scratch space and the current input chunk also require memory. The consumer decides whether to retain the pages. Use small upstream chunks to bound source memory.
- Pass an AbortSignal to stop between input chunks or pages. Give the source the same signal to interrupt pending I/O.
- Native bf_csv_page accepts headerless bytes, width, separator, a final-chunk flag (0 or 1), a disjoint int32 output and a one-element uint32 consumed-byte destination. On success it returns the parsed row count. Retain and prepend unconsumed input to the next block. A negative result signals invalid input (−1) or insufficient space (−2). Ignore partially written output on failure. The consumed count stays unchanged on failure.

## First-import measurements

[All 18 launches](samples.json) · [Driver](../../tools/first_csv.mjs)

The synthetic fixture contains one million rows, three signed integer fields and 20,284,793 bytes. All three paths produced the same complete matrix digest. Each sample ran in a fresh Node process. The timer starts just before importing the library, so it includes loading the Wasm module, any worker setup, parsing and output assembly. It excludes Node process launch, disk reads of the fixture, verification and shutdown. The stream receives 64 KiB chunks and assembles a complete output array for the full-import measurement. A preview can stop after a single page.

| Mode | First rows available | Median to first result | Median to full matrix |
| --- | ---: | ---: | ---: |
| Paged reader | 14,085 | 14.23 ms | 97.37 ms |
| Single instance | 1,000,000 | 111.11 ms | 111.11 ms |
| 12-worker pool | 1,000,000 | 201.57 ms | 201.57 ms |

The three modes ran in six balanced orders on Windows x64, Intel Core i5-13420H, Node 26.2.0 and Blood 0.0.25. These are fresh-process measurements of the same checkout. Keep using the [warm pool](../wasm-csv/README.md) for repeated files if its setup cost can be amortized. Use the timing columns separately. The first page contains fewer rows than the full table.

~~~sh
python tools/scale.py bloodframe.dll million.csv --generate
node tools/first_csv.mjs million.csv
~~~

Generate the fixture only if it does not already exist. The generator uses the dependencies listed in the [million-row study](../million/README.md). The generation step does not load a native library.
