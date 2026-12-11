# -*- coding: utf-8 -*-
"""Efeitos da EVOLUÇÃO por estilo (lidos do roteiro de cada par, ver kits.py): 9 folhas de 32 quadros
128x104, só com o efeito (sem criatura, sem alfa parcial). O preview toca a folha por cima da criatura que
pisca entre as duas formas; a criatura em si continua sendo a animação dela.
Atos: A1 reunir (0-7) · A2 acumular (8-17) · A3 explosão (18-25) · A4 assentar (26-31)."""
import math
from PIL import Image, ImageDraw
from anim import FW, FH, CX, GY, Ramp, mote, plus, spoke, ring, px, dust
from estilos import linha, disco

N = 32
EVO_DUR = [260, 250, 240, 230, 220, 210, 200, 190,
           220, 220, 210, 210, 200, 200, 190, 190, 180, 180,
           60, 60, 70, 80, 90, 100, 110, 120,
           140, 160, 190, 230, 300, 400]
ESTILOS = ["armadura", "cresce", "asas", "luz", "sombra", "agua", "flora", "fogo", "raio"]
RAMPA = {"armadura": ("#aab0c0", "#eef0f8", "#4a4e60"), "cresce": None, "asas": "08_wind", "luz": "14_light", "sombra": "13_dark",
         "agua": "03_water", "flora": "04_grass", "fogo": "02_fire", "raio": "05_electric"}
TAU = 2 * math.pi
CY = GY - 34


def _rp(estilo, cat):
    r = RAMPA[estilo]
    if r is None:
        return Ramp(cat)
    if isinstance(r, tuple):
        return Ramp("01_normal", custom=r)
    return Ramp(r)


def _conv(d, i, rp, kind, n=12, r0=48, spin=.6, sq=.8):
    """partículas que convergem em espiral para o corpo (A1)"""
    for k in range(n):
        a = TAU * k / n + i * spin
        r = r0 - i * (r0 - 8) / 8.0 - (k % 3) * 2
        if r > 8:
            mote(d, kind, CX + math.cos(a) * r, CY + math.sin(a) * r * sq, rp, min(.5, i / 16.0), k)


def _anel_pulso(d, i, rp, base=18, step=6, a=8, b=18):
    for j, f in enumerate(range(a, b, 3)):
        ph = i - f
        if 0 <= ph < 6:
            r = base + ph * step
            ring(d, CX, CY, r, r * .8, (rp.w, rp.l, rp.m, rp.m, rp.a, rp.k)[ph], 1 if ph > 1 else 2, dither=ph > 3)


def _boom(d, i, rp, kind, n=16, big=1.0):
    t = i - 18
    if 0 <= t < 8:
        if t == 0:
            spoke(d, CX, CY, 4, 46, 20, rp.w); spoke(d, CX, CY, 6, 34, 20, rp.l, .16)
        for j, r in enumerate((14, 24, 33, 40)):
            if t >= j:
                rr = r + (t - j) * 3
                ring(d, CX, CY, rr * big, rr * .8 * big, (rp.w, rp.l, rp.m, rp.a)[min(j, 3)], 2 if t - j < 2 else 1, dither=t - j > 2)
        for k in range(n):
            a = TAU * k / n + .1
            r = 8 + t * 6 * (.7 + (k % 3) * .25)
            mote(d, kind, CX + math.cos(a) * r, CY + math.sin(a) * r * .8 + t * t * .25, rp, min(.9, t / 9.0), k)


def _assentar(d, i, rp, kind, down=True):
    t = i - 26
    if 0 <= t < 6:
        for k in range(10):
            x = CX + ((k * 37) % 61 - 30) + (k % 2) * 2
            j = (k * 5) % 7
            y = (10 + t * 9 + j * 6) if down else (GY - 8 - t * 8 - j * 5)
            mote(d, kind, x, y, rp, min(.9, .2 + t / 8.0), k)
        if t < 4:
            dust(d, CX - 14, GY, t / 4.0, 2); dust(d, CX + 14, GY, t / 4.0, 2)


def f_armadura(d, i, rp):
    if i < 8:
        _conv(d, i, rp, "shard", 12, 50)
    elif i < 18:
        for k in range(6):
            a = TAU * k / 6 + (i - 8) * .5
            x, y = CX + math.cos(a) * 22, CY + math.sin(a) * 12
            for dx in range(-2, 3):
                for dy in range(-1, 2):
                    px(d, x + dx, y + dy, rp.l if dy < 0 else rp.m if dy == 0 else rp.a)
            px(d, x - 2, y - 1, rp.w)
        _anel_pulso(d, i, rp)
    _boom(d, i, rp, "shard", 18)
    _assentar(d, i, rp, "shard", True)


def f_cresce(d, i, rp):
    if i < 8:
        for j in range(3):
            r = 44 - i * 4 - j * 5
            if r > 10:
                ring(d, CX, CY, r, r * .8, rp.l if j % 2 else rp.m, 1, dither=True)
    elif i < 18:
        for j in range(4):
            y = GY - 6 - ((i - 8) * 5 + j * 12) % 50
            for s in (-1, 1):
                x = CX + s * (16 + j * 3)
                px(d, x, y, rp.w); px(d, x - s, y + 1, rp.l); px(d, x + s, y + 1, rp.l); px(d, x, y + 2, rp.m)
        _anel_pulso(d, i, rp, 20, 7)
    _boom(d, i, rp, "star", 14, 1.15)
    _assentar(d, i, rp, "star", True)


def f_asas(d, i, rp):
    if i < 8:
        for k in range(8):
            s = -1 if k % 2 else 1
            r = 56 - i * 6 - (k // 2) * 4
            mote(d, "leaf", CX + s * r, CY - 10 + (k // 2) * 6 + (i % 2), rp, min(.5, i / 14.0), k)
    elif i < 18:
        g = min(1.0, (i - 7) / 7.0)
        for s in (-1, 1):
            for j in range(7):
                L = (10 + g * 30) * (1 - abs(j - 3) * .1)
                a = math.radians(-60 + j * 22)
                for r in range(8, int(8 + L)):
                    px(d, CX + s * (6 + math.cos(a) * r), CY - 4 + math.sin(a) * r * .9,
                       rp.w if r < 12 else rp.l if r < 8 + L * .6 else rp.m)
    _boom(d, i, rp, "leaf", 16)
    _assentar(d, i, rp, "leaf", True)


def f_luz(d, i, rp):
    if i < 8:
        for k in range(10):
            a = TAU * k / 10 + i * .4
            r = 46 - i * 5
            mote(d, "star", CX + math.cos(a) * r, CY + math.sin(a) * r * .8, rp, min(.5, i / 16.0), k)
    elif i < 18:
        g = min(1.0, (i - 7) / 5.0)
        w = int(3 + g * 9)
        for y in range(3, GY):
            for x in range(-w, w + 1):
                ax = abs(x)
                if ax == w and (x + y) % 2:
                    continue
                px(d, CX + x, y, rp.w if ax <= w // 4 else rp.l if ax <= w * .6 else rp.m)
        plus(d, CX, 4, rp.w, big=True)
    _boom(d, i, rp, "star", 18, 1.2)
    _assentar(d, i, rp, "star", True)


def f_sombra(d, i, rp):
    if i < 8:
        _conv(d, i, rp, "smoke", 12, 52, spin=-.5)
    elif i < 18:
        for k in range(9):
            a = TAU * k / 9 - (i - 8) * .5
            r = 26 - ((i - 8) % 10) * 1.2
            mote(d, "smoke", CX + math.cos(a) * r, CY + math.sin(a) * r * .7, rp, .3, k)
        _anel_pulso(d, i, rp, 22, 6)
        for s in (-1, 1):
            px(d, CX + s * 6, CY - 8, rp.l); px(d, CX + s * 6 + s, CY - 8, rp.w)
    _boom(d, i, rp, "smoke", 14, 1.1)
    _assentar(d, i, rp, "smoke", False)


def f_agua(d, i, rp):
    if i < 8:
        _conv(d, i, rp, "drop", 12, 50, spin=.7)
    elif i < 18:
        for k in range(10):
            a = TAU * k / 10 + (i - 8) * .6
            y = GY - 8 - ((i - 8) * 4 + k * 5) % 50
            mote(d, "drop", CX + math.cos(a) * 18, y, rp, .2, k)
        _anel_pulso(d, i, rp, 16, 6)
        for j in range(3):
            ring(d, CX, GY - 1, 12 + ((i * 3 + j * 6) % 26), 3, rp.l if j % 2 else rp.m, 1, dither=True)
    _boom(d, i, rp, "drop", 18)
    _assentar(d, i, rp, "drop", True)


def f_flora(d, i, rp):
    if i < 8:
        for k in range(8):
            mote(d, "leaf", CX + (k - 3.5) * 12, 6 + i * 4 + (k % 3) * 4 + (i % 2), rp, min(.5, i / 14.0), k)
    elif i < 18:
        g = (i - 8) / 9.0
        for s in (-1, 1):
            for st in range(int(g * 46)):
                a = st * .22
                x = CX + s * (14 + math.sin(a) * 6)
                y = GY - 4 - st
                px(d, x, y, rp.m if st % 3 else rp.l)
                if st % 9 == 4:
                    mote(d, "leaf", x + s * 3, y, rp, .2, st)
    _boom(d, i, rp, "leaf", 16)
    _assentar(d, i, rp, "leaf", True)


def f_fogo(d, i, rp):
    if i < 8:
        _conv(d, i, rp, "ember", 12, 50)
    elif i < 18:
        for k in range(10):
            a = TAU * k / 10 + (i - 8) * .5
            mote(d, "ember", CX + math.cos(a) * 24, CY + math.sin(a) * 15 - ((i - 8) % 5) * 2, rp, .2 + (k % 3) * .1, k)
        _anel_pulso(d, i, rp, 20, 6)
    _boom(d, i, rp, "ember", 18)
    _assentar(d, i, rp, "ember", False)


def f_raio(d, i, rp):
    def raio(x0, y0, x1, y1, seed, col):
        x, y = x0, y0
        n = 9
        for s in range(1, n + 1):
            nx = x0 + (x1 - x0) * s / n + ((seed * 7 + s * 5) % 9 - 4)
            ny = y0 + (y1 - y0) * s / n
            linha(d, x, y, nx, ny, col)
            x, y = nx, ny
    if i < 8:
        _conv(d, i, rp, "bolt", 10, 48)
    elif i < 18:
        if (i % 2) == 0:
            for k, x in enumerate((CX - 30, CX + 4, CX + 32)):
                raio(x, 3, CX + (k - 1) * 6, CY - 10, i * 3 + k, rp.w if k == 1 else rp.l)
        _anel_pulso(d, i, rp, 18, 6)
    t = i - 18
    if 0 <= t < 6 and t % 2 == 0:
        for k in range(6):
            a = TAU * k / 6 + .3
            raio(CX, CY, CX + math.cos(a) * 44, CY + math.sin(a) * 36, k + t, rp.w)
    _boom(d, i, rp, "bolt", 16)
    _assentar(d, i, rp, "bolt", False)


FN = dict(armadura=f_armadura, cresce=f_cresce, asas=f_asas, luz=f_luz, sombra=f_sombra, agua=f_agua, flora=f_flora, fogo=f_fogo, raio=f_raio)


def fx_frames(estilo, cat="01_normal"):
    rp = _rp(estilo, cat)
    out = []
    for i in range(N):
        im = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
        FN[estilo](ImageDraw.Draw(im), i, rp)
        out.append(im)
    return out
