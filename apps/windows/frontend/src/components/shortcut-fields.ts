/**
 * O que um atalho faz, em campos para cada caso: um programa da lista deste PC, um site, um comando pronto ou uma combinação de teclas.
 * O atalho salvo não muda de formato; os campos técnicos ficam em Avançado.
 */
import { loadInstalledApps } from "../desktop-widgets/widget-config.js";
import type { GadgetsShortcutConfig } from "../state/gadgets-hub.js";
import { fixUrl } from "../state/panel-rows.js";
import { escapeHubHtml } from "./gadgets-hub-live-preview.js";

type Choice = readonly [value: string, label: string];
type Groups = ReadonlyArray<readonly [group: string, choices: readonly Choice[]]>;

/** Casos de uso mostrados à pessoa. */
type Kind = "program" | "url" | "command" | "macro";
const KINDS: readonly Choice[] = [["program", "Abrir um programa"], ["url", "Abrir um site"], ["command", "Controlar o PC"], ["macro", "Apertar teclas"]];

/** Programas do próprio Windows. Os demais vêm da lista deste PC. */
const WINDOWS_PROGRAMS: readonly Choice[] = [
  ["explorer.exe", "Explorador de Arquivos"], ["wt.exe", "Terminal"], ["calc.exe", "Calculadora"], ["notepad.exe", "Bloco de Notas"], ["mspaint.exe", "Paint"],
  ["snippingtool.exe", "Ferramenta de Captura"], ["taskmgr.exe", "Gerenciador de Tarefas"], ["control.exe", "Painel de Controle"], ["code", "Visual Studio Code"],
];

/** Comandos que o PC executa. */
const COMMANDS: Groups = [
  ["Som", [["tokibi:audio-mute", "Silenciar ou voltar o som"], ["tokibi:mic-mute", "Silenciar ou abrir o microfone"], ["tokibi:panic-mute", "Silenciar o som e o microfone"], ["tokibi:sound-chime", "Tocar um sino"]]],
  ["Música e vídeo", [["tokibi:media-playpause", "Tocar ou pausar"], ["tokibi:media-next", "Próxima faixa"], ["tokibi:media-prev", "Faixa anterior"]]],
  ["Janelas", [["tokibi:layout-left", "Janela na metade esquerda"], ["tokibi:layout-right", "Janela na metade direita"], ["tokibi:layout-max", "Janela na tela inteira"],
    ["tokibi:win-prev-desktop", "Área de trabalho anterior"], ["tokibi:win-next-desktop", "Próxima área de trabalho"]]],
  ["PC", [["tokibi:lock-workstation", "Bloquear o PC"], ["tokibi:screen-off", "Apagar as telas"]]],
  ["Foco", [["tokibi://focus/start/15", "Começar um foco de 15 minutos"], ["tokibi://focus/start/25", "Começar um foco de 25 minutos"], ["tokibi://focus/start/50", "Começar um foco de 50 minutos"]]],
];

/** Nomes antigos de comandos que continuam valendo. */
const OLD_COMMANDS: Readonly<Record<string, string>> = { "builtin:mute": "tokibi:audio-mute", "builtin:lock": "tokibi:lock-workstation" };

const MODIFIERS: readonly Choice[] = [["Ctrl", "Ctrl"], ["Alt", "Alt"], ["Shift", "Shift"], ["Win", "Windows"]];
/** Teclas aceitas pelo Core em `parse_safe_macro_keys`. */
const KEYS: Groups = [
  ["Letras", [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((key) => [key, key] as const)],
  ["Números", [..."0123456789"].map((key) => [key, key] as const)],
  ["Teclas F", Array.from({ length: 12 }, (_, index) => [`F${index + 1}`, `F${index + 1}`] as const)],
  ["Outras", [["Enter", "Enter"], ["Space", "Espaço"], ["Tab", "Tab"], ["Esc", "Esc"], ["Backspace", "Backspace"], ["Delete", "Delete"], ["Home", "Home"], ["End", "End"],
    ["PageUp", "Page Up"], ["PageDown", "Page Down"], ["Left", "Seta para a esquerda"], ["Right", "Seta para a direita"], ["Up", "Seta para cima"], ["Down", "Seta para baixo"]]],
];

/** Explica por que um atalho não funcionou no teste. @param code Código devolvido pelo PC. */
export function shortcutProblem(code: string): string {
  if (code.includes("disallowed_shortcut_program")) return "Esse programa não pode ser aberto por aqui. Escolha outro na lista de programas deste PC.";
  if (code.includes("app_open_failed") || code.includes("program_launch_failed")) return "O Windows não abriu esse programa. Escolha de novo na lista de programas deste PC.";
  if (code.includes("invalid_shortcut_url")) return "Confira o endereço do site.";
  if (code.includes("invalid_macro_sequence")) return "Escolha a tecla do atalho.";
  if (code.includes("unsafe_shortcut_params")) return "O arquivo ou a pasta em Avançado tem um caractere que não vale.";
  return "O atalho não funcionou. Confira o que ele faz e teste de novo.";
}

/** Caso de uso de um atalho salvo. Um endereço `tokibi://` é um comando do próprio app. */
export function shortcutKind(shortcut: Pick<GadgetsShortcutConfig, "action" | "target">): Kind {
  return shortcut.action === "url" && /^tokibi:\/\//i.test(shortcut.target.trim()) ? "command" : shortcut.action;
}

/** Separa `Ctrl+Shift+P` em modificadores e tecla. @param target Texto salvo. */
export function macroParts(target: string): { modifiers: string[]; key: string } {
  const parts = target.split("+").map((part) => part.trim().toLowerCase());
  const alias: Readonly<Record<string, string>> = { control: "ctrl", meta: "win", super: "win", escape: "esc" };
  const has = (value: string): boolean => parts.some((part) => (alias[part] ?? part) === value.toLowerCase());
  return {
    modifiers: MODIFIERS.map(([value]) => value).filter(has),
    key: KEYS.flatMap(([, choices]) => choices).find(([value]) => has(value))?.[0] ?? "",
  };
}

/** Opções de uma lista em grupos. @param groups Grupos. @param current Valor escolhido. */
function optionsHtml(groups: Groups, current: string): string {
  return groups.filter(([, choices]) => choices.length).map(([group, choices]) => `<optgroup label="${escapeHubHtml(group)}">${choices.map(([value, label]) =>
    `<option value="${escapeHubHtml(value)}" ${value === current ? "selected" : ""}>${escapeHubHtml(label)}</option>`).join("")}</optgroup>`).join("");
}

/** Lista de programas. O salvo que não está nela aparece com o próprio nome. @param target Programa salvo. @param apps Programas deste PC. */
function programOptions(target: string, apps: readonly Choice[]): string {
  const known = [...WINDOWS_PROGRAMS, ...apps].some(([value]) => value === target);
  const name = target.startsWith("app:") ? "Programa escolhido" : target;
  return `<option value="" ${target ? "" : "selected"}>Escolha um programa…</option>${target && !known ? `<option value="${escapeHubHtml(target)}" selected>${escapeHubHtml(name)}</option>` : ""}
    ${optionsHtml([["Do Windows", WINDOWS_PROGRAMS], ["Programas deste PC", apps]], target)}`;
}

/** Campo principal de cada caso. @param shortcut Atalho em edição. */
function targetHtml(shortcut: GadgetsShortcutConfig): string {
  const kind = shortcutKind(shortcut);
  const target = shortcut.target.trim();
  if (kind === "program") {
    return `<label class="gh-sc-field"><span class="gh-sc-label">Programa</span>
      <select class="gh-input" id="gh-sel-sc-program">${programOptions(target, [])}</select>
      <small class="gh-sc-hint" id="gh-sc-program-say">Lendo os programas deste PC…</small></label>`;
  }
  if (kind === "url") {
    return `<label class="gh-sc-field"><span class="gh-sc-label">Endereço do site</span>
      <input type="text" class="gh-input" id="gh-inp-sc-url" value="${escapeHubHtml(target)}" maxlength="260" placeholder="youtube.com" spellcheck="false" autocomplete="off" />
      <small class="gh-sc-hint" id="gh-sc-url-say"></small></label>`;
  }
  if (kind === "command") {
    const current = OLD_COMMANDS[target.toLowerCase()] ?? target;
    const known = COMMANDS.some(([, choices]) => choices.some(([value]) => value === current));
    return `<label class="gh-sc-field"><span class="gh-sc-label">Comando</span>
      <select class="gh-input" id="gh-sel-sc-command"><option value="" ${current ? "" : "selected"}>Escolha um comando…</option>
        ${current && !known ? `<option value="${escapeHubHtml(current)}" selected>${escapeHubHtml(current)}</option>` : ""}${optionsHtml(COMMANDS, current)}</select>
      ${current === "tokibi:lock-workstation" ? '<small class="gh-sc-hint">Pelo celular e pela placa, ele pede a permissão de bloquear o PC, que fica em Configurar › Conexões.</small>' : ""}</label>`;
  }
  const { modifiers, key } = macroParts(target);
  return `<div class="gh-sc-field"><span class="gh-sc-label">Teclas</span>
    <div class="gh-controls-row">${MODIFIERS.map(([value, label]) => `<button type="button" class="gh-cat-chip" data-gh-sc-modifier="${value}" aria-pressed="${modifiers.includes(value)}">${label}</button>`).join("")}
      <select class="gh-input gh-select-compact" id="gh-sel-sc-key" aria-label="Tecla"><option value="">Escolha a tecla…</option>${optionsHtml(KEYS, key)}</select></div>
    <small class="gh-sc-hint" id="gh-sc-keys-say">${key ? "As teclas vão para a janela que estiver na frente." : "Escolha a tecla para o atalho funcionar."}</small></div>`;
}

/** Monta os campos do que o atalho faz. @param shortcut Atalho em edição. */
export function renderShortcutFields(shortcut: GadgetsShortcutConfig): string {
  const kind = shortcutKind(shortcut);
  return `<label class="gh-sc-field"><span class="gh-sc-label">O que ele faz</span>
      <select class="gh-input" id="gh-sel-sc-kind">${KINDS.map(([value, label]) => `<option value="${value}" ${value === kind ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    ${targetHtml(shortcut)}`;
}

/** Campos usados só em casos especiais. @param shortcut Atalho em edição. */
export function renderShortcutAdvanced(shortcut: GadgetsShortcutConfig): string {
  // Um programa da lista deste PC abre pelo menu Iniciar, que não recebe argumentos.
  const args = shortcutKind(shortcut) === "program" && !shortcut.target.startsWith("app:");
  return `<details class="gh-sc-advanced"><summary>Avançado</summary>
    <div style="display:grid; gap:10px; margin-top:8px;">
      ${args ? `<label class="gh-sc-field"><span class="gh-sc-label">Abrir com este arquivo ou pasta</span><input type="text" class="gh-input" id="gh-inp-sc-args" value="${escapeHubHtml(shortcut.args)}" placeholder="C:\\Projetos\\meu-site" spellcheck="false" /></label>
      <label class="gh-sc-field"><span class="gh-sc-label">Pasta em que o programa começa</span><input type="text" class="gh-input" id="gh-inp-sc-cwd" value="${escapeHubHtml(shortcut.cwd)}" spellcheck="false" /></label>` : ""}
      <label class="gh-sc-field"><span class="gh-sc-label">Código do atalho</span><input type="text" class="gh-input" id="gh-inp-sc-id" value="${escapeHubHtml(shortcut.id)}" spellcheck="false" />
        <small class="gh-sc-hint">O celular, a placa e as regras usam este código. Trocar o código desliga o atalho de onde ele já está.</small></label>
    </div></details>`;
}

/**
 * Liga os campos do que o atalho faz.
 * @param panel Tela Atalhos.
 * @param shortcut Atalho mutável em edição.
 * @param changed Avisa a mudança; com `true`, a tela se monta de novo.
 */
export function bindShortcutFields(panel: HTMLElement, shortcut: GadgetsShortcutConfig, changed: (redraw: boolean) => void): void {
  const part = <T extends HTMLElement>(id: string): T | null => panel.querySelector<T>(`#${id}`);
  /** Dá o nome do que foi escolhido a um atalho que ainda não ganhou um nome da pessoa. */
  const nameAs = (label: string, before: string): void => {
    if (label && (shortcut.label === "Nova tecla" || shortcut.label === "Novo atalho" || (before && shortcut.label === before))) shortcut.label = label.slice(0, 40);
  };
  /** Nome da escolha que estava valendo. @param select Lista. @param value Valor anterior. */
  const labelOf = (select: HTMLSelectElement, value: string): string => [...select.options].find((option) => option.value && option.value === value)?.text ?? "";

  part<HTMLSelectElement>("gh-sel-sc-kind")?.addEventListener("change", (event) => {
    const kind = (event.target as HTMLSelectElement).value as Kind;
    if (kind === shortcutKind(shortcut)) return;
    // O alvo de um caso não serve para o outro.
    Object.assign(shortcut, { action: kind, target: "", args: "", cwd: "" });
    changed(true);
  });

  const program = part<HTMLSelectElement>("gh-sel-sc-program");
  if (program) {
    const say = part("gh-sc-program-say");
    void loadInstalledApps().then((apps) => {
      if (!program.isConnected) return;
      const list = apps.filter((app) => app.open && app.open.length <= 250).map((app) => [`app:${app.open}`, app.label] as const);
      program.innerHTML = programOptions(shortcut.target.trim(), list);
      if (say) say.textContent = list.length ? "" : "O Windows não informou os programas deste PC. Feche e abra esta tela para tentar de novo.";
    });
    program.addEventListener("change", () => {
      const before = labelOf(program, shortcut.target.trim());
      Object.assign(shortcut, { target: program.value, args: "", cwd: "" });
      nameAs(program.value ? program.selectedOptions[0]?.text ?? "" : "", before);
      changed(true);
    });
  }

  const command = part<HTMLSelectElement>("gh-sel-sc-command");
  command?.addEventListener("change", () => {
    const before = labelOf(command, OLD_COMMANDS[shortcut.target.trim().toLowerCase()] ?? shortcut.target.trim());
    // Os comandos do próprio app são endereços `tokibi://`.
    Object.assign(shortcut, { action: command.value.startsWith("tokibi://") ? "url" : "command", target: command.value });
    nameAs(command.value ? command.selectedOptions[0]?.text ?? "" : "", before);
    changed(true);
  });

  const url = part<HTMLInputElement>("gh-inp-sc-url");
  url?.addEventListener("change", () => {
    url.value = fixUrl(url.value);
    shortcut.target = url.value;
    const say = part("gh-sc-url-say");
    if (say) say.textContent = !url.value || /^https?:\/\/[^\s"'<>]+$/i.test(url.value) ? "" : "Escreva o endereço do site, como youtube.com.";
    changed(false);
  });

  /** Monta a combinação com o que está marcado. Com `Win` em `extra`, por exemplo, inverte essa tecla. */
  const combine = (toggle: string, key: string): void => {
    const now = macroParts(shortcut.target);
    let modifiers = toggle && now.modifiers.includes(toggle) ? now.modifiers.filter((item) => item !== toggle) : [...now.modifiers, ...(toggle ? [toggle] : [])];
    // O PC aceita até quatro teclas juntas.
    if (modifiers.length > 3) modifiers = modifiers.filter((item) => item !== modifiers[0]);
    const order = MODIFIERS.map(([value]) => value);
    shortcut.target = [...modifiers.sort((a, b) => order.indexOf(a) - order.indexOf(b)), ...(key ? [key] : [])].join("+");
    changed(true);
  };
  panel.querySelectorAll<HTMLElement>("[data-gh-sc-modifier]").forEach((button) =>
    button.addEventListener("click", () => combine(button.dataset.ghScModifier ?? "", part<HTMLSelectElement>("gh-sel-sc-key")?.value ?? "")));
  part<HTMLSelectElement>("gh-sel-sc-key")?.addEventListener("change", (event) => combine("", (event.target as HTMLSelectElement).value));
}
