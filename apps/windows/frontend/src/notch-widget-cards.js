/* Cartões do catálogo no iframe opaco. As respostas são dados locais e as ações usam as pontes do Notch. */
(() => {
  const panel = document.querySelector("#panel-widgets");
  const notch = panel.closest(".dynamic-notch");
  const localTime = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const shortDate = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
  const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });
  const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  const worldClocks = [
    ["Tallinn", "Europe/Tallinn"], ["Istanbul", "Europe/Istanbul"], ["London", "Europe/London"],
    ["New York", "America/New_York"], ["Tokyo", "Asia/Tokyo"],
  ].map(([name, timeZone]) => ({
    name, format: new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone }),
  }));
  const allowed = new Set(["clock", "analog", "worldclock", "calendar", "progress", "weather", "forecast", "sun",
    "media", "stat-cpu", "stat-gpu", "stat-ram", "stat-network"]);
  const weatherIds = new Set(["weather", "forecast", "sun"]);
  let cards = [];
  let timer = 0;
  let metricsAt = 0;
  let weatherAt = 0;
  let metrics = null;
  let weather = null;
  let media = null;
  let metricHistory = [];
  let activePage = "";

  /** Informa se há um consumidor visível para atualizações periódicas. */
  function active() {
    return !notch.hidden && !panel.hidden && notch.dataset.state === "open" &&
      !panel.hasAttribute("data-paused") && document.visibilityState !== "hidden" && cards.length > 0;
  }

  /** Atualiza texto e preserva o nó para evitar relayout e saltos de foco.
   * @param {HTMLElement} node Elemento que mostra o valor do cartão.
   * @param {string} value Texto já formatado para substituição.
   */
  function setText(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  /** Insere uma parte estática de um cartão com texto opcional.
   * @param {HTMLElement} parent Cartão ou seção que recebe o novo nó.
   * @param {string} tag Elemento HTML escolhido pelo renderer.
   * @param {string} name Classe local usada para estilizar a parte.
   * @param {string} text Rótulo opcional inserido como texto.
   */
  function part(parent, tag, name, text = "") {
    const node = document.createElement(tag);
    node.className = name;
    node.textContent = text;
    parent.append(node);
    return node;
  }

  /** Cria o título, agrupa as leituras no corpo e reserva o rodapé para gráficos e ações.
   * @param {{id:string,label:string}} widget Identificador permitido e nome do catálogo.
   */
  function cardFor(widget) {
    const element = document.createElement("article");
    element.className = "notch-widget-card";
    element.dataset.widget = widget.id;
    const metricNames = { "stat-cpu": "Processador", "stat-gpu": "Placa de vídeo", "stat-ram": "Memória RAM", "stat-network": "Rede" };
    part(element, "h3", "notch-widget-title", metricNames[widget.id] ?? widget.label);
    const body = part(element, "div", "notch-widget-body");
    const copy = part(body, "div", "notch-widget-copy");
    const value = part(copy, "p", "notch-widget-value");
    const detail = part(copy, "p", "notch-widget-detail");
    const footer = part(element, "footer", "notch-widget-footer");
    const card = { ...widget, element, value, detail };
    switch (widget.id) {
      case "clock": {
        const time = part(copy, "div", "notch-widget-time");
        copy.prepend(time);
        time.append(value);
        card.seconds = part(time, "span", "notch-widget-seconds");
        card.track = part(footer, "div", "notch-widget-track");
        card.track.setAttribute("aria-hidden", "true");
        break;
      }
      case "analog":
        card.dial = part(body, "div", "notch-widget-dial");
        card.dial.setAttribute("aria-hidden", "true");
        card.dial.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
        break;
      case "worldclock": {
        copy.remove();
        const zones = part(body, "dl", "notch-widget-zones");
        // Cada fuso ganha uma linha estável para que só os valores mudem a cada minuto.
        card.zones = worldClocks.map(({ name }) => {
          const row = part(zones, "div", "notch-widget-zone");
          part(row, "dt", "", name);
          return part(row, "dd", "");
        });
        break;
      }
      case "calendar":
        card.month = part(body, "div", "notch-widget-month");
        break;
      case "progress": {
        card.ring = part(body, "div", "notch-widget-progress-ring");
        card.ring.setAttribute("aria-hidden", "true");
        const month = part(footer, "div", "notch-widget-readout");
        part(month, "span", "", "Do mês");
        card.monthProgress = part(month, "strong", "");
        card.track = part(footer, "div", "notch-widget-track");
        card.track.setAttribute("aria-hidden", "true");
        break;
      }
      case "weather":
        card.condition = part(copy, "p", "notch-widget-extra");
        card.weatherIcon = part(body, "span", "notch-widget-weather-icon");
        card.weatherIcon.setAttribute("aria-hidden", "true");
        card.extra = part(footer, "p", "notch-widget-extra");
        break;
      case "forecast":
        card.forecast = part(body, "div", "notch-widget-forecast");
        break;
      case "sun": {
        card.solar = part(body, "div", "notch-widget-solar");
        card.solar.setAttribute("aria-hidden", "true");
        part(card.solar, "i", "notch-widget-sun");
        part(card.solar, "i", "notch-widget-moon");
        card.solarTimes = part(footer, "dl", "notch-widget-solar-times");
        const sunrise = part(card.solarTimes, "div", "");
        const sunset = part(card.solarTimes, "div", "");
        part(sunrise, "dt", "", "Nascer do sol");
        card.sunrise = part(sunrise, "dd", "");
        part(sunset, "dt", "", "Pôr do sol");
        card.sunset = part(sunset, "dd", "");
        break;
      }
      case "media": {
        card.cover = part(body, "div", "notch-widget-cover");
        body.prepend(card.cover);
        card.cover.setAttribute("aria-hidden", "true");
        card.cover.hidden = true;
        part(card.cover, "span", "", "♫");
        card.artwork = part(card.cover, "img", "");
        card.artwork.alt = "";
        card.artwork.hidden = true;
        card.track = part(footer, "div", "notch-widget-track");
        card.track.setAttribute("aria-hidden", "true");
        card.track.hidden = true;
        card.controls = part(footer, "div", "notch-widget-media-controls");
        card.controls.hidden = true;
        card.extra = part(card.controls, "p", "notch-widget-extra");
        card.action = part(card.controls, "button", "notch-widget-action");
        card.action.type = "button";
        // Usa a ação de reprodução já autorizada pela janela do Notch.
        card.action.addEventListener("click", () => {
          window.parent.postMessage({ type: "tokibi-top-notch-media-control", action: "play_pause" }, "*");
        });
        break;
      }
      default:
        if (widget.id.startsWith("stat-")) {
          if (widget.id === "stat-network") {
            card.transmit = part(body, "div", "notch-widget-copy notch-widget-transmit");
            card.txValue = part(card.transmit, "p", "notch-widget-value");
            part(card.transmit, "p", "notch-widget-detail", "Envio");
          }
          card.chart = part(footer, "canvas", "notch-widget-chart");
          card.chart.width = 320;
          card.chart.height = 58;
          card.chart.setAttribute("aria-hidden", "true");
        }
    }
    if (weatherIds.has(widget.id)) {
      card.action = part(footer, "button", "notch-widget-action", "Escolher cidade");
      card.action.type = "button";
      card.action.hidden = true;
      // Mantém a escolha da cidade no controle de clima já usado pelo Calendário.
      card.action.addEventListener("click", () => {
        document.querySelector("#panel-calendar-button").click();
        const city = document.querySelector("#notch-weather-city-toggle");
        if (city.getAttribute("aria-expanded") !== "true") city.click();
        city.focus();
      });
    }
    return card;
  }

  /** Formata uma leitura numérica que pode estar ausente.
   * @param {number|null|undefined} value Medida numérica vinda do snapshot.
   * @param {string} unit Unidade escrita após a medida.
   */
  function number(value, unit) {
    return Number.isFinite(value) && value >= 0 ? decimal.format(value) + unit : "—";
  }

  /** Formata temperatura em Celsius, inclusive temperaturas negativas.
   * @param {number|null|undefined} value Medida da previsão.
   */
  function temperature(value) {
    return Number.isFinite(value) ? Math.round(value) + "°" : "—";
  }

  /** Atualiza uma faixa de progresso sem reenviar dimensões idênticas ao CSS.
   * @param {HTMLElement} node Elemento visual da faixa ou do anel.
   * @param {number} ratio Fração normalizada entre zero e um.
   */
  function setProgress(node, ratio) {
    const fill = Math.max(0, Math.min(100, ratio * 100)).toFixed(1) + "%";
    if (node.style.getPropertyValue("--fill") !== fill) node.style.setProperty("--fill", fill);
  }

  /** Distribui a capa, a faixa e os controles conforme os dados disponíveis na sessão.
   * @param {ReturnType<typeof cardFor>} card Cartão de música e seus elementos estáveis.
   */
  function updateMedia(card) {
    if (card.mediaSource === media) return;
    card.mediaSource = media;
    const artwork = media?.available ? media.artworkDataUrl : null;
    const valid = typeof artwork === "string" && artwork.length <= 22_000 &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(artwork);
    if (valid) {
      if (card.artwork.getAttribute("src") !== artwork) card.artwork.src = artwork;
    } else if (card.artwork.hasAttribute("src")) card.artwork.removeAttribute("src");
    card.artwork.hidden = !valid;
    card.cover.hidden = !media?.available;
    const position = media?.positionSeconds;
    const duration = media?.durationSeconds;
    const timed = media?.available && Number.isFinite(position) && position >= 0 && Number.isFinite(duration) && duration > 0;
    const canPlay = media?.available && media.canPlayPause;
    card.track.hidden = !timed;
    card.controls.hidden = !timed && !canPlay;
    card.action.hidden = !canPlay;
    setText(card.action, media?.playing ? "Pausar" : "Reproduzir");
    if (timed) setProgress(card.track, position / duration);
    /** Formata os segundos da sessão como minutos e segundos no cartão. */
    const minutes = (seconds) => Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
    setText(card.extra, timed ? minutes(position) + " / " + minutes(duration) : "");
  }

  /** Atualiza o desenho do clima somente quando o código visual mudar.
   * @param {HTMLElement} icon Elemento reservado para a ilustração do Tokibi.
   * @param {string} kind Identificador fechado retornado pela tradução do clima.
   * @param {HTMLElement} root Raiz que contém o ícone para a montagem do desenho.
   */
  function weatherArt(icon, kind, root) {
    if ((icon.dataset.weatherKind ?? "") === kind) return;
    icon.dataset.weatherKind = kind;
    icon.classList.toggle("tokibi-weather-icon", Boolean(kind));
    if (kind) mountWeatherIcons(root);
    else icon.replaceChildren();
  }

  /** Monta até quatro colunas de temperatura, com métricas e arte do mesmo período.
   * @param {ReturnType<typeof cardFor>} card Cartão de previsão.
   * @param {object[]|undefined} daily Previsões diárias normalizadas pelo Core.
   */
  function updateForecast(card, daily) {
    if (card.forecastSource === daily) return;
    card.forecastSource = daily;
    const points = Array.isArray(daily) ? daily.slice(0, 4).filter((point) => point && typeof point === "object") : [];
    const temperatures = points.flatMap(({ low, temperature }) => [low, temperature]).filter(Number.isFinite);
    const min = Math.min(...temperatures);
    const range = Math.max(1, Math.max(...temperatures) - min);
    card.forecast.replaceChildren();
    // Cada ponto tem um ícone e uma faixa comparada com os demais dias visíveis.
    for (const [index, point] of points.entries()) {
      const column = part(card.forecast, "div", "notch-widget-forecast-day");
      const date = new Date(point.time + "T12:00:00Z");
      const label = index === 0 ? "Hoje" : Number.isFinite(date.getTime()) ? weekday.format(date).replace(".", "") : "Dia";
      part(column, "span", "", label);
      const icon = part(column, "span", "notch-widget-forecast-icon");
      icon.setAttribute("aria-hidden", "true");
      weatherArt(icon, notchWeatherCondition(point.code, true)[0], column);
      const bar = part(column, "div", "notch-widget-forecast-bar");
      if (Number.isFinite(point.temperature)) setProgress(bar, 0.24 + 0.76 * (point.temperature - min) / range);
      const readings = part(column, "div", "notch-widget-forecast-readings");
      part(readings, "span", "notch-widget-forecast-low", temperature(point.low)).setAttribute("aria-hidden", "true");
      part(readings, "strong", "", temperature(point.temperature)).setAttribute("aria-hidden", "true");
      readings.setAttribute("role", "group");
      readings.setAttribute("aria-label", "Mínima " + temperature(point.low) + ", máxima " + temperature(point.temperature));
    }
  }

  /** Posiciona o sol entre o nascer e o pôr do sol na hora da cidade indicada pela previsão.
   * @param {HTMLElement} solar Elemento que contém a trajetória e seus astros.
   * @param {object|undefined} forecast Previsão da cidade com horário local e horários solares.
   */
  function updateSolar(solar, forecast) {
    const minutes = (time) => {
      const match = typeof time === "string" && time.match(/(\d{2}):(\d{2})$/);
      return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
    };
    const sunrise = minutes(forecast?.sunrise);
    const sunset = minutes(forecast?.sunset);
    const now = minutes(forecast?.current?.time);
    const daytime = sunset > sunrise && now >= sunrise && now <= sunset;
    solar.toggleAttribute("data-night", !daytime);
    const progress = daytime ? (now - sunrise) / (sunset - sunrise) : 0;
    solar.style.setProperty("--solar-x", (8 + progress * 84) + "%");
    solar.style.setProperty("--solar-y", (10 + Math.sin(progress * Math.PI) * 66) + "%");
  }

  /** Traça as últimas leituras recebidas no painel. Ausência de amostras não gera curva.
   * @param {ReturnType<typeof cardFor>} card Cartão de métrica e seu canvas local.
   * @param {string} key Campo numérico no recorte de telemetria.
   */
  function drawMetric(card, key) {
    if (card.samples === metricHistory) return;
    card.samples = metricHistory;
    const values = metricHistory.map((sample) => sample[key]).filter((value) => Number.isFinite(value) && value >= 0);
    const canvas = card.chart;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    if (!values.length) return;
    const color = getComputedStyle(card.element).getPropertyValue("--widget-color").trim();
    const limit = key === "cpu" || key === "gpu" ? 100 : Math.max(1, ...values);
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "transparent");
    const points = values.map((value, index) => [
      values.length === 1 ? width / 2 : 3 + index * (width - 6) / (values.length - 1),
      height - 5 - Math.min(value / limit, 1) * (height - 10),
    ]);
    if (points.length === 1) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(...points[0], 3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    // Desenha a curva com as amostras na ordem em que o Notch as recebeu.
    for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.lineTo(points.at(-1)[0], height);
    ctx.lineTo(points[0][0], height);
    ctx.closePath();
    ctx.globalAlpha = 0.36;
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** Usa o ciclo lunar médio adotado pelo Painel para exibir uma fase aproximada.
   * @param {Date} now Data de referência para estimar a idade da lua.
   */
  function moonLabel(now) {
    const synodicDays = 29.53058867;
    const days = (now.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86_400_000;
    const phase = ((days % synodicDays) + synodicDays) % synodicDays;
    const labels = ["Lua nova", "Crescente", "Quarto crescente", "Gibosa crescente", "Lua cheia",
      "Gibosa minguante", "Quarto minguante", "Minguante"];
    return labels[Math.round(phase * labels.length / synodicDays) % labels.length];
  }

  /** Monta a miniatura do mês uma vez por dia, com destaque do dia atual.
   * @param {HTMLElement} month Grade pertencente ao cartão Calendário.
   * @param {Date} now Dia de referência no relógio local do desktop.
   */
  function updateMonth(month, now) {
    const stamp = now.toDateString();
    if (month.dataset.stamp === stamp) return;
    month.dataset.stamp = stamp;
    const first = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
    const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const content = document.createDocumentFragment();
    // Insere sete cabeçalhos para manter o alinhamento das semanas.
    for (const label of ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]) {
      const node = document.createElement("span");
      node.dataset.weekday = "";
      node.textContent = label;
      content.append(node);
    }
    // A grade começa pelos espaços anteriores ao dia 1 e termina no último dia do mês.
    for (let day = 1 - first; day <= days; day++) {
      const node = document.createElement("span");
      if (day === now.getDate()) {
        node.dataset.today = "";
        node.setAttribute("aria-current", "date");
      }
      if (day > 0) node.textContent = String(day);
      content.append(node);
    }
    month.replaceChildren(content);
  }

  /** Mostra a leitura mais recente e mantém ações indisponíveis fora do foco.
   * @param {ReturnType<typeof cardFor>} card Nós DOM de um cartão compatível.
   * @param {Date} now Instante local compartilhado pelos relógios e pelo calendário.
   */
  function updateCard(card, now) {
    const forecast = weather?.forecast;
    let value;
    let detail = "";
    switch (card.id) {
      case "analog":
        // Atualiza os três ponteiros com o mesmo relógio. O título mantém uma leitura textual acessível.
        [now.getHours() * 30 + now.getMinutes() / 2, now.getMinutes() * 6, now.getSeconds() * 6]
          .forEach((angle, index) => card.dial.children[index].style.setProperty("--angle", angle + "deg"));
        value = localTime.format(now);
        detail = shortDate.format(now);
        break;
      case "clock":
        value = localTime.format(now).slice(0, 5);
        detail = shortDate.format(now);
        setText(card.seconds, String(now.getSeconds()).padStart(2, "0"));
        setProgress(card.track, now.getSeconds() / 60);
        card.element.toggleAttribute("data-night", now.getHours() < 6 || now.getHours() >= 18);
        break;
      case "worldclock":
        // Atualiza somente o horário local de cada fuso, mantendo as cidades na ordem do catálogo.
        worldClocks.forEach(({ format }, index) => setText(card.zones[index], format.format(now)));
        return;
      case "calendar":
        value = monthName.format(now);
        updateMonth(card.month, now);
        break;
      case "progress": {
        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        const day = (now.getHours() * 60 + now.getMinutes()) / 1440;
        const month = (now.getDate() - 1 + day) / daysInMonth;
        value = Math.floor(day * 100) + "%";
        detail = "Do dia";
        setText(card.monthProgress, Math.floor(month * 100) + "%");
        setProgress(card.ring, day);
        setProgress(card.track, month);
        break;
      }
      case "media":
        value = media?.available && typeof media.title === "string" ? media.title.slice(0, 96) : "Sem mídia ativa";
        detail = media?.available ? [media.artist, media.provider].filter((text) => typeof text === "string" && text)
          .join(" · ").slice(0, 150) : "";
        updateMedia(card);
        break;
      case "weather":
      case "forecast":
      case "sun": {
        const current = forecast?.current;
        value = weather?.phase === "loading" ? "Consultando…" : "Clima indisponível";
        const city = String(weather?.city ?? "").slice(0, 120);
        if (current) {
          value = card.id === "weather" ? temperature(current.temperature) : city;
          if (card.id === "weather") detail = city;
        }
        if (card.id === "sun") {
          detail = moonLabel(now);
          card.solarTimes.hidden = !current;
          setText(card.sunrise, String(forecast?.sunrise ?? "—").slice(0, 5));
          setText(card.sunset, String(forecast?.sunset ?? "—").slice(0, 5));
          if (card.solarSource !== forecast || !card.solar.style.getPropertyValue("--solar-x")) {
            card.solarSource = forecast;
            updateSolar(card.solar, forecast);
            card.element.toggleAttribute("data-night", card.solar.hasAttribute("data-night"));
          }
        } else if (card.id === "weather") {
          const [kind, label] = notchWeatherCondition(current?.code, current?.is_day);
          setText(card.condition, kind ? label : "");
          weatherArt(card.weatherIcon, kind, card.element);
          card.element.toggleAttribute("data-night", current?.is_day === false);
          setText(card.extra, current && Number.isFinite(forecast?.humidity) ? "Umidade " + Math.round(forecast.humidity) + "%" : "");
        } else {
          updateForecast(card, forecast?.daily);
          const days = card.forecast.childElementCount;
          if (current && days) detail = days === 1 ? "Hoje" : "Próximos " + days + " dias";
        }
        if (weather?.phase === "choose") value = "Escolha uma cidade";
        card.action.hidden = weather?.phase !== "choose";
        break;
      }
      case "stat-cpu":
        value = number(metrics?.cpu, "%");
        detail = "Uso de CPU";
        drawMetric(card, "cpu");
        break;
      case "stat-gpu":
        value = number(metrics?.gpu, "%");
        detail = metrics && metrics.gpu == null ? "GPU indisponível" : "Uso de GPU";
        drawMetric(card, "gpu");
        break;
      case "stat-ram":
        value = number(metrics ? metrics.ramMib / 1024 : null, " GiB");
        detail = "Memória em uso";
        drawMetric(card, "ramMib");
        break;
      case "stat-network":
        value = number(metrics?.rxKib, " KiB/s");
        detail = "Recebimento";
        card.transmit.hidden = !metrics;
        setText(card.txValue, number(metrics?.txKib, " KiB/s"));
        drawMetric(card, "rxKib");
        break;
    }
    if (card.chart) {
      card.chart.hidden = !metrics;
      if (!metrics) detail = "Aguardando dados do Windows";
    }
    setText(card.value, value ?? "—");
    setText(card.detail, detail);
  }

  /** Atualiza apenas os cartões visíveis e pede amostras de cache em intervalos limitados. */
  function refresh() {
    if (!active()) return;
    const now = new Date();
    cards.forEach((card) => updateCard(card, now));
    const time = now.getTime();
    if (time - metricsAt >= 5_000 && cards.some(({ id }) => id.startsWith("stat-"))) {
      metricsAt = time;
      window.parent.postMessage({ type: "tokibi-notch-widget-metrics-request" }, "*");
    }
    if (time - weatherAt >= 60_000 && cards.some(({ id }) => weatherIds.has(id))) {
      weatherAt = time;
      window.parent.postMessage({ type: "tokibi-weather-request", action: "open" }, "*");
    }
  }

  /** Arma um único relógio do painel enquanto a aba de cartões estiver aberta. */
  function sync() {
    if (active()) {
      if (timer) return;
      metricsAt = weatherAt = 0;
      refresh();
      timer = window.setInterval(refresh, 1_000);
    } else if (timer) {
      window.clearInterval(timer);
      timer = 0;
    }
  }

  // Recebe a seleção validada pelo documento e preserva nós e foco na reordenação.
  panel.addEventListener("tokibi-notch-widgets", (event) => {
    const custom = !Array.isArray(event.detail);
    const page = custom ? event.detail.page : "";
    const pageChanged = page !== activePage;
    const previous = new Map(pageChanged ? [] : cards.map((card) => [card.instance, card]));
    const savedFocus = document.activeElement;
    const seen = new Set();
    const next = [];
    // Percorre a seleção limitada e reutiliza os cartões que continuam na composição.
    const widgets = custom ? event.detail.widgets.slice(0, 24) : event.detail.slice(0, allowed.size);
    for (const placement of widgets) {
      const id = custom ? placement?.widget : placement?.id;
      const instance = placement?.id;
      if (!allowed.has(id) || seen.has(instance) || typeof placement.label !== "string") continue;
      seen.add(instance);
      const reused = previous.get(instance);
      const card = reused?.id === id ? reused : cardFor({ id, instance, label: placement.label.slice(0, 100) });
      if (custom) {
        card.element.style.gridColumn = (placement.col + 1) + " / span " + placement.w;
        card.element.style.gridRow = (placement.row + 1) + " / span " + placement.h;
        card.element.dataset.instance = instance;
        card.element.dataset.widgetRows = String(placement.h);
      }
      next.push(card);
    }
    panel.toggleAttribute("data-page-grid", custom);
    activePage = page;
    if (pageChanged || next.length !== cards.length || next.some((card, index) => card !== cards[index])) {
      cards = next;
      panel.replaceChildren(...cards.map(({ element }) => element));
      if (custom && !cards.length) part(panel, "p", "notch-widget-page-empty", "Adicione widgets a esta aba em Editar abas.");
      if (panel.contains(savedFocus)) savedFocus.focus();
      metricsAt = weatherAt = 0;
      refresh();
    }
    sync();
  });
  // Dados recebidos são apresentados por textContent e nenhuma ação é executada automaticamente.
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (data?.type === "tokibi-top-notch-media") media = data.payload;
    else if (data?.type === "tokibi-weather-state") weather = data;
    else if (data?.type === "tokibi-notch-widget-metrics") {
      metrics = data.payload;
      if (metrics && active()) metricHistory = [...metricHistory.slice(-15), metrics];
    }
    else return;
    refresh();
  });
  new MutationObserver(sync).observe(notch, { attributes: true, attributeFilter: ["data-panel", "data-state", "hidden"] });
  new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ["data-paused"] });
  document.addEventListener("visibilitychange", sync);
})();
