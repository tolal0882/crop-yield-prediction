import json
from pathlib import Path

from yieldlab_ml.ingestion import case_study, inventory

root = Path(__file__).resolve().parents[1]
output = root / "data/interim/source-audit.json"
output.parent.mkdir(parents=True, exist_ok=True)
with output.open("w", encoding="utf-8") as stream:
    json.dump({"case_study": case_study(root), "sources": list(inventory(root))}, stream, indent=2)
print(json.dumps(case_study(root), indent=2))
