# -*- coding: utf-8 -*-
"""Pranchas de aprovação (pixel-art-review): tiras .png de TODOS os quadros por animação, com os 4 atos
marcados, e .gif em loop real (NEAREST, sem dither) para criaturas-amostra, ovos e a cena viva.
Uso: python tools/pets/monster_tamer_anim/pranchas.py [raiz_do_repo]
Saída: previews-pixel-arts/monster-tamer-arts/"""
import os, sys, json
import numpy as np
from PIL import Image, ImageDraw

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import anim                                   # noqa: E402
FW, FH = anim.FW, anim.FH
CROP = (0, 12, FW, FH)                         # moldura inteira (sem recortar efeitos)
BG = (9, 10, 13)                 # Notch Black #090a0d
ACT = [(88, 214, 160), (89, 170, 255), (196, 156, 94), (150, 150, 170)]   # esmeralda, azul, bronze, cinza
AMOSTRAS = {1: "waddle", 5: "hop", 15: "float", 16: "heavy", 20: "walk", 27: "slither", 28: "flap"}


def frames(path):
    im = Image.open(path).convert("RGBA")
    return [im.crop((i * FW, 0, (i + 1) * FW, FH)) for i in range(im.width // FW)]


def tira(fr, atos, zoom=2, crop=CROP):
    cw, ch = (crop[2] - crop[0]) * zoom, (crop[3] - crop[1]) * zoom
    cols = min(len(fr), 12)
    rows = (len(fr) + cols - 1) // cols
    lab = 10
    S = Image.new("RGB", (cw * cols, (ch + lab) * rows), BG)
    d = ImageDraw.Draw(S)
    for i, f in enumerate(fr):
        x, y = (i % cols) * cw, (i // cols) * (ch + lab)
        bg = Image.new("RGBA", f.size, BG + (255,)); bg.alpha_composite(f)
        S.paste(bg.crop(crop).resize((cw, ch), Image.NEAREST).convert("RGB"), (x, y + lab))
        ai = next(k for k, (_, a, b) in enumerate(atos) if a <= i <= b)
        d.rectangle([x, y, x + cw - 2, y + lab - 4], fill=ACT[ai])
        d.text((x + 2, y - 1), str(i), fill=(9, 10, 13))
    return S


def gif(fr, dur, caminho, zoom=3, crop=CROP):
    out = []
    for f in fr:
        bg = Image.new("RGBA", f.size, BG + (255,)); bg.alpha_composite(f)
        out.append(bg.crop(crop).resize(((crop[2] - crop[0]) * zoom, (crop[3] - crop[1]) * zoom), Image.NEAREST).convert("RGB"))
    out = [o.quantize(64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE) for o in out]
    out[0].save(caminho, save_all=True, append_images=out[1:], duration=[max(20, int(round(x / 10.0)) * 10) for x in dur], loop=0, disposal=2, optimize=False)


def main(raiz):
    base = os.path.join(raiz, "assets", "pets")
    man = json.load(open(os.path.join(base, "monster-tamer-anim", "monster_tamer_anim.json"), encoding="utf8"))
    dst = os.path.join(raiz, "previews-pixel-arts", "monster-tamer-arts")
    os.makedirs(dst, exist_ok=True)
    forms = {f["id"]: f for p in man["pares"] for f in p["forms"]}
    for i, loco in AMOSTRAS.items():
        if i not in forms:
            continue
        f = forms[i]
        for an, info in man["criaturas"].items():
            fr = frames(os.path.join(base, f["dir"], f"{f['stem']}_{an}.png"))
            atos = [(a["nome"], a["ini"], a["fim"]) for a in info["atos"]]
            nome = f"{f['stem']}_{an}"
            tira(fr, atos).save(os.path.join(dst, nome + "_tira.png"), optimize=True)
            gif(fr, info["durations_ms"], os.path.join(dst, nome + ".gif"))
    for k in (1, 7):
        eid = f"{k:03d}"
        for an, info in man["ovos"].items():
            fr = frames(os.path.join(base, "tokibi-ovos", eid, f"{eid}_egg_{an}.png"))
            atos = [(a["nome"], a["ini"], a["fim"]) for a in info["atos"]]
            tira(fr, atos).save(os.path.join(dst, f"ovo{eid}_{an}_tira.png"), optimize=True)
            gif(fr, info["durations_ms"], os.path.join(dst, f"ovo{eid}_{an}.gif"))
    sc = man["cena"]
    for si, nm in enumerate(sc["ceus"]):
        im = Image.open(os.path.join(base, "monster-tamer-anim", "cenas", f"ruinas_{nm}.png")).convert("RGB")
        w, h = sc["size"]
        fr = [im.crop((i * w, 0, (i + 1) * w, h)).resize((w * 3, h * 3), Image.NEAREST) for i in range(sc["n"])]
        q = [f.quantize(64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE) for f in fr]
        q[0].save(os.path.join(dst, f"cena_ruinas_{nm}.gif"), save_all=True, append_images=q[1:], duration=sc["frame_ms"], loop=0, disposal=2)
        if si == 0:
            cols = 8
            S = Image.new("RGB", (w * 2 * cols, h * 2 * 3), BG)
            for i, f in enumerate(fr):
                S.paste(f.resize((w * 2, h * 2), Image.NEAREST), ((i % cols) * w * 2, (i // cols) * h * 2))
            S.save(os.path.join(dst, f"cena_ruinas_{nm}_tira.png"), optimize=True)
    print("ok ->", dst)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.abspath(os.path.join(AQUI, "..", "..", "..")))
