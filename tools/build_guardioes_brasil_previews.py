# -*- coding: utf-8 -*-
"""Gera pranchas PNG, GIFs animados em loop real e ativos espelhados dos **Guardiões do Brasil**.

Saida exclusiva de curadoria e aprovacao:
- `previews-pixel-arts/tokibi-guardioes-brasil-arts/` (5 pranchas PNG + 5 GIFs + spritesheets + cenarios + GIFs 16:9);
- `previews/tokibi-guardioes-brasil/assets/` (espelho limpo somente para o preview HTML funcionar via `file://`).

Nunca grava diretamente em `apps/windows/assets/` antes da aprovacao explicita do usuario.
"""

from __future__ import annotations

import math
import os
import shutil
import sys
from typing import Dict, List, Sequence, Tuple

REPO_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS_DIR = os.path.join(REPO_DIR, "tools")
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

from guardioes_brasil_scenes import (  # noqa: E402
    GUARDIAO_SCENE_SPECS,
    PAN_H,
    PAN_W,
    WP_H,
    WP_W,
    render_guardian_panorama_frame,
    render_wallpaper_16x9_scene,
)
from guardioes_brasil_sprites import (  # noqa: E402
    DF_MUTED,
    DF_TEXT,
    DF_VOID,
    EM_LIT,
    EM_MID,
    EM_NEON,
    GD_DARK,
    GD_LIT,
    GD_MID,
    GD_SPEC,
    GUARDIAO_SPECS,
    GUARDIAO_STATES,
    OB_CARD,
    OB_STONE_1,
    OB_STONE_2,
    OB_VOID,
    PALETTE_LEGEND_OBSIDIANA,
    draw_guardian_sprite,
    draw_obsidiana_board,
    draw_obsidiana_panel,
    make_pure_silhouette,
)
from guardioes_pixel_engine import (  # noqa: E402
    PixelDraw,
    PixelImage,
    measure_text_w,
    paste_scaled,
    px_rgba,
    save_fast_gif,
)

ARTS_DIR = os.path.join(REPO_DIR, "previews-pixel-arts", "tokibi-guardioes-brasil-arts")
HTML_ASSETS_DIR = os.path.join(REPO_DIR, "previews", "tokibi-guardioes-brasil", "assets")

WALLPAPER_LAYERS_COPY: Dict[int, Tuple[str, str, str, Tuple[str, ...]]] = {
    0: (
        "Imagem 0 · Tokibi — O Artífice / Núcleo Criador",
        "Oficina de pedra e madeira à noite com forja, lanternas e solda mística",
        "Dispositivos: Núcleo da Forja · Cristal Esmeralda · Grimório Técnico",
        (
            "Camada 1 (Tokibi & Solda): respiração sutil no capuz, olhos dourados e faíscas na solda.",
            "Camada 2 (Forja & Lanternas): fogo quente dançando e 2 lanternas esmeralda em pêndulo.",
            "Camada 3 (Fumaça & Atmosfera): fio fino em S da solda e chaminé subindo até as vigas.",
            "Camada 4 (Cristais & Runas): pulso luminoso nos cristais sobre o barril e pergaminhos.",
        ),
    ),
    1: (
        "Imagem 1 · O Boitatá (Energia & Potência)",
        "Ruínas inundadas da Mata Atlântica sob arcos góticos e lua crescente",
        "Dispositivo: Tokibi Chaveiro 240×240 (pedra/obsidiana) exibindo serpente pixelada",
        (
            "Camada 1 (Serpente): chamas verde-esmeralda da crista/dorso tremulando e micro-movimentos.",
            "Camada 2 (Ambiente): centelhas (wisps) e brasas laranja subindo das escamas na mata.",
            "Camada 3 (Água): ondulação sutil e reflexo verde fatiado em tiras horizontais na água.",
            "Camada 4 (Atmosfera): nevoeiro e vaga-lumes se movendo sob o luar atrás dos arcos.",
        ),
    ),
    2: (
        "Imagem 2 · A Capivara Guardiã (Águas & Foco)",
        "Riacho calmo com vitória-régia, folhas gigantes e lanterna de ferro verde",
        "Dispositivo: Tokibi Gadgets 3.5\" horizontal com barra segmentada verde-ciano",
        (
            "Camada 1 (Capivara): respiração serena, orelha mexendo de leve e olhos fechados zen.",
            "Camada 2 (Dispositivo & Luz): lanterna verde oscilando no topo + barras 3.5\" piscando.",
            "Camada 3 (Efeitos): vaga-lumes e partículas douradas/esmeralda em órbita calma.",
            "Camada 4 (Vegetação): folhas gigantes, vitória-régia e riacho balançando devagar.",
        ),
    ),
    3: (
        "Imagem 3 · O Lobo-Guará (Vigília & Rede)",
        "Balaustrada de pedra em ruínas dominando o Cerrado noturno sob o luar",
        "Dispositivo: Tokibi Totem vertical suspenso por corda mística em balanço pendular",
        (
            "Camada 1 (Lobo-Guará): patas longas pretas firmes, respiração, orelhas e cauda longa.",
            "Camada 2 (Pêndulo/Totem): Tokibi Totem vertical balançando de leve e tela pulsando.",
            "Camada 3 (Cerrado): capim-dourado e vegetação rasteira ondulando no vento noturno.",
            "Camada 4 (Efeitos): partículas douradas e fagulhas esmeralda desprendendo do amuleto.",
        ),
    ),
    4: (
        "Imagem 4 · O Curupira (Proteção & Núcleo)",
        "Floresta tropical profunda com raiz retorcida, sementes douradas e cogumelos",
        "Dispositivos: Tokibi 240×240 na rocha musgosa + Tokibi Totem no galho direito",
        (
            "Camada 1 (Curupira & Chama): cabelo ruivo na brisa, olhos âmbar, manto de samambaia.",
            "Camada 2 (Dispositivos): brilho suave no 240×240 da rocha + pêndulo no Totem direito.",
            "Camada 3 (Flora & Sementes): samambaias balançando e cogumelos/sementes assíncronos.",
            "Camada 4 (Atmosfera): centelhas esmeralda e vaga-lumes subindo rumo à copa sob a lua.",
        ),
    ),
    5: (
        "Imagem 5 · O Artífice e os Guardiões Reunidos",
        "Grande santuário panorâmico reunindo Tokibi e os 4 Guardiões conectados",
        "Ecossistema Completo: Altar Central -> Chaveiro 240×240 + Gadgets 3.5\" + Tokibi Totem",
        (
            "Camada 1 (Núcleo & Chamas): Tokibi central irradia energia para Boitatá e Curupira.",
            "Camada 2 (Dispositivos): telas 240×240, Totem e Gadgets 3.5\" pulsando em sincronia.",
            "Camada 3 (Legião Completa): todos os 5 guardiões respirando em loop e vigília calma.",
            "Camada 4 (Festival de Luz): revoada de vaga-lumes, folhagens e rio espelhado ao luar.",
        ),
    ),
}


def _pack_grid(frames: Sequence[PixelImage], cell_w: int, cell_h: int, cols: int) -> PixelImage:
    """Empacota quadros em grade uniforme mantendo passo pixelado 1:1."""
    rows = max(1, math.ceil(len(frames) / cols))
    sheet = PixelImage(cell_w * cols, cell_h * rows, (0, 0, 0, 0))
    for idx, frm in enumerate(frames):
        col = idx % cols
        row = idx // cols
        sheet.paste(frm, (col * cell_w, row * cell_h))
    return sheet


def _draw_wrapped_px(
    d: PixelDraw,
    x: int,
    y: int,
    text: str,
    fill: Tuple[int, int, int],
    max_w: int,
    scale: int = 1,
    line_h: int = 12,
) -> int:
    """Quebra texto PT-BR por largura exata em pixels garantindo zero estouro em paineis."""
    words = text.split()
    lines: List[str] = []
    cur = ""
    # Agrupa palavras verificando a largura bitmap real antes de quebrar a linha.
    for w_tok in words:
        cand = f"{cur} {w_tok}".strip()
        if not cur or measure_text_w(cand, scale=scale) <= max_w:
            cur = cand
        else:
            lines.append(cur)
            cur = w_tok
    if cur:
        lines.append(cur)
    cur_y = y
    for ln in lines:
        d.text((x, cur_y), ln, fill=fill, scale=scale)
        cur_y += line_h
    return cur_y


# ==============================================================================
# PRANCHA 01: ELENCO COMPLETO, PALETA BRASAO DE OBSIDIANA & TESTE DE SILHUETAS
# ==============================================================================
def build_prancha_01(loop_frames: int = 24) -> Tuple[PixelImage, List[PixelImage]]:
    """Constroi PNG e GIF animado mostrando paleta oficial, 5 Guardioes e silhuetas."""
    w, h, pad = 1600, 770, 22
    canvas, d = draw_obsidiana_board(
        w,
        h,
        "GUARDIÕES DO BRASIL · PRANCHA 01 · ELENCO OFICIAL, PALETA & SILHUETAS",
        "Tokibi (Artífice) + Boitatá + Capivara Guardiã + Lobo-Guará + Curupira · Paleta Brasão de Obsidiana (#0B0E11 / #00B894 / #A3FF7A)",
    )
    inner_w = w - pad * 2

    # 1. Paleta Oficial Brasao de Obsidiana
    draw_obsidiana_panel(canvas, pad, 70, inner_w, 102, accent=GD_MID, fill=OB_CARD, ornate=True)
    d.text((pad + 16, 80), "PALETA OFICIAL · BRASÃO DE OBSIDIANA & ACENTOS DA LEGIÃO (LUZ FIXA SUPERIOR-ESQUERDA)", fill=GD_SPEC, scale=1)
    sw_w = (inner_w - 32 - 7 * 10) // 8
    for idx, (lbl, col, role) in enumerate(PALETTE_LEGEND_OBSIDIANA):
        sx = pad + 16 + idx * (sw_w + 10)
        sy = 104
        d.rectangle([sx, sy, sx + 26, sy + 26], fill=px_rgba(col), outline=px_rgba(GD_DARK))
        d.text((sx + 34, sy + 2), lbl, fill=DF_TEXT, scale=1)
        _draw_wrapped_px(d, sx + 34, sy + 16, role, DF_MUTED, max_w=sw_w - 36, scale=1, line_h=11)

    # 2. Cinco cartoes dos Guardioes (2x palco + 1x compacto + teste de silhueta + dispositivo vinculado)
    top_y = 186
    card_gap = 14
    card_w = (inner_w - card_gap * 4) // 5
    card_h = h - top_y - 20

    gif_base = canvas.copy()
    gd = PixelDraw(gif_base)

    for idx, (gid, gname, groles, gscene, gcol, gdesc) in enumerate(GUARDIAO_SPECS):
        cx = pad + idx * (card_w + card_gap)
        for target_img, td in ((canvas, d), (gif_base, gd)):
            draw_obsidiana_panel(target_img, cx, top_y, card_w, card_h, accent=gcol, fill=OB_CARD, ornate=True)
            title_scale = 2 if measure_text_w(gname, scale=2) <= card_w - 28 else 1
            td.text((cx + 14, top_y + 14), gname, fill=gcol, scale=title_scale)
            td.text((cx + 14, top_y + 38), f"Papel: {groles}", fill=GD_LIT, scale=1)
            td.text((cx + 14, top_y + 52), f"Cena: {gscene}", fill=DF_MUTED, scale=1)
            # Caixa principal @2x (`192x192`)
            box_x = cx + (card_w - 208) // 2
            draw_obsidiana_panel(target_img, box_x, top_y + 72, 208, 214, accent=OB_STONE_2, fill=DF_VOID, ornate=False)
            td.text((box_x + 10, top_y + 271), "Palco 96×96 @2x", fill=EM_LIT, scale=1)
            # Caixas menores: 64x64 @1x e Silhueta 96x96 @1x
            draw_obsidiana_panel(target_img, cx + 14, top_y + 298, 118, 126, accent=OB_STONE_1, fill=DF_VOID, ornate=False)
            td.text((cx + 22, top_y + 408), "Dock 64×64", fill=DF_MUTED, scale=1)
            draw_obsidiana_panel(target_img, cx + 142, top_y + 298, card_w - 156, 126, accent=OB_STONE_1, fill=DF_VOID, ornate=False)
            td.text((cx + 150, top_y + 408), "Silhueta 1:1", fill=DF_MUTED, scale=1)
            _draw_wrapped_px(td, cx + 14, top_y + 438, gdesc, DF_TEXT, max_w=card_w - 28, scale=1, line_h=13)
            td.line([(cx + 14, top_y + 506), (cx + card_w - 14, top_y + 506)], fill=px_rgba(OB_STONE_2))
            td.text((cx + 14, top_y + 518), f"Escala: 64px / 96px  ·  0 semi-alpha", fill=EM_NEON, scale=1)
            td.text((cx + 14, top_y + 534), f"Ciclos: 24q (idle/cast) · 16q (walk)", fill=GD_LIT, scale=1)

        sp96 = draw_guardian_sprite(gid, 96, "idle", 0, loop_frames, 1, include_ground_shadow=True)
        sp64 = draw_guardian_sprite(gid, 64, "idle", 0, loop_frames, 1, include_ground_shadow=True)
        sil96 = make_pure_silhouette(sp96, (212, 232, 222))
        paste_scaled(canvas, sp96, cx + (card_w - 192) // 2, top_y + 76, 2)
        canvas.alpha_composite(sp64, (cx + 41, top_y + 320))
        canvas.alpha_composite(sil96, (cx + 142 + (card_w - 156 - 96) // 2, top_y + 304))

    gif_frames: List[PixelImage] = []
    for f_i in range(loop_frames):
        frm = gif_base.copy()
        fd = PixelDraw(frm)
        for idx, (gid, _, _, _, gcol, _) in enumerate(GUARDIAO_SPECS):
            cx = pad + idx * (card_w + card_gap)
            sp96 = draw_guardian_sprite(gid, 96, "idle", f_i, loop_frames, 1, include_ground_shadow=True)
            sp64 = draw_guardian_sprite(gid, 64, "idle", f_i, loop_frames, 1, include_ground_shadow=True)
            sil96 = make_pure_silhouette(sp96, (212, 232, 222))
            paste_scaled(frm, sp96, cx + (card_w - 192) // 2, top_y + 76, 2)
            frm.alpha_composite(sp64, (cx + 41, top_y + 320))
            frm.alpha_composite(sil96, (cx + 142 + (card_w - 156 - 96) // 2, top_y + 304))
            fd.text((cx + card_w - 38, top_y + 38), f"q{f_i:02d}", fill=gcol, scale=1)
        gif_frames.append(frm)

    return canvas, gif_frames


# ==============================================================================
# PRANCHA 02: MATRIZ DE ESTADOS (7 CICLOS x 5 GUARDIOES) + PATRULHA TASKBAR
# ==============================================================================
def build_prancha_02() -> Tuple[PixelImage, List[PixelImage]]:
    """Constroi PNG e GIF animado (`48q` sincronizados + patrulha continua na barra de tarefas)."""
    w, h, pad = 1520, 1080, 20
    canvas, d = draw_obsidiana_board(
        w,
        h,
        "GUARDIÕES DO BRASIL · PRANCHA 02 · ESTADOS, ANIMAÇÕES & PATRULHA TASKBAR",
        "Todos os 5 Guardiões em 7 ciclos (Vigília, Caminhada, Meia-Volta, Dança, Conexão, Conjuração e Repouso) + Patrulha Taskbar Windows 1x",
    )
    inner_w = w - pad * 2
    grid_y = 68
    label_w = 200
    row_h = 142
    row_gap = 8
    col_w = (inner_w - label_w - 14 - 6 * 8) // 7

    gif_base = canvas.copy()
    gd = PixelDraw(gif_base)

    for target_img, td in ((canvas, d), (gif_base, gd)):
        draw_obsidiana_panel(target_img, pad, grid_y, inner_w, row_h * 5 + row_gap * 4 + 44, accent=EM_MID, fill=OB_CARD, ornate=True)
        td.text((pad + 16, grid_y + 14), "GUARDIÃO · PAPEL", fill=GD_SPEC, scale=1)
        for st_i, (_sid, st_title, _nf, st_col, _) in enumerate(GUARDIAO_STATES):
            sx = pad + label_w + st_i * (col_w + 8)
            td.text((sx + 10, grid_y + 14), st_title, fill=st_col, scale=1)

    rows_top = grid_y + 34
    for g_i, (gid, gname, groles, _, gcol, _) in enumerate(GUARDIAO_SPECS):
        ry = rows_top + g_i * (row_h + row_gap)
        for target_img, td in ((canvas, d), (gif_base, gd)):
            draw_obsidiana_panel(target_img, pad + 10, ry, label_w - 20, row_h, accent=gcol, fill=(10, 13, 18), ornate=False)
            next_y = _draw_wrapped_px(td, pad + 20, ry + 18, gname, gcol, max_w=label_w - 40, scale=1, line_h=14)
            td.text((pad + 20, next_y + 6), groles, fill=GD_LIT, scale=1)
            td.text((pad + 20, ry + 76), "96×96 palco +", fill=DF_MUTED, scale=1)
            td.text((pad + 20, ry + 90), "64×64 taskbar", fill=DF_MUTED, scale=1)
            for st_i, (sid, _, nf, st_col, _) in enumerate(GUARDIAO_STATES):
                sx = pad + label_w + st_i * (col_w + 8)
                draw_obsidiana_panel(target_img, sx, ry, col_w, row_h, accent=OB_STONE_1, fill=DF_VOID, ornate=False)
                td.text((sx + 8, ry + row_h - 15), f"{sid} ({nf}q)", fill=DF_MUTED, scale=1)

        for st_i, (sid, _, nf, _, _) in enumerate(GUARDIAO_STATES):
            sx = pad + label_w + st_i * (col_w + 8)
            peak_q = 6 if sid == "walking" else (11 if sid in ("turn", "cast") else 0)
            sp96 = draw_guardian_sprite(gid, 96, sid, peak_q, nf, 1, include_ground_shadow=True)
            sp64 = draw_guardian_sprite(gid, 64, sid, peak_q, nf, 1, include_ground_shadow=True)
            canvas.alpha_composite(sp96, (sx + 6, ry + 12))
            canvas.alpha_composite(sp64, (sx + col_w - 68, ry + 34))

    pat_y = rows_top + 5 * (row_h + row_gap) + 14
    pat_h = h - pat_y - 16
    for target_img, td in ((canvas, d), (gif_base, gd)):
        draw_obsidiana_panel(target_img, pad, pat_y, inner_w, pat_h, accent=GD_LIT, fill=OB_CARD, ornate=True)
        td.text((pad + 16, pat_y + 12), "SIMULAÇÃO AO VIVO · PATRULHA NA BARRA DE TAREFAS WINDOWS (CAMINHA -> MEIA-VOLTA -> RETORNA)", fill=GD_SPEC, scale=1)
        lane_w = (inner_w - 32 - 4 * 12) // 5
        for g_i, (gid, gname, _, _, gcol, _) in enumerate(GUARDIAO_SPECS):
            lx = pad + 16 + g_i * (lane_w + 12)
            draw_obsidiana_panel(target_img, lx, pat_y + 34, lane_w, pat_h - 46, accent=gcol, fill=(9, 12, 16), ornate=False)
            td.rectangle([lx + 4, pat_y + pat_h - 28, lx + lane_w - 5, pat_y + pat_h - 16], fill=(16, 20, 26, 255))
            td.line([(lx + 4, pat_y + pat_h - 28), (lx + lane_w - 5, pat_y + pat_h - 28)], fill=px_rgba(OB_STONE_2))
            td.text((lx + 10, pat_y + 42), gname, fill=gcol, scale=1)

    lane_w = (inner_w - 32 - 4 * 12) // 5
    for g_i, (gid, _, _, _, _, _) in enumerate(GUARDIAO_SPECS):
        lx = pad + 16 + g_i * (lane_w + 12)
        sp_pat = draw_guardian_sprite(gid, 64, "walking", 4, 16, 1, include_ground_shadow=True)
        canvas.alpha_composite(sp_pat, (lx + (lane_w - 64) // 2, pat_y + pat_h - 88))

    # GIF de 48 quadros (`lcm(16, 24) = 48`: cada caminhada e meia-volta roda suave!)
    total_gif = 48
    gif_frames: List[PixelImage] = []
    for f_i in range(total_gif):
        frm = gif_base.copy()
        for g_i, (gid, _, _, _, _, _) in enumerate(GUARDIAO_SPECS):
            ry = rows_top + g_i * (row_h + row_gap)
            for st_i, (sid, _, nf, _, _) in enumerate(GUARDIAO_STATES):
                sx = pad + label_w + st_i * (col_w + 8)
                fq = (f_i * nf) // total_gif if sid == "turn" else (f_i % nf)
                sp96 = draw_guardian_sprite(gid, 96, sid, fq, nf, 1, include_ground_shadow=True)
                sp64 = draw_guardian_sprite(gid, 64, sid, fq, nf, 1, include_ground_shadow=True)
                frm.alpha_composite(sp96, (sx + 6, ry + 12))
                frm.alpha_composite(sp64, (sx + col_w - 68, ry + 34))

            lx = pad + 16 + g_i * (lane_w + 12)
            x_min = lx + 16
            x_max = lx + lane_w - 80
            if f_i < 14:
                u = f_i / 13.0
                px_p = int(round(x_min + (x_max - x_min) * u))
                sp_p = draw_guardian_sprite(gid, 64, "walking", f_i % 16, 16, 1, True)
            elif f_i < 24:
                q_t = int(((f_i - 14) / 9.0) * 23)
                px_p = x_max
                sp_p = draw_guardian_sprite(gid, 64, "turn", q_t, 24, 1, True)
            elif f_i < 38:
                u = (f_i - 24) / 13.0
                px_p = int(round(x_max - (x_max - x_min) * u))
                sp_p = draw_guardian_sprite(gid, 64, "walking", f_i % 16, 16, -1, True)
            else:
                q_t = int(((f_i - 38) / 9.0) * 23)
                px_p = x_min
                sp_p = draw_guardian_sprite(gid, 64, "turn", q_t, 24, -1, True)
            frm.alpha_composite(sp_p, (px_p, pat_y + pat_h - 88))
        gif_frames.append(frm)

    return canvas, gif_frames


# ==============================================================================
# PRANCHA 03: OS 6 CENARIOS PANORAMICOS DO APP DESKTOP (`1100 x 144 px`)
# ==============================================================================
def build_prancha_03(loop_gif: int = 24) -> Tuple[PixelImage, List[PixelImage]]:
    """Constroi PNG e GIF animado mostrando os `6` cenarios panoramicos 1100x144 acoplados."""
    w, h, pad = 1520, 1210, 22
    canvas, d = draw_obsidiana_board(
        w,
        h,
        "GUARDIÕES DO BRASIL · PRANCHA 03 · 6 CENÁRIOS PANORÂMICOS APP (1100×144 PX)",
        "Cenários nativos 1:1 para `.companion-scene` do Tokibi Dock AI acoplando os 5 Guardiões + dispositivos (240×240, Totem e Gadgets 3.5\")",
    )
    inner_w = w - pad * 2
    top_y = 68
    row_gap = 10
    row_h = (h - top_y - 18 - row_gap * 5) // 6

    gif_base = canvas.copy()
    gd = PixelDraw(gif_base)

    closeup_x_by_scene: Dict[str, Tuple[int, int]] = {
        "guardiao_00_oficina_forja": (460, 36),
        "guardiao_01_ruinas_boitata": (184, 38),
        "guardiao_02_riacho_capivara": (472, 40),
        "guardiao_03_cerrado_lobo_guara": (700, 28),
        "guardiao_04_mata_curupira": (182, 36),
        "guardiao_05_altar_reunido": (472, 30),
    }

    for idx, (wid, wtitle, _, _, wcol, wdesc) in enumerate(GUARDIAO_SCENE_SPECS):
        ry = top_y + idx * (row_h + row_gap)
        for target_img, td in ((canvas, d), (gif_base, gd)):
            draw_obsidiana_panel(target_img, pad, ry, inner_w, row_h, accent=wcol, fill=OB_CARD, ornate=True)
            td.text((pad + 16, ry + 10), wtitle, fill=wcol, scale=2)
            td.text((pad + 420, ry + 14), wdesc, fill=DF_MUTED, scale=1)
            draw_obsidiana_panel(target_img, pad + 14, ry + 32, PAN_W + 6, PAN_H + 6, accent=OB_STONE_2, fill=DF_VOID, ornate=False)
            draw_obsidiana_panel(target_img, pad + 1134, ry + 32, inner_w - 1148, PAN_H + 8, accent=OB_STONE_1, fill=DF_VOID, ornate=False)
            td.text((pad + 1138, ry + 14), "Closeup Guardião 2× (cabeça aos pés)", fill=GD_SPEC, scale=1)

        cx_z, cy_z = closeup_x_by_scene.get(wid, (472, 36))
        sc_q0 = render_guardian_panorama_frame(wid, 0, 64, include_companion=True)
        canvas.alpha_composite(sc_q0, (pad + 17, ry + 35))
        crop_z = sc_q0.crop((cx_z, cy_z, cx_z + 160, cy_z + 73))  # 160x73 -> @2x = 320x146 preenche toda a caixa!
        paste_scaled(canvas, crop_z, pad + 1140, ry + 35, 2)

    gif_frames: List[PixelImage] = []
    for f_i in range(loop_gif):
        frm = gif_base.copy()
        fd = PixelDraw(frm)
        sc_idx_64 = (f_i * 64) // loop_gif
        for idx, (wid, _, _, _, wcol, _) in enumerate(GUARDIAO_SCENE_SPECS):
            ry = top_y + idx * (row_h + row_gap)
            cx_z, cy_z = closeup_x_by_scene.get(wid, (472, 36))
            sc_fr = render_guardian_panorama_frame(wid, sc_idx_64, 64, include_companion=True)
            frm.alpha_composite(sc_fr, (pad + 17, ry + 35))
            crop_z = sc_fr.crop((cx_z, cy_z, cx_z + 160, cy_z + 73))
            paste_scaled(frm, crop_z, pad + 1140, ry + 35, 2)
            fd.text((pad + inner_w - 58, ry + 14), f"q{sc_idx_64:02d}/63", fill=wcol, scale=1)
        gif_frames.append(frm)

    return canvas, gif_frames


# ==============================================================================
# PRANCHAS 04 & 05: CONCEITOS 16:9 WALLPAPER ENGINE (CENAS 0..2 E CENAS 3..5)
# ==============================================================================
def build_prancha_wallpaper_group(
    indices: Sequence[int],
    board_num: int,
    loop_frames: int = 24,
) -> Tuple[PixelImage, List[PixelImage]]:
    """Constroi PNG e GIF animado `16:9` (`640x360` @2x inteiro) + ficha das 4 camadas por cena."""
    w, h, pad = 1380, 1230, 22
    tag = "04 · CENAS 0, 1 E 2" if board_num == 4 else "05 · CENAS 3, 4 E 5"
    sub = (
        "Tokibi na Oficina · Boitatá nas Ruínas Inundadas · Capivara Guardiã no Riacho Zen (16:9 Travado · 4 Camadas)"
        if board_num == 4
        else "Lobo-Guará no Cerrado · Curupira na Floresta Profunda · Cena Panorâmica Legião Reunida (16:9 Travado · 4 Camadas)"
    )
    canvas, d = draw_obsidiana_board(w, h, f"GUARDIÕES DO BRASIL · PRANCHA {tag} (WALLPAPER 16:9)", sub)
    inner_w = w - pad * 2
    top_y = 68
    row_gap = 12
    row_h = (h - top_y - 18 - row_gap * 2) // 3

    gif_base = canvas.copy()
    gd = PixelDraw(gif_base)

    for r_i, sc_idx in enumerate(indices):
        ry = top_y + r_i * (row_h + row_gap)
        title, scene_sub, dev_txt, layers_txt = WALLPAPER_LAYERS_COPY[sc_idx]
        accent = GUARDIAO_SPECS[sc_idx][4] if sc_idx < len(GUARDIAO_SPECS) else EM_MID
        right_w = inner_w - 696
        for target_img, td in ((canvas, d), (gif_base, gd)):
            draw_obsidiana_panel(target_img, pad, ry, inner_w, row_h, accent=accent, fill=OB_CARD, ornate=True)
            draw_obsidiana_panel(target_img, pad + 14, ry + 10, 646, 366, accent=OB_STONE_2, fill=DF_VOID, ornate=False)
            rx = pad + 676
            ny = _draw_wrapped_px(td, rx, ry + 16, title, accent, max_w=right_w - 58, scale=2, line_h=20)
            ny = _draw_wrapped_px(td, rx, ny + 8, scene_sub, DF_TEXT, max_w=right_w, scale=1, line_h=14)
            ny = _draw_wrapped_px(td, rx, ny + 6, dev_txt, GD_LIT, max_w=right_w, scale=1, line_h=14)
            td.line([(rx, ny + 8), (pad + inner_w - 18, ny + 8)], fill=px_rgba(OB_STONE_2))
            td.text((rx, ny + 18), "ROTEIRO DE ANIMAÇÃO (CÂMERA TRAVADA · LOOP INFINITO):", fill=EM_NEON, scale=1)
            ly = ny + 36
            for l_line in layers_txt:
                ly = _draw_wrapped_px(td, rx, ly, f"• {l_line}", DF_MUTED, max_w=right_w, scale=1, line_h=14) + 6

        wp_q0 = render_wallpaper_16x9_scene(sc_idx, 0, loop_frames)
        paste_scaled(canvas, wp_q0, pad + 17, ry + 13, 2)

    gif_frames: List[PixelImage] = []
    for f_i in range(loop_frames):
        frm = gif_base.copy()
        fd = PixelDraw(frm)
        for r_i, sc_idx in enumerate(indices):
            ry = top_y + r_i * (row_h + row_gap)
            wp_fr = render_wallpaper_16x9_scene(sc_idx, f_i, loop_frames)
            paste_scaled(frm, wp_fr, pad + 17, ry + 13, 2)
            fd.text((pad + inner_w - 60, ry + 16), f"q{f_i:02d}/{loop_frames-1:02d}", fill=GD_SPEC, scale=1)
        gif_frames.append(frm)

    return canvas, gif_frames


# ==============================================================================
# EXPORTACAO DE PREVIEW E ESPELHO PARA BANCADA HTML (FORA DO BUNDLE)
# ==============================================================================
def export_preview_assets() -> Tuple[int, List[str]]:
    """Gera spritesheets e panoramas de preview em `previews-pixel-arts/tokibi-guardioes-brasil-arts/` e espelha ao HTML."""
    sprites_dir = os.path.join(ARTS_DIR, "sprites")
    scenes_dir = os.path.join(ARTS_DIR, "scenes")
    wallpapers_dir = os.path.join(ARTS_DIR, "wallpapers")
    for folder in (sprites_dir, scenes_dir, wallpapers_dir, HTML_ASSETS_DIR):
        os.makedirs(folder, exist_ok=True)

    semi_failures: List[str] = []
    count = 0

    # 1. Spritesheets individuais `96x96` e `64x64` nos 7 ciclos para o Preview HTML interativo
    for gid, *_ in GUARDIAO_SPECS:
        for st_id, _, nf, _, _ in GUARDIAO_STATES:
            for sz in (96, 64):
                frames = [draw_guardian_sprite(gid, sz, st_id, fq, nf, 1, include_ground_shadow=False) for fq in range(nf)]
                sheet = _pack_grid(frames, sz, sz, 8)
                fname = f"guardiao_{gid}_{sz}_{st_id}_grid.png"
                out_p = os.path.join(sprites_dir, fname)
                sheet.save_png(out_p)
                if sheet.count_semi_alpha() > 0:
                    semi_failures.append(fname)
                count += 1

    # 2. Cenarios panoramicos 1100x144 (16q otimizados p/ preview HTML leve + `0` semi-alpha!)
    for wid, *_ in GUARDIAO_SCENE_SPECS:
        frames_p = [render_guardian_panorama_frame(wid, (i * 64) // 16, 64, include_companion=False) for i in range(16)]
        sheet_p = _pack_grid(frames_p, PAN_W, PAN_H, 2)
        fname_p = f"scene_{wid}_preview_grid.png"
        out_s = os.path.join(scenes_dir, fname_p)
        sheet_p.save_png(out_s)
        if sheet_p.count_semi_alpha() > 0:
            semi_failures.append(fname_p)
        count += 1

    # 3. GIFs individuais `16:9` (640x360) dos 6 Wallpapers Conceituais
    for sc_idx in range(6):
        wp_frames = [render_wallpaper_16x9_scene(sc_idx, fq, 24).resize_nearest(WP_W * 2, WP_H * 2) for fq in range(24)]
        wp_gif = os.path.join(wallpapers_dir, f"wallpaper_16x9_cena_{sc_idx}.gif")
        save_fast_gif(wp_gif, wp_frames, duration_ms=85)
        count += 1

    # Espelha pranchas + sprites + scenes + wallpapers para `previews/tokibi-guardioes-brasil/assets/` (autocontido p/ file://)
    for sub in ("sprites", "scenes", "wallpapers"):
        src_sub = os.path.join(ARTS_DIR, sub)
        dst_sub = os.path.join(HTML_ASSETS_DIR, sub)
        if os.path.exists(dst_sub):
            shutil.rmtree(dst_sub)
        shutil.copytree(src_sub, dst_sub)

    boards_dst = os.path.join(HTML_ASSETS_DIR, "boards")
    os.makedirs(boards_dst, exist_ok=True)
    for fname in os.listdir(ARTS_DIR):
        if fname.startswith("preview_guardioes_") and (fname.endswith(".png") or fname.endswith(".gif")):
            shutil.copy2(os.path.join(ARTS_DIR, fname), os.path.join(boards_dst, fname))

    return count, semi_failures


def build_all() -> None:
    """Executa toda a geracao de pranchas PNG, GIFs e ativos de preview com validacao pixel-art."""
    os.makedirs(ARTS_DIR, exist_ok=True)
    semi_failures: List[str] = []

    builders = [
        ("preview_guardioes_01_elenco_paleta_silhuetas", lambda: build_prancha_01(24), 80),
        ("preview_guardioes_02_estados_e_movimentacao", build_prancha_02, 85),
        ("preview_guardioes_03_cenarios_app_1100x144", lambda: build_prancha_03(24), 85),
        ("preview_guardioes_04_wallpaper_cenas_0_1_2", lambda: build_prancha_wallpaper_group((0, 1, 2), 4, 24), 85),
        ("preview_guardioes_05_wallpaper_cenas_3_4_5", lambda: build_prancha_wallpaper_group((3, 4, 5), 5, 24), 85),
    ]

    for base_name, fn, ms in builders:
        png_img, gif_seq = fn()
        png_path = os.path.join(ARTS_DIR, f"{base_name}.png")
        gif_path = os.path.join(ARTS_DIR, f"{base_name}.gif")
        png_img.save_png(png_path)
        if png_img.count_semi_alpha() > 0:
            semi_failures.append(f"{base_name}.png")
        save_fast_gif(gif_path, gif_seq, duration_ms=ms)
        print(f"Saved {png_path} and {gif_path} ({len(gif_seq)}q)")

    asset_count, asset_semi = export_preview_assets()
    semi_failures.extend(asset_semi)
    if semi_failures:
        raise RuntimeError(f"Semi-transparency detected in preview assets: {semi_failures}")
    print(f"Guardiões do Brasil previews complete: 5 boards PNG+GIF + {asset_count} preview assets (semi_alpha=0).")


if __name__ == "__main__":
    build_all()
