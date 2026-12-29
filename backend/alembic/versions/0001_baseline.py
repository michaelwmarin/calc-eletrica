"""Esquema inicial, igual ao que a aplicação criava ao iniciar antes do Alembic.

Não altere esta revisão: app/core/migrations.py a usa para conferir bancos antigos.

Revision ID: 0001_baseline
Revises:
Create Date: 2026-12-28
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0001_baseline"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("nome", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("rt_nome", sa.String(length=120), nullable=True),
        sa.Column("rt_registro", sa.String(length=60), nullable=True),
        sa.Column("twofa_enabled", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("twofa_totp_secret_enc", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    system_settings = op.create_table(
        "system_settings",
        sa.Column("id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("smtp_host", sa.String(length=255), server_default="", nullable=False),
        sa.Column("smtp_port", sa.Integer(), server_default="587", nullable=False),
        sa.Column("smtp_user", sa.String(length=255), server_default="", nullable=False),
        sa.Column("smtp_password_enc", sa.Text(), nullable=True),
        sa.Column("smtp_from", sa.String(length=255), server_default="", nullable=False),
        sa.Column("smtp_use_tls", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("app_public_url", sa.String(length=255), server_default="", nullable=False),
        sa.Column("twofa_enabled", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("twofa_provider", sa.String(length=20), server_default="totp", nullable=False),
        sa.Column("twofa_api_url", sa.String(length=500), server_default="", nullable=False),
        sa.Column("twofa_api_token_enc", sa.Text(), nullable=True),
        sa.Column("twofa_enforce_admin", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    # Linha única de configurações; os demais valores são os padrões das colunas
    op.bulk_insert(system_settings, [{"id": 1}])

    op.create_table(
        "projects",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("nome_obra", sa.String(length=150), nullable=False),
        sa.Column("tipo_local", sa.String(length=50), nullable=False),
        sa.Column("sistema", sa.String(length=20), nullable=False),
        sa.Column("tensao_nominal", sa.Integer(), nullable=False),
        sa.Column("distancia_entrada_m", sa.Float(), server_default="0.0", nullable=False),
        sa.Column("cabo_entrada_mm2", sa.Float(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_projects_user_id", "projects", ["user_id"])

    op.create_table(
        "circuits",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("comodo", sa.String(length=80), nullable=False),
        sa.Column("nome", sa.String(length=120), nullable=False),
        sa.Column("tipo", sa.String(length=20), nullable=False),
        sa.Column("potencia_w", sa.Float(), nullable=False),
        sa.Column("tensao_v", sa.Integer(), nullable=False),
        sa.Column("fator_potencia", sa.Float(), nullable=False),
        sa.Column("distancia_m", sa.Float(), nullable=False),
        sa.Column("polos", sa.Integer(), nullable=False),
        sa.Column("fct", sa.Float(), nullable=False),
        sa.Column("fca", sa.Float(), nullable=False),
        sa.Column("exige_dr", sa.Boolean(), server_default="true", nullable=False),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_circuits_project_id", "circuits", ["project_id"])


def downgrade() -> None:
    """Apaga todas as tabelas e os dados da aplicação."""
    op.drop_index("ix_circuits_project_id", table_name="circuits")
    op.drop_table("circuits")
    op.drop_index("ix_projects_user_id", table_name="projects")
    op.drop_table("projects")
    op.drop_table("system_settings")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
