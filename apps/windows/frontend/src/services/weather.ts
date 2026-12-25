import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  WeatherCityCandidate,
  WeatherPreferencesUpdate,
  WeatherSnapshot,
} from "../state/weather.js";

/** Consulta o estado em cache da previsão do tempo e dispara atualização se estiver expirado.
 * @returns Retrato atual de clima fornecido pelo backend Rust.
 */
export function getWeatherState(): Promise<WeatherSnapshot> {
  return invoke<WeatherSnapshot>("get_weather_state");
}

/** Solicita ao backend uma atualização imediata da previsão na localização ativa.
 * @returns Retrato atual enquanto o resultado atualizado é entregue via `tokibi-weather-state`.
 */
export function refreshWeather(): Promise<WeatherSnapshot> {
  return invoke<WeatherSnapshot>("refresh_weather");
}

/** Pesquisa cidades no geocoding do Open-Meteo exclusivamente através do backend Rust.
 * @param query Nome ou trecho da cidade (`2..64` caracteres).
 * @returns Lista limitada a até 5 cidades válidas com coordenadas.
 */
export function searchWeatherCities(query: string): Promise<WeatherCityCandidate[]> {
  return invoke<WeatherCityCandidate[]>("search_weather_cities", { query });
}

/** Define o modo de localização (`auto` ou `manual`) e atualiza imediatamente o clima exibido.
 * @param mode Modo fechado selecionado pelo usuário.
 * @param city Candidato validado obrigatório quando `mode === "manual"`.
 * @returns Retrato inicializado em carregamento para a nova localização.
 */
export function setWeatherLocation(
  mode: "auto" | "manual",
  city?: WeatherCityCandidate,
): Promise<WeatherSnapshot> {
  return invoke<WeatherSnapshot>("set_weather_location", {
    mode,
    city: mode === "manual" ? (city ?? null) : null,
  });
}

/** Atualiza modo (`auto`/`manual`), cidade/coordenadas exatas, unidade térmica e modelo numérico do Open-Meteo.
 * @param preferences Preferências completas validadas enviadas ao `WeatherRuntimeManager` (entrada).
 * @returns Snapshot imediato enquanto a nova leitura Open-Meteo é emitida em `tokibi-weather-state`.
 */
export function setWeatherPreferences(preferences: WeatherPreferencesUpdate): Promise<WeatherSnapshot> {
  return invoke<WeatherSnapshot>("set_weather_preferences", {
    preferences: {
      ...preferences,
      refreshNow: preferences.refreshNow ?? true,
    },
  });
}

/** Registra o listener de atualizações em tempo real da previsão do tempo emitidas pelo backend.
 * @param handler Função invocada com cada `WeatherSnapshot` validado pelo Rust.
 * @returns Função para cancelar a inscrição do evento ao desmontar.
 */
export function listenWeatherState(handler: (snapshot: WeatherSnapshot) => void): Promise<UnlistenFn> {
  return listen<WeatherSnapshot>("tokibi-weather-state", ({ payload }) => handler(payload));
}

/** Cidade em vigor no app inteiro, lida pelo Notch, pela barra e pela Área de Trabalho. */
export interface WeatherPlace {
  name: string;
  latitude: number;
  longitude: number;
  /** `true` quando a pessoa escolheu a cidade; `false` quando ela veio da internet. */
  manual: boolean;
  /** Muda junto com a cidade, a unidade ou o modelo de previsão. */
  key: string;
}

/** Cidade encontrada na pesquisa do Notch. */
export interface WeatherPlaceCandidate {
  name: string;
  region: string;
  country: string;
  country_code: string;
  latitude: number;
  longitude: number;
}

/** Chave em que o Notch guardava a própria cidade, antes de o app ter uma só. */
const LEGACY_CITY_KEY = "tokibi-top-notch-weather-city";

/** Envia uma ação de cidade e devolve a cidade em vigor, ou `null` enquanto o app ainda a procura.
 * @param query Leitura, escolha de uma cidade ou volta à localização pela internet (entrada).
 */
async function weatherPlaceQuery(
  query: { action: "current" | "locate" } | ({ action: "choose" } & Omit<WeatherPlaceCandidate, "country">),
): Promise<WeatherPlace | null> {
  const reply = await invoke<{ kind: string; data: WeatherPlace | null }>("top_notch_weather", { query });
  if (reply.kind !== "current") throw new Error("weather_data_invalid");
  return reply.data;
}

/** Lê a cidade em vigor. A cidade que o Notch guardava em separado é levada uma vez para a configuração do app. */
export async function readWeatherPlace(): Promise<WeatherPlace | null> {
  let place = await weatherPlaceQuery({ action: "current" });
  let legacy: Partial<WeatherPlace> | null = null;
  try {
    legacy = JSON.parse(localStorage.getItem(LEGACY_CITY_KEY) ?? "null") as Partial<WeatherPlace> | null;
  } catch {
    // Sem armazenamento local, vale só a cidade do app.
  }
  if (!legacy) return place;
  // Uma cidade escolhida no Painel tem preferência sobre a antiga do Notch.
  if (!place?.manual && typeof legacy.name === "string" && typeof legacy.latitude === "number" && typeof legacy.longitude === "number") {
    place = await chooseWeatherPlace({ name: legacy.name, region: "", country_code: "", latitude: legacy.latitude, longitude: legacy.longitude })
      .catch(() => place);
  }
  try {
    localStorage.removeItem(LEGACY_CITY_KEY);
  } catch {
    // A chave antiga é ignorada na próxima leitura, quando já houver uma cidade escolhida.
  }
  return place;
}

/** Troca a cidade do app inteiro.
 * @param city Cidade encontrada na pesquisa (entrada).
 */
export function chooseWeatherPlace(city: Omit<WeatherPlaceCandidate, "country">): Promise<WeatherPlace | null> {
  const { name, region, country_code, latitude, longitude } = city;
  return weatherPlaceQuery({ action: "choose", name, region, country_code, latitude, longitude });
}

/** Volta a localizar a cidade pela internet. Uma falha mantém a cidade que já valia. */
export function locateWeatherPlace(): Promise<WeatherPlace | null> {
  return weatherPlaceQuery({ action: "locate" });
}

/** Avisa quando a cidade, a unidade ou a previsão muda em qualquer parte do app.
 * @param handler Chamado sem dados; a cidade nova é lida com `readWeatherPlace` (entrada).
 */
export function listenWeatherPlace(handler: () => void): Promise<UnlistenFn> {
  return listen("tokibi-weather-place", () => handler());
}
