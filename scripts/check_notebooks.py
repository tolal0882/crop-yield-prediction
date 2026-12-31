import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import nbformat
from jupyter_client import KernelManager
from jupyter_client.kernelspec import KernelSpecManager
from nbclient import NotebookClient

root = Path(__file__).resolve().parents[1]
with TemporaryDirectory(prefix="yieldlab-kernel-") as directory:
    kernel = Path(directory) / "yieldlab-check"
    kernel.mkdir()
    (kernel / "kernel.json").write_text(json.dumps({
        "argv": [sys.executable, "-m", "ipykernel_launcher", "-f", "{connection_file}"],
        "display_name": "YieldLab notebook checks", "language": "python",
    }))
    kernels = KernelSpecManager(kernel_dirs=[directory])
    for path in sorted((root / "machine-learning/notebooks").glob("*.ipynb")):
        notebook = nbformat.read(path, as_version=4)
        nbformat.validate(notebook)
        manager = KernelManager(kernel_name="yieldlab-check", kernel_spec_manager=kernels, transport="ipc")
        try:
            NotebookClient(notebook, km=manager, resources={"metadata": {"path": str(root)}},
                           timeout=90).execute()
        finally:
            if manager.has_kernel:
                manager.shutdown_kernel(now=True)
        print(f"Executed {path.name}", flush=True)
