"""Ajusta a escala dos três estados do Lobo ao palco do Curupira, sem nova geração."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# O Python portátil exige caminho explícito para os utilitários locais de composição.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import refine_lobo_guara_scenes_v2 as v2

ART = v2.ART.parent / 'lobo-guara-escala-v3'
TARGET = v2.ROOT / 'target/lobo-guara-escala-v3'
CURUPIRA = v2.ART.parent / 'comfyui-calibracao/estados-loop-curupira-v9/idle/quadros/Q01.png'
FACTOR = 0.60
SIZE = 216
FOOT = 200
ORIGIN = (324, 128)


def scaled(cel: Image.Image) -> Image.Image:
    """Reduz `cel` RGBA 320² por fator fixo 0,60 e retorna novo canvas 216².

    A entrada é somente lida; mão, magia e corpo usam a mesma transformação NEAREST.
    O pé de referência 307 da v2 vai para y=200 sem normalização por quadro.
    """
    result = Image.new('RGBA', (SIZE, SIZE))
    small = cel.resize((192, 192), Image.Resampling.NEAREST)
    result.alpha_composite(small, (12, FOOT - round(307 * FACTOR)))
    return result


def scene(cel: Image.Image, state: str, index: int, background: Image.Image) -> Image.Image:
    """Compõe `cel` 216² no `background` 640×360 para `state` e `index` 0..15.

    Retorna RGB novo; selo e sombra são reduzidos junto à apresentação do personagem.
    """
    out = v2.draw_forest_atmosphere(background.convert('RGBA'), index)
    if state == 'conjuracao':
        original = v2.seal(index).crop((338, 324, 526, 356))
        small = original.resize((113, 19), Image.Resampling.NEAREST)
        out.alpha_composite(small, (376, 319))
    shadow = Image.new('RGBA', out.size)
    ImageDraw.Draw(shadow).ellipse((389, 326, 475, 332), fill=(3, 8, 11, 120))
    out = Image.alpha_composite(out, shadow)
    out.alpha_composite(cel, ORIGIN)
    return out.convert('RGB')


def build() -> None:
    """Gera escala v3, folhas e cenas dos três estados e comparação com Curupira; preserva v2."""
    ART.mkdir(parents=True, exist_ok=True)
    TARGET.mkdir(parents=True, exist_ok=True)
    bg = Image.open(v2.FOREST_PATH).convert('RGB').resize((640, 360), Image.Resampling.LANCZOS)
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 14)
    results = {}
    all_cels = {}
    # Mantém os 16 desenhos, exposição e ordem de cada estado, alterando somente escala/âncora de apresentação.
    for state, times in v2.TIMES.items():
        folder = ART / state
        (folder / 'quadros').mkdir(parents=True, exist_ok=True)
        cels, scenes, isolated = [], [], []
        sheet = Image.new('RGBA', (SIZE * 4, SIZE * 4))
        contact = Image.new('RGB', (SIZE * 4, (SIZE + 22) * 4), '#0B0E11')
        hashes = []
        # Cada quadro deriva diretamente da v2, sem recorte variável ou redesenho de anatomia.
        for i in range(16):
            source = v2.ART / state / 'quadros' / f'Q{i:02d}.png'
            hashes.append(v2.digest(source))
            cel = scaled(Image.open(source).convert('RGBA'))
            cel.save(folder / 'quadros' / f'Q{i:02d}.png')
            cels.append(cel)
            sheet.alpha_composite(cel, ((i % 4) * SIZE, (i // 4) * SIZE))
            matte = Image.new('RGBA', cel.size, '#0B0E11')
            matte.alpha_composite(cel)
            isolated.append(matte.convert('RGB'))
            contact.paste(isolated[-1], ((i % 4) * SIZE, (i // 4) * (SIZE + 22)))
            ImageDraw.Draw(contact).text(((i % 4) * SIZE + 5, (i // 4) * (SIZE + 22) + SIZE),
                                         f'Q{i:02d}', font=font, fill='#D4AF37')
            scenes.append(scene(cel, state, i, bg))
        sheet.save(folder / 'sprite-sheet-16q-216.png')
        contact.save(folder / 'contato-16q.png')
        peak = 8 if state == 'conjuracao' else 0
        scenes[peak].save(folder / 'cena-640x360.png')
        scenes[peak].resize((2560, 1440), Image.Resampling.NEAREST).save(folder / 'cena-qhd.png')
        results[state] = {'source_sha256': hashes,
            'visible_height_q00': cels[0].getbbox()[3] - cels[0].getbbox()[1],
            'scene': v2.save_gif(scenes, folder / 'cena.gif', times),
            'character': v2.save_gif(isolated, folder / 'personagem.gif', times)}
        all_cels[state] = cels

    curupira = Image.open(CURUPIRA).convert('RGBA')
    comparison_frames = []
    # Compara ambos sobre o mesmo chão; Curupira usa o tamanho aprovado sem redimensionamento.
    for i, lobo in enumerate(all_cels['vigilia']):
        out = v2.draw_forest_atmosphere(bg.convert('RGBA'), i)
        cur_path = CURUPIRA.parent / f'Q{1 + (i * 23 // 15):02d}.png'
        out.alpha_composite(Image.open(cur_path).convert('RGBA'), (120, 145))
        out.alpha_composite(lobo, ORIGIN)
        draw = ImageDraw.Draw(out)
        draw.text((166, 340), 'Curupira', fill='#D4AF37', font=font)
        draw.text((384, 340), 'Lobo-Guará', fill='#D4AF37', font=font)
        comparison_frames.append(out.convert('RGB'))
    comparison_frames[0].save(ART / 'curupira-lobo-escala.png')
    comparison_frames[0].resize((2560, 1440), Image.Resampling.NEAREST).save(ART / 'curupira-lobo-escala-qhd.png')
    compare_report = v2.save_gif(comparison_frames, ART / 'curupira-lobo-escala.gif', v2.TIMES['vigilia'])
    receipt = {'scale_factor': FACTOR, 'canvas': [SIZE, SIZE], 'origin': ORIGIN,
        'curupira_source': str(CURUPIRA.relative_to(v2.ROOT)), 'curupira_sha256': v2.digest(CURUPIRA),
        'curupira_visible_height': curupira.getbbox()[3] - curupira.getbbox()[1],
        'states': results, 'comparison': compare_report, 'runtime_export': False}
    (TARGET / 'receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(receipt, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    build()
