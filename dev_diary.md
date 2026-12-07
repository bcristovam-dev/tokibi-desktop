# Diário de Desenvolvimento — Tokibi Desktop

Registro cronológico persistente das alterações diárias da aplicação (mais recentes primeiro).

## Regras de manutenção

- **Persistência contínua**: toda sessão que alterar código, recursos, builds ou documentação técnica deve registrar ou atualizar a entrada da data correspondente (`## AAAA-MM-DD`) neste arquivo antes de concluir a entrega.
- **Formato objetivo**: agrupar por frente de trabalho com resumo do que mudou, arquivos principais impactados, decisões relevantes e checks realmente executados após a última edição.
- **Fidelidade**: registrar apenas comportamento implementado, arquivos tocados e comandos verificados nesta sessão ou em histórico Git confirmado.
- **Fonte oficial para commits**: utilize as seções deste `dev_diary.md` (em conjunto com o estado real do Git) como referência principal para gerar mensagens de commit, no lugar de `handoff.md`.
- **Uso conjunto com o handoff**: consulte [`handoff.md`](handoff.md) para contexto rápido de continuidade e `dev_diary.md` para o histórico diário completo e redação de commits.

---

## 2026-12-07

### Marco base no Git
- Commit `e0de8a9` (`feat(windows): integre Gadgets Hub, Android companion, Windows-Use e mídia unificada`), sucedendo `55f82ee` (`2026-12-06`).

### Pareamento USB Android e Companion `0.1.6`
- **Fluxo USB guiado em 1 clique**: checklist em 4 etapas no Gadgets Hub (Driver ADB no PC, Cabo USB & Depuração USB, App Tokibi Companion e Túnel USB local), instalação do `platform-tools` via `winget.exe`, auto-detecção USB e sincronização via `sync_gadgets_adb_device` com fallback automático para conflito de assinatura (`install_apk_with_signature_fallback`).
- **Correção de autenticação em loopback (`127.0.0.1`)**: `webhook_server.rs`, `MainActivity.kt` e `apps/mobile/src/main.ts` alinhados para não enviar nem exigir Bearer token obsoleto em conexões locais via túnel USB ADB.
- **Build Companion `0.1.6`**: bundle mobile gerado (`apps/mobile/src/main.ts` -> `apps/android/app/src/main/assets/mobile/mobile.js` e `apps/windows/src-tauri/generated-mobile/mobile.js`), versão atualizada em `apps/android/app/build.gradle.kts` (`versionCode = 13`) e APK empacotado em `apps/windows/src-tauri/resources/tokibi-companion.apk`.
- **Arquivos principais**:
  - `apps/windows/src-tauri/src/platform/windows/device_bridges.rs`
  - `apps/windows/src-tauri/src/platform/windows/webhook_server.rs`
  - `apps/windows/src-tauri/src/gadgets_hub_engine.rs`
  - `apps/windows/src-tauri/src/wallpaper.rs`
  - `apps/windows/src-tauri/permissions/desktop.toml`
  - `apps/windows/frontend/src/services/gadgets-hub.ts`
  - `apps/android/app/src/main/java/com/tokibi/companion/MainActivity.kt`
  - `apps/mobile/src/main.ts`
  - `docs/seguranca/gadgets-hub.md`

### Gadgets Hub — Paleta Notch, organização de telas e correções de UI
- **Paleta padrão Notch**: tokens visuais do Gadgets Hub alinhados ao tema Notch (`--frame: #080809`, `--surface: #111113`, `--surface-raised: #19191c`, `--line: #2c2b2e`, `--text: #f1ede6`, `--muted: #afabb2`, `--accent: #e2bd83`) em `gadgets-hub-module.css`.
- **Reorganização estrutural e janela**: janela mínima ajustada para `1280×1020` em `tauri.conf.json`; melhoria da distribuição em duas colunas em `Geral › Dispositivos` (cards `Android via Cabo USB`, `Bridge ESP32-S3`, subcard colapsável `Opções avançadas` e `Dispositivos Registrados & Permissões`), além de atualização in-place sem perda de foco durante eventos de telemetria/clima.
- **Correções de layout e sliders**: corrigido colapso vertical das linhas de adaptadores em `Ping & Rede` (layout flex vertical com altura mínima) e sincronização exata de `--range-fill` nos controles deslizantes (`syncRangeFill` / `syncAllRangeFills` e evento delegado de `input`).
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

### Documentação persistente e fluxo de commit
- Criado `dev_diary.md` na raiz do repositório e atualizados `AGENTS.md`, `handoff.md` e `dev_diary.md` para definir o `dev_diary.md` como fonte oficial na geração de mensagens de commit (em vez de `handoff.md`).

### O que foi conferido
- `cargo test --manifest-path crates/tokibi-core/Cargo.toml gadgets_hub` — `8 passed; 0 failed` (`permit_list_dependencias_widgets_valida_ids_e_urls_https` e `opcoes_de_widget_sanitizam_chaves_invalidas_e_preservam_textos_longos` incluídos).
- `cargo check --manifest-path apps/windows/src-tauri/Cargo.toml` — passou (`exit 0`, `0.44s` após todas as edições Rust).
- `npm --prefix apps/windows run build` (`tsc --noEmit && vite build`) — passou (`exit 0`, `503` módulos transformados em `8.59s`).
- Build do Companion Android (`node apps\mobile\build-mobile.mjs` + Gradle `assembleDebug`) — APK `0.1.6` gerado e atualizado em `apps/windows/src-tauri/resources/tokibi-companion.apk`.
- `git diff --check` — passou (`exit 0`).
