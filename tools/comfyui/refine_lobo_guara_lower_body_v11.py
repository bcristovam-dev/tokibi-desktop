"""Reconstrói pernas e patas do Lobo sem substituir o rosto, os braços ou a magia aprovados."""

from __future__ import annotations

from collections import deque
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

# Resolve os compositores locais no Python portátil sem modificar o ambiente instalado.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import remove_lobo_guara_outline_v10 as v10

v8, v9 = v10.v8, v10.v9
ART = v8.showcase.ART / 'lobo-guara-anatomia-v11'
TARGET = v8.ROOT / 'target/lobo-guara-anatomia-v11'
SHOWCASE = v8.showcase.ART / 'hd-showcase/elenco-mata-v6'


def leg_mask(cel: Image.Image) -> Image.Image:
    """Localiza o pelo carvão das pernas de `cel` RGBA, entrada somente lida.

    Retorna máscara L de componentes ligados às patas, limitada à parte inferior.
    A cauda à esquerda é protegida; cores da roupa, ouro e pelos cobre não entram.
    A busca termina ao visitar cada pixel elegível uma vez; recusa máscara vazia.
    """
    data = np.asarray(cel)
    rgb = data[:, :, :3].astype(int)
    red, green, blue = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    yy, xx = np.indices(data.shape[:2])
    candidate = (data[:, :, 3] == 255) & (rgb.max(axis=2) < 115)
    candidate &= (red >= green-5) & (blue >= green-3) & (yy >= 140)
    candidate &= (xx >= 108) | (yy >= 177)
    found = np.zeros(candidate.shape, dtype=bool)
    seeds = np.argwhere(candidate & (yy >= 182))
    queue = deque((int(y), int(x)) for y, x in seeds)
    # A partir do apoio, alcança somente massas carvão contínuas das pernas; evita mãos soltas e cauda.
    while queue:
        y, x = queue.popleft()
        if found[y, x] or not candidate[y, x]:
            continue
        found[y, x] = True
        # Vizinhos em oito direções mantêm diagonais estreitas de tornozelos sem saltar transparências.
        for dy, dx in ((-1,-1),(-1,0),(-1,1),(0,-1),(0,1),(1,-1),(1,0),(1,1)):
            ny, nx = y+dy, x+dx
            if 0 <= ny < cel.height and 0 <= nx < cel.width and candidate[ny, nx] and not found[ny, nx]:
                queue.append((ny, nx))
    if not found.any():
        raise ValueError('Não foi possível localizar pernas ligadas ao apoio.')
    return Image.fromarray((found.astype(np.uint8)*255))


def replace_lower(old: Image.Image, guide: Image.Image) -> tuple[Image.Image, dict]:
    """Insere a anatomia de `guide` RGBA nas pernas de `old` RGBA do mesmo canvas.

    Entradas emprestadas não são alteradas. Retorna cel novo e prova de isolamento.
    Permite quatro pixels de reconstrução junto às pernas, preserva RGBA de todo
    pixel fora da máscara e recusa desaparecimento de patas ou mudança no topo.
    """
    data, candidate = np.asarray(old).copy(), np.asarray(guide).copy()
    legs = np.asarray(leg_mask(old)) > 0
    spread = np.asarray(Image.fromarray(legs.astype(np.uint8)*255).filter(ImageFilter.MaxFilter(9))) > 0
    yy, xx = np.indices(legs.shape)
    area = spread & ((data[:, :, 3] == 0) | legs) & (yy >= 140)
    area &= (xx >= 108) | (yy >= 177)
    # A margem de reconstrução não acrescenta um novo aro preto ao desenho aprovado.
    outline = np.asarray(guide.getchannel('A').filter(ImageFilter.MinFilter(3))) == 0
    black_rim = outline & (candidate[:, :, 3] > 0) & (candidate[:, :, :3].max(axis=2) < 28)
    candidate[black_rim] = 0
    data[area] = candidate[area]
    data[data[:, :, 3] == 0] = 0
    original = np.asarray(old)
    if not np.array_equal(data[~area], original[~area]):
        raise ValueError('O redesenho alterou uma região protegida.')
    output = Image.fromarray(data)
    box = output.getbbox()
    if box is None or box[3] < 193 or box[3] > 203:
        raise ValueError(f'Apoio das patas fora da faixa esperada: {box}.')
    return output, {'changed_pixels': int(np.any(data != original, axis=2).sum()),
        'mask_pixels': int(area.sum()), 'protected_rgba_identical': True,
        'bounds_before': old.getbbox(), 'bounds_after': box}


def comparison(before: list[Image.Image], after: list[Image.Image]) -> None:
    """Grava detalhes PNG/GIF de `before`/`after`, duas listas emprestadas de 16 cels.

    Mostra quadril/pernas sobre a mesma Mata, em ampliação NEAREST 4×. Não altera
    fontes; rótulos ficam fora da região artística. Propaga erros de escrita/GIF.
    """
    frames = []
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 14)
    # Compara o mesmo estado de vigília e apoio em todos os quadros, sem recentrar a silhueta.
    for first, second in zip(before, after):
        board = Image.new('RGB', (800, 424), '#121a20')
        # Fundo neutro destaca as articulações; origem fixa conserva comparação de altura e espessura.
        for col, (cel, label) in enumerate(((first, 'V10 | ANTES'), (second, 'V11 | PERNAS E PATAS'))):
            crop = v8.opaque_matte(cel).crop((60, 120, 160, 216)).resize((400, 384), Image.Resampling.NEAREST)
            board.paste(crop, (col*400, 32))
            ImageDraw.Draw(board).text((col*400+8, 8), label, font=font, fill='#D4AF37')
        frames.append(board)
    frames[0].save(ART / 'pernas-antes-depois-4x.png')
    v8.showcase.export_gif(frames, ART / 'pernas-antes-depois.gif', v8.vigil.TIMES, v8.common_palette(frames, 256))


def build() -> None:
    """Gera anatomia inferior v11, cenas e showcase com prova das regiões/VFX preservados."""
    TARGET.mkdir(parents=True, exist_ok=True)
    results, retained = {}, {}
    # Cada estado usa as mesmas 16 chaves; o torso/rosto e os braços vêm literalmente dos cels v10.
    for state in ('conjuracao', 'vigilia'):
        step = 2 if state == 'conjuracao' else 1
        folder = v10.ART / state / 'corpo/quadros'
        before = [Image.open(folder / f'Q{i*step:02d}.png').convert('RGBA') for i in range(16)]
        guides = v9.align_guides(state, before, ART)
        guides = v8.vigil.v2.quantize(guides, v8.vigil.v2.palette_for(guides, 64))
        after, checks = [], []
        # Limita e valida cada correção de anatomia antes de recolocar o VFX nas coordenadas aprovadas.
        for i, (old, guide) in enumerate(zip(before, guides)):
            cel, proof = replace_lower(old, guide)
            after.append(cel)
            checks.append({'key': i, **proof})
        if state == 'conjuracao':
            after[-1] = after[0].copy()
            checks[-1] = {**checks[0], 'key': 15}
        measures = {'source_v10': str((v10.ART / state).relative_to(v8.ROOT)), 'validation': checks,
                    'guide_sha256': v8.vigil.v2.digest(ART / 'fontes' / f'{state}-16q.png')}
        results[state] = v8.write_state(state, after, measures, ART)
        retained[state] = (before, after)
    comparison(*retained['vigilia'])
    pair = Image.new('RGBA', (432, 216), '#0B0E11')
    pair.alpha_composite(Image.open(v8.CURUPIRA / 'idle/quadros/Q01.png').convert('RGBA'), (0, 15))
    pair.alpha_composite(retained['vigilia'][1][0], (216, 0))
    pair.convert('RGB').resize((1296, 648), Image.Resampling.NEAREST).save(ART / 'curupira-lobo-3x.png')
    stage = v8.showcase.stage_background()
    # O showcase usa o mesmo palco e os demais Guardiões sem alteração de fontes/posições.
    for mode in ('acao', 'repouso'):
        results[f'showcase_{mode}'] = v8.showcase.build_mode(mode, stage, ART, SHOWCASE)
    text = json.dumps({'states': results, 'runtime_export': False, 'walking_revised': False},
                      ensure_ascii=False, indent=2)
    (ART / 'alinhamento-e-validacao.json').write_text(text, encoding='utf-8')
    (TARGET / 'receipt.json').write_text(text, encoding='utf-8')
    print(json.dumps({state: results[state]['scene'] for state in retained}))


if __name__ == '__main__':
    build()
