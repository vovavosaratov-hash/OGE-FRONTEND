"""Presentation stand room allocation."""

from alembic import op
import sqlalchemy as sa

revision = "20261202_rooms"
down_revision = "89dbe31a026a"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "stand_rooms",
        sa.Column("name", sa.String(40), primary_key=True),
        sa.Column("code", sa.String(12), nullable=False),
        sa.Column("announcement", sa.String(500), nullable=False),
    )
    op.create_table(
        "stand_desks",
        sa.Column(
            "assignment_id", sa.String(36), sa.ForeignKey("exam_assignments.id"), primary_key=True
        ),
        sa.Column("room", sa.String(40), sa.ForeignKey("stand_rooms.name"), nullable=False),
        sa.Column("seat", sa.Integer(), nullable=False),
        sa.Column("contrast", sa.Boolean(), nullable=False),
        sa.Column("zoom", sa.Integer(), nullable=False),
    )


def downgrade():
    op.drop_table("stand_desks")
    op.drop_table("stand_rooms")
