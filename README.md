# YieldLab Cambodia

**Cambodia Crop Yield Prediction Using AI: A Multi-Crop Framework with a Chili Production Case Study**  
Long Tola · Royal University of Phnom Penh · Data Science and Engineering

YieldLab combines farm records, QA/QC, harvest monitoring and cutoff-specific yield experiments. Red Sky 86 F1 Hot Chilli from Pursat Province is the initial case study. Crop profiles, varieties and growth stages are database-configurable.

## Local setup

Use Python 3.12, Node 22 LTS, Rust and optionally Docker Desktop. Run commands from the repository root.

```sh
uv venv --python 3.12 .venv
source .venv/bin/activate
uv pip install -r backend/requirements.txt -e machine-learning nbclient nbformat ipykernel matplotlib maturin
# Use the project-local ARM64 Node if this workspace contains it.
if [ -x .workspace/node/bin/node ]; then export PATH="$PWD/.workspace/node/bin:$PATH"; fi
npm --prefix frontend ci
./scripts/dev.sh migrate
./scripts/dev.sh admin --email you@example.com --name "Your name"
```

The administrator command prompts for a password. The default database is a local SQLite file for a lightweight walkthrough. For PostGIS and Redis, follow the deployment instructions before running the migration. The administrator seed adds roles, permissions, crop profiles and chili growth stages. Add your farm and field records through the application.

Open three terminals and start the services.

```sh
./scripts/dev.sh api
./scripts/dev.sh worker
./scripts/dev.sh frontend
```

Open [YieldLab](http://127.0.0.1:5173) and [OpenAPI](http://127.0.0.1:8000/docs).

### Demo account

For a local Docker walkthrough, start with `DEMO_ENABLED=true docker compose up --build -d`, then choose **Try demo account** on the sign-in screen. The demo session lasts one hour and opens a read-only workspace with synthetic farm and harvest records. Other deployments leave demo access disabled by default.

If the workstation Node installation fails to start, use an ARM64 Node 22 binary in `.workspace/node/bin/` or use another working Node 22 installation. The development script recognizes the workspace-local path.

## Case-study research

The weather CSV is in `data/raw/weather/`, and the QA/QC workbooks are in `data/raw/agricultural/`. The earlier notebook and its agronomic source documents are in `references/`. Its derived CSVs are in `data/processed/legacy/`. The current notebooks read the canonical data folders, and the earlier notebook remains available as a methodological reference with its original contents. Raw and derived farm files are ignored by Git.

Run the audit to write the source inventory and identity review to `data/interim/source-audit.json`. The local relocation record in `data/interim/legacy-relocation.json` lists the original paths, destinations, and SHA-256 digests.

```sh
python scripts/audit_case_study.py
maturin develop --manifest-path rust-engine/Cargo.toml --release
python scripts/benchmark.py > data/interim/benchmark.json
python scripts/check_notebooks.py
```

Open [the master notebook](machine-learning/notebooks/00_End_to_End_Crop_Yield_Prediction.ipynb) in VS Code and select `.venv/bin/python`. Install `-e 'machine-learning[research]'` for XGBoost, PyTorch, Jupyter and MLflow. On macOS, XGBoost also needs an ARM64 OpenMP runtime. The ANN is opt-in and uses CPU by default. A request for MPS falls back to CPU when unavailable.

The original harvest workbook is absent from the workspace. The QA/QC workbook supports a 113-block, 10-zone inventory. Derived reference tables contain 45 Tier 1 rows and 10 Stage 7 identities. Case-study model evaluation, harvest label counts and verified forecasts are pending. To run experiments, import a reviewed cutoff-specific matrix using the [data dictionary](data/data-dictionary/README.md).

## Verification

```sh
PYTHONPATH=backend pytest backend/tests
cargo test --manifest-path rust-engine/Cargo.toml --locked
npm --prefix frontend run test
npm --prefix frontend run build
npm --prefix frontend exec -- playwright install chromium
npm --prefix frontend run e2e
```

Playwright starts isolated local services on ports 8000 and 5173. Stop development processes on those ports before running the tests.

## Documentation

- [System architecture and ER diagram](documentation/architecture/README.md)
- [API guide](documentation/api/README.md)
- [Data dictionary and import format](data/data-dictionary/README.md)
- [Research protocol and evaluation](documentation/project-practicum/research.md)
- [Measured Rust benchmark](documentation/project-practicum/benchmark.md)
- [Agricultural operating manual](documentation/user-manual/README.md)
- [Deployment, security and maintenance](infrastructure/README.md)
- [Project Practicum presentation agenda](documentation/project-practicum/presentation.md)
- [Data Science for Agriculture presentation agenda](documentation/data-science-for-agriculture/presentation.md)
