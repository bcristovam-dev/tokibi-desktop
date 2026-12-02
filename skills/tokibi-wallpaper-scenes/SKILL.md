---
name: tokibi-wallpaper-scenes
description: Crie ou refine cenários pintados e interativos para o Tokibi Desktop no Windows, da direção de arte ao wallpaper do Explorer. Use em pedidos de novos mundos, animação ambiental, terrenos que seguem ícones ou adaptação até QHD.
---

# Cenários do Tokibi Desktop

Use o projeto independente Tokibi Desktop. Confirme a raiz pelo diretório `apps/windows` e pelo README do projeto. O Tokibi Dock AI serve como referência visual da moldura.

## Direção de arte e recursos

- Componha a cena sempre olhando de cima para o chão. Reserve áreas de contraste moderado para a leitura dos ícones. Use pintura digital e uma composição original. Aproveite referências para câmera, clima e comportamento. Use a geração de imagens integrada quando precisar de uma nova pintura.
- Defina um identificador estável do tema e duas ou três características que o distingam. Escolha um movimento ambiental discreto e elementos de terreno que façam sentido naquela cena. Ajustes artísticos em um tema existente devem preservar o identificador e as preferências.
- Prepare JPEG padrão, QHD (2560 × 1440) e miniatura (480 × 270) a partir da mesma pintura. No Windows, use [Export-SceneAssets.ps1](scripts/Export-SceneAssets.ps1). Informe quando QHD for um redimensionamento. Se a cena pedir textura de terreno, uma pequena amostra reutilizável basta.

## Implementação

- Reutilize o motor de movimento, a superfície de terreno e os controles de pausa e movimento reduzido. Mantenha o fundo composto como arte estática. Preserve os limites atuais de 24 FPS no wallpaper, 16 FPS na prévia, 896 × 504 para efeitos ambientais e 1152 × 648 para o terreno. O terreno para de redesenhar quando as posições estabilizam.
- Os ícones pertencem ao Explorer. Use a geometria da área de trabalho para a projeção durante o arraste. Derive grupos e títulos apenas das posições confirmadas. Preserve cliques e arrastes do Windows e o armazenamento apenas de títulos e suas âncoras.
- Para integrar um tema ao app e ao wallpaper real, siga [o mapa de integração e verificação](references/integracao-windows.md).
