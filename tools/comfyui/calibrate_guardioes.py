"""Executa uma matriz pequena e retomável de arte no ComfyUI exclusivamente local.

Os grafos e resultados são evidências de produção artística, fora do runtime Tokibi.
Não instala modelos, não reinicia o servidor e nunca interrompe trabalhos de terceiros.
"""

import argparse
import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

# O Python portable usa ._pth e não acrescenta automaticamente a pasta deste script.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comfy_client import build_workflow_payload

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "target/comfyui-calibration-20261128"
BASE = "http://127.0.0.1:8188"
POS_CHAR = """1boy, male focus, solo, full body, Brazilian forest spirit,
three-quarter view, confident grin, pointed ears,
(copper-red spiky hair:1.15), amber eyes,
layered fern-leaf mantle, green leaf tunic, golden wrist armlets,
barefoot, one open palm raised,
(a small emerald-green magical flame hovering above his palm:1.30),
green flame silhouette, pale mint flame core,
subtle green light on the nearby fingers,
simple solid white background, clean studio isolation, centered,
detailed pixel art, fine pixel clusters, crisp dark contours,
rich multi-tone shading, dark fantasy RPG character, masterpiece, best quality"""
NEG_CHAR = """worst quality, low quality, bad anatomy, extra fingers, extra limbs,
duplicate character, cropped feet, cropped hair, green hair, burning hair,
oversized flame, magic circle, circular aura, glowing ring, ground shadow,
forest, scenery, pedestal, shoes, boots, 3d render, photograph, vector art,
watercolor, coarse pixel blocks, text, watermark, border"""
POS_BG = """empty environment, no people, Brazilian Atlantic rainforest at night,
ancient moss-covered stone ruins, twisted trunks, layered fern fronds and bromeliads,
dark foreground foliage framing an open central clearing,
three distinct depth planes, quiet space for a foreground character,
deep midnight blue and dark petrol-teal sky, thin crescent moon in the upper right,
localized pale teal moonlight, restrained emerald fireflies,
finely detailed dark fantasy RPG background, small controlled texture clusters,
rich multi-tone shading, crisp silhouettes, restrained highlights, masterpiece, best quality"""
NEG_BG = """people, character, animal, text, border, interface, daylight, sunrise,
sunset, overexposed sky, full moon, giant glowing orb, broad moon halo,
bright horizontal fog band, white horizon stripe, heavy bloom, light beams,
thick luminous mist, coarse pixel blocks, chunky pixels, flat vector art,
photograph, 3d render, blurry foliage"""


def request_json(endpoint, payload=None):
    """Consulta a API fixa local; `endpoint` é entrada interna relativa e `payload`
    é um objeto JSON opcional enviado por POST. Retorna JSON (ou {} para corpo
    vazio, como em /free), propaga erro HTTP
    e limita a espera a 30 s; não aceita URL externa como endpoint.
    """
    if not endpoint.startswith("/") or "://" in endpoint:
        raise ValueError("ENDPOINT_INVALIDO")
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(BASE + endpoint, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as response:
        if not response.url.startswith(BASE + "/"):
            raise ValueError("REDIRECIONAMENTO_INVALIDO")
        content = response.read()
        return json.loads(content) if content.strip() else {}


def write_json(path, value):
    """Persiste `value` (entrada JSON) em `path` (entrada Path sob target), com
    substituição atômica. Grafos já submetidos são imutáveis. O chamador mantém
    os objetos; erro de disco ou divergência de grafo é propagado.
    """
    if path.name.endswith(".api.json") and path.with_name(path.name.replace(".api.json", ".receipt.json")).exists() and path.exists():
        if json.loads(path.read_text(encoding="utf-8")) != value:
            raise ValueError("GRAFO_JA_SUBMETIDO_DIVERGENTE")
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(path)


def prepare(pixel_refinement=False):
    """Cria sete grafos determinísticos em target; sem rede. `pixel_refinement`
    (entrada bool) prepara só uma variação adicional com estilo explícito no início.
    Retorna IDs da matriz e preserva recibos/resultados de execuções anteriores.
    """
    OUTPUT.mkdir(parents=True, exist_ok=True)
    jobs = []
    # Percorre as duas famílias e seus pesos finitos, produzindo exatamente sete grafos.
    for family, weights in [("mata", [0, 0.12, 0.16, 0.20]), ("curupira", [0.30, 0.38, 0.46])]:
        character = family == "curupira"
        template_name = "sdxl_guardian_cutout.json" if character else "sdxl_scene_bg.json"
        template = json.loads((Path(__file__).parent / "workflows" / template_name).read_text(encoding="utf-8"))
        # Cada peso gera um ID estável para permitir retomada sem reenviar trabalhos concluídos.
        for weight in weights:
            job = f"{family}_lora_{round(weight * 100):02d}"
            graph = build_workflow_payload(
                template, checkpoint="animagine-xl-3.1.safetensors",
                positive_prompt=POS_CHAR if character else POS_BG,
                negative_prompt=NEG_CHAR if character else NEG_BG,
                width=896 if character else 1024, height=896 if character else 576,
                seed=240314 if character else 140301, steps=22 if character else 20,
                cfg=6.0 if character else 5.5, filename_prefix=f"tokibi_calibration/{job}",
                lora_name="pixel-art-xl.safetensors" if weight else None,
                lora_strength=weight, disable_rmbg=True,
            )
            graph["3"]["inputs"].update(sampler_name="euler_ancestral" if character else "dpmpp_2m", scheduler="normal" if character else "karras")
            write_json(OUTPUT / f"{job}.api.json", graph)
            jobs.append(job)
    if pixel_refinement:
        graph = json.loads((OUTPUT / "mata_lora_16.api.json").read_text(encoding="utf-8"))
        graph["6"]["inputs"]["text"] = "detailed high-bit pixel art landscape, precise small pixel clusters, game background, " + POS_BG
        graph["9"]["inputs"]["filename_prefix"] = "tokibi_calibration/mata_pixel_16"
        write_json(OUTPUT / "mata_pixel_16.api.json", graph)
        return ["mata_pixel_16"]
    write_json(OUTPUT / "matrix.json", {"jobs": jobs, "created_utc": datetime.now(timezone.utc).isoformat()})
    return jobs


def run(jobs):
    """Envia e coleta `jobs` (entrada lista de IDs internos), um por vez.
    Recibos persistidos impedem repetição automática; timeout de 900 s por item
    preserva o trabalho no servidor e não cancela a fila. Retorna sem valor.
    """
    write_json(OUTPUT / "system-before.json", request_json("/system_stats"))
    # Executa sequencialmente os IDs finitos, reaproveitando o prompt_id de cada recibo.
    for job in jobs:
        receipt_path = OUTPUT / f"{job}.receipt.json"
        if receipt_path.exists():
            receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        else:
            attempt = OUTPUT / f"{job}.attempt.json"
            if attempt.exists():
                raise RuntimeError("ENVIO_SEM_RECIBO_EXIGE_CONFERENCIA:" + job)
            queue = request_json("/queue")
            if queue["queue_running"] or queue["queue_pending"]:
                raise RuntimeError("FILA_OCUPADA_POR_OUTRA_OPERACAO")
            graph = json.loads((OUTPUT / f"{job}.api.json").read_text(encoding="utf-8"))
            # Uma falha de conexão após o POST não autoriza repetir um envio possivelmente aceito.
            write_json(attempt, {"stage": "submission_started", "utc": datetime.now(timezone.utc).isoformat()})
            receipt = request_json("/prompt", {"prompt": graph, "client_id": "tokibi-calibration-20261128"})
            write_json(receipt_path, receipt)
        prompt_id = receipt["prompt_id"]
        print(json.dumps({"job": job, "stage": "submitted", "prompt_id": prompt_id}), flush=True)
        started = time.monotonic()
        # Consulta somente este prompt até conclusão, falha ou limite de 900 s; não altera a fila.
        while time.monotonic() - started < 900:
            history = request_json("/history/" + urllib.parse.quote(prompt_id))
            if prompt_id in history:
                result = history[prompt_id]
                write_json(OUTPUT / f"{job}.history.json", result)
                if result.get("status", {}).get("status_str") != "success":
                    raise RuntimeError("GERACAO_NAO_CONCLUIDA_COM_SUCESSO:" + job)
                # Baixa apenas saídas de imagem do trabalho confirmado, usando nome local controlado.
                for node_id, output in result.get("outputs", {}).items():
                    for index, item in enumerate(output.get("images", [])):
                        query = urllib.parse.urlencode({key: item[key] for key in ("filename", "subfolder", "type")})
                        with urllib.request.urlopen(BASE + "/view?" + query, timeout=60) as response:
                            (OUTPUT / f"{job}_{node_id}_{index}.png").write_bytes(response.read())
                print(json.dumps({"job": job, "stage": "success", "elapsed_s": round(time.monotonic() - started, 2)}), flush=True)
                break
            time.sleep(5)
        else:
            raise TimeoutError("LIMITE_DE_ESPERA:" + job)
    write_json(OUTPUT / "system-after.json", request_json("/system_stats"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", action="store_true", help="Envia a matriz ao servidor local; sem esta opção apenas prepara os grafos.")
    parser.add_argument("--pixel-refinement", action="store_true", help="Prepara somente um teste adicional com estilo pixel art explícito no início do prompt.")
    args = parser.parse_args()
    matrix = prepare(args.pixel_refinement)
    if args.run:
        run(matrix)
    else:
        print(json.dumps({"jobs": matrix, "network": False}))
