import { claudeState, CI_LABEL, CONTRIB_MESSAGES, githubNotice, plain, usageLevel, weekdayShort, type AreaBody, type AreaContext } from "./bar-widgets";
import type { HubPr } from "./bar-feeds";
import { clampStyle, FIT_LINE, fitText, h, icon, iconNote, ring, track } from "./area-face-kit";
import { xpToNext } from "../components/pets-progress";
import { readDeckPetDisplayState, readPetsState } from "../components/pets-state";
import { mountCompanion } from "./companion";

/** Desenho dos widgets de Mascote, IA e GitHub, igual ao Catálogo aprovado. */

/**
 * Companion Tokibi: o bichinho vivo ocupando o cartão, com o nome e o estado embaixo (2×2); no cartão pequeno, só o bichinho.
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
    render(root) {
      const stage = h("div", "f-pet");
      root.append(stage);
      if (!small) {
        root.append(h("div", "f-petname",
          h("div", { s: "font-size:16px;font-weight:650" }, "Companion Tokibi"),
          h("div", { c: "f-sub", s: "font-size:12.5px;margin-top:3px" }, caption),
        ));
      }
      mountCompanion(stage, small ? { width: 114, height: 114, feet: 104 } : { width: 244, height: 244, feet: 180 });
    },
  };
}

/** Cor da barra de uma janela de consumo, pelo nível de uso. @param percent Uso de 0 a 100. */
function quotaColor(percent: number): string {
  const level = usageLevel(percent);
  return level === "high" ? "#f26b5b" : level === "warn" ? "#f2b84b" : "#f0a37a";
}

/** Texto curto da renovação de uma janela ("reinicia em 2 h", "reinicia seg"), sem separar o número da unidade. @param epoch Instante em segundos. @param now Agora. */
function restartText(epoch: number | null, now: Date): string {
  if (epoch === null) return "";
  const minutes = Math.floor((epoch * 1_000 - now.getTime()) / 60_000);
  if (minutes <= 0) return "renovando agora";
  if (minutes < 60) return `reinicia em ${minutes}\u00a0min`;
  if (minutes < 1_440) return `reinicia em ${Math.round(minutes / 60)}\u00a0h`;
  return `reinicia ${plain(weekdayShort.format(new Date(epoch * 1_000)))}`;
}

/** Nome de uma janela de consumo. @param id Id da janela. @param label Nome vindo do Core. */
function quotaName(id: string, label: string): string {
  return id === "5h" ? "5 horas" : id === "weekly" ? "Semanal" : label;
}

/** Tokens em milhões ou milhares ("1,2 M", "184 mil"). @param tokens Quantidade. */
function tokenText(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} M`;
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)} mil`;
  return String(tokens);
}

/**
 * Limites do Claude: um anel por janela (5 horas, semanal) com a renovação ao lado e os tokens da sessão (4×1);
 * no cartão estreito (2×1), uma barra por janela.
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
    render(root) {
      if ("notice" in state) {
        root.append(iconNote("spark", state.notice, true));
        return;
      }
      if (!wide) {
        /** Renovação ao lado do nome; sem espaço para a frase inteira, fica só o prazo ("em 33 min"). @param text Frase. */
        const short = (text: string): string => fitText(text, [12], { width: 96, height: 16, weight: 500 }) ? text : text.replace(/^reinicia /, "");
        root.append(h("div", { s: "display:grid;grid-template-columns:minmax(0,1fr);align-content:space-evenly;height:100%" }, ...windows.map((item) => h("div", undefined,
          h("div", { c: "f-row", s: "align-items:baseline;gap:7px" },
            h("span", { s: "font-size:14.5px;font-weight:650;white-space:nowrap" }, quotaName(item.id, item.label)),
            h("span", { c: "f-sub f-cut", s: "flex:1;font-size:12px" }, short(restartText(item.resetsAt, now))),
            h("b", { s: "font-size:16px" }, `${item.usedPercent}%`),
          ),
          track(item.usedPercent, quotaColor(item.usedPercent), "margin-top:6px;height:9px;border-radius:9px"),
        ))));
        return;
      }
      root.append(h("div", { s: "display:flex;gap:16px;align-items:center;justify-content:space-between;height:100%" },
        ...windows.map((item) => h("div", { s: "display:flex;gap:12px;align-items:center;min-width:0" },
          ring(item.usedPercent, quotaColor(item.usedPercent), 84, item.usedPercent >= 100 ? 18 : 21, `${item.usedPercent}%`, { thick: 9 }),
          h("div", { s: `min-width:0;${windows.length > 1 ? "max-width:86px" : ""}` }, h("div", { s: "font-size:17px;font-weight:650;white-space:nowrap" }, quotaName(item.id, item.label)), h("div", { c: "f-sub", s: "font-size:12.5px;line-height:1.3;margin-top:4px" }, restartText(item.resetsAt, now))),
        )),
        tokens > 0
          ? h("div", { s: "flex:none;padding-left:16px;border-left:1px solid var(--f-chip)" }, h("div", { s: "font-size:26px;font-weight:650;white-space:nowrap" }, tokenText(tokens)), h("div", { c: "f-sub", s: "width:62px;font-size:12.5px;line-height:1.3;margin-top:4px" }, "tokens na sessão"))
          : h("span", { s: "display:grid;place-items:center;flex:none;width:60px;height:60px;border-radius:18px;background:#d9805f;color:#fff" }, icon("spark", 32)),
      ));
    },
  };
}

/** Cor do ícone de um PR pelo estado dos checks. @param ci Estado dos checks. */
function prColor(ci: HubPr["ci"]): string {
  return ci === "passing" ? "#6fd39b" : ci === "pending" ? "#f2b84b" : ci === "failing" ? "#f26b5b" : "#7fb2ff";
}

/** Altura, em pixels, das linhas de PR embaixo do título. */
const PR_HEIGHT = 184;

/**
 * Cartão de lista do GitHub: título com contagem e uma linha por PR, que dividem a altura do cartão. O título do PR usa a maior letra que couber.
 * @param options Título, contagem, lista, aviso e como desenhar cada linha.
 */
function prCard(options: { title: string; count: string; countStyle?: string; prs: readonly HubPr[]; notice: string | undefined; empty: string; review: boolean; limit: number }): (root: HTMLElement) => void {
  return (root) => {
    if (options.notice || options.prs.length === 0) {
      root.append(iconNote(options.review ? "eye" : "pr", options.notice || options.empty, false));
      return;
    }
    const prs = options.prs.slice(0, options.limit);
    const line = Math.floor(PR_HEIGHT / prs.length);
    // Desconta a linha do repositório e o respiro; o que sobra é do título.
    const room = line - 28;
    const size = [24, 21, 18, 16.5, 15, 14, 13].find((candidate) => prs.every((pr) => fitText(pr.title, [candidate], { width: 172, height: room, weight: 600 }) !== undefined)) ?? 14;
    // O repositório vai por último: é o que pode ser cortado sem fazer falta.
    const detail = (pr: HubPr): string => [`#${pr.number}`, CI_LABEL[pr.ci], pr.repo].filter(Boolean).join(" · ");
    root.append(
      h("div", { c: "f-row", s: "height:22px" }, h("span", "f-t", options.title), h("span", { c: "f-chip", s: `font-size:12px;${options.countStyle ?? ""}` }, options.count)),
      h("div", { s: `display:grid;grid-template-columns:minmax(0,1fr);grid-auto-rows:${line}px;margin-top:8px` }, ...prs.map((pr) => h("div", { c: "f-prline", title: `${detail(pr)}\n${pr.title}` },
        h("span", { c: "f-prmark", s: `--c:${prColor(pr.ci)}` }, icon(options.review ? "eye" : "pr", 18)),
        h("div", undefined,
          h("div", { s: `font-weight:600;overflow-wrap:anywhere;${clampStyle(size, Math.floor(room / (size * FIT_LINE)))}` }, pr.title),
          h("div", { c: "f-sub f-cut", s: "font-size:11.5px;margin-top:2px" }, detail(pr)),
        ),
      ))),
    );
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
    render: prCard({ title: "Pull requests", count: `${hub?.github.openPrs ?? 0} ${hub?.github.openPrs === 1 ? "aberto" : "abertos"}`, prs, notice, empty: "Nenhum PR aberto.", review: false, limit: 4 }),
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
    render: prCard({ title: "Esperando você", count: String(hub?.github.reviewRequested ?? 0), countStyle: "background:#f2b84b;color:#2a1c00", prs, notice, empty: "Ninguém pediu revisão agora.", review: true, limit: 3 }),
  };
}

/** Cor de cada nível (0 a 4) do gráfico de contribuições; no estilo Claro a escala é a inversa, do claro ao escuro. */
const CONTRIB_LEVELS = ["var(--f-chip)", "var(--f-c1)", "var(--f-c2)", "var(--f-c3)", "var(--f-c4)"];
/** Vão entre os quadrados do gráfico, em pixels. */
const CONTRIB_GAP = 3;
const DAY_MS = 86_400_000;

/** Mês abreviado ("dez"). @param date Dia. */
function monthName(date: Date): string {
  return plain(date.toLocaleDateString("pt-BR", { month: "short" }));
}

/**
 * Dias seguidos com contribuição até o último dia lido; o último ainda pode estar em zero sem quebrar a sequência.
 * @param days Contagem por dia, do mais antigo ao mais novo.
 */
function streakOf(days: readonly number[]): number {
  let index = days.length - 1;
  if ((days[index] ?? 0) === 0) index -= 1;
  let length = 0;
  // Anda para trás enquanto houver contribuição.
  while (index >= 0 && days[index]! > 0) {
    length += 1;
    index -= 1;
  }
  return length;
}

/**
 * Gráfico de contribuições do GitHub: o resumo do ano em números e, embaixo, uma coluna por semana e uma linha por dia; cabem as semanas mais novas que a largura do cartão deixa.
 * @param context Largura, relógio e fontes de dados.
 */
function contribFace({ w, now, feeds }: AreaContext): AreaBody {
  const state = feeds.contrib();
  const room = w * 116 + (w - 1) * 14 - 32;
  // Quadrados de 10 px; o que sobra da divisão aumenta um pouco cada um, até a largura toda.
  const shown = state.weeks.slice(-Math.floor((room + CONTRIB_GAP) / (10 + CONTRIB_GAP)));
  const size = Math.min(12, (room - CONTRIB_GAP * (shown.length - 1)) / Math.max(1, shown.length));
  const days = state.weeks.flat();
  const total = days.reduce((sum, count) => sum + count, 0);
  return {
    key: `${state.status}|${w}|${total}|${shown.map((week) => week.join("")).join(",")}|${now.toDateString()}`,
    label: "Contribuições do GitHub",
    render(root) {
      if (state.status !== "ok" || shown.length === 0) {
        root.append(iconNote("pr", CONTRIB_MESSAGES[state.status] || CONTRIB_MESSAGES.unavailable, false));
        return;
      }
      const peak = Math.max(1, ...shown.flat());
      const cell = (color: string, title?: string): HTMLElement => {
        const node = h("i", { s: `width:${size.toFixed(2)}px;height:${size.toFixed(2)}px;border-radius:3px;background:${color};display:block` });
        if (title) node.title = title;
        return node;
      };
      const columns = shown.map((week) => h("div", { s: `display:grid;gap:${CONTRIB_GAP}px` }, ...Array.from({ length: 7 }, (_, day) => {
        const count = week[day];
        // Dias da semana atual que ainda não chegaram ficam em branco.
        if (count === undefined) return cell("transparent");
        return cell(CONTRIB_LEVELS[count <= 0 ? 0 : Math.min(4, Math.ceil((count / peak) * 4))]!, `${count} ${count === 1 ? "contribuição" : "contribuições"}`);
      })));
      // Nome do mês embaixo da primeira semana dele; os que ficariam grudados no fim ou no próximo saem.
      const months = shown.map((_, index) => monthName(new Date(now.getTime() - (shown.length - 1 - index) * 7 * DAY_MS)));
      const starts = months.map((_, index) => index).filter((index) => index === 0 || months[index] !== months[index - 1]);
      const step = size + CONTRIB_GAP;
      const labels = starts.filter((index, at) => ((starts[at + 1] ?? shown.length) - index) * step >= 26)
        .map((index) => h("span", { s: `position:absolute;left:${(index * step).toFixed(1)}px` }, months[index]!));
      /** Número em destaque com a legenda embaixo. @param value Número. @param text Legenda. */
      const figure = (value: number, text: string): HTMLElement => h("div", undefined,
        h("div", { c: "f-num", s: "font-size:28px" }, value.toLocaleString("pt-BR")),
        h("div", { c: "f-sub", s: "font-size:12.5px;margin-top:5px;white-space:nowrap" }, text),
      );
      const streak = streakOf(days);
      const week = (state.weeks[state.weeks.length - 1] ?? []).reduce((sum, count) => sum + count, 0);
      root.append(h("div", "f-fill",
        h("div", "f-row", h("span", "f-t", "Contribuições"), h("span", { c: "f-sub", s: `display:flex;gap:${CONTRIB_GAP}px;align-items:center;font-size:11.5px` }, "menos", ...CONTRIB_LEVELS.map((color) => cell(color)), "mais")),
        h("div", { c: "f-row", s: "align-items:flex-start" },
          figure(total, state.weeks.length >= 52 ? "no último ano" : `em ${state.weeks.length} semanas`),
          figure(week, "nesta semana"),
          figure(streak, streak === 1 ? "dia seguido" : "dias seguidos"),
          figure(Math.max(0, ...days), "no melhor dia"),
        ),
        h("div", { s: `position:relative;width:${(shown.length * step - CONTRIB_GAP).toFixed(1)}px;margin:0 auto` },
          h("div", { s: `display:flex;gap:${CONTRIB_GAP}px` }, ...columns),
          h("div", { c: "f-sub", s: "position:relative;height:14px;margin-top:6px;font-size:11.5px" }, ...labels),
        ),
      ));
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
