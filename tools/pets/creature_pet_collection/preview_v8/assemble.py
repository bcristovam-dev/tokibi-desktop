# Gera a v8 do preview do ESP32 Deck a partir da v7, trocando o pet pelo Creature & Pet Collection.
import json,re,sys
O=open('/mnt/user-data/uploads/tokibi-desktop/previews/esp32-agents-deck/esp32-agents-deck-preview-v7.html',encoding='utf8').read()
data=open('/home/claude/v8/data.json',encoding='utf8').read()
s=O
def sub(old,new,cnt=1):
    """Troca um trecho exato e confere quantas vezes ele aparece (evita patch silencioso)."""
    global s
    n=s.count(old)
    if n!=cnt: sys.exit(f'ERRO: trecho aparece {n}x (esperado {cnt}): {old[:80]!r}')
    s=s.replace(old,new)
def span(ini,fim,novo):
    """Troca tudo entre dois marcadores (o início entra, o fim fica)."""
    global s
    a=s.index(ini); b=s.index(fim,a); s=s[:a]+novo+s[b:]

# --- cabeçalho ---
sub('(v7, com a área do pet)','(v8, pet do Creature & Pet Collection)')
sub('sprites Evolving Creatures (MEKAI GAMES) e frutas Fantasy Fruits de assets/ (não redistribuir);','sprites e comidas do Creature & Pet Collection (assets/pets/creature-pet-collection; licença: não redistribuir nem treinar IA);')
sub('Data: 2026-12-08.','Data: 2026-12-09.')
sub('/* ===================== Pet (Ember Puff · MEKAI GAMES; frutas Fantasy Fruits) ===================== */','/* ===================== Pet (Creature & Pet Collection: 27 espécies × 8 cores, comidas do mesmo pack) ===================== */')

# --- dados ---
span('const D={"evo"','const host=','const D='+data+';\n')

# --- catálogo e folhas ---
span('const forms=D.evo.map','const keeperImg=img(D.keeper);',r'''/* ---------- pets do Creature & Pet Collection ---------- */
const FAM=D.fam, COR=D.cor;                                   // espécies [id, nome, direção que o sprite encara] e cores [id, nome]
const foodImg=img(D.foodSheet), fruits=D.food;                // 6 comidas × 6 quadros (inteira → comida)
const sheetCache={};
/**
 * Carrega (uma única vez) as folhas de sprites de um pet.
 * @param {number} f Índice da espécie em FAM.
 * @param {number} c Índice da cor em COR.
 * @returns {{a:Image,b:Image,m:number[][],egg:number[]}} a=folha 16 px, b=folha 32 px, m=[centro x, pés, largura, altura] de filhote/jovem/adulto.
 */
function sheetsOf(f,c){
  const k=FAM[f][0]+'_'+COR[c][0];
  if(!sheetCache[k]){const d=D.pets[k];sheetCache[k]={a:img('data:image/png;base64,'+d.a),b:img('data:image/png;base64,'+d.b),m:d.m.slice(0,3),egg:d.m[3]}}
  return sheetCache[k];
}
// Linhas das folhas: filhote usa 0-5 e jovem 6-11 da folha de 16 px (12 = eclosão); o adulto usa a folha de 32 px.
const ROW={idle:0,walk:1,happy:2,sleep:3,eat:4,sad:5}, ROW32={...ROW,attack:6,hurt:7,faint:8,special:9};
const MSA=[125,125,125,125,125,125,125,125];                  // o pack usa 8 quadros de 125 ms por clipe
/**
 * Escolhe o clipe de uma ação para o porte atual do pet.
 * @param {number} form 0 filhote, 1 jovem, 2 adulto.
 * @param {string} name Ação: idle, move, victory, sleep, eat, attack, special, hurt, faint.
 * @returns {{i:Image,row:number,fw:number,ms:number[],m:number[]}} Folha, linha, lado do quadro, tempos e enquadramento.
 */
function clipOf(form,name){
  const P=sheetsOf(S.pet.f,S.pet.c), ad=form===2;
  let n={move:'walk',victory:'happy'}[name]||name;
  if(!ad){if(n==='attack'||n==='special')n='happy';else if(n==='hurt'||n==='faint')n='sad'}   // só o adulto tem golpe, especial, dano e desmaio
  return {i:ad?P.b:P.a,row:ad?ROW32[n]:form*6+ROW[n],fw:ad?32:16,ms:MSA,m:P.m[form]};
}
/** Altura em pixels do sprite parado (form -1 = ovo). @param {number} form Porte. */
const hOf=form=>{const P=sheetsOf(S.pet.f,S.pet.c);return form<0?P.egg[3]:P.m[form][3]};
''')

sub("const fruits=D.fruit.map(f=>({...f,i:img(f.src)}));\n","") if "const fruits=D.fruit.map" in s else None
sub('T.width=52; T.height=60;','T.width=32; T.height=32;')
sub("const STAGES=[['Ovo',0,-1],['Faísca',1,0],['Chaminha',5,0],['Brasa',10,1],['Fogueira',20,2],['Fogo-fátuo',30,2],['Lenda',40,2]];",
    "const STAGES=[['Ovo',0,-1],['Filhote',1,0],['Filhote forte',5,0],['Jovem',10,1],['Adulto',20,2],['Veterano',30,2],['Lendário',40,2]];   // [nome, nível mínimo, porte]")
sub("const S={tokens:130000,hearts:3,","const S={pet:{f:6,c:0},tokens:130000,hearts:3,")   # padrão: raposa laranja

# --- escala, sprite e flush ---
span('const SIZE=[[13,14]','function shadow(',r'''// Escala inteira por fase (sem borrar o pixel): filhote e jovem usam a arte de 16 px; o adulto, a de 32 px.
const SCALE=[5,5,5,6,4,4,4];
let queued=null,queued_lift=0;
const scaleNow=()=>SCALE[stageOf(levelOf(S.tokens))]||5;
const halfW=form=>{const P=sheetsOf(S.pet.f,S.pet.c);return (form<0?P.egg[2]:P.m[form][2])*scaleNow()/6};   // meia largura em pixels da cena
/**
 * Enfileira o sprite do pet para ser desenhado depois do cenário.
 * @param {object} cl Clipe vindo de clipOf (ou o do ovo).
 * @param {number} f Índice do quadro.
 * @param {number} x Posição x na grade da cena (160 px).
 * @param {boolean} flip Espelha na horizontal.
 * @param {boolean} white Pinta de branco (clarão da evolução).
 * @param {number} [k] Escala inteira; padrão = da fase.
 */
function sprite(cl,f,x,flip,white,k){queued={cl,f,x,flip,white,k:k||scaleNow()}}
function flush(){
  if(!queued)return; const {cl,f,x,flip,white,k}=queued; queued=null;
  if(!cl.i.complete)return;
  const w=cl.fw; t.imageSmoothingEnabled=false; t.clearRect(0,0,32,32); t.globalCompositeOperation='source-over'; t.drawImage(cl.i,f*w,cl.row*w,w,w,0,0,w,w);
  if(white){t.globalCompositeOperation='source-in';t.fillStyle='#fff';t.fillRect(0,0,32,32)}
  else if(S.sleep){t.globalCompositeOperation='source-atop';t.fillStyle='rgba(8,6,28,.35)';t.fillRect(0,0,32,32)}
  const [cx,foot]=cl.m;                                  // âncora: centro e pés do sprite
  g.save(); g.translate(Math.round(x)*3,252-(queued_lift||0)); g.scale(flip?-k:k,k); g.drawImage(T,0,0,w,w,-cx,-foot,w,w); g.restore();
}
''')

# --- ovo ---
span('function egg(crack=0,lift=0){','function aura(level){',r'''/**
 * Desenha o ovo do pet (quadros 0-4 da eclosão do pack; o 5 mostra o filhote espiando).
 * @param {number} crack Progresso da rachadura de 0 a 1 (só na cinemática).
 * @param {number} lift Mantido por compatibilidade; a subida vem de queued_lift.
 */
function egg(crack=0,lift=0){
  const P=sheetsOf(S.pet.f,S.pet.c), shaking=evo||wob>now;
  const f=crack>.9?5:shaking?Math.floor(now/(evo?60:90))%5:(now%3600<240?1:0);   // balança rápido ao ser tocado ou na cinemática
  const lean=shaking?Math.round(Math.sin(now/(evo?40:45))*(evo?1+crack*3:2)):0;
  shadow(80,9);
  sprite({i:P.a,row:12,fw:16,ms:MSA,m:P.egg},f,80+lean,false,false,SCALE[0]);
}
''')

# --- pet ---
span('function pet(){','/* ---------- cinemática de evolução',r'''function pet(){
  const level=levelOf(S.tokens), st=stageOf(level), form=STAGES[st][2];
  if(evo){cinematicPet();return}
  if(form<0){egg();return}
  if(act&&now>act.until)act=null;
  const busy=act||food||game||S.sleep||S.ai!=='idle'||S.hearts===0;
  if(!busy&&now>nextWalk){tx=66+Math.random()*30;nextWalk=now+3500+Math.random()*4000}
  if(busy&&!game)tx=food?80:px;
  let walking=false;
  if(Math.abs(tx-px)>1){dir=tx>px?1:-1;px+=dir*(game?.05:.016)*(now-last);walking=true;if((tx-px)*dir<0)px=tx}
  let name='idle',loop=true,speed=1,t0=0;
  if(S.hearts===0){name='sad';speed=.6}   // sem corações: clipe triste em loop (o desmaio do pack termina quase transparente)
  else if(act){name=act.name;t0=act.t0}
  else if(S.sleep)name='sleep';
  else if(walking)name='move';
  else if(S.ai==='work')name='special';
  else if(S.ai==='ask'){name='victory';speed=.8}
  else if(S.ai==='error'){name='hurt';speed=.5}
  const cl=clipOf(form,name), face=FAM[S.pet.f][2];
  shadow(px,halfW(form)+3);
  // espelha ao andar para o lado oposto ao que a espécie encara (face 0 = de frente: espelha só para a esquerda)
  const flip=name==='move'&&(face?dir!==face:dir<0);
  sprite(cl,frame(cl,now-t0,loop,speed),px,flip,false);
}

''')

# --- cinemática ---
span('function cinematicPet(){','// efeitos atrás do pet',r'''function cinematicPet(){
  const e=now-evo.t0, after=e>=T_FLASH, lift=after?0:clamp((e-T_CHARGE)/1600)*22;
  const morph=e>T_MORPH&&!after, showNew=after||(morph&&Math.sin(Math.pow((e-T_MORPH)/1000,2.4)*14)>0);
  const stage=showNew?evo.to:evo.from, form=STAGES[stage][2];
  queued_lift=Math.round(lift*3+(lift?Math.sin(now/200)*4:0));
  if(after){const d=(e-T_FLASH)/600;queued_lift=d<1?Math.round(Math.abs(Math.cos(d*4.7))*60*(1-d)):0}
  if(form<0){egg(clamp((e-T_CHARGE)/(T_FLASH-T_CHARGE)),lift*.6);return}
  shadow(px,Math.max(5,halfW(form)+3-lift/3));
  const name=after&&e>T_FLASH+600?'victory':'idle', cl=clipOf(form,name);
  sprite(cl,frame(cl,e,true),px,false,e>T_CHARGE+900&&!after,SCALE[stage]+(after?1:0));
}
''')
sub("'A chama desperta'","'A evolução desperta'")
sub("'Caminho da Chama'","'Caminho da Evolução'")

# --- comida ---
span('function drawFood(){','function drawGame(){',r'''function drawFood(){
  if(!food)return; const e=now-food.t0, k=Math.min(1,e/600);
  const mouth=px-halfW(STAGES[stageOf(levelOf(S.tokens))][2])-11, x=34+(mouth-34)*k, y=60-Math.sin(k*3.14)*24+6*k;
  // quadros do clipe "comido" do pack: inteira durante o voo, depois uma mordida a cada 250 ms
  const fr=e<800?0:Math.min(5,1+Math.floor((e-800)/250));
  if(foodImg.complete)b.drawImage(foodImg,fr*16,food.f.row*16,16,16,Math.round(x),Math.round(y),16,16);
  if(!food.ate&&e>=700){food.ate=true;play('eat',1300)}
  if(fr>food.bites){food.bites=fr;if(fr>1)burst(mouth+12,68,'#ffcf7a',7)}
  if(e>1900){S.hearts=Math.min(4,S.hearts+food.f.hearts);S.joy=Math.min(100,S.joy+8);talk('Delícia!');burst(px,48,'#ff5d6c',8);play('victory',1100);say('Comeu '+food.f.name+'.');food=null;host.changed()}
}
''')

# --- interface ---
sub("g.drawImage(fruits[0].i,x-11,y-11,22,22)","g.drawImage(foodImg,0,0,16,16,x-16,y-16,32,32)")
sub("g.drawImage(f.i,x+11,178,48,48);","g.drawImage(foodImg,0,f.row*16,16,16,x+11,178,48,48);")
old_fig=s[s.index("      if(form>=0){const an=forms[form].idle"):s.index("      if(i>=5&&seen)")]
new_fig=r'''      {const P=sheetsOf(S.pet.f,S.pet.c),cl=form>=0?clipOf(form,'idle'):{i:P.a,row:12,fw:16,m:P.egg},z=[3,2,3,3,2,2,2][i];   // escala inteira por fase
       g.save();if(!seen)g.filter='brightness(0) invert(.22)';
       if(cl.i.complete)g.drawImage(cl.i,0,cl.row*cl.fw,cl.fw,cl.fw,x+30-cl.m[0]*z,164-cl.m[1]*z,cl.fw*z,cl.fw*z);g.restore()}
'''
s=s.replace(old_fig,new_fig)
sub("y=Math.max(68,252-SIZE[form][1]*scaleNow()-30);","y=Math.max(68,252-hOf(form)*scaleNow()-30);")

# --- API e simulação ---
sub("return{level:L,stage:","return{name:FAM[S.pet.f][1]+' '+COR[S.pet.c][1],level:L,stage:")
sub("say(['Luar','Entardecer','Alvorada'][S.scene])}\n};","say(['Luar','Entardecer','Alvorada'][S.scene])},\n  trocar:()=>setPet((S.pet.f+1)%FAM.length,S.pet.c),\n  cor:()=>setPet(S.pet.f,(S.pet.c+1)%COR.length)\n};\n/**\n * Troca a espécie e a cor do pet (prévia; o app deixa o usuário escolher o primeiro pet e ele sempre nasce como ovo).\n * @param {number} f Índice da espécie.\n * @param {number} c Índice da cor.\n */\nfunction setPet(f,c){S.pet={f,c};sheetsOf(f,c);say('Pet: '+FAM[f][1]+' '+COR[c][1]+'.');host.changed()}")
sub("window.PetDeck={canvas:c,host,","window.PetDeck={canvas:c,host,setPet,")
sub('["sky","Trocar o céu"]]','["sky","Trocar o céu"],["trocar","Trocar de pet"],["cor","Trocar a cor"]]')
sub("<b>${p.stage} · nível ${p.level}</b>","<b>${p.name} · ${p.stage} · nível ${p.level}</b>")
open('/home/claude/v8/esp32-agents-deck-preview-v8.html','w',encoding='utf8').write(s)
print('ok',len(s))
