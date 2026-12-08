# Gravação de Firmware (`docs/flashing.md`)

> Referência traduzida de `docs/flashing.md`.

Uma placa ESP32 precisa do firmware gravado via USB ("flashing") uma única vez (e novamente quando houver atualização).

## Pré-requisitos

- Uma das [placas suportadas](dispositivos.md).
- Cabo USB-C de **dados** (muitos cabos de carregador só passam energia: a placa acende, mas não cria porta serial). Prefira conectar direto na porta USB do computador em vez de hubs.

---

## 1. Pelo aplicativo (*Settings › Boards*)

<p align="center"><img src="images/settings-new-board-v4.png" alt="Assistente visual para selecionar a placa e gravar o firmware" width="80%"></p>

1. **Conecte a placa:** a barra inferior indica **new board on USB**.
2. **Confirme que é sua (`Yes, it's mine`):** até esse passo, o serviço **nunca abre a porta**; ele apenas lista a porta pelo VID/PID USB.
3. **Escolha o modelo visualmente:** a lista filtra automaticamente pelas placas compatíveis com o chip e tamanho de flash detectados no bootloader.
4. **Clique em *Install firmware*:** baixa a imagem da release, valida a assinatura `Ed25519` e o `SHA-256`, grava e faz leitura de verificação (*read-back*).
5. **Concluído:** a placa reinicia, pareia automaticamente e passa a exibir seus agentes.

### Regras de validação para arquivos locais (`.bin`)
Antes de gravar qualquer arquivo selecionado manualmente (**Install a firmware file...**), o serviço inspeciona o cabeçalho da imagem e recusa:
- **Imagem apenas de app (`.app.bin`)** enviada via USB para uma placa sem bootloader/tabela de partições (no USB é necessário o binário completo mesclado no offset `0x0`; já via **Wi-Fi OTA**, envia-se o `.app.bin`);
- Imagem compilada para outro chip diferente do reportado pelo bootloader;
- Imagem maior que a flash da placa ou configurada para um tamanho de flash incompatível.

### Atualizações de Firmware
- **Nunca são automáticas:** exibem um botão **Update**.
- **Via USB:** grava novamente a imagem completa mantendo nome, certificado e rede Wi-Fi.
- **Via Wi-Fi (OTA):** a placa baixa o `.app.bin` pela conexão TLS 1.3 autenticada com seu certificado, confere o SHA-256, reinicia na segunda partição e volta automaticamente para o firmware antigo caso não consiga reconectar ao deck.

---

## 2. Pelo Web Flasher (sem instalar nada)

No Chrome ou Edge (via **Web Serial API** — Safari e Firefox não suportam), acesse o *web flasher* do projeto, escolha a placa, clique em **Connect**, selecione a porta USB (`COMx` / `/dev/cu.usbmodem…`) e clique em **Install**.

---

## 3. Pela linha de comando (`agentctl flash`)

O próprio `agentctl` conversa com o bootloader ROM do ESP32 (sem exigir Python ou `esptool`):

```bash
# 1. Listar portas USB que parecem placas ESP32 (303a:1001 = USB nativo do ESP32-S3)
agentctl link ports

# 2. Conferir checksum SHA-256 da release
sha256sum -c SHA256SUMS --ignore-missing

# 3. Gravar imagem completa em 0x0 (libera a porta automaticamente se estiver em uso)
agentctl flash COM3 agents-deck-waveshare-touch-lcd-28c-0.2.0.bin

# Apenas sondar chip, MAC e tamanho de flash sem gravar:
agentctl flash COM3 --probe

# 4. Registrar a porta para o daemon conversar com a placa
agentctl link add COM3
```

Para apagar toda a flash do zero antes de gravar (`esptool`):
```bash
esptool --chip esp32s3 --port COM3 erase-flash
```

---

## 4. Compilando do código-fonte (PlatformIO)

Cada placa touch possui dois ambientes PlatformIO:
- **`idf5/` (`arduino-esp32 3.x` sobre ESP-IDF 5 via `pioarduino`):** build oficial de release, com **TLS 1.3** (Wi-Fi) e **BLE**. Usa `PLATFORMIO_CORE_DIR=~/.platformio-pioarduino` para não colidir com o pacote padrão do PlatformIO.
- **Raiz da placa (`arduino-esp32 2.0.17`):** legado apenas USB.

```bash
# Compilar e enviar build idf5 diretamente
pio run -d firmware/devices/waveshare-touch-lcd-28c/idf5 -e idf5 -t upload

# Ou gerar pacote compatível com 1 clique na UI (agentctl firmware add):
python3 .github/scripts/firmware_release.py build \
  --board waveshare-touch-lcd-28c \
  --dir firmware/devices/waveshare-touch-lcd-28c/idf5 \
  --env idf5 --version 0.2.0-dev.7 --out dist
agentctl firmware add dist
```

---

## 5. Resgate manual: Modo Download (`BOOT` + `RST`)

Se a placa estiver travada em loop de crash ou vier virgem de fábrica sem responder ao flasher:
1. **Segure o botão `BOOT`** na placa.
2. **Pressione e solte `RST`** (ou conecte o cabo USB enquanto segura `BOOT`).
3. **Solte `BOOT`** e execute a gravação novamente.
4. Ao terminar, desconecte e reconecte o cabo (ou pressione `RST`).

---

## 6. Solução de Problemas (*Troubleshooting*)

| Sintoma | Causa provável e solução |
| --- | --- |
| Nenhuma porta nova aparece ao plugar | Cabo USB só de energia (troque por cabo de dados) ou hub instável. |
| Falha ao conectar ou timeout na gravação | Execute a sequência **`BOOT` + `RST`** acima. |
| Porta ocupada (*port is busy*) | Feche monitores seriais (`pio device monitor`, Arduino IDE, abas Web Serial). |
| Fica travado em `"connecting"` | Confirme a porta em *Settings › Boards* (`agentctl link add <porta>`) e verifique se o serviço está rodando (`agentctl status`). |
| `"waiting for approval"` | Auto-aprovação USB desligada; aprove com `agentctl devices approve <nome>`. |
| `"Wi-Fi failed · wrong password"` | Reenvie as credenciais via cabo USB (**somente Wi-Fi `2.4 GHz` é suportado**). |
| Erro `No module named 'SCons.Tool.FortranCommon'` no `idf5` | Conflito de `tool-scons` entre PlatformIO padrão e `pioarduino`; copie o `tool-scons` para `~/.platformio-pioarduino/packages/` ou use `pioarduino-scons.sh`. |
