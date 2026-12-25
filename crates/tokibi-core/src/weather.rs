use tokibi_contracts::weather::{
    WeatherCityCandidate, WeatherConditionKind, WeatherDailyPoint, WeatherForecastModel,
    WeatherHourlyPoint, WeatherLoadStatus, WeatherLocation, WeatherLocationMode, WeatherSnapshot,
    WeatherTemperatureUnit, WEATHER_CONTRACT_NAME, WEATHER_SCHEMA_VERSION,
};

/// Entrada bruta validada de uma amostra horária coletada da fonte meteorológica.
#[derive(Debug, Clone, PartialEq)]
pub struct RawHourlySample {
    /// Data/hora ISO-8601 local (`YYYY-MM-DDTHH:MM`).
    pub iso_time: String,
    /// Temperatura em graus Celsius.
    pub temp_c: f64,
    /// Código meteorológico WMO (`0..=99`).
    pub wmo_code: u16,
    /// Probabilidade percentual de precipitação (`0..=100`).
    pub precip_prob: f64,
}

/// Entrada bruta validada de uma amostra diária coletada da fonte meteorológica.
#[derive(Debug, Clone, PartialEq)]
pub struct RawDailySample {
    /// Data ISO-8601 (`YYYY-MM-DD`).
    pub iso_date: String,
    /// Código meteorológico WMO dominante do dia (`0..=99`).
    pub wmo_code: u16,
    /// Temperatura mínima em graus Celsius.
    pub temp_min_c: f64,
    /// Temperatura máxima em graus Celsius.
    pub temp_max_c: f64,
    /// Velocidade máxima do vento em km/h.
    pub wind_max_kmh: f64,
    /// Probabilidade máxima de precipitação (`0..=100`).
    pub precip_prob_max: f64,
    /// Horário ISO-8601 do nascer do sol.
    pub sunrise_iso: String,
    /// Horário ISO-8601 do pôr do sol.
    pub sunset_iso: String,
    /// Índice UV máximo previsto no dia, quando disponível.
    pub uv_index_max: Option<f64>,
}

/// Mapeia o código WMO padrão (`0..=99`) e período do dia para o ícone fechado e rótulo em português.
///
/// # Parâmetros
/// - `wmo_code`: código numérico da Organização Meteorológica Mundial (`0..=99`).
/// - `is_day`: `true` durante o dia local para diferenciar sol e lua em céu limpo ou poucas nuvens.
///
/// # Retorno
/// Par `(WeatherConditionKind, descrição curta em PT-BR)` estável e sem texto arbitrário externo.
pub fn classify_wmo_code(wmo_code: u16, is_day: bool) -> (WeatherConditionKind, &'static str) {
    match wmo_code {
        0 => (
            if is_day {
                WeatherConditionKind::ClearDay
            } else {
                WeatherConditionKind::ClearNight
            },
            if is_day { "Céu limpo" } else { "Noite limpa" },
        ),
        1 | 2 => (
            if is_day {
                WeatherConditionKind::PartlyCloudy
            } else {
                WeatherConditionKind::NightCloudy
            },
            "Poucas nuvens",
        ),
        3 => (WeatherConditionKind::Cloudy, "Nublado"),
        45 | 48 => (WeatherConditionKind::Fog, "Neblina"),
        51 | 53 | 55 | 56 | 57 => (WeatherConditionKind::Rain, "Garoa"),
        61 | 63 | 65 | 66 | 67 | 80 | 81 | 82 => (WeatherConditionKind::Rain, "Chuva"),
        71 | 73 | 75 | 77 | 85 | 86 => (WeatherConditionKind::Snow, "Neve"),
        95 | 96 | 99 => (WeatherConditionKind::Storm, "Tempestade"),
        _ => (WeatherConditionKind::Cloudy, "Variável"),
    }
}

/// Sanitiza texto geográfico ou rótulo curto removendo controles e limitando o comprimento em caracteres.
///
/// # Parâmetros
/// - `raw`: texto emprestado vindo da API externa ou do usuário; não é retido após o retorno.
/// - `max_chars`: limite máximo positivo de caracteres visíveis após colapso de espaços.
///
/// # Retorno
/// String limpa sem quebras de linha, caracteres de controle nem espaços duplicados.
pub fn sanitize_weather_text(raw: &str, max_chars: usize) -> String {
    let mut cleaned = String::new();
    let mut prev_space = true;
    // Percorre caracteres filtrando controles e colapsando espaços sem ultrapassar `max_chars`.
    for ch in raw.chars() {
        if ch.is_control() {
            continue;
        }
        if ch.is_whitespace() {
            if !prev_space && cleaned.chars().count() < max_chars {
                cleaned.push(' ');
                prev_space = true;
            }
            continue;
        }
        if cleaned.chars().count() >= max_chars {
            break;
        }
        cleaned.push(ch);
        prev_space = false;
    }
    cleaned.trim_end().to_owned()
}

/// Valida o termo de busca de cidade enviado pela interface antes de consultar o geocoding.
///
/// # Parâmetros
/// - `raw`: nome ou trecho digitado pelo usuário; precisa conter de 2 a 64 caracteres sem controles ou esquemas URL.
///
/// # Retorno
/// Termo limpo pronto para codificação segura em URL, ou código de erro estável quando inválido.
pub fn sanitize_city_query(raw: &str) -> Result<String, &'static str> {
    if raw.chars().any(char::is_control) {
        return Err("weather_city_query_invalid");
    }
    let trimmed = sanitize_weather_text(raw, 64);
    let len = trimmed.chars().count();
    if !(2..=64).contains(&len) || trimmed.contains("://") {
        return Err("weather_city_query_invalid");
    }
    Ok(trimmed)
}

/// Valida latitude e longitude finitas dentro da faixa geográfica terrestre.
///
/// # Parâmetros
/// - `latitude`: coordenada norte-sul esperada entre `-90.0` e `90.0`.
/// - `longitude`: coordenada leste-oeste esperada entre `-180.0` e `180.0`.
///
/// # Retorno
/// `Some((lat, lon))` quando finitas e dentro dos limites; caso contrário `None`.
pub fn validate_coordinates(latitude: f64, longitude: f64) -> Option<(f64, f64)> {
    if !latitude.is_finite()
        || !longitude.is_finite()
        || !(-90.0..=90.0).contains(&latitude)
        || !(-180.0..=180.0).contains(&longitude)
    {
        return None;
    }
    Some((latitude, longitude))
}

/// Valida um candidato manual escolhido pelo usuário sanitizando textos e coordenadas.
///
/// # Parâmetros
/// - `candidate`: estrutura enviada pela UI contendo nome, região, país e coordenadas.
///
/// # Retorno
/// Localização persistível em modo `manual` ou erro estável caso os campos sejam inválidos.
pub fn validate_manual_location(
    candidate: &WeatherCityCandidate,
) -> Result<WeatherLocation, &'static str> {
    let name = sanitize_weather_text(&candidate.name, 64);
    if name.chars().count() < 2 {
        return Err("weather_location_invalid");
    }
    let (latitude, longitude) =
        validate_coordinates(candidate.latitude, candidate.longitude)
            .ok_or("weather_location_invalid")?;
    Ok(WeatherLocation {
        mode: WeatherLocationMode::Manual,
        name,
        region: sanitize_weather_text(&candidate.region, 48),
        country_code: sanitize_weather_text(&candidate.country_code, 8).to_uppercase(),
        latitude,
        longitude,
    })
}

/// Espera antes da próxima consulta automática, que cresce a cada falha seguida: de 15 segundos a 15 minutos.
///
/// # Parâmetros
/// - `failures`: falhas seguidas desde a última previsão recebida (entrada).
pub fn weather_retry_delay_ms(failures: u32) -> u64 {
    const STEPS: [u64; 6] = [15_000, 30_000, 60_000, 120_000, 300_000, 900_000];
    STEPS[(failures as usize).min(STEPS.len() - 1)]
}

/// Motivo curto, em PT-BR, para um cartão de clima sem dados. O Painel usa o mesmo texto em `weatherProblem`.
///
/// # Parâmetros
/// - `error_code`: último código do motor, ou `None` se nenhuma consulta terminou (entrada).
pub fn weather_problem_label(error_code: Option<&str>) -> &'static str {
    match error_code {
        None => "Buscando a previsão",
        Some("weather_location_invalid" | "weather_location_unavailable") => "Escolha a cidade",
        Some(_) => "Clima sem resposta",
    }
}

/// Converte uma temperatura guardada em Celsius para a unidade escolhida.
///
/// # Parâmetros
/// - `celsius`: valor recebido da previsão (entrada).
/// - `unit`: `"celsius"` ou `"fahrenheit"` (entrada).
pub fn temperature_in_unit(celsius: i16, unit: &str) -> i16 {
    if unit == "fahrenheit" { (f64::from(celsius) * 9.0 / 5.0 + 32.0).round() as i16 } else { celsius }
}

/// Extrai `HH:MM` de um carimbo ISO-8601 local (`YYYY-MM-DDTHH:MM`).
///
/// # Parâmetros
/// - `iso_datetime`: data/hora ISO emprestada sem sufixo obrigatório; retorna `"--:--"` se malformada.
///
/// # Retorno
/// Horário formatado `HH:MM` limitado a 5 bytes ASCII.
pub fn extract_clock_hhmm(iso_datetime: &str) -> String {
    let Some((_, time_part)) = iso_datetime.split_once('T') else {
        return "--:--".to_owned();
    };
    let hhmm: String = time_part.chars().take(5).collect();
    if hhmm.len() == 5 && hhmm.as_bytes()[2] == b':' {
        hhmm
    } else {
        "--:--".to_owned()
    }
}

/// Calcula a duração de luz solar entre `sunrise_hhmm` e `sunset_hhmm` no formato `"13h 12m"`.
///
/// # Parâmetros
/// - `sunrise_hhmm`: hora de nascer do sol no formato `HH:MM`.
/// - `sunset_hhmm`: hora de pôr do sol no formato `HH:MM`.
///
/// # Retorno
/// Texto compacto da duração do dia ou `"—"` se algum horário estiver ausente.
pub fn format_daylight_duration(sunrise_hhmm: &str, sunset_hhmm: &str) -> String {
    let parse_mins = |hhmm: &str| -> Option<u16> {
        let (h, m) = hhmm.split_once(':')?;
        let hours: u16 = h.parse().ok()?;
        let mins: u16 = m.parse().ok()?;
        if hours < 24 && mins < 60 {
            Some(hours * 60 + mins)
        } else {
            None
        }
    };
    let (Some(start), Some(end)) = (parse_mins(sunrise_hhmm), parse_mins(sunset_hhmm)) else {
        return "—".to_owned();
    };
    if end <= start {
        return "—".to_owned();
    }
    let diff = end - start;
    format!("{}h {:02}m", diff / 60, diff % 60)
}

/// Converte uma data `YYYY-MM-DD` em abreviação curta do dia em PT-BR (`"Hoje"` para o primeiro dia).
///
/// # Parâmetros
/// - `day_index`: posição na lista diária (`0` representa hoje).
/// - `iso_date`: data ISO-8601 (`YYYY-MM-DD`) usada quando `day_index > 0`.
///
/// # Retorno
/// Rótulo curto em português (`"Hoje"`, `"Seg"`, `"Ter"`, `"Qua"`, `"Qui"`, `"Sex"`, `"Sáb"`, `"Dom"`).
pub fn format_daily_label_pt(day_index: usize, iso_date: &str) -> String {
    if day_index == 0 {
        return "Hoje".to_owned();
    }
    let mut parts = iso_date.split('-');
    let (Some(y), Some(m), Some(d)) = (
        parts.next().and_then(|v| v.parse::<i32>().ok()),
        parts.next().and_then(|v| v.parse::<i32>().ok()),
        parts.next().and_then(|v| v.parse::<i32>().ok()),
    ) else {
        return "Dia".to_owned();
    };
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return "Dia".to_owned();
    }
    // Algoritmo de Sakamoto (0 = Domingo .. 6 = Sábado).
    const OFFSETS: [i32; 12] = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
    let adjusted_year = if m < 3 { y - 1 } else { y };
    let weekday = (adjusted_year + adjusted_year / 4 - adjusted_year / 100
        + adjusted_year / 400
        + OFFSETS[(m - 1) as usize]
        + d)
        .rem_euclid(7);
    match weekday {
        0 => "Dom",
        1 => "Seg",
        2 => "Ter",
        3 => "Qua",
        4 => "Qui",
        5 => "Sex",
        _ => "Sáb",
    }
    .to_owned()
}

/// Constrói o retrato vazio/indisponível mantendo contrato estável e localização opcional conhecida.
///
/// # Parâmetros
/// - `status`: estado atual (`Loading` ou `Unavailable`).
/// - `error_code`: código fechado opcional descrevendo falha sem vazar texto livre.
/// - `location`: última localização válida conhecida ou `None` quando ainda não configurada.
///
/// # Retorno
/// `WeatherSnapshot` inicializado com listas vazias e campos numéricos neutros.
pub fn build_empty_weather_snapshot(
    status: WeatherLoadStatus,
    error_code: Option<&str>,
    location: Option<WeatherLocation>,
) -> WeatherSnapshot {
    WeatherSnapshot {
        contract: WEATHER_CONTRACT_NAME.to_owned(),
        schema_version: WEATHER_SCHEMA_VERSION,
        status,
        error_code: error_code.map(str::to_owned),
        location,
        updated_at_epoch_ms: 0,
        current_temp_c: 0,
        apparent_temp_c: 0,
        high_temp_c: 0,
        low_temp_c: 0,
        condition: WeatherConditionKind::Cloudy,
        condition_label: if status == WeatherLoadStatus::Loading {
            "Atualizando clima".to_owned()
        } else {
            "Clima indisponível".to_owned()
        },
        humidity_percent: 0,
        wind_kmh: 0,
        rain_prob_percent: 0,
        rain_prob_available: false,
        sunrise_label: "--:--".to_owned(),
        sunset_label: "--:--".to_owned(),
        daylight_label: "—".to_owned(),
        uv_index_max: None,
        hourly: Vec::new(),
        daily: Vec::new(),
        temperature_unit: WeatherTemperatureUnit::default(),
        forecast_model: WeatherForecastModel::default(),
    }
}

/// Monta o retrato completo de clima a partir de amostras brutas já extraídas pelo backend.
///
/// # Parâmetros
/// - `location`: localização associada à consulta.
/// - `updated_at_epoch_ms`: instante UTC da coleta em milissegundos.
/// - `current_time_iso`: carimbo local da amostra atual (`YYYY-MM-DDTHH:MM`).
/// - `current_temp_c`: temperatura atual em °C.
/// - `apparent_temp_c`: sensação térmica atual em °C.
/// - `humidity_percent`: umidade relativa (`0..=100`).
/// - `wind_kmh`: velocidade atual do vento em km/h.
/// - `rain_prob_percent`: probabilidade de precipitação atual (`0..=100`), se o modelo fornecer.
/// - `wmo_code`: código WMO atual.
/// - `is_day`: indica período diurno na localização consultada.
/// - `hourly_samples`: série horária em ordem cronológica (até 48 horas).
/// - `daily_samples`: série diária começando em hoje (até 5 dias).
///
/// # Retorno
/// `WeatherSnapshot` pronto para emissão IPC e persistência local.
#[allow(clippy::too_many_arguments)]
pub fn assemble_weather_snapshot(
    location: WeatherLocation,
    updated_at_epoch_ms: u64,
    current_time_iso: &str,
    current_temp_c: f64,
    apparent_temp_c: f64,
    humidity_percent: f64,
    wind_kmh: f64,
    rain_prob_percent: Option<f64>,
    wmo_code: u16,
    is_day: bool,
    hourly_samples: &[RawHourlySample],
    daily_samples: &[RawDailySample],
) -> WeatherSnapshot {
    let (condition, condition_label) = classify_wmo_code(wmo_code, is_day);
    let today = daily_samples.first();
    let sunrise_label = today
        .map(|d| extract_clock_hhmm(&d.sunrise_iso))
        .unwrap_or_else(|| "--:--".to_owned());
    let sunset_label = today
        .map(|d| extract_clock_hhmm(&d.sunset_iso))
        .unwrap_or_else(|| "--:--".to_owned());
    let daylight_label = format_daylight_duration(&sunrise_label, &sunset_label);

    let start_idx = hourly_samples
        .iter()
        .position(|s| s.iso_time.as_str() >= current_time_iso)
        .unwrap_or(0);
    let mut hourly = Vec::with_capacity(6);
    // Seleciona até 6 amostras em passos de 2 horas para espelhar a leitura limpa por horário.
    for step in 0..6 {
        let Some(sample) = hourly_samples.get(start_idx + step * 2) else {
            break;
        };
        let hhmm = extract_clock_hhmm(&sample.iso_time);
        let hour_num = hhmm
            .split(':')
            .next()
            .and_then(|h| h.parse::<u8>().ok())
            .unwrap_or(12);
        let sample_is_day = (6..19).contains(&hour_num);
        let (hour_cond, _) = classify_wmo_code(sample.wmo_code, sample_is_day);
        hourly.push(WeatherHourlyPoint {
            time_label: format!("{:02}h", hour_num),
            temperature_c: sample.temp_c.round().clamp(-90.0, 70.0) as i16,
            condition: hour_cond,
            precipitation_prob: sample.precip_prob.round().clamp(0.0, 100.0) as u8,
        });
    }

    let mut daily = Vec::with_capacity(5);
    // Converte no máximo 5 dias consecutivos em cartões com condição, vento e mínima/máxima.
    for (idx, day) in daily_samples.iter().take(5).enumerate() {
        let (day_cond, _) = classify_wmo_code(day.wmo_code, true);
        daily.push(WeatherDailyPoint {
            day_label: format_daily_label_pt(idx, &day.iso_date),
            condition: day_cond,
            wind_kmh: day.wind_max_kmh.round().clamp(0.0, 400.0) as u16,
            temp_min_c: day.temp_min_c.round().clamp(-90.0, 70.0) as i16,
            temp_max_c: day.temp_max_c.round().clamp(-90.0, 70.0) as i16,
            precipitation_prob: day.precip_prob_max.round().clamp(0.0, 100.0) as u8,
        });
    }

    let high_temp_c = today
        .map(|d| d.temp_max_c.round().clamp(-90.0, 70.0) as i16)
        .unwrap_or(current_temp_c.round().clamp(-90.0, 70.0) as i16);
    let low_temp_c = today
        .map(|d| d.temp_min_c.round().clamp(-90.0, 70.0) as i16)
        .unwrap_or(current_temp_c.round().clamp(-90.0, 70.0) as i16);

    WeatherSnapshot {
        contract: WEATHER_CONTRACT_NAME.to_owned(),
        schema_version: WEATHER_SCHEMA_VERSION,
        status: WeatherLoadStatus::Ready,
        error_code: None,
        location: Some(location),
        updated_at_epoch_ms,
        current_temp_c: current_temp_c.round().clamp(-90.0, 70.0) as i16,
        apparent_temp_c: apparent_temp_c.round().clamp(-90.0, 70.0) as i16,
        high_temp_c,
        low_temp_c,
        condition,
        condition_label: condition_label.to_owned(),
        humidity_percent: humidity_percent.round().clamp(0.0, 100.0) as u8,
        wind_kmh: wind_kmh.round().clamp(0.0, 400.0) as u16,
        rain_prob_percent: rain_prob_percent.unwrap_or_default().round().clamp(0.0, 100.0) as u8,
        rain_prob_available: rain_prob_percent.is_some(),
        sunrise_label,
        sunset_label,
        daylight_label,
        uv_index_max: today.and_then(|day| day.uv_index_max),
        hourly,
        daily,
        temperature_unit: WeatherTemperatureUnit::default(),
        forecast_model: WeatherForecastModel::default(),
    }
}

/// Converte uma string recebida da UI/JSON na unidade de temperatura fechada (`celsius` ou `fahrenheit`).
///
/// # Parâmetros
/// - `raw`: identificador textual emprestado pelo chamador (entrada).
///
/// # Retorno
/// `WeatherTemperatureUnit::Fahrenheit` quando igual a `"fahrenheit"` (case-insensitive); caso contrário `Celsius`.
pub fn parse_temperature_unit(raw: &str) -> WeatherTemperatureUnit {
    if raw.trim().eq_ignore_ascii_case("fahrenheit") {
        WeatherTemperatureUnit::Fahrenheit
    } else {
        WeatherTemperatureUnit::Celsius
    }
}

/// Retorna a representação JSON/query canônica de `WeatherTemperatureUnit`.
///
/// # Parâmetros
/// - `unit`: variante fechada de unidade térmica (entrada).
///
/// # Retorno
/// `"celsius"` ou `"fahrenheit"`.
pub fn temperature_unit_to_str(unit: WeatherTemperatureUnit) -> &'static str {
    match unit {
        WeatherTemperatureUnit::Celsius => "celsius",
        WeatherTemperatureUnit::Fahrenheit => "fahrenheit",
    }
}

/// Converte um identificador textual no modelo fechado suportado do Open-Meteo.
///
/// # Parâmetros
/// - `raw`: identificador do seletor (`""`, `"auto"`, `"best_match"`, `"gfs_seamless"`, `"ecmwf_ifs025"`, `"icon_seamless"`, `"ukmo_seamless"`).
///
/// # Retorno
/// Variante fechada correspondente; valores desconhecidos retornam `WeatherForecastModel::Auto`.
pub fn parse_forecast_model(raw: &str) -> WeatherForecastModel {
    match raw.trim().to_ascii_lowercase().as_str() {
        "gfs_seamless" => WeatherForecastModel::GfsSeamless,
        "ecmwf_ifs025" => WeatherForecastModel::EcmwfIfs025,
        "icon_seamless" => WeatherForecastModel::IconSeamless,
        "ukmo_seamless" => WeatherForecastModel::UkmoSeamless,
        _ => WeatherForecastModel::Auto,
    }
}

/// Retorna o identificador serializado canônico do modelo numérico Open-Meteo.
///
/// # Parâmetros
/// - `model`: variante fechada selecionada pelo usuário (entrada).
///
/// # Retorno
/// Código estável usado em contratos e persistência.
pub fn forecast_model_to_str(model: WeatherForecastModel) -> &'static str {
    match model {
        WeatherForecastModel::Auto => "auto",
        WeatherForecastModel::GfsSeamless => "gfs_seamless",
        WeatherForecastModel::EcmwfIfs025 => "ecmwf_ifs025",
        WeatherForecastModel::IconSeamless => "icon_seamless",
        WeatherForecastModel::UkmoSeamless => "ukmo_seamless",
    }
}

/// Devolve o parâmetro `&models=<id>` exigido pelo Open-Meteo quando um modelo explícito foi escolhido.
///
/// # Parâmetros
/// - `model`: variante selecionada em `Geral › Clima` (entrada).
///
/// # Retorno
/// `Some("<modelo>")` para modelos específicos e `None` em `Auto` (usa `best_match` padrão do Open-Meteo).
pub fn open_meteo_model_query_param(model: WeatherForecastModel) -> Option<&'static str> {
    match model {
        WeatherForecastModel::Auto => None,
        WeatherForecastModel::GfsSeamless => Some("gfs_seamless"),
        WeatherForecastModel::EcmwfIfs025 => Some("ecmwf_ifs025"),
        WeatherForecastModel::IconSeamless => Some("icon_seamless"),
        WeatherForecastModel::UkmoSeamless => Some("ukmo_seamless"),
    }
}

/// Indica se um `feature_code` GeoNames do Open-Meteo Geocoding representa localidade habitada (cidade/bairro) em vez de divisão administrativa (`ADM1` estado / `PCLI` país).
///
/// # Parâmetros
/// - `feature_code`: código opcional extraído do JSON de geocoding do Open-Meteo (entrada).
///
/// # Retorno
/// `true` para cidades, vilas e localidades povoadas (`PPL*`); `false` para regiões administrativas puras.
pub fn is_populated_geocoding_feature(feature_code: Option<&str>) -> bool {
    let Some(code) = feature_code.map(str::trim).filter(|c| !c.is_empty()) else {
        return true;
    };
    !matches!(
        code.to_ascii_uppercase().as_str(),
        "ADM1" | "ADM1H" | "ADM2" | "ADM2H" | "ADM3" | "PCLI" | "PCLD" | "PCLF" | "PCLS" | "TERR" | "CONT" | "RGN" | "AREA"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classify_wmo_distinguishes_day_and_night_and_storms() {
        assert_eq!(classify_wmo_code(0, true), (WeatherConditionKind::ClearDay, "Céu limpo"));
        assert_eq!(classify_wmo_code(0, false), (WeatherConditionKind::ClearNight, "Noite limpa"));
        assert_eq!(classify_wmo_code(63, true), (WeatherConditionKind::Rain, "Chuva"));
        assert_eq!(classify_wmo_code(95, true), (WeatherConditionKind::Storm, "Tempestade"));
    }

    #[test]
    fn sanitize_city_query_rejects_urls_and_controls() {
        assert!(sanitize_city_query("a").is_err());
        assert!(sanitize_city_query("https://evil.test").is_err());
        assert!(sanitize_city_query("São\nPaulo").is_err());
        assert_eq!(sanitize_city_query("  São   Paulo  ").unwrap(), "São Paulo");
    }

    #[test]
    fn assemble_weather_snapshot_formats_daylight_hourly_and_daily_pt() {
        let loc = WeatherLocation {
            mode: WeatherLocationMode::Auto,
            name: "São Paulo".to_owned(),
            region: "SP".to_owned(),
            country_code: "BR".to_owned(),
            latitude: -23.55,
            longitude: -46.63,
        };
        let hourly: Vec<RawHourlySample> = (10..24)
            .map(|h| RawHourlySample {
                iso_time: format!("2026-11-17T{:02}:00", h),
                temp_c: 20.0 + (h as f64 - 12.0) * 0.5,
                wmo_code: if h < 18 { 2 } else { 61 },
                precip_prob: if h < 18 { 15.0 } else { 70.0 },
            })
            .collect();
        let daily = vec![
            RawDailySample {
                iso_date: "2026-11-17".to_owned(),
                wmo_code: 2,
                temp_min_c: 17.4,
                temp_max_c: 26.8,
                wind_max_kmh: 14.2,
                precip_prob_max: 25.0,
                sunrise_iso: "2026-11-17T05:14".to_owned(),
                sunset_iso: "2026-11-17T18:32".to_owned(),
                uv_index_max: Some(6.4),
            },
            RawDailySample {
                iso_date: "2026-11-18".to_owned(),
                wmo_code: 63,
                temp_min_c: 18.0,
                temp_max_c: 23.0,
                wind_max_kmh: 19.0,
                precip_prob_max: 85.0,
                sunrise_iso: "2026-11-18T05:14".to_owned(),
                sunset_iso: "2026-11-18T18:33".to_owned(),
                uv_index_max: None,
            },
        ];

        let snap = assemble_weather_snapshot(
            loc,
            1_794_930_000_000,
            "2026-11-17T12:00",
            24.4,
            25.1,
            62.0,
            11.4,
            Some(20.0),
            2,
            true,
            &hourly,
            &daily,
        );

        assert_eq!(snap.status, WeatherLoadStatus::Ready);
        assert_eq!(snap.current_temp_c, 24);
        assert_eq!(snap.high_temp_c, 27);
        assert_eq!(snap.low_temp_c, 17);
        assert_eq!(snap.daylight_label, "13h 18m");
        assert_eq!(snap.uv_index_max, Some(6.4));
        assert!(snap.rain_prob_available);
        assert_eq!(snap.hourly.len(), 6);
        assert_eq!(snap.hourly[0].time_label, "12h");
        assert_eq!(snap.hourly[5].time_label, "22h");
        assert_eq!(snap.daily[0].day_label, "Hoje");
        assert_eq!(snap.daily[1].day_label, "Qua");
    }

    #[test]
    fn espera_cresce_a_cada_falha_e_o_motivo_vira_texto() {
        assert_eq!(weather_retry_delay_ms(0), 15_000);
        assert_eq!(weather_retry_delay_ms(3), 120_000);
        assert_eq!(weather_retry_delay_ms(400), 900_000);
        assert_eq!(weather_problem_label(None), "Buscando a previsão");
        assert_eq!(weather_problem_label(Some("weather_location_unavailable")), "Escolha a cidade");
        assert_eq!(weather_problem_label(Some("weather_http_send_failed")), "Clima sem resposta");
        assert_eq!(temperature_in_unit(24, "fahrenheit"), 75);
        assert_eq!(temperature_in_unit(-10, "fahrenheit"), 14);
        assert_eq!(temperature_in_unit(24, "celsius"), 24);
    }

    #[test]
    fn modelos_open_meteo_unidades_e_filtro_feature_code_funcionam() {
        assert_eq!(parse_temperature_unit("fahrenheit"), WeatherTemperatureUnit::Fahrenheit);
        assert_eq!(parse_temperature_unit("outro"), WeatherTemperatureUnit::Celsius);
        assert_eq!(temperature_unit_to_str(WeatherTemperatureUnit::Fahrenheit), "fahrenheit");

        assert_eq!(parse_forecast_model("ecmwf_ifs025"), WeatherForecastModel::EcmwfIfs025);
        assert_eq!(parse_forecast_model("gfs_seamless"), WeatherForecastModel::GfsSeamless);
        assert_eq!(parse_forecast_model("icon_seamless"), WeatherForecastModel::IconSeamless);
        assert_eq!(parse_forecast_model("ukmo_seamless"), WeatherForecastModel::UkmoSeamless);
        assert_eq!(parse_forecast_model(""), WeatherForecastModel::Auto);
        assert_eq!(open_meteo_model_query_param(WeatherForecastModel::Auto), None);
        assert_eq!(
            open_meteo_model_query_param(WeatherForecastModel::EcmwfIfs025),
            Some("ecmwf_ifs025")
        );

        assert!(is_populated_geocoding_feature(Some("PPL")));
        assert!(is_populated_geocoding_feature(Some("PPLC")));
        assert!(!is_populated_geocoding_feature(Some("ADM1")));
        assert!(!is_populated_geocoding_feature(Some("PCLI")));
    }
}
