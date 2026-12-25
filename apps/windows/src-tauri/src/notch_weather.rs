//! Consulta o Open-Meteo para o Calendário do Top Notch, conforme a integração do Dock.

use std::{
    ffi::c_void,
    ptr::{null, null_mut},
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Manager, Url, Wry};
use tokibi_contracts::weather::{WeatherCityCandidate, WeatherForecastModel, WeatherTemperatureUnit};
use tokibi_core::weather::{forecast_model_to_str, open_meteo_model_query_param, temperature_unit_to_str};
use crate::weather_engine::{fetch_auto_ip_location, WeatherRuntimeManager};
use windows::{core::PCWSTR, Win32::Networking::WinHttp::*};

/// Operações do painel, com consulta textual ou coordenadas em graus decimais.
#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
pub(crate) enum Query {
    Search { name: String },
    /// Volta a localizar a cidade pela internet, no app inteiro.
    Locate,
    /// Cidade em vigor no app inteiro.
    Current,
    /// Troca a cidade do app inteiro por uma das cidades encontradas.
    Choose { name: String, region: String, country_code: String, latitude: f64, longitude: f64 },
    Forecast { latitude: f64, longitude: f64 },
}

/// Cidade exibida no seletor e coordenadas necessárias para solicitar a previsão.
#[derive(Serialize)]
pub(crate) struct City {
    name: String,
    region: String,
    country: String,
    country_code: String,
    latitude: f64,
    longitude: f64,
}

/// Cidade em vigor, para a janela saber quando precisa buscar outra previsão.
#[derive(Serialize)]
pub(crate) struct Place {
    name: String,
    latitude: f64,
    longitude: f64,
    /// `true` quando a pessoa escolheu a cidade.
    manual: bool,
    /// Muda junto com a cidade, a unidade ou o modelo.
    key: String,
}

/// Ponto da previsão, em horário local da cidade e na unidade escolhida no app.
#[derive(Serialize)]
pub(crate) struct Point {
    time: String,
    code: Option<u8>,
    temperature: Option<f64>,
    low: Option<f64>,
    is_day: bool,
}

/// Dados mínimos enviados ao iframe. O corpo HTTP original permanece no Core.
#[derive(Serialize)]
pub(crate) struct Forecast {
    current: Point,
    humidity: Option<f64>,
    rain: Option<f64>,
    wind: Option<f64>,
    sunrise: Option<String>,
    sunset: Option<String>,
    /// Sensação térmica atual.
    feels: Option<f64>,
    /// Índice UV máximo previsto para hoje.
    uv: Option<f64>,
    hourly: Vec<Point>,
    /// As próximas nove horas (a atual primeiro), para o cartão "Clima agora" mostrar uma a cada duas.
    hourly_ahead: Vec<Point>,
    daily: Vec<Point>,
}

/// Resposta correspondente a uma das operações fechadas do painel.
#[derive(Serialize)]
#[serde(tag = "kind", content = "data", rename_all = "snake_case")]
pub(crate) enum Reply {
    Cities(Vec<City>),
    Current(Option<Place>),
    Forecast(Forecast),
}

/// Executa consultas somente nos serviços do Dock necessários à operação selecionada.
///
/// # Parâmetros
/// - `app`: acesso à cidade, à unidade e ao modelo guardados pelo motor de clima do app (entrada).
/// - `query`: ação e dados da busca, limitados antes de formar a URL.
pub(crate) fn query(app: &AppHandle<Wry>, query: Query) -> Result<Reply, &'static str> {
    let weather = app.try_state::<WeatherRuntimeManager>().ok_or("weather_state_unavailable")?;
    let current = || Reply::Current(weather.active_place(app).map(|place| Place {
        key: format!("{:.4},{:.4},{},{}", place.latitude, place.longitude, temperature_unit_to_str(place.unit), forecast_model_to_str(place.model)),
        name: place.name, latitude: place.latitude, longitude: place.longitude, manual: place.manual,
    }));
    match query {
        Query::Current => Ok(current()),
        Query::Choose { name, region, country_code, latitude, longitude } => {
            weather.choose_place(app, Some(WeatherCityCandidate { name, region, country_code, latitude, longitude }))?;
            Ok(current())
        }
        Query::Search { name } => {
            let name = name.trim();
            if !(2..=64).contains(&name.chars().count()) || name.chars().any(char::is_control) {
                return Err("weather_city_invalid");
            }
            let mut url = Url::parse("https://geocoding-api.open-meteo.com/v1/search").unwrap();
            url.query_pairs_mut().append_pair("name", name).append_pair("count", "10")
                .append_pair("language", "pt").append_pair("format", "json");
            let data = get_json(&url)?;
            let mut cities: Vec<_> = data["results"].as_array().into_iter().flatten().take(10)
                .filter_map(|row| Some((row["feature_code"].as_str().unwrap_or("").starts_with("PPL"), city(row, "name", "admin1")?)))
                .collect();
            cities.sort_by_key(|(populated, _)| !populated);
            Ok(Reply::Cities(cities.into_iter().take(8).map(|(_, city)| city).collect()))
        }
        Query::Locate => {
            // Confere antes de trocar: uma falha aqui não pode apagar a cidade que já valia.
            fetch_auto_ip_location()?;
            weather.choose_place(app, None)?;
            Ok(current())
        }
        Query::Forecast { latitude, longitude } => {
            if !(-90.0..=90.0).contains(&latitude) || !(-180.0..=180.0).contains(&longitude) {
                return Err("weather_location_invalid");
            }
            let (unit, model) = weather.current_unit_and_model();
            forecast(latitude, longitude, unit, model).or_else(|error| {
                // Nem todo modelo cobre todas as cidades nem todos os campos.
                if model == WeatherForecastModel::Auto { return Err(error); }
                forecast(latitude, longitude, unit, WeatherForecastModel::Auto)
            }).map(Reply::Forecast)
        }
    }
}

/// Busca a previsão já na unidade escolhida no app, então as janelas só arredondam o número.
///
/// # Parâmetros
/// - `latitude` e `longitude`: posição já conferida (entrada).
/// - `unit` e `model`: unidade e modelo de previsão em vigor (entrada).
fn forecast(latitude: f64, longitude: f64, unit: WeatherTemperatureUnit, model: WeatherForecastModel) -> Result<Forecast, &'static str> {
    let mut url = Url::parse("https://api.open-meteo.com/v1/forecast").unwrap();
    url.query_pairs_mut().append_pair("latitude", &format!("{latitude:.4}"))
        .append_pair("longitude", &format!("{longitude:.4}"))
        .append_pair("timezone", "auto").append_pair("forecast_days", "5")
        .append_pair("temperature_unit", temperature_unit_to_str(unit))
        .append_pair("current", "temperature_2m,relative_humidity_2m,weather_code,is_day,wind_speed_10m,apparent_temperature")
        .append_pair("hourly", "temperature_2m,weather_code,is_day,precipitation_probability")
        .append_pair("daily", "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max");
    if let Some(name) = open_meteo_model_query_param(model) {
        url.query_pairs_mut().append_pair("models", name);
    }
    parse_forecast(&get_json(&url)?)
}

/// Normaliza o nome e aceita somente coordenadas válidas dos dois serviços de localização.
///
/// # Parâmetros
/// - `row`: localização pública retornada em JSON.
/// - `name`: campo de nome fornecido pelo provedor escolhido.
/// - `region`: campo de região fornecido pelo mesmo provedor.
fn city(row: &Value, name: &str, region: &str) -> Option<City> {
    let clean = |key: &str| row[key].as_str().unwrap_or("").chars()
        .filter(|ch| !ch.is_control()).take(80).collect::<String>().trim().to_owned();
    let number = |key: &str| row[key].as_f64().or_else(|| row[key].as_str()?.parse().ok());
    let name = clean(name);
    let latitude = number("latitude")?;
    let longitude = number("longitude")?;
    if name.is_empty() || !(-90.0..=90.0).contains(&latitude) || !(-180.0..=180.0).contains(&longitude) {
        return None;
    }
    Some(City { name, region: clean(region), country: clean("country"), country_code: clean("country_code"), latitude, longitude })
}

/// Extrai a leitura atual, as próximas seis horas (e nove, para o cartão da área) e cinco datas do catálogo.
///
/// # Parâmetros
/// - `root`: resposta Open-Meteo limitada pelo transporte.
fn parse_forecast(root: &Value) -> Result<Forecast, &'static str> {
    let current = &root["current"];
    let now = current["time"].as_str().filter(|stamp| stamp.len() == 16).ok_or("weather_data_invalid")?;
    let current_temp = current["temperature_2m"].as_f64().ok_or("weather_data_invalid")?;
    let hourly = &root["hourly"];
    let daily = &root["daily"];
    let code = |value: &Value| value.as_u64().and_then(|value| u8::try_from(value).ok());
    let start_hour = now.get(..13).ok_or("weather_data_invalid")?;
    let hours = hourly["time"].as_array().ok_or("weather_data_invalid")?;
    let start = hours.iter().position(|value| value.as_str().and_then(|stamp| stamp.get(..13)) == Some(start_hour)).unwrap_or(0);
    let hour_point = |(i, time): (usize, &Value)| -> Option<Point> {
        Some(Point { time: time.as_str()?.get(11..16)?.to_owned(), code: code(&hourly["weather_code"][i]),
            temperature: hourly["temperature_2m"][i].as_f64(), low: None, is_day: hourly["is_day"][i].as_u64() != Some(0) })
    };
    let hourly_points = hours.iter().enumerate().skip(start).take(6).filter_map(&hour_point).collect();
    let hourly_ahead = hours.iter().enumerate().skip(start).take(9).filter_map(&hour_point).collect();
    let daily_points = daily["time"].as_array().ok_or("weather_data_invalid")?.iter().take(5)
        .enumerate().filter_map(|(i, time)| Some(Point {
            time: time.as_str()?.get(..10)?.to_owned(), code: code(&daily["weather_code"][i]),
            temperature: daily["temperature_2m_max"][i].as_f64(), low: daily["temperature_2m_min"][i].as_f64(), is_day: true,
        })).collect();
    Ok(Forecast {
        current: Point { time: now.to_owned(), code: code(&current["weather_code"]), temperature: Some(current_temp),
            low: None, is_day: current["is_day"].as_u64() != Some(0) },
        humidity: current["relative_humidity_2m"].as_f64(),
        rain: hourly["precipitation_probability"][start].as_f64(),
        wind: current["wind_speed_10m"].as_f64(),
        sunrise: daily["sunrise"][0].as_str().and_then(|value| value.get(11..16)).map(str::to_owned),
        sunset: daily["sunset"][0].as_str().and_then(|value| value.get(11..16)).map(str::to_owned),
        feels: current["apparent_temperature"].as_f64(),
        uv: daily["uv_index_max"][0].as_f64(),
        hourly: hourly_points, hourly_ahead, daily: daily_points,
    })
}

/// Mantém as alças WinHTTP vivas até concluir ou abandonar a consulta.
struct OwnedHttp(*mut c_void);

impl Drop for OwnedHttp {
    fn drop(&mut self) {
        if !self.0.is_null() {
            let _ = unsafe { WinHttpCloseHandle(self.0) };
        }
    }
}

/// Faz uma consulta GET limitada e sem seguir redirecionamentos, usando o WinHTTP do Dock.
///
/// # Parâmetros
/// - `url`: destino HTTPS montado pela operação local com os parâmetros já codificados.
fn get_json(url: &Url) -> Result<Value, &'static str> {
    const ERROR: &str = "weather_unavailable";
    let host = url.host_str().ok_or(ERROR)?;
    if url.scheme() != "https" || !matches!(host, "api.open-meteo.com" | "geocoding-api.open-meteo.com") {
        return Err(ERROR);
    }
    let wide = |text: &str| text.encode_utf16().chain(std::iter::once(0)).collect::<Vec<_>>();
    let host = wide(host);
    let path = match url.query() {
        Some(query) => format!("{}?{query}", url.path()),
        None => url.path().to_owned(),
    };
    let path = wide(&path);
    get_json_winhttp(&host, &path)
}

/// Usa somente caminho e consulta em UTF-16 na solicitação WinHTTP.
///
/// # Parâmetros
/// - `host`: nome fixo de um dos serviços HTTPS, terminado em zero.
/// - `path`: caminho e parâmetros validados, terminados em zero.
fn get_json_winhttp(host: &[u16], path: &[u16]) -> Result<Value, &'static str> {
    const ERROR: &str = "weather_unavailable";
    let start = Instant::now();
    unsafe {
        let session = OwnedHttp(WinHttpOpen(windows::core::w!("TokibiDesktop/0.1"),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, PCWSTR::null(), PCWSTR::null(), 0));
        if session.0.is_null() { return Err(ERROR); }
        WinHttpSetTimeouts(session.0, 4_000, 4_000, 6_000, 6_000).map_err(|_| ERROR)?;
        let connection = OwnedHttp(WinHttpConnect(session.0, PCWSTR(host.as_ptr()), 443, 0));
        if connection.0.is_null() { return Err(ERROR); }
        let request = OwnedHttp(WinHttpOpenRequest(connection.0, windows::core::w!("GET"),
            PCWSTR(path.as_ptr()), PCWSTR::null(), PCWSTR::null(), null(), WINHTTP_FLAG_SECURE));
        if request.0.is_null() { return Err(ERROR); }
        let flags = WINHTTP_DISABLE_REDIRECTS | WINHTTP_DISABLE_COOKIES | WINHTTP_DISABLE_AUTHENTICATION;
        WinHttpSetOption(Some(request.0), WINHTTP_OPTION_DISABLE_FEATURE, Some(&flags.to_ne_bytes())).map_err(|_| ERROR)?;
        WinHttpSendRequest(request.0, None, None, 0, 0, 0).map_err(|_| ERROR)?;
        WinHttpReceiveResponse(request.0, null_mut()).map_err(|_| ERROR)?;
        let mut status = 0u32;
        let mut size = 4u32;
        WinHttpQueryHeaders(request.0, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(), Some((&mut status as *mut u32).cast()), &mut size, null_mut()).map_err(|_| ERROR)?;
        if status != 200 { return Err(ERROR); }
        let mut body = Vec::new();
        let mut chunk = [0u8; 4096];
        // Lê até EOF, timeout ou o limite de 64 KiB mesmo quando o servidor não informa o tamanho.
        loop {
            if start.elapsed() > Duration::from_secs(18) {
                return Err(ERROR);
            }
            let mut count = 0u32;
            WinHttpReadData(request.0, chunk.as_mut_ptr().cast(), chunk.len() as u32, &mut count).map_err(|_| ERROR)?;
            if count == 0 { break; }
            if body.len() + count as usize > 65_536 { return Err(ERROR); }
            body.extend_from_slice(&chunk[..count as usize]);
        }
        serde_json::from_slice(&body).map_err(|_| "weather_data_invalid")
    }
}
