from sqlalchemy import (
    JSON, Boolean, CheckConstraint, Column, Date, DateTime, Float, ForeignKey,
    Index, Integer, MetaData, String, Table, UniqueConstraint, func, true,
)

metadata = MetaData()


def ref(name, table, *, optional=False):
    return Column(name, Integer, ForeignKey(f"{table}.id"), nullable=optional, index=True)


def field(name, kind=String(160), *, optional=False):
    return Column(name, kind, nullable=optional)


def table(name, *columns):
    return Table(name, metadata, Column("id", Integer, primary_key=True),
                 Column("created_at", DateTime, nullable=False, server_default=func.now()), *columns)


def scoped(name, *columns):
    return table(name, ref("farm_id", "farms"), *columns)


roles = table("roles", Column("name", String(40), unique=True, nullable=False))
permissions = table("permissions", Column("name", String(40), unique=True, nullable=False))
role_permissions = table("role_permissions", ref("role_id", "roles"), ref("permission_id", "permissions"),
                         UniqueConstraint("role_id", "permission_id"))
users = table("users", Column("email", String(254), unique=True, nullable=False),
              field("name"), field("password_hash", String(255)), ref("role_id", "roles"),
              Column("active", Boolean, server_default=true(), nullable=False))
sessions = table("sessions", ref("user_id", "users"),
                 Column("token_hash", String(64), unique=True, nullable=False),
                 field("expires_at", DateTime))
locations = table(
    "locations",
    field("country"),
    field("province"),
    field("district", optional=True),
    field("commune", optional=True),
    field("village", optional=True),
    field("latitude", Float, optional=True),
    field("longitude", Float, optional=True),
    field("elevation_m", Float, optional=True),
    field("boundary_geojson", JSON, optional=True),
    field("data_source", optional=True),
    Column("status", String(40), nullable=False, server_default="active", index=True),
    field("archived_at", DateTime, optional=True),
    CheckConstraint("latitude BETWEEN -90 AND 90"),
    CheckConstraint("longitude BETWEEN -180 AND 180"),
    Index("ix_locations_country_province_district", "country", "province", "district"),
)
farms = table(
    "farms",
    Column("code", String(64), nullable=True, unique=True),
    field("name"),
    field("farm_type", String(80), optional=True),
    field("total_area_ha", Float, optional=True),
    ref("manager_user_id", "users", optional=True),
    ref("location_id", "locations"),
    field("description", String(2000), optional=True),
    Column("status", String(40), nullable=False, server_default="active", index=True),
    field("registered_on", Date, optional=True),
    field("boundary_geojson", JSON, optional=True),
    field("archived_at", DateTime, optional=True),
    CheckConstraint("total_area_ha > 0", name="ck_farms_total_area_positive"),
)
farm_access = scoped("farm_access", ref("user_id", "users"), UniqueConstraint("farm_id", "user_id"))
zones = scoped(
    "zones",
    field("code", String(64), optional=True),
    field("name"),
    field("area_ha", Float, optional=True),
    field("description", String(2000), optional=True),
    field("boundary_geojson", JSON, optional=True),
    Column("status", String(40), nullable=False, server_default="active", index=True),
    field("archived_at", DateTime, optional=True),
    UniqueConstraint("farm_id", "name"),
    UniqueConstraint("farm_id", "code", name="uq_zones_farm_code"),
    CheckConstraint("area_ha > 0", name="ck_zones_area_positive"),
)
blocks = scoped(
    "blocks",
    ref("zone_id", "zones"),
    field("code", String(64), optional=True),
    field("name"),
    field("area_ha", Float, optional=True),
    field("soil_type", String(120), optional=True),
    field("irrigation_type", String(120), optional=True),
    field("boundary_geojson", JSON, optional=True),
    Column("status", String(40), nullable=False, server_default="active", index=True),
    field("notes", String(2000), optional=True),
    field("archived_at", DateTime, optional=True),
    UniqueConstraint("zone_id", "name"),
    UniqueConstraint("farm_id", "code", name="uq_blocks_farm_code"),
    CheckConstraint("area_ha > 0"),
)
crops = table("crops", Column("name", String(160), unique=True, nullable=False),
              field("base_temperature_c", Float, optional=True))
varieties = table("varieties", ref("crop_id", "crops"), field("name"), UniqueConstraint("crop_id", "name"))
stages = table("stages", ref("variety_id", "varieties"), field("sequence", Integer), field("name"),
               UniqueConstraint("variety_id", "sequence"), CheckConstraint("sequence > 0"))
cycles = scoped(
    "cycles",
    field("code", String(64), optional=True),
    field("name"),
    field("season"),
    field("year", Integer),
    field("planned_start_date", Date, optional=True),
    field("planned_end_date", Date, optional=True),
    field("actual_start_date", Date, optional=True),
    field("actual_end_date", Date, optional=True),
    Column("status", String(40), nullable=False, server_default="planned", index=True),
    field("objectives", String(2000), optional=True),
    field("notes", String(2000), optional=True),
    field("archived_at", DateTime, optional=True),
    UniqueConstraint("farm_id", "code", name="uq_cycles_farm_code"),
)
batches = scoped(
    "batches",
    ref("block_id", "blocks"),
    ref("variety_id", "varieties"),
    ref("cycle_id", "cycles"),
    field("code"),
    field("planned_planting_date", Date, optional=True),
    field("planted_on", Date, optional=True),
    field("transplanted_on", Date, optional=True),
    field("planted_area_ha", Float, optional=True),
    field("plant_count", Integer, optional=True),
    field("expected_harvest_date", Date, optional=True),
    field("completed_on", Date, optional=True),
    Column("status", String(40), nullable=False, server_default="planned", index=True),
    field("notes", String(2000), optional=True),
    field("archived_at", DateTime, optional=True),
    UniqueConstraint("block_id", "code", "planted_on"),
    CheckConstraint("plant_count > 0"),
    CheckConstraint("planted_area_ha > 0", name="ck_batches_planted_area_positive"),
    CheckConstraint("planted_on IS NOT NULL OR planned_planting_date IS NOT NULL",
                    name="ck_batches_planting_date_present"),
)
farm_import_runs = table(
    "farm_import_runs",
    ref("farm_id", "farms", optional=True),
    ref("user_id", "users"),
    field("entity_type", String(40)),
    field("filename"),
    field("sha256", String(64)),
    field("status", String(40)),
    Column("total_rows", Integer, nullable=False, server_default="0"),
    Column("inserted_rows", Integer, nullable=False, server_default="0"),
    Column("skipped_rows", Integer, nullable=False, server_default="0"),
    Column("error_count", Integer, nullable=False, server_default="0"),
    field("summary", JSON),
)


def event(name, *columns, with_stage=False):
    stage = [ref("stage_id", "stages", optional=True)] if with_stage else []
    return scoped(name, ref("batch_id", "batches"), field("observed_on", Date),
                  field("available_on", Date), field("source"), *stage, *columns,
                  CheckConstraint("available_on >= observed_on"))


observations = event("observations", field("measurements", JSON), with_stage=True)
quality_records = event("quality_records", field("status"), field("notes", String(2000)), with_stage=True)
weather = event("weather", field("minimum_c", Float), field("maximum_c", Float),
                field("rainfall_mm", Float, optional=True), field("humidity_pct", Float, optional=True),
                field("solar_wm2", Float, optional=True), field("et_mm", Float, optional=True),
                CheckConstraint("minimum_c <= maximum_c"), CheckConstraint("rainfall_mm >= 0"),
                CheckConstraint("humidity_pct BETWEEN 0 AND 100"))
soil = event("soil", field("measurements", JSON))
harvests = event("harvests", field("weight_kg", Float), field("ripeness"), field("grade"),
                 field("round", Integer, optional=True), field("verified", Boolean),
                 CheckConstraint("weight_kg >= 0"), CheckConstraint("round > 0"))
dataset_imports = scoped("dataset_imports", field("filename"), field("sha256", String(64)),
                         field("status"), field("summary", JSON))
datasets = scoped("datasets", ref("import_id", "dataset_imports"), ref("crop_id", "crops"),
                  field("name"), field("target"), field("cutoff_dat", Integer), field("status"),
                  field("artifact"), UniqueConstraint("import_id"))
data_quality_issues = scoped("data_quality_issues", ref("import_id", "dataset_imports"),
                             field("severity"), field("detail", String(2000)))
jobs = scoped("jobs", ref("dataset_id", "datasets"), ref("requested_by", "users"), field("algorithm"),
              field("status"), field("parameters", JSON), field("progress", JSON),
              field("started_at", DateTime, optional=True), field("finished_at", DateTime, optional=True))
experiments = scoped("experiments", ref("job_id", "jobs"), field("metrics", JSON), field("metadata", JSON))
models = scoped("models", ref("experiment_id", "experiments"), ref("crop_id", "crops"), field("target"),
                field("cutoff_dat", Integer), field("state"), field("artifact"), UniqueConstraint("experiment_id"))
predictions = scoped("predictions", ref("model_id", "models"), ref("batch_id", "batches"),
                     field("cutoff", Date), field("value", Float), field("unit"))
intervals = table("intervals", ref("prediction_id", "predictions"),
                  field("lower", Float), field("upper", Float), field("coverage", Float),
                  CheckConstraint("lower <= upper"), CheckConstraint("coverage > 0 AND coverage < 1"))
recommendations = scoped("recommendations", field("title"), field("detail", String(2000)),
                         field("state"), field("source"))
alerts = scoped("alerts", field("title"), field("detail", String(2000)), field("severity"), field("state"))
reports = scoped("reports", field("title"), field("kind"), field("content", JSON))
audit_logs = table("audit_logs", ref("user_id", "users"), ref("farm_id", "farms", optional=True),
                   field("action"), field("entity"), field("record_id", Integer))
system_settings = table("system_settings", Column("name", String(160), unique=True, nullable=False),
                        field("value", JSON))

demo_workspace = table("demo_workspace", ref("user_id", "users"), ref("farm_id", "farms"),
                       ref("location_id", "locations"), ref("crop_id", "crops"),
                       ref("variety_id", "varieties"), CheckConstraint("id = 1"))
