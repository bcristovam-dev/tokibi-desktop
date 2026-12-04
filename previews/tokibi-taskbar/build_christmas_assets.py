"""Build small Christmas trim overlays from the Tokibi Dock's Christmas art tools."""

import argparse
import math
from pathlib import Path
import sys

from PIL import Image, ImageDraw


def draw_seamless_garland():
    spacing = 27
    colors = ((255, 201, 113), (255, 227, 170), (239, 122, 103),
              (255, 215, 134), (255, 238, 200), (192, 222, 190))
    width = spacing * len(colors)
    garland = Image.new("RGBA", (width, 22))
    glow = Image.new("RGBA", garland.size)
    draw = ImageDraw.Draw(garland)
    light = ImageDraw.Draw(glow)

    def cable_y(x):
        return 8 + round(4 * math.sin(math.pi * (x % spacing) / spacing))

    cable = [(x, cable_y(x)) for x in range(width)]
    draw.line(cable, fill=(17, 44, 36, 255), width=2)
    draw.line([(x, y - 1) for x, y in cable], fill=(67, 95, 67, 255))

    for index, color in enumerate(colors):
        x = index * spacing + spacing // 2
        y = cable_y(x) + 1
        light.ellipse((x - 6, y - 4, x + 6, y + 8), fill=(*color, 26))
        light.ellipse((x - 4, y - 2, x + 4, y + 6), fill=(*color, 60))
        light.ellipse((x - 2, y, x + 2, y + 4), fill=(*color, 155))
        draw.line((x, y - 2, x, y), fill=(49, 62, 45, 255), width=2)
        draw.ellipse((x - 2, y, x + 2, y + 4), fill=(*color, 255))
        draw.point((x, y + 1), fill=(255, 246, 216, 255))

    for x, direction in ((41, 1), (122, -1)):
        y = 8
        draw.polygon(((x, y), (x + direction * 3, y + 3), (x + direction * 13, y + 2),
                      (x + direction * 10, y - 1), (x + direction * 14, y - 6),
                      (x + direction * 6, y - 4)), fill=(31, 75, 50, 255))
        draw.line(((x + direction * 2, y), (x + direction * 11, y - 4)), fill=(115, 146, 92, 255))
        draw.ellipse((x - 1, y - 1, x + 2, y + 2), fill=(170, 68, 64, 255))
        draw.point((x, y - 1), fill=(246, 167, 130, 255))

    # Uma camada irregular de neve encosta no filete superior da moldura.
    for start, length in ((0, 8), (18, 15), (46, 18), (76, 9), (105, 24), (145, 17)):
        end = start + length - 1
        draw.line((start, 21, end, 21), fill=(175, 199, 218, 180))
        draw.line((start + 2, 20, end - 2, 20), fill=(224, 235, 244, 215))
        draw.line((start + 4, 19, end - 3, 19), fill=(241, 247, 250, 185))
    return garland, glow


def draw_mini_tree(christmas):
    image = Image.new("RGBA", (80, 92))
    draw = ImageDraw.Draw(image)
    christmas._draw_artisan_snowy_pine(draw, 40, 90, 78, seed=1212, depth="mid")

    draw.polygon([(40, 1), (42, 6), (47, 7), (43, 10), (44, 15), (40, 12), (36, 15), (37, 10), (33, 7), (38, 6)], fill=christmas._rgba((255, 211, 92)), outline=christmas._rgba((112, 72, 30)))
    draw.point((40, 8), fill=christmas._rgba((255, 252, 224)))
    for index, (x, y) in enumerate(((35, 31), (46, 42), (30, 50), (45, 57), (36, 68), (51, 72), (27, 75))):
        christmas._draw_light_bulb(image, x, y, index, frame_idx=0, add_glow=True)

    for x, y, color in ((36, 42, (213, 85, 73)), (46, 56, (251, 200, 104)),
                        (29, 63, (249, 210, 120)), (53, 74, (206, 72, 68)),
                        (38, 78, (236, 204, 150))):
        draw.ellipse((x - 2, y - 2, x + 2, y + 2), fill=color + (255,))
        draw.point((x - 1, y - 1), fill=(255, 240, 204, 255))

    christmas._draw_gift_box(draw, 24, 91, 12, 11, ((196, 38, 48), (164, 28, 38), (104, 20, 30)), ((255, 216, 92), (196, 146, 44)))
    christmas._draw_gift_box(draw, 44, 91, 11, 9, ((48, 148, 88), (30, 108, 64), (18, 70, 44)), ((246, 224, 156), (180, 146, 78)))
    return image


def draw_mini_santa(christmas):
    image = Image.new("RGBA", (46, 34))
    draw = ImageDraw.Draw(image)
    nx, ny = 23, 33

    draw.rectangle([nx - 7, ny - 4, nx - 2, ny], fill=christmas._rgba((28, 28, 36)), outline=christmas._rgba((12, 12, 18)))
    draw.rectangle([nx + 2, ny - 4, nx + 7, ny], fill=christmas._rgba((28, 28, 36)), outline=christmas._rgba((12, 12, 18)))
    draw.rectangle([nx - 8, ny - 13, nx + 8, ny - 3], fill=christmas._rgba((204, 34, 44)), outline=christmas._rgba((56, 14, 20)))
    draw.line([(nx - 8, ny - 6), (nx + 8, ny - 6)], fill=christmas._rgba((28, 26, 34)), width=2)
    draw.rectangle([nx - 2, ny - 7, nx + 2, ny - 5], fill=christmas._rgba((255, 212, 68)))
    draw.ellipse([nx - 6, ny - 23, nx + 6, ny - 13], fill=christmas._rgba((252, 214, 192)), outline=christmas._rgba((68, 30, 32)))
    draw.ellipse([nx - 7, ny - 18, nx + 7, ny - 10], fill=christmas._rgba((246, 250, 255)), outline=christmas._rgba((124, 148, 186)))
    draw.point((nx - 2, ny - 19), fill=christmas._rgba((28, 24, 34)))
    draw.point((nx + 2, ny - 19), fill=christmas._rgba((28, 24, 34)))
    draw.point((nx, ny - 17), fill=christmas._rgba((232, 108, 108)))
    draw.polygon([(nx - 7, ny - 22), (nx, ny - 29), (nx + 7, ny - 22)], fill=christmas._rgba((216, 36, 48)), outline=christmas._rgba((58, 14, 20)))
    draw.rectangle([nx - 7, ny - 23, nx + 7, ny - 21], fill=christmas._rgba((248, 252, 255)), outline=christmas._rgba((136, 162, 198)))
    draw.ellipse([nx + 5, ny - 27, nx + 8, ny - 24], fill=christmas._rgba((248, 252, 255)), outline=christmas._rgba((136, 162, 198)))
    draw.line([(nx - 8, ny - 11), (nx - 12, ny - 16)], fill=christmas._rgba((204, 34, 44)), width=3)
    draw.point((nx - 13, ny - 17), fill=christmas._rgba((248, 250, 255)))
    draw.rectangle([nx + 8, ny - 13, nx + 14, ny - 7], fill=christmas._rgba((44, 168, 84)), outline=christmas._rgba((16, 58, 32)))
    draw.line([(nx + 11, ny - 13), (nx + 11, ny - 7)], fill=christmas._rgba((255, 222, 86)))
    return image.crop((6, 0, 41, 34))


def draw_tray_presents(christmas):
    image = Image.new("RGBA", (37, 27))
    draw = ImageDraw.Draw(image)
    gold_ribbon = ((250, 221, 151), (189, 139, 73))
    christmas._draw_gift_box(draw, 13, 26, 15, 13, ((192, 58, 61), (142, 32, 46), (86, 26, 35)), gold_ribbon)
    christmas._draw_gift_box(draw, 25, 26, 11, 9, ((79, 145, 110), (49, 105, 78), (24, 58, 48)), gold_ribbon)
    christmas._draw_gift_box(draw, 13, 14, 10, 8, ((101, 150, 179), (69, 105, 142), (42, 68, 101)), gold_ribbon)
    return image


def main():
    preview = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dock-root", type=Path, default=preview.parents[2] / "tokibi-dock-ai")
    args = parser.parse_args()
    dock_tools = args.dock_root.resolve() / "tools"
    if not (dock_tools / "build_christmas_scene_preview.py").is_file():
        parser.error(f"Gerador de Natal ausente em {dock_tools}")

    sys.dont_write_bytecode = True
    sys.path.insert(0, str(dock_tools))
    import build_christmas_scene_preview as christmas

    assets = preview / "assets"
    assets.mkdir(parents=True, exist_ok=True)
    garland, glow = draw_seamless_garland()
    garland.save(assets / "christmas-taskbar-garland.png", optimize=True)
    glow.save(assets / "christmas-lights-glow.png", optimize=True)
    draw_mini_tree(christmas).save(assets / "christmas-mini-tree.png", optimize=True)
    draw_mini_santa(christmas).save(assets / "christmas-mini-santa.png", optimize=True)
    draw_tray_presents(christmas).save(assets / "christmas-tray-presents.png", optimize=True)

    holly_canvas = Image.new("RGBA", (christmas.SW, christmas.SH))
    christmas._draw_foreground_holly_corner(holly_canvas, ImageDraw.Draw(holly_canvas), frame_idx=0)
    corner = holly_canvas.crop((1028, 0, 1100, 32))
    corner.transpose(Image.Transpose.FLIP_LEFT_RIGHT).save(assets / "christmas-holly-left.png", optimize=True)


if __name__ == "__main__":
    main()
