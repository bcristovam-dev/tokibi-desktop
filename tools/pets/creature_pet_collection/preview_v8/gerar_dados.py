# Gera data.json (catálogo 27 espécies × 8 cores + comidas + companheira) usado por assemble.py.
# Roda depois de lib.py/build_pet.py; os caminhos de origem (/mnt/... e /home/claude/v8) são os da sessão de geração e
# precisam ser ajustados para a máquina local (pasta dos atlas em lib.B e a v7 em assemble.py).
import sys, json, base64, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_pet import folhas, png
from lib import clip
from PIL import Image
# [id do pack, nome em PT-BR]; a ordem é a do pack
FAM = [('slime','Gosma'),('cat','Gato'),('dog','Cão'),('bunny','Coelho'),('bird','Pássaro'),('dragon','Dragão'),('fox','Raposa'),('frog','Sapo'),('bear','Urso'),('fish','Peixe'),('turtle','Tartaruga'),('ghost','Fantasma'),('hamster','Hamster'),('axolotl','Axolote'),('mushroom','Cogumelo'),('penguin','Pinguim'),('owl','Coruja'),('deer','Cervo'),('panda','Panda'),('octopus','Polvo'),('hedgehog','Ouriço'),('unicorn','Unicórnio'),('bat','Morcego'),('bee','Abelha'),('lamb','Cordeiro'),('snail','Caracol'),('crab','Caranguejo')]
# [cor do pack, nome em PT-BR, elemento usado no golpe especial do adulto]
COR = [('orange','laranja','ember'),('gray','cinza','volt'),('white','branca','crystal'),('green','verde','bloom'),('pink','rosa','crystal'),('blue','azul','frost'),('black','preta','shade'),('brown','marrom','ember')]
FACE = {'fish':-1,'hedgehog':-1,'turtle':-1,'snail':1}   # direção que o sprite encara (-1 esquerda, 1 direita, 0 de frente)
FOODS = [('apple','maçã',1,1),('banana','banana',1,1),('cookie','biscoito',1,1),('fish','peixe',1,1),('cake','bolo',2,2),('magic_fruit','fruta mágica',3,4)]  # [id, nome, custo, corações]
def main(saida, keeper_b64):
    """Escreve o JSON de dados. @param saida Caminho do data.json. @param keeper_b64 Caminho do arquivo com a data-URI da companheira."""
    pets = {}
    for f, _ in FAM:                      # cada espécie
        for c, _, el in COR:              # cada cor
            a, b, m = folhas(f, c, el)
            pets[f+'_'+c] = {'a': base64.b64encode(png(a)).decode(), 'b': base64.b64encode(png(b)).decode(), 'm': m}
    fs = Image.new('RGBA', (96, 16*len(FOODS)), (0,0,0,0))
    for r, (k, *_) in enumerate(FOODS):   # cada comida: 6 quadros do clipe "comido"
        for i, q in enumerate(clip('food_anims', f'food_{k}_eaten')[0]): fs.paste(q, (i*16, r*16))
    data = {'fam': [[f, n, FACE.get(f, 0)] for f, n in FAM], 'cor': [[c, n] for c, n, _ in COR], 'pets': pets,
            'food': [{'name': n, 'cost': c, 'hearts': h, 'row': i} for i, (k, n, c, h) in enumerate(FOODS)],
            'foodSheet': 'data:image/png;base64,' + base64.b64encode(png(fs)).decode(), 'keeper': open(keeper_b64).read()}
    json.dump(data, open(saida, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
