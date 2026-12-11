---
name: pixel-art-brief
description: Transforma pedidos abertos de Pixel Art 2D (sprites, cenas, cenários ou UI) em um brief fechado com tamanho, paleta, vista, luz, contorno, tipo de scene viva e destino antes de desenhar.
---

# Planejar Antes de Desenhar (`pixel-art-brief`)

Desenhar a partir de pedidos vagos sem fixar dimensões, paleta e câmera gera retrabalho caro. Defina o contrato mínimo antes da geração dos pixels.

## Decisões Obrigatórias

| Decisão | Por que não pode ser adiada | Padrão no Tokibi |
|---|---|---|
| **Tamanho base (`1:1`)** | Define o orçamento real de pixels e legibilidade | `20×20`/`24×24` (ícones/botões), `32×32` (relíquias), `64×64` (skills), `128×128+` / `2K` (`scenes` e pranchas) |
| **Paleta** | Escolher depois exige repintura completa | *Tokibi Notch Black* (`#060709`, `#090a0d`, `#0c0e13`, `#12161e`, `#58d6a0`, `#59aaff`, `#c49c5e`, `#eeeae0`) |
| **Vista / Câmera** | Frontal, `3/4`, topo ou corte lateral mudam toda a construção | `3/4` ou frontal simétrica para UI/ícones; 3 planos para cenários |
| **Direção da luz** | Precisa ser fixa em todo o ativo e em todos os quadros | Superior-esquerda (`upper-left`) |
| **Contorno (`outline`)** | Define separação figura/fundo | Contorno absoluto `1 px` em `#060709` ou seletivo sombreado |
| **Scenes vivas** | Dão vida ao módulo e validam estados reais em `.png` + `.gif` | Cena de repouso, cena ativa/invocação e cena de alerta |
| **Destino / Integração** | Define sprite sheet, `9-slice`, `steps(N)`, subpasta de artes e testes IHDR | `previews-pixel-arts/<projeto>-arts/` (e `previews/<projeto>/*-preview.html` se houver HTML) → `apps/windows/assets/<modulo>/` |

## Procedimento

1. **Inspecionar o estado real do módulo:** leia HTML/CSS/TS e scripts existentes em `tools/` para herdar escala e estilo já aprovados.
2. **Fechar o brief com o usuário ou documentar em `docs/arquitetura/`:** evite perguntar padrões óbvios (como luz superior-esquerda); pergunte apenas o que impacta decisão de produto ou composição.
3. **Incluir o plano de `scenes` e `.gif`:** todo novo módulo ou conjunto visual já nasce com o mapeamento das telas, roteiro em `4` atos (`12–24q`) e pranchas `.png` + `.gif`.
4. **Avançar para `pixel-art-concept`:** transforme o brief em especificação de silhuetas, valores e poses-chave antes de escrever os pixels.

## Referências

- [`00-core-principles.md`](../pixel-art-2d-governance/references/rules/00-core-principles.md)
- [`14-readability-and-scale.md`](../pixel-art-2d-governance/references/rules/14-readability-and-scale.md)
- [`30-proportions-by-size.md`](../pixel-art-2d-governance/references/rules/30-proportions-by-size.md)
- [`91-composition-and-scenes.md`](../pixel-art-2d-governance/references/rules/91-composition-and-scenes.md)
