"""Revê o idle: corpo totalmente firme e fogo por cels de combustão, sem deformação senoidal."""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

# O Python portable usa caminhos isolados; inclui apenas a pasta deste gerador para reutilizar as ferramentas da v1.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import animate_boitata_idle as base


OUT = base.CALIBRATION / "boitata-idle-v2"
# Alcance da chama e calor local nas oito fases: nascer, crescer, sustentar, romper e reacender.
FIRE_CELS = [(0.78, 0), (0.90, 4), (1.00, 9), (1.00, 5),
             (0.86, 0), (0.72, -3), (0.65, -2), (0.71, 0)]
# Grupos fixos: x/y da raiz, altura de referência da emissão em px e fase inicial do cel.
EMITTERS = [(98, 90, 22, 0), (112, 73, 26, 2), (125, 67, 33, 0), (139, 68, 25, 5),
            (152, 73, 21, 3), (164, 79, 17, 6), (130, 132, 20, 3), (145, 141, 19, 6),
            (159, 155, 19, 1), (90, 184, 26, 2), (75, 195, 18, 5), (66, 212, 19, 0),
            (119, 216, 19, 4), (137, 224, 20, 1), (163, 241, 19, 5), (195, 248, 30, 2)]
RAMP = ["#005B50", "#009D76", "#18DB93", "#75FFAD", "#D5FFD0"]
HEAT = [0, 3, 7, 11, 6, 0, -3, -1]


def prepare() -> tuple[dict, dict, dict]:
    """Carrega a v11 e prepara corpo fixo, raízes e proteção anatômica.

    Sem parâmetros. Reutiliza apenas a extração neutra e o hash da v1, sem chamar sua animação.
    Retorna camadas próprias, mapas do rig e metadados. Fragmentos fora do corpo conectado são
    removidos da camada corporal para não ficarem presos às antigas pontas de fogo.
    Falhas de fonte ou separação propagam; não grava arquivos nem executa rede.
    """
    neutral, info = base.neutral_image()
    layers, rig = base.split_layers(neutral)
    labels, count = ndi.label(layers["corpo"][:, :, 3] > 0, structure=np.ones((3, 3)))
    sizes = ndi.sum(np.ones(labels.shape), labels, range(1, count + 1))
    main = labels == int(np.argmax(sizes) + 1)
    fragments = (layers["corpo"][:, :, 3] > 0) & ~main
    layers["corpo"][fragments] = 0
    distance = ndi.distance_transform_edt(~main)
    original_fire = layers["chamas"][:, :, 3] > 0
    root_mask = original_fire & (distance <= 6.5)
    roots = np.zeros_like(neutral)
    roots[root_mask] = layers["chamas"][root_mask]
    _, nearest = ndi.distance_transform_edt(~root_mask, return_indices=True)
    anchors = []
    # Ajusta cada emissor ao pixel de raiz mais próximo; a lista resultante fica fixa em todos os quadros.
    for x, y, height, offset in EMITTERS:
        anchors.append((int(nearest[1, y, x]), int(nearest[0, y, x]), height, offset))
    # O reparo oculto sob a raiz não é anatomia visível: mantém o fogo autorizado a cobri-lo.
    protected = (main & ~original_fire) | (layers["olhos"][:, :, 3] > 0) | (layers["brasas"][:, :, 3] > 0)
    y_grid, x_grid = np.mgrid[:base.SIZE[1], :base.SIZE[0]]
    # Atribui os pixels ao grupo de raiz mais próximo para variar as línguas sem mover seus desenhos pelo canvas.
    owner_distances = np.stack([(x_grid - x) ** 2 + (y_grid - y) ** 2 for x, y, *_ in anchors])
    owners = np.argmin(owner_distances, axis=0)
    reaches = []
    # Cada grupo usa sua própria distância máxima ao corpo; as curvas pintadas da fonte ficam na posição original.
    for owner in range(len(anchors)):
        values = distance[original_fire & (owners == owner)]
        reaches.append(max(7.0, float(values.max())) if values.size else 7.0)
    return layers, {**rig, "roots": roots, "root_mask": root_mask, "protected": protected,
                    "anchors": anchors, "owners": owners, "reach": reaches,
                    "fire_distance": distance, "neutral": neutral,
                    "anatomy": protected & ~(layers["olhos"][:, :, 3] > 0) & ~(layers["brasas"][:, :, 3] > 0)}, {
                    **info, "body_fragments_removed": int(fragments.sum())}


def flame_cels(layers: dict, rig: dict, index: int) -> tuple[np.ndarray, np.ndarray]:
    """Cria cels de combustão preservando a textura e as curvas da chama aceita.

    `layers`: pixels neutros emprestados; `rig`: grupos, raízes e distâncias somente leitura.
    `index`: quadro inteiro 0..23. Retorna novas imagens RGBA de fogo aderido e pontas desprendidas.
    O contorno cresce por recorte/revelação; somente fragmentos soltos recebem translação inteira.
    Não deforma, escala ou desloca o corpo, nem remapeia a imagem inteira do fogo.
    """
    source = layers["chamas"]
    source_mask = source[:, :, 3] > 0
    fire = rig["roots"].copy()
    detached = Image.new("RGBA", base.SIZE)
    # Os 16 grupos têm estágios independentes; o desenho original de cada língua continua em seu lugar.
    for owner, anchor in enumerate(rig["anchors"]):
        cel = (index + anchor[3]) % 8
        extent, heat = FIRE_CELS[cel]
        group = source_mask & (rig["owners"] == owner)
        threshold = rig["reach"][owner] * extent
        keep = group & ((rig["fire_distance"] <= threshold) | rig["root_mask"])
        fire[keep] = source[keep]
        # Um patamar de luz aquece o núcleo, enquanto a borda recém-formada recebe verde mais frio.
        for channel, strength in ((0, 0.45), (1, 0.25), (2, 0.7)):
            values = source[:, :, channel].astype(float)
            fire[:, :, channel][keep] = np.clip(np.rint(values[keep] + heat * strength), 0, 255).astype(np.uint8)
        edge = keep & ~rig["root_mask"] & (rig["fire_distance"] > threshold - 1.2) & (extent < 1)
        fire[edge, :3] = np.rint(fire[edge, :3].astype(float) * 0.73).astype(np.uint8)
        if cel in (4, 5):
            fragment_mask = group & (rig["fire_distance"] > rig["reach"][owner] * 0.87)
            fragment = np.zeros_like(source)
            fragment[fragment_mask] = source[fragment_mask]
            if cel == 5:
                fragment[:, :, :3] = np.rint(fragment[:, :, :3].astype(float) * 0.58).astype(np.uint8)
            dx = (-1 if owner % 2 else 1) * (1 if cel == 4 else 2)
            detached.alpha_composite(Image.fromarray(fragment), (dx, -2 if cel == 4 else -5))
    fire[rig["protected"]] = 0
    fragment_pixels = np.array(detached)
    fragment_pixels[rig["protected"]] = 0
    return fire, fragment_pixels


def eye_cel(layers: dict, rig: dict, index: int) -> np.ndarray:
    """Retorna a piscada sem mover a cabeça.

    `layers`/`rig`: camadas e máscara de entrada, somente leitura; `index`: quadro 0..23.
    Retorna cópia RGBA. Reusa as três fases de pálpebra revistas na v1 e mantém o restante do olho.
    """
    eye = layers["olhos"].copy()
    closure = {16: 0.55, 17: 1.0, 18: 0.55}.get(index, 0)
    if closure:
        cover = rig["eye"] & (np.abs(rig["y"] - 82) >= (1 - closure) * 5)
        # As faixas bronze integram a pálpebra ao rosto; nenhuma faixa modifica os pixels externos ao olho.
        for rows, color in (((rig["y"] < 81), (86, 69, 46)),
                            (((rig["y"] >= 81) & (rig["y"] <= 83)), (110, 82, 46)),
                            ((rig["y"] > 83), (135, 99, 48))):
            eye[cover & rows, :3] = color
        if closure == 1:
            line = rig["eye"] & (((rig["y"] == 82) & (rig["x"] >= 154) & (rig["x"] <= 160))
                                | ((rig["y"] == 83) & ((rig["x"] == 153) | (rig["x"] == 161))))
            eye[line, :3] = (26, 37, 46)
    return eye


def frame(layers: dict, rig: dict, index: int) -> dict[str, np.ndarray]:
    """Desenha um quadro de corpo firme e combustão por cels.

    `layers` e `rig`: entradas neutras, não alteradas; `index`: inteiro, repetido módulo 24.
    Retorna camadas RGBA de corpo, olho, brasas, fogo, fagulhas, brilho e personagem.
    Não usa ondas de coordenadas, escala, translação do corpo ou interferência sobre suas escamas.
    """
    index %= 24
    fire_pixels, fragments = flame_cels(layers, rig, index)
    sparks = Image.fromarray(fragments)
    spark_draw = ImageDraw.Draw(sparks)
    rise = [0, 2, 4, 6, 8, 10, 13, 16]
    drift = [0, 0, 1, 1, 2, 2, 3, 4]
    # Sete partículas têm nascimentos espaçados. Elas sobem e encolhem até desaparecer, sem ficar suspensas em órbitas.
    for particle, offset in enumerate((0, 3, 7, 11, 14, 18, 21)):
        age = (index + offset) % 24
        if age >= 8:
            continue
        anchor = rig["anchors"][(particle * 3 + 2) % len(rig["anchors"])]
        x, y, height, _ = anchor
        px = x + drift[age] * (-1 if particle % 2 else 1)
        py = round(y - height * 0.65) - rise[age]
        color = RAMP[4 if age < 2 else 3 if age < 5 else 1]
        if age < 3:
            spark_draw.line([(px, py + 2), (px + (1 if particle % 2 else -1), py)], fill=color, width=1)
        else:
            spark_draw.point((px, py), fill=color)
    spark_pixels = np.array(sparks)
    spark_pixels[rig["protected"]] = 0
    embers = layers["brasas"].copy()
    ember_labels, count = ndi.label(embers[:, :, 3] > 0)
    # Um calor em patamares percorre as brasas; as cores e formas do corpo permanecem intactas.
    for component in range(1, count + 1):
        mask = ember_labels == component
        heat = HEAT[(index // 2 + component * 3) % 8]
        # A intensidade varia sobretudo no canal verde da brasa, mantendo a família laranja-ouro em vez de piscar branco.
        for channel, strength in ((0, 0.2), (1, 1.0), (2, 0.15)):
            values = embers[:, :, channel].astype(float)
            embers[:, :, channel][mask] = np.clip(np.rint(values[mask] + heat * strength), 0, 255).astype(np.uint8)
    fire_alpha = fire_pixels[:, :, 3] > 0
    glow = np.zeros_like(fire_pixels)
    # Dois anéis discretos fornecem emissão local atrás do personagem; não há borramento ou deformação de pixels.
    for radius, alpha in ((2, 18), (1, 34)):
        ring = ndi.binary_dilation(fire_alpha, iterations=radius) & ~fire_alpha
        glow[ring] = (0, 154, 104, alpha)
    parts = {"brilho": glow, "corpo": layers["corpo"].copy(), "olhos": eye_cel(layers, rig, index),
             "brasas": embers, "chamas": fire_pixels, "fagulhas": spark_pixels}
    composed = Image.new("RGBA", base.SIZE)
    # O brilho fica atrás; fogo e fagulhas são recortados pela proteção da anatomia, preservando cabeça e ventre.
    for name in ("brilho", "corpo", "olhos", "brasas", "chamas", "fagulhas"):
        composed.alpha_composite(Image.fromarray(parts[name]))
    parts["personagem"] = np.array(composed)
    return parts


def build(out: Path) -> None:
    """Gera a revisão v2, arquivos por camada e conferências locais.

    `out`: pasta de saída sob calibração ou target; não permite exportação implícita para produção.
    Retorna None e propaga falhas de preservação, margem ou arquivo. Não executa modelos ou rede.
    """
    out = out.resolve()
    if not out.is_relative_to(base.CALIBRATION.resolve()) and not out.is_relative_to((base.ROOT / "target").resolve()):
        raise ValueError("Saída precisa ficar em calibração ou target.")
    out.mkdir(parents=True, exist_ok=True)
    layers, rig, info = prepare()
    # Desenha 24 instantes pelo índice de cel; a v1 e sua animação permanecem intactas.
    frames = [frame(layers, rig, index) for index in range(24)]
    # Compara todos os quadros, incluindo RGB da anatomia visível, e não somente a área opaca ou a silhueta.
    body_fixed = all(np.array_equal(item["corpo"], frames[0]["corpo"]) for item in frames)
    anatomy_preserved = all(np.array_equal(item["personagem"][rig["anatomy"]], rig["neutral"][rig["anatomy"]]) for item in frames)
    roots_present = all(np.all(item["chamas"][:, :, 3][rig["root_mask"]] > 0) for item in frames)
    margins = all(not (np.any(item["personagem"][:8, :, 3]) or np.any(item["personagem"][-8:, :, 3])
                      or np.any(item["personagem"][:, :8, 3]) or np.any(item["personagem"][:, -8:, 3])) for item in frames)
    loop_closed = bool(np.array_equal(frames[0]["personagem"], frame(layers, rig, 24)["personagem"]))
    if not body_fixed or not anatomy_preserved or not roots_present or not margins or not loop_closed:
        raise RuntimeError(f"Conferência: corpo_fixo={body_fixed}; anatomia={anatomy_preserved}; raizes={roots_present}; margens={margins}; fechamento={loop_closed}")
    names = ("corpo", "olhos", "brasas", "chamas", "fagulhas", "brilho", "personagem")
    parts = {}
    # Persiste todos os quadros com o mesmo enquadramento e folhas 6×4, permitindo compor os efeitos separadamente.
    for name in names:
        directory = out / "quadros" / name
        directory.mkdir(parents=True, exist_ok=True)
        parts[name] = []
        for index, item in enumerate(frames):
            image = Image.fromarray(item[name])
            image.save(directory / f"Q{index:02d}.png")
            parts[name].append(image)
        base.save_sheet(parts[name], out / f"{name}-sheet-24q.png")
    with Image.open(base.CALIBRATION / "boitata-identidade-v10/mata-fonte.png") as loaded:
        background = loaded.convert("RGBA").resize((640, 360), Image.Resampling.NEAREST)
    ground = ImageDraw.Draw(background)
    ground.polygon([(212, 296), (228, 290), (410, 291), (428, 297), (421, 310), (221, 312)],
                   fill="#111F28", outline="#081219")
    ground.polygon([(217, 296), (229, 290), (409, 291), (422, 297), (399, 302), (235, 303)], fill="#294333")
    sprite_views, fire_views, scenes = [], [], []
    contact = Image.new("RGB", (1536, 1208), "#121820")
    contact_labels = ImageDraw.Draw(contact)
    # Compõe as prévias sem partículas aleatórias de ambiente: a leitura de movimento vem do VFX autoral.
    for index in range(24):
        sprite = Image.new("RGBA", base.SIZE, "#121820")
        sprite.alpha_composite(parts["personagem"][index])
        sprite_views.append(sprite.convert("RGB"))
        effect = Image.new("RGBA", base.SIZE, "#121820")
        effect.alpha_composite(parts["chamas"][index])
        effect.alpha_composite(parts["fagulhas"][index])
        fire_views.append(effect.convert("RGB"))
        scene = background.copy()
        scene.alpha_composite(parts["personagem"][index], (192, 25))
        scenes.append(scene.convert("RGB"))
        x, y = (index % 6) * 256, (index // 6) * 302
        contact.paste(sprite_views[-1], (x, y + 14))
        contact_labels.text((x + 5, y + 1), f"Q{index:02d}", fill="#D4AF37")
    contact.save(out / "cels-contato-24q.png")
    foreground = contact.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    backdrop = background.convert("RGB").quantize(colors=127, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    palette = Image.new("P", (1, 1))
    palette.putpalette(foreground.getpalette()[:384] + backdrop.getpalette()[:381] + [18, 24, 32])
    gifs = {"sprite": base.save_gif(sprite_views, out / "boitata-idle.gif", palette),
            "sprite_3x": base.save_gif(sprite_views, out / "boitata-idle-3x.gif", palette, scale=3),
            "fire": base.save_gif(fire_views, out / "vfx-loop.gif", palette, scale=3),
            "scene": base.save_gif(scenes, out / "cena-idle.gif", palette)}
    comparisons = []
    with Image.open(base.OUT / "boitata-idle.gif") as old_gif:
        # Compara a versão anterior realmente decodificada com a pose firme, nos mesmos 24 instantes.
        for index in range(24):
            old_gif.seek(index)
            comparison = Image.new("RGB", (512, 306), "#121820")
            comparison.paste(old_gif.convert("RGB"), (0, 18))
            comparison.paste(sprite_views[index], (256, 18))
            labels = ImageDraw.Draw(comparison)
            labels.text((7, 3), "V1 - ANTERIOR", fill="#D4AF37")
            labels.text((263, 3), "V2 - CORPO FIRME", fill="#D4AF37")
            comparisons.append(comparison)
    gifs["comparison"] = base.save_gif(comparisons, out / "comparacao-v1-v2.gif", palette, scale=2)
    scenes[0].save(out / "cena-idle-640.png")
    scenes[0].resize((2560, 1440), Image.Resampling.NEAREST).save(out / "cena-idle-qhd.png")
    keys = Image.new("RGB", (1280, 720))
    # Registra quatro fases para revisar ignição, alongamento, desprendimento e retorno sem depender do leitor GIF.
    for slot, index in enumerate((0, 6, 13, 20)):
        keys.paste(scenes[index], ((slot % 2) * 640, (slot // 2) * 360))
    keys.save(out / "cena-quatro-fases.png")
    proof = {**info, "body_rgba_identical_all_frames": body_fixed, "visible_anatomy_rgba_preserved": anatomy_preserved,
             "body_area_variation_percent": 0,
             "roots_attached": roots_present, "eight_pixel_margins_clear": margins,
             "periodic_boundary_exact": loop_closed, "fire_cels": 8, "emitters": rig["anchors"],
             "gifs": gifs, "duration_ms": sum(base.DURATIONS),
             "scope": "pose sustentada e VFX por cels; sem ondulacao, deslocamento ou escala corporal"}
    (out / "build.json").write_text(json.dumps(proof, ensure_ascii=False, indent=2), encoding="utf-8")
    rig_public = {"canvas": base.SIZE, "source": str(base.SOURCE.relative_to(base.ROOT)),
                  "layer_order": ["brilho", "corpo", "olhos", "brasas", "chamas", "fagulhas"],
                  "body_motion": "none", "fire_cels_extent_heat": FIRE_CELS,
                  "emitters": rig["anchors"], "durations_ms": base.DURATIONS}
    (out / "rig.json").write_text(json.dumps(rig_public, ensure_ascii=False, indent=2), encoding="utf-8")
    with zipfile.ZipFile(out / "boitata-idle-v2-quadros.zip", "w", compression=zipfile.ZIP_DEFLATED) as package:
        # O ZIP reúne os cels e metadados desta versão, sem substituir arquivos do pacote anterior.
        for path in sorted((out / "quadros").rglob("*.png")) + sorted(out.glob("*-sheet-24q.png")) + [out / "rig.json", out / "build.json"]:
            package.write(path, path.relative_to(out))
    print(json.dumps(proof, ensure_ascii=False))


def main() -> None:
    """Lê a saída opcional e executa somente a geração artística local, propagando falhas."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    build(args.out)


if __name__ == "__main__":
    main()
