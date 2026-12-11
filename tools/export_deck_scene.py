#!/usr/bin/env python3
"""Converte as cenas da Enseada (PNG 296x180) em imagens indexadas 480x320 para a placa ES3C35P.

Saída: firmware/tokibi-gadgets-es3c35p/main/deck_assets/deck_scene_{dusk,night}.bin
Formato (LVGL 8, LV_IMG_CF_INDEXED_8BIT): 256 entradas BGRA (1024 bytes) seguidas de 480x320 índices.
A escala é a de "cover" da prévia: 296x180 vai a 526x320 por vizinho mais próximo e corta o centro.
Requer Pillow. Uso: python tools/export_deck_scene.py
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DIR = ROOT / "firmware" / "tokibi-gadgets-es3c35p" / "main" / "deck_assets"
JOBS = {"enseada_entardecer.png": "deck_scene_dusk.bin", "enseada_luar.png": "deck_scene_night.bin"}
W, H = 480, 320


def convert(src: Path, dst: Path) -> None:
    img = Image.open(src).convert("RGB")
    scale = max(W / img.width, H / img.height)
    big = img.resize((round(img.width * scale), round(img.height * scale)), Image.NEAREST)
    left = (big.width - W) // 2
    top = (big.height - H) // 2
    big = big.crop((left, top, left + W, top + H))
    pal_img = big.quantize(colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    raw_pal = pal_img.getpalette()[: 64 * 3]
    palette = bytearray()
    for i in range(256):
        if i * 3 + 2 < len(raw_pal):
            r, g, b = raw_pal[i * 3 : i * 3 + 3]
        else:
            r = g = b = 0
        palette += bytes((b, g, r, 255))
    dst.write_bytes(bytes(palette) + bytes(pal_img.tobytes()))
    print(f"{dst.name}: {len(palette) + W * H} bytes")


for name, out in JOBS.items():
    convert(DIR / "src" / name, DIR / out)
