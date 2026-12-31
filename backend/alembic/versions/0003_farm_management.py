"""Extend farm management tables with codes, lifecycle, GeoJSON, and import history."""
import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"


def upgrade():
    with op.batch_alter_table("locations") as batch:
        batch.add_column(sa.Column("commune", sa.String(length=160), nullable=True))
        batch.add_column(sa.Column("village", sa.String(length=160), nullable=True))
        batch.add_column(sa.Column("elevation_m", sa.Float(), nullable=True))
        batch.add_column(sa.Column("boundary_geojson", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("data_source", sa.String(length=160), nullable=True))
        batch.add_column(sa.Column("status", sa.String(length=40), nullable=False, server_default="active"))
        batch.add_column(sa.Column("archived_at", sa.DateTime(), nullable=True))
        batch.create_index("ix_locations_status", ["status"], unique=False)
        batch.create_index(
            "ix_locations_country_province_district",
            ["country", "province", "district"],
            unique=False,
        )

    with op.batch_alter_table("farms") as batch:
        batch.add_column(sa.Column("code", sa.String(length=64), nullable=True))
        batch.add_column(sa.Column("farm_type", sa.String(length=80), nullable=True))
        batch.add_column(sa.Column("total_area_ha", sa.Float(), nullable=True))
        batch.add_column(sa.Column("manager_user_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("description", sa.String(length=2000), nullable=True))
        batch.add_column(sa.Column("status", sa.String(length=40), nullable=False, server_default="active"))
        batch.add_column(sa.Column("registered_on", sa.Date(), nullable=True))
        batch.add_column(sa.Column("boundary_geojson", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("archived_at", sa.DateTime(), nullable=True))
        batch.create_unique_constraint("uq_farms_code", ["code"])
        batch.create_foreign_key("fk_farms_manager_user_id", "users", ["manager_user_id"], ["id"])
        batch.create_check_constraint("ck_farms_total_area_positive", "total_area_ha > 0")
        batch.create_index("ix_farms_manager_user_id", ["manager_user_id"], unique=False)
        batch.create_index("ix_farms_status", ["status"], unique=False)

    with op.batch_alter_table("zones") as batch:
        batch.add_column(sa.Column("code", sa.String(length=64), nullable=True))
        batch.add_column(sa.Column("area_ha", sa.Float(), nullable=True))
        batch.add_column(sa.Column("description", sa.String(length=2000), nullable=True))
        batch.add_column(sa.Column("boundary_geojson", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("status", sa.String(length=40), nullable=False, server_default="active"))
        batch.add_column(sa.Column("archived_at", sa.DateTime(), nullable=True))
        batch.create_unique_constraint("uq_zones_farm_code", ["farm_id", "code"])
        batch.create_check_constraint("ck_zones_area_positive", "area_ha > 0")
        batch.create_index("ix_zones_status", ["status"], unique=False)

    with op.batch_alter_table("blocks") as batch:
        batch.add_column(sa.Column("code", sa.String(length=64), nullable=True))
        batch.add_column(sa.Column("soil_type", sa.String(length=120), nullable=True))
        batch.add_column(sa.Column("irrigation_type", sa.String(length=120), nullable=True))
        batch.add_column(sa.Column("boundary_geojson", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("status", sa.String(length=40), nullable=False, server_default="active"))
        batch.add_column(sa.Column("notes", sa.String(length=2000), nullable=True))
        batch.add_column(sa.Column("archived_at", sa.DateTime(), nullable=True))
        batch.create_unique_constraint("uq_blocks_farm_code", ["farm_id", "code"])
        batch.create_index("ix_blocks_status", ["status"], unique=False)

    with op.batch_alter_table("cycles") as batch:
        batch.add_column(sa.Column("code", sa.String(length=64), nullable=True))
        batch.add_column(sa.Column("planned_start_date", sa.Date(), nullable=True))
        batch.add_column(sa.Column("planned_end_date", sa.Date(), nullable=True))
        batch.add_column(sa.Column("actual_start_date", sa.Date(), nullable=True))
        batch.add_column(sa.Column("actual_end_date", sa.Date(), nullable=True))
        batch.add_column(sa.Column("status", sa.String(length=40), nullable=False, server_default="planned"))
        batch.add_column(sa.Column("objectives", sa.String(length=2000), nullable=True))
        batch.add_column(sa.Column("notes", sa.String(length=2000), nullable=True))
        batch.add_column(sa.Column("archived_at", sa.DateTime(), nullable=True))
        batch.create_unique_constraint("uq_cycles_farm_code", ["farm_id", "code"])
        batch.create_index("ix_cycles_status", ["status"], unique=False)

    with op.batch_alter_table("batches") as batch:
        batch.alter_column("planted_on", existing_type=sa.Date(), nullable=True)
        batch.add_column(sa.Column("planned_planting_date", sa.Date(), nullable=True))
        batch.add_column(sa.Column("transplanted_on", sa.Date(), nullable=True))
        batch.add_column(sa.Column("planted_area_ha", sa.Float(), nullable=True))
        batch.add_column(sa.Column("expected_harvest_date", sa.Date(), nullable=True))
        batch.add_column(sa.Column("completed_on", sa.Date(), nullable=True))
        batch.add_column(sa.Column("status", sa.String(length=40), nullable=False, server_default="planned"))
        batch.add_column(sa.Column("notes", sa.String(length=2000), nullable=True))
        batch.add_column(sa.Column("archived_at", sa.DateTime(), nullable=True))
        batch.create_check_constraint("ck_batches_planted_area_positive", "planted_area_ha > 0")
        batch.create_check_constraint(
            "ck_batches_planting_date_present",
            "planted_on IS NOT NULL OR planned_planting_date IS NOT NULL",
        )
        batch.create_index("ix_batches_status", ["status"], unique=False)

    op.execute("UPDATE batches SET status = 'planted' WHERE planted_on IS NOT NULL AND status = 'planned'")

    op.create_table(
        "farm_import_runs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("farm_id", sa.Integer(), sa.ForeignKey("farms.id"), nullable=True, index=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False, index=True),
        sa.Column("entity_type", sa.String(length=40), nullable=False),
        sa.Column("filename", sa.String(length=160), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=40), nullable=False),
        sa.Column("total_rows", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("inserted_rows", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("skipped_rows", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("summary", sa.JSON(), nullable=False),
    )


def downgrade():
    op.drop_table("farm_import_runs")

    with op.batch_alter_table("batches") as batch:
        batch.drop_index("ix_batches_status")
        batch.drop_constraint("ck_batches_planting_date_present", type_="check")
        batch.drop_constraint("ck_batches_planted_area_positive", type_="check")
        batch.drop_column("archived_at")
        batch.drop_column("notes")
        batch.drop_column("status")
        batch.drop_column("completed_on")
        batch.drop_column("expected_harvest_date")
        batch.drop_column("planted_area_ha")
        batch.drop_column("transplanted_on")
        batch.drop_column("planned_planting_date")
        batch.alter_column("planted_on", existing_type=sa.Date(), nullable=False)

    with op.batch_alter_table("cycles") as batch:
        batch.drop_index("ix_cycles_status")
        batch.drop_constraint("uq_cycles_farm_code", type_="unique")
        batch.drop_column("archived_at")
        batch.drop_column("notes")
        batch.drop_column("objectives")
        batch.drop_column("status")
        batch.drop_column("actual_end_date")
        batch.drop_column("actual_start_date")
        batch.drop_column("planned_end_date")
        batch.drop_column("planned_start_date")
        batch.drop_column("code")

    with op.batch_alter_table("blocks") as batch:
        batch.drop_index("ix_blocks_status")
        batch.drop_constraint("uq_blocks_farm_code", type_="unique")
        batch.drop_column("archived_at")
        batch.drop_column("notes")
        batch.drop_column("status")
        batch.drop_column("boundary_geojson")
        batch.drop_column("irrigation_type")
        batch.drop_column("soil_type")
        batch.drop_column("code")

    with op.batch_alter_table("zones") as batch:
        batch.drop_index("ix_zones_status")
        batch.drop_constraint("ck_zones_area_positive", type_="check")
        batch.drop_constraint("uq_zones_farm_code", type_="unique")
        batch.drop_column("archived_at")
        batch.drop_column("status")
        batch.drop_column("boundary_geojson")
        batch.drop_column("description")
        batch.drop_column("area_ha")
        batch.drop_column("code")

    with op.batch_alter_table("farms") as batch:
        batch.drop_index("ix_farms_status")
        batch.drop_index("ix_farms_manager_user_id")
        batch.drop_constraint("ck_farms_total_area_positive", type_="check")
        batch.drop_constraint("fk_farms_manager_user_id", type_="foreignkey")
        batch.drop_constraint("uq_farms_code", type_="unique")
        batch.drop_column("archived_at")
        batch.drop_column("boundary_geojson")
        batch.drop_column("registered_on")
        batch.drop_column("status")
        batch.drop_column("description")
        batch.drop_column("manager_user_id")
        batch.drop_column("total_area_ha")
        batch.drop_column("farm_type")
        batch.drop_column("code")

    with op.batch_alter_table("locations") as batch:
        batch.drop_index("ix_locations_country_province_district")
        batch.drop_index("ix_locations_status")
        batch.drop_column("archived_at")
        batch.drop_column("status")
        batch.drop_column("data_source")
        batch.drop_column("boundary_geojson")
        batch.drop_column("elevation_m")
        batch.drop_column("village")
        batch.drop_column("commune")
