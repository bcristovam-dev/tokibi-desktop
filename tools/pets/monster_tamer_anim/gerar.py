# -*- coding: utf-8 -*-
"""Gera as folhas de animação v4 dos pets (Monster Tamer Creatures 192) e dos ovos do Tokibi,
mais as cenas vivas. Uso:  python tools/pets/monster_tamer_anim/gerar.py [raiz_do_repo] [--so N]

Entrada : assets/pets/Monster_Tamer_Creatures_192/64x64/<cat>/<NNN_nome>.png
Saída   : assets/pets/monster-tamer-anim/<cat>/<NNN_nome>/<NNN_nome>_<anim>.png
          assets/pets/tokibi-ovos/<NNN>/<NNN>_egg_<anim>.png
          assets/pets/monster-tamer-anim/cenas/ruinas_<ceu>.png  (24 quadros 160x107)
          assets/pets/monster-tamer-anim/monster_tamer_anim.json
Requer: Pillow e numpy. Determinístico (mesma entrada = mesmos pixels).
"""
import os, sys, glob, json
import numpy as np
from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import anim, coreografias, ovos, cena, evolucao           # noqa: E402

CASCA = {121, 123}                                         # filhotes dentro da casca (casca rígida)
KJ = os.path.join(AQUI, "kits.json")
PAR_KIT = json.loads(open(KJ, encoding="utf-8").read())["pares"] if os.path.exists(KJ) else []
PARES = json.loads(open(os.path.join(AQUI, "pares.json")).read()) if os.path.exists(os.path.join(AQUI, "pares.json")) else None


def salvar_indexado(im, caminho):
    """PNG indexado e sem alfa parcial (poucas cores => arquivo pequeno)."""
    a = np.array(im.convert("RGBA"))
    op = a[..., 3] > 0
    cores = np.unique(a[op][:, :3], axis=0)
    if len(cores) > 255:                          # muitas cores: quantiza só os pixels opacos e mantém a transparência
        q = Image.fromarray(a[..., :3]).quantize(254, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        idx = np.array(q).astype(np.uint8) + 1
        idx[~op] = 0
        p = Image.fromarray(idx, "P")
        pal = [0, 0, 0] + q.getpalette()[:254 * 3]
        p.putpalette(pal + [0] * (768 - len(pal)))
        p.save(caminho, optimize=True, transparency=0)
        return
    idx = {tuple(c): i + 1 for i, c in enumerate(cores)}
    out = np.zeros(a.shape[:2], dtype=np.uint8)
    ys, xs = np.where(op)
    for y, x in zip(ys, xs):
        out[y, x] = idx[tuple(a[y, x, :3])]
    p = Image.fromarray(out, "P")
    pal = [0, 0, 0]
    for c in cores:
        pal += [int(v) for v in c]
    p.putpalette(pal + [0] * (768 - len(pal)))
    p.save(caminho, optimize=True, transparency=0)


def main(raiz, so=None):
    src = os.path.join(raiz, "assets", "pets", "Monster_Tamer_Creatures_192", "64x64")
    arq = {}
    for p in glob.glob(os.path.join(src, "*", "*.png")):
        n = int(os.path.basename(p).split("_")[0])
        arq[n] = p
    pares = PARES[:so] if so else PARES
    saida = os.path.join(raiz, "assets", "pets", "monster-tamer-anim")
    ovos_dir = os.path.join(raiz, "assets", "pets", "tokibi-ovos")
    evo_dir = os.path.join(raiz, "assets", "pets", "tokibi-evolucao")
    man = {"formas": {}, "pares": []}
    feitas = set()
    for k, (ia, ib) in enumerate(pares, 1):
        forms = []
        for i in (ia, ib):
            p = arq[i]
            cat = os.path.basename(os.path.dirname(p))
            stem = os.path.splitext(os.path.basename(p))[0]
            d = os.path.join(saida, cat, stem)
            os.makedirs(d, exist_ok=True)
            loco = anim.LOCO.get(i, "walk")
            if i not in feitas:
                base = coreografias.Base(p, casca=i in CASCA)
                for an in anim.ORDER:
                    fr = coreografias.frames_for(base, cat, an, i, loco)
                    salvar_indexado(coreografias.sheet(fr), os.path.join(d, f"{stem}_{an}.png"))
                feitas.add(i)
            forms.append(dict(id=i, name=stem.split("_", 1)[1], dir=f"monster-tamer-anim/{cat}/{stem}", stem=stem, cat=cat, loco=loco))
        # ovo do par: paleta da forma pequena
        body, acc = ovos.palette_of(arq[ia])
        cat_a = forms[0]["cat"]
        eid = f"{k:03d}"
        od = os.path.join(ovos_dir, eid)
        os.makedirs(od, exist_ok=True)
        pk = PAR_KIT[k - 1] if k - 1 < len(PAR_KIT) else None
        if pk:
            assert (pk["a"], pk["b"]) == (ia, ib), f"roteiro do par {k} não bate com pares.json"
        est = pk["estilo"] if pk else None
        for an in ovos.EGG_ORDER:
            fr = ovos.egg_frames(body, acc, cat_a, ia, an, est)
            salvar_indexado(coreografias.sheet(fr), os.path.join(od, f"{eid}_egg_{an}.png"))
        # efeito da evolução (por estilo do roteiro do par)
        vd = os.path.join(evo_dir, eid)
        os.makedirs(vd, exist_ok=True)
        salvar_indexado(coreografias.sheet(evolucao.fx_frames((est or {}).get("evolucao", "luz"), cat_a)), os.path.join(vd, f"{eid}_evo.png"))
        man["pares"].append(dict(egg=f"tokibi-ovos/{eid}", evo=f"tokibi-evolucao/{eid}/{eid}_evo.png", forms=forms,
                                 estilo=est, roteiro=dict(ovo=pk["ovo"], eclosao=pk["eclosao"], evolucao=pk["evolucao"]) if pk else None,
                                 egg_palette=dict(corpo="#%02x%02x%02x" % body, acento="#%02x%02x%02x" % acc)))
        print(f"{k:02d}/{len(pares)} {forms[0]['name']} -> {forms[1]['name']}", flush=True)
    # cenas vivas
    cdir = os.path.join(saida, "cenas")
    os.makedirs(cdir, exist_ok=True)
    for si, sk in enumerate(cena.SKY):
        cena.sheet(si).save(os.path.join(cdir, f"ruinas_{sk['name']}.png"), optimize=True)
    n_ = lambda an: len(anim.DUR[an])
    man.update({
        "_nota": "Gerado por tools/pets/monster_tamer_anim/gerar.py (v6): coreografia única por criatura (kits.json dos roteiros), ovos/eclosões/evoluções por par.",
        "frame": [anim.FW, anim.FH], "pivot": [anim.CX, anim.GY], "facing": "left",
        "criaturas": {an: dict(n=n_(an), durations_ms=anim.DUR[an], loop=an in anim.LOOPING,
                               atos=[dict(nome=a, ini=i0, fim=i1) for a, i0, i1 in anim.acts(n_(an))]) for an in anim.ORDER},
        "evolucao": dict(n=evolucao.N, durations_ms=evolucao.EVO_DUR,
                         atos=[dict(nome=a, ini=i0, fim=i1) for a, i0, i1 in anim.acts(evolucao.N)]),
        "kits": "kits.json (lido dos roteiros aprovados em docs/pets/roteiros-monster-tamer)",
        "ovos": {an: dict(n=len(ovos.EGG_DUR[an]), durations_ms=ovos.EGG_DUR[an], loop=an == "idle",
                          atos=[dict(nome=a, ini=i0, fim=i1) for a, i0, i1 in anim.acts(len(ovos.EGG_DUR[an]))]) for an in ovos.EGG_ORDER},
        "cena": dict(size=[cena.W, cena.H], n=cena.N, frame_ms=cena.FRAME_MS, ceus=[s["name"] for s in cena.SKY],
                     atos=[dict(nome=a, ini=i0, fim=i1) for a, i0, i1 in anim.acts(cena.N)]),
    })
    json.dump(man, open(os.path.join(saida, "monster_tamer_anim.json"), "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    so = int(sys.argv[sys.argv.index("--so") + 1]) if "--so" in sys.argv else None
    if so is not None and str(so) in args:
        args.remove(str(so))
    raiz = args[0] if args else os.path.abspath(os.path.join(AQUI, "..", "..", ".."))
    main(raiz, so)
