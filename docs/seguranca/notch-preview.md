# Prévia incorporada do Notch

A aba importa dois documentos de demonstração do repositório durante a compilação. O cenário e o widget da barra usam a bancada combinada. O Top Notch usa o mesmo recorte da janela flutuante. Os iframes usam `sandbox="allow-scripts"` com origens opacas e uma política que bloqueia conexões, formulários e recursos externos.

O aplicativo distingue os dois documentos pela janela de origem e aceita a visibilidade da barra e as dimensões limitadas do Top Notch. Cada documento aceita configuração somente da janela pai e limita os dados a estados e módulos conhecidos. Esse canal não oferece comandos nativos, dados do usuário ou acesso à persistência.

O recorte do Top Notch anuncia quando está pronto para receber a seleção. A página host numera as seleções e descarta as medições que pertençam a uma seleção anterior, mesmo quando vêm do iframe correto. O evento nativo de preferências é destinado à WebView do Top Notch.

## Janela flutuante do Top Notch

A janela nativa tokibi-top-notch reaproveita o mesmo HTML aprovado dentro de um iframe sandbox="allow-scripts" com origem opaca. O iframe não recebe APIs Tauri. A página host só aceita mensagens cuja origem seja null, cujo source seja o iframe esperado e cujos estados e números estejam nos intervalos locais.

Somente `main` altera habilitação, estado inicial e módulo inicial. O estado cruza o IPC como enum de quatro valores. Somente `tokibi-top-notch` consulta a configuração e solicita seus limites. O Core valida novamente largura e altura, limita ambos ao monitor principal e mostra a janela sem foco. As capabilities concedem comandos nomeados para cada janela, sem acesso genérico a shell, arquivos ou rede.

O Top Notch permanece oculto até receber uma configuração habilitada. A preferência continua armazenada pelo formulário local do Tokibi Desktop. O preview embutido na tela de configurações mantém seus dados de demonstração e não lê sessões do Windows.

O botão de instalação aceita chamadas apenas de `main`. O Core consulta a associação HTTPS do Windows e pode abrir somente o navegador padrão com uma página interna fixa conhecida. A WebView não fornece programa, endereço, argumentos ou caminho de arquivo. O caminho mostrado ao usuário vem do pacote da extensão ou da pasta de desenvolvimento. O navegador mantém o controle do carregamento e das permissões.

## Calendário e previsão do tempo

O mês usa a data local. Somente a janela `tokibi-top-notch` pode consultar a previsão atual, as cidades do Open-Meteo e, por ação explícita, a localização aproximada pelo IP público no GeoJS. O iframe sem privilégios pode solicitar apenas ações conhecidas, com texto limitado e seleção pelo índice das cidades retornadas. O host guarda o nome e as coordenadas da cidade escolhida no armazenamento local da WebView.

O Core limita os destinos e monta os caminhos fixos dos provedores. WinHTTP usa HTTPS sem autenticação, cookies ou redirecionamentos, com limites de tempo e tamanho. Somente dados normalizados chegam ao iframe e entram no DOM como texto. A busca envia o termo ao geocodificador, e a previsão usa coordenadas da cidade. A prévia usa dados de exemplo e a seção de compromissos indica que nenhuma agenda está conectada.

## Mídia da sessão do Windows

Na janela flutuante, um worker Windows consulta a sessão atual publicada por SMTC (`GlobalSystemMediaTransportControlsSessionManager`). Ele envia somente título, artista, identificador do aplicativo de origem convertido em um rótulo curto, estado de reprodução, progresso, duração, disponibilidade de controles e uma capa JPEG reduzida para 112 px e limitada a 16 KiB. Os snapshots são efêmeros, recebem uma revisão crescente e podem ser consultados no início da janela ou enviados por evento; não são persistidos.

Uma extensão WebExtensions pareada envia título, domínio, favicon PNG e, quando disponível, a capa JPEG das abas audíveis. Com permissão opcional de script e site, a extensão consulta somente as imagens da Media Session, o poster de um vídeo ativo e a imagem Open Graph quando ela descreve a mídia. O script da aba não recebe a credencial de pareamento. Abas privadas, silenciadas e páginas internas são descartadas. Endereços completos, imagens originais e HTML da página ficam fora do protocolo. O Core aceita capas de até 16 KiB e 144 × 144 px, mantém somente as últimas atualizações em memória, descarta as que expiraram e limpa o estado ao desativar o Top Notch.

Quando o player do Prime Video não oferece capa, a extensão usa a permissão de capas existente para consultar a ficha pública do item. A requisição é feita sem credenciais, referenciador ou parâmetros da URL de reprodução. O caminho contém somente o identificador validado do título. O HTML é tratado como texto limitado, e apenas imagens HTTPS do CDN do catálogo entram nessa alternativa. Uma resposta ausente ou incompatível mantém a capa neutra.

A extensão guarda uma única capa recente do Prime e a associação com a aba no armazenamento de sessão do navegador. O reaproveitamento requer o mesmo ID ou o mesmo título na mesma aba e origem. O registro expira após seis horas, fica fora do armazenamento persistente e é limpo quando as permissões são revogadas.

O endpoint aceita apenas conexões em `127.0.0.1:14781`, com um código aleatório de 256 bits validado a cada envio. O Gerenciador de Credenciais do Windows guarda o código. O IPC restringe leitura e renovação à janela principal. Uma renovação invalida as extensões pareadas. O servidor confere host e origem e limita quantidade de clientes, abas, tamanho do corpo e tempo de leitura. O PNG passa por limites de tamanho, formato e dimensões. O iframe recebe a imagem em data URL e não acessa o canal local.

Quando o navegador oferece a API de cache de favicons, a extensão pode ler a imagem em cache com a permissão específica de ícones. A leitura alternativa do endereço do ícone usa permissões de sites concedidas pelo usuário. A tela Notch consulta um estado resumido do canal por IPC restrito à janela principal. Esse resumo não inclui credenciais, endereços, títulos ou dados de imagem.

O título da aba permite preservar metadados e controles do SMTC quando a correspondência é única. Uma única aba audível sem correspondência é mostrada como sessão separada, sem controles de transporte do Windows. Títulos duplicados podem impedir a associação. Uma extensão já pareada pode influenciar a mídia mostrada pelo app.

O iframe segue sem APIs Tauri. Ele recebe o snapshot por `postMessage` da janela host e só pode solicitar `play_pause`, `previous` ou `next`; o host valida a origem e o Core exige a capability da janela do Top Notch, verifica a sessão e confere se o controle foi publicado como disponível. A capa só pode usar uma data URL JPEG curta.

Durante a reprodução, o favicon enviado pela extensão identifica a origem. Para uma aba confirmada, a capa vem dos metadados da página. O espaço de capa fica neutro quando a aba não publica uma dessas imagens. Players nativos continuam usando a miniatura do SMTC.

As transições atualizam o mesmo iframe em uma janela de tamanho fixo, limitada a 1.004 × 800 pixels CSS e ao monitor principal. A WebView pinta a superfície com transparência. O Core consulta a posição do ponteiro apenas enquanto o Top Notch está ativo e entrega cliques à janela quando o ponteiro está no retângulo medido. As coordenadas só são usadas para essa decisão, em memória. A desativação encerra o temporizador.

Risco residual: o retângulo de interação inclui margens transparentes de 16 px nas laterais para os cantos e, no painel aberto, o espaço entre o painel e a cápsula de módulos. Essas áreas podem receber cliques. Uma travessia seguida de clique antes da próxima leitura também pode usar o modo de entrada anterior.
