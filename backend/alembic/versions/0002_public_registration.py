"""Escolha do cadastro público no painel. Nulo: vale o ALLOW_PUBLIC_REGISTRATION do .env.

Revision ID: 0002_public_registration
Revises: 0001_baseline
Create Date: 2026-12-28
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0002_public_registration"
down_revision: str | Sequence[str] | None = "0001_baseline"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("system_settings", sa.Column("public_registration_enabled", sa.Boolean(), nullable=True))


def downgrade() -> None:
    op.drop_column("system_settings", "public_registration_enabled")
