## 2026-12-16

### Seleção livre da aparência da Succubus

- Removi a restrição por nível na seleção dos cartões em `pets-module.ts` e na leitura do save em `pets-state.ts`. A Diaba Vermelha e as demais formas podem ser escolhidas desde o ovo. **Seguir evolução** restaura a aparência do progresso atual.
- **Conferido.** TypeScript, build Vite e Edge com barra simulada. Selecionei a Diaba Vermelha nos níveis 0 e 30, confirmei o desenho no Painel e na barra, o retorno ao ovo, a persistência e a preservação do XP. `git diff --check` passou.

### Troca direta de forma da Succubus

- Em **Evoluções**, os cartões desbloqueados escolhem a aparência da Succubus com um clique. A preferência `appearanceLevel` fica em `pets-state.ts` e vale no Painel e na barra. **Seguir evolução** volta à aparência do nível atual. A troca preserva nível e XP. Saves antigos continuam no modo automático.
- **Conferido.** TypeScript, build Vite, `git diff --check` e Edge em cinco larguras. O teste conferiu escolha da forma, bloqueio por nível, retorno à evolução, persistência após recarregar, preservação de XP e a forma desenhada na barra com IPC simulado.

### Pet do Desktop e forma na barra de tarefas

- `pets-module.ts` e `pets-module.css` distribuem a prévia e o XP ao lado das evoluções em janelas largas, com os testes de progresso e animação numa seção recolhível. A lista de formas destaca a atual e os atalhos que gravam nível ficam no seletor da seção de testes.
- `taskbar-pet.ts` usa o nível do Desktop para desenhar a forma da Succubus e continua lendo sono e corações do Deck para as reações da patrulha. `pets-state.ts` aproveita o progresso anterior da barra apenas quando falta um save do Desktop, usando a mesma curva do Deck para calcular nível e fração de XP.
- **Conferido.** TypeScript, build Vite, `git diff --check` e Edge em 440, 760, 960, 1280 e 1680 px. A barra com IPC simulado trocou de forma seguindo o Desktop com um nível diferente gravado no Deck. Conferi importação, retorno ao ovo, XP, troca de aba e persistência após recarregar. A janela nativa da barra fica pendente de conferência visual.

### Retomada da integração do OpenBot com o Deck

- Bryan confirmou que o ESP32-S3 físico já recebe os dados em **Do PC**. Corrigi `docs/reorganizacao-do-tokibi.md` para registrar a confirmação e priorizar a detecção de agentes do OpenBot no Desktop antes de validar a exibição deles no Deck.
- **Conferido.** O leitor consulta a API local para pedidos pendentes e os hooks alimentam presença e atividade. O quadro resultante é usado no Lago e no pacote serial. A inspeção encontrou o marcador de leitura habilitada e o endereço salvo do OpenBot, com a porta configurada sem servidor escutando. Falta validar uma sessão real. `git diff --check` passou.

### Revisão das pendências da reorganização

- Atualizei `docs/reorganizacao-do-tokibi.md` com o caminho atual de conexão, a validação pendente nas janelas nativas e nos dispositivos, a sequência para levar as páginas ao Deck e a área Pet ao Mobile, e as fontes de build que ainda precisam entrar no Git.
- **Conferido.** `npm run check`, `npm run mobile:check` e `git diff --check`. O Windows listou a COM3 e a Barra do Tokibi em execução. O ADB não listou um aparelho. O emissor compacto continua limitado a seis widgets da página ativa. A rodada consultou o estado dos dispositivos, sem enviar quadros, instalar APK ou alterar preferências.

### Carregamento dos ícones Material

- Movi o sprite para `apps/windows/frontend/src/icons/`. O Vite gera a URL usada na moldura do app e no seletor de ícones e incorpora o SVG como texto no documento compartilhado pelos dois Notches. Mantive os símbolos, a licença e a política de isolamento do iframe.
- **Conferido.** O Vite respondeu com HTTP 200 para as importações de texto e URL, sem o aviso de `public`. O build passou com TypeScript, um único sprite SVG, 32 referências válidas no HTML, símbolos e política de isolamento no bundle e a licença no pacote. `git diff --check` passou.

### Inicialização do Tauri em desenvolvimento

- `apps/windows/package.json` usa `scripts/run-vite.mjs` para carregar a configuração do Vite diretamente no `dev` e no `build`. Se o resolvedor nativo retornar `EPERM` ou `EACCES` no Windows, o script verifica e usa o resolvedor padrão do Node nesse processo. Documentei a passagem do Vite para o Cargo em `apps/windows/README.md`.
- **Conferido.** Sintaxe do script, build de produção com TypeScript e as duas entradas HTML, e `git diff --check`. Na sessão original, o Vite respondeu na porta 1430 após cerca de dois minutos e o Cargo lançou o Tokibi cinco minutos e meio depois. No teste isolado com o script novo, o Vite sinalizou prontidão em 267 ms com cache aquecido e respondeu com HTTP 200 nas rotas verificadas. O tempo da primeira inicialização com o script novo e cache frio fica pendente de medição.

### Prévia e gerenciamento da Placa no ESP32 Deck

- **Placa** abre na **Prévia do visor**, com o seletor de telas junto ao visor, um cartão de ajustes e um único acesso **Gerenciar placa**. A escala usa o espaço disponível e o tamanho da moldura do formato selecionado.
- **Gerenciar placa** reúne Conexão, Rede, Atualizações e OpenBot. Conexão mantém o atalho para o formulário real e agrupa as placas e o cadastro de exemplo. **Voltar ao visor** conserva a tela e os ajustes selecionados.
- **Conferido.** TypeScript, build Vite das duas entradas e `git diff --check`. No Edge, conferi cinco larguras e quatro formatos do visor, seleção de tela, brilho, gestos, cadastro de exemplo, Rede, Atualizações, montagem do OpenBot e retorno com foco ao sair do formulário de conexão. Usei IPC simulado. A comunicação com a placa física fica pendente.

### Hierarquia da navegação no ESP32 Deck

- Passei **ESP32 Deck** e **Android** para o submenu lateral de **Dispositivos**. No Deck, **Lago**, **Sessões**, **Placa** e **Ajustes da prévia** têm acesso direto pela mesma faixa. O cuidado do Pet fica em **Painel → Pet → Pet do Deck**.
- O Lago abre na cena. A lista vazia fica em um único cartão com **Ver exemplo**. A ficha, a galeria e as filas aparecem conforme a lista de agentes. A prévia menor do visor saiu do Lago. A conexão, o visor e as opções do dispositivo ficam em **Placa**. O diagnóstico de hooks fica nos ajustes.
- **Conferido.** TypeScript, build Vite das duas entradas e `git diff --check`. No Edge, conferi cinco larguras, estados vazio, ativo, com pedido e concluído, modo de exemplo, navegação, retorno com foco, atalhos USB e QR, pausa do Deck no Android e acesso ao Pet. Usei IPC simulado. Conexões físicas ficam pendentes.

### Organização de Dispositivos no Painel

- Troquei os cartões do topo por um seletor **ESP32 Deck** e **Android**. O Deck abre com a ação **Configurar conexão e envio** no cabeçalho. O Android reúne os atalhos do APK, do USB e do QR. Ao voltar de Configurações, o Painel recupera a área e o foco do botão de origem.
- No Deck, os contadores ficam acima do Lago e da fila. A largura da área do Deck define quando a fila fica ao lado da cena ou abaixo dela, antes da galeria. A ficha do agente aparece quando há um agente na lista. `main.ts` mantém a instância do Deck ao passar pelo Pet e pausa a consulta de agentes enquanto a área Android está ativa.
- **Conferido.** TypeScript, build Vite das duas entradas e `git diff --check`. No Edge, conferi cinco larguras, estados com e sem agente, posição da fila, atalhos, retorno com foco, pausa da leitura e acesso ao Pet pela mesma instância. A validação usou IPC simulado. O pareamento e a conexão com dispositivos físicos ficam pendentes.

### Ícones Material nas abas personalizadas do Notch

- Coloquei **Ícone da aba** ao lado de **Nome da aba**, com busca por nome em português ou identificador Material, prévia da escolha e 23 opções do sprite local. A escolha fica no rascunho até salvar e aparece na lista de abas e nos dois Notches.
- Acrescentei `NotchPage.icon` ao armazenamento e ao contrato Rust existente. O campo usa Painel em abas antigas ou com identificadores desconhecidos. `top-notch-content.ts` incorpora apenas os símbolos oferecidos pelo editor no iframe opaco. Os SVGs adicionados vêm da biblioteca Google Material Icons Outlined e usam a licença Apache 2.0 já incluída no pacote.
- **Conferido.** TypeScript, build Vite, `cargo check --offline --locked`, cinco testes isolados do contrato Rust e `git diff --check`. No Edge, conferi os 23 símbolos, busca sem acentos, teclado, cancelamento, edição, persistência por superfície, símbolo padrão e o desenho efetivo nos dois iframes. A conferência visual nas janelas nativas fica pendente.

### Organização da tela Barra de tarefas

- Coloquei **Mostrar pet na barra** junto de **Aplicar visual do Tokibi**. Em janelas largas, **Preferências do Windows** fica ao lado do acabamento. O resumo agrupa **Barra e ícones** e **Monitores e agrupamento** e mantém o atalho para a página de configurações do sistema.
- Movi Música, Foco e Relógio para **Painel → Widgets da barra**, com as mesmas preferências salvas. O evento enviado pelo botão **+** da barra abre e foca essa seção em `main.ts`. O catálogo usado nas páginas do Painel conserva seu fluxo.
- **Conferido.** TypeScript, build Vite das duas entradas e `git diff --check`. No Edge, conferi o layout de 440 a 2560 px, acabamento, formato e altura da prévia, persistência do Pet e dos widgets, atalho para o Painel e recuperação de falha na leitura das preferências com IPC simulado. A interface nativa fica pendente de conferência visual.

### Organização dos cartões da tela Notch

- Reorganizei `index.html` e `notch-settings.css` para equilibrar a prévia com **Configurar Notch**. Um único seletor alterna Top Notch e Taskbar Notch nas seções **Abas**, **Widgets do Painel** e **Comportamento**. A mídia compartilhada e a integração com o navegador ficam abaixo da prévia. Em janelas estreitas, a configuração vem entre a prévia e a mídia.
- `notch-settings.ts` usa o mesmo destino nos três grupos e mantém a edição pelo catálogo com dois destinos por item. O formulário continua gravando as preferências existentes por superfície.
- **Conferido.** TypeScript, build Vite das duas entradas e `git diff --check`. No Edge, conferi o layout em 440, 760, 960, 1280 e 2560 px, a troca de destino entre seções, o catálogo, a ordem dos widgets, a prévia, a criação de uma aba no perfil selecionado e o controle de mídia compartilhada com restauração de padrões. A interface nativa fica pendente de conferência visual.

### Abas personalizadas nos Notches

- Adicionei **Notch → Editar abas → Nova aba**. Cada superfície tem suas próprias páginas e pode usar uma delas como inicial. O editor salva nome e composição como rascunho confirmado, com inclusão de widgets repetidos, arraste, redimensionamento, campos em células e verificação de colisões. As abas personalizadas usam os mesmos controles de ordem e visibilidade das integradas.
- `notch-pages.ts` e `notch-page-editor.ts` reaproveitam a geometria 12×6 do Painel. Os atalhos, páginas do Android e cartões da aba Widgets continuam usando seus caminhos existentes. O Core e o documento isolado validam as páginas e posições. O renderer compartilha os cartões e aplica a grade no Notch selecionado.
- **Conferido.** TypeScript do Desktop e do Mobile, build Vite das duas entradas, `cargo check --offline --locked`, quatro testes isolados do contrato Rust, testes do modelo TypeScript e `git diff --check`. Na interface compilada no Edge, conferi perfis independentes, criação, repetição de widgets, arraste, redimensionamento pela alça, rejeição de colisões, ordem, aba inicial, visibilidade, cancelamento, renomeação, exclusão, persistência após recarregar e a prévia Android 12×6. A execução nas duas janelas nativas fica pendente.

## 2026-12-15

### Distribuição do conteúdo dos cartões dos Notches

- Reorganizei os 13 cartões em `notch-widget-cards.js` e `notch-widgets.css`. Os títulos ficam alinhados no topo. O relógio agrupa hora e segundos, o clima aproxima a temperatura da ilustração, a mídia reúne capa, faixa e controles, e os cartões de métricas reservam espaço para o gráfico. Sol e lua identifica os horários do nascer e do pôr do sol. Rede separa recebimento de envio.
- **Conferido.** TypeScript do Desktop, sintaxe do renderer, build Vite das duas entradas e `git diff --check`. Conferi os 13 cartões nas duas prévias do Edge, em largura normal e com 168 px por cartão, com textos longos e estados sem dados. A conferência foi feita com dados de teste na interface compilada.

### Fundo preto nos cartões dos Notches

- Apliquei um fundo preto comum e bordas neutras aos cartões do Top Notch e do Taskbar Notch em `notch-widgets.css`. Os destaques de cor ficam nos títulos, nos ponteiros, nas ilustrações, nas capas e nos gráficos.
- **Conferido.** Build Vite das duas entradas, `git diff --check` e as duas prévias no Edge. O teste inspecionou o fundo computado dos cartões e conferiu a presença de acentos distintos, ilustrações e gráficos com dados de teste.

### Catálogo por destino e cartões ilustrados dos Notches

- Em **Notch → Widgets do Painel → Abrir catálogo**, troquei o seletor por uma lista com busca e filtros **Tempo**, **Clima & Céu**, **Mídia** e **Computador**. Cada item tem seleção independente para Top Notch e Taskbar Notch. A ordem por superfície fica no cartão Widgets do Painel e usa os perfis já existentes.
- Redesenhei os 13 cartões compactos em `notch-widget-cards.js` e `notch-widgets.css`. Relógios e calendário recebem composições próprias. Clima e Previsão usam as ilustrações também usadas pelo Calendário do Notch. Sol e lua mostra a trajetória solar na hora local da previsão. Tocando agora usa a capa validada da sessão, e os gráficos usam até 16 leituras em memória. O Android continua em **Painel → Páginas**, com a grade 12×6.
- **Conferido.** TypeScript do Desktop e do Mobile, build Vite das duas entradas, sintaxe dos scripts e `git diff --check`. No Edge, conferi os filtros, a busca sem acentos, a saída por Escape com retorno do foco, os dois destinos, a ordem e a reabertura. As prévias usaram dados de teste para conferir ilustrações, posição do sol, capa e traçados de CPU/RAM, além da pausa fora do Notch e da prévia Android 12×6. As janelas nativas ainda precisam de conferência com esta versão.

### Widgets do Painel no Top Notch e no Taskbar Notch

- Adicionei **Notch → Editar abas → Widgets do Painel**. O editor oferece 13 escolhas compactas do catálogo, com composição ordenada e persistida por superfície. O primeiro cartão libera a aba **Widgets**, que também pode ser escolhida como inicial. Ao remover o último, o Notch seleciona uma aba disponível. A prévia acompanha a escolha e permanece visível ao lado do formulário em janelas largas.
- Os cartões em `notch-widget-cards.js` compartilham o documento do Notch e usam relógio local, os canais de mídia e clima e a projeção numérica do cache de telemetria em `top_notch_widget_metrics`. As atualizações param ao recolher ou sair da aba. O editor do Painel, o contrato de páginas do Hub e o app Android conservam a grade 12×6.
- **Conferido.** TypeScript do Desktop e do Mobile, build Vite das duas entradas, `cargo check --offline --locked`, três testes Rust em bancada isolada, sintaxe do script dos cartões e `git diff --check`. No Edge, conferi a seleção das 13 opções sem duplicatas, ordem independente, reabertura, aba inicial, remoção do último cartão, ocultação, pausa fora da aba, navegação inferior em uma linha, renderização de mídia, clima e métricas com dados de teste e o acesso à prévia Android 12×6. A execução nas duas janelas nativas e em um aparelho Android fica pendente.

### Abas configuráveis do Top Notch e do Taskbar Notch

- Em **Notch → Editar abas**, cada superfície salva a própria ordem, visibilidade e aba inicial. A preferência inicial antiga serve de ponto de partida para os dois perfis. O editor mantém ao menos uma aba visível e os atalhos e pedidos do agente ainda abrem Rotinas diretamente.
- `settings/notch-tabs.ts` normaliza os perfis persistidos. `settings/notch-settings.ts`, `top-notch.ts` e `taskbar-notch.ts` encaminham a seleção de cada superfície ao HTML compartilhado. `top_notch.rs` e `taskbar.rs` validam as preferências no Core. O ajuste de posição da prévia inferior mantém a centralização durante a animação. Atualizei o mapa de reorganização, a documentação de segurança e o changelog 0.1.0.
- **Conferido.** TypeScript, build Vite das duas entradas, `cargo check --offline --locked` e `git diff --check`. No Edge, testei migração, ordem e visibilidade independentes, reabertura, aba mínima, abertura direta de Rotinas e restauração dos padrões nas duas prévias. Os dois testes Rust passaram em bancada isolada. O executável de testes do Tauri compilou e retornou `0xc0000139` ao iniciar. A execução nas janelas nativas fica pendente.

### Catálogo e ações no cabeçalho do Painel

- Passei **Abrir catálogo** para o menu do Painel. **Descartar**, **Salvar** e o estado do rascunho ficam no cabeçalho, junto de **Configurar Painel**. O editor, o Mapa e as configurações usam as mesmas ações. Removi a faixa acima da lista de páginas e atualizei o mockup.
- **Conferido:** TypeScript, build Vite, renderer compilado no Edge com IPC simulado e mockup via `file://`. Verifiquei a abertura do catálogo pelo menu, o rascunho compartilhado, as ações no cabeçalho, seu recolhimento em Pet e Dispositivos, a captura do renderer e o `git diff --check`.

### Navegação lateral do Painel

- Coloquei Páginas, Pet e Dispositivos na coluna esquerda do Painel no app e no mockup. A área selecionada fica à direita. Em janelas estreitas, as opções passam para cima do conteúdo. As configurações usam a largura do módulo com sua própria navegação.
- **Conferido:** build Vite e navegação no Edge no renderer compilado e no mockup. Verifiquei a posição das três seções em 760, 960 e 1366 px no app, o espaço das Configurações e as larguras de 320 a 1366 px no mockup. Conferi a captura e o `git diff --check`.

### Painel unificado no Tokibi Desktop

- A janela principal passou a usar **Painel → Páginas, Pet e Dispositivos**. Mantive o editor 12×6, as prévias, o Mapa e o catálogo de 133 itens no mesmo controlador do Hub. **Configurar Painel** abre Geral, Atalhos, Regras, Webhooks e Avançado na moldura do módulo. O rascunho acompanha a navegação e os controles continuam usando o contrato de `hub-config-v1.json`.
- Agrupei os acessos ao Android, à conexão da placa e ao ESP32 Deck em **Dispositivos**. **Pet** dá acesso às duas experiências existentes e reaproveita a mesma instância do Deck. Os controles Música, Foco e Relógio, inclusive o atalho da janela nativa da barra, passaram a apontar para **Barra de tarefas → Widgets da barra**.
- **Conferido:** `npm.cmd run check`, build Vite das duas entradas e renderer compilado no Edge com IPC simulado. Verifiquei a moldura e as rotas, o catálogo de 133 itens, a grade, as duas prévias, a conservação do rascunho entre páginas, catálogo e configurações, o envio de Salvar ao comando existente, Descartar, o atalho de edição de atalhos, Pet, Deck, Android, a seção de widgets da barra e a ausência de rolagem horizontal da janela em 760, 960 e 1366 px. Conferi as capturas e o `git diff --check`. A execução com IPC nativo, dispositivo Android e placa física fica para validação integrada.

### Acesso local às configurações do Painel

- Mudei o acesso do preview para o botão **Configurar Painel**, no cabeçalho do módulo ao lado das ações da página. A tela de configurações mantém **Painel** ativo na moldura e devolve o foco ao botão de origem ao voltar. Atualizei o mapa da reorganização e o índice de prévias.
- **Conferido:** no Edge via `file://`, o botão abre **Geral** a partir de Páginas, Pet e Dispositivos, com retorno à seção anterior e foco no controle de origem. Conferi as cinco larguras do preview, a nova captura e o `git diff --check`.

### Configurações do Painel no mockup

- Estendi o preview existente do Painel com a engrenagem **Configurações** e as áreas **Geral**, **Atalhos**, **Regras**, **Webhooks** e **Avançado**. A página Atalhos continua no editor e oferece acesso à configuração. A gravação do rótulo de exemplo aparece na página e a volta da engrenagem recupera a seção de origem.
- Atualizei o mapa de reorganização e o índice de prévias com a distribuição proposta dos controles. As configurações e as ações de teste são dados da sessão do mockup.
- **Conferido:** navegação entre as cinco áreas no Edge via `file://`, salvar e descartar, edição do atalho e seu retorno à página, validação de JSON, notificação simulada e fluxo anterior do Painel. Conferi as larguras de 320, 390, 760, 900 e 1366 px e o `git diff --check`.

### Mockup do Painel para Mobile e ESP32 Deck

- Criei `previews/painel-tokibi/painel-tokibi-preview.html` com uma entrada **Painel** e três áreas internas, **Páginas**, **Pet** e **Dispositivos**. O catálogo edita a mesma página de exemplo nos dois visores. A prévia do Deck alterna entre o layout proposto e o resumo atual de **Do PC**. As ações de cuidado atualizam o mesmo Pet de exemplo e o estado acompanha a troca de visor.
- Atualizei o mapa de reorganização com o destino de Widgets, Gadgets, Pets, ESP32 Deck e Widgets da barra, a capacidade atual do Android e da ES3C35P e as etapas para compartilhar páginas e progresso do Pet. Atualizei o índice local de prévias e abri uma exceção no Git para o HTML do mockup.
- **Conferido:** no Edge via `file://`, busca, criação de página, inclusão, remoção, ordem, salvar e descartar o rascunho, os seis cartões do resumo, proporção 480×320 do visor do Deck, ações locais do Pet e troca de seção e visor. Conferi a cena local, as capturas, 320, 390, 760, 900 e 1366 px, os links da proposta e o `git diff --check`. Esta entrega registra e simula a proposta de interface.

### Seleção do boot da ES3C35P

- Restaurei o pacote original de 48 quadros a partir da cópia conferida com o blob de `fe8842d`. O CMake seleciona esse pacote quando a animação está ligada. A opção `TOKIBI_BOOT_SUCCUBUS=ON` seleciona o arquivo local de 80 quadros, com erro de configuração se faltar o pacote ou se a animação estiver desligada.
- O empacotador da Succubus usa o exportador deste checkout por padrão e recusa o caminho do pacote original. Registrei o fluxo no README da ES3C35P, no inventário de ferramentas, no mapa de reorganização, no glossário, na revisão de segurança, no roteiro e no changelog 0.1.0.
- **Conferido:** build ESP-IDF 5.4.5 do Deck com o original, depois com a Succubus e novamente com o original na mesma pasta. Cada binário continha somente os bytes do pacote selecionado. Conferi a estrutura e a descompactação de todos os quadros dos dois pacotes, as mensagens das duas configurações inválidas, a proteção do caminho no empacotador, as referências e o `git diff --check`. A execução na placa ficou pendente.

### Inventário dos exportadores de arte do Windows e da ES3C35P

- Documentei em `tools/README.md` as fontes e saídas que o Desktop carrega, os binários embutidos no firmware, os packs locais da partição pet e as bancadas de revisão. Atualizei o mapa de reorganização e o README da ES3C35P com os dados atuais do boot e da partição.
- O `tokibi_boot.tkb` embutido pelo build, no checkout e no `HEAD`, tem os mesmos bytes da variante local da Succubus, com 80 quadros. No checkout irmão `tokibi-dock-ai`, localizei os insumos do boot original e do Hub e confirmei que o binário original coincide com o blob de `fe8842d`. A seleção da variante padrão e os termos de distribuição ficaram pendentes.
- **Conferido:** perfis e arquivos do CMake, consumidores no frontend, exclusões do Git, cabeçalhos e tamanhos dos binários, hashes das variantes de boot e as 32 entradas do Bloodmoon no pacote, no manifesto e nos atlas PNG. Validei os links locais novos e `git diff --check`. A rodada foi documental e não incluiu exportação, build nem gravação em placa.

### Validação de integração e fontes do Notch no Git

- Compilei o receptor C++ do firmware em bancada no Windows com MSVC e cJSON e rodei os pacotes sintéticos do Core Rust. O receptor leu página, agentes e pedidos e devolveu as duas decisões esperadas. A COM3 foi identificada como Espressif, mas o Windows negou a abertura para leitura passiva. A inspeção da janela nativa do Tokibi não recebeu aprovação da ferramenta.
- Conferi a assinatura v2 do APK Android 0.1.7 e comparei os dois APKs locais e os 18 arquivos de frontend com o Mobile embutido no Desktop. Os APKs são idênticos e os arquivos de frontend coincidem nas três cópias. O ADB não encontrou um aparelho.
- Corrigi o `.gitignore` para incluir somente as três fontes do Top Notch importadas pelo Vite. A compilação com os arquivos elegíveis ao Git falhou antes, pela ausência das fontes, e passou depois na cópia de validação. O HTML e os recursos foram preservados. O índice agora identifica os planos e fichas locais, e corrigi os caminhos dos três cenários no README Windows.
- **Conferido:** `npm run check`, build Vite das duas entradas na cópia, teste de protocolo Rust/C++ em bancada, assinatura e conteúdo do APK, regras de exclusão do Git e `git diff --check`. O teste em placa e aparelho reais e os cliques nas janelas nativas seguem pendentes.

### Revisão de Gadgets, ESP32 Deck, Pets e Notches

- Mapeei em `docs/reorganizacao-do-tokibi.md` o caminho do rascunho de Gadgets e Widgets até o Hub salvo, o APK/web mobile e o visor ESP32-S3. O mapa registra a página ativa em memória, a página inicial gravada e quais formatos o firmware da ES3C35P renderiza.
- Separei no Deck os controles de prévia da conexão real e adicionei **Abrir dispositivos em Gadgets**, que abre **Geral → Dispositivos** com o mesmo painel e rascunho. Em Gadgets, a escolha de formato passou a indicar que **Estado compacto** atende o visor da ES3C35P e que a seleção vale para o envio manual.
- Identifiquei os estados de Pets, Deck, placa e as leituras da barra, além das preferências compartilhadas pelos dois Notches. Em `deck-pet.ts`, **Próxima fase** conserva o XP da Succubus na última forma. Os testes que afetam o progresso salvo agora estão identificados no Deck. Atualizei o glossário e o changelog 0.1.0.
- **Conferido:** TypeScript Windows e mobile, bundle final Vite, 81 testes do `tokibi-core`, links do mapa e `git diff --check`. Com estado simulado, verifiquei o alvo Dispositivos, a preservação do painel e do rascunho e o avanço de fase com proteção do último nível. O funcionamento com APK, placa física e janelas nativas fica pendente de teste integrado.

### Tela Rotinas e acesso pelo Notch

- Adicionei **Rotinas** à janela principal. A agenda local permite selecionar o dia, adicionar, editar, concluir e remover tarefas. **Usar no assistente** preenche um rascunho. O envio exige ação explícita na tela do Windows-Use.
- A tela mostra a configuração do provedor, permite alternar entre Chat e Tarefa no Windows e acompanha execução, aprovação e cancelamento pelos comandos existentes do agente. **Configurar agente** abre a seção correspondente em Ajustes.
- Top Notch e Taskbar Notch abrem a nova tela pelo atalho **Abrir Rotinas no Tokibi**. Atualizei o mapa, o glossário, a documentação de segurança e o changelog 0.1.0. Os módulos principais ficam em `apps/windows/frontend/src/components/routines-module.ts` e `routines-agent.ts`.
- **Conferido:** `npm.cmd run check`, build do Vite com o contorno de `realpath` na unidade H:, `cargo check --offline --locked` numa cópia de validação em C: com a mesma versão do Tauri, navegação e capabilities no código, links locais e `git diff --check`. Com elementos e IPC simulados, conferi datas, edição, reabertura, conclusão, remoção, falha de gravação, preenchimento do rascunho, envio, aprovação, cancelamento e origem do atalho. O sidecar real e o clique no atalho nas janelas nativas ficaram pendentes de teste.

### Pet na barra e mapa das superfícies conectadas

- Em `apps/windows/frontend/index.html`, movi **Mostrar pet na barra** de Widgets da barra para **Barra de tarefas → Pet**. O interruptor segue ligado à preferência `taskbarPet`. Registrei o novo endereço no changelog 0.1.0.
- Em `docs/reorganizacao-do-tokibi.md`, documentei Gadgets como editor do painel mobile e origem das páginas compatíveis enviadas ao ESP32-S3. A revisão conjunta agora inclui Widgets, Pets, Barra de tarefas, Top Notch e Taskbar Notch junto ao Deck e Gadgets, com atenção aos controles de placa e às simulações.
- **Conferido:** `npm.cmd run check`, bundle final do Vite com o contorno de `realpath` na unidade H:, presença de um único interruptor Pet na Barra de tarefas, as três opções de Widgets da barra e os links locais do mapa. A checagem foi feita no código e no bundle. O comportamento na barra nativa fica pendente de teste.

### Primeira rodada de reorganização do Tokibi

- Cadastrei `skills/tokibi-reorganizacao/SKILL.md` no `AGENTS.md` para as próximas reformulações. O mapa em `docs/reorganizacao-do-tokibi.md` registra as responsabilidades das pastas, o destino dos controles e a revisão pendente de Gadgets, ESP32 Deck e do acervo local. Corrigi os links do índice de documentação e incluí o mapa no README.
- Dividi a engrenagem em Ambientes, Notch, Agente Windows-Use e Dados e privacidade. O atalho global foi movido para Ajustes → Notch, com link para a aba Notch. Removi o rodapé repetido de apresentação e o selo geral de salvamento. A navegação alterna os painéis montados e os controles continuam ligados às preferências existentes.
- Reuni os controladores em `apps/windows/frontend/src/settings/`, atualizei os imports das janelas e registrei a mudança no glossário e no changelog 0.1.0.
- **Conferido:** `npm.cmd run check`, bundle final do Vite com o contorno de `realpath` na unidade H:, validador da skill, links locais do mapa/índice e as quatro rotas do controlador em Node com elementos simulados. Conferi também a unicidade dos IDs e as relações entre botões e painéis no HTML. O Edge headless não iniciou a sessão de teste neste ambiente. A janela instalada e o registro nativo do atalho seguem sem verificação nesta rodada.

## 2026-12-14

### Mapa de widgets — revisão de proporções

- Centralizei o mostrador analógico e a legenda como um conjunto. O diâmetro acompanha o espaço útil do cartão e, na grade, o mostrador continua aparecendo quando há espaço para os dois. No cenário conferido a 1280 px, o SVG do Relógio analógico em Enquadrado passou de 118 para 159 px.
- Ajustei o medidor em anel, os relógios mundiais e os controles de mídia do Mapa. A altura do cartão define quantas linhas aparecem nas listas da Steam. O Botão grande quebra o aviso de configuração e as barras de Progresso do tempo mantêm os rótulos dentro da área em alturas menores.
- **Conferido:** `npm.cmd run check` e build Vite com o contorno de `realpath` na unidade H:. No Edge, examinei 5.320 renderizações em janelas de 320, 390, 900 e 1280 px, nos três modos e nas duas fontes da prévia. A verificação final de limites não sinalizou texto fora dos cartões. A evidência geométrica e as capturas ficam em `target/tokibi-widget-map/`.

### Mapa de widgets — integração no aplicativo

- Movi o Mapa para **Widgets → Mapa de widgets**, ao lado de **Widgets da barra**. Em Gadgets, o atalho **Abrir catálogo** leva ao Mapa. O controlador compartilhado conserva a página ativa, os rascunhos, a validação de espaço e o fluxo de salvar/descartar.
- O frontend usa o catálogo oficial, a cápsula do Notch sobre a Enseada, a grade 12×6 e o visor 480×320. Os três modos usam fundos sólidos, onze tons por função e resumos nas células menores. **Dados do Hub** usa as leituras e amostras dos renderizadores existentes. **Eventos de exemplo** oferece a composição aprovada, a reprodução local e o histórico dos últimos eventos.
- Atualizei o changelog da versão 0.1.0 em desenvolvimento. A operação continua pelos mesmos comandos nomeados do Hub e o modo de exemplo fica em memória.
- **Conferido:** `npm.cmd run check` passou. O Vite compilou com o contorno local de `realpath` na unidade H: e manteve o aviso de tamanho de bundle. No Edge com o renderer compilado, conferi 1.330 combinações de widget, modo, tamanho e fonte, navegação, filtros, opções, inserção no rascunho de Gadgets e reprodução de eventos, sem exceções JavaScript. Usei o visor simulado para ESP32-S3 e o rascunho local do navegador para a inserção. As capturas estão em `target/tokibi-widget-map/`.

### Mapa de widgets — cartões com fundo sólido

- A prévia usa grafite sólido nos cartões, miniaturas, resumos da grade e blocos da Home. Os realces continuam nas bordas, leituras, gráficos e controles. Conferi os fundos renderizados dos 133 widgets nos três modos no Edge e inspecionei as capturas de OBS e Cotas de IA.

### Mapa de widgets — cores por função

- Atribuí 11 tons aos 133 widgets em `previews/tokibi-widget-map/`. O realce acompanha o widget dentro da cápsula do Notch, na grade 12×6, no visor ESP32-S3, na miniatura e na Home simulada. Os controles do Mapa usam a paleta da interface do Tokibi.
- O player usa violeta, relógios e clima usam azuis, a gravação do OBS usa coral e a leitura de áudio usa verde-água. Onde há séries paralelas, anéis de cota, medidores e canais de áudio podem usar cores diferentes com rótulos próprios.
- Conferi no Edge a correspondência dos tons de todo o catálogo com os três modos, a prévia em 390 px, o estado de gravação, a Home e o contraste dos acentos sobre os fundos usados nos cartões. Inspecionei as capturas do OBS, do player, do calendário e de cotas no visor compacto.

### Mapa de widgets — legibilidade e eventos simulados

- Em `previews/tokibi-widget-map/`, revisei a tipografia e a distribuição das leituras, listas, gráficos e controles. As células pequenas da grade passam a usar um resumo com espaço próprio. Usei as capturas de referência para as hierarquias do Relógio, do Calendário e de Sol e Lua.
- A faixa **Eventos de exemplo** reproduz automaticamente atualizações locais do widget selecionado, com pausa, avanço manual e histórico das três últimas ocorrências. As leituras usam um relógio de demonstração em comum entre visores. Os eventos cobrem, entre outros, cenas e gravação do OBS, faixa e pausa do player, calendário, clima, métricas e sessões de IA. A reprodução fica suspensa fora da aba visível do Mapa.
- Conferi no Edge 665 combinações de widget, modo e tamanho em cada largura de 320, 390, 900 e 1280 px. A inspeção geométrica não encontrou elementos examinados fora dos cartões após os ajustes. Conferi também o avanço manual, a reprodução automática, o histórico, o calendário, o player, o OBS e a Home simulada. As capturas ficam em `target/tokibi-widget-map/`.

## 2026-12-13

### Mapa de widgets — revisão com o design do Notch

- Em `previews/tokibi-widget-map/`, refiz a moldura, a navegação e os 133 cartões com os tons, segmentos e superfícies do Notch do Tokibi. A bancada destaca a prévia à esquerda, com categorias no topo e catálogo à direita.
- O modo Enquadrado usa a cápsula expansível com cantos côncavos sobre a Enseada do Sonho. A grade 12×6 destaca os eixos ocupados e o visor ESP32-S3 usa a mesma linguagem visual com controles maiores. OBS ganhou indicação de gravação e medidor de áudio no padrão Notch. O player usa progresso dourado e ações circulares.
- Conferi a arte da Enseada contra a usada na prévia do Notch e inspecionei as capturas atualizadas. No Edge, exercitei a cápsula compacta e aberta, o OBS, a pausa do player, a ocupação da grade, os filtros e a Home. As 665 renderizações terminaram sem exceções JavaScript. Larguras conferidas em 320, 390, 900 e 1280 px.

### Mapa de widgets — mockup navegável

- Em `previews/tokibi-widget-map/`, o Mapa entra em **Widgets**, ao lado de **Widgets da barra**. **Gadgets** apresenta um atalho para o novo endereço. A entrega é uma proposta HTML local.
- O mockup usa os 133 registros do catálogo, com composições por função, dados de exemplo, miniaturas, busca sem distinção de acentos e filtros por categoria e onda. Inclui prévias **Enquadrado**, **Tela 12×6** e **ESP32-S3**, tamanhos padrão/mínimo, detalhes de dependências e montagem simulada da página Home com verificação de espaço.
- Conferi a abertura direta do HTML e os fluxos de navegação, busca, filtros, controles do OBS e adição/remoção no Edge headless. Renderizei 665 combinações de widget, modo e tamanho sem exceções JavaScript. O modo ESP32-S3 mostrou 130 prévias e indicou os três widgets catalogados como ideais para a tela 12×6. Conferi o layout em 320, 390, 900 e 1280 px e inspecionei as capturas.

### 2026-12-11 - Regra persistente de changelog por versão
- Atualizei `AGENTS.md`, `docs/openbot-prompt-mestre.md` e `CHANGELOG.md` para exigir uma entrada do changelog na mesma entrega de cada mudança funcional do app, sempre associada à versão vigente nos manifestos.
- Versão vigente conferida: `0.1.0` nos dois manifestos Windows. A seção atual ficou como `[0.1.0] - Em desenvolvimento`; versões e datas de publicação só entram quando confirmadas.
- **Conferido:** instruções e changelog relidos após a edição. Não rodei build/testes porque a tarefa foi somente documental.

### 2026-12-11 - CHANGELOG inicial para acompanhar releases
- Criado `CHANGELOG.md` com seção “Em desenvolvimento”, resumo e instrução para registrar cada versão com data de publicação. O app Windows está configurado como `0.1.0`, mas não encontrei tag de release; não atribuí versões nem datas retroativas.
- O registro inicial inclui os hooks Codex opt-in, a estimativa de atividade recente do OpenBot e as mudanças recentes da Succubus no Deck/barra, usando o histórico disponível.
- **Conferido:** `CHANGELOG.md` foi relido após a gravação; o diário foi atualizado sem alterar seu conteúdo anterior. Não rodei build/testes por ser uma mudança documental.

### 2026-12-11 - Atividade recente de agentes OpenBot no ESP32 Deck
- **Leitor local** (`apps/windows/src-tauri/src/platform/windows/openbot_adapter.rs`): consulta somente nomes de pastas e metadados `modified` dos `.jsonl` em `~/.claude/projects`; nunca abre conteúdo. O vínculo usa o sufixo `-<ID do agente>`. Limites: janela de 45 s, até 1.024 pastas e 64 arquivos por pasta, com prazo cooperativo de 300 ms por rodada (uma chamada de filesystem pode excedê-lo). O leitor não persiste nem registra nome, caminho ou data; mantém só um booleano. Prioridade: pedido pendente (`Wait`) > atividade recente (`Work`) > parado (`Idle`). É estimativa, não prova de trabalho ou conclusão.
- **Deck**: `agent_deck.rs` aceita `Work` como “atividade recente”; a faixa e `docs/seguranca/gadgets-hub.md` qualificam a falta de vínculo como resultado observado. Não há filtro explícito por provedor. No scan real relatado, 1/3 agentes estava ativo; Codex sem pasta vinculada permaneceu em “esperando/parado” nessa observação. Barcos e hooks foram preservados. A placa já entende `work`, sem firmware novo. Também mudou `apps/windows/frontend/src/components/deck-module.ts`.
- **Revisão**: Katrynne aprovou com ressalva de precisão. Após Nora conferir a correção no arquivo final, Katrynne manteve a aprovação; ela declarou que não releu o texto final.
- **Checks reexecutados por Katrynne**: `cargo test --manifest-path crates/tokibi-core/Cargo.toml` (76/76), `cargo check --manifest-path apps/windows/src-tauri/Cargo.toml`, `npm run check` e `npm run build` passaram. O build reportou duas imagens do lago não resolvidas e chunks acima de 500 kB.
- **Relatos de Trevisan não reexecutados na revisão**: 11 testes isolados do leitor passaram; o scan real levou ~0,5 ms e marcou 1/3 ativo. Após corrigir o texto, Trevisan reexecutou somente `cargo check` e `npm run check`.
- **Não validado**: janela real do app, placa física, leitor ligado com o app rodando e binário de testes de `src-tauri` (não abriu neste PC).

### ESP32 Deck: navegação em duas camadas limpas
- Grupos (Agentes/Companions/Placa/Ajustes) viraram texto com sublinhado dourado, sem caixa; o status ficou numa etiqueta à direita.
- O chip do agente e o contador do canto direito saíram (a aba Agentes e o painel da página já mostram); sobrou só o botão de exemplo.
- As abas da página (Enseada/Sessões etc.) ficam num cartão fino de cabeçalho da página, com o título em serifa. Páginas com dados de exemplo no modo real ganham a etiqueta "dados de exemplo".

### ESP32 Deck: voltar dos dados de exemplo
- No modo exemplo aparece a faixa "Dados de exemplo" com o botão "Voltar aos agentes reais" (além do botão redondo da ilha).

### ESP32 Deck: paleta do Notch
- Segunda passada: sem a moldura aninhada; ilha, abas e segmentos usam o mesmo estilo das abas do app (`.module-tab` e segmentos do Notch).
- `deck-module.css` usa as mesmas cores do Notch (fundos `#101012`/`#19191d`, texto `#f1ede6`, muted `#afabb2`, destaque dourado `#32291e`/`#6e5638`) e os interruptores cinza do Notch.

### ESP32 Deck: pet de verdade (como no v14)
- Novo `deck-pet.ts`: motor do pet portado do v14 (cena, Succubus, comida, evolução). A arte comprada é lida em tempo de execução de `public/pets/succubus/` (fora do Git); só os 3 cenários do Lago (`public/deck/pet-lago-0..2.png`, arte própria) vão para o Git.
- O laço do pet só roda com a aba ativa (`PetDeck.setActive`). A ação "pet" deixou de ser bloqueada no modo real.

### ESP32 Deck: sem banner da cena
- Na aba ESP32 Deck o banner "Enseada do Sonho" fica oculto (mesmo padrão de Notch e Gadgets em `data-active-view`), em `deck-module.css`.

### ESP32 Deck: layout fluido (tela inteira)
- Removido o limite de 1320 px: o módulo ocupa a janela toda (colunas e margens com `clamp`), cena do Lago com proporção fixa, Ajustes/Rede em 2 colunas em telas largas e uma coluna abaixo de 1120 px.

# Diário de Desenvolvimento — Tokibi Desktop

Registro cronológico persistente das alterações diárias da aplicação (mais recentes primeiro).

## Regras de manutenção

- **Persistência contínua**: toda sessão que alterar código, recursos, builds ou documentação técnica deve registrar ou atualizar a entrada da data correspondente (`## AAAA-MM-DD`) neste arquivo antes de concluir a entrega.
- **Formato objetivo**: agrupar por frente de trabalho com resumo do que mudou, arquivos principais impactados, decisões relevantes e checks realmente executados após a última edição.
- **Fidelidade**: registrar apenas comportamento implementado, arquivos tocados e comandos verificados nesta sessão ou em histórico Git confirmado.
- **Fonte oficial para commits**: utilize as seções deste `dev_diary.md` (em conjunto com o estado real do Git) como referência principal para gerar mensagens de commit, no lugar de `handoff.md`.
- **Uso conjunto com o handoff**: consulte [`handoff.md`](handoff.md) para contexto rápido de continuidade e `dev_diary.md` para o histórico diário completo e redação de commits.

---

## 2026-12-10

### Placa ES3C35P: botão "Roupa" da Succubus
- **Relato do Bryan**: em Ações, a roupa não trocava na placa.
- **Achados (medidos)**: a lógica de `set_outfit`/`apply_stage` em `pet_core.cpp` está correta (blocos 5 a 8 para "Sem sutiã"); o `succubus.tkpet` local (16:00) tem as 4 formas sem sutiã diferentes das cobertas (194 a 211 de 288 células diferem). A forma Humana (nv 1 a 9) só tem uma folha, então a troca não aparece nela, igual ao app. Não deu para comparar com o pacote gravado na placa: COM3 estava ocupada.
- **Mudança**: `firmware/tokibi-gadgets-es3c35p/main/pet_core.cpp` — na forma Humana o botão avisa "Roupa vale do nv 10!" (o balão aparece ao fechar o painel).
- **Bryan confirmou**: a Succubus da placa está no nível 8 (forma Humana). Sem o PC, ela ganha ~1.600 XP/h (companhia 20/min e cuidados até ~420/h); do nível 8 ao 10 isso daria umas 23 h acordada. Ele escolheu manter a curva e dar um bônus único até o nível 10.
- **Bônus único**: o save da placa passou para a versão 3 (mesmo layout de 48 bytes). Ao carregar um save versão 2, `Pet::load` sobe o XP para no mínimo `need(10)`; o próximo save sai como versão 3, então o bônus não se repete. Se a placa estiver ligada ao PC, o XP mostrado vem do app e o bônus só aparece no modo sozinha.
- **Checks**: nenhum build do firmware nesta sessão (sem compilador no PATH); conferi que `pet_core.cpp` continua só com CRLF.

### Aba "ESP32 Deck" refeita como port fiel do preview v14
- Bryan reprovou a primeira versão (desenho próprio, tela enorme e vazia). Agora a aba é um **port quase literal** do `esp32-agents-deck-preview-v14.html`: mesmo HTML, mesmo CSS (escopado em `.dk`, largura máxima 1320 px centralizada) e mesma lógica das 12 telas (Lago, Sessões, Cuidar do pet, Evolução, Poses e chapéus, Tela, Minhas placas, Adicionar, Rede, Atualizações, Geral, Windows).
- **Arquivos**: `components/deck-app.ts` (port, gerado do v14, sem tipos de propósito para comparar com o preview), `components/deck-module.ts` (só consulta `get_deck_agents` a cada 1,5 s e entrega ao app), `styles/deck-module.css` (CSS do v14), `public/deck/lago-carmesim-*.png` (cenas, arte própria), `deck-art.ts` (Diabrete, reaproveitado).
- **Dados**: agentes reais dos hooks por padrão; o botão da ilha (canto direito) alterna para os dados de exemplo do v14. No modo real, ações sem backend (responder, interromper, firmware, Wi-Fi...) só avisam. Contexto/custo/tokens aparecem como "—" até existirem. O rodapé mostra o contador de eventos de hook.
- **Pet**: o jogo do v14 usa a arte comprada (Succubus/Bloodmoon) e não vai para o Git; no lugar há um quadro provisório com o Lago e um Diabrete.
- `components/deck-companions.ts` ficou sem uso (pode apagar).


### Aba "ESP32 Deck" — etapa 2 (Companions: Cuidar do pet, Evolução, Poses e chapéus)
- **Frontend**: `components/deck-companions.ts` (novo). Evolução: palco do ovo ao Diabrete vermelho com odômetro de tokens, "Ver crescer", simulador de nível/horas parado (corações, hibernação no gelo) e regras. Poses e chapéus: 12 poses e chapéu por projeto (usa os agentes reais quando há). Cuidar do pet: XP real da aba Pets (`readPetsState`) com botão para abri-la.
- `deck-art.ts` ganhou a opção `frozen`. A arte comprada da Succubus continua só na aba Pets (fora do git).
- Nível dos barcos ainda fixo em 12; tokens reais por agente e a tela do pet na placa ficam para depois.
- **Hooks**: `ai-hook-relay.log` (relé grava provedor, evento e resultado). Descoberta: sessões de nuvem do app Claude não disparam hooks locais; só o Claude Code do PC (terminal/IDE/aba Code local). Teste ponta a ponta no PowerShell funcionou: barcos na Enseada e tela de permissão na placa.

### Aba "ESP32 Deck" no app do PC — etapa 1 (Agentes: Enseada + Sessões)
- **Pedido do Bryan**: a tela nova do `esp32-agents-deck-preview-v14.html` não existia no Tokibi Desktop; escolheu "o módulo inteiro, em etapas".
- **Frontend**: nova aba `ESP32 Deck` (`index.html` + `main.ts`), `components/deck-module.ts` (grupos Agentes/Companions/Placa/Ajustes; Enseada com um barco por agente, galeria com filtros, Sessões em tabela), `components/deck-art.ts` (porte do Diabrete SVG do v14), `styles/deck-module.css`. Cena do lago desenhada em CSS (sem arte comprada, nada de pack no git). Consulta a cada 1,5 s só com a aba aberta. Abas de Companions/Placa/Ajustes aparecem como "Próxima etapa".
- **Backend**: comando `get_deck_agents` (em `gadgets_hub_engine.rs`, liberado em `desktop.toml` e registrado em `wallpaper.rs`). `DeckBoard` ganhou `note_hook`/`hook_stats` (conta todo evento de hook recebido, até ping) e `snapshot_limit` (24 agentes, `idle_sec`).
- **Diagnóstico da Enseada vazia**: o hook do Claude aponta para `target\debug\tokibi-desktop.exe` (o mesmo do dev). Falta abrir sessão NOVA depois da instalação; o contador "eventos de hook recebidos" na aba mostra se o evento chegou.
- **Pendente**: etapas 2-4 (Companions, Placa, Ajustes), compilar no PC do Bryan (`cargo check` + `npm --prefix apps/windows run build`).

### Deck de agentes real no firmware (Enseada + permissão v12) a partir do preview v14
- **Pedido do Bryan**: as telas reais não existiam ("nós construimos os previews e nem fizemos nada no tokibi") e tudo já estava aprovado no `esp32-agents-deck-preview-v14.html`.
- **Descoberta**: nada enviava dados ao deck sozinho (só o botão manual do Hub) por isso a placa ficava em "USB sem dados" e as aprovações nunca chegavam. Criado envio automático (`spawn_deck_autopush`, 1,5 s ou mudança de agente; só com COM escolhida; a chave `deck-approvals-off.flag` também o desliga).
- **Core**: `agent_deck.rs` (novo, só std): quadro de agentes alimentado pelos hooks, pacote TKB1 `0x06`, 5 testes. `encode_tkb1` agora `pub(crate)`.
- **App**: `ingest_hook_event` alimenta o quadro; `push_esp32_frame` anexa o pacote `0x06` em `state_json`; helper `collect_esp32_push_inputs`; `esp32_autopush_ready`.
- **Firmware**: `deck_art.cpp/.h` (Diabrete procedural, porta da `pet()` do v14), `deck_screen.cpp/.h` (Enseada, ilha, painel do agente, Do PC, permissão no visual v12, faixa "Respondido no PC", "Sem o computador"), `dock_receiver` aceita tipo 6, opção CMake `TOKIBI_DECK`, `graphics.cpp` abre `open_agents_deck()`, `CONFIG_LV_MEM_SIZE_KILOBYTES` 48 -> 96. Cenas da Enseada em `main/deck_assets/` (arte própria, `tools/export_deck_scene.py`). Pet/Lago ficam para o marco 2 (arte comprada só local, fora do Git).
- **Conferido**: telas compiladas contra o LVGL 8.4 e renderizadas em simulador no host (achou estouro da memória LVGL de 48 KB, por isso 96 KB); `-Wall -Wextra -O2` limpo; teste de protocolo (pacote 0x06) e 18 testes Rust do core passando.
- **Não conferido**: `cargo check`, `idf.py build` real, memória/animação/toque na placa, hooks reais.

### Aprovar permissão pelo deck: canal de volta (deck → PC) e hooks `PermissionRequest`
- **Pedido do Bryan**: "é só implementar então", "então crie" (link de volta) e "vamos precisar expandir, quais possuem já hoje?". Hooks existentes hoje: Claude Code, Codex e Antigravity. Gemini CLI, Copilot CLI e outros ainda não (plano em `docs/agentes-no-deck.md`).
- **Core** (`crates/tokibi-core/src/agent_approval.rs`, novo; só std): `ApprovalBroker` global (fila de até 6 pedidos, espera de 85 s, cancelamento por sessão com carência de 3 s), saída do hook (`hookSpecificOutput.decision` allow/deny), mascaramento de segredos e truncamento do resumo (110 caracteres), pacotes TKB1 `0x04` (pedido) e `0x05` (limpar) PC→deck e `0x10` (resposta) deck→PC com CRC32, e `DeckAnswerReader` (ressincroniza em `TKB1`, ignora logs de texto, rejeita CRC/decisão inválidos). `ai_telemetry.rs` do core: `PermissionRequest` entra em `CLAUDE_HOOK_EVENTS` e `CODEX_HOOK_EVENTS`. `lib.rs`: `pub mod agent_approval;`.
- **App Windows**: `ai_telemetry.rs` ganha o relay bloqueante (`run_permission_relay`, só para `PermissionRequest`; sem decisão não imprime nada, então o CLI mostra o diálogo normal), a rota `POST /api/ai/permission` (`webhook_server.rs`, só loopback, mesmo token) e `handle_permission_request`; instalador grava `PermissionRequest` com timeout de 90 s e sem `async`; eventos da sessão (prompt, ferramenta, parada, fim, interrupção, idle) cancelam pedidos pendentes. `gadgets_hub_engine.rs`: sink da rota. `device_bridges.rs`: link serial persistente com thread de leitura (`tokibi-deck-link-rx`) que entrega respostas ao broker; chave de desligar `%LOCALAPPDATA%\com.tokibi.desktop\deck-approvals-off.flag` (volta ao push abre-escreve-fecha e libera a COM para flash).
- **Firmware** (`firmware/tokibi-gadgets-es3c35p/main`): `dock_receiver` aceita tipos 4 e 5, guarda até 6 pedidos e envia a resposta `0x10` pela USB-Serial-JTAG (reenvia até 3× enquanto o PC ainda lista o pedido); `hub_screen.cpp` ganha a sobreposição de permissão 480×320 (Negar por toque, Permitir segurando 0,6 s, barra de tempo, navegação entre pedidos).
- **Correção**: o firmware atual **não** recebe tela pronta em RGB565 (ignora o tipo 1); desenha localmente via LVGL a partir do JSON. Dito errado numa resposta anterior.
- **Arquivos novos**: `crates/tokibi-core/src/agent_approval.rs`, `docs/agentes-no-deck.md`, `tools/deck_link_host_test/` (gerador/decodificador Rust, `host_test.cpp`, stubs do ESP-IDF e `run.sh`).
- **Conferido**: `rustc --test` de `agent_approval.rs` com módulo CRC stub, 11 testes passando; teste de protocolo ponta a ponta (pacotes gerados em Rust → `dock_receiver.cpp` real compilado no host → respostas allow(7)/deny(8) decodificadas em Rust) OK.
- **Não conferido** (por conta do Bryan): `cargo check` e `cargo test` do workspace, `idf.py build` (LVGL de `hub_screen.cpp` nunca compilado), flash e teste com sessão real de Claude Code/Codex (se o hook roda em paralelo ao diálogo do PC e como trata `timeout` não foi confirmado na documentação oficial).
- **Resposta no PC detectada e avisada no deck** (pedido do Bryan: "isso precisa ser detectado... colocar uma notificação no deck"): `ApprovalBroker::wait_probe` e `cancel` (core); o servidor loopback testa o socket do relé a cada ~0,4 s (`tcp_peer_closed` com `peek` não bloqueante, `webhook_server.rs`; trait `apply_ai_permission_request` ganhou `peer_gone`), `PostToolUse` entra em `CLAUDE_HOOK_EVENTS` e `CODEX_HOOK_EVENTS` (Claude agora 8 eventos, Codex 7; classificado como "Ativa", antes cairia em "Ociosa") e cancela pedidos da sessão com `resolved_pc`. Firmware: `PermState` ganha `notice_seq/notice_kind/notice_project/notice_tool` (`PermNotice`), `hub_screen.cpp` mostra faixa de 5 s no topo ("Respondido no PC", "Pedido expirou" ou "Pedido encerrado pelo PC"; toque fecha) e zera o segurar-para-permitir em andamento. Resposta do próprio deck (`answered`) não gera aviso. Testes: 13 unitários do broker, `tcp_peer_closed` com TCP real em loopback, teste de protocolo com `resolved_pc`/`timeout`. Não confirmado: que o Claude Code/Codex matem o hook ao responder no terminal (por isso o `PostToolUse` e os eventos da sessão como reserva).
- **Pendências**: chave na interface para ligar/desligar; link só abre depois do primeiro push; COM exclusiva enquanto ativo; sem "permitir sempre" na v1; hooks para Gemini CLI/Copilot/outros; canal de volta por Wi-Fi.

### Dormir de verdade: Succubus deita, respira e levanta (deck v14 e app)
- **Pedido do Bryan**: "ao clicar em dormir, ela precisa dormir, e não fica sentada".
- **Causa**: o clipe `descanso` usava a linha 28 da folha (demônio) / 24 (humana), que é a pose sentada e apoiada num braço; o comentário do código dizia "deitada no chão".
- **Feito**: dois clipes novos em `PET_CLIPS`: `dormir` (linha 10 quadros 0 a 6, linha 20 quadros 5 a 1, depois linha 20 quadros 0 e 1 em ciclo de 0,9 s) e `acordar` (o caminho inverso, toca uma vez). O motor ganhou `order` (ordem dos quadros da linha, permite tocar de trás para frente) e `loopFrom` (a entrada toca uma vez e só as linhas seguintes repetem). Humana usa a linha anterior (9 e 19). Na prévia, `S.sleep` usa `dormir`, e acordar (botão Acordar ou toque no pet) toca `acordar` por 1,65 s; os Z agora ficam perto da cabeça deitada, do lado para onde ela olha.
- **Arquivos**: `previews/esp32-agents-deck/esp32-agents-deck-preview-v14.html` (v13 mantido); app: `apps/windows/frontend/src/components/pets-catalog.ts` (campos `order` e `loopFrom`, clipes `dormir` e `acordar`, comentário do `descanso` corrigido) e `pets-stage.ts` (`drawFormFrame` lê `order` e `loopFrom`); `previews/README.md`, `dev_diary.md`.
- **Conferido**: `tsc --noEmit --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes` em `pets-catalog.ts`, `pets-evolutions.ts` e `pets-stage.ts` sem erros (só esses arquivos, fora do projeto completo; `npm run build` não foi rodado). Chromium headless: dormir e acordar quadro a quadro, sem erros de console. As formas pálida, morena, roxa e vermelha usam as mesmas linhas (10 e 20) do boot; só a morena foi vista em quadro.
- **Pendências**: Bryan aprovar o ritmo (dormir ~1,6 s e respirar 0,9 s); a aba Pets do app ainda não usa `dormir` e `acordar` na tela (só existem como clipes escolhíveis); `npm run build` e `tauri dev` por conta do Bryan.

### ESP32 Deck v13: Lago Carmesim na tela de Pet (160×107)
- **Pedido do Bryan**: "pode prosseguir" na versão do Lago em 160×107 para a tela do pet (antes ele perguntou que tela era essa; expliquei que a grade 160×107 ×3 é a da tela de Pet e que o cemitério era desenhado em código).
- **Feito**: `tools/gen_lago_carmesim_pet.py` (novo, arte própria): gera o Lago Carmesim em 160×107 em três versões (luar, entardecer, alvorada), 33 a 34 cores, tramado de Bayer 4×4, horizonte na linha 38, lua em (118,26), castelo, ruína gótica, árvore morta, espiras, ilhota com braseiro, reflexo na água e **cais de pedra** a partir da linha 76 (pés da Succubus na 84). Na prévia (`v13`), `scene()` passa a desenhar a imagem e animar por cima: estrelas no luar, brilho sob a lua, bruma e vagalumes; o braseiro carmesim e as brasas ficam no cais. O luar vale também para quando ela dorme (escurecido). Sem mudança no pet, na comida, nas evoluções ou na tela de permissão.
- **Arquivos**: `previews/esp32-agents-deck/esp32-agents-deck-preview-v13.html` (v12 mantido), `tools/gen_lago_carmesim_pet.py`, `previews/README.md`, `dev_diary.md`. A prévia continua local (tem a arte do pack); o gerador não tem arte de terceiros e pode ir ao Git.
- **Conferido** (Chromium headless, Playwright): sem erros de script; os 3 céus com a Succubus e o balão, dormindo, nascimento completo (coração → caixão → NASCEU!) e a evolução; ajuste de posição da lua para não ficar atrás das barras da interface (horizonte de 32 para 38).
- **Pendências**: Bryan aprovar o visual; portar cenário, tela de Pet e permissão para LVGL no firmware (a placa hoje não tem nenhuma das duas); o Lago de 296×180 da Enseada e este seguem como dois arquivos.

### ESP32 Deck v12: tela cheia de permissão na placa de 3,5″
- **Pedido do Bryan**: "por mim está tranquilo, vamos avançar" (tamanho 2,5 px aprovado); seguiu a pendência da tela cheia de permissão com "O baralho" e "Próximos na fila".
- **Feito**: `permScreen()` na prévia (480×320, estilo dourado/Georgia do Tokibi): agente + "PERMISSÃO · há N min" + título, comando exato em caixa escura com a pasta, 3 respostas numeradas (permitir e permitir sempre por toque longo de 0,6 s com barra de progresso, negar por toque; perguntas em etapas respondem por toque e avançam), rodapé com expiração e "Focar no PC". Coluna da direita: contador com setas, **O baralho** (grade 4×3, quem espera em dourado, aberto com brilho) e **Próximos na fila** (até 2 cartões: espera, erro, terminou). Substitui o painel que desce do topo só na ES3C35P (tela "Aprovação", toque no barco que espera e balão "Tem agente chamando!"); as outras placas seguem como antes. Com a aprovação pela placa desligada as respostas ficam apagadas.
- **Arquivos**: `previews/esp32-agents-deck/esp32-agents-deck-preview-v12.html` (v11 mantido), `previews/README.md` (v11, v12 e seção do boot atualizada para 80 quadros/6,4 s), `dev_diary.md`. Local, fora do Git (arte do pack).
- **Conferido** (Chromium headless, Playwright): sem erros de script; comando, pergunta de 2 etapas, segurar 0,6 s até permitir (agente volta a trabalhar e a tela fecha), aprovação desligada, tela "Aprovação"; formatos quadrado, redondo, faixa e retrato continuam com o painel antigo.
- **Pendências**: Bryan aprovar o visual; porta da tela para LVGL no firmware (ainda não existe tela de pet nem de permissão no firmware); versão 160×107 do Lago para a placa.

### ESP32 Deck v11: Succubus em 2,5 px por pixel de arte na tela de Pet
- **Pedido do Bryan** (print da tela de Pet da v10): a Succubus deve ficar um pouco maior que no boot (2 px) e menor que no deck atual (3 px).
- **Feito**: na prévia, a Succubus ganhou camada própria de **192×128 ampliada 2,5×** (480×320 exatos), desenhada entre o cenário e o primeiro plano; o resto da cena segue em 160×107 ×3. Altura visível passa de ~147 px (3 px) para ~122 px (2,5 px). Pés em `px*3/2,5` na coluna e linha 101 (252,5 px na tela). Sombra, balão de fala, posição da comida na boca e o recuo do balão foram recalculados para o novo tamanho. Comida, chamas do minijogo e partículas ficaram numa camada de primeiro plano, por cima do pet.
- **Efeitos**: coração, caixão, círculo e evoluções usam a mesma camada, então escalam junto; o escurecimento e o clarão da evolução cobrem a tela toda (192×128 × 2,5).
- **Arquivos**: `previews/esp32-agents-deck/esp32-agents-deck-preview-v11.html` (v10 mantido), `dev_diary.md`. Local, fora do Git (arte do pack).
- **Conferido** (Chromium headless, Playwright): sem erros de script; ovo → Humana, evolução Humana → Humana Diaba com 20 quadros, minijogo, dormir, painel de comida e toque no pet; comparação lado a lado v10 × v11.
- **Pendências**: Bryan aprovar o tamanho (2,5 é fracionário: pixels de 2 e 3 px alternados na tela; na placa dá para usar 2 ou 3 inteiros se ficar estranho); aplicar o mesmo tamanho na aba Pets do app (`pets-stage.ts`, palco 128 a 3×), se ele quiser; versão 160×107 do Lago para a placa; tela cheia de permissão.

## 2026-12-09

### ESP32 Deck v10: agentes Diabrete no lugar da Brasinha
- **Pedido do Bryan**: os agentes não serão mais os bichos do Claude Code; algo no padrão da Succubus, podendo reformar o pet existente.
- **Feito**: `pet()` da prévia reescrita como **Diabrete** (arte própria, sem arquivo do pack, pode ir ao Git): chifres, asas roxas, cauda com ponta, olhos dourados; ovo = coração de sangue. Mesma assinatura e mesmo sistema (portes, chapéu por pasta, poses, aura, gelo). Textos "Brasinha" trocados por "Diabrete".
- **Arquivos**: `previews/esp32-agents-deck/esp32-agents-deck-preview-v10.html` (v9 mantido), `previews/README.md`, `dev_diary.md`.
- **Conferido**: página sem erros de script; folha de contato 12 poses × 5 níveis, versão congelada e escura; tela inicial com as 11 canoas.
- **Degraus iguais aos do companion** (pedido do Bryan): ovo (nível 0), filhote (1), 10, 20, 30 e 40 com as cores da Succubus; o degrau de nível 5 da referência do agents-deck deixou de existir. Painel de estágios agora é Ovo, Filhote, Pálido, Moreno, Roxo e Vermelho.
- **Organização da tela inspirada no agents-deck** (prints web-board e web-permission que o Bryan enviou): faixa de resumo com contagens, título "Três precisam de você.", fila "Precisa de você" e "Pronto para você", cartões dourados e listrados, rodapé de vagas. Conferido em Chromium headless, sem erros de script; botões da faixa clicados.
- **Cenário próprio** (Bryan não gostou da baía tropical): "Lago Carmesim" em pixel art 296×180 gerada por `tools/gen_lago_carmesim.py` (entardecer e noite, 35 cores, quadro limitado por dither Bayer); caixões-barco no lugar das canoas; aba renomeada para Lago; Dia/Noite troca a imagem. Vale no app, nos cartões e na tela da placa da prévia. Conferido em Chromium headless; o cenário real da tela da placa (160×107) e o do firmware não foram refeitos.
- **Ajuste de legibilidade do Lago** (Bryan: o fundo do dia dificultava ver os pets): água do entardecer trocada de roxo-carmim com muito dither para azul-marinho calmo (ondas, brasas, bruma e brilho dos braseiros reduzidos), neblina do horizonte mais fraca e barcos da cena um pouco mais baixos (`SPOTS`) para não ficarem contra o castelo e o céu laranja. Conferido só em Chromium headless, dia e noite.
- **Pendências**: Bryan aprovar o visual do Lago e do Diabrete (ou pedir o Imp do Hell Pack como agente); versão 160×107 do Lago para a tela da placa; tela cheia de permissão com "O baralho" e "Próximos na fila"; chapéus por ferramenta do guia de 16 estados do agents-deck; asas batendo; variante do Codex (pálida); portar o desenho para o app e para o firmware (a prévia só tem o SVG).

### Boot da Succubus: duração de 3,84 s para 6,4 s
- **Pedido do Bryan**: viu o boot na placa ("agora está top") e quer o boot mais longo, uns 6 a 7 s.
- **Feito**: boot de **80 quadros × 80 ms = 6,4 s**: A1 0–19, A2 20–35, A3 36–67 (cada pose do despertar por 2 quadros, painel entra no 36), A4 68–79. Prévia HTML atualizada e `tokibi_boot_succubus.tkb` regerado (437.921 bytes, 80 quadros recompostos sem divergência de pixel, 16 quadros acima de 145.000 px).
- **Firmware alterado**: `firmware/tokibi-gadgets-es3c35p/main/boot_scene.cpp` tinha `kFrameCount = 48` fixo e recusava outros pacotes; agora `kMaxFrames = 96` e a contagem vem do cabeçalho do `.tkb`. As durações continuam exigidas em 80 ms. O boot antigo de 48 quadros segue válido. Mudança pequena, **não compilada aqui** (sem ESP-IDF na nuvem); quem compila é o Bryan.
- **Não conferido**: compilação e execução na placa; o tamanho de flash com 438 KB de pacote (antes 193 KB, o app tinha 59 % livre).
- **Arquivos**: `firmware/tokibi-gadgets-es3c35p/main/boot_scene.cpp`, `tokibi_boot_succubus.tkb`, `previews/esp32-s3-boot/succubus-boot-preview.html`, `tools/boot-succubus/*`, `docs/pets/roteiros-succubus/README.md`, `dev_diary.md`.

### Boot da Succubus: personagem menor (pixel de arte de 3 para 2 px da tela)
- **Visto na placa**: o Bryan aprovou o novo despertar ("está top") e achou a Succubus um pouco grande, ruim de ver os pixels na tela.
- **Feito**: a prévia e o `.tkb` agora usam um buffer de 240×160 ampliado ×2 (antes 160×107 ×3). Succubus, coração e círculo mantêm o tamanho nativo do pack, então ficam com 2/3 do tamanho de antes; o cenário (lua, castelo, arcos, chão, braseiro) foi redesenhado nessa resolução multiplicando as coordenadas por 1,5 com arredondamento (sem filtro). O tramado Bayer também ficou mais fino (2 px da tela). Pés dela na coluna 84 (de 240) / linha 126.
- **Conferido**: Chromium headless, sem erros de console; folha de quadros 0, 14, 24, 28, 32, 36, 44, 47 e a tela do pet; pacote `tokibi_boot_succubus.tkb` regerado (304.905 bytes, 48 quadros recompostos sem divergência de pixel, 16 quadros acima de 145.000 px).
- **Não conferido**: a nova versão ainda não rodou na placa. Fator 2× é um palpite a partir do "um pouco grande"; dá para ir de 3 para 2 e meio com outro corte (por exemplo recortar a folha) se ficar pequeno demais.
- **Arquivos**: `previews/esp32-s3-boot/succubus-boot-preview.html`, `firmware/tokibi-gadgets-es3c35p/main/tokibi_boot_succubus.tkb`, `docs/pets/roteiros-succubus/README.md`, `dev_diary.md`.

### Boot da Succubus: despertar corrigido (deitada, sentada, em pé)
- **Visto na placa**: o Bryan gravou o boot rodando no ESP32 (vídeo de 10/12/2026): coração, círculo, painel e pose funcionam, mas o levantar ficou "bem esquisito". Pedido: primeiro deitada, depois sentada, por fim em pé.
- **Causa**: a "linha 28 (No chão)" que usei como deitada é uma pose **sentada**, e o Desmaio tocado ao contrário pulava entre poses; ainda a coluna escura `behind` do Blood Ritual Circle cobria o corpo.
- **Feito**: A1/A2 com ela deitada na linha 20 (quadros 0 e 1), A3 em etapas pela linha 20 (apoiada, sentada, ajoelhada) e pela linha 10 de trás pra frente (ajoelhada → em pé), depois Parada; humana usa as linhas 19 e 9. Coluna `behind` do círculo removida. Prévia HTML e `tokibi_boot_succubus.tkb` regerados (300.655 bytes, 48 quadros recompostos sem divergência de pixel, 16 quadros acima de 145.000 px).
- **Não conferido**: a nova versão ainda não rodou na placa; Bryan precisa copiar o `.tkb`, compilar e gravar de novo.
- **Arquivos**: `previews/esp32-s3-boot/succubus-boot-preview.html`, `firmware/tokibi-gadgets-es3c35p/main/tokibi_boot_succubus.tkb`, `docs/pets/roteiros-succubus/README.md`, `dev_diary.md`.

### Boot da Succubus: pacote `.tkb` real para testar na placa
- **Pedido do Bryan**: "Quero ver como vai ficar no dispositivo ESP32".
- **Feito**: os 48 quadros da prévia (forma Morena, conexões ok) viraram um pacote TKBBOOT1 com o exportador do projeto (`tools/export_es3c35p_boot.py` do tokibi-dock-ai: rotação, RGB565 e regiões do painel). Arquivo novo `firmware/tokibi-gadgets-es3c35p/main/tokibi_boot_succubus.tkb` (303.538 bytes, abaixo do 1 MB reservado; o `tokibi_boot.tkb` do mago continua intacto). Scripts em `tools/boot-succubus/` (`render_succubus_boot_frames.py` e `pack_succubus_boot.py`).
- **Conferido no computador**: reabri o pacote como o firmware faz (cabeçalho, 48 quadros de 80 ms, no máximo 30 regiões, regiões alinhadas a 4 px e até 7.680 px, bruto até 307.440 bytes) e recompus os 48 quadros: nenhuma divergência de pixel em relação aos PNGs. Folha de contato recomposta conferida.
- **Não conferido**: nada rodou na placa. Muitos quadros trocam a tela quase toda (até 153.600 px, 17 quadros acima de 145.000; o boot atual passa de 135.000 só nos 12 primeiros), então a pontualidade de 80 ms precisa do `event=complete` da serial. Cores em RGB565 não vistas no painel.
- **Como testar**: guardar o original, copiar o novo por cima de `tokibi_boot.tkb` e rodar o build de boot da seção "Compilar e medir o boot" do README do firmware; para voltar, restaurar o original.
- **Arquivos**: `firmware/tokibi-gadgets-es3c35p/main/tokibi_boot_succubus.tkb`, `tools/boot-succubus/*`, `dev_diary.md`.

### Boot do ESP32-S3 com a Succubus: prévia HTML montada
- **Pedido do Bryan**: "Vamos prosseguir pelo 1" (boot novo com a Succubus). Ele não respondeu às 4 decisões do roteiro; usei os padrões que recomendei (4 atos como escritos, Desmaio ao contrário, eclosão completa como opção no primeiro boot, forma escolhida na prévia) e deixei isso escrito no roteiro.
- **Feito**: `previews/esp32-s3-boot/succubus-boot-preview.html` (arquivo único, ~2 MB, fora do Git por causa de `previews/*`). 48 quadros × 80 ms em 4 atos na tela 480×320 dentro da moldura da placa: coração e Succubus deitada no escuro, Blood Ritual Circle, ela se levanta (Desmaio ao contrário), painel de progresso com 5 selos, pose, e a tela do pet logo depois. Controles: forma (ovo, humana, pálida, morena, roxa, vermelha), boot normal ou primeiro boot após o pareamento (eclosão completa na tela do pet), 5 estados de conexão (tudo certo, sem USB, procurando Wi-Fi, falha no Wi-Fi, sem pareamento), tocar/pausar, quadro a quadro, 0,25×/0,5×/1×, folha de contato.
- **Correção do roteiro**: decodifiquei as regiões do `tokibi_boot.tkb` real; o painel só entra no **quadro 24** (o roteiro dizia quadro 6, que era índice da folha de contato). Tabela de painel e selos corrigida; a Succubus aparece deitada desde o quadro 0, como o roteiro já dizia.
- **Conferido**: Chromium headless (Playwright): sem erros de console; folhas de contato de ovo, humana, morena, vermelha e primeiro boot; trocas de forma, modo e conexão; folha de contato com 13 miniaturas. Pose provocante tem 5 quadros (o roteiro dizia 2), ajustado.
- **Limites**: simulação no navegador; texto do painel em fonte do navegador (na placa seria pixel); selos por tempo, não por resultado real; ela fica na coluna 56 da grade (à esquerda do painel) e o ovo do deck fica na 80, então a tela do pet precisa começar em 56; não testado na placa; `.tkb` e firmware não regenerados.
- **Pendências**: Bryan revisar a prévia e confirmar ou trocar as 4 decisões; versão 160×107 do Lago para a tela da placa; tela cheia de permissão; depois gerar os quadros reais do `.tkb` e portar para o firmware.
- **Arquivos**: `previews/esp32-s3-boot/succubus-boot-preview.html`, `docs/pets/roteiros-succubus/README.md`, `previews/README.md`, `dev_diary.md`.

### Boot do ESP32-S3 com a Succubus: roteiro em rascunho
- **Pedido do Bryan**: prévia de inicialização do ESP32-S3; escolheu "Boot novo com a Succubus" (mesma cena das ruínas e painel, ela desperta, entra direto no pet).
- **Roteiro escrito, nada montado**: seção "Boot do ESP32-S3 com a Succubus" em `docs/pets/roteiros-succubus/README.md` (4 atos em 48 quadros de 80 ms, como o pacote atual): coração no escuro, círculo acende, ela desperta, sistema pronto. Segue a regra de aprovar o roteiro antes de montar quadros.
- **Lido, não alterado**: `firmware/tokibi-gadgets-es3c35p/main/boot_scene.cpp`, `tokibi_boot.tkb` (193.325 bytes, 48 quadros) e o README do firmware.
- **Pendências**: Bryan aprovar os atos e decidir boot por forma ou único, saída do desmaio ao contrário, eclosão no primeiro boot. Depois: prévia HTML 480×320 em `previews/esp32-s3-boot/`.
- **Arquivos**: `docs/pets/roteiros-succubus/README.md`, `dev_diary.md`.

### ESP32 Deck v9: pet Succubus dentro da tela da placa
- **Correção de rumo**: o pet mora na tela 480×320 do ESP32 Deck (prévias v7 e v8), não só na aba Pets do app. A aba Pets continua como bancada de teste das cenas; o destino é o deck.
- **Entregue**: `previews/esp32-agents-deck/esp32-agents-deck-preview-v9.html` (v8 intacta). Troca o Creature & Pet Collection pela Succubus com os efeitos do Bloodmoon, mantendo moldura, notch, painéis, corações, moedas, minijogo e a regra de nível por tokens. Nascimento e as 4 evoluções (selo, eclipse, fenda, pilar) tocam com as barras e a faixa do deck; o escurecimento em tramado agora cobre a tela inteira. Comidas novas em pixel art própria; sem companheira de capuz e sem auras (a definir).
- **Código compartilhado**: `pets-stage.ts` ganhou `PetStageOptions` (destino `target`, largura, altura e pés), `setFeetX`, `setDim` e `elapsed`; `pets-catalog.ts` ganhou o `hold` e os clipes `saborear`, `descanso` e `fraca`; `pets-evolutions.ts` ganhou a tinta `dim`. O padrão da aba Pets não mudou: 194 quadros (ovo, nascimento, clipes, espelhamento e as 4 evoluções) saem idênticos aos do código anterior.
- **Conferido**: `tsc` estrito; Chromium headless sem erro de console em todos os fluxos do deck, 12 telas e 5 formatos de placa em 1280 e 390 px sem rolagem lateral. **Não** validado na placa física, em outro navegador nem com `npm run build`.
- **Pendências**: auras por nível, Imp como mascote, patrulha na barra de tarefas, cenas e versão sem sutiã (opt-in) e decidir o XP real (tokens dos agentes no deck x XP do app).

### XP real do pet: fontes e cena pendente
- **Decisão minha (Bryan: "o que fizer mais sentido"; curva "está bom")**: o app não tinha nenhum XP; a fonte que ele já emite é o evento `agent-status` do Core (`agent.rs`, fase `done`). Ficou: **+25 XP por tarefa do agente concluída** e **+1 XP a cada 10 min com o app visível**; curva mantida (100 XP no ovo, +25 por nível). Valores provisórios, ajustáveis em `pets-xp-sources.ts`.
- **Entregue**: `frontend/src/components/pets-state.ts` (estado salvo, `awardPetXp` e o evento `tokibi-pets-xp`), `pets-xp-sources.ts` (as duas fontes), `pets-module.ts` ajustado e `main.ts` chama `setupPetsXpSources(isTauri())`. O Core emite `agent-status` mais de uma vez para a janela principal, então cada tarefa só vale uma vez (lembra as últimas 50). `error` e `cancelled` não pontuam.
- **Cena pendente**: o estado guarda `seenLevel` (último nível visto na aba). Se o XP chega com a aba fechada, a forma muda no estado e a cena de nascimento ou evolução toca na próxima vez que a aba Pets abrir; com movimento reduzido a troca é direta.
- **O que foi conferido**: `tsc` estrito sem erros; no Chromium com um stub do evento do Tauri: 3 eventos `done` da mesma tarefa valem 25 XP, `error`/`cancelled` valem 0, 4 tarefas chocam o ovo, XP de +100000 com a aba inativa mostra a evolução ao abrir, e o fluxo completo da aba continua passando sem erros. **Não foi testado** o evento real do agente (precisa do app Tauri) nem `npm run build`.
- **Ainda não feito**: auras por nível, Imp como mascote, patrulha na barra de tarefas, cenas e sem sutiã (opt-in).

### Aba Pets: níveis e XP (modelo, ainda simulado)
- **Decisão minha (Bryan: "o que for melhor, prossiga")**: transformar o XP em fração do ovo num modelo de **nível e XP**, para o app poder ligar a fonte real depois sem mexer na tela.
- **Entregue**: `frontend/src/components/pets-progress.ts` (funções puras: `xpToNext`, `addXp`, `formIndexForLevel`, `nextEvolutionLevel`; curva provisória de 100 XP no ovo e +25 por nível, 23.500 XP até o nível 40). `pets-module.ts` reescrito: estado `{ level, xp, clip, flip }` em `tokibi-desktop.pets.v2` (o v1 simulado é ignorado), barra "Nível N · XP x/y", botões **+ XP (50)**, **+ 1 nível** e **Próxima evolução (teste)**; ao encher o ovo o nascimento toca sozinho (nível 1) e as evoluções tocam ao cruzar os níveis 10, 20, 30 e 40. Clicar num cartão de nível é atalho de teste (pula sem cena).
- **O que foi conferido**: `tsc` estrito sem erros; testes em Node das funções de progresso (XP total até o 40, ganhos grandes, valores inválidos); na aba, do ovo ao nível 40, recarregar mantém o estado, com e sem movimento reduzido, sem erros de console. **Não foi rodado** `npm run build` nem `tauri dev`.
- **Pendente (decisão do Bryan)**: o que dá XP de verdade (uso do app, agentes, tempo ligado...) e a curva definitiva.

### Succubus: 4 evoluções montadas na aba Pets
- **Aprovado pelo Bryan (9/12/2026)**: os 4 roteiros como estão, Demon Wings Burst só na evolução 1 ("depois das diabinhas já possuem asas") e ~4,0 s por evolução.
- **Entregue**: cenas de evolução na aba Pets (selo, eclipse, fenda, pilar), disparadas pelo botão **Subir nível (teste)**; com movimento reduzido a troca é direta. Código novo em `frontend/src/components/pets-evolutions.ts` (4 linhas do tempo com atos, linhas da folha, tinta branca/silhueta, clarão e faíscas); `pets-stage.ts` ganhou a fase "evolução", o tramado de Bayer 4 x 4 (escurecimento, clarão e entrada/saída dos efeitos, sempre alfa 0 ou 255) e as faíscas; `pets-catalog.ts` ganhou os 6 efeitos; `pets-module.ts` ganhou o botão.
- **Arte embutida (só local, fora do Git)**: 24 tiras novas do Bloodmoon em `frontend/public/pets/succubus/` (Demonic Summoning Sigil, Demon Wings Burst, Crimson Eclipse, Hellgate Rift, Hellfire Pillar, Blood Ritual Circle; ~1,8 MB), alfa 0 e 255 conferido na conversão.
- **Ajustes feitos na montagem**: o Hellfire Pillar e o Blood Ritual Circle já nascem cheios no pack, então entram e saem em tramado (nascer e baixar); o selo e as demais janelas de efeito são esticadas no tempo de cada ato; na evolução 2 o próprio disco do eclipse esconde a troca (a silhueta escura fica pouco visível).
- **O que foi conferido**: `tsc` estrito sem erros; as 4 cenas renderizadas em Chromium de 200 em 200 ms (todas terminam em Parada da forma seguinte); na aba, subir do nível 1 ao 40 com e sem movimento reduzido, sem erros de console. **Não foi rodado** `npm run build` nem `tauri dev`.
- **Ainda não feito**: XP real, auras por nível, cenas e sem sutiã (opt-in), patrulha na barra de tarefas, Imp como mascote.

### Succubus: roteiros das 4 evoluções (rascunho)
- **Pedido do Bryan**: aprovou seguir para o roteiro das 4 evoluções (1→10, 10→20, 20→30, 30→40).
- **Entregue**: `docs/pets/roteiros-succubus/README.md` ganhou os 4 roteiros em 4 atos, cada um com assinatura própria: Despertar do selo (Demonic Summoning Sigil + Demon Wings Burst, silhueta e transformação da folha pálida), Eclipse (Crimson Eclipse, Abrir asas), Fenda do inferno (Hellgate Rift, chicote) e Pilar de fogo (Hellfire Pillar + Blood Ritual Circle, voo e queda). Tabela de evoluções, tabela de efeitos e pendência 8 atualizadas. Estado: **rascunho**, nenhum quadro montado (a skill exige aprovação antes).
- **Decisões pedidas ao Bryan**: Demon Wings Burst só na evolução 1; ~4,0 s por evolução; escolhas de efeito das evoluções 3 e 4.

### Aba Pets dentro do app (primeira versão, Succubus)
- **Pedido do Bryan**: criar primeiro a tela dentro do `tokibi-desktop` para ver os personagens novos no app, antes de montar evoluções e auras.
- **Entregue**: nova aba **Pets** em `apps/windows` com o palco pixelado da Succubus: ovo (coração pulsante com sinais calmo, agitado e prestes a nascer), nascimento (clarão, ruptura em sangue, caixão e Humana surgindo), as 5 formas por nível (1, 10, 20, 30, 40), animações principais (parado, andar, correr, chicote, especial, dano, desmaiar, vitória, em chamas), espelhar e botões de **XP simulado** (+10 %) e **Nascer agora**. O estado fica em `localStorage` (`tokibi-desktop.pets.v1`).
- **Arquivos**: `frontend/src/components/pets-catalog.ts` (constantes e tabela de linhas/efeitos), `pets-stage.ts` (renderizador em canvas 128 x 128, carga de imagens, máquina do ovo), `pets-module.ts` (interface da aba), `frontend/src/styles/pets-module.css`; ligação em `frontend/index.html` (aba `#tab-pets` e `#view-pets`), `frontend/src/main.ts` (`petsController.setActive` em `showView`) e `frontend/src/styles.css`.
- **Arte embutida**: 5 folhas coloridas da Succubus e 12 tiras de efeito do Bloodmoon Grimoire em `frontend/public/pets/succubus/` (~1,4 MB). Crédito: Succubus (GandalfHardcore) e Bloodmoon Grimoire FX (NogitsuneGurl).
- **Decisão pendente de licença**: essas imagens são de pacotes comprados; o `.gitignore` não cobre `frontend/public/pets/`, então um commit as levaria ao repositório. Decidir antes do commit se a pasta fica fora do Git (e é embutida só no instalador).
- **O que foi conferido**: `tsc` estrito (noUnusedLocals/Parameters) nos 3 módulos novos com um stub de `motion/mini` — sem erros; teste em Chromium (Playwright) com CSS do app: ovo, XP, nascimento até a Humana, troca de formas, animações e voltar ao ovo, sem erros de console. **Não foi rodado** `npm run build` nem `tauri dev` (sem Node/Vite do projeto na nuvem).
- **Ainda não feito**: XP real, as 4 cenas de evolução (aguardam o roteiro), auras por nível, cenas e sem sutiã (opt-in), patrulha na barra de tarefas e Imp como mascote.

### Succubus: níveis decididos e sinais do ovo (rascunho)
- **Decisões do Bryan**: nível 0 = Ovo; 1 = Humana; 10 = Humana Diaba (pálida); 20 = Humana Diaba Morena (padrão); 30 = Diaba Roxa; 40 = Diaba Vermelha. Mapeamento 10/20 confirmado por ele. Ovo aprovado como parte do roteiro; sinais do ovo "o que for melhorar e fizer sentido".
- **Entregue**: `previews/succubus-evolucao/succubus-ovo-ciclo-preview.html` (~0,35 MB) ganhou 3 fases de sinais (calmo, agitado, prestes a nascer: ritmo, brasas de 1–2 px, brilho, tremor de 1 px e batida que falha) e a linha de níveis 0, 1, 10, 20, 30, 40 com o idle de cada forma (clique mostra a forma no palco). GIF `previews-pixel-arts/succubus-arts/ovo-nascimento/ovo-sinais.gif` (180 quadros) e quadro `docs/pets/roteiros-succubus/quadro-ovo-sinais.png`. Roteiro: seção "Níveis e formas" no lugar de "Estágios propostos", tabela de 4 evoluções e pendências atualizadas.
- **Verificado (executado após a última edição)**: Chromium headless via Playwright: 3 fases de sinais, fluxo ovo → clarão → ruptura → caixão → humana, clique nos 6 níveis, sem erros de console; conferi a olho os quadros.
- **Não validado**: brasas, tremor e batida que falha são minha proposta (arte não vem do pack); as 4 evoluções entre níveis não foram montadas (só existem as prévias antigas humana → vermelha e vermelha → roxa); aura por nível e marcos do roteiro ainda estão no mapeamento antigo e precisam ser refeitos; não mexi no app nem no ESP32.

### Succubus: ciclo do ovo com coração pulsante → caixão (rascunho)
- **Ajuste (mesmo dia)**: a troca coração → caixão estava “no seco”. Entrou uma transição: após o clarão, a orbe de sangue (Blood Orb Impact) estoura dentro do coração, que se desfaz em gotas (dissolução em alfa 0/255, de cima para baixo) até sobrar a poça, e o caixão começa a subir sobre ela (8 quadros sobrepostos). Prévia ganhou o estado “Transição”; GIF agora tem 125 quadros e ~8,9 s.
- **Pedido do Bryan**: o ovo nasce como coração pulsante e, ao nascer, aparece o caixão com a Succubus nascendo; e entender como é a espera até o nível de nascer.
- **Entregue**: `previews/succubus-evolucao/succubus-ovo-ciclo-preview.html` (~0,3 MB, autocontido): ovo = Sanguine Heartbeat em loop com a Succubus escondida; botão "+ XP (20%)" acelera a batida e aumenta o brilho; XP cheio dispara clarão de 2 quadros e o Coffin Summon com a humana surgindo (A1 a A3), depois idle humano (A4). Botões "Nascer agora" e "Voltar ao ovo", caixa para esconder a Succubus. GIF `previews-pixel-arts/succubus-arts/ovo-nascimento/ciclo-coracao-caixao.gif` (125 quadros) e quadro `docs/pets/roteiros-succubus/quadro-ciclo-coracao-caixao.png`.
- **Decisão de projeto (do Monster Tamer, não da Succubus)**: ovo no nível 0 e eclosão levando ao nível 1; o nível real de nascer da Succubus ainda não está definido.
- **Verificado (executado após a última edição)**: Chromium headless via Playwright: fluxo ovo → XP cheio → clarão → caixão (A1, A2, A3) → idle (A4) → voltar ao ovo, sem erros de console; conferi a olho os quadros do ciclo, incluindo a transição (orbe estourando, gotas, poça, caixão subindo).
- **Não validado**: o pack não tem rachaduras, então o "quase lá" é só ritmo e brilho (o brilho usa filtro CSS na prévia, não é pixel art); o clarão pinta só os pixels do efeito sobre fundo escuro; XP e limite são simulados; nada aplicado no app nem no ESP32.

### Succubus: opções de nascimento no lugar da chama do "ovo" (rascunho)
- **Pedido do Bryan**: a sequência do "Ovo" só tinha a chama; ver se há, entre os pixel arts já apresentados, algo para a Succubus nascer.
- **Entregue**: `previews/succubus-evolucao/succubus-ovo-nascimento-preview.html` (~1,1 MB, autocontido) com 7 opções tocando os 4 atos até a humana surgir (de baixo pra cima, alfa 0/255): Casulo de espinhos, Caixão, Portal do inferno, Lótus carmesim, Sigilo de invocação (todos Bloodmoon), Coração pulsante → lótus e Orbe do Imp → explosão (Hell Pack + Blood Orb Impact). Quadro em `docs/pets/roteiros-succubus/quadro-ovo-nascimento.png` e 7 GIFs 3× em `previews-pixel-arts/succubus-arts/ovo-nascimento/`.
- **Como foi montado**: camadas na ordem da lib (chão, atrás, personagem, frente, brilho aditivo), pés em (64,104); a personagem fica escondida até o ponto de nascimento de cada efeito (o Caixão segue o `hide_character_frames` 16–20 da lib). Os quadros já saem compostos sobre fundo escuro fixo.
- **Verificado (executado após a última edição)**: Chromium headless via Playwright, 7 cartões, sem erros de console; conferi a olho o quadro com os atos de cada opção.
- **Não validado**: tempos (usei os da lib; pausa final e recorte do nascimento são palpite); o fundo é opaco, no app o brilho aditivo precisa de `lighter` no canvas; não mexi no app nem no ESP32. Casulo é o mais parecido com ovo; a Orbe do Imp é leve, mas pequena.
- **Pendente**: Bryan escolher a opção (ou combinar) e então atualizar o roteiro do Ovo (A1–A4) e a prévia de evolução.

### Succubus: andar para trás corrigido e Imp deixa de andar de costas (rascunho)
- **Pedido do Bryan**: “Andar para trás” e “Andar provocando” iam para a frente; o pet andava de costas.
- **Causa (medida no código)**: o modo manual usava o deslocamento comum para todos os andares, então os dois botões andavam para a frente; na patrulha, “Andar provocando” também ia para a frente. O sprite do Imp olha para a esquerda, mas o espelhamento estava invertido, então ele andava de costas (interpretei “o pet” como o Imp; se era a Succubus, me diga qual animação).
- **Feito**: os dois ciclos agora olham para um lado e se deslocam para o oposto, no modo manual e na patrulha; o Imp vira para onde anda e, parado, olha para a Succubus; `previews/succubus-evolucao/succubus-barra-tarefas-preview.html` e os GIFs `patrulha-vermelha.gif` e `patrulha-roxa.gif` (sem as cenas) regerados; README do roteiro e `previews/README.md` ajustados.
- **Verificado (executado após a última edição)**: numericamente, em 3 sementes da patrulha, todos os trechos de recuar e andar provocando se deslocam contra o lado em que ela olha e andar, correr e as versões com chicote seguem a frente; no modo manual os 4 botões conferidos; quadros do Imp andando para os dois lados conferidos a olho; sem erros de console.
- **Não validado**: se o sentido “para trás” que você espera é o do deslocamento (olha para um lado, anda para o outro); velocidades continuam palpite; comportamento no app.

### Succubus: cenas e versão sem sutiã na patrulha da barra de tarefas (rascunho)
- **Pedido do Bryan**: as cenas ainda não estavam no pet em todas as cores, e a versão sem sutiã deve ser escolha de quem usa.
- **Entregue**: `previews/succubus-evolucao/succubus-barra-tarefas-preview.html` (~1,6 MB) com seletores de forma (demônio/humana), versão (coberta/sem sutiã) e “Cenas na patrulha”; 8 ciclos novos (Cenas A–F, linhas 29–34, e as 2 transformações, linhas 35–38) em vermelha, roxa e pálida; README do roteiro e `previews/README.md` atualizados.
- **Achado (medido)**: as silhuetas de vermelha, roxa e pálida batem nos 25 ciclos, tanto cobertos quanto sem sutiã.
- **Verificado (executado após a última edição)**: Chromium headless via Playwright, sem erros de console, nos quatro modos (coberta roxa, sem sutiã vermelha, humana, sem cenas); conferi a olho os quadros das cenas e das transformações na versão sem sutiã e a página na forma humana. Na forma humana a patrulha não sorteia voo nem transformações (não existem na folha humana).
- **Correção de processo**: o envio anterior dos três documentos (diário e dois READMEs) chegou à pasta com o conteúdo antigo; refeito nesta entrega (a lista de GIFs e do catálogo da folha completa estava certa).
- **Não validado**: tempo e nome das cenas (palpite), velocidade dos andares, comportamento no app; cor “padrão” fora da patrulha; GIFs da patrulha não regerados com as cenas.

### Succubus: folha completa (39 linhas), sem sutiã, forma humana e bônus (rascunho)
- **Pedido do Bryan**: trazer as cenas também e a folha inteira, sem limitar.
- **Entregue**: `previews/succubus-evolucao/succubus-folha-completa-preview.html` (catálogo animado das 39 linhas, 4 cores, coberta/sem sutiã, forma humana, aba de bônus), 109 GIFs em `previews-pixel-arts/succubus-arts/folha-completa/` (coberta 39, sem sutiã 39, humana 31), 3 quadros `docs/pets/roteiros-succubus/quadro-folha-*.png`, seção nova no README do roteiro e em `previews/README.md`; a frase que dizia que as linhas 29–34, 37 e 38 não foram propostas foi corrigida.
- **Achados (medidos)**: as 8 folhas de demônio têm as mesmas contagens de quadros por linha e alfa só 0/255; a folha humana (31 linhas) é a de demônio sem as linhas 3, 23–25 e 35–38, e as 31 contagens casam; bônus com 7 conjuntos (Eisheth, Morgana, Lilim, Lilith, Par, Mãe e Mãe sem asas).
- **Verificado (executado após a última edição)**: Chromium headless via Playwright, sem erros de console; conferi a olho o catálogo em demônio e humana, a aba de bônus e o quadro de referência (linhas 26–38).
- **Não validado**: nomes das linhas 29–38 (só pela pose, lidos nos primeiros quadros); tempos por quadro; cores roxa/pálida/vermelha só comparadas nas 17 linhas da patrulha; patrulha da barra ainda sem as linhas 29–38; comportamento no app.
- **Pendente do Bryan**: quais animações entram; se cenas e sem sutiã viram grupo opcional (recomendo opt-in, desligado por padrão); barra do Windows ou do Tokibi; papel do Imp; auras/efeitos por nível e ação; aprovação do roteiro de 4 atos.

### Succubus: animações extras da folha, patrulha na barra de tarefas e Imp mascote (rascunho)
- **Decisões do Bryan**: focar só na Succubus e inserir mais animações da folha dela; o Imp entra como mascote; o pet também anda pela barra de tarefas do Windows.
- **Entregue**: `previews/succubus-evolucao/succubus-barra-tarefas-preview.html` (patrulha, 17 ciclos, 3 cores, Imp), 2 GIFs de patrulha em `previews-pixel-arts/succubus-arts/barra-de-tarefas/`, 14 GIFs em `animacoes-extras/`, prancha `docs/pets/roteiros-succubus/animacoes-extras-succubus.png`, seção nova no README do roteiro e em `previews/README.md`.
- **Achados (medidos)**: os 23 GIFs do pack casam quadro a quadro com linhas da folha; o atlas usava 12 das 39 linhas; roxa e pálida têm a mesma silhueta da vermelha em todos os 17 ciclos usados; todas as camadas só têm alfa 0/255; o sprite olha para a esquerda (chute e chicote), por isso é espelhado ao ir para a direita.
- **Verificado (executado após a última edição)**: Chromium headless via Playwright, sem erros de console; quadros da patrulha conferidos a olho (andar, correr, recuar, chicote, pulo, voo, queda, tropeço, chute com o ícone balançando, chão). A patrulha roxa só vi em dois quadros.
- **Não verificado**: velocidade dos andares (palpite; pode deslizar), ponto de impacto do chute (55 % presumido), lado dos andares de frente, Imp (linha de movimento e lado), comportamento no app real, DPI, vários monitores e barra oculta. A barra é genérica: falta saber se é a do Windows ou a do Tokibi. O GIF de patrulha tem corte seco ao reiniciar.
- **Pendências**: escolher as animações que entram; definir a barra (Windows ou Tokibi) e o papel do Imp; depois, roteiro de 4 atos por animação nova e implementação.

### Succubus: levantamento dos outros personagens do pack GandalfHardcore
- **Pedido do Bryan**: olhar `TokibiWidgetAI/assets/personagens/pixel-art-succubus` (inclui a subpasta `GandalfHardcore Succubus/GandalfHardcore Succubus`) e ver os outros personagens.
- **Entregue**: seção "Outros personagens do pack GandalfHardcore" em `docs/pets/roteiros-succubus/README.md` e a prancha `docs/pets/roteiros-succubus/outros-personagens-gandalfhardcore.png`. Nenhum código nem asset do app foi alterado.
- **Achados (medidos)**: a Pale Succubus tem folha 1248×2808 com o mesmo alfa da principal e só a paleta diferente (reaproveita o atlas); todas as PNGs abertas têm alfa só 0/255, exceto Cheeky Devil e Female Hell Giant, que têm alfa parcial e exigiriam tratamento. Dimensões: Eisheth 576×192, Morgana 768×80, Lilim e Pair 640×256, Lilith 640×80, Mother 144×640. A folha principal tem 39 linhas e o atlas atual usa 12.
- **Não verificado**: tamanho de quadro de Eisheth e Morgana deduzido das dimensões e do que se vê na prancha; só 3 dos `READ ME.txt` foram lidos; as folhas Lilim, Lilith, Mother e Pair foram vistas só em miniatura e não foram propostas; os GIFs da pasta `Animations` não foram abertos; o `tokibi.json` antigo só foi listado (30 estados), não migrado.
- **Pendências**: Bryan escolher o que entra (Pale, Eisheth, Morgana, monstros, animações extras).

### Succubus substitui o Creature & Pet Collection; efeitos do Bloodmoon por ação (página de teste, rascunho)
- **Decisão do Bryan**: o Creature & Pet Collection sai e a Succubus fica como companion. Roteiro atualizado; implementação no ESP32 Deck v9 só depois de aprovar roteiro, estágios e efeitos. Ele gostou das auras e lembrou que a Succubus tem várias ações.
- **Pedido**: prosseguir com a página por ação.
- **Entregue**: `previews/succubus-evolucao/succubus-bloodmoon-acoes-preview.html` (7 ações, 27 combinações de 24 efeitos, alvo de treino, projétil espelhado com impacto, raio, ajuste de deslocamento), 27 GIFs em `previews-pixel-arts/succubus-arts/acoes/`, pranchas `docs/vfx/bloodmoon-grimoire/acoes-*.png` e seção nova no README do pack e no roteiro.
- **Achados**: as 24 camadas medidas têm só alfa 0/255 (até 12 cores); a Succubus ataca para a esquerda; projéteis do pack voam para +x e foram espelhados; os raios têm alvo à esquerda e conjurador à direita, o que casa com ela de frente para a esquerda; Blood Mist Teleport traz `hide_character_frames` 9 a 15 e foi respeitado.
- **Verificado (executado após a última edição)**: Chromium headless via Playwright, sem erros de console; capturas das 27 combinações geradas; vistas a olho as folhas de ataque, desmaio e crítico (antes do ajuste do pico de 30 % para 20 %) e a de especial (depois do ajuste); as de dano, vitória e troca só foram geradas; os 27 GIFs têm 576×320 e laço infinito. Momento do pico presumido, não validado quadro a quadro; só a forma vermelha em GIF; desempenho no ESP32 não medido; deck real não alterado.
- **Pendências**: escolher a escada de auras e os efeitos de cada ação; ajustar o pico dos escolhidos; roteiro de 4 atos com os efeitos aprovados; implementação no ESP32 Deck v9.

### Succubus com Bloodmoon: página de teste das auras por nível (rascunho para escolha)
- **Pedido do Bryan**: ver se o Bloodmoon tem algo para a aura dos níveis e montar uma página de teste para escolher.
- **Entregue**: `previews/succubus-evolucao/succubus-bloodmoon-auras-preview.html` (22 efeitos: 19 do tipo aura, Blood Ritual Circle, Hellfire Pillar e Grimoire Apocalypse; botões de nível, marcos 20/30/40, pilha de até 3 auras, enquadramento do deck tracejado), `docs/vfx/bloodmoon-grimoire/auras-candidatas.png` e `auras-escada-proposta.png`, seção nova no README do pack e linha de auras no roteiro.
- **Achados**: o pack tem 19 efeitos `aura` (corrijo os 16 que citei no chat); as 22 camadas têm só alfa 0/255 e até 28 cores; Hellfire Pillar cobre o corpo da Succubus; Stained Glass Sanctum e Grimoire Apocalypse passam do enquadramento do deck.
- **Verificado (executado após a última edição)**: Chromium headless via Playwright, sem erros de console; os 22 efeitos capturados um a um sobre a vermelha e seis combinações de nível conferidas a olho. Não medi desempenho nem testei na placa física; o deck real não foi alterado.
- **GIFs**: `previews-pixel-arts/succubus-arts/auras/` com 4 da escada (576×576) e 22 candidatas (384×384), 80 ms por quadro, laço fechado (tempo de cada efeito e do idle ajustado ao período do GIF; no Lendário o Blade Ring foi alongado de 2,24 s para 2,56 s). Conferidos 32 quadros de 80 ms e loop infinito nos da escada; máximo de 251 cores por quadro; só o GIF do Lendário foi visto a olho (4 quadros), os demais só tiveram contagem de quadros, duração e loop conferidos.
- **Pendências**: escolher a escada de auras e os marcos; decidir sobre o Hellfire Pillar; refazer os GIFs depois da escolha, se mudar.

### Succubus com Bloodmoon Grimoire FX: prévia v2 das evoluções (rascunho para aprovação)
- **Pedido do Bryan**: avaliar o pack grátis Bloodmoon Grimoire FX (NogitsuneGurl), colocado em `assets/vfx/Bloodmoon Grimoire FX Pack`, como VFX da Succubus.
- **Entregue**: `previews/succubus-evolucao/succubus-bloodmoon-evolucao-preview.html` (evolução 1 com Demonic Summoning Sigil + Demon Wings Burst; evolução 2 com Crimson Eclipse; modo de teste com 8 efeitos), `docs/vfx/bloodmoon-grimoire/README.md`, roteiro atualizado com as pranchas das duas evoluções e GIFs `evolucao-1-humana-vermelha-bloodmoon.gif` e `evolucao-2-vermelha-roxa-bloodmoon.gif` em `previews-pixel-arts/succubus-arts/`.
- **Achados**: o pack tem só alfa 0/255 e 2 a 12 cores por camada (pixel art estrito, ao contrário do Zodiac Blink); células 128×128 com pés em (64,104) encaixam nos pés da Succubus; camadas atrás e na frente envolvem o sprite. O Demon Wings Burst desenha asas roxas, redundantes na Succubus. Licença: comercial liberada, sem revender nem redistribuir como pack; a página pede crédito (o LICENSE do zip diz "apreciado"), então creditar NogitsuneGurl.
- **Verificado (executado após a última edição)**: Chromium headless via Playwright, sem erros de console; capturas das duas evoluções conferidas a olho; GIFs conferidos (84 e 76 quadros capturados, 68 e 51 no arquivo após a fusão de quadros iguais, 480×321, loop infinito). Efeitos de ataque e especial testados só em modo de teste sobre a vermelha parada. Não validado na placa física nem no deck real, que não foi alterado.
- **Pendências**: aprovar roteiro, estágios e escolha dos efeitos; substituir ou conviver com o Creature & Pet Collection; encaixar Claw Slash, Infernal Chains e Hellfire Pillar nos atos de ataque e especial; embutir só os efeitos usados no instalador.

### Succubus como companion: roteiro de 4 atos e prévia da evolução (rascunho para aprovação)
- **Pedido do Bryan**: avaliar os packs de succubus (GandalfHardcore, comprados) como companions no lugar ou ao lado do Creature & Pet Collection e mostrar como ficaria a evolução. O Zodiac Blink foi descartado por ele ("ficou bem bosta").
- **Entregue**: `docs/pets/roteiros-succubus/README.md` (roteiro em 4 atos das 8 animações, ovo/eclosão e 2 evoluções, estágios propostos, licença e pendências, com 3 pranchas), `previews/succubus-evolucao/succubus-roteiro-evolucao-preview.html` (cena 160×107, quadros reais do pack, anel de chamas do Hell Asset Pack, tempos por ato).
- **Achados**: GIFs são 4× de células 156×72; alfa 0/255 e 15 a 32 cores; GIFs vêm das folhas cobertas; a linha da transformação é igual nas folhas com e sem sutiã, então os 4 primeiros quadros dela (humana sem cobertura) não são usados e a troca ocorre na silhueta escura; o pack não tem ovo (proposta: brasa); a forma humana só tem Parado e Andar; ciclos de 5 a 14 quadros (abaixo de 16 a 24).
- **Verificado (executado após a última edição)**: Chromium headless via Playwright; sem erros de console; capturas das três sequências (ovo, evolução 1, evolução 2) conferidas a olho; 8 animações só na forma vermelha. Não validado na placa física nem no deck real.
- **GIFs**: `previews-pixel-arts/succubus-arts/` com as três sequências (480×321, ×3, 50 ms por quadro; quadros iguais seguidos foram fundidos pelo gravador, a duração total se mantém), renderizadas da própria prévia; conferido o número de quadros, o loop e o máximo de 37 cores por quadro.
- **Pendências**: aprovação do roteiro e dos estágios; decidir se substitui ou convive com o Creature & Pet Collection; implementar no ESP32 Deck só depois da aprovação. O deck real não foi alterado.

### VFX de evolução pelo signo: prévia com o Zodiac Blink (proposta)
- **Pedido do Bryan**: aproveitar o pack `assets/vfx/Zodiac Blink - Pixel Teleport Effects` (teleporte com um VFX por signo do zodíaco) para a evolução do personagem e buscar também VFX de feitiço para ataques e especial.
- **Entregue**: `previews/zodiac-blink-vfx/zodiac-blink-evolucao-preview.html` (cena 160×107 ×3 da v8 com a raposa; signo por data ou botão; sumir → troca de forma → surgir), `docs/vfx/zodiac-blink/` (README do pack, sequência de exemplo do Escorpião e prancha dos 12 signos).
- **Achados do pack**: 12 signos × `appear`/`disappear`, 80×80, 22 quadros de 50 ms, pivô (40, 72); 4 elementos (Fogo, Terra, Ar, Água). Tem brilhos com alfa intermediário, logo não é pixel art estrito. O README do pack não traz licença (a autora cita distribuição separada do mod): **não confirmada**.
- **Verificado (executado após a última edição)**: Chromium headless via Playwright, fluxo do Escorpião (evolução, sem erros de console) e captura conferida a olho. Os outros 11 signos não foram testados um a um; não validado na placa física.
- **Pendências**: confirmar licença; decidir quantizar o alfa ou aceitar a exceção; como obter a data de nascimento (local); roteiro de 4 atos para aprovação; escolher pack de feitiços para ataque e especial. O ESP32 Deck real não foi alterado.

### ESP32 Deck v8: tela do pet com o Creature & Pet Collection (proposta; Monster Tamer em espera)
- **Pedido do Bryan**: adotar o Creature & Pet Collection (organizado em `assets/pets/creature-pet-collection`), pôr o Monster Tamer 192 em espera e refazer a área do pet da prévia de referência v7 na opção "ESP32 Deck".
- **Entregue**: `previews/esp32-agents-deck/esp32-agents-deck-preview-v8.html` (v7 como base; arquivo único de ~4,3 MB com 27 espécies × 8 cores), `docs/pets/creature-pet-collection/catalogo-especies.png` (prancha ovo/filhote/jovem/adulto das 27 espécies, cor laranja) e os scripts de geração em `tools/pets/creature_pet_collection/preview_v8/` (`lib.py` lê os atlas Aseprite, `build_pet.py` monta as folhas de 16 e 32 px de cada pet com o enquadramento dos pés, `assemble.py` troca o pet na v7; caminhos de origem são os da sessão de geração e precisam ser ajustados para rodar na máquina).
- **O que mudou na v8**: `D.evo` (3 formas × 7 animações) virou catálogo por espécie/cor com `sheetsOf`, `clipOf` e `hOf`; `sprite`/`flush` desenham quadros de 16 ou 32 px ancorados nos pés (escala inteira 5/5/5/6/4/4/4 por fase); ovo e eclosão vêm do clipe `hatch`; comida usa os clipes `*_eaten` e o clipe `eat` do pet; dormir usa `sleep`; corações zerados usam `sad` em loop; Dano e Especial só existem no adulto (nos demais caem em `sad` e `happy`); fases renomeadas (Ovo, Filhote, Filhote forte, Jovem, Adulto, Veterano, Lendário); espécies que encaram um lado (peixe, ouriço, tartaruga, snail) espelham ao andar; botões "Trocar de pet" e "Trocar a cor" na página Cuidar do pet; cabeçalho e README atualizados. Companheira de capuz, cenário, minijogo, moedas e demais telas da v7 ficaram iguais. O ESP32 Deck real não foi tocado.
- **Verificado (executado após a última edição)**: Chromium headless via Playwright carregando o arquivo por `file://`: sem erros de página nem de console; fluxo Filhote forte → Jovem → Adulto → Veterano → Lendário → Ovo → Filhote com a cinemática de eclosão; painel Comer (6 comidas) e mordidas com o clipe `eat`; brincar, dormir, Dano (erro), Especial (trabalhando) e coração zero; painel "Caminho da Evolução"; as 27 espécies trocadas com cores diferentes e conferidas em captura. Não testado na placa física nem em celular.
- **Limites**: pack procedural (IA), idle quase estático e walk de 2 poses; licença sem redistribuição e sem treino de IA; clipes `evolve_*`, `mood_*` e `pet_fx`/`emote` do pack ainda não usados; o desmaio do pack termina quase transparente. Roteiros por espécie (skill de roteiros) seguem pendentes: as ações são genéricas por espécie, não gestos únicos por pet.

### Creature & Pet Collection v1.3: organização do pack (script e documentação; script ainda não executado)
- **Pedido do Bryan**: o pack extraído (`assets/pets/creature-pet-colletion`) gerou 29 pastas (partes 16/32/48px); organizar mantendo só 16px, com quadros soltos organizados.
- **Entregue**: `tools/pets/creature_pet_collection/organizar_creature_pet_collection.ps1` (simulação por padrão; `-Executar` move com robocopy sem sobrescrever e sem apagar; 32px/48px vão para `H:\.Projetos\_arquivo\creature-pet-collection`), `docs/pets/creature-pet-collection/README.md` (estrutura, convenções, catálogo por categoria, licença/origem por IA, observações de movimento), `assets/pets/creature-pet-collection/{LICENSE.txt, README-original.txt, indice_sprites.csv}` (12.201 linhas, caminhos já no layout novo `16px/...`).
- **Verificado**: índice e README gerados a partir do `sprite_index.csv` do pack (12.201 linhas, 27 famílias, 8 cores). O script PowerShell **não foi executado** (sem PowerShell no ambiente de geração); rodar primeiro em simulação.
- **Ajuste após a simulação do Bryan**: a pasta extraída foi renomeada para `creature-pet-collection` (mesma do destino) e a pasta demo antiga foi apagada, levando `LICENSE.txt`, `README-original.txt` e `indice_sprites.csv`; o script passou a usar essa pasta como origem e os três arquivos foram regravados. A segunda execução não rodou de verdade porque o comando foi digitado com `- Executar` (espaço) em vez de `-Executar`.
- **Observação**: o pack também é procedural (IA); nas amostras o idle é quase estático e o walk alterna 2 poses; attack/hurt/faint têm movimento real. Nenhuma mudança no ESP32 deck.

### Monster Tamer 192 v6.2: cabeça "ameba" corrigida (cores fiéis e deformação distribuída) (proposta)
- **Pedido do Bryan**: a cabeça de todos os pets parecia uma ameba, "dividida em 2", sem movimento orgânico.
- **Causa 1 (principal)**: `Base.__init__` reduzia a arte (~250 cores) a 32 por mediana de corte; o sombreado virava faixas (faixa marrom na testa), sumiam o escudo dourado e o brilho do olho. **Correção**: nova `quantiza()` em `anim.py` (k-means em Lab, sementes por cor mais distante e peso pela raiz da contagem) com `NCOL = 64`; a arte fica quase idêntica à original.
- **Causa 2**: `hy` inserindo uma fatia única no pescoço e `hx` com degrau de 6 linhas criavam uma emenda entre cabeça e corpo. **Correção**: `hy` agora estica/encolhe uma faixa larga do tronco (linhas escolhidas por `_spread`, espalhadas), `sq` e `wd` também usam linhas e colunas espalhadas; `hx` passa por transição suave (smoothstep, ~40% da altura) e vai a ±2, inclinação a ±3 e onda a ±2 com comprimento maior. Criaturas dentro da casca mantêm o comportamento antigo.
- **Arquivos**: `tools/pets/monster_tamer_anim/anim.py`, `previews/monster-tamer/monster-tamer-preview.html`, `previews-pixel-arts/monster-tamer-arts/` (127 arquivos regenerados), `previews/README.md`.
- **Verificações (executadas)**: `gerar.py` (49 pares) e `auditar.py`: 980 folhas, 0 fora de 16-24 quadros, 0 alfa parcial, 0 tempo uniforme, 0 pé mexendo, 0 pixel na borda, 0 salto de loop, 98 combinações de coreografia distintas; máximo de cores por folha subiu de 69 para 252 (arte fiel mais efeitos, abaixo do limite de 255 do PNG indexado). Comparação lado a lado ampliada (arte original, 32, 48, 64 e 96 cores) e quadros de vitória, ataque, especial e andar conferidos; Chromium headless sem erros de console, fluxo ovo → Lenda em 1280 px e 390 px com toque. Não testado em celular físico.
- **Observação**: a governança de pixel art sugere até 32 cores para sprites ≤32 px; estes sprites têm ~60 px e vêm de pack comprado com sombreado rico, por isso o teto subiu para 64 por criatura.

### Monster Tamer 192 v6.1: "Rever evolução" não rebaixa mais o pet (proposta)
- **Pedido do Bryan**: continuava só passando dos pets até a Brasa.
- **Causa**: os botões de revisão da prévia (`evolveSeq` e `hatchSeq` em `previews/monster-tamer/`) forçavam o nível 9 (Chaminha) e 0 (ovo) ao iniciar e terminavam em 10 e 1. Quem estava na Fogueira, Fogo-fátuo ou Lenda e tocava em "Rever a evolução (9 → 10)" voltava a Chaminha, passava pela Brasa e parava ali, em loop. O botão "Subir de nível" já avançava até a Lenda.
- **Correção**: as duas revisões guardam o nível atual e o restauram ao fim (`Math.max(10, nível)` e `Math.max(1, nível)`); rótulos novos: "Rever evolução Chaminha → Brasa", "Rever o ovo chocar" e "Voltar ao ovo (nível 0)".
- **Arquivos**: `previews/monster-tamer/monster-tamer-preview.html` (gerado por `build4.py` a partir de `script4.js` e `body4.html`, fora do repositório).
- **Verificações (executadas)**: Chromium headless, 1280 px, sem erros de console: pet no nível 40 → "Rever evolução" e "Rever o ovo chocar" mantêm 40; ovo → "Subir de nível" ×6 chega a 40 (Lenda); "Rever evolução" a partir do nível 7 termina em 10. Os 49 pares percorreram 10 → 20 → 30 → 40 com o botão "Subir de nível" (testado antes desta correção); em 390 px com toque o fluxo também chegou a 40. Não testado em celular físico.

### Monster Tamer 192 v6: animações únicas por criatura e ovo, eclosão e evolução por par (proposta)
- **Pedido do Bryan**: roteiros aprovados ("pode prosseguir"); cada pet com animações próprias de parado, andar, atacar, especial, dano, desmaiar e vitória, e ovo, eclosão e evolução marcantes por par. Implementado sem tocar no deck.
- **Roteiro vira código**: `tools/pets/monster_tamer_anim/kits.py` lê `docs/pets/roteiros-monster-tamer/*.md` e gera `kits.json` (98 criaturas, 49 pares). Cada linha vira um tipo: parado 8 tipos, andar 7 (mais rastro de brasa/onda/folha/estrela/fumaça/nota/poeira), atacar 11 (investida, cabeçada, garra, projétil, sopro, mergulho, pisão, rolagem, rabada, canto, feixe), especial 11 (anéis, espiral, coluna, chuva, feixe, pétalas, notas, tremor, névoa, órbitas, tornado, cúpula, raios), dano 8, desmaio 6, vitória 8. As 98 criaturas têm combinações diferentes dos 7 tipos (conferido por código em `auditar.py`); vários gestos isolados se repetem entre criaturas, a unicidade vem da combinação, do rastro/alma/FX e da cor.
- **Novos módulos**: `estilos.py` (coreografias), `evolucao.py` (9 folhas de efeito de evolução de 32 quadros: armadura, crescimento, asas, luz, sombra, água, flora, fogo, raio). `anim.py`: pose `flip` (espelho exato) e partícula `note`. `coreografias.py`: despacho pelo kit; efeitos tingidos pela cor de destaque do próprio sprite (rampa da categoria puxada 38 % para ela).
- **Ovos por par** (`ovos.py`): energia do ovo na cor do estilo, motivo do ovo parado (ondas, folhas, faíscas, geada, névoa, brilhos, vibração) e eclosão com 14 comportamentos de casca (derrete em poça de lava, vira areia, dissolve, sobe em luz/fumaça, gira ao vento, abre em pétalas, tiras que vibram, estilhaça, espirra...) mais efeitos próprios. A criatura nasce de forma diferente (`reveal`: sobe, salta ou aparece).
- **Preview** (`build4.py`, `script4.js`, `body4.html`): legendas da eclosão e da evolução por estilo, folha de efeito da evolução por cima da criatura, painel "Roteiro do par" com os textos aprovados.
- **Bug achado e corrigido**: `salvar_indexado` perdia a transparência quando a folha passava de 255 cores (o fundo ficava opaco); agora quantiza só os pixels opacos e mantém o índice 0 transparente. `auditar.py` passou a ignorar pés no idle `hop_tiny` (pulinho é do roteiro) e a conferir unicidade.
- **Checks executados após a última edição**: `gerar.py` (98 criaturas x 7 animações, 49 ovos x 6, 49 evoluções) e `auditar.py`: 980 folhas, 0 fora de 16-24 quadros, 0 alfa parcial, 0 pixels na borda, 0 loops com salto, 0 tempo uniforme, 0 combinações repetidas, máx. 167 cores por folha. `pranchas.py` regerou tiras e `.gif`. Playwright a 1280 px e 390 px: chocar e evoluir em 5 pares (nível 1 e 10), sem erros de console e sem rolagem lateral; capturas da eclosão por derretimento e da evolução por armadura conferidas.
- **Pendências**: não validado em celular real nem na placa ESP32; deck intocado até o Bryan aprovar o preview; as 980 folhas `.png` seguem fora do repositório (regenerar com `gerar.py`, precisa de numpy e Pillow); decisões abertas: pet inicial padrão e opção de evolução dos agentes (A recomendada).

### Monster Tamer 192 v5: sem cortes, desmaio limpo, nível até a Lenda e roteiros únicos por pet (proposta)
- **Pedido do Bryan**: cada pet deve ter animações próprias (parado, andar, atacar, especial, dano, desmaiar, vitória), ovo e eclosão marcantes; corrigir o nível travado em Brasa; corrigir os pets "cortados" (ameba mole); criar roteiros por pet para aprovação e uma skill de roteiros e cenas.
- **Nível travado**: o botão "Ver a evolução" sempre voltava ao nível 9 e terminava no 10 (Brasa), e a tira de estágios não era clicável. Novo botão **Subir de nível** (ovo → chocar → evoluir → Fogueira → Fogo-fátuo → Lenda, com rótulo do próximo marco) e estágios da tira clicáveis; "Rever a evolução (9 → 10)" continua disponível.
- **Pets cortados / "ameba mole"** (causas encontradas): (1) o desmaio inclinava o corpo empurrando linhas até 21 px (paralelogramo derretido) e depois estalava para deitado; (2) efeitos e cascas da eclosão saíam da moldura 112 x 96 (376 quadros de ataque/especial/eclosão tocavam a borda); (3) as pranchas `.png`/`.gif` recortavam a moldura (`crop` fixo).
- **Correções** (`anim.py`, `coreografias.py`, `ovos.py`, `gerar.py`, `pranchas.py`, `auditar.py`): inclinação do corpo limitada a 4 px e da cabeça a 3 px; novo desmaio (impulso, salto com esticada, giro de 90° escondido por clarão de silhueta, pouso com quique); moldura 128 x 104 com pivô (72, 88) e margem de 2 px (`dentro()`); anéis e raios que não cabem somem inteiros em vez de aparecer cortados; fragmentos da eclosão desaceleram e têm teto de 40 px; filhotes que nascem na casca (121 e 123, `CASCA` em `gerar.py`) deformam só o tronco de cima, com casca rígida; pranchas mostram a moldura inteira; `auditar.py` ganhou a checagem de pixel na borda.
- **Roteiros por pet (rascunho para aprovação)**: `docs/pets/roteiros-monster-tamer/` com `README.md` (formato, regras, tabela de estado) e 12 arquivos por tipo cobrindo as 98 criaturas (assinatura + 7 animações em 4 atos) e, por par, ovo, eclosão e evolução. Verificação por código: 685 linhas de animação, 1 repetição encontrada e corrigida. Os quadros gerados ainda usam a coreografia por tipo de corpo; a coreografia própria de cada pet e as cenas por pet só entram depois da aprovação.
- **Skill nova** `skills/tokibi-pet-roteiros-cenas/SKILL.md` (`pet-roteiros-cenas`): roteiro em 4 atos por pet, regra de unicidade, aprovação antes de gerar quadros, cena própria depois, regras técnicas (sem derreter, sem corte, casca rígida, preview sem bloquear nível) e conferências; linha adicionada ao catálogo do `AGENTS.md` e em "Pixel art 2D (persistente)". `docs/README.md` e `previews/README.md` atualizados.
- **Verificações (executadas)**: regeneração das 980 folhas e `auditar.py`: 0 fora de 16-24 quadros, 0 alfa parcial, no máximo 69 cores, 0 tempo uniforme, 0 pé mexendo no parado, 0 salto de loop, **0 pixel na borda da moldura**; Chromium headless em 1280 px sem erros de console: botão "Subir de nível" percorreu ovo → nível 1 → 5 → 10 → 20 → 30 → 40 (Lenda) e o rótulo final foi "Nível máximo: Lenda"; desmaio do Mushroom Elder conferido quadro a quadro, sem entortar.
- **Ressalvas**: a imagem de 3 quadros enviada (filhote azul na casca) foi lida como o caso dos filhotes que nascem na casca; se o corte visto era outro, precisa de nova captura. Não validado em 390 px nem na placa física; o deck não foi alterado; as 980 folhas PNG continuam fora do repositório (regenerar com `gerar.py`, precisa de numpy e Pillow).
- **Arquivos**:
  - `tools/pets/monster_tamer_anim/` (`anim.py`, `gerar.py`, `coreografias.py`, `ovos.py`, `auditar.py`, `pranchas.py`, `roteiros.md`)
  - `previews/monster-tamer/monster-tamer-preview.html`, `previews/README.md`
  - `previews-pixel-arts/monster-tamer-arts/` (127 arquivos regenerados)
  - `docs/pets/roteiros-monster-tamer/` (13 arquivos), `docs/README.md`
  - `skills/tokibi-pet-roteiros-cenas/SKILL.md`, `AGENTS.md`

### Monster Tamer 192 v4: animações, ovos e cena refeitos pela governança de pixel art 2D (proposta)
- **Pedido do Bryan**: ler as skills `pixel-art-*` (em especial `pixel-art-2d-governance`), auditar as animações, ovos e cenas do Monster Tamer contra elas e refazer o que estivesse fora.
- **Auditoria**: v2/v3 usavam escala fracionária e rotação, poucos quadros e tempos uniformes; não cumpriam a governança. Tudo foi refeito.
- **Motor** (`anim.py`, `coreografias.py`): deformações só em pixels inteiros (achatar/esticar removendo ou duplicando linhas, estreitar, inclinar com pés fixos, onda, levantar pé, deitar com rotação exata de 90°); alpha só 0/255; brilho em anéis opacos tracejados; partículas em simulador determinístico com ciclo fechado. 7 animações por criatura com 16 a 24 quadros, tempos desiguais e 4 atos (A1 0-24 %, A2 25-54 %, A3 55-79 %, A4 80-99 % voltando ao quadro 0); ataque com antecipação, golpe, impacto e retorno; derrota com tombo e quique.
- **Ovos** (`ovos.py`): 6 estados (parado, balanço, rachaduras 1 a 3 com 16 quadros; eclosão com 24) com fragmentos que caem e ficam no chão, pilar de luz e ondas de choque.
- **Cena** (`cena.py`): ruínas ao luar com 24 quadros a 125 ms e 3 céus (luar, entardecer, alvorada); quadro 24 igual ao 0; chama do capuz acompanha o nível.
- **Prévia v4**: cena animada, barra de atos e quadro atual, estágios Ovo, Faísca, Chaminha, Brasa, Fogueira, Fogo-fátuo e Lenda.
- **Roteiros e pranchas**: `roteiros.md` (4 atos de criaturas, ovos e cena); `previews-pixel-arts/monster-tamer-arts/` com tiras `.png` e `.gif` reais (7 criaturas amostra, ovos 001 e 007, cena) e `auditoria.md`; `auditar.py` e `pranchas.py` novos.
- **Verificações (executadas)**: `auditar.py` em 980 folhas: 0 fora de 16-24 quadros, 0 com alpha parcial, no máximo 69 cores por folha, 0 com tempo uniforme, 0 com pé se mexendo no parado, 0 saltos de ciclo; cena: quadro 24 igual ao 0 nos 3 céus; Chromium headless em 1280 px sem erros de console, com cena, ataque e eclosão exercitados.
- **Ressalvas**: arte do pack gerada por IA (cerca de 252 cores por sprite; reduzida a 32 no pipeline); a classe de locomoção de cada criatura foi estimada pelo nome; raios de rachadura 2/3 e eclosão ficam parecidos com um sol uniforme; onda do deslizar e achatamento do pintinho são sutis; não houve passada formal do `pixel-art-review`; não validado em 390 px nem na placa física; o deck não foi alterado.
- **Obsoletos**: `tools/pets/monster_tamer_anim/eggs2.py` e `tools/pets/gerar_ovos_monster_tamer.py` viraram stubs e podem ser apagados. As 980 folhas PNG não ficam no repositório; regenerar com `gerar.py` (precisa de numpy e Pillow).
- **Arquivos**:
  - `tools/pets/monster_tamer_anim/` (`anim.py`, `gerar.py`, `coreografias.py`, `ovos.py`, `cena.py`, `pares.json`, `auditar.py`, `pranchas.py`, `roteiros.md`; `eggs2.py` e `gerar_ovos_monster_tamer.py` como stubs)
  - `previews/monster-tamer/monster-tamer-preview.html`, `previews/README.md`
  - `previews-pixel-arts/monster-tamer-arts/` (127 arquivos)

### Persistência das skills de pixel art 2D no AGENTS.md
- **Pedido do Bryan**: as novas skills `pixel-art-*` (fundamentos de animação e cenas, com `pixel-art-2d-governance` e suas referências) são de extrema importância e devem ser seguidas sempre que o trabalho tratar de pixel art.
- **`AGENTS.md`**: catálogo de skills ganhou `pixel-art-studio` (porta de entrada), `pixel-art-2d-governance` e uma linha agrupando as etapas (`pixel-art-brief`, `concept`, `new`, `palette`, `draw`, `shade`, `rig`, `animate`, `tileset`, `review`, `fix`, `export`); nova seção "Pixel art 2D (persistente)" com o fluxo obrigatório: ler as skills e guias de `references/rules/`, roteiro em 4 atos antes de gerar quadros, pranchas `.png` e `.gif` em `previews-pixel-arts/<projeto>-arts/`, passagem pelo `pixel-art-review` e registro neste diário; vale também para geradores em código (`tools/pets/`).
- **Pendência registrada**: os pets e cenas do Monster Tamer 192 (v2/v3) foram feitos antes dessas skills e não estavam conformes; refeitos na entrada v4 acima.
- **Checks**: apenas conferência do trecho alterado do `AGENTS.md` após a edição; nenhum código ou asset alterado.

### Monster Tamer 192 v3: locomoção por tipo de corpo e marcos de aura (proposta)
- **Pedido do Bryan**: faltavam os níveis Fogueira, Fogo-fátuo e Lenda (como no preview v4 do deck) e os pets não podem "flutuar" como a Brasinha do deck.
- **Locomoção**: as 98 criaturas foram classificadas em 7 tipos (`LOCO` em `anim.py`): andar, pisada pesada, rebolado, salto baixo, deslizar, pairar (fantasmas/espíritos) e voar. Parado, andar, atacar e vitória mudam conforme o tipo; só pairar/voar saem do chão (altura fixa, sombra separada). Quem anda tem balanço, leve sobe e desce e poeira nos passos; a velocidade no palco também varia.
- **Marcos de poder**: Fogueira (20) contorno e brasas amarelos, Fogo-fátuo (30) azuis, Lenda (40) dourado com halo, raios e estrelas, feitos em código na prévia (não geram folhas novas). A tira de estágios mostra todos os níveis com tamanho crescente (Chaminha maior) em vez de silhuetas; agentes no modo A também recebem a aura.
- **Gerador**: `anim.py` e `gerar.py` atualizados; o manifesto agora traz `loco` por criatura. Regenerar com `python tools/pets/monster_tamer_anim/gerar.py`.
- **Verificações**: Chromium headless em 1280 px, sem erros de console; níveis 22, 33 e 44, andar e aba de agentes exercitados. Não validado em 390 px nem na placa.
- **Arquivos**:
  - `previews/monster-tamer/monster-tamer-preview.html`
  - `tools/pets/monster_tamer_anim/anim.py`
  - `tools/pets/monster_tamer_anim/gerar.py`

### Monster Tamer 192 v2: animações quadro a quadro, ovos novos e cena das ruínas (proposta)
- **Motivo**: o Bryan achou a v1 feia (só balançava por CSS, sem cena) e os ovos fracos; pediu o modelo do `assets/pets/evolving-creatures/sprites`.
- **Animações**: as 98 criaturas ganharam as 7 animações do Evolving Creatures (parado, andar, atacar, especial, dano, desmaiar, vitória), mesmas contagens e tempos por quadro, folhas horizontais de 112×96 com pés em y=88. Geradas por código (amassa/estica, pulo, flash branco, poeira, golpe em arco, halo, partículas na cor do elemento) a partir dos sprites estáticos, sem mexer neles.
- **Ovos novos**: um por par, 42×54, casca iluminada com 5 tons, textura por elemento (18 padrões), paleta da criatura, faixa de ouro com runas e gema esmeralda. Animações: parado, balançar, rachar 1/2/3 e chocar (estilhaços, clarão, luz).
- **Prévia v2**: `previews/monster-tamer/monster-tamer-preview.html` (arquivo único, ~7 MB): catálogo animado (toque na criatura ou no ovo), palco com a cena das ruínas ao luar do deck (luar, entardecer, alvorada), botões das 7 animações, nível 0 a 45 com aura, sequência do ovo chocando e da evolução 9→10, e agentes com 3 opções de evolução.
- **Gerador**: `tools/pets/monster_tamer_anim/` (`gerar.py`, `anim.py`, `eggs2.py`); `python tools/pets/monster_tamer_anim/gerar.py` recria `assets/pets/monster-tamer-anim/` (686 folhas + `monster_tamer_anim.json`) e `assets/pets/tokibi-ovos/` (294 folhas). Saída determinística, PNG de 128 cores (~5 MB). As folhas ainda NÃO foram gravadas no repositório.
- **Obsoleto**: `assets/pets/monster-tamer-ovos/` e `tools/pets/gerar_ovos_monster_tamer.py` (ovos da v1, rejeitados); podem ser removidos.
- **Não alterado**: o deck, firmware e app. Pendente: escolher o pet inicial padrão e como os agentes evoluem; depois aplicar no deck (folhas 112×96, escala 3 nas criaturas e 2 no ovo).
- **Verificações**: Chromium headless em 1280 px, sem erros de console; chocar, evoluir, 7 animações e abas exercitados. Não validado em 390 px nesta rodada nem na placa física.
- **Arquivos**:
  - `previews/monster-tamer/monster-tamer-preview.html`
  - `previews/README.md`
  - `tools/pets/monster_tamer_anim/gerar.py`
  - `tools/pets/monster_tamer_anim/anim.py`
  - `tools/pets/monster_tamer_anim/eggs2.py`

### Preview do Monster Tamer 192: catálogo, ovos e Caminho da Chama (proposta)
- **Prévia criada**: [`previews/monster-tamer/monster-tamer-preview.html`](previews/monster-tamer/monster-tamer-preview.html) com os 49 pares escolhidos (evolução 1 | evolução 2), filtro por 18 categorias, Caminho da Chama por criatura (ovo no nível 0, evolução 1 nos níveis 1 a 9, evolução 2 a partir do 10, aura amarela/azul/dourada nos níveis 20/30/40) e aba de agentes com três opções de evolução (A cresce, B fixo na evolução 1, C fixo na evolução 2).
- **Ovos**: um por par, com a paleta da criatura e a gema esmeralda do Tokibi, mais variante rachada. Gerados por `tools/pets/gerar_ovos_monster_tamer.py` (PNG 64×64 em `assets/pets/monster-tamer-ovos/`).
- **Decisões do Bryan**: o usuário escolhe o pet inicial e ele sempre nasce no nível 0; para os agentes ainda está em aberto se evoluem ou ficam fixos.
- **Licença/uso**: pack com uso comercial permitido e sem redistribuição dos arquivos; autor declara arte feita com IA generativa (sem plano de publicação na Steam). Prévia está em `previews/` (ignorada pelo git).
- **Não alterado**: o deck (`esp32-agents-deck-preview.html`), firmware e app. Pendente: escolher o pet inicial padrão e o elenco dos agentes, depois aplicar no deck.
- **Verificações**: Chromium headless em 1280 e 390 px, sem erros de console e sem rolagem horizontal; fluxos de chocar, evoluir e trocar criatura do agente exercitados. Não validado na placa física.
- **Arquivos**:
  - `previews/monster-tamer/monster-tamer-preview.html`
  - `previews/README.md`
  - `assets/pets/monster-tamer-ovos/*.png`
  - `tools/pets/gerar_ovos_monster_tamer.py`

### Agentes do ESP32 Deck com as criaturas do Evolving Creatures (v8)

- `previews/esp32-agents-deck/esp32-agents-deck-preview.html`: a Brasinha desenhada em código deu lugar às 15 criaturas da amostra grátis (MEKAI GAMES) em todas as telas: canoas, cartões, painéis, Evolução e Poses e criaturas.
- Espécie fixa por pasta do projeto (5 linhas), fase pelo nível (1–9, 10–19, 20+ com aura), ovo no nível 0 e gelo ao hibernar. Os chapéus por projeto deixaram de existir.
- Versão anterior preservada em `esp32-agents-deck-preview-v7.html`. Nenhum código do app ou firmware alterado.
- Conferido em Chromium: abas sem erros de console e 390 px sem rolagem horizontal; não validado na placa.
- Pendente: compra do pack completo (para mais espécies) e identidade do conceito nas telas de agentes.

### Pet integrado à prévia do ESP32 Deck (v7)

- `previews/esp32-agents-deck/esp32-agents-deck-preview.html`: na ES3C35P a segunda tela da placa passou a ser o pet (botão Enseada volta aos agentes); nova aba Companions > Cuidar do pet; escolha de capa (Obsidiana, Marfim, Errante). Os outros formatos mantêm a tela simples.
- Pet ligado aos agentes (simulado): trabalho vira experiência, concluir rende moedas, pedido pendente aparece na tela do pet e abre o agente.
- Corrigida a fórmula de nível da prévia para a regra do companion (50.000 × 1,25^(L−1)).
- Versão anterior preservada em `esp32-agents-deck-preview-v6.html`. Nenhum código do app ou firmware alterado.
- Conferido em Chromium: 12 abas sem erros de console, aprovação por toque segurado, 390 px sem rolagem horizontal; não validado na placa.
- Pendente: decidir se os mascotes das canoas e as abas Evolução / Poses e chapéus passam a usar a arte do pet; levar a identidade do conceito às telas de agentes.

### Prévia do pet na identidade Tokibi e nova cena de evolução

- `previews/esp32-agents-deck/pet-deck-preview.html`: tela no conceito de capas enviado pelo usuário (obsidiana, molduras douradas, esmeralda, ruínas ao luar, notch TOKIBI) e seletor das três capas (Brasão de Obsidiana, Relíquia Marfim, Companheira Errante).
- Companheira de capuz com chama esmeralda na cena: sprite recortado da imagem de conceito, provisório até haver arte definitiva.
- Evolução em cinemática (círculo rúnico, pilar de luz, metamorfose, clarão, revelação com as 7 gemas), com opção de pular; versão própria para o ovo chocando.
- Versão anterior preservada em `pet-deck-preview-v2.html`. Dados sintéticos; nenhum código do app ou firmware alterado.
- Conferido em Chromium (1000 e 390 px): sem erros de console; não validado na placa (fontes serifadas, transparências e partículas precisarão ser adaptadas no firmware).

### Prévia do pet refeita: cenário, toque na tela e evolução

- `previews/esp32-agents-deck/pet-deck-preview.html`: cenário em pixel art (dia, entardecer e noite) com fogueira, pet maior, botões de toque dentro da tela 480×320 e bandeja com 6 frutas.
- Minijogo de vagalumes, sono, painel de evolução (ovo até lenda, mesma fórmula de nível e fases do companion atual) e reações aos estados das IAs.
- Propostas ainda não aprovadas: moedas, alegria, energia, preço das frutas e minijogo. Faísca e Chaminha usam o mesmo sprite em escalas diferentes; Fogueira, Fogo-fátuo e Lenda também, com auras em código. Comer e dormir são efeitos em código.
- Dados sintéticos; nenhum código do app ou firmware alterado.
- Conferido em Chromium (1000 e 390 px): sem erros de console; não validado na placa.

### Prévia do pet no estilo Tamagotchi com os assets baixados

- Assets organizados em `assets/` (script `tools/organizar_assets.ps1` executado pelo usuário).
- Criada `previews/esp32-agents-deck/pet-deck-preview.html`: Ember Puff animado em 3 fases, alimentar com frutas, brincar, dormir e moedas por tokens (regras propostas, dados sintéticos). Nenhum código do app ou firmware alterado.
- Conferido em Chromium (1000 e 390 px): sem erros de console; não validado na placa.

### Script para organizar os assets do pet e das frutas

- Criado `tools/organizar_assets.ps1`: separa Creature & Pet Collection, Evolving Creatures e frutas em `assets/`, renomeia os tiles pelo nome da fruta e não sobrescreve arquivos. Ainda não executado.


## 2026-12-08

### Pastas para os assets do pet (Creature & Pet Collection)

- Criada `assets/pets/creature-pet-collection/` com `original/`, `sprites-48px/` e `licenca/` para receber o pacote de terceiros. Nenhum asset incluído ainda; nenhum código alterado.

### Curupira: fases jovens, mais movimento e tools dos Guardiões no repositório
- Copiadas para `tools/` as ferramentas dos Guardiões do `tokibi-dock-ai` (origem só lida). `build_pixel_font.py` passou a usar caminho relativo. Ver `tools/README.md`.
- Criado `tools/curupira_vivo.py`: ovo, Faísca e Chaminha na estética do v9 e animações v10 do adulto (vigília, andar, comemorar) por rig 2D.
- Artes em `previews-pixel-arts/` (v9 do Curupira e saídas v10); pasta adicionada ao `.gitignore`. O histórico completo de artes ainda não foi copiado (comando em `tools/README.md`).
- Mapa dos companions e `docs/companions-guardioes.md` atualizados com as fases e animações novas.
- Pendente: aprovação do desenho; chamar e erro; movimento em trabalho, sentado e dormindo; animação das fases jovens.
- Nenhum código do app ou do firmware foi alterado.
- **Arquivos principais**: `tools/`, `.gitignore`, `docs/companions-guardioes.md`, `previews/README.md`, `previews/esp32-agents-deck/companions-mapa.html`.
- **Checks executados após a última edição**: em sessão na nuvem, `curupira_vivo.py` gerou todas as saídas; módulos principais das tools importados sem erro; mapa em Chromium (`1220 px` e `390 px`) sem erros de console. Não executado no Windows nem validado na placa.

### Mapeamento dos companions e proposta dos Guardiões do Brasil
- Criado `docs/companions-guardioes.md`: camadas do companion, evolução, corações, 15 ações com a cobertura do Curupira, identidade por projeto, memória na placa, elenco, plano e decisões em aberto.
- Criado `previews/esp32-agents-deck/companions-mapa.html` com simulador de evolução e artes próprias do `tokibi-dock-ai` (somente leitura naquele repositório).
- **Divergências encontradas na prévia do deck (não corrigidas)**: fórmula de nível diferente da referência (372.530 tokens mostra 8 em vez de 10); hibernação imediata sem estado fraco; sem as poses `delegate`, `start` e `exit`.
- Nenhum código do app ou do firmware foi alterado.
- **Arquivos principais**: `docs/companions-guardioes.md`, `docs/README.md`, `previews/README.md`, `previews/esp32-agents-deck/companions-mapa.html`.
- **Checks executados após a última edição**: Playwright/Chromium em sessão na nuvem: simulador, troca de pasta, sem erros de console e sem rolagem horizontal em `1220 px` e `390 px`; limiares de nível conferidos por cálculo.

### Preview da aba `ESP32 Deck` no padrão visual do Tokibi (Enseada das Brasas)
- `previews/esp32-agents-deck/esp32-agents-deck-preview.html` (v5): menu reorganizado em 4 áreas e 11 telas numa ilha estilo Notch, ícones SVG próprios e colunas alinhadas.
- Acrescentado a partir das imagens de referência: sessões anteriores com busca e retomada, sessão perdida, evolução animada com contador de tokens, detalhe de agente com XP e subagentes, perguntas em etapas, formato retrato, tela redonda com arco de contexto, indicador de página com pedido, minhas placas, varredura Bluetooth com permissão e código, Wi-Fi por placa, atualizações de app e firmware, cena noturna.
- v6: tela `Ajustes` refeita em grupos (Na placa, Proteção do computador, Cenário dos agentes) com prévia da placa ao vivo e restaurar padrões; novas opções propostas: tempo para escurecer, limite de CPU e cenário dia/noite em cartões. Aba `Windows` no mesmo padrão de linhas; com a aprovação desligada, a placa só avisa.
- Funções da v4 conferidas contra o código e mantidas. Versões anteriores preservadas (`-v1` a `-v5`).
- Pendente de decisão futura: cenário próprio para os agentes. Protótipo com dados sintéticos; nenhum código do app ou do firmware foi alterado.
- **Achado anterior em leitura de código (sem teste na placa)**: o padrão `esp32_frame_format = "rgb565_full"` é descartado como legado por `dock_receiver.cpp`; apenas `state_json` atualiza a tela.
- **Arquivos principais**: `previews/esp32-agents-deck/`, `previews/README.md` (`previews/*` está no `.gitignore`).
- **Checks executados após a última edição**: Playwright/Chromium em sessão na nuvem: navegação, teclado, fila, arrastar, gestos da placa, assistente, pareamento, atualizações e ajustes em `1280 px`; sem rolagem horizontal em `390 px` e `900 px`; sem erros de console.

### Inclusão dos firmwares ESP32-S3 (`tokibi-gadgets-es3c35p`) e ESP32-C3 (`tokibi-c3-keychain`)
- **Firmware ESP32-S3 3,5" (`firmware/tokibi-gadgets-es3c35p/`)**:
  - Projeto ESP-IDF (`esp32s3`) com suporte a atualização parcial/quadro inteiro (`TOKIBI_FULL_FRAME`), animação de boot (`boot_scene.cpp` + `tokibi_boot.tkb`), tela e receptor do Hub (`hub_screen.cpp`, `dock_receiver.cpp`, `hub_scene.rgb565`, `hub_idle.idx4`) e rotinas gráficas (`graphics.cpp`).
- **Firmware ESP32-C3 Super Mini (`firmware/tokibi-c3-keychain/`)**:
  - Projeto PlatformIO/Arduino (`tokibi_c3_keychain.ino` e `platformio.ini`) operando em modo bancada via USB CDC (`115200` baud) para integração Web Serial e LEDs de status com pinos SPI reservados para tela ST7789.
- **Higiene do repositório (`.gitignore`)**:
  - Ignorados os diretórios locais externos `/firmware/esp-idf-v5.4.5/` e `/firmware/3.5inch ESP32-S3 Display/`.
- **Arquivos principais**:
  - `.gitignore`
  - `firmware/tokibi-gadgets-es3c35p/` (`CMakeLists.txt`, `README.md`, `dependencies.lock`, `sdkconfig.defaults`, `main/*`)
  - `firmware/tokibi-c3-keychain/` (`platformio.ini`, `tokibi_c3_keychain.ino`)

### Pente-fino de performance, economia em repouso e observabilidade leve
- **Skill de performance e observabilidade**:
  - Criada [`skills/tokibi-performance-observability/SKILL.md`](skills/tokibi-performance-observability/SKILL.md) com diretrizes de orçamento de RAM/CPU/WebView2, pausa real fora da tela, workers sob demanda (`Condvar` e back-off), higiene de IPC/DOM e observabilidade lock-free, registrada no catálogo de [`AGENTS.md`](AGENTS.md).
- **Observabilidade lock-free e snapshot sob demanda (`performance_observability.rs`)**:
  - Adicionado módulo `performance_observability` com contadores atômicos sem bloqueio (`SMTC_POLLS_EXECUTED`, `SMTC_IDLE_SKIPS`, `WAVE_SAMPLES_EXECUTED`, `WAVE_IDLE_PARKS`, `TELEMETRY_SAMPLES_EXECUTED`, `TELEMETRY_IDLE_RUNS`, `TARGETED_IPC_EMITS`) e comando Tauri `runtime_performance_snapshot` restrito à janela `main` via capability `allow-performance-observability`.
  - Consulta sob demanda via `CreateToolhelp32Snapshot` e `GetProcessMemoryInfo` apenas nos descendentes do PID atual (`main_working_set_mb`, `wallpaper_hosts_working_set_mb`, `webview_children_working_set_mb`, `total_tree_working_set_mb`), sem threads extras e sem expor caminhos, argumentos ou títulos.
- **Redução de loops ativos e caches ociosos no backend Rust**:
  - `media_wave.rs`: loop de amostragem WASAPI convertido de polling contínuo de `240 ms` em `RwLock` para bloqueio em `Mutex` + `Condvar` (CPU zero em repouso), liberando os handles COM (`MeterSet`) ao estacionar e acordando por `WaveHandle::set_active`.
  - `media_smtc.rs`: `worker` passou a pular leituras de `select_session`, artwork, `choose_media_source` e Steam quando não há superfície consumindo mídia (`!any_surface`), limpando `artwork` e `icon_cache`, recuando para espera de `4 s` e expondo `MediaHandle::wake()` acionado imediatamente por `top_notch.rs` (`top_notch_preview_active`, `top_notch_set`, `open_agent_surface`) e `taskbar.rs` (`taskbar_set`).
  - `system_telemetry.rs`: `IDLE_POLL_INTERVAL` ampliado de `10 s` para `30 s` quando o Hub não está em streaming ativo, registrando contadores `record_telemetry_sample` e `record_telemetry_idle_run`.
  - `top_notch.rs` e `tauri.conf.json`: removida a janela estática `tokibi-top-notch` de `app.windows`; `ensure_surface` agora instancia a WebView2 do Top Notch apenas quando `enabled` está ativo ou o atalho do agente abre a superfície (já aplicando `set_ignore_cursor_events(true)` na criação), `top_notch_layout` força nova sincronização de `sync_cursor_area()` após `window.show()` para impedir que a área transparente `1004×800` capture cliques sobre a moldura principal, e `top_notch_set` foi tornado `async` executando `stop_cursor_tracking` via `run_on_main_thread` antes de `surface.hide()` / `surface.close()`.
  - `tauri.bundle.conf.json` e `nsis/hooks.nsh`: adicionado `NSIS_HOOK_PREINSTALL` via `bundle.windows.nsis.installerHooks` para renomear `Tokibi.TaskbarTap.V8.dll` (`.old` + `Delete /REBOOTOK`) antes da extração quando o `explorer.exe` ainda mantiver a DLL travada em memória.
  - `gadgets_media_smtc.rs`: `SMTC_IDLE_POLL` ampliado de `2 s` para `5 s` e `SMTC_ACTIVE_POLL` de `1 s` para `2 s` (mantendo despertar imediato pelos eventos WinRT).
  - `gadgets_hub_engine.rs`: eventos `GADGETS_HUB_STATE_EVENT`, `GADGETS_TELEMETRY_EVENT` e `GADGETS_MEDIA_PLAYBACK_STATE_EVENT` passaram a usar `emit_main_event` (`app.emit_to("main", ...)`), evitando acordar e desserializar snapshots nas WebViews auxiliares (`tokibi-top-notch` e `tokibi-taskbar`).
- **Higiene de timers e mutações DOM no frontend**:
  - `main.ts`: `syncWindowsTaskbarPreferences` espaçado de `1,5 s` para `3 s`, condicionado a `document.visibilityState === "visible"` e à aba `taskbar` ativa (ou barra do Tokibi ligada), com disparo imediato ao abrir a aba/voltar à visibilidade e guarda `setTextIfChanged`.
  - `wallpaper-controls.ts`: `refreshMonitors` passou a só chamar `render()` quando `monitors`, `available` ou estado de erro mudam, e a checagem periódica visível foi espaçada de `4 s` para `10 s`.
  - `notch-settings.ts`: `syncClock` só executa quando `#view-notch` está visível e a janela em primeiro plano, sincronizando imediatamente ao abrir a aba/voltar à visibilidade.
  - `taskbar-window.ts`: `updateTime` passou a evitar mutações DOM quando relógio, contagem regressiva e rótulo do botão não mudam e roda a `1 s` com o timer pausado (`deadline === 0`), e o reconciliador `refreshGeometry` passou de `400 ms` para `1,5 s`.
- **Arquivos principais**:
  - `AGENTS.md`, `skills/tokibi-performance-observability/SKILL.md`
  - `apps/windows/src-tauri/tauri.conf.json`, `apps/windows/src-tauri/tauri.bundle.conf.json`, `apps/windows/src-tauri/nsis/hooks.nsh`
  - `apps/windows/src-tauri/src/performance_observability.rs`, `apps/windows/src-tauri/src/lib.rs`, `apps/windows/src-tauri/src/wallpaper.rs`
  - `apps/windows/src-tauri/permissions/desktop.toml`, `apps/windows/src-tauri/capabilities/main-window.json`
  - `apps/windows/src-tauri/src/media_wave.rs`, `apps/windows/src-tauri/src/media_smtc.rs`, `apps/windows/src-tauri/src/top_notch.rs`, `apps/windows/src-tauri/src/taskbar.rs`
  - `apps/windows/src-tauri/src/platform/windows/system_telemetry.rs`, `apps/windows/src-tauri/src/platform/windows/gadgets_media_smtc.rs`, `apps/windows/src-tauri/src/gadgets_hub_engine.rs`
  - `apps/windows/frontend/src/main.ts`, `apps/windows/frontend/src/wallpaper-controls.ts`, `apps/windows/frontend/src/notch-settings.ts`, `apps/windows/frontend/src/taskbar-window.ts`
- **Checks executados após a última edição de código**:
  - `npm --prefix apps/windows run build` (`tsc --noEmit && vite build`) → exit `0` (`503` módulos transformados).
  - `cargo check --offline --manifest-path apps/windows/src-tauri/Cargo.toml` → exit `0`.
  - `cargo test --offline --manifest-path apps/windows/src-tauri/Cargo.toml performance_observability::tests -- --nocapture` (executado antes da mudança em `top_notch.rs`/`tauri.conf.json`) → compilação em perfil `test` concluída (`Finished 'test' profile`), mas a execução do binário `tokibi_desktop_lib` falhou ao iniciar no Windows com `0xc0000139` (`STATUS_ENTRYPOINT_NOT_FOUND`).
  - `git diff --check` → exit `0`.

### Enseada do Sonho — Peixes e fauna abaixo da canoa do pescador
- **Correção da ordem de camadas (`lagoon-motion.js`)**:
  - Movida a criação do canvas WebGL da fauna (`createLagoonFauna`, `.lagoon-fauna`) para antes da inserção de `layer` (`.lagoon-motion`) em `surface`, evitando que peixes, tartarugas e arraia fossem desenhados por cima da canoa do pescador adormecido, do veleiro e do bote.
  - Ajustado o fallback SVG dentro de `layer` de `layer.append(waterLight, boat, school)` para `layer.append(waterLight, school, boat)`, mantendo a fauna também atrás dos barcos quando WebGL não estiver disponível.
- **Arquivo principal**:
  - `apps/windows/frontend/src/lagoon-motion.js`
- **Checks executados após a última edição**:
  - `node --check apps/windows/frontend/src/lagoon-motion.js` → exit `0`.
  - `npm --prefix apps/windows run build` (`tsc --noEmit && vite build`) → exit `0` (`503` módulos transformados).
  - `powershell -NoProfile -File apps/windows/scripts/publish-wallpaper-host.ps1 -Force` → exit `0` (`publish/win-x64/` atualizado com `lagoon-motion.js`).
  - `dotnet build apps/windows/platform/windows/TokibiWallpaperHost/TokibiWallpaperHost.csproj --configuration Debug --no-restore -p:NuGetAudit=false` → não concluiu a cópia para `bin/Debug/` (`MSB3026`/`MSB3021`: `TokibiWallpaperHost.exe` estava em uso pelos PIDs `9848` e `21616` da sessão `tauri:dev`).
  - `git diff --check` → exit `0`.

### Estabilização do wallpaper ativo na área de trabalho (`TokibiWallpaperHost`)
- **Correção de piscadas e redesenhos em `DesktopLayer` e `WallpaperWindow`**:
  - `DesktopLayer.Maintain` passou a verificar individualmente estilos, opacidade `LWA_ALPHA`, limites físicos do monitor e ordem Z, usando `SWP_NOACTIVATE | SWP_NOREDRAW` (com `SWP_NOMOVE | SWP_NOSIZE` / `SWP_NOZORDER` quando aplicável) em vez de aplicar `SWP_FRAMECHANGED | SWP_SHOWWINDOW` e `RedrawWindow` com `RDW_UPDATENOW` em todo reparo; `ForceLayeredRefresh` passou a usar `RDW_INVALIDATE | RDW_ALLCHILDREN` somente quando visibilidade, camada `WS_EX_LAYERED` ou geometria sofreram perda real.
  - `WallpaperWindow` deixou de chamar `browser.Invalidate(true)` + segunda recomposição duplicada após `Maintain`, preservou `lastPlaybackReport` e o cache `lastDesktopLayout` quando os ícones já haviam sido capturados durante re-vínculo, e definiu fundo escuro `#080b0e` (`SurfaceBackdrop`) em `BackColor` e `browser.DefaultBackgroundColor` para evitar flashes claros/cinza do WinForms/WebView2.
- **Preservação do layout de ícones em falhas transitórias do Explorer (`DesktopIconLayout`)**:
  - `DesktopIconLayout.Capture` passou a retornar `null` quando `SysListView32` ou `IAccessible` falharem (`COMException` / falha de enumeração / nenhuma leitura resolvida com itens presentes), mantendo `PublishDesktopLayout` com a última captura válida em vez de limpar e redesenhar os grupos na tela. Adicionado desempate por `Id` na ordenação dos ícones.
- **Cobertura e pausa automática (`DesktopCoverage` e `wallpaper.html`)**:
  - `DesktopCoverage.IsCovered` passou a ignorar janelas ocultas (`!IsWindowVisible`) ou mascaradas pelo DWM (`DWMWA_CLOAKED`), usando buffer local por chamada.
  - `wallpaper.html` deixou de reconstruir `#desktop-layout` e `#desktop-labels` (`renderDesktopLayout()`) apenas por alternância de pausa/retomada quando tema, folga e títulos não mudaram, e `WallpaperWindow.RefreshPlayback` passou a retomar `desktopLayoutTimer` com atraso inicial de `250 ms`.
- **Arquivos principais**:
  - `apps/windows/platform/windows/TokibiWallpaperHost/DesktopLayer.cs`
  - `apps/windows/platform/windows/TokibiWallpaperHost/DesktopCoverage.cs`
  - `apps/windows/platform/windows/TokibiWallpaperHost/DesktopIconLayout.cs`
  - `apps/windows/platform/windows/TokibiWallpaperHost/WallpaperWindow.cs`
  - `apps/windows/platform/windows/TokibiWallpaperHost/wallpaper.html`
- **Checks executados após a última edição de código**:
  - `dotnet build apps/windows/platform/windows/TokibiWallpaperHost/TokibiWallpaperHost.csproj --configuration Debug --no-restore -p:NuGetAudit=false` → exit `0` (`0 Aviso(s)`, `0 Erro(s)`).
  - `npm --prefix apps/windows run host:publish` → exit `0` (`TokibiWallpaperHost.exe` publicado em `publish/win-x64/`).
  - `npm --prefix apps/windows run check` → exit `0` (`tsc --noEmit`).
  - Validação de sintaxe JS inline em `wallpaper.html` (`WALLPAPER_HTML_JS_OK`) → exit `0`.
  - `git diff --check` → exit `0`.

## 2026-12-07

### Marco base no Git
- Commit `e0de8a9` (`feat(windows): integre Gadgets Hub, Android companion, Windows-Use e mídia unificada`), sucedendo `55f82ee` (`2026-12-06`).

### Pareamento USB Android e Companion `0.1.6`
- **Fluxo USB guiado em 1 clique**: checklist em 4 etapas no Gadgets Hub (Driver ADB no PC, Cabo USB & Depuração USB, App Tokibi Companion e Túnel USB local), instalação do `platform-tools` via `winget.exe`, auto-detecção USB e sincronização via `sync_gadgets_adb_device` com fallback automático para conflito de assinatura (`install_apk_with_signature_fallback`).
- **Correção de autenticação em loopback (`127.0.0.1`)**: `webhook_server.rs`, `MainActivity.kt` e `apps/mobile/src/main.ts` alinhados para não enviar nem exigir Bearer token obsoleto em conexões locais via túnel USB ADB.
- **Build Companion `0.1.7`**: bundle mobile regenerado (`apps/mobile/src/main.ts` -> `apps/android/app/src/main/assets/mobile/mobile.js` e `apps/windows/src-tauri/generated-mobile/mobile.js`) espelhando na íntegra os cards `steam-library` e `steam-playing` (banner destaque `● JOGANDO AGORA` com capa blur e `GPU/CPU`, miniaturas de capa em todas as linhas, tamanho em disco e preenchimento `flex:1`), `MAX_API_RESPONSE_BYTES` ampliado para `1_048_576` (`1 MiB`) em `MainActivity.kt` para evitar truncamento de JSON com múltiplas capas em base64, versão atualizada em `apps/android/app/build.gradle.kts` (`versionCode = 14`, `0.1.7`), `.apk` recompilado via Gradle, copiado para `apps/windows/src-tauri/resources/tokibi-companion.apk` (`1.165.838` bytes) e atualizado via `adb install -r` no dispositivo conectado (`ZF523PFLP8`).
- **Arquivos principais**:
  - `apps/windows/src-tauri/src/platform/windows/device_bridges.rs`
  - `apps/windows/src-tauri/src/platform/windows/webhook_server.rs`
  - `apps/windows/src-tauri/src/gadgets_hub_engine.rs`
  - `apps/windows/src-tauri/src/wallpaper.rs`
  - `apps/windows/src-tauri/permissions/desktop.toml`
  - `apps/windows/frontend/src/services/gadgets-hub.ts`
  - `apps/android/app/build.gradle.kts`
  - `apps/android/app/src/main/java/com/tokibi/companion/MainActivity.kt`
  - `apps/mobile/src/main.ts`
  - `docs/seguranca/gadgets-hub.md`

### Gadgets Hub — Paleta Notch, organização de telas e correções de UI
- **Paleta padrão Notch**: tokens visuais do Gadgets Hub alinhados ao tema Notch (`--frame: #080809`, `--surface: #111113`, `--surface-raised: #19191c`, `--line: #2c2b2e`, `--text: #f1ede6`, `--muted: #afabb2`, `--accent: #e2bd83`) em `gadgets-hub-module.css`.
- **Reorganização estrutural e janela**: janela mínima ajustada para `1280×1020` em `tauri.conf.json`; melhoria da distribuição em duas colunas em `Geral › Dispositivos` (cards `Android via Cabo USB`, `Bridge ESP32-S3`, subcard colapsável `Opções avançadas` e `Dispositivos Registrados & Permissões`), além de atualização in-place sem perda de foco durante eventos de telemetria/clima.
- **Correções de layout, sliders e renomeação de página**: corrigido colapso vertical das linhas de adaptadores em `Ping & Rede` (layout flex vertical com altura mínima), sincronização exata de `--range-fill` nos controles deslizantes (`syncRangeFill` / `syncAllRangeFills` e evento delegado de `input`) e corrigida a edição de nome da página (`#gh-inp-page-name` em `gadgets-hub-module.ts`: atualização em tempo real no evento `input`, commit com `Enter`, `Escape` para restaurar e eliminação do `renderModule()` síncrono no `change` que destruía o botão `Salvar` antes do clique, com flush automático em `persistCurrentConfig`).
- **Arquivos principais**:
  - `apps/windows/frontend/src/components/gadgets-hub-module.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-sections.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-live-preview.ts`
  - `apps/windows/frontend/src/styles/gadgets-hub-module.css`
  - `apps/windows/src-tauri/tauri.conf.json`

### Notch-Widget — Transições Motion.dev e fechamento ao clicar fora
- **Transições com Motion.dev**: injeção do runtime local `motion.js` no documento compartilhado (`top-notch-content.ts`) e aplicação de animações suaves (`0.38s`, curva `[0.16, 1, 0.3, 1]`) na abertura, fechamento, redimensionamento e troca de telas em `taskbar-notch.ts`, `notch-settings.ts`, `taskbar-notch-panel.css` e `taskbar-window.css`.
- **Fechamento ao clicar fora sem fechar ao trocar de aba**: implementado monitoramento nativo Win32 via `taskbar_notch_bounds` (`taskbar.rs` / `wallpaper.rs` / `desktop.toml`) somado a listeners locais (`pointerdown`) em `taskbar-notch.ts` e `notch-settings.ts`, removendo o fechamento por `window.blur` na janela pai para evitar encerramento indevido ao clicar em controles/abas do iframe.
- **Arquivos principais**:
  - `apps/windows/frontend/src/top-notch-content.ts`
  - `apps/windows/frontend/src/taskbar-notch.ts`
  - `apps/windows/frontend/src/notch-settings.ts`
  - `apps/windows/frontend/src/styles/taskbar-notch-panel.css`
  - `apps/windows/frontend/src/styles/taskbar-window.css`
  - `apps/windows/src-tauri/src/taskbar.rs`
  - `apps/windows/src-tauri/src/wallpaper.rs`
  - `apps/windows/src-tauri/permissions/desktop.toml`
  - `docs/seguranca/barra-de-tarefas.md`

### Gadgets Hub — Pré-visualização fiel de todos os 132 widgets no Mapa
- **Renderização completa do catálogo (`132/132`)**: adicionados renderizadores fiéis para os `65` tipos restantes que antes caíam em placeholder genérico (`analog`, `worldclock`, `wordclock`, `progress`, `countdown`, `timer`, `stopwatch`, `nextup`, `moon`, `note`, `counter`, `breathe`, `quote`, `label`, `pcswitch`, `photos`/`image`/`camera`, `trackpad`, `docker`, `discord`, `steam*`, `apps`, `obs*`, `dictate`, `command`, `ha`, `feeds`/`hackernews`, `exchange`/`crypto`, `html`, `stack`, `pagebuttons`, `midi-pad`/`osc-pad`, `external-mixer`, `radio`/`playlists`/`media-queue`/`plex-*`, `pc-listen`, `services`, `meeting-*` e cards do Control Deck).
- **Enquadramento inteligente, modos de tela e tamanho mínimo**: painel lateral alargado para `clamp(456px, 37vw, 520px)` com visor `16:9` e barra de alternância **`Enquadrado`** (zoom e centralização calculados pela caixa real do widget), **`Tela 12×6`** (proporção completa com contorno da pegada na grade) e **`ESP32-S3`** (`480×320`), além de alternador **`Padrão` ↔ `Mínimo`** para visualizar layouts compactos e adicioná-los no tamanho escolhido sem reconstruir a tabela da esquerda.
- **Tabela do Mapa reorganizada e distribuída**: tabela `gh-map-table` reestruturada com `table-layout: fixed` e larguras balanceadas (`colgroup`), ícone por tipo (`getWidgetSvgIcon` + cor semântica por onda), descrição e badge de tipo (`.gh-map-type-tag`) travados em linha única (`white-space: nowrap`), colunas `Categoria`, `Grade`, `Onda`, `ESP32-S3` e `Ação` centralizadas em cabeçalho e células (mantendo apenas `Widget` à esquerda), barra de rolagem interna estilizada (`.gh-map-wrap::-webkit-scrollbar` sem setas nativas) e remoção do teto fixo de `780px` (passando a `max(440px, calc(100vh - 266px))` + ampliação responsiva de colunas e prévia lateral até `560px` em monitores `>= 1600px`) para aproveitar toda a altura de telas grandes.
- **Cabeçalho, combo-box e barra de filtros do Mapa**: corrigida cascata de CSS (`.gh-input.gh-select-compact`), substituído o `<select>` nativo cinza do Windows por um combo-box customizado no tema Notch (`.gh-wave-combo` + popover `.gh-wave-combo-menu` com indicador colorido por onda, contador dinâmico por busca, item ativo com checkmark e fechamento ao clicar fora/`Escape`), alinhado lado a lado à busca com lupa (`34px`), adicionado botão `Limpar filtros` (`#gh-btn-map-reset`) e barra inferior de categorias (`.gh-map-cats-bar`).
- **Metadados limpos e estabilização do loop**: removidas crases literais de markdown na linha de `Origem` (`formatCatalogSourceHtml`), eliminada a transição CSS de `transform` em `.gh-map-pv-viewport` + reconstrução redundante via cache `lastMapPreviewHtml` em `rerenderMapPreviewInPlace` (corrigindo o loop de animação de entrada a cada tick de telemetria), além de preenchimento uniforme das linhas nos widgets de lista e correção de texto em PT-BR no card `Hacker News`.
- **Arquivos principais**:
  - `apps/windows/frontend/src/components/gadgets-hub-live-preview.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-sections.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-module.ts`
  - `apps/windows/frontend/src/styles/gadgets-hub-module.css`

### Gadgets Hub — Configurações por Widget (Parte 1: Fundação + Grupo 1 + Mapa interativo)
- **Motor completo de edição de opções (`17` tipos de campo)**: criado `gadgets-widget-options.ts` com renderização e binding em tempo real dentro de `Páginas › Widget selecionado` (suporta `bool`, `text`, `textarea`, `lines`, `number` com `min`/`max`/`step`, `color` com swatches + picker, `select`, `multi`, `shortcut`/`shortcuts`, `pages`, `stack-widgets` com reordenação e inclusão de camadas, `control-target` com detecção ao vivo de apps/áudio/players/monitores, além de `camera`, `ha-items`, `steam-games` e `plex-playlists`), seletor rápido de widgets no modo `Pré-visualização` e botão `Restaurar padrões`.
- **Configurações interativas direto no Mapa de Widgets**: substituídos os chips estáticos do painel lateral (`#gh-map-preview-card`) por controles editáveis em `#gh-map-pv-opts-panel` com rolagem própria (`.gh-map-pv-opts-scroll`), rascunho em `sectionsUi.mapDraftOptions` propagado para `previewOptions` em `renderSingleWidgetPreviewHtml`, botão `Restaurar padrões` (`#gh-btn-map-reset-wopts`) e aplicação automática dessas opções (`initialOptions` em `insertCatalogWidget`) ao clicar em `+ Adicionar` tanto no cartão lateral quanto na tabela do Mapa.
- **Validação segura no Core Rust**: adicionada função `sanitize_widget_options` em `crates/tokibi-core/src/gadgets_hub.rs` (`GADGETS_MAX_WIDGET_OPTIONS = 24`, `GADGETS_MAX_OPTION_VALUE_CHARS = 2_048`, chaves restritas a `[a-zA-Z0-9_-]` e remoção de caracteres de controle) documentada em `docs/seguranca/gadgets-hub.md`.
- **Grupo 1 concluído (`18` widgets: `Tempo` 11, `Clima & Céu` 5, `Layout` 2)**: completadas opções em widgets que estavam vazios (`calendar`, `progress`, `stopwatch`, `wordclock`, `weather`, `sun`, `air`, `moon`), traduzidos rótulos/escolhas no catálogo (`choices`, limites e dicas) e ligadas todas as opções diretamente na pré-visualização ao vivo (`clock`, `analog`, `worldclock`, `calendar`, `forecast`, `timer`, `countdown`, `pomodoro`, `nextup`, `stack`, `pagebuttons`, etc.).
- **Arquivos principais**:
  - `crates/tokibi-core/src/gadgets_hub.rs`
  - `docs/seguranca/gadgets-hub.md`
  - `apps/windows/frontend/src/state/gadgets-hub-catalog.ts`
  - `apps/windows/frontend/src/state/calendar-weather.ts`
  - `apps/windows/frontend/src/components/gadgets-widget-options.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-live-preview.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-sections.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-module.ts`
  - `apps/windows/frontend/src/styles/gadgets-hub-module.css`

### Gadgets Hub — Requisitos, Instalação `winget` e Links Oficiais por Widget
- **Permit-list fechada de `11` pacotes externos**: criada tabela auditada `WIDGET_DEPENDENCY_SPECS` em `crates/tokibi-core/src/gadgets_hub.rs` e contrato `GadgetsWidgetDependencyStatusV1` em `crates/tokibi-contracts/src/gadgets_hub.rs` cobrindo `GitHub CLI (GitHub.cli)`, `Claude Code (Anthropic.ClaudeCode)`, `OpenAI Codex CLI (OpenAI.Codex)`, `Ollama (Ollama.Ollama)`, `Docker Desktop (Docker.DockerDesktop)`, `OBS Studio (OBSProject.OBSStudio)`, `Discord (Discord.Discord)`, `Steam (Valve.Steam)`, `Spotify (Spotify.Spotify)`, `Plex (Plex.Plex)` e `Android Platform Tools (Google.PlatformTools)`.
- **Detecção local, instalação direta via `winget` e abertura segura de URL**: implementada sondagem em disco sem shell (`probe_single_dependency_installed` em `device_bridges.rs`, cobrindo `PATH` local, `WinGet\Links` e diretórios padrão) e comandos nomeados `probe_gadgets_widget_dependencies`, `install_gadgets_widget_dependency` (usando helper compartilhado `run_winget_exact_install` com `--exact --silent`) e `open_gadgets_dependency_url` (`open_validated_external_url` sobre URL estática HTTPS), registrados em `wallpaper.rs` e `permissions/desktop.toml`, além de fallback `WinGet\Links` em `ai_telemetry.rs` para reconhecimento imediato de `gh`/`claude`/`codex`.
- **Avisos e ação direta na interface (`Mapa 132` e `Páginas`)**: criado painel reutilizável `renderWidgetDependenciesHtml` / `bindWidgetDependenciesEvents` em `gadgets-widget-options.ts` exibindo status (`Instalado`, `Não instalado`, `Instalado · falta autenticar`), comando `winget install --id ...` com botão `Copiar`, botão **`Instalar pelo Tokibi`**, botão **`Site oficial ↗`**, orientações pós-instalação e pílulas de status (`Requer dep.` / `Pronto` / `Opcional`) nas linhas do Mapa.
- **Arquivos principais**:
  - `crates/tokibi-contracts/src/gadgets_hub.rs`
  - `crates/tokibi-core/src/gadgets_hub.rs`
  - `apps/windows/src-tauri/src/platform/windows/device_bridges.rs`
  - `apps/windows/src-tauri/src/platform/windows/ai_telemetry.rs`
  - `apps/windows/src-tauri/src/gadgets_hub_engine.rs`
  - `apps/windows/src-tauri/src/wallpaper.rs`
  - `apps/windows/src-tauri/permissions/desktop.toml`
  - `apps/windows/frontend/src/state/gadgets-hub.ts`
  - `apps/windows/frontend/src/state/gadgets-hub-catalog.ts`
  - `apps/windows/frontend/src/services/gadgets-hub.ts`
  - `apps/windows/frontend/src/components/gadgets-widget-options.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-sections.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-module.ts`
  - `apps/windows/frontend/src/styles/gadgets-hub-module.css`
  - `docs/seguranca/gadgets-hub.md`

### Gadgets Hub & Notch — Detecção Local da Steam, Mídia Híbrida e Widget `steam-playing`
- **Coletor nativo Windows Steam sem chave de API (`steam_telemetry.rs`)**: leitura segura somente em `KEY_READ` de `HKCU\Software\Valve\Steam` (`RunningAppID`, `SteamPath`), parsers de `libraryfolders.vdf`, `appmanifest_<AppID>.acf` e `localconfig.vdf` em `crates/tokibi-core/src/gadgets_hub.rs` com limites rígidos de tamanho e rejeição de caminhos UNC, além de varredura ampliada de capas locais em `appcache/librarycache/<AppID>/` (inclui subpastas com hash, prefixos `<AppID>_*` e `.png`/`.jpg` com priorização de `header`/`capsule` antes de `icon`/`logo`) reamostradas para JPEG compacto (`<= 12 KiB` em bytes / `<= 16 KiB` base64) via `transcode_image_bytes_to_jpeg_data_url` (`gadgets_media_smtc.rs`).
- **Mídia híbrida no Notch e no widget `media`**: quando nenhuma música/vídeo SMTC estiver tocando e `showSteamInMedia` (`#notch-show-steam`, padrão ligado) estiver ativo, `media_smtc.rs` publica o jogo aberto (`activityKind: "game"`) com capa e cronômetro de sessão na cápsula e popover do Notch (`notch-media.ts`, `notch-settings.ts`, `tokibi-top-notch-preview.html`) e no widget `Tocando agora` (Desktop, Mobile e ESP32-S3).
- **Novo widget `steam-playing` ("Jogando agora · Steam"), `steam-library`, `steam` ("Amigos do Steam") e `steam-activity` ("Atividade de amigos do Steam")**: catálogo ampliado para `133` widgets (`WIDGET_CATALOG_META`), renderização dedicada nos widgets Desktop (`gadgets-hub-live-preview.ts`) e Mobile (`apps/mobile/src/main.ts`) colocando o jogo em execução como painel hero dominante (`flex:1`) com capa ampla (`114×66` px) + fundo translúcido desfocado, `#AppID`, cronômetro de sessão, horas totais, tamanho em disco, barra HUD gamer com telemetria ao vivo (`GPU · VRAM`, `CPU · °C`, `RAM` e `Rede/Ping`) e prateleira compacta em 2 colunas no rodapé para os títulos recentes (`Pronto`); `steam` e `steam-activity` redesenhados com avatares de status, miniaturas de capa reaproveitadas do cache local quando há correspondência, selo `Prévia Web API`, timeline de alertas e novas opções configuráveis (`sort`, `showCover`, `showStatusChip`, `events`, `showTimestamps`, `compact`) em `gadgets-hub-catalog.ts`, além de abertura opcional validada por manifesto local (`launch_gadgets_steam_game` via `steam://rungameid/<u32>`) e suporte no framebuffer `ESP32-S3` (`crates/tokibi-core/src/esp32_rgb565.rs`).
- **Arquivos principais**:
  - `crates/tokibi-contracts/src/gadgets_hub.rs`
  - `crates/tokibi-core/src/gadgets_hub.rs`
  - `crates/tokibi-core/src/esp32_rgb565.rs`
  - `apps/windows/src-tauri/src/platform/windows/steam_telemetry.rs`
  - `apps/windows/src-tauri/src/platform/windows/gadgets_media_smtc.rs`
  - `apps/windows/src-tauri/src/gadgets_hub_engine.rs`
  - `apps/windows/src-tauri/src/media_smtc.rs`
  - `apps/windows/src-tauri/src/top_notch.rs`
  - `apps/windows/src-tauri/src/lib.rs`
  - `apps/windows/src-tauri/src/wallpaper.rs`
  - `apps/windows/src-tauri/permissions/desktop.toml`
  - `apps/windows/frontend/index.html`
  - `apps/windows/frontend/src/notch-media.ts`
  - `apps/windows/frontend/src/notch-settings.ts`
  - `previews/tokibi-notch/tokibi-top-notch-preview.html`
  - `apps/windows/frontend/src/state/gadgets-hub.ts`
  - `apps/windows/frontend/src/state/gadgets-hub-catalog.ts`
  - `apps/windows/frontend/src/services/gadgets-hub.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-live-preview.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-module.ts`
  - `apps/mobile/src/main.ts`
  - `apps/android/app/src/main/assets/mobile/mobile.js`
  - `apps/windows/src-tauri/generated-mobile/mobile.js`
  - `docs/seguranca/gadgets-hub.md`

### Plano arquitetural e prévia interativa — ESP32-S3 Deck (`agents-deck` + Tamagotchi 3D + Gadgets)
- **Documento de arquitetura e guia Tripo3D.ai + Blender**: criado [`docs/esp32-s3-agents-deck-tamagotchi.md`](docs/esp32-s3-agents-deck-tamagotchi.md) detalhando o encaixe do `brushknight/agents-deck` sobre os módulos existentes no `tokibi-desktop` (`ai_telemetry.rs`, `agent.rs`, `gadgets_hub_engine.rs`, `esp32_rgb565.rs`, `device_bridges.rs`), a adição da 6ª aba principal (`#tab-esp32-deck`), a migração do firmware `ES3C35P` e do flasher do `tokibi-dock-ai` com `Esp32PortCoordinator` e protocolo bidirecional `TKB2`, além de guia completo para iniciantes do pipeline `Tripo3D.ai -> Blender -> Three.js (.glb) + microSD (.tkb)`.
- **Prévia HTML interativa**: criado [`previews/esp32-agents-deck/esp32-agents-deck-preview.html`](previews/esp32-agents-deck/esp32-agents-deck-preview.html) com recorte transparente do Companion 3D em `previews/esp32-agents-deck/assets/companion-tripo3d.png`, diagrama SVG clicável, shell no tema Notch com as 6 abas e emulador interativo da placa `ES3C35P (480×320)` com retorno simulado `ESP32 → PC`.
- **Arquivos atualizados**:
  - `docs/esp32-s3-agents-deck-tamagotchi.md`
  - `docs/README.md`
  - `previews/esp32-agents-deck/esp32-agents-deck-preview.html`
  - `previews/esp32-agents-deck/assets/companion-tripo3d.png`
  - `previews/README.md`
- **Verificações da entrega**: sintaxe do script embutido validada com `node` (`JS syntax OK, chars: 25490`) e imagem recortada conferida via leitura; inspeção visual no navegador ficou pendente porque o `chrome_devtools` não encontrou `DevToolsActivePort` ativo no ambiente.

### Migração da documentação `agents-deck` para PT-BR (`docs/referencias/agents-deck-esp32-s3/`)
- **Tradução integral para PT-BR**: migrados os manuais de `H:\.Projetos\agents-deck-main\agents-deck-main\docs` (e `README.md`) para [`docs/referencias/agents-deck-esp32-s3/`](docs/referencias/agents-deck-esp32-s3/README.md), cobrindo `README.md`, `dispositivos.md`, `funcionalidades.md`, `poses-dos-pets.md`, `gravacao-firmware.md`, `instalacao.md`, `protocolo-api.md`, `mcp.md`, `harnesses.md`, `app-celular.md`, `releases.md`, `roadmap.md`, `link/protocolo-deck-link.md` e `link/novo-dispositivo.md`.
- **Referências visuais preservadas localmente**: copiadas as `61` imagens oficiais de `docs/images/` (incluindo `devices/*.png`, `critters-v2.png`, `grow-stages-v1.png`, `web-board-v5.png`, `web-needs-you-v5.png`, `panel-*.png` e `settings-*.png`) para `docs/referencias/agents-deck-esp32-s3/images/` com links relativos atualizados nos documentos.
- **Índices atualizados**: referenciados em `docs/README.md` e `docs/esp32-s3-agents-deck-tamagotchi.md`.

### Documentação persistente e fluxo de commit
- Criado `dev_diary.md` na raiz do repositório e atualizados `AGENTS.md`, `handoff.md` e `dev_diary.md` para definir o `dev_diary.md` como fonte oficial na geração de mensagens de commit (em vez de `handoff.md`).

### O que foi conferido
- `cargo test --manifest-path crates/tokibi-core/Cargo.toml gadgets_hub` — `9 passed; 0 failed` (inclui `parsers_steam_locais_extraem_bibliotecas_manifestos_e_horas` e contagem `133`).
- `cargo check --manifest-path apps/windows/src-tauri/Cargo.toml` — passou sem warnings (`exit 0`).
- `npm --prefix apps/windows run build` (`tsc --noEmit && vite build`) — passou (`exit 0`, `503` módulos transformados em `2.21s`).
- `npx --prefix apps/windows tsc -p apps/mobile/tsconfig.json --noEmit` — passou (`exit 0`).
- `node apps/mobile/build-mobile.mjs` — bundle Mobile atualizado (`TOKIBI_MOBILE_BUNDLE_BUILT`).
- `gradle.bat --project-dir apps\android --no-daemon assembleDebug` — `BUILD SUCCESSFUL in 14s` (`versionCode = 14` / `0.1.7`, `1.302.670` bytes) + `adb -s ZF523PFLP8 install -r apps\windows\src-tauri\resources\tokibi-companion.apk` (`Success`).
- `git diff --check` — passou (`exit 0`).

### Firmware ES3C35P — Etapa 2A: Pet (Succubus) na placa
- **Aba Pet no Deck**: dock com três botões (Lago | Pet | Do PC). A aba mostra a Succubus andando no Lago Carmesim (luar, entardecer, alvorada), com corações, Alegria, Energia, moedas, nível e fase, balão de fala e os botões Comer, Brincar e Dormir/Acordar. O PC calcula o estado (tokens, nível, humor); a placa só desenha. Sem o PC, a aba usa um estado de demonstração.
- **Motor em C++ testável no PC**: `main/pet_core.{h,cpp}` (níveis, fases, animações da Succubus, caminhar, ações, desenho em RGB565 480x320 com retângulo sujo) não depende de ESP-IDF nem de LVGL; `tools/pet_host_test.cpp` gera imagens para conferir contra a prévia v14. A cola do LVGL fica em `main/pet_screen.{h,cpp}`.
- **Arte comprada fora do Git**: `tools/export_succubus_board.py` converte as 5 folhas (humana, pálida, padrão, roxa, vermelha) em `firmware/tokibi-gadgets-es3c35p/pet_pack/succubus.tkpet` (~850 KB, paleta de 255 cores por forma, quadros recortados), ignorado pelo Git. `tools/flash_pet_pack.ps1` grava o pacote na nova partição `pet` (`0x310000`, 8 MB) definida em `partitions.csv` (app de 3 MB). Sem o pacote, a aba Pet avisa e o resto do Deck funciona.
- **Cenários próprios no app**: `tools/export_pet_scenes_board.py` gera `main/deck_assets/pet_lago_{0,1,2}.rgb565` (160x107, ampliados 3x na placa).
- **Protocolo TKB1**: pacote `0x07` (PC → placa) com o estado do pet e `0x11` (placa → PC) com o toque (`feed`, `play`, `sleep`, `wake`, `pet`); `dock_receiver` ganhou `latest_pet_state` e `dock_send_pet_command`.
- **Ainda não feito**: o envio do `0x07` e a leitura do `0x11` no lado do PC (Rust); evoluções com Bloodmoon, ovo animado, minijogo e comida voando (Etapa 2B).
- **O que foi conferido**: o motor compilou com `g++ -Wall -Wextra` e renderizou parado, trabalhando, chamando, dormindo, fraca, formas diferentes, andando e comendo (conferido a olho contra a v14); a cola do LVGL passou em checagem de sintaxe com stubs da API do LVGL 8.4. **Não foi compilado com o ESP-IDF nem testado na placa** (o ambiente de trabalho não tem a toolchain).

### Pet — Ações (aba ESP32 Deck do app e placa ES3C35P)
- **Nova opção "Ações"** na barra de botões do Pet (6 botões: Enseada, Comer, Brincar, Dormir, Ações, Evolução). O painel tem *Automático* (ela decide sozinha) e as ações manuais Chicote, Correr, Andar, Vitória, Provocar, Descansar e Em chamas; a ação escolhida fica se repetindo até voltar ao *Automático* (comer, dormir e brincar cancelam). Teclas 4 e 5 no app abrem Ações e Evolução. Arquivo: `apps/windows/frontend/src/components/deck-pet.ts`.
- **Placa com o mesmo visual do app**: `main/pet_core.{h,cpp}` foi reescrito para desenhar a tela inteira (moldura e ornamentos, topo TOKIBI, painéis de cantos cortados, barra de botões com ícones, painéis Comer/Evolução/Ações, balão, Z de sono, cenário animado com braseiro). `main/pet_screen.cpp` virou só a cola LVGL (canvas + 40 rótulos + um objeto de toque). Ícones e comidas em `main/deck_assets/pet_ui.bin` (`tools/export_pet_ui_board.py`, arte própria). O dock Lago | Pet | Do PC some na página Pet; "Enseada" volta ao Lago.
- **Pacote da Succubus ampliado** (linhas Descanso, Chamas A/B; ~950 KB): é preciso rodar de novo `tools\export_succubus_board.py` e `tools\flash_pet_pack.ps1`, e recompilar o firmware com a pasta de build limpa.
- **Protocolo**: o comando `feed` (0x11) agora leva `"arg"` com o índice da comida.
- **Conferido**: motor compila com `g++ -Wall -Wextra`; render no PC (parado, Comer, Ações, Evolução, comendo, chicote, dormindo, ovo, chamando) comparado com a prévia do app; `pet_screen.cpp` checado contra a API do LVGL 8.4 (sem toolchain ESP-IDF no ambiente — compilar na máquina do Bryan); aba do PC testada no navegador (tsc sem erros, sem erros de página).

### Pet — todas as ações da Succubus, Coberta / Sem sutiã e patrulha automática (aba ESP32 Deck e placa ES3C35P)
- **Catálogo de ações**: `deck-pet.ts` (PC) e `pet_core.cpp` (placa) ganharam o catálogo das 33 linhas da folha (Base, Mover, No ar, Combate, Dano/chão, Transformar), com ms e quadros por linha; as 6 linhas "Cena A–F" ficaram de fora. A Humana só tem parte delas: o painel **Ações** mostra o resto em cinza.
- **Coberta / Sem sutiã**: botão "Roupa" no painel Ações. No PC vale também nas formas diabas e fica salvo (`tokibi.deck.outfit`); na placa a escolha vale até reiniciar. Folhas `sheet-<forma>-sem.png` extraídas localmente das prévias — ficam fora do Git, como o resto da arte comprada.
- **Patrulha automática** (rotina da prévia da barra de tarefas): quando calma, ela sorteia parado/andar/correr/andar de costas/pose/alerta/pular/voo (asas → voo → queda → derruba)/chute/no chão e anda de um lado a outro do cais. O mesmo pet entra na barra de tarefas do Windows em etapa futura (Bryan vai passar a referência).
- **Placa**: pacote `succubus.tkpet` agora com 9 formas × 33 linhas (~4,5 MB; `kMaxMap` 6 MB); é preciso rodar de novo `tools\export_succubus_board.py` e `tools\flash_pet_pack.ps1`. Painel Ações redesenhado (Automático, Roupa, 6 grupos, tiles de 2 linhas).
- **Correções**: andar de costas na patrulha olhava para o lado errado (agora olha para um lado e anda para o outro, como na prévia); ações manuais de andar/correr tremiam no lugar (agora vão e voltam entre as pontas do cais).
- **Conferido**: `tsc` estrito do `deck-pet.ts`; Playwright (patrulha 40–60 s sem erros de página); motor da placa compila com `g++ -std=c++17/23 -Wall -Wextra -Werror=format-truncation` e o render no PC (Ações por grupo, Roupa, voo, chão, patrulha) foi conferido a olho. Ainda não testado na placa física.
- **Painel Ações simplificado (feedback do Bryan na placa: "bagunçado, muita informação")**: no lugar dos 6 grupos e dos tiles do catálogo inteiro, ficam *Automático*, *Roupa* e 8 botões grandes (Chicote, Correr, Pular, Voar, Chute, Provocar, Desmaiar, Deitar), igual no app e na placa. A patrulha automática foi mantida (ele gostou). Conferido no simulador da placa e no Chromium (cliques).
- **Painel Comer mais bonito (app e placa)**: bandeja um pouco mais alta, comida sobre uma base escura, corações ganhos centralizados e preço numa etiqueta com moeda; sem moedas suficientes o cartão escurece e o preço fica apagado. Conferido no simulador da placa e no Chromium.
- **Falas espontâneas do pet (app e placa)**: 70 frases em 12 categorias (parada, andar, correr, provocar, chicote, no ar, chute, chão, dormir, comer, agentes trabalhando, erro), incluindo um tom mais provocador a pedido do Bryan. A cada 8–24 s ela fala uma frase da categoria do que está fazendo (linha da folha em reprodução, sono, agentes); não fala com painel aberto, comendo, sem corações ou com agente esperando (esse tem o balão fixo). Ao comer, sorteia uma frase de "comer" no lugar do "Delícia!". Na placa as frases são ASCII sem acento (≤27 caracteres); no app têm acento. Tabela em `kMsgs` (`pet_core.cpp`) e `CHAT` (`deck-pet.ts`).
- **Ações trocadas a pedido do Bryan**: *Voar*, *Chute* e *Desmaiar* saíram do painel; entraram *Sentada*, *Inclinada* e *Agachada* (Cenas D, E e F da folha, linhas 32–34, 5/6/5 quadros). Só existem nas formas diabas (cinza na Humana). O pacote da placa passou a ter 36 linhas (~4,7 MB): é preciso rodar de novo `tools\export_succubus_board.py` e `tools\flash_pet_pack.ps1`. As Cenas A–C continuam de fora.
- **Correção do dormir na placa**: as linhas "Deitada" (linha 20 da folha, 'Levantar') e "Descanso" (linha 28, sentada) estavam trocadas no catálogo da placa, então ao dormir ela terminava sentada. Agora dorme deitada, como no app. Só muda o firmware (o pacote da arte continua o mesmo).
- **Balão de fala da Succubus (app e placa)**: o cartão virou um balão de verdade — marfim com borda dourada, sombra, coração carmesim e cauda apontando para ela. Ele sobe a partir do topo do sprite (acompanha voo, pulo e quando ela está deitada) e balança de leve. O balão "Tem agente chamando!" continua clicável.
- **Emojis no balão de fala (app e placa)**: 9 emojis em pixel art própria (9x9, ampliados 2x) — wink, olhos de coração, diabinho, beijo, língua, sacana, fogo, lábios e corado — escolhidos para cada uma das 70 frases (ex.: "Vem cá… eu não mordo" = diabinho, "Hum, que delícia!" = lábios). As mensagens fixas também têm o seu ("Estou fraca…" corado, "Tem agente chamando!" wink); falas sem emoji usam o coração carmesim. Tabelas `kEmoji`/`kMsgs` (`pet_core.cpp`) e `EMO`/`CHAT` (`deck-pet.ts`).
- **Emojis do pack Joyquest 2.0 no balão (app e placa)**: o Bryan colocou os packs em `assets/emojis/` e preferiu o *Joyquest 2.0*. Dos 126 emojis (16x16, pixel art) foram escolhidos 10, na mesma ordem dos ids das falas: wink (21), olhos de coração (85), diabinho (87), beijo (86), língua (123), sacana (114), "fogo" = olhos de estrela/coração (118), lábios (57), corado (116) e triste (60, usado em "Estou fraca… comida?"). Novo `tools/gen_emoji_joy.py` lê a pasta `outline_emojis/` e gera `main/pet_emoji_joy.inc` (placa) e `public/pets/emojis-joy.png` (app). Como é arte comprada, a pasta `assets/emojis/` e os dois arquivos gerados estão no `.gitignore`; só o script vai ao Git. Sem os arquivos gerados, o balão cai nos emojis 9x9 próprios (`__has_include` na placa, `Image` com `onload` no app), então o build não quebra num clone limpo. O emoji é desenhado em 16x16 (1x) dentro da caixa de 18x18 do balão. Conferido: motor da placa compila com `g++ -std=c++17 -Wall -Wextra` e o render do balão (diabinho, olhos de coração, wink, triste) ficou nítido; Chromium sem erros de página.

- **Intervalo das falas**: a pedido do Bryan, as falas espontâneas agora saem a cada 8–24 s (antes 18–35 s), no app e na placa.
- **XP da Succubus sem depender de tokens (app e placa) + curva 1,18**: a pedido do Bryan (pensando no pet do ESP32-C3 funcionando sozinho, que reaproveita o `pet_core`). Curva da Succubus: `50.000 × 1,18^(nível−1)` (antes 1,25: o nível 40 pedia ~301 mi de tokens, agora ~32 mi); os Diabretes dos agentes (`deck-app.ts`) continuam com 1,25. Novas fontes de XP, todas no mesmo número: **companhia** (20 XP/min acordada, o ovo também; +1 moeda a cada 15 min; na placa sozinha, −1 coração a cada 12 h acordada), **cuidados** (comer 300+150/coração, carinho 10, acordar descansada 800, mini-jogo) tirados de uma reserva de 6000 XP que enche 7/min (contra "fazenda" de XP) e **sequência diária** (1000 XP × dias seguidos, máx. 7, mais moedas). O **mini-jogo das chamas** (Brincar) agora existe também na placa (10 s, 3 chamas do emoji de fogo, toque nas chamas, 300+100 XP por chama). Evolução mostra "Sequência: N dia(s)"; textos de "tokens" viraram "XP". No motor da placa: `State.last_day/streak`, `Pet::set_today(dia)`, `gain()`, `care_gain()`; nada é gravado (o código do aparelho precisa salvar o `State` e informar o dia). Simulação de 10 dias no host: jogador dedicado ≈ 29–37 mil XP/dia → nível 10 no 7º dia; só ligada, o ovo choca em ~1,5 dia e a fome zera os corações em ~3 dias. `tools/pet_host_test.cpp` ajustado à nova curva. Conferido: `g++ -std=c++17/23 -Wall -Wextra` limpo, render do mini-jogo e da Evolução na placa simulada, `tsc` estrito e Chromium sem erros de página (sequência +1000 XP e mini-jogo +300 XP).

- **Zzz do Dormir redesenhado (app e placa)**: antes havia um "Z" grande parado e um "z" pequeno subindo, soltos e já com ela ainda se deitando. Agora a sequência só começa depois que ela termina de deitar (o clipe Dormir leva 1570 ms até o respiro) e acompanha a respiração (o respiro dura 1800 ms): a cada respiro sai da cabeça uma sequência z → Z → Z (tamanhos 14/20/28, defasadas em 450 ms), que sobe ~54 px, balança de leve para o lado e some devagar (no app com transparência; na placa a cor se mistura com o azul da noite, já que o texto do LVGL não tem alfa). Conferido no render da placa (host) e no Chromium sem erros de página.

- **Brincar refeito: caça-chamas v2 (app e placa)**: o jogo antigo tinha chamas pequenas, que ficavam andando e eram difíceis de acertar. Agora dura 12 s, com até 3 chamas grandes por vez (emoji de fogo ampliado, com brilho e anel que mostra o tempo restante; pisca no final) que aparecem em lugares aleatórios e somem em ~2 s (cada vez mais rápido). Área de toque de 84 px por chama. Chama dourada (14%) vale 3 pontos. Acertos seguidos dão combo (x2 a partir de 4, x3 a partir de 8; deixar uma chama sumir zera). A Succubus corre até a chama e dá o chicote (380 ms), com faíscas e "+N" flutuando. Painel de Pontos/combo e barra de tempo no topo; as falas espontâneas ficam suspensas durante o jogo. Fim: moedas = pontos/4, alegria +min(40, 3×pontos), energia −12, XP 300 + 60×pontos pela reserva de cuidados (então não dá para farmar). Conferido: render no host da placa (16 toques → 44 pontos, combo x3, +11 moedas), `g++ -std=c++17 -Wall -Wextra` limpo, `-std=c++23 -Werror=format-truncation` limpo, `pet_screen.cpp` compila, `tsc` estrito e Chromium sem erros de página.

- **Dados persistentes (placa e app)**: reiniciar a placa zerava tudo (o estado vivia só na RAM; o app também só guardava roupa e sequência). Placa: `Pet::save/load` (bloco versionado "TKS1" de 35 bytes, valida limites e descarta lixo) e, em `pet_screen.cpp`, `restore_saved()` (NVS, antes do primeiro quadro) e `save_if_changed()` (a cada 30 s, só se o estado visível mudou). `nvs_flash` entrou nas dependências do `CMakeLists.txt`; a partição `nvs` já existia. Com o PC conectado ele continua mandando o estado; a placa preserva a sequência diária (o PC não a envia) e guarda o espelho. App: `localStorage` `tokibi.deck.pet` (XP, corações, alegria, energia, moedas, sono, reserva de cuidados e acumuladores), a cada 5 s e ao ocultar/fechar a página; valores inválidos são limitados ou ignorados. Conferido: teste no host (grava, restaura, compara byte a byte, rejeita versão errada/tamanho errado), `g++ -Wall -Wextra` limpo, `pet_screen.cpp` compila com os stubs, `tsc` estrito, Chromium: XP/moedas/corações voltam após recarregar, inclusive logo após uma mudança, sem erros de página.

- **Perfil da Succubus (app e placa)**: tocar no cabeçalho (nome e nível) abre um painel com duas abas. Perfil: retrato por forma (os 4 retratos 64x64 do pack GandalfHardcore, ampliados 2x sem suavizar; humana, diaba para Pálida e Morena, roxa, vermelha; no ovo o coração), nível, barra de XP, corações, moedas, tempo juntos, sequência, recorde no Brincar, refeições e historinha curta por forma (texto da placa sem acentos, o do app com). Marcos: 10 conquistas derivadas dos números gravados. Novos números (`Pet::Stats` na placa, `S.stats` no app): minutos de companhia, refeições, jogos, recorde, melhor sequência e maior nível; entram no bloco da NVS (versão 2, 48 bytes; o bloco da versão 1 é ignorado) e no `localStorage`. Retratos são arte comprada: originais em `assets/portraits/`, tudo gerado por `tools/gen_portraits.py` (`public/pets/portraits/*.png` e `main/pet_portraits.inc`), tudo no `.gitignore`; sem o `.inc` a placa compila e mostra só a moldura. Conferido: render do painel na placa simulada (6 formas e a aba Marcos, 27 textos de 40 no máximo), `g++ -Wall -Wextra` limpo (c++17 e c++23 com `-Werror=format-truncation`), compila sem o `.inc`, `pet_screen.cpp` compila, teste de gravar/restaurar com os novos números, `tsc` estrito e Chromium (abrir, trocar de aba, fechar, números gravados) sem erros de página.

- **Imp, o mascote da Succubus (app e placa)**: o Imp do Hell Asset Pack (folha 640x320, quadros de 64x64; uso as tiras de voo, zombar e alerta, 20 quadros, 21 cores) voa ao lado dela. Escolhas do Bryan: papel "voa por perto"; avisa dos agentes, ajuda no Brincar, reage ao toque, provoca e conversa; app e placa. Comportamento: paira do lado do centro da tela (segue com suavização, vagueia um pouco, olha para onde voa e, parado, para ela); dormindo fica baixo, escurecido e do lado oposto aos Zzz; agente esperando/erro: asas abertas e balão fixo que abre a Enseada ao tocar (saiu o aviso do balão dela); Brincar: voa até cada chama nova, comemora acertos, "Dourada!", comenta o resultado, e fica no canto direito para não cobrir o painel de pontos; toque: zomba e fala (5 seguidos rendem bronca); fala espontânea a cada 20-50 s sem pisar nas dela (ela espera por ele e ele por ela). Tamanho: 3x como a Succubus (o Imp tem metade da altura dela). Arte comprada, fora do Git: original em `assets/imp/`, gerado por `tools/gen_imp.py` (`public/pets/imp.png` e `main/pet_imp.inc`, ambos ignorados); sem o `.inc` a placa compila sem o Imp. Conferido: render do host da placa (normal, toque, alerta, jogo, fim, sono; no máximo 14 textos de 40), toque no aviso devolve "abrir agentes", 16 falas em 10 min simulados, `g++ -Wall -Wextra` limpo (c++17 e c++23 com `-Werror=format-truncation`), compila sem os `.inc`, `pet_screen.cpp` compila, `tsc` estrito e Chromium (normal, toque, alerta, jogo, fim, sono) sem erros de página. Não validado: tempo de resposta na placa real (o Imp acrescenta ~1000 retângulos por quadro) e o visual no aparelho.
- **XP da brincadeira não aparecia na barra**: o Brincar/comer/dormir davam 300 a ~1500 XP fixos, mas um nível ~16 pede ~109 mil, então a barra quase não andava (e a reserva de cuidados, 3000 +7/min, acabava em 3 jogos, aí vinha "+0 XP"). Agora a reserva continua em "pontos de cuidado" (anti-fazenda), mas o XP real escala com o nível: pontos × (XP do nível ÷ 20000), mínimo 1 (nível 15, 15 pontos: +5480 XP, ~6% do nível). Sem reserva o balão diz "Sem XP: cansada/descansando". Placa (`care_gain`) e app (`careGain`) iguais. Conferido: teste de host (6 jogos seguidos: 6%, 6%, 3%, 0...), `g++` c++17/c++23 limpo, `tsc` estrito e Chromium (tokens subiram ao fim do jogo, sem erros).
- **Curva de XP mais suave**: cada nível pedia 18% a mais que o anterior (nível 40 = ~31 milhões de XP). Bryan escolheu ~8 milhões: agora são 14% (`need(L) = 50000 · 1.14^(L-1)`, app e placa iguais). Referências: nível 10 = 163 mil, 20 = 603 mil, 30 = 2,2 milhões, 40 = 8,3 milhões. O XP guardado não muda, só o nível calculado (quem estava no 16 passa para o 20). `need()` na placa agora satura em 4 bilhões (antes o `1.18^98` estourava os 32 bits). Conferido: tabela de níveis, teste de host, `g++` c++17/c++23, `tsc` e Chromium sem erros.

### 2026-12-11 - Pet 5: Succubus única entre o app e a placa
- Rust: `crates/tokibi-core/src/deck_pet.rs` (pacote 0x07 PC→placa com o estado do pet; leitor do 0x11 placa→PC: `feed`, `play`, `sleep`, `wake`, `pet`, `game` e `hello`). Ligado ao envio USB (`push_esp32_frame` e envio automático) e à thread de leitura serial; comando `deck_pet_exchange` (permitido em `desktop.toml`, registrado em `wallpaper.rs`).
- App (`deck-app.ts`/`deck-pet.ts`): ponte a cada 0,7 s mesmo com a aba fechada; o pet continua contando tempo (`idleStep`) e aplica o que a placa pede (`fromBoard`).
- Placa: manda `hello` a cada 3 s enquanto anda sozinha; só se liga ao PC quando ele tem pelo menos o mesmo XP (vale a Succubus de mais XP); o Brincar é jogado na placa e só os pontos vão ao PC (`game`); sem 0x07 por 15 s ela volta a andar sozinha.

### 2026-12-11 - Pet 6: Succubus em cima da barra de tarefas
- `frontend/src/taskbar-pet.ts` (novo): a Succubus anda em cima da barra do Windows (parado, andar, correr, chicote, vitória, saborear, descanso; dorme e fica fraca como no app). A forma vem do XP salvo pelo ESP32 Deck (`tokibi.deck.pet`); no ovo ela não aparece. Só a barra principal, e só com a barra na borda de baixo.
- Recorte clicável: só o trecho que ela percorre no passo atual entra no recorte da janela (`taskbar_layout`); fora dele o clique atravessa.
- Chave **Succubus na barra** na tela da barra de tarefas (Widgets), salva em `taskbarPet` (padrão ligada); o Rust aceita o campo (`Settings.taskbar_pet`, padrão `true`).

### 2026-12-11 - Pet 7: ataques e auras do Bloodmoon na patrulha da Succubus
- Efeitos do Bloodmoon Grimoire FX Pack (NogitsuneGurl) na Succubus da barra: `frontend/src/taskbar-pet-fx.ts` (novo) carrega `public/pets/succubus/bloodmoon/manifest.json` e uma folha por efeito (4 camadas: ground, behind, front, glow aditivo) e desenha com espelhamento. Arte comprada, **fora do Git**: a pasta é gerada localmente por `python tools/pets/export_bloodmoon_taskbar_fx.py` (lê as duas prévias `succubus-bloodmoon-acoes-preview.html` e `...-auras-preview.html`; 20 efeitos). Sem a pasta ela só anda e posa, como antes.
- `taskbar-pet.ts`: novos passos na patrulha. Chicote com golpe no alvo à frente (Crimson Claw Slash, Phantom Fang Bite, Brimstone Nova, Bone Spear Eruption, Reaper Scythe Sweep), especial com projétil que voa e explode (Hellfire Bolt, Blood Orb, Spectral Skull) ou Bat Swarm Burst, vitória (Rose Petal Tempest, Crimson Lotus Bloom, Sanguine Chalice Overflow), em chamas (Hellfire Pillar, Boiling Blood) e uma pose com aura por alguns segundos (Nightwing Orbit, Sanguine Vortex, Sanguine Blade Ring + Eye of the Abyss). Liberados por forma: Diaba Morena (nível 20) só golpe, vitória e aura; Roxa (30) ganha o especial; Vermelha (40) ganha tudo. Humana e Humana Diaba continuam sem efeitos. O golpe cai no quadro 5 da animação; o canvas ficou mais alto (108 px nativos) e o recorte clicável só sobe até onde o efeito vai enquanto ele toca.
- Conferido: `tsc` estrito e Chromium com cada passo forçado (golpe, especial, vitória, aura, chamas): efeitos aparecem no lugar, espelhados para o lado dela, recorte muda por passo, sem erros de página. Não validado: dentro da janela real da barra do Windows.

### 2026-12-11 - Correção: aba ESP32 Deck em branco
- Causa: a ponte do Pet 5 em `deck-app.ts` usa `isTauri()` e `invoke()`, mas o arquivo não importava `@tauri-apps/api/core` (o `// @ts-nocheck` escondeu o erro); no app dava `ReferenceError` ao montar a aba. Import adicionado.

### 2026-12-11 - Efeitos próprios para cada forma da Succubus e passeio só no trecho dos ícones
- Os efeitos do Bloodmoon agora existem para as 5 formas, cada uma com seu tema (`FORM_FX` em `taskbar-pet.ts`): Humana (pétalas, velas e lanternas; só golpe leve, sem especial por falta da animação), Humana Diaba vampira (presas, morcegos, Vampiric Aura, Nightwing Orbit), Morena magia de sangue (orbes, Crimson Shield, Blood Rain, Blood Ritual Circle), Roxa necromante (lanças de osso, ceifa, caveira espectral, Soul Wisps, Death Curse, névoa do túmulo, lápides) e Vermelha inferno (Brimstone Nova, Hellfire Bolt, Hellfire Pillar, Infernal Brand, Eye of the Abyss, Cackling Imp Swarm). O exportador (`tools/pets/export_bloodmoon_taskbar_fx.py`) passou de 20 para 32 efeitos; rodar de novo para gerar os novos (arte local, fora do Git).
- A Succubus não anda mais pela barra inteira: `taskbar-window.ts` passa o trecho dos ícones (do primeiro ao último grupo do Explorer, sem a bandeja) e `taskbar-pet.ts` limita o passeio a ele, com folga nas pontas. Se os ícones mudam de lugar, ela escolhe um passo novo dentro do trecho.
- Conferido: `tsc` estrito; Chromium com cada forma × cada ação (golpe, especial, vitória, aura, chamas), sem erros; 40 s de passeio com trecho de 400 a 800 px: ela ficou entre 456 e 717, dentro do limite.

### 2026-12-11 - Barra: janela recortada só no que ela desenha e Succubus menor
- `taskbar-pet.ts`: escala 1 (antes 2), então a Succubus fica com ~60 px de altura. A região clicável deixou de ser um retângulo grande: a cada quadro o canvas é lido (alfa) e viram caixas coladas na Succubus e em cada efeito (`rects()` no lugar de `rect()`); o resto da janela deixa o mouse passar. `taskbar-window.ts` repassa todas as caixas ao Core (até 64). Não validado na janela real do Windows.

### 2026-12-11 - Ações e efeitos por forma também na placa ESP32 (aba do deck e firmware)
- Tabela de efeitos por forma (`FORM_FX`) movida para `taskbar-pet-fx.ts` e usada pela barra e pela aba ESP32 Deck do app (`deck-pet.ts`). Na aba, a patrulha ganhou golpe com efeito, especial com projétil, vitória, em chamas e aura; o alvo fica a 0,64 da distância da barra (a camada do pet tem 192 px) e ela vira para o lado com espaço.
- Placa: novo pacote **TKFX1** (`tools/export_bloodmoon_board.py` lê as folhas já geradas em `public/pets/succubus/bloodmoon/` e escreve `firmware/.../pet_pack/bloodmoon.tkfx`, ~0,55 MB, fora do Git). Cada efeito vira 3 camadas indexadas (embaixo = ground+behind, em cima = front, brilho aditivo = glow) com paleta de 255 cores por camada, quadros recortados e zlib por efeito. Fica na partição `pet` em 0x500000 (flash em 0x810000, `tools/flash_pet_pack.ps1` já grava os dois); o firmware abre um efeito na PSRAM só quando toca (cache de 4, `FxPack` em `pet_core.cpp`, inflate com tinfl em `pet_screen.cpp`).
- `pet_core.cpp`: 5 novos tipos de passo na patrulha (golpe, especial, vitória, chamas, aura; só entram se a forma tem o efeito no pacote), clipe `Especial` (linhas 24 e 25), efeitos desenhados a 2,5x (embaixo antes dela, em cima e brilho depois). Sem o `.tkfx` na flash ela patrulha como antes.
- Conferido: `g++ -std=c++23 -Wall -Wextra` limpo; teste no PC (zlib) renderizando as 5 formas com cada passo, efeitos no lugar e espelhados; na aba do deck, Chromium com forma × passo, sem erros. **Não validado**: compilação com `idf.py`, flash e desenho na placa real (tempo para abrir o efeito maior, ~660 KB, no ESP32-S3).
