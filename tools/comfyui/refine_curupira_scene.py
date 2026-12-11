"""Refina três poses do Curupira no ComfyUI local e compõe a cena de revisão."""

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_curupira_vfx as effects
from animate_curupira_body import save_gif
import calibrate_guardioes as comfy
from run_curupira_pose import upload_image

ROOT = Path(__file__).resolve().parents[2]
GALLERY = effects.PARENT.parent
RAW = ROOT / "target/comfyui-curupira-mata-v6-r2"
OUT = GALLERY / "animacao-corporal-v6"
POSES = {
    "repouso": "relaxed low open hands, both arms relaxed by hips",
    "carga": "two cupped hands facing inward, bent elbows, deliberate casting anticipation",
    "disparo": "one arm reaches left, open palm, other hand guards chest, planted lunge",
}
EYES = {
    "repouso": (358, 187, 420, 212),
    "carga": (332, 190, 397, 219),
    "disparo": (298, 203, 369, 229),
}


def generate(reference, prepare_only=False):
    """Usa reference, caminho do JPG local, para pedir três poses de 768 px com recorte RGBA.
    Grava grafos e recibos em RAW, envia imagens apenas à porta local 8188 e propaga falhas.
    Quando prepare_only é verdadeiro, prepara as entradas sem colocar novos trabalhos na fila.
    """
    RAW.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    comfy.BASE = "http://127.0.0.1:8188"
    comfy.OUTPUT = RAW
    source = Image.open(reference).convert("RGB")
    w, h = source.size
    visual = source.crop((round(w*.794), round(h*.363), round(w*.95), round(h*.734)))
    visual.save(RAW / "referencia-visual.png")
    identity = upload_image(RAW / "referencia-visual.png", "tokibi-curupira-v6-identidade.png")
    sheet = Image.open(GALLERY / "animacao-corporal-v5/poses-chave.png").convert("RGBA")
    template = (GALLERY / "pose-cast-768-ip45-cn90-l00-cfg40-img55.api.json").read_text(encoding="utf-8")
    # Enquadra os três cels na mesma escala e gera um grafo independente por pose.
    # Limites medidos nas faixas transparentes da prancha de 2172 px, com folga para os dedos.
    spans = ((0, 724), (724, 1350), (1350, 2172))
    for (left, right), (name, gesture) in zip(spans, POSES.items()):
        if (RAW / f"{name}.attempt.json").exists():
            continue
        cel = sheet.crop((left, 0, right, sheet.height))
        cel = cel.resize((round(cel.width*606/sheet.height), 606), Image.Resampling.LANCZOS)
        init = Image.new("RGBA", (768, 768), "white")
        init.alpha_composite(cel, ((768-cel.width)//2, 82))
        init.convert("RGB").save(RAW / f"guia-{name}.png")
        guide = upload_image(RAW / f"guia-{name}.png", f"tokibi-curupira-v6-{name}.png")
        graph = json.loads(template)
        # Remove os nodes do OpenPose porque o cel de referência já define a posição do corpo.
        for key in ("23", "24", "25", "26"):
            del graph[key]
        graph["21"]["inputs"]["image"] = identity
        graph["22"]["inputs"].update(weight=0.28, end_at=1.0)
        graph["27"] = {"class_type":"LoadImage", "inputs":{"image":guide}}
        graph["5"]["inputs"]["pixels"] = ["27", 0]
        graph["11"]["inputs"].update(strength_model=0.24, strength_clip=0.24)
        graph["3"]["inputs"].update(steps=24, cfg=4.5, denoise=0.22, positive=["6",0], negative=["7",0])
        graph["6"]["inputs"]["text"] = (
            "1boy, solo, male focus, full body, detailed hi-bit pixel art sprite, sharp dark ink contours, "
            "spiky crimson copper red hair, (glowing amber eyes:1.25), pointed ears, confident smile, "
            "layered fern leaf mantle in deep forest green, brown leather belt, gold wrist bracers, bare feet, "
            f"{gesture}, same character proportions, clean solid white background, studio isolation, empty hands"
        )
        graph["7"]["inputs"]["text"] += ", magic effect, flame, particles, green eyes, detached arms, twisted wrists"
        graph["28"] = {"class_type":"RMBG", "inputs":{"image":["8",0], "model":"RMBG-2.0", "process_res":768,
                        "sensitivity":1.0, "mask_blur":0, "mask_offset":0, "invert_output":False,
                        "refine_foreground":True, "unload_model":True, "background":"Alpha",
                        "background_color":"#222222"}}
        graph["9"]["inputs"].update(filename_prefix=f"tokibi_calibration/curupira-v6-{name}", images=["28",0])
        comfy.write_json(RAW / f"{name}.api.json", graph)
    if not prepare_only:
        comfy.run(list(POSES))


def amber_eyes(sprite, box):
    """Ajusta a cor verde dos olhos na caixa box (x inicial, y inicial, x final, y final em px).
    Lê sprite RGBA de 768 px e devolve uma cópia com alfa, luminosidade e reflexos preservados.
    """
    patch = sprite.crop(box)
    hsv = np.array(patch.convert("HSV"))
    hue, saturation, _ = hsv.transpose(2, 0, 1)
    green = (hue >= 43) & (hue <= 131) & (saturation >= 42)
    hue[green] = 29
    saturation[green] = np.maximum(saturation[green], 110)
    corrected = Image.fromarray(hsv, mode="HSV").convert("RGBA")
    corrected.putalpha(patch.getchannel("A"))
    result = sprite.copy()
    result.paste(corrected, box[:2], Image.fromarray(green))
    return result


def compose():
    """Monta 24 quadros de cena com os três recortes RGBA coletados em RAW.
    Grava PNGs e GIF de revisão em OUT e propaga falhas de leitura ou gravação.
    """
    OUT.mkdir(parents=True, exist_ok=True)
    background = Image.open(ROOT / "target/comfyui-calibration-20261128/mata_lora_16_9_0.png")
    background = background.convert("RGB").resize((640, 360), Image.Resampling.BOX)
    origin = (212, 145)
    fire_anchors = {"carga": (282, 232), "disparo": (247, 218)}
    contact = {"repouso": (274, 371), "carga": (277, 381), "disparo": (273, 396)}
    sprites = {}
    poses = Image.new("RGBA", (648, 216), "#0B0E11")
    # Mantém o enquadramento de geração ao reunir os três desenhos na mesma escala.
    for index, name in enumerate(POSES):
        with Image.open(RAW / f"{name}_9_0.png") as image:
            if image.mode != "RGBA":
                raise ValueError(f"Recorte sem alfa retornado pelo ComfyUI: {name}")
            sprite = amber_eyes(image, EYES[name]).resize((216, 216), Image.Resampling.NEAREST)
        sprite.putalpha(sprite.getchannel("A").point([0]*144 + [255]*112))
        sprites[name] = sprite
        sprite.save(OUT / f"curupira-{name}.png")
        poses.alpha_composite(sprite, (index*216, 0))
    poses.save(OUT / "poses-chave.png")
    frames = []
    sequence = ["repouso"]*5 + ["carga"]*5 + ["disparo"]*8 + ["carga"]*4 + ["repouso"]*2
    # Os 24 quadros sustentam repouso, carga, disparo e recuperação com chama e ambiente em fase própria.
    for index, name in enumerate(sequence):
        anchor = fire_anchors.get(name)
        energy = 0
        if name == "carga":
            energy = .28 + (index-5)*.10 if index < 10 else max(.08, .48-(index-18)*.12)
        elif name == "disparo":
            energy = 1.08 - (index-10)*.075
        lit = effects.add_light(background, anchor, energy*.75, protect_face=False) if anchor else background
        stage = lit.convert("RGBA")
        shadows = Image.new("RGBA", stage.size)
        shade = ImageDraw.Draw(shadows)
        left_foot, right_foot = contact[name]
        shade.ellipse((left_foot-8, 327, right_foot+3, 336), fill=(5, 12, 18, 110))
        stage.alpha_composite(shadows)
        stage.alpha_composite(sprites[name], origin)
        if anchor:
            flame, _ = effects.flame_frame(index)
            width, height = round(44*energy), round(59*energy)
            flame = flame.resize((width, height), Image.Resampling.NEAREST)
            stage.alpha_composite(flame, (anchor[0]-width//2, anchor[1]-round(height*.87)))
        draw = ImageDraw.Draw(stage)
        # Quatro vaga-lumes acompanham o ciclo do ambiente longe da silhueta.
        for fly, (x, y) in enumerate(((145,130),(449,137),(486,232),(380,284))):
            phase = math.tau*index/24 + fly
            position = (x+round(7*math.sin(phase)), y+round(5*math.cos(phase)))
            draw.point(position, fill="#78CE9A" if math.sin(phase) > -.1 else "#315851")
        frames.append(stage.convert("RGB"))
    # As duas saídas estáticas registram a cena completa e os quatro instantes do ciclo.
    frames[12].save(OUT / "disparo-na-mata.png")
    board = Image.new("RGB", (1280, 720))
    # Registra os quatro atos em leitura esquerda–direita, cima–baixo.
    for cell, index in enumerate((0, 8, 12, 20)):
        board.paste(frames[index], ((cell%2)*640, (cell//2)*360))
    board.save(OUT / "cena-quatro-atos.png")
    durations = [100]*5 + [90]*5 + [70]*5 + [90]*3 + [70]*4 + [90]*2
    print(json.dumps(save_gif(frames, OUT / "conjuracao-na-mata.gif", durations)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, help="JPG local dos Guardiões")
    parser.add_argument("--prepare-only", action="store_true", help="Prepara os grafos sem colocar trabalhos na fila")
    args = parser.parse_args()
    if args.reference:
        generate(args.reference, args.prepare_only)
    else:
        compose()
