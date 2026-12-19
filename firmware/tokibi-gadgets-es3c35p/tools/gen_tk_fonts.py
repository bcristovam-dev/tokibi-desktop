#!/usr/bin/env python3
"""Gera main/tk_fonts.c: fontes Montserrat com acentos (Latin-1) no formato do LVGL 8.

Uso: python tools/gen_tk_fonts.py <Montserrat-Medium.ttf> <Montserrat-variavel.ttf>
Precisa do Pillow. A primeira fonte vem em managed_components/lvgl__lvgl/scripts/built_in_font;
a segunda (pesos variáveis, para os números grandes) é a Montserrat[wght].ttf do Google Fonts.
Montserrat é distribuída sob a SIL Open Font License 1.1.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

TEXT_RANGES = [(0x20, 0x7E), (0xA0, 0xFF), (0x2022, 0x2022)]
NUMBER_CHARS = " %+,-./0123456789:C°"


def ranges_of(chars):
    """Agrupa os códigos em faixas contínuas."""
    out = []
    for code in sorted({ord(c) for c in chars}):
        if out and code == out[-1][1] + 1:
            out[-1][1] = code
        else:
            out.append([code, code])
    return [tuple(r) for r in out]


def pack4(mask):
    """Empacota a máscara em 4 bits por pixel, sem alinhar as linhas (formato PLAIN do LVGL)."""
    data = bytearray()
    pending = None
    for value in mask.getdata():
        nibble = (value + 8) // 17
        if pending is None:
            pending = nibble
        else:
            data.append((pending << 4) | nibble)
            pending = None
    if pending is not None:
        data.append(pending << 4)
    return data


def build(name, font, ranges):
    bitmap = bytearray()
    glyphs = [(0, 0, 0, 0, 0, 0)]
    ascent = descent = 0
    # Um glifo por código, na ordem das faixas.
    for start, end in ranges:
        for code in range(start, end + 1):
            char = chr(code)
            x0, y0, x1, y1 = font.getbbox(char, anchor="ls")
            width, height = max(0, x1 - x0), max(0, y1 - y0)
            advance = round(font.getlength(char) * 16)
            index = len(bitmap)
            if width and height:
                mask = Image.new("L", (width, height), 0)
                ImageDraw.Draw(mask).text((-x0, -y0), char, font=font, fill=255, anchor="ls")
                bitmap += pack4(mask)
                ascent, descent = max(ascent, -y0), max(descent, y1)
            glyphs.append((index, advance, width, height, x0 if width else 0, -y1 if height else 0))
    lines = [f"static const uint8_t {name}_bitmap[] = {{"]
    for i in range(0, len(bitmap), 24):
        lines.append("    " + "".join(f"0x{b:02x}," for b in bitmap[i:i + 24]))
    lines.append("};")
    lines.append(f"static const lv_font_fmt_txt_glyph_dsc_t {name}_glyphs[] = {{")
    for index, advance, width, height, ox, oy in glyphs:
        lines.append(
            f"    {{.bitmap_index = {index}, .adv_w = {advance}, .box_w = {width}, "
            f".box_h = {height}, .ofs_x = {ox}, .ofs_y = {oy}}},"
        )
    lines.append("};")
    lines.append(f"static const lv_font_fmt_txt_cmap_t {name}_cmaps[] = {{")
    glyph_id = 1
    for start, end in ranges:
        length = end - start + 1
        lines.append(
            f"    {{.range_start = {start}, .range_length = {length}, .glyph_id_start = {glyph_id}, "
            ".unicode_list = NULL, .glyph_id_ofs_list = NULL, .list_length = 0, "
            ".type = LV_FONT_FMT_TXT_CMAP_FORMAT0_TINY},"
        )
        glyph_id += length
    lines.append("};")
    lines.append(f"""static const lv_font_fmt_txt_dsc_t {name}_dsc = {{
    .glyph_bitmap = {name}_bitmap,
    .glyph_dsc = {name}_glyphs,
    .cmaps = {name}_cmaps,
    .kern_dsc = NULL,
    .kern_scale = 0,
    .cmap_num = {len(ranges)},
    .bpp = 4,
    .kern_classes = 0,
    .bitmap_format = 0,
}};
const lv_font_t {name} = {{
    .get_glyph_dsc = lv_font_get_glyph_dsc_fmt_txt,
    .get_glyph_bitmap = lv_font_get_bitmap_fmt_txt,
    .line_height = {ascent + descent},
    .base_line = {descent},
    .dsc = &{name}_dsc,
}};
""")
    return "\n".join(lines), len(bitmap)


def main():
    medium, variable = sys.argv[1], sys.argv[2]
    parts, total = [], 0
    for size in (12, 14, 18, 24):
        code, used = build(f"tk_font_{size}", ImageFont.truetype(medium, size), TEXT_RANGES)
        parts.append(code)
        total += used
    for size in (28, 44, 68):
        font = ImageFont.truetype(variable, size)
        font.set_variation_by_name("SemiBold")
        code, used = build(f"tk_num_{size}", font, ranges_of(NUMBER_CHARS))
        parts.append(code)
        total += used
    header = (
        "// Gerado por tools/gen_tk_fonts.py. Não edite à mão.\n"
        "// Montserrat (SIL Open Font License 1.1), 4 bpp, com os acentos do português.\n"
        '#include "tk_fonts.h"\n\n'
    )
    target = Path(__file__).resolve().parent.parent / "main" / "tk_fonts.c"
    target.write_text(header + "\n".join(parts), encoding="utf-8", newline="\n")
    print(f"{target}: {total} bytes de glifos")


if __name__ == "__main__":
    main()
