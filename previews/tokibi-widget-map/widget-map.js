const $ = (selector) => document.querySelector(selector);
const categoryIcons = {
  "Tempo": "◷",
  "Pessoal": "♡",
  "Clima & Céu": "☀",
  "Computador": "▣",
  "Web & Dados": "◎",
  "IA & Código": "⌘",
  "Layout": "▥",
  "Control Deck": "⌗",
};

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
function widgetTone(item) {
  return widgetTones.get(item.type) ?? "silver";
}

/** Aplica cores próprias a name (rótulo de uma série de telemetria ou provedor), com fallback no tom do widget. */
function seriesTone(name) {
  if (/^(CPU|Microfone|Voz|Codex)$/i.test(name)) return ' data-tone="mint"';
  if (/^(VRAM|RAM|Claude|Trilha|Música)$/i.test(name)) return ' data-tone="lilac"';
  if (/^(GPU|Gemini|SSD D:)$/i.test(name)) return ' data-tone="leaf"';
  if (/^(Desktop|Rede|SSD C:)$/i.test(name)) return ' data-tone="sky"';
  return "";
}

// Converte cada linha editorial (line) em um cartão; pares contêm rótulo e valor curto opcionais.
const designs = new Map(WIDGET_DESIGNS.split("\n").map((line) => {
  const [id, layout, title, subtitle, details = ""] = line.split("|");
  const pairs = details ? details.split(";").map((detail) => detail.split("~")) : [];
  return [id, { layout, title, subtitle, pairs }];
}));
const order = ["obs", "media", "clock", "weather", "sessions", "audio-mixer", "docker", "calendar", "pomodoro", "quotas"];
const ranks = new Map(order.map((id, index) => [id, index]));
const items = [...WIDGET_CATALOG].sort((a, b) => (ranks.get(a.type) ?? order.length) - (ranks.get(b.type) ?? order.length));
const modes = { focus: "Enquadrado", grid: "Tela 12×6", esp: "ESP32-S3" };
const state = {
  category: "", filtered: items, selected: items[0], view: "widgets", mode: "focus", size: "default", expanded: true,
  page: [], lastAction: new Map(), recording: true, streaming: false, scene: 0,
};
const scenes = ["Tela + Câmera", "Conversando", "Intervalo"];
// Cada widget mantém sua última leitura e até três eventos durante a sessão da prévia.
const signalState = new Map();
// O relógio de demonstração avança junto com os eventos, inclusive enquanto outro widget está selecionado.
let demoSeconds = 9 * 3600 + 8 * 60;
let recordingSince = demoSeconds - (14 * 60 + 32);
let feedPlaying = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let feedTimer;
let toastTimeout;

/** Escapa text (texto de entrada) antes de interpolá-lo em elementos ou atributos HTML. */
const esc = (text = "") => String(text).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

/** Normaliza text (rótulo ou termo de busca) para aceitar pesquisa sem acentos. */
const searchable = (text) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
const supportsEsp = (item) => item.espFit === "Compacto OK";
const waveLabel = (item) => item.wave.split(" · ")[0];
const dimensions = (item) => state.size === "min" ? [item.minW, item.minH] : [item.w, item.h];
const hasMin = (item) => item.minW !== item.w || item.minH !== item.h;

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

/** Monta um botão de demonstração; label identifica a ação, value informa o contexto opcional e icon é o glifo visível para controles compactos. */
function action(label, value, icon) {
  const type = state.selected?.type;
  const pressed = state.lastAction.get(type) === label || signalState.get(type)?.frame.activeAction === label;
  const content = icon ? `<span aria-hidden="true">${icon}</span><span class="sr-only">${esc(label)}</span>` : esc(label);
  return `<button class="widget-action${icon ? " round-action" : ""}" type="button" data-action="${esc(label)}" title="${esc(label)}" aria-pressed="${pressed}">${content}${value ? `<small>${esc(value)}</small>` : ""}</button>`;
}

/**
 * Renderiza o conteúdo desenhado para item (registro do catálogo).
 * compact indica layouts com menos espaço; restringe listas, gráficos e ações ao conteúdo principal.
 */
function renderWidget(item, compact) {
  const design = designs.get(item.type);
  const frame = signalState.get(item.type)?.frame ?? {};
  const { layout, title, subtitle, pairs } = { ...design, ...frame };
  const clock = hhmmss(demoSeconds);
  const visible = pairs.slice(0, compact ? (layout === "grid" ? 4 : 2) : 6);
  const context = `<span class="w-context">${esc(subtitle)}</span>`;
  const heading = `<strong class="w-title">${esc(title)}</strong>`;
  const secondary = (pair) => pair ? `<span class="w-sub">${esc(pair.join(" · "))}</span>` : "";
  const actions = () => `<div class="w-actions">${visible.map(([label, value]) => action(label, value)).join("")}</div>`;
  const rows = () => `<div class="w-rows">${visible.map(([label, value]) => `<div><span>${esc(label)}</span>${value ? `<b>${esc(value)}</b>` : ""}</div>`).join("")}</div>`;
  const meters = () => `<div class="w-meters">${visible.map(([label, value]) => `<div${seriesTone(label)}><span>${esc(label)}</span><b>${esc(value)}</b><i style="--value:${parseInt(value, 10)}%"></i></div>`).join("")}</div>`;
  let body;
  switch (layout) {
    case "obs":
      body = `<div class="obs-top"><span class="obs-live ${state.recording ? "" : "is-idle"}"><i></i>${state.recording ? "Gravando" : "Em espera"}</span><time>${hhmmss(state.recording ? demoSeconds - recordingSince : 0)}</time></div>
        <div class="obs-scene">${context}<strong class="w-title">${scenes[state.scene]}</strong></div>
        <div class="obs-audio" data-tone="mint"><span>Áudio <b>${frame.peak ?? -12} dB</b></span>${bars("audio", frame.peak === undefined ? 0 : (frame.peak + 12) / 6)}</div>
        <div class="w-actions obs-actions">${action(state.recording ? "Parar gravação" : "Gravar")}${action(state.streaming ? "Encerrar live" : "Transmitir")}${action("Cenas")}</div>`;
      break;
    case "time":
      body = `<div class="clock-status"><i></i> Estação principal</div><div class="clock-reading" aria-label="${clock}"><strong class="w-title">${clock.slice(0, 5)}</strong><span>${clock.slice(-2)}</span></div>${context}<div class="clock-local">${secondary(pairs[0])}${secondary(pairs[1])}</div>`;
      break;
    case "analog":
      body = `${context}<div class="clock-face" style="--minute-angle:${Math.floor(demoSeconds / 60) % 60 * 6 - 90}deg" aria-hidden="true"><i></i><i></i><b>12</b><b>3</b><b>6</b><b>9</b></div><span class="sr-only">${clock}</span>${secondary(pairs[0])}`;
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
      body = `${context}${heading}<div class="faders">${visible.map(([label, value]) => `<label${seriesTone(label)}><span>${esc(label)}</span><input type="range" min="0" max="100" value="${state.lastAction.get(item.type + label) ?? parseInt(value, 10)}" data-fader="${esc(label)}" aria-label="${esc(label)}"><output>${state.lastAction.get(item.type + label) ?? parseInt(value, 10)}%</output></label>`).join("")}</div>`;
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
      const userAction = state.lastAction.get(item.type);
      const paused = userAction === "Pausar" || (userAction !== "Reproduzir" && frame.paused);
      const transport = { Anterior: "‹", Pausar: "Ⅱ", Reproduzir: "▶", Próxima: "›" };
      const controls = pairs.slice(1).map(([label]) => {
        const name = label === "Pausar" && paused ? "Reproduzir" : label;
        return action(name, null, transport[name]);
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
      body = `${context}${heading}<div class="stack-layer">${secondary(pairs[state.lastAction.get(item.type) ?? 0])}</div>${action("Próximo cartão")}`;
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
  const briefTitle = layout === "obs" ? scenes[state.scene] : layout === "calendar" ? "Seg, 14"
    : ["time", "analog"].includes(layout) ? clock.slice(0, 5) : title;
  const briefDetail = layout === "obs" ? (state.recording ? "Gravando" : "Em espera")
    : layout === "media" ? (frame.paused ? "Pausado" : "Tocando") : pairs[0]?.join(" · ") ?? item.cat;
  return `<div class="widget-shell" data-tone="${widgetTone(item)}"><div class="widget-art art-${layout}${compact ? " is-compact" : ""}${textOnly ? " text-only" : ""}">${body}</div>
    <div class="widget-brief" aria-label="${esc(briefTitle)} · ${esc(briefDetail)}"><strong>${esc(briefTitle)}</strong><span>${esc(briefDetail)}</span></div></div>`;
}

/** Produz a miniatura de item (registro do catálogo) a partir do leiaute e do dado principal. */
function thumbnail(item) {
  const { layout, title } = designs.get(item.type);
  const graphic = ["obs", "wave", "chart"].includes(layout) ? bars(layout === "chart" ? "soft" : "audio")
    : layout === "weather" ? '<i class="thumb-weather">☀</i>' : "";
  return `<span class="thumb thumb-${layout}" data-tone="${widgetTone(item)}" aria-hidden="true"><i class="thumb-decoration"></i><b>${esc(title)}</b>${graphic}</span>`;
}

/** Atualiza a navegação de categorias e seus totais estáveis. */
function renderCategories() {
  const buttons = [["", "▦"], ...Object.entries(categoryIcons)];
  $("#categories").innerHTML = buttons.map(([label, icon]) => {
    const count = label ? items.filter((item) => item.cat === label).length : items.length;
    return `<button type="button" data-category="${esc(label)}" aria-pressed="${state.category === label}"><i aria-hidden="true">${icon}</i><span>${label ? esc(label) : "Todos"}</span><b>${count}</b></button>`;
  }).join("");
}

/** Aplica os filtros atuais e atualiza a seleção quando ela sai do resultado. */
function filterCatalog() {
  const query = searchable($("#search").value.trim());
  const wave = $("#wave").value;
  state.filtered = items.filter((item) => (!state.category || item.cat === state.category)
    && (!wave || waveLabel(item) === wave)
    && searchable(`${item.name} ${item.type} ${item.desc}`).includes(query));
  if (!state.filtered.includes(state.selected)) {
    state.selected = state.filtered[0];
    state.size = "default";
    state.expanded = true;
  }
  renderCatalog();
  $("#catalog-list").scrollTop = 0;
  renderInspector();
}

/** Renderiza itens filtrados com suas miniaturas e dimensões. */
function renderCatalog() {
  $("#results").textContent = `${state.filtered.length} ${state.filtered.length === 1 ? "resultado" : "resultados"}`;
  $("#catalog-list").innerHTML = state.filtered.map((item) => `
    <button class="catalog-item" data-item="${item.type}" aria-pressed="${item === state.selected}" type="button">
      ${thumbnail(item)}
      <span class="catalog-copy"><strong>${esc(item.name)}</strong><small>${esc(item.cat)} <span>·</span> ${item.w}×${item.h}</small></span>
      <span class="list-chevron" aria-hidden="true">›</span>
    </button>`).join("") || '<div class="empty"><b>Nenhum widget encontrado.</b><p>Tente outro termo ou limpe os filtros.</p><button type="button" class="quiet" data-reset>Limpar filtros</button></div>';
}

/** Apresenta item (registro do widget) no palco com w colunas e h linhas selecionadas. */
function renderStage(item, w, h) {
  const fits = supportsEsp(item);
  const tone = widgetTone(item);
  const compact = state.mode === "esp" || state.mode === "grid" || state.size === "min";
  const widget = renderWidget(item, compact);
  if (state.mode === "esp") {
    return `<div class="stage esp-stage" data-tone="${tone}"><div class="device"><div class="device-header"><span data-demo-time>${hhmmss(demoSeconds).slice(0,5)}</span><strong>${esc(item.name)}</strong><span aria-label="Painel conectado">●</span></div>
      <div class="device-screen">${fits ? widget : '<div class="device-unavailable"><span aria-hidden="true">↗</span><b>Ideal para a tela 12×6</b><button class="quiet" type="button" data-mode="grid">Ver na tela 12×6</button></div>'}</div><div class="device-footer"></div></div></div>`;
  }
  if (state.mode === "grid") {
    const column = Math.floor((12 - w) / 2);
    const row = Math.floor((6 - h) / 2);
    return `<div class="stage grid-stage" data-tone="${tone}"><div class="grid-diagram">
      <div class="grid-numbers" aria-hidden="true">${Array.from({ length: 12 }, (_, index) => `<span class="${index >= column && index < column + w ? "occupied" : ""}">${index + 1}</span>`).join("")}</div>
      <div class="grid-rows" aria-hidden="true">${Array.from({ length: 6 }, (_, index) => `<span class="${index >= row && index < row + h ? "occupied" : ""}">${index + 1}</span>`).join("")}</div>
      <div class="grid-board" role="group" aria-label="Grade de 12 por 6. Widget na coluna ${column + 1}, linha ${row + 1}, ocupa ${w} por ${h} células">
        <div class="grid-placement" style="--column:${column + 1};--row:${row + 1};--cols:${w};--rows:${h}">${widget}</div>
      </div></div></div>`;
  }
  const glance = glanceText(item);
  const { layout } = designs.get(item.type);
  const span = w / h;
  const shape = span > 2.4 ? "wide" : span < .82 ? "tall" : "regular";
  return `<div class="stage focus-stage" data-tone="${tone}">
    <div class="stage-system" aria-hidden="true"><span data-demo-time>${hhmmss(demoSeconds).slice(0,5)}</span><span>▰  ▰</span></div>
    <div class="focus-notch" data-shape="${shape}" data-minimum="${state.size === "min"}" data-expanded="${state.expanded}">
      <button type="button" class="notch-trigger" aria-expanded="${state.expanded}" aria-controls="notch-preview-content" data-fold>
        <span class="notch-emblem" aria-hidden="true">${layout === "obs" ? "◉" : categoryIcons[item.cat]}</span>
        <span class="notch-identity"><b>${esc(item.name)}</b><span>${esc(item.cat)}</span></span>
        <span class="notch-glance">${esc(glance)}</span><span class="notch-chevron" aria-hidden="true">${state.expanded ? "⌃" : "⌄"}</span>
      </button>
      <div class="focus-slot" id="notch-preview-content"${state.expanded ? "" : " hidden"}>
        ${widget}
      </div>
    </div>
    <span class="stage-scene" aria-hidden="true">Enseada do Sonho</span>
  </div>`;
}

/** Lê o título que cabe na cápsula recolhida de item (registro atualmente exibido). */
function glanceText(item) {
  const design = designs.get(item.type);
  if (design.layout === "obs") return state.recording ? `REC · ${hhmmss(demoSeconds - recordingSince)}` : "Em espera";
  if (["time", "analog"].includes(design.layout)) return hhmmss(demoSeconds).slice(0,5);
  return signalState.get(item.type)?.frame.title ?? design.title;
}

/** Mostra o último evento de item (registro selecionado) e permite consultar as etapas recentes. */
function renderSignalHistory(item) {
  const events = signalState.get(item.type)?.events ?? [];
  if (!events.length) return '<p class="feed-empty">Aguardando o primeiro evento de exemplo.</p>';
  const [latest, ...previous] = events;
  const line = (event) => `<time>${esc(event.time)}</time><span>${esc(event.label)}</span>`;
  return `<div class="feed-latest">${line(latest)}</div>${previous.length ? `<details class="feed-history"><summary>Eventos anteriores</summary>
    <ul>${previous.map((event) => `<li>${line(event)}</li>`).join("")}</ul></details>` : ""}`;
}

/** Atualiza o inspetor com os modos, ocupação e metadados do widget selecionado. */
function renderInspector() {
  const item = state.selected;
  if (!item) {
    $("#inspector").innerHTML = '<div class="empty empty-inspector"><b>Selecione um widget para abrir a prévia.</b></div>';
    return;
  }
  const [w, h] = dimensions(item);
  const index = state.filtered.indexOf(item);
  const esp = state.mode === "esp";
  const fit = supportsEsp(item);
  const percent = Math.round(w * h / 72 * 100);
  const layoutSize = `${w}×${h}`;
  const devices = { focus: state.expanded ? "Notch aberto" : "Notch compacto", grid: "12 colunas × 6 linhas", esp: "Visor de 3,5″ · 480 × 320" };
  $("#inspector").innerHTML = `
    <div class="preview-controls">
      <strong>Prévia do widget</strong>
      <div class="segmented" role="group" aria-label="Modo de visualização">
        ${Object.entries(modes).map(([mode, label]) => `<button type="button" data-mode="${mode}" aria-pressed="${state.mode === mode}"><span aria-hidden="true">${{ focus: "⛶", grid: "▦", esp: "▣" }[mode]}</span>${label}</button>`).join("")}
      </div>
    </div>
    ${renderStage(item, w, h)}
    <div class="stage-caption"><span><i aria-hidden="true"></i>${devices[state.mode]}</span><span>${esp ? esc(item.espFit) : `<b>${w * h} / 72 células</b> · ${percent}% da tela`}</span></div>
    <section class="signal-feed" aria-label="Eventos simulados do widget">
      <header><div><strong>Eventos de exemplo</strong><span class="feed-state" data-playing="${feedPlaying}">${feedPlaying ? "Em reprodução" : "Pausado"}</span></div><div>
        <button class="quiet" type="button" data-feed="toggle">${feedPlaying ? "Pausar" : "Reproduzir"}</button>
        <button class="quiet" type="button" data-feed="step">Próximo evento <span aria-hidden="true">›</span></button>
      </div></header>
      <div class="signal-history">${renderSignalHistory(item)}</div>
    </section>
    <div class="inspector-head">
      <span class="inspector-icon" data-tone="${widgetTone(item)}" aria-hidden="true">${item.type === "obs" ? "◉" : categoryIcons[item.cat]}</span>
      <div class="inspector-title"><h2>${esc(item.name)}</h2><div><span>${esc(item.cat)}</span><i></i><span>${esc(waveLabel(item))}</span></div></div>
      <div class="stepper" aria-label="Navegar entre resultados"><button type="button" data-step="-1" aria-label="Widget anterior" ${index <= 0 ? "disabled" : ""}>‹</button><button type="button" data-step="1" aria-label="Próximo widget" ${index >= state.filtered.length - 1 ? "disabled" : ""}>›</button></div>
    </div>
    <div class="widget-details">
      <p>${esc(item.desc)}</p>
      <div class="specs">
        <div><span>Tamanho na grade</span>
      ${!esp && hasMin(item) ? `<div class="segmented sizes" role="group" aria-label="Tamanho na grade">
        <button type="button" data-size="default" aria-pressed="${state.size === "default"}">Padrão ${item.w}×${item.h}</button>
        <button type="button" data-size="min" aria-pressed="${state.size === "min"}">Mín. ${item.minW}×${item.minH}</button></div>` : `<b>${item.w}×${item.h} ${hasMin(item) ? `· mínimo ${item.minW}×${item.minH}` : ""}</b>`}
        </div>
        <div><span>ESP32-S3</span><b class="${fit ? "fit" : ""}">${fit ? "✓ " : ""}${esc(item.espFit)}</b></div>
        <div><span>Configuração</span><b>${item.options.length ? `${item.options.length} ${item.options.length === 1 ? "ajuste" : "ajustes"}` : "Sem ajustes"}</b></div>
      </div>
      <details class="technical"><summary>${item.dependencies.length ? "Requisitos e detalhes" : "Detalhes do widget"}</summary><div>
        <p><b>Origem dos dados</b> · ${esc(item.source.replaceAll("`", ""))}</p>
        ${item.dependencies.map(({ name, required, reason }) => `<p><b>${esc(name)}</b> · ${required ? "Obrigatório" : "Opcional"}. ${esc(reason)}</p>`).join("")}
        ${item.options.length ? `<p><b>Ajustes no app</b> · ${item.options.map(esc).join(", ")}</p>` : ""}
      </div></details>
    </div>
    <div class="inspector-foot"><span>Página de destino <b>Home</b></span><button class="primary" type="button" data-add>+ Adicionar à Home <span>${layoutSize}</span></button></div>`;
}

/** Persiste um evento desta sessão. type identifica o widget, entry é seu estado e label é a mensagem exibida. */
function recordSignal(type, entry, label) {
  const time = hhmmss(demoSeconds);
  entry.events = [{ label, time }, ...entry.events.slice(0, 2)];
  signalState.set(type, entry);
}

/** Aplica o próximo evento ao widget selecionado. manual anuncia a ação imediata e permite avançar com a reprodução pausada. */
function advanceSignal(manual = false) {
  const item = state.selected;
  if (!item || state.view !== "widgets" || (!manual && (document.hidden || $("dialog[open]") || document.activeElement?.closest(".widget-shell, .feed-history")))) return;
  const entry = signalState.get(item.type) ?? { cursor: 0, frame: {}, events: [] };
  demoSeconds += 5;
  entry.frame = widgetSignal(item, designs.get(item.type), entry.cursor++, entry.frame, demoSeconds);
  const { frame } = entry;
  if (item.type === "obs") {
    if (frame.recording && !state.recording) recordingSince = demoSeconds;
    if (frame.recording !== undefined) state.recording = frame.recording;
    if (frame.scene !== undefined) state.scene = frame.scene;
  }
  if (frame.paused !== undefined) state.lastAction.delete(item.type);
  recordSignal(item.type, entry, frame.label);

  const shell = $("#inspector .widget-shell");
  if (shell) shell.outerHTML = renderWidget(item, state.mode !== "focus" || state.size === "min");
  if ($(".notch-glance")) $(".notch-glance").textContent = glanceText(item);
  if ($("[data-demo-time]")) $("[data-demo-time]").textContent = hhmmss(demoSeconds).slice(0,5);
  $(".signal-history").innerHTML = renderSignalHistory(item);
  if (manual) notify(frame.label);
}

/** Mantém um único relógio de eventos enquanto a página e o Mapa estão visíveis. */
function syncSignalTimer() {
  clearInterval(feedTimer);
  feedTimer = undefined;
  if (feedPlaying && state.view === "widgets" && !document.hidden) {
    feedTimer = setInterval(advanceSignal, 4800);
  }
}

/** Exibe uma confirmação transitória; message é o texto apresentado na região de status. */
function notify(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { toast.hidden = true; }, 2700);
}

/** Alterna para view (aba local); coleção abre um diálogo por cima da aba atual. */
function showView(view) {
  if (view === "collection") {
    renderCollection();
    $("#collection").showModal();
    return;
  }
  state.view = view;
  syncSignalTimer();
  $("#widget-view").hidden = view === "gadgets";
  $("#gadgets-view").hidden = view !== "gadgets";
  $("#map-view").hidden = view !== "widgets";
  $("#taskbar-view").hidden = view !== "taskbar";
  // Marca a aba atual na navegação global e, em seguida, na navegação de Widgets.
  for (const button of document.querySelectorAll(".appnav button, .sections button")) {
    const active = button.dataset.view === view || (view === "taskbar" && button.matches(".appnav [data-view=widgets]"));
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
}

/** Mostra item (registro do catálogo) e mantém seu botão visível ao navegar pelo inspetor. */
function selectItem(item) {
  const old = state.selected;
  state.selected = item;
  state.size = "default";
  state.expanded = true;
  if (old) $(`[data-item="${old.type}"]`)?.setAttribute("aria-pressed", "false");
  const button = $(`[data-item="${item.type}"]`);
  button?.setAttribute("aria-pressed", "true");
  const list = $("#catalog-list");
  if (button && button.offsetTop < list.scrollTop) list.scrollTop = button.offsetTop;
  if (button && button.offsetTop + button.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = button.offsetTop + button.offsetHeight - list.clientHeight;
  }
  renderInspector();
}

/** Mostra as posições atuais da Home e seus controles de remoção. */
function renderCollection() {
  $("#collection-count").textContent = state.page.length;
  $("#collection-content").innerHTML = state.page.length ? `<div class="home-grid" aria-label="Ocupação da página Home">
    ${state.page.map(({ item, x, y, w, h }) => `<span title="${esc(item.name)}" data-tone="${widgetTone(item)}" style="grid-area:${y + 1}/${x + 1}/span ${h}/span ${w}">${esc(item.name)}</span>`).join("")}
    </div><div class="secondary-list">${state.page.map(({ item, w, h }, index) => `<div><span><b>${esc(item.name)}</b><small>${w}×${h}</small></span><button type="button" class="quiet" data-remove="${index}" aria-label="Remover ${esc(item.name)}">Remover</button></div>`).join("")}</div>`
    : '<p>A Home está vazia. Adicione um widget pelo Mapa.</p>';
}

/** Adiciona o widget escolhido no primeiro retângulo livre da página simulada. */
function addToHome() {
  const item = state.selected;
  const [w, h] = dimensions(item);
  // Visita cada origem da grade que comporta o widget; o primeiro lugar sem sobreposição encerra a busca.
  for (let y = 0; y <= 6 - h; y++) {
    for (let x = 0; x <= 12 - w; x++) {
      const overlaps = state.page.some((p) => x < p.x + p.w && x + w > p.x && y < p.y + p.h && y + h > p.y);
      if (!overlaps) {
        state.page.push({ item, x, y, w, h });
        renderCollection();
        notify(`${item.name} adicionado à Home.`);
        return;
      }
    }
  }
  notify(`Não há espaço para ${w}×${h} na Home. Remova um widget em Minha página.`);
}

/** Simula actionName (rótulo do comando) apenas no estado local do widget escolhido. */
function runAction(actionName) {
  const type = state.selected.type;
  const last = state.lastAction.get(type);
  if (type === "obs") {
    if (actionName === "Cenas") state.scene = (state.scene + 1) % scenes.length;
    else if (actionName === "Transmitir" || actionName === "Encerrar live") state.streaming = !state.streaming;
    else {
      state.recording = !state.recording;
      if (state.recording) recordingSince = demoSeconds;
    }
  }
  state.lastAction.set(type, type === "stack" ? ((last ?? 0) + 1) % 3 : actionName);
  const entry = signalState.get(type) ?? { cursor: 0, frame: {}, events: [] };
  const message = type === "obs" && actionName === "Cenas" ? `Cena: ${scenes[state.scene]}` : actionName;
  recordSignal(type, entry, `Controle local · ${message}`);
  renderInspector();
  [...document.querySelectorAll("[data-action]")].find((button) => button.dataset.action === actionName)?.focus({ preventScroll: true });
  notify(message);
}

/** Distribui cliques dos controles do mockup; event é o evento de clique recebido do navegador. */
document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { view, category, item, mode, size, action: actionName, step, remove, reset, add, fold, feed } = button.dataset;
  if (view) showView(view);
  else if (category !== undefined || reset !== undefined) {
    state.category = category ?? "";
    if (reset !== undefined) { $("#search").value = ""; $("#wave").value = ""; }
    renderCategories();
    filterCatalog();
    if (reset !== undefined) $("#search").focus();
    else $(`[data-category="${category}"]`)?.focus({ preventScroll: true });
  } else if (item) {
    selectItem(state.filtered.find((entry) => entry.type === item));
    if (matchMedia("(max-width: 760px)").matches) $("#inspector").scrollIntoView({ block: "start" });
  } else if (mode || size) {
    if (mode) {
      state.mode = mode;
      state.expanded = true;
    }
    if (size) state.size = size;
    renderInspector();
    $(mode ? `.preview-controls [data-mode="${mode}"]` : `[data-size="${size}"]`)?.focus();
  } else if (fold !== undefined) {
    state.expanded = !state.expanded;
    renderInspector();
    $("[data-fold]")?.focus({ preventScroll: true });
  } else if (feed === "toggle") {
    feedPlaying = !feedPlaying;
    syncSignalTimer();
    button.textContent = feedPlaying ? "Pausar" : "Reproduzir";
    const playback = $(".feed-state");
    playback.dataset.playing = feedPlaying;
    playback.textContent = feedPlaying ? "Em reprodução" : "Pausado";
  } else if (feed === "step") {
    advanceSignal(true);
    syncSignalTimer();
  } else if (step) {
    selectItem(state.filtered[state.filtered.indexOf(state.selected) + Number(step)]);
    const next = $(`[data-step="${step}"]:not(:disabled)`) ?? $("[data-step]:not(:disabled)");
    next?.focus();
  } else if (add !== undefined) addToHome();
  else if (remove !== undefined) {
    state.page.splice(Number(remove), 1);
    renderCollection();
    $("[data-remove]")?.focus();
  } else if (actionName) runAction(actionName);
});

/** Atualiza a leitura de um fader com event (entrada de alteração vinda do navegador). */
$("#inspector").addEventListener("input", (event) => {
  const input = event.target;
  if (!input.dataset.fader) return;
  state.lastAction.set(state.selected.type + input.dataset.fader, input.value);
  input.nextElementSibling.value = `${input.value}%`;
});
$("#search").addEventListener("input", filterCatalog);
$("#wave").addEventListener("change", filterCatalog);
$("#open-about").addEventListener("click", () => $("#about").showModal());
document.addEventListener("visibilitychange", syncSignalTimer);

/** Abre a busca com "/" se event (evento de teclado) ocorre fora de um campo, na tela do Mapa. */
document.addEventListener("keydown", (event) => {
  if (event.key !== "/" || state.view !== "widgets" || event.target.matches("input, select") || $("dialog[open]")) return;
  event.preventDefault();
  $("#search").focus();
});

renderCategories();
renderCatalog();
renderInspector();
syncSignalTimer();
