"""Track the isolated demo account and sample records."""
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade():
    op.create_table(
        "demo_workspace",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("id = 1"),
        *(sa.Column(f"{name}_id", sa.Integer(), sa.ForeignKey(f"{parent}.id"), nullable=False, index=True)
          for name, parent in (("user", "users"), ("farm", "farms"), ("location", "locations"),
                               ("crop", "crops"), ("variety", "varieties"))),
    )


def downgrade():
    op.drop_table("demo_workspace")
