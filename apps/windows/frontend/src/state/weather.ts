/** Condições meteorológicas fechadas aceitas pelo contrato do backend (`tokibi.weather.forecast`). */
export type WeatherConditionKind =
  | "clear_day"
  | "clear_night"
  | "partly_cloudy"
  | "night_cloudy"
  | "cloudy"
  | "rain"
  | "storm"
  | "snow"
  | "wind"
  | "fog";

/** Unidade de exibição de temperatura suportada pelos painéis de Clima. */
export type WeatherTemperatureUnit = "celsius" | "fahrenheit";

/** Modelos numéricos Open-Meteo selecionáveis no configurador e no backend Rust. */
export type WeatherForecastModel =
  | "auto"
  | "gfs_seamless"
  | "ecmwf_ifs025"
  | "icon_seamless"
  | "ukmo_seamless";

/** Localização ativa do widget de clima (`auto` por IP/região ou `manual` por cidade escolhida). */
export interface WeatherLocation {
  mode: "auto" | "manual";
  name: string;
  region: string;
  countryCode: string;
  latitude: number;
  longitude: number;
}

/** Candidato de cidade retornado pelo backend para seleção manual. */
export interface WeatherCityCandidate {
  name: string;
  region: string;
  countryCode: string;
  latitude: number;
  longitude: number;
}

/** Ponto da faixa horária resumida (`12h`, `14h`, ...). */
export interface WeatherHourlyPoint {
  timeLabel: string;
  temperatureC: number;
  condition: WeatherConditionKind;
  precipitationProb: number;
}

/** Ponto da previsão diária (`Hoje`, `Qua`, ...). */
export interface WeatherDailyPoint {
  dayLabel: string;
  condition: WeatherConditionKind;
  windKmh: number;
  tempMinC: number;
  tempMaxC: number;
  precipitationProb: number;
}

/** Retrato completo emitido pelo backend Rust (`tokibi-weather-state`). */
export interface WeatherSnapshot {
  contract: string;
  schemaVersion: number;
  status: "loading" | "ready" | "unavailable";
  errorCode: string | null;
  location: WeatherLocation | null;
  updatedAtEpochMs: number;
  currentTempC: number;
  apparentTempC: number;
  highTempC: number;
  lowTempC: number;
  condition: WeatherConditionKind;
  conditionLabel: string;
  humidityPercent: number;
  windKmh: number;
  rainProbPercent: number;
  rainProbAvailable?: boolean;
  sunriseLabel: string;
  sunsetLabel: string;
  daylightLabel: string;
  uvIndexMax?: number | null;
  hourly: WeatherHourlyPoint[];
  daily: WeatherDailyPoint[];
  temperatureUnit?: WeatherTemperatureUnit;
  forecastModel?: WeatherForecastModel;
}

/** Carga validada enviada para atualizar modo, coordenadas, unidade térmica e modelo Open-Meteo. */
export interface WeatherPreferencesUpdate {
  mode: "auto" | "manual";
  city: WeatherCityCandidate | null;
  temperatureUnit: WeatherTemperatureUnit;
  forecastModel: WeatherForecastModel;
  refreshNow?: boolean;
}

/** Converte e formata temperatura em Celsius para a unidade selecionada (`°C` ou `°F`).
 * @param tempC Valor base retornado em graus Celsius pelo Open-Meteo (entrada).
 * @param unit Unidade preferida de exibição (`"celsius"` ou `"fahrenheit"`, entrada).
 * @param includeUnitSuffix Quando `true`, inclui `°C` ou `°F`; caso contrário apenas `°` (entrada).
 * @returns Temperatura arredondada formatada para UI.
 */
export function formatWeatherTempValue(
  tempC: number,
  unit: WeatherTemperatureUnit | string = "celsius",
  includeUnitSuffix = false,
): string {
  const isF = unit === "fahrenheit";
  const converted = isF ? (tempC * 9) / 5 + 32 : tempC;
  const rounded = Math.round(converted);
  return includeUnitSuffix ? `${rounded}°${isF ? "F" : "C"}` : `${rounded}°`;
}

/** Formata o rótulo curto de localização exibido no cartão principal (`Cidade, UF`).
 * @param location Localização validada pelo backend ou nula enquanto aguarda definição.
 * @returns Texto curto e seguro para o cabeçalho do widget de clima.
 */
export function formatWeatherLocationLabel(location: WeatherLocation | null): string {
  if (!location) return "Localização não definida";
  const parts = [location.name, location.countryCode || location.region].filter((p) => p.trim().length > 0);
  return parts.join(", ");
}
