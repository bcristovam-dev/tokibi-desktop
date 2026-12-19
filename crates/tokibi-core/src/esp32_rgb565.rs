//! Renderizador determinístico `480×320 RGB565` (Little-Endian) e protocolo de pacotes `TKB1`
//! para a placa externa `Tokibi ESP32-S3 (3,5")` sobre Serial COM ou TCP LAN (`Onda 2 Frente 3`).

use std::fmt::Write as _;

use crate::esp32_board::board_json_for_esp32;
use tokibi_contracts::gadgets_hub::{
    GadgetsLiveCompanionAnimV1, GadgetsLiveSignalsV1, GadgetsPageV1, GadgetsPersistedConfigV1,
    GadgetsSystemTelemetryV1, GadgetsWidgetPlacementV1,
};

/// Largura fixa da tela do módulo `ESP32-S3 3,5"` em pixels.
pub const ESP32_SCREEN_WIDTH: u16 = 480;
/// Altura fixa da tela do módulo `ESP32-S3 3,5"` em pixels.
pub const ESP32_SCREEN_HEIGHT: u16 = 320;
/// Tamanho exato em bytes de um quadro cheio `480×320 RGB565` (`2` bytes/pixel = `307.200` B).
pub const ESP32_FRAMEBUFFER_BYTES: usize =
    (ESP32_SCREEN_WIDTH as usize) * (ESP32_SCREEN_HEIGHT as usize) * 2;
/// Magic bytes de 4 octetos identificando o enquadramento binário seguro `Tokibi Bridge v1`.
pub const ESP32_WIRE_MAGIC: &[u8; 4] = b"TKB1";
/// Tipo de pacote `0x01`: quadro completo `480×320 RGB565` Little-Endian.
pub const ESP32_PKT_RGB565_FULL: u8 = 0x01;
/// Tipo de pacote `0x03`: carga compacta JSON para firmware com renderização local/sprite pack.
pub const ESP32_PKT_STATE_JSON: u8 = 0x03;

/// Converte componentes R/G/B (`0..=255`) para palavra `RGB565` padrão de displays SPI/PSRAM ESP32.
///
/// # Parâmetros
/// - `r`: canal vermelho `8` bits (entrada).
/// - `g`: canal verde `8` bits (entrada).
/// - `b`: canal azul `8` bits (entrada).
///
/// # Retorno
/// Inteiro `u16` no formato `RRRRR GGGGGG BBBBB`.
pub fn rgb888_to_rgb565(r: u8, g: u8, b: u8) -> u16 {
    ((u16::from(r) & 0xF8) << 8) | ((u16::from(g) & 0xFC) << 3) | (u16::from(b) >> 3)
}

/// Converte cor hexadecimal `#RRGGBB` para `RGB565` aplicando fallback seguro se o valor for inválido.
///
/// # Parâmetros
/// - `hex`: texto `#RRGGBB` opcional vindo da UI ou tema (entrada).
/// - `fallback`: palavra `RGB565` aplicada caso `hex` não esteja bem formado (entrada).
pub fn hex_to_rgb565(hex: &str, fallback: u16) -> u16 {
    let clean = hex.trim().strip_prefix('#').unwrap_or(hex.trim());
    if clean.len() != 6 || !clean.chars().all(|c| c.is_ascii_hexdigit()) {
        return fallback;
    }
    let Ok(r) = u8::from_str_radix(&clean[0..2], 16) else {
        return fallback;
    };
    let Ok(g) = u8::from_str_radix(&clean[2..4], 16) else {
        return fallback;
    };
    let Ok(b) = u8::from_str_radix(&clean[4..6], 16) else {
        return fallback;
    };
    rgb888_to_rgb565(r, g, b)
}

/// Calcula checksum CRC-32 IEEE 802.3 (`0xEDB88320`) sem alocação ou dependência externa.
///
/// # Parâmetros
/// - `bytes`: fatia de carga binária transmitida ao dispositivo (entrada).
pub fn crc32_ieee(bytes: &[u8]) -> u32 {
    let mut crc: u32 = 0xFFFF_FFFF;
    // Percorre octeto a octeto aplicando polinômio reverso padrão IEEE 802.3.
    for &b in bytes {
        crc ^= u32::from(b);
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xEDB8_8320 & mask);
        }
    }
    !crc
}

/// Superfície de desenho em memória `480×320 RGB565 LE` para renderização nítida sem degradês ou antialiasing borrado.
struct Esp32Canvas {
    buf: Vec<u8>,
}

impl Esp32Canvas {
    /// Inicializa framebuffer `480×320` preenchido com uma cor sólida `RGB565`.
    fn new(bg: u16) -> Self {
        let lo = (bg & 0xFF) as u8;
        let hi = (bg >> 8) as u8;
        let mut buf = vec![0u8; ESP32_FRAMEBUFFER_BYTES];
        // Preenche todo o buffer com pares Little-Endian `[lo, hi]` sem ramificações internas.
        for chunk in buf.chunks_exact_mut(2) {
            chunk[0] = lo;
            chunk[1] = hi;
        }
        Self { buf }
    }

    /// Preenche retângulo sólido recortado nos limites do visor `480×320`.
    fn fill_rect(&mut self, x: i32, y: i32, w: i32, h: i32, color: u16) {
        let x0 = x.max(0);
        let y0 = y.max(0);
        let x1 = (x + w).min(i32::from(ESP32_SCREEN_WIDTH));
        let y1 = (y + h).min(i32::from(ESP32_SCREEN_HEIGHT));
        if x0 >= x1 || y0 >= y1 {
            return;
        }
        let lo = (color & 0xFF) as u8;
        let hi = (color >> 8) as u8;
        // Preenche linha por linha preservando bytes Little-Endian do pixel RGB565.
        for py in y0..y1 {
            let row_base = (py as usize) * (ESP32_SCREEN_WIDTH as usize) * 2;
            for px in x0..x1 {
                let idx = row_base + (px as usize) * 2;
                self.buf[idx] = lo;
                self.buf[idx + 1] = hi;
            }
        }
    }

    /// Desenha contorno retangular de 1 px sobre fundo OLED sólido.
    fn stroke_rect(&mut self, x: i32, y: i32, w: i32, h: i32, color: u16) {
        self.fill_rect(x, y, w, 1, color);
        self.fill_rect(x, y + h - 1, w, 1, color);
        self.fill_rect(x, y, 1, h, color);
        self.fill_rect(x + w - 1, y, 1, h, color);
    }

    /// Renderiza linha de texto escalada (`scale = 1|2|3`) com glifos crisp `5×7` normalizando acentos PT-BR.
    fn draw_text(&mut self, x: i32, y: i32, text: &str, color: u16, scale: i32) {
        let s = scale.max(1);
        let mut cursor_x = x;
        // Limita caracteres desenhados ao que cabe na largura horizontal `480px`.
        for raw_ch in text.chars() {
            if cursor_x >= i32::from(ESP32_SCREEN_WIDTH) - (5 * s) {
                break;
            }
            let ch = normalize_ascii_glyph_char(raw_ch);
            let cols = glyph_5x7_columns(ch);
            for (cx, &col_bits) in cols.iter().enumerate() {
                for cy in 0..7 {
                    if (col_bits >> cy) & 1 != 0 {
                        self.fill_rect(
                            cursor_x + (cx as i32) * s,
                            y + (cy as i32) * s,
                            s,
                            s,
                            color,
                        );
                    }
                }
            }
            cursor_x += 6 * s;
        }
    }
}

/// Normaliza letras acentuadas comuns do PT-BR para os glifos ASCII do rasterizador `5×7`.
fn normalize_ascii_glyph_char(ch: char) -> char {
    match ch {
        'á' | 'à' | 'ã' | 'â' | 'ä' => 'a',
        'Á' | 'À' | 'Ã' | 'Â' | 'Ä' => 'A',
        'é' | 'è' | 'ê' | 'ë' => 'e',
        'É' | 'È' | 'Ê' | 'Ë' => 'E',
        'í' | 'ì' | 'î' | 'ï' => 'i',
        'Í' | 'Ì' | 'Î' | 'Ï' => 'I',
        'ó' | 'ò' | 'õ' | 'ô' | 'ö' => 'o',
        'Ó' | 'Ò' | 'Õ' | 'Ô' | 'Ö' => 'O',
        'ú' | 'ù' | 'û' | 'ü' => 'u',
        'Ú' | 'Ù' | 'Û' | 'Ü' => 'U',
        'ç' => 'c',
        'Ç' => 'C',
        '°' => '*',
        '·' | '•' => '.',
        other if other.is_ascii() => other,
        _ => ' ',
    }
}

/// Tabela compacta de matriz `5×7` (5 colunas × 7 bits verticais LSB no topo) para rótulos `ESP32-S3`.
fn glyph_5x7_columns(ch: char) -> [u8; 5] {
    match ch.to_ascii_uppercase() {
        'A' => [0x7E, 0x09, 0x09, 0x09, 0x7E],
        'B' => [0x7F, 0x49, 0x49, 0x49, 0x36],
        'C' => [0x3E, 0x41, 0x41, 0x41, 0x22],
        'D' => [0x7F, 0x41, 0x41, 0x22, 0x1C],
        'E' => [0x7F, 0x49, 0x49, 0x49, 0x41],
        'F' => [0x7F, 0x09, 0x09, 0x09, 0x01],
        'G' => [0x3E, 0x41, 0x49, 0x49, 0x3A],
        'H' => [0x7F, 0x08, 0x08, 0x08, 0x7F],
        'I' => [0x00, 0x41, 0x7F, 0x41, 0x00],
        'J' => [0x20, 0x40, 0x41, 0x3F, 0x01],
        'K' => [0x7F, 0x08, 0x14, 0x22, 0x41],
        'L' => [0x7F, 0x40, 0x40, 0x40, 0x40],
        'M' => [0x7F, 0x02, 0x0C, 0x02, 0x7F],
        'N' => [0x7F, 0x04, 0x08, 0x10, 0x7F],
        'O' => [0x3E, 0x41, 0x41, 0x41, 0x3E],
        'P' => [0x7F, 0x09, 0x09, 0x09, 0x06],
        'Q' => [0x3E, 0x41, 0x51, 0x21, 0x5E],
        'R' => [0x7F, 0x09, 0x19, 0x29, 0x46],
        'S' => [0x46, 0x49, 0x49, 0x49, 0x31],
        'T' => [0x01, 0x01, 0x7F, 0x01, 0x01],
        'U' => [0x3F, 0x40, 0x40, 0x40, 0x3F],
        'V' => [0x1F, 0x20, 0x40, 0x20, 0x1F],
        'W' => [0x3F, 0x40, 0x38, 0x40, 0x3F],
        'X' => [0x63, 0x14, 0x08, 0x14, 0x63],
        'Y' => [0x07, 0x08, 0x70, 0x08, 0x07],
        'Z' => [0x61, 0x51, 0x49, 0x45, 0x43],
        '0' => [0x3E, 0x51, 0x49, 0x45, 0x3E],
        '1' => [0x00, 0x42, 0x7F, 0x40, 0x00],
        '2' => [0x42, 0x61, 0x51, 0x49, 0x46],
        '3' => [0x21, 0x41, 0x45, 0x4B, 0x31],
        '4' => [0x18, 0x14, 0x12, 0x7F, 0x10],
        '5' => [0x27, 0x45, 0x45, 0x45, 0x39],
        '6' => [0x3C, 0x4A, 0x49, 0x49, 0x30],
        '7' => [0x01, 0x71, 0x09, 0x05, 0x03],
        '8' => [0x36, 0x49, 0x49, 0x49, 0x36],
        '9' => [0x06, 0x49, 0x49, 0x29, 0x1E],
        ':' => [0x00, 0x36, 0x36, 0x00, 0x00],
        '.' => [0x00, 0x60, 0x60, 0x00, 0x00],
        ',' => [0x00, 0x50, 0x30, 0x00, 0x00],
        '-' => [0x08, 0x08, 0x08, 0x08, 0x08],
        '+' => [0x08, 0x08, 0x3E, 0x08, 0x08],
        '/' => [0x20, 0x10, 0x08, 0x04, 0x02],
        '%' => [0x23, 0x13, 0x08, 0x64, 0x62],
        '*' => [0x14, 0x08, 0x3E, 0x08, 0x14],
        '(' => [0x00, 0x1C, 0x22, 0x41, 0x00],
        ')' => [0x00, 0x41, 0x22, 0x1C, 0x00],
        '|' => [0x00, 0x00, 0x7F, 0x00, 0x00],
        '_' => [0x40, 0x40, 0x40, 0x40, 0x40],
        '!' => [0x00, 0x00, 0x5F, 0x00, 0x00],
        '?' => [0x02, 0x01, 0x51, 0x09, 0x06],
        '=' => [0x14, 0x14, 0x14, 0x14, 0x14],
        _ => [0x00, 0x00, 0x00, 0x00, 0x00],
    }
}

/// Blocos que a placa mostra: o layout próprio dela, em ordem de leitura; sem ele, os do celular.
///
/// # Parâmetros
/// - `page`: página com o layout do celular e, opcionalmente, o da placa (entrada).
///
/// # Retorno
/// Referências aos blocos na ordem em que preenchem os cartões da placa.
pub fn esp32_page_widgets(page: &GadgetsPageV1) -> Vec<&GadgetsWidgetPlacementV1> {
    if page.board_widgets.is_empty() {
        return page.widgets.iter().collect();
    }
    let mut ordered: Vec<&GadgetsWidgetPlacementV1> = page.board_widgets.iter().collect();
    ordered.sort_by_key(|w| (w.row, w.col));
    ordered
}

/// Resume um widget específico para o cartão compacto `480×320` do display `ESP32-S3`.
fn summarize_widget_for_esp32(
    w: &GadgetsWidgetPlacementV1,
    signals: &GadgetsLiveSignalsV1,
    system: &GadgetsSystemTelemetryV1,
    hhmm: &str,
) -> (String, String, u16) {
    let metric = w
        .options
        .get("metric")
        .map(String::as_str)
        .unwrap_or_default();
    let hint = format!("{} {} {} {metric}", w.id, w.title, w.sub).to_ascii_lowercase();
    let mint = rgb888_to_rgb565(0x2E, 0xE0, 0xB6);
    let lime = rgb888_to_rgb565(0x84, 0xCC, 0x16);
    let violet = rgb888_to_rgb565(0xA7, 0x8B, 0xFA);
    let amber = rgb888_to_rgb565(0xF5, 0x9E, 0x0B);
    let sky = rgb888_to_rgb565(0x38, 0xBD, 0xF8);

    match w.widget_type.as_str() {
        "stat" => {
            if hint.contains("gpu") {
                return ("GPU".to_owned(), format!("{}%", system.gpu_percent), lime);
            }
            if hint.contains("ram") || hint.contains("mem") {
                return (
                    "RAM".to_owned(),
                    format!("{}%", system.memory_used_percent),
                    violet,
                );
            }
            if hint.contains("rede") || hint.contains("net") {
                let val = if let Some(ms) = system.ping_ms.filter(|_| system.ping_ok) {
                    format!("{} KB/s {}ms", system.net_rx_kbps, ms)
                } else {
                    format!("{} KB/s", system.net_rx_kbps)
                };
                return ("REDE".to_owned(), val, amber);
            }
            if hint.contains("battery") || hint.contains("bateria") {
                let val = system
                    .battery_percent
                    .map_or_else(|| "--".to_owned(), |v| format!("{v}%"));
                return ("BATERIA".to_owned(), val, lime);
            }
            ("CPU".to_owned(), format!("{}%", system.cpu_percent), mint)
        }
        "clock" => ("HORA".to_owned(), hhmm.to_owned(), sky),
        "weather" | "forecast" => {
            let t = signals
                .weather_temp_c
                .map_or_else(|| "--*C".to_owned(), |v| format!("{v}*C"));
            (
                "CLIMA".to_owned(),
                format!("{t} {}", signals.weather_city),
                sky,
            )
        }
        "media" => {
            if let Some(game) = signals
                .steam_runtime
                .active_game
                .as_ref()
                .filter(|_| !signals.music_playing)
            {
                ("STEAM".to_owned(), game.title.clone(), mint)
            } else {
                (
                    "MIDIA".to_owned(),
                    if signals.music_playing {
                        signals.music_title.clone()
                    } else {
                        "Nada tocando".to_owned()
                    },
                    amber,
                )
            }
        }
        "steam-playing" => {
            if let Some(game) = signals.steam_runtime.active_game.as_ref() {
                let mins = game.session_sec / 60;
                (format!("STEAM {}m", mins), game.title.clone(), mint)
            } else if let Some(last) = signals.steam_runtime.recent_games.first() {
                ("STEAM".to_owned(), last.title.clone(), sky)
            } else {
                ("STEAM".to_owned(), "Sem jogo ativo".to_owned(), sky)
            }
        }
        "steam-library" => (
            "BIBLIOTECA".to_owned(),
            format!("{} jogos", signals.steam_runtime.installed_count),
            sky,
        ),
        "pomodoro" => (
            "FOCO".to_owned(),
            format!("{}s", signals.focus_remaining_sec),
            amber,
        ),
        "sessions" => (
            "AGENTES".to_owned(),
            format!(
                "{} atv {} esp",
                signals.dev_working_agents, signals.dev_waiting_agents
            ),
            amber,
        ),
        "volume" => (
            "AUDIO".to_owned(),
            if system.audio.master_muted {
                "MUDO".to_owned()
            } else {
                format!("{}%", system.audio.master_volume_percent)
            },
            mint,
        ),
        _ => (
            w.title.to_ascii_uppercase().chars().take(12).collect(),
            w.sub.chars().take(18).collect(),
            mint,
        ),
    }
}

/// Limite do payload JSON que o firmware do deck aceita.
const ESP32_MAX_JSON_BYTES: usize = 8_192;

/// Renderiza uma página do Hub em framebuffer determinístico `480×320 RGB565` (Little-Endian) para o `ESP32-S3`.
///
/// # Parâmetros
/// - `page`: página selecionada cujos widgets até 4 blocos preenchem a grade Bento (entrada).
/// - `config`: configuração persistida fornecendo tema OLED, cor de destaque e traje/personagem Companion (entrada).
/// - `signals`: sinais ao vivo de clima, foco, mídia e estado Companion `1:1` (entrada).
/// - `system`: telemetria Windows atual incluindo CPU/RAM/Rede/Ping (entrada).
/// - `hhmm`: relógio local `"HH:MM"` exibido no cabeçalho superior (entrada).
///
/// # Retorno
/// Buffer exato de `307.200` bytes (`480 * 320 * 2`) em ordem Little-Endian `RGB565`.
pub fn render_esp32_page_rgb565(
    page: &GadgetsPageV1,
    config: &GadgetsPersistedConfigV1,
    signals: &GadgetsLiveSignalsV1,
    system: &GadgetsSystemTelemetryV1,
    hhmm: &str,
) -> Vec<u8> {
    let display = &config.general.display;
    let bg = match display.theme.as_str() {
        "amoled" => rgb888_to_rgb565(0x00, 0x00, 0x00),
        "midnight" => rgb888_to_rgb565(0x07, 0x0B, 0x14),
        "graphite" => rgb888_to_rgb565(0x10, 0x13, 0x18),
        _ => rgb888_to_rgb565(0x05, 0x07, 0x0A),
    };
    let card_bg = rgb888_to_rgb565(0x0D, 0x11, 0x18);
    let border_dim = rgb888_to_rgb565(0x22, 0x2B, 0x38);
    let txt_hi = rgb888_to_rgb565(0xEE, 0xF2, 0xF6);
    let txt_dim = rgb888_to_rgb565(0x8A, 0x94, 0xA3);
    let accent = hex_to_rgb565(&display.accent, rgb888_to_rgb565(0x2E, 0xE0, 0xB6));

    let mut canvas = Esp32Canvas::new(bg);

    // Filete OLED superior + barra de cabeçalho compacta (`0..52 px`)
    canvas.fill_rect(0, 0, i32::from(ESP32_SCREEN_WIDTH), 3, accent);
    canvas.draw_text(14, 14, hhmm, txt_hi, 3);
    canvas.draw_text(124, 18, &page.name.to_ascii_uppercase(), accent, 2);
    let top_stats = format!(
        "CPU {}%  RAM {}%",
        system.cpu_percent, system.memory_used_percent
    );
    canvas.draw_text(308, 22, &top_stats, txt_dim, 1);

    // 4 slots de cartões Bento à esquerda (`312 px`)
    let card_coords = [
        (14, 54, 148, 108),
        (170, 54, 148, 108),
        (14, 170, 148, 108),
        (170, 170, 148, 108),
    ];
    let board = esp32_page_widgets(page);
    for (idx, &(cx, cy, cw, ch)) in card_coords.iter().enumerate() {
        canvas.fill_rect(cx, cy, cw, ch, card_bg);
        canvas.stroke_rect(cx, cy, cw, ch, border_dim);
        canvas.fill_rect(cx, cy, cw, 2, accent);
        if let Some(&w) = board.get(idx) {
            let (lbl, val, color) = summarize_widget_for_esp32(w, signals, system, hhmm);
            canvas.fill_rect(cx, cy, cw, 2, color);
            canvas.draw_text(cx + 10, cy + 12, &lbl, color, 1);
            let value_scale = if val.len() <= 7 { 2 } else { 1 };
            canvas.draw_text(cx + 10, cy + 44, &val, txt_hi, value_scale);
            canvas.draw_text(cx + 10, cy + 84, &w.sub, txt_dim, 1);
        } else {
            canvas.draw_text(cx + 10, cy + 12, "VAZIO", txt_dim, 1);
            canvas.draw_text(cx + 10, cy + 48, "--", txt_dim, 2);
        }
    }

    // Painel Companion 1:1 à direita (`328..466`)
    canvas.fill_rect(328, 54, 138, 224, card_bg);
    canvas.stroke_rect(328, 54, 138, 224, accent);
    canvas.draw_text(338, 66, "TOKIBI 1:1", accent, 1);
    let anim_label = companion_anim_code(signals.companion_anim);
    canvas.draw_text(
        338,
        86,
        &signals.companion_badge.to_ascii_uppercase(),
        txt_hi,
        1,
    );

    // Emblema pixelado 1:1 no traje ativo (sem degradê)
    let outfit_rgb = match config.general.companion.outfit_id.as_str() {
        "musgo_relicario" => rgb888_to_rgb565(0x40, 0xD6, 0x7E),
        "obsidiana_arcana" => rgb888_to_rgb565(0xB2, 0x80, 0xFF),
        "carmesim_forja" => rgb888_to_rgb565(0xF0, 0x6C, 0x4E),
        _ => rgb888_to_rgb565(0xF4, 0xA8, 0x3E),
    };
    canvas.fill_rect(368, 114, 58, 58, rgb888_to_rgb565(0x07, 0x0A, 0x0F));
    canvas.stroke_rect(368, 114, 58, 58, outfit_rgb);
    canvas.fill_rect(384, 128, 26, 20, outfit_rgb);
    canvas.fill_rect(390, 135, 5, 5, bg);
    canvas.fill_rect(400, 135, 5, 5, bg);
    canvas.fill_rect(388, 150, 18, 12, accent);
    canvas.draw_text(338, 192, &format!("ANIM: {anim_label}"), txt_dim, 1);
    canvas.draw_text(
        338,
        212,
        &format!("TRAJE: {}", config.general.companion.outfit_id),
        txt_dim,
        1,
    );

    // Barra de rodapé telemetria
    canvas.fill_rect(14, 286, 452, 24, card_bg);
    canvas.stroke_rect(14, 286, 452, 24, border_dim);
    let ping_str = system
        .ping_ms
        .filter(|_| system.ping_ok)
        .map_or_else(|| "PING --".to_owned(), |ms| format!("PING {ms}MS"));
    let footer = format!(
        "REDE {}K  {}  {} ",
        system.net_rx_kbps, ping_str, signals.weather_city
    );
    canvas.draw_text(22, 294, &footer, txt_dim, 1);

    debug_assert_eq!(canvas.buf.len(), ESP32_FRAMEBUFFER_BYTES);
    canvas.buf
}

/// Mapeia enum fechado do Companion para etiqueta curta maiúscula compatível com protocolo ESP32.
fn companion_anim_code(anim: GadgetsLiveCompanionAnimV1) -> &'static str {
    match anim {
        GadgetsLiveCompanionAnimV1::Idle => "IDLE",
        GadgetsLiveCompanionAnimV1::Dancing => "DANCING",
        GadgetsLiveCompanionAnimV1::Focus => "FOCUS",
        GadgetsLiveCompanionAnimV1::Warning => "WARNING",
        GadgetsLiveCompanionAnimV1::Cast => "CAST",
        GadgetsLiveCompanionAnimV1::Sleeping => "SLEEP",
    }
}

/// Empacota quadro `RGB565 480×320` ou estado JSON compacto com cabeçalho `TKB1` e CRC-32 verificável.
///
/// # Parâmetros
/// - `frame_format`: modo fechado `"rgb565_full"` (307.200 B + cabeçalho) ou `"state_json"` (entrada).
/// - `page`: página alvo exibida na placa `ESP32-S3` (entrada).
/// - `config`: configuração completa do Hub para tema/traje (entrada).
/// - `signals`: sinais ao vivo de clima, foco, mídia e Companion (entrada).
/// - `system`: telemetria nativa Windows atual (entrada).
/// - `hhmm`: hora local formatada `"HH:MM"` (entrada).
///
/// # Retorno
/// Vetor binário pronto para gravação direta em Porta Serial COM ou Socket TCP LAN, com `TKB1` + CRC-32 IEEE.
pub fn build_esp32_wire_packet(
    frame_format: &str,
    page: &GadgetsPageV1,
    config: &GadgetsPersistedConfigV1,
    signals: &GadgetsLiveSignalsV1,
    system: &GadgetsSystemTelemetryV1,
    hhmm: &str,
) -> Result<Vec<u8>, &'static str> {
    let outfit_idx: u8 = match config.general.companion.outfit_id.as_str() {
        "musgo_relicario" => 0,
        "obsidiana_arcana" => 1,
        "marfim_solar" => 2,
        "carmesim_forja" => 3,
        _ => 0,
    };
    let anim_idx: u8 = match signals.companion_anim {
        GadgetsLiveCompanionAnimV1::Idle => 0,
        GadgetsLiveCompanionAnimV1::Dancing => 1,
        GadgetsLiveCompanionAnimV1::Focus => 2,
        GadgetsLiveCompanionAnimV1::Warning => 3,
        GadgetsLiveCompanionAnimV1::Cast => 4,
        GadgetsLiveCompanionAnimV1::Sleeping => 5,
    };

    if frame_format.trim().eq_ignore_ascii_case("state_json") {
        let mut json_buf = String::with_capacity(512);
        json_buf.push('{');
        json_buf.push_str("\"clock\":");
        push_json_string(&mut json_buf, hhmm);
        json_buf.push_str(",\"pageId\":");
        push_json_string(&mut json_buf, &page.id);
        json_buf.push_str(",\"pageName\":");
        // Nome só com o que a fonte da placa desenha, e o emoji vira o nome de um ícone desenhado por ela.
        push_json_string(&mut json_buf, &crate::esp32_board::esp32_page_title(&page.name));
        json_buf.push_str(",\"pageIcon\":");
        push_json_string(&mut json_buf, crate::esp32_board::esp32_page_icon_code(&page.icon, &page.name));
        json_buf.push_str(",\"companionAnim\":");
        push_json_string(&mut json_buf, companion_anim_code(signals.companion_anim));
        json_buf.push_str(",\"companionBadge\":");
        push_json_string(&mut json_buf, &signals.companion_badge);
        json_buf.push_str(",\"outfitId\":");
        push_json_string(&mut json_buf, &config.general.companion.outfit_id);
        json_buf.push_str(",\"theme\":");
        push_json_string(&mut json_buf, &config.general.display.theme);
        json_buf.push_str(",\"accent\":");
        push_json_string(&mut json_buf, &config.general.display.accent);
        let _ = write!(
            json_buf,
            ",\"cpuPercent\":{},\"memoryUsedPercent\":{},\"netRxKbps\":{}",
            system.cpu_percent, system.memory_used_percent, system.net_rx_kbps
        );
        push_json_opt_display(&mut json_buf, ",\"pingMs\":", system.ping_ms);
        push_json_opt_display(&mut json_buf, ",\"weatherTempC\":", signals.weather_temp_c);
        json_buf.push_str(",\"weatherCity\":");
        push_json_string(&mut json_buf, &signals.weather_city);
        // Página da placa vai em `board`; os cartões simples ficam para páginas do celular.
        let board_index = config.board_pages.iter().position(|p| p.id == page.id);
        let uses_board = board_index.is_some()
            || config.board_pages.is_empty()
            || !page.board_widgets.is_empty();
        json_buf.push_str(",\"widgets\":[");
        // Loop sobre até `6` widgets da página ativa serializando o resumo seguro em JSON compacto para ESP32.
        let simple = if uses_board {
            Vec::new()
        } else {
            esp32_page_widgets(page)
        };
        for (idx, w) in simple.into_iter().take(6).enumerate() {
            if idx > 0 {
                json_buf.push(',');
            }
            let (lbl, val, _) = summarize_widget_for_esp32(w, signals, system, hhmm);
            json_buf.push_str("{\"id\":");
            push_json_string(&mut json_buf, &w.id);
            json_buf.push_str(",\"type\":");
            push_json_string(&mut json_buf, &w.widget_type);
            json_buf.push_str(",\"label\":");
            push_json_string(&mut json_buf, &lbl);
            json_buf.push_str(",\"value\":");
            push_json_string(&mut json_buf, &val);
            json_buf.push('}');
        }
        json_buf.push(']');
        if uses_board {
            let _ = write!(
                json_buf,
                ",\"pageIndex\":{},\"pageCount\":{},\"board\":",
                board_index.unwrap_or(0),
                config.board_pages.len()
            );
            let remaining = config.general.ai.quota_display != "used";
            let mut board = board_json_for_esp32(page, signals, system, hhmm, remaining, &config.shortcuts, true);
            if json_buf.len() + board.len() + 1 > ESP32_MAX_JSON_BYTES {
                board = board_json_for_esp32(page, signals, system, hhmm, remaining, &config.shortcuts, false);
            }
            json_buf.push_str(&board);
        }
        json_buf.push('}');
        let payload = json_buf.into_bytes();
        let crc = crc32_ieee(&payload);
        let len_u32 = u32::try_from(payload.len()).map_err(|_| "esp32_packet_too_large")?;
        let mut out = Vec::with_capacity(19 + payload.len());
        out.extend_from_slice(ESP32_WIRE_MAGIC);
        out.push(ESP32_PKT_STATE_JSON);
        out.extend_from_slice(&ESP32_SCREEN_WIDTH.to_le_bytes());
        out.extend_from_slice(&ESP32_SCREEN_HEIGHT.to_le_bytes());
        out.push(outfit_idx);
        out.push(anim_idx);
        out.extend_from_slice(&len_u32.to_le_bytes());
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&payload);
        return Ok(out);
    }

    let fb = render_esp32_page_rgb565(page, config, signals, system, hhmm);
    let crc = crc32_ieee(&fb);
    let len_u32 = u32::try_from(fb.len()).map_err(|_| "esp32_packet_too_large")?;
    let mut out = Vec::with_capacity(19 + fb.len());
    out.extend_from_slice(ESP32_WIRE_MAGIC);
    out.push(ESP32_PKT_RGB565_FULL);
    out.extend_from_slice(&ESP32_SCREEN_WIDTH.to_le_bytes());
    out.extend_from_slice(&ESP32_SCREEN_HEIGHT.to_le_bytes());
    out.push(outfit_idx);
    out.push(anim_idx);
    out.extend_from_slice(&len_u32.to_le_bytes());
    out.extend_from_slice(&crc.to_le_bytes());
    out.extend_from_slice(&fb);
    Ok(out)
}

/// Escapa e acrescenta uma string JSON com aspas no buffer de saída do ESP32 sem depender de crate JSON externo.
/// @param out Buffer UTF-8 mutável de saída (entrada/saída).
/// @param raw Texto arbitrário a serializar entre aspas JSON (entrada).
pub(crate) fn push_json_string(out: &mut String, raw: &str) {
    out.push('"');
    // Loop pelos caracteres UTF-8 escapando aspas, barras e caracteres de controle ASCII `< 0x20`.
    for ch in raw.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

/// Acrescenta par JSON opcional formatável via `Display` (`Some(v)` ou `null`), evitando duplicação entre tipos numéricos.
fn push_json_opt_display<T: std::fmt::Display>(
    out: &mut String,
    key_prefix: &str,
    value: Option<T>,
) {
    out.push_str(key_prefix);
    match value {
        Some(n) => {
            let _ = write!(out, "{n}");
        }
        None => out.push_str("null"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gadgets_hub::default_gadgets_config;
    use tokibi_contracts::gadgets_hub::GadgetsBoardPageV1;

    #[test]
    fn renderer_esp32_gera_framebuffer_480x320_rgb565_e_pacote_tkb1_com_crc32() {
        let cfg = default_gadgets_config();
        let signals = GadgetsLiveSignalsV1::default();
        let system = GadgetsSystemTelemetryV1 {
            cpu_percent: 37,
            memory_used_percent: 58,
            net_rx_kbps: 192,
            ping_ms: Some(14),
            ping_ok: true,
            ..Default::default()
        };
        let pkt = build_esp32_wire_packet(
            "rgb565_full",
            &cfg.pages[0],
            &cfg,
            &signals,
            &system,
            "20:55",
        )
        .expect("pacote RGB565 deve montar");

        assert_eq!(&pkt[0..4], b"TKB1");
        assert_eq!(pkt[4], ESP32_PKT_RGB565_FULL);
        assert_eq!(u16::from_le_bytes([pkt[5], pkt[6]]), 480);
        assert_eq!(u16::from_le_bytes([pkt[7], pkt[8]]), 320);
        let payload_len = u32::from_le_bytes([pkt[11], pkt[12], pkt[13], pkt[14]]) as usize;
        assert_eq!(payload_len, ESP32_FRAMEBUFFER_BYTES);
        assert_eq!(pkt.len(), 19 + ESP32_FRAMEBUFFER_BYTES);
        let expected_crc = u32::from_le_bytes([pkt[15], pkt[16], pkt[17], pkt[18]]);
        assert_eq!(crc32_ieee(&pkt[19..]), expected_crc);

        let json_pkt = build_esp32_wire_packet(
            "state_json",
            &cfg.pages[0],
            &cfg,
            &signals,
            &system,
            "20:55",
        )
        .expect("pacote state_json deve montar");
        assert_eq!(&json_pkt[0..4], b"TKB1");
        assert_eq!(json_pkt[4], ESP32_PKT_STATE_JSON);
        let j_crc = u32::from_le_bytes([json_pkt[15], json_pkt[16], json_pkt[17], json_pkt[18]]);
        assert_eq!(crc32_ieee(&json_pkt[19..]), j_crc);
    }

    #[test]
    fn layout_da_placa_vai_no_pacote_com_posicao_e_tamanho() {
        let cfg = default_gadgets_config();
        let mut page = cfg.pages[0].clone();
        let mut block = page.widgets[0].clone();
        block.widget_type = "weather".to_owned();
        (block.col, block.row, block.w, block.h) = (1, 0, 2, 2);
        page.board_widgets = vec![block; 1];
        let signals = GadgetsLiveSignalsV1::default();
        let system = GadgetsSystemTelemetryV1::default();
        let pkt = build_esp32_wire_packet("state_json", &page, &cfg, &signals, &system, "12:00")
            .expect("pacote state_json deve montar");
        let json = std::str::from_utf8(&pkt[19..]).expect("JSON em UTF-8");

        assert!(json.contains("\"board\":[{\"k\":\"weather\",\"c\":1,\"r\":0,\"w\":2,\"h\":2"));
        assert!(json.len() <= ESP32_MAX_JSON_BYTES);
    }

    #[test]
    fn pagina_da_placa_leva_posicao_na_lista_e_cartoes_ricos() {
        let mut cfg = default_gadgets_config();
        let types = [
            "media", "clock", "stat", "meters", "quotas", "sessions", "forecast", "calendar",
            "volume", "pomodoro", "chart", "gpu",
        ];
        let widgets = types
            .iter()
            .enumerate()
            .map(|(i, t)| {
                let mut w = cfg.pages[0].widgets[0].clone();
                w.id = format!("b{i}");
                w.widget_type = (*t).to_owned();
                (w.col, w.row, w.w, w.h) = ((i % 4) as u8, (i / 4) as u8, 1, 1);
                w
            })
            .collect();
        cfg.board_pages = vec![
            GadgetsBoardPageV1 {
                id: "um".into(),
                name: "Um".into(),
                icon: String::new(),
                board_widgets: Vec::new(),
            },
            GadgetsBoardPageV1 {
                id: "dois".into(),
                name: "Dois".into(),
                icon: "🎮".into(),
                board_widgets: widgets,
            },
        ];
        let mut page = cfg.pages[0].clone();
        page.id = "dois".into();
        page.name = "🎮 Dois".into();
        page.icon = "🎮".into();
        page.board_widgets = cfg.board_pages[1].board_widgets.clone();
        let signals = GadgetsLiveSignalsV1 {
            local_date: "2026-12-17".into(),
            music_playing: true,
            music_title: "Mendonça pede vista".into(),
            music_artwork_data_url: Some("data:image/jpeg;base64,AAAA".into()),
            music_dur_sec: Some(180),
            ..Default::default()
        };
        let system = GadgetsSystemTelemetryV1 {
            cpu_history: vec![40; 60],
            gpu_history: vec![10; 60],
            net_history_kbps: vec![900; 60],
            ..Default::default()
        };
        let pkt = build_esp32_wire_packet("state_json", &page, &cfg, &signals, &system, "12:00")
            .expect("pacote");
        let json = std::str::from_utf8(&pkt[19..]).expect("JSON em UTF-8");
        assert!(json.contains("\"pageIndex\":1,\"pageCount\":2"));
        assert!(json.contains("Qui, 17 dez"));
        assert!(json.contains("\"g\":"));
        assert!(json.contains("\"widgets\":[]"));
        assert!(json.contains("\"pageName\":\"Dois\",\"pageIcon\":\"game\""));
        assert!(json.len() <= ESP32_MAX_JSON_BYTES, "{}", json.len());
        println!("{json}");
    }
}
