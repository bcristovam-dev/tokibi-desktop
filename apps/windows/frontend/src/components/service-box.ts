import { followSetup, setupRunning, type SetupView } from "../services/widget-setup";

/**
 * Cria um elemento com classe e texto.
 * @param tag Nome da tag.
 * @param className Classe CSS.
 * @param text Texto simples (nunca HTML).
 */
export function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Cria um botão. @param text Texto. @param className Classe CSS. @param run Ação do clique. */
export function action(text: string, className: string, run: () => void): HTMLButtonElement {
  const button = make("button", className, text);
  button.type = "button";
  button.addEventListener("click", run);
  return button;
}

/** Textos de um serviço que se liga com um botão. */
interface ServiceTexts {
  start: string;
  hint: string;
  installing: string;
  done: string;
  /** O que mostrar enquanto a pessoa termina fora do Tokibi. @param view Situação. */
  waiting(view: SetupView): HTMLElement[];
}

/** Lista numerada de passos. @param steps Textos fixos. */
export function stepList(steps: readonly string[]): HTMLElement {
  const list = make("ol");
  for (const step of steps) list.append(make("li", undefined, step));
  return list;
}

const SERVICES: Readonly<Record<"github" | "claude", ServiceTexts>> = {
  github: {
    start: "Ligar o meu GitHub",
    hint: "Abre a página do GitHub para você autorizar. Se faltar o programa oficial deles, o Tokibi instala.",
    installing: "Instalando o programa oficial do GitHub. O Windows pode pedir a sua permissão.",
    done: "GitHub ligado.",
    waiting: ({ code }) => [
      make("strong", "wo-code", code),
      stepList(["Cole o código na página que abriu (Ctrl + V). Ele já está copiado.", "Clique para autorizar.", "Pronto. O widget aparece sozinho."]),
    ],
  },
  claude: {
    start: "Mostrar os meus limites",
    hint: "Abre o Claude Code na tela de uso. Se ele não estiver neste PC, o Tokibi instala.",
    installing: "Instalando o Claude Code. Leva um ou dois minutos.",
    done: "Limites atualizados. Pode fechar a janela do Claude Code.",
    waiting: () => [
      make("strong", undefined, "O Claude Code abriu em outra janela"),
      stepList(["Se ele pedir, entre na sua conta e confie na pasta.", "Espere a tela de uso aparecer. Os números vêm para cá sozinhos.", "Se ela não aparecer, digite /usage ali e aperte Enter."]),
    ],
  },
};

/** Explica por que o serviço não foi ligado. @param code Código do Core. */
function serviceProblem(code: string): string {
  if (code === "install_failed") return "A instalação não terminou. Confira a internet, aceite o pedido do Windows e tente de novo.";
  if (code === "setup_timeout") return "O tempo acabou. Clique de novo para continuar.";
  if (code === "github_login_failed") return "O GitHub não confirmou a entrada. Tente de novo.";
  if (code === "claude_open_failed") return "O Claude Code não abriu. Tente de novo.";
  return "Não foi possível terminar. Tente de novo.";
}

/** Botão que liga um serviço e acompanha o que falta. É o mesmo no Painel e nos widgets do computador. @param step Serviço. */
export function serviceBox(step: "github" | "claude"): HTMLElement {
  const texts = SERVICES[step];
  const box = make("div", "wo-fix");
  const say = make("small", "wo-say");
  say.setAttribute("role", "status");
  const start = action(texts.start, "gh-btn is-mint wo-wide", () => {
    start.disabled = true;
    void follower.start(step).catch(() => { say.textContent = serviceProblem(""); }).finally(() => { start.disabled = false; });
  });
  const body = make("div", "wo-fix");
  /** Mostra a situação. @param view Situação do Core. */
  const show = (view: SetupView): void => {
    const running = setupRunning(view);
    const open = view.phase === "code" || view.phase === "waiting";
    const cancel = action("Cancelar", "gh-btn is-sm", () => void follower.cancel().catch(() => undefined));
    if (running) cancel.dataset.setupBusy = "";
    say.textContent = view.phase === "done" ? texts.done : view.phase === "failed" ? serviceProblem(view.problem) : view.phase === "installing" ? texts.installing : running && !open ? "Só um instante…" : running ? "" : texts.hint;
    body.replaceChildren(...(running ? [...(open ? texts.waiting(view) : []), say, cancel] : view.phase === "done" ? [say] : [start, say]));
  };
  const follower = followSetup(box, [step], show);
  box.append(body);
  show({ step: "", phase: "", code: "", problem: "", name: "" });
  void follower.resume();
  return box;
}
