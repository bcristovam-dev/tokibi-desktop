"""Compõe o HD Showcase dos cinco Guardiões com os sprites locais."""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(TOOLS))
sys.path.insert(0,str(Path(__file__).resolve().parent))
from animate_curupira_body import save_gif
from build_tokibi_showcase import (
    DEFAULT_CATALOG, draw_mossy_pedestal, draw_nameplate, draw_obsidian_frame,
)
from refine_curupira_scene import GALLERY, ROOT

ART = GALLERY.parent
OUT = ART/"hd-showcase"/"elenco-mata"
GRID = (640,360)
QHD = (2560,1440)
CURUPIRA_SIZE = 216
CURUPIRA_LOOPS = GALLERY/"estados-loop-curupira-v9"
# Limites em pixels lógicos por vaga, deixando margem para o efeito da mão.
LIMITS = {"boitata":(106,145), "capivara":(94,117), "tokibi":(93,110),
          "lobo_guara":(101,135), "curupira":(104,132)}
SUBTITLES = {"boitata":"Serpente Esmeralda","capivara":"Guardiã Zen","tokibi":"O Artífice",
             "lobo_guara":"Guardião do Cerrado","curupira":"Espírito da Mata"}


def load_cels(guardian):
    """Lê os 24 cels de guardian (ID do catálogo) e devolve a lista RGBA animada.
    O Curupira usa o work atual com a esfera sobreposta. As demais entradas usam as folhas idle existentes.
    """
    if guardian=="curupira":
        source = CURUPIRA_LOOPS/"work"
        size, columns = CURUPIRA_SIZE,6
        path = source/"cels-contato.png"
        with Image.open(source/"magia-cels-contato.png") as image:
            effect = image.convert("RGBA")
    else:
        size, columns = 96,8
        path = ART/"sprites"/f"guardiao_{guardian}_96_idle_grid.png"
        effect = None
    with Image.open(path) as image:
        grid = image.convert("RGBA")
    cels = []
    # Recorta em ordem de leitura e mantém o mesmo ponto de apoio ao juntar corpo e magia.
    for index in range(24):
        x,y = index%columns*size,index//columns*size
        box = (x,y,x+size,y+size)
        cel = grid.crop(box)
        if effect is not None:
            cel.alpha_composite(effect.crop(box))
        cels.append(cel)
    return cels


def prepare_column(spec):
    """Recebe a entrada spec do catálogo e devolve posição x/y e cels normalizados para o palco lógico.
    A área constante mantém o personagem ancorado no pedestal durante o loop.
    """
    guardian = spec["id"]
    cels = load_cels(guardian)
    bounds = [cel.getchannel("A").getbbox() for cel in cels]
    area = (min(box[0] for box in bounds),min(box[1] for box in bounds),
            max(box[2] for box in bounds),max(box[3] for box in bounds))
    w,h = area[2]-area[0],area[3]-area[1]
    max_w,max_h = LIMITS[guardian]
    scale = min(max_w/w,max_h/h)
    size = (round(w*scale),round(h*scale))
    cx = spec["showcase_cx"]//4
    foot_y = spec["showcase_pedestal_y"]//4+4
    return (cx-size[0]//2,foot_y-size[1]), [cel.crop(area).resize(size,Image.Resampling.NEAREST) for cel in cels]


def build():
    """Gera o pôster QHD e as prévias GIF, incluindo as duas composições pequenas.
    Falhas de leitura ou exportação são propagadas para a execução local.
    """
    OUT.mkdir(parents=True,exist_ok=True)
    catalog = json.loads(DEFAULT_CATALOG.read_text(encoding="utf-8"))
    bg_path = ROOT/"target/comfyui-calibration-20261128/mata_lora_16_9_0.png"
    with Image.open(bg_path) as image:
        canvas = image.convert("RGBA").resize(GRID,Image.Resampling.BOX).resize(QHD,Image.Resampling.NEAREST)
    columns = []
    # As placas, pedestais e moldura são elementos comuns aos 24 quadros e usam o compositor HD.
    for spec in catalog["guardians"]:
        cx,y = spec["showcase_cx"],spec["showcase_pedestal_y"]
        draw_mossy_pedestal(canvas,cx,y)
        draw_nameplate(canvas,cx,y+70,"","")
        columns.append(prepare_column(spec))
    canvas = draw_obsidian_frame(canvas,header_title="")
    stage = canvas.resize(GRID,Image.Resampling.NEAREST)
    draw = ImageDraw.Draw(stage)
    title = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf",13)
    label = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf",10)
    small = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf",8)
    draw.rounded_rectangle((221,13,419,36),radius=4,fill="#101b21",outline="#a88745")
    draw.text((320,24),"GUARDIÕES DO BRASIL",font=title,fill="#f5e0a2",anchor="mm")
    # Rasteriza as legendas diretamente no grid para que o texto permaneça legível na prévia de 640 px.
    for spec in catalog["guardians"]:
        x = spec["showcase_cx"]//4
        y = (spec["showcase_pedestal_y"]+70)//4
        draw.text((x,y+10),spec["name"],font=label,fill="#f5e0a2",anchor="mm")
        draw.text((x,y+22),SUBTITLES[spec["id"]],font=small,fill="#a3efbc",anchor="mm")
    frames = []
    # Compõe uma volta do elenco no grid 640×360. O pôster é a ampliação 4× de um desses quadros.
    for index in range(24):
        frame = stage.copy()
        for position,cels in columns:
            frame.alpha_composite(cels[index],position)
        frames.append(frame.convert("RGB"))
    still = frames[3]
    still.resize(QHD,Image.Resampling.NEAREST).save(OUT/"showcase-2560x1440.png")
    still.save(OUT/"showcase-640x360.png")
    timing = json.loads((CURUPIRA_LOOPS/"alinhamento.json").read_text(encoding="utf-8"))
    stats = save_gif(frames,OUT/"showcase-animado.gif",timing["estados"]["work"]["duracoes_ms"])
    # Ajusta a figura completa a cada tela física preservando a proporção do elenco.
    for key,size,colors in (("c3",(240,240),32),("s3",(480,320),64)):
        fit = still.copy()
        fit.thumbnail(size,Image.Resampling.BOX)
        display = Image.new("RGB",size,"#0b0e11")
        display.paste(fit,((size[0]-fit.width)//2,(size[1]-fit.height)//2))
        display.quantize(colors=colors,dither=Image.Dither.NONE).save(OUT/f"showcase-esp32-{key}.png")
    print(json.dumps(stats))


if __name__=="__main__":
    build()
