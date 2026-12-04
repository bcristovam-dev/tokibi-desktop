# Seleção de ambientes do wallpaper

O ID de um tema recebido pelo comando de wallpaper pode vir de uma solicitação da interface ou de uma preferência já salva. O Tauri, o protocolo JSON Lines do host e o renderizador verificam o ID em suas listas de temas. Cada opção aponta para recursos fixos do pacote. O ID não é interpolado em caminhos de arquivos.

O cenário `natal-em-sao-paulo` reutiliza o comando existente. O build Release confirmou a cópia das duas pinturas e da textura para o diretório local servido pelo WebView2. Um teste com mensagens simuladas do host confirmou seleção, troca para QHD e retorno à Vila da Virada. A instalação e o acionamento do wallpaper pelo Explorer continuam como verificações de integração.

O módulo de animação de São Paulo e o recorte do lago também são arquivos fixos do pacote. A textura carrega por um caminho relativo resolvido pelo módulo no mesmo domínio local. As camadas usam o temporizador e o canvas existentes, sem adicionar comandos ou permissões.
