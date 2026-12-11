"""Exporta o cenário e o idle já existentes para a tela inicial da ES3C35P."""

from pathlib import Path
import json
import re
import struct

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
PACK = ROOT / "previews" / "tokibi-gadgets-esp32-pack"
ARTS = ROOT / "previews-pixel-arts"
OUT = ARTS / "tokibi-esp32-s3-hub-arts"
FW = ROOT / "firmware" / "tokibi-gadgets-es3c35p" / "main"
SCENE = ARTS / "tokibi-esp32-s3-boot-arts" / "tokibi-boot-rgb565.png"
WIDTH, HEIGHT = 172, 132
SPRITE, FRAMES, FRAME_MS = 80, 24, 85
OUTFITS = ("musgo_relicario", "obsidiana_arcana", "marfim_solar", "carmesim_forja")


def expand565(word: int) -> tuple[int, int, int]:
    """Expande a palavra RGB565 de entrada para RGB, sem alterar os níveis do painel."""
    r, g, b = (word >> 11) & 31, (word >> 5) & 63, word & 31
    return (r << 3 | r >> 2, g << 2 | g >> 4, b << 3 | b >> 2)


def idle_from_pack() -> tuple[bytes, list[list[int]]]:
    """Lê o idle 80×80 e as quatro paletas no pacote canônico.

    Retorna os 24 quadros de índices e as palavras RGB565 em ordem de traje.
    Falha se o pacote mudar de formato, tamanho ou posição do índice transparente.
    """
    source = (PACK / "include" / "tokibi_maguinho_sprites_idx4.h").read_text(encoding="utf-8")
    match = re.search(r"TOKIBI_MAG_80_IDLE_IDX4\[76800\] PROGMEM = \{([^}]+)\}", source)
    if not match:
        raise ValueError("Idle canônico não encontrado")
    idle = bytes(int(octet, 16) for octet in re.findall(r"0x([0-9A-Fa-f]{2})\b", match[1]))
    manifest = json.loads((PACK / "manifest.json").read_text(encoding="utf-8"))
    palettes = [[int(word, 16) for word in manifest["palette"]["cluts_rgb565_le"][outfit]]
                for outfit in OUTFITS]
    if len(idle) != FRAMES * SPRITE * SPRITE // 2 or any(len(clut) != 16 or clut[0] != 0
                                                       for clut in palettes):
        raise ValueError("Idle ou CLUT fora do formato")
    return idle, palettes


def write_asset(path: Path, data: bytes) -> None:
    """Grava os bytes do asset somente quando houver alteração.

    path é o destino dentro do firmware. data é o conteúdo binário do chamador.
    Evita acionar builds incrementais quando a exportação é idêntica.
    """
    if not path.is_file() or path.read_bytes() != data:
        path.write_bytes(data)


def layout_preview(scene: Image.Image) -> Image.Image:
    """Compõe a referência visual de 480×320 para revisão do Hub vazio.

    scene é a cena RGB 172×132 de entrada, copiada em escala nativa. Retorna
    uma imagem nova. A fonte de referência pode diferir da fonte do LVGL.
    """
    image = Image.new("RGB", (480, 320), "#080C0E")
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype("segoeui.ttf", 14)
    title = ImageFont.truetype("segoeuib.ttf", 20)
    edge, panel, text, muted = "#293733", "#11191B", "#EFF1E5", "#A5B6B0"
    mint, gold = "#83E2B5", "#DDC289"
    draw.text((12, 10), "Tokibi Gadgets", font=title, fill=text)
    draw.text((468, 16), "USB sem dados", font=font, fill=mint, anchor="ra")
    draw.line((12, 46, 467, 46), fill=edge)
    draw.rounded_rectangle((12, 55, 189, 258), radius=7, outline=edge, fill=panel)
    image.paste(scene, (15, 58))
    draw.text((25, 199), "Tokibi", font=title, fill=gold)
    draw.text((25, 228), "Em repouso", font=font, fill=muted)
    draw.rounded_rectangle((202, 55, 467, 150), radius=7, outline=edge, fill=panel)
    draw.text((217, 66), "Foco", font=title, fill=mint)
    draw.text((217, 101), "Sessao de 25 min", font=font, fill=text)
    draw.text((217, 122), "Abrir Pomodoro", font=font, fill=muted)
    draw.rounded_rectangle((202, 163, 467, 258), radius=7, outline=edge, fill=panel)
    draw.text((217, 174), "Do PC", font=title, fill=gold)
    draw.text((217, 209), "Aguardando envio por USB", font=font, fill=text)
    draw.text((217, 230), "Abrir resumo do Dock", font=font, fill=muted)
    # Reproduz os quatro alvos de toque nas mesmas posições da tela do firmware.
    for index, caption in enumerate(("Hub", "Foco", "Do PC", "Ajustes")):
        x = 12 + 116 * index
        draw.rounded_rectangle((x, 268, x + 107, 311), radius=7,
                               outline=mint if index == 0 else edge,
                               fill="#214137" if index == 0 else panel)
        draw.text((x + 54, 290), caption, font=font, fill=mint if index == 0 else muted, anchor="mm")
    return image


def export() -> None:
    """Gera os dados para flash e os previews RGB565 parados e animados.

    Recorta apenas o cenário do boot e compõe o idle sobre a paisagem.
    Grava nos diretórios do firmware e dos previews. Não usa dados do desktop.
    """
    idle, palettes = idle_from_pack()
    with Image.open(SCENE) as source:
        # Preserva a lua e a cidade da arte aprovada, antes do painel de texto.
        backdrop = source.convert("RGB").crop((294, 12, 294 + WIDTH, 12 + HEIGHT))
    rgb = backdrop.tobytes()
    words = [((r & 248) << 8) | ((g & 252) << 3) | (b >> 3)
             for r, g, b in zip(rgb[0::3], rgb[1::3], rgb[2::3])]
    write_asset(FW / "hub_scene.rgb565", struct.pack(f">{len(words)}H", *words))
    palette = struct.pack(">64H", *[value for clut in palettes for value in clut])
    write_asset(FW / "hub_idle.idx4", palette + idle)

    OUT.mkdir(parents=True, exist_ok=True)
    colors = [expand565(word) + (255,) for word in palettes[0]]
    colors[0] = (0, 0, 0, 0)
    stride = SPRITE * SPRITE // 2
    frames = []
    # Recompõe cada pose em escala nativa e encerra no mesmo quadro que o firmware.
    for i in range(FRAMES):
        indices = idle[i * stride:(i + 1) * stride]
        rgba = bytes(c for byte in indices for index in (byte >> 4, byte & 15) for c in colors[index])
        sprite = Image.frombytes("RGBA", (SPRITE, SPRITE), rgba)
        composed = backdrop.copy()
        composed.paste(sprite, (46, 46), sprite)
        frames.append(composed)
    frames[0].save(OUT / "vigilia-1x.png")
    # O GIF usa centésimos de segundo. Alternar 80/90 ms preserva a média de 85 ms.
    indexed = [frame.quantize(colors=256, dither=Image.Dither.NONE) for frame in frames]
    indexed[0].save(OUT / "vigilia-1x.gif", save_all=True, append_images=indexed[1:],
                    loop=0, duration=[80, 90] * 12, disposal=2, optimize=False)
    layout = [layout_preview(frame) for frame in frames]
    layout[0].save(OUT / "hub-composicao-1x.png")
    layouts = [frame.quantize(colors=256, dither=Image.Dither.NONE) for frame in layout]
    layouts[0].save(OUT / "hub-composicao-1x.gif", save_all=True, append_images=layouts[1:],
                    loop=0, duration=[80, 90] * 12, disposal=2, optimize=False)
    print(f"Cenário {WIDTH}×{HEIGHT}, idle {FRAMES} quadros × {FRAME_MS} ms, "
          f"{len(words) * 2 + len(palette) + len(idle)} bytes para a flash.")


if __name__ == "__main__":
    export()
