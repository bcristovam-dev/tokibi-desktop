# Adicionando um Novo Dispositivo Deck Link (`docs/link/new-device.md`)

> Referência traduzida de `docs/link/new-device.md`. Roteiro prático do `agents-deck` para adicionar firmware de uma nova placa ESP32.

---

## 1. Começar do exemplo mais próximo
- Apenas LEDs (sem entrada): `firmware/deck-link/examples/status-led`
- Tela pequena + botão: `firmware/deck-link/examples/oled-tile`
- Encoder rotativo / knob: `firmware/deck-link/examples/knob`

Nomeie a pasta em minúsculas com hífen (ex.: `desk-strip`, `eink-badge`) e configure o mesmo nome em `type` para identificação automática.

## 2. Escolher assinaturas (`Subscribe`) e escopo
- **Campos:** assine somente o necessário (`FIELDS_TILE` para listas/LEDs; some `FIELDS_PROMPT` para responder prompts; `FIELDS_CARD` / `FIELDS_NUMBERS` só se exibir detalhes). Menos campos = menos RAM e menos pacotes.
- **Slots:** `first_slot` / `slot_count` (`16` por página, ou `0` para todos).
- **Escopo:** placas novas começam em `view`; responder prompts exige `act`; encerrar/restaurar exige `admin`.

## 3. Boas práticas no firmware
- Usar os callbacks do kit (`on_agent`, `on_agent_removed`, `on_snapshot_end`, `on_welcome`, `on_result`, `on_offline`) ou o helper `deck_tiles`.
- Sempre responder usando o `waiting.id` exato do prompt atual (`deck_answer(agent_id, prompt_id, key)`). Se retornar `Result 409`, o prompt mudou e o novo será exibido.
- Exibir claramente os estados: *aguardando aprovação* (`Welcome.approved == false`), *deck offline* (`on_offline`) e *Needs you* (`status == WAITING`).
- Respeitar os slots `attention_slot` na tela *Needs you* para manter a mesma ordem do desktop.
- Nunca imprimir logs pesados na serial durante envio de quadros binários, e dimensionar buffers pelas constantes `*_size` geradas pelo `nanopb` a partir de `link.options`.
- Para dispositivos sobre `panel-core`, incluir `pre:.../panel-core/tools/build_info.py` no `platformio.ini` e usar tabela de partições com dois slots de app para suportar OTA via Wi-Fi.

## 4. Bluetooth LE (Opcional)
- Implementar exatamente os UUIDs GATT de [Protocolo Deck Link](protocolo-deck-link.md).
- Exigir **LE Secure Connections + MITM + Passkey 6 dígitos** (*display only*), aceitar apenas `1` bond por vez, oferecer ação física na placa para esquecer o bond (ex.: segurar `BOOT` por `5s`) e nunca aceitar `CertRequest`/`WifiConfig` fora de USB ou BLE autenticado.

## 5. Testes recomendados
- Testes de host em C (`make -C firmware/deck-link/test/host test`) e Go (`go test ./internal/link/...`).
- Teste em hardware real com frota fictícia antes de registrar na máquina principal:
  ```bash
  agentctl link ports
  agentctl link check COM3 --seconds 30
  ```
  O comando `link check` valida `Hello`, `Subscribe`, `Ping/Pong`, recuperação após ruído na serial e imprime todos os botões/toques enviados pela placa.
