# -*- coding: utf-8 -*-
"""Auditoria mecânica das folhas geradas (checagens do pixel-art-review / regra 92).
Uso: python tools/pets/monster_tamer_anim/auditar.py [raiz_do_repo] > auditoria.md
Mede, em todas as folhas de criaturas e ovos: nº de quadros (16-24), alfa só 0/255, cores por folha,
tempo não uniforme, pés plantados no idle (criaturas de chão), fechamento do loop e pixels isolados."""
import os, sys, glob, json
import numpy as np
from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import anim                                   # noqa: E402
FW = anim.FW


def quadros(im):
    a = np.array(im.convert("RGBA"))
    return [a[:, i * FW:(i + 1) * FW] for i in range(a.shape[1] // FW)]


def isolados(f):
    op = f[..., 3] > 0
    n = np.zeros_like(op)
    n[1:] |= op[:-1]; n[:-1] |= op[1:]; n[:, 1:] |= op[:, :-1]; n[:, :-1] |= op[:, 1:]
    return int((op & ~n).sum())


def main(raiz):
    base = os.path.join(raiz, "assets", "pets")
    man = json.load(open(os.path.join(base, "monster-tamer-anim", "monster_tamer_anim.json"), encoding="utf8"))
    linhas, falhas = [], []
    st = dict(folhas=0, cores_max=0, semi=0, fora_16_24=0, uniforme=0, pes_soltos=0, loop_ruim=0, borda=0, iso_med=[])
    def chk(caminho, nome, info, loop, ground):
        im = Image.open(caminho)
        fr = quadros(im)
        st["folhas"] += 1
        n = len(fr)
        if not (16 <= n <= 24) or n != info["n"]:
            st["fora_16_24"] += 1; falhas.append(f"{nome}: {n} quadros")
        al = np.concatenate([f[..., 3].ravel() for f in fr])
        if ((al != 0) & (al != 255)).any():
            st["semi"] += 1; falhas.append(f"{nome}: alfa parcial")
        cores = np.unique(np.concatenate([f[f[..., 3] > 0][:, :3] for f in fr]), axis=0)
        st["cores_max"] = max(st["cores_max"], len(cores))
        if any(f[:, 0, 3].any() or f[:, -1, 3].any() or f[0, :, 3].any() or f[-1, :, 3].any() for f in fr):
            st["borda"] += 1; falhas.append(f"{nome}: pixel encostando na borda da moldura (corte)")
        d = info["durations_ms"]
        if len(set(d)) < 2:
            st["uniforme"] += 1; falhas.append(f"{nome}: tempo uniforme")
        st["iso_med"].append(np.mean([isolados(f) for f in fr]))
        if loop:
            diffs = [int((fr[i][..., 3] != fr[i + 1][..., 3]).sum() + (fr[i][..., :3] != fr[i + 1][..., :3]).any(axis=-1).sum()) for i in range(n - 1)]
            fim = int((fr[-1][..., 3] != fr[0][..., 3]).sum() + (fr[-1][..., :3] != fr[0][..., :3]).any(axis=-1).sum())
            if fim > 1.6 * max(diffs):
                st["loop_ruim"] += 1; falhas.append(f"{nome}: último->primeiro salta ({fim} px vs máx {max(diffs)})")
        if ground:
            base_y = [np.where(f[..., 3].any(axis=1))[0].max() for f in fr]
            if max(base_y) - min(base_y) > 0:
                st["pes_soltos"] += 1; falhas.append(f"{nome}: pés mexem ({min(base_y)}..{max(base_y)})")
    vistos = set()
    KJ = os.path.join(AQUI, "kits.json")
    kits = json.load(open(KJ, encoding="utf-8"))["criaturas"] if os.path.exists(KJ) else {}
    for p in man["pares"]:
        for f in p["forms"]:
            if f["id"] in vistos:
                continue
            vistos.add(f["id"])
            for an, info in man["criaturas"].items():
                chk(os.path.join(base, f["dir"].replace("monster-tamer-anim/", "monster-tamer-anim/"), f"{f['stem']}_{an}.png"),
                    f"{f['stem']}/{an}", info, info["loop"] and an != "victory",
                    an == "idle" and f["loco"] not in ("float", "flap") and kits.get(str(f["id"]), {}).get("idle", {}).get("kind") != "hop_tiny")
        eid = p["egg"].split("/")[-1]
        for an, info in man["ovos"].items():
            chk(os.path.join(base, "tokibi-ovos", eid, f"{eid}_egg_{an}.png"), f"ovo{eid}/{an}", info, False, False)
    # unicidade: nenhuma criatura repete o conjunto de tipos de coreografia (kits.json, lido dos roteiros)
    import kits as K
    sigs = {}
    for i, k in kits.items():
        sigs.setdefault(K.assinatura(k), []).append(i)
    reps = [v for v in sigs.values() if len(v) > 1]
    tipos = {a: len({k[a]["kind"] for k in kits.values()}) for a in ("idle", "move", "attack", "special", "hurt", "faint", "victory")}
    print("# Auditoria mecânica do Monster Tamer v6\n")
    print(f"- Criaturas com kit próprio: **{len(kits)}**; combinações de coreografia repetidas: **{len(reps)}**; tipos distintos por animação: {tipos}")
    print(f"- Folhas auditadas: **{st['folhas']}** ({len(vistos)} criaturas x 7 animações + {len(man['pares'])} ovos x 6)")
    print(f"- Fora de 16-24 quadros: **{st['fora_16_24']}**")
    print(f"- Folhas com alfa parcial: **{st['semi']}**")
    print(f"- Máximo de cores em uma folha: **{st['cores_max']}**")
    print(f"- Folhas com tempo uniforme: **{st['uniforme']}**")
    print(f"- Idle de chão com pés mexendo: **{st['pes_soltos']}**")
    print(f"- Folhas com pixel encostando na borda da moldura (corte): **{st['borda']}**")
    print(f"- Loops com salto do último para o primeiro quadro: **{st['loop_ruim']}**")
    print(f"- Pixels isolados por quadro (média das folhas): **{np.mean(st['iso_med']):.2f}** (partículas de 1 px na última fase de vida são intencionais)")
    if falhas:
        print("\n## Achados\n")
        for x in falhas[:60]:
            print("- " + x)
        if len(falhas) > 60:
            print(f"- ... e mais {len(falhas) - 60}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.abspath(os.path.join(AQUI, "..", "..", "..")))
