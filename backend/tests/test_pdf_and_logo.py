from io import BytesIO
from pathlib import Path
import re

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError

from app.api.v1.projects import PdfExportRequest
from app.services.logo_storage import (
    MAX_LOGO_BYTES,
    LogoValidationError,
    delete_user_logo,
    save_user_logo,
    validate_and_normalize_logo,
)
from app.services.nbr5410 import (
    CircuitoInput,
    calcular_protecao_geral,
    dimensionar_circuito,
    equilibrar_fases,
)
from app.services.pdf_report import build_project_pdf


def test_logo_normaliza_rgba_para_png_rgb(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LOGOS_DIR", str(tmp_path))
    buf = BytesIO()
    Image.new("RGBA", (1000, 500), (37, 99, 235, 128)).save(buf, format="PNG")
    saved, size = save_user_logo("u-123", buf.getvalue())
    assert saved.exists() and size > 0
    with Image.open(saved) as img:
        assert img.format == "PNG"
        assert img.mode == "RGB"
        assert img.size[0] <= 800 and img.size[1] <= 320
    assert delete_user_logo("u-123") is True
    assert not saved.exists()


@pytest.mark.parametrize(
    "payload",
    [
        b"",
        b'<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        b"\x89PNG\r\n\x1a\nlixo",
        b"\x89PNG\r\n\x1a\n" + b"0" * (MAX_LOGO_BYTES + 1),
    ],
)
def test_logo_rejeita_entradas_invalidas(payload: bytes) -> None:
    with pytest.raises(LogoValidationError):
        validate_and_normalize_logo(payload)


def test_pdf_com_e_sem_logo_e_escape_xml(tmp_path: Path) -> None:
    c1 = dimensionar_circuito(CircuitoInput("1", "Cozinha - <Tomada> & Copa", "tug", 1800, 127, 0.92, 16, 1))
    eq = equilibrar_fases([c1], sistema="monofasico")
    pg = calcular_protecao_geral([c1], "monofasico", 127, distancia_entrada_m=10.0)
    calc = {
        "project_id": "p-1",
        "nome_obra": "Obra <A> & B",
        "sistema": "monofasico",
        "tensao_nominal": 127,
        "protecao_geral": pg,
        "equilibrio": eq,
        "lista_materiais": {
            "cabos_total_cores": {"2.5 mm²": {"fase_m": 17.6, "neutro_m": 17.6, "pe_m": 17.6, "total_m": 52.8}},
            "alimentador": {"itens_metros": {"Cabo 6 mm² — Fase (1 cond.)": 11.0}},
            "protecoes_qdc": {"Disjuntor Geral 1P 25A Curva C": 1},
            "disjuntores": {"Disjuntor 1P 20A Curva C": 1},
            "quadro": "Quadro de distribuição (QDC) 12 módulos DIN",
        },
    }

    logo_file = tmp_path / "logo.png"
    Image.new("RGB", (400, 160), (15, 23, 42)).save(logo_file, format="PNG")

    pdf_com_logo = build_project_pdf(
        calc, owner_name="Carlos & Cia", owner_email="c@exemplo.com.br", tipo_local="comercial", logo_path=logo_file
    )
    assert pdf_com_logo.startswith(b"%PDF-") and b"%%EOF" in pdf_com_logo[-128:]

    calc_vazio = {
        "project_id": "p-2",
        "nome_obra": "Obra Vazia",
        "sistema": "trifasico",
        "tensao_nominal": 220,
        "protecao_geral": calcular_protecao_geral([], "trifasico", 220),
        "equilibrio": equilibrar_fases([], sistema="trifasico"),
        "lista_materiais": {},
    }
    pdf_vazio = build_project_pdf(calc_vazio, owner_name="Ana", owner_email="")
    assert pdf_vazio.startswith(b"%PDF-") and b"%%EOF" in pdf_vazio[-128:]


def test_pdf_extras_rt_cliente_obs_e_qdc_paisagem() -> None:
    c1 = dimensionar_circuito(CircuitoInput("1", "Sala - TUG", "tug", 1500, 127, 0.92, 12, 1))
    eq = equilibrar_fases([c1], sistema="trifasico")
    pg = calcular_protecao_geral([c1], "trifasico", 220)
    pg["quadro_din_recomendado"] = 36

    calc = {
        "project_id": "p-36",
        "nome_obra": "Obra Grande 36 DIN",
        "sistema": "trifasico",
        "tensao_nominal": 220,
        "protecao_geral": pg,
        "equilibrio": eq,
        "lista_materiais": {},
    }

    pdf_auto_land = build_project_pdf(
        calc,
        owner_name="Ana",
        owner_email="ana@exemplo.com.br",
        cliente="Cliente <A> & Filhos",
        rt_nome="Carlos Silva",
        rt_registro="CRT-SP 999999",
        observacoes="Linha 1 <teste>\nLinha 2 & aterramento TT",
        qdc_landscape="auto",
    )
    assert pdf_auto_land.startswith(b"%PDF-") and b"%%EOF" in pdf_auto_land[-128:]
    # Confirma presença de página retrato (595x842) e paisagem (842x595)
    assert re.search(rb"/MediaBox\s*\[\s*0\s+0\s+595\.\d+\s+84[12]\.\d+\s*\]", pdf_auto_land)
    assert re.search(rb"/MediaBox\s*\[\s*0\s+0\s+84[12]\.\d+\s+595\.\d+\s*\]", pdf_auto_land)


def test_pdf_export_request_valida_limites() -> None:
    req = PdfExportRequest(cliente="Maria", observacoes="Nota", qdc_landscape="always")
    assert req.qdc_landscape == "always"
    with pytest.raises(ValidationError):
        PdfExportRequest(observacoes="x" * 801)
    with pytest.raises(ValidationError):
        PdfExportRequest(qdc_landscape="invalido")  # type: ignore[arg-type]


def test_endpoints_logo_e_pdf_protegidos() -> None:
    from app.main import app

    client = TestClient(app)
    assert client.get("/v1/profile/logo/status").status_code == 401
    assert client.get("/v1/profile/logo").status_code == 401
    assert client.get("/v1/projects/qualquer-id/pdf").status_code == 401
    assert client.post("/v1/projects/qualquer-id/pdf", json={}).status_code == 403
    assert client.post("/v1/profile/logo").status_code == 403
    assert client.delete("/v1/profile/logo").status_code == 403
