from collections import defaultdict
import re
from typing import Literal
import unicodedata
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import enforce_csrf, get_current_user
from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.rate_limit import enforce_pdf_rate_limit, enforce_project_write_rate_limit
from app.models.project import Circuit, Project
from app.models.user import User
from app.schemas.electrical import (
    CircuitCreate,
    CircuitResponse,
    CircuitUpdate,
    ProjectCreate,
    ProjectResponse,
    ProjectUpdate,
    SugerirComodoRequest,
)
from app.services.logo_storage import get_user_logo_path
from app.services.nbr5410 import (
    CircuitoInput,
    TABELA_FCA_FEIXE,
    TABELA_FCT_PVC,
    calcular_protecao_geral,
    dimensionar_circuito,
    equilibrar_fases,
    sugerir_cargas_comodo,
)
from app.services.pdf_report import build_project_pdf
from app.services.project_templates import get_project_template, list_project_templates

router = APIRouter(prefix="/v1/projects", tags=["projects"])

MAX_POLOS_SISTEMA = {"monofasico": 1, "bifasico": 2, "trifasico": 3}
SISTEMA_LABEL = {"monofasico": "monofásico", "bifasico": "bifásico", "trifasico": "trifásico"}


async def _get_owned_project(project_id: str, user_id: str, db: AsyncSession) -> Project:
    stmt = (
        select(Project)
        .options(selectinload(Project.circuits))
        .where(Project.id == project_id, Project.user_id == user_id)
    )
    project = (await db.execute(stmt)).scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Obra não encontrada.")
    return project


def _validar_polos(sistema: str, polos: int):
    max_p = MAX_POLOS_SISTEMA.get(sistema, 3)
    if polos > max_p:
        raise HTTPException(
            status_code=400,
            detail=f"Circuito {polos}P incompatível com sistema {SISTEMA_LABEL.get(sistema, sistema)} (máximo {max_p}P).",
        )


@router.get("/tabelas-referencia")
async def tabelas_referencia(_: User = Depends(get_current_user)):
    return {
        "fct_pvc": [{"temp_c": t, "fct": f} for t, f in TABELA_FCT_PVC.items()],
        "fca_feixe": TABELA_FCA_FEIXE,
    }


@router.post("/sugerir-comodo", dependencies=[Depends(enforce_csrf)])
async def sugerir_comodo(payload: SugerirComodoRequest, _: User = Depends(get_current_user)):
    return sugerir_cargas_comodo(payload.area_m2, payload.perimetro_m, payload.ambiente)


@router.get("", response_model=list[ProjectResponse])
async def list_projects(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    stmt = select(Project).options(selectinload(Project.circuits)).where(Project.user_id == user.id)
    return (await db.execute(stmt)).scalars().all()


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED, dependencies=[Depends(enforce_csrf)])
async def create_project(
    payload: ProjectCreate,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await enforce_project_write_rate_limit(request, user.id)
    project = Project(user_id=user.id, **payload.model_dump())
    db.add(project)
    await db.commit()
    return await _get_owned_project(project.id, user.id, db)


class CreateFromTemplateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome_obra: str | None = Field(default=None, max_length=150)


@router.get("/templates")
async def get_project_templates(user: User = Depends(get_current_user)):
    return list_project_templates()


@router.post(
    "/from-template/{template_key}",
    response_model=ProjectResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(enforce_csrf)],
)
async def create_project_from_template(
    template_key: str,
    request: Request,
    payload: CreateFromTemplateRequest | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await enforce_project_write_rate_limit(request, user.id)
    tpl = get_project_template(template_key)
    if not tpl:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Obra-modelo não encontrada.",
        )

    custom_name = (payload.nome_obra or "").strip() if payload else ""
    if custom_name and len(custom_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="O nome da obra deve ter pelo menos 2 caracteres.",
        )

    nome_final = (custom_name or tpl["nome_obra_padrao"])[:150]

    project = Project(
        user_id=user.id,
        nome_obra=nome_final,
        tipo_local=tpl["tipo_local"],
        sistema=tpl["sistema"],
        tensao_nominal=tpl["tensao_nominal"],
        distancia_entrada_m=tpl["distancia_entrada_m"],
    )
    db.add(project)
    await db.flush()

    for c in tpl["circuits"]:
        db.add(
            Circuit(
                project_id=project.id,
                comodo=c["comodo"],
                nome=c["nome"],
                tipo=c["tipo"],
                potencia_w=c["potencia_w"],
                tensao_v=c["tensao_v"],
                fator_potencia=c["fator_potencia"],
                distancia_m=c["distancia_m"],
                polos=c["polos"],
                fct=c["fct"],
                fca=c["fca"],
                exige_dr=c["exige_dr"],
            )
        )

    await db.commit()

    stmt = (
        select(Project)
        .options(selectinload(Project.circuits))
        .where(Project.id == project.id, Project.user_id == user.id)
    )
    created = (await db.execute(stmt)).scalar_one()

    log_audit_event(
        "project.create_from_template",
        outcome="success",
        actor_id=user.id,
        actor_email=user.email,
        request=request,
        resource_type="project",
        resource_id=created.id,
        resource_label=created.nome_obra,
        details={
            "template_key": template_key,
            "circuit_count": len(tpl["circuits"]),
        },
    )
    return created


@router.get("/{project_id}", response_model=ProjectResponse)
async def get_project(project_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return await _get_owned_project(project_id, user.id, db)


@router.put("/{project_id}", response_model=ProjectResponse, dependencies=[Depends(enforce_csrf)])
@router.patch("/{project_id}", response_model=ProjectResponse, dependencies=[Depends(enforce_csrf)])
async def update_project(
    project_id: str,
    payload: ProjectUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _get_owned_project(project_id, user.id, db)
    for campo, valor in payload.model_dump(exclude_unset=True).items():
        if campo == "cabo_entrada_mm2" or valor is not None:
            setattr(project, campo, valor)
    await db.commit()
    return await _get_owned_project(project_id, user.id, db)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(enforce_csrf)])
async def delete_project(
    project_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _get_owned_project(project_id, user.id, db)
    await db.delete(project)
    await db.commit()
    log_audit_event(
        "project.delete",
        outcome="success",
        actor_id=user.id,
        actor_email=user.email,
        request=request,
        resource_type="project",
        resource_id=project_id,
        resource_label=project.nome_obra,
    )


@router.post("/{project_id}/circuits", response_model=CircuitResponse, status_code=201, dependencies=[Depends(enforce_csrf)])
async def add_circuit(
    project_id: str,
    payload: CircuitCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _get_owned_project(project_id, user.id, db)
    _validar_polos(project.sistema, payload.polos)
    circuit = Circuit(project_id=project.id, **payload.model_dump())
    db.add(circuit)
    await db.commit()
    await db.refresh(circuit)
    return circuit


@router.put("/{project_id}/circuits/{circuit_id}", response_model=CircuitResponse, dependencies=[Depends(enforce_csrf)])
async def update_circuit(
    project_id: str,
    circuit_id: str,
    payload: CircuitUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _get_owned_project(project_id, user.id, db)
    _validar_polos(project.sistema, payload.polos)

    stmt = select(Circuit).where(Circuit.id == circuit_id, Circuit.project_id == project_id)
    circuit = (await db.execute(stmt)).scalar_one_or_none()
    if not circuit:
        raise HTTPException(status_code=404, detail="Circuito não encontrado.")

    for campo, valor in payload.model_dump().items():
        setattr(circuit, campo, valor)

    await db.commit()
    await db.refresh(circuit)
    return circuit


@router.delete("/{project_id}/circuits/{circuit_id}", status_code=204, dependencies=[Depends(enforce_csrf)])
async def delete_circuit(
    project_id: str,
    circuit_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _get_owned_project(project_id, user.id, db)
    stmt = select(Circuit).where(Circuit.id == circuit_id, Circuit.project_id == project_id)
    circuit = (await db.execute(stmt)).scalar_one_or_none()
    if not circuit:
        raise HTTPException(status_code=404, detail="Circuito não encontrado.")
    await db.delete(circuit)
    await db.commit()


@router.get("/{project_id}/calculate")
async def calculate_project(project_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    project = await _get_owned_project(project_id, user.id, db)

    calculados = []
    cabos_metros: dict[float, float] = defaultdict(float)
    disjuntores_qtd: dict[str, int] = defaultdict(int)

    for c in project.circuits:
        res = dimensionar_circuito(
            CircuitoInput(
                id=c.id,
                nome=f"{c.comodo} - {c.nome}",
                tipo=c.tipo,
                potencia_w=c.potencia_w,
                tensao_v=c.tensao_v,
                fator_potencia=c.fator_potencia,
                distancia_m=c.distancia_m,
                polos=c.polos,
                fct=c.fct,
                fca=c.fca,
                exige_dr=c.exige_dr,
            )
        )
        res["comodo"] = c.comodo
        res["descricao"] = c.nome
        calculados.append(res)

        # Condutores ativos (1P: F+N | 2P: F+F | 3P: 3F+N) + PE (Tabela 58) com +10% de sobra
        qtd_ativos = 2 if c.polos == 1 else (2 if c.polos == 2 else 4)
        cabos_metros[float(res["cabo_mm2"])] += c.distancia_m * qtd_ativos * 1.10
        cabos_metros[float(res["cabo_pe_mm2"])] += c.distancia_m * 1.10

        chave_disj = f"Disjuntor {c.polos}P {res['disjuntor_a']} A, curva {res['curva']}"
        disjuntores_qtd[chave_disj] += 1

    equilibrio = equilibrar_fases(calculados, sistema=project.sistema)
    protecao_geral = calcular_protecao_geral(
        circuitos=calculados,
        sistema=project.sistema,
        tensao_nominal=project.tensao_nominal,
        distancia_entrada_m=project.distancia_entrada_m,
        cabo_entrada_manual_mm2=project.cabo_entrada_mm2,
    )

    chave_geral = (
        f"Disjuntor geral {protecao_geral['disjuntor_geral_polos']}P "
        f"{protecao_geral['disjuntor_geral_a']} A, curva {protecao_geral['disjuntor_geral_curva']}"
    )
    protecoes_qdc = {chave_geral: 1}
    if protecao_geral["idr_necessario"]:
        chave_idr = (
            f"IDR {protecao_geral['idr_polos']}P "
            f"{protecao_geral['idr_corrente_a']} A / {protecao_geral['idr_sensibilidade_ma']} mA"
        )
        protecoes_qdc[chave_idr] = 1
    chave_dps = (
        f"DPS classe {protecao_geral['dps_classe']} "
        f"{protecao_geral['dps_uc_v']} V / {protecao_geral['dps_in_ka']} kA"
    )
    protecoes_qdc[chave_dps] = protecao_geral["dps_modulos"]

    def _fmt_bitola(v: float) -> str:
        vf = float(v)
        return f"{int(vf) if vf.is_integer() else vf} mm²"

    def _fmt_cores(mapa: dict[float, dict[str, float]]) -> dict[str, dict[str, float]]:
        out: dict[str, dict[str, float]] = {}
        for k in sorted(mapa.keys()):
            v = mapa[k]
            out[_fmt_bitola(k)] = {
                "fase_m": round(v["fase_m"], 1),
                "neutro_m": round(v["neutro_m"], 1),
                "pe_m": round(v["pe_m"], 1),
                "total_m": round(v["fase_m"] + v["neutro_m"] + v["pe_m"], 1),
            }
        return out

    qtd_fases_ent = {"monofasico": 1, "bifasico": 2, "trifasico": 3}.get(project.sistema, 3)
    dist_ent = float(project.distancia_entrada_m or 0.0)
    bitola_ent = float(protecao_geral["cabo_entrada_mm2"])
    bitola_ent_pe = float(protecao_geral["cabo_entrada_pe_mm2"])

    def _acumular(mapa: dict[float, dict[str, float]], bitola: float, campo: str, metros: float) -> None:
        item = mapa.setdefault(bitola, {"fase_m": 0.0, "neutro_m": 0.0, "pe_m": 0.0})
        item[campo] += metros * 1.10

    cabos_circ_cores_raw: dict[float, dict[str, float]] = {}
    for circ in calculados:
        dist = float(circ["distancia_m"])
        if dist <= 0:
            continue
        bitola_fase = float(circ["cabo_mm2"])
        qtd_neutro = 0 if circ["polos"] == 2 else 1
        _acumular(cabos_circ_cores_raw, bitola_fase, "fase_m", dist * circ["polos"])
        _acumular(cabos_circ_cores_raw, bitola_fase, "neutro_m", dist * qtd_neutro)
        _acumular(cabos_circ_cores_raw, float(circ["cabo_pe_mm2"]), "pe_m", dist)

    cabos_total_cores_raw: dict[float, dict[str, float]] = {
        k: dict(v) for k, v in cabos_circ_cores_raw.items()
    }

    cabos_total_metros: dict[float, float] = defaultdict(float, cabos_metros)
    alimentador_itens: dict[str, float] = {}
    if dist_ent > 0:
        metros_cond = round(dist_ent * 1.10, 1)
        alimentador_itens[f"Cabo {_fmt_bitola(bitola_ent)} - fase ({qtd_fases_ent} cond.)"] = round(dist_ent * qtd_fases_ent * 1.10, 1)
        alimentador_itens[f"Cabo {_fmt_bitola(bitola_ent)} - neutro (azul-claro)"] = metros_cond
        alimentador_itens[f"Cabo {_fmt_bitola(bitola_ent_pe)} - PE (verde-amarelo)"] = metros_cond
        cabos_total_metros[bitola_ent] += dist_ent * (qtd_fases_ent + 1) * 1.10
        cabos_total_metros[bitola_ent_pe] += dist_ent * 1.10
        _acumular(cabos_total_cores_raw, bitola_ent, "fase_m", dist_ent * qtd_fases_ent)
        _acumular(cabos_total_cores_raw, bitola_ent, "neutro_m", dist_ent)
        _acumular(cabos_total_cores_raw, bitola_ent_pe, "pe_m", dist_ent)

    alimentador = {
        "distancia_m": round(dist_ent, 1),
        "cabo_mm2": protecao_geral["cabo_entrada_mm2"],
        "cabo_pe_mm2": protecao_geral["cabo_entrada_pe_mm2"],
        "composicao": f"{qtd_fases_ent}F + N + PE",
        "itens_metros": alimentador_itens,
    }

    return {
        "project_id": project.id,
        "nome_obra": project.nome_obra,
        "sistema": project.sistema,
        "tensao_nominal": project.tensao_nominal,
        "distancia_entrada_m": round(dist_ent, 1),
        "cabo_entrada_mm2": project.cabo_entrada_mm2,
        "protecao_geral": protecao_geral,
        "equilibrio": equilibrio,
        "lista_materiais": {
            "cabos_metros": {_fmt_bitola(k): round(v, 1) for k, v in sorted(cabos_metros.items())},
            "cabos_circuitos_cores": _fmt_cores(cabos_circ_cores_raw),
            "cabos_total_cores": _fmt_cores(cabos_total_cores_raw),
            "alimentador": alimentador,
            "cabos_total_metros": {_fmt_bitola(k): round(v, 1) for k, v in sorted(cabos_total_metros.items())},
            "disjuntores": dict(sorted(disjuntores_qtd.items())),
            "protecoes_qdc": protecoes_qdc,
            "quadro": f"Quadro de distribuição, {protecao_geral['quadro_din_recomendado']} módulos DIN",
        },
    }


class PdfExportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cliente: str | None = Field(default=None, max_length=120)
    rt_nome: str | None = Field(default=None, max_length=120)
    rt_registro: str | None = Field(default=None, max_length=60)
    observacoes: str | None = Field(default=None, max_length=800)
    qdc_landscape: Literal["auto", "always", "never"] = "auto"


def _pdf_filename(nome_obra: str) -> str:
    ascii_name = (
        unicodedata.normalize("NFKD", (nome_obra or "obra").strip().lower())
        .encode("ascii", "ignore")
        .decode("ascii")
    )
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name).strip("-")[:60] or "obra"
    return f"memorial-{slug}.pdf"


async def _build_pdf_response(
    project_id: str,
    request: Request,
    user: User,
    db: AsyncSession,
    options: PdfExportRequest,
) -> Response:
    await enforce_pdf_rate_limit(request, user.id)
    project = await _get_owned_project(project_id, user.id, db)
    calc = await calculate_project(project_id, user, db)

    logo_candidate = get_user_logo_path(user.id)
    logo_path = logo_candidate if logo_candidate.exists() and logo_candidate.is_file() else None

    cliente = (options.cliente or "").strip() or None
    rt_nome = (
        (options.rt_nome or "").strip() or None
        if "rt_nome" in options.model_fields_set
        else (user.rt_nome or "").strip() or None
    )
    rt_registro = (
        (options.rt_registro or "").strip() or None
        if "rt_registro" in options.model_fields_set
        else (user.rt_registro or "").strip() or None
    )
    observacoes = (options.observacoes or "").strip() or None

    pdf_bytes = await run_in_threadpool(
        build_project_pdf,
        calc,
        owner_name=user.nome,
        owner_email=user.email,
        tipo_local=project.tipo_local,
        logo_path=logo_path,
        cliente=cliente,
        rt_nome=rt_nome,
        rt_registro=rt_registro,
        observacoes=observacoes,
        qdc_landscape=options.qdc_landscape,
    )
    filename = _pdf_filename(project.nome_obra)

    log_audit_event(
        "project.pdf_export",
        outcome="success",
        actor_id=user.id,
        actor_email=user.email,
        request=request,
        resource_type="project",
        resource_id=project.id,
        resource_label=project.nome_obra,
        details={
            "has_logo": bool(logo_path),
            "has_cliente": bool(cliente),
            "has_rt": bool(rt_nome or rt_registro),
            "has_obs": bool(observacoes),
            "qdc_landscape": options.qdc_landscape,
            "size_bytes": len(pdf_bytes),
        },
    )

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/{project_id}/pdf")
async def export_project_pdf(
    project_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await _build_pdf_response(project_id, request, user, db, PdfExportRequest())


@router.post("/{project_id}/pdf", dependencies=[Depends(enforce_csrf)])
async def export_project_pdf_custom(
    project_id: str,
    payload: PdfExportRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await _build_pdf_response(project_id, request, user, db, payload)
