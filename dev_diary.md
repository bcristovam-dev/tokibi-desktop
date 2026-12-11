# Diário de Desenvolvimento — Tokibi Desktop

Registro cronológico persistente das alterações diárias da aplicação (mais recentes primeiro).

## Regras de manutenção

- **Persistência contínua**: toda sessão que alterar código, recursos, builds ou documentação técnica deve registrar ou atualizar a entrada da data correspondente (`## AAAA-MM-DD`) neste arquivo antes de concluir a entrega.
- **Formato objetivo**: agrupar por frente de trabalho com resumo do que mudou, arquivos principais impactados, decisões relevantes e checks realmente executados após a última edição.
- **Fidelidade**: registrar apenas comportamento implementado, arquivos tocados e comandos verificados nesta sessão ou em histórico Git confirmado.
- **Fonte oficial para commits**: utilize as seções deste `dev_diary.md` (em conjunto com o estado real do Git) como referência principal para gerar mensagens de commit, no lugar de `handoff.md`.
- **Uso conjunto com o handoff**: consulte [`handoff.md`](handoff.md) para contexto rápido de continuidade e `dev_diary.md` para o histórico diário completo e redação de commits.

---

## 2026-12-08

### Inclusão dos firmwares ESP32-S3 (`tokibi-gadgets-es3c35p`) e ESP32-C3 (`tokibi-c3-keychain`)
- **Firmware ESP32-S3 3,5" (`firmware/tokibi-gadgets-es3c35p/`)**:
  - Projeto ESP-IDF (`esp32s3`) com suporte a atualização parcial/quadro inteiro (`TOKIBI_FULL_FRAME`), animação de boot (`boot_scene.cpp` + `tokibi_boot.tkb`), tela e receptor do Hub (`hub_screen.cpp`, `dock_receiver.cpp`, `hub_scene.rgb565`, `hub_idle.idx4`) e rotinas gráficas (`graphics.cpp`).
- **Firmware ESP32-C3 Super Mini (`firmware/tokibi-c3-keychain/`)**:
  - Projeto PlatformIO/Arduino (`tokibi_c3_keychain.ino` e `platformio.ini`) operando em modo bancada via USB CDC (`115200` baud) para integração Web Serial e LEDs de status com pinos SPI reservados para tela ST7789.
- **Higiene do repositório (`.gitignore`)**:
  - Ignorados os diretórios locais externos `/firmware/esp-idf-v5.4.5/` e `/firmware/3.5inch ESP32-S3 Display/`.
- **Arquivos principais**:
  - `.gitignore`
  - `firmware/tokibi-gadgets-es3c35p/` (`CMakeLists.txt`, `README.md`, `dependencies.lock`, `sdkconfig.defaults`, `main/*`)
  - `firmware/tokibi-c3-keychain/` (`platformio.ini`, `tokibi_c3_keychain.ino`)

### Pente-fino de performance, economia em repouso e observabilidade leve
- **Skill de performance e observabilidade**:
  - Criada [`skills/tokibi-performance-observability/SKILL.md`](skills/tokibi-performance-observability/SKILL.md) com diretrizes de orçamento de RAM/CPU/WebView2, pausa real fora da tela, workers sob demanda (`Condvar` e back-off), higiene de IPC/DOM e observabilidade lock-free, registrada no catálogo de [`AGENTS.md`](AGENTS.md).
- **Observabilidade lock-free e snapshot sob demanda (`performance_observability.rs`)**:
  - Adicionado módulo `performance_observability` com contadores atômicos sem bloqueio (`SMTC_POLLS_EXECUTED`, `SMTC_IDLE_SKIPS`, `WAVE_SAMPLES_EXECUTED`, `WAVE_IDLE_PARKS`, `TELEMETRY_SAMPLES_EXECUTED`, `TELEMETRY_IDLE_RUNS`, `TARGETED_IPC_EMITS`) e comando Tauri `runtime_performance_snapshot` restrito à janela `main` via capability `allow-performance-observability`.
  - Consulta sob demanda via `CreateToolhelp32Snapshot` e `GetProcessMemoryInfo` apenas nos descendentes do PID atual (`main_working_set_mb`, `wallpaper_hosts_working_set_mb`, `webview_children_working_set_mb`, `total_tree_working_set_mb`), sem threads extras e sem expor caminhos, argumentos ou títulos.
- **Redução de loops ativos e caches ociosos no backend Rust**:
  - `media_wave.rs`: loop de amostragem WASAPI convertido de polling contínuo de `240 ms` em `RwLock` para bloqueio em `Mutex` + `Condvar` (CPU zero em repouso), liberando os handles COM (`MeterSet`) ao estacionar e acordando por `WaveHandle::set_active`.
  - `media_smtc.rs`: `worker` passou a pular leituras de `select_session`, artwork, `choose_media_source` e Steam quando não há superfície consumindo mídia (`!any_surface`), limpando `artwork` e `icon_cache`, recuando para espera de `4 s` e expondo `MediaHandle::wake()` acionado imediatamente por `top_notch.rs` (`top_notch_preview_active`, `top_notch_set`, `open_agent_surface`) e `taskbar.rs` (`taskbar_set`).
  - `system_telemetry.rs`: `IDLE_POLL_INTERVAL` ampliado de `10 s` para `30 s` quando o Hub não está em streaming ativo, registrando contadores `record_telemetry_sample` e `record_telemetry_idle_run`.
  - `top_notch.rs` e `tauri.conf.json`: removida a janela estática `tokibi-top-notch` de `app.windows`; `ensure_surface` agora instancia a WebView2 do Top Notch apenas quando `enabled` está ativo ou o atalho do agente abre a superfície (já aplicando `set_ignore_cursor_events(true)` na criação), `top_notch_layout` força nova sincronização de `sync_cursor_area()` após `window.show()` para impedir que a área transparente `1004×800` capture cliques sobre a moldura principal, e `top_notch_set` foi tornado `async` executando `stop_cursor_tracking` via `run_on_main_thread` antes de `surface.hide()` / `surface.close()`.
  - `tauri.bundle.conf.json` e `nsis/hooks.nsh`: adicionado `NSIS_HOOK_PREINSTALL` via `bundle.windows.nsis.installerHooks` para renomear `Tokibi.TaskbarTap.V8.dll` (`.old` + `Delete /REBOOTOK`) antes da extração quando o `explorer.exe` ainda mantiver a DLL travada em memória.
  - `gadgets_media_smtc.rs`: `SMTC_IDLE_POLL` ampliado de `2 s` para `5 s` e `SMTC_ACTIVE_POLL` de `1 s` para `2 s` (mantendo despertar imediato pelos eventos WinRT).
  - `gadgets_hub_engine.rs`: eventos `GADGETS_HUB_STATE_EVENT`, `GADGETS_TELEMETRY_EVENT` e `GADGETS_MEDIA_PLAYBACK_STATE_EVENT` passaram a usar `emit_main_event` (`app.emit_to("main", ...)`), evitando acordar e desserializar snapshots nas WebViews auxiliares (`tokibi-top-notch` e `tokibi-taskbar`).
- **Higiene de timers e mutações DOM no frontend**:
  - `main.ts`: `syncWindowsTaskbarPreferences` espaçado de `1,5 s` para `3 s`, condicionado a `document.visibilityState === "visible"` e à aba `taskbar` ativa (ou barra do Tokibi ligada), com disparo imediato ao abrir a aba/voltar à visibilidade e guarda `setTextIfChanged`.
  - `wallpaper-controls.ts`: `refreshMonitors` passou a só chamar `render()` quando `monitors`, `available` ou estado de erro mudam, e a checagem periódica visível foi espaçada de `4 s` para `10 s`.
  - `notch-settings.ts`: `syncClock` só executa quando `#view-notch` está visível e a janela em primeiro plano, sincronizando imediatamente ao abrir a aba/voltar à visibilidade.
  - `taskbar-window.ts`: `updateTime` passou a evitar mutações DOM quando relógio, contagem regressiva e rótulo do botão não mudam e roda a `1 s` com o timer pausado (`deadline === 0`), e o reconciliador `refreshGeometry` passou de `400 ms` para `1,5 s`.
- **Arquivos principais**:
  - `AGENTS.md`, `skills/tokibi-performance-observability/SKILL.md`
  - `apps/windows/src-tauri/tauri.conf.json`, `apps/windows/src-tauri/tauri.bundle.conf.json`, `apps/windows/src-tauri/nsis/hooks.nsh`
  - `apps/windows/src-tauri/src/performance_observability.rs`, `apps/windows/src-tauri/src/lib.rs`, `apps/windows/src-tauri/src/wallpaper.rs`
  - `apps/windows/src-tauri/permissions/desktop.toml`, `apps/windows/src-tauri/capabilities/main-window.json`
  - `apps/windows/src-tauri/src/media_wave.rs`, `apps/windows/src-tauri/src/media_smtc.rs`, `apps/windows/src-tauri/src/top_notch.rs`, `apps/windows/src-tauri/src/taskbar.rs`
  - `apps/windows/src-tauri/src/platform/windows/system_telemetry.rs`, `apps/windows/src-tauri/src/platform/windows/gadgets_media_smtc.rs`, `apps/windows/src-tauri/src/gadgets_hub_engine.rs`
  - `apps/windows/frontend/src/main.ts`, `apps/windows/frontend/src/wallpaper-controls.ts`, `apps/windows/frontend/src/notch-settings.ts`, `apps/windows/frontend/src/taskbar-window.ts`
- **Checks executados após a última edição de código**:
  - `npm --prefix apps/windows run build` (`tsc --noEmit && vite build`) → exit `0` (`503` módulos transformados).
  - `cargo check --offline --manifest-path apps/windows/src-tauri/Cargo.toml` → exit `0`.
  - `cargo test --offline --manifest-path apps/windows/src-tauri/Cargo.toml performance_observability::tests -- --nocapture` (executado antes da mudança em `top_notch.rs`/`tauri.conf.json`) → compilação em perfil `test` concluída (`Finished 'test' profile`), mas a execução do binário `tokibi_desktop_lib` falhou ao iniciar no Windows com `0xc0000139` (`STATUS_ENTRYPOINT_NOT_FOUND`).
  - `git diff --check` → exit `0`.

### Enseada do Sonho — Peixes e fauna abaixo da canoa do pescador
- **Correção da ordem de camadas (`lagoon-motion.js`)**:
  - Movida a criação do canvas WebGL da fauna (`createLagoonFauna`, `.lagoon-fauna`) para antes da inserção de `layer` (`.lagoon-motion`) em `surface`, evitando que peixes, tartarugas e arraia fossem desenhados por cima da canoa do pescador adormecido, do veleiro e do bote.
  - Ajustado o fallback SVG dentro de `layer` de `layer.append(waterLight, boat, school)` para `layer.append(waterLight, school, boat)`, mantendo a fauna também atrás dos barcos quando WebGL não estiver disponível.
- **Arquivo principal**:
  - `apps/windows/frontend/src/lagoon-motion.js`
- **Checks executados após a última edição**:
  - `node --check apps/windows/frontend/src/lagoon-motion.js` → exit `0`.
  - `npm --prefix apps/windows run build` (`tsc --noEmit && vite build`) → exit `0` (`503` módulos transformados).
  - `powershell -NoProfile -File apps/windows/scripts/publish-wallpaper-host.ps1 -Force` → exit `0` (`publish/win-x64/` atualizado com `lagoon-motion.js`).
  - `dotnet build apps/windows/platform/windows/TokibiWallpaperHost/TokibiWallpaperHost.csproj --configuration Debug --no-restore -p:NuGetAudit=false` → não concluiu a cópia para `bin/Debug/` (`MSB3026`/`MSB3021`: `TokibiWallpaperHost.exe` estava em uso pelos PIDs `9848` e `21616` da sessão `tauri:dev`).
  - `git diff --check` → exit `0`.

### Estabilização do wallpaper ativo na área de trabalho (`TokibiWallpaperHost`)
- **Correção de piscadas e redesenhos em `DesktopLayer` e `WallpaperWindow`**:
  - `DesktopLayer.Maintain` passou a verificar individualmente estilos, opacidade `LWA_ALPHA`, limites físicos do monitor e ordem Z, usando `SWP_NOACTIVATE | SWP_NOREDRAW` (com `SWP_NOMOVE | SWP_NOSIZE` / `SWP_NOZORDER` quando aplicável) em vez de aplicar `SWP_FRAMECHANGED | SWP_SHOWWINDOW` e `RedrawWindow` com `RDW_UPDATENOW` em todo reparo; `ForceLayeredRefresh` passou a usar `RDW_INVALIDATE | RDW_ALLCHILDREN` somente quando visibilidade, camada `WS_EX_LAYERED` ou geometria sofreram perda real.
  - `WallpaperWindow` deixou de chamar `browser.Invalidate(true)` + segunda recomposição duplicada após `Maintain`, preservou `lastPlaybackReport` e o cache `lastDesktopLayout` quando os ícones já haviam sido capturados durante re-vínculo, e definiu fundo escuro `#080b0e` (`SurfaceBackdrop`) em `BackColor` e `browser.DefaultBackgroundColor` para evitar flashes claros/cinza do WinForms/WebView2.
- **Preservação do layout de ícones em falhas transitórias do Explorer (`DesktopIconLayout`)**:
  - `DesktopIconLayout.Capture` passou a retornar `null` quando `SysListView32` ou `IAccessible` falharem (`COMException` / falha de enumeração / nenhuma leitura resolvida com itens presentes), mantendo `PublishDesktopLayout` com a última captura válida em vez de limpar e redesenhar os grupos na tela. Adicionado desempate por `Id` na ordenação dos ícones.
- **Cobertura e pausa automática (`DesktopCoverage` e `wallpaper.html`)**:
  - `DesktopCoverage.IsCovered` passou a ignorar janelas ocultas (`!IsWindowVisible`) ou mascaradas pelo DWM (`DWMWA_CLOAKED`), usando buffer local por chamada.
  - `wallpaper.html` deixou de reconstruir `#desktop-layout` e `#desktop-labels` (`renderDesktopLayout()`) apenas por alternância de pausa/retomada quando tema, folga e títulos não mudaram, e `WallpaperWindow.RefreshPlayback` passou a retomar `desktopLayoutTimer` com atraso inicial de `250 ms`.
- **Arquivos principais**:
  - `apps/windows/platform/windows/TokibiWallpaperHost/DesktopLayer.cs`
  - `apps/windows/platform/windows/TokibiWallpaperHost/DesktopCoverage.cs`
  - `apps/windows/platform/windows/TokibiWallpaperHost/DesktopIconLayout.cs`
  - `apps/windows/platform/windows/TokibiWallpaperHost/WallpaperWindow.cs`
  - `apps/windows/platform/windows/TokibiWallpaperHost/wallpaper.html`
- **Checks executados após a última edição de código**:
  - `dotnet build apps/windows/platform/windows/TokibiWallpaperHost/TokibiWallpaperHost.csproj --configuration Debug --no-restore -p:NuGetAudit=false` → exit `0` (`0 Aviso(s)`, `0 Erro(s)`).
  - `npm --prefix apps/windows run host:publish` → exit `0` (`TokibiWallpaperHost.exe` publicado em `publish/win-x64/`).
  - `npm --prefix apps/windows run check` → exit `0` (`tsc --noEmit`).
  - Validação de sintaxe JS inline em `wallpaper.html` (`WALLPAPER_HTML_JS_OK`) → exit `0`.
  - `git diff --check` → exit `0`.

## 2026-12-07

### Marco base no Git
- Commit `e0de8a9` (`feat(windows): integre Gadgets Hub, Android companion, Windows-Use e mídia unificada`), sucedendo `55f82ee` (`2026-12-06`).

### Pareamento USB Android e Companion `0.1.6`
- **Fluxo USB guiado em 1 clique**: checklist em 4 etapas no Gadgets Hub (Driver ADB no PC, Cabo USB & Depuração USB, App Tokibi Companion e Túnel USB local), instalação do `platform-tools` via `winget.exe`, auto-detecção USB e sincronização via `sync_gadgets_adb_device` com fallback automático para conflito de assinatura (`install_apk_with_signature_fallback`).
- **Correção de autenticação em loopback (`127.0.0.1`)**: `webhook_server.rs`, `MainActivity.kt` e `apps/mobile/src/main.ts` alinhados para não enviar nem exigir Bearer token obsoleto em conexões locais via túnel USB ADB.
- **Build Companion `0.1.7`**: bundle mobile regenerado (`apps/mobile/src/main.ts` -> `apps/android/app/src/main/assets/mobile/mobile.js` e `apps/windows/src-tauri/generated-mobile/mobile.js`) espelhando na íntegra os cards `steam-library` e `steam-playing` (banner destaque `● JOGANDO AGORA` com capa blur e `GPU/CPU`, miniaturas de capa em todas as linhas, tamanho em disco e preenchimento `flex:1`), `MAX_API_RESPONSE_BYTES` ampliado para `1_048_576` (`1 MiB`) em `MainActivity.kt` para evitar truncamento de JSON com múltiplas capas em base64, versão atualizada em `apps/android/app/build.gradle.kts` (`versionCode = 14`, `0.1.7`), `.apk` recompilado via Gradle, copiado para `apps/windows/src-tauri/resources/tokibi-companion.apk` (`1.165.838` bytes) e atualizado via `adb install -r` no dispositivo conectado (`ZF523PFLP8`).
- **Arquivos principais**:
  - `apps/windows/src-tauri/src/platform/windows/device_bridges.rs`
  - `apps/windows/src-tauri/src/platform/windows/webhook_server.rs`
  - `apps/windows/src-tauri/src/gadgets_hub_engine.rs`
  - `apps/windows/src-tauri/src/wallpaper.rs`
  - `apps/windows/src-tauri/permissions/desktop.toml`
  - `apps/windows/frontend/src/services/gadgets-hub.ts`
  - `apps/android/app/build.gradle.kts`
  - `apps/android/app/src/main/java/com/tokibi/companion/MainActivity.kt`
  - `apps/mobile/src/main.ts`
  - `docs/seguranca/gadgets-hub.md`

### Gadgets Hub — Paleta Notch, organização de telas e correções de UI
- **Paleta padrão Notch**: tokens visuais do Gadgets Hub alinhados ao tema Notch (`--frame: #080809`, `--surface: #111113`, `--surface-raised: #19191c`, `--line: #2c2b2e`, `--text: #f1ede6`, `--muted: #afabb2`, `--accent: #e2bd83`) em `gadgets-hub-module.css`.
- **Reorganização estrutural e janela**: janela mínima ajustada para `1280×1020` em `tauri.conf.json`; melhoria da distribuição em duas colunas em `Geral › Dispositivos` (cards `Android via Cabo USB`, `Bridge ESP32-S3`, subcard colapsável `Opções avançadas` e `Dispositivos Registrados & Permissões`), além de atualização in-place sem perda de foco durante eventos de telemetria/clima.
- **Correções de layout, sliders e renomeação de página**: corrigido colapso vertical das linhas de adaptadores em `Ping & Rede` (layout flex vertical com altura mínima), sincronização exata de `--range-fill` nos controles deslizantes (`syncRangeFill` / `syncAllRangeFills` e evento delegado de `input`) e corrigida a edição de nome da página (`#gh-inp-page-name` em `gadgets-hub-module.ts`: atualização em tempo real no evento `input`, commit com `Enter`, `Escape` para restaurar e eliminação do `renderModule()` síncrono no `change` que destruía o botão `Salvar` antes do clique, com flush automático em `persistCurrentConfig`).
- **Arquivos principais**:
  - `apps/windows/frontend/src/components/gadgets-hub-module.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-sections.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-live-preview.ts`
  - `apps/windows/frontend/src/styles/gadgets-hub-module.css`
  - `apps/windows/src-tauri/tauri.conf.json`

### Notch-Widget — Transições Motion.dev e fechamento ao clicar fora
- **Transições com Motion.dev**: injeção do runtime local `motion.js` no documento compartilhado (`top-notch-content.ts`) e aplicação de animações suaves (`0.38s`, curva `[0.16, 1, 0.3, 1]`) na abertura, fechamento, redimensionamento e troca de telas em `taskbar-notch.ts`, `notch-settings.ts`, `taskbar-notch-panel.css` e `taskbar-window.css`.
- **Fechamento ao clicar fora sem fechar ao trocar de aba**: implementado monitoramento nativo Win32 via `taskbar_notch_bounds` (`taskbar.rs` / `wallpaper.rs` / `desktop.toml`) somado a listeners locais (`pointerdown`) em `taskbar-notch.ts` e `notch-settings.ts`, removendo o fechamento por `window.blur` na janela pai para evitar encerramento indevido ao clicar em controles/abas do iframe.
- **Arquivos principais**:
  - `apps/windows/frontend/src/top-notch-content.ts`
  - `apps/windows/frontend/src/taskbar-notch.ts`
  - `apps/windows/frontend/src/notch-settings.ts`
  - `apps/windows/frontend/src/styles/taskbar-notch-panel.css`
  - `apps/windows/frontend/src/styles/taskbar-window.css`
  - `apps/windows/src-tauri/src/taskbar.rs`
  - `apps/windows/src-tauri/src/wallpaper.rs`
  - `apps/windows/src-tauri/permissions/desktop.toml`
  - `docs/seguranca/barra-de-tarefas.md`

### Gadgets Hub — Pré-visualização fiel de todos os 132 widgets no Mapa
- **Renderização completa do catálogo (`132/132`)**: adicionados renderizadores fiéis para os `65` tipos restantes que antes caíam em placeholder genérico (`analog`, `worldclock`, `wordclock`, `progress`, `countdown`, `timer`, `stopwatch`, `nextup`, `moon`, `note`, `counter`, `breathe`, `quote`, `label`, `pcswitch`, `photos`/`image`/`camera`, `trackpad`, `docker`, `discord`, `steam*`, `apps`, `obs*`, `dictate`, `command`, `ha`, `feeds`/`hackernews`, `exchange`/`crypto`, `html`, `stack`, `pagebuttons`, `midi-pad`/`osc-pad`, `external-mixer`, `radio`/`playlists`/`media-queue`/`plex-*`, `pc-listen`, `services`, `meeting-*` e cards do Control Deck).
- **Enquadramento inteligente, modos de tela e tamanho mínimo**: painel lateral alargado para `clamp(456px, 37vw, 520px)` com visor `16:9` e barra de alternância **`Enquadrado`** (zoom e centralização calculados pela caixa real do widget), **`Tela 12×6`** (proporção completa com contorno da pegada na grade) e **`ESP32-S3`** (`480×320`), além de alternador **`Padrão` ↔ `Mínimo`** para visualizar layouts compactos e adicioná-los no tamanho escolhido sem reconstruir a tabela da esquerda.
- **Tabela do Mapa reorganizada e distribuída**: tabela `gh-map-table` reestruturada com `table-layout: fixed` e larguras balanceadas (`colgroup`), ícone por tipo (`getWidgetSvgIcon` + cor semântica por onda), descrição e badge de tipo (`.gh-map-type-tag`) travados em linha única (`white-space: nowrap`), colunas `Categoria`, `Grade`, `Onda`, `ESP32-S3` e `Ação` centralizadas em cabeçalho e células (mantendo apenas `Widget` à esquerda), barra de rolagem interna estilizada (`.gh-map-wrap::-webkit-scrollbar` sem setas nativas) e remoção do teto fixo de `780px` (passando a `max(440px, calc(100vh - 266px))` + ampliação responsiva de colunas e prévia lateral até `560px` em monitores `>= 1600px`) para aproveitar toda a altura de telas grandes.
- **Cabeçalho, combo-box e barra de filtros do Mapa**: corrigida cascata de CSS (`.gh-input.gh-select-compact`), substituído o `<select>` nativo cinza do Windows por um combo-box customizado no tema Notch (`.gh-wave-combo` + popover `.gh-wave-combo-menu` com indicador colorido por onda, contador dinâmico por busca, item ativo com checkmark e fechamento ao clicar fora/`Escape`), alinhado lado a lado à busca com lupa (`34px`), adicionado botão `Limpar filtros` (`#gh-btn-map-reset`) e barra inferior de categorias (`.gh-map-cats-bar`).
- **Metadados limpos e estabilização do loop**: removidas crases literais de markdown na linha de `Origem` (`formatCatalogSourceHtml`), eliminada a transição CSS de `transform` em `.gh-map-pv-viewport` + reconstrução redundante via cache `lastMapPreviewHtml` em `rerenderMapPreviewInPlace` (corrigindo o loop de animação de entrada a cada tick de telemetria), além de preenchimento uniforme das linhas nos widgets de lista e correção de texto em PT-BR no card `Hacker News`.
- **Arquivos principais**:
  - `apps/windows/frontend/src/components/gadgets-hub-live-preview.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-sections.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-module.ts`
  - `apps/windows/frontend/src/styles/gadgets-hub-module.css`

### Gadgets Hub — Configurações por Widget (Parte 1: Fundação + Grupo 1 + Mapa interativo)
- **Motor completo de edição de opções (`17` tipos de campo)**: criado `gadgets-widget-options.ts` com renderização e binding em tempo real dentro de `Páginas › Widget selecionado` (suporta `bool`, `text`, `textarea`, `lines`, `number` com `min`/`max`/`step`, `color` com swatches + picker, `select`, `multi`, `shortcut`/`shortcuts`, `pages`, `stack-widgets` com reordenação e inclusão de camadas, `control-target` com detecção ao vivo de apps/áudio/players/monitores, além de `camera`, `ha-items`, `steam-games` e `plex-playlists`), seletor rápido de widgets no modo `Pré-visualização` e botão `Restaurar padrões`.
- **Configurações interativas direto no Mapa de Widgets**: substituídos os chips estáticos do painel lateral (`#gh-map-preview-card`) por controles editáveis em `#gh-map-pv-opts-panel` com rolagem própria (`.gh-map-pv-opts-scroll`), rascunho em `sectionsUi.mapDraftOptions` propagado para `previewOptions` em `renderSingleWidgetPreviewHtml`, botão `Restaurar padrões` (`#gh-btn-map-reset-wopts`) e aplicação automática dessas opções (`initialOptions` em `insertCatalogWidget`) ao clicar em `+ Adicionar` tanto no cartão lateral quanto na tabela do Mapa.
- **Validação segura no Core Rust**: adicionada função `sanitize_widget_options` em `crates/tokibi-core/src/gadgets_hub.rs` (`GADGETS_MAX_WIDGET_OPTIONS = 24`, `GADGETS_MAX_OPTION_VALUE_CHARS = 2_048`, chaves restritas a `[a-zA-Z0-9_-]` e remoção de caracteres de controle) documentada em `docs/seguranca/gadgets-hub.md`.
- **Grupo 1 concluído (`18` widgets: `Tempo` 11, `Clima & Céu` 5, `Layout` 2)**: completadas opções em widgets que estavam vazios (`calendar`, `progress`, `stopwatch`, `wordclock`, `weather`, `sun`, `air`, `moon`), traduzidos rótulos/escolhas no catálogo (`choices`, limites e dicas) e ligadas todas as opções diretamente na pré-visualização ao vivo (`clock`, `analog`, `worldclock`, `calendar`, `forecast`, `timer`, `countdown`, `pomodoro`, `nextup`, `stack`, `pagebuttons`, etc.).
- **Arquivos principais**:
  - `crates/tokibi-core/src/gadgets_hub.rs`
  - `docs/seguranca/gadgets-hub.md`
  - `apps/windows/frontend/src/state/gadgets-hub-catalog.ts`
  - `apps/windows/frontend/src/state/calendar-weather.ts`
  - `apps/windows/frontend/src/components/gadgets-widget-options.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-live-preview.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-sections.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-module.ts`
  - `apps/windows/frontend/src/styles/gadgets-hub-module.css`

### Gadgets Hub — Requisitos, Instalação `winget` e Links Oficiais por Widget
- **Permit-list fechada de `11` pacotes externos**: criada tabela auditada `WIDGET_DEPENDENCY_SPECS` em `crates/tokibi-core/src/gadgets_hub.rs` e contrato `GadgetsWidgetDependencyStatusV1` em `crates/tokibi-contracts/src/gadgets_hub.rs` cobrindo `GitHub CLI (GitHub.cli)`, `Claude Code (Anthropic.ClaudeCode)`, `OpenAI Codex CLI (OpenAI.Codex)`, `Ollama (Ollama.Ollama)`, `Docker Desktop (Docker.DockerDesktop)`, `OBS Studio (OBSProject.OBSStudio)`, `Discord (Discord.Discord)`, `Steam (Valve.Steam)`, `Spotify (Spotify.Spotify)`, `Plex (Plex.Plex)` e `Android Platform Tools (Google.PlatformTools)`.
- **Detecção local, instalação direta via `winget` e abertura segura de URL**: implementada sondagem em disco sem shell (`probe_single_dependency_installed` em `device_bridges.rs`, cobrindo `PATH` local, `WinGet\Links` e diretórios padrão) e comandos nomeados `probe_gadgets_widget_dependencies`, `install_gadgets_widget_dependency` (usando helper compartilhado `run_winget_exact_install` com `--exact --silent`) e `open_gadgets_dependency_url` (`open_validated_external_url` sobre URL estática HTTPS), registrados em `wallpaper.rs` e `permissions/desktop.toml`, além de fallback `WinGet\Links` em `ai_telemetry.rs` para reconhecimento imediato de `gh`/`claude`/`codex`.
- **Avisos e ação direta na interface (`Mapa 132` e `Páginas`)**: criado painel reutilizável `renderWidgetDependenciesHtml` / `bindWidgetDependenciesEvents` em `gadgets-widget-options.ts` exibindo status (`Instalado`, `Não instalado`, `Instalado · falta autenticar`), comando `winget install --id ...` com botão `Copiar`, botão **`Instalar pelo Tokibi`**, botão **`Site oficial ↗`**, orientações pós-instalação e pílulas de status (`Requer dep.` / `Pronto` / `Opcional`) nas linhas do Mapa.
- **Arquivos principais**:
  - `crates/tokibi-contracts/src/gadgets_hub.rs`
  - `crates/tokibi-core/src/gadgets_hub.rs`
  - `apps/windows/src-tauri/src/platform/windows/device_bridges.rs`
  - `apps/windows/src-tauri/src/platform/windows/ai_telemetry.rs`
  - `apps/windows/src-tauri/src/gadgets_hub_engine.rs`
  - `apps/windows/src-tauri/src/wallpaper.rs`
  - `apps/windows/src-tauri/permissions/desktop.toml`
  - `apps/windows/frontend/src/state/gadgets-hub.ts`
  - `apps/windows/frontend/src/state/gadgets-hub-catalog.ts`
  - `apps/windows/frontend/src/services/gadgets-hub.ts`
  - `apps/windows/frontend/src/components/gadgets-widget-options.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-sections.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-module.ts`
  - `apps/windows/frontend/src/styles/gadgets-hub-module.css`
  - `docs/seguranca/gadgets-hub.md`

### Gadgets Hub & Notch — Detecção Local da Steam, Mídia Híbrida e Widget `steam-playing`
- **Coletor nativo Windows Steam sem chave de API (`steam_telemetry.rs`)**: leitura segura somente em `KEY_READ` de `HKCU\Software\Valve\Steam` (`RunningAppID`, `SteamPath`), parsers de `libraryfolders.vdf`, `appmanifest_<AppID>.acf` e `localconfig.vdf` em `crates/tokibi-core/src/gadgets_hub.rs` com limites rígidos de tamanho e rejeição de caminhos UNC, além de varredura ampliada de capas locais em `appcache/librarycache/<AppID>/` (inclui subpastas com hash, prefixos `<AppID>_*` e `.png`/`.jpg` com priorização de `header`/`capsule` antes de `icon`/`logo`) reamostradas para JPEG compacto (`<= 12 KiB` em bytes / `<= 16 KiB` base64) via `transcode_image_bytes_to_jpeg_data_url` (`gadgets_media_smtc.rs`).
- **Mídia híbrida no Notch e no widget `media`**: quando nenhuma música/vídeo SMTC estiver tocando e `showSteamInMedia` (`#notch-show-steam`, padrão ligado) estiver ativo, `media_smtc.rs` publica o jogo aberto (`activityKind: "game"`) com capa e cronômetro de sessão na cápsula e popover do Notch (`notch-media.ts`, `notch-settings.ts`, `tokibi-top-notch-preview.html`) e no widget `Tocando agora` (Desktop, Mobile e ESP32-S3).
- **Novo widget `steam-playing` ("Jogando agora · Steam"), `steam-library`, `steam` ("Amigos do Steam") e `steam-activity` ("Atividade de amigos do Steam")**: catálogo ampliado para `133` widgets (`WIDGET_CATALOG_META`), renderização dedicada nos widgets Desktop (`gadgets-hub-live-preview.ts`) e Mobile (`apps/mobile/src/main.ts`) colocando o jogo em execução como painel hero dominante (`flex:1`) com capa ampla (`114×66` px) + fundo translúcido desfocado, `#AppID`, cronômetro de sessão, horas totais, tamanho em disco, barra HUD gamer com telemetria ao vivo (`GPU · VRAM`, `CPU · °C`, `RAM` e `Rede/Ping`) e prateleira compacta em 2 colunas no rodapé para os títulos recentes (`Pronto`); `steam` e `steam-activity` redesenhados com avatares de status, miniaturas de capa reaproveitadas do cache local quando há correspondência, selo `Prévia Web API`, timeline de alertas e novas opções configuráveis (`sort`, `showCover`, `showStatusChip`, `events`, `showTimestamps`, `compact`) em `gadgets-hub-catalog.ts`, além de abertura opcional validada por manifesto local (`launch_gadgets_steam_game` via `steam://rungameid/<u32>`) e suporte no framebuffer `ESP32-S3` (`crates/tokibi-core/src/esp32_rgb565.rs`).
- **Arquivos principais**:
  - `crates/tokibi-contracts/src/gadgets_hub.rs`
  - `crates/tokibi-core/src/gadgets_hub.rs`
  - `crates/tokibi-core/src/esp32_rgb565.rs`
  - `apps/windows/src-tauri/src/platform/windows/steam_telemetry.rs`
  - `apps/windows/src-tauri/src/platform/windows/gadgets_media_smtc.rs`
  - `apps/windows/src-tauri/src/gadgets_hub_engine.rs`
  - `apps/windows/src-tauri/src/media_smtc.rs`
  - `apps/windows/src-tauri/src/top_notch.rs`
  - `apps/windows/src-tauri/src/lib.rs`
  - `apps/windows/src-tauri/src/wallpaper.rs`
  - `apps/windows/src-tauri/permissions/desktop.toml`
  - `apps/windows/frontend/index.html`
  - `apps/windows/frontend/src/notch-media.ts`
  - `apps/windows/frontend/src/notch-settings.ts`
  - `previews/tokibi-notch/tokibi-top-notch-preview.html`
  - `apps/windows/frontend/src/state/gadgets-hub.ts`
  - `apps/windows/frontend/src/state/gadgets-hub-catalog.ts`
  - `apps/windows/frontend/src/services/gadgets-hub.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-live-preview.ts`
  - `apps/windows/frontend/src/components/gadgets-hub-module.ts`
  - `apps/mobile/src/main.ts`
  - `apps/android/app/src/main/assets/mobile/mobile.js`
  - `apps/windows/src-tauri/generated-mobile/mobile.js`
  - `docs/seguranca/gadgets-hub.md`

### Plano arquitetural e prévia interativa — ESP32-S3 Deck (`agents-deck` + Tamagotchi 3D + Gadgets)
- **Documento de arquitetura e guia Tripo3D.ai + Blender**: criado [`docs/esp32-s3-agents-deck-tamagotchi.md`](docs/esp32-s3-agents-deck-tamagotchi.md) detalhando o encaixe do `brushknight/agents-deck` sobre os módulos existentes no `tokibi-desktop` (`ai_telemetry.rs`, `agent.rs`, `gadgets_hub_engine.rs`, `esp32_rgb565.rs`, `device_bridges.rs`), a adição da 6ª aba principal (`#tab-esp32-deck`), a migração do firmware `ES3C35P` e do flasher do `tokibi-dock-ai` com `Esp32PortCoordinator` e protocolo bidirecional `TKB2`, além de guia completo para iniciantes do pipeline `Tripo3D.ai -> Blender -> Three.js (.glb) + microSD (.tkb)`.
- **Prévia HTML interativa**: criado [`previews/esp32-agents-deck/esp32-agents-deck-preview.html`](previews/esp32-agents-deck/esp32-agents-deck-preview.html) com recorte transparente do Companion 3D em `previews/esp32-agents-deck/assets/companion-tripo3d.png`, diagrama SVG clicável, shell no tema Notch com as 6 abas e emulador interativo da placa `ES3C35P (480×320)` com retorno simulado `ESP32 → PC`.
- **Arquivos atualizados**:
  - `docs/esp32-s3-agents-deck-tamagotchi.md`
  - `docs/README.md`
  - `previews/esp32-agents-deck/esp32-agents-deck-preview.html`
  - `previews/esp32-agents-deck/assets/companion-tripo3d.png`
  - `previews/README.md`
- **Verificações da entrega**: sintaxe do script embutido validada com `node` (`JS syntax OK, chars: 25490`) e imagem recortada conferida via leitura; inspeção visual no navegador ficou pendente porque o `chrome_devtools` não encontrou `DevToolsActivePort` ativo no ambiente.

### Migração da documentação `agents-deck` para PT-BR (`docs/referencias/agents-deck-esp32-s3/`)
- **Tradução integral para PT-BR**: migrados os manuais de `H:\.Projetos\agents-deck-main\agents-deck-main\docs` (e `README.md`) para [`docs/referencias/agents-deck-esp32-s3/`](docs/referencias/agents-deck-esp32-s3/README.md), cobrindo `README.md`, `dispositivos.md`, `funcionalidades.md`, `poses-dos-pets.md`, `gravacao-firmware.md`, `instalacao.md`, `protocolo-api.md`, `mcp.md`, `harnesses.md`, `app-celular.md`, `releases.md`, `roadmap.md`, `link/protocolo-deck-link.md` e `link/novo-dispositivo.md`.
- **Referências visuais preservadas localmente**: copiadas as `61` imagens oficiais de `docs/images/` (incluindo `devices/*.png`, `critters-v2.png`, `grow-stages-v1.png`, `web-board-v5.png`, `web-needs-you-v5.png`, `panel-*.png` e `settings-*.png`) para `docs/referencias/agents-deck-esp32-s3/images/` com links relativos atualizados nos documentos.
- **Índices atualizados**: referenciados em `docs/README.md` e `docs/esp32-s3-agents-deck-tamagotchi.md`.

### Documentação persistente e fluxo de commit
- Criado `dev_diary.md` na raiz do repositório e atualizados `AGENTS.md`, `handoff.md` e `dev_diary.md` para definir o `dev_diary.md` como fonte oficial na geração de mensagens de commit (em vez de `handoff.md`).

### O que foi conferido
- `cargo test --manifest-path crates/tokibi-core/Cargo.toml gadgets_hub` — `9 passed; 0 failed` (inclui `parsers_steam_locais_extraem_bibliotecas_manifestos_e_horas` e contagem `133`).
- `cargo check --manifest-path apps/windows/src-tauri/Cargo.toml` — passou sem warnings (`exit 0`).
- `npm --prefix apps/windows run build` (`tsc --noEmit && vite build`) — passou (`exit 0`, `503` módulos transformados em `2.21s`).
- `npx --prefix apps/windows tsc -p apps/mobile/tsconfig.json --noEmit` — passou (`exit 0`).
- `node apps/mobile/build-mobile.mjs` — bundle Mobile atualizado (`TOKIBI_MOBILE_BUNDLE_BUILT`).
- `gradle.bat --project-dir apps\android --no-daemon assembleDebug` — `BUILD SUCCESSFUL in 14s` (`versionCode = 14` / `0.1.7`, `1.302.670` bytes) + `adb -s ZF523PFLP8 install -r apps\windows\src-tauri\resources\tokibi-companion.apk` (`Success`).
- `git diff --check` — passou (`exit 0`).
