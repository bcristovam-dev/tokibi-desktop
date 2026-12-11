import numpy as np, random, math, sys
from PIL import Image
W,H=296,180
BAYER=np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]])/16.0
def hx(s): s=s.lstrip('#'); return tuple(int(s[i:i+2],16) for i in (0,2,4))

PAL={
 'dusk':dict(
  sky=['#1b0d26','#2c1236','#44183f','#661f48','#8e2b4d','#bf3f4f','#e5654e','#f59a5c'],
  moon=['#fff0c8','#ffd9a0','#ffb36b','#e8734a'], halo='#8e2b4d',
  far='#1a0b1f', far2='#2a1230', win='#ffcf6b',
  water=['#4a3558','#33365c','#25375a','#1b2c47','#121f35'], streak='#34507a', streak2='#0e1a2c',
  refl=['#ffd9a0','#ffb36b','#e8734a','#bf3f4f'],
  stone=['#4a3552','#38283f','#281b30','#1b1222'], rock=['#2a1a2d','#1b1020','#0f0713'],
  flame=['#ffe59a','#ffb347','#e5654e','#a63a50'], star='#ffe3b5', mist='#8e2b4d', bat='#0d0613', ember=['#f59a5c','#ffcf6b','#e5654e']),
 'night':dict(
  sky=['#06050f','#0b0a1c','#12112e','#1a1840','#24214f','#322d63','#453e78','#5b5390'],
  moon=['#f6f1e6','#d9dcf0','#aeb4d8','#8790bd'], halo='#2a2a5a',
  far='#07060f', far2='#0e0c1e', win='#ffcf6b',
  water=['#2e2c60','#212852','#1a2444','#131b35','#0c1226'], streak='#2f3f70', streak2='#080c1a',
  refl=['#d9dcf0','#aeb4d8','#8790bd','#453e78'],
  stone=['#34304f','#25223c','#191729','#100f1b'], rock=['#1a1830','#0f0e1d','#07060f'],
  flame=['#ffe59a','#ffb347','#e5654e','#a63a50'], star='#e8eaff', mist='#322d63', bat='#030208', ember=['#f59a5c','#ffcf6b','#e5654e']),
}

def build(v, seed=7):
    P=PAL[v]; rnd=random.Random(seed)
    A=np.zeros((H,W,3),np.uint8)
    def put(x,y,c):
        if 0<=x<W and 0<=y<H: A[y,x]=hx(c) if isinstance(c,str) else c
    def rect(x,y,w,h,c):
        for j in range(h):
            for i in range(w): put(x+i,y+j,c)
    def grad(y0,y1,cols,x0=0,x1=W):
        n=len(cols)
        for y in range(y0,y1):
            f=(y-y0)/max(1,(y1-y0-1))*(n-1); i=int(f); fr=f-i
            for x in range(x0,x1):
                c=cols[min(n-1,i+(1 if fr>BAYER[y%4,x%4] else 0))]
                put(x,y,c)
    HZ=36  # horizonte
    # céu
    grad(0,HZ,P['sky'])
    # estrelas
    for _ in range(40 if v=='night' else 12):
        put(rnd.randrange(W),rnd.randrange(0,HZ-12),P['star'])
    # halo e lua
    mx,my,mr=218,19,14
    for y in range(my-34,my+34):
        for x in range(mx-34,mx+34):
            d=math.hypot(x-mx,y-my)
            if mr<d<34 and (1-(d-mr)/(34-mr))*0.55>BAYER[y%4,x%4] and y<HZ: put(x,y,P['halo'])
    for y in range(my-mr,my+mr+1):
        for x in range(mx-mr,mx+mr+1):
            d=math.hypot(x-mx,y-my)
            if d<=mr and y<HZ+6:
                t=d/mr; k=0 if t<.35 else 1 if t<.7 else 2 if t<.9 else 3
                # crateras
                put(x,y,P['moon'][k])
    for (cx,cy,r) in [(-5,-4,3),(4,3,4),(-2,7,2),(8,-6,2)]:
        for y in range(-r,r+1):
            for x in range(-r,r+1):
                if x*x+y*y<=r*r and BAYER[(my+cy+y)%4,(mx+cx+x)%4]<.6: put(mx+cx+x,my+cy+y,P['moon'][2])
    # cordilheira distante + castelo
    far=P['far']
    ridge=[0]*W
    for x in range(W):
        ridge[x]=int(HZ-3-4*math.sin(x/17.0)-3*math.sin(x/6.3+1)-2*math.sin(x/2.9))
        for y in range(ridge[x],HZ): put(x,y,P['far2'])
    towers=[(78,9,15,'s'),(90,7,21,'s'),(99,12,12,'f'),(113,8,24,'s'),(124,6,16,'s'),(132,10,11,'f'),(145,7,19,'s'),(155,5,13,'s')]
    for (x,w,h,k) in towers:
        top=HZ-h
        rect(x,top,w,h+3,far)
        if k=='s':
            for i in range(w//2+1):  # espiral
                for j in range(w//2-i+3):
                    put(x+w//2-i,top-1-j*1 if False else top-1-(w//2-i),far) if False else None
            # triângulo da torre
            for r in range(w//2+3):
                half=(w//2+3-r)//1
                for i in range(-half//1,half//1+1):
                    if abs(i)<=w//2+1-(r*(w//2+1))//(w//2+3): put(x+w//2+i,top-1-r,far)
        else:
            for i in range(0,w,2): put(x+i,top-1,far)  # ameias
        for wy in range(top+4,HZ-2,6):
            for wx in range(x+2,x+w-1,4):
                if rnd.random()<.55: put(wx,wy,P['win']); put(wx,wy+1,P['win'])
    # nevoeiro baixo no horizonte
    for y in range(HZ-6,HZ+3):
        for x in range(W):
            if (1-abs(y-(HZ-1))/6)*.45>BAYER[y%4,x%4]: put(x,y,P['mist'])
    # água
    grad(HZ+3,H,P['water'])
    # linhas de ondas (perspectiva)
    for _ in range(170):
        y=rnd.randrange(HZ+4,H); depth=(y-HZ)/(H-HZ)
        ln=int(2+depth*9*rnd.random()+1); x=rnd.randrange(-4,W)
        c=P['streak'] if rnd.random()<.6 else P['streak2']
        for i in range(ln): put(x+i,y,c)
    # reflexo da lua
    for y in range(HZ+3,H-12):
        depth=(y-HZ)/(H-HZ); half=int(4+depth*22)
        if rnd.random()<.38:
            ln=rnd.randint(2,2+int(half*.7)); x0=mx+rnd.randint(-half,half)-ln//2
            k=min(3,int(depth*4.5)+ (1 if rnd.random()<.3 else 0))
            for i in range(ln): put(x0+i,y,P['refl'][k])
    st=P['stone']; rk=P['rock']
    def rim(): return P['stone'][0] if v=='night' else '#8e2b4d'
    # ---- promontório esquerdo (ruína gótica no horizonte) + faixa de margem
    for x in range(0,64):
        top=int(HZ-2+ (x/64)**2*9)
        for y in range(top,HZ+8):
            put(x,y,rk[1] if y>top+1 else rim())
    for y in range(HZ+4,H):
        edge=int(12+7*math.sin(y/9.0)+ (max(0,y-148)/32)**1.5*26)
        for x in range(0,edge):
            put(x,y,rim() if x>edge-2 else rk[0] if x>edge-6 else rk[1] if x>edge-14 else rk[2])
    # arco gótico em ruínas
    cx,base=16,HZ+6
    top=base-34
    for y in range(top,base):
        if y<base-22:
            half=int(13*math.sqrt(max(0.0,1-((base-22-y)/12.0)**2)))
        else: half=13
        ih=max(0,half-5) if y>top+5 else -1
        for x in range(cx-half,cx+half+1):
            inside = ih>=0 and abs(x-cx)<=ih
            if not inside:
                c=st[0] if abs(x-cx)==half or (x+y//4)%7==0 else st[1]
                if (y//4+x//3)%5==0: c=st[2]
                put(x,y,c)
            else:
                put(x,y,P['far2'])
    for y in range(base-20,base):
        for x in range(cx-8,cx+9):
            f=1-(base-y)/20
            if f*.9>BAYER[y%4,x%4]: put(x,y,P['flame'][2 if v=='dusk' else 3])
    for (bx,bw) in [(cx-16,4),(cx+13,4)]: rect(bx,base-8,bw,8,st[1]); rect(bx,base-8,bw,1,st[0])
    # pedras caídas
    rect(cx-22,base,10,3,st[1]); rect(cx-21,base-1,6,1,st[0]); rect(cx+14,base,9,3,st[2])
    # lápides na faixa de margem
    for gx,gy in [(4,HZ+34),(9,HZ+50),(6,HZ+68)]:
        rect(gx,gy,5,8,st[1]); rect(gx+1,gy-1,3,1,st[1]); put(gx+2,gy+2,st[3]); put(gx+1,gy+3,st[3]); put(gx+2,gy+3,st[3]); put(gx+3,gy+3,st[3])
    # árvore morta (margem esquerda)
    tx,ty=11,HZ+30
    for y in range(ty-20,ty+8): put(tx,y,P['far']); put(tx+1,y,P['far'])
    for (bx,by,dx,dy,ln) in [(tx,ty-12,-1,-1,8),(tx+1,ty-16,1,-1,9),(tx,ty-6,-1,-1,6),(tx+1,ty-8,1,-1,7),(tx+1,ty-20,1,-1,4)]:
        for i in range(ln):
            put(bx+dx*i,by+dy*(i//2),P['far'])
            if i%4==3: put(bx+dx*i,by+dy*(i//2)-2,P['far'])
    # braseiros
    def brazier(x,y,s=1,glow=11):
        for j in range(8*s): put(x,y+j,rk[2]); put(x+1,y+j,rk[1])
        for dx in range(-2,4): put(x+dx,y-1,rk[1])
        fl=P['flame']
        for (dx,dy,k) in [(0,-2,1),(1,-2,1),(0,-3,1),(1,-3,0),(0,-4,0),(1,-4,2),(1,-5,2),(-1,-2,2),(2,-2,2),(0,-5,3)]: put(x+dx,y+dy,fl[k])
        for yy in range(y-glow-3,y+glow):
            for xx in range(x-glow,x+glow+1):
                d=math.hypot(xx-x,yy-(y-3))
                if d<glow and (1-d/glow)*.2>BAYER[yy%4,xx%4] and 0<=yy<H and 0<=xx<W:
                    if A[yy,xx].sum()<300: put(xx,yy,fl[3])
    brazier(15,HZ+86); brazier(7,HZ+22,glow=9)
    # ---- margem direita: espiras de rocha
    for y in range(HZ+4,H):
        edge=W-int(15+6*math.sin(y/7.0)+(max(0,y-150)/30)**1.5*22)
        for x in range(edge,W):
            put(x,y,rim() if x<edge+2 else rk[0] if x<edge+6 else rk[1] if x<edge+14 else rk[2])
    for (sx,sw,sh,by) in [(W-26,8,34,HZ+40),(W-14,10,48,HZ+58),(W-6,6,30,HZ+30),(W-34,6,20,HZ+22)]:
        for j in range(sh):
            half=int(sw/2*(1-j/sh))+(1 if j<4 else 0)
            for i in range(-half,half+1):
                c=rk[2] if i>0 else rk[1]
                if i==-half and j>2: c=rim()
                put(sx+i,by-j,c)
    brazier(W-18,HZ+92,glow=10)
    # ---- ilhotas com braseiro nos vãos entre as canoas
    def islet(x,y,w):
        for j in range(5):
            for i in range(-w//2+j//2,w//2-j//2+1):
                put(x+i,y+j,rk[0] if j==0 else rk[1] if j<3 else rk[2])
        put(x-w//2+1,y,rim()); put(x-w//2+2,y,rim())
    islet(76,70,14); brazier(79,62,glow=8)
    islet(150,110,16); brazier(153,102,glow=9)
    islet(212,114,12); brazier(214,107,glow=8)
    # ---- bruma sobre a água e canto inferior
    for y in range(HZ+6,HZ+26):
        for x in range(W):
            if .07*(1-abs(y-(HZ+14))/12)>BAYER[y%4,x%4] and rnd.random()<.5: put(x,y,P['mist'])
    for x in range(W):
        for y in range(H-16,H):
            d=(y-(H-16))/16
            if d*.9>BAYER[y%4,x%4]: put(x,y,P['water'][4])
    # brasas flutuando
    for _ in range(10):
        x=rnd.randrange(W); y=rnd.randrange(HZ-20,H-20); put(x,y,rnd.choice(P['ember']))
    # morcegos
    def bat(x,y,f):
        c=P['bat']
        for (dx,dy) in [(0,0),(-1,-1),(1,-1),(-2,-1+f),(2,-1+f),(-3,f),(3,f),(-2,0),(2,0)]: put(x+dx,y+dy,c)
    for (bx,by,f) in [(196,10,1),(236,6,0),(250,16,1),(176,22,0)]: bat(bx,by,f)
    return Image.fromarray(A)

if __name__=='__main__':
    for v in ('dusk','night'):
        im=build(v); im.save(f'{v}.png'); im.resize((W*3,H*3),Image.NEAREST).save(f'{v}_3x.png')
        print(v, len(set(map(tuple,np.array(im).reshape(-1,3)))))
