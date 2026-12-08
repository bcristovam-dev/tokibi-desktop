# Instalação e Plataformas (`docs/install.md`)

> Referência traduzida de `docs/install.md`.

O instalador oficial entrega dois componentes na mesma versão: o serviço em segundo plano (`agentctl`, que monitora agentes, conversa com placas e verifica atualizações) e o aplicativo visual na barra/bandeja.

---

## Comparativo por Sistema Operacional

| Recurso | macOS | Linux | Windows (Preview no `agents-deck`) |
| --- | --- | --- | --- |
| Ver sessões Claude Code / Codex e responder | Sim | Sim | Sim (onde houver hooks) |
| Ícone na barra de menu / bandeja | Sim (Swift + Flutter) | Sim (GTK + Flutter) | Ainda não (abre no navegador) |
| Placas ESP32 via USB e Wi-Fi + Flasher | Sim | Sim | Sim |
| Placas via Bluetooth LE (`deck-ble`) | Sim | Ainda não (aguardando BlueZ) | Ainda não |
| Iniciar novos agentes (`agentctl new` / `restore`) | Sim (`tmux`) | Sim (`tmux`) | Não (Windows não usa `tmux`) |
| Pular para o terminal do agente | iTerm2, Orca, cmux, Codex | Conforme harness | Ainda não |

### Caminhos no Windows (`agents-deck` preview)
- **Binário (`agentctl.exe`):** `%LOCALAPPDATA%\Programs\agents deck`
- **Dados locais (configurações, placas pareadas, chaves, logs e firmwares):** `%LOCALAPPDATA%\agents-deck`
- **Inicialização:** entrada de Startup por usuário (sem privilégio de administrador).

> **Relação com o Tokibi Desktop:** como o `agents-deck` no Windows ainda está em estágio *preview* (sem tray app nativo, sem `tmux` e sem Bluetooth), no **Tokibi Desktop** adotamos a estratégia nativa em Rust/Tauri integrando diretamente à 6ª aba `ESP32 Deck`, ao coletor `ai_telemetry.rs`, ao `agent.rs` (`Windows-Use`) e ao `device_bridges.rs`.

---

## macOS e Linux (Resumo)

- **macOS (`13+` Universal Apple Silicon / Intel):** arraste `agents deck.app` para `/Applications`. Os dados ficam em `~/.local/share/agents-terminal/` e as chaves privadas/Wi-Fi padrão no Keychain (`dev.agents-deck`).
- **Linux (`.deb` para Ubuntu `24.04+`/Debian `13+`, ou `.tar.gz` + `install.sh`):** inclui serviço `systemd --user` (`agents-deck.service`) e regra udev `/usr/lib/udev/rules.d/70-agents-deck.rules` para acesso às portas USB dos ESP32 sem precisar entrar manualmente no grupo `dialout`.
- **Servidor Linux sem interface gráfica:** compatível via `loginctl enable-linger <usuario>` + `agentctl doctor` (com notas específicas para NixOS liberando a porta TCP `7341`).

---

## Ponte Telegram (`agentctl telegram`)

Permite enviar mensagens, fotos, áudios e arquivos para um agente específico (ou grupo onde o bot seja administrador):
1. Crie o bot no `@BotFather` (`/newbot`) e cadastre o token via `agentctl telegram setup` (armazenado no cofre/Keychain, nunca em arquivos compartilháveis).
2. Envie `/start <codigo>` no chat privado em até 10 min e aprove localmente com `agentctl telegram approve` (ninguém entra apenas com o código sem aprovação local).
3. Vincule o chat ao agente (`agentctl telegram link <agent_id>`).
4. **Proteção contra força bruta:** 6 tentativas falhas em 1 hora bloqueiam automaticamente o remetente por `24h` (escalando até `7 dias`) e disparam alerta (`agentctl telegram ack`).

---

## Diagnóstico e Recuperação

- **`agentctl doctor`:** valida shell, `tmux`, CLIs (`claude`, `codex`, `gh`), pasta de dados, serviço, linger e listener de rede (`ok`, `warn`, `FAIL`).
- **`agentctl status`:** verifica se o serviço está ativo e informa o caminho do `agentd.log`.
- **Se uma placa parar de conectar no Wi-Fi após reset da CA (`agentctl devices reset`):** o daemon cria backup da pasta antiga em `backups/`, gera nova autoridade certificadora e basta reconectar cada placa uma vez via cabo USB para emitir novo certificado automaticamente.
