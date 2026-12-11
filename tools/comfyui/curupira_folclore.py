"""Compõe a cena do Curupira com pés invertidos e poses intermediárias."""

import argparse
import hashlib
import json
import sys
from zipfile import ZIP_DEFLATED, ZipFile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, label
from scipy.interpolate import RBFInterpolator

sys.path.insert(0, str(Path(__file__).resolve().parent))
from animate_curupira_body import save_gif
from refine_curupira_scene import GALLERY, ROOT, RAW as V6_RUN, effects
import calibrate_guardioes as comfy
from run_curupira_pose import upload_image
from curupira_maos_vfx import draw_hand, spell_layer
from curupira_chama_ancestral import forest_blast
from curupira_portal import forest_seal, palm_release, summoning_circle

OUT = GALLERY / "animacao-corporal-v7"
RUN = ROOT / "target/comfyui-curupira-folclore-v7"
SIZE = 216
ORIGIN = (212, 145)
NAMES = ("repouso", "carga", "disparo")
# Marcos na grade de 216 px. Cada linha segue cabelo, rosto, ombros, braços, quadril, joelhos e tornozelos.
LANDMARKS = np.array([
    [(111,28),(107,42),(111,57),(111,70),(103,76),(134,76),(94,96),(145,97),(85,107),(145,107),(79,118),(139,121),(114,108),(114,125),(88,138),(135,141),(76,169),(148,174),(105,137),(128,132)],
    [(110,28),(105,43),(104,58),(114,68),(98,71),(122,78),(91,66),(114,94),(77,67),(92,95),(68,73),(73,89),(107,108),(107,122),(77,135),(135,146),(82,168),(155,173),(97,136),(121,131)],
    [(97,32),(93,47),(95,64),(104,72),(83,74),(128,78),(71,77),(141,92),(53,76),(125,94),(37,71),(111,92),(105,110),(103,124),(74,137),(139,146),(74,171),(169,175),(93,143),(125,140)],
], dtype=float)
FEET = (
    ((76,171,179),(148,174,181)),
    ((82,171,179),(155,174,181)),
    ((74,172,181),(169,175,181)),
)
FIRE = np.array([(76,114),(70,87),(35,73)], dtype=float)
BRIDGE_MARKS = [
    [(110,26),(108,43),(109,60),(115,73),(101,82),(132,80),(90,93),(139,98),
     (84,86),(121,102),(86,77),(105,101),(112,106),(113,126),(81,138),(142,149),(80,168),(154,173),(100,139),(124,139)],
    [(101,29),(99,43),(99,61),(111,74),(91,79),(135,81),(80,83),(149,98),
     (69,79),(135,97),(52,74),(120,91),(119,106),(117,125),(78,139),(146,148),(76,169),(166,175),(103,139),(127,139)],
]


def restyle(sprite, feet):
    """Recebe sprite RGBA de 216 px e dois trios x, tornozelo y e sola y.
    Retorna cópia com a rampa do cabelo recolorida e pés desenhados em direção oposta ao rosto.
    """
    hsv = np.array(sprite.convert("HSV"))
    hue, sat, value = hsv.transpose(2, 0, 1)
    yy = np.arange(SIZE)[:, None]
    hair = (yy < 53) & (hue < 32) & (sat > 152) & (np.asarray(sprite.getchannel("A")) > 0)
    heat = value[hair] / 255
    hue[hair] = np.rint(251 + 17 * heat**4).astype(np.int16) % 256
    sat[hair] = np.maximum(sat[hair], 207)
    restored = Image.fromarray(hsv, "HSV").convert("RGBA")
    restored.putalpha(sprite.getchannel("A"))
    result = sprite.copy()
    result.paste(restored, mask=Image.fromarray(hair))
    draw = ImageDraw.Draw(result)
    # Substitui o contorno antigo abaixo de cada tornozelo. Pé traseiro usa dedos mais curtos pela perspectiva.
    for index, (x, ankle, sole) in enumerate(feet):
        skin_row = np.asarray(result)[ankle-4, x-9:x+10].astype(int)
        candidates = np.flatnonzero((skin_row[:,3] > 0) & (skin_row[:,0] > skin_row[:,1]+20))
        joint = x-9+round(float(np.median(candidates))) if candidates.size else x
        draw.rectangle((x-25, ankle+1, x+24, 191), fill=(0,0,0,0))
        reach = 14 if index == 0 else 12
        outline = [(joint-4,ankle-4),(joint+4,ankle-4),(x+5,sole-6),(x+reach-3,sole-5),
                   (x+reach,sole-3),(x+reach,sole),(x+reach-4,sole+2),(x-5,sole+2),
                   (x-7,sole-1),(x-6,sole-5)]
        draw.polygon(outline, fill="#252032")
        draw.polygon([(joint-3,ankle-4),(joint+3,ankle-4),(x+4,sole-5),(x+reach-3,sole-4),
                      (x+reach-1,sole-2),(x+reach-3,sole),(x-4,sole),(x-5,sole-2)],
                     fill="#db7b5c")
        draw.polygon([(joint-2,ankle-4),(joint+2,ankle-4),(x+1,sole-5),(x+reach-4,sole-3),
                      (x+reach-4,sole-1),(x+2,sole-2),(x-3,sole-4)], fill="#ffad79")
        draw.point((x+reach-2,sole-2),fill="#ffbd8b")
        draw.point((x+reach-5,sole),fill="#97454b")
    return result


def intermediate(first, second, blend, sprites, landmarks, coherent=False, source_index=None):
    """Interpola sprites identificados pelos índices first e second.
    blend varia de 0 a 1. sprites e landmarks contêm matrizes RGBA e marcos em px, somente leitura.
    coherent usa uma única silhueta e textura por quadro. source_index, opcional, escolhe
    first ou second como origem da silhueta. Devolve cel RGBA de 216 px.
    """
    if first == second or blend == 0:
        return Image.fromarray(sprites[first])
    border = np.array([(0,0),(108,0),(215,0),(0,108),(215,108),(0,215),(108,215),(215,215)])
    a = np.vstack((landmarks[first],border))
    b = np.vstack((landmarks[second],border))
    target = a+(b-a)*blend
    yy,xx = np.indices((SIZE,SIZE))
    points = np.column_stack((xx.ravel(),yy.ravel()))
    warped, fields = [], []
    # Projeta as duas poses na mesma geometria e calcula distância assinada ao contorno de cada uma.
    for positions, index in ((a,first),(b,second)):
        if coherent and index != (source_index if source_index is not None else first if blend < .5 else second):
            continue
        warp = RBFInterpolator(target, positions-target, smoothing=48)
        displacement = warp(points)
        if coherent:
            # A palma conserva o desenho do cel de origem. A influência cai perto do punho para emendar o antebraço.
            for wrist, palm in ((8,10),(9,11)):
                distance = np.linalg.norm(points-target[palm],axis=1)
                weight = np.clip((14-distance)/8,0,1)[:,None]
                shift = ((positions[palm]-target[palm])*2 + positions[wrist]-target[wrist])/3
                displacement += weight*(shift-displacement)
        xy = np.clip(np.rint(points + displacement).astype(int),0,SIZE-1)
        rgba = sprites[index][xy[:,1],xy[:,0]].reshape(SIZE,SIZE,4)
        if coherent:
            return Image.fromarray(rgba)
        solid = rgba[:,:,3] > 0
        field = distance_transform_edt(solid)-distance_transform_edt(~solid)
        warped.append(rgba)
        fields.append(field)
    visible = fields[0]*(1-blend)+fields[1]*blend > 0
    result = np.array(warped[0 if blend < .5 else 1],copy=True)
    other = warped[1 if blend < .5 else 0]
    missing = (result[:,:,3] == 0) & visible
    result[missing] = other[missing]
    result[:,:,3] = np.where(visible,255,0)
    return Image.fromarray(result)


def key_poses():
    """Lê as três poses RGBA da v6 e devolve matrizes com cabelo e pés corrigidos."""
    sprites = []
    # Usa os três recortes ComfyUI da v6 com a mesma correção localizada de cabelo e pés.
    for name, feet in zip(NAMES, FEET):
        with Image.open(GALLERY / f"animacao-corporal-v6/curupira-{name}.png") as source:
            body = restyle(source.convert("RGBA"), feet)
        sprites.append(np.array(body))
    return sprites


def generate_inbetweens():
    """Envia dois guias intermediários ao ComfyUI local e grava os recortes e recibos em RUN."""
    RUN.mkdir(parents=True, exist_ok=True)
    comfy.BASE = "http://127.0.0.1:8188"
    comfy.OUTPUT = RUN
    sprites = key_poses()
    names = ("subida", "abertura")
    # Submete um desenho por vez, usando como guia o ponto médio das duas transições.
    for first, name in enumerate(names):
        if (RUN / f"{name}.attempt.json").exists():
            continue
        guide = intermediate(first, first+1, .5, sprites, LANDMARKS)
        guide = guide.resize((768,768),Image.Resampling.NEAREST)
        canvas = Image.new("RGBA", guide.size,"white")
        canvas.alpha_composite(guide)
        path = RUN / f"guia-{name}.png"
        canvas.convert("RGB").save(path)
        graph = json.loads((V6_RUN / "carga.api.json").read_text(encoding="utf-8"))
        graph["27"]["inputs"]["image"] = upload_image(path, f"tokibi-curupira-v7-{name}.png")
        graph["3"]["inputs"]["denoise"] = .38
        graph["6"]["inputs"]["text"] = (
            "1boy, solo, full body hi-bit pixel art sprite, sharp pixel contour, spiky flame crimson red hair, amber eyes, "
            "pointed ears, green fern leaf mantle, short layered leaf tunic, gold bracelets, "
            "stable anatomy, two anatomically natural arms and hands, bent elbows, both hands visible, "
            "one hand lifting to cast and other palm supporting, white studio background"
        )
        graph["9"]["inputs"]["filename_prefix"] = f"tokibi_calibration/curupira-v7-{name}"
        comfy.write_json(RUN / f"{name}.api.json", graph)
    comfy.run(list(names))


def stable_head(body, source, joints):
    """Repõe a cabeça de source (matriz RGBA 216 px) sobre body usando joints (marcos em px).
    O rosto mantém seus pixels e acompanha a posição do pescoço sem deformação.
    Retorna uma cópia com pequenos fragmentos soltos removidos.
    """
    dx, dy = np.rint(joints[2]-LANDMARKS[0][2]).astype(int)
    box = (85, 23, 142, 71)
    head = Image.fromarray(source).crop(box)
    shape = Image.new("L",head.size)
    ImageDraw.Draw(shape).polygon([(1,1),(54,1),(56,27),(49,34),(36,41),(32,47),
                                  (22,47),(15,41),(4,34)],fill=255)
    rgba = np.array(head)
    rgba[np.asarray(shape) == 0] = 0
    head = Image.fromarray(rgba)
    pixels = np.array(body)
    # A folhagem sobrevive na transição do pescoço; apaga apenas o recorte acima dela e as sobras de cabelo.
    clear = Image.new("L",body.size)
    x, y = joints[2]
    polygon = [(x-29,y-39),(x+25,y-39),(x+30,y-12),(x+22,y-3),
               (x+10,y+8),(x+5,y+12),(x-5,y+12),(x-15,y+3),(x-23,y-6)]
    ImageDraw.Draw(clear).polygon([tuple(np.rint(p).astype(int)) for p in polygon],fill=255)
    rgb = pixels[:,:,:3].astype(int)
    green = (rgb[:,:,1] > rgb[:,:,0]*1.10) & (rgb[:,:,1] > 42)
    pixels[(np.asarray(clear)>0) & ~green] = 0
    result = Image.fromarray(pixels)
    result.alpha_composite(head,(box[0]+dx,box[1]+dy))
    pixels = np.array(result)
    regions, _ = label(pixels[:,:,3] > 0,structure=np.ones((3,3)))
    counts = np.bincount(regions.ravel())
    pixels[(regions>0) & (counts[regions]<12)] = 0
    return Image.fromarray(pixels)


# Cada entrada vincula um quadro da folha à pose de origem e ao peso da deformação.
# Índices das poses: repouso 0, carga 1, disparo 2, subida 3 e abertura 4.
FRAME_REPAIRS = {
    9: (1, 4, .17),
    18: (4, 1, .22),
    20: (1, 3, .19),
    22: (0, 3, .27),
    23: (0, 3, .12),
}


def export_effect_frames(output, effects_by_name, durations):
    """Exporta para output (Path da prévia) as duas sequências RGBA em effects_by_name.
    Cada sequência tem 24 imagens de cena. durations fornece os 24 tempos em ms.
    Grava PNGs recortados com uma origem fixa por sequência, duas folhas 6×4, JSON e ZIP.
    """
    folder = output / "quadros-vfx"
    folder.mkdir(exist_ok=True)
    manifest = {"canvas_cena_px": [640, 360], "grade_colunas_linhas": [6, 4],
                "duracoes_ms": durations, "camadas": {}}
    files = []
    # Calcula uma área que acomoda toda a ação, inclusive os quadros com alfa zerado.
    for name, frames in effects_by_name.items():
        bounds = [box for frame in frames if (box := frame.getchannel("A").getbbox())]
        left = min(box[0] for box in bounds)
        top = min(box[1] for box in bounds)
        right = max(box[2] for box in bounds)
        bottom = max(box[3] for box in bounds)
        width, height = right-left, bottom-top
        layer_dir = folder / name
        layer_dir.mkdir(exist_ok=True)
        sheet = Image.new("RGBA",(6*width,4*height))
        # A posição do recorte é fixa e a ordem de leitura repete a folha do Curupira.
        for index, frame in enumerate(frames):
            cel = frame.crop((left,top,right,bottom))
            path = layer_dir / f"Q{index+1:02d}.png"
            cel.save(path)
            files.append(path)
            sheet.paste(cel,(index%6*width,index//6*height))
        sheet_path = folder / f"{name}-cels-contato.png"
        sheet.save(sheet_path)
        files.append(sheet_path)
        manifest["camadas"][name] = {
            "origem_xy_px": [left,top], "cel_largura_altura_px": [width,height],
            "folha": sheet_path.name,
            "atras_do_corpo": ["Q01–Q24"] if name == "selo-esmeralda" else ["Q11–Q14"],
        }
    manifest_path = folder / "alinhamento.json"
    manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    with ZipFile(output/"quadros-vfx-v13.zip","w",compression=ZIP_DEFLATED) as archive:
        # Inclui somente as saídas desta exportação, com caminhos relativos e sem entradas antigas.
        for path in [manifest_path,*files]:
            archive.write(path,path.relative_to(folder))


def build(revised=False, continuity=False, touchups=False, ancestral=False, portal=False, seal=False):
    """Gera cels e GIF. revised ativa a magia, continuity fixa o rosto, touchups aplica os reparos
    de pose, ancestral seleciona a chama maior, portal adiciona o círculo e seal redesenha o círculo na v13.
    """
    output = GALLERY / "animacao-corporal-v10" if touchups else GALLERY / "animacao-corporal-v9" if continuity else GALLERY / "animacao-corporal-v8" if revised else OUT
    if ancestral:
        output = GALLERY / "animacao-corporal-v11"
    if portal:
        output = GALLERY / "animacao-corporal-v12"
    if seal:
        output = GALLERY / "animacao-corporal-v13"
    output.mkdir(parents=True, exist_ok=True)
    sprites = key_poses()
    landmarks = list(LANDMARKS)
    with Image.open(OUT/"prancha-intermediarios.png") as source:
        sketches = source.convert("RGBA")
    feet_positions = (*FEET, ((80,170,181),(154,174,181)), ((76,170,181),(166,174,181)))
    fire_positions = (*FIRE, (90,96), (54,78))
    # Enquadra os dois desenhos inteiros na grade de trabalho e aplica a mesma correção dos pés.
    for index, offset in enumerate(((-28,17),(15,17))):
        left = index*sketches.width//2
        right = (index+1)*sketches.width//2
        sketch = sketches.crop((left,0,right,sketches.height)).resize((231,188),Image.Resampling.NEAREST)
        sketch.putalpha(sketch.getchannel("A").point([0]*158+[255]*98))
        canvas = Image.new("RGBA",(SIZE,SIZE))
        canvas.alpha_composite(sketch,offset)
        sprites.append(np.array(restyle(canvas, feet_positions[index+3])))
        landmarks.append(np.array(BRIDGE_MARKS[index],dtype=float))
    bg = Image.open(ROOT / "target/comfyui-calibration-20261128/mata_lora_16_9_0.png").convert("RGB")
    bg = bg.resize((640,360), Image.Resampling.BOX)
    # A aceleração concentra o avanço, e a recuperação tem mais desenhos antes do repouso.
    timeline = (
        (0,0,0,0),(0,1,.09,0),(0,1,.22,0),(0,1,.41,.04),(0,1,.62,.11),(0,1,.81,.22),
        (1,1,0,.37),(1,2,.06,.47),(1,2,.18,.59),(1,2,.41,.70),(1,2,.69,.83),(1,2,.9,1),
        (2,2,0,1.06),(2,1,.05,.89),(2,1,.15,.73),(2,1,.31,.55),(2,1,.52,.36),(2,1,.74,.23),
        (1,0,.07,.13),(1,0,.23,.05),(1,0,.44,0),(1,0,.66,0),(1,0,.85,0),(1,0,.96,0),
    )
    frames, cels = [], []
    effect_frames = {"chama-ancestral": [], "selo-esmeralda": []}
    launch = (261,219)
    # Compõe chama e iluminação a partir da palma interpolada em cada cel e grava um único ciclo de 24 quadros.
    for index, (first, second, blend, energy) in enumerate(timeline):
        start, end, amount = first, second, blend
        if first != second:
            bridge = 3 + min(first,second)
            start, end = (first, bridge) if blend < .5 else (bridge, second)
            amount = 2*blend if blend < .5 else 2*blend-1
        repair = FRAME_REPAIRS.get(index+1) if touchups else None
        if repair:
            start, end, amount = repair
        body = intermediate(start, end, amount, sprites, landmarks, coherent=continuity,
                            source_index=start if repair else None)
        planted_x = feet_positions[start][0][0]*(1-amount)+feet_positions[end][0][0]*amount
        planted_y = feet_positions[start][0][2]*(1-amount)+feet_positions[end][0][2]*amount
        origin = (ORIGIN[0]+round(76-planted_x), ORIGIN[1]+round(181-planted_y))
        anchor = tuple(np.rint(np.array(fire_positions[start])*(1-amount)+np.array(fire_positions[end])*amount+origin).astype(int))
        if revised:
            joints = landmarks[start]*(1-amount)+landmarks[end]*amount
            if continuity:
                body = stable_head(body,sprites[0],joints)
            if 5 <= index <= 17 and not continuity:
                opening = float(np.interp(index, (5,8,10,12,14,17), (.25,.10,.55,1,.8,.32)))
                body, palm = draw_hand(body, joints[8], joints[10], opening)
                anchor = tuple(np.rint(palm + origin).astype(int))
                if 5 <= index <= 8:
                    body, support = draw_hand(body, joints[9], joints[11], .16, mirrored=True)
                    anchor = tuple(np.rint(.5*(palm+support)+origin).astype(int))
            flame, _ = effects.flame_frame(index)
            if portal:
                if index == 12:
                    launch = anchor
                spell, glow, strength = palm_release(bg.size, anchor, launch, index, energy, flame)
            elif ancestral:
                spell, glow, strength = forest_blast(bg.size, anchor, launch, index, energy, flame)
            else:
                spell, glow = spell_layer(bg.size, anchor, launch, index, energy, flame)
                strength = .84*energy if index < 12 else max(0.0,1-(index-12)/11)
        else:
            glow, strength = anchor, energy*.7
        cels.append(body)
        stage = effects.add_light(bg, glow, strength, protect_face=False).convert("RGBA") if strength else bg.convert("RGBA")
        shade = Image.new("RGBA", stage.size)
        ImageDraw.Draw(shade).ellipse((281,326,402,334),fill=(8,13,18,95))
        stage.alpha_composite(shade)
        if portal:
            circle = forest_seal if seal else summoning_circle
            floor_effect = circle(bg.size,index)
            stage.alpha_composite(floor_effect)
            if seal:
                effect_frames["chama-ancestral"].append(spell)
                effect_frames["selo-esmeralda"].append(floor_effect)
        behind_body = ancestral and (10 if portal else 11) <= index <= 13
        if behind_body:
            stage.alpha_composite(spell)
        stage.alpha_composite(body, origin)
        if revised:
            if not behind_body:
                stage.alpha_composite(spell)
        elif energy >= .08:
            flame, _ = effects.flame_frame(index)
            size = (max(2,round(43*energy)),max(2,round(58*energy)))
            flame = flame.resize(size,Image.Resampling.NEAREST)
            stage.alpha_composite(flame,(anchor[0]-size[0]//2,anchor[1]-round(.87*size[1])))
        frames.append(stage.convert("RGB"))
    durations = [120,80,70,70,70,70,100,70,60,50,50,50,110,75,70,70,70,80,75,70,70,80,85,95]
    durations = [round(ms/10)*10 for ms in durations]
    if seal:
        export_effect_frames(output,effect_frames,durations)
    stats = save_gif(frames,output/"conjuracao-na-mata.gif",durations)
    frames[12].save(output/"disparo-na-mata.png")
    if revised:
        details = Image.new("RGB",(640,240))
        # Mostra carga, clarão, voo e dissipação com o mesmo recorte da câmera.
        for cell,index in enumerate((7,12,15,20)):
            crop = frames[index].crop((88,144,408,264))
            details.paste(crop,(cell%2*320,cell//2*120))
        details.save(output/"magia-em-quatro-momentos.png")
    if ancestral:
        beats = Image.new("RGB",(1280,720))
        # Prancha da cena inteira para mostrar escala e distância entre o lançamento e o impacto.
        for cell,index in enumerate((6,11,13,18) if portal else (9,12,17,21)):
            beats.paste(frames[index],(cell%2*640,cell//2*360))
        beats.save(output/"chama-ancestral-quatro-momentos.png")
    if seal:
        detail = Image.new("RGB",(640,240))
        # Registra a abertura, os setores completos, o pulso e o brilho residual na mesma escala.
        for cell,index in enumerate((3,8,14,19)):
            detail.paste(frames[index].crop((168,239,488,359)),(cell%2*320,cell//2*120))
        detail.save(output/"invocacao-em-quatro-momentos.png")
    board = Image.new("RGBA",(6*SIZE,SIZE),"#121923")
    # Mostra extremos e intermediários na mesma escala para revisar silhueta e pés sem o efeito.
    for column,index in enumerate((0,4,6,9,12,16)):
        board.alpha_composite(cels[index],(column*SIZE,0))
    board.resize((board.width*2,board.height*2),Image.Resampling.NEAREST).save(output/"movimento-sem-efeitos.png")
    sheet = Image.new("RGBA",(SIZE*6,SIZE*4))
    # Publica a grade de cels em ordem de leitura para inspeção de todos os quadros do personagem.
    for index, body in enumerate(cels):
        sheet.alpha_composite(body,((index%6)*SIZE,(index//6)*SIZE))
    sheet.save(output/"cels-contato.png")
    if continuity:
        review = Image.new("RGBA",sheet.size,"#121923")
        review.alpha_composite(sheet)
        captions = ImageDraw.Draw(review)
        # Numera as células na ordem do GIF para localizar problemas sem alterar a folha RGBA.
        for index in range(len(cels)):
            captions.text(((index%6)*SIZE+12,(index//6)*SIZE+10),
                          f"Q{index+1:02d}",fill="#e6bf71")
        review.save(output/"revisao-numerada.png")
    if touchups:
        previous = Image.open(GALLERY/"animacao-corporal-v9/cels-contato.png").convert("RGBA")
        comparison = Image.new("RGBA",(5*SIZE,2*(SIZE+22)),"#121923")
        captions = ImageDraw.Draw(comparison)
        # Alinha os cinco cels solicitados em colunas com a v9 acima e a v10 abaixo.
        for column, number in enumerate(FRAME_REPAIRS):
            index = number-1
            x,y = (index%6)*SIZE,(index//6)*SIZE
            comparison.alpha_composite(previous.crop((x,y,x+SIZE,y+SIZE)),(column*SIZE,22))
            comparison.alpha_composite(cels[index],(column*SIZE,SIZE+44))
            captions.text((column*SIZE+12,9),f"Q{number:02d} / v9",fill="#e6bf71")
            captions.text((column*SIZE+12,SIZE+31),f"Q{number:02d} / v10",fill="#9ae6b0")
        comparison.save(output/"comparacao-cinco-quadros.png")
    stats["cels_corporais_distintos"] = len({hashlib.sha256(cel.tobytes()).digest() for cel in cels})
    RUN.mkdir(parents=True, exist_ok=True)
    suffix = "-v13" if seal else "-v12" if portal else "-v11" if ancestral else "-v10" if touchups else "-v9" if continuity else "-v8" if revised else ""
    comfy.write_json(RUN / f"composicao{suffix}.json", stats)
    print(stats)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--v8", action="store_true")
    parser.add_argument("--v9", action="store_true")
    parser.add_argument("--v10", action="store_true")
    parser.add_argument("--v11", action="store_true")
    parser.add_argument("--v12", action="store_true")
    parser.add_argument("--v13", action="store_true")
    args = parser.parse_args()
    if args.generate:
        generate_inbetweens()
    else:
        portal = args.v12 or args.v13
        build(args.v8 or args.v9 or args.v10 or args.v11 or portal,
              args.v9 or args.v10 or args.v11 or portal,
              args.v10 or args.v11 or portal,args.v11 or portal,portal,args.v13)
