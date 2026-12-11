---
name: pixel-art-concept
description: Antes de desenhar personagens, objetos, interfaces ou cenários do zero, define a especificação visual (PixelSpec), storyboard em 4 atos e leitura fiel de referências sem reamostragem borrada.
---

# Conceito, `PixelSpec` e Storyboard (`pixel-art-concept`)

Desenhar do nada tentando inventar silhueta, pose, câmera, paleta e pixel ao mesmo tempo gera resultados fracos. Separe o projeto em duas etapas: **concepção estrutural (`PixelSpec`)** e **interpretação pixel a pixel (`pixel-art-draw`)**.

> **Regra de ouro:** uma referência visual orienta proporção, pose e massas de cor — ela **nunca** deve ser simplesmente reduzida por interpolação (`bilinear`/`bicubic`) sobre o canvas final.

## Procedimento

1. **Partir do brief fechado (`pixel-art-brief`):** canvas `W×H`, paleta fixa, vista, direção de luz e destino já devem estar definidos.
2. **Escrever a especificação do conceito (`PixelSpec`):**
   - **Sujeito / Cenário:** o que é, atmosfera (*Dark Fantasy* Preto Notch) e ação do quadro `0` ao último quadro.
   - **Silhueta & Âncoras:** bounding boxes em pixels de destino (`[x0, y0, x1, y1]`) para os `2` ou `3` formatos principais que precisam ler em `1:1`.
   - **Planos & Valores (para cenas/cenários):** bloqueio em miniatura (`1/6` a `1/10` da cena) separando fundo distante, plano médio e primeiro plano/foco em `3` faixas de valor antes de colorir.
   - **Papéis de Paleta:** lista exata de hexadecimais por material (contorno `#060709`, metal, osso, acento ativo).
   - **Roteiro de Animação (`4` atos):** quadro de antecipação (`0%–24%`), ação/ápice (`25%–54%`), ressonância (`55%–79%`) e retorno suave (`80%–99%`).
   - **Desvios intencionais:** o que é simplificado ou omitido deliberadamente para manter legibilidade em baixas resoluções (ex.: detalhes menores que `1 px`).
3. **Se houver imagem de referência externa ou gerada:**
   - Leia e mapeie proporções e massas para a paleta oficial do Tokibi (modelos externos geram dezenas de cores próximas — nunca copie pixels diretos sem reduzir à rampa controlada).
   - Compare lado a lado durante o desenho até que restem apenas os desvios intencionais listados no `PixelSpec`.
4. **Entregar para `pixel-art-draw` / `pixel-art-animate`.**

## Referências

- [`03-silhouette-and-form.md`](../pixel-art-2d-governance/references/rules/03-silhouette-and-form.md)
- [`36-character-design.md`](../pixel-art-2d-governance/references/rules/36-character-design.md)
- [`37-views-and-directions.md`](../pixel-art-2d-governance/references/rules/37-views-and-directions.md)
- [`91-composition-and-scenes.md`](../pixel-art-2d-governance/references/rules/91-composition-and-scenes.md)
