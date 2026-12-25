import { formatRelativeAgePt } from "./ai-quotas.js";
import type { GadgetsContainer, GadgetsDeckCommand, GadgetsPcApp, GadgetsToolState, GadgetsWorkflow } from "./gadgets-hub.js";
import { nameList } from "./panel-devices.js";
import { tapPending } from "./panel-status.js";

/** Cartão salvo ou camada do Smart Stack. */
interface ToolWidget {
  id: string;
  type: string;
  w: number;
  options?: Record<string, string>;
}

const HEADS: Readonly<Record<string, readonly [string, string]>> = {
  docker: ["Docker", "#38bdf8"], "workflow-runner": ["Workflows", "#b280ff"], apps: ["Apps", "#2ee0b6"],
};
const GREEN = "#40d67e";
const RED = "#e84a58";
const AMBER = "#f4a83e";
/** Texto buscado em cada cartão de aplicativos. Vale só nesta tela. */
const searches = new Map<string, string>();

const controlOn = (options: Record<string, string> | undefined): boolean => options?.control === "true";
const fold = (text: string): string => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Workflow marcado em um cartão. */
export interface ChosenWorkflow {
  /** `dono/repo|arquivo.yml`. */
  id: string;
  name: string;
}

/** Workflows marcados na opção `ids`, uma lista de `dono/repo|arquivo.yml|Nome`. */
export function chosenWorkflows(options: Record<string, string> | undefined): ChosenWorkflow[] {
  let list: unknown;
  try {
    list = JSON.parse(options?.ids || "[]");
  } catch {
    return [];
  }
  const out = new Map<string, ChosenWorkflow>();
  for (const item of Array.isArray(list) ? list : []) {
    const [repo, file, name] = String(item).split("|");
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w.-]+\.ya?ml$/.test(file ?? "")) continue;
    const id = `${repo}|${file}`;
    if (!out.has(id)) out.set(id, { id, name: name || file });
  }
  return [...out.values()].slice(0, 24);
}

/** Containers do cartão, conforme o filtro e a opção de mostrar os parados. Igual a `card_containers` no Core. */
export function cardContainers(widget: Pick<ToolWidget, "options">, tools: Partial<GadgetsToolState> | undefined): GadgetsContainer[] {
  const filter = (widget.options?.filter ?? "").trim().toLowerCase();
  return (tools?.containers ?? []).filter((item) =>
    (widget.options?.stopped !== "false" || item.running) && `${item.name} ${item.project}`.toLowerCase().includes(filter));
}

/** Aplicativos fixados no cartão, na ordem escrita. */
export function pinnedApps(widget: Pick<ToolWidget, "options">, tools: Partial<GadgetsToolState> | undefined): GadgetsPcApp[] {
  const names = nameList(widget.options?.pinned).map((name) => name.toLowerCase());
  return names.flatMap((name) => (tools?.apps ?? []).filter((app) => app.name.toLowerCase() === name));
}

/** Situação da última execução em uma palavra, igual a `workflow_status` no Core. */
export function workflowStatus(item: Pick<GadgetsWorkflow, "status"> | undefined): string {
  const names: Readonly<Record<string, string>> = { running: "Executando", ok: "Passou", failed: "Falhou", cancelled: "Cancelado", none: "Nunca executado" };
  return names[item?.status ?? ""] ?? "Sem dados";
}

/** O que falta para o cartão funcionar, em poucas palavras. Igual a `tool_note` no Core. */
export function toolNote(widget: Pick<ToolWidget, "type" | "options">, tools: Partial<GadgetsToolState> | undefined): string {
  if (widget.type === "docker") {
    return ({ ready: "Nenhum container", missing: "Docker não encontrado", closed: "Abra o Docker" } as Record<string, string>)[tools?.dockerStatus ?? ""] ?? "Carregando";
  }
  if (widget.type === "workflow-runner") {
    if (!chosenWorkflows(widget.options).length) return "Escolha os workflows";
    return ({ missing: "Ligue o GitHub no PC", auth: "Ligue o GitHub no PC", disabled: "GitHub desligado em Geral" } as Record<string, string>)[tools?.githubStatus ?? ""] ?? "Carregando";
  }
  if (!controlOn(widget.options)) return "Ligue o controle do cartão";
  return widget.options?.confirm !== "false" ? "Desligue a confirmação" : "Escolha os fixados nas opções";
}

/** Aplicativos que viram teclas na placa: os fixados, e só sem confirmação. */
export const toolBoardApps = (widget: Pick<ToolWidget, "options">, tools: Partial<GadgetsToolState> | undefined): GadgetsPcApp[] =>
  controlOn(widget.options) && widget.options?.confirm === "false" ? pinnedApps(widget, tools) : [];

/** Filtra os aplicativos já desenhados, sem montar o cartão de novo, para o teclado continuar aberto.
 * @param target Elemento que recebeu a digitação (entrada).
 * @returns `true` quando era a busca de um cartão de aplicativos.
 */
export function filterApps(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLInputElement) || target.dataset.pwAppSearch === undefined) return false;
  searches.set(target.dataset.pwAppSearch, target.value);
  const wanted = fold(target.value.trim());
  for (const item of target.closest(".tk-aud")?.querySelectorAll<HTMLElement>("[data-pw-app]") ?? []) {
    item.hidden = !(item.dataset.pwApp ?? "").includes(wanted);
  }
  return true;
}

/** Indica se a pessoa está digitando na busca de aplicativos dentro de `root`. */
export const appSearchFocused = (root: ParentNode = document): boolean =>
  document.activeElement instanceof HTMLInputElement && document.activeElement.dataset.pwAppSearch !== undefined && root.contains(document.activeElement);

/** Explica em PT-BR a falha devolvida pelo host para Docker, workflows e aplicativos. */
export function toolErrorText(code: string): string | null {
  if (code.includes("tool_control_not_allowed")) return "Ligue a permissão deste cartão nas opções e salve.";
  if (code.includes("tool_card_missing") || code.includes("tool_action_unknown")) return "Salve a página antes de usar este cartão.";
  if (code.includes("container_missing")) return "Esse container não existe mais.";
  if (code.includes("docker_missing")) return "Docker não encontrado neste PC.";
  if (code.includes("docker_refused")) return "O Docker não concluiu a ação. Confira se ele está aberto.";
  if (code.includes("workflow_not_manual")) return "Esse workflow não aceita início manual. Adicione workflow_dispatch ao arquivo dele.";
  if (code.includes("branch_invalid")) return "Confira o nome do ramo nas opções do cartão.";
  if (code.includes("github_denied")) return "Sua conta não pode iniciar workflows nesse repositório.";
  if (code.includes("github_auth")) return "Ligue a sua conta do GitHub em Conexões, no Painel do PC.";
  if (code.includes("github_missing")) return "Ligue o GitHub em Conexões, no Painel do PC.";
  if (code.includes("repo_invalid")) return "Escreva o repositório como dono/nome.";
  if (code.includes("repo_not_found")) return "Repositório não encontrado, ou sua conta não tem acesso.";
  if (code.includes("github_failed")) return "O GitHub não concluiu o pedido.";
  if (code.includes("app_missing")) return "Esse aplicativo não está mais no menu Iniciar.";
  if (code.includes("app_open_failed")) return "O Windows não abriu esse aplicativo.";
  return null;
}

/** Monta os cartões Docker, Workflows do GitHub e Todos os aplicativos.
 * @param widget Cartão ou camada (entrada).
 * @param tools Estado informado pelo PC (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @param nowMs Hora atual, usada na idade das execuções (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelTools(
  widget: ToolWidget,
  tools: Partial<GadgetsToolState> | undefined,
  ns: "tm" | "gh-lp",
  escape: (value: string) => string,
  nowMs = Date.now(),
): string | null {
  if (!Object.hasOwn(HEADS, widget.type)) return null;
  const { id, options, type } = widget;
  const [defaultTitle, color] = HEADS[type];
  const chip = ns === "tm" ? "tm-chip" : "gh-cat-chip";
  const control = controlOn(options);
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, body: string): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${color};">${escape(options?.title?.trim() || defaultTitle)}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>${body}</div>`;
  /** Botão que envia `action`. Com `confirm`, pede o segundo toque. */
  const button = (label: string, aria: string, action: string, target: string, confirm: boolean, cls = chip, extra = ""): string => {
    const pending = `${id}:${action}:${target}`;
    const command: GadgetsDeckCommand = { kind: "tool", widgetId: id, action, target };
    return `<button type="button" class="${cls}" aria-label="${escape(aria)}" ${extra} ${confirm ? `data-pw-confirm="${escape(pending)}" data-pw-label="${escape(label)}"` : ""} data-pw-deck="${escape(JSON.stringify(command))}">${escape(confirm && tapPending(pending) ? "Confirmar" : label)}</button>`;
  };
  const row = (dot: string, name: string, detail: string, buttons: string): string =>
    `<div class="tk-status-row"><i style="${dot ? `background:${dot};border-color:${dot};` : ""}"></i><span>${escape(name)}<small>${escape(detail)}</small></span><span class="tk-svc-acts">${buttons}</span></div>`;

  if (type === "docker") {
    const items = cardContainers(widget, tools);
    if (!items.length) {
      const help: Readonly<Record<string, string>> = {
        missing: "Docker e Podman não foram encontrados neste PC.", closed: "Abra o Docker neste PC.", loading: "Lendo os containers.",
        ready: tools?.containers?.length ? "Nenhum container combina com o filtro deste cartão." : "Nenhum container neste PC.",
      };
      return card("", message(help[tools?.dockerStatus ?? ""] ?? "Salve a página para ler os containers."));
    }
    const rows = items.map((item) => {
      const usage = item.running ? [item.cpuTenths == null ? "" : `CPU ${(item.cpuTenths / 10).toFixed(1).replace(".", ",")}%`, item.memory].filter(Boolean).join(" · ") : "";
      const detail = [item.project, usage || (item.running ? "Ativo" : "Parado")].filter(Boolean).join(" · ");
      const buttons = !control ? "" : item.running
        ? button("Reiniciar", `Reiniciar ${item.name}`, "docker_restart", item.id, true) + button("Parar", `Parar ${item.name}`, "docker_stop", item.id, true)
        : button("Iniciar", `Iniciar ${item.name}`, "docker_start", item.id, false);
      return row(item.running ? (/unhealthy/i.test(item.detail) ? AMBER : GREEN) : "", item.name, detail, buttons);
    });
    return card(`${items.filter((item) => item.running).length} de ${items.length} ativos`, `<div class="tk-aud-list">${rows.join("")}</div>`);
  }

  if (type === "workflow-runner") {
    const chosen = chosenWorkflows(options);
    if (!chosen.length) return card("", message("Escolha os workflows nas opções deste cartão, no Painel do PC."));
    const help: Readonly<Record<string, string>> = {
      missing: "Ligue o GitHub em Conexões, no Painel do PC.", auth: "Ligue a sua conta do GitHub em Conexões, no Painel do PC.",
      disabled: "Ligue o GitHub em Geral, na seção de IA.", error: "O GitHub não respondeu. A próxima tentativa é em instantes.",
    };
    const problem = help[tools?.githubStatus ?? ""];
    if (problem) return card("", message(problem));
    const several = new Set(chosen.map((item) => item.id.split("|")[0])).size > 1;
    const rows = chosen.map((item) => {
      const run = tools?.workflows?.find((entry) => entry.id === item.id);
      const age = run?.epoch ? formatRelativeAgePt(run.epoch, Math.floor(nowMs / 1000), "há ").replace("há agora", "agora") : "";
      const detail = [workflowStatus(run), age, several ? item.id.split("|")[0].split("/")[1] : run?.branch ?? ""].filter(Boolean).join(" · ");
      const dot = ({ ok: GREEN, failed: RED, running: AMBER } as Record<string, string>)[run?.status ?? ""] ?? "";
      return row(dot, item.name, detail, control && run?.status !== "running" ? button("Executar", `Executar ${item.name}`, "workflow_run", item.id, true) : "");
    });
    return card(options?.branch?.trim() ? `Ramo ${options.branch.trim()}` : "", `<div class="tk-aud-list">${rows.join("")}</div>`);
  }

  const apps = tools?.apps ?? [];
  if (!control) return card("", message("Ligue a permissão deste cartão nas opções e salve a página."));
  if (!apps.length) return card("", message("Lendo os aplicativos do PC."));
  const pinned = pinnedApps(widget, tools);
  const search = options?.search !== "false";
  const query = search ? searches.get(id) ?? "" : "";
  const wanted = fold(query.trim());
  const confirm = options?.confirm !== "false";
  const list = [...pinned, ...apps.filter((app) => !pinned.includes(app))].map((app) => {
    const key = fold(app.name);
    return button(app.name, `Abrir ${app.name}`, "app_open", app.id, confirm, ns === "tm" ? "tm-deck-btn" : "gh-lp-deck-btn", `data-pw-app="${escape(key)}" ${key.includes(wanted) ? "" : "hidden"}`);
  });
  const columns = widget.w >= 9 ? 5 : widget.w >= 6 ? 3 : 2;
  return card(`${apps.length} no PC`, `${search ? `<input type="search" class="tk-app-find" data-pw-app-search="${escape(id)}" value="${escape(query)}" placeholder="Buscar aplicativo" aria-label="Buscar aplicativo" />` : ""}
    <div class="tk-keys tk-apps" style="--tk-cols:${columns};">${list.join("")}</div>`);
}
