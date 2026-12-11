"""Atualiza o elenco na Mata com Boitatá e Lobo-Guará refinados, em ação e repouso."""

from __future__ import annotations

from bisect import bisect_right
import hashlib
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# Reutiliza os compositores locais e a moldura do showcase anterior no Python portátil isolado.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_guardioes_hd_showcase as previous
import melt_lobo_guara_magic_v7 as wolf

ART = previous.ART
OUT = ART / 'hd-showcase/elenco-mata-v2'
TARGET = previous.ROOT / 'target/guardioes-hd-showcase-v2'
POSITIONS = {'boitata': 78, 'capivara': 184, 'tokibi': 290, 'curupira': 395, 'lobo_guara': 518}
ORDER = list(POSITIONS)
FOOT = 260
HUMANOID_SCALE = .8
NAMES = {'boitata': 'BOITATÁ', 'capivara': 'CAPIVARA', 'tokibi': 'TOKIBI',
         'curupira': 'CURUPIRA', 'lobo_guara': 'LOBO-GUARÁ'}
SUBTITLES = {**previous.SUBTITLES, 'lobo_guara': 'Mago do Cerrado'}


def read_frames(folder: Path, count: int, start: int = 0) -> list[Image.Image]:
    """Lê `count` PNGs RGBA Qxx em `folder`, começando em `start`; retorna imagens independentes.

    Entradas locais são somente lidas; falhas de acesso/imagem são propagadas.
    """
    result = []
    # Lê em ordem temporal e libera cada descritor de arquivo assim que o RGBA é copiado.
    for index in range(start, start+count):
        with Image.open(folder / f'Q{index:02d}.png') as image:
            result.append(image.convert('RGBA'))
    return result


def json_file(path: Path) -> dict:
    """Lê `path` UTF-8 local e retorna seus metadados; propaga falhas de leitura/JSON."""
    return json.loads(path.read_text(encoding='utf-8'))


def load_tracks(mode: str, wolf_style_root: Path | None = None) -> dict:
    """Carrega fontes de `mode` (`acao` ou `repouso`) e retorna trilhas RGBA/tempos/âncoras.

    `wolf_style_root`, entrada opcional, seleciona a revisão local de acabamento do Lobo;
    quando nula, mantém as fontes anteriores. Não altera fontes. Capivara/Tokibi seguem provisórios.
    """
    tracks = {}
    # Mantém as duas identidades ainda não refinadas nas folhas já usadas no showcase anterior.
    for name in ('capivara', 'tokibi'):
        cels = previous.load_cels(name)
        boxes = [cel.getbbox() for cel in cels]
        area = (min(b[0] for b in boxes), min(b[1] for b in boxes),
                max(b[2] for b in boxes), max(b[3] for b in boxes))
        max_w, max_h = previous.LIMITS[name]
        factor = min(max_w/(area[2]-area[0]), max_h/(area[3]-area[1]))
        tracks[name] = {'cels': cels, 'times': [90]*24, 'anchor': ((area[0]+area[2])/2, area[3]-1),
                        'scale': factor, 'source': f'sprites/guardiao_{name}_96_idle_grid.png'}
    cur_state = 'work' if mode == 'acao' else 'idle'
    cur_root = previous.CURUPIRA_LOOPS / cur_state
    cur = read_frames(cur_root / 'quadros', 24, 1)
    if mode == 'acao':
        magic = read_frames(cur_root / 'quadros-magia', 24, 1)
        # O work já tem camada própria; compõe-a uma vez, sem duplicar luz ou partículas.
        for cel, effect in zip(cur, magic):
            cel.alpha_composite(effect)
    cur_times = json_file(previous.CURUPIRA_LOOPS / 'alinhamento.json')['estados'][cur_state]['duracoes_ms']
    tracks['curupira'] = {'cels': cur, 'times': cur_times, 'anchor': (108, 183), 'scale': HUMANOID_SCALE,
                         'source': str(cur_root.relative_to(ART))}
    boi_root = ART / 'comfyui-calibracao' / ('boitata-alerta-cauda-v1' if mode == 'acao' else 'boitata-idle-v2')
    boi = read_frames(boi_root / 'quadros/personagem', 24)
    boxes = [cel.getbbox() for cel in boi]
    width = max(b[2] for b in boxes)-min(b[0] for b in boxes)
    height = max(b[3] for b in boxes)-min(b[1] for b in boxes)
    tracks['boitata'] = {'cels': boi, 'times': json_file(boi_root / 'rig.json')['durations_ms'],
        'anchor': ((min(b[0] for b in boxes)+max(b[2] for b in boxes))/2, max(b[3] for b in boxes)-1),
        'scale': min(108/width, 152/height), 'source': str(boi_root.relative_to(ART))}
    wolf_root = wolf.ART if mode == 'acao' else ART / 'lobo-guara-vigilia-v4/vigilia'
    count = 32 if mode == 'acao' else 16
    tracks['lobo_guara'] = {'cels': read_frames(wolf_root / ('personagem/quadros' if mode == 'acao' else 'quadros'), count),
        'times': wolf.TIMES if mode == 'acao' else [220, 200, 180, 160, 80, 80, 100, 180, 200, 220, 220, 150, 180, 200, 220, 240],
        'anchor': (118 if mode == 'acao' else 108, 198), 'scale': HUMANOID_SCALE,
        'source': str(wolf_root.relative_to(ART))}
    if mode == 'acao':
        tracks['lobo_guara']['seal'] = read_frames(wolf_root / 'selo/quadros', count)
    if wolf_style_root is not None:
        revised = wolf_style_root / ('conjuracao' if mode == 'acao' else 'vigilia')
        tracks['lobo_guara']['cels'] = read_frames(revised / 'personagem/quadros', count)
        tracks['lobo_guara']['source'] = str(revised.relative_to(ART))
    return tracks


def stage_background() -> Image.Image:
    """Gera palco 640×360 com pedestais/placas/moldura existentes e fontes locais; não grava arquivos."""
    with Image.open(wolf.v5.v2.FOREST_PATH) as source:
        stage = source.convert('RGBA').resize((640, 360), Image.Resampling.LANCZOS).resize((2560, 1440), Image.Resampling.NEAREST)
    # A ordem libera espaço à direita para o projétil e preserva uma área própria por Guardião.
    for name in ORDER:
        x = POSITIONS[name]*4
        previous.draw_mossy_pedestal(stage, x, 1026)
        previous.draw_nameplate(stage, x, 1096, '', '')
    stage = previous.draw_obsidian_frame(stage, header_title='').resize((640, 360), Image.Resampling.NEAREST)
    draw = ImageDraw.Draw(stage)
    title = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 13)
    label = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 10)
    small = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 8)
    draw.rounded_rectangle((221, 13, 419, 36), radius=4, fill='#101b21', outline='#a88745')
    draw.text((320, 24), 'GUARDIÕES DO BRASIL', font=title, fill='#f5e0a2', anchor='mm')
    # Legendas ficam no grid lógico, fora das áreas de personagem e magia.
    for name in ORDER:
        x = POSITIONS[name]
        draw.text((x, 284), NAMES[name], font=label, fill='#f5e0a2', anchor='mm')
        draw.text((x, 296), SUBTITLES[name], font=small, fill='#a3efbc', anchor='mm')
    return stage


def timeline(tracks: dict, period: int) -> tuple[list[int], list[int]]:
    """Sincroniza `tracks` em uma volta de `period` ms, retornando instantes e exposições em múltiplos de 10 ms.

    Reúne todas as mudanças reais de fonte para não descartar fases curtas de cauda ou VFX.
    Os arquivos de origem mantêm tempos próprios; somente a apresentação coletiva é sincronizada.
    """
    events = {0, period}
    # Cada trilha ganha seus tempos relativos normalizados; eventos coincidentes compartilham uma exposição.
    for track in tracks.values():
        total = sum(track['times'])
        elapsed, starts = 0, []
        # Acumula cada exposição nativa e converte seu início para a volta coletiva, encerrando no último cel.
        for hold in track['times']:
            point = round(elapsed/total*period/10)*10
            starts.append(point)
            events.add(point)
            elapsed += hold
        track['starts'] = starts
    points = sorted(events)
    return points[:-1], [b-a for a, b in zip(points, points[1:])]


def prepare(tracks: dict) -> None:
    """Acrescenta versões NEAREST e posição de palco às `tracks` mutáveis; não altera os cels de origem."""
    # Uma escala/âncora fixa por trilha mantém o chão e a proporção entre Lobo e Curupira em toda a volta.
    for name, track in tracks.items():
        factor = track['scale']
        ax, ay = track['anchor']
        track['position'] = (round(POSITIONS[name]-ax*factor), round(FOOT-ay*factor))
        track['fitted'] = [cel.resize((round(cel.width*factor), round(cel.height*factor)), Image.Resampling.NEAREST)
                           for cel in track['cels']]
        # Nenhuma fase pode tocar a moldura ou as legendas, mesmo durante o voo do projétil.
        for index, cel in enumerate(track['fitted']):
            x0, y0, x1, y1 = cel.getbbox()
            px, py = track['position']
            if x0+px < 16 or x1+px > 628 or y0+py < 42 or y1+py > 273:
                raise ValueError(f'{name} Q{index:02d} invade margem/legenda do showcase.')


def export_gif(frames: list[Image.Image], path: Path, holds: list[int], palette: Image.Image, scale: int = 1) -> dict:
    """Grava `frames` RGB em `path` com `holds` ms, `palette` P e ampliação NEAREST inteira `scale`.

    Retorna contagem/tempo/dimensões relidos; falha se duração ou loop infinito divergirem.
    """
    indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    if scale != 1:
        indexed = [frame.resize((frame.width*scale, frame.height*scale), Image.Resampling.NEAREST) for frame in indexed]
    expected = {hashlib.sha256(frame.convert('RGB').tobytes()).hexdigest() for frame in indexed}
    # Manter o quadro anterior permite codificar só o retângulo alterado; cada retângulo repõe inclusive o fundo.
    indexed[0].save(path, save_all=True, append_images=indexed[1:], duration=holds, loop=0, disposal=1, optimize=False)
    duration, hashes = 0, set()
    with Image.open(path) as image:
        # Relê cada exposição real para conferir o GIF que será mostrado ao usuário.
        for i in range(image.n_frames):
            image.seek(i)
            duration += int(image.info.get('duration', 0))
            hashes.add(hashlib.sha256(image.convert('RGB').tobytes()).hexdigest())
        if duration != sum(holds) or image.info.get('loop') != 0 or hashes != expected:
            raise ValueError(f'GIF inválido: {path.name}')
        return {'frames': image.n_frames, 'unique_frames': len(hashes), 'duration_ms': duration, 'size': image.size, 'loop': 0}


def build_mode(mode: str, stage: Image.Image, wolf_style_root: Path | None = None,
               output_root: Path | None = None) -> dict:
    """Compõe `mode` (ação/repouso) sobre `stage` RGBA emprestado 640×360 e retorna recibo.

    `wolf_style_root` seleciona a revisão artística opcional; nulo mantém fontes antigas.
    `output_root` recebe os arquivos novos; nulo usa OUT. Não altera imagens/fontes de entrada;
    falhas de margem, leitura, gravação ou validação do GIF são propagadas.
    """
    tracks = load_tracks(mode, wolf_style_root)
    period = 2160 if mode == 'acao' else 2830
    points, holds = timeline(tracks, period)
    prepare(tracks)
    frames, foregrounds, usage = [], [], {name: set() for name in ORDER}
    snapshots = []
    # Recompõe o grupo em cada mudança efetiva, preservando todas as fases das fontes sincronizadas.
    for instant in points:
        selected = {name: bisect_right(track['starts'], instant)-1 for name, track in tracks.items()}
        foreground = Image.new('RGBA', (640, 360))
        wolf_track = tracks['lobo_guara']
        if 'seal' in wolf_track:
            factor = wolf_track['scale']
            seal = wolf_track['seal'][selected['lobo_guara']]
            seal = seal.resize((round(640*factor), round(360*factor)), Image.Resampling.NEAREST)
            px, py = wolf_track['position']
            offset = (round(px-wolf.v5.ORIGIN[0]*factor), round(py-wolf.v5.ORIGIN[1]*factor))
            foreground.alpha_composite(seal, offset)
        # Personagens ocupam posições fixas; nenhum recorte variável recentra mãos, cauda ou projétil.
        for name in ORDER:
            index = selected[name]
            usage[name].add(index)
            foreground.alpha_composite(tracks[name]['fitted'][index], tracks[name]['position'])
        frame = stage.copy()
        frame.alpha_composite(foreground)
        frames.append(frame.convert('RGB'))
        matte = Image.new('RGBA', foreground.size, '#0B0E11')
        matte.alpha_composite(foreground)
        foregrounds.append(matte.convert('RGB'))
        snapshots.append(selected)
    # Cada índice de origem precisa aparecer; a linha de tempo não sacrifica as 32 fases da magia para caber em 24.
    for name, track in tracks.items():
        if len(usage[name]) != len(track['cels']):
            raise ValueError(f'Fases omitidas de {name}: {sorted(usage[name])}')
    folder = (output_root or OUT) / mode
    folder.mkdir(parents=True, exist_ok=True)
    atlas = Image.new('RGB', (640*8, 360*((len(foregrounds)+7)//8)), '#0B0E11')
    # Reserva peso de cor ao elenco inteiro e às magias, independentemente da área ocupada na Mata.
    for i, foreground in enumerate(foregrounds):
        atlas.paste(foreground, ((i % 8)*640, (i // 8)*360))
    entries = atlas.quantize(colors=128, dither=Image.Dither.NONE).getpalette()[:128*3]
    entries += stage.convert('RGB').quantize(colors=120, dither=Image.Dither.NONE).getpalette()[:120*3]
    entries += [0, 70, 52, 0, 104, 75, 0, 184, 148, 57, 226, 145, 163, 255, 122,
                225, 255, 206, 212, 175, 55, 11, 14, 17]
    palette = Image.new('P', (1, 1))
    palette.putpalette(entries)
    peak = next((i for i, state in enumerate(snapshots) if state['lobo_guara'] == 16), 0) if mode == 'acao' else 0
    still = frames[peak]
    still.save(folder / 'showcase-640x360.png')
    still.resize((2560, 1440), Image.Resampling.NEAREST).save(folder / 'showcase-2560x1440.png')
    board = Image.new('RGB', (1280, 720))
    # Mostra quatro momentos do ciclo coletivo para conferir proporções e ausência de sobreposição.
    for cell, fraction in enumerate((.08, .30, .50, .78)):
        index = max(0, bisect_right(points, round(period*fraction))-1)
        board.paste(frames[index], ((cell % 2)*640, (cell // 2)*360))
    board.save(folder / 'showcase-quatro-momentos.png')
    # As telas pequenas mostram o quadro inteiro com margens, sem recortar Guardiões nas bordas.
    for name, size, colors in [('c3', (240, 240), 32), ('s3', (480, 320), 64)]:
        thumbnail = still.copy()
        thumbnail.thumbnail(size, Image.Resampling.BOX)
        display = Image.new('RGB', size, '#0B0E11')
        display.paste(thumbnail, ((size[0]-thumbnail.width)//2, (size[1]-thumbnail.height)//2))
        display.quantize(colors=colors, dither=Image.Dither.NONE).save(folder / f'showcase-esp32-{name}.png')
    return {'mode': mode, 'period_ms': period, 'source_frame_usage': {k: sorted(v) for k, v in usage.items()},
        'tracks': {name: {'source': track['source'], 'source_duration_ms': sum(track['times']),
                           'source_frames': len(track['cels']), 'scale': track['scale'], 'position': track['position']}
                   for name, track in tracks.items()},
        'timeline_ms': points, 'durations_ms': holds,
        'gif': export_gif(frames, folder / 'showcase-animado.gif', holds, palette),
        'gif_hd': export_gif(frames, folder / 'showcase-animado-1280x720.gif', holds, palette, 2)}


def build() -> None:
    """Gera showcases de ação/repouso e recibo em target, preservando fontes e showcase anterior."""
    OUT.mkdir(parents=True, exist_ok=True)
    TARGET.mkdir(parents=True, exist_ok=True)
    stage = stage_background()
    results = {}
    # As duas variantes compartilham o palco, as legendas e a mesma proporção corporal entre Curupira e Lobo.
    for mode in ('acao', 'repouso'):
        results[mode] = build_mode(mode, stage)
    receipt = {'order': ORDER, 'positions': POSITIONS, 'results': results, 'runtime_export': False}
    (TARGET / 'receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding='utf-8')
    (OUT / 'alinhamento-e-fontes.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(receipt, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    build()
