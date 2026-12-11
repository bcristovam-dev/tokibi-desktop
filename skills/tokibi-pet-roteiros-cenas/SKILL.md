---
name: pet-roteiros-cenas
description: Cria os roteiros de animação (em 4 atos) e as cenas próprias de cada pet da Tokibi (criaturas, ovos, eclosão, evolução e cena do palco), com aprovação do roteiro antes de qualquer quadro. Use quando o pedido tratar de roteiro, animação, cena, ovo, eclosão ou evolução de um pet.
---

# Roteiros e cenas dos pets da Tokibi

Cada pet é único. Esta skill garante que o gesto de cada criatura seja pensado **antes** de virar quadro e que a cena de
cada pet seja construída só depois de o Bryan aprovar o roteiro. Ela complementa, e não substitui,
`pixel-art-2d-governance` (regras de pixel art 2D) e `pixel-art-animate`.

## Quando ativar

- Pedido de roteiro, animação, cena, ovo, eclosão ou evolução de um pet ou de um agente-criatura.
- Entrada de uma nova criatura ou novo par no catálogo de pets.
- Ajuste que mude o gesto de um pet (andar, atacar, especial, dano, desmaio, vitória, parado).

Não ativar para: HUD do deck, ícones, molduras e botões (use `pixel-art-2d-governance`) ou cenários de wallpaper
(`tokibi-wallpaper-scenes`).

## Antes de começar

1. Ler `AGENTS.md`, as entradas recentes de `dev_diary.md` e `pixel-art-2d-governance/SKILL.md`.
2. Ler `docs/pets/roteiros-monster-tamer/README.md` (formato, regras e estado de aprovação de cada par).
3. Olhar o sprite real (`assets/pets/Monster_Tamer_Creatures_192/64x64/`) antes de escrever sobre ele. O roteiro descreve
   o que a arte tem (capa, chama, escudo, casca), nunca algo inventado.

## Fluxo obrigatório

1. **Roteiro** por criatura em `docs/pets/roteiros-monster-tamer/NN_<tipo>.md`:
   - uma **assinatura** (o que a torna única);
   - as 7 animações (Parado, Andar, Atacar, Especial, Dano, Desmaiar, Vitória), cada uma com os 4 atos separados por `→`
     (A1 antecipação 0-24 %, A2 ápice 25-54 %, A3 ressonância 55-79 %, A4 retorno 80-99 %);
   - por par: **Ovo**, **Eclosão** e **Evolução** (como a forma 1 vira a forma 2).
2. **Unicidade:** nenhum gesto repete o de outra criatura. Dois pets do mesmo tipo de corpo precisam diferir em ao menos o
   gesto de A2 de Atacar e de Especial. Antes de entregar, conferir se há linhas copiadas entre criaturas.
3. **Aprovação:** marcar o par como "Rascunho" na tabela do README dos roteiros e **parar**. Só implementar quando o Bryan
   aprovar ou pedir ajustes. Sem aprovação, não gerar quadros nem cenas novas.
4. **Cena do pet (depois de aprovado):** ovo, eclosão e evolução próprios, com cenário e luz coerentes com o tipo
   (ex.: fogo aquece a casca, fantasma atravessa sem quebrar). Cena viva em loop fechado de 24 quadros, sem alfa parcial.
5. **Implementação** em `tools/pets/monster_tamer_anim/` (coreografia própria da criatura; não existe "mais um caso" no
   tipo de corpo). Ver `anim.py`, `coreografias.py`, `ovos.py`, `cena.py`.
6. **Conferência:** `auditar.py` (zero cortes, zero alfa parcial, 16-24 quadros, tempos desiguais, pés plantados no
   parado, loop fechado), `pranchas.py` (tiras `.png` e `.gif` em `previews-pixel-arts/<projeto>-arts/`), preview
   HTML em `previews/` e passada do `pixel-art-review`.
7. **Registro:** `dev_diary.md`, `previews/README.md` e, se houver skill nova, o catálogo do `AGENTS.md`.

## Regras técnicas que não podem quebrar

- Só pixels inteiros: sem escala fracionária e sem rotação livre (apenas múltiplos de 90°). Alpha somente 0 ou 255.
- **Sem derreter o pet:** inclinação do corpo no máximo 4 px e cabeça no máximo 3 px. Tombo = impulso, salto, giro de 90°
  escondido por silhueta, pouso com quique.
- **Sem corte:** efeitos e cascas ficam dentro da moldura (128 x 104, pés na linha 88, margem de 2 px). Anéis e raios que
  não cabem somem antes da borda; não aparecem cortados.
- Criatura que já nasce na casca (121, 123): casca rígida, só o tronco de cima deforma.
- Voador e fantasma ficam acima do chão (sombra separada); quem anda pisa de verdade e não mexe os pés no parado.
- 16 a 24 quadros por ciclo, tempos desiguais, 4 atos, quadro final convergindo ao quadro 0 nos loops.
- O preview nunca bloqueia o nível: o botão "Subir de nível" deve levar do ovo à Lenda; marcos 20, 30 e 40 mudam a aura.

## Modelo de entrada no roteiro

```
### 042 Frost Lynx — o lince de cristal (anda)
- **Parado:** A1 → A2 → A3 → A4
- **Andar:** A1 → A2 → A3 → A4
- **Atacar / Especial / Dano / Desmaiar / Vitória:** idem
```

E, por par: `**Ovo:** ... **Eclosão:** ... **Evolução:** ...`

## Do roteiro aprovado ao quadro (pipeline do Monster Tamer)

1. `tools/pets/monster_tamer_anim/kits.py <docs/pets/roteiros-monster-tamer> kits.json` lê cada linha do roteiro por
   palavras-chave e grava o **tipo** de cada animação (ex.: ataque `projectile`, `swipe`, `tail`; especial `pillar`,
   `rain`, `spiral`; desmaio `slump`, `stone`, `descend`), os rastros (brasa, água, folha...) e, por par, o estilo de
   ovo, eclosão (14 regras de casca) e evolução (9 efeitos).
2. `estilos.py` e `evolucao.py` implementam esses tipos; `coreografias.frames_for` escolhe pelo kit da criatura.
3. Ao escrever um roteiro novo, use as palavras que o classificador reconhece (veja as tabelas em `kits.py`); se o gesto
   não existir ainda, **crie o tipo** em `estilos.py` e acrescente a palavra-chave, em vez de forçar um tipo parecido.
4. `auditar.py` confere que nenhuma criatura repete a combinação de tipos; `gerar.py` aborta se o roteiro de um par não
   bater com `pares.json`.

