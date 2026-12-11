# -*- coding: utf-8 -*-
"""Motor puro de Pixel Art 1:1 (stdlib Python 3.11+ sem Pillow) para os Guardiões do Brasil.

Reutiliza `PixelBuffer`, `PixelPainter`, `save_png_rgba` e o codificador GIF89a de
`tools/build_tokibi_c3_previews.py`, além das matrizes bitmap PT-BR (`BITMAPS` / `ACCENTS`) de
`tools/build_pixel_font.py`, acrescentando:
- Leitor PNG RGBA completo (`read_png_rgba`, filtros 0..4) para carregar folhas oficiais do `Tokibi`;
- Wrapper ergonomico `PixelImage` + `PixelDraw` (`arc`, `chord`, `rounded_rectangle`, `crop`,
  `resize_nearest`, `flip_lr`, `text` PT-BR nitido 1-bit sem alfa parcial);
- Codificador GIF89a otimizado por tabela local/global com indice rapido em memoria (`save_fast_gif`).
"""

from __future__ import annotations

import math
import os
import struct
import sys
import types
import zlib
from typing import Dict, List, Sequence, Tuple

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

# Stub de segurança caso Pillow nao esteja instalado no ambiente Python ativo.
try:
    from PIL import Image as _PilTest  # noqa: F401
except ModuleNotFoundError:
    _pil_stub = types.ModuleType("PIL")
    for _sub in ("Image", "ImageDraw", "ImageFont"):
        _m = types.ModuleType(f"PIL.{_sub}")
        setattr(_pil_stub, _sub, _m)
        sys.modules[f"PIL.{_sub}"] = _m
    sys.modules["PIL"] = _pil_stub

from build_pixel_font import ACCENTS, BITMAPS, resolve_bitmap_rects  # noqa: E402
from build_tokibi_c3_previews import (  # noqa: E402
    PixelBuffer,
    PixelPainter,
    _lzw_encode_gif,
    _quantize_frame_palette,
    save_png_rgba,
)

RGB = Tuple[int, int, int]
RGBA = Tuple[int, int, int, int]

EXTRA_GLYPHS: Dict[str, Tuple[List[str], int]] = {
    "#": (["01010", "11111", "01010", "01010", "11111", "01010", "00000"], 0),
    "°": (["010", "101", "010", "000", "000", "000", "000"], 0),
    "º": (["010", "101", "010", "111", "000", "000", "000"], 0),
    "ª": (["010", "101", "011", "000", "000", "000", "000"], 0),
    "$": (["00100", "01111", "10100", "01110", "00101", "11110", "00100"], 0),
    '"': (["101", "101", "000", "000", "000", "000", "000"], 0),
    "'": (["1", "1", "0", "0", "0", "0", "0"], 0),
    ",": (["00", "00", "00", "00", "00", "01", "10"], -1),
    ":": (["0", "0", "1", "0", "0", "1", "0"], 0),
    ";": (["00", "00", "01", "00", "00", "01", "10"], -1),
    "•": (["000", "000", "010", "111", "010", "000", "000"], 0),
    "~": (["00000", "00000", "01001", "10110", "00000", "00000", "00000"], 0),
    "@": (["01110", "10001", "10111", "10101", "10110", "10000", "01110"], 0),
}

CHAR_NORMALIZE: Dict[str, str] = {
    "’": "'",
    "‘": "'",
    "“": '"',
    "”": '"',
    "…": "...",
}


def px_rgba(col: RGB | RGBA) -> RGBA:
    """Converte tupla RGB/RGBA em RGBA opaca ou preserva canal alfa explicito."""
    if len(col) == 4:
        return (int(col[0]), int(col[1]), int(col[2]), int(col[3]))
    return (int(col[0]), int(col[1]), int(col[2]), 255)


def mix_rgb(c0: RGB, c1: RGB, f: float) -> RGB:
    """Interpola linearmente duas cores RGB retornando inteiros validos `[0..255]`."""
    u = max(0.0, min(1.0, f))
    return (
        int(round(c0[0] + (c1[0] - c0[0]) * u)),
        int(round(c0[1] + (c1[1] - c0[1]) * u)),
        int(round(c0[2] + (c1[2] - c0[2]) * u)),
    )


class _PixelView:
    """Visao indexavel `px[x, y]` sobre um `PixelBuffer` para leitura e escrita direta."""

    def __init__(self, buf: PixelBuffer) -> None:
        self._buf = buf

    def __getitem__(self, xy: Tuple[int, int]) -> RGBA:
        return self._buf.get_pixel(int(xy[0]), int(xy[1]))

    def __setitem__(self, xy: Tuple[int, int], val: RGB | RGBA) -> None:
        self._buf.set_pixel(int(xy[0]), int(xy[1]), px_rgba(val))


class PixelImage:
    """Wrapper leve em torno de `PixelBuffer` com recortes, escala inteira e composicao 1:1."""

    def __init__(self, width: int, height: int, fill: RGBA = (0, 0, 0, 0), _buf: PixelBuffer | None = None) -> None:
        self.buf = _buf if _buf is not None else PixelBuffer(width, height, fill)
        self.width = self.buf.width
        self.height = self.buf.height
        self.size = (self.width, self.height)

    def copy(self) -> "PixelImage":
        return PixelImage(self.width, self.height, _buf=self.buf.copy())

    def load(self) -> _PixelView:
        return _PixelView(self.buf)

    def putpixel(self, xy: Tuple[int, int], col: RGB | RGBA) -> None:
        self.buf.set_pixel(int(xy[0]), int(xy[1]), px_rgba(col))

    def alpha_composite(self, src: "PixelImage", dest: Tuple[int, int] = (0, 0)) -> None:
        self.buf.alpha_composite(src.buf, dest)

    def paste(self, src: "PixelImage", dest: Tuple[int, int] = (0, 0)) -> None:
        self.buf.paste(src.buf, dest)

    def flip_lr(self) -> "PixelImage":
        return PixelImage(self.width, self.height, _buf=self.buf.flip_left_right())

    def resize_nearest(self, new_w: int, new_h: int) -> "PixelImage":
        return PixelImage(new_w, new_h, _buf=self.buf.resize_nearest(new_w, new_h))

    def scale_int(self, factor: int) -> "PixelImage":
        if factor <= 1:
            return self.copy()
        return self.resize_nearest(self.width * factor, self.height * factor)

    def crop(self, box: Tuple[int, int, int, int]) -> "PixelImage":
        """Recorta retangulo `[x0, y0, x1, y1)` em pixels inteiros mantendo nitidez exata."""
        x0, y0, x1, y1 = (int(v) for v in box)
        cw = max(1, x1 - x0)
        ch = max(1, y1 - y0)
        out = PixelBuffer(cw, ch, (0, 0, 0, 0))
        out.paste(self.buf, (-x0, -y0))
        return PixelImage(cw, ch, _buf=out)

    def count_semi_alpha(self) -> int:
        return self.buf.count_semi_transparent()

    def save_png(self, path: str) -> None:
        save_png_rgba(path, self.buf)


class PixelDraw:
    """Desenhador vetorial 1-bit sobre `PixelImage` com suporte a arcos, cordas, caixas e texto PT-BR."""

    def __init__(self, img: PixelImage) -> None:
        self.img = img
        self.buf = img.buf
        self.painter = PixelPainter(self.buf)

    def point(self, xy: Tuple[float, float], fill: RGB | RGBA) -> None:
        self.painter.point((int(round(xy[0])), int(round(xy[1]))), px_rgba(fill))

    def line(self, pts: Sequence[Tuple[float, float]], fill: RGB | RGBA, width: int = 1) -> None:
        self.painter.line(pts, px_rgba(fill), width=max(1, int(round(width))))

    def rectangle(self, box: Sequence[float], fill: RGB | RGBA | None = None, outline: RGB | RGBA | None = None, width: int = 1) -> None:
        self.painter.rectangle(
            box,
            fill=px_rgba(fill) if fill is not None else None,
            outline=px_rgba(outline) if outline is not None else None,
            width=max(1, int(round(width))),
        )

    def rounded_rectangle(self, box: Sequence[float], radius: int = 2, fill: RGB | RGBA | None = None, outline: RGB | RGBA | None = None) -> None:
        """Desenha retangulo com cantos chanfrados em raio inteiro `radius`."""
        x0, y0, x1, y1 = (int(round(v)) for v in box)
        if x0 > x1:
            x0, x1 = x1, x0
        if y0 > y1:
            y0, y1 = y1, y0
        r = max(0, min(int(radius), (x1 - x0) // 2, (y1 - y0) // 2))
        if r <= 0:
            self.rectangle((x0, y0, x1, y1), fill=fill, outline=outline)
            return
        pts = [
            (x0 + r, y0), (x1 - r, y0), (x1, y0 + r), (x1, y1 - r),
            (x1 - r, y1), (x0 + r, y1), (x0, y1 - r), (x0, y0 + r),
        ]
        self.painter.polygon(pts, fill=px_rgba(fill) if fill is not None else None, outline=px_rgba(outline) if outline is not None else None)

    def polygon(self, pts: Sequence[Tuple[float, float]], fill: RGB | RGBA | None = None, outline: RGB | RGBA | None = None) -> None:
        self.painter.polygon(pts, fill=px_rgba(fill) if fill is not None else None, outline=px_rgba(outline) if outline is not None else None)

    def ellipse(self, box: Sequence[float], fill: RGB | RGBA | None = None, outline: RGB | RGBA | None = None, width: int = 1) -> None:
        self.painter.ellipse(
            box,
            fill=px_rgba(fill) if fill is not None else None,
            outline=px_rgba(outline) if outline is not None else None,
            width=max(1, int(round(width))),
        )

    def arc(self, box: Sequence[float], start: float, end: float, fill: RGB | RGBA, width: int = 1) -> None:
        """Traça arco eliptico de `start` ate `end` graus (0° = direita, sentido horario igual Pillow)."""
        x0, y0, x1, y1 = (float(v) for v in box)
        cx, cy = (x0 + x1) * 0.5, (y0 + y1) * 0.5
        rx, ry = max(1.0, abs(x1 - x0) * 0.5), max(1.0, abs(y1 - y0) * 0.5)
        s_ang, e_ang = float(start), float(end)
        if e_ang < s_ang:
            e_ang += 360.0
        steps = max(8, int(abs(e_ang - s_ang) / 6.0))
        pts = [
            (cx + math.cos(math.radians(s_ang + (e_ang - s_ang) * (i / float(steps)))) * rx,
             cy + math.sin(math.radians(s_ang + (e_ang - s_ang) * (i / float(steps)))) * ry)
            for i in range(steps + 1)
        ]
        self.line(pts, fill=fill, width=width)

    def chord(self, box: Sequence[float], start: float, end: float, fill: RGB | RGBA | None = None, outline: RGB | RGBA | None = None) -> None:
        """Desenha arco fechado preenchido (ideal para abobadas de forja e cogumelos)."""
        x0, y0, x1, y1 = (float(v) for v in box)
        cx, cy = (x0 + x1) * 0.5, (y0 + y1) * 0.5
        rx, ry = max(1.0, abs(x1 - x0) * 0.5), max(1.0, abs(y1 - y0) * 0.5)
        s_ang, e_ang = float(start), float(end)
        if e_ang < s_ang:
            e_ang += 360.0
        steps = max(8, int(abs(e_ang - s_ang) / 8.0))
        pts = [
            (cx + math.cos(math.radians(s_ang + (e_ang - s_ang) * (i / float(steps)))) * rx,
             cy + math.sin(math.radians(s_ang + (e_ang - s_ang) * (i / float(steps)))) * ry)
            for i in range(steps + 1)
        ]
        self.polygon(pts, fill=fill, outline=outline)

    def text(
        self,
        xy: Tuple[int, int],
        txt: str,
        fill: RGB | RGBA,
        scale: int = 2,
        shadow: RGB | None = (6, 7, 9),
        spacing: int = 1,
    ) -> int:
        """Desenha texto PT-BR nitido usando `BITMAPS`/`ACCENTS` (`xy` = topo-esquerdo aproximado)."""
        x0, y0 = int(round(xy[0])), int(round(xy[1]))
        baseline_y = y0 + 7 * scale
        return draw_bitmap_text_clean(self.img, x0, baseline_y, txt, fill=fill[:3], scale=scale, spacing=spacing, shadow=shadow)


def _lookup_glyph(ch: str) -> Tuple[List[Tuple[int, int, int, int]], int]:
    """Resolve glifo em `EXTRA_GLYPHS`, `BITMAPS` ou `ACCENTS` preservando PT-BR completo."""
    if ch in EXTRA_GLYPHS:
        rows, y_off = EXTRA_GLYPHS[ch]
        w = len(rows[0])
        h = len(rows)
        rects: List[Tuple[int, int, int, int]] = []
        for ry, row in enumerate(rows):
            yt = h - ry + y_off
            yb = yt - 1
            for rx, bit in enumerate(row):
                if bit == "1":
                    rects.append((rx, yb, rx + 1, yt))
        return rects, w + 1
    if ch in BITMAPS or ch in ACCENTS:
        return resolve_bitmap_rects(ch, BITMAPS, ACCENTS, unit=1)
    up = ch.upper()
    if up in BITMAPS or up in ACCENTS:
        return resolve_bitmap_rects(up, BITMAPS, ACCENTS, unit=1)
    return resolve_bitmap_rects(" ", BITMAPS, ACCENTS, unit=1)


def _normalize_txt(txt: str) -> str:
    """Normaliza aspas curvas e reticencias tipograficas para equivalentes bitmap."""
    out = txt
    for k, v in CHAR_NORMALIZE.items():
        if k in out:
            out = out.replace(k, v)
    return out


def measure_text_w(txt: str, scale: int = 2, spacing: int = 1) -> int:
    """Mede largura exata em pixels de uma linha usando a tabela bitmap atual."""
    cur_x = 0
    for ch in _normalize_txt(txt):
        _, adv = _lookup_glyph(ch)
        cur_x += (adv - 1 + spacing) * scale
    return max(0, cur_x - spacing * scale)


def draw_bitmap_text_clean(
    img: PixelImage,
    x: int,
    baseline_y: int,
    txt: str,
    fill: RGB,
    scale: int = 2,
    spacing: int = 1,
    shadow: RGB | None = (6, 7, 9),
) -> int:
    """Desenha texto pixel-art nitido sem qualquer pixel semitransparente."""
    d = PixelDraw(img)
    cur_x = int(x)
    for ch in _normalize_txt(txt):
        rects, adv = _lookup_glyph(ch)
        if rects:
            if shadow is not None:
                off = max(1, scale // 2)
                sh_a = px_rgba(shadow)
                for rx0, yb, rx1, yt in rects:
                    d.rectangle([cur_x + rx0 * scale + off, baseline_y - yt * scale + off, cur_x + rx1 * scale - 1 + off, baseline_y - yb * scale - 1 + off], fill=sh_a)
            col_a = px_rgba(fill)
            for rx0, yb, rx1, yt in rects:
                d.rectangle([cur_x + rx0 * scale, baseline_y - yt * scale, cur_x + rx1 * scale - 1, baseline_y - yb * scale - 1], fill=col_a)
        cur_x += (adv - 1 + spacing) * scale
    return cur_x


def apply_solid_outline_buf(img: PixelImage, outline_rgb: RGB = (6, 7, 9)) -> PixelImage:
    """Aplica contorno 4-vizinhos de 1 px 100% opaco apenas na borda externa do corpo."""
    w, h = img.width, img.height
    src = img.buf.data
    out = PixelBuffer(w, h, (0, 0, 0, 0))
    dst = out.data
    or_b, og_b, ob_b = outline_rgb
    for y in range(h):
        row = y * w
        for x in range(w):
            si = (row + x) * 4
            if src[si + 3] >= 128:
                dst[si] = src[si]
                dst[si + 1] = src[si + 1]
                dst[si + 2] = src[si + 2]
                dst[si + 3] = 255
                continue
            hit = False
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and src[(ny * w + nx) * 4 + 3] >= 128:
                    hit = True
                    break
            if hit:
                dst[si] = or_b
                dst[si + 1] = og_b
                dst[si + 2] = ob_b
                dst[si + 3] = 255
    return PixelImage(w, h, _buf=out)


BAYER4: Tuple[Tuple[int, ...], ...] = (
    (0, 8, 2, 10),
    (12, 4, 14, 6),
    (3, 11, 1, 9),
    (15, 7, 13, 5),
)


def quantize_rgb(col: RGB, step: int = 8) -> RGB:
    """Quantiza RGB para passos discretos preservando nitidez e orcamento compacto de paleta GIF."""
    st = max(1, int(step))
    return (
        min(255, (int(col[0]) // st) * st),
        min(255, (int(col[1]) // st) * st),
        min(255, (int(col[2]) // st) * st),
    )


def draw_bayer_glow_q(
    img: PixelImage,
    cx: int,
    cy: int,
    r_outer: int,
    col_inner: RGB,
    col_outer: RGB,
    strength: float = 0.44,
    quantize_step: int = 8,
    rx_scale: float = 1.0,
) -> None:
    """Aplica halo luminoso opaco em dithering Bayer 4x4 quantizado (`0` semi-alpha e paleta enxuta).

    Parametros:
    - `img` (PixelImage, entrada/saida): canvas alvo alterado in-place.
    - `cx`, `cy` (int, entrada): centro do foco luminoso em pixels.
    - `r_outer` (int, entrada): raio maximo do halo vertical em pixels.
    - `col_inner`, `col_outer` (RGB, entrada): cores do nucleo e da borda do brilho.
    - `strength` (float, entrada): intensidade de preenchimento Bayer (`0.0..1.0`).
    - `quantize_step` (int, entrada): passo de quantizacao RGB para evitar explosao de cores em GIF.
    - `rx_scale` (float, entrada): fator horizontal para halos elipticos (ex.: reflexo em piso/agua).
    """
    w, h = img.width, img.height
    data = img.buf.data
    r_y = max(1, int(r_outer))
    r_x = max(1, int(round(r_outer * rx_scale)))
    inv_rx = 1.0 / float(r_x)
    inv_ry = 1.0 / float(r_y)
    y0 = max(0, cy - r_y)
    y1 = min(h, cy + r_y + 1)
    x0 = max(0, cx - r_x)
    x1 = min(w, cx + r_x + 1)
    # Varre apenas a caixa delimitadora do halo aplicando limiar Bayer 4x4 e mistura quantizada.
    for py in range(y0, y1):
        row_b = BAYER4[py & 3]
        dy_n = (py - cy) * inv_ry
        dy2 = dy_n * dy_n
        row_off = py * w
        for px_i in range(x0, x1):
            dx_n = (px_i - cx) * inv_rx
            d2 = dx_n * dx_n + dy2
            if d2 > 1.0:
                continue
            fall = 1.0 - math.sqrt(d2)
            if fall * fall * strength * 16.0 > row_b[px_i & 3]:
                idx = (row_off + px_i) * 4
                if data[idx + 3] < 128:
                    continue
                col = col_inner if fall > 0.52 else col_outer
                bl = 0.48 if fall > 0.52 else 0.25
                nr = int(data[idx] * (1.0 - bl) + col[0] * bl)
                ng = int(data[idx + 1] * (1.0 - bl) + col[1] * bl)
                nb = int(data[idx + 2] * (1.0 - bl) + col[2] * bl)
                if quantize_step > 1:
                    nr = (nr // quantize_step) * quantize_step
                    ng = (ng // quantize_step) * quantize_step
                    nb = (nb // quantize_step) * quantize_step
                data[idx] = min(255, nr)
                data[idx + 1] = min(255, ng)
                data[idx + 2] = min(255, nb)
                data[idx + 3] = 255


def draw_god_rays_bayer(
    img: PixelImage,
    beams: Sequence[Tuple[int, int, float]],
    col_ray: RGB,
    t: float,
    slope: float = 0.42,
    y_max: int = 136,
    quantize_step: int = 8,
) -> None:
    """Renderiza feixes volumetricos de luar (*god rays*) estritamente opacos em dithering Bayer 4x4.

    Parametros:
    - `img` (PixelImage, entrada/saida): cena onde os feixes serao aplicados.
    - `beams` (sequencia de `(x_top, width, phase)`, entrada): posicao superior, largura e fase de cada feixe.
    - `col_ray` (RGB, entrada): cor clara do luar/nevoa.
    - `t` (float, entrada): fase normalizada do loop `[0..1)`.
    - `slope` (float, entrada): inclinacao horizontal por pixel descido (negativa = inclina para esquerda).
    - `y_max` (int, entrada): limite inferior do feixe em pixels.
    """
    w, h = img.width, img.height
    data = img.buf.data
    ylim = min(h, max(1, int(y_max)))
    # Aplica cada feixe com queda suave vertical e cintilacao de poeira estelar.
    for b_idx, (x_top, bw, phase) in enumerate(beams):
        pulse = 0.68 + 0.32 * math.sin(t * 2.0 * math.pi + phase)
        half_w = max(2.0, bw * 0.5)
        for py in range(0, ylim):
            vf = 1.0 - (py / float(ylim)) * 0.72
            cx_y = x_top + half_w + py * slope
            x_start = max(0, int(cx_y - half_w))
            x_end = min(w, int(cx_y + half_w) + 1)
            row_b = BAYER4[py & 3]
            row_off = py * w
            for px_i in range(x_start, x_end):
                hf = 1.0 - abs(px_i - cx_y) / half_w
                if hf <= 0.0:
                    continue
                inten = hf * vf * pulse * 0.34
                if inten * 16.0 > row_b[px_i & 3]:
                    idx = (row_off + px_i) * 4
                    bl = 0.24 if hf > 0.52 else 0.14
                    nr = int(data[idx] * (1.0 - bl) + col_ray[0] * bl)
                    ng = int(data[idx + 1] * (1.0 - bl) + col_ray[1] * bl)
                    nb = int(data[idx + 2] * (1.0 - bl) + col_ray[2] * bl)
                    if quantize_step > 1:
                        nr = (nr // quantize_step) * quantize_step
                        ng = (ng // quantize_step) * quantize_step
                        nb = (nb // quantize_step) * quantize_step
                    data[idx] = min(255, nr)
                    data[idx + 1] = min(255, ng)
                    data[idx + 2] = min(255, nb)
        # Poeira iluminada flutuando dentro do feixe de luar.
        for m_i in range(4):
            my = int(((t * 28.0 + m_i * 29.0 + b_idx * 17.0) % max(8, ylim - 14)) + 8)
            mx = int(x_top + my * slope + ((m_i * 11 + b_idx * 7) % max(3, bw - 2)))
            if 1 <= mx < w - 1 and 1 <= my < h - 1:
                idx = (my * w + mx) * 4
                data[idx], data[idx + 1], data[idx + 2], data[idx + 3] = 248, 244, 212, 255


def apply_directional_osl_rim(
    body: PixelImage,
    light_x: float,
    light_y: float,
    rim_rgb: RGB,
    max_dist: float = 38.0,
    strength: float = 0.72,
    inner_depth: int = 2,
) -> None:
    """Ilumina a borda interna de um sprite voltada para uma fonte de luz local (OSL direcional).

    Identifica pixels solidos de `body` na fronteira ou a ate `inner_depth` pixels da borda
    cuja normal externa aponta para `(light_x, light_y)` e aplica reflexo luminoso crisp 1:1.

    Parametros:
    - `body` (PixelImage, entrada/saida): camada solida do sprite antes do contorno `#060709`.
    - `light_x`, `light_y` (float, entrada): coordenadas da chama, lanterna ou gema emissora.
    - `rim_rgb` (RGB, entrada): cor do reflexo OSL (ex.: esmeralda neon ou dourado).
    - `max_dist` (float, entrada): alcance maximo da luz sobre o corpo em pixels.
    - `strength` (float, entrada): forca maxima da mistura na borda mais proxima (`0..1`).
    - `inner_depth` (int, entrada): alcance em pixels para dentro da borda iluminada (`1` ou `2`).
    """
    w, h = body.width, body.height
    src = bytes(body.buf.data)
    dst = body.buf.data
    md = max(4.0, float(max_dist))
    # Percorre pixels solidos calculando normal local aproximada e incidencia vetorial da luz.
    for y in range(1, h - 1):
        row = y * w
        for x in range(1, w - 1):
            si = (row + x) * 4
            if src[si + 3] < 128:
                continue
            dx_l = light_x - x
            dy_l = light_y - y
            dist = math.hypot(dx_l, dy_l)
            if dist > md or dist < 0.5:
                continue
            # Detecta distancia ate borda externa e estima normal apontando para fora do corpo.
            nx = 0.0
            ny = 0.0
            is_edge = False
            for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                if src[((y + oy) * w + (x + ox)) * 4 + 3] < 128:
                    nx += ox
                    ny += oy
                    is_edge = True
            if not is_edge and inner_depth >= 2:
                for ox, oy in ((-2, 0), (2, 0), (0, -2), (0, 2)):
                    tx, ty = x + ox, y + oy
                    if 0 <= tx < w and 0 <= ty < h and src[(ty * w + tx) * 4 + 3] < 128:
                        nx += ox * 0.5
                        ny += oy * 0.5
            nlen = math.hypot(nx, ny)
            if nlen < 0.1:
                continue
            dot = (nx * dx_l + ny * dy_l) / (nlen * dist)
            if dot <= 0.18:
                continue
            fall = (1.0 - dist / md) * (0.95 if is_edge else 0.52)
            bl = min(0.88, strength * dot * fall)
            if bl < 0.14:
                continue
            # Quantizacao leve preserva a estetica pixel-art nitida sem criar ruido continuo.
            nr = int(src[si] * (1.0 - bl) + rim_rgb[0] * bl)
            ng = int(src[si + 1] * (1.0 - bl) + rim_rgb[1] * bl)
            nb = int(src[si + 2] * (1.0 - bl) + rim_rgb[2] * bl)
            dst[si] = min(255, (nr // 4) * 4)
            dst[si + 1] = min(255, (ng // 4) * 4)
            dst[si + 2] = min(255, (nb // 4) * 4)


def draw_shaded_ellipse(
    img: PixelImage,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    ramp: Sequence[RGB],
    light_dir: Tuple[float, float] = (-0.55, -0.78),
    pattern: str | None = None,
    seed: int = 0,
) -> None:
    """Desenha elipse esculpida com sombreamento 3D multi-tons e textura opcional (`fur`/`scales`/`stone`).

    Parametros:
    - `img` (PixelImage, entrada/saida): canvas alvo.
    - `cx`, `cy`, `rx`, `ry` (float, entrada): centro e semieixos da elipse.
    - `ramp` (sequencia de 3..5 RGB, entrada): paleta ordenada da sombra profunda ao brilho maximo.
    - `light_dir` (tupla float, entrada): vetor unitario aproximado da luz principal.
    - `pattern` (str | None, entrada): `'fur'`, `'scales'`, `'stone'` ou `None`.
    - `seed` (int, entrada): semente deterministica de textura.
    """
    w, h = img.width, img.height
    data = img.buf.data
    n_col = len(ramp)
    if n_col == 0 or rx < 0.5 or ry < 0.5:
        return
    llen = max(1e-4, math.hypot(light_dir[0], light_dir[1]))
    lx, ly = light_dir[0] / llen, light_dir[1] / llen
    x0 = max(1, int(math.floor(cx - rx - 0.5)))
    x1 = min(w - 2, int(math.ceil(cx + rx + 0.5)))
    y0 = max(1, int(math.floor(cy - ry - 0.5)))
    y1 = min(h - 2, int(math.ceil(cy + ry + 0.5)))
    inv_rx = 1.0 / max(0.5, rx)
    inv_ry = 1.0 / max(0.5, ry)
    # Avalia altura esferica e produto escalar com a luz para escolher tom da rampa + textura.
    for py in range(y0, y1 + 1):
        ny = (py - cy) * inv_ry
        ny2 = ny * ny
        row = py * w
        for px_i in range(x0, x1 + 1):
            nx = (px_i - cx) * inv_rx
            r2 = nx * nx + ny2
            if r2 > 1.0:
                continue
            nz = math.sqrt(max(0.0, 1.0 - r2))
            ndotl = max(0.0, nx * lx + ny * ly + nz * 0.46)
            val = min(0.999, ndotl * 0.84 + (0.10 if ((px_i + py) & 1) == 0 else 0.0))
            if pattern == "fur":
                tuft = ((px_i * 7 + py * 3 + seed) % 9)
                if tuft == 0:
                    val = max(0.0, val - 0.18)
                elif tuft == 4 and val > 0.35:
                    val = min(0.999, val + 0.14)
            elif pattern == "scales":
                sx_s = (px_i + ((py // 2) & 1) * 2 + seed) % 4
                sy_s = (py + seed) % 3
                if sx_s == 0 or sy_s == 0:
                    val = max(0.0, val - 0.24)
                elif sx_s == 2 and sy_s == 1:
                    val = min(0.999, val + 0.16)
            elif pattern == "stone":
                hsh = (px_i * 13 + py * 29 + seed * 7) % 11
                if hsh == 0:
                    val = max(0.0, val - 0.18)
                elif hsh == 5:
                    val = min(0.999, val + 0.12)
            col = ramp[min(n_col - 1, max(0, int(val * n_col)))]
            idx = (row + px_i) * 4
            data[idx], data[idx + 1], data[idx + 2], data[idx + 3] = col[0], col[1], col[2], 255


def draw_shaded_capsule(
    img: PixelImage,
    x0: float,
    y0: float,
    x1: float,
    y1: float,
    r0: float,
    r1: float,
    ramp: Sequence[RGB],
    light_dir: Tuple[float, float] = (-0.55, -0.78),
    pattern: str | None = None,
    seed: int = 0,
) -> None:
    """Desenha segmento cilindrico afilado com sombreamento 3D continuo (patas, caudas, troncos, bobinas).

    Parametros:
    - `img` (PixelImage, entrada/saida): canvas alvo.
    - `x0`, `y0`, `x1`, `y1` (float, entrada): extremidades do eixo central.
    - `r0`, `r1` (float, entrada): raios nas extremidades inicial e final.
    - `ramp` (sequencia de RGB, entrada): paleta sombreada do escuro ao claro.
    - `light_dir` (tupla float, entrada): direcao da luz principal.
    - `pattern` (str | None, entrada): `'fur'`, `'scales'`, `'bark'` ou `None`.
    """
    w, h = img.width, img.height
    data = img.buf.data
    n_col = len(ramp)
    if n_col == 0:
        return
    dx = x1 - x0
    dy = y1 - y0
    seg_len2 = dx * dx + dy * dy
    max_r = max(r0, r1) + 1.0
    bx0 = max(1, int(math.floor(min(x0, x1) - max_r)))
    bx1 = min(w - 2, int(math.ceil(max(x0, x1) + max_r)))
    by0 = max(1, int(math.floor(min(y0, y1) - max_r)))
    by1 = min(h - 2, int(math.ceil(max(y0, y1) + max_r)))
    llen = max(1e-4, math.hypot(light_dir[0], light_dir[1]))
    lx, ly = light_dir[0] / llen, light_dir[1] / llen
    # Avalia distancia ortogonal ao segmento e calcula normal cilindrica por pixel.
    for py in range(by0, by1 + 1):
        row = py * w
        for px_i in range(bx0, bx1 + 1):
            if seg_len2 < 1e-4:
                u = 0.0
            else:
                u = max(0.0, min(1.0, ((px_i - x0) * dx + (py - y0) * dy) / seg_len2))
            cx_u = x0 + dx * u
            cy_u = y0 + dy * u
            rad = r0 + (r1 - r0) * u
            if rad < 0.45:
                continue
            ox = px_i - cx_u
            oy = py - cy_u
            d2 = ox * ox + oy * oy
            if d2 > rad * rad:
                continue
            nx = ox / rad
            ny = oy / rad
            nz = math.sqrt(max(0.0, 1.0 - min(1.0, d2 / (rad * rad))))
            ndotl = max(0.0, nx * lx + ny * ly + nz * 0.42)
            val = min(0.999, ndotl * 0.85)
            if pattern == "scales":
                sx_s = (px_i + ((py // 2) & 1) * 2 + seed) % 4
                sy_s = (py + seed) % 3
                if sx_s == 0 or sy_s == 0:
                    val = max(0.0, val - 0.24)
                elif sx_s == 2 and sy_s == 1:
                    val = min(0.999, val + 0.16)
            elif pattern == "fur":
                tuft = (px_i * 5 + py * 3 + seed) % 7
                if tuft == 0:
                    val = max(0.0, val - 0.18)
                elif tuft == 3 and val > 0.32:
                    val = min(0.999, val + 0.12)
            elif pattern == "bark":
                if ((px_i + int(math.sin(py * 0.25) * 2) + seed) % 4) == 0:
                    val = max(0.0, val - 0.22)
            col = ramp[min(n_col - 1, max(0, int(val * n_col)))]
            idx = (row + px_i) * 4
            data[idx], data[idx + 1], data[idx + 2], data[idx + 3] = col[0], col[1], col[2], 255


def draw_cumulus_mist_band(
    img: PixelImage,
    y_base: int,
    max_h: int,
    seed: int,
    col_deep: RGB,
    col_mid: RGB,
    col_rim: RGB,
    shift_x: int = 0,
) -> None:
    """Desenha nuvens/neblina fofas de base achatada e borda superior iluminada no horizonte (`67-sky.md`).

    Parametros:
    - `img` (PixelImage, entrada/saida): canvas da cena.
    - `y_base` (int, entrada): linha inferior plana da faixa de nuvens/neblina.
    - `max_h` (int, entrada): altura maxima dos puffs de neblina em pixels.
    - `seed` (int, entrada): semente deterministica dos monticulos.
    - `col_deep`, `col_mid`, `col_rim` (RGB, entrada): sombra inferior, corpo e luz superior da neblina.
    - `shift_x` (int, entrada): deslocamento horizontal opcional para deriva suave.
    """
    w, h = img.width, img.height
    data = img.buf.data
    # Pre-calcula envelope superior de puffs organicos sobre a linha `y_base`.
    puffs: List[Tuple[float, float, float]] = []
    step = max(14, int(max_h * 0.85))
    for k in range(-2, w // step + 4):
        px_c = ((k * step + (seed * 19 + k * 37) % 13 + shift_x) % (w + step * 3)) - step
        pr = max(8.0, max_h * (0.48 + (((k * 17 + seed * 11) % 10) / 16.0)))
        py_c = y_base - pr * 0.28 - ((k * 7 + seed) % 5)
        puffs.append((float(px_c), float(py_c), float(pr)))

    top_y_lim = max(0, y_base - max_h - 6)
    bot_y_lim = min(h, y_base + 1)
    # Pinta cada pixel dentro da silhueta de puffs usando degradê de luz superior-esquerda.
    for py in range(top_y_lim, bot_y_lim):
        row = py * w
        row_b = BAYER4[py & 3]
        for px_i in range(w):
            best_d = 9.0
            for cx_p, cy_p, pr in puffs:
                dx = px_i - cx_p
                if abs(dx) > pr:
                    continue
                dy = (py - cy_p) * 1.15
                d = (dx * dx + dy * dy) / (pr * pr)
                if d < best_d:
                    best_d = d
            if best_d <= 1.0:
                dist_top = (py - (y_base - max_h)) / float(max(1, max_h))
                idx = (row + px_i) * 4
                if best_d > 0.72 and py < y_base - 4:
                    col = col_rim
                elif dist_top < 0.45:
                    col = col_rim if ((px_i + py) & 1) == 0 and dist_top < 0.28 else col_mid
                elif dist_top < 0.78:
                    col = col_mid if (12 > row_b[px_i & 3]) else col_deep
                else:
                    col = col_deep
                data[idx], data[idx + 1], data[idx + 2], data[idx + 3] = col[0], col[1], col[2], 255


def paste_scaled(dst: PixelImage, src: PixelImage, dx: int, dy: int, factor: int) -> None:
    """Compoe `src` escalada por inteiro `factor` sobre `dst` em `(dx, dy)` com vizinho mais proximo."""
    scaled = src.scale_int(factor) if factor != 1 else src
    dst.alpha_composite(scaled, (dx, dy))


def read_png_rgba(path: str) -> PixelImage:
    """Decodifica PNG verdadeiro (color types 2 RGB e 6 RGBA, 8-bit) em Python puro sem Pillow.

    Parametros:
    - `path` (str, entrada): caminho do arquivo PNG a ler.
    Retorno: `PixelImage` RGBA com pixels intactos.
    """
    with open(path, "rb") as fp:
        blob = fp.read()
    if blob[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"PNG invalido: {path}")
    pos = 8
    width = height = bit_depth = color_type = 0
    idat_parts: List[bytes] = []
    # Percorre todos os chunks do arquivo extraindo cabecalho IHDR e blocos comprimidos IDAT.
    while pos + 8 <= len(blob):
        length = struct.unpack(">I", blob[pos : pos + 4])[0]
        tag = blob[pos + 4 : pos + 8]
        data = blob[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if tag == b"IHDR":
            width, height, bit_depth, color_type, _, _, _ = struct.unpack(">IIBBBBB", data)
        elif tag == b"IDAT":
            idat_parts.append(data)
        elif tag == b"IEND":
            break

    if bit_depth != 8 or color_type not in (2, 6):
        raise ValueError(f"Formato PNG nao suportado ({bit_depth}-bit, type={color_type}) em {path}")
    bpp = 4 if color_type == 6 else 3
    stride = width * bpp
    raw = zlib.decompress(b"".join(idat_parts))
    recon = bytearray(height * stride)

    def _paeth(a: int, b: int, c: int) -> int:
        p = a + b - c
        pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
        if pa <= pb and pa <= pc:
            return a
        return b if pb <= pc else c

    # Reconstroi cada linha filtrada aplicando exatamente os filtros 0..4 da especificacao PNG.
    in_pos = 0
    for y in range(height):
        flt = raw[in_pos]
        in_pos += 1
        row_off = y * stride
        prev_off = (y - 1) * stride
        for i in range(stride):
            x_val = raw[in_pos + i]
            a_val = recon[row_off + i - bpp] if i >= bpp else 0
            b_val = recon[prev_off + i] if y > 0 else 0
            c_val = recon[prev_off + i - bpp] if (y > 0 and i >= bpp) else 0
            if flt == 0:
                v = x_val
            elif flt == 1:
                v = (x_val + a_val) & 0xFF
            elif flt == 2:
                v = (x_val + b_val) & 0xFF
            elif flt == 3:
                v = (x_val + ((a_val + b_val) >> 1)) & 0xFF
            elif flt == 4:
                v = (x_val + _paeth(a_val, b_val, c_val)) & 0xFF
            else:
                raise ValueError(f"Filtro PNG desconhecido {flt}")
            recon[row_off + i] = v
        in_pos += stride

    out = PixelBuffer(width, height, (0, 0, 0, 0))
    if bpp == 4:
        out.data[:] = recon
    else:
        od = out.data
        for k in range(width * height):
            si, di = k * 3, k * 4
            od[di] = recon[si]
            od[di + 1] = recon[si + 1]
            od[di + 2] = recon[si + 2]
            od[di + 3] = 255
    return PixelImage(width, height, _buf=out)


def _lzw_encode_int(indices: Sequence[int], min_code_size: int) -> bytes:
    """Codifica matriz de indices em fluxo LZW GIF89a usando chaves inteiras sem alocar tuplas."""
    clear_code = 1 << min_code_size
    eoi_code = clear_code + 1
    out = bytearray()
    bit_buf = 0
    bit_cnt = 0

    code_size = min_code_size + 1
    next_code = eoi_code + 1
    # Tabela armazena apenas sequencias de comprimento >= 2: `((prefix + 1) << 8) | px_val` (>= 256),
    # evitando qualquer colisao quando `prefix == 0`.
    table: Dict[int, int] = {}

    def emit(code: int, size: int) -> None:
        nonlocal bit_buf, bit_cnt
        bit_buf |= code << bit_cnt
        bit_cnt += size
        while bit_cnt >= 8:
            out.append(bit_buf & 0xFF)
            bit_buf >>= 8
            bit_cnt -= 8

    emit(clear_code, code_size)
    if not indices:
        emit(eoi_code, code_size)
    else:
        prefix = indices[0]
        # Percorre os indices comprimindo em trie inteira `(prefix + 1, px_val)` com reset no limite 4096.
        for px_val in indices[1:]:
            cand = ((prefix + 1) << 8) | px_val
            hit = table.get(cand)
            if hit is not None:
                prefix = hit
            else:
                emit(prefix, code_size)
                if next_code < 4096:
                    table[cand] = next_code
                    next_code += 1
                    if next_code > (1 << code_size) and code_size < 12:
                        code_size += 1
                else:
                    emit(clear_code, code_size)
                    table = {}
                    code_size = min_code_size + 1
                    next_code = eoi_code + 1
                prefix = px_val
        emit(prefix, code_size)
        emit(eoi_code, code_size)

    if bit_cnt > 0:
        out.append(bit_buf & 0xFF)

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


def _find_dirty_rect(prev_buf: PixelBuffer, cur_buf: PixelBuffer) -> Tuple[int, int, int, int]:
    """Encontra o menor retangulo `[x0, y0, x1, y1)` modificado comparando blocos de 32 bits por linha."""
    w, h = cur_buf.width, cur_buf.height
    pmv = memoryview(prev_buf.data).cast("I")
    cmv = memoryview(cur_buf.data).cast("I")
    y_min = h
    y_max = -1
    # Identifica faixa vertical modificada comparando fatiamentos inteiros de scanline.
    for y in range(h):
        r0 = y * w
        r1 = r0 + w
        if cmv[r0:r1] != pmv[r0:r1]:
            if y < y_min:
                y_min = y
            y_max = y
    if y_max < 0:
        return (0, 0, 1, 1)
    x_min = w
    x_max = -1
    for y in range(y_min, y_max + 1):
        r0 = y * w
        for x in range(w):
            if cmv[r0 + x] != pmv[r0 + x]:
                if x < x_min:
                    x_min = x
                if x > x_max:
                    x_max = x
    if x_max < x_min:
        return (0, 0, 1, 1)
    return (x_min, y_min, x_max + 1, y_max + 1)


def save_fast_gif(path: str, frames: Sequence[PixelImage], duration_ms: int = 85) -> None:
    """Grava sequencia `PixelImage` em GIF89a (`loop=0`, zero dithering) com recorte dirty-rect."""
    assert frames, "Lista de quadros GIF vazia"
    w, h = frames[0].width, frames[0].height
    delay_cs = max(2, int(round(duration_ms / 10.0)))

    # Coleta as cores unicas globais usando inteiros RGB de 24 bits para acelerar varredura.
    color_counts: Dict[int, int] = {}
    sample_stride = 4 if (w * h * len(frames) > 20_000_000) else 1
    step_bytes = 4 * sample_stride
    for f_i, fr in enumerate(frames):
        d = fr.buf.data
        off0 = (f_i % sample_stride) * 4 if sample_stride > 1 else 0
        for i in range(off0, len(d), step_bytes):
            k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]
            color_counts[k] = color_counts.get(k, 0) + 1

    if len(color_counts) <= 256:
        keys = list(color_counts.keys())
        pal: List[RGB] = [((k >> 16) & 0xFF, (k >> 8) & 0xFF, k & 0xFF) for k in keys]
        key_to_idx: Dict[int, int] = {k: idx for idx, k in enumerate(keys)}
    else:
        buckets: Dict[RGB, int] = {}
        for k, cnt in color_counts.items():
            qcol = ((((k >> 16) & 0xFF) >> 3) << 3, (((k >> 8) & 0xFF) >> 3) << 3, ((k & 0xFF) >> 3) << 3)
            buckets[qcol] = buckets.get(qcol, 0) + cnt
        top_cols = sorted(buckets.items(), key=lambda item: item[1], reverse=True)[:256]
        pal = [c for c, _ in top_cols]
        key_to_idx = {}

    def _map_rgb_key(r: int, g: int, b: int) -> int:
        k = (r << 16) | (g << 8) | b
        idx = key_to_idx.get(k)
        if idx is not None:
            return idx
        best_i = 0
        best_d = 10**9
        for pi, (pr, pg, pb) in enumerate(pal):
            dist = (r - pr) * (r - pr) + (g - pg) * (g - pg) + (b - pb) * (b - pb)
            if dist < best_d:
                best_d = dist
                best_i = pi
        key_to_idx[k] = best_i
        return best_i

    bits = max(2, math.ceil(math.log2(max(4, len(pal)))))
    tbl_len = 1 << bits
    gif = bytearray(b"GIF89a")
    packed_lsd = 0x80 | ((bits - 1) << 4) | (bits - 1)
    gif.extend(struct.pack("<HHBBB", w, h, packed_lsd, 0, 0))
    for i in range(tbl_len):
        c = pal[i] if i < len(pal) else (0, 0, 0)
        gif.extend(bytes(c))
    gif.extend(b"\x21\xFF\x0BNETSCAPE2.0\x03\x01\x00\x00\x00")

    for f_idx, fr in enumerate(frames):
        d = fr.buf.data
        if f_idx == 0:
            x0, y0, x1, y1 = 0, 0, w, h
        else:
            x0, y0, x1, y1 = _find_dirty_rect(frames[f_idx - 1].buf, fr.buf)
        bw, bh = max(1, x1 - x0), max(1, y1 - y0)
        indices: List[int] = []
        # Extrai e mapeia apenas o retangulo modificado `bx0..bx1, by0..by1` mantendo fundo estatico intacto.
        for py in range(y0, y0 + bh):
            row_off = (py * w + x0) * 4
            for col_i in range(bw):
                off = row_off + col_i * 4
                indices.append(_map_rgb_key(d[off], d[off + 1], d[off + 2]))
        # Packed=0x04 -> Disposal Method 1 (nao descartar), mantendo bordas e fundo fora do sub-retangulo.
        gif.extend(struct.pack("<BBBBHBB", 0x21, 0xF9, 4, 0x04, delay_cs, 0, 0))
        gif.extend(struct.pack("<BHHHHB", 0x2C, x0, y0, bw, bh, 0x00))
        gif.extend(_lzw_encode_int(indices, bits))

    gif.append(0x3B)
    with open(path, "wb") as fp:
        fp.write(bytes(gif))
    print(f"Saved {os.path.basename(path)} ({w}x{h}, {len(frames)}q @ {duration_ms}ms, colors={len(color_counts)}->{len(pal)})")
