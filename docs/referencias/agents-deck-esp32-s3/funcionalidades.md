# Funcionalidades (`docs/features.md`)

> Referência traduzida do `agents-deck` (`docs/features.md`).

---

## 1. O Board (`4×4` tiles)

Um cartão (tile) por agente, sincronizado entre barra de menu, navegador, painel de mesa e placas ESP32.

- **O Critter:** mascote em pixel art do Claude (sessões Codex ganham um onigiri) que demonstra o que o agente está fazendo: pensando, lendo, editando, executando comando, buscando na web, planejando ou delegando para subagentes. Ao terminar um turno, agita uma bandeira quadriculada; em erro, levanta os braços; durante compactação (*compact*), é achatado e volta ao normal.
- **Chapéus por pasta de trabalho:** 13 formatos (*hard hat, cap, beanie, helmet, wizard, beret, chef, crown, headphones, propeller, top hat, cowboy, bandana*) em 8 cores, calculados por hash estável (FNV-1a) da pasta do projeto. Enquanto o agente trabalha, o chapéu também anima (hélice gira, pontas da bandana tremulam, ponta do chapéu de mago balança).
- **Agent Pets (Sistema Tamagotchi por Tokens):**
  - Todo agente recebe um pet que nasce de um **ovo** e se alimenta dos tokens já consumidos pelo agente (`input + output`, ignorando cache). **Pets nunca consomem tokens extras.**
  - Aos **50k tokens** (configurável em `config.json`: `"pets": {"firstLevel": 50000, "step": 1.25}`), o ovo fica pronto para chocar (`ready to hatch`), balança e brilha até você abrir o agente ou confirmar em uma tela.
  - **Estágios de evolução:**
    - **Ovo (`egg` / `crack`):** até chocar no nível 1.
    - **Baby:** níveis `1–4`.
    - **Kid:** níveis `5–9` (revela o chapéu misterioso sorteado na eclosão, incluindo *devil horns* exclusivo de pets).
    - **Grown-up:** níveis `10–19`.
    - **Strong:** níveis `20–29` (ganha aura amarela).
    - **Mighty:** níveis `30–39` (aura azul).
    - **Legend:** nível `40+` (aura dourada com estrelas).
  - **Corações e Fome (4 corações):** cai `1` coração a cada `12h` de ociosidade sem pedidos pendentes (o relógio congela enquanto o agente trabalha, aguarda você ou com o serviço desligado). Cada `20k` tokens restaura `1` coração.
    - `<= 2` corações: **com fome** (boca aberta).
    - `0` corações por `3` dias: **fraco** (`weak`, cor pálida e postura caída).
    - `7` dias sem comida: **hiberna** em um bloco de gelo (descongela com `2` corações assim que receber novos tokens). **Nenhum pet morre.**
- **Cores e Sinais do Tile:**
  - **Laranja trabalhado / destaque:** trabalhando vs. **laranja sólido** (`Needs you`: permissão ou pergunta).
  - **Borda:** preenche no sentido horário proporcional ao uso da janela de contexto (`%`).
  - **Faminto (*Hungry*):** listras diagonais laranja e pet olhando para um biscoito quando terminou um turno e você ainda não abriu/focou o resultado.
  - **Subagentes:** pequeno ícone no canto superior esquerdo (`2 SUB`) e mini-pet a reboque; se subagentes em segundo plano ainda estiverem rodando após o turno principal encerrar, o agente continua marcado como trabalhando até o último terminar (com timeout de segurança de `6h`).
- **Paginação e Tela *Needs you*:** 16 agentes por página; à esquerda da página 1 fica a tela dedicada **Needs you**, mantendo posições estáveis (`attentionSlot 1..16`) entre todas as superfícies conectadas. Agentes ficam lá por mais `5s` após pararem de precisar de atenção.
- **Reorganização:** arraste e solte um tile em outra vaga (ou sobre outro tile para trocar posições) e o layout sincroniza entre todas as telas.

<p align="center"><img src="images/critters-v2.png" alt="Todas as poses do critter Claude e do onigiri Codex" width="80%"><br><sub>Todas as poses para o critter Claude e o onigiri Codex.</sub></p>

---

## 2. Cartões de Agente, Perguntas e Fila de Prompts

- **Visão geral:** atividade atual, contexto usado, tokens, custo estimado, turnos e último prompt (ou última resposta quando ocioso), com botões para focar terminal, interromper (`Esc`), parar, retomar ou remover.
- **Permissões e Perguntas:** exibe o comando exato com opções numeradas; formulários com múltiplas etapas avançam pergunta a pergunta até a tela de confirmação. Prompts obsoletos são recusados (`409`).
- **Resposta livre (no navegador):** permite digitar sua própria resposta (envia `Esc` na pergunta atual e digita o texto como próximo prompt).
- **Enfileirar próxima tarefa (`Queue`):** enquanto o agente trabalha, você pode enfileirar prompts; assim que o turno terminar, o próximo prompt da fila é digitado automaticamente (com cancelamento e pausa automática caso o computador fique sobrecarregado).

<p align="center"><img src="images/web-permission-v5.png" alt="Respondendo prompt de permissão pela web" width="80%"></p>

---

## 3. Onde Aparece e Harnesses Suportados

- **Menu bar / Bandeja (macOS e Linux)**, **Navegador (`127.0.0.1:7340`)**, **Painel de Mesa (`720×720` via TLS 1.3)**, **Placas ESP32-S3 (Deck Link)** e **Terminal (`agentctl`)**.
- **Sessões Codex:** leitura somente-leitura de `~/.codex/state_*.sqlite` e `rollout-*.jsonl` das últimas `6h` (configurável).
- **Outros Harnesses:**
  - **Orca:** via CLI `orca` (`worktree ps`, `terminal list`, `read`, `send`, `switch`).
  - **herdr:** via socket API (`session.snapshot`, `pane.read`, `pane.send_text`, `pane.send_keys`, `agent.focus`).
  - **cmux:** leitura de `~/.cmuxterm/claude-hook-sessions.json` e controle via socket (quando `Automation mode` está habilitado no cmux).
- **Sessões Claude externas (`claude agents --json` / processos):** podem ser observadas ou adotadas manualmente/automaticamente no deck, além de reportar limites semanais via `statusline` com backup automático (`settings.json.agents-deck.bak`).

---

## 4. MCP, Telegram, Reinício de Agentes e Guarda de CPU

- **MCP (`POST /mcp` em `127.0.0.1` ou `agentctl mcp`):** permite que um agente orquestrador liste agentes, envie/enfileire prompts, responda perguntas, interrompa ou inicie novos agentes conforme o escopo do token (`view`, `act`, `admin`), com log de auditoria e hashes SHA-256.
- **Ponte Telegram (`agentctl telegram`):** encaminha textos, fotos e arquivos para agentes vinculados (1 agente por chat ou grupo onde o bot seja admin), exigindo código único `/start` + aprovação explícita local (`agentctl telegram approve`) e bloqueio automático após 6 tentativas falhas em 1 hora.
- **Restart preservando contexto (`agentctl restart`):** encerra o processo do Claude e retoma exatamente a mesma conversa (`claude --resume`) no mesmo slot para recarregar conectores/MCPs.
- **Quando o computador está ocupado (`cpuGuard`):** monitora uso de CPU (padrão > `80%` por `2 min`): avisa na barra, segura prompts enfileirados e (no macOS) coloca os processos pesados do agente em segundo plano (`taskpolicy -b` / `PRIO_DARWIN_BG`), com opção de agendamento semanal.

---

## 5. Placas Seriais (`Deck Link`) e "Magic Trick"

- **Deck Link:** placas ESP32-S3 conectam via **USB Serial**, **Wi-Fi (TLS 1.3 com certificado emitido por USB/BLE)** ou **Bluetooth LE** (com pareamento por passkey de 6 dígitos na tela da placa).
- **Aprovação e escopos:** portas USB registradas aprovam placas novas com escopo `act` (ou aguardam aprovação manual se `auto-approve usb off`). Escopo `admin` exige concessão manual.
- **Liberação coordenada da porta USB:** o daemon libera a porta automaticamente para `agentctl flash` ou outras ferramentas quando necessário.
- **Magic Trick (truque entre 2 telas):** ao dar dois toques/batidas em uma placa com sensor de movimento (ex.: `1.8″ AMOLED`), os agentes exibidos no painel de mesa "voam" para a placa portátil; ao bater novamente, retornam ao painel (ou após `30 s` de silêncio).
