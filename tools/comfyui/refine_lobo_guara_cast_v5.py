"""Refina a magia da conjuração v1 sem substituir a atuação corporal escolhida."""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# Importa apenas os compositores locais conhecidos no Python portátil isolado.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import refine_lobo_guara_scenes_v2 as v2

ART = v2.ART.parent / 'lobo-guara-conjuracao-v5'
TARGET = v2.ROOT / 'target/lobo-guara-conjuracao-v5'
SOURCE = v2.ART.parent / 'lobo-guara-animacao-v1/conjuracao/quadros'
SCALE = .80
CANVAS = (256, 216)
ORIGIN = (314, 128)
TIMES = [160, 120, 110, 110, 100, 90, 80, 70, 100, 90, 80, 90, 110, 130, 150, 180]
# Centros e larguras no espaço da fonte v1. A área extra à direita recebe o projétil desprendido.
ORB = [(180, 93, 8), (180, 108, 12), (182, 117, 22), (182, 131, 26),
       (188, 124, 30), (194, 126, 34), (179, 107, 38), (207, 102, 46),
       (219, 93, 66), (245, 89, 74), (264, 83, 58), (279, 78, 36),
       (277, 75, 24), (285, 70, 14), (289, 68, 0), (180, 93, 8)]
CLEAN = [(166, 76, 201, 112), (167, 91, 202, 126), (167, 98, 206, 139), (169, 109, 211, 150),
         (171, 101, 216, 147), (176, 103, 225, 148), (160, 82, 207, 128), (185, 73, 240, 128),
         (172, 56, 254, 136), (165, 41, 255, 144), (172, 41, 255, 124), (174, 51, 235, 117),
         (161, 76, 221, 142), (162, 78, 208, 146), (163, 76, 207, 137), (166, 76, 201, 112)]


def remove_old_magic(cel: Image.Image, index: int) -> tuple[Image.Image, int]:
    """Extrai magia antiga em `cel` RGBA v1 usando a janela de `index` (0..15).

    Entrada é somente lida. Retorna corpo novo e contagem de remoções; preserva tons escuros
    da palma e cobre do pelo. Pixels fora das janelas permanecem RGBA idênticos à fonte;
    Q06 possui uma segunda janela para um fragmento isolado da folha antiga.
    """
    data = np.asarray(cel.convert('RGBA')).copy()
    rgb = data[:, :, :3].astype(int)
    red, green, blue = (rgb[:, :, i] for i in range(3))
    yy, xx = np.indices(data.shape[:2])
    x0, y0, x1, y1 = CLEAN[index]
    area = (xx >= x0) & (xx < x1) & (yy >= y0) & (yy < y1)
    protect_hat = (yy < 85) & (xx < 194)
    emerald = (green > red * 1.15) & (green > 45)
    bronze = (red > 50) & (green > 45) & (red < green * 1.5) & (green > blue * 1.10)
    mask = area & ~protect_hat & (data[:, :, 3] > 0) & (emerald | bronze)
    if index == 6:
        # Um fragmento isolado da folha antiga está longe da mão; esta janela não cruza a silhueta corporal.
        mask |= (xx >= 235) & (xx < 246) & (yy >= 150) & (yy < 190) & (data[:, :, 3] > 0)
    data[mask] = 0
    return Image.fromarray(data), int(mask.sum())


def scale_layer(layer: Image.Image) -> Image.Image:
    """Reduz `layer` RGBA 320×256 por 0,8 em canvas 256×216, mantendo apoio y≈198.

    Retorna nova camada NEAREST; não altera a fonte nem ajusta a escala por quadro.
    """
    out = Image.new('RGBA', CANVAS)
    out.alpha_composite(layer.resize((256, 205), Image.Resampling.NEAREST), (0, 0))
    return out


def spell_layer(source: Image.Image, index: int) -> Image.Image:
    """Posiciona `source` RGBA de uma fase VFX conforme `index` 0..15 e retorna camada 320×256.

    O efeito é lido, recortado pelo alfa e ligado à palma até Q08; a partir de Q09 se desprende.
    """
    out = Image.new('RGBA', (320, 256))
    x, y, width = ORB[index]
    if width == 0:
        return out
    bbox = source.getbbox()
    if bbox is None:
        raise ValueError(f'VFX vazio em Q{index:02d}')
    trimmed = source.crop(bbox)
    height = max(1, round(trimmed.height * width / trimmed.width))
    trimmed = trimmed.resize((width, height), Image.Resampling.NEAREST)
    out.alpha_composite(trimmed, (round(x + 20 - width / 2), round(y - height / 2)))
    return out


def ground_seal(index: int) -> Image.Image:
    """Desenha selo de chão RGBA 640×360 para `index` 0..15; fora da ação, retorna camada vazia.

    Segmentos acendem em ordem, nervuras e folhas acompanham o pulso; nunca altera o personagem.
    """
    power = [0, 0, .08, .18, .32, .50, .72, .9, 1, .95, .75, .5, .25, .08, 0, 0][index]
    out = Image.new('RGBA', (640, 360))
    if power == 0:
        return out
    draw = ImageDraw.Draw(out)
    cx, cy, rx, ry = 431, 329, 65, 13
    alpha = round(power * 235)
    # Seis setores deixam intervalos escuros; o acendimento escalonado tem direção e não forma disco chapado.
    for sector in range(6):
        if sector > index - 2:
            continue
        angle = sector * 60 + index * 5
        draw.arc((cx-rx, cy-ry, cx+rx, cy+ry), angle, angle+42,
                 fill=(0, 184, 148, alpha), width=2)
        draw.arc((cx-rx+9, cy-ry+4, cx+rx-9, cy+ry-4), angle+9, angle+35,
                 fill=(163, 255, 122, alpha), width=1)
        theta = math.radians(angle + 21)
        x, y = round(cx + 56 * math.cos(theta)), round(cy + 10 * math.sin(theta))
        draw.polygon([(x-4, y), (x, y-3), (x+4, y), (x, y+2)], fill=(0, 104, 75, alpha))
        draw.line((x-3, y, x+3, y), fill=(163, 255, 122, alpha), width=1)
    # Pontas curtas sobem na borda distante; o efeito se subordina ao disparo e desaparece na recuperação.
    for seed in range(5):
        phase = (index + seed * 3) % 8
        x = cx - 46 + seed * 23
        y = cy - 5 - phase * 2
        if phase < 5 and power > .3:
            draw.line((x-1, y+2, x+1, y-2), fill=(0, 184, 148, alpha), width=1)
            draw.point((x+1, y-2), fill=(163, 255, 122, alpha))
    return out


def palette_fragment(frames: list[Image.Image], colors: int) -> list[int]:
    """Retorna `colors` entradas RGB amostradas de `frames` de tamanho igual, somente lidos.

    Não grava arquivo; o atlas reserva peso cromático ao grupo independentemente da área na cena.
    """
    w, h = frames[0].size
    atlas = Image.new('RGB', (w*4, h*4), '#0B0E11')
    # Amostra os 16 instantes do grupo para reter carga, ápice e dissipação na mesma paleta.
    for i, frame in enumerate(frames):
        atlas.paste(frame.convert('RGB'), ((i % 4)*w, (i // 4)*h))
    return atlas.quantize(colors=colors, dither=Image.Dither.NONE).getpalette()[:colors*3]


def export_gif(frames: list[Image.Image], path: Path, palette: Image.Image) -> dict:
    """Grava `frames` RGB em `path` com `palette` P reservada e tempos globais TIMES em ms.

    Entradas permanecem válidas sob o chamador; retorna contagem/duração/loop relidos da saída.
    Falha se perder tempo ou repetição. A paleta mantém o verde mesmo em VFX pequenos na cena.
    """
    indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    indexed[0].save(path, save_all=True, append_images=indexed[1:], duration=TIMES,
                    loop=0, disposal=2, optimize=False)
    duration, hashes = 0, set()
    with Image.open(path) as decoded:
        # Confere as exposições realmente emitidas; quadros consecutivos idênticos podem ser fundidos no GIF.
        for i in range(decoded.n_frames):
            decoded.seek(i)
            duration += int(decoded.info.get('duration', 0))
            hashes.add(decoded.convert('RGB').tobytes())
        if duration != sum(TIMES) or decoded.info.get('loop') != 0:
            raise ValueError(f'Tempo ou loop inválido: {path.name}')
        return {'frames': decoded.n_frames, 'unique_frames': len(hashes), 'duration_ms': duration, 'loop': 0}


def build() -> None:
    """Gera conjuração v5, camadas independentes e recibo; não modifica outros estados ou fontes v1."""
    ART.mkdir(parents=True, exist_ok=True)
    TARGET.mkdir(parents=True, exist_ok=True)
    bg = Image.open(v2.FOREST_PATH).convert('RGB').resize((640, 360), Image.Resampling.LANCZOS)
    fx_source = ART / 'fontes/espiral-esmeralda-16q.png'
    spell_cels = v2.load_cels(fx_source)
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 13)
    scene_frames, character_frames, effect_frames, seal_frames, before_frames = [], [], [], [], []
    contact = Image.new('RGB', (1024, 952), '#0B0E11')
    reports = []
    # Processa os 16 quadros da atuação preferida, removendo só a magia e ligando as novas fases ao gesto.
    for i in range(16):
        path = SOURCE / f'Q{i:02d}.png'
        original = Image.open(path).convert('RGBA')
        body, removed = remove_old_magic(original, i)
        a, b = np.asarray(original), np.asarray(body)
        changed = np.any(a != b, axis=2)
        x0, y0, x1, y1 = CLEAN[i]
        allowed = np.zeros(changed.shape, dtype=bool)
        allowed[y0:y1, x0:x1] = True
        if i == 6:
            allowed[150:190, 235:246] = True
        if np.any(changed & ~allowed):
            raise ValueError('A edição saiu da janela de magia.')
        body_layer = Image.new('RGBA', (320, 256))
        body_layer.alpha_composite(body, (20, 0))
        body_layer = scale_layer(body_layer)
        magic = scale_layer(spell_layer(spell_cels[i], i))
        merged = Image.alpha_composite(body_layer, magic)
        seal = ground_seal(i)
        # Persiste as camadas quadro a quadro para edição e recomposição futuras sem extrair pixels do GIF.
        for name, layer in [('corpo', body_layer), ('magia', magic), ('selo', seal), ('personagem', merged)]:
            folder = ART / name / 'quadros'
            folder.mkdir(parents=True, exist_ok=True)
            layer.save(folder / f'Q{i:02d}.png')
        matte = Image.new('RGBA', CANVAS, '#0B0E11')
        matte.alpha_composite(merged)
        character_frames.append(matte.convert('RGB'))
        fx_matte = Image.new('RGBA', CANVAS, '#0B0E11')
        fx_matte.alpha_composite(magic)
        effect_frames.append(fx_matte.convert('RGB'))
        seal_matte = Image.new('RGBA', (640, 360), '#0B0E11')
        seal_matte.alpha_composite(seal)
        seal_frames.append(seal_matte.convert('RGB'))
        scene = v2.draw_forest_atmosphere(bg.convert('RGBA'), i)
        scene = Image.alpha_composite(scene, seal)
        shadow = Image.new('RGBA', (640, 360))
        ImageDraw.Draw(shadow).ellipse((386, 326, 477, 333), fill=(3, 8, 11, 115))
        scene = Image.alpha_composite(scene, shadow)
        old_layer = Image.new('RGBA', (320, 256))
        old_layer.alpha_composite(original, (20, 0))
        old_scene = scene.copy()
        old_scene.alpha_composite(scale_layer(old_layer), ORIGIN)
        before_frames.append(old_scene.convert('RGB'))
        scene.alpha_composite(merged, ORIGIN)
        scene_frames.append(scene.convert('RGB'))
        contact.paste(matte.convert('RGB'), ((i % 4)*256, (i // 4)*238))
        ImageDraw.Draw(contact).text(((i % 4)*256+4, (i // 4)*238+216), f'Q{i:02d}', fill='#D4AF37', font=font)
        reports.append({'source_sha256': v2.digest(path), 'old_spell_pixels_removed': removed,
                        'unchanged_outside_spell_window': True})
    contact.save(ART / 'personagem-contato-16q.png')
    # Monta folhas RGBA das quatro camadas com as dimensões explícitas de cada uma.
    for name in ('corpo', 'magia', 'selo', 'personagem'):
        size = (640, 360) if name == 'selo' else CANVAS
        sheet = Image.new('RGBA', (size[0]*4, size[1]*4))
        for i in range(16):
            cel = Image.open(ART / name / 'quadros' / f'Q{i:02d}.png').convert('RGBA')
            sheet.alpha_composite(cel, ((i % 4)*size[0], (i // 4)*size[1]))
        sheet.save(ART / name / 'sprite-sheet-16q.png')
    scene_frames[8].save(ART / 'cena.png')
    scene_frames[8].resize((2560, 1440), Image.Resampling.NEAREST).save(ART / 'cena-qhd.png')
    keys = Image.new('RGB', (1280, 720))
    # Reúne carga, preparação, ápice e dissipação na prancha estática de revisão.
    for j, i in enumerate((2, 6, 8, 11)):
        keys.paste(scene_frames[i], ((j % 2)*640, (j // 2)*360))
    keys.save(ART / 'cena-quatro-atos.png')
    comparisons = []
    # Usa a mesma escala, chão e selo nos dois lados para comparar apenas a magia antes/depois.
    for old, new in zip(before_frames, scene_frames):
        pair = Image.new('RGB', (1280, 384), '#0B0E11')
        pair.paste(old, (0, 24))
        pair.paste(new, (640, 24))
        draw = ImageDraw.Draw(pair)
        draw.text((12, 4), 'V1 | magia anterior', fill='#D4AF37', font=font)
        draw.text((652, 4), 'V5 | espiral esmeralda', fill='#A3FF7A', font=font)
        comparisons.append(pair)
    comparisons[8].save(ART / 'comparacao-vfx.png')
    # Reserva 64 cores ao personagem, 48 à magia e 136 à Mata; oito âncoras fixam a rampa esmeralda.
    entries = palette_fragment(character_frames, 64) + palette_fragment(effect_frames, 48)
    entries += bg.quantize(colors=136, dither=Image.Dither.NONE).getpalette()[:136*3]
    entries += [0, 70, 52, 0, 104, 75, 0, 184, 148, 57, 226, 145,
                163, 255, 122, 225, 255, 206, 212, 175, 55, 11, 14, 17]
    palette = Image.new('P', (1, 1))
    palette.putpalette(entries)
    receipt = {'scale_factor_from_v1': SCALE, 'source_effect_sha256': v2.digest(fx_source),
        'character_canvas': CANVAS, 'scene_origin': ORIGIN,
        'body_visible_height_q00': Image.open(ART / 'corpo/quadros/Q00.png').getbbox()[3] - Image.open(ART / 'corpo/quadros/Q00.png').getbbox()[1],
        'gif_palette_slots': {'character': 64, 'vfx': 48, 'background': 136, 'fixed_colors': 8},
        'source_frames': reports, 'scene': export_gif(scene_frames, ART / 'cena.gif', palette),
        'character': export_gif(character_frames, ART / 'personagem.gif', palette),
        'magic': export_gif(effect_frames, ART / 'magia.gif', palette),
        'seal': export_gif(seal_frames, ART / 'selo.gif', palette),
        'comparison': export_gif(comparisons, ART / 'comparacao-vfx.gif', palette), 'runtime_export': False}
    (TARGET / 'receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(receipt, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    build()
