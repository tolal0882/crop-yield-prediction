#!/bin/sh
set -eu

mkdir -p /srv/yieldlab/data/processed

attempt=1
until python -m app.core.ensure_db && alembic -c backend/alembic.ini upgrade head; do
  if [ "$attempt" -ge 10 ]; then
    echo "Database initialization failed after $attempt attempts" >&2
    exit 1
  fi
  echo "Waiting for database (attempt $attempt/10)..."
  attempt=$((attempt + 1))
  sleep 2
done

python -m app.core.bootstrap
python -m app.workers.training &
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
