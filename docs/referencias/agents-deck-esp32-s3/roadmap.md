# Roadmap do `agents-deck` (`docs/roadmap.md`)

> Referência traduzida de `docs/roadmap.md`.

## Marcos Principais Concluídos / Em Progresso

1. **Restauração pós-queda do `tmux` (concluído):** `agentctl restore` retoma sessões Claude pelo `session id` no mesmo slot.
2. **App de barra de menu / bandeja (em progresso):** UI compartilhada em Flutter (`clients/flutter/agents_ui`) para macOS e Linux.
3. **Notificações nativas opt-in:** alertas para `needs-you` ou conclusão de turno.
4. **Pipeline de build e release assinado (concluído):** CI multiplataforma + assinaturas Ed25519 + firmware por placa.
5. **Agents Deck Desktop v0.2 (concluído; Windows em preview):** instaladores sem terminal, **flasher ESP32-S3 próprio em Go** (`agentctl flash`, sem exigir Python/`esptool`) e atualizações OTA via Wi-Fi com rollback automático.
6. **Sessões Claude externas e do Claude Desktop (concluído):** descoberta automática via `claude agents --json` / processos locais.
7. **Deck paginado (> 16 agentes) (concluído):** barra de páginas sob a grade `4×4` com indicador laranja em páginas com agentes aguardando.

<p align="center"><img src="images/backlog-paged-deck.png" alt="Deck paginado com barras de página sob a grade" width="85%"></p>

## Pendências do `agents-deck` no Windows (que o Tokibi Desktop resolve nativamente)

O roadmap do projeto original registra explícita e honestamente as lacunas atuais no Windows:
- Sem app de bandeja/janela desktop nativa (abre apenas no navegador);
- Sem `tmux` nativo para iniciar/restaurar sessões;
- Sem salto automático para o terminal do agente;
- Sem suporte a Bluetooth LE no Windows (apenas macOS tem o helper `deck-ble` por enquanto).

> Por isso, no **Tokibi Desktop**, unimos o conceito visual/protocolo do `agents-deck` diretamente ao nosso app nativo Tauri/Rust (`ai_telemetry.rs`, `agent.rs`, `gadgets_hub_engine.rs`, `device_bridges.rs`) e ao firmware **ES3C35P (`480×320`)**.
