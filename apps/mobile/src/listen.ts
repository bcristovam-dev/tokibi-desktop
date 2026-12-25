import type { PanelListen } from "../../windows/frontend/src/state/panel-music.js";

/** Aviso do app Android sobre a escuta. */
interface ListenEvent {
  state: "playing" | "stopped" | "error";
  code?: string;
}

/** O que a escuta usa do Companion. */
interface ListenHost {
  /** Funções do app Android, ausentes em navegadores e em versões antigas do app. */
  bridge(): { startListen?(widgetId: string): void; stopListen?(): void } | undefined;
  /** Endereço do PC e chave de acesso atuais. */
  connection(): { base: string; token: string };
  /** Explica uma falha pelo código do PC. */
  fail(code: string): void;
  say(message: string): void;
  render(): void;
}

declare global {
  interface Window {
    __tokibiOnListen?: (event: ListenEvent) => void;
  }
}

/** Atraso inicial, que cobre as variações do Wi-Fi. */
const LEAD_SEC = 0.15;
/** Atraso máximo. Acima dele, um trecho é descartado para o som voltar a acompanhar o PC. */
const MAX_LEAD_SEC = 0.5;

/** Toca no celular o som que sai do PC. Um cartão ouve por vez. */
export class PcListener {
  private widgetId = "";
  private playing = false;
  private abort: AbortController | null = null;

  /** @param host Recursos do Companion usados pela escuta (entrada). */
  constructor(private readonly host: ListenHost) {
    window.__tokibiOnListen = (event) => this.receive(event);
  }

  /** Situação mostrada pelo cartão. */
  get state(): PanelListen | null {
    return this.widgetId ? { widgetId: this.widgetId, playing: this.playing } : null;
  }

  /** Começa a ouvir pelo cartão tocado, ou para se ele já estiver ouvindo. */
  toggle(widgetId: string): void {
    const same = this.widgetId === widgetId;
    if (this.widgetId) this.stop();
    if (same) return;
    const bridge = this.host.bridge();
    if (bridge && !bridge.startListen) {
      this.host.say("Atualize o app Tokibi neste celular para ouvir o PC.");
      return;
    }
    this.widgetId = widgetId;
    this.host.render();
    if (bridge?.startListen) bridge.startListen(widgetId);
    else void this.play(widgetId);
  }

  /** Para o som, por exemplo ao trocar de PC. */
  stop(): void {
    if (!this.widgetId) return;
    this.host.bridge()?.stopListen?.();
    this.abort?.abort();
    this.end();
  }

  private end(): void {
    this.widgetId = "";
    this.playing = false;
    this.abort = null;
    this.host.render();
  }

  private receive(event: ListenEvent): void {
    if (!this.widgetId) return;
    if (event.state === "playing") {
      this.playing = true;
      this.host.render();
      return;
    }
    this.end();
    if (event.state === "error") this.host.fail(event.code ?? "");
  }

  /** Recebe o som pela rede e agenda cada trecho no áudio do navegador. */
  private async play(widgetId: string): Promise<void> {
    const abort = new AbortController();
    this.abort = abort;
    // Criado dentro do toque: o navegador só libera o som depois de um gesto.
    const audio = new AudioContext();
    let code = "";
    try {
      void audio.resume();
      const { base, token } = this.host.connection();
      const reply = await fetch(`${base}/api/listen?widget=${encodeURIComponent(widgetId)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: abort.signal, cache: "no-store",
      });
      if (!reply.ok || !reply.body) {
        const failure = await reply.json().catch(() => ({})) as { error?: unknown };
        code = typeof failure.error === "string" ? failure.error : "listen_failed";
        return;
      }
      const kind = reply.headers.get("Content-Type") ?? "";
      const rate = Number(/rate=(\d+)/.exec(kind)?.[1]) || 48_000;
      const channels = Number(/channels=(\d)/.exec(kind)?.[1]) || 2;
      const frame = channels * 2;
      const reader = reply.body.getReader();
      let rest = new Uint8Array(0);
      let next = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const data = new Uint8Array(rest.length + value.length);
        data.set(rest);
        data.set(value, rest.length);
        const frames = Math.floor(data.length / frame);
        rest = data.slice(frames * frame);
        if (!frames) continue;
        if (!this.playing) {
          this.playing = true;
          this.host.render();
        }
        const now = audio.currentTime;
        if (next - now > MAX_LEAD_SEC) continue;
        if (next < now) next = now + LEAD_SEC;
        const samples = new DataView(data.buffer);
        const buffer = audio.createBuffer(channels, frames, rate);
        for (let channel = 0; channel < channels; channel += 1) {
          const out = buffer.getChannelData(channel);
          for (let at = 0; at < frames; at += 1) out[at] = samples.getInt16(at * frame + channel * 2, true) / 32_768;
        }
        const source = audio.createBufferSource();
        source.buffer = buffer;
        source.connect(audio.destination);
        source.start(next);
        next += buffer.duration;
      }
      code = "listen_ended";
    } catch {
      code = "listen_failed";
    } finally {
      void audio.close();
      // Um pedido encerrado pela pessoa já limpou o estado, e outro pode ter começado.
      if (!abort.signal.aborted) {
        this.end();
        if (code) this.host.fail(code);
      }
    }
  }
}
