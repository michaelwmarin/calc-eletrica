import math
import pytest

from app.services.nbr5410 import (
    RHO_COBRE,
    calcular_protecao_geral,
    condutor_pe_nbr5410,
)


@pytest.mark.parametrize(
    "fase_mm2,esperado_pe",
    [
        (1.5, 1.5),
        (2.5, 2.5),
        (4.0, 4.0),
        (6.0, 6.0),
        (10.0, 10.0),
        (16.0, 16.0),
        (25.0, 16.0),
        (35.0, 16.0),
    ],
)
def test_condutor_pe_tabela58_ate_35mm2(fase_mm2: float, esperado_pe: float) -> None:
    assert float(condutor_pe_nbr5410(fase_mm2)) == esperado_pe


@pytest.mark.parametrize("fase_mm2", [50.0, 70.0, 95.0])
def test_condutor_pe_tabela58_acima_35mm2(fase_mm2: float) -> None:
    assert float(condutor_pe_nbr5410(fase_mm2)) >= fase_mm2 / 2.0


def test_protecao_geral_vazio_bifasico() -> None:
    res = calcular_protecao_geral(
        circuitos=[],
        sistema="bifasico",
        tensao_nominal=220,
        distancia_entrada_m=0.0,
    )
    assert res["cabo_entrada_mm2"] == 6
    assert res["cabo_entrada_minimo_mm2"] == 6
    assert res["cabo_entrada_manual_mm2"] is None
    assert res["cabo_entrada_pe_mm2"] == 6
    assert res["queda_tensao_entrada_pct"] == 0.0
    assert res["alerta_entrada"] is None


def test_protecao_geral_vazio_trifasico() -> None:
    res = calcular_protecao_geral(
        circuitos=[],
        sistema="trifasico",
        tensao_nominal=220,
        distancia_entrada_m=15.0,
    )
    assert res["cabo_entrada_mm2"] == 10
    assert res["cabo_entrada_minimo_mm2"] == 10
    assert res["cabo_entrada_pe_mm2"] == 10
    assert res["distancia_entrada_m"] == 15.0


def test_cabo_entrada_manual_maior_recalcula_pe() -> None:
    res = calcular_protecao_geral(
        circuitos=[],
        sistema="bifasico",
        tensao_nominal=220,
        distancia_entrada_m=20.0,
        cabo_entrada_manual_mm2=25.0,
    )
    assert res["cabo_entrada_minimo_mm2"] == 6
    assert res["cabo_entrada_manual_mm2"] == 25
    assert res["cabo_entrada_mm2"] == 25
    assert res["cabo_entrada_pe_mm2"] == 16


def test_cabo_entrada_manual_menor_respeita_minimo_nbr5410() -> None:
    res = calcular_protecao_geral(
        circuitos=[],
        sistema="trifasico",
        tensao_nominal=220,
        distancia_entrada_m=10.0,
        cabo_entrada_manual_mm2=4.0,
    )
    assert res["cabo_entrada_minimo_mm2"] == 10
    assert res["cabo_entrada_mm2"] == 10
    assert res["cabo_entrada_pe_mm2"] == 10


def test_formula_queda_tensao_referencia_cobre() -> None:
    # Referência da obra Casa 40x30 (20 m, 25 mm², 77,92 A, bifásico 220V -> ~0,97%)
    delta_v_bi = (2 * RHO_COBRE * 20.0 * 77.92) / 25.0
    queda_bi = round((delta_v_bi / 220.0) * 100.0, 2)
    assert queda_bi == 0.97

    # Referência trifásica
    delta_v_tri = (math.sqrt(3) * RHO_COBRE * 20.0 * 77.92) / 25.0
    queda_tri = round((delta_v_tri / 220.0) * 100.0, 2)
    assert queda_tri < queda_bi
