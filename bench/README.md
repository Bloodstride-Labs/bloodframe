# Grouped reports on recorded earthquake observations

Bloodframe computes nullable count, sum, minimum and maximum for horizontal location error, grouped by network or magnitude. On this machine, the compact Blood path took 2.23 ms for the larger prepared magnitude report. The previous sorting path took 51.44 ms, pandas took 18.55 ms and Polars took 5.89 ms.

[Raw timings, peak memory and input digest](group-report.json) · [Single-thread Polars sensitivity run](polars-single.json) · [Harness](../tools/group_compare.py)

## Measurements

Medians in milliseconds across 21 timed calls after three warmups. Each engine ran in a separate process. Each call returned the same sorted five-column int64 matrix. Every key and metric was checked against independent Python grouping outside the timer. An empty group has a count of zero and zero placeholders for the three remaining metrics.

| Rows | Key | Input | Bloodframe | Previous index | pandas | Polars | Polars 1 thread |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1,827 | network | prepared | 0.051 | 0.416 | 2.182 | 1.401 | 1.357 |
| 1,827 | network | with conversion | 0.050 | 0.392 | 3.738 | 1.959 | 1.773 |
| 1,827 | magnitude | prepared | 0.059 | 0.561 | 3.644 | 1.633 | 1.400 |
| 1,827 | magnitude | with conversion | 0.059 | 0.508 | 3.959 | 2.178 | 1.536 |
| 182,700 | network | prepared | 2.214 | 41.510 | 18.022 | 6.302 | 9.183 |
| 182,700 | network | with conversion | 2.243 | 38.978 | 18.553 | 6.213 | 10.683 |
| 182,700 | magnitude | prepared | 2.227 | 51.440 | 18.550 | 5.890 | 12.525 |
| 182,700 | magnitude | with conversion | 1.962 | 52.872 | 20.743 | 6.189 | 13.146 |

The first 1,827 rows are a recorded [USGS weekly feed](https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.csv) from December 28, 2026. There are 16 network codes, 308 magnitude keys and 43 missing measurements. The 182,700-row case repeats those records 100 times and preserves the original key distribution. It measures scaling with row count at fixed cardinality.

Common preprocessing assigns sorted network IDs, rounds magnitudes to hundredths and horizontal error to metres, and creates NumPy int32 arrays and a byte validity mask. CSV parsing, preprocessing, imports and library loading are excluded. Prepared runs use each library's in-memory representation. Conversion runs include DataFrame and nullable-column construction from the common buffers. The Blood C API accepts those buffers directly via ctypes. Both modes include result materialization. This comparison covers integer grouping on compact keys. It does not measure CSV parser speed, text, arbitrary joins, very sparse keys or distributed execution.

## Machine and reproduction

Windows 11 x64, Intel Core i5-13420H, Blood 0.0.25 with optimization level 3, Python 3.12.15, NumPy 2.5.5, pandas 3.1.2, Polars 2.2.0, psutil 7.2.2. Each engine used its default thread settings in the main run. The additional Polars column uses POLARS_MAX_THREADS=1. The seeded engine order is fixed. Wall-clock timings can vary with machine load.

| Engine | Peak process working set across reports (MiB) |
| --- | ---: |
| bloodframe | 38.8 |
| index | 39.6 |
| pandas | 76.6 |
| polars | 91.9 |

Memory includes imports, input buffers, verification and retained runtime allocations. These are process peaks across workloads. They cannot be attributed to the kernel alone.

~~~sh
cd native
blood build bloodframe --emit cdylib --opt 3 -o ../bloodframe.dll
cd ..
python tools/group_compare.py bloodframe.dll --csv events.csv
~~~

Use the matching library filename for your operating system. Supply the CSV path to run on a saved snapshot. The live feed changes. Compare its digest to the archived result before comparing absolute times. Omit --csv for a deterministic synthetic fixture with seed 31415.

## Compact group API

The new bf_compact_groups accepts signed int32 keys and values, two optional byte validity masks for keys and values, and a separate int64 destination. Supply five slots per integer in the inclusive range of valid keys. The returned number of populated records is packed in ascending order as key, count, sum, minimum and maximum. Ignore the remaining workspace. A missing key is excluded. A key with all measures missing remains present. Invalid shapes return −1 and insufficient space returns −2 before writes.

For small batches, the WebAssembly partialGroups adapter uses a bounded compact workspace and falls back to the sparse index. For larger batches see the [million-row study](million/README.md) and its adaptive rollup path. Call groupIndex directly to keep source row IDs.
