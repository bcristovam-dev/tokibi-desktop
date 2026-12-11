# Monta as duas folhas de sprites de um pet (16px e 32px) e os metadados de enquadramento
import sys, io, base64; sys.path.insert(0,'/home/claude/v8')
from lib import *
from PIL import Image
A16=['idle','walk','happy','sleep','eat','sad']
A32=['idle','walk','happy','sleep','eat','sad']
def clipx(n,tag,reserva):
    """Como clip(), mas usa o clipe de reserva (idle) quando a espécie não tem a ação (ex.: peixe não anda)."""
    return clip(n,tag if tag in atlas(n)[2] else reserva)
def folhas(fam,cor,elem='ember'):
    """Devolve (png16, png32, meta). Linhas da folha 16: bebê(6), jovem(6), eclosão(1). Folha 32: adulto(6), ataque, dano, desmaio, especial."""
    s16=Image.new('RGBA',(128,16*13),(0,0,0,0)); s32=Image.new('RGBA',(256,32*10),(0,0,0,0))
    def put(sh,row,fr,fw):
        for i,q in enumerate(fr): sh.paste(q,(i*fw,row*fw))
    r=0
    for stg,n in [('baby','baby_behaviors'),('teen','teen_behaviors')]:
        for a in A16: put(s16,r,clipx(n,f'{fam}_{cor}_{stg}_{a}',f'{fam}_{cor}_{stg}_idle')[0],16); r+=1
    put(s16,12,clip('hatching',f'{fam}_{cor}_hatch')[0],16)
    r=0
    for a in A32: put(s32,r,clipx('adult_behaviors',f'{fam}_{cor}_adult_{a}',f'{fam}_{cor}_adult_idle')[0],32); r+=1
    for a in ['attack','hurt','faint']: put(s32,r,clip('battle_anims',f'{fam}_{cor}_adult_{a}')[0],32); r+=1
    put(s32,9,clip('elemental_anims',f'{fam}_{elem}_adult_attack')[0],32)
    # enquadramento: união das caixas dos quadros 'idle' de cada porte → [centro x, pés, largura, altura]
    meta=[]
    for sh,row,fw in [(s16,0,16),(s16,6,16),(s32,0,32)]:
        bb=None
        for i in range(8):
            q=sh.crop((i*fw,row*fw,i*fw+fw,row*fw+fw)).getbbox()
            bb=q if bb is None else (min(bb[0],q[0]),min(bb[1],q[1]),max(bb[2],q[2]),max(bb[3],q[3]))
        meta.append([round((bb[0]+bb[2])/2),bb[3],bb[2]-bb[0],bb[3]-bb[1]])
    q=s16.crop((0,12*16,16,13*16)).getbbox()          # caixa do ovo (quadro 0 da eclosão)
    meta.append([round((q[0]+q[2])/2),q[3],q[2]-q[0],q[3]-q[1]])
    return s16,s32,meta
def png(im):
    """PNG otimizado e sem alteração de pixels (o pack já usa alfa 0/255; só o fim do desmaio usa 153/76 de propósito)."""
    b=io.BytesIO(); im.save(b,'PNG',optimize=True); return b.getvalue()
if __name__=='__main__':
    s16,s32,m=folhas('fox','orange'); p1,p2=png(s16),png(s32); print(len(p1),len(p2),m)
