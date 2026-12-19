import { claudeState, CI_LABEL, CONTRIB_MESSAGES, githubNotice, plain, usageLevel, weekdayShort, type AreaBody, type AreaContext } from "./bar-widgets";
import type { HubPr } from "./bar-feeds";
import { centerNote, h, icon, track } from "./area-face-kit";
import { xpToNext } from "../components/pets-progress";
import { readDeckPetDisplayState, readPetsState } from "../components/pets-state";
import { mountCompanion } from "./companion";

/** Desenho dos widgets de Mascote, IA e GitHub, igual ao Catálogo aprovado. */

/**
 * Companion Tokibi: o bichinho vivo com o nome e o estado embaixo (2×2); no cartão pequeno, só o bichinho.
 * @param context Tamanho do cartão.
 */
function petFace({ w, h: rows }: AreaContext): AreaBody {
  const state = readPetsState();
  const sleeping = readDeckPetDisplayState().sleep;
  const small = w < 2 || rows < 2;
  const caption = state.level <= 0
    ? `ovo · ${Math.min(100, Math.round((state.xp / Math.max(1, xpToNext(0))) * 100))}% para chocar`
    : `nível ${state.level} · ${sleeping ? "dormindo" : "acordado"}`;
  return {
    // O cartão só é refeito quando a legenda muda; a animação corre sozinha dentro dele.
    key: `companion|${small}|${caption}`,
    label: "Companion Tokibi",
    gradient: "linear-gradient(160deg,#4a6b8a,#2a3f55)",
    padding: small ? "16px" : undefined,
    render(root) {
      const stage = h("div", { s: small ? "width:84px;height:84px" : "width:128px;height:128px" });
      root.append(h("div", { s: "display:grid;justify-items:center;align-content:center;gap:4px;height:100%" },
        stage,
        !small && h("span", { c: "f-sub", s: "font-size:12px;font-weight:600" }, "Companion Tokibi"),
        !small && h("span", { c: "f-sub", s: "font-size:10.5px" }, caption),
      ));
      mountCompanion(stage);
    },
  };
}

/** Cor da barra de uma janela de consumo, pelo nível de uso. @param percent Uso de 0 a 100. */
function quotaColor(percent: number): string {
  const level = usageLevel(percent);
  return level === "high" ? "#f26b5b" : level === "warn" ? "#f2b84b" : "#f0a37a";
}

/** Texto curto da renovação de uma janela ("reinicia em 2 h", "reinicia seg"). @param epoch Instante em segundos. @param now Agora. */
function restartText(epoch: number | null, now: Date): string {
  if (epoch === null) return "";
  const minutes = Math.floor((epoch * 1_000 - now.getTime()) / 60_000);
  if (minutes <= 0) return "renovando agora";
  if (minutes < 60) return `reinicia em ${minutes} min`;
  if (minutes < 1_440) return `reinicia em ${Math.round(minutes / 60)} h`;
  return `reinicia ${plain(weekdayShort.format(new Date(epoch * 1_000)))}`;
}

/** Nome de uma janela de consumo. @param id Id da janela. @param label Nome vindo do Core. */
function quotaName(id: string, label: string): string {
  return id === "5h" ? "Limite de 5 h" : id === "weekly" ? "Limite semanal" : label;
}

/** Tokens em milhões ou milhares ("1,2 M", "184 mil"). @param tokens Quantidade. */
function tokenText(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} M`;
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)} mil`;
  return String(tokens);
}

/**
 * Limites do Claude: uma coluna por janela (5 horas, semanal) com barra, porcentagem e renovação; o cartão largo traz o ícone e os tokens da sessão.
 * @param context Tamanho e fontes de dados.
 */
function claudeFace({ w, now, feeds }: AreaContext): AreaBody {
  const state = claudeState(feeds.hub());
  const wide = w >= 4;
  const windows = "notice" in state ? [] : state.claude.windows.slice(0, 2);
  const tokens = "notice" in state ? 0 : state.claude.sessionTokens;
  return {
    key: "notice" in state ? state.notice : `${wide}|${tokens}|${windows.map((item) => `${item.id}${item.usedPercent}${restartText(item.resetsAt, now)}`).join(",")}`,
    label: "Limites do Claude",
    gradient: "linear-gradient(160deg,#6a3a2e,#3a2420)",
    render(root) {
      if ("notice" in state) {
        root.append(centerNote(state.notice));
        return;
      }
      const column = (item: (typeof windows)[number]): HTMLElement => h("div", { s: "flex:1;min-width:0" },
        h("div", { s: "font-size:12.5px;font-weight:600;white-space:nowrap" }, quotaName(item.id, item.label)),
        track(item.usedPercent, quotaColor(item.usedPercent), wide ? "margin:9px 0 7px" : "margin:7px 0 5px"),
        // No cartão largo a renovação fica ao lado da porcentagem; no estreito, embaixo, para não bater na coluna vizinha.
        h("div", { s: wide ? "display:flex;align-items:baseline;gap:6px;white-space:nowrap" : "display:grid;gap:1px;white-space:nowrap" },
          h("span", { s: "font-size:19px;font-weight:650" }, `${item.usedPercent}%`),
          h("span", { c: "f-sub", s: "font-size:10.5px;overflow:hidden;text-overflow:ellipsis" }, restartText(item.resetsAt, now)),
        ),
      );
      root.append(h("div", { s: `display:flex;gap:${wide ? 20 : 16}px;align-items:center;height:100%` },
        wide && h("span", { s: "display:grid;place-items:center;width:46px;height:46px;border-radius:14px;background:#d9805f;color:#fff;flex:none" }, icon("spark", 24)),
        ...windows.map(column),
        wide && tokens > 0 && h("div", { s: "min-width:84px" },
          h("div", { c: "f-t", s: "font-size:9.5px;white-space:nowrap" }, "Tokens da sessão"),
          h("div", { s: "font-size:22px;font-weight:650;margin-top:6px" }, tokenText(tokens)),
        ),
      ));
    },
  };
}

/** Cor do ícone de um PR pelo estado dos checks. @param ci Estado dos checks. */
function prColor(ci: HubPr["ci"]): string {
  return ci === "passing" ? "#6fd39b" : ci === "pending" ? "#f2b84b" : ci === "failing" ? "#f26b5b" : "#7fb2ff";
}

/**
 * Cartão de lista do GitHub: título com contagem e até quatro linhas.
 * @param options Título, contagem, lista, aviso e como desenhar cada linha.
 */
function prCard(options: { title: string; count: string; countStyle?: string; prs: readonly HubPr[]; notice: string | undefined; empty: string; review: boolean; limit: number }): (root: HTMLElement) => void {
  return (root) => {
    root.append(h("div", "f-row", h("span", "f-t", options.title), !options.notice && h("span", { c: "f-chip", s: options.countStyle }, options.count)));
    if (options.notice) {
      root.append(h("p", { c: "f-empty", s: "margin-top:10px" }, options.notice));
      return;
    }
    if (options.prs.length === 0) {
      root.append(h("p", { c: "f-empty", s: "margin-top:10px" }, options.empty));
      return;
    }
    root.append(h("div", { s: "margin-top:4px" }, ...options.prs.slice(0, options.limit).map((pr) => {
      const mark = h("span", { s: `color:${prColor(pr.ci)};display:grid`, title: CI_LABEL[pr.ci] || "Sem checks" }, icon(options.review ? "eye" : "pr", 15));
      const line = options.review
        ? h("div", { s: "min-width:0" }, h("div", { s: "font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" }, pr.title), h("div", { c: "f-sub", s: "font-size:9.5px" }, `${pr.repo} #${pr.number}`))
        : h("div", { s: "display:flex;gap:8px;min-width:0;align-items:center" }, h("span", { c: "f-sub", s: "min-width:30px" }, `#${pr.number}`), h("span", { s: "font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" }, pr.title));
      return h("div", { c: "f-prline", title: `${pr.repo} #${pr.number}` }, mark, line);
    })));
  };
}

/**
 * Pull requests: os seus PRs abertos, com a cor dos checks de cada um (2×2).
 * @param context Fontes de dados.
 */
function prsFace({ feeds }: AreaContext): AreaBody {
  const hub = feeds.hub();
  const notice = githubNotice(hub);
  const prs = hub?.github.myPrs ?? [];
  return {
    key: `${notice ?? ""}|${hub?.github.openPrs ?? ""}|${prs.slice(0, 4).map((pr) => `${pr.repo}${pr.number}${pr.title}${pr.ci}`).join(",")}`,
    label: "Pull requests",
    gradient: "linear-gradient(160deg,#2c3340,#171b22)",
    render: prCard({ title: "Pull requests", count: `${hub?.github.openPrs ?? 0} abertos`, prs, notice, empty: "Nenhum PR aberto.", review: false, limit: 4 }),
  };
}

/**
 * Esperando você: revisões que pediram para você, com o repositório e o estado dos checks (2×2).
 * @param context Fontes de dados.
 */
function waitingFace({ feeds }: AreaContext): AreaBody {
  const hub = feeds.hub();
  const notice = githubNotice(hub);
  const prs = hub?.github.reviewRequests ?? [];
  return {
    key: `${notice ?? ""}|${hub?.github.reviewRequested ?? ""}|${prs.slice(0, 3).map((pr) => `${pr.repo}${pr.number}${pr.title}${pr.ci}`).join(",")}`,
    label: "Esperando você",
    gradient: "linear-gradient(160deg,#2c3340,#171b22)",
    render: prCard({ title: "Esperando você", count: String(hub?.github.reviewRequested ?? 0), countStyle: "background:#f2b84b;color:#2a1c00", prs, notice, empty: "Ninguém pediu revisão agora.", review: true, limit: 3 }),
  };
}

/** Cor de cada nível (0 a 4) do gráfico de contribuições. */
const CONTRIB_LEVELS = ["var(--f-chip, #ffffff1c)", "#2f7d4a", "#3fa563", "#6fd39b", "#a9f0c4"];

/** Mês e ano abreviados ("dez 2026"). @param date Dia. */
function monthYear(date: Date): string {
  return `${plain(date.toLocaleDateString("pt-BR", { month: "short" }))} ${date.getFullYear()}`;
}

/**
 * Gráfico de contribuições do GitHub: uma coluna por semana, uma linha por dia, no tamanho do Catálogo; cabem as semanas mais novas que a largura do cartão deixa.
 * @param context Largura, relógio e fontes de dados.
 */
function contribFace({ w, now, feeds }: AreaContext): AreaBody {
  const state = feeds.contrib();
  // Células de 9 px com 3 px entre elas, dentro do espaço útil do cartão (116 px por célula, 14 px de vão, 16 px de margem de cada lado).
  const room = w * 116 + (w - 1) * 14 - 32;
  const columns = Math.max(8, Math.floor((room + 3) / 12));
  const shown = state.weeks.slice(-columns);
  const total = shown.reduce((sum, week) => sum + week.reduce((acc, count) => acc + count, 0), 0);
  // Com o ano inteiro à vista a soma é "no ano"; com menos semanas, diz quantas.
  const chip = shown.length >= 52 ? `${total} no ano` : `${total} em ${shown.length} semanas`;
  return {
    key: `${state.status}|${w}|${chip}|${shown.map((week) => week.join("")).join(",")}|${monthYear(now)}`,
    label: "Contribuições do GitHub",
    gradient: "linear-gradient(160deg,#2c3340,#171b22)",
    render(root) {
      if (state.status !== "ok" || shown.length === 0) {
        root.append(h("div", "f-row", h("span", "f-t", "Contribuições")), h("p", { c: "f-empty", s: "margin-top:10px" }, CONTRIB_MESSAGES[state.status] || CONTRIB_MESSAGES.unavailable));
        return;
      }
      const peak = Math.max(1, ...shown.map((week) => Math.max(0, ...week)));
      const cell = (color: string, title?: string): HTMLElement => {
        const node = h("i", { s: `width:9px;height:9px;border-radius:2.5px;background:${color};display:block` });
        if (title) node.title = title;
        return node;
      };
      const columnsNodes = shown.map((week) => h("div", { s: "display:grid;gap:3px" }, ...Array.from({ length: 7 }, (_, day) => {
        const count = week[day];
        const level = count === undefined || count <= 0 ? 0 : Math.min(4, Math.ceil((count / peak) * 4));
        return cell(CONTRIB_LEVELS[level]!, count === undefined ? undefined : `${count} ${count === 1 ? "contribuição" : "contribuições"}`);
      })));
      const first = new Date(now.getTime() - (shown.length - 1) * 7 * 86_400_000);
      root.append(
        h("div", "f-row", h("span", "f-t", "Contribuições"), h("span", "f-chip", chip)),
        // O gráfico e a legenda ficam centralizados no espaço que sobra embaixo do título.
        h("div", { s: "display:grid;align-content:center;height:calc(100% - 28px)" },
          h("div", { s: "display:flex;gap:3px;justify-content:center" }, ...columnsNodes),
          h("div", { c: "f-row f-sub", s: "font-size:10px;margin-top:10px" },
            h("span", undefined, monthYear(first)),
            h("span", { s: "display:flex;gap:3px;align-items:center" }, "menos", ...CONTRIB_LEVELS.map((color) => cell(color)), "mais"),
            h("span", undefined, monthYear(now)),
          ),
        ),
      );
    },
  };
}

/** Desenhos de Mascote, IA e GitHub, por id do catálogo. */
export const EXTRA_FACES: Record<string, (context: AreaContext) => AreaBody> = {
  pet: petFace,
  claude: claudeFace,
  prs: prsFace,
  waiting: waitingFace,
  contrib: contribFace,
};
