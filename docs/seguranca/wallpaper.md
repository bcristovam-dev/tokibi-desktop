# Seleção de ambientes do wallpaper

O ID de um tema recebido pelo comando de wallpaper pode vir de uma solicitação da interface ou de uma preferência já salva. O Tauri, o protocolo JSON Lines do host e o renderizador verificam o ID em suas listas de temas. Cada opção aponta para recursos fixos do pacote. O ID não é interpolado em caminhos de arquivos.

O cenário `natal-em-sao-paulo` reutiliza o comando existente. O build Release confirmou a cópia das duas pinturas e da textura para o diretório local servido pelo WebView2. Um teste com mensagens simuladas do host confirmou seleção, troca para QHD e retorno à Vila da Virada. A instalação e o acionamento do wallpaper pelo Explorer continuam como verificações de integração.

O módulo de animação de São Paulo e o recorte do lago também são arquivos fixos do pacote. A textura carrega por um caminho relativo resolvido pelo módulo no mesmo domínio local. As camadas usam o temporizador e o canvas existentes, sem adicionar comandos ou permissões.

## Memória dos grupos

O host lê apenas a geometria, o estado de seleção e o nome exibido por acessibilidade no Explorer. Usa SHA-256 com escopo da conta local para produzir a chave de cada ícone e descarta o nome bruto dentro do host. O renderizador deriva a chave do conjunto e o aplicativo salva localmente até 32 chaves de composição com seus títulos. Os hashes são identificadores locais e não equivalem a criptografia dos nomes. Caminhos e conteúdo dos arquivos não são consultados.

O Tauri e o host validam formato e tamanho dos títulos e das chaves. Os títulos por posição da versão anterior aparecem como sugestões até o usuário confirmar a composição. A seleção e a posição real pertencem ao Explorer. O conteúdo exibido pode cair em ambiguidades com nomes iguais, ou mudar de chave após uma renomeação. O suporte em diferentes versões do Explorer requer verificação nativa.

## Nome do grupo na área de trabalho

O host mostra um botão próprio quando o mouse para sobre um grupo e, depois do clique, um campo de texto. Ele só lê a posição do cursor e a janela sob ela, a cada 90 ms, enquanto houver grupos e a área de trabalho estiver à vista. Não instala gancho de mouse ou teclado e não envia cliques ao Explorer. O botão não aparece sobre outras janelas nem durante arrastes, e não recebe foco.

O nome confirmado sai pelo evento `groupTitle` do canal JSON Lines, com a chave da composição, a posição normalizada e até 32 caracteres. O host confere as mensagens do renderizador, o Core confere o evento de novo e o repassa à janela principal como `wallpaper-group-title`. A janela principal valida mais uma vez e grava no mesmo armazenamento usado por Ambientes. Não há comando Tauri novo.

Quando ícones entram ou saem de um grupo com nome, o renderizador compara as chaves dos ícones em memória e leva o nome para o grupo que ficou com pelo menos metade deles. O evento então informa a chave anterior em `from`. Só chaves já conhecidas pelo aplicativo são trocadas.

## Widgets arrastados na área de trabalho

A janela de widgets ganhou o comando `desktop_area_move`, liberado só para as janelas `tokibi-area-*`. A página informa o cartão e a célula. O monitor é o da própria janela, segundo o Core. O Core recusa cartão desconhecido, célula fora do limite e lugar ocupado, e avisa a janela principal pelo evento `desktop-area-moved`. Ela confere a grade do monitor de novo antes de salvar.

Durante o arraste, o recorte clicável cobre o monitor inteiro e volta aos cartões ao soltar. A janela continua sem foco e abaixo dos aplicativos.

Para levar um cartão a outro monitor, a janela de origem usa `desktop_area_carry`, também liberado só para `tokibi-area-*`. Ela informa o cartão, o ponto segurado e a etapa (mover, soltar ou cancelar). O Core lê a posição do ponteiro no Windows, escolhe o monitor e a célula livre, e envia à janela de destino o cartão e o lugar pelo evento `desktop-area-carry`. Origem, destino e célula nunca vêm da página. O Core recusa cartão que não é da janela solicitante, monitor cheio e arraste com a edição aberta. A janela aberta só para receber o cartão fecha se ele não ficar lá. Cada janela de widgets escuta apenas os avisos endereçados ao próprio rótulo.

## Opções abertas ao lado do widget

O painel de opções é a janela `tokibi-options`, uma por vez, com capacidade própria (`desktop-options-window.json`). A janela de widgets pode pedir que ele seja carregado (`desktop_options_prepare`) e aberto (`desktop_options_request`). No segundo caso, informa o cartão e o retângulo dele. O Core descobre o monitor pelo rótulo nativo, recusa cartão que não está lá, confere o retângulo e calcula a posição dentro do monitor. O conteúdo do cartão vem do layout que o Core guarda, nunca da página. Dos atalhos do Painel, o painel recebe só identificador, nome e cor.

A janela só aparece depois que a página avisa que desenhou o cartão (`desktop_options_ready`). Cada abertura tem um número, e avisos de aberturas antigas são ignorados. A janela principal pode atualizar o cartão que já está aberto (`desktop_options_update`), mas não troca o cartão nem a posição.

A janela de edição abre o painel por `desktop_edit_options`. Ela informa o widget escolhido e o retângulo dele. O Core confere tipo, tamanho, identificador e configuração com as regras das listas guardadas, usa o monitor que a janela principal mandou editar e recusa um retângulo fora dele. Cada ajuste guardado volta à edição pelo evento `desktop-edit-card`, enviado só pela janela principal.

As mudanças saem por `desktop_options_commit`, com o mesmo limite de tamanho do modo de edição, e só chegam à janela principal, que valida o cartão, a configuração, o tamanho e o destino antes de guardar. O painel não grava preferências nem recebe comando genérico de arquivo, processo ou rede. O pedido para abrir uma tela aceita apenas nomes conhecidos.

O painel também usa comandos que já existiam: a cidade do clima, as tarefas de Rotinas, os dados resumidos dos widgets e os calendários. Nos calendários, `require_calendar_window` aceita a janela principal e o painel. As chaves das contas continuam só no Core, e o endereço `.ics` digitado não volta para a tela. O resumo do Claude e do GitHub ganhou `note`, uma frase curta com o que falta, sem dados da conta.

Ao fechar o painel, o Core descarta o cartão que guardava para ele, e a página para as leituras. A janela fica escondida por 2 minutos e depois é encerrada.

## Ajustes feitos no painel de opções

`widget_setup_start`, `widget_setup_state` e `widget_setup_cancel` respondem à janela principal e ao painel de opções. A tela escolhe um ajuste de uma lista fechada; páginas, programas e argumentos são fixos no Core, e nada passa por um interpretador de comandos.

- **Agenda:** a área de transferência só é lida depois que a pessoa clica em ligar a agenda, só quando muda e por até 15 minutos. O conteúdo que os gerenciadores de senha marcam como privado é ignorado. Só um endereço `https` de calendário é aproveitado; o resto é descartado sem ser guardado nem registrado. O endereço é cifrado como os outros, e a tela recebe apenas o nome do calendário.
- **GitHub:** o Core roda `gh auth login --web` sem janela, mostra o código de uso único e abre `https://github.com/login/device`. A chave fica no cofre do próprio `gh`.
- **Claude:** o Core abre o Claude Code em uma janela própria, em uma pasta vazia do Tokibi, e lê os números que ele já publicava.
- **Instalação:** se o `gh` ou o Claude Code faltar, o clique no botão instala pelo `winget`, com os identificadores fixos de `device_bridges.rs`. O pedido de permissão do Windows continua aparecendo.

`widget_app_choices` lista os programas do menu Iniciar. Os widgets Atalho e Coleção de apps guardam o código do programa ou um endereço `https`. No clique, a janela informa só o identificador: o Core procura o destino na configuração que ele guardou para aquela janela e o confere de novo antes de abrir.

## Arquivos escolhidos nos widgets

A Prateleira e as Pastas favoritas usam `widget_paths_pick` e `widget_paths_remove`, liberados para as janelas de widgets e da barra. A página informa o widget e o cartão, e nunca um caminho. O lugar vem do rótulo nativo da janela. O Core abre a janela de arquivos do Windows, uma por vez, ou recebe os itens soltos pelo evento nativo de arraste.

Cada caminho passa pelas regras que já valiam para abrir: unidade local, sem `..`, tamanho limitado e, na Prateleira, sem programas, scripts ou atalhos. O Core entrega os aceitos à janela principal, que confere de novo antes de guardar. O conteúdo dos arquivos não é lido, e tirar um item da lista não altera o arquivo.

As janelas de widgets abrem `surface.html`, uma página sem a marcação da janela principal. As permissões seguem o rótulo nativo da janela e não mudaram.

As janelas de widgets não podem mudar a própria camada: um filtro de mensagens recusa a mudança quando ela não parte do Core.

## Recuperação da camada do Explorer

O host revalida a camada atual do Explorer e lê o retângulo da janela do wallpaper. Se o Explorer mover a janela, alterar sua visibilidade ou mudar sua posição entre o fundo e os ícones, o host reposiciona apenas o wallpaper. Se a camada original tiver sido substituída, o host tenta religar a cena à camada atual. A compilação do auxiliar foi conferida. O desaparecimento após um período de uso ainda precisa de validação na sessão real.

O Core guarda em memória apenas a configuração validada da sessão explícita do wallpaper. A recuperação usa o mesmo auxiliar empacotado e o mesmo monitor, com até quatro tentativas para falhas transitórias depois da primeira reprodução. A geração do processo invalida tentativas pendentes quando o usuário cancela, substitui ou encerra a sessão. O fim do aplicativo encerra a sessão e descarta a configuração de recuperação.
