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

## 2026-12-04 — Enfeites discretos no casario de São Paulo

- Acrescentei um cordão de luzes quentes sobre uma fachada e uma estrela dourada em outro prédio. Os dois detalhes ficam numa camada transparente de cerca de 5 KiB que acompanha o enquadramento da pintura.
- Compilei o frontend e o host Release. Conferi o posicionamento na prévia e no renderizador QHD, a presença dos enfeites com movimento reduzido e a troca para a Vila da Virada.

## 2026-12-04 — Cordões de luz nos grupos de São Paulo

- Substituí as bases de pedra por lâmpadas âmbar no contorno superior de cada grupo e uma sombra difusa sob os nomes. A pintura fica visível através da sombra. Ícones isolados recebem apenas o sombreado.
- Os cordões usam o contorno reativo e acompanham o arraste. Removi a textura de piso de São Paulo dos recursos do host.
- Compilei o frontend e o host Release e conferi a prévia, o renderizador QHD, título, arraste simulado, ícone isolado, movimento reduzido e troca de tema. O arraste físico no Explorer ainda precisa de verificação.

## 2026-12-04 — Memória de composição dos grupos do desktop

- O nome salvo passou a identificar o conjunto confirmado de ícones. Ele acompanha deslocamentos, some quando a composição muda e reaparece ao reunir os mesmos ícones. O armazenamento é global entre monitores. Os nomes da versão por posição aparecem como sugestões quando o usuário confirma um grupo.
- A seleção múltipla continua no Explorer. O host lê o estado de seleção e projeta os ícones juntos, com o mesmo deslocamento, enquanto o usuário arrasta. O nome é associado a partir do layout confirmado da próxima captura.
- A captura usa chaves locais derivadas dos nomes acessíveis. Ícones ambíguos não recebem títulos até poderem ser identificados de forma única. Renomear um ícone pode alterar sua chave.
- O frontend, o host Release e `cargo check --offline` passaram. A captura nativa em modo somente leitura retornou 13 chaves estáveis em duas leituras. No Edge isolado, conferi troca e retorno da composição, persistência após recarregar e mudar de monitor, títulos legados e arraste múltiplo simulado. O arraste físico do desktop ainda precisa de conferência.

## 2026-12-04 — Recuperação do wallpaper vivo

- A checagem do Explorer volta a mostrar uma janela de wallpaper ocultada e tenta religá-la se perder a camada de fundo. Saídas recuperáveis dos subprocessos do WebView2 deixaram de encerrar a cena.
- Depois de uma ativação bem-sucedida, o Core recria o auxiliar em até quatro tentativas para falhas transitórias, reaplica as preferências e a pausa manual, e cancela a recuperação quando o usuário desativa ou encerra o app.
- Passei o build do frontend e do host Release, além de dois testes Rust da política de recuperação. No Explorer, uma janela isolada de teste voltou a aparecer após ser ocultada e retomou a camada após perder o vínculo. Não reproduzi a causa específica do desaparecimento relatado nem substituí a sessão instalada.

## 2026-12-04 — Redesenho da barra ao trocar de aplicativo

- A camada visual reutiliza as molduras existentes e só envia a região clicável quando seus limites ou a escala mudam. O Core e o auxiliar comparam a região atual de cada janela com o recorte calculado antes de pedir um novo desenho ao Windows.
- O build do frontend e `cargo check --offline` passaram. O Edge isolado, com respostas simuladas do Explorer, confirmou que leituras e preferências repetidas deixam a região intacta, enquanto mudanças de posição, grupos e tema ainda atualizam a barra e preservam o temporizador. A reprodução do clique intermitente no Explorer da instalação atual segue pendente.

## 2026-12-04 — Painel de ícones ocultos da bandeja

- O observador XAML deixou de solicitar redesenho para retângulos de painéis do Explorer. Ele acompanha apenas o frame e os fundos da barra, reaproveita os fundos já ocultos e restaura somente os elementos que alterou.
- O módulo nativo passou para V4 porque a DLL V3 permanece em uso pelo Explorer da sessão atual. O pacote passou a incluir apenas a DLL em uso pela versão atual do Tokibi. O clique físico na setinha ainda precisa de verificação com o módulo atualizado.

## 2026-12-04 — Estabilidade ao abrir e fechar a bandeja

- A captura na sessão com V4 confirmou que, ao abrir e fechar o painel oculto, o Explorer expunha por uma leitura um recorte provisório para a setinha. O auxiliar aplicava essa leitura e voltava aos limites anteriores logo depois.
- Em uma janela com as mesmas dimensões, mudanças nos intervalos só chegam aos recortes do Explorer e à interface depois de persistirem por pelo menos 400 ms. A primeira aplicação e mudanças da posição ou tamanho da janela continuam imediatas.
- O teste Rust reproduziu os dois recortes transitórios da captura e confirmou uma mudança persistente. Com a versão recompilada, a captura real mostrou os mesmos recortes antes, durante e depois do clique. O usuário confirmou que o piscar desapareceu.

## 2026-12-04 — Distinção visual dos formatos da barra

- Enseada une aplicativos e widgets em uma moldura arredondada quando há espaço ao lado dos aplicativos. Em vãos menores, os widgets permanecem em uma área livre. Prisma mantém os módulos separados com cantos menores, e Obsidiana preenche a faixa.
- O build do frontend passou. Conferi os três formatos na prévia principal e nos cartões da janela do Tokibi, restaurei a seleção Enseada e confirmei no Explorer que a região real da moldura inclui os widgets e fica separada da bandeja.

## 2026-12-04 — Finalização de Natal em São Paulo

- O cordão e a estrela de duas fachadas ganharam uma pulsação suave no canvas ambiental existente. A camada pintada mantém os enfeites visíveis em pausa e com movimento reduzido.
- Conferi os JPEGs de 1920 × 1080, 2560 × 1440 e 480 × 270. O renderizador publicado passou no Edge isolado com QHD, brilho nas fachadas, pausa, movimento reduzido, retomada e troca para Vila da Virada.
- Recarreguei os recursos no Tokibi de desenvolvimento e conferi a pausa e retomada do monitor principal. Após reativar o wallpaper, as duas instâncias permaneceram visíveis na camada `Progman` do Explorer, nas resoluções de 2560 × 1440 e 1920 × 1080. Preservei os ícones do Explorer.
- Gerei o instalador NSIS x64 `Tokibi Desktop_0.1.0_x64-setup.exe` com 101,70 MiB. O manifesto inclui a arte QHD, a camada de enfeites, o renderizador e o host de wallpaper. O SHA-256 é `7916825A7EAAC7CF6D1FCE6A1E7F609D31AA504CA0B561F6BE2DE6B508E08D01`. O executável não tem assinatura Authenticode e não foi instalado sobre a sessão atual.

## 2026-12-04 — Ícones da barra ao abrir um aplicativo

- Na captura anterior ao ajuste, o Explorer passou temporariamente para a faixa normal de janelas e o Tokibi permaneceu por até 355 ms na faixa prioritária, por cima dos ícones. Os recortes da barra permaneciam iguais durante a troca.
- A camada visual passou a seguir a posição do Explorer em uma chamada Win32. O aviso de mudança de aplicativo aciona a sincronização e inicia uma verificação curta de 650 ms, com intervalo de 16 ms. A checagem regular continua como recuperação fora desse período.
- O `cargo check --offline` passou. Duas janelas de teste confirmaram as transições normal e prioritária em um reposicionamento. Com o Tokibi recompilado, a segunda captura mostrou o Explorer acima da camada visual nas duas faixas e nenhuma inversão observada durante a abertura do app. O instalador de Natal anterior não inclui este ajuste.

## 2026-12-04 — Latência ao atualizar os ícones da barra

- A confirmação de 400 ms ficou restrita ao caso em que a medição perde o início dos controles da bandeja e aparece um grupo estreito imediatamente antes da sua borda. O auxiliar aplica entradas e saídas de apps e mudanças reais da posição da bandeja na primeira leitura válida.
- A geometria é medida a cada 125 ms. O Core avisa a janela visual quando recebe um recorte novo e a interface coalesce avisos que chegam durante a mesma leitura, mantendo a sondagem periódica de recuperação.
- O build do frontend e o teste Rust passaram. O teste cobre abertura, fechamento, entrada de ícone na bandeja e os recortes transitórios da setinha registrados no Explorer. A barra recompilada voltou a usar Natal + Enseada.
- Em uma abertura e fechamento reais de uma janela de teste, a moldura acompanhou o recorte nativo na mesma amostra de abertura e até 16 ms depois no fechamento. A ordem do Explorer permaneceu correta. A entrada de um ícone de notificação foi coberta pelo teste Rust.

## 2026-12-04 — Prévia da tela Notch

- Refiz `previews/tokibi-notch/tokibi-notch-preview.html` sobre o HTML aprovado do Top Notch depois do retorno de que a primeira proposta estava distante da referência. A abertura mostra Música com capa editorial sintética, faixa atual, badge de reprodução, playlist e os quatro controles da captura enviada.
- Incluí Rotinas na navegação dos dois notches para acompanhar o módulo atual do Dock. O notch-widget é aberto pelo atalho da barra e mantém sua própria cápsula de navegação; os sete módulos continuam dentro da tela Notch.
- A prévia segue autocontida e usa estado local de demonstração. Áudio, agenda, Skills, Ritual, Foco, Rotinas e atividade de agente não são conectados.
- As capturas do Edge mostram o estado inicial em desktop e o notch-widget aberto. A inspeção manual em 375 px e dos controles no navegador ficou pendente: a política do CUA bloqueou a URL `file://` e não permite contornar a restrição por outra superfície de navegador. A integração da tela Notch no Tokibi Desktop continua fora desta entrega, aguardando a avaliação da prévia.

## 2026-12-04 — Configurações do Notch no menu principal

- A proposta em `previews/tokibi-notch/tokibi-notch-settings-preview.html` acrescenta Notch ao menu principal simulado. Reúne ativação e modo de abertura independentes para as duas superfícies, um módulo inicial compartilhado e uma miniatura que responde às preferências em memória.
- Refinamento: a miniatura abre no Top Notch, permite comparar repouso e os dois painéis abertos e mostra conteúdo de exemplo para cada módulo inicial. A inspeção visual desta revisão ficou pendente.
- Redesenho: a tela ganhou bancada sobre a Enseada, quatro composições para comparação e cápsulas navegáveis. Os resumos do widget inferior distinguem sua vista de Música da playlist superior. Conferi em captura a vista inicial e a abertura simultânea em desktop. Em 375 px, a captura diagnóstica levou ao ajuste do menu para duas linhas.

## 2026-12-04 — Persistência do wallpaper vivo após transições do Explorer e energia

- A checagem agora lê a geometria real da janela e compara o vínculo com as camadas atuais do Explorer, inclusive quando o WorkerW antigo ainda existe. No desktop elevado, mantém o wallpaper entre a camada de fundo e a de ícones. A compilação Debug final passou em 4 de dezembro. A revisão automática impediu a identificação da sessão em execução por limite de uso, então a observação prolongada segue pendente.

- `DesktopLayer` passou a conferir e restaurar estilos `WS_CHILD`/`WS_EX_LAYERED`/`WS_EX_TRANSPARENT` e alfa layered `255`, além de forçar recomposição (`SetLayeredWindowAttributes` após `SetParent` e `RedrawWindow`) e reenviar `0x052C` se o `WorkerW` de fundo estiver oculto.
- `WallpaperWindow` agora assina `DisplaySettingsChanged`, `PowerModeChanged` e `SessionSwitch`, recarrega e reaplica o estado da cena em `GpuProcessExited` (tratando `RenderProcessUnresponsive` e `FrameRenderProcessExited` como reinício recuperável), mantém a sessão aguardando em pausa durante bloqueio de tela ou reinício do Explorer sem encerrar o host e garante visibilidade e tamanho do controle WebView2.
- `wallpaper.rs` passou a observar e retomar automaticamente sessões desejadas quando um monitor ausente após `monitor_unavailable` volta a ficar disponível além da janela inicial de retentativas, preservando o cancelamento pelo usuário ao desativar.
- Compilei `TokibiWallpaperHost` em Debug e Release (0 erros e 0 avisos), `npm run check` (`tsc --noEmit`) passou e `cargo test --offline` passou os 4 testes unitários em target isolado (o diretório `src-tauri/target` estava bloqueado por processo externo). A validação visual prolongada no desktop real fica pendente ao reabrir a sessão.

## 2026-12-04 — Alinhamento e altura dos widgets no tema Prisma da barra

- Em `taskbar-window.ts`, quando o vão escolhido fica imediatamente à direita dos aplicativos (`followingGap`), os widgets passam a alinhar pela esquerda junto ao bloco de ícones também nos formatos `prisma` e `obsidiana`, em vez de encostar na bandeja à direita.
- Em `taskbar-window.css`, os botões de ação no formato `prisma` (`+` e `×`) passaram a acompanhar a altura total das molduras (`height: 100%`, largura `32 * var(--bar-unit)`, borda `--chrome-edge`, fundo `--chrome` e `--sheen`), mantendo os widgets centralizados na altura do preview (`34 * var(--bar-unit)`) com espaçamento de `10 * var(--bar-unit)` para o bloco de ações.
- `npm run check` (`tsc --noEmit`) passou sem erros (`vite build` esbarrou no `EPERM` de `realpath` do Node 26 na unidade `H:`); a conferência visual na barra nativa do Windows segue pendente ao recarregar o app.

## 2026-12-04 — Tela Notch no menu principal do Tokibi Desktop

- Acrescentei **Notch** ao menu principal em `index.html`, com a bancada interativa sobre a Enseada (`Repouso`, `Top Notch`, `Barra de tarefas` e `Ambos`), cápsulas navegáveis dos 7 módulos e os cartões de configuração (`Top Notch`, `Notch da barra de tarefas` e `Módulo inicial`).
- Criei `src/styles/notch-settings.css` e `src/notch-settings.ts` mantendo a composição aprovada na prévia `previews/tokibi-notch/tokibi-notch-settings-preview.html`, com troca por clique, ponteiro, tecla `Esc` e restauração de padrões; ocultei a faixa superior `.desktop-scene` enquanto a aba **Notch** está ativa para liberar a altura da bancada e usei `/scenes/lagoon-v7.jpg` em alta definição no fundo da prévia.
- Integrei as preferências em `AppModulePreferences` (`main.ts`) salvas localmente em `localStorage`. A tela informa que as superfícies flutuantes fora da janela do app ainda não estão integradas ao Windows.
- `npm run check` (`tsc --noEmit`) passou sem erros; a conferência visual dentro do Tokibi Desktop em execução segue pendente ao recarregar o app.

## 2026-12-04 — Enquadramento da tela Notch no aplicativo

- A tela Notch aproveita a largura e altura da janela e organiza a prévia da Enseada e os ajustes em duas molduras alinhadas. Em janela estreita, os ajustes ficam abaixo da prévia.
- A miniatura recolhida esconde o player e a cápsula de módulos. Aberta, ganha largura proporcional ao cenário, títulos com reticências e detalhes de player. As preferências existentes continuam com o mesmo contrato.
- A checagem TypeScript passou. Renderizei o HTML, CSS e controlador do módulo no Edge em 2560, 1600 e 720 px. Conferi o Top Notch aberto, os dois painéis abertos e o repouso. A captura do modo Ambos inclui a arte da Enseada. A conferência dentro da janela nativa do Tauri segue pendente.

## 2026-12-04 — Prévia aprovada dentro da aba Notch

- A aba Notch importa o próprio `previews/tokibi-notch/tokibi-notch-preview.html` e incorpora a área de trabalho original. Saiu a miniatura paralela. Os estados da bancada e as preferências configuram a demonstração por um canal limitado entre a aba e o iframe isolado.
- A checagem TypeScript passou. O Vite empacotou o HTML aprovado em uma saída isolada usando a opção temporária `preserveSymlinks` para o erro de realpath no ambiente Windows. A janela nativa do Tauri ainda precisa de conferência.

## 2026-12-04 — Prévia do widget Tokibi na faixa da barra

- O estudo em `previews/tokibi-notch/tokibi-taskbar-notch-widget-preview.html` posiciona o atalho Tokibi logo após os aplicativos. A bancada compara rótulo e ícone compacto em Música, Foco e Repouso.
- O clique no atalho abre o próprio painel aprovado, carregado em um iframe isolado. A variante de estudo não muda a apresentação da aba Notch nem as preferências do aplicativo. Conferi no Edge a abertura do painel no estudo e a sintaxe dos scripts.

## 2026-12-04 — Widget vivo nos três formatos de barra

- A bancada do widget compara Enseada flutuante, Obsidiana contínua e Prisma em blocos, com Resumo para atividade e tempo e Detalhes para a faixa ou sessão. Pausa de música e início do timer usam o estado do painel aprovado.
- Conferi em capturas do Edge Enseada com Detalhes, Obsidiana com Resumo em janela estreita e Prisma com o painel aprovado aberto. Os scripts passaram na checagem de sintaxe.

## 2026-12-04 — Fidelidade da bancada do widget à barra Tokibi

- A bancada passou a mostrar o recorte de `#taskbar-preview-template` com os ícones do app, as molduras de `taskbar-preview.css` e os enfeites de Natal. Compare os três formatos, três acabamentos e duas alturas. O contexto visual usa a cena Natal em São Paulo das capturas.
- As referências externas guiaram a leitura compacta de atividade e a vista com detalhes. A largura da faixa e os widgets vizinhos seguem o padrão local. O próprio painel aprovado abre acima da moldura e das decorações.
- Os recursos do recorte foram incorporados para abrir a prévia local em iframe isolado. Conferi no Edge Enseada, Obsidiana em janela estreita e Prisma com o painel aberto.

## 2026-12-04 — Primeira superfície nativa do Notch

- Criei a janela flutuante tokibi-top-notch, transparente, sem foco e sempre no topo. A janela carrega o HTML aprovado em previews/tokibi-notch/tokibi-notch-preview.html e mostra apenas o painel superior; a configuração envia Top Notch, modo de abertura e módulo inicial.
- O tamanho acompanha os estados compacto, hover e aberto. O iframe não recebe APIs Tauri; a janela host valida a origem e o contrato da mensagem, e o Core valida novamente rótulo e limites antes de centralizar a superfície no monitor principal.
- Acrescentei capability própria para a janela, comandos nomeados para a janela principal e para o Top Notch, e fecho explícito da superfície no comando Sair da bandeja.
- Os painéis mantêm os dados de demonstração aprovados. Música real e demais serviços do Dock ainda não foram ligados, e o notch-widget da barra segue para a próxima etapa.
- `npm run check` passou. O build Vite gerou `dist/index.html` e `dist/top-notch.html` com `preserveSymlinks` passado somente ao comando; o build comum continua limitado pelo `EPERM` de `realpath` no volume `H:` do Node 26. As capturas Edge do estado compacto e do painel aberto mostram a cápsula aprovada nos dois estados.
- `cargo check --offline` chegou à etapa de build do Tauri, mas a dependência em cache tentou gravar documentação gerada fora da pasta gravável e recebeu `PermissionDenied`. A compilação e a execução nativas da nova janela ainda precisam ser verificadas num ambiente em que o Cargo possa gravar essa saída.

## 2026-12-04 — Top Notch com estados e aparência do Tokibi Dock

- O recorte de `previews/tokibi-notch/tokibi-top-notch-preview.html` vem do preview aprovado do Tokibi Dock. A aba Notch e a janela flutuante carregam o mesmo componente sem sombras, com cantos côncavos e o módulo Rotinas do Desktop. A bancada mantém o cenário e o widget inferior da prévia combinada.
- **Estado do componente** salva Automático, Compacto, Hover ou Painel aberto. Preferências antigas de clique são migradas para Compacto e as de ponteiro para Automático. Clique abre o painel e o recolhimento devolve o comportamento automático, como no Dock.
- A geometria inclui a cápsula de módulos e acompanha as mudanças de tamanho. O host serializa as solicitações nativas e conserva a medição mais recente. As origens isoladas e os limites dos comandos continuam validados.
- `npm run check` passou. No Edge, as capturas confirmaram as dimensões dos quatro estados e o painel aberto sobre fundo visível, sem o halo anterior. A execução da janela nativa do Tauri no Windows segue pendente.

## 2026-12-04 — Troca de estado do Top Notch sem recarregar

- A janela flutuante e a aba aplicam a seleção no iframe já montado. A primeira seleção aguarda o carregamento e o aviso de prontidão. Cada mensagem de geometria carrega a revisão da seleção que a originou, para descartar medidas atrasadas.
- As alterações do formulário chegam ao Core na ordem da seleção. A janela atualiza estado e tamanho sem navegar; medidas de transição são agrupadas para não redimensionar o host a cada quadro.
- `npm run check` passou. Uma inspeção com o host simulado verificou as quatro seleções no mesmo iframe e o descarte de medidas antigas. A execução da janela nativa no Windows segue pendente.

## 2026-12-04 — Mídia ativa do Windows no Top Notch

- O worker SMTC seleciona a sessão que está tocando (ou a sessão atual pausada), envia título, artista, aplicativo, reprodução, progresso e capa reduzida. O primeiro snapshot também pode ser consultado pela janela para cobrir eventos anteriores ao listener.
- Os botões de reproduzir/pausar e anterior/próxima encaminham somente ações SMTC autorizadas. O iframe permanece isolado e a UI abandona o conteúdo fictício quando recebe o primeiro snapshot, inclusive quando não há player compatível.
- Navegadores e jogos dependem de publicar dados no SMTC. O rótulo do site só aparece se o próprio Windows o fornecer; quando a origem é Chrome/Edge, o Top Notch mostra o nome do navegador. Aplicativos sem sessão SMTC não são inspecionados.
- Na troca dos estados, o iframe permanece montado; a janela não navega nem recebe recarga. A medição imediata inicia o ajuste visual e a confirmação nativa de tamanho é agrupada depois que a animação estabiliza. Capas ainda indisponíveis são consultadas novamente a cada cinco segundos.
- `npm run check` já havia passado depois das mudanças de interface; `node --check` passou nos scripts inline da prévia. Uma verificação Rust isolada com as dependências travadas do projeto compilou `media_smtc.rs` e `top_notch.rs` (`cargo check --offline --locked`). O `cargo check` integral continua bloqueado no `tauri_build::try_build` por acesso negado antes da compilação da lib do app. A execução da janela nativa e a conferência com sessões reais de mídia seguem pendentes.

## 2026-12-04 — Piscar da janela nativa do Top Notch

- O Dock conserva a janela WebView em um tamanho fixo ao mudar de estado. O Desktop agora também mantém a superfície fixa, centralizada no topo do monitor principal. O IPC atualiza apenas o recorte Win32, reaproveitando a comparação de regiões da barra de tarefas. O desktop fora do recorte recebe os cliques normalmente.
- O Core aplica posição e tamanho em uma única operação quando os limites físicos precisam mudar. A janela só é exibida se estava oculta, depois de aplicar o recorte. A medição da cápsula usa sua caixa de layout para não cortar a animação de entrada.

## 2026-12-04 — Blocos claros nas margens do Top Notch

- Na captura do usuário, os blocos terminavam nas bordas do recorte nativo de 262 px do estado compacto. Removi a aplicação de `SetWindowRgn` dessa janela. A WebView agora compõe sua área transparente inteira e o Core encaminha cliques de fora do retângulo medido ao desktop com `set_ignore_cursor_events`, como no Dock.
- A leitura do ponteiro roda somente enquanto o Notch está ativo. O temporizador é cancelado ao desativá-lo ou sair pela bandeja. A verificação Rust isolada dos módulos passou com as dependências travadas do projeto. A recorrência do artefato ainda precisa ser observada na janela nativa recompilada.

## 2026-12-04 — Ícone da origem da mídia no Top Notch

- O ícone substitui o T durante a reprodução em todos os estados do componente. Pausar ou encerrar a sessão restaura o T. A janela nativa espera a sessão real antes de exibir um ícone. A bancada mostra os ícones com as faixas sintéticas.
- O Core usa o identificador do player e os nomes de serviço nos metadados do SMTC. Se o navegador não publicar o serviço, o componente mostra o ícone do próprio navegador. Os símbolos são locais e a dica do botão informa a origem.
- Passaram a checagem TypeScript, a sintaxe do script HTML e a checagem Rust isolada. A conferência com reprodução real na janela nativa continua pendente.

## 2026-12-04 — Identificação do site no Brave

- O SMTC do Brave pode fornecer título e capa com Brave como origem. Quando a janela em primeiro plano é do navegador reportado e o título da aba corresponde à mídia, o Core consulta o endereço pelo campo nativo de acessibilidade. Um domínio conhecido seleciona o ícone local, inclusive YouTube e YouTube Music.
- A confirmação vale para o item de mídia em curso e é descartada ao mudar de item ou desativar o Top Notch. A URL permanece no Core apenas durante a classificação. Quando a aba não é confirmada, a origem continua sendo o navegador.
- A checagem Rust isolada do leitor de origem, do SMTC e dos comandos do Notch passou. A conferência com o Brave em execução e a compilação integral do aplicativo ficam pendentes.

## 2026-12-04 — Favicon da aba audível

- Substituí a leitura da barra de endereços e o mapa de domínios pelo favicon da aba audível na extensão em `apps/windows/browser-extension`. A aba pode ficar em segundo plano. O Desktop usa o PNG da extensão com prioridade sobre os símbolos locais e usa um símbolo genérico quando o navegador não oferece ícone.
- A tela Notch fornece o código de pareamento local. O Core valida e limita envios, guarda o código no cofre Windows e mantém o estado das abas em memória enquanto o Top Notch está ligado. O pacote inclui os arquivos da extensão para carregamento no navegador.
- Passaram a checagem TypeScript, a análise de sintaxe dos scripts e a checagem Rust isolada. Instalação da extensão, pareamento e reprodução real no Brave seguem pendentes.

## 2026-12-04 — Entrega do favicon à janela flutuante

- A extensão 0.1.1 pede a permissão de favicon do Chromium para ler a imagem no cache do navegador. O endereço do ícone permanece como alternativa quando houver permissão. O popup diferencia problemas de conexão, código, áudio e imagem.
- A tela Notch explica que a prévia usa mídia de exemplo e mostra se o canal recebeu uma aba, um favicon ou o snapshot que vai para a janela real. O status é restrito à janela principal e não inclui dados da aba.
- Passaram a checagem TypeScript, a sintaxe da extensão e a checagem Rust isolada do IPC e da mídia. Não havia uma sessão do Brave e do Tokibi acessível para confirmar a aparência da janela em execução.

## 2026-12-04 — Favicon livre e capa do conteúdo em reprodução

- Retirei o fundo e a borda do favicon nos estados compacto, hover e aberto. O Tokibi copia o código de pareamento pelo botão da tela Notch e preserva o código salvo na extensão entre atualizações.
- A versão 0.1.2 da extensão pede acesso opcional para ler capas das abas audíveis. Ela tenta Media Session, poster do vídeo e Open Graph da mídia. O Core recebe só a imagem reduzida e separa capa de favicon. Sem capa confirmada de uma página, o player mostra um espaço neutro em vez da miniatura do navegador.
- Passaram TypeScript, sintaxe dos scripts e a checagem Rust isolada. A capa da sessão real do Prime Video depende dos metadados que ela publicar e ainda precisa ser conferida no Brave.

## 2026-12-04 — Capa do Prime Video pelo catálogo

- O usuário confirmou a capa do YouTube com a extensão 0.1.2. Para o Prime Video, a extensão 0.1.3 passou a consultar a ficha pública do ID que a aba está reproduzindo quando o player não entrega a imagem. A consulta ocorre em segundo plano, usa a autorização de capas existente e mantém em memória a capa reduzida por título.
- Conferi no catálogo público que a ficha da edição estendida da captura tem uma imagem associada ao mesmo título. A sintaxe dos scripts passou. A atualização e a reprodução no Brave do usuário ainda precisam ser conferidas.

## 2026-12-04 — Identificadores de catálogo do Prime Video

- A versão 0.1.3 rejeitava IDs que começam com zero e têm 26 caracteres, inclusive o da edição estendida mostrada na captura. A versão 0.1.4 aceita esse formato e mantém os formatos anteriores.
- Conferi a função do worker com o ID público do filme e o de uma série, incluindo rota de reprodução, rota com slug, fallback canônico, rejeição de origem externa e seleção da imagem da ficha em HTML representativo. Ainda falta conferir a reprodução no Brave do usuário.

## 2026-12-04 — Continuidade da capa do Prime Video

- A extensão 0.1.5 reaproveita a capa confirmada após a retomada do processo em segundo plano. A associação considera ID ou título na mesma aba e origem quando o player perde o endereço canônico. Leituras lentas têm prazo para liberar o próximo envio.
- O alarme periódico é preservado ao retomar e eventos de aba também acionam o envio. O popup distingue capa enviada de favicon enviado. A extensão preserva o pareamento e a permissão de capas da versão anterior.
- Conferi a restauração com um processo simulado, a queda temporária do endereço canônico, o descarte ao trocar de título ou aba e a liberação de uma leitura pendente. A execução prolongada no Brave do usuário segue pendente.

## 2026-12-04 — Instalação da extensão pela tela Notch

- Separei a mídia do navegador dos ajustes dos painéis e reencaixei a tela em uma largura máxima centralizada. A prévia ocupa a altura necessária, cresce para mostrar os dois painéis e usa apenas a rolagem externa do app.
- **Instalar extensão** consulta a associação HTTPS do Windows, abre a página interna do navegador padrão reconhecido e mostra a pasta ou o manifesto distribuído com o Tokibi. As instruções orientam o carregamento local no Chromium ou temporário no Firefox. O pareamento fica recolhido e o código só aparece se a cópia automática falhar.
- Passaram TypeScript e a checagem Rust isolada. A consulta Win32 neste ambiente encontrou o seletor OpenWith em vez de um navegador padrão reconhecido. A abertura do Brave e a conferência visual na janela real continuam pendentes.

## 2026-12-04 — Calendário do Dock no Top Notch

- O painel ganhou mês e dia atuais, configuração de cidade, temperatura, previsão para seis horas e cinco dias, umidade, probabilidade de chuva e nascer do sol. A previsão e a busca de cidades usam o Open-Meteo via WinHTTP. A localização aproximada por IP só é consultada pelo botão.
- O iframe mantém os dados de exemplo na bancada, e o Core só entrega previsão à janela nativa autorizada. A Agenda indica que nenhum calendário está conectado, como no Dock.
- Passaram TypeScript, sintaxe do JavaScript incorporado e checagem Rust isolada. A consulta ao provedor pela janela nativa ainda precisa ser conferida após recompilar o aplicativo.

## 2026-12-04 — Composição do Calendário da janela do Dock

- O Calendário usa como origem a janela real do Tokibi Dock. O painel aberto tem 880 px de largura, mês com destaque no dia atual, ilustrações meteorológicas animadas, seis horas, cinco dias e Agenda com o estado vazio do Dock. As métricas incluem vento, nascer e pôr do sol.
- O HTML compartilha os mesmos estilos e ilustrações entre a bancada e o iframe isolado da janela. O seletor na bancada usa São Paulo como exemplo local. Na janela nativa, a busca e a previsão continuam pelo Open-Meteo.
- A checagem de TypeScript e a sintaxe dos scripts passaram. O navegador integrado não alcançou o servidor de prévia local, e a automação do Brave e do Edge não foi autorizada. A comparação visual e a consulta pela janela recompilada seguem pendentes.
