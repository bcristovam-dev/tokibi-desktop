---
name: pixel-art-palette
description: Escolhe, constrói rampas com rotação de matiz (hue-shifting), valida contraste de valor em escala de cinza e limpa paletas fragmentadas em ativos Pixel Art 2D.
---

# Escolher, Construir e Reparar Paletas (`pixel-art-palette`)

O que separa Pixel Art 2D profissional de gradientes automáticos é o **controle de rampas com rotação de matiz (*hue-shifting*)** e **contraste de valor**.

## 1. Escolha de Paleta

1. **Consistência de projeto (prioridade máxima no Tokibi):** ao integrar módulos (`Foco`, `Ritual`, `Skills`, `Social`, `Navegação`), siga a paleta *Tokibi Notch Black* (`#060709`, `#090a0d`, `#0c0e13`, `#12161e`, `#58d6a0`, `#59aaff`, `#c49c5e`, `#eeeae0`) e herde os tons exatos dos módulos irmãos.
2. **Referências clássicas:** [`references/knowledge/palettes.json`](../pixel-art-2d-governance/references/knowledge/palettes.json) reúne presets como PICO-8 (`16` cores) e Game Boy caso um sub-projeto peça paleta retrô estrita.

## 2. Construção de Rampas (`3–5` tons por material)

- **Sombras** giram para matizes mais **frios** (azul/ardósia/violeta profundo controlado) e reduzem saturação levemente.
- **Luzes** giram para matizes mais **quentes** (âmbar/ouro/osso especular) com leve ganho de claridade.
- **Reúso inteligente:** compartilhe o tom mais escuro (`#060709` / `#090a0d`) entre vários materiais — isso unifica o conjunto e enxuga a contagem total de cores.
- **Cenas (`91-composition-and-scenes.md`):** misture planos distantes na direção da neblina/fundo atmosférico (`0% → 25% → 50% → 75%`) reduzindo contraste do fundo para que a camada interativa sempre salte à frente.

## 3. Checagem de Contraste e Limpeza

- **Teste de escala de cinza:** se as formas desaparecem ou se fundem quando dessaturadas, a diferença de valor (*luminância*) está próxima demais — nenhuma troca de matiz salva baixo contraste de valor.
- **Limpeza de cores repetidas (`ΔE < 3`):** evite dezenas de marrons ou cinzas quase idênticos vindos de gradientes automáticos; consolide para a rampa fechada sem deixar o volume chapado.

## Referências

- [`01-palette-and-color.md`](../pixel-art-2d-governance/references/rules/01-palette-and-color.md)
- [`20-color-for-pixel-art.md`](../pixel-art-2d-governance/references/rules/20-color-for-pixel-art.md)
- [`21-limited-and-platform-palettes.md`](../pixel-art-2d-governance/references/rules/21-limited-and-platform-palettes.md)
- [`palette-smith.md`](../pixel-art-2d-governance/references/agents/palette-smith.md)
