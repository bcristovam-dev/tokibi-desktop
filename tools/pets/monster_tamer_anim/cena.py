# -*- coding: utf-8 -*-
"""Cena viva das ruínas (porte do deck ESP32): ciclo fechado de 24 quadros, sem alfa.

Roteiro em 4 atos (24 quadros a 125 ms = 3 s):
  Ato 1 Antecipação  (0-5)   brasa baixa, vaga-lumes se reúnem, nuvens à deriva
  Ato 2 Ápice        (6-12)  a chama esmeralda cresce até o pico (quadro 9) e solta fagulhas
  Ato 3 Ressonância  (13-18) fagulhas sobem, vaga-lumes giram, janelas das torres tremulam
  Ato 4 Retorno      (19-23) chama volta ao tamanho do quadro 0, fagulhas morrem
Todo movimento tem período que divide 24 (nuvens: velocidade x 24 = período da camada),
então o último quadro leva exatamente ao quadro 0.
"""
import math
from PIL import Image, ImageDraw

W, H, N = 160, 107, 24
FRAME_MS = 125

SKY = [
    dict(name="luar", sky=['#080a14', '#10152a', '#1e2748', '#364470'], far='#252e52', city='#0b0d18', moon='#f2d492', mark='#d9b270', stone='#222820', stone2='#2d3529', moss='#3f5c32'),
    dict(name="entardecer", sky=['#150d1f', '#331a33', '#6a2f3c', '#b9603c'], far='#46223a', city='#190d1b', moon='#ffd9a0', mark='#e6ae74', stone='#33261f', stone2='#433228', moss='#5c5a2c'),
    dict(name="alvorada", sky=['#33486a', '#5d6f8c', '#a5948c', '#e6bd8a'], far='#6a6470', city='#2c2a38', moon='#fff0cc', mark='#f0d8a6', stone='#4a4a3c', stone2='#5d5c49', moss='#6c8a44'),
]
FLAME_K = [1, 1, 1, 1, 1, 1, 1.1, 1.2, 1.3, 1.3, 1.3, 1.2, 1.15, 1.1, 1.05, 1, 1, 1, 1, 1, 1, 1, 1, 1]


def hx(c):
    c = c.lstrip('#')
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


def mixc(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def rnd(v):          # Math.round do JS
    return int(math.floor(v + .5))


def render(sky_i, f):
    p = SKY[sky_i]
    P = {k: (hx(v) if isinstance(v, str) else v) for k, v in p.items() if k != 'name'}
    P['sky'] = [hx(c) for c in p['sky']]
    im = Image.new('RGB', (W, H), P['sky'][0])
    d = ImageDraw.Draw(im)

    def R(x, y, w, h, col):
        if w <= 0 or h <= 0:
            return
        d.rectangle([int(x), int(y), int(x) + int(w) - 1, int(y) + int(h) - 1], fill=col)

    def pt(x, y, col):
        if 0 <= x < W and 0 <= y < H:
            im.putpixel((int(x), int(y)), col)

    def disc(cx, cy, r, col):
        for y in range(-r, r + 1):
            w = int(math.floor(math.sqrt(r * r - y * y)))
            R(cx - w, cy + y, w * 2 + 1, 1, col)

    # céu em 4 faixas com borda pontilhada
    for i, col in enumerate(P['sky']):
        R(0, i * 18, W, 18, col)
        if i:
            for x in range(i % 2, W, 2):
                pt(x, i * 18 - 1, col)
    # estrelas (período 12)
    if sky_i < 2:
        for i in range(40):
            if math.sin(2 * math.pi * f / 12 + i * 7) > -.3:
                pt((i * 47) % W, (i * 29) % 46 + 2, hx('#e9e4ff') if i % 5 else hx('#f3d58a'))
    # lua: halo em anéis pontilhados opacos, nunca alfa
    for r, t in ((19, .16), (15, .28)):
        for y in range(-r, r + 1):
            for x in range(-r, r + 1):
                dd = math.hypot(x, y)
                if (r - 4 < dd <= r) and (x + y) % 2 == 0:
                    pt(106 + x, 35 + y, mixc(im.getpixel((106 + x, 35 + y)), P['moon'], t))
    disc(106, 35, 12, P['moon'])
    for cx_, cy_, r_ in ((101, 31, 3), (110, 39, 2), (109, 28, 1)):
        disc(cx_, cy_, r_, P['mark'])
    # nuvens: velocidade x 24 quadros = período da camada
    for (cy_, s, per, x0) in ((22, 2, 48, 0), (33, 3, 72, 20), (44, 4, 96, 50)):
        for base in range(-per, W + per, per):
            x = base + ((x0 + s * f) % per)
            bg = im.getpixel((min(max(x + 8, 0), W - 1), cy_))
            c = mixc(bg, P['sky'][2], .6)
            R(x, cy_, 26, 2, c)
            R(x + 6, cy_ - 2, 12, 2, c)
    # colinas distantes
    for x in range(W):
        h = 14 + rnd(6 * math.sin(x / 19 + 1) + 3 * math.sin(x / 6))
        R(x, 72 - h, 1, h, P['far'])

    def tower(x, w, top, col, lit):
        R(x, top, w, 72 - top, col)
        for y in range(w):
            k = max(0, rnd(w / 2 - y / 2))
            R(x + k, top - w + y, w - k * 2, 1, col)
        R(x + (w >> 1), top - w - 3, 1, 3, col)
        if lit:
            for y in range(top + 4, 66, 8):
                if (x + y) % 3:
                    R(x + (w >> 1), y, 1, 2, hx('#f2b450') if math.sin(2 * math.pi * f / 24 + x + y) > -.7 else hx('#8a5a22'))

    def arch(x, y, w, h, col, broken):
        R(x, y, 3, h, col)
        R(x + w - 3, y + 5 if broken else y, 3, h - 5 if broken else h, col)
        m = int(w * .6) if broken else w
        for i in range(m):
            dy = rnd(math.sqrt(max(0, 1 - (i / (w / 2) - 1) ** 2)) * 6)
            R(x + i, y - dy, 1, 3, col)
        R(x - 1, y + h - 2, 5, 2, col)

    c_ = P['city']
    tower(121, 7, 48, c_, 1); tower(131, 11, 38, c_, 1); tower(145, 6, 52, c_, 1); tower(152, 9, 44, c_, 1)
    R(116, 60, 44, 12, c_)
    arch(5, 42, 18, 30, c_, 0); arch(28, 50, 15, 22, c_, 1); R(0, 64, 56, 8, c_); tower(0, 4, 40, c_, 0)
    # chão de pedra
    R(0, 72, W, 35, P['stone']); R(0, 72, W, 2, P['moss'])
    for i in range(46):
        R((i * 31) % W, 74 + (i % 3), 2, 1 + (i % 2), P['moss'])
    seam = mixc(P['stone'], (0, 0, 0), .25)
    for row in range(5):
        y = 79 + row * 6
        R(0, y, W, 1, seam)
        for x in range((row % 2) * 9, W, 18):
            R(x, y - 5, 1, 5, seam)
            R(x + 2, y - 5, 6, 1, P['stone2'])
    # braseiro esmeralda
    fx, fy = 142, 80
    R(fx - 6, fy, 13, 3, hx('#8a6420')); R(fx - 5, fy, 11, 1, hx('#f3d58a'))
    R(fx - 2, fy + 3, 5, 5, hx('#5a4116')); R(fx - 5, fy + 8, 11, 2, hx('#8a6420'))
    k = FLAME_K[f % N]
    fi = f % 8                                           # a dança da chama fecha em 8 quadros
    # halo pontilhado em 2 anéis (opaco)
    for r in (9, 6):
        rr = r * k
        cx_, cy_ = fx, fy - 1 - 4 * k
        for y in range(-int(rr) - 1, int(rr) + 2):
            for x in range(-int(rr) - 1, int(rr) + 2):
                if math.hypot(x, y) <= rr and (x + y) % 2 == 0:
                    X, Y = int(cx_ + x), int(cy_ + y)
                    if 0 <= X < W and 0 <= Y < H:
                        pt(X, Y, mixc(im.getpixel((X, Y)), hx('#35d07f'), .22))
    for n_, (col, h_, w_) in enumerate((('#12894f', 10, 4), ('#35d07f', 8, 3), ('#d8ffd0', 4, 2))):
        h2 = rnd(h_ * k); w2 = w_ * k
        for i in range(h2):
            ww = rnd(w2 * math.sin((i + 1.5) / (h2 + 1.5) * 3.14) * (1 - i / h2 * .35))
            R(fx - ww + rnd(math.sin(2 * math.pi * fi / 8 + i * .8 + n_) * (i / h2) * 1.8), fy - 1 - i, ww * 2 + 1, 1, hx(col))
    # fagulhas: 4 emissores, vida 14, período 24
    for e in range(4):
        age = (f - e * 6) % 24
        if age < 14:
            x = fx + rnd(math.sin(e * 2.1 + age * .5) * 2 + (e - 1.5) * .6)
            y = fy - 11 - age
            pt(x, y, hx('#7dffae') if age < 9 else hx('#12894f'))
    # vaga-lumes: 8 pontos, órbita de período 24, piscam em período 12
    for i in range(8):
        x = 24 + i * 17 + 9 * math.sin(2 * math.pi * f / 24 + i * 2)
        y = 50 + 12 * math.sin(2 * math.pi * f / 24 + i * 5)
        if math.sin(2 * math.pi * f / 12 + i * 3) > 0:
            pt(rnd(x), rnd(y), hx('#8dffb4'))
    return im


def sheet(sky_i):
    s = Image.new('RGB', (W * N, H))
    for f in range(N):
        s.paste(render(sky_i, f), (W * f, 0))
    return s
