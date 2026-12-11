"""Desenha as mãos e a magia da conjuração do Curupira na grade nativa da cena."""

import math

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import label

# As seis cores vão da borda fria ao ponto mais quente da chama.
FIRE_COLORS = ("#06483f", "#008c69", "#02cb8e", "#46efa2", "#acff91", "#edfff0")
# A palma côncava e a palma aberta compartilham a mesma ordem de pontos.
CUPPED = np.array([
    (-3,-3),(3,-4),(7,-5),(11,-4),(14,-1),(14,2),(12,3),
    (10,1),(8,0),(7,2),(8,5),(6,6),(3,4),(-3,3),
], dtype=float)
OPEN = np.array([
    (-3,-3),(4,-4),(11,-8),(15,-8),(15,-6),(11,-3),(19,-5),
    (20,-3),(14,-1),(20,0),(20,2),(14,3),(9,5),(-3,3),
], dtype=float)


def draw_hand(body, wrist, palm, opening, mirrored=False):
    """Substitui os pixels da mão no cel RGBA body. wrist e palm são pares x/y em pixels.
    opening varia de zero (côncava) a um (aberta). mirrored inverte a orientação do polegar.
    Retorna um novo cel e o centro da palma. Conserva o punho junto ao bracelete.
    """
    delta = palm - wrist
    norm = np.linalg.norm(delta)
    if norm < 3:
        return body, palm
    axis = delta/norm
    normal = np.array((-axis[1],axis[0])) * (-1 if mirrored else 1)
    # A largura do desenho é fixa e a distância disponível limita o alcance dos dedos.
    scale = np.clip(norm/9, .66, .98)
    result = body.copy()
    yy, xx = np.indices((body.height,body.width))
    rx, ry = xx-wrist[0], yy-wrist[1]
    along = rx*axis[0]+ry*axis[1]
    across = rx*normal[0]+ry*normal[1]
    extent = 10 if mirrored else 13
    erase = (along > 1) & (along < norm+13) & (abs(across) < extent)
    pixels = np.array(result)
    pixels[erase] = 0
    result = Image.fromarray(pixels)
    shape = CUPPED + (OPEN-CUPPED)*opening

    def points(local):
        """Converte local, sequência de pares em pixels relativos ao punho, em coordenadas do cel."""
        return [tuple(np.rint(wrist+(u*axis+v*normal)*scale).astype(int)) for u,v in local]

    draw = ImageDraw.Draw(result)
    draw.polygon(points(shape),fill="#e99970",outline="#321f30")
    thumb = 5+3*opening
    draw.polygon(points([(0,2),(4,3),(7,thumb),(9,thumb-1),(8,thumb-4),(6,3),(5,1)]),
                 fill="#de8967",outline="#321f30")
    draw.polygon(points([(0,1),(4,2),(7,1),(10,0),(8,3),(6,4),(2,3),(-1,2)]),fill="#a95252")
    draw.line(points([(2,-2),(5,-2),(8,-2+opening)]),fill="#ffc68b")
    draw.line(points([(6,1),(8,0),(10,-1)]),fill="#b46254")
    # Remove ilhas pequenas perto da ponta da mão, deixadas pela deformação do desenho anterior.
    pixels = np.array(result)
    regions, _ = label(pixels[:,:,3] > 0, structure=np.ones((3,3)))
    counts = np.bincount(regions.ravel())
    loose = (counts[regions] < 22) & (along > 4) & (along < norm+18) & (abs(across) < 17)
    pixels[loose] = 0
    return Image.fromarray(pixels), wrist + axis*7*scale


def spell_layer(size, anchor, launch, index, energy, charge_flame):
    """Monta o VFX em RGBA no canvas size em pixels. anchor é a palma atual e launch a posição do golpe.
    index recebe o quadro 0 a 23. energy controla a chama de carga. charge_flame é o cel RGBA de fogo.
    Retorna a camada para composição sobre a cena e sua posição luminosa em pixels.
    """
    layer = Image.new("RGBA",size)
    draw = ImageDraw.Draw(layer)
    x,y = anchor
    if 4 <= index <= 11:
        height = max(9,round(49*energy))
        flame = charge_flame.resize((max(7,round(height*.78)),height),Image.Resampling.NEAREST)
        layer.alpha_composite(flame,(x-flame.width//2,y-round(height*.84)-2))
        radius = round(4+13*energy)
        # Três faíscas convergem para a carga em elipses com alturas distintas.
        for step in range(3):
            angle = index*.55 + step*math.tau/3
            sx = x+round(radius*math.cos(angle))
            sy = y-8+round(radius*.55*math.sin(angle))
            draw.line((sx,sy,sx+2,sy+1),fill=FIRE_COLORS[step+2])
    if index in (11,12,13):
        x,y = launch
        radius = {11:7,12:14,13:8}[index]
        flash = [(x-radius*2,y),(x-4,y-3),(x,y-radius),(x+3,y-3),
                 (x+radius,y),(x+3,y+2),(x,y+radius),(x-4,y+2)]
        draw.polygon(flash,fill=FIRE_COLORS[2 if index==13 else 4])
        if index == 12:
            draw.polygon([(x-16,y),(x,y-4),(x+7,y),(x,y+3)],fill=FIRE_COLORS[5])
    if 12 <= index <= 16:
        x,y = launch
        spread = 9+4*(index-12)
        opacity = 230-42*(index-12)
        # Dois segmentos abertos desenham a onda de saída no espaço à frente dos dedos.
        ink = (70,239,162,opacity)
        draw.line([(x-7,y-spread),(x-17,y-spread//2),(x-20,y-4)],fill=ink,width=2)
        draw.line([(x-20,y+5),(x-17,y+spread//2),(x-9,y+spread)],fill=ink)
    if 12 <= index <= 22:
        t = (index-12)/10
        x = launch[0]-round(10+147*(1-(1-t)**1.5))
        y = launch[1]-round(36*t+7*math.sin(math.pi*t))
        width = round(19*(1-t)+6)
        tail = round(28+60*t)
        # A cauda se alonga enquanto o núcleo encolhe. As faixas verdes se afunilam em direções diferentes.
        draw.polygon([(x-8,y),(x+8,y-width//2),(x+tail,y+12),(x+20,y+10),(x+4,y+width//2)],
                     fill=(*bytes.fromhex("008c69"),round(200*(1-t))))
        if t < .9:
            draw.polygon([(x-9,y),(x+3,y-width//2),(x+tail//2,y+5),(x+3,y+width//2)],fill=FIRE_COLORS[2])
            draw.polygon([(x-6,y),(x+2,y-width//4),(x+width,y+2),(x+2,y+width//4)],fill=FIRE_COLORS[4])
            draw.line((x-3,y,x+max(2,width//2),y),fill=FIRE_COLORS[5],width=2)
        # Lascas luminosas abrem acima e abaixo da trajetória e perdem contraste ao se afastar.
        for step in range(7):
            px = x+round(12+step*(7+3*t))
            py = y+round((-1 if step%2 else 1)*(6+step*.9)*(1+t))
            alpha = round(235*max(0,1-t*.8-step*.055))
            color = (*bytes.fromhex(FIRE_COLORS[3 if step<3 else 1][1:]),alpha)
            draw.line((px,py,px+max(1,5-step),py+1),fill=color)
    return layer, (x,y)
