"""Recompõe o Lobo com acabamento gráfico próximo do Curupira, fora do runtime."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# O Python portátil isolado precisa resolver apenas os compositores locais já conhecidos.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_guardioes_hd_showcase_v2 as showcase
import fix_lobo_guara_vigil_v4 as vigil

ROOT = showcase.previous.ROOT
ART = showcase.ART / 'lobo-guara-estilo-v8'
TARGET = ROOT / 'target/lobo-guara-estilo-v8'
SHOWCASE = showcase.ART / 'hd-showcase/elenco-mata-v3'
CURUPIRA = showcase.previous.CURUPIRA_LOOPS
# Deslocamentos em pixels nativos medidos sobre as palmas redesenhadas; não deformam o VFX.
PALM_OFFSETS = [(17, 8), (15, 10), (17, 11), (23, 11), (15, 10), (17, 0),
                (24, 2), (13, -8), (0, 0), (0, 0), (0, 0), (0, 0),
                (0, 0), (0, 0), (0, 0), (17, 8)]


def foot_anchor(cel: Image.Image) -> tuple[float, int]:
    """Mede o centro da faixa inferior dos pés de `cel` RGBA somente lido.

    Retorna centro x e última linha y em pixels; recusa imagem vazia. A medição usa
    seis linhas do apoio, evitando que cauda e braços recentrem a silhueta.
    """
    box = cel.getbbox()
    if box is None:
        raise ValueError('Cel sem personagem.')
    mask = np.asarray(cel.getchannel('A')) > 0
    yy, xx = np.where(mask & (np.indices(mask.shape)[0] >= box[3]-6))
    return (float(xx.min())+float(xx.max()))/2, box[3]-1


def align_sheet(state: str) -> tuple[list[Image.Image], dict]:
    """Lê a folha 4×4 de `state` (conjuracao/vigilia) e alinha seus 16 cels.

    Entrada é nome fechado, sem mutação das fontes. Retorna RGBA novos e medidas.
    Uma escala comum conserva o volume do ciclo; translação dos pés acompanha as
    chaves anteriores. Falha com células vazias ou silhuetas cortadas pelo canvas.
    """
    source = ART / 'fontes' / f'{state}-16q.png'
    cels = vigil.v2.load_cels(source)
    prior = (showcase.wolf.ART / 'corpo/quadros' if state == 'conjuracao'
             else vigil.ART / 'vigilia/quadros')
    originals = showcase.read_frames(prior, 16) if state == 'vigilia' else [
        Image.open(prior / f'Q{i*2:02d}.png').convert('RGBA') for i in range(16)]
    # Obtém uma única razão pela mediana de alturas, sem esticar poses individualmente.
    height = float(np.median([c.getbbox()[3]-c.getbbox()[1] for c in cels]))
    old_height = float(np.median([c.getbbox()[3]-c.getbbox()[1] for c in originals]))
    factor = old_height / height
    result, records = [], []
    # Cada chave preserva o apoio anterior; somente a pintura de sua silhueta é substituída.
    for index, (cel, old) in enumerate(zip(cels, originals)):
        ax, ay = foot_anchor(cel)
        tx, ty = foot_anchor(old)
        offset = (round(tx-ax*factor), round(ty-ay*factor))
        scaled = cel.resize((round(cel.width*factor), round(cel.height*factor)), Image.Resampling.NEAREST)
        box = scaled.getbbox()
        shifted = (box[0]+offset[0], box[1]+offset[1], box[2]+offset[0], box[3]+offset[1])
        if min(shifted[:2]) < 0 or shifted[2] > old.width or shifted[3] > old.height:
            raise ValueError(f'{state} Q{index:02d}: silhueta fora do canvas {shifted}.')
        out = Image.new('RGBA', old.size)
        out.alpha_composite(scaled, offset)
        result.append(out)
        records.append({'index': index, 'offset': offset, 'bounds': out.getbbox(),
                        'previous_foot': [tx, ty], 'new_foot': foot_anchor(out)})
    return result, {'source': str(source.relative_to(ROOT)), 'source_sha256': vigil.v2.digest(source),
                    'scale_constant': factor, 'height_median_before': old_height, 'frames': records}


def opaque_matte(cel: Image.Image) -> Image.Image:
    """Compõe `cel` RGBA emprestado sobre obsidiana e retorna RGB independente, sem arquivos."""
    matte = Image.new('RGBA', cel.size, '#0B0E11')
    matte.alpha_composite(cel)
    return matte.convert('RGB')


def common_palette(images: list[Image.Image], colors: int) -> Image.Image:
    """Cria paleta P de `colors` (1..256) a partir de `images` RGB/RGBA somente lidas.

    Aceita canvases diferentes e devolve imagem de paleta mantida pelo chamador;
    não grava nem suaviza pixels. Lista vazia é erro de programação.
    """
    width, height = max(c.width for c in images), max(c.height for c in images)
    atlas = Image.new('RGB', (width*4, height*((len(images)+3)//4)), '#0B0E11')
    # Cada entrada tem espaço próprio; não corta células nem sobrepõe amostras maiores.
    for i, image in enumerate(images):
        rgb = opaque_matte(image) if image.mode == 'RGBA' else image.convert('RGB')
        atlas.paste(rgb, ((i % 4)*width, (i//4)*height))
    return atlas.quantize(colors=colors, dither=Image.Dither.NONE)


def write_state(state: str, keys: list[Image.Image], measures: dict,
                output_root: Path | None = None) -> dict:
    """Grava `state` com `keys` (16 RGBA) e registra `measures` somente lidos.

    Conjuração sustenta cada chave em duas exposições e reutiliza magia/selo v7;
    a magia recebe translação inteira para reencontrar a palma. Vigília tem 16 fases
    sem magia. Retorna recibo; falhas de
    arquivo, paleta e GIF são propagadas. Fontes antigas nunca são sobrescritas.
    `output_root` é o destino local opcional; nulo mantém ART e os defaults da v8.
    """
    action = state == 'conjuracao'
    count, times = (32, showcase.wolf.TIMES) if action else (16, vigil.TIMES)
    folder = (output_root or ART) / state
    characters, bodies, scenes, proofs = [], [], [], []
    background = Image.open(vigil.v2.FOREST_PATH).convert('RGBA').resize((640, 360), Image.Resampling.LANCZOS)
    origin = showcase.wolf.v5.ORIGIN if action else (324, 128)
    sheet = Image.new('RGBA', (keys[0].width*8, keys[0].height*((count+7)//8)))
    # Recompõe cada fase com corpo novo e os VFX aprovados; o selo segue no espaço de cena.
    for index in range(count):
        body = keys[index//2 if action else index].copy()
        character = body.copy()
        scene = vigil.v2.draw_forest_atmosphere(background.copy(), index/2 if action else index)
        if action:
            path = showcase.wolf.ART / 'magia/quadros' / f'Q{index:02d}.png'
            magic = Image.open(path).convert('RGBA')
            offset = PALM_OFFSETS[index//2]
            shifted_magic = Image.new('RGBA', magic.size)
            shifted_magic.alpha_composite(magic, offset)
            if np.asarray(shifted_magic.getchannel('A')).sum() != np.asarray(magic.getchannel('A')).sum():
                raise ValueError(f'VFX cortado no reencontro da palma Q{index:02d}.')
            character.alpha_composite(shifted_magic)
            seal_path = showcase.wolf.ART / 'selo/quadros' / f'Q{index:02d}.png'
            scene.alpha_composite(Image.open(seal_path).convert('RGBA'))
            proofs.append({'index': index, 'magic_sha256': vigil.v2.digest(path),
                           'magic_offset_px': offset, 'seal_sha256': vigil.v2.digest(seal_path)})
            fx_folder = folder / 'magia/quadros'
            fx_folder.mkdir(parents=True, exist_ok=True)
            shifted_magic.save(fx_folder / f'Q{index:02d}.png')
        scene.alpha_composite(character, origin)
        # PNGs transparentes preservam coordenadas, inclusive o vazio necessário ao projétil.
        for name, layer in (('corpo', body), ('personagem', character)):
            dest = folder / name / 'quadros'
            dest.mkdir(parents=True, exist_ok=True)
            layer.save(dest / f'Q{index:02d}.png')
        sheet.alpha_composite(character, ((index % 8)*character.width, (index//8)*character.height))
        bodies.append(opaque_matte(body))
        characters.append(opaque_matte(character))
        scenes.append(scene.convert('RGB'))
    sheet.save(folder / f'personagem-sheet-{count}q.png')
    peak = 16 if action else 0
    scenes[peak].save(folder / 'cena.png')
    scenes[peak].resize((2560, 1440), Image.Resampling.NEAREST).save(folder / 'cena-qhd.png')
    # Paleta compartilhada de todas as fases evita troca de tons entre exposições do GIF.
    entries = common_palette(characters, 120).getpalette()[:120*3]
    entries += common_palette([background], 128).getpalette()[:128*3]
    entries += [0,70,52,0,104,75,0,184,148,57,226,145,163,255,122,225,255,206,212,175,55,11,14,17]
    palette = Image.new('P', (1, 1))
    palette.putpalette(entries)
    return {'alignment': measures, 'durations_ms': times, 'vfx_sources': proofs,
            'body': showcase.export_gif(bodies, folder / 'corpo.gif', times, palette),
            'character': showcase.export_gif(characters, folder / 'personagem.gif', times, palette),
            'scene': showcase.export_gif(scenes, folder / 'cena.gif', times, palette)}


def compare(keys: dict[str, list[Image.Image]]) -> None:
    """Grava comparação nativa/3× e loop com `keys` emprestadas; não modifica sprites.

    Mostra Lobo anterior, Curupira e Lobo revisto com os pés na mesma linha. Os
    rótulos ocupam área separada; imagens finais pertencem apenas ao preview.
    """
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 12)
    cur = showcase.read_frames(CURUPIRA / 'idle/quadros', 24, 1)
    old = showcase.read_frames(vigil.ART / 'vigilia/quadros', 16)
    frames = []
    # Amostra todas as 16 fases de vigília, preservando a escala nativa dos três personagens.
    for i in range(16):
        board = Image.new('RGBA', (648, 246), '#0B0E11')
        draw = ImageDraw.Draw(board)
        draw.line((0, 222, 647, 222), fill='#30423d')
        # Os três painéis usam o mesmo chão; Curupira tem âncora original y=183 e Lobo y=198.
        for cell, (cel, label, y) in enumerate(((old[i], 'LOBO ANTERIOR', 24),
                (cur[round(i*23/15)], 'CURUPIRA | REFERENCIA', 39),
                (keys['vigilia'][i], 'LOBO | REVISAO V8', 24))):
            board.alpha_composite(cel, (cell*216, y))
            draw.text((cell*216+8, 5), label, font=font, fill='#D4AF37')
        frames.append(board.convert('RGB'))
    frames[0].save(ART / 'comparacao-1x.png')
    frames[0].resize((1944, 738), Image.Resampling.NEAREST).save(ART / 'comparacao-3x.png')
    palette = common_palette(frames, 256)
    showcase.export_gif(frames, ART / 'comparacao.gif', vigil.TIMES, palette, 2)


def build() -> None:
    """Gera revisão v8, comparações e showcase v3, com recibo; propaga falhas antes de concluir."""
    TARGET.mkdir(parents=True, exist_ok=True)
    results, keys, measurements = {}, {}, {}
    # Processa as duas folhas de acabamento e aplica uma paleta comum de 64 cores opacas ao corpo.
    for state in ('conjuracao', 'vigilia'):
        keys[state], measurements[state] = align_sheet(state)
    palette = vigil.v2.palette_for(keys['conjuracao']+keys['vigilia'], 64)
    # A paleta reduz tons redundantes; o agrupamento de formas vem do redesenho, não deste passe.
    for state in keys:
        keys[state] = vigil.v2.quantize(keys[state], palette)
        if state == 'conjuracao':
            # A fonte v1 fechava na primeira pose; restaura esse contrato após a repintura da folha.
            keys[state][-1] = keys[state][0].copy()
        results[state] = write_state(state, keys[state], measurements[state])
    compare(keys)
    stage = showcase.stage_background()
    # Reutiliza palco e trilhas dos outros Guardiões, selecionando somente a revisão visual do Lobo.
    for mode in ('acao', 'repouso'):
        results[f'showcase_{mode}'] = showcase.build_mode(mode, stage, ART, SHOWCASE)
    receipt = {'states': results, 'runtime_export': False, 'walking_revised': False,
               'style_reference': str((CURUPIRA / 'idle/quadros/Q01.png').relative_to(ROOT))}
    text = json.dumps(receipt, ensure_ascii=False, indent=2)
    (ART / 'alinhamento-e-fontes.json').write_text(text, encoding='utf-8')
    (TARGET / 'receipt.json').write_text(text, encoding='utf-8')
    print(json.dumps({state: results[state]['scene'] for state in keys}, ensure_ascii=False))


if __name__ == '__main__':
    build()
