"""Prepara referência preservada, mapas OpenPose e grafos API de poses do Curupira.

O ajuste da chama é cromático e localizado; não redesenha o personagem aprovado.
Os mapas são poses-chave manuais e os grafos ainda exigem geração/curadoria.
"""

import json
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "target/comfyui-calibration-20261128"
OUT = ROOT / "previews-pixel-arts/tokibi-guardioes-brasil-arts/comfyui-calibracao"


def prepare_reference():
    """Lê o recorte original em RAW, remapeia somente a chama na máscara fixa
    e salva alfa/RGB/máscara. Sem parâmetros; preserva exatamente o restante,
    incluindo cabelo e braceletes. Retorna o total de pixels alterados.
    """
    source = Image.open(RAW / "curupira-original-approved.png").convert("RGBA")
    result = source.copy()
    mask = Image.new("L", source.size, 0)
    roi = Image.new("L", source.size, 0)
    ImageDraw.Draw(roi).polygon([(125, 120), (305, 120), (355, 465), (340, 495), (135, 480), (85, 285)], fill=255)
    palette = ["#005B48", "#008C70", "#00B894", "#5EE9A8", "#D9FFE9"]
    ramp = [tuple(bytes.fromhex(color[1:])) for color in palette]
    changed = 0
    # Percorre só a região da chama e aceita pixels amarelo/verde saturados; termina no limite fixo da ROI.
    for y in range(120, 496):
        for x in range(85, 356):
            red, green, blue, alpha = source.getpixel((x, y))
            if roi.getpixel((x, y)) and alpha and green > blue * 1.3 and green > 65 and red > blue:
                # A média separa amarelo saturado de branco; o máximo apagaria quase todo o volume.
                value = (red + green + blue) / 3
                level = 0 if value < 80 else 1 if value < 110 else 2 if value < 160 else 3 if value < 215 else 4
                result.putpixel((x, y), (*ramp[level], alpha))
                mask.putpixel((x, y), 255)
                changed += 1
    result.save(RAW / "curupira-reference-alpha.png")
    mask.save(RAW / "curupira-flame-mask.png")
    white = Image.new("RGBA", result.size, "white")
    white.alpha_composite(result)
    white.convert("RGB").save(RAW / "curupira-reference-rgb.png")
    OUT.mkdir(parents=True, exist_ok=True)
    result.save(OUT / "curupira-chama-esmeralda.png")
    # A diferença fora da máscara deve ser vazia; essa propriedade protege o visual aprovado.
    for y in range(source.height):
        for x in range(source.width):
            if not mask.getpixel((x, y)):
                assert source.getpixel((x, y)) == result.getpixel((x, y))
    (RAW / "reference-color-check.json").write_text(json.dumps({"changed_pixels": changed, "outside_mask_unchanged": True, "method": "remapeamento_cromatico_localizado", "ramp": palette}, indent=2), encoding="utf-8")
    return changed


def draw_pose(name, points):
    """Desenha `points` (entrada lista COCO de 18 pares x/y em px no canvas
    768²) em `name` (entrada ID interno). Salva mapa RGB sobre preto em RAW;
    os pontos são manuais e não expressam orientação fina de mãos ou dedos.
    """
    limbs = [(1,2),(1,5),(2,3),(3,4),(5,6),(6,7),(1,8),(8,9),(9,10),(1,11),(11,12),(12,13),(1,0),(0,14),(14,16),(0,15),(15,17)]
    colors = [(255,0,0),(255,85,0),(255,170,0),(255,255,0),(170,255,0),(85,255,0),(0,255,0),(0,255,85),(0,255,170),(0,255,255),(0,170,255),(0,85,255),(0,0,255),(85,0,255),(170,0,255),(255,0,255),(255,0,170),(255,0,85)]
    image = Image.new("RGB", (768, 768), "black")
    draw = ImageDraw.Draw(image)
    # Liga apenas as articulações fixas da topologia COCO; a lista finita impede segmentos adicionais.
    for index, (first, last) in enumerate(limbs):
        draw.line([points[first], points[last]], fill=colors[index], width=5)
    # Marca as 18 articulações com o código cromático esperado pelo controle de pose.
    for index, (x, y) in enumerate(points):
        draw.ellipse((x-4,y-4,x+4,y+4), fill=colors[index])
    image.save(RAW / f"pose-{name}.png")


def prepare_graph(name, pose_prompt):
    """Cria o grafo da pose `name` (entrada ID controlado) e acrescenta
    `pose_prompt` (entrada descrição artística fixa). Salva JSON em RAW e OUT;
    não envia rede nem afirma consistência antes de gerar e revisar a imagem.
    """
    graph = json.loads((RAW / "curupira_lora_38.api.json").read_text(encoding="utf-8"))
    graph["5"]["inputs"].update(width=768, height=768)
    graph["6"]["inputs"]["text"] = "1boy, male focus, solo, full body, spiky copper-red hair, pointed ears, amber eyes, short fern-leaf mantle, layered leaf tunic, bare legs, barefoot, gold wrist armlets, " + pose_prompt + ", small emerald green flame, white background, clean studio isolation, detailed pixel art, crisp dark outlines, rich shading"
    graph["7"]["inputs"]["text"] += ", trousers, pants, long robe, sword, staff, weapon, yellow flame"
    graph["20"] = {"class_type":"IPAdapterUnifiedLoader", "inputs":{"model":["11",0],"preset":"PLUS (high strength)"}}
    graph["21"] = {"class_type":"LoadImage", "inputs":{"image":"tokibi-calibration-20261128-reference.png"}}
    graph["22"] = {"class_type":"IPAdapterAdvanced", "inputs":{"model":["20",0],"ipadapter":["20",1],"image":["21",0],"weight":0.65,"weight_type":"linear","combine_embeds":"concat","start_at":0.0,"end_at":0.8,"embeds_scaling":"V only"}}
    graph["23"] = {"class_type":"LoadImage", "inputs":{"image":f"tokibi-calibration-20261128-pose-{name}.png"}}
    graph["24"] = {"class_type":"ControlNetLoader", "inputs":{"control_net_name":"xinsir_openpose_sdxl_1.0.safetensors"}}
    graph["25"] = {"class_type":"ControlNetApplyAdvanced", "inputs":{"positive":["6",0],"negative":["7",0],"control_net":["24",0],"image":["23",0],"strength":0.75,"start_percent":0.0,"end_percent":0.8}}
    graph["3"]["inputs"].update(model=["22",0],positive=["25",0],negative=["25",1],sampler_name="dpmpp_2m",scheduler="karras")
    graph["8"] = {"class_type":"VAEDecodeTiled","inputs":{"samples":["3",0],"vae":["4",2],"tile_size":512,"overlap":64,"temporal_size":64,"temporal_overlap":8}}
    graph["9"]["inputs"]["filename_prefix"] = f"tokibi_calibration/pose-{name}"
    content = json.dumps(graph, ensure_ascii=False, indent=2)
    (RAW / f"pose-{name}.api.json").write_text(content, encoding="utf-8")
    (OUT / f"pose-{name}.api.json").write_text(content, encoding="utf-8")


if __name__ == "__main__":
    print(json.dumps({"changed_pixels":prepare_reference()}))
    base = [(392,173),(385,235),(340,245),(310,325),(330,385),(422,247),(465,325),(445,385),(357,405),(320,535),(290,675),(403,405),(445,535),(480,675),(380,165),(401,165),(365,175),(418,175)]
    poses = {"idle": (base, "relaxed standing pose, hands lowered"), "cast": (base.copy(), "casting pose, one arm extended with open palm"), "walking": (base.copy(), "walking step, one leg forward, opposite arm forward"), "turn": (base.copy(), "side view, turning toward the left"), "sleeping": (base.copy(), "curled up sleeping on the ground, eyes closed")}
    poses["cast"][0][3:5] = [(265,270),(205,245)]
    poses["walking"][0][3:5] = [(300,300),(275,355)]
    poses["walking"][0][6:8] = [(465,300),(500,340)]
    poses["walking"][0][9:11] = [(315,535),(235,650)]
    poses["walking"][0][12:14] = [(460,520),(520,650)]
    poses["turn"][0][:] = [(365,175),(390,235),(375,245),(365,320),(350,385),(405,247),(410,325),(395,385),(380,405),(375,540),(365,675),(405,405),(420,535),(435,675),(358,167),(370,166),(350,177),(389,177)]
    poses["sleeping"][0][:] = [(260,550),(315,565),(310,548),(285,580),(260,575),(320,580),(300,610),(270,605),(450,580),(480,635),(365,650),(455,610),(470,655),(350,670),(253,544),(265,544),(240,552),(280,552)]
    # Prepara cinco famílias de poses-chave; cada uma permanece independente para curadoria posterior.
    for name, (points, prompt) in poses.items():
        draw_pose(name, points)
        prepare_graph(name, prompt)
