"""Compõe 32 fases de magia com faíscas e gotas incandescentes sobre a atuação aprovada."""

from __future__ import annotations

import hashlib
import json
import math
import shutil
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# Resolve os compositores locais conhecidos também no Python portátil isolado.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import polish_lobo_guara_magic_v6 as v6

v5 = v6.v5
ART = v6.ART.parent / 'lobo-guara-magia-v7-32q'
TARGET = v5.v2.ROOT / 'target/lobo-guara-magia-v7-32q'
SOURCE = ART / 'fontes/espiral-derretendo-32q.png'
COUNT = 32
DROP_BIRTHS = [6, 9, 11, 13, 15, 17, 19, 20]
SPARK_BIRTHS = [4, 7, 9, 11, 13, 14, 15, 16, 17, 18, 20, 21, 23]
TIMES = [part for ms in v5.TIMES for part in (((ms // 20) * 10), ms - (ms // 20) * 10)]
STARTS = np.cumsum([0] + TIMES[:-1]).tolist()


def read_sheet() -> list[Image.Image]:
    """Lê a fonte fixa 8×4 e retorna 32 RGBA novos; mantém vazias somente fases finais previstas."""
    sheet = Image.open(SOURCE).convert('RGBA')
    result = []
    # Recorta as 32 células em ordem, sem detecção por componentes que confundiria faíscas com outro quadro.
    for i in range(COUNT):
        x, y = i % 8, i // 8
        cel = sheet.crop((round(x*sheet.width/8), round(y*sheet.height/4),
                          round((x+1)*sheet.width/8), round((y+1)*sheet.height/4)))
        pixels = np.asarray(cel).copy()
        pixels[:, :, 3] = np.where(pixels[:, :, 3] >= 128, 255, 0)
        pixels[pixels[:, :, 3] == 0, :3] = 0
        result.append(Image.fromarray(pixels))
    return result


def layout(frame: int) -> tuple[float, float, float]:
    """Retorna centro x/y e largura em pixels de palco para `frame` inteiro 0..31.

    A carga segue a palma da pose sustentada; a trajetória desprendida interpola entre chaves após Q16.
    """
    phase = min(frame / 2, 15)
    first = int(phase)
    last = min(first+1, 15)
    weight = phase-first
    x, y, _ = v5.ORB[first]
    width = v6.WIDTHS[first]*(1-weight) + v6.WIDTHS[last]*weight
    if frame > 16:
        x1 = 239 if first == 9 else v5.ORB[first][0]
        x2 = 239 if last == 9 else v5.ORB[last][0]
        x = x1*(1-weight)+x2*weight
        y = v5.ORB[first][1]*(1-weight)+v5.ORB[last][1]*weight
    if frame in (28, 29):
        x, y, width = (282, 70, 4) if frame == 28 else (286, 66, 2)
    if frame >= 30:
        x, y, width = 180, 93, 6 if frame == 30 else 8
    return (x+20)*.8, y*.8, width*.8


def core_layer(source: Image.Image, frame: int) -> tuple[Image.Image, tuple[float, float, float, float]]:
    """Enquadra `source` RGBA de `frame` 0..31; retorna camada 256×216 e centro/raios para emissão.

    A imagem é somente lida. Fases finais vazias recebem uma brasa mínima; fase de carga vazia é erro.
    """
    out = Image.new('RGBA', v5.CANVAS)
    cx, cy, width = layout(frame)
    area = source.getbbox()
    if area is None:
        if frame < 26:
            raise ValueError(f'Fonte VFX sem conteúdo na fase {frame}')
        ImageDraw.Draw(out).point((round(cx), round(cy)), fill='#00684B')
        return out, (cx, cy, 1, 1)
    cel = source.crop(area)
    w = max(1, round(width))
    h = max(1, round(cel.height*w/cel.width))
    cel = cel.resize((w, h), Image.Resampling.NEAREST)
    out.alpha_composite(cel, (round(cx-w/2), round(cy-h/2)))
    return out, (cx, cy, w/2, h/2)


def molten_drops(frame: int, centers: list[tuple]) -> tuple[Image.Image, list[dict]]:
    """Desenha gotas em `frame` 0..31 a partir de `centers` (32 centros/raios em pixels).

    Retorna RGBA novo e partículas vivas com idade em segundos. O pescoço afina, a gota cai sob
    gravidade, encolhe e escurece; não usa redimensionamento da esfera nem desloca o corpo.
    """
    layer = Image.new('RGBA', v5.CANVAS)
    draw = ImageDraw.Draw(layer)
    live = []
    # Cada nascimento tem origem própria na borda inferior; encerra após a vida útil para fechar o loop sem salto.
    for particle, born in enumerate(DROP_BIRTHS):
        age = (STARTS[frame]-STARTS[born])/1000
        life = .30 + (particle % 3)*.035
        if age < 0 or age >= life:
            continue
        cx, cy, rx, ry = centers[born]
        offset = [-.65, .18, .66, -.28, .42, -.5, .08, .55][particle]
        x0, y0 = cx+rx*offset, cy+ry*.67
        x = x0 + (particle % 3-1)*8*age
        y = y0 + 15*age + .5*420*age*age
        head_x, head_y = round(x), round(y)
        fraction = age/life
        color = (163, 255, 122, 255) if fraction < .4 else ((0, 184, 148, 255) if fraction < .72 else (0, 104, 75, 255))
        if age < .10:
            draw.line((round(x0), round(y0-2), head_x, head_y), fill='#00684B', width=1)
        if fraction < .65:
            draw.polygon([(head_x, head_y-3), (head_x-2, head_y), (head_x-1, head_y+2),
                          (head_x+1, head_y+2), (head_x+2, head_y)], fill=color)
            draw.line((head_x, head_y-1, head_x, head_y+1), fill='#E1FFCE', width=1)
        elif fraction < .86:
            draw.rectangle((head_x, head_y, head_x+1, head_y+1), fill=color)
        else:
            draw.point((head_x, head_y), fill=color)
        live.append({'birth': born, 'age_seconds': round(age, 4), 'x': head_x, 'y': head_y})
    return layer, live


def sparks(frame: int, centers: list[tuple]) -> tuple[Image.Image, list[dict]]:
    """Retorna faíscas RGBA e estados vivos para `frame` 0..31 e `centers` de 32 fases.

    Nascimentos determinísticos usam arco, desaceleração horizontal e gravidade; o brilho morre por cor/tamanho.
    """
    layer = Image.new('RGBA', v5.CANVAS)
    draw = ImageDraw.Draw(layer)
    live = []
    # Varia fase, ângulo e velocidade para evitar grade; cada faísca desaparece antes da retomada da brasa.
    for particle, born in enumerate(SPARK_BIRTHS):
        age = (STARTS[frame]-STARTS[born])/1000
        life = .22 + (particle % 3)*.045
        if age < 0 or age >= life:
            continue
        cx, cy, rx, ry = centers[born]
        angle = particle*2.399 + .4
        speed = 34+(particle % 4)*9
        vx, vy = math.cos(angle)*speed, math.sin(angle)*speed*.5-12
        x = cx+rx*.8*math.cos(angle)+vx*(1-math.exp(-4*age))/4
        y = cy+ry*.8*math.sin(angle)+vy*age+55*age*age
        px, py = round(x), round(y)
        fraction = age/life
        color = '#A3FF7A' if fraction < .45 else ('#00B894' if fraction < .75 else '#00684B')
        if fraction < .35:
            draw.line((px-round(math.cos(angle)*2), py-round(math.sin(angle)*2), px, py), fill=color, width=1)
            draw.point((px, py), fill='#E1FFCE')
        else:
            draw.point((px, py), fill=color)
        live.append({'birth': born, 'age_seconds': round(age, 4), 'x': px, 'y': py})
    return layer, live


def pulse(frame: int) -> Image.Image:
    """Retorna arcos de emissão em `frame` 0..31, interpolados durante o disparo sem mover a origem."""
    out = Image.new('RGBA', v5.CANVAS)
    phase = frame/2-8
    if phase < 0 or phase > 3.5:
        return out
    rx, ry = round(5+phase*4), round(10+phase*4)
    alpha = round(220*(1-phase/4))
    draw = ImageDraw.Draw(out)
    # Três segmentos abertos crescem no ponto do disparo enquanto o braço recua.
    for offset in (15, 145, 270):
        draw.arc((185-rx, 89-ry, 185+rx, 89+ry), offset, offset+60,
                 fill=(0, 184, 148, alpha), width=1)
    return out


def palette_fragment(frames: list[Image.Image], colors: int) -> list[int]:
    """Amostra `frames` RGB de mesmo tamanho em grade 8×4 e retorna `colors` entradas RGB."""
    w, h = frames[0].size
    atlas = Image.new('RGB', (w*8, h*4), '#0B0E11')
    # Cada uma das 32 fases participa da paleta para conservar gotas e faíscas tardias na exportação.
    for i, frame in enumerate(frames):
        atlas.paste(frame.convert('RGB'), ((i % 8)*w, (i // 8)*h))
    return atlas.quantize(colors=colors, dither=Image.Dither.NONE).getpalette()[:colors*3]


def save_gif(frames: list[Image.Image], path: Path, palette: Image.Image) -> dict:
    """Exporta `frames` RGB em `path` usando `palette` P e 32 tempos TIMES, todos em ms.

    Retorna metadados relidos; falha se perder duração/loop. Fases consecutivas iguais podem ser fundidas.
    """
    indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    indexed[0].save(path, save_all=True, append_images=indexed[1:], duration=TIMES,
                    loop=0, disposal=2, optimize=False)
    durations, hashes = [], []
    with Image.open(path) as decoded:
        # Inspeciona as exposições decodificadas em vez de assumir a contagem entregue ao encoder.
        for i in range(decoded.n_frames):
            decoded.seek(i)
            durations.append(int(decoded.info.get('duration', 0)))
            hashes.append(hashlib.sha256(decoded.convert('RGB').tobytes()).hexdigest())
        if sum(durations) != sum(TIMES) or decoded.info.get('loop') != 0:
            raise ValueError(f'GIF perdeu tempo ou loop: {path.name}')
        return {'frames': decoded.n_frames, 'unique_frames': len(set(hashes)),
                'duration_ms': sum(durations), 'loop': 0}


def build() -> None:
    """Gera 32 fases reais de VFX, partículas/camadas, cenas e recibo; preserva fontes e outros estados."""
    ART.mkdir(parents=True, exist_ok=True)
    TARGET.mkdir(parents=True, exist_ok=True)
    sources = read_sheet()
    pairs = [core_layer(source, frame) for frame, source in enumerate(sources)]
    centers = [entry[1] for entry in pairs]
    background = Image.open(v5.v2.FOREST_PATH).convert('RGB').resize((640, 360), Image.Resampling.LANCZOS)
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 13)
    scenes, characters, effects, details, particle_previews = [], [], [], [], []
    reports = []
    contact = Image.new('RGB', (2048, 952), '#0B0E11')
    fx_contact = Image.new('RGB', (2048, 952), '#0B0E11')
    body_hashes = []
    # Sustenta cada desenho corporal aprovado por duas exposições; núcleo e partículas evoluem em todas as 32 fases.
    for frame in range(COUNT):
        key = frame//2
        layers, hashes = {}, {}
        # Corpo e selo são cópias binárias da v6; a duração de cada chave é repartida, sem deformação anatômica.
        for name in ('corpo', 'selo'):
            source = v6.ART / name / 'quadros' / f'Q{key:02d}.png'
            destination = ART / name / 'quadros' / f'Q{frame:02d}.png'
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, destination)
            hashes[name] = v5.v2.digest(source)
            if hashes[name] != v5.v2.digest(destination):
                raise ValueError('Cópia de corpo/selo divergente da chave aprovada.')
            layers[name] = Image.open(destination).convert('RGBA')
        body_hashes.append(hashes['corpo'])
        drops, drop_states = molten_drops(frame, centers)
        embers, spark_states = sparks(frame, centers)
        emission = pulse(frame)
        core = pairs[frame][0]
        particles = Image.alpha_composite(embers, drops)
        magic = Image.alpha_composite(Image.alpha_composite(emission, core), particles)
        character = Image.alpha_composite(layers['corpo'], magic)
        # Mantém todos os índices inclusive nos planos temporariamente vazios para sincronização direta.
        for name, layer in [('nucleo', core), ('emissao', emission), ('faiscas', embers), ('gotas', drops),
                            ('magia', magic), ('personagem', character)]:
            folder = ART / name / 'quadros'
            folder.mkdir(parents=True, exist_ok=True)
            layer.save(folder / f'Q{frame:02d}.png')
        matte = Image.new('RGBA', v5.CANVAS, '#0B0E11')
        matte.alpha_composite(character)
        characters.append(matte.convert('RGB'))
        fx_matte = Image.new('RGBA', v5.CANVAS, '#0B0E11')
        fx_matte.alpha_composite(magic)
        effects.append(fx_matte.convert('RGB'))
        particle_matte = Image.new('RGBA', v5.CANVAS, '#0B0E11')
        particle_matte.alpha_composite(particles)
        particle_previews.append(particle_matte.convert('RGB'))
        scene = v5.v2.draw_forest_atmosphere(background.convert('RGBA'), frame/2)
        scene = Image.alpha_composite(scene, layers['selo'])
        shadow = Image.new('RGBA', (640, 360))
        ImageDraw.Draw(shadow).ellipse((386, 326, 477, 333), fill=(3, 8, 11, 115))
        scene = Image.alpha_composite(scene, shadow)
        scene.alpha_composite(character, v5.ORIGIN)
        scenes.append(scene.convert('RGB'))
        details.append(scenes[-1].crop((438, 165, 572, 312)).resize((536, 588), Image.Resampling.NEAREST))
        contact.paste(characters[-1], ((frame % 8)*256, (frame // 8)*238))
        fx_contact.paste(effects[-1], ((frame % 8)*256, (frame // 8)*238))
        # Rótulos de revisão ficam fora das áreas de sprite transparente.
        for board in (contact, fx_contact):
            ImageDraw.Draw(board).text(((frame % 8)*256+5, (frame // 8)*238+216),
                                      f'Q{frame:02d}', font=font, fill='#D4AF37')
        reports.append({'frame': frame, 'body_key': key, 'body_sha256': hashes['corpo'],
            'seal_sha256': hashes['selo'], 'drops': drop_states, 'sparks': spark_states})
    contact.save(ART / 'personagem-contato-32q.png')
    fx_contact.save(ART / 'magia-contato-32q.png')
    # Exporta oito folhas de camadas em 8×4, com os 32 PNGs originais preservados em cada diretório.
    for name in ('corpo', 'selo', 'nucleo', 'emissao', 'faiscas', 'gotas', 'magia', 'personagem'):
        size = (640, 360) if name == 'selo' else v5.CANVAS
        sheet = Image.new('RGBA', (size[0]*8, size[1]*4))
        # Posiciona cada quadro pelo índice; não agrupa componentes ou elimina fases vazias.
        for frame in range(COUNT):
            cel = Image.open(ART / name / 'quadros' / f'Q{frame:02d}.png').convert('RGBA')
            sheet.alpha_composite(cel, ((frame % 8)*size[0], (frame // 8)*size[1]))
        sheet.save(ART / name / 'sprite-sheet-32q.png')
    scenes[16].save(ART / 'cena.png')
    scenes[16].resize((2560, 1440), Image.Resampling.NEAREST).save(ART / 'cena-qhd.png')
    keys = Image.new('RGB', (1280, 720))
    # Exibe início da carga, gotejamento, ápice e dissipação no roteiro estático.
    for cell, frame in enumerate((4, 13, 16, 23)):
        keys.paste(scenes[frame], ((cell % 2)*640, (cell // 2)*360))
    keys.save(ART / 'cena-quatro-atos.png')
    entries = palette_fragment(characters, 64)+palette_fragment(effects, 48)
    entries += background.quantize(colors=136, dither=Image.Dither.NONE).getpalette()[:136*3]
    entries += [0, 70, 52, 0, 104, 75, 0, 184, 148, 57, 226, 145,
                163, 255, 122, 225, 255, 206, 212, 175, 55, 11, 14, 17]
    palette = Image.new('P', (1, 1))
    palette.putpalette(entries)
    receipt = {'source_sha256': v5.v2.digest(SOURCE), 'durations_ms': TIMES,
        'body_key_count': 16, 'body_unique_images': len(set(body_hashes)), 'frames': reports,
        'scene': save_gif(scenes, ART / 'cena.gif', palette),
        'character': save_gif(characters, ART / 'personagem.gif', palette),
        'magic': save_gif(effects, ART / 'magia.gif', palette),
        'particles': save_gif(particle_previews, ART / 'particulas.gif', palette),
        'detail': save_gif(details, ART / 'magia-detalhe-4x.gif', palette), 'runtime_export': False}
    if reports[0]['drops'] or reports[0]['sparks'] or reports[-1]['drops'] or reports[-1]['sparks']:
        raise ValueError('As partículas precisam nascer e apagar dentro do ciclo, sem atravessar a emenda.')
    if receipt['scene']['frames'] != COUNT or receipt['magic']['frames'] != COUNT:
        raise ValueError('Cena e magia precisam preservar 32 exposições reais.')
    manifest = {'frame_count': COUNT, 'durations_ms': TIMES, 'character_canvas': v5.CANVAS,
        'scene_canvas': [640, 360], 'character_origin': v5.ORIGIN,
        'composite_order': ['background', 'selo', 'shadow', 'corpo', 'magia'],
        'magic_contains': ['nucleo', 'emissao', 'faiscas', 'gotas'],
        'body_source_key_per_frame': [i//2 for i in range(COUNT)]}
    (ART / 'camadas-e-tempos.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    # Agrupa somente os quadros/camadas e o contrato de montagem; evita incluir fontes ou o próprio arquivo ZIP.
    with ZipFile(ART / 'quadros-camadas-32q.zip', 'w', ZIP_DEFLATED) as archive:
        archive.write(ART / 'camadas-e-tempos.json', 'camadas-e-tempos.json')
        for name in ('corpo', 'selo', 'nucleo', 'emissao', 'faiscas', 'gotas', 'magia', 'personagem'):
            # A ordem por índice é mantida dentro de cada camada para importação direta em editores de sprites.
            for frame in range(COUNT):
                path = ART / name / 'quadros' / f'Q{frame:02d}.png'
                archive.write(path, str(path.relative_to(ART)))
            sheet_path = ART / name / 'sprite-sheet-32q.png'
            archive.write(sheet_path, str(sheet_path.relative_to(ART)))
    (TARGET / 'receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(receipt, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    build()
