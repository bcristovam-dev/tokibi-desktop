"""Monta a revisão artística v2 a partir de folhas corporais refinadas."""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# O Python portátil isolado não inclui a pasta do script; permite importar somente o módulo local conhecido.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from animate_lobo_guara_scenes import FOREST_PATH, draw_forest_atmosphere


ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / 'previews-pixel-arts/tokibi-guardioes-brasil-arts/lobo-guara-animacao-v2'
EVIDENCE = ROOT / 'target/lobo-guara-animacao-v2'
SIZE = 320
COUNT = 16
COLORS = 96
TIMES = {
    'vigilia': [200, 180, 160, 130, 100, 90, 100, 140, 180, 180, 200, 210, 220, 210, 200, 200],
    'caminhada': [110, 90, 80, 90, 110, 90, 80, 90, 110, 90, 80, 90, 110, 90, 80, 90],
    'conjuracao': [180, 130, 120, 110, 100, 90, 80, 70, 120, 100, 80, 90, 110, 130, 150, 180],
}


def digest(path: Path) -> str:
    """Lê `path` (entrada local mantida pelo projeto) e retorna SHA-256; propaga erro de leitura."""
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_cels(path: Path) -> list[Image.Image]:
    """Recorta `path`, folha RGBA 4×4 de entrada, em 16 cels novos; falha com alfa vazio.

    A imagem é somente lida; os cels retornados pertencem ao chamador até o fim do render.
    """
    sheet = Image.open(path).convert('RGBA')
    result = []
    # Percorre a grade uma única vez em ordem de leitura, sem tentar detectar personagens por componente.
    for index in range(COUNT):
        x, y = index % 4, index // 4
        cel = sheet.crop((round(x * sheet.width / 4), round(y * sheet.height / 4),
                          round((x + 1) * sheet.width / 4), round((y + 1) * sheet.height / 4)))
        rgba = np.asarray(cel).copy()
        rgba[:, :, 3] = np.where(rgba[:, :, 3] >= 128, 255, 0)
        rgba[rgba[:, :, 3] == 0, :3] = 0
        cel = Image.fromarray(rgba)
        if not cel.getbbox():
            raise ValueError(f'Cel vazio {path.name}: {index}')
        result.append(cel)
    return result


def align(cels: list[Image.Image]) -> tuple[list[Image.Image], dict]:
    """Normaliza `cels` RGBA (16 entradas emprestadas) para 320² com transformação única.

    Retorna imagens novas e medições. Escala e translação são constantes no estado inteiro;
    a caixa variável de cada mão ou cauda não recentra o personagem entre quadros.
    """
    boxes = [cel.getbbox() for cel in cels]
    left, top = min(b[0] for b in boxes), min(b[1] for b in boxes)
    right, bottom = max(b[2] for b in boxes), max(b[3] for b in boxes)
    scale = min(288 / (right - left), 288 / (bottom - top))
    offset = (round(SIZE / 2 - (left + right) * scale / 2), round(307 - bottom * scale))
    result = []
    # Aplica a mesma transformação aos 16 desenhos, conservando a trajetória original dos pés e do tronco.
    for cel in cels:
        resized = cel.resize((round(cel.width * scale), round(cel.height * scale)), Image.Resampling.NEAREST)
        out = Image.new('RGBA', (SIZE, SIZE))
        out.alpha_composite(resized, offset)
        result.append(out)
    return result, {'scale': scale, 'offset': offset, 'union_bounds': [left, top, right, bottom],
                    'alignment': 'transformação única por estado; sem recentrar cada silhueta'}


def palette_for(cels: list[Image.Image], colors: int) -> Image.Image:
    """Retorna paleta P de `colors` (1..256) para os `cels` RGBA lidos sem mutação.

    Reserva cinco tons de magia. Não grava arquivo; a paleta vive até terminar o estado.
    """
    atlas = Image.new('RGB', (SIZE * 4, SIZE * ((len(cels) + 3) // 4)), '#0B0E11')
    # Inclui todos os cels para a paleta não mudar com o tamanho do VFX ou a abertura do manto.
    for i, cel in enumerate(cels):
        matte = Image.new('RGBA', cel.size, '#0B0E11')
        matte.alpha_composite(cel)
        atlas.paste(matte.convert('RGB'), ((i % 4) * SIZE, (i // 4) * SIZE))
    palette = atlas.quantize(colors=colors - 5, dither=Image.Dither.NONE)
    entries = palette.getpalette()[:(colors - 5) * 3]
    entries += [0, 70, 52, 0, 104, 75, 0, 184, 148, 57, 226, 145, 163, 255, 122]
    palette.putpalette(entries + [0] * (768 - len(entries)))
    return palette


def quantize(cels: list[Image.Image], palette: Image.Image) -> list[Image.Image]:
    """Aplica `palette` P compartilhada aos `cels` RGBA; retorna novas imagens com alfa preservado."""
    result = []
    # Quantiza sem dithering e recoloca o alfa de origem, evitando franja escura sobre o cenário.
    for cel in cels:
        out = cel.convert('RGB').quantize(palette=palette, dither=Image.Dither.NONE).convert('RGBA')
        out.putalpha(cel.getchannel('A'))
        rgba = np.asarray(out).copy()
        rgba[rgba[:, :, 3] == 0, :3] = 0
        result.append(Image.fromarray(rgba))
    return result


def seal(frame: int) -> Image.Image:
    """Retorna selo RGBA 640×360 para `frame` (0..15); acende por setores e dissipa no retorno."""
    intensity = [0, 0, 30, 65, 100, 150, 200, 230, 255, 230, 190, 130, 80, 35, 0, 0][frame]
    layer = Image.new('RGBA', (640, 360))
    draw = ImageDraw.Draw(layer)
    # Desenha segmentos e folhas angulares com espaços escuros entre eles; não cobre os pés do personagem.
    for j in range(6):
        a = j * 60 + frame * 4
        draw.arc((350, 329, 514, 351), a, a + 38, fill=(0, 184, 148, intensity), width=2)
        draw.arc((364, 332, 500, 348), a + 8, a + 30, fill=(163, 255, 122, intensity), width=1)
    return layer


def save_gif(frames: list[Image.Image], destination: Path, times: list[int]) -> dict:
    """Grava `frames` RGB em `destination` com `times` ms positivos; relê contagem/tempo/loop.

    Entradas permanecem válidas sob o chamador. Falha se a saída perder tempo ou loop infinito.
    """
    sample = Image.new('RGB', (frames[0].width * 4, frames[0].height * 4))
    # Amostra os 16 quadros para uma paleta GIF estável; não recalcula cores por exposição.
    for i, frame in enumerate(frames):
        sample.paste(frame, ((i % 4) * frame.width, (i // 4) * frame.height))
    palette = sample.quantize(colors=256, dither=Image.Dither.NONE)
    indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    indexed[0].save(destination, save_all=True, append_images=indexed[1:], duration=times,
                    loop=0, disposal=2, optimize=False)
    with Image.open(destination) as decoded:
        durations, hashes = [], []
        # Relê cada exposição real para detectar fusão de quadros idênticos e perda de duração.
        for i in range(decoded.n_frames):
            decoded.seek(i)
            durations.append(decoded.info.get('duration', 0))
            hashes.append(hashlib.sha256(decoded.convert('RGB').tobytes()).hexdigest())
        if sum(durations) != sum(times) or decoded.info.get('loop') != 0:
            raise ValueError(f'Tempo/loop incorreto em {destination.name}')
        return {'frames': decoded.n_frames, 'unique_frames': len(set(hashes)),
                'duration_ms': sum(durations), 'loop': 0}


def export(state: str, cels: list[Image.Image], background: Image.Image) -> dict:
    """Exporta `state` (nome em TIMES), `cels` 320² RGBA e `background` RGB 640×360.

    Retorna recibo; grava PNGs, folhas e GIFs de revisão, sem tocar o runtime ou fontes.
    """
    folder = ART / state
    (folder / 'quadros').mkdir(parents=True, exist_ok=True)
    contact = Image.new('RGB', (SIZE * 4, (SIZE + 22) * 4), '#0B0E11')
    sheet = Image.new('RGBA', (SIZE * 4, SIZE * 4))
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 14)
    scenes, isolated = [], []
    # Salva e compõe cada cel em ordem, sempre com a mesma âncora de cena e sem deformação de malha.
    for i, cel in enumerate(cels):
        cel.save(folder / 'quadros' / f'Q{i:02d}.png')
        sheet.alpha_composite(cel, ((i % 4) * SIZE, (i // 4) * SIZE))
        matte = Image.new('RGBA', cel.size, '#0B0E11')
        matte.alpha_composite(cel)
        isolated.append(matte.convert('RGB'))
        contact.paste(matte.convert('RGB'), ((i % 4) * SIZE, (i // 4) * (SIZE + 22)))
        ImageDraw.Draw(contact).text(((i % 4) * SIZE + 6, (i // 4) * (SIZE + 22) + SIZE),
                                     f'Q{i:02d}', font=font, fill='#D4AF37')
        scene = draw_forest_atmosphere(background.convert('RGBA'), i)
        if state == 'conjuracao':
            scene = Image.alpha_composite(scene, seal(i))
        shadow = Image.new('RGBA', (640, 360))
        ImageDraw.Draw(shadow).ellipse((361, 339, 505, 349), fill=(3, 8, 11, 120))
        scene = Image.alpha_composite(scene, shadow)
        scene.alpha_composite(cel, (272, 36))
        scenes.append(scene.convert('RGB'))
    sheet.save(folder / 'sprite-sheet-16q-320.png')
    contact.save(folder / 'contato-16q.png')
    peak = 8 if state == 'conjuracao' else 0
    scenes[peak].save(folder / 'cena-640x360.png')
    scenes[peak].resize((2560, 1440), Image.Resampling.NEAREST).save(folder / 'cena-qhd.png')
    keys = Image.new('RGB', (1280, 720))
    # Reúne quatro momentos da cena para revisar postura e magia sem depender do player.
    for j, i in enumerate((0, 4, 8, 12)):
        keys.paste(scenes[i], ((j % 2) * 640, (j // 2) * 360))
    keys.save(folder / 'cena-quatro-atos.png')
    return {'scene': save_gif(scenes, folder / 'cena-640x360.gif', TIMES[state]),
            'character': save_gif(isolated, folder / 'personagem-320.gif', TIMES[state]),
            'body_unique_cels': len({hashlib.sha256(c.tobytes()).hexdigest() for c in cels})}


def build() -> None:
    """Executa fontes fixas do pacote v2; grava previews e recibo em target, propagando falhas."""
    ART.mkdir(parents=True, exist_ok=True)
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    background = Image.open(FOREST_PATH).convert('RGB').resize((640, 360), Image.Resampling.LANCZOS)
    aligned, measurements, sources = {}, {}, {}
    # Mede os três estados sem recentrar os membros entre quadros; mantém as fontes em leitura.
    for state in TIMES:
        source = ART / 'fontes' / f'{state}-16q.png'
        aligned[state], measurements[state] = align(load_cels(source))
        sources[state] = digest(source)
    palette = palette_for([cel for cels in aligned.values() for cel in cels], COLORS)
    results = {}
    # Reusa a paleta entre todos os estados para conservar os materiais durante a troca de ação.
    for state, cels in aligned.items():
        cels = quantize(cels, palette)
        arrays = [np.asarray(cel) for cel in cels]
        transitions = [int(np.count_nonzero(np.any(arrays[i] != arrays[(i + 1) % COUNT], axis=2)))
                       for i in range(COUNT)]
        results[state] = {'source_sha256': sources[state], 'alignment': measurements[state],
                          'changed_pixels_per_transition_including_loop': transitions,
                          'alpha_binary': all(set(np.unique(a[:, :, 3])).issubset({0, 255}) for a in arrays),
                          **export(state, cels, background)}
    (EVIDENCE / 'receipt.json').write_text(json.dumps({'palette_colors': COLORS,
        'canvas': [SIZE, SIZE], 'stages': results, 'runtime_export': False}, ensure_ascii=False, indent=2), encoding='utf-8')
    comparison()
    print(json.dumps(results, ensure_ascii=False, indent=2))


def comparison() -> None:
    """Grava comparação v1/v2 em altura igual de revisão; fontes são somente lidas.

    Sem parâmetros ou retorno. A ampliação NEAREST serve à comparação, não redefine a grade nativa.
    """
    board = Image.new('RGB', (1280, 720), '#0B0E11')
    draw = ImageDraw.Draw(board)
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 23)
    paths = [ART.parent / 'lobo-guara-animacao-v1/conjuracao/quadros/Q00.png',
             ART / 'conjuracao/quadros/Q00.png']
    # Iguala apenas a altura visível na prancha para comparar rosto, mão e qualidade de borda.
    for i, path in enumerate(paths):
        cel = Image.open(path).convert('RGBA')
        cel = cel.crop(cel.getbbox())
        cel = cel.resize((round(cel.width * 570 / cel.height), 570), Image.Resampling.NEAREST)
        board.paste(cel, (i * 640 + (640 - cel.width) // 2, 90), cel)
        draw.text((i * 640 + 35, 24), ['V1 | referencia anterior', 'V2 | desenho refinado'][i],
                  font=font, fill='#D4AF37')
    draw.text((35, 681), 'Altura igualada apenas nesta comparacao | NEAREST', font=font, fill='#A3FF7A')
    board.save(ART / 'comparacao-v1-v2.png')


if __name__ == '__main__':
    build()
