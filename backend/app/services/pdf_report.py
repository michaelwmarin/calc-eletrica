from __future__ import annotations

from datetime import datetime
from io import BytesIO
from pathlib import Path
from typing import Any, Literal
from xml.sax.saxutils import escape
from zoneinfo import ZoneInfo

from reportlab.graphics.shapes import Drawing, Rect, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas as pdf_canvas
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    Image as RLImage,
    KeepTogether,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

PAGE_W, PAGE_H = A4
LAND_W, LAND_H = landscape(A4)
MARGIN_X = 14 * mm
MARGIN_TOP = 14 * mm
MARGIN_BOTTOM = 18 * mm
CONTENT_W = PAGE_W - (2 * MARGIN_X)
LAND_CONTENT_W = LAND_W - (2 * MARGIN_X)
QDC_LANDSCAPE_AUTO_THRESHOLD = 36

C_INK = colors.HexColor("#1C2329")
C_INK_2 = colors.HexColor("#47525C")
C_INK_3 = colors.HexColor("#66717B")
C_RULE = colors.HexColor("#8A949D")
C_LINE = colors.HexColor("#D3D8DD")
C_FILL = colors.HexColor("#EEF0F2")
C_ACCENT = colors.HexColor("#2563EB")
C_ALERT = colors.HexColor("#9A5B00")

# Mesmas cores de fase usadas na interface (frontend/src/lib/format.ts)
PHASE_COLORS: dict[str, colors.Color] = {
    "R": colors.HexColor("#B23A30"),
    "S": colors.HexColor("#A8741A"),
    "T": colors.HexColor("#4B5A68"),
}
SISTEMA_LABEL = {"monofasico": "Monofásico", "bifasico": "Bifásico", "trifasico": "Trifásico"}
LOCAL_LABEL = {"residencial": "Residencial", "comercial": "Comercial", "industrial": "Industrial"}
TIPO_LABEL = {"iluminacao": "Ilum.", "tug": "TUG", "tue": "TUE"}
CONDUTORES_ENTRADA = {"monofasico": "F + N + PE", "bifasico": "2F + N + PE", "trifasico": "3F + N + PE"}
FUSO_BRASILIA = ZoneInfo("America/Sao_Paulo")


def _safe_pdf_text(value: object, max_len: int | None = None) -> str:
    txt = str(value if value is not None else "").replace("\r", " ").replace("\n", " ").strip()
    txt = (
        txt.replace("Δ", "d").replace("≤", "<=").replace("≥", ">=")
        .replace("→", "->").replace("Ω", "Ohm").replace("≈", "~").replace("\u2013", "-")
    )
    txt = txt.encode("cp1252", errors="replace").decode("cp1252")
    if max_len and len(txt) > max_len:
        txt = txt[: max_len - 1].rstrip() + "..."
    return txt


def _safe_xml(value: object) -> str:
    return escape(_safe_pdf_text(value))


def _safe_xml_multiline(value: object, max_len: int = 800) -> str:
    raw = str(value if value is not None else "").replace("\r\n", "\n").replace("\r", "\n")[:max_len]
    cleaned: list[str] = []
    for line in raw.split("\n"):
        esc = _safe_xml(line)
        if esc == "" and (not cleaned or cleaned[-1] == ""):
            continue
        cleaned.append(esc)
    while cleaned and cleaned[-1] == "":
        cleaned.pop()
    return "<br/>".join(cleaned)


def _fmt_pt(value: float | int | None, dec: int = 1) -> str:
    fmt = f"{float(value or 0.0):,.{dec}f}"
    return fmt.replace(",", "_").replace(".", ",").replace("_", ".")


def _fmt_bitola(value: float | int | None) -> str:
    v = float(value or 0.0)
    return str(int(v)) if v.is_integer() else f"{v:.1f}".replace(".", ",")


def _make_styles() -> dict[str, ParagraphStyle]:
    def style(name: str, size: float, leading: float, *, bold: bool = False, color=C_INK, align=TA_LEFT, **extra) -> ParagraphStyle:
        font = "Helvetica-Bold" if bold else "Helvetica"
        return ParagraphStyle(name, fontName=font, fontSize=size, leading=leading, textColor=color, alignment=align, **extra)

    return {
        "title": style("title", 12.5, 15, bold=True, align=TA_RIGHT),
        "subtitle": style("subtitle", 8, 10.5, color=C_INK_2, align=TA_RIGHT),
        "section": style("section", 9.5, 12, bold=True, spaceBefore=4, spaceAfter=3),
        "body": style("body", 7.8, 10.6),
        "label": style("label", 6.4, 8, color=C_INK_3),
        "value": style("value", 8.4, 10.6),
        "cell": style("cell", 7.4, 9.4),
        "cell_bold": style("cell_bold", 7.4, 9.4, bold=True),
        "cell_right": style("cell_right", 7.4, 9.4, align=TA_RIGHT),
        "cell_right_bold": style("cell_right_bold", 7.4, 9.4, bold=True, align=TA_RIGHT),
        "cell_right_alert": style("cell_right_alert", 7.4, 9.4, bold=True, color=C_ALERT, align=TA_RIGHT),
        "cell_center": style("cell_center", 7.4, 9.4, align=TA_CENTER),
        "th": style("th", 6.8, 8.4, bold=True),
        "th_right": style("th_right", 6.8, 8.4, bold=True, align=TA_RIGHT),
        "th_center": style("th_center", 6.8, 8.4, bold=True, align=TA_CENTER),
        "small": style("small", 7, 9.4, color=C_INK_2),
        "alert": style("alert", 7.2, 9.6, bold=True, color=C_ALERT),
        "sig_name": style("sig_name", 8, 10, bold=True, align=TA_CENTER),
        "sig_sub": style("sig_sub", 7.2, 9.2, color=C_INK_2, align=TA_CENTER),
    }


def _table_style(*extra: tuple, total_row: bool = False) -> TableStyle:
    cmds: list[tuple] = [
        ("BACKGROUND", (0, 0), (-1, 0), C_FILL),
        ("LINEABOVE", (0, 0), (-1, 0), 0.8, C_INK),
        ("LINEBELOW", (0, 0), (-1, 0), 0.5, C_INK),
        ("LINEBELOW", (0, 1), (-1, -1), 0.3, C_LINE),
        ("LINEBELOW", (0, -1), (-1, -1), 0.8, C_INK),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 2.8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.8),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]
    if total_row:
        cmds.append(("LINEABOVE", (0, -1), (-1, -1), 0.5, C_INK))
    return TableStyle(cmds + list(extra))


def _make_canvas_cls(nome_obra: str):
    obra_footer = _safe_pdf_text(nome_obra, max_len=80)

    class _NumberedCanvas(pdf_canvas.Canvas):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self._saved_page_states: list[dict[str, Any]] = []

        def showPage(self):
            self._saved_page_states.append(dict(self.__dict__))
            self._startPage()

        def save(self):
            num_pages = len(self._saved_page_states)
            for state in self._saved_page_states:
                self.__dict__.update(state)
                self._draw_footer(num_pages)
                super().showPage()
            super().save()

        def _draw_footer(self, num_pages: int):
            pw, _ = self._pagesize
            self.saveState()
            self.setStrokeColor(C_RULE)
            self.setLineWidth(0.4)
            self.line(MARGIN_X, 12 * mm, pw - MARGIN_X, 12 * mm)
            self.setFont("Helvetica", 7)
            self.setFillColor(C_INK_2)
            self.drawString(MARGIN_X, 8.2 * mm, f"Memorial de cálculo - {obra_footer}")
            self.drawRightString(pw - MARGIN_X, 8.2 * mm, f"Folha {self._pageNumber}/{num_pages}")
            self.restoreState()

    return _NumberedCanvas


def _build_logo_drawing(width: float = 148, height: float = 42) -> Drawing:
    d = Drawing(width, height)
    y = (height - 24) / 2
    d.add(Rect(0, y, 24, 24, fillColor=C_INK, strokeColor=None))
    for i, lever_y in enumerate((12.5, 12.5, 6.5)):
        x = 4 + i * 5.8
        d.add(Rect(x, y + 4, 4.4, 16, fillColor=colors.white, strokeColor=None))
        d.add(Rect(x + 1.1, y + lever_y, 2.2, 5, fillColor=C_ACCENT if i == 2 else C_INK, strokeColor=None))
    d.add(String(31, y + 7.5, "CalcElétrica", fontName="Helvetica-Bold", fontSize=13, fillColor=C_INK))
    return d


def _make_logo_flowable(logo_path: Path | None, box_w: float = 54 * mm, box_h: float = 18 * mm):
    if logo_path and logo_path.exists() and logo_path.is_file():
        try:
            reader = ImageReader(str(logo_path))
            iw, ih = reader.getSize()
            if iw > 0 and ih > 0:
                scale = min(box_w / iw, box_h / ih)
                img = RLImage(str(logo_path), width=iw * scale, height=ih * scale)
                img.hAlign = "LEFT"
                return img
        except Exception:
            pass
    return _build_logo_drawing(width=float(box_w), height=float(box_h))


def _build_header(logo_obj: Any, right_block: list[Any], width: float, logo_w: float) -> Table:
    tbl = Table([[logo_obj, right_block]], colWidths=[logo_w, width - logo_w])
    tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LINEBELOW", (0, 0), (-1, -1), 1, C_INK),
    ]))
    return tbl


def _build_id_block(fields: list[tuple[str, str]], st: dict[str, ParagraphStyle]) -> Table:
    """Quadro de identificação: a obra ocupa a primeira linha, os demais campos vão em pares."""

    def cell(label: str, value: str) -> list[Paragraph]:
        return [Paragraph(label, st["label"]), Paragraph(_safe_xml(value) or "-", st["value"])]

    rows: list[list[Any]] = [[cell(*fields[0]), ""]]
    rest = fields[1:]
    for i in range(0, len(rest), 2):
        pair = rest[i : i + 2]
        rows.append([cell(*pair[0]), cell(*pair[1]) if len(pair) > 1 else ""])
    tbl = Table(rows, colWidths=[CONTENT_W / 2] * 2)
    tbl.setStyle(TableStyle([
        ("SPAN", (0, 0), (1, 0)),
        ("BOX", (0, 0), (-1, -1), 0.6, C_RULE),
        ("INNERGRID", (0, 0), (-1, -1), 0.3, C_RULE),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    return tbl


def _build_phase_table(equilibrio: dict[str, Any], st: dict[str, ParagraphStyle]) -> Table:
    carga_map: dict[str, float] = equilibrio.get("carga_por_fase_w") or {}
    fases = [f for f in ("R", "S", "T") if f in carga_map] or list(carga_map.keys())
    total_w = sum(float(carga_map.get(f, 0.0)) for f in fases)
    media_w = total_w / len(fases) if fases else 0.0

    rows = [[
        Paragraph("Fase", st["th"]), Paragraph("Carga instalada (W)", st["th_right"]),
        Paragraph("Participação (%)", st["th_right"]), Paragraph("Desvio da média (W)", st["th_right"]),
    ]]
    for fase in fases:
        val = float(carga_map.get(fase, 0.0))
        pct = (val / total_w * 100.0) if total_w > 0 else 0.0
        desvio = round(val - media_w)
        rows.append([
            Paragraph(_safe_xml(fase), st["cell_bold"]), Paragraph(_fmt_pt(val, 0), st["cell_right"]),
            Paragraph(_fmt_pt(pct, 1), st["cell_right"]),
            Paragraph(f"{'+' if desvio > 0 else ''}{_fmt_pt(desvio, 0)}", st["cell_right"]),
        ])
    rows.append([
        Paragraph("Total", st["cell_bold"]), Paragraph(_fmt_pt(total_w, 0), st["cell_right_bold"]),
        Paragraph(_fmt_pt(100.0 if total_w > 0 else 0.0, 1), st["cell_right_bold"]), "",
    ])
    tbl = Table(rows, colWidths=[CONTENT_W * 0.16] + [CONTENT_W * 0.28] * 3)
    tbl.setStyle(_table_style(total_row=True))
    return tbl


def _choose_mods_per_rail(quadro_din: int, wide: bool = False) -> int:
    if wide:
        if quadro_din <= 18:
            return max(12, quadro_din)
        if quadro_din <= 24:
            return 12
        if quadro_din <= 36:
            return 18
        return 16 if quadro_din <= 48 else 18
    if quadro_din <= 12:
        return 12
    if quadro_din in (16, 18):
        return quadro_din
    if quadro_din % 12 == 0 and quadro_din <= 48:
        return 12 if quadro_din <= 36 else 16
    return 12


def _build_qdc_drawing(
    circuitos: list[dict[str, Any]],
    pg: dict[str, Any],
    *,
    draw_width: float | None = None,
    max_height: float | None = None,
) -> Drawing:
    width = float(draw_width if draw_width is not None else CONTENT_W)
    wide = width > float(CONTENT_W) + 50.0
    quadro_din = max(12, int(pg.get("quadro_din_recomendado") or 12))
    mods_per_rail = _choose_mods_per_rail(quadro_din, wide=wide)

    items: list[dict[str, Any]] = [
        {
            "code": "DG", "polos": max(1, int(pg.get("disjuntor_geral_polos") or 1)),
            "line1": f"{int(pg.get('disjuntor_geral_a') or 0)} A", "line2": f"curva {pg.get('disjuntor_geral_curva') or 'C'}",
            "badge": f"{_fmt_bitola(pg.get('cabo_entrada_mm2'))} mm²", "color": C_INK,
        },
        {
            "code": "DPS", "polos": max(1, int(pg.get("dps_modulos") or 1)),
            "line1": f"{int(pg.get('dps_uc_v') or 275)} V", "line2": f"{int(pg.get('dps_in_ka') or 20)} kA",
            "badge": f"classe {_safe_pdf_text(pg.get('dps_classe') or 'II')}", "color": C_INK_3,
        },
    ]
    if pg.get("idr_necessario"):
        items.append({
            "code": "IDR", "polos": max(2, int(pg.get("idr_polos") or 2)),
            "line1": f"{int(pg.get('idr_corrente_a') or 0)} A", "line2": f"{int(pg.get('idr_sensibilidade_ma') or 30)} mA",
            "badge": "", "color": C_ACCENT,
        })
    for idx, c in enumerate(circuitos, start=1):
        fases = [str(f) for f in (c.get("fases_alocadas") or ["R"])]
        items.append({
            "code": f"C{idx}", "polos": max(1, int(c.get("polos") or 1)),
            "line1": f"{int(c.get('disjuntor_a') or 0)} A", "line2": f"curva {c.get('curva') or 'C'}",
            "badge": f"{_fmt_bitola(c.get('cabo_mm2'))} mm²", "color": PHASE_COLORS.get(fases[0], C_INK_2),
        })

    rails: list[list[dict[str, Any]]] = [[]]
    used = 0
    for it in items:
        p = min(it["polos"], mods_per_rail)
        if used + p > mods_per_rail and rails[-1]:
            rails.append([])
            used = 0
        rails[-1].append({**it, "polos": p})
        used += p

    total_rails_needed = max(len(rails), (quadro_din + mods_per_rail - 1) // mods_per_rail)
    while len(rails) < total_rails_needed:
        rails.append([])

    pad_x = 14.0 if wide else 12.0
    pad_y = 14.0 if wide else 12.0
    rail_gap = 16.0 if wide else 14.0
    rail_box_h = 84.0 if wide else 68.0
    legend_h = 22.0 if wide else 20.0
    total_h = pad_y * 2 + total_rails_needed * rail_box_h + (total_rails_needed - 1) * rail_gap + legend_h
    inner_w = width - pad_x * 2
    mod_gap = 2.4 if wide else 2.0
    mod_w = (inner_w - (mods_per_rail - 1) * mod_gap) / mods_per_rail
    small_font = 5.4 if mod_w < 30 else (6.9 if wide else 6.3)
    code_font = 6.3 if mod_w < 30 else (7.8 if wide else 7.2)

    d = Drawing(width, total_h)
    d.add(Rect(0, 0, width, total_h, fillColor=colors.white, strokeColor=C_RULE, strokeWidth=0.8))
    y_top = total_h - pad_y
    mod_h = 64.0 if wide else 50.0
    for r_idx, rail in enumerate(rails):
        ry = y_top - rail_box_h
        d.add(Rect(pad_x - 3, ry, inner_w + 6, rail_box_h, fillColor=None, strokeColor=C_LINE, strokeWidth=0.5))
        d.add(String(pad_x, ry + rail_box_h - 10, f"Trilho {r_idx + 1} - {mods_per_rail} módulos", fontName="Helvetica-Bold", fontSize=6.6 if wide else 6.0, fillColor=C_INK_3))
        d.add(Rect(pad_x, ry + (33 if wide else 26), inner_w, 6, fillColor=C_LINE, strokeColor=C_INK_3, strokeWidth=0.3))
        cur_slot = 0
        for it in rail:
            span = it["polos"]
            mx = pad_x + cur_slot * (mod_w + mod_gap)
            mw = span * mod_w + (span - 1) * mod_gap
            my = ry + 6
            top_band = 14.0 if wide else 12.0
            d.add(Rect(mx, my, mw, mod_h, fillColor=colors.white, strokeColor=C_RULE, strokeWidth=0.6))
            d.add(Rect(mx, my + mod_h - top_band, mw, top_band, fillColor=it["color"], strokeColor=None))
            d.add(String(mx + mw / 2, my + mod_h - top_band + (4.0 if wide else 3.5), it["code"], fontName="Helvetica-Bold", fontSize=code_font, fillColor=colors.white, textAnchor="middle"))
            d.add(Rect(mx + mw * 0.22, my + (31 if wide else 24), mw * 0.56, 8 if wide else 7, fillColor=C_INK, strokeColor=None))
            d.add(String(mx + mw / 2, my + (20.5 if wide else 16), it["line1"], fontName="Helvetica-Bold", fontSize=small_font, fillColor=C_INK, textAnchor="middle"))
            d.add(String(mx + mw / 2, my + (12.2 if wide else 9.5), it["line2"], fontName="Helvetica", fontSize=max(4.8, small_font - 0.7), fillColor=C_INK_3, textAnchor="middle"))
            d.add(String(mx + mw / 2, my + (4.2 if wide else 3.2), it["badge"], fontName="Helvetica", fontSize=max(4.6, small_font - 0.9), fillColor=C_INK_2, textAnchor="middle"))
            cur_slot += span
        while cur_slot < mods_per_rail:
            mx = pad_x + cur_slot * (mod_w + mod_gap)
            d.add(Rect(mx, ry + 12, mod_w, mod_h - 12, fillColor=colors.white, strokeColor=C_LINE, strokeWidth=0.45, strokeDashArray=[2, 2]))
            d.add(String(mx + mod_w / 2, ry + (mod_h / 2) + 2, "RES", fontName="Helvetica", fontSize=max(4.6, small_font - 0.8), fillColor=C_INK_3, textAnchor="middle"))
            cur_slot += 1
        y_top = ry - rail_gap

    lx, ly = pad_x, 9.5
    fases_ativas = [f for f in ("R", "S", "T") if any(f in (c.get("fases_alocadas") or []) for c in circuitos)]
    legenda = [("Disjuntor geral", C_INK), ("DPS", C_INK_3)]
    if pg.get("idr_necessario"):
        legenda.append(("IDR", C_ACCENT))
    legenda += [(f"Fase {f}", PHASE_COLORS[f]) for f in fases_ativas] + [("Reserva", colors.white)]
    font_leg = 6.6 if wide else 6.2
    for label, col in legenda:
        d.add(Rect(lx, ly, 7, 7, fillColor=col, strokeColor=C_RULE, strokeWidth=0.3))
        d.add(String(lx + 10, ly + 1, label, fontName="Helvetica", fontSize=font_leg, fillColor=C_INK_2))
        lx += 10 + stringWidth(label, "Helvetica", font_leg) + 12

    if max_height is not None and total_h > max_height:
        scale = max_height / total_h
        d.scale(scale, scale)
        d.width = width * scale
        d.height = total_h * scale
        d.hAlign = "CENTER"
    return d


def _build_materials_flowables(lm: dict[str, Any], st: dict[str, ParagraphStyle], section_num: int) -> list[Any]:
    title = Paragraph(f"{section_num}. Lista de materiais", st["section"])
    blocks: list[Table] = []

    cabos_cores: dict[str, dict[str, float]] = lm.get("cabos_total_cores") or {}
    if cabos_cores:
        rows = [[
            Paragraph("Cabo de cobre, PVC 70 °C", st["th"]), Paragraph("Fase (m)", st["th_right"]),
            Paragraph("Neutro, azul-claro (m)", st["th_right"]), Paragraph("PE, verde-amarelo (m)", st["th_right"]),
            Paragraph("Total (m)", st["th_right"]),
        ]]
        for bitola_lbl, vals in cabos_cores.items():
            rows.append(
                [Paragraph(_safe_xml(str(bitola_lbl).replace(".", ",")), st["cell"])]
                + [Paragraph(_fmt_pt(vals.get(k), 1), st["cell_right"]) for k in ("fase_m", "neutro_m", "pe_m")]
                + [Paragraph(_fmt_pt(vals.get("total_m"), 1), st["cell_right_bold"])]
            )
        tbl = Table(rows, colWidths=[46 * mm, 32 * mm, 36 * mm, 36 * mm, 32 * mm], repeatRows=1)
        tbl.setStyle(_table_style())
        blocks.append(tbl)

    itens_alim: dict[str, float] = (lm.get("alimentador") or {}).get("itens_metros") or {}
    if itens_alim:
        rows = [[Paragraph("Alimentador (já incluído no total acima)", st["th"]), Paragraph("Comprimento (m)", st["th_right"])]]
        for desc, m_val in itens_alim.items():
            rows.append([Paragraph(_safe_xml(desc), st["cell"]), Paragraph(_fmt_pt(m_val, 1), st["cell_right"])])
        tbl = Table(rows, colWidths=[146 * mm, 36 * mm], repeatRows=1)
        tbl.setStyle(_table_style())
        blocks.append(tbl)

    rows = [[Paragraph("Quadro e dispositivos de proteção", st["th"]), Paragraph("Quantidade", st["th_right"])]]
    dispositivos = [(lm["quadro"], 1)] if lm.get("quadro") else []
    dispositivos += [*(lm.get("protecoes_qdc") or {}).items(), *(lm.get("disjuntores") or {}).items()]
    for nome_it, qtd in dispositivos:
        rows.append([Paragraph(_safe_xml(nome_it), st["cell"]), Paragraph(str(int(qtd)), st["cell_right"])])
    if not dispositivos:
        rows.append([Paragraph("Nenhum item calculado.", st["cell"]), ""])
    tbl = Table(rows, colWidths=[146 * mm, 36 * mm], repeatRows=1)
    tbl.setStyle(_table_style())
    blocks.append(tbl)

    out: list[Any] = [KeepTogether([title, blocks[0]])]
    for block in blocks[1:]:
        out.extend([Spacer(1, 6), block])
    if cabos_cores:
        out.extend([Spacer(1, 3), Paragraph("Comprimentos com 10% de acréscimo para sobras e pontas.", st["small"])])
    return out


def build_project_pdf(
    calc: dict[str, Any],
    *,
    owner_name: str,
    owner_email: str,
    tipo_local: str = "",
    logo_path: Path | None = None,
    cliente: str | None = None,
    rt_nome: str | None = None,
    rt_registro: str | None = None,
    observacoes: str | None = None,
    qdc_landscape: Literal["auto", "always", "never"] = "auto",
) -> bytes:
    """Monta o memorial de cálculo da obra em PDF A4."""
    buffer = BytesIO()
    nome_obra = _safe_pdf_text(calc.get("nome_obra") or "Obra sem nome")
    sistema_raw = str(calc.get("sistema") or "trifasico")
    sistema_txt = SISTEMA_LABEL.get(sistema_raw, sistema_raw.title())
    local_txt = LOCAL_LABEL.get(tipo_local, tipo_local.title()) if tipo_local else "Não informado"
    tensao_v = int(calc.get("tensao_nominal") or 220)
    emissao = datetime.now(FUSO_BRASILIA).strftime("%d/%m/%Y")

    cliente_clean = _safe_pdf_text(cliente, max_len=120) if cliente else ""
    rt_nome_clean = _safe_pdf_text(rt_nome, max_len=120) if rt_nome else ""
    rt_reg_clean = _safe_pdf_text(rt_registro, max_len=60) if rt_registro else ""
    obs_html = _safe_xml_multiline(observacoes, max_len=800) if observacoes else ""

    pg: dict[str, Any] = calc.get("protecao_geral") or {}
    eq: dict[str, Any] = calc.get("equilibrio") or {}
    circuitos: list[dict[str, Any]] = eq.get("circuitos") or []
    lm: dict[str, Any] = calc.get("lista_materiais") or {}

    quadro_din = int(pg.get("quadro_din_recomendado") or 12)
    use_landscape_qdc = (
        True if qdc_landscape == "always"
        else False if qdc_landscape == "never"
        else quadro_din >= QDC_LANDSCAPE_AUTO_THRESHOLD
    )

    doc = BaseDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=MARGIN_X,
        rightMargin=MARGIN_X,
        topMargin=MARGIN_TOP,
        bottomMargin=MARGIN_BOTTOM,
        title=f"Memorial de cálculo - {nome_obra}",
        author=rt_nome_clean or _safe_pdf_text(owner_name or "CalcElétrica"),
        subject="Instalação elétrica de baixa tensão - ABNT NBR 5410",
        creator="CalcElétrica",
    )
    portrait_frame = Frame(MARGIN_X, MARGIN_BOTTOM, CONTENT_W, PAGE_H - MARGIN_TOP - MARGIN_BOTTOM, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0, id="portrait_frame")
    land_frame = Frame(MARGIN_X, MARGIN_BOTTOM, LAND_CONTENT_W, LAND_H - MARGIN_TOP - MARGIN_BOTTOM, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0, id="land_frame")
    doc.addPageTemplates([
        PageTemplate(id="portrait", frames=[portrait_frame], pagesize=A4),
        PageTemplate(id="landscape", frames=[land_frame], pagesize=landscape(A4)),
    ])

    st = _make_styles()
    story: list[Any] = []

    story.append(_build_header(
        _make_logo_flowable(logo_path),
        [Paragraph("MEMORIAL DE CÁLCULO", st["title"]), Paragraph("Instalação elétrica de baixa tensão - ABNT NBR 5410", st["subtitle"])],
        CONTENT_W, 56 * mm,
    ))
    story.append(Spacer(1, 6))

    campos = [("Obra", nome_obra)]
    if cliente_clean:
        campos.append(("Cliente", cliente_clean))
    campos += [("Uso", local_txt), ("Sistema / tensão nominal", f"{sistema_txt}, {tensao_v} V")]
    if rt_nome_clean or rt_reg_clean:
        campos += [("Responsável técnico", rt_nome_clean or owner_name), ("CREA / CRT", rt_reg_clean or "Não informado")]
    else:
        campos.append(("Elaborado por", f"{owner_name} ({owner_email})" if owner_email else owner_name))
    campos.append(("Data de emissão", emissao))
    story.extend([_build_id_block(campos, st), Spacer(1, 8)])

    story.append(KeepTogether([
        Paragraph("1. Critérios de cálculo", st["section"]),
        Paragraph(
            "Condutores de cobre com isolação de PVC 70 °C, método de instalação B1 (Tabela 36), com fatores de correção por "
            "temperatura (FCT, Tabela 40) e por agrupamento (FCA, Tabela 42). Seções mínimas conforme Tabela 47 e condutor de "
            "proteção conforme Tabela 58. A corrente nominal do disjuntor (I<sub rise='1.5' size='5'>n</sub>) fica entre a corrente de projeto "
            "(I<sub rise='1.5' size='5'>b</sub>) e a capacidade de condução corrigida (I<sub rise='1.5' size='5'>z</sub>). Queda de tensão nos circuitos terminais limitada "
            "a 4% (6.2.7), calculada com resistividade do cobre de 0,0206 ohm.mm²/m, na temperatura de regime do condutor (70 °C).",
            st["body"],
        ),
    ]))
    story.append(Spacer(1, 6))

    dj_p = int(pg.get("disjuntor_geral_polos") or 1)
    dj_a = int(pg.get("disjuntor_geral_a") or 0)
    dj_curva = _safe_pdf_text(pg.get("disjuntor_geral_curva") or "C")
    cabo_ent = _fmt_bitola(pg.get("cabo_entrada_mm2"))
    cabo_ent_pe = _fmt_bitola(pg.get("cabo_entrada_pe_mm2"))
    dist_ent = float(pg.get("distancia_entrada_m") or 0.0)
    mod_ocup = int(pg.get("modulos_ocupados") or 0)
    mod_res = int(pg.get("reserva_minima_modulos") or 0)
    mod_liv = int(pg.get("modulos_livres") or 0)
    idr_txt = (
        f"{int(pg.get('idr_polos') or 2)}P {int(pg.get('idr_corrente_a') or 0)} A / {int(pg.get('idr_sensibilidade_ma') or 30)} mA"
        if pg.get("idr_necessario")
        else "Não previsto"
    )
    dps_txt = (
        f"{int(pg.get('dps_modulos') or 1)} x classe {_safe_pdf_text(pg.get('dps_classe') or 'II')}, "
        f"{int(pg.get('dps_uc_v') or 275)} V / {int(pg.get('dps_in_ka') or 20)} kA"
    )
    linhas = [
        ("Potência instalada", f"{_fmt_pt(float(pg.get('potencia_instalada_w') or 0) / 1000.0, 2)} kW", "Disjuntor geral", f"{dj_p}P {dj_a} A, curva {dj_curva}"),
        ("Fator de demanda médio", _fmt_pt(float(pg.get("fator_demanda_medio") or 1.0), 2), "IDR geral", idr_txt),
        ("Potência demandada", f"{_fmt_pt(float(pg.get('potencia_demandada_w') or 0) / 1000.0, 2)} kW", "DPS", dps_txt),
        ("Corrente de demanda", f"{_fmt_pt(pg.get('corrente_demandada_a'), 1)} A", "Quadro", f"{quadro_din} módulos DIN"),
        ("Alimentador", CONDUTORES_ENTRADA.get(sistema_raw, ""), "Módulos ocupados", str(mod_ocup)),
        ("Seção fase / PE", f"{cabo_ent} / {cabo_ent_pe} mm²", "Módulos livres", str(mod_liv)),
        ("Comprimento", f"{_fmt_pt(dist_ent, 1)} m" if dist_ent > 0 else "Não informado", "Reserva mínima (6.5.4.7)", f"{mod_res} módulos"),
        ("Queda de tensão no alimentador", f"{_fmt_pt(pg.get('queda_tensao_entrada_pct'), 2)}%" if dist_ent > 0 else "-", "", ""),
    ]
    geral_rows: list[list[Any]] = [[Paragraph("Demanda e alimentador", st["th"]), "", Paragraph("Proteção geral e quadro", st["th"]), ""]]
    for l1, v1, l2, v2 in linhas:
        geral_rows.append([
            Paragraph(l1, st["cell"]), Paragraph(_safe_xml(v1), st["cell_right"]),
            Paragraph(l2, st["cell"]), Paragraph(_safe_xml(v2), st["cell_right"]),
        ])
    geral_tbl = Table(geral_rows, colWidths=[50 * mm, 38 * mm, 42 * mm, 52 * mm])
    geral_tbl.setStyle(_table_style(("LEFTPADDING", (2, 0), (2, -1), 12)))
    story.append(KeepTogether([Paragraph("2. Demanda, alimentador e proteção geral", st["section"]), geral_tbl]))
    if pg.get("alerta_entrada"):
        story.extend([Spacer(1, 3), Paragraph(_safe_xml(pg["alerta_entrada"]), st["alert"])])
    story.append(Spacer(1, 8))

    circ_data: list[list[Any]] = [[
        Paragraph("Circ.", st["th"]), Paragraph("Descrição", st["th"]), Paragraph("Tipo", st["th"]),
        Paragraph("P (W)", st["th_right"]), Paragraph("U (V)", st["th_right"]), Paragraph("Polos", st["th_right"]),
        Paragraph("I<sub rise='1.5' size='5'>b</sub> (A)", st["th_right"]), Paragraph("I<sub rise='1.5' size='5'>n</sub> (A)", st["th_right"]), Paragraph("Curva", st["th_center"]),
        Paragraph("I<sub rise='1.5' size='5'>z</sub> (A)", st["th_right"]), Paragraph("Fase (mm²)", st["th_right"]), Paragraph("PE (mm²)", st["th_right"]),
        Paragraph("Queda (%)", st["th_right"]), Paragraph("Fases", st["th_center"]), Paragraph("DR", st["th_center"]),
    ]]
    alertas_circ: list[str] = []
    for idx, c in enumerate(circuitos, start=1):
        d_pct = float(c.get("queda_tensao_pct") or 0.0)
        circ_data.append([
            Paragraph(f"C{idx}", st["cell_bold"]),
            Paragraph(_safe_xml(c.get("nome") or f"{c.get('comodo', '')} - {c.get('descricao', '')}"), st["cell"]),
            Paragraph(_safe_xml(TIPO_LABEL.get(str(c.get("tipo")), str(c.get("tipo") or ""))), st["cell"]),
            Paragraph(_fmt_pt(c.get("potencia_w"), 0), st["cell_right"]),
            Paragraph(str(int(c.get("tensao_v") or 0)), st["cell_right"]),
            Paragraph(str(int(c.get("polos") or 1)), st["cell_right"]),
            Paragraph(_fmt_pt(c.get("corrente_projeto_a"), 1), st["cell_right"]),
            Paragraph(str(int(c.get("disjuntor_a") or 0)), st["cell_right"]),
            Paragraph(_safe_xml(c.get("curva") or "C"), st["cell_center"]),
            Paragraph(_fmt_pt(c.get("iz_corrigido_a"), 1), st["cell_right"]),
            Paragraph(_fmt_pt(c.get("cabo_mm2"), 1), st["cell_right"]),
            Paragraph(_fmt_pt(c.get("cabo_pe_mm2"), 1), st["cell_right"]),
            Paragraph(_fmt_pt(d_pct, 2), st["cell_right_alert"] if d_pct > 4.0 else st["cell_right"]),
            Paragraph("+".join(_safe_xml(f) for f in (c.get("fases_alocadas") or ["R"])), st["cell_center"]),
            Paragraph("Sim" if c.get("exige_dr", True) else "Não", st["cell_center"]),
        ])
        if c.get("alerta"):
            alertas_circ.append(f"C{idx}: {_safe_xml(c['alerta'])}")

    extra_cmds: list[tuple] = [("LEFTPADDING", (0, 0), (-1, -1), 2.5), ("RIGHTPADDING", (0, 0), (-1, -1), 2.5)]
    if circuitos:
        circ_data.append(
            ["", Paragraph("Total", st["cell_bold"]), "", Paragraph(_fmt_pt(pg.get("potencia_instalada_w"), 0), st["cell_right_bold"])] + [""] * 11
        )
    else:
        circ_data.append([Paragraph("Nenhum circuito cadastrado.", st["cell"])] + [""] * 14)
        extra_cmds.append(("SPAN", (0, 1), (-1, 1)))
    circ_tbl = Table(
        circ_data,
        colWidths=[w * mm for w in (8, 39, 9.5, 12.5, 8.5, 9.5, 11, 9.5, 10, 11, 11, 10, 12, 12.5, 8)],
        repeatRows=1,
    )
    circ_tbl.setStyle(_table_style(*extra_cmds, total_row=bool(circuitos)))
    story.extend([Paragraph("3. Quadro de cargas", st["section"]), circ_tbl])
    if alertas_circ:
        story.append(Spacer(1, 3))
        story.extend(Paragraph(msg, st["alert"]) for msg in alertas_circ)
    story.append(Spacer(1, 8))

    story.append(KeepTogether([
        Paragraph("4. Distribuição de cargas por fase", st["section"]),
        _build_phase_table(eq, st),
        Spacer(1, 3),
        Paragraph(
            f"Desequilíbrio entre fases: {_fmt_pt(eq.get('desequilibrio_pct'), 2)}%, "
            "obtido pela diferença entre a maior e a menor carga dividida pela média.",
            st["small"],
        ),
    ]))
    story.append(Spacer(1, 8))

    secao = 5
    if not use_landscape_qdc:
        story.append(KeepTogether([
            Paragraph(f"{secao}. Diagrama do quadro de distribuição, {quadro_din} módulos", st["section"]),
            _build_qdc_drawing(circuitos, pg),
        ]))
        story.append(Spacer(1, 8))
        secao += 1
    story.extend(_build_materials_flowables(lm, st, secao))
    secao += 1

    nota = _safe_pdf_text(pg.get("nota_concessionaria") or "")
    observacoes_bloco: list[Any] = [Paragraph(f"{secao}. Observações", st["section"])]
    if obs_html:
        observacoes_bloco.extend([Paragraph(obs_html, st["body"]), Spacer(1, 4)])
    observacoes_bloco.append(Paragraph(
        f"{_safe_xml(nota)} Os valores deste memorial devem ser verificados pelo responsável técnico antes da execução.".strip(), st["body"],
    ))
    story.extend([Spacer(1, 8), KeepTogether(observacoes_bloco)])

    if rt_nome_clean or rt_reg_clean:
        sig_tbl = Table(
            [
                [Paragraph(_safe_xml(rt_nome_clean or owner_name or "Responsável técnico"), st["sig_name"])],
                [Paragraph("Responsável técnico" + (f" - {_safe_xml(rt_reg_clean)}" if rt_reg_clean else ""), st["sig_sub"])],
            ],
            colWidths=[84 * mm],
            hAlign="CENTER",
        )
        sig_tbl.setStyle(TableStyle([
            ("LINEABOVE", (0, 0), (0, 0), 0.6, C_INK),
            ("TOPPADDING", (0, 0), (0, 0), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
            ("TOPPADDING", (0, 1), (0, 1), 1),
        ]))
        story.append(KeepTogether([Spacer(1, 40), sig_tbl]))

    if use_landscape_qdc:
        land_sub = f"{_safe_xml(nome_obra)} - {_safe_xml(sistema_txt)}, {tensao_v} V - {quadro_din} módulos DIN"
        if cliente_clean:
            land_sub += f" - Cliente: {_safe_xml(cliente_clean)}"
        story.extend([
            NextPageTemplate("landscape"),
            PageBreak(),
            _build_header(
                _make_logo_flowable(logo_path, box_w=46 * mm, box_h=14 * mm),
                [Paragraph("ANEXO - DIAGRAMA DO QUADRO DE DISTRIBUIÇÃO", st["title"]), Paragraph(land_sub, st["subtitle"])],
                LAND_CONTENT_W, 50 * mm,
            ),
            Spacer(1, 8),
            _build_qdc_drawing(circuitos, pg, draw_width=float(LAND_CONTENT_W), max_height=float(LAND_H - MARGIN_TOP - MARGIN_BOTTOM) - 75.0),
            Spacer(1, 6),
            Paragraph(
                f"Disjuntor geral {dj_p}P {dj_a} A, curva {dj_curva}. Alimentador {cabo_ent} mm², PE {cabo_ent_pe} mm². "
                f"{mod_ocup} módulos ocupados, {mod_liv} livres, reserva mínima de {mod_res}.",
                st["small"],
            ),
        ])

    doc.build(story, canvasmaker=_make_canvas_cls(nome_obra))
    return buffer.getvalue()
