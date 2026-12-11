"""Converte folhas de poses em cenas completas de vigília, caminhada e conjuração."""

from __future__ import annotations

import hashlib
import json
import math
import shutil
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[2]
CONCEPT_DIR = ROOT / "previews-pixel-arts" / "tokibi-guardioes-brasil-arts" / "lobo-guara-conceito-v1"
ART_DIR = ROOT / "previews-pixel-arts" / "tokibi-guardioes-brasil-arts" / "lobo-guara-animacao-v1"
TARGET_DIR = ROOT / "target" / "lobo-guara-animacao-v1"
FOREST_PATH = ROOT / "previews-pixel-arts" / "tokibi-guardioes-brasil-arts" / "comfyui-calibracao" / "boitata-identidade-v10" / "mata-fonte.png"
SOURCES = {
    "vigilia": CONCEPT_DIR / "vigilia-16q-imagegen-v1.png",
    "caminhada": CONCEPT_DIR / "caminhada-16q-imagegen-v1.png",
    "conjuracao": CONCEPT_DIR / "conjuracao-16q-imagegen-v1.png",
}
FRAME_SIZE = (256, 256)
SCENE_SIZE = (640, 360)
CHARACTER_ORIGIN = (320, 96)
FOOT_ROW = 248
FRAME_COUNT = 16
GRID = (4, 4)
PALETTE_COLORS = 48
OBSIDIAN = (11, 14, 17)
EMERALD_RAMP = ((0, 70, 52), (0, 104, 75), (0, 184, 148), (163, 255, 122))
SPELL_ORB_REGIONS = (
    (187, 91, 14, 13), (187, 92, 15, 14), (185, 120, 10, 10), (181, 132, 12, 12),
    (188, 124, 12, 12), (193, 130, 15, 14), (181, 110, 12, 12), (207, 105, 13, 13),
    (221, 97, 30, 31), (220, 96, 32, 32), (226, 85, 30, 25), (214, 95, 18, 15),
    (180, 124, 12, 12), (181, 125, 11, 11), (182, 120, 12, 12), (187, 91, 14, 13),
)


def sha256_file(path: Path) -> str:
    """Calcula o SHA-256 de uma fonte local para registrar a procedência.

    Parâmetros:
    - `path`: caminho de um arquivo PNG existente; somente leitura, mantido pelo projeto.

    Retorno: resumo hexadecimal SHA-256 com 64 caracteres.
    Efeitos: nenhum; erros de acesso e leitura são propagados.
    """
    return hashlib.sha256(path.read_bytes()).hexdigest()


def extract_cels(sheet_path: Path) -> list[Image.Image]:
    """Recorta 16 poses da folha 4×4, preservando alfa e a ordem de leitura.

    Parâmetros:
    - `sheet_path`: PNG RGBA de entrada, só leitura; precisa conter uma grade 4×4.

    Retorno: 16 imagens RGBA independentes na ordem da esquerda para a direita e de cima para baixo.
    Efeitos: nenhum arquivo é gravado; dimensões inválidas ou quadros vazios geram erro.
    """
    sheet = Image.open(sheet_path).convert("RGBA")
    width, height = sheet.size
    columns, rows = GRID
    if width < columns or height < rows:
        raise ValueError(f"Folha pequena demais para a grade 4×4: {sheet.size}.")

    cels: list[Image.Image] = []
    # As bordas proporcionais absorvem os pixels excedentes do gerador sem deslocar a grade seguinte.
    for index in range(FRAME_COUNT):
        column, row = index % columns, index // columns
        left = round(column * width / columns)
        right = round((column + 1) * width / columns)
        top = round(row * height / rows)
        bottom = round((row + 1) * height / rows)
        cel = sheet.crop((left, top, right, bottom))
        if cel.getchannel("A").getbbox() is None:
            raise ValueError(f"A pose {index:02d} está vazia em {sheet_path.name}.")
        cels.append(cel)
    return cels


def character_mask(cel: Image.Image) -> np.ndarray:
    """Separa o corpo do brilho esmeralda para medir escala e alinhamento.

    Parâmetros:
    - `cel`: imagem RGBA de um quadro; emprestada somente para leitura.

    Retorno: máscara booleana bidimensional do corpo, sem remover pixels do quadro original.
    Efeitos: nenhum; falha se não restar uma silhueta de personagem visível.
    """
    pixels = np.asarray(cel.convert("RGBA"))
    red = pixels[:, :, 0].astype(np.int16)
    green = pixels[:, :, 1].astype(np.int16)
    blue = pixels[:, :, 2].astype(np.int16)
    visible = pixels[:, :, 3] >= 128
    # Exclui a chama verde mais luminosa, mas preserva roupa escura e folhagens do manto.
    spell = (green > 95) & (green > red * 1.22) & (green > blue * 0.88)
    body = visible & ~spell
    if not np.any(body):
        raise ValueError("A máscara do personagem ficou vazia após separar a magia esmeralda.")
    return body


def body_bounds(cel: Image.Image) -> tuple[int, int, int, int]:
    """Mede a caixa do personagem sem usar o VFX para recentrar as poses.

    Parâmetros:
    - `cel`: quadro RGBA; é mantido e lido somente nesta chamada.

    Retorno: caixa semiaberta `(x0, y0, x1, y1)` em pixels da imagem de origem.
    Efeitos: nenhum; falha se não houver pixels de corpo.
    """
    ys, xs = np.where(character_mask(cel))
    return int(xs.min()), int(ys.min()), int(xs.max() + 1), int(ys.max() + 1)


def tint_conjuration_magic(cel: Image.Image, frame_index: int) -> tuple[Image.Image, int]:
    """Remapeia apenas a espiral bronze da conjuração para uma rampa esmeralda.

    Parâmetros:
    - `cel`: quadro RGBA já alinhado; é emprestado e permanece intacto.
    - `frame_index`: índice de `0` a `15`, usado para a janela espacial própria de cada pose.

    Retorno: novo cel RGBA e contagem de pixels alterados dentro da máscara espacial.
    Efeitos: muda matiz/saturação do VFX sem tocar pixels fora da janela e preserva cores de pele/pelo.
    """
    pixels = np.asarray(cel.convert("RGBA")).copy()
    red, green, blue, alpha = (pixels[:, :, channel].astype(np.int16) for channel in range(4))
    yy, xx = np.indices(alpha.shape)
    center_x, center_y, radius_x, radius_y = SPELL_ORB_REGIONS[frame_index]
    ellipse = ((xx - center_x) / radius_x) ** 2 + ((yy - center_y) / radius_y) ** 2 <= 1
    luminance = (red * 0.2126 + green * 0.7152 + blue * 0.0722)
    warm_magic = (
        (alpha >= 128)
        & ellipse
        & (luminance >= 60)
        & (green >= 35)
        & (red >= green * 0.7)
        & (red <= green * 1.5 + 12)
        & (green >= blue * 0.65)
    )
    ramps = (
        (luminance < 70, EMERALD_RAMP[0]),
        ((luminance >= 70) & (luminance < 112), EMERALD_RAMP[1]),
        ((luminance >= 112) & (luminance < 154), EMERALD_RAMP[2]),
        ((luminance >= 154) & (luminance < 202), (57, 226, 145)),
        (luminance >= 202, EMERALD_RAMP[3]),
    )
    recolored = 0
    # A rampa conserva níveis de sombra/realce do desenho e troca somente a cor bronze da magia.
    for brightness, color in ramps:
        mask = warm_magic & brightness
        recolored += int(np.count_nonzero(mask))
        pixels[mask, :3] = color
    return Image.fromarray(pixels, mode="RGBA"), recolored


def normalize_cels(cels_by_state: dict[str, list[Image.Image]]) -> tuple[dict[str, list[Image.Image]], dict[str, object]]:
    """Alinha corpo e pés em um canvas comum sem deformar proporções.

    Parâmetros:
    - `cels_by_state`: mapa de estados para 16 quadros RGBA cada; imagens emprestadas e não alteradas.

    Retorno: mapa de poses dos três estados em canvas 256×256 e recibo de escala/alinhamento.
    Efeitos: cria imagens novas com reamostragem NEAREST; interrompe se algum quadro cortar o corpo.
    """
    measurements: dict[str, list[tuple[int, int, int, int]]] = {}
    maximum_width = 0
    maximum_height = 0
    # Uma única passada mede todas as poses para que os três estados mantenham o mesmo tamanho de personagem.
    for state, cels in cels_by_state.items():
        if len(cels) != FRAME_COUNT:
            raise ValueError(f"O estado {state} contém {len(cels)} quadros, esperado: {FRAME_COUNT}.")
        boxes = [body_bounds(cel) for cel in cels]
        measurements[state] = boxes
        maximum_width = max(maximum_width, *(box[2] - box[0] for box in boxes))
        maximum_height = max(maximum_height, *(box[3] - box[1] for box in boxes))

    available_width = FRAME_SIZE[0] - 28
    available_height = FOOT_ROW - 12
    scale = min(available_width / maximum_width, available_height / maximum_height)
    normalized: dict[str, list[Image.Image]] = {}
    # A transformação inteira usa a caixa corporal; a magia continua no mesmo ponto relativo à mão.
    for state, cels in cels_by_state.items():
        normalized[state] = []
        for cel, box in zip(cels, measurements[state]):
            resized_size = (max(1, round(cel.width * scale)), max(1, round(cel.height * scale)))
            resized = cel.resize(resized_size, Image.Resampling.NEAREST)
            pixels = np.asarray(resized.convert("RGBA")).copy()
            pixels[:, :, 3] = np.where(pixels[:, :, 3] >= 128, 255, 0).astype(np.uint8)
            visible = pixels[:, :, 3] > 0
            pixels[~visible, :3] = OBSIDIAN
            crisp = Image.fromarray(pixels, mode="RGBA")

            center_x = (box[0] + box[2]) / 2
            ground_y = box[3] - 1
            offset = (
                round(FRAME_SIZE[0] / 2 - center_x * scale),
                round(FOOT_ROW - ground_y * scale),
            )
            canvas = Image.new("RGBA", FRAME_SIZE, (*OBSIDIAN, 0))
            canvas.alpha_composite(crisp, offset)
            measured = body_bounds(canvas)
            if measured[0] < 2 or measured[2] > FRAME_SIZE[0] - 2 or measured[3] > FOOT_ROW + 1:
                raise ValueError(f"A pose {state} cortou o corpo após o alinhamento: {measured}.")
            normalized[state].append(canvas)

    return normalized, {
        "frame_size": list(FRAME_SIZE),
        "scale_from_cel": round(scale, 6),
        "maximum_source_body_size": [maximum_width, maximum_height],
        "available_body_size": [available_width, available_height],
        "foot_row": FOOT_ROW,
        "source_bounds": {state: [list(box) for box in boxes] for state, boxes in measurements.items()},
    }


def apply_shared_palette(cels_by_state: dict[str, list[Image.Image]]) -> dict[str, list[Image.Image]]:
    """Aplica uma paleta comum de 48 cores sem dithering temporal.

    Parâmetros:
    - `cels_by_state`: RGBA 256×256 alinhados; emprestados e lidos sem mutação.

    Retorno: imagens RGBA novas com paleta compartilhada e alfa binário.
    Efeitos: nenhum arquivo é gravado; a paleta cobre todos os estados para evitar cintilação cromática.
    """
    states = list(cels_by_state)
    all_cels = [cel for state in states for cel in cels_by_state[state]]
    columns = 4
    rows = math.ceil(len(all_cels) / columns)
    atlas = Image.new("RGB", (FRAME_SIZE[0] * columns, FRAME_SIZE[1] * rows), OBSIDIAN)
    # A amostra combina todos os quadros em igualdade para que a paleta contemple também as poses abertas.
    for index, cel in enumerate(all_cels):
        matte = Image.new("RGBA", FRAME_SIZE, (*OBSIDIAN, 255))
        matte.alpha_composite(cel)
        atlas.paste(matte.convert("RGB"), ((index % columns) * FRAME_SIZE[0], (index // columns) * FRAME_SIZE[1]))
    # Reserva quatro entradas exatas para que o brilho esmeralda sobreviva à quantização compartilhada.
    palette_source = atlas.quantize(colors=PALETTE_COLORS - len(EMERALD_RAMP), method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    palette_values = palette_source.getpalette()[: (PALETTE_COLORS - len(EMERALD_RAMP)) * 3]
    palette_values.extend(channel for color in EMERALD_RAMP for channel in color)
    palette_values.extend([0] * (768 - len(palette_values)))
    palette_source.putpalette(palette_values)

    result: dict[str, list[Image.Image]] = {state: [] for state in states}
    # Reusa a paleta do atlas em todos os cels para que cobre, ouro, carvão e esmeralda não troquem de tom.
    index = 0
    for state in states:
        for cel in cels_by_state[state]:
            rgba = np.asarray(cel.convert("RGBA"))
            rgb = Image.fromarray(rgba[:, :, :3], mode="RGB")
            indexed = rgb.quantize(palette=palette_source, dither=Image.Dither.NONE)
            quantized = indexed.convert("RGBA")
            alpha = np.where(rgba[:, :, 3] >= 128, 255, 0).astype(np.uint8)
            quantized.putalpha(Image.fromarray(alpha, mode="L"))
            q = np.asarray(quantized).copy()
            q[alpha == 0, :3] = OBSIDIAN
            result[state].append(Image.fromarray(q, mode="RGBA"))
            index += 1
    if index != len(all_cels):
        raise AssertionError("A paleta não foi aplicada a todos os cels.")
    return result


def draw_forest_atmosphere(canvas: Image.Image, frame_index: int) -> Image.Image:
    """Acrescenta brisa e vagalumes discretos atrás do personagem na Mata.

    Parâmetros:
    - `canvas`: quadro RGBA 640×360 já com a Mata; emprestado para leitura.
    - `frame_index`: posição inteira de 0 a 15 no estado, em cels.

    Retorno: nova imagem RGBA com partículas alinhadas ao loop.
    Efeitos: acrescenta partículas pixeladas com alpha limitado; não toca no corpo.
    """
    phase = 2 * math.pi * frame_index / FRAME_COUNT
    layer = Image.new("RGBA", SCENE_SIZE, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    # Percorre quatro vagalumes em trajetórias curtas e fechadas, fora do rosto e das patas.
    for particle in range(4):
        angle = phase + particle * math.pi / 2
        x = round(414 + 58 * math.cos(angle))
        y = round(186 + 54 * math.sin(angle))
        size = 2 if particle % 2 == 0 else 3
        alpha = 175 + round(35 * (0.5 + 0.5 * math.sin(phase)))
        color = (163, 255, 122, alpha)
        draw.rectangle((x, y, x + size - 1, y + size - 1), fill=color)

    # As folhas percorrem curvas senoidais; a posição de Q15 continua Q00 sem teletransporte.
    for leaf in range(3):
        angle = phase + leaf * 2 * math.pi / 3
        x = round(300 + leaf * 28 + 16 * math.sin(angle))
        y = round(280 + 22 * math.cos(angle))
        draw.line((x, y, x + 3, y - 2), fill=(0, 184, 148, 185), width=2)
        draw.point((x + 1, y - 1), fill=(163, 255, 122, 215))
    return Image.alpha_composite(canvas, layer)


def draw_casting_seal(canvas: Image.Image, frame_index: int) -> Image.Image:
    """Desenha o selo de conjuração no chão antes de compor o corpo.

    Parâmetros:
    - `canvas`: quadro RGBA 640×360 com a Mata; é lido e permanece intacto.
    - `frame_index`: índice do cel `0..15`, que determina a abertura do selo.

    Retorno: nova imagem RGBA com arcos, marcas e luz em pixel art.
    Efeitos: intensidade cresce antes do disparo e dissipa na recuperação.
    """
    intensity = (0, 18, 35, 70, 115, 165, 210, 245, 255, 230, 180, 135, 90, 55, 24, 0)[frame_index]
    if intensity == 0:
        return canvas.copy()
    cx = CHARACTER_ORIGIN[0] + FRAME_SIZE[0] // 2
    cy = CHARACTER_ORIGIN[1] + FOOT_ROW + 2
    alpha = round(intensity * 0.72)
    overlay = Image.new("RGBA", SCENE_SIZE, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    rotation = frame_index * 11
    # Quatro arcos separados formam o círculo rúnico sem um halo chapado sob as patas.
    for offset in (0, 90, 180, 270):
        start = (offset + rotation) % 360
        end = start + 54
        draw.arc((cx - 54, cy - 13, cx + 54, cy + 13), start=start, end=end, fill=(0, 184, 148, alpha), width=2)
    # As quatro marcas quadradas pulsam na mesma fase da preparação e desaparecem após o impacto.
    for mark in range(4):
        angle = 2 * math.pi * mark / 4 + math.radians(rotation)
        x = round(cx + 45 * math.cos(angle))
        y = round(cy + 8 * math.sin(angle))
        draw.rectangle((x - 1, y - 1, x + 1, y + 1), fill=(163, 255, 122, alpha))
    return Image.alpha_composite(canvas, overlay)


def compose_scene(background: Image.Image, cel: Image.Image, state: str, frame_index: int) -> Image.Image:
    """Cria um quadro da cena viva com personagem corporal e efeitos em planos separados.

    Parâmetros:
    - `background`: fundo RGB 640×360 da Mata; emprestado para leitura.
    - `cel`: personagem RGBA 256×256, completo, com posição e pés alinhados.
    - `state`: `vigilia`, `caminhada` ou `conjuracao`; escolhe as camadas procedurais da cena.
    - `frame_index`: índice inteiro de 0 a 15 no ciclo, também usado para fechar efeitos.

    Retorno: quadro RGB 640×360; o personagem é o foco e o fundo não muda de escala entre cels.
    Efeitos: nenhuma fonte é modificada; a composição usa camadas transitórias em memória.
    """
    scene = background.convert("RGBA")
    if state in {"vigilia", "caminhada"}:
        scene = draw_forest_atmosphere(scene, frame_index)
    elif state == "conjuracao":
        scene = draw_casting_seal(scene, frame_index)
    else:
        raise ValueError(f"Estado de cena desconhecido: {state}.")

    # A sombra ocupa uma linha fixa; ela não acompanha cada deslocamento do tronco.
    shadow = Image.new("RGBA", SCENE_SIZE, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).ellipse((CHARACTER_ORIGIN[0] + 40, 342, CHARACTER_ORIGIN[0] + 215, 350), fill=(4, 9, 12, 145))
    scene = Image.alpha_composite(scene, shadow)
    scene.alpha_composite(cel, CHARACTER_ORIGIN)
    return scene.convert("RGB")


def make_palette(sprites: list[Image.Image], background: Image.Image) -> Image.Image:
    """Monta paleta GIF que protege o personagem e reutiliza cores do fundo.

    Parâmetros:
    - `sprites`: coleção RGBA de poses alinhadas; lida sem alteração.
    - `background`: RGB 640×360 da cena, redimensionado antes da chamada.

    Retorno: imagem P 1×1 que contém 64 cores de personagem e 192 cores do cenário.
    Efeitos: nenhum arquivo é gravado; a mesma paleta é usada por todos os quadros.
    """
    sprite_atlas = Image.new("RGB", (FRAME_SIZE[0] * 4, FRAME_SIZE[1] * 4), OBSIDIAN)
    # Distribui as poses no atlas para que as cores de braços e mantos abertos participem da paleta.
    for index, sprite in enumerate(sprites):
        matte = Image.new("RGBA", FRAME_SIZE, (*OBSIDIAN, 255))
        matte.alpha_composite(sprite)
        sprite_atlas.paste(matte.convert("RGB"), ((index % 4) * FRAME_SIZE[0], (index // 4) * FRAME_SIZE[1]))
    sprite_palette = sprite_atlas.quantize(colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).getpalette()[:64 * 3]
    background_palette = background.quantize(colors=192, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).getpalette()[:192 * 3]
    palette = Image.new("P", (1, 1))
    palette.putpalette(sprite_palette + background_palette)
    return palette


def save_scene_gif(frames: list[Image.Image], destination: Path, durations: list[int], palette: Image.Image) -> dict[str, object]:
    """Grava e reabre um GIF de 16 quadros para registrar tempo e fechamento.

    Parâmetros:
    - `frames`: imagens RGB 640×360 em ordem cronológica, sem quadro faltante.
    - `destination`: caminho final dentro da pasta de revisão; pode substituir uma revisão anterior.
    - `durations`: 16 tempos em milissegundos, múltiplos de 10 e positivos.
    - `palette`: paleta P comum gerada por `make_palette`, mantida pelo chamador.

    Retorno: dimensões, quadros distintos, duração total e repetição relidos do GIF.
    Efeitos: grava loop infinito sem dithering; falha se o decoder não confirmar os metadados.
    """
    if len(frames) != FRAME_COUNT or len(durations) != FRAME_COUNT:
        raise ValueError("A cena precisa de 16 imagens e 16 tempos de exposição.")
    if any(frame.size != SCENE_SIZE for frame in frames) or any(time <= 0 or time % 10 for time in durations):
        raise ValueError("Tamanho da cena ou tempo de quadro inválido; use 640×360 e múltiplos de 10 ms.")
    indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    indexed[0].save(
        destination,
        save_all=True,
        append_images=indexed[1:],
        duration=durations,
        loop=0,
        disposal=2,
        optimize=False,
    )

    hashes: list[str] = []
    actual_durations: list[int] = []
    with Image.open(destination) as decoded:
        # Percorre a saída realmente decodificada até o fim, sem confiar apenas na lista entregue ao encoder.
        for frame_index in range(decoded.n_frames):
            decoded.seek(frame_index)
            hashes.append(hashlib.sha256(decoded.convert("RGB").tobytes()).hexdigest())
            actual_durations.append(int(decoded.info.get("duration", 0)))
        if decoded.n_frames != FRAME_COUNT or decoded.info.get("loop") != 0 or actual_durations != durations:
            raise AssertionError(f"GIF não preservou quadros/duração/loop: {destination.name}.")
        return {
            "size": list(decoded.size),
            "frames": decoded.n_frames,
            "unique_frames": len(set(hashes)),
            "duration_ms": sum(actual_durations),
            "loop": decoded.info.get("loop"),
            "durations_ms": actual_durations,
        }


def save_sprite_outputs(state: str, cels: list[Image.Image], durations: list[int], background: Image.Image, palette: Image.Image) -> dict[str, object]:
    """Salva os cels, folhas de revisão e cena estática/animada de um estado.

    Parâmetros:
    - `state`: nome estável `vigilia`, `caminhada` ou `conjuracao`, usado em caminhos e composição.
    - `cels`: 16 imagens RGBA 256×256 com paleta e alfa binário.
    - `durations`: 16 tempos em ms, com timing mais longo nas pausas e retorno.
    - `background`: Mata RGB 640×360 emprestada para todas as cenas deste estado.
    - `palette`: paleta P compartilhada entre os três estados e o fundo.

    Retorno: recibo com metadados dos arquivos e da animação corporal.
    Efeitos: cria PNGs/GIFs na pasta de artes e quadros individuais por estado.
    """
    state_dir = ART_DIR / state
    frames_dir = state_dir / "quadros"
    frames_dir.mkdir(parents=True, exist_ok=True)
    sheet = Image.new("RGBA", (FRAME_SIZE[0] * 4, FRAME_SIZE[1] * 4), (0, 0, 0, 0))
    contact = Image.new("RGB", (FRAME_SIZE[0] * 4, FRAME_SIZE[1] * 4 + 28), OBSIDIAN)
    label_font = ImageFont.truetype("C:/Windows/Fonts/consola.ttf", 13)
    scene_frames: list[Image.Image] = []
    # Armazena cada desenho inteiro como cel e mantém a mesma âncora entre a folha e a cena.
    for index, cel in enumerate(cels):
        cel.save(frames_dir / f"Q{index:02d}.png", optimize=True)
        sheet.alpha_composite(cel, ((index % 4) * FRAME_SIZE[0], (index // 4) * FRAME_SIZE[1]))
        matte = Image.new("RGBA", FRAME_SIZE, (*OBSIDIAN, 255))
        matte.alpha_composite(cel)
        contact.paste(matte.convert("RGB"), ((index % 4) * FRAME_SIZE[0], (index // 4) * FRAME_SIZE[1]))
        draw = ImageDraw.Draw(contact)
        draw.text(((index % 4) * FRAME_SIZE[0] + 5, (index // 4) * FRAME_SIZE[1] + FRAME_SIZE[1] - 18), f"Q{index:02d}", fill="#D4AF37", font=label_font)
        scene_frames.append(compose_scene(background, cel, state, index))
    sheet.save(state_dir / "sprite-sheet-16q-256.png", optimize=True)
    contact.save(state_dir / "contato-16q.png", optimize=True)

    scene_gif = state_dir / "cena-640x360.gif"
    gif_report = save_scene_gif(scene_frames, scene_gif, durations, palette)
    scene_frames[0].save(state_dir / "cena-640x360.png", optimize=True)
    scene_frames[0].resize((2560, 1440), Image.Resampling.NEAREST).save(state_dir / "cena-qhd-2560x1440.png", optimize=True)
    key_sheet = Image.new("RGB", (SCENE_SIZE[0] * 2, SCENE_SIZE[1] * 2), OBSIDIAN)
    # Registra os quatro atos em duas linhas para comparação visual sem depender do player GIF.
    for cell, index in enumerate((0, 4, 8, 12)):
        key_sheet.paste(scene_frames[index], ((cell % 2) * SCENE_SIZE[0], (cell // 2) * SCENE_SIZE[1]))
    key_sheet.save(state_dir / "cena-quatro-atos.png", optimize=True)

    rgba = [np.asarray(cel.convert("RGBA")) for cel in cels]
    alpha_sets = [set(int(value) for value in np.unique(frame[:, :, 3])) for frame in rgba]
    body_hashes = {hashlib.sha256(frame.tobytes()).hexdigest() for frame in rgba}
    area = [int(np.count_nonzero(frame[:, :, 3])) for frame in rgba]
    closed = np.array_equal(rgba[0], rgba[-1])
    if not all(alpha.issubset({0, 255}) for alpha in alpha_sets):
        raise AssertionError(f"Alfa não binário no estado {state}.")
    if not closed:
        raise AssertionError(f"O último cel de {state} não fecha exatamente com Q00.")
    if len(body_hashes) < 12:
        raise AssertionError(f"Variação corporal insuficiente em {state}: {len(body_hashes)} quadros únicos.")

    return {
        "state": state,
        "sprite_sheet": str((state_dir / "sprite-sheet-16q-256.png").relative_to(ROOT)),
        "scene_gif": str(scene_gif.relative_to(ROOT)),
        "scene_gif_report": gif_report,
        "body_unique_cels": len(body_hashes),
        "loop_closes_exactly": closed,
        "alpha_binary": True,
        "body_area_min": min(area),
        "body_area_max": max(area),
        "body_area_variation_percent": round(100 * (max(area) - min(area)) / np.mean(area), 3),
        "durations_ms": durations,
    }


def build() -> None:
    """Prepara vigília, caminhada e conjuração e registra a validação visual.

    Parâmetros: nenhum; caminhos de origem e saída pertencem ao escopo deste personagem.
    Retorno: nenhum.
    Efeitos: grava PNGs/GIFs de revisão e `target/lobo-guara-animacao-v1/receipt.json`;
    não altera fontes do conceito, chama rede ou exporta arquivos ao runtime.
    """
    ART_DIR.mkdir(parents=True, exist_ok=True)
    TARGET_DIR.mkdir(parents=True, exist_ok=True)
    cels_by_state = {state: extract_cels(path) for state, path in SOURCES.items()}
    normalized, alignment_report = normalize_cels(cels_by_state)
    spell_recolor_counts: list[int] = []
    # A correção de matiz é local à espiral; o cabelo, o pelo e o bordado permanecem na paleta original.
    original_conjuration = normalized["conjuracao"]
    normalized["conjuracao"] = []
    for frame_index, cel in enumerate(original_conjuration):
        recolored_cel, recolored_pixels = tint_conjuration_magic(cel, frame_index)
        normalized["conjuracao"].append(recolored_cel)
        spell_recolor_counts.append(recolored_pixels)
    pixel_cels = apply_shared_palette(normalized)
    closure_reports: dict[str, int] = {}
    # Troca o último desenho pelo primeiro para que o loop feche sem salto, depois da recuperação.
    for state, cels in pixel_cels.items():
        first = np.asarray(cels[0].convert("RGBA"))
        last = np.asarray(cels[-1].convert("RGBA"))
        closure_reports[state] = int(np.count_nonzero(np.any(first != last, axis=2)))
        cels[-1] = cels[0].copy()
    background = Image.open(FOREST_PATH).convert("RGB").resize(SCENE_SIZE, Image.Resampling.LANCZOS)
    palette = make_palette([cel for state in pixel_cels for cel in pixel_cels[state]], background)

    sources_dir = ART_DIR / "fontes"
    sources_dir.mkdir(parents=True, exist_ok=True)
    source_hashes: dict[str, str] = {}
    # Copia as folhas aprovadas para que o pacote de animação seja revisável sem depender da pasta de conceito.
    for state, source_path in SOURCES.items():
        shutil.copy2(source_path, sources_dir / source_path.name)
        source_hashes[state] = sha256_file(source_path)
    background_hash = sha256_file(FOREST_PATH)

    timings = {
        "vigilia": [150, 120, 130, 170, 100, 120, 150, 130, 150, 120, 140, 180, 170, 150, 140, 180],
        "caminhada": [100, 100, 90, 80, 100, 100, 90, 80, 100, 100, 90, 80, 100, 100, 90, 80],
        "conjuracao": [120, 100, 100, 90, 100, 80, 70, 60, 60, 70, 80, 100, 110, 120, 140, 160],
    }
    manifest = {
        "scene_layers": [
            "mata-fundo",
            "brisa-e-vagalumes-atras-do-personagem-vigilia-e-caminhada",
            "selo-esmeralda-sob-os-pes-conjuracao",
            "sombra-de-contato",
            "cel-corporal-completo-16q-inclui-orbe-da-mao",
        ],
        "layer_notes": {
            "orbe-da-mao": "integrado aos cels corporais; núcleo remapeado para esmeralda, acompanha braço e postura, halo ouro antigo preservado",
            "selo-esmeralda-sob-os-pes": "camada procedural separada; aparece somente durante conjuração",
            "vfx-de-cena": "brisa e vagalumes ficam atrás do personagem nos estados vigilia e caminhada",
        },
        "character_canvas": list(FRAME_SIZE),
        "scene_canvas": list(SCENE_SIZE),
        "character_origin": list(CHARACTER_ORIGIN),
        "foot_row": FOOT_ROW,
        "character_animation_model": "cels corporais completos; cada pose foi desenhada como quadro próprio, sem deformação de malha",
        "states": list(pixel_cels),
    }
    (ART_DIR / "camadas-da-cena.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    results: dict[str, object] = {}
    # Renderiza os três estados contra a mesma paleta e o mesmo fundo para garantir escala e cor coerentes.
    for state, cels in pixel_cels.items():
        results[state] = save_sprite_outputs(state, cels, timings[state], background, palette)

    receipt = {
        "source_images": {state: {"path": str(SOURCES[state].relative_to(ROOT)), "sha256": source_hashes[state]} for state in SOURCES},
        "background_path": str(FOREST_PATH.relative_to(ROOT)),
        "background_sha256": background_hash,
        "alignment": alignment_report,
        "source_loop_closure_changed_pixels": closure_reports,
        "conjuration_spell_pixels_recolored": spell_recolor_counts,
        "palette_colors": PALETTE_COLORS,
        "stages": results,
        "scene_scope": "os cels corporais movem tronco, braços, pernas, cabeça, manto e cauda; cada GIF é um loop completo",
        "runtime_export": False,
    }
    (TARGET_DIR / "receipt.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(receipt, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    build()
