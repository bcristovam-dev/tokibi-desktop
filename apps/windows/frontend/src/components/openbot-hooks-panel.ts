import { invoke, isTauri } from "@tauri-apps/api/core";

/** Um agente do OpenBot na lista (o backend manda só o que é seguro mostrar). */
interface HooksAgent {
  id: string;
  name: string;
  installed: boolean;
  foreignHooks: number;
  problem: string;
}

/** Estado dos hooks nas pastas dos agentes do OpenBot. */
interface HooksStatus {
  rootMasked: string;
  rootIsCustom: boolean;
  rootExists: boolean;
  agents: HooksAgent[];
  changed: number;
  failed: number;
}

/** Prévia agregada (nada foi gravado ainda). */
interface HooksPreview {
  agentsTotal: number;
  agentsToChange: number;
  agentsAlreadyOk: number;
  agentsBlocked: number;
  willCreateFiles: number;
  eventsToAdd: string[];
  preservedThirdPartyCount: number;
  examplePathMasked: string;
  beforeExcerpt: string;
  afterExcerpt: string;
  note: string;
}

/** CLI de agente que recebe os hooks na pasta do agente do OpenBot. */
type Cli = "claude" | "codex";

/** O que muda de um CLI para o outro: comandos do backend e textos. O fluxo (prévia, instalar, desfazer) é o mesmo. */
interface CliConfig {
  label: string;
  /** Comandos Tauri (Claude mantém os nomes que já existiam). */
  commands: { status: string; preview: string; install: string; uninstall: string };
  /** Texto de abertura (plano e curto). */
  intro: string;
  /** Avisos fixos mostrados sempre (o que o Tokibi grava e o que sobra para o usuário fazer). */
  notes: string[];
}

const CLIS: Record<Cli, CliConfig> = {
  claude: {
    label: "Claude Code",
    commands: {
      status: "get_openbot_hooks_status",
      preview: "preview_openbot_hooks_install",
      install: "install_openbot_hooks",
      uninstall: "uninstall_openbot_hooks",
    },
    intro:
      "Faz o agente avisar o Tokibi na hora quando começa, trabalha e termina. Cria ou atualiza só o arquivo local .claude/settings.local.json de cada agente, com backup (.tokibi-bak) e sem apagar nada seu. Não instala o pedido de permissão. Agentes novos precisam de nova instalação. Para agentes do Codex, use a aba Codex.",
    notes: [],
  },
  codex: {
    label: "Codex",
    commands: {
      status: "get_openbot_codex_hooks_status",
      preview: "preview_openbot_codex_hooks_install",
      install: "install_openbot_codex_hooks",
      uninstall: "uninstall_openbot_codex_hooks",
    },
    intro:
      "Faz o agente do Codex avisar o Tokibi quando a sessão abre, quando ele trabalha, quando o turno termina e quando a sessão fecha. Fim de turno não tira o agente do ar: só o fim da sessão tira.",
    notes: [
      "O Tokibi grava somente o arquivo .codex/hooks.json dentro da pasta de cada agente, com backup (.tokibi-bak). Hooks de outros programas ficam como estão.",
      "Nada é gravado sem você ver a prévia e clicar em Instalar. Desfazer remove só o que é do Tokibi.",
      "O Tokibi NÃO altera o config.toml do Codex nem a confiança dele. Para o hook valer, faça você mesmo no Codex: marque a pasta do agente como projeto confiável e aprove o hook com o comando /hooks. Sem isso o Codex deve ignorar o arquivo (pelo código público do Codex; ainda não observado aqui). Instalar de novo ou desfazer muda o arquivo e pede nova aprovação em /hooks.",
    ],
  },
};

/** Códigos curtos do backend em português simples. */
const PROBLEM_TEXT: Record<string, string> = {
  ai_hook_config_invalid_json: "arquivo com JSON inválido (não mexi)",
  ai_hook_file_too_large: "arquivo grande demais (não mexi)",
  ai_hook_read_failed: "não consegui ler o arquivo",
  openbot_hooks_target_unsafe: "pasta com atalho (recusada por segurança)",
  openbot_hooks_root_invalid: "pasta inválida (use o caminho completo de uma pasta que existe)",
  openbot_hooks_root_unavailable: "não achei a pasta do usuário",
  openbot_hooks_root_write_failed: "não consegui guardar a escolha",
};

function problemText(code: string): string {
  return PROBLEM_TEXT[code] ?? code;
}

/** Cria um elemento com texto puro (nunca HTML: nomes de agente vêm de fora). */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

/**
 * Faixa "Hooks nos agentes do OpenBot" da aba ESP32 Deck. Tudo é opt-in: ver o que muda (prévia), instalar,
 * desfazer e escolher outra pasta de agentes (para outros usuários/instalações). Há uma aba por CLI (Claude Code e
 * Codex); cada uma tem o próprio estado e a própria prévia. A gravação, a validação e o backup acontecem no Rust;
 * aqui só há botões e texto.
 * @param host Elemento onde a faixa entra.
 * @param announce Anuncia mudanças para a região viva do app.
 * @returns `refresh` relê o estado (chamado quando a aba abre).
 */
export function mountOpenbotHooksPanel(host: HTMLElement, announce: (message: string) => void): { refresh: () => void } {
  const root = el("div", "", "banner");
  root.id = "openbot-hooks-bar";
  root.hidden = !isTauri();
  host.append(root);

  let cli: Cli = "claude";
  const statusOf: Record<Cli, HooksStatus | null> = { claude: null, codex: null };
  const previewOf: Record<Cli, HooksPreview | null> = { claude: null, codex: null };
  let busy = false;
  let showPath = false;
  let message = "";

  function button(label: string, onClick: () => void, disabled = false): HTMLButtonElement {
    const b = el("button", label, "btn");
    b.type = "button";
    b.disabled = disabled || busy;
    b.addEventListener("click", onClick);
    return b;
  }

  /** Executa um comando do backend com o painel travado e repinta no fim. */
  async function run<T>(command: string, args: Record<string, unknown> | undefined, onOk: (value: T) => void): Promise<void> {
    busy = true;
    paint();
    try {
      onOk(await invoke<T>(command, args));
    } catch (error) {
      message = `Não deu certo: ${problemText(String(error))}`;
      announce(message);
    } finally {
      busy = false;
      paint();
    }
  }

  /** Relê o estado do CLI da aba aberta. */
  function load(): void {
    const which = cli;
    void run<HooksStatus>(CLIS[which].commands.status, undefined, (s) => {
      statusOf[which] = s;
    });
  }

  function showPreview(): void {
    const which = cli;
    void run<HooksPreview>(CLIS[which].commands.preview, undefined, (p) => {
      previewOf[which] = p;
      message = "";
    });
  }

  function install(): void {
    const which = cli;
    void run<HooksStatus>(CLIS[which].commands.install, undefined, (s) => {
      statusOf[which] = s;
      previewOf[which] = null;
      message = s.failed > 0 ? `Instalado em ${s.changed}; ${s.failed} ficou de fora (veja a lista).` : `Instalado em ${s.changed} agente(s).`;
      announce(message);
    });
  }

  function uninstall(): void {
    const which = cli;
    void run<HooksStatus>(CLIS[which].commands.uninstall, undefined, (s) => {
      statusOf[which] = s;
      previewOf[which] = null;
      message = s.failed > 0 ? `Removido de ${s.changed}; ${s.failed} ficou de fora (veja a lista).` : `Removido de ${s.changed} agente(s).`;
      announce(message);
    });
  }

  function saveRoot(path: string | null): void {
    // A pasta dos agentes vale para os dois CLIs; o comando devolve o estado do Claude e o do Codex é relido depois.
    void run<HooksStatus>("set_openbot_agents_root", { path }, (s) => {
      statusOf.claude = s;
      statusOf.codex = null;
      previewOf.claude = null;
      previewOf.codex = null;
      showPath = false;
      message = path ? "Pasta dos agentes guardada." : "Voltei para a pasta padrão.";
      announce(message);
    }).then(() => {
      if (cli === "codex") load();
    });
  }

  function switchTo(next: Cli): void {
    if (next === cli || busy) return;
    cli = next;
    message = "";
    showPath = false;
    paint();
    if (!statusOf[next]) load();
  }

  /** Abas "Claude Code" / "Codex". */
  function tabs(): HTMLElement {
    const row = el("div", "", "obh-actions");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "CLI do agente");
    for (const key of ["claude", "codex"] as const) {
      const b = button(CLIS[key].label, () => switchTo(key));
      b.setAttribute("aria-pressed", String(cli === key));
      row.append(b);
    }
    return row;
  }

  function paint(): void {
    root.replaceChildren();
    const box = el("div", "", "obh");
    root.append(box);
    const cfg = CLIS[cli];
    const status = statusOf[cli];
    const preview = previewOf[cli];
    box.append(el("b", "Hooks do Tokibi nos agentes do OpenBot (opcional). "), el("span", cfg.intro));
    box.append(tabs());
    if (cfg.notes.length > 0) {
      const list = el("ul", "", "obh-list");
      for (const n of cfg.notes) list.append(el("li", n));
      box.append(list);
    }
    if (!status) {
      box.append(el("p", busy ? "Lendo as pastas dos agentes…" : "Não consegui ler o estado.", "obh-line"));
      if (message) box.append(el("p", message, "obh-line"));
      if (!busy) {
        // Sem leitura (ex.: a pasta escolhida deixou de existir) o usuário ainda precisa conseguir trocar a pasta.
        const retry = el("div", "", "obh-actions");
        retry.append(
          button("Tentar de novo", load),
          button(showPath ? "Fechar" : "Outra pasta de agentes…", () => {
            showPath = !showPath;
            paint();
          }),
        );
        box.append(retry);
        if (showPath) box.append(pathRow(true));
      }
      return;
    }
    const total = status.agents.length;
    const done = status.agents.filter((a) => a.installed).length;
    box.append(
      el(
        "p",
        status.rootExists
          ? `Pasta: ${status.rootMasked}${status.rootIsCustom ? " (escolhida por você)" : " (padrão)"} · ${done} de ${total} agentes com hooks.`
          : `Pasta não encontrada: ${status.rootMasked}. Escolha onde ficam os agentes do OpenBot neste PC.`,
        "obh-line",
      ),
    );
    if (total > 0) {
      const list = el("ul", "", "obh-list");
      for (const a of status.agents) {
        const state = a.problem ? problemText(a.problem) : a.installed ? "instalado" : "não instalado";
        const others = a.foreignHooks > 0 ? ` (${a.foreignHooks} hook(s) de outros programas preservados)` : "";
        list.append(el("li", `${a.name}: ${state}${others}`));
      }
      box.append(list);
    }
    if (preview) {
      const p = preview;
      box.append(
        el(
          "p",
          `Prévia: ${p.agentsToChange} agente(s) vão mudar (${p.willCreateFiles} arquivo(s) novo(s)), ${p.agentsAlreadyOk} já estão certos, ${p.agentsBlocked} serão pulados. Eventos: ${p.eventsToAdd.join(", ") || "nenhum"}. Hooks de outros programas preservados: ${p.preservedThirdPartyCount}. ${p.note}`,
          "obh-line",
        ),
      );
      if (p.afterExcerpt) {
        box.append(
          el(
            "pre",
            `Exemplo (${p.examplePathMasked})\n--- antes ---\n${p.beforeExcerpt || "(arquivo novo)"}\n--- depois ---\n${p.afterExcerpt}`,
            "obh-pre",
          ),
        );
      }
    }
    if (message) box.append(el("p", message, "obh-line"));

    const actions = el("div", "", "obh-actions");
    if (preview) {
      actions.append(
        button(`Instalar em ${preview.agentsToChange} agente(s)`, install, preview.agentsToChange === 0),
        button("Cancelar", () => {
          previewOf[cli] = null;
          paint();
        }),
      );
    } else {
      actions.append(button("Ver o que muda", showPreview, total === 0));
    }
    actions.append(
      button("Desfazer (remover do Tokibi)", uninstall, done === 0),
      button("Atualizar", load),
      button(showPath ? "Fechar" : "Outra pasta de agentes…", () => {
        showPath = !showPath;
        paint();
      }),
    );
    box.append(actions);

    if (showPath) box.append(pathRow(status.rootIsCustom));
  }

  /** Linha para escolher a pasta dos agentes (ou voltar à padrão). */
  function pathRow(canReset: boolean): HTMLElement {
    const row = el("div", "", "obh-actions");
    const input = el("input");
    input.type = "text";
    input.placeholder = "Ex.: D:\\OpenBot\\Agents (caminho completo)";
    input.setAttribute("aria-label", "Pasta onde ficam os agentes do OpenBot");
    input.maxLength = 400;
    row.append(
      input,
      button("Usar esta pasta", () => saveRoot(input.value.trim() || null)),
      button("Voltar à padrão", () => saveRoot(null), !canReset),
    );
    return row;
  }

  paint();
  if (isTauri()) load();
  return {
    refresh(): void {
      if (isTauri() && !busy) load();
    },
  };
}
