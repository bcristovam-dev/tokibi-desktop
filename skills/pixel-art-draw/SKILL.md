---
name: pixel-art-draw
description: Desenha sprites e cenas Pixel Art 2D da silhueta ao pixel final: bloqueio de forma, validação de leitura 1:1, separação de materiais, sombreamento, contorno limpo e auditoria sem jaggies ou doubles.
---

# Desenhar da Silhueta ao Pixel Final (`pixel-art-draw`)

A ordem de construção importa mais que o acabamento: detalhes adicionados sobre uma silhueta ruim apenas escondem defeitos estruturais e custam o dobro para corrigir.

## Procedimento em Etapas

1. **Consultar regras do assunto:** antes de escrever o gerador ou matriz de pixels, leia os arquivos correspondentes em `../pixel-art-2d-governance/references/rules/` (silhueta, linhas/curvas, UI/ícones, arquitetura ou composição de cena).
2. **Bloquear a silhueta em uma cor chapada:**
   - Para sprites até `32×32`, prefira matriz explícita de pixels / desenho geométrico pixel-perfect em vez de formas anti-aliased ou primitivas mal amostradas.
   - Em **cenas e cenários**, bloqueie primeiro as `3` faixas de valor (`longe / meio / perto` em miniatura) marcando horizonte (`33–45%` ou `55–65%`, nunca `50%` exato) e zonas calmas sem ruído.
3. **Validar a silhueta imediatamente em `1:1`:**
   - Pergunte: *a forma é reconhecível apenas pelo recorte plano?*
   - Procure tangentes acidentais (membros fundidos ao tronco, quina encostando em texto, bico separado do balão) e simetria artificial de estátua.
4. **Separar os materiais em cores-base chapadas:** metal, osso, madeira, pedra, vidro, esmeralda, azul elétrico — ainda sem brilho especular.
5. **Sombrear (`pixel-art-shade`):** um passo de sombra *hue-shifted* respeitando o volume, um passo de luz na direção principal e luz refletida opcional apenas onde o material pedir.
6. **Aplicar contorno consistente (`outline`):**
   - No padrão Tokibi, utilize contorno `1 px` em `#060709` ou contorno seletivo escurecido por material; remova *doubles* (dois pixels L formando degrau duplo num canto diagonal) e *jaggies* (sequências irregulares `2-1-3-1` em arcos).
7. **Proteger textos e escala final:** nunca redimensione PNG `24×24` para `20×20` no CSS; gere na resolução nativa `1:1` exata que será exibida na interface.

## Referências

- [`03-silhouette-and-form.md`](../pixel-art-2d-governance/references/rules/03-silhouette-and-form.md)
- [`04-outlines-and-edges.md`](../pixel-art-2d-governance/references/rules/04-outlines-and-edges.md)
- [`10-lines-and-curves.md`](../pixel-art-2d-governance/references/rules/10-lines-and-curves.md)
- [`11-clusters-and-noise.md`](../pixel-art-2d-governance/references/rules/11-clusters-and-noise.md)
- [`83-ui-and-icons.md`](../pixel-art-2d-governance/references/rules/83-ui-and-icons.md)
- [`91-composition-and-scenes.md`](../pixel-art-2d-governance/references/rules/91-composition-and-scenes.md)
