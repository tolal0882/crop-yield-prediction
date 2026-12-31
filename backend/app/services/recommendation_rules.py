"""Evaluate administrator-configured observation thresholds for agronomist review."""
import operator

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import select

from app.core.db import database
from app.models import schema as s
from app.security.access import audit, now, principal, require
from app.services.research import get

router = APIRouter(tags=["decision support"])


class Rule(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    crop_id: int
    measurement: str = Field(min_length=1, max_length=80)
    below: bool
    threshold: float
    title: str = Field(min_length=1, max_length=160)
    detail: str = Field(min_length=1, max_length=1600)


class RuleInput(BaseModel):
    batch_id: int


@router.post("/recommendations/evaluate")
def evaluate(body: RuleInput, db=Depends(database), user=Depends(principal)):
    require(user, "review")
    batch = get(db, user, s.batches, body.batch_id)
    variety = get(db, user, s.varieties, batch["variety_id"])
    day = now().date()
    rules = []
    invalid = 0
    for setting in db.execute(select(s.system_settings).where(
        s.system_settings.c.name.like("observation-rule:%")
    )).mappings():
        try:
            rule = Rule.model_validate(setting["value"])
        except ValidationError:
            invalid += 1
            continue
        if rule.crop_id == variety["crop_id"]:
            rules.append((setting["id"], rule))
    history = db.execute(select(s.observations).where(s.observations.c.batch_id == body.batch_id,
        s.observations.c.farm_id == batch["farm_id"], s.observations.c.available_on <= day)
        .order_by(s.observations.c.observed_on.desc(), s.observations.c.available_on.desc(),
                  s.observations.c.id.desc())).mappings().all()
    # Serialize rule writes per farm so concurrent evaluation does not duplicate a finding.
    db.execute(select(s.farms.c.id).where(s.farms.c.id == batch["farm_id"]).with_for_update())
    created = []
    for rule_id, rule in rules:
        compare = operator.lt if rule.below else operator.gt
        sample = next((entry for entry in history if rule.measurement in entry["measurements"]), None)
        if sample is None:
            continue
        value = sample["measurements"][rule.measurement]
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not compare(value, rule.threshold):
            continue
        provenance = f"rule:{rule_id}:observation:{sample['id']}"
        existing = db.scalar(select(s.recommendations.c.id).where(
            s.recommendations.c.farm_id == batch["farm_id"], s.recommendations.c.source == provenance))
        if existing is not None:
            continue
        detail = (f"{rule.detail} Measured {rule.measurement} = {value:g} on {sample['observed_on']}. "
                  f"Rule threshold: {rule.threshold:g} ({'below' if rule.below else 'above'}).")
        record_id = db.execute(s.recommendations.insert().values(farm_id=batch["farm_id"],
            title=rule.title, detail=detail, state="pending_review", source=provenance)).inserted_primary_key[0]
        audit(db, user, "rule_evaluation", s.recommendations, record_id, batch["farm_id"])
        created.append(record_id)
    return {"created": created, "rules_applied": len(rules), "invalid_rule_definitions": invalid}
