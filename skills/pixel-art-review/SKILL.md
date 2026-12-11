---
name: pixel-art-review
description: Auditoria visual e mecânica Pixel Art 2D antes de aprovar ou exportar ativos: leitura a frio (cold read), checklist anti-AI-tells, inspeção real de PNG/GIF e conferência de escala 1:1.
---

# Revisar e Auditar Antes de Concluir (`pixel-art-review`)

"Pronto" precisa ser comprovado visualmente e nos metadados. Nunca aprove uma entrega sem abrir e inspecionar os arquivos reais gerados em sua subpasta dedicada dentro de `previews-pixel-arts/<projeto>-arts/` (conferindo também que nenhum arquivo novo foi misturado em `pixel-art-dark-fantasy/` ou gravado em `scratch` externo).

## Procedimento (*Pixel Critic*)

1. **Leitura a frio (*Cold Read*):**
   - Abra o `.png` / `.gif` e escreva em uma linha o que uma pessoa que nunca leu o código enxerga imediatamente (e quais são os `3` elementos em que o olho bate primeiro).
   - Se um ícone de botão (ex.: WhatsApp, Limpar sessão) não for reconhecível de imediato em `1:1`, reprove.
2. **Checagens Mecânicas:**
   - Dimensões exatas `1:1` no arquivo exportado iguais às renderizadas no CSS (`20×20` no `20×20`, `24×24` no `24×24` — jamais downscale `24 → 20` que corta bordas de `1 px`).
   - Contagem fechada de quadros (`>= 12` UI/VFX, `16–24` ícones/relíquias/cenas), ausência de erro de assinatura PNG/GIF, deslocamento exato em `px` (`steps(N)`) sem salto entre o último quadro e `Q0`.
3. **Checklist Visual (`07-review-checklist.md` + `92-generated-art-tells.md`):**
   - **Silhueta:** clara mesmo em recorte plano?
   - **Contraste de valor e botão:** o ícone se destaca sobre a cor de fundo do botão (ex.: branco/osso + ouro sobre botão vermelho, nunca vermelho sobre vermelho)?
   - **Luz fixa:** direção única coerente em todo o sprite e entre quadros?
   - **Rampas:** sombras com *hue-shifting* e não apenas cinzas/pretos chapados?
   - **Linhas e contorno:** zero *doubles*, zero *jaggies* em curvas, contorno `#060709` limpo e sem pixels órfãos?
   - **Sem *banding*:** ausência de degraus paralelos acompanhando toda a borda?
   - **Bordas `9-slice` e *Scenes*:** ausência de pontilhados repetidos na faixa esticável, texto/subtítulo jamais cortado nas bordas da cena e zero invasão de áreas nativas (`HWND`).
4. **Relato objetivo:** liste bloqueios (*BLOCKING*), o que foi ajustado e eventuais compromissos intencionais.

## Referências

- [`07-review-checklist.md`](../pixel-art-2d-governance/references/rules/07-review-checklist.md)
- [`92-generated-art-tells.md`](../pixel-art-2d-governance/references/rules/92-generated-art-tells.md)
- [`pixel-critic.md`](../pixel-art-2d-governance/references/agents/pixel-critic.md)
