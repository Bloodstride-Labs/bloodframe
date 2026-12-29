"""Reproducible joins, nullable group summaries and integer CSV ingestion."""
import argparse
import ctypes as c
import hashlib
from io import BytesIO
import json
import os
from pathlib import Path
import platform
import statistics
import subprocess
import sys
import time

import numpy as np
import psutil

from group_compare import engine

SEED = 31415
N = 1_000_000
TASKS = ("join", "csv", "dense", "sparse", "mostly_unique")
HEADER = b"row,customer,amount\n"


def csv_bytes(path):
    rng = np.random.default_rng(SEED)
    keys = rng.integers(0, N, N, dtype=np.int32)
    amounts = rng.integers(-100000, 100000, N, dtype=np.int32)
    expected = np.column_stack((np.arange(N, dtype=np.int32), keys, amounts))
    if path is not None:
        with path.open("w", encoding="ascii", newline="") as f:
            f.write(HEADER.decode())
            for i, (key, amount) in enumerate(zip(keys.tolist(), amounts.tolist())):
                f.write(f'{i},{key},"{amount}"\n' if i % 17 == 0 else f"{i},{key},{amount}\n")
    return expected


def join_setup(name, library, rng):
    ids = np.arange(N, dtype=np.int32)
    right = rng.permutation(ids)
    left = rng.integers(-50000, N, N, dtype=np.int32)
    inverse = np.empty_like(ids)
    inverse[right] = ids
    expected = np.column_stack((ids, np.where(left < 0, -1, inverse[left])))
    if name == "pandas":
        import pandas as pd
        a = pd.DataFrame({"key":left, "left_id":ids})
        b = pd.DataFrame({"key":right, "right_id":ids})
        def run():
            matched = a.merge(b, on="key", how="left", sort=False)
            return matched[["left_id","right_id"]].fillna(-1).to_numpy(dtype=np.int32)
    elif name == "polars":
        import polars as pl
        a = pl.DataFrame({"key":left, "left_id":ids})
        b = pl.DataFrame({"key":right, "right_id":ids})
        def run():
            return a.join(b, on="key", how="left", maintain_order="left").select(
                "left_id", pl.col("right_id").fill_null(-1)).to_numpy()
    else:
        lib = c.CDLL(str(library.resolve()))
        sl = [c.c_void_p,c.c_size_t]
        lib.bf_join.argtypes = sl*4 + [c.c_uint32] + sl*2
        def run():
            scratch = np.empty(5*N+2, np.int32)
            out = np.empty((N,2), np.int32)
            found = lib.bf_join(left.ctypes.data,N,None,0,right.ctypes.data,N,None,0,1,
                                scratch.ctypes.data,scratch.size,out.ctypes.data,out.size)
            if found != N:
                raise RuntimeError(found)
            return out
    return run, expected


def group_setup(name, library, rng, task):
    g = 900000 if task == "mostly_unique" else 250000
    ids = rng.permutation(np.arange(N, dtype=np.int32) % g)
    keys = ids * 10007 - 1200000000 if task == "sparse" else ids
    v = rng.integers(-100000, 100000, N, dtype=np.int32)
    flags = (rng.integers(0,20,N,dtype=np.uint8) != 0).astype(np.uint8)
    # Independent dense ordinal oracle. The engines only see the final keys.
    a = ids[flags != 0]
    b = v[flags != 0]
    expected = np.zeros((g,5),np.int64)
    expected[:,0] = np.arange(g,dtype=np.int64)
    if task == "sparse":
        expected[:,0] = expected[:,0]*10007-1200000000
    expected[:,1] = np.bincount(a, minlength=g)
    expected[:,2] = np.bincount(a, weights=b, minlength=g)
    expected[:,3] = 2**31
    expected[:,4] = -2**31-1
    np.minimum.at(expected[:,3],a,b)
    np.maximum.at(expected[:,4],a,b)
    expected[expected[:,1]==0,3:] = 0
    if name == "bloodframe":
        lib = c.CDLL(str(library.resolve()))
        lib.bf_rollup.argtypes = [c.c_void_p,c.c_size_t]*5
        def run():
            out = np.empty((N,5),np.int64)
            used = lib.bf_rollup(keys.ctypes.data,N,v.ctypes.data,N,None,0,
                                 flags.ctypes.data,N,out.ctypes.data,out.size)
            if used < 0:
                raise RuntimeError(used)
            return out[:used]
        return run,expected
    make, report, _ = engine("bloodframe" if name=="previous" else name,library)
    frame = make((keys,v,flags))
    return lambda: report(frame),expected


def csv_setup(name, library, path):
    raw = path.read_bytes()
    expected = csv_bytes(None)
    if name == "pandas":
        import pandas as pd
        def run():
            frame = pd.read_csv(BytesIO(raw), dtype=np.int32)
            if list(frame) != ["row","customer","amount"]:
                raise ValueError("header")
            return frame.to_numpy()
    elif name == "polars":
        import polars as pl
        def run():
            frame = pl.read_csv(raw, schema_overrides=[pl.Int32]*3)
            if frame.columns != ["row","customer","amount"]:
                raise ValueError("header")
            return frame.to_numpy()
    else:
        lib = c.CDLL(str(library.resolve()))
        lib.bf_csv_i32.argtypes = [c.c_char_p,c.c_size_t,c.c_uint32,c.c_uint8,c.c_void_p,c.c_size_t]
        def run():
            if not raw.startswith(HEADER):
                raise ValueError("header")
            out = np.empty((N,3),np.int32)
            src = c.cast(c.c_char_p(raw),c.c_void_p).value + len(HEADER)
            used = lib.bf_csv_i32(c.cast(src,c.c_char_p),len(raw)-len(HEADER),3,44,
                                  out.ctypes.data,out.size)
            if used != N:
                raise RuntimeError(used)
            return out
    return run, expected


def sample(name, args, task):
    rng = np.random.default_rng(SEED)
    if task == "join":
        run, expected = join_setup(name,args.library,rng)
    elif task == "csv":
        run, expected = csv_setup(name,args.library,args.csv)
    else:
        run, expected = group_setup(name,args.library,rng,task)
    times = []
    for i in range(-1,args.repeats):
        start = time.perf_counter_ns()
        got = run()
        elapsed = time.perf_counter_ns()-start
        if got.dtype != expected.dtype or not np.array_equal(got,expected):
            raise ValueError((name,task,got.shape,got.dtype,expected.shape,expected.dtype))
        if i >= 0:
            times.append(elapsed)
        del got
    return dict(engine=name,task=task,rows=len(expected),samples_ns=times,
                median_ms=statistics.median(times)/1e6)


def main():
    p=argparse.ArgumentParser()
    p.add_argument("library",type=Path)
    p.add_argument("csv",type=Path)
    p.add_argument("--generate",action="store_true")
    p.add_argument("--engine",choices=["pandas","polars","bloodframe","previous"])
    p.add_argument("--repeats",type=int,default=7)
    p.add_argument("--tasks",nargs="+",choices=TASKS,default=TASKS)
    args=p.parse_args()
    if args.generate:
        if args.csv.exists():
            raise FileExistsError(args.csv)
        csv_bytes(args.csv)
        return
    if not args.engine or args.repeats<1:
        p.error("select one engine and at least one repeat")
    results=[]
    for t in args.tasks:
        if args.engine=="previous" and t=="csv":
            continue  # The previous CSV entry point is the Node streaming adapter.
        item=sample(args.engine,args,t)
        print(args.engine,t,round(item["median_ms"],3),file=sys.stderr,flush=True)
        results.append(item)
    if sys.platform=="win32":
        peak=psutil.Process().memory_info().peak_wset
    else:
        import resource
        peak=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*(1 if sys.platform=="darwin" else 1024)
    from importlib.metadata import version
    print(json.dumps(dict(seed=SEED,n=N,python=sys.version,platform=platform.platform(),
        processor=platform.processor(),cpus=os.cpu_count(),peak_bytes=peak,
        versions={k:version(k) for k in ("numpy","pandas","polars","psutil")},
        csv_sha256=hashlib.sha256(args.csv.read_bytes()).hexdigest(),
        dll_sha256=hashlib.sha256(args.library.read_bytes()).hexdigest(),runs=results)))


if __name__=="__main__":
    main()
