"""Empacota o GIF de boot do Tokibi em faixas RGB565 para o painel da ES3C35P."""

from __future__ import annotations

import argparse
import hashlib
import json
import struct
import sys
import zlib
from array import array
from pathlib import Path

from PIL import Image, ImageSequence

ROOT = Path(__file__).resolve().parents[1]
PREVIEW = ROOT / "previews-pixel-arts" / "tokibi-esp32-s3-boot-arts"
ORIGINAL = "preview_gadgets_boot_1x_480x320.gif"
OLD_SOURCE = ROOT / "previews-pixel-arts" / "pixel-art-dark-fantasy" / ORIGINAL
ASSET = ROOT / "firmware" / "tokibi-gadgets-es3c35p" / "main" / "tokibi_boot.tkb"
REPORT = ROOT / "target" / "es3c35p-boot-assets" / "export.json"
WIDTH, HEIGHT, BAND_ROWS, ALIGNMENT, MAX_PIXELS = 320, 480, 16, 4, 7680
STRIDE = WIDTH * 2
HEADER = struct.Struct("<8sHHHH")
FRAME = struct.Struct("<HHII")
RECT = struct.Struct("<HHHH")


def panel_pixels(image: Image.Image) -> bytes:
    """Converte o quadro opaco em retrato RGB565, com o byte destacado primeiro.

    image recebe a imagem do chamador, em paisagem 480×320. Retorna bytes novos,
    em ordem de linha do painel, sem redimensionar a imagem.
    """
    native = image.convert("RGB").transpose(Image.Transpose.ROTATE_270).tobytes()
    pixels = array("H", ((r & 248) << 8 | (g & 252) << 3 | b >> 3
                         for r, g, b in zip(native[0::3], native[1::3], native[2::3])))
    if sys.byteorder == "little":
        pixels.byteswap()
    return pixels.tobytes()


def dirty_rects(previous: bytes | None, current: bytes) -> list[tuple[int, int, int, int]]:
    """Localiza faixas em retrato com mudanças e as alinha a quatro pixels.

    previous é o quadro anterior completo em RGB565, ou None para a primeira tela.
    current é o quadro atual completo. Os buffers pertencem ao chamador.
    Retorna caixas x, y, largura, altura em pixels, limitadas a MAX_PIXELS.
    """
    result: list[tuple[int, int, int, int]] = []
    block_bytes = ALIGNMENT * 2
    # Percorre as bandas fixas até a última linha, agrupando caixas compatíveis.
    for y in range(0, HEIGHT, BAND_ROWS):
        left, right = 0, WIDTH
        if previous is not None:
            left, right = WIDTH, 0
            # Compara as linhas da banda e ignora cedo as linhas já iguais.
            for row in range(y, y + BAND_ROWS):
                start = row * STRIDE
                if current[start:start + STRIDE] == previous[start:start + STRIDE]:
                    continue
                # Atualiza os limites com blocos alinhados, encerrando no fim da linha.
                for x in range(0, WIDTH, ALIGNMENT):
                    offset = start + x * 2
                    if current[offset:offset + block_bytes] != previous[offset:offset + block_bytes]:
                        left = min(left, x)
                        right = max(right, x + ALIGNMENT)
        if left >= right:
            continue
        width = right - left
        if result:
            x0, y0, w0, h0 = result[-1]
            if x0 == left and w0 == width and y0 + h0 == y and width * (h0 + BAND_ROWS) <= MAX_PIXELS:
                result[-1] = (x0, y0, w0, h0 + BAND_ROWS)
                continue
        result.append((left, y, width, BAND_ROWS))
    return result


def encode_frame(previous: bytes | None, current: bytes, duration: int) -> tuple[bytes, int]:
    """Compacta um quadro e verifica se as regiões recompõem todos os pixels.

    previous e current contêm quadros em retrato RGB565. previous é None no
    início. duration é o tempo de exibição em ms (1 a 1000). Retorna a entrada
    pronta para flash e a quantidade de bytes que serão enviados ao painel.
    """
    if not 1 <= duration <= 1000:
        raise ValueError(f"Duração fora do contrato: {duration} ms")
    rectangles = dirty_rects(previous, current)
    payload = bytearray()
    reconstructed = bytearray(previous) if previous is not None else bytearray(len(current))
    sent = 0
    # Acrescenta as regiões na ordem de apresentação e recompõe até a última caixa.
    for x, y, width, height in rectangles:
        payload.extend(RECT.pack(x, y, width, height))
        # Copia apenas as linhas da caixa, limitadas pela altura física da região.
        for row in range(y, y + height):
            start = row * STRIDE + x * 2
            end = start + width * 2
            pixels = current[start:end]
            payload.extend(pixels)
            reconstructed[start:end] = pixels
            sent += len(pixels)
    if reconstructed != current:
        raise ValueError("Os retângulos não recompõem o quadro RGB565")
    blob = zlib.compress(payload, level=9) if payload else b""
    if blob and zlib.decompress(blob) != payload:
        raise ValueError("A compactação não preservou o conteúdo")
    return FRAME.pack(duration, len(rectangles), len(payload), len(blob)) + blob, sent


def preview_image(pixels: bytes) -> Image.Image:
    """Reconstrói em paisagem o RGB565 que o painel receberá.

    pixels é um quadro completo em retrato, com bytes em ordem de painel.
    Retorna imagem nova em RGB com níveis de cor expandidos sem interpolação.
    """
    packed = array("H")
    packed.frombytes(pixels)
    if sys.byteorder == "little":
        packed.byteswap()
    channels = bytearray()
    # Expande os três canais até consumir todas as palavras RGB565 do quadro.
    for word in packed:
        r, g, b = word >> 11, (word >> 5) & 63, word & 31
        channels.extend(((r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)))
    return Image.frombytes("RGB", (WIDTH, HEIGHT), bytes(channels)).transpose(Image.Transpose.ROTATE_90)


def export(source: Path) -> dict:
    """Gera pacote, pranchas e evidência local a partir do GIF canônico.

    source indica um GIF inteiro em paisagem, lido sem modificações. Grava os
    derivados apenas nos destinos do projeto. Retorna o inventário publicado e
    falha se a sequência, cadência ou os pixels do pacote forem inconsistentes.
    """
    source_bytes = source.read_bytes()
    previous = None
    segments, previews, durations, byte_counts = [], [], [], []
    with Image.open(source) as gif:
        if gif.format != "GIF" or gif.size != (HEIGHT, WIDTH) or gif.n_frames != 48:
            raise ValueError("Esperado o GIF de 48 quadros a 480×320 do Tokibi")
        # Decodifica a composição do GIF na ordem original, até a última exposição.
        for image in ImageSequence.Iterator(gif):
            duration = image.info.get("duration")
            if duration != 80 or image.convert("RGBA").getchannel("A").getextrema() != (255, 255):
                raise ValueError("O boot exige 80 ms e pixels opacos em cada quadro")
            pixels = panel_pixels(image)
            segment, sent = encode_frame(previous, pixels, duration)
            segments.append(segment)
            previews.append(preview_image(pixels))
            durations.append(duration)
            byte_counts.append(sent)
            previous = pixels

    packet = HEADER.pack(b"TKBBOOT1", WIDTH, HEIGHT, len(segments), 0) + b"".join(segments)
    if len(packet) > 1_000_000:
        raise ValueError(f"O pacote excede o espaço reservado: {len(packet)} bytes")
    PREVIEW.mkdir(parents=True, exist_ok=True)
    (PREVIEW / ORIGINAL).write_bytes(source_bytes)
    previews[42].save(PREVIEW / "tokibi-boot-rgb565.png")
    gif_path = PREVIEW / "tokibi-boot-rgb565.gif"
    # Quantiza cada quadro sem dithering e só aceita a animação se puder reabri-la.
    indexed = [image.quantize(colors=256, dither=Image.Dither.NONE) for image in previews]
    indexed[0].save(gif_path, save_all=True, append_images=indexed[1:], duration=durations,
                    loop=0, disposal=2, optimize=False)
    with Image.open(gif_path) as check:
        actual = [image.info.get("duration") for image in ImageSequence.Iterator(check)]
        if check.size != (HEIGHT, WIDTH) or check.info.get("loop") != 0 or actual != durations:
            raise ValueError(f"O preview RGB565 não preservou a cadência: {actual}")

    ASSET.write_bytes(packet)
    report = {
        "source_sha256": hashlib.sha256(source_bytes).hexdigest(),
        "asset_sha256": hashlib.sha256(packet).hexdigest(),
        "asset_bytes": len(packet), "frames": len(segments), "duration_ms": sum(durations),
        "first_frame_bytes": byte_counts[0], "total_panel_bytes": sum(byte_counts),
        "panel_bytes_by_frame": byte_counts,
    }
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    default = PREVIEW / ORIGINAL
    parser.add_argument("--source", type=Path, default=default if default.is_file() else OLD_SOURCE)
    print(json.dumps(export(parser.parse_args().source), ensure_ascii=False))
