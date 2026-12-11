# -*- coding: utf-8 -*-
"""Coreografias v4 (roteiro em 4 atos por animação). Convenção: a criatura nasce virada
para a ESQUERDA (como o pack); ataques vão para -x. O preview espelha o quadro inteiro
quando quer a criatura virada para a direita."""
import math, random, os, json
from types import SimpleNamespace
import numpy as np
from PIL import Image, ImageDraw
from anim import (FW, FH, CX, GY, DUR, ORDER, LIFT, Ramp, Sim, Base, keyframes, acts,
                   mote, plus, spoke, ring, halo, dust, px, hexc, RISE)

import estilos

TAU = 2 * math.pi
_KJ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "kits.json")
KITS = {int(k): v for k, v in json.load(open(_KJ, encoding="utf-8"))["criaturas"].items()} if os.path.exists(_KJ) else {}


def _acento(base):
    """Cor de destaque do próprio sprite (mais saturada e frequente): tinge os efeitos de cada pet."""
    if hasattr(base, "_acc"):
        return base._acc
    a = base.a
    pxs = a[a[..., 3] > 0][:, :3].astype(np.uint8)
    q = Image.fromarray(pxs.reshape(-1, 1, 3)).quantize(8, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = q.getpalette()[:24]
    best, bs = None, -1
    for n, i in q.getcolors():
        r, g, b = pal[i * 3:i * 3 + 3]
        mx, mn = max(r, g, b), min(r, g, b)
        sat = (mx - mn) / max(mx, 1)
        lum = .3 * r + .59 * g + .11 * b
        sc = n ** .5 * (sat + .15) * (1 if 70 < lum < 235 else .3)
        if sc > bs:
            best, bs = (r, g, b), sc
    base._acc = best
    return best


def _tinge(cat, acc, k=.38):
    """Rampa do efeito = rampa da categoria puxada para a cor do sprite."""
    from anim import FX, mix as _mx
    M, L, A, _ = FX.get(cat, FX["01_normal"])
    hx = lambda h: tuple(int(h.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    fm = lambda c: "#%02x%02x%02x" % tuple(int(v) for v in c[:3])
    lighter = tuple(min(255, int(v + (255 - v) * .45)) for v in acc)
    darker = tuple(int(v * .45) for v in acc)
    return (fm(_mx(hx(M) + (255,), acc + (255,), k)), fm(_mx(hx(L) + (255,), lighter + (255,), k)), fm(_mx(hx(A) + (255,), darker + (255,), k)))


def sq_wd(k):
    """squash/stretch com massa constante: k>0 amassa (mais largo), k<0 estica (mais fino)."""
    return dict(sq=k, wd=-int(round(k * .6)) if k > 0 else int(round(-k * .5)))


def frames_for(base, cat, anim, seed, loco="walk", kit=None):
    ramp = Ramp(cat, custom=_tinge(cat, _acento(base)))
    kind = ramp.kind
    n = len(DUR[anim])
    rnd = random.Random(seed * 31 + ORDER.index(anim))
    sim = Sim(seed * 17 + ORDER.index(anim))
    H, W = base.h, base.w
    lift = LIFT.get(loco, 0)
    flying = loco in LIFT
    topy = GY - H + 1 - lift
    midy = GY - H // 2 - lift
    quad = (W / H) >= 0.95
    poses = [dict() for _ in range(n)]
    under = {}      # i -> fn(d)
    over = {}

    def U(i, fn):
        under.setdefault(i, []).append(fn)

    def O(i, fn):
        over.setdefault(i, []).append(fn)

    # kit da criatura (lido dos roteiros aprovados) e contexto para os estilos
    kit = kit or KITS.get(seed) or {}
    kit.setdefault("p", dict(amp=1.0, sh=0, alt=0, f=0, q=0))
    for _a in ("idle", "move", "attack", "special", "hurt", "faint", "victory"):
        kit.setdefault(_a, dict(kind="padrao"))
    ks = kit[anim]
    style = ks.get("kind", "padrao")
    c = SimpleNamespace(ramp=ramp, kind=kind, n=n, rnd=rnd, sim=sim, W=W, H=H, topy=topy, midy=midy, lift=lift, loco=loco, flying=flying,
                        quad=quad, poses=poses, U=U, O=O, kit=kit, p=kit["p"], cat=cat)
    table = dict(idle=estilos.IDLE, attack=estilos.ATK, special=estilos.SP, hurt=estilos.HURT, faint=estilos.FAINT, victory=estilos.VIC).get(anim, {})
    custom = table.get(style)

    # ------------------------------------------------------------ PARADO (16 q, loop)
    def ambient():
        # partículas do ambiente: 3 emissores com período 16 (o loop fecha por módulo)
        for k, f0 in enumerate((0, 5, 10)):
            ox = rnd.randint(-W // 3, W // 3)
            if kind in RISE:
                sim.emit(f0, CX + ox, topy + 8 + rnd.randint(0, 5), .25 * (1 if k % 2 else -1), -1.5, 10, ph=k, fr=.9, period=16)
            else:
                sim.emit(f0, CX + ox, topy - 4, .2 * (1 if k % 2 else -1), 1.1, 10, ph=k, fr=1.0, g=.03, period=16)
        for i in range(n):
            O(i, lambda d, i=i: [mote(d, kind, x, y, ramp, q, ph) for x, y, q, ph in sim.at(i)])

    if custom:
        poses = custom(c)
        c.poses = poses
        if anim == "idle":
            ambient()
            if ks.get("quirk"):
                estilos.idle_quirk(c, ks["quirk"])
    elif anim == "idle":
        for i in range(n):
            t = i / n
            br = lambda tt: .5 - .5 * math.cos(TAU * tt)
            if loco == "float":
                p = dict(dy=-round(2 * math.sin(TAU * t)), lean=round(1.2 * math.sin(TAU * (t - .25))),
                         wave=1, ph=TAU * (t - .2), hy=-round(br(t - .12)))
            elif loco == "flap":
                p = dict(dy=-round(2.2 * math.sin(TAU * t)), lean=0, hy=-round(br(t - .12)),
                         sq=-round(1.4 * br(t)), wd=round(.8 * br(t)))
            else:
                b = br(t)
                p = dict(sq=-round(b), wd=round(.7 * b), hy=-round(br(t - 2 / 16)),
                         lean=round(1.3 * math.sin(TAU * t)), hx=round(math.sin(TAU * (t - 2 / 16))))
            poses[i] = p
        ambient()
        if ks.get('quirk'):
            estilos.idle_quirk(c, ks['quirk'])

    # ------------------------------------------------------------ ANDAR (16 q, loop)
    elif anim == "move":
        feet = []     # (x do pé, quadro de contato, tamanho da poeira)
        for i in range(n):
            t = i / n
            if loco == "walk":
                if quad:
                    seq = [3, 1, 2, 0]
                    lifts = [0, 0, 0, 0]
                    for r, g in enumerate(seq):
                        ph = (i - 4 * r) % 16
                        lifts[g] = round(3 * math.sin(math.pi * ph / 5)) if ph < 5 else 0
                    bob = round(1.6 * math.sin(TAU * 2 * t + .6))
                    poses[i] = dict(legs=lifts, sq=bob, hy=-round(1.3 * math.sin(TAU * 2 * (t - 1 / 16) + .6)),
                                    lean=-1, hx=-round(.8 * math.sin(TAU * 2 * (t - 2 / 16) + .6)))
                    for r, g in enumerate(seq):
                        if (i - 4 * r) % 16 == 5:
                            feet.append((CX - W // 2 + int(W * (g + .5) / 4), i, 1))
                else:
                    lifts = [0, 0]
                    for g, s in enumerate((0, 8)):
                        ph = (i - s) % 16
                        lifts[g] = round(3 * math.sin(math.pi * ph / 6)) if ph < 6 else 0
                    bob = round(1.6 * math.sin(TAU * 2 * t + .6))
                    poses[i] = dict(legs=lifts, sq=bob, lean=round(2.2 * math.sin(TAU * t + math.pi)), hx=round(1.4 * math.sin(TAU * (t - 2 / 16) + math.pi)),
                                    hy=-round(1.3 * math.sin(TAU * 2 * (t - 1 / 16) + .6)))
                    for g, s in enumerate((0, 8)):
                        if (i - s) % 16 == 6:
                            feet.append((CX - W // 4 + g * W // 2, i, 1))
            elif loco == "heavy":
                lifts = [0, 0]
                for g, s in enumerate((0, 8)):
                    ph = (i - s) % 16
                    lifts[g] = round(1.4 * math.sin(math.pi * ph / 7)) if ph < 7 else 0
                stomp = any((i - s) % 16 in (7, 8) for s in (0, 8))
                poses[i] = dict(legs=lifts, **(sq_wd(1) if stomp else dict(sq=0)), hy=1 if stomp else 0,
                                lean=round(1.5 * math.sin(TAU * t + math.pi)))
                for g, s in enumerate((0, 8)):
                    if (i - s) % 16 == 7:
                        feet.append((CX - W // 4 + g * W // 2, i, 2))
            elif loco == "waddle":
                lifts = [0, 0]
                for g, s in enumerate((0, 8)):
                    ph = (i - s) % 16
                    lifts[g] = round(1.2 * math.sin(math.pi * ph / 6)) if ph < 6 else 0
                poses[i] = dict(legs=lifts, lean=round(2.4 * math.sin(TAU * t)), hx=round(1.2 * math.sin(TAU * (t - 2 / 16))),
                                sq=round(.8 * math.cos(TAU * 2 * t)))
            elif loco == "hop":
                pass
            elif loco == "slither":
                poses[i] = dict(wave=3, ph=TAU * t * 1.0, hx=round(math.sin(TAU * t)),
                                sq=round(.7 * math.sin(TAU * 2 * t)))
            elif loco == "float":
                poses[i] = dict(dy=-round(2 * math.sin(TAU * t)), lean=-2 + round(math.sin(TAU * (t - .2))),
                                wave=2, ph=TAU * (t - .15), hy=-round(math.sin(TAU * (t - .12))))
            else:  # flap
                poses[i] = dict(dy=-round(2.6 + 2.6 * math.sin(TAU * 2 * t)), lean=-2,
                                sq=round(1.5 * math.cos(TAU * 2 * t)), wd=-round(.9 * math.cos(TAU * 2 * t)),
                                hy=-round(math.sin(TAU * 2 * (t - 1 / 16))))
        gait = ks.get("kind", "padrao")
        trail = ks.get("trail")
        if loco == "hop":
            K = [(0, {}), (1, dict(sq=1, wd=-1)), (2, dict(sq=3, wd=-2)), (3, dict(sq=3, wd=-2)),
                 (4, dict(sq=-3, wd=1, dy=-1), "out"), (5, dict(sq=-3, wd=1, dy=-5, hy=-1), "out"),
                 (6, dict(sq=-1, wd=0, dy=-8, hy=-1)), (7, dict(sq=-1, dy=-8, hy=-1)), (8, dict(sq=-2, wd=1, dy=-5, hy=0), "in"),
                 (9, dict(sq=-3, wd=1, dy=-1), "in"), (10, dict(sq=3, wd=-2, dy=0)), (11, dict(sq=2, wd=-1)),
                 (12, dict(sq=1, wd=0)), (13, dict(sq=0)), (15, {})]
            poses = keyframes(n, K)
            for i in (10, 11):
                feet.append((CX - W // 3, i, 1)); feet.append((CX + W // 3, i, 1))
        if gait != "padrao":
            poses = estilos.move_gait(c, poses, gait)
        for (fx_, f0, sz) in feet:
            for a in range(0, 6):
                ii = (f0 + a) % n
                O(ii, lambda d, fx_=fx_, a=a, sz=sz: estilos.pe_fx(c, d, fx_, a, sz, trail))
        if gait == "glide" and not flying and loco != "slither":
            for i in range(n):
                O(i, lambda d, i=i: [dust(d, CX + W // 2 + 2 + k * 3, GY, ((i + k * 3) % 8) / 8.0, 1) for k in range(1)])
        if flying or loco in ("walk", "waddle", "hop") and kind in RISE:
            for k in range(4):
                sim.emit(k * 4, CX + W // 2 + 3, midy + 6 - (k % 2) * 3, 1.2, -.4, 8, ph=k, fr=.82, period=16)
            for i in range(n):
                O(i, lambda d, i=i: [mote(d, kind, x, y, ramp, q, ph) for x, y, q, ph in sim.at(i)])

    # ------------------------------------------------------------ ATACAR (16 q, uma vez)
    elif anim == "attack":
        K = [(0, {}), (1, dict(dx=3, lean=2, hx=1, **sq_wd(1))), (2, dict(dx=6, lean=4, hx=2, **sq_wd(3))),
             (3, dict(dx=6, lean=4, hx=2, **sq_wd(3)), "hold"),
             (4, dict(dx=-7, lean=-6, hx=-2, **sq_wd(-3)), "out"), (5, dict(dx=-11, lean=-6, hx=-2, **sq_wd(-3)), "out"),
             (6, dict(dx=-11, lean=-5, **sq_wd(-1)), "hold"), (7, dict(dx=-11, lean=-5, **sq_wd(-1)), "hold"),
             (8, dict(dx=-11, lean=-4, **sq_wd(0)), "out"),
             (9, dict(dx=-9, lean=-3), "in"), (10, dict(dx=-7, lean=-2)), (11, dict(dx=-5, lean=-1)),
             (12, dict(dx=-3, lean=-1)), (13, dict(dx=-2, lean=0)), (14, dict(dx=-1)), (15, {})]
        poses = keyframes(n, K)
        poses[7]["dx"] = poses[7]["dx"] + 1          # tremor do impacto (hitstop)
        if loco in ("hop", "float", "flap"):
            for i, v in {4: -4, 5: -5, 6: -4, 7: -3, 8: -2, 9: -1}.items():
                poses[i]["dy"] = v
        for i in (4, 5, 6):
            poses[i]["out"] = ramp.l if i < 6 else None
        fy = midy - 2
        L = lambda i: CX - W // 2 + int(round(poses[i]["dx"]))      # borda esquerda da criatura no quadro i
        # smear (2 quadros): arco largo colado na frente do corpo, 2 tons mais claros, opaco
        O(4, lambda d: (ring(d, L(4) + 5, fy, 16, 17, ramp.w, 3, a0=95, a1=265), ring(d, L(4) + 5, fy, 13, 14, ramp.l, 1, a0=110, a1=250)))
        O(5, lambda d: (ring(d, L(5) + 4, fy, 20, 19, ramp.l, 2, a0=120, a1=240), ring(d, L(5) + 4, fy, 18, 17, ramp.w, 1, a0=135, a1=225)))
        sp = lambda i: (L(i) - 7, fy)
        def hit(d):
            x, y = sp(6)
            spoke(d, x, y, 2, 9, 8, ramp.w); spoke(d, x, y, 3, 7, 8, ramp.l, .39)
            plus(d, x, y, ramp.w, big=True)
        O(6, hit)
        def hit2(d):
            x, y = sp(7)
            ring(d, x, y, 9, 8, ramp.m, 1, dither=True); spoke(d, x, y, 6, 10, 8, ramp.l, .2)
        O(7, hit2)
        x6, y6 = sp(6)
        for k in range(7):
            ang = math.pi + (-1.2 + k * 0.4)
            sim.emit(6, x6, y6, math.cos(ang) * 4.5, math.sin(ang) * 4.5 - .6, 7, ph=k, fr=.74, g=.18)
        for i in range(6, 13):
            O(i, lambda d, i=i: [mote(d, kind, x, y, ramp, q, ph) for x, y, q, ph in sim.at(i)])
        O(9, lambda d: ring(d, x6, y6, 13, 11, ramp.a, 1, dither=True))
        O(10, lambda d: ring(d, x6, y6, 16, 13, ramp.k, 1, dither=True))
        for a in range(5):
            O(4 + a, lambda d, a=a: dust(d, CX + W // 3, GY, a / 4.0, 1))

    # ------------------------------------------------------------ ESPECIAL (24 q, uma vez)
    elif anim == "special":
        K = [(0, {}), (1, dict(**sq_wd(1))), (2, dict(**sq_wd(2))), (3, dict(**sq_wd(3))), (4, dict(**sq_wd(3))),
             (5, dict(**sq_wd(4)), "in"),
             (6, dict(dy=-3, **sq_wd(-3)), "out"), (7, dict(dy=-6, **sq_wd(-4)), "out"), (8, dict(dy=-4, **sq_wd(-2))),
             (9, dict(dy=-2, **sq_wd(-1))), (10, dict(dy=-1, **sq_wd(0))), (11, dict(dy=0)), (12, dict(**sq_wd(1))),
             (13, dict(dy=-1, **sq_wd(0))), (15, dict(dy=-1)), (17, dict(dy=0)), (19, dict(dy=0)), (23, {})]
        poses = keyframes(n, K)
        for i in (3, 4, 5):                       # tremor da carga (±1 px)
            poses[i]["dx"] = (1, -1, 1)[i - 3]
        poses[6]["flash"] = 1
        for i in (2, 3, 4, 5):
            poses[i]["out"] = ramp.a if i < 4 else ramp.m
        for i in (7, 8, 9):
            poses[i]["out"] = ramp.l if i == 7 else ramp.m
        for i in (10, 13):
            poses[i]["out"] = ramp.a
        cx, cy = CX, midy - 2
        rx = max(14, W // 2 + 6)
        ry = H // 2 + 4
        # A1: partículas convergem em espiral para o corpo
        npart = 10
        a0s = [rnd.random() * TAU for _ in range(npart)]
        for i in range(0, 6):
            U(i, lambda d, i=i: halo(d, cx, cy + 3, rx + i * 2, ry + i, ramp))
            def conv(d, i=i):
                for k, a0 in enumerate(a0s):
                    r = 40 - i * 6.5 - (k % 3) * 2
                    a = a0 + i * .55
                    if r > 6:
                        mote(d, kind, cx + math.cos(a) * r, cy + math.sin(a) * r * .75, ramp, (i / 6.0) * .5, k)
            O(i, conv)
        # A2: explosão
        U(6, lambda d: halo(d, cx, cy + 3, rx + 16, ry + 12, ramp))
        O(6, lambda d: (spoke(d, cx, cy, 5, 24, 16, ramp.w), spoke(d, cx, cy, 8, 16, 16, ramp.l, .2)))
        radii = {7: 14, 8: 22, 9: 29, 10: 35, 11: 39, 12: 42}
        cols = {7: ramp.w, 8: ramp.l, 9: ramp.m, 10: ramp.a, 11: ramp.k, 12: ramp.k}
        for i, r in radii.items():
            O(i, lambda d, i=i, r=r: (ring(d, cx, cy, r, r * .8, cols[i], 2 if i < 10 else 1, dither=(i > 10)),
                                      ring(d, cx, cy, r - 2, (r - 2) * .8, ramp.l, 1, dither=True) if i < 10 else None))
        for i in range(7, 10):
            U(i, lambda d, i=i: halo(d, cx, cy + 3, rx + 20 - i, ry + 14 - i, ramp))
        for k in range(14):
            ang = TAU * k / 14 + .2
            sim.emit(7, cx, cy, math.cos(ang) * 6.0, math.sin(ang) * 5.0 - .5, 11, ph=k, fr=.8, g=.05)
        for i in range(7, 19):
            O(i, lambda d, i=i: [mote(d, kind, x, y, ramp, q, ph) for x, y, q, ph in sim.at(i)])
        # A3: eco e brilhos ascendentes
        for k in range(5):
            sim.emit(13, cx + rnd.randint(-W // 3, W // 3), topy + 8 + rnd.randint(0, 6), 0, -1.2, 8, ph=k + 3, fr=.92)
        for i in range(13, 19):
            O(i, lambda d, i=i: [plus(d, x, y, ramp.l if int(q * 6) % 2 else ramp.m, big=(q < .2)) for x, y, q, ph in
                                 [s for s in sim.at(i) if s[3] >= 3]])
        # A4: poucos brilhos e poeira assentando
        for a in range(5):
            O(19 + a, lambda d, a=a: [dust(d, CX - W // 3, GY, a / 4.0, 1), dust(d, CX + W // 3, GY, a / 4.0, 1)])
        for i in (0, 1, 2):
            O(i, lambda d, i=i: dust(d, CX - W // 3, GY, .1 + i * .1, 1) if i == 2 else None)

    # ------------------------------------------------------------ DANO (16 q, uma vez)
    elif anim == "hurt":
        K = [(0, dict(lean=2, **sq_wd(2)), "hold"), (1, dict(dx=3, lean=4, hx=2, **sq_wd(1)), "out"),
             (2, dict(dx=6, lean=5, hx=2, **sq_wd(0)), "out"), (3, dict(dx=7, lean=5, hx=2)),
             (4, dict(dx=7, lean=4, hx=1), "hold"), (5, dict(dx=6, lean=4)), (6, dict(dx=7, lean=3)), (7, dict(dx=6, lean=3)),
             (8, dict(dx=6, lean=3, hx=0)), (9, dict(dx=5, lean=2)), (10, dict(dx=4, lean=1)), (11, dict(dx=3, lean=-1)),
             (12, dict(dx=2, lean=0)), (13, dict(dx=1)), (14, dict(dx=0)), (15, {})]
        poses = keyframes(n, K)
        poses[0]["flash"] = 1
        poses[1]["flash"] = 2
        hxp = CX - W // 2 - 4
        hyp = midy - 4
        red = (255, 106, 106, 255)
        redl = (255, 168, 168, 255)
        O(0, lambda d: (spoke(d, hxp, hyp, 2, 10, 10, ramp.w), spoke(d, hxp, hyp, 3, 7, 10, red, .31)))
        O(1, lambda d: (spoke(d, hxp - 2, hyp - 2, 5, 10, 8, redl, .39),
                        [px(d, hxp + 4 + k * 2, hyp + 8 + k, red) for k in range(4)]))
        for a in range(5):
            O(2 + a, lambda d, a=a: dust(d, CX + W // 3, GY, a / 4.0, 1))
        for i in range(4, 11):         # 2 estrelas giram sobre a cabeça (tontura)
            def dz(d, i=i):
                for k in range(2):
                    a = (i * .9) + k * math.pi
                    mote(d, "star", CX + 7 + math.cos(a) * 9, topy - 2 + math.sin(a) * 3, ("", "", ""), 0.1, k) if False else \
                        plus(d, CX + 7 + math.cos(a) * 9, topy - 1 + math.sin(a) * 3, (255, 227, 122, 255) if k else (255, 255, 255, 255))
            O(i, dz)

    # ------------------------------------------------------------ DESMAIAR (20 q, uma vez)
    elif anim == "faint":
        # Tombo sem derreter: impulso para trás, salto com esticada, giro de 90° escondido por um
        # clarão de silhueta, pouso com quique e assentamento. Nenhuma inclinação passa de 4 px.
        poses = [dict(flash=1),
                 dict(dx=2, lean=2, hx=1, **sq_wd(2)),
                 dict(dx=4, lean=3, hx=2, **sq_wd(3)),
                 dict(dx=5, lean=3, hx=2, dy=-3, **sq_wd(-3)),
                 dict(dx=6, lean=4, hx=2, dy=-7, **sq_wd(-3)),
                 dict(dx=7, lean=4, hx=2, dy=-9, **sq_wd(-2)),
                 dict(dx=7, dy=-9, lying=-1, flash=1),
                 dict(dx=6, dy=-6, lying=-1),
                 dict(dx=5, dy=-1, lying=-1, **sq_wd(2)),
                 dict(dx=4, dy=-3, lying=-1),
                 dict(dx=4, dy=0, lying=-1, **sq_wd(1))]
        poses += [dict(dx=4, lying=-1) for _ in range(n - len(poses))]
        for i in range(11, n):
            poses[i]["desat"] = .5
        for a in range(6):
            O(8 + a, lambda d, a=a: (dust(d, CX - 14, GY, a / 5.0, 2), dust(d, CX + 18, GY, a / 5.0, 2)))
    # ------------------------------------------------------------ VITÓRIA (16 q, loop com assentamento)
    elif anim == "victory":
        jh = {"walk": .65, "heavy": .4, "waddle": .75, "hop": 1.0, "slither": .45, "float": .5, "flap": .6}.get(loco, .7)
        J = lambda v: -round(v * jh)
        K = [(0, {}), (1, dict(**sq_wd(2))), (2, dict(**sq_wd(3))), (3, dict(**sq_wd(3))),
             (4, dict(dy=J(3), **sq_wd(-3)), "out"), (5, dict(dy=J(9), hy=-1, **sq_wd(-3)), "out"),
             (6, dict(dy=J(12), hy=-1, **sq_wd(-2))), (7, dict(dy=J(12), hy=0, **sq_wd(-1))),
             (8, dict(dy=J(8), **sq_wd(-2)), "in"), (9, dict(dy=J(3), **sq_wd(-3)), "in"),
             (10, dict(dy=0, hy=1, **sq_wd(3))), (11, dict(**sq_wd(1))), (12, dict(dy=J(2), **sq_wd(-1))),
             (13, dict(dy=0, **sq_wd(0))), (15, {})]
        poses = keyframes(n, K)
        if flying:
            for i in range(n):
                poses[i]["dy"] = poses[i].get("dy", 0)
        for k in range(8):
            sim.emit(4 + (k % 3) * 2, CX + (k - 4) * 6 + rnd.randint(-2, 2), topy + 6 + J(8) * -1 * 0, rnd.uniform(-.5, .5) * 2, -3.2 - (k % 3) * .6, 9, ph=k, fr=.84, g=.28)
        for i in range(4, 14):
            O(i, lambda d, i=i: [plus(d, x, y, ramp.m if ph % 2 else (255, 243, 176, 255), big=(q < .25 and ph % 3 == 0))
                                 for x, y, q, ph in sim.at(i)])
        O(7, lambda d: (spoke(d, CX, midy - 10 + J(12), 16, 21, 12, ramp.l), spoke(d, CX, midy - 10 + J(12), 22, 24, 12, ramp.m, .26)))
        U(6, lambda d: halo(d, CX, midy - 4 + J(12), W // 2 + 8, H // 2 + 6, ramp))
        U(7, lambda d: halo(d, CX, midy - 4 + J(12), W // 2 + 8, H // 2 + 6, ramp))
        for a in range(5):
            O(10 + a, lambda d, a=a: (dust(d, CX - W // 3, GY, a / 4.0, 1), dust(d, CX + W // 3, GY, a / 4.0, 1)))

    if anim == "faint":
        estilos._alma(c, 11, ks.get("soul"))                        # alma sobe como o roteiro pede (brasa, bolha, folha...)

    # ------------------------------------------------------------ composição dos quadros
    out = []
    for i in range(n):
        p = dict(poses[i])
        if lift and not p.get("lying"):
            p["dy"] = p.get("dy", 0) - lift
        im, info = base.render(p)
        if i in under:
            lay = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
            dd = ImageDraw.Draw(lay)
            for fn in under[i]:
                fn(dd)
            lay.alpha_composite(im)
            im = lay
        if i in over:
            dd = ImageDraw.Draw(im)
            for fn in over[i]:
                fn(dd)
        out.append(im)
    return out


def sheet(frames):
    s = Image.new("RGBA", (FW * len(frames), FH), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        s.alpha_composite(f, (i * FW, 0))
    return s
