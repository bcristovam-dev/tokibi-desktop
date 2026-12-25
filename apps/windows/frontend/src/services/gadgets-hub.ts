import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { PanelWidgetAction } from "../state/panel-widgets.js";
import {
  GADGETS_HUB_STATE_EVENT,
  GADGETS_MEDIA_PLAYBACK_STATE_EVENT,
  GADGETS_TELEMETRY_EVENT,
  validateGadgetsMediaPlaybackState,
  validateGadgetsHubSnapshot,
  validateGadgetsTelemetryTick,
  type GadgetsAiHookPreview,
  type GadgetsAudioControlCommand,
  type GadgetsDeckCommand,
  type GadgetsHubSnapshot,
  type GadgetsMediaPlaybackState,
  type CalendarAccounts,
  type CalendarProvider,
  type GadgetsAgendaCalendar, GadgetsConnection, GadgetsPcService, GadgetsPcState,
  type GadgetsPersistedConfig,
  type GadgetsTelemetryTickEvent,
} from "../state/gadgets-hub.js";

/** Consulta o recorte atual da mídia global sem carregar configurações ou telemetria do Hub.
 * @returns Snapshot de mídia validado com a fonte prioritária selecionada pelo backend.
 */
export async function getGadgetsMediaPlaybackState(): Promise<GadgetsMediaPlaybackState> {
  const raw = await invoke<unknown>("get_gadgets_media_playback_state");
  return validateGadgetsMediaPlaybackState(raw);
}

/** Registra o evento de mídia dedicado destinado à ilha e ao Notch da taskbar.
 * @param onState Callback acionado somente após validar versão, fonte e limites do recorte (entrada).
 * @returns Função de cancelamento da assinatura Tauri.
 */
export function listenGadgetsMediaPlaybackState(
  onState: (state: GadgetsMediaPlaybackState) => void,
): Promise<UnlistenFn> {
  return listen<unknown>(GADGETS_MEDIA_PLAYBACK_STATE_EVENT, (event) => {
    try {
      onState(validateGadgetsMediaPlaybackState(event.payload));
    } catch {
      // Ignora eventos fora do contrato preservando a última apresentação válida.
    }
  });
}

/** Consulta o estado autoritativo atual do módulo Tokibi Gadgets Hub no motor Rust.
 * @returns Promessa com o snapshot validado e sinais ao vivo do PC.
 */
export async function getGadgetsHubState(): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("get_gadgets_hub_state");
  return validateGadgetsHubSnapshot(raw);
}

/** Abre a janela do Windows para autorizar um script.
 * @returns O código do script, vazio se a janela foi cancelada, e a lista atualizada.
 */
export function addGadgetsPcScript(): Promise<[string, GadgetsPcState]> {
  return invoke<[string, GadgetsPcState]>("add_gadgets_pc_script");
}

/** Guarda um trecho de texto cifrado no PC e devolve o código e a lista atualizada. */
export function addGadgetsPcSnippet(label: string, text: string): Promise<[string, GadgetsPcState]> {
  return invoke<[string, GadgetsPcState]>("add_gadgets_pc_snippet", { label, text });
}

/** Liga um calendário pelo endereço iCalendar e devolve a lista atualizada. O endereço fica cifrado no PC. */
export function addGadgetsCalendar(name: string, url: string): Promise<GadgetsAgendaCalendar[]> {
  return invoke<GadgetsAgendaCalendar[]>("add_gadgets_calendar", { name, url });
}

/** Desliga um calendário. Com o código vazio, só devolve a lista atual. */
export function removeGadgetsCalendar(id: string): Promise<GadgetsAgendaCalendar[]> {
  return invoke<GadgetsAgendaCalendar[]>("remove_gadgets_calendar", { id });
}

/** Contas de calendário ligadas e o andamento de um pedido de entrada. */
export function getCalendarAccounts(): Promise<CalendarAccounts> {
  return invoke<CalendarAccounts>("get_gadgets_calendar_accounts");
}

/** Abre no navegador a entrada na conta. O valor vazio desiste do pedido em andamento. */
export function connectCalendarAccount(provider: CalendarProvider | ""): Promise<void> {
  return invoke<void>("connect_gadgets_calendar_account", { provider });
}

/** Liga ou desliga um calendário de uma conta. */
export function setAccountCalendar(calendar: string, on: boolean): Promise<CalendarAccounts> {
  return invoke<CalendarAccounts>("set_gadgets_calendar_account", { account: "", calendar, on });
}

/** Sai de uma conta de calendário. */
export function forgetCalendarAccount(account: string): Promise<CalendarAccounts> {
  return invoke<CalendarAccounts>("set_gadgets_calendar_account", { account, calendar: "", on: false });
}

/** Guarda no Cofre do Windows o aplicativo do Discord da pessoa. O código vazio esquece a conexão. */
export function setGadgetsDiscordConnection(clientId: string, secret: string): Promise<void> {
  return invoke<void>("set_gadgets_discord_connection", { clientId, secret });
}

/** Guarda no Cofre do Windows o endereço e o token do Home Assistant. O endereço vazio esquece a conexão. */
export function setGadgetsHaConnection(url: string, token: string): Promise<void> {
  return invoke<void>("set_gadgets_ha_connection", { url, token });
}

/** Lista as entidades do Home Assistant como `[código, nome]`. */
export function listGadgetsHaEntities(): Promise<Array<[string, string]>> {
  return invoke<Array<[string, string]>>("list_gadgets_ha_entities");
}

/** Abre a autorização do Spotify no navegador. O Client ID vazio esquece a conta. */
export function connectGadgetsSpotify(clientId: string): Promise<void> {
  return invoke<void>("connect_gadgets_spotify", { clientId });
}

/** Abre a entrada no Plex no navegador, ou esquece o servidor. */
export function connectGadgetsPlex(forget: boolean): Promise<void> {
  return invoke<void>("connect_gadgets_plex", { forget });
}

/** Confere e guarda a chave da Steam no Cofre, e devolve o nome da conta. A chave vazia esquece a conexão.
 * @param profile SteamID, endereço ou nome do perfil. Vazio usa a conta aberta neste PC (entrada).
 */
export function setGadgetsSteamConnection(key: string, profile: string): Promise<string> {
  return invoke<string>("set_gadgets_steam_connection", { key, profile });
}

/** Cadastra uma câmera e devolve a lista como `[código, nome]`. O endereço fica cifrado no PC. */
export function addGadgetsCamera(name: string, url: string): Promise<Array<[string, string]>> {
  return invoke<Array<[string, string]>>("add_gadgets_camera", { name, url });
}

/** Remove uma câmera. Com o código vazio, só devolve a lista atual. */
export function removeGadgetsCamera(id: string): Promise<Array<[string, string]>> {
  return invoke<Array<[string, string]>>("remove_gadgets_camera", { id });
}

/** Lista as contas e os cadastros guardados neste PC, sem segredos. */
export function getGadgetsConnections(): Promise<GadgetsConnection[]> {
  return invoke<GadgetsConnection[]>("get_gadgets_connections");
}

/** Consulta uma conta agora e devolve a situação informada pelo serviço.
 * @param id Código devolvido por `getGadgetsConnections` (entrada).
 */
export function testGadgetsConnection(id: string): Promise<GadgetsConnection> {
  return invoke<GadgetsConnection>("test_gadgets_connection", { id });
}

/** Lista as saídas MIDI deste PC. */
export function listGadgetsMidiOutputs(): Promise<string[]> {
  return invoke<string[]>("list_gadgets_midi_outputs");
}

/** Lista os workflows de um repositório pelo GitHub CLI.
 * @returns Arquivo e nome de cada workflow.
 */
export function listGadgetsWorkflows(repo: string): Promise<Array<[string, string]>> {
  return invoke<Array<[string, string]>>("list_gadgets_workflows", { repo });
}

/** Lista os serviços do Windows deste PC, em ordem alfabética. */
export function listGadgetsPcServices(): Promise<GadgetsPcService[]> {
  return invoke<GadgetsPcService[]>("list_gadgets_pc_services");
}

/** Tira um script ou trecho da lista do PC. O arquivo do script não é apagado. */
export function removeGadgetsPcItem(id: string): Promise<GadgetsPcState> {
  return invoke<GadgetsPcState>("remove_gadgets_pc_item", { id });
}

/** Guarda no Cofre do Windows a porta e a senha do OBS deste PC. A porta `0` esquece a conexão. */
export function setGadgetsObsConnection(port: number, password: string): Promise<void> {
  return invoke<void>("set_gadgets_obs_connection", { port, password });
}

/** Busca a imagem `id` de um cartão Imagem ou Porta-retrato, em data URL. */
export function getGadgetsCardImage(id: string): Promise<string | null> {
  return invoke<string | null>("get_gadgets_card_image", { id });
}

/** Abre a escolha de pasta do Windows e autoriza o Porta-retrato a ler a escolhida.
 * @returns `Nome | código`, ou `null` se a janela foi cancelada.
 */
export function pickGadgetsPhotoFolder(): Promise<string | null> {
  return invoke<string | null>("pick_gadgets_photo_folder");
}

/** Abre a janela de arquivos do Windows para escolher os sons da Mesa de efeitos sonoros.
 * @returns `Nome | file:código` de cada som, ou uma lista vazia se a janela foi cancelada.
 */
export function pickGadgetsSounds(): Promise<string[]> {
  return invoke<string[]>("pick_gadgets_sounds");
}

/** Rádio ou feed encontrado pela busca do PC. */
export interface FoundSource {
  name: string;
  url: string;
  /** Formato do som, como `MP3 · 128 kbps`. Vazio nos sites. */
  detail: string;
  /** País da estação em duas letras, ou vazio. */
  country: string;
}

/** Procura rádios pelo nome no catálogo público Radio Browser. Com o texto vazio, traz as mais ouvidas no Brasil. */
export function searchGadgetsRadio(term: string): Promise<FoundSource[]> {
  return invoke<FoundSource[]>("search_gadgets_radio", { term });
}

/** Procura os feeds de um site, pelo nome dele ou pelo endereço de uma página. */
export function findGadgetsFeeds(site: string): Promise<FoundSource[]> {
  return invoke<FoundSource[]>("find_gadgets_feeds", { site });
}

/** Toca um som no PC enquanto a lista é editada. Falha quando o arquivo sumiu ou o Windows não o abre.
 * @returns `false` quando o som já tocava e parou.
 */
export function testGadgetsSound(id: string): Promise<boolean> {
  return invoke<boolean>("test_gadgets_sound", { id });
}

/** Aplica `action` ao `widgetId` da página salva `pageId`, ou à `layer` habilitada na pilha. */
export async function applyGadgetsPanelWidget(pageId: string, widgetId: string, action: PanelWidgetAction, layer?: string): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("apply_gadgets_panel_widget", { request: { pageId, widgetId, action, layer } });
  return validateGadgetsHubSnapshot(raw);
}

/** Valida e persiste atomicamente em disco toda a configuração do Hub sem segredos.
 * @param config Objeto completo com páginas `12×6`, atalhos, regras e preferências gerais (entrada).
 * @returns Novo snapshot emitido após gravação atômica em `hub-config-v1.json`.
 */
export async function saveGadgetsHubConfig(config: GadgetsPersistedConfig): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("save_gadgets_hub_config", { config });
  return validateGadgetsHubSnapshot(raw);
}

/** Restaura toda a configuração do Hub para o perfil de fábrica validado pelo backend Rust.
 * @returns Novo snapshot restaurado após persistência atômica.
 */
export async function resetGadgetsHubConfig(): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("reset_gadgets_hub_config");
  return validateGadgetsHubSnapshot(raw);
}

/** Valida e aplica JSON bruto editado na seção `Avançado` descartando chaves fora da allowlist.
 * @param rawJson Texto JSON informado pelo usuário (entrada).
 * @returns Snapshot atualizado e reserializado sem tokens ou segredos.
 */
export async function applyGadgetsHubJson(rawJson: string): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("apply_gadgets_hub_json", { rawJson });
  return validateGadgetsHubSnapshot(raw);
}

/** Solicita o teste seguro de um atalho apenas pelo `shortcutId` cadastrado no backend Rust.
 * @param shortcutId Identificador ASCII cadastrado do atalho (entrada).
 * @returns Snapshot atualizado após alternância ou registro local.
 */
export async function testGadgetsShortcut(shortcutId: string): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("test_gadgets_shortcut", { shortcutId });
  return validateGadgetsHubSnapshot(raw);
}

/** Aciona o teste em memória de uma regra `Quando → Então` no avaliador Rust.
 * @param ruleId Identificador estável da regra testada (entrada).
 * @returns Snapshot refletindo a regra ativa no avaliador.
 */
export async function testGadgetsRule(ruleId: string): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("test_gadgets_rule", { ruleId });
  return validateGadgetsHubSnapshot(raw);
}

/** Pausa globalmente todas as automações por `1 hora` ou retoma a avaliação imediata.
 * @param paused `true` pausa por 3600s; `false` retoma no instante atual (entrada).
 * @returns Snapshot atualizado com `rulesPausedUntilEpoch`.
 */
export async function toggleGadgetsRulesPause(paused: boolean): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("toggle_gadgets_rules_pause", { paused });
  return validateGadgetsHubSnapshot(raw);
}

/** Rotaciona a chave Bearer de webhooks diretamente no Cofre de Credenciais do Windows.
 * @returns Snapshot contendo apenas a nova referência mascarada (`tkb_wh_••••XXXX`).
 */
export async function rotateGadgetsWebhookToken(): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("rotate_gadgets_webhook_token");
  return validateGadgetsHubSnapshot(raw);
}

/** Envia um valor de demonstração (`"demo"`) ou notificação (`"notify"`) local para testar o painel Webhooks.
 * @param kind Tipo fechado aceito pelo comando Rust (`"demo"` ou `"notify"`, entrada).
 * @returns Snapshot contendo o novo valor ou alerta na fila local.
 */
export async function pushGadgetsWebhookTest(kind: "demo" | "notify"): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("push_gadgets_webhook_test", { kind });
  return validateGadgetsHubSnapshot(raw);
}

/** Copia o segredo Bearer de webhook do Cofre Windows para o Clipboard do PC sem trafegar pelo renderer.
 * @returns Snapshot atual mantendo apenas a máscara segura da chave.
 */
export async function copyGadgetsWebhookToken(): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("copy_gadgets_webhook_token");
  return validateGadgetsHubSnapshot(raw);
}

/** Exclui uma chave push específica (`key`) ou limpa todos os valores recebidos (`null`).
 * @param key Identificador da métrica push a remover, ou `null` para limpar tudo (entrada).
 * @returns Snapshot atualizado após exclusão e reavaliação de regras.
 */
export async function deleteGadgetsWebhookValue(key: string | null): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("delete_gadgets_webhook_value", { key });
  return validateGadgetsHubSnapshot(raw);
}

/** Ativa ou desativa imediatamente o listener HTTPS LAN TLS (`0.0.0.0:<porta+1>`), persistindo a opção.
 * @param enabled `true` para subir servidor TLS autenticado na LAN; `false` para manter apenas localhost (entrada).
 * @param port Porta base opcional (`1024..=65534`; usa `port + 1` para TLS, entrada).
 * @returns Snapshot contendo IP LAN, porta ativa e impressão SHA-256 do certificado gerado.
 */
export async function setGadgetsWebhookLan(enabled: boolean, port?: number): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("set_gadgets_webhook_lan", { enabled, port: port ?? null });
  return validateGadgetsHubSnapshot(raw);
}

/** Informa ao backend a página ativa atual do configurador para manter consistência com `/api/goto`.
 * @param pageId Identificador válido da página selecionada (entrada).
 * @returns Snapshot atualizado com `webhookServer.activePageId`.
 */
export async function setGadgetsActivePage(pageId: string): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("set_gadgets_active_page", { pageId });
  return validateGadgetsHubSnapshot(raw);
}

/** Ativa ou suspende a transmissão rápida (`2s`) do coletor Windows conforme a visibilidade da aba.
 * @param active `true` no editor, Mapa ou configurações do Painel; `false` para modo econômico (entrada).
 * @returns Snapshot mais recente contendo a última leitura de telemetria Windows.
 */
export async function setGadgetsTelemetryStreaming(active: boolean): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("set_gadgets_telemetry_streaming", { active });
  return validateGadgetsHubSnapshot(raw);
}

/** Executa controle fechado de áudio WASAPI (`master_volume`, `mic_mute`, `app_volume`, etc.).
 * @param command Operação fechada validada na fronteira Rust (entrada).
 * @returns Snapshot atualizado após confirmação imediata da mudança de áudio.
 */
export async function setGadgetsAudioControl(command: GadgetsAudioControlCommand): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("set_gadgets_audio_control", { command });
  return validateGadgetsHubSnapshot(raw);
}

/** Executa ação fechada de mídia global do Windows SMTC (`playpause`, `pause`, `next`, `prev`, `seek`, `shuffle_toggle`, `repeat_cycle`, `source_next`).
 * @param action Operação fechada aceita pelo controlador SMTC (entrada).
 * @param positionSec Posição em segundos quando `action === "seek"` (opcional, entrada).
 * @returns Snapshot atualizado sincronizado entre Preview Desktop e Mobile.
 */
export async function controlGadgetsMedia(
  action: "playpause" | "pause" | "next" | "prev" | "seek" | "shuffle_toggle" | "repeat_cycle" | "source_next",
  positionSec: number | null = null,
): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("control_gadgets_media", { action, positionSec });
  return validateGadgetsHubSnapshot(raw);
}

/** Executa comando fechado do Control Deck Onda 2 (janelas, áreas de trabalho, soundboard, sleep timer, tarefas).
 * @param command Comando tipado validado contra a enum fechada no Rust (entrada).
 * @returns Snapshot autoritativo atualizado com o novo estado do Hub.
 */
export async function executeGadgetsDeckCommand(command: GadgetsDeckCommand): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("execute_gadgets_deck_command", { command });
  return validateGadgetsHubSnapshot(raw);
}

/** Dispara reação compartilhada `"cast"` do Companion `1:1` entre Pré-visualização Desktop e Mobile.
 * @returns Snapshot atualizado com `companionBurstUntilEpochMs` e toast sincronizado.
 */
export async function triggerGadgetsCompanionInteract(): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("trigger_gadgets_companion_interact");
  return validateGadgetsHubSnapshot(raw);
}

/** Ajusta o brilho percentual (`0..=100`) de um monitor conhecido via DDC/CI ou WMI.
 * @param monitorId Identificador curto retornado na telemetria de monitores (`ddc_0`, `wmi_0`, entrada).
 * @param percent Novo brilho desejado entre `0` e `100` (entrada).
 * @returns Snapshot atualizado com a nova leitura de brilho.
 */
export async function setGadgetsDisplayBrightness(monitorId: string, percent: number): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("set_gadgets_display_brightness", { monitorId, percent });
  return validateGadgetsHubSnapshot(raw);
}

/** Altera o plano de energia ativo do Windows para um GUID enumerado na telemetria local.
 * @param planGuid UUID canônico pertencente à lista retornada por `powerPlans` (entrada).
 * @returns Snapshot atualizado refletindo o novo esquema ativo.
 */
export async function setGadgetsPowerPlan(planGuid: string): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("set_gadgets_power_plan", { planGuid });
  return validateGadgetsHubSnapshot(raw);
}

/** Detecta `adb.exe`, dispositivos Android via USB e portas seriais COM no Windows sem travar a UI.
 * @returns Snapshot atualizado com a lista `deviceBridges.adbDevices` e `deviceBridges.serialPorts`.
 */
export async function probeGadgetsDeviceBridges(): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("probe_gadgets_device_bridges");
  return validateGadgetsHubSnapshot(raw);
}

/** Executa pareamento USB (`adb reverse`) com o Android, instala o APK embutido se ausente (por padrão) e opcionalmente abre o app.
 * @param pageId Página alvo opcional para focalizar antes de sincronizar (entrada).
 * @param openOnDevice Quando `true`, aciona `am start` local para `http://127.0.0.1:<porta>` (entrada).
 * @param autoInstallApk Quando `true` (padrão), instala `tokibi-companion.apk` automaticamente se não estiver no aparelho (entrada).
 * @returns Snapshot atualizado com o status do pareamento ADB.
 */
export async function syncGadgetsAdbDevice(
  pageId: string | null = null,
  openOnDevice = false,
  autoInstallApk = true,
): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("sync_gadgets_adb_device", { pageId, openOnDevice, autoInstallApk });
  return validateGadgetsHubSnapshot(raw);
}

/** Instala o Android Platform Tools (`adb.exe`) oficialmente via `winget` sem abrir terminal ao usuário.
 * @returns Snapshot atualizado já contendo o caminho detectado do `adb.exe` e eventuais aparelhos USB conectados.
 */
export async function installAdbPlatformTools(): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("install_adb_platform_tools");
  return validateGadgetsHubSnapshot(raw);
}

/** Reavalia localmente quais ferramentas/programas externos das dependências dos widgets já estão instalados no PC.
 * @returns Snapshot atualizado com `widgetDependencies` recém-sondado.
 */
export async function probeGadgetsWidgetDependencies(): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("probe_gadgets_widget_dependencies");
  return validateGadgetsHubSnapshot(raw);
}

/** Instala silenciosamente via `winget` uma dependência externa validada pela permit-list do backend Rust.
 * @param dependencyId Identificador fechado da dependência (`"github_cli"`, `"obs_studio"`, etc., entrada).
 * @returns Snapshot atualizado com a dependência marcada como instalada e telemetria recarregada.
 */
export async function installGadgetsWidgetDependency(dependencyId: string): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("install_gadgets_widget_dependency", { dependencyId });
  return validateGadgetsHubSnapshot(raw);
}

/** Abre no navegador padrão do Windows o link oficial de download da dependência selecionada.
 * @param dependencyId Chave da dependência usada para resolver exclusivamente a URL fixa no backend Rust (entrada).
 */
export async function openGadgetsDependencyUrl(dependencyId: string): Promise<void> {
  await invoke<void>("open_gadgets_dependency_url", { dependencyId });
}

/** Inicia um jogo Steam previamente detectado na biblioteca local do Windows (`steam://rungameid/<appId>`).
 * @param appId Identificador numérico oficial do jogo na Steam (entrada).
 * @returns Título do jogo iniciado quando confirmado pelo Windows.
 */
export async function launchGadgetsSteamGame(appId: number): Promise<string> {
  return await invoke<string>("launch_gadgets_steam_game", { appId });
}

/** Ticket efêmero de pareamento por QR Code emitido em RAM pelo backend Rust (`120 s`). */
export interface GadgetsQrPairingTicket {
  code: string;
  androidAppUrl: string;
  webPwaUrl: string;
  tlsFingerprint: string;
  expiresInSec: number;
}

/** Instala via `adb install -r` o `.apk` oficial companheiro (`com.tokibi.companion`) no aparelho USB.
 * @returns Snapshot atualizado com estado de instalação do aplicativo Android.
 */
export async function installGadgetsAndroidApk(): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("install_gadgets_android_apk");
  return validateGadgetsHubSnapshot(raw);
}

/** Emite novo ticket CSPRNG efêmero (`120 s`, uso único) para login direto via QR Code sem expor chave do Cofre.
 * @returns URLs Android APK (`tokibi://pair`), PWA Web (`https://`) e fingerprint SHA-256 TLS.
 */
export async function issueGadgetsQrPairingTicket(): Promise<GadgetsQrPairingTicket> {
  return await invoke<GadgetsQrPairingTicket>("issue_gadgets_qr_pairing_ticket");
}

/** Entrega ao Core a diferença, em minutos, dos fusos usados nos relógios da placa.
 * @param zones Nome IANA e minutos em relação à hora UTC.
 */
export async function setGadgetsBoardZones(zones: Record<string, number>): Promise<void> {
  await invoke("set_gadgets_board_zones", { zones });
}

/** Renderiza e envia quadro `480×320 RGB565` (ou JSON `TKB1`) ao `ESP32-S3` via Serial COM ou Wi-Fi TCP.
 * @param pageId Página alvo opcional enviada à placa (`null` usa página ativa, entrada).
 * @param frameFormat Formato opcional (`"rgb565_full"` ou `"state_json"`, entrada).
 * @returns Snapshot atualizado confirmando transporte, destino e bytes gravados.
 */
export async function pushGadgetsEsp32Frame(
  pageId: string | null = null,
  frameFormat: "rgb565_full" | "state_json" | null = null,
): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("push_gadgets_esp32_frame", { pageId, frameFormat });
  return validateGadgetsHubSnapshot(raw);
}

/** Força coleta em segundo plano de Cotas de IA, sessões CLI/IDE e resumo GitHub via backend Rust.
 * @returns Snapshot mais recente após enfileirar a atualização assíncrona.
 */
export async function refreshGadgetsAiTelemetry(): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("refresh_gadgets_ai_telemetry");
  return validateGadgetsHubSnapshot(raw);
}

/** Solicita ao backend a prévia segura de diff antes de gravar hooks opt-in em um provedor CLI.
 * @param provider Identificador fechado (`claude`, `codex` ou `antigravity`, entrada).
 * @returns Objeto contendo eventos adicionados, entradas externas preservadas e recorte JSON antes/depois.
 */
export async function previewGadgetsAiHookInstall(
  provider: "claude" | "codex" | "antigravity",
): Promise<GadgetsAiHookPreview> {
  return await invoke<GadgetsAiHookPreview>("preview_gadgets_ai_hook_install", { provider });
}

/** Aplica a instalação opt-in de hooks para o provedor escolhido após aprovação na prévia.
 * @param provider Identificador fechado (`claude`, `codex` ou `antigravity`, entrada).
 * @returns Snapshot atualizado com o estado instalado e instruções de revisão de confiança.
 */
export async function installGadgetsAiHooks(
  provider: "claude" | "codex" | "antigravity",
): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("install_gadgets_ai_hooks", { provider });
  return validateGadgetsHubSnapshot(raw);
}

/** Remove exclusivamente hooks pertencentes ao Tokibi preservando entradas externas do usuário.
 * @param provider Identificador fechado (`claude`, `codex` ou `antigravity`, entrada).
 * @returns Snapshot atualizado após remoção limpa com backup prévio `.bak`.
 */
export async function uninstallGadgetsAiHooks(
  provider: "claude" | "codex" | "antigravity",
): Promise<GadgetsHubSnapshot> {
  const raw = await invoke<unknown>("uninstall_gadgets_ai_hooks", { provider });
  return validateGadgetsHubSnapshot(raw);
}

/** Registra ouvinte de eventos leves incrementais emitidos pelo coletor nativo Windows (`Onda 2`).
 * @param onTick Callback invocado com o lote mais recente de telemetria, regras e estado do Companion (entrada).
 * @returns Função para cancelar a assinatura ao desmontar ou encerrar.
 */
export function listenGadgetsTelemetry(onTick: (tick: GadgetsTelemetryTickEvent) => void): Promise<UnlistenFn> {
  return listen<unknown>(GADGETS_TELEMETRY_EVENT, (event) => {
    try {
      onTick(validateGadgetsTelemetryTick(event.payload));
    } catch {
      // Ignora payloads malformados preservando a telemetria anterior válida.
    }
  });
}

/** Registra ouvinte de eventos em tempo real emitidos pelo backend quando o Hub é atualizado.
 * @param onState Callback acionado a cada snapshot validado recebido pelo renderer (entrada).
 * @returns Função de cancelamento da assinatura Tauri.
 */
export function listenGadgetsHubState(onState: (snapshot: GadgetsHubSnapshot) => void): Promise<UnlistenFn> {
  return listen<unknown>(GADGETS_HUB_STATE_EVENT, (event) => {
    try {
      onState(validateGadgetsHubSnapshot(event.payload));
    } catch {
      // Eventos fora do contrato versionado são ignorados sem corromper o estado em tela.
    }
  });
}
