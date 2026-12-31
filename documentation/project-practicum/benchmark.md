# Rust thermal-time benchmark

Measured on Apple Silicon Mac15,3 with macOS arm64 and Python 3.12.7. The benchmark used 172 complete days from the supplied hourly weather CSV. It repeated the observed temperature ranges for 113 blocks to reproduce the workload shape without assuming that the blocks had different measured temperatures. Each implementation ran 15 times after warm-up. Rayon had four threads. Compared outputs matched element-for-element.

| Implementation | Median wall time | Minimum wall time | Peak process RSS |
| --- | ---: | ---: | ---: |
| Python thermal loop | 3.200 ms | 3.133 ms | 75.16 MiB |
| Rust batch with PyO3 | 0.603 ms | 0.593 ms | 69.08 MiB |

Rust’s median was about 5.3 times faster than the equivalent Python loop for this batch. The timings include conversion at the Python boundary. Peak RSS measures the whole child process and includes library imports, parity checks and Python inputs, so it cannot isolate memory used by the kernel. This comparison covers a batch thermal workload. Single-record inference, end-to-end API latency and a vectorized NumPy baseline were outside the measurement.

To rerun, compile the extension with Maturin and execute `python scripts/benchmark.py`. For the notebook summary, redirect the report to `data/interim/benchmark.json`.
