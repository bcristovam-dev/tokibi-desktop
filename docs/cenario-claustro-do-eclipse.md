# Claustro do Eclipse

O Claustro é uma pintura aérea de um pátio medieval. Arcos quebrados, hera cor de vinho e velas delimitam a moldura da cena. O piso escuro deixa espaço para os nomes dos ícones, e o medalhão de pedra faz alusão ao eclipse.

## Movimento no desktop

- A bruma atravessa o pátio. O brilho de três velas oscila em ritmos diferentes sobre a pintura.
- Os grupos recebem plataformas de pedra escura com bordas em vinho. A partir de dois ícones, o terreno ganha uma vela. Grupos com quatro ou mais ganham uma segunda.
- Ao arrastar, o Explorer mantém o controle do ícone. O Tokibi projeta o terreno durante o movimento e mantém os títulos ligados ao layout confirmado.
- Os limites são de 24 FPS no desktop e 16 FPS na prévia para a animação ambiental. O canvas ambiental tem até 896 × 504 e o de terreno, até 1152 × 648. O terreno deixa de redesenhar em repouso, e a redução de movimento mantém a cena estática entre alterações do layout.

## Arte e exportação

A ferramenta integrada de geração de imagens criou a pintura de 1672 × 941. O JPEG padrão tem 308 KB. A variante QHD de 2560 × 1440 tem 553 KB e é um redimensionamento da mesma pintura. O catálogo usa uma miniatura de 480 × 270. A textura de pedra é uma amostra da própria pintura em 512 × 512 e tem 40 KB.

As versões foram exportadas com o script de cenários. A textura usa a amostra de origem em `527,398,481,481` (x, y, largura e altura). [Script](../skills/tokibi-wallpaper-scenes/scripts/Export-SceneAssets.ps1) · [JPEG padrão](../apps/windows/frontend/public/scenes/cloister.jpg) · [QHD](../apps/windows/frontend/public/scenes/cloister-qhd.jpg) · [Miniatura](../apps/windows/frontend/public/scenes/cloister-thumb.jpg) · [Textura](../apps/windows/frontend/src/assets/cloister-stone.jpg)

Prompt da pintura em inglês.

> Create an original 16:9 full-screen desktop wallpaper, an eerily beautiful abandoned medieval gothic cloister at the hour of an eclipse, called Claustro do Eclipse. Camera is almost vertical looking DOWN to the ground (about 80–90 degrees down), like a bird's-eye view through a missing roof. The image contains no visible horizon, skyline or sky. Paint a vast quiet courtyard of coal-black slate walls, deeply worn bluestone and dark moss; silver-gray pointed masonry arches, broken quatrefoil tracery, and scattered burnt burgundy foliage frame the upper, left and right edges of the image. The open paving dominates the middle and bottom 65 percent including wide quiet charcoal-gray areas to place desktop icons. A single faded, broken circular tracery medallion is engraved into the floor near x=72%, y=38%, smaller than one-fifth of the canvas. Place two to four tiny pools of candle glow near the peripheral cloister walkways, amber and dark wine-red; do not fill the image with lights. A thin low ribbon of blue-gray ground mist slips through the cloister, darkest near the sides. Use old-world romantic dark gothic fantasy environment painting, matte hand-painted stone with clear brush grain, crushed plum shadows, blue charcoal, restrained faded wine velvet and antique brass. Locally readable forms even in the dark, realistic painterly texture. An original composition suitable for a calm desktop with moderate contrast, no people, no horror gore, no monsters, no text, no logos, no UI, no frame, no pixel art, no faux vector geometry. The result must be clearly seen from above, with roofless perimeter arches seen as broken low walls from overhead, not an eye-level view into a cathedral.
