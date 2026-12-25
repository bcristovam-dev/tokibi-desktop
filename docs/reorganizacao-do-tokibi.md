# Reorganização do Tokibi

Este documento registra onde encontrar cada parte do projeto, quais decisões já foram aplicadas e o que precisa ser conferido antes da próxima mudança. A skill [tokibi-reorganizacao](../skills/tokibi-reorganizacao/SKILL.md) define o fluxo das rodadas. O [diário de desenvolvimento](../dev_diary.md) registra as verificações de cada entrega.

## Onde fica cada parte

| Caminho | Responsabilidade |
| --- | --- |
| [`apps/windows/frontend/`](../apps/windows/frontend/) | Janelas e interface do app Windows. `src/settings/` reúne a navegação de Ajustes e os controladores das preferências do agente e do Notch. |
| [`apps/windows/src-tauri/`](../apps/windows/src-tauri/) | Backend do app Windows, comandos da interface, integração com o sistema e empacotamento. |
| [`apps/windows/platform/windows/`](../apps/windows/platform/windows/) | Auxiliares Windows para wallpaper, agente e barra de tarefas. |
| [`apps/windows/browser-extension/`](../apps/windows/browser-extension/) | Extensão de navegador para mídia e pareamento com o Notch. |
| [`apps/mobile/`](../apps/mobile/) e [`apps/android/`](../apps/android/) | Fonte do companion web e aplicativo Android. O build mobile atualiza os bundles consumidos pelo Tauri e pelo Android a partir da mesma fonte. [Build mobile](../apps/mobile/build-mobile.mjs) |
| [`crates/`](../crates/) e [`firmware/`](../firmware/) | No Rust, regras compartilhadas em `tokibi-core` e contratos em `tokibi-contracts`. No firmware, código por placa. |
| [`apps/windows/assets/`](../apps/windows/assets/) e [`apps/windows/frontend/public/`](../apps/windows/frontend/public/) | Recursos do app Windows. Antes de mover um arquivo, confira o caminho que o Vite, a WebView, os scripts e o instalador realmente usam. |
| [`tools/`](../tools/), `assets/`, `previews/` e `previews-pixel-arts/` | Ferramentas, fontes de arte conforme a licença e acervo de prévias. Verifique referências, origem e destino de build antes de arquivar ou descartar uma versão. |
| [`docs/`](README.md) e [`skills/`](../skills/) | Documentação do produto e instruções operacionais para colaborar no repositório. A referência ao Agents Deck fica no [resumo do Tokibi](referencias/agents-deck-esp32-s3/README.md), com links para os originais. |

## Onde ficam os controles

A [trilha de apresentação do README](trilha-midia-readme.md) usa a navegação atual como ordem de captura. A rodada de Ambientes cobre a seleção do wallpaper e a prévia de ícones dentro da página.

| Entrada | Controles e ações |
| --- | --- |
| **Ajustes → Ambientes** | Margem dos ícones, intensidade, movimento, estado do wallpaper e monitor, restauração do visual e das posições da prévia. |
| **Ajustes → Notch** | Atalho global de teclado e acesso à aba Notch. |
| **Ajustes → Agente Windows-Use** | Modo de acesso, provedor, modelo, cofre e memória de rotina. |
| **Ajustes → Dados e privacidade** | Informações sobre preferências e dados do wallpaper. |
| **Ambientes** | Escolha do cenário, ativação e pausa do wallpaper. |
| **Painel → Páginas** | Editor 12×6, prévias e a lista de 133 itens para adição direta. A aba **Widgets** usa a mesma página ativa e o mesmo rascunho. |
| **Painel → Pet** | Pet do Desktop e Pet do Deck na mesma área, cada um com seu progresso. O Desktop concentra a prévia, o XP e as evoluções, com os testes em seção recolhível. A barra acompanha a forma do Pet do Desktop. [Pet na barra](../apps/windows/frontend/src/taskbar-pet.ts) |
| **Painel → Dispositivos** | O submenu lateral alterna entre **ESP32 Deck** e **Android**. O Deck oferece Lago, Sessões, Placa e Ajustes da prévia. O Android reúne os atalhos para APK, conexão USB e pareamento por QR. |
| **Painel → Configurar Painel** | Geral, Atalhos, Regras, Webhooks e Avançado no mesmo módulo. |
| **Área de Trabalho → Barra de tarefas** | Acabamento, formato, altura, visibilidade do Pet, lista de widgets e resumo das preferências da barra do Windows. |
| **Widgets** | Lugar único para escolher um widget e onde ele aparece: celular, placa, Notch, barra de tarefas ou área de trabalho. Reúne os 132 cartões do Painel e 11 que só existem no computador. O botão **+** da barra e os botões **Adicionar widgets** abrem a aba já filtrada. |
| **Rotinas** | Tela principal para organizar a lista por dia e usar o Windows-Use em Chat ou Tarefa no Windows. O botão **Usar no assistente** preenche um rascunho editável. A configuração de provedor, acesso e memória fica em **Ajustes → Agente Windows-Use**. [Lista diária](../apps/windows/frontend/src/components/routines-module.ts) · [Painel do agente](../apps/windows/frontend/src/components/routines-agent.ts) |
| **Notch** | Prévia e preferências do **Top Notch** na parte superior e do **Taskbar Notch** na barra de tarefas. As duas superfícies compartilham o módulo compacto **Rotinas** com sugestões e atalhos fixados, além do acesso à tela principal de Rotinas. [Preferências dos Notches](../apps/windows/frontend/src/settings/notch-settings.ts) |

## Proposta de Painel para Mobile e ESP32 Deck

**Painel** reúne as antigas entradas **Widgets**, **Gadgets**, **Pets** e **ESP32 Deck** no Desktop. **Páginas**, **Pet** e **Dispositivos** ficam à esquerda do conteúdo quando há espaço para duas colunas. Em janelas estreitas, a navegação fica acima da área de trabalho. A prévia do editor alterna entre Mobile e ESP32-S3 com a mesma página selecionada. O mockup ilustra também a futura experiência compartilhada do Pet. [Mockup navegável](../previews/painel-tokibi/painel-tokibi-preview.html)

| Entrada anterior | Local na reorganização |
| --- | --- |
| **Gadgets → Páginas** e **Widgets → Mapa de widgets** | **Painel → Páginas**. Um editor, um catálogo pesquisável, uma página ativa e um rascunho. Widgets e gadgets/atalhos entram pelo mesmo catálogo. A prévia e a edição compartilham a página selecionada. |
| **Pets** e **ESP32 Deck → Companions → Cuidar do pet** | **Painel → Pet**, com **Pet do Desktop** e **Pet do Deck** acessíveis nessa área. A entrada própria no Mobile faz parte da etapa de sincronização do progresso. **Mostrar pet na barra** fica no cabeçalho de **Barra de tarefas**. |
| **Gadgets → Geral → Dispositivos** e **ESP32 Deck → Placa** | **Painel → Dispositivos** separa o acesso ao Android da experiência do ESP32 Deck. **Placa** abre na prévia. Em **Gerenciar placa → Conexão**, **Configurar conexão e envio** abre o formulário que edita transporte, formato de envio e reconexão. **Lago**, agentes, aprovações e OpenBot ficam acessíveis no Deck. |
| **Painel → Widgets da barra** | **Área de Trabalho → Barra de tarefas** gerencia os widgets instalados. A aba **Widgets** adiciona. As preferências dos Notches ficam em **Notch**. |
| **Gadgets → Atalhos, Regras, Webhooks, Geral e Avançado** | **Configurar Painel**, no cabeçalho do **Painel**, abre **Geral** dentro da moldura do módulo. **Atalhos** cadastra as ações, **Regras** configura as automações, **Webhooks** reúne integrações e pareamento em rede, e **Avançado** agrupa JSON, diagnóstico e manutenção. A página **Atalhos** continua em **Painel → Páginas** para montar e usar as ações cadastradas. [Preview das configurações](../previews/painel-tokibi/painel-tokibi-preview.html#configuracoes) |

Cada página tem uma identidade, ordem e opções compartilhadas. Android e ESP32 Deck devem receber a mesma seleção de widgets e gadgets e adaptar o layout ao visor. No Deck, cada item pode começar com um resumo legível quando o cartão completo ainda estiver em desenvolvimento. Comandos por toque devem refletir quais ações o firmware aceita. **Do PC** é o endereço atual do resumo e a entrada a evoluir para as páginas do painel.

| Destino | Confirmado no código | Trabalho para chegar à proposta |
| --- | --- | --- |
| Android e companion web | O Mobile já lê `pages`, `widgets` e `shortcuts` de `/api/state`, renderiza os componentes e possui ações para controles compatíveis. O `companion` dessa resposta representa personagem e traje. [Cliente Mobile](../apps/mobile/src/main.ts) | Dar à área Pet um endereço próprio e ler o estado de progresso compartilhado. |
| ESP32 Deck | O emissor serializa até seis widgets como cartões de resumo da página ativa. Bryan confirmou que o ESP32-S3 físico já recebe os dados em **Do PC**. A prévia de grade no Windows pode usar um layout mais rico. [Emissor compacto](../crates/tokibi-core/src/esp32_rgb565.rs) · [Tela Do PC](../firmware/tokibi-gadgets-es3c35p/main/deck_screen.cpp) | Receber as páginas e a ordem dos itens, navegar pelo próprio visor e implementar a apresentação e as ações válidas de cada widget ou gadget. |
| Pet | Pets no Desktop, pet do Deck e NVS da placa já têm estado gravado. O Deck e a placa já trocam estado e ações. [Pets no Desktop](../apps/windows/frontend/src/components/pets-state.ts) · [Pet do Deck](../apps/windows/frontend/src/components/deck-pet.ts) · [Pet na placa](../firmware/tokibi-gadgets-es3c35p/main/pet_screen.cpp) | Definir a origem compartilhada do estado e a migração dos saves existentes. Conferir XP, moedas, cuidados e reconexão antes de habilitar escrita pelo Mobile. |

O Desktop já reúne as áreas com o editor atual e seus dados salvos. As próximas etapas são evoluir o protocolo e o renderizador do Deck para as páginas compartilhadas e entregar a área Pet do Mobile com leitura do estado compartilhado. Ações de cuidado pelo Mobile dependem da reconciliação das alterações offline.

## Como as áreas conectadas usam a configuração

### Páginas do Hub, app mobile e visor ESP32-S3

1. Edite a composição em **Painel → Páginas**. A aba **Widgets** usa o mesmo rascunho e insere widgets na página escolhida. **Descartar** e **Salvar** ficam no cabeçalho do módulo. **Salvar** envia a configuração ao backend do Tokibi, que valida e grava `hub-config-v1.json` no diretório local do app. [Editor e Mapa](../apps/windows/frontend/src/components/gadgets-hub-module.ts) · [Validação e gravação](../apps/windows/src-tauri/src/gadgets_hub_engine.rs)
2. O APK Android e o companion web leem as páginas validadas do Hub. Os clientes recebem revisões pelo fluxo de eventos do servidor (SSE) no navegador ou por consultas que aguardam alterações no Android. Trocar de página atualiza a seleção compartilhada em memória. **Página inicial**, em **Configurar Painel → Geral → Páginas & Retorno**, é a preferência gravada que o motor usa ao iniciar. [Cliente mobile](../apps/mobile/src/main.ts) · [Motor de páginas](../crates/tokibi-core/src/gadgets_hub.rs)
3. **Configurar Painel → Geral → Dispositivos** edita transporte, porta COM e formato de envio. Na ES3C35P, o **Estado compacto** alimenta **Do PC** com até seis cartões de resumo. O RGB565 completo atende receptores compatíveis. O envio automático usa a página ativa e a COM configurada. **Enviar Quadro Agora** valida e salva o rascunho antes do envio manual. [Envio no Desktop](../apps/windows/src-tauri/src/gadgets_hub_engine.rs) · [Receptor do firmware](../firmware/tokibi-gadgets-es3c35p/main/dock_receiver.cpp) · [Tela Do PC](../firmware/tokibi-gadgets-es3c35p/main/deck_screen.cpp)

### Controles do Deck e da placa

O Lago abre direto na cena. A coluna de acompanhamento mostra o estado vazio ou a ficha do agente selecionado, com filas de atenção e conclusão quando há itens. Em janelas estreitas, a coluna vem abaixo da cena e antes da galeria. **Placa** abre no visor e deixa o seletor de telas junto à prévia. **Gerenciar placa** reúne Conexão, Rede, Atualizações e OpenBot. O cuidado do Pet fica em **Painel → Pet → Pet do Deck**.

| Se a intenção for… | Use | Comportamento conferido no código |
| --- | --- | --- |
| Configurar o transporte ou enviar uma página | **Configurar Painel → Geral → Dispositivos**. O Deck chega lá por **Placa → Gerenciar placa → Conexão → Configurar conexão e envio**. | O comando nativo usa a configuração do Hub e envia pela ponte de dispositivos. O atalho abre o formulário. |
| Comparar tela, formato, brilho, escurecimento, cenário ou proteção de CPU | **ESP32 Deck → Placa** e **ESP32 Deck → Ajustes da prévia**. | Os controles manipulam o estado da prévia na janela. **Gerenciar placa** reúne cadastro de exemplo em Conexão e os fluxos simulados de Rede e Atualizações. |
| Ajustar o brilho do hardware | **Ajustes na própria placa**. | O firmware aplica o brilho ao soltar o controle de tela. [Ajustes da placa](../firmware/tokibi-gadgets-es3c35p/main/hub_screen.cpp) |
| Responder a uma solicitação real de aprovação | **Tela de aprovação na placa física**, com a sessão serial ativa. | A placa devolve a decisão ao Tokibi pela serial. Os botões equivalentes no visor simulado do Deck pertencem à demonstração. [Tela de aprovação](../firmware/tokibi-gadgets-es3c35p/main/deck_screen.cpp) · [Ponte serial](../apps/windows/src-tauri/src/platform/windows/device_bridges.rs) |
| Acompanhar agentes reais ou configurar OpenBot | **ESP32 Deck → Lago** e **Placa → Gerenciar placa → OpenBot**. | Os agentes reais vêm do backend. OpenBot tem controles próprios e opcionais. A troca para a lista de exemplos é local à interface do Deck, enquanto a ponte real continua operando. [Controles do Deck](../apps/windows/frontend/src/components/deck-module.ts) · [Prévia e agentes](../apps/windows/frontend/src/components/deck-app.ts) |

O leitor local do OpenBot consulta a lista de agentes e os pedidos pendentes. Os hooks nas pastas dos agentes alimentam presença e atividade. Ambos chegam ao quadro que o Tokibi Desktop usa no **Lago** e envia pela ponte serial ao Deck. Valide primeiro um agente real no **Lago**, depois acompanhe o mesmo agente na placa. [Leitor](../apps/windows/src-tauri/src/platform/windows/openbot_adapter.rs) · [Hooks](../apps/windows/src-tauri/src/platform/windows/openbot_hooks.rs) · [Envio serial](../apps/windows/src-tauri/src/platform/windows/device_bridges.rs)

### Progresso do pet e exibição

- **Painel → Pet → Pet do Desktop** grava `tokibi-desktop.pets.v2` com nível, XP e preferências da apresentação. Tarefas do Windows-Use concluídas e tempo de uso do app alimentam esse progresso. Em **Evoluções**, qualquer forma pode ser escolhida para o Painel e para a barra desde o nível zero. A escolha preserva o progresso. **Seguir evolução** volta a exibir a forma do nível atual. Quando falta um save do Desktop, o app importa uma vez o nível e a fração de XP do save que a barra usava antes. [Estado de Pets](../apps/windows/frontend/src/components/pets-state.ts) · [Fontes de XP](../apps/windows/frontend/src/components/pets-xp-sources.ts)
- **Painel → Pet → Pet do Deck** grava `tokibi.deck.pet` com XP total, corações, alegria, energia, moedas e sono. A barra conserva as reações a sono e corações desse save. **Barra de tarefas → Mostrar pet na barra** controla a visibilidade. O traje do Maguinho em **Configurar Painel → Geral → Companion** pertence à configuração do painel. [Progresso do Deck](../apps/windows/frontend/src/components/deck-pet.ts) · [Leitura na barra](../apps/windows/frontend/src/taskbar-pet.ts)
- **ESP32-S3** grava seu estado local em memória não volátil (NVS). Conectado ao PC, exibe o estado enviado pelo Deck e devolve interações como pedidos. Ao reconectar, o Deck pode adotar os dados da placa se ela acumulou mais XP. Os botões de teste de XP e corações no Deck atuam sobre o progresso salvo. [Ponte no Desktop](../apps/windows/frontend/src/components/deck-app.ts) · [Progresso na placa](../firmware/tokibi-gadgets-es3c35p/main/pet_screen.cpp)

### Widgets da barra e preferências dos dois Notches

Em **Notch → Configurar Notch**, escolha **Top Notch** ou **Taskbar Notch** uma vez para editar **Abas**, **Widgets do Painel** e **Comportamento**. A prévia mantém os quatro modos de visualização. Abaixo dela ficam a mídia compartilhada e a integração com o navegador no app Windows. Em janelas estreitas, a sequência é prévia, configuração e mídia compartilhada.

| Preferência | Onde editar e como chega à superfície |
| --- | --- |
| Widgets da barra | **Área de Trabalho → Barra de tarefas → Widgets na barra** edita a lista `taskbarWidgets`. O botão **+** da barra abre **Widgets**, filtrada pela barra. |
| Acabamento, formato, altura e pet da barra | **Barra de tarefas**. As preferências são salvas pelo app em `tokibi-desktop.modules.v1` e entregues à janela nativa da barra pelo estado do Tauri. |
| Preferências da barra do Windows | **Barra de tarefas → Preferências do Windows** mostra **Barra e ícones** e **Monitores e agrupamento**. **Abrir configurações do Windows** leva à tela do sistema que edita essas opções. |
| Abas do Top Notch e do Taskbar Notch | **Notch → Abas**. Cada superfície grava sua ordem, visibilidade e aba inicial. A preferência inicial antiga é aplicada aos dois perfis na migração. Atalhos e pedidos do agente ainda podem abrir Rotinas diretamente. |
| Abas personalizadas | **Notch → Abas → Nova aba**. Cada superfície pode guardar até 12 abas personalizadas. O editor de grade 12×6 permite adicionar, mover e redimensionar cartões e escolher o nome e o ícone Material da aba. Salvar aplica o rascunho ao perfil do Notch selecionado. As abas do Android são editadas em **Painel → Páginas**. |
| Cartões de Widgets | **Widgets**, com o filtro **Notch**. A busca e as categorias ajudam a localizar cartões. Cada linha aceita Top Notch e Taskbar Notch como destinos independentes. A ordem é editada no cartão Widgets do Painel. O primeiro cartão libera a aba Widgets no destino. A composição salva ordem e seleção por superfície em `tokibi-desktop.modules.v1`. A grade do Android continua em `hub-config-v1.json`. |
| Steam como mídia de reserva | **Notch → Mídia compartilhada**. A opção entra na leitura de mídia que o backend distribui ao Top Notch e ao Taskbar Notch. |
| Comportamento de cada superfície | **Notch → Comportamento**. A apresentação inicial pertence ao Top Notch. O modo de abertura e a posição na barra pertencem ao Taskbar Notch. O formulário exibe os controles da superfície selecionada e grava nas preferências existentes. |
| Atalho global e Windows-Use | **Ajustes → Notch** edita o atalho global. **Ajustes → Agente Windows-Use** edita o provedor e a memória. Nos dois Notches, **Rotinas → Abrir Rotinas no Tokibi** leva à agenda e ao agente na janela principal. |

O [formulário de Notch](../apps/windows/frontend/src/settings/notch-settings.ts) atualiza as preferências locais. A [janela da barra](../apps/windows/frontend/src/taskbar-window.ts) aplica os widgets e preferências inferiores. O [motor de mídia](../apps/windows/src-tauri/src/media_smtc.rs) publica a leitura compartilhada.

Os nomes e os identificadores de origem vêm do catálogo do Painel. A apresentação compacta contempla Relógio, Relógio analógico, Relógios mundiais, Calendário, Progresso do tempo, Clima, Previsão, Sol e lua, Tocando agora e quatro variantes do Bloco de métrica. Cada Notch pode usar uma combinação diferente. O seletor oferece os itens com suporte ao formato compacto. Ações do Control Deck e os demais itens do catálogo seguem disponíveis no Painel. O Android continua usando as páginas do Hub na grade 12×6.

### Evidência de integração

| Alvo | Resultado da rodada |
| --- | --- |
| Protocolo do ESP32 | Em bancada, pacotes do Rust chegaram ao receptor do firmware, compilado para o PC com adaptadores de teste para USB e FreeRTOS. O receptor leu a página e os agentes. O Rust leu as duas decisões sintéticas devolvidas pelo receptor. [Teste de bancada](../tools/deck_link_host_test/) |
| Placa física | Bryan confirmou o recebimento de dados em **Do PC** no ESP32-S3. O bloqueio observado desde então é detectar os agentes do OpenBot no Tokibi Desktop para que apareçam no Deck. |
| OpenBot | Em 16/12/2026, a inspeção local encontrou o marcador de leitura habilitada e o endereço salvo. A porta local configurada estava sem servidor escutando, por isso a listagem e os pedidos de uma sessão real ainda precisam ser conferidos. |
| APK Android | O APK 0.1.7 teve a assinatura v2 validada. Os dois APKs locais são idênticos e seus 18 arquivos mobile coincidem byte a byte com os recursos do Android e do Desktop. Em 16/12/2026, o ADB continuava sem listar um aparelho. Falta conferir pareamento e atualização das páginas salvas no Painel. |
| Janelas nativas | O processo do Tokibi respondeu e o Windows listou a **Barra do Tokibi** em 16/12/2026. A inspeção anterior pela ferramenta de interface ficou sem aprovação. Falta validar os fluxos de navegação com IPC real e as abas personalizadas nos dois Notches, incluindo a persistência após reabrir. |

## O que precisa estar no Git para o frontend compilar

| Material | Papel no projeto |
| --- | --- |
| `previews/tokibi-notch/tokibi-top-notch-preview.html`, `tokibi-notch-calendar.css` e `tokibi-weather-icons.js` | São fontes compartilhadas, consumidas por Vite via `top-notch-content.ts`. As três exceções em `.gitignore` incluem os arquivos usados no build. A abertura avulsa do HTML usa o CSS e o JavaScript ao lado dele. [Documento do Top Notch](../previews/tokibi-notch/tokibi-top-notch-preview.html) · [Imports do aplicativo](../apps/windows/frontend/src/top-notch-content.ts) |
| `previews/tokibi-widget-map/` | Bancada independente do Mapa de widgets, com regra própria de inclusão no Git. O catálogo integrado ao app é montado em `src/components/`. [Bancada](../previews/tokibi-widget-map/widget-map-preview.html) · [Controlador no app](../apps/windows/frontend/src/components/gadgets-hub-module.ts) |
| `previews/esp32-agents-deck/` | Histórico de protótipos. A interface do Deck está em `src/components/deck-app.ts`. A referência v14 no cabeçalho é de origem do desenho. [Código do Deck](../apps/windows/frontend/src/components/deck-app.ts) |
| `tools/`, `previews-pixel-arts/`, `public/pets/` e `pet_pack/` | Os scripts de exportação em `tools/` e suas saídas têm papéis diferentes. O acervo de revisão e os packs comprados ou gerados para uso local continuam sob as regras de exclusão existentes. Antes de mover um exportador, confira os destinos de runtime e a origem da arte que ele lê. [Ferramentas](../tools/README.md) |
| `docs/` | O índice identifica os documentos do repositório e o acervo local. Planos antigos do Deck, roteiros e fichas locais de cenário entram pelo acervo. O mapa atual e os limites das integrações têm entradas versionáveis. [Índice](README.md) |

## Decisões e próximas rodadas

| Estado | Item | Decisão ou evidência necessária |
| --- | --- | --- |
| Aplicado · 15/12/2026 | Ajustes do Windows | Agrupados em quatro áreas. O atalho global saiu do cartão do agente e usa a preferência existente. Saiu o rodapé de apresentação e o selo genérico de salvamento. |
| Aplicado · 15/12/2026 | Código de configuração e documentação | Os controladores de preferências do agente e do Notch foram movidos para `src/settings/` com a navegação. O índice de documentação aponta para os caminhos atuais e identifica o acervo local. |
| Aplicado · 16/12/2026 | Organização da Barra de tarefas | **Mostrar pet na barra** fica ao lado da ação de aplicar ou restaurar o visual. O resumo do Windows agrupa as leituras em duas listas. Os três widgets da barra e seu atalho foram reunidos no Painel. |
| Aplicado · 19/12/2026 | Widgets da barra na Área de Trabalho | Removida do Painel a aba que servia de atalho. A edição fica em **Área de Trabalho → Barra de tarefas** e o botão **+** da barra abre a Galeria. |
| Aplicado · 15/12/2026 | Rotinas e Windows-Use | A janela principal tem uma tela para planejar o dia, acompanhar o agente e responder a pedidos de aprovação. Top Notch e Taskbar Notch mantêm o painel compacto e abrem a tela completa pelo botão **Abrir Rotinas no Tokibi**. |
| Aplicado · 16/12/2026 | Conexão do ESP32-S3 e prévias do Deck | **Placa** abre no visor. **Gerenciar placa → Conexão** encaminha para o editor real de transporte em **Configurar Painel → Geral → Dispositivos**. O cadastro de exemplo e os fluxos de Rede e Atualizações estão marcados como simulação. |
| Mapeado · 15/12/2026 | Fluxos entre Deck, Gadgets, Widgets, Pets, Barra de tarefas e Notches | Os donos, atalhos e consumidores estão no mapa acima. Antes de consolidar o progresso de Pets e do Deck, definir como combinar XP, recursos e partidas salvas de ambas as versões e da placa. |
| Aplicado no Desktop · 15/12/2026 | Painel compartilhado | Uma entrada para editar páginas, cuidar do Pet e configurar os destinos. Catálogo, grade e rascunho existentes. A expansão das páginas no firmware e o progresso compartilhado com o Mobile seguem como etapas próprias. [Mockup do Painel](../previews/painel-tokibi/painel-tokibi-preview.html) |
| Aplicado no Desktop · 15/12/2026 | Abas e widgets dos Notches | **Notch → Editar abas** salva ordem, visibilidade, aba inicial e cartões do catálogo em cada superfície. As páginas Android continuam editadas em **Painel → Páginas**. |
| Aplicado no Desktop · 15/12/2026 | Catálogo e visual dos widgets dos Notches | **Notch → Widgets do Painel** reúne os destinos por item. Os cartões usam fundo preto comum, agrupam as informações de cada tipo e reservam espaço para gráficos e ações. |
| Aplicado no Desktop · 23/12/2026 | Aba Widgets | Substitui o Catálogo do Painel, a Galeria da Área de Trabalho e o catálogo do Notch. Cada item mostra onde já está em uso. A placa e o celular continuam dependendo de **Salvar**. |
| Aplicado no Desktop · 23/12/2026 | Nome do grupo na área de trabalho | O botão **+** sobre o grupo de ícones abre o campo de nome. **Ambientes → Grupos** continua com a lista completa. |
| Aplicado no Desktop · 16/12/2026 | Editor de abas personalizadas | **Editar abas → Nova aba** usa a geometria 12×6 e as regras de encaixe do Painel. Cada Notch armazena suas próprias composições e renderiza a grade na aba escolhida. |
| Aplicado no Desktop · 16/12/2026 | Layout das configurações do Notch | Um seletor de superfície controla Abas, Widgets do Painel e Comportamento. Prévia e configurações dividem o espaço em janelas largas. A mídia compartilhada sai da lista de configurações por superfície. |
| Aplicado · 15/12/2026 | Dependências de compilação do Notch | Liberadas as três fontes importadas pelo frontend. O recorte de arquivos elegíveis ao Git reproduziu a falta dos arquivos antes do ajuste e compilou após a inclusão. |
| Mapeado · 15/12/2026 | Documentação fora do Git | O índice do repositório aponta para a documentação atual e identifica o acervo local. Corrigidos os links das fichas de cena no README do Windows. |
| Mapeado · 15/12/2026 | Saídas de exportadores de arte | O [inventário das ferramentas](../tools/README.md) relaciona as fontes, as saídas do app e do firmware, os packs locais e as bancadas de revisão. Registra as aprovações encontradas e as fontes necessárias para regenerar os derivados. |
| Aplicado · 15/12/2026 | Seleção do boot da ES3C35P | O boot animado usa o original de 48 quadros como padrão. A Succubus de 80 quadros usa o pacote local e a opção de build `TOKIBI_BOOT_SUCCUBUS`. A execução física da variante de 80 quadros segue pendente. [Instruções de build](../firmware/tokibi-gadgets-es3c35p/README.md#boot-animado-do-tokibi) |
| Prioridade atual | Detecção dos agentes do OpenBot | Com uma sessão real em execução, verificar se o Desktop recebe presença e atividade pelos hooks e pedidos pela API local. Confirmar o agente no Lago e depois na placa. |
| Pendente | Páginas no ESP32 Deck | Partir do resumo em **Do PC** já confirmado por Bryan. Entregar a lista de páginas na ordem do Painel e permitir troca local no visor. Definir a apresentação de cada item e liberar ações por toque conforme o suporte do firmware. |
| Pendente | Área Pet no Mobile | Entregar primeiro a visualização do progresso sincronizado. Definir a origem e a compatibilidade dos saves do Desktop, do Deck e da placa antes de aceitar ações de cuidado e reconciliar eventos após desconexão. |
| Pendente antes de distribuir | Fontes da reorganização no Git | A árvore local contém fontes de build ainda sem rastreamento, incluindo o sprite Material, as três fontes do documento Notch e os controladores de `src/settings/`. Conferir a composição da entrega e compilar a partir dos arquivos incluídos. |

Ao fechar uma rodada, registre aqui os caminhos e as decisões que continuam úteis para o trabalho seguinte. Nos casos pendentes, indique qual referência, consumidor ou decisão falta verificar.

## Plano para concluir a Onda 1 do Painel

O primeiro lote integra Timer rápido, Cronômetro, Lista de tarefas, Nota, Título e Botões de página. O host mantém o estado dos cartões e importa a lista local de Rotinas uma vez. O Companion opera os cartões das páginas publicadas pelo canal pareado. A lista de tarefas da placa exibe um resumo de leitura. [Estado e persistência](../apps/windows/src-tauri/src/panel_widgets.rs) · [Renderização compartilhada](../apps/windows/frontend/src/state/panel-widgets.ts)

O ponto de partida é a aba **Widgets**. Cada cartão da Onda 1 deve cumprir a função anunciada numa página salva do Painel, com o comportamento do Companion Android conferido. Para o ESP32-S3, o aceite cobre os cartões que o catálogo oferece para a placa e as ações que cada um anuncia. O modo **Eventos de exemplo** serve para experimentar a composição. [Catálogo do Painel](../apps/windows/frontend/src/state/gadgets-hub-catalog.ts) · [Catálogo da placa](../apps/windows/frontend/src/components/gadgets-board-editor.ts) · [Cliente Android](../apps/mobile/src/main.ts)

### Reaproveitamento confirmado no código

| Cartão | O que já existe | Trabalho no Painel |
| --- | --- | --- |
| **Timer rápido e Cronômetro** | A barra implementa prazo, tempo acumulado, iniciar, pausar, zerar e voltas. A Área de Trabalho usa as mesmas funções e oferece botões para tocar ou clicar. Cada janela mantém seu estado em memória. [Ações da barra](../apps/windows/frontend/src/desktop-widgets/bar-widgets.ts) · [Cartões da área](../apps/windows/frontend/src/desktop-widgets/area-faces-clocks.ts) | Extrair cálculos e transições que independem da janela. Ligar os presets e as voltas ao cartão salvo. Guardar prazo, pausas e voltas por cartão para acompanhar na página reaberta e para o Android receber o mesmo estado quando pareado. |
| **Lista de tarefas** | Área e barra já leem a lista de **Rotinas** e marcam conclusão pelo identificador. O widget do Painel também tem opções para cadastrar uma lista própria e reiniciar suas marcações a cada dia. [Armazenamento de Rotinas](../apps/windows/frontend/src/desktop-widgets/tasks-store.ts) · [Cartões de tarefas](../apps/windows/frontend/src/desktop-widgets/area-faces-tasks.ts) | Disponibilizar **Lista própria** e **Rotinas** como origens. Associar páginas antigas com `items` à lista própria. No modo Rotinas, compartilhar leitura e gravação com a lista atual, inclusive no mesmo processo. Na conexão pareada, transmitir apenas os itens exibidos e gravar o estado desejado de conclusão por identificador para que um reenvio produza o mesmo resultado. |
| **Nota e Título** | O Post-it da área e da barra já lê texto, cor e estado vazio. A placa lê o texto configurado nos dois cartões. [Post-it](../apps/windows/frontend/src/desktop-widgets/bar-widgets.ts) · [Cartões da placa](../crates/tokibi-core/src/esp32_board_deck.rs) | Reusar a normalização de texto e a apresentação de nota vazia, adaptando a cor configurada no Painel. Renderizar `text` nos dois cartões da página salva e no Android. |
| **Contador** | **Contagem** da Área de Trabalho calcula tarefas pendentes. **Beber água** já incrementa, decrementa e limita um valor por dia. [Contagem de tarefas](../apps/windows/frontend/src/desktop-widgets/area-faces-tasks.ts) · [Contador de água](../apps/windows/frontend/src/desktop-widgets/bar-widgets.ts) | Aplicar o padrão do contador de água com armazenamento por cartão, passo configurado, botões de mais e menos, zerar e reinício diário opcional. |
| **Botões de página** | O Companion Android já troca de página pelo mesmo fluxo usado no seletor e no gesto de navegação. [Navegação do Companion](../apps/mobile/src/main.ts) | Usar os identificadores selecionados no cartão, marcar a página ativa e ignorar destinos apagados. Ligar a prévia com o rascunho atual e a página publicada com a navegação do Companion. |
| **Pomodoro e Perfis de foco** | A barra tem um ciclo em memória. A placa envia iniciar, pausar e zerar para `BoardFocusTimer`. O `FocusEngine` do Core oferece transições de foco e pausa, mas a aplicação Windows ainda usa o cronômetro simples da placa para os sinais do Painel. [Cronômetro da placa](../crates/tokibi-core/src/deck_board_link.rs) · [Motor de foco](../crates/tokibi-core/src/focus.rs) · [Sinais do Painel](../apps/windows/src-tauri/src/gadgets_hub_engine.rs) | Fazer o Core manter a sessão do Painel e encaminhar a ela os comandos do Windows, do Android pareado e da placa. Usar `FocusEngine` para as transições que ele já cobre e completar as opções de duração, sequência e pausa longa do catálogo. Perfis de foco seleciona uma configuração dessa sessão. |

### Ordem de implementação

1. **Relógios, tarefas e navegação.** Entregar Timer rápido, Cronômetro, Lista de tarefas, Nota, Título e Botões de página. Começar pela página salva no Windows. Ligar a leitura e as ações correspondentes no Android antes de dar cada cartão por concluído.
2. **Cartões locais e clima.** Fazer Contador, Respirar e Frase funcionarem. Respirar precisa de iniciar, parar e alternar as fases do padrão selecionado, com animação suspensa fora de vista. Frase pode partir da lista e do intervalo já interpretados pela placa. Em Sol e lua, completar a exibição da fase lunar e aproveitar o dado UV consultado pelo Notch quando disponível na fonte meteorológica compartilhada. Proponho chamar o cartão atual de **Condições do ar**, refletindo umidade, vento e sensação térmica, e planejar índice de poluição e partículas como integração própria. [Frases da placa](../crates/tokibi-core/src/esp32_board_deck.rs) · [Cartões de clima](../apps/windows/frontend/src/state/calendar-weather.ts) · [Consulta UV no Notch](../apps/windows/src-tauri/src/notch_weather.rs)
3. **Sessão de foco e Smart Stack.** Unificar o Pomodoro do Painel com os comandos da placa, adicionar Perfis de foco e conferir que todos os clientes pareados veem a mesma fase. Montar o Smart Stack depois que seus cartões filhos estiverem funcionais. Ele deve exibir o conteúdo real da camada atual e alternar por toque ou intervalo, mantendo apenas a camada visível inscrita em atualizações. [Opções e prévia do Painel](../apps/windows/frontend/src/components/gadgets-hub-live-preview.ts)
4. **Playlists e revisão da base.** **Abrir playlists** reutiliza os atalhos de URL cadastrados no Painel. Selecione os atalhos em **Opções** do cartão e salve a página. O Painel e o Companion pareado disparam a abertura no navegador do Windows. A integração que consulta a biblioteca e controla a reprodução do Spotify entra na Onda 3. [Atalhos do Hub](../apps/windows/src-tauri/src/gadgets_hub_engine.rs) · [Revisão no Companion](#revisão-da-onda-1-no-companion)

Os quatro lotes foram entregues. O host mantém a sessão Pomodoro compartilhada pelo Painel, pelo Companion e pelo Deck da placa. Perfis de foco selecionam as durações da próxima sessão. O Smart Stack guarda as opções por camada. A revisão de paridade do quarto lote foi concluída no código do Companion. [Diário de desenvolvimento](../dev_diary.md)

### Revisão da Onda 1 no Companion

Os 28 cartões da Onda 1 têm renderizadores no Companion. Os oito ajustes encontrados na revisão foram implementados em `0.6.0`. A verificação interativa em aparelhos pareados está pendente. [Catálogo](../apps/windows/frontend/src/state/gadgets-hub-catalog.ts) · [Renderizadores compartilhados](../apps/windows/frontend/src/state/panel-time.ts) · [Renderização do Companion](../apps/mobile/src/main.ts)

| Widget | Paridade implementada |
| --- | --- |
| Relógio analógico | Exibe os segundos, os números, o fuso e o rótulo definidos no cartão. |
| Relógios mundiais | Exibe as cidades e os fusos configurados. A lista permite rolar quando os horários ocupam mais de uma linha. |
| Progresso do tempo | Mostra dia, semana, mês e ano e respeita as opções de ano e porcentagem. |
| Contagem regressiva | Usa o rótulo salvo e exibe dias e horas até a data configurada. A exibição das horas é opcional. |
| Lua | Exibe fase, iluminação e idade opcional com o cálculo já usado em Sol e lua. |
| Relógio | Respeita a visibilidade de status, data e clima. A linha de cotas usa os provedores selecionados no cartão e a preferência geral de consumo usado ou restante. |
| Clima | Respeita as opções de sensação térmica e máxima/mínima, inclusive no cartão compacto. |
| Companion Tokibi | Mostra o estado conforme a opção do cartão e permite desativar a dança naquele cartão. Usa as animações existentes dos quatro trajes, com foco, descanso e interação por toque. |

Os outros 20 têm caminho funcional no código do Companion. São Pomodoro, Timer rápido, Cronômetro, Previsão, Sol e lua, Condições do ar, Tocando agora, Volume, Sessões de IA, GitHub, Nota, Lista de tarefas, Contador, Respirar, Frase, Título, Smart Stack, Botões de página, Perfis de foco e Abrir playlists. O Smart Stack oferece os tipos que já têm suporte nas duas telas e só monta a camada ativa da pilha. [Cartões compartilhados](../apps/windows/frontend/src/state/panel-widgets.ts) · [Tipos do Smart Stack](../apps/windows/frontend/src/state/panel-stack.ts)

### Critérios de aceite da implementação

- Adicionar pelo catálogo, editar, salvar e reabrir uma página existente e uma nova. Conferir dados reais ou um estado vazio claro. Na demonstração, experimentar os controles com dados descartáveis.
- Validar Timer e Cronômetro após pausar, fechar e reabrir. Conferir voltas, vencimento e aviso de término. Em Lista de tarefas, marcar no Painel e conferir em Rotinas e na Área de Trabalho. Repetir a gravação de conclusão e conferir a virada do dia nas listas com reinício diário.
- Conferir navegação com página renomeada ou removida, troca de camada do Smart Stack, reconexão do Android e ações por toque anunciadas na placa. Depois de fechar a página, conferir que o desenho e as atualizações dos cartões visíveis param e que a duração continua calculável ao reabrir.
- Rodar os checks TypeScript do Desktop e do Mobile e compilar a parte nativa. Conferir as ações numa página salva no Windows, no Android pareado e no ESP32-S3 com o firmware correspondente.

## Onda 2 do Painel

A Onda 2 corresponde aos cartões marcados como **Telemetria & Deck Windows** no [catálogo](../apps/windows/frontend/src/state/gadgets-hub-catalog.ts).

### Primeiro lote · telemetria do Computador

Entregue no código em `0.7.0`. Bloco de métrica, Medidor, Gráfico, Memória & discos, Detalhes da GPU e Principais processos usam [um renderizador](../apps/windows/frontend/src/state/panel-telemetry.ts) no Painel, no Companion e no Smart Stack. A placa resolve a mesma opção em [`board_metric`](../crates/tokibi-core/src/esp32_board.rs).

| Regra | Comportamento |
| --- | --- |
| Opção salva | Prevalece sobre o título. Sem opção, vale a métrica citada no título, no subtítulo ou no ID. |
| Leitura ausente | Aparece como "--". Isso inclui PC sem bateria e o período antes da primeira coleta. |
| Gráfico na placa | Mostra a primeira série escolhida. Sem escolha, mantém a rede. |
| Detalhes da GPU | Usa a placa principal. Outras placas e sensores de temperatura, potência e ventoinha dependem de um novo coletor. |

A conferência no app Windows, no Android pareado e na placa física está pendente.

### Segundo lote · áudio

Implementado no código em `0.7.0`. Os 14 cartões usam [um renderizador](../apps/windows/frontend/src/state/panel-audio.ts) no Painel, no Companion e no Smart Stack. A placa aplica as mesmas opções em [`esp32_board_deck.rs`](../crates/tokibi-core/src/esp32_board_deck.rs).

| Regra | Comportamento |
| --- | --- |
| Alvo escolhido | Vale pelo nome. Ausente, o cartão avisa e não controla outro dispositivo ou aplicativo. |
| Volume do aplicativo sem escolha | Controla o primeiro aplicativo que está tocando. |
| Dispositivo padrão | A troca é conferida no Windows. Se falhar, as configurações de som são abertas no PC. |
| Apertar para falar | Expira em 5 s sem renovação no Painel e no Companion. Na placa, um toque liga e outro desliga. |
| Foco de aplicativo | Solo silencia os outros e Foco reduz o volume deles. A saída de cada aplicativo não muda. |
| Barras de áudio | Mostram picos recentes da saída padrão, sem separar frequências. |

A compilação no Windows e a conferência com dispositivos reais estão pendentes.

### Terceiro lote · mídia

Implementado no código em `0.7.0`. Os seis cartões usam [um renderizador](../apps/windows/frontend/src/state/panel-media.ts) no Painel, no Companion e no Smart Stack. A placa aplica as mesmas opções em [`esp32_board_deck.rs`](../crates/tokibi-core/src/esp32_board_deck.rs).

| Regra | Comportamento |
| --- | --- |
| Player do cartão | Vale pelo ID ou pelo nome. Fechado, o cartão avisa e não controla outro. |
| Sem player no cartão | Segue o fixado em Fontes de mídia ou, no automático, o que estiver tocando. |
| Timer para dormir | Existe um só timer. Ele baixa o volume do player nos últimos 30 s, pausa e devolve o volume. Um player escolhido que não aparece no mixer só é pausado. |
| Pausa recusada | O player fica mudo antes de o volume voltar. Sem player no mixer, o volume volta e o PC avisa. |
| Letras | A busca no LRCLIB exige a opção ligada em algum cartão ou camada ativa e envia título e artista. |

A compilação no Windows e a conferência com players reais estão pendentes.

### Quarto lote · controle do PC

Implementado no código em `0.7.0`. Os 14 cartões usam [um renderizador](../apps/windows/frontend/src/state/panel-control.ts) no Painel, no Companion e no Smart Stack. A placa aplica as escolhas em [`esp32_board.rs`](../crates/tokibi-core/src/esp32_board.rs) e [`esp32_board_deck.rs`](../crates/tokibi-core/src/esp32_board_deck.rs).

| Regra | Comportamento |
| --- | --- |
| Atalhos escolhidos | Valem na ordem salva. Um atalho removido mostra aviso e não vira outra ação. |
| Toque longo | Aciona o segundo atalho no Painel e no Companion. A placa não tem toque longo. |
| Teclas enviadas | Vão para a janela em uso ou, com o Tokibi em foco, para a última janela usada. |
| Console | Muda com o aplicativo no Painel e no Companion. Na placa, o conjunto é fixo. |
| Cenas de brilho | Valem para todas as telas com controle. Resolução e taxa de atualização não são alteradas. |

A compilação no Windows e a conferência com janelas e telas reais estão pendentes.

### Quinto lote · IA, baterias, regras, Steam e desenvolvimento

Implementado no código em `0.7.0`. Sete cartões usam [um renderizador](../apps/windows/frontend/src/state/panel-status.ts) no Painel, no Companion e no Smart Stack. Os três de cotas usam [`ai-quotas.ts`](../apps/windows/frontend/src/state/ai-quotas.ts). A placa aplica as escolhas em [`esp32_board.rs`](../crates/tokibi-core/src/esp32_board.rs) e [`esp32_board_deck.rs`](../crates/tokibi-core/src/esp32_board_deck.rs).

| Regra | Comportamento |
| --- | --- |
| Bateria do telefone | Mostra só o celular. Sem envio recente, aparece "--". |
| Baterias | Lista os aparelhos Bluetooth conectados que informam carga, o PC e o celular. |
| Cuidado com a bateria | Usa o celular ou, sem ele, o PC. A faixa inicial vai de 20% a 80%. |
| Regras | A pausa dura 1 hora e vale para todas as regras. Na placa, o cartão só informa. |
| Abrir jogos | Pelo Companion, exige a opção ligada no cartão tocado e só alcança os jogos recentes. |
| Servidores do Tokibi | Só a rede local tem botão. Desligar desconecta os aparelhos no Wi-Fi. |
| Cotas | Um provedor ou limite sem dados mostra aviso e não é trocado por outro. |

Com este lote, os 50 cartões da Onda 2 estão no código. A compilação no Windows e a conferência com aparelhos reais estão pendentes.

## Onda 3 do Painel

A Onda 3 tem 55 cartões: 43 de integração e 12 que dependem de autorização por segurança. Os que ainda não foram entregues mostram exemplos no Painel, sem dados reais, e não têm tela própria no Companion.

| Lote | Cartões | Situação |
| --- | --- | --- |
| 1 · Dados do próprio app | Calendário, Relógio por extenso, Valor enviado, Notificações, No ar, Status e Timer de reunião, Biblioteca da Steam | No código em `0.8.0` |
| 2 · Dados da internet sem conta | Taxas de câmbio, Preços de cripto, Hacker News, Feeds | No código em `0.8.0` |
| 3 · Imagens | Imagem por endereço e Porta-retrato | No código em `0.8.0` |
| 4 · OBS | OBS Studio, mixer, cenas, fontes, gravação, replay, transição e câmera virtual | No código em `0.8.0` |
| 5 · Comandos do PC com autorização | Bloqueio e telas, Energia, Processos, Trechos, Comando e Scripts | No código em `0.8.0` |
| 6 · Entrada remota | Trackpad, Ditado e Serviços | No código em `0.8.0` |
| 7 · Agenda e chamadas | Agenda, A seguir, Discord, controles e perfis de reunião | No código em `0.8.0` |
| 8.1 · Programas deste PC | Docker, Workflows do GitHub e Todos os aplicativos | No código em `0.8.0` |
| 8.2 · Casa e aparelhos | Home Assistant, Câmera, Pad MIDI, Pad OSC, Mixer externo, HTML personalizado e Computadores | No código em `0.8.0` |
| 8.3 · Música e áudio | Rádio, Fila e Favoritos do Spotify, Fila e Playlists do Plex e Ouvir o áudio do PC | No código em `0.8.0` |
| 8.4 · Amigos da Steam | Amigos e Atividade de amigos | No código em `0.8.0` |

O [levantamento de configurações](levantamento-configuracoes.md) lista onde cada um dos 133 cartões se configura, o que falta em cada tela e a ordem de trabalho.

### Primeiro lote · dados do próprio app

Implementado no código em `0.8.0`, com o [renderizador de dados](../apps/windows/frontend/src/state/panel-data.ts) usado pelo Painel, pelo Companion e pelo Smart Stack. A placa aplica as escolhas em [`esp32_board_deck.rs`](../crates/tokibi-core/src/esp32_board_deck.rs).

| Regra | Comportamento |
| --- | --- |
| Valor enviado | Mostra só a chave escolhida. Sem chave, mostra o envio mais recente, exceto a bateria do celular. |
| No ar | Acende por microfone, câmera ou valor enviado. Os valores `0`, `false`, `off` e `não` apagam. |
| Timer de reunião | Cartões com o mesmo ID contam juntos, em qualquer página. A placa não oferece este cartão. |
| Biblioteca da Steam | Mostra até 12 jogos enviados pelo host. Abrir um jogo pede um segundo toque, salvo se a opção for desligada. |

A compilação no Windows e a conferência com câmera e chamada reais estão pendentes.

### Segundo lote · dados da internet

Implementado no código em `0.8.0`, com o [renderizador](../apps/windows/frontend/src/state/panel-web.ts) comum às telas e as [consultas](../apps/windows/src-tauri/src/web_cards.rs) no host.

| Regra | Comportamento |
| --- | --- |
| Consulta | Só ocorre com o cartão em uma página salva ou camada ligada. Câmbio renova a cada hora, Cripto a cada 5 minutos, Hacker News a cada 15 e Feeds a cada 30. |
| Falha | O cartão mantém os últimos dados, mostra "Sem atualizar" e tenta de novo em 5 minutos. |
| Feeds | Aceita até 12 endereços `https` públicos no total, um por linha: `Nome \| https://...`. |
| Abrir artigo | Exige a opção ligada no cartão tocado e um endereço que ele recebeu. |

A compilação no Windows e a conferência com a internet real estão pendentes.

### Terceiro lote · imagens

Implementado no código em `0.8.0`, com o [renderizador](../apps/windows/frontend/src/state/panel-images.ts) comum às telas e o [preparo das imagens](../apps/windows/src-tauri/src/card_images.rs) no host.

| Regra | Comportamento |
| --- | --- |
| Pasta de fotos | Só é lida depois de escolhida na janela do Windows. Inclui três níveis de subpastas e até 5.000 fotos, conferidas a cada 5 minutos. |
| Troca | De 5 segundos a 1 hora. No modo aleatório, todas as fotos aparecem antes de repetir. |
| Imagem por endereço | Exige `https` público e até 8 MB. Com zero minutos, é baixada uma vez por execução. |
| Envio | A imagem segue fora do estado do Hub, reduzida e sem metadados. São até 12 imagens diferentes ao mesmo tempo. |
| Placa | Mostra uma imagem por página, em 112 × 112 pontos ampliados. A capa da música tem prioridade. |

A compilação no Windows e os testes com fotos reais e com a placa estão pendentes.

### Quarto lote · OBS

Implementado no código em `0.8.0`, com o [renderizador](../apps/windows/frontend/src/state/panel-obs.ts) comum às telas e a [conexão](../apps/windows/src-tauri/src/obs_link.rs) no host.

| Regra | Comportamento |
| --- | --- |
| Conexão | Só com o OBS deste PC, pela porta e senha do servidor WebSocket. Sem cartão nem regra que use o OBS, ela é encerrada. |
| Controle | Desligado por padrão em cada cartão. Um cartão só executa as ações que mostra. |
| Transmissão | Entrar e sair do ar pede um segundo toque no Painel e no celular. A placa não oferece esse botão. |
| Volume | O valor 100 equivale a 0 dB. Um ganho acima disso, definido no OBS, aparece como 100. |
| Replay | Aparece quando o buffer está habilitado nas configurações de saída do OBS. |

A compilação no Windows e o teste com o OBS real estão pendentes.

### Quinto lote · comandos do PC

Implementado no código em `0.8.0`, com o [renderizador](../apps/windows/frontend/src/state/panel-pc.ts) comum às telas e a [execução](../apps/windows/src-tauri/src/pc_commands.rs) no host.

| Cartão | Autorização | Comportamento |
| --- | --- | --- |
| Bloqueio e telas | Permissão de energia em Geral | Bloqueia o PC ou apaga as telas em um toque. |
| Energia | Permissão de energia em Geral | Segundo toque e 10 segundos para cancelar. O Windows ainda avisa sobre programas abertos ao reiniciar e desligar. Não aparece na placa. |
| Processos | Permissão de processos em Geral | Segundo toque. Fecha como o botão X ou encerra na hora, conforme a opção. |
| Scripts e Comando | Arquivo escolhido no Windows, item marcado e controle do cartão ligado | Um arquivo alterado precisa ser autorizado de novo. Cada script roda uma vez por vez. |
| Trechos | Item marcado e controle do cartão ligado | Digita na janela em uso. Cada quebra de linha vira Enter. |

A compilação no Windows passou. O teste com scripts, trechos e ações de energia reais está pendente.

### Sexto lote · entrada remota

Implementado no código em `0.8.0`, com o [renderizador](../apps/windows/frontend/src/state/panel-input.ts) comum às telas, o [mouse](../apps/windows/src-tauri/src/platform/windows/remote_input.rs) e os [serviços](../apps/windows/src-tauri/src/platform/windows/service_control.rs) no host. O Trackpad e o Ditado do Android exigem o APK `0.1.8`.

| Cartão | Autorização | Comportamento |
| --- | --- | --- |
| Trackpad | Mouse e ditado em Geral e controle do cartão ligado | Só no celular. Um dedo move, um toque clica, dois dedos rolam ou fazem o clique direito, e segurar arrasta. |
| Ditado | Mouse e ditado em Geral e controle do cartão ligado | Digita na janela em uso. Usa a voz do Android, o ditado do teclado no navegador ou o ditado do Windows no Painel e na placa. |
| Serviços | Serviço escolhido e, para agir, controle do cartão ligado | Parar e reiniciar pedem um segundo toque. Quando o Windows exige administrador, o cartão avisa. A placa só mostra a situação. |

A compilação e o teste no Windows e no Android estão pendentes.

### Sétimo lote · agenda e chamadas

Implementado no código em `0.8.0`, com o [renderizador](../apps/windows/frontend/src/state/panel-calls.ts) comum às telas, a [agenda](../apps/windows/src-tauri/src/agenda_feeds.rs), o [leitor iCalendar](../crates/tokibi-core/src/calendar_feeds.rs) e a [conexão com o Discord](../apps/windows/src-tauri/src/discord_link.rs).

| Cartão | O que precisa | Comportamento |
| --- | --- | --- |
| Agenda e A seguir | Endereço iCal de cada calendário | Leitura a cada 15 minutos. O botão Entrar exige a opção do cartão e só abre serviços de reunião conhecidos. |
| Discord | Aplicativo criado pela pessoa no portal do Discord e autorização no próprio Discord | Mostra o canal, as pessoas e as notificações. Silenciar, sair e entrar exigem o controle do cartão. |
| Controles do Discord | Discord aberto | Com a conexão, mostra a situação real. Sem ela, usa os atalhos padrão. |
| Controles de reunião | Teams, Zoom ou Meet abertos | Envia os atalhos padrão. A situação do microfone e da câmera na reunião não é conhecida. Sair pede um segundo toque e não aparece na placa. |
| Perfis de reunião | Nada | Fecha ou abre o microfone, ajusta o volume, pausa a música e pode abrir a reunião. Encerrar devolve o microfone e o volume. |

O Discord desfaz as mudanças de voz feitas por um aplicativo quando ele se desconecta. Tirar o último cartão do Discord pode, por isso, religar o microfone nele.

A compilação e o teste com calendários, Discord e reuniões reais estão pendentes.

### Oitavo lote, parte 1 · programas deste PC

Implementado no código em `0.8.0`, com o [renderizador](../apps/windows/frontend/src/state/panel-tools.ts) comum às telas e a [leitura e os comandos](../apps/windows/src-tauri/src/tool_cards.rs) no host.

| Cartão | O que precisa | Comportamento |
| --- | --- | --- |
| Docker | Docker ou Podman instalado | Mostra situação, CPU e memória. Iniciar é direto; parar e reiniciar pedem um segundo toque. |
| Workflows do GitHub | GitHub CLI com a conta conectada e o GitHub ligado em Geral | Mostra a última execução. Iniciar pede um segundo toque e exige o gatilho `workflow_dispatch` no arquivo. |
| Todos os aplicativos | Nada | Busca e abre o que está no menu Iniciar. Na placa, só os fixados, com a confirmação desligada. |

Os comandos exigem o controle do cartão ligado. A compilação e o teste no Windows estão pendentes.

### Oitavo lote, parte 2 · casa e aparelhos

Implementado no código em `0.8.0`, com o [renderizador](../apps/windows/frontend/src/state/panel-devices.ts) comum às telas e as [regras](../crates/tokibi-core/src/device_cards.rs) no Core.

| Cartão | O que precisa | Comportamento |
| --- | --- | --- |
| Home Assistant | Endereço e token de longa duração | Lê a casa a cada 5 segundos. Fechaduras e portões pedem um segundo toque e não viram teclas na placa. |
| Câmera | Endereço da câmera; `ffmpeg` no `PATH` para RTSP | Renova a imagem a cada 2 a 300 segundos. |
| Pad MIDI e Pad OSC | Saída MIDI ou destino OSC | Cada linha das opções vira um botão. |
| Mixer externo | Saída MIDI ou destino OSC | Envia o nível. Mostra a última posição enviada, porque o Tokibi não recebe a do outro programa. |
| HTML personalizado | Nada | Roda isolado e sem rede. Não entra no Smart Stack nem na placa. |
| Computadores | App Android | Troca o PC comandado, entre os que o celular já usou. |

A compilação no Windows e o teste com aparelhos reais estão pendentes.

### Oitavo lote, parte 3 · música e áudio

Implementado no código em `0.8.0`, com o [renderizador](../apps/windows/frontend/src/state/panel-music.ts) comum às telas e as [regras](../crates/tokibi-core/src/music_cards.rs) no Core.

| Cartão | O que precisa | Comportamento |
| --- | --- | --- |
| Rádio | Endereço direto da estação | Toca no PC, uma estação por vez. Para quando o cartão sai da página. |
| Fila e Favoritos do Spotify | Conta Premium e um aplicativo próprio no [portal do Spotify](https://developer.spotify.com/dashboard), com o retorno `http://127.0.0.1:8888/callback` | A API não toca um item da fila, então o Tokibi avança uma faixa por vez, até dez. |
| Fila e Playlists do Plex | Entrar na conta pelo navegador | Só os players anunciados na rede informam a fila e aceitam comandos. Os outros mostram apenas a faixa atual. |
| Ouvir o áudio do PC | App Android `0.1.8` ou navegador | Envia o som sem compressão. No Android, para quando o aplicativo sai da tela. |

O nível Personal da API do Spotify é [para uso pessoal e não comercial](https://developer.spotify.com/documentation/web-api/references/changes/december-2026). Por isso cada pessoa cria o próprio aplicativo; um Tokibi vendido com Spotify embutido precisaria do nível Business.

O código compilou no Windows em 23/12/2026. O teste com contas, players e celulares reais está pendente.

### Oitavo lote, parte 4 · amigos da Steam

Implementado no código em `0.8.0`, com o [renderizador](../apps/windows/frontend/src/state/panel-steam.ts) comum às telas e a [leitura](../apps/windows/src-tauri/src/steam_friends.rs) no host.

| Cartão | O que precisa | Comportamento |
| --- | --- | --- |
| Amigos da Steam | [Chave da Web API](https://steamcommunity.com/dev/apikey) e lista de amigos pública | Lê a situação a cada 30 segundos. Mostra até 60 amigos, com quem está online primeiro. |
| Atividade de amigos | A mesma conexão | Compara as leituras. Começa vazio quando o Tokibi abre e guarda os 30 eventos mais novos. |

A conta é a que está aberta na Steam deste PC, ou a do perfil escrito nas opções. As mensagens de amigos não existem nessa API.

Com esta parte, todos os cartões da Onda 3 mostram dados reais. A compilação da parte 4 e o teste com uma conta real estão pendentes.
