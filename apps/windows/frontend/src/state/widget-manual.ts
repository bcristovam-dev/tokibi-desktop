/**
 * Como configurar cada widget, em linguagem de quem nunca abriu o Tokibi.
 *
 * É a única fonte do “Como configurar” do app e de `docs/guia/`, que `tools/gerar-guia-widgets.mjs` monta a partir daqui.
 * Entre `**` vão os nomes que aparecem na tela, escritos como estão nela. Entre crases, o que a pessoa digita.
 */

/** Conta, aparelho ou tela que vários widgets usam. O passo a passo é escrito uma vez, em `MANUAL_ACCOUNTS`. */
export type ManualAccount =
  | "city" | "calendar" | "github" | "claude" | "ai" | "sessions" | "obs" | "discord" | "spotify" | "plex" | "steam" | "home"
  | "camera" | "shortcuts" | "permission" | "scripts" | "webhooks" | "rules" | "phone";

/** Passo a passo de um widget. */
export interface WidgetManual {
  /** O que fazer, na ordem. */
  steps: readonly string[];
  /** `true` quando ele já funciona ao ser colocado, e os passos só mudam detalhes. */
  alone?: boolean;
  /** O que precisa ser ligado antes, uma vez só. */
  account?: ManualAccount;
  /** Dúvidas comuns e avisos. */
  tips?: readonly string[];
}

/** Passo a passo de uma conta, um aparelho ou uma tela. */
export interface AccountManual {
  title: string;
  steps: readonly string[];
  tips?: readonly string[];
}

export const MANUAL_ACCOUNTS: Readonly<Record<ManualAccount, AccountManual>> = {
  city: {
    title: "Escolher a cidade",
    steps: ["Escreva em **Nome da cidade** e clique em **Buscar**.", "Clique na sua cidade, na lista que aparece.", "Se preferir, clique em **Localizar**, e o Tokibi acha a cidade pela internet."],
    tips: ["A cidade vale para o app inteiro: celular, placa, Notch, barra e área de trabalho."],
  },
  calendar: {
    title: "Ligar a sua agenda",
    steps: ["Clique em **Ligar o Google Agenda** ou em **Ligar o Outlook**. A página do serviço abre no navegador.", "Siga os passos que aparecem no Tokibi e copie o endereço que eles indicam.", "Pronto. O Tokibi percebe a cópia e liga a agenda sozinho."],
    tips: ["Se o botão for **Entrar com o Google** ou **Entrar com a Microsoft**, basta entrar na conta e autorizar.", "Usa iCloud, Proton ou outro serviço? Abra **Outro calendário**, cole o endereço que termina em .ics e clique em **Ligar**.", "A agenda é ligada uma vez e vale para todos os widgets. O Tokibi só lê os compromissos."],
  },
  github: {
    title: "Ligar o seu GitHub",
    steps: ["No **Painel**, clique em **Configurar** e abra **Conexões**.", "Clique em **Ligar o meu GitHub**. A página do GitHub abre com o código já copiado.", "Cole o código com Ctrl + V e autorize."],
    tips: ["Se faltar o programa oficial do GitHub, o Tokibi instala. O Windows pode pedir a sua permissão.", "O botão some quando a conta está ligada."],
  },
  claude: {
    title: "Ligar o Claude Code",
    steps: ["No **Painel**, clique em **Configurar** e abra **Conexões**.", "Clique em **Mostrar os meus limites**. O Claude Code abre em outra janela.", "Se ele pedir, entre na sua conta. Quando a tela de uso aparecer, os números vão sozinhos para o Tokibi."],
    tips: ["Se o Claude Code não estiver no PC, o Tokibi instala."],
  },
  ai: {
    title: "Ligar os seus serviços de IA",
    steps: ["No **Painel**, clique em **Configurar** e abra **Conexões**.", "**Claude:** clique em **Mostrar os meus limites** e espere a tela de uso aparecer.", "**Codex e ChatGPT:** abra o Codex neste PC e entre na sua conta.", "**Antigravity:** abra o programa neste PC, já com a sua conta.", "Em **Geral › IA & Hooks**, deixe marcados só os serviços que você usa."],
    tips: ["Um serviço sem dados mostra o motivo no próprio widget."],
  },
  sessions: {
    title: "Acompanhar as sessões ao vivo",
    steps: ["No **Painel**, clique em **Configurar** e abra **Geral › IA & Hooks**.", "Ao lado do programa que você usa, clique em **Instalar hooks**.", "Abra uma sessão nova nesse programa. Ela aparece no widget."],
    tips: ["O Tokibi guarda uma cópia do arquivo de ajustes do programa antes de mudar.", "Para desfazer, clique em **Remover Tokibi**, no mesmo lugar."],
  },
  obs: {
    title: "Ligar o OBS",
    steps: ["No OBS, abra **Ferramentas › Configurações do servidor WebSocket**, ative o servidor e copie a senha.", "No Tokibi, em **Conexão com o OBS deste PC**, cole a senha e clique em **Conectar**. O número 4455 já vem certo.", "Deixe o OBS aberto enquanto usa o widget."],
    tips: ["A conexão é feita uma vez e vale para todos os widgets do OBS.", "**Senha recusada?** Copie de novo no OBS e clique em **Conectar**."],
  },
  discord: {
    title: "Ligar o Discord",
    steps: ["Entre em discord.com/developers/applications com a sua conta e crie um aplicativo. O nome pode ser qualquer um.", "Em OAuth2, acrescente o redirecionamento `http://localhost`.", "Copie o **Client ID** e o **Client Secret** para o Tokibi e clique em **Conectar**.", "O Discord pergunta se você autoriza. Confirme."],
    tips: ["O Discord só libera esse acesso ao dono do aplicativo, por isso cada pessoa cria o seu.", "Só quer silenciar e ensurdecer? O widget **Controles do Discord** funciona sem nada disso."],
  },
  spotify: {
    title: "Ligar o Spotify",
    steps: ["Entre em developer.spotify.com com a sua conta Premium e crie um aplicativo.", "Nele, cadastre o endereço de retorno `http://127.0.0.1:8888/callback`.", "Copie o **Client ID** para o Tokibi e clique em **Conectar**.", "Autorize no navegador."],
    tips: ["O Spotify exige conta Premium e pede uma nova autorização a cada seis meses.", "Para ver a música, a capa e os botões, use o **Tocando agora**. Ele não precisa de conta."],
  },
  plex: {
    title: "Ligar o Plex",
    steps: ["Clique em **Entrar no Plex**. A página do Plex abre no navegador.", "Entre na sua conta e volte ao Tokibi.", "Deixe o player do Plex aberto."],
  },
  steam: {
    title: "Ligar a Steam",
    steps: ["Entre em steamcommunity.com/dev/apikey e crie a sua chave gratuita.", "Cole em **Chave da Web API** e clique em **Conectar**. O campo do perfil pode ficar vazio.", "Na privacidade do seu perfil da Steam, deixe a lista de amigos pública."],
    tips: ["**A Steam recusou a chave?** Copie de novo e confira se não sobrou espaço no fim."],
  },
  home: {
    title: "Ligar o Home Assistant",
    steps: ["No Home Assistant, abra o seu perfil e a aba Segurança. Crie um token de longa duração e copie.", "No Tokibi, escreva o endereço do Home Assistant, cole o token e clique em **Conectar**.", "Clique em **Mostrar as entidades da casa** e marque o que deve aparecer."],
  },
  camera: {
    title: "Cadastrar uma câmera",
    steps: ["Procure no aplicativo ou no manual da câmera o endereço de vídeo dela. Ele começa com `rtsp://` ou `http://`.", "No Tokibi, escreva um nome, como Garagem, cole o endereço e clique em **Guardar**.", "Marque a câmera na lista."],
    tips: ["O endereço fica cifrado neste PC.", "Endereços que começam com `rtsp://` precisam do programa ffmpeg instalado."],
  },
  shortcuts: {
    title: "Criar um atalho",
    steps: ["No **Painel**, clique em **Configurar** e abra **Atalhos**.", "Clique em **Novo atalho**.", "Em **O que ele faz**, escolha entre abrir um programa, abrir um site, controlar o PC ou apertar teclas. O campo de baixo muda conforme a escolha.", "Escolha o programa na lista, escreva o site, escolha o comando ou marque as teclas.", "Escreva um **Nome** e clique em **Testar** para ver se funciona. Depois, clique em **Salvar**."],
    tips: ["O atalho vale para todos os widgets de atalho.", "**Ou comece de um modelo** já preenche tudo.", "Se o programa não estiver na lista, abra o menu Iniciar e veja se ele aparece lá. A lista mostra os mesmos programas."],
  },
  permission: {
    title: "Dar a permissão",
    steps: ["Clique em **Abrir permissões**, no aviso laranja do widget. Ela também fica em **Configurar › Conexões**, em **Permissões do PC**.", "Marque a permissão que ele pede.", "Clique em **Salvar**."],
    tips: ["As permissões começam desligadas, para ninguém comandar o seu PC sem você querer."],
  },
  scripts: {
    title: "Autorizar um script",
    steps: ["Clique em **Autorizar um script** e escolha o arquivo na janela do Windows. Servem .bat, .cmd e .ps1.", "Marque o script na lista do widget.", "Ligue **Permitir executar por este cartão** e clique em **Salvar**."],
    tips: ["Se o arquivo mudar, ele para de rodar até você autorizar de novo.", "Autorize só arquivos que você conhece. Um script pode mudar coisas no PC."],
  },
  webhooks: {
    title: "Enviar dados de outro programa",
    steps: ["Isto é para quem já usa automações ou sabe programar.", "No **Painel**, clique em **Configurar** e abra **Webhooks**.", "Copie um dos exemplos prontos e use no seu programa ou script."],
  },
  rules: {
    title: "Criar uma regra",
    steps: ["No **Painel**, clique em **Configurar** e abra **Regras**.", "Clique em **Nova regra** e escolha um dos modelos.", "Ajuste o que ela faz e clique em **Salvar**."],
  },
  phone: {
    title: "Conectar o celular",
    steps: ["No **Painel**, clique em **Configurar** e abra **Webhooks**.", "Em **Conectar celular pelo Wi-Fi**, clique em **Ligar agora**.", "Escolha **Android** ou **iPhone ou navegador**.", "Clique em **Mostrar QR Code** e aponte a câmera do celular."],
    tips: ["O celular e o PC precisam estar na mesma rede Wi-Fi.", "Se o Windows perguntar sobre o Firewall, permita o Tokibi em redes privadas.", "No Android, o cabo USB também serve, em **Configurar › Geral › Dispositivos**."],
  },
};

/** Monta uma entrada que precisa de um passo da pessoa. @param steps Passos. @param more Conta e avisos. */
const needs = (steps: readonly string[], more: Omit<WidgetManual, "steps"> = {}): WidgetManual => ({ steps, ...more });
/** Monta uma entrada que funciona sozinha. @param steps Ajustes opcionais. @param more Conta e avisos. */
const alone = (steps: readonly string[] = [], more: Omit<WidgetManual, "steps" | "alone"> = {}): WidgetManual => ({ steps, alone: true, ...more });

const OBS_CONTROL = "Para usar os botões, ligue **Permitir controlar o OBS por este cartão**.";
const PICK_DEVICE = "Em **Dispositivo**, escolha outro aparelho. Sem escolha, vale o padrão do Windows.";
const PICK_PLAYER = "Em **Player**, escolha qual programa ele comanda. O programa precisa estar aberto para entrar na lista.";
const PICK_SHORTCUTS = "Marque os atalhos que devem aparecer. Sem nada marcado, aparecem todos os que servem.";
const AI_PROVIDERS = "Em **Provedores do cartão**, marque os serviços que você usa.";

/** Cartões do Painel, no celular e na placa, pelo tipo do catálogo. */
export const WIDGET_MANUAL: Readonly<Record<string, WidgetManual>> = {
  // Tempo
  clock: alone(["Escolha o que aparece junto da hora: **Data**, **Clima atual** e a **Linha de status**, com PC, bateria e IA.", "Para o clima aparecer, escolha a sua cidade."], { account: "city" }),
  analog: alone(["Para ver a hora de outro lugar, escolha em **Cidade**.", "**Rótulo** é o nome embaixo do relógio. Ele acompanha a cidade, e você pode escrever outro.", "**Ponteiro dos segundos** e **Números** mudam o mostrador."]),
  worldclock: needs(["Abra **Acrescentar uma cidade** e escolha os lugares que você quer ver.", "Para tirar um, clique no ✕ ao lado do nome."], { tips: ["Cabem até 12 cidades. Em um bloco pequeno, 2 ou 4 ficam mais fáceis de ler."] }),
  calendar: alone(["**Iniciar semana na segunda-feira** muda o primeiro dia da semana."], { tips: ["Para ver os seus compromissos, use o widget **Agenda**."] }),
  agenda: needs(["Ligue a sua agenda, como está abaixo.", "Em **Dias à frente**, escolha até quando ele mostra os compromissos.", "Para entrar em uma reunião por ele, ligue **Permitir abrir a reunião no PC**."], { account: "calendar", tips: ["Para mostrar só alguns calendários, marque os que interessam em **Calendários mostrados**."] }),
  nextup: needs(["Ligue a sua agenda, como está abaixo.", "Para entrar na reunião por ele, ligue **Permitir abrir a reunião no PC**."], { account: "calendar", tips: ["Para seguir só alguns calendários, marque em **Calendários mostrados**."] }),
  progress: alone(["Desligue **Exibir barra de progresso do ano** ou **Mostrar porcentagens numéricas** se quiser menos informação."]),
  countdown: needs(["Em **Rótulo**, escreva o que você está esperando, como Férias.", "Em **Data e hora**, escolha o dia no calendário."], { tips: ["Sem data, ele conta até o próximo Ano-Novo."] }),
  pomodoro: alone(["Escolha os **Minutos de foco** e os **Minutos de pausa**.", "Em **Pausa longa a cada N sessões**, escreva quantos focos vêm antes de uma pausa maior. Com 0, ela não acontece.", "Ligue **Tocar alerta ao concluir etapa** para ouvir um aviso."], { tips: ["**Sequência personalizada** é para um ritmo só seu. Clique em **+ Próxima etapa** para somar focos e pausas, ou escolha uma pronta em **+ Usar um pronto…**."] }),
  timer: alone(["Em **Tempos prontos**, mude os minutos, tire os que não usa ou clique em **+ Outro tempo**. Cada um vira um botão.", "**Rótulo** e **Cor** mudam a aparência."]),
  stopwatch: alone(["**Exibir décimos de segundo** deixa a contagem mais precisa."]),
  wordclock: alone(["**Arredondar para múltiplos de 5 minutos** troca “dez e treze” por “dez e quinze”."]),
  // Clima
  weather: needs(["Escolha a sua cidade.", "Ligue ou desligue a sensação térmica e a máxima e a mínima do dia."], { account: "city" }),
  forecast: needs(["Escolha a sua cidade.", "Em **Intervalo**, escolha entre as próximas horas e os próximos dias."], { account: "city" }),
  sun: needs(["Escolha a sua cidade.", "**Mostrar duração da luz do dia** e **Incluir fase lunar resumida** podem ser desligados."], { account: "city" }),
  air: needs(["Escolha a sua cidade.", "**Mostrar umidade** pode ser desligado."], { account: "city" }),
  moon: alone(["**Exibir idade lunar em dias** mostra há quantos dias foi a lua nova."], { tips: ["Não precisa de cidade."] }),
  // Computador
  stat: alone(["Em **Métrica**, escolha o que ele mede, como processador, memória ou placa de vídeo."]),
  gauge: alone(["Em **Métrica**, escolha o que o anel mede."]),
  chart: alone(["Em **Série**, marque uma ou mais leituras. Cada uma vira uma linha do gráfico."]),
  meters: alone(["Em **O que mostrar**, marque a memória, a memória de vídeo e os discos que interessam. Com **Tudo**, aparecem todos."], { tips: ["Um disco externo desconectado some do widget e volta quando for ligado."] }),
  gpu: alone(["Se o PC tiver mais de uma placa, escolha em **Placa de vídeo**."]),
  topprocs: alone(["Em **Ordenar por**, escolha o que põe um programa no topo da lista."]),
  processes: alone(["Para fechar programas por ele, dê a permissão, como está abaixo.", "Em **Ao fechar um programa**, escolha entre pedir para fechar e encerrar na hora."], { account: "permission", tips: ["Encerrar na hora não salva o que está aberto no programa."] }),
  media: alone(["Toque uma música ou um vídeo no PC. A capa e os botões aparecem sozinhos.", "**Mostrar jogo da Steam quando não houver música tocando** aproveita o espaço quando nada toca."]),
  lyrics: needs(["Ligue **Buscar letras no LRCLIB**. O Tokibi envia o título e o artista a esse serviço gratuito.", "Toque uma música no PC."], { tips: ["**A letra está fora do tempo?** Mude **Ajuste de tempo em ms**. Com 500, a linha aparece meio segundo antes."] }),
  volume: alone(["Em **Dispositivo**, escolha outra saída de som, como o fone. Sem escolha, ele controla o volume do PC."]),
  spectrum: alone(["Ele se mexe com o som que toca no PC.", "**Barras**, **Cores** e **Barras segmentadas** mudam o desenho."]),
  shortcuts: needs(["Crie os seus atalhos, como está abaixo.", PICK_SHORTCUTS, "**Colunas** define quantas teclas cabem por linha."], { account: "shortcuts" }),
  button: needs(["Crie um atalho, como está abaixo.", "Em **Atalho**, escolha o que a tecla faz."], { account: "shortcuts" }),
  trackpad: needs(["Dê a permissão de mouse, como está abaixo.", "Nas opções do widget, ligue **Permitir controlar o mouse pelo telefone** e salve.", "No celular, passe o dedo para mover o ponteiro. Um toque clica, e dois dedos rolam a página."], { account: "permission", tips: ["Ponteiro lento ou rápido demais? Mude **Sensibilidade do ponteiro**."] }),
  docker: needs(["Abra o Docker Desktop ou o Podman neste PC.", "Para ligar e desligar containers por ele, ligue **Permitir iniciar, parar e reiniciar**."], { tips: ["Este widget é para quem já usa containers."] }),
  discord: needs(["Ligue o Discord, como está abaixo, e deixe o aplicativo dele aberto no PC.", "Para usar os botões pelo celular, ligue **Permitir silenciar, ensurdecer, sair e entrar pelo telefone**."], { account: "discord" }),
  steam: needs(["Ligue a Steam, como está abaixo.", "Em **Ordenar por**, escolha quem aparece primeiro."], { account: "steam" }),
  "steam-activity": needs(["Ligue a Steam, como está abaixo.", "Em **Eventos mostrados**, escolha entre jogos, entradas e saídas ou tudo."], { account: "steam", tips: ["A lista começa vazia e se enche enquanto o Tokibi está aberto."] }),
  "steam-playing": alone(["Abra um jogo pela Steam. O widget percebe sozinho.", "Em **Quando nenhum jogo estiver em execução**, escolha o que ele mostra.", "Para abrir jogos por ele, ligue **Permitir abrir jogo selecionado com 1 clique pelo card**."]),
  "steam-library": alone(["Em **Jogos favoritos**, escolha os jogos na lista. Eles aparecem primeiro, na ordem que você deixar.", "Para abrir jogos por ele, ligue **Permitir abrir jogos**."]),
  apps: needs(["Ligue **Permitir abrir aplicativos por este cartão**.", "Em **Aplicativos mostrados primeiro**, escolha os seus preferidos na lista de programas deste PC."], { tips: ["Com **Perguntar antes de abrir** ligado, o primeiro toque escolhe e o segundo abre."] }),
  obs: needs(["Ligue o OBS, como está abaixo.", OBS_CONTROL], { account: "obs", tips: ["Entrar e sair do ar pede um segundo toque."] }),
  "app-console": alone(["Deixe **Enviar teclas para o computador** ligado.", "Use um programa no PC. As teclas mudam conforme o que está na frente, como um navegador ou um editor."]),
  dictate: needs(["Dê a permissão de mouse e ditado, como está abaixo.", "Nas opções do widget, ligue **Digitar o texto no computador** e salve.", "No PC, clique onde o texto deve entrar. No celular, toque e fale."], { account: "permission" }),
  command: needs(["Autorize um script, como está abaixo.", "Em **A cada (segundos)**, escolha de quanto em quanto tempo ele roda.", "O widget mostra o que o script escreve."], { account: "scripts" }),
  battery: alone(["Em **Aparelho**, escolha entre o celular, este PC e os aparelhos sem fio que informam a carga ao Windows.", "Para ver o celular, instale o aplicativo Tokibi no Android e conecte, como está abaixo."], { account: "phone", tips: ["Para ver todos os aparelhos juntos, use o widget **Baterias de dispositivos**.", "No iPhone, o navegador não informa a bateria."] }),
  batteries: alone(["Ligue fones, mouses e outros aparelhos ao Bluetooth do PC. Os que informam a carga aparecem sozinhos.", "Em **Baixo abaixo de (%)**, escolha quando a carga fica em destaque."]),
  chargecare: alone(["Em **Carregar abaixo de (%)** e **Tirar do carregador acima de (%)**, escolha a faixa que você quer manter."]),
  onair: alone(["Em **Acender por**, escolha entre o microfone, a câmera ou os dois.", "Em **Texto**, escreva o que o aviso diz."]),
  rules: needs(["Crie uma regra, como está abaixo.", "O widget mostra cada regra e pausa todas por 1 hora."], { account: "rules" }),
  // IA e código
  quotas: needs(["Ligue os seus serviços, como está abaixo.", AI_PROVIDERS, "Com muitos serviços, deixe **Alternar provedores automaticamente** ligado."], { account: "ai" }),
  codexbar: needs(["Ligue os seus serviços, como está abaixo.", AI_PROVIDERS, "**Incluir cartão de visão geral** acrescenta um resumo de todos."], { account: "ai" }),
  quotaring: needs(["Ligue o seu serviço, como está abaixo.", "Em **Provedor** e **Limite**, escolha o que o anel mostra."], { account: "ai" }),
  sessions: needs(["Ligue o acompanhamento, como está abaixo.", "Em **Programas**, marque os que interessam. Com **Tudo**, aparecem todos.", "**Esconder sessões ociosas** deixa só as que estão trabalhando ou esperando você."], { account: "sessions" }),
  github: needs(["Ligue o seu GitHub, como está abaixo.", "Em **O que mostrar**, escolha entre as revisões, os seus pull requests ou os dois.", "Em **Repositórios**, marque só os que interessam."], { account: "github" }),
  "workflow-runner": needs(["Ligue o seu GitHub, como está abaixo.", "Escreva o repositório no formato dono/repositório e clique em **Mostrar workflows**.", "Marque os que devem aparecer.", "Para iniciar um deles, ligue **Permitir iniciar workflows**."], { account: "github" }),
  // Pessoal
  note: needs(["Escreva em **Texto** e escolha a **Cor**."]),
  checklist: needs(["Em **Origem**, escolha entre uma **Lista própria** e as tarefas de **Rotinas**.", "Na lista própria, escreva uma tarefa por linha em **Itens da lista própria**.", "Toque em uma tarefa para marcar como feita."], { tips: ["Com **Desmarcar lista própria todo dia**, a lista recomeça a cada dia."] }),
  counter: alone(["Em **Rótulo**, escreva o que você está contando.", "**Passo** é quanto cada toque soma.", "**Começar do zero todo dia** zera a conta à meia-noite."]),
  breathe: alone(["Em **Padrão**, escolha o ritmo da respiração.", "Toque no widget para começar e para parar."]),
  quote: alone(["Em **Suas próprias frases**, clique em **+ Nova frase** e escreva a frase e o autor. Sem frases suas, ele usa as prontas.", "**Trocar a cada (minutos)** define o tempo de cada uma."]),
  label: needs(["Em **Texto**, escreva o título. Ele serve para separar grupos de widgets na página."]),
  photos: needs(["Em **Pasta de fotos**, clique em **Escolher pasta**.", "**Próxima foto a cada (segundos)** define o tempo de cada foto.", "**Aleatório** embaralha a ordem."], { tips: ["Só a pasta que você escolher é lida."] }),
  pcswitch: needs(["Conecte o celular a cada PC, como está abaixo.", "No aplicativo Android, toque no PC que você quer comandar."], { account: "phone" }),
  companion: alone(["O personagem e a roupa são escolhidos em **Configurar › Geral › Companion**.", "**Dançar quando houver música** e **Mostrar estado ativo** podem ser desligados."]),
  // Web e dados
  ha: needs(["Ligue o Home Assistant, como está abaixo.", "Para ligar e desligar coisas pelo widget, ligue **Permitir comandar pelas telas**."], { account: "home", tips: ["Fechaduras e portões pedem um segundo toque."] }),
  push: needs(["Envie um valor de outro programa, como está abaixo.", "Em **Chave**, escreva o nome que você usou no envio. Vazia, ela mostra o envio mais recente.", "Em **Estilo**, escolha como o valor aparece."], { account: "webhooks" }),
  inbox: needs(["Os avisos chegam de uma regra do Tokibi ou de outro programa. A regra é o jeito mais fácil, como está abaixo.", "Em **Quais avisos**, escolha entre todos, só atenção e erro ou só erro."], { account: "rules" }),
  feeds: needs(["Em **Sites**, escreva o endereço de um site, como tecnoblog.net, e clique em **Procurar**.", "Clique no resultado para pôr na lista. Repita para cada site. Também dá para escolher em **+ Usar um pronto…**.", "Para ler no PC ao tocar, ligue **Abrir artigos no navegador do PC ao tocar**."], { tips: ["Se a busca não achar nada, procure no rodapé do site um endereço com o nome RSS e use **+ Escrever um endereço**."] }),
  hackernews: alone(["Em **Ordem das notícias**, escolha entre as mais votadas e as mais novas.", "Para ler no PC ao tocar, ligue **Abrir artigos no navegador do PC ao tocar**."]),
  exchange: alone(["Em **Ver preços em**, escolha a sua moeda.", "Em **Moedas**, marque as que você quer acompanhar."]),
  crypto: alone(["Em **Moedas**, marque as que você quer acompanhar.", "Em **Moeda**, escolha em que dinheiro o preço aparece."]),
  image: needs(["Em **Endereço da imagem**, cole um endereço que começa com `https://` e abre direto a imagem.", "**Recarregar a cada** serve para imagens que mudam, como a de uma previsão."], { tips: ["No navegador, clique na imagem com o botão direito e copie o endereço dela."] }),
  camera: needs(["Cadastre a câmera, como está abaixo.", "**Segundos entre as imagens** define de quanto em quanto tempo ela muda."], { account: "camera" }),
  html: needs(["Este widget é para quem sabe HTML.", "Escreva o código no campo. Ele roda isolado, sem acesso à internet."]),
  // Layout
  stack: needs(["Escolha um widget na lista e clique em **Incluir camada**.", "Use as setas para mudar a ordem e o ✕ para tirar.", "**Intervalo de rotação em segundos** define quando ele troca sozinho. Com 0, você troca pelos botões."], { tips: ["Cada widget da pilha tem as próprias opções, logo abaixo do nome."] }),
  pagebuttons: alone(["Em **Páginas exibidas**, marque as que viram botão. Sem nada marcado, aparecem todas."]),
  // Som
  "audio-mixer": alone(["Abra um programa com som. Ele entra na lista com o próprio volume.", "Em **Aplicativo**, escolha um só, se quiser."]),
  "app-volume": alone(["Em **Aplicativo**, escolha o programa que ele controla. Sem escolha, vale o que estiver tocando."], { tips: ["O programa precisa estar com som aberto para entrar na lista."] }),
  "device-volume": alone([PICK_DEVICE]),
  "audio-balance": alone([PICK_DEVICE, "Arraste os dois controles para dar mais som a um lado."]),
  "audio-meter": alone(["Em **Dispositivo**, escolha uma saída. Sem escolha, aparecem todas."]),
  "panic-mute": alone(["Um toque silencia todas as saídas e os microfones. Outro toque devolve tudo como estava."]),
  microphone: alone([PICK_DEVICE]),
  "audio-inputs": alone(["Toque em um microfone para ele virar o padrão do Windows.", "**Função de áudio do Windows** define se a troca vale para tudo ou só para chamadas."], { tips: ["Em **Apelidos dos dispositivos**, escreva um nome curto para cada aparelho, como Fone ou Caixa de som."] }),
  "audio-outputs": alone(["Toque em uma saída para o som passar a sair por ela.", "**Função de áudio do Windows** define se a troca vale para tudo ou só para chamadas."], { tips: ["Em **Apelidos dos dispositivos**, escreva um nome curto para cada aparelho, como Fone ou Caixa de som."] }),
  "push-to-talk": alone([PICK_DEVICE, "Segure o botão para falar. Ao soltar, o microfone volta a fechar."]),
  "audio-profiles": alone(["Deixe o som do PC como você gosta e clique em **Perfil com o som de agora**.", "Dê um nome ao perfil e ajuste o volume da saída e do microfone.", "Clique em **Aplicar** para experimentar e depois em **Salvar**."], { tips: ["Os quatro perfis prontos podem ser renomeados e tirados."] }),
  "audio-ducking": alone(["Em **Volume atenuado**, escolha quanto do som sobra enquanto você fala. Com 25, a música fica em um quarto do volume."]),
  "audio-routing": alone(["Escolha um programa no widget. Solo silencia os outros, e Foco só abaixa o volume deles."]),
  soundboard: alone(["Clique em **Escolher arquivos de som** e escolha os seus na janela do Windows.", "Dê um nome a cada um e clique em **Ouvir** para experimentar."], { tips: ["Se mudar um arquivo de pasta, escolha de novo.", "Tocar outra vez em um som que ainda soa faz ele parar."] }),
  "pc-listen": needs(["Ligue **Permitir ouvir o som deste PC por este cartão** e salve.", "No celular, toque no widget para começar a ouvir.", "Se o som falhar, escolha a qualidade **Leve**."], { tips: ["O celular recebe tudo o que sai pela caixa de som, inclusive chamadas e avisos."] }),
  // Mídia
  "media-sources": alone(["Toque em um programa para os widgets de mídia seguirem só ele. Sem escolha, vale o que estiver tocando."]),
  "media-remote": alone([PICK_PLAYER]),
  "media-seek": alone([PICK_PLAYER, "Arraste a barra para ir a outro ponto da música ou do vídeo."]),
  "media-modes": alone([PICK_PLAYER], { tips: ["Alguns programas não aceitam aleatório ou repetir. Nesse caso, o botão fica apagado."] }),
  "media-sleep": alone([PICK_PLAYER, "Em **Minutos**, escolha quando a música para. O volume abaixa aos poucos no fim."]),
  "media-queue": needs(["Ligue o Spotify, como está abaixo.", "Para trocar de faixa por ele, ligue **Permitir trocar de faixa por este cartão**."], { account: "spotify" }),
  "media-favorites": needs(["Ligue o Spotify, como está abaixo.", "Para salvar músicas por ele, ligue **Permitir salvar e remover músicas**."], { account: "spotify" }),
  "plex-queue": needs(["Ligue o Plex, como está abaixo.", "Se houver mais de um player, escolha qual seguir em **Player**. A lista mostra os que estão abertos.", "Para trocar de faixa, ligue **Permitir trocar de faixa por este cartão**."], { account: "plex" }),
  "plex-playlists": needs(["Ligue o Plex, como está abaixo, e salve a página.", "Em **Playlists mostradas**, marque as que interessam.", "Para tocar por ele, ligue **Permitir tocar playlists por este cartão**."], { account: "plex" }),
  playlists: needs(["Crie um atalho com o link da sua playlist, como está abaixo.", "Marque a playlist em **Atalhos de playlist**."], { account: "shortcuts" }),
  radio: needs(["Em **Estações**, escreva o nome da rádio e clique em **Procurar**. Se preferir, clique em **Mais ouvidas no Brasil**.", "Clique na rádio para pôr na lista.", "Salve e toque na rádio, no widget, para ouvir no PC."], { tips: ["Se a rádio não aparecer na busca, use **+ Escrever um endereço** com o endereço direto do som. Ele costuma terminar em .mp3 ou .aac."] }),
  // Tela, energia e janelas
  brightness: alone(["Em **Dispositivo**, escolha uma tela. Sem escolha, ele controla todas."], { tips: ["**O monitor não aparece?** No menu do próprio monitor, ligue a opção DDC/CI."] }),
  "display-profiles": alone(["Deixe o brilho como você gosta e clique em **Cena com o brilho de agora**.", "Dê um nome à cena e clique em **Aplicar** para experimentar."]),
  "power-plans": needs(["Dê a permissão, como está abaixo.", "Toque em um plano para usar."], { account: "permission" }),
  "system-keys": needs(["Dê a permissão, como está abaixo.", "Um toque bloqueia o PC ou apaga as telas."], { account: "permission" }),
  "power-controls": needs(["Dê a permissão, como está abaixo.", "Suspender, reiniciar e desligar pedem um segundo toque, e você tem 10 segundos para cancelar."], { account: "permission" }),
  desktops: alone(["Os botões trocam de área de trabalho virtual no Windows."]),
  "window-layouts": alone(["Deixe na frente a janela que você quer encaixar.", "Toque em uma metade, em um canto ou no centro."]),
  presentation: alone(["Abra a apresentação no PC e deixe na frente.", "Os botões passam os slides."]),
  // Atalhos e textos
  "app-dock": needs(["Crie atalhos para os seus programas e sites, como está abaixo.", PICK_SHORTCUTS], { account: "shortcuts" }),
  hotkeys: needs(["Crie um atalho com a combinação de teclas, como está abaixo.", PICK_SHORTCUTS], { account: "shortcuts" }),
  "macro-pad": needs(["Crie atalhos que apertam teclas ou controlam o PC, como está abaixo.", PICK_SHORTCUTS], { account: "shortcuts" }),
  "project-launcher": needs(["Crie atalhos para os seus programas e projetos, como está abaixo.", PICK_SHORTCUTS], { account: "shortcuts" }),
  snippets: needs(["Preencha **Nome do trecho** e **Texto que será digitado** e clique em **Guardar trecho**.", "Marque o trecho na lista.", "Ligue **Permitir digitar por este cartão** e salve.", "No PC, clique onde o texto deve entrar e toque no trecho."], { tips: ["O texto fica cifrado neste PC. O celular recebe só o nome."] }),
  "script-pad": needs(["Autorize os seus scripts, como está abaixo.", "Na placa, as teclas só aparecem com **Pedir segundo toque** desligado."], { account: "scripts" }),
  "task-runner": alone(["Ele roda só as tarefas do código do Tokibi. Para as suas, use o **Pad de scripts**."]),
  "dev-servers": alone(["Mostra se o celular consegue chegar ao PC, pelo cabo ou pelo Wi-Fi.", "O botão liga e desliga o acesso pela rede."]),
  services: needs(["Clique em **Mostrar os serviços do PC** e marque os que interessam.", "Para iniciar e parar, ligue **Permitir iniciar, parar e reiniciar**."], { tips: ["Quase todos os serviços só obedecem com o Tokibi aberto como administrador. Sem isso, o widget avisa."] }),
  "focus-profile": alone(["Toque em um perfil para usar no próximo Pomodoro.", "Em **Perfis**, mude os nomes e os minutos ou clique em **+ Novo perfil**."]),
  // Reuniões
  "meeting-controls": alone(["Entre na reunião pelo PC.", "Em **Reunião controlada**, escolha o programa, ou deixe no automático.", "Em **Botões**, marque os que você usa."], { tips: ["No Google Meet, a aba da reunião precisa estar na frente no navegador."] }),
  "discord-controls": alone(["Deixe o Discord aberto no PC. Os botões já funcionam.", "Para o widget mostrar se você está mudo, ligue o Discord, como está abaixo."], { account: "discord" }),
  "meeting-profile": alone(["Escolha o que acontece ao começar: o microfone, o volume e a pausa da música.", "Antes da reunião, toque em **Começar**. No fim, toque em **Encerrar**, e tudo volta como estava.", "Para ele abrir a reunião sozinho, ligue **Abrir a reunião da agenda** e a sua agenda."], { account: "calendar" }),
  "meeting-status": alone(["Mostra sozinho quando o microfone ou a câmera está em uso."]),
  "meeting-timer": alone(["Em **Duração prevista (minutos)**, escreva o tempo da reunião. O que passar disso fica em destaque."], { tips: ["Dois widgets com o mesmo texto em **Nome da contagem** contam juntos."] }),
  // OBS
  "obs-mixer": needs(["Ligue o OBS, como está abaixo.", OBS_CONTROL], { account: "obs" }),
  "obs-scenes": needs(["Ligue o OBS, como está abaixo.", OBS_CONTROL], { account: "obs" }),
  "obs-sources": needs(["Ligue o OBS, como está abaixo.", OBS_CONTROL], { account: "obs" }),
  "obs-recording": needs(["Ligue o OBS, como está abaixo.", OBS_CONTROL], { account: "obs", tips: ["Entrar e sair do ar pede um segundo toque."] }),
  "obs-replay": needs(["Ligue o OBS, como está abaixo.", OBS_CONTROL], { account: "obs", tips: ["O replay precisa estar ativado nas configurações de saída do OBS."] }),
  "obs-transition": needs(["Ligue o OBS, como está abaixo.", OBS_CONTROL], { account: "obs" }),
  "obs-camera": needs(["Ligue o OBS, como está abaixo.", OBS_CONTROL], { account: "obs" }),
  // Estúdio
  "external-mixer": needs(["Este widget é para quem usa mesa de som com MIDI ou OSC.", "Em **Enviar por**, escolha o tipo e, depois, a saída ou o destino.", "Em **Controles**, clique em **+ Novo controle** e preencha o nome e o número ou o endereço, que estão no manual da mesa."]),
  "midi-pad": needs(["Este widget é para quem usa programas de música com MIDI.", "Em **Saída MIDI**, escolha para onde os botões enviam.", "Em **Pads**, clique em **+ Novo pad** e escolha a nota, o controle ou o programa. Para uma bateria, escolha **Bateria com 8 pads** em **+ Usar um pronto…**."]),
  "osc-pad": needs(["Este widget é para quem usa programas que recebem OSC.", "Em **Destino**, escreva o endereço, como `192.168.0.10:9000`.", "Em **Pads**, clique em **+ Novo pad** e preencha o nome e o endereço OSC, como `/cena/1`."]),
};

/** Onde a cidade é escolhida nos widgets do computador. */
const AREA_CITY = "Escreva em **Nome da cidade** e clique em **Buscar**, ou clique em **Usar a minha localização aproximada**.";
const AREA_CALENDAR = "Clique em **Ligar o Google Agenda** ou em **Ligar o Outlook** e siga os passos que aparecem. A agenda entra sozinha.";
const AREA_TASK = "Escreva em **Nova tarefa para hoje** e clique em **Adicionar**. As tarefas são as mesmas da tela **Rotinas**.";
const AREA_GITHUB = "Clique em **Ligar o meu GitHub**. O código já vai copiado: cole na página que abriu e autorize.";

/** Widgets da barra de tarefas e da área de trabalho, pelo id do catálogo do computador. */
export const DESKTOP_MANUAL: Readonly<Record<string, WidgetManual>> = {
  shortcut: needs(["Em **O que abrir**, escolha um programa deste PC ou um atalho do Painel.", "Para um site, escreva o endereço no campo de baixo e clique em **Usar site**."]),
  apps: needs(["De **App 1** a **App 4**, escolha o que cada espaço abre.", "Para um site, escreva o endereço no campo de baixo e clique em **Usar site**."]),
  favs: needs(["Clique em **Escolher pastas** ou solte as pastas em cima do widget.", "Para tirar uma, clique no × ao lado do nome. A pasta não é apagada."]),
  recent: alone([], { tips: ["**Ficou vazio?** Clique em **Abrir a opção no Windows** e ligue a que mostra os arquivos recentes."] }),
  shelf: needs(["Clique em **Escolher arquivos** ou solte os arquivos em cima do widget.", "Para tirar um, clique no × ao lado do nome. O arquivo não é apagado."]),
  clock: alone(),
  analog: alone(),
  world: needs(["De **Cidade 1** a **Cidade 4**, escolha os lugares que você quer ver."]),
  stopw: alone(["Um clique inicia e pausa. O botão direito zera."]),
  timer: alone(["Com ele parado, gire a roda do mouse em cima para mudar os minutos.", "Um clique inicia e pausa. O botão direito recomeça."]),
  pomo: alone(["Um clique inicia e pausa. O botão direito recomeça."]),
  count: needs(["Em **Nome**, escreva o que você está esperando, como Férias.", "Em **Data**, escolha o dia no calendário."]),
  prog: alone(),
  date: alone([], { tips: ["Na barra, um clique abre o mês inteiro."] }),
  cal: alone([`Para marcar os dias com compromisso, ligue a sua agenda. ${AREA_CALENDAR}`]),
  next: needs([AREA_CALENDAR], { tips: ["Quando a reunião tem link, o botão **Entrar** aparece 15 minutos antes."] }),
  dateev: needs([AREA_CALENDAR]),
  dateag: needs([AREA_CALENDAR]),
  nexttask: needs([AREA_TASK, "Clique na bolinha para marcar como feita."]),
  tasks: needs([AREA_TASK, "Clique em uma tarefa para marcar como feita."]),
  counter: needs([AREA_TASK]),
  note: needs(["Escreva em **Texto** e escolha a **Cor**."], { tips: ["A nota fica guardada só neste PC."] }),
  media: alone(["Toque uma música ou um vídeo no PC. A capa e os botões aparecem sozinhos."]),
  bat: alone([], { tips: ["Serve para notebooks. Em um PC de mesa, ele avisa que não há bateria."] }),
  sys: alone(),
  net: alone(),
  disks: alone(),
  picker: alone(["Clique em **Pegar cor da tela** e, em 3 segundos, aponte o cursor para a cor.", "Clique em uma cor guardada para copiar o código dela."]),
  clip: alone(["Copie um texto. Ele entra na lista sozinho.", "Clique em um item para copiar de novo."], { tips: ["Os textos ficam só na memória, por 30 minutos."] }),
  emoji: needs(["Em **Emojis**, cole ou digite até 8. No Windows, a tecla Windows com o ponto abre a lista de emojis.", "No widget, clique em um para copiar."]),
  shots: alone(["Clique em **Capturar tela** para recortar um pedaço da tela.", "Clique em uma captura para abrir."]),
  water: alone(["Um clique soma um copo. O botão direito tira um."]),
  conv: needs(["Em **Medida**, escolha o que converter, como peso, temperatura ou moeda.", "Em **De** e **Para**, escolha as unidades.", "No widget, um clique muda o valor e o botão direito troca os lados."]),
  kbd: alone(["Em **Duração da trava**, escolha por quanto tempo o teclado fica travado.", "Clique no widget para travar e clique de novo para destravar."]),
  pet: alone(["O bichinho é o mesmo de **Painel › Pet**, com a forma que ele tem lá."]),
  claude: needs(["Clique em **Mostrar os meus limites**. O Claude Code abre em outra janela.", "Se ele pedir, entre na sua conta. Quando a tela de uso aparecer, os números vêm sozinhos."]),
  prs: needs([AREA_GITHUB]),
  waiting: needs([AREA_GITHUB]),
  contrib: needs([AREA_GITHUB]),
  wnow: needs([AREA_CITY]),
  wcond: needs([AREA_CITY]),
  wfore: needs([AREA_CITY]),
};
