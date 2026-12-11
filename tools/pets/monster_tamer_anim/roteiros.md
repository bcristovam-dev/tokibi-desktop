# Roteiros de animação — Monster Tamer 192 e ovos do Tokibi (v4)

Documento exigido pela skill `pixel-art-2d-governance`: cada sprite animável e cada cena tem roteiro próprio em 4 atos
**antes** de gerar quadros. Os quadros são definidos em `coreografias.py` (criaturas), `ovos.py` (ovos) e `cena.py` (cena).

Atos (percentual do ciclo): **A1 Antecipação 0-24 %**, **A2 Ápice 25-54 %**, **A3 Ressonância 55-79 %**, **A4 Retorno 80-99 %**.
Convenção: a criatura nasce virada para a **esquerda**; ataques vão para -x; o preview espelha o quadro inteiro para ir à direita.
Técnica: só deslocamentos inteiros (linhas/colunas repetidas ou removidas, faixas deslocadas, pés encurtados, rotação exata de 90° no desmaio),
alfa só 0/255, brilho em anéis opacos pontilhados, partículas que nascem rápidas, desaceleram, encolhem e morrem.

## Criaturas (16 a 24 quadros, tempo desigual)

| Animação | Quadros | Tipo | A1 Antecipação | A2 Ápice | A3 Ressonância | A4 Retorno |
|---|---|---|---|---|---|---|
| Parado (idle) | 16 | loop | peito prepara a respiração, peso desloca para um lado | peito sobe 1 linha, cabeça sobe 2 quadros depois | cabeça e extremidades assentam, brilhos ambientes sobem | volta ao quadro 0 sem salto; pés nunca saem do chão |
| Andar (move) | 16 | loop | primeiro pé começa a levantar | passo no chão: pé pousa, peso passa, corpo sobe/desce | segundo pé repete o passo, cabeça contrabalança | fecha o ciclo de 2 passos; poeira morre |
| Atacar | 16 | uma vez | recua 3-6 px, agacha e segura (inimigo anuncia o golpe) | 2 quadros de smear (50 ms), impacto segurado, tremor de hitstop | anel de choque e fagulhas abrindo, sobreposição do golpe | recuperação longa até a pose do quadro 0 |
| Especial | 24 | uma vez | carga: agacha, treme, partículas em espiral para o corpo | silhueta branca 1 quadro, raios, anel de choque, estica para cima | anéis de eco, brilhos sobem | assenta, poeira morre, volta ao quadro 0 |
| Dano | 16 | uma vez | silhueta branca (hitstop), depois silhueta escura/recuo | recuo máximo, tremor que decai, estrelas de tontura | balanço de volta, leve sobrecorreção | assenta na pose do quadro 0 |
| Desmaiar | 20 | uma vez (terminal) | silhueta branca, recuo curto com amassa | salta com esticada, giro de 90° escondido por silhueta, pouso com quique | poeira nos dois lados, cor apaga, alma sobe em brilho | repouso deitado (exceção documentada: não retorna ao quadro 0) |
| Vitória | 16 | loop com assentamento | agacha | salta (altura pelo tipo de corpo), raios e fagulhas | aterrissa com amassa, poeira, rebote | assenta no quadro 0 |

Tipos de corpo (`LOCO`): walk (passo com 4 colunas se for quadrúpede), heavy (pisada com poeira grande), waddle (rebolado),
hop (salto com amassa/estica), slither (onda no corpo), float (paira, 7 px acima do chão, sombra separada), flap (voa).

## Ovos (16 a 24 quadros)

| Animação | Quadros | A1 | A2 | A3 | A4 |
|---|---|---|---|---|---|
| Parado | 16 | respira, runas começam a pulsar | runas no pico, brilhos orbitam | brilhos descem a órbita | volta ao quadro 0 |
| Balançar | 16 | agacha para o lado | balança de um lado a outro | balanço menor | assenta |
| Rachar 1/2/3 | 16 cada | agacha e treme | tremor forte, luz vaza (raios a partir do nível 2) | tremor diminui, brilhos sobem | volta ao quadro 0 (rachado, luz apagada) |
| Chocar | 24 | tremor crescente e luz vazando | silhueta branca 1 quadro, casca explode, coluna de luz | anéis, fragmentos caem e pousam, brilhos sobem | luz afina; cascas ficam no chão (terminal) |

## Cena viva das ruínas (24 quadros a 125 ms = 3 s, 3 céus)

A1 (0-5): brasa baixa, vaga-lumes se reúnem, nuvens à deriva. A2 (6-12): chama esmeralda cresce até o pico no quadro 9 e solta fagulhas.
A3 (13-18): fagulhas sobem, vaga-lumes giram, janelas das torres tremulam. A4 (19-23): chama volta ao tamanho do quadro 0.
Todos os períodos dividem 24 (nuvens: velocidade x 24 = período da camada), então o quadro 24 é idêntico ao quadro 0 (verificado por código).

> v6: os roteiros por criatura (aprovados) ficam em `docs/pets/roteiros-monster-tamer/` e viram `kits.json` via `kits.py`; este arquivo continua descrevendo só a estrutura em 4 atos da engine.
