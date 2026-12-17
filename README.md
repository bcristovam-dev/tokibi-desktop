<div align="center">

# Tokibi Desktop

**Um mundo vivo no seu desktop. E um deck de agentes de IA que cabe na sua mesa.**

Aplicativo Windows com wallpapers animados, Notch de widgets, companion em pixel art
e um painel para acompanhar (e aprovar) o que seus agentes de código estão fazendo.

![Windows](https://img.shields.io/badge/Windows-10%2F11-0078D4?logo=windows&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-core-000000?logo=rust&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-UI-3178C6?logo=typescript&logoColor=white)
![ESP32-S3](https://img.shields.io/badge/ESP32--S3-firmware-E7352C?logo=espressif&logoColor=white)
![Status](https://img.shields.io/badge/status-em%20desenvolvimento-orange)

[![Tour do ESP32 Deck (clique para ver o vídeo)](media/readme/tokibi-deck-tour.gif)](media/readme/tokibi-deck-tour.mp4)

<sub>Clique na animação para abrir o vídeo completo (MP4, 30 s).</sub>

</div>

---

## O que é

O Tokibi Desktop é o aplicativo próprio do Tokibi para Windows. Ele junta, em uma única janela, quatro ideias:

| | |
|---|---|
| 🌄 **Ambientes** | Wallpapers vivos que se moldam em volta dos seus ícones e pausam quando você precisa de foco. |
| 🧩 **Notch e Barra de Tarefas** | Um Notch com widgets (mídia, calendário, painel dev, foco/Pomodoro, rotinas) e uma barra de tarefas com identidade Tokibi. |
| 🐾 **Companion** | Um pet em pixel art 2D que nasce de um ovo, evolui por níveis e cresce com o seu uso. |
| 🛶 **ESP32 Deck** | Um painel (no PC e numa placa ESP32-S3) onde cada agente de IA é um barco no lago. Quem brilha precisa de você. |

A direção visual é *dark gothic*: pedra antiga, vitrais, névoa âmbar, lua e chuva.

> O Tokibi Desktop é um produto independente. O Tokibi Dock AI é outro produto; só a moldura Notch é referência visual.

---

## ESP32 Deck

Cada sessão real de **Claude Code**, **Codex** ou **Antigravity** rodando no seu PC vira um barco no lago. O Tokibi só observa; ele não cria agentes.

![Agentes no lago](media/readme/deck-agentes.png)

- **Veja de relance** quem está trabalhando, quem terminou, quem deu erro e quem está esperando você.
- **Aprove permissões** direto do painel ou da placa: *Permitir*, *Permitir sempre* ou *Negar*. Sem decisão, nada é aprovado.
- **Responda** perguntas dos agentes sem trocar de janela, e retome sessões antigas pela aba **Sessões**.
- **Acompanhe** contexto, tokens, custo e turnos de cada agente.
- Visual de **dia** e de **noite** para o lago.

<details>
<summary><b>Como a aprovação funciona (e por que é segura)</b></summary>

```
CLI pede permissão
  → hook PermissionRequest (tokibi.exe --agent-hook <provedor>)
  → servidor local 127.0.0.1 → broker de aprovações
  → pacote enviado à placa pela porta serial
  → você toca (negar) ou segura 0,6 s (permitir)
  → a decisão volta ao CLI
```

- Tudo roda **localmente**. Sem login de conta e sem chave de API do provedor.
- Os hooks são **opt-in**: o instalador mostra um diff, faz backup e não apaga hooks de terceiros.
- Falhas sempre são em **modo aberto**: se a placa está offline ou o tempo esgota (85 s), o CLI mostra o diálogo normal no PC.
- Resumos enviados à placa mascaram segredos (tokens, senhas, credenciais em URL) e são truncados.

</details>

![Noite no lago](media/readme/deck-noite.png)

### Companion e Placa

<table>
<tr>
<td width="50%"><img src="media/readme/deck-companions.png" alt="Companion"></td>
<td width="50%"><img src="media/readme/deck-placa.png" alt="Tela da placa"></td>
</tr>
<tr>
<td><b>Cuidar do pet.</b> Alimentar, brincar, dormir, evoluir. Ovo → Humana → Diaba, com níveis e efeitos próprios.</td>
<td><b>Na sua placa.</b> Escolha formato, capa, brilho e quais telas aparecem: Lago, Pet, Do PC, Ambiente e mais.</td>
</tr>
</table>

### Ajustes

![Ajustes](media/readme/deck-ajustes.png)

Aprovar pela placa, escurecer quando ociosa, brilho, proteção do computador (guarda de CPU e limite de uso) e o cenário dos agentes.

---

## Companion em pixel art

O companion vive na aba **Pets**, na barra de tarefas e na tela da placa.

- Começa como **ovo** (um coração pulsante) e nasce em um caixão.
- Evolui por níveis: **0** Ovo · **1** Humana · **10** Humana Diaba · **20** Diaba Morena · **30** Diaba Roxa · **40** Diaba Vermelha.
- Ganha XP por **tempo de companhia**, **cuidados**, **mini-jogo** e **sequência diária**, além do uso dos agentes.
- Cada forma tem animações próprias (parado, andar, atacar, especial, dano, desmaiar, vitória) e efeitos de evolução.

> A arte de packs comprados é usada com licença e o fluxo de pixel art do projeto segue as skills em [`skills/`](skills/).

---

## Ambientes (wallpaper vivo)

O modo **Vivo** transforma o papel de parede em uma cena animada que reage aos seus ícones.

- Cenários: **Enseada do Sonho**, **Vila da Virada**, **Natal em São Paulo**, **Santuário das Águas Azuis**, **Claustro do Eclipse**.
- Os ícones ganham terrenos (pedra, calçadão, plataformas) e se juntam quando você os aproxima.
- **Grupos do desktop** podem receber título.
- Pausa sozinho quando uma janela cobre o desktop ou a sessão é bloqueada. Há *Reduzir movimento* e modo estático.
- Processamento 100% local. O wallpaper original do Windows não é alterado.

---

## Como funciona por baixo

```
┌─────────────────────────────┐        JSON Lines        ┌───────────────────────────┐
│  Tauri 2 (Rust + TS/HTML)   │ ───────────────────────▶ │ Host do wallpaper (C#/.NET │
│  janela, Notch, Deck, Pets  │                          │ + WebView2, cena offline)  │
└──────────────┬──────────────┘                          └───────────────────────────┘
               │ 127.0.0.1 (hooks)         serial / USB
               ▼                                  ▼
   Claude Code · Codex · Antigravity        Placa ESP32-S3 (LVGL)
```

| Pasta | Conteúdo |
|---|---|
| `apps/windows` | Aplicativo Tauri 2 (frontend em TypeScript, core em Rust) |
| `apps/windows/platform/windows` | Host do wallpaper em C#/.NET com WebView2 |
| `firmware/` | Firmware das placas ESP32 (deck 3,5" e chaveiro C3) |
| `crates/` | Crates Rust compartilhados |
| `skills/` | Skills locais (pixel art, segurança, comentários de código etc.) |
| `tools/` | Ferramentas de geração de arte e firmware |

---

## Começando

### Requisitos

Windows 10/11, Node.js, **.NET 10 SDK**, Rust (toolchain MSVC) e Microsoft C++ Build Tools. Veja os [pré-requisitos do Tauri 2](https://v2.tauri.app/start/prerequisites/).

### Rodar em desenvolvimento

```powershell
cd apps/windows
npm install
npm run tauri:dev
```

Na tela **Ambientes**, escolha um cenário e clique em **Ativar no desktop**.

### Gerar o instalador

```powershell
cd apps/windows
npm run tauri:package
```

O instalador NSIS de 64 bits sai em `apps/windows/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`. Mais detalhes no [README do app Windows](apps/windows/README.md).

### Gadgets via USB (Android / ADB)

Para conectar o módulo **Gadgets** ao Android por cabo, instale o **Android SDK Platform Tools** (`adb.exe`):

- Baixe em https://developer.android.com/tools/releases/platform-tools ou use `winget install Google.PlatformTools`.
- No aparelho, ative **Opções do desenvolvedor › Depuração USB** e aceite a confirmação ao conectar.
- Se o `adb.exe` estiver fora do `PATH`, informe o caminho na aba **Gadgets › Ponte USB ADB**.

> Sem cabo, use Wi-Fi LAN HTTPS / PWA em **Gadgets › Webhooks**. Não precisa de `adb.exe`.

---

## Documentação

- [Índice da documentação](docs/README.md)
- [Reorganização do Tokibi e mapa do projeto](docs/reorganizacao-do-tokibi.md)
- [ADR-0001: produto próprio](docs/decisoes/ADR-0001-produto-proprio.md)
- [Acervo local de planos, protocolos e referências](docs/README.md#acervo-local)

## Status

Em desenvolvimento ativo. O wallpaper vivo está em ativação experimental no monitor principal. O firmware do ESP32 Deck inclui agentes, aprovação de permissões e a Succubus com evolução e minijogo.

---

<div align="center"><sub>Feito com carinho no Brasil 🇧🇷 · Repositório e produto privados</sub></div>
