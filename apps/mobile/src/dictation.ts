import type { PanelVoice } from "../../windows/frontend/src/state/panel-input.js";

/** Aviso do reconhecimento de voz do Android. */
interface DictationEvent {
  state: "listening" | "partial" | "final" | "error";
  text?: string;
  code?: string;
}

/** O que o ditado usa do Companion. */
interface DictationHost {
  /** Funções do app Android, ausentes em navegadores e em versões antigas do app. */
  bridge(): { startDictation?(language: string, offline: boolean): void; stopDictation?(): void } | undefined;
  /** Envia o texto ao PC pelo cartão `widgetId`. */
  send(widgetId: string, text: string): void;
  say(message: string): void;
  render(): void;
}

declare global {
  interface Window {
    __tokibiOnDictation?: (event: DictationEvent) => void;
  }
}

const ERRORS: Readonly<Record<string, string>> = {
  denied: "Permita o microfone para o Tokibi nas configurações do Android.",
  unavailable: "Este aparelho não tem um serviço de reconhecimento de voz.",
  offline_unavailable: "Este aparelho não reconhece voz sem internet. Desligue essa opção no cartão.",
  language: "O serviço de voz não tem esse idioma.",
  network: "O serviço de voz ficou sem internet.",
  no_match: "Nenhuma fala reconhecida.",
  busy: "O serviço de voz está ocupado. Tente de novo.",
};

/** Controla o ditado do celular: um cartão ouve por vez. */
export class Dictation {
  private widgetId = "";
  private text = "";

  /** @param host Recursos do Companion usados pelo ditado (entrada). */
  constructor(private readonly host: DictationHost) {
    window.__tokibiOnDictation = (event) => this.receive(event);
  }

  /** Situação mostrada pelos cartões. */
  get voice(): PanelVoice {
    return { mode: this.host.bridge()?.startDictation ? "app" : "keyboard", widgetId: this.widgetId, text: this.text };
  }

  /** Começa a ouvir, ou encerra a fala se o cartão já estiver ouvindo.
   * @param widgetId Cartão tocado (entrada).
   * @param options Idioma e reconhecimento sem internet escolhidos no cartão (entrada).
   */
  toggle(widgetId: string, options: Record<string, string> | undefined): void {
    const bridge = this.host.bridge();
    if (this.widgetId) {
      bridge?.stopDictation?.();
      return;
    }
    if (bridge && !bridge.startDictation) {
      this.host.say("Atualize o app Tokibi neste celular para ditar.");
      return;
    }
    if (bridge?.startDictation) {
      this.widgetId = widgetId;
      this.text = "";
      bridge.startDictation(options?.language?.trim() ?? "", options?.offline === "true");
      this.host.render();
      return;
    }
    // Fora do app Android, o teclado do aparelho é quem reconhece a voz.
    const text = window.prompt("Toque no microfone do teclado e fale:")?.trim();
    if (text) this.host.send(widgetId, text);
  }

  private receive(event: DictationEvent): void {
    if (!this.widgetId) return;
    if (event.state === "listening" || event.state === "partial") {
      this.text = event.text ?? "";
    } else {
      const { widgetId } = this;
      this.widgetId = "";
      this.text = "";
      const text = event.text?.trim();
      if (event.state === "final" && text) this.host.send(widgetId, text);
      else if (event.code !== "cancelled") this.host.say(ERRORS[event.code ?? "no_match"] ?? "O reconhecimento de voz falhou. Tente de novo.");
    }
    this.host.render();
  }
}
