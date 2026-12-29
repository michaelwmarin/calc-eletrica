"""Aceite dos termos nas contas e personalização das páginas legais.

Revision ID: 0003_legal
Revises: 0002_public_registration
Create Date: 2026-12-28
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0003_legal"
down_revision: str | Sequence[str] | None = "0002_public_registration"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("terms_accepted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("terms_version", sa.String(length=32), nullable=True))
    legal_settings = op.create_table(
        "legal_settings",
        sa.Column("id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("operator_name", sa.String(length=160), nullable=True),
        sa.Column("contact_email", sa.String(length=254), nullable=True),
        sa.Column("contact_url", sa.String(length=500), nullable=True),
        sa.Column("document", sa.String(length=40), nullable=True),
        sa.Column("version", sa.String(length=32), nullable=True),
        sa.Column("terms_body", sa.Text(), nullable=True),
        sa.Column("privacy_body", sa.Text(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_by_user_id", sa.String(length=36), nullable=True),
        sa.CheckConstraint("id = 1", name="ck_legal_settings_single_row"),
        sa.ForeignKeyConstraint(["updated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.bulk_insert(legal_settings, [{"id": 1}])


def downgrade() -> None:
    """Apaga os textos personalizados e os registros de aceite."""
    op.drop_table("legal_settings")
    op.drop_column("users", "terms_version")
    op.drop_column("users", "terms_accepted_at")
