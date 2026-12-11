"""Lago Carmesim na grade de 160x107 (tela de Pet da ES3C35P, ampliada 3x).
Pixel art própria, gerada por código (sem arquivos de packs): céu em degradê com tramado de Bayer 4x4,
lua, castelo distante, ruína gótica, ilhota com braseiro, água com reflexo e uma margem de pedra onde a personagem pisa
(pés na linha 84). Três paletas: luar, entardecer e alvorada. Uso: python gen_lago_carmesim_pet.py [pasta_de_saída]."""
import numpy as np, random, math, sys, os
from PIL import Image
W,H=160,107
HZ=38      # horizonte
QUAY=76    # borda de cima do cais de pedra (pés em 84)
BAYER=np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]])/16.0
hx=lambda s:tuple(int(s.lstrip('#')[i:i+2],16) for i in (0,2,4))
PAL={
 'luar':dict(sky=['#06050f','#0b0a1c','#12112e','#1a1840','#24214f','#322d63','#453e78','#5b5390'],
  moon=['#f6f1e6','#d9dcf0','#aeb4d8','#8790bd'],halo='#2a2a5a',far='#07060f',far2='#0e0c1e',win='#ffcf6b',
  water=['#2e2c60','#212852','#1a2444','#131b35','#0c1226'],streak='#2f3f70',streak2='#080c1a',
  refl=['#d9dcf0','#aeb4d8','#8790bd','#453e78'],stone=['#34304f','#25223c','#191729','#100f1b'],
  rock=['#1a1830','#0f0e1d','#07060f'],rim='#34304f',flame=['#ffe59a','#ffb347','#e5654e','#a63a50'],
  star='#e8eaff',mist='#322d63',stars=0),
 'entardecer':dict(sky=['#1b0d26','#2c1236','#44183f','#661f48','#8e2b4d','#bf3f4f','#e5654e','#f59a5c'],
  moon=['#fff0c8','#ffd9a0','#ffb36b','#e8734a'],halo='#8e2b4d',far='#1a0b1f',far2='#2a1230',win='#ffcf6b',
  water=['#4a3558','#33365c','#25375a','#1b2c47','#121f35'],streak='#34507a',streak2='#0e1a2c',
  refl=['#ffd9a0','#ffb36b','#e8734a','#bf3f4f'],stone=['#4a3552','#38283f','#281b30','#1b1222'],
  rock=['#2a1a2d','#1b1020','#0f0713'],rim='#8e2b4d',flame=['#ffe59a','#ffb347','#e5654e','#a63a50'],
  star='#ffe3b5',mist='#8e2b4d',stars=7),
 'alvorada':dict(sky=['#2a3f66','#46618a','#7d86a3','#b39aa8','#d9a9a2','#eab9a0','#f6cf9c','#ffe3b0'],
  moon=['#fffaf0','#fff0cc','#f6cf9c','#e8bf94'],halo='#7d86a3',far='#4a4666',far2='#5b5878',win='#f6cf9c',
  water=['#7b92ad','#5f7b99','#4a6584','#365170','#253d58'],streak='#9bb8cd',streak2='#233a52',
  refl=['#fff0cc','#ffe3b0','#f6cf9c','#c7a3a8'],stone=['#6a6372','#4f4958','#3a3544','#26222f'],
  rock=['#4a4350','#332e3d','#1f1a28'],rim='#c7a3a8',flame=['#ffe59a','#ffb347','#e5654e','#a63a50'],
  star='#fff0cc',mist='#d9a9a2',stars=0)}
MX,MY,MR=118,26,8   # lua

def build(v,seed=11):
    P=PAL[v]; rnd=random.Random(seed); A=np.zeros((H,W,3),np.uint8)
    def put(x,y,c):
        if 0<=x<W and 0<=y<H: A[y,x]=hx(c) if isinstance(c,str) else c
    def rect(x,y,w,h,c):
        for j in range(h):
            for i in range(w): put(x+i,y+j,c)
    def grad(y0,y1,cols):
        n=len(cols)
        for y in range(y0,y1):
            f=(y-y0)/max(1,(y1-y0-1))*(n-1); i=int(f); fr=f-i
            for x in range(W): put(x,y,cols[min(n-1,i+(1 if fr>BAYER[y%4,x%4] else 0))])
    grad(0,HZ,P['sky'])
    for _ in range(P['stars']): put(rnd.randrange(W),rnd.randrange(2,HZ-10),P['star'])
    # halo e lua
    for y in range(MY-20,MY+20):
        for x in range(MX-20,MX+20):
            d=math.hypot(x-MX,y-MY)
            if MR<d<20 and (1-(d-MR)/(20-MR))*.55>BAYER[y%4,x%4] and y<HZ: put(x,y,P['halo'])
    for y in range(MY-MR,MY+MR+1):
        for x in range(MX-MR,MX+MR+1):
            d=math.hypot(x-MX,y-MY)
            if d<=MR and y<HZ+2:
                t=d/MR; put(x,y,P['moon'][0 if t<.35 else 1 if t<.7 else 2 if t<.9 else 3])
    for (cx,cy,r) in [(-3,-2,2),(2,2,2),(-1,4,1)]:
        for y in range(-r,r+1):
            for x in range(-r,r+1):
                if x*x+y*y<=r*r and BAYER[(MY+cy+y)%4,(MX+cx+x)%4]<.6: put(MX+cx+x,MY+cy+y,P['moon'][2])
    # cordilheira e castelo distante
    for x in range(W):
        top=int(HZ-2-2*math.sin(x/9.0)-1.5*math.sin(x/3.4+1)-math.sin(x/1.7))
        for y in range(top,HZ+1): put(x,y,P['far2'])
    for (x,w,h,k) in [(40,4,9,'s'),(46,3,13,'s'),(50,5,6,'f'),(57,4,15,'s'),(63,3,10,'s'),(67,5,6,'f'),(74,4,11,'s'),(80,3,7,'s')]:
        top=HZ-h; rect(x,top,w,h+2,P['far'])
        if k=='s':
            for r in range(w//2+2):
                for i in range(-(w//2+1-r),w//2+2-r): put(x+w//2+i,top-1-r,P['far'])
        else:
            for i in range(0,w,2): put(x+i,top-1,P['far'])
        for wy in range(top+3,HZ-1,4):
            for wx in range(x+1,x+w-1,2):
                if rnd.random()<.5: put(wx,wy,P['win'])
    for y in range(HZ-3,HZ+2):
        for x in range(W):
            if (1-abs(y-(HZ-1))/3)*.45>BAYER[y%4,x%4]: put(x,y,P['mist'])
    # água
    grad(HZ+1,QUAY,P['water'])
    for _ in range(70):
        y=rnd.randrange(HZ+2,QUAY); d=(y-HZ)/(QUAY-HZ); ln=int(2+d*6*rnd.random()); x=rnd.randrange(-3,W)
        c=P['streak'] if rnd.random()<.6 else P['streak2']
        for i in range(ln): put(x+i,y,c)
    for y in range(HZ+2,QUAY-2):
        d=(y-HZ)/(QUAY-HZ); half=int(3+d*14)
        if rnd.random()<.45:
            ln=rnd.randint(2,2+int(half*.7)); x0=MX+rnd.randint(-half,half)-ln//2; k=min(3,int(d*4.5)+(1 if rnd.random()<.3 else 0))
            for i in range(ln): put(x0+i,y,P['refl'][k])
    rk=P['rock']; st=P['stone']; rim=P['rim']
    # promontório esquerdo com ruína gótica
    for y in range(HZ-2,QUAY):
        edge=int(7+4*math.sin(y/5.0)+max(0,y-60)*.5)
        for x in range(0,edge): put(x,y,rim if x>edge-2 else rk[0] if x>edge-4 else rk[1] if x>edge-8 else rk[2])
    cx,base=10,HZ+10; top=base-24
    for y in range(top,base):
        half=int(8*math.sqrt(max(0.0,1-((base-14-y)/8.0)**2))) if y<base-14 else 8
        ih=max(0,half-3) if y>top+3 else -1
        for x in range(cx-half,cx+half+1):
            if ih>=0 and abs(x-cx)<=ih: put(x,y,P['far2'])
            else:
                c=st[0] if abs(x-cx)==half or (x+y//3)%5==0 else st[1]
                put(x,y,st[2] if (y//3+x//2)%5==0 and c!=st[0] else c)
    for y in range(base-12,base):
        for x in range(cx-5,cx+6):
            if (1-(base-y)/12)*.9>BAYER[y%4,x%4]: put(x,y,P['flame'][2 if v=='entardecer' else 3])
    rect(cx-13,base,8,2,st[1]); rect(cx+9,base,7,2,st[2])
    # árvore morta na margem
    tx,ty=15,HZ+22
    for y in range(ty-14,ty+6): put(tx,y,P['far'])
    for (bx,by,dx,ln) in [(tx,ty-9,-1,5),(tx,ty-12,1,6),(tx,ty-5,-1,4),(tx,ty-7,1,5)]:
        for i in range(ln):
            put(bx+dx*i,by-i//2,P['far'])
            if i%3==2: put(bx+dx*i,by-i//2-1,P['far'])
    # espiras de rocha à direita
    for y in range(HZ+2,QUAY):
        edge=W-int(7+3*math.sin(y/4.0)+max(0,y-58)*.6)
        for x in range(edge,W): put(x,y,rim if x<edge+2 else rk[0] if x<edge+4 else rk[1] if x<edge+8 else rk[2])
    for (sx,sw,sh,by) in [(W-14,5,20,QUAY-12),(W-7,6,28,QUAY-4),(W-3,4,16,QUAY-18)]:
        for j in range(sh):
            half=int(sw/2*(1-j/sh))+(1 if j<3 else 0)
            for i in range(-half,half+1):
                c=rk[2] if i>0 else rk[1]
                if i==-half and j>1: c=rim
                put(sx+i,by-j,c)
    # ilhota com braseiro
    def brazier(x,y,glow=7):
        for j in range(5): put(x,y+j,rk[2]); put(x+1,y+j,rk[1])
        for dx in range(-1,3): put(x+dx,y-1,rk[1])
        fl=P['flame']
        for (dx,dy,k) in [(0,-2,1),(1,-2,1),(0,-3,0),(1,-3,2),(0,-4,3)]: put(x+dx,y+dy,fl[k])
        for yy in range(y-glow-2,y+glow):
            for xx in range(x-glow,x+glow+1):
                d=math.hypot(xx-x,yy-(y-2))
                if d<glow and (1-d/glow)*.2>BAYER[yy%4,xx%4] and 0<=yy<H and 0<=xx<W and A[yy,xx].sum()<300: put(xx,yy,fl[3])
    for j in range(3):
        for i in range(-5+j,6-j): put(48+i,56+j,rk[0] if j==0 else rk[1] if j==1 else rk[2])
    put(44,56,rim); put(45,56,rim); brazier(48,51,glow=6)
    # bruma
    for y in range(HZ+4,HZ+14):
        for x in range(W):
            if .06*(1-abs(y-(HZ+8))/6)>BAYER[y%4,x%4] and rnd.random()<.35: put(x,y,P['mist'])
    # cais de pedra: face de cima (pés em 84), lábio e face de baixo
    for y in range(QUAY,H):
        for x in range(W):
            if y==QUAY: c=rim
            elif y==QUAY+1: c=st[0]
            elif y<QUAY+16: c=st[1]
            elif y<QUAY+18: c=st[3]
            else: c=st[2]
            put(x,y,c)
    for row in range(4):                                # juntas das lajes, em perspectiva
        y=QUAY+5+row*4
        for x in range(W): put(x,y,st[2])
        for x in range((row%2)*7,W,14): rect(x,y-4,1,4,st[2])
        for x in range((row%2)*7+2,W,14): put(x,y-3,st[0])
    for x in range(0,W,3):                              # espuma e mistura na quina da pedra
        if rnd.random()<.6: put(x,QUAY-1,P['streak'])
    for y in range(QUAY+16,H):                          # sombra do cais sobre a água ao fundo
        for x in range(W):
            if (y-QUAY-16)/(H-QUAY-16)*.5>BAYER[y%4,x%4]: put(x,y,st[3])
    for _ in range(6): put(rnd.randrange(W),rnd.randrange(HZ-8,QUAY-2),rnd.choice(P['flame'][:3]))
    return Image.fromarray(A)

if __name__=='__main__':
    out=sys.argv[1] if len(sys.argv)>1 else '.'; os.makedirs(out,exist_ok=True)
    for v in PAL:
        im=build(v); im.save(os.path.join(out,f'lago_pet_{v}.png'))
        im.resize((W*3,H*3),Image.NEAREST).save(os.path.join(out,f'lago_pet_{v}_3x.png'))
        print(v,len(set(map(tuple,np.array(im).reshape(-1,3)))),'cores')
