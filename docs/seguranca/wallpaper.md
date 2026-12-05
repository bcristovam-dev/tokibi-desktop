# Seleção de ambientes do wallpaper

O ID de um tema recebido pelo comando de wallpaper pode vir de uma solicitação da interface ou de uma preferência já salva. O Tauri, o protocolo JSON Lines do host e o renderizador verificam o ID em suas listas de temas. Cada opção aponta para recursos fixos do pacote. O ID não é interpolado em caminhos de arquivos.

O cenário `natal-em-sao-paulo` reutiliza o comando existente. O build Release confirmou a cópia das duas pinturas e da textura para o diretório local servido pelo WebView2. Um teste com mensagens simuladas do host confirmou seleção, troca para QHD e retorno à Vila da Virada. A instalação e o acionamento do wallpaper pelo Explorer continuam como verificações de integração.

O módulo de animação de São Paulo e o recorte do lago também são arquivos fixos do pacote. A textura carrega por um caminho relativo resolvido pelo módulo no mesmo domínio local. As camadas usam o temporizador e o canvas existentes, sem adicionar comandos ou permissões.

## Memória dos grupos

O host lê apenas a geometria, o estado de seleção e o nome exibido por acessibilidade no Explorer. Usa SHA-256 com escopo da conta local para produzir a chave de cada ícone e descarta o nome bruto dentro do host. O renderizador deriva a chave do conjunto e o aplicativo salva localmente até 32 chaves de composição com seus títulos. Os hashes são identificadores locais e não equivalem a criptografia dos nomes. Caminhos e conteúdo dos arquivos não são consultados.

O Tauri e o host validam formato e tamanho dos títulos e das chaves. Os títulos por posição da versão anterior aparecem como sugestões até o usuário confirmar a composição. A seleção e a posição real pertencem ao Explorer. O conteúdo exibido pode cair em ambiguidades com nomes iguais, ou mudar de chave após uma renomeação. O suporte em diferentes versões do Explorer requer verificação nativa.

## Recuperação da camada do Explorer

O host revalida a camada atual do Explorer e lê o retângulo da janela do wallpaper. Se o Explorer mover a janela, alterar sua visibilidade ou mudar sua posição entre o fundo e os ícones, o host reposiciona apenas o wallpaper. Se a camada original tiver sido substituída, o host tenta religar a cena à camada atual. A compilação do auxiliar foi conferida. O desaparecimento após um período de uso ainda precisa de validação na sessão real.

O Core guarda em memória apenas a configuração validada da sessão explícita do wallpaper. A recuperação usa o mesmo auxiliar empacotado e o mesmo monitor, com até quatro tentativas para falhas transitórias depois da primeira reprodução. A geração do processo invalida tentativas pendentes quando o usuário cancela, substitui ou encerra a sessão. O fim do aplicativo encerra a sessão e descarta a configuração de recuperação.
