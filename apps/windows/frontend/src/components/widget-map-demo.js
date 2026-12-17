/* Dados fictícios da prévia aprovada. Este módulo não importa serviços nativos nem envia comandos. */
const scenes = ["Tela + Câmera", "Conversando", "Intervalo"];

/** Escapa text, uma leitura ou um rótulo de entrada, antes de inserir no HTML do exemplo. */
const esc = (text = "") => String(text).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);
// A função do widget define a cor do conteúdo. A moldura do aplicativo usa suas próprias cores.
const widgetTones = new Map(Object.entries({
  ice: "clock analog worldclock wordclock progress display-profiles desktops",
  sky: "weather forecast calendar agenda nextup presentation image apps pcswitch github",
  violet: "pomodoro timer stopwatch breathe focus-profile media media-remote media-seek media-modes media-sleep media-sources lyrics spectrum steam-playing steam-library steam-activity steam radio playlists media-queue plex-queue plex-playlists media-favorites",
  mint: "stat gauge chart air gpu docker audio-mixer app-volume device-volume volume audio-balance audio-meter microphone audio-inputs audio-outputs push-to-talk audio-ducking pc-listen audio-routing external-mixer obs-mixer dev-servers services",
  leaf: "battery batteries chargecare checklist ha push exchange",
  lilac: "meters quotas codexbar quotaring sessions discord discord-controls snippets soundboard midi-pad osc-pad",
  rose: "quote note counter companion photos inbox meeting-controls meeting-profile meeting-timer meeting-status",
  coral: "obs obs-recording obs-replay onair panic-mute power-controls",
  solar: "sun",
  blue: "topprocs processes task-runner workflow-runner script-pad project-launcher hotkeys macro-pad rules command html feeds hackernews crypto dictate obs-scenes obs-sources obs-transition obs-camera audio-profiles",
  silver: "label stack pagebuttons brightness moon trackpad button shortcuts app-console system-keys power-plans app-dock window-layouts camera countdown",
}).flatMap(([tone, types]) => types.split(" ").map((type) => [type, tone])));

/** Seleciona o tom visual de item (registro do catálogo) para todos os modos e miniaturas. */
export function widgetTone(item) {
  return widgetTones.get(item.type) ?? "silver";
}

/** Devolve o título inicial de item (registro do catálogo) para a miniatura de referência. */
export function mapExampleTitle(item) {
  return designs.get(item.type)?.title ?? item.name;
}

/** Aplica cores próprias a name (rótulo de uma série), com fallback no tom do widget. */
function seriesTone(name) {
  if (/^(CPU|Microfone|Voz|Codex)$/i.test(name)) return ' data-tone="mint"';
  if (/^(VRAM|RAM|Claude|Trilha|Música)$/i.test(name)) return ' data-tone="lilac"';
  if (/^(GPU|Gemini|SSD D:)$/i.test(name)) return ' data-tone="leaf"';
  if (/^(Desktop|Rede|SSD C:)$/i.test(name)) return ' data-tone="sky"';
  return "";
}

/** Cria uma sessão sem estado externo. Os horários são os do cenário de demonstração. */
export function createMapDemo() {
  return {
    cursor: 0, seconds: 9 * 3600 + 8 * 60, recordingSince: 9 * 3600 - 392,
    recording: true, streaming: false, scene: 0, stackIndex: 0, frame: {},
    faders: new Map(), lastAction: "", events: /** @type {{time: string, label: string}[]} */ ([]),
  };
}

/** Retorna o horário de demo (sessão de exemplo) no topo do visor. */
export function mapDemoTime(demo) {
  return hhmmss(demo.seconds).slice(0, 5);
}

/** Resume item na cápsula fechada usando a leitura atual da sessão demo. */
export function mapDemoGlance(item, demo) {
  if (item.type === "obs") return demo.recording ? `REC · ${hhmmss(demo.seconds - demo.recordingSince)}` : "Em espera";
  if (item.type === "clock" || item.type === "analog") return mapDemoTime(demo);
  return demo.frame.title ?? designs.get(item.type)?.title ?? item.name;
}

/** Adiciona label (mensagem de exemplo) ao histórico de demo, mantendo as três ocorrências mais recentes. */
function recordDemo(demo, label) {
  demo.events = [{ time: hhmmss(demo.seconds), label }, ...demo.events.slice(0, 2)];
}

/** Avança demo uma etapa para item (registro do catálogo) e registra somente dados fictícios. */
export function advanceMapDemo(item, demo) {
  const design = designs.get(item.type);
  if (!design) return;
  demo.seconds += 5;
  demo.frame = widgetSignal(item, design, demo.cursor++, demo.frame, demo.seconds);
  const { frame } = demo;
  if (frame.recording !== undefined) {
    if (frame.recording && !demo.recording) demo.recordingSince = demo.seconds;
    demo.recording = frame.recording;
  }
  if (frame.scene !== undefined) demo.scene = frame.scene;
  if (frame.paused !== undefined || frame.activeAction !== undefined) demo.lastAction = "";
  recordDemo(demo, frame.label);
}

/** Simula a ação label no item selecionado e altera somente a sessão demo. */
export function runMapDemoAction(item, demo, label) {
  if (item.type === "obs") {
    if (label === "Cenas") demo.scene = (demo.scene + 1) % scenes.length;
    else if (label === "Transmitir" || label === "Encerrar live") demo.streaming = !demo.streaming;
    else {
      demo.recording = !demo.recording;
      if (demo.recording) demo.recordingSince = demo.seconds;
    }
  }
  if (item.type === "stack") demo.stackIndex = (demo.stackIndex + 1) % 3;
  demo.lastAction = label;
  recordDemo(demo, item.type === "obs" && label === "Cenas" ? `Cena · ${scenes[demo.scene]}` : label);
}

// Cada linha associa o ID real a um leiaute, dado principal, contexto e detalhes de exemplo.
// Os detalhes usam ";" entre itens e "~" entre o rótulo e seu valor auxiliar.
const WIDGET_DESIGNS = `
clock|time|09:08|Segunda-feira, 14 de dezembro|São Paulo~25°;Painel~Conectado
analog|analog|09:08|HORA LOCAL|São Paulo
worldclock|world|09:08|SÃO PAULO · BRT|Londres~12:08;Nova York~07:08;Tóquio~21:08
calendar|calendar|Dezembro|2026|Hoje~Seg, 14
progress|meters|Tempo decorrido|DOMINGO, 13 DEZ|Dia~61%;Semana~93%;Mês~42%;Ano~95%
countdown|timer|08d 04h|ATÉ O LANÇAMENTO|21 de dezembro
pomodoro|timer|24:36|FOCO · SESSÃO 2 DE 4|Pausar;Recomeçar
timer|timer|04:28|TIMER RÁPIDO|1 min;5 min;15 min
stopwatch|timer|01:08.42|VOLTA 03|Pausar;Marcar volta
wordclock|quote|Nove e dez|DA MANHÃ|São Paulo
nextup|timer|Em 28 min|REVISÃO DE DESIGN|Hoje, 15:00
agenda|list|Hoje, 13 dez|3 EVENTOS|Revisão de design~15:00;Pausa~16:30;Sessão de foco~17:00
note|note|Arrumar a bancada|NOTA FIXADA|Separar as referências. Revisar o painel antes das 18h.
checklist|check|Fim de semana|2 DE 4 CONCLUÍDAS|Planejar a semana~✓;Regar as plantas~✓;Revisar o painel;Separar livros
counter|timer|07|CAFÉS NESTA SEMANA|−;+
breathe|ring|Inspire|RESPIRAÇÃO GUIADA|4 s;Começar
quote|quote|Há tempo para fazer bem-feito.|CADERNO DO DIA|Outra frase
label|quote|Estação de trabalho|PÁGINA INICIAL|
battery|ring|74%|BATERIA DO PAINEL|Em carregamento;31 °C
pcswitch|list|Computadores|2 PAREADOS|Estação principal~Ativo;Notebook~Disponível
photos|image|Fim de tarde|ÁLBUM · 06 / 24|Foto de exemplo
companion|companion|Tokibi|EM SESSÃO DE FOCO|Companhia ativa
weather|weather|24°|SÃO PAULO|Parcialmente nublado~27° / 19°
forecast|forecast|Próximas horas|SÃO PAULO|15h~25°;16h~24°;17h~23°;18h~22°;19h~21°
sun|solar|18:48|PÔR DO SOL|Nascer~05:13;Luz do dia~13h 35m;UV~Moderado
air|ring|28|QUALIDADE DO AR · BOA|PM₂.₅~8 µg/m³;PM₁₀~15 µg/m³
moon|moon|Crescente|38% ILUMINADA|Lua cheia~24 dez
stat|chart|37%|CPU · AGORA|+4 p.p. nos últimos 90 s
gauge|ring|62%|MEMÓRIA UTILIZADA|9,9 de 16 GB
chart|chart|486 Mb/s|REDE · ÚLTIMOS 90 S|Download~486;Upload~112
meters|meters|Memória e discos|ESTAÇÃO PRINCIPAL|RAM~62%;VRAM~46%;SSD C:~71%;SSD D:~32%
gpu|meters|GPU · 64 °C|RTX 4070 · VENTOINHA 38%|Carga~72%;VRAM~46%;Potência~61%
topprocs|list|Uso de CPU|PROCESSOS EM DESTAQUE|Renderizador~23%;Navegador~12%;Editor~5%
processes|list|24 processos|ORDENADO POR CPU|Renderizador~23% · 1,4 GB;Navegador~12% · 3,2 GB;Editor~5% · 980 MB;Tokibi~2% · 160 MB
media|media|Luzes da enseada|NORA RIO · TOCANDO AGORA|01:42~03:48;Anterior;Pausar;Próxima
lyrics|lyrics|A maré devolve a luz|LUZES DA ENSEADA|Quando a noite encontra o cais;E o céu aprende a respirar
volume|faders|68%|VOLUME DO PC|Saída principal~68%
spectrum|wave|Espectro|SAÍDA ESTÉREO|60 Hz;1 kHz;16 kHz
shortcuts|grid|Atalhos do PC|PÁGINA PRINCIPAL|Editor;Navegador;Terminal;Música;Captura;Projetos
button|control|Abrir projetos|ATALHO DO PC|Abrir
trackpad|trackpad|Área de toque|CURSOR DO COMPUTADOR|Clique esquerdo;Clique direito
docker|list|3 containers|2 EM EXECUÇÃO|tokibi-web~Ativo · 4% CPU;tokibi-db~Ativo · 2% CPU;cache-dev~Parado
discord|list|Sala de voz|CANAL · BANCADA|Lia~Falando;Nora~Online;Caio~Mudo
steam|list|3 amigos online|LISTA DE AMIGOS|Lia~Jogando;Nora~Online;Caio~Ausente
steam-activity|list|Atividade recente|AMIGOS DO STEAM|Lia começou a jogar~Agora;Nora ficou online~12 min;Caio saiu~28 min
steam-playing|media|Órbita distante|STEAM · EM JOGO|00:48~12h totais;Abrir Steam
steam-library|grid|Biblioteca Steam|INSTALADOS · 4|Órbita distante;Entre ilhas;Rastro Lunar;Cidade Submersa
apps|grid|Aplicativos|BUSCA RÁPIDA|Editor;Terminal;Fotos;Notas;Calendário;Música
obs|obs|Tela + Câmera|CENA ATUAL|Gravar;Transmitir;Cenas
app-console|grid|Mesa de edição|APP EM PRIMEIRO PLANO|Cortar;Separar;Desfazer;Ajustar;Exportar;Reproduzir
dictate|wave|Ouvindo…|DITADO PT-BR|Pausar microfone
command|note|Concluído em 84 ms|TAREFA CADASTRADA|Última execução · 14:32
batteries|meters|Dispositivos|3 CONECTADOS|Fones~78%;Mouse~62%;Teclado~92%
onair|signal|No ar|MICROFONE EM USO|Câmera~Inativa;OBS~Gravando
rules|check|Automações|2 REGRAS ATIVAS|Foco → Silenciar~✓;Noite → Baixar brilho~✓;Reunião → Perfil
chargecare|ring|71%|DENTRO DA FAIXA|Faixa de cuidado~40–80%
html|chart|192 pontos|PAINEL PERSONALIZADO|Leitura de exemplo
ha|grid|Casa|CÔMODOS E CENAS|Luz da mesa;Sala;Temperatura~24°;Modo noite
push|chart|48,2%|UMIDADE DO ESTÚDIO|Recebido às 14:32
inbox|list|Caixa de entrada|3 NOTIFICAÇÕES|Backup finalizado~Agora;Render concluído~18 min;Revisão pendente~1 h
feeds|list|Manchetes|FEEDS FAVORITOS|Design de interfaces densas~Design;Uma noite no observatório~Ciência;O retorno dos teclados pequenos~Tecnologia
hackernews|list|Em destaque|HACKER NEWS|A web pode ser menor~328 pts;Um relógio em CSS~162 pts;Armazenamento local~97 pts
exchange|chart|R$ 6,12|CÂMBIO · EUR / BRL|+0,42% hoje
crypto|chart|US$ 68.240|MERCADO · BTC|+2,31% em 24 h
image|image|Horizonte|IMAGEM REMOTA|14:32 · Amostra
camera|camera|Entrada|CÂMERA IP · 14:32|Sinal de exemplo
quotas|quotas|Uso por provedor|JANELA DE SESSÃO|Codex~62%;Claude~38%;Gemini~24%
codexbar|quotas|Codex CLI|LIMITES POR JANELA|5 horas~48%;Semanal~26%
quotaring|ring|62%|CODEX · JANELA DE 5 H|Renova em 2h 36m
sessions|list|3 sessões|AGENTES LOCAIS|Codex · Tokibi~Trabalhando;Claude · Docs~Esperando;Cursor · Site~Ociosa
github|list|Fila de revisão|REPOSITÓRIO TOKIBI|Mapa de widgets~CI passou;Ajustar grade~Em revisão;Atualizar catálogo~CI rodando
stack|stack|Painel da tarde|CARTÃO 1 DE 3|Clima~24°;Foco~24:36;Agenda~15:00
pagebuttons|grid|Páginas do painel|HOME ATIVA|Home~Ativa;Foco;Estúdio
audio-mixer|faders|Mixer de aplicativos|SAÍDA DO COMPUTADOR|Música~74%;Voz~60%;Jogo~45%;Sistema~28%
app-volume|faders|72%|APP · MÚSICA|Música~72%
device-volume|faders|54%|SAÍDA · FONES|Fones USB~54%
audio-balance|faders|Centro|BALANÇO ESTÉREO|Esquerdo~55%;Direito~55%
audio-meter|wave|−12 dB|PICO · ESTÉREO|L;R
panic-mute|control|Silenciar tudo|SAÍDAS E MICROFONES|Silenciar
microphone|faders|Ganho do microfone|ENTRADA USB · ATIVO|Entrada~63%
audio-inputs|list|Entradas|ESCOLHA O MICROFONE|Microfone USB~Selecionado;Headset~Disponível;Webcam~Disponível
audio-outputs|list|Saídas|ESCOLHA O DISPOSITIVO|Fones USB~Selecionado;Monitores~Disponível;HDMI~Disponível
push-to-talk|control|Aperte para falar|MICROFONE EM ESPERA|Segure para falar
audio-profiles|grid|Perfis de áudio|PERFIL ATUAL · ESTÚDIO|Estúdio~Ativo;Reunião;Jogo;Silêncio
audio-ducking|meters|−18 dB|REDUÇÃO DURANTE A FALA|Volume normal~78%;Com microfone ativo~34%
media-sources|list|Fontes de mídia|SPOTIFY SELECIONADO|Spotify~Ativo;Plex~Disponível;Navegador~Disponível
media-remote|media|Ao pé do farol|PLAYER SELECIONADO|02:13~05:26;Anterior;Pausar;Próxima
media-seek|faders|02:13 / 05:26|POSIÇÃO DA FAIXA|Ao pé do farol~41%
media-modes|grid|Reprodução|MODO DO PLAYER|Aleatório~Ligado;Repetir~Fila
media-sleep|timer|12:04|MÚSICA PARA DORMIR|15 min;30 min;Cancelar
brightness|faders|64%|BRILHO DA TELA|Tela principal~64%;Tela lateral~42%
power-plans|list|Energia|PLANO DO COMPUTADOR|Equilibrado~Ativo;Economia~Disponível;Desempenho~Disponível
desktops|grid|Áreas de trabalho|ÁREA 2 DE 4|Pesquisa;Estúdio~Ativa;Comunicação;Foco
system-keys|grid|Estação principal|BLOQUEIO E TELAS|Bloquear sessão;Apagar telas
power-controls|grid|Ações de energia|SEGURE PARA CONFIRMAR|Suspender;Reiniciar;Desligar
pc-listen|wave|Ouvindo o PC|ÁUDIO REMOTO|Pausar reprodução
app-dock|grid|Dock de aplicativos|ATALHOS FIXADOS|Editor;Terminal;Projetos;Navegador;Música;Notas
hotkeys|grid|Atalhos de teclado|EDITOR|Cortar~Ctrl+X;Copiar~Ctrl+C;Colar~Ctrl+V;Desfazer~Ctrl+Z
macro-pad|grid|Macros|BANCADA CRIATIVA|Exportar;Montar cena;Capturar;Organizar
window-layouts|grid|Layouts de janela|MONITOR PRINCIPAL|Lado a lado;Duas linhas;Foco central;Tela cheia
project-launcher|list|Projetos fixados|INICIADORES|Tokibi Desktop~Editor;Estúdio~Pasta;Laboratório~Terminal
snippets|grid|Trechos salvos|COMUNICAÇÃO|Revisão;Status;Assinatura;Encerramento
presentation|control|6 / 14|APRESENTAÇÃO ATUAL|Anterior;Próximo
display-profiles|list|Perfis de tela|MODO ESTÚDIO ATIVO|Estúdio~Ativo;Apresentação~60 Hz;Jogo~144 Hz
focus-profile|grid|Perfis de foco|SESSÃO SEM DISTRAÇÕES|Criação~Ativo;Leitura;Estudo;Pausa
meeting-controls|grid|Reunião|CONTROLES RÁPIDOS|Microfone~Ligado;Câmera~Desligada;Compartilhar;Sair
discord-controls|grid|Canal de voz|DISCORD · BANCADA|Silenciar;Ensurdecer;Sair
meeting-profile|list|Perfis de reunião|ESTÚDIO ATIVO|Estúdio~Ativo;Entrevista~Disponível;Apresentação~Disponível
task-runner|list|Build e testes|PROJETO TOKIBI|Build UI~Sucesso;Testes unitários~42 / 42;Verificar tipos~Na fila
dev-servers|list|Servidores locais|2 CONFIGURADOS|Frontend~Ativo;Documentação~Parado
services|list|Serviços|SISTEMA · BANCADA|Sincronização~Ativo;Indexador~Ativo;Fila de render~Pausado
workflow-runner|list|Workflows do GitHub|REPOSITÓRIO TOKIBI|Checks~Sucesso;Build Windows~Em execução;Prévia~Disponível
script-pad|grid|Scripts cadastrados|ROTINAS LOCAIS|Gerar relatório;Arquivar;Inventário;Recarregar
soundboard|grid|Mesa de efeitos|SAÍDA · ESTÚDIO|Aplausos;Vinheta;Transição;Sinal
radio|media|Estação Neblina|RÁDIO · AO VIVO|Ao vivo~Sintonizado;Pausar;Próxima
playlists|grid|Playlists do Spotify|COLEÇÕES FIXADAS|Foco na madrugada;Café e synth;Trabalho profundo;Fim de tarde
audio-routing|list|Roteamento|APLICATIVOS E SAÍDAS|Música~Fones;Voz~Headset;Jogo~Monitores
external-mixer|faders|Mixer externo|4 CANAIS|Voz~81%;Música~52%;Aux~41%;Master~73%
midi-pad|grid|Pad MIDI|CANAL 01|C3;D3;E3;F3;G3;A3;B3;C4
osc-pad|grid|Pad OSC|DESTINO · ESTÚDIO|Luz;Cena;Corte;Projeção
meeting-status|signal|Em reunião|12:38 DECORRIDOS|Microfone~Ativo;Câmera~Desligada;Captura~Parada
obs-mixer|faders|Mixer de entradas|OBS STUDIO|Microfone~78%;Desktop~52%;Trilha~27%
obs-scenes|grid|Cenas|OBS STUDIO|Tela + Câmera~Ativa;Conversando;Intervalo;Encerramento
obs-sources|check|Fontes|CENA · TELA + CÂMERA|Captura de tela~✓;Webcam~✓;Vinheta;Legenda~✓
obs-recording|timer|00:14:32|OBS · EM GRAVAÇÃO|Pausar;Parar;Transmitir
obs-replay|timer|00:30|OBS · BUFFER ATIVO|Salvar replay;Parar
obs-transition|grid|Transição|DURAÇÃO · 300 MS|Dissolver~Ativa;Corte;Deslizar;Escurecer
obs-camera|control|Câmera virtual|OBS · DESLIGADA|Ativar câmera
media-queue|list|Fila Spotify|PRÓXIMAS FAIXAS|Luzes da enseada~Tocando;Estação vazia~03:48;Pelo nevoeiro~04:12
plex-queue|list|Fila Plex|MÚSICA LOCAL|Plano aberto~Tocando;Rota do norte~05:32;Margem quieta~04:08
plex-playlists|grid|Playlists do Plex|BIBLIOTECA LOCAL|Madrugada;A caminho;Instrumental;Domingo
media-favorites|control|Luzes da enseada|NORA RIO · SPOTIFY|Salvar faixa
meeting-timer|timer|01:02:38|REUNIÃO · 2 MIN EXTRAS|Pausar;Recomeçar
`.trim();

// Converte cada linha editorial (line) em um cartão; pares contêm rótulo e valor curto opcionais.
const designs = new Map(WIDGET_DESIGNS.split("\n").map((line) => {
  const [id, layout, title, subtitle, details = ""] = line.split("|");
  const pairs = details ? details.split(";").map((detail) => detail.split("~")) : [];
  return [id, { layout, title, subtitle, pairs }];
}));
// Sequências locais de eventos. Cada etapa contém a descrição vista no histórico e os campos que mudam.
const signalSequences = {
  obs: [
    { label: "OBS · Cena mudou para Conversando", scene: 1, recording: true, peak: -18 },
    { label: "OBS · Gravação encerrada", recording: false, peak: -24 },
    { label: "OBS · Gravação iniciada em Tela + Câmera", scene: 0, recording: true, peak: -10 },
  ],
  media: [
    { label: "Player · Próxima faixa", title: "Pelo nevoeiro", subtitle: "Nora Rio · Tocando agora", elapsed: "00:07", duration: "04:12", progress: 3 },
    { label: "Player · Reprodução pausada", paused: true },
    { label: "Player · Reprodução retomada", paused: false, elapsed: "00:22", progress: 9 },
  ],
  weather: [
    { label: "Clima · Chuva começou em São Paulo", title: "23°", pairs: [["Chuva leve", "27° / 19°"]], weather: "🌧" },
    { label: "Clima · Temperatura caiu para 22°", title: "22°", pairs: [["Chuva leve", "26° / 18°"]] },
    { label: "Clima · A chuva passou", title: "24°", pairs: [["Parcialmente nublado", "27° / 19°"]], weather: "⛅" },
  ],
  calendar: [
    { label: "Calendário · Revisão marcada para 14 de dezembro", markedDay: 14, meeting: "Revisão de design · 14:45" },
    { label: "Calendário · Entrega marcada para 16 de dezembro", markedDay: 16, meeting: "Entrega · dia 16" },
    { label: "Calendário · Próximo compromisso em 18 de dezembro", markedDay: 18, meeting: "Acompanhamento · dia 18" },
  ],
  sun: [
    { label: "Clima · Luz do dia restante recalculada", pairs: [["Nascer", "05:13"], ["Luz restante", "4h 11m"]] },
    { label: "Clima · Índice UV em atualização", pairs: [["Nascer", "05:13"], ["Índice UV", "Moderado"]] },
    { label: "Clima · Luz do dia restante recalculada", pairs: [["Nascer", "05:13"], ["Luz restante", "4h 09m"]] },
  ],
  sessions: [
    { label: "Codex · Aguardando aprovação", title: "1 aprovação pendente", pairs: [["Codex · Tokibi", "Aguardando"], ["Claude · Docs", "Ociosa"], ["Cursor · Site", "Trabalhando"]] },
    { label: "Codex · Trabalho retomado", title: "2 sessões trabalhando", pairs: [["Codex · Tokibi", "Trabalhando"], ["Cursor · Site", "Trabalhando"], ["Claude · Docs", "Ociosa"]] },
    { label: "Cursor · Sessão concluída", title: "1 sessão trabalhando", pairs: [["Codex · Tokibi", "Trabalhando"], ["Cursor · Site", "Concluída"], ["Claude · Docs", "Ociosa"]] },
  ],
  docker: [
    { label: "Docker · cache-dev iniciou", title: "3 containers ativos", pairs: [["cache-dev", "Ativo · 1% CPU"], ["tokibi-web", "Ativo · 4% CPU"], ["tokibi-db", "Ativo · 2% CPU"]] },
    { label: "Docker · tokibi-web está reiniciando", title: "1 reinicialização", pairs: [["tokibi-web", "Reiniciando"], ["tokibi-db", "Ativo · 2% CPU"], ["cache-dev", "Ativo · 1% CPU"]] },
    { label: "Docker · tokibi-web voltou a responder", title: "3 containers ativos", pairs: [["tokibi-web", "Ativo · 3% CPU"], ["tokibi-db", "Ativo · 2% CPU"], ["cache-dev", "Ativo · 1% CPU"]] },
  ],
  agenda: [
    { label: "Calendário · Revisão antecipada para 14:45", title: "Hoje, 13 dez", pairs: [["Revisão de design", "14:45"], ["Pausa", "16:30"], ["Sessão de foco", "17:00"]] },
    { label: "Calendário · Retrospectiva adicionada", title: "4 eventos hoje", pairs: [["Revisão de design", "14:45"], ["Retrospectiva", "16:00"], ["Pausa", "16:30"], ["Sessão de foco", "17:00"]] },
  ],
  inbox: [
    { label: "Notificações · Chegou um aviso novo", title: "4 notificações", pairs: [["Exportação concluída", "Agora"], ["Backup finalizado", "2 min"], ["Render concluído", "18 min"]] },
    { label: "Notificações · Aviso mais recente lido", title: "3 notificações", pairs: [["Backup finalizado", "2 min"], ["Render concluído", "18 min"], ["Revisão pendente", "1 h"]] },
  ],
  pomodoro: [
    { label: "Foco · Sessão de trabalho em andamento", title: "24:30", progress: 2 },
    { label: "Foco · Hora da pausa curta", title: "05:00", subtitle: "PAUSA · PRÓXIMA SESSÃO 3 DE 4", pairs: [["Pular pausa"], ["Pausar"]], progress: 0 },
    { label: "Foco · Terceira sessão iniciada", title: "25:00", subtitle: "FOCO · SESSÃO 3 DE 4", pairs: [["Pausar"], ["Recomeçar"]], progress: 0 },
  ],
};

/** Varia o primeiro número de value (leitura com unidade) mantendo a escala e a formatação. offset é a variação aproximada da amostra. */
function varyReading(value, offset) {
  return value.replace(/-?\d+(?:,\d+|\.\d{3})*/u, (number, position) => {
    const parsed = Number(number.replaceAll(".", "").replace(",", "."));
    const decimal = number.includes(",") ? number.split(",")[1].length : 0;
    const varied = Math.max(0, parsed + offset * Math.max(10 ** -decimal, parsed * .025));
    const bounded = value[position + number.length] === "%" ? Math.min(100, varied) : varied;
    return bounded.toLocaleString("pt-BR", { minimumFractionDigits: decimal, maximumFractionDigits: decimal });
  });
}

/**
 * Produz o evento de exemplo para item (registro do catálogo), design (composição inicial) e step (índice sequencial a partir de zero).
 * frame guarda a atualização anterior. now é o instante em segundos no relógio de exemplo, usado para sincronizar os mostradores.
 * Cada evento retorna o rótulo, os valores visíveis e campos de estado opcionais.
 */
function widgetSignal(item, design, step, frame, now) {
  const { title, pairs, layout } = design;
  const sequence = signalSequences[item.type];
  if (sequence) {
    const event = sequence[step % sequence.length];
    return { ...frame, ...event };
  }
  const active = step % 2 === 0;
  const offset = [1, -1, 2, -2][step % 4];
  if (["clock", "analog", "worldclock", "wordclock"].includes(item.type)) {
    const time = hhmmss(now);
    const differences = [3, -2, 12];
    const zones = pairs.map(([place], index) => [place, hhmmss(now + (differences[index] ?? 0) * 3600).slice(0,5)]);
    return { label: `Relógio · ${time}`, title: item.type === "wordclock" ? title : time.slice(0,5),
      pairs: item.type === "worldclock" ? zones : pairs };
  }
  if (layout === "media") {
    return { label: `${item.name} · ${active ? "Em reprodução" : "Pausado"}`, paused: !active, progress: 43 + step % 20 };
  }
  if (["faders", "meters", "quotas", "ring", "chart", "wave", "weather", "forecast"].includes(layout)) {
    const channels = pairs.map(([name, value]) => [name, value && varyReading(value, offset)]);
    const reading = varyReading(title, offset);
    const current = reading !== title ? reading : channels[0]?.join(" · ");
    return { title: reading, pairs: channels, sample: offset, label: `${item.name} · ${current || "Nova amostra"}` };
  }
  if (layout === "timer" && /^\d\d:\d\d$/.test(title)) {
    const [minute, second] = title.split(":").map(Number);
    const count = Math.max(0, minute * 60 + second - (step + 1) * 5);
    const reading = [Math.floor(count / 60), count % 60].map((value) => String(value).padStart(2, "0")).join(":");
    return { label: `${item.name} · ${count ? reading + " restantes" : "Tempo concluído"}`, title: reading };
  }
  if (layout === "list" && pairs.length > 1) {
    const start = (step + 1) % pairs.length;
    return { label: `${item.name} · Atualização de ${pairs[start][0]}`, pairs: [...pairs.slice(start), ...pairs.slice(0, start)] };
  }
  if (layout === "check" && pairs.length > 1) {
    const index = pairs.findIndex(([, value]) => value !== "✓");
    const target = index < 0 ? 0 : index;
    return { label: `${pairs[target][0]} · ${active ? "Concluído" : "Reaberto"}`,
      pairs: pairs.map(([name, value], row) => [name, row === target ? (active ? "✓" : "Pendente") : value]) };
  }
  if (layout === "signal") {
    return { label: `${item.name} · ${active ? "Sinal recebido" : "Sinal encerrado"}`,
      title: active ? title : "Em espera", inactive: !active };
  }
  if (layout === "grid" || layout === "control") {
    const index = pairs.length ? step % pairs.length : 0;
    const choice = pairs[index]?.[0] ?? title;
    return { label: `${item.name} · ${choice} acionado`, activeAction: choice };
  }
  return { label: `${item.name} · ${active ? "Dados recebidos" : "Dados conferidos"}`,
    secondary: active ? "Dados atualizados" : "Dados sincronizados" };
}

/** Formata seconds (segundos do relógio de exemplo ou duração) em HH:MM:SS. */
function hhmmss(seconds) {
  const time = ((seconds % 86400) + 86400) % 86400;
  return [Math.floor(time / 3600), Math.floor(time / 60) % 60, time % 60].map((part) => String(part).padStart(2, "0")).join(":");
}

/** Desenha as barras de kind (tipo de sinal). sample desloca as amostras quando uma leitura de exemplo chega. */
function bars(kind = "soft", sample = 0) {
  const values = kind === "audio"
    ? [10, 29, 48, 35, 59, 82, 51, 43, 71, 95, 67, 48, 87, 100, 80, 54, 29, 56, 79, 51, 39, 60, 40, 22, 34, 15, 26, 43, 23, 13, 17, 10]
    : [12, 17, 15, 24, 30, 24, 28, 42, 38, 32, 43, 53, 72, 61, 53, 58, 65, 55, 71, 78, 67, 75, 84, 72, 85, 93, 78, 89, 97, 91];
  return `<div class="bars is-${kind}" aria-hidden="true">${values.map((height, index) => {
    const level = Math.max(5, Math.min(100, height + sample * ((index % 5) - 1) * 4));
    return `<i style="--value:${level}%"></i>`;
  }).join("")}</div>`;
}

/** Monta um botão usando demo (sessão de exemplo); label identifica a ação, value informa o contexto opcional e icon é o glifo visível para controles compactos. */
function demoAction(demo, label, value, icon) {

  const pressed = (demo.lastAction ?? demo.frame.activeAction) === label;
  const content = icon ? `<span aria-hidden="true">${icon}</span><span class="sr-only">${esc(label)}</span>` : esc(label);
  return `<button class="widget-action${icon ? " round-action" : ""}" type="button" data-action="${esc(label)}" title="${esc(label)}" aria-pressed="${pressed}">${content}${value ? `<small>${esc(value)}</small>` : ""}</button>`;
}

/**
 * Renderiza o conteúdo desenhado para item (registro do catálogo).
 * demo é a sessão isolada de exemplo do widget. compact indica layouts com menos espaço; restringe listas, gráficos e ações ao conteúdo principal.
 */
export function renderMapExample(item, compact, demo) {
  const design = designs.get(item.type);
  const frame = demo.frame;
  const { layout, title, subtitle, pairs } = { ...design, ...frame };
  const clock = hhmmss(demo.seconds);
  const visible = pairs.slice(0, compact ? (layout === "grid" ? 4 : 2) : 6);
  const context = `<span class="w-context">${esc(subtitle)}</span>`;
  const heading = `<strong class="w-title">${esc(title)}</strong>`;
  const secondary = (pair) => pair ? `<span class="w-sub">${esc(pair.join(" · "))}</span>` : "";
  const actions = () => `<div class="w-actions">${visible.map(([label, value]) => demoAction(demo, label, value)).join("")}</div>`;
  const rows = () => `<div class="w-rows">${visible.map(([label, value]) => `<div><span>${esc(label)}</span>${value ? `<b>${esc(value)}</b>` : ""}</div>`).join("")}</div>`;
  const meters = () => `<div class="w-meters">${visible.map(([label, value]) => `<div${seriesTone(label)}><span>${esc(label)}</span><b>${esc(value)}</b><i style="--value:${parseInt(value, 10)}%"></i></div>`).join("")}</div>`;
  let body;
  switch (layout) {
    case "obs":
      body = `<div class="obs-top"><span class="obs-live ${demo.recording ? "" : "is-idle"}"><i></i>${demo.recording ? "Gravando" : "Em espera"}</span><time>${hhmmss(demo.recording ? demo.seconds - demo.recordingSince : 0)}</time></div>
        <div class="obs-scene">${context}<strong class="w-title">${scenes[demo.scene]}</strong></div>
        <div class="obs-audio" data-tone="mint"><span>Áudio <b>${frame.peak ?? -12} dB</b></span>${bars("audio", frame.peak === undefined ? 0 : (frame.peak + 12) / 6)}</div>
        <div class="w-actions obs-actions">${demoAction(demo, demo.recording ? "Parar gravação" : "Gravar")}${demoAction(demo, demo.streaming ? "Encerrar live" : "Transmitir")}${demoAction(demo, "Cenas")}</div>`;
      break;
    case "time":
      body = `<div class="clock-status"><i></i> Estação principal</div><div class="clock-reading" aria-label="${clock}"><strong class="w-title">${clock.slice(0, 5)}</strong><span>${clock.slice(-2)}</span></div>${context}<div class="clock-local">${secondary(pairs[0])}${secondary(pairs[1])}</div>`;
      break;
    case "analog":
      body = `${context}<div class="clock-face" style="--minute-angle:${Math.floor(demo.seconds / 60) % 60 * 6 - 90}deg" aria-hidden="true"><i></i><i></i><b>12</b><b>3</b><b>6</b><b>9</b></div><span class="sr-only">${clock}</span>${secondary(pairs[0])}`;
      break;
    case "calendar":
      body = `<div class="calendar-head"><strong class="w-title">${esc(title)} ${esc(subtitle)}</strong><span>Seg, 14</span></div><div class="month"><div aria-hidden="true">${["S", "T", "Q", "Q", "S", "S", "D"].map((day) => `<b>${day}</b>`).join("")}</div><div><span class="other-month">30</span>${Array.from({ length: 31 }, (_, index) => {
        const day = index + 1;
        const mark = [day === 14 ? "today" : "", day === frame.markedDay ? "has-event" : ""].join(" ");
        return `<span class="${mark}">${day}</span>`;
      }).join("")}<span class="other-month">1</span><span class="other-month">2</span><span class="other-month">3</span></div></div>${frame.meeting ? `<span class="w-sub calendar-event">${esc(frame.meeting)}</span>` : ""}`;
      break;
    case "ring": {
      const value = parseInt(title, 10) || 75;
      body = `${context}<div class="w-ring" style="--value:${value}%">${heading}</div>${secondary(pairs[0])}${!compact ? secondary(pairs[1]) : ""}`;
      break;
    }
    case "meters": body = `${context}${heading}${meters()}`; break;
    case "faders":
      body = `${context}${heading}<div class="faders">${visible.map(([label, value]) => `<label${seriesTone(label)}><span>${esc(label)}</span><input type="range" min="0" max="100" value="${demo.faders.get(label) ?? parseInt(value, 10)}" data-fader="${esc(label)}" aria-label="${esc(label)}"><output>${demo.faders.get(label) ?? parseInt(value, 10)}%</output></label>`).join("")}</div>`;
      break;
    case "quotas":
      body = `${context}${heading}<div class="quota-rings">${visible.map(([label, value]) => `<div${seriesTone(label)}><i style="--value:${esc(value)}">${esc(value)}</i><span>${esc(label)}</span></div>`).join("")}</div>`;
      break;
    case "chart": body = `${context}${heading}${bars("soft", frame.sample)}${secondary(pairs[0])}`; break;
    case "wave": body = `${context}${heading}${bars("audio", frame.sample)}${secondary(pairs[0])}`; break;
    case "grid": body = `${context}${heading}${actions()}`; break;
    case "world":
    case "list":
    case "check": body = `${context}${heading}${rows()}`; break;
    case "solar":
      body = `<div class="calendar-head"><span class="w-context">Ciclo solar</span><span>São Paulo</span></div><div class="solar-reading"><div><span>Nascer</span><b>${esc(pairs[0]?.[1])}</b></div><div class="orbit-line" aria-hidden="true"><i></i></div><div><span>Pôr do sol</span><b>${esc(title)}</b></div></div>${secondary(pairs[1])}`;
      break;
    case "moon":
      body = `<div class="moon-globe" aria-hidden="true"></div>${context}${heading}${secondary(pairs[0])}`;
      break;
    case "weather":
      body = `${context}<div class="weather-reading">${heading}<div class="weather-symbol" aria-hidden="true">${frame.weather ?? "⛅"}</div></div>${secondary(pairs[0])}`;
      break;
    case "forecast":
      body = `${context}${heading}<div class="forecast">${(compact ? pairs.slice(0, 3) : pairs).map(([label, value], index) => `<div><span>${esc(label)}</span><i aria-hidden="true">${index < 2 ? "☀" : "☁"}</i><b>${esc(value)}</b></div>`).join("")}</div>`;
      break;
    case "media": {
      const userAction = demo.lastAction;
      const paused = userAction === "Pausar" || (userAction !== "Reproduzir" && frame.paused);
      const transport = { Anterior: "‹", Pausar: "Ⅱ", Reproduzir: "▶", Próxima: "›" };
      const controls = pairs.slice(1).map(([label]) => {
        const name = label === "Pausar" && paused ? "Reproduzir" : label;
        return demoAction(demo, name, null, transport[name]);
      }).join("");
      body = `<div class="media-head"><div class="album-art" aria-hidden="true">♫</div><div>${heading}<span class="w-context">${esc(paused ? "Reprodução pausada" : subtitle)}</span></div></div>
        <div class="media-progress"><span>${esc(frame.elapsed ?? pairs[0]?.[0])}</span><i style="--played:${frame.progress ?? 41}%"></i><span>${esc(frame.duration ?? pairs[0]?.[1])}</span></div>
        <div class="w-actions media-actions">${controls}</div>`;
      break;
    }
    case "lyrics":
      body = `${context}${!compact ? secondary(pairs[0]) : ""}${heading}${secondary(pairs[1])}`;
      break;
    case "camera":
    case "image":
      body = `<div class="image-art" aria-hidden="true"></div>${context}${heading}${secondary(pairs[0])}`;
      break;
    case "companion":
      body = `${context}<span class="companion-mark" aria-hidden="true">T</span>${heading}${secondary(pairs[0])}`;
      break;
    case "trackpad":
      body = `${context}<div class="touch-area" aria-hidden="true">+</div>${actions()}`;
      break;
    case "stack":
      body = `${context}${heading}<div class="stack-layer">${secondary(pairs[demo.stackIndex])}</div>${demoAction(demo, "Próximo cartão")}`;
      break;
    case "signal":
      body = `${context}<div class="signal-reading${frame.inactive ? " is-idle" : ""}"><i></i>${heading}</div>${rows()}`;
      break;
    case "control":
    case "timer":
      body = `${context}${heading}${frame.progress !== undefined ? `<div class="timer-progress"><i style="--played:${frame.progress}%"></i></div>` : ""}${pairs.length > 1 || layout === "control" ? actions() : secondary(pairs[0])}`;
      break;
    default:
      body = `${context}${heading}${secondary(pairs[0])}${frame.secondary ? secondary([frame.secondary]) : ""}`;
  }
  const textOnly = item.type === "label";
  const briefTitle = layout === "obs" ? scenes[demo.scene] : layout === "calendar" ? "Seg, 14"
    : ["time", "analog"].includes(layout) ? clock.slice(0, 5) : title;
  const briefDetail = layout === "obs" ? (demo.recording ? "Gravando" : "Em espera")
    : layout === "media" ? (frame.paused ? "Pausado" : "Tocando") : pairs[0]?.join(" · ") ?? item.cat;
  return `<div class="widget-shell" data-tone="${widgetTone(item)}"><div class="widget-art art-${layout}${compact ? " is-compact" : ""}${textOnly ? " text-only" : ""}">${body}</div>
    <div class="widget-brief" aria-label="${esc(briefTitle)} · ${esc(briefDetail)}"><strong>${esc(briefTitle)}</strong><span>${esc(briefDetail)}</span></div></div>`;
}


