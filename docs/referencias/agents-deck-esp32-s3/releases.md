# Pipeline de Releases e Builds de Firmware (`docs/releasing.md`)

> Referência traduzida de `docs/releasing.md`.

## Versionamento

Segue *Semantic Versioning* (`vMAJOR.MINOR.PATCH`). Uma mesma tag gera todos os artefatos da release: `agentctl`, app desktop/bandeja e o firmware de todas as placas ESP32-S3 suportadas.

## Artefatos de uma Release

- Desktop / CLI: `.dmg` universal (macOS), `.deb` e `.tar.gz` (Linux `amd64`/`arm64`), `setup.exe` e `.zip` (Windows `amd64` preview).
- **Firmwares por placa (`<board>`):**
  - `agents-deck-<board>-<v>.bin`: imagem completa mesclada em `0x0` (bootloader + tabela de partições + `boot_app0` + app), para gravação via USB.
  - `agents-deck-<board>-<v>.app.bin`: apenas a partição da aplicação, para atualização OTA via Wi-Fi.
  - `agents-deck-<board>-<v>.manifest.json` + `firmware-manifest.json`: metadados compatíveis com *ESP Web Tools* e com o flasher interno (`chip`, `flash_size`, `offset`, `sha256`, `types`).
  - `SHA256SUMS` e `SHA256SUMS.sig` (assinatura **Ed25519** verificada por `agentctl` antes de instalar qualquer download).

## Metadados da Placa (`board.json`)

Cada pasta em `firmware/devices/<board>/` declara seu `board.json`, por exemplo:
```json
{
  "name": "LilyGO T4-S3",
  "chip": "esp32s3",
  "types": ["t4s3-panel"],
  "usb": [{"vid": "303a", "pid": "1001"}],
  "flash_size": 16777216,
  "wifi": true,
  "picture": "docs/images/devices/t4s3-home.png"
}
```

## Como as Imagens de Firmware são Construídas

O job `firmware` no CI usa container fixo (`python:3.12.15-slim-bookworm`) com **PlatformIO Core 6.2.0 (`pioarduino`)** e **`esptool==5.6.0`**:
1. Executa `pio run` no ambiente `idf5` com `AGENTS_DECK_VERSION` injetado.
2. O script `.github/scripts/firmware_release.py build` lê os offsets do projeto (`pio project metadata`), mescla bootloader + partições + `boot_app0` + app via `esptool merge-bin` e valida cabeçalhos de chip/flash/partição.
3. Extrai o `.app.bin` (verificando se cabe nos slots OTA duplos de `6,25 MB`) e gera os manifestos JSON + checksums SHA-256.

> **Builds sem chave de release:** compilações locais não assinam/verificam downloads remotos da internet, mas continuam permitindo instalar builds locais (`agentctl firmware add` ou arquivo `.bin` escolhido manualmente pelo dono do computador).
