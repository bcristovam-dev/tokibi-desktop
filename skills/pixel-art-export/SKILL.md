---
name: pixel-art-export
description: Exporta ativos Pixel Art 2D determinísticos 1:1 para produção em apps/windows/assets/ (sprite sheets verticais, painéis 9-slice e GIFs sem dithering) conectando testes IHDR e documentação.
---

# Exportar Ativos Prontos para Produção (`pixel-art-export`)

Somente exporte para `apps/windows/assets/` após aprovação explícita do usuário nos previews `.png` e `.gif` em `previews-pixel-arts/<projeto>-arts/`.

## Checklist Antes da Exportação

1. **Revisão aprovada (`pixel-art-review`):** zero defeitos *BLOCKING* nos previews `.png` e `.gif`.
2. **Sem reuso de saída antiga como entrada:** o script `tools/build_<modulo>_fantasy_assets.py` deve gerar `100%` dos ativos de forma determinística a partir das fontes/funções canônicas de preview.
3. **Separação estrita de repositório:** previews `.png` e `.gif` permanecem na subpasta dedicada `previews-pixel-arts/<projeto>-arts/` (e cópia local em `previews/<projeto>/` quando acompanhados por `*-preview.html`), fora do bundle Windows, enquanto spritesheets, `9-slice` e cenas modulares de produção vão para `apps/windows/assets/<modulo>-dark-fantasy/`. Capturas e logs de teste ficam em `target/<projeto>/`.

## Formatos e Regras Técnicas no Tokibi

- **Sprite sheets animados:** concatenação vertical `W × (H * N)` em PNG RGBA `1:1` (ex.: `20×(20*16)`, `24×(24*18)`, `32×(32*24)`, `128×(128*16)`), correspondendo exatamente às variáveis CSS `--*-frames` e `@keyframes` com deslocamento em **`px` negativos exatos** (`calc(size * frames * -1)` em `steps(N)`).
- **Molduras e botões `9-slice`:** tiles `36×36` ou `48×48 px` em `1:1` com `border-image-slice` exato e `stretch` ou `round` limpo.
- **GIFs de aprovação:** quantização `FASTOCTREE` com **`Image.Dither.NONE`** sobre fundo `#060709` e `loop=0`, garantindo zero pontilhado artificial.
- **Validação final obrigatória:**
  1. Rodar `python tools/build_<modulo>_fantasy_assets.py`.
  2. Adicionar/atualizar teste unitário `apps/windows/tests/<modulo>-dark-fantasy.test.mjs` conferindo cabeçalhos `IHDR`, hidratação no JSDOM e `prefers-reduced-motion: reduce`.
  3. Rodar `npm.cmd run build` e `npm.cmd run test:unit` em `apps/windows/` e atualizar `docs/arquitetura/`, `CHANGELOG.md`, `DEV_DIARY.md` e `HANDOFF.md`.

## Referências

- [`07-review-checklist.md`](../pixel-art-2d-governance/references/rules/07-review-checklist.md)
- [`83-ui-and-icons.md`](../pixel-art-2d-governance/references/rules/83-ui-and-icons.md)
- [`../pixel-art-2d-governance/SKILL.md`](../pixel-art-2d-governance/SKILL.md)
