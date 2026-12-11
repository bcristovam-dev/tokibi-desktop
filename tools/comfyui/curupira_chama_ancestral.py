"""Desenha a chama ancestral do Curupira, da carga ao impacto no chão."""

import math

from PIL import Image, ImageDraw

RAMP = ("#075549", "#00876b", "#00b881", "#35eb9b", "#a3ff7a", "#e8fff0")
IMPACT = (88, 321)


def flame_mass(draw, center, stretch, height, frame):
    """Pinta uma massa de fogo em draw com centro x/y, comprimento e altura em pixels.
    frame é o índice do ciclo e varia o contorno. Modifica apenas o contexto recebido.
    """
    x, y = center
    phase = frame * 1.2
    # As camadas compartilham direção; as mais quentes ficam compactas perto da frente.
    for index, (width, depth, shift) in enumerate(((1,1,0),(.89,.83,-.04),(.71,.67,-.10),
                                                  (.48,.48,-.15),(.31,.30,-.19),(.13,.14,-.21))):
        wave = math.sin(phase+index*.34)
        points = [
            (-.66,0),(-.59,-.21),(-.42,-.36),(-.18,-.48),(.12,-.42),
            (.48,-.42+wave*.11),(.88,-.62+wave*.12),(.63,-.19),(.42,-.11),
            (.95,-.06-wave*.09),(1.15,.02+wave*.10),(.70,.14),(.47,.19),
            (.88,.42-wave*.07),(.47,.35),(.21,.48),(-.17,.44),(-.48,.31),(-.61,.16)
        ]
        draw.polygon([(round(x+stretch*(u*width+shift)),round(y+v*height*depth)) for u,v in points],
                     fill=RAMP[index])


def forest_blast(size, anchor, launch, frame, energy, charge):
    """Retorna camada RGBA, centro de luz e intensidade.
    size é o canvas em px; anchor e launch são a palma e a saída do tiro em px.
    frame é o índice 0 a 23, energy é a carga da pose e charge o cel RGBA da chama.
    """
    layer = Image.new("RGBA", size)
    draw = ImageDraw.Draw(layer)
    light, strength = anchor, 0.0
    if 4 <= frame <= 10:
        x, y = anchor
        h = round(13+46*energy)
        fire = charge.resize((round(h*.86),h), Image.Resampling.NEAREST)
        layer.alpha_composite(fire,(x-fire.width//2,y-round(h*.76)))
        # Fragmentos seguem uma espiral curta em torno da chama, com uma lacuna voltada para o rosto.
        for index in range(5):
            angle = frame*.64+index*1.15
            radius = 9+18*energy
            sx, sy = x+round(radius*math.cos(angle)),y-9+round(radius*.72*math.sin(angle))
            draw.line((sx,sy,sx+2,sy+2),fill=RAMP[2+index%3],width=1+(index==0))
        strength = .35+energy*.77

    if 11 <= frame <= 16:
        t = (frame-11)/6
        x = round(launch[0]+(IMPACT[0]-launch[0])*(1-(1-t)**1.25))
        y = round(launch[1]+(IMPACT[1]-launch[1])*t**1.45)
        if frame <= 13:
            r = (frame-10)*13
            lx,ly = launch
            # O anel incompleto se abre na origem e perde contraste nos três quadros de saída.
            ink = (*bytes.fromhex(RAMP[3][1:]),215-(frame-11)*60)
            box = (lx-17-frame+11,ly-r,lx+8,ly+r)
            draw.arc(box,83,190,fill=ink,width=3)
            draw.arc(box,192,278,fill=ink,width=2)
            draw.line((lx-23,ly,lx+7,ly),fill=RAMP[4],width=2)
        width = 27+round(31*math.sin(math.pi*min(.95,t+.21)))
        height = 34+round(26*math.sin(math.pi*min(.95,t+.2)))
        flame_mass(draw,(x,y),width,height,frame)
        # Faíscas ficam para trás, variando em tamanho para dar profundidade ao rastro.
        for index in range(12):
            lag = 18+index*5
            px = x+lag
            py = y+round(math.sin(index*2.4+frame*.83)*(11+lag*.14))-round(lag*t*.22)
            draw.line((px,py,px+(1+index%5),py-1),fill=RAMP[1+index%4],width=1+(index%4==0))
        light, strength = (x,y), 1.22

    if 17 <= frame <= 23:
        x,y = IMPACT
        age = frame-17
        fade = max(0.0,1-age/7)
        reach = round(14+age*10)
        ink = (*bytes.fromhex(RAMP[3][1:]),round(220*fade))
        draw.arc((x-reach,y-8,x+reach,y+7),5,174,fill=ink,width=2)
        # Cinco línguas sobem em leque e se contraem até virarem brasas no chão.
        for index, (offset, peak) in enumerate(((-40,28),(-22,51),(1,78),(23,58),(43,34))):
            height = round(peak*fade*(.68 if age==0 else 1))
            root = x+offset//3
            tip = x+offset + round(math.sin(age+index)*5)
            span = max(2,round(13*fade))
            drift = tip-root
            outer = (*bytes.fromhex(RAMP[1+int(age<4)][1:]),round(255*min(1,2*fade)))
            draw.polygon([(root-span,y),(root-span-3,y-height//5),
                          (root-span//2+drift//3,y-height//2),
                          (root+drift*2//3-4,y-round(height*.79)),(tip,y-height),
                          (tip+3,y-round(height*.76)),(root+drift//2+7,y-height//3),
                          (root+span,y)],fill=outer)
            if height > 11:
                draw.polygon([(root-span//2,y-2),(tip+3,y-round(height*.77)),
                              (root+span//2,y-3)],fill=RAMP[4 if age<3 else 3])
        # As 16 brasas se soltam do impacto com trajetórias diferentes e pousam durante a dissipação.
        for index in range(16):
            velocity = -12+index*1.8
            dx = round(velocity*(age+1)*.63)
            lift = max(1,round((19+index%5*8)*(math.sin((age+1)*.36)+.13)))
            px,py = x+dx,y-lift
            ember = (*bytes.fromhex(RAMP[2+index%3][1:]),round(250*fade**.8))
            draw.line((px,py,px+max(1,4-age),py+1),fill=ember)
        if age < 2:
            draw.polygon([(x-32,y),(x-7,y-5),(x,y-56+age*13),
                          (x+6,y-6),(x+29,y),(x+5,y+3),(x-8,y+3)],fill=RAMP[5])
        light, strength = IMPACT, 1.55*fade
    return layer, light, strength
