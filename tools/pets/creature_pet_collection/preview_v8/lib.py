# Utilitários para extrair clipes dos atlas do Creature & Pet Collection (Aseprite-style)
import json, os
from PIL import Image
B='/mnt/user-data/uploads/tokibi-desktop/assets/pets/creature-pet-collection/16px/Atlases/'
_cache={}
def atlas(nome):
    """Carrega (png, frames[], tags{}) de um atlas; cacheia. nome: ex. 'baby_behaviors'."""
    if nome in _cache: return _cache[nome]
    j=json.load(open(B+nome+'_atlas.json'))
    fr=j['frames']; fr=list(fr.values()) if isinstance(fr,dict) else fr
    tags={t['name']:(t['from'],t['to']) for t in j['meta']['frameTags']}
    im=Image.open(B+nome+'_atlas.png').convert('RGBA')
    _cache[nome]=(im,fr,tags); return _cache[nome]
def clip(nome,tag):
    """Devolve a lista de quadros (PIL RGBA) e a duração (ms) de um clipe."""
    im,fr,tags=atlas(nome); a,b=tags[tag]; out=[];ms=[]
    for i in range(a,b+1):  # um quadro por posição do atlas
        f=fr[i]['frame']; out.append(im.crop((f['x'],f['y'],f['x']+f['w'],f['y']+f['h']))); ms.append(fr[i]['duration'])
    return out,ms
