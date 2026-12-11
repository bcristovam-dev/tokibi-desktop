#!/usr/bin/env python3
"""Converte as folhas da Succubus (arte comprada, fora do Git) no pacote que a placa ES3C35P lê.

Uso: python tools/export_succubus_board.py [PASTA_DAS_FOLHAS] [SAIDA.tkpet]

Padrões:
  PASTA_DAS_FOLHAS = apps/windows/frontend/public/pets/succubus
  SAIDA            = firmware/tokibi-gadgets-es3c35p/pet_pack/succubus.tkpet   (ignorado pelo Git)

Formato TKPET1 (little-endian), lido por firmware/.../main/pet_pack.cpp:
  cabeçalho : "TKPET1\\0\\0", u16 formas (9), u16 linhas (36), u16 colunas (8), u16 reservado
  tabela    : u32 deslocamento do bloco de cada forma
  bloco     : 256 x u16 paleta RGB565 (índice 0 = transparente)
              linhas x colunas x 8 bytes {u32 deslocamento dos pixels, u8 w, u8 h, i8 ox, i8 oy}
              (ox, oy = canto do retângulo útil em relação aos pés da célula; w = 0 = quadro vazio)
  pixels    : w*h bytes de índices de paleta, logo depois dos blocos
"""
import struct
import sys
from pathlib import Path

from PIL import Image

CELL_W, CELL_H, FEET_X, FEET_Y, COLS = 156, 72, 78, 71, 8
# Formas na ordem dos níveis; depois as versões "Sem sutiã" das quatro formas diabas (sheet-<forma>-sem.png).
# Índices na placa: 0 humana, 1 a 4 coberta, 5 a 8 sem sutiã (a humana só tem uma versão).
FORMS = ["humana", "palida", "padrao", "roxa", "vermelha", "palida-sem", "padrao-sem", "roxa-sem", "vermelha-sem"]
# Linhas da folha de demônio usadas na placa e a linha equivalente na folha humana (None = só existe na forma diaba).
# Mesma ordem do catálogo do app (deck-pet.ts, CATALOGO) e de CATALOG em pet_core.cpp. As cenas 29 a 34 não entram.
ROWS = [  # (linha demônio, linha humana, nome)
    (0, 0, "parado"), (1, 1, "parado_mao"), (9, 8, "vem_ca"),
    (5, 4, "andar"), (6, 5, "correr"), (7, 6, "andar_tras"), (8, 7, "andar_prov"), (17, 16, "andar_chic"), (18, 17, "correr_chic"),
    (2, 2, "pular"), (3, None, "asas"), (4, 3, "queda"), (23, None, "voar_chic"),
    (14, 13, "chicote_par"), (15, 14, "chicote_a"), (16, 15, "chicote_b"), (24, None, "ataque_voo_a"), (25, None, "ataque_voo_b"),
    (26, 22, "chute_a"), (27, 23, "chute_b"),
    (10, 9, "desmaio_a"), (11, 10, "desmaio_b"), (12, 11, "queimar_a"), (13, 12, "queimar_b"),
    (19, 18, "recuo"), (20, 19, "levantar"), (21, 20, "queda_final"), (22, 21, "dano"), (28, 24, "no_chao"),
    (35, None, "virar_demonio_a"), (36, None, "virar_demonio_b"), (37, None, "virar_humana_a"), (38, None, "virar_humana_b"),
    (32, None, "cena_d"), (33, None, "cena_e"), (34, None, "cena_f"),
]


def quantize(frames):
    """Uma paleta de 255 cores por forma (índice 0 reservado à transparência)."""
    px = [p for f in frames for p in f.getdata() if p[3] >= 128]
    probe = Image.new("RGB", (len(px), 1))
    probe.putdata([p[:3] for p in px])
    q = probe.quantize(colors=255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = q.getpalette()[: 255 * 3]
    return [tuple(pal[i * 3 : i * 3 + 3]) for i in range(len(pal) // 3)]


def rgb565(c):
    return ((c[0] >> 3) << 11) | ((c[1] >> 2) << 5) | (c[2] >> 3)


def main():
    root = Path(__file__).resolve().parents[1]
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "apps/windows/frontend/public/pets/succubus"
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else root / "firmware/tokibi-gadgets-es3c35p/pet_pack/succubus.tkpet"
    out.parent.mkdir(parents=True, exist_ok=True)
    blocks = []
    for form in FORMS:
        path = src / f"sheet-{form}.png"
        if not path.exists():
            print(f"aviso: {path.name} nao encontrada; usando a versao coberta no lugar")
            path = src / f"sheet-{form.replace('-sem', '')}.png"
        sheet = Image.open(path).convert("RGBA")
        human = form == "humana"
        cells = []
        for demon_row, human_row, _ in ROWS:
            r = human_row if human else demon_row
            for c in range(COLS):
                if r is None:
                    cells.append(Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0)))
                else:
                    cells.append(sheet.crop((c * CELL_W, r * CELL_H, (c + 1) * CELL_W, (r + 1) * CELL_H)))
        pal = quantize(cells)
        lut = {}
        pal565 = [0] + [rgb565(c) for c in pal] + [0] * (255 - len(pal))
        # Cores iguais em RGB565 viram a mesma entrada; a busca usa o RGB quantizado mais próximo.
        index_of = {c: i + 1 for i, c in enumerate(pal)}

        def nearest(rgb):
            hit = lut.get(rgb)
            if hit is None:
                hit = index_of.get(rgb)
                if hit is None:
                    hit = 1 + min(range(len(pal)), key=lambda k: sum((a - b) ** 2 for a, b in zip(rgb, pal[k])))
                lut[rgb] = hit
            return hit

        entries, pixels = [], bytearray()
        for cell in cells:
            alpha = cell.getchannel("A").point(lambda a: 255 if a >= 128 else 0)
            box = alpha.getbbox()
            if not box:
                entries.append((0, 0, 0, 0, 0))
                continue
            x0, y0, x1, y1 = box
            data = bytearray()
            for y in range(y0, y1):
                for x in range(x0, x1):
                    p = cell.getpixel((x, y))
                    data.append(nearest(p[:3]) if p[3] >= 128 else 0)
            entries.append((len(pixels), x1 - x0, y1 - y0, x0 - FEET_X, y0 - FEET_Y))
            pixels += data
        blocks.append((pal565, entries, bytes(pixels)))
    head = 16 + 4 * len(FORMS)
    body, offsets, pos = bytearray(), [], head
    for pal565, entries, pixels in blocks:
        table_size = 512 + len(entries) * 8
        base = pos + table_size
        b = bytearray(struct.pack("<256H", *pal565))
        for off, w, h, ox, oy in entries:
            b += struct.pack("<IBBbb", base + off, w, h, ox, oy)
        b += pixels
        b += b"\0" * (-len(b) % 4)  # blocos alinhados a 4 bytes
        offsets.append(pos)
        body += b
        pos += len(b)
    blob = b"TKPET1\0\0" + struct.pack("<HHHH", len(FORMS), len(ROWS), COLS, 0) + struct.pack(f"<{len(FORMS)}I", *offsets) + body
    out.write_bytes(blob)
    print(f"{out}  {len(blob) / 1024:.0f} KB  ({len(FORMS)} formas, {len(ROWS)} linhas x {COLS} quadros)")


if __name__ == "__main__":
    main()
