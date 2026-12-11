"""Articula o recorte do Curupira em vigília e conjuração, com pés fixos."""

import hashlib
import json
import math
import sys
import uuid
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.spatial import Delaunay

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_curupira_vfx as vfx

ROOT = Path(__file__).resolve().parents[2]
OUT = vfx.PARENT.parent / "animacao-corporal"
EVIDENCE = ROOT / "target/comfyui-curupira-body-20261128"
ORIGIN = np.array([200,118])


def rotate(point, pivot, degrees):
    """Recebe `point` e `pivot` (entrada pares x/y em px) e `degrees` (entrada
    ângulo horário em graus na tela). Retorna novo vetor; não altera entradas.
    Os vetores não podem ser nulos e só são usados durante esta chamada.
    """
    angle = math.radians(degrees)
    matrix = np.array([[math.cos(angle),-math.sin(angle)],[math.sin(angle),math.cos(angle)]])
    return np.asarray(pivot)+matrix@(np.asarray(point)-pivot)


def make_rig():
    """Sem parâmetros, define controles nomeados e triângulos do corpo 240².
    Retorna coordenadas, grupos e índices de triângulos; não modifica arquivos.
    Delaunay usa somente marcos manuais da vista atual, sem inferir anatomia.
    """
    groups = {
        "fixed": [(0,0),(120,0),(239,0),(239,120),(239,239),(120,239),(0,239),(0,120),
                  (48,226),(54,217),(61,210),(68,209),(64,224),(58,229),
                  (176,209),(184,214),(190,225),(186,229),(176,225),(173,215)],
        "leg": [(60,197),(63,186),(72,182),(76,190),(78,169),(92,151),
                (159,181),(171,181),(165,194),(172,206),(143,158),(137,169)],
        "leaf": [(53,171),(57,191),(76,154),(85,139),(99,161),(111,177),
                 (121,193),(139,188),(156,169),(177,186)],
        "torso": [(102,134),(112,139),(127,140),(140,144),(122,155),(109,170),
                  (100,123),(111,116),(124,109),(137,94),(146,94),(146,115),
                  (104,102),(92,96),(98,87)],
        "cape": [(153,87),(162,81),(174,79),(162,94),(170,109),(159,124),(144,133)],
        "head": [(97,75),(145,73),(155,75),(149,81),(141,92),(133,97),(121,98),
                 (110,94),(104,86),(94,76),(114,83),(126,83),(136,83),(128,91),(119,91)],
        "hair": [(101,65),(108,54),(119,47),(127,50),(136,56),(145,64),(123,66)],
        "upper_far": [(98,105),(97,114),(84,112),(86,118)],
        "lower_far": [(81,105),(79,118),(74,114),(65,98),(64,105),(69,107),
                      (48,95),(52,90),(54,96),(59,96),(61,99),(58,102),(50,99)],
        "upper_near": [(140,99),(145,103),(139,116),(129,126),(124,121)],
        "lower_near": [(122,131),(119,137),(108,132),(99,138),(103,145),(114,146),(125,140)],
    }
    points, names = [], []
    # Cada marco pertence a uma responsabilidade de movimento; a lista finita define a topologia persistida.
    for name, controls in groups.items():
        points.extend(controls)
        names.extend([name]*len(controls))
    points = np.array(points,dtype=float)
    assert len({tuple(point) for point in points})==len(points)
    return points,names,Delaunay(points).simplices


def pose_parameters(name, frame):
    """Recebe `name` (entrada 'vigilia' ou 'conjuracao') e `frame` (0..23).
    Retorna parâmetros de pose em graus/pixels e intensidade relativa do fogo;
    a chave virtual 24 coincide com 0 para fechar o ciclo. Não acessa arquivos.
    """
    phase=2*math.pi*frame/24
    if name=="vigilia":
        return {"lean":0.7*math.sin(phase),"dy":1.2*math.sin(phase),"dx":0.5*math.sin(phase),
                "far":2*math.sin(phase-0.3),"fore":2*math.sin(phase-0.65),
                "near":1.4*math.sin(phase-0.4),"head":0.4*math.sin(phase-0.7),
                "lag":math.sin(phase-0.6),"energy":0.78+0.06*math.sin(phase),"phase":phase}
    keys=np.array([0,4,7,10,12,15,18,21,24],dtype=float)
    values=np.array([[0,0,0,0,0,0,0,0.76],[3,2,1,-7,-6,-3,1,0.7],
                     [1,1,0,0,4,2,0,0.92],[-3,0,-1,8,10,7,-1,1.14],
                     [-4,-1,-1,10,12,9,-1,1.2],[-2,0,-1,5,8,5,-0.5,1.04],
                     [0,1,0,0,3,1,0.5,0.88],[0,0,0,0,0,0,0,0.76],[0,0,0,0,0,0,0,0.76]])
    segment=min(int(np.searchsorted(keys,frame,side="right")-1),len(keys)-2)
    t=(frame-keys[segment])/(keys[segment+1]-keys[segment])
    eased=t*t*(3-2*t)
    row=values[segment]*(1-eased)+values[segment+1]*eased
    result=dict(zip(("lean","dy","dx","far","fore","near","head","energy"),row.tolist()))
    result.update(lag=1.5*math.sin(phase-0.7),phase=phase)
    return result


def move_point(point, group, pose):
    """Transforma `point` (entrada x/y em px) conforme `group` (nome do osso)
    e `pose` (entrada parâmetros de graus/px). Retorna posição contínua nova;
    pés ficam fixos e a palma usa a mesma cadeia do antebraço. Sem mutação.
    """
    point=np.asarray(point,dtype=float)
    hip=np.array([120,145])
    shift=np.array([pose["dx"],pose["dy"]])
    # p é um ponto temporário de entrada em pixels; a função local devolve a posição no torso sem modificá-lo.
    torso=lambda p: rotate(p,hip,pose["lean"])+shift
    if group=="fixed":
        return point.copy()
    if group in ("upper_far","lower_far","upper_near","lower_near"):
        far=group.endswith("far")
        shoulder=np.array([104,102] if far else [140,99])
        elbow=np.array([84,112] if far else [129,126])
        upper=pose["far"] if far else pose["near"]
        if group.startswith("upper"):
            return rotate(point,shoulder,pose["lean"]+upper)+torso(shoulder)-shoulder
        mapped_elbow=rotate(elbow,shoulder,pose["lean"]+upper)+torso(shoulder)-shoulder
        lower=pose["fore"] if far else pose["near"]*0.7
        return rotate(point,elbow,pose["lean"]+upper+lower)+mapped_elbow-elbow
    if group in ("head","hair"):
        neck=np.array([123,97])
        moved=rotate(point,neck,pose["lean"]+pose["head"])+torso(neck)-neck
        moved[1]+=pose["lag"]*0.35
        if group=="hair":
            moved[0]+=0.7*math.sin(pose["phase"]-0.9)
        return moved
    if group=="leg":
        weight=max(0,min(1,(209-point[1])/58))
        return point+(torso(point)-point)*weight
    moved=torso(point)
    if group in ("leaf","cape"):
        if group=="leaf":
            weight=max(0,min(1,(209-point[1])/58))
            moved=point+(moved-point)*weight
        moved+=np.array([1.5*math.sin(pose["phase"]-0.7+point[1]/65),pose["lag"]*0.5])
    return moved


def warp_body(source, points, destination, triangles):
    """Recebe `source` (RGBA 240²), `points`/`destination` (marcos de entrada
    e saída em px) e `triangles` (índices da malha). Retorna RGBA amostrado por
    vizinho mais próximo, sem blur. Rejeita triângulos invertidos para evitar
    sobreposição de anatomia; entradas permanecem intactas durante a chamada.
    """
    pixels=np.array(source)
    result=np.zeros_like(pixels)
    # Rasteriza cada triângulo compartilhando vértices; a coleção fixa encerra a varredura.
    for indices in triangles:
        src=points[indices]
        dst=destination[indices]
        source_matrix=np.column_stack((src[1]-src[0],src[2]-src[0]))
        matrix=np.column_stack((dst[1]-dst[0],dst[2]-dst[0]))
        assert np.linalg.det(matrix)*np.linalg.det(source_matrix)>0,f"Triângulo invertido: {indices.tolist()}, fonte={src.tolist()}, destino={dst.tolist()}"
        low=np.maximum(np.floor(dst.min(axis=0)).astype(int),0)
        high=np.minimum(np.ceil(dst.max(axis=0)).astype(int),239)
        yy,xx=np.mgrid[low[1]:high[1]+1,low[0]:high[0]+1]
        coords=np.stack((xx,yy),axis=-1)
        weights=(coords-dst[0])@np.linalg.inv(matrix).T
        inside=(weights[:,:,0]>=-1e-7)&(weights[:,:,1]>=-1e-7)&(weights.sum(axis=2)<=1+1e-7)
        origin=np.rint(src[0]+weights@source_matrix.T).astype(int)
        origin=np.clip(origin,0,239)
        result[yy[inside],xx[inside]]=pixels[origin[:,:,1][inside],origin[:,:,0][inside]]
    return Image.fromarray(result)


def separate_near_arm(source):
    """Recebe `source` RGBA 240² somente para leitura. Retorna torso reparado
    e dois recortes sobrepostos do braço próximo. A região antes ocluída recebe
    roupa verde desenhada localmente, não é tratada como anatomia recuperada.
    A união do braço conserva os pixels visíveis da referência na pose inicial.
    """
    mask=Image.new("L",source.size,0)
    ImageDraw.Draw(mask).polygon([(135,94),(146,95),(147,104),(141,116),(138,128),
        (130,137),(125,146),(114,148),(103,145),(98,141),(100,134),(111,130),
        (120,130),(124,123),(127,111),(129,101)],fill=255)
    selection=np.minimum(np.array(mask),np.array(source.getchannel("A")))
    repair=Image.new("RGBA",source.size,"#126B62")
    draw=ImageDraw.Draw(repair)
    draw.polygon([(127,98),(134,100),(130,122),(120,138),(111,146),(100,143),(111,132),(120,121)],fill="#14534E")
    draw.polygon([(136,102),(140,105),(131,126),(124,134),(127,119)],fill="#259576")
    draw.line([(106,140),(117,140),(125,130)],fill="#32AA7D",width=2)
    base=Image.composite(repair,source,Image.fromarray(selection))
    upper=np.array(source).copy()
    lower=upper.copy()
    upper[:,:,3]=np.where(np.indices(selection.shape)[0]<=129,selection,0)
    lower[:,:,3]=np.where(np.indices(selection.shape)[0]>=123,selection,0)
    return base,Image.fromarray(upper),Image.fromarray(lower)


def articulate_near_arm(body, upper, lower, pose):
    """Recebe `body` RGBA deformado, recortes `upper`/`lower` RGBA e `pose`
    de entrada. Retorna cópia com braço próximo articulado em dois ossos por
    rotação NEAREST e deslocamento inteiro. Sobreposição de 6 px protege o
    cotovelo; nenhum argumento é modificado ou retido após esta chamada.
    """
    result=body.copy()
    shoulder=np.array([140,99])
    elbow=np.array([129,126])
    mapped_shoulder=move_point(shoulder,"torso",pose)
    angle=pose["lean"]+pose["near"]
    mapped_elbow=rotate(elbow,shoulder,angle)+mapped_shoulder-shoulder
    # Desenha os dois segmentos em ordem de profundidade, com os mesmos pivôs da cadeia corporal.
    for layer,pivot,mapped,degrees in ((upper,shoulder,mapped_shoulder,angle),
            (lower,elbow,mapped_elbow,angle+pose["near"]*0.7)):
        rotated=layer.rotate(-degrees,Image.Resampling.NEAREST,center=tuple(pivot))
        offset=tuple(np.rint(mapped-pivot).astype(int))
        result.alpha_composite(rotated,offset)
    return result


def compose_scene(background, body, palm, frame, energy):
    """Recebe fundo RGB 640×360, `body` RGBA 240², `palm` x/y local em px,
    `frame` 0..23 e `energy` 0.5..1.3. Retorna cena RGB; fogo acompanha a mão,
    fica atrás da figura e não exige nova geração ComfyUI. Entradas só lidas.
    """
    anchor=np.rint(palm+ORIGIN).astype(int)
    scene=vfx.add_light(background,tuple(anchor),energy,protect_face=False).convert("RGBA")
    draw=ImageDraw.Draw(scene)
    draw.ellipse((245,339,272,345),fill="#07151A")
    draw.ellipse((372,339,395,345),fill="#07151A")
    fire,ribbons=vfx.flame_frame(frame)
    scale=0.84+(energy-0.7)*0.46
    size=(round(96*scale),round(128*scale))
    origin=(int(anchor[0]-round(48*scale)),int(anchor[1]-round(112*scale)))
    scene.alpha_composite(ribbons.resize(size,Image.Resampling.NEAREST),origin)
    scene.alpha_composite(fire.resize(size,Image.Resampling.NEAREST),origin)
    scene.alpha_composite(body,tuple(ORIGIN))
    draw=ImageDraw.Draw(scene)
    # Brasas nascem junto à palma móvel; o intervalo visível elimina salto no reaparecimento.
    for particle in range(8):
        t=(frame/24+particle/8)%1
        if 0.05<t<0.94:
            x=round(anchor[0]+18*math.sin(2*math.pi*t+particle)-5*t)
            y=round(anchor[1]-10-t*115*scale)
            draw.line([(x,y+2),(x+1,y)],fill=vfx.RAMP[3 if t>0.5 else 4],width=1)
    return scene.convert("RGB")


def save_gif(frames, destination, durations, protected_palette=None):
    """Recebe `frames` RGB de mesmo tamanho, `destination` Path de saída e
    `durations` em ms múltiplos de 10 e `protected_palette` (entrada opcional,
    lista de 768 canais RGB de 8 bits). Retorna metadados após reabrir o GIF;
    uma paleta comum evita cintilação cromática. Salva/verifica em target e
    promove por troca atômica após fechar o decoder. Falhas propagam e mantêm
    a saída anterior; um temporário diagnóstico pode permanecer em target.
    """
    atlas=Image.new("RGB",(frames[0].width*4,frames[0].height))
    # Amostra os quatro atos na mesma paleta para conservar cores também no ápice.
    for column,index in enumerate((0,6,12,18)):
        atlas.paste(frames[index],(column*frames[0].width,0))
    palette=atlas.quantize(colors=256,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE)
    if protected_palette is not None:
        palette.putpalette(protected_palette)
    indexed=[frame.quantize(palette=palette,dither=Image.Dither.NONE) for frame in frames]
    temporary=ROOT/"target/comfyui-gif-write"/(uuid.uuid4().hex+".gif")
    temporary.parent.mkdir(parents=True,exist_ok=True)
    indexed[0].save(temporary,save_all=True,append_images=indexed[1:],duration=durations,loop=0,optimize=False,disposal=2)
    hashes=[]
    actual_durations=[]
    with Image.open(temporary) as decoded:
        # Confere o GIF salvo até o último quadro e fecha o arquivo antes de publicar a saída final.
        for index in range(decoded.n_frames):
            decoded.seek(index)
            hashes.append(hashlib.sha256(decoded.convert("RGB").tobytes()).hexdigest())
            actual_durations.append(decoded.info["duration"])
        assert decoded.n_frames==24 and actual_durations==durations and decoded.info["loop"]==0
        count=decoded.n_frames
    temporary.replace(destination)
    return {"frames":count,"unique_frames":len(set(hashes)),"duration_ms":sum(actual_durations),"loop":0}


def build():
    """Sem parâmetros, produz duas cenas e folhas corporais de 24 quadros.
    Persiste previews/evidências locais, confirma pés fixos e fonte intacta;
    não usa rede, GPU, runtime do aplicativo nem altera referência anterior.
    """
    OUT.mkdir(parents=True,exist_ok=True)
    EVIDENCE.mkdir(parents=True,exist_ok=True)
    source_path=vfx.PARENT/"10-cast-local-sem-chama.png"
    source_bytes=source_path.read_bytes()
    source=Image.open(source_path).convert("RGBA").resize((240,240),Image.Resampling.NEAREST)
    source.putalpha(source.getchannel("A").point(lambda value:255 if value>=128 else 0))
    source.save(OUT/"referencia-corporal-240.png")
    base,upper,lower=separate_near_arm(source)
    base.save(OUT/"torso-reparo-240.png")
    upper.save(OUT/"braco-proximo-superior-240.png")
    lower.save(OUT/"braco-proximo-inferior-240.png")
    recomposed=articulate_near_arm(base,upper,lower,pose_parameters("conjuracao",0))
    assert np.array_equal(np.array(recomposed),np.array(source)),"Recomposição neutra diferente da referência"
    background=Image.open(ROOT/"target/comfyui-calibration-20261128/mata_lora_16_9_0.png").convert("RGB").resize((640,360),Image.Resampling.BOX)
    points,groups,triangles=make_rig()
    identity=np.array(warp_body(source,points,points,triangles))
    assert np.array_equal(identity,np.array(source))
    rig={"points":points.tolist(),"groups":groups,"triangles":triangles.tolist(),"source_size":[240,240]}
    (OUT/"rig-corporal.json").write_text(json.dumps(rig,indent=2),encoding="utf-8")
    rig_preview=Image.new("RGBA",source.size,"#0B0E11")
    rig_preview.alpha_composite(source)
    draw=ImageDraw.Draw(rig_preview)
    # A malha de inspeção exibe os triângulos finitos sobre a referência, sem alterar a fonte.
    for triangle in triangles:
        draw.line([tuple(points[index]) for index in [*triangle,triangle[0]]],fill="#007F73",width=1)
    rig_preview.resize((720,720),Image.Resampling.NEAREST).save(OUT/"rig-inspecao.png")
    reports={}
    # Cada ação mantém a mesma fonte e topologia; somente pose/timing/luz diferem entre os dois ciclos.
    for name in ("vigilia","conjuracao"):
        first_pose=pose_parameters(name,0)
        closed_pose=pose_parameters(name,24)
        assert all(np.allclose(move_point(point,group,first_pose),move_point(point,group,closed_pose)) for point,group in zip(points,groups))
        body_frames,scenes,poses=[],[],[]
        areas=[]
        palms=[]
        # Cria 24 poses articuladas e suas cenas, encerrando antes da chave virtual 24 igual à inicial.
        for frame in range(24):
            pose=pose_parameters(name,frame)
            destination=np.array([move_point(point,"torso" if group.endswith("near") else group,pose) for point,group in zip(points,groups)])
            body=warp_body(base,points,destination,triangles)
            body=articulate_near_arm(body,upper,lower,pose)
            bbox=body.getbbox()
            assert bbox[0]>0 and bbox[1]>0 and bbox[2]<240 and bbox[3]<240,"Corpo cortado no canvas"
            palm=move_point([58,96],"lower_far",pose)
            scene=compose_scene(background,body,palm,frame,pose["energy"])
            areas.append(int(np.count_nonzero(np.array(body)[:,:,3])))
            assert np.array_equal(np.array(body)[211:,:],np.array(source)[211:,:]),"Pés deslizando"
            body_frames.append(body)
            scenes.append(scene)
            poses.append(pose)
            palms.append(palm.tolist())
        sheet=Image.new("RGBA",(240,240*24),(0,0,0,0))
        close_frames=[]
        # Preserva um cel RGBA completo por quadro, sem recortar por bounding box ou mudar a âncora.
        for frame,body in enumerate(body_frames):
            sheet.alpha_composite(body,(0,frame*240))
            close=Image.new("RGBA",body.size,"#0B0E11")
            close.alpha_composite(body)
            close_frames.append(close.convert("RGB").resize((480,480),Image.Resampling.NEAREST))
        sheet.save(OUT/f"{name}-corpo-sheet-24q.png")
        durations=([140]*6+[120]*7+[130]*6+[150]*5 if name=="vigilia" else [140]*6+[70]*7+[100]*6+[150]*5)
        body_report=save_gif(close_frames,OUT/f"{name}-corpo.gif",durations)
        foreground_atlas=Image.new("RGB",(480*4,480))
        # Reserva metade das cores ao personagem; o fundo detalhado não pode apagar o cabelo no GIF.
        for cell,index in enumerate((0,6,12,18)):
            foreground_atlas.paste(close_frames[index],(cell*480,0))
        foreground_palette=foreground_atlas.quantize(colors=128,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).getpalette()[:128*3]
        background_palette=background.quantize(colors=122,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).getpalette()[:122*3]
        fire_palette=[channel for color in vfx.RAMP for channel in bytes.fromhex(color[1:])]
        protected_palette=foreground_palette+background_palette+fire_palette
        scene_report=save_gif(scenes,OUT/f"{name}-cena.gif",durations,protected_palette)
        scenes[0].save(OUT/f"{name}-cena-640x360.png")
        qhd=scenes[0].resize((2560,1440),Image.Resampling.NEAREST)
        qhd.save(OUT/f"{name}-cena-qhd.png")
        strip=Image.new("RGB",(960,270),"#0B0E11")
        label=ImageDraw.Draw(strip)
        font=ImageFont.truetype("C:/Windows/Fonts/consola.ttf",13)
        # As quatro poses-chave permitem comparar corpo/rosto/mãos sem depender da reprodução do GIF.
        for column,index in enumerate((0,4,12,18)):
            still=close_frames[index].resize((240,240),Image.Resampling.NEAREST)
            strip.paste(still,(column*240,0))
            label.text((column*240+12,247),f"{name} / quadro {index:02d}",fill="#D4AF37",font=font)
        strip.save(OUT/f"{name}-poses-chave.png")
        scene_strip=Image.new("RGB",(1280,720))
        # Registra quatro instantes da composição final na mesma escala lógica.
        for cell,index in enumerate((0,4,12,18)):
            scene_strip.paste(scenes[index],((cell%2)*640,(cell//2)*360))
        scene_strip.save(OUT/f"{name}-cena-quatro-atos.png")
        body_hashes={hashlib.sha256(body.tobytes()).hexdigest() for body in body_frames}
        assert len(body_hashes)>=12,"Corpo com variação insuficiente"
        assert 100*(max(areas)-min(areas))/np.mean(areas)<2.5,"Volume corporal instável"
        assert set(np.unique(np.array(sheet)[:,:,3])).issubset({0,255})
        assert np.array_equal(np.array(qhd),np.repeat(np.repeat(np.array(scenes[0]),4,0),4,1))
        visible=[np.array(frame) for frame in close_frames]
        wrap=np.mean(visible[-1]!=visible[0])
        distances=[float(np.mean(visible[index]!=visible[(index+1)%24])) for index in range(24)]
        reports[name]={"body":body_report,"scene":scene_report,"body_unique_rgba":len(body_hashes),"feet_fixed":True,"binary_alpha":True,"neutral_recomposition_exact":True,"virtual_key_24_matches_0":True,"body_area_min":min(areas),"body_area_max":max(areas),"area_variation_percent":100*(max(areas)-min(areas))/np.mean(areas),"palm_range_xy":np.ptp(np.array(palms),axis=0).tolist(),"palms":palms,"poses":poses,"loop_wrap_difference":float(wrap),"adjacent_difference_max":max(distances),"qhd_exact_4x":True}
    assert source_path.read_bytes()==source_bytes
    report={"source_sha256":hashlib.sha256(source_bytes).hexdigest(),"source_unchanged":True,"identity_warp_exact":True,"triangles":len(triangles),"controls":len(points),"cycles":reports}
    (EVIDENCE/"verification.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
    print(json.dumps({"source_unchanged":True,"cycles":{key:{"body":value["body"],"scene":value["scene"],"area_variation_percent":value["area_variation_percent"]} for key,value in reports.items()}}))


if __name__=="__main__":
    build()
