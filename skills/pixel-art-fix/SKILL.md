---
name: pixel-art-fix
description: Itera e corrige com precisão cirúrgica sprites, bordas 9-slice, contrastes ou cenas já existentes sem quebrar ou redesenhar o que já foi aprovado pelo usuário.
---

# Corrigir e Iterar Sem Destruir o Que Funciona (`pixel-art-fix`)

Editar arte existente tem um risco próprio: mexer em algo que ninguém pediu e estragar partes aprovadas. Trave o escopo da mudança exatamente no problema relatado.

## Procedimento

1. **Inspecionar antes de mexer:** abra o preview atual (`read_file`), leia o código exato em `tools/` e o CSS/TS associado para achar a causa raiz real (ex.: downscale `24 → 20` descartando `1 px` de borda, entalhe `48×48` repetindo pontinhos no `round`, baixo contraste ícone/botão).
2. **Isolar o escopo da alteração:** altere apenas a função do sprite apontado, a variante `9-slice` afetada ou o seletor CSS exato; mantenha os demais sprites, textos e contratos intocados.
3. **Traduzir pedidos subjetivos com critério técnico:**
   - *"Mais brilho / destaque"* → realce especular de chanfro, varredura diagonal sutil nos atos centrais ou halo controlado no estado ativo.
   - *"Muito carregado nas bordas"* → limpar trechos centrais repetitivos `9-slice` e remover caixas concêntricas excedentes mantendo a moldura única principal.
   - *"Ícone cortado / estranho"* → checar razão de escala `1:1` no CSS vs PNG e desenhar arcos em matriz exata sem *jaggies*.
   - *"Ícone some no botão"* → trocar a paleta do ícone para valor oposto de alto contraste (ex.: Osso `#eeeae0` + Ouro `#f0ae60` em botão carmesim).
4. **Verificar o resultado antes/depois:** regenere previews `.png` + `.gif`, abra visualmente e confirme que nenhuma região não relacionada sofreu regressão.

## O Que Não Fazer

- Não redesenhar do zero um módulo aprovado inteiro por causa de um defeito pontual.
- Não inventar melhorias não solicitadas em outros ícones já aprovados pelo usuário.
- Não afrouxar asserts de teste ou quebrar contratos de camada (`img[data-social-icon]`, `HWND` bounds).

## Referências

- [`07-review-checklist.md`](../pixel-art-2d-governance/references/rules/07-review-checklist.md)
- [`92-generated-art-tells.md`](../pixel-art-2d-governance/references/rules/92-generated-art-tells.md)
