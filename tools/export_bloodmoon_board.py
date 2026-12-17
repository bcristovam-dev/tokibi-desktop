#!/usr/bin/env python3
"""Converte os efeitos do Bloodmoon (arte comprada, fora do Git) no pacote TKFX1 que a placa ES3C35P lê.

Uso: python tools/export_bloodmoon_board.py [PASTA_DOS_EFEITOS] [SAIDA.tkfx] [--store]

Padrões:
  PASTA_DOS_EFEITOS = apps/windows/frontend/public/pets/succubus/bloodmoon   (gerada por tools/pets/export_bloodmoon_taskbar_fx.py)
  SAIDA             = firmware/tokibi-gadgets-es3c35p/pet_pack/bloodmoon.tkfx (ignorado pelo Git)
  --store           não comprime (só para o teste no PC, que não tem o inflate da placa)

A placa grava este arquivo na partição "pet" a partir de 0x500000 (tools/flash_pet_pack.ps1).

Formato TKFX1 (little-endian), lido por FxPack em firmware/.../main/pet_core.cpp:
  cabeçalho : "TKFX1\\0\\0\\0", u16 efeitos, u16 reservado
  diretório : por efeito 48 bytes {char nome[28], u32 deslocamento, u32 tamanho gravado, u32 tamanho bruto, u32 duração total (ms),
              u8 quadros, u8 repete, u8[2] reservado}
  dados     : cada efeito é um bloco zlib (ou bruto com --store, quando gravado == bruto) que, aberto, contém:
              u16 ms[quadros]
              3 paletas de 256 x u16 RGB565 (embaixo, em cima, brilho; índice 0 = transparente)
              3 x quadros x 8 bytes {u32 deslocamento dos pixels no bloco (0 = vazio), u8 w, u8 h, i8 ox, i8 oy}
              pixels: w*h índices de paleta por quadro
  Camadas: embaixo = ground+behind (desenhada antes dela), em cima = front, brilho = glow (premultiplicado, soma luz).
  ox, oy = canto do retângulo em relação aos pés do efeito.
"""
import json
import struct
import sys
import zlib
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ROWS = ["ground", "behind", "front", "glow"]


def rgb565(r: int, g: int, b: int) -> int:
    return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)


def over(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """RGBA `b` sobre `a` (floats 0..255)."""
    ab = b[..., 3:4] / 255.0
    aa = a[..., 3:4] / 255.0
    ao = ab + aa * (1 - ab)
    rgb = (b[..., :3] * ab + a[..., :3] * aa * (1 - ab)) / np.maximum(ao, 1e-6)
    return np.concatenate([rgb, ao * 255], -1)


def quantize(rgb: np.ndarray, mask: np.ndarray):
    """Paleta de 255 cores para os pixels marcados; devolve (imagem de paleta, lista de 255 RGB)."""
    px = rgb[mask].astype("uint8")
    img = Image.fromarray(px.reshape(1, -1, 3), "RGB")
    q = img.quantize(colors=255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    flat = q.getpalette()[: 255 * 3]
    flat += [0] * (255 * 3 - len(flat))
    pal = [tuple(flat[i * 3 : i * 3 + 3]) for i in range(255)]
    pimg = Image.new("P", (1, 1))
    pimg.putpalette(flat + [0] * (768 - len(flat)))
    return pimg, pal


def encode_effect(entry: dict, atlas: np.ndarray) -> bytes:
    n, cw, ch = entry["n"], entry["cw"], entry["ch"]
    fx, fy = entry["feet"]
    rows = {r: atlas[i * ch : (i + 1) * ch] for i, r in enumerate(ROWS)}
    under = over(rows["ground"], rows["behind"])
    layers = [("under", under), ("over", rows["front"]), ("glow", rows["glow"])]
    pals, tables, pixels = [], [], bytearray()
    ms = [int(v) for v in entry["ms"]]
    # Posição dos pixels: depois de ms, 3 paletas e 3 tabelas.
    head = 2 * n + 3 * 512 + 3 * n * 8
    for name, layer in layers:
        if name == "glow":
            rgb = layer[..., :3] * (layer[..., 3:4] / 255.0)
            mask = (layer[..., 3] > 8) & (rgb.max(-1) > 6)
        else:
            rgb = layer[..., :3]
            mask = layer[..., 3] >= 110
        table = []
        if mask.sum() == 0:
            pals.append([0] * 256)
            tables.append([(0, 0, 0, 0, 0)] * n)
            continue
        pimg, pal = quantize(rgb, mask)
        pals.append([0] + [rgb565(*c) for c in pal])
        for f in range(n):
            mk = mask[:, f * cw : (f + 1) * cw]
            ys, xs = np.where(mk)
            if len(ys) == 0:
                table.append((0, 0, 0, 0, 0))
                continue
            y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            sub = rgb[:, f * cw : (f + 1) * cw][y0:y1, x0:x1].astype("uint8")
            idx = np.array(Image.fromarray(sub, "RGB").quantize(palette=pimg, dither=Image.Dither.NONE)).astype("uint8") + 1
            idx[~mk[y0:y1, x0:x1]] = 0
            table.append((head + len(pixels), int(x1 - x0), int(y1 - y0), int(x0 - fx), int(y0 - fy)))
            pixels += idx.tobytes()
        tables.append(table)
    out = bytearray()
    for v in ms:
        out += struct.pack("<H", v)
    for pal in pals:
        for c in pal:
            out += struct.pack("<H", c)
    for table in tables:
        for off, w, h, ox, oy in table:
            if not -128 <= ox <= 127 or not -128 <= oy <= 127 or w > 255 or h > 255:
                raise SystemExit(f"quadro fora dos limites em {entry['file']}: {ox},{oy},{w}x{h}")
            out += struct.pack("<IBBbb", off, w, h, ox, oy)
    assert len(out) == head
    return bytes(out + pixels)


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    store = "--store" in sys.argv
    src = Path(args[0]) if args else ROOT / "apps/windows/frontend/public/pets/succubus/bloodmoon"
    dst = Path(args[1]) if len(args) > 1 else ROOT / "firmware/tokibi-gadgets-es3c35p/pet_pack/bloodmoon.tkfx"
    manifest = json.loads((src / "manifest.json").read_text(encoding="utf-8"))
    names = list(manifest)
    blobs = []
    for name in names:
        entry = manifest[name]
        atlas = np.array(Image.open(src / entry["file"]).convert("RGBA")).astype(np.float64)
        raw = encode_effect(entry, atlas)
        packed = raw if store else zlib.compress(raw, 9)
        blobs.append((name, entry, raw, packed))
        print(f"{name:28s} bruto {len(raw):8d}  gravado {len(packed):7d}")
    base = 12 + 48 * len(names)
    out = bytearray(b"TKFX1\0\0\0" + struct.pack("<HH", len(names), 0))
    pos = base
    for name, entry, raw, packed in blobs:
        nm = name.encode("ascii")[:27]
        out += nm + b"\0" * (28 - len(nm))
        out += struct.pack("<IIII", pos, len(packed), len(raw), sum(int(v) for v in entry["ms"]))
        out += struct.pack("<BBBB", entry["n"], 1 if entry["loop"] else 0, 0, 0)
        pos += len(packed)
    for _, _, _, packed in blobs:
        out += packed
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(bytes(out))
    print(f"{len(names)} efeitos, {len(out)} bytes -> {dst}")
    if len(out) > 1024 * 1024:
        raise SystemExit("o pacote passou de 1 MiB (o espaço entre 0x500000 e o fim do mapeamento da placa)")


if __name__ == "__main__":
    main()
