from dataclasses import dataclass
import math
from typing import Literal

# Tabela 36 NBR 5410 — Cobre, PVC 70 °C, Método B1: bitola_mm2 -> (Iz 2 cond., Iz 3 cond.)
TABELA_36_B1: dict[float, tuple[float, float]] = {
    1.5: (17.5, 15.5),
    2.5: (24.0, 21.0),
    4.0: (32.0, 28.0),
    6.0: (41.0, 36.0),
    10.0: (57.0, 50.0),
    16.0: (76.0, 68.0),
    25.0: (101.0, 89.0),
    35.0: (125.0, 110.0),
    50.0: (151.0, 134.0),
    70.0: (192.0, 171.0),
    95.0: (232.0, 207.0),
    120.0: (269.0, 239.0),
}

# Tabela 40 NBR 5410 — Fator de correção por temperatura ambiente (PVC 70 °C, no ar)
TABELA_FCT_PVC: dict[int, float] = {
    10: 1.22,
    15: 1.17,
    20: 1.12,
    25: 1.06,
    30: 1.00,
    35: 0.94,
    40: 0.87,
    45: 0.79,
    50: 0.71,
    55: 0.61,
    60: 0.50,
}

# Tabela 42 NBR 5410 — Fator de correção por agrupamento (em feixe, eletroduto fechado)
TABELA_FCA_FEIXE: list[dict[str, float | int | str]] = [
    {"label": "1 circuito", "qtd": 1, "fca": 1.00},
    {"label": "2 circuitos", "qtd": 2, "fca": 0.80},
    {"label": "3 circuitos", "qtd": 3, "fca": 0.70},
    {"label": "4 circuitos", "qtd": 4, "fca": 0.65},
    {"label": "5 circuitos", "qtd": 5, "fca": 0.60},
    {"label": "6 circuitos", "qtd": 6, "fca": 0.57},
    {"label": "7 circuitos", "qtd": 7, "fca": 0.54},
    {"label": "8 circuitos", "qtd": 8, "fca": 0.52},
    {"label": "9 a 11 circuitos", "qtd": 9, "fca": 0.50},
    {"label": "12 a 15 circuitos", "qtd": 12, "fca": 0.45},
    {"label": "16 a 19 circuitos", "qtd": 16, "fca": 0.41},
    {"label": "20 ou mais circuitos", "qtd": 20, "fca": 0.38},
]

DISJUNTORES_COMERCIAIS = [10, 16, 20, 25, 32, 40, 50, 63, 70, 80, 100, 125, 160, 200, 225, 250]
IDRS_COMERCIAIS = [25, 40, 63, 80, 100, 125]
QUADROS_DIN_COMERCIAIS = [12, 16, 18, 24, 36, 48, 60, 72]

# Cobre à temperatura de regime do PVC: 0,01724 x (1 + 0,00393 x (70 - 20)) = 0,0206 ohm.mm²/m
RHO_COBRE = 0.0206
QUEDA_TENSAO_MAX_TERMINAL_PCT = 4.0


@dataclass
class CircuitoInput:
    id: str
    nome: str
    tipo: Literal["iluminacao", "tug", "tue"]
    potencia_w: float
    tensao_v: int
    fator_potencia: float = 0.92
    distancia_m: float = 15.0
    polos: int = 1
    fct: float = 1.0
    fca: float = 1.0
    exige_dr: bool = True


def condutor_pe_nbr5410(secao_fase_mm2: float) -> float:
    """Tabela 58 da NBR 5410 — Seção mínima do condutor de proteção (PE / Terra)."""
    if secao_fase_mm2 <= 16.0:
        return secao_fase_mm2
    if secao_fase_mm2 <= 35.0:
        return 16.0
    return round(secao_fase_mm2 / 2.0, 1)


def dimensionar_circuito(c: CircuitoInput) -> dict:
    if c.polos == 3:
        i_projeto = c.potencia_w / (math.sqrt(3) * c.tensao_v * c.fator_potencia)
        n_carregados = 3
    else:
        i_projeto = c.potencia_w / (c.tensao_v * c.fator_potencia)
        n_carregados = 2

    # Tabela 47 NBR 5410 — Seção mínima por aplicação
    bitola_minima = 1.5 if c.tipo == "iluminacao" else 2.5

    # Curva B para iluminação e TUE resistiva; Curva C para TUG e cargas indutivas
    curva = "B" if (c.tipo == "iluminacao" or (c.tipo == "tue" and c.fator_potencia >= 0.98)) else "C"

    bitola_escolhida: float | None = None
    disjuntor_escolhido: int | None = None
    iz_corrigido_escolhido: float = 0.0
    queda_pct_escolhida: float = 0.0
    alerta: str | None = None

    for bitola, (iz_2, iz_3) in TABELA_36_B1.items():
        if bitola < bitola_minima:
            continue

        iz_base = iz_3 if n_carregados == 3 else iz_2
        iz_corrigido = iz_base * c.fct * c.fca

        # Coordenação estrita: Ib <= In <= Iz'
        disj_candidato = next(
            (in_a for in_a in DISJUNTORES_COMERCIAIS if i_projeto <= in_a <= iz_corrigido),
            None,
        )
        if disj_candidato is None:
            continue

        if c.polos == 3:
            delta_v = (math.sqrt(3) * RHO_COBRE * c.distancia_m * i_projeto) / bitola
        else:
            delta_v = (2 * RHO_COBRE * c.distancia_m * i_projeto) / bitola

        queda_pct = (delta_v / c.tensao_v) * 100.0
        if queda_pct <= QUEDA_TENSAO_MAX_TERMINAL_PCT:
            bitola_escolhida = bitola
            disjuntor_escolhido = disj_candidato
            iz_corrigido_escolhido = iz_corrigido
            queda_pct_escolhida = queda_pct
            break

    if bitola_escolhida is None or disjuntor_escolhido is None:
        bitola_escolhida = 120.0
        iz_base = TABELA_36_B1[120.0][1 if n_carregados == 3 else 0]
        iz_corrigido_escolhido = iz_base * c.fct * c.fca
        disjuntor_escolhido = next(
            (in_a for in_a in DISJUNTORES_COMERCIAIS if in_a >= i_projeto),
            DISJUNTORES_COMERCIAIS[-1],
        )
        if c.polos == 3:
            delta_v = (math.sqrt(3) * RHO_COBRE * c.distancia_m * i_projeto) / bitola_escolhida
        else:
            delta_v = (2 * RHO_COBRE * c.distancia_m * i_projeto) / bitola_escolhida
        queda_pct_escolhida = (delta_v / c.tensao_v) * 100.0
        alerta = "Carga ou distância acima do limite de 120 mm² (Tabela 36, método B1). Dividir o circuito ou usar condutores em paralelo."

    return {
        "id": c.id,
        "nome": c.nome,
        "tipo": c.tipo,
        "tensao_v": c.tensao_v,
        "fator_potencia": round(c.fator_potencia, 2),
        "distancia_m": round(c.distancia_m, 1),
        "fct": round(c.fct, 2),
        "fca": round(c.fca, 2),
        "corrente_projeto_a": round(i_projeto, 2),
        "iz_corrigido_a": round(iz_corrigido_escolhido, 2),
        "cabo_mm2": int(bitola_escolhida) if bitola_escolhida.is_integer() else bitola_escolhida,
        "cabo_pe_mm2": condutor_pe_nbr5410(bitola_escolhida),
        "disjuntor_a": disjuntor_escolhido,
        "curva": curva,
        "queda_tensao_pct": round(queda_pct_escolhida, 2),
        "potencia_w": round(c.potencia_w, 2),
        "polos": c.polos,
        "exige_dr": c.exige_dr,
        "alerta": alerta,
    }


def equilibrar_fases(circuitos: list[dict], sistema: str = "trifasico") -> dict:
    if sistema == "monofasico":
        fases = ["R"]
    elif sistema == "bifasico":
        fases = ["R", "S"]
    else:
        fases = ["R", "S", "T"]

    carga_por_fase = {f: 0.0 for f in fases}
    alocacoes: dict[str, list[str]] = {}

    # Maiores cargas primeiro, sempre na fase menos carregada; a ordem de exibição não muda
    ordenados = sorted(circuitos, key=lambda x: (-x["potencia_w"], -x["polos"]))
    for c in ordenados:
        polos = min(c["polos"], len(fases))
        if polos == len(fases):
            escolhidas = list(fases)
        else:
            fases_ordenadas = sorted(fases, key=lambda f: carga_por_fase[f])
            escolhidas = sorted(fases_ordenadas[:polos])

        parcela = c["potencia_w"] / len(escolhidas)
        for f in escolhidas:
            carga_por_fase[f] += parcela
        alocacoes[c["id"]] = escolhidas

    circuitos_alocados = [{**c, "fases_alocadas": alocacoes[c["id"]]} for c in circuitos]

    if len(fases) == 1 or not circuitos:
        desequilibrio = 0.0
        status = "OK"
    else:
        valores = list(carga_por_fase.values())
        media = sum(valores) / len(valores)
        desequilibrio = ((max(valores) - min(valores)) / media * 100.0) if media > 0 else 0.0
        if desequilibrio <= 10.0:
            status = "OK"
        elif desequilibrio <= 20.0:
            status = "ATENÇÃO"
        else:
            status = "AJUSTAR"

    return {
        "carga_por_fase_w": {f: round(v, 2) for f, v in carga_por_fase.items()},
        "desequilibrio_pct": round(desequilibrio, 2),
        "status": status,
        "circuitos": circuitos_alocados,
    }


def _fator_demanda_ilum_tug(potencia_w: float) -> float:
    kw = potencia_w / 1000.0
    faixas = [
        (1, 0.86),
        (2, 0.75),
        (3, 0.66),
        (4, 0.59),
        (5, 0.52),
        (6, 0.45),
        (7, 0.40),
        (8, 0.35),
        (9, 0.31),
        (10, 0.27),
    ]
    for limite, fator in faixas:
        if kw <= limite:
            return fator
    return 0.24


def _fator_demanda_tue(qtd_tue: int) -> float:
    mapa = {0: 1.0, 1: 1.0, 2: 0.90, 3: 0.84, 4: 0.76, 5: 0.70}
    return mapa.get(qtd_tue, 0.65)


def calcular_protecao_geral(
    circuitos: list[dict],
    sistema: str,
    tensao_nominal: int,
    distancia_entrada_m: float = 0.0,
    cabo_entrada_manual_mm2: float | None = None,
) -> dict:
    polos_geral = {"monofasico": 1, "bifasico": 2, "trifasico": 3}.get(sistema, 3)
    polos_idr = 4 if sistema == "trifasico" else 2
    polos_dps = polos_geral
    # DPS Classe II padrão Brasil: 175V (redes 127V F-N) ou 275V (uso universal 127/220V e 220/380V)
    dps_uc_v = 175 if tensao_nominal == 127 else 275
    dps_in_ka = 20

    if not circuitos:
        return {
            "potencia_instalada_w": 0.0,
            "potencia_demandada_w": 0.0,
            "fator_demanda_medio": 1.0,
            "corrente_demandada_a": 0.0,
            "disjuntor_geral_a": 25,
            "disjuntor_geral_polos": polos_geral,
            "disjuntor_geral_curva": "C",
            "cabo_entrada_mm2": int(max(6 if polos_geral < 3 else 10, cabo_entrada_manual_mm2 or 0)),
            "cabo_entrada_minimo_mm2": 6 if polos_geral < 3 else 10,
            "cabo_entrada_manual_mm2": (
                (int(cabo_entrada_manual_mm2) if float(cabo_entrada_manual_mm2).is_integer() else float(cabo_entrada_manual_mm2))
                if cabo_entrada_manual_mm2 is not None
                else None
            ),
            "cabo_entrada_pe_mm2": int(condutor_pe_nbr5410(max(6.0 if polos_geral < 3 else 10.0, float(cabo_entrada_manual_mm2 or 0)))),
            "distancia_entrada_m": round(max(0.0, float(distancia_entrada_m or 0.0)), 1),
            "queda_tensao_entrada_pct": 0.0,
            "alerta_entrada": None,
            "idr_polos": polos_idr,
            "idr_corrente_a": 25,
            "idr_sensibilidade_ma": 30,
            "idr_necessario": False,
            "dps_classe": "II",
            "dps_uc_v": dps_uc_v,
            "dps_in_ka": dps_in_ka,
            "dps_modulos": polos_dps,
            "modulos_ocupados": polos_geral + polos_dps,
            "reserva_minima_modulos": 2,
            "quadro_din_recomendado": 12,
            "modulos_livres": 12 - (polos_geral + polos_dps),
            "nota_concessionaria": "Conferir o padrão de entrada e a seção do ramal na norma da concessionária local.",
        }

    p_ilum_tug = sum(c["potencia_w"] for c in circuitos if c["tipo"] in ("iluminacao", "tug"))
    tues = [c for c in circuitos if c["tipo"] == "tue"]
    p_tue = sum(c["potencia_w"] for c in tues)
    p_instalada = p_ilum_tug + p_tue

    fd_ilum_tug = _fator_demanda_ilum_tug(p_ilum_tug)
    fd_tue = _fator_demanda_tue(len(tues))
    p_demandada = p_ilum_tug * fd_ilum_tug + p_tue * fd_tue
    fd_medio = (p_demandada / p_instalada) if p_instalada > 0 else 1.0

    s_total_va = sum(c["potencia_w"] / max(c["fator_potencia"], 0.5) for c in circuitos)
    fp_medio = min(max(p_instalada / s_total_va if s_total_va > 0 else 0.92, 0.8), 1.0)
    s_demandada_va = p_demandada / fp_medio

    if sistema == "trifasico":
        i_demanda = s_demandada_va / (math.sqrt(3) * tensao_nominal)
        idx_iz = 1  # 3 condutores carregados
        bitola_min_entrada = 10.0
    else:
        i_demanda = s_demandada_va / float(tensao_nominal)
        idx_iz = 0  # 2 condutores carregados
        bitola_min_entrada = 6.0

    # Mínimo residencial prático de 25A no geral
    disj_geral = next((d for d in DISJUNTORES_COMERCIAIS if d >= max(i_demanda, 25.0)), DISJUNTORES_COMERCIAIS[-1])

    cabo_entrada = 120.0
    for bitola, iz_pair in TABELA_36_B1.items():
        if bitola < bitola_min_entrada:
            continue
        if iz_pair[idx_iz] >= disj_geral:
            cabo_entrada = bitola
            break

    cabo_entrada_minimo = cabo_entrada
    if cabo_entrada_manual_mm2 is not None and float(cabo_entrada_manual_mm2) > cabo_entrada_minimo:
        cabo_entrada = float(cabo_entrada_manual_mm2)
    cabo_entrada_pe = condutor_pe_nbr5410(cabo_entrada)
    dist_ent = max(0.0, float(distancia_entrada_m or 0.0))
    if dist_ent > 0 and i_demanda > 0:
        if sistema == "trifasico":
            delta_v_ent = (math.sqrt(3) * RHO_COBRE * dist_ent * i_demanda) / cabo_entrada
        else:
            delta_v_ent = (2 * RHO_COBRE * dist_ent * i_demanda) / cabo_entrada
        queda_ent_pct = round((delta_v_ent / tensao_nominal) * 100.0, 2)
    else:
        queda_ent_pct = 0.0

    alerta_entrada = (
        "Queda de tensão no alimentador acima de 2%. Verificar a queda total até o ponto de utilização (NBR 5410, 6.2.7)."
        if queda_ent_pct > 2.0
        else None
    )

    qtd_dr = sum(1 for c in circuitos if c.get("exige_dr", True))
    idr_necessario = qtd_dr > 0
    idr_corrente_a = next((x for x in IDRS_COMERCIAIS if x >= disj_geral), IDRS_COMERCIAIS[-1])

    # Cálculo de módulos DIN + reserva técnica (NBR 5410 item 6.5.4.7)
    modulos_circuitos = sum(c["polos"] for c in circuitos)
    modulos_idr = polos_idr if idr_necessario else 0
    modulos_ocupados = polos_geral + modulos_idr + polos_dps + modulos_circuitos

    qtd_circ = len(circuitos)
    if qtd_circ <= 6:
        reserva_min = 2
    elif qtd_circ <= 12:
        reserva_min = 3
    elif qtd_circ <= 30:
        reserva_min = 4
    else:
        reserva_min = math.ceil(modulos_circuitos * 0.15)

    total_minimo = modulos_ocupados + reserva_min
    quadro_din = next(
        (q for q in QUADROS_DIN_COMERCIAIS if q >= total_minimo),
        ((total_minimo // 12) + 1) * 12,
    )

    return {
        "potencia_instalada_w": round(p_instalada, 1),
        "potencia_demandada_w": round(p_demandada, 1),
        "fator_demanda_medio": round(fd_medio, 2),
        "corrente_demandada_a": round(i_demanda, 2),
        "disjuntor_geral_a": disj_geral,
        "disjuntor_geral_polos": polos_geral,
        "disjuntor_geral_curva": "C",
        "cabo_entrada_mm2": int(cabo_entrada) if cabo_entrada.is_integer() else cabo_entrada,
        "cabo_entrada_minimo_mm2": int(cabo_entrada_minimo) if cabo_entrada_minimo.is_integer() else cabo_entrada_minimo,
        "cabo_entrada_manual_mm2": (
            (int(cabo_entrada_manual_mm2) if float(cabo_entrada_manual_mm2).is_integer() else float(cabo_entrada_manual_mm2))
            if cabo_entrada_manual_mm2 is not None
            else None
        ),
        "cabo_entrada_pe_mm2": int(cabo_entrada_pe) if cabo_entrada_pe.is_integer() else cabo_entrada_pe,
        "distancia_entrada_m": round(dist_ent, 1),
        "queda_tensao_entrada_pct": queda_ent_pct,
        "alerta_entrada": alerta_entrada,
        "idr_polos": polos_idr,
        "idr_corrente_a": idr_corrente_a,
        "idr_sensibilidade_ma": 30,
        "idr_necessario": idr_necessario,
        "dps_classe": "II",
        "dps_uc_v": dps_uc_v,
        "dps_in_ka": dps_in_ka,
        "dps_modulos": polos_dps,
        "modulos_ocupados": modulos_ocupados,
        "reserva_minima_modulos": reserva_min,
        "quadro_din_recomendado": quadro_din,
        "modulos_livres": quadro_din - modulos_ocupados,
        "nota_concessionaria": "Conferir o padrão de entrada e a seção do ramal na norma da concessionária local.",
    }


def sugerir_cargas_comodo(
    area_m2: float,
    perimetro_m: float,
    ambiente: Literal["seco", "umido", "banheiro"],
    fp_iluminacao: float = 0.92,
    fp_tug: float = 0.92,
) -> dict:
    """NBR 5410 item 9.5.2 — Previsão mínima de iluminação e TUGs por cômodo."""
    # Iluminação (9.5.2.1.2)
    if area_m2 <= 6.0:
        ilum_va = 100
    else:
        blocos_4m2 = math.floor((area_m2 - 6.0) / 4.0)
        ilum_va = 100 + blocos_4m2 * 60

    # TUGs (9.5.2.2)
    if ambiente == "banheiro":
        qtd_tugs = 1
        tug_va = 600
        detalhe_tug = "1 tomada de 600 VA junto ao lavatório (9.5.2.2.1 a)."
    elif ambiente == "umido":
        qtd_tugs = math.ceil(perimetro_m / 3.5)
        if qtd_tugs <= 6:
            primeiras_600 = min(qtd_tugs, 3)
        else:
            primeiras_600 = 2
        tug_va = primeiras_600 * 600 + max(0, qtd_tugs - primeiras_600) * 100
        detalhe_tug = f"{qtd_tugs} tomadas ({primeiras_600}×600 VA + {max(0, qtd_tugs - primeiras_600)}×100 VA, 1 a cada 3,5 m)."
    else:
        qtd_tugs = math.ceil(perimetro_m / 5.0)
        tug_va = qtd_tugs * 100
        detalhe_tug = f"{qtd_tugs} tomadas de 100 VA (1 a cada 5 m ou fração)."

    return {
        "iluminacao": {
            "potencia_va": ilum_va,
            "potencia_w": round(ilum_va * fp_iluminacao, 0),
            "fator_potencia": fp_iluminacao,
        },
        "tug": {
            "quantidade_pontos": qtd_tugs,
            "potencia_va": tug_va,
            "potencia_w": round(tug_va * fp_tug, 0),
            "fator_potencia": fp_tug,
            "detalhe": detalhe_tug,
        },
    }