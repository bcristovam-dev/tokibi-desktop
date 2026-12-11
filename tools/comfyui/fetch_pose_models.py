"""Baixa três pesos oficiais de poses e verifica SHA-256 informado pelo Hugging Face.

Não executa os arquivos baixados nem altera pacotes Python. Recebe a pasta ComfyUI
por argumento explícito e preserva arquivos existentes, validando-os antes do uso.
"""

import argparse
import hashlib
import json
import urllib.request
from pathlib import Path

MODELS = [
    ("h94/IP-Adapter", "sdxl_models/ip-adapter-plus_sdxl_vit-h.safetensors", "ipadapter/ip-adapter-plus_sdxl_vit-h.safetensors"),
    ("h94/IP-Adapter", "models/image_encoder/model.safetensors", "clip_vision/CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors"),
    ("xinsir/controlnet-openpose-sdxl-1.0", "diffusion_pytorch_model.safetensors", "controlnet/xinsir_openpose_sdxl_1.0.safetensors"),
]


def digest_file(path):
    """Calcula SHA-256 de `path` (entrada Path existente, somente leitura), em
    blocos de 4 MiB. Retorna hexadecimal; propaga erro de leitura e fecha o arquivo.
    """
    digest = hashlib.sha256()
    with path.open("rb") as source:
        # Percorre até EOF, limitando a memória a um bloco de 4 MiB por vez.
        while chunk := source.read(4 * 1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def acquire(comfy_root):
    """Instala os pesos em `comfy_root` (entrada Path da instalação autorizada).
    Consulta metadados públicos, baixa para .part e só renomeia após conferir hash.
    Retorna lista de recibos sem caminhos pessoais; falha preserva o parcial.
    """
    receipts = []
    metadata = {}
    # Visita somente os três modelos fixos; nenhum conteúdo remoto escolhe destinos locais.
    for repository, source_name, target_name in MODELS:
        if repository not in metadata:
            with urllib.request.urlopen(f"https://huggingface.co/api/models/{repository}?blobs=true", timeout=60) as response:
                metadata[repository] = json.load(response)
        entry = next(item for item in metadata[repository]["siblings"] if item["rfilename"] == source_name)
        expected = entry["lfs"]["sha256"]
        destination = comfy_root / "models" / target_name
        destination.parent.mkdir(parents=True, exist_ok=True)
        print(json.dumps({"model": target_name, "stage": "verify_or_download"}), flush=True)
        if destination.exists():
            if digest_file(destination) != expected:
                raise ValueError("ARQUIVO_EXISTENTE_DIVERGENTE:" + target_name)
        else:
            temporary = destination.with_suffix(".safetensors.part")
            with urllib.request.urlopen(f"https://huggingface.co/{repository}/resolve/main/{source_name}", timeout=120) as response, temporary.open("wb") as output:
                # Copia até EOF em blocos limitados, sem carregar o peso inteiro na RAM.
                while chunk := response.read(4 * 1024 * 1024):
                    output.write(chunk)
            if digest_file(temporary) != expected:
                raise ValueError("SHA256_DIVERGENTE:" + target_name)
            temporary.replace(destination)
        receipts.append({"repository": repository, "source": source_name, "target": target_name, "sha256": expected, "bytes": destination.stat().st_size})
        print(json.dumps({"model": target_name, "stage": "verified"}), flush=True)
    return receipts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--comfy-root", required=True, type=Path)
    arguments = parser.parse_args()
    records = acquire(arguments.comfy_root.resolve(strict=True))
    receipt = Path(__file__).resolve().parents[2] / "target/comfyui-calibration-20261128/pose-models.json"
    receipt.parent.mkdir(parents=True, exist_ok=True)
    receipt.write_text(json.dumps(records, indent=2), encoding="utf-8")
