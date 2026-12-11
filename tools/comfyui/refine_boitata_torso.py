"""Incorpora somente a revisão central do Boitatá, preservando a identidade v10 fora da máscara."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[2]
CALIBRATION = ROOT / "previews-pixel-arts/tokibi-guardioes-brasil-arts/comfyui-calibracao"
SOURCE = CALIBRATION / "boitata-identidade-v10/boitata-comfy-rgba.png"
OUT = CALIBRATION / "boitata-torso-v11"
# A máscara foi escolhida na v10 de 896²: protege cabeça/pescoço superior e toda a base da cauda.
REGION = (200, 340, 640, 630)


def compose(source_path: Path, edit_path: Path, out: Path) -> None:
    """Incorpora a edição candidata para comparação sem substituir a origem.

    `source_path`: caminho de entrada para a v10 RGBA 896², somente leitura.
    `edit_path`: caminho de entrada para a edição quadrada imagegen, somente leitura;
    é normalizada para o canvas original por NEAREST, sem mudar a proporção.
    `out`: pasta de saída sob a calibração ou target; recebe PNGs e recibo JSON.
    Retorna None. Falhas de dimensão, preservação ou arquivo propagam.
    O resultado conserva cada pixel fora de REGION; não executa rede ou ComfyUI.
    """
    out = out.resolve()
    if not out.is_relative_to(CALIBRATION.resolve()) and not out.is_relative_to((ROOT / "target").resolve()):
        raise ValueError("A revisão precisa ficar na calibração ou target.")
    with Image.open(source_path) as loaded:
        original = loaded.convert("RGBA")
    with Image.open(edit_path) as loaded:
        edit = loaded.convert("RGBA")
    if original.size != (896, 896) or edit.width != edit.height:
        raise ValueError("A máscara é exclusiva da v10 de 896² e a edição precisa ser quadrada.")
    edit_size = edit.size
    normalized = edit.resize(original.size, Image.Resampling.NEAREST)
    old = np.array(original)
    new = np.array(normalized)
    # Remove resíduos quase invisíveis apenas da edição candidata; a origem protegida não é alterada.
    new[new[:, :, 3] < 16] = 0
    result = old.copy()
    left, top, right, bottom = REGION
    # Percorre somente as linhas da máscara. As transições de 20 px misturam cor em áreas opacas
    # compartilhadas; a silhueta usa uma única origem por linha para não duplicar contornos.
    for y in range(top, bottom):
        distance = min((y - top) / 20, (bottom - 1 - y) / 20, 1.0)
        weight = distance * distance * (3 - 2 * distance)
        a = old[y, left:right]
        b = new[y, left:right]
        row = (a if weight < 0.5 else b).copy()
        shared = (a[:, 3] > 220) & (b[:, 3] > 220)
        blended = np.rint(a[:, :3].astype(float) * (1 - weight) + b[:, :3].astype(float) * weight).astype(np.uint8)
        row[shared, :3] = blended[shared]
        result[y, left:right] = row
    region = np.zeros(old.shape[:2], dtype=bool)
    region[top:bottom, left:right] = True
    preserved = bool(np.array_equal(old[~region], result[~region]))
    if not preserved:
        raise RuntimeError("A revisão alterou pixels fora da região autorizada.")
    out.mkdir(parents=True, exist_ok=True)
    corrected = Image.fromarray(result)
    corrected.save(out / "boitata-torso-corrigido.png")
    normalized.save(out / "edicao-imagegen-normalizada.png")
    # Monta a mesma janela antes/depois com ampliação inteira e proporção idêntica nos dois lados.
    crop_box = (235, 315, 625, 650)
    board = Image.new("RGB", (1560, 710), "#121820")
    labels = ImageDraw.Draw(board)
    labels.text((16, 12), "ANTES - v10", fill="#D4AF37")
    labels.text((796, 12), "AJUSTE LOCAL - v11", fill="#D4AF37")
    for index, image in enumerate((original, corrected)):
        crop = image.crop(crop_box).resize((780, 670), Image.Resampling.NEAREST)
        board.paste(crop, (index * 780, 40), crop)
    board.save(out / "torso-antes-depois-2x.png")
    changed = np.any(result != old, axis=2)
    receipt = {
        "source_sha256": hashlib.sha256(source_path.read_bytes()).hexdigest(),
        "edit_sha256": hashlib.sha256(edit_path.read_bytes()).hexdigest(),
        "edit_original_size": edit_size,
        "output_size": original.size,
        "region_xyxy_px": REGION,
        "changed_pixels": int(changed.sum()),
        "outside_region_identical": preserved,
        "head_upper_neck_identical": bool(np.array_equal(old[:top], result[:top])),
        "base_tail_identical": bool(np.array_equal(old[bottom:], result[bottom:])),
        "scope": "edicao imagegen localizada sobre a v10 ComfyUI, sem nova inferencia SDXL",
    }
    (out / "revisao-torso.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(receipt, ensure_ascii=False))


def main() -> None:
    """Lê a edição exigida pela CLI e caminhos opcionais; propaga falhas da revisão local."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--edit", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    compose(args.source, args.edit, args.out)


if __name__ == "__main__":
    main()
