"""Executa uma pose-chave no servidor auxiliar local, preservando o servidor 8188."""

import argparse
import json
import sys
import urllib.request
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calibrate_guardioes as calibration


def upload_image(path, name):
    """Envia `path` (entrada PNG artístico local) como `name` (entrada nome
    interno controlado) ao ComfyUI em loopback 8189. Retorna o nome confirmado;
    sobrescreve somente a entrada de calibração de mesmo nome, sem apagar arquivos.
    """
    boundary = uuid.uuid4().hex
    prefix = f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="{name}"\r\nContent-Type: image/png\r\n\r\n'.encode()
    suffix = f'\r\n--{boundary}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{boundary}--\r\n'.encode()
    request = urllib.request.Request(calibration.BASE + "/upload/image", data=prefix + path.read_bytes() + suffix, headers={"Content-Type": "multipart/form-data; boundary=" + boundary})
    with urllib.request.urlopen(request, timeout=30) as response:
        result = json.load(response)
    return ((result.get("subfolder", "") + "/") if result.get("subfolder") else "") + result["name"]


def execute(name, size, ip_weight, control_weight=0.75, lora_weight=0.38, cfg=6.0, img2img_denoise=None):
    """Gera `name` (entrada ID dentre cinco poses), com canvas quadrado `size`
    (entrada 640/768/896 px), `ip_weight`, `control_weight`, `lora_weight`
    (entradas 0..1.2) e `cfg` (entrada 1..10). Reutiliza recibos de
    configuração idêntica, salva evidências em subpasta própria e propaga falhas.
    `img2img_denoise` (entrada float opcional, 0..1) usa a referência como
    latente inicial quando presente; None inicia de ruído e permite grandes mudanças.
    """
    if not all(0 <= weight <= 1.2 for weight in (ip_weight, control_weight, lora_weight)) or not 1 <= cfg <= 10:
        raise ValueError("PARAMETRO_FORA_DO_LIMITE")
    raw = calibration.OUTPUT
    calibration.BASE = "http://127.0.0.1:8189"
    info = calibration.request_json("/object_info")
    if "IPAdapterAdvanced" not in info:
        raise RuntimeError("IPADAPTER_INDISPONIVEL")
    graph = json.loads((raw / f"pose-{name}.api.json").read_text(encoding="utf-8"))
    graph["21"]["inputs"]["image"] = upload_image(raw / "curupira-reference-rgb.png", "tokibi-calibration-20261128-reference.png")
    # Disponibiliza as cinco entradas da bancada, mesmo quando somente uma pose será executada.
    for pose in ("idle", "walking", "turn", "cast", "sleeping"):
        uploaded = upload_image(raw / f"pose-{pose}.png", f"tokibi-calibration-20261128-pose-{pose}.png")
        if pose == name:
            graph["23"]["inputs"]["image"] = uploaded
    graph["5"]["inputs"].update(width=size, height=size)
    graph["22"]["inputs"]["weight"] = ip_weight
    graph["25"]["inputs"]["strength"] = control_weight
    graph["25"]["inputs"]["end_percent"] = 0.9 if control_weight > 0.75 else 0.8
    graph["11"]["inputs"].update(strength_model=lora_weight, strength_clip=lora_weight)
    graph["3"]["inputs"]["cfg"] = cfg
    job = f"pose-{name}-{size}-ip{round(ip_weight*100):02d}-cn{round(control_weight*100):02d}-l{round(lora_weight*100):02d}-cfg{round(cfg*10):02d}"
    if img2img_denoise is not None:
        if not 0 <= img2img_denoise <= 1:
            raise ValueError("DENOISE_FORA_DO_LIMITE")
        graph["26"] = {"class_type":"ImageScale","inputs":{"image":["21",0],"upscale_method":"area","width":size,"height":size,"crop":"disabled"}}
        graph["5"] = {"class_type":"VAEEncode","inputs":{"pixels":["26",0],"vae":["4",2]}}
        graph["3"]["inputs"]["denoise"] = img2img_denoise
        job += f"-img{round(img2img_denoise*100):02d}"
    graph["9"]["inputs"]["filename_prefix"] = f"tokibi_calibration/{job}"
    calibration.OUTPUT = raw / "pose-run"
    calibration.OUTPUT.mkdir(exist_ok=True)
    calibration.write_json(calibration.OUTPUT / f"{job}.api.json", graph)
    calibration.run([job])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", choices=["idle","walking","turn","cast","sleeping"], default="cast")
    parser.add_argument("--size", type=int, choices=[640,768,896], default=768)
    parser.add_argument("--ip-weight", type=float, default=0.65)
    parser.add_argument("--control-weight", type=float, default=0.75)
    parser.add_argument("--lora-weight", type=float, default=0.38)
    parser.add_argument("--cfg", type=float, default=6.0)
    parser.add_argument("--img2img-denoise", type=float, default=None)
    args = parser.parse_args()
    execute(args.name, args.size, args.ip_weight, args.control_weight, args.lora_weight, args.cfg, args.img2img_denoise)
