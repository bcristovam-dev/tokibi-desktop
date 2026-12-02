# Enseada do Sonho

Plano de produção para o Tokibi Desktop. O primeiro entregável de arte será um PNG 16:9 para aprovar a composição. A produção das animações e a integração ao wallpaper começam com a imagem aprovada.

## Direção de arte

A cena é uma lagoa tropical protegida, em luz baixa de fim de tarde, vista quase verticalmente. A luz entra pelo canto superior esquerdo. A água começa em turquesa claro sobre a areia e vira azul petróleo no canal. Folhas, rochas, madeira e espuma têm textura de pintura digital. O centro fica calmo o suficiente para ler os nomes dos ícones.

- Os anexos 2 e 5 guiam a câmera, o desenho do litoral e a passagem da areia para água funda.
- O anexo 3 guia a ponte curta de madeira entre duas margens fixas. O anexo 7 orienta as rochas quebradas e a escala das ilhas menores.
- O anexo 4 guia a canoa e a silhueta do viajante dormindo. A nossa canoa será de madeira escura, com uma manta cor de ferrugem, chapéu de palha sobre o rosto e um remo preso pela lateral.
- Os anexos 1 e 6 guiam a variedade das embarcações, a paleta marinha e a fauna. A composição mantém a vista de cima ao longo de toda a tela.

## Mapa do enquadramento

As posições partem do canto superior esquerdo. São alvos aproximados para uma pintura horizontal de 2560 × 1440.

| Região | Posição na tela | Papel na cena |
|---|---|---|
| Costa principal | x 0–36%, y 0–35% | Rocha clara, copa densa, areia e um caminho entrando pela borda esquerda. |
| Ilhota fixa e ponte | x 39–56%, y 8–26% | O caminho continua por uma ponte diagonal curta. A espuma passa entre os apoios e as rochas. |
| Canoa do viajante | Centro inicial em x 59%, y 64% | Foco da composição. Proa inclinada para o alto à esquerda. Comprimento inicial de 240–270 px em QHD, para que pose, chapéu e manta continuem legíveis. |
| Canal da canoa | x 50–68%, y 53–79% | Água abrigada, com uma faixa lisa. A sombra e as ondulações acompanham o casco. |
| Canal dos barcos menores | Alto à direita e junto à borda inferior | Um barco de pesca com vela pequena e um bote de madeira. As rotas ficam longe da canoa e dos apoios da ponte. |
| Fauna e fundo | Rasos à direita e recortes próximos da costa | Grupo de peixes alaranjados em águas protegidas e duas tartarugas perto do recife. Sombras difusas, rochas submersas e marcas de corrente sugerem profundidade. |
| Áreas livres para os ícones | x 12–38%, y 48–82% e x 72–87%, y 49–76% | Água de contraste moderado para que ilhas dinâmicas e rótulos tenham espaço. Essas são áreas sugeridas e os ícones continuam livres para serem movidos. |

## Primeiro PNG para aprovar

1. Faça um esboço com manchas de cor para as costas, o canal da canoa e o espaço dos ícones. Use o esboço como guia de imagem se a geração insistir em colocar céu ou horizonte.
2. Gere a pintura de fundo com praias, vegetação, ponte, água e recife. Reserve o canal da canoa na pintura.
3. Gere a canoa do viajante num recorte separado. Componha a peça provisória sobre o fundo com sombra coerente, mantendo a pessoa inteiramente dentro do casco. Use uma pose simples deitada, com as pernas apoiadas e o chapéu cobrindo o rosto. Inclua os barcos menores e a fauna como peças de escala para aprovar a cena.
4. Exporte `enseada-do-sonho-conceito-v1.png` em 2560 × 1440. Se o rascunho for gerado em 1280 × 720, identifique o PNG 2× como redimensionado. Guarde o workflow, a seed, os nomes dos pesos e as peças fonte para refazer ajustes.

A aprovação deve cobrir a vista aérea, a leitura do viajante dormindo no tamanho real do wallpaper, a luz quente sobre a água fria, a riqueza nas bordas e a legibilidade em áreas com grupos de ícones. Na inspeção, vale sobrepor alguns ícones de exemplo e conferir um recorte da canoa em 100%.

### Prévia de aprovação v1

[Abrir o PNG de conceito em QHD](../previews/enseada-do-sonho/enseada-do-sonho-conceito-v1.png). A ferramenta integrada de geração de imagens produziu uma composição única em 1672 × 941, redimensionada para 2560 × 1440.

A vista aérea deixa a ponte, os três barcos e a fauna legíveis. A silhueta da canoa principal ocupa cerca de 22% da largura da imagem, acima da escala prevista. Vale decidir se ela mantém esse destaque ou ganha mais espaço em volta antes dos recortes para animação. A água mais homogênea fica à esquerda e abaixo do centro.

<details>
<summary>Prompt da geração v1</summary>

> Create one richly painted original concept image for a wide 16:9 Windows desktop wallpaper called Enseada do Sonho. This is approval art, a complete clean scene, full-bleed landscape at the highest available resolution. View the lagoon almost straight down from overhead, 85–90 degrees from the horizontal, orthographic-looking bird's-eye view. Every pixel shows land or water beneath the camera: no horizon, no sky, no distant landscape. Quiet tropical golden hour light enters from the upper left, with the water still vividly turquoise, turquoise green and deep petrol blue. Use a detailed painterly stylized environment illustration: confident brushwork, convincing rock strata, dappled shadows of palm fronds on pale sand, and painted submerged stones and reef visible through transparent teal gradients. Original art and original arrangement.
> Composition as percentages from top left: upper left shore fills about x 0–35%, y 0–32%, with layered palm crowns and light weathered limestone. A walkable short ochre timber footbridge crosses a small turquoise channel from the right tip of that shore to a real small rocky islet around x 43–53%, y 10–25%; both bridge ends visibly meet land. A few distant warm flecks of reflected light, foamy shallow edges and tiny weathered dock details only near the land. A few submerged rocks near far right and lower right. Keep broad uninterrupted sheets of low-contrast mid-tone teal water in the lower-left third and mid-to-lower right, suitable for desktop icon names. Preserve a clear deep-water route in center and lower middle.
> Hero: one dark warm wooden canoe near x=59%, y=63%, fully visible, seen directly from above, pointed bow toward upper left. Aim for 11–13% of total image width for canoe length so its passenger is recognizable but the lagoon stays the main world. One fully dressed adult traveler is clearly lying asleep inside the hull, relaxed with legs supported entirely inside the canoe, a round straw hat shading the face, soft off-white linen, and a short rust-red blanket accent. There is one secured paddle and one small bundle in the hull. Paint the boat's visually coherent soft cast shadow in the water below/right, and a few faint rings near the stern. Keep water around the hero relatively clear to allow subtle boat drift in a later animation. Two distinctly smaller boats, one at extreme upper right with a short pale sail and one little open rowboat toward the lower-left edge, with space around them. A few small orange fish near a shallow cove, and two small clearly recognizable sea turtles near the right reef, positioned away from the icon space as much as possible. Put the richest detail in palms, limestone, bright foam and the canoe. Keep texture but use fewer white highlights in open water. Calm inviting atmosphere, late afternoon not sunset silhouettes. No words, no logos, no graphical overlay, no desktop icons, no framing, no pixel art, no polished plastic 3D look.

</details>

### Prévia de aprovação v2

[Abrir o PNG revisado em QHD](../previews/enseada-do-sonho/enseada-do-sonho-conceito-v2.png). No ComfyUI, o recorte da canoa e do viajante foi reduzido à metade da largura original. O casco ocupa cerca de 11% da tela na horizontal, com a mesma pose, manta e chapéu. A recomposição usa água de outra região da própria pintura e uma sombra ajustada à nova escala. A tentativa de preencher a água com SDXL Base deixou marcas e foi descartada. A v2 conserva a ponte, o litoral e a fauna da v1.

## Pesos para o ComfyUI

O PC tem uma RTX 4050 Laptop com cerca de 6 GB de VRAM. A primeira tentativa recomendada é **SDXL Base 1.0 + Midsommar Cartoon**. O LoRA de ilustração dá uma direção de cores e formas próxima das referências mais estilizadas. A decisão de usá-lo na imagem final depende da comparação com a mesma seed.

| Prioridade | Peso | Arquivo e pasta |
|---|---|---|
| Baixar primeiro | **Stability AI SDXL Base 1.0**. [Arquivo oficial no Hugging Face](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/blob/main/sd_xl_base_1.0.safetensors) | `sd_xl_base_1.0.safetensors` (6,94 GB em disco) em `ComfyUI/models/checkpoints/`. |
| Baixar primeiro | **Midsommar Cartoon**, LoRA para SDXL com ilustração colorida. [Ficha do autor](https://huggingface.co/alvdansen/midsommarcartoon) · [Arquivos](https://huggingface.co/alvdansen/midsommarcartoon/tree/main) | `araminta_k_midsommar_cartoon.safetensors` (228 MB) em `ComfyUI/models/loras/`. Comece com `strength_model=0.55` e `strength_clip=0.55` como ponto de comparação. |
| Alternativa de estilo | **Thomas Cole SDXL LoRA**, para testar uma pincelada mais próxima de óleo e luz mais atmosférica. [Ficha e parâmetros do autor](https://huggingface.co/VRuins/thomas-cole-sdxl-lora) · [Arquivos](https://huggingface.co/VRuins/thomas-cole-sdxl-lora/tree/main) | `thomas-cole-sdxl-lora.safetensors` em `ComfyUI/models/loras/`. Use o termo `tcole` e experimente o peso 0,75 recomendado pelo autor, em uma rodada separada. |

Carregue o checkpoint em **Load Checkpoint** e conecte as saídas MODEL e CLIP a **Load LoRA**. Compare uma geração só com a base e uma com o LoRA mantendo seed, enquadramento e parâmetros. A faixa inicial sugerida é 28–32 passos, CFG 5,5, DPM++ 2M, Karras e lote de 1. Comece em 1280 × 720. Se faltar VRAM durante a amostragem, baixe para 1024 × 576 e aumente a composição depois. Se a falta de memória ocorrer na decodificação, use **VAE Decode (Tiled)**. São condições de partida. Este fluxo ainda precisa rodar no PC para calibrar o tempo e a memória. [Exemplo SDXL no ComfyUI](https://comfyanonymous.github.io/ComfyUI_examples/sdxl/) · [Carregar LoRA](https://docs.comfy.org/tutorials/basic/lora) · [Decodificação em blocos](https://docs.comfy.org/built-in-nodes/VAEDecodeTiled)

**FLUX.2 [klein] 4B** fica como opção posterior, especialmente para edição a partir de múltiplas referências. O cartão do modelo original indica cerca de 13 GB de VRAM. Para esta máquina, a primeira rodada usa o SDXL e um LoRA da mesma família. [Ficha do FLUX.2 [klein] 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B)

### Prompts de partida

**Fundo**

> Wide 16:9 landscape, a tropical lagoon seen directly from overhead, orthographic bird's-eye view of the water and ground. An original painterly environment illustration. Limestone shore and layered palm crowns in the upper left, an irregular rocky islet linked by a short wooden footbridge near the top, cream sand under shallow turquoise water, a deep blue open channel from the center to the lower right, scattered pale rocks visible under clear water, subtle patches of sea grass and gentle foam near the shore. Late afternoon sunlight from the upper left, warm foliage edge highlights, rich brushwork near the shore, calm open clear water in the lower middle, left and right. Empty channels with room for moving boats.

**Canoa do viajante**

> Single wooden canoe viewed directly from above, the entire hull visible with empty space around its outline, long narrow dark polished wood hull, one adult traveler lying asleep inside with relaxed posture and hands at rest, sand-colored linen, straw hat shading the face, rust-red folded blanket, small tied paddle, warm light from upper left. Painterly illustration with readable silhouette at small scale, isolated on a flat neutral background for a clean cutout.

Negativos iniciais para SDXL: `horizon, sky, eye-level camera, cut off subject, text, logo, watermark, pixel art, glossy 3D, duplicated person`. Acrescente `boats, swimmers, people` no fundo limpo. Mantenha o mesmo tratamento de luz e câmera nas peças separadas.

## Produção das camadas depois do aceite

### Canoa no wallpaper

A Enseada está disponível em **Ambientes** como `lagoon`. Até Full HD o host usa a imagem reduzida a 1920 × 1080. Em QHD, carrega o PNG de 2560 × 1440. O padrão de intensidade de 76% conserva as cores originais no desktop.

A v3 completa os acessos da ponte. Uma escada de calcário liga a praia ao tabuleiro de madeira e uma trilha curta segue até um mirante sob a palmeira na ilhota. A edição foi incorporada às duas regiões de terra na pintura da v2, respeitando o enquadramento e as coordenadas das animações.

A v4 acrescenta um abrigo de lona, um banco de madeira e uma esteira na areia, à sombra das palmeiras. A passagem entre o píer e a escada fica livre.

A v5 liga os últimos degraus a um patamar de calcário nivelado com o tabuleiro da ponte. A v6 levou a pequena doca para a margem inferior da praia, mas ela ainda ficou junto às pedras. Na v7, a doca ocupa uma faixa aberta de areia na ponta leste da enseada, com acesso direto à água e espaço livre ao redor. [Abrir a pintura atual em QHD](../apps/windows/frontend/public/scenes/lagoon-v7-qhd.png).

O ComfyUI exportou um recorte de água de 360 × 264 e duas camadas de 240 × 165 para o casco e a sombra. Durante a animação, o recorte cobre a canoa pintada no fundo. O motor posiciona as três camadas no mesmo enquadramento do PNG e move a canoa com deriva, balanço e ondulações curtas na popa. O host limita a atualização a 24 quadros por segundo e a prévia a 16. A pausa congela a animação. O movimento reduzido mostra a pintura aprovada.

No canal, ondas longas atravessam a água em diagonal. Nas partes rasas, a ondulação desloca a luz pintada sobre as pedras. Uma faixa de espuma avança e recua junto à costa em ritmos ligeiramente diferentes ao longo da praia. [Ver oito segundos do wallpaper em movimento](../previews/enseada-do-sonho/enseada-mar-calmo.webm).

O mapa técnico `lagoon-sea-field.png` segue o enquadramento da v2. O canal vermelho mede a distância até a costa, o verde identifica a água e a intensidade da luz no raso, e o azul guarda a luminosidade da pintura com os animais e a canoa já recortados. O efeito usa o relógio da cena e uma superfície de até 896 × 504, inclusive em QHD. A canoa, a fauna e os grupos de ícones são compostos acima da água. Quando WebGL está indisponível, o mesmo relógio move os reflexos e a espuma em SVG.

O veleiro atravessa a água aberta no alto da composição, com a proa voltada para a direção da curva. O reflexo oscila com o casco e a esteira se abre e desaparece depois da passagem. O percurso reinicia fora da tela em um ciclo de 132 segundos. No canto inferior esquerdo, o bote amarrado sobe e desce com a ondulação, com a corda presa ao mesmo ponto. Os cascos foram recortados da pintura v2 e os trechos de água abaixo deles foram reconstruídos com textura da própria enseada. Os quatro recortes usam o mesmo enquadramento QHD e o relógio da cena.

Os primeiros reflexos da água aparecem em seis pontos dos canais abertos. Eles surgem e desaparecem em ciclos independentes e usam as mesmas coordenadas da pintura. A pausa congela os reflexos junto à canoa.

Os peixes dourados agora percorrem trajetos longos e irregulares, independentes entre si. Há indivíduos no raso, no canal central e no lado leste da enseada. Cada peixe mantém tamanho e ritmo de cauda próprios; viradas e velocidades variam ao longo do percurso, sem a órbita oval sincronizada que os mantinha agrupados. A pausa congela o nado e o movimento reduzido exibe a fauna da pintura estática. Prompt da peça: “A single small tropical golden orange fish, seen directly overhead with its nose pointing to the right, long slender body and small natural tail, natural subtle painterly brush strokes, suited to a hand-painted tropical lagoon wallpaper, warm amber hues and delicate darker back, clearly readable at 24 pixels wide. Isolated subject centered on a genuinely transparent background, full body with modest transparent margin. No water, no shadow, no letters, no grid, no extra fish, no photorealistic gloss.”

Uma tartaruga percorre devagar o canal ao lado do recife e uma raia-pintada atravessa ocasionalmente a água funda. A tartaruga do canal e as duas do recife compartilham o casco pintado e o movimento de nadadeiras. A tartaruga do canal tem escala e orientação próprias. Prompts das primeiras peças:

- Tartaruga: “Single sea turtle seen perfectly from above, head points to the right, gently spread flippers, small mottled amber and olive shell, painted tropical lagoon environment illustration, fine delicate detail, coherent silhouette legible at small size. Isolated entire animal on a transparent background, generous margin, no water, no shadow, no text, no other animals.”
- Raia: “Single spotted eagle ray viewed perfectly from above, swimming to the right with distinct broad dark teal wings and subtle small ivory spots, long fine tail to the left, elegant natural silhouette, hand-painted tropical lagoon illustration, soft subdued daylight, legible at small size. Isolated entire animal on a transparent background, generous margin, no water, no shadow, no text, no other animals.”

Peixes, tartarugas e raia usam uma pintura contínua por animal. Um canvas WebGL cobre apenas a região das rotas e desenha até a resolução física de uma tela QHD. Em 2560 × 1440, a superfície da fauna mede 2120 × 760, cerca de 6,1 MiB para uma única camada RGBA, além das texturas e dos recursos do navegador. O consumo real depende do driver e ainda precisa de medição no desktop. O canvas aplica movimentos suaves à cauda ou às nadadeiras sem alternar a opacidade entre quadros. Se WebGL estiver indisponível, o percurso usa uma pose fixa.

As tartarugas do recife usam imagens inspiradas no recorte original. Os seis peixes junto à margem foram substituídos durante a animação por um cardume que nada na mesma região, usando a arte de peixe do cenário. Pequenos trechos de água reconstruída cobrem as posições originais enquanto esses animais se movem. Em movimento reduzido, a composição original volta a ficar visível. A água sob o cardume foi reconstruída pela ferramenta integrada de imagens com o prompt: “Precisely edit the given existing overhead painterly lagoon crop. Remove the six small orange fish clustered in the lower-left-middle area and rebuild the clear shallow turquoise water, underwater stones and subtle golden underwater light naturally where they were. Keep the entire pier, sand, all other rocks, highlights, and rest of the image exactly where they are with the same colors and brushwork. No new fish, no new objects, no text or labels. Preserve the scene crop and framing.”

<details>
<summary>Prompts das sequências de nado</summary>

**Tartaruga adicional**

> Using the provided turtle as the identity and style reference, create a clean sprite sheet for one real swimming animation, exactly FOUR separate complete full-body poses of this same sea turtle seen straight from above and facing right. Arrange exactly four equal-sized animation frames left to right in a single horizontal row, evenly spaced and centered at the same height, with each turtle occupying its own equal 25% width cell and generous empty transparent spacing. The shell, head position, size, angle, markings and colors must remain exactly consistent between frames. Only the two front flippers change angle naturally through a slow underwater power stroke: swept forward, outstretched, swept backward, outstretched. Keep the joints attached anatomically and smooth. Render as the original richly detailed hand-painted tropical lagoon artwork with warm amber olive shell, transparent background. Exactly four turtles, all isolated. No text, no borders, no frame lines, no duplicated limbs, no water, no glowing, no extra animals. The poses form an aligned looping 2D animation.

**Peixe**

> Using the provided fish as the identity and style reference, create an animation sprite sheet of exactly FOUR separate full-body illustrations of the same slender gold fish, overhead view, all pointing right, same size and position in each cell, same markings and colors. Arrange exactly four evenly spaced fish left to right in one horizontal row, each centered in an equal 25% width cell with clear transparent margins. Animate a natural swimming loop through smooth continuous body bends: straight with tail up, center, tail down, center. Tail remains attached to the torso, natural anatomy, no cut edges. Maintain the painted tropical lagoon style, detailed amber and ochre, transparent background. Exactly four fish, no numbers, no borders, no labels, no extra fish, no water or glow.

**Raia**

> Using the provided spotted eagle ray as the identity and style reference, create exactly FOUR complete full-body animation poses of the same ray viewed straight from overhead with head facing right and long tail pointing left. Place four evenly spaced separate rays left to right in one horizontal row, centered in exactly equal 25% width cells, uniform scale, with clear transparent padding between them. Hold head, torso, tail and spot pattern consistent. The wings are shown in four successive anatomically coherent swimming poses: upstroke narrowed, broad spread, downstroke narrowed, broad spread. Fins must stay attached without seams. Natural painted tropical lagoon environment art, subdued dark blue-green with fine cream spots. Transparent background. Exactly four isolated rays, no grid, text, water, border, glow, extra subjects.

**Tartarugas do recife**

> Use the attached painted lagoon crop as visual reference. Create a production animation sheet of ONE of its small amber-olive sea turtles isolated from the background, preserving exactly the original muted gold and olive painted appearance, visible markings and proportions. Draw the turtle directly from above with head pointing left and slightly upward as in the original reference, same body angle in all frames. Exactly four full-body poses arranged horizontally in four equal cells, each turtle centered in the cell, identical shell/head position, outline scale and color; vary only the position of front flippers for a natural slow swimming cycle, pose 1 slightly forward, pose 2 extended, pose 3 swept back, pose 4 extended. Do not modify the shell or head between poses. Soft natural edges and transparent background, zero water, no waves, no halo, no text, no borders, no grid and no extra animals. Consistent painterly illustration, not cartoon, animal only, generous transparent spacing between four frames.

</details>

### Grupos de ícones

O contorno destaca o terreno sobre areia, rocha seca e o tabuleiro da ponte. Sobre a água, os ícones ficam sobre nuvens translúcidas. Se um grupo atravessa a margem, o próprio traçado da costa delimita as duas aparências. A transição segue o arraste, e o título usa a posição confirmada pelo Explorer. O canvas usa o mesmo enquadramento do fundo e volta ao repouso quando a posição dos ícones estabiliza.

### Camadas planejadas

| Camada | Como produzir | Como se move |
|---|---|---|
| Pintura limpa | Preserve fonte em PNG. Empacote JPEG padrão e QHD. Exporte ponte ou copas em recorte próprio se precisarem ocultar uma peça. | Fixa. Copas selecionadas podem balançar sutilmente. |
| Água e máscaras | Máscaras alinhadas ao fundo para água rasa, água funda, terra e espuma. Use os mesmos limites para a pintura, o recorte e as rotas. | Luz refratada muda devagar nos rasos. Espuma avança e recua junto à costa. |
| Canoa e viajante | PNG com transparência, contorno limpo e chapéu, manta e casco juntos. Escala e pivô no centro da canoa. | Balanço suave e deriva curta em volta do ponto inicial, com ciclos próximos de um minuto. Sombra e ondas finas acompanham o casco. A respiração pode virar uma segunda camada se for legível. |
| Barcos menores | Recortes do veleiro e do bote da v2, com água reconstruída sob cada casco. | Veleiro em travessia de 132 s com reflexo e esteira. Bote com balanço curto e corda ancorada. |
| Fauna | Peixes em duas variações de cor e tartarugas recortadas de cima. Separe nadadeiras se o recorte pedir. | Onde a lagoa tem passagem, as tartarugas cruzam lentamente. Os peixes desviam em curvas curtas e ficam abaixo do reflexo da água. |

A ordem de composição prevista é fundo, efeitos de água e fauna submersa, sombras e rastros na água, barcos, terreno e nuvens dos ícones, copas de primeiro plano e rótulos. Marque a máscara navegável antes de definir as rotas. Valide se sombras, ângulos, espuma e pivôs continuam alinhados quando o wallpaper recorta a arte.

O ComfyUI produz a arte fora do aplicativo. No wallpaper, os movimentos serão feitos com as camadas e o motor local. A meta inicial conserva até 24 FPS no desktop e 16 FPS na prévia, canvas ambiental de até 896 × 504 e terreno de até 1152 × 648. O terreno volta ao repouso depois do ajuste. As peças transparentes podem ser agrupadas em uma textura local pequena. Com o PNG aprovado, a integração deve ser conferida no helper Debug em QHD, com pausa, redução de movimento e arraste físico no Explorer.
