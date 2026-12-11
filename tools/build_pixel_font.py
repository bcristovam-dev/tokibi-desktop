"""Gera a fonte pixel art 2D personalizada do Tokibi em formato TrueType (`tokibi-pixel-rpg.ttf`).

Constrói contornos vetoriais exatos em grade quadriculada (1 pixel de matriz = 100 unidades
em `unitsPerEm=1000`), garantindo renderização nítida sem dependências externas e cobertura
completa de ASCII + acentuação portuguesa usada nos cards de Skills.
"""

from __future__ import annotations

import os
import struct
from PIL import Image, ImageDraw, ImageFont

REPO_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_TTF = os.path.join(REPO_DIR, "apps", "windows", "assets", "fonts", "tokibi-pixel-rpg.ttf")
TEST_PNG = os.path.join(REPO_DIR, "previews-pixel-arts", "test_pixel_font.png")

UNIT = 100
UPM = 1000

# Matriz bitmap base (linha 0 = topo da caixa de 7 linhas acima da linha de base;
# linhas extras no final servem como descendentes g/j/p/q/y/ç abaixo da linha de base).
BITMAPS: dict[str, tuple[list[str], int]] = {
    " ": (["000"], 4),
    "!": (["1", "1", "1", "1", "1", "0", "1"], 0),
    "&": (["01100", "10010", "10010", "01100", "10101", "10010", "01101"], 0),
    "%": (["11001", "11010", "00010", "00100", "01000", "01011", "10011"], 0),
    "_": (["0000", "0000", "0000", "0000", "0000", "0000", "1111"], 0),
    "(": (["01", "10", "10", "10", "10", "10", "01"], 0),
    ")": (["10", "01", "01", "01", "01", "01", "10"], 0),
    "[": (["11", "10", "10", "10", "10", "10", "11"], 0),
    "]": (["11", "01", "01", "01", "01", "01", "11"], 0),
    "<": (["001", "010", "100", "100", "100", "010", "001"], 0),
    ">": (["100", "010", "001", "001", "001", "010", "100"], 0),
    "^": (["00100", "01010", "10001", "00000", "00000", "00000", "00000"], 0),
    "+": (["000", "010", "010", "111", "010", "010", "000"], 0),
    "-": (["000", "000", "000", "111", "000", "000", "000"], 0),
    "−": (["000", "000", "000", "111", "000", "000", "000"], 0),
    "–": (["0000", "0000", "0000", "1111", "0000", "0000", "0000"], 0),
    "—": (["00000", "00000", "00000", "11111", "00000", "00000", "00000"], 0),
    "×": (["0000", "0000", "1001", "0110", "0110", "1001", "0000"], 0),
    "→": (["00000", "00100", "00010", "11111", "00010", "00100", "00000"], 0),
    "✓": (["00001", "00010", "00010", "10100", "01100", "01000", "00000"], 0),
    "|": (["1", "1", "1", "1", "1", "1", "1"], 0),
    "=": (["000", "000", "111", "000", "111", "000", "000"], 0),
    "*": (["000", "101", "010", "101", "000", "000", "000"], 0),
    ";": (["00", "00", "01", "00", "00", "01", "10"], -1),
    "?": (["0110", "1001", "0001", "0010", "0010", "0000", "0010"], 0),
    ".": (["0", "0", "0", "0", "0", "0", "1"], 0),
    ",": (["00", "00", "00", "00", "00", "01", "10"], -1),
    ":": (["0", "0", "1", "0", "0", "1", "0"], 0),
    "/": (["0001", "0001", "0010", "0010", "0100", "1000", "1000"], 0),
    "•": (["00", "00", "11", "11", "00", "00", "00"], 0),
    "·": (["0", "0", "0", "1", "0", "0", "0"], 0),
    "0": (["0110", "1001", "1011", "1101", "1001", "1001", "0110"], 0),
    "1": (["010", "110", "010", "010", "010", "010", "111"], 0),
    "2": (["0110", "1001", "0001", "0010", "0100", "1000", "1111"], 0),
    "3": (["1110", "0001", "0001", "0110", "0001", "0001", "1110"], 0),
    "4": (["1001", "1001", "1001", "1111", "0001", "0001", "0001"], 0),
    "5": (["1111", "1000", "1000", "1110", "0001", "0001", "1110"], 0),
    "6": (["0111", "1000", "1000", "1110", "1001", "1001", "0110"], 0),
    "7": (["1111", "0001", "0010", "0010", "0100", "0100", "0100"], 0),
    "8": (["0110", "1001", "1001", "0110", "1001", "1001", "0110"], 0),
    "9": (["0110", "1001", "1001", "0111", "0001", "0001", "1110"], 0),
    "A": (["0110", "1001", "1001", "1111", "1001", "1001", "1001"], 0),
    "B": (["1110", "1001", "1001", "1110", "1001", "1001", "1110"], 0),
    "C": (["0111", "1000", "1000", "1000", "1000", "1000", "0111"], 0),
    "D": (["1110", "1001", "1001", "1001", "1001", "1001", "1110"], 0),
    "E": (["1111", "1000", "1000", "1110", "1000", "1000", "1111"], 0),
    "F": (["1111", "1000", "1000", "1110", "1000", "1000", "1000"], 0),
    "G": (["0111", "1000", "1000", "1011", "1001", "1001", "0110"], 0),
    "H": (["1001", "1001", "1001", "1111", "1001", "1001", "1001"], 0),
    "I": (["111", "010", "010", "010", "010", "010", "111"], 0),
    "J": (["0011", "0001", "0001", "0001", "1001", "1001", "0110"], 0),
    "K": (["1001", "1010", "1100", "1100", "1010", "1001", "1001"], 0),
    "L": (["1000", "1000", "1000", "1000", "1000", "1000", "1111"], 0),
    "M": (["10001", "11011", "10101", "10101", "10001", "10001", "10001"], 0),
    "N": (["10001", "11001", "10101", "10011", "10001", "10001", "10001"], 0),
    "O": (["0110", "1001", "1001", "1001", "1001", "1001", "0110"], 0),
    "P": (["1110", "1001", "1001", "1110", "1000", "1000", "1000"], 0),
    "Q": (["0110", "1001", "1001", "1001", "1011", "1001", "0111"], 0),
    "R": (["1110", "1001", "1001", "1110", "1010", "1001", "1001"], 0),
    "S": (["0111", "1000", "1000", "0110", "0001", "0001", "1110"], 0),
    "T": (["11111", "00100", "00100", "00100", "00100", "00100", "00100"], 0),
    "U": (["1001", "1001", "1001", "1001", "1001", "1001", "0110"], 0),
    "V": (["10001", "10001", "10001", "10001", "01010", "01010", "00100"], 0),
    "W": (["10001", "10001", "10001", "10101", "10101", "11011", "10001"], 0),
    "X": (["1001", "1001", "0110", "0110", "0110", "1001", "1001"], 0),
    "Y": (["10001", "10001", "01010", "00100", "00100", "00100", "00100"], 0),
    "Z": (["1111", "0001", "0010", "0100", "0100", "1000", "1111"], 0),
    "a": (["0000", "0000", "0110", "0001", "0111", "1001", "0111"], 0),
    "b": (["1000", "1000", "1110", "1001", "1001", "1001", "1110"], 0),
    "c": (["0000", "0000", "0111", "1000", "1000", "1000", "0111"], 0),
    "d": (["0001", "0001", "0111", "1001", "1001", "1001", "0111"], 0),
    "e": (["0000", "0000", "0110", "1001", "1111", "1000", "0111"], 0),
    "f": (["0011", "0100", "1110", "0100", "0100", "0100", "0100"], 0),
    "g": (["0000", "0000", "0111", "1001", "1001", "0111", "0001", "0110"], -1),
    "h": (["1000", "1000", "1110", "1001", "1001", "1001", "1001"], 0),
    "i": (["01", "00", "11", "01", "01", "01", "11"], 0),
    "j": (["001", "000", "011", "001", "001", "001", "101", "010"], -1),
    "k": (["1000", "1000", "1001", "1010", "1100", "1010", "1001"], 0),
    "l": (["11", "01", "01", "01", "01", "01", "11"], 0),
    "m": (["00000", "00000", "11010", "10101", "10101", "10101", "10101"], 0),
    "n": (["0000", "0000", "1110", "1001", "1001", "1001", "1001"], 0),
    "o": (["0000", "0000", "0110", "1001", "1001", "1001", "0110"], 0),
    "p": (["0000", "0000", "1110", "1001", "1001", "1110", "1000", "1000"], -1),
    "q": (["0000", "0000", "0111", "1001", "1001", "0111", "0001", "0001"], -1),
    "r": (["0000", "0000", "1011", "1100", "1000", "1000", "1000"], 0),
    "s": (["0000", "0000", "0111", "1000", "0110", "0001", "1110"], 0),
    "t": (["010", "010", "111", "010", "010", "010", "011"], 0),
    "u": (["0000", "0000", "1001", "1001", "1001", "1001", "0111"], 0),
    "v": (["0000", "0000", "1001", "1001", "1001", "0110", "0110"], 0),
    "w": (["00000", "00000", "10001", "10001", "10101", "11011", "10001"], 0),
    "x": (["0000", "0000", "1001", "1001", "0110", "1001", "1001"], 0),
    "y": (["0000", "0000", "1001", "1001", "1001", "0111", "0001", "0110"], -1),
    "z": (["0000", "0000", "1111", "0010", "0100", "1000", "1111"], 0),
}

# Acentuação PT-BR construída automaticamente combinando glifo base e diacrítico pixel art.
ACCENTS: dict[str, tuple[str, str]] = {
    "Á": ("A", "acute_up"),
    "À": ("A", "grave_up"),
    "Â": ("A", "circ_up"),
    "Ã": ("A", "tilde_up"),
    "É": ("E", "acute_up"),
    "Ê": ("E", "circ_up"),
    "Í": ("I", "acute_up"),
    "Ó": ("O", "acute_up"),
    "Ô": ("O", "circ_up"),
    "Õ": ("O", "tilde_up"),
    "Ú": ("U", "acute_up"),
    "Ç": ("C", "cedilla"),
    "á": ("a", "acute_low"),
    "à": ("a", "grave_low"),
    "â": ("a", "circ_low"),
    "ã": ("a", "tilde_low"),
    "é": ("e", "acute_low"),
    "ê": ("e", "circ_low"),
    "í": ("i", "acute_i"),
    "ó": ("o", "acute_low"),
    "ô": ("o", "circ_low"),
    "õ": ("o", "tilde_low"),
    "ú": ("u", "acute_low"),
    "ç": ("c", "cedilla"),
}


def resolve_bitmap_rects(
    ch: str,
    bitmaps: dict[str, tuple[list[str], int]],
    accents: dict[str, tuple[str, str]],
    unit: int = UNIT,
) -> tuple[list[tuple[int, int, int, int]], int]:
    """Converte um caractere bitmap em retângulos TrueType (+Y para cima) e avanço horizontal.

    Parâmetros:
    - ch: caractere único a converter.
    - bitmaps: tabela de matrizes bitmap base.
    - accents: mapa de composição de acentos PT-BR.
    - unit: tamanho de cada pixel em unidades TrueType (padrão `100` em `UPM=1000`).
    Retorno: tupla `(lista de retângulos, advanceWidth)`.
    """
    if ch in accents:
        base, kind = accents[ch]
        rows, y_off = bitmaps[base]
        rows = list(rows)
        w = len(rows[0])
        if kind == "cedilla":
            cx = max(0, w // 2 - 1)
            row1 = ("0" * (w // 2) + "1" + "0" * w)[:w]
            row2 = ("0" * cx + "11" + "0" * w)[:w]
            rows = rows + [row1, row2]
            y_off -= 2
        elif kind.endswith("_low"):
            mark = kind.split("_")[0]
            if mark == "acute":
                rows[0] = "0" * max(0, w - 2) + "10"[:w]
                rows[1] = "0" * max(0, w - 3) + "100"[:w]
            elif mark == "grave":
                rows[0] = ("10" + "0" * w)[:w]
                rows[1] = ("01" + "0" * w)[:w]
            elif mark == "circ":
                rows[0] = ("0110" if w >= 4 else "010" + "0" * w)[:w]
                rows[1] = ("1001" if w >= 4 else "101" + "0" * w)[:w]
            elif mark == "tilde":
                rows[0] = ("0101" if w >= 4 else "101" + "0" * w)[:w]
                rows[1] = ("1010" if w >= 4 else "010" + "0" * w)[:w]
        elif kind == "acute_i":
            rows = list(bitmaps["i"][0])
            rows[0] = "0" * max(0, len(rows[0]) - 2) + "1" + "0" * min(1, max(0, len(rows[0]) - 1))
            rows[1] = "0" * max(0, len(rows[1]) - 1) + "1" if len(rows[1]) == 2 else rows[1]
            if len(rows[0]) == 2:
                rows[0], rows[1] = "01", "10"
        elif kind.endswith("_up"):
            mark = kind.split("_")[0]
            # Deixa 1 linha em branco separando o acento da letra maiúscula para leitura limpa.
            pad_top = ["0" * w, "0" * w, "0" * w]
            if mark == "acute":
                pad_top = [("0" * max(0, w - 2) + "10")[:w], ("0" * max(0, w - 3) + "100")[:w], "0" * w]
            elif mark == "grave":
                pad_top = [("10" + "0" * w)[:w], ("01" + "0" * w)[:w], "0" * w]
            elif mark == "circ":
                pad_top = [("0110" if w >= 4 else "010" + "0" * w)[:w], ("1001" if w >= 4 else "101" + "0" * w)[:w], "0" * w]
            elif mark == "tilde":
                t0 = ("01010" if w >= 5 else ("0101" + "0" * w))[:w]
                t1 = ("10101" if w >= 5 else ("1010" + "0" * w))[:w]
                pad_top = [t0, t1, "0" * w]
            rows = pad_top + rows
    else:
        rows, y_off = bitmaps[ch]

    w = len(rows[0])
    total_h = len(rows)
    rects: list[tuple[int, int, int, int]] = []
    # Converte faixas contíguas de pixels '1' em retângulos horários em unidades TrueType (+Y para cima).
    for ry, row in enumerate(rows):
        y_top = (total_h - ry + y_off) * unit
        y_bot = y_top - unit
        x = 0
        while x < w:
            if row[x] == "1":
                x0 = x
                while x < w and row[x] == "1":
                    x += 1
                rects.append((x0 * unit, y_bot, x * unit, y_top))
            else:
                x += 1

    advance = (w + 1) * unit if ch != " " else 3 * unit
    return rects, advance


def get_glyph_rects(ch: str) -> tuple[list[tuple[int, int, int, int]], int]:
    """Atalho padrão para obter retângulos da fonte `TokibiPixelRPG`."""
    return resolve_bitmap_rects(ch, BITMAPS, ACCENTS, UNIT)


def encode_simple_glyph(rects: list[tuple[int, int, int, int]]) -> bytes:
    """Codifica um glifo TrueType simples a partir dos seus retângulos em grade pixel art."""
    if not rects:
        return b""
    xs = [c[0] for c in rects] + [c[2] for c in rects]
    ys = [c[1] for c in rects] + [c[3] for c in rects]
    x_min, x_max = min(xs), max(xs)
    y_min, y_max = min(ys), max(ys)
    num_contours = len(rects)

    header = struct.pack(">hhhhh", num_contours, x_min, y_min, x_max, y_max)
    end_pts = b"".join(struct.pack(">H", (i + 1) * 4 - 1) for i in range(num_contours))
    instr_len = struct.pack(">H", 0)

    points: list[tuple[int, int]] = []
    for x0, y0, x1, y1 in rects:
        # Sentido horário para contorno sólido em TrueType (+Y para cima).
        points.extend([(x0, y0), (x0, y1), (x1, y1), (x1, y0)])

    flags = bytearray()
    x_coords = bytearray()
    y_coords = bytearray()
    prev_x, prev_y = 0, 0
    for px, py in points:
        flags.append(0x01)  # on-curve, 16-bit dx e dy explícitos
        x_coords.extend(struct.pack(">h", px - prev_x))
        y_coords.extend(struct.pack(">h", py - prev_y))
        prev_x, prev_y = px, py

    raw = header + end_pts + instr_len + bytes(flags) + bytes(x_coords) + bytes(y_coords)
    # Alinha cada registro do `glyf` em múltiplos de 4 bytes.
    pad = (-len(raw)) % 4
    return raw + b"\x00" * pad


def build_cmap_format4(code_to_gid: dict[int, int]) -> bytes:
    """Gera tabela `cmap` BMP Formato 4 para suporte Unicode Windows + padrão."""
    codes = sorted(code_to_gid.keys())
    segments: list[tuple[int, int, int]] = []
    start = codes[0]
    prev = codes[0]
    prev_gid = code_to_gid[codes[0]]
    delta = (prev_gid - start) & 0xFFFF

    for c in codes[1:]:
        gid = code_to_gid[c]
        cur_delta = (gid - c) & 0xFFFF
        if c == prev + 1 and cur_delta == delta:
            prev = c
        else:
            segments.append((start, prev, delta))
            start = c
            prev = c
            delta = cur_delta
    segments.append((start, prev, delta))
    segments.append((0xFFFF, 0xFFFF, 1))

    seg_count = len(segments)
    seg_count_x2 = seg_count * 2
    search_range = 2 * (1 << (seg_count.bit_length() - 1))
    entry_selector = (search_range // 2).bit_length() - 1
    range_shift = seg_count_x2 - search_range

    end_codes = b"".join(struct.pack(">H", s[1]) for s in segments)
    reserved = struct.pack(">H", 0)
    start_codes = b"".join(struct.pack(">H", s[0]) for s in segments)
    id_deltas = b"".join(struct.pack(">H", s[2]) for s in segments)
    id_range_offsets = b"\x00\x00" * seg_count

    subtable_body = (
        struct.pack(">HHHH", seg_count_x2, search_range, entry_selector, range_shift)
        + end_codes
        + reserved
        + start_codes
        + id_deltas
        + id_range_offsets
    )
    subtable = struct.pack(">HHH", 4, 6 + len(subtable_body), 0) + subtable_body
    # 2 sub-registros apontando para a mesma subtabela: (0, 3) Unicode e (3, 1) Windows BMP.
    header = struct.pack(">HH", 0, 2)
    records = struct.pack(">HHI", 0, 3, 20) + struct.pack(">HHI", 3, 1, 20)
    return header + records + subtable


def build_name_table(family_name: str = "TokibiPixelRPG") -> bytes:
    """Gera tabela `name` UTF-16BE para identificação pelo DirectWrite/WebView2.

    Parâmetros:
    - family_name: nome da família TrueType registrada no cabeçalho `name`.
    Retorno: bytes da tabela `name` pronta para empacotamento SFNT.
    """
    entries = [
        (1, family_name),
        (2, "Regular"),
        (3, f"{family_name}-1.0"),
        (4, family_name),
        (5, "Version 1.0"),
        (6, family_name),
    ]
    strings = bytearray()
    records = bytearray()
    for name_id, text in entries:
        encoded = text.encode("utf-16-be")
        offset = len(strings)
        strings.extend(encoded)
        records.extend(struct.pack(">HHHHHH", 3, 1, 0x0409, name_id, len(encoded), offset))
    storage_offset = 6 + len(records)
    return struct.pack(">HHH", 0, len(entries), storage_offset) + bytes(records) + bytes(strings)


def calc_checksum(data: bytes) -> int:
    padded = data + b"\x00" * ((-len(data)) % 4)
    total = 0
    for i in range(0, len(padded), 4):
        total = (total + struct.unpack(">I", padded[i : i + 4])[0]) & 0xFFFFFFFF
    return total


def compile_bitmap_ttf(
    family_name: str,
    bitmaps: dict[str, tuple[list[str], int]],
    accents: dict[str, tuple[str, str]],
    out_ttf: str,
    unit: int = UNIT,
    ascender: int = 900,
    descender: int = -200,
) -> int:
    """Compila qualquer dicionário bitmap pixel art em um arquivo TrueType (`.ttf`) válido.

    Parâmetros:
    - family_name: nome da família (`@font-face font-family`) gravado nas tabelas TTF.
    - bitmaps: mapa de caracteres base para matriz `'0'/'1'` e deslocamento `y_off`.
    - accents: mapa de composição para letras acentuadas PT-BR.
    - out_ttf: caminho absoluto do arquivo `.ttf` de saída.
    - unit: escala em unidades TrueType por pixel (`100` em `UPM=1000`).
    - ascender: ascendente vertical na tabela `hhea`/`OS/2`.
    - descender: descendente vertical na tabela `hhea`/`OS/2`.
    Retorno: número total de glifos gravados no arquivo TrueType.
    """
    os.makedirs(os.path.dirname(out_ttf), exist_ok=True)
    all_chars = sorted(set(bitmaps.keys()) | set(accents.keys()))

    glyph_blobs: list[bytes] = []
    advances: list[int] = []
    lsbs: list[int] = []
    loca_offsets: list[int] = [0]

    # Glyph 0: .notdef (retângulo vazado).
    notdef_rects = [(0, 0, unit, 7 * unit), (3 * unit, 0, 4 * unit, 7 * unit), (unit, 6 * unit, 3 * unit, 7 * unit), (unit, 0, 3 * unit, unit)]
    notdef_bin = encode_simple_glyph(notdef_rects)
    glyph_blobs.append(notdef_bin)
    loca_offsets.append(len(notdef_bin))
    advances.append(5 * unit)
    lsbs.append(0)

    code_to_gid: dict[int, int] = {}
    all_x_mins, all_y_mins, all_x_maxs, all_y_maxs = [0], [0], [4 * unit], [7 * unit]
    max_points = 16
    max_contours = 4

    # Converte cada caractere do mapa em contorno TrueType discreto.
    for idx, ch in enumerate(all_chars, start=1):
        rects, adv = resolve_bitmap_rects(ch, bitmaps, accents, unit)
        blob = encode_simple_glyph(rects)
        glyph_blobs.append(blob)
        loca_offsets.append(loca_offsets[-1] + len(blob))
        advances.append(adv)
        code_to_gid[ord(ch)] = idx
        if rects:
            all_x_mins.append(min(r[0] for r in rects))
            all_y_mins.append(min(r[1] for r in rects))
            all_x_maxs.append(max(r[2] for r in rects))
            all_y_maxs.append(max(r[3] for r in rects))
            lsbs.append(min(r[0] for r in rects))
            max_points = max(max_points, len(rects) * 4)
            max_contours = max(max_contours, len(rects))
        else:
            lsbs.append(0)

    num_glyphs = len(glyph_blobs)
    glyf_tbl = b"".join(glyph_blobs)
    loca_tbl = b"".join(struct.pack(">I", off) for off in loca_offsets)
    hmtx_tbl = b"".join(struct.pack(">Hh", adv, lsb) for adv, lsb in zip(advances, lsbs))
    cmap_tbl = build_cmap_format4(code_to_gid)
    name_tbl = build_name_table(family_name)

    x_min, y_min, x_max, y_max = min(all_x_mins), min(all_y_mins), max(all_x_maxs), max(all_y_maxs)
    max_adv = max(advances)

    head_tbl = struct.pack(
        ">IIIIHHqqhhhhHHhhh",
        0x00010000, 0x00010000, 0, 0x5F0F3CF5, 0x000B, UPM, 0, 0,
        x_min, y_min, x_max, y_max, 0, 8, 2, 1, 0,
    )
    hhea_tbl = struct.pack(
        ">IhhhHhhhhhhhhhhhH",
        0x00010000, ascender, descender, unit, max_adv, x_min, max(0, max_adv - x_max), max_adv,
        1, 0, 0, 0, 0, 0, 0, 0, num_glyphs,
    )
    maxp_tbl = struct.pack(
        ">IHHHHHHHHHHHHHH",
        0x00010000, num_glyphs, max_points, max_contours, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0,
    )
    os2_tbl = struct.pack(
        ">HhHHHhhhhhhhhhhh10sIIII4sHHHhhhHHIIHHhh",
        4, 500, 400, 5, 0,
        500, 600, 0, 200, 500, 600, 0, 400, 100, 300, 100,
        b"\x02\x0b\x06\x09\x04\x02\x02\x02\x04\x04",
        0x00000003, 0, 0, 0,
        b"TKBI", 0x0040, ord(" "), max(code_to_gid.keys()),
        ascender, descender, unit, ascender, -descender, 0, 0, 0, 0, 500, 700,
    )
    post_tbl = struct.pack(">IiiHIIIII", 0x00030000, 0, -100, 100, 1, 0, 0, 0, 0)

    tables = {
        "OS/2": os2_tbl,
        "cmap": cmap_tbl,
        "glyf": glyf_tbl,
        "head": head_tbl,
        "hhea": hhea_tbl,
        "hmtx": hmtx_tbl,
        "loca": loca_tbl,
        "maxp": maxp_tbl,
        "name": name_tbl,
        "post": post_tbl,
    }

    sorted_tags = sorted(tables.keys())
    num_tables = len(sorted_tags)
    max_pow2 = 1 << (num_tables.bit_length() - 1)
    search_range = max_pow2 * 16
    entry_selector = max_pow2.bit_length() - 1
    range_shift = num_tables * 16 - search_range

    offset = 12 + num_tables * 16
    directory = bytearray()
    body = bytearray()
    head_offset = 0
    for tag in sorted_tags:
        data = tables[tag]
        if tag == "head":
            head_offset = offset
        csum = calc_checksum(data)
        directory.extend(struct.pack(">4sIII", tag.encode("ascii"), csum, offset, len(data)))
        padded = data + b"\x00" * ((-len(data)) % 4)
        body.extend(padded)
        offset += len(padded)

    sfnt_header = struct.pack(">IHHHH", 0x00010000, num_tables, search_range, entry_selector, range_shift)
    full = bytearray(sfnt_header + directory + body)
    whole_sum = calc_checksum(bytes(full))
    adj = (0xB1B0AFBA - whole_sum) & 0xFFFFFFFF
    struct.pack_into(">I", full, head_offset + 8, adj)

    with open(out_ttf, "wb") as f:
        f.write(full)
    print(f"Built {out_ttf} ({len(full)} bytes, {num_glyphs} glyphs)")
    return num_glyphs


def build_ttf() -> None:
    """Compila `tokibi-pixel-rpg.ttf` e gera preview em `previews-pixel-arts/test_pixel_font.png`."""
    compile_bitmap_ttf("TokibiPixelRPG", BITMAPS, ACCENTS, OUT_TTF, unit=UNIT)

    # Teste imediato com FreeType (Pillow) renderizando frases PT-BR reais do módulo Skills em previews-pixel-arts/.
    os.makedirs(os.path.dirname(TEST_PNG), exist_ok=True)
    im = Image.new("RGBA", (420, 110), (12, 13, 18, 255))
    d = ImageDraw.Draw(im)
    f10 = ImageFont.truetype(OUT_TTF, 10)
    f20 = ImageFont.truetype(OUT_TTF, 20)
    d.text((16, 12), "0/5 · Atenção Plena · DISPONÍVEL", fill=(245, 243, 238, 255), font=f10)
    d.text((16, 34), "Organização & Fluxo · Segurança da Informação", fill=(100, 214, 149, 255), font=f10)
    d.text((16, 62), "Atenção Plena 0/5", fill=(168, 146, 255, 255), font=f20)
    im.save(TEST_PNG, "PNG")
    print(f"Saved font preview {TEST_PNG}")


if __name__ == "__main__":
    build_ttf()
