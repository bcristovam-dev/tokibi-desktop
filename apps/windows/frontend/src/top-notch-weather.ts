import { invoke } from "@tauri-apps/api/core";

/** Cidade normalizada pelo Core, em graus decimais. */
interface City {
  name: string;
  region: string;
  country: string;
  latitude: number;
  longitude: number;
}

/** Operações do provedor que a página host pode encaminhar ao Core. */
type WeatherQuery = { action: "search"; name: string } | { action: "locate" }
  | { action: "forecast"; latitude: number; longitude: number };

/** Resposta normalizada pelo comando. Somente a previsão é enviada de volta ao painel. */
type WeatherReply = { kind: "cities"; data: City[] } | { kind: "location"; data: City }
  | { kind: "forecast"; data: object };

const LOCATION_KEY = "tokibi-top-notch-weather-city";
const REFRESH_INTERVAL = 15 * 60 * 1_000;

/** Recupera somente uma cidade válida escolhida em um dos painéis do Notch. */
function loadCity(): City | null {
  try {
    const value = JSON.parse(localStorage.getItem(LOCATION_KEY) ?? "null") as Partial<City> | null;
    if (value && typeof value.name === "string" && value.name.length > 0 && value.name.length <= 160
        && typeof value.latitude === "number" && Math.abs(value.latitude) <= 90
        && typeof value.longitude === "number" && Math.abs(value.longitude) <= 180) {
      return { name: value.name, region: "", country: "", latitude: value.latitude, longitude: value.longitude };
    }
  } catch {
    // A cidade pode ser escolhida novamente se o armazenamento local estiver indisponível.
  }
  return null;
}

/**
 * Faz a ponte de clima para o único iframe isolado da janela do Top Notch.
 * @param frame Iframe cujo documento renderiza o Calendário.
 * @param enabled Consulta o estado atual da janela antes de aceitar comandos.
 */
export function setupTopNotchWeather(frame: HTMLIFrameElement, enabled: () => boolean): void {
  let city = loadCity();
  let forecast: object | null = null;
  let updatedAt = 0;
  let lastAttemptAt = 0;
  let loading = false;
  let choosing = false;
  let revision = 0;
  let cities: City[] = [];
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
   * Guarda a cidade escolhida e invalida respostas da cidade anterior.
   * @param selected Cidade retornada pelo Core ou escolhida entre seus resultados.
   */
  function choose(selected: City): void {
    city = selected;
    cities = [];
    forecast = null;
    lastAttemptAt = 0;
    loading = false;
    revision++;
    try {
      localStorage.setItem(LOCATION_KEY, JSON.stringify({
        name: selected.name, latitude: selected.latitude, longitude: selected.longitude,
      }));
    } catch {
      // Mesmo sem persistência a cidade fica ativa nesta sessão.
    }
    send("tokibi-weather-cities", { phase: "selected" });
    void update();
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

  /** Detecta cidade por IP apenas depois da ação explícita do usuário. */
  async function locate(): Promise<void> {
    if (choosing || searchPending) return;
    choosing = true;
    cities = [];
    send("tokibi-weather-cities", { phase: "loading" });
    try {
      const reply = await invoke<WeatherReply>("top_notch_weather", { query: { action: "locate" } satisfies WeatherQuery });
      if (reply.kind !== "location") throw new Error("weather_location_unavailable");
      choose(reply.data);
    } catch {
      send("tokibi-weather-cities", { phase: "location-error" });
    } finally {
      choosing = false;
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
    if (action === "locate") void locate();
    if (action === "select" && Number.isInteger(index) && cities[index]) choose(cities[index]);
  }

  window.addEventListener("message", receive);
  // event identifica a chave compartilhada e invalida consultas em curso quando a outra janela troca de cidade.
  window.addEventListener("storage", (event) => {
    if (event.key !== LOCATION_KEY) return;
    city = loadCity();
    forecast = null;
    updatedAt = 0;
    lastAttemptAt = 0;
    loading = false;
    revision++;
    if (enabled()) void update();
  });
}
