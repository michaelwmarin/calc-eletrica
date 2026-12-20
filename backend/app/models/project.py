import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    nome_obra: Mapped[str] = mapped_column(String(150), nullable=False)
    tipo_local: Mapped[str] = mapped_column(String(50), default="residencial")
    sistema: Mapped[str] = mapped_column(String(20), default="trifasico")
    tensao_nominal: Mapped[int] = mapped_column(Integer, default=220)
    distancia_entrada_m: Mapped[float] = mapped_column(
        Float, default=0.0, server_default="0.0", nullable=False
    )
    cabo_entrada_mm2: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    owner = relationship("User", back_populates="projects")
    circuits = relationship("Circuit", back_populates="project", cascade="all, delete-orphan")


class Circuit(Base):
    __tablename__ = "circuits"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    project_id: Mapped[str] = mapped_column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    comodo: Mapped[str] = mapped_column(String(80), nullable=False)
    nome: Mapped[str] = mapped_column(String(120), nullable=False)
    tipo: Mapped[str] = mapped_column(String(20), nullable=False)
    potencia_w: Mapped[float] = mapped_column(Float, nullable=False)
    tensao_v: Mapped[int] = mapped_column(Integer, nullable=False)
    fator_potencia: Mapped[float] = mapped_column(Float, default=0.92)
    distancia_m: Mapped[float] = mapped_column(Float, default=15.0)
    polos: Mapped[int] = mapped_column(Integer, default=1)
    fct: Mapped[float] = mapped_column(Float, default=1.0)
    fca: Mapped[float] = mapped_column(Float, default=1.0)
    exige_dr: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true", nullable=False)

    project = relationship("Project", back_populates="circuits")