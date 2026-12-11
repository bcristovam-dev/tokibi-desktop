"""Compõe os quatro estados do Curupira na Mata e exporta os cels na ordem do loop."""

import json
import math
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0,str(Path(__file__).resolve().parent))
from animate_curupira_body import save_gif
from curupira_folclore import GALLERY, ROOT, effects

SOURCE = GALLERY/"estados-loop-curupira"
OUT = GALLERY/"estados-loop-curupira-v9"
SIZE = 216
ORIGIN = (212,145)
TIMING = {
    "work": [90]*6+[70]*6+[90]*6+[110]*6,
    "idle": [110]*6+[90]*6+[110]*6+[120]*6,
    "ocioso": [140]*6+[100]*6+[100]*6+[140]*6,
    "dormindo": [150]*6+[120]*6+[150]*6+[170]*6,
}
# Retângulos inclusivos das íris nas três poses de olhos abertos, em pixels do cel.
EYES = {
    "work": ((95,55,98,59),(106,54,109,57)),
    "idle": ((101,55,104,59),(112,54,115,57)),
    "ocioso": ((98,89,100,92),(106,89,111,92)),
}
BLINK_START = {"work":12,"idle":8,"ocioso":16}


def grounded_pose(path, limit):
    """Enquadra a pose RGBA de path com limite de largura e altura limit em px.
    Devolve cel transparente de 216 px com a linha de contato em y=184.
    """
    with Image.open(path) as source:
        pose = source.convert("RGBA")
    pose.putalpha(pose.getchannel("A").point([0]*151+[255]*105))
    bounds = pose.getchannel("A").getbbox()
    if not bounds:
        raise ValueError(f"Pose com alfa vazio: {path.name}")
    pose = pose.crop(bounds)
    pose.thumbnail(limit,Image.Resampling.NEAREST)
    canvas = Image.new("RGBA",(SIZE,SIZE))
    canvas.alpha_composite(pose,((SIZE-pose.width)//2,184-pose.height))
    return canvas


def sources():
    """Lê poses da v13 e dois desenhos de repouso. Retorna as quatro bases RGBA de 216 px."""
    with Image.open(GALLERY/"animacao-corporal-v13/cels-contato.png") as sheet:
        standby = sheet.crop((0,0,SIZE,SIZE)).convert("RGBA")
        work = sheet.crop((0,SIZE,SIZE,2*SIZE)).convert("RGBA")
    return {"work":work, "idle":standby,
            "ocioso":grounded_pose(SOURCE/"pose-ocioso-fonte.png",(135,123)),
            "dormindo":grounded_pose(SOURCE/"pose-sono-fonte.png",(166,94))}


def blink(body, state, index):
    """Pinta pálpebras no cel RGBA body no quadro index de state. Retorna o cel para animar com a cabeça."""
    if state not in BLINK_START:
        return body
    step = index-BLINK_START[state]
    if not 0 <= step <= 2:
        return body
    result = body.copy()
    draw = ImageDraw.Draw(result)
    # Fecha as duas pálpebras juntas, com uma passagem curta de descida e de subida.
    for x0,y0,x1,y1 in EYES[state]:
        cover = y1 if step==1 else y0+1
        draw.rectangle((x0,y0,x1,cover),fill="#e49a6b")
        draw.line((x0,cover,x1,cover-1),fill="#502736")
    return result


# Limites das pontas no alto da cabeça. O recorte termina bem acima dos olhos.
HAIR_TIPS = {"idle":(87,130,24,34), "work":(82,125,24,34),
             "ocioso":(85,132,59,69), "dormindo":(27,84,138,146)}
CHEST = {"idle":(109,77,137,101), "work":(101,77,130,104),
         "ocioso":(106,122,137,149), "dormindo":(87,141,129,176)}
# Centro x/y, raio x/y e amplitude vertical em pixels no cel.
BREATH_ZONE = {
    "work": (126,78,21,15,1.11),
    "idle": (128,78,38,21,1.12),
    "ocioso": (130,119,38,21,1.05),
    "dormindo": (111,146,33,18,1.38),
}


def breath_level(state, index):
    """Calcula a fase respiratória de state no quadro index, de 0 a 23.
    Usa o tempo real do GIF para devolver um nível contínuo de 0 a 1, com expiração mais longa.
    """
    durations = TIMING[state]
    phase = sum(durations[:index])/sum(durations)
    peak = .38 if state=="dormindo" else .43
    progress = phase/peak if phase < peak else (1-phase)/(1-peak)
    return .5-.5*math.cos(math.pi*progress)


def breathing(pixels, state, index):
    """Reposiciona apenas a zona de respiração do cel RGBA pixels.
    state seleciona a área e index (0 a 23) a fase. A amostragem inteira preserva a grade de pixel art.
    """
    if state not in BREATH_ZONE:
        return pixels
    cx,cy,rx,ry,height = BREATH_ZONE[state]
    ease = breath_level(state,index)
    yy,xx = np.indices(pixels.shape[:2])
    radius = ((xx-cx)/rx)**2+((yy-cy)/ry)**2
    falloff = np.maximum(0,1-radius)
    # A dobra sobe dentro da elipse. No work, a região fica longe dos punhos que sustentam a chama.
    dy = np.rint(height*falloff*ease).astype(int)
    return pixels[np.clip(yy+dy,0,SIZE-1),xx]


def animate(body, state, index):
    """Retorna o cel RGBA body no quadro index (0 a 23) do estado state.
    Alterna desenhos das pálpebras, mechas curtas e respiração. A posição da cabeça,
    dos punhos e dos pés vem da pose de origem.
    """
    pixels = np.array(blink(body,state,index))
    x0,x1,y0,y1 = HAIR_TIPS[state]
    # Dois acentos breves estão separados por sustentações neutras. A raiz não muda de lugar.
    offset = 1 if index in (5,6,7) else -1 if index in (15,16) else 0
    if state=="dormindo":
        offset = 0
    if offset:
        patch = pixels[y0:y1,x0:x1].copy()
        r,g,b,a = patch.astype(int).transpose(2,0,1)
        warm = (r>65) & (r>1.5*g) & (r>1.4*b) & (a>0)
        shifted = np.roll(warm,offset,axis=1)
        # A última linha fica ancorada ao cabelo, impedindo cortes entre a ponta e a raiz.
        warm[-1] = False
        shifted[-1] = False
        region = pixels[y0:y1,x0:x1]
        neighbor = np.roll(patch[:,:,3]>0,-offset,axis=1)
        region[warm & ~neighbor] = 0
        region[shifted] = np.roll(patch,offset,axis=1)[shifted]

    left,top,right,bottom = CHEST[state]
    fabric = pixels[top:bottom,left:right]
    red,green,blue,alpha = fabric.astype(int).transpose(2,0,1)
    lit = (green>red+22) & (green>42) & (alpha>0)
    # A respiração altera a luz das dobras em patamares, sem reamostrar o contorno do corpo.
    value = (0,0,1,2,3,4,5,6,7,7,7,7,6,5,4,3,2,1,0,0,0,0,0,0)[index]
    if state in BREATH_ZONE:
        # O brilho da dobra antecede o deslocamento de um pixel e dá transições entre os degraus.
        value = round(4*breath_level(state,min(23,index+1)))
    fabric[:,:,:3][lit] = np.clip(fabric[:,:,:3][lit].astype(int)+value,0,255)
    return Image.fromarray(breathing(pixels,state,index))


def layer_for(state, index, body):
    """Retorna a camada RGBA de 216 px do estado state.
    index (0 a 23) define a rotação da espiral. body fornece o cel RGBA para recortar o brilho nas mãos.
    """
    layer = Image.new("RGBA",(SIZE,SIZE))
    if state!="work":
        return layer
    cx,cy,radius = 69,78,11
    phase = index*math.tau/24
    yy,xx = np.indices((SIZE,SIZE))
    torso = np.asarray(body).astype(int)
    skin = (torso[:,:,0]>torso[:,:,1]+26) & (torso[:,:,1]>torso[:,:,2]+6) & (torso[:,:,3]>0)
    hot = np.maximum(0,1-np.hypot(xx-cx,yy-cy)/27)
    light = np.zeros((SIZE,SIZE,4),np.uint8)
    light[:,:,:3] = (164,255,179)
    light[:,:,3] = np.rint(95*hot*skin*(.84+.16*math.cos(phase))).astype(np.uint8)
    layer.alpha_composite(Image.fromarray(light))
    aura = Image.new("RGBA",layer.size)
    glow = ImageDraw.Draw(aura)
    # O halo fica atrás da esfera. O centro mais claro é deslocado para cima e para a esquerda.
    for r,opacity in ((19,16),(16,32),(13,61)):
        glow.ellipse((cx-r,cy-r,cx+r,cy+r),fill=(11,216,136,opacity))
    layer.alpha_composite(aura)
    draw = ImageDraw.Draw(layer)
    track = [(round(cx+21*math.cos(k*math.tau/64)),
              round(cy+7*math.sin(k*math.tau/64)-4*math.cos(k*math.tau/64))) for k in range(65)]
    draw.line(track[32:],fill=(52,230,163,115))
    draw.ellipse((cx-radius,cy-radius,cx+radius,cy+radius),fill="#06493f")
    draw.ellipse((cx-10,cy-11,cx+8,cy+8),fill="#0b8968")
    draw.ellipse((cx-8,cy-9,cx+5,cy+6),fill="#16ae77")
    draw.ellipse((cx-6,cy-7,cx+4,cy+4),fill="#25bf83")

    # A linha começa no núcleo e dá uma volta e meia. O contraste é mais forte perto da palma.
    curl = []
    for sample in range(49):
        t = sample/48
        angle = phase+math.tau*1.45*t
        r = .8+(radius-1.45)*t
        curl.append((round(cx+r*math.cos(angle)),round(cy+r*math.sin(angle))))
    draw.line(curl,fill="#055f53",width=4)
    draw.line(curl,fill="#52e992",width=2)
    draw.line(curl[:37],fill="#abff9b",width=2)
    draw.line(curl[:16],fill="#efffd6",width=2)
    glint = curl[(index*2)%44+4]
    draw.point(glint,fill="#f4fff0")
    draw.arc((cx-radius,cy-radius,cx+radius,cy+radius),215,283,fill="#7ef6be")

    # O trecho da frente cruza o terço inferior da esfera. A passagem de luz corre pelo traço.
    draw.line(track[:28],fill=(72,230,150,137))
    streak = index*32//24
    draw.line(track[max(0,streak-5):streak+4],fill=(172,255,172,218))
    for mote in range(4):
        angle = phase+mote*math.tau/4
        x,y = cx+round(21*math.cos(angle)),cy+round(7*math.sin(angle)-4*math.cos(angle))
        lit = math.sin(angle)>=0
        if not lit and (x-cx)**2+(y-cy)**2<radius**2:
            continue
        draw.point((x,y),fill="#dbffbf" if lit else "#4bd698")
        if lit and (index+mote)%3==0:
            draw.line((x-2,y,x,y),fill="#b4ffbe")
    return layer


def night_breeze(size, state, index):
    """Retorna a brisa como camada RGBA de size px para o estado state e o quadro index de 0 a 23.
    Folhas decaem antes de reiniciar a trajetória. A vegetação do chão conserva as raízes.
    """
    layer = Image.new("RGBA",size)
    if state=="work":
        return layer
    draw = ImageDraw.Draw(layer)
    # Pequenos tufos de capim atrasam em relação à rajada; a base fixa acompanha o terreno.
    pulse = (1-math.cos(index*math.tau/24))/2
    for group,(x,y) in enumerate(((231,324),(265,333),(403,326),(432,319))):
        sway = round(5*pulse*(.85+group*.12))
        for blade,(lean,height) in enumerate(((-5,9),(0,14),(4,10))):
            tx = x+lean+sway
            draw.line([(x+blade*2,y),(x+lean//2+blade,y-height//2),(tx,y-height)],
                      fill=("#244d39","#437552","#669467")[blade],width=1)
    # Cada folha tem seu intervalo de voo e alterna largura quando vira de lado.
    for leaf,(x0,y0,lag,travel) in enumerate(((156,258,0,106),(225,218,6,127),(344,255,10,102),
                                               (407,260,15,93),(262,278,3,113))):
        phase = (index-lag)%24
        if not 1 <= phase <= 17:
            continue
        t = phase/18
        move = t*t*(3-2*t)
        x = x0+round(travel*move)
        y = y0+round(13*t-8*math.sin(t*math.tau+leaf*.7))
        width = 1+round(2*abs(math.sin(phase*.61+leaf)))
        tilt = round(3*math.sin(phase*.56+leaf))
        alpha = round(226*math.sin(math.pi*t))
        draw.polygon([(x-5,y-tilt),(x-1,y-width),(x+5,y+tilt),(x+1,y+width)],
                     fill=(111,155,91,alpha))
        draw.line((x-3,y-tilt,x+3,y+tilt),fill=(169,198,131,alpha))
    return layer


def build():
    """Gera as quatro cenas, folhas RGBA e quadros individuais. Grava ZIP com os cels e tempos."""
    inputs = sources()
    with Image.open(ROOT/"target/comfyui-calibration-20261128/mata_lora_16_9_0.png") as source:
        bg = source.convert("RGB").resize((640,360),Image.Resampling.BOX)
    board = Image.new("RGB",(1280,720))
    gestures = Image.new("RGBA",(832,488),"#121923")
    label = ImageDraw.Draw(gestures)
    manifest = {"grade":[6,4],"cel_px":[216,216],"origem_cena_xy_px":list(ORIGIN),"estados":{}}
    entries = []
    # Produz um ciclo de 24 quadros para cada estado, com corpo e efeitos em duas folhas.
    for position,(state,timing) in enumerate(TIMING.items()):
        directory = OUT/state
        frames_dir = directory/"quadros"
        frames_dir.mkdir(parents=True,exist_ok=True)
        effects_dir = directory/"quadros-magia"
        if state=="work":
            effects_dir.mkdir(exist_ok=True)
        sheet = Image.new("RGBA",(6*SIZE,4*SIZE))
        fx_sheet = Image.new("RGBA",sheet.size)
        frames = []
        blink_index = BLINK_START.get(state,11)
        samples = (0,5,blink_index+1,min(23,blink_index+5))
        # A fase reinicia na mesma posição após 24 passos e reaproveita o mesmo ponto de apoio.
        for index in range(24):
            body = animate(inputs[state],state,index)
            fx = layer_for(state,index,body)
            offset = (index%6*SIZE,index//6*SIZE)
            sheet.paste(body,offset)
            fx_sheet.paste(fx,offset)
            cel = frames_dir/f"Q{index+1:02d}.png"
            body.save(cel)
            if index in samples:
                box = (28,18,158,104) if state in ("work","idle") else (38,52,168,138) if state=="ocioso" else (25,109,155,195)
                # Enquadra as ações de rosto e tronco com margem para a legenda da linha seguinte.
                snippet = body.crop(box).resize((156,103),Image.Resampling.NEAREST)
                gestures.alpha_composite(snippet,(samples.index(index)*208+24,position*122+16))
            entries.append(cel)
            if state=="work":
                cel_fx = effects_dir/f"Q{index+1:02d}.png"
                fx.save(cel_fx)
                entries.append(cel_fx)
            scene = effects.add_light(bg,(281,221),.40+.12*math.sin(index*math.tau/24),protect_face=False) if state=="work" else bg
            scene = scene.convert("RGBA")
            shade = Image.new("RGBA",scene.size)
            ImageDraw.Draw(shade).ellipse((277,326,398,337),fill=(4,9,15,120))
            scene.alpha_composite(shade)
            scene.alpha_composite(night_breeze(scene.size,state,index))
            scene.alpha_composite(body,ORIGIN)
            scene.alpha_composite(fx,ORIGIN)
            draw = ImageDraw.Draw(scene)
            # Vaga-lumes percorrem trajetórias distintas para dar vida ao cenário nos estados de baixa ação.
            for fly,(x,y) in enumerate(((248,208),(407,219),(468,169))):
                angle = index*math.tau/24+fly*2.1
                px,py = x+round(13*math.sin(angle)),y+round(9*math.cos(angle))
                draw.rectangle((px,py,px+1,py+1),fill="#84e6a0" if math.cos(angle)>.0 else "#499f77")
            frames.append(scene.convert("RGB"))
        still = frames[8 if state=="work" else 11]
        still.save(directory/"cena.png")
        board.paste(still,(position%2*640,position//2*360))
        sheet_path = directory/"cels-contato.png"
        sheet.save(sheet_path)
        entries.append(sheet_path)
        if state=="work":
            path = directory/"magia-cels-contato.png"
            fx_sheet.save(path)
            entries.append(path)
            close = Image.new("RGB",(384,144),"#121923")
            # A mesma área do corpo e da esfera é mostrada em quatro fases, na escala de revisão.
            for cell,index in enumerate((1,7,13,19)):
                with Image.open(frames_dir/f"Q{index:02d}.png") as pose:
                    merged = pose.convert("RGBA")
                merged.alpha_composite(layer_for("work",index-1,merged))
                detail = merged.crop((40,55,88,103)).resize((96,96),Image.Resampling.NEAREST)
                close.paste(detail,(cell*96,24),detail)
            close.save(directory/"espiral-em-detalhe.png")
        manifest["estados"][state] = {"duracoes_ms":timing, **save_gif(frames,directory/"cena.gif",timing)}
        label.text((12,position*122+3),state.upper(),fill="#ddc189")
    draw = ImageDraw.Draw(board)
    # Identifica os quatro estados na prancha sem introduzir texto nos quadros do sprite.
    for position,state in enumerate(TIMING):
        draw.text((position%2*640+16,position//2*360+17),state.upper(),fill="#ddc189")
    board.save(OUT/"quatro-estados.png")
    gestures.save(OUT/"gestos-e-expressoes.png")
    breath_board = Image.new("RGBA",(450,128*len(BREATH_ZONE)),"#121923")
    captions = ImageDraw.Draw(breath_board)
    # Compara o repouso com a inspiração nas três zonas, sem folhas da cena ou fogo.
    for row,state in enumerate(BREATH_ZONE):
        cx,cy,_,_,_ = BREATH_ZONE[state]
        captions.text((4,row*128+4),state.upper(),fill="#ddc189")
        peak = max(range(24),key=lambda index: breath_level(state,index))+1
        for column,index in enumerate((1,peak)):
            with Image.open(OUT/state/"quadros"/f"Q{index:02d}.png") as cel:
                detail = cel.crop((cx-42,cy-23,cx+42,cy+23)).resize((168,92),Image.Resampling.NEAREST)
            breath_board.alpha_composite(detail,(column*223+20,row*128+27))
    captions.text((48,14),"REPOUSO",fill="#a7cda8")
    captions.text((268,14),"INSPIRACAO",fill="#a7cda8")
    breath_board.save(OUT/"respiracao-em-detalhe.png")
    path = OUT/"alinhamento.json"
    path.write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    with ZipFile(OUT/"quadros-estados-curupira.zip","w",ZIP_DEFLATED) as archive:
        # Agrupa somente as folhas, os quadros corporais e o alinhamento desta geração.
        for item in [path,*entries]:
            archive.write(item,item.relative_to(OUT))
    print(json.dumps(manifest["estados"],ensure_ascii=False))


if __name__=="__main__":
    build()
