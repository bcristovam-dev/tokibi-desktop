"""Cria um alerta com tremor localizado na ponta da cauda e corpo sustentado."""

from __future__ import annotations

import argparse
import json
import math
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

# O Python portable tem caminhos isolados; reutiliza somente os geradores artísticos desta pasta.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import animate_boitata_idle as base
import animate_boitata_idle_v2 as idle


OUT = base.CALIBRATION / "boitata-alerta-cauda-v1"
PIVOT = (175, 256)
FIRE_ROOT = (195, 246)
ANGLES = [0, 4, 9, 15, 24, 14, 25, 14, 25, 14, 25, 14,
          24, 15, 23, 16, 22, 17, 19, 13, 9, 5, 2, 0]
HOLDS = [180, 120, 100, 80, 60, 60, 60, 60, 60, 60, 60, 60,
         60, 60, 60, 60, 80, 80, 100, 110, 130, 140, 160, 190]


def prepare_tail(layers: dict, rig: dict) -> dict:
    """Cria os recortes da cauda sobre a amostra neutra 256×288.

    `layers`: camadas RGBA de entrada; `rig`: mapas do idle v2, ambos somente leitura.
    Retorna máscaras próprias de peça móvel, remoção e efeito. A faixa de encaixe permanece
    no corpo fixo e na peça móvel para evitar frestas. Não modifica ou grava a origem.
    """
    shape = Image.new("1", base.SIZE)
    ImageDraw.Draw(shape).polygon([(171, 250), (184, 246), (201, 241), (205, 247),
                                  (201, 255), (190, 262), (172, 267)], fill=1)
    moving = np.array(shape, dtype=bool)
    physical = (layers["corpo"][:, :, 3] > 0) | (layers["brasas"][:, :, 3] > 0)
    labels, count = ndi.label(moving & physical, structure=np.ones((3, 3)))
    sizes = ndi.sum(np.ones(labels.shape), labels, range(1, count + 1))
    # Seleciona a silhueta corpo+brasas: uma mancha luminosa não pode dividir a peça nem ficar parada quando a cauda gira.
    moving &= labels == int(np.argmax(sizes) + 1)
    removal = moving & (rig["x"] >= 179)
    effect = (rig["owners"] == 15) & (rig["y"] >= 196) & (rig["x"] >= 169)
    fixed_body = layers["corpo"].copy()
    fixed_body[removal] = 0
    tail = np.zeros_like(fixed_body)
    tail[moving] = layers["corpo"][moving]
    return {"moving": moving, "removal": removal, "effect": effect,
            "fixed_body": fixed_body, "tail": tail}


def rotate_piece(pixels: np.ndarray, angle: float) -> np.ndarray:
    """Gira uma peça rígida em torno do encaixe, sem escala.

    `pixels`: RGBA uint8 288×256 emprestado; `angle`: entrada em graus, positiva levanta a ponta.
    Retorna novo RGBA por NEAREST no mesmo canvas. Não altera o corpo fixo nem adiciona pós-imagens.
    """
    return np.array(Image.fromarray(pixels).rotate(angle, resample=Image.Resampling.NEAREST,
                                                  center=PIVOT, expand=False))


def root_delta(angle: float) -> tuple[int, int]:
    """Retorna a translação inteira da raiz do fogo ao girar a cauda.

    `angle`: entrada em graus; saída dx/dy em px do canvas. Mantém a chama erguida no mundo,
    em vez de inclinar a imagem inteira do fogo junto com a peça da cauda.
    """
    radians = math.radians(angle)
    x, y = FIRE_ROOT[0] - PIVOT[0], FIRE_ROOT[1] - PIVOT[1]
    tx = PIVOT[0] + math.cos(radians) * x + math.sin(radians) * y
    ty = PIVOT[1] - math.sin(radians) * x + math.cos(radians) * y
    return round(tx - FIRE_ROOT[0]), round(ty - FIRE_ROOT[1])


def split_move(pixels: np.ndarray, mask: np.ndarray, angle: float, translate: bool = False) -> np.ndarray:
    """Move somente o subconjunto indicado, preservando os demais pixels.

    `pixels`: RGBA de entrada; `mask`: seleção booleana de entrada no mesmo canvas.
    `angle`: graus da cauda; `translate`: True usa só a translação da raiz do fogo, False gira a peça.
    Retorna nova imagem RGBA. Não altera entradas nem mistura múltiplas cópias translúcidas.
    """
    fixed, piece = pixels.copy(), np.zeros_like(pixels)
    fixed[mask] = 0
    piece[mask] = pixels[mask]
    composed = Image.fromarray(fixed)
    if translate:
        composed.alpha_composite(Image.fromarray(piece), root_delta(angle))
    else:
        composed.alpha_composite(Image.fromarray(rotate_piece(piece, angle)))
    return np.array(composed)


def render_frame(layers: dict, rig: dict, tail_rig: dict, index: int) -> dict:
    """Desenha um instante do alerta, com cauda localizada e cabeça atenta.

    `layers`/`rig`: entradas do idle v2, somente leitura; `tail_rig`: máscaras e peça da cauda.
    `index`: inteiro repetido módulo 24. Retorna camadas próprias e composição RGBA.
    Reutiliza o fogo em cels; fagulhas da ponta seguem a raiz com atraso de um quadro.
    """
    index %= 24
    original = idle.frame(layers, rig, index)
    angle = ANGLES[index]
    parts = {"corpo": tail_rig["fixed_body"].copy(),
             "cauda": rotate_piece(tail_rig["tail"], angle), "olhos": layers["olhos"].copy()}
    parts["brasas"] = split_move(original["brasas"], tail_rig["moving"], angle)
    parts["chamas"] = split_move(original["chamas"], tail_rig["effect"], angle, translate=True)
    parts["fagulhas"] = split_move(original["fagulhas"], tail_rig["effect"], ANGLES[(index - 1) % 24], translate=True)
    static_anatomy = rig["anatomy"].copy()
    static_anatomy[tail_rig["removal"]] = False
    mobile_anatomy = np.zeros_like(layers["corpo"])
    mobile_anatomy[tail_rig["moving"] & rig["anatomy"]] = (255, 255, 255, 255)
    protected = static_anatomy | (rotate_piece(mobile_anatomy, angle)[:, :, 3] > 0) | (parts["brasas"][:, :, 3] > 0)
    # Os efeitos acompanham a ponta sem pintar a anatomia visível da peça girada ou do corpo firme.
    for name in ("chamas", "fagulhas"):
        parts[name][protected] = 0
    fire_mask = parts["chamas"][:, :, 3] > 0
    glow = np.zeros_like(layers["corpo"])
    # Recalcula a emissão na posição atual do fogo para evitar um halo parado na antiga posição da cauda.
    for radius, alpha in ((2, 18), (1, 34)):
        ring = ndi.binary_dilation(fire_mask, iterations=radius) & ~fire_mask
        glow[ring] = (0, 154, 104, alpha)
    parts["brilho"] = glow
    composed = Image.new("RGBA", base.SIZE)
    # A peça móvel fica sobre a sobreposição fixa da raiz; a chama continua em camada separada.
    for name in ("brilho", "corpo", "cauda", "olhos", "brasas", "chamas", "fagulhas"):
        composed.alpha_composite(Image.fromarray(parts[name]))
    parts["personagem"] = np.array(composed)
    return parts


def build(out: Path) -> None:
    """Gera cels, GIFs e evidências do estado de alerta.

    `out`: pasta de saída sob calibração ou target; não permite exportar implicitamente para produção.
    Retorna None. Confere encaixe, corpo fixo, margens e período; falhas propagam.
    Não altera v11/idle v2 nem executa rede ou modelos.
    """
    out = out.resolve()
    if not out.is_relative_to(base.CALIBRATION.resolve()) and not out.is_relative_to((base.ROOT / "target").resolve()):
        raise ValueError("Saída precisa ficar em calibração ou target.")
    out.mkdir(parents=True, exist_ok=True)
    layers, rig, source_info = idle.prepare()
    tail_rig = prepare_tail(layers, rig)
    # Produz os 24 cels com curvas angulares explícitas: preparação, rajada, redução e retorno.
    frames = [render_frame(layers, rig, tail_rig, index) for index in range(24)]
    static_body = all(np.array_equal(item["corpo"], frames[0]["corpo"]) for item in frames)
    body_outside_tail = True
    connected = True
    margin_clear = True
    root_distances = []
    allowed = np.zeros((base.SIZE[1], base.SIZE[0]), dtype=bool)
    allowed[225:276, 165:222] = True
    # A união corpo/cauda precisa continuar conectada, preservando os pixels fora da janela distal.
    for index, item in enumerate(frames):
        body = Image.fromarray(item["corpo"])
        body.alpha_composite(Image.fromarray(item["cauda"]))
        combined = np.array(body)
        body_outside_tail &= bool(np.array_equal(combined[~allowed], layers["corpo"][~allowed]))
        # As manchas são parte da superfície visível; inclui seus pixels na conferência física do encaixe.
        _, components = ndi.label((combined[:, :, 3] > 0) | (item["brasas"][:, :, 3] > 0), structure=np.ones((3, 3)))
        connected &= components == 1
        alpha = item["personagem"][:, :, 3]
        margin_clear &= not bool(np.any(alpha[:8]) or np.any(alpha[-8:]) or np.any(alpha[:, :8]) or np.any(alpha[:, -8:]))
        dx, dy = root_delta(ANGLES[index])
        fire_distance = ndi.distance_transform_edt(item["chamas"][:, :, 3] == 0)
        root_distances.append(float(fire_distance[FIRE_ROOT[1] + dy, FIRE_ROOT[0] + dx]))
    end = render_frame(layers, rig, tail_rig, 24)
    loop_closed = bool(np.array_equal(frames[0]["personagem"], end["personagem"]))
    fire_attached = max(root_distances) <= 1.5
    if not static_body or not body_outside_tail or not connected or not margin_clear or not loop_closed or not fire_attached:
        raise RuntimeError(f"Conferência: fixo={static_body}; fora_cauda={body_outside_tail}; conectado={connected}; margem={margin_clear}; ciclo={loop_closed}; fogo={fire_attached}")
    (out / "camadas").mkdir(exist_ok=True)
    # Salva os limites do encaixe e dos VFX para permitir reutilizar a mesma peça sem redesenhar o corpo.
    for name in ("moving", "removal", "effect"):
        Image.fromarray((tail_rig[name] * 255).astype(np.uint8)).save(out / "camadas" / f"mascara-{name}.png")
    Image.fromarray(tail_rig["tail"]).save(out / "camadas/cauda-origem.png")
    names = ("corpo", "cauda", "olhos", "brasas", "chamas", "fagulhas", "brilho", "personagem")
    images = {}
    # Cada parte recebe 24 PNGs alinhados e sua folha 6×4; não há offsets variáveis nos arquivos de saída.
    for name in names:
        directory = out / "quadros" / name
        directory.mkdir(parents=True, exist_ok=True)
        images[name] = []
        for index, item in enumerate(frames):
            image = Image.fromarray(item[name])
            image.save(directory / f"Q{index:02d}.png")
            images[name].append(image)
        base.save_sheet(images[name], out / f"{name}-sheet-24q.png")
    with Image.open(base.CALIBRATION / "boitata-identidade-v10/mata-fonte.png") as loaded:
        background = loaded.convert("RGBA").resize((640, 360), Image.Resampling.NEAREST)
    ground = ImageDraw.Draw(background)
    ground.polygon([(212, 296), (228, 290), (410, 291), (428, 297), (421, 310), (221, 312)],
                   fill="#111F28", outline="#081219")
    ground.polygon([(217, 296), (229, 290), (409, 291), (422, 297), (399, 302), (235, 303)], fill="#294333")
    sprite_views, scene_views, close_views = [], [], []
    contact = Image.new("RGB", (1536, 1208), "#121820")
    contact_text = ImageDraw.Draw(contact)
    # Mostra a silhueta completa e o detalhe da cauda, mantendo a mesma escala durante todo o tremor.
    for index, rgba in enumerate(images["personagem"]):
        sprite = Image.new("RGBA", base.SIZE, "#121820")
        sprite.alpha_composite(rgba)
        sprite_views.append(sprite.convert("RGB"))
        close_views.append(sprite.convert("RGB").crop((155, 196, 224, 278)))
        scene = background.copy()
        scene.alpha_composite(rgba, (192, 25))
        scene_views.append(scene.convert("RGB"))
        x, y = (index % 6) * 256, (index // 6) * 302
        contact.paste(sprite_views[-1], (x, y + 14))
        contact_text.text((x + 5, y + 1), f"Q{index:02d} {ANGLES[index]} graus", fill="#D4AF37")
    contact.save(out / "cels-contato-24q.png")
    foreground = contact.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    backdrop = background.convert("RGB").quantize(colors=127, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    palette = Image.new("P", (1, 1))
    palette.putpalette(foreground.getpalette()[:384] + backdrop.getpalette()[:381] + [18, 24, 32])
    gifs = {"sprite": base.save_gif(sprite_views, out / "boitata-alerta.gif", palette, durations=HOLDS),
            "sprite_3x": base.save_gif(sprite_views, out / "boitata-alerta-3x.gif", palette, scale=3, durations=HOLDS),
            "tail_closeup": base.save_gif(close_views, out / "cauda-alerta-detalhe.gif", palette, scale=6, durations=HOLDS),
            "scene": base.save_gif(scene_views, out / "cena-alerta.gif", palette, durations=HOLDS)}
    scene_views[0].save(out / "cena-alerta-640.png")
    scene_views[0].resize((2560, 1440), Image.Resampling.NEAREST).save(out / "cena-alerta-qhd.png")
    keys = Image.new("RGB", (1280, 720))
    # A prancha compara repouso, dois extremos consecutivos da rajada e acomodação final.
    for slot, index in enumerate((0, 6, 7, 20)):
        keys.paste(scene_views[index], ((slot % 2) * 640, (slot // 2) * 360))
    keys.save(out / "cena-quatro-fases.png")
    tail_keys = Image.new("RGB", (828, 1476))
    # Seis poses do mesmo recorte permitem inspecionar o encaixe sem depender da velocidade do GIF.
    for slot, index in enumerate((0, 3, 6, 7, 17, 23)):
        image = close_views[index].resize((414, 492), Image.Resampling.NEAREST)
        tail_keys.paste(image, ((slot % 2) * 414, (slot // 2) * 492))
    tail_keys.save(out / "cauda-poses-chave.png")
    proof = {**source_info, "pivot_xy_px": PIVOT, "angles_degrees": ANGLES, "durations_ms": HOLDS,
             "duration_ms": sum(HOLDS), "static_body_rgba_fixed": static_body,
             "body_outside_tail_window_identical": body_outside_tail,
             "body_and_tail_connected_all_frames": connected, "eight_pixel_margins_clear": margin_clear,
             "tail_fire_max_root_distance_px": max(root_distances), "tail_fire_attached": fire_attached,
             "periodic_boundary_exact": loop_closed, "gifs": gifs,
             "scope": "alerta com rotacao rigida da ponta; corpo firme; fogo erguido acompanha a raiz"}
    (out / "build.json").write_text(json.dumps(proof, ensure_ascii=False, indent=2), encoding="utf-8")
    public_rig = {"canvas": base.SIZE, "pivot_xy_px": PIVOT, "fire_root_xy_px": FIRE_ROOT,
                  "angles_degrees": ANGLES, "durations_ms": HOLDS,
                  "layer_order": ["brilho", "corpo", "cauda", "olhos", "brasas", "chamas", "fagulhas"]}
    (out / "rig.json").write_text(json.dumps(public_rig, ensure_ascii=False, indent=2), encoding="utf-8")
    paths = sorted((out / "quadros").rglob("*.png")) + sorted((out / "camadas").glob("*.png"))
    paths += sorted(out.glob("*-sheet-24q.png")) + [out / "rig.json", out / "build.json"]
    with zipfile.ZipFile(out / "boitata-alerta-quadros.zip", "w", compression=zipfile.ZIP_DEFLATED) as package:
        # Empacota somente este estado e seus metadados, preservando os arquivos de repouso.
        for path in paths:
            package.write(path, path.relative_to(out))
    print(json.dumps(proof, ensure_ascii=False))


def main() -> None:
    """Lê a saída opcional, gera a revisão de alerta local e propaga falhas."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    build(args.out)


if __name__ == "__main__":
    main()
