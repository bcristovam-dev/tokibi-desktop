"""Separa o efeito do Curupira e executa inpaint somente no braço/mão autorizado.

Mantém o recorte anterior imutável e verifica os pixels protegidos após compor.
Os resultados continuam em curadoria, fora dos ativos do aplicativo.
"""

import argparse
import colorsys
import hashlib
import json
import math
import re
import sys
from collections import deque
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calibrate_guardioes as api
import prepare_curupira_poses as poses
from run_curupira_pose import upload_image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "target/comfyui-calibration-20261128/curupira-reference-alpha.png"
RAW = ROOT / "target/comfyui-curupira-local-20261128"
OUT = ROOT / "previews-pixel-arts/tokibi-guardioes-brasil-arts/comfyui-calibracao/edicao-localizada"


def remove_effect_islands(body, effect):
    """Remove do `body` (entrada/saída RGBA) somente ilhas soltas na área
    superior esquerda do antigo efeito, transferindo-as para `effect` (entrada/
    saída RGBA). Mantém componentes ligados ao torso, inclusive orelhas e capa.
    Os objetos pertencem ao chamador; não salva arquivos nem retorna valor.
    """
    alpha = body.getchannel("A")
    connected = set()
    pending = deque([(450,450)])
    # A varredura de oito vizinhos termina ao esgotar o componente ligado ao torso; não redesenha seus pixels.
    while pending:
        x, y = pending.popleft()
        if (x,y) in connected or not 0 <= x < body.width or not 0 <= y < body.height or alpha.getpixel((x,y)) < 128:
            continue
        connected.add((x,y))
        for dx,dy in [(-1,-1),(0,-1),(1,-1),(-1,0),(1,0),(-1,1),(0,1),(1,1)]:
            pending.append((x+dx,y+dy))
    # Só a caixa onde havia faíscas é limpa; componentes externos a ela não são modificados.
    for y in range(351):
        for x in range(381):
            if alpha.getpixel((x,y)) and (x,y) not in connected:
                effect.putpixel((x,y), body.getpixel((x,y)))
                body.putpixel((x,y),(0,0,0,0))


def prepare_layers():
    """Sem parâmetros, separa a referência 896² em corpo, efeito e cabo legado.
    Gera RGB/máscaras de trabalho 768² sem alterar SOURCE. Retorna as camadas;
    regiões antes ocluídas pelo cabo ficam explícitas e serão reparadas no inpaint.
    """
    RAW.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    source = Image.open(SOURCE).convert("RGBA")
    effect_mask = Image.new("L", source.size, 0)
    draw = ImageDraw.Draw(effect_mask)
    draw.polygon([(65,80),(315,80),(315,295),(330,330),(338,395),(365,435),(378,470),(365,500),(310,500),(270,485),(100,485),(65,330)], fill=255)
    draw.rectangle((0,0,315,350), fill=255)
    handle_mask = Image.new("L", source.size, 0)
    ImageDraw.Draw(handle_mask).polygon([(432,531),(499,574),(489,591),(423,547)], fill=255)
    removed = ImageChops.lighter(effect_mask, handle_mask)
    clear = Image.new("RGBA", source.size, (0,0,0,0))
    effect = Image.composite(source, clear, effect_mask)
    handle = Image.composite(source, clear, handle_mask)
    body = Image.composite(clear, source, removed)
    remove_effect_islands(body, effect)
    # A orelha pode conter pixels desconectados do torso: a cabeça inteira é restaurada antes do recorte de trabalho.
    head_region = (350,150,660,365)
    body.paste(source.crop(head_region),head_region[:2])
    ImageDraw.Draw(effect).rectangle(head_region,fill=(0,0,0,0))
    source.save(OUT / "01-referencia-preservada.png")
    body.save(OUT / "02-corpo-sem-efeito-base.png")
    effect.save(OUT / "03-chama-extraida.png")
    handle.save(OUT / "04-cabo-legado-extraido.png")
    removed.save(RAW / "removal-mask-896.png")
    body.save(RAW / "body-base-alpha-896.png")
    working = body.resize((768,768), Image.Resampling.NEAREST)
    reference_working = source.resize((768,768), Image.Resampling.NEAREST)
    working.paste(reference_working.crop((300,130,565,311)),(300,130))
    white = Image.new("RGBA", working.size, "white")
    white.alpha_composite(working)
    white.convert("RGB").save(RAW / "body-base-rgb-768.png")
    working.save(RAW / "body-base-alpha-768.png")
    mask = Image.new("L", (768,768), 0)
    painter = ImageDraw.Draw(mask)
    painter.polygon([(125,265),(235,255),(305,290),(340,320),(350,375),(330,415),(315,445),(270,435),(205,390),(125,355)], fill=255)
    # O rosto/cabelo ficam protegidos inclusive onde a borda do envelope do braço se aproxima deles.
    painter.rectangle((300,0,767,310), fill=0)
    mask.save(RAW / "arm-only-mask-768.png")
    # Repara o pequeno trecho de túnica que estava oculto pelo cabo removido.
    painter.polygon([(350,440),(390,445),(440,490),(425,520),(350,500)], fill=255)
    mask.save(RAW / "arm-edit-mask-768.png")
    mask.save(OUT / "05-mascara-braco-mao.png")
    overlay = white.convert("RGB")
    overlay.paste(Image.new("RGB", overlay.size, "#D4AF37"), mask=mask.point(lambda value: round(value * 0.35)))
    overlay.save(OUT / "06-envelope-de-edicao.png")
    bounds = effect.getbbox()
    if bounds:
        small = effect.crop(bounds)
        small.thumbnail((96,112), Image.Resampling.NEAREST)
        small.save(OUT / "07-chama-modular-provisoria.png")
    return body, effect, handle


def prepare_color_guide():
    """Sem parâmetros, bloqueia a forma do braço/mão e da folha antes ocluída
    no RGB de trabalho. É guia temporária de inpaint, não arte final aprovada.
    O arquivo base continua imutável e a máscara limita todas as pinceladas.
    """
    base = Image.open(RAW / "body-base-rgb-768.png").convert("RGB")
    guide = base.copy()
    draw = ImageDraw.Draw(guide)
    outline, shadow, skin, light = "#102C3B", "#BC5060", "#F6A95D", "#FFD580"
    draw.polygon([(337,317),(346,341),(278,374),(258,374),(201,335),(204,309),(220,307),(268,339),(323,313)], fill=outline)
    draw.polygon([(331,325),(335,338),(275,363),(263,364),(211,329),(215,315),(267,350)], fill=shadow)
    draw.polygon([(328,324),(332,335),(273,357),(264,357),(216,323),(218,315),(267,346)], fill=skin)
    draw.line([(320,327),(271,351),(264,351),(223,320)], fill=light, width=5)
    # A mão começa como palma e polegar; três massas de dedos evitam a aparência de pente em poucos pixels.
    draw.polygon([(215,310),(207,302),(195,302),(179,294),(168,283),(162,286),(162,293),(169,303),(159,297),(154,299),(155,306),(166,316),(182,324),(194,331),(208,333),(218,325)], fill=outline)
    draw.polygon([(211,312),(203,308),(192,308),(179,301),(168,289),(167,294),(178,308),(161,303),(169,312),(183,318),(194,326),(207,327),(212,322)], fill=skin)
    draw.line([(176,303),(186,310),(200,313)], fill=light, width=4)
    draw.line([(197,322),(205,319)], fill=shadow, width=4)
    draw.polygon([(211,306),(224,310),(217,334),(205,331)], fill="#754020")
    draw.polygon([(214,309),(221,311),(215,330),(209,329)], fill="#D4AF37")
    draw.line([(216,310),(212,326)], fill="#FFE080", width=3)
    draw.polygon([(321,313),(340,315),(347,340),(331,348),(320,337)], fill="#124F4D")
    draw.polygon([(323,316),(336,319),(339,333),(329,339)], fill="#38AA77")
    draw.polygon([(352,452),(384,452),(431,491),(422,508),(352,493)], fill="#123F48")
    draw.polygon([(358,454),(379,457),(418,489),(411,500),(359,488)], fill="#168A6F")
    draw.polygon([(363,458),(379,462),(408,487),(392,485)], fill="#37B57B")
    mask = Image.open(RAW / "arm-edit-mask-768.png").convert("L")
    guided = Image.composite(guide,base,mask)
    guided.save(RAW / "guided-rgb-768.png")
    guided.save(OUT / "09-guia-colorida-nao-final.png")


def prepare_pose():
    """Desenha o esqueleto alinhado ao corpo existente 768², com antebraço
    afastado à esquerda e palma aberta. Sem parâmetros; salva mapa de controle.
    A mão é guia manual, não anatomia já aprovada do quadro final.
    """
    poses.RAW = RAW
    points = [(400,252),(400,315),(345,333),(265,355),(200,320),(458,335),(420,400),(355,445),(340,480),(265,570),(205,710),(430,480),(500,595),(580,710),(385,249),(420,250),(330,245),(480,247)]
    poses.draw_pose("cast-local", points)
    pose = Image.open(RAW / "pose-cast-local.png").convert("RGB")
    draw = ImageDraw.Draw(pose)
    hand = [(200,320),(191,324),(180,326),(171,324),(165,320),(187,312),(176,307),(165,304),(155,302),(189,306),(179,299),(168,294),(159,290),(194,303),(185,294),(176,286),(169,280),(200,306),(196,297),(192,289),(188,283)]
    # Cada dedo tem quatro segmentos ligados ao pulso, totalizando os 20 elos do mapa OpenPose de mão.
    for finger in range(5):
        previous = 0
        for joint in range(4):
            index = 1 + finger * 4 + joint
            color = tuple(round(value*255) for value in colorsys.hsv_to_rgb((index-1)/20, 1, 1))
            draw.line([hand[previous],hand[index]], fill=color, width=2)
            draw.ellipse((hand[index][0]-2,hand[index][1]-2,hand[index][0]+2,hand[index][1]+2), fill=(255,0,0))
            previous = index
    pose.save(RAW / "pose-cast-local.png")
    pose.save(OUT / "08-guia-cast-local.png")


def execute(seed, denoise, ip_weight, guide_init=False):
    """Gera uma variante local. `seed` é entrada inteira não negativa;
    `denoise` é entrada 0..1 e `ip_weight` é entrada 0..1.2. Envia PNGs à porta
    local 8189, persiste o recibo e não cancela operações externas. `guide_init`
    (entrada bool) inicializa pela guia colorida em vez de apagar a região latente.
    Sem retorno.
    """
    if seed < 0 or not 0 <= denoise <= 1 or not 0 <= ip_weight <= 1.2:
        raise ValueError("PARAMETRO_FORA_DO_LIMITE")
    api.BASE = "http://127.0.0.1:8189"
    api.OUTPUT = RAW
    snapshots = RAW / "inputs"
    snapshots.mkdir(exist_ok=True)
    uploaded = []
    hashes = []
    # Nomeia e preserva cada PNG por seu conteúdo; ensaios novos não sobrescrevem as entradas de ensaios anteriores.
    for name in ["body-base-rgb-768", "arm-edit-mask-768", "pose-cast-local", "guided-rgb-768"]:
        content = (RAW / f"{name}.png").read_bytes()
        digest = hashlib.sha256(content).hexdigest()
        snapshot = snapshots / f"{name}-{digest[:12]}.png"
        snapshot.write_bytes(content)
        uploaded.append(upload_image(snapshot, f"tokibi-local-{name}-{digest[:12]}.png"))
        hashes.append(digest)
    reference,mask,pose,guide = uploaded
    identity = hashlib.sha256("".join(hashes).encode()).hexdigest()[:8]
    job = f"cast-local-s{seed}-d{round(denoise*100)}-ip{round(ip_weight*100)}-a{identity}" + ("-guia" if guide_init else "")
    graph = {
        "4":{"class_type":"CheckpointLoaderSimple","inputs":{"ckpt_name":"animagine-xl-3.1.safetensors"}},
        "6":{"class_type":"CLIPTextEncode","inputs":{"clip":["4",1],"text":"1boy, male focus, Brazilian forest spirit, copper-red hair, green fern-leaf mantle, green leaf tunic, gold wrist armlets, one bare arm extending toward the left, bent elbow, open palm facing upward, relaxed fingers, empty hand, simple white background, detailed pixel art, clean dark outlines, rich shading, masterpiece, best quality"}},
        "7":{"class_type":"CLIPTextEncode","inputs":{"clip":["4",1],"text":"weapon, sword, staff, handle, flame, fire, magic particles, clenched fist, extra arms, extra hands, fused fingers, extra fingers, oversized hand, blue clothing, cyan clothing, gloves, gauntlet, worst quality, low quality, text, watermark"}},
        "20":{"class_type":"IPAdapterUnifiedLoader","inputs":{"model":["4",0],"preset":"PLUS (high strength)"}},
        "21":{"class_type":"LoadImage","inputs":{"image":reference}},
        "22":{"class_type":"IPAdapterAdvanced","inputs":{"model":["20",0],"ipadapter":["20",1],"image":["21",0],"weight":ip_weight,"weight_type":"linear","combine_embeds":"concat","start_at":0,"end_at":0.65,"embeds_scaling":"V only"}},
        "23":{"class_type":"LoadImage","inputs":{"image":pose}},
        "24":{"class_type":"ControlNetLoader","inputs":{"control_net_name":"xinsir_openpose_sdxl_1.0.safetensors"}},
        "25":{"class_type":"ControlNetApplyAdvanced","inputs":{"positive":["6",0],"negative":["7",0],"control_net":["24",0],"image":["23",0],"strength":0.85,"start_percent":0,"end_percent":0.85}},
        "26":{"class_type":"LoadImage","inputs":{"image":mask}},
        "27":{"class_type":"ImageToMask","inputs":{"image":["26",0],"channel":"red"}},
        "5":{"class_type":"VAEEncodeForInpaint","inputs":{"pixels":["21",0],"vae":["4",2],"mask":["27",0],"grow_mask_by":8}},
        "3":{"class_type":"KSampler","inputs":{"model":["22",0],"positive":["25",0],"negative":["25",1],"latent_image":["5",0],"seed":seed,"steps":24,"cfg":4.5,"sampler_name":"dpmpp_2m","scheduler":"karras","denoise":denoise}},
        "8":{"class_type":"VAEDecodeTiled","inputs":{"samples":["3",0],"vae":["4",2],"tile_size":512,"overlap":64,"temporal_size":64,"temporal_overlap":8}},
        "30":{"class_type":"ImageCompositeMasked","inputs":{"destination":["21",0],"source":["8",0],"x":0,"y":0,"resize_source":False,"mask":["27",0]}},
        "9":{"class_type":"SaveImage","inputs":{"images":["30",0],"filename_prefix":"tokibi_local/"+job}},
        "31":{"class_type":"SaveImage","inputs":{"images":["8",0],"filename_prefix":"tokibi_local/raw-"+job}},
    }
    if guide_init:
        graph["32"] = {"class_type":"LoadImage","inputs":{"image":guide}}
        graph["33"] = {"class_type":"VAEEncode","inputs":{"pixels":["32",0],"vae":["4",2]}}
        graph["5"] = {"class_type":"SetLatentNoiseMask","inputs":{"samples":["33",0],"mask":["27",0]}}
    api.write_json(RAW / f"{job}.api.json", graph)
    api.run([job])
    result = Image.open(RAW / f"{job}_9_0.png").convert("RGB")
    base = Image.open(RAW / "body-base-rgb-768.png").convert("RGB")
    selection = Image.open(RAW / "arm-edit-mask-768.png").convert("L")
    assert Image.composite(base,result,selection).tobytes() == base.tobytes()
    api.write_json(RAW / f"{job}.verification.json", {"outside_edit_mask_unchanged":True,"size":[768,768]})
    result.save(OUT / f"{job}.png")
    (OUT / f"{job}.api.json").write_text(json.dumps(graph,ensure_ascii=False,indent=2),encoding="utf-8")


def render_layers(character):
    """Monta previews da pose estática `character` (entrada RGBA 768²) e
    anima só a chama em 24 quadros. Salva spritesheet, PNG, GIF, cena QHD e
    tira de quatro atos em OUT; não exporta nada ao bundle do aplicativo.
    """
    source_effect = Image.open(OUT / "03-chama-extraida.png").convert("RGBA").crop((130,120,378,500))
    pixels = source_effect.load()
    # Remove apenas os pontos quentes que pertenciam a faíscas antigas; o efeito modular permanece verde.
    for y in range(source_effect.height):
        for x in range(source_effect.width):
            red, green, blue, alpha = pixels[x,y]
            if alpha and (green < red * 0.9 or green < blue * 0.8):
                pixels[x,y] = (0,0,0,0)
    source_effect.thumbnail((76,112), Image.Resampling.NEAREST)
    flame = Image.new("RGBA", (96,128), (0,0,0,0))
    flame.alpha_composite(source_effect, ((96-source_effect.width)//2, 120-source_effect.height))
    flame.save(OUT / "13-chama-modular-96x128.png")
    full = character.copy()
    full.alpha_composite(flame, (142,178))
    full.save(OUT / "14-cast-com-chama-modular.png")
    background = Image.open(ROOT / "target/comfyui-calibration-20261128/mata_lora_16_9_0.png").convert("RGB").resize((640,360),Image.Resampling.BOX)
    body_scene = background.convert("RGBA")
    body_scene.alpha_composite(character.resize((240,240),Image.Resampling.NEAREST),(200,118))
    frames, flame_frames = [], []
    sheet = Image.new("RGBA", (96,128*24), (0,0,0,0))
    # Os 24 instantes fecham um período; a base da chama fica fixa e a ponta oscila até dois pixels.
    for frame in range(24):
        phase = 2*math.pi*frame/24
        animated = Image.new("RGBA", flame.size, (0,0,0,0))
        # Cada linha conserva seus pixels/cores e só varia a posição horizontal dentro da margem segura.
        for y in range(128):
            shift = round(2*math.sin(phase+y/19)*(1-y/128)**2)
            animated.alpha_composite(flame.crop((0,y,96,y+1)),(shift,y))
        sheet.alpha_composite(animated,(0,128*frame))
        flame_preview = Image.new("RGBA",flame.size,"#0B0E11")
        flame_preview.alpha_composite(animated)
        flame_frames.append(flame_preview.convert("RGB"))
        # O ponto de apoio é a palma: a chama paira acima dela, sem voltar ao eixo do cabo antigo.
        scene = body_scene.copy()
        scene.alpha_composite(animated.resize((30,40),Image.Resampling.NEAREST),(244,174))
        draw = ImageDraw.Draw(scene)
        # As seis partículas discretas também fecham o mesmo período e não atravessam a área do rosto.
        for particle in range(6):
            angle = phase + particle * 1.7
            x = 70 + particle * 90 + round(3*math.sin(angle))
            y = 175 + particle%3*42 + round(2*math.cos(angle))
            draw.point((x,y),fill="#A3FF7A")
        frames.append(scene.convert("RGB"))
    sheet.save(OUT / "15-chama-modular-sheet-24q.png")
    palette = frames[0].quantize(colors=192,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE)
    # Usa uma única paleta em todo o loop, evitando que cada quadro remapeie a roupa do personagem.
    indexed = [frame.quantize(palette=palette,dither=Image.Dither.NONE) for frame in frames]
    indexed[0].save(OUT / "16-cena-cast-modular.gif",save_all=True,append_images=indexed[1:],duration=[110]*6+[80]*7+[100]*6+[120]*5,loop=0,optimize=False,disposal=2)
    frames[0].save(OUT / "17-cena-cast-modular-640x360.png")
    frames[0].resize((2560,1440),Image.Resampling.NEAREST).save(OUT / "18-cena-cast-modular-qhd.png")
    strip = Image.new("RGB",(1280,720),"#0B0E11")
    # Expõe antecipação, ápice, ressonância e retorno em quatro imagens inspecionáveis.
    for index, frame in enumerate((0,6,13,19)):
        strip.paste(frames[frame],((index%2)*640,(index//2)*360))
    strip.save(OUT / "19-cena-quatro-atos.png")
    flame_frames[0].save(OUT / "20-chama-loop.gif",save_all=True,append_images=flame_frames[1:],duration=100,loop=0,optimize=False)
    comparison = Image.new("RGB",(1152,430),"#0B0E11")
    draw = ImageDraw.Draw(comparison)
    font = ImageFont.truetype("C:/Windows/Fonts/consola.ttf",16)
    examples = [(Image.open(SOURCE).convert("RGBA"),"Original com efeito antigo"),(character,"Braço/mão em camada própria"),(full,"Chama pequena independente")]
    # Mantém três células iguais, com fundo e escala comuns para avaliar a mudança localizada.
    for index,(example,label) in enumerate(examples):
        example = example.resize((384,384),Image.Resampling.NEAREST)
        comparison.paste(example,(384*index,0),example)
        draw.text((384*index+10,396),label,font=font,fill="#D4AF37")
    comparison.save(OUT / "21-comparacao-final.png")


def finalize(job):
    """Recorta `job` (entrada ID interno ASCII sem separadores de caminho),
    recombina somente a máscara editada e salva corpo/braço como RGBA separados.
    Libera pesos antes do RMBG com fila vazia; não encerra servidores nem apaga
    arquivos. Propaga falha HTTP, de disco ou de invariantes de preservação.
    """
    if not re.fullmatch(r"[a-z0-9-]+",job):
        raise ValueError("ID_DE_ENSAIO_INVALIDO")
    api.BASE, api.OUTPUT = "http://127.0.0.1:8189", RAW
    queue = api.request_json("/queue")
    if queue["queue_running"] or queue["queue_pending"]:
        raise RuntimeError("FILA_OCUPADA")
    api.request_json("/free",{"unload_models":True,"free_memory":True})
    uploaded = upload_image(RAW / f"{job}_9_0.png", f"tokibi-local-{job}-recorte.png")
    graph = {
        "1":{"class_type":"LoadImage","inputs":{"image":uploaded}},
        "2":{"class_type":"RMBG","inputs":{"image":["1",0],"model":"RMBG-2.0","sensitivity":1.0,"process_res":768,"mask_blur":0,"mask_offset":0,"invert_output":False,"refine_foreground":True,"unload_model":True,"background":"Alpha"}},
        "9":{"class_type":"SaveImage","inputs":{"images":["2",0],"filename_prefix":"tokibi_local/cutout-"+job}},
    }
    cutout_job = "cutout-"+job
    api.write_json(RAW / f"{cutout_job}.api.json",graph)
    api.run([cutout_job])
    cutout = Image.open(RAW / f"{cutout_job}_9_0.png").convert("RGBA")
    base = Image.open(RAW / "body-base-alpha-768.png").convert("RGBA")
    selection = Image.open(RAW / "arm-edit-mask-768.png").convert("L")
    arm_mask = Image.open(RAW / "arm-only-mask-768.png").convert("L")
    palette = base.convert("RGB").quantize(colors=64,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE)
    cutout_rgb = cutout.convert("RGB").quantize(palette=palette,dither=Image.Dither.NONE).convert("RGB")
    cutout_rgb.putalpha(cutout.getchannel("A").point(lambda value: 255 if value >= 128 else 0))
    cutout = cutout_rgb
    final = Image.composite(cutout,base,selection)
    assert Image.composite(base,final,selection).tobytes() == base.tobytes()
    clear = Image.new("RGBA",base.size,(0,0,0,0))
    repair = ImageChops.subtract(selection,arm_mask)
    fixed_body = Image.composite(cutout,base,repair)
    body_layer = Image.composite(clear,fixed_body,arm_mask)
    arm_layer = Image.composite(cutout,clear,arm_mask)
    final.save(OUT / "10-cast-local-sem-chama.png")
    body_layer.save(OUT / "11-corpo-com-reparo.png")
    arm_layer.save(OUT / "12-braco-mao-cast.png")
    reference = Image.open(SOURCE).convert("RGBA").resize((768,768),Image.Resampling.NEAREST)
    # Confere regiões nomeadas também contra a referência anterior, além da igualdade fora da máscara de trabalho.
    for region in [(305,140,560,310),(360,310,560,425),(0,525,768,768)]:
        assert reference.crop(region).tobytes() == final.crop(region).tobytes()
    api.write_json(RAW / "final-verification.json",{"selected_job":job,"outside_edit_mask_rgba_unchanged":True,"head_near_arm_and_legs_match_previous_reference":True,"generated_patch_palette_colors":64,"generated_patch_binary_alpha":True,"size":[768,768],"layers":["body","arm_hand","flame"]})
    render_layers(final)


def publish_workflow(job):
    """Publica grafo de revisão do `job` (entrada ID ASCII validado), sem
    executar amostragem. Conserva entradas imutáveis do ensaio e adiciona uma
    base protegida com a cabeça restaurada apenas na composição de saída.
    Retorna sem valor; exporta API JSON para OUT e envia só PNG à entrada local.
    """
    if not re.fullmatch(r"[a-z0-9-]+",job):
        raise ValueError("ID_DE_ENSAIO_INVALIDO")
    api.BASE = "http://127.0.0.1:8189"
    graph = json.loads((RAW / f"{job}.api.json").read_text(encoding="utf-8"))
    path = RAW / "body-base-rgb-768.png"
    digest = hashlib.sha256(path.read_bytes()).hexdigest()[:12]
    uploaded = upload_image(path,f"tokibi-local-protected-body-{digest}.png")
    graph["40"] = {"class_type":"LoadImage","inputs":{"image":uploaded},"_meta":{"title":"Base protegida — cabeça preservada"}}
    graph["21"]["_meta"] = {"title":"Referência imutável do ensaio"}
    graph["30"]["inputs"]["destination"] = ["40",0]
    graph["9"]["inputs"]["filename_prefix"] = "tokibi_local/cast-protected-review"
    (OUT / "cast-local-protegido.api.json").write_text(json.dumps(graph,ensure_ascii=False,indent=2),encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", action="store_true")
    parser.add_argument("--seed", type=int, default=240314)
    parser.add_argument("--denoise", type=float, default=1.0)
    parser.add_argument("--ip-weight", type=float, default=0.35)
    parser.add_argument("--guide-init", action="store_true")
    parser.add_argument("--finalize", default=None)
    parser.add_argument("--publish-workflow", default=None)
    arguments = parser.parse_args()
    if arguments.finalize:
        finalize(arguments.finalize)
    elif arguments.publish_workflow:
        publish_workflow(arguments.publish_workflow)
    else:
        prepare_layers()
        prepare_pose()
        prepare_color_guide()
        if arguments.run:
            execute(arguments.seed, arguments.denoise, arguments.ip_weight, arguments.guide_init)
