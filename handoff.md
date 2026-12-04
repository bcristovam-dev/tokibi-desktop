# Handoff do Tokibi Desktop

Registre ao final do arquivo uma entrada por entrega, com a data, as mudanças feitas, as validações realizadas e o próximo passo. Assim, as entradas novas dão contexto à mensagem de commit e à retomada do trabalho.

## 2026-12-02 — Instalador Windows x64

### O que mudou

- Adicionei o comando `npm run tauri:package` em `apps/windows` para gerar o instalador NSIS do Tokibi Desktop.
- O pacote inclui o host do wallpaper, o runtime .NET 10 e os arquivos das cenas, incluindo as versões QHD. O instalador baixa o WebView2 quando ele está ausente.
- Separei a publicação Release do fluxo de desenvolvimento. `npm run tauri:dev` continua usando o host Debug.

### O que foi conferido

- O build Release concluiu e gerou `Tokibi Desktop_0.1.0_x64-setup.exe` (92,2 MiB) em `apps/windows/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`.
- O manifesto do instalador inclui o executável do host, o runtime e os arquivos da Enseada do Sonho.

### Validação após a instalação

- O usuário confirmou que o instalador Windows x64 funcionou, que o Tokibi Desktop abriu após a instalação e que o app instalado se comportou como a versão de desenvolvimento.
- O relato cobre a instalação e o comportamento geral no ambiente do usuário. Uma instalação em outro Windows sem as ferramentas de desenvolvimento e a verificação específica da pausa e da retomada continuam sem registro.

## 2026-12-02 — Aba Desempenho

- Os cartões mostram o estado do wallpaper, a resolução física do monitor principal, a arte carregada e a pausa automática. O cartão Wallpaper também permite ativar, pausar e retomar a cena.
- O host informa os dados pelo evento de estado existente quando eles mudam. A pausa manual continua separada da pausa automática.
- A tela foi conferida no Tokibi em desenvolvimento. O cartão mostrou 2560 × 1440, arte QHD, e atualizou o estado nos comandos de pausar e retomar.
- O build da interface e o build Release do host concluíram. O instalador Windows x64 ainda precisa ser atualizado e conferido nesta versão da tela.
- A tentativa de atualizar o instalador nesta sessão não concluiu: o hook PowerShell padrão foi bloqueado pelo `AuthorizationManager` e o Tauri retornou acesso negado ao canonicalizar `../dist` na unidade `H:`. O instalador existente continua sendo a versão anterior.

## 2026-12-02 — Aba Ajustes

- Substituí os cartões planejados por uma tela de ajustes com controle de movimento sincronizado com Ambientes, reposição das posições dos ícones de exemplo e restauração confirmada das opções visuais.
- As preferências visuais continuam salvas localmente; grupos, títulos e posições são preservados ao restaurá-las. A tela também explica o escopo local dos dados e o suporte atual ao monitor principal.
- Conferi a aba no Tokibi em execução. `npm run check` e o build de produção da interface concluíram; o Vite precisou usar `realpathSync` normal por uma limitação do Node 26 com a unidade `H:`.

## 2026-12-02 — Navegação simplificada e tema em Ajustes

### O que mudou

- Removi a aba Desempenho para deixar a navegação principal focada em Ambientes e Ajustes.
- Mudei Configurar tema para Ajustes, mantendo seleção de margens, intensidade, movimento e ações do wallpaper no mesmo lugar.
- Mantive em Ajustes o estado do wallpaper, resolução e arte carregada do monitor, além do estado e da explicação da pausa automática.
- Ambientes agora usa a largura disponível para o catálogo de mundos.

### O que foi conferido

- `npm run check` concluiu sem erros.
- O build de produção da interface Vite concluiu.
- `git diff --check` concluiu sem erros de whitespace.

### Próximo passo

- Conferir a nova composição da aba Ajustes no app instalado e atualizar o instalador quando a próxima versão estiver pronta.

## 2026-12-03 — Navegação em notch e atalho de Ajustes

### O que mudou

- Mantive Ambientes como único item central do notch e removi Ajustes da navegação principal.
- Adicionei um botão de engrenagem na barra superior para abrir Ajustes, com estado ativo enquanto essa página está aberta.
- Simplifiquei o notch: reduzi largura e altura, removi a cápsula interna e deixei o contorno inferior mais discreto.
- Ajustei a navegação para voltar de Ajustes a Ambientes sem remontar a cena.

### O que foi conferido

- `npm run check`, build de produção da interface e `git diff --check` concluíram.
- Na janela do Tokibi em desenvolvimento, a engrenagem abriu Ajustes e o botão Ambientes retornou ao catálogo.

## 2026-12-03 — Menu no padrão Tokibi Dock

### O que mudou

- Troquei o formato de notch por uma faixa horizontal arredondada inspirada na navegação do Tokibi Dock.
- A faixa usa contorno fino, gradiente escuro e item ativo destacado, mantendo Ambientes como único módulo central e Ajustes no ícone de engrenagem.

### O que foi conferido

- `npm run check`, build de produção da interface e `git diff --check` concluíram.
- Conferi a faixa na janela do Tokibi em desenvolvimento; a página Ajustes e o atalho de engrenagem continuam acessíveis.

## 2026-12-03 — Prévia estável e cards de Ajustes

### O que mudou

- Ajustei a altura da área de wallpaper para permanecer limitada quando a moldura é expandida, usando a largura da janela como referência em telas altas.
- Reorganizei os cards de Ajustes em uma grade responsiva: controles principais em colunas equilibradas e cartões informativos alinhados abaixo, com adaptação para janelas menores.

### O que foi conferido

- `npm run check`, build de produção da interface e `git diff --check` concluíram.
- Conferi a versão local no navegador: a cena manteve a composição na moldura expandida e os cards inferiores ficaram alinhados em três colunas.

## 2026-12-03 — Cards compactos e ação do wallpaper na prévia

### O que mudou

- Reuni o estado do wallpaper, o monitor e os dados de pausa em um card único, alinhado em altura ao card de configuração do tema.
- Removi o estiramento dos cards informativos e deixei a grade de Ajustes responsiva, com três colunas em janelas largas, duas em larguras intermediárias e uma em telas estreitas.
- Mudei os controles Ativar/Desativar e Pausar/Retomar para a barra da área de trabalho simulada. O motivo de indisponibilidade continua acessível por descrição e dica do botão; o estado detalhado permanece em Ajustes.

### O que foi conferido

- `npm run check`, build de produção da interface e `git diff --check` concluíram.
- A inspeção visual no navegador local ficou pendente porque a sessão de Computer Use foi interrompida pela tecla Esc.

## 2026-12-03 — Ajustes proporcionais e temas por monitor

- Ajustes tem largura máxima de 1080 px, duas colunas alinhadas e uma coluna em janelas estreitas. Tema, status, restauração e privacidade têm cards próprios. A identificação do app ocupa um rodapé compacto.
- O seletor de monitor fica na barra da prévia. Escolher um ambiente salva a seleção para aquele monitor e atualiza sua sessão quando ativa. Ativar, desativar e pausar atuam sobre o destino selecionado.
- O Core mantém uma sessão do host por monitor ativado. Cada host posiciona a cena no retângulo do monitor, acompanha seus próprios ícones e encerra se ele for desconectado. Os títulos dos grupos também são guardados por monitor.
- TypeScript, build do Vite, compilação do host Windows e `cargo check` concluíram. A verificação com dois monitores físicos fica pendente.

## 2026-12-03 — Ativação simultânea nos monitores

- A barra da prévia exibe **Ativar em todos** quando há mais de um monitor conectado. A ação inicia os wallpapers que faltam em paralelo, usando o tema e os grupos de cada monitor, e informa quais monitores não concluíram a ativação.
- Os hosts carregam suas cenas em paralelo e acessam a camada compartilhada do Explorer um de cada vez durante o posicionamento.
- TypeScript e host Windows compilados. A ativação em duas telas físicas ainda precisa de conferência.

## 2026-12-03 — Controle único do wallpaper

- Um único botão na prévia alterna entre ativar e desativar o wallpaper. Com vários monitores, o botão usa os temas salvos por tela e atua sobre as sessões em paralelo. Se a ativação for parcial por falha, é possível desativar as sessões que iniciaram e tentar novamente.

## 2026-12-03 — Barra da prévia simplificada

- A área simulada mostra o botão de wallpaper e um menu de opções. O menu reúne escolha de monitor, pausa do wallpaper, grupos do desktop, cena limpa e pausa da prévia.
- A escolha de monitor aparece quando há mais de uma tela. O menu fecha com Esc ou clique fora.
- `npm run check` e o build da interface concluíram.

## 2026-12-03 — Cena limpa ao abrir e seletor de monitor visível

- O app abre com os ícones simulados ocultos. O botão **Ver área de trabalho** mostra a simulação e muda para **Ver cena limpa**. Alternar a visualização mantém a altura da prévia.
- Na barra da prévia, o seletor de monitor fica à esquerda quando há mais de uma tela. À direita ficam a ação do wallpaper, o botão de visualização e o menu de opções.
- `npm run check`, build da interface e `git diff --check` concluíram.

## 2026-12-03 — Enseada do Sonho como único ambiente

- Ambientes apresenta somente a Enseada do Sonho, com o card ajustado para o catálogo de um item.
- Preferências antigas de tema passam a selecionar a Enseada. Intensidade, movimento e margem salva da Enseada continuam disponíveis.
- `npm run check`, build da interface e `git diff --check` concluíram.

## 2026-12-03 — Refinamento do card da Enseada

- Substituí o ícone genérico de Ambientes por um sol sobre ondas. A arte ocupa toda a largura do card, com título maior e rodapé mais limpo. A borda dourada indica a seleção.

## 2026-12-03 — Marca na moldura

- O cabeçalho e a seção Sobre usam o mesmo monograma dourado. Na moldura, Tokibi ganhou destaque e Desktop passou para uma linha menor. A indicação de prévia aparece na versão aberta pelo navegador.

## 2026-12-03 — Rastro da canoa na Enseada

- A água junto à popa agora tem duas faixas assimétricas que se abrem e perdem opacidade ao se afastar. Marcas pequenas acompanham a ondulação do casco.
- TypeScript, build do Vite e host Debug concluíram. Os dois módulos do efeito foram conferidos na saída `WallpaperSite` do host. A aparência no desktop ainda precisa de conferência visual.

## 2026-12-03 — Ondulações laterais da canoa

- Retirei as faixas atrás da popa. Duas ondulações curtas acompanham as laterais do casco e se dissipam quando se afastam.
- TypeScript, Vite e host Debug compilados. Os módulos atualizados estão na saída do host de desenvolvimento.

## 2026-12-03 — Preferências visuais por monitor

- Cada monitor tem um perfil local com ambiente, intensidade, margem por tema e movimento reduzido. Os valores antigos servem de ponto de partida para monitores que ainda não têm perfil próprio.
- O seletor da prévia carrega os controles do monitor escolhido. Alterar ou restaurar os ajustes atualiza esse perfil, e a ativação simultânea envia as preferências de cada tela ao host correspondente.
- Ajustes identifica o monitor selecionado. A opção de movimento reduzido do sistema continua valendo para todas as telas.

## 2026-12-03 — Estudo da barra de tarefas Tokibi

- A prévia HTML reúne barra flutuante ou contínua, bandeja com ícones fixáveis e painel de widgets sobre a Enseada, com o companion Marfim Solar do Tokibi Dock.
- O estudo é isolado do app e do Windows. A abertura por `file://` foi bloqueada no navegador integrado, então a conferência visual e das interações ficou pendente.

## 2026-12-03 — Dock e Desktop em desenvolvimento e painéis da barra

- Documentei o Dock na porta 1420 e o Desktop na 1430. O script `dev` do Desktop usa a porta do arquivo de configuração do Vite. Confirmei HTTP 200 nos dois servidores simultaneamente, com o Desktop que já estava aberto e um servidor temporário do Dock.
- A prévia agora inclui mídia, controles rápidos, notificações em estado vazio e calendário navegável. O relógio abre o calendário e compartilha a sessão de foco com Widgets. A sintaxe foi conferida sem operar o Explorer.

## 2026-12-03 — Top Notch na prévia da barra

- A cápsula no topo expande um player com faixa, progresso e volume. O player compartilha os controles de mídia com a Central rápida da prévia.
- O Top Notch pode ser ocultado em Personalizar a barra. A sintaxe do JavaScript e os IDs dos painéis foram conferidos. A aparência ainda não foi conferida no navegador integrado.

## 2026-12-03 — Composição do ambiente a partir da referência em vídeo

- A referência `notchspace-hero-v6-2560.mp4` foi analisada em seis quadros. A prévia da Enseada recebeu um modo que ocupa a janela, um resumo acima da barra e as vistas Música, Foco e Companion no Top Notch.
- Os atalhos do resumo abrem o mesmo player e temporizador da prévia. O companion usa a animação de repouso do sprite local e respeita movimento reduzido.

## 2026-12-03 — Widgets integrados e reação dos ícones ao ponteiro

- Música, Foco e Relógio agora são widgets dentro do mesmo dock dos aplicativos. O botão **+** escolhe os visíveis e salva as escolhas na prévia.
- A escala e a elevação dos ícones acompanham a distância do ponteiro, preservam a área clicável e respeitam movimento reduzido. Em janelas estreitas, os itens se reorganizam dentro da barra.
- Conferi a prévia no navegador integrado, inclusive a animação visual e a adição de Relógio à barra com persistência após recarregar.

## 2026-12-03 — Ícones centralizados ao passar o mouse

- O ícone em destaque cresce 16% a partir do centro. Os botões vizinhos recebem um reflexo discreto e mantêm suas áreas clicáveis. A configuração de movimento reduzido usa um destaque estático.
- Medi o ícone do Navegador no navegador integrado durante o hover. A largura do ícone passou de 22 para 25,52 px e o centro coincidiu com o do botão nos dois eixos. Conferi também a remoção do brilho vizinho ao sair da barra.

## 2026-12-03 — Galeria de estilos da barra

- A prévia passou a comparar Enseada, Obsidiana e Prisma sobre o mesmo wallpaper. Obsidiana alinha os aplicativos à esquerda em uma faixa contínua. Prisma dá superfícies individuais aos aplicativos, widgets e bandeja.
- Trocar o estilo aplica sua paleta padrão e mantém a seleção dos widgets. Os controles da prévia continuam permitindo escolher paleta, altura, Companion e Top Notch.
- Conferi os três estilos em larguras de 390 e 1280 px. Em Prisma, conferi o hover centralizado e a abertura de Foco e da bandeja. Os três estilos estão disponíveis para avaliação no HTML.

## 2026-12-03 — Temas independentes do formato da barra

- A prévia ganhou oito acabamentos combináveis com Enseada, Obsidiana e Prisma. O tema define material, borda, contraste dos atalhos, superfície dos widgets e indicador ativo. Prateleira acrescenta uma base em perspectiva e Suspenso preserva apenas as superfícies dos controles que precisam de fundo.
- A galeria de temas substituiu o seletor de paleta. Trocar estilo preserva o tema e os widgets. Trocar tema preserva o formato.
- Conferi os oito temas em Enseada a 1280 px, a combinação de Papel com os três estilos e a Prateleira nos três formatos a 390 px. Também abri Foco e a bandeja em Prisma com Neon.

## 2026-12-03 — Cantos e acabamentos da barra

- A superfície dos temas passou para uma camada atrás dos controles. Os módulos têm cantos menores, os botões reservam espaço fixo para os ícones e o indicador ativo fica abaixo do desenho. O brilho do Neon, a textura do Titânio e o perfil da Prateleira receberam acabamento próprio.
- Conferi no navegador os ícones das extremidades em Enseada com Neon e Prisma com Titânio. A ampliação preservou o centro dos botões. Também conferi a altura Compacta a 1280 px em Prisma com Neon e Obsidiana com Prateleira.

## 2026-12-03 — Coleção de temas do Tokibi

- A galeria anterior deu lugar a oito acabamentos. Dark usa carvão e marfim. Glass usa cristal fosco. Latão, Abissal, Vitral, Linho, Cerâmica e Eclipse exploram materiais e cores do Tokibi sem importar código ou assets de outros docks.
- Natal inaugura os temas sazonais com verde pinho, widgets em vinho e uma estrela em CSS que pulsa suavemente quando o sistema permite animações.
- Conferi os nove temas, a preservação dos widgets, Dark e Glass em Prisma e o detalhe de Natal em Enseada e Prisma. O catálogo permanece restrito à prévia HTML.

## 2026-12-03 — Prévia da barra simplificada

- A tela principal tem um seletor compacto de Dark, Glass e Natal acima da cena. Formato, altura e módulos ficam em Ajustes da prévia, recolhidos na abertura. O Companion da barra começa oculto.
- Os ícones passaram para tons neutros e os widgets mostram apenas o título da faixa, o temporizador ou o relógio. Natal usa uma superfície escura, borda suave e uma estrela estática.
- Conferi no navegador os três temas, Prisma na altura Compacta, a alternância do Companion, o painel de Foco e a expansão da cena.

## 2026-12-03 — Acabamento Glass

- Glass combina vidro escuro translúcido, um filete frio, ícones em bases acetinadas e widgets mais opacos. O destaque azul suave fica abaixo do aplicativo selecionado.
- Conferi no navegador o hover centralizado nas alturas Confortável e Compacta, com folga dentro da base do ícone. Também conferi a troca para Dark e a abertura de Música em Glass.

## 2026-12-03 — Enfeites de Natal do Tokibi Dock

- O exportador da prévia usa as rotinas de pinheiros, presentes e azevinho de `tools/build_christmas_scene_preview.py` do Tokibi Dock para gerar dois PNGs transparentes.
- A prévia posiciona os enfeites e um filete de neve acima da barra no tema Natal. Conferi no navegador a composição e a abertura do widget Foco.

## 2026-12-03 — Panorama animado de Natal na barra

- Substituí os pequenos enfeites isolados pelo panorama completo da Vila Nevada produzido por `tokibi-dock-ai/tools/build_christmas_scene_preview.py`, incluindo aurora, neve, casas, luzes, personagens e o companion Tokibi.
- O exportador local salva a animação em GIF (64 quadros, 75 ms; 1,6 MiB) e uma versão estática em PNG (32 KiB) para movimento reduzido. O panorama só é exibido ao selecionar Natal; Dark e Glass preservam sua composição.
- Conferi visualmente no navegador: a animação troca de quadro, a alternância para Dark e Glass retira a faixa sazonal e Natal pode ser selecionado de novo. Deixei o preview aberto em Natal para avaliação.
- O artefato segue sendo um estudo HTML; integrar esse tema à barra nativa do Windows fica para depois da aprovação visual.

## 2026-12-03 — Enfeites de Natal nas molduras

- Removi o panorama/GIF de fundo do tema Natal e mantive a paleta azul-marinho da barra.
- A prévia usa uma guirlanda estreita com luzes e azevinho sobre a borda superior da cápsula de apps e da bandeja. No formato contínuo a decoração acompanha a moldura única; no modular, acompanha os cartões de apps e bandeja.
- Os três PNGs transparentes somam cerca de 2 KiB e reutilizam o desenho de azevinho, sino e luzes do gerador de Natal do Tokibi Dock. A decoração fica acima do contorno, fora da área dos ícones.
- Conferi a presença dos enfeites no tema Natal e a ausência deles nos temas Dark e Glass. O wallpaper da Enseada segue intacto.

## 2026-12-03 — Detalhes natalinos na barra e bandeja

- A guirlanda recebeu lâmpadas coloridas maiores e um brilho lento, respeitando `prefers-reduced-motion`.
- Acrescentei uma mini árvore nevada decorada com presentes e um Papai Noel pixelado nas extremidades superiores da barra. A bandeja mantém o azevinho e a guirlanda.
- As cinco imagens transparentes totalizam cerca de 4,7 KiB. O wallpaper da Enseada permanece a arte de fundo; os elementos natalinos ficam vinculados às molduras.
- Corrigi a composição do formato contínuo, que não gerava o pseudo-elemento decorativo; nele, árvore, Papai Noel e luzes acompanham a moldura única.
- Conferi a prévia nos formatos Enseada, Obsidiana e Prisma. A composição mantém os controles livres e a arte da Enseada intacta.

## 2026-12-03 — Refinamento dos enfeites de Natal

- Redesenhei o cordão de lâmpadas com fio arqueado, ramos espaçados e neve sobre o contorno. Uma camada transparente anima só os halos, com ritmos defasados entre a barra e a bandeja e suporte a movimento reduzido.
- Realcei as bolas da árvore, apoiei o Papai Noel na moldura e acrescentei presentes à bandeja. Os seis PNGs somam cerca de 4,4 KiB.
- Conferi no navegador os três formatos e a abertura da bandeja. A prévia voltou para Natal no formato Enseada.

## 2026-12-03 — Prévia do menu principal para Barra de Tarefas

- Criei uma prévia HTML navegável com **Ambientes** e **Barra de Tarefas** no mesmo menu principal, mantendo Ajustes como atalho no topo.
- A tela da nova opção permite experimentar acabamentos Escura, Glass e Natal, além dos widgets Música, Foco e Relógio. A cena da Enseada permanece fixa no topo durante a navegação.
- Registrei o artefato no índice `previews/README.md`. A proposta é local e não modifica a barra do Windows nem integra a nova opção ao aplicativo.
- A inspeção visual no navegador ficou pendente: a política do navegador bloqueou a URL local `file://`. Não usei outra rota para contornar o bloqueio.
- Próximo passo: abrir a prévia localmente, conferir a troca de abas, os controles visuais e a largura estreita; ajustar conforme o retorno.

## 2026-12-03 — Galeria visual de estilos da barra

- Troquei as amostras estreitas por cartões comparativos maiores, com mini barras sobre a arte da Enseada e identidade distinta para Escura, Glass e Natal.
- Movi os widgets para uma seção própria com cartões de estado ligado/desligado, removendo o painel lateral vazio. A seleção atual aparece no cabeçalho e continua refletida na barra demonstrativa.
- Atualizei o índice da prévia. A inspeção visual no navegador continua pendente pelo bloqueio de abertura local registrado acima; não usei rota alternativa.
- Próximo passo: abrir localmente e revisar tamanhos desktop e estreito.

## 2026-12-03 — Separação entre barra, widgets e gadgets

- Ampliei a navegação proposta com uma terceira opção, **Widgets e Gadgets**, para configurar o conteúdo fora da página de Barra de Tarefas.
- A página Barra de Tarefas agora cuida apenas do acabamento e direciona a configuração de conteúdo ao novo módulo. As escolhas de Música, Foco, Relógio, Clima e Agenda atualizam a miniatura compartilhada da barra.
- A navegação pela chamada de configuração também transfere o foco para a nova aba, mantendo o fluxo de teclado coerente.
- Atualizei o diagrama e o índice. Clima e Agenda estão identificados como exemplos de estudo, não como funcionalidades integradas.
- A inspeção no navegador segue pendente pelo bloqueio já registrado para o HTML local.
- Próximo passo: revisar a separação e o conteúdo do módulo Widgets e Gadgets na prévia.

## 2026-12-03 — Módulos de Barra de Tarefas e Widgets no app

- Acrescentei **Barra de Tarefas** e **Widgets e Gadgets** à navegação principal do Tokibi Desktop, mantendo **Ajustes** no ícone da moldura e **Ambientes** como entrada inicial.
- A tela de Barra de Tarefas permite escolher entre Escura, Glass e Natal. A tela de Widgets e Gadgets configura Música, Foco, Relógio, Clima e Agenda em grupos separados.
- As escolhas ficam salvas localmente nas preferências do app. As telas informam que ainda não controlam a barra, a bandeja nem o Explorer do Windows; nenhuma integração de taskbar foi alterada.
- A navegação marca a página ativa e aceita as setas do teclado para trocar de módulo. Não executei build nem testes; a apresentação das duas telas precisa ser revisada no app.
- Próximo passo: abrir o Tokibi Desktop e revisar a apresentação das duas telas.

## 2026-12-03 — Formato e altura da barra no app

- Na configuração de **Barra de Tarefas**, acrescentei os formatos Enseada, Obsidiana e Prisma e as alturas Confortável e Compacta, com seleções segmentadas inspiradas nas referências.
- As escolhas são salvas junto ao estilo da barra nas preferências locais do Tokibi. Continuam restritas à interface do app e não alteram a barra real do Windows.
- Revisei o HTML, os estados `aria-pressed`, o carregamento e o salvamento local. Não executei build nem testes.
- Próximo passo: revisar visualmente os controles dentro do Tokibi Desktop.

## 2026-12-03 — Ordem e enquadramento da configuração da barra

- Reordenei a tela de **Barra de Tarefas** para mostrar **Formato e Altura** acima de **Estilo da barra**.
- Ampliei a largura máxima das telas **Barra de Tarefas** e **Widgets e Gadgets** para 1920 px, mantendo o preenchimento responsivo em janelas menores.
- Não executei build nem testes; a revisão visual final continua pendente no app.
- Próximo passo: abrir o Tokibi Desktop e confirmar o enquadramento em janela grande e estreita.

## 2026-12-03 — Divisão da configuração da barra em duas colunas

- Organizei **Formato e Altura** e **Estilo da barra** em dois cards lado a lado na tela de Barra de Tarefas.
- O título e a observação de escopo continuam ocupando a largura toda. Abaixo de 1400 px, os cards voltam a empilhar para manter os controles legíveis.
- Não alterei a barra do Windows e não executei build nem testes.
- Próximo passo: revisar a composição no Tokibi em um monitor grande e em uma janela estreita.

## 2026-12-03 — Aproveitamento do espaço em monitor 2K

- Ampliei a tela de **Barra de Tarefas** para usar toda a largura disponível, removendo o limite visual de 1920 px que deixava margens grandes em monitores 2K.
- Distribuí **Formato** e **Altura** em colunas equilibradas dentro do card, mantendo os seletores nas extremidades para aproveitar melhor o espaço.
- Mantive o empilhamento dos cards abaixo de 1400 px. Não executei build nem testes; a validação visual no monitor 2K continua pendente.

## 2026-12-03 — Alinhamento da tela de barra ao preview aprovado

- Reorganizei a página **Barra de Tarefas** para usar uma galeria de estilos em largura total, com o fundo das três amostras vinculado à arte do ambiente selecionado.
- Atualizei as amostras Escura, Glass e Natal com miniaturas de barra e exibi uma mini barra sobre a cena quando esse módulo está aberto. Ela acompanha o acabamento, formato, altura e os estados de Música e Foco.
- Mantive os controles **Formato e Altura** e acrescentei o atalho visual para **Widgets e Gadgets**, que navega para o módulo correspondente.
- Não executei build nem testes; a revisão visual no Tokibi Desktop ainda está pendente.

## 2026-12-03 — Unificação dos controles da barra

- Removi o card separado de **Formato e Altura** e movi os seletores para uma faixa interna no painel **Escolha o acabamento**.
- Mantive a divisão visual entre **Formato** e **Altura**, com separador sutil abaixo da galeria e alinhamento responsivo.
- As preferências continuam usando os mesmos controles e armazenamento. Não executei build nem testes; a revisão visual no app segue pendente.

## 2026-12-03 — Faixa de aplicativos do Tokibi no Windows

- A opção **Substituir barra do Windows** ocupa a faixa de aplicativos do monitor principal e conserva a bandeja real do Explorer. A lista do Tokibi mostra as janelas abertas e oferece atalhos para o Iniciar, a Visão de Tarefas e as Configurações Rápidas.
- O auxiliar mantém uma cópia da região original da barra. O botão **Restaurar barra do Windows** encerra o canal do auxiliar para acionar a restauração. O `taskbar-host` do Tokibi Dock serviu de referência para localizar a barra e a bandeja.
- A compilação nativa e a checagem TypeScript passaram. Na sessão ativa, a região do Explorer manteve a faixa da bandeja visível e a janela do Tokibi exibiu os aplicativos abertos sem moldura. A recuperação durante um reinício do Explorer segue pendente de validação.

## 2026-12-03 — Visual do Tokibi com os ícones originais do Windows

- Substituí a lista de títulos desenhada pelo Tokibi pela apresentação dos próprios botões do Explorer. O auxiliar mede os controles pela API de acessibilidade do Windows e mantém suas regiões visíveis. A decoração Tokibi deixa esses pontos livres para o clique.
- Os widgets habilitados entram em um vão entre os grupos nativos. O Tokibi prefere espaço à direita dos aplicativos e preserva a posição e a ordem dos botões conforme o Explorer.
- Validei a janela nativa com o tema Glass. Os centros dos oito botões de aplicativos e dos sete controles da bandeja continuaram pertencendo ao Explorer. A compilação Rust e a checagem TypeScript passaram.

## 2026-12-03 — Remoção da faixa visual original do Explorer

- O primeiro recorte atingia somente `Shell_TrayWnd`, mas o Windows mantinha a faixa inteira visível em `DesktopWindowContentBridge`. O usuário apontou corretamente que a aparência do Windows ainda dominava.
- O auxiliar agora recorta também essa ilha XAML, preservando somente o host nativo dos aplicativos e a bandeja. A lista de aplicativos continua sob controle do Explorer, com ícones, ordem, processos, foco e menus originais; o cartão de clima do Windows deixa de ser preservado como parte do fundo.
- As regiões originais das três janelas são copiadas e devolvidas ao fechar o Tokibi. A integração falha fechada quando as classes internas ou geometrias do shell não correspondem ao esperado.
- `cargo check --offline`, `cargo build --offline`, TypeScript e Rustfmt passaram. A validação visual continua pendente: reabra o Tokibi Desktop para carregar o auxiliar nativo e confirme a faixa sem o clima do Windows, os controles originais e a restauração ao desativar.

## 2026-12-03 — Diagnóstico completo e correção visual/Z-order da barra do Tokibi

- Reproduzi e diagnostiquei as falhas visuais na captura do binário em execução: (1) `DWMWA_NCRENDERING_POLICY = DWMNCRP_DISABLED` e a remoção de `WS_CAPTION` antes de `window.show()` eram sobrescritas de forma assíncrona por `WindowState::apply_diff` do `tao`, reintroduzindo barra de título branca e fundo preto no WebView2; (2) `.always_on_top(true)` e furos `RGN_DIFF` faziam `"Barra do Tokibi"` cobrir e escurecer `Shell_TrayWnd` ou deixar o fundo padrão com a linha superior de 1 px; (3) limitar a UIA à largura obsoleta de `ReBarWindow32` cortava os últimos aplicativos; e (4) restringir `DesktopWindowContentBridge` a `app_controls` apagava toda a bandeja do Windows 11.
- Corrigi `taskbar.rs`, `taskbar_shell.rs`, `taskbar-window.ts`, `taskbar-window.css` e `docs/seguranca/barra-de-tarefas.md`: sincronização de estilo `WS_POPUP`/`WS_EX_TOOLWINDOW|WS_EX_NOACTIVATE` e âncora Z logo abaixo de `Shell_TrayWnd` na thread principal após `show()` e em `taskbar_geometry`; medição pela faixa completa excluindo apenas `WidgetsButton`; preservação de `controls` completos em `DesktopWindowContentBridge` com `top_trim = 1` e `ACCENT_ENABLE_TRANSPARENTGRADIENT` na `Shell_TrayWnd`; remoção de furos `RGN_DIFF`; espera no descarte do canal (`Replacement::drop`) e recuperação automática se uma sessão anterior interrompida tiver deixado recorte parcial idêntico em `Shell_TrayWnd` e na ilha XAML.
- Avaliei `H:\.Projetos\windhawk-main` e `H:\.Projetos\windhawk-mods-main` (`windows-11-taskbar-styler.wh.cpp`, `floating-taskbar.wh.cpp` e `taskbar-background-helper.wh.cpp`): os mods de tema injetam C++ no `explorer.exe` via `InitializeXamlDiagnosticsEx`/hooks de símbolos para trocar `BackgroundFill` na árvore XAML, enquanto o companheiro `taskbar-background-helper` usa `WCA_ACCENT_POLICY` externa. Mantive a arquitetura externa sem injeção no Explorer por segurança e compatibilidade sem reinício do shell.
- Validei no desktop real sem reiniciar o Explorer (PID `41228` preservado): `rustfmt --check`, `npm run check`, `npm run build`, `cargo check --offline`, `cargo build --offline`, matriz de 25 pontos com `WindowFromPoint`, alternância de janelas, Menu Iniciar, estouro da bandeja, menu de contexto, Central de Notificações/Relógio, widget de Foco, desativação pelo botão e encerramento abrupto (`Stop-Process -Force`) com restauração completa de `Shell_TrayWnd`, `DesktopWindowContentBridge`, `TrayNotifyWnd` e `WCA_ACCENT_POLICY`.

## 2026-12-04 — Remoção real do fundo XAML nativo via TAP C++ (`Tokibi.TaskbarTap.V3.dll`)

- O usuário apontou com captura real que o recorte Win32 + `WCA_ACCENT_POLICY` ainda mantinha o retângulo escuro `Rectangle#BackgroundFill` da ilha XAML (`DesktopWindowContentBridge`) desenhado por cima da barra do Tokibi atrás dos ícones centrais e da bandeja.
- Implementei `apps/windows/platform/windows/TokibiTaskbarTap/` (`taskbar_tap.cpp`, `TokibiTaskbarTap.def` e `build-taskbar-tap.ps1`, integrados ao `build.rs`, `publish-wallpaper-host.ps1` e `tauri.bundle.conf.json`): um TAP COM/C++WinRT oficial conectado fora de processo via `InitializeXamlDiagnosticsEx` (sem `CreateRemoteThread`, sem patching binário e sem leitura de títulos/rótulos), com validação de sessão/SID do `explorer.exe` e pipe/eventos restritos por SDDL ao SID do usuário atual.
- Dentro do Explorer, `VisualTreeWatcher` localiza `Taskbar.TaskbarFrame` (suportando tanto `CoreDispatcher` quanto `DispatcherQueue` de XAML Islands e assinando fora do mutex para evitar deadlock reentrante), identifica apenas a barra do monitor primário (preservando `Shell_SecondaryTrayWnd` intacta no monitor secundário), recolhe `BackgroundFill` e `BackgroundStroke` (`Visibility::Collapsed`, preservando `HoverFlyoutBackgroundControl`) e restaura via `ClearValue(UIElement::VisibilityProperty())` tanto na desativação normal quanto automaticamente ao quebrar o pipe se o auxiliar encerrar à força.
- Alinhei também a guirlanda de azevinho/presentes na bandeja do tema `Natal` (`taskbar-window.ts` e `taskbar-window.css`) ao preview aprovado.
- Validei ao vivo sobre o wallpaper Enseada sem reiniciar o Explorer (PID `32472`): transparência 100% real nos temas `Glass` e `Natal` (água e rochas visíveis através da barra atrás dos ícones e da bandeja, sem retângulo cinza do Windows), monitor secundário preservado, restauração imediata da barra padrão ao clicar em **Restaurar visual do Windows**, reativação instantânea no segundo ciclo e restauração automática do fundo XAML após `Kill()` abrupto do processo auxiliar.

## 2026-12-03 — Wallpaper Vila da Estrela Polar

- O catálogo **Ambientes** ganhou a Vila da Estrela Polar (`polar-village`). A composição original concentra a feira e a árvore de Natal à direita e reserva a neve à esquerda para os ícones.
- O renderizador compartilhado anima neve, luzes, reflexos e pequenos fogos ao longo de um ciclo de 42 segundos. Os grupos usam a superfície de terreno reativo com textura amostrada da neve da própria cena. O JPEG QHD de 2560 × 1440 é um redimensionamento da pintura de 1672 × 941.
- A seleção passa pelas listas de IDs permitidos do Tauri e do protocolo do host. O WebView2 carrega a pintura e a textura do pacote local e usa os mesmos comandos e permissões dos outros ambientes.
- O build Vite, `cargo check --offline` e o host Release passaram. Conferi no Edge a prévia e o renderizador empacotado com mensagens simuladas de host, inclusive QHD, fogos, pausa, movimento reduzido, terreno, arraste e título do grupo. O executável Debug em uso bloqueou a recompilação nesse caminho. Falta confirmar a ativação e o arraste dos ícones no Explorer com o novo host.

## 2026-12-03 — Vila da Virada

- A Vila foi refeita como um Natal de verão e Réveillon no litoral brasileiro. A nova pintura tem casario colorido, jangadas, calçadão de pedra portuguesa, presépio e árvore de palha iluminada. O mar oferece uma faixa de baixo contraste à esquerda para os ícones.
- A neve deu lugar às marolas na orla e aos reflexos das jangadas e dos lampiões. Os fogos aparecem sobre o mar e os grupos de ícones recebem a textura do calçadão. O ID interno `polar-village` preserva a seleção e as preferências salvas. A nova arte QHD continua sendo um redimensionamento da pintura de 1672 × 941.
- Compilei o frontend e um host Release em saída separada. No Edge, validei o catálogo, persistência da seleção, QHD, marolas, fogos, pausa e movimento reduzido. O renderizador recebeu mensagens simuladas para os grupos, títulos e arraste. A ativação e o arraste no Explorer continuam pendentes de verificação.

## 2026-12-03 — Natal em São Paulo

- O novo ambiente `natal-em-sao-paulo` reúne a árvore do Ibirapuera, a Ponte Estaiada e uma avenida inspirada na Paulista numa composição artística. O lago abre espaço para os ícones no canto inferior esquerdo. A versão QHD é um redimensionamento de 1672 × 941.
- O renderizador compartilhado anima os reflexos, as luzes da árvore e da ponte e os faróis nas vias. O terreno dos grupos usa uma amostra do piso do parque. O catálogo também oferece a Vila da Virada e a Enseada.
- O build do frontend, o host Release e `cargo check --offline` passaram. No Edge, conferi seleção e persistência, troca de tema, QHD, movimento dos efeitos, pausa, movimento reduzido e terreno com título e arraste simulados. A ativação e o arraste de ícones no Explorer ainda precisam de verificação.

## 2026-12-03 — Arte QHD de Natal em São Paulo no ComfyUI

- Usei o PNG original da pintura como referência para preservar o alinhamento dos efeitos. Comparei em tamanho real três recortes da ponte, da árvore e do casario. A pintura final combina 60% da passagem Real-ESRGAN x2 com 40% da passada SDXL, refinada em seis recortes sobrepostos de 1024 × 832 na composição QHD.
- O PNG mestre foi salvo pelo ComfyUI em `output/tokibi-desktop/natal-em-sao-paulo-qhd-final_00001_.png` (execução `9762a30d-d3d3-4242-a508-a53c26355e04`). Os IDs de histórico para o SDXL e o Real-ESRGAN são `ed3e5e69-fde3-4909-a3dc-00a949116411` e `487aa03c-92e8-4a44-9959-734611ed2825`.
- Os três JPEGs foram exportados do mesmo mestre: 1920 × 1080, 2560 × 1440 (qualidade JPEG 95) e 480 × 270. O ID do tema e as âncoras das animações são os mesmos da composição aprovada.
- Recompilei o frontend e o host Release, conferi os hashes das novas imagens empacotadas e validei no Edge o carregamento do QHD, a luz alinhada à estrela, a pausa e o movimento reduzido. A sessão do Explorer não foi usada nesse teste.

## 2026-12-03 — Instalador Windows atualizado

- Executei `npm run tauri:package` em `apps/windows`. O NSIS gerou `Tokibi Desktop_0.1.0_x64-setup.exe` (100,17 MiB) em `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`.
- Conferi o executável x64, o manifesto com o host de wallpaper, o runtime, a Vila da Virada e o Natal em São Paulo. Os hashes das artes publicadas correspondem aos arquivos do projeto, incluindo a nova pintura QHD do ComfyUI.
- SHA-256 do instalador `CA650AC17CBF8E6A7376FEEA9766E25ABD132ABAE93EE52B03A9828BD5C52055`. O resultado está sem assinatura Authenticode. A instalação deste pacote ainda precisa ser verificada.

## 2026-12-03 — Camadas animadas de Natal em São Paulo

- O módulo `sao-paulo-motion.js` movimenta os reflexos da pintura em tiras sobre o lago, com transparência junto às margens para conservar a nitidez da arte QHD. A iluminação sobe pela árvore, acende a estrela e percorre os cabos da Ponte Estaiada em um ciclo de 14 segundos. Pares de faróis e lanternas acompanham três vias com trajetórias medidas sobre a pintura.
- O frontend e o host Release passaram no build. No Edge, conferi em QHD a máscara fora d’água, a ordem da animação da estrela e da ponte, o tráfego, a troca para a Vila da Virada, a pausa e o movimento reduzido. Em 96 chamadas de desenho no canvas de 896 × 504, a mediana foi de 0,4 ms e o percentil 95 de 1,4 ms. A medição cobre a chamada JavaScript de desenho no Edge, sem incluir composição pelo WebView2.
- O instalador anterior foi gerado antes destas camadas. A ativação da nova versão no Explorer ainda precisa de verificação.

## 2026-12-03 — Espetáculo de fontes de Natal em São Paulo

- Nove fontes se abrem do centro para as laterais do lago, com arcos dourados, rosados e lilases. Gotas seguem os arcos, reflexos oscilam na água e ondulações se expandem onde os jatos pousam. A sequência acompanha a estrela e os cabos da ponte a cada 28 segundos.
- A prévia de São Paulo ganhou altura na página Ambientes para incluir a árvore e o trecho do lago onde aparecem as fontes. O renderizador preserva o recorte próprio do wallpaper.
- Compilei o frontend e o host Release. No Edge, conferi o enquadramento em 1440 × 900 e 1180 × 720, o QHD, o intervalo entre apresentações, a pausa, a retomada e o movimento reduzido. Gravei uma amostra em 1280 × 720 com o mesmo renderizador das camadas.

## 2026-12-03 — Fonte dançante inspirada no Ibirapuera

- Refiz a coreografia a partir das referências noturnas do parque. O espetáculo de cerca de 13 segundos abre com um jato dourado alto e névoa. Seguem a cortina de água com uma estrela projetada, os jatos laterais vermelhos e o final em azul e branco. A água escurece suavemente atrás da fonte para deixar a luz e os reflexos aparecerem.
- O show usa o mesmo canvas e temporizador dos outros efeitos, reaparece a cada 28 segundos e mantém a área mais à esquerda livre da fonte. A projeção da estrela é uma interpretação artística das projeções nas fotos.
- Compilei o frontend e o host Release e conferi no Edge o QHD, as três fases, a volta do jato dourado no ciclo seguinte, a pausa e o movimento reduzido. A ativação pelo Explorer não fez parte da verificação.

## 2026-12-03 — Natal em São Paulo sem a fonte

- Removi a fonte, a projeção e o escurecimento do espetáculo do renderizador. O lago voltou às ondulações e aos reflexos da própria pintura. A árvore, a ponte, o tráfego e a prévia ampliada continuam na cena.
- Compilei o frontend e o host Release. No Edge, conferi em QHD os instantes onde a fonte aparecia, o movimento das camadas ambientais, a pausa e o movimento reduzido.

## 2026-12-03 — Acabamento da animação de Natal em São Paulo

- Suavizei a junção entre as faixas de água para manter a ondulação contínua e deixar o detalhe da arte QHD aparecer sob os reflexos. O reflexo da árvore recebe uma pulsação ligeiramente atrasada em relação à estrela, e o brilho dos cabos perde intensidade gradualmente.
- Os faróis seguem curvas amostradas por distância. Os rastros acompanham a curvatura das três vias. A árvore e os lampiões reutilizam a textura de halo no mesmo canvas ambiental.
- Compilei o frontend e o host Release. No Edge, conferi a prévia em 1440 × 900 e 1180 × 720, as camadas em QHD, a mudança de tema, pausa, retomada e movimento reduzido. Gravei a animação final em 1280 × 720. O instalador existente antecede este acabamento.
