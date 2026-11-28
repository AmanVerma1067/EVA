#!/usr/bin/env python3
"""Extract PDF assets and render crisp analytical diagrams and charts for EVA Major I Presentation."""

import os
import pymupdf as fitz
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patches as patches
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch
import numpy as np
from PIL import Image

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PDF_PATH = os.path.join(BASE_DIR, "Major I Report.pdf")
ASSETS_DIR = os.path.join(BASE_DIR, "assets")
os.makedirs(ASSETS_DIR, exist_ok=True)

# Palette
NAVY = "#1B365D"
DARK_NAVY = "#0F172A"
TEAL = "#0D9488"
TEAL_LIGHT = "#CCFBF1"
TEAL_BG = "#F0FDFA"
CRIMSON = "#DC2626"
CRIMSON_BG = "#FEF2F2"
AMBER = "#D97706"
AMBER_BG = "#FFFBEB"
SLATE = "#334155"
MUTED = "#64748B"
BORDER = "#CBD5E1"
BG_SOFT = "#F8FAFC"
BLUE_LIGHT = "#EFF6FF"
BLUE_BORDER = "#3B82F6"
PURPLE = "#7C3AED"
PURPLE_BG = "#F5F3FF"

plt.rcParams["font.sans-serif"] = ["Carlito", "DejaVu Sans", "Arial"]
plt.rcParams["axes.edgecolor"] = BORDER
plt.rcParams["axes.linewidth"] = 0.8


def extract_pdf_assets():
    doc = fitz.open(PDF_PATH)

    # 1. Extract JIIT Logo from Page 1 (0-indexed 0)
    p0 = doc[0]
    imgs_p0 = p0.get_images(full=True)
    if imgs_p0:
        xref = imgs_p0[0][0]
        img_dict = doc.extract_image(xref)
        raw_logo_path = os.path.join(ASSETS_DIR, "jiit_logo_raw." + img_dict["ext"])
        with open(raw_logo_path, "wb") as f:
            f.write(img_dict["image"])
        # Convert to clean PNG with trimmed white padding
        im = Image.open(raw_logo_path).convert("RGBA")
        # Crop white border tightly with 8px margin
        bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
        diff = np.abs(np.array(im)[:, :, :3].astype(int) - 255).sum(axis=2)
        ys, xs = np.where(diff > 20)
        if len(xs) > 0 and len(ys) > 0:
            pad = 10
            box = (max(0, xs.min() - pad), max(0, ys.min() - pad),
                   min(im.width, xs.max() + pad), min(im.height, ys.max() + pad))
            im = im.crop(box)
        im.save(os.path.join(ASSETS_DIR, "jiit_logo.png"))

    # 2. Crop / Extract Figures 1.1, 3.2, 3.3, 3.4, 3.5, 3.6 from PDF at 300 DPI
    def save_image_xref(page_idx, img_idx, out_name):
        page = doc[page_idx]
        imgs = page.get_images(full=True)
        xref = imgs[img_idx][0]
        info = doc.extract_image(xref)
        out_path = os.path.join(ASSETS_DIR, out_name)
        with open(out_path, "wb") as f:
            f.write(info["image"])

    def crop_rect_300dpi(page_idx, rect, out_name):
        page = doc[page_idx]
        pix = page.get_pixmap(dpi=300, clip=rect)
        pix.save(os.path.join(ASSETS_DIR, out_name))

    # Figure 1.1 (Page 21 -> idx 20)
    save_image_xref(20, 0, "fig_1_1_raw.png")
    # Figure 3.2 (Page 28 -> idx 27)
    save_image_xref(27, 0, "fig_3_2_raw.png")
    # Figure 3.3 (Page 29 -> idx 28)
    save_image_xref(28, 0, "fig_3_3_raw.png")
    # Figure 3.4 (Page 30 -> idx 29)
    save_image_xref(29, 0, "fig_3_4_raw.png")
    # Figure 3.5 (Page 31 -> idx 30, img 0)
    save_image_xref(30, 0, "fig_3_5.png")
    # Figure 3.6 (Page 31 -> idx 30, img 1)
    save_image_xref(30, 1, "fig_3_6.png")

    # Also render clean 300-DPI PDF crop of Fig 1.1 just in case
    r11 = doc[20].get_image_rects(doc[20].get_images(full=True)[0][0])[0]
    crop_rect_300dpi(20, r11, "fig_1_1_crop300.png")
    doc.close()
    print("Extracted PDF assets.")


def draw_box(ax, x, y, w, h, title, body="", fc="#FFFFFF", ec=NAVY, lw=1.6,
             title_color=NAVY, body_color=SLATE, title_fs=9.5, body_fs=7.8,
             radius=0.015, badge=None, badge_fc=TEAL):
    box = FancyBboxPatch(
        (x, y), w, h,
        boxstyle=f"round,pad=0.004,rounding_size={radius}",
        facecolor=fc, edgecolor=ec, linewidth=lw, zorder=2
    )
    ax.add_patch(box)
    if badge:
        bw = min(w * 0.42, 0.14)
        bh = 0.032
        bpatch = FancyBboxPatch(
            (x + w - bw - 0.008, y + h - bh - 0.006), bw, bh,
            boxstyle="round,pad=0.002,rounding_size=0.008",
            facecolor=badge_fc, edgecolor="none", zorder=4
        )
        ax.add_patch(bpatch)
        ax.text(x + w - bw / 2 - 0.008, y + h - bh / 2 - 0.006, badge,
                ha="center", va="center", fontsize=6.5, fontweight="bold",
                color="white", zorder=5)

    if body:
        ax.text(x + w / 2, y + h * 0.70, title, ha="center", va="center",
                fontsize=title_fs, fontweight="bold", color=title_color, zorder=3)
        ax.text(x + w / 2, y + h * 0.30, body, ha="center", va="center",
                fontsize=body_fs, color=body_color, linespacing=1.25, zorder=3)
    else:
        ax.text(x + w / 2, y + h / 2, title, ha="center", va="center",
                fontsize=title_fs, fontweight="bold", color=title_color,
                linespacing=1.2, zorder=3)


def draw_arrow(ax, x1, y1, x2, y2, color=SLATE, lw=1.5, label="", lx=0, ly=0, lcolor=None):
    arr = FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>", mutation_scale=12,
                          color=color, linewidth=lw, zorder=3)
    ax.add_patch(arr)
    if label:
        ax.text((x1 + x2) / 2 + lx, (y1 + y2) / 2 + ly, label,
                ha="center", va="center", fontsize=7.2, fontweight="bold",
                color=lcolor or color,
                bbox=dict(boxstyle="round,pad=0.18", facecolor="white", edgecolor="none", alpha=0.9),
                zorder=5)


def render_fig_1_1_wbs():
    """Crisp Widescreen WBS across Phases 0-22 (ordered Milestones 1->2->3->4, highlighting Milestone 4)."""
    fig, ax = plt.subplots(figsize=(12.2, 3.6), dpi=300)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    fig.patch.set_facecolor("white")

    milestones = [
        ("Milestone 1: Foundations", "Phases 0–5 (Weeks 1–6)", "#EFF6FF", "#3B82F6", NAVY, False, [
            "Phase 0–1: PRD, Threat Model, Env & Zod",
            "Phase 2: ToolRouter & 4-Tier PolicyEngine",
            "Phase 3: Device Pairing & HMAC-SHA256 Auth",
            "Phase 4: Native Push-to-Talk Voice (Clang)",
            "Phase 5: Desktop Control & TCC Fallback",
        ]),
        ("Milestone 2: Orchestration", "Phases 6–12 (Weeks 7–12)", "#F5F3FF", "#7C3AED", "#4C1D95", False, [
            "Phase 6: Claude Code Headless Runner",
            "Phase 7: ReAct AgentBrain Multi-Step Loop",
            "Phase 8: SpeechNormalizer & MemoryStore",
            "Phase 9: Screen Capture & Apple Vision OCR",
            "Phase 10–12: Browser, Git/Dev & Security",
        ]),
        ("Milestone 3: Distribution", "Phases 13–17 (Weeks 13–16)", "#FFFBEB", "#D97706", "#92400E", False, [
            "Phase 13: 12 Capability Permission Gates",
            "Phase 14: Multi-Model Dynamic AIRouter",
            "Phase 15: EvaDoctor 11-Point Diagnostics",
            "Phase 16: Global bin/eva CLI Family",
            "Phase 17: Packaging, SHA-256 & SBOM (Mid-Term)",
        ]),
        ("Milestone 4: Post-Mid-Viva", "Phases 18–22 (Weeks 17–33)", "#F0FDFA", TEAL, TEAL, True, [
            "Phase 18: Aware AST Context Engine (-96.3%)",
            "Phase 19: Ponytail 7-Step YAGNI & Auditor",
            "Phase 20: Self-Healing Refactor & Rollback",
            "Phase 21: RFC 6455 Biometric Mobile Gateway",
            "Phase 22: Offline Ollama & Capstone Benchmarks",
        ]),
    ]

    xs = [0.01, 0.258, 0.506, 0.754]
    w = 0.236
    for i, (title, sub, fc, ec, tc, highlight, items) in enumerate(milestones):
        x = xs[i]
        lw = 2.6 if highlight else 1.5
        container = FancyBboxPatch(
            (x, 0.04), w, 0.90,
            boxstyle="round,pad=0.005,rounding_size=0.018",
            facecolor=fc, edgecolor=ec, linewidth=lw, zorder=1
        )
        ax.add_patch(container)
        # Header pill
        hdr = FancyBboxPatch(
            (x + 0.008, 0.80), w - 0.016, 0.12,
            boxstyle="round,pad=0.003,rounding_size=0.012",
            facecolor=ec, edgecolor="none", zorder=2
        )
        ax.add_patch(hdr)
        ax.text(x + w / 2, 0.875, title, ha="center", va="center",
                fontsize=9.2, fontweight="bold", color="white", zorder=3)
        ax.text(x + w / 2, 0.822, sub, ha="center", va="center",
                fontsize=7.6, color="#F8FAFC", zorder=3)

        if highlight:
            ax.text(x + w / 2, 0.968, "POST-MID-VIVA EXPANSION (+8 TOOLS, +6 SUITES)",
                    ha="center", va="center", fontsize=7.6, fontweight="bold", color=TEAL)

        # Phase cards inside
        y_top = 0.655
        step_h = 0.122
        gap = 0.022
        for j, item in enumerate(items):
            yy = y_top - j * (step_h + gap)
            box = FancyBboxPatch(
                (x + 0.012, yy), w - 0.024, step_h,
                boxstyle="round,pad=0.002,rounding_size=0.01",
                facecolor="white", edgecolor=ec if highlight else BORDER,
                linewidth=1.1 if highlight else 0.9, zorder=2
            )
            ax.add_patch(box)
            ax.text(x + w / 2, yy + step_h / 2, item, ha="center", va="center",
                    fontsize=7.25, fontweight="bold" if highlight else "normal",
                    color=DARK_NAVY, zorder=3)

        if i < 3:
            draw_arrow(ax, x + w + 0.002, 0.50, xs[i + 1] - 0.002, 0.50,
                       color=TEAL if i == 2 else SLATE, lw=2.0)

    plt.tight_layout(pad=0.15)
    plt.savefig(os.path.join(ASSETS_DIR, "fig_1_1.png"), dpi=300, facecolor="white")
    plt.close()


def render_fig_3_1_topology():
    """Re-render Figure 3.1 (ASCII in PDF) as crisp 6-layer architectural diagram."""
    fig, ax = plt.subplots(figsize=(6.4, 5.4), dpi=300)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    fig.patch.set_facecolor("white")

    layers = [
        ("1. MULTI-MODAL INPUT INTERFACES",
         "Native Push-to-Talk (Apple Speech / Clang)  |  Terminal CLI (eva ask / shell)  |  Mobile (/ws :8765)",
         BLUE_LIGHT, BLUE_BORDER, NAVY, None),
        ("2. ORCHESTRATION & PLANNING ENGINE",
         "SpeechNormalizer (0.008ms)  →  IntentResolver (100% F1)  →  ASTSymbolParser  →  AgentBrain",
         TEAL_BG, TEAL, TEAL, "PH 18"),
        ("3. PRAGMATIC GOVERNANCE & YAGNI LADDER",
         "YagniDecisionLadder (7-Step, 4 Modes)  →  CodeReviewAuditor (Score ≥ 75, 0 Secrets)",
         TEAL_BG, TEAL, TEAL, "PH 19"),
        ("4. DETERMINISTIC SECURITY & POLICY CORE",
         "PolicyEngine (4 Tiers) -> CapabilityPermissions (12 Gates) -> AuditLogger (SHA-256) <-> Biometric FaceID",
         CRIMSON_BG, CRIMSON, "#991B1B", "PH 21"),
        ("5. TOOL ROUTER & EXECUTION SUBSYSTEMS",
         "36 Tools: Desktop (Window/Key/Mouse/Vision)  |  Dev (VSCode/Git)  |  SelfHealingLoop & DiffEngine",
         AMBER_BG, AMBER, "#92400E", "PH 20"),
        ("6. INFERENCE & MODEL ROUTING LAYER",
         "AIRouter (ONLINE → DEGRADED → OFFLINE)  |  Cloud: Claude 3.5 / GPT-4o  |  Local: Ollama DeepSeek/Llama 3",
         PURPLE_BG, PURPLE, "#4C1D95", "PH 22"),
    ]

    h = 0.125
    gap = 0.040
    y0 = 0.855
    for idx, (title, body, fc, ec, tc, badge) in enumerate(layers):
        y = y0 - idx * (h + gap)
        draw_box(ax, 0.02, y, 0.96, h, title, body, fc=fc, ec=ec, lw=1.7,
                 title_color=tc, body_color=DARK_NAVY, title_fs=9.0, body_fs=7.3,
                 radius=0.016, badge=badge, badge_fc=ec)
        if idx < 5:
            draw_arrow(ax, 0.50, y - 0.003, 0.50, y - gap + 0.003, color=SLATE, lw=1.6)

    plt.tight_layout(pad=0.1)
    plt.savefig(os.path.join(ASSETS_DIR, "fig_3_1.png"), dpi=300, facecolor="white")
    plt.close()


def render_fig_3_2_pipeline():
    """Re-render Figure 3.2 (overly vertical in PDF) as clean, crisp widescreen execution pipeline."""
    fig, ax = plt.subplots(figsize=(6.4, 5.4), dpi=300)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    fig.patch.set_facecolor("white")

    # Zone 1: Inputs (top)
    z1 = FancyBboxPatch((0.02, 0.83), 0.96, 0.15, boxstyle="round,pad=0.004,rounding_size=0.015",
                        facecolor=BLUE_LIGHT, edgecolor=BLUE_BORDER, linewidth=1.2, linestyle="--")
    ax.add_patch(z1)
    ax.text(0.04, 0.958, "INPUT MODALITIES", fontsize=7.5, fontweight="bold", color=NAVY)
    draw_box(ax, 0.04, 0.848, 0.28, 0.092, "Mobile Client", "RFC 6455 /ws :8765", fc="white", ec=BLUE_BORDER, title_fs=8.2, body_fs=7.0)
    draw_box(ax, 0.36, 0.848, 0.28, 0.092, "Native Audio PTT", "Apple Speech / Clang", fc="white", ec=BLUE_BORDER, title_fs=8.2, body_fs=7.0)
    draw_box(ax, 0.68, 0.848, 0.28, 0.092, "Terminal Shell", "eva ask / eva shell", fc="white", ec=BLUE_BORDER, title_fs=8.2, body_fs=7.0)

    # Zone 2: Orchestration Pipeline
    z2 = FancyBboxPatch((0.02, 0.58), 0.96, 0.20, boxstyle="round,pad=0.004,rounding_size=0.015",
                        facecolor=TEAL_BG, edgecolor=TEAL, linewidth=1.4)
    ax.add_patch(z2)
    ax.text(0.04, 0.758, "ORCHESTRATION & CONTEXT PIPELINE", fontsize=7.5, fontweight="bold", color=TEAL)
    steps = [
        ("1. SpeechNormalizer", "Strip fillers\n(0.008 ms)"),
        ("2. IntentResolver", "Non-literal target\n(0.018 ms, F1=1.0)"),
        ("3. ASTSymbolParser", "ts.createSourceFile\n(-76% to -96% tok)"),
        ("4. AgentBrain", "Bounded ReAct\n(max 50 steps)"),
    ]
    for i, (t, b) in enumerate(steps):
        xx = 0.035 + i * 0.238
        draw_box(ax, xx, 0.60, 0.215, 0.135, t, b, fc="white", ec=TEAL, title_fs=7.8, body_fs=6.9)
        if i < 3:
            draw_arrow(ax, xx + 0.217, 0.668, xx + 0.236, 0.668, color=TEAL, lw=1.5)

    draw_arrow(ax, 0.50, 0.83, 0.50, 0.785, color=SLATE, lw=1.6)

    # Zone 3: Pragmatic & Security Governance
    z3 = FancyBboxPatch((0.02, 0.27), 0.96, 0.26, boxstyle="round,pad=0.004,rounding_size=0.015",
                        facecolor=AMBER_BG, edgecolor=AMBER, linewidth=1.4)
    ax.add_patch(z3)
    ax.text(0.20, 0.508, "PRAGMATIC & ZERO-TRUST SECURITY GOVERNANCE", fontsize=7.5, fontweight="bold", color="#92400E")

    draw_box(ax, 0.04, 0.365, 0.22, 0.12, "Ponytail YAGNI", "7-Step Gate\nReject Bloat", fc="white", ec=AMBER, title_fs=8.0, body_fs=7.0)
    draw_box(ax, 0.31, 0.365, 0.26, 0.12, "PolicyEngine", "4 Tiers: READ/NORMAL\nSENSITIVE / CRITICAL", fc="white", ec=CRIMSON, title_color=CRIMSON, title_fs=8.0, body_fs=6.9)
    draw_box(ax, 0.64, 0.405, 0.32, 0.088, "CapabilityPermissions", "12 Fine-Grained Gates", fc="white", ec=NAVY, title_fs=7.8, body_fs=6.8)
    draw_box(ax, 0.64, 0.290, 0.32, 0.095, "Biometric Gate / AuditLog", "FaceID (:8765) + SHA-256 Chain", fc=CRIMSON_BG, ec=CRIMSON, title_color="#991B1B", title_fs=7.6, body_fs=6.7)
    draw_box(ax, 0.04, 0.285, 0.22, 0.06, "ABORT (Speculative)", "", fc="#FEE2E2", ec=CRIMSON, title_color=CRIMSON, title_fs=7.2)

    draw_arrow(ax, 0.15, 0.58, 0.15, 0.49, color=SLATE, lw=1.6)
    draw_arrow(ax, 0.15, 0.365, 0.15, 0.348, color=CRIMSON, lw=1.3)
    draw_arrow(ax, 0.26, 0.425, 0.308, 0.425, color=TEAL, lw=1.5, label="OK", ly=0.02)
    draw_arrow(ax, 0.57, 0.448, 0.638, 0.448, color=NAVY, lw=1.4)
    draw_arrow(ax, 0.57, 0.385, 0.638, 0.34, color=CRIMSON, lw=1.4, label="SENS", ly=0.018)

    # Zone 4: Execution & Inference Engines
    z4 = FancyBboxPatch((0.02, 0.02), 0.96, 0.20, boxstyle="round,pad=0.004,rounding_size=0.015",
                        facecolor=BG_SOFT, edgecolor=NAVY, linewidth=1.4)
    ax.add_patch(z4)
    ax.text(0.04, 0.198, "EXECUTION & HYBRID INFERENCE LAYER (ToolRouter: 36 Tools)", fontsize=7.5, fontweight="bold", color=NAVY)
    execs = [
        ("SelfHealingLoop", "DiffEngine +\nVitest Rollback"),
        ("POSIX Subsystems", "Window / Key /\nVision OCR"),
        ("LocalInference", "Ollama (:11434)\nDeepSeek / Llama3"),
        ("Cloud Providers", "Claude 3.5 /\nGPT-4o (Amortized)"),
    ]
    for i, (t, b) in enumerate(execs):
        xx = 0.035 + i * 0.238
        draw_box(ax, xx, 0.038, 0.215, 0.135, t, b, fc="white", ec=NAVY, title_fs=7.8, body_fs=6.9)

    draw_arrow(ax, 0.44, 0.365, 0.44, 0.225, color=TEAL, lw=1.7, label="ALLOW", lx=-0.045)
    draw_arrow(ax, 0.80, 0.290, 0.72, 0.225, color=NAVY, lw=1.7, label="SIGNED", lx=0.055)

    plt.tight_layout(pad=0.1)
    plt.savefig(os.path.join(ASSETS_DIR, "fig_3_2.png"), dpi=300, facecolor="white")
    plt.close()


def render_fig_3_3_context():
    """Re-render Figure 3.3 (AST Context Engine, Phase 18) crisply for Slide 7 left 55%."""
    fig, ax = plt.subplots(figsize=(6.8, 5.1), dpi=300)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    fig.patch.set_facecolor("white")

    draw_box(ax, 0.27, 0.85, 0.46, 0.11, "Target Source Code (100% Raw Tokens)",
             "e.g., AgentBrain.ts: 72,028 chars / 18,007 tokens",
             fc=BLUE_LIGHT, ec=NAVY, title_fs=9.5, body_fs=7.8)

    # Two parallel parsers
    draw_box(ax, 0.04, 0.62, 0.42, 0.13, "ASTSymbolParser.ts",
             "TypeScript Compiler API: ts.createSourceFile()\nZero C++ / Tree-sitter binary overhead",
             fc=TEAL_BG, ec=TEAL, title_color=TEAL, title_fs=9.2, body_fs=7.5)
    draw_box(ax, 0.54, 0.62, 0.42, 0.13, "ContextPruner.ts",
             "Strips license headers, verbose JSDoc blocks,\nblank lines & builds git diff slices",
             fc=AMBER_BG, ec=AMBER, title_color="#92400E", title_fs=9.2, body_fs=7.5)

    draw_arrow(ax, 0.38, 0.85, 0.25, 0.755, color=NAVY, lw=1.6)
    draw_arrow(ax, 0.62, 0.85, 0.75, 0.755, color=NAVY, lw=1.6)

    # Outputs of parsers
    draw_box(ax, 0.03, 0.42, 0.29, 0.13, "Structural Outline",
             "Signatures & types only\n(3.7%–23.7% tokens)",
             fc="white", ec=TEAL, title_fs=8.5, body_fs=7.3)
    draw_box(ax, 0.35, 0.42, 0.30, 0.13, "Targeted Method Slice",
             "Full target body +\nstubbed inactive methods",
             fc="white", ec=TEAL, title_fs=8.5, body_fs=7.3)
    draw_box(ax, 0.68, 0.42, 0.29, 0.13, "Compacted Source",
             "Boilerplate removed\n(-25.8% to -40% tokens)",
             fc="white", ec=AMBER, title_fs=8.5, body_fs=7.3)

    draw_arrow(ax, 0.20, 0.62, 0.17, 0.555, color=TEAL, lw=1.5)
    draw_arrow(ax, 0.32, 0.62, 0.48, 0.555, color=TEAL, lw=1.5)
    draw_arrow(ax, 0.75, 0.62, 0.82, 0.555, color=AMBER, lw=1.5)

    # High-signal slicer -> LLM
    draw_box(ax, 0.16, 0.23, 0.68, 0.115, "High-Signal Prompt Context (Up to 96.3% Token Cut)",
             "Dispatched to AgentBrain / Cloud or Local Ollama Reasoning Engine",
             fc=TEAL_LIGHT, ec=TEAL, lw=2.0, title_color=DARK_NAVY, title_fs=9.2, body_fs=7.8)

    draw_arrow(ax, 0.17, 0.42, 0.32, 0.35, color=TEAL, lw=1.5)
    draw_arrow(ax, 0.50, 0.42, 0.50, 0.35, color=TEAL, lw=1.5)
    draw_arrow(ax, 0.82, 0.42, 0.68, 0.35, color=AMBER, lw=1.5)

    # Bottom: TokenBudgetRadar + visual terminal gauge
    draw_box(ax, 0.04, 0.03, 0.52, 0.13, "TokenBudgetRadar.ts",
             "Logs ~/.eva/context/budget.json · Tracks Claude\nrate limits & Sonnet/Haiku/GPT-4o cost ($)",
             fc=BG_SOFT, ec=NAVY, title_fs=9.0, body_fs=7.4)
    draw_box(ax, 0.60, 0.03, 0.36, 0.13, "", "",
             fc=DARK_NAVY, ec=NAVY, title_color="#5EEAD4", body_color="white",
             title_fs=8.8, body_fs=7.6)
    ax.text(0.78, 0.130, "Terminal Quota Gauge (eva tokens)", ha="center", va="center",
            fontsize=8.3, fontweight="bold", color="#5EEAD4", zorder=4)
    # Track bar + fill bar
    track = FancyBboxPatch((0.625, 0.052), 0.21, 0.036, boxstyle="round,pad=0.002,rounding_size=0.006",
                           facecolor="#1E293B", edgecolor="#475569", linewidth=0.8, zorder=4)
    fill = FancyBboxPatch((0.627, 0.054), 0.206 * 0.742, 0.032, boxstyle="round,pad=0.001,rounding_size=0.005",
                          facecolor=TEAL, edgecolor="none", zorder=5)
    ax.add_patch(track)
    ax.add_patch(fill)
    ax.text(0.895, 0.070, "74.2% OK", ha="center", va="center",
            fontsize=8.0, fontweight="bold", color="white", zorder=5)

    draw_arrow(ax, 0.38, 0.23, 0.30, 0.165, color=NAVY, lw=1.6)
    draw_arrow(ax, 0.56, 0.095, 0.598, 0.095, color=TEAL, lw=1.6)

    plt.tight_layout(pad=0.1)
    plt.savefig(os.path.join(ASSETS_DIR, "fig_3_3.png"), dpi=300, facecolor="white")
    plt.close()


def render_fig_3_4_yagni():
    """Re-render Figure 3.4 (very tall vertical in PDF) as crisp 2-column 7-step YAGNI flowchart."""
    fig, ax = plt.subplots(figsize=(6.9, 5.2), dpi=300)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    fig.patch.set_facecolor("white")

    # Left column: Steps 1 -> 4
    # Right column: Steps 5 -> 7 -> CodeReviewAuditor
    draw_box(ax, 0.02, 0.86, 0.44, 0.11, "Incoming Feature / Refactor Goal",
             "Mode Check: ultra (0.5x) | full (1.0x) | lite (1.5x) | off",
             fc=BLUE_LIGHT, ec=NAVY, title_fs=8.8, body_fs=7.2)

    left_steps = [
        ("Step 1: Strictly Necessary?", "Reject speculative / 'just in case'", "REJECT (LOC = 0)", CRIMSON_BG, CRIMSON),
        ("Step 2: Exists in Codebase?", "Scan workspace helpers & utils", "REUSE (≤ 10 LOC)", TEAL_BG, TEAL),
        ("Step 3: Node.js Stdlib?", "node:crypto, node:fs, os, fetch", "STDLIB (≤ 25 LOC)", TEAL_BG, TEAL),
        ("Step 4: Native OS CLI?", "git, screencapture, pmset, open", "PLATFORM (≤ 15 LOC)", TEAL_BG, TEAL),
    ]
    y_starts = [0.66, 0.46, 0.26, 0.06]
    for i, (q, sub, act, afc, aec) in enumerate(left_steps):
        yy = y_starts[i]
        draw_box(ax, 0.02, yy, 0.25, 0.12, q, sub, fc="white", ec=NAVY, title_fs=8.0, body_fs=6.8)
        draw_box(ax, 0.31, yy + 0.01, 0.16, 0.10, act, "", fc=afc, ec=aec, title_color=aec, title_fs=7.3)
        draw_arrow(ax, 0.27, yy + 0.06, 0.308, yy + 0.06, color=aec, lw=1.4,
                   label="No" if i == 0 else "Yes", ly=0.024)
        if i == 0:
            draw_arrow(ax, 0.145, 0.86, 0.145, 0.785, color=NAVY, lw=1.5)
        if i < 3:
            draw_arrow(ax, 0.145, yy, 0.145, y_starts[i + 1] + 0.123, color=SLATE, lw=1.4,
                       label="Yes" if i == 0 else "No", lx=-0.032)

    # Connector from Step 4 (No) -> Step 5 (top right)
    ax.plot([0.145, 0.145, 0.505, 0.505, 0.54], [0.06, 0.02, 0.02, 0.88, 0.88],
            color=SLATE, lw=1.5, zorder=2)
    draw_arrow(ax, 0.52, 0.88, 0.54, 0.88, color=SLATE, lw=1.5)
    ax.text(0.32, 0.028, "Not Solvable via OS CLI →", ha="center", va="center",
            fontsize=6.8, fontweight="bold", color=SLATE,
            bbox=dict(boxstyle="round,pad=0.15", facecolor="white", edgecolor="none"))

    # Right column: Step 5, Step 6, Step 7, Auditor
    draw_box(ax, 0.54, 0.80, 0.24, 0.13, "Step 5: Package Check", "In package.json?", fc="white", ec=NAVY, title_fs=8.0, body_fs=7.0)
    draw_box(ax, 0.82, 0.87, 0.16, 0.08, "REJECT New Pkg", "(Full / Ultra Mode)", fc=CRIMSON_BG, ec=CRIMSON, title_color=CRIMSON, title_fs=7.0, body_fs=6.3)
    draw_box(ax, 0.82, 0.77, 0.16, 0.08, "REUSE Installed", "(Budget ≤ 30 LOC)", fc=TEAL_BG, ec=TEAL, title_color=TEAL, title_fs=7.0, body_fs=6.3)
    draw_arrow(ax, 0.78, 0.89, 0.818, 0.905, color=CRIMSON, lw=1.3)
    draw_arrow(ax, 0.78, 0.83, 0.818, 0.815, color=TEAL, lw=1.3)

    draw_box(ax, 0.54, 0.56, 0.24, 0.13, "Step 6: Pure Transform?", "Format / filter / slugify?", fc="white", ec=NAVY, title_fs=8.0, body_fs=7.0)
    draw_box(ax, 0.82, 0.57, 0.16, 0.11, "ONE-LINER", "Pure helper\n(< 15 LOC)", fc=TEAL_BG, ec=TEAL, title_color=TEAL, title_fs=7.4, body_fs=6.6)
    draw_arrow(ax, 0.66, 0.80, 0.66, 0.695, color=SLATE, lw=1.4, label="None Needed", lx=-0.055)
    draw_arrow(ax, 0.78, 0.625, 0.818, 0.625, color=TEAL, lw=1.4, label="Yes", ly=0.025)

    draw_box(ax, 0.54, 0.32, 0.44, 0.13, "Step 7: Minimal Typed Implementation",
             "Strictly typed TS within mode-scaled LOC budget (0.5x / 1.0x / 1.5x)",
             fc=BLUE_LIGHT, ec=BLUE_BORDER, title_fs=8.2, body_fs=7.0)
    draw_arrow(ax, 0.66, 0.56, 0.66, 0.455, color=SLATE, lw=1.4, label="Complex", lx=-0.045)

    draw_box(ax, 0.54, 0.07, 0.44, 0.15, "CodeReviewAuditor Static Gate (100-Pt)",
             "Blocks secrets (-40), eval (-40), hollow tests (-15), nesting >5 (-8)\nScore ≥ 75 → APPROVE  |  Score < 75 or CRITICAL → REJECT",
             fc=AMBER_BG, ec=AMBER, lw=1.8, title_color="#92400E", title_fs=8.2, body_fs=6.9)
    draw_arrow(ax, 0.76, 0.32, 0.76, 0.225, color=AMBER, lw=1.6)

    plt.tight_layout(pad=0.1)
    plt.savefig(os.path.join(ASSETS_DIR, "fig_3_4.png"), dpi=300, facecolor="white")
    plt.close()


def render_chart_a_tokens():
    """Chart A (Slide 20): Clustered Bar Chart — Raw Tokens vs. AST Pruned Tokens (Log scale + exact labels)."""
    files = [
        "AgentBrain.ts",
        "ClaudeCodeTool.ts",
        "TokenBudgetRadar.ts",
        "PlatformGuard.ts",
        "In-Memory Compactor\n(3 Files)",
    ]
    raw = [18007, 3553, 2708, 1714, 520]
    pruned = [662, 488, 512, 406, 386]
    cuts = ["-96.3%", "-86.3%", "-81.1%", "-76.3%", "-25.8%"]

    y = np.arange(len(files))
    h = 0.34

    fig, ax = plt.subplots(figsize=(7.0, 4.4), dpi=300)
    fig.patch.set_facecolor("white")
    ax.set_facecolor("#FAFCFF")

    bars_raw = ax.barh(y - h / 2, raw, height=h, color=NAVY, label="Raw Uncompressed Tokens", zorder=3)
    bars_pruned = ax.barh(y + h / 2, pruned, height=h, color=TEAL, label="AST / Pruned Tokens (Phase 18)", zorder=3)

    ax.set_xscale("log")
    ax.set_xlim(100, 95000)
    ax.set_yticks(y)
    ax.set_yticklabels(files, fontsize=9.5, fontweight="bold", color=DARK_NAVY)
    ax.invert_yaxis()
    ax.set_xlabel("Token Count (Logarithmic Scale)", fontsize=9.5, fontweight="bold", color=SLATE)
    ax.set_title("AST Symbol Slicing & Compaction Token Reduction", fontsize=11.5, fontweight="bold", color=NAVY, pad=10)
    ax.grid(axis="x", linestyle="--", alpha=0.45, color=BORDER, zorder=0)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)

    for i, (r, p, c) in enumerate(zip(raw, pruned, cuts)):
        ax.text(r * 1.12, y[i] - h / 2, f"{r:,}", va="center", ha="left",
                fontsize=8.5, fontweight="bold", color=NAVY)
        ax.text(p * 1.12, y[i] + h / 2, f"{p:,}  ({c})", va="center", ha="left",
                fontsize=8.5, fontweight="bold", color=TEAL)

    ax.legend(loc="lower right", frameon=True, facecolor="white", edgecolor=BORDER, fontsize=8.8)
    plt.tight_layout(pad=0.35)
    plt.savefig(os.path.join(ASSETS_DIR, "chart_a_tokens.png"), dpi=300, facecolor="white")
    plt.close()


def render_chart_b_latency():
    """Chart B (Slide 21): Two-panel Latency Chart."""
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(6.8, 3.8), dpi=300,
                                   gridspec_kw={"width_ratios": [1.0, 1.35]})
    fig.patch.set_facecolor("white")

    # Left panel: Log-scale Cloud vs EVA
    ax1.set_facecolor("#FAFCFF")
    labels = ["Cloud Agent\nBaseline", "EVA Local\nPipeline (P50)"]
    vals = [850.0, 1.17]
    colors = [CRIMSON, TEAL]
    bars = ax1.bar(labels, vals, width=0.52, color=colors, zorder=3)
    ax1.set_yscale("log")
    ax1.set_ylim(0.3, 3500)
    ax1.set_ylabel("Latency (ms, Log Scale)", fontsize=8.8, fontweight="bold", color=SLATE)
    ax1.set_title("End-to-End Median (P50)", fontsize=10.0, fontweight="bold", color=NAVY, pad=8)
    ax1.grid(axis="y", linestyle="--", alpha=0.45, color=BORDER, zorder=0)
    ax1.spines["top"].set_visible(False)
    ax1.spines["right"].set_visible(False)
    ax1.tick_params(axis="x", labelsize=8.5)

    ax1.text(0, 850 * 1.25, "850.0 ms", ha="center", va="bottom", fontsize=9.0, fontweight="bold", color=CRIMSON)
    ax1.text(1, 1.17 * 1.30, "1.17 ms\n(98.2% faster)", ha="center", va="bottom", fontsize=8.5, fontweight="bold", color=TEAL)

    # Right panel: 4-stage pipeline breakdown
    ax2.set_facecolor("#FAFCFF")
    stages = ["1. Speech Norm", "2. Intent Resolve", "3. Policy Gate", "4. Local TTFT"]
    lat = [0.008, 0.018, 0.005, 1.100]
    st_colors = ["#3B82F6", TEAL, AMBER, NAVY]
    y = np.arange(len(stages))
    ax2.barh(y, lat, height=0.55, color=st_colors, zorder=3)
    ax2.set_xlim(0, 1.48)
    ax2.set_yticks(y)
    ax2.set_yticklabels(stages, fontsize=8.5, fontweight="bold", color=DARK_NAVY)
    ax2.invert_yaxis()
    ax2.set_xlabel("Mean Stage Latency (ms)", fontsize=8.8, fontweight="bold", color=SLATE)
    ax2.set_title("4-Stage Latency Decomposition", fontsize=10.0, fontweight="bold", color=NAVY, pad=8)
    ax2.grid(axis="x", linestyle="--", alpha=0.45, color=BORDER, zorder=0)
    ax2.spines["top"].set_visible(False)
    ax2.spines["right"].set_visible(False)

    shares = ["0.68%", "1.54%", "0.43%", "97.35%"]
    for i, (v, sh) in enumerate(zip(lat, shares)):
        ax2.text(v + 0.025, y[i], f"{v:.3f} ms ({sh})", va="center", ha="left",
                 fontsize=8.2, fontweight="bold", color=DARK_NAVY)

    plt.tight_layout(pad=0.4)
    plt.savefig(os.path.join(ASSETS_DIR, "chart_b_latency.png"), dpi=300, facecolor="white")
    plt.close()


def render_chart_c_bom():
    """Chart C (Slide 22): Monthly Operating BOM — Commercial SaaS ($285-$435/mo) vs EVA ($0.00/mo)."""
    fig, ax = plt.subplots(figsize=(6.0, 3.0), dpi=300)
    fig.patch.set_facecolor("white")
    ax.set_facecolor("#FAFCFF")

    cats = ["Commercial Cloud\nSaaS Stack", "EVA Private\nDesktop Runtime"]
    # Min components: Reasoning $150, Vector DB $70, Mobile Relay $25, Static Audit $40 -> $285
    # Max reasoning range adds +$150 (up to $300 reasoning -> $435 total)
    x = np.arange(2)
    w = 0.42

    c_reason_min = np.array([150, 0])
    c_reason_var = np.array([150, 0])  # upper bound +$150
    c_vec = np.array([70, 0])
    c_mob = np.array([25, 0])
    c_aud = np.array([40, 0])

    ax.bar(x, c_reason_min, width=w, color=CRIMSON, label="Cloud Reasoning (USD 150-300)", zorder=3)
    ax.bar(x, c_vec, width=w, bottom=c_reason_min, color="#EA580C", label="Vector DB Pinecone (USD 70)", zorder=3)
    ax.bar(x, c_mob, width=w, bottom=c_reason_min + c_vec, color=AMBER, label="Mobile Relay SaaS (USD 25)", zorder=3)
    ax.bar(x, c_aud, width=w, bottom=c_reason_min + c_vec + c_mob, color="#64748B", label="Static Audit SaaS (USD 40)", zorder=3)
    ax.bar(x, c_reason_var, width=w, bottom=c_reason_min + c_vec + c_mob + c_aud,
           color="#FCA5A5", edgecolor=CRIMSON, hatch="//", linewidth=1.0,
           label="Peak Token Variance (+USD 150)", zorder=3)

    # EVA zero-cost marker
    ax.bar([1], [4], width=w, color=TEAL, zorder=3)

    ax.set_ylim(0, 520)
    ax.set_xticks(x)
    ax.set_xticklabels(cats, fontsize=9.2, fontweight="bold", color=DARK_NAVY)
    ax.set_ylabel("Monthly Cost (USD)", fontsize=9.0, fontweight="bold", color=SLATE)
    ax.set_title("Monthly Compute Bill of Materials (BOM)", fontsize=10.5, fontweight="bold", color=NAVY, pad=8)
    ax.grid(axis="y", linestyle="--", alpha=0.45, color=BORDER, zorder=0)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)

    ax.text(0, 445, "$285–$435 / mo", ha="center", va="bottom", fontsize=9.5, fontweight="bold", color=CRIMSON, parse_math=False)
    ax.text(1, 18, "$0.00 / mo\n(100% Savings)", ha="center", va="bottom", fontsize=9.5, fontweight="bold", color=TEAL, parse_math=False)

    leg = ax.legend(loc="upper right", frameon=True, facecolor="white", edgecolor=BORDER, fontsize=7.4)
    for txt in leg.get_texts():
        txt.set_text(txt.get_text().replace("USD ", "$"))
        txt.set_parse_math(False)
    plt.tight_layout(pad=0.3)
    plt.savefig(os.path.join(ASSETS_DIR, "chart_c_bom.png"), dpi=300, facecolor="white")
    plt.close()


if __name__ == "__main__":
    extract_pdf_assets()
    render_fig_1_1_wbs()
    render_fig_3_1_topology()
    render_fig_3_2_pipeline()
    render_fig_3_3_context()
    render_fig_3_4_yagni()
    render_chart_a_tokens()
    render_chart_b_latency()
    render_chart_c_bom()
    print("All assets built successfully in:", ASSETS_DIR)
