#!/usr/bin/env python3
"""Prepara o Imp (mascote da Succubus; pack GandalfHardcore Hell Asset Pack, arte comprada: fica FORA do Git).

Entrada: assets/imp/Imp.png (cópia do original, folha 640x320 com quadros de 64x64). Outra pasta/arquivo pode ser passado.
Saídas (ignoradas pelo Git):
  apps/windows/frontend/public/pets/imp.png                (3 tiras empilhadas: voo 10 quadros, zombar 5, alerta 5)
  firmware/tokibi-gadgets-es3c35p/main/pet_imp.inc          (mesmos quadros em índices de cor, para a placa)

Uso: python tools/gen_imp.py [Imp.png]
"""
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "assets", "imp", "Imp.png")
PNG = os.path.join(ROOT, "apps", "windows", "frontend", "public", "pets", "imp.png")
INC = os.path.join(ROOT, "firmware", "tokibi-gadgets-es3c35p", "main", "pet_imp.inc")

# (nome, linha da folha, quadros, caixa recortada x0,y0,x1,y1 dentro do quadro de 64x64)
STRIPS = [("Hover", 0, 10, (15, 40, 51, 64)),    # paira batendo as asas
          ("Taunt", 1, 5, (15, 40, 51, 64)),     # zomba / comemora (braços abertos)
          ("Alert", 3, 5, (15, 21, 54, 52))]     # asas abertas: aviso

if not os.path.isfile(SRC):
    sys.exit(f"Não achei {SRC}\nCopie o Imp.png do Hell Asset Pack para assets/imp/ (ver README do firmware).")
sheet = Image.open(SRC).convert("RGBA")
if sheet.size != (640, 320):
    sys.exit(f"{SRC}: esperado 640x320, veio {sheet.size}")

palette = {}          # cor -> índice (0 = transparente)
frames = []           # por tira: lista de listas de índices
pics = []
for name, row, n, (x0, y0, x1, y1) in STRIPS:
    w, h = x1 - x0, y1 - y0
    strip = Image.new("RGBA", (w * n, h), (0, 0, 0, 0))
    fl = []
    for c in range(n):
        im = sheet.crop((c * 64 + x0, row * 64 + y0, c * 64 + x1, row * 64 + y1))
        strip.paste(im, (c * w, 0))
        idx = []
        for (r, g, b, a) in im.get_flattened_data():
            if a < 128:
                idx.append(0)
            else:
                idx.append(palette.setdefault((r, g, b), len(palette) + 1))
        fl.append(idx)
    frames.append(fl)
    pics.append(strip)

W = max(p.width for p in pics)
out = Image.new("RGBA", (W, sum(p.height for p in pics)), (0, 0, 0, 0))
y = 0
for p in pics:
    out.paste(p, (0, y))
    y += p.height
os.makedirs(os.path.dirname(PNG), exist_ok=True)
out.save(PNG)

lines = ["// Gerado por tools/gen_imp.py a partir do Hell Asset Pack (arte comprada: NÃO vai ao Git).",
         "// Quadros em índices de cor (0 = transparente). Tiras: voo, zombar, alerta.",
         f"constexpr int kImpW[3] = {{{','.join(str(s[3][2]-s[3][0]) for s in STRIPS)}}};",
         f"constexpr int kImpH[3] = {{{','.join(str(s[3][3]-s[3][1]) for s in STRIPS)}}};",
         f"constexpr int kImpN[3] = {{{','.join(str(s[2]) for s in STRIPS)}}};",
         f"constexpr uint32_t kImpPal[{len(palette)+1}] = {{0," + ",".join(f"0x{(r<<16)|(g<<8)|b:06X}" for (r, g, b) in palette) + "};"]
for (name, *_), fl in zip(STRIPS, frames):
    flat = [v for f in fl for v in f]
    lines.append(f"constexpr uint8_t kImp{name}[{len(flat)}] = {{" + ",".join(map(str, flat)) + "};")
with open(INC, "w", encoding="utf-8", newline="\n") as f:
    f.write("\n".join(lines) + "\n")
print("ok:", PNG, INC, "cores:", len(palette))
