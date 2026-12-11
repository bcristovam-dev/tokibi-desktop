#!/usr/bin/env python3
"""Prepara os retratos da Succubus (pack GandalfHardcore, arte comprada: fica FORA do Git).

Entrada: assets/portraits/Succubus Portrait 64x64..64x67.png (cópias dos originais do pack;
a pasta tem `.gitignore` próprio no projeto). Outra pasta pode ser passada como argumento.

Saídas (todas ignoradas pelo Git):
  apps/windows/frontend/public/pets/portraits/portrait-<forma>.png   (64x64, para o app)
  firmware/tokibi-gadgets-es3c35p/main/pet_portraits.inc             (4 x 64x64, para a placa)

Uso: python tools/gen_portraits.py [pasta_dos_retratos]
"""
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "assets", "portraits")
OUT_PNG = os.path.join(ROOT, "apps", "windows", "frontend", "public", "pets", "portraits")
INC = os.path.join(ROOT, "firmware", "tokibi-gadgets-es3c35p", "main", "pet_portraits.inc")

# Ordem = índice usado pelo motor: 0 humana, 1 diaba (base; serve para Pálida e Morena), 2 roxa, 3 vermelha.
FORMS = [("humana", 67), ("diaba", 64), ("roxa", 66), ("vermelha", 65)]

imgs = []
for name, n in FORMS:
    p = os.path.join(SRC, f"Succubus Portrait 64x{n}.png")
    if not os.path.isfile(p):
        sys.exit(f"Não achei {p}\nCopie os retratos do pack para assets/portraits/ (ver README do firmware).")
    im = Image.open(p).convert("RGBA")
    if im.size != (64, 64):
        sys.exit(f"{p}: esperado 64x64, veio {im.size}")
    imgs.append((name, im))

os.makedirs(OUT_PNG, exist_ok=True)
for name, im in imgs:
    im.save(os.path.join(OUT_PNG, f"portrait-{name}.png"))

lines = ["// Gerado por tools/gen_portraits.py a partir do pack GandalfHardcore (arte comprada: NÃO vai ao Git).",
         "// 64x64 por retrato; 0 = transparente, senão 0xFF000000 | RGB. Ordem: humana, diaba, roxa, vermelha.",
         f"constexpr int kPortraitCount = {len(imgs)};",
         "constexpr uint32_t kPortraits[kPortraitCount][4096] = {"]
for _, im in imgs:
    px = []
    for (r, g, b, a) in im.get_flattened_data():
        px.append("0" if a < 128 else f"0x{0xFF000000 | (r << 16) | (g << 8) | b:08X}")
    lines.append("    {" + ",".join(px) + "},")
lines.append("};")
with open(INC, "w", encoding="utf-8", newline="\n") as f:
    f.write("\n".join(lines) + "\n")
print("ok:", OUT_PNG, INC)
