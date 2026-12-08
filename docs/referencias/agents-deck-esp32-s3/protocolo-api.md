# Protocolo HTTP/SSE, Tipos e Segurança (`docs/protocol.md`)

> Referência traduzida de `docs/protocol.md`.

Um único daemon Go (`agentctl serve`) detém todo o estado dos agentes e expõe as seguintes interfaces:

| Cliente | Transporte | Autenticação |
| --- | --- | --- |
| Painel de mesa (`720×720`) / App celular | HTTPS na rede (`:7341`, **somente TLS 1.3**) | Certificado de cliente por dispositivo assinado pela CA local (`view`, `act`, `admin`) |
| Web UI | HTTP estrito em `127.0.0.1:7340` | Cookie `HttpOnly SameSite=Strict` emitido por link único (`agentctl web`) |
| App barra/bandeja, hooks Claude, `agentctl` | Unix socket (`~/.local/share/agents-terminal/agentd.sock` / `%LOCALAPPDATA%\agents-deck\agentd.sock`) | Permissões de arquivo do usuário |
| Clientes MCP | `POST /mcp` (`127.0.0.1:7340`) ou `agentctl mcp` via unix socket | Bearer token (`adk_…`) salvo como SHA-256 |
| Placas ESP32 (Deck Link) | USB Serial / Wi-Fi (`GET /v1/link` `Upgrade: deck-link`, TLS 1.3) / BLE GATT | USB confirmado por porta; Wi-Fi por certificado emitido via USB/BLE; BLE por passkey de 6 dígitos |

- **Regra de rede:** nada escuta na rede sem **TLS 1.3 + certificado de dispositivo**. Endpoints de gerenciamento (`/admin/v1`) e `/mcp` **nunca** são servidos no listener de rede (`:7341` responde `404` para `/admin/`).

---

## 1. Endpoints da API `/v1`

| Método | Rota | Finalidade |
| --- | --- | --- |
| `GET` | `/v1/state` | Estado completo (`server`, `agents`, `limits`, `notices`) |
| `GET` | `/v1/events` | Stream SSE (`event: state`, debounce ~`150 ms`, `: ping` a cada `15 s`) |
| `POST` | `/v1/agents/{id}/answer` | Responde pergunta/permissão (`{"promptId", "key"}`), retorna `409` se o prompt já mudou |
| `POST` | `/v1/agents/{id}/prompt` | Envia/enfileira prompt (`mode`: `now`, `interrupt`, `queue`, `type`; máx. `4000` bytes UTF-8) |
| `GET` / `POST` | `/v1/agents/{id}/queue` e `.../cancel` | Lista ou cancela prompts enfileirados |
| `POST` | `/v1/agents/{id}/focus` / `interrupt` / `dismiss` / `resume` | Foca terminal, envia `Esc`, encerra ou retoma sessão |
| `POST` | `/v1/agents/{id}/move` / `attention` | Move slot (`0..255`) ou posição na grade *Needs you* (`1..16`) |
| `GET` / `POST` | `/v1/live` e `/v1/live/{session}/add` | Descobre e adota sessões Claude externas |
| `POST` | `/v1/agents/{id}/pet/hatch` | Choca o ovo do pet quando `pet.ready == true` |
| `POST` | `/v1/agents/{id}/handoff` | Continua conversa Claude em outra conta (`claude --resume`) |
| `GET` | `/v1/firmware/{board}/{version}` | Serve `.app.bin` via TLS 1.3 (com `Range` e `X-Firmware-SHA256`) somente para placas Deck Link autorizadas |

---

## 2. Modelo de Dados (`Agent`, `Prompt`, `Pet`, `Limits`, `Notices`)

- **`Agent`:** `id` (`[a-z0-9]{6}`), `slot` (`0..255`), `attentionSlot` (`1..16`, `0` se fora da tela *Needs you*), `title`, `aiTitle`, `tool` (`claude|codex|gemini|shell`), `status` (`starting|running|waiting|idle|error|exited`), `activity` (`tool`, `detail`), `lastPrompt` / `lastAnswer` (truncados e redigidos), `tokens`, `context` (`used`, `window`), `costUsd`, `turns`, `unseen` (*hungry*), `external`, `app` (`orca|herdr|cmux`), `hat`, `account`, `project`, `queued`, `subagents` e `pet`.
- **`Pet`:** `name`, `stage` (`egg|baby|kid|grown|strong|mighty|legend`), `level`, `ate` (tokens de entrada + saída), `levelFrom`, `nextAt`, `hearts` (`0..4`), `mood` (`fed|hungry|weak|asleep`), `ready`, `hat` (revelado no nível `5`), `hatchedAt`.
- **`Prompt` (`waiting`):** `id`, `kind` (`permission|question|input`), `title`, `detail`, `context`, `options` (`[{key, label, primary, selected}]`). Formulários multi-etapa avançam uma pergunta por vez até a revisão final.
- **`Notices`:** contadores anônimos externos (ex.: `telegram_approval`, `telegram_alert`) sem expor nomes/ações pela rede.
- **`Limits`:** janelas de uso semanal/5h reportadas localmente pelo `statusline` do Claude ou rollouts do Codex (`ok < 80%`, `near >= 80%`, `low >= 95%`, `out = 100%`).

---

## 3. Segurança, Redação de Segredos e Escopos

1. **Redação automática de segredos:** antes de gravar ou transmitir `lastPrompt`, `lastAnswer`, `aiTitle`, `activity.detail`, `waiting` ou `subagents`, o daemon substitui chaves reconhecidas (Anthropic, OpenAI, GitHub, Slack, AWS, Google, Stripe, `adk_`, JWT, blocos de chave privada, tokens `Bearer`, `API_KEY=...`, senhas em URL e strings aleatórias longas) por `[redacted:<tipo>]`.
2. **Escopos por dispositivo:**
   - `view`: leitura de estado, eventos e fila.
   - `act`: também responde prompts, envia/enfileira prompts, foca, interrompe, move tiles e choca ovos.
   - `admin`: também encerra (`dismiss`), retoma (`resume`), faz `handoff`, restaura e adiciona sessões externas.
3. **Placas no USB:** portas só são abertas após registro explícito (`agentctl link add` / confirmação na UI). A conexão física em porta registrada aprova com escopo `act` (ou aguarda aprovação manual se `auto-approve usb off`).
4. **Placas no Bluetooth LE:** exigem pareamento **LE Secure Connections** com chave de **6 dígitos exibida na tela da placa** (nunca *Just Works*) e *bond* persistente; a placa rejeita RX/TX não criptografados.
5. **Log de auditoria (`audit.log`):** toda ação mutável grava timestamp, dispositivo (`board`, `web`, `local`, `mcp:<nome>`), rota e código HTTP.

---

## 4. API Administrativa (`/admin/v1/*`) e Multi-Node (`/node/v1/*`)

- **`/admin/v1/*`:** exclusiva do loopback (`127.0.0.1:7340`) e unix socket. Gerencia configurações, projetos, portas USB, identificação/flash de placas, uploads de firmware local (`.bin` até `32 MB` / `.manifest.json`), Bluetooth, tokens MCP, pontes Telegram, `cpuGuard` e diagnósticos redigidos.
- **`/node/v1/*`:** permite que várias máquinas confiáveis (pareadas via `agentctl machines invite/join` com CA mútua sobre TLS 1.3) compartilhem agentes (`<id>@<tag>`) com *outbox* persistente em disco para chamadas enquanto uma máquina estiver offline.
- **Modo Demo (`agentctl serve --demo`):** simula uma frota animada com base em `docs/fixtures/state.json` sem tocar sessões reais ou portas seriais.
