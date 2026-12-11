"""Prepara e executa o primeiro passe de conceito do Lobo-Guará no ComfyUI."""

from __future__ import annotations

import argparse
import json
import time
import uuid
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from PIL import Image


ROOT = Path(__file__).resolve().parents[2]
ART_DIR = ROOT / "previews-pixel-arts" / "tokibi-guardioes-brasil-arts" / "lobo-guara-conceito-v1"
TARGET_DIR = ROOT / "target" / "lobo-guara-conceito-v1" / "comfy"
SOURCE_IMAGE = ART_DIR / "lobo-guara-mago-rpg-v1-fonte-editada.png"
REFERENCE_IMAGE = ART_DIR / "referencia-comfy-640x960.png"
WORKFLOW_FILE = ART_DIR / "lobo-guara-comfy.api.json"

POSITIVE_PROMPT = (
    "masterpiece, best quality, solo, one anthropomorphic maned wolf forest mage, "
    "upright bipedal canid, full body, elegant slender long-legged silhouette, "
    "three-quarter view, long narrow wolf muzzle, two very large upright ears "
    "clearly visible above the hat brim, russet copper-orange fur, charcoal black "
    "dorsal mane and lower legs, pale cream chest and throat, long bushy tail with "
    "dark tip, alert calm guardian expression, closed mouth, dark floppy pointed "
    "wizard hat fitted between the ears, deep obsidian traveling cloak with restrained "
    "antique-gold edging and one emerald brooch, layered forest mantle, one raised "
    "gloved paw presenting a compact emerald spiral spell orb, controlled small green "
    "sparks, refined Brazilian folklore RPG character, Hi-Bit 32-bit dark fantasy "
    "pixel art, polished indie RPG sprite, fine deliberate pixel clusters, clean dark "
    "pixel outline, rich multi-tone pixel shading, crisp edges, simple solid white "
    "background, clean studio isolation"
)

NEGATIVE_PROMPT = (
    "multiple characters, duplicate body, extra heads, extra limbs, extra tails, "
    "quadruped pose, short legs, cat, fox mask, monstrous snarl, open mouth, huge "
    "teeth, visible fangs, horror, gore, horns, wings, dragon, lizard, extra eyes, "
    "green fur, red fire, broad glow cloud, smoke background, environment, scenery, "
    "floor shadow, portal, text, watermark, border, UI, realistic fur photography, "
    "3d render, smooth vector art, flat anime cel shading, giant 8-bit blocks, "
    "mosaic, blurry, low contrast, cropped hat, cropped tail, cropped feet"
)


def prepare_reference(source: Path, destination: Path) -> dict[str, object]:
    """Encaixa o conceito transparente em fundo branco sem deformar o personagem.

    Parâmetros:
    - `source`: caminho local do PNG RGBA do conceito; permanece somente como entrada.
    - `destination`: caminho local de saída dentro da pasta de artes; é criado ou
      substituído para alimentar o ComfyUI, em 640×960 px.

    Retorno: dimensões originais, retângulo alfa usado e tamanho da imagem enviada.
    Efeitos: grava uma imagem RGB branca de 640×960 px; falha se a fonte não abrir ou
    se não existir uma região visível após filtrar alfa inferior a 128.
    """
    image = Image.open(source).convert("RGBA")
    alpha = image.getchannel("A").point(lambda value: 255 if value >= 128 else 0)
    bounds = alpha.getbbox()
    if bounds is None:
        raise ValueError(f"A imagem não tem pixels visíveis: {source}")

    cropped = image.crop(bounds)
    target_width, target_height = 640, 960
    scale = min(target_width / cropped.width, target_height / cropped.height)
    resized_size = (round(cropped.width * scale), round(cropped.height * scale))
    resized = cropped.resize(resized_size, Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (target_width, target_height), (255, 255, 255))
    position = ((target_width - resized.width) // 2, (target_height - resized.height) // 2)
    canvas.paste(resized.convert("RGB"), position, resized.getchannel("A"))
    destination.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(destination, format="PNG", optimize=True)

    return {
        "source_size": list(image.size),
        "alpha_bounds": list(bounds),
        "reference_size": list(canvas.size),
        "contained_size": list(resized_size),
    }


def build_workflow(input_name: str, seed: int) -> dict[str, dict[str, object]]:
    """Monta o img2img SDXL de baixa intensidade e o recorte RMBG do projeto.

    Parâmetros:
    - `input_name`: nome retornado pelo endpoint local de upload do ComfyUI; válido
      enquanto a imagem continuar na pasta de entrada do ComfyUI.
    - `seed`: semente inteira usada pelo KSampler para reproduzir este passe.

    Retorno: grafo ComfyUI em formato API com entrada 640×960, LoRA a 0,18 e RMBG.
    Efeitos: nenhum; não envia a fila nem altera arquivos por conta própria.
    """
    return {
        "3": {
            "class_type": "KSampler",
            "inputs": {
                "seed": seed,
                "steps": 22,
                "cfg": 5.5,
                "sampler_name": "dpmpp_2m",
                "scheduler": "karras",
                "denoise": 0.20,
                "model": ["11", 0],
                "positive": ["6", 0],
                "negative": ["7", 0],
                "latent_image": ["14", 0],
            },
        },
        "4": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "animagine-xl-3.1.safetensors"}},
        "11": {
            "class_type": "LoraLoader",
            "inputs": {
                "lora_name": "pixel-art-xl.safetensors",
                "strength_model": 0.18,
                "strength_clip": 0.18,
                "model": ["4", 0],
                "clip": ["4", 1],
            },
        },
        "5": {"class_type": "EmptyLatentImage", "inputs": {"width": 640, "height": 960, "batch_size": 1}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"text": POSITIVE_PROMPT, "clip": ["11", 1]}},
        "7": {"class_type": "CLIPTextEncode", "inputs": {"text": NEGATIVE_PROMPT, "clip": ["11", 1]}},
        "8": {"class_type": "VAEDecode", "inputs": {"samples": ["3", 0], "vae": ["4", 2]}},
        "10": {
            "class_type": "RMBG",
            "inputs": {
                "image": ["8", 0],
                "model": "RMBG-2.0",
                "sensitivity": 1.0,
                "process_res": 1024,
                "mask_blur": 0,
                "mask_offset": 0,
                "invert_output": False,
                "refine_foreground": True,
                "unload_model": True,
                "background": "Alpha",
            },
        },
        "9": {"class_type": "SaveImage", "inputs": {"filename_prefix": "lobo_guara_conceito_v1_rgba", "images": ["10", 0]}},
        "12": {"class_type": "SaveImage", "inputs": {"filename_prefix": "lobo_guara_conceito_v1_raw", "images": ["8", 0]}},
        "13": {"class_type": "LoadImage", "inputs": {"image": input_name}},
        "15": {
            "class_type": "ImageScale",
            "inputs": {
                "width": 640,
                "height": 960,
                "crop": "disabled",
                "upscale_method": "bicubic",
                "image": ["13", 0],
            },
        },
        "14": {"class_type": "VAEEncode", "inputs": {"pixels": ["15", 0], "vae": ["4", 2]}},
    }


def request_json(server: str, route: str, payload: dict[str, object] | None = None) -> dict[str, object]:
    """Faz uma chamada JSON restrita ao servidor local de ComfyUI.

    Parâmetros:
    - `server`: endereço HTTP local do ComfyUI, normalmente 127.0.0.1:8188.
    - `route`: rota relativa da API, como `/prompt` ou `/history/<id>`.
    - `payload`: objeto JSON de entrada; nulo seleciona uma chamada GET sem corpo.

    Retorno: objeto JSON de resposta.
    Efeitos: comunica somente com a instância local; propaga erros HTTP/JSON ao chamador.
    """
    server = validate_server(server)
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    request = Request(f"{server}{route}", data=data, headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def validate_server(server: str) -> str:
    """Restringe a origem HTTP do fluxo à instância ComfyUI local autorizada.

    Parâmetros:
    - `server`: URL base fornecida pela linha de comando; deve usar HTTP, host
      `127.0.0.1` ou `localhost` e porta 8188, sem rota, consulta ou credenciais.

    Retorno: URL canônica sem barra final para compor rotas locais.
    Efeitos: nenhum; rejeita qualquer destino fora do loopback configurado.
    """
    parsed = urlsplit(server)
    if (
        parsed.scheme != "http"
        or parsed.hostname not in {"127.0.0.1", "localhost"}
        or parsed.port != 8188
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path not in {"", "/"}
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("O ComfyUI deste gerador só pode apontar para http://127.0.0.1:8188.")
    return f"http://{parsed.hostname}:8188"


def upload_reference(server: str, reference: Path) -> str:
    """Envia a referência ao endpoint local sem mover a fonte do repositório.

    Parâmetros:
    - `server`: base HTTP local já iniciada do ComfyUI.
    - `reference`: PNG 640×960 que será copiado para a pasta input do ComfyUI.

    Retorno: nome retornado pelo servidor para o nó LoadImage.
    Efeitos: cria uma cópia transitória em `ComfyUI/input`; falha em resposta HTTP
    inválida ou sem o campo `name`.
    """
    server = validate_server(server)
    boundary = f"----CodexLoboGuara{uuid.uuid4().hex}"
    file_bytes = reference.read_bytes()
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="image"; filename="{reference.name}"\r\n'
        "Content-Type: image/png\r\n\r\n"
    ).encode("utf-8") + file_bytes + f"\r\n--{boundary}--\r\n".encode("utf-8")
    request = Request(
        f"{server.rstrip('/')}/upload/image",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    with urlopen(request, timeout=60) as response:
        uploaded = json.loads(response.read().decode("utf-8"))
    name = uploaded.get("name")
    if not isinstance(name, str) or not name:
        raise RuntimeError("ComfyUI não confirmou o nome da imagem enviada.")
    return name


def download_output(server: str, metadata: dict[str, str], destination: Path) -> None:
    """Baixa um PNG de saída informado pelo histórico do ComfyUI.

    Parâmetros:
    - `server`: base HTTP local do ComfyUI.
    - `metadata`: `filename`, `subfolder` e `type` da entrada retornada no histórico.
    - `destination`: caminho de evidência dentro de `target/`.

    Retorno: nenhum.
    Efeitos: grava os bytes servidos pela rota local `/view`; propaga falha HTTP.
    """
    server = validate_server(server)
    query = urlencode(metadata)
    with urlopen(f"{server}/view?{query}", timeout=120) as response:
        image_bytes = response.read()
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(image_bytes)


def queue_and_export(server: str, workflow: dict[str, dict[str, object]], timeout_seconds: int) -> dict[str, object]:
    """Executa um grafo uma vez e copia a saída bruta/RGBA para `target/`.

    Parâmetros:
    - `server`: endereço HTTP do ComfyUI local, sem caminho adicional.
    - `workflow`: grafo API completo cuja entrada já foi carregada no ComfyUI.
    - `timeout_seconds`: limite positivo de espera pela fila, em segundos.

    Retorno: recibo com ID da execução, imagens geradas e metadados decodificados.
    Efeitos: enfileira uma inferência local, consulta seu histórico a cada 3 s e grava
    dois PNGs em `target/`; encerra com erro se a fila falhar ou exceder o limite.
    """
    client_id = str(uuid.uuid4())
    queued = request_json(server, "/prompt", {"prompt": workflow, "client_id": client_id})
    prompt_id = queued.get("prompt_id")
    if not isinstance(prompt_id, str):
        raise RuntimeError("ComfyUI não retornou um identificador de execução.")

    deadline = time.monotonic() + timeout_seconds
    history: dict[str, object] | None = None
    # Consulta somente a execução criada por este script; o limite encerra a espera sem bloquear indefinidamente.
    while time.monotonic() < deadline:
        state = request_json(server, f"/history/{prompt_id}")
        candidate = state.get(prompt_id)
        if isinstance(candidate, dict):
            status = candidate.get("status")
            if isinstance(status, dict) and status.get("status_str") == "error":
                raise RuntimeError("O ComfyUI registrou falha nesta execução; consulte o histórico local da fila.")
            if candidate.get("outputs"):
                history = candidate
                break
        time.sleep(3)
    if history is None:
        raise TimeoutError(f"O ComfyUI excedeu {timeout_seconds} s sem concluir a geração.")

    outputs = history["outputs"]
    if not isinstance(outputs, dict):
        raise RuntimeError("O histórico do ComfyUI não contém saídas reconhecíveis.")

    receipts: dict[str, object] = {"prompt_id": prompt_id, "client_id": client_id, "images": {}}
    # Copia as duas derivações do mesmo passe, mantendo cada uma ligada ao nó que a produziu.
    for node_id, name in (("12", "lobo-guara-bruto.png"), ("9", "lobo-guara-rgba.png")):
        node_output = outputs.get(node_id)
        images = node_output.get("images") if isinstance(node_output, dict) else None
        if not isinstance(images, list) or not images or not isinstance(images[0], dict):
            raise RuntimeError(f"A saída do nó {node_id} não contém imagem.")
        metadata = {key: str(images[0].get(key, "")) for key in ("filename", "subfolder", "type")}
        if not metadata["filename"]:
            raise RuntimeError(f"A imagem do nó {node_id} não tem nome no histórico.")
        destination = TARGET_DIR / name
        download_output(server, metadata, destination)
        receipts["images"][name] = {"metadata": metadata, "target_path": str(destination)}
    TARGET_DIR.mkdir(parents=True, exist_ok=True)
    (TARGET_DIR / "receipt.json").write_text(json.dumps(receipts, indent=2), encoding="utf-8")
    return receipts


def main() -> None:
    """Prepara a referência, salva o grafo reproduzível e opcionalmente o executa.

    Parâmetros: nenhum; opções da linha de comando controlam servidor, semente e modo.
    Retorno: nenhum.
    Efeitos: grava entrada e JSON no diretório de revisão e, com `--run`, chama o
    ComfyUI local e salva as imagens e o recibo em `target/lobo-guara-conceito-v1/`.
    """
    parser = argparse.ArgumentParser(description="Gera o primeiro passe ComfyUI do Lobo-Guará.")
    parser.add_argument("--server", default="http://127.0.0.1:8188", help="Base HTTP local do ComfyUI.")
    parser.add_argument("--seed", type=int, default=291129, help="Semente inteira do KSampler.")
    parser.add_argument("--timeout", type=int, default=900, help="Limite de espera da fila em segundos.")
    parser.add_argument("--run", action="store_true", help="Envia e aguarda uma execução no ComfyUI local.")
    args = parser.parse_args()

    reference_info = prepare_reference(SOURCE_IMAGE, REFERENCE_IMAGE)
    input_name = REFERENCE_IMAGE.name
    workflow = build_workflow(input_name, args.seed)
    WORKFLOW_FILE.write_text(json.dumps(workflow, indent=2), encoding="utf-8")
    summary: dict[str, object] = {
        "reference": str(REFERENCE_IMAGE),
        "reference_info": reference_info,
        "workflow": str(WORKFLOW_FILE),
        "seed": args.seed,
        "run_requested": args.run,
    }

    if args.run:
        uploaded_name = upload_reference(args.server, REFERENCE_IMAGE)
        workflow = build_workflow(uploaded_name, args.seed)
        WORKFLOW_FILE.write_text(json.dumps(workflow, indent=2), encoding="utf-8")
        summary["run"] = queue_and_export(args.server, workflow, args.timeout)

    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
