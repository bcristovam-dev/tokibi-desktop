"""Monta pranchas e uma cena ambiente de calibração, sem exportar ativos ao app."""

import math
import shutil
import textwrap
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "target/comfyui-calibration-20261128"
OUT = ROOT / "previews-pixel-arts/tokibi-guardioes-brasil-arts/comfyui-calibracao"


def labeled_grid(names, columns, cell, destination):
    """Compõe os PNGs `names` (entrada lista de nomes em RAW), em `columns`
    colunas positivas e células `cell` (largura/altura em px). Salva em `destination`
    (entrada Path de preview), preservando a proporção e os originais. Sem retorno.
    """
    rows = math.ceil(len(names) / columns)
    width, height = cell
    sheet = Image.new("RGB", (columns * width, rows * (height + 44)), "#0B0E11")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype("C:/Windows/Fonts/consola.ttf", 14)
    # Percorre cada candidato uma vez e o encaixa na célula correspondente, sem recorte.
    for index, name in enumerate(names):
        image = Image.open(RAW / name).convert("RGBA")
        image.thumbnail((width, height), Image.Resampling.BOX)
        x = (index % columns) * width
        y = (index // columns) * (height + 44)
        sheet.paste(image, (x + (width - image.width) // 2, y), image)
        label = Path(name).name.replace("_9_0.png", "").replace("_", " ")
        draw.multiline_text((x + 12, y + height + 5), textwrap.fill(label, width=max(24, (width - 24) // 8)), font=font, fill="#D4AF37")
    sheet.save(destination)


def build_scene(background, guardian=None):
    """Gera uma cena de 24 quadros com vaga-lumes procedurais. `background`
    é entrada Path RGB; `guardian` é entrada Path RGBA opcional, sem pose animada.
    Salva PNG 1x/QHD, GIF e tira de quatro atos. Corpo estático é explicitamente
    uma demonstração de composição, sem alegar animação de personagem por IA.
    """
    base = Image.open(background).convert("RGB").resize((640, 360), Image.Resampling.BOX)
    if guardian is not None:
        sprite = Image.open(guardian).convert("RGBA")
        bounds = sprite.getbbox()
        if bounds:
            sprite = sprite.crop(bounds)
            sprite.thumbnail((170, 230), Image.Resampling.LANCZOS)
            base.paste(sprite, (320 - sprite.width // 2, 345 - sprite.height), sprite)
    palette = base.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    frames = []
    # Fecha um período de 24 amostras; as trajetórias usam seno/cosseno para não saltar no loop.
    for frame in range(24):
        current = base.copy()
        draw = ImageDraw.Draw(current)
        # As oito partículas mantêm âncoras fixas e se movem no máximo 3 px no grid lógico.
        for particle in range(8):
            phase = 2 * math.pi * frame / 24 + particle
            x = 70 + particle * 70 + round(3 * math.sin(phase))
            y = 180 + particle % 3 * 40 + round(2 * math.cos(phase))
            draw.point((x, y), fill="#A3FF7A" if math.sin(phase) > 0 else "#00B894")
        frames.append(current.quantize(palette=palette, dither=Image.Dither.NONE))
    frames[0].save(OUT / "cena-mata-estatica-640x360.png")
    frames[0].resize((2560, 1440), Image.Resampling.NEAREST).save(OUT / "cena-mata-qhd.png")
    frames[0].save(OUT / "cena-mata-ambiente.gif", save_all=True, append_images=frames[1:], duration=100, loop=0, optimize=False, disposal=2)
    strip = Image.new("RGB", (1280, 720), "#0B0E11")
    # Mostra quatro instantes distintos do GIF para permitir inspeção independente do leitor animado.
    for index, frame in enumerate([0, 6, 12, 18]):
        strip.paste(frames[frame].convert("RGB"), ((index % 2) * 640, (index // 2) * 360))
    strip.save(OUT / "cena-mata-quatro-atos.png")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    backgrounds = [f"mata_lora_{weight:02d}_9_0.png" for weight in (0, 12, 16, 20)]
    characters = [f"curupira_lora_{weight:02d}_9_0.png" for weight in (30, 38, 46)]
    if all((RAW / name).exists() for name in backgrounds):
        labeled_grid(backgrounds, 2, (640, 360), OUT / "comparacao-mata.png")
    if all((RAW / name).exists() for name in characters):
        labeled_grid(characters, 3, (448, 448), OUT / "comparacao-curupira.png")
    if (RAW / "mata_pixel_16_9_0.png").exists():
        labeled_grid(["mata_lora_16_9_0.png", "mata_pixel_16_9_0.png"], 2, (640, 360), OUT / "comparacao-direcao-mata.png")
    poses = sorted((RAW / "pose-run").glob("*_9_0.png"))
    if poses:
        labeled_grid([str(path.relative_to(RAW)) for path in poses], min(4, len(poses)), (384, 384), OUT / "comparacao-poses-experimentais.png")
        # Espelha somente PNGs e seus grafos de ensaios efetivamente concluídos, sem copiar recibos ou logs.
        for path in poses:
            shutil.copy2(path, OUT / path.name)
            graph = path.with_name(path.name.replace("_9_0.png", ".api.json"))
            if graph.exists():
                shutil.copy2(graph, OUT / graph.name)
    if (RAW / "mata_lora_16_9_0.png").exists():
        cutout = RAW / "curupira-reference-alpha.png"
        build_scene(RAW / "mata_lora_16_9_0.png", cutout if cutout.exists() else None)
