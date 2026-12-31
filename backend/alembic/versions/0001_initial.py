"""Initial normalized YieldLab schema."""
import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None


def upgrade():
    if op.get_bind().dialect.name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
    op.create_table('crops',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.Column('base_temperature_c', sa.Float(), nullable=True),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('name')
    )
    op.create_table('locations',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('country', sa.String(length=160), nullable=False),
    sa.Column('province', sa.String(length=160), nullable=False),
    sa.Column('district', sa.String(length=160), nullable=True),
    sa.Column('latitude', sa.Float(), nullable=True),
    sa.Column('longitude', sa.Float(), nullable=True),
    sa.CheckConstraint('latitude BETWEEN -90 AND 90'),
    sa.CheckConstraint('longitude BETWEEN -180 AND 180'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('permissions',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('name', sa.String(length=40), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('name')
    )
    op.create_table('roles',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('name', sa.String(length=40), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('name')
    )
    op.create_table('system_settings',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.Column('value', sa.JSON(), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('name')
    )
    op.create_table('farms',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.Column('location_id', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['location_id'], ['locations.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_farms_location_id'), 'farms', ['location_id'], unique=False)
    op.create_table('role_permissions',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('role_id', sa.Integer(), nullable=False),
    sa.Column('permission_id', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['permission_id'], ['permissions.id'], ),
    sa.ForeignKeyConstraint(['role_id'], ['roles.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('role_id', 'permission_id')
    )
    op.create_index(op.f('ix_role_permissions_permission_id'), 'role_permissions', ['permission_id'], unique=False)
    op.create_index(op.f('ix_role_permissions_role_id'), 'role_permissions', ['role_id'], unique=False)
    op.create_table('users',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('email', sa.String(length=254), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.Column('password_hash', sa.String(length=255), nullable=False),
    sa.Column('role_id', sa.Integer(), nullable=False),
    sa.Column('active', sa.Boolean(), server_default=sa.true(), nullable=False),
    sa.ForeignKeyConstraint(['role_id'], ['roles.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('email')
    )
    op.create_index(op.f('ix_users_role_id'), 'users', ['role_id'], unique=False)
    op.create_table('varieties',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('crop_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.ForeignKeyConstraint(['crop_id'], ['crops.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('crop_id', 'name')
    )
    op.create_index(op.f('ix_varieties_crop_id'), 'varieties', ['crop_id'], unique=False)
    op.create_table('alerts',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('title', sa.String(length=160), nullable=False),
    sa.Column('detail', sa.String(length=2000), nullable=False),
    sa.Column('severity', sa.String(length=160), nullable=False),
    sa.Column('state', sa.String(length=160), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_alerts_farm_id'), 'alerts', ['farm_id'], unique=False)
    op.create_table('audit_logs',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=True),
    sa.Column('action', sa.String(length=160), nullable=False),
    sa.Column('entity', sa.String(length=160), nullable=False),
    sa.Column('record_id', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_audit_logs_farm_id'), 'audit_logs', ['farm_id'], unique=False)
    op.create_index(op.f('ix_audit_logs_user_id'), 'audit_logs', ['user_id'], unique=False)
    op.create_table('cycles',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.Column('season', sa.String(length=160), nullable=False),
    sa.Column('year', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_cycles_farm_id'), 'cycles', ['farm_id'], unique=False)
    op.create_table('dataset_imports',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('filename', sa.String(length=160), nullable=False),
    sa.Column('sha256', sa.String(length=64), nullable=False),
    sa.Column('status', sa.String(length=160), nullable=False),
    sa.Column('summary', sa.JSON(), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_dataset_imports_farm_id'), 'dataset_imports', ['farm_id'], unique=False)
    op.create_table('farm_access',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('farm_id', 'user_id')
    )
    op.create_index(op.f('ix_farm_access_farm_id'), 'farm_access', ['farm_id'], unique=False)
    op.create_index(op.f('ix_farm_access_user_id'), 'farm_access', ['user_id'], unique=False)
    op.create_table('recommendations',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('title', sa.String(length=160), nullable=False),
    sa.Column('detail', sa.String(length=2000), nullable=False),
    sa.Column('state', sa.String(length=160), nullable=False),
    sa.Column('source', sa.String(length=160), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_recommendations_farm_id'), 'recommendations', ['farm_id'], unique=False)
    op.create_table('reports',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('title', sa.String(length=160), nullable=False),
    sa.Column('kind', sa.String(length=160), nullable=False),
    sa.Column('content', sa.JSON(), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_reports_farm_id'), 'reports', ['farm_id'], unique=False)
    op.create_table('sessions',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('token_hash', sa.String(length=64), nullable=False),
    sa.Column('expires_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('token_hash')
    )
    op.create_index(op.f('ix_sessions_user_id'), 'sessions', ['user_id'], unique=False)
    op.create_table('stages',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('variety_id', sa.Integer(), nullable=False),
    sa.Column('sequence', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.CheckConstraint('sequence > 0'),
    sa.ForeignKeyConstraint(['variety_id'], ['varieties.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('variety_id', 'sequence')
    )
    op.create_index(op.f('ix_stages_variety_id'), 'stages', ['variety_id'], unique=False)
    op.create_table('zones',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('farm_id', 'name')
    )
    op.create_index(op.f('ix_zones_farm_id'), 'zones', ['farm_id'], unique=False)
    op.create_table('blocks',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('zone_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.Column('area_ha', sa.Float(), nullable=True),
    sa.CheckConstraint('area_ha > 0'),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['zone_id'], ['zones.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('zone_id', 'name')
    )
    op.create_index(op.f('ix_blocks_farm_id'), 'blocks', ['farm_id'], unique=False)
    op.create_index(op.f('ix_blocks_zone_id'), 'blocks', ['zone_id'], unique=False)
    op.create_table('data_quality_issues',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('import_id', sa.Integer(), nullable=False),
    sa.Column('severity', sa.String(length=160), nullable=False),
    sa.Column('detail', sa.String(length=2000), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['import_id'], ['dataset_imports.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_data_quality_issues_farm_id'), 'data_quality_issues', ['farm_id'], unique=False)
    op.create_index(op.f('ix_data_quality_issues_import_id'), 'data_quality_issues', ['import_id'], unique=False)
    op.create_table('datasets',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('import_id', sa.Integer(), nullable=False),
    sa.Column('crop_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=False),
    sa.Column('target', sa.String(length=160), nullable=False),
    sa.Column('cutoff_dat', sa.Integer(), nullable=False),
    sa.Column('status', sa.String(length=160), nullable=False),
    sa.Column('artifact', sa.String(length=160), nullable=False),
    sa.ForeignKeyConstraint(['crop_id'], ['crops.id'], ),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['import_id'], ['dataset_imports.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('import_id')
    )
    op.create_index(op.f('ix_datasets_crop_id'), 'datasets', ['crop_id'], unique=False)
    op.create_index(op.f('ix_datasets_farm_id'), 'datasets', ['farm_id'], unique=False)
    op.create_index(op.f('ix_datasets_import_id'), 'datasets', ['import_id'], unique=False)
    op.create_table('batches',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('block_id', sa.Integer(), nullable=False),
    sa.Column('variety_id', sa.Integer(), nullable=False),
    sa.Column('cycle_id', sa.Integer(), nullable=False),
    sa.Column('code', sa.String(length=160), nullable=False),
    sa.Column('planted_on', sa.Date(), nullable=False),
    sa.Column('plant_count', sa.Integer(), nullable=True),
    sa.CheckConstraint('plant_count > 0'),
    sa.ForeignKeyConstraint(['block_id'], ['blocks.id'], ),
    sa.ForeignKeyConstraint(['cycle_id'], ['cycles.id'], ),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['variety_id'], ['varieties.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('block_id', 'code', 'planted_on')
    )
    op.create_index(op.f('ix_batches_block_id'), 'batches', ['block_id'], unique=False)
    op.create_index(op.f('ix_batches_cycle_id'), 'batches', ['cycle_id'], unique=False)
    op.create_index(op.f('ix_batches_farm_id'), 'batches', ['farm_id'], unique=False)
    op.create_index(op.f('ix_batches_variety_id'), 'batches', ['variety_id'], unique=False)
    op.create_table('jobs',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('dataset_id', sa.Integer(), nullable=False),
    sa.Column('requested_by', sa.Integer(), nullable=False),
    sa.Column('algorithm', sa.String(length=160), nullable=False),
    sa.Column('status', sa.String(length=160), nullable=False),
    sa.Column('parameters', sa.JSON(), nullable=False),
    sa.Column('progress', sa.JSON(), nullable=False),
    sa.Column('started_at', sa.DateTime(), nullable=True),
    sa.Column('finished_at', sa.DateTime(), nullable=True),
    sa.ForeignKeyConstraint(['dataset_id'], ['datasets.id'], ),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['requested_by'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_jobs_dataset_id'), 'jobs', ['dataset_id'], unique=False)
    op.create_index(op.f('ix_jobs_farm_id'), 'jobs', ['farm_id'], unique=False)
    op.create_index(op.f('ix_jobs_requested_by'), 'jobs', ['requested_by'], unique=False)
    op.create_table('experiments',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('job_id', sa.Integer(), nullable=False),
    sa.Column('metrics', sa.JSON(), nullable=False),
    sa.Column('metadata', sa.JSON(), nullable=False),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['job_id'], ['jobs.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_experiments_farm_id'), 'experiments', ['farm_id'], unique=False)
    op.create_index(op.f('ix_experiments_job_id'), 'experiments', ['job_id'], unique=False)
    op.create_table('harvests',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('batch_id', sa.Integer(), nullable=False),
    sa.Column('observed_on', sa.Date(), nullable=False),
    sa.Column('available_on', sa.Date(), nullable=False),
    sa.Column('source', sa.String(length=160), nullable=False),
    sa.Column('weight_kg', sa.Float(), nullable=False),
    sa.Column('ripeness', sa.String(length=160), nullable=False),
    sa.Column('grade', sa.String(length=160), nullable=False),
    sa.Column('round', sa.Integer(), nullable=True),
    sa.Column('verified', sa.Boolean(), nullable=False),
    sa.CheckConstraint('available_on >= observed_on'),
    sa.CheckConstraint('round > 0'),
    sa.CheckConstraint('weight_kg >= 0'),
    sa.ForeignKeyConstraint(['batch_id'], ['batches.id'], ),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_harvests_batch_id'), 'harvests', ['batch_id'], unique=False)
    op.create_index(op.f('ix_harvests_farm_id'), 'harvests', ['farm_id'], unique=False)
    op.create_table('observations',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('batch_id', sa.Integer(), nullable=False),
    sa.Column('observed_on', sa.Date(), nullable=False),
    sa.Column('available_on', sa.Date(), nullable=False),
    sa.Column('source', sa.String(length=160), nullable=False),
    sa.Column('stage_id', sa.Integer(), nullable=True),
    sa.Column('measurements', sa.JSON(), nullable=False),
    sa.CheckConstraint('available_on >= observed_on'),
    sa.ForeignKeyConstraint(['batch_id'], ['batches.id'], ),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['stage_id'], ['stages.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_observations_batch_id'), 'observations', ['batch_id'], unique=False)
    op.create_index(op.f('ix_observations_farm_id'), 'observations', ['farm_id'], unique=False)
    op.create_index(op.f('ix_observations_stage_id'), 'observations', ['stage_id'], unique=False)
    op.create_table('quality_records',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('batch_id', sa.Integer(), nullable=False),
    sa.Column('observed_on', sa.Date(), nullable=False),
    sa.Column('available_on', sa.Date(), nullable=False),
    sa.Column('source', sa.String(length=160), nullable=False),
    sa.Column('stage_id', sa.Integer(), nullable=True),
    sa.Column('status', sa.String(length=160), nullable=False),
    sa.Column('notes', sa.String(length=2000), nullable=False),
    sa.CheckConstraint('available_on >= observed_on'),
    sa.ForeignKeyConstraint(['batch_id'], ['batches.id'], ),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['stage_id'], ['stages.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_quality_records_batch_id'), 'quality_records', ['batch_id'], unique=False)
    op.create_index(op.f('ix_quality_records_farm_id'), 'quality_records', ['farm_id'], unique=False)
    op.create_index(op.f('ix_quality_records_stage_id'), 'quality_records', ['stage_id'], unique=False)
    op.create_table('soil',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('batch_id', sa.Integer(), nullable=False),
    sa.Column('observed_on', sa.Date(), nullable=False),
    sa.Column('available_on', sa.Date(), nullable=False),
    sa.Column('source', sa.String(length=160), nullable=False),
    sa.Column('measurements', sa.JSON(), nullable=False),
    sa.CheckConstraint('available_on >= observed_on'),
    sa.ForeignKeyConstraint(['batch_id'], ['batches.id'], ),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_soil_batch_id'), 'soil', ['batch_id'], unique=False)
    op.create_index(op.f('ix_soil_farm_id'), 'soil', ['farm_id'], unique=False)
    op.create_table('weather',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('batch_id', sa.Integer(), nullable=False),
    sa.Column('observed_on', sa.Date(), nullable=False),
    sa.Column('available_on', sa.Date(), nullable=False),
    sa.Column('source', sa.String(length=160), nullable=False),
    sa.Column('minimum_c', sa.Float(), nullable=False),
    sa.Column('maximum_c', sa.Float(), nullable=False),
    sa.Column('rainfall_mm', sa.Float(), nullable=True),
    sa.Column('humidity_pct', sa.Float(), nullable=True),
    sa.Column('solar_wm2', sa.Float(), nullable=True),
    sa.Column('et_mm', sa.Float(), nullable=True),
    sa.CheckConstraint('available_on >= observed_on'),
    sa.CheckConstraint('humidity_pct BETWEEN 0 AND 100'),
    sa.CheckConstraint('minimum_c <= maximum_c'),
    sa.CheckConstraint('rainfall_mm >= 0'),
    sa.ForeignKeyConstraint(['batch_id'], ['batches.id'], ),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_weather_batch_id'), 'weather', ['batch_id'], unique=False)
    op.create_index(op.f('ix_weather_farm_id'), 'weather', ['farm_id'], unique=False)
    op.create_table('models',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('experiment_id', sa.Integer(), nullable=False),
    sa.Column('crop_id', sa.Integer(), nullable=False),
    sa.Column('target', sa.String(length=160), nullable=False),
    sa.Column('cutoff_dat', sa.Integer(), nullable=False),
    sa.Column('state', sa.String(length=160), nullable=False),
    sa.Column('artifact', sa.String(length=160), nullable=False),
    sa.ForeignKeyConstraint(['crop_id'], ['crops.id'], ),
    sa.ForeignKeyConstraint(['experiment_id'], ['experiments.id'], ),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('experiment_id')
    )
    op.create_index(op.f('ix_models_crop_id'), 'models', ['crop_id'], unique=False)
    op.create_index(op.f('ix_models_experiment_id'), 'models', ['experiment_id'], unique=False)
    op.create_index(op.f('ix_models_farm_id'), 'models', ['farm_id'], unique=False)
    op.create_table('predictions',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('farm_id', sa.Integer(), nullable=False),
    sa.Column('model_id', sa.Integer(), nullable=False),
    sa.Column('batch_id', sa.Integer(), nullable=False),
    sa.Column('cutoff', sa.Date(), nullable=False),
    sa.Column('value', sa.Float(), nullable=False),
    sa.Column('unit', sa.String(length=160), nullable=False),
    sa.ForeignKeyConstraint(['batch_id'], ['batches.id'], ),
    sa.ForeignKeyConstraint(['farm_id'], ['farms.id'], ),
    sa.ForeignKeyConstraint(['model_id'], ['models.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_predictions_batch_id'), 'predictions', ['batch_id'], unique=False)
    op.create_index(op.f('ix_predictions_farm_id'), 'predictions', ['farm_id'], unique=False)
    op.create_index(op.f('ix_predictions_model_id'), 'predictions', ['model_id'], unique=False)
    op.create_table('intervals',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('prediction_id', sa.Integer(), nullable=False),
    sa.Column('lower', sa.Float(), nullable=False),
    sa.Column('upper', sa.Float(), nullable=False),
    sa.Column('coverage', sa.Float(), nullable=False),
    sa.CheckConstraint('coverage > 0 AND coverage < 1'),
    sa.CheckConstraint('lower <= upper'),
    sa.ForeignKeyConstraint(['prediction_id'], ['predictions.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_intervals_prediction_id'), 'intervals', ['prediction_id'], unique=False)
    if op.get_bind().dialect.name == "postgresql":
        op.execute("""
            ALTER TABLE locations ADD COLUMN geom geometry(Point, 4326)
            GENERATED ALWAYS AS (
                ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)
            ) STORED
        """)
        op.execute("CREATE INDEX ix_locations_geom ON locations USING GIST (geom)")


def downgrade():
    op.drop_index(op.f('ix_intervals_prediction_id'), table_name='intervals')
    op.drop_table('intervals')
    op.drop_index(op.f('ix_predictions_model_id'), table_name='predictions')
    op.drop_index(op.f('ix_predictions_farm_id'), table_name='predictions')
    op.drop_index(op.f('ix_predictions_batch_id'), table_name='predictions')
    op.drop_table('predictions')
    op.drop_index(op.f('ix_models_farm_id'), table_name='models')
    op.drop_index(op.f('ix_models_experiment_id'), table_name='models')
    op.drop_index(op.f('ix_models_crop_id'), table_name='models')
    op.drop_table('models')
    op.drop_index(op.f('ix_weather_farm_id'), table_name='weather')
    op.drop_index(op.f('ix_weather_batch_id'), table_name='weather')
    op.drop_table('weather')
    op.drop_index(op.f('ix_soil_farm_id'), table_name='soil')
    op.drop_index(op.f('ix_soil_batch_id'), table_name='soil')
    op.drop_table('soil')
    op.drop_index(op.f('ix_quality_records_stage_id'), table_name='quality_records')
    op.drop_index(op.f('ix_quality_records_farm_id'), table_name='quality_records')
    op.drop_index(op.f('ix_quality_records_batch_id'), table_name='quality_records')
    op.drop_table('quality_records')
    op.drop_index(op.f('ix_observations_stage_id'), table_name='observations')
    op.drop_index(op.f('ix_observations_farm_id'), table_name='observations')
    op.drop_index(op.f('ix_observations_batch_id'), table_name='observations')
    op.drop_table('observations')
    op.drop_index(op.f('ix_harvests_farm_id'), table_name='harvests')
    op.drop_index(op.f('ix_harvests_batch_id'), table_name='harvests')
    op.drop_table('harvests')
    op.drop_index(op.f('ix_experiments_job_id'), table_name='experiments')
    op.drop_index(op.f('ix_experiments_farm_id'), table_name='experiments')
    op.drop_table('experiments')
    op.drop_index(op.f('ix_jobs_requested_by'), table_name='jobs')
    op.drop_index(op.f('ix_jobs_farm_id'), table_name='jobs')
    op.drop_index(op.f('ix_jobs_dataset_id'), table_name='jobs')
    op.drop_table('jobs')
    op.drop_index(op.f('ix_batches_variety_id'), table_name='batches')
    op.drop_index(op.f('ix_batches_farm_id'), table_name='batches')
    op.drop_index(op.f('ix_batches_cycle_id'), table_name='batches')
    op.drop_index(op.f('ix_batches_block_id'), table_name='batches')
    op.drop_table('batches')
    op.drop_index(op.f('ix_datasets_import_id'), table_name='datasets')
    op.drop_index(op.f('ix_datasets_farm_id'), table_name='datasets')
    op.drop_index(op.f('ix_datasets_crop_id'), table_name='datasets')
    op.drop_table('datasets')
    op.drop_index(op.f('ix_data_quality_issues_import_id'), table_name='data_quality_issues')
    op.drop_index(op.f('ix_data_quality_issues_farm_id'), table_name='data_quality_issues')
    op.drop_table('data_quality_issues')
    op.drop_index(op.f('ix_blocks_zone_id'), table_name='blocks')
    op.drop_index(op.f('ix_blocks_farm_id'), table_name='blocks')
    op.drop_table('blocks')
    op.drop_index(op.f('ix_zones_farm_id'), table_name='zones')
    op.drop_table('zones')
    op.drop_index(op.f('ix_stages_variety_id'), table_name='stages')
    op.drop_table('stages')
    op.drop_index(op.f('ix_sessions_user_id'), table_name='sessions')
    op.drop_table('sessions')
    op.drop_index(op.f('ix_reports_farm_id'), table_name='reports')
    op.drop_table('reports')
    op.drop_index(op.f('ix_recommendations_farm_id'), table_name='recommendations')
    op.drop_table('recommendations')
    op.drop_index(op.f('ix_farm_access_user_id'), table_name='farm_access')
    op.drop_index(op.f('ix_farm_access_farm_id'), table_name='farm_access')
    op.drop_table('farm_access')
    op.drop_index(op.f('ix_dataset_imports_farm_id'), table_name='dataset_imports')
    op.drop_table('dataset_imports')
    op.drop_index(op.f('ix_cycles_farm_id'), table_name='cycles')
    op.drop_table('cycles')
    op.drop_index(op.f('ix_audit_logs_user_id'), table_name='audit_logs')
    op.drop_index(op.f('ix_audit_logs_farm_id'), table_name='audit_logs')
    op.drop_table('audit_logs')
    op.drop_index(op.f('ix_alerts_farm_id'), table_name='alerts')
    op.drop_table('alerts')
    op.drop_index(op.f('ix_varieties_crop_id'), table_name='varieties')
    op.drop_table('varieties')
    op.drop_index(op.f('ix_users_role_id'), table_name='users')
    op.drop_table('users')
    op.drop_index(op.f('ix_role_permissions_role_id'), table_name='role_permissions')
    op.drop_index(op.f('ix_role_permissions_permission_id'), table_name='role_permissions')
    op.drop_table('role_permissions')
    op.drop_index(op.f('ix_farms_location_id'), table_name='farms')
    op.drop_table('farms')
    op.drop_table('system_settings')
    op.drop_table('roles')
    op.drop_table('permissions')
    op.drop_table('locations')
    op.drop_table('crops')
