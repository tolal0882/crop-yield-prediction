"""Benchmark Python and Rust on a real shape, in separate child processes."""
import argparse
import json
import os
import platform
import resource
import statistics
import subprocess
import sys
from pathlib import Path
from time import perf_counter

from yieldlab_ml.features import thermal_series
from yieldlab_ml.weather import daily_temperatures, weather_source

ROOT = Path(__file__).resolve().parents[1]


def workload():
    source = weather_source(ROOT)
    if source is None:
        raise SystemExit("No hourly weather source found.")
    daily = daily_temperatures(source)
    if not daily:
        raise SystemExit("Weather source has no complete hourly days.")
    return [row["minimum_c"] for row in daily], [row["maximum_c"] for row in daily]


def measure(engine):
    from yieldlab_rust import thermal_batch

    lows, highs = workload()
    blocks = [(lows, highs)] * 113
    baseline = [thermal_series(low, high, 10, native=False) for low, high in blocks]
    assert baseline == thermal_batch(blocks, 10)
    if engine == "python":
        call = lambda: [thermal_series(low, high, 10, native=False) for low, high in blocks]
    else:
        call = lambda: thermal_batch(blocks, 10)
    call()
    elapsed = []
    for _ in range(15):
        started = perf_counter()
        call()
        elapsed.append((perf_counter() - started) * 1000)
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return {"implementation": engine, "days_per_block": len(lows), "blocks": len(blocks),
            "median_ms": round(statistics.median(elapsed), 3), "min_ms": round(min(elapsed), 3),
            "process_peak_rss_mib": round(rss / (1024**2 if sys.platform == "darwin" else 1024), 2)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--engine", choices=["python", "rust"])
    args = parser.parse_args()
    if args.engine:
        print(json.dumps(measure(args.engine)))
    else:
        results = [
            json.loads(subprocess.check_output([sys.executable, __file__, "--engine", engine],
                       text=True, env={**os.environ, "RAYON_NUM_THREADS": "4"}))
            for engine in ("python", "rust")
        ]
        print(json.dumps({"platform": platform.platform(), "python": platform.python_version(),
                          "runs_per_implementation": 15, "rayon_threads": 4, "results": results}, indent=2))
