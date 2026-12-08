# Plano Completo — Tokibi ESP32-S3 Deck (`agents-deck` + Gadgets `12×6` + Tamagotchi 3D `Tripo3D.ai` & `Blender`)

- **Data:** 07/12/2026
- **Alvo principal:** `tokibi-desktop` (`apps/windows`, `crates/tokibi-contracts`, `crates/tokibi-core`) + migração do firmware `tokibi-gadgets-es3c35p` e do fluxo de instalação/flasher que estavam em `tokibi-dock-ai` / `tokibi-dock`
- **Hardware alvo:** Placa **ESP32-S3 (`ES3C35P` 3,5″ `480×320` IPS QSPI 80 MHz, Touch I²C `0x55`, 16 MB Flash, 8 MB PSRAM Octal, microSD, LED `WS2812B`, Áudio `ES8311`)**
- **Referência externa estudada:** [`brushknight/agents-deck`](https://github.com/brushknight/agents-deck) (documentação traduzida e imagens preservadas localmente em [docs/referencias/agents-deck-esp32-s3/README.md](referencias/agents-deck-esp32-s3/README.md))
- **Prévia interativa:** [previews/esp32-agents-deck/esp32-agents-deck-preview.html](../previews/esp32-agents-deck/esp32-agents-deck-preview.html)

---

## 1. Visão Geral: O que já temos vs. o que vamos construir e migrar

Antes de escrever código novo, precisamos mapear exatamente o que já funciona no `tokibi-desktop`, o que vamos trazer do `tokibi-dock-ai` e o que vamos adaptar do `brushknight/agents-deck`:

| Camada | Já existe hoje no `tokibi-desktop` | O que trazer do `tokibi-dock-ai` / `tokibi-dock` | O que adaptar do `agents-deck` + construir novo |
| --- | --- | --- | --- |
| **Menu Principal Desktop** | `5` abas em `apps/windows/frontend/index.html` (`Ambientes`, `Barra de Tarefas`, `Widgets`, `Gadgets`, `Notch`) + botão `Ajustes` (`#window-settings`). | Conceito de shell integrado em `frame.css` + tokens Notch (`#080809`, `#111113`, `#e2bd83`, `#f1ede6`). | Adicionar a **6ª aba `#tab-esp32-deck`** (`ESP32 Deck`) com painel `#view-esp32-deck` e `4` sub-abas internas. |
| **Coleta de Agentes de IA** | `ai_telemetry.rs` (lê `~/.codex/sessions`, `~/.claude/projects`, `~/.claude.json`, `~/.gemini/antigravity` e recebe `POST /api/ai/hook` + `--agent-hook`), além de `agent.rs` (`Windows-Use` + `agent_confirm_step`). | — | Unificar sessões em uma máquina de estados estilo `agents-deck` (`Thinking`, `Reading`, `Editing`, `Running`, `NeedsYou`, `Done`, `Idle`) + fila de aprovação acionável pelo ESP32-S3. |
| **Ponte com `Gadgets 12×6`** | `gadgets_hub_engine.rs`, `gadgets-hub-module.ts`, `esp32_rgb565.rs` (`TKB1` `480×320 RGB565` e `0x03 STATE_JSON`), `device_bridges.rs` (`COMx` via `SERIALCOMM` + `CreateFileW` + TCP LAN). | Estrutura de telas `Do PC` / `Foco` já testada no hardware físico. | Evoluir o protocolo de `TKB1` (unidirecional) para **`TKB2` (bidirecional)** para levar **Agentes + Tamagotchi + Gadgets** no mesmo cabo/Wi-Fi e receber cliques de volta. |
| **Firmware `ESP32-S3`** | Apenas o lado PC (`push_gadgets_esp32_frame` em `gadgets_hub_engine.rs` e `device_bridges.rs`). | Firmware completo em `tokibi-dock-ai/firmware/tokibi-gadgets-es3c35p/` (`ESP-IDF 5.4.5`, LVGL `8.4.0`, `esp_lcd_st77922` QSPI 80 MHz `partial` DMA a `62,442 FPS`, Touch `0x55`, boot `tokibi_boot.tkb`). | Migrar `firmware/tokibi-gadgets-es3c35p/` para `tokibi-desktop/firmware/es3c35p-deck/`, adicionar receptor/transmissor `TKB2`, telas **Tamagotchi**, **Agents**, **Do PC** e **Ajustes**, leitura de `.tkb` no **microSD**, LED `WS2812B` e áudio `ES8311`. |
| **Flasher / Instalador de Firmware** | Sondagem `COMx` e instalação segura via `winget` (`run_winget_exact_install` em `device_bridges.rs`). | Fluxos manuais de `idf.py` / `esptool` testados no `tokibi-dock`. | Criar `esp32_flasher_adapter.rs` em Rust com mutex único da porta `COMx`, backup da flash (`16 MB`), verificação `SHA-256` e execução sem shell livre (`espflash.exe`/`esptool.exe` allowlisted). |
| **Companion 3D / Tamagotchi** | Modelo 3D já gerado pelo usuário no **Tripo3D.ai** (Multi-view, Smart Topology, Smart UV, Texture & PBR). | Experimento anterior com sprites 2D (`tokibi_maguinho` / `hub_idle.idx4`). | Rig + `8` animações NLA + diorama no **Blender 4.x**, exportando `.glb` (Three.js 60 FPS no `tokibi-desktop`) e pacotes `.tkb` (`RGB565 + zlib`) para o **microSD** da ES3C35P. |

---

## 2. Como o `brushknight/agents-deck` se encaixa no `tokibi-desktop`

No projeto original [`brushknight/agents-deck`](https://github.com/brushknight/agents-deck), o ecossistema funciona assim:
1. Um daemon local em Go (`agentctl`) observa ferramentas de código (Claude Code, Codex CLI, etc.) via hooks e sessões locais.
2. Ele traduz cada sessão em um **tile visual com um bichinho animado ("critter" / Tamagotchi)** mostrando o que o agente está fazendo (*pensando, lendo, editando, rodando comando, aguardando você*).
3. Quando um agente pede permissão ou entrada do usuário (`Needs You`), o hardware ESP32-S3 conectado via protocolo **Deck Link** (`proto/agentsdeck/link/v1/link.proto`, USB Serial / BLE / Wi-Fi TLS) acende o alerta e permite aprovar ou responder direto na tela touch.

### Decisão de arquitetura: adaptar o conceito em Rust dentro do Tokibi (não rodar `agentctl` Go em paralelo)

| Motivo | Explicação prática |
| --- | --- |
| **1. Evitar dois monitores disputando os mesmos arquivos** | O `tokibi-desktop` já tem `ai_telemetry.rs` lendo `~/.codex/sessions`, `~/.claude/projects`, `~/.gemini/antigravity` e recebendo `POST /api/ai/hook`, além de `agent.rs` (`Windows-Use`). Rodar um daemon Go separado duplicaria hooks e conflitaria na leitura. |
| **2. Porta USB única na ES3C35P** | O chip `usb_serial_jtag` da placa (`COMx`) aceita apenas um processo dono por vez no Windows. Se o `Gadgets` envia CPU/Música/Pomodoro e o `agents-deck` envia status dos agentes, ambos precisam viajar pelo **mesmo canal `TKB2`** gerenciado pelo Core Rust. |
| **3. Segurança (`desktop-security`)** | O `tokibi-desktop` proíbe comandos livres vindos de dispositivos externos. No modelo integrado, o ESP32-S3 nunca envia shell ou caminhos de arquivo: ele envia apenas enums fechadas (`ticketId` + `allow_once | allow_always | deny`, ou `shortcutId` já cadastrado no PC). |

### Fluxo unificado no `tokibi-desktop`

```text
[Claude Code / Codex / Antigravity / Hooks] ──▶ ai_telemetry.rs (já existe)
[Tarefas Windows-Use / Notch]               ──▶ agent.rs (já existe)
[Gadgets 12×6 / SMTC / CPU / Foco / Clima]  ──▶ gadgets_hub_engine.rs (já existe)
                                                        │
                                                        ▼
                                     Esp32DeckCoordinator (NOVO · tokibi-core + src-tauri)
                                     ├─ Máquina de Estados Tamagotchi (humor, foco, XP, animação)
                                     ├─ Tiles estilo agents-deck (máx. 6 agentes + fila Needs You)
                                     └─ Ponte Gadgets 12×6 + Mutex único da COMx (Bridge / Flasher)
                                                        │
                       ┌────────────────────────────────┴────────────────────────────────┐
                       ▼                                                                 ▼
     6ª Aba `#tab-esp32-deck` no `tokibi-desktop`                       Placa Física ES3C35P (480×320)
     • Palco 3D WebGL (Three.js + .glb do Blender)                      • Tamagotchi 3D pré-renderizado (.tkb no microSD)
     • Board Agents-Deck + Aprovação Needs You                          • Tiles Agents-Deck + Segurar 0,6s p/ Aprovar
     • Ponte Gadgets (Híbrido / Deck / 12×6 / Zen)                      • Aba Do PC (Gadgets) + LED WS2812B + Chime ES8311
     • Estúdio Tripo3D/Blender + Flasher Seguro                         • Retorno bidirecional TKB2 → Core Rust
```

---

## 3. A nova 6ª opção no Menu Principal (`#tab-esp32-deck`)

Em `apps/windows/frontend/index.html`, a faixa `.module-nav-track` possui hoje 5 abas (`Ambientes`, `Barra de Tarefas`, `Widgets`, `Gadgets`, `Notch`). Vamos adicionar a **6ª aba**:

- **Botão na barra:** `<button class="module-tab" type="button" id="tab-esp32-deck" aria-controls="view-esp32-deck" data-view="esp32-deck">ESP32 Deck</button>`
- **Painel:** `<section class="module-view app-module-view" id="view-esp32-deck" role="region" aria-labelledby="tab-esp32-deck" hidden>`
- **Identidade visual:** segue os mesmos tokens do tema Notch (`--frame: #080809`, `--surface: #111113`, `--surface-raised: #19191c`, `--line: #2c2b2e`, `--text: #f1ede6`, `--accent: #e2bd83`) definidos em `apps/windows/frontend/src/styles/frame.css` e `gadgets-hub-module.css`, com acentos semânticos apenas para status ao vivo (verde esmeralda para agente trabalhando, âmbar para `Needs You`, azul para descanso/pensamento, vermelho para erro/desconectado).

### As 4 sub-abas internas de `ESP32 Deck`

1. **`Tamagotchi & Agents-Deck` (Principal):**
   - **Palco 3D ao vivo (Three.js):** carrega o `.glb` do seu Companion do Tripo3D/Blender em `<canvas>` local (sem CDN externa), com iluminação responsiva ao estado dos agentes e clique direto para interação (*carinho*).
   - **Vitais do Tamagotchi:** barras de **Humor** (`0–100%`), **Energia de Foco** (`0–100%`), **Vínculo / Nível** (`XP`) e botões rápidos (*Carinho*, *Iniciar Foco 25m*, *Celebrar*).
   - **Board `Agents-Deck`:** cartões para cada agente detectado (`Claude Code`, `Codex CLI`, `Antigravity`, `Windows-Use`), mostrando projeto, uso de contexto (`%`), ferramenta atual e destaque âmbar nos pedidos **`Needs You`** com botões *Permitir 1×*, *Sempre* e *Negar*.
   - **Espelho ao vivo da ES3C35P (`480×320`):** mostra na lateral o que está na placa física naquele segundo, incluindo estado do LED `WS2812B` e atalho para trocar a tela da placa.
2. **`Ponte Gadgets (12×6)`:**
   - **4 Modos de Exibição na Placa:**
     - *Híbrido (Padrão):* metade esquerda com o Companion 3D animado + metade direita com os 2 principais agentes / player de música + barra inferior de navegação;
     - *Agents-Deck Full:* até 4–6 tiles de agentes com área ampla de toque para aprovar/negar prompts;
     - *Gadgets `12×6` ("Do PC"):* exibe diretamente a página configurada na aba `Gadgets` (CPU/RAM, Pomodoro, Música SMTC, Clima, Atalhos);
     - *Modo Zen / Mesa:* Companion 3D ocupando os `480×320` px completos com relógio discreto e iluminação calma.
   - **Sinais sincronizados:** checkboxes para habilitar/pausar envio de `CPU/RAM`, `Música SMTC`, `Pomodoro bidirecional`, `Alertas LED WS2812B` e `Chime ES8311`.
3. **`Estúdio Tripo3D + Blender`:**
   - Importador do `.glb` exportado do Blender para `AppLocalData/com.tokibi.desktop/esp32-deck/companions/`.
   - **Validador automático de animações:** verifica se o `.glb` contém as `8` ações NLA esperadas e permite testar cada uma com 1 clique no palco WebGL.
   - **Gerador de pacote para microSD (`Bake ESP32-S3`):** chama o Blender em modo headless (`blender -b ... -P tools/bake_blender_es3c35p.py`) para gerar os arquivos `.tkb` (`224×240` e `480×320`) e transferi-los ao microSD da placa (ou salvar em pasta para copiar ao cartão).
4. **`Firmware & Flash (ex-tokibi-dock)`:**
   - Detecção automática da placa pela porta `COMx` (`VID 0x303A` Espressif USB-JTAG/Serial) ou IP Wi-Fi LAN.
   - **Flasher seguro em 1 clique:** libera a porta `COMx` da bridge de streaming, faz backup opcional dos `16 MB` da flash, valida o `SHA-256` do firmware embutido (`tokibi-deck-es3c35p-v2.0.bin`), grava em `921600 baud` com barra de progresso e reabre o canal `TKB2`.
   - **Console Serial redigido:** mostra eventos de diagnóstico (`TKB2`, FPS, PSRAM livre, erros de CRC) sem expor prompts ou tokens.

---

## 4. Mecânica de Tamagotchi ligada aos Agentes + Gadgets

O Companion não é um enfeite passivo: ele traduz em comportamento visual, luz e som o que está acontecendo no seu ambiente de trabalho:

| Prioridade | Gatilho (`ai_telemetry.rs` + `gadgets_hub_engine.rs` + Toque) | Estado / Ação NLA | Efeito no Diorama & Texto | LED `WS2812B` | Som `ES8311` |
| --- | --- | --- | --- | --- | --- |
| **1 (Máxima)** | Qualquer agente ou Windows-Use aguardando aprovação (`waiting` / `NeedsYou`) | `needs_you_alert` | Acena rápido apontando para um ícone de atenção âmbar | **Âmbar pulsante** | Chime duplo de atenção |
| **2** | Erro de agente (`error`) ou cota >= `90%` | `warning_tired` | Postura cansada, folhas levemente caídas | Vermelho suave lento | Alerta grave curto |
| **3** | Ticket aprovado, tarefa concluída ou ciclo Pomodoro finalizado (`4s`) | `celebrating_levelup` | Pulo alegre + brilho dourado + `+25 XP` | Flash dourado `2×` | Fanfarra curta |
| **4** | Toque físico no Companion (no Desktop ou na tela da ES3C35P) (`3s`) | `pet_happy` | Sorriso, coração/folhas subindo, `+5 Humor` | Menta brilhante | Chime alegre |
| **5** | Agente(s) editando código / rodando testes (`working`) | `coding_typing` | Postura concentrada manipulando runa/cristal verde | Esmeralda estável | Tick sutil opcional |
| **6** | Agente(s) raciocinando / lendo contexto (`thinking`) | `thinking_orb` | Observando esfera luminosa flutuante | Ciano suave | Silencioso |
| **7** | Música tocando no Windows (`SMTC` ativo) e sem alerta | `dancing_music` | Balanço rítmico da cabeça e braços | Azul/Ciano ritmo | Silenciado (PC toca) |
| **8** | Sessão aberta, mas tudo calmo | `idle_breathing` | Respiração suave, piscar de olhos, leve balanço das folhas | Esmeralda `20%` | Silencioso |
| **9 (Mínima)** | Sem atividade por > `5 min` ou modo noturno | `sleeping_rest` | Sentado descansando junto à fogueira baixa (`Zzz...`) | Índigo `8%` | Silencioso |

---

## 5. Evolução do Protocolo `TKB1` → `TKB2` e Segurança (`desktop-security`)

Hoje, `crates/tokibi-core/src/esp32_rgb565.rs` define `TKB1`:
- Cabeçalho de `19` bytes: `b"TKB1"` (`4B`) + `pkt_type` (`1B`: `0x01 RGB565_FULL`, `0x03 STATE_JSON`) + `width` (`2B`) + `height` (`2B`) + `outfit` (`1B`) + `anim` (`1B`) + `payload_len` (`4B`) + `crc32` (`4B`).
- No firmware atual (`dock_receiver.cpp`), ele apenas **recebe** pacotes até `4096` bytes (`bounded_json` com profundidade `<= 6`) e não envia cliques de volta para o PC.

### Como evoluir sem quebrar o que já existe (`TKB2`)

1. **Compatibilidade:** manter `TKB1` funcionando para quadros legados e adicionar cabeçalho `TKB2` (`19` bytes: `b"TKB2"` + `msg_type` `1B` + `flags` `2B` + `seq` `4B` + `payload_len` `4B` + `crc32` `4B`) com leitura contínua em thread dedicada no `device_bridges.rs`.
2. **Mensagens `PC → ESP32-S3`:**
   - `0x10 DECK_SNAPSHOT`: estado do Tamagotchi (`animState`, `mood`, `energy`, `level`, `xp`) + lista resumida de até `6` agentes (`id`, `provider`, `project`, `status`, `contextPct`, `ticketId`, `summary` sanitizado em <= `64` chars).
   - `0x11 GADGETS_SUMMARY`: resumo de CPU/RAM, música SMTC, clima e Pomodoro (mesmos limites de `<= 4096` bytes e profundidade `<= 6`).
   - `0x12 DEVICE_CONFIG`: modo (`hybrid | agents | gadgets | zen`), brilho do display (`0–100`), brilho LED `WS2812B`, volume `ES8311` (`0–100`), tempo para sono.
   - `0x20 ASSET_CHUNK`: envio fatiado (`4 KiB` por bloco com `offset` e `CRC-32`) para gravar pacotes `.tkb` no **microSD** sem precisar tirar o cartão da placa!
3. **Mensagens `ESP32-S3 → PC` (Novo canal de retorno):**
   - `0x80 HEARTBEAT_ACK`: confirma `seq` recebido, informa tela ativa, memória PSRAM livre e status do microSD.
   - `0x81 AGENT_ACTION`: `{ "ticketId": "...", "decision": "allow_once" | "deny" }`.
   - `0x82 TAMAGOTCHI_INTERACT`: `{ "action": "pet" | "toggle_focus" | "celebrate" }`.
   - `0x83 GADGETS_CONTROL`: `{ "action": "media_play_pause" | "media_next" | "goto_page" | "shortcut", "targetId": "..." }`.

### Controles obrigatórios de segurança (`skills/tokibi-desktop-security`)

- **Sem shell ou texto livre vindo da placa:** toda mensagem `ESP32 → PC` é desserializada na enum fechada `Esp32InboundCommandV1` em `tokibi-core`. O ESP32 nunca envia comandos de terminal, URLs arbitrárias ou caminhos de arquivo.
- **Proteção contra aprovação acidental (`Needs You`):** na tela touch da ES3C35P, o botão `✓ Permitir` exige **segurar por `0,6s` (barra de preenchimento no botão LVGL) ou toque duplo confirmando** — evita que um toque sem querer na mesa aprove um comando destrutivo.
- **Expiração e validação no Core:** `ticketId` só é aceito se existir na fila ativa e dentro do TTL (`10 min`); `shortcut` só roda se o `targetId` existir na allowlist de `Gadgets`.
- **Coordenação única da porta `COMx`:** `Esp32PortCoordinator` detém um `Mutex` exclusivo sobre a porta serial. Ao iniciar *Gravar Firmware* ou *Monitor Serial*, o streaming `TKB2` pausa e fecha o handle `CreateFileW` antes de invocar o `espflash.exe`/`esptool.exe` allowlisted (sem `cmd.exe`), garantindo zero conflito de acesso negado no Windows.
- **Logs redigidos e capability restrita:** comandos IPC novos ficam restritos à janela `main` em `permissions/desktop.toml` e `capabilities/main-window.json`, e o log serial registra apenas metadados/códigos fechados (nunca prompts ou segredos).

---

## 6. Guia Completo para Iniciantes: `Tripo3D.ai` → `Blender` → `Desktop 3D` + `ESP32-S3`

Você já fez a parte mais difícil no **Tripo3D.ai** (conforme sua captura de tela): gerou as 4 vistas (`Front`, `Right`, `Left`, `Back`), passou pela **Malha de topologia Smart**, **Smart UV**, **Geração de textura** e **PBR**! Abaixo está o guia passo a passo sem pular nenhuma etapa, pensado para quem está abrindo o Blender pela primeira vez.

### Dicionário rápido antes de começar (para não se perder nos termos)

- **Malha (Mesh):** é a "casca" 3D formada por triângulos ou quadrados (vértices, arestas e faces).
- **UV / Textura PBR:** é a "roupa/pintura" 2D embrulhada em volta da malha (cor base, brilho metálico dos braceletes dourados, rugosidade das folhas).
- **Rig / Armature (Esqueleto):** são os "ossos" virtuais colocados dentro do boneco para você conseguir dobrar braços, pernas, cabeça e tronco.
- **Weight Paint (Pintura de Peso):** define *quanto* cada osso puxa cada parte da malha (ex.: quando o osso do braço esquerdo sobe, ele não deve puxar as folhas da perna junto).
- **Shape Keys (Chaves de Forma):** mini-deformações salvas na malha, perfeitas para expressões faciais (piscar olhos, abrir sorriso, boca de surpresa no `Needs You`).
- **NLA Track (Non-Linear Animation):** é como uma "faixa/clipe" nomeado dentro do Blender. Em vez de fazer um filme único de 10 minutos, você cria 8 clipes curtos e independentes (`idle_breathing`, `needs_you_alert`, etc.) no mesmo arquivo `.blend`!
- **Bake para ESP32-S3:** como o ESP32-S3 não tem placa de vídeo 3D para rodar Three.js, o Blender "fotografa" (renderiza) cada quadro da sua animação 3D em alta qualidade e um script Python converte esses quadros em um arquivo compacto `.tkb` para o microSD da placa.

---

### Passo 1 — Finalizando e exportando no `Tripo3D.ai`

Na sua tela atual do **Tripo Studio**:

1. **Verifique a pose e a contagem de polígonos:**
   - Clique no nó **Malha de topologia Smart** e confira se você ativou a opção de **Quad / Smart Low-Poly** (ideal entre **10.000 e 25.000 faces/triângulos**). Modelos muito pesados (`> 100k`) deixam o app Desktop pesado sem melhorar o visual no card do Tamagotchi.
   - Se o Tripo3D permitir gerar ou ajustar em **A-Pose** (braços levemente abertos a 45°) ou **T-Pose**, isso facilita muito na hora de colocar ossos! (Se já estiver na pose levemente aberta da sua imagem, também funciona muito bem!).
2. **Use o recurso de Auto-Rigging do próprio Tripo3D (se disponível na sua assinatura):**
   - Como você tem assinatura paga do Tripo Studio, procure o nó/aba **Rig / Animate** dentro do próprio Tripo3D antes de exportar.
   - Se o Tripo3D gerar o esqueleto bípede automático limpo para o personagem, você já economiza horas no Blender! Teste uma animação básica lá (como *Idle* ou *Wave*) para ver se as folhas dos ombros e a saia de folhas não rasgam muito ao levantar os braços.
3. **Como levar do Tripo3D para o Blender (2 caminhos):**
   - **Caminho A — Usando o `DCC Bridge` (botão no topo direito da sua captura!):**
     1. Clique em **DCC Bridge** no Tripo Studio e baixe o arquivo `.zip` do plugin oficial **Tripo Bridge** para Blender.
     2. Abra o **Blender 4.x** (recomendado 4.2 LTS ou 4.3+). Vá em `Edit > Preferences > Add-ons > Install from Disk` (ou setinha no topo direito em Blender 4.2+) e selecione o `.zip` (sem descompactar!).
     3. Marque a caixinha do **Tripo Bridge** para ativar. Na tela 3D do Blender, aperte a tecla **`N`** para abrir o painel lateral, clique na aba **Tripo Bridge** e confira se aparece *"Server running"*.
     4. Volte ao navegador no Tripo Studio, selecione o último nó (**PBR** ou **Rigged**), clique em **DCC Bridge** e marque **Include Rig** / **Include Animation** (se tiver riggado lá) e clique em **Send to DCC**. O modelo aparece instantaneamente no Blender com todas as texturas PBR ligadas!
   - **Caminho B — Exportação manual (`.glb` ou `.fbx`):**
     - Se o Bridge falhar ou fechar conexão, clique em **Export** no Tripo Studio:
       - Escolha **`.glb`** se exportou apenas a malha + PBR (ou para importar direto com texturas embutidas no Blender via `File > Import > glTF 2.0 (.glb/.gltf)`).
       - Escolha **`.fbx`** se você já aplicou o Auto-Rig do Tripo3D (FBX costuma preservar melhor hierarquia de ossos e pesos para edição em DCC).

---

### Passo 2 — Organizando a cena no `Blender 4.x`

Com o personagem dentro do Blender:

1. **Limpar cena inicial:** apague o cubo padrão (`X > Delete`), mas pode manter ou ajustar depois a câmera e a luz.
2. **Centralizar pés no chão e aplicar escala (MUITO IMPORTANTE):**
   - Selecione o personagem, aperte `N` e confira o tamanho (`Dimensions` Z). Ajuste a escala (`S`) até a altura ficar por volta de **`1.6 m`** a **`1.8 m`**.
   - Suba ou desça no eixo Z (`G` depois `Z`) até a sola dos pés encostar exatamente na linha do chão (`Z = 0`), centralizado em `X = 0, Y = 0`, olhando para frente (`-Y` no padrão do Blender).
   - Com ele selecionado, aperte **`Ctrl + A`** e clique em **`All Transforms`** (isso zera escala/rotação interna para não dar bugs bizarros na animação ou no Three.js!).
3. **Conferir materiais PBR (visual Notch OLED):**
   - Troque o modo de visualização no canto superior direito da janela 3D para **Material Preview** (3ª bolinha) ou **Rendered** (4ª bolinha).
   - Se o cabelo vermelho ou as folhas parecerem muito "plásticas", abra a aba **Shading**, clique no material e aumente um pouco o **`Roughness`** (`0.55–0.75` para folhas e pele; `0.25` com `Metallic = 0.9` para os braceletes dourados!).
4. **Se o modelo veio SEM esqueleto (Rigging simples para iniciantes):**
   - **Opção mais rápida (Mixamo gratuito):** exporte o modelo sem rig em `.fbx` (ou `.obj` + texturas), suba em [mixamo.com](https://www.mixamo.com), arraste os 5 marcadores (queixo, pulsos, cotovelos, joelhos, virilha), baixe em `.fbx` (*T-Pose* + algumas animações prontas como *Idle*, *Waving*, *Silly Dancing*, *Sleeping*), e importe no Blender (`File > Import > FBX`).
   - **Opção nativa no Blender (Rigify):** ative o add-on gratuito **Rigify** nas preferências do Blender, `Shift + A > Armature > Basic > Basic Human (Meta-Rig)`, alinhe os ossos dentro do corpo do personagem e clique em **Generate Rig**, depois selecione a malha + Shift+clique no Rig e aperte **`Ctrl + P > With Automatic Weights`**.
   - **Toque mágico nas folhas e cabelo:** se as pontas do cabelo espetado ou as folhas dos ombros estiverem rígidas, você pode adicionar 2 ou 3 ossinhos extras filhos da cabeça/peito e animar um balanço sutil neles, ou usar **Weight Paint** suave para garantir que a saia de folhas acompanhe as coxas sem atravessar a perna.
5. **Expressões faciais rápidas (`Shape Keys`):**
   - Selecione a malha do personagem, vá no ícone de triângulo verde (**Data / Object Data Properties**) à direita, abra **Shape Keys**:
     - Clique `+` para criar `Basis` (rosto normal).
     - Clique `+` e nomeie `Blink` (no **Sculpt Mode** ou **Edit Mode** com Proportional Editing `O`, feche suavemente as pálpebras).
     - Clique `+` e nomeie `Happy_Smile` (levante os cantos da boca e bochechas).
     - Clique `+` e nomeie `Alert_Surprise` (olhos bem abertos e sobrancelhas erguidas para o `Needs You`!).
   - Isso permite animar piscadas e expressões mexendo apenas um controle de `0.0` a `1.0`!

---

### Passo 3 — Criando o Ambiente Diorama Tamagotchi

Em vez de o personagem flutuar no vazio preto, crie uma coleção separada chamada **`Diorama_Stage`**:

1. **Pedestal circular (`Cylinder` achatado):** raio ~`0.75 m`, altura `0.12 m` abaixo de `Z = 0`, chanfrado nas bordas (`Ctrl + B` no Edit Mode) com material escuro de obsidiana/musgo (`#111417`) para combinar com o fundo `#080809` do Tokibi.
2. **Anel rúnico emissivo:** um `Torus` fino ou anel plano em volta da borda do pedestal com material **Emission** (cor esmeralda `#2ee0b6` ou dourado `#e2bd83` — no Three.js podemos até mudar a cor desse anel dinamicamente quando entrar em `Needs You`!).
3. **Elemento vivo de cena:** uma pequena pedra com cristais ou mini fogueira/orbe holográfico ao lado do pé do personagem, que brilha quando os agentes estão trabalhando e fica bem baixinho no modo `sleeping_rest`.

---

### Passo 4 — Criando as 8 Animações (`NLA Tracks`)

No Blender, mude a barra inferior para **Dope Sheet** e troque o sub-modo para **Action Editor**. Configure a taxa de quadros do projeto em **Output Properties > Frame Rate = `24 fps`**.

Para cada animação abaixo, clique em **`+ New`** no Action Editor, dê o **nome exato** da tabela, anime os keyframes e depois clique em **`Push Down`** (isso salva o clipe como uma **NLA Track** dentro do arquivo!):

| Nome exato da `NLA Track` | Quadros (`24 fps`) | Duração | O que animar no personagem |
| --- | --- | --- | --- |
| `idle_breathing` | `1 → 48` (loop) | `2,0 s` | Peso alternando levemente nos pés, peito subindo/descendo, braços relaxados, piscada `Blink` no quadro `28–32` (copie o quadro `1` para o `48` para loop perfeito!). |
| `thinking_orb` | `1 → 48` (loop) | `2,0 s` | Mão direita no queixo, cabeça levemente inclinada olhando para cima/lado, olhos semicerrados pensativos. |
| `coding_typing` | `1 → 36` (loop) | `1,5 s` | Tronco inclinado para frente em postura ativa, mãos fazendo movimentos alternados rápidos como se manipulasse teclas/runas no ar. |
| `needs_you_alert` | `1 → 32` (loop) | `1,33 s` | Pulinho curto de atenção, braço direito erguido acenando, `Shape Key` `Alert_Surprise` ativo para chamar você! |
| `celebrating_levelup` | `1 → 48` | `2,0 s` | Salto comemorativo com os dois punhos erguidos, `Happy_Smile = 1.0`, giro leve do tronco no ar. |
| `sleeping_rest` | `1 → 60` (loop) | `2,5 s` | Agachado ou sentado no pedestal, cabeça caída devagar, respiração bem lenta e `Blink = 1.0` (olhos fechados). |
| `dancing_music` | `1 → 32` (loop) | `1,33 s` | Balanço rítmico de joelhos + ombros + cabeça no compasso (`1, 8, 16, 24, 32`). |
| `pet_happy` | `1 → 36` | `1,5 s` | Cabeça inclinando para o lado do carinho, sorriso aberto (`Happy_Smile = 1.0`), pequeno balanço feliz dos braços. |

> **Dica de ouro para loops perfeitos no Blender:** antes de terminar um loop (`1 → 48`), copie todos os keyframes do quadro `1` (`A` -> `Ctrl+C`) e cole exatamente no último quadro (`48`, `Ctrl+V`). Assim não há "soluço" quando a animação recomeça!

---

### Passo 5 — Exportando para os 2 Alvos (`tokibi-desktop` + `ESP32-S3`)

#### Alvo 1: `tokibi-desktop` (WebGL 60 FPS via Three.js)
1. No Blender, selecione o personagem + esqueleto + coleção `Diorama_Stage`.
2. Vá em **`File > Export > glTF 2.0 (.glb/.gltf)`**.
3. Configure no painel direito:
   - **Format:** `glTF Binary (.glb)`
   - **Include:** marque `Selected Objects` (se selecionou tudo) ou deixe só a cena limpa.
   - **Transform:** marque `+Y Up` (padrão WebGL/Three.js).
   - **Data > Mesh:** marque **`Apply Modifiers`** e **`Compression` (Draco)** para deixar o arquivo pequeno.
   - **Data > Material > Images:** use `WebP` (ou `JPEG/PNG` redimensionado a `1024×1024`) para o `.glb` ficar **abaixo de `4 MB`**.
   - **Animation:** marque `Animation`, `NLA Tracks` e `Shape Keys` (`Optimize Animation Size` ligado).
4. Salve como `companion.glb`. No `tokibi-desktop`, o visualizador **Three.js** (`GLTFLoader` + `DRACOLoader` + `AnimationMixer`) carrega tudo localmente (decoder Draco embutido no app, zero internet) e faz transição suave (`crossFadeTo(0.25s)`) entre as `8` animações conforme o estado dos agentes!

#### Alvo 2: `ESP32-S3 ES3C35P` (`480×320` via microSD `.tkb`)
Como a placa ES3C35P não tem GPU 3D para abrir `.glb`, nós usamos o próprio Blender em linha de comando (sem abrir janela) para "assar" (*bake*) as `8` animações em quadros nativos da tela:
1. Criaremos uma câmera travada no arquivo `companion.blend` chamada `Camera_ES3C35P` enquadrando o personagem + pedestal com fundo sólido `#080C0E` (mesmo fundo da UI LVGL da placa!).
2. Renderizador **Eevee Next** com `16` samples (leva poucos segundos por animação!), resolução:
   - **`224×240 px`** (múltiplo de `4 px` para alinhamento DMA da ES3C35P) para o modo **Híbrido**;
   - **`480×320 px`** opcional para o modo **Zen / Tela Cheia**.
3. O script Python `tools/bake_blender_es3c35p.py` executa:
   ```bat
   blender -b companion.blend -P tools\bake_blender_es3c35p.py -- --fps 16 --out dist\esp32-pack
   ```
4. Ele converte cada sequência para **`RGB565 LE` comprimido com `zlib`** no formato `.tkb` (a mesma base binária que já validamos no `tokibi_boot.tkb` com zero quadros perdidos!) e grava no **microSD** da ES3C35P em `/tokibi/companion/<acao>.tkb` (direto pelo cartão ou via pacotes `TKB2 0x20 ASSET_CHUNK` pelo cabo USB!).
5. No ESP32-S3, o firmware lê apenas a animação atual do microSD para a **8 MB PSRAM Octal** e desenha com **LVGL partial DMA** (~45–60 FPS) enquanto os cards de agentes e botões touch ficam nítidos por cima!

---

## 7. Roadmap de Implementação em Fases

| Fase | Escopo e arquivos principais | Critério de conclusão |
| --- | --- | --- |
| **Fase 0 — Alinhamento & Preview** *(Concluída nesta etapa)* | Este documento + prévia interativa em `previews/esp32-agents-deck/esp32-agents-deck-preview.html` usando o tema real do `tokibi-desktop` (6 abas) e o render do Tripo3D.ai do usuário. | Fluxo aprovado visualmente e cenários (`Needs You`, `Gadgets`, `Blender`, `Flasher`) validados na prévia. |
| **Fase 1 — Contratos & Codec `TKB2`** | `crates/tokibi-contracts/src/esp32_deck.rs` + `crates/tokibi-core/src/esp32_deck.rs` + evolução de `esp32_rgb565.rs` (`TKB1` compatível + `TKB2` bidirecional, FSM Tamagotchi e `Esp32InboundCommandV1`). | `cargo test -p tokibi-contracts -p tokibi-core` validando roundtrip `TKB2`, CRC-32, bounds e rejeição de ações fora da allowlist. |
| **Fase 2 — Ponte Rust, Agentes & Flasher no `tokibi-desktop`** | `apps/windows/src-tauri/src/platform/windows/device_bridges.rs` (leitura contínua + `Esp32PortCoordinator`), `esp32_flasher_adapter.rs` (ex-`tokibi-dock` seguro), ponte `ai_telemetry.rs` + `agent.rs` + `gadgets_hub_engine.rs`, e `permissions/desktop.toml`. | `cargo test` no Tauri + troca real de pacotes `TKB2` ida e volta na `COMx` + documentação em `docs/seguranca/`. |
| **Fase 3 — 6ª Aba `ESP32 Deck` no Frontend** | `apps/windows/frontend/index.html` (`#tab-esp32-deck`, `#view-esp32-deck`), `src/main.ts`, `src/components/esp32-deck-module.ts`, viewer Three.js (`GLTFLoader` + `DRACOLoader` offline) e sub-abas de `Agents-Deck`, `Gadgets`, `Blender` e `Flasher`. | `npm run build` (`tsc --noEmit` + Vite), testes JSDOM em `apps/windows/tests/` e controle bidirecional funcionando no app Windows. |
| **Fase 4 — Firmware ES3C35P v2 (migração do `tokibi-dock-ai`)** | Trazer `firmware/tokibi-gadgets-es3c35p/` para `tokibi-desktop/firmware/es3c35p-deck/`, evoluir `dock_receiver.cpp` para `TKB2`, telas LVGL (`Tamagotchi`, `Agents`, `Do PC`, `Ajustes`), driver microSD `.tkb`, `WS2812B` e `ES8311`. | Build `ESP-IDF 5.4.5`, gravação autorizada via Flasher na `COMx`, aprovação real de `Needs You` segurando `0,6s` na tela touch e medição `>= 45 FPS`. |
| **Fase 5 — Baker Blender & Pacote Companion 3D** | Finalizar `companion.blend` (Tripo3D + 8 NLA + Diorama), gerar `companion.glb` (`< 4 MB`) para Three.js e rodar `tools/bake_blender_es3c35p.py` para o microSD. | Animações suaves em 60 FPS no Desktop e sincronizadas em 16 FPS no IPS `480×320` da placa física. |
