# -*- coding: utf-8 -*-
"""Estilos de coreografia (tipos lidos dos roteiros aprovados, ver kits.py).
Cada função recebe o contexto `c` (criado em coreografias.frames_for) e devolve a lista de poses,
registrando efeitos nas camadas c.U (atrás do sprite) e c.O (na frente). Regras da engine mantidas:
inteiros, alfa 0/255, tudo dentro da moldura (px/ring/spoke já recusam o que encostaria na borda),
inclinação <= 4, tempo desigual vindo de anim.DUR.
Convenção: a criatura olha para a ESQUERDA; ataques e feixes vão para -x."""
import math
from anim import (FW, FH, CX, GY, Ramp, keyframes, mote, plus, spoke, ring, halo, dust, px, BM, blit, dentro)

TAU = 2 * math.pi


def sqw(k):
    return dict(sq=k, wd=-int(round(k * .6)) if k > 0 else int(round(-k * .5)))


RAMP_DE = {"ember": ("02_fire", "ember"), "ripple": ("03_water", "drop"), "leaf": ("04_grass", "leaf"),
           "spark": ("14_light", "star"), "smoke": ("13_dark", "smoke"), "note": ("19_sound", "note"),
           "dust": ("20_sand", "grain")}


def fxramp(tag, c):
    """(rampa, tipo de partícula) para um rastro/efeito extra; sem tag usa o da categoria."""
    if tag in RAMP_DE:
        cat, k = RAMP_DE[tag]
        return Ramp(cat), k
    return c.ramp, c.kind


# ------------------------------------------------------------------ primitivas de desenho
def linha(d, x0, y0, x1, y1, col):
    x0, y0, x1, y1 = int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))
    dx, dy = abs(x1 - x0), -abs(y1 - y0)
    sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
    e = dx + dy
    while True:
        px(d, x0, y0, col)
        if x0 == x1 and y0 == y1:
            break
        e2 = 2 * e
        if e2 >= dy:
            e += dy; x0 += sx
        if e2 <= dx:
            e += dx; y0 += sy


def disco(d, x, y, r, ramp):
    """Esfera de energia: miolo branco, meio claro, borda principal, sombra escura embaixo."""
    for j in range(-r, r + 1):
        for i in range(-r, r + 1):
            dd = math.hypot(i, j)
            if dd > r + .3:
                continue
            col = ramp.w if dd <= r * .35 else ramp.l if dd <= r * .7 else ramp.m
            if j > 0 and dd > r * .6:
                col = ramp.a
            px(d, x + i, y + j, col)


def feixe(d, x0, y0, x1, y1, th, ramp):
    """Feixe horizontal grosso (espessura vertical th*2+1): borda principal, meio claro, núcleo branco."""
    n = max(abs(int(x1) - int(x0)), 1)
    for s in range(n + 1):
        x = x0 + (x1 - x0) * s / n
        y = y0 + (y1 - y0) * s / n
        for k in range(-th, th + 1):
            a = abs(k)
            col = ramp.w if a <= th * .34 else ramp.l if a <= th * .72 else ramp.m
            if (int(x) + k) % 5 == 0 and a == th:
                continue                                    # borda recortada: dá textura de energia
            px(d, x, y + k, col)


def desenha_sim(c, i0, i1, only=None, fn=None):
    for i in range(i0, i1):
        c.O(i, lambda d, i=i: [(fn or (lambda dd, x, y, q, ph: mote(dd, c.kind, x, y, c.ramp, q, ph)))(d, x, y, q, ph)
                                for x, y, q, ph in c.sim.at(i) if (only is None or only(ph))])


def poeira_chao(c, i0, a_len=5, lados=(-1, 1), sz=1, off=None):
    off = off or c.W // 3
    for a in range(a_len):
        c.O(i0 + a, lambda d, a=a: [dust(d, CX + s * off, GY, a / max(a_len - 1, 1), sz) for s in lados])


def borda(c, i):
    """borda esquerda da criatura no quadro i (para ancorar efeitos)."""
    return CX - c.W // 2 + int(round(c.poses[i].get("dx", 0)))


def boca(c, i):
    return borda(c, i) - 2, c.topy + int(c.H * .32) + int(round(c.poses[i].get("dy", 0)))


def alvo_x(c):
    return max(14, CX - c.W // 2 - 36)


# ================================================================== ATACAR
def atk_headbutt(c):
    reach = int(min(17, max(8, CX - c.W // 2 - 16)) * c.p["amp"])
    K = [(0, {}), (1, dict(dx=2, lean=2, **sqw(1))), (2, dict(dx=4, lean=3, hx=1, **sqw(3))),
         (3, dict(dx=5, lean=3, hx=1, **sqw(3)), "hold"),
         (4, dict(dx=-reach + 5, lean=-4, hx=-2, **sqw(-3)), "out"), (5, dict(dx=-reach, lean=-4, hx=-2, **sqw(-2)), "out"),
         (6, dict(dx=-reach, lean=-3, hx=-1), "hold"), (7, dict(dx=-reach + 1, lean=-3), "hold"),
         (8, dict(dx=-reach + 3, lean=-2, **sqw(1))), (9, dict(dx=-reach + 6, lean=-1)), (10, dict(dx=-reach + 8, lean=-1)),
         (11, dict(dx=-reach // 2, lean=0)), (12, dict(dx=-reach // 3)), (13, dict(dx=-3)), (14, dict(dx=-1)), (15, {})]
    P = keyframes(c.n, K)
    c.poses = P
    P[4]["out"] = c.ramp.l; P[5]["out"] = c.ramp.l
    fy = c.midy - 2
    for i in (4, 5):                                        # linhas de velocidade atrás
        c.O(i, lambda d, i=i: [linha(d, borda(c, i) + c.W + 3 + k, fy - 6 + k * 5, borda(c, i) + c.W + 12 + k * 3 + i, fy - 6 + k * 5, c.ramp.l if k % 2 else c.ramp.w) for k in range(3)])
    x6, y6 = borda(c, 6) - 6, fy
    c.O(6, lambda d: (spoke(d, x6, y6, 2, 10, 8, c.ramp.w), plus(d, x6, y6, c.ramp.w, big=True), spoke(d, x6, y6, 3, 8, 8, c.ramp.l, .39)))
    c.O(7, lambda d: (ring(d, x6, y6, 9, 8, c.ramp.m, 1, dither=True), spoke(d, x6, y6, 6, 11, 8, c.ramp.l, .2)))
    c.O(8, lambda d: ring(d, x6, y6, 13, 11, c.ramp.a, 1, dither=True))
    for k in range(7):
        ang = math.pi + (-1.3 + k * .43)
        c.sim.emit(6, x6, y6, math.cos(ang) * 4.2, math.sin(ang) * 4.2 - .6, 7, ph=k, fr=.74, g=.18)
    desenha_sim(c, 6, 13)
    poeira_chao(c, 4, 6, lados=(1,), off=c.W // 2)
    return P


def atk_swipe(c):
    K = [(0, {}), (1, dict(dx=2, lean=2, **sqw(1))), (2, dict(dx=4, lean=3, hx=1, **sqw(2))), (3, dict(dx=4, lean=3, hx=1), "hold"),
         (4, dict(dx=-5, lean=-4, hx=-2, **sqw(-2)), "out"), (5, dict(dx=-9, lean=-4, hx=-2, **sqw(-1)), "out"),
         (6, dict(dx=-9, lean=-3, hx=-1), "hold"), (7, dict(dx=-9, lean=-3), "hold"), (8, dict(dx=-8, lean=-2)), (9, dict(dx=-6, lean=-1)),
         (10, dict(dx=-4)), (11, dict(dx=-3)), (12, dict(dx=-2)), (13, dict(dx=-1)), (15, {})]
    P = keyframes(c.n, K)
    c.poses = P
    P[5]["out"] = c.ramp.l
    fy = c.midy - 4

    def garras(i, n):
        def f(d):
            bx = borda(c, i) - 3
            for k in range(n):                              # 3 riscos paralelos, diagonais
                x = bx - 2 - k * 4; y = fy - 6 + k * 2
                linha(d, x, y, x - 7, y + 12, c.ramp.w)
                linha(d, x + 1, y, x - 6, y + 12, c.ramp.l)
        return f
    c.O(4, garras(4, 1)); c.O(5, garras(5, 2)); c.O(6, garras(6, 3)); c.O(7, garras(7, 3))
    x6, y6 = borda(c, 6) - 12, fy + 6
    c.O(6, lambda d: (spoke(d, x6, y6, 2, 8, 8, c.ramp.w), plus(d, x6, y6, c.ramp.w, big=True)))
    c.O(7, lambda d: ring(d, x6, y6, 8, 7, c.ramp.m, 1, dither=True))
    for k in range(6):
        c.sim.emit(6, x6, y6, -2 - (k % 3), (k - 2.5) * 1.1, 6, ph=k, fr=.74, g=.16)
    desenha_sim(c, 6, 12)
    poeira_chao(c, 4, 4, lados=(1,))
    return P


def atk_projectile(c):
    K = [(0, {}), (1, dict(dx=2, lean=2, **sqw(1))), (2, dict(dx=4, lean=3, hx=1, **sqw(3))), (3, dict(dx=4, lean=3, hx=1, **sqw(3)), "hold"),
         (4, dict(dx=-3, lean=-3, hx=-1, **sqw(-3)), "out"), (5, dict(dx=-5, lean=-3, **sqw(-2)), "out"), (6, dict(dx=-5, lean=-2), "hold"),
         (7, dict(dx=-4, lean=-2)), (8, dict(dx=-3, lean=-1)), (9, dict(dx=-3)), (10, dict(dx=-2)), (11, dict(dx=-1)), (13, dict(dx=0)), (15, {})]
    P = keyframes(c.n, K)
    c.poses = P
    P[4]["out"] = c.ramp.l
    rp, kp = fxramp(c.kit["attack"].get("fx"), c)
    # A1: carga no focinho (esfera crescendo)
    for i, r in ((1, 1), (2, 2), (3, 3)):
        c.O(i, lambda d, i=i, r=r: disco(d, boca(c, i)[0] - 2 - r, boca(c, i)[1], r, rp))
    # A2: disparo em 5 quadros (passo desigual), rastro de partículas
    x0, y0 = boca(c, 4)
    xt = alvo_x(c)
    pos = {4: x0 - 4, 5: x0 - 15, 6: x0 - 29, 7: x0 - 40, 8: max(xt, x0 - 52)}
    for i, x in pos.items():
        x = max(xt, x)
        c.O(i, lambda d, x=x, y0=y0, i=i: (disco(d, x, y0, 3 if c.p["f"] % 2 else 4, rp),
                                         [px(d, x + 5 + k * 2, y0 + (k % 2) * 2 - 1, rp.l if k % 2 else rp.m) for k in range(4)]))
    xi, yi = pos[8] if pos[8] > xt else xt, y0
    xi = max(xt, xi)
    c.O(9, lambda d: (spoke(d, xi, yi, 2, 9, 8, rp.w), plus(d, xi, yi, rp.w, big=True), spoke(d, xi, yi, 3, 7, 8, rp.l, .39)))
    c.O(10, lambda d: (ring(d, xi, yi, 9, 8, rp.m, 1, dither=True), spoke(d, xi, yi, 6, 10, 8, rp.l, .2)))
    c.O(11, lambda d: ring(d, xi, yi, 13, 11, rp.a, 1, dither=True))
    for k in range(7):
        ang = TAU * k / 7
        c.sim.emit(9, xi, yi, math.cos(ang) * 3.6, math.sin(ang) * 3.6 - .5, 7, ph=k, fr=.74, g=.16)
    desenha_sim(c, 9, 15, fn=lambda d, x, y, q, ph: mote(d, kp, x, y, rp, q, ph))
    poeira_chao(c, 4, 4, lados=(1,))
    return P


def atk_breath(c):
    K = [(0, {}), (1, dict(dx=1, lean=1, hy=-1, **sqw(-1))), (2, dict(dx=2, lean=2, hy=-1, **sqw(-2))), (3, dict(dx=2, lean=3, hy=-2, **sqw(-3)), "hold"),
         (4, dict(dx=-1, lean=-2, hy=0, **sqw(2)), "out"), (5, dict(dx=-3, lean=-3, hy=1, **sqw(1))), (6, dict(dx=-3, lean=-3, hy=1)),
         (7, dict(dx=-3, lean=-3, hy=1)), (8, dict(dx=-3, lean=-2, hy=1)), (9, dict(dx=-3, lean=-2, hy=0)), (10, dict(dx=-2, lean=-1)),
         (11, dict(dx=-2, lean=-1)), (12, dict(dx=-1)), (13, dict(dx=-1)), (15, {})]
    P = keyframes(c.n, K)
    c.poses = P
    P[4]["out"] = c.ramp.l
    rp, kp = fxramp(c.kit["attack"].get("fx"), c)
    x0, y0 = boca(c, 5)
    for i in range(1, 4):                                   # inspira: partículas entram no focinho
        c.O(i, lambda d, i=i: [mote(d, kp, x0 - 14 + i * 4 + k * 3, y0 - 5 + k * 5 - i, rp, .5 + i * .1, k) for k in range(3)])
    for f in range(4, 11):                                  # cone de partículas, abre com a idade
        for k in range(4):
            spread = (k - 1.5) * (.55 + (f - 4) * .09)
            c.sim.emit(f, x0 - 1, y0, -3.6 - (k % 2) * .8, spread, 9, ph=k + f, fr=.96, g=0)
    desenha_sim(c, 4, 15, fn=lambda d, x, y, q, ph: mote(d, kp, x, y, rp, min(q, .9), ph))
    poeira_chao(c, 4, 5, lados=(1,))
    return P


def atk_dive(c):
    up = 13
    K = [(0, {}), (1, dict(dy=-5, lean=2, **sqw(-3)), "out"), (2, dict(dy=-up, lean=3, **sqw(-4)), "out"), (3, dict(dy=-up - 1, lean=3, **sqw(-4)), "hold"),
         (4, dict(dx=-9, dy=-7, lean=-4, **sqw(-4)), "in"), (5, dict(dx=-18, dy=-1, lean=-4, **sqw(-3)), "in"), (6, dict(dx=-19, dy=0, lean=-3, **sqw(4)), "hold"),
         (7, dict(dx=-19, dy=0, **sqw(3)), "hold"), (8, dict(dx=-17, dy=-3, **sqw(0))), (9, dict(dx=-12, dy=-5, lean=2)), (10, dict(dx=-8, dy=-4)),
         (11, dict(dx=-5, dy=-2)), (12, dict(dx=-3, dy=-1)), (13, dict(dx=-1)), (15, {})]
    P = keyframes(c.n, K)
    c.poses = P
    for i in (4, 5):
        P[i]["out"] = c.ramp.l
    xi, yi = borda(c, 6) - 5, GY - 6
    c.O(6, lambda d: (spoke(d, xi, yi, 2, 10, 8, c.ramp.w), plus(d, xi, yi, c.ramp.w, big=True)))
    c.O(7, lambda d: (ring(d, xi, yi, 10, 6, c.ramp.m, 1, dither=True), spoke(d, xi, yi, 5, 10, 8, c.ramp.l, .2)))
    for k in range(6):
        c.sim.emit(6, xi, yi, -2 + (k - 2.5) * 1.3, -2.2, 7, ph=k, fr=.8, g=.2)
    desenha_sim(c, 6, 13)
    for a in range(6):
        c.O(6 + a, lambda d, a=a: (dust(d, xi - 4, GY, a / 5.0, 2), dust(d, xi + 8, GY, a / 5.0, 1)))
    for i in (4, 5):
        c.O(i, lambda d, i=i: [linha(d, borda(c, i) + c.W + 2 + k, c.midy - 8 + P[i]["dy"] - k * 2 - 4 + i, borda(c, i) + c.W + 10 + k * 2, c.midy - 14 + P[i]["dy"] + k * 3 - i * 2, c.ramp.l) for k in range(3)])
    return P


def atk_slam(c):
    K = [(0, {}), (1, dict(**sqw(2)), "in"), (2, dict(**sqw(3)), "hold"), (3, dict(dy=-10, **sqw(-3)), "out"), (4, dict(dy=-15, **sqw(-4)), "out"),
         (5, dict(dy=-13, **sqw(-3)), "hold"), (6, dict(dy=0, hy=1, **sqw(5)), "in"), (7, dict(dy=0, **sqw(4)), "hold"), (8, dict(dy=0, **sqw(2))),
         (9, dict(dy=-2, **sqw(-1))), (10, dict(dy=0, **sqw(1))), (11, dict(dy=0)), (13, {}), (15, {})]
    P = keyframes(c.n, K)
    c.poses = P
    P[3]["out"] = c.ramp.l; P[4]["out"] = c.ramp.l
    P[6]["dx"] = 1; P[7]["dx"] = -1
    # onda de choque: elipses achatadas que correm para os dois lados
    for j, i in enumerate(range(6, 12)):
        rx = 10 + j * 8
        col = (c.ramp.w, c.ramp.l, c.ramp.m, c.ramp.a, c.ramp.k, c.ramp.k)[j]
        c.O(i, lambda d, rx=rx, col=col, j=j: ring(d, CX, GY - 2, rx, 4 - j // 3, col, 2 if j < 3 else 1, dither=(j > 3)))
    for k in range(8):                                      # pedras
        ang = math.pi + (k - 3.5) * .3
        c.sim.emit(6, CX + (k - 3.5) * 8, GY - 3, math.cos(ang) * 1.2, -3.4 - (k % 3) * .5, 9, ph=k, fr=.84, g=.3)
    desenha_sim(c, 6, 15, fn=lambda d, x, y, q, ph: mote(d, "shard", x, y, c.ramp, q, ph))
    for a in range(6):
        c.O(6 + a, lambda d, a=a: (dust(d, CX - c.W // 3, GY, a / 5.0, 2), dust(d, CX + c.W // 3, GY, a / 5.0, 2)))
    return P


def atk_roll(c):
    reach = int(min(22, max(10, CX - c.W // 2 - 16)))
    rot = [0, 0, 0, 1, 2, -1, 0, 1, 2, -1, 0, 0, 0, 0, 0, 0]       # giros de 90° exatos
    K = [(0, {}), (1, dict(dx=2, lean=2, **sqw(2))), (2, dict(dx=3, lean=3, **sqw(4)), "hold"), (3, dict(dx=-2, **sqw(-2)), "out"),
         (4, dict(dx=-reach // 3)), (5, dict(dx=-reach // 2)), (6, dict(dx=-reach * 3 // 4)), (7, dict(dx=-reach, dy=0)), (8, dict(dx=-reach, dy=-3), "out"),
         (9, dict(dx=-reach + 4, dy=-5)), (10, dict(dx=-reach // 2, dy=-2, **sqw(2))), (11, dict(dx=-reach // 3, **sqw(1))), (12, dict(dx=-4)),
         (13, dict(dx=-2)), (15, {})]
    P = keyframes(c.n, K)
    c.poses = P
    for i in range(3, 10):
        P[i]["lying"] = rot[i]
        P[i].pop("lean", None); P[i]["flash"] = 0
    P[3]["lying"] = 1
    # giro em passos de 90°: sequência 1,2,-1,0,1,2,-1 -> rotação completa por quadro par
    seq = [1, 2, -1, 0, 1, 2, -1]
    for j, i in enumerate(range(3, 10)):
        P[i]["lying"] = seq[j] if seq[j] else 0
    for i in range(4, 9):
        c.O(i, lambda d, i=i: [linha(d, borda(c, i) + c.W + 2, GY - 6 - k * 6, borda(c, i) + c.W + 10 + k * 3, GY - 6 - k * 6, c.ramp.l) for k in range(2)])
        c.O(i, lambda d, i=i: dust(d, borda(c, i) + c.W - 2, GY, (i - 4) / 5.0, 1))
    xi, yi = borda(c, 7) - 4, GY - 12
    c.O(8, lambda d: (spoke(d, xi, yi, 2, 9, 8, c.ramp.w), plus(d, xi, yi, c.ramp.w, big=True)))
    c.O(9, lambda d: ring(d, xi, yi, 9, 8, c.ramp.m, 1, dither=True))
    return P


def atk_tail(c):
    K = [(0, {}), (1, dict(dx=1, lean=-2, **sqw(1))), (2, dict(dx=2, lean=-3, hx=-1, **sqw(2))), (3, dict(dx=2, lean=-3, hx=-1, **sqw(3)), "hold"),
         (4, dict(dx=3, lean=4, hx=2, **sqw(-2)), "out"), (5, dict(dx=2, lean=4, hx=2, **sqw(-1)), "out"), (6, dict(dx=1, lean=3, **sqw(0)), "hold"),
         (7, dict(dx=1, lean=2), "hold"), (8, dict(dx=0, lean=1)), (9, dict(lean=0)), (11, dict(lean=-1)), (13, dict(lean=0)), (15, {})]
    P = keyframes(c.n, K)
    c.poses = P
    # vira de costas (espelho) para a cauda varrer o lado esquerdo do quadro
    for i in range(3, 12):
        P[i]["flip"] = 1
    for i in (4, 5):
        P[i]["out"] = c.ramp.l
    fy = c.midy + 2
    bx = CX - c.W // 2
    c.O(4, lambda d: (ring(d, bx + 14, fy, 18, 14, c.ramp.w, 3, a0=150, a1=250), ring(d, bx + 14, fy, 15, 12, c.ramp.l, 1, a0=160, a1=240)))
    c.O(5, lambda d: (ring(d, bx + 12, fy, 22, 15, c.ramp.l, 2, a0=145, a1=245), ring(d, bx + 12, fy, 19, 13, c.ramp.w, 1, a0=155, a1=235)))
    xi, yi = bx - 10, fy - 6
    c.O(6, lambda d: (spoke(d, xi, yi, 2, 9, 8, c.ramp.w), plus(d, xi, yi, c.ramp.w, big=True)))
    c.O(7, lambda d: (ring(d, xi, yi, 9, 8, c.ramp.m, 1, dither=True), spoke(d, xi, yi, 6, 10, 8, c.ramp.l, .2)))
    for k in range(6):
        c.sim.emit(6, xi, yi, -2.5 - (k % 2), (k - 2.5) * 1.0, 6, ph=k, fr=.74, g=.16)
    desenha_sim(c, 6, 12)
    poeira_chao(c, 4, 5, lados=(-1,))
    return P


def atk_sing(c):
    K = [(0, {}), (1, dict(hy=-1, **sqw(-1))), (2, dict(hy=-2, lean=1, **sqw(-3))), (3, dict(hy=-2, lean=1, **sqw(-3)), "hold"),
         (4, dict(dx=-2, lean=-2, hy=1, **sqw(1)), "out"), (5, dict(dx=-3, lean=-3, hy=1, **sqw(0)), "out"), (6, dict(dx=-3, lean=-3, hy=1)),
         (7, dict(dx=-3, lean=-2, hy=1)), (8, dict(dx=-3, lean=-2, hy=0)), (9, dict(dx=-2, lean=-1)), (10, dict(dx=-2, lean=-1)),
         (12, dict(dx=-1)), (13, dict(dx=0)), (15, {})]
    P = keyframes(c.n, K)
    c.poses = P
    P[4]["out"] = c.ramp.l
    rp, kp = fxramp(c.kit["attack"].get("fx"), c)
    x0, y0 = boca(c, 5)
    cols = [c.ramp.w, c.ramp.l, c.ramp.m, c.ramp.a, c.ramp.k]
    for j, i in enumerate(range(4, 11)):                    # arcos de som expandindo para a esquerda
        r = 5 + j * 5
        col = cols[min(j // 2 + (1 if j else 0), 4)] if j else cols[0]
        c.O(i, lambda d, x0=x0, y0=y0, r=r, col=col, j=j: (ring(d, x0 - r // 2, y0, r, r, col, 2 if j < 3 else 1, a0=125, a1=235, dither=j > 4),
                                                              ring(d, x0 - r // 2 - 3, y0, r + 3, r + 3, c.ramp.l, 1, a0=140, a1=220, dither=True) if j in (1, 2, 3) else None))
    for k in range(4):
        c.sim.emit(5 + k, x0 - 4, y0 - 2 + (k % 2) * 4, -2.6, (k - 1.5) * .8, 8, ph=k, fr=.9, g=-.02)
    desenha_sim(c, 5, 14, fn=lambda d, x, y, q, ph: mote(d, "note" if kp in ("star", "note", "ring") else kp, x, y, rp if kp != "star" else c.ramp, q, ph))
    return P


def atk_beam(c):
    K = [(0, {}), (1, dict(dx=2, lean=2, **sqw(1))), (2, dict(dx=3, lean=3, hy=-1, **sqw(2))), (3, dict(dx=3, lean=3, hy=-1, **sqw(3)), "hold"),
         (4, dict(dx=-2, lean=-3, **sqw(-2)), "out"), (5, dict(dx=-4, lean=-4, **sqw(-1))), (6, dict(dx=-4, lean=-3)), (7, dict(dx=-3, lean=-3)),
         (8, dict(dx=-3, lean=-2)), (9, dict(dx=-3, lean=-2)), (10, dict(dx=-2, lean=-1)), (11, dict(dx=-1)), (13, {}), (15, {})]
    P = keyframes(c.n, K)
    c.poses = P
    P[4]["out"] = c.ramp.l
    rp, kp = fxramp(c.kit["attack"].get("fx"), c)
    for i, r in ((1, 1), (2, 2), (3, 3)):
        c.O(i, lambda d, i=i, r=r: disco(d, boca(c, i)[0] - 2 - r, boca(c, i)[1], r, rp))
    x0, y0 = boca(c, 5)
    xt = max(10, alvo_x(c) - 4)
    esp = {4: 1, 5: 3, 6: 3, 7: 4, 8: 3, 9: 2, 10: 1}
    for i, th in esp.items():
        c.O(i, lambda d, th=th, x0=x0, y0=y0, i=i: (feixe(d, x0 - 2, y0, max(xt, x0 - 2 - (i - 3) * 22), y0, th, rp),
                                                  disco(d, x0 - 3, y0, th + 1, rp) if i < 10 else None))
    for i in range(5, 11):
        c.O(i, lambda d, i=i: (plus(d, xt, y0, rp.w, big=(i % 2 == 0)), spoke(d, xt, y0, 3, 8 if i < 8 else 6, 8, rp.l, i * .2)))
    for k in range(6):
        c.sim.emit(6 + k // 2, xt, y0, 1.6 + (k % 3) * .6, (k - 2.5) * 1.1, 7, ph=k, fr=.8, g=.12)
    desenha_sim(c, 6, 15, fn=lambda d, x, y, q, ph: mote(d, kp, x, y, rp, q, ph))
    poeira_chao(c, 4, 5, lados=(1,))
    return P


ATK = dict(headbutt=atk_headbutt, bite=atk_headbutt, swipe=atk_swipe, projectile=atk_projectile, breath=atk_breath,
           dive=atk_dive, slam=atk_slam, roll=atk_roll, tail=atk_tail, sing=atk_sing, beam=atk_beam)


# ================================================================== ESPECIAL
def _carga(c, cx, cy, rx, ry, n6=6):
    a0s = [c.rnd.random() * TAU for _ in range(10)]
    for i in range(0, n6):
        c.U(i, lambda d, i=i: halo(d, cx, cy + 3, rx + i * 2, ry + i, c.ramp))

        def conv(d, i=i):
            for k, a0 in enumerate(a0s):
                r = 40 - i * 6.5 - (k % 3) * 2
                a = a0 + i * .55
                if r > 6:
                    mote(d, c.kind, cx + math.cos(a) * r, cy + math.sin(a) * r * .75, c.ramp, (i / 6.0) * .5, k)
        c.O(i, conv)


def _calma(c):
    for a in range(5):
        c.O(19 + a, lambda d, a=a: [dust(d, CX - c.W // 3, GY, a / 4.0, 1), dust(d, CX + c.W // 3, GY, a / 4.0, 1)])


def _pose_sp(c, tipo="raise"):
    base = [(0, {}), (1, sqw(1)), (2, sqw(2)), (3, sqw(3)), (4, sqw(3)), (5, dict(**sqw(4)), "in")]
    if tipo == "raise":
        rest = [(6, dict(dy=-3, **sqw(-3)), "out"), (7, dict(dy=-6, **sqw(-4)), "out"), (8, dict(dy=-5, **sqw(-3))), (10, dict(dy=-4, **sqw(-2))),
                (12, dict(dy=-3, **sqw(-1))), (14, dict(dy=-2)), (17, dict(dy=-1)), (19, dict(dy=0)), (23, {})]
    elif tipo == "stomp":
        rest = [(6, dict(dy=-4, **sqw(-3)), "out"), (7, dict(dy=-6, **sqw(-3)), "out"), (8, dict(dy=0, **sqw(5)), "in"), (9, dict(dy=0, **sqw(3))),
                (10, dict(dy=-2, **sqw(-1))), (11, dict(dy=0, **sqw(4)), "in"), (13, dict(dy=0, **sqw(1))), (16, dict(dy=0)), (23, {})]
    elif tipo == "spin":
        rest = [(6, dict(dy=-3, **sqw(-3)), "out"), (7, dict(dy=-6, **sqw(-4)), "out"), (9, dict(dy=-7, **sqw(-3))), (12, dict(dy=-6, **sqw(-2))),
                (14, dict(dy=-3, **sqw(0))), (16, dict(dy=-1, **sqw(1))), (18, dict(dy=0)), (23, {})]
    else:  # hold (escudo/aura): encolhe e segura
        rest = [(6, dict(**sqw(4)), "hold"), (9, dict(**sqw(3))), (13, dict(**sqw(2))), (16, dict(**sqw(1))), (19, dict(**sqw(0))), (23, {})]
    P = keyframes(c.n, base + rest)
    for i in (3, 4, 5):
        P[i]["dx"] = (1, -1, 1)[i - 3]
    P[6]["flash"] = 1
    for i in (2, 3, 4, 5):
        P[i]["out"] = c.ramp.a if i < 4 else c.ramp.m
    for i in (7, 8, 9):
        P[i]["out"] = c.ramp.l if i == 7 else c.ramp.m
    return P


def sp_spiral(c):
    P = _pose_sp(c, "spin"); c.poses = P
    cx, cy = CX, c.midy - 2
    rx, ry = max(14, c.W // 2 + 6), c.H // 2 + 4
    _carga(c, cx, cy, rx, ry)
    c.U(6, lambda d: halo(d, cx, cy + 3, rx + 12, ry + 8, c.ramp))
    c.O(6, lambda d: (spoke(d, cx, cy, 5, 20, 16, c.ramp.w), spoke(d, cx, cy, 8, 14, 16, c.ramp.l, .2)))
    if c.p["alt"]:                                            # a mão da espiral muda por criatura
        sgn = -1
    else:
        sgn = 1
    for i in range(7, 20):
        def f(d, i=i):
            for h in range(2):
                for k in range(9):
                    t = (i - 7) * .55 - k * .13
                    r = 4 + max(t, 0) * 6 + k * 1.6
                    if t < 0:
                        continue
                    a = sgn * (TAU * (t * .35) + h * math.pi)
                    y = cy + 12 - (t * 3.4) + math.sin(a) * r * .32
                    x = cx + math.cos(a) * r
                    if k > 6:
                        px(d, x, y, c.ramp.a); px(d, x + 1, y, c.ramp.k)
                    elif k % 3 == 0:
                        mote(d, c.kind, x, y, c.ramp, min(.85, k / 9.0), h + k)
                    else:
                        for ddx, ddy in ((0, 0), (1, 0), (0, 1), (1, 1)):
                            px(d, x + ddx, y + ddy, c.ramp.l if k % 2 else c.ramp.m)
        c.O(i, f)
    radii = {7: 12, 9: 22, 11: 30, 13: 36}
    for i, r in radii.items():
        c.O(i, lambda d, r=r: ring(d, cx, cy, r, r * .8, c.ramp.l, 1, dither=True))
    for k in range(10):
        ang = TAU * k / 10
        c.sim.emit(7, cx, cy, math.cos(ang) * 5, math.sin(ang) * 4 - .5, 10, ph=k, fr=.8, g=.05)
    desenha_sim(c, 7, 17)
    _calma(c)
    return P


def sp_pillar(c):
    P = _pose_sp(c, "stomp"); c.poses = P
    cx, cy = CX, c.midy - 2
    _carga(c, cx, cy, max(14, c.W // 2 + 6), c.H // 2 + 4)
    px0 = max(16, CX - c.W // 2 - 14)
    alt = {7: 30, 8: 58, 9: 76, 10: 76, 11: 76, 12: 60, 13: 40, 14: 22}
    for i, h in alt.items():
        top = max(4, GY - h)
        wid = 3 if i in (7, 14) else 4
        def f(d, i=i, top=top, wid=wid):
            for y in range(top, GY + 1):
                for x in range(-wid, wid + 1):
                    ax = abs(x)
                    col = c.ramp.w if ax <= wid // 3 else c.ramp.l if ax <= wid * .66 else c.ramp.m
                    if (y + i) % 4 == 0 and ax == wid:
                        continue
                    px(d, px0 + x, y, col)
            plus(d, px0, top - 1, c.ramp.w, big=True)
            ring(d, px0, GY - 2, wid + 8 + (i - 7) * 3, 3, c.ramp.l, 1, dither=True)
        c.O(i, f)
        c.U(i, lambda d: halo(d, px0, GY - 20, 14, 36, c.ramp)) if 8 <= i <= 12 else None
    for k in range(10):
        c.sim.emit(8, px0 + (k - 5) * 2, GY - 6, (k - 4.5) * .5, -3.2 - (k % 3) * .6, 12, ph=k, fr=.9, g=.12)
    desenha_sim(c, 8, 20)
    for a in range(6):
        c.O(7 + a, lambda d, a=a: (dust(d, px0 - 6, GY, a / 5.0, 2), dust(d, px0 + 6, GY, a / 5.0, 2)))
    _calma(c)
    return P


def sp_rain(c):
    P = _pose_sp(c, "raise"); c.poses = P
    cx, cy = CX, c.midy - 2
    _carga(c, cx, cy, max(14, c.W // 2 + 6), c.H // 2 + 4)
    c.O(6, lambda d: (spoke(d, cx, cy, 5, 18, 12, c.ramp.w), spoke(d, cx, cy, 8, 13, 12, c.ramp.l, .26)))
    rp, kp = fxramp(c.kit["special"].get("fx"), c)
    cols = [CX - 50, CX - 34, CX - 20, CX - 6, CX + 8, CX + 22, CX + 36, CX + 50]
    for k, x in enumerate(cols):
        for rep in range(3):
            f0 = 7 + (k * 3 + rep * 6) % 10
            c.sim.emit(f0, x + (rep % 2) * 3, 4 + (k % 3) * 3, 0, 5.5, 14, ph=k + rep, fr=1.0, g=0)
    def gota(d, x, y, q, ph):
        if y < GY - 2:
            mote(d, kp, x, y, rp, .1 if q < .6 else .65, ph)
        else:
            ring(d, x, GY - 1, 3 + int(q * 4), 1, rp.l, 1, dither=(q > .8))
    for i in range(7, 21):
        c.O(i, lambda d, i=i: [gota(d, x, min(y, GY - 1), q, ph) for x, y, q, ph in c.sim.at(i)])
    for i in (8, 10, 12, 14):
        c.U(i, lambda d: halo(d, cx, 20, 52, 14, c.ramp))
    _calma(c)
    return P


def sp_beam(c):
    P = _pose_sp(c, "raise"); c.poses = P
    cx, cy = CX, c.midy - 2
    _carga(c, cx, cy, max(14, c.W // 2 + 6), c.H // 2 + 4)
    rp, kp = fxramp(c.kit["special"].get("fx"), c)
    x0, y0 = CX - c.W // 2 - 2, c.topy + int(c.H * .32) - 6
    dys = {7: -10, 8: -4, 9: 2, 10: 8, 11: 14, 12: 20, 13: 16, 14: 10}
    esp = {7: 2, 8: 4, 9: 5, 10: 5, 11: 5, 12: 4, 13: 3, 14: 2}
    for i, dy in dys.items():
        th = esp[i]
        c.O(i, lambda d, dy=dy, th=th: (feixe(d, x0 - 2, y0, 10, min(GY - 2, y0 + dy * 2), th, rp), disco(d, x0 - 3, y0, th + 1, rp)))
        c.O(i, lambda d, dy=dy, th=th: (plus(d, 10, min(GY - 2, y0 + dy * 2), rp.w, big=True), spoke(d, 10, min(GY - 2, y0 + dy * 2), 3, 8, 8, rp.l, dy * .1)))
    for k in range(10):
        c.sim.emit(8 + k // 2, 12, y0 + (k % 5) * 6, 1.8, -1.2 + (k % 3) * .6, 8, ph=k, fr=.8, g=.1)
    desenha_sim(c, 8, 18, fn=lambda d, x, y, q, ph: mote(d, kp, x, y, rp, q, ph))
    _calma(c)
    return P


def sp_petals(c):
    P = _pose_sp(c, "raise"); c.poses = P
    cx, cy = CX, c.midy - 2
    _carga(c, cx, cy, max(14, c.W // 2 + 6), c.H // 2 + 4)
    rp, kp = fxramp(c.kit["special"].get("fx"), c)
    c.U(6, lambda d: halo(d, cx, cy + 3, c.W // 2 + 18, c.H // 2 + 12, c.ramp))
    c.O(6, lambda d: spoke(d, cx, cy, 5, 22, 12, c.ramp.w))
    for k in range(16):
        ang = TAU * k / 16 + .2
        c.sim.emit(7, cx, cy, math.cos(ang) * 5.4, math.sin(ang) * 4 - 1.5, 14, ph=k, fr=.86, g=.12)
    for k in range(14):
        c.sim.emit(10 + k % 6, 14 + (k * 11) % (FW - 28), 6 + (k % 3) * 4, math.sin(k) * .5, 2.4, 16, ph=k, fr=1.0, g=.08)
    def petalo(d, x, y, q, ph):
        mote(d, kp if kp != "star" else "leaf", x + round(math.sin(ph + q * 7) * 2), y, rp if kp != "star" else Ramp("15_fairy"), q, ph)
    desenha_sim(c, 7, 23, fn=petalo)
    c.O(8, lambda d: ring(d, cx, cy, 16, 13, c.ramp.l, 1, dither=True))
    c.O(10, lambda d: ring(d, cx, cy, 28, 22, c.ramp.m, 1, dither=True))
    _calma(c)
    return P


def sp_notes(c):
    P = _pose_sp(c, "raise"); c.poses = P
    cx, cy = CX, c.midy - 2
    _carga(c, cx, cy, max(14, c.W // 2 + 6), c.H // 2 + 4)
    rp = Ramp("19_sound")
    for pulso, f0 in enumerate((6, 11, 16)):
        for j in range(5):
            r = 8 + j * 7
            col = (rp.w, rp.l, rp.m, rp.a, rp.k)[j]
            c.O(f0 + j // 2 + (1 if j > 1 else 0) if f0 + j // 2 < 23 else 22,
                lambda d, r=r, col=col, j=j: ring(d, cx, cy, r, r * .8, col, 2 if j < 2 else 1, dither=j > 2))
    for k in range(12):
        ang = TAU * k / 12
        c.sim.emit(7 + (k % 3) * 4, cx, topy_or(c), math.cos(ang) * 2.4, -2.2 + math.sin(ang) * 1.4, 11, ph=k, fr=.88, g=.05)
    desenha_sim(c, 7, 23, fn=lambda d, x, y, q, ph: mote(d, "note", x, y, rp, q, ph))
    _calma(c)
    return P


def topy_or(c):
    return c.topy + 6


def sp_quake(c):
    P = _pose_sp(c, "stomp"); c.poses = P
    cx, cy = CX, c.midy - 2
    _carga(c, cx, cy, max(14, c.W // 2 + 6), c.H // 2 + 4, n6=5)
    for i in (8, 11):
        P[i]["dx"] = 1
    rp, kp = fxramp(c.kit["special"].get("fx"), c)
    for i in range(8, 18):
        def rach(d, i=i):
            ext = min(54, 8 + (i - 8) * 7)
            for s in (-1, 1):
                x, y = CX + s * 6, GY + 1
                for st in range(ext):
                    x += s * 1
                    y += (1 if (st // 5) % 2 else -1) if st % 5 == 4 else 0
                    yy = min(GY + 3, max(GY - 3, y))
                    px(d, x, yy, c.ramp.k if st > ext - 8 else c.ramp.a)
                    if st % 7 == 3:
                        px(d, x, yy - 1, c.ramp.l)
        c.O(i, rach)
    for j, i in enumerate((8, 11)):
        for k in range(8):
            ang = math.pi + (k - 3.5) * .35
            c.sim.emit(i, CX + (k - 3.5) * 7, GY - 3, math.cos(ang) * 1.5, -3.4 - (k % 3) * .6, 9, ph=k + j, fr=.84, g=.3)
    desenha_sim(c, 8, 22, fn=lambda d, x, y, q, ph: mote(d, "shard", x, y, c.ramp, q, ph))
    for a in range(7):
        c.O(8 + a, lambda d, a=a: [dust(d, CX - c.W // 3, GY, a / 6.0, 2), dust(d, CX + c.W // 3, GY, a / 6.0, 2)])
        c.O(11 + a, lambda d, a=a: [dust(d, CX - c.W // 2 - 6, GY, a / 6.0, 2), dust(d, CX + c.W // 2 + 6, GY, a / 6.0, 2)])
    _calma(c)
    return P


def sp_mist(c):
    P = _pose_sp(c, "hold"); c.poses = P
    cx, cy = CX, c.midy - 2
    _carga(c, cx, cy, max(14, c.W // 2 + 6), c.H // 2 + 4)
    rp, kp = fxramp(c.kit["special"].get("fx") or "smoke", c)
    c.U(6, lambda d: halo(d, cx, cy + 3, c.W // 2 + 18, c.H // 2 + 12, c.ramp))
    for i in range(7, 19):
        c.U(i, lambda d, i=i: halo(d, cx, cy + 3, c.W // 2 + 14 + (i % 3) * 3, c.H // 2 + 8 + (i % 2) * 3, c.ramp))
    for k in range(20):
        ang = TAU * k / 20
        c.sim.emit(7 + (k % 5), cx + math.cos(ang) * c.W * .25, GY - 6, math.cos(ang) * 2.0, -.4 - (k % 3) * .35, 14, ph=k, fr=.93, g=-.01)
    desenha_sim(c, 7, 23, fn=lambda d, x, y, q, ph: mote(d, "smoke" if kp in ("star", "smoke") else kp, x, y, rp if kp != "star" else c.ramp, min(q, .8), ph))
    for i in (8, 11, 14):
        c.O(i, lambda d, i=i: ring(d, cx, GY - 3, 14 + (i - 8) * 4, 5, c.ramp.l, 1, dither=True))
    _calma(c)
    return P


def sp_orbit(c):
    P = _pose_sp(c, "raise"); c.poses = P
    cx, cy = CX, c.midy - 2
    _carga(c, cx, cy, max(14, c.W // 2 + 6), c.H // 2 + 4)
    rp, kp = fxramp(c.kit["special"].get("fx"), c)
    R = c.W // 2 + 10
    n = 4
    for i in range(6, 15):
        def f(d, i=i):
            for k in range(n):
                a = TAU * k / n + (i - 6) * .75
                x = cx + math.cos(a) * R
                y = cy + math.sin(a) * R * .45
                disco(d, x, y, 2 + (1 if math.sin(a) > 0 else 0), rp)
                for t in range(1, 4):
                    px(d, cx + math.cos(a - t * .22) * R, cy + math.sin(a - t * .22) * R * .45, rp.l if t == 1 else rp.m)
        c.O(i, f)
    for i in range(15, 19):
        def g(d, i=i):
            for k in range(n):
                a = TAU * k / n + 8 * .75
                dx = math.cos(a) * (R + (i - 14) * 9)
                dy = math.sin(a) * (R * .45 + (i - 14) * 5)
                disco(d, cx + dx, cy + dy, 2, rp)
                px(d, cx + dx * .8, cy + dy * .8, rp.l)
        c.O(i, g)
    for k in range(n):
        a = TAU * k / n + 8 * .75
        xe, ye = cx + math.cos(a) * (R + 40), cy + math.sin(a) * (R * .45 + 22)
        c.O(19, lambda d, xe=xe, ye=ye: (plus(d, xe, ye, rp.w, big=True), spoke(d, xe, ye, 2, 6, 8, rp.l)))
    _calma(c)
    return P


def sp_storm(c):
    P = _pose_sp(c, "spin"); c.poses = P
    cx, cy = CX, c.midy - 2
    _carga(c, cx, cy, max(14, c.W // 2 + 6), c.H // 2 + 4)
    rp, kp = fxramp(c.kit["special"].get("fx"), c)
    px0 = max(24, CX - c.W // 2 - 16)
    for i in range(7, 20):
        def f(d, i=i):
            for y in range(max(6, GY - 78), GY + 1, 3):
                hw = 3 + (GY - y) * .22
                ph = i * .9 + y * .13
                x1 = px0 + math.sin(ph) * hw
                x2 = px0 - math.sin(ph) * hw
                for x in (x1, x2):
                    col = rp.w if (y // 3) % 3 == 0 else rp.l if (y // 3) % 3 == 1 else rp.m
                    px(d, x, y, col); px(d, x + 1, y, col)
                    if math.cos(ph) > 0:
                        px(d, x, y + 1, rp.a)
        c.O(i, f)
        if 8 <= i <= 17:
            c.U(i, lambda d: halo(d, px0, GY - 36, 12, 38, c.ramp))
    for k in range(12):
        c.sim.emit(7 + k % 4, px0 - 6 + (k % 3) * 6, GY - 6, 1.4 * (1 if k % 2 else -1), -2.6 - (k % 3) * .5, 12, ph=k, fr=.9, g=.04)
    desenha_sim(c, 7, 22, fn=lambda d, x, y, q, ph: mote(d, kp, x, y, rp, q, ph))
    for a in range(6):
        c.O(7 + a, lambda d, a=a: (dust(d, px0 - 6, GY, a / 5.0, 2), dust(d, px0 + 6, GY, a / 5.0, 2)))
    _calma(c)
    return P


def sp_dome(c):
    P = _pose_sp(c, "hold"); c.poses = P
    cx, cy = CX, c.midy
    rx, ry = c.W // 2 + 12, c.H // 2 + 10
    _carga(c, cx, cy, max(14, c.W // 2 + 6), c.H // 2 + 4, n6=5)
    for i in range(6, 20):
        def f(d, i=i):
            k = min(1.0, (i - 5) / 3.0) * (1.0 if i < 17 else 1 - (i - 16) / 4.0)
            r1, r2 = rx * k, ry * k
            ring(d, cx, GY - 2 - (ry * 0.55) + (cy - GY + ry * .55) * 0, r1, r2, c.ramp.w if i % 4 < 2 else c.ramp.l, 2, a0=180, a1=360)
            ring(d, cx, GY - 2 - (ry * 0.55), r1 - 3, r2 - 3, c.ramp.m, 1, a0=185, a1=355, dither=True)
            for m in range(5):                                 # brilho viajando pela cúpula
                a = math.radians(200 + ((i * 17 + m * 36) % 140))
                px(d, cx + math.cos(a) * r1, GY - 2 - ry * .55 + math.sin(a) * r2, c.ramp.w)
        c.O(i, f)
        if 7 <= i <= 17:
            c.U(i, lambda d: halo(d, cx, cy, rx + 6, ry + 6, c.ramp))
    _calma(c)
    return P


def sp_rays(c):
    P = _pose_sp(c, "raise"); c.poses = P
    cx, cy = CX, c.midy - 2
    _carga(c, cx, cy, max(14, c.W // 2 + 6), c.H // 2 + 4)
    c.U(6, lambda d: halo(d, cx, cy + 3, c.W // 2 + 18, c.H // 2 + 12, c.ramp))
    for i in range(6, 20):
        L = (12, 30, 42, 46, 46, 44, 40, 36, 32, 28, 24, 18, 12, 8)[i - 6]
        c.O(i, lambda d, i=i, L=L: (spoke(d, cx, cy, 6, L, 12, c.ramp.w if i % 2 == 0 else c.ramp.l, i * .13 * (1 if c.p["alt"] else -1)),
                                    spoke(d, cx, cy, 10, max(12, L - 6), 12, c.ramp.m, i * .13 * (1 if c.p["alt"] else -1) + .26)))
    for k in range(12):
        ang = TAU * k / 12
        c.sim.emit(8, cx, cy, math.cos(ang) * 3, math.sin(ang) * 2.4, 12, ph=k, fr=.9, g=-.02)
    desenha_sim(c, 8, 20)
    c.O(7, lambda d: plus(d, cx, cy, c.ramp.w, big=True))
    _calma(c)
    return P


SP = dict(spiral=sp_spiral, pillar=sp_pillar, rain=sp_rain, beam=sp_beam, petals=sp_petals, notes=sp_notes, quake=sp_quake,
          mist=sp_mist, orbit=sp_orbit, storm=sp_storm, dome=sp_dome, rays=sp_rays)


# ================================================================== DANO
def hurt_base(c, K):
    P = keyframes(c.n, K)
    c.poses = P
    return P


def _golpe(c, P):
    hxp, hyp = CX - c.W // 2 - 4, c.midy - 4
    red = (255, 106, 106, 255); redl = (255, 168, 168, 255)
    c.O(0, lambda d: (spoke(d, hxp, hyp, 2, 10, 10, c.ramp.w), spoke(d, hxp, hyp, 3, 7, 10, red, .31)))
    c.O(1, lambda d: (spoke(d, hxp - 2, hyp - 2, 5, 10, 8, redl, .39), [px(d, hxp + 4 + k * 2, hyp + 8 + k, red) for k in range(4)]))
    P[0]["flash"] = 1; P[1]["flash"] = 2


def hurt_spin(c):
    P = hurt_base(c, [(0, dict(lean=2, **sqw(2)), "hold"), (1, dict(dx=3, lean=3, dy=-2, **sqw(0)), "out"), (2, dict(dx=7, dy=-7, **sqw(-2)), "out"),
                      (3, dict(dx=9, dy=-9, **sqw(-1))), (4, dict(dx=10, dy=-8)), (5, dict(dx=10, dy=-5)), (6, dict(dx=9, dy=-2, **sqw(2)), "in"),
                      (7, dict(dx=8, **sqw(4)), "hold"), (8, dict(dx=7, **sqw(2))), (9, dict(dx=6, **sqw(0))), (11, dict(dx=4, lean=1)),
                      (13, dict(dx=2)), (14, dict(dx=1)), (15, {})])
    _golpe(c, P)
    for i, f in ((2, 1), (3, 0), (4, 1), (5, 0)):           # roda de lado: espelha em quadros alternados
        P[i]["flip"] = f
    for i in (6, 7, 8):
        P[i]["flash"] = 0
    for a in range(5):
        c.O(7 + a, lambda d, a=a: dust(d, CX + c.W // 3 + 6, GY, a / 4.0, 1))
    return P


def hurt_shiver(c):
    K = [(0, dict(lean=2, **sqw(2)), "hold"), (1, dict(dx=2, lean=3, **sqw(1)), "out"), (2, dict(dx=3, lean=3), "out")] + \
        [(i, dict(dx=3 - (i // 4), lean=3)) for i in (4, 8, 11)] + [(13, dict(dx=1)), (15, {})]
    P = hurt_base(c, K)
    _golpe(c, P)
    for i in range(3, 12):                                    # treme no lugar (±1 px)
        P[i]["dx"] = P[i].get("dx", 0) + (1 if i % 2 else -1)
        P[i]["sq"] = P[i].get("sq", 0) + (1 if i % 3 == 0 else 0)
    for i in range(4, 11):
        c.O(i, lambda d, i=i: [plus(d, CX + (-1) ** k * (c.W // 2 + 6 + k), c.midy - 6 + k * 5 + (i % 2), c.ramp.l) for k in range(2)])
    return P


def hurt_hop(c):
    P = hurt_base(c, [(0, dict(lean=2, **sqw(2)), "hold"), (1, dict(dx=2, dy=-4, lean=3, **sqw(-2)), "out"), (2, dict(dx=4, dy=-9, lean=3, **sqw(-3)), "out"),
                      (3, dict(dx=5, dy=-10, **sqw(-2))), (4, dict(dx=5, dy=-7), "in"), (5, dict(dx=5, dy=-2, **sqw(1)), "in"), (6, dict(dx=5, **sqw(4))),
                      (7, dict(dx=5, dy=-3, **sqw(-1))), (8, dict(dx=4, dy=0, **sqw(2))), (9, dict(dx=3, **sqw(0))), (11, dict(dx=2)), (13, dict(dx=1)), (15, {})])
    _golpe(c, P)
    poeira_chao(c, 5, 5, lados=(1,), off=c.W // 3 + 6)
    return P


def hurt_squash(c):
    P = hurt_base(c, [(0, dict(lean=2, **sqw(3)), "hold"), (1, dict(dx=2, lean=2, **sqw(5)), "out"), (2, dict(dx=3, **sqw(6)), "hold"), (3, dict(dx=3, **sqw(6)), "hold"),
                      (4, dict(dx=3, **sqw(4))), (5, dict(dx=3, dy=-4, **sqw(-3)), "out"), (6, dict(dx=3, dy=-2, **sqw(-1))), (7, dict(dx=3, **sqw(3))),
                      (8, dict(dx=2, **sqw(1))), (10, dict(dx=1, **sqw(-1))), (12, dict(**sqw(0))), (15, {})])
    _golpe(c, P)
    for a in range(5):
        c.O(2 + a, lambda d, a=a: [dust(d, CX - c.W // 2 - 4, GY, a / 4.0, 1), dust(d, CX + c.W // 2 + 4, GY, a / 4.0, 1)])
    return P


def hurt_crumble(c):
    P = hurt_base(c, [(0, dict(lean=2, **sqw(2)), "hold"), (1, dict(dx=2, lean=3, **sqw(1)), "out"), (2, dict(dx=4, lean=4, **sqw(0)), "out"), (3, dict(dx=4, lean=3)),
                      (4, dict(dx=3, lean=2, **sqw(1)), "hold"), (6, dict(dx=3, lean=2)), (8, dict(dx=2, lean=1)), (10, dict(dx=1, lean=0)), (12, dict(dx=0)), (15, {})])
    _golpe(c, P)
    P[5]["flash"] = 1
    P[6]["flash"] = 0
    for k in range(8):
        c.sim.emit(2, CX - c.W // 3 + k * (c.W // 6), c.midy - 8 + (k % 3) * 4, (k - 3.5) * .5, -1.6 - (k % 2), 10, ph=k, fr=.9, g=.3)
    desenha_sim(c, 2, 12, fn=lambda d, x, y, q, ph: mote(d, "shard" if c.kind not in ("leaf", "drop", "bubble") else c.kind, x, y, c.ramp, q, ph))
    poeira_chao(c, 3, 5, lados=(1,))
    return P


def hurt_flicker(c):
    P = hurt_base(c, [(0, dict(lean=2, **sqw(2)), "hold"), (1, dict(dx=2, lean=3), "out"), (2, dict(dx=4, lean=4), "out"), (3, dict(dx=4, lean=3)),
                      (5, dict(dx=3, lean=3)), (8, dict(dx=2, lean=2)), (11, dict(dx=1)), (13, dict(dx=0)), (15, {})])
    _golpe(c, P)
    P[0]["flash"] = 1; P[1]["flash"] = 2
    for i in (3, 5, 7):
        P[i]["flash"] = 2                                       # apaga em silhueta escura, alternado
    for i in (4, 6):
        P[i]["flash"] = 1
    for i in range(8, 12):
        P[i]["desat"] = .5 if i % 2 == 0 else 0
    return P


def hurt_stagger(c):
    P = hurt_base(c, [(0, dict(lean=2, **sqw(2)), "hold"), (1, dict(dx=3, lean=4, hx=2), "out"), (2, dict(dx=6, lean=4, hx=2), "out"), (3, dict(dx=7, lean=-3, hx=-2)),
                      (4, dict(dx=6, lean=4, hx=2)), (5, dict(dx=7, lean=-4, hx=-2)), (6, dict(dx=5, lean=3, hx=1)), (7, dict(dx=5, lean=-2, hx=-1)),
                      (8, dict(dx=4, lean=2)), (9, dict(dx=3, lean=-1)), (11, dict(dx=2, lean=1)), (13, dict(dx=1)), (15, {})])
    _golpe(c, P)
    for i in range(4, 10):
        c.O(i, lambda d, i=i: [plus(d, CX + 7 + math.cos(i * .9 + k * math.pi) * 9, c.topy - 1 + math.sin(i * .9 + k * math.pi) * 3, (255, 227, 122, 255) if k else (255, 255, 255, 255)) for k in range(2)])
    return P


HURT = dict(spin=hurt_spin, shiver=hurt_shiver, hop=hurt_hop, squash=hurt_squash, crumble=hurt_crumble, flicker=hurt_flicker, stagger=hurt_stagger)


# ================================================================== DESMAIAR
def _alma(c, f0, tag=None):
    rp, kp = fxramp(tag, c)
    n = c.n
    if tag:
        for k in range(3):
            c.sim.emit(f0, CX + 4 + (k - 1) * 7, GY - 14 - k * 2, 0, -1.0, 9, ph=k, fr=.93)
        for i in range(f0, n):
            c.O(i, lambda d, i=i: [mote(d, kp, x, y, rp, min(q, .8), ph) for x, y, q, ph in c.sim.at(i)])
        return
    for k in range(3):
        c.sim.emit(f0, CX + 4 + (k - 1) * 7, GY - 14 - k * 2, 0, -1.0, 9, ph=k, fr=.93)
    for i in range(f0, n):
        c.O(i, lambda d, i=i: [plus(d, x, y, (255, 243, 176, 255) if int(q * 5) % 2 else (255, 255, 255, 255), big=(q < .3 and ph == 1)) for x, y, q, ph in c.sim.at(i)])
    for i in (17, 19):
        c.O(i, lambda d: plus(d, CX + 2, GY - 24, (255, 243, 176, 255)))


def _deita(c, P, i0, desat0=11):
    for i in range(i0, c.n):
        P[i]["lying"] = -1 if "lying" not in P[i] else P[i]["lying"]
    for i in range(desat0, c.n):
        P[i]["desat"] = max(P[i].get("desat", 0), .5)


def faint_slump(c):
    P = [dict(flash=1), dict(dx=1, lean=-1, **sqw(2)), dict(dx=1, lean=-2, **sqw(3)), dict(dx=2, lean=-2, **sqw(4)), dict(dx=2, lean=-3, hy=1, **sqw(5)),
         dict(dx=3, lean=-3, hy=1, **sqw(6)), dict(dx=3, lean=-4, hy=2, **sqw(6)), dict(dx=3, lean=2, hy=2, **sqw(5)), dict(dx=3, dy=-2, lying=-1, flash=1),
         dict(dx=3, dy=0, lying=-1, **sqw(2)), dict(dx=3, dy=0, lying=-1, **sqw(1))]
    P += [dict(dx=3, lying=-1) for _ in range(c.n - len(P))]
    _deita(c, P, 8)
    for a in range(6):
        c.O(3 + a, lambda d, a=a: (dust(d, CX - c.W // 2 - 4, GY, a / 5.0, 1), dust(d, CX + c.W // 2 + 4, GY, a / 5.0, 1)))
    c.poses = P
    return P


def faint_curl(c):
    P = [dict(flash=1), dict(dx=1, lean=2, **sqw(2)), dict(dx=2, lean=3, **sqw(4)), dict(dx=3, lean=3, hy=1, **sqw(5)), dict(dx=4, lean=2, hy=2, **sqw(6)),
         dict(dx=4, dy=-3, hy=2, **sqw(5)), dict(dx=5, dy=-4, lying=1, flash=1), dict(dx=5, dy=-2, lying=1), dict(dx=5, dy=0, lying=1, **sqw(2)),
         dict(dx=5, dy=-1, lying=1), dict(dx=5, dy=0, lying=1, **sqw(1))]
    P += [dict(dx=5, lying=1) for _ in range(c.n - len(P))]
    for i in range(11, c.n):
        P[i]["desat"] = .5
    poeira_chao_lado = lambda: [c.O(7 + a, lambda d, a=a: dust(d, CX + 10, GY, a / 5.0, 1)) for a in range(6)]
    poeira_chao_lado()
    c.poses = P
    return P


def faint_descend(c):
    P = [dict(flash=1), dict(dx=0, dy=-2, lean=1, **sqw(-1)), dict(dx=1, dy=-5, lean=2, **sqw(-2)), dict(dx=2, dy=-6, lean=3, **sqw(-2)), dict(dx=3, dy=-6, lean=-3, wave=2, ph=1.0),
         dict(dx=3, dy=-5, lean=3, wave=2, ph=2.0), dict(dx=4, dy=-4, lean=-2, wave=1, ph=3.0), dict(dx=4, dy=-3, lean=2, wave=1, ph=4.0),
         dict(dx=5, dy=-2, lean=-1), dict(dx=5, dy=-1, lying=-1, flash=1), dict(dx=5, dy=0, lying=-1, **sqw(2)), dict(dx=5, dy=0, lying=-1, **sqw(1))]
    P += [dict(dx=5, lying=-1) for _ in range(c.n - len(P))]
    for i in range(12, c.n):
        P[i]["desat"] = .5
    c.poses = P
    return P


def faint_stone(c):
    P = [dict(flash=1), dict(desat=.2), dict(desat=.4, lean=-1), dict(desat=.6, lean=-1), dict(desat=.8, lean=-2), dict(desat=.9, lean=-3), dict(desat=1, lean=-4, dx=1),
         dict(desat=1, lean=-4, dx=2, flash=0), dict(desat=1, dx=3, lying=-1, flash=1), dict(desat=1, dx=3, lying=-1)]
    P += [dict(desat=1, dx=3, lying=-1) for _ in range(c.n - len(P))]
    for i in range(c.n):
        if P[i].get("desat", 0) >= 1:
            P[i]["desat"] = .9
    for a in range(6):
        c.O(7 + a, lambda d, a=a: (dust(d, CX - c.W // 2, GY, a / 5.0, 2), dust(d, CX + c.W // 2 + 6, GY, a / 5.0, 2)))
    for k in range(6):
        c.sim.emit(7, CX - 8 + k * 4, GY - 6, (k - 2.5) * .6, -2.2, 8, ph=k, fr=.84, g=.28)
    desenha_sim(c, 7, 15, fn=lambda d, x, y, q, ph: mote(d, "shard", x, y, c.ramp, q, ph))
    c.poses = P
    return P


def faint_spin_down(c):
    P = [dict(flash=1), dict(dx=2, lean=2, **sqw(2)), dict(dx=4, dy=-3, lean=3, **sqw(-2), flip=1), dict(dx=5, dy=-7, lean=2, **sqw(-3)),
         dict(dx=6, dy=-9, flip=1, **sqw(-2)), dict(dx=7, dy=-9), dict(dx=7, dy=-7, flip=1), dict(dx=7, dy=-4, lying=-1, flash=1),
         dict(dx=6, dy=-1, lying=-1, **sqw(2)), dict(dx=5, dy=-3, lying=-1), dict(dx=5, dy=0, lying=-1, **sqw(1))]
    P += [dict(dx=5, lying=-1) for _ in range(c.n - len(P))]
    for i in range(11, c.n):
        P[i]["desat"] = .5
    for a in range(6):
        c.O(8 + a, lambda d, a=a: (dust(d, CX - 14, GY, a / 5.0, 2), dust(d, CX + 18, GY, a / 5.0, 2)))
    c.poses = P
    return P


def faint_hop_dead(c):
    P = [dict(flash=1), dict(dx=2, lean=2, **sqw(2)), dict(dx=4, dy=-4, lean=3, **sqw(-3)), dict(dx=5, dy=-6, lean=3, **sqw(-3)), dict(dx=6, dy=-2, **sqw(1)),
         dict(dx=6, dy=0, **sqw(4)), dict(dx=6, dy=-4, lean=2, **sqw(-2)), dict(dx=7, dy=-5, lean=3), dict(dx=7, dy=-1, lying=-1, flash=1),
         dict(dx=7, dy=-3, lying=-1, **sqw(2)), dict(dx=6, dy=0, lying=-1, **sqw(2)), dict(dx=6, dy=-1, lying=-1)]
    P += [dict(dx=6, lying=-1) for _ in range(c.n - len(P))]
    for i in range(12, c.n):
        P[i]["desat"] = .5
    for a in range(6):
        c.O(4 + a, lambda d, a=a: dust(d, CX + 24, GY, a / 5.0, 1))
        c.O(8 + a, lambda d, a=a: (dust(d, CX - 12, GY, a / 5.0, 2), dust(d, CX + 22, GY, a / 5.0, 2)))
    c.poses = P
    return P


FAINT = dict(slump=faint_slump, curl=faint_curl, descend=faint_descend, stone=faint_stone, spin_down=faint_spin_down, hop_dead=faint_hop_dead)


# ================================================================== VITÓRIA
def _gl(c, rampk=None):
    return fxramp(c.kit["victory"].get("trail"), c)


def vic_jumps3(c):
    hh = {"heavy": 4, "float": 5}.get(c.loco, 6)
    K = [(0, {}), (1, sqw(2)), (2, dict(dy=-hh, **sqw(-3)), "out"), (3, dict(dy=0, **sqw(3)), "in"), (4, sqw(1)), (5, dict(dy=-hh - 1, **sqw(-3)), "out"),
         (6, dict(dy=0, **sqw(3)), "in"), (7, sqw(1)), (8, dict(dy=-hh - 3, **sqw(-4)), "out"), (9, dict(dy=-hh - 4, **sqw(-3))), (10, dict(dy=0, hy=1, **sqw(4)), "in"),
         (11, sqw(1)), (12, dict(dy=-1, **sqw(-1))), (13, dict(dy=0)), (15, {})]
    P = keyframes(c.n, K)
    c.poses = P
    rp, kp = _gl(c)
    for i in (3, 6, 10):
        c.O(i, lambda d, i=i: [dust(d, CX - c.W // 3, GY, 0, 1), dust(d, CX + c.W // 3, GY, 0, 1), plus(d, CX - c.W // 2 - 3, c.topy + 4, rp.w, big=True), plus(d, CX + c.W // 2 + 3, c.topy + 6, rp.l)])
    for k in range(8):
        c.sim.emit(8 + (k % 2), CX + (k - 3.5) * 7, c.topy + 10, (k - 3.5) * .3, -2.6, 9, ph=k, fr=.86, g=.2)
    desenha_sim(c, 8, 15, fn=lambda d, x, y, q, ph: mote(d, kp, x, y, rp, q, ph))
    return P


def vic_spin(c):
    P = keyframes(c.n, [(0, {}), (1, sqw(2)), (2, sqw(3)), (3, dict(dy=-4, **sqw(-3)), "out"), (4, dict(dy=-9, **sqw(-3)), "out"), (5, dict(dy=-12, **sqw(-2))),
                        (6, dict(dy=-12, **sqw(-1))), (7, dict(dy=-10)), (8, dict(dy=-6, **sqw(-2)), "in"), (9, dict(dy=-1, **sqw(-3)), "in"),
                        (10, dict(dy=0, **sqw(4))), (11, sqw(1)), (12, dict(dy=-1, **sqw(-1))), (13, {}), (15, {})])
    c.poses = P
    for i, f in ((4, 1), (5, 0), (6, 1), (7, 0), (8, 1)):
        P[i]["flip"] = f                                     # pirueta: vira de lado em quadros alternados
    rp, kp = _gl(c)
    cx, cy = CX, c.midy - 10
    for i in range(5, 9):
        c.O(i, lambda d, i=i: (ring(d, cx, cy, 24 + (i - 5) * 3, 10, rp.l if i % 2 else rp.w, 1, a0=0 if i % 2 else 180, a1=180 if i % 2 else 360, dither=(i > 6)),
                               [plus(d, cx + math.cos(i * 1.7 + k * 2.1) * 26, cy + math.sin(i * 1.7 + k * 2.1) * 9, rp.l, big=(k == 0)) for k in range(3)]))
    for k in range(8):
        c.sim.emit(5, CX + (k - 3.5) * 6, c.topy + 6, (k - 3.5) * .5, -2.4, 9, ph=k, fr=.86, g=.24)
    desenha_sim(c, 5, 14, fn=lambda d, x, y, q, ph: mote(d, kp, x, y, rp, q, ph))
    for a in range(5):
        c.O(10 + a, lambda d, a=a: (dust(d, CX - c.W // 3, GY, a / 4.0, 1), dust(d, CX + c.W // 3, GY, a / 4.0, 1)))
    return P


def vic_roar(c):
    P = keyframes(c.n, [(0, {}), (1, dict(hy=-1, **sqw(2))), (2, dict(hy=-1, lean=2, **sqw(3))), (3, dict(hy=-2, lean=3, **sqw(-2)), "out"),
                        (4, dict(hy=-3, lean=3, **sqw(-4)), "out"), (5, dict(hy=-3, lean=3, **sqw(-4)), "hold"), (6, dict(hy=-3, lean=3, **sqw(-3))),
                        (7, dict(hy=-3, lean=2, **sqw(-4))), (8, dict(hy=-3, lean=3, **sqw(-3))), (9, dict(hy=-2, lean=2, **sqw(-2))), (10, dict(hy=-1, lean=1, **sqw(-1))),
                        (12, dict(hy=0, **sqw(1))), (13, sqw(0)), (15, {})])
    c.poses = P
    for i in (3, 4, 5, 6, 7, 8):
        P[i]["out"] = c.ramp.l if i % 2 else c.ramp.m
    for i in (5, 7):
        P[i]["dx"] = 1
    rp = c.ramp
    for j, i in enumerate(range(4, 11)):
        x0, y0 = boca(c, i)
        r = 6 + j * 5
        c.O(i, lambda d, x0=x0, y0=y0, r=r, j=j: (ring(d, x0 - r // 2, y0, r, r, (rp.w, rp.l, rp.m, rp.m, rp.a, rp.k, rp.k)[j], 2 if j < 3 else 1, a0=125, a1=235, dither=j > 4),
                                                   ring(d, x0 - r // 2 - 3, y0, r + 3, r + 3, rp.l, 1, a0=140, a1=220, dither=True) if j in (1, 2) else None))
    U = lambda i: c.U(i, lambda d: halo(d, CX, c.midy - 4, c.W // 2 + 8, c.H // 2 + 6, c.ramp))
    for i in (5, 6, 7, 8):
        U(i)
    for k in range(10):
        c.sim.emit(5 + k % 3, CX + (k - 4.5) * 5, c.topy + 8, (k - 4.5) * .4, -3 - (k % 3) * .5, 9, ph=k, fr=.84, g=.26)
    desenha_sim(c, 5, 14, fn=lambda d, x, y, q, ph: plus(d, x, y, c.ramp.m if ph % 2 else (255, 243, 176, 255), big=(q < .25 and ph % 3 == 0)))
    poeira_chao(c, 10, 5)
    return P


def vic_pose(c):
    P = keyframes(c.n, [(0, {}), (1, dict(hy=-1, **sqw(1))), (2, dict(hy=-1, lean=-1, **sqw(2))), (3, dict(hy=-2, lean=-2, **sqw(-2)), "out"), (4, dict(hy=-3, lean=-3, **sqw(-3))),
                        (5, dict(hy=-3, lean=-3, **sqw(-3)), "hold"), (8, dict(hy=-3, lean=-3, **sqw(-3)), "hold"), (10, dict(hy=-2, lean=-2, **sqw(-2))),
                        (11, dict(hy=-1, lean=-1, **sqw(-1))), (13, dict(hy=0, lean=0)), (15, {})])
    c.poses = P
    rp, kp = _gl(c)
    P[5]["flash"] = 1                                       # brilho de "pose" num quadro
    P[6]["flash"] = 0
    gx, gy = CX - c.W // 4, c.topy + 8
    for i in range(4, 12):
        c.O(i, lambda d, i=i: (plus(d, gx - 6 + (i % 3) * 3, gy - 4 - (i % 2) * 3, rp.w, big=(i % 3 == 0)), plus(d, CX + c.W // 3 + (i % 2) * 2, c.topy + 14 + (i % 4) * 3, rp.l)))
    for i in (5, 6, 7):
        c.O(i, lambda d, i=i: spoke(d, gx, gy, 3 + i % 3, 9 + (i == 6) * 3, 8, rp.w if i == 6 else rp.l, i * .2))
    c.U(6, lambda d: halo(d, CX, c.midy - 4, c.W // 2 + 8, c.H // 2 + 6, c.ramp))
    c.U(7, lambda d: halo(d, CX, c.midy - 4, c.W // 2 + 8, c.H // 2 + 6, c.ramp))
    for k in range(6):
        c.sim.emit(6, CX + (k - 2.5) * 8, c.topy + 8, (k - 2.5) * .3, -1.6, 9, ph=k, fr=.9, g=.08)
    desenha_sim(c, 6, 14, fn=lambda d, x, y, q, ph: mote(d, kp, x, y, rp, q, ph))
    return P


def vic_dance(c):
    P = [dict() for _ in range(c.n)]
    for i in range(c.n):
        t = i / c.n
        a = math.sin(TAU * 2 * t)
        P[i] = dict(lean=round(3 * a), hx=round(-2 * math.sin(TAU * 2 * (t - .06))), dy=-round(2.2 * abs(math.sin(TAU * 2 * t + .6))),
                    sq=round(1.5 * math.cos(TAU * 4 * t)), hy=-round(math.sin(TAU * 2 * (t - .08))))
    for i in (0, c.n - 1):
        P[i] = {}
    c.poses = P
    rp = Ramp("19_sound") if c.kit["victory"].get("trail") in (None, "note") else fxramp(c.kit["victory"].get("trail"), c)[0]
    for k in range(10):
        c.sim.emit(2 + (k % 5) * 2, CX + (k - 4.5) * 5, c.topy + 8, (k - 4.5) * .3 + (1 if k % 2 else -1) * .3, -2.0, 10, ph=k, fr=.9, g=-.01)
    desenha_sim(c, 2, 16, fn=lambda d, x, y, q, ph: mote(d, "note" if ph % 2 else "star", x, y, rp, q, ph))
    for i in (4, 8, 12):
        c.O(i, lambda d: [dust(d, CX - c.W // 3, GY, 0, 1), dust(d, CX + c.W // 3, GY, 0, 1)])
    return P


def vic_flyloop(c):
    P = keyframes(c.n, [(0, {}), (1, dict(dy=-2, **sqw(1))), (2, dict(dy=-5, lean=-2, **sqw(-2)), "out"), (3, dict(dy=-10, lean=-3, **sqw(-3)), "out"), (4, dict(dy=-16, **sqw(-3))),
                        (5, dict(dy=-20, **sqw(-2))), (6, dict(dy=-21, flip=1)), (7, dict(dy=-19, flip=1)), (8, dict(dy=-14, lean=3, flip=1), "in"),
                        (9, dict(dy=-9, lean=3), "in"), (10, dict(dy=-5, lean=2)), (11, dict(dy=-2, **sqw(2))), (12, dict(dy=0, **sqw(3))), (13, dict(**sqw(1))), (15, {})])
    c.poses = P
    for i in (6, 7, 8):
        P[i]["flip"] = 1
    for i in (3, 4, 5):
        P[i]["out"] = c.ramp.l
    rp, kp = _gl(c)
    for i in range(2, 12):
        c.O(i, lambda d, i=i: [mote(d, kp, CX + k * 7 + (-1) ** k * 3, GY - 6 - abs(P[max(0, i - 2 - k)].get("dy", 0)) + k * 2, rp, .1 + k * .15, k) for k in range(1, 4)])
    for a in range(5):
        c.O(11 + a, lambda d, a=a: (dust(d, CX - c.W // 3, GY, a / 4.0, 1), dust(d, CX + c.W // 3, GY, a / 4.0, 1)))
    return P


def vic_stomp(c):
    P = keyframes(c.n, [(0, {}), (1, dict(dy=-3, **sqw(-2)), "out"), (2, dict(dy=-5, **sqw(-3)), "out"), (3, dict(dy=0, **sqw(5)), "in"), (4, dict(**sqw(2))), (5, dict(dy=-3, **sqw(-2)), "out"),
                        (6, dict(dy=-5, **sqw(-3))), (7, dict(dy=0, **sqw(5)), "in"), (8, dict(**sqw(2))), (9, dict(dy=-4, **sqw(-3)), "out"), (10, dict(dy=-7, **sqw(-3))),
                        (11, dict(dy=0, hy=1, **sqw(6)), "in"), (12, dict(**sqw(3))), (13, dict(**sqw(1))), (15, {})])
    c.poses = P
    rp = c.ramp
    for i, big in ((3, 1), (7, 1), (11, 2)):
        for j in range(4):
            c.O(i + (j // 2) if i + (j // 2) < c.n else c.n - 1, lambda d, j=j, big=big: ring(d, CX, GY - 2, 10 + j * 7 + big * 4, 3, (rp.w, rp.l, rp.m, rp.a)[j], 2 if j < 2 else 1, dither=j > 1))
        c.O(i, lambda d: [dust(d, CX - c.W // 3, GY, 0, 2), dust(d, CX + c.W // 3, GY, 0, 2)])
        for a in range(1, 5):
            if i + a < c.n:
                c.O(i + a, lambda d, a=a: [dust(d, CX - c.W // 3, GY, a / 4.0, 2), dust(d, CX + c.W // 3, GY, a / 4.0, 2)])
    for k in range(8):
        c.sim.emit(11, CX + (k - 3.5) * 7, GY - 4, (k - 3.5) * .3, -3.2, 9, ph=k, fr=.84, g=.26)
    desenha_sim(c, 11, 16, fn=lambda d, x, y, q, ph: mote(d, "shard", x, y, c.ramp, q, ph))
    return P


VIC = dict(jumps3=vic_jumps3, spin=vic_spin, roar=vic_roar, pose=vic_pose, dance=vic_dance, flyloop=vic_flyloop, stomp=vic_stomp)


# ================================================================== PARADO
def idle_base(c, kind):
    n = c.n
    P = []
    br = lambda tt: .5 - .5 * math.cos(TAU * tt)
    A = c.p["amp"]
    for i in range(n):
        t = i / n
        if kind == "float" or c.loco in ("float",):
            p = dict(dy=-round(2.4 * A * math.sin(TAU * t)), lean=round(1.4 * math.sin(TAU * (t - .25))), wave=1, ph=TAU * (t - .2), hy=-round(br(t - .12)))
        elif c.loco == "flap":
            p = dict(dy=-round(2.4 * A * math.sin(TAU * t)), lean=0, hy=-round(br(t - .12)), sq=-round(1.4 * br(t)), wd=round(.8 * br(t)))
        elif kind == "sway":
            p = dict(sq=-round(.8 * br(t)), wd=round(.5 * br(t)), hy=-round(br(t - 2 / 16)), lean=round(2.6 * A * math.sin(TAU * t)),
                     hx=round(1.6 * math.sin(TAU * (t - 3 / 16))), wave=1, ph=TAU * (t - .1))
        elif kind == "pulse":
            p = dict(sq=-round(1.4 * br(t)), wd=round(1.0 * br(t)), hy=-round(br(t - 2 / 16)), lean=round(.8 * math.sin(TAU * t)), hx=round(math.sin(TAU * (t - 2 / 16))))
        else:
            b = br(t)
            p = dict(sq=-round(b), wd=round(.7 * b), hy=-round(br(t - 2 / 16)), lean=round(1.3 * A * math.sin(TAU * t)), hx=round(math.sin(TAU * (t - 2 / 16))))
        P.append(p)
    if kind == "shiver":
        for i in range(7, 12):
            P[i]["dx"] = 1 if i % 2 else -1
    elif kind == "hop_tiny":
        for i, (dy, k) in {6: (-1, -1), 7: (-3, -2), 8: (-3, -1), 9: (-1, 1), 10: (0, 3), 11: (0, 1)}.items():
            P[i]["dy"] = P[i].get("dy", 0) + dy
            P[i]["sq"] = P[i].get("sq", 0) + k
        c.O(10, lambda d: [dust(d, CX - c.W // 3, GY, .1, 1), dust(d, CX + c.W // 3, GY, .1, 1)])
    elif kind == "stretch":
        for i, (hy, k) in {5: (-1, -1), 6: (-2, -2), 7: (-3, -3), 8: (-3, -3), 9: (-2, -2), 10: (-1, -1)}.items():
            P[i]["hy"] = hy
            P[i]["sq"] = k
    elif kind == "look":
        for i, h in {5: 2, 6: 3}.items():
            P[i]["hx"] = h
        for i in (7, 8, 9, 10):
            P[i]["flip"] = 1                                 # olha para o outro lado e volta
        P[11]["hx"] = 2
    elif kind == "pulse":
        for i in range(n):
            r = 3 + round(3 * br(i / n))
            c.U(i, lambda d, r=r: halo(d, CX, c.midy - 2, c.W // 2 + 3 + r, c.H // 2 + 2 + r, c.ramp))
    return P


IDLE = dict(sway=lambda c: idle_base(c, "sway"), pulse=lambda c: idle_base(c, "pulse"), shiver=lambda c: idle_base(c, "shiver"),
            hop_tiny=lambda c: idle_base(c, "hop_tiny"), stretch=lambda c: idle_base(c, "stretch"), look=lambda c: idle_base(c, "look"),
            float=lambda c: idle_base(c, "float"))


def idle_quirk(c, q):
    """Pequeno evento do 3º ato (quadros 7-11), sempre fechando antes do quadro 15."""
    rp, kp = fxramp({"bubble": "ripple", "spark": "ember", "puff": "smoke", "glint": "spark"}.get(q), c)
    bx, by = CX - c.W // 2 - 1, c.topy + int(c.H * .3)
    if q == "yawn":
        for i, (hy, k) in {6: (-1, -1), 7: (-2, -2), 8: (-3, -3), 9: (-3, -3), 10: (-2, -2), 11: (-1, -1)}.items():
            c.poses[i]["hy"] = hy
            c.poses[i]["sq"] = c.poses[i].get("sq", 0) + k
        return
    if q == "glint":
        for i, big in ((8, False), (9, True), (10, False)):
            c.O(i, lambda d, big=big: (plus(d, CX - c.W // 3, c.topy + int(c.H * .25), rp.w, big=big), px(d, CX - c.W // 3 + 4, c.topy + int(c.H * .25) - 4, rp.l)))
        return
    for k in range(3):
        c.sim.emit(7 + k, bx, by, -.8 - k * .15, -.9 - (k % 2) * .5, 6, ph=k, fr=.9, g=0)
    for i in range(7, 14):
        c.O(i, lambda d, i=i: [mote(d, kp, x, y, rp, q_, ph) for x, y, q_, ph in c.sim.at(i)])


# ================================================================== ANDAR (modificadores sobre a locomoção do corpo)
def move_gait(c, P, gait):
    if gait == "glide":
        for p in P:
            p.pop("legs", None)
            p["sq"] = round(p.get("sq", 0) * .3)
            if "wave" not in p and c.loco not in ("float", "flap", "slither"):
                p["wave"] = 1
        for i, p in enumerate(P):
            if "wave" in p and "ph" not in p:
                p["ph"] = TAU * (i / c.n)
    elif gait == "stomp":
        for i, p in enumerate(P):
            if i % 8 in (7, 0):
                p["sq"] = p.get("sq", 0) + 2
                p["wd"] = p.get("wd", 0) - 1
    elif gait == "sneak":
        for p in P:
            p["sq"] = p.get("sq", 0) + 2
            p["lean"] = p.get("lean", 0) + 2
            p["hy"] = p.get("hy", 0) + 1
    elif gait == "proud":
        for p in P:
            p["hy"] = p.get("hy", 0) - 1
            p["lean"] = p.get("lean", 0) - 1
    elif gait == "skip":
        for i, p in enumerate(P):
            if i % 4 == 1:
                p["dy"] = p.get("dy", 0) - 2
            elif i % 4 == 2:
                p["dy"] = p.get("dy", 0) - 1
    elif gait == "sway":
        for p in P:
            p["lean"] = max(-4, min(4, round(p.get("lean", 0) * 1.5)))
            p["hx"] = max(-3, min(3, round(p.get("hx", 0) * 1.4)))
    return P


def pe_fx(c, d, x, a, sz, trail):
    """Efeito de um passo (a = 0..5): poeira, ondas, brasas, folhas, estrelas, fumaça ou notas."""
    q = a / 5.0
    if trail in (None, "dust"):
        return dust(d, x, GY, q, sz)
    rp, kp = fxramp(trail, c)
    if trail == "ripple":
        ring(d, x, GY - 1, 3 + a * 2, 1 + a // 3, rp.w if a < 2 else rp.l, 1, dither=a > 2)
        return
    if trail in ("ember", "smoke", "leaf", "note", "spark"):
        mote(d, kp, x + (a % 2) * 2 - 1, GY - 3 - a * 2, rp, min(q + .1, .9), a)
        if a < 2:
            dust(d, x, GY, q, 1)
