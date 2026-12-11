# -*- coding: utf-8 -*-
"""Animador v4 dos pets do Monster Tamer 192 (sprites estáticos 64x64).

Segue as skills de pixel art do projeto (pixel-art-2d-governance):
  - nada de escala/rotação fracionária: o corpo é deformado só por INTEIROS
    (linhas/colunas inseridas ou removidas, faixas deslocadas, pés encurtados),
    então todo pixel mantém o tamanho do pixel da arte original;
  - nenhum pixel semitransparente (alfa só 0 ou 255); brilho = anéis concêntricos
    opacos com borda pontilhada, nunca alfa;
  - paleta limitada por criatura (32 cores, sem dither) + rampa de 5 tons por efeito;
  - ciclos de 16 a 24 quadros em 4 atos (antecipação 0-24 %, ápice 25-54 %,
    ressonância 55-79 %, retorno ao quadro 0 em 80-99 %), tempo desigual;
  - cabeça atrasa em relação ao corpo, massa constante, pés plantados;
  - partículas: nascem rápidas, desaceleram, encolhem e morrem; loops fecham por aritmética.
Determinístico (semente por criatura). Só PIL + numpy.
"""
import math, random
import numpy as np
from PIL import Image, ImageDraw

FW, FH = 128, 104         # tamanho de cada quadro (folga para efeitos não encostarem na borda)
CX, GY = 72, 88           # pivô: centro x e linha do chão (pés)
NCOL = 64                 # cores por criatura (a arte original tem ~250; 32 destruía o sombreado)

# ---------------------------------------------------------------- roteiros (ms por quadro)
# Atos para n quadros: A1 0-24 %, A2 25-54 %, A3 55-79 %, A4 80-99 %
DUR = {
    "idle":    [150, 130, 130, 140, 170, 210, 200, 160, 140, 130, 140, 150, 150, 140, 130, 120],
    "move":    [95, 70, 70, 75, 95, 70, 70, 75, 95, 70, 70, 75, 95, 70, 70, 75],
    "attack":  [110, 130, 150, 170, 50, 50, 110, 100, 90, 70, 70, 80, 90, 100, 110, 120],
    "special": [120, 110, 110, 100, 100, 90, 50, 50, 70, 80, 90, 100, 100,
                90, 90, 90, 100, 100, 110, 110, 120, 130, 140, 160],
    "hurt":    [80, 70, 60, 60, 70, 80, 90, 90, 100, 90, 90, 100, 100, 110, 110, 130],
    "faint":   [80, 70, 70, 90, 100, 100, 100, 90, 80, 60, 70, 90, 100, 110, 130, 160, 200, 250, 300, 700],
    "victory": [120, 100, 90, 90, 60, 70, 90, 110, 100, 80, 80, 90, 100, 110, 120, 130],
}
LOOPING = ["idle", "move", "victory"]
ORDER = ["idle", "move", "attack", "special", "hurt", "faint", "victory"]


def acts(n):
    """Limites dos 4 atos para n quadros: [(nome, ini, fim)] (fim inclusivo)."""
    c = [int(math.ceil(n * p)) for p in (0.25, 0.55, 0.80)]
    return [("Antecipação", 0, c[0] - 1), ("Ápice", c[0], c[1] - 1),
            ("Ressonância", c[1], c[2] - 1), ("Retorno", c[2], n - 1)]


# ---------------------------------------------------------------- efeitos por categoria
# (principal, clara, escura, forma)
FX = {
    "01_normal":      ("#e8d9b8", "#fffbe8", "#9a7a44", "star"),
    "02_fire":        ("#ff7a2a", "#ffd24a", "#a8281a", "ember"),
    "03_water":       ("#3fa9ff", "#bfeaff", "#1a5ca8", "drop"),
    "04_grass":       ("#52c45a", "#c8f58a", "#236a33", "leaf"),
    "05_electric":    ("#ffe03a", "#fffbb0", "#a87000", "bolt"),
    "06_ice":         ("#8fe3ff", "#eafcff", "#3a80b8", "shard"),
    "08_wind":        ("#b8f0e0", "#ffffff", "#4a9c8a", "swirl"),
    "10_poison":      ("#b45cff", "#e6b8ff", "#5a2494", "bubble"),
    "12_ghost":       ("#a98cff", "#e4dcff", "#4a3a9c", "wisp"),
    "13_dark":        ("#8a3fd0", "#ff5cf0", "#2a1250", "smoke"),
    "14_light":       ("#ffe27a", "#ffffff", "#c88a28", "star"),
    "15_fairy":       ("#ff8ad8", "#ffe0f6", "#a03a80", "star"),
    "16_dragon":      ("#ff5a3a", "#ffd86a", "#821412", "ember"),
    "18_beast":       ("#e8a860", "#ffe2b0", "#7a4418", "claw"),
    "19_sound":       ("#5ce6ff", "#d8fbff", "#1a7a9c", "ring"),
    "20_sand":        ("#e6c27a", "#fff0c0", "#8a6a30", "grain"),
    "23_toy":         ("#ff5c8a", "#ffe45c", "#3a98d0", "confetti"),
    "24_spirit_mask": ("#35d07f", "#d8ffd0", "#0e6a3c", "wisp"),
}
RISE = ("ember", "wisp", "star", "bubble", "swirl", "smoke", "shard")

# locomoção por tipo de corpo (mesma classificação da v3)
LOCO = {}
for _k, _ids in {
    "walk": [2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 19, 20, 23, 30, 41, 42, 47, 64, 95, 96, 97, 98, 101, 107, 108, 115, 116, 121, 122, 125, 126, 128, 139, 140, 141, 148, 153, 154, 157, 158, 192],
    "heavy": [16, 24, 32, 38, 48, 102, 142, 146],
    "waddle": [1, 25, 26, 31, 43, 44, 75, 76, 113, 127],
    "hop": [5, 17, 18, 29, 57, 63, 93, 99, 109, 110, 111, 145, 147, 191],
    "slither": [27, 103, 104, 123, 124],
    "float": [15, 37, 89, 90, 91, 92, 94, 105, 106, 114, 149, 150],
    "flap": [28, 58, 100, 112, 151, 152, 181, 182],
}.items():
    for _i in _ids:
        LOCO[_i] = _k
LIFT = {"float": 7, "flap": 6}


def hexc(h, a=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def mix(c1, c2, t):
    return tuple(int(round(c1[i] + (c2[i] - c1[i]) * t)) for i in range(3)) + (255,)


def _lab(rgb):
    """sRGB (0-255) -> CIE Lab (float)."""
    c = rgb.astype(float) / 255.0
    c = np.where(c > .04045, ((c + .055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]])
    xyz = (c @ m.T) / np.array([.95047, 1.0, 1.08883])
    f = np.where(xyz > .008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def quantiza(rgb, al, k):
    """Reduz a arte a k cores SEM perder os detalhes pequenos (olho, brilho, escudo): k-means em Lab com
    sementes por 'mais distante' e peso raiz da contagem (a cor dominante não engole as raras).
    Antes (mediana de corte, 32 cores) o sombreado virava faixas e a cabeça parecia 'dividida'."""
    px = rgb[al]
    cols, cnt = np.unique(px, axis=0, return_counts=True)
    if len(cols) <= k:
        return rgb
    lab = _lab(cols)
    w = np.sqrt(cnt.astype(float))
    cen = [int(np.argmax(w))]
    d = ((lab - lab[cen[0]]) ** 2).sum(1)
    while len(cen) < k:
        i = int(np.argmax(d * w))
        cen.append(i)
        d = np.minimum(d, ((lab - lab[i]) ** 2).sum(1))
    C = lab[cen].copy()
    for _ in range(12):
        lb = ((lab[:, None, :] - C[None, :, :]) ** 2).sum(-1).argmin(1)
        for j in range(len(C)):
            sel = lb == j
            if sel.any():
                C[j] = (lab[sel] * w[sel, None]).sum(0) / w[sel].sum()
    lb = ((lab[:, None, :] - C[None, :, :]) ** 2).sum(-1).argmin(1)
    pal = np.zeros((len(C), 3))
    for j in range(len(C)):
        sel = lb == j
        pal[j] = (cols[sel] * cnt[sel, None]).sum(0) / cnt[sel].sum() if sel.any() else 0
    pal = np.round(pal).astype(np.uint8)
    mp = {tuple(c): pal[l] for c, l in zip(cols.tolist(), lb)}
    out = rgb.copy()
    out[al] = np.array([mp[tuple(p)] for p in px.tolist()], dtype=np.uint8)
    return out



class Ramp:
    """Rampa de 5 tons do efeito: escuro (desloca para violeta), escura, principal, clara, branco."""
    def __init__(self, cat, custom=None):
        M, L, A, kind = FX.get(cat, FX["01_normal"])
        if custom:
            M, L, A = custom
        self.kind = kind
        self.m, self.l, self.a = hexc(M), hexc(L), hexc(A)
        self.k = mix(self.a, (24, 14, 40), .55)
        self.w = (255, 255, 255, 255)
        # halo sobre fundo escuro: versões escurecidas da cor, opacas
        self.h1 = mix(self.m, (14, 10, 24), .62)
        self.h2 = mix(self.m, (14, 10, 24), .78)


# ---------------------------------------------------------------- utilidades de pixel (opacas)
MARGEM = 2                      # nenhum pixel de efeito pode encostar na borda da moldura (sem corte)


def dentro(x, y):
    return MARGEM <= x < FW - MARGEM and MARGEM <= y < FH - MARGEM


def px(d, x, y, c):
    x, y = int(round(x)), int(round(y))
    if dentro(x, y):
        d.point((x, y), fill=c)


def plus(d, x, y, c, big=False):
    px(d, x, y, c)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        px(d, x + dx, y + dy, c)
    if big:
        for dx, dy in ((2, 0), (-2, 0), (0, 2), (0, -2)):
            px(d, x + dx, y + dy, c)


def spoke(d, cx, cy, r0, r1, n, c, rot=0.0):
    for i in range(n):
        a = rot + i * 2 * math.pi / n
        if not dentro(cx + math.cos(a) * r1, cy + math.sin(a) * r1):
            continue                                  # raio que sairia da moldura some inteiro (não corta)
        for r in range(int(r0), int(r1) + 1):
            px(d, cx + math.cos(a) * r, cy + math.sin(a) * r, c)


def ring(d, cx, cy, rx, ry, c, th=1, dither=False, a0=0, a1=360):
    """Anel de pixels contínuo (passo fino para não deixar buracos). Anel que não cabe na moldura
    não é desenhado: ele se dissipa antes da borda em vez de aparecer cortado."""
    if not (dentro(cx - rx, cy - ry) and dentro(cx + rx, cy + ry)) and a1 - a0 >= 360:
        return
    steps = int(max(rx, ry) * 7) + 12
    for s in range(steps):
        deg = a0 + (a1 - a0) * s / steps
        a = math.radians(deg)
        for t in range(th):
            x = cx + math.cos(a) * (rx - t); y = cy + math.sin(a) * (ry - t * ry / max(rx, 1))
            if dither and (int(round(x)) + int(round(y))) % 2:
                continue
            px(d, x, y, c)


def halo(d, cx, cy, rx, ry, ramp, k=1.0):
    """Brilho = anéis concêntricos OPACOS e escuros (regra 80.14): preenchimento pontilhado
    na borda. Fica atrás do sprite; sobre fundo escuro lê como luz, sem alfa."""
    for y in range(-int(ry) - 1, int(ry) + 2):
        for x in range(-int(rx) - 1, int(rx) + 2):
            dd = math.hypot(x / rx, y / ry)
            if dd > 1.0 or cy + y > GY + 1:
                continue
            if dd <= 0.66 * k:
                c = ramp.h1
            elif dd <= 0.86:
                c = ramp.h1 if (x + y) % 2 == 0 else ramp.h2
            else:
                if (x + y) % 2:
                    continue
                c = ramp.h2
            px(d, cx + x, cy + y, c)


# partículas em bitmap (m=principal, l=clara, a=escura)
BM = {
    "ember":   [".l..", ".ml.", "mmml", "mmma", ".maa", "..a."],
    "drop":    [".l.", ".m.", "mml", "mmm", ".a."],
    "leaf":    ["..lmm", ".lmma", "lmmaa", "maa.."],
    "bolt":    ["..ll", ".lm.", "lmm.", ".mmm", "..ma", ".aa."],
    "shard":   [".l.", "lml", "mmm", ".ma", "..a"],
    "swirl":   [".lmmm.", "l....m", ".....a"],
    "bubble":  [".mmm.", "m.l.m", "m...m", "m...a", ".maa."],
    "wisp":    [".ll", "lmm", ".mm", "mm.", "m..", "a.."],
    "smoke":   [".aaa.", "aamma", "amlma", ".aaa."],
    "claw":    ["l.l.l.", ".m.m.m", "..m.m.", "...a.a"],
    "ring":    ["..mmm..", ".m...m.", "m..l..m", "m.....m", "m.....m", ".m...a.", "..aaa.."],
    "grain":   ["ml", "al"],
    "confetti": ["mm.", "mmm"],
    "note":    ["..mm", "..m.", "..m.", ".lm.", "lm.."],
}
SMALL = {"ember": ["l", "m"], "drop": ["l", "m"], "leaf": ["m"], "bolt": ["l"], "shard": ["l"],
         "swirl": ["m"], "bubble": ["m"], "wisp": ["l"], "smoke": ["a"], "claw": ["l"], "ring": ["m"],
         "grain": ["l"], "confetti": ["m"], "note": ["m"]}


def blit(d, bm, x, y, ramp, flip=False):
    pal = {"m": ramp.m, "l": ramp.l, "a": ramp.a}
    h = len(bm); w = len(bm[0])
    for j, row in enumerate(bm):
        for i, ch in enumerate(row):
            if ch != ".":
                px(d, x - w // 2 + (w - 1 - i if flip else i), y - h // 2 + j, pal[ch])


def mote(d, kind, x, y, ramp, q=0.0, ph=0):
    """Partícula do tipo do pet. q = idade/vida (0..1): cheia, depois pequena, por fim 1 px."""
    X, Y = int(round(x)), int(round(y))
    if kind == "star":
        if q < .6:
            plus(d, X, Y, ramp.l if ph % 2 else ramp.m, big=(q < .25 and ph % 3 == 0))
            px(d, X, Y, ramp.w)
        elif q < .85:
            plus(d, X, Y, ramp.m)
        else:
            px(d, X, Y, ramp.l)
        return
    if kind == "confetti":
        cols = [ramp.m, ramp.l, ramp.a]
        c = cols[ph % 3]
        if q < .7:
            for dx, dy in (((0, 0), (1, 0), (2, 0), (1, 1)) if ph % 2 else ((0, 0), (0, 1), (1, 1), (1, 2))):
                px(d, X + dx, Y + dy, c)
        else:
            px(d, X, Y, c)
        return
    if q < .6:
        blit(d, BM[kind], X, Y, ramp, flip=(ph % 2 == 1))
    elif q < .85:
        px(d, X, Y, ramp.m); px(d, X + 1, Y, ramp.a if kind != "smoke" else ramp.k)
    else:
        px(d, X, Y, {"l": ramp.l, "m": ramp.m, "a": ramp.a}[SMALL[kind][0]])


def dust(d, x, y, q, size=1, col=(201, 190, 214, 255), dk=(140, 128, 160, 255)):
    """Nuvem de poeira que nasce no chão: q 0..1 (rápida, desacelera, quebra em pedaços)."""
    if q > 1:
        return
    r = (1 + int(q * 4)) * size
    lift = int(q * 3) * size
    for s in (-1, 1):
        if q < .5:
            for k in range(size + 1):
                px(d, x + s * (r + k), y - 1 - lift, col)
                px(d, x + s * (r + k), y - 2 - lift, col if k == 0 else dk)
            px(d, x + s * (r - 1), y - 1, dk)
        elif q < .8:
            px(d, x + s * r, y - 2 - lift, col); px(d, x + s * (r + 1), y - 1 - lift, dk)
            px(d, x + s * (r - 1), y - 3 - lift, dk)
        else:
            px(d, x + s * (r + 1), y - 3 - lift, dk)
    if q < .25:
        px(d, x, y - 1, col)


# ---------------------------------------------------------------- simulador de partículas
class Sim:
    """Emissores determinísticos. período>0 => loop fechado por módulo."""
    def __init__(self, seed):
        self.ev = []
        self.r = random.Random(seed)

    def emit(self, f, x, y, vx, vy, life, ph=0, fr=.78, g=0.0, period=0):
        self.ev.append((f, x, y, vx, vy, life, ph, fr, g, period))

    def at(self, i):
        out = []
        for (f, x, y, vx, vy, life, ph, fr, g, per) in self.ev:
            age = (i - f) % per if per else i - f
            if age < 0 or age >= life:
                continue
            px_, py_, vx_, vy_ = x, y, vx, vy
            for _ in range(age):
                px_ += vx_; py_ += vy_
                vx_ *= fr; vy_ = vy_ * fr + g
            out.append((px_, py_, age / life, ph))
        return out


# ---------------------------------------------------------------- sprite base com deformação por inteiros
class Base:
    def __init__(self, path=None, img=None, casca=False):
        if img is not None:                      # arte já pronta e limitada (ovos): sem requantizar
            im = img.convert("RGBA")
            al = np.array(im.getchannel("A")) > 8
            arr = np.array(im)
            arr[..., 3] = (al * 255).astype(np.uint8)
        else:
            im = Image.open(path).convert("RGBA")
            al = np.array(im.getchannel("A")) > 8
            rgb = quantiza(np.array(im.convert("RGB")), al, NCOL)
            arr = np.dstack([rgb, (al * 255).astype(np.uint8)])
        ys, xs = np.where(al)
        arr = arr[ys.min():ys.max() + 1, xs.min():xs.max() + 1].copy()
        self.a = arr
        self.h, self.w = arr.shape[:2]
        # cor de contorno: a mais escura entre os pixels da borda
        op = arr[..., 3] > 0
        edge = op & ~(np.roll(op, 1, 0) & np.roll(op, -1, 0) & np.roll(op, 1, 1) & np.roll(op, -1, 1))
        cols = arr[edge][:, :3].astype(int)
        lum = cols @ np.array([.3, .59, .11])
        self.ol = tuple(int(v) for v in cols[int(lum.argmin())]) + (255,)
        if casca:                                # criatura dentro da casca: só o tronco de cima deforma,
            self._rowpick = self._pick(axis=0, lo=.18, hi=.48)   # a casca fica rígida (sem "derreter")
            self._colpick = []
            self._neckpick = None
        else:
            self._rowpick = self._spread(0, .44, .92)
            self._colpick = self._spread(1, .18, .82)
            self._neckpick = self._spread(0, .10, .42)

    def _spread(self, axis, lo, hi):
        """Linhas/colunas espalhadas de modo uniforme na faixa [lo, hi] (ordem 1/2, 1/4, 3/4, 1/8...),
        cada uma ajustada à vizinha mais 'repetida' (±2): a deformação se distribui pelo corpo todo
        em vez de se acumular num só ponto (que parecia um corte entre cabeça e corpo)."""
        a = self.a
        n = a.shape[axis]
        i0, i1 = max(1, int(n * lo)), min(n - 1, int(n * hi))
        if i1 - i0 < 3:
            return []
        def score(r):
            cur = a[r] if axis == 0 else a[:, r]
            prv = a[r - 1] if axis == 0 else a[:, r - 1]
            return int((cur != prv).any(axis=-1).sum())
        fr, lv = [], 1
        while len(fr) < 12:
            fr += [(2 * k + 1) / 2 ** lv for k in range(2 ** (lv - 1))]
            lv += 1
        out = []
        for f in fr[:12]:
            c = i0 + int(round(f * (i1 - i0)))
            cand = [r for r in range(max(i0, c - 2), min(i1, c + 3)) if all(abs(r - o) >= 2 for o in out)]
            if cand:
                out.append(min(cand, key=lambda r: (score(r), abs(r - c))))
        return out

    def _pick(self, axis, lo, hi):
        """Linhas/colunas mais 'repetidas' da zona do tronco, separadas por >= 3."""
        a = self.a
        n = a.shape[axis]
        idx = range(max(1, int(n * lo)), min(n - 1, int(n * hi)))
        sc = []
        for r in idx:
            cur = a[r] if axis == 0 else a[:, r]
            prv = a[r - 1] if axis == 0 else a[:, r - 1]
            sc.append((int((cur != prv).any(axis=-1).sum()), r))
        sc.sort()
        out = []
        for s, r in sc:
            if all(abs(r - o) >= 3 for o in out):
                out.append(r)
        return out

    # --- deformações inteiras
    @staticmethod
    def _vres(a, d, picks):
        """d>0 remove d linhas, d<0 duplica -d linhas (linhas 'repetidas' do tronco)."""
        if d == 0 or not picks:
            return a
        sel = sorted(picks[:min(abs(d), len(picks))])
        if d > 0:
            keep = [r for r in range(a.shape[0]) if r not in sel]
            return a[keep]
        rows = []
        for r in range(a.shape[0]):
            rows.append(a[r])
            if r in sel:
                rows.append(a[r])
        return np.array(rows)

    @staticmethod
    def _hres(a, d, picks):
        if d == 0 or not picks:
            return a
        sel = sorted(picks[:min(abs(d), len(picks))])
        if d > 0:
            keep = [c for c in range(a.shape[1]) if c not in sel]
            return a[:, keep]
        cols = []
        for c in range(a.shape[1]):
            cols.append(a[:, c])
            if c in sel:
                cols.append(a[:, c])
        return np.stack(cols, axis=1)

    def build(self, p):
        """Aplica a pose (tudo em inteiros) e devolve (array RGBA, y_base) já deformado."""
        a = self.a.copy()
        h0 = a.shape[0]
        sq, wd = int(round(p.get("sq", 0))), int(round(p.get("wd", 0)))
        hy = int(round(p.get("hy", 0)))
        # cabeça sobe/desce em relação ao tronco: estica/encolhe uma faixa larga do tronco de cima
        # (linhas 'repetidas' espalhadas), nada de fatia única no pescoço
        hb = max(4, int(h0 * .36))
        if self._neckpick is None:                      # criatura dentro da casca: comportamento antigo
            if hy < 0:
                neck = np.repeat(a[hb:hb + 1], -hy, axis=0)
                a = np.concatenate([a[:hb], neck, a[hb:]], axis=0)
            elif hy > 0:
                a = np.concatenate([a[:hb], a[hb + hy:]], axis=0)
        else:
            hy = max(-4, min(4, hy))
            a = self._vres(a, -hy, self._neckpick)      # hy<0 sobe (duplica), hy>0 desce (remove)
        rp = self._rowpick if self._neckpick is None else [r - hy for r in self._rowpick]   # índices deslocados pelo pescoço
        a = self._vres(a, sq, rp)
        a = self._hres(a, wd, self._colpick)
        return a

    def lift_feet(self, a, lifts):
        """Encurta os pés em colunas (grupos): 'pé levantado' sem abrir buraco no corpo."""
        n = len(lifts)
        if not any(lifts):
            return a
        a = a.copy()
        w = a.shape[1]
        for g, k in enumerate(lifts):
            k = int(round(k))
            if k <= 0:
                continue
            c0, c1 = int(w * g / n), int(w * (g + 1) / n)
            for c in range(c0, c1):
                col = a[:, c, 3] > 0
                if not col.any():
                    continue
                b = np.where(col)[0].max()
                top = np.where(col)[0].min()
                kk = min(k, b - top)
                a[b - kk + 1:b + 1, c] = 0
                a[b - kk, c] = self.ol           # contorno novo na ponta do pé
        return a

    def render(self, p):
        """Pose -> quadro FWxFH (RGBA, alfa 0/255)."""
        a = self.build(p)
        legs = p.get("legs")
        if legs:
            a = self.lift_feet(a, legs)
        if p.get("flip"):
            a = a[:, ::-1]                              # virada para o outro lado (espelho exato)
        lying = p.get("lying", 0)
        if lying:
            a = np.rot90(a, k=lying)                  # rotação exata de 90° (permitida)
        h, w = a.shape[:2]
        # deslocamento por linha: inclinação (pés plantados), cabeça atrasada, onda
        lean, hx, amp, ph = p.get("lean", 0), p.get("hx", 0), p.get("wave", 0), p.get("ph", 0)
        lean = max(-3, min(3, lean))                # inclinação curta: acima disso a silhueta "derrete"
        hx = max(-2, min(2, hx))
        amp = max(-2, min(2, amp))
        off = np.zeros(h, dtype=int)
        if not lying:
            hb = max(4, int(self.h * .36))
            for y in range(h):
                wl = ((h - 1 - y) / max(1, h - 1)) ** 1.5
                o = lean * wl
                # cabeça atrasada: transição suave (smoothstep) por ~40% da altura, sem degrau no pescoço
                sx = min(1.0, max(0.0, (hb + .12 * h - y) / (.40 * h)))
                o += hx * sx * sx * (3 - 2 * sx)
                if amp:
                    env = 0.35 + 0.65 * ((h - 1 - y) / max(1, h - 1))
                    o += amp * env * math.sin(ph + (h - 1 - y) * 0.09)
                off[y] = int(round(o))
        m = int(max(abs(off).max(), 2)) + 2
        canvas = np.zeros((h, w + 2 * m, 4), dtype=np.uint8)
        for y in range(h):
            o = off[y]
            canvas[y, m + o:m + o + w] = a[y]
        # silhueta de impacto / dessaturação / contorno
        al = canvas[..., 3] > 0
        fl = p.get("flash", 0)
        if fl:
            col = np.array([244, 248, 252], dtype=np.uint8) if fl == 1 else np.array([20, 14, 32], dtype=np.uint8)
            shade = np.array([170, 190, 222], dtype=np.uint8) if fl == 1 else np.array([60, 44, 90], dtype=np.uint8)
            c2 = canvas.copy()
            c2[al, :3] = col
            low = al & ~np.roll(al, -1, 0)            # borda inferior com o 2º tom
            low |= al & ~np.roll(al, -1, 1)
            c2[low, :3] = shade
            canvas = c2
        ds = p.get("desat", 0)
        if ds:
            g = (canvas[..., :3].astype(int) @ np.array([.3, .59, .11])).astype(int)
            for ch in range(3):
                canvas[..., ch] = np.where(al, (canvas[..., ch] * (1 - ds) + g * ds), 0).astype(np.uint8)
        out = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
        im = Image.fromarray(canvas, "RGBA")
        ox = CX - (w + 2 * m) // 2 + int(p.get("dx", 0))
        oy = GY - h + 1 + int(round(p.get("dy", 0)))
        out.alpha_composite(im, (ox, oy)) if (ox >= 0 and oy >= 0) else _paste(out, im, ox, oy)
        oc = p.get("out")
        if oc is not None:
            out = outline(out, oc)
        info = dict(left=ox + m, right=ox + m + w, top=oy, bottom=oy + h - 1, w=w, h=h)
        return out, info


def _paste(out, im, ox, oy):
    tmp = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    tmp.paste(im, (ox, oy))
    out.alpha_composite(tmp)


def outline(im, col):
    a = np.array(im)
    al = a[..., 3] > 0
    ed = np.zeros_like(al)
    ed[1:] |= al[:-1]; ed[:-1] |= al[1:]; ed[:, 1:] |= al[:, :-1]; ed[:, :-1] |= al[:, 1:]
    ed &= ~al
    a[ed] = col
    return Image.fromarray(a, "RGBA")


# ---------------------------------------------------------------- interpolação de poses
def ease(t, m):
    if m == "lin":
        return t
    if m == "in":
        return t * t
    if m == "out":
        return 1 - (1 - t) ** 2
    if m == "hold":
        return 0.0
    return t * t * (3 - 2 * t)


def keyframes(n, keys, base=None):
    """keys: [(quadro, {param: valor}, 'io'|'in'|'out'|'lin'|'hold')]. Interpola por parâmetro."""
    names = set()
    for k in keys:
        names |= set(k[1])
    res = []
    for i in range(n):
        p = {}
        for nm in names:
            pts = [(k[0], k[1].get(nm, 0), (k[2] if len(k) > 2 else "io")) for k in keys]
            if i <= pts[0][0]:
                p[nm] = pts[0][1]
            elif i >= pts[-1][0]:
                p[nm] = pts[-1][1]
            else:
                for j in range(len(pts) - 1):
                    if pts[j][0] <= i <= pts[j + 1][0]:
                        t = (i - pts[j][0]) / (pts[j + 1][0] - pts[j][0])
                        p[nm] = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * ease(t, pts[j + 1][2])
                        break
        res.append(p)
    return res
