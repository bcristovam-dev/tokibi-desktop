"""Apresenta o conceito ComfyUI da Onça em escala do elenco e numa cena viva da Mata."""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# O Python portátil precisa resolver os compositores conhecidos no diretório desta ferramenta.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_lobo_guara_style_v8 as shared
import build_onca_pintada_concept as concept

ART, TARGET = concept.ART, concept.TARGET
COUNT = 16
TIMES = [140,130,120,110,100,90,90,120,140,130,120,110,120,130,140,150]
ORIGIN = (176, 70)


def sprite() -> tuple[Image.Image, dict]:
    """Lê o RGBA ComfyUI e devolve apresentação 256×288 e medidas de encaixe.

    Fonte é somente lida. Alfa binário, NEAREST e paleta comum de 96 cores mantêm
    nitidez; altura é medida no corpo à direita da lança, com apoio y=258. Propaga
    falha de arquivo, corpo não detectado ou corte do sprite no canvas.
    """
    source = Image.open(ART / 'onca-comfy-rgba.png').convert('RGBA')
    pixels = np.asarray(source).copy()
    pixels[:, :, 3] = np.where(pixels[:, :, 3] >= 128, 255, 0)
    pixels[pixels[:, :, 3] == 0] = 0
    source = Image.fromarray(pixels)
    box = source.getbbox()
    yy, xx = np.indices(pixels.shape[:2])
    body = (pixels[:, :, 3] == 255) & (xx > source.width*.36) & (yy > source.height*.10)
    ys = np.where(body)[0]
    if box is None or not len(ys):
        raise ValueError('Corpo da Onça não detectado na saída ComfyUI.')
    body_height = int(ys.max()-ys.min()+1)
    scale = min(186/body_height, 224/(box[2]-box[0]), 238/(box[3]-box[1]))
    fitted = source.resize((round(source.width*scale), round(source.height*scale)), Image.Resampling.NEAREST)
    offset = (round(128-(box[0]+box[2])/2*scale), round(258-(box[3]-1)*scale))
    output = Image.new('RGBA', (256,288))
    output.alpha_composite(fitted, offset)
    output = shared.vigil.v2.quantize([output], shared.vigil.v2.palette_for([output],96))[0]
    bounds = output.getbbox()
    if min(bounds[:2]) < 8 or bounds[2] > 248 or bounds[3] > 280:
        raise ValueError(f'Conceito sem margem suficiente: {bounds}.')
    return output, {'source_size':source.size,'source_bounds':box,'body_source_height_approx':body_height,
        'scale':scale,'offset':offset,'sprite_bounds':bounds,'body_height_approx_px':round(body_height*scale),
        'canvas':output.size,'foot_y':bounds[3]-1,'body_drawings':1}


def magic_center(cel: Image.Image) -> tuple[int,int]:
    """Localiza o cristal/VFX violeta superior em `cel` RGBA somente lido.

    Retorna centro x/y nativo ponderado pelo brilho; usa fallback fixo se a paleta
    não possuir violeta. Não altera o sprite ou posicionamento do personagem.
    """
    data = np.asarray(cel)
    red, green, blue = (data[:, :, i].astype(float) for i in range(3))
    yy, xx = np.indices(red.shape)
    mask = (data[:, :, 3] > 0) & (blue > green*1.2) & (red > green*1.2) & (red > 60)
    mask &= (yy < 132) & (xx < 120)
    weight = (red+blue)*mask
    total = weight.sum()
    return (round(float((xx*weight).sum()/total)), round(float((yy*weight).sum()/total))) if total else (65,60)


def spell(frame: int, center: tuple[int,int]) -> Image.Image:
    """Desenha VFX separado 256×288 para `frame` 0..15 em torno de `center` x/y.

    Retorna camada RGBA nova: violeta/escarlate, brilho em clusters, sem aro preto.
    O ciclo é uma apresentação da arma; não movimenta ou deforma o corpo-mestre.
    """
    layer = Image.new('RGBA', (256,288))
    draw = ImageDraw.Draw(layer)
    x, y = center
    phase = 2*math.pi*frame/COUNT
    power = .55+.45*(1-math.cos(phase))/2
    # Duas línguas de fogo têm massa/sombra/núcleo próprios; deixam a lâmina central visível.
    for side, colors in ((-1,('#632D9C','#AE4CD5','#F0B2E9')),
                         (1,('#8C2847','#DC436A','#FFB279'))):
        sway = round(math.sin(phase+side)*3)
        lift = round(power*5)
        points = [(x+side*5,y+14),(x+side*13,y+7),(x+side*17,y-3),
                  (x+side*(14+sway),y-15-lift),(x+side*(20+sway),y-25-lift),
                  (x+side*10,y-19),(x+side*8,y-8),(x+side*3,y+2)]
        draw.polygon(points,fill=colors[0])
        inner = [(x+side*6,y+10),(x+side*11,y+3),(x+side*13,y-7),
                 (x+side*(13+sway),y-18-lift),(x+side*8,y-7),(x+side*5,y+2)]
        draw.polygon(inner,fill=colors[1])
        draw.line([(x+side*6,y+6),(x+side*10,y-2),(x+side*10,y-8)],fill=colors[2],width=1)
    # As brasas sobem, encolhem e reiniciam em fases diferentes, com quantidade limitada de partículas.
    for j in range(7):
        age = (frame/COUNT+j/7)%1
        px = x+math.sin(j*2.3+age*3)*(12+age*13)
        py = y+14-age*69
        if py > 8:
            color = '#FFE1C2' if age < .28 else ('#EE718D' if age < .65 else '#A44DE3')
            draw.rectangle((round(px),round(py),round(px)+(1 if age<.45 else 0),round(py)+1), fill=color)
    return layer


def comparison(cel: Image.Image, metrics: dict) -> None:
    """Grava escala/identidade comparando `cel` RGBA e `metrics` com Curupira/Lobo.

    Entradas são somente lidas. Três atores ficam no mesmo apoio y=284; nenhum
    sprite aprovado é redimensionado. Saídas PNG nativa e NEAREST 2×.
    """
    board = Image.new('RGBA', (768,324), '#10151F')
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf',14)
    cur = Image.open(shared.CURUPIRA / 'idle/quadros/Q01.png').convert('RGBA')
    wolf = Image.open(shared.showcase.ART / 'lobo-guara-anatomia-v11/vigilia/corpo/quadros/Q00.png').convert('RGBA')
    # As âncoras próprias deixam todos sobre o mesmo chão, sem inflar o personagem novo na apresentação.
    for image, position, label, center in ((cur,(20,101),'CURUPIRA',128),
            (cel,(256,284-metrics['foot_y']),'ONÇA-PINTADA',384),
            (wolf,(532,284-(wolf.getbbox()[3]-1)),'LOBO-GUARÁ',640)):
        board.alpha_composite(image,position)
        ImageDraw.Draw(board).text((center,305),label,font=font,fill='#F0C96A',anchor='mm')
    board.convert('RGB').save(ART / 'escala-curupira-onca-lobo.png')
    board.resize((1536,648),Image.Resampling.NEAREST).convert('RGB').save(ART / 'escala-curupira-onca-lobo-2x.png')


def build() -> None:
    """Exporta sprite, cena conceitual de 16 fases, comparações e recibo, sem runtime."""
    TARGET.mkdir(parents=True,exist_ok=True)
    cel, metrics = sprite()
    cel.save(ART / 'onca-pintada-sprite-256x288.png')
    cel.resize((1024,1152),Image.Resampling.NEAREST).save(ART / 'onca-pintada-sprite-4x.png')
    comparison(cel,metrics)
    center = magic_center(cel)
    background = Image.open(shared.vigil.v2.FOREST_PATH).convert('RGBA').resize((640,360),Image.Resampling.LANCZOS)
    scenes, effects = [], []
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf',13)
    # O corpo fica rígido nesta revisão de identidade; somente arma/ambiente recebem fases de apresentação.
    for index in range(COUNT):
        scene = shared.vigil.v2.draw_forest_atmosphere(background.copy(),index*24/COUNT)
        shadow = Image.new('RGBA',scene.size)
        ImageDraw.Draw(shadow).ellipse((277,326,376,334),fill=(5,8,14,125))
        scene.alpha_composite(shadow)
        effect = spell(index,center)
        scene.alpha_composite(cel,ORIGIN)
        scene.alpha_composite(effect,ORIGIN)
        draw = ImageDraw.Draw(scene)
        draw.text((320,20),'ONÇA-PINTADA | GUARDIÃO ANCESTRAL',font=font,fill='#F1D493',anchor='mm')
        # Quadros da cena e magia ficam separados para evitar extrair frames de um GIF quantizado.
        for name,image in (('cena',scene.convert('RGB')),('magia',effect)):
            folder = ART / 'apresentacao/quadros' / name
            folder.mkdir(parents=True,exist_ok=True)
            image.save(folder / f'Q{index:02d}.png')
        scenes.append(scene.convert('RGB'))
        effects.append(shared.opaque_matte(effect))
    scenes[8].save(ART / 'cena.png')
    scenes[8].resize((2560,1440),Image.Resampling.NEAREST).save(ART / 'cena-qhd.png')
    contact = Image.new('RGB',(1280,720))
    # Quatro atos estáticos documentam carga/ápice/ressonância/retorno do VFX sem prometer poses novas.
    for cell,index in enumerate((0,5,8,13)):
        contact.paste(scenes[index],((cell%2)*640,(cell//2)*360))
    contact.save(ART / 'apresentacao-quatro-atos.png')
    entries = shared.common_palette([shared.opaque_matte(cel)],96).getpalette()[:96*3]
    entries += shared.common_palette([background],128).getpalette()[:128*3]
    entries += shared.common_palette(effects,32).getpalette()[:32*3]
    palette = Image.new('P',(1,1))
    palette.putpalette(entries)
    receipt = {'sprite':metrics,'scene_origin':ORIGIN,'spell_center':center,'durations_ms':TIMES,
        'body_drawings':1,'presentation_only':True,'runtime_export':False,
        'scene':shared.showcase.export_gif(scenes,ART/'cena.gif',TIMES,palette),
        'scene_hd':shared.showcase.export_gif(scenes,ART/'cena-hd-1280x720.gif',TIMES,palette,2)}
    (ART / 'alinhamento-e-apresentacao.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding='utf-8')
    (TARGET / 'render-receipt.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(receipt,ensure_ascii=False))


if __name__ == '__main__':
    build()
