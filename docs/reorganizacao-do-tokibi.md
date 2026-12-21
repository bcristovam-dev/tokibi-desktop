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
| **Painel → Páginas** | Editor 12×6, prévias e a lista de 133 itens para adição direta. **Abrir catálogo**, no menu lateral, exibe o Mapa de widgets com a mesma página ativa e o mesmo rascunho. |
| **Painel → Pet** | Pet do Desktop e Pet do Deck na mesma área, cada um com seu progresso. O Desktop concentra a prévia, o XP e as evoluções, com os testes em seção recolhível. A barra acompanha a forma do Pet do Desktop. [Pet na barra](../apps/windows/frontend/src/taskbar-pet.ts) |
| **Painel → Dispositivos** | O submenu lateral alterna entre **ESP32 Deck** e **Android**. O Deck oferece Lago, Sessões, Placa e Ajustes da prévia. O Android reúne os atalhos para APK, conexão USB e pareamento por QR. |
| **Painel → Configurar Painel** | Geral, Atalhos, Regras, Webhooks e Avançado no mesmo módulo. |
| **Área de Trabalho → Barra de tarefas** | Acabamento, formato, altura, visibilidade do Pet, lista de widgets e resumo das preferências da barra do Windows. |
| **Área de Trabalho → Galeria** | Busca, prévias e adição de widgets à área de trabalho e à barra de tarefas. O botão **+** da barra do Tokibi abre a Galeria. |
| **Rotinas** | Tela principal para organizar a lista por dia e usar o Windows-Use em Chat ou Tarefa no Windows. O botão **Usar no assistente** preenche um rascunho editável. A configuração de provedor, acesso e memória fica em **Ajustes → Agente Windows-Use**. [Lista diária](../apps/windows/frontend/src/components/routines-module.ts) · [Painel do agente](../apps/windows/frontend/src/components/routines-agent.ts) |
| **Notch** | Prévia e preferências do **Top Notch** na parte superior e do **Taskbar Notch** na barra de tarefas. As duas superfícies compartilham o módulo compacto **Rotinas** com sugestões e atalhos fixados, além do acesso à tela principal de Rotinas. [Preferências dos Notches](../apps/windows/frontend/src/settings/notch-settings.ts) |

## Proposta de Painel para Mobile e ESP32 Deck

**Painel** reúne as antigas entradas **Widgets**, **Gadgets**, **Pets** e **ESP32 Deck** no Desktop. **Páginas**, **Pet** e **Dispositivos** ficam à esquerda do conteúdo quando há espaço para duas colunas. Em janelas estreitas, a navegação fica acima da área de trabalho. A prévia do editor alterna entre Mobile e ESP32-S3 com a mesma página selecionada. O mockup ilustra também a futura experiência compartilhada do Pet. [Mockup navegável](../previews/painel-tokibi/painel-tokibi-preview.html)

| Entrada anterior | Local na reorganização |
| --- | --- |
| **Gadgets → Páginas** e **Widgets → Mapa de widgets** | **Painel → Páginas**. Um editor, um catálogo pesquisável, uma página ativa e um rascunho. Widgets e gadgets/atalhos entram pelo mesmo catálogo. A prévia e a edição compartilham a página selecionada. |
| **Pets** e **ESP32 Deck → Companions → Cuidar do pet** | **Painel → Pet**, com **Pet do Desktop** e **Pet do Deck** acessíveis nessa área. A entrada própria no Mobile faz parte da etapa de sincronização do progresso. **Mostrar pet na barra** fica no cabeçalho de **Barra de tarefas**. |
| **Gadgets → Geral → Dispositivos** e **ESP32 Deck → Placa** | **Painel → Dispositivos** separa o acesso ao Android da experiência do ESP32 Deck. **Placa** abre na prévia. Em **Gerenciar placa → Conexão**, **Configurar conexão e envio** abre o formulário que edita transporte, formato de envio e reconexão. **Lago**, agentes, aprovações e OpenBot ficam acessíveis no Deck. |
| **Painel → Widgets da barra** | **Área de Trabalho → Barra de tarefas** gerencia os widgets instalados. **Área de Trabalho → Galeria** adiciona widgets. As preferências dos Notches ficam em **Notch**. |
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

1. Edite a composição em **Painel → Páginas**. **Abrir catálogo**, no menu lateral, leva ao **Mapa de widgets**, que usa o mesmo rascunho e insere widgets na página selecionada. **Descartar** e **Salvar** ficam no cabeçalho do módulo. **Salvar** envia a configuração ao backend do Tokibi, que valida e grava `hub-config-v1.json` no diretório local do app. [Editor e Mapa](../apps/windows/frontend/src/components/gadgets-hub-module.ts) · [Validação e gravação](../apps/windows/src-tauri/src/gadgets_hub_engine.rs)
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
| Widgets da barra | **Área de Trabalho → Barra de tarefas → Widgets na barra** edita a lista `taskbarWidgets`. O botão **+** da barra abre **Área de Trabalho → Galeria**. |
| Acabamento, formato, altura e pet da barra | **Barra de tarefas**. As preferências são salvas pelo app em `tokibi-desktop.modules.v1` e entregues à janela nativa da barra pelo estado do Tauri. |
| Preferências da barra do Windows | **Barra de tarefas → Preferências do Windows** mostra **Barra e ícones** e **Monitores e agrupamento**. **Abrir configurações do Windows** leva à tela do sistema que edita essas opções. |
| Abas do Top Notch e do Taskbar Notch | **Notch → Abas**. Cada superfície grava sua ordem, visibilidade e aba inicial. A preferência inicial antiga é aplicada aos dois perfis na migração. Atalhos e pedidos do agente ainda podem abrir Rotinas diretamente. |
| Abas personalizadas | **Notch → Abas → Nova aba**. Cada superfície pode guardar até 12 abas personalizadas. O editor de grade 12×6 permite adicionar, mover e redimensionar cartões e escolher o nome e o ícone Material da aba. Salvar aplica o rascunho ao perfil do Notch selecionado. As abas do Android são editadas em **Painel → Páginas**. |
| Cartões de Widgets | **Notch → Widgets do Painel → Abrir catálogo**. A busca e os grupos ajudam a localizar cartões. Cada linha aceita Top Notch e Taskbar Notch como destinos independentes. A ordem é editada no cartão Widgets do Painel. O primeiro cartão libera a aba Widgets no destino. A composição salva ordem e seleção por superfície em `tokibi-desktop.modules.v1`. A grade do Android continua em `hub-config-v1.json`. |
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
