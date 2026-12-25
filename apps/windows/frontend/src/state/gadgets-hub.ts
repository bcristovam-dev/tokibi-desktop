import type { WeatherDailyPoint, WeatherHourlyPoint } from "./weather.js";
import { fontScale } from "./gadgets-appearance.js";

/** Identificador estável do contrato versionado do módulo Tokibi Gadgets Hub. */
export const GADGETS_HUB_CONTRACT_ID = "tokibi.gadgets.hub";
/** Versão fechada do esquema compartilhado entre Core Rust, Tauri e frontend. */
export const GADGETS_HUB_SCHEMA_VERSION = 1;
/** Nome do evento Tauri emitido quando o backend atualiza o snapshot completo do Hub. */
export const GADGETS_HUB_STATE_EVENT = "tokibi-gadgets-hub-state";
/** Identificador estável do contrato de mídia consumido pelas superfícies do dock. */
export const GADGETS_MEDIA_PLAYBACK_CONTRACT_ID = "tokibi.gadgets.media-playback";
/** Versão fechada do recorte de estado global de mídia. */
export const GADGETS_MEDIA_PLAYBACK_SCHEMA_VERSION = 1;
/** Evento Tauri que transporta somente o estado de mídia para a ilha. */
export const GADGETS_MEDIA_PLAYBACK_STATE_EVENT = "tokibi-gadgets-media-playback-state";
/** Nome do evento leve emitido a cada coleta nativa Windows (`Onda 2`) quando a aba está aberta. */
export const GADGETS_TELEMETRY_EVENT = "tokibi-gadgets-telemetry";

/** Dimensão horizontal fixa da grade principal Mobile (`12×6`). */
export const GADGETS_GRID_COLS = 12;
/** Dimensão vertical fixa da grade principal Mobile (`12×6`). */
export const GADGETS_GRID_ROWS = 6;

export type GadgetsCompanionMode = "anchored" | "corner" | "hidden";
export type GadgetsShortcutAction = "program" | "url" | "command" | "macro";
export type GadgetsRuleActionKind = "goto" | "notify" | "push" | "shortcut";
export type GadgetsDeviceKind = "android12x6" | "esp32_s3";
export type GadgetsLiveCompanionAnim = "idle" | "dancing" | "focus" | "warning" | "cast" | "sleeping";
export type GadgetsMediaPlaybackSource = "tokibi_music" | "windows_smtc" | "last_known" | "none";

/** Estado global versionado de mídia enviado às superfícies do dock, sem configuração do Hub. */
export interface GadgetsMediaPlaybackState {
  contract: string;
  schemaVersion: number;
  stateRevision: number;
  source: GadgetsMediaPlaybackSource;
  isPlaying: boolean;
  title: string;
  artist: string;
  provider: string;
  artworkDataUrl: string | null;
  positionSeconds: number | null;
  durationSeconds: number | null;
  canPlayPause: boolean;
  canPrevious: boolean;
  canNext: boolean;
  canSeek: boolean;
  shuffleEnabled: boolean | null;
  repeatMode: string;
}

/** Valida o contrato estreito de mídia recebido por IPC antes de usar os dados no DOM.
 * @param raw Carga desconhecida do comando Tauri ou do evento dedicado (entrada).
 * @returns Snapshot normalizado com textos, arte e segundos dentro dos limites de apresentação.
 */
export function validateGadgetsMediaPlaybackState(raw: unknown): GadgetsMediaPlaybackState {
  if (!raw || typeof raw !== "object") {
    throw new Error("gadgets_media_playback_state_invalid");
  }
  const state = raw as Record<string, unknown>;
  const validSources: readonly GadgetsMediaPlaybackSource[] = ["tokibi_music", "windows_smtc", "last_known", "none"];
  const isBoundedSeconds = (value: unknown): value is number | null =>
    value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 86_400);
  const artwork = state.artworkDataUrl;
  const validArtwork = artwork === null || (
    typeof artwork === "string" &&
    artwork.length <= 24_576 &&
    (artwork.startsWith("data:image/jpeg;base64,") || artwork.startsWith("data:image/png;base64,"))
  );
  if (
    state.contract !== GADGETS_MEDIA_PLAYBACK_CONTRACT_ID ||
    state.schemaVersion !== GADGETS_MEDIA_PLAYBACK_SCHEMA_VERSION ||
    typeof state.stateRevision !== "number" ||
    !Number.isSafeInteger(state.stateRevision) ||
    state.stateRevision < 0 ||
    typeof state.source !== "string" ||
    !validSources.includes(state.source as GadgetsMediaPlaybackSource) ||
    typeof state.isPlaying !== "boolean" ||
    typeof state.title !== "string" ||
    state.title.length > 256 ||
    typeof state.artist !== "string" ||
    state.artist.length > 192 ||
    typeof state.provider !== "string" ||
    state.provider.length > 96 ||
    !validArtwork ||
    !isBoundedSeconds(state.positionSeconds) ||
    !isBoundedSeconds(state.durationSeconds) ||
    typeof state.canPlayPause !== "boolean" ||
    typeof state.canPrevious !== "boolean" ||
    typeof state.canNext !== "boolean" ||
    typeof state.canSeek !== "boolean" ||
    !(state.shuffleEnabled === null || typeof state.shuffleEnabled === "boolean") ||
    typeof state.repeatMode !== "string" ||
    state.repeatMode.length > 24
  ) {
    throw new Error("gadgets_media_playback_state_invalid");
  }
  return state as unknown as GadgetsMediaPlaybackState;
}

/** Posicionamento e opções serializadas de um widget dentro da grade `12×6`. */
export interface GadgetsWidgetPlacement {
  id: string;
  type: string;
  title: string;
  sub: string;
  col: number;
  row: number;
  w: number;
  h: number;
  options: Record<string, string>;
}

/** Página configurável do dispositivo móvel ou `ESP32-S3` com controle por página do Companion `1:1`. */
/** Página própria da placa `ESP32-S3`, separada das páginas do celular. */
export interface GadgetsBoardPage {
  id: string;
  name: string;
  /** Emoji da página, mostrado nas abas; a placa desenha um ícone parecido. */
  icon?: string;
  boardWidgets?: GadgetsWidgetPlacement[];
}

export interface GadgetsPageConfig {
  id: string;
  name: string;
  icon: string;
  shown: boolean;
  idleReturn: string;
  companionMode: GadgetsCompanionMode;
  widgets: GadgetsWidgetPlacement[];
  /** Layout próprio da placa ESP32 (grade 4×3); ausente = a placa usa os blocos do celular. */
  boardWidgets?: GadgetsWidgetPlacement[];
}

/** Atalho local acionado exclusivamente pelo `id` enviado pelos dispositivos. */
export interface GadgetsShortcutConfig {
  id: string;
  label: string;
  icon: string;
  color: string;
  action: GadgetsShortcutAction;
  target: string;
  args: string;
  cwd: string;
  toggle: boolean;
  active: boolean;
  longPressId: string;
}

/** Regra `Quando → Então` avaliada localmente no Core Rust. */
export interface GadgetsRuleConfig {
  id: string;
  name: string;
  enabled: boolean;
  when: string;
  matchExpr: string;
  op: string;
  arg: string;
  forSec: number;
  then: GadgetsRuleActionKind;
  pageId: string;
  shortcutId: string;
  pushKey: string;
  pushValue: string;
  text: string;
  level: string;
  whileActive: boolean;
  days: string;
  during: string;
  cooldownMin: number;
  priority: number;
  countdownSec: number | null;
}

/** Preferências de espelhamento do Companion Tokibi `1:1` (Opção C). */
export interface GadgetsCompanionSyncConfig {
  characterId: "tokibi_maguinho" | "tokibi_v5" | "tokibi_pearl" | "tokibi_obsidian";
  outfitId: "marfim_solar" | "musgo_relicario" | "obsidiana_arcana" | "carmesim_forja";
  reactMusic: boolean;
  reactAi: boolean;
  reactFocus: boolean;
}

/** Preferências visuais, de tela, mudança de página e aparência global dos painéis conectados. */
export interface GadgetsDisplayConfig {
  homePage: string;
  idleReturnSec: number;
  switchCountdownSec: number;
  cornerRadius: number;
  burnInShift: boolean;
  showSeconds: boolean;
  hour12: boolean;
  pageBar: string;
  pageBarSide: string;
  surface: string;
  font: string;
  accent: string;
  fontSize: number | null;
  radius: number | null;
  widgetGap: number | null;
  widgetPadding: number | null;
  pagePadding: number | null;
  previewPageId: string;
  border: string;
  shadow: string;
  language: string;
  theme: string;
  orientation: string;
  artTint: boolean;
  vibrate: boolean;
  finishToast: boolean;
  volumeKeys: boolean;
  autoBrightness: boolean;
  nightWhenDark: boolean;
  nightWhenUnreachable: boolean;
  proximityWake: boolean;
  controlsTop: boolean;
  unreachableNightDelayMin: number;
  idleDimMin: number;
  touchGraceSec: number;
  minDwellSec: number;
  holdMaxMin: number;
  nightBrightnessPercent: number;
}

/** Retorna valores padrão de `display` garantindo compatibilidade retroativa com JSON legado. */
export function makeDefaultDisplayConfig(): GadgetsDisplayConfig {
  return {
    homePage: "home",
    idleReturnSec: 90,
    switchCountdownSec: 3,
    cornerRadius: 14,
    burnInShift: true,
    showSeconds: true,
    hour12: false,
    pageBar: "dots",
    pageBarSide: "bottom",
    surface: "inherit",
    font: "original",
    accent: "#2ee0b6",
    fontSize: null,
    radius: null,
    widgetGap: null,
    widgetPadding: null,
    pagePadding: null,
    previewPageId: "",
    border: "original",
    shadow: "original",
    language: "pt-BR",
    theme: "default",
    orientation: "landscape",
    artTint: true,
    vibrate: true,
    finishToast: true,
    volumeKeys: false,
    autoBrightness: false,
    nightWhenDark: false,
    nightWhenUnreachable: false,
    proximityWake: true,
    controlsTop: false,
    unreachableNightDelayMin: 2,
    idleDimMin: 0,
    touchGraceSec: 20,
    minDwellSec: 15,
    holdMaxMin: 30,
    nightBrightnessPercent: 8,
  };
}

/** Preferências de Ping e seleção de adaptadores de rede em `Geral › Ping`. */
export interface GadgetsPingConfig {
  host: string;
  selectedAdapters: string[];
}

/** Retorna configuração padrão de Ping caso snapshot legado omita `general.ping`. */
export function makeDefaultPingConfig(): GadgetsPingConfig {
  return {
    host: "1.1.1.1",
    selectedAdapters: [],
  };
}

/** Dispositivo alvo configurado no Hub (`Android 12×6` ou `ESP32-S3`). */
export interface GadgetsDeviceTarget {
  id: string;
  name: string;
  kind: GadgetsDeviceKind;
  linkLabel: string;
  showAllPages: boolean;
}

/** Preferências de Clima & Modelo Open-Meteo configuráveis em `Geral › Clima`. */
export interface GadgetsWeatherConfig {
  mode: "auto" | "manual";
  city: string;
  region: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  temperatureUnit: "celsius" | "fahrenheit";
  forecastModel: "auto" | "gfs_seamless" | "ecmwf_ifs025" | "icon_seamless" | "ukmo_seamless";
}

/** Retorna preferências padrão válidas para o card `Clima` caso snapshot antigo omita o bloco. */
export function makeDefaultWeatherConfig(): GadgetsWeatherConfig {
  return {
    mode: "auto",
    city: "São Paulo",
    region: "",
    countryCode: "BR",
    latitude: -23.547,
    longitude: -46.636,
    temperatureUnit: "celsius",
    forecastModel: "auto",
  };
}

/** Preferências das bridges físicas USB ADB (`Android 12×6`) e Serial / Wi-Fi `RGB565` (`ESP32-S3`). */
export interface GadgetsConnectionConfig {
  adbPath: string;
  selectedAdbSerial: string;
  adbReversePort: number;
  adbAutoOpenUrl: boolean;
  esp32Transport: "auto" | "serial" | "wifi";
  esp32SerialPort: string;
  esp32BaudRate: number;
  esp32WifiHost: string;
  esp32WifiPort: number;
  esp32FrameFormat: "rgb565_full" | "state_json";
}

/** Retorna configuração padrão para bridges ADB e ESP32-S3 caso snapshot legado omita `general.connection`. */
export function makeDefaultConnectionConfig(): GadgetsConnectionConfig {
  return {
    adbPath: "",
    selectedAdbSerial: "",
    adbReversePort: 0,
    adbAutoOpenUrl: false,
    esp32Transport: "auto",
    esp32SerialPort: "",
    esp32BaudRate: 921_600,
    esp32WifiHost: "",
    esp32WifiPort: 8765,
    esp32FrameFormat: "rgb565_full",
  };
}

/** Preferências de monitoramento de Cotas de IA, sessões CLI e GitHub em `Geral › IA & Hooks`. */
export interface GadgetsAiConfig {
  claudeEnabled: boolean;
  codexEnabled: boolean;
  chatgptEnabled: boolean;
  antigravityEnabled: boolean;
  githubEnabled: boolean;
  quotaDisplay: "remaining" | "used";
}

/** Retorna configuração padrão de monitoramento IA/GitHub quando snapshot legado omitir `general.ai`. */
export function makeDefaultAiConfig(): GadgetsAiConfig {
  return {
    claudeEnabled: true,
    codexEnabled: true,
    chatgptEnabled: true,
    antigravityEnabled: true,
    githubEnabled: true,
    quotaDisplay: "remaining",
  };
}

/** Configurações gerais persistidas sem segredos em `%LOCALAPPDATA%\Tokibi\hub-config-v1.json`. */
export interface GadgetsGeneralConfig {
  display: GadgetsDisplayConfig;
  companion: GadgetsCompanionSyncConfig;
  weather: GadgetsWeatherConfig;
  ping: GadgetsPingConfig;
  connection: GadgetsConnectionConfig;
  ai: GadgetsAiConfig;
  devices: GadgetsDeviceTarget[];
  webhookLanEnabled: boolean;
  webhookPort: number;
  nightEnabled: boolean;
  nightStart: string;
  nightEnd: string;
  allowProcessKillOptIn: boolean;
  allowPowerOptIn: boolean;
  allowTrackpadOptIn: boolean;
  seededDefaultsRev?: number;
}

/** Configuração persistida completa trocada com o comando `save_gadgets_hub_config`. */
export interface GadgetsPersistedConfig {
  schemaVersion: number;
  pages: GadgetsPageConfig[];
  /** Telas da placa `ESP32-S3`, na ordem em que aparecem nela. */
  boardPages?: GadgetsBoardPage[];
  shortcuts: GadgetsShortcutConfig[];
  rules: GadgetsRuleConfig[];
  general: GadgetsGeneralConfig;
}

/** Valor enviado via webhook local ou botão de teste no Hub. */
export interface GadgetsWebhookValue {
  key: string;
  valueDisplay: string;
  unit: string;
  sub: string;
  level: string;
  updatedAt: string;
  updatedAtEpoch?: number;
  expiresAtEpoch?: number | null;
}

/** Estado ao vivo dos servidores HTTP loopback (`127.0.0.1`) e HTTPS TLS LAN (`Onda 2 Frente 2`). */
export interface GadgetsWebhookServerStatus {
  loopbackActive: boolean;
  loopbackPort: number;
  loopbackError: string | null;
  lanEnabled: boolean;
  lanActive: boolean;
  lanPort: number;
  lanHostIp: string;
  lanCertFingerprint: string;
  lanError: string | null;
  activePageId: string;
  requestsAccepted: number;
  requestsRejected: number;
  lastEventLabel: string;
}

/** Cria estrutura padrão para status de servidor HTTP/TLS quando ausente em mocks antigos. */
export function makeDefaultWebhookServerStatus(port = 9475): GadgetsWebhookServerStatus {
  return {
    loopbackActive: false,
    loopbackPort: port,
    loopbackError: null,
    lanEnabled: false,
    lanActive: false,
    lanPort: port + 1,
    lanHostIp: "127.0.0.1",
    lanCertFingerprint: "",
    lanError: null,
    activePageId: "home",
    requestsAccepted: 0,
    requestsRejected: 0,
    lastEventLabel: "",
  };
}

/** Notificação registrada no histórico local de alertas do Hub. */
export interface GadgetsNotificationItem {
  title: string;
  text: string;
  level: string;
  at: string;
}

/** Janela individual de consumo de um provedor de IA (`5 horas`, `Semanal`, buckets). */
export interface GadgetsAiQuotaWindow {
  id: string;
  label: string;
  usedPercent: number;
  remainingPercent: number;
  resetsAtEpoch?: number | null;
  windowMinutes: number;
}

/** Cota e telemetria sanitizada de sessão de um provedor de IA (`claude`, `codex`, `chatgpt`, `antigravity`). */
export interface GadgetsAiProviderQuota {
  provider: string;
  title: string;
  planLabel: string;
  authBadge: string;
  status: string;
  statusNote: string;
  updatedAtEpoch?: number | null;
  lastModel: string;
  lastEffort: string;
  sessionTotalTokens: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  reasoningTokens: number;
  contextUsedTokens: number;
  contextWindowTokens: number;
  creditsLabel: string;
  windows: GadgetsAiQuotaWindow[];
}

/** Categorias fechadas para callbacks de atividade de agentes. */
export type GadgetsAiActivityKind =
  | "unknown"
  | "session_started"
  | "session_resumed"
  | "turn_started"
  | "tool_started"
  | "tool_finished"
  | "awaiting_input"
  | "permission_requested"
  | "turn_finished"
  | "session_ended"
  | "interrupted"
  | "compacting"
  | "subagent_started"
  | "subagent_finished"
  | "updated";

/** Item sanitizado de sessão ativa, aguardando ou ociosa de CLI/IDE de IA. */
export interface GadgetsAiSessionItem {
  id: string;
  provider: string;
  clientLabel: string;
  projectLabel: string;
  modelLabel: string;
  state: string;
  stateLabel: string;
  /** Categoria fechada do último hook observado; `unknown` significa que não há callback útil. */
  activityKind: GadgetsAiActivityKind;
  updatedAtEpoch: number;
  sourceKind: string;
}

/** Pull request ou pedido de revisão resumido do GitHub sem diffs nem corpo privado. */
export interface GadgetsGithubPrItem {
  repo: string;
  number: number;
  title: string;
  ciState: string;
  ciLabel: string;
}

/** Resumo GitHub autenticado via CLI local (`@handle`, notificações, revisões e PRs). */
export interface GadgetsGithubSummary {
  status: string;
  handle: string;
  unreadNotifications: number;
  reviewRequestedCount: number;
  openPrsCount: number;
  reviewRequests: GadgetsGithubPrItem[];
  myPrs: GadgetsGithubPrItem[];
  statusNote: string;
  updatedAtEpoch?: number | null;
}

/** Jogo Steam atualmente em execução detectado localmente pelo Registro Windows (`RunningAppID`). */
export interface GadgetsSteamActiveGame {
  appId: number;
  title: string;
  coverDataUrl?: string | null;
  sessionSec: number;
  playtimeMinutes: number;
  stateLabel: string;
}

/** Jogo instalado na biblioteca local da Steam listado a partir dos manifestos `.acf`/`.vdf`. */
export interface GadgetsSteamGameItem {
  appId: number;
  title: string;
  coverDataUrl?: string | null;
  playtimeMinutes: number;
  lastPlayedEpoch: number;
  sizeOnDiskMb: number;
  runningNow: boolean;
}

/** Estado local da Steam (cliente instalado, jogo ativo agora e jogos recentes). */
export interface GadgetsSteamRuntime {
  steamInstalled: boolean;
  installedCount: number;
  activeGame?: GadgetsSteamActiveGame | null;
  recentGames: GadgetsSteamGameItem[];
}

/** Estado de instalação opt-in e recebimento ao vivo dos hooks de clientes CLI. */
export interface GadgetsAiHookStatus {
  provider: string;
  providerLabel: string;
  configPathMasked: string;
  configExists: boolean;
  installed: boolean;
  hooksCount: number;
  thirdPartyHooksCount: number;
  needsTrustReview: boolean;
  trustHint: string;
  lastEventEpoch?: number | null;
  statusNote: string;
}

/** Prévia de diff antes de confirmar instalação opt-in de hooks em arquivo CLI. */
export interface GadgetsAiHookPreview {
  provider: string;
  configPathMasked: string;
  installed: boolean;
  willCreateFile: boolean;
  eventsToAdd: string[];
  preservedThirdPartyCount: number;
  beforeExcerpt: string;
  afterExcerpt: string;
  trustHint: string;
}

/** Linha de letra sincronizada (LRC) ou simples retornada por `lyrics` para a faixa ativa. */
export interface GadgetsLyricLine {
  timeMs?: number | null;
  text: string;
}

/** Sessão SMTC disponível no Windows para alternância em `media-sources`. */
export interface GadgetsMediaSessionInfo {
  id: string;
  appName: string;
  provider: string;
  title: string;
  artist: string;
  playing: boolean;
  selected: boolean;
  /** Estado e comandos do player. Ausentes em hosts anteriores à 0.7.0. */
  posSec?: number | null;
  durSec?: number | null;
  canPlayPause?: boolean;
  canNext?: boolean;
  canPrev?: boolean;
  canSeek?: boolean;
  canShuffle?: boolean;
  canRepeat?: boolean;
  shuffle?: boolean | null;
  repeat?: string;
}

/** Telemetria real agregada dos módulos nativos (`Foco`, `Ritual`, `Clima`, `Painel Dev`, `Música`). */
export interface GadgetsLiveSignals {
  hostLabel: string;
  appVersion: string;
  focusPhase: string;
  focusRemainingSec: number;
  focusTotalSec?: number;
  focusDeadlineMs?: number | null;
  focusCueSeq?: number;
  focusCueVolume?: number;
  focusIntention: string;
  ritualDone: number;
  ritualTotal: number;
  weatherTempC: number | null;
  weatherLabel: string;
  weatherCity: string;
  weatherRegion?: string;
  weatherCountryCode?: string;
  weatherCondition?: string;
  weatherMode?: string;
  weatherLatitude?: number | null;
  weatherLongitude?: number | null;
  weatherTemperatureUnit?: string;
  weatherForecastModel?: string;
  weatherHighTempC?: number | null;
  weatherLowTempC?: number | null;
  weatherRainProbPercent?: number;
  weatherRainProbAvailable?: boolean;
  weatherHumidityPercent?: number;
  weatherErrorCode?: string | null;
  weatherApparentTempC?: number | null;
  weatherWindKmh?: number;
  weatherSunriseLabel?: string;
  weatherSunsetLabel?: string;
  weatherDaylightLabel?: string;
  weatherUvIndexMaxTenths?: number | null;
  weatherHourly?: WeatherHourlyPoint[];
  weatherDaily?: WeatherDailyPoint[];
  devCommitsToday: number;
  devWaitingAgents: number;
  devWorkingAgents: number;
  companionAnim: GadgetsLiveCompanionAnim;
  companionBadge: string;
  musicPlaying: boolean;
  musicSource?: GadgetsMediaPlaybackSource;
  musicTitle: string;
  musicArtist: string;
  musicProvider: string;
  musicArtworkDataUrl?: string | null;
  musicPosSec?: number | null;
  musicDurSec?: number | null;
  musicCanPlayPause?: boolean;
  musicCanNext?: boolean;
  musicCanPrev?: boolean;
  musicCanSeek?: boolean;
  mediaSessions?: GadgetsMediaSessionInfo[];
  mediaSourcePinned?: boolean;
  musicShuffle?: boolean | null;
  musicRepeat?: string;
  musicSleepRemainingSec?: number | null;
  musicSleepTotalSec?: number | null;
  foregroundApp?: string;
  foregroundTitle?: string;
  lyricsTrackKey?: string;
  lyricsStatus?: string;
  lyricsLines?: GadgetsLyricLine[];
  stateRevision?: number;
  companionBurstUntilEpochMs?: number;
  syncToastSeq?: number;
  syncToastText?: string;
  aiQuotas?: GadgetsAiProviderQuota[];
  aiSessions?: GadgetsAiSessionItem[];
  githubSummary?: GadgetsGithubSummary;
  aiHooks?: GadgetsAiHookStatus[];
  aiLastRefreshEpoch?: number | null;
  steamRuntime?: GadgetsSteamRuntime;
  web?: GadgetsWebData;
  images?: GadgetsCardImage[];
  obs?: GadgetsObsState;
  pc?: GadgetsPcState;
  calls?: Partial<GadgetsCallState>;
  tools?: Partial<GadgetsToolState>;
  devices?: Partial<GadgetsDeviceState>;
  music?: Partial<GadgetsMusicState>;
  steamFriends?: Partial<GadgetsSteamFriends>;
}

/** Leituras de uma placa de vídeo do PC. */
export interface GadgetsGpu {
  /** Nome do adaptador, com um número no fim quando há placas iguais. */
  name: string;
  percent: number;
  history: number[];
  vramUsedMb: number;
  vramTotalMb: number;
  sharedMb: number;
}

/** Telemetria de uma unidade fixa montada localmente (`C:`, `D:`, ...). */
export interface GadgetsDiskTelemetry {
  mount: string;
  label: string;
  usedGbTenths: number;
  totalGbTenths: number;
  usedPercent: number;
}

/** Amostra somente leitura de processo agrupado por executável sem caminhos completos ou argumentos. */
export interface GadgetsProcessSample {
  pid: number;
  name: string;
  memoryMb: number;
  cpuPercentTenths: number;
  instanceCount: number;
  iconDataUrl?: string | null;
}

/** Valida ícone PNG sanitizado (`data:image/png;base64,...`) com limite seguro para renderização em UI. */
export function sanitizeProcessIconDataUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 6_144) return null;
  const prefix = "data:image/png;base64,";
  if (!trimmed.startsWith(prefix)) return null;
  const b64 = trimmed.slice(prefix.length);
  if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return null;
  return trimmed;
}

/** Dispositivo WASAPI ativo disponível para controle individual de volume/mudo. */
export interface GadgetsAudioEndpoint {
  id: string;
  name: string;
  volumePercent: number;
  muted: boolean;
  isDefault: boolean;
  /** Padrão do Windows para chamadas. Ausente em hosts anteriores à 0.7.0, como os campos abaixo. */
  isDefaultCommunications?: boolean;
  peakPercent?: number;
  leftPeakPercent?: number;
  rightPeakPercent?: number;
  leftBalancePercent?: number;
  rightBalancePercent?: number;
}

/** Sessão ativa no mixer WASAPI por aplicativo. */
export interface GadgetsAudioSession {
  sessionKey: string;
  appName: string;
  volumePercent: number;
  muted: boolean;
  active: boolean;
  peakPercent: number;
}

/** Telemetria consolidada de saída, entrada, picos e mixer por aplicativo via WASAPI. */
export interface GadgetsAudioTelemetry {
  masterVolumePercent: number;
  masterMuted: boolean;
  masterPeakPercent: number;
  leftPeakPercent: number;
  rightPeakPercent: number;
  peakHistory: number[];
  defaultOutputName: string;
  micAvailable: boolean;
  micMuted: boolean;
  micInUse: boolean;
  micPeakPercent: number;
  micVolumePercent: number;
  defaultInputName: string;
  outputs: GadgetsAudioEndpoint[];
  inputs: GadgetsAudioEndpoint[];
  appSessions: GadgetsAudioSession[];
  leftBalancePercent?: number;
  rightBalancePercent?: number;
  activeProfileId?: string;
  pushToTalkActive?: boolean;
  duckingEnabled?: boolean;
  duckingLevelPercent?: number;
  duckingActive?: boolean;
  appRoutingMode?: string;
  appRoutingTargetKey?: string | null;
}

/** Modo de vídeo real enumerado para `display-profiles` via GDI `EnumDisplaySettingsW`. */
export interface GadgetsDisplayMode {
  id: string;
  name: string;
  width: number;
  height: number;
  refreshHz: number;
  primary: boolean;
}

/** Estado de tarefa ou servidor de desenvolvimento allowlisted (`task-runner` / `dev-servers`). */
export interface GadgetsDeckTaskStatus {
  id: string;
  label: string;
  kind: string;
  /** `idle`, `running`, `succeeded` ou `failed`. */
  status: string;
  summary: string;
  port?: number | null;
  active: boolean;
}

/** Notícia ou artigo dos cartões Hacker News e Feeds. */
export interface GadgetsWebArticle {
  title: string;
  url: string;
  epoch: number;
  points?: number | null;
  comments?: number | null;
}

/** Script autorizado no PC. O caminho não sai do host. */
export interface GadgetsPcScript {
  id: string;
  label: string;
  /** `idle`, `running`, `ok`, `failed`, `timeout`, `changed` ou `missing`. */
  status: string;
  /** Fim da saída, só dos scripts usados por um cartão com o controle ligado. */
  output: string;
  ranAt: number;
}

/** Container do Docker ou do Podman deste PC. */
export interface GadgetsContainer {
  id: string;
  name: string;
  image: string;
  /** Projeto do Compose, ou vazio. */
  project: string;
  running: boolean;
  detail: string;
  /** Uso de CPU em décimos de porcento. */
  cpuTenths: number | null;
  memory: string;
}

/** Última execução de um workflow do GitHub Actions. */
export interface GadgetsWorkflow {
  /** `dono/repo|arquivo.yml`. */
  id: string;
  /** `running`, `ok`, `failed`, `cancelled`, `none` ou `""`. */
  status: string;
  branch: string;
  epoch: number;
}

/** Aplicativo do menu Iniciar. O endereço dele não sai do host. */
export interface GadgetsPcApp {
  id: string;
  name: string;
}

/** Entidade do Home Assistant escolhida em um cartão. */
export interface GadgetsHaEntity {
  id: string;
  state: string;
  unit: string;
  on: boolean;
  /** Brilho, velocidade, abertura ou volume de 0 a 100. */
  percent?: number | null;
}

/** Aparelhos e serviços da rede local usados pelos cartões. */
export interface GadgetsDeviceState {
  pcName: string;
  /** `""`, `off`, `loading`, `ready`, `auth` ou `error`. */
  haStatus: string;
  entities: GadgetsHaEntity[];
  /** Última posição enviada por cada controle do Mixer externo, com a chave `cartão:posição`. */
  faders: Record<string, number>;
}

/** Amigo da Steam. */
export interface GadgetsSteamFriend {
  /** Código próprio do PC, que não é o SteamID. */
  id: string;
  name: string;
  /** `ingame`, `online`, `busy`, `away` ou `offline`. */
  state: string;
  game: string;
  lastSeenEpoch: number;
  /** Identificador do retrato na rota de imagens. */
  avatar: string;
}

/** Mudança percebida entre duas leituras da Steam. */
export interface GadgetsSteamEvent {
  epoch: number;
  name: string;
  /** `start`, `stop`, `online` ou `offline`. */
  kind: string;
  game: string;
}

/** Amigos da conta Steam conectada. */
export interface GadgetsSteamFriends {
  /** `""`, `off`, `loading`, `ready`, `auth`, `private` ou `error`. */
  status: string;
  friends: GadgetsSteamFriend[];
  events: GadgetsSteamEvent[];
  online: number;
  ingame: number;
  total: number;
}

/** Faixa de uma fila. */
export interface GadgetsTrack {
  id: string;
  title: string;
  artist: string;
}

/** Player ligado ao servidor Plex. */
export interface GadgetsPlexPlayer {
  id: string;
  name: string;
  playing: boolean;
  /** O player aceita comandos do servidor. */
  remote: boolean;
  /** Posição da faixa atual em `tracks`. */
  position: number;
  tracks: GadgetsTrack[];
}

export interface GadgetsPlexPlaylist {
  id: string;
  title: string;
  /** `audio` ou `video`. */
  kind: string;
  items: number;
}

/** Rádio, Spotify, Plex e áudio do PC. */
export interface GadgetsMusicState {
  /** `station` é `cartão:posição`; `status` é `""`, `loading`, `playing` ou `error`. */
  radio: { station: string; name: string; status: string; volume: number };
  /** `status`: `""`, `off`, `loading`, `ready`, `auth`, `premium` ou `error`. */
  spotify: { status: string; current?: GadgetsTrack | null; queue: GadgetsTrack[]; saved?: boolean | null };
  /** `status`: `""`, `off`, `loading`, `ready`, `auth` ou `error`. */
  plex: { status: string; server: string; players: GadgetsPlexPlayer[]; playlists: GadgetsPlexPlaylist[] };
  /** Aparelhos que estão ouvindo o som deste PC. */
  listeners: number;
}

/** Docker, workflows do GitHub e aplicativos do PC. */
export interface GadgetsToolState {
  /** `""`, `loading`, `ready`, `missing` ou `closed`. */
  dockerStatus: string;
  containers: GadgetsContainer[];
  /** `""`, `loading`, `ready`, `missing`, `auth`, `disabled` ou `error`. */
  githubStatus: string;
  workflows: GadgetsWorkflow[];
  apps: GadgetsPcApp[];
}

/** Ocorrência de um evento dos calendários ligados ao Painel. */
export interface GadgetsAgendaEvent {
  id: string;
  title: string;
  calendar: string;
  location: string;
  /** Início e fim em segundos UNIX. */
  start: number;
  end: number;
  allDay: boolean;
  /** Datas `AAAA-MM-DD` e horas `HH:MM` no fuso do PC. */
  day: string;
  time: string;
  endDay: string;
  endTime: string;
  /** O evento tem o endereço de uma reunião. O endereço fica no PC. */
  link: boolean;
}

/** Conta ou cadastro da aba Conexões. Nenhum segredo ou endereço vem do PC. */
export interface GadgetsConnection {
  id: string;
  /** Na lista: `off`, `saved` ou `error`. No teste: a situação informada pelo serviço. */
  state: string;
  /** Complemento curto, como o nome do servidor. */
  detail: string;
}

/** Calendário ligado ao Painel. O endereço não sai do host. */
export interface GadgetsAgendaCalendar {
  id: string;
  name: string;
  /** `loading`, `ready` ou `error`. */
  status: string;
}

/** Serviço em que a pessoa entra para ligar a agenda. */
export type CalendarProvider = "google" | "microsoft";

/** Conta de calendário ligada. A chave de acesso não sai do host. */
export interface CalendarAccount {
  id: string;
  provider: CalendarProvider;
  email: string;
  /** `ready`, ou `auth` quando é preciso entrar de novo. */
  state: string;
  calendars: Array<{ id: string; name: string; on: boolean }>;
}

/** Contas de calendário e o andamento de um pedido de entrada. */
export interface CalendarAccounts {
  /** `ready` diz se este Tokibi foi compilado com o registro do serviço. */
  providers: Array<{ id: CalendarProvider; ready: boolean }>;
  /** Serviço que espera a autorização no navegador, ou vazio. */
  waiting: string;
  /** Motivo de o último pedido não ter terminado, ou vazio. */
  problem: string;
  accounts: CalendarAccount[];
}

export interface GadgetsAgendaState {
  calendars: GadgetsAgendaCalendar[];
  events: GadgetsAgendaEvent[];
}

/** Estado do aplicativo do Discord neste PC. */
export interface GadgetsDiscordState {
  /** `""`, `off`, `connecting`, `closed`, `waiting`, `denied` ou `ready`. */
  status: string;
  muted: boolean;
  deafened: boolean;
  /** Canal de voz atual, ou vazio. */
  channelId: string;
  channel: string;
  server: string;
  members: Array<{ name: string; muted: boolean; deafened: boolean }>;
  channels: Array<{ id: string; name: string; server: string }>;
  notices: Array<{ title: string; text: string; epoch: number }>;
}

/** Agenda, Discord e reunião em andamento. */
export interface GadgetsCallState {
  agenda: GadgetsAgendaState;
  discord: GadgetsDiscordState;
  /** Cartão Perfis de reunião em uso, ou vazio. */
  activeProfile: string;
}

/** Serviço do Windows escolhido em um cartão. */
export interface GadgetsPcService {
  /** Nome interno do serviço. */
  id: string;
  label: string;
  /** `running`, `stopped`, `starting`, `stopping` ou `paused`. */
  status: string;
}

/** Permissões, scripts e trechos dos cartões de comandos do PC. */
export interface GadgetsPcState {
  powerAllowed: boolean;
  processAllowed: boolean;
  /** Permissão geral do trackpad e do ditado. */
  inputAllowed: boolean;
  /** `sleep`, `restart` ou `shutdown` durante a contagem, ou vazio. */
  pendingPower: string;
  pendingSec: number;
  scripts: GadgetsPcScript[];
  snippets: Array<{ id: string; label: string }>;
  services: GadgetsPcService[];
}

/** Estado do OBS deste PC, usado pelos cartões do OBS. */
export interface GadgetsObsState {
  /** `""`, `off`, `connecting`, `closed`, `auth` ou `ready`. */
  status: string;
  scene: string;
  /** Cenas na ordem do OBS, de cima para baixo. */
  scenes: string[];
  sources: Array<{ id: number; name: string; visible: boolean }>;
  /** Entradas de áudio, com o volume de 0 a 100. */
  inputs: Array<{ name: string; percent: number; muted: boolean }>;
  streamSec: number | null;
  recordSec: number | null;
  recordPaused: boolean;
  /** `null` quando o replay não está habilitado no OBS. */
  replay: boolean | null;
  camera: boolean | null;
  transition: string;
  transitions: string[];
  /** `null` em transições sem duração. */
  transitionMs: number | null;
}

/** Imagem atual de um cartão Imagem ou Porta-retrato. Os bytes são buscados à parte, pelo `id`. */
export interface GadgetsCardImage {
  source: string;
  id: string;
  /** `loading`, `ready`, `error`, `folder_missing` ou `folder_empty`. */
  status: string;
}

/** Dados da internet pedidos pelos cartões salvos. Estados: `""`, `loading`, `ready` e `error`. */
export interface GadgetsWebData {
  ratesDate: string;
  ratesStatus: string;
  /** Unidades de cada moeda por 1 euro, do dia mais antigo ao mais novo. */
  rates: Record<string, number[]>;
  coins: Array<{ id: string; currency: string; symbol: string; name: string; price: number; changePercent?: number | null; history: number[] }>;
  coinsStatus: string;
  stories: GadgetsWebArticle[];
  storiesStatus: string;
  feeds: Array<{ url: string; title: string; status: string; items: GadgetsWebArticle[] }>;
}

/** Bateria de um aparelho sem fio conectado ao PC. */
export interface GadgetsDeviceBattery {
  name: string;
  percent: number;
}

/** Monitor físico detectado via DDC/CI ou WMI com estado de brilho atual. */
export interface GadgetsMonitorBrightness {
  monitorId: string;
  name: string;
  brightnessPercent: number;
  supportsControl: boolean;
  backend: string;
}

/** Esquema de energia disponível no Windows. */
export interface GadgetsPowerPlan {
  guid: string;
  name: string;
  active: boolean;
}

/** Adaptador de rede ativo enumerado via `GetIfTable2`. */
export interface GadgetsNetworkAdapter {
  id: string;
  name: string;
  rxKbps: number;
  txKbps: number;
  active: boolean;
}

/** Telemetria nativa consolidada da estação Windows coletada pelo adaptador `Onda 2`. */
export interface GadgetsSystemTelemetry {
  collectedAtEpoch: number;
  collectorBackend: string;
  cpuPercent: number;
  cpuHistory: number[];
  cpuBrand: string;
  cpuLogicalCores: number;
  cpuTempC: number | null;
  memoryUsedPercent: number;
  memoryUsedMb: number;
  memoryTotalMb: number;
  /** Percentuais recentes de memória. Ausente em hosts anteriores ao histórico de RAM. */
  memoryHistory?: number[];
  uptimeSeconds: number;
  gpuName: string;
  gpuPercent: number;
  gpuHistory: number[];
  gpuVramUsedMb: number;
  gpuVramTotalMb: number;
  gpuSharedMb: number;
  /** Todas as placas de vídeo. Os campos `gpu*` acima resumem a principal. */
  gpus?: GadgetsGpu[];
  netRxKbps: number;
  netTxKbps: number;
  netHistoryKbps: number[];
  netAdapterName: string;
  disks: GadgetsDiskTelemetry[];
  topProcesses: GadgetsProcessSample[];
  batteryPresent: boolean;
  batteryPercent: number | null;
  batteryCharging: boolean;
  acOnline: boolean;
  idleSeconds: number;
  audio: GadgetsAudioTelemetry;
  displays: GadgetsMonitorBrightness[];
  powerPlans: GadgetsPowerPlan[];
  netAdapters: GadgetsNetworkAdapter[];
  pingHost: string;
  pingMs: number | null;
  pingOk: boolean;
  displayProfiles?: GadgetsDisplayMode[];
  devTasks?: GadgetsDeckTaskStatus[];
  deviceBatteries?: GadgetsDeviceBattery[];
  /** Algum aplicativo está usando a câmera. */
  cameraInUse?: boolean;
}

/** Evento incremental leve emitido pelo coletor Windows enquanto a aba está visível. */
export interface GadgetsTelemetryTickEvent {
  contract: string;
  schemaVersion: number;
  system: GadgetsSystemTelemetry;
  activeRuleIds: string[];
  companionAnim: GadgetsLiveCompanionAnim;
  companionBadge: string;
  /** Página ativa no motor, para a prévia acompanhar trocas automáticas. */
  activePageId?: string;
  liveSignals?: GadgetsLiveSignals | null;
}

/** Comando fechado aceito pelo adaptador WASAPI no backend Rust. */
export type GadgetsAudioControlCommand =
  | { kind: "master_volume"; percent: number }
  | { kind: "master_mute"; muted: boolean }
  | { kind: "mic_mute"; muted: boolean }
  | { kind: "mic_volume"; percent: number }
  | { kind: "panic_mute"; muted: boolean }
  | { kind: "device_volume"; deviceId: string; percent: number }
  | { kind: "device_mute"; deviceId: string; muted: boolean }
  | { kind: "app_volume"; sessionKey: string; percent: number }
  | { kind: "app_mute"; sessionKey: string; muted: boolean }
  | { kind: "set_default_device"; deviceId: string; role: string }
  | { kind: "channel_balance"; leftPercent: number; rightPercent: number; deviceId?: string }
  | { kind: "push_to_talk"; active: boolean; deviceId?: string | null; hold?: boolean }
  | { kind: "apply_audio_profile"; profileId: string }
  | { kind: "set_ducking"; enabled: boolean; levelPercent: number }
  | { kind: "set_app_routing"; mode: string; sessionKey?: string | null };

/** Comandos fechados allowlisted do Control Deck Onda 2 (janelas, desktops, soundboard, mídia e tarefas). */
export type GadgetsDeckCommand =
  | { kind: "desktop_action"; action: string }
  | { kind: "window_layout"; preset: string }
  | { kind: "presentation"; action: string }
  | { kind: "sound_cue"; cueId: string }
  | { kind: "display_scene"; sceneId: string }
  | { kind: "app_console_key"; actionId: string }
  | { kind: "dev_task_action"; taskId: string; op: string }
  | { kind: "open_article"; widgetId: string; url: string }
  | { kind: "pc"; widgetId: string; action: string; target: string }
  | { kind: "music"; widgetId: string; action: string; target: string; value: number }
  | { kind: "device"; widgetId: string; action: string; target: string; value: number }
  | { kind: "tool"; widgetId: string; action: string; target: string }
  | { kind: "call"; widgetId: string; action: string; target: string; on: boolean }
  | { kind: "obs"; widgetId: string; action: string; name: string; value: number; on: boolean }
  | { kind: "steam_launch"; appId: number; widgetId: string }
  | { kind: "media_sleep_timer"; minutes: number; sourceId?: string }
  | { kind: "media_control"; action: string; sourceId?: string; positionSec?: number }
  | { kind: "media_mode"; mode: string }
  | { kind: "media_select_source"; sourceId: string };

/** Dispositivo Android listado por `adb.exe devices -l`. */
export interface GadgetsAdbDevice {
  serial: string;
  state: string;
  model: string;
  transportId: string;
  reverseBound: boolean;
}

/** Porta serial Win32 enumerada para envio `RGB565` ao `ESP32-S3`. */
export interface GadgetsSerialPortInfo {
  portName: string;
  deviceLabel: string;
}

/** Estado ao vivo das bridges USB ADB (`Android 12×6`) e Serial / Wi-Fi (`ESP32-S3 480×320`). */
export interface GadgetsDeviceBridgesStatus {
  detectedAdbPath: string;
  adbAvailable: boolean;
  adbDevices: GadgetsAdbDevice[];
  adbLastSyncEpoch: number | null;
  adbLastSyncStatus: string;
  adbLastErrorCode: string | null;
  serialPorts: GadgetsSerialPortInfo[];
  esp32LastSyncEpoch: number | null;
  esp32LastTransport: string;
  esp32LastTarget: string;
  esp32LastBytes: number;
  esp32LastSyncStatus: string;
  esp32LastErrorCode: string | null;
  /** Página da placa em exibição (muda também quando a pessoa arrasta a tela da própria placa). */
  esp32BoardPageId?: string;
  apkBundled: boolean;
  apkInstalledOnTarget: boolean;
  apkInstallStatus: string;
  apkLastErrorCode: string | null;
}

/** Cria estrutura padrão neutra de `deviceBridges` para compatibilidade com snapshots antigos ou mocks. */
export function makeDefaultDeviceBridgesStatus(): GadgetsDeviceBridgesStatus {
  return {
    detectedAdbPath: "",
    adbAvailable: false,
    adbDevices: [],
    adbLastSyncEpoch: null,
    adbLastSyncStatus: "idle",
    adbLastErrorCode: null,
    serialPorts: [],
    esp32LastSyncEpoch: null,
    esp32LastTransport: "none",
    esp32LastTarget: "",
    esp32LastBytes: 0,
    esp32LastSyncStatus: "idle",
    esp32LastErrorCode: null,
    esp32BoardPageId: "",
    apkBundled: false,
    apkInstalledOnTarget: false,
    apkInstallStatus: "idle",
    apkLastErrorCode: null,
  };
}

/** Metadados e estado detectado no Windows de uma dependência externa instalada ou necessária para widgets. */
export interface GadgetsWidgetDependencyStatus {
  id: string;
  name: string;
  wingetId: string;
  downloadUrl: string;
  postInstallNote: string;
  installed: boolean;
  status: "installed" | "missing" | "failed" | string;
  lastErrorCode: string | null;
}

/** Snapshot autoritativo completo recebido do backend Rust. */
export interface GadgetsHubSnapshot {
  contract: string;
  schemaVersion: number;
  config: GadgetsPersistedConfig;
  activeRuleIds: string[];
  rulesPausedUntilEpoch: number | null;
  webhooks: GadgetsWebhookValue[];
  notifications: GadgetsNotificationItem[];
  maskedWebhookToken: string;
  vaultBackendReady: boolean;
  liveSignals: GadgetsLiveSignals;
  system: GadgetsSystemTelemetry;
  webhookServer: GadgetsWebhookServerStatus;
  deviceBridges: GadgetsDeviceBridgesStatus;
  widgetDependencies: GadgetsWidgetDependencyStatus[];
  panelWidgets?: import("./panel-widgets.js").PanelViews;
  catalogTotalCount: number;
  templateTotalCount: number;
  sanitizedExportJson: string;
}

/** Cria estrutura padrão segura para telemetria Windows quando snapshot antigo/mock omitir `system`. */
export function makeDefaultSystemTelemetry(): GadgetsSystemTelemetry {
  return {
    collectedAtEpoch: 0,
    collectorBackend: "initializing",
    cpuPercent: 0,
    cpuHistory: [],
    cpuBrand: "Processador local",
    cpuLogicalCores: 0,
    cpuTempC: null,
    memoryUsedPercent: 0,
    memoryUsedMb: 0,
    memoryTotalMb: 0,
    memoryHistory: [],
    uptimeSeconds: 0,
    gpuName: "Adaptador gráfico local",
    gpuPercent: 0,
    gpuHistory: [],
    gpuVramUsedMb: 0,
    gpuVramTotalMb: 0,
    gpuSharedMb: 0,
    gpus: [],
    netRxKbps: 0,
    netTxKbps: 0,
    netHistoryKbps: [],
    netAdapterName: "Rede local",
    disks: [],
    topProcesses: [],
    batteryPresent: false,
    batteryPercent: null,
    batteryCharging: false,
    acOnline: true,
    idleSeconds: 0,
    audio: {
      masterVolumePercent: 100,
      masterMuted: false,
      masterPeakPercent: 0,
      leftPeakPercent: 0,
      rightPeakPercent: 0,
      peakHistory: [],
      defaultOutputName: "Saída padrão",
      micAvailable: false,
      micMuted: false,
      micInUse: false,
      micPeakPercent: 0,
      micVolumePercent: 100,
      defaultInputName: "Sem microfone ativo",
      outputs: [],
      inputs: [],
      appSessions: [],
      leftBalancePercent: 100,
      rightBalancePercent: 100,
      activeProfileId: "",
      pushToTalkActive: false,
      duckingEnabled: false,
      duckingLevelPercent: 35,
      duckingActive: false,
      appRoutingMode: "normal",
      appRoutingTargetKey: null,
    },
    displays: [],
    powerPlans: [],
    netAdapters: [],
    pingHost: "",
    pingMs: null,
    pingOk: false,
    displayProfiles: [],
    devTasks: [],
  };
}

/** Catálogo dos `28` símbolos vetoriais permitidos em teclas de atalho sem depender de fontes externas. */
export const GADGETS_SHORTCUT_ICONS: readonly string[] = [
  "terminal", "monitor", "folder", "file", "globe", "headphones", "note", "chat", "mail", "calendar", "clipboard", "settings", "scissors", "chart",
  "mute", "volume", "moon", "lock", "rocket", "git", "bug", "flask", "wrench", "cube", "gamepad", "camera", "star", "cat",
];

/** Paleta OLED sólida com `15` acentos permitidos sem degradê nos cartões do Deck. */
export const GADGETS_SHORTCUT_COLORS: readonly string[] = [
  "#4b5563", "#e84a58", "#f97316", "#f4a83e", "#eab308",
  "#22c55e", "#40d67e", "#2ee0b6", "#06b6d4", "#58a6ff",
  "#6366f1", "#b280ff", "#ec4899", "#fb7185", "#94a3b8",
];

/** Predefinições prontas alinhadas às ações fechadas `program | url | command | macro`. */
export const GADGETS_SHORTCUT_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  icon: string;
  color: string;
  action: GadgetsShortcutAction;
  target: string;
  args: string;
  toggle: boolean;
}> = [
  { id: "wt", label: "Terminal", icon: "terminal", color: "#2ee0b6", action: "program", target: "wt.exe", args: "", toggle: false },
  { id: "explorer", label: "Explorador de Arquivos", icon: "folder", color: "#f4a83e", action: "program", target: "explorer.exe", args: "", toggle: false },
  { id: "vscode", label: "Visual Studio Code", icon: "note", color: "#58a6ff", action: "program", target: "code", args: "", toggle: false },
  { id: "browser", label: "GitHub", icon: "globe", color: "#06b6d4", action: "url", target: "https://github.com", args: "", toggle: false },
  { id: "mute", label: "Silenciar o som", icon: "mute", color: "#f4a83e", action: "command", target: "tokibi:audio-mute", args: "", toggle: true },
  { id: "lock", label: "Bloquear o PC", icon: "lock", color: "#e84a58", action: "command", target: "tokibi:lock-workstation", args: "", toggle: false },
  { id: "focus25", label: "Foco de 25 minutos", icon: "rocket", color: "#f06c4e", action: "url", target: "tokibi://focus/start/25", args: "", toggle: true },
  { id: "palette", label: "Paleta de comandos (Ctrl+Shift+P)", icon: "git", color: "#b280ff", action: "macro", target: "Ctrl+Shift+P", args: "", toggle: false },
];

/** Catálogo dos `19` gatilhos de regras suportados na UI e no motor Core. */
export const GADGETS_RULE_TRIGGERS: Readonly<Record<string, { label: string; match?: string; value?: string; def?: number }>> = {
  "session-waiting": { label: "uma sessão de IA precisa de mim", match: "qualquer projeto (ou: api|docs, codex)" },
  "session-busy": { label: "uma sessão de IA está trabalhando", match: "qualquer projeto (ou: api|docs, codex)" },
  "media-playing": { label: "música ou vídeo está tocando", match: "qualquer app (ou: Spotify|Music)" },
  "process-running": { label: "um aplicativo está em execução", match: "zoom|Teams|obs64" },
  "app-in-front": { label: "um aplicativo está em primeiro plano", match: "Code|obs64|wt" },
  "mic-in-use": { label: "o microfone está em uso", match: "qualquer app (ou: Zoom|Teams)" },
  "camera-in-use": { label: "a câmera está em uso", match: "qualquer app (ou: Zoom|Teams)" },
  "calendar-event": { label: "há um evento de calendário em andamento", match: "qualquer evento (ou: reunião|call)" },
  "obs-live": { label: "o OBS está gravando ou transmitindo" },
  "cpu-above": { label: "a CPU está ocupada", value: "% (por 15 s)", def: 85 },
  idle: { label: "estou longe do PC", value: "minutos", def: 5 },
  time: { label: "horário entre", match: "22:00-07:00" },
  push: { label: "um valor enviado", match: "chave, ex.: doorbell" },
  "quota-above": { label: "uma cota de IA está acima de", value: "%", def: 80, match: "qualquer (ou: claude|codex)" },
  "review-requested": { label: "foi solicitada uma revisão no GitHub", match: "qualquer repo (ou: api|web)" },
  "ci-failed": { label: "o CI falha no meu pull request", match: "qualquer repo (ou: api|web)" },
  "battery-low": { label: "a bateria de um dispositivo está abaixo de", value: "%", def: 20, match: "qualquer dispositivo (ou: mouse|headset)" },
  "ping-high": { label: "a rede está lenta", value: "ms (ou inacessível)", def: 150 },
  always: { label: "sempre (use os dias e horários abaixo)" },
};

/** Operadores suportados quando `when === "push"`. */
export const GADGETS_RULE_PUSH_OPS: Readonly<Record<string, string>> = {
  on: "está ativo",
  ">": "é maior que",
  ">=": "é maior ou igual a",
  "<": "é menor que",
  "<=": "é menor ou igual a",
  "=": "é igual a",
  "!=": "não é",
  stale: "não tem atualização há",
};

/** Rótulos em PT-BR para os `4` tipos fechados de ação (`then`) das regras. */
export const GADGETS_RULE_ACTIONS: Readonly<Record<GadgetsRuleActionKind, string>> = {
  goto: "mostrar a página",
  notify: "mostrar uma notificação",
  push: "enviar um valor",
  shortcut: "executar um atalho",
};

/** Dias canônicos para filtro semanal de automação. */
export const GADGETS_RULE_DAYS: ReadonlyArray<readonly [string, string]> = [
  ["mon", "Seg"], ["tue", "Ter"], ["wed", "Qua"], ["thu", "Qui"], ["fri", "Sex"], ["sat", "Sáb"], ["sun", "Dom"],
];

/** Valida os campos obrigatórios e invariantes básicos do snapshot vindo do motor Rust.
 * @param raw Objeto desconhecido recebido via `invoke` ou evento Tauri (entrada).
 * @returns Snapshot tipado quando válido.
 */
export function validateGadgetsHubSnapshot(raw: unknown): GadgetsHubSnapshot {
  if (!raw || typeof raw !== "object") {
    throw new Error("gadgets_hub_snapshot_invalid");
  }
  const snap = raw as GadgetsHubSnapshot;
  if (snap.contract !== GADGETS_HUB_CONTRACT_ID || snap.schemaVersion !== GADGETS_HUB_SCHEMA_VERSION) {
    throw new Error("gadgets_hub_contract_mismatch");
  }
  if (!snap.config || !Array.isArray(snap.config.pages) || snap.config.pages.length === 0) {
    throw new Error("gadgets_hub_pages_missing");
  }
  const baseWx = makeDefaultWeatherConfig();
  const baseDisp = makeDefaultDisplayConfig();
  const basePing = makeDefaultPingConfig();
  const baseConn = makeDefaultConnectionConfig();
  const baseAi = makeDefaultAiConfig();
  if (snap.config.general) {
    snap.config.general.display = snap.config.general.display
      ? { ...baseDisp, ...snap.config.general.display }
      : baseDisp;
    snap.config.general.weather = snap.config.general.weather
      ? { ...baseWx, ...snap.config.general.weather }
      : baseWx;
    snap.config.general.ping = snap.config.general.ping
      ? {
        host: typeof snap.config.general.ping.host === "string" ? snap.config.general.ping.host : basePing.host,
        selectedAdapters: Array.isArray(snap.config.general.ping.selectedAdapters)
          ? snap.config.general.ping.selectedAdapters
          : [],
      }
      : basePing;
    snap.config.general.connection = snap.config.general.connection
      ? { ...baseConn, ...snap.config.general.connection }
      : baseConn;
    snap.config.general.ai = snap.config.general.ai
      ? { ...baseAi, ...snap.config.general.ai }
      : baseAi;
  }
  if (snap.liveSignals) {
    snap.liveSignals = {
      weatherRegion: "",
      weatherCountryCode: "BR",
      weatherCondition: "partly_cloudy",
      weatherMode: "auto",
      weatherLatitude: null,
      weatherLongitude: null,
      weatherTemperatureUnit: snap.config.general?.weather?.temperatureUnit || "celsius",
      weatherForecastModel: snap.config.general?.weather?.forecastModel || "auto",
      weatherHighTempC: null,
      weatherLowTempC: null,
      weatherRainProbPercent: 0,
      weatherHumidityPercent: 0,
      weatherErrorCode: null,
      weatherApparentTempC: null,
      weatherWindKmh: 0,
      weatherSunriseLabel: "",
      weatherSunsetLabel: "",
      weatherDaylightLabel: "",
      weatherHourly: [],
      weatherDaily: [],
      musicArtworkDataUrl: null,
      musicPosSec: null,
      musicDurSec: null,
      musicCanPlayPause: false,
      musicCanNext: false,
      musicCanPrev: false,
      musicCanSeek: false,
      mediaSessions: [],
      musicShuffle: null,
      musicRepeat: "none",
      musicSleepRemainingSec: null,
      musicSleepTotalSec: null,
      foregroundApp: "",
      foregroundTitle: "",
      lyricsTrackKey: "",
      lyricsStatus: "idle",
      lyricsLines: [],
      stateRevision: 0,
      companionBurstUntilEpochMs: 0,
      syncToastSeq: 0,
      syncToastText: "",
      aiQuotas: [],
      aiSessions: [],
      githubSummary: {
        status: "unavailable",
        handle: "",
        unreadNotifications: 0,
        reviewRequestedCount: 0,
        openPrsCount: 0,
        reviewRequests: [],
        myPrs: [],
        statusNote: "",
        updatedAtEpoch: null,
      },
      aiHooks: [],
      aiLastRefreshEpoch: null,
      ...snap.liveSignals,
    };
  }
  const baseSys = makeDefaultSystemTelemetry();
  snap.system = snap.system
    ? { ...baseSys, ...snap.system, audio: { ...baseSys.audio, ...(snap.system.audio || {}) } }
    : baseSys;
  const baseSrv = makeDefaultWebhookServerStatus(snap.config.general?.webhookPort || 9475);
  snap.webhookServer = snap.webhookServer ? { ...baseSrv, ...snap.webhookServer } : baseSrv;
  const baseBridges = makeDefaultDeviceBridgesStatus();
  snap.deviceBridges = snap.deviceBridges
    ? {
      ...baseBridges,
      ...snap.deviceBridges,
      adbDevices: Array.isArray(snap.deviceBridges.adbDevices) ? snap.deviceBridges.adbDevices : [],
      serialPorts: Array.isArray(snap.deviceBridges.serialPorts) ? snap.deviceBridges.serialPorts : [],
    }
    : baseBridges;
  snap.widgetDependencies = Array.isArray(snap.widgetDependencies)
    ? snap.widgetDependencies
    : [];
  return snap;
}

/** Valida os campos do evento leve de telemetria emitido pelo coletor Windows (`Onda 2`).
 * @param raw Carga desconhecida recebida via evento Tauri (entrada).
 * @returns Evento de telemetria validado e normalizado.
 */
export function validateGadgetsTelemetryTick(raw: unknown): GadgetsTelemetryTickEvent {
  if (!raw || typeof raw !== "object") {
    throw new Error("gadgets_telemetry_tick_invalid");
  }
  const evt = raw as GadgetsTelemetryTickEvent;
  if (evt.contract !== GADGETS_HUB_CONTRACT_ID || evt.schemaVersion !== GADGETS_HUB_SCHEMA_VERSION) {
    throw new Error("gadgets_telemetry_contract_mismatch");
  }
  const baseSys = makeDefaultSystemTelemetry();
  evt.system = evt.system
    ? { ...baseSys, ...evt.system, audio: { ...baseSys.audio, ...(evt.system.audio || {}) } }
    : baseSys;
  if (evt.liveSignals) {
    evt.liveSignals = {
      weatherApparentTempC: null,
      weatherWindKmh: 0,
      weatherSunriseLabel: "",
      weatherSunsetLabel: "",
      weatherDaylightLabel: "",
      weatherHourly: [],
      weatherDaily: [],
      mediaSessions: [],
      musicShuffle: null,
      musicRepeat: "none",
      musicSleepRemainingSec: null,
      musicSleepTotalSec: null,
      foregroundApp: "",
      foregroundTitle: "",
      lyricsTrackKey: "",
      lyricsStatus: "idle",
      lyricsLines: [],
      aiQuotas: [],
      aiSessions: [],
      aiHooks: [],
      aiLastRefreshEpoch: null,
      ...evt.liveSignals,
    };
  }
  return evt;
}

/** Retângulo lógico em unidades inteiras de célula na grade `12×6`. */
export interface GridRect {
  col: number;
  row: number;
  w: number;
  h: number;
}

/** Desfecho calculado para a soltura de um widget sobre a grade `12×6`. */
export type WidgetDropResolution =
  | { kind: "move"; rectA: GridRect }
  | { kind: "swap"; rectA: GridRect; partnerId: string; partnerTitle: string; rectB: GridRect }
  | { kind: "blocked"; rectA: GridRect };

/** Verifica interseção ortogonal AABB entre dois retângulos na grade `12×6`.
 * @param a Primeiro retângulo (entrada).
 * @param b Segundo retângulo (entrada).
 * @returns `true` quando compartilham ao menos uma célula.
 */
export function rectsOverlap(a: GridRect, b: GridRect): boolean {
  return a.col < b.col + b.w && a.col + a.w > b.col && a.row < b.row + b.h && a.row + a.h > b.row;
}

/** Garante que um retângulo de widget respeita estritamente os limites `12×6`.
 * @param rect Retângulo candidato informado pelo usuário ou arraste (entrada).
 * @param minW Largura mínima exigida (`>= 1`, entrada).
 * @param minH Altura mínima exigida (`>= 1`, entrada).
 * @returns Retângulo normalizado dentro da grade `0..12` × `0..6`.
 */
export function clampGridRect(
  rect: GridRect,
  minW = 1,
  minH = 1,
): GridRect {
  const safeMinW = Math.max(1, Math.min(GADGETS_GRID_COLS, Math.round(minW) || 1));
  const safeMinH = Math.max(1, Math.min(GADGETS_GRID_ROWS, Math.round(minH) || 1));
  const w = Math.max(safeMinW, Math.min(GADGETS_GRID_COLS, Math.round(rect.w) || safeMinW));
  const h = Math.max(safeMinH, Math.min(GADGETS_GRID_ROWS, Math.round(rect.h) || safeMinH));
  const col = Math.max(0, Math.min(GADGETS_GRID_COLS - w, Math.round(rect.col) || 0));
  const row = Math.max(0, Math.min(GADGETS_GRID_ROWS - h, Math.round(rect.row) || 0));
  return { col, row, w, h };
}

/** Verifica interseção retangular AABB para proibir qualquer sobreposição de widgets em uma página `12×6`.
 * @param page Página alvo com sua lista atual de widgets (entrada).
 * @param rect Posição candidata testada (entrada).
 * @param ignoreWidgetIds Identificador único ou lista de IDs ignorados durante movimento/troca (entrada).
 * @returns `true` quando houver colisão em ao menos uma célula; `false` quando livre.
 */
export function hasWidgetCollision(
  page: { widgets: ReadonlyArray<{ id: string } & GridRect> },
  rect: GridRect,
  ignoreWidgetIds: string | ReadonlyArray<string> | null = null,
): boolean {
  const skipSet = Array.isArray(ignoreWidgetIds) ? ignoreWidgetIds : ignoreWidgetIds ? [ignoreWidgetIds] : null;
  // Percorre os widgets posicionados comparando intervalos ortogonais na grade 12×6.
  for (let i = 0; i < page.widgets.length; i += 1) {
    const other = page.widgets[i];
    if (skipSet && skipSet.includes(other.id)) continue;
    if (rectsOverlap(rect, other)) return true;
  }
  return false;
}

/** Verifica se a célula unitária `(col, row)` está ocupada na página atual.
 * @param page Página inspecionada (entrada).
 * @param col Coluna zero-based (`0..11`).
 * @param row Linha zero-based (`0..5`).
 * @returns `true` quando ocupada por qualquer widget.
 */
export function isCellOccupied(
  page: { widgets: ReadonlyArray<{ id: string } & GridRect> },
  col: number,
  row: number,
): boolean {
  return hasWidgetCollision(page, { col, row, w: 1, h: 1 }, null);
}

/** Resolve um arraste sobre a grade `12×6`, movendo para espaço livre ou trocando dois blocos sem sobreposição.
 * @param page Página atual contendo os widgets posicionados (entrada).
 * @param widgetId Identificador do widget arrastado pelo usuário (entrada).
 * @param targetCol Coluna candidata do canto superior esquerdo (entrada).
 * @param targetRow Linha candidata do canto superior esquerdo (entrada).
 * @param pointerCell Célula exata sob o cursor usada para detectar troca com o bloco alvo (entrada).
 * @returns Ação válida (`move`, `swap`) ou `blocked` quando a troca não couber sem colisão.
 */
export function resolveWidgetDropOnGrid(
  page: { widgets: ReadonlyArray<{ id: string; title: string } & GridRect> },
  widgetId: string,
  targetCol: number,
  targetRow: number,
  pointerCell: { col: number; row: number },
): WidgetDropResolution {
  const widgetA = page.widgets.find((w) => w.id === widgetId);
  if (!widgetA) {
    return { kind: "blocked", rectA: clampGridRect({ col: targetCol, row: targetRow, w: 1, h: 1 }) };
  }
  const direct = clampGridRect({ col: targetCol, row: targetRow, w: widgetA.w, h: widgetA.h }, 1, 1);
  if (!hasWidgetCollision(page, direct, widgetA.id)) {
    return { kind: "move", rectA: direct };
  }

  const hoverWidget = page.widgets.find(
    (other) =>
      other.id !== widgetA.id
      && pointerCell.col >= other.col
      && pointerCell.col < other.col + other.w
      && pointerCell.row >= other.row
      && pointerCell.row < other.row + other.h,
  );
  const colliding = page.widgets.filter((other) => other.id !== widgetA.id && rectsOverlap(direct, other));
  const partner = hoverWidget ?? (colliding.length === 1 ? colliding[0] : null);
  if (partner) {
    const swapA = clampGridRect({ col: partner.col, row: partner.row, w: widgetA.w, h: widgetA.h }, 1, 1);
    const swapB = clampGridRect({ col: widgetA.col, row: widgetA.row, w: partner.w, h: partner.h }, 1, 1);
    if (
      !rectsOverlap(swapA, swapB)
      && !hasWidgetCollision(page, swapA, [widgetA.id, partner.id])
      && !hasWidgetCollision(page, swapB, [widgetA.id, partner.id])
    ) {
      return { kind: "swap", rectA: swapA, partnerId: partner.id, partnerTitle: partner.title, rectB: swapB };
    }
  }
  return { kind: "blocked", rectA: direct };
}

/** Reordena um item em uma lista mutável validando índices sem duplicar ou apagar elementos.
 * @param items Lista mutável de páginas ou atalhos (entrada/saída).
 * @param fromIdx Índice original do item arrastado (entrada).
 * @param toIdx Índice destino desejado (entrada).
 * @returns `true` quando a ordem mudou efetivamente; `false` para índices inválidos ou iguais.
 */
export function reorderArrayItem<T>(items: T[], fromIdx: number, toIdx: number): boolean {
  if (
    fromIdx < 0
    || toIdx < 0
    || fromIdx >= items.length
    || toIdx >= items.length
    || fromIdx === toIdx
  ) {
    return false;
  }
  const [moved] = items.splice(fromIdx, 1);
  items.splice(toIdx, 0, moved);
  return true;
}

/** Encontra a primeira vaga livre na grade `12×6` tentando do tamanho preferido até blocos `1×1`.
 * @param page Página destino (entrada).
 * @param prefW Largura preferida em células (entrada).
 * @param prefH Altura preferida em células (entrada).
 * @param minW Menor largura que ainda comporta o widget (entrada).
 * @param minH Menor altura que ainda comporta o widget (entrada).
 * @returns Primeiro retângulo disponível sem colisão ou `null` se toda a grade estiver tomada.
 */
export function findFreeGridSlot(
  page: { widgets: ReadonlyArray<{ id: string; col: number; row: number; w: number; h: number }> },
  prefW: number,
  prefH: number,
  minW = 1,
  minH = 1,
): { col: number; row: number; w: number; h: number } | null {
  const candidates: Array<[number, number]> = [
    [prefW, prefH],
    [Math.min(prefW, 6), Math.min(prefH, 3)],
    [Math.min(prefW, 4), Math.min(prefH, 2)],
    [3, 2],
    [2, 2],
    [Math.min(prefW, 3), 1],
    [2, 1],
    [1, 1],
    [minW, minH],
  ];
  // Tenta tamanhos decrescentes do topo esquerdo ao canto inferior direito até encontrar vaga livre.
  for (let c = 0; c < candidates.length; c += 1) {
    const cw = Math.max(1, Math.min(GADGETS_GRID_COLS, candidates[c][0]));
    const ch = Math.max(1, Math.min(GADGETS_GRID_ROWS, candidates[c][1]));
    if (cw < minW || ch < minH) continue;
    for (let row = 0; row <= GADGETS_GRID_ROWS - ch; row += 1) {
      for (let col = 0; col <= GADGETS_GRID_COLS - cw; col += 1) {
        const rect = { col, row, w: cw, h: ch };
        if (!hasWidgetCollision(page, rect, null)) return rect;
      }
    }
  }
  return null;
}

/** Gera um identificador ASCII seguro e único em minúsculas para novos atalhos locais.
 * @param label Nome legível escolhido pelo usuário (entrada).
 * @param shortcuts Lista atual de atalhos para impedir colisão (entrada).
 * @param skipId ID atual do item editado ignorado na checagem (entrada).
 * @returns Slug seguro entre `1` e `40` caracteres.
 */
export function slugifyShortcutId(
  label: string,
  shortcuts: ReadonlyArray<{ id: string }>,
  skipId: string | null = null,
): string {
  const base = String(label || "atalho")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "atalho";
  const used = new Set(shortcuts.filter((s) => s.id !== skipId).map((s) => s.id));
  if (!used.has(base)) return base;
  let idx = 2;
  // Incrementa sufixo numérico até obter chave única entre as teclas cadastradas.
  while (used.has(`${base}-${idx}`)) idx += 1;
  return `${base}-${idx}`;
}

/** Calcula o estado animado do Companion `1:1` para o Hub espelhando a lógica canônica da Opção C.
 * @param general Bloco de configurações gerais (entrada).
 * @param liveSignals Sinais reais vindos do backend Rust (entrada).
 * @param activePageId Página atualmente em foco no dispositivo ou prévia (entrada).
 * @param activeRuleIds Regras disparadas no momento (entrada).
 * @param rulesPaused Indica se as regras estão pausadas globalmente por 1h (entrada).
 * @param burstActive `true` durante a janela curta logo após clique direto no Companion (entrada).
 * @param previewMusicPlaying Sobrescrita opcional de simulação de mídia no viewport da prévia (entrada).
 * @returns Ciclo animado e etiqueta curta em PT-BR sem falsos positivos em repouso.
 */
export function resolveLiveCompanionState(
  general: { companion: Pick<GadgetsCompanionSyncConfig, "reactMusic" | "reactFocus" | "reactAi">; nightEnabled?: boolean },
  liveSignals: Partial<Pick<GadgetsLiveSignals, "musicPlaying" | "focusPhase" | "devWaitingAgents">>,
  activePageId: string,
  activeRuleIds: readonly string[],
  rulesPaused: boolean,
  burstActive: boolean,
  previewMusicPlaying: boolean | null = null,
): { anim: GadgetsLiveCompanionAnim; badge: string } {
  if (burstActive) {
    return { anim: "cast", badge: "Magia ao toque!" };
  }
  const musicOn = previewMusicPlaying !== null ? previewMusicPlaying : liveSignals.musicPlaying;
  if (general.companion.reactMusic && musicOn) {
    return { anim: "dancing", badge: "Dançando ♪" };
  }
  if (general.companion.reactFocus && (activePageId === "focus" || liveSignals.focusPhase === "focusing")) {
    return { anim: "focus", badge: "Em foco" };
  }
  if (general.nightEnabled && activePageId === "nightstand") {
    return { anim: "sleeping", badge: "Descanso" };
  }
  const hasAlert = general.companion.reactAi
    && !rulesPaused
    && ((liveSignals.devWaitingAgents ?? 0) > 0
      || activePageId === "agents"
      || activeRuleIds.some((id) => id !== "r1"));
  if (hasAlert) {
    return { anim: "warning", badge: "IA aguardando" };
  }
  return { anim: "idle", badge: "Pronto" };
}

/** Valida rapidamente um destino de ping digitado na UI rejeitando URLs, espaços, portas e metacaracteres.
 * @param raw Texto digitado pelo usuário em `Geral › Ping` (`""` desativa monitoramento, entrada).
 * @returns Objeto com `ok`, `normalized` e mensagem explicativa opcional para feedback imediato.
 */
export function validatePingHostInput(raw: string): { ok: boolean; normalized: string; message?: string } {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) {
    return { ok: true, normalized: "" };
  }
  if (trimmed.length > 128) {
    return { ok: false, normalized: "", message: "Host de ping excede 128 caracteres." };
  }
  if (/[:][/\\]{2}|[\s/\\?#@;&|$`"'<>(){}]/.test(trimmed)) {
    return { ok: false, normalized: "", message: "Informe apenas IP ou hostname sem http://, portas ou símbolos." };
  }
  return { ok: true, normalized: trimmed };
}

/** Valida caminho opcional de `adb.exe` informado em `Geral` sem aceitar executáveis arbitrários ou UNC.
 * @param raw Caminho digitado pelo usuário (`""` aciona autodetecção, entrada).
 * @returns Resultado booleano com caminho normalizado e erro PT-BR opcional.
 */
export function validateAdbPathInput(raw: string): { ok: boolean; normalized: string; message?: string } {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { ok: true, normalized: "" };
  if (trimmed.length > 260 || /^(\\\\|\/\/)/.test(trimmed) || trimmed.includes("..") || /[;|&$`"'<>(){}?*]/.test(trimmed)) {
    return { ok: false, normalized: "", message: "Caminho de adb.exe inválido (sem UNC, '..' ou símbolos)." };
  }
  const filePart = trimmed.split(/[\\/]/).pop() || "";
  if (filePart.toLowerCase() !== "adb.exe") {
    return { ok: false, normalized: "", message: "O executável manual precisa apontar exatamente para adb.exe." };
  }
  return { ok: true, normalized: trimmed };
}

/** Valida porta serial Windows (`COM1`..`COM255` ou vazio para automático).
 * @param raw Texto da porta COM informado pelo usuário (entrada).
 * @returns Resultado normalizado (`COM4`) ou mensagem de erro amigável.
 */
export function validateSerialPortInput(raw: string): { ok: boolean; normalized: string; message?: string } {
  const trimmed = String(raw ?? "").trim().replace(/^\\\\[.?]\\/, "");
  if (!trimmed) return { ok: true, normalized: "" };
  const m = /^com(\d{1,3})$/i.exec(trimmed);
  const num = m ? Number(m[1]) : 0;
  if (!m || num < 1 || num > 255) {
    return { ok: false, normalized: "", message: "Informe porta serial válida entre COM1 e COM255 (ou deixe vazio)." };
  }
  return { ok: true, normalized: `COM${num}` };
}

/** Resolve variáveis CSS inline (`--lp-*`) para refletir `Aparência global` e `Tela` fielmente no preview `780×360`.
 * @param display Bloco `general.display` configurado em `Geral` (entrada).
 * @returns String segura de propriedades customizadas CSS aplicável ao viewport ao vivo.
 */
export function resolveLiveAppearanceStyle(display: GadgetsDisplayConfig): string {
  const fontMap: Record<string, string> = {
    original: "'Segoe UI', system-ui, sans-serif",
    sans: "Inter, 'Segoe UI', system-ui, sans-serif",
    rounded: "'Nunito', 'Segoe UI', system-ui, sans-serif",
    condensed: "'Bahnschrift Condensed', 'Arial Narrow', 'Segoe UI', sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    mono: "Consolas, 'Cascadia Mono', monospace",
  };
  const themeBgMap: Record<string, string> = {
    default: "#05070a",
    amoled: "#000000",
    midnight: "#070b14",
    graphite: "#101318",
  };
  const accent = /^#[0-9a-f]{6}$/i.test(display.accent || "") ? display.accent : "#2ee0b6";
  const font = fontMap[display.font] || fontMap.original;
  const themeBg = themeBgMap[display.theme] || themeBgMap.default;

  let radiusPx = Math.max(0, Math.min(24, Math.round(Number(display.cornerRadius ?? 14))));
  let cardBg = "rgba(255, 255, 255, 0.036)";
  let borderRule = "1px solid rgba(255, 255, 255, 0.085)";
  if (display.surface === "flat") {
    radiusPx = 0;
    cardBg = "#0c0f15";
  } else if (display.surface === "rounded") {
    radiusPx = 20;
    cardBg = "rgba(255, 255, 255, 0.045)";
    borderRule = "1px solid rgba(255, 255, 255, 0.1)";
  } else if (display.surface === "content") {
    radiusPx = 14;
    cardBg = "rgba(255, 255, 255, 0.06)";
    borderRule = "1px solid rgba(255, 255, 255, 0.11)";
  } else if (display.surface === "seamless") {
    radiusPx = 0;
    cardBg = "transparent";
    borderRule = "0";
  }

  if (display.radius !== null && Number.isFinite(display.radius)) {
    radiusPx = Math.max(0, Math.min(24, Math.round(display.radius)));
  }

  if (display.border === "none") borderRule = "0";
  else if (display.border === "hairline") borderRule = "1px solid rgba(255, 255, 255, 0.16)";
  else if (display.border === "accent") borderRule = `1px solid ${accent}`;

  const shadowRule = display.shadow === "soft" ? "0 8px 20px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.1)" : "none";
  const parts = [
    `--lp-font:${font}`,
    `--lp-theme-bg:${themeBg}`,
    `--lp-accent:${accent}`,
    `--gh-mint:${accent}`,
    `--lp-fs:${fontScale(display.fontSize)}`,
    `--lp-radius:${radiusPx}px`,
    `--lp-screen-radius:${Math.min(20, radiusPx)}px`,
    `--lp-card-bg:${cardBg}`,
    `--lp-border:${borderRule}`,
    `--lp-shadow:${shadowRule}`,
  ];
  if (display.fontSize !== null && Number.isFinite(display.fontSize)) {
    const fs = Math.max(10, Math.min(24, Math.round(display.fontSize)));
    parts.push(`--lp-font-size:${fs}px`);
  }
  if (display.widgetGap !== null && Number.isFinite(display.widgetGap)) {
    const gap = Math.max(0, Math.min(24, Math.round(display.widgetGap)));
    parts.push(`--lp-gap:${gap}px`);
  }
  if (display.widgetPadding !== null && Number.isFinite(display.widgetPadding)) {
    const pad = Math.max(0, Math.min(24, Math.round(display.widgetPadding)));
    parts.push(`--lp-pad:${pad}px`);
  }
  if (display.pagePadding !== null && Number.isFinite(display.pagePadding)) {
    const pp = Math.max(0, Math.min(32, Math.round(display.pagePadding)));
    parts.push(`--lp-page-pad:${pp}px ${pp}px ${Math.max(20, pp + 8)}px`);
  }
  return parts.join("; ");
}
