---
name: pixel-art-shade
description: Adiciona luz e sombra com hue-shifting passo a passo, dando volume real a sprites, molduras e cenas sem brilho chapado, banding nem pixels semitransparentes.
---

# Sombrear com Volume e *Hue-Shifting* (`pixel-art-shade`)

Sombreamento chapado — apenas escurecer ou clarear o mesmo matiz com slider de brilho — denuncia arte artificial. O volume real em Pixel Art 2D rotaciona o matiz entre sombra e luz.

## A Regra de Luz e Matiz

- **Sombras** giram para matizes mais **frios** (azul/ardósia) e reduzem saturação levemente.
- **Luzes** giram para matizes mais **quentes** (âmbar/ouro/osso especular) e elevam brilho sem estourar.

## Procedimento

1. **Fixar uma única direção de luz principal:** superior-esquerda (*upper-left*) como padrão no Tokibi. Ela nunca muda entre partes do mesmo sprite nem entre quadros da animação (exceto quando uma fonte secundária rúnica/tocha é explicitamente animada na cena).
2. **Confirmar que a silhueta plana já lê em `1:1`:** sombrear uma forma confusa desperdiça trabalho.
3. **Primeiro passo de sombra:** aplique sombra seguindo a **seção transversal do volume** (cilindro, esfera, placa chanfrada), **nunca seguindo o contorno em faixas paralelas (*pillow shading* / *banding*)**.
4. **Primeiro passo de luz:** ilumine o lado voltado à fonte principal. Muitos ícones `16–24 px` já ficam prontos neste ponto.
5. **Realce final apenas onde o material pedir (`32 px+` ou metal/gema):**
   - Sombra ocluída profunda nas frestas;
   - Ponto especular de `1–2 px` em `#eeeae0` no material mais duro (aço, gema, cristal);
   - Luz refletida sutil e fria na borda oposta do metal forjado.
6. **Dithering apenas em áreas grandes (`32 px+`):** use padrão ordenado (`bayer4`) apenas em bandas de transição de céu, piso ou aura; nunca polua sprites pequenos com xadrez aleatório.

## Checklist de Verificação

- A fonte principal está fixa em um só lado?
- As sombras mudam de temperatura/matiz em vez de serem cinzas mortos?
- Existe *banding* (faixas paralelas de mesma largura abraçando a borda)?
- Há pixels semitransparentes vazando fora dos efeitos previstos?

## Referências

- [`02-shading-and-light.md`](../pixel-art-2d-governance/references/rules/02-shading-and-light.md)
- [`22-materials-hard.md`](../pixel-art-2d-governance/references/rules/22-materials-hard.md)
- [`23-materials-soft.md`](../pixel-art-2d-governance/references/rules/23-materials-soft.md)
- [`24-lighting-scenarios.md`](../pixel-art-2d-governance/references/rules/24-lighting-scenarios.md)
- [`72-3d-forms.md`](../pixel-art-2d-governance/references/rules/72-3d-forms.md)
