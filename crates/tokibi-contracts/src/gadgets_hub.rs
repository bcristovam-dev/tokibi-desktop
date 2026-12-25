use crate::weather::{WeatherDailyPoint, WeatherHourlyPoint};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Identificador estável do contrato versionado do módulo Tokibi Gadgets Hub.
pub const GADGETS_HUB_CONTRACT_ID: &str = "tokibi.gadgets.hub";
/// Versão atual do esquema compartilhado entre Core, Tauri e frontend.
pub const GADGETS_HUB_SCHEMA_VERSION: u16 = 1;
/// Nome do evento emitido quando o snapshot completo do Hub muda no backend Rust.
pub const GADGETS_HUB_STATE_EVENT: &str = "tokibi-gadgets-hub-state";
/// Identificador do contrato isolado de reprodução consumido pelas superfícies do dock.
pub const GADGETS_MEDIA_PLAYBACK_CONTRACT_ID: &str = "tokibi.gadgets.media-playback";
/// Versão atual do recorte de reprodução usado pelo dock.
pub const GADGETS_MEDIA_PLAYBACK_SCHEMA_VERSION: u16 = 1;
/// Evento direcionado ao dock com somente o estado de mídia selecionado pelo backend.
pub const GADGETS_MEDIA_PLAYBACK_STATE_EVENT: &str = "tokibi-gadgets-media-playback-state";
/// Nome do evento leve emitido a cada ciclo do coletor nativo Windows (`Onda 2`) quando a aba está ativa.
pub const GADGETS_TELEMETRY_EVENT: &str = "tokibi-gadgets-telemetry";
/// Quantidade máxima de pontos mantidos em memória no histórico rolante de gráficos (`36` amostras).
pub const GADGETS_TELEMETRY_HISTORY_LEN: usize = 36;

/// Quantidade fixa de colunas da grade principal Mobile (`12×6`).
pub const GADGETS_GRID_COLS: u8 = 12;
/// Quantidade fixa de linhas da grade principal Mobile (`12×6`).
pub const GADGETS_GRID_ROWS: u8 = 6;
/// Limite defensivo de páginas configuráveis no Hub para evitar abuso de armazenamento.
pub const GADGETS_MAX_PAGES: usize = 24;
/// Limite defensivo de widgets simultâneos em uma página `12×6`.
pub const GADGETS_MAX_WIDGETS_PER_PAGE: usize = 32;
/// Colunas da grade própria da placa `ESP32-S3` (`480×320`).
pub const GADGETS_BOARD_COLS: u8 = 4;
/// Linhas da grade própria da placa `ESP32-S3`.
pub const GADGETS_BOARD_ROWS: u8 = 3;
/// Limite de blocos no layout da placa (grade `4×3` cheia).
pub const GADGETS_MAX_BOARD_WIDGETS: usize = 12;
/// Limite defensivo de atalhos cadastrados no Control Deck do Hub.
pub const GADGETS_MAX_SHORTCUTS: usize = 48;
/// Limite defensivo de regras de automação cadastradas no Hub.
pub const GADGETS_MAX_RULES: usize = 48;
/// Limite defensivo de valores push e notificações em memória para a UI.
pub const GADGETS_MAX_RUNTIME_ITEMS: usize = 32;
/// Limite máximo aceito para leitura/escrita do arquivo `hub-config-v1.json` (`256 KiB`).
pub const GADGETS_MAX_CONFIG_BYTES: usize = 262_144;
/// Teto estrito do corpo aceito pelo servidor HTTP/HTTPS de webhooks (`16 KiB`).
pub const GADGETS_WEBHOOK_MAX_BODY_BYTES: usize = 16_384;

/// Posicionamento do Companion Tokibi `1:1` dentro de cada página do dispositivo móvel.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum GadgetsCompanionModeV1 {
    /// Ancorado em escala `1:1` (`68×68 px`) no vão livre da página inicial ou tela compatível.
    Anchored,
    /// Flutuante discreto (`56×56 px`) no canto inferior direito sem ocupar células da grade.
    Corner,
    /// Oculto na página (recomendado em grades densas como `Cotas IA` ou `Processos`).
    #[default]
    Hidden,
}

/// Tipo fechado de ação permitida ao cadastrar ou editar um atalho no PC.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum GadgetsShortcutActionV1 {
    /// Executa um identificador de programa ou ação interna allowlisted no Windows.
    #[default]
    Program,
    /// Abre URL validada em navegador padrão (`https://`, `http://` ou `tokibi://`).
    Url,
    /// Ação ou rotina pré-definida não-arbitrária verificada no backend.
    Command,
    /// Sequência fechada de teclas ou alternância lógica no próprio Hub.
    Macro,
}

/// Ação executada quando uma regra `Quando → Então` é satisfeita no avaliador.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum GadgetsRuleActionKindV1 {
    /// Alterna o dispositivo para a página indicada em `page_id`.
    #[default]
    Goto,
    /// Publica notificação local estruturada para a central e dispositivo.
    Notify,
    /// Publica um valor nomeado no mapa de pushes locais (`/api/push/<key>`).
    Push,
    /// Solicita execução validada de um `shortcut_id` cadastrado.
    Shortcut,
}

/// Dispositivo de destino pareado ou simulado no configurador `Tokibi Gadgets`.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum GadgetsDeviceKindV1 {
    /// Tela paisagem Android com grade responsiva `12×6`.
    #[default]
    Android12x6,
    /// Dispositivo embarcado `ESP32-S3` (`480×320 RGB565`).
    Esp32S3,
}

/// Estado animado resultante do resolvedor reativo do Companion `1:1` no Hub.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum GadgetsLiveCompanionAnimV1 {
    /// Estado calmo padrão segurando a chama esmeralda (`"Pronto"`).
    #[default]
    Idle,
    /// Animado acompanhando música ativa (`"Dançando ♪"`).
    Dancing,
    /// Postura concentrada durante Foco + Pomodoro (`"Em foco"`).
    Focus,
    /// Alerta visual quando sessão de IA ou regra aguarda interação (`"IA aguardando"`).
    Warning,
    /// Pulso de interação ao toque (`"Magia ao toque!"`).
    Cast,
    /// Descanso noturno ativo (`"Descanso"`).
    Sleeping,
}

/// Widget posicionado dentro de uma grade `12×6` com opções fechadas chave→texto.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsWidgetPlacementV1 {
    /// Identificador único dentro da página (`w1`, `q1`, etc.).
    pub id: String,
    /// Tipo canônico pertencente ao catálogo oficial dos `132` widgets.
    #[serde(rename = "type")]
    pub widget_type: String,
    /// Rótulo curto exibido nos editores e cabeçalhos de card.
    pub title: String,
    /// Subtítulo contextual curto e sanitizado.
    pub sub: String,
    /// Coluna inicial zero-based na grade (`0..12`).
    pub col: u8,
    /// Linha inicial zero-based na grade (`0..6`).
    pub row: u8,
    /// Largura ocupada em células (`1..=12`, respeitando `col + w <= 12`).
    pub w: u8,
    /// Altura ocupada em células (`1..=6`, respeitando `row + h <= 6`).
    pub h: u8,
    /// Mapa limitado de opções serializadas como texto plano sem segredos.
    #[serde(default)]
    pub options: BTreeMap<String, String>,
}

/// Definição persistida de uma página do painel móvel / embarcado no Tokibi Gadgets.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsPageV1 {
    /// Identificador estável ASCII em minúsculas da página (`home`, `quotas`, etc.).
    pub id: String,
    /// Nome exibido ao usuário no menu e cápsula da prévia.
    pub name: String,
    /// Símbolo curto (emoji/sigla limitada) exibido no seletor de página.
    pub icon: String,
    /// Define se a página participa da rotação exibida nos dispositivos.
    pub shown: bool,
    /// Política de retorno automático à página inicial (`"default"`, `"30"`, `"180"`, `"never"`).
    pub idle_return: String,
    /// Modo de presença do Companion `1:1` nesta página.
    #[serde(default)]
    pub companion_mode: GadgetsCompanionModeV1,
    /// Lista ordenada de widgets validados sem sobreposição na grade `12×6`.
    pub widgets: Vec<GadgetsWidgetPlacementV1>,
    /// Layout próprio da placa `ESP32-S3` em grade `4×3`; vazio = a placa usa os blocos do celular.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub board_widgets: Vec<GadgetsWidgetPlacementV1>,
}

/// Tecla programável do Stream Deck local com execução permitida apenas por `id` cadastrado no PC.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsShortcutV1 {
    /// Identificador ASCII seguro enviado pelo dispositivo ao acionar a tecla.
    pub id: String,
    /// Rótulo exibido na tecla do Deck.
    pub label: String,
    /// Chave do ícone vetorial interno selecionado.
    pub icon: String,
    /// Cor hexadecimal sanitizada `#RRGGBB` da borda/acento da tecla.
    pub color: String,
    /// Tipo fechado de ação no host Windows.
    pub action: GadgetsShortcutActionV1,
    /// Destino ou identificador allowlisted no computador (nunca exposto a terceiros via rede).
    pub target: String,
    /// Argumentos opcionais limitados para ações elegíveis.
    #[serde(default)]
    pub args: String,
    /// Pasta de trabalho opcional validada localmente.
    #[serde(default)]
    pub cwd: String,
    /// Indica se a tecla opera em alternância liga/desliga.
    #[serde(default)]
    pub toggle: bool,
    /// Estado visual ligado/desligado para teclas `toggle`.
    #[serde(default)]
    pub active: bool,
    /// ID opcional de outro atalho acionado por toque prolongado.
    #[serde(default)]
    pub long_press_id: String,
}

/// Regra local `Quando → Então` avaliada pelo Core sem conceder acesso arbitrário a shell.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsRuleV1 {
    /// Identificador único estável (`r1`, `r2`, ...).
    pub id: String,
    /// Nome legível da automação (obrigatório quando ativa ou salva).
    pub name: String,
    /// Indica se a regra está habilitada para avaliação.
    pub enabled: bool,
    /// Gatilho local monitorado (`session-waiting`, `media-playing`, `push`, etc.).
    pub when: String,
    /// Filtro textual sanitizado (provedor, projeto ou chave de webhook).
    #[serde(default)]
    pub match_expr: String,
    /// Operador de comparação opcional para webhooks (`eq`, `gt`, `lt`, `stale`, etc.).
    #[serde(default)]
    pub op: String,
    /// Argumento de comparação ou segundos de estagnação (`stale`).
    #[serde(default)]
    pub arg: String,
    /// Duração mínima em segundos de condição contínua antes de disparar (`0..=3600`).
    #[serde(default)]
    pub for_sec: u32,
    /// Ação executada quando todas as condições forem atendidas.
    pub then: GadgetsRuleActionKindV1,
    /// Página alvo quando `then == Goto`.
    #[serde(default)]
    pub page_id: String,
    /// Atalho alvo quando `then == Shortcut`.
    #[serde(default)]
    pub shortcut_id: String,
    /// Chave alvo quando `then == Push`.
    #[serde(default)]
    pub push_key: String,
    /// Valor publicado quando `then == Push`.
    #[serde(default)]
    pub push_value: String,
    /// Mensagem curta sanitizada quando `then == Notify`.
    #[serde(default)]
    pub text: String,
    /// Severidade da notificação (`"info"`, `"warn"`, `"error"`, `"ok"`).
    #[serde(default)]
    pub level: String,
    /// Quando `true`, mantém a ação apenas enquanto o gatilho estiver ativo.
    #[serde(default)]
    pub while_active: bool,
    /// Dias da semana permitidos (`"mon,tue,..."` ou vazio para todos).
    #[serde(default)]
    pub days: String,
    /// Janela horária `"HH:MM-HH:MM"` opcional.
    #[serde(default)]
    pub during: String,
    /// Intervalo mínimo de descanso em minutos entre disparos (`0..=1440`).
    #[serde(default)]
    pub cooldown_min: u32,
    /// Prioridade relativa (`1..=9`).
    #[serde(default)]
    pub priority: u8,
    /// Contagem regressiva opcional em segundos na tela do telefone (`0..=30`).
    #[serde(default)]
    pub countdown_sec: Option<u32>,
}

/// Preferências de espelhamento do Companion Tokibi `1:1` para Android e ESP32-S3.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsCompanionSyncConfigV1 {
    /// Personagem espelhado (`tokibi_maguinho`, `tokibi_v5`, `tokibi_pearl`, `tokibi_obsidian`).
    pub character_id: String,
    /// Traje CLUT do Maguinho (`marfim_solar`, `musgo_relicario`, `obsidiana_arcana`, `carmesim_forja`).
    pub outfit_id: String,
    /// Habilita animação `dancing` quando há reprodução de música no PC.
    pub react_music: bool,
    /// Habilita estado `warning` quando uma sessão ou regra de IA aguarda resposta.
    pub react_ai: bool,
    /// Habilita postura `focus` quando a página ou módulo de Foco estiver ativo.
    pub react_focus: bool,
}

impl Default for GadgetsCompanionSyncConfigV1 {
    fn default() -> Self {
        Self {
            character_id: "tokibi_maguinho".to_owned(),
            outfit_id: "marfim_solar".to_owned(),
            react_music: true,
            react_ai: true,
            react_focus: true,
        }
    }
}

/// Preferências visuais, de tela, mudança de página e aparência global dos painéis conectados em `Geral`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsDisplayConfigV1 {
    /// ID da página inicial padrão.
    pub home_page: String,
    /// Segundos de ociosidade antes de retornar à página inicial (`0..=3600`, onde `0` desativa).
    pub idle_return_sec: u32,
    /// Segundos de contagem regressiva antes de trocar página por regra (`0..=30`).
    pub switch_countdown_sec: u32,
    /// Raio base legado dos cantos das cartas e tela (`0..=24` px).
    pub corner_radius: u8,
    /// Deslocamento sutil de pixels anti burn-in OLED.
    pub burn_in_shift: bool,
    /// Exibição de segundos no relógio principal.
    pub show_seconds: bool,
    /// Formato 12 horas (`false` = 24h padrão).
    pub hour12: bool,
    /// Estilo da barra de páginas (`"dots"`, `"auto"` ou `"bar"`).
    pub page_bar: String,
    /// Posição da barra de páginas no painel (`"bottom"`, `"left"` ou `"right"`).
    pub page_bar_side: String,
    /// Superfície configurada (`"inherit"`, `"original"`, `"rounded"`, `"flat"`, `"content"`, `"seamless"`).
    pub surface: String,
    /// Família tipográfica (`"original"`, `"sans"`, `"rounded"`, `"condensed"`, `"serif"`, `"mono"`).
    pub font: String,
    /// Cor hexadecimal de destaque `#RRGGBB`.
    pub accent: String,
    /// Sobrescrita opcional de tamanho de fonte base em px (`10..=24`; `None` = herdar).
    pub font_size: Option<u8>,
    /// Sobrescrita opcional de raio das cartas em px (`0..=24`; `None` = herdar).
    pub radius: Option<u8>,
    /// Sobrescrita opcional de espaçamento entre widgets em px (`0..=24`; `None` = herdar).
    pub widget_gap: Option<u8>,
    /// Sobrescrita opcional de padding interno de widget em px (`0..=24`; `None` = herdar).
    pub widget_padding: Option<u8>,
    /// Sobrescrita opcional de padding da página em px (`0..=32`; `None` = herdar).
    pub page_padding: Option<u8>,
    /// Página alvo exibida na pré-visualização rápida a partir da aba `Aparência global` (`""` = página atual).
    pub preview_page_id: String,
    /// Estilo de borda global das cartas (`"original"`, `"hairline"`, `"accent"`, `"none"`).
    pub border: String,
    /// Estilo de sombra das cartas (`"original"`, `"none"`, `"soft"`).
    pub shadow: String,
    /// Idioma dos rótulos do dispositivo/pré-visualização (`"pt-BR"` ou `"en"`).
    pub language: String,
    /// Tema base de fundo (`"default"`, `"amoled"`, `"midnight"`, `"graphite"`).
    pub theme: String,
    /// Orientação preferida do visor (`"landscape"`, `"portrait"`, `"auto"`).
    pub orientation: String,
    /// Tinge sutilmente o fundo conforme a arte do player de música/brush ativo.
    pub art_tint: bool,
    /// Resposta tátil ao toque nos cartões interativos do dispositivo.
    pub vibrate: bool,
    /// Exibe aviso curto ao encerrar cronômetros/ações na tela.
    pub finish_toast: bool,
    /// Usa teclas físicas de volume para navegação ou áudio no dispositivo pareado.
    pub volume_keys: bool,
    /// Ajuste automático de brilho via sensor de luminosidade do dispositivo.
    pub auto_brightness: bool,
    /// Entra em modo noturno automaticamente quando o ambiente escurecer.
    pub night_when_dark: bool,
    /// Entra em modo noturno se o PC ficar inacessível na rede local.
    pub night_when_unreachable: bool,
    /// Acorda o visor por proximidade (ondas/ToF ou sensor frontal).
    pub proximity_wake: bool,
    /// Mantém controles de reprodução no topo em vez da barra inferior.
    pub controls_top: bool,
    /// Minutos de espera antes de entrar em noturno quando PC estiver offline (`1..=30`).
    pub unreachable_night_delay_min: u8,
    /// Minutos até esmaecer tela por ociosidade (`0..=1440`, `0` desativa).
    pub idle_dim_min: u16,
    /// Janela de tolerância em segundos após toque humano antes de regras retomarem controle (`0..=600`).
    pub touch_grace_sec: u16,
    /// Tempo mínimo de permanência em uma página antes de outra regra assumir (`0..=600`).
    pub min_dwell_sec: u16,
    /// Duração máxima do bloqueio manual em minutos ao segurar na página (`0..=1440`).
    pub hold_max_min: u16,
    /// Brilho alvo percentual durante o Modo Noturno (`1..=30`).
    pub night_brightness_percent: u8,
}

impl Default for GadgetsDisplayConfigV1 {
    fn default() -> Self {
        Self {
            home_page: "home".to_owned(),
            idle_return_sec: 90,
            switch_countdown_sec: 3,
            corner_radius: 14,
            burn_in_shift: true,
            show_seconds: true,
            hour12: false,
            page_bar: "dots".to_owned(),
            page_bar_side: "bottom".to_owned(),
            surface: "inherit".to_owned(),
            font: "original".to_owned(),
            accent: "#2ee0b6".to_owned(),
            font_size: None,
            radius: None,
            widget_gap: None,
            widget_padding: None,
            page_padding: None,
            preview_page_id: String::new(),
            border: "original".to_owned(),
            shadow: "original".to_owned(),
            language: "pt-BR".to_owned(),
            theme: "default".to_owned(),
            orientation: "landscape".to_owned(),
            art_tint: true,
            vibrate: true,
            finish_toast: true,
            volume_keys: false,
            auto_brightness: false,
            night_when_dark: false,
            night_when_unreachable: false,
            proximity_wake: true,
            controls_top: false,
            unreachable_night_delay_min: 2,
            idle_dim_min: 0,
            touch_grace_sec: 20,
            min_dwell_sec: 15,
            hold_max_min: 30,
            night_brightness_percent: 8,
        }
    }
}

/// Cadastro não-sensível de um dispositivo pareado exibido em `Geral › Telefones & ESP32-S3`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsDeviceTargetV1 {
    /// Identificador único local do destino.
    pub id: String,
    /// Nome amigável definido pelo usuário.
    pub name: String,
    /// Tipo do dispositivo (`android12x6` ou `esp32_s3`).
    pub kind: GadgetsDeviceKindV1,
    /// Descrição curta do transporte configurado (`"Wi-Fi TLS · WebView"`, `"COM4 / Wi-Fi"`).
    pub link_label: String,
    /// Indica se páginas ocultas também ficam acessíveis no dispositivo selecionado.
    pub show_all_pages: bool,
}

/// Preferências de Clima & Modelo Open-Meteo configuradas em `Geral › Clima` sem segredos.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsWeatherConfigV1 {
    /// Modo de resolução geográfica (`"auto"` por IP ou `"manual"` por cidade/coordenadas exatas).
    pub mode: String,
    /// Nome curto exibido nos widgets e na barra do relógio.
    pub city: String,
    /// Estado, província ou divisão administrativa curta opcional.
    pub region: String,
    /// Código ISO curto do país (`BR`, `US`, etc.).
    pub country_code: String,
    /// Latitude geográfica validada em graus decimais (`-90..=90`).
    pub latitude: f64,
    /// Longitude geográfica validada em graus decimais (`-180..=180`).
    pub longitude: f64,
    /// Unidade térmica de exibição (`"celsius"` ou `"fahrenheit"`).
    pub temperature_unit: String,
    /// Modelo numérico consultado no Open-Meteo (`"auto"`, `"gfs_seamless"`, `"ecmwf_ifs025"`, `"icon_seamless"`, `"ukmo_seamless"`).
    pub forecast_model: String,
}

impl Default for GadgetsWeatherConfigV1 {
    fn default() -> Self {
        Self {
            mode: "auto".to_owned(),
            city: "São Paulo".to_owned(),
            region: String::new(),
            country_code: "BR".to_owned(),
            latitude: -23.547,
            longitude: -46.636,
            temperature_unit: "celsius".to_owned(),
            forecast_model: "auto".to_owned(),
        }
    }
}

/// Preferências de Ping e filtro de adaptadores de rede configuráveis em `Geral › Ping`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsPingConfigV1 {
    /// Hostname ou endereço IP consultado periodicamente (`""` desativa a medição de ping).
    pub host: String,
    /// Identificadores (`luid:<hex>`) ou nomes exatos selecionados manualmente (`[]` = automático).
    pub selected_adapters: Vec<String>,
}

impl Default for GadgetsPingConfigV1 {
    fn default() -> Self {
        Self {
            host: "1.1.1.1".to_owned(),
            selected_adapters: Vec::new(),
        }
    }
}

/// Preferências das pontes físicas e LAN dos dispositivos externos (`Android 12×6` via ADB e `ESP32-S3` via Serial/Wi-Fi).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsConnectionConfigV1 {
    /// Caminho opcional do executável `adb.exe` (`""` aciona detecção automática no Windows).
    pub adb_path: String,
    /// Serial ADB alvo selecionado pelo usuário (`""` utiliza o primeiro aparelho online autorizado).
    pub selected_adb_serial: String,
    /// Porta encaminhada via `adb reverse` (`0` acompanha `webhookPort`, padrão `9475`).
    pub adb_reverse_port: u16,
    /// Quando `true`, solicita abertura da URL local `http://127.0.0.1:<porta>/` após parear via ADB.
    pub adb_auto_open_url: bool,
    /// Transporte selecionado para o `ESP32-S3` (`"auto"`, `"serial"` ou `"wifi"`).
    pub esp32_transport: String,
    /// Porta serial Windows escolhida para o `ESP32-S3` (`""` = autoselecionar primeira porta ou `"COM4"`).
    pub esp32_serial_port: String,
    /// Velocidade serial allowlisted em bps (`115200`, `460800`, `921600`, `1500000`, `2000000`).
    pub esp32_baud_rate: u32,
    /// Hostname ou IPv4 LAN do `ESP32-S3` quando utilizado via Wi-Fi TCP (`""` desativado).
    pub esp32_wifi_host: String,
    /// Porta TCP de destino do listener `RGB565`/estado no firmware `ESP32-S3` (`1024..=65535`).
    pub esp32_wifi_port: u16,
    /// Formato de pacote enviado ao `ESP32-S3` (`"rgb565_full"` = framebuffer 480×320 ou `"state_json"`).
    pub esp32_frame_format: String,
}

impl Default for GadgetsConnectionConfigV1 {
    fn default() -> Self {
        Self {
            adb_path: String::new(),
            selected_adb_serial: String::new(),
            adb_reverse_port: 0,
            adb_auto_open_url: false,
            esp32_transport: "auto".to_owned(),
            esp32_serial_port: String::new(),
            esp32_baud_rate: 921_600,
            esp32_wifi_host: String::new(),
            esp32_wifi_port: 8_765,
            esp32_frame_format: "rgb565_full".to_owned(),
        }
    }
}

/// Preferências de monitoramento de cotas de IA, sessões CLI/Desktop e resumo GitHub (`Gadgets › Geral › IA`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsAiConfigV1 {
    /// Habilita leitura de estado/cotas locais e hooks opt-in do Claude Code.
    pub claude_enabled: bool,
    /// Habilita leitura de cotas ao vivo e sessões do Codex CLI / Desktop.
    pub codex_enabled: bool,
    /// Habilita visualização dedicada de status/conta ChatGPT vinculada ao ecossistema Codex/OAuth.
    pub chatgpt_enabled: bool,
    /// Habilita coleta local de sessões e status-line opt-in do Antigravity.
    pub antigravity_enabled: bool,
    /// Habilita resumo GitHub (`@usuario`, pedidos de revisão e PRs com CI) via `gh` CLI autenticado.
    pub github_enabled: bool,
    /// Modo de exibição principal dos anéis de cota (`"remaining"` = restante %, `"used"` = usado %).
    pub quota_display: String,
}

impl Default for GadgetsAiConfigV1 {
    fn default() -> Self {
        Self {
            claude_enabled: true,
            codex_enabled: true,
            chatgpt_enabled: true,
            antigravity_enabled: true,
            github_enabled: true,
            quota_display: "remaining".to_owned(),
        }
    }
}

/// Bloco de configurações gerais persistidas do módulo `Gadgets` sem segredos em texto plano.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsGeneralConfigV1 {
    /// Preferências de tela, relógio, mudança de página e aparência global.
    pub display: GadgetsDisplayConfigV1,
    /// Espelhamento e reações do Companion `1:1`.
    pub companion: GadgetsCompanionSyncConfigV1,
    /// Preferências de Clima (cidade, coordenadas, unidade e modelo Open-Meteo) sincronizadas com o módulo Clima.
    #[serde(default)]
    pub weather: GadgetsWeatherConfigV1,
    /// Preferências de destino de Ping e adaptadores de rede filtrados.
    #[serde(default)]
    pub ping: GadgetsPingConfigV1,
    /// Preferências das bridges físicas ADB e Serial / Wi-Fi RGB565 (`Onda 2 Frente 3`).
    #[serde(default)]
    pub connection: GadgetsConnectionConfigV1,
    /// Preferências dos provedores de IA, GitHub e exibição de cotas em `Gadgets › Geral`.
    #[serde(default)]
    pub ai: GadgetsAiConfigV1,
    /// Lista limitada de destinos configurados (Celular Android / ESP32-S3).
    pub devices: Vec<GadgetsDeviceTargetV1>,
    /// Controla habilitação do acesso LAN TLS autenticado pelo token no Cofre.
    pub webhook_lan_enabled: bool,
    /// Porta local HTTPS configurada (`1024..=65535`).
    pub webhook_port: u16,
    /// Ativa janela automática de Modo Noturno.
    pub night_enabled: bool,
    /// Início do Modo Noturno no formato `"HH:MM"`.
    pub night_start: String,
    /// Fim do Modo Noturno no formato `"HH:MM"`.
    pub night_end: String,
    /// Opt-in explícito para encerrar processos (Onda 2/3).
    pub allow_process_kill_opt_in: bool,
    /// Opt-in explícito para ações de energia (Onda 3).
    pub allow_power_opt_in: bool,
    /// Opt-in explícito para controle de cursor/trackpad (Onda 3).
    pub allow_trackpad_opt_in: bool,
    /// Revisão interna dos padrões já aplicados ao `hub-config-v1.json` (`0` = legado pré-Calendário, `1` = com Calendário).
    #[serde(default)]
    pub seeded_defaults_rev: u8,
}

impl Default for GadgetsGeneralConfigV1 {
    fn default() -> Self {
        Self {
            display: GadgetsDisplayConfigV1::default(),
            companion: GadgetsCompanionSyncConfigV1::default(),
            weather: GadgetsWeatherConfigV1::default(),
            ping: GadgetsPingConfigV1::default(),
            connection: GadgetsConnectionConfigV1::default(),
            ai: GadgetsAiConfigV1::default(),
            devices: vec![
                GadgetsDeviceTargetV1 {
                    id: "android-wifi".to_owned(),
                    name: "Android Paisagem (12×6 OLED)".to_owned(),
                    kind: GadgetsDeviceKindV1::Android12x6,
                    link_label: "Onda 2 · Pareamento USB ADB / Wi-Fi TLS".to_owned(),
                    show_all_pages: true,
                },
                GadgetsDeviceTargetV1 {
                    id: "esp32-s3".to_owned(),
                    name: "Tokibi ESP32-S3 (3,5\" 480×320)".to_owned(),
                    kind: GadgetsDeviceKindV1::Esp32S3,
                    link_label: "Onda 2 · Bridge Serial / Wi-Fi RGB565".to_owned(),
                    show_all_pages: true,
                },
            ],
            webhook_lan_enabled: false,
            webhook_port: 9475,
            night_enabled: true,
            night_start: "00:30".to_owned(),
            night_end: "07:30".to_owned(),
            allow_process_kill_opt_in: false,
            allow_power_opt_in: false,
            allow_trackpad_opt_in: false,
            seeded_defaults_rev: 0,
        }
    }
}

/// Raiz persistida atomicamente em `%LOCALAPPDATA%\Tokibi\hub-config-v1.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsPersistedConfigV1 {
    /// Versão estrita do contrato (`GADGETS_HUB_SCHEMA_VERSION`).
    pub schema_version: u16,
    /// Páginas configuradas ordenadas pelo usuário (`1..=24`).
    pub pages: Vec<GadgetsPageV1>,
    /// Teclas programáveis cadastradas localmente para controle por ID.
    pub shortcuts: Vec<GadgetsShortcutV1>,
    /// Regras de automação local `Quando → Então`.
    pub rules: Vec<GadgetsRuleV1>,
    /// Preferências gerais sanitizadas sem tokens ou senhas.
    pub general: GadgetsGeneralConfigV1,
    /// Páginas próprias da placa `ESP32-S3`, separadas das páginas do celular.
    #[serde(default)]
    pub board_pages: Vec<GadgetsBoardPageV1>,
}

/// Página criada para a placa: nome e blocos na grade `4×3`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsBoardPageV1 {
    /// Identificador estável da página.
    pub id: String,
    /// Nome mostrado no alto da tela da placa (sem o emoji do começo, que vai em `icon`).
    pub name: String,
    /// Emoji da página, mostrado nas abas do app; a placa desenha um ícone parecido.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub icon: String,
    /// Blocos posicionados na grade da placa.
    #[serde(default)]
    pub board_widgets: Vec<GadgetsWidgetPlacementV1>,
}

/// Registro sanitizado de um valor empurrado para exibição no Hub e nos widgets `push`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsWebhookValueV1 {
    /// Chave estável (`demo`, `build`, `temperature`, ...).
    pub key: String,
    /// Representação textual segura e limitada do valor atual.
    pub value_display: String,
    /// Unidade opcional (`"%"`, `"°C"`, etc.).
    pub unit: String,
    /// Subtítulo curto contextual.
    pub sub: String,
    /// Nível visual fechado (`"ok"`, `"warn"`, `"error"`, `""`).
    pub level: String,
    /// Marca local formatada (`"DD/MM/YYYY HH:MM:SS"` ou similar).
    pub updated_at: String,
    /// Carimbo UNIX em segundos da última atualização para avaliar regras `stale`.
    #[serde(default)]
    pub updated_at_epoch: i64,
    /// Carimbo UNIX opcional de expiração (`?ttl=...`), após o qual o valor expira.
    #[serde(default)]
    pub expires_at_epoch: Option<i64>,
}

/// Estado observável do servidor HTTP loopback (`127.0.0.1`) e servidor HTTPS LAN TLS (`Onda 2 Frente 2`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsWebhookServerStatusV1 {
    /// `true` quando o listener HTTP loopback está ativo aguardando chamadas locais.
    pub loopback_active: bool,
    /// Porta TCP usada pelo listener loopback (`127.0.0.1:<port>`).
    pub loopback_port: u16,
    /// Código estável de falha caso o bind loopback não tenha sido possível.
    pub loopback_error: Option<String>,
    /// Espelha a opção `general.webhookLanEnabled` atualmente aplicada no servidor.
    pub lan_enabled: bool,
    /// `true` quando o listener HTTPS TLS LAN (`0.0.0.0:<port+1>`) está escutando.
    pub lan_active: bool,
    /// Porta TCP configurada para o listener HTTPS LAN (`webhook_port + 1`).
    pub lan_port: u16,
    /// Melhor IPv4 LAN local detectado para exibição/QR ou `"127.0.0.1"` como fallback.
    pub lan_host_ip: String,
    /// Impressão digital SHA-256 do certificado autoassinado X.509 (`AA:BB:...`) quando LAN ativa.
    pub lan_cert_fingerprint: String,
    /// Código estável de falha caso o listener HTTPS LAN falhe ao inicializar TLS ou bind.
    pub lan_error: Option<String>,
    /// ID da página atualmente focalizada via `/api/goto/<id>` ou estado padrão do Hub.
    pub active_page_id: String,
    /// Quantidade acumulada de requisições aceitas desde a inicialização do processo.
    pub requests_accepted: u64,
    /// Quantidade acumulada de requisições rejeitadas (auth inválida, rota desconhecida ou payload excedido).
    pub requests_rejected: u64,
    /// Resumo sanitizado da última rota atendida (nunca inclui token ou conteúdo sensível).
    pub last_event_label: String,
}

impl Default for GadgetsWebhookServerStatusV1 {
    fn default() -> Self {
        Self {
            loopback_active: false,
            loopback_port: 9475,
            loopback_error: None,
            lan_enabled: false,
            lan_active: false,
            lan_port: 9476,
            lan_host_ip: "127.0.0.1".to_owned(),
            lan_cert_fingerprint: String::new(),
            lan_error: None,
            active_page_id: "home".to_owned(),
            requests_accepted: 0,
            requests_rejected: 0,
            last_event_label: String::new(),
        }
    }
}

/// Linha individual de letra de música sincronizada (LRC) ou texto plano sanitizada (`Onda 2`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsLyricLineV1 {
    /// Carimbo de tempo opcional em milissegundos desde o início da faixa (`None` para letra sem timestamps).
    pub time_ms: Option<u32>,
    /// Verso curto sanitizado em texto plano.
    pub text: String,
}

/// Resumo seguro de uma sessão SMTC do Windows enumerada para troca rápida no widget `media-sources` (`Onda 2`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsMediaSessionInfoV1 {
    /// Identificador curto estável derivado do `SourceAppUserModelId` (`spotify`, `edge_0`, ...).
    pub id: String,
    /// Nome legível curto da origem ou navegador.
    pub app_name: String,
    /// Identificador de provedor normalizado (`spotify`, `prime_video`, `chrome`, `edge`, ...).
    pub provider: String,
    /// Título curto da mídia ativa nesse player.
    pub title: String,
    /// Artista ou canal curto quando informado.
    pub artist: String,
    /// `true` se esta sessão está em reprodução no momento.
    pub playing: bool,
    /// `true` quando esta sessão é o alvo atualmente controlado pelo Control Deck.
    pub selected: bool,
    /// Posição atual em segundos, quando o player informa.
    pub pos_sec: Option<u32>,
    /// Duração em segundos, quando o player informa.
    pub dur_sec: Option<u32>,
    /// O player aceita tocar ou pausar.
    pub can_play_pause: bool,
    /// O player aceita avançar de faixa.
    pub can_next: bool,
    /// O player aceita voltar de faixa.
    pub can_prev: bool,
    /// O player aceita mudar a posição.
    pub can_seek: bool,
    /// O player aceita ligar e desligar o modo aleatório.
    pub can_shuffle: bool,
    /// O player aceita trocar o modo de repetição.
    pub can_repeat: bool,
    /// Modo aleatório, quando o player informa.
    pub shuffle: Option<bool>,
    /// Repetição: `"none"`, `"track"`, `"list"` ou vazio quando o player não informa.
    pub repeat: String,
}

/// Fonte efetiva do estado de reprodução compartilhado com o dock e o Mobile.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum GadgetsMediaPlaybackSourceV1 {
    /// Reprodução ativa hospedada no módulo Música do Tokibi.
    TokibiMusic,
    /// Sessão global observada pelo Windows SMTC.
    WindowsSmtc,
    /// Metadados em cache sem sessão de mídia controlável ativa.
    LastKnown,
    /// Nenhuma fonte de mídia tem uma faixa ou sessão disponível.
    #[default]
    None,
}

/// Recorte versionado de reprodução global, sem configuração do Hub nem telemetria não relacionada.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsMediaPlaybackStateV1 {
    /// Identificador fixo deste contrato de transporte.
    pub contract: String,
    /// Versão fechada deste recorte de estado.
    pub schema_version: u16,
    /// Revisão monotônica que permite descartar snapshots atrasados no renderer.
    pub state_revision: u64,
    /// Fonte escolhida pelo backend segundo a precedência de reprodução atual.
    pub source: GadgetsMediaPlaybackSourceV1,
    /// Indica se a sessão selecionada está tocando.
    pub is_playing: bool,
    /// Título curto e sanitizado da mídia atual.
    pub title: String,
    /// Artista, canal ou subtítulo curto sanitizado.
    pub artist: String,
    /// Identificador curto normalizado do player ou aplicativo de origem.
    pub provider: String,
    /// Miniatura local validada em data URL, quando disponível.
    pub artwork_data_url: Option<String>,
    /// Posição aproximada da reprodução em segundos, quando informada.
    pub position_seconds: Option<u32>,
    /// Duração total em segundos, quando informada.
    pub duration_seconds: Option<u32>,
    /// Indica suporte a alternância entre reproduzir e pausar.
    pub can_play_pause: bool,
    /// Indica suporte a voltar para a faixa ou episódio anterior.
    pub can_previous: bool,
    /// Indica suporte a avançar para a próxima faixa ou episódio.
    pub can_next: bool,
    /// Indica suporte a busca na timeline.
    pub can_seek: bool,
    /// Estado de reprodução aleatória reportado pela sessão SMTC, quando suportado.
    pub shuffle_enabled: Option<bool>,
    /// Modo de repetição reportado pela sessão SMTC.
    pub repeat_mode: String,
}

/// Modo de vídeo detectado no Windows para exibição e seleção rápida de perfis em `display-profiles` (`Onda 2`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsDisplayModeV1 {
    /// Identificador curto do monitor (`disp_0`, `disp_1`, ...).
    pub monitor_id: String,
    /// Nome curto sanitizado do visor ou placa.
    pub name: String,
    /// Largura atual em pixels (`ex.: 1920`).
    pub width: u32,
    /// Altura atual em pixels (`ex.: 1080`).
    pub height: u32,
    /// Taxa de atualização vertical atual em Hz (`ex.: 144`).
    pub refresh_hz: u32,
    /// `true` quando é a tela principal do Windows.
    pub primary: bool,
}

/// Estado ao vivo de tarefa de build/teste ou servidor local allowlisted (`task-runner` / `dev-servers`, `Onda 2`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsDeckTaskStatusV1 {
    /// Identificador fechado da tarefa ou servidor allowlisted (`tokibi_core_test`, `mobile_bundle`, ...).
    pub id: String,
    /// Rótulo curto exibido no cartão do Deck.
    pub label: String,
    /// Categoria fechada (`"task"` para tarefa pontual ou `"server"` para serviço contínuo).
    pub kind: String,
    /// Estado atual (`"idle"`, `"running"`, `"succeeded"`, `"failed"`).
    pub status: String,
    /// Resumo curto seguro do último resultado ou porta (`"0 erros"`, `"HTTP :9475"`, ...).
    pub summary: String,
    /// Porta TCP opcional observada quando `kind == "server"`.
    pub port: Option<u16>,
    /// `true` quando está em execução ativa no momento.
    pub active: bool,
}

/// Bateria de um aparelho sem fio conectado ao PC (`batteries`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsDeviceBatteryV1 {
    /// Nome curto do aparelho.
    pub name: String,
    /// Carga (`0..=100`).
    pub percent: u8,
}

/// Notificação recente exibida no widget `Notificações` (`inbox`) e testes locais de Webhook.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsNotificationItemV1 {
    /// Título curto limitado.
    pub title: String,
    /// Corpo resumido sem HTML ou segredos.
    pub text: String,
    /// Nível visual fechado (`"ok"`, `"warn"`, `"error"`, `"info"`).
    pub level: String,
    /// Carimbo de horário local legível (`"HH:MM:SS"`).
    pub at: String,
}

/// Notícia ou artigo mostrado nos cartões Hacker News e Feeds.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsWebArticleV1 {
    pub title: String,
    /// Endereço `https`, ou vazio quando o artigo não pode ser aberto.
    pub url: String,
    /// Publicação em segundos UNIX; `0` quando a fonte não informa.
    pub epoch: i64,
    pub points: Option<u32>,
    pub comments: Option<u32>,
}

/// Moeda digital com preço e tendência de sete dias.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsWebCoinV1 {
    pub id: String,
    /// Moeda do preço (`brl`, `usd` ou `eur`).
    pub currency: String,
    pub symbol: String,
    pub name: String,
    pub price: f64,
    pub change_percent: Option<f64>,
    pub history: Vec<f64>,
}

/// Feed RSS ou Atom consultado para um cartão.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsWebFeedV1 {
    pub url: String,
    pub title: String,
    pub status: String,
    pub items: Vec<GadgetsWebArticleV1>,
}

/// Script autorizado neste PC. O caminho e o conteúdo não saem do host.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsPcScriptV1 {
    pub id: String,
    pub label: String,
    /// `idle`, `running`, `ok`, `failed`, `timeout`, `changed` ou `missing`.
    pub status: String,
    /// Saída da última execução, só dos scripts usados por um cartão com o controle ligado.
    pub output: String,
    /// Fim da última execução, em segundos UNIX, ou zero.
    pub ran_at: i64,
}

/// Trecho de texto guardado neste PC. O texto não sai do host.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsPcSnippetV1 {
    pub id: String,
    pub label: String,
}

/// Entidade do Home Assistant escolhida em um cartão.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsHaEntityV1 {
    /// Código como `light.sala`.
    pub id: String,
    pub state: String,
    pub unit: String,
    /// Ligado, aberto, destrancado ou em uso.
    pub on: bool,
    /// Brilho, velocidade ou abertura de 0 a 100, quando a entidade informa.
    pub percent: Option<u8>,
}

/// Aparelhos e serviços da rede local usados pelos cartões.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsDeviceStateV1 {
    /// Nome deste PC, mostrado no cartão Computadores.
    pub pc_name: String,
    /// `""`, `off` (não configurado), `loading`, `ready`, `auth` ou `error`.
    pub ha_status: String,
    pub entities: Vec<GadgetsHaEntityV1>,
    /// Última posição enviada por cada controle do Mixer externo, com a chave `cartão:posição`.
    pub faders: BTreeMap<String, u8>,
}

/// Amigo da Steam.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsSteamFriendV1 {
    /// Código próprio deste PC. O SteamID não sai do host.
    pub id: String,
    pub name: String,
    /// `ingame`, `online`, `busy`, `away` ou `offline`.
    pub state: String,
    pub game: String,
    /// Última vez online, ou zero quando a Steam não informa.
    pub last_seen_epoch: i64,
    /// Identificador do retrato na rota de imagens, vazio enquanto ele não chega.
    pub avatar: String,
    /// Endereço do retrato, usado só pelo host.
    #[serde(skip)]
    pub avatar_url: String,
}

/// Mudança percebida entre duas leituras.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsSteamEventV1 {
    pub epoch: i64,
    pub name: String,
    /// `start`, `stop`, `online` ou `offline`.
    pub kind: String,
    pub game: String,
}

/// Amigos da conta Steam conectada.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsSteamFriendsV1 {
    /// `""`, `off`, `loading`, `ready`, `auth`, `private` ou `error`.
    pub status: String,
    pub friends: Vec<GadgetsSteamFriendV1>,
    pub events: Vec<GadgetsSteamEventV1>,
    /// Totais de toda a lista, que pode ser maior que `friends`.
    pub online: u32,
    pub ingame: u32,
    pub total: u32,
}

/// Faixa de uma fila. `id` é o código usado para tocá-la.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsTrackV1 {
    pub id: String,
    pub title: String,
    pub artist: String,
}

/// Rádio tocada por este PC.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsRadioStateV1 {
    /// Estação escolhida, como `cartão:posição`.
    pub station: String,
    pub name: String,
    /// `""`, `loading`, `playing` ou `error`.
    pub status: String,
    pub volume: u8,
}

/// Fila do Spotify da conta conectada.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsSpotifyStateV1 {
    /// `""`, `off`, `loading`, `ready`, `auth`, `premium` ou `error`.
    pub status: String,
    pub current: Option<GadgetsTrackV1>,
    pub queue: Vec<GadgetsTrackV1>,
    /// A faixa atual está na biblioteca. `None` enquanto não se sabe.
    pub saved: Option<bool>,
}

/// Player ligado ao servidor Plex.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsPlexPlayerV1 {
    pub id: String,
    pub name: String,
    pub playing: bool,
    /// O player aceita comandos do servidor.
    pub remote: bool,
    /// Posição da faixa atual em `tracks`.
    pub position: usize,
    pub tracks: Vec<GadgetsTrackV1>,
}

/// Playlist do servidor Plex.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsPlexPlaylistV1 {
    pub id: String,
    pub title: String,
    /// `audio` ou `video`.
    pub kind: String,
    pub items: u32,
}

/// Servidor Plex conectado.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsPlexStateV1 {
    /// `""`, `off`, `loading`, `ready`, `auth` ou `error`.
    pub status: String,
    pub server: String,
    pub players: Vec<GadgetsPlexPlayerV1>,
    pub playlists: Vec<GadgetsPlexPlaylistV1>,
}

/// Rádio, Spotify, Plex e áudio do PC.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsMusicStateV1 {
    pub radio: GadgetsRadioStateV1,
    pub spotify: GadgetsSpotifyStateV1,
    pub plex: GadgetsPlexStateV1,
    /// Aparelhos que estão ouvindo o som deste PC.
    pub listeners: u32,
}

/// Container do Docker ou do Podman deste PC.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsContainerV1 {
    pub id: String,
    pub name: String,
    pub image: String,
    /// Projeto do Compose, ou vazio.
    pub project: String,
    pub running: bool,
    /// Situação escrita pelo Docker, como `Up 3 hours (healthy)`.
    pub detail: String,
    /// Uso de CPU em décimos de porcento. Só existe com o container ativo.
    pub cpu_tenths: Option<u32>,
    /// Memória em uso, como `120MiB`, ou vazio.
    pub memory: String,
}

/// Workflow do GitHub Actions escolhido em um cartão.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsWorkflowV1 {
    /// `dono/repo|arquivo.yml`.
    pub id: String,
    /// Última execução: `running`, `ok`, `failed`, `cancelled`, `none` ou `""`.
    pub status: String,
    pub branch: String,
    /// Início da última execução em segundos UNIX.
    pub epoch: i64,
}

/// Aplicativo do menu Iniciar. O endereço dele não sai do host.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsPcAppV1 {
    pub id: String,
    pub name: String,
}

/// Docker, workflows do GitHub e aplicativos do PC.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsToolStateV1 {
    /// `""`, `loading`, `ready`, `missing` (não instalado) ou `closed` (sem resposta).
    pub docker_status: String,
    pub containers: Vec<GadgetsContainerV1>,
    /// `""`, `loading`, `ready`, `missing`, `auth` (falta entrar), `disabled` ou `error`.
    pub github_status: String,
    pub workflows: Vec<GadgetsWorkflowV1>,
    pub apps: Vec<GadgetsPcAppV1>,
}

/// Ocorrência de um evento dos calendários ligados ao Painel.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsAgendaEventV1 {
    pub id: String,
    pub title: String,
    pub calendar: String,
    pub location: String,
    /// Início e fim em segundos UNIX.
    pub start: i64,
    pub end: i64,
    pub all_day: bool,
    /// Datas `AAAA-MM-DD` e horas `HH:MM` no fuso do PC. As horas ficam vazias em um evento de dia inteiro.
    pub day: String,
    pub time: String,
    pub end_day: String,
    pub end_time: String,
    /// O evento tem o endereço de uma reunião. O endereço fica no PC.
    pub link: bool,
}

/// Situação de uma conta ou cadastro na aba Conexões. Nenhum segredo ou endereço sai do host.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsConnectionV1 {
    /// `obs`, `discord`, `spotify`, `plex`, `steam`, `ha`, `cameras` ou `calendars`.
    pub id: String,
    /// Na lista: `off`, `saved` ou `error`. No teste: a situação devolvida pelo serviço.
    pub state: String,
    /// Complemento curto, como o nome do servidor ou a quantidade de itens.
    pub detail: String,
}

/// Calendário ligado ao Painel. O endereço não sai do host.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsAgendaCalendarV1 {
    pub id: String,
    pub name: String,
    /// `loading`, `ready` ou `error`.
    pub status: String,
}

/// Próximos eventos dos calendários ligados ao Painel.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsAgendaStateV1 {
    pub calendars: Vec<GadgetsAgendaCalendarV1>,
    pub events: Vec<GadgetsAgendaEventV1>,
}

/// Pessoa no canal de voz do Discord.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsDiscordMemberV1 {
    pub name: String,
    pub muted: bool,
    pub deafened: bool,
}

/// Canal de voz do Discord em que é possível entrar.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsDiscordChannelV1 {
    pub id: String,
    pub name: String,
    pub server: String,
}

/// Notificação recente do Discord.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsDiscordNoticeV1 {
    pub title: String,
    pub text: String,
    pub epoch: i64,
}

/// Estado do aplicativo do Discord neste PC.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsDiscordStateV1 {
    /// `""`, `off`, `connecting`, `closed`, `waiting` (falta autorizar no Discord), `denied` ou `ready`.
    pub status: String,
    pub muted: bool,
    pub deafened: bool,
    /// Canal de voz atual, ou vazio.
    pub channel_id: String,
    pub channel: String,
    pub server: String,
    pub members: Vec<GadgetsDiscordMemberV1>,
    pub channels: Vec<GadgetsDiscordChannelV1>,
    pub notices: Vec<GadgetsDiscordNoticeV1>,
}

/// Agenda, Discord e reunião em andamento.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsCallStateV1 {
    pub agenda: GadgetsAgendaStateV1,
    pub discord: GadgetsDiscordStateV1,
    /// Cartão Perfis de reunião em uso, ou vazio.
    pub active_profile: String,
}

/// Serviço do Windows escolhido em um cartão.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsPcServiceV1 {
    /// Nome interno do serviço no Windows.
    pub id: String,
    pub label: String,
    /// `running`, `stopped`, `starting`, `stopping` ou `paused`.
    pub status: String,
}

/// Movimento e toque enviados pelo cartão Trackpad.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsPointerInputV1 {
    pub widget_id: String,
    /// Passos na ordem em que aconteceram.
    pub steps: Vec<GadgetsPointerStepV1>,
}

/// Um passo do Trackpad. O movimento vem antes da rolagem, e a rolagem antes de `act`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsPointerStepV1 {
    pub dx: i32,
    pub dy: i32,
    /// Rolagem vertical; 120 equivale a um passo da roda. Positivo sobe.
    pub wheel: i32,
    /// Rolagem horizontal; positivo vai para a direita.
    pub hwheel: i32,
    /// Vazio, `left`, `right`, `middle`, `down` (segura o botão), `hold` (continua segurando) ou `up`.
    pub act: String,
}

/// O que os cartões de comandos do PC podem mostrar e fazer.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsPcStateV1 {
    /// Permissão geral de energia, bloqueio e telas.
    pub power_allowed: bool,
    /// Permissão geral de encerrar processos.
    pub process_allowed: bool,
    /// Permissão geral do trackpad e do ditado.
    pub input_allowed: bool,
    /// `sleep`, `restart` ou `shutdown` durante a contagem, ou vazio.
    pub pending_power: String,
    /// Segundos até a ação de energia.
    pub pending_sec: u32,
    pub scripts: Vec<GadgetsPcScriptV1>,
    pub snippets: Vec<GadgetsPcSnippetV1>,
    /// Só os serviços escolhidos em cartões salvos.
    pub services: Vec<GadgetsPcServiceV1>,
}

/// Fonte da cena atual do OBS.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsObsSourceV1 {
    /// Número da fonte na cena.
    pub id: i64,
    pub name: String,
    pub visible: bool,
}

/// Entrada de áudio do OBS.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsObsInputV1 {
    pub name: String,
    /// Posição do controle, de 0 a 100. O valor 100 equivale a 0 dB.
    pub percent: u8,
    pub muted: bool,
}

/// Estado do OBS deste PC. Só é preenchido quando um cartão ou uma regra o usa.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsObsStateV1 {
    /// `""` sem uso, `off` sem conexão configurada, `connecting`, `closed`, `auth` ou `ready`.
    pub status: String,
    pub scene: String,
    /// Cenas na ordem do OBS, de cima para baixo.
    pub scenes: Vec<String>,
    pub sources: Vec<GadgetsObsSourceV1>,
    pub inputs: Vec<GadgetsObsInputV1>,
    /// Segundos no ar, ou `None` fora do ar.
    pub stream_sec: Option<u32>,
    /// Segundos gravados, ou `None` sem gravação.
    pub record_sec: Option<u32>,
    pub record_paused: bool,
    /// `None` quando o replay não está habilitado no OBS.
    pub replay: Option<bool>,
    /// `None` quando a câmera virtual não está instalada.
    pub camera: Option<bool>,
    pub transition: String,
    pub transitions: Vec<String>,
    /// `None` em transições sem duração, como o corte.
    pub transition_ms: Option<u32>,
}

/// Imagem atual de um cartão Imagem ou Porta-retrato. Os bytes seguem por uma rota própria, a partir do `id`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsCardImageV1 {
    /// Opções que definem a imagem, montadas por `card_image` no Core.
    pub source: String,
    /// Oito dígitos hexadecimais, ou vazio enquanto não há imagem.
    pub id: String,
    /// `loading`, `ready`, `error`, `folder_missing` ou `folder_empty`.
    pub status: String,
}

/// Dados da internet pedidos pelos cartões salvos. Os estados são `""`, `loading`, `ready` e `error`;
/// em `error`, os dados anteriores continuam valendo.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsWebDataV1 {
    /// Dia da última cotação do BCE (`AAAA-MM-DD`).
    pub rates_date: String,
    pub rates_status: String,
    /// Unidades de cada moeda por 1 euro, do dia mais antigo ao mais novo.
    pub rates: std::collections::BTreeMap<String, Vec<f64>>,
    pub coins: Vec<GadgetsWebCoinV1>,
    pub coins_status: String,
    pub stories: Vec<GadgetsWebArticleV1>,
    pub stories_status: String,
    pub feeds: Vec<GadgetsWebFeedV1>,
}

/// Sinais reais não-sensíveis agregados pelo backend Rust dos módulos ativos do Tokibi (`Onda 1`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsLiveSignalsV1 {
    /// Data local `"AAAA-MM-DD"`, usada pelo relógio e pelo calendário da placa.
    #[serde(default)]
    pub local_date: String,
    /// Rótulo curto da estação Windows sem revelar informações sensíveis.
    pub host_label: String,
    /// Versão atual do aplicativo Tokibi.
    pub app_version: String,
    /// Fase corrente do módulo Foco + Pomodoro (`"ready"`, `"focusing"`, `"paused"`, `"short_break"`, `"long_break"`).
    pub focus_phase: String,
    /// Segundos restantes no timer atual de Foco + Pomodoro.
    pub focus_remaining_sec: u32,
    /// Duração em segundos da etapa corrente do Pomodoro.
    #[serde(default)]
    pub focus_total_sec: u32,
    /// Prazo em ms UNIX, ausente quando a etapa está parada.
    #[serde(default)]
    pub focus_deadline_ms: Option<i64>,
    /// Identificador crescente do último término de etapa no processo do host.
    #[serde(default)]
    pub focus_cue_seq: u64,
    /// Volume pedido para o último alerta. Zero indica alerta silencioso.
    #[serde(default)]
    pub focus_cue_volume: u8,
    /// Intenção sanitizada atual da sessão de foco.
    pub focus_intention: String,
    /// Total de passos do Ritual Diário concluídos hoje.
    pub ritual_done: u32,
    /// Tarefas dos cartões da página atual da placa, usadas apenas pelo renderizador nativo e pelo toque na placa.
    #[serde(skip)]
    pub board_checklists: BTreeMap<String, Vec<PanelTaskViewV1>>,
    /// Total de passos programados para o Ritual Diário hoje.
    pub ritual_total: u32,
    /// Temperatura atual vinda do `WeatherRuntimeManager` quando disponível (sempre em °C; UI converte para °F se configurada).
    pub weather_temp_c: Option<i16>,
    /// Descrição curta do clima atual.
    pub weather_label: String,
    /// Nome da cidade configurada no módulo de Clima.
    pub weather_city: String,
    /// Estado/região curto associado à localização atual de Clima.
    #[serde(default)]
    pub weather_region: String,
    /// Código ISO curto do país (`BR`, `US`, ...).
    #[serde(default)]
    pub weather_country_code: String,
    /// Identificador fechado da condição atual (`clear_day`, `partly_cloudy`, `rain`, ...).
    #[serde(default = "default_weather_condition_slug")]
    pub weather_condition: String,
    /// Modo de localização ativo no motor de Clima (`"auto"` ou `"manual"`).
    #[serde(default = "default_weather_mode_slug")]
    pub weather_mode: String,
    /// Latitude ativa usada na última consulta Open-Meteo.
    #[serde(default)]
    pub weather_latitude: Option<f64>,
    /// Longitude ativa usada na última consulta Open-Meteo.
    #[serde(default)]
    pub weather_longitude: Option<f64>,
    /// Unidade térmica ativa (`"celsius"` ou `"fahrenheit"`).
    #[serde(default = "default_weather_unit_slug")]
    pub weather_temperature_unit: String,
    /// Modelo Open-Meteo ativo (`"auto"`, `"gfs_seamless"`, `"ecmwf_ifs025"`, `"icon_seamless"`, `"ukmo_seamless"`).
    #[serde(default = "default_weather_model_slug")]
    pub weather_forecast_model: String,
    /// Máxima de hoje em °C vinda do `WeatherRuntimeManager`.
    #[serde(default)]
    pub weather_high_temp_c: Option<i16>,
    /// Mínima de hoje em °C vinda do `WeatherRuntimeManager`.
    #[serde(default)]
    pub weather_low_temp_c: Option<i16>,
    /// Probabilidade de chuva atual (`0..=100`).
    #[serde(default)]
    pub weather_rain_prob_percent: u8,
    /// Indica se a chance de chuva atual veio da previsão.
    #[serde(default)]
    pub weather_rain_prob_available: bool,
    /// Umidade relativa atual (`0..=100`).
    #[serde(default)]
    pub weather_humidity_percent: u8,
    /// Código estável da última falha meteorológica caso indisponível.
    #[serde(default)]
    pub weather_error_code: Option<String>,
    /// Sensação térmica atual arredondada em graus Celsius (`None` quando indisponível).
    #[serde(default)]
    pub weather_apparent_temp_c: Option<i16>,
    /// Velocidade atual do vento em km/h (`0` quando indisponível).
    #[serde(default)]
    pub weather_wind_kmh: u16,
    /// Horário local do nascer do sol (`"HH:MM"` ou vazio quando indisponível).
    #[serde(default)]
    pub weather_sunrise_label: String,
    /// Horário local do pôr do sol (`"HH:MM"` ou vazio quando indisponível).
    #[serde(default)]
    pub weather_sunset_label: String,
    /// Duração total da luz do dia formatada (`"13h 12m"` ou vazio).
    #[serde(default)]
    pub weather_daylight_label: String,
    /// Índice UV máximo previsto para hoje em décimos, quando disponível.
    #[serde(default)]
    pub weather_uv_index_max_tenths: Option<u16>,
    /// Pontos horários selecionados (até `6` janelas em intervalos de 2h).
    #[serde(default)]
    pub weather_hourly: Vec<WeatherHourlyPoint>,
    /// Previsão diária resumida (até `5` dias com `"Hoje"` no índice 0).
    #[serde(default)]
    pub weather_daily: Vec<WeatherDailyPoint>,
    /// Commits hoje calculados pelo `DevPanelRuntimeManager`.
    pub dev_commits_today: u32,
    /// Quantidade de sessões de IA aguardando resposta observadas no Painel Dev.
    pub dev_waiting_agents: u32,
    /// Quantidade de sessões de IA trabalhando no Painel Dev.
    pub dev_working_agents: u32,
    /// Ciclo animado calculado pela lógica da Opção C do Companion.
    pub companion_anim: GadgetsLiveCompanionAnimV1,
    /// Etiqueta curta PT-BR associada ao estado atual do Companion.
    pub companion_badge: String,
    /// Indica se o player do Tokibi tem reprodução ativa no momento.
    pub music_playing: bool,
    /// Origem escolhida para os campos music atuais; valor opcional em snapshots legados.
    #[serde(default)]
    pub music_source: GadgetsMediaPlaybackSourceV1,
    /// Título curto da faixa atual caso haja mídia tocando.
    pub music_title: String,
    /// Artista curto da faixa atual caso haja mídia tocando.
    pub music_artist: String,
    /// Provedor de áudio ativo quando houver sessão de mídia (`"spotify"`, `"youtube_music"`, etc.).
    pub music_provider: String,
    /// Miniatura segura opcional em `data:image/jpeg|png;base64,...` (até `16 KiB`) vinda do cache local.
    #[serde(default)]
    pub music_artwork_data_url: Option<String>,
    /// Posição aproximada em segundos da faixa atual (`0..=86400`), quando informada pelo player.
    #[serde(default)]
    pub music_pos_sec: Option<u32>,
    /// Duração total em segundos da faixa atual (`0..=86400`), quando informada pelo player.
    #[serde(default)]
    pub music_dur_sec: Option<u32>,
    /// Indica se a sessão de mídia ativa suporta alternar reprodução/pausa.
    #[serde(default)]
    pub music_can_play_pause: bool,
    /// Indica se a sessão de mídia ativa suporta avançar para a próxima faixa/episódio.
    #[serde(default)]
    pub music_can_next: bool,
    /// Indica se a sessão de mídia ativa suporta retroceder para a faixa/episódio anterior.
    #[serde(default)]
    pub music_can_prev: bool,
    /// Indica se a sessão de mídia ativa aceita busca na barra de progresso.
    #[serde(default)]
    pub music_can_seek: bool,
    /// Revisão monotônica de eventos sincronizados entre Pré-visualização Desktop e Mobile (`Onda 2`).
    #[serde(default)]
    pub state_revision: u64,
    /// Carimbo UNIX em milissegundos até quando o Companion exibe reação compartilhada `"cast"`.
    #[serde(default)]
    pub companion_burst_until_epoch_ms: i64,
    /// Sequencial incremental do último aviso sincronizado entre Pré-visualização e Mobile.
    #[serde(default)]
    pub sync_toast_seq: u64,
    /// Texto curto sanitizado do último aviso compartilhado entre Pré-visualização e Mobile.
    #[serde(default)]
    pub sync_toast_text: String,
    /// Lista sanitizada das sessões SMTC atualmente abertas no Windows (`media-sources`).
    #[serde(default)]
    pub media_sessions: Vec<GadgetsMediaSessionInfoV1>,
    /// `true` quando o usuário fixou um player em Fontes de mídia; `false` segue o que estiver tocando.
    #[serde(default)]
    pub media_source_pinned: bool,
    /// Estado real de reprodução aleatória quando suportado pela sessão SMTC (`None` = não reportado).
    #[serde(default)]
    pub music_shuffle: Option<bool>,
    /// Modo de repetição reportado pelo player SMTC (`"none"`, `"track"`, `"list"`).
    #[serde(default = "default_repeat_mode_slug")]
    pub music_repeat: String,
    /// Segundos restantes do timer para dormir com fade WASAPI + pausa SMTC (`None` quando inativo).
    #[serde(default)]
    pub music_sleep_remaining_sec: Option<u32>,
    /// Duração total configurada do timer para dormir atual em segundos (`None` quando inativo).
    #[serde(default)]
    pub music_sleep_total_sec: Option<u32>,
    /// Nome sanitizado do executável em primeiro plano no Windows (`app-console`, nunca caminho completo).
    #[serde(default)]
    pub foreground_app: String,
    /// Título curto e sanitizado da janela em primeiro plano (`app-console`).
    #[serde(default)]
    pub foreground_title: String,
    /// Chave atual de faixa associada ao cache de letras (`Title|Artist`).
    #[serde(default)]
    pub lyrics_track_key: String,
    /// Estado atual da busca/sincronia de letras (`"idle"`, `"off"`, `"loading"`, `"synced"`, `"plain"`, `"instrumental"`, `"unavailable"`).
    #[serde(default = "default_lyrics_status_slug")]
    pub lyrics_status: String,
    /// Versos sanitizados da música atual carregados via cache local/LRCLIB.
    #[serde(default)]
    pub lyrics_lines: Vec<GadgetsLyricLineV1>,
    /// Lista sanitizada das cotas ao vivo de provedores de IA (`claude`, `codex`, `chatgpt`, `antigravity`).
    #[serde(default)]
    pub ai_quotas: Vec<GadgetsAiProviderQuotaV1>,
    /// Sessões recentes de IA sanitizadas sem caminhos completos, prompts ou saída de ferramentas.
    #[serde(default)]
    pub ai_sessions: Vec<GadgetsAiSessionItemV1>,
    /// Resumo GitHub autenticado opcional (`@handle`, notificações, revisões e PRs abertos).
    #[serde(default)]
    pub github_summary: GadgetsGithubSummaryV1,
    /// Situação de instalação opt-in e recepção dos hooks de clientes CLI.
    #[serde(default)]
    pub ai_hooks: Vec<GadgetsAiHookStatusV1>,
    /// Instante UNIX em segundos da última atualização do coletor local de IA/GitHub.
    #[serde(default)]
    pub ai_last_refresh_epoch: Option<i64>,
    /// Estado local da Steam (cliente instalado, jogo ativo agora e biblioteca recente sem depender de API web).
    #[serde(default)]
    pub steam_runtime: GadgetsSteamRuntimeV1,
    /// Câmbio, cripto e notícias dos cartões salvos.
    #[serde(default)]
    pub web: GadgetsWebDataV1,
    /// Imagens dos cartões Imagem e Porta-retrato salvos.
    #[serde(default)]
    pub images: Vec<GadgetsCardImageV1>,
    /// Estado do OBS usado pelos cartões e pela regra `obs-live`.
    #[serde(default)]
    pub obs: GadgetsObsStateV1,
    /// Scripts, trechos e permissões dos cartões de comandos do PC.
    #[serde(default)]
    pub pc: GadgetsPcStateV1,
    /// Agenda, Discord e reuniões.
    #[serde(default)]
    pub calls: GadgetsCallStateV1,
    /// Docker, workflows do GitHub e aplicativos do PC.
    #[serde(default)]
    pub tools: GadgetsToolStateV1,
    /// Home Assistant, mixer externo e nome deste PC.
    #[serde(default)]
    pub devices: GadgetsDeviceStateV1,
    /// Rádio, filas do Spotify e do Plex e aparelhos ouvindo o PC.
    #[serde(default)]
    pub music: GadgetsMusicStateV1,
    /// Amigos da Steam e o que mudou desde que o Tokibi abriu.
    #[serde(default)]
    pub steam_friends: GadgetsSteamFriendsV1,
}

/// Jogo Steam atualmente aberto detectado via Registro Windows (`RunningAppID`) e manifesto local.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsSteamActiveGameV1 {
    /// Identificador numérico oficial do jogo na Steam (`app_id > 0`).
    pub app_id: u32,
    /// Nome sanitizado do jogo extraído do manifesto `appmanifest_<app_id>.acf`.
    pub title: String,
    /// Capa oficial reamostrada do cache local (`data:image/jpeg;base64,...`, `<= 22 KiB`), quando disponível.
    pub cover_data_url: Option<String>,
    /// Duração decorrida da sessão atual em segundos desde a detecção de abertura.
    pub session_sec: u32,
    /// Tempo total acumulado em minutos registrado no `localconfig.vdf` (`0` se não disponível).
    pub playtime_minutes: u32,
    /// Rótulo curto de estado (`"Jogando agora"`, `"Atualizando"`, etc.).
    pub state_label: String,
}

/// Entrada resumida de um jogo instalado na biblioteca local da Steam.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsSteamGameItemV1 {
    /// Identificador numérico oficial do jogo na Steam.
    pub app_id: u32,
    /// Nome sanitizado do jogo instalado.
    pub title: String,
    /// Capa oficial compacta em cache local (`data:image/jpeg;base64,...`) para renderização no widget.
    pub cover_data_url: Option<String>,
    /// Minutos totais jogados registrados localmente.
    pub playtime_minutes: u32,
    /// Último instante UNIX em segundos em que o jogo foi executado (`0` quando desconhecido).
    pub last_played_epoch: i64,
    /// Espaço aproximado ocupado em megabytes (`0` quando indisponível).
    pub size_on_disk_mb: u32,
    /// `true` quando este título corresponde ao `RunningAppID` ativo no momento.
    pub running_now: bool,
}

/// Estado completo da telemetria local da Steam alimentando o Notch de mídia, `steam-playing` e `steam-library`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsSteamRuntimeV1 {
    /// `true` quando o cliente Steam foi encontrado no Registro Windows ou nas pastas padrão de instalação.
    pub steam_installed: bool,
    /// Total de jogos com manifesto `.acf` encontrados nas bibliotecas locais da máquina.
    pub installed_count: u16,
    /// Jogo em execução neste instante, quando `RunningAppID > 0`.
    pub active_game: Option<GadgetsSteamActiveGameV1>,
    /// Lista enxuta (`<= 12`) dos jogos locais ordenados por execução ativa, histórico recente e horas jogadas.
    pub recent_games: Vec<GadgetsSteamGameItemV1>,
}

/// Janela individual de consumo/limite de um provedor de IA (ex.: `5 horas`, `Semanal`, `5h Gemini`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsAiQuotaWindowV1 {
    /// Identificador estável da janela (`"5h"`, `"weekly"`, `"gemini_5h"`, ...).
    pub id: String,
    /// Rótulo curto exibido abaixo do anel (`"5 horas"`, `"Semanal"`).
    pub label: String,
    /// Percentual consumido na janela (`0..=100`).
    pub used_percent: u8,
    /// Percentual restante na janela (`0..=100`, igual a `100 - used_percent`).
    pub remaining_percent: u8,
    /// Instante UNIX em segundos previsto para reinício da janela (`None` quando não reportado).
    pub resets_at_epoch: Option<i64>,
    /// Duração nominal da janela em minutos (`300` para 5h, `10080` para semanal, `0` se desconhecido).
    pub window_minutes: u32,
}

/// Retrato sanitizado de cota e telemetria de sessão para um provedor de IA (`claude`, `codex`, `chatgpt`, `antigravity`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsAiProviderQuotaV1 {
    /// Identificador canônico do provedor (`"claude"`, `"codex"`, `"chatgpt"`, `"antigravity"`).
    pub provider: String,
    /// Nome de exibição do cartão (`"Claude"`, `"Codex"`, `"ChatGPT"`, `"Antigravity"`).
    pub title: String,
    /// Plano detectado sem dados pessoais (`"Pro"`, `"Plus"`, `"Max"`, `"Team"`, `""`).
    pub plan_label: String,
    /// Origem da autenticação detectada (`"ChatGPT"`, `"Claude Code"`, `"StatusLine"`, `""`).
    pub auth_badge: String,
    /// Estado operacional fechado (`"ready"`, `"needs_auth"`, `"stale"`, `"unavailable"`, `"disabled"`).
    pub status: String,
    /// Nota curta PT-BR explicando estado atual ou instrução de login (nunca segredo ou erro bruto).
    pub status_note: String,
    /// Instante UNIX em segundos da amostra mais recente obtida para este provedor (`None` se nunca lida).
    pub updated_at_epoch: Option<i64>,
    /// Último modelo ativo detectado nas sessões do provedor (ex.: `"gpt-6-luna"`).
    pub last_model: String,
    /// Esforço de raciocínio reportado para a última sessão (ex.: `"high"`, `"medium"`, `""`).
    pub last_effort: String,
    /// Total agregado de tokens da última sessão relevante.
    pub session_total_tokens: u64,
    /// Total de tokens de entrada consumidos na sessão atual/recente.
    pub input_tokens: u64,
    /// Total de tokens de saída gerados na sessão atual/recente.
    pub output_tokens: u64,
    /// Total de tokens servidos a partir do cache de contexto.
    pub cached_tokens: u64,
    /// Total de tokens de raciocínio contabilizados separadamente.
    pub reasoning_tokens: u64,
    /// Tokens da última entrada enviados na janela de contexto ativa.
    pub context_used_tokens: u64,
    /// Limite máximo da janela de contexto do modelo atual em tokens.
    pub context_window_tokens: u64,
    /// Resumo textual seguro sobre créditos extras (`"Créditos não ativados"`, etc.).
    pub credits_label: String,
    /// Lista limitada de janelas de cota (`5h`, `Semanal`, buckets de família).
    pub windows: Vec<GadgetsAiQuotaWindowV1>,
}

/// Item sanitizado de sessão ativa, aguardando ou ociosa de CLI/IDE de IA (`sessions`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsAiSessionItemV1 {
    /// Identificador curto opaco da sessão (`<= 32` chars).
    pub id: String,
    /// Provedor de origem (`"antigravity"`, `"codex"`, `"claude"`, `"chatgpt"`).
    pub provider: String,
    /// Nome curto do cliente exibido no cartão (`"Antigravity"`, `"Codex"`, `"Claude Code"`).
    pub client_label: String,
    /// Apenas o nome da pasta/projeto sem nunca expor caminho completo do sistema.
    pub project_label: String,
    /// Modelo ativo ou `"Inativo"` quando sem geração recente.
    pub model_label: String,
    /// Estado operacional normalizado (`"working"`, `"waiting"`, `"idle"`, `"error"`).
    pub state: String,
    /// Etiqueta legível em PT-BR associada ao estado (`"Ativa"`, `"Aguardando"`, `"Ociosa"`, `"Sem login"`).
    pub state_label: String,
    /// Categoria fechada do callback mais recente, sem texto livre do provedor ou conteúdo de ferramenta.
    #[serde(default)]
    pub activity_kind: GadgetsAiActivityKindV1,
    /// Instante UNIX em segundos da última atividade observada.
    pub updated_at_epoch: i64,
    /// Origem da observação (`"hook"`, `"session_log"`, `"local_state"`).
    pub source_kind: String,
}

/// Categorias seguras de atividade extraídas dos callbacks opt-in dos agentes.
///
/// O enum é compartilhado entre o Hub e o Agents HUD para que superfícies compactas exibam apenas
/// o tipo do evento, sem receber prompts, comandos, argumentos ou o nome bruto enviado pelo agente.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum GadgetsAiActivityKindV1 {
    /// A origem não trouxe um evento classificado ou a sessão veio somente do histórico local.
    #[default]
    Unknown,
    /// Uma sessão começou.
    SessionStarted,
    /// Uma sessão foi retomada.
    SessionResumed,
    /// Um turno de agente começou.
    TurnStarted,
    /// Uma etapa de ferramenta começou, sem divulgar nome ou argumentos.
    ToolStarted,
    /// Uma etapa de ferramenta terminou.
    ToolFinished,
    /// O agente aguarda orientação humana.
    AwaitingInput,
    /// Uma permissão aguarda decisão na QueueView.
    PermissionRequested,
    /// O turno terminou.
    TurnFinished,
    /// A sessão foi encerrada.
    SessionEnded,
    /// O turno foi interrompido.
    Interrupted,
    /// O agente iniciou a compactação do contexto.
    Compacting,
    /// Um subagente foi iniciado.
    SubagentStarted,
    /// Um subagente terminou.
    SubagentFinished,
    /// O callback chegou, mas não corresponde a uma categoria conhecida.
    Updated,
}

/// Pull request ou solicitação de revisão resumida do GitHub sem expor diffs ou corpo privado.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsGithubPrItemV1 {
    /// Nome curto do repositório (`"BCristovamBlog"`, sem URL completa se desnecessário).
    pub repo: String,
    /// Número sequencial do PR no repositório.
    pub number: u32,
    /// Título sanitizado truncado (`<= 72` caracteres).
    pub title: String,
    /// Estado normalizado dos checks (`"passing"`, `"failing"`, `"pending"`, `"unknown"`).
    pub ci_state: String,
    /// Rótulo curto para badge (`"CI OK"`, `"Falhou"`, `"Rodando"`, `""`).
    pub ci_label: String,
}

/// Resumo autenticado opcional do widget `github` via CLI `gh` local sem armazenamento de tokens.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsGithubSummaryV1 {
    /// Estado fechado da coleta (`"ready"`, `"needs_auth"`, `"unavailable"`, `"disabled"`).
    pub status: String,
    /// Handle público autenticado (`"bcristovam-dev"`, ou vazio quando desconectado).
    pub handle: String,
    /// Total de notificações não lidas reportadas pelo `gh`.
    pub unread_notifications: u32,
    /// Quantidade total de PRs aguardando revisão do usuário.
    pub review_requested_count: u32,
    /// Quantidade de PRs abertos de autoria do usuário.
    pub open_prs_count: u32,
    /// Lista limitada dos pedidos de revisão mais recentes (`<= 4`).
    pub review_requests: Vec<GadgetsGithubPrItemV1>,
    /// Lista limitada dos PRs abertos do usuário (`<= 4`).
    pub my_prs: Vec<GadgetsGithubPrItemV1>,
    /// Mensagem curta PT-BR para estado vazio ou erro de autenticação.
    pub status_note: String,
    /// Instante UNIX em segundos da última leitura bem-sucedida do `gh`.
    pub updated_at_epoch: Option<i64>,
}

/// Estado de instalação e recebimento ao vivo dos hooks opt-in por provedor CLI.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsAiHookStatusV1 {
    /// Provedor alvo (`"claude"`, `"codex"`, `"antigravity"`).
    pub provider: String,
    /// Nome amigável do cliente CLI (`"Claude Code"`, `"Codex CLI"`, `"Antigravity CLI"`).
    pub provider_label: String,
    /// Caminho mascarado exibido na UI (`"~/.claude/settings.json"`, nunca prefixo completo do usuário).
    pub config_path_masked: String,
    /// Indica se o arquivo de configuração oficial já existe no perfil do usuário.
    pub config_exists: bool,
    /// Indica se entradas canônicas `--agent-hook` / `--agent-statusline` do Tokibi estão presentes.
    pub installed: bool,
    /// Quantidade de eventos ligados ao Tokibi no arquivo do provedor.
    pub hooks_count: u16,
    /// Quantidade de entradas de terceiros preservadas (ex.: `koda`, scripts próprios).
    pub third_party_hooks_count: u16,
    /// Indica que o CLI exige revisão/confiança explícita do usuário após instalar (`codex /hooks` ou reiniciar sessão).
    pub needs_trust_review: bool,
    /// Instrução curta de segurança/confiança específica do provedor.
    pub trust_hint: String,
    /// Instante UNIX do último evento real entregue via loopback (`/api/ai/hook`).
    pub last_event_epoch: Option<i64>,
    /// Resumo curto de estado para a UI de configuração.
    pub status_note: String,
}

/// Prévia detalhada das alterações propostas antes de o usuário confirmar a instalação opt-in de hooks.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsAiHookPreviewV1 {
    /// Provedor alvo (`"claude"`, `"codex"`, `"antigravity"`).
    pub provider: String,
    /// Caminho mascarado do arquivo de configuração que receberá backup `.bak` antes da edição atômica.
    pub config_path_masked: String,
    /// Indica se o provedor já possui hooks do Tokibi instalados antes desta operação.
    pub installed: bool,
    /// Indica se o arquivo será criado pela primeira vez durante a instalação.
    pub will_create_file: bool,
    /// Lista de eventos que serão adicionados ou atualizados (`SessionStart`, `Stop`, ...).
    pub events_to_add: Vec<String>,
    /// Quantidade de hooks existentes de outros utilitários que permanecerão intactos.
    pub preserved_third_party_count: u16,
    /// Recorte sanitizado do bloco `hooks`/`statusLine` atual antes da gravação.
    pub before_excerpt: String,
    /// Recorte sanitizado do bloco `hooks`/`statusLine` proposto após a mesclagem segura.
    pub after_excerpt: String,
    /// Orientação clara de revisão de confiança no CLI após aplicar.
    pub trust_hint: String,
}

fn default_weather_condition_slug() -> String {
    "partly_cloudy".to_owned()
}
fn default_weather_mode_slug() -> String {
    "auto".to_owned()
}
fn default_weather_unit_slug() -> String {
    "celsius".to_owned()
}
fn default_weather_model_slug() -> String {
    "auto".to_owned()
}
fn default_repeat_mode_slug() -> String {
    "none".to_owned()
}
fn default_lyrics_status_slug() -> String {
    "idle".to_owned()
}

impl Default for GadgetsLiveSignalsV1 {
    fn default() -> Self {
        Self {
            local_date: String::new(),
            host_label: "TOKIBI-PC".to_owned(),
            app_version: "0.1.5".to_owned(),
            focus_phase: "ready".to_owned(),
            focus_remaining_sec: 1500,
            focus_total_sec: 1500,
            focus_deadline_ms: None,
            focus_cue_seq: 0,
            focus_cue_volume: 0,
            focus_intention: "Sessão de foco".to_owned(),
            ritual_done: 0,
            board_checklists: BTreeMap::new(),
            ritual_total: 0,
            weather_temp_c: None,
            weather_label: "Clima local indisponível".to_owned(),
            weather_city: "São Paulo".to_owned(),
            weather_region: String::new(),
            weather_country_code: "BR".to_owned(),
            weather_condition: default_weather_condition_slug(),
            weather_mode: default_weather_mode_slug(),
            weather_latitude: None,
            weather_longitude: None,
            weather_temperature_unit: default_weather_unit_slug(),
            weather_forecast_model: default_weather_model_slug(),
            weather_high_temp_c: None,
            weather_low_temp_c: None,
            weather_rain_prob_percent: 0,
            weather_rain_prob_available: false,
            weather_humidity_percent: 0,
            weather_error_code: None,
            weather_apparent_temp_c: None,
            weather_wind_kmh: 0,
            weather_sunrise_label: String::new(),
            weather_sunset_label: String::new(),
            weather_daylight_label: String::new(),
            weather_uv_index_max_tenths: None,
            weather_hourly: Vec::new(),
            weather_daily: Vec::new(),
            dev_commits_today: 0,
            dev_waiting_agents: 0,
            dev_working_agents: 0,
            companion_anim: GadgetsLiveCompanionAnimV1::Idle,
            companion_badge: "Pronto".to_owned(),
            music_playing: false,
            music_source: GadgetsMediaPlaybackSourceV1::None,
            music_title: "Nada tocando".to_owned(),
            music_artist: String::new(),
            music_provider: String::new(),
            music_artwork_data_url: None,
            music_pos_sec: None,
            music_dur_sec: None,
            music_can_play_pause: false,
            music_can_next: false,
            music_can_prev: false,
            music_can_seek: false,
            state_revision: 0,
            companion_burst_until_epoch_ms: 0,
            sync_toast_seq: 0,
            sync_toast_text: String::new(),
            media_sessions: Vec::new(),
            media_source_pinned: false,
            music_shuffle: None,
            music_repeat: default_repeat_mode_slug(),
            music_sleep_remaining_sec: None,
            music_sleep_total_sec: None,
            foreground_app: String::new(),
            foreground_title: String::new(),
            lyrics_track_key: String::new(),
            lyrics_status: default_lyrics_status_slug(),
            lyrics_lines: Vec::new(),
            ai_quotas: Vec::new(),
            ai_sessions: Vec::new(),
            github_summary: GadgetsGithubSummaryV1::default(),
            ai_hooks: Vec::new(),
            ai_last_refresh_epoch: None,
            steam_runtime: GadgetsSteamRuntimeV1::default(),
            web: GadgetsWebDataV1::default(),
            images: Vec::new(),
            obs: GadgetsObsStateV1::default(),
            pc: GadgetsPcStateV1::default(),
            calls: GadgetsCallStateV1::default(),
            tools: GadgetsToolStateV1::default(),
            devices: GadgetsDeviceStateV1::default(),
            music: GadgetsMusicStateV1::default(),
            steam_friends: GadgetsSteamFriendsV1::default(),
        }
    }
}

/// Dispositivo Android enumerado localmente via `adb.exe devices -l`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsAdbDeviceV1 {
    /// Identificador serial ou `ip:porta` retornado pelo servidor ADB local.
    pub serial: String,
    /// Estado de pareamento informado pelo ADB (`"device"`, `"unauthorized"`, `"offline"`).
    pub state: String,
    /// Modelo curto sanitizado reportado pelo aparelho.
    pub model: String,
    /// Identificador curto de transporte ADB quando disponível.
    pub transport_id: String,
    /// Indica se o encaminhamento `adb reverse` já foi aplicado nesta sessão.
    pub reverse_bound: bool,
}

/// Porta serial COM enumerada no Registro Windows (`DEVICEMAP\SERIALCOMM`) para o `ESP32-S3`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsSerialPortInfoV1 {
    /// Nome curto normalizado da porta (`COM3`, `COM4`, ...).
    pub port_name: String,
    /// Rótulo sanitizado da origem no Registro/driver Windows.
    pub device_label: String,
}

/// Estado ao vivo das bridges físicas USB ADB (`Android 12×6`) e Serial / Wi-Fi `RGB565` (`ESP32-S3`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsDeviceBridgesStatusV1 {
    /// Caminho detectado ou validado para `adb.exe` (`""` quando não localizado).
    pub detected_adb_path: String,
    /// `true` quando há executável `adb.exe` pronto para sondagem.
    pub adb_available: bool,
    /// Lista limitada de aparelhos retornados pela última consulta ADB.
    pub adb_devices: Vec<GadgetsAdbDeviceV1>,
    /// Instante UNIX do último pareamento/sincronia ADB bem-sucedida.
    pub adb_last_sync_epoch: Option<i64>,
    /// Código curto de estado ADB (`"idle"`, `"synced"`, `"ready"`, `"no_device"`, `"adb_missing"`, `"error"`).
    pub adb_last_sync_status: String,
    /// Código estável opcional em caso de falha na última operação ADB.
    pub adb_last_error_code: Option<String>,
    /// Portas seriais ativas listadas pelo subsistema Registry Windows.
    pub serial_ports: Vec<GadgetsSerialPortInfoV1>,
    /// Instante UNIX da última transmissão enviada ao `ESP32-S3`.
    pub esp32_last_sync_epoch: Option<i64>,
    /// Transporte efetivo utilizado na última transmissão (`"none"`, `"serial"`, `"wifi"`).
    pub esp32_last_transport: String,
    /// Destino curto utilizado no último envio (`"COM4"` ou `"192.168.1.50:8765"`).
    pub esp32_last_target: String,
    /// Total de bytes gravados no último pacote `RGB565` ou JSON para o `ESP32-S3`.
    pub esp32_last_bytes: u32,
    /// Estado curto da última transmissão ESP32 (`"idle"`, `"sent"`, `"no_target"`, `"error"`).
    pub esp32_last_sync_status: String,
    /// Código estável opcional em caso de erro de escrita Serial/Wi-Fi.
    pub esp32_last_error_code: Option<String>,
    /// Página da placa que o PC mandou por último (vazio até o primeiro envio). Muda também quando se arrasta a
    /// tela da própria placa, para o Painel acompanhar.
    pub esp32_board_page_id: String,
    /// `true` quando o pacote oficial `.apk` companheiro foi localizado pronto para `adb install -r`.
    #[serde(default)]
    pub apk_bundled: bool,
    /// `true` quando `com.tokibi.companion` respondeu estar instalado no aparelho Android selecionado.
    #[serde(default)]
    pub apk_installed_on_target: bool,
    /// Estado curto da última instalação do `.apk` via USB (`"idle"`, `"installed"`, `"error"`).
    #[serde(default)]
    pub apk_install_status: String,
    /// Código estável opcional quando a instalação USB do `.apk` falhar.
    #[serde(default)]
    pub apk_last_error_code: Option<String>,
}

/// Ticket efêmero de uso único (`120s`) gerado em RAM para pareamento direto por QR Code em LAN HTTPS.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsQrPairingTicketV1 {
    /// Código aleatório efêmero válido por um único uso (`POST /api/pair`).
    pub code: String,
    /// URL `tokibi://pair?...` abrindo o aplicativo Android `.apk` já pareado com SHA-256 TLS.
    pub android_app_url: String,
    /// URL `https://<ip>:<porta>/?pair=...` para pareamento direto em iPhone Safari ou navegador PWA.
    pub web_pwa_url: String,
    /// Impressão digital SHA-256 pública do certificado TLS LAN (`AA:BB:...`).
    pub tls_fingerprint: String,
    /// Prazo de expiração em segundos (`120`).
    pub expires_in_sec: u16,
}

/// Snapshot completo devolvido à aba `Gadgets` no Desktop por comandos nomeados Tauri.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsHubSnapshotV1 {
    /// Identificador fixo `"tokibi.gadgets.hub"`.
    pub contract: String,
    /// Versão fechada do contrato (`1`).
    pub schema_version: u16,
    /// Configuração persistida e sanitizada do configurador do Hub.
    pub config: GadgetsPersistedConfigV1,
    /// IDs das regras atualmente ativas na última avaliação.
    pub active_rule_ids: Vec<String>,
    /// Instante UNIX até o qual todas as regras estão pausadas (`None` quando ativas).
    pub rules_paused_until_epoch: Option<i64>,
    /// Últimos valores recebidos via API ou testes locais de Webhook.
    pub webhooks: Vec<GadgetsWebhookValueV1>,
    /// Últimas notificações registradas no Hub.
    pub notifications: Vec<GadgetsNotificationItemV1>,
    /// Referência mascarada (`tkb_wh_••••XXXX`) da chave guardada no Cofre Windows; nunca o segredo completo.
    pub masked_webhook_token: String,
    /// Indica se o backend do Cofre de Credenciais do Windows confirmou disponibilidade.
    pub vault_backend_ready: bool,
    /// Telemetria real e estados ao vivo coletados dos motores do Tokibi.
    pub live_signals: GadgetsLiveSignalsV1,
    /// Telemetria nativa local Windows (`PDH`, `DXGI`, `WASAPI`, `DDC/CI`, discos, processos e bateria).
    #[serde(default)]
    pub system: GadgetsSystemTelemetryV1,
    /// Estado ao vivo dos servidores HTTP loopback / HTTPS LAN e métricas de entrada (`Onda 2 Frente 2`).
    #[serde(default)]
    pub webhook_server: GadgetsWebhookServerStatusV1,
    /// Estado ao vivo das bridges USB ADB e Serial / Wi-Fi `RGB565` (`Onda 2 Frente 3`).
    #[serde(default)]
    pub device_bridges: GadgetsDeviceBridgesStatusV1,
    /// Estado detectado dos pacotes e programas externos usados pelos widgets do catálogo.
    #[serde(default)]
    pub widget_dependencies: Vec<GadgetsWidgetDependencyStatusV1>,
    /// Estado por identificador da página e do cartão salvo.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub panel_widgets: BTreeMap<String, BTreeMap<String, PanelWidgetViewV1>>,
    /// Quantidade oficial de widgets catalogados (`132`).
    pub catalog_total_count: u16,
    /// Quantidade oficial de modelos de página pré-prontos (`31`).
    pub template_total_count: u16,
    /// Representação JSON formatada e livre de segredos pronta para a aba `Avançado`.
    pub sanitized_export_json: String,
}

/// Projeção de um cartão interativo para o Painel e o Companion pareado.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct PanelWidgetViewV1 {
    /// Valor do contador na data local do host, quando o cartão é do tipo Contador.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub count: Option<u32>,
    /// Duração selecionada do timer em milissegundos.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<i64>,
    /// Saldo do timer parado ou tempo acumulado do cronômetro, em milissegundos.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stored_ms: Option<i64>,
    /// Prazo final do timer ou início do trecho atual do cronômetro, em milissegundos UNIX.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor_ms: Option<i64>,
    /// Voltas do cronômetro em tempo acumulado, em milissegundos.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub laps: Vec<i64>,
    /// Itens expostos pelo cartão Lista de tarefas na origem configurada.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tasks: Option<Vec<PanelTaskViewV1>>,
}

/// Item visível no cartão de tarefas, com ID restrito a esse cartão salvo.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PanelTaskViewV1 {
    pub id: String,
    pub title: String,
    pub done: bool,
}

/// Leituras de uma placa de vídeo do PC.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsGpuV1 {
    /// Nome do adaptador. Placas iguais recebem um número no fim, para a escolha distinguir uma da outra.
    pub name: String,
    /// Uso do motor 3D (`0..=100`).
    pub percent: u8,
    /// Até `36` amostras recentes do uso (`0..=100`).
    pub history: Vec<u8>,
    /// Memória dedicada em uso em MiB.
    pub vram_used_mb: u64,
    /// Memória dedicada total em MiB.
    pub vram_total_mb: u64,
    /// Memória compartilhada em uso em MiB.
    pub shared_mb: u64,
}

/// Telemetria de um volume/unidade montada localmente sem expor caminhos internos do usuário.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsDiskTelemetryV1 {
    /// Letra ou ponto curto da unidade (`"C:"`, `"D:"`).
    pub mount: String,
    /// Nome curto sanitizado do volume (`"Sistema"`, `"Dados"`).
    pub label: String,
    /// Espaço usado em décimos de GiB para evitar ponto flutuante impreciso (`1284` = `128.4 GB`).
    pub used_gb_tenths: u32,
    /// Capacidade total em décimos de GiB.
    pub total_gb_tenths: u32,
    /// Percentual ocupado inteiro (`0..=100`).
    pub used_percent: u8,
}

/// Amostra agregada somente leitura de processo em execução (`topprocs` / `processes`), sem argumentos ou caminhos.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsProcessSampleV1 {
    /// Identificador numérico do processo representativo do grupo.
    pub pid: u32,
    /// Nome sanitizado do executável (`code.exe`, `chrome.exe`, sem path completo nem argumentos).
    pub name: String,
    /// Memória residente (Working Set) em MiB agregada entre instâncias do mesmo executável.
    pub memory_mb: u64,
    /// Uso relativo de CPU em décimos percentuais (`0..=1000` = `0.0%..100.0%`).
    pub cpu_percent_tenths: u16,
    /// Quantidade de processos agrupados com o mesmo executável.
    pub instance_count: u16,
    /// Miniatura PNG `24×24` sanitizada do executável (`data:image/png;base64,...`, opcional, sem caminho local).
    #[serde(default)]
    pub icon_data_url: Option<String>,
}

/// Dispositivo de áudio WASAPI ativo listado para controle individual de volume/mudo.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsAudioEndpointV1 {
    /// Identificador curto opaco sanitizado válido apenas na sessão corrente (`out_0`, `in_0`, ...).
    pub id: String,
    /// Nome amigável curto do dispositivo (`<= 48` caracteres).
    pub name: String,
    /// Volume escalar atual (`0..=100`).
    pub volume_percent: u8,
    /// Estado de mudo atual do endpoint.
    pub muted: bool,
    /// Indica se este endpoint é o dispositivo multimídia padrão do Windows.
    pub is_default: bool,
    /// Indica se este endpoint é o padrão do Windows para chamadas.
    #[serde(default)]
    pub is_default_communications: bool,
    /// Pico instantâneo do endpoint (`0..=100`).
    #[serde(default)]
    pub peak_percent: u8,
    /// Pico instantâneo do canal esquerdo (`0..=100`).
    #[serde(default)]
    pub left_peak_percent: u8,
    /// Pico instantâneo do canal direito (`0..=100`).
    #[serde(default)]
    pub right_peak_percent: u8,
    /// Ganho do canal esquerdo (`0..=100`). Igual ao volume quando o endpoint é mono.
    #[serde(default)]
    pub left_balance_percent: u8,
    /// Ganho do canal direito (`0..=100`). Igual ao volume quando o endpoint é mono.
    #[serde(default)]
    pub right_balance_percent: u8,
}

/// Sessão de áudio por aplicativo enumerada no mixer WASAPI (`audio-mixer` / `app-volume`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsAudioSessionV1 {
    /// Chave fechada e sanitizada da sessão para envio ao comando `set_gadgets_audio_control` (`pid_1234` ou `sys`).
    pub session_key: String,
    /// Nome legível curto do aplicativo ou `"Sons do sistema"`.
    pub app_name: String,
    /// Volume relativo da sessão (`0..=100`).
    pub volume_percent: u8,
    /// Estado de mudo individual da sessão.
    pub muted: bool,
    /// Indica se a sessão está reproduzindo áudio neste instante.
    pub active: bool,
    /// Nível de pico recente da sessão (`0..=100`).
    pub peak_percent: u8,
}

/// Telemetria consolidada de saída e entrada de áudio via Windows Core Audio (`WASAPI`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsAudioTelemetryV1 {
    /// Volume mestre atual do dispositivo de saída padrão (`0..=100`).
    pub master_volume_percent: u8,
    /// Estado mudo do dispositivo de saída padrão.
    pub master_muted: bool,
    /// Pico instantâneo de saída (`0..=100`) medido em `IAudioMeterInformation`.
    pub master_peak_percent: u8,
    /// Pico instantâneo do canal esquerdo (`0..=100`).
    pub left_peak_percent: u8,
    /// Pico instantâneo do canal direito (`0..=100`).
    pub right_peak_percent: u8,
    /// Ganho do canal esquerdo na saída padrão WASAPI (`0..=100`, widget `audio-balance`).
    pub left_balance_percent: u8,
    /// Ganho do canal direito na saída padrão WASAPI (`0..=100`, widget `audio-balance`).
    pub right_balance_percent: u8,
    /// Janela recente de até `48` picos reais WASAPI para visualização de nível sem simular FFT falsa.
    pub peak_history: Vec<u8>,
    /// Nome amigável curto do dispositivo de saída padrão.
    pub default_output_name: String,
    /// Indica se há dispositivo padrão de captura (microfone) disponível.
    pub mic_available: bool,
    /// Estado mudo do microfone padrão.
    pub mic_muted: bool,
    /// `true` quando há sessão de captura ativa no WASAPI (substitui heurísticas para `mic-in-use` e `onair`).
    pub mic_in_use: bool,
    /// `true` enquanto o usuário mantém pressionado o gatilho `push-to-talk`.
    pub push_to_talk_active: bool,
    /// Nível de pico de entrada do microfone padrão (`0..=100`).
    pub mic_peak_percent: u8,
    /// Ganho/volume escalar do microfone padrão (`0..=100`).
    pub mic_volume_percent: u8,
    /// Nome amigável curto do dispositivo de entrada padrão.
    pub default_input_name: String,
    /// Último perfil de áudio aplicado (`"balanced"`, `"call_focus"`, `"music_hi"`, `"silent_night"` ou `""`).
    pub active_profile_id: String,
    /// Indica se redução automática de apps (`audio-ducking`) enquanto microfone está ativo está ligada.
    pub ducking_enabled: bool,
    /// Fator percentual alvo durante `audio-ducking` (`10..=90`, padrão `30`).
    pub ducking_level_percent: u8,
    /// `true` quando a redução automática está ativamente aplicada neste ciclo.
    pub ducking_active: bool,
    /// Modo de roteamento/foco por aplicativo WASAPI (`"normal"`, `"solo"`, `"duck_others"`).
    pub app_routing_mode: String,
    /// Chave da sessão selecionada no roteamento (`pid_1234` ou `None`).
    pub app_routing_target_key: Option<String>,
    /// Lista limitada (até `8`) de dispositivos ativos de saída.
    pub outputs: Vec<GadgetsAudioEndpointV1>,
    /// Lista limitada (até `8`) de dispositivos ativos de entrada.
    pub inputs: Vec<GadgetsAudioEndpointV1>,
    /// Lista limitada (até `8`) de sessões ativas do mixer de aplicativos.
    pub app_sessions: Vec<GadgetsAudioSessionV1>,
}

impl Default for GadgetsAudioTelemetryV1 {
    fn default() -> Self {
        Self {
            master_volume_percent: 0,
            master_muted: false,
            master_peak_percent: 0,
            left_peak_percent: 0,
            right_peak_percent: 0,
            left_balance_percent: 100,
            right_balance_percent: 100,
            peak_history: Vec::new(),
            default_output_name: String::new(),
            mic_available: false,
            mic_muted: false,
            mic_in_use: false,
            push_to_talk_active: false,
            mic_peak_percent: 0,
            mic_volume_percent: 0,
            default_input_name: String::new(),
            active_profile_id: String::new(),
            ducking_enabled: false,
            ducking_level_percent: 30,
            ducking_active: false,
            app_routing_mode: "normal".to_owned(),
            app_routing_target_key: None,
            outputs: Vec::new(),
            inputs: Vec::new(),
            app_sessions: Vec::new(),
        }
    }
}

/// Estado de brilho e suporte DDC/CI ou WMI de um monitor físico conectado.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsMonitorBrightnessV1 {
    /// Identificador fechado estável na sessão (`ddc_0`, `wmi_0`).
    pub monitor_id: String,
    /// Nome curto sanitizado do monitor (`<= 48` caracteres).
    pub name: String,
    /// Brilho atual normalizado (`0..=100`).
    pub brightness_percent: u8,
    /// `true` quando o backend confirmou suporte seguro de escrita (`DDC/CI` ou `WmiMonitorBrightnessMethods`).
    pub supports_control: bool,
    /// Origem do dado (`"ddc_ci"`, `"wmi"`, `"gdi_readonly"`).
    pub backend: String,
}

/// Esquema/plano de energia listado via `powrprof.dll` sem ações destrutivas de desligamento.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsPowerPlanV1 {
    /// GUID canônico hexadecimal minúsculo com hifens (`381b4222-f694-41f0-9685-ff5bb260df2e`).
    pub guid: String,
    /// Nome amigável sanitizado do plano de energia Windows.
    pub name: String,
    /// Indica se este plano está ativo no sistema.
    pub active: bool,
}

/// Adaptador de rede ativo listado via `GetIfTable2` com taxas locais e estado de inclusão.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsNetworkAdapterV1 {
    /// Identificador estável da interface no ciclo Windows (`luid:<hex>`).
    pub id: String,
    /// Nome curto sanitizado da interface (`<= 48` caracteres).
    pub name: String,
    /// Taxa de recebimento medida para este adaptador em KiB/s.
    pub rx_kbps: u32,
    /// Taxa de envio medida para este adaptador em KiB/s.
    pub tx_kbps: u32,
    /// `true` quando a interface entra no cálculo agregado (selecionada ou automática).
    pub active: bool,
}

/// Telemetria nativa consolidada da estação Windows coletada sem elevação administrativa (`Onda 2`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct GadgetsSystemTelemetryV1 {
    /// Instante UNIX em segundos da última coleta concluída.
    pub collected_at_epoch: i64,
    /// Etiqueta curta das APIs ativas no adaptador (`"win32_pdh_dxgi_wasapi_ddcci"` ou `"unavailable"`).
    pub collector_backend: String,
    /// Uso global atual de CPU (`0..=100`).
    pub cpu_percent: u8,
    /// Histórico rolante de até `36` amostras recentes de CPU (`0..=100`).
    pub cpu_history: Vec<u8>,
    /// Nome curto do processador sem serial/dados privados.
    pub cpu_brand: String,
    /// Quantidade de núcleos lógicos relatada pelo sistema operacional.
    pub cpu_logical_cores: u16,
    /// Temperatura opcional em °C quando exposta por PDH Thermal Zone (`None` se ausente).
    pub cpu_temp_c: Option<i16>,
    /// Percentual de memória física ocupada (`0..=100`).
    pub memory_used_percent: u8,
    /// Memória física em uso em MiB.
    pub memory_used_mb: u64,
    /// Memória física total instalada em MiB.
    pub memory_total_mb: u64,
    /// Histórico rolante de até `36` percentuais recentes de memória física (`0..=100`).
    pub memory_history: Vec<u8>,
    /// Tempo de atividade contínua do sistema em segundos (`GetTickCount64`).
    pub uptime_seconds: u64,
    /// Nome curto do adaptador gráfico principal (DXGI `IDXGIAdapter3`).
    pub gpu_name: String,
    /// Utilização combinada do motor GPU (`0..=100`) medida via PDH (`\GPU Engine`).
    pub gpu_percent: u8,
    /// Histórico rolante de até `36` amostras recentes de GPU (`0..=100`).
    pub gpu_history: Vec<u8>,
    /// Memória de vídeo dedicada atualmente em uso em MiB.
    pub gpu_vram_used_mb: u64,
    /// Memória de vídeo dedicada total do adaptador em MiB.
    pub gpu_vram_total_mb: u64,
    /// Memória compartilhada alocada à GPU em MiB.
    pub gpu_shared_mb: u64,
    /// Todas as placas de vídeo, na ordem do Windows. Os campos `gpu_*` acima resumem a principal.
    pub gpus: Vec<GadgetsGpuV1>,
    /// Taxa instantânea agregada de recebimento de rede em KiB/s.
    pub net_rx_kbps: u32,
    /// Taxa instantânea agregada de envio de rede em KiB/s.
    pub net_tx_kbps: u32,
    /// Histórico rolante de até `36` amostras da soma RX+TX em KiB/s.
    pub net_history_kbps: Vec<u32>,
    /// Nome curto da interface física ativa principal.
    pub net_adapter_name: String,
    /// Unidades locais fixas monitoradas (`C:`, `D:`, ...).
    pub disks: Vec<GadgetsDiskTelemetryV1>,
    /// Principais processos agregados ordenados por RAM (somente leitura na Onda 2).
    pub top_processes: Vec<GadgetsProcessSampleV1>,
    /// `true` se uma bateria de sistema estiver presente.
    pub battery_present: bool,
    /// Percentual de carga da bateria (`None` quando desktop sem bateria).
    pub battery_percent: Option<u8>,
    /// `true` enquanto carregando.
    pub battery_charging: bool,
    /// Algum aplicativo está usando a câmera.
    #[serde(default)]
    pub camera_in_use: bool,
    /// Aparelhos Bluetooth conectados que informam carga.
    #[serde(default)]
    pub device_batteries: Vec<GadgetsDeviceBatteryV1>,
    /// `true` quando alimentado na tomada AC.
    pub ac_online: bool,
    /// Segundos sem entrada de teclado/mouse via `GetLastInputInfo`.
    pub idle_seconds: u32,
    /// Estado consolidado de áudio WASAPI.
    pub audio: GadgetsAudioTelemetryV1,
    /// Monitores físicos e estado de brilho (`DDC/CI` + `WMI`).
    pub displays: Vec<GadgetsMonitorBrightnessV1>,
    /// Planos de energia disponíveis e ativo atual no Windows.
    pub power_plans: Vec<GadgetsPowerPlanV1>,
    /// Adaptadores de rede ativos enumerados via `GetIfTable2`.
    pub net_adapters: Vec<GadgetsNetworkAdapterV1>,
    /// Host atualmente monitorado pelo teste periódico de latência (`""` quando desativado).
    pub ping_host: String,
    /// Última latência medida em milissegundos (`None` quando indisponível ou desativado).
    pub ping_ms: Option<u32>,
    /// Indica se o último teste para `ping_host` respondeu dentro do limite.
    pub ping_ok: bool,
    /// Perfis/modos de vídeo reais enumerados no Windows (`EnumDisplaySettingsW`, widget `display-profiles`).
    pub display_profiles: Vec<GadgetsDisplayModeV1>,
    /// Tarefas locais e servidores de desenvolvimento allowlisted (`task-runner` e `dev-servers`).
    pub dev_tasks: Vec<GadgetsDeckTaskStatusV1>,
}

impl Default for GadgetsSystemTelemetryV1 {
    fn default() -> Self {
        Self {
            collected_at_epoch: 0,
            collector_backend: "initializing".to_owned(),
            cpu_percent: 0,
            cpu_history: Vec::new(),
            cpu_brand: "Processador local".to_owned(),
            cpu_logical_cores: 0,
            cpu_temp_c: None,
            memory_used_percent: 0,
            memory_used_mb: 0,
            memory_total_mb: 0,
            memory_history: Vec::new(),
            uptime_seconds: 0,
            gpu_name: "Adaptador gráfico local".to_owned(),
            gpu_percent: 0,
            gpu_history: Vec::new(),
            gpu_vram_used_mb: 0,
            gpu_vram_total_mb: 0,
            gpu_shared_mb: 0,
            gpus: Vec::new(),
            net_rx_kbps: 0,
            net_tx_kbps: 0,
            net_history_kbps: Vec::new(),
            net_adapter_name: "Rede local".to_owned(),
            disks: Vec::new(),
            top_processes: Vec::new(),
            battery_present: false,
            battery_percent: None,
            battery_charging: false,
            camera_in_use: false,
            device_batteries: Vec::new(),
            ac_online: true,
            idle_seconds: 0,
            audio: GadgetsAudioTelemetryV1::default(),
            displays: Vec::new(),
            power_plans: Vec::new(),
            net_adapters: Vec::new(),
            ping_host: String::new(),
            ping_ms: None,
            ping_ok: false,
            display_profiles: Vec::new(),
            dev_tasks: Vec::new(),
        }
    }
}

/// Evento incremental leve emitido a cada coleta de telemetria Windows enquanto a aba `Gadgets` está ativa.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsTelemetryTickEventV1 {
    /// Identificador fixo `"tokibi.gadgets.hub"`.
    pub contract: String,
    /// Versão fechada do esquema (`1`).
    pub schema_version: u16,
    /// Telemetria nativa recém-coletada pelo adaptador Windows.
    pub system: GadgetsSystemTelemetryV1,
    /// IDs de regras recalculados imediatamente diante da nova telemetria.
    pub active_rule_ids: Vec<String>,
    /// Ciclo atualizado do Companion `1:1`.
    pub companion_anim: GadgetsLiveCompanionAnimV1,
    /// Etiqueta PT-BR correspondente ao estado do Companion.
    pub companion_badge: String,
    /// Página ativa no momento, para a prévia acompanhar trocas automáticas.
    #[serde(default)]
    pub active_page_id: String,
    /// Sinais vivos opcionais atualizados no mesmo ciclo (mídia SMTC Windows, foco, eventos compartilhados).
    #[serde(default)]
    pub live_signals: Option<GadgetsLiveSignalsV1>,
}

/// Comandos fechados permitidos para controle de áudio via adaptador WASAPI sem shell externo.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum GadgetsAudioControlCommandV1 {
    /// Ajusta o volume mestre do dispositivo padrão de saída (`0..=100`).
    MasterVolume { percent: u8 },
    /// Silencia ou restaura o dispositivo padrão de saída.
    MasterMute { muted: bool },
    /// Silencia ou restaura o microfone padrão de captura.
    MicMute { muted: bool },
    /// Ajusta o volume/ganho do microfone padrão (`0..=100`).
    MicVolume { percent: u8 },
    /// Silencia todas as saídas e entradas ativas, ou devolve a cada uma o mudo que tinha antes.
    PanicMute { muted: bool },
    /// Ajusta volume de um endpoint enumerado pelo seu ID curto opaco (`out_0`, `in_0`).
    DeviceVolume { device_id: String, percent: u8 },
    /// Alterna mudo de um endpoint enumerado pelo seu ID curto opaco.
    DeviceMute { device_id: String, muted: bool },
    /// Ajusta volume de uma sessão de aplicativo listada pelo `session_key`.
    AppVolume { session_key: String, percent: u8 },
    /// Alterna mudo de uma sessão de aplicativo listada pelo `session_key`.
    AppMute { session_key: String, muted: bool },
    /// Torna padrão do Windows um endpoint enumerado (`out_0`, `in_0`).
    /// `role` aceita `all`, `console` (multimídia) ou `communications` (chamadas).
    SetDefaultDevice { device_id: String, role: String },
    /// Ajusta volumes independentes dos canais esquerdo/direito (`audio-balance`).
    ChannelBalance {
        left_percent: u8,
        right_percent: u8,
        /// Saída enumerada; ausente usa a saída padrão.
        #[serde(default)]
        device_id: Option<String>,
    },
    /// Ativa ou solta transmissão momentânea do microfone restaurando o mudo anterior (`push-to-talk`).
    PushToTalk {
        active: bool,
        /// Entrada enumerada; ausente usa o microfone padrão.
        #[serde(default)]
        device_id: Option<String>,
        /// `true` quando a interface renova o comando enquanto o botão está pressionado.
        /// Sem renovação, o microfone volta sozinho ao estado anterior.
        #[serde(default)]
        hold: bool,
    },
    /// Aplica perfil de áudio fechado no WASAPI (`balanced`, `call_focus`, `music_hi`, `silent_night`).
    ApplyAudioProfile { profile_id: String },
    /// Habilita/desabilita redução automática de volume de aplicativos durante uso do microfone (`audio-ducking`).
    SetDucking { enabled: bool, level_percent: u8 },
    /// Define roteamento/priorização WASAPI entre sessões (`normal`, `solo`, `duck_others`).
    SetAppRouting {
        mode: String,
        session_key: Option<String>,
    },
}

/// Comandos fechados e estritamente allowlisted do Control Deck Onda 2 para Windows, janelas, som, mídia e tarefas.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum GadgetsDeckCommandV1 {
    /// Alterna áreas de trabalho virtuais ou abre Task View no Windows (`prev`, `next`, `new`, `close`, `taskview`).
    DesktopAction { action: String },
    /// Redimensiona/posiciona a janela em foco no monitor ativo (`left`, `right`, `max`, `restore`, `center`, `top_left`, `top_right`, `bottom_left`, `bottom_right`, `minimize`).
    WindowLayout { preset: String },
    /// Envia tecla fechada de controle de apresentação/slides (`start`, `current`, `prev`, `next`, `blank`, `end`).
    Presentation { action: String },
    /// Reproduz efeito sonoro sintetizado em memória no dispositivo padrão via Win32 `PlaySoundW` (`chime`, `bell`, `alert`, `fanfare`, `click`, `success`).
    SoundCue { cue_id: String },
    /// Aplica cena rápida de brilho em todas as telas controláveis (`night`, `reading`, `work`, `bright`).
    DisplayScene { scene_id: String },
    /// Dispara tecla de macro contextual segura mapeada ao app em foco (`save`, `palette`, `close_tab`, `next_tab`, `prev_tab`, `find`, `term`, `undo`, `zoom_in`, `zoom_out`, `reload`).
    AppConsoleKey { action_id: String },
    /// Abre um jogo instalado pelo cartão `widget_id`, que precisa estar salvo e permitir abrir jogos.
    SteamLaunch {
        app_id: u32,
        #[serde(default)]
        widget_id: String,
    },
    /// Abre no navegador do PC um artigo mostrado pelo cartão `widget_id`, se ele permitir.
    OpenArticle { widget_id: String, url: String },
    /// Executa uma ação do PC pelo cartão `widget_id`, que precisa estar salvo e autorizado.
    ///
    /// `action`: `lock`, `screen_off`, `sleep`, `restart`, `shutdown`, `power_cancel`, `close_process`,
    /// `end_process`, `run_script`, `type_snippet`, `type_dictation`, `windows_dictation`, `service_start`,
    /// `service_stop` ou `service_restart`.
    Pc {
        widget_id: String,
        action: String,
        /// Nome do processo ou do serviço, código do script ou do trecho, ou o texto ditado.
        #[serde(default)]
        target: String,
    },
    /// Controla a rádio, o Spotify ou o Plex pelo cartão `widget_id`.
    ///
    /// `action`: `radio_play`, `radio_stop`, `radio_volume`, `spotify_play`, `spotify_save`, `spotify_unsave`,
    /// `plex_play` ou `plex_playlist`.
    Music {
        widget_id: String,
        action: String,
        #[serde(default)]
        target: String,
        /// Volume de 0 a 100, só em `radio_volume`.
        #[serde(default)]
        value: i64,
    },
    /// Controla um aparelho da rede local pelo cartão `widget_id`.
    ///
    /// `action`: `ha_toggle`, `ha_level`, `pad` ou `fader`.
    Device {
        widget_id: String,
        action: String,
        /// Entidade do Home Assistant ou posição do pad na lista do cartão.
        target: String,
        /// Nível de 0 a 100, em `ha_level` e `fader`.
        #[serde(default)]
        value: i64,
    },
    /// Controla o Docker, inicia um workflow do GitHub ou abre um aplicativo pelo cartão `widget_id`.
    ///
    /// `action`: `docker_start`, `docker_stop`, `docker_restart`, `workflow_run` ou `app_open`.
    Tool {
        widget_id: String,
        action: String,
        /// Código do container, do workflow ou do aplicativo, como aparece no estado.
        target: String,
    },
    /// Executa uma ação de agenda ou de reunião pelo cartão `widget_id`, que precisa estar salvo.
    ///
    /// `action`: `open_event`, `mic`, `camera`, `share`, `hand`, `leave`, `discord_mute`, `discord_deafen`,
    /// `discord_leave`, `discord_join`, `profile_start` ou `profile_end`.
    Call {
        widget_id: String,
        action: String,
        /// Código do evento ou do canal de voz.
        #[serde(default)]
        target: String,
        /// Estado desejado em `discord_mute` e `discord_deafen`.
        #[serde(default)]
        on: bool,
    },
    /// Controla o OBS deste PC pelo cartão `widget_id`, que precisa estar salvo e permitir o controle.
    ///
    /// `action`: `scene`, `source`, `mute`, `volume`, `stream`, `record`, `pause`, `replay`, `save_replay`,
    /// `transition`, `duration` ou `camera`. Cada uma usa só os campos de que precisa.
    Obs {
        widget_id: String,
        action: String,
        /// Cena, entrada de áudio ou transição, como aparece no estado.
        #[serde(default)]
        name: String,
        /// Número da fonte, volume de 0 a 100 ou duração em milissegundos.
        #[serde(default)]
        value: i64,
        /// Estado desejado nas ações de ligar e desligar.
        #[serde(default)]
        on: bool,
    },
    /// Executa ou encerra tarefa allowlisted pelo ID registrado em `dev_tasks` (`run`, `start`, `stop`).
    DevTaskAction { task_id: String, op: String },
    /// Configura (`minutes > 0`) ou cancela (`0`) timer para dormir com atenuação gradual WASAPI + pausa SMTC.
    MediaSleepTimer {
        minutes: u16,
        /// Player a pausar; ausente usa o que estiver selecionado no fim do prazo.
        #[serde(default)]
        source_id: Option<String>,
    },
    /// Controla um player (`playpause`, `next`, `prev`, `seek`, `shuffle_toggle`, `repeat_cycle`).
    MediaControl {
        action: String,
        /// Player pelo ID da lista de sessões; ausente usa o selecionado.
        #[serde(default)]
        source_id: Option<String>,
        /// Posição em segundos, usada somente em `seek`.
        #[serde(default)]
        position_sec: Option<u32>,
    },
    /// Alterna modo de reprodução SMTC (`shuffle_toggle`, `repeat_cycle`, `source_next`).
    MediaMode { mode: String },
    /// Fixa pelo ID qual player SMTC aberto recebe os comandos do Deck (`media-sources`); `auto` volta a seguir o que toca.
    MediaSelectSource { source_id: String },
}

/// Metadados seguros e estado local de uma dependência externa instalada ou recomendada para widgets do Hub.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct GadgetsWidgetDependencyStatusV1 {
    /// Identificador fechado na permit-list Rust (`github_cli`, `obs_studio`, `docker_desktop`, etc.).
    pub id: String,
    /// Nome amigável exibido na interface do usuário.
    pub name: String,
    /// Identificador exato oficial do Windows Package Manager (`winget install --id ...`).
    pub winget_id: String,
    /// Link oficial HTTPS para download ou documentação da dependência.
    pub download_url: String,
    /// Instrução curta de pós-instalação (ex.: autenticar CLI ou ativar WebSocket no OBS).
    pub post_install_note: String,
    /// Indica se o executável correspondente foi localizado no Windows sem depender do shell.
    pub installed: bool,
    /// Situação operacional atual (`installed`, `missing` ou `failed`).
    pub status: String,
    /// Último código de erro fechado quando uma instalação direta falhar (`None` quando ok).
    pub last_error_code: Option<String>,
}
