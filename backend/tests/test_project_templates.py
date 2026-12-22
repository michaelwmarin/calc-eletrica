from fastapi.testclient import TestClient

from app.services.nbr5410 import (
    CircuitoInput,
    calcular_protecao_geral,
    dimensionar_circuito,
    equilibrar_fases,
)
from app.services.project_templates import get_project_template, list_project_templates


def test_templates_list_e_dimensionamento_nbr5410() -> None:
    templates = list_project_templates()
    assert len(templates) == 3

    for meta in templates:
        tpl = get_project_template(meta["key"])
        assert tpl is not None
        assert meta["circuit_count"] == len(tpl["circuits"])
        assert len(tpl["nome_obra_padrao"]) <= 150
        assert tpl["tipo_local"] in {"residencial", "comercial", "industrial"}
        assert tpl["sistema"] in {"monofasico", "bifasico", "trifasico"}
        assert tpl["tensao_nominal"] in {127, 220, 380}

        dimensionados = []
        for idx, c in enumerate(tpl["circuits"], start=1):
            assert len(c["comodo"]) <= 80
            assert len(c["nome"]) <= 120
            assert c["tipo"] in {"iluminacao", "tug", "tue"}
            assert c["potencia_w"] > 0
            assert c["tensao_v"] in {127, 220, 380}
            assert c["polos"] in {1, 2, 3}
            dimensionados.append(
                dimensionar_circuito(
                    CircuitoInput(
                        str(idx),
                        c["nome"],
                        c["tipo"],
                        c["potencia_w"],
                        c["tensao_v"],
                        c["fator_potencia"],
                        c["distancia_m"],
                        c["polos"],
                    )
                )
            )

        eq = equilibrar_fases(dimensionados, sistema=tpl["sistema"])
        pg = calcular_protecao_geral(
            dimensionados,
            tpl["sistema"],
            tpl["tensao_nominal"],
            distancia_entrada_m=tpl["distancia_entrada_m"],
        )
        assert eq["circuitos"]
        assert pg["disjuntor_geral_a"] > 0


def test_endpoints_templates_protegidos() -> None:
    from app.main import app

    client = TestClient(app)
    assert client.get("/v1/projects/templates").status_code == 401
    assert client.post("/v1/projects/from-template/apto-2q", json={}).status_code == 403
