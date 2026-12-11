# -*- coding: utf-8 -*-
"""Compositor Grafico Deterministico (Camada 2) e Exportador Multi-Superficie (Camada 3) — Tokibi.

Recebe cenarios HD e sprites recortados com canal alfa (gerados pelo ComfyUI local em
`target/comfyui-raw/` ou outra pasta informada em `--assets`) e monta deterministicamente:
1. **Showcase Panoramico HD (`1920x1080`)** com todos os 5 Guardioes, glow esmeralda aditivo
   (`GaussianBlur + ImageChops.screen`), moldura *Brasao de Obsidiana* e placas tipograficas PT-BR;
2. **Cards Individuais HD (`1920x1080`)** para cada Guardiao sobre seu respectivo cenario;
3. **Derivados Multi-Superficie** sem redesenho manual:
   - Panoramas `.companion-scene` (`1100x144` e `@2x` `2200x288`);
   - Sprites limpos de palco/dock (`96x96` e `64x64` em `LANCZOS` de alta nitidez);
   - Ativos quantizados para displays fisicos **Chaveiro `ESP32-C3` (`240x240`, 32 cores)**
     e **Tokibi Gadgets `ESP32-S3` (`480x320`, 64 cores)**.

Dependencias (somente quando executar composicao real): `Pillow>=10.4.0` (`tools/comfyui/requirements.txt`).
O modo `--plan` roda em Python `stdlib` puro para auditoria rapida de caminhos e metas.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_DIR = SCRIPT_DIR.parent
DEFAULT_CATALOG = SCRIPT_DIR / "comfyui" / "prompts_guardioes.json"
DEFAULT_RAW_DIR = REPO_DIR / "target" / "comfyui-raw"
DEFAULT_OUT_DIR = REPO_DIR / "previews-pixel-arts" / "tokibi-guardioes-brasil-arts" / "hd-showcase"

WIDTH, HEIGHT = 2560, 1440         # QHD 2K nativo (Acer Nitro ANV15-52 · 144 Hz)
HIBIT_GRID_W, HIBIT_GRID_H = 640, 360  # Divisor exato 4x para 2560x1440 (Hi-Bit 32-bit perfeito!)
BG_DARK = (11, 14, 17, 255)        # #0B0E11 Obsidiana
BG_PLATE = (14, 19, 24, 236)       # #0E1318 Placa Bento fosca
GOLD = (212, 175, 55, 255)         # #D4AF37 Ouro antigo
GOLD_DIM = (132, 104, 38, 255)     # Borda interna dourada
EMERALD = (0, 184, 148, 255)       # #00B894 Esmeralda
NEON_GREEN = (163, 255, 122, 255)  # #A3FF7A Brilho esmeralda
CREAM_TXT = (245, 232, 188, 255)   # Tipografia principal ouro-creme

EXPORT_PROFILES: Dict[str, Dict[str, Any]] = {
    "showcase_2k": {"size": (2560, 1440), "hibit_grid": (640, 360), "mode": "hd_rgb", "desc": "Poster panoramico QHD 2K nativo (5 Guardioes + moldura)"},
    "app_panorama_1x": {"size": (1100, 144), "mode": "hd_rgba", "desc": "Palco .companion-scene 1x"},
    "app_panorama_2x": {"size": (2200, 288), "mode": "hd_rgba", "desc": "Palco .companion-scene 2K (@2x)"},
    "sprite_stage_96": {"size": (96, 96), "mode": "hd_rgba", "desc": "Sprite palco Windows 96x96"},
    "sprite_dock_64": {"size": (64, 64), "mode": "hd_rgba", "desc": "Sprite Dock/Taskbar 64x64"},
    "esp32_c3_240": {"size": (240, 240), "mode": "quantized", "colors": 32, "desc": "Chaveiro ESP32-C3 1.54\" (240x240)"},
    "esp32_s3_480x320": {"size": (480, 320), "mode": "quantized", "colors": 64, "desc": "Tokibi Gadgets ESP32-S3 3.5\" (480x320)"},
}


def _import_pillow():
    """Importa modulos do Pillow com mensagem amigavel orientando instalacao no `.venv-art`."""
    try:
        from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont  # type: ignore

        return Image, ImageChops, ImageDraw, ImageFilter, ImageFont
    except ModuleNotFoundError as exc:
        raise RuntimeError(
            "Pillow nao encontrado neste Python. Crie o ambiente leve fora do app:\n"
            "  python -m venv .venv-art\n"
            "  .venv-art\\Scripts\\pip install -r tools/comfyui/requirements.txt"
        ) from exc


def _load_ttf_font(ImageFont, size: int, bold: bool = True):
    """Carrega fonte TrueType nitida do Windows com fallback seguro para fonte padrao do Pillow."""
    candidates = (
        [
            r"C:\Windows\Fonts\georgiab.ttf",
            r"C:\Windows\Fonts\segoeuib.ttf",
            r"C:\Windows\Fonts\arialbd.ttf",
        ]
        if bold
        else [
            r"C:\Windows\Fonts\segoeui.ttf",
            r"C:\Windows\Fonts\georgia.ttf",
            r"C:\Windows\Fonts\arial.ttf",
        ]
    )
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except OSError:
                continue
    return ImageFont.load_default(size=size)


def add_emerald_glow(base, sprite, pos: Tuple[int, int], radius: int = 28, alpha_strength: int = 125):
    """Cria aura luminosa esmeralda aditiva atras de um sprite recortado usando `GaussianBlur + screen`.

    Parametros:
    - `base` (PIL.Image RGBA, entrada): cena composta ate o momento.
    - `sprite` (PIL.Image RGBA, entrada): personagem/reliquia recortada com canal alfa.
    - `pos` (tuple[int, int], entrada): coordenada superior esquerda `(x, y)` no canvas.
    - `radius` (int, entrada): raio do desfoque gaussiano do bloom.
    - `alpha_strength` (int, entrada): intensidade do brilho esmeralda (`0..255`).
    """
    Image, ImageChops, _, ImageFilter, _ = _import_pillow()
    glow_layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    alpha = sprite.split()[3]
    tint = Image.new("RGBA", sprite.size, (0, 224, 152, max(0, min(255, alpha_strength))))
    glow_sprite = Image.composite(tint, Image.new("RGBA", sprite.size, (0, 0, 0, 0)), alpha)
    glow_layer.paste(glow_sprite, pos, glow_sprite)
    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=radius))
    return ImageChops.screen(base, glow_layer)


def draw_obsidian_frame(img, header_title: str = "GUARDIÕES DO BRASIL · ECOSSISTEMA TOKIBI"):
    """Desenha moldura externa dupla *Brasao de Obsidiana* escalada para QHD 2K (`2560x1440`)."""
    _, _, ImageDraw, _, ImageFont = _import_pillow()
    w, h = img.size
    draw = ImageDraw.Draw(img)
    margin = 24

    draw.rectangle([margin, margin, w - margin, h - margin], outline=GOLD, width=6)
    draw.rectangle([margin + 10, margin + 10, w - margin - 10, h - margin - 10], outline=GOLD_DIM, width=3)

    corner = 48
    corners = [
        (margin, margin),
        (w - margin - corner, margin),
        (margin, h - margin - corner),
        (w - margin - corner, h - margin - corner),
    ]
    for cx, cy in corners:
        draw.rectangle([cx, cy, cx + corner, cy + corner], fill=BG_DARK, outline=GOLD, width=4)
        draw.rectangle([cx + 12, cy + 12, cx + corner - 12, cy + corner - 12], fill=EMERALD, outline=GOLD, width=2)

    if header_title:
        bw, bh = 980, 68
        bx0 = (w - bw) // 2
        by0 = margin - 6
        draw.rounded_rectangle([bx0, by0, bx0 + bw, by0 + bh], radius=10, fill=BG_PLATE, outline=GOLD, width=4)
        font_hdr = _load_ttf_font(ImageFont, size=32, bold=True)
        draw.text((w // 2, by0 + bh // 2), header_title, fill=CREAM_TXT, font=font_hdr, anchor="mm")
    return img


def draw_mossy_pedestal(img, center_x: int, top_y: int, width: int = 388, height: int = 58) -> None:
    """Desenha pedestal de pedra talhada com tapete de musgo verde-limao sob cada Guardiao (QHD 2K)."""
    _, _, ImageDraw, _, _ = _import_pillow()
    draw = ImageDraw.Draw(img)
    x0 = center_x - width // 2
    x1 = x0 + width
    y0 = top_y
    y1 = y0 + height

    draw.rectangle([x0 + 10, y0 + 14, x1 - 10, y1], fill=(38, 46, 56, 255), outline=(10, 14, 18, 255), width=4)
    draw.line([(x0 + 18, y0 + 18), (x1 - 18, y0 + 18)], fill=(78, 96, 110, 255), width=3)
    draw.line([(center_x - 48, y0 + 20), (center_x - 36, y1 - 8)], fill=(18, 24, 30, 255), width=3)
    draw.line([(center_x + 64, y0 + 22), (center_x + 54, y1 - 10)], fill=(18, 24, 30, 255), width=3)

    draw.rounded_rectangle([x0 - 6, y0 - 2, x1 + 6, y0 + 24], radius=10, fill=(56, 134, 60, 255), outline=(12, 24, 18, 255), width=4)
    draw.rounded_rectangle([x0 + 6, y0, x1 - 6, y0 + 14], radius=8, fill=(104, 198, 82, 255))
    for ox in range(-width // 2 + 22, width // 2 - 16, 36):
        drip = 18 + ((abs(ox) * 7) % 18)
        draw.rounded_rectangle([center_x + ox - 10, y0 + 10, center_x + ox + 10, y0 + drip], radius=5, fill=(68, 156, 68, 255), outline=(12, 24, 18, 255), width=2)


def draw_nameplate(img, center_x: int, top_y: int, title: str, subtitle: str) -> None:
    """Renderiza placa de pedra chanfrada QHD 2K com 4 rebites, titulo ouro-creme e subtitulo esmeralda."""
    _, _, ImageDraw, _, ImageFont = _import_pillow()
    draw = ImageDraw.Draw(img)
    w, h = 404, 128
    x0, y0 = center_x - w // 2, top_y
    x1, y1 = x0 + w, y0 + h

    draw.rounded_rectangle([x0 + 6, y0 + 8, x1 + 6, y1 + 8], radius=8, fill=(4, 6, 8, 215))
    draw.rounded_rectangle([x0, y0, x1, y1], radius=8, fill=(24, 30, 38, 246), outline=(8, 11, 14, 255), width=5)
    draw.rounded_rectangle([x0 + 5, y0 + 5, x1 - 5, y1 - 5], radius=6, fill=(18, 23, 30, 246), outline=(88, 102, 116, 255), width=3)
    for rx, ry in ((x0 + 16, y0 + 16), (x1 - 16, y0 + 16), (x0 + 16, y1 - 16), (x1 - 16, y1 - 16)):
        draw.rectangle([rx - 4, ry - 4, rx + 4, ry + 4], fill=(102, 118, 132, 255), outline=(8, 11, 14, 255), width=2)

    font_title = _load_ttf_font(ImageFont, size=36, bold=True)
    font_sub = _load_ttf_font(ImageFont, size=24, bold=True)
    draw.text((center_x + 2, y0 + 42), title, fill=(8, 10, 14, 255), font=font_title, anchor="mm")
    draw.text((center_x, y0 + 40), title, fill=CREAM_TXT, font=font_title, anchor="mm")
    draw.text((center_x + 2, y0 + 91), subtitle, fill=(8, 10, 14, 255), font=font_sub, anchor="mm")
    draw.text((center_x, y0 + 89), subtitle, fill=NEON_GREEN, font=font_sub, anchor="mm")


def apply_hibit_pixel_snap(img, grid_w: int = HIBIT_GRID_W, grid_h: int = HIBIT_GRID_H, palette_colors: int = 128):
    """Converte arte QHD para grid Hi-Bit 32-bit nitido (`640x360 -> 2560x1440 @4x NEAREST`)."""
    Image, *_ = _import_pillow()
    rgba = img.convert("RGBA")
    small_rgb = rgba.convert("RGB").resize((grid_w, grid_h), Image.Resampling.BOX)
    if palette_colors > 0:
        small_rgb = small_rgb.quantize(
            colors=max(16, min(256, int(palette_colors))),
            method=Image.Quantize.MEDIANCUT,
            dither=Image.Dither.NONE,
        ).convert("RGB")
    snapped_rgb = small_rgb.resize(img.size, Image.Resampling.NEAREST)
    if rgba.mode == "RGBA":
        alpha = rgba.split()[3].resize((grid_w, grid_h), Image.Resampling.BOX).point(lambda a: 255 if a >= 128 else 0)
        snapped_a = alpha.resize(img.size, Image.Resampling.NEAREST)
        out = snapped_rgb.convert("RGBA")
        out.putalpha(snapped_a)
        return out
    return snapped_rgb.convert("RGBA")


def _fit_sprite_by_height(sprite, target_h: int):
    """Redimensiona sprite RGBA proporcionalmente para `target_h` mantendo nitidez LANCZOS."""
    Image, *_ = _import_pillow()
    bbox = sprite.getbbox()
    trimmed = sprite.crop(bbox) if bbox else sprite
    scale = target_h / float(max(1, trimmed.height))
    new_w = max(1, int(round(trimmed.width * scale)))
    return trimmed.resize((new_w, max(1, target_h)), Image.Resampling.LANCZOS)


def _cover_crop(img, target_w: int, target_h: int):
    """Recorta e redimensiona imagem de fundo preenchendo exatamente `(target_w, target_h)` sem distorcao."""
    Image, *_ = _import_pillow()
    src_ratio = img.width / float(max(1, img.height))
    dst_ratio = target_w / float(max(1, target_h))
    if src_ratio > dst_ratio:
        new_w = int(round(img.height * dst_ratio))
        x0 = (img.width - new_w) // 2
        cropped = img.crop((x0, 0, x0 + new_w, img.height))
    else:
        new_h = int(round(img.width / dst_ratio))
        y0 = (img.height - new_h) // 2
        cropped = img.crop((0, y0, img.width, y0 + new_h))
    return cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)


def export_quantized_display(img, target_size: Tuple[int, int], max_colors: int, dest_path: Path) -> None:
    """Exporta ativo reduzido e quantizado para telas fisicas `ESP32-C3` (`240x240`) e `ESP32-S3` (`480x320`)."""
    Image, *_ = _import_pillow()
    fitted = _cover_crop(img.convert("RGB"), target_size[0], target_size[1])
    # Quantizacao mediana com dithering desligado preserva bordas limpas em displays IPS pequenos.
    quant = fitted.quantize(colors=max(8, int(max_colors)), method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    quant.convert("RGB").save(dest_path)


def export_square_sprite(sprite, target_px: int, dest_path: Path) -> None:
    """Centraliza sprite recortado RGBA em celula quadrada `96x96` ou `64x64` alinhada a base."""
    Image, *_ = _import_pillow()
    bbox = sprite.getbbox()
    trimmed = sprite.crop(bbox) if bbox else sprite
    inner = max(8, target_px - max(6, target_px // 10))
    scale = min(inner / float(max(1, trimmed.width)), inner / float(max(1, trimmed.height)))
    nw = max(1, int(round(trimmed.width * scale)))
    nh = max(1, int(round(trimmed.height * scale)))
    resized = trimmed.resize((nw, nh), Image.Resampling.LANCZOS)
    cell = Image.new("RGBA", (target_px, target_px), (0, 0, 0, 0))
    ox = (target_px - nw) // 2
    oy = target_px - nh - max(2, target_px // 24)
    cell.alpha_composite(resized, (ox, max(0, oy)))
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    cell.save(dest_path)


def build_showcase_and_exports(
    *,
    catalog_path: Path,
    raw_dir: Path,
    out_dir: Path,
    bg_name: str = "bg_altar_reunido.png",
    hibit_snap: bool = True,
) -> Dict[str, Any]:
    """Executa a composicao Hi-Bit `1920x1080` + pedestais musgosos + derivacoes multi-superficie."""
    Image, *_ = _import_pillow()
    with catalog_path.open("r", encoding="utf-8") as fp:
        catalog = json.load(fp)

    scenes_dir = raw_dir / "scenes"
    guardians_dir = raw_dir / "guardians"
    out_dir.mkdir(parents=True, exist_ok=True)

    bg_path = scenes_dir / bg_name
    if bg_path.exists():
        canvas = _cover_crop(Image.open(bg_path).convert("RGBA"), WIDTH, HEIGHT)
        if hibit_snap:
            canvas = apply_hibit_pixel_snap(canvas, HIBIT_GRID_W, HIBIT_GRID_H, palette_colors=128)
    else:
        # Fallback elegante em fundo obsidiana caso o fundo panoramico ainda nao tenha sido gerado.
        canvas = Image.new("RGBA", (WIDTH, HEIGHT), BG_DARK)

    generated: List[str] = []
    missing: List[str] = []

    # 1. Compoe cada guardiao sobre seu pedestal musgoso QHD 2K + exporta sprites 96/64 e cartao individual
    for gspec in catalog.get("guardians", []):
        gid = gspec["id"]
        sprite_path = guardians_dir / f"{gid}.png"
        cx = int(gspec.get("showcase_cx", WIDTH // 2))
        pedestal_y = int(gspec.get("showcase_pedestal_y", 1026))
        target_h = int(gspec.get("showcase_height", 580))

        draw_mossy_pedestal(canvas, cx, pedestal_y)

        if sprite_path.exists():
            sprite_raw = Image.open(sprite_path).convert("RGBA")
            fitted = _fit_sprite_by_height(sprite_raw, target_h)
            if hibit_snap:
                fitted = apply_hibit_pixel_snap(
                    fitted,
                    max(48, fitted.width // 4),
                    max(48, fitted.height // 4),
                    palette_colors=64,
                )
            pos = (cx - fitted.width // 2, pedestal_y - fitted.height + 16)
            canvas = add_emerald_glow(canvas, fitted, pos, radius=36, alpha_strength=130)
            canvas.alpha_composite(fitted, pos)

            # Derivados de sprite (96x96 palco, 64x64 dock/taskbar)
            for sz, key in ((96, "sprites_96"), (64, "sprites_64")):
                sp_out = out_dir / key / f"guardiao_{gid}_{sz}.png"
                export_square_sprite(sprite_raw, sz, sp_out)
                generated.append(str(sp_out))

            # Card individual QHD 2K (2560x1440) + ESP32 240x240 / 480x320 sobre o proprio cenario
            sc_path = scenes_dir / f"{gspec['scene_id']}.png"
            if sc_path.exists():
                card = _cover_crop(Image.open(sc_path).convert("RGBA"), WIDTH, HEIGHT)
                if hibit_snap:
                    card = apply_hibit_pixel_snap(card, HIBIT_GRID_W, HIBIT_GRID_H, palette_colors=128)
                draw_mossy_pedestal(card, WIDTH // 2, 1040, width=506, height=64)
                hero = _fit_sprite_by_height(sprite_raw, 826)
                if hibit_snap:
                    hero = apply_hibit_pixel_snap(hero, max(64, hero.width // 4), max(64, hero.height // 4), palette_colors=64)
                hpos = (WIDTH // 2 - hero.width // 2, 1056 - hero.height)
                card = add_emerald_glow(card, hero, hpos, radius=44, alpha_strength=140)
                card.alpha_composite(hero, hpos)
                draw_nameplate(card, WIDTH // 2, 1158, gspec["name"], gspec["subtitle"])
                card = draw_obsidian_frame(card, header_title="")
                card_out = out_dir / "cards_2k" / f"card_{gid}_2560x1440.png"
                card_out.parent.mkdir(parents=True, exist_ok=True)
                card.convert("RGB").save(card_out)
                generated.append(str(card_out))

                c3_out = out_dir / "esp32_c3_240" / f"c3_{gid}_240x240.png"
                s3_out = out_dir / "esp32_s3_480x320" / f"s3_{gid}_480x320.png"
                export_quantized_display(card, (240, 240), 32, c3_out)
                export_quantized_display(card, (480, 320), 64, s3_out)
                generated.extend([str(c3_out), str(s3_out)])
        else:
            missing.append(str(sprite_path))

        draw_nameplate(canvas, cx, pedestal_y + 70, gspec["name"], gspec["subtitle"])

    canvas = draw_obsidian_frame(canvas, header_title="")
    showcase_path = out_dir / "tokibi_guardioes_showcase_2560x1440.png"
    canvas.convert("RGB").save(showcase_path)
    generated.append(str(showcase_path))

    # 2. Exporta panoramas 1100x144 e 2200x288 para todos os cenarios disponiveis
    for sspec in catalog.get("scenes", []):
        sid = sspec["id"]
        sc_path = scenes_dir / f"{sid}.png"
        if not sc_path.exists():
            missing.append(str(sc_path))
            continue
        sc_img = Image.open(sc_path).convert("RGBA")
        for pw, ph, tag in ((1100, 144, "panoramas_1x"), (2200, 288, "panoramas_2x")):
            p_out = out_dir / tag / f"{sid}_{pw}x{ph}.png"
            p_out.parent.mkdir(parents=True, exist_ok=True)
            _cover_crop(sc_img, pw, ph).save(p_out)
            generated.append(str(p_out))

    return {
        "showcase": str(showcase_path),
        "generated_count": len(generated),
        "generated": generated,
        "missing_inputs": missing,
    }


def inspect_plan(catalog_path: Path, raw_dir: Path, out_dir: Path) -> Dict[str, Any]:
    """Inspeciona o plano de composicao e arquivos presentes em `raw_dir` sem exigir Pillow."""
    with catalog_path.open("r", encoding="utf-8") as fp:
        catalog = json.load(fp)
    scenes_status = [
        {"id": s["id"], "exists": (raw_dir / "scenes" / f"{s['id']}.png").exists()}
        for s in catalog.get("scenes", [])
    ]
    guardians_status = [
        {"id": g["id"], "exists": (raw_dir / "guardians" / f"{g['id']}.png").exists()}
        for g in catalog.get("guardians", [])
    ]
    return {
        "catalog": str(catalog_path),
        "raw_dir": str(raw_dir),
        "out_dir": str(out_dir),
        "profiles": EXPORT_PROFILES,
        "scenes": scenes_status,
        "guardians": guardians_status,
    }


def main(argv: Optional[Sequence[str]] = None) -> int:
    """Ponto de entrada CLI do compositor grafico deterministico do Tokibi."""
    parser = argparse.ArgumentParser(description="Compositor HD 1920x1080 e Exportador Multi-Superficie dos Guardioes do Brasil.")
    parser.add_argument("--catalog", default=str(DEFAULT_CATALOG), help="Caminho para prompts_guardioes.json")
    parser.add_argument("--assets", default=str(DEFAULT_RAW_DIR), help="Diretorio de entrada com scenes/ e guardians/ (padrao: target/comfyui-raw)")
    parser.add_argument("--out", default=str(DEFAULT_OUT_DIR), help="Diretorio de saida das composicoes curadas")
    parser.add_argument("--bg", default="bg_altar_reunido.png", help="Arquivo de fundo usado no Showcase panoramico")
    parser.add_argument("--no-hibit-snap", action="store_true", help="Mantem resolucao HD continua sem trava de grid Hi-Bit 480x270 @4x")
    parser.add_argument("--plan", action="store_true", help="Exibe plano de entradas/saidas sem executar composicao Pillow")
    args = parser.parse_args(argv)

    if args.plan:
        print(json.dumps(inspect_plan(Path(args.catalog), Path(args.assets), Path(args.out)), indent=2, ensure_ascii=False))
        return 0

    report = build_showcase_and_exports(
        catalog_path=Path(args.catalog),
        raw_dir=Path(args.assets),
        out_dir=Path(args.out),
        bg_name=args.bg,
        hibit_snap=not args.no_hibit_snap,
    )
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
