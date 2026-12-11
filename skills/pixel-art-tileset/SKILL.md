---
name: pixel-art-tileset
description: Projeta tiles sem costura (seamless), molduras 9-slice escaláveis, autotiling blob47 e fundos/cenários repetíveis sem linhas visíveis de grade em interfaces ou cenários Pixel Art 2D.
---

# Construir Tilesets, Cenários Repetíveis e `9-Slice` Limpos (`pixel-art-tileset`)

Qualquer elemento que repete — piso de pedra, paredes de um santuário, paisagens em paralaxe ou molduras `9-slice` esticáveis em janelas `2K` — falha imediatamente se a borda direita não continuar perfeitamente na esquerda ou se o trecho central carregar um ponto de alto contraste repetitivo.

## Regras para Tiles *Seamless* e `9-Slice` no Tokibi

1. **Fixe a grade antes de tudo:** `16×16`, `32×32` ou `48×48` (`slice: 12` no Tokibi).
2. **Trecho central limpo em molduras `9-slice`:** nunca coloque rebites, pontinhos brancos ou marcas isoladas dentro da zona esticável (`12..36` de um molde `48×48`); quando o CSS aplicar `round` ou `stretch` ao longo de `1800 px`, esse detalhe se multiplica em fileira ruidosa. Reserve ornamentos e cantoneiras exclusivamente para os `4` cantos fixos (`0..11 px`).
3. **Continuidade borda a borda:** em tiles de cenário/chão, verifique sempre um mosaico `3×3` no preview `.png` antes de aprovar; costuras invisíveis no tile isolado saltam aos olhos quando repetidas `3×3`.
4. **Evite elemento marcante no tile base:** uma pedra clara ou runa forte no centro do tile cria grade artificial repetida; mantenha o tile-base em baixo contraste e reserve variações fortes para tiles variantes esparsos.
5. **Cenários em paralaxe (`62-parallax-backgrounds.md`):** todas as camadas compartilham alinhamento inteiro `NEAREST`; planos distantes usam contraste baixo e clusters menores.

## Referências

- [`66-tiles-and-autotiling.md`](../pixel-art-2d-governance/references/rules/66-tiles-and-autotiling.md)
- [`65-ground-rocks-grass.md`](../pixel-art-2d-governance/references/rules/65-ground-rocks-grass.md)
- [`67-architecture-and-interiors.md`](../pixel-art-2d-governance/references/rules/67-architecture-and-interiors.md)
- [`62-parallax-backgrounds.md`](../pixel-art-2d-governance/references/rules/62-parallax-backgrounds.md)
- [`91-composition-and-scenes.md`](../pixel-art-2d-governance/references/rules/91-composition-and-scenes.md)
