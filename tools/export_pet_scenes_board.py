#!/usr/bin/env python3
"""Converte os cenários do pet (arte própria do Tokibi, 160x107) em RGB565 little-endian para a placa.

Uso: python tools/export_pet_scenes_board.py
Entrada : apps/windows/frontend/public/deck/pet-lago-{0,1,2}.png  (luar, entardecer, alvorada)
Saída   : firmware/tokibi-gadgets-es3c35p/main/deck_assets/pet_lago_{0,1,2}.rgb565  (34 240 bytes cada)
"""
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parents[1]
src = root / "apps/windows/frontend/public/deck"
dst = root / "firmware/tokibi-gadgets-es3c35p/main/deck_assets"
dst.mkdir(parents=True, exist_ok=True)
for k in range(3):
    im = Image.open(src / f"pet-lago-{k}.png").convert("RGB")
    assert im.size == (160, 107), im.size
    out = bytearray()
    for r, g, b in im.getdata():
        out += (((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)).to_bytes(2, "little")
    (dst / f"pet_lago_{k}.rgb565").write_bytes(out)
    print(dst / f"pet_lago_{k}.rgb565", len(out))
