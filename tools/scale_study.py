"""Collect a four-round comparison without reusing engine processes."""
import argparse
import json
from pathlib import Path
import statistics
import subprocess
import sys

ORDER = ("bloodframe", "pandas", "polars", "previous")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("previous", type=Path)
    p.add_argument("candidate", type=Path)
    p.add_argument("csv", type=Path)
    p.add_argument("out", type=Path)
    args = p.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    bench = Path(__file__).with_name("scale.py")
    if not args.csv.exists():
        subprocess.run([sys.executable, bench, args.candidate, args.csv, "--generate"], check=True)
    samples = {}
    fingerprints = set()
    for i in range(4):
        for j in (0,1,3,2):
            name = ORDER[(i+j)%4]
            lib = args.previous if name == "previous" else args.candidate
            result = json.loads(subprocess.check_output([sys.executable,bench,lib,args.csv,
                "--engine",name,"--repeats","3"]))
            fingerprints.add(result["csv_sha256"])
            if len(fingerprints) != 1:
                raise ValueError("CSV changed between measurements")
            for row in result["runs"]:
                samples.setdefault((name,row["task"]),[]).extend(row["samples_ns"])
            (args.out/f"{i}-{name}.json").write_text(json.dumps(result,indent=2)+"\n")
    for (name,task),values in sorted(samples.items()):
        if len(values)!=12:
            raise ValueError("Missing samples")
        print(name,task,round(statistics.median(values)/1e6,3))


if __name__ == "__main__":
    main()
