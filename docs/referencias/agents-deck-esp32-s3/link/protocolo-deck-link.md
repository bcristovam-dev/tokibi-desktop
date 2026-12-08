# Protocolo Deck Link v1 (`docs/link/protocol.md`)

> Referência traduzida de `docs/link/protocol.md`. Especifica o contrato binário entre placas ESP32 e o serviço `agents-deck`, definido originalmente em `proto/agentsdeck/link/v1/link.proto` e `link.options`.

---

## 1. Configuração Serial e Enquadramento (*Framing*)

- **Serial:** `8N1`, sem controle de fluxo (`115200` baud padrão ou `921600`; ESP32-S3 com USB nativo ignora baud).
- **Formato do quadro na linha:**
  ```text
  COBS( 0xDE 0xC1 | 0x01 | <Frame protobuf> | CRC16_hi | CRC16_lo ) 0x00
  ```
  - `0xDE 0xC1`: *magic bytes* (não ocorrem em texto UTF-8 válido, permitindo que logs de boot no mesmo cabo sejam ignorados sem quebrar a sincronia).
  - `0x01`: versão do protocolo na linha.
  - `CRC-16/CCITT-FALSE`: polinômio `0x1021`, inicial `0xFFFF`, sem reflexão/XOR final (ex.: `"123456789"` → `0x29B1`).
  - **COBS:** remove todo byte `0x00` do corpo; `0x00` marca o fim do quadro e permite ressincronização imediata após ruído.
  - **Tamanho máximo:** `4096` bytes antes do COBS (ou `Hello.max_frame` >= `512`).
- **Modo legado JSON Lines:** aceito para protótipos rápidos (`Serial.println` com JSON em `lowerCamelCase`), embora gaste ~3× mais bytes.

---

## 2. Fluxo de Conversa e Assinatura de Campos

```text
Placa ESP32                                  Host (Deck)
  │ Hello {board_id, type, firmware, …} ──▶ │ Registra/aprova placa
  │◀── Welcome {device_name, scope, approved, cert_serial}
  │ Subscribe {first_slot, slot_count, fields} ──▶
  │◀── SnapshotBegin {server, agent_count}
  │◀── AgentChanged {agent}  (para cada agente assinado)
  │◀── SnapshotEnd
  │      ... eventos incrementais ...
  │◀── AgentChanged / AgentRemoved
  │ Answer {seq, agent_id, prompt_id, key} ──▶
  │◀── Result {seq, code: 204}
  │◀── Ping (a cada 5 s) / Pong ──▶
```

### Grupos de campos em `Subscribe.fields` (bitmask)

| Bit | Grupo | Campos entregues |
| --- | --- | --- |
| `1` | `FIELDS_TILE` | `title`, `tool`, `status`, `status_since_ms`, `folder`, `context`, `unseen`, `lost`, `focused`, `external`, `app`, `hat`, `account`, `activity.tool`, `subagent_count`, `attention_slot`, `queued`, `slowed`, `project`, `pet`, `out_until_ms` |
| `2` | `FIELDS_CARD` | `ai_title`, `cwd`, `branch`, `model`, `model_label`, `effort`, `activity.detail`, `last_prompt`, `last_answer`, `error`, `subagents`, timestamps |
| `4` | `FIELDS_PROMPT` | `waiting` (pergunta/permissão e opções) |
| `8` | `FIELDS_NUMBERS` | `tokens`, `cost_usd`, `turns`, `cpu` |
| `16` | `FIELDS_LIMITS` | `Limits` (janelas de uso semanal/5h) |
| `32` | `FIELDS_NOTICES` | `Notices` (alertas/aprovações externas anônimas) |

- **Liveness:** host envia `Ping` a cada `5 s`; placa responde `Pong` e considera offline após `15 s` sem quadros, reenviando `Hello` ao reconectar.

---

## 3. Comandos Suportados (espelhando `/v1`)

| Comando | Escopo mínimo | Resposta |
| --- | --- | --- |
| `GetState`, `ListHats`, `ListAccounts`, `Queue (list)` | `view` | Snapshot / listas |
| `Answer`, `SendPrompt` (`<= 383` bytes), `Queue (cancel)`, `Focus`, `Interrupt`, `Move`, `MoveAttention`, `Order`, `Stash`, `MagicView`, `SetHat`, `HatchPet` | `act` | `Result` (`204`, `400`, `403`, `409` se prompt mudou) |
| `Dismiss`, `Resume`, `Handoff`, `Restore`, `ListLive`, `AddLive` | `admin` | `Result` / listas |

---

## 4. Pareamento Wi-Fi (TLS 1.3), OTA e Bluetooth LE

### Wi-Fi TLS 1.3 (`GET /v1/link` + `Upgrade: deck-link`)
1. Somente via USB Serial (ou BLE criptografado/pareado), a placa gera uma chave **EC P-256 no chip** (a chave privada nunca sai do ESP32) e envia `CertRequest {csr}`.
2. O host assina com sua CA e responde `CertIssued {cert, ca, hosts, port: 7341, server_fingerprint}`.
3. Credenciais Wi-Fi (`WifiConfig`) são entregues apenas via USB/BLE (nunca via Wi-Fi) e guardadas na NVS da placa.
4. **Atualização OTA via Wi-Fi:** host envia `FirmwareOffer {board, version, size, sha256, path}`; placa baixa `.app.bin` por HTTPS TLS 1.3 com suporte a `Range`, grava no segundo slot OTA, verifica SHA-256 e reinicia. Se não alcançar o host em `5 min`, faz rollback automático para o slot anterior.

### Bluetooth LE (GATT Service `7e3a0001-5d2c-4f1b-9a6e-a9e17d5c0de0`)
- **Características:** `RX` (`...0002`, write, criptografado), `TX` (`...0003`, notify, criptografado) e `Info` (`...0004`, leitura livre: `board=...;id=...;fw=...;paired=0|1`).
- **Segurança obrigatória:** **LE Secure Connections (P-256)** com MITM + **passkey de 6 dígitos exibido na tela da placa** + **1 único bond**. Pareamentos *Just Works* são rejeitados/desfeitos pelo firmware.
- **Prioridade de transporte (`LinkConfig.uplink`):** USB sempre tem prioridade máxima sobre rádios; fora do USB, segue `AUTO` (Wi-Fi → BLE), `WIFI` ou `BLE`.

---

## 5. Limites Estáticos (`link.options`)

O host trunca strings em fronteira UTF-8 (com `"…"`) e limita vetores (ex.: máx. `6` opções de prompt, `6` subagentes) para que o firmware compilado com `nanopb` use **buffers estáticos fixos**, sem risco de estouro de heap no ESP32.
