import { invoke } from "@tauri-apps/api/core";
import {
  chooseWeatherPlace, listenWeatherPlace, locateWeatherPlace, readWeatherPlace,
  type WeatherPlace, type WeatherPlaceCandidate,
} from "./services/weather";

/** Consultas limitadas do comando; o iframe nunca recebe acesso ao IPC. */
type WeatherQuery = { action: "search"; name: string } | { action: "forecast"; latitude: number; longitude: number };

/** Resposta normalizada pelo comando. Somente a previsão é enviada de volta ao painel. */
type WeatherReply = { kind: "cities"; data: WeatherPlaceCandidate[] } | { kind: "forecast"; data: object };

const REFRESH_INTERVAL = 15 * 60 * 1_000;

/**
 * Faz a ponte de clima para o único iframe isolado da janela do Top Notch.
 * @param frame Iframe cujo documento renderiza o Calendário.
 * @param enabled Consulta o estado atual da janela antes de aceitar comandos.
 */
export function setupTopNotchWeather(frame: HTMLIFrameElement, enabled: () => boolean): void {
  let city: WeatherPlace | null = null;
  let forecast: object | null = null;
  let updatedAt = 0;
  let lastAttemptAt = 0;
  let loading = false;
  /** A cidade pode ter mudado enquanto este painel estava fechado. */
  let stale = false;
  let choosing = false;
  let revision = 0;
  let cities: WeatherPlaceCandidate[] = [];
  let searchPending = false;

  /**
   * Envia somente o estado visual e os campos já normalizados pelo Core.
   * @param type Mensagem de previsão ou de resultados do seletor.
   * @param payload Dados destinados ao documento isolado.
   */
  function send(type: string, payload: object): void {
    frame.contentWindow?.postMessage({ type, ...payload }, "*");
  }

  /**
   * Solicita uma previsão ou reapresenta a leitura recente.
   * @param force Indica ação explícita de atualização, limitada para evitar chamadas repetidas.
   */
  async function update(force = false): Promise<void> {
    const status = "tokibi-weather-state";
    if ((!city || stale) && !choosing) {
      if (!city) send(status, { phase: "loading" });
      const found = await readWeatherPlace().catch(() => null);
      stale = false;
      if (found && found.key !== city?.key) {
        city = found;
        forecast = null;
        lastAttemptAt = 0;
        loading = false;
        revision++;
      }
    }
    if (!city) {
      send(status, { phase: choosing ? "loading" : "choose" });
      return;
    }
    if (loading) {
      send(status, { phase: "loading", city: city.name, forecast });
      return;
    }
    const now = Date.now();
    if ((!force && forecast && now - updatedAt < REFRESH_INTERVAL) || now - lastAttemptAt < 10_000) {
      send(status, { phase: forecast ? "ready" : "error", city: city.name, forecast });
      return;
    }
    const selected = city;
    const attempt = ++revision;
    loading = true;
    lastAttemptAt = now;
    send(status, { phase: "loading", city: selected.name, forecast });
    try {
      const reply = await invoke<WeatherReply>("top_notch_weather", { query: {
        action: "forecast", latitude: selected.latitude, longitude: selected.longitude,
      } satisfies WeatherQuery });
      if (attempt !== revision) return;
      if (reply.kind !== "forecast") throw new Error("weather_data_invalid");
      forecast = reply.data;
      updatedAt = Date.now();
      send(status, { phase: "ready", city: selected.name, forecast });
    } catch {
      if (attempt === revision) send(status, { phase: "error", city: selected.name, forecast });
    } finally {
      if (attempt === revision) loading = false;
    }
  }

  /**
   * Passa a mostrar outra cidade e invalida respostas da anterior.
   * @param next Cidade em vigor no app, ou `null` enquanto ele a procura.
   */
  function show(next: WeatherPlace | null): void {
    city = next;
    forecast = null;
    updatedAt = 0;
    lastAttemptAt = 0;
    loading = false;
    revision++;
    if (enabled()) void update();
  }

  /** Relê a cidade do app e só recomeça quando ela, a unidade ou o modelo mudou. */
  async function sync(): Promise<void> {
    if (!enabled()) {
      stale = true;
      return;
    }
    const next = await readWeatherPlace().catch(() => undefined);
    if (next === undefined || (next?.key === city?.key && (forecast || loading))) return;
    show(next);
  }

  /**
   * Executa uma troca de cidade, que vale para o app inteiro, e fecha o seletor.
   * @param change Escolha de uma cidade ou volta à localização pela internet.
   * @param failure Estado do seletor se a troca falhar.
   */
  async function change(change: () => Promise<WeatherPlace | null>, failure: "error" | "location-error"): Promise<void> {
    if (choosing || searchPending) return;
    choosing = true;
    send("tokibi-weather-cities", { phase: "loading" });
    try {
      const place = await change();
      choosing = false;
      cities = [];
      send("tokibi-weather-cities", { phase: "selected" });
      if (place) {
        show(place);
      } else {
        // A cidade chega pelo aviso do app, assim que a localização terminar.
        city = null;
        forecast = null;
        send("tokibi-weather-state", { phase: "loading" });
      }
    } catch {
      send("tokibi-weather-cities", { phase: failure });
    } finally {
      choosing = false;
    }
  }

  /**
   * Atualiza a lista de cidades sem aceitar coordenadas vindas do iframe.
   * @param name Termo da pesquisa, limitado antes de sair para o geocodificador.
   */
  async function search(name: string): Promise<void> {
    if (searchPending || choosing) return;
    searchPending = true;
    cities = [];
    send("tokibi-weather-cities", { phase: "loading" });
    try {
      const reply = await invoke<WeatherReply>("top_notch_weather", { query: { action: "search", name } satisfies WeatherQuery });
      if (reply.kind !== "cities") throw new Error("weather_data_invalid");
      cities = reply.data.slice(0, 8);
      send("tokibi-weather-cities", { phase: "results", cities: cities.map(({ name, region, country }) => ({ name, region, country })) });
    } catch {
      send("tokibi-weather-cities", { phase: "error" });
    } finally {
      searchPending = false;
    }
  }

  /**
   * Autoriza somente as ações conhecidas, da origem opaca e do iframe correto.
   * @param event Mensagem do documento incorporado.
   */
  function receive(event: MessageEvent): void {
    if (!enabled() || event.source !== frame.contentWindow || event.origin !== "null"
        || event.data?.type !== "tokibi-weather-request") return;
    const { action, name, index } = event.data;
    if (action === "open" || action === "refresh") void update(action === "refresh");
    if (action === "search" && typeof name === "string" && name.length >= 2 && name.length <= 64) void search(name);
    if (action === "locate") void change(locateWeatherPlace, "location-error");
    const picked = action === "select" && Number.isInteger(index) ? cities[index] : undefined;
    if (picked) void change(() => chooseWeatherPlace(picked), "error");
  }

  window.addEventListener("message", receive);
  // A cidade é uma só: uma troca no Painel, no celular ou em outro Notch chega por este aviso.
  void listenWeatherPlace(() => void sync()).catch(() => undefined);
}
