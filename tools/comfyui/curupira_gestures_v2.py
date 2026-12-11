"""Cria poses amplas e anima braços independentes do Curupira em dois ciclos."""

import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.ndimage import distance_transform_edt, label

sys.path.insert(0,str(Path(__file__).resolve().parent))
import animate_curupira_body as previous
import build_curupira_vfx as vfx
import calibrate_guardioes as api
import prepare_curupira_poses as pose_tools
from run_curupira_pose import upload_image

ROOT=Path(__file__).resolve().parents[2]
OUT=vfx.PARENT.parent/"animacao-corporal-v2"
RAW=ROOT/"target/comfyui-curupira-gestures-v2-20261128"
ORIGIN=np.array([200,118])
BIND={"far":np.array([[104,103],[84,112],[65,99],[53,95]],float),
      "near":np.array([[140,99],[132,119],[121,130],[110,140]],float)}


def angle(vector):
    """Recebe `vector` (entrada x/y não nulo) e retorna sua direção em graus
    horários na tela; o vetor do chamador permanece intacto.
    """
    return math.degrees(math.atan2(vector[1],vector[0]))


def solve_arm(shoulder, wrist, lengths, bend):
    """Resolve dois ossos: `shoulder`/`wrist` são posições de entrada em px,
    `lengths` são dois comprimentos positivos em px e `bend` é -1/+1 para o
    lado do cotovelo. Retorna ombro/cotovelo/punho alcançáveis; limita alcance
    sem alongar ossos. Entradas não nulas não são alteradas ou retidas.
    """
    delta=np.asarray(wrist)-shoulder
    distance=np.linalg.norm(delta)
    direction=delta/max(distance,0.001)
    a,b=lengths
    distance=np.clip(distance,abs(a-b)+0.2,a+b-0.2)
    wrist=np.asarray(shoulder)+direction*distance
    along=(a*a-b*b+distance*distance)/(2*distance)
    height=math.sqrt(max(0,a*a-along*along))
    normal=np.array([-direction[1],direction[0]])
    elbow=np.asarray(shoulder)+direction*along+normal*height*bend
    return np.array([shoulder,elbow,wrist])


def extract_rig(source):
    """Recebe referência RGBA 240² somente para leitura. Retorna corpo sem
    braços e seis camadas RGBA: braço, antebraço e mão de cada lado. Atribui
    pixels pelo osso mais próximo com sobreposição de 2 px nas juntas; roupa
    antes ocluída é reparada localmente. Não modifica a fonte no disco.
    """
    polygons={"far":[(46,88),(58,88),(66,96),(79,103),(95,101),(106,98),(110,104),
        (107,115),(97,118),(83,120),(73,116),(64,109),(55,103),(46,101)],
        "near":[(135,94),(146,95),(147,104),(141,116),(138,128),(130,137),(125,146),
        (114,148),(103,145),(98,141),(100,134),(111,130),(120,130),(124,123),(127,111),(129,101)]}
    pixels=np.array(source)
    yy,xx=np.mgrid[:240,:240]
    coords=np.stack((xx,yy),axis=-1)
    layers={}
    masks={}
    # Os dois braços têm recortes próprios; cada segmento termina em uma junta compartilhada.
    for side,polygon in polygons.items():
        mask=Image.new("L",source.size,0)
        ImageDraw.Draw(mask).polygon(polygon,fill=255)
        selected=(np.array(mask)>0)&(pixels[:,:,3]>0)
        if side=="far":
            precise=Image.open(vfx.PARENT/"12-braco-mao-cast.png").convert("RGBA").resize((240,240),Image.Resampling.NEAREST)
            selected=(np.array(precise)[:,:,3]>=128)&(pixels[:,:,3]>0)
        masks[side]=selected
        bones=BIND[side]
        distances=[]
        # Mede três segmentos finitos e conserva uma faixa sobreposta para não abrir frestas ao rotacionar.
        for index in range(3):
            start,end=bones[index:index+2]
            vector=end-start
            t=np.clip(np.sum((coords-start)*vector,axis=2)/np.dot(vector,vector),0,1)
            distances.append(np.linalg.norm(coords-(start+t[:,:,None]*vector),axis=2))
        distances=np.array(distances)
        minimum=distances.min(axis=0)
        rgb=pixels[:,:,:3].astype(float)
        skin=(rgb[:,:,0]>rgb[:,:,1]*1.2)&(rgb[:,:,0]>rgb[:,:,2]*1.15)
        gold=(rgb[:,:,0]>90)&(rgb[:,:,0]>rgb[:,:,1]*0.85)&(rgb[:,:,1]>rgb[:,:,2]*1.4)
        material=selected&(skin|gold)
        dark=(rgb[:,:,0]<70)&(rgb[:,:,1]<90)&(rgb[:,:,2]<110)
        arm_material=material|(selected&dark&(distance_transform_edt(~material)<=2))
        # Mantém os pixels de cada cel sem mudar suas cores; os cels compartilham apenas a região das juntas.
        for index in range(3):
            layer=pixels.copy()
            allowed=arm_material.copy()
            if index==0:
                allowed |= selected&(np.linalg.norm(coords-BIND[side][0],axis=2)<8)
            visible=allowed&(distances[index]<=minimum+2)
            components,_=label(visible,structure=np.ones((3,3)))
            sizes=np.bincount(components.ravel())
            sizes[0]=0
            main=components==int(np.argmax(sizes))
            # Conserva detalhes próximos da massa principal; resíduos distantes não viram partículas de pele.
            visible &= distance_transform_edt(~main)<=2
            layer[:,:,3]=np.where(visible,255,0)
            layers[f"{side}-{index}"]=Image.fromarray(layer)
    base=pixels.copy()
    base[masks["far"]|masks["near"]]=0
    base_image=Image.fromarray(base)
    repair=Image.new("RGBA",source.size,(0,0,0,0))
    draw=ImageDraw.Draw(repair)
    draw.polygon([(102,98),(134,94),(146,100),(140,120),(134,140),(125,151),(106,147),(101,132)],fill="#14534E")
    draw.polygon([(108,100),(132,98),(136,112),(126,139),(116,146),(108,137)],fill="#126B62")
    draw.polygon([(113,105),(122,111),(130,103),(126,122),(117,128)],fill="#259576")
    draw.line([(109,134),(119,137),(128,128)],fill="#32AA7D",width=2)
    selection=Image.fromarray(np.where(masks["far"]|masks["near"],255,0).astype(np.uint8))
    base_image=Image.composite(repair,base_image,selection)
    return base_image,layers


def motion(name, frame):
    """Recebe `name` ('ritual'/'conjuracao') e `frame` 0..24; 24 fecha com 0.
    Retorna punhos-alvo em px, orientação das mãos em graus, torso e energia.
    Interpola poses-chave com aceleração e atraso próprios; não grava arquivos.
    """
    times=[0,4,7,10,12,15,19,24]
    if name=="conjuracao":
        keys=[[98,145,150,132,-105,-20,0,0,0.35],
              [111,129,131,129,115,90,4,4,0.6],
              [115,125,130,128,120,95,5,5,0.9],
              [89,99,123,112,30,70,-5,0,1.05],
              [61,93,110,108,15,65,-8,-1,1.3],
              [66,99,114,114,10,55,-6,1,0.95],
              [87,129,145,120,-45,10,-1,2,0.4],
              [98,145,150,132,-105,-20,0,0,0.35]]
    else:
        keys=[[87,127,145,125,-20,10,0,0,0.55],
              [99,120,134,129,70,70,2,2,0.65],
              [111,121,132,127,112,95,3,3,0.8],
              [92,98,142,109,50,20,-1,0,0.9],
              [76,106,155,111,15,-30,-3,-1,0.8],
              [82,118,158,125,-15,-45,-2,0,0.65],
              [93,141,148,135,-65,-15,1,2,0.4],
              [87,127,145,125,-20,10,0,0,0.55]]
    index=min(int(np.searchsorted(times,frame,side="right")-1),len(times)-2)
    t=(frame-times[index])/(times[index+1]-times[index])
    t=t*t*(3-2*t)
    value=np.array(keys[index])*(1-t)+np.array(keys[index+1])*t
    phase=2*math.pi*frame/24
    torso={"lean":float(value[6]),"dy":float(value[7]),"dx":-value[6]*0.1,
           "head":-value[6]*0.45,"lag":0.8*math.sin(phase),"phase":phase,
           "near":0,"far":0,"fore":0,"energy":float(value[8])}
    # Converte a linha da pose-chave em campos nomeados usados pelas duas cadeias.
    return {"far_wrist":value[:2],"near_wrist":value[2:4],"far_hand":value[4],
            "near_hand":value[5],"torso":torso,"energy":float(value[8])}


def arm_pose(side, state):
    """Recebe `side` ('far'/'near') e `state` (entrada pose de motion).
    Retorna quatro juntas x/y em px, preservando comprimentos e orientando
    a mão independentemente do antebraço. Não modifica o dicionário da pose.
    """
    bind=BIND[side]
    shoulder=previous.move_point(bind[0],"torso",state["torso"])
    lengths=np.linalg.norm(np.diff(bind[:3],axis=0),axis=1)
    wrist=previous.move_point(state[f"{side}_wrist"],"torso",state["torso"])
    bones=solve_arm(shoulder,wrist,lengths,1 if side=="far" else -1)
    palm=previous.rotate(bind[3],bind[2],state[f"{side}_hand"])+bones[2]-bind[2]
    return np.vstack((bones,palm))


def render_body(base, layers, state, points, groups, triangles):
    """Recebe corpo sem braços, seis `layers`, pose `state` e topologia
    `points`/`groups`/`triangles`, todos de entrada e somente leitura. Retorna
    RGBA 240² mais juntas dos braços. Rotaciona cels por NEAREST sem prender
    os braços à malha do torso; mantém pés plantados e margens do canvas.
    """
    # Mapeia cada controle uma vez; os grupos dos braços são redesenhados pelos cels articulados.
    destination=np.array([previous.move_point(point,"torso" if "far" in group or "near" in group else group,state["torso"]) for point,group in zip(points,groups)])
    torso=previous.warp_body(base,points,destination,triangles)
    # O cel do contato permanece fixo abaixo do tornozelo; a flexão da malha termina antes dos pés.
    torso.paste(base.crop((0,211,240,240)),(0,211))
    body=Image.new("RGBA",base.size,(0,0,0,0))
    # Resolve ambas as cadeias uma vez para compartilhar pivôs entre imagem e efeito.
    joints={side:arm_pose(side,state) for side in BIND}
    # O ombro distante fica atrás; antebraço e mão passam à frente para juntar as palmas durante a carga.
    for side,indices in (("far",(0,)),("far",(1,2)),("near",(0,1,2))):
        if side=="far" and indices==(1,2):
            body.alpha_composite(torso)
        bind=BIND[side]
        posed=joints[side]
        for index in indices:
            degrees=angle(posed[index+1]-posed[index])-angle(bind[index+1]-bind[index])
            cel=layers[f"{side}-{index}"].rotate(-degrees,Image.Resampling.NEAREST,center=tuple(bind[index]))
            body.alpha_composite(cel,tuple(np.rint(posed[index]-bind[index]).astype(int)))
    return body,joints


def prepare():
    """Sem parâmetros, salva rig, guias e máscaras para três poses ComfyUI.
    Não usa rede. Referência original e resultado anterior permanecem intactos;
    cabeça protegida e novos envelopes de braços ficam explícitos nos PNGs.
    Retorna base, cels, referência e topologia para infer/render no mesmo processo.
    """
    OUT.mkdir(parents=True,exist_ok=True)
    RAW.mkdir(parents=True,exist_ok=True)
    source=Image.open(vfx.PARENT/"10-cast-local-sem-chama.png").convert("RGBA").resize((240,240),Image.Resampling.NEAREST)
    source.putalpha(source.getchannel("A").point(lambda value:255 if value>=128 else 0))
    base,layers=extract_rig(source)
    base.save(OUT/"corpo-sem-bracos-240.png")
    # Mantém seis cels editáveis com nomes de osso estáveis, sem mesclar braço e efeito.
    for name,layer in layers.items():
        layer.save(OUT/f"cel-{name}-240.png")
    points,groups,triangles=previous.make_rig()
    reference=Image.open(vfx.PARENT/"10-cast-local-sem-chama.png").convert("RGBA")
    white=Image.new("RGBA",reference.size,"white")
    white.alpha_composite(reference)
    white.convert("RGB").save(RAW/"reference-768.png")
    keys={"repouso":0,"carga":7,"descarga":12}
    # Os três desenhos têm envelopes próprios; cabeça fora da máscara conserva rosto/cabelo da referência.
    for name,frame in keys.items():
        body,joints=render_body(base,layers,motion("conjuracao",frame),points,groups,triangles)
        body.save(OUT/f"guia-{name}-240.png")
        guide=Image.new("RGBA",(240,240),"white")
        guide.alpha_composite(body)
        guide.resize((768,768),Image.Resampling.NEAREST).convert("RGB").save(RAW/f"guide-{name}-768.png")
        mask=Image.new("L",(240,240),0)
        draw=ImageDraw.Draw(mask)
        draw.rectangle((97,95,148,151),fill=255)
        # Cada cadeia reserva mão e braço novos e remove a silhueta da pose anterior na mesma máscara.
        for side in BIND:
            # Reserva a silhueta anterior e a nova na mesma imagem para apagar o braço antigo e desenhar o novo.
            for chain in (BIND[side],joints[side]):
                draw.line([tuple(point) for point in chain],fill=255,width=17)
                # Expande as quatro juntas por raio fixo para cobrir também as extremidades dos cels.
                for point in chain:
                    x,y=point
                    draw.ellipse((x-9,y-9,x+9,y+9),fill=255)
        mask=mask.filter(ImageFilter.MaxFilter(9))
        # Trava a cabeça inteira em coordenadas da fonte; braços podem cruzar o torso e a roupa, sem repintar o rosto.
        ImageDraw.Draw(mask).rectangle((93,0,176,96),fill=0)
        mask.resize((768,768),Image.Resampling.NEAREST).save(RAW/f"mask-{name}-768.png")
        skeleton=[(400,252),(400,315),*[(0,0)]*6,(340,480),(265,570),(205,710),(430,480),(500,595),(580,710),(385,249),(420,250),(330,245),(480,247)]
        # Converte as juntas do rig para pixels no mapa OpenPose 768² por fator 3,2.
        skeleton[2:5]=[tuple(np.rint(point*3.2).astype(int)) for point in joints["far"][:3]]
        skeleton[5:8]=[tuple(np.rint(point*3.2).astype(int)) for point in joints["near"][:3]]
        pose_tools.RAW=RAW
        pose_tools.draw_pose(name,skeleton)
        # Serializa os dois conjuntos de juntas com nomes estáveis para cada estudo.
        (RAW/f"joints-{name}.json").write_text(json.dumps({side:value.tolist() for side,value in joints.items()},indent=2),encoding="utf-8")
    return base,layers,source,points,groups,triangles


def infer(names):
    """Recebe `names` (lista de repouso/carga/descarga) e executa inpaint
    local 768², um trabalho por vez. Salva grafos/recibos/históricos imutáveis;
    não cancela filas externas e preserva execução em caso de timeout.
    """
    api.BASE="http://127.0.0.1:8189"
    api.OUTPUT=RAW
    reference=upload_image(RAW/"reference-768.png","tokibi-gesture-v2-reference.png")
    prompts={"repouso":"both arms relaxed down beside the torso, bent elbows, hands near the hips",
        "carga":"both elbows bent, both hands held close together in front of the chest, palms facing each other, gathering magic",
        "descarga":"dynamic spell casting, both arms reaching forward toward the left, one open palm extended far forward, other hand supporting the cast"}
    # Somente as poses nomeadas são enviadas; recibos existentes permitem retomar sem gerar novamente.
    for name in names:
        graph=json.loads((vfx.PARENT/"cast-local-protegido.api.json").read_text(encoding="utf-8"))
        uploads={}
        # Cada imagem enviada recebe snapshot por hash antes da submissão, impedindo perda da guia usada no ensaio.
        for category in ("guide","mask","pose"):
            path=RAW/(f"pose-{name}.png" if category=="pose" else f"{category}-{name}-768.png")
            digest=hashlib.sha256(path.read_bytes()).hexdigest()[:12]
            snapshot=RAW/"inputs"/f"{name}-{category}-{digest}.png"
            snapshot.parent.mkdir(exist_ok=True)
            snapshot.write_bytes(path.read_bytes())
            uploads[category]=upload_image(snapshot,f"tokibi-v2-{name}-{category}-{digest}.png")
        graph["21"]["inputs"]["image"]=reference
        graph["32"]["inputs"]["image"]=uploads["guide"]
        graph["26"]["inputs"]["image"]=uploads["mask"]
        graph["23"]["inputs"]["image"]=uploads["pose"]
        graph["6"]["inputs"]["text"]="1boy, male focus, Brazilian forest spirit, copper-red hair, green fern-leaf mantle, green leaf tunic, golden wrist armlets, bare arms, "+prompts[name]+", empty hands, simple solid white background, clean studio isolation, detailed pixel art, crisp outlines, rich shading, masterpiece, best quality"
        graph["7"]["inputs"]["text"]="extra arms, extra hands, detached arm, fused fingers, blue clothes, gloves, armor, weapon, staff, flame, fire, worst quality, low quality, text, watermark"
        graph["3"]["inputs"].update(seed=240321,steps=24,cfg=4.5,denoise=0.32)
        graph["22"]["inputs"]["weight"]=0.18
        graph["25"]["inputs"]["strength"]=0.9
        # O grafo anterior tinha uma base protegida adicional; esta rodada compõe sobre a referência atual explícita.
        graph["30"]["inputs"]["destination"]=["21",0]
        identity=hashlib.sha256(json.dumps(uploads,sort_keys=True).encode()).hexdigest()[:8]
        job=f"gesto-v2-{name}-d32-{identity}"
        graph["9"]["inputs"]["filename_prefix"]="tokibi_gestures_v2/"+job
        graph["31"]["inputs"]["filename_prefix"]="tokibi_gestures_v2/raw-"+job
        api.write_json(RAW/f"{job}.api.json",graph)
        api.run([job])


def effect_scene(background, body, joints, state, frame, cycle):
    """Recebe fundo RGB 640×360, corpo RGBA 240², `joints` dos braços,
    `state` de pose, `frame` 0..23 e `cycle` ('ritual'/'conjuracao'). Retorna
    cena RGB com carga entre mãos e descarga direcional; não modifica entradas.
    Partículas e rastros têm alfa binário e são desenhados no grid nativo.
    """
    far=joints["far"][3]+ORIGIN
    near=joints["near"][3]+ORIGIN
    charging=3<=frame<=9
    anchor=(far+near)/2+np.array([0,-4]) if charging else far+np.array([0,-8])
    energy=state["energy"]
    scene=vfx.add_light(background,tuple(anchor),min(1.3,energy),protect_face=False).convert("RGBA")
    draw=ImageDraw.Draw(scene)
    draw.ellipse((245,339,272,345),fill="#07151A")
    draw.ellipse((372,339,395,345),fill="#07151A")
    phase=2*math.pi*frame/24
    if cycle=="conjuracao" and 10<=frame<=18:
        progress=(frame-10)/8
        center=far+np.array([-150*progress,-26*progress-8])
        radius=round(10+10*math.sin(math.pi*progress))
        tail=35+round(24*math.sin(math.pi*progress))
        x,y=center
        # Três massas irregulares formam o cometa; o núcleo avança e a cauda permanece atrás.
        # Cinco massas da rampa mantêm o núcleo mais claro que a cauda externa.
        for index,(color,scale) in enumerate(zip(vfx.RAMP[1:],[1,0.78,0.55,0.34,0.19])):
            r=max(2,round(radius*scale))
            reach=tail*(1-index*0.14)
            points=[(x-r,y),(x-r*.5,y-r),(x+r*.5,y-r*.8),(x+reach,y-5),
                    (x+reach*.65,y+3),(x+reach*.9,y+9),(x+r,y+r*.6),(x,y+r)]
            draw.polygon(vfx.curve(points,True),fill=color)
        if progress<0.8:
            points=vfx.curve([tuple(far),(far[0]-25,far[1]-13),(center[0]+10,center[1]+4)])
            draw.line(points,fill=vfx.RAMP[1],width=7)
            draw.line(points,fill=vfx.RAMP[3],width=3)
        # A descarga deixa fragmentos no percurso; eles desaparecem antes da recuperação da pose.
        # Percorre sete fragmentos da trilha até a recuperação do gesto.
        for particle in range(7):
            t=(progress+particle/7)%1
            px=center[0]+20+tail*t
            py=center[1]+(10+8*t)*math.sin(phase+particle*2)
            draw.rectangle((round(px),round(py),round(px)+1,round(py)+1),fill=vfx.RAMP[2+particle%3])
    elif not charging:
        fire,ribbons=vfx.flame_frame(frame)
        scale=0.38+energy*0.5
        size=(round(96*scale),round(128*scale))
        location=tuple(np.rint(anchor-np.array([48,112])*scale).astype(int))
        scene.alpha_composite(ribbons.resize(size,Image.Resampling.NEAREST),location)
        scene.alpha_composite(fire.resize(size,Image.Resampling.NEAREST),location)
        draw=ImageDraw.Draw(scene)
    scene.alpha_composite(body,tuple(ORIGIN))
    if charging:
        draw=ImageDraw.Draw(scene)
        x,y=anchor
        radius=round(8+energy*7)
        # A carga fica entre as mãos e abaixo do rosto, em primeiro plano; não forma uma chama vertical sobre o cabelo.
        # Recolhe cada faixa da rampa ao centro do pulso em uma sequência finita.
        for index,color in enumerate(vfx.RAMP[1:]):
            r=max(2,round(radius*(1-index*0.19)))
            # Dezoito pontos nativos criam uma borda viva sem antialiasing.
            points=[(x+math.cos(a)*r*(1+0.13*math.sin(3*a+phase)),y+math.sin(a)*r) for a in np.linspace(0,2*math.pi,19)[:-1]]
            draw.polygon(points,fill=color)
        # As duas mãos alimentam o mesmo centro com filamentos curtos, sem cobrir a expressão.
        for hand in (far,near):
            path=vfx.curve([tuple(hand),(hand[0]+3*math.sin(phase),anchor[1]+7),tuple(anchor)])
            draw.line(path,fill=vfx.RAMP[1],width=3)
            draw.line(path,fill=vfx.RAMP[3],width=1)
    return scene.convert("RGB")


def render():
    """Sem parâmetros, produz dois ciclos de 24 quadros com ambos os braços
    livres, corpo sem VFX, cenas e folhas RGBA. Confirma chão, fonte, alcance,
    continuidade e GIFs reais; persiste evidências sem exportar ao aplicativo.
    """
    source_path=vfx.PARENT/"10-cast-local-sem-chama.png"
    original=source_path.read_bytes()
    base,layers,source,points,groups,triangles=prepare()
    reference_palette=source.convert("RGB").quantize(colors=128,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE)
    # Só a roupa verde no torso recebe textura de um ensaio confirmado; mãos/cabeça e bordas não são substituídas.
    candidates=sorted(RAW.glob("gesto-v2-repouso-d32-*_9_0.png"))
    adopted=None
    if candidates:
        candidate=Image.open(candidates[-1]).convert("RGB").resize((240,240),Image.Resampling.NEAREST)
        rgb=np.array(candidate)
        yy,xx=np.mgrid[:240,:240]
        selection=(xx>=105)&(xx<=137)&(yy>=101)&(yy<=146)&(rgb[:,:,1]>rgb[:,:,0]*1.15)&(rgb[:,:,1]>rgb[:,:,2]*1.02)&(np.array(base)[:,:,3]>0)
        patch=candidate.quantize(palette=reference_palette,dither=Image.Dither.NONE).convert("RGBA")
        base=Image.composite(patch,base,Image.fromarray(np.where(selection,255,0).astype(np.uint8)))
        adopted=candidates[-1].name
        base.save(OUT/"corpo-sem-bracos-refinado-240.png")
    background=Image.open(ROOT/"target/comfyui-calibration-20261128/mata_lora_16_9_0.png").convert("RGB").resize((640,360),Image.Resampling.BOX)
    reports={}
    # Os dois ciclos usam o mesmo rig; gesto, distribuição de tempo e resposta do efeito têm roteiros distintos.
    for cycle in ("ritual","conjuracao"):
        bodies,closeups,scenes,joint_frames=[],[],[],[]
        # Guarda 24 cels com canvas e pés fixos; o efeito é composto depois e não participa da prova de movimento corporal.
        for frame in range(24):
            state=motion(cycle,frame)
            body,joints=render_body(base,layers,state,points,groups,triangles)
            foot=np.array(body)[211:]
            reference_foot=np.array(source)[211:]
            # RGB sob alfa zero não aparece; compara alfa completo e todas as cores visíveis dos pés.
            assert np.array_equal(foot[:,:,3],reference_foot[:,:,3]),"Alfa dos pés deslizando"
            assert np.array_equal(foot[reference_foot[:,:,3]>0],reference_foot[reference_foot[:,:,3]>0]),"Pixels dos pés deslizando"
            bbox=body.getbbox()
            assert bbox[0]>0 and bbox[1]>0 and bbox[2]<240 and bbox[3]<240,"Corpo cortado"
            bodies.append(body)
            isolated=Image.new("RGBA",body.size,"#0B0E11")
            isolated.alpha_composite(body)
            closeups.append(isolated.convert("RGB").resize((480,480),Image.Resampling.NEAREST))
            scenes.append(effect_scene(background,body,joints,state,frame,cycle))
            joint_frames.append({side:chain.tolist() for side,chain in joints.items()})
            # Comprimentos constantes separam gesto amplo de alongamento da imagem ou de borracha nos braços.
            for side in BIND:
                assert np.allclose(np.linalg.norm(np.diff(joints[side][:3],axis=0),axis=1),np.linalg.norm(np.diff(BIND[side][:3],axis=0),axis=1))
        closed,joints=render_body(base,layers,motion(cycle,24),points,groups,triangles)
        assert np.array_equal(np.array(closed),np.array(bodies[0])),"Pose não fecha"
        sheet=Image.new("RGBA",(240,5760),(0,0,0,0))
        # Preserva uma célula completa por quadro; a leitura termina no último cel sem recortar a figura.
        for frame,body in enumerate(bodies):
            sheet.alpha_composite(body,(0,240*frame))
        sheet.save(OUT/f"{cycle}-corpo-sheet-24q.png")
        durations=([140]*4+[110]*4+[90]*5+[120]*6+[140]*5 if cycle=="ritual" else
            [180,100,90,100,120,140,120,90,60,50,50,60,150,100,90,80,90,120,140,150,150,160,160,180])
        body_report=previous.save_gif(closeups,OUT/f"{cycle}-corpo.gif",durations)
        atlas=Image.new("RGB",(480*4,480))
        # A paleta protege o personagem nos quatro atos, preservando o ruivo mesmo sobre a Mata detalhada.
        for column,index in enumerate((0,7,12,19)):
            atlas.paste(closeups[index],(480*column,0))
        palette=atlas.quantize(colors=128,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).getpalette()[:384]
        palette+=background.quantize(colors=122,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).getpalette()[:366]
        palette += [channel for color in vfx.RAMP for channel in bytes.fromhex(color[1:])]
        scene_report=previous.save_gif(scenes,OUT/f"{cycle}-cena.gif",durations,palette)
        assert body_report["unique_frames"]==24 and scene_report["unique_frames"]==24
        scenes[12].save(OUT/f"{cycle}-cena-640x360.png")
        qhd=scenes[12].resize((2560,1440),Image.Resampling.NEAREST)
        qhd.save(OUT/f"{cycle}-cena-qhd.png")
        strip=Image.new("RGB",(1440,270),"#0B0E11")
        draw=ImageDraw.Draw(strip)
        font=ImageFont.truetype("C:/Windows/Fonts/consola.ttf",13)
        # Seis instantes mostram braços baixos, aproximação, carga, descarga e recuperação sem esconder o corpo com VFX.
        for column,index in enumerate((0,4,7,12,16,21)):
            strip.paste(closeups[index].resize((240,240),Image.Resampling.NEAREST),(column*240,0))
            draw.text((column*240+12,247),f"{cycle} / Q{index:02d}",font=font,fill="#D4AF37")
        strip.save(OUT/f"{cycle}-poses-chave.png")
        scene_strip=Image.new("RGB",(1280,720))
        # Os quatro atos são comparados na cena sem alterar câmera ou escala de quadro para quadro.
        for cell,index in enumerate((0,7,12,19)):
            scene_strip.paste(scenes[index],((cell%2)*640,(cell//2)*360))
        scene_strip.save(OUT/f"{cycle}-cena-quatro-atos.png")
        if cycle=="conjuracao":
            old_sheet=Image.open(previous.OUT/"conjuracao-corpo-sheet-24q.png").convert("RGBA")
            comparison_frames=[]
            # Sincroniza os índices para revelar a diferença de amplitude; o timing da comparação é o da nova conjuração.
            for frame in range(24):
                comparison=Image.new("RGB",(960,520),"#0B0E11")
                old=Image.new("RGBA",(240,240),"#0B0E11")
                old.alpha_composite(old_sheet.crop((0,frame*240,240,(frame+1)*240)))
                comparison.paste(old.convert("RGB").resize((480,480),Image.Resampling.NEAREST),(0,0))
                comparison.paste(closeups[frame],(480,0))
                caption=ImageDraw.Draw(comparison)
                caption.text((16,490),"Anterior: gesto restrito",fill="#D4AF37",font=font)
                caption.text((496,490),"V2: dois braços livres",fill="#A3FF7A",font=font)
                comparison_frames.append(comparison)
            previous.save_gif(comparison_frames,OUT/"comparacao-movimento.gif",durations)
            comparison_frames[12].save(OUT/"comparacao-movimento.png")
        ranges={}
        # Mede os dois punhos para impedir que uma revisão de braços livres volte ao pequeno balanço anterior.
        for side in BIND:
            positions=np.array([frame[side][3] for frame in joint_frames])
            ranges[side]=np.ptp(positions,axis=0).tolist()
            assert max(ranges[side])>30,"Gesto pequeno demais"
        assert set(np.unique(np.array(sheet)[:,:,3])).issubset({0,255})
        assert np.array_equal(np.array(qhd),np.repeat(np.repeat(np.array(scenes[12]),4,0),4,1))
        reports[cycle]={"body":body_report,"scene":scene_report,"hand_range_xy":ranges,
            "feet_fixed":True,"bone_lengths_constant":True,"closed_pose_exact":True,"binary_alpha":True,"qhd_exact_4x":True,"joints":joint_frames,"durations":durations}
    assert source_path.read_bytes()==original
    report={"source_sha256":hashlib.sha256(original).hexdigest(),"source_unchanged":True,"torso_patch_source":adopted,"gif_write_mode":"temporary_verify_close_atomic_replace","previous_io_errno":22,"previous_io_cause":"unconfirmed","cycles":reports}
    (RAW/"animation-verification.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
    print(json.dumps({cycle:{"body":value["body"],"hands":value["hand_range_xy"]} for cycle,value in reports.items()}))


def verify_keyframes():
    """Sem parâmetros, confere históricos locais e máscara imutável dos três
    ensaios d32. Registra fonte protegida e sucesso em JSON; não executa rede,
    não aprova artisticamente as poses e não modifica seus PNGs.
    """
    reference=np.array(Image.open(RAW/"reference-768.png").convert("RGB"))
    reports=[]
    # Reabre somente os grafos d32 que têm resultado confirmado e máscara preservada por hash.
    for path in sorted(RAW.glob("gesto-v2-*-d32-*.api.json")):
        graph=json.loads(path.read_text(encoding="utf-8"))
        job=path.name.removesuffix(".api.json")
        name=job.split("-")[2]
        digest=graph["26"]["inputs"]["image"].rsplit("-",1)[1].removesuffix(".png")
        mask=np.array(Image.open(RAW/"inputs"/f"{name}-mask-{digest}.png").convert("L"))
        result=np.array(Image.open(RAW/f"{job}_9_0.png").convert("RGB"))
        history=json.loads((RAW/f"{job}.history.json").read_text(encoding="utf-8"))
        assert history["status"]["status_str"]=="success"
        assert np.array_equal(result[mask==0],reference[mask==0])
        reports.append({"job":job,"success":True,"outside_mask_exact":True,"denoise":graph["3"]["inputs"]["denoise"]})
    (RAW/"keyframes-verification.json").write_text(json.dumps({"confirmed":len(reports),"studies":reports},indent=2),encoding="utf-8")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--infer",nargs="+",choices=["repouso","carga","descarga"])
    parser.add_argument("--render",action="store_true")
    parser.add_argument("--verify-keyframes",action="store_true")
    args=parser.parse_args()
    prepare()
    if args.infer:
        infer(args.infer)
    if args.render:
        render()
    if args.verify_keyframes:
        verify_keyframes()
