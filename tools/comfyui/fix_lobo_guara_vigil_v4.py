"""Monta vigília em repouso atento, sem gesto de conjuração, na escala aprovada do elenco."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# Resolve apenas os utilitários conhecidos desta pasta no Python portátil isolado.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import scale_lobo_guara_cast_v3 as v3

v2 = v3.v2
ART = v2.ART.parent / 'lobo-guara-vigilia-v4'
TARGET = v2.ROOT / 'target/lobo-guara-vigilia-v4'
SOURCE = ART / 'fontes/vigilia-repouso-16q.png'
TIMES = [220, 200, 180, 160, 80, 80, 100, 180, 200, 220, 220, 150, 180, 200, 220, 240]


def align_feet(cels: list[Image.Image]) -> tuple[list[Image.Image], dict]:
    """Ancora os 16 `cels` RGBA pelos pés com escala comum e translação própria por quadro.

    As entradas são somente lidas. Retorna cels 216² e medidas; falha se algum pé ficar sem amostra.
    A escala não varia entre quadros, preservando a respiração e o volume desenhado.
    """
    boxes = [cel.getbbox() for cel in cels]
    height = float(np.median([b[3] - b[1] for b in boxes]))
    factor = 171 / height
    result, anchors = [], []
    # Mede a faixa inferior dos pés, evitando recentrar o corpo pela largura variável do manto ou da cauda.
    for cel, box in zip(cels, boxes):
        alpha = np.asarray(cel.getchannel('A')) > 0
        yy, xx = np.where(alpha & (np.indices(alpha.shape)[0] >= box[3] - 10))
        if len(xx) == 0:
            raise ValueError('Não foi possível medir os pés da vigília.')
        center_x = (float(xx.min()) + float(xx.max())) / 2
        bottom = box[3] - 1
        offset = (round(108 - center_x * factor), round(198 - bottom * factor))
        resized = cel.resize((round(cel.width * factor), round(cel.height * factor)), Image.Resampling.NEAREST)
        out = Image.new('RGBA', (216, 216))
        out.alpha_composite(resized, offset)
        result.append(out)
        anchors.append({'foot_center_source': center_x, 'bottom_source': bottom,
                        'offset': offset, 'visible_bounds': out.getbbox()})
    return result, {'scale_constant': factor, 'median_source_height': height, 'feet': anchors}


def build() -> None:
    """Gera somente a vigília corrigida e comparação PNG/GIF; mantém caminhada/conjuração v3 intactas."""
    folder = ART / 'vigilia'
    (folder / 'quadros').mkdir(parents=True, exist_ok=True)
    TARGET.mkdir(parents=True, exist_ok=True)
    cels, anchors = align_feet(v2.load_cels(SOURCE))
    cels = v2.quantize(cels, v2.palette_for(cels, 96))
    background = Image.open(v2.FOREST_PATH).convert('RGB').resize((640, 360), Image.Resampling.LANCZOS)
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 14)
    sheet = Image.new('RGBA', (864, 864))
    contact = Image.new('RGB', (864, 952), '#0B0E11')
    scenes, isolated, pairs = [], [], []
    # Exporta as poses em ordem, sem gesto mágico, e compõe a mesma cena/escala usadas na v3.
    for i, cel in enumerate(cels):
        cel.save(folder / 'quadros' / f'Q{i:02d}.png')
        sheet.alpha_composite(cel, ((i % 4) * 216, (i // 4) * 216))
        matte = Image.new('RGBA', cel.size, '#0B0E11')
        matte.alpha_composite(cel)
        isolated.append(matte.convert('RGB'))
        contact.paste(isolated[-1], ((i % 4) * 216, (i // 4) * 238))
        ImageDraw.Draw(contact).text(((i % 4) * 216 + 5, (i // 4) * 238 + 216),
                                     f'Q{i:02d}', fill='#D4AF37', font=font)
        scenes.append(v3.scene(cel, 'vigilia', i, background))
        pair = v2.draw_forest_atmosphere(background.convert('RGBA'), i)
        curupira = Image.open(v3.CURUPIRA).convert('RGBA')
        pair.alpha_composite(curupira, (120, 145))
        pair.alpha_composite(cel, v3.ORIGIN)
        pairs.append(pair.convert('RGB'))
    sheet.save(folder / 'sprite-sheet-16q-216.png')
    contact.save(folder / 'contato-16q.png')
    scenes[0].save(folder / 'cena.png')
    scenes[0].resize((2560, 1440), Image.Resampling.NEAREST).save(folder / 'cena-qhd.png')
    pairs[0].save(ART / 'curupira-lobo-vigilia.png')
    keys = Image.new('RGB', (1280, 720))
    # Reúne quatro momentos de respiração, piscada e retorno para revisão sem depender do player GIF.
    for j, index in enumerate((0, 5, 9, 15)):
        keys.paste(scenes[index], ((j % 2) * 640, (j // 2) * 360))
    keys.save(folder / 'cena-quatro-atos.png')
    receipt = {'source_sha256': v2.digest(SOURCE), 'alignment': anchors,
        'scene': v2.save_gif(scenes, folder / 'cena.gif', TIMES),
        'character': v2.save_gif(isolated, folder / 'personagem.gif', TIMES),
        'comparison': v2.save_gif(pairs, ART / 'curupira-lobo-vigilia.gif', TIMES),
        'runtime_export': False}
    (TARGET / 'receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(receipt, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    build()
