#!/usr/bin/env python3
"""Gera os efeitos do Bloodmoon Grimoire FX Pack usados pela Succubus na barra de tarefas.

Lê as duas prévias (que já trazem as camadas recortadas do pack) e escreve, em
`apps/windows/frontend/public/pets/succubus/bloodmoon/`, um PNG por efeito (as camadas
ground, behind, front e glow empilhadas na vertical, quadros lado a lado) e o `manifest.json`.
A pasta é ignorada pelo Git (arte comprada, só local).

Uso, na raiz do repositório:  python tools/pets/export_bloodmoon_taskbar_fx.py
"""
import base64
import io
import json
import pathlib
import re
import sys

from PIL import Image

RAIZ = pathlib.Path(__file__).resolve().parents[2]
PREVIAS = [
    RAIZ / "previews/succubus-evolucao/succubus-bloodmoon-acoes-preview.html",
    RAIZ / "previews/succubus-evolucao/succubus-bloodmoon-auras-preview.html",
]
SAIDA = RAIZ / "apps/windows/frontend/public/pets/succubus/bloodmoon"
CAMADAS = ["ground", "behind", "front", "glow"]
# Efeitos que a barra de tarefas usa, por tema de cada forma da Succubus (ver `FORM_FX` em taskbar-pet.ts).
USADOS = [
    # golpes e especiais
    "Crimson Claw Slash", "Phantom Fang Bite", "Brimstone Nova", "Bone Spear Eruption", "Reaper Scythe Sweep",
    "Hellfire Bolt", "Blood Orb", "Blood Orb Impact", "Spectral Skull", "Spectral Skull Impact", "Bat Swarm Burst",
    # vitória
    "Rose Petal Tempest", "Crimson Lotus Bloom", "Sanguine Chalice Overflow", "Tombstone Ring Rise",
    # em chamas
    "Hellfire Pillar", "Boiling Blood", "Grave Mist Engulf",
    # auras
    "Candlelit Requiem", "Phantom Lantern Orbit", "Vampiric Aura", "Nightwing Orbit", "Crimson Shield", "Blood Rain",
    "Blood Ritual Circle", "Soul Wisps", "Death Curse", "Sanguine Vortex", "Sanguine Blade Ring", "Eye of the Abyss",
    "Infernal Brand", "Cackling Imp Swarm",
]


def slug(nome: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", nome.lower()).strip("-")


def ler_dados(caminho: pathlib.Path) -> dict:
    texto = caminho.read_text(encoding="utf-8")
    i = texto.index("const D = ")
    j = texto.index(";\n", i)
    return json.loads(texto[i + 10:j])


def main() -> int:
    efeitos = {}
    for previa in PREVIAS:
        if not previa.exists():
            print(f"faltou {previa}", file=sys.stderr)
            return 1
        for nome, dados in ler_dados(previa)["fx"].items():
            efeitos.setdefault(nome, dados)
    SAIDA.mkdir(parents=True, exist_ok=True)
    manifesto = {}
    for nome in USADOS:
        dados = efeitos.get(nome)
        if not dados:
            print(f"efeito ausente nas prévias: {nome}", file=sys.stderr)
            return 1
        n, cw, ch = dados["n"], dados["cw"], dados["ch"]
        atlas = Image.new("RGBA", (n * cw, ch * len(CAMADAS)), (0, 0, 0, 0))
        for linha, camada in enumerate(CAMADAS):
            fonte = dados["layers"].get(camada)
            if not fonte:
                continue
            img = Image.open(io.BytesIO(base64.b64decode(fonte.split(",", 1)[1]))).convert("RGBA")
            atlas.paste(img, (0, linha * ch))
        arquivo = slug(nome) + ".png"
        atlas.save(SAIDA / arquivo)
        manifesto[nome] = {
            "file": arquivo, "n": n, "ms": dados["ms"], "cw": cw, "ch": ch, "feet": dados["feet"],
            "loop": bool(dados["loop"]), "layers": [c for c in CAMADAS if dados["layers"].get(c)],
        }
    (SAIDA / "manifest.json").write_text(json.dumps(manifesto, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(manifesto)} efeitos em {SAIDA}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
