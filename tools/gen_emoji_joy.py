#!/usr/bin/env python3
"""Converte os emojis do pack Joyquest 2.0 (assets/emojis, arte comprada: fica fora do Git)
para o balão de fala do pet: um arquivo para a placa e uma tira PNG para o app.

Saídas (ambas ignoradas pelo Git):
  firmware/tokibi-gadgets-es3c35p/main/pet_emoji_joy.inc
  apps/windows/frontend/public/pets/emojis-joy.png   (tira horizontal 16 x 16 por emoji)

Uso: python tools/gen_emoji_joy.py [pasta_outline_emojis]
"""
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    ROOT, "assets", "emojis", "emoji_comic_pack_Joyquest_2.0", "outline_emojis")
INC = os.path.join(ROOT, "firmware", "tokibi-gadgets-es3c35p", "main", "pet_emoji_joy.inc")
PNG = os.path.join(ROOT, "apps", "windows", "frontend", "public", "pets", "emojis-joy.png")

# Posição na lista = id usado nas falas; valor = número do arquivo em_outline_<n>.png
# 0 wink, 1 olhos de coração, 2 diabinho, 3 beijo, 4 língua, 5 sacana, 6 fogo, 7 lábios, 8 corado, 9 triste
MAP = [21, 85, 87, 86, 123, 114, 118, 57, 116, 60]

imgs = []
for n in MAP:
    p = os.path.join(SRC, f"em_outline_{n}.png")
    im = Image.open(p).convert("RGBA")
    if im.size != (16, 16):
        sys.exit(f"{p}: esperado 16x16, veio {im.size}")
    imgs.append(im)

strip = Image.new("RGBA", (16 * len(imgs), 16), (0, 0, 0, 0))
for i, im in enumerate(imgs):
    strip.paste(im, (i * 16, 0))
os.makedirs(os.path.dirname(PNG), exist_ok=True)
strip.save(PNG)

lines = ["// Gerado por tools/gen_emoji_joy.py a partir do pack Joyquest 2.0 (arte comprada: NÃO vai ao Git).",
         "// 16x16 por emoji; 0 = transparente, senão 0xFF000000 | RGB.",
         f"constexpr int kEmojiJoyCount = {len(imgs)};",
         "constexpr uint32_t kEmojiJoy[kEmojiJoyCount][256] = {"]
for im in imgs:
    px = []
    for (r, g, b, a) in im.get_flattened_data():
        px.append("0" if a < 128 else f"0x{0xFF000000 | (r << 16) | (g << 8) | b:08X}")
    lines.append("    {" + ",".join(px) + "},")
lines.append("};")
with open(INC, "w", encoding="utf-8", newline="\n") as f:
    f.write("\n".join(lines) + "\n")
print("ok:", INC, PNG)
