"""Run with python -m app.workers.training. PostgreSQL is the durable queue."""
import argparse
import hashlib
import json
import logging
import shutil
import subprocess
import time
import uuid
from datetime import timedelta

import joblib
import pandas as pd
from sqlalchemy import select
from yieldlab_ml.training import TrainingBlocked, train_model

from app.core.config import ROOT, settings
from app.core.db import engine
from app.models import schema as s
from app.security.access import now

logger = logging.getLogger(__name__)


class Cancelled(Exception):
    pass


def claim():
    with engine.begin() as db:
        old = now() - timedelta(hours=2)
        db.execute(s.jobs.update().where(s.jobs.c.status == "running", s.jobs.c.started_at < old)
                   .values(status="failed", progress={"message": "Worker exceeded its two-hour lease"}, finished_at=now()))
        query = select(s.jobs).where(s.jobs.c.status == "queued").order_by(s.jobs.c.id).limit(1)
        if engine.dialect.name == "postgresql":
            query = query.with_for_update(skip_locked=True)
        row = db.execute(query).mappings().first()
        if row is not None:
            updated = db.execute(s.jobs.update().where(s.jobs.c.id == row["id"], s.jobs.c.status == "queued")
                                 .values(status="running", started_at=now())).rowcount
            return row if updated else None
    return None


def run(job):
    job_id = job["id"]

    def progress(**values):
        with engine.begin() as db:
            updated = db.execute(s.jobs.update().where(s.jobs.c.id == job_id, s.jobs.c.status == "running")
                                 .values(progress=values)).rowcount
            if not updated:
                raise Cancelled

    artifact = None
    saved = False
    try:
        with engine.connect() as db:
            dataset = db.execute(select(s.datasets).where(s.datasets.c.id == job["dataset_id"])).mappings().one()
        with (settings.artifact_dir / dataset["artifact"]).open() as stream:
            frame = pd.DataFrame(json.load(stream))
        progress(stage="training")
        estimator, metrics, details = train_model(frame, job["algorithm"], job["parameters"], progress)
        version = None
        if shutil.which("git"):
            command = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=False)
            version = command.stdout.strip() or None
        source = ROOT / "machine-learning" / "src" / "yieldlab_ml"
        digest = hashlib.sha256()
        for path in sorted(source.glob("*.py")):
            digest.update(path.name.encode() + b"\0" + path.read_bytes())
        details.update(dataset_id=dataset["id"], code_version=version, pipeline_sha256=digest.hexdigest())
        artifact = settings.artifact_dir / f"{uuid.uuid4().hex}.joblib"
        joblib.dump({"estimator": estimator, "metadata": details}, artifact)
        with engine.begin() as db:
            updated = db.execute(s.jobs.update().where(s.jobs.c.id == job_id, s.jobs.c.status == "running")
                                 .values(status="completed", finished_at=now(), progress={"stage": "completed"})).rowcount
            if not updated:
                raise Cancelled
            experiment_id = db.execute(s.experiments.insert().values(farm_id=job["farm_id"],
                job_id=job_id, metrics=metrics, metadata=details)).inserted_primary_key[0]
            db.execute(s.models.insert().values(farm_id=job["farm_id"], experiment_id=experiment_id,
                crop_id=dataset["crop_id"], target=dataset["target"], cutoff_dat=dataset["cutoff_dat"],
                state="candidate", artifact=artifact.name))
        saved = True
    except Cancelled:
        logger.info("Training job %s cancelled", job_id)
    except Exception as error:
        blocked = isinstance(error, (TrainingBlocked, ImportError))
        if not blocked:
            logger.exception("Training job %s failed", job_id)
        with engine.begin() as db:
            db.execute(s.jobs.update().where(s.jobs.c.id == job_id, s.jobs.c.status == "running")
                       .values(status="blocked" if blocked else "failed", finished_at=now(),
                               progress={"message": str(error)[:500] if blocked else "Training failed. See worker logs."}))
    finally:
        if artifact and not saved:
            artifact.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    redis = None
    if settings.redis_url:
        from redis import Redis
        redis = Redis.from_url(settings.redis_url, socket_connect_timeout=1, socket_timeout=4)
    while True:
        if job := claim():
            run(job)
        elif args.once:
            return
        elif redis:
            from redis.exceptions import RedisError
            try:
                redis.brpop("yieldlab:jobs", timeout=3)
            except RedisError:
                time.sleep(3)
        else:
            time.sleep(3)


if __name__ == "__main__":
    main()
