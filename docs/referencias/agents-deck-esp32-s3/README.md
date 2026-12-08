# Agents Deck — Referência Completa em PT-BR (`brushknight/agents-deck`)

> **Nota de proveniência:** documentação traduzida e adaptada para PT-BR a partir do repositório de referência `brushknight/agents-deck` (cópia local em `H:\.Projetos\agents-deck-main\agents-deck-main\docs`) para apoiar o desenvolvimento do módulo **ESP32-S3 Deck** no **Tokibi Desktop**. As imagens originais de referência estão preservadas em [`images/`](images/).
>
> Para ver como esses conceitos se encaixam na arquitetura nativa em Rust/Tauri do Tokibi (reaproveitando `ai_telemetry.rs`, `agent.rs`, `gadgets_hub_engine.rs` e o hardware **ES3C35P `480×320`**), consulte [`docs/esp32-s3-agents-deck-tamagotchi.md`](../../esp32-s3-agents-deck-tamagotchi.md).

<p align="center"><img src="images/hero-v4.webp" alt="agents deck: painel de agentes Claude Code e Codex como pets em pixel art na barra de menu, no painel de mesa e no LilyGO T4-S3" width="100%"></p>

**Controle de missão para agentes de código (Claude Code, Codex e outros):** na barra de menu, no navegador, em painel de mesa e em uma pequena tela **ESP32-S3** gravada por você mesmo.

---

## Índice da Documentação de Referência

| Documento | Conteúdo traduzido | Origem no `agents-deck` |
| --- | --- | --- |
| [Visão Geral (este arquivo)](README.md) | Conceito central, arquitetura, fluxo de dados, segurança e galeria | `README.md` |
| [Dispositivos e Telas](dispositivos.md) | Catálogo de placas ESP32-S3 suportadas, gestos e capturas de tela | `docs/devices.md` |
| [Funcionalidades](funcionalidades.md) | Board 4×4, **Agent Pets** (Ovo → Legend), chapéus, *Needs you*, harnesses, MCP, Telegram e CPU Guard | `docs/features.md` |
| [Poses e Animações dos Pets](poses-dos-pets.md) | Especificação completa do grid de pixel art, estágios, olhos, bolhas, acessórios e tempos | `docs/pet-poses.md` |
| [Gravação de Firmware (Flashing)](gravacao-firmware.md) | Instalação pelo app, Web Flasher, CLI, PlatformIO (`idf5`) e modo `BOOT + RST` | `docs/flashing.md` |
| [Instalação e Plataformas](instalacao.md) | macOS, Windows (preview), Linux, Telegram, CLI e solução de problemas | `docs/install.md` |
| [Protocolo HTTP/SSE e Segurança](protocolo-api.md) | API `/v1/*`, `/admin/v1/*`, `/node/v1/*`, CA local, TLS 1.3, redação de segredos e escopos | `docs/protocol.md` |
| [Servidor MCP](mcp.md) | Orquestração entre agentes via MCP HTTP/stdio, fila de prompts e auditoria | `docs/mcp.md` |
| [Integração de Harnesses](harnesses.md) | Como conectar orquestradores externos (`Orca`, `herdr`, `cmux`) ao board | `docs/harnesses.md` |
| [App de Celular (Nota de Design)](app-celular.md) | Pareamento via QR Code, keystore em hardware e pinning TLS | `docs/phone.md` |
| [Pipeline de Releases e Builds](releases.md) | Versionamento, build automatizado de firmware, `board.json` e assinatura Ed25519 | `docs/releasing.md` |
| [Roadmap](roadmap.md) | Marcos entregues, status do Windows/paginação e ideias futuras | `docs/roadmap.md` |
| [Protocolo Deck Link v1](link/protocolo-deck-link.md) | Enquadramento binário `COBS + protobuf + CRC16`, USB Serial, Wi-Fi TLS 1.3 e Bluetooth LE | `docs/link/protocol.md` |
| [Novo Dispositivo Deck Link](link/novo-dispositivo.md) | Guia prático para criar firmware de uma nova placa ESP32 | `docs/link/new-device.md` |

---

## O que é o `agents-deck` e como ele se apresenta

Um serviço local no computador monitora todos os agentes de programação em execução: quem está trabalhando, quem precisa de você (`Needs you`), o que cada um está fazendo, consumo de contexto e custo estimado. Todos aparecem em um **deck de cartões (tiles)** — onde cada agente ganha um bichinho estilo Tamagotchi (*critter* / *pet*) — e você pode responder perguntas, aprovar permissões, interromper ou pular para o terminal a partir de qualquer tela (computador ou placa ESP32-S3 via USB, Wi-Fi ou Bluetooth).

### Crescimento dos Pets (Mecânica Tamagotchi)

Cada agente nasce de um **ovo** e cresce conforme consome os tokens que o agente já usa naturalmente (entrada + saída, sem contar cache). Os pets nunca gastam tokens por conta própria.

<p align="center"><img src="images/grow-stages-v1.png" alt="Estágios de evolução do pet: Ovo, Baby, Kid, Grown-Up, Strong, Mighty e Legend" width="100%"></p>

### O Deck e a Tela `Needs you`

<table>
<tr>
<td width="62%"><img src="images/web-board-v5.png" alt="O deck no navegador: um tile por agente"></td>
<td><img src="images/menubar-deck-v4.png" alt="O mesmo deck na barra de menu"></td>
</tr>
</table>

- **Um tile por agente** (16 por página em grade `4×4`).
- **Laranja** indica trabalho ativo; **laranja sólido** significa **Needs you** (pedido de permissão ou pergunta aguardando resposta); **listras diagonais** com biscoito (*hungry · feed me*) significam que o agente concluiu uma tarefa e você ainda não olhou o resultado.
- **Borda progressiva:** preenche no sentido horário conforme a janela de contexto do agente enche.
- **Chapéus por projeto:** cada agente usa um chapéu em pixel art escolhido pelo hash da pasta de trabalho, agrupando visualmente agentes do mesmo projeto.

<table>
<tr>
<td width="62%"><img src="images/web-needs-you-v5.png" alt="Tela Needs you no navegador ao lado do deck"></td>
<td><img src="images/devices/lcd4-needs-you.png" alt="A mesma tela Needs you na placa de 4 polegadas"></td>
</tr>
</table>

À esquerda da primeira página fica a tela **Needs you**, exibindo apenas os agentes que estão **trabalhando**, **perguntando algo** ou **terminaram e aguardam sua leitura**, mantendo posições fixas (`attentionSlot`) entre todas as telas conectadas.

### Cartão do Agente e Aprovação de Permissões

<table>
<tr>
<td width="62%"><img src="images/web-permission-v5.png" alt="Respondendo um pedido de permissão pelo navegador"></td>
<td><img src="images/panel-detail-v4.png" alt="Cartão de detalhes do agente no painel de mesa com seus subagentes"></td>
</tr>
</table>

Ao tocar ou clicar em um tile, o cartão exibe o comando exato com as opções numeradas, subagentes em execução, tokens, custo, turnos e último prompt, além de botões para **abrir no terminal**, **interromper** e **parar**.

### Configurações de Hardware e Rede

<table>
<tr>
<td width="50%"><img src="images/settings-boards-v4.png" alt="Configurações de placas: conexão, firmware e uplink"></td>
<td><img src="images/settings-updates-v4.png" alt="Configurações de atualizações do app e firmwares"></td>
</tr>
<tr>
<td><img src="images/settings-network-v4.png" alt="Configurações de rede Wi-Fi, Bluetooth e pareamento"></td>
<td><img src="images/settings-new-board-v4.png" alt="Assistente visual para configurar nova placa USB"></td>
</tr>
</table>

---

## Arquitetura Original do `agents-deck`

```mermaid
flowchart LR
  subgraph run["Onde os agentes rodam"]
    direction TB
    A["agentctl new (Claude, Codex… no tmux)"]
    O["Orca"]
    H["herdr"]
    M["cmux"]
    L["Claude Code em qualquer terminal"]
    X["Codex app e CLI"]
  end
  D["agentctl serve (daemon Go local)"]
  subgraph see["Onde você acompanha"]
    direction TB
    W["Painel Web (127.0.0.1:7340)"]
    MB["App Barra de Menu / Tray (Flutter)"]
    P["Painel de Mesa (TLS 1.3 :7341)"]
    B["Placas ESP32-S3 (Deck Link)"]
  end
  A <-->|"hooks, transcripts · send-keys"| D
  O <-->|"orca CLI"| D
  H <-->|"socket herdr"| D
  M <-->|"socket cmux, hook file"| D
  L -->|"transcripts"| D
  X -->|"~/.codex (somente leitura)"| D
  D <-->|"/v1 + SSE · 127.0.0.1"| W
  D <-->|"/v1 · unix socket"| MB
  D <-->|"/v1 + SSE · TLS 1.3 + cert"| P
  D <-->|"Deck Link · USB Serial, Wi-Fi TLS 1.3 ou BLE"| B
```

### Estrutura de Pastas no Projeto Original

| Caminho original | Papel |
| --- | --- |
| `backend/` | Daemon Go e CLI (`agentctl`) com a Web UI embarcada |
| `clients/flutter/agents_ui` | UI compartilhada em Flutter (painel de mesa e barra de menu) |
| `clients/macos` | App de barra de menu macOS (Swift + Flutter) e bandeja Linux (GTK + Flutter) |
| `proto/` | `agentsdeck/link/v1/link.proto`: contrato binário Deck Link para microcontroladores |
| `firmware/deck-link` | Kit em C para placas Deck Link (ESP32), com exemplos (LED, OLED, knob) |
| `firmware/devices` | Firmware específico por placa (`waveshare-*`, `lilygo-t4-s3`) |
| `firmware/panel-core` | Núcleo compartilhado das placas: Deck Link, Wi-Fi, critters, fontes e layouts |
| `docs/fixtures/state.json` | Frota fictícia usada no modo `--demo`, testes e geração das capturas |
