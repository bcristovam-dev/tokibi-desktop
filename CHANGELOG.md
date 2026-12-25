# CHANGELOG — Tokibi Desktop

Este arquivo registra as mudanças notáveis do projeto, começando pelas mais recentes. Cada versão publicada deve ter número, data, resumo curto e uma lista do que mudou.

> O primeiro instalador planejado para release usa `0.1.0`. Após a primeira release, cada entrega do app incrementa a versão e registra a mudança neste arquivo. A data da versão publicada vem da release confirmada no GitHub. [Procedimento de versionamento](skills/tokibi-versionamento/SKILL.md)

## [0.8.0] - Em desenvolvimento

- Cinquenta e cinco cartões da Onda 3 passaram a usar dados reais no Painel, no Companion e no Smart Stack.
- O menu principal foi reordenado: Ambientes, Área de Trabalho, Widgets, Notch, Painel e Rotinas.
- Nova aba **Widgets**, com todos os widgets do Tokibi em um lugar só. Cada um mostra em quais lugares pode entrar (celular, placa, Notch, barra de tarefas e área de trabalho) e onde já está em uso. Ela substitui o Catálogo do Painel, a Galeria da Área de Trabalho e o catálogo do Notch.
- Os widgets da área de trabalho podem ser arrastados ali mesmo, sem abrir a edição. Uma marca mostra onde o cartão vai ficar, sempre em um lugar livre, e um clique sem arrastar continua acionando o widget.
- Dá para arrastar um widget da área de trabalho de um monitor para o outro. Ele acompanha o mouse na outra tela e passa a pertencer ao monitor em que for solto, com o mesmo tamanho e os mesmos ajustes. Em **Área de Trabalho › Widgets na área**, o botão **Mover para o Monitor 2** faz o mesmo sem arrastar.
- Cada monitor tem os próprios widgets na barra de tarefas. Os do monitor principal não aparecem mais nos outros, que começam vazios. O monitor é escolhido na lista **Widgets na barra** e na aba Widgets, e **Copiar do principal** repete a mesma lista.
- O botão direito no espaço livre da barra de tarefas abre o menu do Windows, com **Gerenciador de Tarefas** e **Configurações da barra de tarefas**, em todos os monitores. Os vãos entre os blocos também respondem; antes, o clique caía na área de trabalho.
- Corrigido: um ícone da barra de tarefas podia aparecer cortado ao meio depois que o Tokibi era fechado à força e aberto de novo.
- Nos outros monitores, a barra preenche a faixa inteira com as mesmas cores da principal. No Mosaico, os ícones continuam em blocos e o relógio fica num bloco igual aos dos widgets.
- Prateleira e Pastas favoritas funcionam no próprio widget: clicar no cartão vazio abre a janela do Windows, **+** acrescenta, **×** tira da lista e, na área de trabalho, dá para soltar arquivos e pastas em cima do cartão. O arquivo original não é movido nem apagado.
- Menos memória e menos trabalho quando ninguém está vendo: fechada para a bandeja ou minimizada, a janela principal para de animar e devolve memória ao Windows. O papel de parede faz o mesmo depois de 10 segundos coberto por um jogo ou programa em tela cheia.
- As animações do pet só ocupam memória enquanto aparecem. Antes, todas as roupas e efeitos eram carregados ao abrir o app, e as já exibidas continuavam na memória.
- As janelas de widgets da área de trabalho e a Enseada do Sonho exigem menos da placa de vídeo, sem mudança visual.
- **Opções no próprio widget** da área de trabalho: passar o mouse mostra, ao lado do cartão, **Configurar** e **Editar a área**. Configurar abre ali mesmo um painel com os ajustes, o tamanho e o botão de remover, sem abrir a janela principal. Um ponto laranja marca os widgets que precisam de alguma coisa.
- Os botões aparecem assim que o mouse entra no widget, e o painel já está carregado quando a pessoa clica. Ele abre mesmo com o Tokibi minimizado ou na bandeja.
- **Editar a área** abre mais rápido. Quando a edição é aberta pela área de trabalho, com o Tokibi minimizado ou na bandeja, a janela principal não aparece mais no fim.
- Corrigido: os avisos dos widgets da área de trabalho, como a falta de espaço no outro monitor, não apareciam.
- O painel diz se o widget está pronto e resolve ali mesmo o que falta, com um botão e o que fazer em cada momento. Nenhum widget pede mais para abrir um terminal, ler um arquivo ou sair procurando a tela certa:
  - **Agenda:** **Ligar o Google Agenda** e **Ligar o Outlook** abrem a página do serviço e mostram o que copiar. O Tokibi percebe a cópia e liga a agenda sozinho.
  - **Pull requests, Esperando você e Contribuições:** **Ligar o meu GitHub** instala o programa oficial, se faltar, e abre a página já com o código copiado.
  - **Limites do Claude:** **Mostrar os meus limites** abre o Claude Code na tela de uso, instala se faltar e traz os números.
  - **Atalho e Coleção de apps:** dá para escolher qualquer programa do menu Iniciar ou digitar um site, sem criar um atalho no Painel antes.
  - **Prateleira e Pastas favoritas:** o painel tem a lista e o botão que abre a janela do Windows.
  - **Arquivos recentes e Capturas:** um botão abre a opção do Windows ou a ferramenta de captura.
- Clicar em um widget sem dados, ou clicar com o botão direito, abre esse painel. A Prateleira e as Pastas favoritas continuam abrindo a janela de arquivos do Windows. Na área de trabalho, os widgets que já usavam o botão direito, como Pomodoro e Conversor, continuam com a ação deles.
- O mesmo painel funciona na **barra de tarefas**, em todos os monitores. Ele abre junto do widget, com os ajustes, a largura, **Organizar a barra** e **Remover**, e a janela do Tokibi não aparece. Dá para chegar nele de três jeitos:
  - clicando em um widget que ainda precisa de alguma coisa;
  - pelo botão direito, em **Configurar**;
  - pelo botão **Configurar** do painel que o clique abre, inclusive em **Mais widgets**, onde ficam os que não couberam na barra.
- Na barra, Cronômetro, Timer, Pomodoro, Beber água e Conversor mostram a ação do botão direito no menu, com nome: **Zerar**, **Reiniciar**, **Tirar um copo** e **Trocar os lados**. Antes, ela acontecia direto no clique.
- Na **edição da área de trabalho**, o botão **Configurar** e o botão direito abrem o mesmo painel ao lado do widget, sem fechar a edição. Vale para todos os widgets da área e da barra. Antes, a edição fechava e a janela principal abria em outra tela, e só alguns widgets tinham o botão.
- Corrigido: um clique em um botão do painel da barra podia se perder se os dados mudassem naquele instante.
- **Perfis de áudio, Cenas de brilho e Mesa de efeitos sonoros** agora são seus. Os prontos continuam lá, e dá para renomear, ordenar, tirar e criar outros. Vale no Painel, no celular e na placa.
  - **Perfis de áudio** ajustam a saída e o microfone em separado: volume, mudo ou não mudar. Um perfil também pode trocar o dispositivo de som, como passar para o fone. Se ele estiver desligado, o cartão avisa e nada muda.
  - **+ Perfil com o som de agora** e **+ Cena com o brilho de agora** criam o item com o que está em uso no PC.
  - A **Mesa de efeitos sonoros** toca os seus arquivos, escolhidos na janela do Windows. Tocar de novo em um som que ainda soa faz ele parar.
  - Cada item tem um botão para experimentar antes de salvar.
- **Guia dos widgets.** Todo widget tem um **Como configurar** ao lado das opções, com o passo a passo em linguagem simples: na aba Widgets, no editor de páginas, na placa e no painel que abre na área de trabalho e na barra. Quando ele depende de uma conta, os passos para ligar aparecem ali mesmo.
- O mesmo guia está em [docs/guia](docs/guia/README.md), com os 132 cartões do Painel, os 42 widgets da barra e da área, os 13 do Notch, todas as opções e a página de contas e permissões.
- **GitHub e Claude se ligam com um botão também no Painel**, em **Conexões**. Nenhum aviso pede mais para abrir o terminal.
- **Relógios mundiais** tem uma lista de cidades. **Taxas de câmbio** e **Preços de cripto** mostram as moedas em botões, pelo nome. Antes, os três pediam códigos.
- A linha de status do Relógio oferece o ChatGPT no lugar do Gemini CLI, que não informa limites.
- **Cada cartão mostra só o que interessa.** A escolha fica nas opções do cartão, em botões e listas com o que o PC tem agora, e vale no Painel, no celular e na placa. Sem escolher nada, aparece tudo.
  - **Memória & discos:** a memória, a memória de vídeo e quais discos. Antes, só os três primeiros discos apareciam.
  - **Detalhes da GPU:** qual placa de vídeo, em PCs com mais de uma.
  - **Volume:** a saída de som que ele controla, como o fone.
  - **Sessões de IA:** quais programas, com a opção de esconder as sessões ociosas.
  - **GitHub:** quais repositórios, e só as revisões ou só os seus pull requests.
  - **Notificações:** todos os avisos, só atenção e erro ou só erro, e só os que têm um texto.
- **Nada mais para escrever em formato de código.** As opções que pediam barras, vírgulas ou palavras em inglês viraram campos separados, listas e botões. O que já estava salvo continua valendo.
  - **Rádio na internet:** procure pelo nome da rádio ou veja as mais ouvidas no Brasil, e clique para pôr na lista.
  - **Feeds de notícias:** escreva o endereço do site, e o Tokibi acha o feed dele. Também há cinco sites prontos.
  - **Pomodoro, Perfis de foco, Timer rápido e Frase:** cada etapa, perfil, tempo ou frase tem os próprios campos, com botões para ordenar e tirar.
  - **Agenda e A seguir:** os calendários aparecem como botões. **Todos os aplicativos** e **Biblioteca da Steam** têm a lista dos seus programas e jogos.
  - **Escolha do microfone e da saída de som:** um campo de apelido ao lado de cada aparelho.
  - **Pad MIDI, Pad OSC e Mixer externo:** um campo para cada valor, com uma bateria de 8 pads e uma mesa de 8 canais prontas.
  - **Ditado** e os cartões do **Plex** escolhem o idioma e o player em uma lista.
- **Todos os cartões da placa ESP32 têm opções.** Faltavam cinco:
  - **Calendário:** começa a semana no domingo ou na segunda e esconde o dia da semana ao lado do mês. A semana na segunda pede o programa da placa desta versão.
  - **Jogando agora:** mostra ou esconde o tempo da sessão e as horas totais. Sem jogo aberto, mostra o último, os três últimos ou um aviso.
  - **Bateria:** escolhe entre o celular, este PC, o mouse, o fone e os outros aparelhos que informam a carga. Vale também no Painel e no celular, e o cartão passou a se chamar **Bateria de um aparelho**.
  - **Hacker News:** mais votadas ou mais novas primeiro, com a idade de cada notícia. Vale também no Painel e no celular.
  - **Companion:** mostra ou esconde o que o Tokibi está fazendo, o ritual do dia e os commits.
- Na placa, a **Biblioteca da Steam** lista os jogos, com os favoritos na frente, nos blocos de duas linhas. Antes, só dizia quantos eram. As **notícias** mostram há quanto tempo saíram, e a **bateria** tem um desenho que acompanha a carga no lugar de um ponto.
- **Atalhos** ficou mais simples: escolha entre abrir um programa, abrir um site, controlar o PC ou apertar teclas. Qualquer programa do menu Iniciar pode ser escolhido, e não só os 18 que o Tokibi conhecia. O que é técnico foi para **Avançado**, e o teste explica o que deu errado.
- **Build e testes** saiu da lista de widgets. Ele só rodava tarefas do código do próprio Tokibi. O **Pad de scripts** faz o mesmo com os arquivos que você escolher, e entrou no lugar dele no modelo Painel de desenvolvimento. Quem já tinha o cartão em uma página continua com ele.
- Nos cartões de som, mídia e brilho, o dispositivo, o aplicativo e o player são escolhidos em uma lista. Antes, o campo pedia para digitar o nome.
- Corrigido: a memória de vídeo em uso mostrava só a parte do Tokibi. Agora soma todos os programas.
- Na placa, as Cenas de brilho marcam a que está em uso.
- A Contagem regressiva sem data escolhida vai até o próximo Ano-Novo também no Painel e no celular. Antes, parava em 1º de janeiro de 2027.
- **Notch:** cada widget tem as próprias opções, no próprio Notch. Passar o mouse mostra uma engrenagem, e o botão direito faz o mesmo. As opções abrem ao lado do widget, que muda na hora. Vale para o Notch de cima, para o da barra e para a prévia.
  - **Relógio e Relógio analógico** podem mostrar outra cidade e esconder segundos, data ou a hora em números.
  - **Relógios mundiais** aceitam até cinco cidades, com busca pelo nome.
  - **Clima, Previsão e Sol e lua** trocam a cidade ali mesmo. O Clima mostra umidade, máxima e mínima, sensação, vento ou chuva, e a Previsão mostra dias ou horas.
  - **Calendário** pode começar na segunda. **Progresso do tempo** mede dia, semana, mês ou ano. **Tocando agora** esconde a capa, o tempo ou o nome do aplicativo.
  - **Memória** aparece em GiB ou porcentagem, e **Rede**, em KiB/s, MiB/s ou Mb/s. O gráfico das métricas pode sair.
  - Na tela **Notch**, o botão **Ajustar** da lista e o editor de abas têm os mesmos controles. Dois cartões iguais em uma aba podem ter opções diferentes.
- **Placa ESP32:** o editor mostra as opções de cada cartão. Antes, várias só chegavam copiando uma página do celular.
  - **Nota, Título, Frase e Contagem regressiva** têm texto, cor, frases próprias, data e hora no próprio bloco.
  - **Lista de tarefas** virou teclas: tocar em uma tarefa na placa marca ou desmarca, tanto na lista própria quanto em Rotinas. As pendentes têm preferência quando nem todas cabem. No bloco pequeno, aparece a contagem.
  - **Relógio analógico** mostra a hora de outra cidade, com a diferença para a sua.
  - **Previsão** pode mostrar os próximos dias. Relógio, Clima, Lua, Progresso do tempo e Tocando agora permitem esconder partes do cartão, e o Pomodoro tem tempos, sequência e som.
  - O **título** pode ser trocado em todos os cartões que já tinham essa opção no celular.
- A data da Contagem regressiva é escolhida em um calendário, e a cidade do Relógio analógico, em uma lista. Antes, era preciso digitar os dois em um formato próprio.
- Do cartão para o ajuste: atalhos, cotas e sessões de IA, GitHub, regras, webhooks e controles do PC mostram o que falta e um botão que abre a tela certa. A faixa aparece no editor de páginas, na placa, nas pilhas e na aba Widgets, e o **Voltar** retorna ao cartão.
- No celular e na placa, os avisos dizem em qual aba do Painel está o ajuste.
- **Entrar com o Google** e **Entrar com a Microsoft** ligam a agenda sem copiar nada, nas versões do Tokibi registradas nesses serviços. A pessoa autoriza no navegador, e o Tokibi só pode ler. Cada calendário da conta aparece como um botão para mostrar ou esconder. Nas versões sem o registro, os botões abrem a página do serviço e mostram o que copiar.
- Corrigido: a entrada em uma conta pelo navegador podia ficar esperando para sempre se a resposta chegasse em pedaços.
- A **agenda** chegou ao computador: Próximo evento e Data + próximo evento, na barra e na área de trabalho, e Data + agenda, na área, mostram os calendários ligados. Cada calendário tem a sua cor, e o Mês marca os dias com compromisso.
- Na barra, clicar em Data, Data + próximo evento ou Próximo evento abre os compromissos que vêm. Quando a reunião tem link, **Entrar** a abre no navegador. Na área de trabalho, o botão aparece no Próximo evento 15 minutos antes.
- Sem agenda ligada, o clique nesses widgets leva a entrar na conta. Os calendários só são lidos enquanto há um lugar mostrando a agenda.
- Os dez widgets de **Tempo** da área de trabalho foram redesenhados para ocupar o cartão inteiro, com números, anéis e botões maiores. Relógios mundiais mostra a diferença de horas para cada cidade.
- Os widgets **pessoais** da área de trabalho também foram redesenhados: Post-it, Próxima tarefa, Lista de tarefas, Contagem, Beber água e Companion. A nota do Post-it usa a maior letra que couber no papel, a Lista de tarefas divide a altura do cartão entre as tarefas e mostra o progresso em um anel, Beber água mostra os copos do dia em número e o Companion aparece até três vezes maior.
- Os widgets de **Clima** da área de trabalho foram redesenhados. Clima agora e Previsão têm números e desenhos maiores, e o cartão baixo mostra também a máxima e a mínima. Condições ganhou a chance de chuva, uma régua do índice UV e o caminho do sol entre o nascer e o pôr.
- Atividade, Rede, Armazenamento, Bateria e **Tocando agora** também ocupam o cartão inteiro na área de trabalho. O gráfico da Rede vai de ponta a ponta e o cartão largo mostra o pico recente. Armazenamento mostra o espaço livre de cada disco, a Bateria tem uma pilha que enche e Tocando agora tem capa e botões maiores.
- Os widgets de apps, arquivos e ferramentas da área de trabalho seguem o mesmo redesenho: Atalho, Coleção de apps, Pastas favoritas, Arquivos recentes, Prateleira, Conta-gotas, Área de transferência, Emoji, Capturas, Conversor e Trava do teclado. O conteúdo cresce ou diminui conforme a quantidade de itens, e cada arquivo tem um selo com o tipo.
- Em Pastas favoritas e Prateleira, a vaga livre vira um espaço tracejado: clique ou solte algo ali para adicionar.
- Os widgets de **IA e GitHub** fecham o redesenho dos 42 widgets da área de trabalho. Limites do Claude usa anéis, Pull requests e Esperando você mostram o estado do CI por escrito, e o Gráfico de contribuições ganhou o total do ano, a semana, os dias seguidos, o melhor dia e os meses.
- Corrigido: no estilo Claro, os dias com mais contribuições apareciam mais apagados que os outros.
- Corrigido: um disco com nome longo empurrava a porcentagem e a barra para fora do cartão de Armazenamento.
- A prévia da área de trabalho na aba Widgets mostra o cartão no tamanho real e no estilo escolhido.
- O estilo **Colorido** da área de trabalho ganhou uma paleta nova: cada widget tem a sua cor, e o Clima muda conforme o tempo (sol, noite, nublado, chuva, tempestade, neve, vento e neblina).
- No estilo Colorido, **Tocando agora** usa as cores da capa da música, desfocadas no fundo do cartão, e muda junto com a faixa.
- Corrigido: os cartões da área de trabalho perdiam a própria cor e ficavam todos no mesmo cinza no estilo Colorido. O Post-it também voltava para o amarelo.
- Na **Enseada do Sonho**, todo grupo de ícones agora fica sobre a mesma nuvem, na água ou na terra. Antes, sobre a terra aparecia uma mancha escura.
- Corrigido: restos de sombra apareciam nas pontas arredondadas de todos os cartões da área de trabalho.
- Corrigido: os widgets da área de trabalho podiam aparecer por cima dos aplicativos.
- Corrigido: uma faixa branca aparecia no topo dos cartões da primeira linha da área de trabalho.
- Passar o mouse sobre um grupo de ícones na área de trabalho mostra um botão **+** para dar nome a ele ali mesmo. Se o grupo já tem nome, o botão edita ou remove.
- O nome do grupo agora continua quando um ícone entra ou sai dele. Antes, qualquer mudança apagava o título.
- Configurações do Painel ganhou a aba **Conexões**, com clima, calendários, OBS, Discord, Spotify, Plex, amigos da Steam, Home Assistant, câmeras, GitHub, provedores de IA e as permissões do PC em um lugar só. Cada linha mostra a situação e quantos cartões salvos a usam. Nas contas e nos aparelhos também dá para conectar, testar e esquecer, sem precisar de um cartão salvo.
- As permissões de energia, processos, mouse e ditado saíram de Geral › Dispositivos e ficam em Conexões. O que já estava ligado continua ligado.
- O clima passou a ter uma cidade só para o Painel, o celular, a placa, o Notch, a barra e a Área de Trabalho. Cidade, unidade e modelo podem ser escolhidos nas opções dos cartões Clima, Previsão, Sol e lua, Condições do ar e Relógio. A cidade que o Notch guardava em separado é aproveitada.
- A previsão se atualiza sozinha enquanto um cartão salvo a mostra e tenta de novo depois de uma falha. Sem dados, o cartão diz o motivo em qualquer tamanho.
- Corrigido: salvar o Painel logo após trocar a cidade podia devolver a anterior. A placa, o Notch, a barra e a Área de Trabalho passaram a respeitar a unidade escolhida.
- Câmbio, Cripto, Hacker News e Feeds de notícias passaram a mostrar dados reais no Painel, no Companion, no Smart Stack e na placa. As consultas só acontecem quando o cartão está em uma página salva.
- Câmbio mostra quanto custa cada moeda na sua, com a variação do dia e a tendência de 30 dias. Cripto mostra o preço, a variação de 24 horas e a tendência de 7 dias.
- Feeds de notícias aceita endereços RSS e Atom no próprio cartão. Nos cartões de notícias, tocar em uma manchete pode abrir o artigo no navegador do PC, com a opção ligada.
- Porta-retrato mostra as fotos de uma pasta escolhida no PC e de suas subpastas, em ordem ou de forma aleatória, no intervalo definido. O celular e a placa não recebem o caminho da pasta nem os dados de localização das fotos.
- Imagem mostra uma imagem pública da internet, com legenda, e pode recarregá-la no intervalo escolhido.
- A placa mostra a foto no cartão inteiro depois de atualizar o firmware. Ela guarda uma imagem por vez, e a capa da música tem prioridade quando os dois cartões estão na mesma página.
- Os oito cartões do OBS passaram a funcionar com o OBS aberto neste PC: estado, mixer, cenas, fontes, gravação e transmissão, replay, transição e câmera virtual. A porta e a senha são informadas uma vez, nas opções de qualquer um deles, e ficam no Cofre do Windows.
- Todo cartão do OBS começa em modo de leitura. Com o controle ligado, ele executa só as próprias ações, e entrar ou sair do ar pede um segundo toque. Na placa não há botão de transmissão.
- A regra **o OBS está gravando ou transmitindo** passou a funcionar.
- Bloqueio e telas, Controles de energia e Processos passaram a funcionar com a permissão correspondente ligada em Geral. Suspender, reiniciar e desligar pedem um segundo toque e esperam 10 segundos, com opção de cancelar.
- Processos pode pedir que um programa feche, como o botão X, ou encerrá-lo na hora. Processos do Windows e do Tokibi não têm esse botão.
- Pad de scripts e Comando rodam arquivos `.ps1`, `.bat` e `.cmd` escolhidos em uma janela do Windows. Se o arquivo mudar, ele não roda até ser autorizado de novo. O cartão Comando repete a execução no intervalo definido e mostra a saída.
- Trechos de texto digita um texto guardado no PC na janela em uso. O texto fica cifrado, e o celular recebe só o nome.
- Trackpad controla o mouse do PC pelo celular: mover, clicar, clique direito, rolagem e arraste, com sensibilidade, aceleração e barra de rolagem ajustáveis. Se o celular perder a conexão durante um arraste, o botão é solto sozinho.
- Ditado transforma a fala em texto e digita na janela em uso. No Android, a voz é reconhecida pelo aparelho, com a opção de não usar a internet. No navegador, vale o ditado do teclado. No Painel e na placa, o cartão abre o ditado do Windows.
- Serviços mostra a situação dos serviços do Windows escolhidos e pode iniciar, parar e reiniciar os que o Windows permitir.
- Trackpad e Ditado começam desligados e dependem da permissão de mouse e ditado, em Geral. Os dois precisam do app Android `0.1.8`, que pede o microfone só no primeiro ditado.
- Agenda e A seguir mostram os eventos dos calendários do Google, do Outlook e de outros serviços ligados por um endereço iCal, com repetições e fusos. O endereço fica cifrado no PC. Com a opção ligada, o botão Entrar abre no PC a reunião do Meet, do Teams, do Zoom e de outros serviços conhecidos.
- Discord mostra o canal de voz, quem está nele, os canais para entrar e as notificações recentes, com botões de silenciar, ensurdecer e sair. Para isso, é preciso criar um aplicativo no portal do Discord e autorizar a conexão.
- Controles de reunião enviam os atalhos de microfone, câmera, compartilhamento, mão e saída ao Teams, ao Zoom ou ao Meet aberto. Controles do Discord silenciam e ensurdecem mesmo sem a conexão.
- Perfis de reunião fecham o microfone, ajustam o volume e pausam a música em um toque e, no fim, devolvem o microfone e o volume.
- Docker mostra os containers do Docker ou do Podman, com situação, CPU e memória, e pode iniciar, parar e reiniciar cada um.
- Workflows do GitHub mostra a última execução dos workflows escolhidos e pode iniciar os que aceitam início manual, com a conta já conectada no GitHub CLI.
- Todos os aplicativos lista o menu Iniciar do Windows, inclusive os da Microsoft Store, com busca, e abre no PC o que for tocado.
- Home Assistant mostra luzes, interruptores, sensores, fechaduras, cortinas e cenas escolhidos no editor. Com o controle ligado, liga, desliga e ajusta cada item. Fechaduras e portões pedem um segundo toque. O endereço e o token ficam no Cofre do Windows.
- Câmera mostra a imagem de uma câmera da rede local a cada 2 a 300 segundos. Aceita foto e MJPEG por http, e RTSP com o ffmpeg instalado no PC. O endereço, com a senha, fica cifrado no PC.
- Pad MIDI e Pad OSC enviam as mensagens escritas no cartão para uma saída MIDI ou para um programa da rede local. Mixer externo envia o nível de cada controle por MIDI ou OSC e mostra a última posição enviada pelo Tokibi.
- HTML personalizado roda o código da pessoa em um quadro isolado e sem rede, com dados do PC, da mídia e do clima. Com a permissão ligada, o código pode acionar atalhos e trocar de página.
- Computadores troca, no aplicativo Android, o PC que o celular comanda, entre os que ele já usou.
- Rádio toca no PC as estações escritas no cartão, com volume próprio, e aparece nos controles de mídia do Windows.
- Fila do Spotify mostra a faixa atual e as próximas, e pode avançar até uma delas. Favoritos do Spotify salva ou remove a faixa atual. Os dois pedem uma conta Premium e um aplicativo criado pela pessoa no portal do Spotify, com nova autorização a cada seis meses.
- Fila do Plex mostra o que os players tocam e pula para uma faixa. Playlists do Plex lista as do servidor e inicia uma delas em um player aberto. A entrada na conta é feita na página do Plex.
- Ouvir o áudio do PC toca no celular o som que sai do computador. Começa desligado, aceita até dois aparelhos e precisa do app Android `0.1.8` ou de um navegador.
- Imagem, Porta-retrato e Câmera passaram a aparecer em celulares pareados por QR Code, que antes não tinham permissão para buscar as imagens.
- Amigos da Steam mostra quem está online, com retrato, situação e jogo. Atividade de amigos registra quem entrou, saiu, abriu ou fechou um jogo desde que o Tokibi abriu. Os dois usam uma chave gratuita da Web API da Steam, guardada no Cofre do Windows.
- As opções antigas do cartão Comando, com o comando digitado, deixaram de existir e nunca são executadas.
- Valor enviado mostra a chave escolhida, com título, unidade, medidor e cor do nível. Sem chave, mostra o envio mais recente e ignora a bateria que o celular manda sozinho.
- No ar acende com o microfone, a câmera ou um valor enviado, conforme a opção. Status da reunião mostra o microfone e a câmera. O uso da câmera vem do registro de privacidade do Windows.
- Timer de reunião passou a contar de verdade. Ele continua após reiniciar, destaca o tempo extra e é compartilhado pelos cartões com o mesmo ID.
- Biblioteca da Steam respeita favoritos, quantidade, capas e o segundo toque para abrir um jogo, também no Companion.
- Relógio por extenso escreve a hora exata ou arredondada e agora vem arredondado por padrão. Calendário respeita as opções no Companion. Notificações mostra horário e nível.

## [0.7.0] - Em desenvolvimento

- Bloco de métrica, Medidor, Gráfico, Memória & discos, Detalhes da GPU e Principais processos usam o mesmo renderizador no Painel, no Companion e no Smart Stack.
- Gráfico respeita as séries escolhidas e pode sobrepor CPU, GPU, RAM e rede. A memória ganhou histórico próprio. Na placa ESP32-S3, o cartão mostra a primeira série escolhida.
- A métrica salva em Bloco de métrica e Medidor prevalece sobre o título do cartão. Páginas antigas sem essa opção continuam usando o título. PC sem bateria e leituras ainda não recebidas aparecem como "--".
- Principais processos respeita **Ordenar por** no Painel, no Companion e na placa. Os botões CPU e RAM mudam somente o cartão tocado.
- Escolha da saída de som e Escolha do microfone trocam o dispositivo padrão do Windows, para tudo, multimídia ou chamadas. Se o Windows recusar, o cartão avisa e as configurações de som são abertas. Na placa, cada tecla escolhe um dispositivo.
- Volume do aplicativo controla somente o aplicativo escolhido. Volume do dispositivo, Microfone, Balanço, Níveis de áudio e Apertar para falar usam o dispositivo escolhido e avisam quando ele não está conectado.
- Silêncio de emergência alcança todas as saídas e microfones e, no segundo toque, devolve o estado de cada um.
- Apertar para falar devolve o microfone ao estado anterior se a interface sumir durante a fala. O encerramento do Tokibi também desfaz a fala, o ducking e o foco de aplicativo.
- O Roteamento de aplicativos passou a se chamar Foco de aplicativo. A redução dos outros aplicativos deixou de se repetir até zerar o volume deles.
- Os 14 cartões de áudio usam o mesmo renderizador no Painel e no Companion, respeitam título e layout e podem entrar no Smart Stack. As Barras de áudio, antes chamadas de espectro, mostram os picos recentes.
- Fontes de mídia mostra o nome dos players, fixa o escolhido e permite voltar a seguir o que estiver tocando. Controle, Posição, Aleatório e repetir e Timer para dormir podem ter um player próprio e avisam quando ele não está aberto.
- Timer para dormir usa os minutos do cartão e baixa o volume do player. O volume geral só baixa quando nenhum player foi escolhido e o que toca não é encontrado no mixer. O prazo deixou de depender de uma tela aberta. Se o player recusar a pausa, só ele fica mudo.
- **Mudança de comportamento:** a busca de letras no LRCLIB passou a exigir a opção do cartão, que vem desligada. Antes, título e artista eram enviados mesmo com ela desligada. Letras ganhou ajuste de tempo, aviso de faixa instrumental e até 160 versos.
- Os seis cartões de mídia usam o mesmo renderizador no Painel e no Companion e podem entrar no Smart Stack.
- O editor da placa ESP32-S3 ganhou as opções de dispositivo, aplicativo, player, minutos e letras dos cartões de áudio e mídia.
- Os cartões de atalhos respeitam a escolha e a ordem dos atalhos. Um atalho removido mostra aviso e não dá mais lugar a outro. Grade de atalhos respeita as colunas.
- Segurar uma tecla no Painel ou no Companion aciona o segundo atalho cadastrado nela.
- Macros, Apresentação e Console enviam as teclas à última janela usada quando o Tokibi está em foco. Setas e teclas de navegação são enviadas como as do teclado comum.
- Layouts de janela ganhou os cantos inferiores e Restaurar. Apresentação ganhou iniciar do slide atual. O Console muda as teclas para navegadores e editores de código, e pode ocultar o zoom ou ficar sem enviar teclas.
- Brilho da tela pode controlar só um monitor. Perfis de tela passou a se chamar Cenas de brilho, indica a cena em uso, e a cena Noite aplica os 25% anunciados no lugar de 20%.
- Os 14 cartões de controle do PC usam o mesmo renderizador no Painel e no Companion e podem entrar no Smart Stack.
- Bateria do telefone mostra o celular, com carga, estado e temperatura. Baterias lista os aparelhos Bluetooth que informam carga ao Windows, o PC e o celular. Cuidado com a bateria avisa quando a carga sai da faixa escolhida. Antes, os três mostravam a bateria do PC.
- Regras lista cada regra e ganhou o botão de pausar por 1 hora, também no Companion.
- Steam respeita as opções do cartão no Companion, que passou a mostrar os jogos recentes e a abrir jogos quando a opção do cartão está ligada. A opção vem desligada.
- Build e testes voltou a executar as tarefas e mostra o andamento e o resultado de cada uma. O cartão de servidores passou a se chamar Servidores do Tokibi, e o botão liga ou desliga a rede local conforme o que está escrito nele.
- As cotas de IA respeitam os provedores, a troca de páginas e o limite escolhidos, inclusive na placa. Um provedor desligado mostra aviso e não dá mais lugar a outro. ChatGPT entrou nas opções no lugar do Gemini CLI, que não tem coletor.
- Os 50 cartões da Onda 2 podem entrar no Smart Stack.
- Volume por aplicativo, foco e redução na fala deixaram de confundir os aplicativos com os sons do Windows.
- O toque na placa ESP32-S3 vale para o que ela estava mostrando, mesmo que a lista de teclas tenha mudado no PC.
- A capa de mídia deixou de se perder no caminho até a placa ESP32-S3. A correção depende de gravar o firmware atualizado na placa.
- Detalhes da GPU deixou de anunciar temperatura, potência, ventoinha e escolha de placa, que o coletor não lê.

## [0.6.0] - Não publicada

> A tag `v0.6.0` existe no Git e aponta para um commit anterior a estas mudanças.

- Relógio analógico, Relógios mundiais, Progresso do tempo, Contagem regressiva e Lua passaram a usar no Companion os mesmos renderizadores do Painel. Esses cartões também podem ser usados como camadas do Smart Stack.
- Relógio digital passou a respeitar as linhas escolhidas e a exibir cotas dos provedores selecionados. Clima respeita as opções de sensação térmica e máxima/mínima, e Previsão respeita o modo horário ou diário.
- Companion Tokibi passou a respeitar as opções de estado e dança de cada cartão, com as animações existentes dos quatro trajes no APK e no PWA.

## [0.5.0] - Não publicada

- Abrir playlists abre, no navegador do Windows, os atalhos de URL selecionados nas opções do cartão. O comando pode partir do Painel ou do Companion Android pareado.

## [0.4.0] - Não publicada

- Painel, Companion Android e Deck ESP32-S3 controlam a mesma sessão Pomodoro. O cartão aceita duração de foco, pausa curta, pausa longa e sequências com repetição.
- Perfis de foco permitem cadastrar e selecionar durações para a próxima sessão.
- O Smart Stack exibe o cartão ativo com suas próprias opções e controles. A troca pode ser manual ou automática.

## [0.3.0] - Não publicada

- O Contador salva o valor, sincroniza com o Companion Android e pode recomeçar à meia-noite. O passo é configurável.
- Respirar ganhou dois padrões guiados com controle de início e parada. Frase alterna a lista configurada no intervalo escolhido e permite avançar manualmente.
- Sol e lua mostra a fase lunar e o UV máximo quando a previsão traz esse dado. Condições do ar reúne sensação térmica, vento, umidade e chance de chuva.

## [0.2.0] - Não publicada

- O Painel e o Companion Android ganharam Timer rápido, Cronômetro com voltas, Lista de tarefas, Nota, Título e Botões de página funcionais. Os relógios mantêm seu estado entre reaberturas.
- A Lista de tarefas pode usar itens próprios ou acompanhar Rotinas, com a conclusão compartilhada com a Área de Trabalho e a barra. A ESP32-S3 pode exibir o resumo de tarefas como cartão somente de leitura.
- Corrigida a compilação dos módulos de mídia e telemetria com a versão atual da biblioteca `windows`.

## [0.1.2] - Não publicada

- Atualizado o serde_json para 1.0.157 para corrigir três vulnerabilidades apontadas pelo RustSec.

## [0.1.1] - Não publicada

- Configuração dos widgets da barra reunida na Área de Trabalho. Removido o atalho duplicado do Painel.

## [0.1.0] - Tag registrada no Git

**Resumo:** início do controle de mudanças, com recursos recentes dos agentes e do ESP32 Deck.

### Adicionado

- Comandos `npm run version:check` e `npm run version:bump` para conferir e sincronizar a versão do app Windows. O empacotamento NSIS confere a versão antes de compilar.
- Comando `npm run sbom` para gerar o inventário CycloneDX 1.5 do Tokibi Desktop Windows x64 a partir dos lockfiles e das publicações locais dos hosts.
- Modo de edição na área de trabalho (botão "Editar na área de trabalho" na aba Área de Trabalho): uma janela por cima do monitor escolhido, com o fundo esmaecido e a grade em pontos, onde se mexe nos widgets da área e da barra. Clique escolhe; alças nos cantos e laterais redimensionam entre os tamanhos que o widget aceita; arrastar move com o alvo "Soltar aqui" (vermelho quando o lugar está ocupado); a barra de ferramentas do widget tem tamanho, estilo dos cartões, opções e remover; Delete remove, setas movem, Esc volta. A Galeria fica numa gaveta à direita (busca, categorias, miniatura viva, botões "Área" e "Barra"). A barra de tarefas aparece numa faixa fiel (faixa esquerda, ícones do Windows e faixa direita), onde os widgets da barra também se escolhem, arrastam (inclusive para o outro lado dos ícones) e trocam de largura. Em edição os dados são de exemplo.
- **Enfeites de Natal na faixa à esquerda dos ícones**: a caixa de widgets que fica antes dos ícones do Windows agora também recebe a guirlanda de luzes (com azevinho na ponta), como as demais molduras do estilo Natal.
- **Widget à esquerda dos ícones sem precisar de limite**: na barra de tarefas dá para arrastar qualquer widget para antes dos ícones do Windows mesmo com espaço sobrando (ex.: 1 widget | ícones | 1 widget). Vale a posição do centro do widget arrastado, e a capa de mídia deixou de iniciar o "arrastar imagem" do navegador, que cancelava o gesto.

- Barra de tarefas: os widgets que não cabem à direita dos ícones do Windows agora continuam numa faixa à esquerda deles, encostada nos ícones e crescendo para a esquerda; o bloco "+N" só aparece quando as duas faixas estão cheias. Também dá para arrastar os widgets direto na barra: reordenar e trocar de lado (esquerda/direita dos ícones); um clique sem arrastar continua abrindo o painel, Esc cancela e uma marca azul mostra onde o widget encaixa. A ordem e o lado escolhidos são guardados na lista de widgets (campo `side` em `taskbarWidgets`) e aparecem na aba Área de Trabalho. Core: `NativeGeometry.left_limit` (fim do botão de Widgets do Windows, para a faixa não passar por cima dele), comando `taskbar_widgets_move` (leva a nova ordem à janela principal pelo evento `taskbar-widgets-moved`) e `BarWidget.side`. Precisa recompilar o Rust.
- Barra de tarefas: Relógio, Relógio analógico, Data, Progresso do tempo, Rede, Próxima tarefa e Contagem de tarefas agora abrem um painel ao clicar (antes não faziam nada): calendário do mês com os compromissos, hora e detalhes do dia, progresso de dia/semana/mês/ano, velocidade da rede com gráfico e a lista de tarefas abertas (clicar numa marca como feita).
- Galeria de widgets: novo seletor "Prévia na: Área de trabalho | Barra de tarefas". Na barra, cada cartão e o painel Opções mostram o widget dentro da barra, com a largura real e no mesmo formato, altura e cor da barra escolhida; nas Opções dá para escolher a largura (1× a 4×) e o Adicionar usa a largura escolhida.
- Cartões dos widgets na área de trabalho e na Galeria refeitos para ficarem iguais ao Catálogo aprovado, nos 42 widgets: cada cartão agora desenha o conteúdo do mockup no tamanho exato da célula (Clima agora/Condições/Previsão, Apps e arquivos, Relógios, Calendário, Tarefas, Post-it, Tocando agora, Sistema, Ferramentas, Companion, Limites do Claude e GitHub), com os quatro estilos (Vidro, Escuro, Claro, Colorido) e os tamanhos menores. Novo código em `desktop-widgets/area-face*.ts` e `styles/area-faces.css`; o que o app não tem ainda ficou honesto: agenda sem fonte mostra "Agenda ainda não conectada ao Tokibi.", Bateria mostra só a do computador, e a legenda do Companion usa o nível e o sono do pet. No Core (Rust, ainda não compilado): `notch_weather.rs` passou a trazer sensação térmica, UV e as próximas 9 horas, e `WidgetMetrics` ganhou `ram_total_mib` para a porcentagem da RAM.
- Aba Área de Trabalho com o desenho aprovado das "Telas do app": **Barra de tarefas** (faixa com a barra e os widgets ligados, medidor de espaço, lista com arrastar, tamanho, ligar/desligar e lixeira, e Preferências do Windows em duas colunas), **Widgets na área** (botões de monitor, mapa em miniatura com os cartões, interruptor "Mostrar widgets", "Estilo do cartão" e a lista "Nesta tela" com tamanho, posição e lixeira) e **Galeria** (3 colunas com prévia viva de cada widget, busca, categorias e painel Opções com Tamanho, Ajustes, Onde mostrar e Adicionar/Remover).
- Widgets de "Apps e arquivos" sem configuração (Atalho, Coleção de apps, Pastas favoritas, Prateleira) agora abrem o Tokibi direto no ajuste do widget ao clicar, na barra ou na área de trabalho: na barra, a linha do widget abre o formulário e fica destacada; na área, o cartão fica selecionado com o formulário. Os textos "Configure na lista" viraram "Clique para configurar".
- A Galeria de widgets mostra, em cada cartão, o que acontece ao clicar na barra e na área ("Na barra: …" / "Na área: …"), a partir do catálogo.
- Correções visuais: a lista de Arquivos recentes não estoura mais a largura do cartão; o Gráfico de contribuições volta a mostrar as células; itens de protocolo do Windows (ms-screenclip, ms-gamingoverlay…) deixam de aparecer e de abrir em Arquivos recentes.
- Widget Gráfico de contribuições (área 4×2): o seu último ano de contribuições do GitHub, uma coluna por semana, com cor pela quantidade. Usa o GitHub CLI (`gh`) que você já autenticou, o mesmo do Hub, e só consulta com o monitoramento do GitHub ligado em Geral › IA & Hooks; sem isso o cartão explica o que ligar. Só contagens por dia chegam à tela (nada de repositórios ou mensagens); atualiza a cada 15 minutos no máximo.
- Conversor de moedas: nova medida "Moedas" no widget Conversor (USD, BRL, EUR, GBP, JPY, CAD, AUD, CHF, CNY, MXN) com a cotação do dia do Banco Central Europeu, obtida pelo Core em `api.frankfurter.dev` (sem chave, atualizada uma vez por dia útil, guardada por 1 hora). Só o modo Moedas usa a internet; as demais medidas continuam locais. Sem rede o cartão mostra "sem cotação agora".
- Widgets de tarefas ligados à página Rotinas: **Próxima tarefa** (barra 3× e área 2×1: a tarefa aberta mais urgente, com o prazo atrasada/hoje/amanhã/data), **Lista de tarefas** (área 2×2 e 2×3: as de hoje e as atrasadas; clicar marca como feita ou reabre) e **Contagem** (barra 1× e área 1×1: quantas tarefas de hoje e atrasadas continuam abertas). Os widgets e a página Rotinas se mantêm em sincronia; a página relê a lista quando outra janela a altera.
- Widget Área de transferência (barra 1×, área 2×2): lista os últimos 5 textos curtos (até 300 caracteres) que você copiou; clicar num item o copia de novo para você colar com Ctrl + V. Privacidade: o histórico fica só na memória do app (nunca em disco), cada item some em 30 minutos ou ao fechar o app, o que já estava copiado antes de o widget aparecer não entra, itens marcados como privados (gerenciadores de senha e o cofre do Tokibi) são ignorados, e há botões de Pausar e Limpar. A janela do widget só recebe uma prévia de até 60 caracteres. Atenção: a prévia aparece na tela enquanto o widget está visível.
- Widget Conta-gotas (barra 1×, área 2×2 e 2×1): "Pegar cor da tela" dá 3 segundos para apontar o cursor e guarda a cor desse ponto (`#RRGGBB`); as últimas 8 ficam no histórico e clicar numa cor copia o código. O Core lê só um pixel, só sob o cursor, uma espera por vez; nenhuma imagem da tela é capturada, guardada ou enviada. Conteúdo que o Windows não deixa ler (alguns vídeos e janelas protegidas) mostra um aviso.
- Widget Trava do teclado (barra 1× e 2×, área 1×1): um clique trava o teclado pelo tempo escolhido em Configurar (15 s, 30 s, 1, 2 ou 5 min) para limpar sem digitar, e um novo clique destrava. A trava só descarta as teclas, sem ler nem guardar nada, termina sozinha ao fim do tempo (nunca passa de 5 minutos) ou ao fechar o app, e Ctrl + Alt + Del continua funcionando. O mouse não é afetado.
- Widget Prateleira (barra 1×, área 2×2 e 2×1): até 5 arquivos soltos, guardados em Configurar com nome e caminho completo (aceita o caminho copiado pelo Explorer, com aspas), abertos no programa padrão com um clique. O widget só informa a posição; o Core lê o caminho da configuração que guarda e só abre arquivos comuns e existentes de uma unidade local (sem `..`, sem links simbólicos), nunca programas, scripts ou atalhos executáveis. A lista de extensões bloqueadas cresceu e vale também para Arquivos recentes.
- Widget Capturas de tela (barra 1×, área 2×2 e 2×1): botão "Capturar tela", que abre a ferramenta de recorte do Windows, e a lista das últimas capturas da pasta `Imagens\Screenshots` com a hora, abertas no visualizador padrão ao clicar. A janela do widget só recebe nome e hora e pede para abrir pelo nome; o Core revalida o nome (sem separadores, só extensões de imagem), procura o arquivo na pasta de capturas e abre. O botão usa um endereço fixo, que não vem da janela.
- Widget Companion Tokibi (área 2×2 e 1×1): o pet do Tokibi vivo no cartão, com a forma, a animação e o sentido escolhidos na aba Pets (ou o ovo, batendo mais rápido perto de nascer), escurecido quando o Deck diz que ele dorme. A animação só corre enquanto o cartão está na tela e a janela visível; sem a arte do pet o cartão mostra um aviso. O widget só lê o estado do pet; não dá XP nem escreve nada. Não vai para a barra, que já tem a Succubus andando.
- Widget Emoji (barra 1×, área 2×2 e 2×1): até 8 emojis escolhidos em Configurar (cole ou digite, por exemplo com Win + .); um clique copia o emoji para a área de transferência. A janela do widget só informa a posição; o Core lê o texto da configuração que guarda e só copia o que for mesmo um emoji (pictogramas e suas ligações), nunca texto comum.
- Widget Conversor (barra 2× e 3×, área 2×1): converte comprimento, peso, volume, temperatura e velocidade, sem rede e sem acesso ao sistema. Em Configurar escolhe-se a medida, o par de unidades e o valor inicial; no cartão, o clique percorre 1, 5, 10, 50, 100, 500 e 1000, e o botão direito troca os lados. Moedas ficam para uma etapa própria, porque exigem consultar cotações na internet.
- Widget Coleção de apps (área 2×2 e 2×1): até 4 atalhos de programa ou link do Painel lado a lado, com selo colorido e nome; cada clique executa o atalho pelo mesmo caminho seguro do widget Atalho (a janela só informa o `id` e o Core confere no Painel). A escolha dos atalhos fica em Configurar.
- Widget Arquivos recentes (barra 1× e 2×, área 2×2): lista os últimos arquivos e pastas abertos no Windows, com a hora relativa, e abre o item ao clicar. A janela do widget só recebe nome e hora; ao abrir, o Core revalida o nome e o procura na pasta Recent do Windows. Programas, scripts e atalhos executáveis (`.exe`, `.bat`, `.ps1`, `.lnk`, etc.) não aparecem nem abrem por aqui. A lista só é lida enquanto o widget está visível (a cada 15 s).
- Widget Pastas favoritas (barra 1× e 2×, área 2×2): até 5 pastas do computador, configuradas com nome e caminho completo, abertas no Explorer com um clique. O widget informa só a posição da pasta; o Core lê o caminho da configuração que ele mesmo guarda e só abre pastas locais que existem (unidade `C:\`, sem `..`).
- Widget Atalho (barra de tarefas 1× a 3× e área de trabalho 1×1): roda com um clique um atalho de programa ou link criado no Painel. Você escolhe o atalho em Configurar; o widget guarda só o identificador e o Core executa pelo mesmo caminho seguro dos atalhos do Deck, recusando alternâncias, comandos de energia e macros e com um intervalo mínimo entre cliques.
- Widget Mês na área de trabalho (2×2): calendário do mês atual com o dia de hoje em destaque. Ainda não marca dias de evento, porque o app não tem fonte de agenda; a descrição do catálogo foi ajustada.
- Configuração dos widgets direto na lista da barra (aba Área de Trabalho › Barra de tarefas): Relógio mundial, Contagem regressiva e Post-it ganharam o botão "Configurar" e agora também aparecem na barra, nos tamanhos 1× a 3× (Post-it de 2× a 4×). O Core valida e guarda a configuração de cada item (até 1000 caracteres). Ao clicar, cada um abre um painel: cidades com hora local, dias restantes com a data, ou a nota inteira.
- Widget Bateria (barra de tarefas e área de trabalho): mostra a carga e o estado do notebook (carregando, descarregando, carga baixa) em anel colorido; em computador sem bateria avisa "Sem bateria". O Core passou a enviar `batteryPercent` e `batteryCharging` junto das métricas de desempenho.

### Alterado

- Widgets da barra de tarefas: novo acabamento, no padrão dos mockups aprovados. Blocos de 40 px (32 px no compacto) com valor em cima e rótulo embaixo; anel de progresso para Sistema, Pomodoro e Timer; folha de calendário para a Data; capa e botões anterior/tocar/próxima na mídia (4×); ícone de clima 3D maior; realce ao passar o mouse; e preenchimento/borda do Mosaico iguais aos do mockup. Vale para os quatro formatos e para a prévia da janela principal. As larguras 2×, 3× e 4× ficaram maiores (120, 172 e 260 px) para o texto não ser cortado, como acontecia com a cidade no widget de Clima.

### Corrigido

- O SBOM do Windows agora usa o conteúdo empacotado pelo PyInstaller para identificar as distribuições Python do TokibiAgentHost. As variantes universais do `uv.lock` ficam fora do inventário do instalador.
- O instalador Windows x64 gerado em 19/12 incorpora o .NET `10.0.16` na publicação autocontida do WallpaperHost. A nova análise Grype do SBOM retornou zero correspondências para os runtimes .NET do pacote.
- **Wallpaper vivo piscando:** o host não reinicia mais a cena quando o renderizador só demora a responder (carga alta) nem recarrega a página a cada queda da GPU. A recuperação agora tenta primeiro reenviar o estado e só recarrega se a página não responder. Pede republicar o host (`publish-wallpaper-host.ps1`).

- Barra de tarefas: os enfeites de Natal e a Succubus, que ficam acima da barra, bloqueavam o clique em tudo o que estava atrás deles (por exemplo o campo de resposta de outro app). Agora, com o cursor sobre a guirlanda ou a pet, o recorte da janela deixou de ser uma faixa retangular: os enfeites de Natal (árvore, Papai Noel e fio de luzes) entram no recorte só pelos pixels desenhados, com o fundo totalmente transparente e clicável, e o clique passa a atravessar o espaço vazio entre as luzes. Sobre o próprio desenho (e sobre a Succubus) o recorte ganha um furo mínimo (4 × 4 px) na ponta do cursor, e o clique chega ao app de trás; os widgets, a cápsula do Notch e o painel aberto continuam clicáveis. A janela da barra lê o cursor a cada 40 ms só enquanto há enfeite ou pet visível. O limite de retângulos aceitos em `taskbar_layout` subiu de 64 para 2048 (o contorno do fio de luzes usa algumas centenas). É preciso recompilar o app.
- Barra de tarefas: os widgets de exemplo fixos (Música, Foco, Relógio) saíram de `index.html` e de `taskbar-window.ts`; a barra e as prévias agora desenham a mesma lista. Quando o espaço é curto, os widgets não somem mais todos de uma vez: o que não couber vira o bloco "+N".
- O atalho + da barra e o Painel › "Widgets da barra" levam à Galeria da aba Área de Trabalho; o Painel antigo virou só um atalho.

### Adicionado

- Área de Trabalho (antiga aba "Barra de Tarefas"): a aba foi renomeada porque os widgets passam a ter lugar na barra e, nas próximas etapas, na área de trabalho. Ganhou três sub-abas: **Barra de tarefas** (acabamento, formato, altura, a nova lista "Widgets na barra" e as Preferências do Windows), **Widgets na área** (editor do layout da área de trabalho, descrito abaixo) e **Galeria** (42 widgets do catálogo aprovado, com busca, categorias e botão "Adicionar à barra"; os que ainda não têm dados reais aparecem como "Em breve"). Os ids internos (`tab-taskbar`, `data-view="taskbar"`) não mudaram.
- Widgets reais na barra de tarefas, escolhidos na lista "Widgets na barra" (ordem, largura 1×–4×, ligar/desligar, remover, "Restaurar padrão"): Tocando agora, Data, Clima agora, Sistema (CPU/GPU/RAM), Rede, Relógio, Pomodoro, Timer, Cronômetro, Progresso do tempo e Beber água. Cada um herda a pele dos quatro formatos (Enseada, Obsidiana, Prisma, Mosaico) e das barras laterais. O que não cabe vai para um bloco "+N" que abre a lista; Tocando agora, Clima agora e Sistema abrem um painel acima do widget. Código novo em `frontend/src/desktop-widgets/` (`catalog.ts`, `model.ts`, `bar-feeds.ts`, `bar-widgets.ts`, `area-module.ts`) e estilos em `styles/bar-widgets.css` e `styles/area-widgets.css`. As fontes de dados (métricas, clima, mídia) só ligam enquanto algum widget que as usa estiver ligado.
- Área de Trabalho › Widgets na área (editor, fase 2a): cada monitor tem a sua grade de células de 116 px (14 px de espaço, margem de 24 px e uma faixa de 56 px de baixo reservada à barra de tarefas) e a aba mostra o monitor em miniatura. Dá para arrastar os cartões com encaixe na grade e bloqueio de colisão (vermelho quando o lugar está ocupado), mover com as setas, remover com Delete, trocar o tamanho (os tamanhos vêm do catálogo: 1×1, 2×1, 2×2, 4×1 etc.) e escolher a aparência dos cartões do monitor (Vidro, Escuro, Claro, Colorido). Se o monitor tiver resolução menor que a do layout salvo, o aviso "Trazer de volta" reposiciona os cartões que ficaram fora da grade. A Galeria ganhou o botão "Adicionar à área", que coloca o widget no primeiro lugar livre do monitor escolhido (Tocando agora, Data, Clima agora, Sistema, Rede, Relógio, Pomodoro, Timer, Cronômetro, Progresso e Beber água; os outros aparecem como "Em breve"). Os cartões usam o mesmo desenho e as mesmas fontes de dados dos widgets da barra. Código novo: `desktop-widgets/area-model.ts` (grade, validação, lugar livre), `area-cards.ts` (cartões), `area-editor.ts` (editor) e `styles/area-cards.css`.
- Widgets na área de trabalho de verdade (fase 2b): o botão "Mostrar na área de trabalho" abre, em cada monitor que tem widgets, uma janela transparente, sem foco e fora do Alt+Tab, que cobre o monitor e só recebe cliques sobre os cartões (o resto deixa o clique passar até os ícones e janelas de trás). Ela fica logo acima da janela dos ícones da área de trabalho e abaixo de qualquer aplicativo; uma verificação a cada 3 s (que só existe enquanto há janela aberta) a recoloca se o Explorer passar os ícones à frente. Tocando agora, Clima agora, Sistema e Rede leem os mesmos dados da barra; Pomodoro, Timer e Cronômetro respondem ao clique. As janelas fecham ao desligar o botão, esvaziar o monitor, desconectar o monitor ou fechar o app. Código novo: `desktop-widgets/area-cards.ts` (já usado pelo editor), `area-window.ts`, `styles/area-window.css` e, no Core, `src-tauri/src/desktop_area.rs`.
- Novos widgets (fase 3, primeiro lote, sem dados novos): **Previsão** (4×1, só na área: até cinco dias com desenho do clima e máxima/mínima), **Condições** (2×2, só na área: vento, umidade, chance de chuva, nascer e pôr do sol; a sensação térmica e o UV do catálogo original ficam de fora porque a previsão do app não traz esses dados) e **Relógio analógico** (2×2 na área e 1× na barra, horário local; o fuso do catálogo original fica para quando houver configuração por widget). Previsão e Condições usam a cidade escolhida no Notch e as mesmas fontes de clima da barra. Para isso os cartões ganharam conteúdo próprio (`AreaBody` em `bar-widgets.ts`, `.dw-body` em `area-cards.ts`). No Core, `desktop_area.rs` passou a aceitar `analog`, `wfore` e `wcond` (14 widgets prontos) e a tratar Previsão e Condições como widgets que leem dados.
- Novos widgets (fase 3, segundo lote, na barra e na área): **Limites do Claude** (barras das janelas de 5 horas e semanal com a previsão de renovação; na barra mostra `5h 42% · Sem 18%`), **Armazenamento** (uma barra por disco, com tamanho usado e total), **Pull requests** (seus PRs abertos com o estado dos checks) e **Esperando você** (revisões pedidas a você). Quando a fonte não está pronta (desligada nos Gadgets, sem login no Claude Code ou no `gh`, sem resposta), o cartão diz o motivo em vez de ficar vazio. A descrição de Limites do Claude deixou de prometer "tokens do dia", que o app não calcula. Novos ícones `disk`, `pr` e `gauge` em `taskbar-icons.svg`.
- Core (Rust, **não compilado**): novo comando somente leitura `top_notch_widget_glance`, no molde de `top_notch_widget_metrics` (mesma checagem de superfície de dados, liberado pela permissão `allow-taskbar-notch-data`). Ele devolve só as cotas do Claude, os PRs do GitHub (no máximo 4 por lista, título de até 72 caracteres) e os discos (no máximo 8), lidos do cache do Hub; não abre o snapshot completo nem expõe configuração, sessões, caminhos ou tokens. Os ids `claude`, `prs`, `waiting` e `disks` passaram a contar como widgets que leem dados em `taskbar.rs` e `desktop_area.rs` (18 widgets prontos na área).
- Configuração por widget na área de trabalho: cada cartão pode guardar uma configuração própria (`config`, JSON curto), editada no painel de ajustes do editor ao selecionar o cartão (a janela da área não recebe teclado). Primeiros widgets que a usam, só na área por enquanto: **Relógio mundial** (até 4 cidades de uma lista de 36, com hora e "hoje/amanhã/ontem"), **Contagem regressiva** (nome e data, em dias) e **Post-it** (texto de até 200 caracteres e 4 cores). A configuração é normalizada ao ler e ao gravar (`widget-config.ts`, `sanitizeConfig`).
- Core (Rust, **não compilado**): `desktop_area.rs` ganhou o campo opcional `config` em cada cartão, aceito só em `world`, `count` e `note`, com no máximo 600 caracteres e sem caracteres de controle (configuração recusada some, o cartão continua); `READY_IDS` passou a 21 widgets. Teste novo `card_config_is_kept_only_for_configurable_widgets_within_limits`.
- Core (Rust, **não compilado**): comandos `desktop_area_monitors` e `desktop_area_set` (janela principal) e `desktop_area_settings` e `desktop_area_layout` (janelas de widgets), com validação no Core (no máximo 40 cartões por monitor e 8 monitores, `uid` único de 1 a 24 caracteres `a-z0-9`, só os 11 widgets prontos, medidas de 1 a 6 células, sem sobreposição; o que for inválido é descartado). Permissões novas `allow-desktop-area-controls` e `allow-desktop-area-surface` e capacidade `desktop-area-window` (rótulos `tokibi-area-*`, que também leem mídia, clima e métricas pelos comandos já existentes: `top_notch.rs` e `media_smtc.rs` passaram a reconhecer essas janelas). Os layouts são identificados pelo nome do monitor no Windows (o mesmo id do papel de parede) e medidos em pixels CSS, para respeitar a escala do Windows (150 %, por exemplo). É preciso recompilar o app.
- Preferências: `area` (`visible` e um layout por monitor, com no máximo 40 widgets por monitor e 8 monitores; layout inválido, repetido ou sobreposto é descartado ao ler).
- Preferências: `taskbarWidgets` (lista validada com no máximo 24 itens). Quem já tinha as chaves antigas é migrado sem perder o que estava ligado: Música virou "Tocando agora", Foco virou "Pomodoro" e Relógio continua Relógio; usuários novos recebem a lista padrão.
- Core (Rust): `BarWidget` e o campo opcional `taskbar_widgets` em `Settings` (`taskbar.rs`), validados em `taskbar_set` (id de 1 a 16 caracteres `a-z0-9`, tamanho 1 a 4, sem repetição, no máximo 24). Os comandos de mídia, clima e métricas agora também aceitam a barra quando um widget ligado precisa deles (`data_surface_enabled`), mesmo com o Notch inferior desligado; a onda de áudio continua só no Notch. Sem comandos novos.
- Barra de tarefas: novo formato **Mosaico** (nome provisório), selecionável na página "Barra de Tarefas". Molduras flutuantes arredondadas (como a Enseada: ícones e widgets numa moldura, bandeja em outra), em vidro fosco claro (creme, azulado ou bege conforme o acabamento), com um bloco branco arredondado atrás de cada ícone do Explorer, deixando o indicador de janela aberta abaixo do bloco; os widgets (música, foco, relógio, cápsula Notch) e os botões + e × também viram blocos. A moldura da bandeja do Windows é escura para os ícones claros continuarem legíveis. O Core agora envia o retângulo de cada botão (`buttons`) na geometria da barra e aceita o formato `mosaico` com o mesmo encaixe do Notch da Enseada/Obsidiana. Os blocos de clima e calendário da referência ficam para a fase dos gadgets. Os blocos ficam centrados na linha dos ícones (a moldura do Mosaico perdeu os 4px extras acima da barra) e o bloco sob o mouse fica azul com contorno, para ícones brancos (ChatGPT) não sumirem sobre o bloco branco; o app lê a posição do cursor a cada 90 ms só nesse formato. Permissões novas na janela da barra: `core:window:allow-cursor-position`, `allow-outer-position` e `allow-scale-factor`. Nova preferência "Tom dos blocos" (aparece na página Barra de Tarefas só com o Mosaico): Branco, Cinza claro, Cinza azulado (padrão) e Grafite, salva nas preferências e enviada ao Core (`taskbar_tile_tone`, opcional para preferências antigas). É preciso recompilar o app.

### Corrigido

- Barra Obsidiana: o botão × (restaurar a barra do Windows) e o + apareciam por cima do gadget de mídia, porque os atalhos escolhiam justamente o vão central onde a cápsula do Notch fica. Em `taskbar-window.ts`, esse vão agora é ignorado ao procurar o espaço dos atalhos, que ficam à direita do último ícone da barra, como nos outros formatos.

### Removido

- Ambientes escondidos: além de Enseada do Sonho, Vila da Virada e Natal em São Paulo, o projeto ainda carregava Santuário, Claustro, Cidade, Scriptorium, Floresta e Porto, que não apareciam na tela. Saíram das listas do `wallpaper.rs` e do host C# (`JsonLineProtocol.cs`, `WallpaperWindow.cs`, `TokibiWallpaperHost.csproj`, `wallpaper.html`), do `index.html`, dos estilos (`frame.css`, `desktop-preview.css`, `panels.css`) e das animações (`scene-motion.js`, `reactive-terrain.js`). Também foram apagadas as imagens `sanctuary*` e `cloister*` (pasta `scenes` e texturas de pedra). Quem tivesse um desses ids salvo volta para a Enseada do Sonho.

### Página Pet com um pet só

- A "Patrulha na barra de tarefas" passou para dentro do cartão da Succubus e é o único pet da página; o retrato 128x128 só aparece no ovo e nas cenas de nascer e evoluir. As Evoluções continuam logo abaixo e trocam a forma da patrulha, do Painel e da barra de tarefas.
- Os botões antigos de animação das ferramentas de teste saíram; a galeria ganhou Atacar (chicote), Especial (voo e chicote), Dano, Desmaiar e Em chamas.

### Página Pet: patrulha na barra de tarefas e galeria de animações

- **Patrulha na barra de tarefas:** palco largo (do preview aprovado) em que a Succubus, na forma atual do pet, anda, corre, pula, voa, chuta o ícone da barra e faz as cenas da folha, com o Imp mascote seguindo. Controles: tamanho (1×, 2×, 3×), velocidade, Imp, cenas opcionais, "Patrulha automática" e "Nova patrulha". As escolhas ficam salvas.
- **Galeria de animações:** todas as animações da folha (25) em cartões que tocam ao vivo, agrupadas em Base, Mover, Poses, Ar, Chão, Ação e Cenas e transformações. Clicar em um cartão toca aquela animação no palco; clicar de novo volta à patrulha. Na forma humana, as animações que ela não tem ficam apagadas.
- Só aparece depois que o ovo nasce. Com movimento reduzido ligado, o palco mostra um quadro parado.
- Novos arquivos: `pets-showcase.ts`, `public/pets/imp-idle.png` e `imp-move.png` (tiras do Imp tiradas do preview).

### Menu do Painel: "Dispositivos" vira submenu com ESP32 Deck e Android

- "Dispositivos" ganhou uma setinha e abre um submenu de verdade logo abaixo dela (ESP32 Deck e Android, um embaixo do outro) ao passar o mouse ou focar a aba; a opção atual fica destacada. O cabeçalho não muda de altura nem desalinha mais.
- Corrigido: a aba "Dispositivos" deixava de ficar marcada ao abrir Android, porque o botão mudou de lugar na estrutura do menu.

### Placa atualiza sozinha depois de reiniciar o PC e a capa volta mais rápido

- **Porta guardada:** com a porta em "Auto", o PC só mandava dados quando o botão "Mostrar na placa" era apertado, porque o envio automático (a cada ~1,5 s) só roda com uma porta COM salva. Agora, depois de um "Mostrar na placa" que deu certo por USB, a porta usada é salva e a placa passa a atualizar sozinha, inclusive depois de reiniciar o PC ou de ficar inativo.
- **Capa do "Tocando agora":** nos 3 primeiros envios de uma capa nova o reenvio é a cada 3 s (antes 12 s), para um pacote perdido não deixar a placa sem capa; ao voltar para uma página com mídia, ou depois de uma falha de conexão, a capa é enviada de novo na hora.

### Capa de YouTube e de outros sites aparece mais rápido

- **YouTube (e Shorts, youtu.be, YouTube Music):** a extensão do navegador passa a usar a miniatura pública do vídeo a partir do endereço da aba, sem esperar a página publicar a capa. A capa que a página publica continua sendo a primeira escolha.
- **Demora:** quando uma aba toca sem capa, a extensão relê 4 vezes a cada 1,5 s antes de voltar ao ciclo de 8 s; o app relê a miniatura do Windows 6 vezes por segundo antes de voltar a cada 5 s.
- Para valer, recarregue a extensão no navegador (página de extensões, botão de recarregar; versão 0.2.1) e reabra o app.

### Arrastar a tela da placa troca de página; capa do álbum mais robusta

- **Placa:** arrastar o dedo de lado na tela da placa troca de página (para a esquerda, a seguinte; para a direita, a anterior; da última volta à primeira). O gesto não aperta o botão que estava sob o dedo e não atrapalha as barras de volume e de controle. O PC passa a página e o Painel acompanha, mostrando a mesma página.
- **Capa do álbum:** o PC passou a ler a capa no tamanho original e ajustá-la sozinho (se isso falhar, ainda tenta o redimensionamento do Windows), e inicia o COM na thread do envio. Se mesmo assim a capa não puder ser convertida, o motivo vai para o log (`gadgets_hub.bridge.esp32_cover`); a placa também imprime `cover_ready`/`cover_rejected` na serial.
- Requer regravar o firmware e reabrir o app. O README do firmware ganhou o comando do perfil do deck (o de medição grava a tela de demonstração).

### Escolha do ícone da página vale no primeiro clique

- Corrigido: no Painel, escolher o ícone de uma página (celular ou placa) às vezes exigia dois cliques. Uma atualização de fundo do motor (telemetria, música, clima) trocava o rascunho por uma cópia idêntica e o primeiro clique editava o objeto antigo, já descartado. Agora, se a configuração não mudou, o rascunho continua o mesmo objeto.
- Para a placa mostrar o ícone ao lado do título, é preciso regravar o firmware (o nome limpo, sem "?", vem do app novo). Depois de mudar nome ou ícone, use Salvar: a placa recebe a página salva.

### Nome e ícone das páginas, no celular e na placa

- As páginas da placa ganharam o campo **Ícone** (mesma grade de emojis do celular), ao lado do nome, na aba "Página". As abas, o título da página e a prévia mostram o emoji junto do nome, no celular e na placa.
- Emoji digitado no começo do nome ("🎮 Steam") vira o ícone da página e sai do texto do nome, sem aparecer duas vezes. Nomes antigos com emoji também são separados ao salvar.
- Na placa, o nome deixou de aparecer com "?" no lugar do emoji. O PC manda o nome só com letras que a fonte da placa desenha e o ícone como um código; a placa desenha um ícone parecido ao lado do título (casa, estrela, sino, jogo, música, relógio, chip, robô, globo, sol, lua, chuva e outros). Emoji sem desenho parecido ficam só no app.
- Páginas do celular que viram páginas próprias da placa levam o ícone junto.
- É preciso gerar o app e gravar o firmware de novo.

### Placa recebe os mesmos dados que a tela do app

- Cotas e sessões de IA, GitHub, tarefas e servidores de desenvolvimento, letras, timer de sono e jogo do Steam apareciam no app, mas chegavam vazios na placa. O envio para a placa agora passa pelo mesmo enriquecimento de dados que a tela do app recebe, e o toque nas teclas usa os mesmos dados do cartão desenhado.
- É preciso gerar o app de novo; o firmware não muda.

### Quase todos os widgets do Mapa agora funcionam na placa (75 de 133)

- Entraram **54 tipos novos**. **Teclas de comando** (tocar roda no PC): planos de energia, perfis de áudio, perfis de tela, áreas de trabalho, layouts de janela, apresentação, soundboard, console de apps, modos e timer de sono da música, fontes de mídia, controle remoto de mídia, tarefas, servidores de desenvolvimento, silêncio de pânico, push-to-talk e roteamento de áudio. Usam os mesmos comandos do celular.
- **Barras que se arrastam com o dedo**: mixer de aplicativos, volume por aplicativo e por dispositivo, saídas e entradas de áudio, microfone, brilho do monitor, ducking e posição da música. O ícone à esquerda silencia ou liga a linha.
- **Só leitura**: medidor (CPU, GPU, memória, bateria), bateria, processos, medidor e balanço de áudio, valor enviado (push), notificações, GitHub, regras ao vivo, no ar, letras da música, cotas em anel, sol, lua, progresso do dia/semana/mês/ano, contagem regressiva, nota, rótulo, ritual do dia, relógio, hora por extenso, frase e Companion.
- Nos cartões de teclas pequenos, a tecla ligada (plano de energia ativo, por exemplo) sempre aparece.
- Os outros 58 widgets (OBS, Discord, Home Assistant, agenda, cronômetro, contador, câmera, cotações etc.) dependem de conector externo ou de estado salvo que o app ainda não tem. Continuam só no celular e no notch, e o Catálogo diz isso com clareza.
- O toque só funciona com a placa em conexão persistente (cabo USB, aprovações do Deck ligadas). Energia continua exigindo a permissão marcada no Painel.
- É preciso gerar o app de novo **e gravar o firmware novo na placa**.

### Cartões da placa completos e respondendo ao toque

- Na placa dá para tocar para pausar, trocar de música, silenciar e arrastar o volume do PC; o pomodoro começa, pausa e zera; e os atalhos cadastrados no Painel viram teclas.
- Entraram na placa os widgets **Atalhos**, **Botão**, **Dock de aplicativos**, **Atalhos de teclado**, **Pad de macros** e **Lançador de projetos** (21 tipos ao todo).
- No **Catálogo**, com a prévia em **ESP32-S3**, o cartão aparece como a placa desenha e o botão de adicionar coloca o widget em uma página da placa.
- É preciso gerar o app de novo **e gravar o firmware novo na placa**. O toque funciona pelo cabo USB, com a placa conectada ao app e as aprovações do Deck ligadas.

### Páginas próprias da placa, com os widgets do Mapa e a capa do álbum

- Em **Painel > Placa ESP32** aparecem somente as páginas criadas para a placa (até 12), separadas das do celular: criar, renomear, reordenar, duplicar e apagar. Um layout de placa montado antes vira uma página própria automaticamente.
- A placa recebe 15 widgets do **Mapa de widgets** (entre eles calendário, gráfico, GPU, memória e discos, cotas de IA e sessões), desenhados como cartões com cores, anéis, barras, histórico e acentos.
- A capa do álbum que está tocando passa a ser enviada para a placa.
- Clicar em uma página, com tudo salvo, mostra essa página na placa.
- É preciso gerar o app de novo **e gravar o firmware novo na placa**. Toque nos widgets, troca de página por gesto e recepção por Wi-Fi ainda não foram feitos.

### A tela da placa respeita lugar, tamanho e animações

- A aba **Do PC** do deck desenha cada bloco na posição e no tamanho escolhidos no editor (grade 4×3, até 12 blocos), com o nome da página no topo.
- Ícones animados desenhados pela própria placa (clima com sol, nuvens, chuva, neve e tempestade; relógio; medidores; música; volume e outros) e números grandes que crescem junto com o bloco.
- No editor, puxe o canto do bloco para mudar o tamanho (qualquer largura de 1 a 4 e altura de 1 a 3), ou use os botões **Largura** e **Altura** na aba **Bloco**.
- A prévia **Placa ESP32** passou a usar as mesmas medidas, textos e ícones da placa.
- É preciso gerar o app de novo **e gravar o firmware novo na placa**. Capas, gráficos, toque nos blocos e troca de página por gesto ainda não foram feitos.

### Telas próprias da placa ESP32 (etapa 1)

- No editor de páginas, o botão **Celular | Placa ESP32** abre o layout próprio da placa, em grade 4×3, com blocos que podem ser adicionados, arrastados, redimensionados e copiados do celular.
- As telas da placa só são montadas com ela conectada ao PC; sem conexão, o editor mostra a escolha da porta e o botão **Conectar**.
- **Enviar para a placa** salva e entrega a página. Placas com o firmware antigo continuam mostrando os 6 primeiros blocos em cartões iguais.
- A placa passa a respeitar a métrica escolhida no bloco (GPU, RAM, rede, bateria) e o bloco de relógio mostra a hora.

### Notificações e topo do Painel

- Os avisos de alteração do Painel aparecem como notificação no canto inferior direito e somem sozinhos; erros ficam em vermelho por mais tempo. A linha de status sob o título saiu.
- Topo igual ao desenho escolhido: abas ao lado do título, botão **Configurar**, páginas em botões soltos com **+ Nova página** logo depois.
- Os ícones das páginas não aparecem mais nos botões nem no título do editor.

### Correções na edição de blocos

- O relógio não corta mais a data nem a linha de status em blocos menores: a hora encolhe para caber.
- Os quadrados tracejados dos espaços livres aparecem só durante o arraste (ou em página sem blocos).
- O pet deixou de cobrir a tela em **Editar blocos** e continua visível em **Ver como fica**.
- O nome do bloco fica na borda de baixo, sem cobrir o conteúdo.

### Nova distribuição da tela Painel

- As áreas do Painel (Páginas, Catálogo, Widgets da barra, Pet, Dispositivos) viraram abas ao lado do título, liberando a largura do menu lateral.
- A tela do celular fica grande à esquerda, na proporção real, e um único painel à direita tem as abas **Adicionar**, **Bloco** e **Página**. Clicar num bloco abre a aba **Bloco**.
- O tamanho do bloco passa a ter as opções **Pequeno**, **Médio** e **Grande**; colunas e linhas continuam em **Ajuste fino**. A lista repetida de blocos abaixo da tela saiu.
- **Editar blocos** mostra o conteúdo real de cada bloco (hora, música, medidores), com a mesma aparência do celular. O nome do bloco e o canto de redimensionar aparecem ao passar o mouse ou selecionar; blocos com o mesmo nome são distinguidos na aba **Bloco**.

### Editor de páginas mais simples

- O topo da página tem o nome com rótulo, o ícone escolhido numa lista e os modos **Editar blocos** e **Ver como fica**.
- **Ajustes da página** separa retorno automático, mascote e cantos, com textos diretos, e agrupa as ações em **Organizar** e **Blocos**. Excluir a página e remover todos os blocos pedem um segundo clique.
- As abas perderam os números e avisam quando a página está escondida. Páginas em branco novas usam o ícone 📄.

### Páginas & Retorno do Painel

- As regras com ação **ir para página** passam a trocar de página de verdade, com contagem regressiva no celular; tocar na tela cancela. Elas respeitam tolerância após toque, permanência mínima, descanso e prioridade, e devolvem a página anterior quando o gatilho "enquanto ativo" termina.
- O **retorno à página inicial** (geral e por página) passa a funcionar. Com o padrão de 90 s, uma página parada volta à inicial; use 0 ou "nunca voltar" para manter.
- No celular, segurar o título, o ponto da página atual ou o botão ⊞ trava a página pelo tempo máximo configurado. Requer gerar o app móvel novamente.

### Permissão de energia

- Com **Permitir controles de energia do Windows** desmarcada (padrão), o celular pareado e a API local deixam de trocar o plano de energia e de bloquear o Windows, e recebem um aviso.

### Aparência & Tela do Painel

- As opções de **Configurações → Geral → Aparência & Tela** passam a valer no celular e na prévia: tamanho da fonte, cor de destaque, raio, espaçamentos, sombra e controles de mídia no topo.
- No celular também passam a funcionar o modo noturno (horário e PC offline), o esmaecimento por ociosidade, o anti burn-in, a vibração ligada/desligada e o aviso do timer para dormir.
- No app Android: brilho automático, noturno no escuro, proximidade, botões de volume controlando o som do PC e orientação da tela. Requer gerar o APK novamente.
- Opções já salvas passam a ter efeito, como o modo noturno programado (00:30 às 07:30 por padrão).

### Ajustes

- A engrenagem organiza os controles em **Ambientes**, **Notch**, **Agente Windows-Use** e **Dados e privacidade**. O atalho global de teclado passa a ficar em **Ajustes → Notch**, com acesso direto à aba Notch.

### Rotinas

- A tela **Rotinas** reúne tarefas por dia e o Windows-Use. Dá para adicionar, editar, concluir e remover itens, além de usar o título de uma tarefa para preencher um rascunho do assistente.
- O Top Notch e o Taskbar Notch têm o atalho **Abrir Rotinas no Tokibi** em seus painéis compactos de Rotinas.

### Notch

- Corrigido o carregamento do sprite Material das abas personalizadas no modo de desenvolvimento.
- As abas personalizadas do Top Notch e do Taskbar Notch podem receber um ícone Material. O editor mostra a escolha ao lado do nome, e a navegação usa o mesmo símbolo ao lado da aba.
- **Configurar Notch** usa um único seletor de Top Notch ou Taskbar Notch para **Abas**, **Widgets do Painel** e **Comportamento**. A prévia ocupa uma coluna proporcional aos ajustes, e a mídia compartilhada aparece abaixo dela.
- **Editar abas → Nova aba** cria abas personalizadas no Top Notch e no Taskbar Notch. Cada aba tem uma grade 12×6 para adicionar, mover e redimensionar widgets. As novas abas também podem ser reordenadas, ocultadas ou escolhidas como iniciais.
- Os cartões dos dois Notches organizam título, leitura principal, gráficos e ações conforme o conteúdo. Mídia aproxima capa e faixa, Clima alinha temperatura e ilustração e Rede separa recebimento de envio.
- Os cartões dos dois Notches usam fundo preto e bordas discretas. Ilustrações, gráficos e indicadores mantêm seus destaques de cor.
- **Widgets do Painel** ganhou um catálogo com busca e filtros por grupo. Cada item pode entrar no Top Notch, no Taskbar Notch ou nos dois. Os cartões receberam desenhos de relógio, clima e trajetória solar, capa de mídia com progresso e gráficos de uso do computador.
- **Widgets do Painel** permite montar a aba Widgets separadamente para o Top Notch e o Taskbar Notch. A seleção inicial oferece cartões compactos de relógio, calendário, clima, mídia e métricas do Windows. As páginas 12×6 do Android continuam com seu próprio editor.
- **Editar abas** permite reordenar, ocultar e escolher a aba inicial separadamente no Top Notch e no Taskbar Notch. A configuração antiga da aba inicial é reaproveitada nos dois perfis.

### Painel

- Em **Webhooks**, os valores recebidos aparecem com nome legível e número em destaque, separados dos avisos. Os exemplos de comando ficam recolhidos em **Para quem cria automações**, com quebra de linha no lugar da rolagem horizontal.
- O topo de **Webhooks** passou a se chamar **Integrações e automações**: mostra em palavras se o acesso no computador e pelo Wi-Fi está funcionando, os pedidos recebidos e os botões de teste. Os termos de segurança ficam em **Detalhes técnicos**.
- O pareamento do celular pelo Wi-Fi virou um passo a passo: ligar o acesso, escolher o celular e ler o QR Code. A chave e os comandos ficam em **Opções avançadas**, e o QR Code vencido sai da tela após 2 minutos.
- O status do Painel passou para uma linha abaixo do título e mostra a mensagem inteira. Os botões do cabeçalho ficam alinhados à direita. As confirmações de envio ao ESP32 e de conexão do Android ficaram mais curtas.
- **Pet do Desktop** reúne a prévia, o XP e as evoluções, com os testes numa seção recolhível. Qualquer forma da Succubus pode ser escolhida direto no cartão de evolução. A escolha acompanha a Succubus na barra e preserva o progresso salvo.
- Em **Dispositivos**, o menu lateral alterna entre **ESP32 Deck** e **Android**. O Deck abre direto no Lago, com **Sessões**, **Placa** e **Ajustes da prévia** na mesma navegação. O Android reúne APK, conexão USB e pareamento por QR.
- **Painel** reúne Páginas, Pet, Dispositivos e Widgets da barra. **Configurar Painel** abre Geral, Atalhos, Regras, Webhooks e Avançado dentro do módulo.
- **Páginas**, **Pet** e **Dispositivos** aparecem à esquerda do conteúdo. Em janelas estreitas, a navegação fica acima da área de trabalho.
- **Abrir catálogo** fica no menu do Painel. **Descartar** e **Salvar** ficam no cabeçalho do módulo.
- Em **Painel → Páginas**, o editor 12×6 e o Mapa de 133 widgets compartilham a página ativa, as opções e o rascunho de configuração.
- As prévias **Enquadrado**, **Tela 12×6** e **ESP32-S3** usam a composição do Notch e cartões de fundo sólido com cores por função. O modo **Eventos de exemplo** permite reproduzir e avançar cenários locais.
- O relógio analógico e o medidor em anel ocupam melhor o espaço disponível. Listas da Steam, barras de Progresso do tempo e o aviso do Botão grande se ajustam a cartões menores.

### Barra de tarefas

- **Mostrar pet na barra** fica junto de **Aplicar visual do Tokibi**. Os controles Música, Foco e Relógio ficam em **Painel → Widgets da barra**, acessível pelo botão **+** da barra.
- **Preferências do Windows** mostra posição, ícones e ocultação em um grupo e opções de monitores e agrupamento em outro. O resumo fica ao lado do acabamento em janelas largas e mantém o atalho para os ajustes do Windows.

### Agentes no ESP32 Deck
- **Placa** abre na **Prévia do visor**, com as telas disponíveis junto ao visor e os ajustes visuais em um cartão. **Gerenciar placa** reúne Conexão, Rede, Atualizações e OpenBot. O atalho de conexão abre **Painel → Configurar Painel → Geral → Dispositivos**, onde ficam **Estado compacto** para a ES3C35P e RGB565 para receptores compatíveis.
- O Lago exibe a ficha quando há um agente e mostra os avisos de atenção e conclusão conforme aparecem. A lista vazia tem um único acesso à demonstração.
- **Hooks do Codex:** a aba Codex oferece status, prévia, instalação opt-in e desfazer. A escrita fica limitada a `<agente>/.codex/hooks.json`; hooks de terceiros são preservados, e o Tokibi não altera o `config.toml` nem a confiança global.
- **Atividade recente do OpenBot:** estimativa baseada somente em nomes de pastas e metadados `modified` de `.jsonl` em `~/.claude/projects`, vinculados pelo sufixo do ID do agente. A janela é de 45 s; os limites são 1.024 pastas, 64 arquivos por pasta e 300 ms cooperativos por rodada. O leitor não abre conteúdo nem registra ou persiste nome, caminho ou data; guarda só um booleano. Pedido pendente tem prioridade sobre atividade recente, que tem prioridade sobre parado. Na observação registrada, Codex sem vínculo ficou em “esperando/parado”; isso não é uma regra geral. O indicador é estimativa, não prova de trabalho ou conclusão.
- **Placa:** o firmware existente já interpreta o status `work`; a integração não exigiu firmware novo.
- O boot animado da ES3C35P volta a usar a animação original de 48 quadros. O boot local da Succubus de 80 quadros pode ser selecionado no build com `TOKIBI_BOOT_SUCCUBUS=ON`.

### Correções
- **Hooks do Codex falhavam no Windows (`hook exited with code 1`):** o Codex executa hooks pelo PowerShell, que não roda um caminho entre aspas sem o operador `&`. O gerador agora grava também `commandWindows` nos handlers do Codex (hooks globais e de agentes OpenBot); `command` e os hooks de Claude e Antigravity não mudam. Quem já instalou precisa reinstalar e confiar de novo em `/hooks`.
- **Prévia da placa sem o fundo do lago:** no app compilado, a prévia do ESP32 (aba Placa) aparecia só com a cor lisa de reserva, porque o CSS apontava para `./deck/lago-carmesim-*.png`, que resolvia para `/assets/deck/` (inexistente). O caminho agora é `/deck/…`, a pasta `public` correta; as cenas de dia e noite voltam a carregar.

### Succubus
- O Deck identifica os testes que afetam o progresso salvo da Succubus. **Próxima fase** respeita a última forma do pet e conserva o XP acumulado.
- Sincronização do pet entre app e placa e patrulha na barra de tarefas com efeitos por forma e apoio do Imp.

---

Em cada mudança funcional do app, atualize esta seção na mesma tarefa usando a versão vigente nos manifestos Windows. Ao publicar, converta o cabeçalho para `## [X.Y.Z-beta] - AAAA-MM-DD` com o número e a data reais, e abra a seção da próxima versão em desenvolvimento. Não invente versões ou datas.
