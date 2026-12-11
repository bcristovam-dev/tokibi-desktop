"""Gera a revisão pixel-grid e a cena estática/animada do Lobo-Guará."""

from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[2]
ART_DIR = ROOT / "previews-pixel-arts" / "tokibi-guardioes-brasil-arts" / "lobo-guara-conceito-v1"
SOURCE = ROOT / "target" / "lobo-guara-conceito-v1" / "comfy" / "lobo-guara-rgba.png"
FOREST = ROOT / "previews-pixel-arts" / "tokibi-guardioes-brasil-arts" / "comfyui-calibracao" / "boitata-identidade-v10" / "mata-fonte.png"


def sha256_file(path: Path) -> str:
    """Calcula o SHA-256 de um arquivo para ligar a revisão à fonte exata.

    Parâmetros:
    - `path`: arquivo local PNG que será lido integralmente; não é alterado.

    Retorno: digest hexadecimal minúsculo de 64 caracteres.
    Efeitos: somente leitura; propaga erros de acesso ou leitura.
    """
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build_pixel_sprite(source_path: Path, native_size: tuple[int, int] = (160, 240)) -> tuple[Image.Image, dict[str, object]]:
    """Converte o recorte ComfyUI para uma grade 1:1 limpa e controlada.

    Parâmetros:
    - `source_path`: PNG RGBA 640×960 devolvido pelo RMBG; só leitura.
    - `native_size`: caixa final 1:1 em pixels; o padrão 160×240 preserva a
      proporção do personagem e reserva seis pixels de margem vertical.

    Retorno: sprite RGBA quantizado com alfa binário e recibo de dimensões/paleta.
    Efeitos: nenhum arquivo é gravado; falha se o alfa não delimitar um personagem.
    """
    source = Image.open(source_path).convert("RGBA")
    source_array = np.asarray(source).copy()
    source_array[:, :, 3] = np.where(source_array[:, :, 3] >= 128, 255, 0).astype(np.uint8)
    clean = Image.fromarray(source_array, mode="RGBA")
    bounds = clean.getchannel("A").getbbox()
    if bounds is None:
        raise ValueError("O RMBG não retornou uma região visível para o Lobo-Guará.")

    cropped = clean.crop(bounds)
    width, height = native_size
    safe_width, safe_height = width - 12, height - 12
    scale = min(safe_width / cropped.width, safe_height / cropped.height)
    fitted_size = (round(cropped.width * scale), round(cropped.height * scale))
    fitted = cropped.resize(fitted_size, Image.Resampling.NEAREST)
    sprite = Image.new("RGBA", native_size, (11, 14, 17, 0))
    position = ((width - fitted.width) // 2, (height - fitted.height) // 2)
    sprite.alpha_composite(fitted, position)

    pixels = np.asarray(sprite).copy()
    visible = pixels[:, :, 3] > 0
    pixels[~visible, :3] = (11, 14, 17)
    rgb = Image.fromarray(pixels[:, :, :3], mode="RGB")
    indexed = rgb.quantize(colors=48, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    quantized = indexed.convert("RGBA")
    quantized.putalpha(sprite.getchannel("A"))
    quantized_array = np.asarray(quantized)
    visible_flat = quantized_array[:, :, 3].reshape(-1) > 0
    palette_count = len(set(tuple(rgb_value) for rgb_value in quantized_array[:, :, :3].reshape(-1, 3)[visible_flat]))

    return quantized, {
        "source_size": list(source.size),
        "source_alpha_bounds": list(bounds),
        "native_size": list(native_size),
        "fitted_size": list(fitted_size),
        "fitted_position": list(position),
        "alpha_values": sorted(int(value) for value in np.unique(np.asarray(quantized)[:, :, 3])),
        "visible_rgb_colors": palette_count,
    }


def compose_scene_frame(
    forest: Image.Image,
    sprite: Image.Image,
    frame_index: int,
    orb_center: tuple[int, int],
) -> Image.Image:
    """Compõe uma cena da Mata com corpo firme e fagulhas discretas na esfera.

    Parâmetros:
    - `forest`: fundo RGB 640×360 preparado pelo chamador; emprestado para leitura.
    - `sprite`: personagem RGBA 160×240 ou 80×120; emprestado para leitura.
    - `frame_index`: quadro entre 0 e 23 que define fase da luz e das fagulhas.
    - `orb_center`: centro inteiro da magia na cena, em pixels; deve ficar dentro
      da caixa 640×360.

    Retorno: quadro RGB 640×360 sem mutar a floresta, o sprite ou os argumentos.
    Efeitos: nenhum; o corpo permanece imóvel e somente elementos de VFX variam.
    """
    canvas = forest.convert("RGBA")
    glow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(glow)
    phase = 2 * math.pi * (frame_index % 24) / 24
    cx, cy = orb_center
    # Mantém três anéis concêntricos discretos; a fase altera apenas a intensidade, não a posição da magia.
    pulse = round(8 * (0.5 + 0.5 * math.sin(phase)))
    for radius, color, base_alpha in ((26, (0, 90, 63), 22), (18, (0, 184, 148), 30), (10, (73, 235, 178), 36)):
        draw.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=(*color, min(80, base_alpha + pulse)))
    canvas = Image.alpha_composite(canvas, glow)

    # Quatro fagulhas percorrem trajetórias inteiras curtas e repetíveis em torno da esfera.
    sparks = ((0, -14, 8), (6, 18, 4), (12, -20, -5), (18, 13, -12))
    for start, offset_x, offset_y in sparks:
        age = (frame_index - start) % 24
        if age < 7:
            x = cx + offset_x + ((age + start) % 3 - 1)
            y = cy + offset_y - age * 2
            size = 3 if age < 3 else 2 if age < 6 else 1
            color = (163, 255, 122) if age < 4 else (0, 184, 148)
            draw.rectangle((x, y, x + size - 1, y + size - 1), fill=(*color, 255))

    canvas.alpha_composite(sprite, (420, 108))
    return canvas.convert("RGB")


def save_scene_gif(frames: list[Image.Image], output: Path) -> dict[str, object]:
    """Salva o loop de cena com uma paleta partilhada e sem dithering temporal.

    Parâmetros:
    - `frames`: lista ordenada de 24 imagens RGB 640×360, já no mesmo enquadramento.
    - `output`: caminho do GIF de revisão; será criado ou substituído na pasta de artes.

    Retorno: dimensões, quadros decodificados, duração e modo de repetição relidos do GIF.
    Efeitos: grava 24 quadros de 90 ms (2,16 s), loop infinito e disposição 2.
    """
    if len(frames) != 24 or any(frame.size != (640, 360) for frame in frames):
        raise ValueError("A cena precisa de 24 quadros RGB de 640×360 px.")
    palette = frames[0].quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    # Reutiliza exatamente a primeira paleta para que a cor dos fundos não pisque entre quadros.
    indexed_frames = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    indexed_frames[0].save(
        output,
        save_all=True,
        append_images=indexed_frames[1:],
        duration=[90] * len(indexed_frames),
        loop=0,
        disposal=2,
        optimize=False,
    )
    with Image.open(output) as saved:
        durations: list[int] = []
        # Soma o tempo por quadro efetivamente decodificado, incluindo holds mesclados pelo encoder.
        for _frame in iter_frames(saved):
            durations.append(int(saved.info.get("duration", 0)))
        return {
            "size": list(saved.size),
            "frames": len(durations),
            "duration_ms": sum(durations),
            "loop": saved.info.get("loop"),
        }


def iter_frames(image: Image.Image):
    """Percorre os quadros decodificados para contar o conteúdo realmente salvo.

    Parâmetros:
    - `image`: imagem GIF aberta pelo chamador; permanece sob responsabilidade do chamador.

    Retorno: iterador sobre quadros RGB decodificados; não altera o GIF de origem.
    Efeitos: somente leitura; usa o cursor de quadros do objeto de imagem.
    """
    # O iterador avança até o Pillow sinalizar o último quadro e respeita o cursor do GIF aberto.
    for frame_index in range(getattr(image, "n_frames", 1)):
        image.seek(frame_index)
        yield image.convert("RGB")


def main() -> None:
    """Gera sprite 1:1/4×, estudos de cena e evidência mecânica para revisão.

    Parâmetros: nenhum; as fontes e destinos são caminhos fixos deste escopo de artes.
    Retorno: nenhum.
    Efeitos: grava PNGs e GIF no diretório de revisão e um recibo JSON em `target/`.
    """
    ART_DIR.mkdir(parents=True, exist_ok=True)
    TARGET = ROOT / "target" / "lobo-guara-conceito-v1"
    TARGET.mkdir(parents=True, exist_ok=True)

    sprite, sprite_info = build_pixel_sprite(SOURCE)
    native_path = ART_DIR / "lobo-guara-sprite-160x240.png"
    preview_path = ART_DIR / "lobo-guara-sprite-640x960.png"
    sprite.save(native_path, optimize=True)
    sprite.resize((640, 960), Image.Resampling.NEAREST).save(preview_path, optimize=True)

    matte = Image.new("RGBA", sprite.size, (18, 22, 29, 255))
    matte.alpha_composite(sprite)
    matte.resize((640, 960), Image.Resampling.NEAREST).save(ART_DIR / "lobo-guara-sprite-revisao-fundo.png", optimize=True)

    forest = Image.open(FOREST).convert("RGB").resize((640, 360), Image.Resampling.LANCZOS)
    scene_sprite = sprite.copy()
    orb_center = (547, 167)
    # Produz exatamente 24 quadros de cena; somente os anéis e as fagulhas mudam de quadro a quadro.
    frames = [compose_scene_frame(forest, scene_sprite, frame_index, orb_center) for frame_index in range(24)]
    scene_path = ART_DIR / "cena-lobo-guara-magia-v1.gif"
    gif_info = save_scene_gif(frames, scene_path)
    frames[0].save(ART_DIR / "cena-lobo-guara-magia-v1.png", optimize=True)
    frames[0].resize((2560, 1440), Image.Resampling.NEAREST).save(ART_DIR / "cena-lobo-guara-magia-v1-qhd.png", optimize=True)

    contact = Image.new("RGB", (1920, 720), (11, 14, 17))
    # Mostra seis fases espaçadas do loop em duas linhas para revisão sem reduzir cada estado a um único GIF.
    for position, frame_index in enumerate((0, 4, 8, 12, 16, 20)):
        thumb = frames[frame_index].resize((640, 360), Image.Resampling.NEAREST)
        contact.paste(thumb, ((position % 3) * 640, (position // 3) * 360))
    contact.save(ART_DIR / "cena-lobo-guara-magia-quadros-chave.png", optimize=True)

    rgba = Image.open(preview_path).convert("RGBA")
    alpha_values = sorted(int(value) for value in np.unique(np.asarray(rgba)[:, :, 3]))
    report = {
        "source": str(SOURCE.relative_to(ROOT)),
        "source_sha256": sha256_file(SOURCE),
        "sprite_1x": str(native_path.relative_to(ROOT)),
        "sprite_4x": str(preview_path.relative_to(ROOT)),
        "sprite": sprite_info,
        "scene_gif": str(scene_path.relative_to(ROOT)),
        "scene": gif_info,
        "scene_scope": "corpo imóvel; brilho e fagulhas da magia variam como estudo de cena, não é loop corporal",
        "qhd_size": [2560, 1440],
        "alpha_values_4x": alpha_values,
    }
    report_path = TARGET / "review.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
