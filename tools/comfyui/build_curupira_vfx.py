"""Desenha e anima VFX esmeralda ampliado, mantendo a camada corporal do Curupira."""

import hashlib
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
PARENT = ROOT / "previews-pixel-arts/tokibi-guardioes-brasil-arts/comfyui-calibracao/edicao-localizada"
OUT = PARENT / "vfx-maior"
EVIDENCE = ROOT / "target/comfyui-curupira-vfx-20261128"
RAMP = ["#043B3F","#007F73","#00B894","#36E7A2","#A3FF7A","#E4FFE7"]


def curve(points, closed=False):
    """Amostra curva Catmull-Rom de `points` (entrada pares x/y em px) sem
    antialiasing; `closed` (entrada bool) fecha polígonos. Retorna pares inteiros
    com quatro amostras por segmento, sem modificar a lista do chamador.
    """
    extended = [points[-1],*points,points[0],points[1]] if closed else [points[0],*points,points[-1]]
    result = []
    # Percorre os segmentos finitos e mantém a amostragem no grid nativo do efeito.
    for index in range(1,len(extended)-2):
        p0,p1,p2,p3 = extended[index-1:index+3]
        # Quatro amostras por segmento limitam a curva ao tamanho nativo, sem supersampling.
        for sample in range(4):
            t = sample/4
            pair = []
            # Avalia os dois eixos do mesmo ponto antes de adicioná-lo à curva.
            for axis in (0,1):
                value = 0.5*((2*p1[axis])+(-p0[axis]+p2[axis])*t+(2*p0[axis]-5*p1[axis]+4*p2[axis]-p3[axis])*t*t+(-p0[axis]+3*p1[axis]-3*p2[axis]+p3[axis])*t*t*t)
                pair.append(round(value))
            result.append(tuple(pair))
    if not closed:
        result.append(tuple(round(value) for value in points[-1]))
    return result


def wave(points, phase, gain=1.0):
    """Deforma `points` (entrada coordenadas nativas) em `phase` (entrada
    radianos periódicos), com `gain` (entrada amplitude relativa não negativa).
    Retorna novos pontos; a raiz y>=108 permanece fixa para não escorregar da mão.
    """
    result = []
    # A influência cresce até as pontas; a onda ascendente não desloca a âncora inferior.
    for x,y in points:
        height = max(0,min(1,(108-y)/100))
        dx = gain*(4.5*math.sin(phase-(108-y)/19)+1.5*math.sin(2*phase+x/17))*height
        dy = gain*2.5*math.sin(2*phase+x/13)*height
        result.append((x+dx,y+dy))
    return result


def flame_frame(frame):
    """Desenha `frame` (entrada índice inteiro 0..23) em RGBA 96×128.
    Retorna chama e fitas separadas, ambas com alfa binário e cores fechadas;
    todas as formas são amostradas diretamente no grid, sem blur ou reescala.
    """
    phase = 2*math.pi*frame/24
    flame = Image.new("RGBA",(96,128),(0,0,0,0))
    ribbons = Image.new("RGBA",flame.size,(0,0,0,0))
    back = ImageDraw.Draw(ribbons)
    paths = [[(43,113),(24,110),(13,100),(20,89),(16,76),(10,65)],[(54,114),(77,105),(85,88),(80,76),(86,65)]]
    # As duas fitas têm fase oposta e ficam atrás do fogo, sem formar anel fechado ao redor do personagem.
    for index,path in enumerate(paths):
        points = curve(wave(path,phase+index*math.pi,0.75))
        back.line(points,fill=RAMP[0],width=4)
        back.line(points,fill=RAMP[1],width=2)
        back.line(points[len(points)//3:2*len(points)//3],fill=RAMP[3],width=1)
    draw = ImageDraw.Draw(flame)
    shapes = [
        ([(48,112),(37,109),(29,103),(22,93),(20,82),(22,69),(18,61),(18,52),(23,57),(30,59),(34,54),(35,43),(32,35),(36,39),(42,40),(48,31),(51,20),(48,10),(55,16),(62,27),(63,37),(60,48),(66,51),(72,43),(77,35),(75,50),(72,61),(75,68),(74,79),(68,88),(66,100),(57,109)],RAMP[1]),
        ([(48,110),(33,102),(26,91),(25,80),(28,69),(25,61),(33,66),(39,59),(40,47),(49,36),(54,22),(59,31),(58,44),(54,54),(60,61),(69,53),(66,66),(69,75),(62,91),(59,105)],RAMP[2]),
        ([(48,109),(34,98),(31,85),(35,76),(33,70),(43,74),(47,65),(47,52),(54,41),(55,34),(55,51),(51,62),(56,72),(62,67),(61,81),(57,95),(55,106)],RAMP[3]),
        ([(48,109),(40,104),(36,95),(39,87),(45,81),(48,70),(50,60),(54,70),(53,83),(50,92),(55,101),(53,108)],RAMP[4]),
        ([(46,109),(42,103),(43,98),(47,93),(49,87),(51,95),(49,100),(52,105),(50,110)],RAMP[5]),
    ]
    # As massas internas têm trajetórias próprias, evitando faixas concêntricas uniformes de sombreamento.
    for index,(points,color) in enumerate(shapes):
        draw.polygon(curve(wave(points,phase+index*0.22,1-index*0.12),True),fill=color)
    currents=Image.new("RGBA",flame.size,(0,0,0,0))
    current_draw=ImageDraw.Draw(currents)
    # Três correntes luminosas sobem dentro da massa; desaparecem antes de reiniciar na base.
    for current in range(3):
        t=(frame/24+current/3)%1
        if not 0.08<t<0.92:
            continue
        x=48+7*math.sin(2*math.pi*t+current)
        y=98-64*t
        width=2+round(2*math.sin(math.pi*t))
        points=[(x,y+6),(x-width,y),(x-1,y-7),(x+3,y-13),(x+1,y-3),(x+width,y+2)]
        current_draw.polygon(curve(points,True),fill=RAMP[3+current%2])
    currents.putalpha(Image.fromarray(np.minimum(np.array(currents.getchannel("A")),np.array(flame.getchannel("A")))))
    flame.alpha_composite(currents)
    draw=ImageDraw.Draw(flame)
    # Três fragmentos se desprendem das línguas sem criar ruído espalhado por toda a imagem.
    for particle in range(3):
        t=(frame/24+particle/3)%1
        x=round(47+18*math.sin(2*math.pi*t+particle))
        y=round(41-33*t)
        draw.rectangle((x,y,x+1,y+2),fill=RAMP[3 if particle%2 else 4])
    return flame,ribbons


def add_light(image, anchor, strength=1.0, protect_face=True):
    """Compõe luz aditiva sobre `image` (entrada RGB 640×360), centrada em
    `anchor` (entrada x/y em pixels) com `strength` (entrada 0..1.5).
    `protect_face` (entrada bool) preserva a área do rosto/cabelo. Retorna cópia
    RGB; não altera a camada corporal original nem cria um canal alfa parcial.
    """
    pixels=np.array(image.convert("RGB"),dtype=np.float32)
    yy,xx=np.mgrid[:pixels.shape[0],:pixels.shape[1]]
    x,y=anchor
    field=np.exp(-(((xx-x)/43)**2+((yy-(y-46))/62)**2))*0.25
    field+=np.exp(-(((xx-x)/29)**2+((yy-y)/23)**2))*0.24
    field+=np.exp(-(((xx-x)/46)**2+((yy-339)/9)**2))*0.07
    field=np.floor(np.clip(field*strength,0,0.6)*12)/12
    if protect_face:
        field[154:224,293:381]=0
    light=np.array([18,185,122],dtype=np.float32)
    pixels=np.minimum(255,pixels+field[:,:,None]*light)
    return Image.fromarray(pixels.astype(np.uint8),"RGB")


def build():
    """Sem parâmetros, gera 24 quadros e comparações em OUT, mais métricas em
    target. Mantém fonte corporal imutável; não acessa ComfyUI ou rede e não
    exporta ativos ao aplicativo. Falhas de leitura/escrita/assert propagam.
    """
    OUT.mkdir(parents=True,exist_ok=True)
    EVIDENCE.mkdir(parents=True,exist_ok=True)
    character_path=PARENT/"10-cast-local-sem-chama.png"
    original_bytes=character_path.read_bytes()
    character=Image.open(character_path).convert("RGBA")
    background=Image.open(ROOT/"target/comfyui-calibration-20261128/mata_lora_16_9_0.png").convert("RGB").resize((640,360),Image.Resampling.BOX)
    stage=background.convert("RGBA")
    stage.alpha_composite(character.resize((240,240),Image.Resampling.NEAREST),(200,118))
    anchor=(258,214)
    origin=(anchor[0]-48,anchor[1]-112)
    scene_frames,close_frames=[],[]
    sheet=Image.new("RGBA",(96,128*24),(0,0,0,0))
    ribbon_sheet=Image.new("RGBA",sheet.size,(0,0,0,0))
    flame_areas=[]
    full_figure=None
    # Produz um ciclo fechado de 24 quadros; corpo e cenário base são os mesmos em todos eles.
    for frame in range(24):
        phase=2*math.pi*frame/24
        flame,ribbons=flame_frame(frame)
        sheet.alpha_composite(flame,(0,128*frame))
        ribbon_sheet.alpha_composite(ribbons,(0,128*frame))
        flame_areas.append(int(np.count_nonzero(np.array(flame.getchannel("A")))))
        scene=add_light(stage.convert("RGB"),anchor,0.95+0.12*math.sin(phase)).convert("RGBA")
        scene.alpha_composite(ribbons,origin)
        scene.alpha_composite(flame,origin)
        draw=ImageDraw.Draw(scene)
        # As brasas sobem em trajetórias periódicas confinadas ao efeito, sem alcançar o rosto.
        for particle in range(10):
            t=(frame/24+particle/10)%1
            if not 0.04<t<0.96:
                continue
            x=round(anchor[0]+(12+13*t)*math.sin(2*math.pi*t+particle*1.7)-8*t)
            y=round(anchor[1]-8-t*125)
            radius=1 if t<0.6 else 0
            if particle%3==0 and t<0.75:
                draw.line([(x-2,y+5),(x,y+1)],fill=RAMP[1],width=1)
            draw.rectangle((x-radius,y-radius,x+radius,y+radius),fill=RAMP[4 if t<0.5 else 2])
        scene_frames.append(scene.convert("RGB"))
        close=Image.new("RGBA",(96,128),"#0B0E11")
        close.alpha_composite(ribbons)
        close.alpha_composite(flame)
        close_frames.append(close.convert("RGB").resize((384,512),Image.Resampling.NEAREST))
        if frame==0:
            flame.save(OUT/"chama-vfx-96x128.png")
            ribbons.save(OUT/"fitas-vfx-96x128.png")
            full_figure=Image.new("RGBA",(1024,1024),(0,0,0,0))
            full_figure.alpha_composite(character,(128,220))
            full_figure.alpha_composite(ribbons.resize((288,384),Image.Resampling.NEAREST),(164,194))
            full_figure.alpha_composite(flame.resize((288,384),Image.Resampling.NEAREST),(164,194))
            full_figure.save(OUT/"curupira-vfx-maior-1024.png")
    sheet.save(OUT/"chama-vfx-sheet-24q.png")
    ribbon_sheet.save(OUT/"fitas-vfx-sheet-24q.png")
    palette=scene_frames[0].quantize(colors=224,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE)
    # Uma paleta compartilhada mantém o personagem estático sem cintilação de quantização.
    indexed=[frame.quantize(palette=palette,dither=Image.Dither.NONE) for frame in scene_frames]
    durations=[90]*6+[60]*7+[80]*6+[110]*5
    indexed[0].save(OUT/"cena-vfx-maior.gif",save_all=True,append_images=indexed[1:],duration=durations,loop=0,optimize=False,disposal=2)
    close_frames[0].save(OUT/"chama-vfx-closeup.gif",save_all=True,append_images=close_frames[1:],duration=durations,loop=0,optimize=False)
    scene_frames[0].save(OUT/"cena-vfx-maior-640x360.png")
    scene_frames[0].resize((2560,1440),Image.Resampling.NEAREST).save(OUT/"cena-vfx-maior-qhd.png")
    strip=Image.new("RGB",(1280,720),"#0B0E11")
    # Mostra quatro atos do mesmo loop para permitir inspeção sem depender da reprodução do GIF.
    for index,frame in enumerate((0,6,13,19)):
        strip.paste(scene_frames[frame],((index%2)*640,(index//2)*360))
    strip.save(OUT/"cena-vfx-quatro-atos.png")
    comparison=Image.new("RGB",(1024,560),"#0B0E11")
    old=Image.new("RGBA",(1024,1024),(0,0,0,0))
    old.alpha_composite(Image.open(PARENT/"14-cast-com-chama-modular.png").convert("RGBA"),(128,220))
    comparison.paste(old.resize((512,512),Image.Resampling.NEAREST),(0,0),old.resize((512,512),Image.Resampling.NEAREST))
    comparison.paste(full_figure.resize((512,512),Image.Resampling.NEAREST),(512,0),full_figure.resize((512,512),Image.Resampling.NEAREST))
    draw=ImageDraw.Draw(comparison)
    font=ImageFont.truetype("C:/Windows/Fonts/consola.ttf",18)
    draw.text((24,529),"Antes: chama pequena",font=font,fill="#D4AF37")
    draw.text((536,529),"Agora: fogo esmeralda ampliado",font=font,fill="#D4AF37")
    comparison.save(OUT/"comparacao-vfx-antes-depois.png")
    assert character_path.read_bytes()==original_bytes
    assert set(np.unique(np.array(sheet.getchannel("A")))).issubset({0,255})
    metrics={"character_sha256":hashlib.sha256(original_bytes).hexdigest(),"character_source_unchanged":True,"frames":24,"flame_area_min":min(flame_areas),"flame_area_max":max(flame_areas),"anchor_scene":anchor,"frame_size":[96,128],"scene_size":[640,360],"qhd_size":[2560,1440]}
    (EVIDENCE/"build.json").write_text(json.dumps(metrics,indent=2),encoding="utf-8")
    print(json.dumps(metrics))


def verify_outputs():
    """Sem parâmetros, reabre os arquivos reais e confirma quadros, alfa,
    margens, raiz fixa, paleta, região facial estável e escala QHD exata.
    Grava evidência JSON em target; inconsistência levanta AssertionError.
    Não modifica imagens nem a fonte corporal, apenas lê os arquivos locais.
    """
    sheet=np.array(Image.open(OUT/"chama-vfx-sheet-24q.png").convert("RGBA")).reshape(24,128,96,4)
    assert set(np.unique(sheet[:,:,:,3])).issubset({0,255})
    visible_colors={tuple(color) for color in np.unique(sheet[sheet[:,:,:,3]>0][:,:3],axis=0)}
    allowed_colors={tuple(bytes.fromhex(color[1:])) for color in RAMP}
    assert visible_colors.issubset(allowed_colors)
    bounds=[]
    core_ratios=[]
    # Confere todos os quadros do fogo, inclusive as margens e a pequena área do núcleo claro.
    for frame in sheet:
        yy,xx=np.nonzero(frame[:,:,3])
        bounds.append([int(xx.min()),int(yy.min()),int(xx.max()),int(yy.max())])
        assert xx.min()>0 and xx.max()<95 and yy.min()>0 and yy.max()<127
        assert frame[110,48,3]==255
        core_ratios.append(float(np.count_nonzero(np.all(frame[:,:,:3]==[228,255,231],axis=2))/len(xx)))
    assert max(core_ratios)<0.05
    gif_reports={}
    # Reabre os dois GIFs até o último quadro para detectar fusão, corrupção ou timing incorreto.
    for name in ("cena-vfx-maior.gif","chama-vfx-closeup.gif"):
        gif=Image.open(OUT/name)
        frames=[]
        durations=[]
        # O decoder fornece o quadro composto; a leitura termina no número de quadros do arquivo.
        for index in range(gif.n_frames):
            gif.seek(index)
            frames.append(np.array(gif.convert("RGB")))
            durations.append(gif.info["duration"])
        unique=len({hashlib.sha256(frame.tobytes()).hexdigest() for frame in frames})
        assert gif.n_frames==24 and unique==24 and gif.info["loop"]==0
        assert durations==[90]*6+[60]*7+[80]*6+[110]*5
        if name.startswith("cena"):
            assert all(np.array_equal(frame[154:224,301:381],frames[0][154:224,301:381]) for frame in frames)
        deltas=[float(np.mean(frames[index]!=frames[(index+1)%24])) for index in range(24)]
        gif_reports[name]={"frames":24,"unique_frames":unique,"loop":0,"duration_ms":sum(durations),"durations_ms":durations,"wrap_difference_fraction":deltas[-1],"adjacent_difference_max":max(deltas)}
    native=np.array(Image.open(OUT/"cena-vfx-maior-640x360.png").convert("RGB"))
    qhd=np.array(Image.open(OUT/"cena-vfx-maior-qhd.png").convert("RGB"))
    assert np.array_equal(qhd,np.repeat(np.repeat(native,4,axis=0),4,axis=1))
    metrics=json.loads((EVIDENCE/"build.json").read_text(encoding="utf-8"))
    source_digest=hashlib.sha256((PARENT/"10-cast-local-sem-chama.png").read_bytes()).hexdigest()
    assert source_digest==metrics["character_sha256"]
    report={"character_source_sha256":source_digest,"binary_alpha":True,"fixed_root_xy":[48,110],"native_bounds_by_frame":bounds,"max_bright_core_ratio":max(core_ratios),"face_stable_in_scene_gif":True,"qhd_exact_nearest_4x":True,"gifs":gif_reports}
    (EVIDENCE/"verification.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
    print(json.dumps(report))


if __name__=="__main__":
    build()
    verify_outputs()
