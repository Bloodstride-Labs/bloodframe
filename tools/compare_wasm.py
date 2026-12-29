"""Alternate engines within pairs after warmup. Keep both runtimes resident."""
from hashlib import sha256
from pathlib import Path
import argparse
import json
import platform
import subprocess
from time import perf_counter_ns
from statistics import median

import numpy as np
import polars as pl

from scale import csv_bytes


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("csv",type=Path)
    args = p.parse_args()
    matrix = csv_bytes(None if args.csv.exists() else args.csv)
    expected = sha256(matrix.tobytes(order="C")).hexdigest()
    raw = args.csv.read_bytes()
    names = ["row","customer","amount"]

    def polars():
        start = perf_counter_ns()
        frame = pl.read_csv(raw, schema_overrides=[pl.Int32]*3)
        if frame.columns != names:
            raise ValueError("header")
        result = frame.to_numpy()
        elapsed = (perf_counter_ns()-start)/1e6
        if (result.dtype!=np.int32 or result.shape!=(1000000,3)
                or sha256(result.tobytes(order="C")).hexdigest()!=expected):
            raise ValueError("Unexpected matrix")
        return elapsed

    command = ["node", str(Path(__file__).with_name("wasm_trials.mjs")), str(args.csv), expected]
    with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as child:
        def wasm():
            print("parse", file=child.stdin, flush=True)
            return json.loads(child.stdout.readline())

        info = json.loads(child.stdout.readline())
        pairs = []
        try:
            for i in range(36):
                order = (wasm, polars) if i%2==0 else (polars, wasm)
                pairs.append({fn.__name__:fn() for fn in order})
        finally:
            child.stdin.close()
            if child.wait(30):
                raise RuntimeError("Wasm worker failed")
    runs = pairs[4:]
    print(json.dumps(dict(sha256=sha256(raw).hexdigest(), bytes=len(raw),matrix_sha256=expected,
        platform=platform.platform(),python=platform.python_version(),wasm=info,
        polars=dict(version=pl.__version__,workers=pl.thread_pool_size()),warmup_ms=pairs[:4],
        samples_ms=runs,median_ms={key:median(row[key] for row in runs) for key in ("wasm","polars")}),indent=2))


if __name__=="__main__":
    main()
