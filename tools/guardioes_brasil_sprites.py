# -*- coding: utf-8 -*-
"""Sprites Pixel Art 2D Mastercraft v2 (64x64, 80x80 e 96x96) dos Guardioes do Brasil — Ecossistema Tokibi.

Implementa o elenco oficial da Legiao de Guardioes do Brasil sob a paleta **Brasao de Obsidiana**
(`#0B0E11`, ouro envelhecido, esmeralda `#00B894` / `#A3FF7A` com direcao de luz fixa superior-esquerda
e iluminacao local direcional OSL sobre corpos solidos):
- `tokibi`: O Artifice / Desenvolvedor (grade oficial aprovada em producao + broche esmeralda);
- `boitata`: A Serpente de Fogo Esmeralda em espiral S muscular, escamas texturizadas, placas ventrais bronze,
  olhos de brasa laranja-ouro e juba continua de chamas esmeralda sem contorno preto;
- `capivara`: A Capivara Guardia zen com pelagem 5-tons texturizada, focinho quadrado, olhos fechados zen,
  runas douradas na testa, colar dourado trancado + esmeralda e lanterna de ferro no topo com OSL;
- `lobo_guara`: O Lobo-Guara aristocratico de patas longas pretas, crina dorsal negra, peito creme farto,
  orelhas gigantes pontudas, coleira de couro/ouro com gema esmeralda e trote quadrupede real;
- `curupira`: O Curupira dark fantasy com capuz chevron dourado, cabelo ruivo-fogo com faiscas,
  olhos ambar, manto em camadas de samambaias, braceletes dourados e chama esmeralda banhando o corpo em OSL.

Todos os quadros garantem passo pixelado 1:1 sem pixels semitransparentes (`alpha em {0, 255}`),
contorno absoluto 1 px `#060709` apenas nos corpos solidos (nunca em volta de chamas/auras) e ciclos
em 4 atos (`idle 24q`, `walking 16q`, `turn 24q`, `dancing 24q`, `working 24q`, `cast 24q`,
`warning 24q` e `sleeping 24q`).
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
    apply_directional_osl_rim,
    apply_solid_outline_buf,
    draw_shaded_capsule,
    draw_shaded_ellipse,
    measure_text_w,
    mix_rgb,
    paste_scaled,
    px_rgba,
    read_png_rgba,
)

SPRITE_PROD_DIR = os.path.join(REPO_DIR, "apps", "windows", "assets", "companion-dark-fantasy", "sprites")

DF_OUTLINE = (6, 7, 9)
DF_VOID = (9, 10, 13)
DF_STONE_DARK = (16, 19, 25)
DF_STONE_MID = (26, 31, 41)
DF_STONE_HIGH = (72, 92, 126)
DF_BLUE = (89, 170, 255)
DF_GREEN = (88, 214, 160)
DF_BONE_MID = (182, 178, 168)
DF_BONE_SPEC = (238, 234, 224)
DF_CRIMSON_LIT = (196, 66, 82)
DF_TEXT = (242, 239, 232)
DF_MUTED = (176, 184, 198)
UI_BONE = (240, 236, 226)
M_GOLD_LIT = (244, 220, 136)
M_GOLD_SPEC = (255, 246, 206)
VFX_EM_OUT = (18, 146, 90)
VFX_EM_MID = (38, 212, 126)
VFX_EM_LIT = (116, 248, 174)
VFX_EM_CORE = (236, 255, 242)

_TOKIBI_GRID_CACHE: Dict[str, PixelImage] = {}
_SPRITE_CACHE: Dict[Tuple[str, int, str, int, int, int, bool], PixelImage] = {}

# ==============================================================================
# PALETA OFICIAL BRASAO DE OBSIDIANA + RAMPAS HUE-SHIFTED DOS GUARDIOES
# ==============================================================================
OB_OUTLINE = (6, 7, 9)           # Contorno absoluto 1 px (#060709)
OB_VOID = (11, 14, 17)           # Fundo oficial Brasao de Obsidiana (#0B0E11)
OB_CARD = (14, 18, 24)           # Cartao Bento fosco (#0E1218)
OB_CARD_ALT = (20, 25, 34)       # Cartao elevado (#141922)
OB_STONE_0 = (20, 26, 34)
OB_STONE_1 = (34, 44, 54)
OB_STONE_2 = (56, 70, 82)
OB_STONE_3 = (90, 108, 118)

# Ouro envelhecido & relicario
GD_DEEP = (92, 64, 24)
GD_DARK = (148, 108, 44)
GD_MID = (206, 158, 72)
GD_LIT = (244, 214, 128)
GD_SPEC = (255, 246, 204)

# Fogo e energia esmeralda oficial (#00B894 -> #A3FF7A -> nucleo)
EM_DEEP = (8, 74, 58)
EM_OUT = (0, 142, 108)
EM_MID = (0, 184, 148)           # #00B894
EM_LIT = (110, 242, 152)
EM_NEON = (163, 255, 122)        # #A3FF7A
EM_CORE = (238, 255, 238)

# Vegetacao e musgo brasileiro
FL_DEEP = (12, 32, 24)
FL_DARK = (22, 56, 36)
FL_MID = (42, 92, 52)
FL_LIT = (76, 142, 68)
FL_SPEC = (132, 198, 96)

# Rampa Boitata (escamas azul-carvao + brasa laranja + barriga bronze quente)
BT_SCALE_DEEP = (14, 18, 26)
BT_SCALE_DARK = (24, 32, 44)
BT_SCALE_MID = (40, 54, 68)
BT_SCALE_LIT = (68, 88, 104)
BT_BELLY_DARK = (54, 42, 34)
BT_BELLY_MID = (96, 74, 54)
BT_BELLY_LIT = (146, 110, 74)
BT_EMBER_DEEP = (168, 52, 20)
BT_EMBER_MID = (236, 118, 36)
BT_EMBER_LIT = (255, 208, 92)
BT_EYE_MID = (242, 174, 48)
BT_EYE_HOT = (255, 246, 196)

# Rampa Capivara Guardia (pelagem quente terra-canela hue-shifted)
CP_FUR_DEEP = (68, 40, 32)
CP_FUR_DARK = (108, 66, 46)
CP_FUR_MID = (152, 98, 64)
CP_FUR_LIT = (192, 134, 88)
CP_FUR_SPEC = (222, 168, 118)
CP_SNOUT_DARK = (86, 52, 38)
CP_SNOUT_MID = (128, 82, 54)
CP_ZEN_LINE = (34, 20, 16)
CP_IRON_DARK = (24, 30, 38)
CP_IRON_LIT = (62, 76, 88)

# Rampa Lobo-Guara (cobre-ruivo vibrante + patas pretas + crina escura + peito creme)
LG_FUR_DEEP = (82, 28, 22)
LG_FUR_DARK = (134, 48, 26)
LG_FUR_MID = (192, 84, 34)
LG_FUR_LIT = (232, 128, 52)
LG_FUR_SPEC = (248, 176, 94)
LG_CREAM_MID = (222, 192, 146)
LG_CREAM_LIT = (248, 228, 188)
LG_BLACK_DEEP = (14, 16, 22)
LG_BLACK_MID = (28, 32, 42)
LG_BLACK_LIT = (52, 58, 72)

# Rampa Curupira (pele bronze floresta + cabelo ruivo-fogo + olhos ambar + manto samambaia)
CR_SKIN_DARK = (108, 64, 46)
CR_SKIN_MID = (156, 100, 72)
CR_SKIN_LIT = (198, 136, 98)
CR_HAIR_DEEP = (128, 34, 16)
CR_HAIR_MID = (204, 78, 24)
CR_HAIR_LIT = (244, 142, 44)
CR_HAIR_SPEC = (255, 204, 88)
CR_EYE_MID = (238, 148, 36)
CR_EYE_HOT = (255, 236, 136)

BT_SCALE_RAMP = (BT_SCALE_DEEP, BT_SCALE_DARK, BT_SCALE_MID, BT_SCALE_LIT)
CP_FUR_RAMP = (CP_FUR_DEEP, CP_FUR_DARK, CP_FUR_MID, CP_FUR_LIT, CP_FUR_SPEC)
LG_FUR_RAMP = (LG_FUR_DEEP, LG_FUR_DARK, LG_FUR_MID, LG_FUR_LIT, LG_FUR_SPEC)
LG_BLACK_RAMP = (LG_BLACK_DEEP, LG_BLACK_MID, LG_BLACK_LIT)
LG_CREAM_RAMP = (CP_FUR_LIT, LG_CREAM_MID, LG_CREAM_LIT)
CR_HOOD_RAMP = (FL_DEEP, FL_DARK, FL_MID, FL_LIT)
CR_SKIN_RAMP = (CR_SKIN_DARK, CR_SKIN_MID, CR_SKIN_LIT)
CR_HAIR_RAMP = (CR_HAIR_DEEP, CR_HAIR_MID, CR_HAIR_LIT, CR_HAIR_SPEC)

PALETTE_LEGEND_OBSIDIANA: List[Tuple[str, Tuple[int, int, int], str]] = [
    ("Obsidiana #0b0e11", OB_VOID, "Fundo principal + contorno #060709"),
    ("Ouro Velho #ce9e48", GD_MID, "Bordados, runas e capim-dourado"),
    ("Esmeralda #00b894", EM_MID, "Chama mistica & telas Tokibi"),
    ("Neon Brasa #a3ff7a", EM_NEON, "Nucleo energetico & vaga-lumes"),
    ("Musgo Mata #4c8e44", FL_LIT, "Manto Tokibi, Curupira & ruinas"),
    ("Brasa Boitata #ec7624", BT_EMBER_MID, "Escamas incandescentes & forja"),
    ("Cobre Guara #c05422", LG_FUR_MID, "Pelagem Lobo-Guara & cabelo Curupira"),
    ("Canela Zen #986240", CP_FUR_MID, "Capivara Guardia & troncos"),
]

# Catalogo fechado da Legiao dos Guardioes do Brasil (5 integrantes)
GUARDIAO_SPECS: List[Tuple[str, str, str, str, Tuple[int, int, int], str]] = [
    (
        "tokibi",
        "0 · Tokibi (O Artífice)",
        "Núcleo Criador",
        "Oficina da Forja & Solda",
        EM_MID,
        "Manto musgo c/ ouro, broche esmeralda, olhos dourados e solda mistica nos dispositivos.",
    ),
    (
        "boitata",
        "1 · O Boitatá",
        "Energia & Potência",
        "Ruínas Inundadas + 240×240",
        EM_NEON,
        "Serpente de fogo esmeralda em S, escamas de carvao c/ brasas laranja e crista flamejante.",
    ),
    (
        "capivara",
        "2 · A Capivara Guardiã",
        "Águas & Foco",
        "Riacho Zen + Gadgets 3.5\"",
        (88, 224, 198),
        "Espírito zen de olhos fechados, runas na testa, colar esmeralda e lanterna equilibrada no topo.",
    ),
    (
        "lobo_guara",
        "3 · O Lobo-Guará",
        "Vigília & Rede",
        "Cerrado Lunar + Totem",
        LG_FUR_LIT,
        "Quadrupede esguio de patas longas pretas, crina dorsal, orelhas atentas e colar esmeralda.",
    ),
    (
        "curupira",
        "4 · O Curupira",
        "Proteção & Núcleo",
        "Mata Profunda + Totem/240",
        CR_HAIR_LIT,
        "Guardiao encapuzado dark fantasy, cabelo ruivo-fogo, olhos ambar e manto de samambaias.",
    ),
]

GUARDIAO_STATES: List[Tuple[str, str, int, Tuple[int, int, int], str]] = [
    ("idle", "Vigília (24q)", 24, EM_MID, "Respiracao organica em 4 atos, piscada/orelha assincrona e luz esmeralda viva."),
    ("walking", "Caminhada (16q)", 16, EM_NEON, "Locomocao propria da especie (bipede, onda S, trote canino ou passo zen)."),
    ("turn", "Meia-Volta (24q)", 24, GD_LIT, "Pivo anatomico passando pela frente para inverter direcao na patrulha."),
    ("dancing", "Dançando (24q)", 24, (238, 178, 246), "Groove de 4 batidas com ritmo proprio, brilho feliz e notas musicais."),
    ("working", "Conexão / Foco (24q)", 24, DF_BLUE, "Sintonia com cristal, dispositivo 240x240, Gadgets 3.5 ou Tokibi Totem."),
    ("cast", "Conjuração (24q)", 24, GD_SPEC, "4 atos: concentra energia -> explosao esmeralda -> ressonancia -> Q0."),
    ("sleeping", "Repouso (24q)", 24, (148, 206, 224), "Postura de descanso propria, olhos cerrados, brasa minima e glifos Z/z."),
]


def draw_obsidiana_board(
    w: int,
    h: int,
    title: str,
    subtitle: str,
) -> Tuple[PixelImage, PixelDraw]:
    """Cria prancha Dark Fantasy com grade de referencia discreta na paleta Brasao de Obsidiana (`#0B0E11`).

    Parametros:
    - `w`, `h` (int, entrada): dimensoes em pixels inteiros da prancha.
    - `title`, `subtitle` (str, entrada): cabecalho descritivo em PT-BR.
    """
    img = PixelImage(w, h, (*OB_VOID, 255))
    d = PixelDraw(img)
    for gx in range(0, w, 24):
        d.line([(gx, 0), (gx, h)], fill=(17, 22, 28, 255))
    for gy in range(0, h, 24):
        d.line([(0, gy), (w, gy)], fill=(17, 22, 28, 255))
    d.rectangle([0, 0, w - 1, 56], fill=(13, 17, 22, 255))
    d.line([(0, 56), (w - 1, 56)], fill=(*GD_DARK, 255), width=2)
    d.line([(0, 58), (w - 1, 58)], fill=(*EM_MID, 255), width=1)
    t_scale = 2 if measure_text_w(title, scale=2) <= w - 44 else 1
    d.text((22, 12 if t_scale == 2 else 14), title, fill=GD_SPEC, scale=t_scale)
    d.text((24, 41), subtitle, fill=(172, 188, 198), scale=1)
    return img, d


def draw_obsidiana_panel(
    img: PixelImage,
    x: int,
    y: int,
    w: int,
    h: int,
    accent: Tuple[int, int, int] = EM_MID,
    fill: Tuple[int, int, int] = OB_CARD,
    ornate: bool = True,
) -> None:
    """Desenha painel `9-slice` limpo Brasao de Obsidiana com cantoneiras discretas em ouro velho."""
    d = PixelDraw(img)
    x2, y2 = x + w - 1, y + h - 1
    if w < 10 or h < 10:
        return
    d.rectangle([x + 2, y, x2 - 2, y2], fill=(*OB_OUTLINE, 255))
    d.rectangle([x, y + 2, x2, y2 - 2], fill=(*OB_OUTLINE, 255))
    d.rectangle([x + 1, y + 1, x2 - 1, y2 - 1], fill=(*OB_STONE_1, 255))
    d.line([(x + 3, y + 1), (x2 - 3, y + 1)], fill=(*OB_STONE_2, 255))
    d.line([(x + 1, y + 3), (x + 1, y2 - 3)], fill=(*OB_STONE_2, 255))
    border_c = mix_rgb(OB_STONE_2, accent, 0.45)
    d.rectangle([x + 2, y + 2, x2 - 2, y2 - 2], fill=(*fill, 255), outline=(*border_c, 255))
    if not ornate:
        return
    for cx, cy, sx, sy in ((x + 1, y + 1, 1, 1), (x2 - 1, y + 1, -1, 1), (x + 1, y2 - 1, 1, -1), (x2 - 1, y2 - 1, -1, -1)):
        for st in range(7):
            c = GD_SPEC if st in (1, 2) else (GD_LIT if st in (3, 4) else GD_DARK)
            d.point((cx + sx * st, cy), fill=(*c, 255))
            d.point((cx, cy + sy * st), fill=(*c, 255))
        d.point((cx + sx * 2, cy + sy * 2), fill=(*accent, 255))


def _px(rgb: Tuple[int, int, int]) -> Tuple[int, int, int, int]:
    """Converte RGB em RGBA estritamente opaco."""
    return (rgb[0], rgb[1], rgb[2], 255)


def _put_safe(px, w: int, h: int, x: int, y: int, col: Tuple[int, int, int]) -> None:
    """Grava pixel estritamente opaco com margem segura de 1 px."""
    if 1 <= x < w - 1 and 1 <= y < h - 1:
        px[x, y] = _px(col)


def _finalize_sprite_canvas(
    body: PixelImage,
    overlay_vfx: PixelImage,
    facing: int,
    ground_shadow: bool,
    shadow_cx: int,
    shadow_rx: int,
    shadow_y: int,
) -> PixelImage:
    """Aplica contorno 1 px apenas no corpo solido, combina VFX sem contorno e aplica espelhamento horizontal."""
    w, h = body.size
    outlined = apply_solid_outline_buf(body, OB_OUTLINE)
    combined = PixelImage(w, h, (0, 0, 0, 0))
    if ground_shadow:
        sd = PixelDraw(combined)
        sd.ellipse(
            [shadow_cx - shadow_rx, shadow_y - 2, shadow_cx + shadow_rx, shadow_y + 2],
            fill=(11, 14, 18, 255),
        )
    combined.alpha_composite(outlined)
    combined.alpha_composite(overlay_vfx)
    if facing < 0:
        combined = combined.flip_lr()
    return combined


def _draw_flame_crest_no_outline(
    vfx: PixelImage,
    cx: float,
    base_y: float,
    half_w: float,
    height: float,
    t: float,
    phase: float,
    lean_x: float = 0.0,
    pal_mode: str = "emerald",
) -> None:
    """Desenha crista de chama organica sem contorno preto (4 passos da base ao topo)."""
    w, h = vfx.size
    px = vfx.load()
    if pal_mode == "warning":
        c0, c1, c2, c3 = (158, 34, 42), (232, 92, 46), (252, 186, 72), (255, 244, 210)
    elif pal_mode == "working":
        c0, c1, c2, c3 = (10, 96, 128), EM_MID, EM_NEON, EM_CORE
    else:
        c0, c1, c2, c3 = EM_DEEP, EM_MID, EM_NEON, EM_CORE

    y_top = max(2, int(round(base_y - height - 2)))
    y_bot = min(h - 2, int(round(base_y + 2)))
    for py in range(y_top, y_bot + 1):
        rel = (base_y - py) / max(1.0, height)
        if rel < 0.0 or rel > 1.04:
            continue
        whip = math.sin(rel * 4.4 - t * 2.0 * math.pi + phase) * max(1.0, half_w * 0.44) + lean_x * rel
        prof = math.sin(min(1.0, rel * 1.18) * math.pi * 0.86) * (1.0 - 0.56 * rel)
        hw = max(0.7, half_w * prof)
        for px_i in range(max(1, int(cx - half_w - 6)), min(w - 1, int(cx + half_w + 7))):
            dx = abs(px_i - (cx + whip))
            if dx <= hw:
                if rel < 0.42 and dx <= hw * 0.42:
                    col = c3
                elif rel < 0.68 and dx <= hw * 0.72:
                    col = c2
                elif dx <= hw * 0.88:
                    col = c1
                else:
                    col = c0
                _put_safe(px, w, h, px_i, py, col)


def _draw_sleep_z_glyphs(vfx: PixelImage, bx: int, by: int, sc: float, t: float) -> None:
    """Desenha dois glifos Z/z pixelados flutuando em ciclo continuo no repouso."""
    w, h = vfx.size
    d = PixelDraw(vfx)
    for k in range(2):
        prog = (t + k * 0.5) % 1.0
        zx = int(round((bx + k * 6.0 + math.sin(prog * 2.0 * math.pi) * 2.2) * sc))
        zy = max(3, int(round((by - prog * 13.0) * sc)))
        sz = max(3, int(round((5 - k) * sc)))
        col = EM_NEON if k == 0 else GD_LIT
        if 2 <= zx and zx + sz < w - 2 and 2 <= zy and zy + sz < h - 2:
            d.line([(zx, zy), (zx + sz, zy)], fill=_px(col))
            d.line([(zx + sz, zy), (zx, zy + sz)], fill=_px(col))
            d.line([(zx, zy + sz), (zx + sz, zy + sz)], fill=_px(col))


def _draw_music_notes_vfx(vfx: PixelImage, t: float, sc: float, lx: float, rx: float, base_y: float) -> None:
    """Desenha notas musicais pixeladas opacas sem borramento para o estado dancing."""
    w, h = vfx.size
    d = PixelDraw(vfx)
    beat = (t * 4.0) % 4.0
    b_idx = int(beat)
    frac = beat - b_idx
    if 0.15 <= frac <= 0.88:
        nx = int(round((lx if b_idx % 2 == 0 else rx) * sc))
        ny = max(4, int(round((base_y - frac * 8.0) * sc)))
        col = EM_NEON if b_idx % 2 == 0 else GD_SPEC
        if 2 <= nx < w - 8 and 2 <= ny < h - 8:
            d.rectangle([nx, ny + 3, nx + 2, ny + 5], fill=_px(col))
            d.line([(nx + 2, ny), (nx + 2, ny + 5)], fill=_px(col))
            d.line([(nx + 2, ny), (nx + 5, ny + 1)], fill=_px(GD_SPEC))


WALK_8_POSES: Tuple[Tuple[float, float, float, float, float, float, float, float, float, float, bool], ...] = (
    (1.2, 0.2, 2.2, 8.5, 0.0, -8.5, -1.8, -6.5, 6.5, -1.2, False),
    (3.2, 1.8, 2.8, 5.0, 0.0, -5.0, -4.5, -4.0, 4.0, -3.2, True),
    (-1.2, 0.4, 0.6, -0.5, 0.0, 1.5, -8.0, 0.0, 0.0, 0.4, False),
    (-2.4, -1.6, 1.6, -5.0, -1.8, 6.8, -4.2, 5.0, -5.0, 2.2, False),
    (1.2, 0.2, 2.2, -8.5, -1.8, 8.5, 0.0, 6.5, -6.5, -1.2, False),
    (3.2, 1.8, 2.8, -5.0, -4.5, 5.0, 0.0, 4.0, -4.0, -3.2, True),
    (-1.2, 0.4, 0.6, 1.5, -8.0, -0.5, 0.0, 0.0, 0.0, 0.4, False),
    (-2.4, -1.6, 1.6, 6.8, -4.2, -5.0, -1.8, -5.0, 5.0, 2.2, False),
)


def _lerp_pose(p0: Sequence[float], p1: Sequence[float], f: float) -> Tuple[float, ...]:
    """Interpola suavemente entre duas poses consecutivas de caminhada."""
    return tuple(p0[i] + (p1[i] - p0[i]) * f for i in range(10))


def _compute_maguinho_kinematics(state: str, frame_idx: int, total_frames: int) -> Dict[str, float]:
    """Calcula cinematica em 4 atos compativel com Curupira e realce de broche do Tokibi."""
    frame_idx = frame_idx % max(1, total_frames)
    t = frame_idx / float(max(1, total_frames))
    act = 1 if t < 0.25 else (2 if t < 0.55 else (3 if t < 0.80 else 4))
    kin: Dict[str, float] = {
        "t": t, "act": float(act), "hip_dy": 0.0, "head_dy": 0.0, "hop_y": 0.0,
        "lean_x": 0.0, "head_sway_x": 0.0, "cape_dy": 0.0, "cape_sway": 0.0,
        "near_fx": -4.8, "near_fy": 0.0, "far_fx": 4.8, "far_fy": 0.0,
        "left_arm_x": -3.0, "left_arm_y": 0.0, "right_arm_x": 0.0, "right_arm_y": 0.0,
        "flame_scale": 1.0, "flame_lean": 0.0, "flame_dx": 0.0, "flame_dy": 0.0,
    }
    if state == "idle":
        kin["hip_dy"] = 1.0 if (0.14 <= t < 0.50) else 0.0
        kin["head_dy"] = 1.0 if (0.20 <= t < 0.56) else 0.0
        kin["cape_sway"] = math.sin(t * 2.0 * math.pi) * 1.1
        kin["flame_scale"] = 0.96 + 0.14 * math.sin(t * 2.0 * math.pi)
        kin["flame_lean"] = math.sin(t * 4.0 * math.pi)
    elif state == "walking":
        pos_f = t * 8.0
        i0 = int(pos_f) % 8
        i1 = (i0 + 1) % 8
        hip_dy, head_dy, lean_x, nfx, nfy, ffx, ffy, nax, fax, cdy = _lerp_pose(WALK_8_POSES[i0], WALK_8_POSES[i1], pos_f - int(pos_f))
        kin["hip_dy"], kin["head_dy"], kin["lean_x"] = hip_dy, head_dy, lean_x
        kin["near_fx"], kin["near_fy"], kin["far_fx"], kin["far_fy"] = nfx, nfy, ffx, ffy
        kin["left_arm_x"], kin["right_arm_x"] = nax, fax
        kin["cape_dy"] = cdy
        kin["cape_sway"] = 4.2 + math.sin(t * 4.0 * math.pi - 0.8) * 2.2
        kin["flame_scale"] = 0.88 + 0.08 * math.sin(t * 4.0 * math.pi)
        kin["flame_lean"] = -2.1 + 0.45 * math.sin(t * 4.0 * math.pi - 1.0)
        kin["flame_dx"] = 4.6 + math.cos(t * 4.0 * math.pi) * 1.2
        kin["flame_dy"] = -4.2 + math.sin(t * 4.0 * math.pi - 0.6) * 2.2
    elif state == "dancing":
        beat = (t * 4.0) % 4.0
        b_idx = int(beat)
        b_frac = beat - b_idx
        gb = math.sin(b_frac * math.pi)
        if b_idx == 0:
            kin["hip_dy"], kin["head_dy"], kin["lean_x"], kin["head_sway_x"] = 3.2 * gb, 2.6 * gb, -3.2 * gb, -2.4 * gb
            kin["right_arm_y"], kin["cape_sway"] = 2.0 * gb, -4.8 * gb
        elif b_idx == 1:
            kin["hop_y"], kin["hip_dy"], kin["head_dy"] = -5.0 * gb, -1.5 * gb, -2.2 * gb
            kin["right_arm_x"], kin["right_arm_y"] = 2.5, -8.5 * gb
        elif b_idx == 2:
            kin["hip_dy"], kin["head_dy"], kin["lean_x"], kin["head_sway_x"] = 3.2 * gb, 2.6 * gb, 3.4 * gb, 2.8 * gb
            kin["right_arm_x"], kin["right_arm_y"], kin["cape_sway"] = 3.5, -8.5 * gb, 5.4 * gb
        else:
            kin["hop_y"], kin["head_sway_x"] = -4.0 * gb, math.sin(b_frac * 2.0 * math.pi) * 2.4
            kin["right_arm_x"], kin["right_arm_y"] = 2.0, -7.0 * gb
    elif state in ("working", "focus"):
        kin["lean_x"] = 1.5
        kin["right_arm_y"] = -2.5 if (0.18 <= t < 0.74) else 0.0
        kin["hip_dy"] = -1.0 if (0.28 <= t < 0.64) else 0.0
        kin["head_dy"] = -1.0 if (0.32 <= t < 0.68) else 0.0
        kin["flame_scale"] = 1.14 + 0.14 * math.sin(t * 4.0 * math.pi)
        kin["flame_lean"] = 0.9 * math.cos(t * 2.0 * math.pi)
    elif state == "cast":
        if act == 1:
            kin["hip_dy"], kin["head_dy"], kin["right_arm_y"], kin["flame_scale"] = 2.0, 2.0, 2.0, 0.78
        elif act == 2:
            kin["hop_y"] = -5.0 if t < 0.44 else -2.5
            kin["right_arm_y"], kin["flame_scale"], kin["cape_dy"] = -7.5, 1.24, 2.5
        elif act == 3:
            kin["hip_dy"] = 1.5 if t < 0.66 else 0.0
            kin["right_arm_y"], kin["flame_scale"] = -2.0, 1.06
    elif state == "sleeping":
        kin["hip_dy"], kin["head_dy"], kin["right_arm_y"], kin["flame_scale"] = 6.5, 7.5, 3.5, 0.36 + 0.08 * math.sin(t * 2.0 * math.pi)
    return kin


def _draw_4pt_star(px, w: int, h: int, cx: int, cy: int, arm: int, arm_col: Tuple[int, int, int], core_col: Tuple[int, int, int] = UI_BONE) -> None:
    """Desenha estrela pixel art opaca de 4 pontas."""
    _put_safe(px, w, h, cx, cy, core_col)
    for dist in range(1, arm + 1):
        _put_safe(px, w, h, cx - dist, cy, arm_col)
        _put_safe(px, w, h, cx + dist, cy, arm_col)
        _put_safe(px, w, h, cx, cy - dist, arm_col)
        _put_safe(px, w, h, cx, cy + dist, arm_col)


def _draw_wing_firefly_vfx(
    vfx: PixelImage,
    cx: float,
    cy: float,
    core_col: Tuple[int, int, int],
    glow_col: Tuple[int, int, int],
    wing_up: bool,
) -> None:
    """Desenha vaga-lume pixel art com asas batendo e brilho crisp (0 semi-alpha)."""
    w, h = vfx.size
    px = vfx.load()
    ix, iy = int(round(cx)), int(round(cy))
    _put_safe(px, w, h, ix, iy, core_col)
    _put_safe(px, w, h, ix - 1, iy, glow_col)
    _put_safe(px, w, h, ix + 1, iy, glow_col)
    _put_safe(px, w, h, ix, iy + 1, glow_col)
    wy = iy - 1 if wing_up else iy
    _put_safe(px, w, h, ix - 2, wy, (218, 246, 232))
    _put_safe(px, w, h, ix + 2, wy, (218, 246, 232))


def _draw_orbit_runes_vfx(
    vfx: PixelImage,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    t: float,
    count: int = 6,
    col_a: Tuple[int, int, int] = EM_NEON,
    col_b: Tuple[int, int, int] = GD_SPEC,
) -> None:
    """Desenha anel eliptico de particulas/runas em orbita para estados `working` e `cast`."""
    w, h = vfx.size
    px = vfx.load()
    for k in range(count):
        ang = (t + k / float(count)) * 2.0 * math.pi
        ox = int(round(cx + math.cos(ang) * rx))
        oy = int(round(cy + math.sin(ang) * ry))
        if k % 2 == 0:
            _draw_4pt_star(px, w, h, ox, oy, 1, col_a, EM_CORE)
        else:
            _put_safe(px, w, h, ox, oy, col_b)
            _put_safe(px, w, h, ox, oy - 1, col_a)


def _draw_flame_wisp_particle(
    vfx: PixelImage,
    x: float,
    y: float,
    life: float,
    col_hot: Tuple[int, int, int] = EM_CORE,
    col_mid: Tuple[int, int, int] = EM_NEON,
    col_fade: Tuple[int, int, int] = EM_MID,
) -> None:
    """Desenha centelha/wisp desprendida de chama em 3 estagios de vida (`0..1`)."""
    w, h = vfx.size
    px = vfx.load()
    ix, iy = int(round(x)), int(round(y))
    if life < 0.35:
        _put_safe(px, w, h, ix, iy, col_hot)
        _put_safe(px, w, h, ix, iy - 1, col_mid)
    elif life < 0.72:
        _put_safe(px, w, h, ix, iy, col_mid)
    else:
        _put_safe(px, w, h, ix, iy, col_fade)


def _draw_multi_tongue_emerald_fire(
    vfx: PixelImage,
    cx: float,
    base_y: float,
    radius_x: float,
    height: float,
    t: float,
    phase: float = 0.0,
    lean_x: float = 0.0,
    pal_mode: str = "emerald",
) -> None:
    """Desenha chama organica multi-linguas (nucleo branco-menta, neon, medio, profundo + centelhas)."""
    _draw_flame_crest_no_outline(vfx, cx, base_y, radius_x, height, t, phase, lean_x=lean_x, pal_mode=pal_mode)
    sw_l = math.sin(t * 2.0 * math.pi + phase + 1.1) * 1.4
    sw_r = math.cos(t * 2.0 * math.pi + phase + 2.3) * 1.4
    _draw_flame_crest_no_outline(
        vfx,
        cx - radius_x * 0.58,
        base_y + 0.8,
        max(1.8, radius_x * 0.56),
        height * 0.70,
        t,
        phase + 1.8,
        lean_x=lean_x - 1.2 + sw_l * 0.5,
        pal_mode=pal_mode,
    )
    _draw_flame_crest_no_outline(
        vfx,
        cx + radius_x * 0.58,
        base_y + 0.8,
        max(1.8, radius_x * 0.56),
        height * 0.74,
        t,
        phase + 3.4,
        lean_x=lean_x + 1.2 + sw_r * 0.5,
        pal_mode=pal_mode,
    )
    for k in range(2):
        lf = (t * 2.0 + phase * 0.17 + k * 0.5) % 1.0
        wx = cx + lean_x * 0.9 + math.sin(lf * 5.0 + k * 2.2) * (radius_x * 0.75)
        wy = base_y - height * (0.92 + lf * 0.55)
        _draw_flame_wisp_particle(vfx, wx, wy, lf)


def _draw_ember_ocellus(
    img: PixelImage,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    bright: float,
) -> None:
    """Desenha mancha oval de brasa vulcanica (olho de fogo do Boitata) com 3 tons quentes."""
    d = PixelDraw(img)
    ix, iy = int(round(cx)), int(round(cy))
    irx = max(1, int(round(rx)))
    iry = max(1, int(round(ry)))
    d.ellipse([ix - irx, iy - iry, ix + irx, iy + iry], fill=_px(BT_EMBER_DEEP))
    if irx >= 2 or iry >= 2:
        d.ellipse([ix - max(1, irx - 1), iy - max(0, iry - 1), ix + max(1, irx - 1), iy + max(0, iry - 1)], fill=_px(BT_EMBER_MID))
    px = img.load()
    w, h = img.size
    _put_safe(px, w, h, ix, iy, BT_EYE_HOT if bright > 0.72 else (BT_EMBER_LIT if bright > 0.35 else BT_EMBER_MID))
    if bright > 0.55 and irx >= 2:
        _put_safe(px, w, h, ix + 1, iy, BT_EMBER_LIT)


def _load_tokibi_prod_grid(outfit: str, cell_sz: int, mapped_state: str) -> PixelImage:
    """Carrega e armazena em cache a grade PNG oficial do Tokibi em `apps/windows/assets/`."""
    fname = f"tokibi_maguinho_{outfit}_{cell_sz}_{mapped_state}_grid.png"
    cached = _TOKIBI_GRID_CACHE.get(fname)
    if cached is not None:
        return cached
    loaded = read_png_rgba(os.path.join(SPRITE_PROD_DIR, fname))
    _TOKIBI_GRID_CACHE[fname] = loaded
    return loaded


# ==============================================================================
# 0. TOKIBI — O ARTIFICE / DESENVOLVEDOR (FOLHA OFICIAL + BROCHE ESMERALDA)
# ==============================================================================
def draw_tokibi_artifice_sprite(
    size: int = 80,
    state: str = "idle",
    frame_idx: int = 0,
    total_frames: int = 24,
    facing: int = 1,
    include_ground_shadow: bool = False,
) -> PixelImage:
    """Renderiza o **Tokibi Artifice** a partir das grades aprovadas em producao com broche esmeralda."""
    mapped_state = "cast" if state == "warning" else ("working" if state == "focus" else state)
    mapped_outfit = "carmesim_forja" if state == "warning" else "musgo_relicario"
    cell_sz = 96 if size in (80, 96) else 64
    sheet = _load_tokibi_prod_grid(mapped_outfit, cell_sz, mapped_state)
    cols = 8
    rows = max(1, sheet.height // cell_sz)
    grid_frames = cols * rows
    q_idx = (frame_idx % max(1, total_frames)) if total_frames == grid_frames else ((frame_idx * grid_frames) // max(1, total_frames)) % grid_frames
    gx = (q_idx % cols) * cell_sz
    gy = (q_idx // cols) * cell_sz
    raw = sheet.crop((gx, gy, gx + cell_sz, gy + cell_sz))

    # Destaca o broche de gema esmeralda na altura da gola do manto em pixels opacos.
    if mapped_state not in ("turn", "sleeping") and state != "warning":
        kin = _compute_maguinho_kinematics(mapped_state, q_idx, grid_frames)
        sc = (80.0 if cell_sz == 96 else 64.0) / 80.0
        ox, oy = (8, 12) if cell_sz == 96 else (0, 0)
        bx = ox + int(round((41 + kin["lean_x"]) * sc))
        by = oy + int(round((43 + kin["hip_dy"] + kin["hop_y"]) * sc))
        px = raw.load()
        if px[bx, by][3] >= 128:
            _put_safe(px, cell_sz, cell_sz, bx, by, EM_NEON)
            _put_safe(px, cell_sz, cell_sz, bx, by - 1, EM_CORE)
        if px[bx + 1, by + 1][3] >= 128:
            _put_safe(px, cell_sz, cell_sz, bx + 1, by + 1, EM_MID)

    if facing < 0:
        raw = raw.flip_lr()

    if include_ground_shadow:
        under = PixelImage(cell_sz, cell_sz, (0, 0, 0, 0))
        sd = PixelDraw(under)
        sh_y = 87 if cell_sz == 96 else cell_sz - 3
        sh_rx = 20 if cell_sz == 96 else 14
        sd.ellipse([cell_sz // 2 - sh_rx, sh_y - 2, cell_sz // 2 + sh_rx, sh_y + 2], fill=(11, 14, 18, 255))
        under.alpha_composite(raw)
        raw = under

    if size == 80 and cell_sz == 96:
        return raw.crop((8, 12, 88, 92))
    return raw


# ==============================================================================
# 1. O BOITATA — SERPENTE DE FOGO ESMERALDA (MASTERCRAFT v2)
# ==============================================================================
def draw_boitata_sprite(
    size: int = 80,
    state: str = "idle",
    frame_idx: int = 0,
    total_frames: int = 24,
    facing: int = 1,
    include_ground_shadow: bool = False,
) -> PixelImage:
    """Desenha **O Boitatá** em Pixel Art 2D Mastercraft (`64×64`, `80×80` ou `96×96`).

    Fiel a referencia das ruinas inundadas:
    - Espiral muscular espessa em S com escamas azul-carvao texturizadas e placas ventrais bronze;
    - Manchas incandescentes de brasa laranja-ouro (*ocelli*) pulsando em onda ao longo dos flancos;
    - Cabeca draconica angulosa com sobrancelha marcada, olho ambar fendido e lingua bifurcada;
    - Juba continua de chamas esmeralda multi-linguas (sem contorno preto) + luz OSL sobre as escamas.
    """
    work_sz = 80 if size == 96 else size
    sc = work_sz / 80.0
    t = (frame_idx % max(1, total_frames)) / float(max(1, total_frames))
    act = 1 if t < 0.25 else (2 if t < 0.55 else (3 if t < 0.80 else 4))

    body = PixelImage(work_sz, work_sz, (0, 0, 0, 0))
    vfx = PixelImage(work_sz, work_sz, (0, 0, 0, 0))
    db = PixelDraw(body)
    bpx = body.load()
    vpx = vfx.load()

    def ps(x: float, y: float) -> Tuple[float, float]:
        return (x * sc, y * sc)

    pal_mode = "working" if state in ("working", "focus") else "emerald"

    def _paint_serpent_spline(
        nodes: Sequence[Tuple[float, float, float, bool]],
        ember_phase_shift: float = 0.0,
        flame_scale: float = 1.0,
        flame_lean: float = 0.0,
    ) -> Tuple[float, float]:
        """Desenha corpo segmentado com escamas 3D, placas ventrais bronze, brasas e chamas dorsais."""
        for idx in range(len(nodes) - 1):
            x0, y0, r0, _ = nodes[idx]
            x1, y1, r1, _ = nodes[idx + 1]
            sx0, sy0 = ps(x0, y0)
            sx1, sy1 = ps(x1, y1)
            draw_shaded_capsule(
                body,
                sx0,
                sy0,
                sx1,
                sy1,
                max(1.2, r0 * sc),
                max(1.2, r1 * sc),
                BT_SCALE_RAMP,
                light_dir=(-0.35, -0.92),
                pattern="scales",
                seed=idx * 5 + 3,
            )
        for idx, (nx, ny, nr, show_belly) in enumerate(nodes):
            if nr < 2.2:
                continue
            sx, sy = ps(nx, ny)
            sr = nr * sc
            if show_belly and idx % 2 == 0 and idx < len(nodes) - 1:
                bx = int(round(sx))
                by = int(round(sy + sr * 0.42))
                brx = max(1, int(round(sr * 0.62)))
                bry = max(1, int(round(sr * 0.34)))
                db.ellipse([bx - brx, by - bry, bx + brx, by + bry], fill=_px(BT_BELLY_MID))
                db.line([(bx - brx + 1, by - bry + 1), (bx + brx - 1, by - bry + 1)], fill=_px(BT_BELLY_LIT))
                db.line([(bx - brx, by + bry), (bx + brx, by + bry)], fill=_px(BT_BELLY_DARK))
            if idx >= 2 and idx % 2 == 0 and idx < len(nodes) - 1:
                br_pulse = 0.5 + 0.5 * math.sin(t * 2.0 * math.pi * 2.0 - idx * 0.72 + ember_phase_shift)
                _draw_ember_ocellus(body, sx, sy + sr * 0.05, max(1.2, sr * 0.36), max(1.0, sr * 0.24), br_pulse)
            if flame_scale > 0.05 and idx in (3, 7, 11, 14, 17, 19):
                fh = (8.8 + (idx % 3) * 2.4) * flame_scale * sc
                fw = max(2.2, sr * 0.68 * flame_scale)
                _draw_flame_crest_no_outline(
                    vfx,
                    sx,
                    sy - sr * 0.76,
                    fw,
                    fh,
                    t,
                    idx * 0.85,
                    lean_x=flame_lean,
                    pal_mode=pal_mode,
                )
        hx, hy, _, _ = nodes[-1]
        return ps(hx, hy)

    def _draw_dragon_viper_head(
        hx: float,
        hy: float,
        facing_front: bool = False,
        sleeping: bool = False,
        jaw_open: bool = False,
        flame_scale: float = 1.0,
    ) -> None:
        """Desenha cabeca draconica angulosa do Boitata com olho ambar fendido e crista de fogo."""
        if facing_front:
            draw_shaded_ellipse(body, hx, hy, 8.6 * sc, 6.8 * sc, BT_SCALE_RAMP, (-0.3, -0.9), "scales", 19)
            draw_shaded_ellipse(body, hx, hy + 2.8 * sc, 6.2 * sc, 3.8 * sc, (BT_BELLY_DARK, BT_BELLY_MID, BT_BELLY_LIT), (0.0, -0.8))
            for side in (-1, 1):
                ex = int(round(hx + side * 3.4 * sc))
                ey = int(round(hy - 0.6 * sc))
                db.line([(ex - side * 2, ey - 2), (ex + side * 2, ey - 1)], fill=_px(BT_SCALE_LIT))
                db.rectangle([ex - 1, ey - 1, ex + 1, ey + 1], fill=_px(BT_EYE_MID))
                _put_safe(bpx, work_sz, work_sz, ex, ey, BT_EYE_HOT)
                _put_safe(bpx, work_sz, work_sz, ex, ey + 1, OB_OUTLINE)
                _put_safe(bpx, work_sz, work_sz, int(round(hx + side * 1.4 * sc)), int(round(hy + 2.0 * sc)), OB_OUTLINE)
            if flame_scale > 0.1:
                _draw_multi_tongue_emerald_fire(vfx, hx, hy - 5.4 * sc, 6.8 * sc * flame_scale, 15.5 * sc * flame_scale, t, 0.3, pal_mode=pal_mode)
            return

        draw_shaded_ellipse(body, hx, hy, 8.4 * sc, 5.6 * sc, BT_SCALE_RAMP, (-0.25, -0.95), "scales", 11)
        draw_shaded_capsule(body, hx + 2.0 * sc, hy + 0.6 * sc, hx + 9.2 * sc, hy + 1.8 * sc, 4.6 * sc, 2.5 * sc, BT_SCALE_RAMP, (-0.2, -0.95), "scales", 13)
        jaw_dy = 2.6 * sc if jaw_open else 1.2 * sc
        draw_shaded_capsule(body, hx + 0.6 * sc, hy + 3.0 * sc, hx + 8.4 * sc, hy + 2.8 * sc + jaw_dy * 0.45, 2.8 * sc, 1.5 * sc, (BT_BELLY_DARK, BT_BELLY_MID, BT_BELLY_LIT), (0.1, -0.8))
        db.line([(int(round(hx + 1.2 * sc)), int(round(hy + 2.4 * sc))), (int(round(hx + 8.8 * sc)), int(round(hy + 2.8 * sc)))], fill=_px(OB_OUTLINE))
        if jaw_open:
            db.polygon([(hx + 2.5 * sc, hy + 2.2 * sc), (hx + 8.2 * sc, hy + 2.6 * sc), (hx + 6.5 * sc, hy + 4.4 * sc)], fill=_px(EM_NEON))
        ex = int(round(hx + 3.2 * sc))
        ey = int(round(hy - 0.8 * sc))
        db.line([(ex - 3, ey - 2), (ex + 3, ey - 2)], fill=_px(BT_SCALE_LIT))
        if sleeping:
            db.line([(ex - 2, ey), (ex + 2, ey)], fill=_px(BT_SCALE_DEEP))
        else:
            db.rectangle([ex - 2, ey - 1, ex + 2, ey + 1], fill=_px(BT_EYE_MID))
            _put_safe(bpx, work_sz, work_sz, ex - 1, ey - 1, BT_EYE_HOT)
            _put_safe(bpx, work_sz, work_sz, ex + 1, ey - 1, BT_EYE_HOT)
            _put_safe(bpx, work_sz, work_sz, ex - 1, ey, BT_EYE_HOT)
            _put_safe(bpx, work_sz, work_sz, ex, ey, OB_OUTLINE)
        _put_safe(bpx, work_sz, work_sz, int(round(hx + 8.0 * sc)), int(round(hy + 0.8 * sc)), OB_OUTLINE)
        if not sleeping and (0.44 <= t <= 0.56 or state == "cast"):
            lx0, ly0 = int(round(hx + 9.4 * sc)), int(round(hy + 2.8 * sc))
            db.line([(lx0, ly0), (lx0 + int(3.8 * sc), ly0)], fill=_px(EM_NEON))
            _put_safe(bpx, work_sz, work_sz, lx0 + int(4.6 * sc), ly0 - 1, EM_CORE)
            _put_safe(bpx, work_sz, work_sz, lx0 + int(4.6 * sc), ly0 + 1, EM_CORE)
        if flame_scale > 0.08:
            _draw_multi_tongue_emerald_fire(vfx, hx - 0.8 * sc, hy - 4.4 * sc, 5.8 * sc * flame_scale, 15.2 * sc * flame_scale, t, 0.2, lean_x=-1.4, pal_mode=pal_mode)

    if state == "turn":
        bob = math.sin(t * 2.0 * math.pi) * 1.8
        turn_nodes = [
            (20.0, 69.0, 4.2, False), (28.0, 71.0, 5.4, True), (40.0, 71.5, 6.0, True),
            (52.0, 71.0, 5.4, True), (60.0, 69.0, 4.4, False),
            (58.0, 61.0, 5.4, True), (48.0, 57.5, 5.8, True), (32.0, 57.5, 5.8, True),
            (22.0, 60.5, 5.2, True), (24.0, 50.0, 5.4, True), (34.0, 45.0, 5.8, True),
            (40.0, 38.0 + bob * 0.5, 5.6, True), (40.0, 31.0 + bob, 5.2, True),
        ]
        hx, hy = _paint_serpent_spline(turn_nodes, flame_scale=1.02)
        _draw_dragon_viper_head(hx, hy - 1.5 * sc, facing_front=True, flame_scale=1.08)
        apply_directional_osl_rim(body, hx, hy - 10.0 * sc, EM_NEON, max_dist=34.0 * sc, strength=0.72)

    elif state == "walking":
        phase = t * 2.0 * math.pi
        walk_nodes: List[Tuple[float, float, float, bool]] = []
        for idx in range(21):
            u = idx / 20.0
            nx = 10.0 + u * 52.0
            amp = 5.5 if u < 0.72 else 3.2
            ny = 62.0 + math.sin(u * 3.2 * math.pi - phase * 2.0) * amp - (u ** 3) * 18.0
            nr = 2.1 + math.sin(min(1.0, u * 1.12) * math.pi) * 3.7 + (1.4 if u > 0.8 else 0.0)
            walk_nodes.append((nx, ny, nr, u > 0.25))
        hx, hy = _paint_serpent_spline(walk_nodes, flame_scale=0.92, flame_lean=-3.2)
        _draw_dragon_viper_head(hx + 1.5 * sc, hy - 0.5 * sc, flame_scale=0.96)
        apply_directional_osl_rim(body, hx, hy - 8.0 * sc, EM_NEON, max_dist=32.0 * sc, strength=0.68)
        for k in range(3):
            p_k = (t * 2.0 + k * 0.33) % 1.0
            _draw_flame_wisp_particle(vfx, (14.0 - p_k * 10.0) * sc, (64.0 - p_k * 12.0 + k * 2.5) * sc, p_k, BT_EMBER_LIT, EM_NEON, EM_MID)

    elif state == "sleeping":
        br = math.sin(t * 2.0 * math.pi) * 1.0
        sleep_nodes = [
            (63.0, 68.0, 2.6, False), (56.0, 71.5, 4.2, True), (42.0, 72.5, 5.4, True),
            (26.0, 71.0, 5.6, True), (18.0, 64.5, 5.2, True), (24.0, 58.0 + br, 5.2, True),
            (38.0, 56.5 + br, 5.4, True), (52.0, 59.0 + br, 5.0, True), (48.0, 63.0 + br, 4.8, True),
        ]
        hx, hy = _paint_serpent_spline(sleep_nodes, flame_scale=0.36)
        _draw_dragon_viper_head(hx - 1.0 * sc, hy - 1.5 * sc, sleeping=True, flame_scale=0.38)
        apply_directional_osl_rim(body, hx, hy - 6.0 * sc, EM_MID, max_dist=22.0 * sc, strength=0.45)
        _draw_sleep_z_glyphs(vfx, 56, 40, sc, t)

    else:
        sw = math.sin(t * 2.0 * math.pi)
        sw2 = math.sin(t * 4.0 * math.pi)
        dx_g = (sw * 3.8) if state == "dancing" else (sw * 1.2)
        lift_y = 0.0
        f_sc = 1.05
        if state == "cast":
            lift_y = 3.0 if act == 1 else (-6.5 if act == 2 else (-2.0 if act == 3 else 0.0))
            f_sc = 0.85 if act == 1 else (1.42 if act == 2 else 1.15)
        elif state == "dancing":
            lift_y = -abs(sw2) * 3.5
            f_sc = 1.12
        elif state in ("working", "focus"):
            lift_y = -1.2 * sw
            f_sc = 1.18

        coil_nodes = [
            (68.0 + sw * 1.4, 71.5, 2.0, False),
            (60.0 + sw * 0.9, 72.5, 3.3, False),
            (48.0, 72.0, 4.8, True),
            (34.0, 71.5, 5.6, True),
            (22.0, 69.5, 5.8, True),
            (15.0, 63.5, 5.6, True),
            (16.5, 56.0, 5.4, True),
            (25.0, 52.0, 5.8, True),
            (37.0, 52.0, 6.2, True),
            (49.0, 54.5, 6.0, True),
            (55.5, 50.0, 5.6, True),
            (52.0, 43.0, 5.4, True),
            (41.0, 40.5, 5.4, True),
            (28.0 + dx_g * 0.3, 41.5 + lift_y * 0.2, 5.4, True),
            (20.5 + dx_g * 0.4, 36.5 + lift_y * 0.35, 5.2, True),
            (22.0 + dx_g * 0.5, 29.5 + lift_y * 0.55, 5.2, True),
            (29.0 + dx_g * 0.65, 25.0 + lift_y * 0.72, 5.2, True),
            (38.0 + dx_g * 0.8, 24.5 + lift_y * 0.85, 5.2, True),
            (46.0 + dx_g * 0.9, 27.5 + lift_y * 0.95, 5.0, True),
            (52.5 + dx_g, 29.0 + lift_y, 4.8, True),
        ]
        hx, hy = _paint_serpent_spline(coil_nodes, flame_scale=f_sc, flame_lean=-1.2 + sw * 1.2)
        _draw_dragon_viper_head(hx, hy - 0.5 * sc, jaw_open=(state == "cast" and act == 2), flame_scale=f_sc * 1.12)
        apply_directional_osl_rim(body, hx, hy - 12.0 * sc, EM_NEON, max_dist=38.0 * sc, strength=0.78)
        apply_directional_osl_rim(body, 32.0 * sc, 36.0 * sc, EM_LIT, max_dist=28.0 * sc, strength=0.58)

        if state in ("idle", "working", "focus"):
            for k in range(3):
                lf = (t + k * 0.33) % 1.0
                wx = (20.0 + k * 19.0 + math.sin(lf * 2.0 * math.pi + k) * 5.0) * sc
                wy = (48.0 - lf * 36.0) * sc
                _draw_flame_wisp_particle(vfx, wx, wy, lf, EM_CORE, EM_NEON if k != 1 else BT_EMBER_LIT, EM_MID)
            if state in ("working", "focus"):
                _draw_orbit_runes_vfx(vfx, hx + 6.0 * sc, hy + 4.0 * sc, 11.0 * sc, 6.0 * sc, t, 6, EM_NEON, GD_SPEC)
        elif state == "dancing":
            _draw_music_notes_vfx(vfx, t, sc, 14.0, 64.0, 18.0)
            for k in range(3):
                lf = (t * 2.0 + k * 0.33) % 1.0
                _draw_flame_wisp_particle(vfx, (24.0 + k * 16.0) * sc, (44.0 - lf * 24.0) * sc, lf, BT_EMBER_LIT, EM_NEON, EM_MID)
        elif state == "cast" and act == 2:
            p_ex = (t - 0.25) / 0.30
            rad = (8.0 + p_ex * 17.0) * sc
            for k_e in range(10):
                ang = k_e * (math.pi / 5.0) + p_ex * 0.8
                sx_e = int(round(hx + math.cos(ang) * rad))
                sy_e = int(round(hy + math.sin(ang) * rad * 0.78))
                _draw_4pt_star(vpx, work_sz, work_sz, sx_e, sy_e, 2 if k_e % 2 == 0 else 1, EM_NEON if k_e % 2 == 0 else BT_EMBER_LIT, EM_CORE)

    out = _finalize_sprite_canvas(body, vfx, facing, include_ground_shadow, int(40 * sc), int(25 * sc), work_sz - 3)
    if size == 96:
        cell = PixelImage(96, 96, (0, 0, 0, 0))
        cell.alpha_composite(out, (8, 12))
        return cell
    return out


# ==============================================================================
# 2. A CAPIVARA GUARDIA — ESPIRITO ZEN (MASTERCRAFT v2)
# ==============================================================================
def draw_capivara_sprite(
    size: int = 80,
    state: str = "idle",
    frame_idx: int = 0,
    total_frames: int = 24,
    facing: int = 1,
    include_ground_shadow: bool = False,
) -> PixelImage:
    """Desenha **A Capivara Guardiã** em Pixel Art 2D Mastercraft (`64×64`, `80×80` ou `96×96`).

    Fiel a referencia do riacho zen:
    - Pelagem quente terra-canela em 5 tons com textura de pelos e ombros rechonchudos;
    - Focinho quadrado marcante com fenda nasal escura, olhos fechados zen (`︶ ︶`) e runas douradas na testa;
    - Colar dourado trancado com gema esmeralda facetada no peito;
    - Lanterna gotica de ferro equilibrada no topo da cabeca irradiando OSL esmeralda + vaga-lumes com asas.
    """
    work_sz = 80 if size == 96 else size
    sc = work_sz / 80.0
    t = (frame_idx % max(1, total_frames)) / float(max(1, total_frames))
    act = 1 if t < 0.25 else (2 if t < 0.55 else (3 if t < 0.80 else 4))

    body = PixelImage(work_sz, work_sz, (0, 0, 0, 0))
    vfx = PixelImage(work_sz, work_sz, (0, 0, 0, 0))
    db = PixelDraw(body)
    dv = PixelDraw(vfx)
    bpx = body.load()
    vpx = vfx.load()

    def ps(x: float, y: float) -> Tuple[float, float]:
        return (x * sc, y * sc)

    def pi(x: float, y: float) -> Tuple[int, int]:
        return (int(round(x * sc)), int(round(y * sc)))

    def _draw_iron_lantern(lx: float, ly: float, glow_mult: float = 1.0, dim: bool = False) -> Tuple[float, float]:
        """Desenha lanterna gotica de ferro equilibrada sobre a cabeca + chama interna esmeralda."""
        cx, cy = ps(lx, ly)
        ix, iy = int(round(cx)), int(round(cy))
        hw = max(3, int(round(4.6 * sc)))
        hh = max(4, int(round(6.6 * sc)))
        db.rectangle([ix - hw - 1, iy + hh - 1, ix + hw + 1, iy + hh + 1], fill=_px(CP_IRON_DARK))
        db.rectangle([ix - hw, iy - hh + 2, ix + hw, iy + hh - 1], fill=_px(EM_DEEP if dim else EM_OUT))
        db.rectangle([ix - hw + 1, iy - hh + 3, ix + hw - 1, iy + hh - 2], fill=_px(EM_OUT if dim else EM_MID))
        db.polygon([(ix - hw - 2, iy - hh + 2), (ix + hw + 2, iy - hh + 2), (ix, iy - hh - 3)], fill=_px(CP_IRON_DARK))
        db.line([(ix - hw, iy - hh + 1), (ix, iy - hh - 2)], fill=_px(CP_IRON_LIT))
        db.rectangle([ix - 1, iy - hh - 5, ix + 1, iy - hh - 3], fill=_px(CP_IRON_LIT))
        for gx in (ix - hw, ix, ix + hw):
            db.line([(gx, iy - hh + 2), (gx, iy + hh - 1)], fill=_px(CP_IRON_DARK))
        f_pulse = 0.86 + 0.16 * math.sin(t * 4.0 * math.pi)
        if not dim:
            dv.ellipse([ix - hw + 1, iy - hh + 4, ix + hw - 1, iy + hh - 2], fill=_px(EM_NEON))
            dv.ellipse([ix - max(1, hw - 2), iy - hh + 5, ix + max(1, hw - 2), iy + hh - 3], fill=_px(EM_CORE))
            if glow_mult > 1.05:
                _draw_4pt_star(vpx, work_sz, work_sz, ix, iy, max(2, int(3 * sc)), EM_NEON, EM_CORE)
            sp_p = (t * 2.0) % 1.0
            _draw_flame_wisp_particle(vfx, ix + math.sin(sp_p * 6.0) * 3.0 * sc, iy - (hh + 3 + sp_p * 7.0) * sc * f_pulse, sp_p)
        else:
            dv.rectangle([ix - 1, iy, ix + 1, iy + 2], fill=_px(EM_MID))
        return cx, cy

    def _draw_woven_collar(cx_f: float, cy_f: float, half_w_f: float, tilt_y: float = 0.0) -> Tuple[float, float]:
        """Desenha colar dourado trancado estilo tribal-fantasia + gema esmeralda facetada."""
        steps = 9
        for k in range(steps):
            u = k / float(steps - 1) - 0.5
            px_k = cx_f + u * half_w_f * 2.0
            py_k = cy_f + (1.0 - (u * 2.0) ** 2) * 3.8 + u * tilt_y
            ix, iy = pi(px_k, py_k)
            db.polygon([(ix - 2, iy - 1), (ix + 2, iy - 1), (ix, iy + 3)], fill=_px(GD_MID if k % 2 == 0 else GD_DARK))
            _put_safe(bpx, work_sz, work_sz, ix, iy - 1, GD_LIT)
            _put_safe(bpx, work_sz, work_sz, ix, iy + 1, GD_DEEP)
        gx, gy = pi(cx_f + (1.2 if tilt_y != 0 else 0.0), cy_f + 4.8)
        r_g = max(2, int(round(3.2 * sc)))
        db.polygon([(gx, gy - r_g - 1), (gx + r_g, gy), (gx, gy + r_g + 1), (gx - r_g, gy)], fill=_px(GD_LIT))
        db.polygon([(gx, gy - r_g + 1), (gx + r_g - 1, gy), (gx, gy + r_g - 1), (gx - r_g + 1, gy)], fill=_px(EM_MID))
        _put_safe(bpx, work_sz, work_sz, gx, gy - 1, EM_CORE)
        _put_safe(bpx, work_sz, work_sz, gx, gy, EM_NEON)
        return ps(cx_f, cy_f + 4.8)

    def _draw_forehead_runes(fx_f: float, fy_f: float, front: bool = False) -> None:
        """Desenha 3 glifos runicos dourados luminosos na testa da Capivara."""
        bright = GD_SPEC if math.sin(t * 2.0 * math.pi) > -0.2 else GD_LIT
        offsets = ((-3.8, 0.4), (0.0, -0.6), (3.8, 0.4)) if front else ((-2.6, 0.2), (1.0, -0.5), (4.2, 0.4))
        for ox, oy in offsets:
            rx, ry = pi(fx_f + ox, fy_f + oy)
            _put_safe(bpx, work_sz, work_sz, rx, ry - 1, bright)
            _put_safe(bpx, work_sz, work_sz, rx, ry, bright)
            _put_safe(bpx, work_sz, work_sz, rx - 1, ry + 1, GD_MID)
            _put_safe(bpx, work_sz, work_sz, rx + 1, ry + 1, GD_MID)

    if state == "turn":
        br = math.sin(t * 2.0 * math.pi) * 1.1
        ear_tw = -1.2 if (0.58 <= t <= 0.68) else 0.0
        draw_shaded_ellipse(body, 40.0 * sc, (57.5 + br * 0.4) * sc, 20.5 * sc, 16.5 * sc, CP_FUR_RAMP, (0.0, -0.9), "fur", 7)
        for side in (-1, 1):
            draw_shaded_capsule(body, (40.0 + side * 10.5) * sc, (60.0 + br * 0.4) * sc, (40.0 + side * 9.5) * sc, 72.5 * sc, 4.4 * sc, 3.6 * sc, CP_FUR_RAMP, (-0.2 * side, -0.85), "fur", 11)
            px_p, py_p = pi(40.0 + side * 9.5, 73.5)
            db.ellipse([px_p - 4, py_p - 2, px_p + 4, py_p + 2], fill=_px(CP_FUR_DEEP))
        ax, ay = _draw_woven_collar(40.0, 48.0 + br * 0.5, 13.5, 0.0)
        for side in (-1, 1):
            ex_e, ey_e = ps(40.0 + side * 12.2, 26.8 + br + (ear_tw if side == 1 else 0.0))
            draw_shaded_ellipse(body, ex_e, ey_e, 3.8 * sc, 4.2 * sc, CP_FUR_RAMP, (-0.3, -0.9))
            db.ellipse([int(ex_e - 1.8 * sc), int(ey_e - 1.8 * sc), int(ex_e + 1.8 * sc), int(ey_e + 2.0 * sc)], fill=_px(CP_FUR_DEEP))
        draw_shaded_ellipse(body, 40.0 * sc, (36.5 + br) * sc, 13.8 * sc, 12.6 * sc, CP_FUR_RAMP, (0.0, -0.95), "fur", 13)
        draw_shaded_ellipse(body, 40.0 * sc, (41.2 + br) * sc, 7.2 * sc, 5.8 * sc, (CP_SNOUT_DARK, CP_SNOUT_MID, CP_FUR_LIT), (0.0, -0.85))
        nx_c, ny_c = pi(40.0, 41.0 + br)
        db.rectangle([nx_c - 3, ny_c - 2, nx_c - 2, ny_c - 1], fill=_px(CP_ZEN_LINE))
        db.rectangle([nx_c + 2, ny_c - 2, nx_c + 3, ny_c - 1], fill=_px(CP_ZEN_LINE))
        db.line([(nx_c, ny_c - 1), (nx_c, ny_c + 2)], fill=_px(CP_ZEN_LINE))
        db.line([(nx_c - 3, ny_c + 2), (nx_c, ny_c + 3), (nx_c + 3, ny_c + 2)], fill=_px(CP_ZEN_LINE))
        for side in (-1, 1):
            ex_z, ey_z = pi(40.0 + side * 6.8, 35.2 + br)
            db.line([(ex_z - 3, ey_z), (ex_z, ey_z + 1), (ex_z + 3, ey_z)], fill=_px(CP_ZEN_LINE))
            _put_safe(bpx, work_sz, work_sz, ex_z, ey_z + 2, CP_FUR_SPEC)
        _draw_forehead_runes(40.0, 29.2 + br, front=True)
        lx, ly = _draw_iron_lantern(40.0, 17.8 + br)
        apply_directional_osl_rim(body, lx, ly, EM_NEON, max_dist=32.0 * sc, strength=0.78)
        apply_directional_osl_rim(body, ax, ay, EM_LIT, max_dist=18.0 * sc, strength=0.48)

    elif state == "walking":
        ph = t * 2.0 * math.pi
        bounce = -abs(math.sin(ph)) * 2.4
        for hip_x, sw_p in ((23.0, math.sin(ph + math.pi) * 6.5), (49.0, math.sin(ph) * 6.5)):
            fx_p = hip_x + sw_p
            fy_p = 72.5 - max(0.0, -math.cos(ph + (math.pi if hip_x < 35 else 0.0))) * 4.5
            draw_shaded_capsule(body, hip_x * sc, (57.0 + bounce) * sc, fx_p * sc, fy_p * sc, 4.2 * sc, 3.0 * sc, (CP_FUR_DEEP, CP_FUR_DARK, CP_FUR_MID))
        draw_shaded_ellipse(body, 36.0 * sc, (51.5 + bounce) * sc, 21.5 * sc, 13.8 * sc, CP_FUR_RAMP, (-0.3, -0.9), "fur", 17)
        for hip_x, sw_p in ((25.0, math.sin(ph) * 6.5), (47.0, math.sin(ph + math.pi) * 6.5)):
            fx_p = hip_x + sw_p
            fy_p = 73.0 - max(0.0, -math.cos(ph + (0.0 if hip_x < 35 else math.pi))) * 4.5
            draw_shaded_capsule(body, hip_x * sc, (57.5 + bounce) * sc, fx_p * sc, fy_p * sc, 4.4 * sc, 3.2 * sc, CP_FUR_RAMP, (-0.4, -0.85), "fur", 23)
            px_p, py_p = pi(fx_p, fy_p)
            db.ellipse([px_p - 3, py_p - 1, px_p + 4, py_p + 2], fill=_px(CP_FUR_DEEP))
        ax, ay = _draw_woven_collar(50.0, 44.0 + bounce, 9.5, 2.2)
        draw_shaded_ellipse(body, 55.5 * sc, (34.0 + bounce * 0.7) * sc, 12.2 * sc, 9.8 * sc, CP_FUR_RAMP, (-0.2, -0.95), "fur", 29)
        draw_shaded_ellipse(body, 64.0 * sc, (36.8 + bounce * 0.7) * sc, 5.6 * sc, 5.2 * sc, (CP_SNOUT_DARK, CP_SNOUT_MID, CP_FUR_LIT), (-0.1, -0.8))
        draw_shaded_ellipse(body, 48.0 * sc, (24.5 + bounce * 0.7) * sc, 3.6 * sc, 4.0 * sc, CP_FUR_RAMP)
        db.ellipse([int(46.8 * sc), int((23.5 + bounce * 0.7) * sc), int(49.2 * sc), int((26.2 + bounce * 0.7) * sc)], fill=_px(CP_FUR_DEEP))
        ez_x, ez_y = pi(57.8, 32.5 + bounce * 0.7)
        db.line([(ez_x - 3, ez_y), (ez_x, ez_y + 1), (ez_x + 3, ez_y)], fill=_px(CP_ZEN_LINE))
        sn_x, sn_y = pi(66.5, 36.2 + bounce * 0.7)
        db.rectangle([sn_x - 1, sn_y - 1, sn_x + 1, sn_y], fill=_px(CP_ZEN_LINE))
        db.line([(sn_x - 3, sn_y + 3), (sn_x + 1, sn_y + 2)], fill=_px(CP_ZEN_LINE))
        _draw_forehead_runes(56.0, 27.5 + bounce * 0.7)
        lx, ly = _draw_iron_lantern(55.0, 17.5 + bounce * 0.35)
        apply_directional_osl_rim(body, lx, ly, EM_NEON, max_dist=30.0 * sc, strength=0.76)
        for k in range(2):
            fp = (t * 2.0 + k * 0.5) % 1.0
            _draw_flame_wisp_particle(vfx, (16.0 - fp * 10.0) * sc, (71.0 - fp * 8.0) * sc, fp, EM_CORE, (110, 242, 210), EM_MID)

    elif state == "sleeping":
        br = math.sin(t * 2.0 * math.pi) * 1.1
        draw_shaded_ellipse(body, 38.0 * sc, (60.5 + br * 0.5) * sc, 23.0 * sc, 13.5 * sc, CP_FUR_RAMP, (-0.2, -0.9), "fur", 31)
        draw_shaded_ellipse(body, 53.0 * sc, (55.0 + br) * sc, 11.5 * sc, 9.2 * sc, CP_FUR_RAMP, (-0.1, -0.9), "fur", 37)
        draw_shaded_ellipse(body, 61.5 * sc, (58.2 + br) * sc, 5.2 * sc, 4.4 * sc, (CP_SNOUT_DARK, CP_SNOUT_MID, CP_FUR_LIT))
        draw_shaded_ellipse(body, 47.0 * sc, (46.5 + br) * sc, 3.4 * sc, 3.6 * sc, CP_FUR_RAMP)
        ez_x, ez_y = pi(56.0, 54.5 + br)
        db.line([(ez_x - 3, ez_y), (ez_x + 2, ez_y + 1)], fill=_px(CP_ZEN_LINE))
        _draw_forehead_runes(53.0, 49.5 + br)
        lx, ly = _draw_iron_lantern(52.0, 39.5 + br, dim=True)
        apply_directional_osl_rim(body, lx, ly, EM_MID, max_dist=20.0 * sc, strength=0.42)
        _draw_sleep_z_glyphs(vfx, 58, 34, sc, t)

    else:
        sw = math.sin(t * 2.0 * math.pi)
        sw2 = math.sin(t * 4.0 * math.pi)
        br = sw * 1.1
        dx_d = (sw * 2.6) if state == "dancing" else 0.0
        hop = (-abs(sw2) * 3.0) if state == "dancing" else (-3.0 if (state == "cast" and act == 2) else 0.0)
        ear_tw = -1.6 if (0.62 <= t <= 0.72) else 0.0

        draw_shaded_ellipse(body, (38.0 + dx_d * 0.4) * sc, (57.5 + br * 0.4 + hop) * sc, 20.8 * sc, 16.5 * sc, CP_FUR_RAMP, (-0.25, -0.92), "fur", 5)
        draw_shaded_capsule(body, (24.0 + dx_d * 0.3) * sc, (63.0 + hop) * sc, (23.0 + dx_d * 0.3) * sc, (72.5 + hop) * sc, 5.2 * sc, 3.8 * sc, (CP_FUR_DEEP, CP_FUR_DARK, CP_FUR_MID))
        draw_shaded_capsule(body, (44.0 + dx_d * 0.5) * sc, (60.0 + hop) * sc, (47.5 + dx_d * 0.5) * sc, (72.5 + hop) * sc, 4.4 * sc, 3.4 * sc, CP_FUR_RAMP, (-0.3, -0.85), "fur", 9)
        draw_shaded_capsule(body, (34.0 + dx_d * 0.5) * sc, (61.0 + hop) * sc, (36.5 + dx_d * 0.5) * sc, (73.0 + hop) * sc, 4.2 * sc, 3.3 * sc, CP_FUR_RAMP, (-0.3, -0.85), "fur", 11)
        for px_f in (23.0, 36.5, 47.5):
            fx_i, fy_i = pi(px_f + dx_d * 0.4, 73.5 + hop)
            db.ellipse([fx_i - 4, fy_i - 2, fx_i + 4, fy_i + 2], fill=_px(CP_FUR_DEEP))

        ax, ay = _draw_woven_collar(43.5 + dx_d * 0.6, 47.5 + br * 0.5 + hop, 12.2, -1.6)
        draw_shaded_ellipse(body, (51.5 + dx_d) * sc, (26.5 + br + hop + ear_tw) * sc, 3.4 * sc, 3.9 * sc, CP_FUR_RAMP)
        draw_shaded_ellipse(body, (42.5 + dx_d) * sc, (35.8 + br + hop) * sc, 13.8 * sc, 12.0 * sc, CP_FUR_RAMP, (-0.15, -0.95), "fur", 15)
        draw_shaded_ellipse(body, (50.8 + dx_d) * sc, (40.2 + br + hop) * sc, 6.8 * sc, 5.6 * sc, (CP_SNOUT_DARK, CP_SNOUT_MID, CP_FUR_LIT), (-0.1, -0.85))
        draw_shaded_ellipse(body, (32.8 + dx_d) * sc, (27.2 + br + hop) * sc, 3.8 * sc, 4.2 * sc, CP_FUR_RAMP)
        db.ellipse([int((31.2 + dx_d) * sc), int((25.8 + br + hop) * sc), int((34.0 + dx_d) * sc), int((29.0 + br + hop) * sc)], fill=_px(CP_FUR_DEEP))

        snx, sny = pi(53.2 + dx_d, 40.0 + br + hop)
        db.rectangle([snx - 3, sny - 2, snx - 2, sny - 1], fill=_px(CP_ZEN_LINE))
        db.rectangle([snx + 1, sny - 2, snx + 2, sny - 1], fill=_px(CP_ZEN_LINE))
        db.line([(snx - 1, sny - 1), (snx - 1, sny + 2)], fill=_px(CP_ZEN_LINE))
        db.line([(snx - 4, sny + 2), (snx - 1, sny + 3), (snx + 2, sny + 2)], fill=_px(CP_ZEN_LINE))

        for ex_o in (-6.4, 3.6):
            ezx, ezy = pi(47.0 + ex_o + dx_d, 34.2 + br + hop)
            if state == "dancing":
                db.line([(ezx - 2, ezy + 1), (ezx, ezy - 1), (ezx + 2, ezy + 1)], fill=_px(CP_ZEN_LINE))
            else:
                db.line([(ezx - 3, ezy - 1), (ezx - 1, ezy + 1), (ezx + 1, ezy + 1), (ezx + 3, ezy - 1)], fill=_px(CP_ZEN_LINE))
                _put_safe(bpx, work_sz, work_sz, ezx, ezy + 2, CP_FUR_SPEC)

        _draw_forehead_runes(44.2 + dx_d, 28.5 + br + hop)
        glow_m = 1.35 if (state == "cast" and act == 2) else 1.0
        lx, ly = _draw_iron_lantern(42.5 + dx_d * 0.9, 17.5 + br * 0.8 + hop, glow_mult=glow_m)
        apply_directional_osl_rim(body, lx, ly, EM_NEON, max_dist=34.0 * sc, strength=0.80)
        apply_directional_osl_rim(body, ax, ay, EM_LIT, max_dist=20.0 * sc, strength=0.52)

        for f_k in range(3):
            ang = (t + f_k * 0.33) * 2.0 * math.pi
            fx_v = (42.0 + math.cos(ang) * (25.0 + f_k * 2.5)) * sc
            fy_v = (34.0 + math.sin(ang * 2.0 + f_k) * 14.0) * sc
            _draw_wing_firefly_vfx(vfx, fx_v, fy_v, GD_SPEC if f_k == 1 else EM_CORE, GD_LIT if f_k == 1 else EM_NEON, ((frame_idx + f_k) % 2) == 0)

        if state in ("working", "focus"):
            bx0, by0 = pi(54.0, 56.0)
            dv.rectangle([bx0, by0, bx0 + int(19 * sc), by0 + int(8 * sc)], fill=_px(EM_DEEP), outline=_px(EM_MID))
            bars = 2 + int(abs(math.sin(t * 2.0 * math.pi)) * 4)
            for b_i in range(bars):
                seg_x = bx0 + 2 + b_i * max(2, int(3 * sc))
                dv.rectangle([seg_x, by0 + 2, seg_x + max(1, int(2 * sc)), by0 + int(6 * sc)], fill=_px(EM_NEON if b_i < 4 else GD_SPEC))
        elif state == "dancing":
            _draw_music_notes_vfx(vfx, t, sc, 14.0, 62.0, 16.0)
        elif state == "cast" and act == 2:
            p_ex = (t - 0.25) / 0.30
            rad_x = (14.0 + p_ex * 20.0) * sc
            rad_y = (6.0 + p_ex * 7.0) * sc
            dv.ellipse([int(40 * sc - rad_x), int(68 * sc - rad_y), int(40 * sc + rad_x), int(68 * sc + rad_y)], outline=_px(EM_NEON))
            _draw_orbit_runes_vfx(vfx, lx, ly + 8.0 * sc, 20.0 * sc, 10.0 * sc, t * 2.0, 8, GD_SPEC, EM_NEON)

    out = _finalize_sprite_canvas(body, vfx, facing, include_ground_shadow, int(40 * sc), int(22 * sc), work_sz - 3)
    if size == 96:
        cell = PixelImage(96, 96, (0, 0, 0, 0))
        cell.alpha_composite(out, (8, 12))
        return cell
    return out


# ==============================================================================
# 3. O LOBO-GUARA — GUARDIAO DO CERRADO (MASTERCRAFT v2)
# ==============================================================================
def draw_lobo_guara_sprite(
    size: int = 80,
    state: str = "idle",
    frame_idx: int = 0,
    total_frames: int = 24,
    facing: int = 1,
    include_ground_shadow: bool = False,
) -> PixelImage:
    """Desenha **O Lobo-Guará** em Pixel Art 2D Mastercraft (`64×64`, `80×80` ou `96×96`).

    Fiel a referencia do Cerrado noturno:
    - Postura aristocratica esguia sentada em vigilia (e trote quadrupede longo real em `walking`);
    - Patas longas e finas preto-carvao (*meias pretas*), crina dorsal negra arrepiada;
    - Pelagem cobre-siena em 5 tons + gola/peito branco-creme felpudo + cauda espessa de ponta creme;
    - Orelhas grandes pontudas com interior claro + coleira de couro com filigrana ouro e gema esmeralda.
    """
    work_sz = 80 if size == 96 else size
    sc = work_sz / 80.0
    t = (frame_idx % max(1, total_frames)) / float(max(1, total_frames))
    act = 1 if t < 0.25 else (2 if t < 0.55 else (3 if t < 0.80 else 4))

    body = PixelImage(work_sz, work_sz, (0, 0, 0, 0))
    vfx = PixelImage(work_sz, work_sz, (0, 0, 0, 0))
    db = PixelDraw(body)
    dv = PixelDraw(vfx)
    bpx = body.load()
    vpx = vfx.load()

    def ps(x: float, y: float) -> Tuple[float, float]:
        return (x * sc, y * sc)

    def pi(x: float, y: float) -> Tuple[int, int]:
        return (int(round(x * sc)), int(round(y * sc)))

    def _draw_wolf_head_profile(hx_f: float, hy_f: float, tilt_up: float = 0.0, ear_sway: float = 0.0, sleeping: bool = False) -> None:
        """Desenha cabeca esguia de Lobo-Guara voltada para direita com orelhas gigantes pontudas."""
        db.polygon([pi(hx_f - 1.5, hy_f - 4.0), pi(hx_f + 4.5 + ear_sway * 0.5, hy_f - 16.5 - tilt_up), pi(hx_f + 4.8, hy_f - 3.0)], fill=_px(LG_BLACK_MID))
        db.polygon([pi(hx_f - 0.2, hy_f - 5.0), pi(hx_f + 3.6 + ear_sway * 0.5, hy_f - 14.0 - tilt_up), pi(hx_f + 3.8, hy_f - 4.0)], fill=_px(LG_CREAM_MID))
        draw_shaded_ellipse(body, hx_f * sc, hy_f * sc, 7.6 * sc, 6.2 * sc, LG_FUR_RAMP, (-0.35, -0.9), "fur", 13)
        mz_x = hx_f + 12.6
        mz_y = hy_f + 1.4 - tilt_up * 0.85
        draw_shaded_capsule(body, (hx_f + 3.5) * sc, (hy_f + 0.2) * sc, mz_x * sc, mz_y * sc, 4.0 * sc, 2.0 * sc, LG_FUR_RAMP, (-0.2, -0.95))
        draw_shaded_capsule(body, (hx_f + 6.5) * sc, (hy_f + 0.0) * sc, (mz_x + 0.8) * sc, (mz_y - 0.3) * sc, 2.5 * sc, 1.8 * sc, LG_BLACK_RAMP, (-0.2, -0.9))
        db.line([pi(hx_f + 2.5, hy_f + 4.2), pi(mz_x - 2.0, mz_y + 1.8)], fill=_px(LG_CREAM_LIT), width=max(1, int(round(1.4 * sc))))
        nx_i, ny_i = pi(mz_x + 1.2, mz_y - 0.3)
        db.rectangle([nx_i - 1, ny_i - 1, nx_i + 1, ny_i + 1], fill=_px(LG_BLACK_DEEP))
        db.polygon([pi(hx_f - 7.0, hy_f - 2.5), pi(hx_f - 5.5 + ear_sway, hy_f - 17.5 - tilt_up * 0.5), pi(hx_f + 1.2, hy_f - 5.0)], fill=_px(LG_BLACK_DEEP))
        db.polygon([pi(hx_f - 5.8, hy_f - 3.5), pi(hx_f - 4.8 + ear_sway, hy_f - 15.2 - tilt_up * 0.5), pi(hx_f + 0.2, hy_f - 5.5)], fill=_px(LG_FUR_MID))
        db.polygon([pi(hx_f - 4.2, hy_f - 4.8), pi(hx_f - 4.2 + ear_sway, hy_f - 13.5 - tilt_up * 0.5), pi(hx_f - 0.6, hy_f - 6.0)], fill=_px(LG_CREAM_LIT))
        ex, ey = pi(hx_f + 3.2, hy_f - 0.8 - tilt_up * 0.25)
        if sleeping:
            db.line([(ex - 2, ey + 1), (ex + 2, ey + 1)], fill=_px(LG_BLACK_DEEP))
        else:
            db.line([(ex - 2, ey - 2), (ex + 2, ey - 1)], fill=_px(LG_BLACK_DEEP))
            db.rectangle([ex - 1, ey - 1, ex + 1, ey + 1], fill=_px(GD_MID))
            _put_safe(bpx, work_sz, work_sz, ex, ey - 1, GD_SPEC)
            _put_safe(bpx, work_sz, work_sz, ex + 1, ey, OB_OUTLINE)

    def _draw_collar_emerald(cx_f: float, cy_f: float, width_f: float, tilt: float = 1.8) -> Tuple[float, float]:
        """Desenha coleira de couro escuro com filigrana dourada e pendente de esmeralda."""
        x0, y0 = ps(cx_f - width_f * 0.5, cy_f - tilt)
        x1, y1 = ps(cx_f + width_f * 0.5, cy_f + tilt)
        draw_shaded_capsule(body, x0, y0, x1, y1, 2.5 * sc, 2.5 * sc, (LG_BLACK_DEEP, (36, 30, 28), (62, 50, 42)))
        for k in range(5):
            u = (k + 0.5) / 5.0
            gx = int(round(x0 + (x1 - x0) * u))
            gy = int(round(y0 + (y1 - y0) * u))
            _put_safe(bpx, work_sz, work_sz, gx, gy, GD_LIT if k % 2 == 0 else GD_MID)
        px_g, py_g = pi(cx_f + width_f * 0.35, cy_f + tilt + 3.4)
        db.ellipse([px_g - 2, py_g - 3, px_g + 2, py_g + 3], fill=_px(GD_LIT))
        db.ellipse([px_g - 1, py_g - 2, px_g + 1, py_g + 2], fill=_px(EM_NEON))
        _put_safe(bpx, work_sz, work_sz, px_g, py_g - 1, EM_CORE)
        return float(px_g), float(py_g)

    def _draw_black_mane(pts: Sequence[Tuple[float, float]]) -> None:
        """Desenha crina dorsal preta arrepiada em tufos pontudos caracteristica do Lobo-Guara."""
        for idx in range(len(pts) - 1):
            x0, y0 = pts[idx]
            x1, y1 = pts[idx + 1]
            draw_shaded_capsule(body, x0 * sc, y0 * sc, x1 * sc, y1 * sc, 3.2 * sc, 2.8 * sc, LG_BLACK_RAMP, (-0.3, -0.9), "fur", idx * 7)
            mx = (x0 + x1) * 0.5 - 3.6
            my = (y0 + y1) * 0.5 - 1.8
            db.polygon([pi(x0, y0), pi(x1, y1), pi(mx, my)], fill=_px(LG_BLACK_DEEP if idx % 2 == 0 else LG_BLACK_MID))

    if state == "turn":
        br = math.sin(t * 2.0 * math.pi) * 1.0
        draw_shaded_capsule(body, 28.0 * sc, 66.0 * sc, 16.0 * sc, 70.5 * sc, 5.2 * sc, 4.4 * sc, LG_FUR_RAMP, (-0.3, -0.9), "fur", 4)
        draw_shaded_ellipse(body, 15.0 * sc, 70.5 * sc, 4.4 * sc, 3.4 * sc, LG_CREAM_RAMP)
        draw_shaded_ellipse(body, 40.0 * sc, (56.0 + br * 0.4) * sc, 13.5 * sc, 13.0 * sc, LG_FUR_RAMP, (0.0, -0.9), "fur", 7)
        for side in (-1, 1):
            draw_shaded_capsule(body, (40.0 + side * 6.5) * sc, (45.0 + br * 0.4) * sc, (40.0 + side * 5.2) * sc, 56.0 * sc, 3.5 * sc, 2.7 * sc, LG_FUR_RAMP)
            draw_shaded_capsule(body, (40.0 + side * 5.2) * sc, 56.0 * sc, (40.0 + side * 4.8) * sc, 73.0 * sc, 2.5 * sc, 2.1 * sc, LG_BLACK_RAMP)
            fx, fy = pi(40.0 + side * 4.8, 73.5)
            db.ellipse([fx - 3, fy - 1, fx + 3, fy + 2], fill=_px(LG_BLACK_DEEP))
        draw_shaded_ellipse(body, 40.0 * sc, (44.0 + br * 0.5) * sc, 9.6 * sc, 9.2 * sc, LG_CREAM_RAMP, (0.0, -0.9), "fur", 9)
        ax, ay = _draw_collar_emerald(40.0, 35.5 + br * 0.6, 13.0, 0.0)
        for side in (-1, 1):
            db.polygon([pi(40.0 + side * 4.0, 22.0 + br), pi(40.0 + side * 12.5, 6.5 + br), pi(40.0 + side * 10.2, 23.0 + br)], fill=_px(LG_BLACK_DEEP))
            db.polygon([pi(40.0 + side * 5.2, 21.5 + br), pi(40.0 + side * 11.4, 9.5 + br), pi(40.0 + side * 9.2, 22.0 + br)], fill=_px(LG_CREAM_LIT))
        draw_shaded_ellipse(body, 40.0 * sc, (26.0 + br) * sc, 8.6 * sc, 7.6 * sc, LG_FUR_RAMP, (0.0, -0.95), "fur", 15)
        draw_shaded_ellipse(body, 40.0 * sc, (30.5 + br) * sc, 3.8 * sc, 4.2 * sc, LG_BLACK_RAMP)
        for side in (-1, 1):
            ex, ey = pi(40.0 + side * 4.0, 25.0 + br)
            db.rectangle([ex - 1, ey - 1, ex + 1, ey + 1], fill=_px(GD_MID))
            _put_safe(bpx, work_sz, work_sz, ex, ey - 1, GD_SPEC)
        apply_directional_osl_rim(body, ax, ay, EM_NEON, max_dist=20.0 * sc, strength=0.65)

    elif state == "walking":
        ph = t * 2.0 * math.pi
        bob = -abs(math.sin(ph)) * 2.2
        tail_y = 43.0 + math.sin(ph) * 4.0 + bob
        draw_shaded_capsule(body, 22.0 * sc, (41.0 + bob) * sc, 10.0 * sc, tail_y * sc, 4.4 * sc, 3.6 * sc, LG_FUR_RAMP, (-0.3, -0.9), "fur", 2)
        draw_shaded_ellipse(body, 8.5 * sc, (tail_y + 0.8) * sc, 4.0 * sc, 3.2 * sc, LG_CREAM_RAMP)
        for hx_l, sw_p, is_front in ((24.0, math.sin(ph + math.pi) * 9.5, False), (48.0, math.sin(ph) * 9.5, True)):
            kx = hx_l + sw_p * 0.45 + (-2.5 if not is_front else 1.5)
            ky = 56.5 + bob * 0.5
            fx = hx_l + sw_p
            fy = 73.0 - max(0.0, -math.cos(ph + (0.0 if is_front else math.pi))) * 5.0
            draw_shaded_capsule(body, hx_l * sc, (44.0 + bob) * sc, kx * sc, ky * sc, 3.6 * sc, 2.3 * sc, (LG_FUR_DEEP, LG_FUR_DARK, LG_FUR_MID))
            draw_shaded_capsule(body, kx * sc, ky * sc, fx * sc, fy * sc, 2.1 * sc, 1.7 * sc, (LG_BLACK_DEEP, LG_BLACK_MID))
        draw_shaded_capsule(body, 24.0 * sc, (41.0 + bob) * sc, 48.0 * sc, (38.5 + bob) * sc, 7.6 * sc, 8.4 * sc, LG_FUR_RAMP, (-0.3, -0.9), "fur", 5)
        draw_shaded_ellipse(body, 52.0 * sc, (41.0 + bob) * sc, 6.2 * sc, 7.2 * sc, LG_CREAM_RAMP, (-0.2, -0.9), "fur", 8)
        _draw_black_mane([(31.0, 34.0 + bob), (39.0, 32.5 + bob), (46.5, 31.0 + bob), (52.0, 27.5 + bob)])
        for hx_l, sw_p, is_front in ((26.0, math.sin(ph) * 9.5, False), (46.5, math.sin(ph + math.pi) * 9.5, True)):
            kx = hx_l + sw_p * 0.45 + (-2.5 if not is_front else 1.5)
            ky = 56.5 + bob * 0.5
            fx = hx_l + sw_p
            fy = 73.5 - max(0.0, -math.cos(ph + (math.pi if is_front else 0.0))) * 5.0
            draw_shaded_capsule(body, hx_l * sc, (44.0 + bob) * sc, kx * sc, ky * sc, 3.8 * sc, 2.5 * sc, LG_FUR_RAMP, (-0.35, -0.85), "fur", 11)
            draw_shaded_capsule(body, kx * sc, ky * sc, fx * sc, fy * sc, 2.3 * sc, 1.9 * sc, LG_BLACK_RAMP)
            px_p, py_p = pi(fx, fy)
            db.ellipse([px_p - 2, py_p - 1, px_p + 3, py_p + 2], fill=_px(LG_BLACK_DEEP))
        draw_shaded_capsule(body, 48.0 * sc, (36.5 + bob) * sc, 56.0 * sc, (26.5 + bob) * sc, 6.0 * sc, 4.8 * sc, LG_FUR_RAMP, (-0.3, -0.9))
        ax, ay = _draw_collar_emerald(52.5, 32.5 + bob, 9.8, 2.4)
        _draw_wolf_head_profile(58.5, 24.5 + bob, ear_sway=math.sin(ph) * 1.4)
        apply_directional_osl_rim(body, ax, ay, EM_NEON, max_dist=18.0 * sc, strength=0.60)
        for k in range(2):
            fp = (t * 2.0 + k * 0.5) % 1.0
            _draw_flame_wisp_particle(vfx, (18.0 - fp * 10.0) * sc, (71.0 - fp * 10.0) * sc, fp, GD_SPEC, EM_NEON, GD_MID)

    elif state == "sleeping":
        br = math.sin(t * 2.0 * math.pi) * 1.0
        draw_shaded_ellipse(body, 38.0 * sc, (61.5 + br * 0.4) * sc, 20.5 * sc, 11.5 * sc, LG_FUR_RAMP, (-0.2, -0.9), "fur", 19)
        _draw_black_mane([(24.0, 54.0 + br * 0.4), (34.0, 51.0 + br * 0.4), (44.0, 51.5 + br * 0.4)])
        _draw_wolf_head_profile(50.0, 55.5 + br, sleeping=True)
        draw_shaded_capsule(body, 22.0 * sc, 67.0 * sc, 46.0 * sc, 70.0 * sc, 5.2 * sc, 4.4 * sc, LG_FUR_RAMP, (-0.2, -0.9), "fur", 23)
        draw_shaded_ellipse(body, 49.0 * sc, 70.0 * sc, 5.4 * sc, 3.6 * sc, LG_CREAM_RAMP)
        _draw_sleep_z_glyphs(vfx, 56, 36, sc, t)

    else:
        sw = math.sin(t * 2.0 * math.pi)
        sw2 = math.sin(t * 4.0 * math.pi)
        br = sw * 1.0
        hop = (-abs(sw2) * 3.2) if state == "dancing" else (-2.5 if (state == "cast" and act == 2) else 0.0)
        tilt_up = 5.5 if (state == "cast" and act == 2) else (1.5 if state == "dancing" else 0.0)
        ear_sw = (math.sin(t * 4.0 * math.pi) * 1.8) if state == "dancing" else (1.5 if (0.55 <= t <= 0.68) else 0.0)

        tail_wag = (sw2 * 3.5) if state == "dancing" else (sw * 1.2)
        draw_shaded_capsule(body, 22.0 * sc, (66.0 + hop) * sc, (15.0 + tail_wag * 0.4) * sc, (71.0 + hop) * sc, 5.4 * sc, 4.8 * sc, LG_FUR_RAMP, (-0.3, -0.9), "fur", 3)
        draw_shaded_capsule(body, (15.0 + tail_wag * 0.4) * sc, (71.0 + hop) * sc, (27.5 + tail_wag * 0.5) * sc, (72.5 + hop) * sc, 4.6 * sc, 3.8 * sc, LG_FUR_RAMP, (-0.2, -0.9), "fur", 5)
        draw_shaded_ellipse(body, (29.5 + tail_wag * 0.5) * sc, (72.5 + hop) * sc, 4.5 * sc, 3.2 * sc, LG_CREAM_RAMP)

        draw_shaded_capsule(body, 48.0 * sc, (48.0 + hop) * sc, 51.0 * sc, (72.5 + hop) * sc, 2.5 * sc, 2.0 * sc, (LG_BLACK_DEEP, LG_BLACK_MID))
        fx_d, fy_d = pi(51.5, 73.2 + hop)
        db.ellipse([fx_d - 2, fy_d - 1, fx_d + 4, fy_d + 2], fill=_px(LG_BLACK_DEEP))

        draw_shaded_ellipse(body, 28.5 * sc, (58.0 + br * 0.3 + hop) * sc, 11.8 * sc, 13.0 * sc, LG_FUR_RAMP, (-0.35, -0.88), "fur", 7)
        draw_shaded_capsule(body, 32.0 * sc, (66.5 + hop) * sc, 41.5 * sc, (72.5 + hop) * sc, 3.0 * sc, 2.2 * sc, LG_BLACK_RAMP)

        draw_shaded_capsule(body, 30.0 * sc, (54.0 + br * 0.4 + hop) * sc, 43.0 * sc, (35.0 + br * 0.6 + hop) * sc, 10.0 * sc, 8.2 * sc, LG_FUR_RAMP, (-0.35, -0.9), "fur", 11)
        draw_shaded_ellipse(body, 47.0 * sc, (41.5 + br * 0.5 + hop) * sc, 6.2 * sc, 8.8 * sc, LG_CREAM_RAMP, (0.2, -0.85), "fur", 13)

        _draw_black_mane([
            (25.0, 48.0 + hop),
            (29.0, 41.0 + hop),
            (33.5, 34.0 + br * 0.5 + hop),
            (37.0, 27.5 + br * 0.7 + hop),
        ])

        draw_shaded_capsule(body, 43.0 * sc, (44.0 + br * 0.4 + hop) * sc, 44.5 * sc, (55.0 + hop) * sc, 4.2 * sc, 2.7 * sc, LG_FUR_RAMP, (-0.3, -0.85), "fur", 17)
        draw_shaded_capsule(body, 44.5 * sc, (54.5 + hop) * sc, 46.2 * sc, (73.0 + hop) * sc, 2.5 * sc, 2.0 * sc, LG_BLACK_RAMP)
        fx_n, fy_n = pi(47.0, 73.5 + hop)
        db.ellipse([fx_n - 3, fy_n - 1, fx_n + 4, fy_n + 2], fill=_px(LG_BLACK_DEEP))

        draw_shaded_capsule(body, 41.5 * sc, (34.5 + br * 0.6 + hop) * sc, 45.0 * sc, (24.5 + br + hop) * sc, 6.4 * sc, 5.2 * sc, LG_FUR_RAMP, (-0.3, -0.9))
        ax, ay = _draw_collar_emerald(44.0, 32.0 + br * 0.7 + hop, 11.4, 2.6)
        _draw_wolf_head_profile(47.2, 22.8 + br + hop, tilt_up=tilt_up, ear_sway=ear_sw)
        apply_directional_osl_rim(body, ax + 4.0 * sc, ay + 2.0 * sc, EM_NEON, max_dist=22.0 * sc, strength=0.72)

        if state == "idle":
            for k in range(2):
                ang = (t + k * 0.5) * 2.0 * math.pi
                _draw_wing_firefly_vfx(
                    vfx,
                    (58.0 + math.cos(ang) * 9.0) * sc,
                    (36.0 + math.sin(ang) * 12.0 + k * 8.0) * sc,
                    GD_SPEC if k == 0 else EM_CORE,
                    GD_LIT if k == 0 else EM_NEON,
                    ((frame_idx + k) % 2) == 0,
                )
        elif state in ("working", "focus"):
            for r_k in range(3):
                rp = (t + r_k * 0.33) % 1.0
                rad = int(round((5.0 + rp * 18.0) * sc))
                dv.arc([int(ax - rad), int(ay - rad), int(ax + rad), int(ay + rad)], -52, 52, fill=_px(EM_NEON if r_k == 0 else EM_MID))
            _draw_4pt_star(vpx, work_sz, work_sz, int(ax + 12 * sc), int(ay - 4 * sc), 1, GD_SPEC, EM_CORE)
        elif state == "dancing":
            _draw_music_notes_vfx(vfx, t, sc, 16.0, 62.0, 14.0)
        elif state == "cast" and act == 2:
            p_ex = (t - 0.25) / 0.30
            for k in range(8):
                ang = k * (math.pi / 4.0) + p_ex * 2.5
                rad = (7.0 + p_ex * 16.0) * sc
                _draw_4pt_star(vpx, work_sz, work_sz, int(48 * sc + math.cos(ang) * rad), int(26 * sc + math.sin(ang) * rad * 0.72), 2 if k % 2 == 0 else 1, EM_NEON if k % 2 == 0 else GD_SPEC, EM_CORE)

    out = _finalize_sprite_canvas(body, vfx, facing, include_ground_shadow, int(39 * sc), int(21 * sc), work_sz - 3)
    if size == 96:
        cell = PixelImage(96, 96, (0, 0, 0, 0))
        cell.alpha_composite(out, (8, 12))
        return cell
    return out


# ==============================================================================
# 4. O CURUPIRA — PROTECAO & NUCLEO (MASTERCRAFT v2)
# ==============================================================================
def draw_curupira_sprite(
    size: int = 80,
    state: str = "idle",
    frame_idx: int = 0,
    total_frames: int = 24,
    facing: int = 1,
    include_ground_shadow: bool = False,
) -> PixelImage:
    """Desenha **O Curupira** em Pixel Art 2D Mastercraft (`64×64`, `80×80` ou `96×96`).

    Fiel a referencia dark fantasy brasileira:
    - Capuz verde-pinho com bordado dourado em chevron escalonado e ponta traseira;
    - Cabelo ruivo-fogo desgrenhado em 4 tons com faiscas de brasa laranja se soltando ao vento;
    - Rosto bronze expressivo com sobrancelha marcada e olhos ambar luminosos;
    - Manto de samambaias em camadas denteadas sobre os ombros + broche de esmeralda;
    - Braceletes e tornozeleiras douradas, pes descalcos e chama esmeralda multi-linguas banhando o corpo em OSL.
    """
    work_sz = 80 if size == 96 else size
    sc = work_sz / 80.0
    t = (frame_idx % max(1, total_frames)) / float(max(1, total_frames))
    act = 1 if t < 0.25 else (2 if t < 0.55 else (3 if t < 0.80 else 4))
    kin = _compute_maguinho_kinematics(state, frame_idx, total_frames)

    body = PixelImage(work_sz, work_sz, (0, 0, 0, 0))
    vfx = PixelImage(work_sz, work_sz, (0, 0, 0, 0))
    db = PixelDraw(body)
    bpx = body.load()
    vpx = vfx.load()

    def pi(x: float, y: float) -> Tuple[int, int]:
        return (int(round(x * sc)), int(round(y * sc)))

    def _draw_layered_fern_mantle(cx_f: float, cy_f: float, sway: float, front_mode: bool = False) -> None:
        """Desenha manto de samambaias em camadas recortadas com nervura central e luz nas pontas."""
        frond_specs = (
            [(-15.5, 4.0, -0.78, 17.5, FL_DARK, FL_MID), (15.5, 4.0, 0.78, 17.5, FL_DARK, FL_MID),
             (-12.0, 7.5, -0.42, 16.0, FL_MID, FL_LIT), (12.0, 7.5, 0.42, 16.0, FL_MID, FL_LIT),
             (-6.5, 9.5, -0.18, 13.5, FL_LIT, FL_SPEC), (6.5, 9.5, 0.18, 13.5, FL_LIT, FL_SPEC)]
            if front_mode
            else [(-14.0, 3.0, -0.95, 22.0, FL_DEEP, FL_DARK),
                  (-11.0, 5.5, -0.68, 21.0, FL_DARK, FL_MID),
                  (-7.0, 7.0, -0.40, 19.0, FL_MID, FL_LIT),
                  (-2.0, 7.8, -0.14, 16.0, FL_MID, FL_LIT),
                  (3.5, 6.5, 0.22, 14.0, FL_LIT, FL_SPEC)]
        )
        for ox, oy, ang_b, flen, c_base, c_tip in frond_specs:
            bx0, by0 = cx_f + ox * 0.45, cy_f + oy * 0.4
            ang = ang_b + sway * 0.045
            steps = 5
            for s_i in range(steps):
                u = (s_i + 1) / float(steps)
                px_u = bx0 + math.sin(ang) * flen * u - (sway * u * 0.65 if not front_mode else 0.0)
                py_u = by0 + math.cos(ang) * flen * u
                leaf_w = 4.2 - u * 2.2
                db.polygon(
                    [
                        pi(px_u - leaf_w, py_u - 1.5),
                        pi(px_u + leaf_w, py_u - 1.5),
                        pi(px_u + math.sin(ang) * 2.5, py_u + 3.0),
                    ],
                    fill=_px(c_tip if s_i >= 3 else c_base),
                )
            db.line([pi(bx0, by0), pi(bx0 + math.sin(ang) * flen * 0.72, by0 + math.cos(ang) * flen * 0.72)], fill=_px(FL_SPEC if c_tip == FL_SPEC else FL_LIT))

    def _draw_fiery_hair_locks(cx_f: float, cy_f: float, wind: float, front: bool = False) -> None:
        """Desenha mechas flamejantes de cabelo ruivo-fogo + faiscas laranja soltas ao vento."""
        if front:
            locks = (
                (-8.5, -3.5, -12.5, 2.5, CR_HAIR_DEEP),
                (-5.5, -5.0, -7.8, 3.0, CR_HAIR_MID),
                (-2.0, -5.5, -2.5, 3.5, CR_HAIR_LIT),
                (2.0, -5.5, 3.0, 3.5, CR_HAIR_LIT),
                (5.5, -5.0, 8.2, 2.8, CR_HAIR_MID),
                (8.5, -3.5, 12.8, 2.2, CR_HAIR_SPEC),
            )
        else:
            locks = (
                (-5.5, -4.5, -2.5 + wind * 0.4, 3.5, CR_HAIR_DEEP),
                (-2.0, -6.0, 2.2 + wind * 0.6, 4.5, CR_HAIR_MID),
                (1.8, -6.2, 7.2 + wind * 0.8, 3.2, CR_HAIR_LIT),
                (4.8, -5.2, 12.2 + wind * 1.1, -1.2, CR_HAIR_LIT),
                (5.8, -3.2, 13.5 + wind * 1.2, 2.4, CR_HAIR_SPEC),
            )
        for x0, y0, x1, y1, col in locks:
            db.polygon([pi(cx_f + x0 - 2.0, cy_f + y0), pi(cx_f + x0 + 2.4, cy_f + y0), pi(cx_f + x1, cy_f + y1)], fill=_px(col))
        for e_k in range(3):
            lf = (t * 2.0 + e_k * 0.33) % 1.0
            ex_e = (cx_f + (-8.0 if front and e_k == 0 else 8.0) + math.sin(lf * 5.0 + e_k) * 4.5 + wind * 0.7) * sc
            ey_e = (cy_f - 4.0 - lf * 10.0 + e_k * 2.5) * sc
            _draw_flame_wisp_particle(vfx, ex_e, ey_e, lf, CR_HAIR_SPEC, CR_HAIR_LIT, CR_HAIR_MID)

    def _draw_chevron_hood_border(cx_f: float, cy_f: float, rx_f: float, ry_f: float, front: bool = False) -> None:
        """Desenha bordado dourado em chevron na abertura do capuz do Curupira."""
        start_a, end_a = (155, 385) if front else (130, 325)
        db.arc([int((cx_f - rx_f) * sc), int((cy_f - ry_f) * sc), int((cx_f + rx_f) * sc), int((cy_f + ry_f) * sc)], start_a, end_a, fill=_px(GD_MID), width=max(2, int(round(2.2 * sc))))
        for step in range(8):
            ang = math.radians(start_a + (end_a - start_a) * (step / 7.0))
            bx = int(round((cx_f + math.cos(ang) * rx_f) * sc))
            by = int(round((cy_f + math.sin(ang) * ry_f) * sc))
            _put_safe(bpx, work_sz, work_sz, bx, by, GD_SPEC if step % 2 == 0 else GD_DEEP)

    if state == "turn":
        bob = math.sin(t * 2.0 * math.pi) * 1.2
        for side in (-1, 1):
            draw_shaded_capsule(body, (40.0 + side * 5.2) * sc, (55.0 + bob) * sc, (40.0 + side * 5.6) * sc, 72.0 * sc, 3.0 * sc, 2.3 * sc, CR_SKIN_RAMP)
            ax_i, ay_i = pi(40.0 + side * 5.6, 69.5)
            db.rectangle([ax_i - 3, ay_i - 1, ax_i + 3, ay_i + 1], fill=_px(GD_LIT))
            db.ellipse([ax_i - 3, ay_i + 1, ax_i + 4, ay_i + 4], fill=_px(CR_SKIN_LIT))
        db.polygon([pi(31.0, 42.0 + bob), pi(49.0, 42.0 + bob), pi(51.5, 59.5 + bob), pi(28.5, 59.5 + bob)], fill=_px(FL_DARK))
        db.polygon([pi(33.5, 42.5 + bob), pi(46.5, 42.5 + bob), pi(48.0, 58.0 + bob), pi(32.0, 58.0 + bob)], fill=_px(FL_MID))
        db.line([pi(30.0, 52.0 + bob), pi(50.0, 52.0 + bob)], fill=_px(GD_LIT), width=max(1, int(round(1.8 * sc))))
        _draw_layered_fern_mantle(40.0, 40.5 + bob, 0.0, front_mode=True)
        bx_g, by_g = pi(40.0, 42.0 + bob)
        db.polygon([(bx_g, by_g - 3), (bx_g + 3, by_g), (bx_g, by_g + 3), (bx_g - 3, by_g)], fill=_px(GD_LIT))
        _put_safe(bpx, work_sz, work_sz, bx_g, by_g, EM_NEON)
        draw_shaded_ellipse(body, 40.0 * sc, (24.5 + bob) * sc, 15.0 * sc, 14.0 * sc, CR_HOOD_RAMP, (-0.3, -0.9))
        db.polygon([pi(32.0, 14.0 + bob), pi(40.0, 5.5 + bob), pi(48.0, 14.0 + bob)], fill=_px(FL_MID))
        draw_shaded_ellipse(body, 40.0 * sc, (27.5 + bob) * sc, 10.2 * sc, 9.6 * sc, CR_SKIN_RAMP, (0.0, -0.8))
        _draw_chevron_hood_border(40.0, 26.8 + bob, 11.4, 10.6, front=True)
        _draw_fiery_hair_locks(40.0, 23.0 + bob, math.sin(t * 2.0 * math.pi) * 1.4, front=True)
        for side in (-1, 1):
            ex, ey = pi(40.0 + side * 4.0, 27.5 + bob)
            db.line([(ex - 2, ey - 2), (ex + 2, ey - 1)], fill=_px(CR_SKIN_DARK))
            db.rectangle([ex - 2, ey - 1, ex + 1, ey + 1], fill=_px(CR_EYE_MID))
            _put_safe(bpx, work_sz, work_sz, ex, ey - 1, CR_EYE_HOT)
        for side in (-1, 1):
            draw_shaded_capsule(body, (40.0 + side * 10.0) * sc, (46.0 + bob) * sc, (40.0 + side * 4.0) * sc, (51.5 + bob) * sc, 2.5 * sc, 2.2 * sc, CR_SKIN_RAMP)
            wx_c, wy_c = pi(40.0 + side * 5.8, 50.0 + bob)
            db.rectangle([wx_c - 1, wy_c - 1, wx_c + 2, wy_c + 1], fill=_px(GD_LIT))
        fcx, fcy = 40.0 * sc, (48.0 + bob) * sc
        _draw_multi_tongue_emerald_fire(vfx, fcx, fcy, 6.2 * sc, 15.5 * sc, t, 0.2)
        apply_directional_osl_rim(body, fcx, fcy - 4.0 * sc, EM_NEON, max_dist=34.0 * sc, strength=0.78)

    else:
        hip_y = kin["hip_dy"] + kin["hop_y"]
        head_y = kin["head_dy"] + kin["hop_y"]
        lean = kin["lean_x"]
        h_sway = kin["head_sway_x"]
        hair_wind = math.sin(t * 2.0 * math.pi + 0.5) * 2.2 + (-3.2 if state == "walking" else 0.0)
        blink = (state == "idle" and (0.48 <= t <= 0.55))

        if state == "sleeping":
            draw_shaded_ellipse(body, (38.0 + lean) * sc, 67.5 * sc, 15.5 * sc, 5.8 * sc, CR_SKIN_RAMP)
            db.line([pi(28.0, 68.0), pi(48.0, 68.0)], fill=_px(GD_LIT), width=max(1, int(round(1.6 * sc))))
        else:
            for fx_p, fy_p, is_far in ((kin["far_fx"], kin["far_fy"], True), (kin["near_fx"], kin["near_fy"], False)):
                px_hip = 37.5 + lean + (2.5 if is_far else -2.5)
                py_hip = 56.0 + hip_y
                px_kn = px_hip + fx_p * 0.5 + (2.2 if state == "walking" else 1.5)
                py_kn = 63.5 + hip_y + fy_p * 0.4
                px_ft = 38.0 + lean + fx_p
                py_ft = 72.0 + fy_p + kin["hop_y"]
                ramp_l = (CR_SKIN_DARK, CR_SKIN_MID) if is_far else CR_SKIN_RAMP
                draw_shaded_capsule(body, px_hip * sc, py_hip * sc, px_kn * sc, py_kn * sc, 3.0 * sc, 2.5 * sc, ramp_l)
                draw_shaded_capsule(body, px_kn * sc, py_kn * sc, px_ft * sc, py_ft * sc, 2.4 * sc, 2.0 * sc, ramp_l)
                fx_i, fy_i = pi(px_ft, py_ft)
                db.rectangle([fx_i - 2, fy_i - 3, fx_i + 2, fy_i - 1], fill=_px(GD_LIT if not is_far else GD_DARK))
                db.ellipse([fx_i - 3, fy_i - 1, fx_i + 5, fy_i + 2], fill=_px(CR_SKIN_LIT if not is_far else CR_SKIN_DARK))

        _draw_layered_fern_mantle(32.0 + lean, 39.0 + hip_y, kin["cape_sway"], front_mode=False)

        db.polygon([pi(29.0 + lean, 40.0 + hip_y), pi(46.0 + lean, 40.0 + hip_y), pi(48.0 + lean, 58.5 + hip_y), pi(27.5 + lean, 58.5 + hip_y)], fill=_px(FL_DARK))
        db.polygon([pi(32.0 + lean, 40.5 + hip_y), pi(45.0 + lean, 40.5 + hip_y), pi(46.2 + lean, 57.5 + hip_y), pi(31.0 + lean, 57.5 + hip_y)], fill=_px(FL_MID))
        db.line([pi(29.0 + lean, 51.0 + hip_y), pi(47.0 + lean, 51.0 + hip_y)], fill=_px(GD_LIT), width=max(1, int(round(1.8 * sc))))
        db.line([pi(28.0 + lean, 57.5 + hip_y), pi(47.5 + lean, 57.5 + hip_y)], fill=_px(GD_MID))

        bx_g, by_g = pi(43.5 + lean, 42.5 + hip_y)
        db.polygon([(bx_g, by_g - 3), (bx_g + 3, by_g), (bx_g, by_g + 3), (bx_g - 3, by_g)], fill=_px(GD_LIT))
        _put_safe(bpx, work_sz, work_sz, bx_g, by_g, EM_NEON)
        _put_safe(bpx, work_sz, work_sz, bx_g, by_g - 1, EM_CORE)

        _draw_layered_fern_mantle(36.0 + lean, 38.5 + hip_y, kin["cape_sway"] * 0.7, front_mode=False)

        hx_f = 37.5 + lean + h_sway
        hy_f = 24.5 + head_y
        db.polygon([pi(hx_f - 10.0, hy_f - 4.0), pi(hx_f - 21.0 - kin["cape_sway"] * 0.4, hy_f - 1.5), pi(hx_f - 11.5, hy_f + 8.5)], fill=_px(FL_DARK))
        db.line([pi(hx_f - 10.0, hy_f - 4.0), pi(hx_f - 20.0, hy_f - 1.5)], fill=_px(FL_LIT))
        draw_shaded_ellipse(body, hx_f * sc, hy_f * sc, 14.5 * sc, 13.5 * sc, CR_HOOD_RAMP, (-0.35, -0.92))

        fx_f = 42.8 + lean + h_sway
        fy_f = 27.2 + head_y
        draw_shaded_ellipse(body, fx_f * sc, fy_f * sc, 9.4 * sc, 9.0 * sc, CR_SKIN_RAMP, (0.35, -0.55))
        _draw_chevron_hood_border(fx_f - 0.8, fy_f - 0.6, 10.6, 10.2, front=False)
        _draw_fiery_hair_locks(fx_f, fy_f - 4.4, hair_wind, front=False)

        for ex_o, is_near in ((-2.2, False), (3.8, True)):
            ex_i, ey_i = pi(fx_f + ex_o, fy_f + 0.5)
            if state == "sleeping" or blink:
                db.line([(ex_i - 2, ey_i + 1), (ex_i + 2, ey_i + 1)], fill=_px(CR_SKIN_DARK))
            elif state == "dancing":
                db.line([(ex_i - 2, ey_i + 1), (ex_i, ey_i - 1), (ex_i + 2, ey_i + 1)], fill=_px(CR_EYE_HOT))
            else:
                db.line([(ex_i - 2, ey_i - 2), (ex_i + 2, ey_i - 1)], fill=_px(OB_OUTLINE))
                db.rectangle([ex_i - 1, ey_i - 1, ex_i + (2 if is_near else 1), ey_i + 1], fill=_px(CR_EYE_MID))
                _put_safe(bpx, work_sz, work_sz, ex_i, ey_i - 1, CR_EYE_HOT)
                _put_safe(bpx, work_sz, work_sz, ex_i + 1, ey_i, CR_EYE_HOT)
        _put_safe(bpx, work_sz, work_sz, int((fx_f + 4.0) * sc), int((fy_f + 3.2) * sc), CR_SKIN_DARK)
        db.line([pi(fx_f + 1.5, fy_f + 5.2), pi(fx_f + 4.2, fy_f + 5.0)], fill=_px(CR_SKIN_DARK))

        arm_hx = 56.5 + lean + kin["right_arm_x"] * 0.42
        arm_hy = 46.8 + hip_y + kin["right_arm_y"] * 0.55
        draw_shaded_capsule(body, (44.0 + lean) * sc, (43.5 + hip_y) * sc, (arm_hx + 2.0) * sc, (arm_hy + 1.5) * sc, 2.4 * sc, 2.0 * sc, (CR_SKIN_DARK, CR_SKIN_MID))
        draw_shaded_capsule(body, (40.5 + lean) * sc, (44.5 + hip_y) * sc, arm_hx * sc, arm_hy * sc, 2.8 * sc, 2.3 * sc, CR_SKIN_RAMP)
        hx_a, hy_a = pi(arm_hx, arm_hy)
        db.rectangle([hx_a - 3, hy_a - 2, hx_a, hy_a + 2], fill=_px(GD_LIT))
        _put_safe(bpx, work_sz, work_sz, hx_a - 2, hy_a, EM_NEON)
        db.ellipse([hx_a, hy_a - 2, hx_a + int(5.5 * sc), hy_a + 2], fill=_px(CR_SKIN_LIT))

        flame_cx = min(work_sz - 8, max(8, int(round((arm_hx + 4.0 + kin["flame_dx"] * 0.35) * sc))))
        flame_cy = max(14, int(round((arm_hy - 3.0 + kin["flame_dy"] * 0.35) * sc)))
        f_sc = 0.92 * kin["flame_scale"]
        if state != "sleeping":
            _draw_multi_tongue_emerald_fire(vfx, flame_cx, flame_cy, 6.4 * sc * f_sc, 17.5 * sc * f_sc, t, 0.4, lean_x=kin["flame_lean"] * 0.9)
            apply_directional_osl_rim(body, flame_cx, flame_cy - 5.0 * sc, EM_NEON, max_dist=42.0 * sc, strength=0.84)
        else:
            _draw_flame_crest_no_outline(vfx, flame_cx - 4 * sc, flame_cy + 2 * sc, 3.2 * sc, 7.5 * sc, t, 0.4)
            apply_directional_osl_rim(body, flame_cx - 4 * sc, flame_cy, EM_MID, max_dist=22.0 * sc, strength=0.45)

        if state in ("idle", "working", "focus"):
            for s_k in range(3):
                sp_p = (t + s_k * 0.33) % 1.0
                sx_s = (52.0 + math.sin(sp_p * 2.0 * math.pi + s_k * 2.1) * 11.0) * sc
                sy_s = (60.0 - sp_p * 32.0) * sc
                _draw_wing_firefly_vfx(vfx, sx_s, sy_s, GD_SPEC if s_k != 1 else EM_CORE, GD_LIT if s_k != 1 else EM_NEON, ((frame_idx + s_k) % 2) == 0)
            if state in ("working", "focus"):
                _draw_orbit_runes_vfx(vfx, flame_cx, flame_cy - 6.0 * sc, 11.5 * sc, 6.0 * sc, t, 6, EM_NEON, GD_SPEC)
        elif state == "walking":
            for f_k in range(3):
                fp = (t * 2.0 + f_k * 0.33) % 1.0
                _draw_flame_wisp_particle(vfx, (24.0 - fp * 16.0) * sc, (66.0 - fp * 14.0 + f_k * 3.0) * sc, fp, FL_SPEC, GD_LIT, EM_MID)
        elif state == "dancing":
            _draw_music_notes_vfx(vfx, t, sc, 14.0, 62.0, 16.0)
        elif state == "cast" and act == 2:
            p_ex = (t - 0.25) / 0.30
            rad = (6.0 + p_ex * 16.0) * sc
            for k_e in range(10):
                ang = k_e * (math.pi / 5.0) + p_ex * 1.4
                _draw_4pt_star(vpx, work_sz, work_sz, int(round(flame_cx + math.cos(ang) * rad)), int(round(flame_cy - 5 * sc + math.sin(ang) * rad)), 2 if k_e % 2 == 0 else 1, EM_NEON if k_e % 2 == 0 else GD_SPEC, EM_CORE)
        elif state == "sleeping":
            _draw_sleep_z_glyphs(vfx, 52, 26, sc, t)

    out = _finalize_sprite_canvas(body, vfx, facing, include_ground_shadow, int(40 * sc), int(18 * sc), work_sz - 3)
    if size == 96:
        cell = PixelImage(96, 96, (0, 0, 0, 0))
        cell.alpha_composite(out, (8, 12))
        return cell
    return out


def draw_guardian_sprite(
    guardian_id: str,
    size: int = 96,
    state: str = "idle",
    frame_idx: int = 0,
    total_frames: int = 24,
    facing: int = 1,
    include_ground_shadow: bool = False,
) -> PixelImage:
    """Despacha e armazena em cache o desenho 1:1 para qualquer um dos `5` Guardioes do Brasil."""
    fq = frame_idx % max(1, total_frames)
    key = (guardian_id, size, state, fq, total_frames, facing, include_ground_shadow)
    cached = _SPRITE_CACHE.get(key)
    if cached is not None:
        return cached
    if guardian_id == "tokibi":
        out = draw_tokibi_artifice_sprite(size, state, fq, total_frames, facing, include_ground_shadow)
    elif guardian_id == "boitata":
        out = draw_boitata_sprite(size, state, fq, total_frames, facing, include_ground_shadow)
    elif guardian_id == "capivara":
        out = draw_capivara_sprite(size, state, fq, total_frames, facing, include_ground_shadow)
    elif guardian_id == "lobo_guara":
        out = draw_lobo_guara_sprite(size, state, fq, total_frames, facing, include_ground_shadow)
    else:
        out = draw_curupira_sprite(size, state, fq, total_frames, facing, include_ground_shadow)
    _SPRITE_CACHE[key] = out
    return out


def make_pure_silhouette(sprite: PixelImage, fill_rgb: Tuple[int, int, int] = (206, 224, 214)) -> PixelImage:
    """Converte sprite RGBA em silhueta plana monocromatica para validar leitura instantanea (`36-character-design.md`)."""
    w, h = sprite.size
    out = PixelImage(w, h, (0, 0, 0, 0))
    spx = sprite.load()
    opx = out.load()
    for y in range(h):
        for x in range(w):
            if spx[x, y][3] >= 128:
                opx[x, y] = (*fill_rgb, 255)
    return out
