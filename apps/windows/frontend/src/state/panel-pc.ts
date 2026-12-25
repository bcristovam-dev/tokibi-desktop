import { formatRelativeAgePt } from "./ai-quotas.js";
import type { GadgetsDeckCommand, GadgetsPcScript, GadgetsPcState } from "./gadgets-hub.js";
import { tapPending } from "./panel-status.js";

/** Cartão salvo ou camada do Smart Stack. */
interface PcWidget {
  id: string;
  type: string;
  w: number;
  options?: Record<string, string>;
}

/** Título e cor de cada cartão montado por este módulo. */
const HEADS: Readonly<Record<string, readonly [string, string]>> = {
  "system-keys": ["Bloqueio e telas", "#58a6ff"], "power-controls": ["Energia", "#f4a83e"],
  snippets: ["Trechos de texto", "#2ee0b6"], "script-pad": ["Scripts", "#b280ff"], command: ["Comando", "#2ee0b6"],
};
const POWER: ReadonlyArray<readonly [string, string, string]> = [
  ["sleep", "Suspender", "Suspendendo"], ["restart", "Reiniciar", "Reiniciando"], ["shutdown", "Desligar", "Desligando"],
];

/** Processos que o PC nunca encerra, iguais a `PROTECTED` no Core. */
const PROTECTED = new Set([
  "applicationframehost.exe", "audiodg.exe", "conhost.exe", "csrss.exe", "ctfmon.exe", "dllhost.exe", "dwm.exe",
  "explorer.exe", "fontdrvhost.exe", "lsaiso.exe", "lsass.exe", "memory compression", "msedgewebview2.exe", "msmpeng.exe",
  "registry", "runtimebroker.exe", "searchhost.exe", "securityhealthservice.exe", "services.exe", "shellexperiencehost.exe",
  "sihost.exe", "smss.exe", "spoolsv.exe", "startmenuexperiencehost.exe", "svchost.exe", "system", "taskhostw.exe",
  "wininit.exe", "winlogon.exe", "wudfhost.exe",
]);

/** Indica se o processo não pode ser encerrado por um cartão. */
export function protectedProcess(name: string): boolean {
  const clean = name.trim().toLowerCase();
  return !clean || clean.startsWith("tokibi") || PROTECTED.has(clean);
}

/** Códigos marcados na opção `ids`, na ordem em que foram escolhidos. */
export const chosenIds = (options: Record<string, string> | undefined): string[] =>
  [...new Set((options?.ids ?? "").split(/[^A-Za-z0-9-]+/).filter(Boolean))];

const controlOn = (options: Record<string, string> | undefined): boolean => options?.control === "true";
const confirmOn = (options: Record<string, string> | undefined): boolean => options?.confirm !== "false";

/** Situação do script em uma ou duas palavras. */
export function scriptStatus(script: Pick<GadgetsPcScript, "status">): string {
  const names: Readonly<Record<string, string>> = {
    running: "Executando", ok: "Concluído", failed: "Falhou", timeout: "Tempo esgotado", changed: "Autorize de novo", missing: "Arquivo ausente",
  };
  return names[script.status] ?? "Pronto";
}

/** Aviso da placa quando o cartão não tem teclas, igual a `pc_note` no Core. */
export function pcNote(widget: Pick<PcWidget, "type" | "options">, pc: Partial<GadgetsPcState>): string {
  if (widget.type === "system-keys" && !pc.powerAllowed) return "Ative em Conexões";
  if (widget.type === "trackpad") return "Use este cartão no celular";
  if (widget.type === "dictate") return pc.inputAllowed ? "Ligue o controle do cartão" : "Ative em Conexões";
  if (widget.type === "script-pad" && confirmOn(widget.options)) return "Desligue a confirmação";
  if (["snippets", "script-pad", "command"].includes(widget.type) && !controlOn(widget.options)) return "Ligue o controle do cartão";
  return "Escolha os itens nas opções";
}

/** Teclas do cartão na placa. O que pede confirmação fica de fora. */
export function pcBoardKeys(widget: Pick<PcWidget, "type" | "options">, pc: Partial<GadgetsPcState>): Array<{ label: string; on: boolean }> {
  if (widget.type === "system-keys") return pc.powerAllowed ? ["Bloquear", "Apagar telas"].map((label) => ({ label, on: false })) : [];
  if (!controlOn(widget.options)) return [];
  if (widget.type === "dictate") return pc.inputAllowed ? [{ label: "Ditar no PC", on: false }] : [];
  const ids = chosenIds(widget.options);
  if (widget.type === "snippets") return ids.flatMap((id) => (pc.snippets ?? []).filter((item) => item.id === id)).map((item) => ({ label: item.label, on: false }));
  if (confirmOn(widget.options)) return [];
  return ids.flatMap((id) => (pc.scripts ?? []).filter((item) => item.id === id)).map((item) => ({ label: item.label, on: item.status === "running" }));
}

/** Script do cartão Comando: o primeiro escolhido. */
export const commandScript = (widget: Pick<PcWidget, "options">, pc: Partial<GadgetsPcState>): GadgetsPcScript | undefined =>
  controlOn(widget.options) ? pc.scripts?.find((item) => item.id === chosenIds(widget.options)[0]) : undefined;

/** Explica em PT-BR a falha devolvida pelo host para um comando do PC. */
export function pcErrorText(code: string): string | null {
  if (code.includes("pc_control_not_allowed")) return "Ligue o controle deste cartão, escolha os itens e salve.";
  if (code.includes("process_opt_in_required")) return "Ative o encerramento de processos em Conexões, no Painel do PC.";
  if (code.includes("process_protected")) return "Esse processo é do Windows ou do Tokibi e não pode ser encerrado.";
  if (code.includes("process_missing")) return "Esse processo não está mais aberto.";
  if (code.includes("process_without_window")) return "Esse processo não tem janela para fechar. Use o modo de encerrar na hora.";
  if (code.includes("process_denied")) return "O Windows não permitiu encerrar esse processo.";
  if (code.includes("script_running")) return "Esse script ainda está em execução.";
  if (code.includes("script_type_invalid")) return "Escolha um arquivo .ps1, .bat ou .cmd, sem % no caminho.";
  if (code.includes("script_unreadable")) return "Não foi possível ler esse arquivo, ou ele passa de 1 MB.";
  if (code.includes("snippet_invalid")) return "Informe um nome e um texto de até 4.000 caracteres.";
  if (code.includes("snippet_unreadable")) return "O Windows não decifrou esse trecho. Cadastre de novo.";
  if (code.includes("pc_item_missing")) return "Esse item foi removido.";
  if (code.includes("pc_library_full")) return "A lista está cheia. Remova um item.";
  if (code.includes("pc_library")) return "Não foi possível gravar a lista.";
  return null;
}

/** Botão que fecha o processo `name`, ou texto vazio quando não é permitido.
 * @param widget Cartão Processos (entrada).
 * @param pc Permissões informadas pelo PC (entrada).
 * @param name Nome do executável (entrada).
 * @param chip Classe do botão na interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 */
export function processEndButton(
  widget: Pick<PcWidget, "id" | "options">, pc: Partial<GadgetsPcState> | undefined, name: string, chip: string, escape: (value: string) => string,
): string {
  if (!pc?.processAllowed || protectedProcess(name)) return "";
  const force = widget.options?.endMode === "force";
  const label = force ? "Encerrar" : "Fechar";
  const key = `${widget.id}:${name}`;
  const command: GadgetsDeckCommand = { kind: "pc", widgetId: widget.id, action: force ? "end_process" : "close_process", target: name };
  return `<button type="button" class="${chip} tk-proc-end" title="${label}" aria-label="${label} ${escape(name)}" data-pw-confirm="${escape(key)}" data-pw-label="✕" data-pw-deck="${escape(JSON.stringify(command))}">${tapPending(key) ? "Confirmar" : "✕"}</button>`;
}

/** Monta um cartão de comandos do PC.
 * @param widget Cartão ou camada (entrada).
 * @param state Estado informado pelo PC (entrada).
 * @param ns Prefixo das classes da interface (entrada).
 * @param escape Escapa texto para HTML e atributos (entrada).
 * @param nowMs Hora atual usada na idade da última execução (entrada).
 * @returns HTML do cartão, ou `null` quando o tipo não pertence a este módulo.
 */
export function renderPanelPc(
  widget: PcWidget,
  state: Partial<GadgetsPcState> | undefined,
  ns: "tm" | "gh-lp",
  escape: (value: string) => string,
  nowMs = Date.now(),
): string | null {
  if (!Object.hasOwn(HEADS, widget.type)) return null;
  const pc = state ?? {};
  const { options, type } = widget;
  const [defaultTitle, color] = HEADS[type];
  const button = ns === "tm" ? "tm-deck-btn" : "gh-lp-deck-btn";
  const columns = widget.w >= 6 ? 3 : widget.w >= 3 ? 2 : 1;
  // "Command" era o título padrão gravado pelas páginas antigas.
  const saved = options?.title?.trim();
  const title = saved && saved !== "Command" ? saved : defaultTitle;
  const message = (text: string): string => `<span class="${ns}-stat-sub">${escape(text)}</span>`;
  const card = (note: string, body: string): string => `<div class="tk-tele tk-aud">
    <div class="tk-tele-head"><span class="${ns}-stat-lbl" style="color:${color};">${escape(title)}</span>
      ${note ? `<span class="tk-tele-note">${escape(note)}</span>` : ""}</div>${body}</div>`;
  /** Tecla que envia `action`. Com `confirm`, pede o segundo toque. */
  const key = (label: string, action: string, target = "", confirm = false, extra = "", on = false): string => {
    const pending = `${widget.id}:${action}:${target}`;
    const command: GadgetsDeckCommand = { kind: "pc", widgetId: widget.id, action, target };
    return `<button type="button" class="${button}" title="${escape(label)}" aria-pressed="${on}" ${confirm ? `data-pw-confirm="${escape(pending)}"` : ""} data-pw-deck="${escape(JSON.stringify(command))}">${
      escape(confirm && tapPending(pending) ? "Confirmar" : label)}${extra ? `<small>${escape(extra)}</small>` : ""}</button>`;
  };
  const grid = (keys: readonly string[], cols: number): string => `<div class="tk-keys" style="--tk-cols:${Math.max(1, Math.min(cols, keys.length))};">${keys.join("")}</div>`;

  if (type === "system-keys" || type === "power-controls") {
    if (type === "power-controls" && pc.pendingPower) {
      const doing = POWER.find(([id]) => id === pc.pendingPower)?.[2] ?? "Aguarde";
      return card("", `<strong class="tk-status-value">${doing} em ${pc.pendingSec ?? 0} s</strong>${grid([key("Cancelar", "power_cancel")], 1)}`);
    }
    if (!pc.powerAllowed) return card("", message("Ative os controles de energia do Windows em Conexões, no Painel do PC."));
    return card("", type === "system-keys" ? grid([key("Bloquear", "lock"), key("Apagar telas", "screen_off")], columns)
      : grid(POWER.map(([id, label]) => key(label, id, "", true)), columns));
  }

  const what = type === "snippets" ? "trechos" : type === "command" ? "um script" : "scripts";
  const ids = chosenIds(options);
  if (!ids.length) return card("", message(`Escolha ${what} nas opções deste cartão, no Painel do PC.`));
  if (!controlOn(options)) return card("", message("Ligue a permissão deste cartão nas opções e salve a página."));

  if (type === "command") {
    const script = commandScript(widget, pc);
    if (!script) return card("", message("Esse script foi removido."));
    const age = script.ranAt > 0 ? formatRelativeAgePt(script.ranAt, Math.round(nowMs / 1000), "há ").replace("há agora", "agora") : "";
    const lines = script.output.split("\n").filter((line) => line.trim());
    // Uma resposta curta aparece em destaque. Uma longa mantém o espaçamento do script.
    const body = !lines.length ? message(script.status === "ok" ? "O script terminou sem mostrar nada." : scriptStatus(script))
      : lines.length === 1 && lines[0].trim().length <= 24 ? `<strong class="tk-status-value">${escape(lines[0].trim())}</strong>` : `<pre class="tk-output">${escape(script.output)}</pre>`;
    const command: GadgetsDeckCommand = { kind: "pc", widgetId: widget.id, action: "run_script", target: script.id };
    return card(script.status === "ok" ? age : [scriptStatus(script), age].filter(Boolean).join(" · "),
      `<button type="button" class="tk-command" aria-label="Executar ${escape(script.label)} agora" data-pw-deck="${escape(JSON.stringify(command))}">${body}</button>`);
  }
  if (type === "snippets") {
    const items = ids.flatMap((id) => (pc.snippets ?? []).filter((item) => item.id === id));
    return items.length ? card("Digita na janela em uso", grid(items.map((item) => key(item.label, "type_snippet", item.id)), columns)) : card("", message("Os trechos deste cartão foram removidos."));
  }
  const items = ids.flatMap((id) => (pc.scripts ?? []).filter((item) => item.id === id));
  if (!items.length) return card("", message("Os scripts deste cartão foram removidos."));
  return card("", grid(items.map((item) => {
    const last = item.output.split("\n").filter((line) => line.trim()).at(-1)?.trim() ?? "";
    const note = item.status === "idle" ? "" : item.status === "ok" && last ? last : scriptStatus(item);
    return key(item.label, "run_script", item.id, confirmOn(options), note, item.status === "running");
  }), columns));
}
