---
name: pixel-art-rig
description: Estrutura sprites, personagens e interfaces Pixel Art 2D em camadas isoladas e portas explícitas antes da animação, impedindo colisão entre molduras, rótulos PT-BR, selos e partículas.
---

# Estruturar Camadas e *Rig* Antes de Animar (`pixel-art-rig`)

Pixels achados em uma única camada obrigam a redesenhar tudo quadro a quadro. Planeje a pilha de camadas e as máscaras de proteção antes de iniciar o loop.

## Padrão de Camadas para Personagens e Props

De baixo para cima (o mais próximo da câmera sobrepõe o mais distante):

1. `shadow` (contato com o chão / base da cena)
2. `leg-far` / `arm-far` / `cape-back` (parcialmente ocluídos para vender profundidade)
3. `torso` / `core`
4. `head` / `emblem`
5. `leg-near` / `arm-near` / `weapon` / `fx-front`

- Mantenha `1–2 px` de sobreposição nas juntas ao mover partes entre quadros para não abrir frestas quando o membro rotacionar ou deslizar.

## Padrão de Camadas para UI e Cards do Tokibi

Separação funcional estrita em `px` inteiros até `2K`:

1. **Camada de Cena / Fundo (`#090a0d`):** cenários e portais ficam sempre atrás sem invadir área nativa (`HWND` WebView2) ou controles.
2. **Auras VFX:** orbitam o contorno externo ou o vão reservado sem colidir com placas adjacentes.
3. **Moldura (`Frame + class/` ou `9-slice`):** extração limpa alinhada com margem segura interna (`slice` exato `1:1`).
4. **Sprite Animada (`16–24q`):** centralizada dentro da abertura da moldura.
5. **Máscara Protegida de Texto PT-BR / Selos (`0/5`):** região intocável que jamais sofre brilho ou deslocamento entre quadros.

## Referências

- [`06-layers-and-rigging.md`](../pixel-art-2d-governance/references/rules/06-layers-and-rigging.md)
- [`31-anatomy-and-pose.md`](../pixel-art-2d-governance/references/rules/31-anatomy-and-pose.md)
- [`83-ui-and-icons.md`](../pixel-art-2d-governance/references/rules/83-ui-and-icons.md)
- [`rig-builder.md`](../pixel-art-2d-governance/references/agents/rig-builder.md)
