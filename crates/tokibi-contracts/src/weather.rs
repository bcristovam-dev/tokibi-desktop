use serde::{Deserialize, Serialize};

/// Identificador estável do contrato de previsão do tempo.
pub const WEATHER_CONTRACT_NAME: &str = "tokibi.weather.forecast";
/// Versão atual do schema enviado para frontend e cache local.
pub const WEATHER_SCHEMA_VERSION: u16 = 1;
/// Nome do evento Tauri emitido sempre que a previsão do tempo muda.
pub const WEATHER_STATE_EVENT: &str = "tokibi-weather-state";

/// Condição meteorológica fechada usada para selecionar ícones Lottie e cores na UI.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WeatherConditionKind {
    ClearDay,
    ClearNight,
    PartlyCloudy,
    NightCloudy,
    Cloudy,
    Rain,
    Storm,
    Snow,
    Wind,
    Fog,
}

/// Modo de escolha da localização ativa do widget de clima.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WeatherLocationMode {
    Auto,
    Manual,
}

/// Estado operacional da consulta de previsão do tempo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WeatherLoadStatus {
    Loading,
    Ready,
    Unavailable,
}

/// Unidade de temperatura selecionada pelo usuário para exibição em todos os painéis.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WeatherTemperatureUnit {
    #[default]
    Celsius,
    Fahrenheit,
}

/// Modelo numérico de previsão consultado no endpoint `/v1/forecast` do Open-Meteo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WeatherForecastModel {
    /// Seleção automática (`best_match` padrão do Open-Meteo, com UV e chance de chuva).
    #[default]
    Auto,
    /// NOAA GFS Seamless (`gfs_seamless`).
    GfsSeamless,
    /// European Centre ECMWF IFS 0.25° (`ecmwf_ifs025`).
    EcmwfIfs025,
    /// DWD ICON Seamless (`icon_seamless`).
    IconSeamless,
    /// UK Met Office Seamless (`ukmo_seamless`).
    UkmoSeamless,
}

/// Localização ativa salva ou detectada para consultar a previsão.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherLocation {
    /// Origem da localização (`auto` ou `manual`).
    pub mode: WeatherLocationMode,
    /// Nome curto da cidade exibido no widget.
    pub name: String,
    /// Estado, província ou região curta opcional.
    pub region: String,
    /// Código ISO curto do país (ex.: `BR`, `US`).
    pub country_code: String,
    /// Latitude geográfica validada em graus decimais (`-90..=90`).
    pub latitude: f64,
    /// Longitude geográfica validada em graus decimais (`-180..=180`).
    pub longitude: f64,
}

/// Candidato retornado pela busca manual de cidades do Open-Meteo.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherCityCandidate {
    /// Nome oficial da cidade.
    pub name: String,
    /// Estado ou divisão administrativa principal.
    pub region: String,
    /// Código ISO de país em duas letras.
    pub country_code: String,
    /// Latitude geográfica em graus decimais.
    pub latitude: f64,
    /// Longitude geográfica em graus decimais.
    pub longitude: f64,
}

/// Amostra horária resumida para a faixa de horários do widget.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherHourlyPoint {
    /// Rótulo curto da hora local (ex.: `14h`).
    pub time_label: String,
    /// Temperatura arredondada em graus Celsius.
    pub temperature_c: i16,
    /// Condição fechada para renderizar o ícone correspondente.
    pub condition: WeatherConditionKind,
    /// Probabilidade percentual de precipitação (`0..=100`).
    pub precipitation_prob: u8,
}

/// Previsão diária resumida exibida na grade inferior do widget.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherDailyPoint {
    /// Rótulo curto do dia em PT-BR (ex.: `Hoje`, `Qua`).
    pub day_label: String,
    /// Condição dominante do dia.
    pub condition: WeatherConditionKind,
    /// Rajada/velocidade máxima do vento em km/h.
    pub wind_kmh: u16,
    /// Temperatura mínima em graus Celsius.
    pub temp_min_c: i16,
    /// Temperatura máxima em graus Celsius.
    pub temp_max_c: i16,
    /// Probabilidade máxima de chuva no dia (`0..=100`).
    pub precipitation_prob: u8,
}

/// Retrato completo e versionado consumido pelo Top Notch e pelo `notch-widget`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherSnapshot {
    /// Nome fixo do contrato (`tokibi.weather.forecast`).
    pub contract: String,
    /// Versão de esquema (`1`).
    pub schema_version: u16,
    /// Estado atual da leitura (`loading`, `ready` ou `unavailable`).
    pub status: WeatherLoadStatus,
    /// Código estável quando a leitura ou localização falhar sem texto arbitrário de rede.
    pub error_code: Option<String>,
    /// Localização atualmente vinculada (quando conhecida).
    pub location: Option<WeatherLocation>,
    /// Carimbo UTC em milissegundos da última resposta meteorológica válida.
    pub updated_at_epoch_ms: u64,
    /// Temperatura atual arredondada em graus Celsius.
    pub current_temp_c: i16,
    /// Sensação térmica atual em graus Celsius.
    pub apparent_temp_c: i16,
    /// Máxima prevista para hoje em graus Celsius.
    pub high_temp_c: i16,
    /// Mínima prevista para hoje em graus Celsius.
    pub low_temp_c: i16,
    /// Condição atual fechada para ícone/tema.
    pub condition: WeatherConditionKind,
    /// Descrição curta em PT-BR correspondente à condição atual.
    pub condition_label: String,
    /// Umidade relativa atual (`0..=100`).
    pub humidity_percent: u8,
    /// Velocidade atual do vento em km/h.
    pub wind_kmh: u16,
    /// Probabilidade de chuva atual/próxima (`0..=100`).
    pub rain_prob_percent: u8,
    /// Indica se o modelo devolveu uma probabilidade de chuva para a hora atual.
    #[serde(default)]
    pub rain_prob_available: bool,
    /// Horário local do nascer do sol (`HH:MM`).
    pub sunrise_label: String,
    /// Horário local do pôr do sol (`HH:MM`).
    pub sunset_label: String,
    /// Duração total de luz do dia formatada (`13h 12m`).
    pub daylight_label: String,
    /// Índice UV máximo previsto para hoje, quando fornecido pelo modelo.
    #[serde(default)]
    pub uv_index_max: Option<f64>,
    /// Pontos horários selecionados (até 6 entradas em intervalos de 2h).
    pub hourly: Vec<WeatherHourlyPoint>,
    /// Pontos diários futuros (até 5 dias começando em hoje).
    pub daily: Vec<WeatherDailyPoint>,
    /// Unidade preferida para exibição das temperaturas nos painéis (`celsius` ou `fahrenheit`).
    #[serde(default)]
    pub temperature_unit: WeatherTemperatureUnit,
    /// Modelo de previsão consultado no Open-Meteo (`auto`, `gfs_seamless`, `ecmwf_ifs025`, `icon_seamless`, `ukmo_seamless`).
    #[serde(default)]
    pub forecast_model: WeatherForecastModel,
}

/// Estado persistido de clima e localização preferida sob `AppLocalData`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherPersistedDataV1 {
    /// Versão de esquema persistida (`1`).
    pub schema_version: u16,
    /// Modo de escolha da localização (`auto` ou `manual`).
    pub preferred_mode: WeatherLocationMode,
    /// Cidade manual salva quando `preferred_mode == Manual`.
    pub manual_location: Option<WeatherLocation>,
    /// Unidade de exibição salva pelo usuário.
    #[serde(default)]
    pub temperature_unit: WeatherTemperatureUnit,
    /// Modelo numérico preferido para consultas Open-Meteo.
    #[serde(default)]
    pub forecast_model: WeatherForecastModel,
    /// Último retrato válido de previsão para reabertura instantânea.
    pub cached_snapshot: WeatherSnapshot,
}

/// Payload fechado recebido do configurador (`Gadgets › Geral › Clima`) ou seletores de clima para aplicar cidade, coordenadas, unidade e modelo Open-Meteo.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherPreferencesUpdateV1 {
    /// Modo de localização escolhido (`auto` por IP ou `manual` por cidade/coordenadas).
    pub mode: WeatherLocationMode,
    /// Cidade/coordenadas manuais obrigatórias quando `mode == Manual`.
    pub city: Option<WeatherCityCandidate>,
    /// Unidade térmica preferida (`celsius` ou `fahrenheit`).
    #[serde(default)]
    pub temperature_unit: WeatherTemperatureUnit,
    /// Modelo de previsão do Open-Meteo escolhido pelo usuário.
    #[serde(default)]
    pub forecast_model: WeatherForecastModel,
    /// Quando `true`, ignora o cache de 20 minutos e busca imediatamente no Open-Meteo.
    #[serde(default = "default_refresh_now")]
    pub refresh_now: bool,
}

/// Retorna `true` como padrão ao desserializar `refresh_now` quando omitido pelo chamador.
fn default_refresh_now() -> bool {
    true
}
