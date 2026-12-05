import approvedPreview from "../../../../previews/tokibi-notch/tokibi-notch-preview.html?raw";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { mountTopNotchFrame, parseTopNotchPresentation, type TopNotchPresentation } from "./top-notch-content";

/** Modo de abertura de uma superfície do Notch. */
export type NotchOpenMode = "click" | "hover";

/** Identificador de módulo disponível nas duas superfícies. */
export type NotchModuleId = "music" | "calendar" | "developer" | "skills" | "ritual" | "focus" | "routines";

/** Preferências persistidas para as duas superfícies do Notch. */
export interface NotchPreferences {
  topEnabled: boolean;
  topState: TopNotchPresentation;
  bottomEnabled: boolean;
  bottomMode: NotchOpenMode;
  initialModule: NotchModuleId;
}

type PreviewScene = "rest" | "top" | "bottom" | "both";

const NOTCH_MODULES = {
  music: "Música",
  calendar: "Calendário",
  developer: "Desenvolvedor",
  skills: "Skills",
  ritual: "Ritual Diário",
  focus: "Foco + Pomodoro",
  routines: "Rotinas",
} satisfies Record<NotchModuleId, string>;

export const DEFAULT_NOTCH_PREFERENCES: NotchPreferences = {
  topEnabled: true,
  topState: "auto",
  bottomEnabled: true,
  bottomMode: "click",
  initialModule: "music",
};

/**
 * Normaliza preferências incompletas ou antigas lidas do armazenamento local.
 * @param raw Valor bruto recebido do armazenamento.
 * @returns Preferências validadas com os padrões do Notch como reserva.
 */
export function parseNotchPreferences(raw: unknown): NotchPreferences {
  const value = raw && typeof raw === "object" && !Array.isArray(raw)
    ? raw as Record<string, unknown>
    : {};
  const initialModule = typeof value.initialModule === "string" && Object.hasOwn(NOTCH_MODULES, value.initialModule)
    ? value.initialModule as NotchModuleId
    : DEFAULT_NOTCH_PREFERENCES.initialModule;
  return {
    topEnabled: typeof value.topEnabled === "boolean" ? value.topEnabled : DEFAULT_NOTCH_PREFERENCES.topEnabled,
    topState: parseTopNotchPresentation(value.topState) ?? (value.topMode === "click" ? "compact" : "auto"),
    bottomEnabled: typeof value.bottomEnabled === "boolean" ? value.bottomEnabled : DEFAULT_NOTCH_PREFERENCES.bottomEnabled,
    bottomMode: value.bottomMode === "hover" ? "hover" : "click",
    initialModule,
  };
}

/**
 * Abre a prévia aprovada em um documento isolado e vincula os ajustes da aba Notch.
 * @param preferences Preferências do app atualizadas pelo formulário.
 * @param onSave Callback que persiste as preferências e anuncia a alteração.
 */
export function setupNotchSettings(
  preferences: NotchPreferences,
  onSave: (message: string) => void,
): void {
  const form = document.querySelector<HTMLFormElement>("#notch-preferences")!;
  const frame = document.querySelector<HTMLIFrameElement>("#notch-approved-preview")!;
  const topFrame = document.querySelector<HTMLIFrameElement>("#notch-top-preview")!;
  const stage = frame.closest<HTMLElement>(".notch-preview-stage")!;
  const segments = document.querySelector<HTMLElement>(".notch-segments")!;
  const sceneButtons = Array.from(segments.querySelectorAll<HTMLButtonElement>("[data-notch-scene]"));
  const topEnabled = form.querySelector<HTMLInputElement>("#notch-top-enabled")!;
  const topState = form.querySelector<HTMLSelectElement>("#notch-top-state")!;
  const bottomEnabled = form.querySelector<HTMLInputElement>("#notch-bottom-enabled")!;
  const bottomMode = form.querySelector<HTMLSelectElement>("#notch-bottom-mode")!;
  const moduleSelect = form.querySelector<HTMLSelectElement>("#notch-initial-module")!;
  const status = form.querySelector<HTMLOutputElement>("#notch-status")!;
  if (isTauri()) setupBrowserIntegration(document.querySelector<HTMLElement>("#notch-browser")!);
  let topOpen = preferences.topEnabled && preferences.topState === "open";
  let bottomOpen = false;
  let previewPresentation = preferences.topState;
  let runtimeUpdate = Promise.resolve();

  // Cada medida válida redimensiona a prévia sem remontar o recorte.
  const updateTopPreview = mountTopNotchFrame(topFrame, ({ width, height, state }) => {
    topFrame.style.width = `${width}px`;
    topFrame.style.height = `${height}px`;
    stage.style.setProperty("--notch-top-height", `${height}px`);
    topOpen = state === "open";
    renderControls();
  });

  // Preenche o seletor com os sete módulos permitidos pelas preferências.
  for (const [id, name] of Object.entries(NOTCH_MODULES)) {
    moduleSelect.add(new Option(name, id));
  }

  /** Atualiza os controles externos a partir das preferências e da cena atual. */
  function renderControls(): void {
    const scene = topOpen ? (bottomOpen ? "both" : "top") : (bottomOpen ? "bottom" : "rest");
    topState.disabled = !preferences.topEnabled;
    bottomMode.disabled = !preferences.bottomEnabled;
    // Marca a cena ativa e impede abrir uma superfície desabilitada.
    for (const button of sceneButtons) {
      const state = button.dataset.notchScene;
      button.disabled = ((state === "top" || state === "both") && !preferences.topEnabled) ||
        ((state === "bottom" || state === "both") && !preferences.bottomEnabled);
      button.setAttribute("aria-pressed", String(state === scene));
    }
    stage.dataset.scene = scene;
    if (!preferences.topEnabled) stage.style.removeProperty("--notch-top-height");
  }

  /**
   * Encaminha somente a visibilidade, a apresentação e o módulo aos dois documentos isolados.
   * @param presentation Estado do topo a aplicar, quando explicitamente escolhido.
   * @param openBottom Indica se o painel da barra deve abrir na bancada.
   * @param module Módulo a selecionar, se informado. As outras mudanças preservam a navegação interna.
   */
  function configurePreview(presentation?: TopNotchPresentation, openBottom?: boolean, module?: NotchModuleId): void {
    const previewModule = module === "developer" ? "dev" : module;
    topFrame.hidden = !preferences.topEnabled;
    if (presentation) {
      previewPresentation = presentation;
      topOpen = preferences.topEnabled && presentation === "open";
    }
    if (openBottom !== undefined) bottomOpen = preferences.bottomEnabled && openBottom;
    if (!preferences.topEnabled) topOpen = false;
    if (!preferences.bottomEnabled) bottomOpen = false;
    renderControls();
    updateTopPreview(
      {
        enabled: preferences.topEnabled,
        presentation: previewPresentation,
        module: preferences.initialModule === "developer" ? "dev" : preferences.initialModule,
      },
      { enabled: preferences.topEnabled, presentation, module: previewModule },
    );
    frame.contentWindow?.postMessage({
      type: "tokibi-notch-preview-config",
      topEnabled: false,
      topMode: "hover",
      bottomEnabled: preferences.bottomEnabled,
      bottomMode: preferences.bottomMode,
      scene: openBottom === undefined ? undefined : (bottomOpen ? "bottom" : "rest"),
      module: previewModule,
    }, "*");
  }

  /** Aplica os valores persistidos aos campos do formulário. */
  function syncForm(): void {
    topEnabled.checked = preferences.topEnabled;
    topState.value = preferences.topState;
    bottomEnabled.checked = preferences.bottomEnabled;
    bottomMode.value = preferences.bottomMode;
    moduleSelect.value = preferences.initialModule;
    renderControls();
  }

  /**
   * Aplica as opções da superfície superior ao Windows na ordem das escolhas do formulário.
   * @returns void; reporta falhas pelo campo de status da tela e não interrompe a edição.
   */
  function syncTopNotchRuntime(): void {
    if (!isTauri()) return;
    const settings = {
      enabled: preferences.topEnabled,
      presentation: preferences.topState,
      initialModule: preferences.initialModule,
    };
    const update = runtimeUpdate
      .then(() => invoke<void>("top_notch_set", settings))
      .catch(() => {
        if (runtimeUpdate === update) status.value = "Não foi possível atualizar o Top Notch do Windows.";
      });
    runtimeUpdate = update;
  }

  // O cenário inferior informa a visibilidade do widget pelo seu próprio canal.
  window.addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow || event.origin !== "null") return;
    const data = event.data;
    if (!data || data.type !== "tokibi-notch-preview-scene" ||
        typeof data.bottom !== "boolean") return;
    bottomOpen = preferences.bottomEnabled && data.bottom;
    renderControls();
  });

  // Os botões externos escolhem uma das quatro composições da bancada.
  segments.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("[data-notch-scene]");
    if (!button || button.disabled) return;
    const scene = button.dataset.notchScene as PreviewScene;
    configurePreview(scene === "top" || scene === "both" ? "open" : "auto", scene === "bottom" || scene === "both");
  });

  // Persiste somente os ajustes do formulário, mantendo a navegação interna como demonstração.
  form.addEventListener("change", (event) => {
    Object.assign(preferences, parseNotchPreferences({
      topEnabled: topEnabled.checked,
      topState: topState.value,
      bottomEnabled: bottomEnabled.checked,
      bottomMode: bottomMode.value,
      initialModule: moduleSelect.value,
    }));
    configurePreview(
      event.target === topState || event.target === topEnabled ? preferences.topState : undefined,
      event.target === bottomEnabled ? preferences.bottomEnabled : undefined,
      event.target === moduleSelect ? preferences.initialModule : undefined,
    );
    status.value = "Preferências atualizadas";
    onSave("Preferências do Notch salvas.");
    if (event.target === topState || event.target === topEnabled || event.target === moduleSelect) syncTopNotchRuntime();
  });

  // O formulário é restaurado somente após o navegador voltar aos valores padrão.
  form.addEventListener("reset", () => {
    queueMicrotask(() => {
      Object.assign(preferences, DEFAULT_NOTCH_PREFERENCES);
      syncForm();
      configurePreview(preferences.topState, false, preferences.initialModule);
      status.value = "Padrões restaurados";
      onSave("Padrões do Notch restaurados.");
      syncTopNotchRuntime();
    });
  });

  syncForm();
  configurePreview(preferences.topState, undefined, preferences.initialModule);
  syncTopNotchRuntime();
  // O cenário inferior recebe a sua seleção inicial ao terminar de carregar.
  frame.addEventListener("load", () => configurePreview(undefined, bottomOpen, preferences.initialModule));
  frame.srcdoc = approvedPreview
    .replace('<html lang="pt-BR">', '<html lang="pt-BR" data-presentation="embedded">')
    .replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`);
}

/** Instruções retornadas pelo Core. O caminho aponta para a extensão local ou seu manifesto. */
interface BrowserSetup {
  browser: string | null;
  page: string | null;
  mode: "chromium" | "firefox" | "manual";
  opened: boolean;
  loadPath: string;
}

/**
 * Organiza os passos de instalação, status e pareamento na tela Notch.
 * @param section Bloco de mídia que contém os controles exclusivos da janela principal.
 */
function setupBrowserIntegration(section: HTMLElement): void {
  const install = section.querySelector<HTMLButtonElement>("#notch-browser-install")!;
  const guide = section.querySelector<HTMLElement>("#notch-browser-guide")!;
  const installTitle = section.querySelector<HTMLElement>("#notch-browser-install-title")!;
  const installHelp = section.querySelector<HTMLElement>("#notch-browser-install-help")!;
  const guideClose = section.querySelector<HTMLButtonElement>("#notch-browser-guide-close")!;
  const loadPath = section.querySelector<HTMLInputElement>("#notch-browser-path")!;
  const copyPath = section.querySelector<HTMLButtonElement>("#notch-browser-path-copy")!;
  const pairingToggle = section.querySelector<HTMLButtonElement>("#notch-browser-pair-toggle")!;
  const pairing = section.querySelector<HTMLElement>("#notch-browser-pairing")!;
  const show = section.querySelector<HTMLButtonElement>("#notch-browser-pair")!;
  const rotate = section.querySelector<HTMLButtonElement>("#notch-browser-rotate")!;
  const label = section.querySelector<HTMLElement>("#notch-browser-code-field")!;
  const field = section.querySelector<HTMLInputElement>("#notch-browser-code")!;
  const output = section.querySelector<HTMLOutputElement>("#notch-browser-status")!;
  const connection = section.querySelector<HTMLElement>("#notch-browser-connection")!;
  const view = section.closest<HTMLElement>("#view-notch");
  let checking = false;
  section.hidden = false;

  /** Mostra a etapa real da conexão enquanto a aba Notch está visível. */
  async function refreshConnection(): Promise<void> {
    if (checking || view?.hidden || document.hidden) return;
    checking = true;
    const messages = {
      unavailable: "Canal da extensão indisponível. Veja se há outra instância do Tokibi aberta.",
      disabled: "Ative o Top Notch para receber o ícone.",
      unpaired: "Instale a extensão para mostrar ícones e capas no Top Notch.",
      disconnected: "Aguardando a extensão. Abra o navegador e confira o pareamento.",
      "waiting-audio": "Extensão conectada. Aguardando áudio de uma aba.",
      "waiting-favicon": "Aba com áudio recebida. Autorize a extensão a ler o favicon.",
      "waiting-selection": "Favicon recebido. Aguardando a seleção da mídia ativa.",
      ready: "Favicon da aba enviado ao Top Notch.",
    };
    try {
      const status = await invoke<keyof typeof messages>("top_notch_browser_status");
      connection.textContent = messages[status] ?? messages.unavailable;
    } catch {
      connection.textContent = messages.unavailable;
    } finally {
      checking = false;
    }
  }

  /** Abre somente a página escolhida pelo Core e apresenta os passos do navegador detectado. */
  async function openBrowserSetup(): Promise<void> {
    install.disabled = true;
    output.value = "";
    try {
      const setup = await invoke<BrowserSetup>("top_notch_browser_setup");
      installTitle.textContent = setup.browser ? `Instalação no ${setup.browser}` : "Instalação manual";
      if (setup.mode === "firefox") {
        installHelp.textContent = `${setup.opened ? "" : `Abra ${setup.page} no navegador. `}Em Este Firefox, escolha Carregar extensão temporária e selecione o manifesto abaixo. A instalação dura até fechar o navegador.`;
      } else if (setup.mode === "chromium") {
        installHelp.textContent = `${setup.opened ? "" : `Abra ${setup.page} no navegador. `}Ative o Modo do desenvolvedor, clique em Carregar sem compactação e selecione a pasta abaixo.`;
      } else {
        installHelp.textContent = "O navegador padrão não foi reconhecido. Abra o gerenciador de extensões do seu navegador e carregue a pasta abaixo, se houver suporte.";
      }
      loadPath.value = setup.loadPath;
      guide.hidden = false;
    } catch (error) {
      output.value = typeof error === "string" ? error : "Não foi possível preparar a instalação da extensão.";
    } finally {
      install.disabled = false;
    }
  }

  /** Copia a pasta ou o manifesto que o seletor nativo do navegador deve carregar. */
  async function copyInstallPath(): Promise<void> {
    try {
      await navigator.clipboard.writeText(loadPath.value);
      output.value = "Caminho copiado.";
    } catch {
      loadPath.focus();
      loadPath.select();
      output.value = "Caminho selecionado. Use Ctrl+C para copiar.";
    }
  }

  /**
   * Copia o código e só o exibe se a área de transferência não estiver disponível.
   * @param replace Indica se o usuário pediu para revogar o pareamento anterior.
   */
  async function requestCode(replace: boolean): Promise<void> {
    show.disabled = rotate.disabled = true;
    output.value = "";
    try {
      const code = await invoke<string>("top_notch_browser_pair", { rotate: replace });
      try {
        await navigator.clipboard.writeText(code);
        field.value = "";
        label.hidden = true;
        output.value = replace ? "Novo código copiado. Pareie novamente a extensão."
          : "Código copiado. Cole na extensão Tokibi Desktop · Mídia.";
      } catch {
        if (!pairing.hidden) {
          field.value = code;
          label.hidden = false;
          field.focus();
          field.select();
          output.value = "Código selecionado. Use Ctrl+C para copiar.";
        }
      }
    } catch (error) {
      output.value = typeof error === "string" ? error : "Não foi possível iniciar o pareamento.";
    } finally {
      show.disabled = rotate.disabled = false;
      void refreshConnection();
    }
  }

  install.addEventListener("click", () => void openBrowserSetup());
  guideClose.addEventListener("click", () => {
    guide.hidden = true;
    install.focus();
  });
  copyPath.addEventListener("click", () => void copyInstallPath());
  pairingToggle.addEventListener("click", () => {
    pairing.hidden = !pairing.hidden;
    pairingToggle.setAttribute("aria-expanded", String(!pairing.hidden));
    if (pairing.hidden) {
      field.value = "";
      label.hidden = true;
    }
  });
  show.addEventListener("click", () => void requestCode(false));
  rotate.addEventListener("click", () => void requestCode(true));
  window.setInterval(() => void refreshConnection(), 2_000);
  void refreshConnection();
}

