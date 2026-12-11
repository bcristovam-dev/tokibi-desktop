---
name: pixel-art-studio
description: Porta de entrada e direção completa de Pixel Art 2D no Tokibi (sprites, cenas, cenários, UI, ícones e animações). Decide a cadeia de skills, os especialistas e os arquivos `references/rules/*.md` aplicáveis antes da produção em `tools/build_*.py` e `previews-pixel-arts/`.
---

# Direção Completa de Pixel Art 2D (`pixel-art-studio`)

As demais skills `pixel-art-*` executam uma etapa específica com precisão. Esta skill decide **quais** etapas o pedido exige, **em que ordem** executá-las e **quais regras técnicas** de [`.agents/skills/pixel-art-2d-governance/references/rules/`](../pixel-art-2d-governance/references/rules/README.md) devem ser lidas antes de colocar qualquer pixel.

> **Adaptação ao Tokibi:** no repositório Tokibi Dock AI, a produção determinística acontece via scripts Python em `tools/build_*.py`, gerando pranchas `.png` + `.gif` em **subpasta dedicada por escopo** dentro de `previews-pixel-arts/<projeto>-arts/` (sem misturar em `pixel-art-dark-fantasy/` nem gravar `.html` em `previews-pixel-arts/`). Se houver simulador/preview HTML associado, grave-o em `previews/<projeto>/<nome>-preview.html` (espelhando os ativos necessários para abertura local) e exporte sprites `1:1` de produção apenas para `apps/windows/assets/`. Capturas headless e scripts temporários devem permanecer no repositório (`target/<projeto>/` e `apps/windows/tests/`), nunca no `scratch` externo.

---

## Procedimento padrão (Ordem que mantém erros baratos)

1. **Ler o contexto existente (`apps/windows/assets/` + `docs/arquitetura/` + `tools/`):** antes de desenhar qualquer elemento novo, verifique dimensões reais, paleta *Tokibi Notch Black* (`#060709` contorno, `#090a0d` poço, `#0c0e13`/`#12161e` cartões, `#58d6a0` Verde Esmeralda, `#59aaff` Azul Elétrico, `#c49c5e` Bronze, `#eeeae0` Osso Especular) e módulos já migrados.
2. **Classificar o pedido** na tabela de roteamento abaixo e registrar a cadeia antes de começar.
3. **Alinhar decisões de uma só vez (`pixel-art-brief`):** para pedidos abertos (novo módulo, personagem, cena ou cenário), feche tamanho do canvas, paleta, vista, direção da luz, contorno, tipo de **Scene** viva e destino em uma única entrega clara.
4. **Projetar antes de desenhar (`pixel-art-concept`):** crie o roteiro visual, especificação (`PixelSpec`) e roteiro em `4` atos antes de codificar a geração dos quadros. Para telas/módulos completos, inclua sempre **Cenas vivas** (`.png` + `.gif`).
5. **Consultar as regras de assunto (`references/rules/*.md`):** abra `2` ou `3` fichas temáticas relevantes na tabela *Regras por Assunto* abaixo antes de escrever código de pixel art.
6. **Executar em camadas isoladas e verificar visualmente (`look` / `read_file`):** gere em `previews-pixel-arts/` tanto as pranchas **`.png`** (escala `1:1`, `3×` e quadros-chave) quanto os **`.gif` em loop real**, inspecionando as imagens geradas com olho crítico (*Pixel Critic*).
7. **Iterar por correção cirúrgica (`pixel-art-fix`) e validar (`pixel-art-review`):** ao corrigir um achado visual ou de contraste, preserve o que já funciona sem redesenhar tudo. Só exporte para `apps/windows/assets/` (`pixel-art-export`) após aprovação explícita do usuário.

---

## Tabela de Roteamento

| Tipo de pedido | Cadeia recomendada |
|---|---|
| Novo módulo, personagem, criatura ou cena aberta | `pixel-art-brief` → `pixel-art-concept` → `pixel-art-new` → `pixel-art-palette` → `pixel-art-draw` → `pixel-art-shade` → `pixel-art-animate` → `pixel-art-review` |
| Novo ativo com especificação fechada | `pixel-art-concept` → `pixel-art-new` → `pixel-art-draw` → `pixel-art-shade` → `pixel-art-review` |
| Pixel art a partir de imagem/referência do usuário | `pixel-art-brief` (se tamanho/paleta abertos) → `pixel-art-concept` (leitura PixelSpec) → `pixel-art-draw` → `pixel-art-review` |
| Animação de sprite/relíquia/ícone (`12–24q`) | `pixel-art-concept` (roteiro 4 atos) → `pixel-art-rig` → `pixel-art-animate` → `pixel-art-review` |
| Cenas, cenários, fundos, paralaxe ou tilesets | `pixel-art-brief` → `pixel-art-concept` (thumbnails de valores) → `pixel-art-tileset` / `draw` → `pixel-art-animate` (luz/partículas) → `pixel-art-review` |
| Ajuste de cores ou limpeza de paleta | `pixel-art-palette` → `pixel-art-review` |
| Falta de volume / iluminação chapada | `pixel-art-shade` → `pixel-art-review` |
| Correção pontual em sprite/cena existente | `pixel-art-fix` → `pixel-art-review` |
| Auditoria visual ("isso ficou bom?") | `pixel-art-review` (somente leitura e parecer fundamentado) |
| Exportação definitiva para runtime / testes | `pixel-art-review` → `pixel-art-export` → atualizar `docs/arquitetura/` + testes |

---

## Regras por Assunto (`../pixel-art-2d-governance/references/rules/`)

Antes de desenhar ou animar, leia as fichas correspondentes em [`references/rules/`](../pixel-art-2d-governance/references/rules/README.md):

| Assunto | Fichas obrigatórias |
|---|---|
| Princípios base, qualidade de linha, AA, dither, legibilidade | `00-core-principles.md`, `10-lines-and-curves.md`, `11-clusters-and-noise.md`, `12-anti-aliasing.md`, `13-dithering-and-texture.md`, `14-readability-and-scale.md` |
| Cores, rampas, materiais duros/macios e luz | `01-palette-and-color.md`, `02-shading-and-light.md`, `20-color-for-pixel-art.md`, `21-limited-and-platform-palettes.md`, `22-materials-hard.md`, `23-materials-soft.md`, `24-lighting-scenarios.md` |
| Silhueta, contornos e revisão anti-IA | `03-silhouette-and-form.md`, `04-outlines-and-edges.md`, `07-review-checklist.md`, `92-generated-art-tells.md` |
| Personagens, anatomia, rostos, mãos, roupas, retratos | `30-proportions-by-size.md`, `31-anatomy-and-pose.md`, `32-heads-and-faces.md`, `33-eyes-and-expressions.md`, `34-hands-and-feet.md`, `35-hair-and-clothing.md`, `36-character-design.md`, `37-views-and-directions.md`, `38-portraits.md` |
| Animação (`4` atos, timing, respiração, ataque, subpixel) | `05-animation.md`, `06-layers-and-rigging.md`, `40-timing-and-spacing.md`, `41-idle-and-breathing.md`, `42-walk-and-run.md`, `43-jump-fall-land.md`, `44-attacks-and-impacts.md`, `45-secondary-motion.md`, `46-subpixel-animation.md`, `47-top-down-animation.md` |
| Criaturas, animais e monstros | `50-quadrupeds.md`, `51-animal-gaits.md`, `52-birds-and-flight.md`, `53-small-creatures.md`, `54-monster-design.md` |
| **Cenas, cenários, céus, água, árvores, arquitetura e paralaxe** | **`91-composition-and-scenes.md`**, `60-skies-and-atmosphere.md`, `61-landscapes-and-terrain.md`, `62-parallax-backgrounds.md`, `63-trees-and-foliage.md`, `64-water.md`, `65-ground-rocks-grass.md`, `66-tiles-and-autotiling.md`, `67-architecture-and-interiors.md` |
| Perspectiva, isometria, 3D, props, veículos e rotações | `70-perspective.md`, `71-isometric.md`, `72-3d-forms.md`, `73-props-and-items.md`, `74-vehicles-and-machines.md`, `75-rotation-and-turnarounds.md` |
| Fogo, fumaça, magia, impactos, partículas, clima | `80-vfx-fire-smoke-magic.md`, `81-impacts-and-game-feel.md`, `82-particles-and-weather.md` |
| Interface (`9-slice`), ícones, HUD e fontes bitmap | `83-ui-and-icons.md`, `84-bitmap-fonts.md`, `90-platform-styles.md` |

## Especialistas (`../pixel-art-2d-governance/references/agents/`)

- `palette-smith.md`: definição/validação da paleta e rampas *hue-shifted*.
- `rig-builder.md`: separação de camadas, ancoragens e zero sobreposição entre elementos.
- `animation-director.md`: roteiro em `4` atos, poses-chave e timing não uniforme.
- `pixel-critic.md`: crítica independente e comparativa antes de aprovar/exportar.
