# -*- coding: utf-8 -*-
"""Ovos do Tokibi (v4: animação por inteiros, 16 a 24 quadros, sem alfa) — pixel art procedural em alta densidade (casca iluminada, textura por elemento,
faixa de runas de ouro e gema esmeralda). Cada criatura tem o seu ovo, na paleta da forma pequena.

Saídas por ovo (mesma tela das criaturas, 112x96, pés em y=88):
  idle (8), wobble (8), crack1..crack3 (6 cada), hatch (12) — com tempo por quadro.
"""
import math, random, colorsys
from PIL import Image, ImageDraw
import numpy as np
import anim as A
from anim import FW, FH, CX, GY, dentro, hexc, px, plus, spoke, dust, ring, halo, Ramp, Sim, Base, keyframes

EW, EH = 42, 54                 # tamanho do ovo (sem contorno)
NIGHT = (22, 16, 40)
CREAM = (250, 240, 214)
EMER = [(8, 70, 48), (18, 130, 80), (53, 208, 127), (140, 255, 180), (232, 255, 236)]
GOLD = [(70, 44, 14), (140, 96, 28), (214, 164, 64), (246, 212, 120), (255, 244, 200)]


def mix(a, b, t):
    return tuple(int(round(a[i] * (1 - t) + b[i] * t)) for i in range(3))


def lum(c): return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]
def hsv(c): return colorsys.rgb_to_hsv(*[v / 255 for v in c])
def hue(c): return hsv(c)[0] * 360
def sat(c): return hsv(c)[1]


def palette_of(path):
    im = Image.open(path).convert("RGBA")
    pxs = [p[:3] for p in im.getdata() if p[3] > 200]
    rgb = Image.new("RGB", (len(pxs), 1)); rgb.putdata(pxs)
    q = rgb.quantize(8, method=Image.MEDIANCUT)
    pal = q.getpalette()[:24]; cnt = sorted(q.getcolors(), reverse=True)
    cl = [(n, tuple(pal[i * 3:i * 3 + 3])) for n, i in cnt]
    cand = [c for n, c in cl if lum(c) > 55 and sat(c) > 0.2] or [c for n, c in cl if lum(c) > 55] or [c for n, c in cl]
    body = cand[0]
    acc = next((c for c in cand[1:] if abs((hue(c) - hue(body) + 180) % 360 - 180) > 28),
               cand[1] if len(cand) > 1 else mix(body, (255, 255, 255), .4))
    return body, acc


def ramp(base):
    """5 tons: sombra funda → luz, sombras puxadas para o violeta da noite, luzes para o creme."""
    return [mix(NIGHT, base, .22), mix(NIGHT, base, .5), base, mix(base, CREAM, .32), mix(base, (255, 255, 255), .68)]


# ------------------------------------------------------------------ ruído / voronoi
def hsh(a, b, s):
    n = (a * 374761393 + b * 668265263 + s * 2147483647) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def vor(x, y, sc, s):
    """Voronoi jitterado: devolve (id, d1, d2)."""
    gx, gy = x / sc, y / sc
    ix, iy = math.floor(gx), math.floor(gy)
    best = []
    for j in range(-1, 2):
        for i in range(-1, 2):
            cx_, cy_ = ix + i, iy + j
            px_ = cx_ + hsh(cx_, cy_, s), cy_ + hsh(cy_, cx_, s + 7)
            best.append((math.hypot(gx - px_[0], gy - px_[1]), (cx_ * 7919 + cy_ * 104729) & 0xFFFF))
    best.sort()
    return best[0][1], best[0][0], best[1][0]


# ------------------------------------------------------------------ texturas por elemento
# retornam 0 = casca, 1 = padrão escuro, 2 = acento da criatura, 3 = emissivo (brilha)
def pattern(cat, x, y, u, v, seed, W, H):
    s = seed
    if cat == "01_normal":
        i, d, d2 = vor(x + 40, y, 9, s)
        if d < .34 and hsh(i, 1, s) > .45: return 1
        if hsh(x, y, s) > .965: return 2
        return 0
    if cat == "02_fire":
        i, d, d2 = vor(x + 13, y + 7, 10, s)
        if d2 - d < .11: return 3 if (x + y) % 5 else 2
        if d2 - d < .24: return 1
        return 0
    if cat == "03_water":
        sc = 7
        yy = y + (sc // 2 if int(x // sc) % 2 else 0)
        fx, fy = (x % sc) / sc - .5, (yy % sc) / sc - .5
        r = math.hypot(fx, fy)
        if .32 < r < .5: return 1
        if r < .22 and fy < 0: return 3
        return 0
    if cat == "04_grass":
        if abs(u) < .06: return 1
        k = (abs(u) * 30 + y * .55) % 9
        if abs(u) > .1 and k < 1.1: return 1
        if v > .55 and hsh(x, y // 2, s) > .5: return 2
        return 0
    if cat == "05_electric":
        zz = ((y * 1.0) % 12)
        off = abs(zz - 6) * 1.3 - 4 + math.floor((y + 3) / 12) * 5
        if abs(x - off - W / 2) % 14 < 1.6: return 3
        if abs(x - off - W / 2) % 14 < 3: return 1
        return 0
    if cat == "06_ice":
        i, d, d2 = vor(x, y, 9, s)
        if d2 - d < .09: return 4 if False else 1
        t = hsh(i, 5, s)
        return 2 if t > .72 else (0 if t > .3 else 1)
    if cat == "08_wind":
        ang = math.atan2(v * 1.3, u); r = math.hypot(u, v * 1.3)
        k = (ang * 1.1 + r * 9) % 3.2
        if k < .75: return 3
        if k < 1.5: return 1
        return 0
    if cat == "10_poison":
        i, d, d2 = vor(x, y + 11, 11, s)
        if d < .3 and hsh(i, 2, s) > .3: return 1
        if .3 <= d < .42 and hsh(i, 2, s) > .3: return 2
        if v < -.7 and (x // 3) % 3 == 0 and v < -.7 - hsh(x // 3, 2, s) * .2: return 3
        return 0
    if cat == "12_ghost":
        wv = math.sin(x * .45 + y * .2) * 1.6
        if int((y + wv) // 4) % 4 == 0: return 1
        if (abs(u) < .42 and -.35 < v < -.05) and ((abs(abs(u) - .24) < .12) and abs(v + .2) < .12): return 3
        return 0
    if cat == "13_dark":
        i, d, d2 = vor(x + 5, y, 12, s)
        if d2 - d < .07: return 3 if hsh(i, 4, s) > .4 else 2
        return 1 if hsh(x // 2, y // 2, s) > .8 else 0
    if cat == "14_light":
        ang = math.atan2(v, u)
        k = int((ang + math.pi) / (2 * math.pi) * 14)
        r = math.hypot(u, v)
        if r > .22 and k % 2 == 0: return 3
        if r < .2 and r > .12: return 3
        return 0
    if cat == "15_fairy":
        i, d, d2 = vor(x, y, 10, s)
        if d < .17: return 3
        if d2 - d < .14 and hsh(i, 3, s) > .5: return 2
        return 1 if (x + y * 2) % 11 == 0 else 0
    if cat == "16_dragon":
        sc = 6
        yy = y + (sc // 2 if int(x // sc) % 2 else 0)
        fx, fy = (x % sc) / sc - .5, (yy % sc) / sc - .5
        r = abs(fx) + abs(fy) * 1.1
        if r > .78: return 2
        if r > .55: return 1
        return 0
    if cat == "18_beast":
        i, d, d2 = vor(x, y * .5, 7, s)
        k = math.sin(x * .55 + math.sin(y * .22) * 2.2)
        if k > .55: return 1
        if k > .45: return 2
        return 0
    if cat == "19_sound":
        r = math.hypot(u * 1.1, (v + .12))
        k = (r * 13) % 3
        if k < .5: return 3
        if k < 1.1: return 2
        return 0
    if cat == "20_sand":
        wv = math.sin(x * .3 + s) * 1.6
        k = int((y + wv) // 5) % 4
        if k == 1: return 1
        if k == 3: return 2
        if hsh(x, y, s) > .96: return 3
        return 0
    if cat == "23_toy":
        bx, by = int(x // 9), int(y // 9)
        c = int(hsh(bx, by, s) * 4)
        edge = (x % 9 == 0) or (y % 9 == 0)
        if edge and (x + y) % 2 == 0: return 3
        return (0, 1, 2, 0)[c]
    if cat == "24_spirit_mask":
        if abs(u) < .55 and -.55 < v < .05:
            ex = abs(abs(u) - .27); ey = abs(v + .3)
            if ex < .17 and ey < .1 + (.05 if abs(u) > .27 else 0): return 3
        if abs(u) < .05 and v > -.1 and v < .5: return 2
        if v > .38 and abs(((x // 2) % 4) - 1.5) < 1 and v < .6: return 2
        return 1 if abs(u) > .78 else 0
    return 0


# ------------------------------------------------------------------ cálculo do ovo
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def egg_mask(W=EW, H=EH):
    m = {}
    for y in range(H):
        t = (y + .5) / H * 2 - 1
        hw = (W / 2) * math.sqrt(max(0, 1 - t * t)) * (1 + .14 * t)
        for x in range(W):
            if abs(x + .5 - W / 2) <= hw: m[(x, y)] = 1
    return m


def build_egg(body, acc, cat, seed, glow_k=1.0, crack=0, rune_phase=0):
    """Devolve imagem RGBA FWxFH com o ovo encostado no chão (centro em CX)."""
    FXm, FXl, FXa, _ = A.FX.get(cat, A.FX["01_normal"])
    W, H = EW, EH
    mask = egg_mask()
    R0 = ramp(body)
    R1 = ramp(mix(body, NIGHT, .55))
    R2 = ramp(acc)
    R3 = [mix(hexc(FXm)[:3], NIGHT, .3), hexc(FXm)[:3], hexc(FXl)[:3], mix(hexc(FXl)[:3], (255, 255, 255), .6), (255, 255, 255)]
    if cat in ("02_fire", "05_electric", "14_light", "13_dark"):
        pass
    RAMPS = [R0, R1, R2, R3]
    L = (-.5, -.6, .62); ln = math.sqrt(sum(c * c for c in L)); L = tuple(c / ln for c in L)
    img = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    d = img.load()
    ox, oy = CX - W // 2, GY - H - 2

    cells = {}
    for (x, y) in mask:
        u = (x + .5 - W / 2) / (W / 2); v = (y + .5 - H / 2) / (H / 2)
        # normal da elipsoide
        r2 = min(.98, u * u * .95 + v * v * .78)
        nz = math.sqrt(1 - r2)
        nx, ny = u * .95, v * .88
        n = math.sqrt(nx * nx + ny * ny + nz * nz)
        l = max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / n)
        l += (BAYER[y % 4][x % 4] / 16 - .5) * .07
        tone = 0 if l < .2 else 1 if l < .42 else 2 if l < .66 else 3 if l < .88 else 4
        p = pattern(cat, x, y, u, v, seed, W, H)
        if p == 3:
            tone = max(2, tone + 1)
            tone = min(4, tone)
            if cat in ("12_ghost", "24_spirit_mask", "19_sound", "05_electric", "02_fire", "13_dark", "15_fairy", "10_poison"):
                tone = 3
        cells[(x, y)] = (p, tone, u, v)

    # faixa de ouro com runas (paralelo da elipsoide, curva para baixo no centro)
    band_y = int(H * .56)
    def band_dy(u): return int(round(4.2 * math.sqrt(max(0, 1 - u * u))))
    bandpix = {}
    for (x, y), (p, tone, u, v) in list(cells.items()):
        yy = band_y + band_dy(u)
        dy = y - yy
        if -3 <= dy <= 2:
            e = 0 if dy in (-3, 2) else 1 if dy in (-2, 1) else 2
            gt = {0: 1, 1: min(4, tone + 1), 2: min(4, tone + 1)}[e]
            if dy == -2: gt = 3
            bandpix[(x, y)] = (GOLD[max(0, min(4, gt - (1 if e == 0 else 0)))], dy)
    # runas esmeralda
    runes = [-.78, -.5, .5, .78]
    rune_glow = .55 + .45 * math.sin(rune_phase)
    glyph = [((0, -1), (0, 0), (0, 1)), ((-1, 0), (0, 0), (1, 0), (0, -1)), ((0, -1), (1, 0), (-1, 0), (0, 1)), ((-1, -1), (0, 0), (1, 1))]
    rune_px = {}
    for k, ru in enumerate(runes):
        xx = int(round(W / 2 + ru * W / 2)); yy = band_y + band_dy(ru)
        for (gx, gy) in glyph[k]:
            rune_px[(xx + gx, yy + gy)] = EMER[3] if rune_glow > .5 else EMER[2]

    for (x, y), (p, tone, u, v) in cells.items():
        col = RAMPS[p][tone] if p < 4 else R0[tone]
        if (x, y) in bandpix:
            col = bandpix[(x, y)][0]
        if (x, y) in rune_px:
            col = rune_px[(x, y)]
        d[ox + x, oy + y] = col + (255,)

    # luz de rebote (borda inferior direita) e luz de contorno (borda superior esquerda): 1 px
    def edge_dist(x, y):
        k = 0
        for r in (1, 2):
            if any((x + dx * r, y + dy * r) not in mask for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                return r
        return 9
    for (x, y), (p, tone, u, v) in cells.items():
        if (x, y) in bandpix: continue
        e = edge_dist(x, y)
        base = d[ox + x, oy + y]
        if e == 1 and u * .6 + v * .8 > .35:
            d[ox + x, oy + y] = mix(base[:3], mix(acc, CREAM, .25), .5) + (255,)
        elif e == 1 and (-u * .7 - v * .7) > .45:
            d[ox + x, oy + y] = mix(base[:3], (255, 255, 255), .35) + (255,)

    # contorno escuro (cor da noite tingida pelo corpo)
    outc = mix(NIGHT, body, .16)
    for (x, y) in list(mask):
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if (x + dx, y + dy) not in mask:
                px_ = (ox + x + dx, oy + y + dy)
                if 0 <= px_[0] < FW and 0 <= px_[1] < FH:
                    d[px_[0], px_[1]] = outc + (255,)
    # brilho especular
    sx0, sy0 = int(W * .27), int(H * .22)
    for (x, y, c) in ((0, 0, 4), (1, -1, 4), (-1, 1, 4), (0, 1, 3), (2, -1, 3), (-2, 3, 3), (-2, 4, 3), (3, -2, 2)):
        if (sx0 + x, sy0 + y) in mask: d[ox + sx0 + x, oy + sy0 + y] = mix(CREAM, (255, 255, 255), .9 if c == 4 else .5) + (255,)

    # gema esmeralda no centro da faixa
    gx, gy = ox + W // 2, oy + band_y + band_dy(0)
    gem = {(0, -4): 3, (-1, -3): 2, (0, -3): 3, (1, -3): 1, (-2, -2): 2, (-1, -2): 3, (0, -2): 3, (1, -2): 2, (2, -2): 1,
           (-2, -1): 2, (-1, -1): 3, (0, -1): 4, (1, -1): 2, (2, -1): 1, (-2, 0): 1, (-1, 0): 2, (0, 0): 3, (1, 0): 2, (2, 0): 1,
           (-1, 1): 1, (0, 1): 2, (1, 1): 1, (0, 2): 1, (-1, 2): 0, (1, 2): 0}
    for (dx, dy), t in gem.items():
        d[gx + dx, gy + dy + 0] = EMER[t] + (255,)
    for (dx, dy) in ((0, -5), (-2, -3), (2, -3), (-3, -2), (3, -2), (-3, -1), (3, -1), (-3, 0), (3, 0), (-2, 1), (2, 1), (-1, 2), (1, 2), (0, 3)):
        d[gx + dx, gy + dy] = GOLD[1] + (255,)
    for (dx, dy) in ((0, -5), (-1, -4), (1, -4)):
        d[gx + dx, gy + dy] = GOLD[3] + (255,)

    if crack:
        draw_cracks(img, ox, oy, W, H, crack, seed)
    return img, (ox, oy)


def crack_path(ox, oy, W, H, crack, seed):
    """Caminhos de rachadura em coordenadas absolutas. Cresce com 'crack' (1..3)."""
    rnd = random.Random(seed * 17 + 3)
    paths = []
    def walk(x, y, n, bias=0.0, w=1):
        pts = [(x, y)]
        for _ in range(n):
            y += 1 + (rnd.random() < .25)
            x += rnd.choice((-1, -1, 0, 1, 1)) + bias
            pts.append((int(round(x)), int(round(y))))
        return pts
    sx = ox + W // 2 + rnd.randint(-3, 3)
    paths.append(walk(sx, oy + 1, 12 if crack == 1 else 20))
    if crack >= 2:
        p = paths[0]
        b = p[6]; paths.append(walk(b[0], b[1], 9, bias=-.45))
        b = p[10]; paths.append(walk(b[0], b[1], 8, bias=.45))
    if crack >= 3:
        paths.append(walk(ox + 4, oy + 22, 12, bias=.35))
        paths.append(walk(ox + W - 5, oy + 20, 13, bias=-.35))
        p = paths[0]
        b = p[3]; paths.append(walk(b[0], b[1], 7, bias=.5))
        b = p[15] if len(p) > 15 else p[-1]; paths.append(walk(b[0], b[1], 6, bias=-.5))
    return paths


def draw_cracks(img, ox, oy, W, H, crack, seed, pulse=1.0):
    d = img.load()
    mask = egg_mask()
    def inside(x, y): return (x - ox, y - oy) in mask
    dark = (14, 8, 18); lite = EMER[3] if pulse > .5 else EMER[2]
    for path in crack_path(ox, oy, W, H, crack, seed):
        for (x, y) in path:
            if inside(x, y):
                d[x, y] = dark + (255,)
        for (x, y) in path:
            if inside(x, y) and inside(x + 1, y):
                d[x + 1, y] = lite + (255,)
                if crack >= 2 and (x + y) % 2 == 0 and inside(x + 2, y):
                    d[x + 2, y] = EMER[1] + (255,)
    if crack >= 2:
        for k in range(10 if crack == 2 else 18):
            rnd = random.Random(seed + k * 13)
            x = ox + W // 2 + rnd.randint(-5, 5) + (k % 3 - 1)
            y = oy + 1 + rnd.randint(0, 3)
            if inside(x, y): d[x, y] = EMER[4] + (255,)


# ------------------------------------------------------------------ animações do ovo (v4)
EGG_DUR = {
    "idle":   [150, 130, 130, 140, 170, 200, 200, 160, 140, 130, 140, 150, 150, 140, 130, 120],
    "wobble": [110, 100, 90, 80, 70, 70, 80, 80, 90, 90, 100, 100, 110, 120, 130, 140],
    "crack1": [120, 100, 100, 90, 70, 60, 70, 60, 70, 80, 90, 90, 100, 110, 120, 130],
    "crack2": [110, 100, 90, 80, 60, 50, 60, 50, 60, 70, 80, 90, 100, 110, 120, 130],
    "crack3": [100, 90, 80, 70, 50, 50, 50, 50, 60, 70, 80, 90, 100, 100, 110, 120],
    "hatch":  [90, 80, 70, 70, 60, 60, 50, 50, 60, 70, 80, 90, 100,
               100, 100, 100, 110, 110, 120, 130, 140, 150, 170, 400],
}
EGG_ORDER = ["idle", "wobble", "crack1", "crack2", "crack3", "hatch"]
EMERALD = ("#35d07f", "#d8ffd0", "#0e6a3c")
TAU = 2 * math.pi


def egg_ramp(estilo=None):
    if estilo:
        c = ESTILO_COR.get(estilo.get("eclosao"))
        if c:
            return Ramp("24_spirit_mask", custom=c)
    return Ramp("24_spirit_mask", custom=EMERALD)


# energia do ovo por estilo de eclosão (principal, clara, escura) e partícula típica
ESTILO_COR = {
    "derrete": ("#ff7a2a", "#ffd24a", "#a8281a"), "espirra": ("#3fa9ff", "#bfeaff", "#1a5ca8"),
    "brota": ("#52c45a", "#c8f58a", "#236a33"), "choque": ("#ffe03a", "#fffbb0", "#a87000"),
    "gelo": ("#8fe3ff", "#eafcff", "#3a80b8"), "fase": ("#a98cff", "#e4dcff", "#4a3a9c"),
    "desmorona": ("#e6c27a", "#fff0c0", "#8a6a30"), "desdobra": ("#ff5c8a", "#ffe45c", "#3a98d0"),
    "som": ("#5ce6ff", "#d8fbff", "#1a7a9c"), "luz": ("#ffe27a", "#ffffff", "#c88a28"),
    "sombra": ("#8a3fd0", "#ff5cf0", "#2a1250"), "vento": ("#b8f0e0", "#ffffff", "#4a9c8a"),
    "fura": ("#e8d9b8", "#fffbe8", "#9a7a44"), "dragao": ("#ff5a3a", "#ffd86a", "#821412"),
}
ESTILO_MOTE = {"derrete": "ember", "espirra": "drop", "brota": "leaf", "choque": "bolt", "gelo": "shard", "fase": "wisp",
               "desmorona": "grain", "desdobra": "confetti", "som": "note", "luz": "star", "sombra": "smoke",
               "vento": "swirl", "fura": "claw", "dragao": "ember"}
# modo do movimento da casca ao estourar
ESTILO_MODO = {"derrete": "melt", "desmorona": "sand", "fase": "phase", "luz": "rise", "sombra": "rise", "vento": "swirl",
               "brota": "petals", "desdobra": "petals", "som": "wave", "espirra": "burst", "choque": "burst", "gelo": "burst",
               "fura": "burst", "dragao": "burst"}


def motivo_ovo(estilo, rp, cy, i, d, n=16):
    """Detalhe do ovo parado que muda por par (motivo lido do roteiro). Fecha em 16 quadros."""
    mv = (estilo or {}).get("ovo", "pulsa")
    t = i / n
    if mv == "ondula":
        for j in range(2):
            ph = (t + j * .5) % 1.0
            ring(d, CX, GY - 1, 14 + int(ph * 16), 2 + int(ph * 2), rp.l if ph < .5 else rp.m, 1, dither=ph > .6)
        A.mote(d, "drop", CX + 16, cy + 2 - int(8 * math.sin(math.pi * t)), rp, .2 + .3 * t, 0)
    elif mv == "folhas":
        for k in range(3):
            a = TAU * (t * .5 + k / 3)
            if math.sin(a) > -.3:
                A.mote(d, "leaf", CX + math.cos(a) * 28, cy + 6 + math.sin(a) * 12, rp, .2 + .1 * k, k)
    elif mv == "faisca":
        if i % 4 in (0, 1):
            x0 = CX + (-1) ** (i // 4) * 26
            for k in range(7):
                px(d, x0 - (-1) ** (i // 4) * k * 2, cy - 12 + (k % 2) * 3 + k, rp.w if k % 2 else rp.m)
    elif mv == "geada":
        for k, (dx, dy) in enumerate(((-18, -22), (16, -14), (-12, 6), (19, 12))):
            if (i + k * 3) % 8 < 3:
                plus(d, CX + dx, cy + dy, rp.w, big=(i + k * 3) % 8 == 1)
    elif mv == "nevoa":
        for k in range(2):
            x = (CX - 36 + int((t + k * .5) % 1.0 * 72))
            A.mote(d, "wisp", x, cy - 4 + k * 12 + int(2 * math.sin(TAU * (t + k * .3))), rp, .2, k)
    elif mv == "brilho":
        for k, (dx, dy) in enumerate(((-20, -18), (18, -24), (-24, 8), (22, 4))):
            ph = (i + k * 4) % 16
            if ph < 4:
                plus(d, CX + dx, cy + dy, rp.w if ph in (1, 2) else rp.l, big=ph in (1, 2))
    elif mv == "vibra":
        for j in range(2):
            ph = (t + j * .5) % 1.0
            ring(d, CX, cy, 26 + int(ph * 10), 30 + int(ph * 10), rp.l if ph < .6 else rp.m, 1, a0=200, a1=340, dither=ph > .5)


def egg_frames(body, acc, cat, seed, anim_name, estilo=None):
    n = len(EGG_DUR[anim_name])
    rp = egg_ramp(estilo)
    rnd = random.Random(seed * 7 + EGG_ORDER.index(anim_name))
    sim = Sim(seed * 13 + EGG_ORDER.index(anim_name))
    cy = GY - EH // 2 - 1
    topy = GY - EH
    gold = (246, 212, 120, 255)
    white = (255, 255, 255, 255)

    def egg(crack=0, ph=0.0, pulse=1.0):
        eb = build_egg(body, acc, cat, seed, rune_phase=ph, crack=0)[0]
        if crack:
            draw_cracks(eb, CX - EW // 2, GY - EH - 2, EW, EH, crack, seed, pulse=pulse)
        return Base(img=eb)

    poses = [dict() for _ in range(n)]
    under, over = {}, {}

    def U(i, fn): under.setdefault(i, []).append(fn)
    def O(i, fn): over.setdefault(i, []).append(fn)
    bases = [None] * n
    flash_frames = set()

    if anim_name == "idle":                              # 16 q, loop: respira, runas pulsam, brilhos orbitam
        for i in range(n):
            t = i / n
            br = lambda tt: .5 - .5 * math.cos(TAU * tt)
            poses[i] = dict(sq=-round(br(t)), wd=round(.6 * br(t)), lean=round(math.sin(TAU * t)))
            bases[i] = egg(0, ph=TAU * t * 1.0)
            U(i, lambda d, i=i: halo(d, CX, cy + 2, 27 + (i % 8 < 4), 31 + (i % 8 < 4), rp))
            O(i, lambda d, i=i: motivo_ovo(estilo, rp, cy, i, d))
            def orb(d, i=i):
                for k in range(4):
                    a = TAU * (i / 16.0) * 1 + k * TAU / 4
                    x, y = CX + math.cos(a) * 27, cy + 8 + math.sin(a) * 11
                    if math.sin(a) < 0.15 or k % 2 == 0:
                        plus(d, x, y, gold if (i + k) % 2 else white, big=(k == i % 4))
            O(i, orb)
    elif anim_name == "wobble":                          # 16 q: agacha, balança, assenta
        K = [(0, {}), (1, dict(sq=1, wd=-1, lean=-1)), (2, dict(sq=2, wd=-1, lean=-2)), (3, dict(sq=2, wd=-1, lean=-2), "hold"),
             (4, dict(sq=-1, lean=5), "out"), (5, dict(lean=-6), "out"), (6, dict(lean=6), "out"), (7, dict(lean=-5)),
             (8, dict(sq=1, wd=-1, lean=4)), (9, dict(lean=-3)), (10, dict(lean=3)), (11, dict(lean=-2)),
             (12, dict(lean=1)), (13, dict(lean=0)), (15, {})]
        poses = keyframes(n, K)
        for i in range(n):
            bases[i] = egg(0, ph=i * .4)
            U(i, lambda d, i=i: halo(d, CX, cy + 2, 27 + (i in (4, 5, 6, 7)), 31 + (i in (4, 5, 6, 7)), rp))
        for i in (4, 6, 8):
            O(i, lambda d, i=i: dust(d, CX - 14 if i != 6 else CX + 14, GY, .2, 1))
        for i in (5, 7, 9):
            O(i, lambda d, i=i: dust(d, CX + 14 if i != 7 else CX - 14, GY, .5, 1))
    elif anim_name.startswith("crack"):                  # 16 q: treme, luz vaza pela rachadura, volta ao repouso
        c = int(anim_name[-1])
        amp = (1, 2, 3)[c - 1]
        K = [(0, {}), (1, dict(sq=1, lean=-1)), (2, dict(sq=2, wd=-1, lean=-1)), (3, dict(sq=2, wd=-1, lean=-1), "hold"),
             (4, dict(sq=-1, lean=amp + 1), "out"), (5, dict(lean=-amp - 1), "out"), (6, dict(lean=amp + 1), "out"),
             (7, dict(lean=-amp), "out"), (8, dict(lean=amp)), (9, dict(lean=-amp + 1)), (10, dict(lean=1)),
             (11, dict(lean=-1)), (12, dict(lean=1)), (13, dict(lean=0)), (15, {})]
        poses = keyframes(n, K)
        for i in range(n):
            pulse = 1.0 if (i % 4) < 2 else 0.0
            bases[i] = egg(c, ph=i * .45, pulse=pulse)
            big = i in range(4, 10)
            U(i, lambda d, i=i, big=big, c=c: halo(d, CX, cy + 2, 27 + c * 2 + big * 2, 31 + c * 2 + big * 2, rp))
            if c >= 2 and i in range(4, 12):
                ln = 8 + c * 6 + (i % 2) * 4
                O(i, lambda d, i=i, ln=ln, c=c: (spoke(d, CX, cy - 6, 14, 14 + ln, 8 + 2 * c, rp.l, i * .13),
                                                    spoke(d, CX, cy - 6, 14, 10 + ln // 2, 8 + 2 * c, white, i * .13 + .2)))
        for k in range(c + 2):
            sim.emit(k * 2, CX + (k - 2) * 8, cy - 10, 0, -1.3, 9, ph=k, fr=.93, period=16)
        for i in range(n):
            O(i, lambda d, i=i: [plus(d, x, y, white if int(q * 6) % 2 else rp.l, big=(q < .3)) for x, y, q, ph in sim.at(i)])
    elif anim_name == "hatch":                           # 24 q: treme, flash, casca explode e cai, luz sobe, assenta
        K = [(0, dict(lean=1)), (1, dict(sq=1, lean=-2)), (2, dict(sq=2, wd=-1, lean=3)), (3, dict(sq=2, wd=-1, lean=-3)),
             (4, dict(sq=1, lean=4)), (5, dict(sq=-1, wd=1, lean=-4)),
             (6, dict(sq=-3, wd=1), "out"), (7, dict(sq=-3, wd=1))]
        poses = keyframes(8, K) + [dict() for _ in range(n - 8)]
        eg3 = egg(3, ph=2.0)
        rest, _ = eg3.render({})
        al = np.array(rest)[..., 3] > 0
        ys, xs = np.where(al)
        ecl = (estilo or {}).get("eclosao")
        modo = ESTILO_MODO.get(ecl, "burst")
        mk = ESTILO_MOTE.get(ecl, "star")
        frags = {}
        for y, x in zip(ys, xs):
            if modo == "wave":
                k = int(x) // 6                           # casca em tiras verticais que vibram e se soltam
            else:
                k, d1, d2 = vor(int(x), int(y), 12, seed)
            frags.setdefault(k, []).append((int(x), int(y)))
        fv = {}
        rr = random.Random(seed)
        for k, pts in frags.items():
            mx = sum(p[0] for p in pts) / len(pts); my = sum(p[1] for p in pts) / len(pts)
            ang = math.atan2(my - (cy - 6), mx - CX)
            sp = rr.uniform(1.6, 3.0)
            if modo == "petals":
                sp *= .55
            fv[k] = (math.cos(ang) * sp * 1.3, math.sin(ang) * sp - rr.uniform(2.0, 3.6) * (.5 if modo == "petals" else 1), max(p[1] for p in pts))
        rpx = rest.load()
        allpx = [(int(x), int(y)) for y, x in zip(ys, xs)]
        # alturas de pilha (areia/lava): cada coluna empilha no máximo 5 px
        rank = {}
        cols_ = {}
        for (x, y) in allpx:
            cols_.setdefault(x, []).append(y)
        for x, yy in cols_.items():
            for r_, y in enumerate(sorted(yy, reverse=True)):
                rank[(x, y)] = r_
        H_ = lambda x, y, s_=0: hsh(x, y, seed + s_)

        def tint(col, t_, a_):
            c0 = tuple(int(v) for v in col[:3])
            if modo == "melt":
                return mix(c0, rp.m[:3] if t_ < 5 else rp.a[:3], min(1.0, int(t_ / 2) / 3.0)) + (255,)
            if ecl == "luz":
                return mix(c0, (255, 255, 255), min(1.0, int(t_ / 2) / 3.0)) + (255,)
            if ecl == "sombra":
                return mix(c0, rp.a[:3], min(1.0, int(t_ / 2) / 3.0)) + (255,)
            return col

        def casca(d, t):
            """movimento da casca por modo; sempre dentro da moldura."""
            if modo in ("burst", "petals", "wave"):
                lim = 40 if modo != "petals" else 22
                for k, pts in frags.items():
                    vx, vy, low = fv[k]
                    alvo = max(-lim, min(lim, vx * (13 if modo != "petals" else 9)))
                    ddx = int(round(alvo * (1 - (1 - min(1.0, t / 10.0)) ** 2)))
                    ddy = int(vy * t * 2.4 + 0.5 * 0.55 * (t * 2.4) ** 2)
                    if modo == "wave":
                        ddy += int((-1) ** k * min(t, 4) * 2 * max(0, 1 - t / 8.0))
                    ddy = min(ddy, GY - low)
                    for (x, y) in pts:
                        if modo == "wave" and t > 7 and y + ddy < GY - 5:
                            continue                           # as tiras já soltas viram só um monte no chão
                        if dentro(x + ddx, y + ddy):
                            d.point((x + ddx, y + ddy), fill=rpx[x, y])
                return
            for (x, y) in allpx:
                h = H_(x, y)
                col = rpx[x, y]
                if modo in ("sand", "melt"):
                    delay = (1 - y / float(GY)) * 0 + h * 3 + (EH - (GY - y)) * 0.0
                    tt = max(0.0, t - delay * (1.0 if modo == "sand" else .5))
                    fy = GY - (rank[(x, y)] % (6 if modo == "sand" else 4))
                    ny = min(fy, y + int(.5 * .9 * tt * tt * 1.6))
                    nx_ = x + (int((x - CX) * (.05 + .02 * tt)) if modo == "melt" else 0)
                    if ny >= fy and modo == "sand" and h > .3:
                        continue
                    if ny >= fy and modo == "melt" and h > .55:
                        continue
                    if dentro(nx_, ny):
                        d.point((nx_, ny), fill=tint(col, tt, 0))
                elif modo == "phase":
                    if h < t / 9.0:
                        continue
                    if dentro(x, y - int(t * .5)):
                        d.point((x, y - int(t * .5)), fill=col)
                elif modo == "rise":
                    life = 4 + h * 9
                    if t > life:
                        continue
                    ny = y - int(t * (1.2 + 1.8 * h))
                    if dentro(x, ny):
                        d.point((x, ny), fill=tint(col, t, 0))
                elif modo == "swirl":
                    life = 3 + h * 5
                    if t > life:
                        continue
                    ex, ey = CX, cy - 6
                    ang = math.atan2(y - ey, x - ex) + t * (.22 + .12 * h)
                    r = math.hypot(x - ex, y - ey) * (1 + t * .09)
                    nx_, ny = int(round(ex + math.cos(ang) * r)), int(round(ey + math.sin(ang) * r * .8))
                    if dentro(nx_, ny):
                        d.point((nx_, ny), fill=col)

        def extras(d, t):
            """efeitos que só esse estilo tem."""
            if ecl == "espirra":
                for k in range(8):
                    ang = math.pi * (.15 + .7 * k / 7)
                    r = 6 + t * 5
                    x_, y_ = CX + math.cos(ang) * r * (1 if k % 2 else -1) * 1.2, cy - 6 - math.sin(ang) * r + .35 * t * t
                    if y_ < GY - 1:
                        A.mote(d, "drop", x_, y_, rp, min(.8, t / 14.0), k)
                if 3 <= t < 10:
                    ring(d, CX, GY - 1, 10 + (t - 3) * 6, 3 + (t - 3) // 3, rp.l if t < 6 else rp.m, 1, dither=t > 6)
            elif ecl == "choque":
                for k in range(6):
                    if t < 5:
                        ang = TAU * k / 6 + t * .5
                        x_, y_ = CX, cy - 6
                        for st in range(1, 7 + t * 2):
                            ang2 = ang + (.45 if st % 2 else -.45)
                            x_ += math.cos(ang2) * 3; y_ += math.sin(ang2) * 3
                            px(d, x_, y_, rp.w if st % 3 == 0 else rp.l)
            elif ecl == "gelo":
                if t < 8:
                    ring(d, CX, cy, 12 + t * 5, 10 + t * 4, rp.w if t < 3 else rp.l, 1, dither=t > 3)
                for k in range(5):
                    A.mote(d, "shard", CX + (k - 2) * 10, cy - 20 + t * 3 + (k % 2) * 6, rp, min(.8, t / 14.0), k)
            elif ecl == "derrete":
                for k in range(6):
                    A.mote(d, "ember", CX + (k - 2.5) * 8, GY - 8 - ((t * 3 + k * 5) % 26), rp, .2 + (((t * 3 + k * 5) % 26) / 26.0) * .6, k)
            elif ecl == "brota":
                for k in range(6):
                    A.mote(d, "leaf", CX + (k - 2.5) * 9 + int(math.sin(t * .7 + k) * 3), cy - 6 - t * 2 + (k % 3) * 5 + int(.12 * t * t), rp, min(.8, t / 14.0), k)
            elif ecl == "fase":
                for k in range(5):
                    A.mote(d, "wisp", CX + (k - 2) * 9, cy - 4 - ((t * 3 + k * 6) % 24), rp, .3, k)
            elif ecl == "luz":
                spoke(d, CX, cy - 6, 10, 20 + t * 4, 16, rp.w if t % 2 else rp.l, t * .1)
            elif ecl == "sombra":
                for k in range(7):
                    A.mote(d, "smoke", CX + (k - 3) * 8, cy - ((t * 3 + k * 4) % 30), rp, .2 + (((t * 3 + k * 4) % 30) / 30.0) * .5, k)
            elif ecl == "vento":
                for k in range(3):
                    rr_ = 10 + t * 3 + k * 5
                    if t < 9 and rr_ < 40:
                        ring(d, CX, cy - 6, rr_, rr_ * .8, rp.l if k % 2 else rp.w, 1, a0=t * 30 + k * 100, a1=t * 30 + k * 100 + 120)
            elif ecl == "som":
                for k in range(3):
                    r = 8 + (t * 4 + k * 8) % 40
                    ring(d, CX, cy - 6, r, r * .85, (rp.w, rp.l, rp.m)[k], 1, dither=r > 26)
                for k in range(3):
                    A.mote(d, "note", CX + (k - 1) * 14, cy - 10 - t * 2 - k * 3, rp, min(.8, t / 14.0), k)
            elif ecl == "desdobra":
                for k in range(14):
                    ang = TAU * k / 14
                    A.mote(d, "confetti", CX + math.cos(ang) * (6 + t * 4), cy - 6 + math.sin(ang) * (5 + t * 3) + .3 * t * t, rp, min(.9, t / 12.0), k)
            elif ecl == "dragao":
                if t < 8:
                    ring(d, CX, cy, 14 + t * 6, 11 + t * 5, rp.w if t < 2 else rp.m, 2 if t < 4 else 1, dither=t > 4)
                for k in range(5):
                    A.mote(d, "ember", CX + (k - 2) * 12, cy - 10 - ((t * 4 + k * 6) % 28), rp, .3, k)
            elif ecl == "fura":
                for k in range(6):
                    ang = math.pi + (k - 2.5) * .4
                    A.mote(d, "claw", CX + math.cos(ang) * (8 + t * 4) * (1 if k % 2 else -1), cy - 8 + math.sin(ang) * (8 + t * 4), rp, min(.8, t / 12.0), k)

        for i in range(n):
            if i <= 5:
                bases[i] = egg(3, ph=i * .7, pulse=1.0 if i % 2 == 0 else 0.0)
                U(i, lambda d, i=i: halo(d, CX, cy + 2, 29 + i, 33 + i, rp))
                O(i, lambda d, i=i: (spoke(d, CX, cy - 6, 14, 22 + i * 7, 14, rp.l, i * .2),
                                      spoke(d, CX, cy - 6, 14, 14 + i * 4, 14, white, i * .2 + .22)))
                if ecl == "fura" and i >= 2:                # orelha/chifre fura a casca antes de estourar
                    O(i, lambda d, i=i: [px(d, CX + s_ * 7 - s_ * j // 2, GY - EH - 1 - j + (i % 2), acc + (255,) if len(acc) == 3 else acc)
                                         for s_ in (-1, 1) for j in range(1, 4 + (i >= 4))])
                if ecl == "derrete":
                    O(i, lambda d, i=i: [A.mote(d, "ember", CX + (k - 1) * 10, GY - 6 - i * 3 - k * 4, rp, .3, k) for k in range(3)])
            elif i == 6:
                bases[i] = eg3
                poses[i]["flash"] = 1
                U(i, lambda d: halo(d, CX, cy, 40, 38, rp, k=0.4))
                O(i, lambda d: (spoke(d, CX, cy - 6, 8, 46, 16, white), spoke(d, CX, cy - 6, 8, 38, 16, rp.l, .2)))
            else:
                bases[i] = None                             # só casca, luz e brilhos
                t = i - 6

                def scene(d, t=t, i=i):
                    # coluna de luz opaca e pontilhada (sobe da casca e afina)
                    if t < 9:
                        wd_ = max(1, 7 - t) + (2 if ecl == "luz" else 0)
                        for yy in range(2, cy + 4):
                            w_ = max(1, int(wd_ * (0.45 + 0.55 * yy / cy)))
                            for xx in range(-w_, w_ + 1):
                                edge = abs(xx) >= w_
                                if edge and (xx + yy) % 2:
                                    continue
                                px(d, CX + xx, yy, rp.h1 if edge else (rp.l if abs(xx) <= w_ // 3 and t < 5 else rp.m))
                    if t < 4:
                        halo(d, CX, cy, 38 - t * 4, 32 - t * 3, rp, k=0.3)
                    for r0, c0 in ((14 + t * 7, rp.l), (8 + t * 6, white)):
                        if t < 7:
                            ring(d, CX, cy - 4, r0, r0 * .85, c0 if t < 4 else rp.a, 2 if t < 3 else 1, dither=t > 4)
                    casca(d, t)
                    extras(d, t)
                    if t >= 3:
                        for k in range(6):
                            plus(d, CX + (k - 3) * 9 + ((t * 3 + k) % 4), cy - 10 - ((t * 5 + k * 7) % 22),
                                 white if k % 2 else gold)
                U(i, scene)
    out = []
    for i in range(n):
        if bases[i] is None:
            im = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
        else:
            im, _ = bases[i].render(dict(poses[i]))
        if i in under:
            lay = Image.new("RGBA", (FW, FH), (0, 0, 0, 0)); dd = ImageDraw.Draw(lay)
            for fn in under[i]: fn(dd)
            lay.alpha_composite(im); im = lay
        if i in over:
            dd = ImageDraw.Draw(im)
            for fn in over[i]: fn(dd)
        out.append(im)
    return out
