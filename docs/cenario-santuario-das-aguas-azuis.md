# Santuário das Águas Azuis

Primeiro cenário pintado do Tokibi Desktop. A câmera olha quase na vertical para um santuário inundado. As ruínas nas bordas e a ilha com uma árvore emolduram uma área de água mais escura para acomodar os ícones. Use essa composição aérea como ponto de partida para os próximos cenários.

## Como o cenário é desenhado

- O WebView2 usa o JPEG de 1672 × 941 até 1920 × 1080 e a variante de 2560 × 1440 em resoluções maiores. O host escolhe pela largura e altura físicas do monitor principal, inclusive após uma mudança de resolução. QHD é a resolução máxima da arte distribuída. O catálogo usa uma miniatura de 480 × 270.
- O módulo compartilhado `scene-motion.js` desenha nove reflexos curtos sobre a água. Cada reflexo tem uma fase e uma duração próprias. Ele desaparece antes de se repetir, então a cena segue em movimento sem reiniciar junto.
- O desktop tem limite de 24 quadros por segundo. A prévia tem limite de 16. A animação usa uma superfície de no máximo 896 × 504, inclusive em monitores com alta densidade de pixels.
- Pausa, redução de movimento, troca de tema e documento oculto cancelam os quadros. O canvas volta para 1 × 1 e a imagem continua visível quando o tema permanece selecionado.
- Os reflexos são posicionados nas coordenadas da pintura e acompanham o recorte da imagem. Os rótulos dos grupos continuam acima da arte.

## Terreno que acompanha os ícones

Cada grupo ganha um piso de pedra recortado pelos retângulos dos ícones. A margem inclui água rasa, fragmentos de pedra e luzes azuis que aparecem conforme o grupo cresce. Ícones isolados recebem áreas menores. Ao juntar ou separar grupos, o contorno se ajusta, e os trechos que perderam seus ícones desaparecem.

Durante um arraste, o host projeta a posição do ícone sob o ponteiro no monitor principal. O Explorer continua responsável pelo arraste e pela posição final. Os títulos usam apenas o layout confirmado. Quando vários ícones são movidos juntos, a projeção acompanha o ícone sob o ponteiro e o terreno acomoda todo o grupo após o Explorer concluir o movimento. O host identifica a janela sob o ponteiro com [WindowFromPoint](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-windowfrompoint) e confere se ela pertence à mesma janela raiz que os ícones.

O terreno usa uma segunda superfície de até 1152 × 648 (cerca de 2,85 MiB por buffer). Ela redesenha a até 24 quadros por segundo enquanto o contorno muda e para quando o layout estabiliza. A redução de movimento aplica o novo terreno de uma vez. O simulador na janela do Tokibi também usa essa camada.

O piso usa um JPEG reutilizável de 512 × 512 (52 KB em disco), carregado quando há terreno para desenhar. As pedras nas margens são desenhadas sobre a textura. Uma plataforma que começa a desaparecer conserva sua transição quando novos movimentos do ponteiro chegam.

O JPEG padrão decodificado ocupa aproximadamente 6 MiB em RGBA. A variante QHD de 477 KB em disco ocupa cerca de 14,1 MiB em RGBA. Ela foi redimensionada a partir da pintura original de 1672 × 941 e conserva seu nível de detalhe. Uma superfície RGBA de 896 × 504 ocupa aproximadamente 1,7 MiB por buffer em qualquer resolução. Esses números descrevem os recursos da cena. O consumo do processo também inclui o WebView2, suas superfícies e o helper.

## Medição de desenvolvimento

Antes da variante QHD, uma amostra no monitor principal pela rota `Progman` registrou 86,5 MiB de memória privada residente para o helper e seus processos do WebView2 com o Santuário ativo. Pausado, o conjunto ficou em 86,3 MiB. O estudo Scriptorium registrou 92,0 MiB em uma execução separada. São amostras curtas do wallpaper e excluem a janela de configuração. A verificação da frequência, da pausa e da troca de tema foi feita separadamente no navegador com uma ponte de mensagens simulada.

O host carrega a página, o JPEG e o módulo de animação por um [mapeamento local do WebView2](https://learn.microsoft.com/microsoft-edge/webview2/concepts/working-with-local-content#loading-local-content-by-using-virtual-host-name-mapping).

## Arte original

A textura `apps/windows/frontend/src/assets/sanctuary-stone.jpg` foi criada com a ferramenta integrada de geração de imagens. Para uso no app, foi redimensionada e espelhada para suavizar a repetição.

Prompt da textura em inglês.

> Square seamless texture tile for the top surface of a tiny abandoned flooded gothic sanctuary in a desktop wallpaper. True orthographic view from directly above, flat ground only, edge-to-edge, same softly hand-painted matte fantasy environment art as mossy medieval blue-gray slate ruins by a dark teal pool. Irregular interlocking broad blue-gray flagstones of varied sizes and shapes, broken corners, delicate hairline cracks, dark tight grout and small muted moss along some joints. Coarse painterly brush texture, gently legible stone highlights, very restrained contrast so white icon names remain legible. Neutral diffuse lighting without cast shadows, slightly desaturated deep steel blue, blue green and subdued forest moss. Broad even density across every part of the square, no major feature or central motif, no grate or pattern of regular square tiles, no typography, no wallpaper mockup, no edges or borders, no water line, no objects or props. Please make opposite edges visually tile without conspicuous seams. One single reusable game environment surface material.

A pintura foi gerada com a ferramenta integrada de geração de imagens. Os anexos orientaram a vista de cima, a iluminação e a paleta. O JPEG principal e a miniatura ficam em `apps/windows/frontend/public/scenes`.

Prompt final em inglês.

> Create an original premium landscape wallpaper asset for Tokibi Desktop called Santuário das Águas Azuis. Wide 16:9 desktop composition. Absolutely aerial: camera looks almost straight downward (about 80–90 degrees down), like a bird's eye view into flooded gothic ruins, with no sky, no horizon, no eye-level walls, and only small visible sides on broken masonry. Paint an ancient open-roof stone sanctuary reclaimed by a deep cerulean and muted turquoise pool. Dark blue slate, teal, moss and fine strokes in the stone. Wet roofless gothic stone terraces approach from the top edge and hug the far left and far right margins; provide a continuous broad unobstructed body of blue water across the middle and bottom two-thirds. Place a small low stone islet with a modest moss-green tree around x=67%, y=36%; reserve x=40–60%, y=52–88% as quiet relatively flat dark blue water. Gentle painted caustics under the water, paler just off the edges; quiet depth gradients. Stone paving seen from above, shattered semicircular tracery, soft blue-lit niches, controlled glimmers, and a few fine luminous turquoise pinpoints. Moody and tranquil with a carefully readable desktop background, matte detailed painterly brush texture and deliberate tonal separation, dark perimeter with moderate contrast so desktop icons can stand out. Polished illustrated fantasy environment art, natural painterly surfaces, clean forms, no pixel art, no chunky vector shapes, no people, no text, no logos, no user interface, no frame. Aim for horizontal landscape across the full canvas. The contemporary references are mood ideas (cavern blue, overgrown gothic, overhead painted water); compose new original scenery.
