"""Compõe o círculo de invocação e a soltura da Chama Ancestral na v12."""

import math

from PIL import Image, ImageDraw

from curupira_chama_ancestral import IMPACT, RAMP, flame_mass, forest_blast


def summoning_circle(size, frame):
    """Retorna RGBA de size px com o círculo no plano do chão.
    frame é o índice 0 a 23. A camada deve ser composta atrás do personagem.
    """
    layer = Image.new("RGBA",size)
    if not 1 <= frame <= 20:
        return layer
    rise = min(1.0,(frame+1)/7)
    fade = min(1.0,(21-frame)/8)
    power = rise*fade
    cx,cy = 328,329
    rx,ry = round(95*rise),round(19*rise)
    draw = ImageDraw.Draw(layer)
    draw.ellipse((cx-rx-4,cy-ry-2,cx+rx+4,cy+ry+2),fill=(9,84,56,round(100*power)))
    draw.ellipse((cx-rx+3,cy-ry+2,cx+rx-3,cy+ry-2),fill=(3,28,29,round(171*power)))
    # Duas elipses abrem em direções opostas até o círculo estar completo.
    for ring, (a,b) in enumerate(((rx,ry),(round(rx*.85),max(2,ry-4)))):
        box = (cx-a,cy-b,cx+a,cy+b)
        start = 80+ring*168-frame*10
        sweep = min(360,round(frame*65))
        ink = (129,255,147,round((236-ring*50)*power))
        draw.arc(box,start,start+sweep,fill=ink,width=1+int(ring==0))
        draw.arc(box,start+18,start+min(sweep+18,108),fill=(226,255,176,round(227*power)),width=1)
    if frame >= 4:
        # O centro alterna nervuras e folhas em perspectiva. Os sinais seguem a rotação da borda.
        for index in range(8):
            angle = index*math.tau/8+frame*.075
            ux,uy = math.cos(angle),math.sin(angle)
            x,y = round(cx+rx*.71*ux),round(cy+ry*.71*uy)
            base = (round(cx+rx*.18*ux),round(cy+ry*.18*uy))
            spine = (63,229,149,round(128*power))
            draw.line((base,(x,y)),fill=spine)
            for side in (-1,1):
                bx = round(x-ux*8+side*uy*6)
                by = round(y-uy*3-side*ux*2)
                draw.line((x,y,bx,by),fill=(195,255,134,round(216*power)))
            if (index+frame)%3:
                lift = ((frame*2+index*5)%16)+3
                draw.line((x,y-lift,x,y-lift-2-index%3),fill=(108,249,170,round(177*power)))
    return layer


def forest_seal(size, frame):
    """Desenha a invocação sob os pés em uma camada RGBA de size pixels.
    O índice frame vai de 0 a 23 e determina a formação, o pulso e a dissipação.
    """
    layer = Image.new("RGBA", size)
    if not 1 <= frame <= 21:
        return layer
    cx, cy = 328, 329
    grow = math.sin(min(1, (frame+1)/8)*math.pi/2)
    fade = min(1, (22-frame)/9)
    power = grow*fade
    rx, ry = round(94*grow), round(19*grow)
    draw = ImageDraw.Draw(layer)
    # Três faixas de luz espalham o brilho pelo terreno, com centro baixo e borda discreta.
    glow = Image.new("RGBA", size)
    ground = ImageDraw.Draw(glow)
    for pad, opacity in ((16,16),(9,27),(3,41)):
        ground.ellipse((cx-rx-pad,cy-ry-pad//3,cx+rx+pad,cy+ry+pad//3),
                       fill=(8,148,93,round(opacity*power)))
    layer.alpha_composite(glow)
    draw.ellipse((cx-rx+5,cy-ry+2,cx+rx-5,cy+ry-2),fill=(3,34,29,round(133*power)))

    # Os seis setores acendem em sequência; pequenas aberturas separam os traços.
    for sector in range(6):
        if frame < sector+2:
            continue
        angle = sector*60+11
        sweep = min(53, 13*(frame-sector-1))
        draw.arc((cx-rx,cy-ry,cx+rx,cy+ry),angle,angle+sweep,
                 fill=(29,193,113,round(239*power)),width=3)
        draw.arc((cx-rx,cy-ry,cx+rx,cy+ry),angle+3,angle+sweep,
                 fill=(184,255,125,round(242*power)))
        inner = (cx-rx+10,cy-ry+4,cx+rx-10,cy+ry-4)
        draw.arc(inner,angle+18,angle+48,fill=(63,223,159,round(182*power)))
        theta = math.radians(angle+26)
        ux, uy = math.cos(theta), math.sin(theta)
        x,y = round(cx+ux*(rx-16)),round(cy+uy*(ry-4))
        # Cada setor tem uma folha voltada para fora e uma nervura que liga a folha ao centro.
        root = (round(cx+ux*rx*.18),round(cy+uy*ry*.18))
        elbow = (round(cx+ux*rx*.47-uy*5),round(cy+uy*ry*.51+ux*2))
        draw.line((root,elbow,(x,y)),fill=(43,228,140,round(159*power)),width=1)
        draw.polygon([(x-uy*7,y+ux*2),(x+ux*8,y+uy*3),(x+uy*7,y-ux*2),(x-ux*4,y-uy*2)],
                     fill=(153,255,133,round(219*power)))
        draw.point((x,y),fill=(238,255,178,round(232*power)))

    if 4 <= frame <= 17:
        # Quatro brotos de energia sobem nas bordas e se desfazem antes de alcançar as mãos.
        for index in range(4):
            t = ((frame-4+index*3)%12)/12
            direction = -1 if index%2==0 else 1
            x = cx+direction*round(rx*(.69+.18*(index//2)))
            base_y = cy+(-5 if index<2 else 9)
            height = round(15+34*t)
            sway = round(6*math.sin(t*math.pi))
            alpha = round(205*power*math.sin(math.pi*t))
            draw.polygon([(x-6,base_y),(x-6,base_y-height//4),(x+direction*5-4,base_y-height//2),
                          (x+direction*sway,base_y-height),(x+direction*5+3,base_y-height//2),
                          (x+5,base_y-3),(x+7,base_y)],fill=(20,162,104,alpha))
            draw.polygon([(x-3,base_y-1),(x+direction*5-1,base_y-height//2),
                          (x+direction*sway,base_y-height+5),
                          (x+direction*5+2,base_y-height//2),(x+3,base_y-1)],
                         fill=(147,255,146,alpha))
    if 12 <= frame <= 19:
        # A descarga se espalha numa onda achatada e deixa brasas curtas no chão.
        age = frame-12
        radius = 57+8*age
        depth = 11+age*2
        alpha = round(231*(1-age/8))
        wave = (cx-radius,cy-depth,cx+radius,cy+depth)
        draw.arc(wave,12,166,fill=(186,255,153,alpha),width=2 if age<3 else 1)
        draw.arc(wave,195,343,fill=(52,245,161,alpha//2))
        for index in range(9):
            angle = .34+index*.31
            x,y = round(cx+math.cos(angle)*radius),round(cy+math.sin(angle)*depth)
            draw.line((x,y,x+(index%3-1)*3,y-1-index%3),fill=(104,254,146,alpha))
    return layer


def palm_release(size, anchor, launch, frame, energy, charge):
    """Retorna camada RGBA, posição da luz e intensidade para uma chama que se solta da palma.
    size é o canvas, anchor a palma atual, launch o ponto de soltura, todos em px.
    frame recebe 0 a 23. energy e charge são a intensidade e a imagem da carga.
    """
    if not 10 <= frame <= 16:
        return forest_blast(size,anchor,launch,frame,energy,charge)
    layer = Image.new("RGBA",size)
    draw = ImageDraw.Draw(layer)
    ax,ay = anchor
    lx,ly = launch
    if frame <= 12:
        grow = frame-10
        x,y = ax-(4+7*grow),ay-4+grow
        # A base ainda toca a palma. O núcleo alonga primeiro, depois o vínculo afina.
        flame_mass(draw,(x,y),13+9*grow,19+8*grow,frame)
        width = 6-2*grow
        draw.polygon([(ax+2,ay),(ax-6,ay-width),(x-5,y-2),(x-8,y+2),(ax-6,ay+width)],
                     fill=RAMP[3])
        draw.line((ax-2,ay,x-6,y),fill=RAMP[5],width=1+int(frame==11))
        # Uma centelha em quatro pontas marca a abertura da mão por dois quadros.
        if frame in (11,12):
            draw.polygon([(ax,ay-10),(ax+2,ay-2),(ax+7,ay),(ax+2,ay+2),
                          (ax,ay+8),(ax-2,ay+2),(ax-7,ay),(ax-2,ay-2)],fill=RAMP[4])
        return layer,(x,y),.87+.13*grow
    t = (frame-12)/5
    x = round(lx-24+(IMPACT[0]-(lx-24))*t)
    y = round(ly-2+(IMPACT[1]-(ly-2))*t**1.4)
    flame_mass(draw,(x,y),38+round(19*math.sin(math.pi*t)),40+round(19*math.sin(math.pi*t)),frame)
    # O arco fica na origem e três filetes ficam para trás da massa durante o voo.
    if frame <= 15:
        age = frame-13
        r = 14+7*age
        tint = (120,255,169,180-age*49)
        draw.arc((lx-44-age*4,ly-r,lx-6,ly+r),57,156,fill=tint,width=2)
        draw.arc((lx-44-age*4,ly-r,lx-6,ly+r),187,288,fill=tint,width=2)
    for i in range(9):
        lag = 22+i*7
        py = y+round(math.sin(i*2.1+frame)*(.19*lag+7)-lag*t*.33)
        px = min(lx+2,x+lag)
        draw.line((px,py,px+max(2,8-i),py-1),fill=RAMP[2+i%3],width=1+(i%4==0))
    return layer,(x,y),1.12
