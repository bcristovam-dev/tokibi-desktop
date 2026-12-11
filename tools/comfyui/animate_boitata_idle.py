"""Separa a v11 e cria um idle contido, com base fixa e movimento próprio das chamas."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi


ROOT = Path(__file__).resolve().parents[2]
CALIBRATION = ROOT / "previews-pixel-arts/tokibi-guardioes-brasil-arts/comfyui-calibracao"
SOURCE = CALIBRATION / "boitata-torso-v11/boitata-torso-corrigido.png"
OUT = CALIBRATION / "boitata-idle-v1"
EXPECTED_HASH = "d57b8d505ac8a5e2c98be69a43277ac8ca5ff110fd0be7ccaea74d4e9d11e3fa"
SIZE = (256, 288)
DURATIONS = [160, 160, 150, 140, 130, 120, 120, 120, 130, 140, 150, 160,
             160, 160, 150, 140, 80, 60, 80, 120, 130, 140, 150, 160]
# Âncoras de brasas inspecionadas na amostra fixa 160×238, posicionada em (48, 30).
EMBER_SEEDS = [(128, 70), (117, 79), (97, 89), (87, 98), (83, 109), (86, 122), (88, 127),
               (131, 131), (144, 140), (158, 158), (159, 174), (152, 177), (149, 181),
               (94, 184), (138, 191), (77, 193), (65, 205), (67, 214), (68, 218),
               (119, 218), (137, 221), (151, 229), (55, 233), (63, 236), (170, 237),
               (91, 244), (137, 245), (133, 247), (79, 251), (65, 252), (185, 251),
               (116, 252), (164, 255), (150, 256)]


def neutral_image() -> tuple[np.ndarray, dict]:
    """Lê a v11 imutável e retorna RGBA binário 256×288 e metadados de adaptação.

    Sem parâmetros. Confere SHA-256 pois máscaras e âncoras são específicas dessa imagem.
    Usa NEAREST para a amostra e limiar alfa 128; não altera a origem ou chama modelos.
    Falhas de arquivo, hash ou imagem propagam.
    """
    digest = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
    if digest != EXPECTED_HASH:
        raise ValueError("A origem v11 mudou; as máscaras precisam de nova revisão.")
    with Image.open(SOURCE) as loaded:
        source = loaded.convert("RGBA")
    box = source.getbbox()
    sample = source.crop(box).resize((160, 238), Image.Resampling.NEAREST)
    canvas = Image.new("RGBA", SIZE)
    canvas.alpha_composite(sample, (48, 30))
    pixels = np.array(canvas)
    pixels[:, :, 3] = np.where(pixels[:, :, 3] >= 128, 255, 0)
    pixels[pixels[:, :, 3] == 0] = 0
    return pixels, {"source_sha256": digest, "source_bbox": box, "sample_size": [160, 238],
                    "sample_position": [48, 30], "alpha_threshold": 128}


def split_layers(neutral: np.ndarray) -> tuple[dict[str, np.ndarray], dict]:
    """Separa as quatro camadas e constrói máscaras de raiz e respiração.

    `neutral`: RGBA uint8 288×256 de entrada, somente leitura, já com alfa binário.
    Retorna dicionários próprios de pixels e rig; o chamador mantém esses arrays durante o build.
    Preenche apenas oclusões internas com vizinho do corpo; a composição neutra precisa ser exata.
    Erro de recomposição gera exceção; não grava arquivos nem executa rede.
    """
    r, g, b = neutral[:, :, :3].astype(float).transpose(2, 0, 1)
    visible = neutral[:, :, 3] > 0
    fire = (g > r + 4) & (g > b + 2) & (g > 35) & visible
    # Inclui núcleos quase brancos contíguos ao verde, evitando deixar pontos luminosos soltos no corpo sem chamas.
    mint_core = (g > 190) & (r > 160) & (b > 110) & (g >= r) & (g >= b) & visible
    fire |= mint_core & ndi.binary_dilation(fire, iterations=1)
    eye_image = Image.new("1", SIZE)
    ImageDraw.Draw(eye_image).polygon([(155, 78), (160, 78), (162, 80), (161, 84),
                                     (158, 86), (154, 84), (152, 81)], fill=1)
    eye = np.array(eye_image, dtype=bool) & visible & ~fire
    orange = (r > 180) & (g > 80) & (b < 150) & (r > g * 1.08) & (g > b * 1.5) & visible & ~fire & ~eye
    labels, _ = ndi.label(orange)
    selected = set()
    # Seleciona somente componentes próximos das brasas inspecionadas, evitando classificar o ventre como VFX.
    for x, y in EMBER_SEEDS:
        local = labels[max(0, y - 2):y + 3, max(0, x - 2):x + 3]
        values, counts = np.unique(local[local > 0], return_counts=True)
        if len(values):
            selected.add(int(values[np.argmax(counts)]))
    embers = np.isin(labels, list(selected))
    warm = (r > g * 1.08) & (g > b * 1.1) & (r > 70)
    embers = ndi.binary_dilation(embers, iterations=1) & warm & visible & ~fire & ~eye
    # Fecha os pequenos núcleos claros cercados pela borda laranja de cada brasa, mantendo-os na mesma camada.
    embers = ndi.binary_fill_holes(ndi.binary_closing(embers, iterations=1)) & visible & ~fire & ~eye
    masks = {"corpo": visible & ~fire & ~eye & ~embers, "olhos": eye,
             "brasas": embers, "chamas": fire}
    layers = {}
    # Copia cada subconjunto de pixels para uma camada própria, sem sobreposição de conteúdo visível.
    for name, mask in masks.items():
        layer = np.zeros_like(neutral)
        layer[mask] = neutral[mask]
        layers[name] = layer
    body = layers["corpo"]
    solid = body[:, :, 3] > 0
    repair = ndi.binary_fill_holes(solid) & ~solid & visible
    _, nearest = ndi.distance_transform_edt(~solid, return_indices=True)
    body[repair] = body[nearest[0][repair], nearest[1][repair]]
    # Recompõe o quadro neutro com os mesmos pixels para provar que a separação não redesenhou a aparência.
    rebuilt = Image.new("RGBA", SIZE)
    for name in ("corpo", "olhos", "brasas", "chamas"):
        rebuilt.alpha_composite(Image.fromarray(layers[name]))
    if not np.array_equal(np.array(rebuilt), neutral):
        raise RuntimeError("A decomposição não recompôs exatamente a amostra neutra.")
    distance = ndi.distance_transform_edt(body[:, :, 3] == 0)
    root_weight = np.clip((distance - 1.5) / 14, 0, 1)
    y, x = np.mgrid[:SIZE[1], :SIZE[0]]
    transition = np.clip((y - 100) / 16, 0, 1)
    neck_weight = 1 - transition * transition * (3 - 2 * transition)
    breathing = ((r > g * 1.05) & (g > b * 1.2) & (g > 50)
                 & (body[:, :, 3] > 0) & (y >= 100) & (y < 202))
    return layers, {"x": x, "y": y, "root_weight": root_weight, "neck_weight": neck_weight,
                    "breathing": breathing, "eye": eye, "repair": repair,
                    "reconstruction_exact": True, "repair_pixels": int(repair.sum())}


def move_neck(pixels: np.ndarray, rig: dict, phase: float) -> np.ndarray:
    """Aplica o mesmo deslocamento inteiro às camadas ligadas ao pescoço.

    `pixels`: RGBA uint8 emprestado, não alterado; `rig`: mapas de entrada mantidos pelo build.
    `phase`: fase angular em radianos de 0 a 2π. Retorna nova imagem por amostragem NEAREST.
    Move até um pixel; a partir de y=116 o S e a base conservam suas posições.
    """
    breath = (1 - math.cos(phase)) / 2
    sy = rig["y"] + np.rint(breath * rig["neck_weight"]).astype(int)
    sx = rig["x"] - np.rint(0.6 * math.sin(phase) * rig["neck_weight"]).astype(int)
    return pixels[np.clip(sy, 0, SIZE[1] - 1), np.clip(sx, 0, SIZE[0] - 1)].copy()


def render_frame(layers: dict[str, np.ndarray], rig: dict, fraction: float, index: int) -> dict[str, np.ndarray]:
    """Desenha um instante periódico do repouso, em camadas separadas.

    `layers`: quatro imagens neutras RGBA de entrada; `rig`: máscaras e mapas somente leitura.
    `fraction`: posição normalizada no ciclo, 0..1; `index`: quadro 0..23, ou 24 para conferir fechamento.
    Retorna novas camadas e personagem composto; não modifica a base nem grava arquivos.
    Corpo e pescoço não recebem deformação contínua de escala; fogo usa deslocamento próprio de pontas.
    """
    phase = fraction * math.tau
    breath = (1 - math.cos(phase)) / 2
    body = layers["corpo"].copy()
    shade = breath * np.sin(rig["y"] * 0.18 + phase) * 4
    # A respiração altera até quatro níveis RGB nas regiões bronze, sem expandir o S aprovado.
    for channel, strength in ((0, 1.0), (1, 0.8), (2, 0.35)):
        mask = rig["breathing"]
        values = body[:, :, channel].astype(float)
        body[:, :, channel][mask] = np.clip(np.rint(values[mask] + shade[mask] * strength), 0, 255).astype(np.uint8)
    eye = layers["olhos"].copy()
    closure = {16: 0.55, 17: 1.0, 18: 0.55}.get(index, 0)
    if closure:
        cover = rig["eye"] & (np.abs(rig["y"] - 82) >= (1 - closure) * 5)
        # Três tons bronze do rosto formam a pálpebra dentro do olho, sem cobrir a cabeça com um bloco cinza.
        for rows, color in (((rig["y"] < 81), (86, 69, 46)),
                            (((rig["y"] >= 81) & (rig["y"] <= 83)), (110, 82, 46)),
                            ((rig["y"] > 83), (135, 99, 48))):
            eye[cover & rows, :3] = color
        if closure == 1:
            # Uma linha de pálpebra sombreada fecha o olho estilizado sem criar outro formato de cabeça.
            line = rig["eye"] & (((rig["y"] == 82) & (rig["x"] >= 154) & (rig["x"] <= 160))
                                | ((rig["y"] == 83) & ((rig["x"] == 153) | (rig["x"] == 161))))
            eye[line, :3] = (26, 37, 46)
    embers = layers["brasas"].copy()
    pulse = (np.sin(phase + rig["y"] * 0.11) - np.sin(rig["y"] * 0.11)) * 7
    ember_mask = embers[:, :, 3] > 0
    # As brasas respiram em fases locais; não alteram posição, tamanho ou cor das placas bronze do ventre.
    for channel, strength in ((0, 0.3), (1, 1.0), (2, 0.2)):
        values = embers[:, :, channel].astype(float)
        embers[:, :, channel][ember_mask] = np.clip(np.rint(values[ember_mask] + pulse[ember_mask] * strength), 0, 255).astype(np.uint8)
    weight = rig["root_weight"]
    dx = weight * (1.2 * (np.sin(phase * 2 + rig["y"] * 0.13) - np.sin(rig["y"] * 0.13))
                   + 0.35 * (np.sin(phase * 3 + rig["x"] * 0.19) - np.sin(rig["x"] * 0.19)))
    dy = weight * 0.55 * (np.sin(phase * 2 + rig["x"] * 0.13) - np.sin(rig["x"] * 0.13))
    sx = np.clip(rig["x"] + np.rint(np.clip(dx, -2, 2)).astype(int), 0, SIZE[0] - 1)
    sy = np.clip(rig["y"] + np.rint(np.clip(dy, -1, 1)).astype(int), 0, SIZE[1] - 1)
    fire = layers["chamas"][sy, sx].copy()
    fire_mask = fire[:, :, 3] > 0
    flow = (np.sin(phase * 2 - rig["y"] * 0.17) - np.sin(-rig["y"] * 0.17)) * 8
    # Faz a luz percorrer o fogo em ondas, preservando as raízes e a paleta predominantemente esmeralda.
    for channel, strength in ((0, 0.6), (1, 0.45), (2, 0.7)):
        values = fire[:, :, channel].astype(float)
        fire[:, :, channel][fire_mask] = np.clip(np.rint(values[fire_mask] + flow[fire_mask] * strength), 0, 255).astype(np.uint8)
    rendered = {}
    composed = Image.new("RGBA", SIZE)
    # Todas as partes do pescoço compartilham o mesmo mapa para manter olho e raízes aderidos à cabeça.
    for name, pixels in (("corpo", body), ("olhos", eye), ("brasas", embers), ("chamas", fire)):
        rendered[name] = move_neck(pixels, rig, phase)
        composed.alpha_composite(Image.fromarray(rendered[name]))
    rendered["personagem"] = np.array(composed)
    return rendered


def save_sheet(frames: list[Image.Image], path: Path) -> None:
    """Grava folha RGBA 6×4. `frames`: 24 imagens emprestadas de SIZE; `path`: PNG de saída.
    Não modifica os quadros. Falhas de dimensão/arquivo propagam para o build.
    """
    if len(frames) != 24 or any(frame.size != SIZE for frame in frames):
        raise ValueError("A folha precisa de 24 quadros 256×288.")
    sheet = Image.new("RGBA", (SIZE[0] * 6, SIZE[1] * 4))
    # Cada cel ocupa sua posição fixa, permitindo extrair frames sem offsets variáveis.
    for index, frame in enumerate(frames):
        sheet.paste(frame, ((index % 6) * SIZE[0], (index // 6) * SIZE[1]))
    sheet.save(path)


def save_gif(frames: list[Image.Image], path: Path, palette: Image.Image, scale: int = 1,
             durations: list[int] | None = None) -> dict:
    """Exporta e reabre um GIF com paleta compartilhada, sem dithering.

    `frames`: 24 imagens RGB de entrada; `path`: arquivo de saída; `palette`: tabela P emprestada.
    `scale`: ampliação inteira positiva por NEAREST, padrão 1. Retorna metadados efetivos do arquivo.
    `durations`: 24 tempos opcionais de entrada em ms positivos, múltiplos de 10; None usa o idle original.
    Erros de arquivo/Pillow propagam; imagens de entrada não são alteradas.
    """
    if scale <= 0 or len(frames) != 24:
        raise ValueError("GIF requer 24 quadros e escala inteira positiva.")
    holds = DURATIONS if durations is None else durations
    if len(holds) != 24 or any(value <= 0 or value % 10 for value in holds):
        raise ValueError("GIF requer 24 tempos positivos em múltiplos de 10 ms.")
    encoded = []
    # Usa a mesma paleta em todos os frames para evitar oscilação cromática causada pela quantização.
    for frame in frames:
        enlarged = frame.resize((frame.width * scale, frame.height * scale), Image.Resampling.NEAREST)
        encoded.append(enlarged.quantize(palette=palette, dither=Image.Dither.NONE))
    encoded[0].save(path, save_all=True, append_images=encoded[1:], duration=holds,
                    loop=0, disposal=2, optimize=False)
    with Image.open(path) as gif:
        decoded_durations, unique = [], set()
        # Inspeciona os frames realmente decodificados para conferir tempo e diversidade após a codificação.
        for index in range(gif.n_frames):
            gif.seek(index)
            decoded_durations.append(gif.info.get("duration", 0))
            unique.add(hashlib.sha256(gif.convert("RGB").tobytes()).hexdigest())
        return {"frames": gif.n_frames, "duration_ms": sum(decoded_durations), "unique_decoded_frames": len(unique),
                "loop": gif.info.get("loop"), "size": gif.size}


def build(out: Path) -> None:
    """Produz rig, cels e previews do primeiro idle local.

    `out`: diretório de saída sob calibração ou target; recebe camadas, quadros e documentação mecânica.
    Não altera a v11 nem exporta para apps/windows/assets. Falhas de preservação, margens ou arquivo propagam.
    """
    out = out.resolve()
    if not out.is_relative_to(CALIBRATION.resolve()) and not out.is_relative_to((ROOT / "target").resolve()):
        raise ValueError("Saída precisa estar na calibração ou target.")
    out.mkdir(parents=True, exist_ok=True)
    (out / "camadas").mkdir(exist_ok=True)
    neutral, source_info = neutral_image()
    layers, rig = split_layers(neutral)
    Image.fromarray(neutral).save(out / "referencia-neutra.png")
    # Persiste cada parte e sua máscara para revisão e futuras poses com o mesmo alinhamento.
    for name, pixels in layers.items():
        Image.fromarray(pixels).save(out / "camadas" / f"{name}.png")
        Image.fromarray(pixels[:, :, 3]).save(out / "camadas" / f"mascara-{name}.png")
    Image.fromarray((rig["root_weight"] * 255).astype(np.uint8)).save(out / "camadas/peso-pontas-chamas.png")
    Image.fromarray((rig["repair"] * 255).astype(np.uint8)).save(out / "camadas/mascara-reparo-oculto.png")
    times = np.r_[0, np.cumsum(DURATIONS)[:-1]] / sum(DURATIONS)
    # Usa o tempo acumulado real dos holds para manter a velocidade periódica apesar das durações desiguais.
    rendered = [render_frame(layers, rig, float(time), index) for index, time in enumerate(times)]
    end = render_frame(layers, rig, 1.0, 24)
    initial_exact = bool(np.array_equal(rendered[0]["personagem"], neutral))
    loop_exact = bool(np.array_equal(rendered[0]["personagem"], end["personagem"]))
    areas = [int((item["corpo"][:, :, 3] > 0).sum()) for item in rendered]
    drift = (max(areas) - min(areas)) / areas[0] * 100
    # Confere todos os frames contra Q00: posição e cor da base são fixas; o S só recebe luz, não deformação.
    base_fixed = all(np.array_equal(item["corpo"][210:], rendered[0]["corpo"][210:]) for item in rendered)
    s_fixed = all(np.array_equal(item["corpo"][116:210, :, 3], rendered[0]["corpo"][116:210, :, 3]) for item in rendered)
    roots = layers["chamas"].copy()
    roots[rig["root_weight"] > 0] = 0
    roots_attached, margins_clear = True, True
    # Confere que as raízes continuam visíveis após o mesmo movimento do pescoço e que nenhum quadro corta nas bordas.
    for index, item in enumerate(rendered):
        expected_roots = move_neck(roots, rig, float(times[index]) * math.tau)[:, :, 3] > 0
        roots_attached &= bool(np.all(item["chamas"][:, :, 3][expected_roots] > 0))
        alpha = item["personagem"][:, :, 3]
        margins_clear &= not bool(np.any(alpha[:8]) or np.any(alpha[-8:]) or np.any(alpha[:, :8]) or np.any(alpha[:, -8:]))
    if not initial_exact or not loop_exact or not base_fixed or not s_fixed or drift > 2 or not roots_attached or not margins_clear:
        raise RuntimeError("Falhou preservação do neutro, fechamento ou estabilidade anatômica.")
    part_frames = {}
    # Grava PNGs individuais e folhas de cada camada, todos no mesmo canvas e ordem Q00..Q23.
    for name in ("corpo", "olhos", "brasas", "chamas", "personagem"):
        directory = out / "quadros" / name
        directory.mkdir(parents=True, exist_ok=True)
        part_frames[name] = []
        for index, item in enumerate(rendered):
            frame = Image.fromarray(item[name])
            frame.save(directory / f"Q{index:02d}.png")
            part_frames[name].append(frame)
        save_sheet(part_frames[name], out / f"{name}-sheet-24q.png")
    with Image.open(CALIBRATION / "boitata-identidade-v10/mata-fonte.png") as loaded:
        background = loaded.convert("RGBA").resize((640, 360), Image.Resampling.NEAREST)
    scene_base = background.copy()
    stone = ImageDraw.Draw(scene_base)
    stone.polygon([(212, 296), (228, 290), (410, 291), (428, 297), (421, 310), (221, 312)],
                   fill="#111F28", outline="#081219")
    stone.polygon([(217, 296), (229, 290), (409, 291), (422, 297), (399, 302), (235, 303)], fill="#294333")
    stone.line([(232, 293), (263, 292), (279, 294)], fill="#476345")
    sprite_views, body_views, fire_views, scenes = [], [], [], []
    contact = Image.new("RGB", (1536, 1208), "#121820")
    draw_contact = ImageDraw.Draw(contact)
    # Monta a cena com a mesma linha de contato em todos os frames; partículas ficam atrás do personagem.
    for index, rgba in enumerate(part_frames["personagem"]):
        sprite_view = Image.new("RGBA", SIZE, "#121820")
        sprite_view.alpha_composite(rgba)
        sprite_views.append(sprite_view.convert("RGB"))
        body_view = Image.new("RGBA", SIZE, "#121820")
        # A prévia sem fogo mostra a anatomia, olho e brasas sem o VFX sobreposto.
        for name in ("corpo", "olhos", "brasas"):
            body_view.alpha_composite(part_frames[name][index])
        body_views.append(body_view.convert("RGB"))
        fire_view = Image.new("RGBA", SIZE, "#121820")
        fire_view.alpha_composite(part_frames["chamas"][index])
        fire_views.append(fire_view.convert("RGB"))
        frame = scene_base.copy()
        draw = ImageDraw.Draw(frame)
        phase = times[index] * math.tau
        # Nove esporos repetem trajetórias periódicas curtas; nenhum é sorteado novamente entre quadros.
        for particle in range(9):
            x = 60 + (particle * 61) % 520
            y = 65 + (particle * 43) % 205 + round(math.sin(phase + particle) * 2)
            intensity = (1 + math.sin(phase + particle * 1.8)) / 2
            draw.point((x, y), fill=(int(40 + 40 * intensity), int(100 + 90 * intensity), int(65 + 45 * intensity)))
        frame.alpha_composite(rgba, (192, 25))
        scenes.append(frame.convert("RGB"))
        tile = ((index % 6) * 256, (index // 6) * 302)
        contact.paste(sprite_views[-1], (tile[0], tile[1] + 14))
        draw_contact.text((tile[0] + 5, tile[1] + 1), f"Q{index:02d}", fill="#D4AF37")
    contact.save(out / "cels-contato-24q.png")
    character_palette = contact.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    background_palette = background.convert("RGB").quantize(colors=127, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    palette = Image.new("P", (1, 1))
    palette.putpalette(character_palette.getpalette()[:384] + background_palette.getpalette()[:381] + [18, 24, 32])
    gifs = {"sprite": save_gif(sprite_views, out / "boitata-idle.gif", palette),
            "sprite_3x": save_gif(sprite_views, out / "boitata-idle-3x.gif", palette, scale=3),
            "body_without_fire": save_gif(body_views, out / "corpo-sem-chamas.gif", palette, scale=2),
            "fire_only": save_gif(fire_views, out / "chamas-loop.gif", palette, scale=2),
            "scene": save_gif(scenes, out / "cena-idle.gif", palette)}
    layer_board = Image.new("RGB", (1024, 312), "#121820")
    layer_labels = ImageDraw.Draw(layer_board)
    # Mostra as quatro partes estáticas no mesmo enquadramento para conferir que não há cópias do corpo no VFX.
    for slot, name in enumerate(("corpo", "olhos", "brasas", "chamas")):
        layer = Image.fromarray(layers[name])
        layer_board.paste(layer, (slot * 256, 24), layer)
        layer_labels.text((slot * 256 + 8, 6), name.upper(), fill="#D4AF37")
    layer_board.save(out / "rig-camadas.png")
    scenes[0].save(out / "cena-idle-640.png")
    scenes[0].resize((2560, 1440), Image.Resampling.NEAREST).save(out / "cena-idle-qhd.png")
    key_strip = Image.new("RGB", (1280, 720))
    # Mostra inspiração, ápice, piscada e retorno em quatro fases sem depender apenas do leitor de GIF.
    for slot, index in enumerate((0, 10, 17, 22)):
        key_strip.paste(scenes[index], ((slot % 2) * 640, (slot // 2) * 360))
    key_strip.save(out / "cena-quatro-fases.png")
    eye_strip = Image.new("RGB", (480, 96), "#121820")
    # Amplia olho aberto, semicerrado, fechado e reaberto para avaliar a piscada sem reamostragem borrada.
    for slot, index in enumerate((15, 16, 17, 18, 19)):
        crop = sprite_views[index].crop((149, 75, 165, 91)).resize((96, 96), Image.Resampling.NEAREST)
        eye_strip.paste(crop, (slot * 96, 0))
    eye_strip.save(out / "piscada-cinco-fases.png")
    proof = {**source_info, "canvas": SIZE, "neutral_recomposition_exact": rig["reconstruction_exact"],
             "neutral_first_frame_exact": initial_exact, "periodic_boundary_exact": loop_exact,
             "body_area_variation_percent": round(drift, 4), "body_base_rgba_fixed": base_fixed,
             "central_S_alpha_fixed": s_fixed, "flame_roots_attached": roots_attached,
             "eight_pixel_margins_clear": margins_clear, "hidden_repair_pixels": rig["repair_pixels"],
             "durations_ms": DURATIONS, "gifs": gifs, "blink_frames": [16, 17, 18],
             "scope": "idle 2D deterministico; cabeca ate 1px; pontas do fogo ate 2px; sem inferencia de modelos"}
    (out / "build.json").write_text(json.dumps(proof, ensure_ascii=False, indent=2), encoding="utf-8")
    rig_public = {"source": str(SOURCE.relative_to(ROOT)), "canvas": SIZE, "contact_y": 268,
                  "neck_motion_zero_from_y": 116, "base_fixed_from_y": 210,
                  "eye_center": [157, 82], "layer_order": ["corpo", "olhos", "brasas", "chamas"],
                  "ember_seeds_xy": EMBER_SEEDS, "frames": 24, "duration_ms": sum(DURATIONS),
                  "timeline": [{"id": f"Q{index:02d}", "duration_ms": duration}
                               for index, duration in enumerate(DURATIONS)]}
    (out / "rig.json").write_text(json.dumps(rig_public, ensure_ascii=False, indent=2), encoding="utf-8")
    package_paths = sorted((out / "quadros").rglob("*.png")) + sorted((out / "camadas").glob("*.png"))
    package_paths += sorted(out.glob("*-sheet-24q.png"))
    package_paths += [out / name for name in ("rig.json", "build.json", "referencia-neutra.png")]
    with zipfile.ZipFile(out / "boitata-idle-quadros.zip", "w", compression=zipfile.ZIP_DEFLATED) as package:
        # Empacota apenas o rig e os cels alinhados; a pasta de quadros tem nomes estáveis Q00..Q23.
        for path in package_paths:
            package.write(path, path.relative_to(out))
    print(json.dumps(proof, ensure_ascii=False))


def main() -> None:
    """Recebe a pasta de revisão opcional, executa o gerador local e propaga falhas."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    build(args.out)


if __name__ == "__main__":
    main()
