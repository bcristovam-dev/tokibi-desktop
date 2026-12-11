---
name: pixel-art-animate
description: Projeta ciclos de animação Pixel Art 2D em 4 atos (12 a 24 quadros), poses-chave, timing não uniforme, movimento secundário/subpixel e validação visual via tiras e previews .gif.
---

# Animar Ciclos e *Scenes* Vivas (`pixel-art-animate`)

Uma boa animação em pixel art depende de **poses-chave claras**, **tempo desigual (easing)** e **continuidade de loop** — não de tremer pixels aleatoriamente.

## Diretrizes de Ciclo no Tokibi

- **Botões, VFX de barra e caixas `9-slice` / DAG:** mínimo **`12` quadros** (`steps(12)`).
- **Skills individuais, relíquias, brasões, ferramentas e `scenes`:** entre **`16` e `24` quadros** (`16`, `18`, `20` ou `24` quadros em `4` atos contínuos).
- **Repouso e Acessibilidade:** `Quadro 0` precisa ser limpo e autoexplicativo quando estático e em `@media (prefers-reduced-motion: reduce)`.

## Roteiro Obrigatório em `4` Atos (`0..N-1`)

1. **Ato 1 — Antecipação (`0%–24%`):** recuo sutil (`1 px`), carga rúnica ou respiração preparando o gesto.
2. **Ato 2 — Ação / Ápice (`25%–54%`):** golpe, flash estelar, avanço, corte diagonal ou abertura máxima de luz/chama.
3. **Ato 3 — Ressonância (`55%–79%`):** faíscas ascendentes, eco, vibração secundária em cabelo/capa/chama e pós-imagem dissipando.
4. **Ato 4 — Retorno ao Loop (`80%–99%`):** desaceleração suave convergindo exatamente para a pose e brilho do `Quadro 0` sem salto.

## Boas Práticas Essenciais

- **Poses-chave antes dos intermediários:** valide `contact → down → pass → up` (ou os `4` atos da relíquia) na tira antes de interpolar todos os quadros.
- **Timing não uniforme:** segure poses de contato ou ápice mais tempo e acelere passagens; ritmo idêntico em tudo parece metrônomo mecânico.
- **Movimento pequeno / crescimento:** em deslocamentos menores que `1 px`, use *subpixel shading* (mudando brilho entre pixels adjacentes sem quebrar a silhueta); nunca reamostre um objeto pequeno continuamente para aumentar/diminuir — desenhe em tamanhos inteiros limpos.
- **Validação obrigatória em `.png` + `.gif`:** modelos de visão veem apenas 1 quadro estático num `.gif` em certos leitores; por isso gere **SEMPRE** a tira de quadros-chave no **`.png`** para inspeção `pixel-by-pixel` **E** o arquivo **`.gif` em loop (`Dither.NONE`)** na subpasta dedicada `previews-pixel-arts/<projeto>-arts/` para validar a cadência real em movimento.

## Referências

- [`05-animation.md`](../pixel-art-2d-governance/references/rules/05-animation.md)
- [`40-timing-and-spacing.md`](../pixel-art-2d-governance/references/rules/40-timing-and-spacing.md)
- [`41-idle-and-breathing.md`](../pixel-art-2d-governance/references/rules/41-idle-and-breathing.md)
- [`45-secondary-motion.md`](../pixel-art-2d-governance/references/rules/45-secondary-motion.md)
- [`46-subpixel-animation.md`](../pixel-art-2d-governance/references/rules/46-subpixel-animation.md)
- [`80-vfx-fire-smoke-magic.md`](../pixel-art-2d-governance/references/rules/80-vfx-fire-smoke-magic.md)
- [`82-particles-and-weather.md`](../pixel-art-2d-governance/references/rules/82-particles-and-weather.md)
- [`animation-director.md`](../pixel-art-2d-governance/references/agents/animation-director.md)
