from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator


def _clean_required_str(value: str, min_len: int, max_len: int, label: str) -> str:
    cleaned = value.strip()
    if any(ord(ch) < 32 for ch in cleaned):
        raise ValueError(f"{label} contém caracteres de controle inválidos.")
    if len(cleaned) < min_len:
        raise ValueError(f"{label} deve ter pelo menos {min_len} caracteres.")
    if len(cleaned) > max_len:
        raise ValueError(f"{label} deve ter no máximo {max_len} caracteres.")
    return cleaned


class CircuitCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    comodo: str = Field(min_length=1, max_length=80)
    nome: str = Field(min_length=1, max_length=120)
    tipo: Literal["iluminacao", "tug", "tue"]
    potencia_w: float = Field(gt=0, le=50000, allow_inf_nan=False)
    tensao_v: Literal[127, 220, 380]
    fator_potencia: float = Field(default=0.92, gt=0.5, le=1.0, allow_inf_nan=False)
    distancia_m: float = Field(default=15.0, gt=0, le=500, allow_inf_nan=False)
    polos: Literal[1, 2, 3] = 1
    fct: float = Field(default=1.0, gt=0.45, le=1.25, allow_inf_nan=False)
    fca: float = Field(default=1.0, gt=0.3, le=1.0, allow_inf_nan=False)
    exige_dr: bool = True

    @field_validator("comodo")
    @classmethod
    def clean_comodo(cls, value: str) -> str:
        return _clean_required_str(value, 1, 80, "Cômodo")

    @field_validator("nome")
    @classmethod
    def clean_nome(cls, value: str) -> str:
        return _clean_required_str(value, 1, 120, "Nome do circuito")


class CircuitUpdate(CircuitCreate):
    pass


class CircuitResponse(CircuitCreate):
    id: str
    model_config = ConfigDict(from_attributes=True, extra="ignore")


class SugerirComodoRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    area_m2: float = Field(gt=0, le=500, allow_inf_nan=False)
    perimetro_m: float = Field(gt=0, le=200, allow_inf_nan=False)
    ambiente: Literal["seco", "umido", "banheiro"] = "seco"


class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome_obra: str = Field(min_length=2, max_length=150)
    tipo_local: Literal["residencial", "comercial", "industrial"] = "residencial"
    sistema: Literal["monofasico", "bifasico", "trifasico"] = "trifasico"
    tensao_nominal: Literal[127, 220, 380] = 220
    distancia_entrada_m: float = Field(default=0.0, ge=0, le=500, allow_inf_nan=False)
    cabo_entrada_mm2: float | None = Field(default=None, ge=4, le=240, allow_inf_nan=False)

    @field_validator("nome_obra")
    @classmethod
    def clean_nome_obra(cls, value: str) -> str:
        return _clean_required_str(value, 2, 150, "Nome da obra")


class ProjectUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome_obra: str | None = Field(default=None, min_length=2, max_length=150)
    distancia_entrada_m: float | None = Field(default=None, ge=0, le=500, allow_inf_nan=False)
    cabo_entrada_mm2: float | None = Field(default=None, ge=4, le=240, allow_inf_nan=False)

    @field_validator("nome_obra")
    @classmethod
    def clean_nome_obra(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _clean_required_str(value, 2, 150, "Nome da obra")


class ProjectResponse(ProjectCreate):
    id: str
    circuits: list[CircuitResponse] = []
    model_config = ConfigDict(from_attributes=True, extra="ignore")
