# Trilha de apresentação do Tokibi Desktop

A apresentação segue as páginas do app Windows. Cada rodada entrega o texto de uma página no README, uma captura que a situa na navegação e uma demonstração curta quando o movimento ou a resposta a um comando explica o recurso. A primeira rodada é **Ambientes**.

## Ordem das páginas

| Ordem | Onde abrir | O que precisa aparecer na demonstração | Mídia prevista |
| --- | --- | --- | --- |
| 1 | **Ambientes** | Três cenários, monitor, ativação do wallpaper e prévia interativa com ícones. | Catálogo, prévia e desktop no [README](../README.md#ambientes-wallpaper-vivo). |
| 2 | **Área de Trabalho** | **Barra de tarefas**, **Widgets na área** e **Galeria**. Comparar Enseada, Obsidiana, Prisma e Mosaico. Mostrar os controles de edição no desktop real. | Capturas da barra prontas no [README](../README.md#barra-de-tarefas). A sequência está detalhada abaixo. |
| 3 | **Painel → Páginas e Catálogo** | Escolher um modelo, editar blocos, conferir a página ativa no Catálogo e ver a prévia no celular. | Capturas em [Painel](../README.md#painel). A sequência está detalhada abaixo. |
| 4 | **Painel → Configurar** | Apresentar **Geral**, **Atalhos**, **Regras**, **Webhooks** e **Avançado**. | Capturas no [README](../README.md#configurar-o-painel). |
| 5 | **Painel → Pet** | Mostrar **Pet do Desktop** com patrulha, galeria e escolha de forma. Mostrar cuidados, evolução e conexão com a placa em **Pet do Deck**. | [Pet do Desktop](../README.md#pet-do-desktop) e [Pet do Deck](../README.md#pet-do-deck) no README. |
| 6 | **Painel → Dispositivos → ESP32 Deck** | Mostrar **Lago**, **Sessões**, **Placa**, **Gerenciar placa** e **Ajustes da prévia**. | Nove capturas no [README](../README.md#esp32-deck). Complementos na rodada 6. |
| 7 | **Painel → Dispositivos → Android** | Mostrar os atalhos **APK e conexão USB** e **Parear por QR**, seus destinos e o Tokibi Companion no celular. | Atalhos, configurações e foto do celular no [README](../README.md#android). |
| 8 | **Rotinas** | Mostrar as tarefas do dia e o aviso de conclusão do Windows-Use no Top Notch. | Dois prints no [README](../README.md#rotinas). |
| 9 | **Notch** | Mostrar o **Top Notch** e o **Taskbar Notch** abertos na prévia. Mostrar a extensão **Tokibi · Mídia** conectada no detalhe de mídia do navegador. | Dois prints principais e um recorte da extensão no bloco expansível. |
| 10 | **Ajustes** | Mostrar as opções por monitor, o atalho do Notch, a conexão e a memória do agente e os dados do wallpaper. | Quatro capturas no [README](../README.md#ajustes-gerais), uma por aba. |

A [Galeria da Área de Trabalho](../apps/windows/frontend/src/desktop-widgets/catalog.ts) tem 42 entradas. A implementação habilita 39 na área e 32 na barra, com sobreposição. Para a mídia da rodada 2, cubra apps e arquivos, relógios, calendário, tarefas, notas e mídia, sistema, ferramentas, mascote, IA, GitHub e clima com exemplos representativos. **Próximo evento**, **Data + próximo evento** e **Data + agenda** ficam no catálogo como recursos em preparação.

Na rodada do Deck, grave a **prévia na janela** e a **placa física** como tomadas distintas. A filmagem física deve mostrar a ES3C35P que recebeu os dados, uma página **Do PC** e, em uma sessão de demonstração, uma decisão que retorna ao Windows. Para pareamento de Android ou navegador, mostre a confirmação da conexão com códigos e endereços fora do quadro. A captação do C3 fica como extra quando houver uma unidade funcional para mostrar.

## Rodada 1 — Ambientes

**História da página.** Escolher uma cena, ver como ela se comporta ao redor dos ícones e aplicá-la no Windows. A **Enseada do Sonho** conecta as capturas do catálogo, da prévia e do desktop.

| Tomada | Sequência | Arquivo |
| --- | --- | --- |
| A1 · concluída | Janela de **Ambientes** com **Enseada do Sonho** selecionada, seletor **Monitor** e os três cartões do catálogo. | [Catálogo](../media/readme/ambientes/enseada-catalogo.png) |
| A2 · concluída | Prévia de **Ver área de trabalho** com os grupos **Estudos** e **Projetos**, o botão **Ver cena limpa** e **Repor ícones**. | [Prévia da área de trabalho](../media/readme/ambientes/enseada-previa.png) |
| A3 · mostrada em A2 | As nuvens identificam os grupos de ícones nomeados. O texto do README explica como usar **+** para nomear um grupo. | Captura A2 |
| A4 · concluída | **Enseada do Sonho** aplicada ao desktop do Windows, com grupos de atalhos, Notch e widgets. | [Desktop do Windows](../media/readme/ambientes/enseada-desktop.png) |
| A5 · ajustes | **Margem dos ícones**, **Intensidade visual** e **Reduzir movimento**. | [Ajustes de Ambientes](../media/readme/ajustes/ambientes.png) |
| Menu da prévia · opcional | Abrir `☰` e enquadrar **Pausar prévia** e **Pausar wallpaper** quando disponível. | Complemento a captar |

O README abre com A4. Na seção **Ambientes**, A1 apresenta o catálogo e A2 acompanha a explicação de **Ver área de trabalho**. As três capturas têm contorno fino e cantos transparentes. As duas janelas têm o mesmo tamanho final.

**Evidência da interface.** [Controles de Ambientes](../apps/windows/frontend/index.html) · [Seleção da cena e alternância da prévia](../apps/windows/frontend/src/main.ts) · [Ativação, pausa e seleção do monitor](../apps/windows/frontend/src/wallpaper-controls.ts)

## Rodada 2 — Área de Trabalho

| Tomada | O que mostrar | Arquivo |
| --- | --- | --- |
| Barra de tarefas · concluída | Janela completa com acabamento **Dark**, formato **Enseada** e **Clima agora** na barra. | [Barra de tarefas](../media/readme/area-de-trabalho/barra-de-tarefas.png) |
| Acabamentos · concluída | **Dark**, **Glass** e **Natal** comparados com formato **Enseada**, altura **Confortável** e o mesmo widget. | [Comparação dos acabamentos](../media/readme/area-de-trabalho/acabamentos-da-barra.png) |
| Formatos · concluída | A mesma prévia nos formatos **Enseada**, **Obsidiana**, **Prisma** e **Mosaico**. | [Comparação dos formatos](../media/readme/area-de-trabalho/formatos-da-barra.png) |
| Tema sazonal · concluída | Recorte de **Widgets na barra** com acabamento **Natal** no formato **Mosaico**. | [Widgets na barra com Natal](../media/readme/area-de-trabalho/widgets-na-barra-natal.png) |
| Widgets na área · concluída | Grade do monitor principal e painel **Nesta tela** com **Clima agora**, **Gráfico de contribuições** e **Beber água**. | [Grade de widgets](../media/readme/area-de-trabalho/widgets-na-area-grade.png) |
| Estilos dos cartões · concluída | Capturas do desktop com os mesmos três widgets nos estilos **Vidro**, **Escuro**, **Claro** e **Colorido**. | [Comparação dos estilos](../media/readme/area-de-trabalho/widgets-na-area-estilos.png) |
| Ajustes do widget · opcional | **Clima agora** selecionado com os tamanhos **2×1** e **2×2** visíveis no painel. | Detalhe do painel com a grade |
| Widgets aplicados · mostrados na capa | Os três cartões aparecem no desktop do Windows sobre **Enseada do Sonho**. | [Desktop do Windows](../media/readme/ambientes/enseada-desktop.png) |
| Galeria · concluída | Catálogo com busca, categorias, prévias e painel **Opções**. | [Catálogo da Galeria](../media/readme/area-de-trabalho/galeria-catalogo.png) |
| Adição de widget · concluída | **Relógio** com os dois destinos marcados e os resultados em **Nesta tela** e **Widgets na barra**. | [Configuração e resultado](../media/readme/area-de-trabalho/galeria-relogio-configuracao.png) |
| Relógio no desktop e na barra · concluída | Relógio sobre **Enseada do Sonho**, com o painel do widget aberto na barra de tarefas. | [Relógio no Windows](../media/readme/area-de-trabalho/galeria-relogio-no-desktop.png) |
| Edição no desktop · opcional | **Editar na área de trabalho** com um widget selecionado, barra inferior e **Concluir** visíveis. | PNG do desktop inteiro |

Acrescente as capturas de **Ano-Novo**, **Carnaval** e outras datas à seção **Temas sazonais** conforme esses acabamentos estiverem disponíveis no Tokibi.

## Rodada 3 — Painel

| Tomada | O que mostrar | Arquivo |
| --- | --- | --- |
| Prévia · concluída | **Home** no modo **Celular → Ver como fica**, com relógio, mídia e indicadores do PC. | [Prévia da Home](../media/readme/painel/paginas-home-previa.png) |
| Modelos · concluída | **+ Nova página** com a opção em branco e os modelos da grade 12×6. | [Modelos de página](../media/readme/painel/paginas-modelos.png) |
| Editor · concluída | **Ambiente** com **Previsão** selecionada na aba **Bloco** e recorte dos ajustes da aba **Página** da **Home**. | [Editar blocos](../media/readme/painel/paginas-editar-blocos.png) · [Ajustes da página](../media/readme/painel/paginas-ajustes.png) |
| Catálogo · concluída | Prévia do **Relógio** com **Ambiente** como página ativa e recorte da categoria **Clima & Céu** com **Previsão**. | [Relógio](../media/readme/painel/catalogo-relogio.png) · [Clima & Céu](../media/readme/painel/catalogo-clima-e-ceu.png) |
| Modos de exibição · concluída | O **Relógio** no **Top Notch** em **Enquadrado**, na grade da página **Tela 12×6** do celular e no visor compacto **ESP32-S3**. | [Comparação dos três modos](../media/readme/painel/catalogo-modos-de-exibicao.png) |
| Resultado em Ambiente · concluída | **Páginas → Ambiente → Celular → Ver como fica** com **Relógio analógico**, **Ciclo solar** e **Previsão**. | [Prévia de Ambiente](../media/readme/painel/paginas-ambiente-previa.png) |

## Rodada 4 — Configurar Painel

As capturas mostram o cabeçalho **Configurações do Painel** e a aba selecionada. A abertura usa **Aparência & Tela** e as demais imagens ficam em blocos expansíveis no README.

| Tomada | O que a imagem mostra | Arquivo |
| --- | --- | --- |
| **Geral → Aparência & Tela** | Categorias, estilo dos cartões, proteção OLED e modo noturno. | [Aparência & Tela](../media/readme/painel/configurar-geral-aparencia.png) |
| **Geral → Páginas & Retorno** | Página inicial e tempos de retorno e troca. | [Páginas & Retorno](../media/readme/painel/configurar-geral-paginas.png) |
| **Geral → Clima & Rede** | Clima, ping e adaptadores de rede. | [Clima & Rede](../media/readme/painel/configurar-geral-clima.png) |
| **Geral → Companion** | Personagem, traje e reações. | [Companion](../media/readme/painel/configurar-geral-companion.png) |
| **Geral → IA & Hooks** | Provedores, cotas e controles dos hooks de clientes CLI. | [IA & Hooks](../media/readme/painel/configurar-geral-ia.png) |
| **Geral → Dispositivos** | Android por USB, ESP32-S3 e permissões. | [Dispositivos](../media/readme/painel/configurar-geral-dispositivos.png) |
| **Atalhos** | Grade e formulário de edição do atalho **Terminal**. | [Atalhos](../media/readme/painel/configurar-atalhos.png) |
| **Regras** | Lista de regras com os modelos de **+ Nova regra** abertos. | [Regras](../media/readme/painel/configurar-regras.png) |
| **Webhooks** | Status das integrações, conexão por Wi-Fi e valores recebidos pelo Painel. | [Webhooks](../media/readme/painel/configurar-webhooks.png) |
| **Avançado** | Diagnóstico, manutenção e editor de configuração JSON. | [Avançado](../media/readme/painel/configurar-avancado.png) |

## Rodada 5 — Pet

Mantenha o mesmo tamanho de janela nas duas visões gerais e deixe as abas **Pet do Desktop** e **Pet do Deck** visíveis. No Desktop, uma forma selecionada em **Evoluções** exibe a patrulha e a galeria e preserva o nível e o XP.

| Tomada | O que mostrar | Arquivo |
| --- | --- | --- |
| **Pet do Desktop** | A Succubus e o Imp em **Patrulha na barra de tarefas**, o nível, a barra de XP e as opções de **Evoluções**. | [Patrulha e evoluções](../media/readme/painel/pet-desktop-patrulha.png) |
| **Galeria de animações** | Os 30 cartões da forma **Humana Diaba (Morena)**, em dois prints de quatro linhas. | [Base, Mover, Poses e Ar](../media/readme/painel/pet-desktop-galeria.png) · [Chão, Ação, Cenas e transformações](../media/readme/painel/pet-desktop-galeria-acao.png) |
| **Formas da Succubus** | Humana ao nascer e as quatro evoluções em ordem de nível. A seleção no Desktop define a forma da patrulha e preserva o progresso salvo. | [Comparação das cinco formas](../README.md#pet-do-desktop) |
| **Ferramentas de teste** | Controles de XP, nível, avanço de evolução e retorno ao ovo. | [Ferramentas de teste](../media/readme/painel/pet-desktop-testes.png) |
| **Pet do Deck** | A Succubus dentro da moldura do Deck e o cartão **Estado do pet**, com nível, progresso, corações, alegria, energia e moedas visíveis. | [Cuidar do pet](../media/readme/painel/pet-deck-visao-geral.png) |
| **Comer** | O menu de comida aberto no visor do Deck, com os corações que cada opção recupera e os custos em moedas. A fileira inferior mostra **Brincar** e **Dormir**. | [Comer](../media/readme/painel/pet-deck-comer.png) |
| **Simulação de evolução** | A aba **Evolução** do módulo do Deck, com o selo **Simulação** e os estágios do Diabrete. | [Simulação](../media/readme/painel/pet-deck-simulacao.png) |
| **ESP32-S3 conectado** | Foto da placa física na tela **Pet**, com indicação **Conectado**. | [Pet na placa](../media/readme/painel/pet-deck-esp32-s3.png) |
| **Caminho da Evolução** | Captura complementar do botão **Evolução** dentro do visor, com a forma e o XP da Succubus. | A captar |
| **Agente em ação** | Foto complementar da placa em **Pet** com o indicador **em acao** durante uma sessão real. | A captar |
| **XP no Modo de exemplo** | Opcional. Abra **Ver exemplo** em **Ajustes da prévia** do ESP32 Deck, volte a **Pet do Deck** e capture dois totais de XP em **Evolução** no mesmo enquadramento, com alguns segundos de intervalo e a faixa **Modo de exemplo** visível. A demonstração altera o XP salvo. | A captar |

## Rodada 6 — ESP32 Deck

Em **Painel → Dispositivos → ESP32 Deck**, mantenha o mesmo tamanho de janela no par de capturas do Lago. Preserve os indicadores **Modo de exemplo** e **Simulação** sempre que aparecerem.

| Tomada | O que a imagem mostra | Arquivo |
| --- | --- | --- |
| **Lago · Dia** | **Lago Carmesim** no estado inicial, com **Nenhum agente no Lago**, **Ver exemplo** e os controles **Dia** e **Noite**. | [Lago Carmesim](../media/readme/painel/deck-lago.png) |
| **Sessões** | Histórico de exemplo com busca, lista e **Retomar**, além do cartão de comandos propostos. | [Sessões](../media/readme/painel/deck-sessoes.png) |
| **Placa** | **Prévia do visor** no formato **ES3C35P · 480 × 320**, com **Lago** selecionado, seletor de telas e **Ajustes do visor**. | [Prévia do visor](../media/readme/painel/deck-visor.png) |
| **Formatos do visor** | Menu com cinco formatos e seção **Gestos e aprovação** expandida. | [Formatos e gestos](../media/readme/painel/deck-formatos-visor.png) |
| **Ajustes da prévia → Geral** | Controles de brilho, escurecimento e cenário, com **Pedido** no cartão **Resultado na prévia** e selo **Simulação**. | [Ajustes da prévia](../media/readme/painel/deck-ajustes-previa.png) |
| **Lago com agentes · Dia e Noite** | Comparação de iluminação no mesmo enquadramento, com barcos e a fila **Precisa de você**, se houver pedidos. | Complemento a captar |
| **Placa → Do PC** | **Do PC** selecionado, com os dados da prévia visíveis. | Complemento a captar |
| **Gerenciar placa → Conexão** | Botão **Configurar conexão e envio** para o formulário do ESP32-S3, junto às **Placas de exemplo**. | [Conexão](../media/readme/painel/deck-gerenciar-conexao.png) |
| **Gerenciar placa → Rede** | Formulário de Wi-Fi, lista de placas e visor com a mensagem de conexão, com o selo **Simulação**. | [Rede](../media/readme/painel/deck-gerenciar-rede.png) |
| **Gerenciar placa → Atualizações** | Exemplo de aviso de atualização do app e estados do firmware, com o selo **Simulação**. | [Atualizações](../media/readme/painel/deck-gerenciar-atualizacoes.png) |
| **Gerenciar placa → OpenBot** | Leitor ativo e configuração de hooks para Claude Code e Codex, com identificadores locais ocultos. | [OpenBot](../media/readme/painel/deck-gerenciar-openbot.png) |

Se for acrescentar uma única captura, priorize **Lago com agentes**, com os barcos visíveis e a fila **Precisa de você** quando houver pedidos. Uma foto complementar da placa física em **Do PC** também pode mostrar o visor conectado.

## Rodada 7 — Android

| Tomada | O que mostrar | Arquivo |
| --- | --- | --- |
| **Dispositivos → Android** | Tela **Tokibi para Android** com os dois atalhos de configuração. | [Atalhos do Android](../media/readme/painel/android-atalhos.png) |
| **APK e conexão USB** | **Geral → Dispositivos → Android via Cabo USB** com o aplicativo instalado e o túnel ativo. A tomada opcional de primeira instalação pode mostrar **Instalar App e Conectar USB** se houver um aparelho ainda sem o Companion. | [USB conectado](../media/readme/painel/configurar-geral-dispositivos.png) |
| **Parear por QR** | **Webhooks → Conectar celular pelo Wi-Fi** com **Android** selecionado e **Mostrar QR Code** visível. | [Etapas de pareamento](../media/readme/painel/configurar-webhooks.png) |
| **Tokibi Companion no celular** | **Home** no aparelho Android em paisagem, com relógio, mídia, métricas do PC e a navegação do Painel. | [Painel no celular](../media/readme/painel/android-home.png) |

## Rodada 8 — Rotinas

| Tomada | O que a imagem mostra | Arquivo |
| --- | --- | --- |
| **Minhas tarefas** | Três tarefas do dia, uma concluída, e o painel **Windows-Use** ao lado. | [Tarefas do dia](../media/readme/rotinas/tarefas-do-dia.png) |
| **Top Notch → Rotinas** | Aviso **Tarefa concluída** depois de uma resposta do Windows-Use no modo **Chat**. | [Conclusão no Top Notch](../media/readme/rotinas/top-notch-conclusao.png) |

## Rodada 9 — Notch

| Tomada | O que a imagem mostra | Arquivo |
| --- | --- | --- |
| **Top Notch** | Painel do topo aberto na prévia, com mídia, agenda e foco. | [Top Notch](../media/readme/notch/top-notch.png) |
| **Taskbar Notch** | Painel da barra de tarefas aberto na prévia, com reprodução e atalhos para as abas. | [Taskbar Notch](../media/readme/notch/taskbar-notch.png) |
| **Mídia do navegador** | Popup da extensão conectada, com as opções de ícones dos sites e capas da mídia. | [Extensão Tokibi · Mídia](../media/readme/notch/extensao-midia.png) |

## Rodada 10 — Ajustes gerais

| Tomada | O que a imagem mostra | Arquivo |
| --- | --- | --- |
| **Ambientes** | Margem dos ícones, intensidade visual, redução de movimento, estado do wallpaper e restauração por monitor. | [Ambientes](../media/readme/ajustes/ambientes.png) |
| **Notch** | Seletor do atalho global com **Alt + Space** e botão **Abrir aba Notch**. | [Atalho do Notch](../media/readme/ajustes/notch.png) |
| **Agente Windows-Use** | Modo de acesso, provedor, modelo, estado das conexões e controles da memória local. | [Agente Windows-Use](../media/readme/ajustes/agente-windows-use.png) |
| **Dados e privacidade** | Cartão **Dados do wallpaper** com preferências salvas localmente. | [Dados e privacidade](../media/readme/ajustes/dados-e-privacidade.png) |

## Captação e troca das mídias

1. Escolha a versão do app e mantenha o mesmo monitor, escala do Windows e tamanho de janela para os pares de capturas. Quando for gravar, registre alguns segundos antes da ação e depois que o resultado ficar visível. Use tarefas, nomes de pastas e sessões de exemplo e confira o quadro inteiro antes de exportar.
2. Guarde o MP4 mestre de cada gesto e derive GIFs curtos de uma única ação. Use PNG quando o objetivo for mostrar o layout ou um estado. Revise a leitura no tamanho do README, especialmente o nome dos botões, as abas e o estado que mudou.
3. Atualize o texto com o caminho que aparece no app e o estado visto no fim da tomada. Confira legenda, texto alternativo e abertura dos arquivos em cada capítulo. Para capturas no GitHub, confira se o caminho da imagem foi incluído na árvore do repositório.

| Mídia anterior de `media/readme/` | Substituição ou uso previsto |
| --- | --- |
| `tokibi-deck-tour.gif` e `tokibi-deck-tour.mp4` | O tour geral passa por Ambientes, Área de Trabalho, Painel e Notch e fecha com uma breve passagem pelo Pet, Deck e Mobile. O passeio completo do Deck pode entrar como vídeo próprio no capítulo Dispositivos. |
| `deck-agentes.png` e `deck-noite.png` | Refazer o par dia/noite na rota **Painel → Dispositivos → ESP32 Deck**, com o cabeçalho atual e a origem dos dados visível. |
| `deck-companions.png` | Capturar **Pet do Desktop** e **Pet do Deck** nos dois destinos de **Painel → Pet**. |
| `deck-placa.png` | Captura atual do visor no Windows e registro separado da placa física. |
| `deck-ajustes.png` | Capturar **Ajustes da prévia**, **Gerenciar placa** e o acesso às opções reais de conexão. |
| `hires/*@2x.png` | Usar como referência da rodada anterior. Guardar os novos arquivos mestres junto das tomadas correspondentes. |

O acervo antigo concentra-se no Deck. As capturas mostram as antigas entradas **Widgets**, **Gadgets** e **ESP32 Deck** na navegação principal e incluem prévias com dados de exemplo. O GIF tem 14 s e o MP4, cerca de 29,5 s. `media/` abriga o acervo local. As capturas finais seguem as regras de distribuição do repositório.
