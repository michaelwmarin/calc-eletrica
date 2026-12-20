from __future__ import annotations

from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from typing import Any, Literal
from xml.sax.saxutils import escape

from reportlab.graphics.shapes import Drawing, Polygon, Rect, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas as pdf_canvas
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    HRFlowable,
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

C_SLATE_950 = colors.HexColor("#0F172A")
C_SLATE_800 = colors.HexColor("#1E293B")
C_SLATE_700 = colors.HexColor("#334155")
C_SLATE_500 = colors.HexColor("#64748B")
C_SLATE_300 = colors.HexColor("#CBD5E1")
C_SLATE_200 = colors.HexColor("#E2E8F0")
C_SLATE_100 = colors.HexColor("#F1F5F9")
C_SLATE_50 = colors.HexColor("#F8FAFC")
C_BLUE_600 = colors.HexColor("#2563EB")
C_BLUE_50 = colors.HexColor("#EFF6FF")
C_AMBER_600 = colors.HexColor("#D97706")
C_INDIGO_600 = colors.HexColor("#4F46E5")
C_EMERALD_600 = colors.HexColor("#059669")
C_RED_600 = colors.HexColor("#DC2626")

PHASE_COLORS: dict[str, colors.Color] = {"R": C_BLUE_600, "S": C_AMBER_600, "T": C_INDIGO_600}
SISTEMA_LABEL = {"monofasico": "Monofásico", "bifasico": "Bifásico", "trifasico": "Trifásico"}
LOCAL_LABEL = {"residencial": "Residencial", "comercial": "Comercial", "industrial": "Industrial"}
TIPO_LABEL = {"iluminacao": "Ilum.", "tug": "TUG", "tue": "TUE"}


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
    return {
        "title": ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=14, leading=17, textColor=C_SLATE_950, alignment=TA_RIGHT),
        "subtitle": ParagraphStyle("subtitle", fontName="Helvetica", fontSize=8.2, leading=10.8, textColor=C_SLATE_500, alignment=TA_RIGHT),
        "section": ParagraphStyle("section", fontName="Helvetica-Bold", fontSize=10, leading=13, textColor=C_SLATE_950, spaceBefore=6, spaceAfter=3),
        "kpi_label": ParagraphStyle("kpi_label", fontName="Helvetica-Bold", fontSize=6.8, leading=8.5, textColor=C_SLATE_500, alignment=TA_LEFT),
        "kpi_val": ParagraphStyle("kpi_val", fontName="Helvetica-Bold", fontSize=12.5, leading=15, textColor=C_SLATE_950, alignment=TA_LEFT),
        "kpi_sub": ParagraphStyle("kpi_sub", fontName="Helvetica", fontSize=6.8, leading=8.5, textColor=C_SLATE_500, alignment=TA_LEFT),
        "cell": ParagraphStyle("cell", fontName="Helvetica", fontSize=7.2, leading=9.4, textColor=C_SLATE_800),
        "cell_bold": ParagraphStyle("cell_bold", fontName="Helvetica-Bold", fontSize=7.2, leading=9.4, textColor=C_SLATE_950),
        "cell_right": ParagraphStyle("cell_right", fontName="Helvetica", fontSize=7.2, leading=9.4, textColor=C_SLATE_800, alignment=TA_RIGHT),
        "cell_center": ParagraphStyle("cell_center", fontName="Helvetica", fontSize=7.0, leading=9.0, textColor=C_SLATE_800, alignment=TA_CENTER),
        "cell_th": ParagraphStyle("cell_th", fontName="Helvetica-Bold", fontSize=6.8, leading=8.5, textColor=colors.white, alignment=TA_LEFT),
        "cell_th_c": ParagraphStyle("cell_th_c", fontName="Helvetica-Bold", fontSize=6.8, leading=8.5, textColor=colors.white, alignment=TA_CENTER),
        "cell_th_r": ParagraphStyle("cell_th_r", fontName="Helvetica-Bold", fontSize=6.8, leading=8.5, textColor=colors.white, alignment=TA_RIGHT),
        "small": ParagraphStyle("small", fontName="Helvetica", fontSize=7.0, leading=9.5, textColor=C_SLATE_500),
        "alert": ParagraphStyle("alert", fontName="Helvetica-Bold", fontSize=7.0, leading=9.5, textColor=C_RED_600),
        "sig_name": ParagraphStyle("sig_name", fontName="Helvetica-Bold", fontSize=7.6, leading=10, textColor=C_SLATE_950, alignment=TA_CENTER),
        "sig_sub": ParagraphStyle("sig_sub", fontName="Helvetica", fontSize=6.9, leading=9.2, textColor=C_SLATE_500, alignment=TA_CENTER),
    }


def _make_canvas_cls(nome_obra: str, gerado_em: str):
    obra_footer = _safe_pdf_text(nome_obra, max_len=60)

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
            y_line = 12 * mm
            self.setStrokeColor(C_SLATE_200)
            self.setLineWidth(0.6)
            self.line(MARGIN_X, y_line, pw - MARGIN_X, y_line)
            self.setFont("Helvetica", 7)
            self.setFillColor(C_SLATE_500)
            self.drawString(MARGIN_X, 8.2 * mm, f"CalcElétrica • Memorial Técnico ABNT NBR 5410 • {obra_footer}")
            self.drawRightString(pw - MARGIN_X, 8.2 * mm, f"Página {self._pageNumber} de {num_pages} • {gerado_em}")
            self.restoreState()

    return _NumberedCanvas


def _build_logo_drawing(width: float = 148, height: float = 42) -> Drawing:
    d = Drawing(width, height)
    d.add(Rect(0, 6, 30, 30, rx=6, ry=6, fillColor=C_BLUE_50, strokeColor=C_BLUE_600, strokeWidth=1))
    d.add(Polygon([17, 30, 8.5, 19, 14.5, 19, 12.5, 11.5, 21.5, 22.5, 15.5, 22.5], fillColor=C_BLUE_600, strokeColor=C_BLUE_600, strokeWidth=0.5))
    d.add(String(38, 23, "CalcElétrica", fontName="Helvetica-Bold", fontSize=12.5, fillColor=C_SLATE_950))
    d.add(String(38, 12, "Projeto Elétrico • NBR 5410", fontName="Helvetica", fontSize=7.2, fillColor=C_SLATE_500))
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


def _build_phase_balance_drawing(equilibrio: dict[str, Any]) -> Drawing:
    carga_map: dict[str, float] = equilibrio.get("carga_por_fase_w") or {}
    fases = [f for f in ("R", "S", "T") if f in carga_map] or list(carga_map.keys())
    total_w = sum(float(carga_map.get(f, 0.0)) for f in fases)
    max_w = max((float(carga_map.get(f, 0.0)) for f in fases), default=1.0) or 1.0

    row_h, pad_top, pad_bottom = 18.0, 8.0, 8.0
    height = pad_top + pad_bottom + max(1, len(fases)) * row_h
    d = Drawing(float(CONTENT_W), height)
    d.add(Rect(0, 0, float(CONTENT_W), height, rx=5, ry=5, fillColor=C_SLATE_50, strokeColor=C_SLATE_200, strokeWidth=0.6))

    label_x, bar_x, value_w = 12.0, 62.0, 104.0
    bar_w = float(CONTENT_W) - bar_x - value_w - 14.0
    y = height - pad_top - row_h + 4
    for fase in fases:
        val = float(carga_map.get(fase, 0.0))
        pct = (val / total_w * 100.0) if total_w > 0 else 0.0
        fill_w = max(0.0, (val / max_w) * bar_w)
        col = PHASE_COLORS.get(fase, C_BLUE_600)
        d.add(Rect(label_x, y - 1, 40, 12, rx=3, ry=3, fillColor=col, strokeColor=col, strokeWidth=0))
        d.add(String(label_x + 20, y + 2.5, f"Fase {fase}", fontName="Helvetica-Bold", fontSize=7, fillColor=colors.white, textAnchor="middle"))
        d.add(Rect(bar_x, y + 0.5, bar_w, 9, rx=4, ry=4, fillColor=C_SLATE_200, strokeColor=C_SLATE_200, strokeWidth=0))
        if fill_w > 0.5:
            d.add(Rect(bar_x, y + 0.5, max(fill_w, 6.0), 9, rx=4, ry=4, fillColor=col, strokeColor=col, strokeWidth=0))
        d.add(String(float(CONTENT_W) - 12.0, y + 2.5, f"{_fmt_pt(val, 0)} W ({_fmt_pt(pct, 1)}%)", fontName="Helvetica-Bold", fontSize=7.2, fillColor=C_SLATE_800, textAnchor="end"))
        y -= row_h
    return d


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
        {"code": "DG", "polos": max(1, int(pg.get("disjuntor_geral_polos") or 1)), "line1": f"{int(pg.get('disjuntor_geral_a') or 0)}A", "line2": f"Curva {pg.get('disjuntor_geral_curva') or 'C'}", "color": C_SLATE_950, "badge": f"{_fmt_bitola(pg.get('cabo_entrada_mm2'))}mm²"},
        {"code": "DPS", "polos": max(1, int(pg.get("dps_modulos") or 1)), "line1": f"{int(pg.get('dps_uc_v') or 275)}V", "line2": f"{int(pg.get('dps_in_ka') or 20)}kA", "color": C_EMERALD_600, "badge": f"Cl. {_safe_pdf_text(pg.get('dps_classe') or 'II')}"},
    ]
    if pg.get("idr_necessario"):
        items.append({"code": "IDR", "polos": max(2, int(pg.get("idr_polos") or 2)), "line1": f"{int(pg.get('idr_corrente_a') or 0)}A", "line2": f"{int(pg.get('idr_sensibilidade_ma') or 30)}mA", "color": colors.HexColor("#0284C7"), "badge": "DR 30mA"})
    for idx, c in enumerate(circuitos, start=1):
        fases = c.get("fases_alocadas") or ["R"]
        items.append({"code": f"C{idx}", "polos": max(1, int(c.get("polos") or 1)), "line1": f"{int(c.get('disjuntor_a') or 0)}A", "line2": f"Cur. {c.get('curva') or 'C'}", "color": PHASE_COLORS.get(str(fases[0]), C_BLUE_600), "badge": f"{_fmt_bitola(c.get('cabo_mm2'))}mm²"})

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
    d.add(Rect(0, 0, width, total_h, rx=6, ry=6, fillColor=C_SLATE_50, strokeColor=C_SLATE_300, strokeWidth=0.8))
    y_top = total_h - pad_y
    mod_h = 64.0 if wide else 50.0
    for r_idx, rail in enumerate(rails):
        ry = y_top - rail_box_h
        d.add(Rect(pad_x - 3, ry, inner_w + 6, rail_box_h, rx=4, ry=4, fillColor=colors.white, strokeColor=C_SLATE_200, strokeWidth=0.6))
        d.add(String(pad_x, ry + rail_box_h - 10, f"Trilho {r_idx + 1} ({mods_per_rail} mód. DIN)", fontName="Helvetica-Bold", fontSize=6.6 if wide else 6.0, fillColor=C_SLATE_500))
        d.add(Rect(pad_x, ry + (33 if wide else 26), inner_w, 6, fillColor=C_SLATE_300, strokeColor=C_SLATE_500, strokeWidth=0.3))
        cur_slot = 0
        for it in rail:
            span = it["polos"]
            mx = pad_x + cur_slot * (mod_w + mod_gap)
            mw = span * mod_w + (span - 1) * mod_gap
            my = ry + 6
            top_band = 14.0 if wide else 12.0
            d.add(Rect(mx, my, mw, mod_h, rx=2.5, ry=2.5, fillColor=colors.white, strokeColor=C_SLATE_300, strokeWidth=0.7))
            d.add(Rect(mx, my + mod_h - top_band, mw, top_band, rx=2, ry=2, fillColor=it["color"], strokeColor=it["color"], strokeWidth=0))
            d.add(String(mx + mw / 2, my + mod_h - top_band + (4.0 if wide else 3.5), it["code"], fontName="Helvetica-Bold", fontSize=code_font, fillColor=colors.white, textAnchor="middle"))
            d.add(Rect(mx + mw * 0.22, my + (31 if wide else 24), mw * 0.56, 8 if wide else 7, rx=1.5, ry=1.5, fillColor=C_SLATE_800, strokeColor=C_SLATE_950, strokeWidth=0.3))
            d.add(String(mx + mw / 2, my + (20.5 if wide else 16), it["line1"], fontName="Helvetica-Bold", fontSize=small_font, fillColor=C_SLATE_950, textAnchor="middle"))
            d.add(String(mx + mw / 2, my + (12.2 if wide else 9.5), it["line2"], fontName="Helvetica", fontSize=max(4.8, small_font - 0.7), fillColor=C_SLATE_500, textAnchor="middle"))
            d.add(String(mx + mw / 2, my + (4.2 if wide else 3.2), it["badge"], fontName="Helvetica", fontSize=max(4.6, small_font - 0.9), fillColor=C_SLATE_700, textAnchor="middle"))
            cur_slot += span
        while cur_slot < mods_per_rail:
            mx = pad_x + cur_slot * (mod_w + mod_gap)
            d.add(Rect(mx, ry + 12, mod_w, mod_h - 12, rx=2, ry=2, fillColor=C_SLATE_50, strokeColor=C_SLATE_300, strokeWidth=0.45, strokeDashArray=[2, 2]))
            d.add(String(mx + mod_w / 2, ry + (mod_h / 2) + 2, "RES", fontName="Helvetica", fontSize=max(4.6, small_font - 0.8), fillColor=C_SLATE_500, textAnchor="middle"))
            cur_slot += 1
        y_top = ry - rail_gap

    lx, ly = pad_x, 9.5
    for label, col in [
        ("Geral (DG)", C_SLATE_950), ("DPS", C_EMERALD_600), ("IDR", colors.HexColor("#0284C7")),
        ("Fase R", C_BLUE_600), ("Fase S", C_AMBER_600), ("Fase T", C_INDIGO_600), ("Reserva (RES)", C_SLATE_300),
    ]:
        d.add(Rect(lx, ly, 7.5, 7.5, rx=1.5, ry=1.5, fillColor=col, strokeColor=C_SLATE_500, strokeWidth=0.25))
        d.add(String(lx + 10.5, ly + 1.2, label, fontName="Helvetica", fontSize=6.6 if wide else 6.2, fillColor=C_SLATE_700))
        lx += 16 + len(label) * (3.9 if wide else 3.6) + (14 if wide else 10)

    if max_height is not None and total_h > max_height:
        scale = max_height / total_h
        d.scale(scale, scale)
        d.width = width * scale
        d.height = total_h * scale
        d.hAlign = "CENTER"
    return d


def _build_materials_flowables(lm: dict[str, Any], st: dict[str, ParagraphStyle], section_num: str) -> list[Any]:
    out: list[Any] = [Paragraph(f"{section_num}. Lista de Materiais (cabos com +10% de sobra técnica)", st["section"])]
    cabos_cores: dict[str, dict[str, float]] = lm.get("cabos_total_cores") or {}
    if cabos_cores:
        c_rows = [[Paragraph("Seção nominal", st["cell_th"]), Paragraph("Fase (m)", st["cell_th_r"]), Paragraph("Neutro azul (m)", st["cell_th_r"]), Paragraph("Terra / PE verde-am. (m)", st["cell_th_r"]), Paragraph("Total (m)", st["cell_th_r"])]]
        for bitola_lbl, vals in cabos_cores.items():
            c_rows.append([Paragraph(f"<b>{_safe_xml(bitola_lbl)}</b>", st["cell"]), Paragraph(_fmt_pt(vals.get("fase_m"), 1), st["cell_right"]), Paragraph(_fmt_pt(vals.get("neutro_m"), 1), st["cell_right"]), Paragraph(_fmt_pt(vals.get("pe_m"), 1), st["cell_right"]), Paragraph(f"<b>{_fmt_pt(vals.get('total_m'), 1)}</b>", st["cell_right"])])
        c_tbl = Table(c_rows, colWidths=[38 * mm, 36 * mm, 36 * mm, 38 * mm, 34 * mm], repeatRows=1)
        c_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), C_SLATE_800), ("GRID", (0, 0), (-1, -1), 0.35, C_SLATE_200), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, C_SLATE_50]), ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6), ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]))
        out.extend([c_tbl, Spacer(1, 5)])

    itens_alim: dict[str, float] = (lm.get("alimentador") or {}).get("itens_metros") or {}
    if itens_alim:
        a_rows = [[Paragraph("Ramal alimentador (incluído no total acima)", st["cell_th"]), Paragraph("Metragem", st["cell_th_r"])]]
        for desc, m_val in itens_alim.items():
            a_rows.append([Paragraph(_safe_xml(desc), st["cell"]), Paragraph(f"{_fmt_pt(m_val, 1)} m", st["cell_right"])])
        a_tbl = Table(a_rows, colWidths=[146 * mm, 36 * mm], repeatRows=1)
        a_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), C_SLATE_700), ("GRID", (0, 0), (-1, -1), 0.35, C_SLATE_200), ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6), ("TOPPADDING", (0, 0), (-1, -1), 3.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5)]))
        out.extend([a_tbl, Spacer(1, 5)])

    item_rows = [[Paragraph("Dispositivos e Quadro de Distribuição", st["cell_th"]), Paragraph("Qtd.", st["cell_th_r"])]]
    if lm.get("quadro"):
        item_rows.append([Paragraph(_safe_xml(lm["quadro"]), st["cell_bold"]), Paragraph("1", st["cell_right"])])
    for nome_it, qtd in (lm.get("protecoes_qdc") or {}).items():
        item_rows.append([Paragraph(_safe_xml(nome_it), st["cell"]), Paragraph(str(int(qtd)), st["cell_right"])])
    for nome_it, qtd in (lm.get("disjuntores") or {}).items():
        item_rows.append([Paragraph(_safe_xml(nome_it), st["cell"]), Paragraph(str(int(qtd)), st["cell_right"])])
    i_tbl = Table(item_rows, colWidths=[146 * mm, 36 * mm], repeatRows=1)
    i_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), C_SLATE_800), ("GRID", (0, 0), (-1, -1), 0.35, C_SLATE_200), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, C_SLATE_50]), ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6), ("TOPPADDING", (0, 0), (-1, -1), 3.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5)]))
    out.append(i_tbl)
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
    """Gera o relatório técnico A4 do projeto em bytes PDF (%PDF-)."""
    buffer = BytesIO()
    nome_obra = _safe_pdf_text(calc.get("nome_obra") or "Projeto sem título")
    sistema_raw = str(calc.get("sistema") or "trifasico")
    sistema_txt = SISTEMA_LABEL.get(sistema_raw, sistema_raw.title())
    local_txt = LOCAL_LABEL.get(tipo_local, tipo_local.title()) if tipo_local else "Não informado"
    tensao_v = int(calc.get("tensao_nominal") or 220)
    gerado_em = datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC")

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
        title=f"CalcElétrica - {nome_obra}",
        author=rt_nome_clean or _safe_pdf_text(owner_name or "CalcElétrica"),
        subject="Memorial técnico e lista de materiais ABNT NBR 5410",
    )
    portrait_frame = Frame(MARGIN_X, MARGIN_BOTTOM, CONTENT_W, PAGE_H - MARGIN_TOP - MARGIN_BOTTOM, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0, id="portrait_frame")
    land_frame = Frame(MARGIN_X, MARGIN_BOTTOM, LAND_CONTENT_W, LAND_H - MARGIN_TOP - MARGIN_BOTTOM, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0, id="land_frame")
    doc.addPageTemplates([
        PageTemplate(id="portrait", frames=[portrait_frame], pagesize=A4),
        PageTemplate(id="landscape", frames=[land_frame], pagesize=landscape(A4)),
    ])

    st = _make_styles()
    story: list[Any] = []

    logo_obj = _make_logo_flowable(logo_path, box_w=54 * mm, box_h=18 * mm)
    right_block = [
        Paragraph("RELATÓRIO TÉCNICO ELÉTRICO", st["title"]),
        Paragraph(f"<b>{_safe_xml(nome_obra)}</b>", st["subtitle"]),
        Paragraph(f"{_safe_xml(local_txt)} • {_safe_xml(sistema_txt)} {tensao_v}V", st["subtitle"]),
    ]
    if cliente_clean:
        right_block.append(Paragraph(f"Cliente: <b>{_safe_xml(cliente_clean)}</b>", st["subtitle"]))
    if rt_nome_clean or rt_reg_clean:
        rt_parts = ([_safe_xml(rt_nome_clean)] if rt_nome_clean else []) + ([f"CREA/CRT: {_safe_xml(rt_reg_clean)}"] if rt_reg_clean else [])
        right_block.append(Paragraph(f"Resp. Técnico: {' • '.join(rt_parts)}", st["subtitle"]))
    else:
        owner_line = _safe_xml(owner_name or "Profissional responsável") + (f" • {_safe_xml(owner_email)}" if owner_email else "")
        right_block.append(Paragraph(f"Resp.: {owner_line}", st["subtitle"]))

    header_tbl = Table([[logo_obj, right_block]], colWidths=[56 * mm, CONTENT_W - 56 * mm])
    header_tbl.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    story.extend([header_tbl, HRFlowable(width="100%", thickness=1.5, color=C_BLUE_600, spaceBefore=0, spaceAfter=8)])

    pot_inst_kw = float(pg.get("potencia_instalada_w") or 0) / 1000.0
    pot_dem_kw = float(pg.get("potencia_demandada_w") or 0) / 1000.0
    fd_medio = float(pg.get("fator_demanda_medio") or 1.0)
    i_dem = float(pg.get("corrente_demandada_a") or 0.0)
    dj_p = int(pg.get("disjuntor_geral_polos") or 1)
    dj_a = int(pg.get("disjuntor_geral_a") or 0)
    dj_curva = _safe_pdf_text(pg.get("disjuntor_geral_curva") or "C")
    cabo_ent = _fmt_bitola(pg.get("cabo_entrada_mm2"))
    cabo_ent_pe = _fmt_bitola(pg.get("cabo_entrada_pe_mm2"))

    def _kpi(label: str, value: str, sub: str):
        return [Paragraph(_safe_xml(label), st["kpi_label"]), Paragraph(_safe_xml(value), st["kpi_val"]), Paragraph(_safe_xml(sub), st["kpi_sub"])]

    kpi_tbl = Table([[
        _kpi("POTÊNCIA DEMANDADA", f"{_fmt_pt(pot_dem_kw, 2)} kW", f"Inst.: {_fmt_pt(pot_inst_kw, 2)} kW (FD {_fmt_pt(fd_medio, 2)})"),
        _kpi("CORRENTE DE DEMANDA", f"{_fmt_pt(i_dem, 1)} A", f"{sistema_txt} • {tensao_v}V"),
        _kpi("DISJUNTOR GERAL", f"{dj_p}P {dj_a}A", f"Curva {dj_curva}"),
        _kpi("ALIMENTADOR / PE", f"{cabo_ent} / {cabo_ent_pe} mm²", f"QDC {quadro_din} mód. DIN"),
    ]], colWidths=[45.5 * mm] * 4)
    kpi_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), C_SLATE_50), ("BOX", (0, 0), (-1, -1), 0.7, C_SLATE_200), ("INNERGRID", (0, 0), (-1, -1), 0.5, C_SLATE_200), ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    story.extend([kpi_tbl, Spacer(1, 6)])

    story.append(Paragraph("1. Proteções Gerais e Padrão de Entrada (NBR 5410)", st["section"]))
    idr_txt = f"IDR {int(pg.get('idr_polos') or 2)}P {int(pg.get('idr_corrente_a') or 0)}A / {int(pg.get('idr_sensibilidade_ma') or 30)}mA" if pg.get("idr_necessario") else "Não exigido pelos circuitos cadastrados"
    dps_txt = f"{int(pg.get('dps_modulos') or 1)}× DPS Classe {_safe_pdf_text(pg.get('dps_classe') or 'II')} {int(pg.get('dps_uc_v') or 275)}V / {int(pg.get('dps_in_ka') or 20)}kA"
    dist_ent = float(pg.get("distancia_entrada_m") or 0.0)
    ent_txt = f"{_fmt_pt(dist_ent, 1)} m (dV: {_fmt_pt(pg.get('queda_tensao_entrada_pct'), 2)}%)" if dist_ent > 0 else "Distância não informada"
    mod_ocup, mod_res, mod_liv = int(pg.get("modulos_ocupados") or 0), int(pg.get("reserva_minima_modulos") or 0), int(pg.get("modulos_livres") or 0)

    prot_tbl = Table([
        [Paragraph("<b>Disjuntor geral</b>", st["cell"]), Paragraph(f"{dj_p}P {dj_a}A Curva {dj_curva}", st["cell"]), Paragraph("<b>IDR (DR geral)</b>", st["cell"]), Paragraph(_safe_xml(idr_txt), st["cell"])],
        [Paragraph("<b>DPS</b>", st["cell"]), Paragraph(_safe_xml(dps_txt), st["cell"]), Paragraph("<b>Ramal alimentador</b>", st["cell"]), Paragraph(f"Fase {cabo_ent} mm² / PE {cabo_ent_pe} mm² • {ent_txt}", st["cell"])],
        [Paragraph("<b>Quadro DIN</b>", st["cell"]), Paragraph(f"{quadro_din} módulos ({mod_ocup} ocup., {mod_liv} livres)", st["cell"]), Paragraph("<b>Reserva mínima</b>", st["cell"]), Paragraph(f"{mod_res} módulos (NBR 5410 item 6.5.4.7)", st["cell"])],
    ], colWidths=[34 * mm, 57 * mm, 34 * mm, 57 * mm])
    prot_tbl.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.45, C_SLATE_200), ("BACKGROUND", (0, 0), (0, -1), C_SLATE_100), ("BACKGROUND", (2, 0), (2, -1), C_SLATE_100), ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6), ("TOPPADDING", (0, 0), (-1, -1), 4.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 4.5), ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    story.append(prot_tbl)
    if pg.get("alerta_entrada"):
        story.extend([Spacer(1, 3), Paragraph(f"Alerta alimentador: {_safe_xml(pg['alerta_entrada'])}", st["alert"])])
    story.append(Spacer(1, 6))

    story.append(Paragraph(f"2. Circuitos Dimensionados ({len(circuitos)}) — Método B1, Cobre PVC 70 °C", st["section"]))
    circ_data: list[list[Any]] = [[
        Paragraph("ID", st["cell_th_c"]), Paragraph("Cômodo / Descrição", st["cell_th"]), Paragraph("Tipo", st["cell_th_c"]),
        Paragraph("Pot. (W)", st["cell_th_r"]), Paragraph("V / Pol.", st["cell_th_c"]), Paragraph("Ib (A)", st["cell_th_r"]),
        Paragraph("Iz' (A)", st["cell_th_r"]), Paragraph("Cabo / PE", st["cell_th_c"]), Paragraph("Disjuntor", st["cell_th_c"]),
        Paragraph("dV (%)", st["cell_th_r"]), Paragraph("Fases / DR", st["cell_th_c"]),
    ]]
    alertas_circ: list[str] = []
    if circuitos:
        for idx, c in enumerate(circuitos, start=1):
            label_nome = _safe_xml(c.get("nome") or f"{c.get('comodo', '')} - {c.get('descricao', '')}")
            fases = "+".join(str(x) for x in (c.get("fases_alocadas") or ["R"]))
            d_pct = float(c.get("queda_tensao_pct") or 0.0)
            circ_data.append([
                Paragraph(f"<b>C{idx}</b>", st["cell_center"]), Paragraph(label_nome, st["cell"]),
                Paragraph(_safe_xml(TIPO_LABEL.get(str(c.get("tipo")), str(c.get("tipo") or ""))), st["cell_center"]),
                Paragraph(_fmt_pt(c.get("potencia_w"), 0), st["cell_right"]),
                Paragraph(f"{int(c.get('tensao_v') or 0)}V / {int(c.get('polos') or 1)}P", st["cell_center"]),
                Paragraph(_fmt_pt(c.get("corrente_projeto_a"), 1), st["cell_right"]),
                Paragraph(_fmt_pt(c.get("iz_corrigido_a"), 1), st["cell_right"]),
                Paragraph(f"{_fmt_bitola(c.get('cabo_mm2'))} / {_fmt_bitola(c.get('cabo_pe_mm2'))} mm²", st["cell_center"]),
                Paragraph(f"{int(c.get('disjuntor_a') or 0)}A {_safe_xml(c.get('curva') or 'C')}", st["cell_center"]),
                Paragraph(_fmt_pt(d_pct, 2), st["alert"] if d_pct > 4.0 else st["cell_right"]),
                Paragraph(f"{_safe_xml(fases)} • {'DR' if c.get('exige_dr', True) else '-'}", st["cell_center"]),
            ])
            if c.get("alerta"):
                alertas_circ.append(f"C{idx}: {_safe_pdf_text(c['alerta'])}")
    else:
        circ_data.append([Paragraph("-", st["cell_center"]), Paragraph("Nenhum circuito cadastrado neste projeto.", st["cell"]), "", "", "", "", "", "", "", "", ""])

    circ_tbl = Table(circ_data, colWidths=[10 * mm, 44 * mm, 12 * mm, 15 * mm, 15 * mm, 12 * mm, 12 * mm, 19 * mm, 16 * mm, 13 * mm, 14 * mm], repeatRows=1)
    ts_cmds = [("BACKGROUND", (0, 0), (-1, 0), C_SLATE_950), ("GRID", (0, 0), (-1, -1), 0.35, C_SLATE_200), ("LEFTPADDING", (0, 0), (-1, -1), 3.5), ("RIGHTPADDING", (0, 0), (-1, -1), 3.5), ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, C_SLATE_50])]
    if not circuitos:
        ts_cmds.append(("SPAN", (1, 1), (-1, 1)))
    circ_tbl.setStyle(TableStyle(ts_cmds))
    story.append(circ_tbl)
    if alertas_circ:
        story.append(Spacer(1, 3))
        for msg in alertas_circ:
            story.append(Paragraph(_safe_xml(msg), st["alert"]))
    story.append(Spacer(1, 7))

    story.append(KeepTogether([Paragraph(f"3. Equilíbrio de Fases — Desequilíbrio: {_fmt_pt(eq.get('desequilibrio_pct'), 1)}% ({_safe_xml(eq.get('status') or 'OK')})", st["section"]), _build_phase_balance_drawing(eq)]))
    story.append(Spacer(1, 7))

    if use_landscape_qdc:
        story.extend(_build_materials_flowables(lm, st, "4"))
    else:
        story.append(KeepTogether([Paragraph(f"4. Diagrama Esquemático do QDC ({quadro_din} módulos DIN)", st["section"]), _build_qdc_drawing(circuitos, pg)]))
        story.append(Spacer(1, 7))
        story.extend(_build_materials_flowables(lm, st, "5"))

    if obs_html:
        obs_tbl = Table([[Paragraph("Observações da Obra", st["cell_th"])], [Paragraph(obs_html, st["cell"])]], colWidths=[CONTENT_W])
        obs_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), C_SLATE_700), ("BACKGROUND", (0, 1), (-1, 1), C_SLATE_50), ("BOX", (0, 0), (-1, -1), 0.5, C_SLATE_200), ("LINEBELOW", (0, 0), (-1, 0), 0.5, C_SLATE_200), ("LEFTPADDING", (0, 0), (-1, -1), 7), ("RIGHTPADDING", (0, 0), (-1, -1), 7), ("TOPPADDING", (0, 0), (-1, -1), 4.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5.5)]))
        story.extend([Spacer(1, 8), KeepTogether([obs_tbl])])

    nota = _safe_pdf_text(pg.get("nota_concessionaria") or "Confirme padrão de entrada e bitola do ramal com a norma da concessionária local.")
    story.extend([Spacer(1, 8), Paragraph(f"<b>Observação técnica:</b> Cálculos baseados em cobre PVC 70 °C, método B1, queda máxima terminal de 4% (ABNT NBR 5410). {_safe_xml(nota)} Os valores devem ser revisados pelo responsável técnico antes da execução.", st["small"])])

    if rt_nome_clean or rt_reg_clean:
        sig_tbl = Table(
            [["", ""], ["", Paragraph(_safe_xml(rt_nome_clean or owner_name or "Responsável Técnico"), st["sig_name"])], ["", Paragraph(_safe_xml(f"CREA/CRT: {rt_reg_clean}" if rt_reg_clean else "Responsável Técnico"), st["sig_sub"])]],
            colWidths=[CONTENT_W - 78 * mm, 78 * mm],
        )
        sig_tbl.setStyle(TableStyle([("LINEABOVE", (1, 1), (1, 1), 0.7, C_SLATE_700), ("TOPPADDING", (0, 0), (-1, 0), 14), ("BOTTOMPADDING", (0, 0), (-1, 0), 0), ("TOPPADDING", (1, 1), (1, 1), 3), ("BOTTOMPADDING", (1, 1), (1, 1), 0), ("TOPPADDING", (1, 2), (1, 2), 1), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
        story.append(KeepTogether([Spacer(1, 6), sig_tbl]))

    if use_landscape_qdc:
        story.extend([NextPageTemplate("landscape"), PageBreak()])
        land_sub = f"{_safe_xml(nome_obra)} • {_safe_xml(sistema_txt)} {tensao_v}V • QDC {quadro_din} módulos DIN"
        if cliente_clean:
            land_sub += f" • Cliente: {_safe_xml(cliente_clean)}"
        land_header = Table([[_make_logo_flowable(logo_path, box_w=46 * mm, box_h=14 * mm), [Paragraph("ANEXO — DIAGRAMA ESQUEMÁTICO DO QDC", st["title"]), Paragraph(land_sub, st["subtitle"])]]], colWidths=[50 * mm, LAND_CONTENT_W - 50 * mm])
        land_header.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
        story.extend([
            land_header,
            HRFlowable(width="100%", thickness=1.5, color=C_BLUE_600, spaceBefore=0, spaceAfter=8),
            _build_qdc_drawing(circuitos, pg, draw_width=float(LAND_CONTENT_W), max_height=float(LAND_H - MARGIN_TOP - MARGIN_BOTTOM) - 52.0),
            Spacer(1, 6),
            Paragraph(f"Disjuntor geral: {dj_p}P {dj_a}A Curva {dj_curva} • Alimentador: Fase {cabo_ent} mm² / PE {cabo_ent_pe} mm² • {mod_ocup} módulos ocupados, {mod_liv} livres (reserva técnica mínima: {mod_res} módulos).", st["small"]),
        ])

    doc.build(story, canvasmaker=_make_canvas_cls(nome_obra, gerado_em))
    return buffer.getvalue()
