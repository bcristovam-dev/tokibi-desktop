# -*- coding: utf-8 -*-
"""Cenarios panoramicos do App (`1100x144 px`) e Conceitos 16:9 Wallpaper Engine (`320x180 px`) — Mastercraft v2.

Evolucao visual completa fiel as `5` ilustracoes conceituais dos **Guardiões do Brasil**:
- **Cache de camadas estaticas** (`_STATIC_PAN_CACHE` / `_STATIC_WP_CACHE`): arquitetura, ceu, neblina,
  arcos canelados, balaustradas torneadas, bromelias vinho-ambar, arvores retorcidas e costela-de-adao
  sao esculpidas com riqueza 1:1 uma unica vez por mundo, permitindo animar VFX complexos 10x mais rapido;
- **VFX vivos por quadro** (`0` pixels semitransparentes): feixes volumetricos de luar (*god rays* Bayer 4x4),
  halos OSL quantizados, fogo de lareira multi-camadas, plumas S continuas de fumaca, lanternas e Tokibi Totem
  em pendulo com cone de luz, agua fatiada + pocos refletindo esmeralda, cogumelos bioluminescentes,
  sementes douradas, filamentos de energia no Altar e vaga-lumes com asas batendo!
"""

from __future__ import annotations

import math
import os
import sys
from typing import Dict, List, Sequence, Tuple

REPO_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS_DIR = os.path.join(REPO_DIR, "tools")
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

from guardioes_pixel_engine import (  # noqa: E402
    PixelDraw,
    PixelImage,
    draw_bayer_glow_q,
    draw_cumulus_mist_band,
    draw_god_rays_bayer,
    draw_shaded_capsule,
    draw_shaded_ellipse,
)
from guardioes_brasil_sprites import (  # noqa: E402
    BT_EMBER_DEEP,
    BT_EMBER_LIT,
    BT_EMBER_MID,
    EM_CORE,
    EM_DEEP,
    EM_LIT,
    EM_MID,
    EM_NEON,
    EM_OUT,
    FL_DARK,
    FL_DEEP,
    FL_LIT,
    FL_MID,
    FL_SPEC,
    GD_DARK,
    GD_DEEP,
    GD_LIT,
    GD_MID,
    GD_SPEC,
    OB_OUTLINE,
    OB_STONE_0,
    OB_STONE_1,
    OB_STONE_2,
    OB_STONE_3,
    OB_VOID,
    draw_boitata_sprite,
    draw_capivara_sprite,
    draw_curupira_sprite,
    draw_guardian_sprite,
    draw_lobo_guara_sprite,
    draw_tokibi_artifice_sprite,
)

PAN_W, PAN_H = 1100, 144
WP_W, WP_H = 320, 180

# Paletas ambientais adicionais (bromelias vinho, madeira quente, luar, pedras musgosas)
BROM_DEEP = (66, 24, 34)
BROM_MID = (122, 44, 54)
BROM_LIT = (178, 86, 72)
BROM_TIP = (224, 154, 92)
WOOD_DEEP = (32, 20, 16)
WOOD_DARK = (54, 34, 24)
WOOD_MID = (86, 54, 36)
WOOD_LIT = (124, 82, 52)
MIST_DEEP = (16, 46, 52)
MIST_MID = (26, 72, 76)
MIST_RIM = (54, 118, 114)
STONE_RAMP = (OB_STONE_0, OB_STONE_1, OB_STONE_2, OB_STONE_3)

_STATIC_PAN_CACHE: Dict[str, PixelImage] = {}
_STATIC_WP_CACHE: Dict[int, PixelImage] = {}

GUARDIAO_SCENE_SPECS: List[Tuple[str, str, str, str, Tuple[int, int, int], str]] = [
    (
        "guardiao_00_oficina_forja",
        "Imagem 0 · Oficina do Artífice",
        "tokibi",
        "working",
        GD_LIT,
        "Forja em lareira de pedra + estante com engrenagens/grimório + bancada de solda",
    ),
    (
        "guardiao_01_ruinas_boitata",
        "Imagem 1 · Ruínas do Boitatá",
        "boitata",
        "idle",
        EM_NEON,
        "Ruínas inundadas da Mata Atlântica + arcos canelados + luar volumétrico + 240×240",
    ),
    (
        "guardiao_02_riacho_capivara",
        "Imagem 2 · Riacho da Capivara",
        "capivara",
        "idle",
        (88, 224, 198),
        "Riacho zen + vitórias-régias + costela-de-adão + Gadgets 3.5\" na margem musgosa",
    ),
    (
        "guardiao_03_cerrado_lobo_guara",
        "Imagem 3 · Cerrado do Lobo-Guará",
        "lobo_guara",
        "idle",
        GD_MID,
        "Balaustrada torneada + vale nebuloso do Cerrado + capim-dourado + Tokibi Totem",
    ),
    (
        "guardiao_04_mata_curupira",
        "Imagem 4 · Mata do Curupira",
        "curupira",
        "idle",
        (244, 142, 44),
        "Árvore retorcida com esporos dourados + cogumelos luminosos + 240×240 + Totem",
    ),
    (
        "guardiao_05_altar_reunido",
        "Imagem 5 · Legião Reunida no Altar",
        "tokibi",
        "cast",
        EM_MID,
        "Santuário lunar completo conectando os 5 Guardiões + filamentos de energia esmeralda",
    ),
]


def _px(c: Tuple[int, int, int]) -> Tuple[int, int, int, int]:
    """Converte tupla RGB em RGBA opaco."""
    return (c[0], c[1], c[2], 255)


def _sky_bands(img: PixelImage, stops: Sequence[Tuple[int, Tuple[int, int, int]]]) -> None:
    """Preenche ceu noturno com transicao ordenada Bayer 2x2 estritamente opaca."""
    w, h = img.size
    data = img.buf.data
    for y in range(h):
        row_off = y * w
        for idx in range(len(stops) - 1):
            y0, c0 = stops[idx]
            y1, c1 = stops[idx + 1]
            if y0 <= y <= y1:
                span = max(1, y1 - y0)
                f = (y - y0) / float(span)
                by = (y & 1) << 1
                for x in range(w):
                    bayer = ((x & 1) + by) * 0.25
                    col = c1 if f > (0.25 + bayer * 0.5) else c0
                    i = (row_off + x) * 4
                    data[i], data[i + 1], data[i + 2], data[i + 3] = col[0], col[1], col[2], 255
                break


def _draw_crescent_moon(img: PixelImage, cx: int, cy: int, rad: int) -> None:
    """Desenha lua crescente craterada com duplo halo atmosferico Bayer quantizado."""
    draw_bayer_glow_q(img, cx, cy, int(rad * 2.6), (72, 128, 122), (24, 58, 66), 0.44, quantize_step=8)
    draw_bayer_glow_q(img, cx, cy, int(rad * 1.45), (186, 184, 146), (62, 108, 104), 0.48, quantize_step=8)
    w, h = img.size
    px = img.load()
    off_x = int(round(rad * 0.42))
    off_y = -int(round(rad * 0.20))
    r_cut = rad * 0.87
    for py in range(max(0, cy - rad - 1), min(h, cy + rad + 2)):
        for px_i in range(max(0, cx - rad - 1), min(w, cx + rad + 2)):
            d_main = math.hypot(px_i - cx, py - cy)
            d_cut = math.hypot(px_i - (cx + off_x), py - (cy + off_y))
            if d_main <= rad and d_cut >= r_cut:
                if d_main > rad - 1.6:
                    col = (232, 208, 144)
                elif ((px_i * 5 + py * 7) % 13 == 0 or (px_i * 3 - py * 4) % 17 == 0) and d_main < rad - 2.0:
                    col = (214, 188, 126)
                elif d_cut < r_cut + 2.2:
                    col = (255, 250, 224)
                else:
                    col = (252, 238, 192)
                px[px_i, py] = _px(col)


def _draw_stars_twinkle(img: PixelImage, seed_base: int, count: int, max_y: int, t: float) -> None:
    """Desenha campo estelar noturno com cintilacao suave e estrelas de 4 pontas ocasionais."""
    d = PixelDraw(img)
    w = img.width
    for i in range(count):
        sx = (i * 97 + seed_base * 37) % max(1, w - 6) + 3
        sy = (i * 53 + seed_base * 19) % max(6, max_y) + 2
        tw = math.sin(t * 2.0 * math.pi + i * 1.4)
        c = GD_SPEC if tw > 0.72 else (EM_LIT if i % 7 == 0 else (164, 196, 206))
        d.point((sx, sy), fill=_px(c))
        if i % 9 == 0 and tw > 0.65 and sy > 3:
            d.point((sx - 1, sy), fill=_px((92, 134, 142)))
            d.point((sx + 1, sy), fill=_px((92, 134, 142)))
            d.point((sx, sy - 1), fill=_px((92, 134, 142)))
            d.point((sx, sy + 1), fill=_px((92, 134, 142)))


def _draw_distant_ruin_castle_and_jungle(
    img: PixelImage,
    horizon_y: int,
    seed: int,
    ruin_positions: Sequence[int] = (),
    palm_positions: Sequence[int] = (),
) -> None:
    """Desenha nuvens de neblina iluminadas, castelos em ruinas e palmeiras/dossel no horizonte."""
    w = img.width
    d = PixelDraw(img)
    # 1. Nuvens fofas de neblina turquesa ao fundo (fiel as referencias!)
    draw_cumulus_mist_band(img, horizon_y - 2, max(16, int(horizon_y * 0.34)), seed, MIST_DEEP, MIST_MID, MIST_RIM)
    # 2. Silhueta de castelos/torres em ruinas no horizonte enevoado
    c_ruin_far = (16, 44, 52)
    c_ruin_lit = (30, 68, 76)
    for rx in ruin_positions:
        d.polygon(
            [
                (rx - 22, horizon_y), (rx - 20, horizon_y - 24), (rx - 15, horizon_y - 24),
                (rx - 14, horizon_y - 38), (rx - 9, horizon_y - 44), (rx - 5, horizon_y - 36),
                (rx - 4, horizon_y - 22), (rx + 4, horizon_y - 26), (rx + 6, horizon_y - 46),
                (rx + 12, horizon_y - 48), (rx + 15, horizon_y - 30), (rx + 20, horizon_y - 20),
                (rx + 24, horizon_y),
            ],
            fill=_px(c_ruin_far),
        )
        # Janelas goticas vazadas e aresta de luar no castelo distante
        d.rectangle([rx - 11, horizon_y - 34, rx - 9, horizon_y - 29], fill=_px(MIST_RIM))
        d.rectangle([rx + 8, horizon_y - 38, rx + 10, horizon_y - 32], fill=_px(MIST_RIM))
        d.line([(rx - 14, horizon_y - 38), (rx - 9, horizon_y - 44)], fill=_px(c_ruin_lit))
        d.line([(rx + 6, horizon_y - 46), (rx + 12, horizon_y - 48)], fill=_px(c_ruin_lit))
    # 3. Silhuetas de palmeiras brasileiras ao longe
    for px_p in palm_positions:
        ph = 18 + ((px_p * 7 + seed * 3) % 14)
        top_x = px_p + ((px_p % 5) - 2) * 2
        top_y = horizon_y - ph
        d.line([(px_p, horizon_y), (top_x, top_y)], fill=_px((12, 34, 38)), width=2)
        for ang_d in (-150, -115, -70, -35, 10, 45):
            ang = math.radians(ang_d)
            d.line([(top_x, top_y), (top_x + math.cos(ang) * 11, top_y + math.sin(ang) * 7 + 3)], fill=_px((14, 38, 42)), width=1)
    # 4. Camada distante + camada media de mata tropical recortada
    for mx in range(-18, w + 24, 28):
        mh = 14 + ((mx * 7 + seed * 13) % 18)
        d.ellipse([mx - 12, horizon_y - mh, mx + 28, horizon_y + 10], fill=_px((13, 36, 40)))
    for mx in range(-10, w + 18, 22):
        mh = 8 + ((mx * 11 + seed * 5) % 12)
        d.ellipse([mx - 8, horizon_y - mh, mx + 22, horizon_y + 6], fill=_px(FL_DEEP))
        d.arc([mx - 6, horizon_y - mh, mx + 18, horizon_y + 2], 195, 325, fill=_px((22, 54, 52)))


def _draw_fluted_column(
    img: PixelImage,
    cx: int,
    top_y: int,
    bot_y: int,
    half_w: int,
    broken_top: bool = False,
    with_moss: bool = True,
    seed: int = 1,
) -> None:
    """Desenha coluna de pedra canelada com sulcos verticais, capitel, rachaduras e musgo."""
    d = PixelDraw(img)
    hw = max(5, half_w)
    # Fuste canelado
    d.rectangle([cx - hw, top_y, cx + hw, bot_y], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
    d.line([(cx - hw + 1, top_y + 1), (cx - hw + 1, bot_y - 1)], fill=_px(OB_STONE_3))
    d.line([(cx - hw + 2, top_y + 1), (cx - hw + 2, bot_y - 1)], fill=_px(OB_STONE_2))
    # Sulcos verticais (flutes)
    step = max(3, hw // 2)
    for fx in range(cx - hw + 3, cx + hw - 2, step):
        d.line([(fx, top_y + 3), (fx, bot_y - 3)], fill=_px(OB_STONE_0))
        d.line([(fx + 1, top_y + 3), (fx + 1, bot_y - 3)], fill=_px(OB_STONE_2))
    # Rachaduras horizontais sutis
    for cy_c in range(top_y + 14, bot_y - 8, 18):
        if (cy_c + seed) % 2 == 0:
            d.line([(cx - hw + 2, cy_c), (cx + hw // 2, cy_c + 2)], fill=_px(OB_OUTLINE))
    if broken_top:
        # Topo quebrado irregular igual a coluna do Boitata e do Lobo-Guara!
        d.polygon(
            [
                (cx - hw - 1, top_y),
                (cx - hw + 3, top_y - 6),
                (cx, top_y - 2),
                (cx + hw - 3, top_y - 8),
                (cx + hw + 1, top_y + 2),
            ],
            fill=_px(OB_STONE_2),
            outline=_px(OB_OUTLINE),
        )
    else:
        # Capitel escalonado
        d.rectangle([cx - hw - 3, top_y - 5, cx + hw + 3, top_y + 2], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))
        d.line([(cx - hw - 2, top_y - 4), (cx + hw + 2, top_y - 4)], fill=_px(OB_STONE_3))
    # Base moldurada
    d.rectangle([cx - hw - 3, bot_y - 4, cx + hw + 3, bot_y + 1], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))
    if with_moss:
        # Musgo verde escorrendo do capitel e subindo na base
        for mx in range(cx - hw - 2, cx + hw + 2, 3):
            mh = 4 + ((mx * 7 + seed * 11) % 10)
            d.rectangle([mx, top_y - 3, mx + 2, top_y + mh], fill=_px(FL_MID))
            d.point((mx, top_y - 3), fill=_px(FL_LIT))
            d.point((mx + 1, top_y - 2), fill=_px(FL_SPEC))


def _draw_gothic_ruin_arch(
    img: PixelImage,
    cx: int,
    top_y: int,
    bot_y: int,
    half_w: int,
    thick: int,
    with_moss: bool = True,
    with_bromeliad: bool = False,
    seed: int = 1,
) -> None:
    """Desenha arco gotico/romanico macico em pedra talhada com aduelas, heras e musgo rico."""
    d = PixelDraw(img)
    arch_y = top_y + int(half_w * 0.56) + 4
    for side in (-1, 1):
        px0 = cx + side * half_w - (thick if side < 0 else 0)
        px1 = px0 + thick
        d.rectangle([px0, arch_y, px1, bot_y], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
        d.line([(px0 + 1, arch_y + 1), (px0 + 1, bot_y - 1)], fill=_px(OB_STONE_3))
        d.line([(px1 - 1, arch_y + 1), (px1 - 1, bot_y - 1)], fill=_px(OB_STONE_0))
        for by in range(arch_y + 12, bot_y - 6, 13):
            d.line([(px0 + 1, by), (px1 - 1, by)], fill=_px(OB_STONE_0))
            d.line([(px0 + 1, by + 1), (px1 - 1, by + 1)], fill=_px(OB_STONE_2))
        d.rectangle([px0 - 2, arch_y - 4, px1 + 2, arch_y + 2], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))
        d.line([(px0 - 1, arch_y - 3), (px1 + 1, arch_y - 3)], fill=_px(OB_STONE_3))

    # Aduelas continuas do arco (sem buracos, com bisel superior-esquerdo iluminado)
    r_in_x, r_out_x = float(half_w), float(half_w + thick)
    r_in_y, r_out_y = float(half_w * 0.58), float(half_w * 0.58 + thick)
    steps = 26
    for i in range(steps):
        a0 = math.pi * (1.0 + i / float(steps))
        a1 = math.pi * (1.0 + (i + 1) / float(steps))
        pts = [
            (cx + math.cos(a0) * r_out_x, arch_y + math.sin(a0) * r_out_y),
            (cx + math.cos(a1) * r_out_x, arch_y + math.sin(a1) * r_out_y),
            (cx + math.cos(a1) * r_in_x, arch_y + math.sin(a1) * r_in_y),
            (cx + math.cos(a0) * r_in_x, arch_y + math.sin(a0) * r_in_y),
        ]
        col = OB_STONE_2 if i < steps // 2 else OB_STONE_1
        d.polygon(pts, fill=_px(col), outline=_px(OB_OUTLINE if i % 4 == 0 else OB_STONE_0))
    # Borda externa de contorno + luz superior esquerda
    d.arc([cx - r_out_x, arch_y - r_out_y, cx + r_out_x, arch_y + r_out_y], 180, 360, fill=_px(OB_OUTLINE), width=1)
    d.arc([cx - r_in_x, arch_y - r_in_y, cx + r_in_x, arch_y + r_in_y], 180, 360, fill=_px(OB_OUTLINE), width=1)
    d.arc([cx - r_out_x + 1, arch_y - r_out_y + 1, cx + r_out_x - 1, arch_y + r_out_y - 1], 195, 290, fill=_px(OB_STONE_3), width=1)

    if with_moss:
        for k in range(6):
            ang = math.pi * (1.12 + k * 0.14)
            vx = int(round(cx + math.cos(ang) * (r_in_x + 2)))
            vy = int(round(arch_y + math.sin(ang) * (r_in_y + 2)))
            vlen = 14 + ((k * 13 + seed * 7) % 24)
            # Tapete de folhas pendentes
            for s in range(0, vlen, 3):
                ox = int(round(math.sin(s * 0.35 + k) * 2.0))
                d.rectangle([vx + ox - 1, vy + s, vx + ox + 1, vy + s + 2], fill=_px(FL_MID if s % 6 else FL_LIT))
                if s % 6 == 0:
                    d.point((vx + ox - 1, vy + s), fill=_px(FL_SPEC))
    if with_bromeliad:
        _draw_burgundy_bromeliad(img, cx + half_w + thick // 2, arch_y - 8, 0.72)


def _draw_grounded_ruin_ledge(
    img: PixelImage,
    x0: int,
    y_top: int,
    x1: int,
    y_bot: int,
    water_y: int | None = None,
    with_moss: bool = True,
    seed: int = 1,
) -> None:
    """Desenha plataforma de pedra talhada com rachaduras, bisel iluminado e tapete de musgo."""
    d = PixelDraw(img)
    d.rectangle([x0, y_top, x1, y_bot], fill=_px(OB_STONE_0), outline=_px(OB_OUTLINE))
    # Fileira superior de lajes chanfradas
    cur = x0 + 2
    idx = 0
    while cur < x1 - 4:
        bw = min(x1 - cur - 2, 18 + ((idx * 11 + seed * 7) % 16))
        d.rectangle([cur, y_top + 1, cur + bw, min(y_bot - 1, y_top + 11)], fill=_px(OB_STONE_1), outline=_px(OB_STONE_0))
        d.line([(cur + 1, y_top + 1), (cur + bw - 1, y_top + 1)], fill=_px(OB_STONE_3))
        d.line([(cur + 1, y_top + 2), (cur + 1, min(y_bot - 2, y_top + 9))], fill=_px(OB_STONE_2))
        if bw > 14 and idx % 2 == 0:
            d.line([(cur + bw // 2, y_top + 3), (cur + bw // 2 + 2, min(y_bot - 2, y_top + 9))], fill=_px(OB_OUTLINE))
        cur += bw + 1
        idx += 1
    # Segunda fileira escalonada
    if y_bot - y_top > 16:
        cur = x0 + 8
        idx = 0
        while cur < x1 - 4:
            bw = min(x1 - cur - 2, 20 + ((idx * 13 + seed * 5) % 14))
            d.rectangle([cur, y_top + 13, cur + bw, min(y_bot - 1, y_top + 26)], fill=_px(OB_STONE_1), outline=_px(OB_STONE_0))
            d.line([(cur + 1, y_top + 13), (cur + bw - 1, y_top + 13)], fill=_px(OB_STONE_2))
            cur += bw + 1
            idx += 1
    if with_moss:
        for mx in range(x0 + 2, x1 - 2, 3):
            mh = 3 + ((mx * 5 + seed * 9) % 6)
            d.rectangle([mx, y_top - 1, mx + 2, min(y_bot - 1, y_top + mh)], fill=_px(FL_MID))
            d.point((mx, y_top - 1), fill=_px(FL_LIT))
            if (mx + seed) % 6 == 0:
                d.point((mx + 1, y_top - 1), fill=_px(FL_SPEC))
    if water_y is not None and y_top < water_y < y_bot:
        d.line([(x0 + 1, water_y), (x1 - 1, water_y)], fill=_px((64, 148, 138)))


def _draw_turned_balustrade(
    img: PixelImage,
    x0: int,
    top_y: int,
    x1: int,
    bot_y: int,
    spacing: int = 20,
    with_moss: bool = True,
) -> None:
    """Desenha balaustrada de pedra esculpida com balaustres torneados em forma de vaso (Lobo-Guara/Capivara)."""
    d = PixelDraw(img)
    # Corrimao superior chanfrado + rodape inferior
    d.rectangle([x0, top_y, x1, top_y + 7], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))
    d.line([(x0 + 1, top_y + 1), (x1 - 1, top_y + 1)], fill=_px(OB_STONE_3))
    d.line([(x0 + 1, top_y + 6), (x1 - 1, top_y + 6)], fill=_px(OB_STONE_0))
    d.rectangle([x0 + 2, bot_y - 8, x1, bot_y], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
    d.line([(x0 + 3, bot_y - 7), (x1 - 1, bot_y - 7)], fill=_px(OB_STONE_2))

    # Balaustres torneados (pescoco estreito + barriga arredondada + base)
    b_top = top_y + 8
    b_bot = bot_y - 9
    mid_y = (b_top + b_bot) // 2 + 2
    for bx in range(x0 + 10, x1 - 6, spacing):
        d.rectangle([bx - 3, b_top, bx + 3, b_bot], fill=_px(OB_STONE_0), outline=_px(OB_OUTLINE))
        d.rectangle([bx - 2, b_top, bx + 2, b_bot], fill=_px(OB_STONE_1))
        d.ellipse([bx - 5, mid_y - 7, bx + 5, mid_y + 7], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
        d.ellipse([bx - 4, mid_y - 6, bx + 2, mid_y + 4], fill=_px(OB_STONE_2))
        d.line([(bx - 3, mid_y - 4), (bx - 3, mid_y + 2)], fill=_px(OB_STONE_3))
        d.rectangle([bx - 5, b_top, bx + 5, b_top + 2], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))
        d.rectangle([bx - 5, b_bot - 2, bx + 5, b_bot], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))

    if with_moss:
        for mx in range(x0 + 4, x1 - 4, 4):
            if ((mx * 7) % 11) < 6:
                mh = 2 + (mx % 4)
                d.rectangle([mx, top_y - 1, mx + 3, top_y + mh], fill=_px(FL_MID))
                d.point((mx, top_y - 1), fill=_px(FL_SPEC))


def _draw_burgundy_bromeliad(img: PixelImage, cx: int, cy: int, scale: float = 1.0) -> None:
    """Desenha bromelia brasileira vinho-ambar nos cantos de primeiro plano (fiel as 4 referencias!)."""
    d = PixelDraw(img)
    blades = (
        (-65, 22, BROM_DEEP, BROM_MID),
        (65, 22, BROM_DEEP, BROM_MID),
        (-42, 26, BROM_MID, BROM_LIT),
        (42, 26, BROM_MID, BROM_LIT),
        (-18, 28, BROM_LIT, BROM_TIP),
        (18, 28, BROM_LIT, BROM_TIP),
        (0, 30, BROM_LIT, BROM_TIP),
    )
    for ang_d, blen, c_base, c_tip in blades:
        ang = math.radians(ang_d)
        tx = cx + math.sin(ang) * blen * scale
        ty = cy - math.cos(ang) * blen * scale
        nx = math.cos(ang) * 3.8 * scale
        ny = math.sin(ang) * 3.8 * scale
        d.polygon([(cx - nx, cy - ny), (cx + nx, cy + ny), (tx, ty)], fill=_px(c_base), outline=_px(OB_OUTLINE))
        mx = cx + (tx - cx) * 0.55
        my = cy + (ty - cy) * 0.55
        d.polygon([(mx - nx * 0.45, my - ny * 0.45), (mx + nx * 0.45, my + ny * 0.45), (tx, ty)], fill=_px(c_tip))
        d.line([(cx, cy), (tx, ty)], fill=_px(BROM_TIP if c_tip == BROM_TIP else BROM_LIT))


def _draw_monstera_mastercraft(
    img: PixelImage,
    cx: int,
    cy: int,
    scale: float = 1.0,
    sway: float = 0.0,
    facing: int = 1,
    em_rim: bool = False,
) -> None:
    """Desenha folha tropical Costela-de-Adao em silhueta cordiforme lobada com recortes organicos."""
    d = PixelDraw(img)
    sx = int(round(cx + sway))
    sc = float(scale)
    # Caule arqueado ancorado na base
    d.line([(cx, cy + int(20 * sc)), (sx - int(2 * facing * sc), cy + int(8 * sc)), (sx, cy + int(2 * sc))], fill=_px(FL_DARK), width=2)
    # Silhueta cordiforme (base larga arredondada + ponta organica inclinada)
    pts_outer = [
        (sx, cy - int(14 * sc)),
        (sx + int(7 * sc), cy - int(12 * sc)),
        (sx + int(12 * sc), cy - int(5 * sc)),
        (sx + int(11 * sc), cy + int(4 * sc)),
        (sx + int(5 * sc), cy + int(11 * sc)),
        (sx + int(1 * facing * sc), cy + int(14 * sc)),
        (sx - int(5 * sc), cy + int(11 * sc)),
        (sx - int(11 * sc), cy + int(4 * sc)),
        (sx - int(12 * sc), cy - int(5 * sc)),
        (sx - int(7 * sc), cy - int(12 * sc)),
    ]
    d.polygon(pts_outer, fill=_px(FL_DARK), outline=_px(OB_OUTLINE))
    pts_mid = [(sx + (px - sx) * 0.80, cy + (py - cy) * 0.80 - 1) for px, py in pts_outer]
    d.polygon(pts_mid, fill=_px(FL_MID))
    # Brilho superior-esquerdo + rim esmeralda suave voltado para a luz
    d.ellipse([sx - int(8 * sc), cy - int(10 * sc), sx + int(3 * sc), cy + int(1 * sc)], fill=_px(FL_LIT))
    if em_rim:
        edge_x = sx + int(10 * facing * sc)
        d.line([(sx + int(6 * facing * sc), cy - int(10 * sc)), (edge_x, cy - int(3 * sc)), (sx + int(8 * facing * sc), cy + int(6 * sc))], fill=_px(EM_LIT), width=1)
    # Nervura central + nervuras secundarias claras
    d.line([(sx, cy - int(10 * sc)), (sx, cy + int(10 * sc))], fill=_px(FL_SPEC if em_rim else FL_LIT))
    for ky_o, dx_l in ((-5, 8), (0, 9), (5, 7)):
        ky = cy + int(ky_o * sc)
        d.line([(sx, ky), (sx - int(dx_l * sc), ky - int(2 * sc))], fill=_px(FL_LIT))
        d.line([(sx, ky), (sx + int(dx_l * sc), ky - int(2 * sc))], fill=_px(FL_LIT))
        # Recortes sutis (fenestracoes) nas bordas em verde profundo em vez de faixas pretas grossas
        d.line([(sx - int((dx_l + 2) * sc), ky + 1), (sx - int((dx_l - 3) * sc), ky + 2)], fill=_px(FL_DEEP), width=1)
        d.line([(sx + int((dx_l + 2) * sc), ky + 1), (sx + int((dx_l - 3) * sc), ky + 2)], fill=_px(FL_DEEP), width=1)


def _draw_fern_cluster(d: PixelDraw, cx: int, cy: int, scale: float, sway: float, side: int = 1) -> None:
    """Desenha tufo de samambaias arqueadas com foliolos sombreados e pontas iluminadas."""
    for ang_d, flen, col_b, col_t in ((-52, 22, FL_DARK, FL_MID), (-26, 28, FL_MID, FL_LIT), (4, 24, FL_LIT, FL_SPEC)):
        ang = math.radians(ang_d * side + sway * 1.4)
        x1 = cx + math.sin(ang) * flen * scale
        y1 = cy - math.cos(ang) * flen * scale
        d.line([(cx, cy), (x1, y1)], fill=_px(col_b), width=2)
        for u in (0.28, 0.48, 0.68, 0.86):
            mx = cx + (x1 - cx) * u
            my = cy + (y1 - cy) * u
            lw = (4.8 - u * 2.2) * scale
            d.line([(mx - lw, my - 1), (mx + lw, my + 1)], fill=_px(col_t if u > 0.55 else col_b), width=2)


def _draw_gnarled_ancient_tree(img: PixelImage, base_x: int, base_y: int, top_y: int, lean: float = -1.0) -> None:
    """Desenha arvore ancestral retorcida com casca sulcada e raizes musgosas (fiel a Curupira!)."""
    d = PixelDraw(img)
    bark_ramp = (WOOD_DEEP, WOOD_DARK, WOOD_MID, WOOD_LIT)
    # Tronco sinuoso em 6 segmentos com casca espiralada
    pts = [
        (base_x, base_y, 14.0),
        (base_x + lean * 6, base_y - (base_y - top_y) * 0.22, 11.5),
        (base_x + lean * 2, base_y - (base_y - top_y) * 0.46, 9.5),
        (base_x + lean * 8, base_y - (base_y - top_y) * 0.72, 8.2),
        (base_x + lean * 14, top_y, 7.0),
    ]
    for i in range(len(pts) - 1):
        x0, y0, r0 = pts[i]
        x1, y1, r1 = pts[i + 1]
        draw_shaded_capsule(img, x0, y0, x1, y1, r0, r1, bark_ramp, (-0.5, -0.7), "bark", i * 9)
    # Raizes retorcidas ancoradas no solo com musgo
    for rx_off, ry_off in ((-32, 10), (-16, 14), (16, 12), (28, 8)):
        draw_shaded_capsule(img, base_x, base_y - 8, base_x + rx_off, base_y + ry_off, 5.5, 2.2, bark_ramp, (-0.4, -0.8), "bark", abs(rx_off))
        d.line([(base_x + rx_off * 0.2, base_y - 6), (base_x + rx_off * 0.85, base_y + ry_off - 2)], fill=_px(FL_MID), width=2)
        d.point((base_x + int(rx_off * 0.5), base_y + int(ry_off * 0.3) - 4), fill=_px(FL_SPEC))


def _draw_vitoria_regia(d: PixelDraw, cx: int, cy: int, rx: int, ry: int) -> None:
    """Desenha vitoria-regia brasileira com borda erguida, nervuras radiais e sombra na agua."""
    d.ellipse([cx - rx - 1, cy - ry + 2, cx + rx + 1, cy + ry + 4], fill=_px((6, 20, 24)))
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=_px(FL_DARK), outline=_px(OB_OUTLINE))
    d.ellipse([cx - rx + 2, cy - ry + 1, cx + rx - 2, cy + ry - 1], fill=_px(FL_MID))
    d.arc([cx - rx + 1, cy - ry + 1, cx + rx - 1, cy + ry - 1], 0, 180, fill=_px(FL_LIT), width=2)
    d.arc([cx - rx + 1, cy - ry + 1, cx + rx - 1, cy + ry - 1], 190, 350, fill=_px(FL_SPEC), width=1)
    for dx_r, dy_r in ((-rx + 4, 0), (rx - 4, 0), (-rx // 2, -ry + 2), (rx // 2, ry - 2)):
        d.line([(cx, cy), (cx + dx_r, cy + dy_r)], fill=_px(FL_LIT))
    d.polygon([(cx, cy), (cx + rx + 1, cy - 2), (cx + rx + 1, cy + 2)], fill=_px((12, 34, 40)))


def _draw_tufted_capim(d: PixelDraw, xs: Sequence[int], base_y: int, sway: float, tall: bool = True) -> None:
    """Desenha touceiras de capim-dourado do Cerrado ondulando no vento noturno."""
    for idx, x0 in enumerate(xs):
        blades = 7 if tall else 5
        for b in range(blades):
            h = (16 if tall else 11) + ((idx * 5 + b * 7) % 12)
            spread = (b - blades // 2) * 3.0
            tip_x = x0 + spread + sway * (0.85 + (b % 3) * 0.2)
            tip_y = base_y - h
            d.line([(x0 + spread * 0.25, base_y), (tip_x, tip_y)], fill=_px(GD_DARK if b % 2 == 0 else GD_MID))
            d.point((tip_x, tip_y), fill=_px(GD_SPEC if b % 2 == 0 else GD_LIT))


def _draw_sliced_water(
    img: PixelImage,
    y_top: int,
    y_bot: int,
    reflectors: Sequence[Tuple[int, int, Tuple[int, int, int]]],
    t: float,
) -> None:
    """Desenha agua noturna com reflexos fatiados em tiras horizontais oscilantes (`64-water.md`)."""
    w = img.width
    d = PixelDraw(img)
    for y in range(y_top, y_bot):
        rel = (y - y_top) / float(max(1, y_bot - y_top))
        col = (10, 32, 40) if rel < 0.35 else ((8, 24, 32) if rel < 0.72 else (6, 16, 24))
        d.line([(0, y), (w - 1, y)], fill=_px(col))
    # Linha luminosa na margem da agua
    d.line([(0, y_top), (w - 1, y_top)], fill=_px((38, 96, 102)))
    for rx, rw, rcol in reflectors:
        for row_i, y in enumerate(range(y_top + 2, y_bot - 1, 2)):
            rel = (y - y_top) / float(max(1, y_bot - y_top))
            w_row = max(4, int(round(rw * (1.0 - rel * 0.38))))
            shift = int(round(math.sin(t * 2.0 * math.pi + row_i * 0.85) * (2.6 + rel * 3.2)))
            x0 = max(1, rx - w_row // 2 + shift)
            x1 = min(w - 2, rx + w_row // 2 + shift)
            d.line([(x0, y), (x1, y)], fill=_px(rcol))
            if row_i % 3 == 0 and x1 - x0 > 6:
                d.line([(x0 + 3, y), (x1 - 3, y)], fill=_px(EM_CORE if rcol == EM_NEON else (188, 232, 218)))


def _draw_wet_flagstone_puddle(img: PixelImage, x0: int, y0: int, x1: int, y1: int, t: float) -> None:
    """Desenha lajes de pedra umidas refletindo o brilho esmeralda (cena do Boitata)."""
    d = PixelDraw(img)
    d.rectangle([x0, y0, x1, y1], fill=_px((12, 24, 28)), outline=_px(OB_OUTLINE))
    cx_p = (x0 + x1) // 2
    cy_p = (y0 + y1) // 2
    # Grade de lajes em perspectiva
    for r_i, y in enumerate(range(y0 + 3, y1 - 2, 7)):
        d.line([(x0 + 1, y), (x1 - 1, y)], fill=_px(OB_OUTLINE))
        step = 18 + r_i * 4
        for x in range(x0 + (r_i % 2) * 9, x1 - 4, step):
            d.line([(x, y), (x - 3, min(y1 - 1, y + 7))], fill=_px(OB_OUTLINE))
    # Reflexo esmeralda ondulante no piso molhado
    draw_bayer_glow_q(img, cx_p, cy_p, max(16, (y1 - y0)), EM_MID, EM_DEEP, 0.56, quantize_step=8, rx_scale=2.2)
    for s_i, sy in enumerate(range(y0 + 4, y1 - 3, 3)):
        shift = int(round(math.sin(t * 2.0 * math.pi + s_i * 0.9) * 3.0))
        hw = max(6, int((x1 - x0) * (0.28 - abs(sy - cy_p) / float(max(1, y1 - y0)) * 0.35)))
        d.line([(cx_p - hw + shift, sy), (cx_p + hw + shift, sy)], fill=_px(EM_NEON if s_i % 2 == 0 else EM_LIT))


def _draw_smoke_s(img: PixelImage, bx: int, by: int, height: int, t: float, col_lit: Tuple[int, int, int], col_mid: Tuple[int, int, int]) -> None:
    """Desenha pluma S continua e suave de fumaca sem circulos duros (`66-particles.md`)."""
    d = PixelDraw(img)
    for dy in range(0, height, 2):
        rel = dy / float(max(1, height))
        sx = bx + int(round(math.sin(rel * 5.2 - t * 2.0 * math.pi) * (2.6 + rel * 5.0)))
        sy = by - dy
        r = max(1, int(round(1.6 + rel * 3.0)))
        if (dy // 2) % 2 == 0 or rel < 0.62:
            d.ellipse([sx - r, sy - 1, sx + r, sy + 1], fill=_px(col_lit if rel < 0.42 else col_mid))


def _draw_hearth_fire_vfx(img: PixelImage, cx: int, base_y: int, w_half: int, h_max: int, t: float) -> None:
    """Desenha fogo vivo multi-camadas da forja/lareira de pedra + faiscas subindo."""
    d = PixelDraw(img)
    draw_bayer_glow_q(img, cx, base_y - h_max // 2, int(w_half * 2.4), BT_EMBER_MID, BT_EMBER_DEEP, 0.55, quantize_step=8)
    for idx, (ox, hw, hh, ph) in enumerate(((-w_half * 0.45, w_half * 0.52, h_max * 0.72, 0.0), (0.0, w_half * 0.68, h_max, 1.4), (w_half * 0.45, w_half * 0.5, h_max * 0.68, 2.8))):
        wh = math.sin(t * 4.0 * math.pi + ph) * 2.5
        fx = cx + ox
        d.polygon([(fx - hw, base_y), (fx + hw, base_y), (fx + wh, base_y - hh)], fill=_px(BT_EMBER_DEEP))
        d.polygon([(fx - hw * 0.72, base_y), (fx + hw * 0.72, base_y), (fx + wh * 0.8, base_y - hh * 0.78)], fill=_px(BT_EMBER_MID))
        d.polygon([(fx - hw * 0.42, base_y), (fx + hw * 0.42, base_y), (fx + wh * 0.5, base_y - hh * 0.52)], fill=_px(BT_EMBER_LIT))
        d.polygon([(fx - hw * 0.2, base_y), (fx + hw * 0.2, base_y), (fx + wh * 0.2, base_y - hh * 0.28)], fill=_px((255, 248, 212)))
    for k in range(4):
        lf = (t * 2.0 + k * 0.25) % 1.0
        sx = int(round(cx + math.sin(lf * 6.0 + k * 1.9) * (w_half * 0.7)))
        sy = int(round(base_y - h_max * 0.5 - lf * (h_max * 0.9)))
        d.point((sx, sy), fill=_px(BT_EMBER_LIT if lf < 0.5 else BT_EMBER_MID))


def _draw_hanging_emerald_lantern(img: PixelImage, ax: int, ay: int, rope_len: int, sway: float, pulse: float) -> None:
    """Desenha lanterna de ferro suspensa nas vigas da oficina balancando em pendulo com brilho verde."""
    d = PixelDraw(img)
    lx = int(round(ax + sway))
    ly = ay + rope_len
    d.line([(ax, ay), (lx, ly - 8)], fill=_px(OB_STONE_2))
    draw_bayer_glow_q(img, lx, ly, 16, EM_NEON, EM_DEEP, 0.34 + pulse * 0.14, quantize_step=8)
    d.polygon([(lx - 6, ly - 6), (lx + 6, ly - 6), (lx, ly - 10)], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
    d.rectangle([lx - 5, ly - 6, lx + 5, ly + 6], fill=_px(EM_OUT), outline=_px(OB_OUTLINE))
    d.rectangle([lx - 3, ly - 4, lx + 3, ly + 4], fill=_px(EM_NEON if pulse > 0.45 else EM_MID))
    d.rectangle([lx - 1, ly - 2, lx + 1, ly + 2], fill=_px(EM_CORE))
    d.line([(lx, ly - 6), (lx, ly + 6)], fill=_px(OB_STONE_0))
    d.rectangle([lx - 6, ly + 6, lx + 6, ly + 8], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))


def _draw_crystal_cluster(img: PixelImage, cx: int, base_y: int, scale: float, pulse: float) -> None:
    """Desenha aglomerado de cristais esmeralda facetados com brilho pulsante (Oficina)."""
    d = PixelDraw(img)
    draw_bayer_glow_q(img, cx, base_y - int(8 * scale), int(18 * scale), EM_NEON, EM_DEEP, 0.36 + pulse * 0.16, quantize_step=8)
    shards = ((-7, 11, -3), (7, 10, 3), (-3, 15, -1), (3, 14, 1), (0, 19, 0))
    for ox, sh, tilt in shards:
        x0 = cx + int(ox * scale)
        h_s = int(sh * scale)
        w_s = max(2, int(3.2 * scale))
        tx = x0 + int(tilt * scale)
        d.polygon([(x0 - w_s, base_y), (x0 + w_s, base_y), (tx, base_y - h_s)], fill=_px(EM_MID), outline=_px(OB_OUTLINE))
        d.polygon([(x0 - w_s + 1, base_y - 1), (x0, base_y - 1), (tx, base_y - h_s + 1)], fill=_px(EM_NEON if pulse > 0.4 else EM_LIT))
        d.line([(x0, base_y - 2), (tx, base_y - h_s + 2)], fill=_px(EM_CORE))


def _draw_device_240(img: PixelImage, x: int, y: int, icon_kind: str, pulse: float) -> None:
    """Desenha dispositivo pedra/obsidiana **Tokibi 240x240** com tela esmeralda e runas."""
    d = PixelDraw(img)
    draw_bayer_glow_q(img, x + 11, y + 8, 22, EM_NEON, EM_DEEP, 0.36 + pulse * 0.14, quantize_step=8)
    d.rounded_rectangle([x, y, x + 22, y + 19], radius=3, fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
    d.line([(x + 2, y + 1), (x + 20, y + 1)], fill=_px(OB_STONE_3))
    d.rectangle([x + 3, y + 3, x + 19, y + 14], fill=_px(EM_DEEP), outline=_px(EM_MID))
    d.rectangle([x + 4, y + 4, x + 18, y + 13], fill=_px((6, 46, 42)))
    c_i = EM_CORE if pulse > 0.55 else EM_NEON
    if icon_kind == "boitata":
        d.line([(x + 6, y + 11), (x + 9, y + 9), (x + 13, y + 11), (x + 15, y + 6)], fill=_px(c_i), width=2)
        d.point((x + 15, y + 5), fill=_px(BT_EMBER_LIT))
    else:
        d.polygon([(x + 11, y + 5), (x + 14, y + 10), (x + 11, y + 12), (x + 8, y + 10)], fill=_px(c_i))
        d.point((x + 11, y + 8), fill=_px(EM_CORE))
    # Botoes de pedra na moldura inferior
    for bx in (x + 6, x + 11, x + 16):
        d.point((bx, y + 16), fill=_px(GD_LIT if bx == x + 11 else OB_STONE_3))


def _draw_device_gadgets_35(img: PixelImage, cx: int, y: int, pulse: float) -> None:
    """Desenha **Tokibi Gadgets 3.5"** horizontal com grips dourados, botoes e barra verde-ciano."""
    d = PixelDraw(img)
    draw_bayer_glow_q(img, cx, y + 6, 22, (88, 232, 206), EM_DEEP, 0.34 + pulse * 0.12, quantize_step=8, rx_scale=1.6)
    d.rounded_rectangle([cx - 21, y, cx + 21, y + 13], radius=3, fill=_px(GD_MID), outline=_px(OB_OUTLINE))
    d.rectangle([cx - 15, y + 1, cx + 15, y + 12], fill=_px(OB_STONE_0), outline=_px(OB_OUTLINE))
    d.rectangle([cx - 13, y + 2, cx + 13, y + 11], fill=_px((8, 44, 46)), outline=_px(EM_MID))
    # D-pad esquerdo e botoes direitos
    d.line([(cx - 19, y + 6), (cx - 17, y + 6)], fill=_px(OB_OUTLINE))
    d.line([(cx - 18, y + 5), (cx - 18, y + 7)], fill=_px(OB_OUTLINE))
    d.point((cx + 18, y + 5), fill=_px(OB_OUTLINE))
    d.point((cx + 19, y + 7), fill=_px(OB_OUTLINE))
    bars = 3 + int(round(pulse * 3))
    for b_i in range(bars):
        bx = cx - 11 + b_i * 4
        d.rectangle([bx, y + 4, bx + 2, y + 9], fill=_px(EM_CORE if b_i == bars - 1 else (EM_NEON if b_i < 4 else (92, 238, 214))))


def _draw_device_totem(img: PixelImage, ax: int, ay: int, rope_len: int, sway: float, pulse: float) -> None:
    """Desenha **Tokibi Totem** vertical suspenso por corda com balanco pendular e cone de luz esmeralda."""
    d = PixelDraw(img)
    tx = int(round(ax + sway))
    ty = ay + rope_len
    d.line([(ax, ay), (tx, ty)], fill=_px(GD_DARK), width=1)
    d.point((ax, ay + 1), fill=_px(GD_MID))
    draw_bayer_glow_q(img, tx, ty + 12, 20, EM_NEON, EM_DEEP, 0.36 + pulse * 0.14, quantize_step=8)
    d.polygon([(tx, ty - 2), (tx + 5, ty + 2), (tx + 5, ty + 24), (tx, ty + 28), (tx - 5, ty + 24), (tx - 5, ty + 2)], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
    d.line([(tx - 4, ty + 3), (tx - 4, ty + 23)], fill=_px(GD_MID))
    d.line([(tx + 4, ty + 3), (tx + 4, ty + 23)], fill=_px(GD_DARK))
    d.rectangle([tx - 3, ty + 4, tx + 3, ty + 19], fill=_px(EM_DEEP), outline=_px(EM_MID))
    d.rectangle([tx - 2, ty + 6, tx + 2, ty + 16], fill=_px(EM_MID))
    d.rectangle([tx - 1, ty + 7, tx + 1, ty + 14], fill=_px(EM_CORE if pulse > 0.5 else EM_NEON))
    # Barra dupla inferior (amarelo + turquesa como na referencia!)
    d.rectangle([tx - 3, ty + 21, tx, ty + 22], fill=_px(GD_LIT))
    d.rectangle([tx + 1, ty + 21, tx + 3, ty + 22], fill=_px((64, 186, 210)))


def _draw_mushroom_cluster(img: PixelImage, cx: int, base_y: int, pulse: float) -> None:
    """Desenha grupo de 3 cogumelos bioluminescentes com chapeus curvados e halo ciano-esmeralda."""
    d = PixelDraw(img)
    draw_bayer_glow_q(img, cx, base_y - 5, 14, EM_LIT, EM_DEEP, 0.34 + pulse * 0.14, quantize_step=8)
    for ox, h_s, cap_r in ((-6, 6, 4), (0, 10, 6), (6, 5, 3)):
        mx = cx + ox
        d.rectangle([mx - 1, base_y - h_s, mx + 1, base_y], fill=_px((152, 224, 206)), outline=_px(OB_OUTLINE))
        d.chord([mx - cap_r, base_y - h_s - cap_r, mx + cap_r, base_y - h_s + 2], 180, 360, fill=_px(EM_MID if pulse < 0.5 else EM_LIT), outline=_px(OB_OUTLINE))
        d.point((mx - 1, base_y - h_s - cap_r + 2), fill=_px(EM_CORE))
        d.point((mx + 1, base_y - h_s - 2), fill=_px(EM_NEON))


def _draw_fireflies_winged(img: PixelImage, w: int, max_y: int, count: int, t: float, seed: int, frame_idx: int) -> None:
    """Desenha vaga-lumes dourados e esmeralda com asas e mini-halo flutuando em loop perfeito."""
    d = PixelDraw(img)
    for i in range(count):
        bx = (i * 83 + seed * 41) % max(1, w - 20) + 10
        by = (i * 47 + seed * 29) % max(16, max_y - 16) + 12
        fx = int(round(bx + math.sin(t * 2.0 * math.pi + i * 1.1) * 9.0))
        fy = int(round(by + math.cos(t * 2.0 * math.pi + i * 1.7) * 5.0))
        if 3 <= fx < w - 3 and 3 <= fy < max_y:
            is_gold = (i % 3 == 0)
            core = GD_SPEC if is_gold else EM_CORE
            halo = GD_LIT if is_gold else EM_NEON
            d.point((fx, fy), fill=_px(core))
            d.point((fx - 1, fy), fill=_px(halo))
            d.point((fx + 1, fy), fill=_px(halo))
            wy = fy - 1 if ((frame_idx + i) % 2 == 0) else fy
            d.point((fx - 2, wy), fill=_px((214, 244, 230)))
            d.point((fx + 2, wy), fill=_px((214, 244, 230)))


# ==============================================================================
# CONSTRUTORES DE FUNDO ESTATICO CACHEADOS — PANORAMAS 1100x144
# ==============================================================================
def _build_static_panorama(scene_id: str) -> PixelImage:
    """Constroi e armazena em cache a camada estatica detalhada `1100x144` de cada cena."""
    cached = _STATIC_PAN_CACHE.get(scene_id)
    if cached is not None:
        return cached

    img = PixelImage(PAN_W, PAN_H, (*OB_VOID, 255))
    d = PixelDraw(img)

    if scene_id == "guardiao_00_oficina_forja":
        # Interior aconchegante de pedra e vigas de madeira com janela noturna, estantes e lareira de forja!
        _sky_bands(img, ((0, (14, 18, 26)), (72, (20, 26, 36)), (144, (14, 16, 22))))
        # Alvenaria de pedra rustica na parede inteira
        for row_i, by in enumerate(range(12, 118, 12)):
            d.line([(0, by), (PAN_W - 1, by)], fill=_px((12, 15, 22)))
            for bx in range((row_i % 2) * 16, PAN_W, 32):
                d.line([(bx, by), (bx, by + 12)], fill=_px((12, 15, 22)))
                if (bx + by) % 5 == 0:
                    d.rectangle([bx + 2, by + 2, bx + 28, by + 10], fill=_px((24, 30, 42)))
        # Vigas inclinadas do teto + heras penduradas
        d.rectangle([0, 0, PAN_W - 1, 14], fill=_px(WOOD_DARK), outline=_px(OB_OUTLINE))
        d.line([(0, 12), (PAN_W - 1, 12)], fill=_px(WOOD_LIT))
        for vx in (70, 290, 550, 810, 1020):
            d.polygon([(vx - 12, 14), (vx + 12, 14), (vx + 4, 34), (vx - 4, 34)], fill=_px(WOOD_DEEP), outline=_px(OB_OUTLINE))
            for ivy_x in range(vx - 18, vx + 22, 5):
                ih = 8 + ((ivy_x * 7) % 18)
                d.line([(ivy_x, 14), (ivy_x + (ivy_x % 3) - 1, 14 + ih)], fill=_px(FL_MID), width=2)
                d.point((ivy_x, 14 + ih), fill=_px(FL_SPEC))
        # Janela noturna com estrelas (centro-direita)
        d.rectangle([616, 22, 674, 62], fill=_px((14, 34, 62)), outline=_px(WOOD_MID), width=2)
        d.line([(645, 22), (645, 62)], fill=_px(WOOD_MID), width=2)
        d.line([(616, 42), (674, 42)], fill=_px(WOOD_MID), width=2)
        for sx, sy in ((626, 30), (636, 35), (656, 29), (664, 52), (628, 51)):
            d.point((sx, sy), fill=_px(GD_SPEC))
        # Estante esquerda carregada de engrenagens, livros, cabos, console LED e grimorio aberto!
        d.rectangle([28, 22, 272, 114], fill=_px(WOOD_DEEP), outline=_px(OB_OUTLINE))
        d.rectangle([32, 26, 268, 112], fill=_px((24, 18, 18)))
        for sy in (52, 82, 110):
            d.rectangle([28, sy, 272, sy + 5], fill=_px(WOOD_MID), outline=_px(OB_OUTLINE))
            d.line([(30, sy + 1), (270, sy + 1)], fill=_px(WOOD_LIT))
        # Engrenagens mecanicas na prateleira superior
        for gx, gr in ((66, 11), (96, 8), (132, 10)):
            d.ellipse([gx - gr, 38 - gr, gx + gr, 38 + gr], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))
            d.ellipse([gx - gr // 2, 38 - gr // 2, gx + gr // 2, 38 + gr // 2], fill=_px((24, 18, 18)))
        # Console LED verde + cabos pendurados na prateleira do meio
        d.rectangle([166, 62, 224, 82], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
        for lx_c in range(172, 218, 8):
            d.rectangle([lx_c, 68, lx_c + 3, 72], fill=_px(EM_NEON if lx_c % 16 == 0 else GD_LIT))
        d.arc([100, 68, 168, 92], 0, 180, fill=_px(FL_LIT), width=2)
        # Grimorio aberto com runas circulares douradas + lupa
        d.polygon([(46, 108), (108, 104), (108, 86), (46, 90)], fill=_px((224, 212, 182)), outline=_px(OB_OUTLINE))
        d.polygon([(108, 104), (168, 108), (168, 90), (108, 86)], fill=_px((204, 192, 164)), outline=_px(OB_OUTLINE))
        d.ellipse([126, 91, 148, 103], outline=_px(GD_MID))
        d.ellipse([66, 93, 86, 103], outline=_px(GD_DARK))
        # Pergaminho tecnologico na parede central
        d.rectangle([318, 34, 374, 78], fill=_px((164, 152, 128)), outline=_px(OB_OUTLINE))
        d.ellipse([332, 44, 360, 70], outline=_px(FL_DARK))
        d.line([(346, 42), (346, 72)], fill=_px(FL_DARK))
        # Lareira/Forja de pedra em arco a direita (chama animada entra por cima!)
        d.rectangle([820, 14, 964, 114], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
        d.rectangle([858, 14, 926, 48], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))
        for cy in range(22, 110, 12):
            d.line([(822, cy), (962, cy)], fill=_px(OB_STONE_0))
        d.chord([846, 46, 938, 134], 180, 360, fill=_px((26, 14, 12)), outline=_px(OB_OUTLINE))
        d.arc([840, 40, 944, 134], 180, 360, fill=_px(OB_STONE_3), width=4)
        # Bancada de trabalho continua com pergaminhos, placa PCB verde e ferramentas
        d.rectangle([0, 112, PAN_W - 1, PAN_H - 1], fill=_px(WOOD_DARK), outline=_px(OB_OUTLINE))
        d.rectangle([0, 112, PAN_W - 1, 120], fill=_px(WOOD_MID), outline=_px(OB_OUTLINE))
        d.line([(0, 113), (PAN_W - 1, 113)], fill=_px(WOOD_LIT))
        # Pergaminhos com diagramas + PCB verde + alicate na bancada
        d.polygon([(352, 136), (446, 118), (476, 136), (382, 142)], fill=_px((214, 202, 170)), outline=_px(OB_OUTLINE))
        d.ellipse([402, 124, 424, 134], outline=_px(GD_MID))
        d.polygon([(588, 120), (674, 120), (688, 138), (576, 138)], fill=_px((214, 202, 170)), outline=_px(OB_OUTLINE))
        d.ellipse([616, 123, 648, 135], outline=_px(EM_MID))
        d.rectangle([702, 122, 744, 136], fill=_px(FL_DARK), outline=_px(OB_OUTLINE))
        d.line([(706, 128), (740, 128)], fill=_px(GD_LIT))
        # Barril esquerdo + suporte direito para os cristais esmeralda
        d.rounded_rectangle([8, 116, 62, 143], radius=4, fill=_px(WOOD_MID), outline=_px(OB_OUTLINE))
        d.line([(10, 126), (60, 126)], fill=_px(OB_STONE_2), width=2)
        d.rectangle([1012, 114, 1084, 143], fill=_px(WOOD_MID), outline=_px(OB_OUTLINE))

    elif scene_id == "guardiao_01_ruinas_boitata":
        _sky_bands(img, ((0, (7, 13, 22)), (48, (12, 32, 42)), (98, (20, 62, 64)), (144, (8, 22, 26))))
        _draw_crescent_moon(img, 938, 36, 22)
        _draw_distant_ruin_castle_and_jungle(img, 108, 11, ruin_positions=(536, 804), palm_positions=(148, 466, 728, 1024))
        _draw_gothic_ruin_arch(img, 208, 4, 116, 104, 18, with_moss=True, with_bromeliad=True, seed=11)
        _draw_gothic_ruin_arch(img, 424, 10, 116, 94, 16, with_moss=True, seed=14)
        _draw_fluted_column(img, 304, 10, 116, 14, with_moss=True, seed=12)
        _draw_fluted_column(img, 142, 64, 116, 11, broken_top=True, with_moss=True, seed=15)
        _draw_grounded_ruin_ledge(img, 0, 112, 520, PAN_H - 1, water_y=124, with_moss=True, seed=11)
        _draw_grounded_ruin_ledge(img, 860, 112, PAN_W - 1, PAN_H - 1, water_y=124, with_moss=True, seed=18)
        _draw_monstera_mastercraft(img, 58, 116, 1.05, 0.0, 1, em_rim=True)
        _draw_fern_cluster(d, 960, 118, 1.1, 0.0, -1)
        _draw_burgundy_bromeliad(img, 24, 142, 1.05)
        _draw_burgundy_bromeliad(img, 1072, 142, 1.05)

    elif scene_id == "guardiao_02_riacho_capivara":
        _sky_bands(img, ((0, (7, 15, 25)), (48, (12, 38, 48)), (96, (22, 68, 70)), (144, (8, 26, 30))))
        _draw_crescent_moon(img, 764, 34, 21)
        _draw_distant_ruin_castle_and_jungle(img, 104, 22, ruin_positions=(362, 644), palm_positions=(232, 488, 862))
        _draw_gothic_ruin_arch(img, 156, 6, 112, 88, 15, with_moss=True, with_bromeliad=True, seed=22)
        _draw_turned_balustrade(img, 898, 94, PAN_W - 1, PAN_H - 1, spacing=22, with_moss=True)
        _draw_grounded_ruin_ledge(img, 0, 112, 232, PAN_H - 1, water_y=120, with_moss=True, seed=21)
        _draw_grounded_ruin_ledge(img, 420, 110, 676, PAN_H - 1, water_y=120, with_moss=True, seed=24)
        _draw_monstera_mastercraft(img, 434, 104, 1.15, 0.0, 1, em_rim=True)
        _draw_monstera_mastercraft(img, 658, 106, 1.12, 0.0, -1, em_rim=True)
        _draw_monstera_mastercraft(img, 184, 96, 1.05, 0.0, 1, em_rim=False)
        _draw_burgundy_bromeliad(img, 22, 142, 1.08)
        _draw_burgundy_bromeliad(img, 1074, 142, 0.95)

    elif scene_id == "guardiao_03_cerrado_lobo_guara":
        _sky_bands(img, ((0, (7, 11, 22)), (48, (14, 28, 44)), (102, (24, 58, 64)), (144, (12, 22, 26))))
        _draw_crescent_moon(img, 326, 36, 23)
        _draw_distant_ruin_castle_and_jungle(img, 112, 33, ruin_positions=(210, 560), palm_positions=(116, 432, 650))
        d.rectangle([0, 112, PAN_W - 1, PAN_H - 1], fill=_px((13, 24, 24)))
        # Coluna quebrada no vale + pedra esquerda com musgo
        _draw_fluted_column(img, 542, 74, 134, 13, broken_top=True, with_moss=True, seed=34)
        _draw_grounded_ruin_ledge(img, 0, 112, 348, PAN_H - 1, with_moss=True, seed=31)
        # Balaustrada torneada direita + coluna + viga de pedra suspensa para o Tokibi Totem
        _draw_fluted_column(img, 966, 10, 106, 14, with_moss=True, seed=35)
        _draw_gothic_ruin_arch(img, 1036, 12, 116, 62, 14, with_moss=True, seed=36)
        _draw_turned_balustrade(img, 686, 98, PAN_W - 1, PAN_H - 1, spacing=22, with_moss=True)
        # Beiral de pedra no topo direito onde a corda do Totem se amarra
        d.rectangle([626, 0, PAN_W - 1, 16], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
        d.line([(628, 14), (PAN_W - 1, 14)], fill=_px(OB_STONE_0))
        for mx in range(632, PAN_W - 8, 6):
            d.rectangle([mx, 14, mx + 3, 18 + (mx % 7)], fill=_px(FL_MID))
        _draw_fern_cluster(d, 82, 124, 1.05, 0.0, 1)
        _draw_burgundy_bromeliad(img, 24, 142, 1.1)
        _draw_burgundy_bromeliad(img, 1072, 142, 0.95)

    elif scene_id == "guardiao_04_mata_curupira":
        _sky_bands(img, ((0, (6, 13, 22)), (48, (12, 34, 42)), (102, (20, 58, 56)), (144, (8, 22, 22))))
        _draw_crescent_moon(img, 706, 34, 21)
        _draw_distant_ruin_castle_and_jungle(img, 108, 44, ruin_positions=(442,), palm_positions=(362, 540, 810))
        _draw_gothic_ruin_arch(img, 132, 6, 114, 86, 15, with_moss=True, with_bromeliad=True, seed=44)
        # Arvore ancestral retorcida gigante a direita + beiral de pedra com corda do Totem
        _draw_gnarled_ancient_tree(img, 962, 124, 6, lean=-0.9)
        d.rectangle([768, 0, PAN_W - 1, 15], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
        # Chao da floresta + raiz gigante esquerda + rocha musgosa central para 240x240
        d.rectangle([0, 114, PAN_W - 1, PAN_H - 1], fill=_px((18, 34, 24)), outline=_px(OB_OUTLINE))
        d.polygon([(0, 102), (240, 106), (344, 120), (344, PAN_H - 1), (0, PAN_H - 1)], fill=_px(WOOD_DARK), outline=_px(OB_OUTLINE))
        d.line([(0, 102), (240, 106), (342, 120)], fill=_px(FL_LIT), width=3)
        _draw_grounded_ruin_ledge(img, 420, 112, 616, PAN_H - 1, with_moss=True, seed=45)
        _draw_monstera_mastercraft(img, 396, 106, 1.12, 0.0, 1, em_rim=True)
        _draw_monstera_mastercraft(img, 636, 108, 1.08, 0.0, -1, em_rim=True)
        _draw_fern_cluster(d, 1044, 122, 1.05, 0.0, -1)
        _draw_burgundy_bromeliad(img, 24, 142, 1.12)

    else:
        # Cena 5: Grande Altar Reunido dos 5 Guardioes
        _sky_bands(img, ((0, (7, 12, 22)), (48, (14, 34, 48)), (96, (22, 64, 66)), (144, (8, 22, 28))))
        _draw_crescent_moon(img, 550, 34, 24)
        _draw_distant_ruin_castle_and_jungle(img, 106, 55, ruin_positions=(342, 764), palm_positions=(186, 446, 654, 916))
        _draw_gothic_ruin_arch(img, 146, 8, 114, 78, 14, with_moss=True, with_bromeliad=True, seed=55)
        _draw_gothic_ruin_arch(img, 954, 8, 114, 78, 14, with_moss=True, seed=56)
        _draw_grounded_ruin_ledge(img, 0, 112, 346, PAN_H - 1, water_y=120, with_moss=True, seed=51)
        _draw_grounded_ruin_ledge(img, 452, 102, 648, PAN_H - 1, water_y=120, with_moss=True, seed=52)
        _draw_grounded_ruin_ledge(img, 754, 112, PAN_W - 1, PAN_H - 1, water_y=120, with_moss=True, seed=53)
        _draw_monstera_mastercraft(img, 366, 108, 0.95, 0.0, 1, em_rim=True)
        _draw_monstera_mastercraft(img, 734, 108, 0.95, 0.0, -1, em_rim=True)
        _draw_burgundy_bromeliad(img, 22, 142, 1.05)
        _draw_burgundy_bromeliad(img, 1074, 142, 1.05)

    _STATIC_PAN_CACHE[scene_id] = img
    return img


# ==============================================================================
# RENDERIZADOR PANORAMICO 1100x144 (CAMADA ESTATICA CACHEADA + VFX VIVOS)
# ==============================================================================
def render_guardian_panorama_frame(
    scene_id: str,
    frame_idx: int,
    total_frames: int = 16,
    include_companion: bool = True,
) -> PixelImage:
    """Renderiza quadro `1100x144` vivo com cache estatico, god rays, agua fatiada, hardware e VFX."""
    show_companion = include_companion
    t = (frame_idx % max(1, total_frames)) / float(max(1, total_frames))
    pulse = 0.5 + 0.5 * math.sin(t * 2.0 * math.pi)
    img = _build_static_panorama(scene_id).copy()
    d = PixelDraw(img)

    if scene_id == "guardiao_00_oficina_forja":
        # Forja viva + fumaca S da chamine + 2 lanternas esmeralda em pendulo + cristais + solda!
        _draw_hearth_fire_vfx(img, 892, 110, 26, 36, t)
        _draw_smoke_s(img, 892, 54, 42, t, (166, 178, 188), (82, 92, 102))
        sw_l = math.sin(t * 2.0 * math.pi) * 3.5
        _draw_hanging_emerald_lantern(img, 426, 14, 24, sw_l, pulse)
        _draw_hanging_emerald_lantern(img, 1004, 14, 22, -sw_l, 1.0 - pulse)
        _draw_crystal_cluster(img, 36, 120, 1.05, pulse)
        _draw_crystal_cluster(img, 1048, 118, 1.0, 1.0 - pulse)
        # Tokibi Artifice soldando cristal esmeralda flutuante + faiscas verdes + fumaca da solda
        if show_companion:
            spr = draw_tokibi_artifice_sprite(96, "working", frame_idx % 24, 24, 1)
            img.alpha_composite(spr, (482, 26))
        draw_bayer_glow_q(img, 558, 92, 26, EM_NEON, EM_DEEP, 0.44 + pulse * 0.14, quantize_step=8)
        d.polygon([(558, 82), (564, 92), (558, 102), (552, 92)], fill=_px(EM_CORE if pulse > 0.45 else EM_NEON), outline=_px(EM_OUT))
        for sp_i in range(6):
            ang = (t * 2.0 + sp_i / 6.0) * 2.0 * math.pi
            sx = int(round(558 + math.cos(ang) * (8 + (sp_i % 3) * 4)))
            sy = int(round(92 + math.sin(ang) * (5 + (sp_i % 2) * 3)))
            d.point((sx, sy), fill=_px(EM_CORE if sp_i % 2 == 0 else GD_SPEC))
        _draw_smoke_s(img, 558, 78, 46, t, (156, 186, 194), (78, 96, 104))

    elif scene_id == "guardiao_01_ruinas_boitata":
        _draw_stars_twinkle(img, 11, 56, 62, t)
        draw_god_rays_bayer(img, ((880, 38, 0.0), (924, 28, 1.6)), (182, 222, 198), t, slope=-0.55, y_max=118)
        _draw_wet_flagstone_puddle(img, 518, 112, 862, PAN_H - 1, t)
        _draw_device_240(img, 326, 98, "boitata", pulse)
        if show_companion:
            draw_bayer_glow_q(img, 246, 66, 44, EM_NEON, EM_DEEP, 0.36 + pulse * 0.12, quantize_step=8)
            spr = draw_boitata_sprite(96, "idle", frame_idx % 24, 24, 1)
            img.alpha_composite(spr, (206, 26))
        _draw_fireflies_winged(img, PAN_W, 128, 28, t, 12, frame_idx)

    elif scene_id == "guardiao_02_riacho_capivara":
        _draw_stars_twinkle(img, 22, 54, 62, t)
        draw_god_rays_bayer(img, ((720, 34, 0.4), (766, 24, 2.0)), (176, 226, 204), t, slope=-0.38, y_max=114)
        # Riacho esquerdo e direito com agua fatiada + vitorias-regias
        water_l = PixelImage(PAN_W, PAN_H, (0, 0, 0, 0))
        _draw_sliced_water(water_l, 112, PAN_H, ((326, 36, EM_MID), (764, 54, (132, 196, 182)), (552, 42, EM_NEON)), t)
        # Compõe agua apenas nas faixas abertas do riacho sem cobrir as margens aterradas
        img.paste(water_l.crop((232, 112, 420, PAN_H)), (232, 112))
        img.paste(water_l.crop((676, 112, 898, PAN_H)), (676, 112))
        _draw_vitoria_regia(d, 744, 126, 28, 7)
        _draw_vitoria_regia(d, 818, 134, 22, 5)
        _draw_vitoria_regia(d, 316, 130, 24, 6)
        if show_companion:
            draw_bayer_glow_q(img, 548, 50, 38, EM_NEON, EM_DEEP, 0.36 + pulse * 0.10, quantize_step=8)
            spr = draw_capivara_sprite(96, "idle", frame_idx % 24, 24, 1)
            img.alpha_composite(spr, (500, 28))
        _draw_device_gadgets_35(img, 548, 114, pulse)
        _draw_fireflies_winged(img, PAN_W, 132, 30, t, 23, frame_idx)

    elif scene_id == "guardiao_03_cerrado_lobo_guara":
        _draw_stars_twinkle(img, 33, 64, 66, t)
        draw_god_rays_bayer(img, ((296, 36, 0.5), (344, 28, 2.2)), (184, 224, 206), t, slope=0.42, y_max=118)
        sw_g = math.sin(t * 2.0 * math.pi) * 3.0
        _draw_tufted_capim(d, (118, 168, 224, 284, 376, 444, 608), 132, sw_g, tall=True)
        _draw_device_totem(img, 654, 16, 36, math.sin(t * 2.0 * math.pi) * 3.2, pulse)
        if show_companion:
            draw_bayer_glow_q(img, 766, 68, 30, EM_MID, EM_DEEP, 0.28 + pulse * 0.10, quantize_step=8)
            spr = draw_lobo_guara_sprite(96, "idle", frame_idx % 24, 24, -1)
            img.alpha_composite(spr, (734, 16))
        _draw_fireflies_winged(img, PAN_W, 132, 28, t, 34, frame_idx)

    elif scene_id == "guardiao_04_mata_curupira":
        _draw_stars_twinkle(img, 44, 52, 62, t)
        draw_god_rays_bayer(img, ((674, 34, 0.8), (718, 26, 2.5)), (178, 224, 198), t, slope=-0.42, y_max=118)
        _draw_device_totem(img, 804, 15, 34, math.sin(t * 2.0 * math.pi) * 2.8, pulse)
        _draw_device_240(img, 502, 100, "curupira", pulse)
        # Sementes douradas luminosas brilhando nas raizes e chao da floresta
        for s_i, (sx, sy) in enumerate(((468, 126), (546, 124), (584, 128), (748, 128), (854, 120), (924, 106), (948, 86), (956, 68))):
            p_s = 0.5 + 0.5 * math.sin(t * 2.0 * math.pi + s_i * 0.9)
            d.rectangle([sx, sy, sx + 2, sy + 2], fill=_px(GD_SPEC if p_s > 0.45 else GD_MID))
        _draw_mushroom_cluster(img, 896, 128, pulse)
        _draw_mushroom_cluster(img, 1024, 132, 1.0 - pulse)
        if show_companion:
            draw_bayer_glow_q(img, 264, 68, 42, EM_NEON, EM_DEEP, 0.40 + pulse * 0.12, quantize_step=8)
            spr = draw_curupira_sprite(96, "idle", frame_idx % 24, 24, 1)
            img.alpha_composite(spr, (206, 24))
        _draw_fireflies_winged(img, PAN_W, 132, 30, t, 45, frame_idx)

    else:
        # Cena 5: Santuario Reunido — Agua espelhada, 5 Guardioes, filamentos esmeralda, 3 dispositivos!
        _draw_stars_twinkle(img, 55, 68, 62, t)
        draw_god_rays_bayer(img, ((518, 36, 0.0), (558, 36, 1.8)), (184, 232, 210), t, slope=0.0, y_max=112)
        water_c = PixelImage(PAN_W, PAN_H, (0, 0, 0, 0))
        _draw_sliced_water(water_c, 112, PAN_H, ((400, 32, EM_MID), (550, 56, EM_NEON), (700, 32, (132, 206, 192))), t)
        img.paste(water_c.crop((346, 112, 452, PAN_H)), (346, 112))
        img.paste(water_c.crop((648, 112, 754, PAN_H)), (648, 112))
        _draw_vitoria_regia(d, 404, 128, 22, 5)
        _draw_vitoria_regia(d, 698, 130, 22, 5)
        # Altar runico central + filamentos de energia esmeralda conectando todos os guardioes
        draw_bayer_glow_q(img, 550, 74, 48, EM_NEON, EM_DEEP, 0.42 + pulse * 0.14, quantize_step=8)
        d.polygon([(550, 108), (558, 118), (550, 128), (542, 118)], fill=_px(EM_CORE if pulse > 0.5 else EM_NEON), outline=_px(EM_OUT))
        for tx_e in (128, 278, 822, 976):
            for s_k in range(14):
                u = (s_k / 14.0 + t) % 1.0
                lx = int(round(550 + (tx_e - 550) * u))
                ly = int(round(88 - math.sin(u * math.pi) * 28 + 14 * u))
                d.rectangle([lx, ly, lx + 1, ly + 1], fill=_px(EM_CORE if s_k % 3 == 0 else EM_NEON))
        _draw_device_240(img, 206, 100, "boitata", pulse)
        _draw_device_gadgets_35(img, 886, 108, pulse)
        _draw_device_totem(img, 996, 8, 28, math.sin(t * 2.0 * math.pi) * 2.5, pulse)
        if show_companion:
            img.alpha_composite(draw_boitata_sprite(96, "idle", frame_idx % 24, 24, 1), (82, 28))
            img.alpha_composite(draw_curupira_sprite(96, "idle", frame_idx % 24, 24, 1), (228, 28))
            img.alpha_composite(draw_tokibi_artifice_sprite(96, "cast", frame_idx % 24, 24, 1), (502, 18))
            img.alpha_composite(draw_capivara_sprite(96, "idle", frame_idx % 24, 24, -1), (776, 30))
            img.alpha_composite(draw_lobo_guara_sprite(96, "idle", frame_idx % 24, 24, -1), (924, 26))
        _draw_fireflies_winged(img, PAN_W, 134, 38, t, 56, frame_idx)

    return img


# ==============================================================================
# CONSTRUTORES ESTATICOS CACHEADOS — WALLPAPERS 16:9 (320x180 -> 640x360)
# ==============================================================================
def _build_static_wallpaper(scene_idx: int) -> PixelImage:
    """Constroi e armazena em cache a camada estatica detalhada `320x180` de cada conceito 16:9."""
    cached = _STATIC_WP_CACHE.get(scene_idx)
    if cached is not None:
        return cached

    img = PixelImage(WP_W, WP_H, (*OB_VOID, 255))
    d = PixelDraw(img)

    if scene_idx == 0:
        # Imagem 0: Oficina do Artifice (fiel a media_1795864693877_b6863619.jpg!)
        _sky_bands(img, ((0, (14, 18, 26)), (96, (20, 26, 36)), (180, (12, 14, 20))))
        for row_i, by in enumerate(range(14, 136, 11)):
            d.line([(0, by), (WP_W - 1, by)], fill=_px((12, 15, 22)))
            for bx in range((row_i % 2) * 14, WP_W, 28):
                d.line([(bx, by), (bx, by + 11)], fill=_px((12, 15, 22)))
        # Vigas inclinadas do teto + hera verde
        d.line([(0, 24), (112, 0)], fill=_px(WOOD_MID), width=7)
        d.line([(208, 0), (319, 26)], fill=_px(WOOD_MID), width=7)
        d.rectangle([0, 48, WP_W - 1, 56], fill=_px(WOOD_DARK), outline=_px(OB_OUTLINE))
        for ix in (14, 24, 86, 98, 154, 166, 302, 310):
            ih = 16 + ((ix * 7) % 18)
            d.line([(ix, 16 if ix < 110 else 48), (ix + (ix % 3) - 1, (16 if ix < 110 else 48) + ih)], fill=_px(FL_MID), width=2)
            d.point((ix, (16 if ix < 110 else 48) + ih), fill=_px(FL_SPEC))
        # Janela estrelada no alto centro-direita
        d.rectangle([204, 8, 236, 40], fill=_px((16, 38, 68)), outline=_px(WOOD_MID), width=2)
        d.line([(220, 8), (220, 40)], fill=_px(WOOD_MID), width=2)
        d.line([(204, 24), (236, 24)], fill=_px(WOOD_MID), width=2)
        for sx, sy in ((210, 14), (228, 16), (212, 31), (229, 32)):
            d.point((sx, sy), fill=_px(GD_SPEC))
        # Estante esquerda cheia de engrenagens, livros, cabos, console LED e grimorio aberto!
        d.rectangle([10, 32, 116, 134], fill=_px(WOOD_DEEP), outline=_px(OB_OUTLINE))
        for sy in (58, 84, 110):
            d.rectangle([10, sy, 116, sy + 4], fill=_px(WOOD_MID), outline=_px(OB_OUTLINE))
            d.line([(12, sy + 1), (114, sy + 1)], fill=_px(WOOD_LIT))
        # Prateleira 1: engrenagens + caixas metalicas + livros inclinados
        for gx, gy, gr in ((30, 45, 9), (56, 48, 7)):
            d.ellipse([gx - gr, gy - gr, gx + gr, gy + gr], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))
            d.ellipse([gx - gr // 2, gy - gr // 2, gx + gr // 2, gy + gr // 2], fill=_px(WOOD_DEEP))
        d.rectangle([72, 40, 94, 57], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
        d.rectangle([97, 38, 103, 57], fill=_px(FL_MID), outline=_px(OB_OUTLINE))
        d.rectangle([104, 41, 110, 57], fill=_px(GD_DARK), outline=_px(OB_OUTLINE))
        # Prateleira 2: console com LEDs verdes + cabos + bobina cobre
        d.rectangle([18, 66, 56, 83], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
        for lx_e in range(22, 52, 6):
            d.rectangle([lx_e, 71, lx_e + 2, 74], fill=_px(EM_NEON if lx_e % 12 == 0 else GD_LIT))
        d.arc([48, 72, 92, 92], 0, 180, fill=_px(FL_LIT), width=2)
        d.rectangle([80, 68, 108, 83], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))
        d.point((86, 74), fill=_px(EM_NEON))
        d.point((94, 74), fill=_px(BT_EMBER_MID))
        # Grimorio aberto com runas circulares douradas + frascos
        d.polygon([(8, 128), (44, 124), (44, 100), (8, 104)], fill=_px((224, 212, 182)), outline=_px(OB_OUTLINE))
        d.polygon([(44, 124), (76, 128), (76, 104), (44, 100)], fill=_px((204, 192, 164)), outline=_px(OB_OUTLINE))
        d.ellipse([50, 107, 68, 119], outline=_px(GD_MID))
        d.line([(59, 105), (59, 121)], fill=_px(GD_DARK))
        d.ellipse([16, 108, 34, 120], outline=_px(GD_DARK))
        d.rectangle([84, 114, 92, 128], fill=_px(EM_MID), outline=_px(OB_OUTLINE))
        d.rectangle([96, 110, 106, 128], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))
        # Pergaminho tecnologico na parede central
        d.rectangle([126, 60, 158, 92], fill=_px((156, 144, 122)), outline=_px(OB_OUTLINE))
        d.ellipse([133, 67, 151, 85], outline=_px(FL_DARK))
        d.line([(142, 65), (142, 87)], fill=_px(FL_DARK))
        # Forja / lareira de pedra direita + espalho quente nas pedras
        d.rectangle([232, 54, 304, 136], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
        d.rectangle([250, 12, 286, 56], fill=_px(OB_STONE_2), outline=_px(OB_OUTLINE))
        for cy_f in range(20, 130, 10):
            d.line([(234, cy_f), (302, cy_f)], fill=_px(OB_STONE_0))
        d.chord([242, 78, 294, 148], 180, 360, fill=_px((26, 14, 12)), outline=_px(OB_OUTLINE))
        d.arc([238, 74, 298, 148], 180, 360, fill=_px(OB_STONE_3), width=3)
        # Encosto da cadeira de madeira atras do Tokibi
        d.rectangle([212, 92, 240, 134], fill=_px(WOOD_MID), outline=_px(OB_OUTLINE))
        d.line([(214, 94), (238, 94)], fill=_px(WOOD_LIT))

    elif scene_idx == 1:
        # Imagem 1: Ruinas do Boitata (fiel a media_1795869221318_596a8091.jpg!)
        _sky_bands(img, ((0, (7, 13, 22)), (62, (12, 34, 44)), (128, (20, 62, 64)), (180, (8, 22, 26))))
        _draw_crescent_moon(img, 262, 38, 20)
        _draw_distant_ruin_castle_and_jungle(img, 134, 11, ruin_positions=(202,), palm_positions=(24, 184, 232))
        _draw_gothic_ruin_arch(img, 74, 4, 138, 56, 13, with_moss=True, seed=11)
        _draw_gothic_ruin_arch(img, 142, 10, 138, 48, 12, with_moss=True, with_bromeliad=True, seed=14)
        _draw_fluted_column(img, 114, 14, 144, 12, with_moss=True, seed=12)
        _draw_fluted_column(img, 54, 92, 144, 10, broken_top=True, with_moss=True, seed=15)
        _draw_grounded_ruin_ledge(img, 24, 142, 172, WP_H - 1, with_moss=True, seed=11)
        _draw_fern_cluster(d, 16, 156, 1.1, 0.0, 1)
        _draw_fern_cluster(d, 306, 156, 1.1, 0.0, -1)
        _draw_burgundy_bromeliad(img, 18, 178, 1.05)
        _draw_burgundy_bromeliad(img, 302, 124, 0.72)

    elif scene_idx == 2:
        # Imagem 2: Riacho da Capivara (fiel a media_1795869221315_3c3c80a9.jpg!)
        _sky_bands(img, ((0, (7, 15, 25)), (64, (12, 38, 48)), (128, (22, 68, 70)), (180, (8, 26, 30))))
        _draw_crescent_moon(img, 212, 38, 21)
        _draw_distant_ruin_castle_and_jungle(img, 126, 22, ruin_positions=(134,), palm_positions=(104, 246))
        _draw_gothic_ruin_arch(img, 58, 4, 132, 48, 12, with_moss=True, with_bromeliad=True, seed=22)
        _draw_grounded_ruin_ledge(img, 0, 142, 106, WP_H - 1, water_y=146, with_moss=True, seed=21)
        _draw_grounded_ruin_ledge(img, 116, 142, 206, WP_H - 1, water_y=148, with_moss=True, seed=24)
        _draw_turned_balustrade(img, 244, 122, WP_W - 1, WP_H - 1, spacing=20, with_moss=True)
        _draw_monstera_mastercraft(img, 58, 104, 1.1, 0.0, 1, em_rim=False)
        _draw_monstera_mastercraft(img, 124, 114, 1.15, 0.0, 1, em_rim=True)
        _draw_monstera_mastercraft(img, 198, 120, 1.08, 0.0, -1, em_rim=True)
        _draw_burgundy_bromeliad(img, 18, 178, 1.05)

    elif scene_idx == 3:
        # Imagem 3: Cerrado do Lobo-Guara (fiel a media_1795869221313_32ac793e.jpg!)
        _sky_bands(img, ((0, (7, 11, 22)), (62, (14, 28, 44)), (128, (24, 58, 64)), (180, (12, 22, 26))))
        _draw_crescent_moon(img, 100, 42, 22)
        _draw_distant_ruin_castle_and_jungle(img, 136, 33, ruin_positions=(56,), palm_positions=(26, 86, 154))
        d.rectangle([0, 136, WP_W - 1, WP_H - 1], fill=_px((13, 24, 24)))
        _draw_fluted_column(img, 158, 110, 176, 12, broken_top=True, with_moss=True, seed=34)
        _draw_grounded_ruin_ledge(img, 0, 144, 112, WP_H - 1, with_moss=True, seed=31)
        _draw_fluted_column(img, 268, 22, 130, 13, with_moss=True, seed=35)
        _draw_gothic_ruin_arch(img, 308, 28, 134, 42, 10, with_moss=True, seed=36)
        _draw_turned_balustrade(img, 190, 124, WP_W - 1, WP_H - 1, spacing=20, with_moss=True)
        # Beiral de pedra superior direito sustentando a corda do Tokibi Totem
        d.rectangle([176, 0, WP_W - 1, 22], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
        for mx in range(180, WP_W - 4, 5):
            d.rectangle([mx, 20, mx + 3, 24 + (mx % 7)], fill=_px(FL_MID))
        _draw_fern_cluster(d, 18, 154, 1.0, 0.0, 1)
        _draw_burgundy_bromeliad(img, 18, 178, 1.05)

    elif scene_idx == 4:
        # Imagem 4: Mata do Curupira (fiel a media_1795869221308_38a244a9.jpg!)
        _sky_bands(img, ((0, (6, 13, 22)), (62, (12, 34, 42)), (128, (20, 58, 56)), (180, (8, 22, 22))))
        _draw_crescent_moon(img, 208, 36, 20)
        _draw_distant_ruin_castle_and_jungle(img, 132, 44, ruin_positions=(130,), palm_positions=(26, 154, 214))
        _draw_gothic_ruin_arch(img, 54, 4, 134, 48, 12, with_moss=True, with_bromeliad=True, seed=44)
        _draw_gnarled_ancient_tree(img, 274, 158, 14, lean=-0.9)
        # Beiral de pedra + galhos e folhagens no topo direito
        d.rectangle([226, 4, WP_W - 1, 20], fill=_px(OB_STONE_1), outline=_px(OB_OUTLINE))
        for mx in range(230, WP_W - 4, 5):
            d.rectangle([mx, 18, mx + 3, 22 + (mx % 9)], fill=_px(FL_MID))
        # Chao da floresta sombreado em camadas + raiz gigante esquerda + rocha musgosa central
        d.rectangle([0, 134, WP_W - 1, WP_H - 1], fill=_px((15, 30, 22)), outline=_px(OB_OUTLINE))
        d.polygon([(192, 179), (236, 148), (274, 144), (319, 156), (319, 179)], fill=_px(WOOD_DEEP), outline=_px(OB_OUTLINE))
        d.line([(208, 168), (252, 150), (288, 148)], fill=_px(FL_MID), width=2)
        d.polygon([(0, 124), (84, 130), (124, 146), (124, 179), (0, 179)], fill=_px(WOOD_DARK), outline=_px(OB_OUTLINE))
        d.line([(0, 124), (84, 130), (122, 146)], fill=_px(FL_LIT), width=3)
        _draw_grounded_ruin_ledge(img, 126, 138, 196, WP_H - 1, with_moss=True, seed=45)
        _draw_monstera_mastercraft(img, 126, 108, 1.0, 0.0, 1, em_rim=True)
        _draw_monstera_mastercraft(img, 204, 120, 0.96, 0.0, -1, em_rim=True)
        _draw_fern_cluster(d, 308, 178, 1.25, 0.0, -1)
        _draw_fern_cluster(d, 14, 144, 0.95, 0.0, 1)
        _draw_burgundy_bromeliad(img, 18, 178, 1.05)

    else:
        # Imagem 5: Altar Reunido dos 5 Guardioes
        _sky_bands(img, ((0, (7, 12, 22)), (62, (14, 34, 48)), (126, (22, 64, 66)), (180, (8, 22, 28))))
        _draw_crescent_moon(img, 160, 36, 22)
        _draw_distant_ruin_castle_and_jungle(img, 128, 55, ruin_positions=(104, 218), palm_positions=(34, 134, 190, 286))
        _draw_gothic_ruin_arch(img, 54, 10, 132, 42, 10, with_moss=True, with_bromeliad=True, seed=55)
        _draw_gothic_ruin_arch(img, 266, 10, 132, 42, 10, with_moss=True, seed=56)
        _draw_grounded_ruin_ledge(img, 0, 132, 108, 162, water_y=156, with_moss=True, seed=51)
        _draw_grounded_ruin_ledge(img, 124, 118, 196, 162, water_y=156, with_moss=True, seed=52)
        _draw_grounded_ruin_ledge(img, 212, 132, WP_W - 1, 162, water_y=156, with_moss=True, seed=53)
        _draw_burgundy_bromeliad(img, 16, 178, 0.92)
        _draw_burgundy_bromeliad(img, 304, 178, 0.92)

    _STATIC_WP_CACHE[scene_idx] = img
    return img


# ==============================================================================
# CONCEITOS 16:9 WALLPAPER ENGINE (320x180 -> 640x360)
# ==============================================================================
def render_wallpaper_16x9_scene(scene_idx: int, frame_idx: int, total_frames: int = 16) -> PixelImage:
    """Renderiza conceito animado `320x180` (`16:9`) Mastercraft v2 com camera travada e 4 camadas VFX."""
    t = (frame_idx % max(1, total_frames)) / float(max(1, total_frames))
    pulse = 0.5 + 0.5 * math.sin(t * 2.0 * math.pi)
    img = _build_static_wallpaper(scene_idx).copy()
    d = PixelDraw(img)

    if scene_idx == 0:
        _draw_hearth_fire_vfx(img, 268, 132, 18, 30, t)
        _draw_smoke_s(img, 268, 76, 46, t, (166, 178, 188), (82, 92, 102))
        sw_l = math.sin(t * 2.0 * math.pi) * 2.6
        _draw_hanging_emerald_lantern(img, 124, 10, 22, sw_l, pulse)
        _draw_hanging_emerald_lantern(img, 290, 14, 24, -sw_l, 1.0 - pulse)
        # Tokibi Artifice sentado ATRAS da bancada (recortado pela mesa em primeiro plano!)
        spr_tk = draw_tokibi_artifice_sprite(96, "working", frame_idx % 24, 24, -1)
        img.alpha_composite(spr_tk, (162, 64))
        # Bancada de trabalho em primeiro plano cobrindo o corpo inferior do Tokibi (profundidade real!)
        d.polygon([(22, 134), (298, 134), (319, 179), (0, 179)], fill=_px(WOOD_DARK), outline=_px(OB_OUTLINE))
        d.line([(24, 136), (296, 136)], fill=_px(WOOD_LIT), width=2)
        d.polygon([(58, 142), (126, 142), (114, 166), (44, 166)], fill=_px((214, 202, 170)), outline=_px(OB_OUTLINE))
        d.ellipse([76, 147, 98, 159], outline=_px(GD_MID))
        d.line([(62, 153), (112, 153)], fill=_px(GD_DARK))
        d.polygon([(142, 144), (212, 144), (200, 172), (130, 172)], fill=_px((214, 202, 170)), outline=_px(OB_OUTLINE))
        d.ellipse([156, 150, 186, 166], outline=_px(EM_MID))
        d.line([(171, 148), (171, 168)], fill=_px(GD_LIT))
        d.rectangle([216, 156, 250, 172], fill=_px(FL_DARK), outline=_px(OB_OUTLINE))
        d.line([(220, 162), (246, 162)], fill=_px(EM_NEON))
        # Lupa de bancada + suporte de solda + barril com cristais + frascos
        d.ellipse([118, 122, 132, 136], fill=_px((78, 118, 126)), outline=_px(OB_STONE_3))
        d.line([(125, 136), (120, 146)], fill=_px(OB_STONE_2), width=2)
        d.rounded_rectangle([0, 148, 38, 179], radius=4, fill=_px(WOOD_MID), outline=_px(OB_OUTLINE))
        d.line([(2, 160), (36, 160)], fill=_px(OB_STONE_2), width=2)
        d.rectangle([264, 154, 276, 174], fill=_px((46, 148, 158)), outline=_px(OB_OUTLINE))
        d.rectangle([280, 150, 292, 174], fill=_px(FL_LIT), outline=_px(OB_OUTLINE))
        _draw_crystal_cluster(img, 18, 150, 0.95, pulse)
        _draw_crystal_cluster(img, 306, 166, 0.85, 1.0 - pulse)
        # Cristal esmeralda flutuante sob a solda do Tokibi + faiscas + fumaca S
        draw_bayer_glow_q(img, 186, 134, 24, EM_NEON, EM_DEEP, 0.48 + pulse * 0.14, quantize_step=8)
        d.polygon([(186, 124), (191, 134), (186, 142), (181, 134)], fill=_px(EM_CORE if pulse > 0.45 else EM_NEON), outline=_px(EM_OUT))
        for sp_i in range(6):
            ang = (t * 2.0 + sp_i / 6.0) * 2.0 * math.pi
            d.point((int(186 + math.cos(ang) * 9), int(134 + math.sin(ang) * 5)), fill=_px(EM_CORE if sp_i % 2 == 0 else GD_SPEC))
        _draw_smoke_s(img, 152, 134, 62, t, (156, 186, 194), (78, 96, 104))

    elif scene_idx == 1:
        _draw_stars_twinkle(img, 11, 30, 74, t)
        draw_god_rays_bayer(img, ((238, 28, 0.0), (266, 22, 1.8)), (182, 222, 198), t, slope=-0.55, y_max=142)
        _draw_wet_flagstone_puddle(img, 170, 142, WP_W - 1, WP_H - 1, t)
        _draw_device_240(img, 76, 134, "boitata", pulse)
        draw_bayer_glow_q(img, 76, 86, 40, EM_NEON, EM_DEEP, 0.36 + pulse * 0.14, quantize_step=8)
        spr_bt = draw_boitata_sprite(96, "idle", frame_idx % 24, 24, 1)
        img.alpha_composite(spr_bt, (32, 48))
        _draw_fireflies_winged(img, WP_W, 146, 20, t, 12, frame_idx)

    elif scene_idx == 2:
        _draw_stars_twinkle(img, 22, 30, 72, t)
        draw_god_rays_bayer(img, ((194, 26, 0.4), (222, 20, 2.0)), (176, 226, 204), t, slope=-0.38, y_max=136)
        water = PixelImage(WP_W, WP_H, (0, 0, 0, 0))
        _draw_sliced_water(water, 132, WP_H, ((160, 28, EM_MID), (218, 32, (132, 196, 182))), t)
        img.paste(water.crop((106, 132, 116, WP_H)), (106, 132))
        img.paste(water.crop((206, 132, 244, WP_H)), (206, 132))
        _draw_vitoria_regia(d, 222, 152, 24, 6)
        _draw_vitoria_regia(d, 212, 168, 28, 7)
        draw_bayer_glow_q(img, 160, 82, 36, EM_NEON, EM_DEEP, 0.36 + pulse * 0.12, quantize_step=8)
        spr_cp = draw_capivara_sprite(96, "turn", frame_idx % 24, 24, 1)
        img.alpha_composite(spr_cp, (112, 56))
        _draw_device_gadgets_35(img, 160, 144, pulse)
        _draw_fireflies_winged(img, WP_W, 152, 22, t, 23, frame_idx)

    elif scene_idx == 3:
        _draw_stars_twinkle(img, 33, 36, 82, t)
        draw_god_rays_bayer(img, ((82, 26, 0.6), (110, 20, 2.2)), (184, 224, 206), t, slope=0.40, y_max=138)
        sw_g = math.sin(t * 2.0 * math.pi) * 2.6
        _draw_tufted_capim(d, (26, 58, 92, 128), 166, sw_g, tall=True)
        _draw_device_totem(img, 186, 22, 38, math.sin(t * 2.0 * math.pi) * 2.6, pulse)
        draw_bayer_glow_q(img, 242, 84, 28, EM_MID, EM_DEEP, 0.28 + pulse * 0.10, quantize_step=8)
        spr_lg = draw_lobo_guara_sprite(96, "idle", frame_idx % 24, 24, -1)
        img.alpha_composite(spr_lg, (206, 36))
        _draw_fireflies_winged(img, WP_W, 148, 20, t, 34, frame_idx)

    elif scene_idx == 4:
        _draw_stars_twinkle(img, 44, 28, 72, t)
        draw_god_rays_bayer(img, ((190, 26, 0.8), (218, 20, 2.5)), (178, 224, 198), t, slope=-0.42, y_max=136)
        _draw_device_totem(img, 238, 22, 38, math.sin(t * 2.0 * math.pi) * 2.4, pulse)
        _draw_device_240(img, 146, 126, "curupira", pulse)
        for s_i, (sx, sy) in enumerate(((138, 152), (178, 148), (222, 154), (244, 146), (264, 124), (274, 102))):
            p_s = 0.5 + 0.5 * math.sin(t * 2.0 * math.pi + s_i * 0.9)
            d.rectangle([sx, sy, sx + 2, sy + 2], fill=_px(GD_SPEC if p_s > 0.45 else GD_MID))
        _draw_mushroom_cluster(img, 294, 158, pulse)
        _draw_mushroom_cluster(img, 250, 162, 1.0 - pulse)
        draw_bayer_glow_q(img, 96, 98, 38, EM_NEON, EM_DEEP, 0.40 + pulse * 0.12, quantize_step=8)
        spr_cr = draw_curupira_sprite(96, "idle", frame_idx % 24, 24, 1)
        img.alpha_composite(spr_cr, (34, 48))
        _draw_fireflies_winged(img, WP_W, 148, 22, t, 45, frame_idx)

    else:
        _draw_stars_twinkle(img, 55, 38, 74, t)
        draw_god_rays_bayer(img, ((144, 24, 0.0), (168, 24, 1.8)), (184, 232, 210), t, slope=0.0, y_max=132)
        water = PixelImage(WP_W, WP_H, (0, 0, 0, 0))
        _draw_sliced_water(water, 148, WP_H, ((78, 28, EM_MID), (160, 44, EM_NEON), (242, 28, (132, 206, 192))), t)
        img.paste(water.crop((0, 158, WP_W, WP_H)), (0, 158))
        img.paste(water.crop((108, 148, 124, 158)), (108, 148))
        img.paste(water.crop((196, 148, 212, 158)), (196, 148))
        _draw_vitoria_regia(d, 114, 168, 20, 5)
        _draw_vitoria_regia(d, 208, 170, 20, 5)
        _draw_burgundy_bromeliad(img, 16, 178, 0.92)
        _draw_burgundy_bromeliad(img, 304, 178, 0.92)
        draw_bayer_glow_q(img, 160, 96, 36, EM_NEON, EM_DEEP, 0.40 + pulse * 0.14, quantize_step=8)
        d.polygon([(160, 126), (166, 134), (160, 142), (154, 134)], fill=_px(EM_CORE if pulse > 0.5 else EM_NEON), outline=_px(EM_OUT))
        for tx_e in (42, 92, 212, 272):
            for s_k in range(9):
                u = (s_k / 9.0 + t) % 1.0
                lx = int(round(160 + (tx_e - 160) * u))
                ly = int(round(112 - math.sin(u * math.pi) * 18 + 20 * u))
                d.rectangle([lx, ly, lx + 1, ly + 1], fill=_px(EM_CORE if s_k % 3 == 0 else EM_NEON))
        img.alpha_composite(draw_boitata_sprite(64, "idle", frame_idx % 24, 24, 1), (4, 72))
        img.alpha_composite(draw_curupira_sprite(64, "idle", frame_idx % 24, 24, 1), (66, 72))
        img.alpha_composite(draw_tokibi_artifice_sprite(64, "cast", frame_idx % 24, 24, 1), (128, 60))
        img.alpha_composite(draw_capivara_sprite(64, "idle", frame_idx % 24, 24, -1), (186, 74))
        img.alpha_composite(draw_lobo_guara_sprite(64, "idle", frame_idx % 24, 24, -1), (252, 70))
        _draw_device_240(img, 46, 124, "boitata", pulse)
        _draw_device_gadgets_35(img, 242, 132, pulse)
        _draw_device_totem(img, 266, 10, 24, math.sin(t * 2.0 * math.pi) * 2.0, pulse)
        _draw_fireflies_winged(img, WP_W, 152, 26, t, 56, frame_idx)

    return img
