"""Refina apenas a magia aprovada: conserva corpo, selo, atuação, escala e tempos da v5."""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# Permite importar utilitários locais conhecidos no Python portátil isolado.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import refine_lobo_guara_cast_v5 as v5

ART = v5.ART.parent / 'lobo-guara-magia-v6'
TARGET = v5.v2.ROOT / 'target/lobo-guara-magia-v6'
SOURCE = ART / 'fontes/espiral-esmeralda-polida-16q.png'
WIDTHS = [8, 12, 22, 28, 34, 40, 45, 52, 74, 82, 62, 40, 24, 14, 0, 8]


def spell(source: Image.Image, index: int) -> Image.Image:
    """Enquadra `source` RGBA na fase `index` 0..15 e retorna magia em canvas 256×216.

    Fonte é somente lida; o núcleo segue a palma até Q08 e avança à direita após sair da mão.
    A largura deriva do desenho da fase; a transformação de palco é a mesma da v5.
    """
    native = Image.new('RGBA', (320, 256))
    width = WIDTHS[index]
    if width == 0:
        return v5.scale_layer(native)
    x, y, _ = v5.ORB[index]
    if index == 9:
        x = 239
    area = source.getbbox()
    if area is None:
        raise ValueError(f'Fase vazia de magia em Q{index:02d}')
    cut = source.crop(area)
    height = max(1, round(cut.height * width / cut.width))
    cut = cut.resize((width, height), Image.Resampling.NEAREST)
    native.alpha_composite(cut, (round(x+20-width/2), round(y-height/2)))
    return v5.scale_layer(native)


def release_pulse(index: int) -> Image.Image:
    """Retorna pulso RGBA 256×216 para `index` 0..15, concentrado na saída Q08–Q11.

    O centro fica no ponto do disparo depois que a mão recua; não segue a recuperação do braço.
    """
    out = Image.new('RGBA', v5.CANVAS)
    phases = {8: (5, 10, 220), 9: (9, 14, 190), 10: (13, 18, 125), 11: (17, 21, 60)}
    if index not in phases:
        return out
    rx, ry, alpha = phases[index]
    draw = ImageDraw.Draw(out)
    cx, cy = 185, 89
    # Três arcos com intervalos escuros indicam pressão e evitam desenhar um disco sobre a mão.
    for offset in (15, 145, 270):
        draw.arc((cx-rx, cy-ry, cx+rx, cy+ry), offset, offset+60,
                 fill=(0, 184, 148, alpha), width=1)
    draw.arc((cx-rx+1, cy-ry+1, cx+rx-1, cy+ry-1), 280, 315,
             fill=(163, 255, 122, alpha), width=1)
    return out


def build() -> None:
    """Gera VFX v6 e composição de revisão usando corpo/selo v5 copiados sem mudanças."""
    ART.mkdir(parents=True, exist_ok=True)
    TARGET.mkdir(parents=True, exist_ok=True)
    source_cels = v5.v2.load_cels(SOURCE)
    background = Image.open(v5.v2.FOREST_PATH).convert('RGB').resize((640, 360), Image.Resampling.LANCZOS)
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 13)
    scenes, characters, effects, comparisons, details = [], [], [], [], []
    contact = Image.new('RGB', (1024, 952), '#0B0E11')
    effect_contact = Image.new('RGB', (1024, 952), '#0B0E11')
    reports = []
    # Reusa os 16 corpos e selos aprovados e troca somente as camadas de magia/emissão.
    for i, source_cel in enumerate(source_cels):
        layers = {}
        hashes = {}
        # Cópias binárias permitem conferir que corpo e selo não foram alterados nesta revisão.
        for name in ('corpo', 'selo'):
            src = v5.ART / name / 'quadros' / f'Q{i:02d}.png'
            dst = ART / name / 'quadros' / src.name
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
            hashes[name] = v5.v2.digest(src)
            if hashes[name] != v5.v2.digest(dst):
                raise ValueError(f'Cópia divergente de {name} Q{i:02d}')
            layers[name] = Image.open(dst).convert('RGBA')
        pulse = release_pulse(i)
        magic = Image.alpha_composite(pulse, spell(source_cel, i))
        character = Image.alpha_composite(layers['corpo'], magic)
        # Salva todas as fases de emissão e magia, inclusive vazias, para conservar a indexação do personagem.
        for name, layer in [('emissao', pulse), ('magia', magic), ('personagem', character)]:
            path = ART / name / 'quadros' / f'Q{i:02d}.png'
            path.parent.mkdir(parents=True, exist_ok=True)
            layer.save(path)
        matte = Image.new('RGBA', v5.CANVAS, '#0B0E11')
        matte.alpha_composite(character)
        characters.append(matte.convert('RGB'))
        fx_matte = Image.new('RGBA', v5.CANVAS, '#0B0E11')
        fx_matte.alpha_composite(magic)
        effects.append(fx_matte.convert('RGB'))
        scene = v5.v2.draw_forest_atmosphere(background.convert('RGBA'), i)
        scene = Image.alpha_composite(scene, layers['selo'])
        shadow = Image.new('RGBA', (640, 360))
        ImageDraw.Draw(shadow).ellipse((386, 326, 477, 333), fill=(3, 8, 11, 115))
        scene = Image.alpha_composite(scene, shadow)
        scene.alpha_composite(character, v5.ORIGIN)
        scenes.append(scene.convert('RGB'))
        old_character = Image.open(v5.ART / 'personagem/quadros' / f'Q{i:02d}.png').convert('RGBA')
        old_scene = v5.v2.draw_forest_atmosphere(background.convert('RGBA'), i)
        old_scene = Image.alpha_composite(Image.alpha_composite(old_scene, layers['selo']), shadow)
        old_scene.alpha_composite(old_character, v5.ORIGIN)
        pair = Image.new('RGB', (1280, 384), '#0B0E11')
        pair.paste(old_scene.convert('RGB'), (0, 24))
        pair.paste(scenes[-1], (640, 24))
        draw = ImageDraw.Draw(pair)
        draw.text((10, 4), 'V5 | aprovada', font=font, fill='#D4AF37')
        draw.text((650, 4), 'V6 | magia polida', font=font, fill='#A3FF7A')
        comparisons.append(pair)
        details.append(scenes[-1].crop((434, 167, 572, 267)).resize((552, 400), Image.Resampling.NEAREST))
        contact.paste(characters[-1], ((i % 4)*256, (i // 4)*238))
        effect_contact.paste(effects[-1], ((i % 4)*256, (i // 4)*238))
        # Rótulos ficam fora do canvas da arte e não entram nos cels transparentes.
        for board in (contact, effect_contact):
            ImageDraw.Draw(board).text(((i % 4)*256+5, (i // 4)*238+216), f'Q{i:02d}',
                                      fill='#D4AF37', font=font)
        reports.append({'index': i, 'body_sha256': hashes['corpo'], 'seal_sha256': hashes['selo'],
                        'body_identical_to_v5': True, 'seal_identical_to_v5': True})
    contact.save(ART / 'personagem-contato-16q.png')
    effect_contact.save(ART / 'magia-contato-16q.png')
    # As cinco folhas preservam coordenadas por camada para recomposição direta sem recortes do GIF.
    for name in ('corpo', 'selo', 'emissao', 'magia', 'personagem'):
        size = (640, 360) if name == 'selo' else v5.CANVAS
        sheet = Image.new('RGBA', (size[0]*4, size[1]*4))
        # Percorre as 16 fases da camada atual em ordem de leitura, preservando o espaço vazio de cada cel.
        for i in range(16):
            layer = Image.open(ART / name / 'quadros' / f'Q{i:02d}.png').convert('RGBA')
            sheet.alpha_composite(layer, ((i % 4)*size[0], (i // 4)*size[1]))
        sheet.save(ART / name / 'sprite-sheet-16q.png')
    scenes[8].save(ART / 'cena.png')
    scenes[8].resize((2560, 1440), Image.Resampling.NEAREST).save(ART / 'cena-qhd.png')
    comparisons[8].save(ART / 'comparacao-v5-v6.png')
    keys = Image.new('RGB', (1280, 720))
    # Expõe preparação, carga, ápice e dissipação para leitura estática do roteiro.
    for j, index in enumerate((2, 6, 8, 10)):
        keys.paste(scenes[index], ((j % 2)*640, (j // 2)*360))
    keys.save(ART / 'cena-quatro-atos.png')
    entries = v5.palette_fragment(characters, 64) + v5.palette_fragment(effects, 48)
    entries += background.quantize(colors=136, dither=Image.Dither.NONE).getpalette()[:136*3]
    entries += [0, 70, 52, 0, 104, 75, 0, 184, 148, 57, 226, 145,
                163, 255, 122, 225, 255, 206, 212, 175, 55, 11, 14, 17]
    palette = Image.new('P', (1, 1))
    palette.putpalette(entries)
    receipt = {'source_sha256': v5.v2.digest(SOURCE), 'frames': reports,
        'scene': v5.export_gif(scenes, ART / 'cena.gif', palette),
        'character': v5.export_gif(characters, ART / 'personagem.gif', palette),
        'magic': v5.export_gif(effects, ART / 'magia.gif', palette),
        'detail': v5.export_gif(details, ART / 'magia-detalhe-4x.gif', palette),
        'comparison': v5.export_gif(comparisons, ART / 'comparacao-v5-v6.gif', palette),
        'runtime_export': False}
    (TARGET / 'receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(receipt, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    build()
