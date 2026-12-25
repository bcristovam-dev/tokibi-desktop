import {
  addGadgetsCalendar, connectCalendarAccount, forgetCalendarAccount, getCalendarAccounts, removeGadgetsCalendar, setAccountCalendar,
} from "../services/gadgets-hub.js";
import type { CalendarAccount, CalendarAccounts, CalendarProvider, GadgetsAgendaCalendar } from "../state/gadgets-hub.js";
import { followSetup, setupRunning, type SetupStep, type SetupView } from "../services/widget-setup.js";
import { callErrorText } from "../state/panel-calls.js";
import { escapeHubHtml } from "./gadgets-hub-live-preview.js";

/**
 * Caixa em que a pessoa liga a agenda. É a mesma em Conexões, nas opções dos cartões e nos widgets do computador.
 *
 * Cada serviço tem um botão. Com o Tokibi registrado no serviço, ele abre a entrada na conta. Sem o registro, abre a
 * página certa do serviço e mostra o que copiar; o Core percebe a cópia e liga a agenda sozinho.
 */

const PROVIDERS: Readonly<Record<CalendarProvider, { name: string; enter: string; link: string; step: SetupStep }>> = {
  google: { name: "Google", enter: "Entrar com o Google", link: "Ligar o Google Agenda", step: "calendar-google" },
  microsoft: { name: "Microsoft", enter: "Entrar com a Microsoft", link: "Ligar o Outlook", step: "calendar-outlook" },
};

/** O que fazer na página de cada serviço. Textos fixos, com os nomes que aparecem lá. */
const GUIDES: Readonly<Partial<Record<SetupStep, { title: string; steps: readonly string[]; note: string }>>> = {
  "calendar-google": {
    title: "Abrimos o Google Agenda no seu navegador",
    steps: [
      "Na coluna da esquerda, clique no nome da sua agenda.",
      "Clique em <b>Integrar agenda</b>.",
      "Em <b>Endereço secreto no formato iCal</b>, clique no botão de copiar.",
    ],
    note: "",
  },
  "calendar-outlook": {
    title: "Abrimos o Outlook no seu navegador",
    steps: [
      "Se abrir só o calendário, clique na engrenagem e em <b>Calendário › Calendários compartilhados</b>.",
      "Em <b>Publicar um calendário</b>, escolha o seu, marque para ver todos os detalhes e clique em <b>Publicar</b>.",
      "Clique no link <b>ICS</b> e em <b>Copiar link</b>.",
    ],
    note: "Conta do trabalho? Faça o mesmo no Outlook dela, em outra aba.",
  },
};

/** Explica o que saiu errado enquanto a pessoa copia o endereço. @param code Código do Core. */
function setupProblem(code: string): string {
  if (code === "calendar_other_link") return "Esse é outro endereço da página. Copie o que o último passo indica.";
  if (code === "calendar_public_link") return "Esse é o endereço público, e a sua agenda é particular. Copie o endereço <b>secreto</b>, logo abaixo dele.";
  if (code === "calendar_no_answer") return "O endereço foi copiado, mas a agenda não respondeu. Copie de novo ou confira a internet.";
  if (code === "calendar_already_on") return "Essa agenda já está ligada.";
  if (code === "calendar_list_full") return "O limite é de 12 agendas. Desligue uma para ligar outra.";
  if (code === "setup_timeout") return "O tempo acabou. Clique de novo para continuar.";
  return code ? "Não foi possível ligar a agenda. Tente de novo." : "";
}

/** Situação de um calendário, ao lado do nome. */
const NOTES: Readonly<Record<string, string>> = { error: " · não foi possível ler", loading: " · lendo" };

/** Explica por que a entrada na conta não terminou. @param code Código devolvido pelo PC. */
function loginProblem(code: string): string {
  if (code.includes("calendar_login_cancelled")) return "A entrada não foi concluída. Tente de novo.";
  if (code.includes("calendar_scope_missing")) return "Falta a permissão para ver a agenda. Entre de novo e marque essa opção na tela do Google.";
  if (code.includes("calendar_account_empty")) return "Essa conta não tem calendários.";
  if (code.includes("calendar_accounts_full")) return "O limite é de 6 contas. Saia de uma para entrar em outra.";
  if (code.includes("calendar_login_unavailable")) return "Esta versão do Tokibi não tem a entrada por essa conta.";
  if (code.includes("calendar_no_reply")) return "A conta respondeu, mas a agenda não. Tente de novo em alguns minutos.";
  if (code.includes("calendar_login")) return "Não foi possível entrar. Confira a internet e tente de novo.";
  return callErrorText(code) ?? "Não foi possível concluir. Tente de novo.";
}

/**
 * Botões dos serviços ou, com um pedido em andamento, o que fazer agora.
 * @param state Contas lidas do PC.
 * @param setup Situação do endereço copiado.
 */
function renderLogin(state: CalendarAccounts, setup: SetupView | undefined): string {
  if (state.waiting) {
    return `<div class="gh-cal-guide" role="status"><strong>Continue no navegador</strong><span>Escolha a conta e autorize. Os calendários aparecem aqui sozinhos.</span>
      <div class="gh-cal-row"><button type="button" class="gh-btn is-sm" data-gh-cal-cancel>Cancelar</button></div></div>`;
  }
  const guide = setup && setup.step && setupRunning(setup) ? GUIDES[setup.step] : undefined;
  if (guide && setup) {
    const problem = setupProblem(setup.problem);
    return `<div class="gh-cal-guide"><strong>${guide.title}</strong>
      <ol>${guide.steps.map((step) => `<li>${step}</li>`).join("")}</ol>
      ${problem ? `<span class="gh-cal-problem" role="alert">${problem}</span>` : ""}
      <span class="gh-cal-live" role="status">${setup.phase === "checking" ? "Endereço copiado. Lendo a agenda." : "Assim que você copiar, a agenda aparece aqui."}</span>
      ${guide.note ? `<small class="gh-wopt-hint">${guide.note}</small>` : ""}
      <div class="gh-cal-row"><button type="button" class="gh-btn is-sm" data-gh-cal-step="${setup.step}">Abrir a página de novo</button><button type="button" class="gh-btn is-sm" data-gh-cal-cancel>Cancelar</button></div></div>`;
  }
  return `<div class="gh-cal-enter">${state.providers.map(({ id, ready }) => ready
    ? `<button type="button" class="gh-btn is-mint" data-gh-cal-enter="${id}">${PROVIDERS[id].enter}</button>`
    : `<button type="button" class="gh-btn is-mint" data-gh-cal-step="${PROVIDERS[id].step}">${PROVIDERS[id].link}</button>`).join("")}</div>`;
}

/** Conta com os calendários dela, cada um ligado ou desligado por um botão. @param account Conta. @param notes Situação por código de calendário. */
function renderAccount(account: CalendarAccount, notes: ReadonlyMap<string, string>): string {
  const refused = account.state === "auth";
  return `<div class="gh-cal-account">
    <div class="gh-cal-head"><span><strong>${escapeHubHtml(account.email || PROVIDERS[account.provider].name)}</strong><small class="gh-conn-sub">${PROVIDERS[account.provider].name}</small></span>
      ${refused ? `<button type="button" class="gh-btn is-sm is-mint" data-gh-cal-enter="${account.provider}">Entrar de novo</button>` : ""}
      <button type="button" class="gh-btn is-sm" data-gh-cal-leave="${escapeHubHtml(account.id)}" aria-label="Sair de ${escapeHubHtml(account.email)}">Sair</button></div>
    <div class="gh-cat-chips">${account.calendars.map((item) => `
      <button type="button" class="gh-cat-chip" data-gh-cal-switch="${escapeHubHtml(item.id)}" aria-pressed="${item.on}">${escapeHubHtml(item.name)}${item.on && !refused ? NOTES[notes.get(item.id) ?? ""] ?? "" : ""}</button>`).join("")}</div>
  </div>`;
}

/** Calendários ligados por endereço, cada um com um botão para desligar. @param calendars Lista do PC, sem os das contas. */
function renderAddresses(calendars: readonly GadgetsAgendaCalendar[]): string {
  if (!calendars.length) return "";
  return `<div class="gh-cat-chips">${calendars.map((item) => `
    <span class="gh-controls-row"><span class="gh-cat-chip">${escapeHubHtml(item.name + (NOTES[item.status] ?? ""))}</span>
      <button type="button" class="gh-btn is-sm is-red" data-gh-cal-remove="${escapeHubHtml(item.id)}" aria-label="Desligar ${escapeHubHtml(item.name)}">✕</button></span>`).join("")}</div>`;
}

/**
 * Monta a caixa. As contas chegam do PC depois de `bindCalendarBox`.
 * @param label Título.
 */
export function renderCalendarBox(label: string): string {
  return `
    <div class="gh-wopt-field is-wide gh-cal" data-gh-wopt-calendars>
      <span class="gh-wopt-label">${escapeHubHtml(label)}</span>
      <div data-gh-cal-accounts></div>
      <div data-gh-cal-login><small class="gh-wopt-hint">Consultando as contas.</small></div>
      <div data-gh-cal-list></div>
      <small class="gh-wopt-hint" data-gh-cal-say role="status"></small>
      <details class="gh-cal-other">
        <summary>Outro calendário (iCloud, Proton e outros)</summary>
        <div class="gh-wopt-target-row">
          <input type="password" class="gh-input" data-gh-cal-url autocomplete="off" placeholder="Endereço que termina em .ics" aria-label="Endereço do calendário" />
          <input type="text" class="gh-input" data-gh-cal-name maxlength="32" placeholder="Nome (opcional)" aria-label="Nome do calendário" />
          <button type="button" class="gh-btn is-sm is-mint" data-gh-cal-add>Ligar</button>
        </div>
        <small class="gh-wopt-hint">No seu calendário, procure por compartilhar ou publicar e copie o endereço. Ele fica cifrado neste PC.</small>
      </details>
    </div>`;
}

/**
 * Liga os botões da caixa e mostra o que o PC tem guardado.
 * @param box Raiz criada por `renderCalendarBox`.
 * @param changed Chamado quando a lista de calendários muda.
 */
export function bindCalendarBox(box: HTMLElement, changed: () => void): void {
  const part = <T extends HTMLElement>(name: string): T | null => box.querySelector<T>(`[data-gh-cal-${name}]`);
  const say = part("say");
  let accounts: CalendarAccounts | undefined;
  let setup: SetupView | undefined;
  let timer = 0;

  /** Escreve só se mudou, para o botão em foco não se perder a cada consulta. */
  const fill = (name: string, html: string): void => {
    const holder = part(name);
    if (holder && holder.dataset.shown !== html) {
      holder.dataset.shown = html;
      holder.innerHTML = html;
    }
  };

  /** Redesenha a caixa com as contas e os endereços lidos agora. */
  const draw = async (next?: CalendarAccounts): Promise<void> => {
    window.clearTimeout(timer);
    try {
      const before = accounts;
      accounts = next ?? await getCalendarAccounts();
      const calendars = await removeGadgetsCalendar("");
      if (!box.isConnected) return;
      const owned = new Set(accounts.accounts.flatMap((account) => account.calendars.map((item) => item.id)));
      const notes = new Map(calendars.map((item) => [item.id, item.status]));
      fill("accounts", accounts.accounts.map((account) => renderAccount(account, notes)).join(""));
      fill("login", renderLogin(accounts, setup));
      fill("list", renderAddresses(calendars.filter((item) => !owned.has(item.id))));
      if (before?.waiting && !accounts.waiting) {
        if (say) say.textContent = accounts.problem ? loginProblem(accounts.problem) : "Agenda ligada. Toque em um calendário para mostrar ou esconder.";
        if (!accounts.problem) changed();
      }
      const reading = calendars.some((item) => item.status === "loading");
      if (accounts.waiting || reading) timer = window.setTimeout(() => { if (box.isConnected) void draw(); }, accounts.waiting ? 1_500 : 5_000);
    } catch {
      fill("login", "<small class=\"gh-wopt-hint\">O Tokibi não respondeu. Feche e abra esta tela.</small>");
    }
  };

  // O endereço copiado chega ao Core; aqui só a situação aparece.
  const follower = followSetup(box, ["calendar-google", "calendar-outlook"], (view) => {
    setup = view;
    if (say) say.innerHTML = view.phase === "done" ? `${escapeHubHtml(view.name)} ligada. Os compromissos aparecem em instantes.` : view.phase === "failed" ? setupProblem(view.problem) : "";
    if (view.phase === "done") changed();
    void draw(accounts);
  });

  /** Executa uma mudança, avisa o resultado e redesenha. @param change Mudança. @param done Frase quando dá certo. */
  const run = async (change: () => Promise<CalendarAccounts | void>, done: string): Promise<void> => {
    try {
      const next = await change();
      if (say) say.textContent = done;
      await draw(next ?? undefined);
      if (done) changed();
    } catch (error) {
      if (say) say.textContent = loginProblem(String(error));
    }
  };

  box.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
    if (!button) return;
    // O editor da placa se monta de novo a cada clique em botão, o que apagaria o aviso.
    event.stopPropagation();
    const data = button.dataset;
    if (data.ghCalEnter) void run(() => connectCalendarAccount(data.ghCalEnter as CalendarProvider), "");
    else if (data.ghCalStep) void run(() => follower.start(data.ghCalStep as SetupStep), "");
    else if (button.matches("[data-gh-cal-cancel]") && setup && setupRunning(setup)) void run(() => follower.cancel(), "");
    else if (button.matches("[data-gh-cal-cancel]")) void run(() => connectCalendarAccount("").then(() => { accounts = undefined; }), "");
    else if (data.ghCalLeave) void run(() => forgetCalendarAccount(data.ghCalLeave ?? ""), "Conta desligada deste PC.");
    else if (data.ghCalSwitch) void run(() => setAccountCalendar(data.ghCalSwitch ?? "", button.getAttribute("aria-pressed") !== "true"), " ");
    else if (data.ghCalRemove) void run(() => removeGadgetsCalendar(data.ghCalRemove ?? "").then(() => undefined), "Calendário desligado.");
    else if (button.matches("[data-gh-cal-add]")) {
      const name = part<HTMLInputElement>("name");
      const url = part<HTMLInputElement>("url");
      void run(async () => {
        await addGadgetsCalendar(name?.value.trim() || "Agenda", url?.value ?? "");
        if (name) name.value = "";
        if (url) url.value = "";
      }, "Calendário ligado.");
    }
  });
  // Os campos não são opções do cartão.
  for (const kind of ["input", "change"]) box.addEventListener(kind, (event) => event.stopPropagation());
  void draw();
  void follower.resume();
}
