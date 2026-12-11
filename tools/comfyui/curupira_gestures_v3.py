"""Gera uma nova animação corporal do Curupira com braços redesenhados e magia facetada."""

import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.ndimage import distance_transform_edt

sys.path.insert(0, str(Path(__file__).resolve().parent))
import animate_curupira_body as animation
import build_curupira_vfx as vfx

ROOT = Path(__file__).resolve().parents[2]
OUT = vfx.PARENT.parent / "animacao-corporal-v4"
EVIDENCE = ROOT / "target/comfyui-curupira-gestures-v4-20261128"
SOURCE = vfx.PARENT / "10-cast-local-sem-chama.png"
BACKGROUND = ROOT / "target/comfyui-calibration-20261128/mata_lora_16_9_0.png"
ORIGIN = (200, 118)
SKIN = {"outline": "#0B1422", "shadow": "#8D3F4B", "mid": "#D56D5A", "base": "#F4A66A", "light": "#FFD28A"}
GOLD = {"outline": "#34271F", "shadow": "#9A642A", "base": "#D4AF37", "light": "#FFE08A"}
EMERALD = ["#063B3A", "#007F73", "#00B894", "#36E7A2", "#A3FF7A", "#E4FFE7"]


def _polygon_mask(size, points):
    """Retorna máscara binária do canvas em `size` px para o polígono fechado em `points` x/y px.
    `size` e `points` são entradas somente leitura; a imagem temporária é liberada ao retornar.
    Falhas de Pillow propagam e nenhuma imagem persistente é alterada.
    """
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).polygon(points, fill=255)
    return np.asarray(mask) > 0


def _arm_removal_mask(source):
    """Recebe `source` RGBA 240×240 e recorta os dois braços antigos por polígonos manuais.
    Retorna máscara booleana 240×240; `source` é emprestada somente para leitura e não é retida nem gravada.
    Os limites mantêm rosto e ombreira fora da remoção; pixels coloridos e contornos internos são limpos juntos.
    """
    pixels = np.asarray(source)
    alpha = pixels[:, :, 3]
    regions = [
        [(42, 88), (60, 86), (78, 88), (93, 92), (103, 98), (110, 103), (111, 111), (104, 118), (89, 119), (73, 115), (58, 109), (48, 102)],
        [(127, 105), (146, 108), (145, 116), (137, 126), (132, 135), (126, 147), (111, 148), (97, 145), (94, 138), (106, 128), (115, 128), (117, 119), (122, 111)],
    ]
    combined = np.zeros((240, 240), dtype=bool)
    y_grid, x_grid = np.mgrid[:240, :240]
    # As regiões cobrem toda a cor/contorno de cada braço, não só pele; cada uma termina antes do rosto e da ombreira.
    for index, points in enumerate(regions):
        regional_pixels = (alpha > 0) & _polygon_mask(source.size, points)
        if index == 0:
            regional_pixels &= (y_grid >= 100) | (x_grid < 100)
        else:
            regional_pixels &= y_grid >= 105
        combined |= regional_pixels
    # Protege cabelo, rosto e orelha esquerda da remoção ampla que elimina fragmentos do braço antigo.
    head_protect = ((x_grid >= 80) & (x_grid <= 102) & (y_grid <= 94)) | ((x_grid >= 94) & (y_grid <= 102))
    combined &= ~head_protect
    # O recorte inclui o bracelete antigo no meio do tronco, abaixo da ombreira.
    combined |= (alpha > 0) & _polygon_mask(source.size, [(122, 119), (134, 124), (126, 138), (113, 136), (110, 127)])
    return combined


def _repair_underarm(source, removed):
    """Recebe sprite RGBA 240² e máscara de braços; devolve o torso com a região interna reposta por textura verde próxima.
    `source` é entrada RGBA 240×240; `removed` é máscara booleana co-localizada. Ambas ficam intactas.
    Retorna nova imagem; os buracos externos permanecem transparentes e apenas a área interna é preenchida.
    """
    pixels = np.asarray(source).copy()
    red, green, blue, alpha = pixels.transpose(2, 0, 1)
    yy, xx = np.mgrid[:240, :240]
    torso_holes = removed & (xx >= 88) & (yy >= 96) & (yy <= 151)
    donors = (alpha > 0) & ~removed & (green > red * 0.86) & (green > blue * 0.78) & (green > 42)
    donors &= (xx >= 78) & (xx <= 165) & (yy >= 91) & (yy <= 158)
    if np.any(torso_holes) and np.any(donors):
        nearest = distance_transform_edt(~donors, return_distances=False, return_indices=True)
        pixels[torso_holes] = pixels[nearest[0][torso_holes], nearest[1][torso_holes]]
    pixels[removed & torso_holes, 3] = 255
    pixels[removed & ~torso_holes, 3] = 0
    repaired = Image.fromarray(pixels, "RGBA")
    return repaired


POSES = {
    0: {"far": [(101, 105), (93, 112), (93, 124), (87, 128)], "near": [(137, 105), (145, 114), (143, 126), (149, 131)], "far_dir": 145, "near_dir": 18, "energy": 0.05},
    4: {"far": [(101, 105), (95, 113), (105, 120), (111, 121)], "near": [(137, 105), (145, 112), (138, 120), (132, 120)], "far_dir": 4, "near_dir": 180, "energy": 0.42},
    8: {"far": [(101, 105), (103, 113), (114, 117), (120, 116)], "near": [(137, 105), (141, 113), (131, 118), (124, 117)], "far_dir": 0, "near_dir": 180, "energy": 0.95},
    11: {"far": [(101, 105), (83, 109), (71, 108), (61, 102)], "near": [(137, 105), (131, 111), (121, 108), (116, 105)], "far_dir": -153, "near_dir": -150, "energy": 1.2},
    14: {"far": [(101, 105), (83, 117), (69, 125), (62, 130)], "near": [(137, 105), (144, 111), (151, 108), (157, 103)], "far_dir": -146, "near_dir": -25, "energy": 0.72},
    18: {"far": [(101, 105), (88, 116), (86, 130), (91, 135)], "near": [(137, 105), (147, 115), (152, 126), (157, 131)], "far_dir": 5, "near_dir": 35, "energy": 0.32},
    22: {"far": [(101, 105), (93, 115), (94, 127), (99, 132)], "near": [(137, 105), (145, 115), (145, 129), (151, 134)], "far_dir": 20, "near_dir": 20, "energy": 0.1},
    24: {"far": [(101, 105), (93, 112), (93, 124), (87, 128)], "near": [(137, 105), (145, 114), (143, 126), (149, 131)], "far_dir": 145, "near_dir": 18, "energy": 0.05},
}


def _catmull(points, steps=5):
    """Amostra caminho Catmull-Rom de pontos x/y inteiros, com `steps` amostras por segmento.
    `points` é sequência de coordenadas em px e `steps` é contagem inteira positiva por trecho.
    Retorna coordenadas float novas; não altera nem retém a sequência de entrada.
    """
    source = np.asarray(points, dtype=float)
    extended = np.vstack([source[0], source, source[-1]])
    sampled = []
    # Cada trecho do braço recebe amostras suficientes para curvas suaves no grid nativo, com término previsível.
    for index in range(1, len(extended) - 2):
        p0, p1, p2, p3 = extended[index - 1:index + 3]
        # Distribui exatamente `steps` amostras no trecho; a última ponta entra uma vez ao final.
        for step in range(steps):
            t = step / steps
            t2, t3 = t * t, t * t * t
            sampled.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    sampled.append(source[-1])
    return np.asarray(sampled)


def _ribbon_polygon(points, widths):
    """Monta contorno de fita anatômica para `points` x/y e larguras de junta em px.
    `points` e `widths` são entradas alinhadas: centros x/y em px e larguras positivas em px.
    Retorna polígono inteiro fechado mais a linha central amostrada; as listas não são mutadas.
    """
    source = np.asarray(points, dtype=float)
    centerline = _catmull(source, 5)
    source_t = np.linspace(0, 1, len(source))
    sample_t = np.linspace(0, 1, len(centerline))
    radii = np.interp(sample_t, source_t, np.asarray(widths, dtype=float)) / 2
    left, right = [], []
    # A normal acompanha a curva e cria largura gradual até o punho sem segmentos retangulares rígidos.
    for index, point in enumerate(centerline):
        tangent = centerline[min(index + 1, len(centerline) - 1)] - centerline[max(index - 1, 0)]
        tangent /= max(np.linalg.norm(tangent), 0.001)
        normal = np.array([-tangent[1], tangent[0]])
        left.append(point + normal * radii[index])
        right.append(point - normal * radii[index])
    return [tuple(np.rint(point).astype(int)) for point in left + right[::-1]], centerline


def _offset_path(centerline, amount):
    """Desloca a linha central `centerline` em `amount` px pela normal local.
    `centerline` é sequência x/y de entrada; `amount` é escalar em px, positivo para um lado e negativo para o outro.
    Retorna pontos inteiros novos e não conserva estado entre quadros.
    """
    shifted = []
    # Calcula normais locais inclusive nas pontas para que cada faixa acompanhe a mesma curva.
    for index, point in enumerate(centerline):
        tangent = centerline[min(index + 1, len(centerline) - 1)] - centerline[max(index - 1, 0)]
        tangent /= max(np.linalg.norm(tangent), 0.001)
        shifted.append(tuple(np.rint(point + np.array([-tangent[1], tangent[0]]) * amount).astype(int)))
    return shifted


def _draw_arm(draw, joints, hand_angle, phase):
    """Pinta braço articulado em `draw` com três juntas `joints` x/y e uma palma ligada ao punho.
    `draw` é tela RGBA 240² de saída mantida pelo chamador; `joints` tem ombro/cotovelo/punho em px.
    `hand_angle` é direção em graus e `phase` é fase em radianos; nenhuma entrada geométrica é alterada.
    A função não grava arquivos; falhas de desenho propagam ao compositor.
    """
    arm_points = np.asarray(joints[:3], dtype=float)
    outline, centerline = _ribbon_polygon(arm_points, [13.0, 10.5, 8.0])
    inner, _ = _ribbon_polygon(arm_points, [9.0, 7.4, 5.5])
    draw.polygon(outline, fill=SKIN["outline"])
    draw.polygon(inner, fill=SKIN["base"])
    # A sombra ocupa a face inferior; a linha quente oposta mantém volume sem transformar o membro em tubo plano.
    draw.line(_offset_path(centerline, 1.45), fill=SKIN["shadow"], width=2)
    draw.line(_offset_path(centerline, -1.85), fill=SKIN["light"], width=1)
    elbow = tuple(np.rint(arm_points[1]).astype(int))
    draw.point((elbow[0] - 1, elbow[1]), fill=SKIN["mid"])
    _draw_hand(draw, joints[2], joints[3], hand_angle, phase)
    # O bracelete cobre a emenda entre a mão e o antebraço.
    _draw_bracer(draw, arm_points[2], arm_points[2] - arm_points[1])


def _draw_bracer(draw, wrist, direction):
    """Desenha bracelete dourado centrado em `wrist` px e orientado pelo vetor proximal `direction`.
    `draw` é tela RGBA 240² mutável; `wrist` é centro x/y em px; `direction` é vetor x/y não nulo vindo do cotovelo.
    Não retém referências nem grava arquivo; a borda escura e um pixel verde conectam a paleta do personagem.
    """
    center = np.asarray(wrist, dtype=float)
    tangent = np.asarray(direction, dtype=float)
    tangent /= max(np.linalg.norm(tangent), 0.001)
    normal = np.array([-tangent[1], tangent[0]])
    corners = [center + tangent * t + normal * n for t, n in ((-2, -4), (2, -4), (2, 4), (-2, 4))]
    points = [tuple(np.rint(point).astype(int)) for point in corners]
    draw.polygon([(x + int(round(normal[0])), y + int(round(normal[1]))) for x, y in points], fill=GOLD["outline"])
    draw.polygon(points, fill=GOLD["base"], outline=GOLD["shadow"])
    highlight = tuple(np.rint(center - tangent * 1 + normal * 2).astype(int))
    draw.point(highlight, fill=GOLD["light"])
    draw.point(tuple(np.rint(center).astype(int)), fill="#00B894")


def _draw_hand(draw, wrist, palm, angle_degrees, phase):
    """Desenha palma e dedos ligados entre `wrist` e `palm`, orientados pelo ângulo em graus.
    `draw` é tela RGBA 240² de saída; `wrist`/`palm` são posições x/y em px e `angle_degrees` aponta os dedos.
    `phase` em radianos modula um pixel de luz; as entradas são apenas lidas e nenhuma saída sobrevive além da tela.
    A máscara fundida mantém os dedos conectados ao punho, sem linhas soltas.
    """
    wrist = np.asarray(wrist, dtype=float)
    palm = np.asarray(palm, dtype=float)
    direction = np.array([math.cos(math.radians(angle_degrees)), math.sin(math.radians(angle_degrees))])
    normal = np.array([-direction[1], direction[0]])
    center = palm
    hand_mask = Image.new("L", (240, 240), 0)
    mask_draw = ImageDraw.Draw(hand_mask)
    # Palma, punho e quatro dedos se fundem em uma única silhueta; nenhum dedo vira fio separado.
    mask_draw.ellipse((round(center[0] - 4), round(center[1] - 3), round(center[0] + 4), round(center[1] + 3)), fill=255)
    mask_draw.line([tuple(np.rint(wrist).astype(int)), tuple(np.rint(center - direction * 2).astype(int))], fill=255, width=5)
    for index, spread in enumerate((-0.56, -0.18, 0.2, 0.56)):
        ray = direction * math.cos(spread) + normal * math.sin(spread)
        offset = (index - 1.5) * 1.55
        start = center + direction * 2 + normal * offset * 0.55
        tip = start + ray * (6.0 if index in (1, 2) else 4.6)
        mask_draw.line([tuple(np.rint(start).astype(int)), tuple(np.rint(tip).astype(int))], fill=255, width=3)
        mask_draw.ellipse((round(tip[0] - 1), round(tip[1] - 1), round(tip[0] + 1), round(tip[1] + 1)), fill=255)
    thumb_start = center - direction * 1 + normal * 2
    thumb_tip = center + direction * 1 + normal * 6
    mask_draw.line([tuple(np.rint(thumb_start).astype(int)), tuple(np.rint(thumb_tip).astype(int))], fill=255, width=3)
    mask_draw.ellipse((round(thumb_tip[0] - 1), round(thumb_tip[1] - 1), round(thumb_tip[0] + 1), round(thumb_tip[1] + 1)), fill=255)
    outline = hand_mask.filter(ImageFilter.MaxFilter(5))
    draw.bitmap((0, 0), outline, fill=SKIN["outline"])
    draw.bitmap((0, 0), hand_mask, fill=SKIN["base"])
    # Dois planos de luz e uma dobra resolvem o volume sem linhas de contorno atravessando a mão.
    knuckle = tuple(np.rint(center + direction * 1 + normal * 1).astype(int))
    draw.point(knuckle, fill=SKIN["light"] if math.sin(phase) > -0.1 else SKIN["mid"])
    crease_start = tuple(np.rint(center - direction * 1 - normal * 1).astype(int))
    crease_end = tuple(np.rint(center + direction * 1 - normal * 1).astype(int))
    draw.line([crease_start, crease_end], fill=SKIN["shadow"], width=1)
    # Dois recortes curtos separam dedos na silhueta sem abrir frestas em todo o comprimento da mão.
    for offset in (-1.0, 1.0):
        groove_start = center + direction * 4 + normal * offset
        groove_end = center + direction * 6 + normal * (offset * 1.4)
        draw.line([tuple(np.rint(groove_start).astype(int)), tuple(np.rint(groove_end).astype(int))], fill=SKIN["shadow"], width=1)


def _pose(frame):
    """Interpola `frame` 0..23 entre poses-chave de braço; quadro virtual 24 fecha no 0.
    `frame` é índice inteiro entre 0 e 24; 24 é aceito somente para conferir o fechamento.
    Retorna novos esqueletos x/y em px, direção em graus, energia 0..1.2 e fase em radianos; `POSES` fica imutável.
    """
    keys = sorted(POSES)
    value = frame if frame < 24 else 24
    # Localiza o único intervalo fechado que contém o índice; a lista finita termina na chave virtual 24.
    index = next(i for i in range(len(keys) - 1) if keys[i] <= value <= keys[i + 1])
    start, end = keys[index], keys[index + 1]
    progress = (value - start) / (end - start)
    progress = progress * progress * (3 - 2 * progress)
    first, second = POSES[start], POSES[end]
    result = {}
    # Interpola todas as juntas na mesma curva temporal, mantendo ombros ancorados no tronco.
    for side in ("far", "near"):
        result[side] = (np.asarray(first[side], dtype=float) * (1 - progress) + np.asarray(second[side], dtype=float) * progress).tolist()
    # Escolhe o arco angular mais curto para que o punho não gire ao cruzar 180 graus.
    result["far_dir"] = first["far_dir"] + ((second["far_dir"] - first["far_dir"] + 180) % 360 - 180) * progress
    result["near_dir"] = first["near_dir"] + ((second["near_dir"] - first["near_dir"] + 180) % 360 - 180) * progress
    result["energy"] = first["energy"] * (1 - progress) + second["energy"] * progress
    result["phase"] = 2 * math.pi * frame / 24
    return result


def _render_character(frame, base):
    """Compõe `base` RGBA 240² com os dois braços da pose em `frame`; retorna sprite com alfa binário.
    A camada distante vem antes da próxima, e o rosto/cabelo nunca é redesenhado.
    """
    pose = _pose(frame)
    character = base.copy()
    draw = ImageDraw.Draw(character)
    # A mão distante fica atrás do peito; a mão próxima passa por cima para dar profundidade ao gesto.
    _draw_arm(draw, pose["far"], pose["far_dir"], pose["phase"])
    _draw_arm(draw, pose["near"], pose["near_dir"], pose["phase"])
    alpha = character.getchannel("A").point(lambda value: 255 if value >= 128 else 0)
    character.putalpha(alpha)
    return character, pose


def _diamond(draw, center, rx, ry, color, outline=None):
    """Desenha cristal facetado centrado em `center` x/y, raios `rx`/`ry` px e cores RGBA.
    `draw` é contexto mutável da cena 640×360; `center` é posição x/y, `rx`/`ry` são raios inteiros positivos em px.
    `color` é RGBA de 8 bits e `outline` é RGBA opcional; não retorna imagem nem altera outras camadas.
    """
    x, y = center
    draw.polygon([(x, y - ry), (x + rx, y), (x, y + ry), (x - rx, y)], fill=color, outline=outline)


def _draw_ribbon(draw, path, widths, color):
    """Desenha fita curva cônica por `path` x/y, larguras `widths` em px e preenchimento RGBA `color`.
    `draw` é contexto de saída 640×360; `path` contém pontos x/y em px e `widths` possui uma largura positiva por ponto.
    `color` é RGBA de 8 bits. Retorna o contorno inteiro amostrado para faixas internas; entradas ficam intactas.
    """
    polygon, _ = _ribbon_polygon(path, widths)
    draw.polygon(polygon, fill=color)
    return polygon


def _spell_layers(frame, pose, hands):
    """Recebe quadro 0..23, pose articulada e duas mãos em coordenadas da cena; retorna magia em duas camadas RGBA.
    `frame` é índice inteiro 0..23; `pose` contém energia/fase; `hands` contém dois pares x/y em px no canvas 640×360.
    Retorna fundo de brilho e frente de cristais em 640×360; entradas são somente leitura e não há acesso à GPU/rede.
    """
    rear = Image.new("RGBA", (640, 360), (0, 0, 0, 0))
    front = Image.new("RGBA", rear.size, (0, 0, 0, 0))
    back = ImageDraw.Draw(rear)
    over = ImageDraw.Draw(front)
    energy = float(pose["energy"])
    phase = float(pose["phase"])
    midpoint = ((hands[0][0] + hands[1][0]) // 2, (hands[0][1] + hands[1][1]) // 2)
    active = max(0.0, min(1.0, (energy - 0.08) / 1.08))
    if active > 0:
        # Quatro cantos de luz deixam o centro respirar; não há placa opaca atrás da joia.
        scale = 10 + round(13 * active + 2 * math.sin(phase * 2))
        # Quatro marcas quebradas sugerem um sigilo técnico sem fechar órbita nem cruzar o rosto.
        for index, angle in enumerate((-42, 42, 138, 222)):
            radians = math.radians(angle + 9 * math.sin(phase + index))
            anchor = (midpoint[0] + round(math.cos(radians) * (scale + 27)), midpoint[1] + round(math.sin(radians) * (scale + 30)))
            color = (0, 184, 148, 185)
            if index % 2 == 0:
                back.line([(anchor[0] - 5, anchor[1]), (anchor[0], anchor[1] - 6), (anchor[0] + 5, anchor[1])], fill=color, width=2)
            else:
                _diamond(back, anchor, 3, 6, (54, 231, 162, 210))
    if 3 <= frame <= 9:
        pulse = 7 + round(5 * (0.5 + 0.5 * math.sin(phase * 3)))
        _diamond(over, midpoint, pulse + 9, pulse + 12, (0, 184, 148, 255), outline="#063B3A")
        _diamond(over, midpoint, pulse + 4, pulse + 6, (54, 231, 162, 255))
        _diamond(over, (midpoint[0] - 1, midpoint[1] - 1), max(3, pulse // 2), max(3, pulse // 2), (163, 255, 122, 255))
        _diamond(over, (midpoint[0] - 1, midpoint[1] - 1), max(2, pulse // 4), max(2, pulse // 4), (228, 255, 231, 255))
        sway = round(3 * math.sin(phase * 2))
        # Duas línguas curtas se enrolam nas laterais da pedra; a assimetria evita uma chama em formato de emblema.
        for side in (-1, 1):
            flame_path = [(midpoint[0] + side * 9, midpoint[1] + 15),
                          (midpoint[0] + side * (18 + sway), midpoint[1] + 5),
                          (midpoint[0] + side * (12 - sway), midpoint[1] - 8),
                          (midpoint[0] + side * 9, midpoint[1] - 22)]
            width = 4 + round(active * 4)
            _draw_ribbon(over, flame_path, [1, width + 3, width, 1], (0, 127, 115, 210))
            _draw_ribbon(over, flame_path, [1, width, max(2, width - 2), 1], (54, 231, 162, 245))
            _draw_ribbon(over, flame_path, [1, max(1, width // 2), 1, 0], (163, 255, 122, 255))
        # Cinco fragmentos maiores percorrem órbitas elípticas alternadas e formam uma coroa assimétrica.
        for shard in range(5):
            angle = phase * 1.25 + shard * (2 * math.pi / 5)
            radius_x, radius_y = 26 + 3 * (shard % 2), 22 + 2 * (shard % 3)
            point = (midpoint[0] + round(math.cos(angle) * radius_x), midpoint[1] + round(math.sin(angle) * radius_y))
            _diamond(over, point, 3 if shard % 2 else 4, 6 if shard % 2 else 8, EMERALD[3] + "FF")
    if 9 <= frame <= 17:
        amount = max(0.08, min(1.0, (frame - 9) / 5))
        origin = hands[0]
        tip = (origin[0] - round(128 * amount), origin[1] - round(29 * amount))
        bend = -round(15 * math.sin(math.pi * amount))
        path = [tip, (origin[0] - round(78 * amount), origin[1] + bend), (origin[0] - round(34 * amount), origin[1] + 7), (origin[0] + 9, origin[1] + 2)]
        # A lâmina tem três silhuetas cônicas com gradiente de valor; o corte branco só ocupa o eixo central.
        _draw_ribbon(back, path, [1, 18, 25, 8], (0, 127, 115, 92))
        _draw_ribbon(back, path, [1, 13, 18, 5], (0, 184, 148, 205))
        _draw_ribbon(back, path, [1, 7, 9, 3], (163, 255, 122, 245))
        _draw_ribbon(over, path, [0, 2, 3, 1], (228, 255, 231, 255))
        _diamond(over, tip, 9, 12, (0, 184, 148, 255), outline="#063B3A")
        _diamond(over, (tip[0] - 2, tip[1] - 1), 4, 7, (228, 255, 231, 255))
        # Quatro pontas curtas explodem no início do disparo e recolhem até o segundo quadro da lâmina.
        if frame <= 11:
            flare = 6 + (11 - frame) * 2
            over.line([(origin[0] - flare, origin[1]), (origin[0] - 2, origin[1]), (origin[0], origin[1] - flare)], fill=(228, 255, 231, 255), width=2)
            over.line([(origin[0] + flare, origin[1] + 1), (origin[0] + 2, origin[1] + 1), (origin[0], origin[1] + flare)], fill=(163, 255, 122, 255), width=2)
        # Fragmentos em losango deixam rastros em sequência e evaporam ao concluir o disparo.
        for shard in range(4):
            t = 0.22 + shard * 0.19
            x = round(origin[0] - 128 * amount * t)
            y = round(origin[1] - 29 * amount * t + bend * (1 - t))
            _diamond(over, (x, y), 3 + shard % 2, 5 + shard % 2, (54, 231, 162, 245 - shard * 35))
        # Um arco curto, com abertura visível, acompanha a mão e dá leitura de varredura ao gesto.
        arc_path = [(origin[0] + 8, origin[1] + 13), (origin[0] - 12, origin[1] + 28), (origin[0] - 34, origin[1] + 23), (origin[0] - 47, origin[1] + 7)]
        _draw_ribbon(back, arc_path, [1, 13 * amount, 10 * amount, 1], (0, 127, 115, 125))
        _draw_ribbon(over, arc_path, [1, 4 * amount, 3 * amount, 1], (163, 255, 122, 240))
    if 16 <= frame <= 21:
        fade = max(0.0, 1.0 - (frame - 16) / 6)
        anchor = hands[0]
        # Seis lascas pequenas se afastam do punho durante a recuperação; o alpha cai até o fim do ato.
        for particle in range(6):
            angle = phase * 1.3 + particle * (2 * math.pi / 6)
            radius_x = 7 + (frame - 16) * (2 + particle % 2)
            radius_y = 5 + (frame - 16) * (1 + particle % 3)
            point = (anchor[0] + round(math.cos(angle) * radius_x), anchor[1] + round(math.sin(angle) * radius_y))
            alpha = round(255 * fade)
            _diamond(over, point, 2 + particle % 2, 3 + particle % 2, (54, 231, 162, alpha))
    # Contato dos dedos tem brilho local; partículas só surgem no ápice e não atravessam o rosto.
    if active > 0.3:
        for index, (x, y) in enumerate(hands):
            radius = 3 + int(active * 2)
            over.line([(x - radius - 3, y), (x - radius, y), (x - radius, y - 3)], fill=(163, 255, 122, 230), width=2)
            over.line([(x + radius + 3, y), (x + radius, y), (x + radius, y + 3)], fill=(228, 255, 231, 240), width=2)
            _diamond(over, (x + (2 if index else -2), y - 2), 3, 4, (228, 255, 231, 255))
    return rear, front, midpoint


def _scene(background, character, frame, pose):
    """Compõe cena RGB 640×360 de `background` com personagem articulado e VFX no quadro informado.
    `background` é RGB 640×360, `character` é RGBA 240×240, `frame` é índice 0..23 e `pose` é saída de `_pose`.
    Retorna cena RGB 640×360, camada do personagem, mãos e centro da magia em px; fontes permanecem intactas.
    """
    character_scene = Image.new("RGBA", (640, 360), (0, 0, 0, 0))
    character_scene.alpha_composite(character, ORIGIN)
    hands = [(ORIGIN[0] + round(point[3][0]), ORIGIN[1] + round(point[3][1])) for point in (pose["far"], pose["near"])]
    rear, front, midpoint = _spell_layers(frame, pose, hands)
    stage = background.convert("RGBA")
    stage.alpha_composite(rear)
    stage.alpha_composite(character_scene)
    stage.alpha_composite(front)
    return stage.convert("RGB"), character_scene, hands, midpoint


def build():
    """Gera corpos, cenas, folhas de poses, GIFs e evidência sem ComfyUI/rede/GPU.
    Sem parâmetros; mantém referência original intacta e escreve apenas em previews/target, nunca no bundle.
    Falhas de leitura, escrita ou invariantes interrompem a geração e propagam a exceção.
    """
    OUT.mkdir(parents=True, exist_ok=True)
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    source_bytes = SOURCE.read_bytes()
    source = Image.open(SOURCE).convert("RGBA").resize((240, 240), Image.Resampling.NEAREST)
    source.putalpha(source.getchannel("A").point(lambda value: 255 if value >= 128 else 0))
    removed = _arm_removal_mask(source)
    base = _repair_underarm(source, removed)
    base.save(OUT / "curupira-base-manto-240.png")
    background = Image.open(BACKGROUND).convert("RGB").resize((640, 360), Image.Resampling.BOX)
    body_frames, scene_frames, poses, hands_by_frame = [], [], [], []
    body_sheet = Image.new("RGBA", (240, 240 * 24), (0, 0, 0, 0))
    # O ciclo percorre 24 quadros discretos; a chave virtual 24 deve recompor exatamente o quadro 0.
    for frame in range(24):
        character, pose = _render_character(frame, base)
        scene, _, hands, _ = _scene(background, character, frame, pose)
        body_frames.append(character)
        scene_frames.append(scene)
        poses.append(pose)
        hands_by_frame.append(hands)
        body_sheet.alpha_composite(character, (0, frame * 240))
        if frame in (0, 8, 11, 18):
            character.save(OUT / f"corpo-quadro-{frame:02d}-240.png")
    assert np.array_equal(np.asarray(_render_character(0, base)[0]), np.asarray(_render_character(24, base)[0]))
    durations = [140] * 4 + [90] * 4 + [70] * 4 + [90] * 4 + [120] * 4 + [150] * 4
    body_sheet.save(OUT / "curupira-corpo-sheet-24q.png")
    body_report = animation.save_gif([frame.convert("RGB").resize((480, 480), Image.Resampling.NEAREST) for frame in body_frames], OUT / "curupira-conjuracao-corpo.gif", durations)
    scene_report = animation.save_gif(scene_frames, OUT / "curupira-conjuracao-cena.gif", durations)
    scene_frames[0].save(OUT / "curupira-cena-640x360.png")
    scene_frames[0].resize((2560, 1440), Image.Resampling.NEAREST).save(OUT / "curupira-cena-qhd.png")
    bodies = Image.new("RGBA", (240 * 4, 240), "#0B0E11")
    scenes = Image.new("RGB", (1280, 720), "#0B0E11")
    labels = ImageDraw.Draw(scenes)
    font = ImageFont.truetype("C:/Windows/Fonts/consola.ttf", 14)
    # Quatro atos mostram repouso, carga, disparo e dissipação lado a lado na escala de produção.
    for index, frame in enumerate((0, 8, 11, 18)):
        cell = body_frames[frame].convert("RGBA").resize((240, 240), Image.Resampling.NEAREST)
        bodies.alpha_composite(cell, (index * 240, 0))
        scenes.paste(scene_frames[frame], ((index % 2) * 640, (index // 2) * 360))
        labels.text(((index % 2) * 640 + 16, (index // 2) * 360 + 334), ("REPOUSO", "CARGA", "DISPARO", "DISSIPAÇÃO")[index], font=font, fill="#D4AF37")
    bodies.save(OUT / "curupira-poses-chave.png")
    scenes.save(OUT / "curupira-cena-quatro-atos.png")
    # Exporta um close-up animado do núcleo para revisar leitura, paleta e timing do VFX separadamente.
    closeups = []
    for frame, pose in enumerate(poses):
        hands = hands_by_frame[frame]
        close = Image.new("RGBA", (160, 160), "#0B0E11")
        rear, front, midpoint = _spell_layers(frame, pose, hands)
        crop = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
        crop.alpha_composite(rear.crop((midpoint[0] - 80, midpoint[1] - 80, midpoint[0] + 80, midpoint[1] + 80)))
        crop.alpha_composite(front.crop((midpoint[0] - 80, midpoint[1] - 80, midpoint[0] + 80, midpoint[1] + 80)))
        close.alpha_composite(crop)
        closeups.append(close.convert("RGB").resize((480, 480), Image.Resampling.NEAREST))
    vfx_report = animation.save_gif(closeups, OUT / "sigilo-facetado-closeup.gif", durations)
    # Reabre as imagens publicadas para validar o PNG final, não só os buffers em memória.
    with Image.open(OUT / "curupira-cena-qhd.png") as saved_qhd:
        qhd_pixels = np.asarray(saved_qhd.convert("RGB"))
        assert saved_qhd.size == (2560, 1440)
    with Image.open(OUT / "curupira-cena-640x360.png") as saved_scene:
        scene_pixels = np.asarray(saved_scene.convert("RGB"))
        assert saved_scene.size == (640, 360)
    with Image.open(OUT / "curupira-corpo-sheet-24q.png") as saved_sheet:
        sheet_alpha = np.asarray(saved_sheet.convert("RGBA"))[:, :, 3]
        assert saved_sheet.size == (240, 5760)
    assert np.array_equal(qhd_pixels, np.repeat(np.repeat(scene_pixels, 4, axis=0), 4, axis=1))
    assert np.all(np.isin(np.unique(sheet_alpha), [0, 255]))
    assert SOURCE.read_bytes() == source_bytes, "A referência aprovada foi alterada durante a geração"
    assert np.all(np.isin(np.unique(np.asarray(base.getchannel("A"))), [0, 255]))
    assert np.all(np.isin(np.unique(np.asarray(body_frames[11].getchannel("A"))), [0, 255]))
    assert body_report["frames"] == scene_report["frames"] == vfx_report["frames"] == 24
    assert scene_report["unique_frames"] >= 16, "Animação da cena sem movimento suficiente"
    assert vfx_report["unique_frames"] >= 20, "VFX com variação de quadros insuficiente"
    assert np.all(np.isin(np.unique(np.asarray(body_sheet)[:, :, 3]), [0, 255]))
    assert np.array_equal(np.asarray(scene_frames[0].resize((2560, 1440), Image.Resampling.NEAREST)), np.repeat(np.repeat(np.asarray(scene_frames[0]), 4, axis=0), 4, axis=1))
    metrics = {
        "source_sha256": hashlib.sha256(source_bytes).hexdigest(),
        "source_unchanged": True,
        "frames": 24,
        "keyframes": [0, 8, 11, 18],
        "body_gif": body_report,
        "scene_gif": scene_report,
        "vfx_gif": vfx_report,
        "alpha_binary": True,
        "qhd_exact_nearest_4x": True,
        "hands_by_keyframe": {str(frame): hands_by_frame[frame] for frame in (0, 8, 11, 18)},
    }
    (EVIDENCE / "build.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(json.dumps(metrics, ensure_ascii=False))


if __name__ == "__main__":
    build()
