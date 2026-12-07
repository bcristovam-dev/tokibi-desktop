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
