---
name: pixel-art-new
description: Inicializa canvas RGBA 1:1, orçamento de cores, margens seguras de animação e estrutura de camadas antes de começar qualquer sprite, ícone, moldura 9-slice ou cena.
---

# Configurar Canvas, Camadas e Orçamento (`pixel-art-new`)

Erros de setup custam caro depois: canvas pequeno demais corta braços/partículas em animação; paleta solta gera dezenas de tons redundantes. Defina os quatro pilares no início.

## Procedimento

1. **Definir dimensões `1:1` reais com folga de movimento:**
   - Deixe margem de `2–4 px` nas bordas para contorno `#060709` e partículas sem que o sprite encoste no limite do quadro.
   - Para jogos/tiles ou `9-slice`: trabalhe em múltiplos inteiros (`16×16`, `20×20`, `24×24`, `32×32`, `36×36`, `48×48`, `64×64`, `128×128`).
2. **Configurar modo RGBA nítido (zero anti-aliasing):**
   - Nunca aplique suavização (`Image.Resampling.BILINEAR`/`LANCZOS`) ao criar sprites ou pranchas; use sempre `NEAREST`.
3. **Travamento da paleta antes do preenchimento:**
   - Utilize os tokens da paleta *Tokibi Notch Black* (`#060709`, `#090a0d`, `#0c0e13`, `#12161e`, `#58d6a0`, `#59aaff`, `#c49c5e`, `#eeeae0`) e rampas enxutas de `3–5` tons por material (ver `pixel-art-palette`).
   - Consulte também presets de referência em [`references/knowledge/palettes.json`](../pixel-art-2d-governance/references/knowledge/palettes.json) quando prototipar estilos específicos.
4. **Separar camadas funcionais desde o quadro `0`:**
   - `base / silhouette` → `materials` → `shading` → `outline` → `vfx / light` (para UI, manter rótulo/texto em camada protegida imutável).

## Referências

- [`01-palette-and-color.md`](../pixel-art-2d-governance/references/rules/01-palette-and-color.md)
- [`06-layers-and-rigging.md`](../pixel-art-2d-governance/references/rules/06-layers-and-rigging.md)
