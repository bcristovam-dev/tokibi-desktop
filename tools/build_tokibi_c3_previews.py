# -*- coding: utf-8 -*-
"""Gera previews nativos `1:1` (`240 × 240 px`) em Pixel Art 2D para o **Chaveiro Tokibi (ESP32-C3 Super Mini + ST7789 1,54")**.

Adapta fielmente a identidade visual Mastercraft de `preview_gadgets_boot_1x_480x320.png` e
`tools/build_tokibi_gadgets_esp32_previews.py` para a tela quadrada `240 × 240 px`:
- Mesma paleta *Tokibi Notch Black + Musgo + Ouro de Relicário + Chama Esmeralda*;
- Arco de pedra gótico com aduelas radiais, heras orgânicas, estandarte rúnico, dois braseiros
  com chama esmeralda em espiral S, lua crescente craterada com halo Bayer `4×4`, cidadela distante
  e card com moldura dourada chanfrada `9-slice`;
- **Zero dependências externas obrigatórias:** funciona tanto com `Pillow` quanto com o motor puro
  embutido em Python `stdlib` (`zlib` + `struct`), gerando PNG RGBA `100%` opaco e GIF89a LZW sem
  dithering ou perda de cor.

Saídas geradas em `previews-pixel-arts/tokibi-esp32-c3-supermini-arts/` e espelhadas em `previews/tokibi-esp32-c3-supermini/`:
- `preview_c3_boot_1x_240x240.{png,gif}` (`48q @ 80ms`)
- `preview_c3_idle_1x_240x240.{png,gif}` (`24q @ 90ms`)
- `preview_c3_action_1x_240x240.{png,gif}` (`24q @ 75ms`)
- `preview_c3_photo_1x_240x240.{png,gif}` (`24q @ 95ms`)
- `preview_c3_sleep_1x_240x240.{png,gif}` (`24q @ 110ms`)
- `preview_c3_00_master_sheet.{png,gif}` (prancha comparativa de inspeção)
"""

from __future__ import annotations

import math
import os
import random
import shutil
import struct
import sys
import zlib
from typing import Dict, Iterable, List, Sequence, Tuple

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_DIR = os.path.dirname(SCRIPT_DIR)
OUT_DIR = os.path.join(REPO_DIR, "previews-pixel-arts", "tokibi-esp32-c3-supermini-arts")
PREVIEW_DIR = os.path.join(REPO_DIR, "previews", "tokibi-esp32-c3-supermini")

if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

# Permite importar `BITMAPS` e `ACCENTS` de `build_pixel_font.py` mesmo em ambientes Python sem Pillow.
try:
    from PIL import Image as _PilImageCheck  # noqa: F401
except ModuleNotFoundError:
    import types

    _pil_stub = types.ModuleType("PIL")
    for _sub in ("Image", "ImageDraw", "ImageFont"):
        _mod = types.ModuleType(f"PIL.{_sub}")
        setattr(_pil_stub, _sub, _mod)
        sys.modules[f"PIL.{_sub}"] = _mod
    sys.modules["PIL"] = _pil_stub

# Reutiliza diretamente as matrizes bitmap autorais do repositório.
from build_pixel_font import ACCENTS, BITMAPS  # noqa: E402

# Dimensão física nativa da tela quadrada IPS 1,54" ST7789 do Chaveiro Tokibi (`1:1` sem escala fracionária).
C3_W = 240
C3_H = 240

RGB = Tuple[int, int, int]
RGBA = Tuple[int, int, int, int]

# ==============================================================================
# PALETA OFICIAL TOKIBI MASTERCRAFT (EXATA DE `preview_gadgets_boot_1x_480x320`)
# ==============================================================================
G_OUTLINE: RGB = (6, 7, 9)         # #060709 contorno absoluto 1 px
G_VOID: RGB = (9, 10, 13)          # #090a0d poço escuro
G_CARD_BG: RGB = (12, 14, 19)      # #0c0e13 fundo dos cards
G_CARD_ALT: RGB = (17, 21, 28)     # #11151c cartão interno elevado
G_SLATE_DARK: RGB = (25, 31, 41)   # ferro forjado escuro
G_SLATE_MID: RGB = (42, 52, 68)    # bisel frio intermediário
G_SLATE_LIT: RGB = (78, 96, 124)   # realce metálico frio

M_HOOD_DEEP: RGB = (14, 30, 22)    # #0e1e16
M_HOOD_DARK: RGB = (24, 52, 34)    # #183422
M_HOOD_MID: RGB = (42, 86, 51)     # #2a5633
M_HOOD_LIT: RGB = (70, 130, 68)    # #468244
M_HOOD_SPEC: RGB = (118, 178, 92)  # #76b25c

M_GOLD_DEEP: RGB = (92, 66, 26)    # #5c421a
M_GOLD_DARK: RGB = (148, 110, 46)  # #946e2e
M_GOLD_MID: RGB = (204, 160, 74)   # #cca04a
M_GOLD_LIT: RGB = (244, 220, 136)  # #f4dc88
M_GOLD_SPEC: RGB = (255, 246, 206) # #fff6ce

M_FACE_VOID: RGB = (8, 10, 9)
M_FACE_RIM: RGB = (17, 22, 19)
M_EYE_WARM: RGB = (238, 198, 94)
M_EYE_HOT: RGB = (255, 248, 214)

M_TUNIC_DARK: RGB = (42, 28, 20)
M_TUNIC_MID: RGB = (82, 54, 38)
M_TUNIC_LIT: RGB = (132, 92, 58)
M_HAND_DARK: RGB = (158, 112, 54)
M_HAND_MID: RGB = (210, 158, 86)
M_HAND_LIT: RGB = (248, 212, 142)

VFX_EM_DEEP: RGB = (10, 86, 56)    # #0a5638
VFX_EM_OUT: RGB = (18, 146, 90)    # #12925a
VFX_EM_MID: RGB = (38, 212, 126)   # #26d47e
VFX_EM_LIT: RGB = (116, 248, 174)  # #74f8ae
VFX_EM_CORE: RGB = (236, 255, 242) # #ecfff2

R_STONE_DEEP: RGB = (20, 24, 29)
R_STONE_DARK: RGB = (32, 39, 45)
R_STONE_MID: RGB = (54, 63, 68)
R_STONE_LIT: RGB = (88, 98, 100)
R_STONE_HI: RGB = (124, 136, 132)

R_MOSS_DEEP: RGB = (16, 40, 26)
R_MOSS_DARK: RGB = (30, 68, 40)
R_MOSS_MID: RGB = (52, 108, 58)
R_MOSS_LIT: RGB = (96, 162, 78)
R_MOSS_DEW: RGB = (146, 212, 106)

UI_BLUE: RGB = (89, 170, 255)
UI_CYAN: RGB = (128, 224, 244)
UI_GREEN: RGB = (88, 214, 160)
UI_AMBER: RGB = (242, 176, 94)
UI_CRIMSON: RGB = (206, 74, 92)
UI_BONE: RGB = (240, 236, 226)
UI_MUTED: RGB = (166, 178, 196)
UI_DIM: RGB = (110, 122, 142)

# Glifos da fonte `TokibiForgeSerifV2` (F1 de `tools/tokibi_font_proposals.py`) usados no título `TOKIBI`.
F1_TITLE_GLYPHS: Dict[str, List[str]] = {
    "T": [
        "11111111",
        "10011001",
        "00011000",
        "00011000",
        "00011000",
        "00011000",
        "00011000",
        "00011000",
        "00111100",
    ],
    "O": [
        "001111100",
        "011000110",
        "110000011",
        "110000011",
        "110000011",
        "110000011",
        "110000011",
        "011000110",
        "001111100",
    ],
    "K": [
        "111000111",
        "011001100",
        "011011000",
        "011110000",
        "011110000",
        "011011000",
        "011001100",
        "011000110",
        "111000111",
    ],
    "I": [
        "111111",
        "001100",
        "001100",
        "001100",
        "001100",
        "001100",
        "001100",
        "001100",
        "111111",
    ],
    "B": [
        "111111000",
        "011000110",
        "011000110",
        "011111100",
        "011000110",
        "011000011",
        "011000011",
        "011000011",
        "111111110",
    ],
}

# Máscaras binárias 1-bit extraídas da fonte `Segoe UI` do Windows (0 pixels semitransparentes).
SEGOE_CRISP_PHRASES: Dict[str, List[str]] = {
    "awake": [
        "11111000000000000000000000000000000011000000000000000000110000000000000000",
        "10001100000000000000000000000000000011000000000000000000110000000000000000",
        "10000100011100111001111100011100111111101111001111000111110001110000000000",
        "10000100100110100001101100100110110011000001001101100100110010011000000000",
        "10000100111110110001000100111110100011000111001001100100110010001000000000",
        "10000100100000011101000100100000100011001001001001101100110010001000000000",
        "10001100110000001101101100110000100011011001001001100100110010011001001001",
        "11111000011101111001111000011100100001101111001001100111110001110001001001",
        "00000000000000000001000000000000000000000000000000000000000000000000000000",
        "00000000000000000001000000000000000000000000000000000000000000000000000000",
    ],
    "loading": [
        "00111000000000000000000000000000000000000000000000110000000000000000",
        "11000000000000000000000000000000000000000000000000110000000000000000",
        "10000001111001110111001110011111001111001111000111110001110000000000",
        "10000000001001100110010011010011000001001101100100110010011000000000",
        "10000000111001000100011111010001000111001001100100110010001000000000",
        "10000001001001000100010000010001001001001001101100110010001000000000",
        "11000011001001000100011000010011011001001001100100110010011001001001",
        "01111001111001000100001110011111001111001001100111110001110001001001",
        "00000000000000000000000000000011000000000000000000000000000000000000",
        "00000000000000000000000000011110000000000000000000000000000000000000",
    ],
    "ready": [
        "011110011000000000000000000000000000000000000000000000000000000000000000000000000000011",
        "110000011000000010000000000000000000000000000000000000000000000000000000001000000000011",
        "100000000000000110000000000000000000000000000000000000000000000000000000011000000000011",
        "110000011011111111000111000111110111001111000001111100111100111100111110111100011110011",
        "111100011010000110001101100110111011000001100001100110110001100110110010011000110011011",
        "001110011011100110001111100110010011000011100001100110110001000110110011011000100011011",
        "000110011001110110001000000110010011001101100001100110110001000110110011011000100011000",
        "000110011000110110001100000110010011011001100001100110110001100110110011011000110011011",
        "111100011111100011000111000110010011001111100001111100110000111100110011001100011110011",
        "000000000000000000000000000000000000000000000001100000000000000000000000000000000000000",
        "000000000000000000000000000000000000000000000001100000000000000000000000000000000000000",
        "000000000000000000000000000000000000000000000001100000000000000000000000000000000000000",
    ],
    "lvlup": [
        "1100001111111000011011111011000000011000110011111001100000110000110000000000011110",
        "1100001100001000010011000011000000011000110011001101100000111000110000000000000011",
        "1100001100001100110011000011000000011000110011001101100000111100110000000000000011",
        "1100001100001100110011000011000000011000110011001101100000111100111100110000000011",
        "1100001111101100100011111011000000011000110011111001100000110110110100110000000110",
        "1100001100000111100011000011000000011000110011000001100000110011110110110000001100",
        "1100001100000111100011000011000000011000110011000000000000110011110110100000011000",
        "1100001100000111100011000011000000011001100011000001100000110001110011100011011000",
        "1111101111100011000011111011111000001111000011000001100000110001110011000011011111",
    ],
    "sleep": [
        "11110000000000000000000000000000000000000000000011110001000000000000000000000000000001000000000000000000000000001000000000",
        "10010000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000001000000000",
        "10010011100111100111100000100111011110000000000100000000011110000010011100000111100010000011100011001111001101111001110011",
        "11100010010100100100100000100000010010000000000000000000010010000010010010000100100000000000100100001001001001001000010010",
        "10100011110000000000000000100110000000000000000100000000000010000010011110000000000100000011100000000000001000001001110010",
        "10010010000100100100100100100001010010000000000100000000010010010010010000000100100100000000100100001001000001001000010000",
        "10001011100111100111000110100110011100000000000011110000011110011010011100000111100000000011100111001110000001111001110000",
        "00000000000000000000000000000000000000000000000000000000000010000000000000000000001000000000000000000000000000000000000000",
        "00000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000",
    ],
}

EXTRA_BITMAPS: Dict[str, Tuple[List[str], int]] = {
    "#": (["01010", "11111", "01010", "01010", "11111", "01010", "00000"], 0),
    "°": (["010", "101", "010", "000", "000", "000", "000"], 0),
}


# ==============================================================================
# MOTOR PURO DE RASTERIZAÇÃO PIXEL ART 1:1 + CODIFICADOR PNG RGBA / GIF89a LZW
# ==============================================================================
class PixelBuffer:
    """Buffer de pixels RGBA estritamente opaco/transparente (`alpha` em `{0, 255}`) independente de Pillow."""

    def __init__(self, width: int, height: int, fill: RGBA = (0, 0, 0, 0)) -> None:
        """Inicializa o buffer linear RGBA com dimensões fixas e preenchimento uniforme.

        Parâmetros:
        - `width` (int, entrada): largura do canvas em pixels (`>= 1`).
        - `height` (int, entrada): altura do canvas em pixels (`>= 1`).
        - `fill` (RGBA, entrada): cor inicial `(r, g, b, a)` aplicada a toda a grade.
        """
        self.width = int(width)
        self.height = int(height)
        self.size = (self.width, self.height)
        r, g, b, a = fill
        self.data = bytearray((r, g, b, a)) * (self.width * self.height)

    def copy(self) -> "PixelBuffer":
        """Retorna cópia independente do buffer atual sem compartilhar memória."""
        clone = PixelBuffer(self.width, self.height)
        clone.data[:] = self.data
        return clone

    def get_pixel(self, x: int, y: int) -> RGBA:
        """Lê a cor RGBA de `(x, y)` retornando `(0, 0, 0, 0)` fora dos limites."""
        if not (0 <= x < self.width and 0 <= y < self.height):
            return (0, 0, 0, 0)
        idx = (y * self.width + x) * 4
        d = self.data
        return (d[idx], d[idx + 1], d[idx + 2], d[idx + 3])

    def set_pixel(self, x: int, y: int, col: RGBA) -> None:
        """Grava `(r, g, b, a)` em `(x, y)` respeitando os limites do canvas."""
        if 0 <= x < self.width and 0 <= y < self.height:
            idx = (y * self.width + x) * 4
            d = self.data
            d[idx] = col[0]
            d[idx + 1] = col[1]
            d[idx + 2] = col[2]
            d[idx + 3] = col[3]

    def alpha_composite(self, src: "PixelBuffer", dest: Tuple[int, int] = (0, 0)) -> None:
        """Compõe `src` sobre `self` com limiar binário (`a >= 128` -> opaco `255`), evitando alfa parcial.

        Parâmetros:
        - `src` (PixelBuffer, entrada): camada de origem a sobrepor.
        - `dest` (tuple[int, int], entrada): deslocamento `(dx, dy)` no buffer destino.
        """
        dx, dy = int(dest[0]), int(dest[1])
        sw, sh = src.width, src.height
        dw, dh = self.width, self.height
        sdata = src.data
        ddata = self.data
        # Percorre apenas a interseção visível entre origem e destino mantendo bordas 100% opacas.
        y0 = max(0, -dy)
        y1 = min(sh, dh - dy)
        x0 = max(0, -dx)
        x1 = min(sw, dw - dx)
        for sy in range(y0, y1):
            s_row = sy * sw
            d_row = (sy + dy) * dw + dx
            for sx in range(x0, x1):
                si = (s_row + sx) * 4
                if sdata[si + 3] >= 128:
                    di = (d_row + sx) * 4
                    ddata[di] = sdata[si]
                    ddata[di + 1] = sdata[si + 1]
                    ddata[di + 2] = sdata[si + 2]
                    ddata[di + 3] = 255

    def paste(self, src: "PixelBuffer", dest: Tuple[int, int] = (0, 0)) -> None:
        """Copia todos os pixels de `src` diretamente sobre `self` na posição `(dx, dy)`."""
        dx, dy = int(dest[0]), int(dest[1])
        sw, sh = src.width, src.height
        dw, dh = self.width, self.height
        sdata = src.data
        ddata = self.data
        y0 = max(0, -dy)
        y1 = min(sh, dh - dy)
        x0 = max(0, -dx)
        x1 = min(sw, dw - dx)
        if x1 <= x0:
            return
        span = (x1 - x0) * 4
        # Copia faixa contígua de bytes por linha para acelerar composição de placas inteiras.
        for sy in range(y0, y1):
            si = (sy * sw + x0) * 4
            di = ((sy + dy) * dw + (dx + x0)) * 4
            ddata[di : di + span] = sdata[si : si + span]

    def resize_nearest(self, new_w: int, new_h: int) -> "PixelBuffer":
        """Escala o buffer por vizinho mais próximo (`NEAREST`), preservando pixels duros sem borramento."""
        out = PixelBuffer(new_w, new_h)
        sw, sh = self.width, self.height
        sdata = self.data
        ddata = out.data
        # Mapeia cada coordenada inteira de destino para sua célula correspondente na origem.
        for ny in range(new_h):
            sy = (ny * sh) // new_h
            s_row = sy * sw
            d_row = ny * new_w
            for nx in range(new_w):
                sx = (nx * sw) // new_w
                si = (s_row + sx) * 4
                di = (d_row + nx) * 4
                ddata[di : di + 4] = sdata[si : si + 4]
        return out

    def flip_left_right(self) -> "PixelBuffer":
        """Espelha horizontalmente o buffer pixel a pixel sem interpolação."""
        out = PixelBuffer(self.width, self.height)
        w, h = self.width, self.height
        sdata = self.data
        ddata = out.data
        # Inverte a ordem das colunas em cada linha preservando RGBA exato.
        for y in range(h):
            row = y * w
            for x in range(w):
                si = (row + x) * 4
                di = (row + (w - 1 - x)) * 4
                ddata[di : di + 4] = sdata[si : si + 4]
        return out

    def count_semi_transparent(self) -> int:
        """Conta pixels com canal alpha parcial (`0 < a < 255`) para auditoria estrita RGB565."""
        d = self.data
        count = 0
        # Varre o canal alpha de todos os pixels do buffer garantindo conformidade `semi == 0`.
        for i in range(3, len(d), 4):
            a = d[i]
            if 0 < a < 255:
                count += 1
        return count


class PixelPainter:
    """Primitivas determinísticas de desenho `1:1` (sem anti-aliasing) sobre `PixelBuffer`."""

    def __init__(self, buf: PixelBuffer) -> None:
        """Vincula o pincel ao buffer alvo (`buf` é modificado in-place)."""
        self.buf = buf

    def point(self, xy: Tuple[int, int], fill: RGBA) -> None:
        """Desenha um único pixel sólido em `(x, y)`."""
        self.buf.set_pixel(int(round(xy[0])), int(round(xy[1])), fill)

    def _stamp_disc(self, cx: int, cy: int, width: int, fill: RGBA) -> None:
        """Carimba espessura sólida de traço para linhas com `width > 1`."""
        if width <= 1:
            self.buf.set_pixel(cx, cy, fill)
            return
        r0 = -(width // 2)
        r1 = r0 + width
        # Preenche bloco quadrado compacto compatível com espessuras inteiras de pixel art.
        for dy in range(r0, r1):
            for dx in range(r0, r1):
                self.buf.set_pixel(cx + dx, cy + dy, fill)

    def line(self, pts: Sequence[Tuple[float, float]], fill: RGBA, width: int = 1) -> None:
        """Traça polilinha pixel-perfect pelo algoritmo de Bresenham entre vértices consecutivos.

        Parâmetros:
        - `pts` (Sequence[tuple], entrada): lista de dois ou mais pontos `(x, y)`.
        - `fill` (RGBA, entrada): cor sólida da linha.
        - `width` (int, entrada): espessura em pixels (`>= 1`).
        """
        if len(pts) < 2:
            return
        # Percorre cada segmento consecutivo da polilinha rasterizando via Bresenham inteiro.
        for idx in range(len(pts) - 1):
            x0, y0 = int(round(pts[idx][0])), int(round(pts[idx][1]))
            x1, y1 = int(round(pts[idx + 1][0])), int(round(pts[idx + 1][1]))
            dx = abs(x1 - x0)
            dy = abs(y1 - y0)
            sx = 1 if x0 < x1 else -1
            sy = 1 if y0 < y1 else -1
            err = dx - dy
            while True:
                self._stamp_disc(x0, y0, width, fill)
                if x0 == x1 and y0 == y1:
                    break
                e2 = 2 * err
                if e2 > -dy:
                    err -= dy
                    x0 += sx
                if e2 < dx:
                    err += dx
                    y0 += sy

    def rectangle(
        self,
        box: Sequence[float],
        fill: RGBA | None = None,
        outline: RGBA | None = None,
        width: int = 1,
    ) -> None:
        """Desenha retângulo inclusivo `[x0, y0, x1, y1]` com preenchimento e/ou borda sólida."""
        x0, y0, x1, y1 = (int(round(v)) for v in box)
        if x0 > x1:
            x0, x1 = x1, x0
        if y0 > y1:
            y0, y1 = y1, y0
        if fill is not None:
            # Preenche toda a área interna inclusiva [x0..x1, y0..y1].
            for py in range(y0, y1 + 1):
                for px in range(x0, x1 + 1):
                    self.buf.set_pixel(px, py, fill)
        if outline is not None:
            w = max(1, int(width))
            for t in range(w):
                bx0, by0, bx1, by1 = x0 + t, y0 + t, x1 - t, y1 - t
                if bx0 > bx1 or by0 > by1:
                    break
                for px in range(bx0, bx1 + 1):
                    self.buf.set_pixel(px, by0, outline)
                    self.buf.set_pixel(px, by1, outline)
                for py in range(by0, by1 + 1):
                    self.buf.set_pixel(bx0, py, outline)
                    self.buf.set_pixel(bx1, py, outline)

    def polygon(
        self,
        pts: Sequence[Tuple[float, float]],
        fill: RGBA | None = None,
        outline: RGBA | None = None,
    ) -> None:
        """Rasteriza polígono por varredura scanline (regra par-ímpar) sem anti-aliasing."""
        if len(pts) < 3:
            return
        ipoints = [(float(x), float(y)) for x, y in pts]
        if fill is not None:
            ys = [p[1] for p in ipoints]
            min_y = max(0, int(math.floor(min(ys))))
            max_y = min(self.buf.height - 1, int(math.ceil(max(ys))))
            n = len(ipoints)
            # Varre cada linha horizontal computando interseções exatas com as arestas do polígono.
            for y in range(min_y, max_y + 1):
                sy = y + 0.5
                xs: List[float] = []
                for i in range(n):
                    x1, y1 = ipoints[i]
                    x2, y2 = ipoints[(i + 1) % n]
                    if (y1 <= sy < y2) or (y2 <= sy < y1):
                        t = (sy - y1) / (y2 - y1)
                        xs.append(x1 + t * (x2 - x1))
                xs.sort()
                for k in range(0, len(xs) - 1, 2):
                    px0 = max(0, int(math.floor(xs[k] + 0.5)))
                    px1 = min(self.buf.width - 1, int(math.floor(xs[k + 1] - 0.5)))
                    for px in range(px0, px1 + 1):
                        self.buf.set_pixel(px, y, fill)
        if outline is not None:
            closed = list(ipoints) + [ipoints[0]]
            self.line(closed, outline, width=1)

    def ellipse(
        self,
        box: Sequence[float],
        fill: RGBA | None = None,
        outline: RGBA | None = None,
        width: int = 1,
    ) -> None:
        """Desenha elipse inclusiva `[x0, y0, x1, y1]` com preenchimento e/ou contorno opaco."""
        x0, y0, x1, y1 = (int(round(v)) for v in box)
        if x0 > x1:
            x0, x1 = x1, x0
        if y0 > y1:
            y0, y1 = y1, y0
        cx = (x0 + x1) * 0.5
        cy = (y0 + y1) * 0.5
        rx = max(0.5, (x1 - x0 + 1) * 0.5)
        ry = max(0.5, (y1 - y0 + 1) * 0.5)
        rx_in = max(0.0, rx - width)
        ry_in = max(0.0, ry - width)
        # Avalia distância normalizada para cada célula garantindo simetria limpa em baixas resoluções.
        for py in range(max(0, y0), min(self.buf.height, y1 + 1)):
            dy = py - cy
            for px in range(max(0, x0), min(self.buf.width, x1 + 1)):
                dx = px - cx
                d_out = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)
                if d_out <= 1.0:
                    if outline is not None and (rx_in <= 0.0 or ry_in <= 0.0 or (dx * dx) / (rx_in * rx_in) + (dy * dy) / (ry_in * ry_in) > 1.0):
                        self.buf.set_pixel(px, py, outline)
                    elif fill is not None:
                        self.buf.set_pixel(px, py, fill)


def _png_chunk(tag: bytes, payload: bytes) -> bytes:
    """Empacota um chunk PNG válido com tamanho Big-Endian e CRC32."""
    crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
    return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)


def save_png_rgba(path: str, buf: PixelBuffer) -> None:
    """Grava `PixelBuffer` como PNG RGBA verdadeiro (sem perdas, sem filtros borrados).

    Parâmetros:
    - `path` (str, entrada): caminho completo do arquivo `.png` de saída.
    - `buf` (PixelBuffer, entrada): buffer RGBA fonte a persistir.
    """
    w, h = buf.width, buf.height
    raw = bytearray()
    stride = w * 4
    d = buf.data
    # Precede cada linha com byte de filtro 0 (None) conforme especificação PNG.
    for y in range(h):
        raw.append(0)
        off = y * stride
        raw.extend(d[off : off + stride])
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=6)
    png_bytes = b"\x89PNG\r\n\x1a\n" + _png_chunk(b"IHDR", ihdr) + _png_chunk(b"IDAT", idat) + _png_chunk(b"IEND", b"")
    with open(path, "wb") as fp:
        fp.write(png_bytes)


def _lzw_encode_gif(indices: Sequence[int], min_code_size: int) -> bytes:
    """Codifica matriz de índices em fluxo LZW GIF89a padrão com limpeza dinâmica de tabela (<= 4096)."""
    clear_code = 1 << min_code_size
    eoi_code = clear_code + 1
    out = bytearray()
    bit_buf = 0
    bit_cnt = 0

    def emit(code: int, size: int) -> None:
        nonlocal bit_buf, bit_cnt
        bit_buf |= code << bit_cnt
        bit_cnt += size
        while bit_cnt >= 8:
            out.append(bit_buf & 0xFF)
            bit_buf >>= 8
            bit_cnt -= 8

    code_size = min_code_size + 1
    next_code = eoi_code + 1
    table: Dict[Tuple[int, ...], int] = {(i,): i for i in range(clear_code)}
    emit(clear_code, code_size)

    if not indices:
        emit(eoi_code, code_size)
    else:
        prefix = (indices[0],)
        # Percorre todos os pixels indexados comprimindo sequências contínuas e resetando no limite 4096.
        for px_val in indices[1:]:
            cand = prefix + (px_val,)
            if cand in table:
                prefix = cand
            else:
                emit(table[prefix], code_size)
                if next_code < 4096:
                    table[cand] = next_code
                    next_code += 1
                    if next_code > (1 << code_size) and code_size < 12:
                        code_size += 1
                else:
                    emit(clear_code, code_size)
                    table = {(i,): i for i in range(clear_code)}
                    code_size = min_code_size + 1
                    next_code = eoi_code + 1
                prefix = (px_val,)
        emit(table[prefix], code_size)
        emit(eoi_code, code_size)

    if bit_cnt > 0:
        out.append(bit_buf & 0xFF)

    # Fragmenta em sub-blocos GIF de até 255 bytes terminados em 0x00.
    sub_blocks = bytearray([min_code_size])
    pos = 0
    total = len(out)
    while pos < total:
        chunk_len = min(255, total - pos)
        sub_blocks.append(chunk_len)
        sub_blocks.extend(out[pos : pos + chunk_len])
        pos += chunk_len
    sub_blocks.append(0)
    return bytes(sub_blocks)


def _quantize_frame_palette(
    buf: PixelBuffer,
    max_colors: int = 256,
) -> Tuple[List[RGB], List[int]]:
    """Extrai tabela de cores exata (ou reduzida por passo 4-bit apenas se >256) e índices do quadro."""
    d = buf.data
    n_px = buf.width * buf.height
    palette_map: Dict[RGB, int] = {}
    palette: List[RGB] = []
    indices: List[int] = [0] * n_px

    # Coleta cores únicas mantendo exatidão de pixel quando o quadro cabe em 256 cores.
    for i in range(n_px):
        off = i * 4
        col = (d[off], d[off + 1], d[off + 2])
        idx = palette_map.get(col)
        if idx is None:
            if len(palette) < max_colors:
                idx = len(palette)
                palette_map[col] = idx
                palette.append(col)
            else:
                # Fallback apenas se exceder 256: encontra cor já registrada mais próxima.
                r, g, b = col
                best_i = 0
                best_d = 10**9
                for pi, (pr, pg, pb) in enumerate(palette):
                    dist = (r - pr) * (r - pr) + (g - pg) * (g - pg) + (b - pb) * (b - pb)
                    if dist < best_d:
                        best_d = dist
                        best_i = pi
                idx = best_i
                palette_map[col] = idx
        indices[i] = idx
    return palette, indices


def save_pixel_gif_lossless(path: str, frames: Sequence[PixelBuffer], duration_ms: int = 85) -> None:
    """Grava sequência `PixelBuffer` como GIF89a animado em loop infinito (`loop=0`, zero dithering).

    Usa tabela global quando toda a sequência usa até `256` cores exatas, ou tabela local por quadro
    caso o orçamento combinado ultrapasse `256` — preservando cores nítidas sem ruído Bayer artificial.

    Parâmetros:
    - `path` (str, entrada): caminho do arquivo `.gif` de saída.
    - `frames` (Sequence[PixelBuffer], entrada): lista não vazia de quadros com mesmo tamanho.
    - `duration_ms` (int, entrada): duração de cada quadro em milissegundos (arredondado para `10 ms`).
    """
    assert frames, "A sequência de quadros GIF não pode ser vazia."
    w, h = frames[0].width, frames[0].height
    delay_cs = max(2, int(round(duration_ms / 10.0)))

    # Verifica se todas as cores de todos os quadros cabem em 256 entradas globais.
    global_map: Dict[RGB, int] = {}
    global_pal: List[RGB] = []
    use_global = True
    for fr in frames:
        d = fr.data
        for i in range(0, len(d), 4):
            col = (d[i], d[i + 1], d[i + 2])
            if col not in global_map:
                if len(global_pal) >= 256:
                    use_global = False
                    break
                global_map[col] = len(global_pal)
                global_pal.append(col)
        if not use_global:
            break

    gif = bytearray(b"GIF89a")
    if use_global:
        bits = max(2, math.ceil(math.log2(max(4, len(global_pal)))))
        tbl_len = 1 << bits
        packed_lsd = 0x80 | ((bits - 1) << 4) | (bits - 1)
        gif.extend(struct.pack("<HHBBB", w, h, packed_lsd, 0, 0))
        for i in range(tbl_len):
            col = global_pal[i] if i < len(global_pal) else (0, 0, 0)
            gif.extend(bytes(col))
    else:
        gif.extend(struct.pack("<HHBBB", w, h, 0x70, 0, 0))

    # Extensão Netscape 2.0 para loop contínuo infinito (`loop = 0`).
    gif.extend(b"\x21\xFF\x0BNETSCAPE2.0\x03\x01\x00\x00\x00")

    # Grava cada quadro com Graphic Control Extension (`disposal=2`) e fluxo LZW próprio.
    for fr in frames:
        gif.extend(struct.pack("<BBBBHBB", 0x21, 0xF9, 4, 0x08, delay_cs, 0, 0))
        if use_global:
            d = fr.data
            indices = [global_map[(d[i], d[i + 1], d[i + 2])] for i in range(0, len(d), 4)]
            bits = max(2, math.ceil(math.log2(max(4, len(global_pal)))))
            gif.extend(struct.pack("<BHHHHB", 0x2C, 0, 0, w, h, 0x00))
            gif.extend(_lzw_encode_gif(indices, bits))
        else:
            pal, indices = _quantize_frame_palette(fr, max_colors=256)
            bits = max(2, math.ceil(math.log2(max(4, len(pal)))))
            tbl_len = 1 << bits
            gif.extend(struct.pack("<BHHHHB", 0x2C, 0, 0, w, h, 0x80 | (bits - 1)))
            for i in range(tbl_len):
                col = pal[i] if i < len(pal) else (0, 0, 0)
                gif.extend(bytes(col))
            gif.extend(_lzw_encode_gif(indices, bits))

    gif.append(0x3B)
    with open(path, "wb") as fp:
        fp.write(bytes(gif))
    print(f"Saved {os.path.basename(path)} ({len(frames)} frames @ {duration_ms}ms, global_pal={use_global})")


# ==============================================================================
# UTILITÁRIOS DE COR, FONTES BITMAP, CONTORNO 1PX E PAINEL 9-SLICE
# ==============================================================================
def _px(col: RGB) -> RGBA:
    """Converte tupla RGB em RGBA `100%` opaca (`alpha = 255`)."""
    return (col[0], col[1], col[2], 255)


def mix_rgb(c0: RGB, c1: RGB, t: float) -> RGB:
    """Interpola linearmente duas cores RGB mantendo resultado inteiro dentro de `[0..255]`."""
    f = max(0.0, min(1.0, t))
    return (
        int(round(c0[0] + (c1[0] - c0[0]) * f)),
        int(round(c0[1] + (c1[1] - c0[1]) * f)),
        int(round(c0[2] + (c1[2] - c0[2]) * f)),
    )


def _lookup_bitmap_glyph(ch: str) -> Tuple[List[Tuple[int, int, int, int]], int]:
    """Resolve retângulos bitmap de glifo ASCII/PT-BR sem Pillow."""
    if ch in EXTRA_BITMAPS:
        rows, y_off = EXTRA_BITMAPS[ch]
        w = len(rows[0])
        total_h = len(rows)
        rects: List[Tuple[int, int, int, int]] = []
        for ry, row in enumerate(rows):
            y_top = total_h - ry + y_off
            y_bot = y_top - 1
            for rx, bit in enumerate(row):
                if bit == "1":
                    rects.append((rx, y_bot, rx + 1, y_top))
        return rects, w + 1
    key = ch if (ch in BITMAPS or ch in ACCENTS) else (ch.upper() if ch.upper() in BITMAPS else " ")
    if key in ACCENTS:
        base, kind = ACCENTS[key]
        rows, y_off = BITMAPS[base]
        rows = list(rows)
        w = len(rows[0])
        if kind == "cedilla":
            cx = max(0, w // 2 - 1)
            rows = rows + [("0" * (w // 2) + "1" + "0" * w)[:w], ("0" * cx + "11" + "0" * w)[:w]]
            y_off -= 2
        elif kind.endswith("_low"):
            mark = kind.split("_")[0]
            if mark == "acute":
                rows[0] = ("0" * max(0, w - 2) + "10")[:w]
                rows[1] = ("0" * max(0, w - 3) + "100")[:w]
            elif mark == "circ":
                rows[0] = ("0110" if w >= 4 else "010" + "0" * w)[:w]
                rows[1] = ("1001" if w >= 4 else "101" + "0" * w)[:w]
            elif mark == "tilde":
                rows[0] = ("0101" if w >= 4 else "101" + "0" * w)[:w]
                rows[1] = ("1010" if w >= 4 else "010" + "0" * w)[:w]
    else:
        rows, y_off = BITMAPS[key]
    w = len(rows[0])
    total_h = len(rows)
    rects = []
    # Converte células ativas da matriz em retângulos unitários acima da linha de base.
    for ry, row in enumerate(rows):
        y_top = total_h - ry + y_off
        y_bot = y_top - 1
        for rx, bit in enumerate(row):
            if bit == "1":
                rects.append((rx, y_bot, rx + 1, y_top))
    adv = (w + 1) if key != " " else 3
    return rects, adv


def measure_bitmap_text(text: str, scale: int = 1, spacing: int = 1) -> int:
    """Calcula a largura horizontal exata de um texto na fonte bitmap `5×7`."""
    cur_x = 0
    for ch in text:
        _, adv = _lookup_bitmap_glyph(ch)
        cur_x += (adv - 1 + spacing) * scale
    return max(0, cur_x - spacing * scale)


def draw_bitmap_text(
    buf: PixelBuffer,
    x: int,
    baseline_y: int,
    text: str,
    fill: RGB,
    scale: int = 1,
    spacing: int = 1,
    shadow: RGB | None = G_OUTLINE,
) -> int:
    """Desenha texto pixel art nítido em grade inteira sem anti-aliasing."""
    p = PixelPainter(buf)
    cur_x = x
    for ch in text:
        rects, adv = _lookup_bitmap_glyph(ch)
        if rects:
            passes: List[Tuple[RGB, int]] = [(shadow, max(1, scale // 2))] if shadow is not None else []
            passes.append((fill, 0))
            for col, off in passes:
                col_a = _px(col)
                for rx0, y_bot, rx1, y_top in rects:
                    p.rectangle(
                        [
                            cur_x + rx0 * scale + off,
                            baseline_y - y_top * scale + off,
                            cur_x + rx1 * scale - 1 + off,
                            baseline_y - y_bot * scale - 1 + off,
                        ],
                        fill=col_a,
                    )
        cur_x += (adv - 1 + spacing) * scale
    return cur_x


def draw_f1_title(
    buf: PixelBuffer,
    x: int,
    y: int,
    text: str,
    scale: int = 2,
    fill_bot: RGB = M_GOLD_SPEC,
    fill_top: RGB = UI_BONE,
    shadow: RGB = G_OUTLINE,
) -> int:
    """Desenha título na fonte autoral `TokibiForgeSerifV2` (`F1`) com brilho bipartido e sombra sólida."""
    p = PixelPainter(buf)
    cur_x = x
    for ch in text.upper():
        rows = F1_TITLE_GLYPHS.get(ch)
        if not rows:
            cur_x += 4 * scale
            continue
        gw = len(rows[0])
        gh = len(rows)
        split_r = gh // 2
        # Passo 1: sombra sólida deslocada `(scale, scale)` em contorno absoluto `#060709`.
        for ry, row in enumerate(rows):
            for rx, bit in enumerate(row):
                if bit == "1":
                    p.rectangle(
                        [
                            cur_x + rx * scale + 1,
                            y + ry * scale + 1,
                            cur_x + (rx + 1) * scale - 1 + 1,
                            y + (ry + 1) * scale - 1 + 1,
                        ],
                        fill=_px(shadow),
                    )
        # Passo 2: corpo bipartido (metade superior osso claro, inferior ouro pálido).
        for ry, row in enumerate(rows):
            col_a = _px(fill_top if ry < split_r else fill_bot)
            for rx, bit in enumerate(row):
                if bit == "1":
                    p.rectangle(
                        [
                            cur_x + rx * scale,
                            y + ry * scale,
                            cur_x + (rx + 1) * scale - 1,
                            y + (ry + 1) * scale - 1,
                        ],
                        fill=col_a,
                    )
        cur_x += (gw + 1) * scale
    return cur_x - scale


def draw_crisp_phrase(
    buf: PixelBuffer,
    x: int,
    y: int,
    phrase_id: str,
    fill: RGB,
    shadow: RGB | None = G_OUTLINE,
) -> int:
    """Desenha frase em máscara binária 1-bit da `Segoe UI` (sem pixels semitransparentes)."""
    rows = SEGOE_CRISP_PHRASES[phrase_id]
    h_rows = len(rows)
    w_cols = len(rows[0]) if h_rows else 0
    if shadow is not None:
        sh_a = _px(shadow)
        for ry, row in enumerate(rows):
            for rx, bit in enumerate(row):
                if bit == "1":
                    buf.set_pixel(x + rx + 1, y + ry + 1, sh_a)
    fg_a = _px(fill)
    for ry, row in enumerate(rows):
        for rx, bit in enumerate(row):
            if bit == "1":
                buf.set_pixel(x + rx, y + ry, fg_a)
    return w_cols


def apply_solid_outline(buf: PixelBuffer, outline_rgb: RGB = G_OUTLINE) -> PixelBuffer:
    """Aplica contorno 4-vizinhos de `1 px` estritamente opaco (`alpha=255`) sobre pixels sólidos."""
    w, h = buf.width, buf.height
    out = PixelBuffer(w, h)
    out_px = _px(outline_rgb)
    # Varre a grade adicionando borda escura nos vizinhos transparentes adjacentes ao sprite.
    for y in range(h):
        for x in range(w):
            r, g, b, a = buf.get_pixel(x, y)
            if a >= 128:
                out.set_pixel(x, y, (r, g, b, 255))
                continue
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                if buf.get_pixel(x + dx, y + dy)[3] >= 128:
                    out.set_pixel(x, y, out_px)
                    break
    return out


def draw_dither_halo(
    buf: PixelBuffer,
    cx: int,
    cy: int,
    r_outer: int,
    col_inner: RGB,
    col_outer: RGB,
    strength: float = 0.50,
    quantize_step: int = 8,
) -> None:
    """Desenha halo luminoso em dither Bayer `4×4` opaco com quantização suave para GIF enxuto."""
    bayer4 = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))
    w, h = buf.width, buf.height
    for py in range(max(0, cy - r_outer), min(h, cy + r_outer + 1)):
        row = bayer4[py & 3]
        for px_i in range(max(0, cx - r_outer), min(w, cx + r_outer + 1)):
            dist = math.hypot(px_i - cx, py - cy)
            if dist > r_outer:
                continue
            falloff = max(0.0, 1.0 - dist / float(max(1, r_outer)))
            prob = falloff * falloff * strength
            if prob * 16.0 > row[px_i & 3]:
                r0, g0, b0, _ = buf.get_pixel(px_i, py)
                col = col_inner if falloff > 0.5 else col_outer
                blend = 0.55 if falloff > 0.5 else 0.34
                nr = int((r0 * (1.0 - blend) + col[0] * blend) // quantize_step) * quantize_step
                ng = int((g0 * (1.0 - blend) + col[1] * blend) // quantize_step) * quantize_step
                nb = int((b0 * (1.0 - blend) + col[2] * blend) // quantize_step) * quantize_step
                buf.set_pixel(px_i, py, (min(255, nr), min(255, ng), min(255, nb), 255))


def draw_ornate_gadget_panel(
    buf: PixelBuffer,
    x: int,
    y: int,
    w: int,
    h: int,
    accent: RGB = M_GOLD_MID,
    fill: RGB = G_CARD_BG,
    ornate: bool = True,
    top_gem: bool = False,
) -> None:
    """Desenha painel `9-slice` Dark Fantasy chanfrado com filigrana dourada nos cantos e gema topo."""
    p = PixelPainter(buf)
    x2, y2 = x + w - 1, y + h - 1
    if w < 12 or h < 12:
        return

    p.rectangle([x + 3, y, x2 - 3, y2], fill=_px(G_OUTLINE))
    p.rectangle([x, y + 3, x2, y2 - 3], fill=_px(G_OUTLINE))
    p.rectangle([x + 1, y + 1, x2 - 1, y2 - 1], fill=_px(G_SLATE_DARK))
    p.rectangle([x + 2, y + 2, x2 - 2, y2 - 2], fill=_px(G_SLATE_MID))

    p.line([(x + 4, y + 1), (x2 - 4, y + 1)], fill=_px(G_SLATE_LIT))
    p.line([(x + 1, y + 4), (x + 1, y2 - 4)], fill=_px(G_SLATE_LIT))
    p.line([(x + 4, y2 - 1), (x2 - 4, y2 - 1)], fill=_px(G_OUTLINE))
    p.line([(x2 - 1, y + 4), (x2 - 1, y2 - 4)], fill=_px(G_OUTLINE))

    inner_edge = mix_rgb(M_GOLD_DARK, accent, 0.55)
    p.rectangle([x + 3, y + 3, x2 - 3, y2 - 3], fill=_px(fill), outline=_px(inner_edge))
    p.line([(x + 4, y + 4), (x2 - 4, y + 4)], fill=_px(mix_rgb(fill, G_OUTLINE, 0.55)))

    if not ornate:
        return

    # Cantoneiras ornamentadas douradas com brilho esmeralda restrito aos 4 cantos.
    for cx, cy, sx, sy in ((x + 1, y + 1, 1, 1), (x2 - 1, y + 1, -1, 1), (x + 1, y2 - 1, 1, -1), (x2 - 1, y2 - 1, -1, -1)):
        for st in range(10):
            col = M_GOLD_SPEC if st in (1, 2) else (M_GOLD_LIT if st in (3, 4, 6) else M_GOLD_DARK)
            p.point((cx + sx * st, cy), fill=_px(col))
            p.point((cx, cy + sy * st), fill=_px(col))
            if st < 5:
                p.point((cx + sx * st, cy + sy), fill=_px(M_GOLD_MID if st < 3 else M_GOLD_DEEP))
                p.point((cx + sx, cy + sy * st), fill=_px(M_GOLD_MID if st < 3 else M_GOLD_DEEP))
        p.point((cx + sx * 2, cy + sy * 2), fill=_px(VFX_EM_LIT))
        p.point((cx + sx * 3, cy + sy * 3), fill=_px(VFX_EM_OUT))

    if top_gem and w >= 120:
        mx = x + w // 2
        p.polygon([(mx, y - 1), (mx + 4, y + 2), (mx, y + 5), (mx - 4, y + 2)], fill=_px(M_GOLD_MID), outline=_px(G_OUTLINE))
        p.polygon([(mx, y), (mx + 2, y + 2), (mx, y + 4), (mx - 2, y + 2)], fill=_px(VFX_EM_LIT))
        p.point((mx, y + 1), fill=_px(VFX_EM_CORE))


# ==============================================================================
# COMPANION TOKIBI (`tokibi_maguinho`) + CHAMA ESPIRITUAL ESMERALDA
# ==============================================================================
def _put_px_safe(buf: PixelBuffer, x: int, y: int, col: RGB) -> None:
    """Grava pixel opaco preservando margem de `1 px` da borda interna."""
    if 1 <= x < buf.width - 1 and 1 <= y < buf.height - 1:
        buf.set_pixel(x, y, _px(col))


def _draw_4pt_star(buf: PixelBuffer, cx: int, cy: int, arm: int, arm_col: RGB, core_col: RGB = UI_BONE) -> None:
    """Desenha estrela pixel art opaca de `4` pontas."""
    _put_px_safe(buf, cx, cy, core_col)
    for dist in range(1, arm + 1):
        _put_px_safe(buf, cx - dist, cy, arm_col)
        _put_px_safe(buf, cx + dist, cy, arm_col)
        _put_px_safe(buf, cx, cy - dist, arm_col)
        _put_px_safe(buf, cx, cy + dist, arm_col)


def draw_swirling_emerald_flame(
    buf: PixelBuffer,
    cx: int,
    cy: int,
    t: float,
    scale: float = 1.0,
    lean: float = 0.0,
    large: bool = True,
    spark_ring: bool = False,
) -> None:
    """Desenha Chama Espiritual Esmeralda em espiral S (`0` contorno preto e `0` alfa parcial)."""
    w, h = buf.size
    rx_base = (8.2 if large else 5.4) * scale
    hy_base = (16.0 if large else 10.4) * scale

    y0 = max(2, int(cy - hy_base - 2))
    y1 = min(h - 3, int(cy + (4 if large else 3)))
    x0 = max(2, int(cx - rx_base - 5))
    x1 = min(w - 3, int(cx + rx_base + 5))

    # Constrói o corpo sinuoso da labareda linha a linha preservando o núcleo mais quente na base.
    for py in range(y0, y1 + 1):
        rel = (cy + 3 - py) / max(1.0, hy_base + 3.0)
        if rel < 0.0 or rel > 1.05:
            continue
        whip = math.sin(rel * 4.5 + t * 2.0 * math.pi) * (1.8 if large else 1.2) + lean * rel * 1.15
        profile = math.sin(min(1.0, rel * 1.22) * math.pi * 0.84) * (1.0 - 0.50 * rel)
        hw = rx_base * profile
        if rel > 0.70:
            hw = max(0.9, hw * 0.78)
            whip += math.sin(rel * 7.8 - t * 2.0 * math.pi) * (1.4 if large else 0.9)
        for px_i in range(x0, x1 + 1):
            dx = abs(px_i - (cx + whip))
            if dx <= hw:
                if rel < 0.48 and dx <= hw * 0.52:
                    col = VFX_EM_CORE
                elif rel < 0.70 and dx <= hw * 0.76:
                    col = VFX_EM_LIT
                elif dx <= hw * 0.90:
                    col = VFX_EM_MID
                else:
                    col = VFX_EM_OUT
                _put_px_safe(buf, px_i, py, col)

    # Duas línguas laterais defasadas dando volume vivo à chama.
    for l_side, l_phase in ((-1, 0.0), (1, 0.5)):
        tongue_phase = math.sin((t + l_phase) * 2.0 * math.pi)
        if tongue_phase > -0.35:
            for step in range(4 if large else 3):
                rel_t = 0.22 + step * 0.14
                ty = int(round(cy + 1 - hy_base * rel_t))
                tx = int(round(cx + l_side * (rx_base * 0.76 + step * 0.42 + tongue_phase * 0.85)))
                _put_px_safe(buf, tx, ty, VFX_EM_LIT if step < 2 else VFX_EM_MID)

    # Gotículas em pinch-off subindo pela ponta da chama.
    for pinch_k in range(2):
        p_life = (t * 2.0 + pinch_k * 0.5) % 1.0
        rise_lim = 5.5 if large else 3.5
        drop_y = max(2, int(round(cy - hy_base - 1.5 - p_life * rise_lim)))
        drop_x = int(round(cx + lean * 1.1 + math.sin((t + p_life) * 2.0 * math.pi) * 1.6))
        _put_px_safe(buf, drop_x, drop_y, VFX_EM_CORE if p_life < 0.25 else (VFX_EM_LIT if p_life < 0.6 else M_GOLD_SPEC))

    # Órbita em lemniscata (∞) de 3 brasas ao redor da chama espiritual.
    orb_rx = (9.6 if large else 6.0) * max(0.85, scale)
    orb_ry = (4.8 if large else 3.0) * max(0.85, scale)
    orb_cy = cy - hy_base * 0.48
    for ph, o_col, can_star in ((0.0, M_GOLD_LIT, True), (0.33, VFX_EM_LIT, True), (0.66, M_GOLD_SPEC if spark_ring else VFX_EM_MID, False)):
        ang = (t + ph) * 2.0 * math.pi
        ox = int(round(cx + math.sin(ang) * orb_rx))
        oy = int(round(orb_cy + math.sin(2.0 * ang) * orb_ry))
        if can_star and (spark_ring or math.cos(ang) > 0.1):
            _draw_4pt_star(buf, ox, oy, 1, o_col, UI_BONE)
        else:
            _put_px_safe(buf, ox, oy, o_col)


def _compute_kinematics(state: str, frame_idx: int, total_frames: int) -> Dict[str, float]:
    """Calcula cinemática em 4 atos para `idle`, `working`, `cast`, `dancing` e `sleeping`."""
    t = (frame_idx % max(1, total_frames)) / float(max(1, total_frames))
    act = 1 if t < 0.25 else (2 if t < 0.55 else (3 if t < 0.80 else 4))
    kin: Dict[str, float] = {
        "t": t,
        "act": float(act),
        "hip_dy": 0.0,
        "head_dy": 0.0,
        "hop_y": 0.0,
        "lean_x": 0.0,
        "head_sway_x": 0.0,
        "cape_dy": 0.0,
        "cape_sway": 0.0,
        "near_fx": -4.6,
        "near_fy": 0.0,
        "far_fx": 4.6,
        "far_fy": 0.0,
        "left_arm_x": -3.0,
        "left_arm_y": 0.0,
        "right_arm_x": 0.0,
        "right_arm_y": 0.0,
        "flame_scale": 1.0,
        "flame_lean": 0.0,
        "flame_dy": 0.0,
        "blink": 0.0,
        "eye_mode": 0.0,  # 0 normal, 1 ^ ^ feliz, 2 dormindo
        "sleep_z": 0.0,
        "dance_note": 0.0,
    }
    if state == "idle":
        # Respiração suave com atraso de 1 quadro da cabeça sobre o tronco e piscada dupla assíncrona.
        kin["hip_dy"] = 1.0 if (0.14 <= t < 0.50) else 0.0
        kin["head_dy"] = 1.0 if (0.20 <= t < 0.56) else 0.0
        kin["cape_sway"] = math.sin(t * 2.0 * math.pi) * 1.1
        if 0.27 <= t < 0.31 or 0.63 <= t < 0.67:
            kin["blink"] = 1.0
        elif 0.31 <= t < 0.36 or 0.67 <= t < 0.72:
            kin["blink"] = 2.0
        kin["flame_scale"] = 0.96 + 0.14 * math.sin(t * 2.0 * math.pi)
        kin["flame_lean"] = math.sin(t * 4.0 * math.pi)
    elif state == "working":
        kin["lean_x"] = 1.5
        kin["right_arm_y"] = -2.4 if (0.18 <= t < 0.74) else 0.0
        kin["hip_dy"] = -1.0 if (0.28 <= t < 0.64) else 0.0
        kin["head_dy"] = -1.0 if (0.32 <= t < 0.68) else 0.0
        kin["flame_scale"] = 1.12 + 0.14 * math.sin(t * 4.0 * math.pi)
        kin["flame_lean"] = 0.9 * math.cos(t * 2.0 * math.pi)
    elif state == "cast":
        if act == 1:
            kin["hip_dy"], kin["head_dy"] = 2.2, 2.2
            kin["right_arm_y"], kin["left_arm_y"] = 2.0, 1.5
            kin["left_arm_x"] = -5.5
            kin["flame_scale"] = 0.72
        elif act == 2:
            kin["hop_y"] = -5.2 if t < 0.44 else -2.6
            kin["right_arm_y"], kin["left_arm_y"] = -7.5, -8.5
            kin["left_arm_x"] = -8.0
            kin["flame_scale"] = 1.24
            kin["eye_mode"] = 1.0
            kin["cape_dy"] = 2.5
        elif act == 3:
            kin["hip_dy"] = 1.5 if t < 0.66 else 0.0
            kin["right_arm_y"], kin["left_arm_y"] = -2.0, -2.5
            kin["left_arm_x"] = -6.0
            kin["flame_scale"] = 1.08
            kin["eye_mode"] = 1.0 if t < 0.68 else 0.0
        else:
            kin["left_arm_x"] = -4.5
            kin["flame_scale"] = 0.95
    elif state == "dancing":
        beat = (t * 4.0) % 4.0
        b_idx = int(beat)
        b_frac = beat - b_idx
        bounce = math.sin(b_frac * math.pi)
        kin["eye_mode"] = 1.0 if (0.10 <= b_frac <= 0.90) else 0.0
        if b_idx == 0:
            kin["hip_dy"], kin["head_dy"] = 2.8 * bounce, 2.2 * bounce
            kin["lean_x"], kin["head_sway_x"] = -2.8 * bounce, -2.0 * bounce
            kin["left_arm_x"], kin["left_arm_y"] = -7.5, -7.0 * bounce
            kin["cape_sway"] = -4.0 * bounce
        elif b_idx == 1:
            kin["hop_y"] = -4.5 * bounce
            kin["left_arm_x"], kin["left_arm_y"] = -7.5, -9.0 * bounce
            kin["right_arm_y"] = -8.0 * bounce
            kin["flame_scale"] = 1.10
            kin["dance_note"] = 1.0
        elif b_idx == 2:
            kin["hip_dy"], kin["head_dy"] = 2.8 * bounce, 2.2 * bounce
            kin["lean_x"], kin["head_sway_x"] = 3.0 * bounce, 2.4 * bounce
            kin["right_arm_y"] = -7.5 * bounce
            kin["flame_scale"] = 1.15
            kin["cape_sway"] = 4.6 * bounce
        else:
            kin["hop_y"] = -3.6 * bounce
            kin["head_sway_x"] = math.sin(b_frac * 2.0 * math.pi) * 2.0
            kin["left_arm_x"], kin["left_arm_y"] = -6.8, -7.0 * bounce
            kin["right_arm_y"] = -6.5 * bounce
            kin["flame_scale"] = 1.10
            kin["dance_note"] = 2.0
    elif state == "sleeping":
        kin["hip_dy"] = 6.5
        kin["head_dy"] = 7.5
        kin["right_arm_y"] = 3.5
        kin["eye_mode"] = 2.0
        kin["flame_scale"] = 0.34 + 0.08 * math.sin(t * 2.0 * math.pi)
        kin["sleep_z"] = 1.0
    return kin


def _draw_music_note_pixel(buf: PixelBuffer, x: int, y: int, double_note: bool, col: RGB) -> None:
    """Desenha nota musical pixel art nítida (`♪` ou `♫`) com contorno escuro."""
    w, h = buf.size
    if not (2 <= x < w - 9 and 2 <= y < h - 9):
        return
    d = PixelPainter(buf)
    if not double_note:
        d.rectangle([x, y + 4, x + 4, y + 7], fill=_px(G_OUTLINE))
        d.rectangle([x + 2, y, x + 6, y + 6], fill=_px(G_OUTLINE))
        d.rectangle([x + 1, y + 5, x + 3, y + 6], fill=_px(col))
        d.line([(x + 3, y + 1), (x + 3, y + 6)], fill=_px(col))
        d.line([(x + 3, y + 1), (x + 5, y + 2)], fill=_px(UI_BONE))
    else:
        d.rectangle([x, y + 4, x + 8, y + 7], fill=_px(G_OUTLINE))
        d.rectangle([x + 1, y, x + 8, y + 6], fill=_px(G_OUTLINE))
        d.line([(x + 2, y + 1), (x + 7, y + 1)], fill=_px(UI_BONE))
        d.line([(x + 2, y + 1), (x + 2, y + 6)], fill=_px(col))
        d.line([(x + 7, y + 1), (x + 7, y + 6)], fill=_px(col))
        d.rectangle([x + 1, y + 5, x + 2, y + 6], fill=_px(col))
        d.rectangle([x + 6, y + 5, x + 7, y + 6], fill=_px(col))


def draw_maguinho_sprite(
    size: int = 80,
    state: str = "idle",
    frame_idx: int = 0,
    total_frames: int = 24,
    facing: int = 1,
    include_ground_shadow: bool = True,
) -> PixelBuffer:
    """Desenha um quadro `1:1` nativo do **Maguinho Errante (`Musgo Relicário`)** em `64×64` ou `80×80`.

    Parâmetros:
    - `size` (int, entrada): tamanho quadrado do sprite (`64` para boot compacto, `80` nas cenas principais).
    - `state` (str, entrada): `'idle'`, `'working'`, `'cast'`, `'dancing'` ou `'sleeping'`.
    - `frame_idx` (int, entrada): índice do quadro no ciclo.
    - `total_frames` (int, entrada): quantidade de quadros do ciclo (`24`).
    - `facing` (int, entrada): `+1` direita ou `-1` esquerda.
    - `include_ground_shadow` (bool, entrada): `True` inclui sombra elíptica de contato na base.

    Retorno: `PixelBuffer` RGBA sem pixels semitransparentes.
    """
    large = size >= 64
    sc = size / 80.0
    kin = _compute_kinematics(state, frame_idx, total_frames)
    t = kin["t"]
    hip_y = kin["hip_dy"] + kin["hop_y"]
    head_y = kin["head_dy"] + kin["hop_y"]
    lean = kin["lean_x"]
    h_sway = kin["head_sway_x"]
    sleeping = state == "sleeping"

    def p_body(gx: float, gy: float) -> Tuple[int, int]:
        return (int(round((gx + lean) * sc)), min(size - 3, int(round((gy + hip_y) * sc))))

    def p_head(gx: float, gy: float) -> Tuple[int, int]:
        return (int(round((gx + lean + h_sway) * sc)), min(size - 4, int(round((gy + head_y) * sc))))

    body = PixelBuffer(size, size)
    d = PixelPainter(body)

    # Manga esquerda estendida em gestos de celebração/conjuração (`cast` e `dancing`).
    if state in ("dancing", "cast"):
        p0 = p_body(20, 44)
        p1 = p_body(15 + kin["left_arm_x"] * 0.7, 48 + kin["left_arm_y"])
        w_sh = max(2, int(round(3.0 * sc)))
        w_cuff = max(3, int(round(4.6 * sc)))
        d.polygon([(p0[0], p0[1] - w_sh // 2), (p1[0], p1[1] - w_cuff // 2), (p1[0], p1[1] + w_cuff), (p0[0], p0[1] + w_sh)], fill=_px(M_HOOD_LIT))
        d.polygon([(p0[0], p0[1] + 1), (p1[0], p1[1] + 1), (p1[0], p1[1] + w_cuff), (p0[0], p0[1] + w_sh)], fill=_px(M_HOOD_MID))
        d.line([(p1[0], p1[1] - w_cuff // 2), (p1[0], p1[1] + w_cuff)], fill=_px(M_GOLD_LIT), width=max(1, int(round(1.5 * sc))))
        hw = max(4, int(round(6.0 * sc)))
        hh = max(2, int(round(3.6 * sc)))
        hx0 = p1[0] - hw - 1
        hy0 = p1[1] - max(1, int(round(1.2 * sc)))
        d.rectangle([hx0, hy0, hx0 + hw, hy0 + hh], fill=_px(M_HAND_LIT))
        d.line([(hx0, hy0 + hh), (hx0 + hw, hy0 + hh)], fill=_px(M_HAND_DARK))
        tx = hx0 + hw - 2
        d.rectangle([tx, hy0 - max(1, int(round(1.6 * sc))), tx + max(1, int(round(2.0 * sc))), hy0], fill=_px(M_HAND_LIT))

    # Capa traseira, túnica com cinto e botinhas ágeis.
    sway = kin["cape_sway"]
    cdy = kin["cape_dy"]
    spread = 7.0 if sleeping else 0.0
    d.polygon(
        [
            p_body(18, 39),
            p_body(10 - sway - spread, 54 + cdy),
            p_body(13 - sway - spread, 65 + cdy),
            p_body(28, 61 + cdy * 0.5),
            p_body(42 + spread, 61 + cdy * 0.5),
            p_body(45 + spread, 52),
            p_body(40, 39),
        ],
        fill=_px(M_HOOD_DARK),
    )

    if not sleeping:
        d.polygon([p_body(24, 44), p_body(37, 44), p_body(38, 60), p_body(23, 60)], fill=_px(M_TUNIC_MID))
        d.polygon([p_body(30, 45), p_body(37, 45), p_body(38, 60), p_body(31, 60)], fill=_px(M_TUNIC_DARK))
        d.line([p_body(24, 51), p_body(37, 51)], fill=_px(M_GOLD_DARK), width=max(1, int(round(2 * sc))))
        b0 = p_body(29.5, 50)
        b1 = p_body(32.8, 52.5)
        d.rectangle([b0[0], b0[1], b1[0], b1[1]], fill=_px(M_GOLD_SPEC))

        base_ground_y = 70.5 + kin["hop_y"]
        for fx_off, fy_off, b_top, b_bot, cuff_c, is_near in (
            (kin["far_fx"], kin["far_fy"], M_TUNIC_DARK, M_TUNIC_DARK, M_GOLD_DARK, False),
            (kin["near_fx"], kin["near_fy"], M_TUNIC_LIT, M_TUNIC_MID, M_GOLD_MID, True),
        ):
            hip_x = 30.5 + lean
            foot_cx = hip_x + fx_off
            foot_y = min(size - 3.5, (base_ground_y + fy_off) * sc)
            knee_x = (hip_x + foot_cx) * 0.5 + 0.5
            knee_y = (57.5 + hip_y) * sc
            d.line(
                [(int(round(hip_x * sc)), int(round((55.5 + hip_y) * sc))), (int(round(knee_x * sc)), int(round(knee_y))), (int(round(foot_cx * sc)), int(round(foot_y)))],
                fill=_px(b_bot),
                width=max(2, int(round(3.8 * sc))),
            )
            bw = max(4, int(round(7.8 * sc)))
            bh = max(2, int(round(4.4 * sc)))
            bx0 = int(round((foot_cx - 2.6) * sc))
            by0 = int(round(foot_y - bh * 0.55))
            d.polygon([(bx0, by0), (bx0 + bw - 2, by0), (bx0 + bw, by0 + 1), (bx0 + bw, by0 + bh), (bx0, by0 + bh)], fill=_px(b_top))
            d.line([(bx0, by0 + bh), (bx0 + bw, by0 + bh)], fill=_px(M_TUNIC_DARK))
            d.line([(bx0, by0), (bx0 + bw - 3, by0)], fill=_px(cuff_c))
            if is_near:
                d.point((bx0 + bw - 2, by0 + 1), fill=_px(M_GOLD_LIT))

    # Manto frontal com dobras e filete dourado.
    d.polygon(
        [
            p_body(19, 39),
            p_body(12 - sway * 0.8 - spread, 53 + cdy),
            p_body(15 - sway * 0.6 - spread, 63 + cdy),
            p_body(24.5, 60 + cdy * 0.4),
            p_body(28.5, 51),
            p_body(28, 41),
        ],
        fill=_px(M_HOOD_MID),
    )
    d.polygon([p_body(19, 40), p_body(13.5 - sway * 0.7 - spread, 52 + cdy), p_body(19.5 - sway * 0.3, 59 + cdy), p_body(25.5, 43)], fill=_px(M_HOOD_LIT))
    d.line([p_body(18, 41), p_body(14.5 - sway * 0.6, 52 + cdy)], fill=_px(M_HOOD_SPEC), width=max(1, int(round(1.4 * sc))))
    d.line([p_body(15 - sway * 0.6 - spread, 63 + cdy), p_body(24.5, 60 + cdy * 0.4), p_body(28.5, 51), p_body(29.5, 42.5)], fill=_px(M_GOLD_MID), width=max(1, int(round(1.8 * sc))))
    d.line([p_body(16 - sway * 0.6 - spread, 62 + cdy), p_body(24, 59 + cdy * 0.4)], fill=_px(M_GOLD_SPEC))

    d.polygon([p_body(33.5, 41), p_body(34, 53), p_body(42 + spread, 58 + cdy * 0.4), p_body(45 + spread, 50), p_body(41, 40)], fill=_px(M_HOOD_MID))
    d.polygon([p_body(36, 44), p_body(43 + spread, 50), p_body(41 + spread, 57 + cdy * 0.4), p_body(35, 52)], fill=_px(M_HOOD_DARK))
    d.line([p_body(34.5, 53), p_body(42 + spread, 58 + cdy * 0.4), p_body(45 + spread, 50)], fill=_px(M_GOLD_LIT), width=max(1, int(round(1.6 * sc))))
    d.line([p_body(43 + spread, 45), p_body(44.5 + spread, 50)], fill=_px(VFX_EM_LIT), width=1)
    cx_clasp, cy_clasp = p_body(30.8, 42.8)
    d.rectangle([cx_clasp - max(1, int(round(1.5 * sc))), cy_clasp - 1, cx_clasp + max(1, int(round(1.5 * sc))), cy_clasp + max(1, int(round(1.5 * sc)))], fill=_px(M_GOLD_SPEC), outline=_px(M_GOLD_DEEP))

    # Capuz musgo volumoso, vazio facial escuro e filete dourado.
    tip_lag = -kin["cape_sway"] * 0.40 + (2.8 if sleeping else 0.0)
    d.polygon(
        [
            p_head(10 + tip_lag * 0.45, 29 + abs(tip_lag) * 0.28),
            p_head(11.5, 22),
            p_head(15.5, 16),
            p_head(22, 12),
            p_head(30, 10.5),
            p_head(38.5, 12.5),
            p_head(44.5, 18.5),
            p_head(46.5, 28),
            p_head(44.5, 37.5),
            p_head(38, 42.5),
            p_head(23.5, 42.5),
            p_head(15.5, 36.5),
        ],
        fill=_px(M_HOOD_MID),
    )
    d.polygon([p_head(13.5, 22), p_head(17, 15.5), p_head(24, 11.8), p_head(32.5, 11.2), p_head(38, 13.5), p_head(31, 19.5), p_head(18.5, 26)], fill=_px(M_HOOD_LIT))
    d.line([p_head(18.5, 14.5), p_head(25, 11.8), p_head(33, 11.4), p_head(37.5, 13)], fill=_px(M_HOOD_SPEC), width=max(1, int(round(1.8 * sc))))
    d.polygon([p_head(10.5 + tip_lag * 0.4, 29), p_head(16, 36.5), p_head(23.5, 41.5), p_head(20, 31), p_head(15.5, 25)], fill=_px(M_HOOD_DARK))

    d.polygon([p_head(25.5, 22), p_head(32, 18.5), p_head(39, 19.5), p_head(43.5, 25.5), p_head(44, 34.5), p_head(38.5, 40), p_head(27.5, 40), p_head(23.5, 32)], fill=_px(M_FACE_VOID))
    d.line([p_head(25, 31), p_head(26.5, 22.5), p_head(33, 19.8), p_head(38.5, 20.5)], fill=_px(M_FACE_RIM))
    d.line([p_head(23.5, 32), p_head(25.5, 21.5), p_head(32, 18.2), p_head(39, 19.2), p_head(44, 24.5)], fill=_px(M_GOLD_SPEC), width=max(1, int(round(2.0 * sc))))
    d.line([p_head(23.5, 32.5), p_head(27, 40.5), p_head(38.5, 40.8), p_head(44, 35.5)], fill=_px(M_GOLD_MID), width=max(1, int(round(1.8 * sc))))
    d.line([p_head(44.2, 25.5), p_head(44.2, 34.5)], fill=_px(VFX_EM_LIT), width=1)

    # Olhos luminosos verticais com expressão por estado.
    ex_l = int(round((31.5 + lean + h_sway) * sc))
    ex_r = int(round((38.8 + lean + h_sway) * sc))
    ey_t = int(round((26.2 + head_y) * sc))
    ew = max(1, int(round(2.6 * sc)))
    eh = max(3, int(round(6.8 * sc)))
    emode = int(kin["eye_mode"])
    bl = int(kin["blink"])
    if emode == 2:
        for ex in (ex_l, ex_r):
            d.line([(ex, ey_t + eh - 1), (ex + ew, ey_t + eh - 1)], fill=_px(M_EYE_WARM), width=max(1, int(round(1.4 * sc))))
    elif emode == 1:
        for ex in (ex_l - max(1, int(round(sc))), ex_r + max(1, int(round(sc)))):
            d.line([(ex, ey_t + eh // 2 + 1), (ex + max(1, ew // 2), ey_t + 1), (ex + ew, ey_t + eh // 2 + 1)], fill=_px(M_EYE_HOT), width=max(1, int(round(1.4 * sc))))
    elif bl == 2:
        for ex in (ex_l, ex_r):
            d.rectangle([ex, ey_t + eh - 2, ex + ew - 1, ey_t + eh - 1], fill=_px(M_GOLD_MID))
    elif bl == 1:
        for ex in (ex_l, ex_r):
            d.rectangle([ex, ey_t + eh // 2, ex + ew - 1, ey_t + eh - 1], fill=_px(M_EYE_WARM))
    else:
        for ex in (ex_l, ex_r):
            d.rectangle([ex, ey_t, ex + ew - 1, ey_t + eh - 1], fill=_px(M_EYE_WARM))
            d.rectangle([ex, ey_t, ex + ew - 1, ey_t + max(1, (eh * 2) // 3)], fill=_px(M_EYE_HOT))

    # Braço direito conjurador sustentando a chama espiritual na palma.
    ax0, ay0 = p_body(38.5, 44 + kin["right_arm_y"] * 0.4)
    ax1, ay1 = p_body(49 + kin["right_arm_x"], 44 + kin["right_arm_y"])
    d.polygon([(ax0, ay0), (ax1, ay1 - max(1, int(round(2 * sc)))), (ax1, ay1 + max(4, int(round(6.5 * sc)))), (ax0, ay0 + max(4, int(round(6.5 * sc))))], fill=_px(M_HOOD_MID))
    d.polygon([(ax0, ay0 + max(2, int(round(2.5 * sc)))), (ax1, ay1 + max(2, int(round(2.5 * sc)))), (ax1, ay1 + max(4, int(round(6.5 * sc)))), (ax0, ay0 + max(4, int(round(6.5 * sc))))], fill=_px(M_HOOD_DARK))
    d.line([(ax1, ay1 - max(1, int(round(2 * sc)))), (ax1, ay1 + max(4, int(round(6.5 * sc))))], fill=_px(M_GOLD_SPEC), width=max(1, int(round(1.6 * sc))))
    hx, hy = ax1 + 1, ay1
    hw, hh = max(5, int(round(8.2 * sc))), max(3, int(round(4.4 * sc)))
    d.rectangle([hx, hy, hx + hw, hy + hh], fill=_px(M_HAND_LIT))
    d.line([(hx, hy + hh), (hx + hw, hy + hh)], fill=_px(M_HAND_DARK))
    d.rectangle([hx + 1, hy - max(1, int(round(2 * sc))), hx + max(2, int(round(2.5 * sc))), hy], fill=_px(M_HAND_LIT))
    d.line([(hx + hw - 2, hy - 1), (hx + hw + 1, hy - 2)], fill=_px(VFX_EM_LIT), width=1)

    flame_cx = min(size - (10 if large else 6), hx + hw // 2 + 2)
    flame_cy = max(int(round(22.0 * sc)), hy - (8 if large else 5) + int(round(kin["flame_dy"] * sc)))
    sh_rx = max(6, int(round((14.0 if not sleeping else 17.0) * sc - abs(kin["hop_y"]) * 0.75 * sc)))
    sh_cx = int(round((30 + lean) * sc))

    # Contorno 1 px apenas no corpo físico antes da chama e partículas VFX.
    outlined = apply_solid_outline(body, G_OUTLINE)
    od = PixelPainter(outlined)
    if include_ground_shadow:
        od.line([(sh_cx - sh_rx, size - 2), (sh_cx + sh_rx, size - 2)], fill=_px((12, 16, 20)))

    draw_swirling_emerald_flame(
        outlined,
        cx=flame_cx,
        cy=flame_cy,
        t=t,
        scale=float(kin["flame_scale"]),
        lean=float(kin["flame_lean"]),
        large=large,
        spark_ring=state in ("working", "cast", "dancing"),
    )

    # VFX específicos por estado do mascote (100% opacos).
    if state == "idle":
        if math.sin(t * 2.0 * math.pi) > 0.15:
            _draw_4pt_star(outlined, max(2, flame_cx - int(round(6 * sc))), min(size - 3, flame_cy + int(round(8 * sc))), 1, M_GOLD_LIT, VFX_EM_CORE)
    elif state == "working":
        for s_k in range(4):
            ang = t * 2.0 * math.pi + s_k * (math.pi / 2.0)
            ax = int(round(sh_cx + math.cos(ang) * 19.0 * sc))
            ay = int(round((size - 3) + math.sin(ang) * 2.6 * sc))
            _put_px_safe(outlined, ax, ay, M_GOLD_SPEC if s_k % 2 == 0 else VFX_EM_LIT)
    elif state == "cast":
        act = int(kin["act"])
        if act == 1:
            p_in = t / 0.25
            r_in = (14.0 * (1.0 - p_in) + 4.0) * sc
            for k_i in range(6):
                ang = k_i * (math.pi / 3.0) + p_in * 1.4
                sx_i = int(round(flame_cx + math.cos(ang) * r_in))
                sy_i = int(round(flame_cy + math.sin(ang) * r_in))
                _put_px_safe(outlined, sx_i, sy_i, M_GOLD_SPEC if k_i % 2 == 0 else VFX_EM_LIT)
        elif act == 2:
            p_exp = (t - 0.25) / 0.30
            arm_r = (5.0 + math.sin(p_exp * math.pi) * 13.0) * sc
            for k_i in range(8):
                ang = k_i * (math.pi / 4.0) + p_exp * 0.7
                sx_e = int(round(flame_cx + math.cos(ang) * arm_r))
                sy_e = int(round(flame_cy + math.sin(ang) * arm_r))
                if k_i % 2 == 0:
                    _draw_4pt_star(outlined, sx_e, sy_e, 1, M_GOLD_SPEC if (k_i % 4 == 0) else VFX_EM_LIT, UI_BONE)
                else:
                    _put_px_safe(outlined, sx_e, sy_e, VFX_EM_CORE)
            # Dupla onda de choque rúnica na base dos pés.
            for s_k in range(6):
                ang = p_exp * 3.0 + s_k * (math.pi / 3.0)
                rx = (12.0 + p_exp * 14.0) * sc
                ax = int(round(sh_cx + math.cos(ang) * rx))
                ay = int(round((size - 3) + math.sin(ang) * 2.8 * sc))
                _put_px_safe(outlined, ax, ay, M_GOLD_SPEC if s_k % 2 == 0 else VFX_EM_LIT)
        else:
            p_fall = (t - 0.55) / 0.45
            for r_i, bx in enumerate((14.0, 22.0, 34.0, 46.0, 56.0, 64.0)):
                rx_r = int(round((bx + math.sin(p_fall * math.pi + r_i) * 2.0) * sc))
                ry_r = int(round((20.0 + r_i * 4.0 + p_fall * 28.0) * sc))
                _put_px_safe(outlined, rx_r, ry_r, M_GOLD_LIT if r_i % 2 == 0 else VFX_EM_LIT)
    elif state == "sleeping":
        for o_k in range(3):
            prog = (t + o_k * 0.33) % 1.0
            ox_s = int(round((45.0 + o_k * 4.5 + math.sin(prog * math.pi * 2.0) * 2.5) * sc))
            oy_s = max(4, int(round((42.0 - prog * 24.0) * sc)))
            _put_px_safe(outlined, ox_s, oy_s, UI_CYAN if o_k == 0 else VFX_EM_LIT)
            _put_px_safe(outlined, ox_s + 1, oy_s, UI_BONE if prog < 0.5 else UI_BLUE)

    if kin["dance_note"] > 0.5:
        n_rise = int(round(((t * 4.0) % 1.0) * 7.0 * sc))
        _draw_music_note_pixel(outlined, max(3, int(round(7.0 * sc))), max(3, int(round(13.0 * sc)) - n_rise), double_note=(kin["dance_note"] >= 1.5), col=M_GOLD_LIT if kin["dance_note"] >= 1.5 else VFX_EM_LIT)

    if kin["sleep_z"] > 0.5:
        z_off = int(round((t * 14.0) % 9.0))
        zx = int(round(48 * sc)) + int(round(math.sin(t * 2.0 * math.pi) * 2.0))
        zy = max(10, int(round(20 * sc)) - z_off)
        draw_bitmap_text(outlined, zx, zy, "Z", UI_CYAN, scale=1, spacing=1, shadow=G_OUTLINE)
        if zy + 9 < size - 10:
            draw_bitmap_text(outlined, zx + 7, zy + 8, "z", UI_BLUE, scale=1, spacing=1, shadow=G_OUTLINE)

    return outlined.flip_left_right() if facing < 0 else outlined


# ==============================================================================
# MOTOR DE CENÁRIO GÓTICO RECOMPOSTO PARA `240 × 240` (ARCO, MUSGO, LUA, BRASEIROS)
# ==============================================================================
def _fill_dither_sky(buf: PixelBuffer, y0: int, y1: int, bands: Sequence[RGB]) -> None:
    """Gradiente celeste em faixas suaves com dither Bayer `2×2` apenas nas transições."""
    w = buf.width
    span = max(1, y1 - y0)
    nb = len(bands)
    bh = span / float(nb)
    for y in range(y0, min(buf.height, y1)):
        rel = (y - y0) / bh
        idx = min(nb - 1, int(rel))
        frac = rel - idx
        c0 = _px(bands[idx])
        c1 = _px(bands[min(nb - 1, idx + 1)])
        for x in range(w):
            buf.set_pixel(x, y, c1 if (idx < nb - 1 and frac > 0.72 and ((x + y) % 2 == 0)) else c0)


def _draw_clouds_240(buf: PixelBuffer, drift_x: int, specs: Sequence[Tuple[int, int, Sequence[Tuple[int, int, int]]]], dim_night: bool = False) -> None:
    """Desenha nuvens noturnas de base plana sem contorno preto (`60-skies-and-atmosphere.md`)."""
    w, h = buf.size
    col_rim = (28, 42, 50) if dim_night else (78, 108, 122)
    col_body = (16, 25, 32) if dim_night else (38, 54, 68)
    col_shade = (11, 17, 23) if dim_night else (23, 34, 46)
    for bx, by, lobes in specs:
        mask = set()
        for lx, rx, ry in lobes:
            for dy in range(-ry, 1):
                yy = by + dy
                if not (0 <= yy < h):
                    continue
                for dx in range(-rx, rx + 1):
                    xx = (bx + drift_x + lx + dx) % w
                    if (dx * dx) / float(max(1, rx * rx)) + (dy * dy) / float(max(1, ry * ry)) <= 1.0:
                        mask.add((xx, yy))
        for xx, yy in mask:
            if (xx, yy - 1) not in mask and (xx - 1, yy) not in mask:
                buf.set_pixel(xx, yy, _px(col_rim))
            elif (xx, yy + 1) not in mask or (xx, yy + 2) not in mask:
                buf.set_pixel(xx, yy, _px(col_shade))
            else:
                buf.set_pixel(xx, yy, _px(col_body))


def _draw_cratered_moon(buf: PixelBuffer, cx: int, cy: int, radius: int, sky_cut_col: RGB, dim_night: bool = False) -> None:
    """Desenha lua crescente craterada com halo Bayer `4×4` estritamente opaco."""
    if not dim_night:
        draw_dither_halo(buf, cx, cy, int(radius * 2.2), (64, 88, 80), (24, 40, 40), strength=0.45)
    else:
        draw_dither_halo(buf, cx, cy, int(radius * 1.8), (32, 48, 56), (16, 24, 32), strength=0.30)
    d = PixelPainter(buf)
    lit_out = (188, 172, 114) if dim_night else M_GOLD_LIT
    lit_in = (218, 208, 166) if dim_night else M_EYE_HOT
    d.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=_px(lit_out))
    d.ellipse([cx - radius + 1, cy - radius + 1, cx + radius - 2, cy + radius - 2], fill=_px(lit_in))
    d.ellipse([cx - radius // 2, cy - radius // 3, cx - radius // 4, cy], fill=_px((214, 198, 148)))
    d.point((cx - radius // 3, cy + radius // 3), fill=_px((196, 182, 134)))
    off_x = int(radius * 0.45)
    off_y = -int(radius * 0.14)
    d.ellipse([cx - radius + off_x, cy - radius + off_y, cx + radius + off_x, cy + radius + off_y], fill=_px(sky_cut_col))


def _draw_citadel_240(buf: PixelBuffer, x0: int, base_y: int, windows_lit: bool, frame_idx: int, dim_night: bool = False) -> None:
    """Desenha silhueta gótica distante da cidadela com telhados em agulha e janelas acesas."""
    d = PixelPainter(buf)
    c_body = (12, 18, 22) if dim_night else (19, 30, 33)
    c_edge = (22, 34, 38) if dim_night else (38, 58, 60)
    c_deep = (8, 12, 16)
    towers = (
        (0, 14, 34, True),
        (16, 20, 56, True),
        (38, 13, 28, False),
        (53, 22, 70, True),
        (77, 16, 42, True),
    )
    for dx, tw, th, lit in towers:
        tx = x0 + dx
        if tx + tw > C3_W - 2:
            continue
        d.rectangle([tx, base_y - th, tx + tw, base_y], fill=_px(c_body))
        d.line([(tx, base_y - th), (tx, base_y)], fill=_px(c_edge))
        d.rectangle([tx + tw - 2, base_y - th + 4, tx + tw, base_y], fill=_px(c_deep))
        spire_h = tw + 6
        d.polygon([(tx - 1, base_y - th), (tx + tw // 2, base_y - th - spire_h), (tx + tw + 1, base_y - th)], fill=_px(c_body))
        d.line([(tx, base_y - th), (tx + tw // 2, base_y - th - spire_h)], fill=_px(c_edge))
        if lit and windows_lit:
            cx_w = tx + tw // 2
            for wy in range(base_y - th + 9, base_y - 10, 14):
                pulse = (frame_idx + tx + wy) % 16 < 11
                wcol = VFX_EM_LIT if (wy % 28 == 0 and pulse) else M_GOLD_LIT
                d.rectangle([cx_w - 1, wy, cx_w + 1, wy + 5], fill=_px(wcol))
                d.point((cx_w, wy + 1), fill=_px(VFX_EM_CORE if wcol == VFX_EM_LIT else M_GOLD_SPEC))


def _draw_organic_ivy_cluster(buf: PixelBuffer, cx: int, cy: int, radius: int, seed: int, dim_night: bool = False) -> None:
    """Desenha aglomerado orgânico de folhas de hera em 4 tons recortados."""
    rng = random.Random(seed)
    d = PixelPainter(buf)
    blobs: List[Tuple[int, int, int]] = []
    for _ in range(max(5, radius)):
        ox = rng.randint(-radius, radius)
        oy = rng.randint(-int(radius * 0.8), int(radius * 0.8))
        if math.hypot(ox, oy) <= radius * 1.05:
            blobs.append((cx + ox, cy + oy, rng.randint(2, 4)))
    c_deep = (10, 24, 18) if dim_night else R_MOSS_DEEP
    c_dark = (18, 42, 26) if dim_night else R_MOSS_DARK
    c_mid = (28, 62, 36) if dim_night else R_MOSS_MID
    c_lit = (46, 94, 48) if dim_night else R_MOSS_LIT
    c_dew = (74, 128, 64) if dim_night else R_MOSS_DEW
    for bx, by, br in blobs:
        d.rectangle([bx - br - 1, by - br, bx + br + 1, by + br], fill=_px(G_OUTLINE))
        d.rectangle([bx - br, by - br - 1, bx + br, by + br + 1], fill=_px(G_OUTLINE))
    for bx, by, br in blobs:
        d.rectangle([bx - br, by - br + 1, bx + br, by + br], fill=_px(c_deep))
        d.rectangle([bx - br + 1, by - br, bx + br - 1, by + br - 1], fill=_px(c_dark))
    for bx, by, br in blobs:
        if (bx - cx) + (by - cy) < radius * 0.45:
            d.rectangle([bx - br + 1, by - br, bx + br - 2, by], fill=_px(c_mid))
            if (bx - cx) + (by - cy) < -radius * 0.15:
                d.rectangle([bx - br + 2, by - br, bx, by - 1], fill=_px(c_lit))
                d.point((bx - br + 2, by - br), fill=_px(c_dew))


def _draw_archway_240(buf: PixelBuffer, x0: int, y_top: int, width: int, height: int, dim_night: bool = False) -> None:
    """Desenha arco gótico de pedra com aduelas radiais, alvenaria escalonada e heras orgânicas."""
    d = PixelPainter(buf)
    pillar_w = 20
    inner_x0 = x0 + pillar_w
    inner_x1 = x0 + width - pillar_w
    arch_cx = x0 + width // 2
    arch_r_in = (inner_x1 - inner_x0) // 2
    arch_r_out = arch_r_in + 15
    arch_cy = y_top + arch_r_out + 4

    s_deep = (12, 16, 20) if dim_night else R_STONE_DEEP
    s_dark = (20, 26, 32) if dim_night else R_STONE_DARK
    s_mid = (32, 40, 46) if dim_night else R_STONE_MID
    s_lit = (50, 60, 64) if dim_night else R_STONE_LIT
    s_hi = (70, 82, 84) if dim_night else R_STONE_HI

    for side, px0 in enumerate((x0, inner_x1)):
        px1 = px0 + pillar_w
        d.rectangle([px0, arch_cy, px1, y_top + height], fill=_px(s_mid), outline=_px(G_OUTLINE))
        if side == 0:
            d.rectangle([px1 - 4, arch_cy, px1 - 1, y_top + height], fill=_px(s_dark))
            d.line([(px0 + 1, arch_cy), (px0 + 1, y_top + height)], fill=_px(s_hi))
        else:
            d.rectangle([px0 + 1, arch_cy, px0 + 4, y_top + height], fill=_px(s_dark))
            d.line([(px1 - 1, arch_cy), (px1 - 1, y_top + height)], fill=_px(s_deep))
        row_h = 11
        for row_i, by in enumerate(range(arch_cy + 4, y_top + height - 4, row_h)):
            d.line([(px0 + 1, by), (px1 - 1, by)], fill=_px(s_deep))
            d.line([(px0 + 2, by + 1), (px1 - 2, by + 1)], fill=_px(s_lit))
            jx = px0 + (7 if row_i % 2 == 0 else 13)
            d.line([(jx, by), (jx, min(y_top + height, by + row_h))], fill=_px(s_deep))

    # Aduelas radiais do arco semicircular.
    for py in range(max(0, y_top - 2), min(buf.height, arch_cy + 2)):
        for px_i in range(max(0, x0 - 2), min(buf.width, x0 + width + 2)):
            dist = math.hypot(px_i - arch_cx, py - arch_cy)
            if arch_r_in <= dist <= arch_r_out:
                ang = math.atan2(arch_cy - py, px_i - arch_cx)
                seg_idx = int(ang / (math.pi / 8.0))
                in_seam = abs(ang % (math.pi / 8.0)) < 0.036
                if dist <= arch_r_in + 1.3 or dist >= arch_r_out - 1.3 or in_seam:
                    col = G_OUTLINE
                elif dist >= arch_r_out - 3.6 and px_i < arch_cx + 16:
                    col = s_hi
                elif dist <= arch_r_in + 4.2:
                    col = s_dark
                else:
                    col = s_lit if seg_idx % 2 == 0 else s_mid
                buf.set_pixel(px_i, py, _px(col))

    for bx, by, bw, bh in ((x0 - 2, y_top + 4, 28, 9), (arch_cx - 18, y_top + 1, 36, 8), (x0 + width - 26, y_top + 6, 28, 9)):
        d.rectangle([bx, by, bx + bw, by + bh], fill=_px(s_mid), outline=_px(G_OUTLINE))
        d.line([(bx + 1, by + 1), (bx + bw - 1, by + 1)], fill=_px(s_hi))

    for ix, iy, ir, iseed in (
        (x0 + 6, y_top + 10, 12, 101),
        (x0 + 22, y_top + 5, 10, 102),
        (x0 + width - 26, y_top + 8, 11, 104),
        (x0 + width - 8, y_top + 18, 10, 105),
        (x0 + 4, y_top + 32, 9, 106),
    ):
        _draw_organic_ivy_cluster(buf, ix, iy, ir, iseed, dim_night=dim_night)

    # Trepadeiras finas pendentes dentro das colunas.
    m_deep = (10, 24, 18) if dim_night else R_MOSS_DEEP
    m_mid = (28, 62, 36) if dim_night else R_MOSS_MID
    m_lit = (46, 94, 48) if dim_night else R_MOSS_LIT
    m_dew = (74, 128, 64) if dim_night else R_MOSS_DEW
    v_len = int(height * 0.56)
    for vx, vy0, ph in ((x0 + 12, y_top + 34, 0), (x0 + 22, y_top + 28, 1), (x0 + width - 20, y_top + 32, 2), (x0 + width - 8, y_top + 42, 3)):
        rng_v = random.Random(300 + ph)
        cx_v = vx
        for vy in range(vy0, min(y_top + v_len, vy0 + 78), 5):
            cx_v += rng_v.choice((-1, 0, 1))
            d.line([(cx_v, vy), (cx_v, vy + 5)], fill=_px(m_deep))
            lw = rng_v.randint(2, 3)
            d.rectangle([cx_v - lw, vy + 1, cx_v + lw - 1, vy + 3], fill=_px(m_mid if vy % 10 < 5 else m_lit))
            d.point((cx_v - lw + 1, vy + 1), fill=_px(m_dew))


def _draw_banner_240(buf: PixelBuffer, cx: int, y_top: int, sway: int, dim_night: bool = False) -> None:
    """Desenha o estandarte pendurado sob o arco com o emblema Tokibi."""
    d = PixelPainter(buf)
    hood_d = (14, 30, 24) if dim_night else M_HOOD_DARK
    hood_m = (24, 52, 36) if dim_night else M_HOOD_MID
    emblem = (50, 96, 56) if dim_night else R_MOSS_LIT
    d.line([(cx - 15, y_top), (cx + 15, y_top)], fill=_px(M_GOLD_DARK), width=2)
    d.rectangle([cx - 11, y_top + 2, cx + 11, y_top + 34], fill=_px(hood_d), outline=_px(G_OUTLINE))
    d.line([(cx - 10, y_top + 3), (cx + 10, y_top + 3)], fill=_px(M_GOLD_MID))
    d.polygon([(cx - 11, y_top + 34), (cx + sway, y_top + 42), (cx + 11, y_top + 34)], fill=_px(hood_m), outline=_px(G_OUTLINE))
    d.polygon([(cx, y_top + 9), (cx - 5, y_top + 18), (cx - 5, y_top + 26), (cx + 5, y_top + 26), (cx + 5, y_top + 18)], fill=_px(emblem))
    d.rectangle([cx - 3, y_top + 20, cx - 2, y_top + 22], fill=_px(G_OUTLINE))
    d.rectangle([cx + 2, y_top + 20, cx + 3, y_top + 22], fill=_px(G_OUTLINE))


def _draw_brazier_240(
    buf: PixelBuffer,
    bx: int,
    by: int,
    t: float,
    lit: bool = True,
    phase: float = 0.0,
    scale: float = 0.85,
    ember_only: bool = False,
) -> None:
    """Desenha braseiro de pedra gótico com tigela canelada e chama esmeralda."""
    d = PixelPainter(buf)
    d.rectangle([bx - 8, by + 2, bx + 8, by + 14], fill=_px(R_STONE_MID), outline=_px(G_OUTLINE))
    d.line([(bx - 7, by + 3), (bx - 7, by + 13)], fill=_px(R_STONE_HI))
    d.line([(bx + 7, by + 3), (bx + 7, by + 13)], fill=_px(R_STONE_DEEP))
    d.line([(bx - 3, by + 4), (bx - 3, by + 12)], fill=_px(R_STONE_DARK))
    d.line([(bx + 3, by + 4), (bx + 3, by + 12)], fill=_px(R_STONE_DARK))
    d.polygon([(bx - 11, by - 3), (bx + 11, by - 3), (bx + 8, by + 2), (bx - 8, by + 2)], fill=_px(R_STONE_LIT), outline=_px(G_OUTLINE))
    d.line([(bx - 9, by - 2), (bx + 9, by - 2)], fill=_px(M_GOLD_DARK))

    if not lit:
        d.rectangle([bx - 5, by - 4, bx + 5, by - 3], fill=_px(G_SLATE_DARK))
        return

    if ember_only:
        d.rectangle([bx - 4, by - 5, bx + 4, by - 3], fill=_px(VFX_EM_DEEP))
        d.rectangle([bx - 2, by - 5, bx + 2, by - 4], fill=_px(VFX_EM_OUT))
        return

    draw_dither_halo(buf, bx, by - 11, int(round(22 * max(0.9, scale))), VFX_EM_MID, VFX_EM_DEEP, strength=0.40)
    d.line([(bx - 12, by + 15), (bx + 12, by + 15)], fill=_px(VFX_EM_OUT))
    d.line([(bx - 7, by + 14), (bx + 7, by + 14)], fill=_px(VFX_EM_MID))
    draw_swirling_emerald_flame(
        buf,
        cx=bx,
        cy=by - 5,
        t=(t + phase) % 1.0,
        scale=scale,
        lean=math.sin((t + phase) * 4.0 * math.pi) * 0.85,
        large=True,
        spark_ring=scale > 1.0,
    )


def _draw_staircase_240(buf: PixelBuffer, y_top: int, n_steps: int = 3, dim_night: bool = False) -> None:
    """Desenha terraço e degraus de pedra irregulares com musgo orgânico."""
    d = PixelPainter(buf)
    step_h = max(12, (C3_H - y_top) // n_steps)
    rng = random.Random(777)
    s_dark = (18, 23, 28) if dim_night else R_STONE_DARK
    s_mid = (28, 34, 40) if dim_night else R_STONE_MID
    s_lit = (48, 56, 60) if dim_night else R_STONE_LIT
    s_hi = (66, 76, 78) if dim_night else R_STONE_HI
    m_dark = (18, 42, 26) if dim_night else R_MOSS_DARK
    m_lit = (46, 94, 48) if dim_night else R_MOSS_LIT
    m_deep = (10, 24, 18) if dim_night else R_MOSS_DEEP

    for si in range(n_steps):
        sy0 = y_top + si * step_h
        sy1 = C3_H - 1 if si == n_steps - 1 else sy0 + step_h
        sx1 = C3_W - 1
        base_c = s_mid if si % 2 == 0 else s_dark
        d.rectangle([0, sy0, sx1, sy1], fill=_px(base_c), outline=_px(G_OUTLINE))
        d.line([(0, sy0 + 1), (sx1 - 1, sy0 + 1)], fill=_px(s_hi))
        d.line([(0, sy0 + 2), (sx1 - 1, sy0 + 2)], fill=_px(s_lit))
        cx = 14 + si * 15
        while cx < sx1 - 16:
            d.line([(cx, sy0 + 1), (cx, sy1 - 1)], fill=_px(G_OUTLINE))
            d.line([(cx + 1, sy0 + 2), (cx + 1, sy1 - 2)], fill=_px(s_lit))
            if rng.random() < 0.55:
                mw = rng.randint(8, 18)
                d.rectangle([cx - 3, sy0 - 1, cx - 3 + mw, sy0 + 2], fill=_px(m_dark))
                d.line([(cx - 2, sy0 - 1), (cx - 4 + mw, sy0 - 1)], fill=_px(m_lit))
                d.point((cx - 1, sy0 + 3), fill=_px(m_deep))
            cx += rng.randint(28, 48)


def _draw_pine_ridge_240(buf: PixelBuffer, x0: int, x1: int, y_base: int, seed: int, dim_night: bool = False) -> None:
    """Desenha silhueta de pinheiros distantes em 3 camadas."""
    d = PixelPainter(buf)
    rng = random.Random(seed)
    c_dark = (8, 14, 16) if dim_night else (11, 20, 20)
    c_lit = (14, 24, 24) if dim_night else (22, 38, 36)
    x = x0
    while x < x1:
        th = rng.randint(14, 28)
        tw = rng.randint(7, 12)
        for tier in range(3):
            ty = y_base - th + tier * (th // 3)
            bw = int(tw * (0.45 + tier * 0.30))
            d.polygon([(x, ty), (x - bw, ty + th // 3 + 3), (x + bw, ty + th // 3 + 3)], fill=_px(c_dark))
            d.line([(x, ty), (x - bw + 1, ty + th // 3 + 2)], fill=_px(c_lit))
        x += rng.randint(7, 12)


def _apply_bayer_reveal(buf: PixelBuffer, progress: float) -> PixelBuffer:
    """Revela progressivamente a cena `240×240` usando matriz Bayer `4×4` opaca."""
    if progress >= 0.999:
        return buf
    bayer4 = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))
    out = buf.copy()
    thresh = max(0, int(round(progress * 16.0)))
    out_px = _px(G_OUTLINE)
    for y in range(out.height):
        row = bayer4[y & 3]
        for x in range(out.width):
            if row[x & 3] >= thresh:
                out.set_pixel(x, y, out_px)
    return out


# ==============================================================================
# RENDERIZADORES NATIVOS `240 × 240` (BOOT, IDLE, ACTION, PHOTO, SLEEP)
# ==============================================================================
_C3_BG_CACHE: Dict[str, PixelBuffer] = {}


def _get_c3_static_bg(layout: str) -> PixelBuffer:
    """Constrói e armazena em cache a arquitetura base do santuário `240×240` para cada layout."""
    if layout in _C3_BG_CACHE:
        return _C3_BG_CACHE[layout]

    dim_night = layout == "sleep"
    bg = PixelBuffer(C3_W, C3_H, _px(G_OUTLINE))
    horizon = 140 if layout == "boot" else 178

    if dim_night:
        _fill_dither_sky(bg, 0, horizon, [(5, 7, 10), (7, 10, 14), (10, 14, 20), (13, 20, 26)])
        _draw_cratered_moon(bg, 192, 38, 13, sky_cut_col=(7, 10, 14), dim_night=True)
    else:
        _fill_dither_sky(bg, 0, horizon, [(6, 8, 12), (9, 14, 18), (13, 22, 26), (19, 34, 34), (26, 46, 42)])
        moon_y = 32 if layout == "boot" else 40
        _draw_cratered_moon(bg, 194, moon_y, 13 if layout == "boot" else 15, sky_cut_col=(9, 14, 18), dim_night=False)

    d = PixelPainter(bg)
    hill_col = (10, 17, 19) if dim_night else (15, 27, 27)
    d.polygon([(114, horizon - 2), (160, horizon - 38), (202, horizon - 26), (239, horizon - 46), (239, horizon + 6), (114, horizon + 6)], fill=_px(hill_col))
    # Aqueduto distante ligando o arco gótico à cidadela.
    aq_y = horizon - 32
    d.rectangle([118, aq_y, 172, aq_y + 5], fill=_px((15, 22, 25) if dim_night else (24, 38, 38)), outline=_px(G_OUTLINE))
    for ax in (124, 142, 160):
        d.rectangle([ax, aq_y + 5, ax + 7, horizon - 2], fill=_px((12, 18, 21) if dim_night else (18, 30, 31)), outline=_px(G_OUTLINE))
    _draw_pine_ridge_240(bg, 122, 239, horizon - 4, seed=133, dim_night=dim_night)

    if layout == "boot":
        _draw_archway_240(bg, 8, 6, 128, 134, dim_night=False)
        _draw_staircase_240(bg, 138, n_steps=3, dim_night=False)
        _draw_organic_ivy_cluster(bg, 14, 230, 12, 401)
        _draw_organic_ivy_cluster(bg, 226, 230, 12, 402)
    else:
        _draw_archway_240(bg, 12, 16, 142, 162, dim_night=dim_night)
        _draw_staircase_240(bg, 176, n_steps=3, dim_night=dim_night)
        _draw_organic_ivy_cluster(bg, 12, 196, 14, 403, dim_night=dim_night)
        _draw_organic_ivy_cluster(bg, 224, 198, 13, 404, dim_night=dim_night)

    _C3_BG_CACHE[layout] = bg
    return bg


def _draw_mini_shield_badge(buf: PixelBuffer, cx: int, cy: int, glint_on: bool) -> None:
    """Desenha mini brasão escudo com gema esmeralda facetada no card do boot."""
    d = PixelPainter(buf)
    shield_out = [(cx - 8, cy - 9), (cx + 8, cy - 9), (cx + 9, cy + 2), (cx, cy + 10), (cx - 9, cy + 2)]
    shield_in = [(cx - 6, cy - 7), (cx + 6, cy - 7), (cx + 7, cy + 1), (cx, cy + 8), (cx - 7, cy + 1)]
    d.polygon(shield_out, fill=_px(M_GOLD_MID), outline=_px(G_OUTLINE))
    d.polygon(shield_in, fill=_px((14, 22, 24)), outline=_px(M_GOLD_DARK))
    d.polygon([(cx, cy - 5), (cx + 5, cy), (cx, cy + 5), (cx - 5, cy)], fill=_px(VFX_EM_OUT), outline=_px(G_OUTLINE))
    d.polygon([(cx, cy - 4), (cx + 3, cy), (cx, cy + 4), (cx - 3, cy)], fill=_px(VFX_EM_MID))
    d.polygon([(cx, cy - 4), (cx, cy), (cx - 3, cy)], fill=_px(VFX_EM_LIT))
    if glint_on:
        d.rectangle([cx - 2, cy - 2, cx - 1, cy - 1], fill=_px(VFX_EM_CORE))
        d.point((cx + 2, cy + 2), fill=_px(VFX_EM_LIT))


def render_c3_boot_frame(frame_idx: int, total_frames: int = 48) -> PixelBuffer:
    """Renderiza quadro `240×240` do Boot (`preview_c3_boot_1x_240x240`) com card dourado na base."""
    frame_idx = frame_idx % max(1, total_frames)
    t = frame_idx / float(max(1, total_frames))
    img = _get_c3_static_bg("boot").copy()
    d = PixelPainter(img)

    # Estrelas, nuvens lentas e cidadela acendendo no Ato 2 (`Q18+`).
    for sx, sy, ph in ((144, 16, 0.1), (168, 28, 0.4), (218, 14, 0.7), (228, 48, 0.3)):
        if math.sin((t + ph) * 2.0 * math.pi) > -0.1:
            d.point((sx, sy), fill=_px(M_GOLD_LIT))

    drift = int(round(t * 36.0))
    _draw_clouds_240(img, drift, [(126, 46, [(0, 16, 6), (14, 20, 8), (30, 12, 5)]), (164, 68, [(0, 12, 5), (12, 16, 6)])], dim_night=False)
    _draw_citadel_240(img, 146, 134, windows_lit=(frame_idx >= 18), frame_idx=frame_idx)

    # Estandarte rúnico oscilando no arco.
    sway = int(round(math.sin(t * 2.0 * math.pi) * 2.0))
    _draw_banner_240(img, 72, 48, sway)

    # Dois braseiros acesos sequencialmente (`Q12+` esq, `Q19+` dir) e Maguinho `64×64`.
    _draw_brazier_240(img, 36, 122, t=t, lit=(frame_idx >= 12), phase=0.0, scale=0.72)
    _draw_brazier_240(img, 144, 130, t=t, lit=(frame_idx >= 19), phase=0.35, scale=0.72)
    mag_st = "idle" if frame_idx < 14 else ("working" if frame_idx < 34 else ("cast" if frame_idx < 41 else "idle"))
    mag64 = draw_maguinho_sprite(64, mag_st, frame_idx=frame_idx % 24, total_frames=24, facing=1)
    img.alpha_composite(mag64, (44, 76))

    if frame_idx >= 12:
        for fx_b, fy_b, ph in ((52, 86, 0.0), (112, 92, 0.35), (156, 78, 0.65)):
            fx = fx_b + int(round(math.sin((t + ph) * 2.0 * math.pi) * 4.0))
            fy = fy_b - int(round((t * 14.0 + ph * 14.0) % 10.0))
            d.rectangle([fx, fy, fx + 1, fy + 1], fill=_px(VFX_EM_LIT))

    # Ato 1 (`Q00..Q11`): revelação Bayer deixando os olhos do Maguinho acesos.
    if frame_idx < 12:
        img = _apply_bayer_reveal(img, frame_idx / 11.0)
        rd = PixelPainter(img)
        ec = M_EYE_HOT if frame_idx >= 3 else M_GOLD_MID
        rd.rectangle([68, 97, 70, 101], fill=_px(ec))
        rd.rectangle([74, 97, 76, 101], fill=_px(ec))
        return img

    # Ato 3 e 4 (`Q24..Q47`): Card dourado chanfrado compactado na base (`x=8, y=144, w=224, h=90`).
    if frame_idx >= 24:
        settle_dy = max(0, (27 - frame_idx) * 2)
        px0, py0, pw, ph = 8, 144 + settle_dy, 224, 90
        draw_ornate_gadget_panel(img, px0, py0, pw, ph, accent=M_GOLD_LIT, fill=G_CARD_BG, ornate=True, top_gem=True)
        d = PixelPainter(img)

        # Cabeçalho em veludo escuro + filete dourado com diamante central.
        d.rectangle([px0 + 4, py0 + 5, px0 + pw - 5, py0 + 36], fill=_px((12, 20, 24)))
        d.line([(px0 + 10, py0 + 37), (px0 + pw - 11, py0 + 37)], fill=_px(M_GOLD_DARK))
        d.line([(px0 + 22, py0 + 37), (px0 + pw - 23, py0 + 37)], fill=_px(M_GOLD_MID))
        mid_x = px0 + pw // 2
        d.polygon([(mid_x, py0 + 35), (mid_x + 3, py0 + 37), (mid_x, py0 + 39), (mid_x - 3, py0 + 37)], fill=_px(M_GOLD_LIT), outline=_px(G_OUTLINE))

        # Título `TOKIBI` em F1 Dark Fantasy + subtítulo `KEYCHAIN OS` + Mini Brasão à direita.
        draw_f1_title(img, px0 + 11, py0 + 8, "TOKIBI", scale=2, fill_bot=M_GOLD_SPEC, fill_top=UI_BONE, shadow=G_OUTLINE)
        draw_bitmap_text(img, px0 + 12, py0 + 34, "KEYCHAIN OS", M_GOLD_MID, scale=1, spacing=1, shadow=G_OUTLINE)
        _draw_mini_shield_badge(img, px0 + pw - 22, py0 + 20, glint_on=(frame_idx >= 38 and frame_idx % 6 < 4) or (frame_idx % 8 in (0, 1, 2)))

        # Status + check + percentual `0% -> 100%`.
        boot_pct = 1.0 if frame_idx >= 38 else (frame_idx - 23) / 15.0
        pct_int = int(round(boot_pct * 100))
        if frame_idx < 30:
            ph_id, st_col = "awake", UI_AMBER
        elif frame_idx < 38:
            ph_id, st_col = "loading", UI_CYAN
        else:
            ph_id, st_col = "ready", VFX_EM_CORE

        tw_st = draw_crisp_phrase(img, px0 + 12, py0 + 42, ph_id, st_col, shadow=G_OUTLINE)
        if frame_idx >= 38:
            chk_x = px0 + 12 + tw_st + 5
            d.ellipse([chk_x, py0 + 41, chk_x + 11, py0 + 52], fill=_px(M_HOOD_DARK), outline=_px(VFX_EM_LIT))
            draw_bitmap_text(img, chk_x + 3, py0 + 50, "✓", VFX_EM_CORE, scale=1, spacing=0, shadow=None)

        pct_str = f"{pct_int}%"
        pct_col = VFX_EM_LIT if frame_idx >= 38 else M_GOLD_LIT
        pct_w = measure_bitmap_text(pct_str, scale=1, spacing=1)
        draw_bitmap_text(img, px0 + pw - 12 - pct_w, py0 + 51, pct_str, pct_col, scale=1, spacing=1, shadow=G_OUTLINE)

        # Barra de progresso esmeralda->ciano em 12 cristais segmentados.
        bx0, by0, bw, bh = px0 + 12, py0 + 57, 200, 12
        d.rectangle([bx0, by0, bx0 + bw, by0 + bh], fill=_px(G_VOID), outline=_px(G_OUTLINE))
        d.rectangle([bx0 - 1, by0 + 2, bx0 + 1, by0 + bh - 2], fill=_px(M_GOLD_MID))
        d.rectangle([bx0 + bw - 1, by0 + 2, bx0 + bw + 1, by0 + bh - 2], fill=_px(M_GOLD_MID))
        n_segs = 12
        seg_w, seg_gap = 14, 2
        filled_f = boot_pct * n_segs
        pulse_pos = (frame_idx - 24) % (n_segs + 3)
        for s_i in range(n_segs):
            sx = bx0 + 5 + s_i * (seg_w + seg_gap)
            sy_t, sy_b = by0 + 2, by0 + bh - 2
            if s_i + 1 <= int(filled_f + 0.001):
                ratio = s_i / float(n_segs - 1)
                is_pulse = (s_i == pulse_pos) or (frame_idx >= 38 and s_i == (frame_idx - 38) * 2 % n_segs)
                c_mid = VFX_EM_MID if ratio < 0.65 else UI_CYAN
                c_top = VFX_EM_CORE if is_pulse else (VFX_EM_LIT if ratio < 0.65 else (190, 244, 255))
                c_bot = VFX_EM_OUT if ratio < 0.65 else (40, 118, 164)
                d.rectangle([sx, sy_t, sx + seg_w - 1, sy_b], fill=_px(c_mid))
                d.line([(sx, sy_t), (sx + seg_w - 1, sy_t)], fill=_px(c_top))
                d.line([(sx, sy_b), (sx + seg_w - 1, sy_b)], fill=_px(c_bot))
            else:
                d.rectangle([sx, sy_t, sx + seg_w - 1, sy_b], fill=_px((20, 28, 34)))

        # Rodapé exato solicitado: `• ESP32-C3  • 240x240` com LEDs coloridos centralizados.
        ly = py0 + 75
        led1_col = VFX_EM_LIT if frame_idx >= 29 else UI_AMBER
        led2_col = (VFX_EM_CORE if frame_idx % 6 < 4 else VFX_EM_LIT) if frame_idx >= 38 else (UI_CYAN if frame_idx >= 31 else G_SLATE_MID)
        d.rectangle([px0 + 26, ly, px0 + 30, ly + 4], fill=_px(G_OUTLINE))
        d.rectangle([px0 + 27, ly + 1, px0 + 29, ly + 3], fill=_px(led1_col))
        d.point((px0 + 27, ly + 1), fill=_px(UI_BONE))
        draw_bitmap_text(img, px0 + 34, ly + 5, "ESP32-C3", UI_BONE if frame_idx >= 29 else UI_MUTED, scale=1, spacing=1)

        d.rectangle([px0 + 122, ly, px0 + 126, ly + 4], fill=_px(G_OUTLINE))
        d.rectangle([px0 + 123, ly + 1, px0 + 125, ly + 3], fill=_px(led2_col))
        if led2_col != G_SLATE_MID:
            d.point((px0 + 123, ly + 1), fill=_px(UI_BONE))
        draw_bitmap_text(img, px0 + 130, ly + 5, "240x240", UI_BONE if frame_idx >= 31 else UI_MUTED, scale=1, spacing=1)

        # Musgo discreto abraçando o canto inferior-esquerdo do card.
        for mx_m, my_m, mc_m in ((px0 + 2, py0 + ph - 3, R_MOSS_DARK), (px0 + 4, py0 + ph - 4, R_MOSS_MID), (px0 + 6, py0 + ph - 2, R_MOSS_LIT)):
            d.rectangle([mx_m, my_m, mx_m + 1, my_m + 1], fill=_px(mc_m))

    return img


def _draw_top_hud_240(buf: PixelBuffer, level: int, status_label: str, dot_col: RGB, usb_mode: bool = True) -> None:
    """Desenha micro-HUD discreto no topo da tela `240×240` sem obstruir arco ou lua."""
    d = PixelPainter(buf)
    # Pílula de nível à esquerda.
    d.rectangle([8, 6, 48, 20], fill=_px(G_CARD_BG), outline=_px(M_GOLD_DARK))
    d.point((9, 7), fill=_px(M_GOLD_LIT))
    draw_bitmap_text(buf, 13, 16, f"NV.{level}", M_GOLD_SPEC, scale=1, spacing=1, shadow=G_OUTLINE)
    # Pílula de conexão USB/Bateria discreta à direita.
    tag = status_label
    tw = measure_bitmap_text(tag, scale=1, spacing=1)
    bx0 = C3_W - 18 - tw - 10
    d.rectangle([bx0, 6, C3_W - 8, 20], fill=_px(G_CARD_BG), outline=_px(G_SLATE_MID))
    d.rectangle([bx0 + 4, 11, bx0 + 7, 14], fill=_px(dot_col))
    draw_bitmap_text(buf, bx0 + 11, 16, tag, UI_BONE if usb_mode else UI_CYAN, scale=1, spacing=1, shadow=G_OUTLINE)


def _draw_xp_energy_bar(
    buf: PixelBuffer,
    xp_ratio: float,
    energy_pips: int,
    level: int,
    flash: bool = False,
    frame_idx: int = 0,
) -> None:
    """Desenha barra discreta de XP e energia na base (`y=212..234`) preservando o chão de pedra."""
    px0, py0, pw, ph = 10, 212, 220, 22
    draw_ornate_gadget_panel(buf, px0, py0, pw, ph, accent=VFX_EM_LIT if flash else M_GOLD_DARK, fill=G_CARD_BG, ornate=False)
    d = PixelPainter(buf)

    draw_bitmap_text(buf, px0 + 8, py0 + 14, "XP", VFX_EM_CORE if flash else M_GOLD_LIT, scale=1, spacing=1, shadow=G_OUTLINE)
    # 10 cristais compactos de XP.
    n_segs = 10
    filled = int(round(max(0.0, min(1.0, xp_ratio)) * n_segs))
    pulse = frame_idx % (n_segs + 4)
    for si in range(n_segs):
        sx = px0 + 24 + si * 11
        sy0, sy1 = py0 + 7, py0 + 15
        if si < filled:
            hi = flash or (si == pulse)
            d.rectangle([sx, sy0, sx + 8, sy1], fill=_px(VFX_EM_LIT if hi else VFX_EM_MID), outline=_px(G_OUTLINE))
            d.line([(sx + 1, sy0 + 1), (sx + 7, sy0 + 1)], fill=_px(VFX_EM_CORE if hi else VFX_EM_LIT))
        else:
            d.rectangle([sx, sy0, sx + 8, sy1], fill=_px((18, 24, 30)), outline=_px(G_OUTLINE))

    # Pips discretos de Energia (`EN`) à direita.
    draw_bitmap_text(buf, px0 + 140, py0 + 14, "EN", UI_CYAN, scale=1, spacing=1, shadow=G_OUTLINE)
    for pi in range(5):
        ex = px0 + 156 + pi * 9
        col = UI_CYAN if pi < energy_pips else (20, 28, 36)
        d.rectangle([ex, py0 + 8, ex + 6, py0 + 14], fill=_px(col), outline=_px(G_OUTLINE))
        if pi < energy_pips:
            d.line([(ex + 1, py0 + 9), (ex + 5, py0 + 9)], fill=_px(UI_BONE))


def render_c3_idle_frame(frame_idx: int, total_frames: int = 24) -> PixelBuffer:
    """Renderiza quadro `240×240` do estado principal `IDLE` com respiração, braseiros e barra XP."""
    frame_idx = frame_idx % max(1, total_frames)
    t = frame_idx / float(max(1, total_frames))
    img = _get_c3_static_bg("main").copy()
    d = PixelPainter(img)

    for sx, sy, ph in ((152, 22, 0.1), (170, 34, 0.5), (222, 18, 0.8), (228, 62, 0.25)):
        if math.sin((t + ph) * 2.0 * math.pi) > -0.1:
            d.point((sx, sy), fill=_px(M_GOLD_LIT))

    drift = int(round(t * 24.0))
    _draw_clouds_240(img, drift, [(142, 62, [(0, 14, 5), (12, 18, 7), (26, 11, 5)])], dim_night=False)
    _draw_citadel_240(img, 162, 170, windows_lit=True, frame_idx=frame_idx)

    sway = int(round(math.sin(t * 2.0 * math.pi) * 2.0))
    _draw_banner_240(img, 83, 62, sway)

    # Braseiros e Maguinho `80×80` centralizados na cena do santuário.
    _draw_brazier_240(img, 42, 158, t=t, lit=True, phase=0.0, scale=0.84)
    _draw_brazier_240(img, 162, 164, t=t, lit=True, phase=0.35, scale=0.84)
    mag80 = draw_maguinho_sprite(80, "idle", frame_idx=frame_idx, total_frames=total_frames, facing=1)
    img.alpha_composite(mag80, (54, 98))

    for fx_b, fy_b, ph in ((32, 92, 0.0), (144, 102, 0.3), (206, 134, 0.7)):
        fx = fx_b + int(round(math.sin((t + ph) * 2.0 * math.pi) * 5.0))
        fy = fy_b + int(round(math.cos((t + ph) * 2.0 * math.pi) * 4.0))
        d.rectangle([fx, fy, fx + 1, fy + 1], fill=_px(VFX_EM_LIT))

    dot_c = VFX_EM_CORE if math.sin(t * 2.0 * math.pi) > 0.0 else VFX_EM_MID
    _draw_top_hud_240(img, level=1, status_label="USB", dot_col=dot_c, usb_mode=True)
    _draw_xp_energy_bar(img, xp_ratio=0.70, energy_pips=4, level=1, flash=False, frame_idx=frame_idx)
    return img


def render_c3_action_frame(frame_idx: int, total_frames: int = 24) -> PixelBuffer:
    """Renderiza quadro `240×240` da reação `FEED_INTERACT -> LEVEL_UP` com explosão esmeralda."""
    frame_idx = frame_idx % max(1, total_frames)
    t = frame_idx / float(max(1, total_frames))
    img = _get_c3_static_bg("main").copy()
    d = PixelPainter(img)

    for sx, sy, ph in ((152, 22, 0.1), (170, 34, 0.5), (222, 18, 0.8), (228, 62, 0.25)):
        if math.sin((t + ph) * 2.0 * math.pi) > -0.25:
            d.point((sx, sy), fill=_px(M_GOLD_SPEC))

    _draw_clouds_240(img, int(round(t * 24.0)), [(142, 62, [(0, 14, 5), (12, 18, 7), (26, 11, 5)])], dim_night=False)
    _draw_citadel_240(img, 162, 170, windows_lit=True, frame_idx=frame_idx)
    _draw_banner_240(img, 83, 62, int(round(math.sin(t * 4.0 * math.pi) * 2.5)))

    is_apex = 6 <= frame_idx <= 13
    is_res = 14 <= frame_idx <= 18
    brazier_sc = 1.24 if is_apex else (1.02 if is_res else 0.88)

    _draw_brazier_240(img, 42, 158, t=t, lit=True, phase=0.0, scale=brazier_sc)
    _draw_brazier_240(img, 162, 164, t=t, lit=True, phase=0.35, scale=brazier_sc)

    # Anel arcano rúnico segmentado no chão (zero elipse sólida pesada) + halo Bayer.
    ring_col = VFX_EM_CORE if is_apex else (VFX_EM_LIT if is_res else VFX_EM_OUT)
    ring_sec = M_GOLD_LIT if is_apex else UI_BLUE
    if is_apex:
        draw_dither_halo(img, 98, 134, 48, VFX_EM_LIT, VFX_EM_OUT, strength=0.42)
    n_arcs = 12
    rot = t * math.pi * 2.0
    for ak in range(n_arcs):
        a0 = rot + ak * (2.0 * math.pi / n_arcs)
        col_a = ring_col if ak % 2 == 0 else ring_sec
        for sub in (-0.12, -0.06, 0.0, 0.06, 0.12):
            rx_o = int(round(95 + math.cos(a0 + sub) * 44.0))
            ry_o = int(round(179 + math.sin(a0 + sub) * 8.5))
            d.point((rx_o, ry_o), fill=_px(col_a))
        if ak % 2 == 0:
            rx_i = int(round(95 + math.cos(-a0) * 28.0))
            ry_i = int(round(179 + math.sin(-a0) * 5.0))
            d.rectangle([rx_i - 1, ry_i, rx_i + 1, ry_i], fill=_px(M_GOLD_SPEC if is_apex else UI_CYAN))

    mag80 = draw_maguinho_sprite(80, "cast", frame_idx=frame_idx, total_frames=total_frames, facing=1)
    img.alpha_composite(mag80, (54, 98))

    # Ato 1 (Q00..Q05): orbe de alimento/energia subindo para a palma.
    if frame_idx < 6:
        p1 = frame_idx / 5.0
        ox = int(round(126 - p1 * 18))
        oy = int(round(158 - p1 * 34))
        d.ellipse([ox - 4, oy - 4, ox + 4, oy + 4], fill=_px(VFX_EM_MID), outline=_px(G_OUTLINE))
        d.ellipse([ox - 2, oy - 2, ox + 2, oy + 2], fill=_px(VFX_EM_CORE))
        _draw_4pt_star(img, ox, oy - 5, 1, M_GOLD_LIT, UI_BONE)

    # Ato 2 (Q06..Q13): explosão estelar extra e raios ascendentes da chama esmeralda!
    if is_apex:
        p2 = (frame_idx - 6) / 7.0
        bx, by = 112, 118
        rad = int(round(14 + math.sin(p2 * math.pi) * 28))
        for k_i in range(10):
            ang = k_i * (math.pi / 5.0) + p2 * 0.65
            rx = int(round(bx + math.cos(ang) * rad))
            ry = int(round(by + math.sin(ang) * rad * 0.82))
            if k_i % 2 == 0:
                _draw_4pt_star(img, rx, ry, 2 if p2 < 0.6 else 1, VFX_EM_LIT if k_i % 4 == 0 else M_GOLD_SPEC, UI_BONE)
            else:
                d.rectangle([rx - 1, ry - 1, rx + 1, ry + 1], fill=_px(VFX_EM_CORE))

    # Ato 3 (Q14..Q18): chuva de brasas douradas e esmeraldas descendo pelo santuário.
    if is_res:
        p3 = (frame_idx - 14) / 4.0
        for ri, rx_b in enumerate((38, 66, 94, 128, 154, 186, 208)):
            ry = int(round(78 + (ri % 3) * 16 + p3 * 64))
            _draw_4pt_star(img, rx_b, ry, 1, M_GOLD_LIT if ri % 2 == 0 else VFX_EM_LIT, VFX_EM_CORE)

    # Selo flutuante centralizado na área calma entre o arco e a cidadela (sem tangentes).
    if 5 <= frame_idx <= 20:
        rise = min(6, (frame_idx - 5) // 2)
        bx, by, bw, bh = 152, 74 - rise, 80, 20
        draw_ornate_gadget_panel(img, bx, by, bw, bh, accent=M_GOLD_LIT, fill=G_CARD_BG, ornate=False)
        if frame_idx < 10:
            txt = "+25 XP!"
            tw = measure_bitmap_text(txt, scale=1, spacing=1)
            draw_bitmap_text(img, bx + (bw - tw) // 2, by + 13, txt, VFX_EM_CORE, scale=1, spacing=1, shadow=G_OUTLINE)
        else:
            txt = "LEVEL UP!"
            tw = measure_bitmap_text(txt, scale=1, spacing=1)
            col_lu = M_GOLD_SPEC if frame_idx % 2 == 0 else VFX_EM_CORE
            draw_bitmap_text(img, bx + (bw - tw) // 2, by + 13, txt, col_lu, scale=1, spacing=1, shadow=G_OUTLINE)

    cur_lvl = 2 if frame_idx >= 10 else 1
    xp_val = min(1.0, 0.70 + (frame_idx / 10.0) * 0.30) if frame_idx < 11 else (0.15 if frame_idx >= 18 else 1.0)
    _draw_top_hud_240(img, level=cur_lvl, status_label="BOOST" if is_apex else "USB", dot_col=M_GOLD_SPEC if is_apex else VFX_EM_LIT)
    _draw_xp_energy_bar(img, xp_ratio=xp_val, energy_pips=5, level=cur_lvl, flash=(is_apex or is_res), frame_idx=frame_idx)
    return img


def render_c3_photo_frame(frame_idx: int, total_frames: int = 24) -> PixelBuffer:
    """Renderiza quadro `240×240` do `PHOTO_MODE` (mostruário limpo sem barras de HUD)."""
    frame_idx = frame_idx % max(1, total_frames)
    t = frame_idx / float(max(1, total_frames))
    img = _get_c3_static_bg("main").copy()
    d = PixelPainter(img)

    for sx, sy, ph in ((152, 22, 0.1), (170, 34, 0.5), (222, 18, 0.8), (228, 62, 0.25)):
        if math.sin((t + ph) * 2.0 * math.pi) > -0.1:
            d.point((sx, sy), fill=_px(M_GOLD_LIT))

    _draw_clouds_240(img, int(round(t * 24.0)), [(142, 62, [(0, 14, 5), (12, 18, 7), (26, 11, 5)])], dim_night=False)
    _draw_citadel_240(img, 162, 170, windows_lit=True, frame_idx=frame_idx)
    _draw_banner_240(img, 83, 62, int(round(math.sin(t * 2.0 * math.pi) * 2.0)))

    _draw_brazier_240(img, 42, 158, t=t, lit=True, phase=0.0, scale=0.88)
    _draw_brazier_240(img, 162, 164, t=t, lit=True, phase=0.35, scale=0.88)
    mag80 = draw_maguinho_sprite(80, "dancing", frame_idx=frame_idx, total_frames=total_frames, facing=1)
    img.alpha_composite(mag80, (54, 98))

    for fx_b, fy_b, ph in ((32, 92, 0.0), (144, 102, 0.3), (206, 134, 0.7)):
        fx = fx_b + int(round(math.sin((t + ph) * 2.0 * math.pi) * 5.0))
        fy = fy_b + int(round(math.cos((t + ph) * 2.0 * math.pi) * 4.0))
        d.rectangle([fx, fy, fx + 1, fy + 1], fill=_px(VFX_EM_LIT))

    # Moldura sutil dourada nas 4 quinas como porta-retrato portátil.
    for cx, cy, sx, sy in ((4, 4, 1, 1), (235, 4, -1, 1), (4, 235, 1, -1), (235, 235, -1, -1)):
        d.line([(cx, cy), (cx + sx * 10, cy)], fill=_px(M_GOLD_MID))
        d.line([(cx, cy), (cx, cy + sy * 10)], fill=_px(M_GOLD_MID))
        d.point((cx + sx * 2, cy + sy * 2), fill=_px(VFX_EM_LIT))
    return img


def render_c3_sleep_frame(frame_idx: int, total_frames: int = 24) -> PixelBuffer:
    """Renderiza quadro `240×240` do estado `SLEEP` (vigília noturna de baixo brilho)."""
    frame_idx = frame_idx % max(1, total_frames)
    t = frame_idx / float(max(1, total_frames))
    img = _get_c3_static_bg("sleep").copy()
    d = PixelPainter(img)

    for sx, sy, ph in ((152, 24, 0.2), (218, 20, 0.7)):
        if math.sin((t + ph) * 2.0 * math.pi) > 0.2:
            d.point((sx, sy), fill=_px((110, 140, 168)))

    _draw_clouds_240(img, int(round(t * 12.0)), [(142, 62, [(0, 14, 5), (12, 18, 7)])], dim_night=True)
    _draw_citadel_240(img, 162, 170, windows_lit=False, frame_idx=frame_idx, dim_night=True)
    _draw_banner_240(img, 83, 62, int(round(math.sin(t * 2.0 * math.pi) * 1.0)), dim_night=True)

    _draw_brazier_240(img, 42, 158, t=t, lit=True, ember_only=True)
    _draw_brazier_240(img, 162, 164, t=t, lit=True, ember_only=True)
    mag80 = draw_maguinho_sprite(80, "sleeping", frame_idx=frame_idx, total_frames=total_frames, facing=1)
    img.alpha_composite(mag80, (54, 102))

    # Faixa inferior discreta e 100% nítida em fonte pixel art informando repouso.
    draw_ornate_gadget_panel(img, 14, 214, 212, 20, accent=G_SLATE_MID, fill=(8, 10, 14), ornate=False)
    sleep_txt = "REPOUSO · CLIQUE P/ ACORDAR"
    sleep_tw = measure_bitmap_text(sleep_txt, scale=1, spacing=1)
    draw_bitmap_text(img, 14 + (212 - sleep_tw) // 2, 227, sleep_txt, (148, 174, 204), scale=1, spacing=1, shadow=G_OUTLINE)
    return img


# ==============================================================================
# PRANCHA MASTER DE INSPEÇÃO VISUAL (`preview_c3_00_master_sheet.{png,gif}`)
# ==============================================================================
def build_master_sheet(
    boot_frames: Sequence[PixelBuffer],
    idle_frames: Sequence[PixelBuffer],
    action_frames: Sequence[PixelBuffer],
    photo_frames: Sequence[PixelBuffer],
    sleep_frames: Sequence[PixelBuffer],
) -> None:
    """Gera prancha consolidada `.png` + `.gif` com todas as cenas `240×240` lado a lado."""
    w, h = 1044, 626
    total = 24
    gif_frames: List[PixelBuffer] = []

    for f_idx in range(total):
        board = PixelBuffer(w, h, _px(G_OUTLINE))
        d = PixelPainter(board)
        for gx in range(0, w, 24):
            d.line([(gx, 0), (gx, h - 1)], fill=_px((14, 17, 23)))
        for gy in range(0, h, 24):
            d.line([(0, gy), (w - 1, gy)], fill=_px((14, 17, 23)))

        draw_f1_title(board, 20, 12, "TOKIBI", scale=2, fill_bot=M_GOLD_SPEC, fill_top=UI_BONE)
        draw_bitmap_text(board, 134, 27, "CHAVEIRO ESP32-C3  ·  PREVIEWS NATIVOS 1X (240x240)  ·  ST7789 IPS", UI_GREEN, scale=1, spacing=1)

        boot_sample = boot_frames[42] if f_idx == 0 else boot_frames[(f_idx * 2) % len(boot_frames)]
        cards = [
            ("1. BOOT (48Q @ 80MS)", boot_sample, 20, 48, M_GOLD_LIT),
            ("2. IDLE / VIGILIA (24Q)", idle_frames[f_idx % len(idle_frames)], 276, 48, VFX_EM_LIT),
            ("3. ACTION / LEVEL UP (24Q)", action_frames[(f_idx + 9) % len(action_frames) if f_idx == 0 else f_idx % len(action_frames)], 532, 48, UI_AMBER),
            ("4. PHOTO MODE (24Q)", photo_frames[f_idx % len(photo_frames)], 788, 48, UI_CYAN),
        ]
        for label, img_240, cx, cy, acc in cards:
            draw_ornate_gadget_panel(board, cx - 4, cy - 4, 248, 274, accent=acc, fill=G_CARD_BG, ornate=False)
            draw_bitmap_text(board, cx + 4, cy + 10, label, acc, scale=1, spacing=1)
            board.paste(img_240, (cx, cy + 18))

        # Linha inferior: Sleep (1x) + Tira em 4 Atos de Action (`120×120` cada) para conferência Pixel Critic.
        draw_ornate_gadget_panel(board, 16, 336, 248, 274, accent=G_SLATE_LIT, fill=G_CARD_BG, ornate=False)
        draw_bitmap_text(board, 24, 350, "5. SLEEP / REPOUSO (24Q)", UI_MUTED, scale=1, spacing=1)
        board.paste(sleep_frames[f_idx % len(sleep_frames)], (20, 358))

        draw_ornate_gadget_panel(board, 272, 336, 756, 274, accent=M_GOLD_MID, fill=G_CARD_BG, ornate=False)
        draw_bitmap_text(board, 284, 350, "ROTEIRO ACTION EM 4 ATOS + BOOT ATOS CHAVE", M_GOLD_LIT, scale=1, spacing=1)
        strip_items = [
            ("BOOT A1 BAYER", boot_frames[6]),
            ("BOOT A3 CARGA", boot_frames[30]),
            ("ACT A1 OFERENDA", action_frames[3]),
            ("ACT A2 EXPLOSAO", action_frames[9]),
            ("ACT A3 BRASAS", action_frames[15]),
        ]
        for idx, (s_lbl, s_buf) in enumerate(strip_items):
            sx = 284 + idx * 148
            board.paste(s_buf.resize_nearest(140, 140), (sx, 366))
            d.rectangle([sx - 1, 365, sx + 140, 506], outline=_px(UI_GREEN if idx == 3 else G_SLATE_MID))
            draw_bitmap_text(board, sx + 4, 520, s_lbl, UI_BONE, scale=1, spacing=1)

        draw_bitmap_text(board, 284, 558, "PALETA TOKIBI NOTCH BLACK  ·  0 ALFA PARCIAL  ·  ESCALA 1:1 EXATA", UI_MUTED, scale=1, spacing=1)
        draw_bitmap_text(board, 284, 578, "PINOS ST7789 RESERVADOS: GPIO 2, 3, 4, 6, 7, 10  |  BOTAO: GPIO 9  |  LEDS: GPIO 0, 1, 5, 8", VFX_EM_LIT, scale=1, spacing=1)

        if f_idx == 0:
            save_png_rgba(os.path.join(OUT_DIR, "preview_c3_00_master_sheet.png"), board)
        gif_frames.append(board)

    save_pixel_gif_lossless(os.path.join(OUT_DIR, "preview_c3_00_master_sheet.gif"), gif_frames, duration_ms=90)


def _mirror_generated_previews(filenames: Sequence[str]) -> None:
    """Espelha as imagens `preview_c3_*` geradas em `OUT_DIR` para a pasta autocontida do preview HTML.

    Parâmetros:
    - `filenames`: sequência de nomes de arquivo relativos dentro de `OUT_DIR` a copiar para `PREVIEW_DIR`.
    """
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    # Loop sobre cada arquivo gerado para garantir que `previews/tokibi-esp32-c3-supermini/` opere sem depender de outras pastas.
    for fname in filenames:
        src_path = os.path.join(OUT_DIR, fname)
        dst_path = os.path.join(PREVIEW_DIR, fname)
        if os.path.exists(src_path):
            shutil.copy2(src_path, dst_path)


def build_all() -> None:
    """Executa toda a geração determinística `240×240` do Chaveiro Tokibi em `tokibi-esp32-c3-supermini-arts/`."""
    os.makedirs(OUT_DIR, exist_ok=True)

    boot_frames = [render_c3_boot_frame(i, 48) for i in range(48)]
    idle_frames = [render_c3_idle_frame(i, 24) for i in range(24)]
    action_frames = [render_c3_action_frame(i, 24) for i in range(24)]
    photo_frames = [render_c3_photo_frame(i, 24) for i in range(24)]
    sleep_frames = [render_c3_sleep_frame(i, 24) for i in range(24)]

    # Auditoria automática: zero pixels semitransparentes em todos os quadros exportados.
    for name, seq in (
        ("boot", boot_frames),
        ("idle", idle_frames),
        ("action", action_frames),
        ("photo", photo_frames),
        ("sleep", sleep_frames),
    ):
        for idx, buf in enumerate(seq):
            assert buf.size == (C3_W, C3_H), f"Dimensão inválida em {name}[{idx}]: {buf.size}"
            semi = buf.count_semi_transparent()
            assert semi == 0, f"Alfa parcial detectado em {name}[{idx}]: {semi}"

    save_png_rgba(os.path.join(OUT_DIR, "preview_c3_boot_1x_240x240.png"), boot_frames[42])
    save_pixel_gif_lossless(os.path.join(OUT_DIR, "preview_c3_boot_1x_240x240.gif"), boot_frames, duration_ms=80)

    save_png_rgba(os.path.join(OUT_DIR, "preview_c3_idle_1x_240x240.png"), idle_frames[0])
    save_pixel_gif_lossless(os.path.join(OUT_DIR, "preview_c3_idle_1x_240x240.gif"), idle_frames, duration_ms=90)

    save_png_rgba(os.path.join(OUT_DIR, "preview_c3_action_1x_240x240.png"), action_frames[9])
    save_pixel_gif_lossless(os.path.join(OUT_DIR, "preview_c3_action_1x_240x240.gif"), action_frames, duration_ms=75)

    save_png_rgba(os.path.join(OUT_DIR, "preview_c3_photo_1x_240x240.png"), photo_frames[6])
    save_pixel_gif_lossless(os.path.join(OUT_DIR, "preview_c3_photo_1x_240x240.gif"), photo_frames, duration_ms=95)

    save_png_rgba(os.path.join(OUT_DIR, "preview_c3_sleep_1x_240x240.png"), sleep_frames[0])
    save_pixel_gif_lossless(os.path.join(OUT_DIR, "preview_c3_sleep_1x_240x240.gif"), sleep_frames, duration_ms=110)

    build_master_sheet(boot_frames, idle_frames, action_frames, photo_frames, sleep_frames)
    _mirror_generated_previews(
        (
            "preview_c3_boot_1x_240x240.png",
            "preview_c3_boot_1x_240x240.gif",
            "preview_c3_idle_1x_240x240.png",
            "preview_c3_idle_1x_240x240.gif",
            "preview_c3_action_1x_240x240.png",
            "preview_c3_action_1x_240x240.gif",
            "preview_c3_photo_1x_240x240.png",
            "preview_c3_photo_1x_240x240.gif",
            "preview_c3_sleep_1x_240x240.png",
            "preview_c3_sleep_1x_240x240.gif",
            "preview_c3_00_master_sheet.png",
            "preview_c3_00_master_sheet.gif",
        )
    )
    print("OK: Todos os previews C3 240x240 (.png e .gif) gerados em:", OUT_DIR, "e espelhados em:", PREVIEW_DIR)


if __name__ == "__main__":
    build_all()
