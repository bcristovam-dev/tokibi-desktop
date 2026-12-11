"""Monta referência de difusão e revisão visual do Boitatá junto ao Curupira, fora do runtime."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageOps


ROOT = Path(__file__).resolve().parents[2]
CALIBRATION = ROOT / "previews-pixel-arts/tokibi-guardioes-brasil-arts/comfyui-calibracao"
DEFAULT_OUT = CALIBRATION / "boitata-identidade-v10"
DEFAULT_SOURCE = DEFAULT_OUT / "boitata-comfy-rgba.png"


def sprite(source: Image.Image, height: int) -> Image.Image:
    """Cria amostra de escala para revisão, sem alegar reconstrução da grade nativa.

    `source`: imagem RGBA emprestada, somente leitura; precisa conter pixels visíveis.
    `height`: altura desejada de entrada em pixels inteiros, positiva.
    Retorna nova imagem RGBA por NEAREST, preservando proporção. Não altera a origem.
    A redução de arte gerada exige revisão manual dos clusters antes de produção.
    """
    box = source.getbbox()
    if box is None or height <= 0:
        raise ValueError("A origem precisa ser visível e a altura positiva.")
    cropped = source.crop(box)
    width = max(1, round(cropped.width * height / cropped.height))
    return cropped.resize((width, height), Image.Resampling.NEAREST)


def render(source_path: Path, out: Path) -> None:
    """Compõe pranchas estáticas e estudo de iluminação, sem mover a anatomia.

    `source_path`: caminho de entrada para PNG RGBA, lido e fechado nesta função.
    `out`: diretório de saída de revisão; nunca pode estar no bundle de produção.
    Grava imagens, GIF e recibo local. Falhas de arquivo/Pillow propagam; não há rede.
    O GIF demonstra luz e ambiente, não animação corporal ou novas poses do Boitatá.
    """
    out = out.resolve()
    source_path = source_path.resolve()
    if not out.is_relative_to(CALIBRATION.resolve()) and not out.is_relative_to((ROOT / "target").resolve()):
        raise ValueError("A revisão deve ficar em previews da calibração ou target.")
    out.mkdir(parents=True, exist_ok=True)
    with Image.open(source_path) as loaded:
        source = loaded.convert("RGBA")
    source.save(out / "boitata-origem.png")
    # A entrada branca é somente para o VAE do ComfyUI; o sprite de revisão usa NEAREST.
    reference = Image.new("RGB", (896, 896), "white")
    contained = ImageOps.contain(source, (800, 800), Image.Resampling.LANCZOS)
    reference.paste(contained, ((896 - contained.width) // 2, (896 - contained.height) // 2), contained)
    reference.save(out / "boitata-entrada-proximo-passe-896.png")
    snake = sprite(source, 238)
    snake.save(out / "boitata-amostra-238.png")
    with Image.open(CALIBRATION / "animacao-corporal-v6/curupira-repouso.png") as loaded:
        curupira = loaded.convert("RGBA")
    curupira = curupira.crop(curupira.getbbox())
    with Image.open(DEFAULT_OUT / "mata-fonte.png") as loaded:
        background = loaded.convert("RGB").resize((640, 360), Image.Resampling.NEAREST).convert("RGBA")
    layer = Image.new("RGBA", (640, 360))
    snake_position = (170 - snake.width // 2, 293 - snake.height)
    layer.alpha_composite(snake, snake_position)
    # Mantém o Curupira existente em escala 1:1; apenas sua posição na prancha muda.
    layer.alpha_composite(curupira, (446 - curupira.width // 2, 293 - curupira.height))
    board = Image.new("RGBA", (640, 360), "#121820")
    board.alpha_composite(layer)
    labels = ImageDraw.Draw(board)
    labels.text((65, 325), "BOITATA - estudo de identidade", fill="#D4AF37")
    labels.text((410, 325), "CURUPIRA - referencia", fill="#D4AF37")
    board.convert("RGB").save(out / "comparacao-elenco-640.png")
    board.resize((1280, 720), Image.Resampling.NEAREST).convert("RGB").save(out / "comparacao-elenco-2x.png")
    pixels = np.array(layer)
    green = ((pixels[:, :, 1].astype(int) > pixels[:, :, 0].astype(int) * 1.25)
             & (pixels[:, :, 1].astype(int) > pixels[:, :, 2].astype(int) * 1.12)
             & (pixels[:, :, 1] > 145) & (pixels[:, :, 3] > 0))
    green[:, 350:] = False
    y_grid, x_grid = np.mgrid[:360, :640]
    frames: list[Image.Image] = []
    # Os 24 quadros variam somente brilho da chama e esporos de cena; pose e silhueta permanecem fixas.
    for index in range(24):
        phase = index / 24 * math.tau
        varying = pixels.copy()
        light = np.sin(phase + y_grid * 0.085 + x_grid * 0.03) * 7
        # Altera os três canais apenas na máscara emissiva; alfa, contorno e demais materiais não mudam.
        for channel, strength in ((0, 0.35), (1, 1.0), (2, 0.65)):
            values = varying[:, :, channel].astype(float)
            varying[:, :, channel][green] = np.clip(values[green] + light[green] * strength, 0, 255).astype(np.uint8)
        frame = background.copy()
        floor = ImageDraw.Draw(frame)
        # Duas bases de pedra assentam os personagens na mesma linha de contato, sem alterar seus pixels.
        for left, right in ((64, 276), (370, 525)):
            floor.polygon([(left, 295), (left + 15, 290), (right - 12, 291), (right, 296),
                           (right - 7, 308), (left + 9, 310)], fill="#111F28", outline="#081219")
            floor.polygon([(left + 4, 295), (left + 16, 290), (right - 13, 291), (right - 3, 296),
                           (right - 22, 300), (left + 20, 301)], fill="#294333")
            floor.line([(left + 15, 293), (left + 45, 292), (left + 61, 294)], fill="#476345")
            floor.line([(right - 57, 295), (right - 29, 293), (right - 14, 295)], fill="#3A583B")
        frame.alpha_composite(Image.fromarray(varying))
        draw = ImageDraw.Draw(frame)
        # Esporos discretos têm posições determinísticas e oscilação periódica, sem ruído aleatório entre quadros.
        for particle in range(10):
            x = 54 + (particle * 59) % 520
            y = 75 + (particle * 47) % 190 + round(math.sin(phase + particle) * 2)
            brightness = 0.5 + 0.5 * math.sin(phase + particle * 1.7)
            color = (int(35 + 60 * brightness), int(105 + 100 * brightness), int(65 + 50 * brightness))
            draw.point((x, y), fill=color)
        frames.append(frame.convert("RGB"))
    frames[0].save(out / "cena-estudo-640.png")
    frames[0].resize((2560, 1440), Image.Resampling.NEAREST).save(out / "cena-estudo-qhd.png")
    palette = frames[0].quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    # Compartilha a paleta do primeiro quadro para evitar troca de cores e pontilhamento entre fases.
    indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    indexed[0].save(out / "cena-estudo-luz.gif", save_all=True, append_images=indexed[1:],
                    duration=100, loop=0, optimize=False, disposal=2)
    strip = Image.new("RGB", (1280, 720))
    # A tira permite comparar quatro fases de iluminação com a mesma pose e enquadramento.
    for slot, index in enumerate((0, 6, 12, 18)):
        strip.paste(frames[index], ((slot % 2) * 640, (slot // 2) * 360))
    strip.save(out / "cena-quatro-fases.png")
    with Image.open(out / "cena-estudo-luz.gif") as reopened:
        durations = []
        # Reabre os quadros realmente gravados, acumulando duração e quantidade efetivas do GIF.
        for index in range(reopened.n_frames):
            reopened.seek(index)
            durations.append(reopened.info.get("duration", 0))
        gif_info = {"frames": reopened.n_frames, "duration_ms": sum(durations), "loop": reopened.info.get("loop")}
    receipt = {"source": str(source_path), "source_sha256": hashlib.sha256(source_path.read_bytes()).hexdigest(),
               "source_size": source.size, "sprite_sample_size": snake.size, "scene_size": [640, 360],
               "gif": gif_info, "scope": "estudo de identidade e luz; corpo estatico; sem aprovacao de producao"}
    (out / "build.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(receipt, ensure_ascii=False))


def main() -> None:
    """Lê caminhos CLI opcionais; produz revisão local e propaga falhas sem alterar fontes."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    render(args.source, args.out)


if __name__ == "__main__":
    main()
