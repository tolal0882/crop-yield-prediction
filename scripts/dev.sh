#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONPATH="$PWD/backend"
export PATH="$PWD/.venv/bin:$PATH"
if [[ -x "$PWD/.workspace/node/bin/node" ]]; then
  export PATH="$PWD/.workspace/node/bin:$PATH"
fi
case "${1:-}" in
  migrate) alembic -c backend/alembic.ini upgrade head ;;
  admin) shift; python -m app.core.seed "$@" ;;
  api) uvicorn app.main:app --port 8000 --reload --reload-dir backend ;;
  worker) python -m app.workers.training ;;
  frontend) npm --prefix frontend run dev ;;
  *) printf 'Usage: %s {migrate|admin|api|worker|frontend}\n' "$0"; exit 2 ;;
esac
