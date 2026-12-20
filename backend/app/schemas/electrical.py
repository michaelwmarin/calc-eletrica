from typing import Literal
from pydantic import BaseModel, Field


class CircuitCreate(BaseModel):
    comodo: str = Field(min_length=1, max_length=80)
    nome: str = Field(min_length=1, max_length=120)
    tipo: Literal["iluminacao", "tug", "tue"]
    potencia_w: float = Field(gt=0, le=50000)
    tensao_v: Literal[127, 220, 380]
    fator_potencia: float = Field(default=0.92, gt=0.5, le=1.0)
    distancia_m: float = Field(default=15.0, gt=0, le=500)
    polos: Literal[1, 2, 3] = 1
    fct: float = Field(default=1.0, gt=0.45, le=1.25)
    fca: float = Field(default=1.0, gt=0.3, le=1.0)
    exige_dr: bool = True


class CircuitUpdate(CircuitCreate):
    pass


class CircuitResponse(CircuitCreate):
    id: str
    model_config = {"from_attributes": True}


class SugerirComodoRequest(BaseModel):
    area_m2: float = Field(gt=0, le=500)
    perimetro_m: float = Field(gt=0, le=200)
    ambiente: Literal["seco", "umido", "banheiro"] = "seco"


class ProjectCreate(BaseModel):
    nome_obra: str = Field(min_length=2, max_length=150)
    tipo_local: Literal["residencial", "comercial", "industrial"] = "residencial"
    sistema: Literal["monofasico", "bifasico", "trifasico"] = "trifasico"
    tensao_nominal: Literal[127, 220, 380] = 220
    distancia_entrada_m: float = Field(default=0.0, ge=0, le=500)
    cabo_entrada_mm2: float | None = Field(default=None, ge=4, le=240)


class ProjectUpdate(BaseModel):
    nome_obra: str | None = Field(default=None, min_length=2, max_length=150)
    distancia_entrada_m: float | None = Field(default=None, ge=0, le=500)
    cabo_entrada_mm2: float | None = Field(default=None, ge=4, le=240)


class ProjectResponse(ProjectCreate):
    id: str
    circuits: list[CircuitResponse] = []
    model_config = {"from_attributes": True}