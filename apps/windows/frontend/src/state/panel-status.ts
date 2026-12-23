import type {
  GadgetsDeckCommand, GadgetsDeckTaskStatus, GadgetsDeviceBattery, GadgetsSteamGameItem, GadgetsSteamRuntime, GadgetsSystemTelemetry,
} from "./gadgets-hub.js";

/** Bateria do celular lida no próprio aparelho ou enviada por ele ao PC. */
export interface PanelPhoneBattery {
  percent: number;
  charging: boolean;
  temperatureC?: number;
}

/** Regra mostrada no cartão. O Companion recebe somente nome e estado. */
export interface PanelRule {
  id: string;
  name: string;
  enabled: boolean;
}

/** Dados do PC e do celular usados pelos cartões de estado. */
export interface PanelStatusState {
  phone: PanelPhoneBattery | null;
  system: Partial<Pick<GadgetsSystemTelemetry,
    | "batteryPresent" | "batteryPercent" | "batteryCharging" | "deviceBatteries" | "devTasks"
    | "gpuPercent" | "gpuVramUsedMb" | "gpuVramTotalMb" | "cpuPercent">>;
  rules: readonly PanelRule[];
  activeRuleIds: readonly string[];
  rulesPausedUntilEpoch?: number | null;
  steam?: Partial<GadgetsSteamRuntime>;
}

/** Cartão salvo ou camada do Smart Stack. */
interface StatusWidget {
  id: string;
  type: string;
  w: number;
  h: number;
  options?: Record<string, string>;
}

/** Prefixo das classes da interface que monta o cartão: Companion (`tm`) ou Painel (`gh-lp`). */
type StatusNamespace = "tm" | "gh-lp";

type Escape = (value: string) => string;

const MINT = "#2ee0b6";
const BLUE = "#58a6ff";
const GREEN = "#40d67e";
const AMBER = "#f4a83e";
const RED = "#e84a58";

/** Título e cor usados quando a opção `title` está vazia. As chaves são os tipos montados por este módulo. */
const HEADS: Readonly<Record<string, readonly [string, string]>> = {
  battery: ["Bateria do telefone", GREEN], batteries: ["Baterias", GREEN], chargecare: ["Cuidado com a bateria", GREEN],
  rules: ["Regras", MINT], "task-runner": ["Build e testes", BLUE], "dev-servers": ["Acesso ao Tokibi", GREEN],
  "steam-playing": ["Steam", "#60a5fa"],
};

/** Títulos padrão antigos do catálogo, gravados em inglês. */
const LEGACY_TITLES = new Set(["Batteries", "Rules"]);

/** Limita `value` a um percentual inteiro. */
const percent = (value: unknown): number => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));

/** Texto da opção `key`, sem espaços nas pontas. */
const option = (options: Record<string, string> | undefined, key: string): string => options?.[key]?.trim() ?? "";

/** Lê uma opção liga/desliga, com `fallback` quando não há valor salvo. */
function flag(options: Record<string, string> | undefined, key: string, fallback: boolean): boolean {
  const raw = option(options, key).toLowerCase();
  return raw === "" ? fallback : raw !== "false" && raw !== "0";
}

/** Lê uma opção numérica inteira entre 0 e 100. */
function level(options: Record<string, string> | undefined, key: string, fallback: number): number {
  const raw = option(options, key);
  return raw !== "" && Number.isFinite(Number(raw)) ? percent(raw) : fallback;
}

/** Lê a bateria enviada pelo celular em `phone_battery`. O valor expira no PC quando o aparelho para de enviar. */
export function pushedPhoneBattery(values: ReadonlyArray<{ key: string; valueDisplay: string; sub: string }> | undefined): PanelPhoneBattery | null {
  const item = values?.find((value) => value.key === "phone_battery");
  const amount = Number.parseInt(item?.valueDisplay ?? "", 10);
  if (!item || !Number.isFinite(amount)) return null;
  const heat = /(\d+)\s*°C/.exec(item.sub);
  return { percent: percent(amount), charging: /carregando/i.test(item.sub), ...(heat ? { temperatureC: Number(heat[1]) } : {}) };
}

/** Bateria acompanhada por Cuidado com a bateria: a do celular ou, sem leitura, a do PC. */
export function careBattery(phone: PanelPhoneBattery | null, system: PanelStatusState["system"]): (PanelPhoneBattery & { source: string }) | null {
  if (phone) return { ...phone, source: "Celular" };
  if (!system.batteryPresent || system.batteryPercent == null) return null;
  return { percent: percent(system.batteryPercent), charging: Boolean(system.batteryCharging), source: "PC" };
}

/** Faixa de cuidado salva no cartão, com o mínimo sempre abaixo do máximo. */
export function careRange(options: Record<string, string> | undefined): readonly [number, number] {
  const low = level(options, "low", 20);
  const high = level(options, "high", 80);
  return low < high ? [low, high] : [high, low];
}

/** Orientação de carga para a leitura e a faixa informadas. */
export function careAdvice(battery: PanelPhoneBattery, [low, high]: readonly [number, number]): string {
  if (battery.percent >= high && battery.charging) return "Pode tirar do carregador";
  if (battery.percent <= low && !battery.charging) return "Hora de carregar";
  return battery.percent > high ? "Acima da faixa" : battery.percent < low ? "Abaixo da faixa" : "Na faixa ideal";
}

/** Linhas de Baterias de dispositivos: aparelhos do PC, bateria do PC e celular. */
export function batteryRows(
  options: Record<string, string> | undefined,
  phone: PanelPhoneBattery | null,
  system: PanelStatusState["system"],
): GadgetsDeviceBattery[] {
  return [
    ...(system.deviceBatteries ?? []),
    ...(system.batteryPresent && system.batteryPercent != null ? [{ name: "Este PC", percent: percent(system.batteryPercent) }] : []),
    ...(phone && flag(options, "phone", true) ? [{ name: "Celular", percent: phone.percent }] : []),
  ];
}

/** Mostra `minutes` em horas com uma casa decimal. */
const hours = (minutes: number): string => `${(minutes / 60).toFixed(1).replace(".", ",")} h`;

/** Mostra a duração em segundos como `1h 05m` ou `12 min`. */
function sessionText(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes} min`;
}

/** Monta um cartão de estado do PC ou do celular.
 * @param widget Cartão ou camada (entrada).
 * @param state Leituras do host e do aparelho (entrada).
 * @param ready Informa se o coletor já concluiu uma leitura (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelStatus(widget: StatusWidget, state: PanelStatusState, ready: boolean, ns: StatusNamespace, escape: Escape): string | null {
  if (!Object.hasOwn(HEADS, widget.type)) return null;
  const { options } = widget;
  const { system, phone } = state;
  const [defaultTitle, color] = HEADS[widget.type];
  const saved = option(options, "title");
  const title = saved && !LEGACY_TITLES.has(saved) ? saved : defaultTitle;
  const chip = ns === "tm" ? "tm-chip" : "gh-cat-chip";
  const button = ns === "tm" ? "tm-deck-btn" : "gh-lp-deck-btn";
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, body: string, tone = color): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${tone};">${escape(title)}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>${body}</div>`;
  const deck = (command: GadgetsDeckCommand): string => `data-pw-deck="${escape(JSON.stringify(command))}"`;
  const big = (value: string): string => `<strong class="tk-status-value">${escape(value)}</strong>`;
  const bar = (value: number, tone: string, marks: readonly number[] = []): string => `<div class="tk-status-bar">
    <i style="width:${percent(value)}%; background:${tone};"></i>${marks.map((mark) => `<b style="left:${mark}%;"></b>`).join("")}</div>`;

  switch (widget.type) {
    case "battery": {
      if (!phone) return card("", `${big("--")}${message("O celular ainda não enviou a bateria.")}`);
      const heat = phone.temperatureC ? ` · ${phone.temperatureC} °C` : "";
      const tone = phone.percent <= 15 && !phone.charging ? RED : GREEN;
      return card("", `${big(`${phone.percent}%`)}${message(`${phone.charging ? "Carregando" : "Em bateria"}${heat}`)}${bar(phone.percent, tone)}`);
    }
    case "chargecare": {
      const battery = careBattery(phone, system);
      const range = careRange(options);
      if (!battery) return card("", `${big("--")}${message(ready ? "Sem leitura do celular nem bateria neste PC." : "Aguardando leitura do Windows")}`);
      const inside = battery.percent >= range[0] && battery.percent <= range[1];
      return card("", `${big(`${battery.percent}%`)}${message(careAdvice(battery, range))}${bar(battery.percent, inside ? GREEN : AMBER, range)}
        <span class="tk-tele-note tk-status-range">${battery.source} · faixa de ${range[0]}% a ${range[1]}%</span>`, inside ? GREEN : AMBER);
    }
    case "batteries": {
      const rows = batteryRows(options, phone, system);
      const low = level(options, "low", 20);
      if (!rows.length) return card("", message(ready ? "Nenhum aparelho informou bateria." : "Aguardando leitura do Windows"));
      const weak = rows.filter((row) => row.percent < low).length;
      return card(weak ? `${weak} com carga baixa` : "", `<div class="tk-aud-list">${rows.map((row) => {
        const tone = row.percent < low ? RED : GREEN;
        return `<div><div class="tk-tele-head"><span>${escape(row.name)}</span><strong style="color:${tone};">${row.percent}%</strong></div>${bar(row.percent, tone)}</div>`;
      }).join("")}</div>`);
    }
    case "rules": {
      const pausedUntil = (state.rulesPausedUntilEpoch ?? 0) * 1000;
      const paused = pausedUntil > Date.now();
      const active = new Set(state.activeRuleIds);
      // As regras valendo agora aparecem primeiro; as desligadas ficam no fim.
      const rank = (rule: PanelRule): number => (active.has(rule.id) ? 0 : rule.enabled ? 1 : 2);
      const rows = [...state.rules].sort((a, b) => rank(a) - rank(b));
      const note = paused ? `Pausadas até ${new Date(pausedUntil).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
        : `${active.size} valendo agora`;
      return card(note, `${rows.length ? `<div class="tk-aud-list">${rows.map((rule) => {
        const on = !paused && active.has(rule.id);
        return `<div class="tk-status-row"><i style="background:${on ? MINT : rule.enabled ? "#8a94a3" : "transparent"};"></i>
          <span>${escape(rule.name)}</span><small>${on ? "Valendo" : rule.enabled ? "Aguardando" : "Desligada"}</small></div>`;
      }).join("")}</div>` : message("Nenhuma regra cadastrada no Painel.")}
        ${rows.length ? `<button type="button" class="${button}" aria-pressed="${paused}" data-pw-rules-pause="${paused ? "resume" : "pause"}">${paused ? "Retomar regras" : "Pausar por 1 hora"}</button>` : ""}`, paused ? AMBER : MINT);
    }
    case "task-runner":
    case "dev-servers": {
      const servers = widget.type === "dev-servers";
      const rows = (system.devTasks ?? []).filter((task) => (task.kind === "server") === servers);
      if (!rows.length) return card("", message("Aguardando leitura do Windows"));
      const row = (task: GadgetsDeckTaskStatus): string => {
        const tone = task.active ? MINT : task.status === "failed" ? RED : task.status === "succeeded" ? GREEN : "#8a94a3";
        // O acesso local mantém o próprio Painel e o cabo USB; não há o que desligar por aqui.
        const fixed = task.id === "tokibi_hub_http";
        const op = servers ? (task.active ? "stop" : "start") : "run";
        const label = servers ? (task.active ? "Desligar" : "Ligar") : task.active ? "Rodando" : "Executar";
        return `<div class="tk-status-row"><i style="background:${tone};"></i><span>${escape(task.label)}<small>${escape(task.summary)}</small></span>
          ${fixed ? `<small>${task.active ? "Ligado" : "Desligado"}</small>`
            : `<button type="button" class="${chip}" aria-pressed="${task.active}" ${!servers && task.active ? "disabled" : ""} ${deck({ kind: "dev_task_action", taskId: task.id, op })}>${label}</button>`}</div>`;
      };
      const lan = servers && ns === "tm" && rows.some((task) => task.id === "tokibi_hub_lan" && task.active);
      return card("", `<div class="tk-aud-list">${rows.map(row).join("")}</div>${lan ? message("Desligar a rede local desconecta os aparelhos no Wi-Fi.") : ""}`);
    }
    default: {
      const steam = state.steam;
      const recent = steam?.recentGames ?? [];
      const covers = flag(options, "showCover", true);
      const playtime = flag(options, "showPlaytime", true);
      const image = (url: string | null | undefined): string => (covers && url?.startsWith("data:image/")
        ? `<img src="${escape(url)}" alt="" decoding="async" />` : "");
      const launch = (game: { appId: number }): string => (!flag(options, "allowLaunch", false) ? ""
        : `<button type="button" class="${chip}" ${ns === "tm" ? deck({ kind: "steam_launch", appId: game.appId }) : `data-gh-lp-steam-launch="${game.appId}"`}>Jogar</button>`);
      const game = steam?.activeGame;
      if (game) {
        const stats: Array<readonly [string, number]> = [["GPU", percent(system.gpuPercent)], ["CPU", percent(system.cpuPercent)]];
        const vram = system.gpuVramTotalMb ?? 0;
        if (vram > 0) stats.splice(1, 0, ["VRAM", percent(((system.gpuVramUsedMb ?? 0) / vram) * 100)]);
        return card(flag(options, "showSessionTimer", true) ? sessionText(game.sessionSec) : "", `<div class="tk-steam">${image(game.coverDataUrl)}
          <div><strong>${escape(game.title)}</strong>${message([game.stateLabel || "Jogando agora", ...(playtime && game.playtimeMinutes > 0 ? [`${hours(game.playtimeMinutes)} no total`] : [])].join(" · "))}</div></div>
          ${flag(options, "showHardwareStats", true) && ready ? `<div class="tk-steam-stats">${stats.map(([name, value]) => `<div><div class="tk-tele-head"><span>${name}</span><strong>${value}%</strong></div>${bar(value, MINT)}</div>`).join("")}</div>` : ""}`, MINT);
      }
      const idle = option(options, "idleBehavior") || "recent";
      const item = (entry: GadgetsSteamGameItem): string => `<div class="tk-steam">${image(entry.coverDataUrl)}<div><strong>${escape(entry.title)}</strong>
        ${playtime && entry.playtimeMinutes > 0 ? message(`${hours(entry.playtimeMinutes)} no total`) : ""}</div>${launch(entry)}</div>`;
      if (idle === "waiting" || !recent.length) {
        return card("", message(!steam?.steamInstalled ? "Steam não encontrada neste PC." : idle === "waiting" ? "Aguardando a próxima partida." : "Nenhum jogo aberto."));
      }
      return card(idle === "launcher" ? "Jogos recentes" : "Último jogo", `<div class="tk-aud-list">${recent.slice(0, idle === "launcher" ? 3 : 1).map(item).join("")}</div>`);
    }
  }
}
