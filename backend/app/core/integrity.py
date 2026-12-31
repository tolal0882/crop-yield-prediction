"""SHA-256 integrity hashing and verification helpers for agricultural data provenance."""
import hashlib
import hmac
import json
from pathlib import Path
from typing import Any


def sha256_file(path: Path) -> str:
    """Stream a file in 64 KiB chunks and return its lowercase SHA-256 hex digest."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65_536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def sha256_record(payload: dict[str, Any]) -> str:
    """Return a deterministic SHA-256 hex digest for a canonical JSON record."""
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def verify_record_hash(payload: dict[str, Any], expected: str) -> bool:
    """Constant-time verification of a record's canonical SHA-256 digest."""
    if not expected:
        return False
    return hmac.compare_digest(sha256_record(payload), expected.strip().lower())
