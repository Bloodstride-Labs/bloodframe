# One million rows

This report covers the earlier single-instance Wasm adapter. See [paired worker-pool results](../wasm-csv/README.md) for the newer implementation.

[Raw nanosecond samples and environment](measurements.json) · [Python comparison](../../tools/scale.py) · [Launch order](../../tools/scale_study.py) · [WebAssembly check](../../tools/scale_csv.mjs)

## Results

Median milliseconds per complete operation. Lower is faster. The last column compares the two fastest medians on this machine. The inputs are synthetic and deterministic. All engines returned identical values, shapes, labels, ordering and integer types on every sample.

| Workload | Bloodframe native | Previous native | pandas 3.1.2 | Polars 2.2.0 | Polars time / Bloodframe time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Left join, 1M × 1M | 19.179 | 183.486 | 211.398 | 105.563 | 5.50× |
| Numeric CSV, 20.28 MB | 9.720 | — | 314.205 | 57.603 | 5.93× |
| 250,000 compact groups | 47.224 | 505.853 | 315.798 | 118.052 | 2.50× |
| 250,000 widely spaced groups | 44.625 | 446.691 | 393.832 | 114.275 | 2.56× |
| 900,000 groups | 62.924 | 618.026 | 718.158 | 243.133 | 3.86× |

The earlier native build had no equivalent bulk CSV function. The previous streaming adapter and the new bulk WebAssembly path were measured separately under Node.js 26.2.0. Seven timed calls after warmup gave medians of 3735.65 ms for streaming into an integer matrix and 141.58 ms for bulk input. The browser-compatible path includes Wasm memory copies. It is slower than the native Polars CSV result. These timings are for the narrow integer schema in this study.

## What was measured

- **Join.** Match one million left rows against one million unique shuffled dimension keys. Left keys are uniform draws from −50,000 through 999,999, so some have no match. Preserve input order and return both original row positions as int32, with −1 for unmatched rows. No hash table or lookup index is built ahead of the timer.
- **CSV.** Parse a 20,284,793-byte memory buffer with a header, three signed int32 columns and quotes around every seventeenth amount. Validate column order and materialize a million by three int32 matrix. The parsers know the schema. File generation and disk reads are outside the timer. No missing cells, embedded newlines, string columns or schema inference are tested here.
- **Grouping.** Randomly permute one million key occurrences. Leave about 5% of signed amounts missing. Return sorted labels, valid counts, sums, minima and maxima in an int64 matrix. Preserve keys with no valid values. The sparse case maps the same 250,000 distinct labels across roughly 2.5 billion integer positions. The 900,000-key case includes 800,000 singleton groups.

The in-memory join and group tests use prepared source columns. Results include output creation and per-call workspace, with one independent NumPy reference outside the timer. Native Blood uses the C ABI via ctypes. The native comparisons do not include Python imports, fixture construction, disk reads or validation time. The deterministic generator uses NumPy seed 31415. All engines used their default threading. No speed ratio is a general ranking of these libraries.

## Reproduction

Windows 11 x64, Intel Core i5-13420H, 12 logical CPUs, Python 3.12.15, NumPy 2.5.5, pandas 3.1.2, Polars 2.2.0, psutil 7.2.2 and Blood 0.0.25 at optimization level 3. Results pool 12 measured calls per workload. The harness rotates process launch order in four rounds with one warmup and three timed calls per workload in each fresh process. CPU scheduling and frequency may change individual results. The raw files include process peak working sets, which cover setup and validation too.

Build the baseline at commit fa8feb5 and the current library in separate checkouts with the same compiler. Run these commands from the candidate checkout, substituting the paths to your local baseline and candidate. Use a fresh output directory.

~~~sh
cd native
blood build bloodframe --emit cdylib --opt 3 -o ../bloodframe.dll
cd ..
python tools/scale_study.py ../baseline/bloodframe.dll bloodframe.dll million.csv results
node tools/scale_csv.mjs million.csv
python tests/native_scale.py bloodframe.dll
~~~

The study creates the CSV when absent. On Linux, replace the dynamic library extension with .so. The raw archive includes input and binary digests. Independently built binaries may have different digests.

## Use the new paths

A unique right side with a compact integer range can be addressed directly. Duplicate, nullable and widely spaced right sides still use the general join. The existing join API selects the path.

Native bf_rollup needs five int64 slots per input row and returns the number of populated groups. Each result is a key, count, sum, minimum and maximum. It chooses compact accumulators or a signed radix pass. Large sparse inputs can be split into disjoint key ranges. Unbalanced outputs fall back to the serial path. The WebAssembly partialGroups method selects this implementation for 65,536 through 2,500,000 rows.

~~~js
import {load} from './node.mjs'
const api = await load()
const input = new TextEncoder().encode('id,amount\n1,"-8"\n2,0\n')
const data = api.numericCsv(input, ['id','amount'], {maxRows:100})
console.log(data.length, [...data.values]) // 2 [1, -8, 2, 0]
~~~

numericCsv requires a plain UTF-8 header in the supplied order and returns a row-major Int32Array. Choose comma, pipe, semicolon or tab as delimiter. Cells are canonical signed integers with optional enclosing quotes. Use LF or CRLF. Empty cells, decimal points, plus signs, padded digits and negative zero are rejected. For strings, missing values or general CSV use csvReader or plan.csv.

Native bf_csv_i32 reads the data after the header. Pass the width (1 to 1,024), separator byte and a disjoint int32 destination. A nonnegative return value gives the row count. A negative result means invalid input (−1) or insufficient space (−2). Discard all destination contents on error. Inputs of at least 1 MiB are divided at row boundaries for independent parsing.
