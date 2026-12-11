"""Cria o Tokibi Artífice com familiar e chamas em camadas de apresentação independentes."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# Reutiliza os clientes/compositores locais no Python portátil sem modificar o ambiente.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_lobo_guara_concept as client
import build_lobo_guara_style_v8 as shared

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / 'previews-pixel-arts/tokibi-guardioes-brasil-arts/tokibi-artifice-conceito-v1'
TARGET = ROOT / 'target/tokibi-artifice-conceito-v1'
COUNT = 16
TIMES = [160,150,140,130,100,80,90,140,170,160,140,130,140,150,160,170]
ORIGIN = (210,100)
POSITIVE = (
    'masterpiece, best quality, solo hooded artificer forest mage, full body, three quarter view, '
    'short mysterious compact fantasy guardian, moss green broad hood with antique gold trim, '
    'completely dark featureless face under hood, exactly two glowing golden oval eyes, '
    'rich layered forest green cloak and tunic, original geometric gold embroidery, emerald brooch, '
    'brown leather gloves boots and utility belt with pouches and tiny grimoire, '
    'one extended gloved hand presenting one levitating faceted emerald crystal, '
    'small dark shadow flames with emerald cyan centers on forearm and cloak edge, '
    'refined hi bit 2d HD pixel art, purposeful rich multitone pixel clusters, crisp material edges, '
    'warm gold light cool petrol shadows, clean studio isolation, simple solid white background'
)
NEGATIVE = (
    'human face, visible nose, mouth, teeth, beard, skin face, extra eyes, eyes outside hood, '
    'multiple characters, pet, extra hands, extra limbs, duplicate crystal, wizard hat, staff, sword, '
    'purple robe, full armor, huge smoke cloud, giant aura, black sticker outline, thick border, '
    'photorealism, 3d render, smooth anime, flat vector, giant 8bit blocks, mosaic, blur, '
    'scenery, environment, ground shadow, text, logo, watermark, cropped hood, cropped feet'
)


def status(phase: str, **details: object) -> None:
    """Grava `phase` e `details` fechados da autoria em target com UTC; não registra prompts.

    Cria evidência local de execução, não logger do produto. Falhas de escrita são propagadas.
    """
    TARGET.mkdir(parents=True,exist_ok=True)
    record = {'utc':datetime.now(timezone.utc).isoformat(),'phase':phase,**details}
    (TARGET/'progress.json').write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(record,ensure_ascii=False),flush=True)


def run_comfy(seed: int, timeout: int) -> None:
    """Refina o mestre do mago no ComfyUI local com `seed` e limite `timeout` em segundos.

    Usa lote1/640×960, LoRA0,18, denoise0,14 e RMBG. Lê o conceito, envia cópia/grafo,
    consulta somente seu ID e grava bruto/RGBA/recibo. Não altera configurações nem
    baixa modelos; timeout não cancela trabalhos. Propaga falha HTTP/modelo/arquivo.
    """
    source = Image.open(ART/'fontes/tokibi-mestre-imagegen.png').convert('RGBA')
    box = source.getchannel('A').point(lambda a:255 if a>=128 else 0).getbbox()
    if box is None:
        raise ValueError('Mestre Tokibi vazio.')
    trimmed = source.crop(box)
    scale = min(600/trimmed.width,900/trimmed.height)
    fitted = trimmed.resize((round(trimmed.width*scale),round(trimmed.height*scale)),Image.Resampling.NEAREST)
    reference = Image.new('RGB',(640,960),'white')
    reference.paste(fitted.convert('RGB'),((640-fitted.width)//2,(960-fitted.height)//2),fitted.getchannel('A'))
    reference_path = ART/'referencia-comfy-640x960.png'
    reference.save(reference_path)
    server = 'http://127.0.0.1:8188'
    status('upload_started',seed=seed)
    name = client.upload_reference(server,reference_path)
    workflow = client.build_workflow(name,seed)
    workflow.pop('5',None)
    workflow['3']['inputs'].update({'steps':22,'cfg':5.0,'denoise':.14})
    workflow['6']['inputs']['text'] = POSITIVE
    workflow['7']['inputs']['text'] = NEGATIVE
    workflow['15']['inputs']['upscale_method'] = 'nearest-exact'
    workflow['9']['inputs']['filename_prefix'] = 'tokibi_artifice_conceito_v1_rgba'
    workflow['12']['inputs']['filename_prefix'] = 'tokibi_artifice_conceito_v1_raw'
    (ART/'tokibi-comfy.api.json').write_text(json.dumps(workflow,ensure_ascii=False,indent=2),encoding='utf-8')
    started = time.monotonic()
    queued = client.request_json(server,'/prompt',{'prompt':workflow,'client_id':str(uuid.uuid4())})
    prompt_id = queued.get('prompt_id')
    if not isinstance(prompt_id,str):
        raise RuntimeError('ComfyUI sem prompt_id.')
    status('queued',prompt_id=prompt_id)
    entry, report_at = None, 60
    # Consulta apenas este prompt a cada três segundos, encerrando em sucesso, erro ou limite finito.
    while time.monotonic()-started < timeout:
        candidate = client.request_json(server,f'/history/{prompt_id}').get(prompt_id)
        if isinstance(candidate,dict):
            if candidate.get('status',{}).get('status_str') == 'error':
                status('failed',prompt_id=prompt_id,code='COMFY_EXECUTION_ERROR')
                raise RuntimeError('Falha ComfyUI neste prompt.')
            if candidate.get('outputs'):
                entry = candidate
                break
        elapsed = round(time.monotonic()-started)
        if elapsed >= report_at:
            status('running',prompt_id=prompt_id,elapsed_seconds=elapsed)
            report_at += 60
        time.sleep(3)
    if entry is None:
        status('timeout',prompt_id=prompt_id,code='COMFY_WAIT_TIMEOUT')
        raise TimeoutError('Espera excedida; job não cancelado.')
    images = {}
    # Identifica os resultados pelos nós conhecidos e baixa somente imagens deste job pelo endpoint local.
    for node,filename in (('12','tokibi-comfy-bruto.png'),('9','tokibi-comfy-rgba.png')):
        metadata = entry['outputs'][node]['images'][0]
        client.download_output(server,{k:metadata[k] for k in ('filename','subfolder','type')},ART/filename)
        images[filename] = {'sha256':hashlib.sha256((ART/filename).read_bytes()).hexdigest(),'comfy':metadata}
    receipt = {'prompt_id':prompt_id,'seed':seed,'elapsed_seconds':round(time.monotonic()-started),
        'width':640,'height':960,'batch':1,'steps':22,'cfg':5.0,'denoise':.14,'lora':.18,'images':images}
    (TARGET/'comfy-receipt.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding='utf-8')
    status('completed',prompt_id=prompt_id,elapsed_seconds=receipt['elapsed_seconds'])


def mage_sprite() -> tuple[Image.Image,dict]:
    """Lê o mago ComfyUI e retorna RGBA256²/medidas, sem alterar o mestre.

    Usa alfa binário, NEAREST, corpo156px e apoio228. Falha se o recorte for vazio.
    """
    image = Image.open(ART/'tokibi-comfy-rgba.png').convert('RGBA')
    data = np.asarray(image).copy()
    data[:,:,3] = np.where(data[:,:,3]>=128,255,0)
    data[data[:,:,3]==0] = 0
    image = Image.fromarray(data)
    box = image.getbbox()
    if box is None:
        raise ValueError('Recorte Tokibi vazio.')
    scale = min(156/(box[3]-box[1]),180/(box[2]-box[0]))
    fitted = image.resize((round(image.width*scale),round(image.height*scale)),Image.Resampling.NEAREST)
    offset = (round(132-(box[0]+box[2])/2*scale),round(228-(box[3]-1)*scale))
    out = Image.new('RGBA',(256,256))
    out.alpha_composite(fitted,offset)
    out = shared.vigil.v2.quantize([out],shared.vigil.v2.palette_for([out],96))[0]
    return out,{'scale':scale,'offset':offset,'bounds':out.getbbox(),'body_drawings':1,'foot_y':out.getbbox()[3]-1}


def familiar_cels() -> tuple[list[Image.Image],dict]:
    """Lê folha4×4 do familiar e devolve16 RGBA64² com transformação comum.

    Mantém centro/escala constantes durante batida de asas; último cel fecha no
    primeiro. Alfa binário e48 cores comuns. Recusa cels vazios ou fora das margens.
    """
    source = ART/'fontes/familiar-16q-imagegen.png'
    cels = shared.vigil.v2.load_cels(source)
    boxes = [c.getbbox() for c in cels]
    union = (min(b[0] for b in boxes),min(b[1] for b in boxes),max(b[2] for b in boxes),max(b[3] for b in boxes))
    scale = min(56/(union[2]-union[0]),56/(union[3]-union[1]))
    offset = (round(32-(union[0]+union[2])/2*scale),round(32-(union[1]+union[3])/2*scale))
    result = []
    # Uma transformação serve a todos os desenhos; não recentra a silhueta pela ponta móvel das asas/cauda.
    for cel in cels:
        out = Image.new('RGBA',(64,64))
        out.alpha_composite(cel.resize((round(cel.width*scale),round(cel.height*scale)),Image.Resampling.NEAREST),offset)
        result.append(out)
    result = shared.vigil.v2.quantize(result,shared.vigil.v2.palette_for(result,48))
    result[-1] = result[0].copy()
    # Confere a folga real depois da redução; asas/cauda não podem ser cortadas pelo canvas64².
    for index,cel in enumerate(result):
        box = cel.getbbox()
        if box is None or min(box[:2]) < 2 or box[2] > 62 or box[3] > 62:
            raise ValueError(f'Familiar Q{index:02d} sem margem: {box}.')
    return result,{'source_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'scale_constant':scale,
        'offset_constant':offset,'canvas':[64,64],'body_keys':16,'unique_images':len({c.tobytes() for c in result})}


def shadow_fire(frame: int, mage: Image.Image) -> Image.Image:
    """Desenha camada256² de chamas/sombras para `frame`0..15 junto de `mage` somente lido.

    Retorna RGBA novo, sem deformar o corpo. Núcleo esmeralda/ciano dentro de
    silhueta obsidiana, fragmentos limitados; não é um contorno contínuo do mago.
    """
    out = Image.new('RGBA',mage.size)
    draw = ImageDraw.Draw(out)
    phase = 2*math.pi*frame/COUNT
    alpha = np.asarray(mage.getchannel('A')) > 0
    ay,ax = np.where(alpha)
    # Os fios luminosos acompanham as pequenas chamas já desenhadas, sem acrescentar blocos sobre a roupa.
    for j,(x,y) in enumerate(((100,141),(157,140),(80,190))):
        if not alpha[y,x]:
            # Aproxima o nascimento à silhueta real quando o encaixe do mestre mudou alguns pixels.
            closest = int(np.argmin((ax-x)**2+(ay-y)**2))
            x,y = int(ax[closest]),int(ay[closest])
        sway = round(math.sin(phase+j*1.8)*2)
        color = ['#087C68','#12B991','#73EBC7','#20BFA1'][(frame//2+j)%4]
        draw.line([(x,y),(x-1,y-3),(x+1+sway,y-6),(x+sway,y-10)],fill=color,width=1)
        age = (frame/COUNT+j/3)%1
        px,py = round(x+sway+math.sin(age*4)*4),round(y-12-age*22)
        draw.polygon([(px,py),(px+1,py-3),(px+2,py),(px+1,py+1)],fill='#162B35' if age>.6 else '#1D5F59')
        if age < .55:
            draw.point((px+1,py),fill='#4ACCAB')
    return out


def split_shadow(mage: Image.Image) -> tuple[Image.Image,Image.Image,dict]:
    """Separa wisps esmeralda/petróleo de `mage` RGBA, sem alterar a imagem de entrada.

    Retorna corpo, base VFX e prova de recomposição exata. Usa três janelas e tons
    específicos deste mestre, sem alcançar olhos/cristal. Não é segmentação genérica;
    falha se recompor corpo+VFX mudar qualquer byte RGBA do sprite original.
    """
    data = np.asarray(mage)
    red,green,blue = (data[:,:,i].astype(int) for i in range(3))
    yy,xx = np.indices(data.shape[:2])
    area = np.zeros(red.shape,dtype=bool)
    # As três janelas cobrem somente as pequenas emissões laterais existentes no desenho.
    for x0,y0,x1,y1 in ((88,116,109,148),(149,121,167,147),(73,171,91,195)):
        area |= (xx>=x0)&(xx<x1)&(yy>=y0)&(yy<y1)
    selected = area & (data[:,:,3]>0) & (blue>red*1.15) & (green>red*1.1)
    body,base = data.copy(),np.zeros_like(data)
    base[selected] = body[selected]
    body[selected] = 0
    body_image,base_image = Image.fromarray(body),Image.fromarray(base)
    if Image.alpha_composite(body_image,base_image).tobytes() != mage.tobytes():
        raise ValueError('Separação das chamas alterou a recomposição do mago.')
    return body_image,base_image,{'base_vfx_pixels':int(selected.sum()),'recomposition_rgba_identical':True}


def scale_comparison(mage: Image.Image, pet: Image.Image) -> None:
    """Grava comparação de escala de `mage`256² e `pet`64² com Curupira/Lobo.

    Entradas RGBA são somente lidas; usa apoio comum y=236, sem redimensionar os
    demais Guardiões. Retorna nada e propaga falhas de arquivo/imagem.
    """
    cur = Image.open(shared.CURUPIRA/'idle/quadros/Q01.png').convert('RGBA')
    wolf = Image.open(shared.showcase.ART/'lobo-guara-anatomia-v11/vigilia/corpo/quadros/Q00.png').convert('RGBA')
    board = Image.new('RGBA',(768,284),'#10151F')
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf',13)
    # Cada ator mantém sua âncora própria no mesmo chão; familiar não cobre nenhum deles.
    for cel,point,label,x in ((cur,(20,53),'CURUPIRA',128),
            (mage,(256,236-(mage.getbbox()[3]-1)),'TOKIBI + FAMILIAR',384),
            (wolf,(532,236-(wolf.getbbox()[3]-1)),'LOBO-GUARÁ',640)):
        board.alpha_composite(cel,point)
        ImageDraw.Draw(board).text((x,261),label,font=font,fill='#EBD28B',anchor='mm')
    board.alpha_composite(pet,(256,79))
    board.convert('RGB').save(ART/'escala-curupira-tokibi-lobo.png')
    board.resize((1536,568),Image.Resampling.NEAREST).convert('RGB').save(ART/'escala-curupira-tokibi-lobo-2x.png')


def render() -> None:
    """Compõe conceito, familiar16cels e VFX separados em PNG/GIF, sem exportar ao runtime."""
    TARGET.mkdir(parents=True,exist_ok=True)
    mage, mage_info = mage_sprite()
    body,base_fire,split_info = split_shadow(mage)
    pet, pet_info = familiar_cels()
    mage.save(ART/'tokibi-sprite-256.png')
    mage.resize((1024,1024),Image.Resampling.NEAREST).save(ART/'tokibi-sprite-4x.png')
    body.save(ART/'tokibi-corpo-base-256.png')
    base_fire.save(ART/'chamas-base-256.png')
    scale_comparison(mage,pet[0])
    sheet = Image.new('RGBA',(256,256))
    background = Image.open(shared.vigil.v2.FOREST_PATH).convert('RGBA').resize((640,360),Image.Resampling.LANCZOS)
    scenes, characters, pets, layers = [], [], [], []
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf',13)
    placements = []
    # O mago mantém um desenho; familiar e chamas têm fases próprias, com posições distintas do cristal.
    for i in range(COUNT):
        bob = round(math.sin(2*math.pi*i/COUNT)*2)
        pet_pos = (0,70+bob)
        fire = base_fire.copy()
        fire.alpha_composite(shadow_fire(i,mage))
        character = body.copy()
        character.alpha_composite(fire)
        character.alpha_composite(pet[i],pet_pos)
        scene = shared.vigil.v2.draw_forest_atmosphere(background.copy(),i*24/COUNT)
        shadow = Image.new('RGBA',scene.size)
        d = ImageDraw.Draw(shadow)
        d.ellipse((292,326,364,333),fill=(4,9,12,125))
        d.ellipse((228,328,256,331),fill=(4,9,12,40))
        scene.alpha_composite(shadow)
        scene.alpha_composite(character,ORIGIN)
        ImageDraw.Draw(scene).text((320,20),'TOKIBI | O ARTÍFICE E SEU FAMILIAR',font=font,fill='#EBD28B',anchor='mm')
        # Guarda os PNGs transparentes sincronizados; personagem já inclui familiar e VFX uma única vez.
        for name,image in (('corpo',body),('familiar',pet[i]),('chamas',fire),('personagem',character),('cena',scene.convert('RGB'))):
            folder = ART/name/'quadros'
            folder.mkdir(parents=True,exist_ok=True)
            image.save(folder/f'Q{i:02d}.png')
        sheet.alpha_composite(pet[i],((i%4)*64,(i//4)*64))
        scenes.append(scene.convert('RGB'))
        characters.append(shared.opaque_matte(character))
        pets.append(shared.opaque_matte(pet[i]))
        layers.append(shared.opaque_matte(fire))
        placements.append({'frame':i,'familiar_offset':pet_pos})
    sheet.save(ART/'familiar-sheet-16q.png')
    sheet.resize((768,768),Image.Resampling.NEAREST).save(ART/'familiar-sheet-16q-3x.png')
    scenes[8].save(ART/'cena.png')
    scenes[8].resize((2560,1440),Image.Resampling.NEAREST).save(ART/'cena-qhd.png')
    characters[0].resize((1024,1024),Image.Resampling.NEAREST).save(ART/'tokibi-familiar-4x.png')
    contact = Image.new('RGB',(1280,720))
    # Quatro momentos permitem avaliar chama/voo sem depender do primeiro quadro do GIF.
    for cell,index in enumerate((0,5,8,13)):
        contact.paste(scenes[index],((cell%2)*640,(cell//2)*360))
    contact.save(ART/'cena-quatro-atos.png')
    entries = shared.common_palette(characters,96).getpalette()[:96*3]
    entries += shared.common_palette([background],128).getpalette()[:128*3]
    entries += shared.common_palette(layers+pets,32).getpalette()[:32*3]
    palette = Image.new('P',(1,1))
    palette.putpalette(entries)
    receipt = {'mage':mage_info,'familiar':pet_info,'durations_ms':TIMES,'scene_origin':ORIGIN,
        'placements':placements,'mage_body_drawings':1,'shadow_split':split_info,'runtime_export':False,
        'scene':shared.showcase.export_gif(scenes,ART/'cena.gif',TIMES,palette),
        'scene_hd':shared.showcase.export_gif(scenes,ART/'cena-hd-1280x720.gif',TIMES,palette,2),
        'character':shared.showcase.export_gif(characters,ART/'tokibi-familiar.gif',TIMES,palette,2),
        'familiar_gif':shared.showcase.export_gif(pets,ART/'familiar.gif',TIMES,palette,4)}
    text = json.dumps(receipt,ensure_ascii=False,indent=2)
    (ART/'alinhamento-e-camadas.json').write_text(text,encoding='utf-8')
    (TARGET/'render-receipt.json').write_text(text,encoding='utf-8')
    references = []
    # Registra os três anexos copiados para o projeto, sem depender dos caminhos temporários originais.
    for filename,role in (('referencia-tokibi.png','identidade do Tokibi'),
            ('referencia-familiar.jpg','formas do familiar de sombra'),
            ('referencia-chamas.png','chamas escuras com núcleo luminoso')):
        references.append({'file':filename,'role':role,'sha256':hashlib.sha256((ART/'fontes'/filename).read_bytes()).hexdigest()})
    (ART/'referencias.json').write_text(json.dumps(references,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'mage':mage_info,'familiar':pet_info,'scene':receipt['scene']},ensure_ascii=False))


def main() -> None:
    """Interpreta CLI para inferência/renderização locais; falhas interrompem a etapa pedida."""
    parser = argparse.ArgumentParser(description='Tokibi Artífice com familiar de sombra.')
    parser.add_argument('--run',action='store_true',help='Executa img2img ComfyUI do mago.')
    parser.add_argument('--render',action='store_true',help='Compõe o mago/familiar/VFX existentes.')
    parser.add_argument('--seed',type=int,default=301130,help='Semente inteira do passe local.')
    parser.add_argument('--timeout',type=int,default=900,help='Limite de espera em segundos do próprio job.')
    args = parser.parse_args()
    if args.run:
        run_comfy(args.seed,args.timeout)
    if args.render:
        render()


if __name__ == '__main__':
    main()
