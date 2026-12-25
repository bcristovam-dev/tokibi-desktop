/**
 * Catálogo dos widgets do Tokibi para a barra de tarefas e para a área de trabalho.
 *
 * Os dados seguem o preview aprovado (Catálogo de 42 widgets). O catálogo só descreve cada widget;
 * quem desenha e atualiza o conteúdo são os módulos `bar-widgets.ts` (barra) e, depois, a camada da área.
 */

/** Categorias exibidas na Galeria, na ordem em que aparecem. */
export const WIDGET_CATEGORIES = [
  { id: "apps", label: "Apps e arquivos" },
  { id: "relogios", label: "Relógios" },
  { id: "calendario", label: "Calendário" },
  { id: "tarefas", label: "Tarefas" },
  { id: "midia", label: "Notas e mídia" },
  { id: "sistema", label: "Sistema" },
  { id: "ferramentas", label: "Ferramentas" },
  { id: "mascote", label: "Mascote" },
  { id: "ia", label: "IA" },
  { id: "github", label: "GitHub" },
  { id: "clima", label: "Clima" },
] as const;

/** Identificador de uma categoria da Galeria. */
export type WidgetCategoryId = (typeof WIDGET_CATEGORIES)[number]["id"];

/** Largura de um widget na barra, em unidades de 1× (ícone ou número) a 4× (capa, faixa e controles). */
export type BarSize = 1 | 2 | 3 | 4;

/**
 * Permissão ou conta que o widget exige antes de mostrar dados.
 * O Tokibi pede a permissão uma única vez, quando o primeiro widget que depende dela é adicionado.
 */
export type WidgetNeed =
  | "agenda" | "location" | "tasks" | "media" | "claude-code" | "github-token"
  | "folders" | "screen-capture" | "clipboard" | "screenshots-folder" | "internet";

/** Textos da permissão para o cartão "Precisa de" da Galeria. */
export const WIDGET_NEED_LABELS: Record<WidgetNeed, string> = {
  agenda: "Sua conta do Google ou da Microsoft, ou um calendário .ics",
  location: "Localização",
  tasks: "Lista de tarefas",
  media: "Controle de mídia",
  "claude-code": "Claude Code instalado",
  "github-token": "Sua conta do GitHub",
  folders: "Acesso às pastas",
  "screen-capture": "Captura de tela",
  clipboard: "Histórico da área de transferência",
  "screenshots-folder": "Pasta de capturas",
  internet: "Internet",
};

/** Descrição imutável de um widget do catálogo. */
export interface WidgetDefinition {
  /** Identificador estável salvo nas preferências; nunca muda depois de publicado. */
  readonly id: string;
  readonly category: WidgetCategoryId;
  readonly name: string;
  readonly description: string;
  /** Tamanhos na área de trabalho, "LxA" em células; o primeiro é o padrão. */
  readonly areaSizes: readonly string[];
  /** Larguras possíveis na barra; vazio quando o widget só existe na área de trabalho. */
  readonly barSizes: readonly BarSize[];
  /** Permissão exigida, quando houver. */
  readonly needs?: WidgetNeed;
  /** `novo` quando não existia no Mapa de widgets; senão o tipo do mapa que ele reaproveita. */
  readonly origin: "novo" | string;
}

/** Atalho de construção para manter a tabela abaixo em uma linha por widget. */
function widget(
  id: string,
  category: WidgetCategoryId,
  name: string,
  description: string,
  areaSizes: readonly string[],
  barSizes: readonly BarSize[],
  needs: WidgetNeed | undefined,
  origin: string,
): WidgetDefinition {
  return { id, category, name, description, areaSizes, barSizes, needs, origin };
}

/** Os 42 widgets, agrupados por categoria na mesma ordem do preview aprovado. */
export const WIDGET_CATALOG: readonly WidgetDefinition[] = [
  widget("shortcut", "apps", "Atalho", "Abre um programa, um site ou um atalho com um clique.", ["1x1"], [1, 2, 3], undefined, "button"),
  widget("apps", "apps", "Coleção de apps", "Até 4 programas, sites ou atalhos lado a lado, num cartão só.", ["2x2", "2x1"], [], undefined, "apps"),
  widget("favs", "apps", "Pastas favoritas", "Até 5 pastas do computador, abertas no Explorer com um clique.", ["2x2"], [1, 2], undefined, "novo"),
  widget("recent", "apps", "Arquivos recentes", "Os últimos arquivos e pastas que você abriu, com a hora.", ["2x2"], [1, 2], undefined, "novo"),
  widget("shelf", "apps", "Prateleira", "Até 5 arquivos soltos à mão, abertos com um clique no programa padrão.", ["2x2", "2x1"], [1], undefined, "novo"),
  widget("clock", "relogios", "Relógio", "Hora e data, sempre à vista.", ["2x1", "4x1"], [2], undefined, "clock"),
  widget("analog", "relogios", "Relógio analógico", "Mostrador com ponteiros de hora e minuto.", ["2x2"], [1], undefined, "analog"),
  widget("world", "relogios", "Relógio mundial", "Até 4 cidades com hora local.", ["4x1", "2x1"], [1, 2, 3], undefined, "worldclock"),
  widget("stopw", "relogios", "Cronômetro", "Iniciar, pausar e marcar voltas.", ["2x2", "2x1"], [2], undefined, "stopwatch"),
  widget("timer", "relogios", "Timer", "Contagem com atalhos de 5, 15 e 25 minutos.", ["2x2", "2x1"], [2], undefined, "timer"),
  widget("pomo", "relogios", "Pomodoro", "Ciclos de foco e pausa, com sessões.", ["2x2", "2x1"], [2], undefined, "pomodoro"),
  widget("count", "relogios", "Contagem regressiva", "Quantos dias faltam para uma data.", ["2x2", "2x1"], [1, 2, 3], undefined, "countdown"),
  widget("prog", "relogios", "Progresso do tempo", "Quanto já passou do dia, semana, mês e ano.", ["2x2", "2x1"], [1, 2], undefined, "progress"),
  widget("date", "calendario", "Data", "Dia da semana e número, como folha de calendário.", ["1x1"], [1], undefined, "calendar"),
  widget("cal", "calendario", "Mês", "Calendário do mês com o dia de hoje em destaque.", ["2x2"], [], undefined, "calendar"),
  widget("next", "calendario", "Próximo evento", "O que vem a seguir e em quantos minutos.", ["2x1"], [3], "agenda", "nextup"),
  widget("dateev", "calendario", "Data + próximo evento", "Folha de data e o próximo compromisso.", ["2x1"], [3], "agenda", "agenda"),
  widget("dateag", "calendario", "Data + agenda", "Data e os próximos compromissos.", ["2x2", "4x2"], [], "agenda", "agenda"),
  widget("nexttask", "tarefas", "Próxima tarefa", "A tarefa aberta mais urgente da página Rotinas, com o prazo (atrasada, hoje, amanhã).", ["2x1"], [3], undefined, "checklist"),
  widget("tasks", "tarefas", "Lista de tarefas", "As tarefas de hoje e as atrasadas da página Rotinas; clique numa para marcar como feita.", ["2x2", "2x3"], [], undefined, "checklist"),
  widget("counter", "tarefas", "Contagem", "Quantas tarefas de hoje (e atrasadas) ainda estão abertas na página Rotinas.", ["1x1"], [1], undefined, "counter"),
  widget("note", "midia", "Post-it", "Nota rápida, na cor que você quiser.", ["2x2", "2x1"], [2, 3, 4], undefined, "note"),
  widget("media", "midia", "Tocando agora", "Capa, faixa e controles do Windows.", ["2x2", "4x1"], [4], "media", "media"),
  widget("bat", "sistema", "Bateria", "Carga e estado da bateria do notebook, com alerta de carga baixa.", ["2x1", "2x2"], [1, 2], undefined, "batteries"),
  widget("sys", "sistema", "Atividade", "CPU, memória e GPU em anéis, barras ou números.", ["2x1", "1x1"], [1, 2], undefined, "gauge"),
  widget("net", "sistema", "Rede", "Velocidade de download e envio com gráfico.", ["2x1", "4x1"], [2], undefined, "chart"),
  widget("disks", "sistema", "Armazenamento", "Espaço usado em cada disco.", ["2x2", "2x1"], [1, 2], undefined, "meters"),
  widget("picker", "ferramentas", "Conta-gotas", "Pega a cor de qualquer ponto da tela (você tem 3 s para apontar o cursor) e guarda as últimas 8; clique numa cor para copiar o código.", ["2x2", "2x1"], [1], undefined, "novo"),
  widget("clip", "ferramentas", "Área de transferência", "Os últimos 5 textos curtos que você copiou, só na memória e por 30 min; clique num item para copiar de novo. Ignora o que gerenciadores de senha marcam como privado e tem botões de pausar e limpar.", ["2x2"], [1], "clipboard", "novo"),
  widget("emoji", "ferramentas", "Emoji", "Até 8 emojis seus; um clique copia para colar onde quiser.", ["2x2", "2x1"], [1], undefined, "novo"),
  widget("shots", "ferramentas", "Capturas de tela", "Botão para recortar a tela e a lista das últimas capturas, abertas com um clique.", ["2x2", "2x1"], [1], undefined, "novo"),
  widget("water", "ferramentas", "Beber água", "Registra cada copo e mostra o dia.", ["1x2", "2x1"], [1, 2], undefined, "counter"),
  widget("conv", "ferramentas", "Conversor", "Converte comprimento, peso, volume, temperatura, velocidade e moedas (cotação do dia do Banco Central Europeu): clique muda o valor.", ["2x1"], [2, 3], undefined, "exchange"),
  widget("kbd", "ferramentas", "Trava do teclado", "Bloqueia o teclado por um tempo (até 5 min) para você limpar sem digitar; clique de novo para destravar.", ["1x1"], [1, 2], undefined, "novo"),
  widget("pet", "mascote", "Companion Tokibi", "O bichinho do Tokibi, vivo na sua área de trabalho, com a forma e a animação da aba Pets.", ["2x2", "1x1"], [], undefined, "companion"),
  widget("claude", "ia", "Limites do Claude", "Janelas de 5 horas e semanal, com a renovação de cada uma.", ["4x1", "2x1"], [3], "claude-code", "quotas"),
  widget("prs", "github", "Pull requests", "Seus PRs abertos e o estado de cada um.", ["2x2"], [2], "github-token", "github"),
  widget("waiting", "github", "Esperando você", "Revisões que alguém pediu para você.", ["2x2"], [2], "github-token", "github"),
  widget("contrib", "github", "Gráfico de contribuições", "O seu último ano de contribuições, como no perfil do GitHub. Precisa da sua conta do GitHub.", ["4x2"], [], "github-token", "github"),
  widget("wnow", "clima", "Clima agora", "Temperatura, condição e as próximas horas.", ["2x2", "2x1"], [1, 2], "location", "weather"),
  widget("wcond", "clima", "Condições", "Vento, umidade, chance de chuva e horários do sol.", ["2x2"], [], "location", "air"),
  widget("wfore", "clima", "Previsão", "Os próximos dias lado a lado.", ["4x1"], [], "location", "forecast"),
];

/** O que acontece ao clicar num widget, na barra de tarefas e na área de trabalho (texto mostrado na Galeria). */
export interface ClickBehavior {
  /** Clique no widget da barra; vazio se o widget não existe na barra. */
  readonly bar?: string;
  /** Clique no cartão da área de trabalho; vazio se o widget não existe na área. */
  readonly area?: string;
}

/** Aviso dos widgets da barra que dependem de algum ajuste: as opções abrem ali mesmo. */
export const BAR_SETUP = "Se faltar algo, o clique abre as opções ao lado do widget.";
/** O mesmo aviso para os cartões da área. */
export const AREA_SETUP = "Se faltar algo, o clique abre as opções ao lado do cartão.";
/** Texto dos widgets que só mostram informação. */
const INFO = "Só mostra a informação; não tem ação.";
/** Tela do Tokibi com mais opções de um widget. */
export type SetupScreen = "weather" | "ai" | "routines" | "calendars";

/** Comportamento do clique de cada widget, por id. Mantenha igual ao que `IMPLS` (bar-widgets.ts) faz de fato. */
const CLICK_BEHAVIOR: Readonly<Record<string, ClickBehavior>> = {
  shortcut: { bar: `Abre o programa, o site ou o atalho escolhido. ${BAR_SETUP}`, area: `Abre o programa, o site ou o atalho escolhido. ${AREA_SETUP}` },
  apps: { area: `Cada app é um botão que abre o que você escolheu. ${AREA_SETUP}` },
  favs: { bar: "Abre um painel com as pastas; clicar numa abre no Explorer. Vazio, abre a janela para escolher.", area: "Cada pasta é um botão que abre no Explorer. Use + ou solte pastas no cartão para adicionar." },
  recent: { bar: "Abre um painel com os últimos arquivos e pastas; clicar num item o abre.", area: "Cada item é um botão que abre o arquivo ou a pasta." },
  shelf: { bar: "Abre um painel com os arquivos; clicar num abre no programa dele. Vazia, abre a janela para escolher.", area: "Cada arquivo é um botão que abre no programa dele. Use + ou solte arquivos no cartão para adicionar." },
  clock: { bar: "Abre um painel com a hora, a data por extenso, o fuso e a semana do ano.", area: INFO },
  analog: { bar: "Abre um painel com o relógio grande, a data por extenso, o fuso e a semana do ano.", area: INFO },
  world: { bar: "Abre um painel com as cidades e as horas.", area: INFO },
  stopw: { bar: "Inicia e pausa; o botão direito mostra Zerar.", area: "Inicia e pausa; botão direito zera." },
  timer: { bar: "Inicia e pausa; roda do mouse muda os minutos (parado); o botão direito mostra Reiniciar.", area: "Inicia e pausa; roda do mouse muda os minutos (parado); botão direito reinicia." },
  pomo: { bar: "Inicia e pausa a fase; o botão direito mostra Reiniciar.", area: "Inicia e pausa a fase; botão direito reinicia." },
  count: { bar: "Abre um painel com a data e os dias que faltam.", area: INFO },
  prog: { bar: "Abre um painel com o progresso do dia, da semana, do mês e do ano.", area: INFO },
  date: { bar: "Abre um painel com o calendário do mês e os próximos compromissos.", area: INFO },
  cal: { area: INFO },
  next: { bar: `Abre um painel com os próximos compromissos; Entrar abre a reunião. ${BAR_SETUP}`, area: `O botão Entrar aparece 15 min antes de uma reunião com link. ${AREA_SETUP}` },
  dateev: { bar: `Abre um painel com o calendário do mês e os próximos compromissos. ${BAR_SETUP}`, area: `Só mostra a informação. ${AREA_SETUP}` },
  dateag: { area: `Só mostra a informação. ${AREA_SETUP}` },
  nexttask: { bar: `Abre um painel com as tarefas abertas; clicar numa marca como feita. ${BAR_SETUP}`, area: `A bolinha marca a tarefa como feita. ${AREA_SETUP}` },
  tasks: { area: `Cada tarefa é um botão: clicar marca como feita ou reabre. ${AREA_SETUP}` },
  counter: { bar: `Abre um painel com as tarefas abertas; clicar numa marca como feita. ${BAR_SETUP}`, area: INFO },
  note: { bar: "Abre um painel com a nota.", area: INFO },
  media: { bar: "Abre o painel da mídia; os botões do widget controlam a faixa.", area: "Os botões anterior, tocar/pausar e próxima controlam a mídia do Windows." },
  bat: { bar: "Abre um painel com o estado da bateria.", area: INFO },
  sys: { bar: "Abre um painel com os detalhes de desempenho.", area: INFO },
  net: { bar: "Abre um painel com a velocidade de download e envio e o gráfico recente.", area: INFO },
  disks: { bar: "Abre um painel com o uso de cada disco.", area: INFO },
  picker: { bar: "Abre um painel: Pegar cor da tela dá 3 s para apontar o cursor; clicar numa cor guardada copia o código.", area: "Pegar cor da tela dá 3 s para apontar o cursor; clicar numa cor guardada copia o código." },
  clip: { bar: "Abre um painel com os últimos itens copiados; clicar num item o copia de novo.", area: "Clicar num item o copia de novo; Pausar e Limpar controlam o histórico." },
  emoji: { bar: "Abre uma grade de emojis; clicar num copia.", area: "Clicar num emoji o copia." },
  shots: { bar: "Abre um painel com Capturar tela e as últimas capturas; clicar numa a abre.", area: "Capturar tela abre o recorte do Windows; clicar numa captura a abre." },
  water: { bar: "Soma um copo; o botão direito mostra Tirar um copo.", area: "Soma um copo; botão direito tira um." },
  conv: { bar: "Muda o valor; o botão direito mostra Trocar os lados.", area: "Muda o valor; botão direito troca de lado." },
  kbd: { bar: "Trava o teclado pelo tempo escolhido; clicar de novo destrava.", area: "Trava o teclado pelo tempo escolhido; clicar de novo destrava." },
  pet: { area: INFO },
  claude: { bar: `Abre um painel com os limites por janela de tempo. ${BAR_SETUP}`, area: `Só mostra a informação. ${AREA_SETUP}` },
  prs: { bar: `Abre um painel com os seus pull requests. ${BAR_SETUP}`, area: `Só mostra a informação. ${AREA_SETUP}` },
  waiting: { bar: `Abre um painel com as revisões pedidas a você. ${BAR_SETUP}`, area: `Só mostra a informação. ${AREA_SETUP}` },
  contrib: { area: `Passar o mouse numa célula mostra as contribuições do dia. ${AREA_SETUP}` },
  wnow: { bar: `Abre um painel com o clima e a previsão. ${BAR_SETUP}`, area: `Só mostra a informação. ${AREA_SETUP}` },
  wcond: { area: `Só mostra a informação. ${AREA_SETUP}` },
  wfore: { area: `Só mostra a informação. ${AREA_SETUP}` },
};

/**
 * Frases sobre o clique de um widget, para a Galeria.
 * @param id Id do catálogo.
 * @returns Linhas já rotuladas ("Na barra: …", "Na área: …"); vazio se o widget não tem descrição.
 */
export function widgetClickLines(id: string): string[] {
  const behavior = CLICK_BEHAVIOR[id];
  if (!behavior) return [];
  const lines: string[] = [];
  if (behavior.bar) lines.push(`Na barra: ${behavior.bar}`);
  if (behavior.area) lines.push(`Na área: ${behavior.area}`);
  return lines;
}

/** Busca rápida por id; o catálogo é pequeno e fixo, então o mapa é montado uma vez. */
const BY_ID = new Map(WIDGET_CATALOG.map((definition) => [definition.id, definition]));

/**
 * Procura um widget pelo identificador salvo.
 * @param id Identificador lido das preferências; pode ser lixo vindo de uma versão antiga ou de um arquivo editado.
 * @returns A definição do catálogo ou `undefined` se o id não existir.
 */
export function widgetById(id: string): WidgetDefinition | undefined {
  return BY_ID.get(id);
}
