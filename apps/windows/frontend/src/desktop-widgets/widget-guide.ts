import { agendaNote, featured, upcoming } from "./agenda";
import type { Feeds, FeedKind } from "./bar-feeds";
import type { SetupScreen } from "./catalog";
import type { SetupStep } from "../services/widget-setup";
import { parseAppsConfig, parseCountdownConfig, parseEmojiConfig, parseFoldersConfig, parseNoteConfig, parseShelfConfig, parseShortcutConfig } from "./widget-config";

/**
 * O que cada widget precisa para funcionar e como resolver, em linguagem de usuário.
 * É o texto do painel de opções que abre ao lado do cartão. Só a situação muda; os passos são fixos.
 */

/** Ajuste que o painel de opções oferece ali mesmo. */
export type GuideFix = "city" | "calendar" | "task" | "github" | "claude";

/** Situação de um widget. */
export interface WidgetGuide {
  /** `ok` já funciona; `missing` falta algo que a pessoa resolve; `info` só explica. */
  tone: "ok" | "missing" | "info";
  text: string;
  /** Passos, na ordem, quando a solução fica fora do Tokibi. */
  steps?: readonly string[];
  /** Ajuste mostrado no painel. Aparece também com tudo certo, para a pessoa trocar a cidade ou a conta. */
  fix?: GuideFix;
  /** Botão que abre uma tela do Windows. */
  action?: { step: SetupStep; label: string };
  /** Tela do Tokibi com mais opções. */
  screen?: { id: SetupScreen | "shortcuts"; label: string };
}

/** Fontes que a situação de cada widget consulta. */
const GUIDE_FEEDS: Readonly<Record<string, readonly FeedKind[]>> = {
  media: ["media"], wnow: ["weather"], wcond: ["weather"], wfore: ["weather"],
  next: ["agenda"], dateev: ["agenda"], dateag: ["agenda"], cal: ["agenda"],
  claude: ["hub"], prs: ["hub"], waiting: ["hub"], contrib: ["hub"],
  tasks: ["tasks"], nexttask: ["tasks"], counter: ["tasks"],
  bat: ["metrics"], recent: ["recent"], shots: ["shots"],
};

/** Fontes que precisam ficar ligadas enquanto o guia de um widget está na tela. @param id Id do catálogo. */
export function guideFeeds(id: string): readonly FeedKind[] {
  return GUIDE_FEEDS[id] ?? [];
}

const READY: WidgetGuide = { tone: "ok", text: "Funciona sozinho, sem nenhum ajuste." };

/** Situação dos limites do Claude. @param feeds Fontes de dados. */
function claudeGuide(feeds: Feeds): WidgetGuide {
  const hub = feeds.hub();
  if (!hub) return { tone: "info", text: "Lendo o Claude Code deste PC…" };
  const claude = hub.claude;
  // Um clique resolve os casos todos: ligar a leitura, instalar o Claude Code, entrar na conta e publicar os números.
  if (!claude || claude.status === "disabled" || claude.status === "needs_auth") return { tone: "missing", text: "Falta ligar o Claude Code, que informa os seus limites.", fix: "claude" };
  if (claude.windows.length === 0) return { tone: "missing", text: "O Claude Code está ligado, mas ainda não informou os limites.", fix: "claude" };
  if (claude.status === "stale") return { tone: "info", text: "Mostrando a última leitura.", fix: "claude" };
  return { tone: "ok", text: "Lendo os limites do Claude Code deste PC." };
}

/** Situação do GitHub. @param feeds Fontes de dados. */
function githubGuide(feeds: Feeds): WidgetGuide {
  const hub = feeds.hub();
  if (!hub) return { tone: "info", text: "Consultando o GitHub…" };
  const { status, note } = hub.github;
  if (status === "disabled" || status === "needs_auth" || note.includes("não encontrado")) return { tone: "missing", text: "Falta ligar a sua conta do GitHub.", fix: "github" };
  if (status !== "ready" && status !== "ok") return { tone: "info", text: "O GitHub não respondeu agora. O Tokibi tenta de novo sozinho." };
  return { tone: "ok", text: "Conectado ao GitHub por este PC." };
}

/** Situação da previsão do tempo. @param feeds Fontes de dados. */
function weatherGuide(feeds: Feeds): WidgetGuide {
  const weather = feeds.weather();
  if (weather.phase === "no-city") return { tone: "missing", text: "Falta escolher a sua cidade.", fix: "city" };
  if (weather.phase === "error") return { tone: "info", text: "A previsão não respondeu. O Tokibi tenta de novo sozinho.", fix: "city" };
  if (weather.phase === "loading") return { tone: "info", text: "Buscando a previsão…", fix: "city" };
  return { tone: "ok", text: `Mostrando ${weather.view.city}. A cidade vale para o app inteiro.`, fix: "city" };
}

/** Situação da agenda. @param id Widget. @param feeds Fontes de dados. */
function agendaGuide(id: string, feeds: Feeds): WidgetGuide {
  const agenda = feeds.agenda();
  const optional = id === "cal";
  switch (agenda.phase) {
    case "none": return { tone: optional ? "info" : "missing", text: optional ? "Funciona sem agenda. Com ela, marca os dias que têm compromisso." : "Falta ligar a sua agenda. Onde ela está?", fix: "calendar" };
    case "auth": return { tone: "missing", text: "A sua conta pediu para entrar de novo.", fix: "calendar" };
    case "ready": {
      const next = featured(upcoming(agenda, new Date()));
      return { tone: "ok", text: next ? "Agenda ligada." : "Agenda ligada, sem compromissos nos próximos dias.", fix: "calendar" };
    }
    default: return { tone: "info", text: agendaNote(agenda), fix: "calendar" };
  }
}

/**
 * Diz a situação de um widget e como resolver o que falta.
 * @param id Id do catálogo.
 * @param config Configuração do cartão (JSON).
 * @param feeds Fontes de dados.
 */
export function widgetGuide(id: string, config: string | undefined, feeds: Feeds): WidgetGuide {
  switch (id) {
    case "media": {
      const media = feeds.media();
      return media?.available
        ? { tone: "ok", text: `Mostrando ${media.title || "a mídia"}${media.provider ? ` (${media.provider})` : ""}.` }
        : { tone: "info", text: "Nada está tocando agora.", steps: ["Toque uma música ou um vídeo no Spotify, no navegador ou em outro programa.", "A capa e os controles aparecem aqui sozinhos."] };
    }
    case "wnow": case "wcond": case "wfore": return weatherGuide(feeds);
    case "next": case "dateev": case "dateag": case "cal": return agendaGuide(id, feeds);
    case "claude": return claudeGuide(feeds);
    case "prs": case "waiting": case "contrib": return githubGuide(feeds);
    case "tasks": case "nexttask": case "counter":
      return feeds.tasks().length > 0
        ? { tone: "ok", text: "Mostra as tarefas da página Rotinas.", fix: "task", screen: { id: "routines", label: "Abrir Rotinas" } }
        : { tone: "missing", text: "Você ainda não tem tarefas. Escreva a primeira aqui.", fix: "task", screen: { id: "routines", label: "Abrir Rotinas" } };
    case "shortcut": case "apps": {
      const chosen = id === "apps" ? parseAppsConfig(config).items.length > 0 : Boolean(parseShortcutConfig(config).id);
      return chosen ? { tone: "ok", text: "Pronto. Um clique abre o que você escolheu." } : { tone: "missing", text: "Escolha abaixo o que ele abre: um programa deste PC, um site ou um atalho do Painel." };
    }
    case "favs": case "shelf": {
      const files = id === "shelf";
      const total = files ? parseShelfConfig(config).items.length : parseFoldersConfig(config).items.length;
      const what = files ? "arquivos" : "pastas";
      return total > 0 ? { tone: "ok", text: `Guarda atalhos para os seus ${what}. O original não sai do lugar.`.replace("seus pastas", "suas pastas") }
        : { tone: "missing", text: `Falta escolher ${files ? "os arquivos" : "as pastas"}. Também dá para soltar ${what} em cima do widget.` };
    }
    case "emoji": return parseEmojiConfig(config).items.length > 0 ? { tone: "ok", text: "Clique em um emoji para copiar." } : { tone: "missing", text: "Escolha abaixo os seus emojis." };
    case "count": return parseCountdownConfig(config).date ? { tone: "ok", text: "Contando os dias até a data escolhida." } : { tone: "missing", text: "Escolha abaixo a data que você está esperando." };
    case "note": return parseNoteConfig(config).text ? { tone: "ok", text: "A nota fica guardada só neste PC." } : { tone: "missing", text: "Escreva a sua nota abaixo." };
    case "bat": {
      const metrics = feeds.metrics();
      return metrics && metrics.batteryPercent === null ? { tone: "info", text: "Este computador não tem bateria. O widget serve para notebooks." } : READY;
    }
    case "recent":
      return feeds.recent().length > 0 ? READY : { tone: "info", text: "O Windows não informou nenhum arquivo recente. Se a opção que mostra os arquivos recentes estiver desligada, ligue-a.", action: { step: "recent", label: "Abrir a opção no Windows" } };
    case "shots":
      return feeds.shots().length > 0 ? READY : { tone: "info", text: "Nenhuma captura ainda. As imagens da pasta Capturas de Tela aparecem aqui.", action: { step: "capture", label: "Fazer uma captura" } };
    case "clip": return { tone: "ok", text: "Guarda os últimos textos copiados, só na memória e por 30 minutos." };
    default: return READY;
  }
}
