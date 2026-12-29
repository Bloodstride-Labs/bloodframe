"""Compare group reports with pandas and Polars. No network requests."""
import argparse
import csv
import ctypes as c
from decimal import Decimal
import hashlib
import json
import os
from pathlib import Path
import platform
import random
import statistics
import subprocess
import sys
import time

import numpy as np
import psutil

SEED = 31415
ENGINES = ["index", "bloodframe", "pandas", "polars"]


def read(path):
    if path is None:
        rng = random.Random(SEED)
        return [(rng.randrange(16), rng.randint(-200, 700),
                 None if i % 31 == 1 else rng.randrange(3000)) for i in range(1827)]
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    networks = {k: i for i, k in enumerate(sorted({r["net"] for r in rows}))}
    return [(networks[r["net"]], round(Decimal(r["mag"])*100),
             round(Decimal(r["horizontalError"])*1000) if r["horizontalError"] else None)
            for r in rows]


def reference(data, field, copies):
    groups = {}
    for row in data:
        values = groups.setdefault(row[field], [])
        if row[2] is not None:
            values.append(row[2])
    return np.array([[k, len(v)*copies, sum(v)*copies, min(v, default=0), max(v, default=0)]
                     for k, v in sorted(groups.items())], dtype=np.int64)


def buffers(data, field, copies):
    return (np.tile(np.array([r[field] for r in data], np.int32), copies),
            np.tile(np.array([r[2] or 0 for r in data], np.int32), copies),
            np.tile(np.array([r[2] is not None for r in data], np.uint8), copies))


def native(lib, fast):
    ptr, size, u32 = c.c_void_p, c.c_size_t, c.c_uint32
    lib.bf_required.argtypes = [ptr, size, u32, ptr, size]
    lib.bf_group_index.argtypes = [ptr, size]*3
    lib.bf_group.argtypes = [ptr, size]*3 + [u32, ptr, size]
    if fast:
        lib.bf_compact_groups.argtypes = [ptr, size]*5

    def report(cols):
        keys, values, valid = cols
        n = len(keys)
        if fast:
            out = np.empty((min(65536, max(256, 2*n)), 5), np.int64)
            g = lib.bf_compact_groups(keys.ctypes.data, n, values.ctypes.data, n, None, 0,
                                      valid.ctypes.data, n, out.ctypes.data, out.size)
            if g >= 0:
                return out[:g].copy()
            if g != -2:
                raise ValueError("invalid input")
        work = np.empty(3*n+1, np.uint32)
        g = lib.bf_group_index(keys.ctypes.data, n, None, 0, work.ctypes.data, work.size)
        ids = np.empty(n, np.uint32)
        used = lib.bf_required(valid.ctypes.data, n, n, ids.ctypes.data, n)
        if g < 0 or used < 0:
            raise ValueError("invalid index")
        stats = np.empty((g,4), np.int64)
        if g and lib.bf_group(work[n:].ctypes.data, n, values.ctypes.data, n, ids.ctypes.data, used,
                              g, stats.ctypes.data, stats.size) != g:
            raise ValueError("invalid groups")
        return np.column_stack((keys[work[work[2*n:2*n+g]]], stats))
    return lambda data: data, report, "native"


def engine(name, dll):
    if name in ("bloodframe", "index"):
        return native(c.CDLL(str(dll.resolve())), name == "bloodframe")
    if name == "pandas":
        import pandas as pd
        def make(cols):
            k, v, valid = cols
            return pd.DataFrame({"key":k, "value":pd.arrays.IntegerArray(v, valid == 0)}, copy=False)
        def report(df):
            agg = df.groupby("key", sort=True)["value"].agg(["count", "sum", "min", "max"])
            return agg.reset_index().to_numpy(dtype=np.int64, na_value=0)
        return make, report, pd.__version__
    import polars as pl
    def make(cols):
        k, v, valid = cols
        series = pl.Series("value", v).set(pl.Series(valid == 0), None)
        return pl.DataFrame({"key":k, "value":series})
    def report(df):
        v = pl.col("value")
        return df.group_by("key").agg(v.count().alias("n"), v.cast(pl.Int64).sum().alias("total"),
            v.min().fill_null(0).alias("lo"), v.max().fill_null(0).alias("hi")
        ).sort("key").cast(pl.Int64).to_numpy()
    return make, report, pl.__version__


def sample(args):
    data = read(args.csv)
    make, report, version = engine(args.engine, args.library)
    results = []
    for copies in (1,100):
        for field in (0,1):
            cols = buffers(data, field, copies)
            expected = reference(data, field, copies)
            prepared = make(cols)
            for mode in ("prepared","with_conversion"):
                samples = []
                for i in range(-3,21):
                    start = time.perf_counter_ns()
                    got = report(prepared if mode == "prepared" else make(cols))
                    elapsed = time.perf_counter_ns() - start
                    if got.dtype != np.int64 or not np.array_equal(got,expected):
                        raise ValueError((args.engine, mode, field, got[:5], expected[:5]))
                    if i >= 0:
                        samples.append(elapsed)
                results.append(dict(rows=len(cols[0]), field=("network","magnitude")[field],
                    mode=mode, groups=len(expected), median_ms=statistics.median(samples)/1e6,
                    samples_ns=samples))
    if sys.platform == "win32":
        peak = psutil.Process().memory_info().peak_wset
    else:
        import resource
        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * (1 if sys.platform=="darwin" else 1024)
    return dict(version=version, peak_rss_bytes=peak, runs=results)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("library", type=Path)
    p.add_argument("--csv", type=Path)
    p.add_argument("--engine", choices=ENGINES)
    args = p.parse_args()
    if args.engine:
        print(json.dumps(sample(args)))
        return
    result = dict(seed=SEED, python=sys.version, platform=platform.platform(), cpu=platform.processor(),
                  cpus=os.cpu_count(), numpy=np.__version__, psutil=psutil.__version__,
                  library_sha256=hashlib.sha256(args.library.read_bytes()).hexdigest(),
                  csv_sha256=hashlib.sha256(args.csv.read_bytes()).hexdigest() if args.csv else None)
    order = ENGINES.copy()
    random.Random(SEED).shuffle(order)
    for key in order:
        raw = subprocess.check_output([sys.executable,*sys.argv,"--engine",key])
        result[key] = json.loads(raw)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
