## 2026-12-24

### Textos da release 0.8.0 e README

- **Textos**: mensagem de commit, PR e notas da release em `target/release-prep/v0.8.0/`. O commit, o PR, a tag e a publicação ficam com o Bryan.
- **README**: a seção Widgets substitui Galeria e Catálogo, que saíram do app. Entraram Conexões, as opções no próprio widget e os widgets por monitor. Seis capturas das telas antigas deixaram de ser citadas, e os arquivos continuam em `media/readme`.
- **Tag `v0.7.0`**: aponta para `77d4fbc`, que ainda tem a versão `0.6.0`. O código da `0.7.0` está em `a1920b4`. A tag não foi alterada.
- **Pendentes**: instalador, SBOM e hashes da `0.8.0`, e as seções `0.7.0` e `0.8.0` do CHANGELOG depois da publicação.

### Opções nos últimos cartões da placa

- **Motivo**: Calendário, Jogando agora, Bateria, Hacker News e Companion só mudavam de tamanho na placa.
- **Regras comuns**: `card_battery` e `card_games`, em `card_choices.rs`, com os pares `cardBattery` e `libraryGames` no Painel.
- **Só da placa**: `BOARD_ONLY` guarda opções que o cartão do celular não tem (a linha de baixo do Companion). `BOARD_CHANGES` troca o nome, o começo ou a dica de uma opção do catálogo na placa. O gerador do guia explica as duas à parte.
- **Calendário na segunda**: o PC envia o bit 0 de `flags` na única linha do cartão. Um firmware mais antigo ignora o bit e continua no domingo, por isso a opção começa desligada na placa.
- **Ícone de bateria**: o nome já existia no firmware, mas sem desenho. Agora o miolo acompanha a carga e fica vermelho até 15%.
- **Firmware**: mudou em `calendar_card` e `icon`, de `deck_board.cpp`. Conferido só com `g++ -fsyntax-only` e o LVGL do projeto. Falta gravar na placa.
- **Pacote do celular** refeito. O aplicativo Android precisa ser gerado de novo.
- **Conferido no contêiner**: 204 testes do `tokibi-core`, a prévia da placa e os editores no navegador.

### Listas e botões nos campos que pediam um formato próprio

- **Motivo**: dez campos exigiam que a pessoa escrevesse de um jeito certo, como `Nome | endereço` ou `25 focus, 5 break`.
- **Um editor para todos**: o tipo de opção `rows` usa `ROW_LISTS`, em `state/panel-rows.ts`, que diz os campos, a leitura e a gravação de cada lista. A tela é `gadgets-rows-editor.ts`. O texto salvo não mudou de formato, então o host, a placa e o celular leem o mesmo de antes.
- **Tipos menores**: `calendar-names` mostra os calendários ligados, e `device-names`, um apelido por aparelho de som. Um nome com vírgula (calendário ou programa) é salvo em JSON, e os leitores em Rust e TypeScript aceitam os dois jeitos.
- **Buscas**: `source_search.rs` tem dois comandos, `search_gadgets_radio` (catálogo Radio Browser) e `find_gadgets_feeds` (marcas `<link rel="alternate">` da página e, sem elas, cinco caminhos comuns). Só rodam com um clique, na janela principal.
- **Sites prontos**: Agência Brasil, InfoMoney, Olhar Digital, Tecnoblog e Trivela. Os endereços foram abertos em 24/12/2026.
- **Atalhos**: `shortcut-fields.ts` mostra um campo por caso. Um programa do menu Iniciar é salvo como `app:código` e aberto por `open_start_app`, sem argumentos. A lista fechada de 18 programas continua valendo para os atalhos antigos, que aceitam argumentos.
- **Na placa**, o editor se monta de novo a cada clique. As listas seguram isso até a pessoa sair da caixa, para o foco e a busca não se perderem.
- **Pacote do celular** refeito. O aplicativo Android precisa ser gerado de novo.
- **Conferido no contêiner**: 200 testes do `tokibi-core`, 2 da busca com as respostas de exemplo, os editores e a tela Atalhos no navegador. Falta, no Windows: procurar uma rádio e um site de verdade, tocar a rádio achada e abrir um programa escolhido na lista.

### Guia dos widgets, no app e em docs/

- **Motivo**: as telas de configuração estavam prontas, mas uma pessoa leiga não tinha onde aprender a usar cada widget.
- **Uma fonte**: `state/widget-manual.ts` tem os passos por widget (`WIDGET_MANUAL`, `DESKTOP_MANUAL`) e por conta (`MANUAL_ACCOUNTS`). O app lê direto, e `tools/gerar-guia-widgets.mjs` monta `docs/guia/` com esses passos mais as opções do catálogo. Um widget novo sem entrada para o gerador com erro.
- **Como manter**: mudou uma opção ou um texto, rode `node tools/gerar-guia-widgets.mjs`. Com `--conferir`, ele só diz se a pasta está em dia.
- **Onde aparece**: `widget-manual-view.ts`, na aba Widgets, na aba Bloco do celular e da placa e em `options-panel.ts`. O trecho aberto continua aberto quando a tela é redesenhada.
- **Conexões**: o botão que liga o GitHub e o Claude saiu de `options-panel.ts` para `service-box.ts` e aparece também no Painel. Os avisos do host deixaram de citar comandos de terminal.
- **Listas no lugar de códigos**: `zones` (Relógios mundiais) e escolhas prontas em Taxas de câmbio e Preços de cripto. O valor salvo não mudou de formato, e um código digitado antes continua na lista.
- **Levantamento**: `docs/levantamento-configuracoes.md` ganhou os totais por lugar e os dez campos que ainda pedem um formato próprio.
- **Pacote do celular** refeito, por causa dos textos do GitHub e dos nomes das cidades.
- **Conferido no contêiner**: cada nome em negrito existe na tela do próprio widget, os links do guia abrem e os editores funcionam no navegador. Falta ligar o GitHub e o Claude pelo Painel no Windows.

### Build e testes fora do catálogo

- **Motivo**: as tarefas eram fixas e só rodavam com o app aberto pela pasta do código. Em uma instalação comum, o cartão não fazia nada, e o Pad de scripts já cobre o uso.
- **Como**: o item ganhou `retired` no catálogo, e as listas de adicionar (aba Widgets, editor de páginas, placa e pilhas) usam `GADGETS_ADDABLE_WIDGETS`. O tipo continua no contrato, no renderizador e no host, para as páginas salvas não quebrarem.
- **Modelo Painel de desenvolvimento**: o Pad de scripts ocupa o mesmo espaço.
- Com isso, o levantamento das Ondas 1 a 3 não tem mais lacuna aberta.

### Escolha do que cada cartão mostra

- **Motivo**: seis cartões tinham conteúdo fixo: Memória & discos, Detalhes da GPU, Volume, Sessões de IA, GitHub e Notificações.
- **Uma regra em cada linguagem**: `card_choices.rs` e `panel-choices.ts`. O Painel e o celular usam o segundo; a placa usa o primeiro, e a prévia dela, o segundo.
- **Escolhas ao vivo**: os tipos de opção `live-multi` e `live-select` montam a lista com o que o PC tem no momento. O que está salvo e sumiu continua na lista, com um aviso, para poder ser desmarcado. O `control-target` virou uma lista e perdeu o campo de digitar.
- **Volume com dispositivo**: o cartão passa a usar o controle do Volume do dispositivo. Na placa, vira um cartão de barras, que já leva o toque para o aparelho certo. O firmware não mudou.
- **Placas de vídeo**: `collect_gpus` lista todas e soma os contadores do Windows pelo LUID de cada uma. Os campos `gpu_*` continuam com a principal, que é a de maior memória dedicada.
- **VRAM em uso**: `QueryVideoMemoryInfo` informa só o processo que pergunta. A leitura passou para `GPU Adapter Memory`, que soma todos os programas.
- **Folga nas listas**: a consulta ao GitHub traz até 20 itens de cada parte, e a de sessões, até 16. Com 4 e 8, um filtro podia ficar vazio com itens de fora da lista. Pelo mesmo motivo, a placa recebe todos os avisos guardados.
- **Pacote do celular** refeito. O aplicativo Android precisa ser gerado de novo.
- **Conferido no contêiner**: 199 testes do `tokibi-core`, os cartões e os editores no navegador, e a prévia da placa. Falta ver no Windows com mais de uma placa de vídeo e trocar o volume de outro dispositivo.

### Listas próprias em Perfis de áudio, Cenas de brilho e Mesa de efeitos sonoros

- **Motivo**: os três tinham itens fixos no código, repetidos em quatro lugares (Painel, placa em TypeScript, placa em Rust e host).
- **Uma regra em cada linguagem**: `deck_lists.rs` e `panel-deck-lists.ts` leem a mesma linha, `Nome | ajuste`. O ajuste é o próprio código enviado no toque, então os comandos não mudaram de formato. `70|on|80|mute|Fone (USB)|` é um perfil, `25` é uma cena e `file:código` é um arquivo.
- **Sem lista salva**, valem os prontos. Uma lista igual à pronta também não é salva, para acompanhar mudanças futuras.
- **Códigos antigos** (`balanced`, `night` e os demais) continuam aceitos, porque o aplicativo do celular pode ser mais velho que o PC.
- **Perfil com dispositivo**: os dispositivos são achados antes de qualquer mudança, para um fone desligado não deixar o perfil pela metade. A troca usa o mesmo caminho do cartão Saídas de áudio (`switch_default_endpoint`), que agora não repete a troca para o dispositivo já em uso.
- **Sons**: `sound_files.rs` guarda os caminhos em `sound-files-v1.json`, pelo mesmo cadastro das pastas de fotos (`register_path`). O som abre em outra thread, porque o comando do Painel roda na da janela. Só o teste do editor espera o Windows abrir o arquivo, para avisar quando ele não serve. O reprodutor não aparece nos controles de mídia, para um efeito não tomar o lugar da música.
- **Editor**: `gadgets-deck-list-editor.ts`, usado pelo editor de páginas, pela placa, pelas pilhas e pela aba Widgets. A pessoa nunca vê o texto salvo.
- **Contagem regressiva**: a data padrão fixa saiu do catálogo e do pacote do celular.
- **Pacote do celular** refeito. O aplicativo Android precisa ser gerado de novo para mostrar as listas próprias.
- **Conferido no contêiner**: 191 testes do `tokibi-core`, os do cadastro de sons e o editor no navegador. Falta ouvir os arquivos e trocar de dispositivo no Windows.

### Opções por cartão no Notch

- **Motivo**: era o último lugar do PC em que os widgets não tinham ajustes próprios.
- **Onde abre**: dentro do iframe, no lugar dos outros cartões. O painel `tokibi-options` não serve aqui: clicar fora do Notch da barra o fecha, e a janela do Notch de cima deixa o clique passar fora do recorte. Pelo mesmo motivo, as escolhas são botões, e não o seletor do Windows.
- **Um formulário só**: `notch-card-form.js` monta os controles no iframe e na tela de ajustes. O catálogo de opções, com os padrões, fica em `notch-card-options.ts`. O iframe recebe os campos e as cidades uma vez (`tokibi-notch-card-setup`). Sem essa mensagem, como na página avulsa, não há engrenagem.
- **O que é guardado**: só o que difere do padrão. Na aba Widgets, cada cartão aparece uma vez, e as opções ficam em `topWidgetOptions` e `bottomWidgetOptions`. Nas abas próprias, cada cartão leva as suas (`options`).
- **Caminho**: o cartão muda na hora no iframe, a janela pede `notch_card_options`, o Core confere a forma e entrega à janela principal, que valida pelo catálogo, grava e reenvia. A resposta de uma mudança anterior não desfaz a mais nova por 1,5 segundo.
- **Core**: `notch_cards.rs` só conhece três formatos de valor, com limite de tamanho. O significado fica com a tela, para uma opção nova não exigir mudança em Rust.
- **Barra**: durante o ajuste, tirar o ponteiro do painel não o fecha (`tokibi-notch-card-editing`).
- **Conferido no contêiner**: as regras do Core, o Notch de cima, o da barra, a tela de ajustes, a prévia e o editor de abas no navegador. Falta ver no Windows.

### Opções dos cartões da placa ESP32

- **Motivo**: a placa já usava opções que o editor dela não mostrava, e a Lista de tarefas não tinha como ser marcada nela.
- **Sem firmware novo**: tudo usa as famílias de cartão que a placa já desenha. A cor da Nota vai no campo de destaque, que ela já lê em qualquer cartão.
- **Tarefas**: `board_checklists` leva as tarefas, não só a contagem. `task_keys` monta as teclas, `BoardCmd::Task` diz o que o toque faz e `PanelStore::board_task` grava. As marcas ficam no mesmo arquivo das do celular, com o prefixo `BOARD_KEY` na chave, para uma limpeza de um lado não apagar as do outro.
- **Prévia**: `editor_views` acrescenta as listas da placa ao retrato da janela principal. A prévia usa os itens das opções, para acompanhar o que ainda não foi salvo. Antes, ela mostrava o ritual diário no lugar da lista.
- **Fusos**: o Core não tem a tabela de fusos. A janela principal calcula a diferença de cada um com o `Intl` e envia por `set_gadgets_board_zones` só quando algo muda, o que inclui o horário de verão.
- **Contagem sem data**: vai até o próximo Ano-Novo, em vez de pedir para definir a data.
- **Título**: aplicado no fim de `board_card`, para qualquer cartão com a opção `title`.
- **Conferido no contêiner**: 185 testes do `tokibi-core`, entre eles os novos de contagem, nota, tarefas, fusos, título e previsão por dia, o armazenamento das listas, a prévia em TypeScript com os mesmos casos e os campos do editor. Falta ver na placa.

### Opções dos widgets dentro da edição da área

- **Motivo**: era o último caminho que fechava o que a pessoa fazia e a levava à janela principal.
- **Abertura**: `desktop_edit_options` só responde à janela de edição. Ela manda o widget como o mostra, porque a janela principal pode ainda estar guardando a última mudança. O Core confere tudo com as regras das listas (`EditPick::checked`) e usa o monitor que a janela principal mandou editar.
- **Duas cópias das listas**: a edição tem a dela e envia a lista inteira a cada mudança, o que desfaria um ajuste feito no painel. Por isso, `desktop_options_update` avisa também a edição (`desktop-edit-card`), com `card` nulo quando o widget saiu. Ela troca só aquele widget, mesmo no meio de um arraste, e não reenvia nada.
- **Prateleira e Pastas no painel**: `options_card` passou a ler o cartão que o próprio painel mostra. Antes, dependia da barra ou da área estarem ligadas.
- **Abrir outra tela** pelo painel, como Rotinas, fecha a edição. Tudo já está guardado.
- **Saiu**: a mudança `options` da edição, `openBarConfig` e `selectCard`.
- **Conferido no contêiner**: 21 testes em Rust, a edição com ajuste, remoção, arraste em andamento e recusa, a janela principal e as regressões da área, da barra e da aba Widgets. Falta ver no Windows.

### Opções no próprio widget da barra de tarefas

- **Motivo**: na barra, o clique em um widget sem dados ainda abria a janela principal, em outra tela.
- **Mesma janela**: a barra usa o painel `tokibi-options`. O widget da barra não tem cartão, então o identificador dele é `bar:` mais o tipo (`bar:clock`), e o monitor vazio é a barra principal. Nenhum cartão pode ter `:` no identificador.
- **Abertura**: `taskbar_options_request` recebe o tipo do widget, o retângulo dele na janela da barra e a borda da tela. O monitor e a configuração vêm do Core. Com a barra embaixo, o painel encosta no pé da janela e cresce para cima (`end` em `OptionsSpot`).
- **Quem guarda**: a janela principal, com `changeBarWidget` e `refreshBarOptions` em `main.ts`.
- **Menu do botão direito**: `menuOf` devolve os itens do widget, e `taskbar-menu.ts` os mostra antes dos do Windows. O Conversor tem ajustes e usava o botão direito para trocar os lados, então não havia como chegar ao Configurar. Por isso, na barra, essa ação virou um item do menu nos cinco widgets que a têm.
- **Sombra**: o painel de opções, o menu e o painel suspenso da barra ficaram sem sombra e com fundo cheio. A janela cortava a sombra em linha reta, e o cartão de trás aparecia através do painel.
- **Clique perdido**: o painel suspenso é refeito a cada leitura nova. Com o botão do mouse apertado, ele agora espera.
- **Saiu**: `widget_open_settings`, o evento `widget-open-settings` e `widgetSetupScreen`. Nenhum widget leva mais à janela principal para ser configurado.
- **Conferido no contêiner**: posição nas quatro bordas (teste em Rust), 35 widgets da barra no painel, mudança e remoção na barra principal e na do monitor 2, menu, widgets ocultos, clique longo e as regressões da barra, da área e da aba Widgets. Falta ver no Windows, com mais de um monitor e escalas diferentes.

### Configurar sem sair do widget

- **Motivo**: o painel de opções dizia o que faltava, mas mandava a pessoa abrir um terminal, criar um atalho no Painel ou, sem o registro no Google, ler um arquivo do projeto.
- **Um módulo só**: `widget_setup.rs` tem os ajustes `calendar-google`, `calendar-outlook`, `github`, `claude`, `recent` e `capture`. A tela só escolhe um deles e acompanha a situação (`services/widget-setup.ts`). Cada pedido tem um número, então um ajuste cancelado não mexe no novo.
- **Agenda sem registro**: o endereço secreto do Google e o link ICS do Outlook funcionam para qualquer conta. O Core abre a página, espera a área de transferência mudar, reconhece o endereço (`copied_calendar_link`), lê o calendário e usa o nome que ele informa. Com o registro, os botões passam a abrir a entrada na conta.
- **GitHub**: `gh auth login --web` sem terminal escreve o código e espera. O Core copia o código, abre a página e aguarda o programa terminar. Ele guarda a chave; o Tokibi não a vê.
- **Claude**: os números vêm do `.claude.json`, que o Claude Code só atualiza na tela de uso. O botão abre `claude /usage` em uma pasta própria e espera a data mudar. Falta confirmar que o Claude Code aceita `/usage` como primeira mensagem; se não aceitar, o painel já diz para digitar.
- **Atalho e Coleção de apps**: a configuração guarda `open` (código do programa no menu Iniciar ou endereço `https`). No clique, a janela envia só o `id`, e o Core lê o destino do que ele mesmo guardou. O limite da configuração de um widget passou de 1.000 para 2.000 caracteres.
- **Corrigido no caminho**: `browser_login.rs` lia o pedido do navegador de uma vez só e ignorava a resposta quando ela vinha em pedaços. O teste travava em cerca de 1 a cada 10 execuções; depois, nenhuma em 30.
- **Conferido no contêiner**: os fluxos da agenda e do GitHub em Rust com programas simulados, os 42 widgets no painel, a caixa da agenda em Conexões e as regressões. Falta ver no Windows com contas reais.

### Opções no próprio widget da Área de Trabalho

- **Motivo**: a pessoa não descobria onde configurar um widget, nem por que ele estava vazio.
- **Botões ao lado do cartão**: `area-tools.ts` os mostra depois de uma pausa curta do mouse e põe do lado que tiver espaço. O recorte clicável da janela inclui os botões só enquanto aparecem.
- **Painel**: `options-window.ts` é uma janela nova, `tokibi-options`, uma por vez. A janela de widgets não recebe foco, então os campos de texto não funcionariam nela. O painel fecha com Esc, no ×, ao clicar fora ou ao trocar de janela, menos durante a entrada em uma conta pelo navegador.
- **Por que demorava ou não abria** (visto no Windows): o pedido passava pela janela principal, que repousa quando está minimizada; a janela do painel nascia a cada clique; e o pedido de fechar da abertura anterior podia fechar a nova. Além disso, o aviso de falha ficava escondido por uma regra de `area-cards.css`.
- **Agora**: o Core abre o painel com o layout que já guarda (`desktop_options_request`). A janela é carregada escondida quando os botões aparecem (`desktop_options_prepare`), só é mostrada depois de desenhar o cartão (`desktop_options_ready`) e, ao fechar, fica escondida por 2 minutos antes de devolver a memória. Cada abertura tem um número, e um aviso atrasado é ignorado. A janela principal é acordada para guardar as mudanças.
- **Botões**: 90 ms depois de entrar no cartão, com o mouse parado ou não. Antes eram 280 ms, e cada movimento recomeçava a contagem.
- **Edição da área**: a página carrega escondida enquanto o Windows minimiza os programas.
- **Quem guarda**: a janela principal, como na edição da área. O painel envia a mudança, ela valida, aplica e devolve o cartão. Tamanho sem espaço é recusado com o motivo.
- **O que falta**: `widget-guide.ts` cobre os 42 widgets, com a situação, os passos e o ajuste que cabe no painel. Os campos são os de `widget-config.ts`, e a agenda usa a caixa de Conexões.
- **Resumo do Claude e do GitHub**: ganhou `note`, para o painel separar "falta instalar" de "falta entrar".
- **Conferido no contêiner**: os 42 widgets no painel, busca de cidade, entrada na agenda, tarefa, tamanho, remoção com confirmação, painel perto da borda e da base, e as regressões da área, da barra e da aba Widgets. Falta ver a janela no Windows, com mais de um monitor e escalas diferentes.

### Entrar com o Google e a Microsoft

- **Motivo**: copiar um endereço secreto é difícil para quem só quer ver a agenda. O Windows não serve de fonte, porque o app Calendário perdeu o suporte no fim de 2024.
- **Fluxo**: `browser_login.rs` saiu do `spotify_link.rs` e atende os três serviços. O código da resposta passou a ser decodificado e recodificado, porque o Google e a Microsoft usam sinais que o Spotify não usa.
- **Contas**: `calendar_accounts.rs` guarda a chave de renovação e os calendários em `calendar-accounts-v1.json`. O Cofre não serviu: o limite dele aqui é de 2.048 bytes e a chave da Microsoft pode passar disso.
- **Leitura**: `account_calendars.rs` transforma as respostas em `AgendaEntry`, o mesmo tipo do `.ics`. Eventos recusados, cancelados e "local de trabalho" ficam de fora.
- **Nomes**: os cartões filtram pelo nome do calendário, então nomes repetidos ganham o serviço ou um número.
- **Registro do app**: vem de `.env.contas` no build (`build.rs`). Sem o código, o botão abre a página do serviço e mostra o que copiar. O passo a passo está em `docs/entrar-com-google-e-microsoft.md`.
- **Tela**: `components/calendar-accounts.ts`, a mesma caixa em Conexões e nas opções dos cartões. O evento `widget-agenda-changed` faz os widgets do computador lerem na hora.
- **Conferido no contêiner**: o fluxo inteiro em Rust com servidores simulados (recusa, permissão desmarcada, chave vencida, chave recusada no meio, duas contas, sair) e a tela com 18 situações. Falta entrar com contas reais, o que depende dos registros.

### Agenda na barra e na Área de Trabalho

- **Antes**: `next`, `dateev` e `dateag` estavam no catálogo, mas não podiam ser adicionados, e o painel da Data dizia que a agenda não estava conectada.
- **Leitura**: a mesma do Painel (`agenda_feeds.rs`). O comando `top_notch_widget_agenda` devolve o que já foi lido e deixa a atualização em segundo plano; o widget pede a cada 30 s, ou a cada 3 s enquanto um calendário não respondeu pela primeira vez. O Core continua relendo cada calendário a cada 15 min. Sem cartão salvo e sem pedido há 3 min, os eventos saem da memória.
- **Regras iguais**: `desktop-widgets/agenda.ts` usa `nextEvent`, `eventCountdown` e `dayLabel` de `panel-calls.ts`, então o computador e o celular escolhem o mesmo compromisso e escrevem o mesmo tempo.
- **Fonte só da barra**: `barFeeds` liga a agenda para o painel da Data sem ligá-la no cartão da área, que não mostra compromissos.
- **Reunião**: `widget_open_event` recebe o código do evento, nunca o endereço.
- **Destino novo**: `calendars` em `SettingsScreen` e em `widgetSetupScreen`, com a linha Calendários aberta e destacada.
- Corrigido no caminho: um título longo alargava a lista de compromissos para fora do painel da barra.
- **Conferido no contêiner**: quatro estilos, evento em andamento, de dia inteiro, de vários dias, que passa da meia-noite, só amanhã, sem eventos, sem calendário, lendo e com erro; intervalos dos pedidos, botão Entrar e ida até Conexões. As cargas do Core foram simuladas. Falta ver com um calendário real no Windows.

### Do cartão para o ajuste

- **Uma função só**: `cardSetup` (`card-setup.ts`) diz a situação do cartão e a tela onde ela se resolve. Atende 27 tipos, com as leituras ao vivo e o rascunho do Painel. Cartões cuja conta já aparece nas próprias opções não ganham a faixa; o clima ganha apenas nos destinos do computador, que não têm essas opções.
- **Atualização**: a faixa guarda o tipo e as opções que consulta (`data-gh-setup`), então `syncCardSetups` a refaz quando uma conta responde ou uma opção muda, sem mexer no resto da tela.
- **Navegação**: `openShortcuts` virou `openSettings(destino)`. Permissões e clima rolam até o trecho e o destacam. O Voltar lembra se o pedido veio da aba Widgets.
- **Barra e Área de Trabalho**: `widgetIsBlocked` separa o que o clique resolve (cidade, conta, provedor desligado, nenhuma tarefa) do que não resolve (rede e espera). O comando `widget_open_settings` não mudou; a janela principal escolhe a tela pelo id (`widgetSetupScreen`).
- **Placa**: sem cotas, o cartão vai como informação, porque o firmware escreve só "Sem cotas" na lista vazia. Não precisa regravar.
- **Conferido no contêiner**: os 22 cartões que mostram a faixa no celular, ida e volta por cada tela, a permissão em rascunho e o clique nos widgets com e sem dados. O pacote do celular foi refeito; o da versão anterior saiu idêntico ao gravado, byte a byte. O Rust compilou no Windows. Falta ver os textos na placa.

### Proporção dos widgets da área, grupo IA e GitHub

- **Limites do Claude**: anéis de 84 px no 4×1 e barras no 2×1. Sem espaço, "reinicia em 33 min" vira "em 33 min". O ícone do Claude só aparece quando não há tokens da sessão.
- **Pull requests e Esperando você**: a mesma função (`prCard`), com o título na maior letra que cabe. A ordem do detalhe é número, CI e repositório, porque o repositório pode ser cortado.
- **Contribuições**: os números usam todas as semanas lidas (até 54); o gráfico mostra as 36 mais novas, com quadrados de 10 px. Os dias seguidos aceitam o último dia ainda em zero. Dias futuros da semana atual ficam em branco.
- **Estilo Claro**: a escala de verdes agora vai do claro ao escuro (`--f-c1` a `--f-c4`).
- Saíram do CSS as regras da Prateleira antiga.
- **Conferido no contêiner**: quatro estilos, 0, 1, 2 e 4 PRs, uma e duas janelas do Claude, ano vazio, poucas semanas e os avisos de conta. Os 42 widgets estão revisados. As capturas do README em `media/readme/area-de-trabalho/` ainda mostram os cartões antigos.

### Proporção dos widgets da área, grupo Computador, parte 2

- **Listas**: Pastas favoritas e Prateleira usam a mesma função (`pathList`). As linhas dividem a altura e a vaga livre vira o tracejado de adicionar (`addZone`), que substitui o "+" do título. O "×" fica por cima do fim da linha, para o nome usar a largura toda.
- **Arquivos**: `fileBadge` mostra a extensão na cor do tipo. Sem extensão, mostra uma pasta.
- **Prateleira baixa (2×1)**: até dois arquivos com nome legível e "e mais N"; antes, um arquivo e "+N".
- **Coleção de apps**: o selo vai de 48 a 134 px conforme a quantidade. Com dois ou três apps no 2×2, o nome fica ao lado.
- **Conta-gotas**: a cor mais recente é um bloco grande com o código por cima, com a tinta de `inkOn`.
- **Emoji**: as linhas dividem os emojis por igual (7 viram 3, 2 e 2). Um visto confirma a cópia no próprio botão.
- **Área de transferência**: mostra os cinco textos que o Core guarda; o cartão parava em quatro.
- **Conversor**: `fitText` por lado. "100.000" saía do cartão.
- **Avisos**: falhas ao copiar, abrir ou recortar usam o aviso do cartão (`dw-notice`), que cabe inteiro.
- **Conferido no contêiner**: quatro estilos, listas vazias e com 1, 3 e 5 itens, e os cliques de cada cartão com o Core simulado. Seguem Web e IA.

### Proporção dos widgets da área, grupo Computador, parte 1

- **Atividade**: com CPU, RAM e GPU, o nome fica embaixo de cada anel; sem GPU, ou no cartão de uma célula, o anel usa a altura toda e leva o nome dentro.
- **Rede**: o gráfico é um SVG esticado (`preserveAspectRatio="none"`, traço com `non-scaling-stroke`) preso à base do cartão. O topo mínimo é 64 KiB/s, senão o tráfego de fundo do Windows parecia um pico.
- **Armazenamento**: as faixas dividem a altura e o espaço livre aparece quando cabe. Um disco só vira um anel no 2×2. A grade usa `minmax(0,1fr)`; antes, um nome longo alargava a coluna para fora do cartão.
- **Bateria**: número grande com a pilha desenhada no 2×1 e anel no 2×2.
- **Tocando agora**: saiu o rótulo. O título usa `fitText` ao lado da capa. Sem duração, como em rádio, a linha do tempo some e a capa e os botões crescem. Sem capa, aparece uma nota musical.
- `f-ring` centraliza número e legenda juntos (`align-content: center`).
- **Conferido no contêiner**: quatro estilos, com e sem GPU, com e sem bateria, de 0 a 5 discos, 100%, sem mídia, título longo e sem duração. Falta a parte 2: apps, pastas, arquivos e ferramentas.

### Proporção dos widgets da área, grupo Clima

- **Clima agora**: no 2×2 a letra da temperatura cai de 72 para 56 px com três algarismos ou sinal de menos, para o desenho continuar grande. O nome da cidade fica em uma linha, com reticências.
- **Condições**: a descrição do catálogo prometia chance de chuva e o cartão não mostrava. Agora são quatro blocos (sensação, chuva, vento e umidade), a régua do índice UV com as faixas da OMS e o arco do sol. A posição do sol usa a hora da cidade que vem na previsão, não a do PC. À noite ou sem os horários, só o arco vazio.
- **Previsão**: os dias viraram blocos de canto arredondado; as pílulas ovais desperdiçavam os lados.
- **Sem previsão**: o motivo (escolher a cidade, sem conexão, buscando) aparece ao lado de um desenho, no meio do cartão.
- **Conferido no contêiner**: quatro estilos, Celsius, Fahrenheit com três algarismos, temperaturas negativas, cidade longa, dados ausentes e os três avisos. Seguem Computador, Web e IA.

### Proporção dos widgets da área, grupo Pessoal

- **Tamanho da letra**: `fitText` (`area-face-kit.ts`) mede o texto numa régua fora da tela e devolve a maior letra em que ele cabe sem partir palavras. Não depende do layout, então vale para cartão escondido. Se nem a menor couber, `clampStyle` corta com reticências.
- **Post-it**: saiu o rótulo. A letra vai de 40 a 12,5 px; nota curta de uma linha fica centralizada e listas tentam manter cada item em uma linha.
- **Lista de tarefas**: as linhas dividem a altura do cartão. Com poucas tarefas, o anel do progresso ocupa o que sobraria; com muitas, vira uma barra fina. "Atrasada" vai para baixo do título quando há altura.
- **Companion**: o pet tem cerca de 50 px num palco de 128, por isso ficava minúsculo. `mountCompanion` aceita a área do cartão e recorta o palco com ampliação inteira (3× no 2×2, 2× no 1×1), para os pixels ficarem iguais. Deitado, o palco se desloca para o corpo ficar no meio. O chicote pode passar da borda do cartão.
- **Conferido no contêiner**: quatro estilos, de 0 a 12 tarefas, notas vazias e no limite de 200 letras, de 0 a 20 copos, ovo e pet em pé, deitado e com chicote, com a arte real. Seguem Clima e Céu, Computador, Web e IA.

### Menu do botão direito na barra

- No espaço livre a janela é do Tokibi, então o clique não chegava ao Explorer. Os vãos entre as molduras não eram de ninguém e caíam na área de trabalho. O recorte agora inclui a faixa inteira (`preview`); os ícones e o relógio continuam por cima, com o Explorer e os menus dele.
- `taskbar-menu.ts` monta os dois itens do Windows 11 (22H2 em diante). Reaproveita o vigia do Notch (`taskbar_notch_bounds`) para fechar com um clique em outra janela. Widgets que já usam o botão direito, como a Água, continuam com o deles.
- Duas ações novas na lista fechada: `taskmanager`, pelo caminho completo em `System32`, e `taskbarsettings`.
- Não repassei o clique ao Explorer de propósito: o fundo XAML dele fica oculto durante a sessão, e abrir o menu original exigiria desfazer o recorte e simular o mouse.
- Conferido no contêiner, nos quatro formatos, nos dois tipos de barra e nas quatro bordas. Falta confirmar no Windows.

### Ícone da barra cortado ao meio

- **Sintoma**: o último ícone aparecia pela metade, com o bloco do Mosaico inteiro atrás. O corte era no recorte aplicado às janelas do Explorer.
- **Causa provável**: a barra centralizada anda meio botão quando entra um ícone. `OriginalRegion::capture` só reconhecia a sobra de uma sessão morta se a barra e a ilha XAML estivessem com o mesmo recorte. Com a sessão morta no meio da restauração, uma ficava livre e a outra não. A sobra virava o recorte "original", cortava todo ícone que entrasse depois e ainda voltava para o Explorer ao fechar.
- **Correção**: qualquer recorte parcial em uma das duas janelas conta como sobra (`region_misses`). Se um recorte guardado esconder um controle visível no meio da sessão, ele é descartado. Sem mudança nos ícones, o auxiliar confere o recorte real uma vez por segundo e refaz se algo o trocou.
- **Conferido**: simulação das funções reais com janelas falsas, em seis estados iniciais. Os três com sobra parcial falhavam antes. Falta confirmar no Windows.

### Barra e widgets em mais de um monitor

- **Formato**: as barras complementares vão sempre de ponta a ponta. O Core manda `taskbarFill` e, no Mosaico, mantém o formato, porque ele tem cores e blocos próprios. Enseada e Prisma só mudam o contorno e viram Obsidiana. `surface_settings` cuida disso e tira a divisão dos ícones, que só existe na barra principal. O relógio do Windows ganha um bloco escuro sobre a faixa clara, senão o texto branco não aparece. O texto não se move, então o bloco é que se ajusta a ele: mesma altura e cantos dos widgets, 4 px de margem em cima, embaixo e no fim da barra. A prévia da lista segue a mesma regra (`barLookOf`).
- **Fim da barra complementar**: sem o relógio do Windows, a barra tem um só grupo. `taskbar-window.ts` só trata o último grupo como bandeja se ele estiver separado dos ícones e encostado no fim. O relógio também saiu dos blocos do Mosaico.
- **Lista por monitor**: `taskbarMonitorWidgets` guarda uma lista por nome de monitor (`\\.\DISPLAY2`, o mesmo da área). `taskbarWidgets` continua sendo a da barra principal, seja qual for o monitor dela. Monitor sem entrada fica sem widgets.
- **De onde vem o monitor**: o Core associa cada janela complementar ao monitor pela posição medida (`SurfaceMonitors`), nunca pelo que a página informa. Ordem, ajustes, caminhos e o botão **+** levam esse monitor até a janela principal.
- **Arraste entre monitores**: a janela de origem continua com o mouse capturado e só avisa o cartão e o ponto segurado. O Core lê o ponteiro, acha o monitor, calcula a célula livre mais próxima e manda o desenho para a janela de lá (`area-carry.ts`). Se o destino ainda não tem widgets, a janela dele abre na hora e fecha se o cartão não ficar.
- **Uma janela recebia os avisos da outra**: o `listen` do Tauri sem `target` ouve qualquer destino, mesmo quando o Core usa `emit_to` para uma janela só. Com widgets em dois monitores, a tela 1 mostrava os da tela 2 e o cartão arrastado aparecia nas duas. `area-window.ts` agora informa o próprio rótulo em todos os avisos, como a barra já fazia. Toda janela que existe em mais de uma cópia precisa disso.
- **Marca do arraste**: com o CSS enxuto das janelas de widgets, a marca tracejada tinha perdido a posição e ficava no canto. As regras dela agora estão em `area-window.css`.
- **Monitores ligados depois**: as telas da Área de Trabalho leem os monitores de novo ao abrir.
- **Conferido no contêiner**: barra contínua com e sem relógio; listas separadas; e o arraste com duas janelas abertas ao mesmo tempo, com a entrega de avisos igual à do Tauri: ida, volta, passeio, tela que fica vazia e tela que ainda não tinha widgets. Os testes do Rust rodaram com versões simuladas do Tauri e do Windows. Falta confirmar com dois monitores de verdade.

## 2026-12-23

### Consumo de memória, primeira parte

- **Janela principal na bandeja**: o Tauri desfez a correção que avisava o WebView2 ao esconder a janela (piscava branco), então `document.hidden` ficava `false` e a página seguia animando. O novo `main_rest.rs` marca o WebView2 como invisível e usa `MemoryUsageTargetLevel` baixo ao esconder ou minimizar. Todo ponto que mostra a janela chama `main_rest::wake` antes de `show`.
- **Dependências**: `webview2-com 0.39.1` e `windows-core 0.62.2` viraram dependências diretas, nas versões que o Tauri já trazia. Atualize as duas junto com o Tauri.
- **Pet**: `deck-pet.ts` pedia nove folhas de até 13,4 MB e 36 camadas de efeito ao importar (208 MB depois de abertas). `lazy-images.ts` abre cada uma no primeiro desenho e fecha após 45 s parada. Usa `ImageBitmap` porque soltar um `<img>` não basta: o Chromium guarda a imagem aberta no cache dele até faltar memória.
- **Placa**: com a janela escondida, o navegador atrasa `setInterval` para até 1 min. Depois que a placa fala pela primeira vez, `steady-timer.ts` mantém a troca do pet a cada 1,5 s por um worker.
- **Janelas de widgets**: usam `surface.html` e `area-surface.css` (65 KB no lugar de 407 KB). O `backdrop-filter` saiu porque não há nada da própria janela atrás dos cartões.
- **Papel de parede**: a Enseada escurece com uma camada preta no lugar de `filter: brightness()`, com diferença máxima de 1 nível por cor. O filtro fica só acima de 76% de intensidade. O host pede memória baixa após 10 s coberto.
- **Medido no contêiner (Chrome, compilação minificada)**: página principal após abrir a tela do pet e sair, de 149 a 181 MB para 81 a 104 MB; cada janela de widgets, de 50 para 40 MB. O efeito na bandeja depende do WebView2 e ainda não foi medido no Windows.
- **Como medir no Windows**: `tools/medir-memoria.ps1` soma a memória privada por parte, inclusive os processos de vídeo e serviços que o filtro do Gerenciador de Tarefas esconde.
- **Próximos candidatos**: janelas de widgets do tamanho dos cartões em vez do monitor inteiro, e um só processo de vídeo para o app e o papel de parede.

### Widgets de Tempo ocupando o cartão

- Primeira parte da revisão de proporção dos cartões da área de trabalho: relógio, analógico, mundiais, data, mês, próximo evento, data com agenda, progresso, contagem, pomodoro, timer e cronômetro, em todos os tamanhos.
- `f-fill` distribui o conteúdo pela altura toda; `ring` aceita espessura e uma marca abaixo do texto; `roundButton` aceita tamanho; `wideButton` é o botão largo do cronômetro.
- A prévia da aba Widgets usa `CARD_PREVIEW_BOX` (tamanho real) e o estilo do monitor escolhido (`cardStyle` no editor).
- Conferido nos quatro estilos: nada passa da margem do cartão, e só nomes longos são cortados com reticências. Faltam os grupos Pessoal, Clima, Computador, Web e IA.

### Tocando agora com as cores da capa

- `area-cover.ts` reduz a capa a 10×10 pontos, puxa cada um para a cor mais marcante, limita o claro (texto branco com contraste acima de 4,5 para 1) e estica o resultado desfocado no cartão. Guarda até quatro capas e faz a conta uma vez por capa.
- Vale só no estilo Colorido, nos tamanhos 2×2 e 4×1. Sem capa, ou com capa que não abre, fica a cor da paleta.

### Cor própria dos cartões no estilo Colorido

- **Causa**: `mountAreaCards.update` reescrevia `style.cssText` com a posição e apagava `--cg`, `--f-pad` e as cores do Post-it. Como o conteúdo não tinha mudado, `paint` não as punha de volta. Só escapavam os cartões que se redesenham sempre, como Tocando agora. Agora só a posição e o tamanho são alterados.
- **Paleta**: as cores saíram dos arquivos `area-faces-*.ts` e ficam em `area-palette.ts`, com uma cor por widget e uma por condição do tempo.
- Os prints de `media/readme/area-de-trabalho/widgets-na-area-estilos.png` foram tirados com a falha (Água, Clima e GitHub em cinza) e precisam ser refeitos antes da próxima release.

### Nuvem única nos grupos da Enseada do Sonho

- O `reactive-terrain.js` recortava o grupo pela costa: nuvem no mar e uma mancha de terra (`drawLagoonGround`) no continente. Agora desenha só a nuvem, em qualquer lugar.
- Eram três desenhos de nuvem misturados conforme a proporção do grupo, e no meio do caminho os dois ficavam apagados. Ficou um só, esticado para cobrir os ícones. Vila da Virada e Natal em São Paulo não mudaram.
- O `lagoon-shore.js` ficou sem uso, mas continua no `.csproj` do host. Pode sair em uma limpeza futura.

### Prévia do celular na aba Widgets

- Saiu a escolha entre **Só o widget** e **Tela inteira**. O destino Celular tem uma prévia só, em um celular deitado de 780×360, reduzida inteira. Antes, a grade encolhia o espaço do widget, e os mais baixos, como Clima, mostravam apenas o nome.

### Sombra nas pontas dos cartões

- O recorte da janela é o retângulo do cartão, e a sombra externa aparecia só entre o canto redondo e esse retângulo. Na área de trabalho, os cartões ficam com o brilho interno; a sombra volta durante o arraste, quando a janela não está recortada. O Relógio, sem fundo, ganhou margem e uma sombra de texto menor.
- Medido em um navegador com fundo transparente: os 39 widgets disponíveis, em todos os tamanhos e nos quatro estilos, tinham sombra nas pontas; depois do ajuste, nenhum.

### Camada dos widgets e Prateleira

- Os widgets subiam por cima dos aplicativos. Um clique no cartão dá foco ao WebView, e o Windows leva a janela inteira para a frente. A conferência de 3 segundos só olhava se os ícones estavam abaixo. Agora um filtro de `WM_WINDOWPOSCHANGING` recusa qualquer mudança de camada que não venha de `stack_above_desktop`, e a conferência também procura aplicativos entre a janela e os ícones.
- `widget_paths.rs` cuida da escolha de arquivos e pastas no próprio widget, na área e na barra. O widget pede a janela do Windows ou informa a posição do item a tirar, sem nunca mandar um caminho. A janela principal valida de novo em `editPaths` e guarda.
- As janelas de widgets passaram a aceitar arquivos soltos pelo tratamento nativo do Tauri. O cartão é achado no Core pela posição do ponteiro, com as mesmas medidas de `area-model.ts`.
- Conferido fora do Windows: a janela da área e a principal em um navegador, com respostas simuladas do Core.

### Ajustes da aba Widgets e da área de trabalho

- O botão **+** dos grupos não apareceu no primeiro teste porque o host em C# só é compilado no início do `npm run tauri:dev`. Com o comando já aberto, a interface e o Core se atualizam, mas o host continua antigo.
- A faixa branca era a barra de título nativa. A janela dos widgets cobre o monitor inteiro e tem um recorte por cartão. Com recorte, o Windows volta a pintar a moldura clássica, visível nos cartões que ficam nos primeiros 31 pixels da tela. `remove_native_frame` troca o estilo para `WS_POPUP`, como a barra já fazia, e confere a cada 3 segundos.
- `area-drag.ts` cuida do arraste. Enquanto ele dura, o recorte vira o monitor inteiro, para o cartão não sumir ao sair do lugar. O Core confere o cartão e o espaço em `desktop_area_move`, e a janela principal salva.
- A aba Widgets tinha dois menus de destino, o filtro e as abas da prévia. Ficou um só, no estilo das abas, que troca a lista e a prévia juntas. A busca sem resultado indica em quais outros lugares o widget existe. Descartar e Salvar somem nos destinos que gravam na hora.
- Corrigido: **Adicionar widget**, na seção da barra, tinha ficado sem ação com a saída da Galeria.
- Conferido fora do Windows: a janela da área e a principal em um navegador, com mouse simulado. Falta compilar o Core e o host e testar no Explorer.

### Aba Widgets e nome do grupo na área de trabalho

- Havia três catálogos: o do Painel (133 cartões), a Galeria da Área de Trabalho (42) e o do Notch (13). `components/widget-destinations.ts` junta os três em 144 entradas. O campo `origin` do catálogo do computador faz a ligação com o cartão do Painel, e 11 widgets sem equivalente ganharam entrada própria.
- A aba reaproveita o Mapa de widgets, com filtro por destino. As opções da barra e da área são o mesmo painel da antiga Galeria, montado dentro dela pela ponte `WidgetPlacementBridge`. O filtro por onda de desenvolvimento saiu da tela.
- Barra, área e Notch gravam na hora. Celular e placa continuam no rascunho do Painel, por isso Descartar e Salvar aparecem no título da aba.
- `GroupTitleOverlay.cs` mostra o botão e o campo de nome em janelas próprias do host, porque a cena fica atrás dos ícones e não recebe o mouse. Quem guarda o nome é a janela principal, no mesmo lugar de Ambientes.
- A chave do grupo vem do conjunto exato de ícones, então incluir um ícone mudava a chave e o título sumia. O renderizador passou a levar o nome para o grupo que ficou com pelo menos metade dos ícones. Se a mudança acontecer com o Tokibi fechado, o campo sugere o nome mais próximo.
- Conferido fora do Windows: a cena do wallpaper e a janela principal inteira em um navegador, com dados simulados. Falta compilar o host em C# e o Core e testar o botão no Explorer.

### Aba Conexões no Painel

- Segundo item do levantamento de configurações. A aba monta as mesmas caixas de conta das opções dos cartões, a partir do catálogo, então não há um segundo formulário para manter. Cada caixa avisa com o evento `gh-connection-changed` quando o PC guarda ou esquece uma conta.
- `connections.rs` reúne a lista do que está guardado (`get_gadgets_connections`) e o teste de cada conta (`test_gadgets_connection`). Os dois comandos só respondem à janela principal e não devolvem senha, chave ou endereço.
- O teste não depende de cartão salvo. No Discord, ele também pede a autorização e a guarda. As câmeras são testadas ao mesmo tempo, e o resultado diz quais não responderam.
- A situação informada por um cartão em uso tem prioridade sobre o último teste. A lista é relida a cada 4 segundos só com a aba na tela, porque a autorização do Spotify e a do Plex terminam no navegador.
- As permissões do PC mudaram de Geral › Dispositivos para Conexões, e os avisos dos cartões passaram a citar o lugar novo. As chaves de configuração são as mesmas.
- Conferido fora do Windows: 180 testes do Core; testes de OBS, Discord, Spotify, Plex e Steam com servidores simulados; a aba em um navegador, com conexão, teste, esquecimento, digitação preservada, permissões e tela estreita. Falta compilar e testar no Windows com contas reais.

### Clima único no app

- Primeiro item do levantamento de configurações. O motor `weather_engine.rs` passou a ser a única fonte da cidade, da unidade e do modelo. O Notch, a barra e a Área de Trabalho leem e trocam a cidade por ele, com as ações `current`, `choose` e `locate` de `top_notch_weather`. A versão continua `0.8.0`, ainda sem publicação.
- A chave `tokibi-top-notch-weather-city`, do armazenamento local, é lida uma última vez: se o app estava no automático, a cidade antiga do Notch vira a do app. Uma cidade já escolhida no Painel tem preferência.
- O aviso `tokibi-weather-place` vai a todas as janelas sem dados. Cada uma relê a cidade pelo próprio comando e só busca a previsão se algo mudou.
- Um relógio de 15 segundos confere se a previsão venceu (20 minutos) enquanto houver cartão salvo que a mostre. Depois de falhas seguidas, a espera cresce de 15 segundos a 15 minutos.
- Se a localização pela internet falhar, vale a última cidade conhecida. Se o modelo não cobrir a cidade, vale o automático.
- Corrigido: com alterações pendentes no Painel, trocar a cidade e depois salvar devolvia a cidade antiga. O rascunho agora acompanha o clima em vigor.
- O tipo de opção `weather-link` monta a caixa de cidade nos cinco cartões, no editor do celular e no da placa (que não tem Condições do ar).
- Conferido fora do Windows: 180 testes do Core; o motor com um servidor simulado (sem internet ao abrir, nova tentativa, atualização, falha isolada, leitura velha, troca de cidade e modelo sem cobertura); barra, Notch, caixa de opções, salvamento, textos e placa em um navegador. Falta compilar e testar no Windows.

### Levantamento de configurações das Ondas 1 a 3

- `docs/levantamento-configuracoes.md` lista os 133 cartões, onde cada um se configura, o que a placa e o PC oferecem e as lacunas. Só documentação; a versão não muda.
- O clima do Painel e o do Notch guardam cidades separadas. O do Painel não tenta de novo depois de uma falha na abertura nem se atualiza sozinho, e o cartão pequeno não mostra o motivo.
- Próximo passo sugerido: unificar o clima (feito no lote acima) e criar a aba Conexões no Painel.

### Oitavo lote da Onda 3 do Painel, parte 4

- Amigos da Steam e Atividade de amigos deixaram de mostrar exemplos fixos. Eram os últimos: nenhum dos 133 tipos do catálogo usa mais o cartão genérico, e `renderExtendedCatalogWidgetHtml` foi removida. A versão continua `0.8.0`, ainda sem publicação.
- `steam_friends.rs`, no Core, interpreta o perfil, ordena os amigos e tira os eventos da diferença entre duas leituras. No host, o arquivo de mesmo nome consulta a Web API: situação a cada 30 segundos, lista de amigos a cada hora.
- A conta vem de `ActiveUser`, no Registro da Steam. O SteamID dos amigos não sai do host; as telas recebem um código próprio.
- Os retratos são baixados pelo PC e entregues pela rota de imagens.
- `cargo check` passou no Windows com os lotes 6 a 8.3, com um aviso em `pc_audio.rs` sobre `fetch_update`. A contagem de ouvintes foi reescrita sem essa função.
- Conferido fora do Windows: 179 testes do Core; a Steam com um servidor simulado, incluindo chave recusada, perfil inexistente, lista privada e troca de conta; 34 verificações de tela. Falta compilar esta parte e testar com uma conta real.

### Oitavo lote da Onda 3 do Painel, parte 3

- Rádio, Fila e Favoritos do Spotify, Fila e Playlists do Plex e Ouvir o áudio do PC deixaram de mostrar exemplos fixos. A versão continua `0.8.0`, ainda sem publicação.
- `music_cards.rs`, no Core, reúne as regras comuns ao Windows e à placa. O comando novo é `Music`.
- `radio_player.rs` usa o `MediaPlayer` do Windows. Foi preciso ligar `Media_Core` e `Media_Playback` na crate `windows`; o `Cargo.lock` não muda.
- `spotify_link.rs` autoriza com PKCE, sem Client Secret, e recebe a resposta em uma porta local aberta só durante o pedido. A chave de renovação pode mudar a cada uso, então uma trava impede duas renovações juntas.
- A API do Spotify mudou em 2026: salvar uma faixa passou de `/me/tracks` para `/me/library`, e o modo de desenvolvimento virou o nível Personal, que é para uso pessoal.
- `plex_link.rs` entra na conta por um código no navegador, escolhe o primeiro servidor que responde e fala com os players através dele. O player recebe uma chave temporária. Os comandos dos players não estão na documentação oficial consultada; seguem o que outros clientes usam e precisam de um teste real.
- `pc_audio.rs` captura a saída padrão em PCM de 16 bits, e `GET /api/listen` a envia enquanto o cartão autorizar. No Android, `PcSound` toca com `AudioTrack`; no navegador, `listen.ts` agenda os trechos.
- `https_request`, em `weather_engine.rs`, passou a aceitar o verbo da chamada.
- Corrigido: a lista de rotas do celular pareado por QR não tinha `/api/image`, `/api/touch` nem `/api/hold`. As imagens não apareciam, e o toque e a trava de página eram recusados.
- Conferido fora do Windows: 176 testes do Core; Spotify e Plex com servidores simulados, incluindo autorização, troca de chave, fila e playlist; 80 verificações de tela e a escuta no navegador e com a ponte do Android simulada. Falta compilar o Rust e o Kotlin e testar com contas, players, estações e celulares reais.

### Oitavo lote da Onda 3 do Painel, parte 2

- Home Assistant, Câmera, Pad MIDI, Pad OSC, Mixer externo, HTML personalizado e Computadores deixaram de mostrar exemplos fixos. A versão continua `0.8.0`, ainda sem publicação.
- `device_cards.rs`, no Core, reúne as regras comuns ao Windows e à placa: endereços aceitos, serviços do Home Assistant, leitura das linhas MIDI e OSC e o que cada cartão pode comandar. O comando novo é `Device`, com o cartão, a ação, o item e o nível.
- `lan_http.rs` faz as chamadas a aparelhos da casa. Sem cifra, o endereço resolvido precisa ser da rede local. Redirecionamentos não são seguidos. `https_call`, em `weather_engine.rs`, passou a aceitar porta e cabeçalhos.
- O Home Assistant é lido a cada 5 segundos, uma chamada por entidade até oito, ou a lista inteira acima disso. Um certificado próprio, que o Windows não reconhece, não é aceito em https.
- A câmera reaproveita a rota de imagens. Foto e MJPEG são lidos direto; RTSP e câmeras com senha por desafio usam o ffmpeg, se estiver no `PATH`.
- MIDI usa a `winmm` do Windows. A saída fica aberta entre os toques e é liberada quando não há mais cartão. O Tokibi não escuta MIDI nem OSC, então o mixer não acompanha mudanças feitas no outro programa.
- O código do HTML personalizado roda em `card-frame.html`, um quadro sem a origem da página e com uma política que bloqueia a rede. O limite dessa opção subiu para 8.000 caracteres. As telas são redesenhadas sem recarregar o quadro quando o navegador tem `moveBefore`.
- Computadores vale só no aplicativo Android. No navegador, a política de segurança só permite falar com o PC que abriu a página.
- Conferido fora do Windows: 172 testes do Core; Home Assistant, câmera e OSC com servidores simulados; os sete cartões no Painel, no Companion e no aplicativo com uma ponte simulada. Falta compilar no Windows e testar com aparelhos reais, saída MIDI e placa.

### Oitavo lote da Onda 3 do Painel, parte 1

- O lote de contas e aparelhos tinha 20 cartões e foi dividido em quatro partes. A primeira traz os que usam programas deste PC: Docker, Workflows do GitHub e Todos os aplicativos.
- Criado `tool_process.rs`, que executa um programa conhecido sem shell, sem janela, com prazo e limite de resposta. O gráfico de contribuições do GitHub passou a usá-lo no lugar da cópia própria.
- `tool_cards.rs` lê o Docker (ou o Podman) a cada 15 segundos, os workflows a cada 90 segundos (20 com algum em execução) e o menu Iniciar a cada 10 minutos, só com um cartão salvo que use o dado.
- Os argumentos não levam texto livre. Repositório, arquivo e ramo têm formato conferido e não podem começar com hífen, para não virarem opções do programa. O container e o aplicativo precisam estar na última lista lida pelo host.
- Os aplicativos vêm do `Get-StartApps`, com um comando fixo, porque ele inclui os da Microsoft Store. As telas recebem o nome e um código, e não o endereço do aplicativo.
- O aviso às telas depois de um comando em segundo plano virou `card_notifier`, comum aos cartões de comandos.
- A busca de aplicativos filtra o que já está desenhado, e o cartão não é montado de novo enquanto ela está em uso, para o teclado do celular não fechar.
- Criado `state/panel-tools.ts`. Os exemplos inventados dos três cartões foram removidos.
- Passaram os 167 testes do Core com o substituto local do `serde`, os 3 testes do host e um ciclo com Docker e GitHub CLI simulados, 34 verificações de tela, as interações do editor e do celular e os testes dos lotes anteriores.
- Pendentes: `cargo check` no Windows e o uso com o Docker, o GitHub e o menu Iniciar reais.

### Sétimo lote da Onda 3 do Painel

- Criado `calendar_feeds.rs` no Core com um leitor iCalendar próprio: repetições, exceções, ocorrências alteradas, dia inteiro e fusos com horário de verão. Uma regra de repetição que ele não entende mostra só a primeira data, para nenhum evento aparecer no dia errado.
- `agenda_feeds.rs` lê os calendários a cada 15 minutos, só com um cartão salvo que use a agenda. O endereço secreto fica em `calendars-v1.json`, cifrado com a DPAPI, e não volta para as telas. O calendário é público só para quem tem o endereço, então ele é tratado como senha.
- Os eventos levam às telas apenas a informação de que existe um link. O host abre o endereço, e somente dos serviços de reunião conhecidos. `open_meeting_url` existe porque os convites do Teams passam do limite de 260 caracteres dos atalhos.
- Criado `discord_link.rs`, um cliente da API local do Discord. O Discord restringe essa API aos aplicativos aprovados e aos testadores de cada aplicativo, por isso a pessoa cria o próprio no portal. O segredo e a renovação ficam no Cofre do Windows.
- O pipe do Discord é consultado com `PeekNamedPipe` antes de cada leitura, porque uma leitura parada travaria a escrita. Uma recusa não se repete sozinha, para a janela de autorização não voltar sem ninguém pedir.
- Controles de reunião e do Discord enviam os atalhos padrão à janela aberta e devolvem o foco à anterior. Compartilhar e Sair deixam o foco na reunião, porque ela abre uma escolha.
- Perfis de reunião guardam o microfone e o volume de antes. Trocar de perfil no meio não perde esse estado. O perfil em uso fica só na memória.
- `https_get_public` ganhou um irmão para enviar formulários, usado apenas com `discord.com`.
- `GadgetsDeckCommandV1::Call` reúne as ações, e `state/panel-calls.ts` monta os seis cartões. Os exemplos inventados deles e o cartão "Em breve" da Agenda foram removidos.
- `windows-sys` ganhou os recursos de pipe, horário e WinHTTP, sem dependência nova.
- Passaram os 164 testes do Core com o substituto local do `serde`, um ciclo completo com um Discord simulado, o cadastro de calendários e os perfis fora do Windows, 64 verificações de tela, as interações do editor e do celular e os testes dos lotes anteriores.
- Pendentes: `cargo check` no Windows, um calendário real do Google e do Outlook, o Discord real e os atalhos no Teams, no Zoom e no Meet.

### Sexto lote da Onda 3 do Painel

- Criado `remote_input.rs` com o mouse do Trackpad. O arraste tem prazo: sem pedidos do celular por 1,5 segundo, o botão é solto sozinho. O botão principal segue a inversão configurada no Windows.
- `POST /api/pointer` é a única rota que mantém a conexão aberta, por até 5 segundos sem uso. Cada pedido repete todas as conferências, inclusive a do cartão salvo. O sucesso não entra no histórico nem atualiza as telas. As conexões do servidor passaram a usar `TCP_NODELAY`.
- No Android, o trackpad usa uma fábrica TLS própria, presa ao SHA-256 confirmado, porque o sistema só reaproveita conexões feitas pela mesma fábrica. As outras rotas continuam como antes.
- O Companion junta os movimentos enquanto o pedido anterior está em viagem, em `trackpad.ts`. Os gestos são mover, clicar, clique direito e rolagem com dois dedos, segurar para arrastar e a barra lateral.
- O Ditado usa o `SpeechRecognizer` do Android, em `dictation.ts` e `MainActivity.kt`. O microfone fecha quando o app sai da tela. O modo sem internet nunca troca para o serviço que usa a rede. No navegador, o texto vem do teclado do aparelho; no Painel e na placa, o botão abre o ditado do Windows.
- O texto ditado chega ao host em uma linha, sem teclas de controle e com até 1.000 caracteres. Só a opção do cartão acrescenta o Enter.
- Criado `service_control.rs`. O Tokibi não pede administrador: quando o Windows recusa, o cartão explica. O editor lista os serviços por `list_gadgets_pc_services`, e as telas recebem só os escolhidos.
- Trackpad e Ditado usam a permissão geral `allowTrackpadOptIn`, agora com o texto "mouse e ditado", e o controle do cartão. Os exemplos inventados dos três cartões foram removidos em favor de `state/panel-input.ts`.
- O app Android passou a `0.1.8` (código 15). `windows-sys` ganhou o recurso `Win32_System_Services`, sem dependência nova.
- Passaram os 152 testes do Core com o substituto local do `serde`, o mouse e os serviços contra uma API do Windows simulada, 34 verificações de tela, os gestos com toque simulado no Chrome e os testes dos lotes anteriores.
- Pendentes: `cargo check` e `cargo test` no Windows, a compilação do APK e o uso real do trackpad por USB e Wi-Fi, do ditado e dos serviços.

### Compilação dos cinco lotes da Onda 3

- `cargo check --offline --locked` passou no Windows, sem avisos, com as correções da revisão da `0.7.0` e os cinco lotes da Onda 3.
- O único erro foi o limite de campos de `json!` no resumo do sistema enviado ao Companion, que chegou a 42. O áudio passou para um bloco próprio, sem mudar os dados enviados.
- A compilação deixa de ser pendência dos lotes abaixo. Continuam pendentes os testes do host no Windows, o APK, o firmware e o uso com aparelhos, OBS, internet, fotos e scripts reais.

### Quinto lote da Onda 3 do Painel

- Criado `pc_commands.rs` com scripts, trechos e energia, e `process_control.rs` com o fechamento de programas. As regras de autorização estão em `tokibi-core/src/pc_cards.rs`.
- Nenhum texto vindo da WebView ou da rede vira comando. O script é escolhido na janela do Windows, e o host guarda o caminho e o SHA-256. A conferência e a execução usam o arquivo aberto sem permissão de gravação, para ele não ser trocado no meio.
- Scripts rodam sem janela, sem entrada e sem perfil do PowerShell. O limite é de 15 minutos no Pad e de 30 segundos no cartão Comando. As telas recebem os últimos 1.500 caracteres da saída, e só dos scripts usados por um cartão liberado.
- Os trechos usam a DPAPI, em `pc-commands-v1.json`. O texto não volta para a interface depois de salvo.
- `GadgetsDeckCommandV1::Pc` reúne as ações. Energia e processos usam as permissões gerais que já existiam. Scripts e trechos exigem o controle ligado e o item marcado no cartão.
- A janela de arquivos do lote de imagens passou para `native_dialog.rs`, usado também pelos scripts.
- Criado `state/panel-pc.ts`. Os exemplos inventados dos cinco cartões foram removidos, e Processos ganhou o botão de fechar.
- Serviços, Trackpad e Ditado passaram para o próximo lote: Serviços depende de administrador, e os outros dois precisam de um canal de entrada contínua e de código novo no Android.
- Passaram os 150 testes do Core com o substituto local do `serde`, um ciclo completo do host fora do Windows com scripts `sh`, 41 verificações de tela, 10 de interação e as dos lotes anteriores.
- Pendentes: `cargo check` no Windows e, no PC, a execução de `.ps1` e `.bat`, a cifra dos trechos, a digitação, o fechamento de programas e as ações de energia.

### Quarto lote da Onda 3 do Painel

- Criado `obs_link.rs` com um cliente `obs-websocket` 5 próprio, sem biblioteca nova. A conexão vai sempre para `127.0.0.1` e só existe enquanto um cartão salvo ou a regra `obs-live` a usa.
- A porta e a senha ficam no Cofre do Windows, gravadas por `set_gadgets_obs_connection`. A senha responde a um desafio e não trafega. Depois de uma recusa, a nova tentativa espera um minuto.
- O estado é lido em dois lotes e atualizado pelos eventos do OBS, no máximo a cada 250 ms. As telas recebem nomes limpos, e o host converte cada um no nome original antes de enviar um comando.
- `GadgetsDeckCommandV1::Obs` exige um cartão salvo, com o controle ligado, e só aceita as ações desse tipo de cartão. As regras comuns estão em `tokibi-core/src/obs_cards.rs`.
- Criado `state/panel-obs.ts`, usado pelo Painel, pelo Companion, pelo Smart Stack e pelo espelho da placa. Os exemplos inventados dos oito cartões foram removidos.
- O segundo toque deixou de ser exclusivo da Steam e passou a valer para qualquer comando com `data-pw-confirm`. Na placa, que não pede confirmação, a transmissão ficou de fora.
- O controle do cartão OBS Studio vinha ligado por padrão no catálogo e passou a vir desligado, como nos outros sete.
- Passaram os 146 testes do Core com o substituto local do `serde`, 3 testes do host e um ciclo completo com um servidor que simula o OBS, 121 verificações de tela, 5 de interação e as dos lotes anteriores.
- Pendentes: `cargo check` no Windows, a gravação da senha no Cofre, o teste com o OBS real, o APK e a conferência na placa.

### Terceiro lote da Onda 3 do Painel

- Criado `card_images.rs` no host, com as regras comuns em `tokibi-core/src/card_images.rs`. O estado do Hub leva só origem, identificador e situação de cada imagem. Os bytes saem por `GET /api/image/<id>`, com a mesma autenticação das outras rotas, e pelo comando `get_gadgets_card_image`.
- A pasta do Porta-retrato é escolhida na janela do Windows por `pick_gadgets_photo_folder`. O caminho fica em `photo-folders-v1.json`, e o cartão guarda só `Nome | código`. Um código desconhecido nunca vira leitura de disco.
- Toda imagem é decodificada pelo Windows e gravada de novo como JPEG, com até 1.280 px e 560 KiB. Isso aplica a rotação da câmera, descarta os metadados e respeita o limite de 1 MiB do app Android.
- A foto da vez sai do relógio, então o Painel, o celular e a placa mostram a mesma. A imagem anterior fica na memória para uma tela que ainda não recebeu a troca.
- Criado `state/panel-images.ts`, com um cache por tela. O cartão usa um endereço `blob:`, para o HTML não carregar a imagem inteira a cada atualização. A CSP do Companion passou a aceitar `blob:` somente em imagens.
- Na placa, a imagem usa o pacote de capa que já existia. O firmware ganhou o cartão `photo`. Com o firmware anterior, o cartão mostra só o título e a legenda.
- Passaram os 144 testes do Core com o substituto local do `serde`, 3 testes do host e um ciclo completo fora do Windows com imagens simuladas, 16 verificações de tela, as dos lotes anteriores e a verificação de sintaxe e tipos de `deck_board.cpp` com o LVGL do repositório.
- Pendentes: `cargo check` no Windows, a janela de pastas, a conversão de fotos reais, o APK, a compilação do firmware no ESP-IDF e o teste na placa.

### Segundo lote da Onda 3 do Painel

- Criado `web_cards.rs` com as consultas de Câmbio (Frankfurter/BCE), Cripto (CoinGecko), Hacker News (Algolia) e Feeds. `web_needs` reúne o que os cartões salvos pedem, e sem cartão nada sai do PC. Cada resultado tem validade própria. Uma falha mantém os dados anteriores e tenta de novo em cinco minutos.
- `web_feeds.rs`, no Core, lê RSS, RDF e Atom sem biblioteca nova e recusa endereços IP, portas, nomes locais e `http`.
- `https_get_public` separa o cliente HTTPS do clima da lista fixa de domínios e recebe o tamanho máximo por chamada. O clima mantém a lista e o limite de 256 KiB.
- O contrato ganhou `web` nos sinais e `OpenArticle`. O artigo só é aberto se o cartão tocado permitir e o endereço estiver entre os recebidos por ele.
- Criado `state/panel-web.ts`, usado pelo Painel, pelo Companion, pelo Smart Stack e pelo espelho da placa. Os exemplos inventados desses quatro cartões foram removidos.
- Feeds perdeu os filtros de categoria e de nome, que dependiam de um cadastro que não existe. Os endereços agora ficam no próprio cartão.
- Imagem e Porta-retrato passaram para o próximo lote, porque precisam de um envio de imagens separado do estado do Hub.
- As correções da revisão da `0.7.0` e os dois lotes da Onda 3 estão juntos na pasta do projeto, sem commit, por orientação do Bryan.
- Passaram os TypeScripts do Desktop e do Mobile, os 140 testes do Core com o substituto local do `serde`, 45 verificações de renderização, as dos lotes anteriores e a abertura de artigo no Companion simulado. `web_cards.rs` foi compilado e executado fora do Windows com respostas simuladas e um leitor de JSON substituto. As APIs reais não foram consultadas.
- Pendentes: `cargo check` no Windows e a conferência com a internet real.

### Primeiro lote da Onda 3 do Painel

- O levantamento dos 55 cartões da Onda 3 mostrou que a maioria exibe dados inventados no Painel e não existe no Companion. O lote cobre os oito que o app já conseguia alimentar: Calendário, Relógio por extenso, Valor enviado, Notificações, No ar, Status da reunião, Timer de reunião e Biblioteca da Steam.
- Criado `state/panel-data.ts` com os seis primeiros cartões de leitura. Biblioteca da Steam entrou em `panel-status.ts` e Timer de reunião em `panel-widgets.ts`. As cópias do Painel e do Companion foram removidas.
- Valor enviado usava sempre o primeiro item da lista, que costuma ser `phone_battery`, enviado pelo celular a cada 15 s. A opção de chave não era lida.
- `camera_usage.rs` lê `CapabilityAccessManager` no registro do usuário e informa apenas se há câmera em uso. O contrato ganhou `camera_in_use`, com valor padrão.
- O Timer de reunião reaproveita o cronômetro gravado pelo host. A chave é o ID do timer, e a contagem é mantida enquanto algum cartão usar esse ID.
- Na placa, `BoardFeed` leva todos os valores enviados, e Status da reunião entrou na lista de cartões. Timer de reunião não foi oferecido na placa. O firmware não mudou.
- Avançada a versão do Desktop para `0.8.0` em desenvolvimento. A `0.7.0` foi commitada pelo Bryan em `a1920b4` e está em revisão no PR.
- Passaram os TypeScripts do Desktop e do Mobile, os 134 testes do Core com o substituto local do `serde`, 58 verificações de renderização no Chrome, os testes dos lotes anteriores e o Companion com host simulado: câmera, tempo extra, início do timer e abertura de jogo com dois toques. `camera_usage.rs` passou na checagem de tipos fora do Windows, sem ligar com a DLL.
- Em `panel_widgets.rs`, `system_telemetry.rs`, `gadgets_hub_engine.rs` e `lib.rs` foi conferida apenas a sintaxe, com `rustfmt`.
- Pendentes: `cargo check` e o teste novo de `panel_widgets.rs` no Windows, novo APK e teste com câmera e chamada reais.

### Revisão do CodeRabbit na 0.7.0

- Conferidos no código os 17 comentários e as cinco observações de arquitetura do PR. Os 17 comentários procediam e foram corrigidos. Das observações, quatro foram corrigidas e a do ID dos players ficou sem mudança.
- `IsSystemSoundsSession` responde `S_FALSE` para aplicativos comuns, e `is_ok()` aceitava esse código. Todas as sessões recebiam a chave `sys`. A comparação agora é com `S_OK`.
- O botão de pausa do cartão Regras não tinha ação na página do Painel, porque o ouvinte só era ligado na aba Regras.
- O encerramento da fala e o silêncio de emergência guardam o estado original até o Windows aceitar a devolução. Um microfone que falha é tentado de novo a cada 10 s.
- O Timer para dormir não usa mais o volume geral quando há player escolhido, avisa se ele foi fechado e ordena as gravações de volume com o cancelamento. O silêncio geral como recuo foi removido.
- A mídia sem sessão própria (`tokibi_desktop_media`) deixou de virar controle automático quando escolhida em um cartão.
- O PC guarda os últimos quadros enviados à placa e a hora de cada toque. O toque é resolvido pelo quadro que estava na tela, sem mudança no protocolo.
- As autorizações de letras e da Steam passaram a ler o JSON das camadas no host e ignoram camadas desligadas. Abrir jogos exige a permissão do próprio cartão tocado.
- No firmware, a espera da leitura termina no prazo do quadro. O teste de bancada ganhou o envio interrompido por 810 ms.
- Não alterado: o ID dos players continua vindo do nome do aplicativo. Se uma sessão fechar e outra do mesmo aplicativo ocupar o ID, o comando vai para ela. O Windows não informa um identificador próprio de sessão.
- Passaram os TypeScripts do Desktop e do Mobile, os 134 testes do Core com o substituto local do `serde`, as verificações de renderização dos cinco lotes, 12 verificações novas, a simulação do Companion com a tela escurecida e o teste de bancada do receptor. Nos arquivos Rust do app foi conferida apenas a sintaxe.
- Pendentes: `cargo check` e testes no Windows, novo APK, instalador e SBOM, e a gravação do firmware.

### Quinto lote da Onda 2 do Painel

- Criado `state/panel-status.ts` com o renderizador de baterias, Regras, Steam, Build e testes e Servidores do Tokibi. As cópias do Painel e do Companion foram removidas. As cotas continuam em `state/ai-quotas.ts`. No ar, que não é da Onda 2, ficou separado de Regras e sem mudança.
- Os três cartões de bateria eram o mesmo. O Companion mostrava 100% em PC sem bateria. Agora o celular vem de `phone_battery`, e `device_batteries.rs` lê os aparelhos Bluetooth pelas propriedades do Windows, uma vez por minuto. Aparelhos com receptor USB próprio não aparecem.
- As telas liam `running` e `lastSummary` das tarefas, mas o host envia `active`, `status` e `summary`. O tipo do frontend agora segue o contrato.
- A tarefa de testes da interface apontava para `apps/windows/tests`, que não existe. Ela passou a conferir os tipos com o TypeScript do projeto.
- Build e testes procurava um `Cargo.toml` na raiz, que não existe, e por isso nenhuma tarefa rodava. A raiz agora é achada pelas pastas do projeto, e o Cargo recebe o caminho do manifesto do Core.
- O botão da rede local invertia o estado a cada pedido. Agora `start` liga e `stop` desliga. O acesso por `127.0.0.1` não tem botão, porque Parar não parava nada.
- `rotate: "false"` e `showOverview: "false"` chegavam como texto e eram tratados como ligados. As cotas também trocavam um provedor desligado por outro.
- O contrato ganhou `SteamLaunch` e `device_batteries`, com valor padrão. `/api/state` leva `rules` somente com ID, nome e estado. `steam_launch_enabled` só deixa abrir jogos quando um cartão salvo autoriza.
- Passaram os TypeScripts do Desktop e do Mobile, os 133 testes do Core com o substituto local do `serde`, 79 verificações de renderização no Chrome, os testes dos lotes anteriores e o Companion com host simulado: bateria, pausa, rede local e abertura de jogo. `device_batteries.rs` passou na checagem de tipos fora do Windows, sem ligar com a DLL.
- Em `system_telemetry.rs`, `deck_actions.rs`, `gadgets_hub_engine.rs` e `lib.rs` foi conferida apenas a sintaxe, com `rustfmt`.
- O executável debug gravado às 09:14 no Windows do Bryan é posterior a todas as fontes Rust dos lotes 2 a 5 e contém textos novos do lote 5. A correção de Build e testes veio depois e ainda precisa ser compilada.
- Os 50 cartões da Onda 2 estão no código. Pendentes: APK, instalador e SBOM da `0.7.0` e os testes com aparelhos, players e janelas reais. O commit e a publicação são feitos pelo Bryan.

### Quarto lote da Onda 2 do Painel

- Criado `state/panel-control.ts` com o renderizador dos 14 cartões de atalhos, janelas, áreas de trabalho, brilho, energia, apresentação, console e efeitos sonoros. As cópias do Painel e do Companion foram removidas, e os cartões entraram no Smart Stack.
- O editor grava `ids` em JSON, mas as telas e a placa separavam a opção só por vírgulas. A escolha nunca correspondia e o cartão mostrava todos os atalhos. `controlShortcuts` e `esp32_board_keys` agora aceitam JSON, vírgulas ou linhas e mantêm a ordem.
- Um atalho removido era substituído pelo primeiro da lista, inclusive no Botão grande. O cartão agora avisa e não aciona nada.
- O campo de toque longo já existia no cadastro, sem efeito. `startShortcutHold` atende o Painel e o Companion, e o resumo do Hub passou a levar `longPressId`. A placa continua sem toque longo.
- `focus_external_window` devolve o foco à última janela antes de macros, apresentação e console, porque um clique no Painel deixava as teclas no próprio Tokibi. Combinações com a tecla Windows não trocam o foco.
- `send_key_chord` marca setas e teclas de navegação com `KEYEVENTF_EXTENDEDKEY`.
- O Console usa conjuntos por aplicativo no Painel e no Companion. Na placa o conjunto é fixo, porque o toque é achado pela posição. A opção de enviar teclas passou a valer e vem ligada, para manter os cartões existentes funcionando.
- Retiradas do catálogo as promessas de perfis de resolução, imagem no Botão grande, sons próprios e botão giratório, que não existem no código.
- O leitor de comandos do lote de mídia passou a se chamar `readPanelDeckAction` e atende também os cartões deste lote. O editor da placa ganhou a escolha de atalhos, de tela e as opções do Console.
- Passaram os TypeScripts do Desktop e do Mobile, os 132 testes do Core com o substituto local do `serde`, 70 verificações de renderização no Chrome e o Companion com host simulado: atalho, toque longo, janela, aviso de falha, brilho e energia. Os testes dos lotes anteriores também passaram, assim como `npm run version:check` e `git diff --check`. O bundle Mobile foi regenerado.
- Em `deck_actions.rs` e `gadgets_hub_engine.rs` foi conferida apenas a sintaxe, com `rustfmt`.
- Pendentes: `cargo check` no Windows para os lotes de áudio, mídia e controle, novo APK e teste nas janelas reais.

### Terceiro lote da Onda 2 do Painel

- Criado `state/panel-media.ts` com o renderizador de Fontes de mídia, Controle de mídia, Posição, Aleatório e repetir, Timer para dormir e Letras. As cópias do Painel e do Companion foram removidas, e os cartões entraram no Smart Stack.
- As telas liam `label` e `active`, mas o host envia `appName` e `selected`. Por isso Fontes de mídia aparecia sem nome e sem seleção. O tipo do frontend agora segue o contrato.
- Cada sessão de mídia passou a levar posição, duração, modos e comandos aceitos. O contrato ganhou `MediaControl`, `source_id` no timer e `media_source_pinned`. Os campos novos têm valor padrão. Um player fixado que foi fechado devolve erro e não repassa o comando a outro.
- Com um player fixado, os sinais e os comandos usam somente ele. Antes, o cartão podia mostrar o player que tocava e controlar o fixado.
- O timer para dormir ganhou uma thread própria, porque a coleta espera 30 s sem telas abertas. Ele reduz a sessão do mixer achada por `media_audio_session_key`, cancela sem perder o volume original e é desfeito ao encerrar o app.
- A busca de letras era feita sempre, apesar de a opção vir desligada. `lyrics_lookup_enabled` agora libera a consulta somente quando um cartão ou uma camada salva autoriza. Os estados `loading` e `instrumental` passaram a ser reconhecidos pelas telas.
- O editor da placa não oferecia as opções aplicadas por ela nos cartões de áudio e mídia. `boardOptionSpec` reaproveita o editor comum com as opções que a placa usa.
- Na placa, Controle de mídia ficou com três teclas, porque Parar repetia a pausa. O firmware não mudou.
- Passaram os TypeScripts do Desktop e do Mobile, os 130 testes do Core com o substituto local do `serde`, 39 verificações de renderização de mídia no Chrome e o Companion com host simulado: escolha de fonte, player fixado, posição, timer e aviso de recusa. Os testes dos lotes de telemetria e áudio também passaram, assim como `npm run version:check` e `git diff --check`. O bundle Mobile foi regenerado.
- Em `gadgets_media_smtc.rs`, `deck_actions.rs` e `gadgets_hub_engine.rs` foi conferida apenas a sintaxe, com `rustfmt`.
- Pendentes: `cargo check` no Windows para os lotes de áudio e mídia, novo APK e teste com players reais.

## 2026-12-22

### Segundo lote da Onda 2 do Painel

- Criado `state/panel-audio.ts` com o renderizador dos 14 cartões de áudio da Onda 2. As cópias do Painel e do Companion foram removidas. Cada controle carrega o próprio comando, lido por `readPanelAudioAction` nas duas interfaces. Os cartões entraram no Smart Stack.
- O contrato ganhou `SetDefaultDevice`, `device_id` no balanço e no apertar-para-falar, `hold` na fala e picos, balanço e padrão de chamadas por dispositivo. Os campos novos têm valor padrão, então comandos do Companion anterior continuam aceitos.
- A troca do dispositivo padrão usa `IPolicyConfig`, interface não documentada do Windows, por escolha do Bryan. O coletor confere o novo padrão pela API oficial e abre `ms-settings:sound` se a troca não valer.
- Corrigido o foco de aplicativo, que multiplicava o volume dos outros por 0,25 a cada coleta. A restauração passou a valer para todas as sessões do aplicativo e a acontecer antes de mudar de modo.
- O apertar-para-falar é renovado a cada 1,5 s e expira em 5 s sem renovação. Os ouvintes de soltura ficam na janela, porque o cartão era montado de novo durante a fala e perdia o evento. A placa alterna com um toque e não usa a expiração.
- A opção de dispositivo grava o nome no lugar do ID curto, que muda com a ordem do Windows. IDs salvos continuam aceitos. Um alvo ausente não passa mais o controle para outro dispositivo.
- Na placa, `esp32_board_deck.rs` e o espelho `gadgets-board-deck.ts` seguem as mesmas opções. Escolha da saída e do microfone passaram de barras para teclas. O Balanço mostrava picos e passou a mostrar os canais. O firmware não mudou.
- Retiradas do catálogo a promessa de espectro por frequência e as opções de queda e de cor única. O espectro real depende de captura em loopback e envio contínuo de quadros.
- Passaram os TypeScripts do Desktop e do Mobile, os 127 testes do Core com o substituto local do `serde`, 77 verificações de renderização no Chrome e o Companion com host simulado: troca de saída, volume do aplicativo, aviso de falha e fala com renovação e soltura. Passaram também os testes do lote anterior, `npm run version:check` e `git diff --check`. O bundle Mobile foi regenerado.
- Em `system_telemetry.rs` e `gadgets_hub_engine.rs` foi conferida apenas a sintaxe, com `rustfmt`.
- Pendentes: `cargo check` no Windows, novo APK e teste com dispositivos de som reais. O APK embutido ainda é o do lote anterior. O commit fica para o fim da Onda 2, conforme orientação do Bryan.

### Capa de mídia na placa ESP32-S3

- Relato do Bryan: a capa às vezes não aparece na placa, mas aparece no celular. Ele informou que o restante do lote da `0.7.0` está certo.
- O log local tinha 7.532 envios à placa, 751 com capa, sem falha de conversão nem de escrita. A perda ocorria na recepção. O driver USB do ESP-IDF 5.4.5 ignora o retorno de `xRingbufferSendFromISR` e descarta os bytes quando o buffer enche. A capa tem 25 KB, o buffer tinha 8 KB e a tarefa lia 256 bytes por milissegundo.
- `device_bridges.rs` ganhou `write_paced`, que envia os pacotes do deck em fatias de 12 KiB com 10 ms entre elas. A primeira versão usava 2 KiB. No log, o envio com capa subiu de cerca de 0,3 s para 3 s, provavelmente porque cada escrita espera a leitura pendente da mesma porta. As fatias maiores cabem inteiras no buffer novo da placa.
- `dock_receiver.cpp` passou a usar buffer de 16 KB e leituras de até 4 KB. O prazo de 800 ms deixou de descartar um quadro quando os bytes restantes já estavam esperando.
- Criado `tools/deck_link_host_test/cover_flow_test.cpp`, que passa a capa pelo `receive_task` real com um driver simulado. Com o firmware anterior, a capa se perde a partir de 400 KB/s no envio direto. Com o corrigido, todos os cenários entregaram.
- O Bryan gravou o firmware corrigido na placa e confirmou que a capa aparece assim que ela conecta.
- Com as fatias de 12 KiB compiladas, a sessão das 19:09 às 19:24 registrou 593 envios sem falha. Os sete envios com capa tiveram mediana de 0,5 s e máximo de 1,3 s.
- Pendente: executar no Windows o teste novo de `device_bridges.rs`, que passou isolado fora dele.

### Primeiro lote da Onda 2 do Painel

- Criado `state/panel-telemetry.ts` com o renderizador de Bloco de métrica, Medidor, Gráfico, Memória & discos, Detalhes da GPU, Principais processos e Processos. Painel e Companion usavam cópias separadas, que foram removidas de `gadgets-hub-live-preview.ts` e `apps/mobile/src/main.ts`. Os seis cartões da Onda 2 entraram no Smart Stack.
- A opção salva passou a prevalecer sobre o texto do cartão. O título continua valendo para páginas antigas, agora por palavra inteira. O Gráfico lê `metrics`, aceita `down` e `up` do modelo Sistema e sobrepõe várias séries. Principais processos lê `sort`. Ausência de bateria ou de leitura aparece como "--".
- Adicionado `memoryHistory` ao contrato, ao coletor e ao resumo enviado ao Companion. O campo tem valor padrão, e o pacote da placa mantém o formato.
- Na placa, `board_metric` em `esp32_board.rs` atende Bloco de métrica, Medidor e Gráfico, com espelho em `gadgets-board-editor.ts`. O Gráfico sem opção continua mostrando rede. O editor da placa ganhou a escolha de métrica no Medidor e no Gráfico e a ordenação de processos.
- Retiradas do catálogo a opção de adaptador da GPU e as leituras sem suporte no coletor. O modelo que usava temperatura da GPU passou a mostrar rede.
- Avançada a versão do Desktop para `0.7.0` em desenvolvimento.
- Passaram o TypeScript do Desktop e do Mobile, 26 verificações de renderização no Chrome, o Companion montado com um host simulado (ordenação de processos e troca de camada), `npm run version:check` e `git diff --check`. O bundle Mobile foi gerado com esbuild `0.28.2` e as opções de `build-mobile.mjs`, e gravado em `generated-mobile` e nos assets do Android.
- Os 125 testes do Core passaram fora do Windows, com um substituto local do `serde` que valida tipos e regras, sem cobrir a serialização JSON. Em `system_telemetry.rs` e `gadgets_hub_engine.rs` foi conferida apenas a sintaxe, com `rustfmt`.
- No Windows do Bryan passaram `cargo check --offline --locked --manifest-path apps/windows/src-tauri/Cargo.toml`, `npm run build` e a compilação de `npm run tauri:dev`, que iniciou o executável `0.7.0`. O build frontend manteve o aviso de tamanho de chunks.
- O Gradle `9.2.0` do cache local montou o APK debug. O recurso `tokibi-companion.apk` tem o mesmo SHA-256 da saída do Gradle, e todos os arquivos do bundle dentro dele coincidem com `generated-mobile`. O APK da `0.6.0` foi preservado em `target/companion-builds/tokibi-companion-desktop-0.6.0.apk`.
- O Bryan testou o lote e informou que, fora a capa na placa, estava tudo certo.
- Pendentes: o instalador e o SBOM da `0.7.0`.
- A tag `v0.6.0` aponta para `4eed30a`, o merge do PR #30 em `main`, anterior à Onda 1. O código que corresponde aos artefatos de `target/release-prep/v0.6.0/` está em `b0b1408`. A tag não foi alterada.

### Preparação local da release Windows v0.6.0

- Conferido no GitHub que a última publicação era a pré-release `v0.1.0`. As automações ativas eram Segurança do PR e Dependabot. `npm run version:check` confirmou `0.6.0`. A publicação da nova versão segue manual.
- O Grype `0.124.0` identificou cinco correspondências de severidade alta e uma crítica no runtime .NET `10.0.15`. A extração do NSIS confirmou essa versão no `TokibiWallpaperHost.runtimeconfig.json`. O instalador e a análise desse pacote ficaram em `target/release-prep/v0.6.0-anterior/`.
- Republicado o WallpaperHost local com `dotnet publish` autocontido para `win-x64` e `RuntimeFrameworkVersion=10.0.16`. O SBOM CycloneDX 1.5 regenerado por `npm run sbom` contém 403 componentes e registra os dois runtimes do host em `10.0.16`. O Grype, com a base local `v6.1.11`, retornou zero correspondências e zero ocorrências ignoradas para esse inventário. [Notas da Microsoft sobre o .NET 10.0.16](https://github.com/dotnet/core/blob/main/release-notes/10.0/10.0.16/10.0.16.md)
- O Tauri reempacotou o NSIS da versão `0.6.0`. A extração seletiva confirmou os runtimes corrigidos e seis arquivos por SHA-256, incluindo o APK e o executável do host também inventariados no SBOM. O instalador tem 246.812.799 bytes. As cópias verificadas do instalador e do SBOM, `SHA256SUMS.txt`, as notas da release e a mensagem de commit ficaram em `target/release-prep/v0.6.0/`. Passaram a verificação de versão e `git diff --check`. A conferência do instalador foi estática e a publicação está pendente.
- Adicionado à pasta local da `v0.6.0` o `tokibi-companion.apk` da variante debug. O SHA-256 da saída do Gradle coincide com o APK extraído do NSIS e com o registro no SBOM. Atualizado `SHA256SUMS.txt` e conferidos os três artefatos.

### Paridade da Onda 1 no Companion

- Extraídos os renderizadores do Relógio analógico, dos Relógios mundiais, do Progresso do tempo, da Contagem regressiva e da Lua para `panel-time.ts`. Os mesmos cartões são montados no Painel, no Companion e em camadas do Smart Stack.
- Ligadas ao renderizador do Relógio digital as opções de status, data e clima e a seleção de provedores de cotas. Clima passou a aplicar sensação térmica e máxima/mínima, inclusive na versão compacta. Previsão passou a respeitar o modo horário ou diário no Companion.
- Companion Tokibi passou a aplicar por cartão a exibição de estado e a reação à música. O build reaproveita as folhas dos quatro trajes já usadas no Windows e a rota estática mantém uma lista de nomes empacotados.
- Atualizada a revisão dos 28 cartões. Avançada a versão do Desktop para `0.6.0` em desenvolvimento. O build do Desktop, o TypeScript e o bundle Mobile e o teste de renderização dos oito cartões passaram. O teste de renderização cobriu fusos, horário de verão, opções de clima e reação nos quatro trajes.
- Passaram o TypeScript do Desktop, a verificação de versão, os casos com opções de layout legadas e a atualização de sprites no cartão e no personagem flutuante. O Gradle montou o APK debug e a assinatura v2 foi validada. Os bundles JavaScript e CSS e as 23 folhas de animação coincidiram com o pacote do PWA antes da incorporação ao Desktop. A cópia anterior ficou em `target/companion-builds/`. A conferência visual no Android pareado está pendente.
- Passaram `cargo check --offline --locked --manifest-path apps/windows/src-tauri/Cargo.toml` na árvore final e `git diff --check`.

## 2026-12-21

### Quarto lote da Onda 1 do Painel

- Transformado o cartão `playlists` em **Abrir playlists** no Painel, no Smart Stack e no Companion. O editor lista atalhos HTTP(S) cadastrados. O host valida o identificador selecionado no cartão salvo e reaproveita o executor de URLs do Windows. O Android recebe apenas a elegibilidade do atalho e os metadados necessários para exibir o botão.
- Revisados os 28 widgets do catálogo da Onda 1. Cinco ainda caem no cartão genérico do Android e três precisam respeitar opções do catálogo. A revisão ficou no mapa de reorganização e no índice da documentação. Avançada a versão do Desktop para `0.5.0` em desenvolvimento.
- Passaram os builds do Desktop e do Android, a checagem TypeScript do Mobile, a verificação de versão, seis testes Rust do módulo do Painel e o teste de renderização do cartão e da cobertura da revisão. A assinatura v2 e os bundles do APK foram conferidos antes de incorporá-lo ao Desktop. A cópia anterior ficou em `target/companion-builds/`. A validação em Android pareado ficou pendente.
- Passaram `cargo check --offline --locked --manifest-path apps/windows/src-tauri/Cargo.toml` na árvore final e `git diff --check`. A checagem aguardou o build concorrente e terminou com código de saída 0.

### Terceiro lote da Onda 1 do Painel

- Unificado o Pomodoro do Painel, do Companion Android e do Deck ESP32-S3 em `panel_focus.rs`. A sessão em memória usa o relógio e as transições de `FocusEngine`, com pausas configuráveis, intervalos longos e sequências repetíveis. O prazo do host alimenta as três telas. A antiga contagem separada da placa foi removida.
- Perfis de foco podem ser editados no cartão e selecionam as durações da próxima sessão. O Smart Stack monta o cartão real da camada ativa e aceita avanço manual ou por intervalo. As opções e o estado de cada camada ficam associados à pilha. O host valida o tipo e a camada nas páginas publicadas.
- Avançada a versão do Desktop para `0.4.0` em desenvolvimento.
- Passaram o TypeScript e o build do Desktop, o TypeScript e o bundle Mobile, a verificação de versão, o teste de renderização do Pomodoro, dos Perfis de foco e do Smart Stack e 128 testes Rust isolados. O APK debug foi compilado, teve a assinatura v2 e os arquivos de JavaScript e CSS validados e foi incorporado ao Desktop. O APK do lote anterior foi preservado em `target/companion-builds/`. A validação interativa no Android pareado e na placa física está pendente.
- Passaram `cargo check --offline --locked --manifest-path apps/windows/src-tauri/Cargo.toml` na árvore final e `git diff --check`. O Cargo aguardou a liberação do diretório pelo build concorrente e concluiu sem intervenção no outro processo.

### Segundo lote da Onda 1 do Painel

- O Contador ganhou passo configurável, soma, subtração, zerar e reinício diário opcional. O host persiste e sincroniza o valor por cartão em `panel_widgets.rs`. O Android pareado usa a rota autenticada já usada pelos relógios e listas.
- Respirar ganhou os padrões 4–4–4–4 e 4–6, com controle de início e parada e animação atualizada na página visível. Frase lê a lista salva, separa o autor e alterna pelo intervalo. O avanço manual dura até a próxima troca automática. Ambos reutilizam o renderizador `panel-widgets.ts` no Desktop e no Android. A placa exibe a rotação automática de Frase.
- Sol e lua ganhou fase lunar e UV máximo da consulta compartilhada de previsão. Condições do ar passou a exibir o nome correspondente às leituras de sensação térmica, vento, umidade e chuva. Quando o modelo omite a chance de chuva, o cartão sinaliza a ausência. O Desktop avançou para `0.3.0` em desenvolvimento.
- Passaram o TypeScript e o build do Desktop, o TypeScript e o bundle do Mobile, a verificação de versão, o teste de renderização dos cinco cartões e 126 testes Rust isolados (122 do Core e quatro do armazenamento do Painel). O Gradle montou o APK debug, cuja assinatura v2 e cujos bundles JavaScript e CSS foram conferidos antes de atualizar `apps/windows/src-tauri/resources/tokibi-companion.apk`. O APK anterior à entrega ficou preservado em `target/companion-builds/`. A validação interativa em Android pareado e na placa física está pendente.
- Passaram `cargo check --offline --locked --manifest-path apps/windows/src-tauri/Cargo.toml` na árvore final e `git diff --check`.

### Primeiro lote da Onda 1 do Painel

- Implementados Timer rápido, Cronômetro, Lista de tarefas, Nota, Título e Botões de página no Painel e no Companion. Os relógios persistem prazo, pausa e voltas. O cartão de tarefas usa lista própria ou Rotinas. A placa recebe o resumo de tarefas em leitura.
- Compartilhados os cálculos e a formatação dos relógios, a normalização do Post-it e a lista de Rotinas com Área de Trabalho e barra. O host importa as tarefas legadas uma vez e guarda as alterações pontuais em `panel-widgets-v1.json`. O arquivo de layout continua sendo usado pelo editor e pelas páginas salvas.
- Adicionadas a rota fechada dos cartões publicados e as permissões das janelas que exibem tarefas. Corrigidas incompatibilidades de acesso a `TimeSpan`, `DateTime` e `BSTR` em mídia e telemetria para voltar a compilar o Windows. Avançada a versão do Desktop para `0.2.0` em desenvolvimento.
- Passaram TypeScript no Windows e no Mobile, o build frontend do Desktop, o smoke test dos seis renderizadores, a geração do bundle móvel e os 17 testes do Core filtrados por `esp32_board`. Os três testes do módulo dos cartões passaram isoladamente, cobrindo reabertura dos relógios, virada do dia e migração de Rotinas. `cargo check --offline --locked` passou após corrigir mídia e telemetria. O APK debug foi compilado, teve a assinatura v2 validada e substituiu o recurso local do Desktop após a conferência byte a byte do JavaScript e do CSS. O APK anterior ficou preservado em `target/companion-builds/`.
- A execução dos mesmos três testes pelo binário completo do Tauri foi interrompida durante a compilação após o resultado isolado. A rechecagem na árvore final ficou aguardando o lock do Cargo e foi encerrada. `npm run version:check` e `git diff --check` passaram. A validação em Android pareado e no ESP32-S3 físico está pendente.
- Concluída a checagem da árvore final do primeiro lote. Após confirmar que os processos anteriores haviam terminado, o Cargo voltou a usar o diretório de build original. `cargo check --offline --locked --manifest-path apps/windows/src-tauri/Cargo.toml` verificou o Desktop `0.2.0`, os contratos e o Core em 2 min 36 s, com código de saída 0.

### Plano da Onda 1 do Painel

- Incluído no mapa de reorganização o plano de fechamento da Onda 1, com reaproveitamento de Timer, Cronômetro, Rotinas, Post-it, contador de água, navegação do Companion e regras do motor de foco. O índice de documentação aponta para o plano.
- Conferidas no código a separação dos relógios da barra e da placa, as opções independentes de lista de tarefas do Painel, o suporte do ESP32-S3 e o alcance das propostas para Condições do ar e Abrir playlists. Conferidos os links locais e `git diff --check`.

### Atualização de segurança do serde_json

- Atualizado o `serde_json` de `1.0.154` para `1.0.157` no `Cargo.toml` e no `Cargo.lock` do Tauri para resolver `RUSTSEC-2026-0649`, `RUSTSEC-2026-0650` e `RUSTSEC-2026-0659`, apontados no PR #30.
- Avançada a versão do Tokibi Desktop para `0.1.2` em desenvolvimento, com os manifestos, os lockfiles do app e o `CHANGELOG.md` sincronizados pelo script de versionamento. `npm run version:check` passou.
- Executado o `cargo audit` com a base RustSec atual nos lockfiles finais. Ambos retornaram código 0, sem vulnerabilidades reportadas. Restaram 8 avisos no Tauri e 3 no Tokibi Core.
- O `cargo check --locked --manifest-path apps/windows/src-tauri/Cargo.toml` compilou `serde_json 1.0.157` e terminou com 10 erros no app. As chamadas incompatíveis usam `TimeSpan.Duration`, `DateTime.UniversalTime` e `BSTR::to_string` nos módulos de mídia SMTC e telemetria. Conferido que essas chamadas e a dependência `windows 0.101.0` já estavam no `HEAD` antes da migração do `serde_json`. `git diff --check` passou.

### Verificações de segurança nos PRs

- Adicionado `.github/workflows/security.yml` com `npm audit` para o lockfile de `apps/windows`, `cargo audit` para os lockfiles do Tauri e do Core e Gitleaks para os commits de cada PR. O workflow usa permissão de leitura, oculta os valores detectados e verifica os hashes dos binários de auditoria baixados.
- Documentada a cobertura dos checks em `docs/seguranca/ci.md` e incluído o arquivo entre as exceções do `.gitignore`.
- Conferidos os lockfiles versionados, as versões e os checksums das releases, o YAML com `actionlint` e a sintaxe das cinco etapas Bash. Um repositório de teste confirmou que o Gitleaks ignora a base e detecta um segredo fictício removido em commit posterior sem exibir o valor. A execução hospedada no GitHub fica pendente da publicação do workflow.

### Referência do Agents Deck e acervo local

- Substituídos os 14 documentos traduzidos e as 61 imagens do acervo versionado por um resumo próprio em `docs/referencias/agents-deck-esp32-s3/README.md`, com links para os 14 documentos originais. Atualizados o índice de documentação, o mapa de reorganização e `THIRD_PARTY_NOTICES.md`.
- Preservados os 75 arquivos anteriores em `docs/acervo-local/agents-deck-esp32-s3/`, pasta ignorada pelo Git. Conferidos os hashes das cópias antes da remoção e a correspondência com os blobs do Git depois da troca. O plano local original do Tokibi permanece no caminho anterior.
- Conferidas a disponibilidade dos documentos de origem, as âncoras e destinos locais, as 74 remoções esperadas, a exclusão do acervo no Git, o índice vazio e `git diff --check`.

### Termos do Zodiac Blink e do Agents Deck

- Atualizado `THIRD_PARTY_NOTICES.md` após verificar a página de NogitsuneGurl, a coleção que inclui o Zodiac Blink e o README da cópia local. Os termos publicados permitem uso e edição em projetos finalizados, com crédito em uso comercial. A orientação para uma integração futura é usar um novo download e preservar os avisos correspondentes.
- Conferidos o aviso de direitos autorais do pacote Linux do Agents Deck e a licença específica do nanopb na cópia local e no GitHub. A fonte declara que o projeto está sem licença geral. O aviso registra a necessidade de confirmar permissão para republicar os textos traduzidos e as imagens versionadas no acervo do Tokibi.
- Verificados os links locais, a estrutura das tabelas, o índice do Git e `git diff --check`.

### Créditos e licenças de terceiros

- Adicionado `THIRD_PARTY_NOTICES.md` na raiz e vinculado à seção **Documentação** do README. O inventário registra 14 entradas de arte, efeitos, ícones, marcas e referências, com os termos do autor, arquivos de licença e avisos disponíveis. O Zodiac Blink e o acervo do Agents Deck ficaram com os direitos de reutilização pendentes de confirmação.
- Conferidos os termos nas fontes dos autores e nos avisos locais, a estrutura das tabelas, os destinos dos links relativos e `git diff --check`.

### Licença proprietária do Tokibi Desktop

- Adicionado `LICENSE` na raiz, com reserva de direitos limitada ao código, à documentação e aos recursos próprios. O texto preserva as licenças e autorizações de materiais de terceiros, incluindo arte exibida nas capturas.
- Conferidos a codificação UTF-8, o escopo, o reconhecimento do arquivo no Git e `git diff --check`.
- Adicionado e conferido o link para `LICENSE` na seção **Documentação** do README.

### Documentos de participação e segurança

- Criados `SECURITY.md`, `CODE_OF_CONDUCT.md` e `CONTRIBUTING.md` na raiz, em PT-BR. A política aponta para o canal privado do mantenedor, define as versões de referência e liga os limites de segurança às notas técnicas do Tokibi. O código de conduta cobre a convivência e os relatos privados. O guia de contribuição descreve a preparação do Windows e a revisão de PRs.
- Confirmados no GitHub a visibilidade privada, a branch padrão `main` e a ausência de uma release publicada. Conferidos os links locais, as âncoras, os comandos de desenvolvimento no manifesto npm e `git diff --check`.
- Adicionados os links de **Segurança**, **Código de Conduta** e **Contribuição** à seção **Documentação** do README. Conferidos os três destinos na raiz e `git diff --check`.

## 2026-12-20

### Dependabot

- Adicionada a configuração `.github/dependabot.yml` com verificações semanais para npm em `apps/windows`, Cargo em `apps/windows/src-tauri`, `crates/tokibi-contracts` e `crates/tokibi-core`, e GitHub Actions na raiz do repositório.
- Validados o YAML, os manifestos npm e Cargo e os respectivos caminhos na referência local da branch padrão. A entrada de GitHub Actions fica pronta para os primeiros workflows. O GitHub começa a abrir PRs de atualização após receber o arquivo na branch padrão. `git diff --check` passou.

### Revisão das capturas do README

- Revisadas as 63 imagens distintas do README. As dez rodadas da trilha têm cobertura visual. Registrado **Lago com agentes** como complemento prioritário, pois a captura atual mostra o Lago vazio. Atualizadas as referências a **Ajustes de Ambientes** e às tomadas opcionais.
- Atualizados os rótulos **Painel → Pet**, **Ativar wallpaper** e **Android via USB (ADB)** em `README.md`. O resumo da Succubus aponta para as seções do Desktop e do Deck.
- Conferidos a abertura dos PNGs, a correspondência visual com os textos alternativos, os links e âncoras locais do README e da trilha, os blocos expansíveis e `git diff --check`. As 63 imagens estão no diretório de trabalho e elegíveis para inclusão no Git.

### Ajustes gerais no README

- Adicionada a seção **Ajustes gerais** em `README.md` com os destinos **Ambientes**, **Notch**, **Agente Windows-Use** e **Dados e privacidade**. O texto cobre os controles por monitor, o atalho global, a conexão e a memória local do agente e as preferências do wallpaper. Atualizada a rodada 10 em `docs/trilha-midia-readme.md`.
- Recortados localmente os quatro prints, preservando o cabeçalho e as abas de Ajustes. Adicionados os PNGs com moldura dourada em `media/readme/ajustes/` e as exceções de `.gitignore`. Conferidos visualmente os recortes, os pixels internos, as cópias, os links, as âncoras, o rastreamento e `git diff --check`.

### Notch no README

- Adicionada a seção **Notch** com as duas prévias abertas, **Top Notch** e **Taskbar Notch**. O texto registra onde selecionar as abas, os widgets e o comportamento de cada painel. O bloco **Mídia do navegador** mostra a extensão conectada e aponta para a instalação e o pareamento.
- Preparados localmente três PNGs em `media/readme/notch/` com moldura dourada e cantos transparentes, e atualizada a trilha de mídia. Conferidos dimensões, pixels internos, cópias, links do README e da trilha, exceções de `.gitignore` e `git diff --check`.

### Rotinas e roteiro de capturas no README

- Adicionada a seção **Rotinas** com o fluxo de tarefas do dia, a ação **Usar no assistente** e a relação com os widgets de tarefas. O print enviado de **Agente Windows-Use** foi incorporado em um bloco expansível. A trilha orienta quatro capturas para mostrar a lista preenchida, o Chat e o antes e depois dos widgets.
- Preparado localmente `media/readme/rotinas/windows-use-ajustes.png` (1268 × 624 px) com moldura dourada e cantos transparentes. Conferidos os pixels internos, o hash da cópia, os links, a regra de rastreamento e `git diff --check`.
- Fechada a seção com dois prints, a lista com uma de três tarefas concluída e o aviso **Tarefa concluída** do Windows-Use em **Top Notch → Rotinas**. Retirada a captura de ajustes da seção e atualizada a trilha. O recorte do Top Notch exclui as janelas de fundo e cobre um aviso de reprodução sobreposto.
- Conferidos localmente os pixels internos fora da cobertura, a moldura, as cópias, as duas referências do README e da trilha, as regras de rastreamento e `git diff --check`.

### Atalhos do Android no README

- Adicionada a seção **Android** com o print dos atalhos **APK e conexão USB** e **Parear por QR**. Conferidos no frontend os destinos **Geral → Dispositivos** e **Webhooks**. Reutilizadas as capturas já tratadas dos dois destinos. A trilha deixa pendente a captura do Companion no Android e registra como opcional o estado anterior à primeira instalação do APK.
- Preparado localmente o PNG `media/readme/painel/android-atalhos.png` de 1273 × 339 px. Conferidos o recorte, os pixels internos, os cantos transparentes, o hash da cópia, os links, a regra de rastreamento e `git diff --check`.
- Incluída a foto da **Home** do Tokibi Companion em paisagem em **Painel no celular**. O PNG `media/readme/painel/android-home.png` tem 1284 × 602 px com moldura dourada, cantos transparentes e o enquadramento do aparelho preservado. A trilha referencia a foto. Conferidos os pixels internos com o JPEG original, o hash da cópia, o link no README, a regra de rastreamento e `git diff --check`.

### Roteiro de capturas do ESP32 Deck

- Detalhadas seis capturas estáticas de **Painel → Dispositivos → ESP32 Deck** na trilha de mídia. Conferidos no frontend os rótulos, a lista de sessões de exemplo, o seletor do visor, o atalho de configuração real da conexão e os controles da prévia. Capturas pendentes. `git diff --check` passou.
- Atualizado o capítulo **ESP32 Deck** do README com o Lago no estado inicial, o histórico de exemplo de Sessões, a prévia da placa com o Lago selecionado, os formatos do visor e os ajustes com um pedido simulado. As referências do tour e das capturas antigas saíram do capítulo. O texto indica onde configurar a conexão real e abre a seção existente **Pet do Deck** por link.
- Preparados cinco PNGs em `media/readme/painel/` com moldura dourada e cantos transparentes. Conferidos os pixels internos com as fontes, os hashes de cópia, os links, as exceções de `.gitignore` e `git diff --check`. A trilha registra as tomadas complementares de Lago com agentes em Dia/Noite, **Do PC** e **Conexão**.
- Adicionadas ao README as quatro abas de **Gerenciar placa**. **Conexão** mostra o atalho para o formulário do ESP32-S3 e as placas de exemplo. **Rede** e **Atualizações** preservam o selo **Simulação**. **OpenBot** mostra o leitor e os controles de hooks, com cobertura opaca sobre os 11 identificadores locais. Atualizada a trilha de mídia.
- Conferidos os quatro PNGs em `media/readme/painel/`, os pixels internos fora da área ocultada, a opacidade das coberturas, a moldura, os hashes das cópias, os links, as exceções de `.gitignore` e `git diff --check`.

### Roteiro de capturas do Pet

- Registradas na trilha de mídia cinco capturas estáticas de **Painel → Pet**, com patrulha, XP e galeria do Desktop, além do estado, da alimentação e da evolução do Deck. Conferidos os rótulos no frontend e `git diff --check`. As capturas estão pendentes.
- Detalhadas as tomadas do **Pet do Deck** com visão geral, alimentação, caminho da evolução, foto da placa conectada e par opcional de XP no **Modo de exemplo**. O fluxo real em `deck-app.ts` e `pet_screen.cpp` entrega o estado dos agentes ao pet. O ganho de XP por atividade dos agentes foi encontrado no fluxo de exemplo. Corrigida a frase correspondente no README.

### Pet do Deck no README

- Adicionada a seção **Pet do Deck** com **Cuidar do pet**, o menu **Comer**, a **Simulação** de evolução do Diabrete e a foto da Succubus no ESP32-S3 com o indicador **Conectado**. O texto indica como abrir o **Caminho da Evolução** da Succubus no visor e onde aparece o ganho de XP pela atividade dos agentes de exemplo. A trilha registra os estados que as capturas mostram.
- Preparados quatro PNGs locais em `media/readme/painel/` com moldura dourada e cantos transparentes. A foto da placa foi girada 90° e reenquadrada. Conferidos os pixels internos contra as fontes orientadas, os hashes das cópias, as referências, as regras de rastreamento e `git diff --check`.

### Pet do Desktop no README

- Adicionada a seção **Pet do Desktop** com a prévia da patrulha, a escolha de forma e a barra de XP. A **Galeria de animações** e as **Ferramentas de teste** aparecem em blocos expansíveis. A trilha registra as três capturas do Desktop e mantém pendentes as tomadas do Deck.
- Preparados localmente três PNGs em `media/readme/painel/`, com moldura dourada e cantos transparentes. Conferidos os pixels internos dos recortes, a moldura, os hashes das cópias, os links, as exceções de `.gitignore` e `git diff --check`.
- A galeria do README passou a usar os dois prints enviados, com quatro linhas por imagem e os 30 cartões da forma **Humana Diaba (Morena)**. A comparação usa cinco recortes da patrulha, da **Humana** à **Diaba Vermelha**, com os níveis conferidos no catálogo do app. O texto explica a escolha de forma no Desktop e menciona o crescimento do Pet do Deck com a atividade dos agentes.
- Conferidas as sete imagens atualizadas em `media/readme/painel/`, a igualdade dos pixels internos com as capturas, os cantos transparentes, os hashes das cópias e as referências na seção e na trilha. As exceções de `.gitignore` e `git diff --check` passaram.

### Configurar o Painel no README

- Adicionada a seção **Configurar o Painel** ao `README.md`. A captura **Aparência & Tela** abre a seção. As outras cinco categorias de **Geral**, **Atalhos**, **Regras**, **Webhooks** e **Avançado** aparecem em blocos expansíveis. A captura de Regras usa o menu de modelos aberto. Atualizados a trilha de mídia, os caminhos de configuração USB e Wi-Fi no README e as exceções de `.gitignore`.
- Preparados dez PNGs locais de 1276 px de largura em `media/readme/painel/`, com cantos transparentes, moldura dourada e recorte do espaço vazio. Aplicadas coberturas opacas às coordenadas do clima, ao nome de conta do GitHub, ao caminho local do ADB e aos endereços LAN.
- Conferidos os pixels internos com as fontes, a opacidade das coberturas, os hashes das cópias, os links, os cinco blocos expansíveis e as regras de rastreamento. `git diff --check` passou.

## 2026-12-19

### Widgets da barra na Área de Trabalho

- Removidos a aba de redirecionamento **Painel → Widgets da barra**, sua rota e a regra de estilo exclusiva. A lista e o editor ficam em **Área de Trabalho → Barra de tarefas**. Conferido no código que o botão **+** da barra já leva à **Galeria**. O armazenamento e a migração dos widgets continuam a usar o código existente.
- Atualizados o README, a trilha de mídia, o mapa de reorganização e a documentação da barra. As capturas do Painel ainda mostram a navegação anterior.
- Windows atualizado para `0.1.1` em desenvolvimento via `npm run version:bump -- patch`. A seção `0.1.0` registra a tag local `v0.1.0`, sem atribuir data de publicação que a consulta ao GitHub não confirmou.
- Passaram `npm run build`, `npm run check`, `npm run version:check`, a conferência dos destinos da navegação no HTML fonte e compilado e `git diff --check`. O build frontend registrou aviso de tamanho de chunks. A instalação Windows ficou fora da verificação.

### Capturas do Painel com a navegação atualizada

- Substituídas em `media/readme/painel/` as capturas de **Home** em prévia, **Ambiente** em edição e em prévia e **Relógio** no Catálogo. O exemplo de edição mostra os controles de **Previsão** na aba **Bloco**, e a prévia de **Ambiente** usa **Relógio analógico**. O README e a trilha descrevem os estados capturados.
- Reaproveitada a captura de **Clima & Céu** com um recorte abaixo da navegação anterior. As cinco imagens foram preparadas localmente, com largura de 1279 px, moldura dourada e cantos transparentes. Conferidos os pixels internos com os originais, os hashes das cópias, as oito referências da seção e as regras de rastreamento. `git diff --check` passou.

### Roteiro de capturas de Configurar Painel

- Detalhadas na trilha de mídia as cinco tomadas de **Geral**, **Atalhos**, **Regras**, **Webhooks** e **Avançado**. Conferidos os rótulos e os estados de exemplo no frontend. As capturas estão pendentes. `git diff --check` passou.

### SBOM do Tokibi Desktop para Windows x64

- Adicionado `npm run sbom` em `apps/windows/package.json`, com gerador em `apps/windows/scripts/generate-sbom.mjs`. O CycloneDX 1.5 combina o grafo Rust alvo Windows x64, o lockfile npm de produção, o lockfile uv, o manifesto do host .NET e os metadados encontrados na publicação PyInstaller. Registra o APK, a DLL da barra, a extensão, o CPython e o requisito externo WebView2 Evergreen.
- Gerado `target/sbom/tokibi-desktop-0.1.0-windows-x64.cdx.json` com 501 componentes, 497 registros no grafo e 22 distribuições Python observadas no publish. A cobertura declarada é parcial e o instalador NSIS local de 16/12 ficou fora da inspeção.
- O procedimento e as fontes foram documentados em `docs/seguranca/sbom.md`, com referências no README, no glossário e no handoff. `CHANGELOG.md` atualizado em `0.1.0`, em desenvolvimento.
- Verificado com `node --check`, `npm run sbom`, o esquema oficial CycloneDX 1.5, a integridade das referências do grafo, a conferência independente dos cinco SHA-256 e a busca de caminhos absolutos ou credenciais no JSON. Uma cópia isolada da configuração com recurso extra foi recusada e não produziu um SBOM.

### Análise do SBOM com Grype

- Executado Grype `0.124.0` para Windows x64 sobre o CycloneDX. O binário teve o SHA-256 conferido com o release da Anchore. A base local `v6.1.11`, construída em `2026-12-19T06:18:18Z`, passou em `grype db status`. Os relatórios JSON e texto foram gravados em `target/sbom/`.
- O relatório bruto tem 142 correspondências, com aliases de avisos nas duas fontes. Seis correspondências se referem ao `Microsoft.NETCore.App.Runtime.win-x64` `10.0.15`, presente no manifesto da publicação do WallpaperHost. O Grype atribui uma severidade crítica e cinco altas a esse grupo e indica correção em `10.0.16`, versão confirmada nas [notas da Microsoft](https://github.com/dotnet/core/blob/main/release-notes/10.0/10.0.16/10.0.16.md). A análise confirma o pacote e a versão locais.
- As 136 correspondências Python apontam para versões antigas condicionadas a interpretadores anteriores a `3.11` ou `3.11.5` no `uv.lock`. A DLL do sidecar publicado indica CPython `3.15.2`. A leitura estática de `PYZ.pyz` confirmou Pillow `13.0.0`, filelock `4.3.3`, Soup Sieve `4.1.4` e Tornado `6.6.2` nessa publicação.
- O procedimento para repetir a análise foi adicionado a `docs/seguranca/sbom.md`. A cobertura é a do SBOM e das publicações locais conferidas. O instalador NSIS ficou fora desta análise.

### Validação isolada da correção do runtime do WallpaperHost

- Publicado o `TokibiWallpaperHost` em `target/wallpaper-dotnet-10.0.16/win-x64`, com `dotnet publish -c Release -r win-x64 --self-contained true -p:RuntimeFrameworkVersion=10.0.16`, usando o SDK `11.0.100` e artefatos e cache NuGet na área de teste.
- O `.deps.json` e o `.runtimeconfig.json` da publicação de teste confirmaram `Microsoft.NETCore.App` e `Microsoft.WindowsDesktop.App` em `10.0.16`. O Grype `0.124.0` analisou os dois PURLs e retornou zero correspondências e zero alertas ignorados. O resultado está em `target/wallpaper-dotnet-10.0.16/runtime-grype.json`.
- A validação foi limitada ao build isolado do host e às versões dos runtime packs. O instalador local continua sendo o de 16/12.

### Verificação do instalador NSIS recompilado com .NET 10.0.16

- Bryan gerou o novo `Tokibi Desktop_0.1.0_x64-setup.exe` Windows x64. O pacote local tem 246.837.098 bytes e SHA-256 `28ecf37f126cccada00b6a38793cb41a3873f25e8df8a55fb4d8b1e5bbb87bab`.
- A extração seletiva do NSIS confirmou `Microsoft.NETCore.App` e `Microsoft.WindowsDesktop.App` na versão `10.0.16`. Dez arquivos do pacote conferiram byte a byte por SHA-256 com suas origens, incluindo `coreclr.dll`, `System.Windows.Forms.dll` e os dois manifestos do WallpaperHost. O executável principal diferiu do binário de compilação apenas nos três bytes esperados do marcador NSIS do empacotador Tauri. [Código do Tauri](https://github.com/tauri-apps/tauri/blob/dev/crates/tauri-bundler/src/bundle.rs)
- `npm run sbom` regenerou o CycloneDX 1.5 com 501 componentes. O esquema oficial e o grafo foram validados, e os cinco hashes de binários registrados no SBOM conferiram com os arquivos extraídos. SHA-256 do SBOM atualizado `fd59c9f13d2995168e6058f65b5723cd7a38106c188fa76d749fc5f9a15c76b2`.
- Na mesma base, o Grype `0.124.0` passou de 142 para 136 correspondências. As seis correspondências .NET desapareceram e as 136 Python continuaram idênticas, associadas às variantes antigas do lockfile. O executável e a DLL do CPython do sidecar conferiram com os hashes da análise anterior. Os relatórios ativos estão em `target/sbom/` e os anteriores ficaram em `target/sbom/antes-do-patch-dotnet/`. A verificação do instalador foi por extração estática.

### Triagem dos alertas Python do instalador Windows x64

- Avaliados os marcadores das 136 correspondências do Grype para Windows com o CPython `3.15.2` observado no instalador. Todas apontam para variantes cuja condição é falsa nesse ambiente. As versões sinalizadas foram `filelock 4.1.0` (44 correspondências), `Pillow 12.3.0` (85), `Soup Sieve 2.10` (3) e `Tornado 6.5.10` (4).
- O `PYZ.pyz` do executável extraído do NSIS confirmou `filelock 4.3.3`, `Pillow 13.0.0`, `Soup Sieve 4.1.4` e `Tornado 6.6.2`. A análise pelo Grype `0.124.0` desses quatro PURLs retornou zero correspondências e zero alertas ignorados. Relatório em `target/sbom/python-versoes-embutidas.grype.json`.

### Inventário Python a partir do pacote PyInstaller

- `apps/windows/scripts/generate-sbom.mjs` agora usa `inspect-agent-bundle.py` para o TokibiAgentHost. O inspetor lê o `PYZ` do executável e `_internal`, usa metadados publicados quando disponíveis e corrobora o vínculo com a distribuição instalada por bytecode ou hashes do `RECORD`. O runtime e os pacotes observados ficam relacionados ao sidecar na saída. Versões indeterminadas ficam visíveis como componentes e geram um aviso.
- Regenerado o SBOM Windows x64 `0.1.0` com 389 componentes, dos quais 107 são distribuições Python com versão identificada. A comparação da árvore do sidecar confirmou SHA-256 idênticos para os 5.538 arquivos entre a publicação local e o novo NSIS. O instalador analisado manteve o SHA-256 registrado acima.
- Passaram `node --check`, `npm run sbom`, a validação pelo esquema oficial CycloneDX 1.5, as verificações do grafo e dos hashes e os casos de dependência ausente, bytecode divergente, fonte divergente do `RECORD` e CPython incompatível.
- Grype `0.124.0`, base `v6.1.11` de `2026-12-19T06:18:18Z`, retornou zero correspondências e zero ignoradas no novo SBOM. Os relatórios estão em `target/sbom/`. O inventário e os relatórios da análise com o lockfile universal ficaram em `target/sbom/antes-do-inventario-pyinstaller/`. README técnico, glossário, handoff e changelog atualizados com a nova fonte do inventário.

### Preparação da v0.1.0 e versionamento persistente do Windows

- Conferido via GitHub que a `main` aponta para `f845679262065375ed7d9145be801fab21c6b80f` e o repositório está sem tags e releases. A árvore desse commit é igual à de `348c760`, base local usada para o instalador Windows. A preparação ficou local e a seção `0.1.0` segue em desenvolvimento.
- Preparado `target/release-prep/v0.1.0/` com uma cópia do instalador verificado, SBOM CycloneDX da build, `SHA256SUMS.txt` e notas para o formulário do GitHub. O passo a passo ficou em `docs/releases-windows.md`.
- Criada a skill `skills/tokibi-versionamento/SKILL.md` e registrada no `AGENTS.md`. `apps/windows/scripts/desktop-version.mjs` sincroniza npm, Tauri, Cargo, lockfiles e `CHANGELOG.md`. O hook do bundle chama `npm run version:check` antes da compilação do NSIS. README e glossário foram atualizados.
- Passaram `node --check`, `npm run version:check`, o validador da skill e os testes em cópia isolada. Os incrementos `patch`, `minor` e `major` preservaram as dependências, a data de uma versão já publicada e o histórico intermediário. Uma divergência de versão foi recusada e um bloqueio de escrita ativou a restauração dos arquivos originais. O instalador e o SBOM preparados conferiram com os hashes da área de release.

### Trilha de apresentação e primeira página do README

- Inventariadas as mídias de `media/readme/`. A rodada anterior era centrada no Deck, usava a navegação anterior e tinha um GIF de 14 s e um MP4 de cerca de 29,5 s. A trilha `docs/trilha-midia-readme.md` organiza as próximas rodadas pelas páginas atuais e detalha as capturas de Ambientes.
- O `README.md` passou a apresentar Ambientes como primeira página. O texto registra os três cenários atuais, o seletor de monitor, a ativação e a pausa do wallpaper e os controles da prévia. O tour anterior foi reposicionado no capítulo do ESP32 Deck.
- A revisão do Bryan definiu as duas capturas fornecidas como exemplos de enquadramento. As cópias de trabalho saíram da documentação e a exceção de rastreamento das duas imagens foi removida. A trilha marca A1 e A2 como tomadas novas, a captar após a preparação. Conferidos os rótulos do app, os links e `git diff --check`.

### Capturas oficiais de Ambientes

- Capturadas duas tomadas da janela do Tokibi Desktop com **Natal em São Paulo** no monitor principal. A primeira mostra o catálogo e a segunda mostra a prévia após o clique em **Ver área de trabalho**. A posição e o tamanho da janela foram os mesmos nas duas tomadas, com 1280 × 1045 px.
- Os PNGs em `media/readme/ambientes/` foram inseridos no `README.md`, e A1 e A2 foram marcadas como concluídas em `docs/trilha-midia-readme.md`. A regra de `.gitignore` permite rastrear esses dois arquivos e mantém o acervo antigo do Deck ignorado.
- Conferidos o formato e as dimensões dos PNGs, os hashes distintos, os links locais, as regras de rastreamento e `git diff --check`.

### GIF oficial de agrupamento em Ambientes

- Montado `media/readme/ambientes/ambientes-grupos-preview.gif` com oito quadros do app em **Natal em São Paulo**, todos no enquadramento de 1280 × 1045 px. A sequência abre **Ver área de trabalho**, aproxima **Leituras** e **Arquivos**, salva o grupo **Organização** pelo editor aberto com **+** e termina na cena limpa.
- Incorporado o GIF em **Ver área de trabalho** no `README.md`. A trilha registra a conclusão do GIF da tomada A3, e `.gitignore` permite rastrear o arquivo.
- Verificados por decodificação os oito quadros, a reprodução em loop e a duração de 10,1 s. Conferidos a sequência visual, os links, a regra de rastreamento e `git diff --check`.

### Apresentação de Ambientes com Enseada do Sonho

- Preparados os três prints enviados pelo Bryan com moldura fina e cantos transparentes. Catálogo e prévia foram alinhados em 1276 × 1043 px por um ajuste de poucos pixels na borda do catálogo. O desktop recebeu o mesmo acabamento, com resolução final de 2567 × 1447 px.
- O desktop passou a abrir o `README.md`. A seção **Ambientes** agora mostra o catálogo e os grupos **Estudos** e **Projetos** na prévia de **Ver área de trabalho**. A trilha registra a sequência em imagens estáticas, e `.gitignore` permite rastrear os três PNGs usados.
- Conferidos formato PNG, dimensões, transparência dos quatro cantos, contorno e igualdade dos pixels internos com os prints originais. Revisados a apresentação da prévia, os links, as regras de rastreamento e `git diff --check`.

### Barra de tarefas e temas sazonais no README

- Iniciada a seção **Área de Trabalho** com uma captura completa da aba **Barra de tarefas**, uma comparação dos quatro formatos feita a partir dos prints e o recorte de **Widgets na barra** com o acabamento **Natal**. Os três PNGs em `media/readme/area-de-trabalho/` usam a moldura das capturas de Ambientes.
- O README apresenta **Natal** como disponível e **Ano-Novo**, **Carnaval** e outras datas brasileiras como futuras adições. A trilha registra os prints incluídos no README e as próximas capturas de widgets, galeria e edição no desktop.
- Conferidos os pixels internos das capturas e dos quatro recortes com os originais, a transparência dos cantos, a sequência visual, os links, as regras de rastreamento e `git diff --check`.
- Dos prints complementares, foram escolhidas as três variantes com **Enseada** e altura **Confortável** para comparar **Dark**, **Glass** e **Natal**. O PNG `acabamentos-da-barra.png` entrou em um bloco expansível no README e foi registrado na trilha. O texto da barra passou a listar os quatro tons de bloco do **Mosaico**.
- Conferidos os três recortes pixel a pixel, a moldura, a leitura dos rótulos, os links do README e da trilha, a regra de rastreamento e `git diff --check`.

### Grade e estilos dos widgets no README

- Adicionada a seção **Widgets na área** com a grade do monitor principal no estilo **Vidro**. Os quatro prints enviados pelo Bryan compõem o comparativo **Vidro**, **Escuro**, **Claro** e **Colorido**. Os dois PNGs da documentação usam a mesma moldura dourada das capturas anteriores.
- O texto explica posicionamento, tamanhos, exibição e edição no desktop, com link para a captura da **Enseada do Sonho** que já mostra os três cartões aplicados. A trilha registra o print dos controles de tamanho de **Clima agora** como pendente.
- Conferidos os pixels internos da grade e os quatro recortes ampliados em 2×, o formato PNG, a transparência dos cantos, a moldura e a leitura dos estilos. Verificados os links, as regras de rastreamento e `git diff --check`.
- Substituído o comparativo `widgets-na-area-estilos.png` pelos quatro recortes do desktop enviados pelo Bryan. Os cartões foram alinhados em uma grade de duas colunas, na escala original das capturas, com molduras arredondadas individuais e contorno dourado de 2 px no conjunto.
- Verificados a composição de 1202 × 1248 px, os cantos transparentes, a igualdade dos pixels internos de cada painel com a captura correspondente, o hash do PNG após a substituição, os links e `git diff --check`.

### Capa animada do README

- O MP4 `media/readme/ambientes/tokibi-desktop-rec-windows.mp4`, gravado pelo Bryan, passou a ser o vídeo da abertura do README. A capa usa um WebP animado gerado localmente com link relativo para abrir o MP4 completo. A trilha registra a demonstração e referencia o print estático na seção **Widgets na área**.
- Conferidos o MP4 H.264 de 3840 × 2160 com 15,983 s, e os 127 quadros da prévia de 960 × 540 com reprodução em loop, duração de 15,875 s e cerca de 3 MiB. Verificados a sequência visual, o hash da prévia copiada, os links, as exceções específicas de `.gitignore` e `git diff --check`.
- Após a revisão do Bryan, a capa voltou ao PNG original de 2567 × 1447 px. README, trilha e `.gitignore` voltaram a apontar para a apresentação estática, o WebP derivado foi removido e o MP4 original foi preservado como arquivo local ignorado. A referência à capa, a presença do MP4 e `git diff --check` foram conferidos.

### Galeria de widgets no README

- Adicionada a seção **Galeria** com busca, categorias, prévias e o fluxo de adicionar o **Relógio** à área de trabalho e à barra de tarefas. Os cinco prints enviados pelo Bryan renderam três PNGs com a moldura dourada do README. O comparativo reúne as opções da Galeria, o Relógio na lista **Nesta tela** e o widget na barra.
- A captura do Windows mostra o Relógio no wallpaper **Enseada do Sonho** e o painel do widget aberto na barra. Atualizados a trilha e os três caminhos permitidos no `.gitignore`.
- Conferidos as dimensões, os cantos transparentes, a moldura e os pixels internos das capturas e dos recortes. Revisados a composição, os links, as regras de rastreamento e `git diff --check`.
- Incluído um atalho no topo do README para facilitar o acesso à seção **Galeria**. Conferidos o destino `#galeria` e `git diff --check`.

### Páginas e Catálogo do Painel no README

- Adicionada a seção **Painel** e seu atalho no topo do `README.md`. As seis capturas enviadas mostram a **Home** na prévia para celular, os modelos, a edição de blocos, os ajustes da página, o **Relógio** no Catálogo e o filtro **Clima & Céu**.
- Aplicada a moldura dourada aos seis PNGs em `media/readme/painel/`, com dimensões iguais para as capturas de janela e recortes dedicados para o modal e o painel de ajustes. A trilha registra como pendente a prévia da página **Ambiente** com o bloco adicionado.
- Conferidos os seis PNGs, as dimensões, os cantos transparentes, a moldura e os pixels internos. Revisados os recortes, as referências, o atalho e as exceções específicas de `.gitignore`. `git diff --check` passou.
- Acrescentada a imagem `media/readme/painel/paginas-ambiente-previa.png` após o Catálogo, com **Ambiente** em **Celular → Ver como fica** e os cartões **Relógio**, **Previsão** e **Ciclo solar**. O PNG tem 1278 × 1100 px e a mesma moldura do conjunto. Conferidos os pixels internos, a transparência, os links, a regra de rastreamento e `git diff --check`.
- Documentados no README e na trilha os três modos de exibição do Catálogo. O comparativo `media/readme/painel/catalogo-modos-de-exibicao.png` (926 × 1368 px) mostra o mesmo **Relógio** no **Top Notch**, na grade **Tela 12×6** do celular e no visor compacto **ESP32-S3**. Conferidos os pixels internos dos recortes, a moldura, os cantos transparentes, os links locais e a exceção de `.gitignore`.

## 2026-12-18

### Wallpaper vivo: sem piscar quando o renderizador engasga (2026-12-19)

- Hipótese (sem log do Bryan para confirmar): o `OnRendererProcessFailed` do `WallpaperWindow` encerrava o host inteiro em `RenderProcessUnresponsive`, que o WebView2 dispara quando a página só demora a responder (jogo, compilação, CPU alta). O Core então reiniciava o host em 1 s, e isso aparecia como a página recarregando. Na queda da GPU o código sempre dava `Reload()`.
- Agora: travada (`RenderProcessUnresponsive`) é tolerada e só encerra após 4 eventos em 90 s; queda da GPU tenta antes só recompor a superfície e reenviar o estado (espera a confirmação da página por 3 s) e só recarrega se ela não responder; queda do processo de página recarrega a cena dentro do host, sem reiniciar o processo; só a queda do navegador reinicia o host. Mantido o limite de 2 recuperações em 30 s (`RecoverRendererAsync`, antes `RecoverGpuSurfaceAsync`).
- **Não compilado nem testado** (sem `dotnet` aqui): precisa rodar `scripts/publish-wallpaper-host.ps1 -Force` e reiniciar o app.

### Edição: capability ligada e pílula fora do Top Notch (2026-12-19)

- Causa de a edição não carregar o estado, não fechar com Esc nem adicionar widgets ("Sem espaço"): a capability `desktop-edit-window` existia, mas não estava na lista `app.security.capabilities` do `tauri.conf.json`, então a janela de edição ficava sem nenhuma permissão. Adicionada à lista.
- A pílula "Concluir" ficava sob o Top Notch; desceu para `top: 56px`. A edição pede o foco do teclado ao abrir.

### Edição: minimizar tudo ao abrir e voltar sempre (2026-12-19)

- `desktop_edit_open` agora minimiza a janela principal e envia Win+M (`deck_actions::send_key_chord`) antes de criar a janela de edição; o `minimize()` que o front fazia depois foi tirado (podia tirar o foco da edição e deixá-la atrás de outros programas).
- `edit_closed` (Rust) devolve a janela principal (`unminimize`, `show`, `set_focus`) sem depender da página; a edição fecha a própria janela (`core:window:allow-close`) se o pedido ao Core falhar ou se a tela de edição der erro ao montar.
- Rust só conferido na sintaxe; não compilado.

### Modo de edição na área de trabalho + galeria (2026-12-19)

- Tela do mockup "Modo de edição + galeria" (`AreaEdit`), que tinha ficado fora do app, agora existe e cobre também os widgets da barra.
- Janela nova `tokibi-edit` (Rust, `desktop_area.rs`): uma por vez, transparente, sem entrar na barra de tarefas e sem ficar sempre por cima (só "pula" para a frente ao abrir), para a barra do Windows e a do Tokibi continuarem visíveis. A janela principal guarda o estado (`desktop_edit_open`), a edição o lê (`desktop_edit_state`), devolve mudanças (`desktop_edit_commit` → evento `desktop-edit-commit` na janela principal) e fecha (`desktop_edit_close` → `desktop-edit-closed`). As janelas de widgets recebem `desktop-area-editing` e escondem os cartões enquanto a edição os desenha (e `desktop_area_settings` ganhou `editing` para janelas criadas durante a edição). Permissões em `desktop.toml` (`allow-desktop-area-controls` ganhou abrir/fechar; `allow-desktop-edit-surface` novo) e capability `desktop-edit-window.json`.
- Front: `desktop-widgets/edit-mode.ts` (interface, sem Tauri, com `EditBridge` injetável — testado no navegador com um dublê), `edit-window.ts` (liga ao Core), `styles/edit-window.css`; rota `tokibi-edit` em `entry.ts`. `main.ts` (`setupDesktopEdit`) abre a edição, minimiza a janela principal, valida tudo o que volta (`parseAreaLayout`, `parseTaskbarWidgets`, só o monitor aberto) e restaura a janela ao fechar; "Opções" fecha a edição e abre o formulário do widget na aba. O primeiro widget colocado na edição liga "Mostrar widgets" se estava desligado.
- `bar-widgets.ts`: opção `editor` (clique só escolhe; arrastar continua reordenando e trocando de lado) e métodos `select()` e `rect()`. `area-editor.ts`: `refresh()` e `editTarget()`.
- Fora de propósito: o botão "Fixar" do mockup (não há esse estado no app).
- Não compilado/testado no Windows: a parte Rust só passou na checagem de sintaxe; o front passou no `tsc` e foi testado no navegador (selecionar, redimensionar, mover, recusar lugar ocupado, barra, Galeria).

### Enfeites de Natal na faixa da esquerda (2026-12-19)

- A faixa à esquerda dos ícones (`toolsLeft`) é uma caixa à parte, com `overflow: hidden`, e não passava pelo código que põe a guirlanda nas molduras (`frames`).
- `taskbar-window.ts`: novo `leftGarland` (moldura transparente atrás da faixa) mantido por `syncLeftGarland()`; `garlandRects()` também o percorre, então as luzes entram no recorte clicável e no furo sob o cursor.
- `taskbar-window.css`: `.taskbar-live-lane-garland` (sem fundo/borda) e `[data-garland="lane"]::after` (azevinho à esquerda + luzes, sem árvore, Papai Noel nem presentes). Não aparece na Obsidiana, que já tem uma moldura contínua com guirlanda.

### Widget à esquerda dos ícones sem estourar o limite (2026-12-19)

- `bar-widgets.ts`: o lado (esquerda/direita) passa a ser decidido pelo centro do widget arrastado, não pelo ponto onde ele foi agarrado; widget largo agarrado na ponta agora entra na faixa esquerda quando o desenho entra.
- `bar-widgets.ts` + `bar-widgets.css`: `dragstart` cancelado, `user-select: none` e `-webkit-user-drag: none` nos widgets, para a capa/ícones não dispararem o arrastar-imagem nativo.
- Testado na página de teste: `ids=clock,date,wnow,sys&right=600` (sem estouro) arrastando `date` para a esquerda grava `date:L`; `media` (largo) também.

### Faixa à esquerda dos ícones e arrastar widgets na barra (2026-12-19)

- Problema: na barra real os widgets só usavam o vão à direita do último ícone até a bandeja; o que não cabia virava "+1" mesmo com mais de 1100 px livres à esquerda dos ícones centralizados. O Windows é quem posiciona os ícones, então o Tokibi não consegue empurrá-los; a saída foi usar o vão livre da esquerda.
- Layout (`bar-widgets.ts`, `update(entries, available, vertical, lanes)`): a lista vira duas filas. Fixados à esquerda (`side: "left"`) ficam na esquerda; o que não cabe à direita transborda para a esquerda, em ordem de lista; o que não cabe em nenhuma vira o "+N" (reserva o lugar no lado direito, ou no esquerdo se o direito não tiver espaço). Sem faixa (barra lateral, pouco espaço, ou widgets já no vão da esquerda) o comportamento antigo continua igual.
- Barra real (`taskbar-window.ts`): novo elemento `toolsLeft` (mesma moldura de `tools`), ancorado com `right` na borda esquerda do primeiro grupo de ícones, largura máxima = vão livre − 20 px, começando depois do botão de Widgets do Windows (`geometry.leftLimit`, novo, vem do Core). Só existe quando `tools` está à direita dos ícones (`dockSide`).
- Arrastar: `pointerdown` + 6 px de movimento vira arrasto (menos que isso segue sendo clique); um "fantasma" segue o ponteiro, uma marca azul mostra o encaixe e, com a faixa da esquerda vazia, ela aparece tracejada como destino. Ao soltar, `moveEntry` reposiciona na lista e grava `side`. Durante o arrasto uma camada transparente (`taskbar-live-drag-layer`) entra no recorte da janela para o ponteiro não escapar para o Explorer. Esc, perda de foco ou cancelamento de ponteiro desfazem.
- Persistência: a barra aplica a ordem na hora e chama `taskbar_widgets_move`; o Core só repassa ao `main` (`taskbar-widgets-moved`), que reordena a lista guardada, salva e reenvia as preferências. Nada é gravado pelo Core.
- Conferido: tsc sem erros; teste visual na nuvem com uma barra fictícia (ícones no meio) — arrastar entre faixas, reordenar na mesma faixa, soltar na faixa vazia e clique sem arrastar abrindo o painel. Rust só passou por checagem de sintaxe aqui (não compilou); o Windows real não foi testado.

### Painéis ao clicar nos widgets da barra (2026-12-19)

- Conferência: dos widgets da barra, estes já abriam painel (clima, mídia, sistema, bateria, discos, pastas, recentes, prateleira, relógio mundial, contagem regressiva, post-it, conta-gotas, área de transferência, emoji, capturas, Claude, PRs, revisões). Estes agem direto no clique, como no catálogo (atalho, trava do teclado, água, conversor, cronômetro, timer, pomodoro). E sete não faziam nada: Relógio, Relógio analógico, Data, Progresso do tempo, Rede, Próxima tarefa e Contagem de tarefas.
- Agora esses sete abrem painel (arquivo novo `desktop-widgets/bar-flyouts.ts`, ligado em `IMPLS` no `bar-widgets.ts`): Data = calendário do mês com hoje em destaque e próximos compromissos (como na página "Flyouts" do mockup; sem agenda conectada mostra "Agenda ainda não conectada ao Tokibi."); Relógio e Relógio analógico = hora, data por extenso, fuso, semana e dia do ano (o analógico com o mostrador desenhado); Progresso do tempo = dia, semana, mês e ano com barra e o que falta; Rede = download e envio atuais e gráfico recente; Próxima tarefa e Contagem = tarefas abertas por urgência, clicar marca como feita.
- Os textos "Na barra: …" do catálogo (`CLICK_BEHAVIOR`) foram atualizados para esses widgets. O clique nos cartões da área de trabalho não mudou.
- Fica de fora: o painel "Foco" do mockup (anel, sessões e minutos) para o Pomodoro; hoje o clique no Pomodoro inicia/pausa, como diz o catálogo.
- Verificado: `npx tsc --noEmit` sem erros; cada painel aberto no Chromium (cópia da interface) com a barra interativa. **Não testado no Windows**.

### Prévia da barra de tarefas na Galeria (2026-12-19)

- Problema: a Galeria só mostrava o cartão da área de trabalho; não dava para ver como o widget fica na barra de tarefas.
- Agora há o seletor "Prévia na: Área de trabalho | Barra de tarefas" acima das categorias. Em "Barra de tarefas", todos os cartões e o painel Opções mostram o widget dentro de um pedaço da barra, com a largura real (`BAR_SIZE_WIDTH`) e uma etiqueta "Na barra · N× (X px)". A prévia usa o mesmo desenho da barra real (`mountBarWidgets`, modo prévia) e copia estilo, formato, altura e tom da faixa da aba Barra (`#area-bar-strip`), acompanhando mudanças.
- Opções: em modo barra o bloco vira "Largura na barra" (1× a 4×, só as larguras que o widget tem) e o botão Adicionar usa a largura escolhida (antes sempre a primeira). Widgets só da área mostram "Este widget só existe na área de trabalho"; os sem desenho na barra ainda mostram "Na barra de tarefas: em breve".
- Código: `desktop-widgets/area-module.ts` (`mountBarPreview`, `mountWidgetPreview`, `setPreviewView`), `index.html` (seletor `#area-gallery-view`), `styles/area-screens.css` (`.bar-prev-*`). Correção junto: widgets 1× só com texto (ex.: Relógio analógico) agora ficam centralizados no bloco (`bar-widgets.css`, `flex: 0 0 auto` no texto do 1×).
- Verificado: `npx tsc --noEmit` sem erros; capturas no Chromium (cópia da interface) nos formatos Enseada, Obsidiana, Prisma, Mosaico e no estilo Natal. **Não testado no Windows**.

### Cartões iguais ao Catálogo (2026-12-19)

- Problema: na Galeria e na área, vários cartões não respeitavam o tamanho da célula e o conteúdo não parecia com o do Catálogo aprovado (ex.: grupo Clima). Agora cada widget tem um "desenho" próprio, no tamanho exato (116 px por célula + 14 px de vão), copiado do mockup.
- Arquitetura: `desktop-widgets/area-faces.ts` é o registro (`areaFace(id, contexto)`); os desenhos ficam em `area-faces-weather|apps|clocks|calendar|tasks|media|system|tools|extras.ts` e as peças comuns em `area-face-kit.ts` (`h`, ícones, anel, barra, botão redondo). `area-cards.ts` chama `areaFace` antes do desenho antigo (`area()` de `bar-widgets.ts`, que continua valendo para quem não tem face) e marca o cartão com `data-face`; o CSS está em `styles/area-faces.css`.
- Ações dentro do cartão: elementos com `data-act` (voltas do cronômetro, 5/15/25 min do timer, reiniciar/pular do pomodoro, trocar lados do conversor) chamam `widgetInnerAction` (`WidgetImpl.act`) sem acionar o clique do cartão.
- Dados novos no front: `WeatherView` (`feels`, `uv`, `ahead`), `Metrics` (`ramTotalMib`, `rxHistory`), `Feeds.agenda()` (vazio por enquanto) e exemplos da Galeria alinhados ao mockup. O Core precisa de recompilação para entregar `feels`, `uv`, `hourly_ahead` (`notch_weather.rs`) e `ram_total_mib` (`top_notch.rs`, `system_telemetry.rs`); sem isso o front mostra "--" na Sensação, no UV e na RAM, e omite as horas do "Clima agora".
- Decisões: Prateleira não mostra "Solte arquivos aqui" (não há soltar no app); cartões de agenda mostram aviso enquanto não houver fonte; Bateria só tem a linha do computador; a barra da Contagem usa janela de 30 dias; voltas do cronômetro, sessões do pomodoro e o 5/15/25 do timer ficam em memória; o Companion mostra nível e sono no lugar de "feliz · dias juntos".
- Verificado: `npx tsc --noEmit` sem erros; comparação lado a lado com o mockup (Chromium, cópia da interface) nos 42 widgets, nos 4 estilos e nos tamanhos menores. **Não compilado**: o Rust acima. **Não testado no Windows**.

### Telas do mockup levadas para o app (2026-12-19)

- As três telas aprovadas do mockup "Telas do app" (Barra, Área e Galeria) agora são as telas reais da aba Área de Trabalho. Nada do desenho aprovado foi alterado; o que o app não tem ainda ficou de fora (ver abaixo).
- Barra: `index.html` (seção "Widgets na barra" com `#area-bar-strip`, medidor e `#area-bar-list`), `area-module.ts` (linhas com alça de arrastar + setas do teclado, tamanhos que não cabem ficam desativados, interruptor, lixeira, medidor "N ligados · ocupam X px" calculado com `BAR_PREVIEW_ROOM = 600` em `model.ts`) e `main.ts` (a faixa entra em `taskbarPreviews` e recebe `data-style`/formato/altura como as outras prévias).
- Galeria: cartões com prévia viva (`mountAreaCards` com dados de exemplo), busca, chips de categoria e painel Opções (Tamanho, Ajustes pelo formulário real do widget, Onde mostrar, Adicionar/Remover). `area-editor.ts` ganhou `add(id, {size, config})`, `count`, `removeAll` e `monitorLabel`, usados por `main.ts`.
- Área: botões de monitor, lista "Nesta tela" (clicar seleciona o cartão no mapa; lixeira remove) e o inspetor do cartão embaixo dela; o mapa continua sendo o editor real (arrastar, setas, colisão). Estilos novos em `styles/area-screens.css`; a foto grande do topo não aparece mais nesta aba (a faixa da barra faz o papel dela).
- Fora por não existirem no app: olho/interruptor de esconder cartão individual (o Core não tem esse estado; vale a lixeira), bloco "Comportamento", "Editar na área de trabalho" e "Alinhar à grade". Estilo/Unidade/Local da Galeria foram trocados pelo formulário real de cada widget.
- Conferido: `tsc --noEmit` sem erros; no Chromium (cópia da interface) arrastar e teclado na lista da barra, busca/categorias/adicionar/remover na Galeria, selecionar/remover/trocar monitor e estilo na Área, sem erros de JavaScript. **Não validado** no Windows: Rust ainda sem recompilar (widget_open_settings, filtro de protocolos, github_contrib, currency_rates) e o visual dentro do Tauri.

### Pente fino do grupo "Apps e arquivos" (feito em 2026-12-19)

- **Clique abre o ajuste**: novo comando `widget_open_settings(id, uid?)` em `top_notch.rs` (registrado em `wallpaper.rs`, liberado em `permissions/desktop.toml`). O Core deriva barra/área do rótulo da janela, valida `id` (1 a 16 minúsculas/números) e `uid` (`valid_uid`, agora `pub(crate)`), aplica o `widget_cooldown()` e só então mostra a janela `main` e emite `widget-open-settings`. A janela do widget não escolhe o destino. Frontend: `main.ts` valida o id no catálogo, abre a aba e chama `areaModule.openBarConfig(id)` ou `areaEditor.selectCard(uid)`.
- **Widgets sem configuração**: `bar-widgets.ts` ganhou `setup`/`widgetNeedsSetup`/`openWidgetSettings` (shortcut, favs, shelf, apps); `area-cards.ts` abre o ajuste antes da ação do cartão. Faces vazias passam a dizer "Clique para configurar".
- **Catálogo**: `catalog.ts` tem `CLICK_BEHAVIOR` e `widgetClickLines(id)` para os 42 widgets; a Galeria (`area-module.ts`) exibe "Na barra/Na área".
- **Recentes**: `widget_launch.rs` filtra itens de protocolo (`looks_like_protocol_link`) em `recent_name_is_acceptable`; teste novo `protocol_links_are_not_recent_files`.
- **CSS**: `area-cards.css` (colunas `minmax(0,1fr)` no corpo dos cartões), `bar-widgets.css` (`.dw-folders` e grade de contribuições com células quadradas), `area-widgets.css` (`.area-card-click`, destaque da linha).
- **Mockup "Telas do app"** (Canvas) refeito a partir do HTML e do catálogo reais, mais uma tela "Grupo 1 · Apps e arquivos".
- Verificado: `npx tsc --noEmit` sem erros. **Não compilado**: todo o Rust (incluindo `widget_open_settings` e o teste novo). Não testado no Windows.

### Gráfico de contribuições e Conversor de moedas

- **Contribuições (`contrib`, área 4×2)**: novo `github_contrib.rs`. Consulta GraphQL fixa (`viewer.contributionsCollection.contributionCalendar`, só contagens) executada por `gh api graphql`, com o `gh` que o Hub já usa (`resolve_gh_executable` virou `pub(crate)`); nenhum token passa pelo Tokibi. Limites: 15 s de tempo, 256 KiB de saída, 54 semanas × 7 dias, contagens até 9999; cache de 15 min (falhas 2 min) e uma consulta por vez (`FETCHING`). O comando `top_notch_widget_contrib` só consulta se `github_enabled` estiver ligado (novo `github_monitoring_enabled()` em `gadgets_hub_engine.rs`); caso contrário devolve `disabled` e o cartão diz o que ligar. Estados `needs_auth` e `unavailable` tratados como no Hub.
- **Moedas (`conv`, categoria `currency`)**: novo `currency_rates.rs`, com `widget_currency_rates`. Rede nova liberada: **apenas `api.frankfurter.dev`**, acrescentado à lista fixa de `https_get_bounded` em `weather_engine.rs` (que virou `pub(crate)`; WinHTTP, TLS, 256 KiB, tempo limite). O caminho é constante (`/v1/latest?symbols=...`); a janela não escolhe endereço, moeda nem parâmetros. A resposta só aceita as 9 moedas da lista, valores finitos e positivos e data AAAA-MM-DD. Cache de 1 h (falhas 2 min), uma consulta por vez; cotações antigas continuam valendo se a nova falhar. Nenhum dado do usuário sai do computador. Os dados são do BCE: cotação de referência diária, não de mercado em tempo real (o rótulo do widget informa o dia).
- Frontend: `converter.ts` (categoria Moedas, `parseCurrencyRates`, `convert` passa pelo euro), novo `currency-rates.ts` (só o Conversor em modo Moedas pede cotações; sem janela visível ou logo após falha não pede), feeds `rates` (repasse de avisos, sem rede própria) e `contrib` (leitura a cada 10 min só com a janela visível; descarta ao parar), `fillContribGraph` e impl `contrib` em `bar-widgets.ts`, CSS, ids em `area-model.ts`.
- Ids/permissões (Rust não compilado): `permissions/desktop.toml` (2 comandos), `wallpaper.rs` (registro), `taskbar.rs` `DATA_WIDGET_IDS` 19 (+`conv`), `desktop_area.rs` `READY_IDS` 39 (+`contrib`) e `DATA_IDS` 23 (+`conv`, `contrib`). Estar nas listas DATA só autoriza a janela a chamar os comandos de dados (e, na barra, acorda a mídia, como os demais).
- Limitações: o gráfico mostra no máximo as semanas que cabem (`w × 7`); o calendário vem sem fuso do usuário (do GitHub); sem ARS (o BCE não publica); `gh` ausente ou sem login mostra aviso.
- Verificação feita: `npx tsc --noEmit` sem erros; teste em Node de conversão (10 USD→BRL, BRL→EUR, GBP→USD), validação das cotações (moeda desconhecida, valor negativo, data inválida, tabela vazia) e valores padrão do par USD→BRL. Testes de Rust escritos (`github_contrib`: 3, `currency_rates`: 2) e **não executados**; compilação do Rust não feita.

### Widgets de tarefas (Próxima tarefa, Lista de tarefas, Contagem)

- Fonte de dados: as tarefas da página Rotinas (`localStorage`, chave `tokibi-desktop.routines.v1`). Não passam pelo Core e não usam comandos novos. Só se lê e se troca o campo `done`; o resto de cada registro é preservado exatamente (inclusive campos que este código não conhece), e a leitura é refeita imediatamente antes de gravar.
- Novo `desktop-widgets/tasks-store.ts` (`parseTasks`, `toggleTask`, `subscribeTasks`, `openTasksByUrgency`, `dueCount`, `dueLabel`); feed `tasks` em `bar-feeds.ts` que só observa enquanto há widget assinando (evento `storage` + conferência a cada 5 s com a janela visível) e descarta os dados ao parar; impls `nexttask`, `counter`, `tasks` em `bar-widgets.ts`; ícone `task`; CSS; ids em `model.ts`/`area-model.ts` e `READY_IDS` de `desktop_area.rs` (38; Rust não compilado). A barra não valida id no Core, então nada mudou em `taskbar.rs`.
- `routines-module.ts`: passou a reler as tarefas no evento `storage` (sem redesenhar se há uma linha em edição) e ao abrir a página, para um "feito" marcado pelo widget não ser sobrescrito por uma cópia antiga.
- Pressuposto a confirmar no Windows: as janelas do app compartilham o mesmo `localStorage`. Se não compartilharem, os widgets aparecem vazios (aviso "Crie tarefas na página Rotinas") e será preciso mover as tarefas para o Core.
- Regra adotada para a lista: "hoje" e "atrasadas" (dia anterior e ainda abertas); a próxima tarefa considera também dias futuros se não houver nada pendente antes. As tarefas não têm hora, só dia.
- Fora de escopo: widgets de Agenda (`next`, `dateev`, `dateag`): não há eventos com horário em nenhum lugar do app.
- Verificação feita: `npx tsc --noEmit` sem erros; teste em Node de leitura (descarte de registros inválidos), ordem de urgência, contagem, rótulos de prazo e `toggleTask` (preserva campos extras e registros alheios). Não feita: compilar o Rust e testar no Windows.

### Widget Área de transferência

- Decisão de privacidade (o usuário não definiu regras, adotei as mais conservadoras; ajustáveis): só memória, 5 itens, 300 caracteres, 30 minutos, só texto, prévia de 60 caracteres para a janela, pausar e limpar. Nada de imagem, arquivo ou HTML da área de transferência.
- Core (não compilado): novo `clipboard_history.rs` (`snapshot`, `copy_back`, `control`, 3 testes). O histórico só é atualizado quando o widget pede (a cada 2 s, só com a janela visível) e compara o número de sequência da área de transferência; o primeiro pedido só marca o ponto de partida. Itens com os formatos `ExcludeClipboardContentFromMonitorProcessing` ou `CanIncludeInClipboardHistory` são ignorados (convenção dos gerenciadores de senha). Leitura limitada ao tamanho do bloco e a 300 unidades; textos maiores são descartados, não cortados.
- Comandos novos em `top_notch.rs`: `widget_clipboard_state` (devolve número, prévia e idade, nunca o texto inteiro), `widget_clipboard_paste(id)` (só aceita números de itens que o Core listou; com intervalo mínimo), `widget_clipboard_control(action)` (`pause`/`resume`/`clear`, o resto é recusado). Registrados em `wallpaper.rs` e `permissions/desktop.toml`; ids em `taskbar.rs` (18) e `desktop_area.rs` (35 prontos, 21 com dados). `copy_text` virou `pub(crate)`.
- Frontend: feed `clip` em `bar-feeds.ts` (descarta o que leu ao deixar de ser assinado), `fillClipPanel` e impl `clip` em `bar-widgets.ts`, ícone `clip`, CSS, `model.ts`, `area-model.ts`, `catalog.ts`.
- Limites conhecidos: o histórico só enxerga o que foi copiado enquanto o widget está visível e a cada 2 s (cópias seguidas mais rápidas perdem a anterior); a prévia fica visível na tela; o que o próprio Tokibi copia (emoji, cor) também entra, porque não leva a marca de privado.
- Verificação feita: `npx tsc --noEmit` sem erros. Não feita: compilar o Rust, rodar os testes novos e testar no Windows (copiar texto, copiar senha de gerenciador, pausar, limpar).

### Widget Conta-gotas

- Escopo e segurança: sem sobreposição de tela nem captura de imagem. `widget_pick_color` (assíncrono) espera 3 s no Core e lê um pixel com `GetCursorPos` + `GetPixel`; só uma espera por vez (`PICKING_COLOR`), mais o intervalo mínimo de 600 ms. Devolve apenas `#RRGGBB`. `widget_copy_color(hex)` só aceita o formato exato `#RRGGBB` (`color_is_valid`), então não serve para pôr texto qualquer na área de transferência. O histórico (8 cores) fica no armazenamento local da janela; cores não são dado sensível.
- Limitação conhecida: sem lupa ou retículo, o usuário aponta o cursor às cegas durante os 3 s e vê a cor depois. Um conta-gotas ao vivo exigiria uma janela de sobreposição em tela cheia que captura cliques; ficou para uma etapa própria, com revisão de segurança.
- Core (não compilado): `widget_launch.rs` (`pick_color_under_cursor`, `color_is_valid`, `copy_color`, teste novo), `top_notch.rs` (2 comandos), `wallpaper.rs`, `permissions/desktop.toml`, `taskbar.rs` e `desktop_area.rs` (ids).
- Frontend: `bar-widgets.ts` (`picker`, `fillPickerPanel`, histórico em `localStorage`, contagem ligada aos relógios da barra com rede de segurança de 5 s), `model.ts`, `area-model.ts`, `catalog.ts` (sem a permissão "Captura de tela"; descrição), ícone `drop` no sprite, CSS.
- Verificação feita: `npx tsc --noEmit` sem erros. Não feita: compilar o Rust, rodar o teste novo e pegar uma cor de verdade no Windows.

### Widget Trava do teclado

- Decisões de segurança (tomadas sem consulta, por serem as mais conservadoras): a trava só descarta eventos, sem ler, guardar ou registrar tecla alguma; dura no máximo 300 s, com relógio no Core independente da janela; um segundo clique destrava; o gancho morre com o processo; Ctrl + Alt + Del não passa por ganchos. A duração vem da configuração guardada pelo Core e só aceita 15, 30, 60, 120 ou 300 s (qualquer outro valor vira 30); a janela só diz travar ou destravar. Travar usa o intervalo mínimo de 600 ms; destravar nunca espera.
- Core (não compilado): novo `keyboard_lock.rs` (gancho `WH_KEYBOARD_LL` numa thread própria com laço de mensagens, geração para o relógio não encerrar uma trava mais nova, 2 testes), `top_notch.rs` (`widget_keyboard_lock`), `lib.rs`, `wallpaper.rs`, `permissions/desktop.toml`, `taskbar.rs` e `desktop_area.rs` (ids). Ponto de atenção ao compilar: `SetWindowsHookExW` com módulo nulo para gancho global de baixo nível; se o Windows recusar, o widget mostra "O Windows não permitiu travar o teclado".
- Frontend: `widget-config.ts` (`parseKeyboardLockConfig`, seletor de duração), `bar-widgets.ts` (`kbd`, contagem regressiva ligada aos relógios da barra, contexto de clique ganhou `uid`), `area-cards.ts` (passa o `uid` ao clique), `model.ts`, `area-model.ts`, `catalog.ts`, ícone `lock` no sprite.
- Limitação conhecida: cada janela (barra e área) guarda sozinha o fim previsto da contagem; a verdade é o Core. Travar numa e tentar travar na outra devolve "O teclado já está travado.".
- Verificação feita: `npx tsc --noEmit` sem erros; teste em Node da configuração. Não feita: compilar o Rust, rodar os testes novos e travar o teclado de verdade.

### Widget Prateleira

- Escopo: o arrastar e soltar de arquivos está desligado nas janelas (`dragDropEnabled: false`) e as janelas dos widgets não têm foco, então a Prateleira recebe os arquivos por caminho completo digitado ou colado em Configurar, como as Pastas favoritas (o Explorer copia o caminho com aspas e o formulário as retira). Soltar arquivos direto no cartão ficou para uma etapa própria: exigiria ligar o evento nativo de soltar e tratar caminhos que vêm do sistema, não da janela.
- Segurança: `widget_open_shelf(uid, index)`; o caminho vem da configuração guardada pelo Core (`card_config` ou `bar_widget_config`), é revalidado por `path_is_acceptable` (unidade local, sem `..`, sem controle, até 120 caracteres), precisa ter extensão fora de `BLOCKED_EXTENSIONS` (agora com 29, incluindo `jar`, `url`, `msc`, `py`, `appx`, `msix`) e ser um arquivo comum existente (`symlink_metadata`). Mesmo intervalo mínimo de 600 ms.
- Core (não compilado): `widget_launch.rs` (`shelf_file_at`, `open_shelf_file`, `path_is_acceptable`, teste novo), `top_notch.rs`, `wallpaper.rs`, `permissions/desktop.toml`, `taskbar.rs` e `desktop_area.rs` (ids).
- Frontend: `widget-config.ts` (`parseShelfConfig`; o formulário das Pastas favoritas virou `fillPathRows`, compartilhado), `bar-widgets.ts` (`shelf`; `fillFolderList` ganhou `kind`), `model.ts`, `area-model.ts`, `catalog.ts` (descrição).
- Verificação feita: `npx tsc --noEmit` sem erros; teste em Node de `parseShelfConfig` (aspas retiradas; `.exe`, `.PS1`, sem extensão, relativo, `..` e UNC descartados; nome padrão) e de `parseFoldersConfig` após a refatoração. Não feita: compilar o Rust, rodar o teste novo e abrir um arquivo no Windows.

### Widget Capturas de tela

- Segurança: comandos `top_notch_widget_shots` (lista nome e hora, até 8), `widget_open_shot(name)` e `widget_start_capture`. O nome é revalidado por `shot_name_is_acceptable` (sem separadores de caminho, `:` ou caracteres de controle, até 120 caracteres, só `png/jpg/jpeg/bmp/gif/webp`), procurado dentro da pasta de capturas (arquivo comum, não link simbólico) e aberto pelo shell. `ms-screenclip:` é fixo. Os dois comandos de ação usam o mesmo intervalo mínimo de 600 ms. Nunca se enviam pixels nem caminhos à janela.
- Pasta: `%USERPROFILE%\Pictures\Screenshots`, ou a do OneDrive quando só ela existe. Pastas de captura movidas para outro lugar não são encontradas (limitação conhecida; o caminho oficial do Windows exigiria `SHGetKnownFolderPath`).
- Core (não compilado): `widget_launch.rs` (`list_shots`, `open_shot`, `start_capture`, `screenshots_dir`, teste novo), `top_notch.rs` (3 comandos), `wallpaper.rs`, `permissions/desktop.toml`, `taskbar.rs` e `desktop_area.rs` (ids).
- Frontend: nova fonte `shots` em `bar-feeds.ts` (leitura a cada 15 s, só com assinante e janela visível), `bar-widgets.ts` (`shots`, `fillShotsPanel`; `fillRecentList` ganhou `command` e `empty`), `model.ts`, `area-model.ts`, `catalog.ts` (sem a permissão "Pasta de capturas"; descrição), ícone `shot` no sprite, CSS.
- Verificação feita: `npx tsc --noEmit` sem erros. Não feita: compilar o Rust, rodar o teste novo e capturar de fato no Windows.

### Widget Companion Tokibi

- Frontend: novo `companion.ts` (`mountCompanion`): canvas de 128 px com o `PetStage` da aba Pets, carregado sob demanda por `import()` (o código e as folhas só entram quando existe um cartão); lê `readPetsState` e `readDeckPetDisplayState` uma vez por segundo; laço de ~15 quadros por segundo que para quando o cartão sai da tela (`isConnected`) ou a janela fica oculta e retoma em `visibilitychange`. Só leitura: não chama `awardPetXp` nem grava estado. `bar-widgets.ts` (`pet`, chave fixa para o cartão não refazer o canvas), `area-model.ts`, `catalog.ts` (sem tamanho de barra; descrição), CSS.
- Core (não compilado): só `desktop_area.rs` (`READY_IDS` 30). Sem comando, permissão ou dado novos.
- Decisão: fora da barra (o catálogo previa 1×), porque a barra já tem a Succubus andando e o desenho do tile não comporta um canvas animado.
- Verificação feita: `npx tsc --noEmit` sem erros. Não feita: ver o cartão no Windows (nascimento do ovo, formas, dormir) nem medir o uso de CPU com o cartão aberto.

### Widget Emoji

- Segurança: o pedido da janela é `widget_copy_emoji(uid, index)`; o texto vem da configuração guardada pelo Core (`card_config` ou `bar_widget_config`), é revalidado por `emoji_is_acceptable` (até 8 caracteres, só pictogramas, ZWJ, seletor, aro de tecla, etiquetas e base de tecla, com ao menos um pictograma) e só então vai para a área de transferência. Texto comum, dígitos soltos e comandos são recusados, para o widget não servir de forma de colocar texto arbitrário na área de transferência. Mesmo intervalo mínimo de 600 ms dos outros widgets. Esta cópia não usa os marcadores de privacidade do cofre (emoji não é segredo) e entra no Histórico do Windows (Win + V).
- Core (não compilado): `widget_launch.rs` (`copy_emoji`, `emoji_at`, `emoji_is_acceptable`, `copy_text`, 2 testes novos), `credential_vault.rs` (`ClipboardGuard` e `set_clipboard_raw_bytes` passam a `pub(crate)`, sem mudar o comportamento da cópia do token), `top_notch.rs` (`widget_copy_emoji`), `wallpaper.rs`, `permissions/desktop.toml`, `taskbar.rs` e `desktop_area.rs` (ids de dados, prontos e de configuração).
- Frontend: `widget-config.ts` (`isEmoji`, `parseEmojiConfig`, campo de texto que separa por grafema), `bar-widgets.ts` (`emoji`, `fillEmojiGrid`), `model.ts`, `area-model.ts`, `catalog.ts` (descrição: "Os que você mais usa" virou lista escolhida pelo usuário), CSS.
- Verificação feita: `npx tsc --noEmit` sem erros; teste em Node de `isEmoji` e da configuração (😀, ❤️, família com ZWJ, 1️⃣, bandeira e tom de pele passam; "abc", "123", "rm -rf", vazio e 9 emojis não). Não feita: compilar o Rust, rodar os testes novos e copiar de fato no Windows.

### Widget Conversor (unidades)

- Só cálculo no frontend: novo `converter.ts` (categorias, `convert`, `formatAmount`, `nextValue`, `parseConverterConfig`); sem rede, sem comando novo e sem permissão nova. As janelas de widgets não recebem foco do teclado, então não há campo de digitação: o valor muda por clique e o sentido por botão direito (estado só na sessão, por configuração).
- Core (não compilado): `desktop_area.rs` (`READY_IDS` 28, `CONFIG_IDS` 7) e `taskbar.rs` (`BAR_CONFIG_IDS` 6); o widget não entra nas listas de dados.
- Frontend: `widget-config.ts` (formulário medida/de/para/valor), `bar-widgets.ts` (`conv`), `model.ts`, `area-model.ts`, `catalog.ts` (sem a permissão "Internet"; descrição trocada).
- Moedas: não feitas. Pedem um host novo de cotações na allowlist do Core (hoje só Open-Meteo e geolocalização), decisão pendente.
- Verificação feita: `npx tsc --noEmit` sem erros; teste em Node (km→mi, lb→kg, °C→°F, °F→K, km/h→mph, galão→L, unidade inválida, formatação pt-BR, ciclo de valores, saneamento da configuração). Não feita: compilar o Rust e ver o cartão no Windows.

### Widget Coleção de apps

- Reaproveita o widget Atalho: configuração `{"items":[{id,label,color}]}` (até 4, sem `id` repetido), cada botão chama `widget_run_shortcut(id)`; nenhum comando novo e nenhuma permissão nova. O Core continua aceitando só atalhos de programa ou link sem alternância.
- Core (não compilado): `desktop_area.rs` (`READY_IDS` 27, `CONFIG_IDS` 6, `DATA_IDS` 15; a configuração de 4 atalhos cabe nos 1000 caracteres).
- Frontend: `widget-config.ts` (`parseAppsConfig`, formulário com 4 vagas alimentadas pelo Painel), `bar-widgets.ts` (`apps`), `area-model.ts`, `catalog.ts` (descrição), CSS (`.dw-apps`).
- Verificação feita: `npx tsc --noEmit` sem erros; teste em Node de `parseAppsConfig` (limite de 4, repetidos e ids inválidos descartados, cor padrão). Não feita: compilar o Rust e ver o cartão em 2×1 na área real.

### Correção de compilação e widget Arquivos recentes

- `taskbar.rs`: `bar_widget_config` falhava com E0716 (estado gerenciado temporário); o estado agora fica em uma variável até o fim da função. Não recompilado.
- Segurança de Arquivos recentes: a janela pede só `top_notch_widget_recent` (nome e hora) e `widget_open_recent(name)`. O Core revalida o nome (sem separadores, `:` ou caracteres de controle; até 120 caracteres; sem extensão de programa/script/atalho), procura `<nome>.lnk` na pasta Recent do usuário (arquivo comum, não link simbólico) e abre pelo shell, com o mesmo intervalo mínimo de 600 ms dos outros widgets. Limite de 8 itens.
- Core (não compilado): `widget_launch.rs` (`list_recent`, `open_recent`, teste `recent_names_reject_paths_and_programs`), `top_notch.rs` (2 comandos), `wallpaper.rs`, `permissions/desktop.toml`, `taskbar.rs` e `desktop_area.rs` (ids de dados e prontos).
- Frontend: nova fonte `recent` em `bar-feeds.ts` (leitura a cada 15 s, só com a janela visível e com assinante), `bar-widgets.ts` (`recent`, `ago`, `fillRecentList`), `model.ts`, `area-model.ts`, `catalog.ts`, ícone `file` no sprite, CSS.
- Verificação feita: `npx tsc --noEmit` sem erros. Não feita: compilar o Rust, rodar o teste novo e abrir um item no Windows.

### Widget Pastas favoritas

- Segurança: o pedido da janela de widgets é só `uid` (cartão da área) e `index`; o caminho nunca vem dela. O Core lê a configuração guardada (`desktop_area::card_config` para o cartão do monitor da própria janela, `taskbar::bar_widget_config` para o item ligado da barra), valida o formato (unidade local, sem `..`, sem caracteres de controle, até 100 caracteres), confere que é uma pasta existente e abre pelo shell. Compartilha o intervalo mínimo de 600 ms com o widget Atalho (`widget_cooldown`).
- Core (não compilado): novo `widget_launch.rs` (com 2 testes), `top_notch.rs` (`widget_open_folder`), `taskbar.rs`, `desktop_area.rs` (ids: `READY_IDS` 25, `CONFIG_IDS` 5, `DATA_IDS` 13; limite de configuração 600 → 1000), `lib.rs`, `wallpaper.rs`, `permissions/desktop.toml`.
- Frontend: `widget-config.ts` (`parseFoldersConfig`, formulário com 5 linhas nome + caminho, limite 1000), `bar-widgets.ts` (`favs` com face, painel e corpo do cartão; `uid` no contexto da área), `area-cards.ts`, `model.ts`, `area-model.ts`, `catalog.ts` (barra 1×–2×, descrição sem prometer "mais usadas": a lista é a que o usuário escreve), CSS.
- Verificação feita: `npx tsc --noEmit` sem erros; teste em Node da leitura (caminho relativo, UNC e `..` descartados; nome padrão a partir da pasta; limite de 5). Não feita: compilar o Rust, rodar os testes novos e abrir uma pasta no Windows.

### Widget Atalho

- Decisão de segurança: o widget não guarda caminho nem endereço. A configuração tem só `id`, nome e cor do atalho; o Core procura o `id` entre os atalhos cadastrados no Painel (os mesmos do Deck, com a lista de programas permitidos) e executa por `execute_shortcut_safely`. Recusa atalho de alternância, `Command`, `Macro` e qualquer `id` fora do formato `[A-Za-z0-9_-]{1,40}`; intervalo mínimo de 600 ms entre execuções.
- Core (não compilado): `gadgets_hub_engine.rs` (`GadgetsHubRuntimeManager::run_widget_shortcut`), `top_notch.rs` (comando `widget_run_shortcut`, `shortcut_id_is_valid` e teste `widget_shortcut_id_accepts_only_safe_identifiers`), `wallpaper.rs` (registro), `permissions/desktop.toml` (`allow-taskbar-notch-data`), `desktop_area.rs` (`READY_IDS` 24, `CONFIG_IDS` 4, `DATA_IDS` 12), `taskbar.rs` (`DATA_WIDGET_IDS` 10, `BAR_CONFIG_IDS` 4). O widget conta como "de dados" para liberar o comando nas janelas da barra e da área.
- Frontend: `widget-config.ts` (`parseShortcutConfig`, escolha do atalho lida de `get_gadgets_hub_state` só com programa/link sem alternância), `bar-widgets.ts` (`shortcut`, `click` agora recebe a configuração, aviso de erro por 4 s, `badge` na face), `area-cards.ts`, `model.ts`, `area-model.ts`, `catalog.ts` (barra 1×–3×, descrição), CSS da barra e dos cartões.
- Verificação feita: `npx tsc --noEmit` sem erros; teste em Node da leitura da configuração (id inválido, cor inválida, rótulo longo, padrão). Não feita: compilar o Rust, rodar o teste novo e testar o clique no Windows.

### Widget Mês (calendário do mês)

- Escolhido por ser só interface: não precisa de dado novo nem de comando do Core. Cartão 2×2 só na área, com título (mês e ano), cabeçalho D S T Q Q S S e os dias; hoje em destaque. Sem marcas de evento (não há fonte de agenda); `catalog.ts` deixou de pedir "agenda".
- Arquivos: `bar-widgets.ts` (`cal`), `area-model.ts` (ids da área), `catalog.ts`, `area-cards.css`; Core (não compilado): `desktop_area.rs` (`READY_IDS` 23).
- Verificação feita: `npx tsc --noEmit` sem erros. Não feita: compilar o Rust e ver o cartão no app (a altura de 2×2 pode apertar em meses com 6 semanas).

### Configuração dos widgets na barra (Relógio mundial, Contagem regressiva, Post-it)

- Decisão: o item da lista da barra ganhou `config` (JSON curto como texto), igual ao cartão da área; o formulário é o mesmo (`fillConfigEditor`) e abre logo abaixo da linha do widget, pelo botão "Configurar" (um aberto por vez).
- Frontend: `model.ts` (`config` na entrada, leitura normalizada, ids prontos), `catalog.ts` (tamanhos de barra: world e count 1×–3×, note 2×–4×), `bar-widgets.ts` (faces de barra dos três, `config` no contexto, redesenho quando a configuração muda), `area-module.ts` (botão, formulário e configuração inicial ao adicionar), `area-widgets.css`.
- Core (não compilado): `taskbar.rs` (`BarWidget.config`, `bar_config_allowed`, teste `bar_widget_config_is_kept_only_for_configurable_widgets_within_limits`). Configuração fora das regras (widget que não aceita, mais de 600 caracteres ou caractere de controle) some, e o widget continua na lista. Sem o Rust novo a configuração simplesmente não é gravada.
- Correção após o primeiro teste (cidade "bugada" no Relógio mundial): cada escolha regravava a lista e redesenhava o formulário, que apagava as vagas vazias (uma cidade escolhida na vaga 3 com a 2 vazia pulava para a vaga 2), perdia o foco e a rolagem, e repetir uma cidade em outra vaga era descartado em silêncio. Agora `area-module.ts` não redesenha a lista enquanto grava a configuração (`keepForm`) e `widget-config.ts` desabilita, em cada vaga, as cidades já escolhidas nas outras.
- Clique nos três widgets: não fazia nada porque não tinham painel. Agora abrem painel (`bar-widgets.ts`, `flyout`): Relógio mundial lista as cidades com hora e "hoje/amanhã/ontem", Contagem regressiva mostra os dias e a data por extenso, Post-it mostra a nota inteira na cor escolhida. O painel recebe a configuração do item (`config` no contexto) e o bloco "+N" também. Estilos em `bar-widgets.css`.
- Efeito colateral encontrado e corrigido: os cartões da área que usam a face da barra (ex.: Atividade) perderam o ícone com a nova face de anel. `paintLead` agora é exportado e usado também por `area-cards.ts` (classe base `dw-lead`), com o CSS do anel, folha e capa em `area-cards.css`.
- Verificação feita: `npx tsc --noEmit` sem erros. Não feita: compilar o Rust, rodar o teste novo e testar no app.

### Widget Bateria

- Dado: a telemetria já lia a bateria (`battery_present/percent/charging`); `WidgetMetrics` (`top_notch.rs`) ganhou `battery_percent` (vazio sem bateria) e `battery_charging`, preenchidos em `system_telemetry.rs::notch_metrics`. Sem novo comando nem permissão: segue o `top_notch_widget_metrics` já liberado.
- Core (não compilado): `top_notch.rs`, `platform/windows/system_telemetry.rs`, `desktop_area.rs` (`READY_IDS` 22, `DATA_IDS` 11), `taskbar.rs` (`DATA_WIDGET_IDS` 9).
- Frontend: `bar-feeds.ts` (campos e leitura validada, dados de exemplo), `bar-widgets.ts` (`bat` com face de anel, painel e corpo do cartão; `batteryState`), `model.ts`, `catalog.ts` (descrição só do notebook; fone e celular não têm fonte de dados).
- Alerta: até 15% vermelho, até 30% âmbar, carregando verde.
- Verificação feita: `npx tsc --noEmit` sem erros. Não feita: compilar o Rust e ver o widget no app.

### Widgets da barra: acabamento visual dos mockups

- Motivo: o usuário achou os widgets da barra feios e abaixo do nível dos mockups/prévia. Diferenças encontradas: linha única com texto pequeno, sem segunda linha (rótulo), ícone pequeno, sem anel, sem folha de calendário, sem capa/controles na mídia e sem realce ao passar o mouse.
- `bar-widgets.ts`: `Face` ganhou `ring`, `ringText`, `leaf`, `art`, `controls` e `tone`; novo `paintLead`; faces de Sistema (anel da CPU), Pomodoro e Timer (anel de progresso), Data (folha), Clima (cidade na segunda linha), Rede (↓ e ↑ em duas linhas), Mídia (capa e botões em 4×) e Relógio ajustadas; a segunda linha agora aparece a partir de 2× (3× quando há anel ou folha) e a barrinha de progresso a partir de 3×.
- `styles/bar-widgets.css` reescrito com a unidade `--u` (1 px na barra real, escala da barra na prévia) e `--tile-h` (40 px confortável, 32 px compacto, limitado pela altura real da barra); `styles/taskbar-preview.css`: preenchimento `#1b1d22` e borda `#ffffff1f` do Mosaico.
- Larguras dos widgets da barra ajustadas (`BAR_SIZE_WIDTH` em `model.ts`: 48/120/172/260 px, antes 48/98/150/240): em 2× o texto de apoio (ex.: cidade do Clima) saía cortado ("São Pa…").
- A altura real da barra vem do Explorer (`--native-height`); o bloco usa até 40 px dentro dela. Não alterei a altura da barra.
- Verificação feita: `npx tsc --noEmit` sem erros. Não feita: conferência visual no app (só o usuário abre a barra) e compilação do Rust (nenhuma mudança em Rust neste item).

### Widgets: configuração por widget (Relógio mundial, Contagem regressiva, Post-it)

- Decisão de desenho: a configuração fica em cada cartão como texto JSON curto (`config`), e não em um repositório à parte, para acompanhar o cartão ao mover, redimensionar ou remover. O Core não interpreta o conteúdo: só aceita `config` em `world`, `count` e `note`, até 600 caracteres e sem controle; quem interpreta é o `widget-config.ts`, que descarta o que não reconhece (fusos fora da lista, data inexistente, cor desconhecida, texto acima de 200 caracteres).
- Como se edita: a janela da área não recebe foco nem teclado, então a configuração é feita no painel de ajustes do editor da aba Área de Trabalho; cada alteração confirmada (`change`) grava só a configuração e mantém o painel aberto (`keepInspector`), sem perder o foco.
- Frontend: novo `desktop-widgets/widget-config.ts`; `area-model.ts` (`config` na entrada, ids prontos), `area-editor.ts` (formulário no Inspetor, `setConfig`, configuração inicial ao adicionar), `bar-widgets.ts` (`world`, `count`, `note` e `AreaContext.config`), `area-cards.ts` (repassa `config`; a assinatura de redesenho vem da chave do corpo), `styles/area-cards.css`, `styles/area-widgets.css`. Core: `desktop_area.rs`.
- Fora da barra por enquanto: os três só existem na área; a barra ainda não tem onde editar configuração por item.
- Verificação feita: `npx tsc --noEmit` sem erros; teste em Node (transpilando os módulos) da leitura e normalização das três configurações e do `parseAreaLayout` com `config` (cartão sem widget configurável perde o campo; widget configurável sem `config` recebe o padrão). **Não feito:** compilar o Rust e rodar os testes, e ver os três cartões e o formulário no app.

### Widgets: segundo lote da fase 3 (Limites do Claude, Armazenamento, Pull requests, Esperando você)

- Como os dados chegam: o coletor de IA/GitHub (`ai_telemetry`) renova o próprio cache em segundo plano quando ele vence (`current_snapshot` dispara a coleta), e a telemetria de sistema já guarda os discos na última amostra. Por isso o comando novo só lê cache e **não cria polling no Core**; no frontend a fonte `hub` lê a cada 15 s, só enquanto algum cartão a usa e pulando a leitura com a janela oculta.
- Core (não compilado): `top_notch.rs` (structs `Glance*`/`WidgetGlance`, comando `top_notch_widget_glance`, teste `widget_glance_keeps_only_claude_and_limits_lists`), `gadgets_hub_engine.rs` (`GadgetsHubRuntimeManager::widget_glance`), `platform/windows/system_telemetry.rs` (`notch_disks`), `wallpaper.rs` (registro do comando), `permissions/desktop.toml` (`allow-taskbar-notch-data`), `taskbar.rs` (`DATA_WIDGET_IDS` 4→8), `desktop_area.rs` (`READY_IDS` 14→18, `DATA_IDS` 6→10).
- Frontend: `bar-feeds.ts` (tipos `Hub*`, `parseGlance` com validação campo a campo, fonte `hub`, dados de exemplo), `bar-widgets.ts` (quatro widgets com face de barra, painel e corpo do cartão), `model.ts` (ids prontos), `catalog.ts` (descrição de Limites do Claude), `styles/area-cards.css`, `public/icons/taskbar-icons.svg` (ícones `disk`, `pr`, `gauge`).
- Limite conhecido: o comando usa a mesma checagem das métricas (`require_data_surface`); qualquer janela da barra ou da área que esteja liberada para dados pode chamá-lo, mesmo sem um destes quatro widgets. As janelas são código do próprio app, então o risco é baixo, mas não há um portão só para os widgets do Hub.
- Verificação feita: `npx tsc --noEmit` sem erros; conferência por script de que os ids prontos do TypeScript são exatamente os 18 de `READY_IDS` em Rust e de que os tamanhos declarados dos arrays (`READY_IDS`, `DATA_IDS`, `DATA_WIDGET_IDS`) batem com o conteúdo. **Não feito:** compilar o Rust e rodar os testes, e ver os quatro cartões com dados reais no app.

### Widgets: primeiro lote da fase 3 (Previsão, Condições, Relógio analógico)

- Levantamento do que falta no catálogo: os de Agenda e Tarefas não têm nenhuma fonte de dados no app (ficam "Em breve"); Limites do Claude, PRs/Esperando você (GitHub) e Armazenamento têm dados no Hub Gadgets (`GadgetsLiveSignals.aiQuotas`/`githubSummary` e a telemetria de discos), mas hoje só a janela principal os lê (`get_gadgets_hub_state` devolve o snapshot inteiro, com configuração do Hub). Antes de expor isso à barra e à área, é preciso um comando de leitura estreito no Core; fica para o próximo lote.
- Feito agora, só no frontend: `analog`, `wfore` e `wcond` em `bar-widgets.ts` (novo `AreaBody` para cartões com conteúdo próprio, `widgetAreaBody`), `area-cards.ts` (corpo próprio com chave de redesenho), `area-model.ts` (`AREA_READY_IDS` separado da barra), `model.ts` (`analog` na barra), `catalog.ts` (descrições de Condições e Relógio analógico corrigidas para o que há de dado), `styles/area-cards.css`. No Core só mudaram as listas `READY_IDS` e `DATA_IDS` de `desktop_area.rs`.
- Verificação feita: `npx tsc --noEmit` sem erros. **Não feito:** conferir os três cartões no app e recompilar o Rust da lista de ids.

### Área de Trabalho: janelas dos widgets no desktop (fase 2b)

- Código novo no Core: `src-tauri/src/desktop_area.rs`. Uma `WebviewWindow` por monitor com widgets (rótulo `tokibi-area-N`, contador que nunca repete número), transparente, `focusable(false)`, sem barra de tarefas, fora do Alt+Tab (`WS_EX_TOOLWINDOW`/`WS_EX_NOACTIVATE`), carregando o mesmo `index.html`; `entry.ts` roteia o rótulo para `area-window.ts`. Recorte clicável por `SetWindowRgn` só sobre os cartões (mesmo molde do `taskbar_layout`, na thread principal), janela mostrada sem ativar depois do primeiro recorte.
- Ordem Z: acha a janela que contém `SHELLDLL_DefView` (`Progman` ou um `WorkerW` de nível superior, caso de papel de parede animado) e posiciona a janela de widgets logo acima dela com `SetWindowPos`, usando como referência a janela que está logo acima dos ícones, ou `HWND_NOTOPMOST` se essa for "sempre no topo". Uma thread de 3 s (só enquanto há janela) confere se os ícones passaram à frente e recoloca.
- Identificação do monitor: o nome do monitor no Tauri (o mesmo que `wallpaper_monitors` usa). O editor passou a ler os monitores por `desktop_area_monitors`, que devolve largura/altura em pixels CSS (físico ÷ escala), para que a grade de 116 px tenha o mesmo tamanho no editor e na janela.
- Validação no Core (`normalize_layout`/`normalize_input`): estilo conhecido, só widgets prontos, medidas 1–6, `uid` `a-z0-9` de 1 a 24, sem repetição nem sobreposição, 40 cartões por monitor, 8 monitores. Testes unitários escritos (`normalize_layout_drops_invalid_repeated_and_overlapping_cards`, `normalize_input_limits_monitors_and_names`, `area_labels_are_recognized`) **mas não executados** (sem `cargo`).
- Dados: `top_notch.rs::require_data_surface` e `media_smtc.rs` reconhecem as janelas de widgets (só quando há um widget de mídia, clima ou sistema/rede nelas); capacidade `desktop-area-window` com `allow-desktop-area-surface` e `allow-taskbar-notch-data`.
- Frontend: botão "Mostrar na área de trabalho" no editor, `pushDesktopArea` em `main.ts` (agrupa mudanças em 200 ms e reenvia no início se estava ligado), `area-window.ts` (desenha os cartões com as fontes reais e manda os retângulos ao Core).
- Verificação feita: `npx tsc --noEmit` sem erros. **Não feito:** `cargo check`/`cargo test` (o Rust desta etapa **nunca foi compilado**), abrir o app e conferir as janelas, o recorte, a ordem Z com e sem papel de parede animado, escala de 125–150 %, vários monitores.
- Riscos conhecidos: se o Explorer reiniciar ou os monitores mudarem de resolução, é preciso reenviar o layout (mexer em qualquer coisa no editor ou religar o botão); no Windows 11 24H2 a janela dos ícones é filha do `Progman`, e o código trata os dois casos mas só foi pensado, não testado; widgets só aparecem nos monitores cujo nome bate com o do layout salvo.

### Área de Trabalho: editor dos widgets da área (fase 2a)

- Continuação da tarefa dos widgets, depois do Bryan confirmar que os widgets (Data, Clima, Progresso) apareceram na barra dele. Esta etapa é só do frontend; a janela que desenha os cartões sobre o papel de parede (fase 2b, Rust) ainda não existe, então nada aparece no desktop ainda.
- Antes disso, ajustei `styles/area-widgets.css` a partir do print dele: a aba da barra tinha ficado espremida na coluna da direita e as colunas da lista desalinhavam. O painel `bar` voltou a ser uma grade de duas colunas (acabamento + lista à esquerda, Preferências do Windows à direita), com colapso para uma coluna abaixo de 1050 px, e a lista usa colunas fixas.
- `bar-widgets.ts` passou a exportar o que os cartões reaproveitam: `widgetFace`, `fillWidgetPanel`, `widgetFeedKinds`, `widgetActions`, `tickWidgetClocks`, `widgetClocksRunning` e o tipo `WidgetFace`.
- Novos em `frontend/src/desktop-widgets/`: `area-model.ts` (constantes da grade, `gridFor`, `findFreeSpot`, `overlaps`, `parseAreaLayout`/`parseAreaPreferences`: descarta widget desconhecido, sem versão para a área, tamanho fora do catálogo, `uid` repetido ou sobreposto; 40 widgets por monitor, 8 monitores), `area-cards.ts` (`mountAreaCards`: formas célula/faixa/bloco, só desenha os cartões que cabem na grade, assina cada fonte de dados só se algum cartão a usa, 1 s com contador correndo e 15 s no resto, parado com a página oculta) e `area-editor.ts` (monitor em miniatura reduzido por `transform`, arraste com encaixe e fantasma verde/vermelho, setas/Delete/Escape, painel de tamanho e remover, "Trazer de volta" para cartões fora da grade; a lista de monitores vem de `wallpaper_monitors` na primeira abertura, com monitor 1920×1080 de reserva). Estilos: `styles/area-cards.css` e o fim de `styles/area-widgets.css`.
- `area-module.ts`: botão "Adicionar à área" na Galeria (`addToArea`, `areaReason`, `onRoute`). `main.ts`: `AppModulePreferences.area`, leitura validada em `loadAppModulePreferences`, `areaEditor` criado antes da aba e `areaEditor.syncVisibility()` em `showView`, para o editor só desenhar com a seção à vista. `index.html`: painel `#area-pane-area` com seletor de monitor, aparência, miniatura e ajustes.
- Verificação feita: `npx tsc --noEmit` sem erros; testes em Node de `area-model.ts` (tamanho da grade 1920×1080 = 14×7, 2560×1440 = 19×10, 1366×768 = 10×5; descarte de entradas inválidas, repetidas, sobrepostas e fora do catálogo; limite de 8 monitores; `findFreeSpot` com e sem cartão ignorado). **Não feito:** abrir o app e conferir o editor (arraste, escala da miniatura, foco por teclado), `npm run build` e `cargo`.

### Área de Trabalho e widgets da barra (fase 1)

- Pedido do Bryan: transformar a aba "Barra de Tarefas" em "Área de Trabalho", com widgets na barra e (depois) na área, seguindo o preview aprovado (canvas com 12 pranchas, 42 widgets, 4 formatos de barra). Aprovação final dele: "por mim está aprovado, e pode iniciar os trabalhos de implementação".
- Divisão em fases, porque o Rust não compila aqui: **fase 1 (feita)** = renomeação, sub-abas, catálogo, lista da barra, 11 widgets com dados reais e ajuste do Core; **fase 2 (não feita)** = camada de widgets na área de trabalho (janela transparente no fundo, grade, modo de edição, um layout por monitor); **fase 3** = widgets que dependem de agenda, tarefas, GitHub, Claude Code etc. (aparecem na Galeria como "Em breve").
- Aba: `index.html` (rótulo e `<h2>` "Área de Trabalho", `#area-subnav`, painéis `area-pane-bar|area|gallery`, seção "Widgets na barra"; template da prévia sem os três exemplos fixos; o Painel › "Widgets da barra" virou um atalho). Ids e `data-view="taskbar"` ficaram como estavam.
- Código novo em `frontend/src/desktop-widgets/`: `catalog.ts` (42 widgets, categorias, permissões), `model.ts` (lista, tamanhos 48/98/150/240 px, migração Música→Tocando agora, Foco→Pomodoro, validação), `bar-feeds.ts` (métricas a cada 4 s, clima a cada 15 min, mídia por evento; cada fonte só liga com assinante), `bar-widgets.ts` (desenho, bloco +N, painéis de mídia/clima/sistema, contadores compartilhados, 1 s só com contador correndo e 15 s no resto) e `area-module.ts` (sub-abas, lista, Galeria). Estilos em `styles/bar-widgets.css` e `styles/area-widgets.css`; ícones `water`, `cal` e `cpu` no `taskbar-icons.svg`.
- `taskbar-window.ts`: saíram Música/Foco/Relógio fixos, o laço de 500 ms e a regra `data-narrow`; entra `mountBarWidgets` com o vão que sobra ao lado da cápsula do Notch e dos botões + e ×; o painel suspenso entra no recorte clicável (`onLayout` → `queueLayout`). `main.ts`: `taskbarWidgets` nas preferências (migração, salvar, enviar em `taskbar_set`), prévias com dados de exemplo, "+" da barra abre a Galeria.
- Core (**não compilado**): `taskbar.rs` ganhou `BarWidget`, `Settings.taskbar_widgets` (opcional, fora do JSON quando ausente), `normalize_bar_widgets`, `widgets_need_data` e `data_surface_enabled`; `top_notch.rs` (`require_data_surface`) e `media_smtc.rs` (`any_surface` e envio do evento) usam `data_surface_enabled`, então widgets de mídia, clima e métricas funcionam com o Notch inferior desligado. A onda de áudio continua só no Notch. Teste novo `normalize_bar_widgets_drops_invalid_and_repeated_items`. Descrição da permissão `allow-taskbar-notch-data` atualizada; nenhum comando novo.
- Verificação feita: `npx tsc --noEmit` sem erros depois de cada etapa; testes em Node da lógica de `model.ts`/`catalog.ts` (42 widgets, padrão com 6 itens, migração, descarte de id desconhecido/repetido, correção de tamanho, limite) todos passando. **Não feito:** `npm run build` (o Rollup instalado é o do Windows e não roda neste ambiente), `cargo` (indisponível), abrir o app e conferir visualmente a barra, a aba e os painéis.
- Limitações conhecidas: Clima agora só usa a cidade já escolhida no Notch (não há busca de cidade nos widgets ainda); Tocando agora só existe em 4× e Clima agora em 1× e 2×, como no catálogo aprovado; Timer, Cronômetro e Pomodoro reiniciam se a barra for fechada (o estado vive na janela da barra).

## 2026-12-17

### Clique atravessa enfeites de Natal e Succubus

- O Bryan mandou print: a Succubus e a guirlanda de Natal impediam clicar no que estava atrás (campo "Automático" de outro app). Causa: o recorte (`SetWindowRgn`) inclui a faixa da guirlanda e o corpo da pet, e o recorte define visível e clicável ao mesmo tempo.
- Primeira tentativa (`setIgnoreCursorEvents` ao passar o mouse) fez a barra inteira piscar e voltar ao Windows puro, porque o Tao reaplica os estilos da janela. Descartada e a permissão removida.
- Segunda tentativa: furo de 128 px na guirlanda; o Bryan achou feio (buraco visível). Substituído por um furo de 24 px sob o cursor (`carve()` divide o retângulo em até 4 pedaços) , depois por 11 × 15 px, e por fim por um furo de 4 × 4 px só na ponta do cursor (o Bryan pediu algo cada vez mais sutil, de 1 px); 4 px e não 1 px porque o recorte em pixels físicos arredonda para dentro e fecharia um furo menor em telas com escala 125% ou 150%.
- Terceira etapa, a pedido do Bryan ("deixar só o desenho, sem o fundo"): `buildGarlandMask()` reproduz num canvas as camadas de fundo do `::after` da moldura (lidas do estilo calculado), transforma os pixels visíveis em retângulos de 2 px (cerca de 200 por faixa) e `garlandRects()` os posiciona na janela. Conferido em navegador com as imagens reais: o recorte acompanha a árvore, o Papai Noel e o fio. `taskbar_layout` passou a aceitar até 2048 retângulos (`MAX_LAYOUT_RECTS`, antes 64). A Succubus segue com as caixas atuais mais o furo no cursor, porque o recorte dela é refeito por quadro.
- Correção final em `taskbar-window.ts`: o laço de leitura do cursor (40 ms) guarda `passPoint` quando o cursor está só sobre enfeite/pet; `applyLayout` tira do recorte esse furo, usando o mesmo `taskbar_layout` que já roda a cada quadro da pet. Widgets, cápsula do Notch e painel continuam clicáveis.
- Verificação: `tsc` sem erros; não testei no app (Windows real).

### Barra de tarefas: formato Mosaico

- Quarto formato na página "Barra de Tarefas", baseado na referência enviada: molduras flutuantes arredondadas (o Bryan não quis a barra preenchendo a tela inteira) em vidro fosco claro, bloco branco por ícone, widgets escuros e moldura escura na bandeja; o Mosaico segue a lógica da Enseada em `taskbar-window.ts` (`floating`) e a moldura da bandeja recebe `data-tray`; a primeira versão com barra escura foi rejeitada pelo Bryan, que apontou que a referência é toda clara. Depois do print do Bryan: blocos centrados na altura dos ícones e destaque azul no bloco sob o mouse (leitura do cursor por `cursorPosition()` a cada 90 ms, porque o clique atravessa a barra). Ícones brancos sumiam sobre o bloco branco, então o tom dos blocos virou preferência (branco, cinza claro, cinza azulado, grafite), independente do acabamento. Testado em navegador com as 3 variações de acabamento.
- Rust: `Format::Mosaico`, incluído em `split_params`; `NativeGeometry.buttons` guarda cada botão antes de agrupar e vai no JSON `taskbar_geometry`. Não compilado aqui.
- Front: `taskbar-window.ts` filtra os retângulos (`iconButtons`) e desenha `.taskbar-live-tile`; CSS novo em `taskbar-window.css` e `taskbar-preview.css`. `tsc` sem erros.

### Obsidiana: × dentro do gadget de mídia

- O Bryan mandou print: na barra Obsidiana o × aparecia dentro da cápsula do YouTube. Causa: com o Notch no centro (`splitRange`), a cápsula vai para `splitHost`, mas os atalhos (`tools`, com + e ×) escolhiam o mesmo vão como `followingGap`/maior vão, já que na Obsidiana `effectiveIntervals` não une os blocos de ícones (na Enseada une, por isso lá não acontecia).
- Correção em `render()` de `taskbar-window.ts`: o vão igual ao `splitRange` é pulado no laço que escolhe `gap` e `followingGap`. Depois o Bryan pediu que ficassem à direita do último ícone, como nos outros formatos: com a cápsula no centro, `anchorEnd` passa a ser o fim do último grupo de ícones e o vão seguinte vira `followingGap` (antes ficava no maior vão, que era o da esquerda). Um trecho que apareceu no arquivo mandando os atalhos para a esquerda (`leftGap`/`atLeft`, não escrito por mim) foi removido. Se não sobrar vão livre com pelo menos 28 px, os atalhos somem junto com `tools.hidden` (comportamento antigo para barra sem espaço).
- Verificação: `tsc --noEmit` sem erros e conferência da lógica com intervalos de exemplo; não testei na barra real.

### Ambientes escondidos removidos

- O Bryan perguntou se havia ambiente oculto além dos 3 da página Ambientes e pediu para remover. Havia 6: `sanctuary`, `cloister` (com pintura, textura de pedra e animação própria) e os procedurais `city`, `scriptorium`, `forest`, `harbor` (arte SVG no `index.html` e no `wallpaper.html`). Removi ids, CSS, arte SVG e código de animação; `THEMES` do `wallpaper.rs` e `ThemeIds` do host C# agora têm só `lagoon`, `polar-village` e `natal-em-sao-paulo`.
- Cuidado no `reactive-terrain.js`: a paleta `sanctuary` era também a paleta padrão da Enseada; virou `lagoon` (mesma cor) e só a paleta `cloister` e o ramo da lanterna dela saíram. O `main.ts` já caía na Enseada para ids desconhecidos.
- Apaguei 8 imagens (`sanctuary*`, `cloister*` e as duas texturas de pedra). As versões antigas da Enseada (`lagoon-v3` a `v6` etc.) não são usadas, mas ficaram porque não são ambientes; podem sair depois.
- Verificação: `tsc --noEmit` sem erros, `node --check` nos dois .js, HTML balanceado. Não compilei o Rust nem o host C# nem abri o app.

### Página Pet com um pet só

- O Bryan viu dois pets (retrato 128x128 e patrulha) e pediu só um, mantendo a "Patrulha na barra de tarefas", sem perder as evoluções para trocar a forma da barra. `pets-showcase.ts` passou a expor `patrolBody` (em vez de um cartão próprio) e `pets-module.ts` o coloca dentro do cartão da Succubus; o retrato (`PetStage`) fica escondido na fase "forma" e aparece no ovo e nas cenas de nascer e evoluir. A galeria só aparece depois do nascimento.
- Removidos o botão "Virar para a direita" e os chips de animação das ferramentas de teste (a galeria os substitui); `state.clip` e `state.flip` continuam no estado salvo porque `taskbar-pet.ts` e outros leem. Adicionados na galeria Atacar (chicote), Especial, Dano, Desmaiar e Em chamas.
- Testado em página de teste: forma 30 (patrulha visível, retrato oculto), ovo (retrato visível, galeria oculta), troca pelas Evoluções (humana desativa cartões sem linha; Nível 40 reativa), sem erros no console.

### Página Pet: patrulha e galeria do preview aprovado

- Fonte: `previews/succubus-evolucao/succubus-barra-tarefas-preview.html` (patrulha, controles e catálogo). Portei o planejador determinístico (mulberry32, pesos de cenas, voo = asas+voar+queda+derruba, chute com ícone que salta) para `pets-showcase.ts`; a arte vem das folhas que o app já tem (`sheet-*.png`), sem copiar os 1,6 MB do preview. Só o Imp é novo: tiras `imp-idle.png` (10 quadros) e `imp-move.png` (8) extraídas do preview.
- Linhas conferidas contra as folhas por análise de alfa: demônio com 39 linhas (quadros 5,5,4,8,...), humana com 31; mapeamento `humanRowOf` (≤2 igual; 3, 23–25 e ≥35 não existem; 4–22 → −1; 26–34 → −4) bate com `PET_CLIPS`. Só usa as formas cobertas (`sheet-<forma>.png`), as mesmas da página.
- Integração em `pets-module.ts`: cria o showcase depois de carregar a arte, insere antes das ferramentas de teste e passa a forma em `refresh` (ovo → esconde). CSS em `pets-module.css`.
- Testado em página de teste com as folhas reais (demônio e humana): patrulha, galeria, clique em "Chute pesado", troca para humana (4 cartões apagados), "Nova patrulha", sem erros. Não conferido: o app rodando e o desempenho com a aba aberta por muito tempo (um laço de animação para palco e 25 miniaturas).

### Submenu de Dispositivos: de linha extra para menu suspenso

- A linha extra sob a aba deixou o cabeçalho torto e o Bryan não gostou ("é tipo um submenu"). Trocado por submenu suspenso: `.panel-device-navigation` absoluto sob `.panel-nav-group`, aberto por `:hover`/`:focus-within`, sem o atributo `hidden` (removido do HTML e do `main.ts`), itens em coluna, item atual destacado; removidas as regras `:has` e o alinhamento ao topo. Escolher um item tira o foco para o menu fechar. Conferido em página de teste (fechado, aberto, item destacado).

### Submenu de Dispositivos sob a própria aba

- `index.html`: o botão "Dispositivos" e o grupo `#panel-device-navigation` ficam dentro de `.panel-nav-group` (coluna). `panels.css`: regras das abas estendidas ao grupo, submenu sem quebra e sem a linha lateral; `align-items: flex-start` na navegação. Conferido em página de teste com o CSS real: o submenu começa no mesmo x da aba.
- Falha minha na primeira versão: `main.ts` marcava `aria-current` pelo `parentElement === panelNav`; com o botão dentro de `.panel-nav-group` ele passou a seguir a rota em vez da seção. Agora usa `panelNav.contains(button) && !panelDeviceNav.contains(button)`. Cabeçalho alinhado ao topo com `:has(#panel-device-navigation:not([hidden]))`.

### Placa só atualizava com "Mostrar na placa"

- Relato do Bryan: depois de reiniciar o PC ou ficar inativo precisava apertar "Mostrar na placa"; algumas capas também só chegavam assim.
- Causa mais provável: `esp32_autopush_ready` exige `esp32_serial_port` salva; com "Auto" só o envio manual (`push_gadgets_esp32_frame`) escolhe a primeira COM. Em "Auto" o Painel ainda mostrava "Placa conectada" (basta um envio feito). Correção no front (`sendPageToBoard`): após envio serial bem-sucedido com a porta vazia, salva `esp32LastTarget` (COMn) na configuração. Teste `t18` no navegador simulado: porta vazia → clique → config salva com COM3 e aviso.
- Capa (`esp32_cover.rs`): `sends` + `RESEND_FAST` (3 s nos 3 primeiros envios), `forget_sent()` ao sair da página de mídia e em falha de envio (`device_bridges.rs`).
- Não conferido: compilação do src-tauri e a placa real. Se continuar precisando do botão, o log `gadgets_hub.bridge.esp32_push` (Warn) traz o código do erro.

### Capa do YouTube e demora da capa

- Relato do Bryan: filme no player mostrou a capa na placa; YouTube e outros não, e a capa às vezes demora.
- Capa de aba vem da extensão (`apps/windows/browser-extension/background.js`), não do SMTC. A página publica a capa na sessão de mídia só alguns segundos depois do áudio; a extensão relia a cada 8 s, daí a demora. Agora relê 4× a cada 1,5 s enquanto a aba audível estiver sem capa, e `youtubeThumbnail` monta `i.ytimg.com/vi/<id>/mqdefault.jpg` a partir do endereço (id de 11 caracteres validado; só https do youtube.com/youtu.be) como candidata depois das capas da página. Extensão 0.2.1.
- `media_smtc.rs`: releitura da miniatura do SMTC a cada 1 s nas 6 primeiras tentativas e só depois a cada 5 s.
- Testado: sintaxe do JS e do manifesto; `youtubeThumbnail` com 8 endereços (certos e inválidos). **Não conferido:** a extensão no navegador do Bryan (precisa recarregar) e `cargo build`. Outras permissões opcionais da extensão (capas e sites) podem estar desligadas no popup.

### Arrastar para trocar de página e capa do álbum

- Pedido do Bryan: arrastar a tela da placa para trocar de página (hoje só muda pelo app) e a capa do "Tocando agora" não aparece na placa.
- Swipe: firmware (`swipe_track` em `deck_board.cpp`, usa o último ponto com o dedo na tela; mínimo de 56 px e dominância horizontal; ignora toques que começaram em barra deslizante; área da grade ficou clicável para pegar vãos e cartões sem botão) envia `page_next`/`page_prev` (pacote 0x12). PC: `BoardAction::PageNext/PagePrevious`, `esp32_neighbor_page` (volta ao início nas pontas), `board_page_step` no motor; o envio automático já leva a nova página. `esp32BoardPageId` em `deviceBridges` faz o Painel seguir a placa (a 1ª leitura só registra).
- Capa: a cadeia estática confere (id `g` do cartão = id do pacote 0x08; o firmware desenha no simulador e o receptor aceita o pacote 0x08 em teste com CRC). Sobrou a conversão no Windows (`decode_cover`), que falhava calada. Agora: pixels no tamanho original + ajuste em Rust (`bgra_fit_to_cover_rgb565`, testado), COM iniciado na thread, falha registrada em log; firmware loga `cover_ready`/`cover_rejected`. A causa exata no PC do Bryan não foi confirmada.
- Testado: 121 testes do `tokibi-core`; simulador LVGL (swipe de página, nenhum botão disparado, barras intactas, 1 página = nada); receptor lendo capa; navegador `t17` (Painel segue a placa) + `t10`/`t14`/`t15`/`t16`.
- Também: o README do firmware passou a trazer o comando do perfil do deck (o comando antigo gravava o perfil de demonstração).
- **Não conferido.** `cargo build` do app, `idf.py build` e a placa real.

### Ícone da página: um clique só

- Relato do Bryan: ainda eram precisos dois cliques para aplicar o ícone, e a placa não mudou em nada depois de salvar.
- Causa dos dois cliques: `applyAuthoritativeSnapshot` (evento de fundo, sem rascunho pendente) substituía `workingSnapshot` por uma cópia; os botões já montados guardavam a página antiga, então o primeiro clique mudava um objeto descartado. Agora, sem mudança na configuração, `workingSnapshot.config` é mantido.
- Teste novo no navegador (`t16`): evento de fundo antes, durante e depois do clique no ícone. Sem a correção: aba sem o ícone escolhido (placa e celular). Com a correção: 🎧 na primeira escolha e salvo. Também passam `t10` (22/22), `t14` e `t15`; diferença de tipos contra a base: nenhuma.
- Placa sem mudança: o título dela continua o mesmo texto, e o ícone só é desenhado pelo firmware novo; sem regravar, nada muda na tela. O PC manda a página salva (nome limpo e `pageIcon`).
- **Não conferido.** Compilação do app no Windows, `idf.py build` e a placa real.

### Nome e ícone das páginas (celular e placa)

- Pedido do Bryan: o nome das páginas precisa mostrar emoji/ícone certo, no celular e na placa.
- Causa: `GadgetsBoardPageV1` não tinha `icon`; as abas do celular só mostravam o nome; na placa `copy_latin` troca todo caractere fora do Latin-1 por `?` e a fonte do LVGL não tem emoji.
- Feito: `icon` em `GadgetsBoardPageV1` (`serde(default)`); `split_leading_emoji` em `gadgets_hub.rs` (usado ao validar páginas do celular e da placa); `esp32_page_title` e `esp32_page_icon_code` em `esp32_board.rs`; `pageName` limpo e `pageIcon` no JSON; firmware lê `pageIcon` (`DockSnapshot.page_icon`, zerado a cada resumo porque o objeto é estático) e `deck_board.cpp` desenha o ícone ao lado do título (novos: casa, estrela, sino, chip, globo, robô); `deck_screen.cpp` desloca o título quando há ícone.
- Front: `splitPageName`, `pageLabelHtml` e `renderPageIconPickerHtml` em `gadgets-page-editor.ts`; ícone atualizado no lugar (sem refazer o painel) para o `change` do campo não engolir o clique em Salvar.
- Testado: 117 testes do `tokibi-core`; simulador LVGL (ícones, páginas e toque); receptor lendo `pageIcon`; navegador (22 verificações antigas + fluxo novo de digitar emoji, escolher ícone e salvar direto).
- Relato seguinte do Bryan: ícone aparecia como "?" na placa e a seleção/salvamento precisava de dois cliques. Cliques únicos testados no navegador (placa e celular: escolher, aparecer na aba, salvar) funcionam; os dois sintomas batem com um backend Rust antigo (descarta `icon` ao salvar e manda o nome com emoji). Acrescentados teste de validação (`emoji_no_nome_da_pagina_da_placa_vira_icone_ao_salvar`) e o ícone na migração de páginas.
- **Não conferido.** Compilação do app no Windows, `idf.py build` e a placa real.

### Placa sem os dados "enriquecidos" do app

- Relato do Bryan: alguns cartões só recebiam dados no app e na placa ("Do PC") não chegavam.
- Causa: `collect_esp32_push_inputs` usava `collect_live_signals` e a telemetria crua; `enrich_wave2_telemetry_and_signals` (cotas e sessões de IA, GitHub, `dev_tasks`, letras, timer de sono, Steam) só rodava no laço de eventos do app. Agora o envio para a placa e `board_block_at` (toque) chamam essa função também.
- **Não conferido.** Compilação do app no Windows e o efeito na placa real.

### Widgets do Mapa na placa: teclas, barras e leitura

- Pedido do Bryan: ajustar todos os widgets que ainda diziam "Ainda não funciona na placa"; os gadgets da barra de tarefas ficam para depois.
- Novo `tokibi-core/src/esp32_board_deck.rs`: `board_keys_for` (teclas, cada uma com um `BoardCmd` que reaproveita `GadgetsDeckCommandV1`, `GadgetsAudioControlCommandV1`, plano de energia e controle de mídia), `board_levels_for` (barras com alvo `LevelTarget`) e `deck_card` (leitura). O mesmo vetor desenha o cartão e resolve o toque, por isso a tecla ligada é escolhida ali (`board_keys_for` já devolve só as teclas visíveis).
- Protocolo: cartão `levels`; linhas `[rótulo, valor, texto, marcas]` (bit 0 silencia, bit 1 silenciada, bit 2 sem toque); campo `z` com a cor de destaque. Ações da placa `lvl` (arrasto, só o último valor da mesma barra vale) e `lvm` (silenciar a linha) em `deck_board_link.rs`; `board_feed()` leva notificações, valor enviado e regras ao desenho.
- PC: `gadgets_hub_engine.rs` ganhou `board_block_at`, `run_board_cmd` e `board_level`; `board_key` também roda as teclas de comando.
- Firmware: `levels_card`, zonas `Level`/`LevelMute` (12 por cartão), `DockRow.flags`, `DockBoardCard.accent`; **`level_capacity`/`level_row_height`/`level_left` repetem o cálculo do Rust e do TS**.
- Editor: novo `gadgets-board-deck.ts` espelha o Rust (rótulos e ordem idênticos); `gadgets-board-screen.ts` desenha `levels`; `BOARD_TYPES` foi de 21 para 75.
- **Conferido.** `tokibi-core` 116 testes; LVGL 8.4 no computador com toques e arrastos simulados (os `lvl`/`lvm` saem certos); `dock_receiver.cpp` lendo marcas e cor; tipos TS sem erro novo; Chromium 22/22 e capturas da tela.
- **Não conferido.** `cargo build` do app (o motor depende do Windows), `idf.py build`, `npm run check` completo e os toques na placa real.

### Toque na placa e Catálogo adicionando no ESP32

- Pedido do Bryan: os cartões da placa precisam estar completos e funcionando, e o **Mapa de widgets** precisa servir também para o ESP32.
- Protocolo: pacote `TKB1` tipo `0x12` (placa → PC) com `{"a":"prev|play|next|vol|mute|focus|focus_reset|key"}`; novo `tokibi-core/src/deck_board_link.rs` lê, enfileira e guarda o pomodoro (25 + 5 min).
- PC: `device_bridges.rs` entrega o toque pela ligação serial persistente e `gadgets_hub_engine.rs` executa (mídia, volume, foco e atalhos, respeitando a autorização para atalhos de energia) e reenvia o quadro.
- Firmware: `deck_board.cpp` ganhou botões, barra de volume arrastável e a grade de atalhos; `dock_receiver` envia o toque e lê o mudo.
- Editor: `gadgets-board-screen.ts` repete o desenho e as zonas de toque do firmware (**mudou um, mude o outro**); o Catálogo em ESP32-S3 adiciona na página da placa.
- **Conferido.** `tokibi-core` 105 testes (com `serde` substituído por uma versão vazia, sem rede); LVGL 8.4 compilado no computador com toques simulados; `dock_receiver.cpp` com substitutos lendo o pacote; Chromium com backend simulado; tipos sem erro novo.
- **Não conferido.** `cargo build` do app (inclui `gadgets_hub_engine.rs` e `device_bridges.rs`, que dependem do Windows), `idf.py build`, `npm run check` e o toque na placa real.

### Páginas próprias da placa, widgets do Mapa e capa do álbum

- Pedido do Bryan: a aba **Do PC** tem as telas dela, montadas com o **Mapa de widgets**; ao clicar em **Placa** aparecem só as páginas criadas para o ESP32.
- Contrato: `board_pages` na configuração e `local_date` nos sinais ao vivo. `validate_board_pages` migra o antigo `board_widgets` das páginas do celular.
- PC: novo `tokibi-core/src/esp32_board.rs` monta os cartões; novo `esp32_cover.rs` reduz a capa para 112×112 RGB565 (pacote tipo 8, reenviado a cada 12 s).
- Firmware: `deck_board.cpp` reescrito; fontes `tk_fonts.c` com Latin-1 (geradas por `tools/gen_tk_fonts.py`); limite do JSON em 8 KB.
- Frontend: `gadgets-board-screen.ts` repete as medidas de `deck_board.cpp`. **Mudou um, mude o outro.** O conteúdo dos cartões em `gadgets-board-editor.ts` repete `esp32_board.rs`.
- **Conferido.** `tokibi-core` 102 testes (com `serde` substituído por uma versão vazia, sem rede); LVGL 8.4 compilado no computador (não é o ESP-IDF); `dock_receiver.cpp` com substitutos de cJSON e FreeRTOS lendo pacote de dados e de capa; Chromium com backend simulado, 22 verificações da aba da placa; tipos sem erro novo.
- **Não conferido.** `idf.py build`, placa real, `cargo build` do app (`esp32_cover.rs` usa APIs do Windows), `npm run check` e o app no Windows.

### Grade da placa no firmware e redimensionamento no editor

- Causa do relato (posição, tamanho e animação ignorados): a etapa 1 não tinha mudado o firmware, que só desenhava seis cartões de texto.
- PC: `esp32_rgb565.rs` envia `board`, `pageIndex` e `pageCount` no `state_json`; se passar de 4096 bytes, os `widgets` antigos saem vazios. Firmware antigo ignora as chaves novas.
- Firmware: novos `deck_board.cpp/h` (ícones e números desenhados em código, sem imagens nem fontes novas); `dock_receiver` lê o layout; `DockSnapshot` saiu da pilha (`static`) por ter passado de 2 KB.
- Frontend: novo `gadgets-board-screen.ts` repete as medidas de `deck_board.cpp`. **Mudou um, mude o outro.**
- **Conferido.** LVGL 8.4 do projeto compilado no computador (não é o ESP-IDF): pacote gerado pelo código Rust lido pelo `dock_receiver.cpp` e desenhado por `deck_screen.cpp`/`deck_board.cpp`, com substitutos de cJSON, FreeRTOS e periféricos; memória do LVGL com 12 blocos em 78% de 96 KB no simulador (sem a tela do pet); 300 remontagens sem crescimento. `rustc` com contratos simulados: 2 testes de `esp32_rgb565.rs`. Chromium com backend simulado: 25 verificações do editor da placa, 14 do redimensionamento, 30 de 32 do módulo (as 2 falhas são as esperadas de antes); tipos sem erro novo.
- **Não conferido.** `idf.py build`, placa real, toque na placa, `cargo build`/`cargo test`, `npm run check` e o app no Windows.

### Layout próprio da placa ESP32 (etapa 1)

- Contrato: `GadgetsPageV1.board_widgets` (grade 4×3, até 12; ausente em configurações antigas). `validate_board_widgets` valida e `esp32_page_widgets` escolhe o layout da placa em ordem de leitura, com os blocos do celular como reserva.
- Frontend: novo `gadgets-board-editor.ts` e eventos no módulo. Conexão = última entrega com sucesso; com porta serial escolhida, vale por 12 s, pois o PC reenvia a cada 1,5 s.
- Achado: o firmware do deck só recebe por USB (`dock_receiver.cpp` usa apenas `usb_serial_jtag`); o transporte Wi-Fi do PC não tem quem o ouça nesse perfil.
- **Conferido.** Chromium com o backend simulado: 25 verificações do editor da placa; 13 de edição do celular; relógio em 10 tamanhos; 30 de 32 do módulo (as 2 falhas esperam o ícone no título e a prévia ESP32 antiga, ambos substituídos de propósito); tipos sem erro novo. `rustc` isolado: 8 testes da grade da placa e da ordem de envio, com tipos simulados.
- **Não conferido.** `cargo build`/`cargo test` (dependências indisponíveis neste ambiente), `npm run check`, o app no Windows e a placa real. O teste novo em `tokibi-core/src/gadgets_hub.rs` ainda não foi executado.

### Avisos como notificação e topo conforme o desenho C

- `setStatus` passou a usar `announce` (o mesmo aviso flutuante do app), com variante de erro; o `#gh-status-msg` foi removido.
- Abas, botões, linha de páginas e largura do painel lateral ajustados pelos valores do desenho.
- **Conferido.** Chromium sem Tauri (com `announce` simulado): aparência em 1280×1045, notificação some sozinha, 31 de 32 verificações do módulo (a que falhou esperava o ícone no título, removido de propósito), 13 de edição, relógio em 10 tamanhos, tipos isolados sem erro novo.
- **Não conferido.** A notificação de `main.ts` no app real, `npm run check`, build e o app no Windows.

### Relógio cortado e ruído na edição

- **Causa.** As linhas do relógio têm `overflow: hidden`, então o flex as achatava quando a hora (`56cqh`) somada a elas passava da altura do bloco.
- **Correção.** `--clock-reserve` desconta as linhas visíveis no tamanho da hora e elas não encolhem. Na edição, guias, pet e rótulo foram ajustados só por CSS.
- **Conferido.** Chromium sem Tauri: relógio em 10 tamanhos sem corte nem sobreposição, pet oculto, guias só no arraste, 32 e 13 verificações anteriores, tipos isolados sem erro novo.
- **Não conferido.** Fontes do Windows, outros tipos de bloco em tamanhos pequenos, o app do celular, `npm run check`, build e o app no Windows.

### Edição sobre a tela real

- A grade de edição passou a ficar transparente sobre `renderLivePreviewDeviceHtml` da página (mesmo que escondida), dentro de `.gh-lp-page`, herdando margem e espaçamento da aparência. O conteúdo fica `inert`; a telemetria troca só o `.gh-lp-grid`, sem recriar a grade durante um arraste. `pointerToGridCell` passou a ler a margem interna calculada e escalada.
- **Conferido.** Chromium com `index.html` e CSS reais, sem Tauri: alinhamento dos blocos, seleção, mover, redimensionar, arrastar do catálogo, página escondida e vazia; as 32 verificações anteriores passaram; tipos isolados sem erro novo.
- **Não conferido.** Atualização com telemetria real, `npm run check`, build e o app no Windows.

### Tela Painel redistribuída (opção "tela e painel com abas")

- `gadgets-hub-module.ts` monta o estúdio em duas colunas; novo `gadgets-page-side.ts` desenha as abas Adicionar e Bloco e calcula os tamanhos prontos; `gadgets-page-editor.ts` passa a desenhar o título da tela e a aba Página. `index.html` e `panels.css` levam a navegação do Painel para o cabeçalho.
- **Conferido.** Módulo real no Chromium, sem Tauri: 32 verificações (abas, busca, arraste para a tela, tamanhos, nome e ícone, prévia, sem estouro de 600 a 1700 px); `index.html` e CSS reais renderizados em 1270 e 1000 px; checagem de tipos isolada igual antes e depois.
- **Não conferido.** `npm run check`, build e o app no Windows.

### Topo do editor de páginas reorganizado

- Novo `gadgets-page-editor.ts` desenha cabeçalho, seletor de ícone e ajustes; `gadgets-hub-module.ts` e `gadgets-hub-module.css` ligam os cliques e o estilo. O controle de cantos deixou de redesenhar o painel a cada passo do arraste.
- **Conferido.** Módulo real empacotado no Chromium, sem Tauri: 19 verificações de clique, sem estouro em 820 e 600 px; checagem de tipos isolada igual antes e depois.
- **Não conferido.** `npm run check`, build e o app no Windows.

### Páginas & Retorno e permissão de energia passam a ter efeito

- As regras `Goto` eram avaliadas, mas nada trocava a página. Novo `crates/tokibi-core/src/gadgets_paging.rs` (lógica pura) decide contagem, tolerância, permanência, prioridade, retorno e bloqueio; uma thread `tokibi-paging` em `gadgets_hub_engine.rs` avalia a cada segundo sobre as regras da última coleta.
- Rotas novas `POST /api/touch` e `/api/hold` (também em `MainActivity.kt`), `paging` em `/api/state` e `activePageId` no evento leve. Novo `apps/mobile/src/paging-controls.ts`. A prévia só acompanha a troca no modo Pré-visualização.
- `power_opt_in_required` (403) em `/api/power/plan` e nos atalhos de bloqueio quando `allowPowerOptIn` está desmarcada. Desligar telas continua liberado.
- **Conferido.** 12 testes de `gadgets_paging.rs` com `rustc --test`; métodos do motor compilados contra tipos mínimos; Chromium com 14 verificações dos gestos e 29 do app móvel; checagem de tipos isolada igual antes e depois.
- **Não conferido.** Compilação do projeto Rust e Kotlin, `npm run check`, APK e aparelho real.
- **Limite.** Sem celular conectado, uma regra pode demorar até 30 s para ser notada.

### Aparência & Tela passa a ter efeito

- Várias opções eram só salvas, sem consumidor. Novos `apps/mobile/src/device-policy.ts` (regras de tela) e `state/gadgets-appearance.ts` (fonte e destaque, usado pela prévia e pelo celular); `build-mobile.mjs` escala os `font-size` do CSS por `--lp-fs`.
- `gadgets_hub_engine.rs` envia `night` em `/api/state`; `MainActivity.kt` ganha a ponte `applyDevicePolicy` (brilho, orientação, volume, sensores de luz e proximidade).
- **Conferido.** Chromium: 29 verificações no app móvel empacotado (ponte Android simulada) e 4 na prévia. A checagem de tipos isolada teve a mesma lista de erros de ambiente antes e depois. Rust e Kotlin não foram compilados; APK e aparelho real não foram testados.
- **Pendente na época (sem consumidor).** `idleReturnSec`, `switchCountdownSec`, `touchGraceSec`, `minDwellSec`, `holdMaxMin`; opt-ins de encerrar processos, energia e trackpad; `focus_phase` nunca é atualizado.

### Valores recebidos e exemplos de comando

- `gadgets-hub-sections.ts` separa a coluna lateral de Webhooks em `renderReceivedValuesCardHtml` e `renderApiExamplesCardHtml`. `gadgets-hub-module.ts` copia só o código do exemplo e mantém a lista aberta entre atualizações. Estilos em `gadgets-hub-module.css`.
- **Conferido.** Os dois cards renderizados no Chromium com dados de exemplo, com a lista fechada e aberta, sem estouro horizontal. A checagem de tipos isolada não apontou erros nas seções alteradas; no módulo faltou a dependência `tokibi-motion`, não copiada para o teste. Build e janela nativa não foram executados.

### Resumo das integrações em Webhooks

- `gadgets-hub-sections.ts` troca o cabeçalho `Webhooks Locais & LAN HTTPS (Onda 2)` por `renderWebhooksOverviewHtml`, com três blocos de situação, testes rápidos e detalhes técnicos recolhidos. `gadgets-hub-module.ts` mantém os detalhes abertos entre atualizações. Estilos em `gadgets-hub-module.css`.
- **Conferido.** Seção renderizada no Chromium com dados de exemplo, em 1080 e 560 px. A checagem de tipos isolada não apontou erros nas seções alteradas; no módulo faltou a dependência `tokibi-motion`, não copiada para o teste. Build e janela nativa não foram executados.

### Pareamento do celular em três passos

- `gadgets-hub-sections.ts` troca o card `Acesso LAN, Cofre & QR Code` por `renderPhonePairingCardHtml`, com três passos, ajuda de conexão e opções avançadas recolhidas. `gadgets-hub-module.ts` simplifica as mensagens, mantém as áreas abertas entre atualizações e retira o QR vencido. Estilos em `gadgets-hub-module.css`.
- **Conferido.** Card renderizado no Chromium em três estados (desligado, ligado e com QR), com dados de exemplo. A checagem de tipos isolada não apontou erros nas seções alteradas; no módulo faltou a dependência `tokibi-motion`, não copiada para o teste. Build, janela nativa e pareamento em celular real não foram executados.

### Status do pareamento no Painel sem cortes

- `index.html`, `panels.css` e `gadgets-hub-module.ts` movem o status do selo entre os botões (cortado em 280 px) para uma linha sob o título, com os botões fixos à direita. `gadgets-hub-module.ts` também encurta as confirmações de envio ao ESP32 e de Android conectado via USB.
- **Conferido.** `index.html` e CSS do app abertos no Chromium, sem os scripts, em 1280 e 760 px, com confirmação, erro longo e sem mensagem. TypeScript, build e a janela nativa não foram executados.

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
