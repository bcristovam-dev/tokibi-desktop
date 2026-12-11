# -*- coding: utf-8 -*-
"""Cliente HTTP local (`stdlib` puro) para conectar o Tokibi ao ComfyUI na RTX 4050 6 GB (Ada Lovelace).

Responsabilidades:
- Verificar saude da GPU, VRAM, checkpoints SDXL/Illustrious XL e no `RMBG` no servidor local;
- Injetar prompts, negative prompts, seeds e resolucoes de `prompts_guardioes.json` nos workflows
  JSON de `tools/comfyui/workflows/`;
- Disparar geracoes (`POST /prompt`), aguardar conclusao (`/history/{prompt_id}`), baixar PNGs
  via `/view` para `target/comfyui-raw/` e registrar manifesto JSON auditavel.

Fronteira de seguranca:
- Recusa URLs fora de `127.0.0.1` / `localhost` salvo se `--allow-lan` for passado explicitamente;
- Nunca grava dentro de `apps/windows/assets/` (apenas em `target/comfyui-raw/`).
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_DIR = SCRIPT_DIR.parent.parent
DEFAULT_CATALOG = SCRIPT_DIR / "prompts_guardioes.json"
DEFAULT_WORKFLOWS_DIR = SCRIPT_DIR / "workflows"
DEFAULT_RAW_DIR = REPO_DIR / "target" / "comfyui-raw"
DEFAULT_COMFY_URL = os.environ.get("TOKIBI_COMFYUI_URL", "http://127.0.0.1:8188")

ALLOWED_LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}


def validate_comfy_url(base_url: str, allow_lan: bool = False) -> str:
    """Valida e normaliza a URL do ComfyUI aplicando bloqueio padrao para loopback local.

    Parametros:
    - `base_url` (str, entrada): URL HTTP do servidor ComfyUI (ex.: `http://127.0.0.1:8188`).
    - `allow_lan` (bool, entrada): quando `False`, rejeita qualquer host fora de loopback local.

    Retorno: URL normalizada sem barra final.
    Falhas: levanta `ValueError` quando esquema nao for `http`/`https` ou host violar a politica local.
    """
    cleaned = base_url.strip().rstrip("/")
    parsed = urllib.parse.urlparse(cleaned)
    if parsed.scheme not in ("http", "https"):
        raise ValueError(f"Esquema de URL invalido para ComfyUI: '{parsed.scheme}'")
    host = (parsed.hostname or "").lower()
    if not host:
        raise ValueError(f"URL de ComfyUI sem host valido: '{base_url}'")
    if not allow_lan and host not in ALLOWED_LOCAL_HOSTS:
        raise ValueError(
            f"Host remoto '{host}' bloqueado por seguranca. Use 127.0.0.1/localhost ou passe --allow-lan."
        )
    return cleaned


def _http_json(url: str, payload: Optional[Dict[str, Any]] = None, timeout_s: float = 30.0) -> Dict[str, Any]:
    """Executa requisicao HTTP GET/POST JSON no servidor local do ComfyUI."""
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data is not None else "GET")
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _http_bytes(url: str, timeout_s: float = 60.0) -> bytes:
    """Baixa bytes brutos de imagem gerada pelo endpoint `/view` do ComfyUI."""
    req = urllib.request.Request(url, method="GET")
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        return resp.read()


def load_catalog(catalog_path: Path = DEFAULT_CATALOG) -> Dict[str, Any]:
    """Carrega e valida minimamente o catalogo `prompts_guardioes.json`."""
    with catalog_path.open("r", encoding="utf-8") as fp:
        data = json.load(fp)
    if "scenes" not in data or "guardians" not in data:
        raise ValueError(f"Catalogo invalido (esperado 'scenes' e 'guardians'): {catalog_path}")
    return data


def build_workflow_payload(
    workflow_template: Dict[str, Any],
    *,
    checkpoint: str,
    positive_prompt: str,
    negative_prompt: str,
    width: int,
    height: int,
    seed: int,
    steps: int,
    cfg: float,
    filename_prefix: str,
    lora_name: Optional[str] = None,
    lora_strength: float = 0.82,
    disable_rmbg: bool = False,
) -> Dict[str, Any]:
    """Preenche um template JSON de workflow ComfyUI com parametros deterministicos do item.

    Parametros:
    - `workflow_template` (dict, entrada): grafo API base carregado de `tools/comfyui/workflows/`.
    - `checkpoint` (str, entrada): nome exato do arquivo `.safetensors` no ComfyUI.
    - `positive_prompt`, `negative_prompt` (str, entrada): prompts completos do item.
    - `width`, `height`, `seed`, `steps` (int, entrada): dimensoes, semente fixa e iteracoes.
    - `cfg` (float, entrada): escala de guiagem CFG.
    - `filename_prefix` (str, entrada): prefixo de saida no ComfyUI.
    - `lora_name` (str | None, entrada): LoRA Hi-Bit Pixel Art (ex.: `pixel-art-xl.safetensors`); vazio/None desvia o no `11`.
    - `lora_strength` (float, entrada): peso do LoRA aplicado no modelo e no CLIP (`0.0..1.2`).
    - `disable_rmbg` (bool, entrada): remove o no `10` (`RMBG`) conectando `SaveImage` direto ao `VAEDecode`.

    Retorno: copia isolada do grafo pronta para envio em `POST /prompt`.
    """
    wf = copy.deepcopy(workflow_template)
    if "3" in wf:
        wf["3"]["inputs"]["seed"] = int(seed)
        wf["3"]["inputs"]["steps"] = int(steps)
        wf["3"]["inputs"]["cfg"] = float(cfg)
    if "4" in wf:
        wf["4"]["inputs"]["ckpt_name"] = checkpoint
    if "5" in wf:
        wf["5"]["inputs"]["width"] = int(width)
        wf["5"]["inputs"]["height"] = int(height)
    if "6" in wf:
        wf["6"]["inputs"]["text"] = positive_prompt
    if "7" in wf:
        wf["7"]["inputs"]["text"] = negative_prompt
    if "9" in wf:
        wf["9"]["inputs"]["filename_prefix"] = filename_prefix
    if "11" in wf:
        if lora_name:
            wf["11"]["inputs"]["lora_name"] = lora_name
            wf["11"]["inputs"]["strength_model"] = float(lora_strength)
            wf["11"]["inputs"]["strength_clip"] = float(lora_strength)
        else:
            # Desvia o LoraLoader conectando KSampler e CLIPTextEncode direto no CheckpointLoaderSimple.
            del wf["11"]
            if "3" in wf:
                wf["3"]["inputs"]["model"] = ["4", 0]
            if "6" in wf:
                wf["6"]["inputs"]["clip"] = ["4", 1]
            if "7" in wf:
                wf["7"]["inputs"]["clip"] = ["4", 1]
    if disable_rmbg and "10" in wf and "9" in wf:
        del wf["10"]
        wf["9"]["inputs"]["images"] = ["8", 0]
    return wf


def check_comfy_health(base_url: str) -> Dict[str, Any]:
    """Consulta `/system_stats`, checkpoints, LoRAs disponiveis e presenca do no `RMBG` no ComfyUI."""
    stats = _http_json(f"{base_url}/system_stats", timeout_s=10.0)
    ckpt_info = _http_json(f"{base_url}/object_info/CheckpointLoaderSimple", timeout_s=10.0)
    checkpoints: List[str] = []
    try:
        checkpoints = list(ckpt_info["CheckpointLoaderSimple"]["input"]["required"]["ckpt_name"][0])
    except (KeyError, IndexError, TypeError):
        checkpoints = []

    loras: List[str] = []
    try:
        lora_info = _http_json(f"{base_url}/object_info/LoraLoader", timeout_s=8.0)
        loras = list(lora_info["LoraLoader"]["input"]["required"]["lora_name"][0])
    except (urllib.error.URLError, KeyError, IndexError, TypeError):
        loras = []

    has_rmbg = False
    try:
        rmbg_info = _http_json(f"{base_url}/object_info/RMBG", timeout_s=8.0)
        has_rmbg = "RMBG" in rmbg_info
    except urllib.error.URLError:
        has_rmbg = False

    return {
        "base_url": base_url,
        "system": stats.get("system", {}),
        "devices": stats.get("devices", []),
        "checkpoints": checkpoints,
        "loras": loras,
        "has_rmbg_node": has_rmbg,
    }


def wait_for_prompt_outputs(
    base_url: str,
    prompt_id: str,
    timeout_s: float = 240.0,
    poll_interval_s: float = 1.5,
) -> List[Dict[str, str]]:
    """Aguarda a execucao do job em `/history/{prompt_id}` ate concluir ou estourar `timeout_s`.

    Retorno: lista de metadados de imagens (`filename`, `subfolder`, `type`).
    Falhas: levanta `TimeoutError` ou `RuntimeError` em erro de execucao no ComfyUI.
    """
    deadline = time.monotonic() + max(5.0, float(timeout_s))
    # Faz polling espaçado em `/history/{prompt_id}` ate o ComfyUI reportar saidas ou erro.
    while time.monotonic() < deadline:
        hist = _http_json(f"{base_url}/history/{urllib.parse.quote(prompt_id)}", timeout_s=15.0)
        entry = hist.get(prompt_id)
        if entry:
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError(f"ComfyUI reportou erro no prompt {prompt_id}: {status.get('messages')}")
            outputs = entry.get("outputs", {})
            images: List[Dict[str, str]] = []
            for node_out in outputs.values():
                for img_meta in node_out.get("images", []):
                    images.append(img_meta)
            if images:
                return images
        time.sleep(poll_interval_s)
    raise TimeoutError(f"Tempo limite ({timeout_s}s) aguardando prompt {prompt_id} no ComfyUI.")


def resolve_generation_jobs(
    catalog: Dict[str, Any],
    only_ids: Optional[Sequence[str]] = None,
    checkpoint_override: Optional[str] = None,
    lora_override: Optional[str] = None,
    lora_strength: Optional[float] = None,
    disable_lora: bool = False,
    disable_rmbg: bool = False,
) -> List[Dict[str, Any]]:
    """Resolve a fila ordenada de cenarios e guardioes a gerar com prompts expandidos."""
    style_prefix = catalog.get("style_prefix", "").strip()
    negative_base = catalog.get("negative_base", "").strip()
    ckpt = checkpoint_override or catalog.get("default_checkpoint", "illustriousXL_v01.safetensors")
    lora_name = None if disable_lora else (lora_override or catalog.get("default_lora") or None)
    lora_w = float(lora_strength if lora_strength is not None else catalog.get("default_lora_strength", 0.82))
    wanted = {item.strip() for item in only_ids if item.strip()} if only_ids else None

    jobs: List[Dict[str, Any]] = []
    # Monta fila deterministica: primeiro os cenarios limpos, depois os guardioes recortados.
    for kind, list_key, subdir in (("scene", "scenes", "scenes"), ("guardian", "guardians", "guardians")):
        for spec in catalog.get(list_key, []):
            item_id = spec["id"]
            if wanted is not None and item_id not in wanted:
                continue
            pos = f"{style_prefix}, {spec['positive']}".strip(", ")
            neg_extra = spec.get("negative_extra", "").strip()
            neg = f"{negative_base}, {neg_extra}".strip(", ") if neg_extra else negative_base
            jobs.append(
                {
                    "kind": kind,
                    "id": item_id,
                    "subdir": subdir,
                    "filename": f"{item_id}.png",
                    "workflow_name": spec["workflow"],
                    "checkpoint": ckpt,
                    "lora_name": lora_name,
                    "lora_strength": lora_w,
                    "positive": pos,
                    "negative": neg,
                    "width": int(spec["width"]),
                    "height": int(spec["height"]),
                    "seed": int(spec["seed"]),
                    "steps": int(spec.get("steps", 28)),
                    "cfg": float(spec.get("cfg", 6.5)),
                    "disable_rmbg": disable_rmbg if kind == "guardian" else False,
                }
            )
    return jobs


def run_batch(
    *,
    base_url: str,
    catalog_path: Path,
    workflows_dir: Path,
    out_dir: Path,
    only_ids: Optional[Sequence[str]],
    checkpoint: Optional[str],
    lora_name: Optional[str],
    lora_strength: Optional[float],
    disable_lora: bool,
    disable_rmbg: bool,
    timeout_s: float,
    dry_run: bool,
) -> Dict[str, Any]:
    """Executa (ou simula via `--dry-run`) o lote de geracoes no ComfyUI gravando `manifest.json`."""
    catalog = load_catalog(catalog_path)
    jobs = resolve_generation_jobs(
        catalog,
        only_ids=only_ids,
        checkpoint_override=checkpoint,
        lora_override=lora_name,
        lora_strength=lora_strength,
        disable_lora=disable_lora,
        disable_rmbg=disable_rmbg,
    )
    if not jobs:
        raise ValueError("Nenhum item encontrado para o filtro informado em --only.")

    client_id = f"tokibi-{uuid.uuid4().hex[:8]}"
    records: List[Dict[str, Any]] = []

    for job in jobs:
        wf_path = workflows_dir / job["workflow_name"]
        with wf_path.open("r", encoding="utf-8") as fp:
            wf_template = json.load(fp)
        wf_payload = build_workflow_payload(
            wf_template,
            checkpoint=job["checkpoint"],
            positive_prompt=job["positive"],
            negative_prompt=job["negative"],
            width=job["width"],
            height=job["height"],
            seed=job["seed"],
            steps=job["steps"],
            cfg=job["cfg"],
            filename_prefix=f"tokibi_{job['id']}",
            lora_name=job["lora_name"],
            lora_strength=job["lora_strength"],
            disable_rmbg=job["disable_rmbg"],
        )
        prompt_hash = hashlib.sha256(job["positive"].encode("utf-8")).hexdigest()[:12]
        dest_path = out_dir / job["subdir"] / job["filename"]

        if dry_run:
            records.append(
                {
                    "id": job["id"],
                    "kind": job["kind"],
                    "status": "dry_run",
                    "checkpoint": job["checkpoint"],
                    "lora_enabled": ("11" in wf_payload),
                    "lora_name": job["lora_name"],
                    "size": [job["width"], job["height"]],
                    "seed": job["seed"],
                    "rmbg_enabled": ("10" in wf_payload),
                    "prompt_sha": prompt_hash,
                    "dest": str(dest_path),
                }
            )
            continue

        dest_path.parent.mkdir(parents=True, exist_ok=True)
        t0 = time.monotonic()
        queued = _http_json(f"{base_url}/prompt", {"prompt": wf_payload, "client_id": client_id}, timeout_s=30.0)
        prompt_id = queued.get("prompt_id")
        if not prompt_id:
            raise RuntimeError(f"ComfyUI nao retornou prompt_id para '{job['id']}': {queued}")
        images = wait_for_prompt_outputs(base_url, prompt_id, timeout_s=timeout_s)
        img_meta = images[0]
        view_q = urllib.parse.urlencode(
            {
                "filename": img_meta["filename"],
                "subfolder": img_meta.get("subfolder", ""),
                "type": img_meta.get("type", "output"),
            }
        )
        raw_png = _http_bytes(f"{base_url}/view?{view_q}", timeout_s=60.0)
        dest_path.write_bytes(raw_png)
        elapsed_s = round(time.monotonic() - t0, 2)
        records.append(
            {
                "id": job["id"],
                "kind": job["kind"],
                "status": "ok",
                "checkpoint": job["checkpoint"],
                "lora_enabled": ("11" in wf_payload),
                "lora_name": job["lora_name"],
                "size": [job["width"], job["height"]],
                "seed": job["seed"],
                "rmbg_enabled": ("10" in wf_payload),
                "prompt_sha": prompt_hash,
                "elapsed_s": elapsed_s,
                "dest": str(dest_path),
            }
        )
        print(f"[ComfyUI] OK {job['id']} ({job['width']}x{job['height']}, seed={job['seed']}, {elapsed_s}s) -> {dest_path}")

    manifest = {
        "schema_version": 2,
        "base_url": base_url,
        "dry_run": dry_run,
        "total_jobs": len(records),
        "records": records,
    }
    if not dry_run:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    return manifest


def main(argv: Optional[Sequence[str]] = None) -> int:
    """Ponto de entrada CLI do cliente ComfyUI local do Tokibi."""
    parser = argparse.ArgumentParser(description="Cliente local ComfyUI API (SDXL / Illustrious XL + LoRA Hi-Bit) para os Guardioes do Brasil.")
    parser.add_argument("--url", default=DEFAULT_COMFY_URL, help="URL do ComfyUI local (padrao: http://127.0.0.1:8188)")
    parser.add_argument("--allow-lan", action="store_true", help="Permite host fora de loopback local (desativado por padrao)")
    parser.add_argument("--check", action="store_true", help="Verifica saude da GPU, checkpoints, LoRAs e no RMBG no ComfyUI")
    parser.add_argument("--dry-run", action="store_true", help="Valida workflows e exibe plano de geracao sem chamar o servidor")
    parser.add_argument("--only", default="", help="Lista separada por virgula de IDs (ex.: bg_mata_curupira,curupira)")
    parser.add_argument("--checkpoint", default="", help="Sobrescreve o nome do checkpoint .safetensors configurado no catalogo")
    parser.add_argument("--lora", default="", help="Sobrescreve o LoRA Hi-Bit Pixel Art (padrao: pixel-art-xl.safetensors)")
    parser.add_argument("--lora-strength", type=float, default=None, help="Peso do LoRA no modelo e CLIP (padrao: 0.82)")
    parser.add_argument("--no-lora", action="store_true", help="Desvia o LoraLoader para testar geracao somente com o checkpoint base")
    parser.add_argument("--no-rmbg", action="store_true", help="Desativa o no RMBG-2.0 nos guardioes caso ainda nao instalado")
    parser.add_argument("--out", default=str(DEFAULT_RAW_DIR), help="Diretorio de saida dos brutos (padrao: target/comfyui-raw)")
    parser.add_argument("--timeout", type=float, default=240.0, help="Timeout maximo em segundos por imagem (padrao: 240)")
    args = parser.parse_args(argv)

    base_url = validate_comfy_url(args.url, allow_lan=args.allow_lan)

    if args.check:
        try:
            health = check_comfy_health(base_url)
        except urllib.error.URLError as exc:
            print(f"[ERRO] Nao foi possivel conectar ao ComfyUI em {base_url}: {exc}", file=sys.stderr)
            return 2
        print(json.dumps(health, indent=2, ensure_ascii=False))
        return 0

    only_list = [tok.strip() for tok in args.only.split(",") if tok.strip()] or None
    manifest = run_batch(
        base_url=base_url,
        catalog_path=DEFAULT_CATALOG,
        workflows_dir=DEFAULT_WORKFLOWS_DIR,
        out_dir=Path(args.out),
        only_ids=only_list,
        checkpoint=args.checkpoint or None,
        lora_name=args.lora or None,
        lora_strength=args.lora_strength,
        disable_lora=args.no_lora,
        disable_rmbg=args.no_rmbg,
        timeout_s=args.timeout,
        dry_run=args.dry_run,
    )
    if args.dry_run:
        print(json.dumps(manifest, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
