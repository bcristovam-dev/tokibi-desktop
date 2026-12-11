#!/usr/bin/env python3
"""Gera os ícones e as comidas da tela do pet da placa (arte própria do Tokibi, mesma da aba ESP32 Deck do app).

Uso: python tools/export_pet_ui_board.py [SAIDA.bin]
Saída: firmware/tokibi-gadgets-es3c35p/main/deck_assets/pet_ui.bin
  "TKPUI1\\0\\0" + 6 ícones 32x32 RGBA (enseada, comer, brincar, dormir, acoes, evolucao)
                 + 6 comidas x 6 quadros (inteira e 5 mordidas) 16x16 RGBA
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

SS = 8                      # supersampling dos ícones
GL, EM = (243, 213, 138), (53, 208, 127)
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "firmware/tokibi-gadgets-es3c35p/main/deck_assets/pet_ui.bin"


def quad(p0, p1, p2, n=16):
    return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
             (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]) for t in [i / n for i in range(n + 1)]]


def icon(kind, k=0.78):
    """Ícone 32x32 com centro em (16,16); `k` é a escala usada na barra de botões (0,78 do desenho original)."""
    im = Image.new("RGBA", (32 * SS, 32 * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    S = SS * k

    def P(pts):
        return [(16 * SS + x * S, 16 * SS + y * S) for x, y in pts]

    if kind == "enseada":
        d.polygon(P([(-12, 2), (12, 2)] + quad((12, 2), (0, 16), (-12, 2))), fill=GL)
        d.polygon(P(quad((0, -11), (7, -3), (0, 0)) + quad((0, 0), (-7, -3), (0, -11))), fill=EM)
    elif kind == "brincar":
        pts = quad((0, -11), (10, 1), (6, 8)) + quad((6, 8), (0, 13), (-6, 8)) + quad((-6, 8), (-10, 1), (0, -11))
        d.polygon(P(pts), fill=(224, 52, 90))
        d.rectangle(P([(-2, 1), (2, 7)])[0] + P([(-2, 1), (2, 7)])[1], fill=(255, 217, 176))
    elif kind == "dormir":
        d.ellipse(P([(-9, -9), (9, 9)])[0] + P([(-9, -9), (9, 9)])[1], fill=GL)
        d.ellipse(P([(-4, -11), (14, 7)])[0] + P([(-4, -11), (14, 7)])[1], fill=(0, 0, 0, 0))
    elif kind == "acoes":
        pts = (quad((0, -12), (2, -2), (12, 0)) + quad((12, 0), (2, 2), (0, 12)) + quad((0, 12), (-2, 2), (-12, 0)) +
               quad((-12, 0), (-2, -2), (0, -12)))
        d.polygon(P(pts), fill=GL)
        for (x, y) in [(7, -11), (-10, 8)]:
            d.rectangle(P([(x, y), (x + 3, y + 3)])[0] + P([(x, y), (x + 3, y + 3)])[1], fill=EM)
    elif kind == "evolucao":
        r = 12
        d.polygon(P([(0, -r), (r * .75, 0), (0, r), (-r * .75, 0)]), fill=EM, outline=GL, width=int(1.5 * S))
        d.rectangle(P([(-1, -r * .5), (1, -r * .05)])[0] + P([(-1, -r * .5), (1, -r * .05)])[1], fill=(216, 255, 208))
    return im.resize((32, 32), Image.LANCZOS)


def food_frames():
    """Porte direto da arte em pixels das comidas da prévia v14 (16x16; as mordidas apagam círculos)."""
    def mk():
        return Image.new("RGBA", (16, 16), (0, 0, 0, 0))

    def hexc(h):
        h = h.lstrip("#")
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)

    def px(im, col, x, y, w=1, h=1):
        for j in range(h):
            for i in range(w):
                if 0 <= x + i < 16 and 0 <= y + j < 16:
                    im.putpixel((x + i, y + j), hexc(col))

    def ell(im, cx, cy, rx, ry, col):
        for y in range(-ry, ry + 1):
            for x in range(-rx, rx + 1):
                if x * x / (rx * rx + .5) + y * y / (ry * ry + .5) <= 1:
                    px(im, col, cx + x, cy + y)

    items = []
    f = mk(); ell(f, 8, 9, 6, 5, '#2b1b24'); ell(f, 8, 9, 5, 4, '#7a1424'); ell(f, 7, 8, 4, 3, '#b4263a')
    px(f, '#e8566a', 5, 7, 2, 1); px(f, '#e8566a', 5, 8); px(f, '#2b1b24', 8, 3, 1, 2); px(f, '#3f7a3a', 9, 3, 3, 1); px(f, '#5aa04f', 10, 2, 2, 1); items.append(f)
    f = mk(); px(f, '#3f7a3a', 8, 2, 1, 5); px(f, '#3f7a3a', 9, 2, 1, 1); px(f, '#3f7a3a', 4, 4, 1, 3); px(f, '#3f7a3a', 5, 3); px(f, '#3f7a3a', 6, 2, 2, 1)
    ell(f, 5, 10, 3, 3, '#2b1b24'); ell(f, 5, 10, 2, 2, '#c4223e'); px(f, '#ff8a9a', 4, 9); ell(f, 11, 11, 3, 3, '#2b1b24'); ell(f, 11, 11, 2, 2, '#b4263a'); px(f, '#ff8a9a', 10, 10); items.append(f)
    f = mk(); px(f, '#2b1b24', 6, 1, 4, 1); px(f, '#8a5a2a', 7, 2, 2, 1); px(f, '#2b1b24', 6, 3, 4, 3); px(f, '#cbb8ff', 7, 3, 2, 3)
    ell(f, 8, 10, 5, 4, '#2b1b24'); ell(f, 8, 10, 4, 3, '#6a3fb8'); px(f, '#8b5cd6', 5, 9, 6, 2); px(f, '#c8a8ff', 6, 8, 2, 1); px(f, '#c8a8ff', 5, 10); items.append(f)
    f = mk(); px(f, '#2b1b24', 2, 2, 12, 1)
    for y in range(4): px(f, '#2b1b24', 2 + y, 3 + y, 12 - y * 2, 1)
    px(f, '#d9a441', 3, 3, 10, 1); px(f, '#b4263a', 4, 4, 8, 2); px(f, '#e8566a', 5, 4, 2, 1); px(f, '#d9a441', 4, 6, 8, 1); px(f, '#2b1b24', 7, 7, 2, 4)
    px(f, '#d9a441', 7, 7, 2, 4); px(f, '#2b1b24', 4, 11, 8, 1); px(f, '#d9a441', 5, 11, 6, 2); px(f, '#2b1b24', 4, 13, 8, 1); items.append(f)
    f = mk()
    for y in range(9):
        px(f, '#2b1b24', 1, 5 + y, 14 - int(y * .2), 1)
    px(f, '#2b1b24', 1, 4, 14, 1); px(f, '#f1e3c4', 2, 5, 12, 2); px(f, '#b4263a', 2, 7, 12, 2); px(f, '#f1e3c4', 2, 9, 12, 1); px(f, '#8a1b2e', 2, 10, 12, 2); px(f, '#5a3a2a', 2, 12, 12, 1)
    px(f, '#fff6e0', 3, 5, 3, 1); ell(f, 8, 3, 2, 2, '#2b1b24'); ell(f, 8, 3, 1, 1, '#e0345a'); px(f, '#ffb0bb', 8, 3); items.append(f)
    f = mk()
    M = ['..###..###....', '.#hhR##RRR#...', '#hhRRRRRRRR#..', '#hRRRRRRRRRR#.', '#RRRRRRRRRRR#.', '.#RRRRRRRRR#..', '..#RRRRRRR#...', '...#RRRRR#....', '....#RRR#.....', '.....#R#......', '......#.......']
    for j, row in enumerate(M):
        for i, ch in enumerate(row):
            if ch != '.':
                px(f, '#2b1b24' if ch == '#' else '#ff8a9a' if ch == 'h' else '#c4223e', 1 + i, 2 + j)
    items.append(f)
    bites = [(2, 6, 3), (3, 11, 3), (6, 8, 4), (9, 6, 5), (12, 10, 8)]
    out = []
    for it in items:
        for k in range(6):
            t = it.copy()
            for (cx, cy, rr) in bites[:k]:
                for Y in range(16):
                    for X in range(16):
                        if (X - cx) ** 2 + (Y - cy) ** 2 <= rr * rr:
                            t.putpixel((X, Y), (0, 0, 0, 0))
            out.append(t)
    return out


def main():
    blob = bytearray(b"TKPUI1\0\0")
    icons = [icon(n) for n in ("enseada", "comer", "brincar", "dormir", "acoes", "evolucao")]
    foods = food_frames()
    apple = Image.new("RGBA", (32, 32), (0, 0, 0, 0))      # "comer": a maçã negra inteira a 25 px (32 x 0,78)
    apple.alpha_composite(foods[0].resize((25, 25), Image.NEAREST), (3, 3))
    icons[1] = apple
    for im in icons + foods:
        blob += im.tobytes()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(blob)
    print(OUT, len(blob))
    sheet = Image.new("RGBA", (32 * 6 + 16 * 36, 32), (20, 20, 20, 255))
    for i, im in enumerate(icons): sheet.alpha_composite(im, (i * 32, 0))
    for i, im in enumerate(foods): sheet.alpha_composite(im, (192 + i * 16, 8))
    sheet.save("/tmp/pet_ui_preview.png")


if __name__ == "__main__":
    main()
