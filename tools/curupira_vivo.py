"""Curupira vivo: gera as fases jovens e as animações do adulto a partir dos cels v9.

Entrada: previews-pixel-arts/tokibi-guardioes-brasil-arts/comfyui-calibracao/
         estados-loop-curupira-v9/quadros-estados-curupira.zip
Saída:   previews-pixel-arts/tokibi-guardioes-brasil-arts/curupira-vivo-v10/
Uso:     python tools/curupira_vivo.py   (requer Pillow, numpy e scipy)

As fases Faísca e Chaminha remontam a própria arte v9 com proporções de criança;
o ovo é desenhado aqui com a mesma paleta. O adulto usa um rig 2D: braços e cabeça
em camadas, pernas, tronco e folhas deformados por uma malha de articulações.
"""

import io
import json
import math
from functools import lru_cache
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage
from scipy.spatial import Delaunay

ROOT = Path(__file__).resolve().parents[1]
GALLERY = ROOT / "previews-pixel-arts" / "tokibi-guardioes-brasil-arts"
SOURCE = GALLERY / "comfyui-calibracao" / "estados-loop-curupira-v9" / "quadros-estados-curupira.zip"
OUT = GALLERY / "curupira-vivo-v10"

GROUND = 184
OUTLINE = (22, 24, 44, 255)


@lru_cache(maxsize=None)
def _cel(state, n):
    """Lê do zip o cel n (0..23) do estado v9 informado."""
    with ZipFile(SOURCE) as z:
        data = z.read(f"{state}/quadros/Q{n + 1:02d}.png")
    return Image.open(io.BytesIO(data)).convert("RGBA")


def load(state, n=0):
    """Devolve uma cópia do cel, segura para alterar."""
    return _cel(state, n).copy()


IDLE_HEAD = [(86,48),(97,46),(97,36),(105,28),(112,24),(126,28),(134,38),(137,48),(141,50),(137,58),(128,60),(122,67),(113,70),(104,64),(99,58),(93,56)]

def head_mask(im, poly):
    """Máscara da cabeça: polígono, descartando os pixels verdes do manto."""
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).polygon(poly, fill=255)
    a = np.array(im).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    green = (g > r + 6) & (g >= b - 10)
    mm = (np.array(m) > 0) & (a[..., 3] > 0) & ~green
    return mm

def split(im, poly):
    """Separa im em (camada recortada por poly, resto do corpo), ambas RGBA 216x216."""
    mm = head_mask(im, poly)
    a = np.array(im)
    head = a.copy(); head[~mm] = 0
    body = a.copy(); body[mm] = 0
    return Image.fromarray(head), Image.fromarray(body)

def palette_of(images, n=48):
    """images são cels RGBA; devolve até n cores representativas como matriz n x 3."""
    px = np.concatenate([np.array(i)[np.array(i)[..., 3] > 0][:, :3] for i in images])
    ref = Image.fromarray(px.reshape(1, -1, 3).astype(np.uint8))
    q = ref.quantize(colors=n, method=Image.MEDIANCUT, kmeans=6, dither=Image.Dither.NONE)
    return np.array(q.getpalette()[:n * 3]).reshape(-1, 3)

def snap(arr, pal):
    """Troca cada pixel RGBA de arr pela cor mais próxima da paleta pal."""
    d = ((arr[..., None, :3].astype(int) - pal[None, None]) ** 2).sum(-1)
    out = arr.copy(); out[..., :3] = pal[d.argmin(-1)]
    return out

def scale(im, sx, sy):
    """Redução por área com alfa pré-multiplicado; devolve alfa binário."""
    w, h = max(1, round(im.width * sx)), max(1, round(im.height * sy))
    a = np.array(im).astype(float)
    al = a[..., 3] / 255
    pm = np.dstack([a[..., :3] * al[..., None], a[..., 3]])
    chans = [np.array(Image.fromarray(pm[..., i].astype(np.float32), 'F').resize((w, h), Image.BOX if sx < 1 else Image.BICUBIC)) for i in range(4)]
    alpha = chans[3] / 255
    rgb = np.dstack(chans[:3]) / np.maximum(alpha, 1e-3)[..., None]
    out = np.dstack([np.clip(rgb, 0, 255), np.where(alpha > 0.5, 255, 0)]).astype(np.uint8)
    return Image.fromarray(out)

def outline(im, col=OUTLINE):
    """Devolve im com contorno de 1 px na cor col ao redor dos pixels opacos."""
    a = np.array(im); s = a[..., 3] > 0
    d = np.zeros_like(s)
    d[1:] |= s[:-1]; d[:-1] |= s[1:]; d[:, 1:] |= s[:, :-1]; d[:, :-1] |= s[:, 1:]
    a[d & ~s] = col
    return Image.fromarray(a)

def place(canvas, part, anchor_src, anchor_dst, sx, sy, pal, line=True):
    """Reduz part por (sx, sy) e cola em canvas levando anchor_src até anchor_dst."""
    p = scale(part, sx, sy)
    p = Image.fromarray(snap(np.array(p), pal))
    if line:
        p = outline(p)
    x = round(anchor_dst[0] - anchor_src[0] * sx)
    y = round(anchor_dst[1] - anchor_src[1] * sy)
    canvas.paste(p, (x, y), p)


PAL = palette_of([load(s) for s in ("idle", "work", "ocioso", "dormindo")])
idle = load("idle")

SIT_HEAD = [(85,90),(85,72),(94,62),(112,57),(125,65),(135,74),(139,85),(137,91),(124,100),(119,103),(109,108),(99,105),(95,97),(89,93)]

def child(frame_idle):
    """Chaminha: cabeça no tamanho original sobre corpo reduzido (proporção de criança)."""
    head, body = split(frame_idle, IDLE_HEAD)
    c = Image.new('RGBA', (216, 216))
    sx, sy = 0.62, 0.52
    place(c, body, (115, 184), (108, GROUND), sx, sy, PAL)
    neck = (108 + (113 - 115) * sx, GROUND + (66 - 184) * sy)
    place(c, head, (113, 66), (neck[0], neck[1] + 4), 0.94, 0.94, PAL)
    return c

def baby_sit(frame_sit):
    """Faísca sentada: cabeça grande, corpo pequeno."""
    head, body = split(frame_sit, SIT_HEAD)
    c = Image.new('RGBA', (216, 216))
    sx, sy = 0.46, 0.42
    place(c, body, (108, 180), (108, GROUND - 1), sx, sy, PAL)
    neck = (108 + (108 - 108) * sx, GROUND - 1 + (104 - 180) * sy)
    place(c, head, (108, 103), (neck[0] - 1, neck[1] + 8), 0.9, 0.9, PAL)
    return c

def baby_stand(frame_idle):
    """Faísca em pé (alternativa): perninhas curtas."""
    head, body = split(frame_idle, IDLE_HEAD)
    c = Image.new('RGBA', (216, 216))
    sx, sy = 0.46, 0.32
    place(c, body, (115, 184), (108, GROUND), sx, sy, PAL)
    neck = (108 + (113 - 115) * sx, GROUND + (66 - 184) * sy)
    place(c, head, (113, 66), (neck[0], neck[1] + 6), 0.9, 0.9, PAL)
    return c

PAL_GREEN = [(14,30,40),(24,60,50),(36,92,58),(58,134,62),(92,176,66),(150,212,90)]
PAL_RED = [(120,14,24),(186,24,20),(232,46,18),(255,100,30),(255,186,60)]
PAL_GOLD = [(120,66,20),(190,122,24),(244,184,40),(255,232,128)]

def _near(c):
    """Cor RGBA da paleta mais próxima do RGB c."""
    d = ((PAL - np.array(c)) ** 2).sum(1)
    return tuple(int(v) for v in PAL[d.argmin()]) + (255,)

def egg(crack=0.0, tilt=0.0, glow=0.0):
    """Ovo: botão de folhas com um tufo ruivo, na mesma paleta do v9. crack e glow de 0 a 1."""
    S = 6
    W = H = 216
    c = Image.new('RGBA', (W * S, H * S))
    d = ImageDraw.Draw(c)
    cx, base = 108, GROUND
    def P(pts):
        """Aplica a inclinação e a ampliação aos pontos [(x, y)]."""
        return [((x + tilt * max(0, base - y) / 20) * S, y * S) for x, y in pts]
    def leaf(bx, by, tx, ty, w, dark, mid, lit):
        """Desenha uma folha da base (bx, by) à ponta (tx, ty), meia largura w e três tons."""
        dx, dy = tx - bx, ty - by
        L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L, dx / L
        def at(u, side):
            ww = w * math.sin(math.pi * min(1, 0.12 + u * 0.88)) * side
            return (bx + dx * u + nx * ww, by + dy * u + ny * ww)
        us = [0, .2, .4, .6, .8, 1]
        full = [at(u, 1) for u in us] + [at(u, -1) for u in reversed(us)]
        half = [at(u, 1 if nx < 0 else -1) for u in us] + [(bx + dx * u, by + dy * u) for u in reversed(us)]
        d.polygon(P(full), fill=_near(mid), outline=_near(PAL_GREEN[0]), width=int(S * 1.1))
        d.polygon(P(half), fill=_near(lit))
        d.line(P([(bx + dx * .1, by + dy * .1), (bx + dx * .82, by + dy * .82)]), fill=_near(dark), width=int(S * 1.2))
        for u in (.26, .44, .62):
            m = (bx + dx * u, by + dy * u)
            for side, col in ((1, dark), (-1, dark)):
                e = at(min(1, u + .17), side * .72)
                d.line(P([m, e]), fill=_near(col), width=int(S * 0.9))
        d.line(P([at(.3, .82 if nx < 0 else -.82), at(.66, .8 if nx < 0 else -.8)]), fill=_near(G[5] if lit != G[2] else G[3]), width=int(S * 1.0))
    G = PAL_GREEN
    # tufo ruivo no topo: é o cabelo dele aparecendo
    for ox, h, w in [(-9, 13, 4), (7, 15, 4.5), (-3, 21, 5.5), (2, 17, 4)]:
        tip = (cx + ox * 1.5, base - 48 - h)
        d.polygon(P([(cx + ox - w, base - 42), (cx + ox * 1.2 - w * .6, base - 48 - h * .5), tip, (cx + ox + w * .7, base - 50), (cx + ox + w, base - 42)]),
                  fill=_near(PAL_RED[2]), outline=_near(PAL_RED[0]), width=int(S * 1.2))
        d.polygon(P([(cx + ox - w * .4, base - 44), (cx + ox * 1.3, base - 46 - h * .7), (cx + ox + w * .1, base - 46)]), fill=_near(PAL_RED[3]))
    # corpo do botão
    d.ellipse([(cx - 22) * S, (base - 52) * S, (cx + 22) * S, (base - 2) * S], fill=_near(G[1]), outline=_near(G[0]), width=int(S * 1.3))
    leaf(cx - 12, base - 8, cx - 31, base - 24, 7, G[1], G[1], G[2])
    leaf(cx + 12, base - 8, cx + 31, base - 22, 7, G[1], G[1], G[2])
    leaf(cx - 16, base - 14, cx - 5, base - 55, 10, G[2], G[2], G[3])
    leaf(cx + 16, base - 14, cx + 6, base - 54, 10, G[1], G[2], G[3])
    leaf(cx - 2, base - 6, cx - 2, base - 50, 11, G[2], G[3], G[4])
    leaf(cx - 4, base - 3, cx - 23, base - 36, 8.5, G[2], G[3], G[4])
    leaf(cx + 4, base - 3, cx + 23, base - 34, 8.5, G[2], G[3], G[4])
    leaf(cx, base - 2, cx + 7, base - 29, 8, G[3], G[4], G[5])
    leaf(cx - 3, base - 3, cx - 30, base - 7, 5, G[2], G[3], G[4])
    leaf(cx + 3, base - 3, cx + 30, base - 6, 5, G[1], G[2], G[3])
    # cipó dourado
    band = [(cx - 21, base - 23), (cx - 10, base - 18), (cx + 4, base - 17), (cx + 21, base - 24)]
    d.line(P(band), fill=_near(PAL_GOLD[0]), width=S * 6, joint='curve')
    d.line(P(band), fill=_near(PAL_GOLD[2]), width=S * 4, joint='curve')
    d.line(P([(x, y - 1) for x, y in band[:3]]), fill=_near(PAL_GOLD[3]), width=S, joint='curve')
    if crack > 0:
        pts = [(cx - 1, base - 46), (cx + 4, base - 39), (cx - 3, base - 33), (cx + 3, base - 27), (cx - 2, base - 21)]
        n = max(2, int(round(crack * len(pts))))
        d.line(P(pts[:n]), fill=_near(PAL_GREEN[0]), width=S * 5)
        d.line(P(pts[:n]), fill=(255, 120 + int(90 * glow), 40, 255), width=S * 3)
        d.line(P(pts[:n]), fill=(255, 236, 150, 255), width=S)
    for k in range(-3, 4):
        bx_, by_ = cx + k * 6, base - 18 - (9 - k * k) * 0.0 + abs(k) * -1.6
        d.ellipse([(bx_ - 1.2) * S, (by_ - 1) * S, (bx_ + 1.2) * S, (by_ + 1.6) * S], fill=_near(PAL_GOLD[3]), outline=_near(PAL_GOLD[0]), width=S // 2)
    a = np.array(c).astype(float)
    yy, xx = np.mgrid[0:H * S, 0:W * S] / S
    sh = np.clip(((xx - cx) / 30) * 0.6 + ((yy - (base - 30)) / 40) * 0.4, -0.3, 1)
    a[..., :3] = np.clip(a[..., :3] * (1 - 0.34 * sh)[..., None], 0, 255)
    c = Image.fromarray(a.astype(np.uint8))
    im = scale(c, 1 / S, 1 / S)
    return outline(Image.fromarray(snap(np.array(im), np.vstack([PAL, [(255, 160, 50), (255, 236, 150), (255, 210, 90)]]))))


# --- Rig do adulto ---
N = 24
TAU = math.tau

# Pontos de articulação sobre o cel 216x216 da vigília (x, y).
KP = {
 'topo':(113,25),'cabE':(95,40),'cabD':(134,40),'orE':(88,50),'orD':(140,52),'queixo':(113,67),
 'ombE':(100,80),'ombD':(136,76),'mantoD':(158,64),'mantoD2':(154,92),'mantoE':(90,74),
 'peito':(115,86),'cintura':(115,101),'quadril':(115,113),
 'cotE':(94,95),'punE':(87,106),'maoE':(80,119),'cotD':(142,93),'punD':(146,109),'maoD':(137,122),
 'saiaE':(84,137),'saiaE2':(70,160),'saiaC':(113,146),'saiaD':(152,138),'saiaD2':(162,162),
 'joeE':(91,147),'torE':(82,170),'calE':(73,180),'dedE':(90,181),
 'joeD':(139,149),'torD':(146,170),'calD':(138,182),'dedD':(159,182),
 'f1':(99,134),'f2':(130,134),'v1':(112,168),
}
FIXOS = [(0,0),(108,0),(215,0),(0,108),(215,108),(0,215),(108,215),(215,215),(40,40),(176,40),(40,185),(176,196),(40,120),(180,120),(108,200)]
NOMES = list(KP)
SRC = np.array([KP[n] for n in NOMES] + FIXOS, float)
TRI = Delaunay(SRC).simplices
CABECA = ('topo','cabE','cabD','orE','orD','queixo')
PE_E, PE_D = ('torE','calE','dedE'), ('torD','calD','dedD')

def warp(src_im, disp):
    """Deforma src_im movendo cada ponto nomeado por disp[nome] = (dx, dy)."""
    dst = SRC.copy()
    for i, n in enumerate(NOMES):
        dx, dy = disp.get(n, (0, 0)); dst[i] += (dx, dy)
    a = np.array(src_im); out = np.zeros_like(a)
    for t in TRI:
        d = dst[t]; s = SRC[t]
        x0, y0 = np.floor(d.min(0)).astype(int); x1, y1 = np.ceil(d.max(0)).astype(int)
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(215, x1), min(215, y1)
        if x1 < x0 or y1 < y0: continue
        M = np.column_stack([d[1] - d[0], d[2] - d[0]])
        if abs(np.linalg.det(M)) < 1e-6: continue
        yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        p = np.stack([xx - d[0, 0], yy - d[0, 1]], -1) @ np.linalg.inv(M).T
        u, v = p[..., 0], p[..., 1]
        ins = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)
        sp = s[0] + u[..., None] * (s[1] - s[0]) + v[..., None] * (s[2] - s[0])
        sx = np.clip(np.rint(sp[..., 0]).astype(int), 0, 215); sy = np.clip(np.rint(sp[..., 1]).astype(int), 0, 215)
        out[yy[ins], xx[ins]] = a[sy[ins], sx[ins]]
    return Image.fromarray(out)

def rotate_px(layer, angle, pivot):
    """Rotação limpa para pixel art: amplia 6x, gira e amostra o centro de cada bloco."""
    if abs(angle) < 0.3: return layer
    k = 6
    big = layer.resize((216 * k, 216 * k), Image.NEAREST).rotate(angle, Image.NEAREST, center=(pivot[0] * k, pivot[1] * k))
    return Image.fromarray(np.array(big)[k // 2::k, k // 2::k])

def hair_flame(layer, phase, amp=1.8, top=24, bottom=48):
    """Balança o cabelo como chama: quanto mais alto o pixel, maior o desvio."""
    a = np.array(layer); out = a.copy()
    red = (a[..., 0].astype(int) > a[..., 1].astype(int) + 55) & (a[..., 3] > 0)
    for y in range(top - 6, bottom):
        w = np.clip((bottom - y) / (bottom - top), 0, 1.15)
        shift = int(round(amp * w * math.sin(phase + y * 0.33)))
        if not shift or not red[y].any(): continue
        xs = np.where(red[y])[0]
        out[y, xs] = 0
        out[y, np.clip(xs + shift, 0, 215)] = a[y, xs]
    return Image.fromarray(out)

def embers(im, i, cx, cy, n=5, seed=3):
    """Brasas subindo do cabelo, em ciclo fechado de N quadros."""
    rng = np.random.default_rng(seed); d = ImageDraw.Draw(im)
    for k in range(n):
        off = rng.integers(0, N); x = cx + rng.integers(-18, 19); u = ((i + off) % N) / N
        if u > 0.75: continue
        px = int(x + 4 * math.sin(TAU * u + k)); py = int(cy - 26 * u)
        col = (255, 226, 120, 255) if u < 0.3 else (255, 122, 36, 255) if u < 0.55 else (196, 40, 28, 255)
        s = 1 if u < 0.45 else 0
        if 0 <= px < 214 and 0 <= py < 214: d.rectangle([px, py, px + s, py + s], fill=col)
    return im

def add(disp, names, dx=0, dy=0):
    """Soma (dx, dy) ao deslocamento de cada ponto listado em names dentro de disp."""
    for n in names:
        x, y = disp.get(n, (0, 0)); disp[n] = (x + dx, y + dy)

TRONCO = ('ombE','ombD','mantoE','mantoD','mantoD2','peito')
BRACO_E, BRACO_D = ('cotE','punE','maoE'), ('cotD','punD','maoD')

ARM_E = [(99,78),(106,82),(101,94),(96,101),(94,108),(90,116),(89,125),(78,127),(72,121),(74,110),(80,103),(84,99),(89,92),(94,83)]
ARM_D = [(129,72),(139,71),(147,80),(150,92),(155,100),(155,112),(151,117),(148,123),(142,128),(135,131),(130,128),(130,118),(134,112),(139,106),(139,100),(136,90),(131,82)]
PIVO = {'E': (101, 82), 'D': (134, 77)}

def cut_arms(src):
    """Separa os dois braços em camadas e preenche o que ficava escondido atrás deles."""
    me, md = head_mask(src, ARM_E), head_mask(src, ARM_D)
    a = np.array(src); layers = {}
    for k, m in (('E', me), ('D', md)):
        m = ndimage.binary_closing(m, iterations=1) & (a[..., 3] > 0)
        l = a.copy(); l[~m] = 0; layers[k] = (Image.fromarray(l), m)
    rem = layers['E'][1] | layers['D'][1]
    body = a.copy(); body[rem] = 0
    solid = body[..., 3] > 0
    def seen(shift, axis):
        acc = np.zeros_like(solid)
        for n in range(1, 13): acc |= np.roll(solid, shift * n, axis)
        return acc
    inside = rem & ((seen(1, 1) & seen(-1, 1)) | (seen(1, 0) & seen(-1, 0) & seen(1, 1)))
    _, (iy, ix) = ndimage.distance_transform_edt(~solid, return_indices=True)
    body[inside] = body[iy[inside], ix[inside]]
    body[inside, :3] = (body[inside, :3] * 0.82).astype(np.uint8)
    # limpa as sobras de contorno que ficavam grudadas nos braços
    zona = ndimage.binary_dilation(rem, iterations=3)
    s0 = body[..., 3] > 0
    firme = ndimage.binary_dilation(ndimage.binary_opening(s0, structure=np.ones((4, 4))), iterations=1) & s0
    body[zona & ~firme] = 0
    lab, n = ndimage.label(body[..., 3] > 0, structure=np.ones((3, 3)))
    tam = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    body[np.isin(lab, [i + 1 for i, v in enumerate(tam) if v < 60])] = 0
    r_, g_ = body[..., 0].astype(int), body[..., 1].astype(int)
    yy, xx = np.mgrid[0:216, 0:216]
    verde = (g_ > r_ + 6) & (g_ > 62)
    for x0, x1, y0, y1 in ((60, 99, 90, 118), (141, 175, 88, 122)):
        body[(xx >= x0) & (xx < x1) & (yy >= y0) & (yy < y1) & ~verde] = 0
    b_ = body[..., 2].astype(int)
    cinza = (np.abs(r_ - g_) < 24) & (np.abs(g_ - b_) < 24) & (r_ > 40)
    body[(xx >= 134) & (xx < 156) & (yy >= 84) & (yy < 104) & (cinza | (r_ > g_ + 6))] = 0
    body[(xx >= 130) & (xx < 156) & (yy >= 114) & (yy < 133) & (cinza | (r_ > g_ + 6))] = 0
    lab, n = ndimage.label(body[..., 3] > 0, structure=np.ones((3, 3)))
    tam = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    body[np.isin(lab, [i + 1 for i, v in enumerate(tam) if v < 60])] = 0
    # braço esquerdo: completa a parte de cima, que ficava escondida pelo manto
    k = 6
    cap = Image.new('RGBA', (216 * k, 216 * k)); d = ImageDraw.Draw(cap)
    seg = [(101 * k, 81 * k), (93 * k, 96 * k)]
    for col, w in (((60, 24, 40, 255), 9.5), ((206, 112, 88, 255), 7.5)):
        d.line(seg, fill=col, width=int(w * k))
        for px, py in seg: d.ellipse([px - w * k / 2, py - w * k / 2, px + w * k / 2, py + w * k / 2], fill=col)
    d.line([(102 * k, 82 * k), (95 * k, 95 * k)], fill=(250, 164, 112, 255), width=int(3.5 * k))
    cap = Image.fromarray(np.array(cap)[k // 2::k, k // 2::k]); cap.alpha_composite(layers['E'][0])
    return Image.fromarray(body), cap, layers['D'][0]

def pose_vigilia(t):
    """Gingado: joga o peso de um pé para o outro, respira, solta os braços e inclina a cabeça."""
    s = math.sin(TAU * t); s_lag = math.sin(TAU * t - 0.7); b = (1 - math.cos(2 * TAU * t)) / 2
    d = {}
    hipx, dip = 7 * s, 4.5 * b
    add(d, ('quadril','cintura','saiaC','f1','f2'), hipx, dip)
    add(d, ('joeE','joeD'), hipx * .55, dip * .55)
    add(d, TRONCO, hipx * .8, dip - 1.5 * math.sin(2 * TAU * t - .9))
    add(d, ('saiaE','saiaD'), 7 * s_lag, dip * .6)
    add(d, ('saiaE2','saiaD2','v1'), 8 * math.sin(TAU * t - 1.4), 1.5 * b)
    add(d, ('mantoD','mantoD2','mantoE'), 2.5 * math.sin(2 * TAU * t - 1.6), 2 * math.sin(2 * TAU * t - 1.6))
    arm = math.sin(TAU * t - 0.9)
    bracos = (4 + 13 * max(0, arm) - 5 * max(0, -arm), 4 + 13 * max(0, -arm) - 5 * max(0, arm))
    head = (round(6 * s_lag), round(dip + 1.2 * math.sin(2 * TAU * t - 1.5)), -5 * math.sin(TAU * t - 0.4))
    return d, head, (0, 0), bracos

def pose_andar(t):
    """Corridinha no lugar: um pé sobe por vez, corpo quica e braços bombeiam."""
    s = math.sin(TAU * t); up_e = max(0, s); up_d = max(0, -s); bounce = -6 * abs(math.cos(TAU * t)) + 4
    d = {}
    add(d, ('quadril','cintura','saiaC','f1','f2'), -3 * s, bounce)
    add(d, TRONCO, -2 * s, bounce)
    add(d, ('joeE',), 10 * up_e, -15 * up_e + bounce * .4); add(d, PE_E, 17 * up_e, -22 * up_e)
    add(d, ('joeD',), -10 * up_d, -15 * up_d + bounce * .4); add(d, PE_D, -17 * up_d, -22 * up_d)
    add(d, ('joeE',), 6 * up_d, 0); add(d, ('joeD',), -6 * up_e, 0)
    add(d, ('saiaE','saiaD','saiaE2','saiaD2','v1'), 5 * math.sin(TAU * t - 1.2), bounce - 4 * abs(s))
    add(d, ('mantoD','mantoE','mantoD2'), 0, 3 * math.sin(2 * TAU * t - 2))
    return d, (round(-2 * s), round(bounce), 4 * s), (0, 0), (8 + 38 * up_d - 14 * up_e, 8 + 38 * up_e - 14 * up_d)

def pose_comemorar(t):
    """Agacha, salta com os braços abertos, aterrissa amassando e volta."""
    def key(pts):
        for (a, va), (b, vb) in zip(pts, pts[1:]):
            if a <= t <= b:
                u = (t - a) / (b - a); u = u * u * (3 - 2 * u); return va + (vb - va) * u
        return pts[-1][1]
    crouch = key([(0,0),(.17,13),(.28,-3),(.5,-5),(.68,0),(.76,12),(.9,-2),(1,0)])
    air = key([(0,0),(.2,0),(.45,-30),(.7,0),(1,0)])
    arms = key([(0,0),(.17,-.25),(.34,1),(.58,1),(.75,-.2),(1,0)])
    d = {}
    add(d, ('quadril','cintura','saiaC','f1','f2','saiaE','saiaD'), 0, crouch)
    add(d, TRONCO, 0, crouch * 1.15)
    add(d, ('joeE',), -crouch * .5, crouch * .4); add(d, ('joeD',), crouch * .5, crouch * .4)
    tuck = max(0, -air) / 30
    add(d, PE_E, 6 * tuck, -9 * tuck); add(d, PE_D, -6 * tuck, -9 * tuck)
    add(d, ('saiaE2','saiaE'), -7 * tuck, -9 * tuck); add(d, ('saiaD2','saiaD'), 7 * tuck, -9 * tuck)
    head = (0, round(crouch * 1.2), 7 * math.sin(2 * TAU * t) * tuck)
    wave = 12 * math.sin(6 * TAU * t) * max(0, arms)
    return d, head, (0, round(air * 0.72)), (max(-14, 118 * arms) + wave, max(-14, 112 * arms) - wave)

POSES = {'vigilia': (pose_vigilia, 90), 'andar': (pose_andar, 55), 'comemorar': (pose_comemorar, 75)}
def blink_head(i):
    """Cabeça do quadro do v9; os quadros 9 e 10 trazem a piscada original."""
    diffs = []
    for k in range(N):
        a = np.array(load('idle', k).convert('RGB').crop((99, 52, 118, 62))).astype(int)
        b = np.array(BASE.convert('RGB').crop((99, 52, 118, 62))).astype(int)
        diffs.append(np.abs(a - b).sum())
    closed = int(np.argmax(diffs))
    use = closed if i in (15, 16) else 0
    return split(load('idle', use), IDLE_HEAD)[0]


def frame(name, i):
    """Monta o quadro i (0..N-1) da animação name e devolve um cel RGBA 216x216."""
    fn = POSES[name][0]
    t = i / N
    disp, (hx, hy, ang), (gx, gy), (be, bd) = fn(t)
    add(disp, CABECA, hx, hy)
    body = warp(TORSO, disp)
    head = HEADS[i in (15, 16) and name == 'vigilia']
    head = hair_flame(head, TAU * t * 3, amp=2.4 if name != 'vigilia' else 1.8)
    head = rotate_px(head, ang, (113, 66))
    body.alpha_composite(head.transform(head.size, Image.AFFINE, (1, 0, -hx, 0, 1, -hy), Image.NEAREST))
    # braços: giram no ombro e acompanham o deslocamento do tronco
    for key, arm, angle, nome in (('E', ARME, -be, 'ombE'), ('D', ARMD, bd, 'ombD')):
        dx, dy = disp.get(nome, (0, 0)); dx, dy = round(dx), round(dy)
        r = rotate_px(arm, angle, PIVO[key])
        body.alpha_composite(r.transform(r.size, Image.AFFINE, (1, 0, -dx, 0, 1, -dy), Image.NEAREST))
    c = Image.new('RGBA', (216, 216)); c.paste(body, (gx, gy), body)
    return embers(c, i, 113 + hx + gx, 34 + hy + gy)


def build_assets():
    """Prepara as camadas do rig (tronco, braços e cabeças) a partir do primeiro cel."""
    global BASE, TORSO, ARME, ARMD, HEADS
    BASE = load("idle", 0)
    TORSO, ARME, ARMD = cut_arms(BASE)
    HEADS = {False: blink_head(0), True: blink_head(15)}


def font(size, bold=False):
    """Primeira fonte serifada disponível no Windows ou Linux; senão, a padrão."""
    names = ("georgiab.ttf", "DejaVuSerif-Bold.ttf") if bold else ("georgia.ttf", "DejaVuSerif.ttf")
    for name in names:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def aura(im, color, stars=False):
    """Halo colorido (níveis 20+) e, na Lenda, estrelas. Não exige arte nova."""
    alpha = im.getchannel("A")
    out = Image.new("RGBA", im.size)
    for size, strength in ((13, 70), (7, 120), (3, 220)):
        glow = alpha.filter(ImageFilter.MaxFilter(size)).filter(ImageFilter.GaussianBlur(size / 3))
        layer = Image.new("RGBA", im.size, color + (0,))
        layer.putalpha(glow.point(lambda v, s=strength: v * s // 255))
        out.alpha_composite(layer)
    out.alpha_composite(im)
    if stars:
        d = ImageDraw.Draw(out)
        for x, y, r in [(72, 40, 4), (162, 36, 3), (62, 110, 2), (168, 112, 4), (88, 20, 2), (146, 18, 3)]:
            d.line([(x - r, y), (x + r, y)], fill=(255, 244, 191, 255))
            d.line([(x, y - r), (x, y + r)], fill=(255, 244, 191, 255))
    return out


def evolution_sheet(stages):
    """Compõe a prancha com os sete estágios [(nome, legenda, imagem)]."""
    cw, ch, z = 400, 660, 3
    sheet = Image.new("RGBA", (cw * 4, 130 + ch * 2), (11, 14, 15, 255))
    d = ImageDraw.Draw(sheet)
    d.text((sheet.width // 2, 66), "Curupira · linha de evolução", font=font(52), fill=(241, 217, 138), anchor="mm")
    for i, (name, caption, im) in enumerate(stages):
        x, y = (i % 4) * cw, 130 + (i // 4) * ch
        d.rounded_rectangle([x + 10, y + 10, x + cw - 10, y + ch - 10], radius=24, fill=(20, 32, 27), outline=(44, 62, 50), width=2)
        crop = im.crop((53, 8, 177, 190))
        sheet.alpha_composite(crop.resize((crop.width * z, crop.height * z), Image.NEAREST), (x + (cw - crop.width * z) // 2, y + 12))
        d.text((x + cw // 2, y + ch - 78), name, font=font(34, True), fill=(241, 217, 138), anchor="mm")
        d.text((x + cw // 2, y + ch - 40), caption, font=font(22), fill=(170, 176, 168), anchor="mm")
    return sheet.convert("RGB")


def comparison_gif(animations):
    """Grava o GIF antes/depois: vigília v9 ao lado das três animações novas."""
    with ZipFile(SOURCE) as z:
        timing = json.loads(z.read("alinhamento.json"))["estados"]["idle"]["duracoes_ms"]
    cols = [("Antes (v9)", [load("idle", i) for i in range(N)], timing)]
    labels = {"vigilia": "Vigília nova", "andar": "Andando", "comemorar": "Comemorando"}
    cols += [(labels[n], animations[n], [POSES[n][1]] * N) for n in POSES]
    zoom, bx, by, bw, bh = 2, 36, 2, 160, 188
    w, h = bw * zoom * len(cols), bh * zoom + 50
    bg = Image.new("RGBA", (w, h), (12, 18, 17, 255))
    d = ImageDraw.Draw(bg)
    for k, (name, _, _) in enumerate(cols):
        x = k * bw * zoom
        d.rounded_rectangle([x + 6, 6, x + bw * zoom - 6, h - 6], radius=14, fill=(23, 36, 30), outline=(44, 66, 52))
        d.ellipse([x + 60, (182 - by) * zoom - 10, x + bw * zoom - 60, (182 - by) * zoom + 16], fill=(14, 24, 20))
        d.text((x + bw * zoom // 2, h - 28), name, font=font(22, True), fill=(241, 217, 138) if k else (150, 156, 150), anchor="mm")
    step, total, frames = 60, 4320, []
    for t in range(0, total, step):
        canvas = bg.copy()
        for k, (_, seq, dur) in enumerate(cols):
            rest, i = t % sum(dur), 0
            while rest >= dur[i]:
                rest -= dur[i]
                i += 1
            im = seq[i].crop((bx, by, bx + bw, by + bh)).resize((bw * zoom, bh * zoom), Image.NEAREST)
            canvas.alpha_composite(im, (k * bw * zoom, 0))
        frames.append(canvas.convert("RGB"))
    ref = Image.new("RGB", (w, h * 4))
    for k, i in enumerate((0, 9, 20, 40)):
        ref.paste(frames[i], (0, h * k))
    pal = ref.quantize(colors=255, method=Image.MEDIANCUT, dither=Image.Dither.NONE)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    q[0].save(OUT / "curupira-movimento.gif", save_all=True, append_images=q[1:], duration=step, loop=0, optimize=True)


def main():
    """Gera fases, folhas 6x4, prancha de evolução, GIF e o alinhamento em OUT."""
    OUT.mkdir(parents=True, exist_ok=True)
    build_assets()
    young = {"ovo": egg(), "ovo-trincado": egg(crack=0.8, glow=0.8),
             "faisca": baby_sit(load("ocioso")), "chaminha": child(load("idle"))}
    for name, im in young.items():
        im.save(OUT / f"fase-{name}.png")
    animations = {n: [frame(n, i) for i in range(N)] for n in POSES}
    for name, frames in animations.items():
        sheet = Image.new("RGBA", (216 * 6, 216 * 4))
        for i, im in enumerate(frames):
            sheet.paste(im, (216 * (i % 6), 216 * (i // 6)))
        sheet.save(OUT / f"adulto-{name}-24q.png", optimize=True)
    meta = {"cel_px": [216, 216], "grade": [6, 4],
            "estados": {n: {"frames": N, "duracao_ms_por_quadro": POSES[n][1]} for n in POSES}}
    (OUT / "alinhamento.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    adult = load("idle")
    evolution_sheet([
        ("Ovo", "0 tokens", young["ovo-trincado"]), ("Faísca", "nível 1 · 50 mil", young["faisca"]),
        ("Chaminha", "nível 5 · 122 mil", young["chaminha"]), ("Brasa", "nível 10 · 373 mil", adult),
        ("Fogueira", "nível 20 · 3,5 mi", aura(adult, (255, 214, 100))),
        ("Fogo-fátuo", "nível 30 · 32 mi", aura(adult, (69, 169, 245))),
        ("Lenda", "nível 40 · 301 mi", aura(adult, (255, 176, 31), True)),
    ]).save(OUT / "curupira-evolucao.png")
    comparison_gif(animations)
    print(f"Curupira vivo gravado em {OUT}")


if __name__ == "__main__":
    main()
