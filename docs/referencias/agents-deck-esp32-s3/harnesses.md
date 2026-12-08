# Integração de Harnesses Externos (`docs/harnesses.md`)

> Referência traduzida de `docs/harnesses.md`.

Um *harness* é um aplicativo que executa os agentes de programação por conta própria (como **Orca**, **herdr** ou **cmux**). O deck não substitui o harness: ele lê o estado de suas sessões, exibe seus tiles junto dos demais e envia ações (responder, interromper, focar, ocultar) de volta pela API/CLI suportada.

---

## Requisitos para Integrar um Harness

| Capacidade | Finalidade | Obrigatório? |
| --- | --- | --- |
| Lista de agentes com `id` estável | Um tile por agente; desaparece quando o agente encerra | Sim |
| Estado de cada agente (`working`, `waiting`, `idle`, `done`) | Cor, pose e inclusão na tela *Needs you* | Sim |
| Sessão Claude vinculada (ID da sessão ou PID) | Tokens, contexto, custo, conta e subagentes via transcript | Para agentes Claude |
| Texto da tela do agente | Extrair pergunta e opções numeradas quando espera resposta | Para responder |
| Enviar texto / teclas para o terminal do agente | Digitar respostas (`1`, `2`…) e `Esc` para interromper | Para responder |
| Focar o terminal do agente | Botão **open in …** | Desejável |

### Como os três harnesses suportados implementam isso

| Harness | Descoberta de agentes e estado | Sessão Claude | Tela, digitação e foco |
| --- | --- | --- | --- |
| **Orca** | `orca worktree ps`, `orca terminal list` (CLI) | Sessão Claude na pasta do worktree | `orca terminal read`, `send`, `switch` |
| **herdr** | `session.snapshot` via socket | Hook do herdr ou processo do painel | `pane.read`, `pane.send_text`, `pane.send_keys`, `agent.focus` |
| **cmux** | Arquivo de hooks `~/.cmuxterm/claude-hook-sessions.json` | Registrado no próprio arquivo | `surface.read_text`, `send_text`, `send_key`, `focus` no socket (exige *Automation mode*) |

---

## Regras de Arquitetura para Novos Harnesses no `agents-deck`

1. **Preferir interfaces documentadas** (CLI oficial, socket API ou arquivo de estado) em vez de ler janelas ou armazenamento privado sem contrato. Se o harness só oferecer leitura, uma integração somente-leitura ainda é válida.
2. **Pacote cliente isolado (`backend/internal/<nome>/`):** usa apenas biblioteca padrão Go, timeouts curtos (poucos segundos) e erros acionáveis.
3. **Watcher com polling leve (`2s`) (`backend/internal/daemon/<nome>watch.go`):**
   - Respeita toggle de desativação em `config.json`;
   - Gera ID estável com prefixo de letra (`h` = herdr, `l` = live/manual, `m` = cmux, `o` = Orca) + início de SHA-256;
   - Limite de `11` caracteres para `A.App` (pois o Deck Link transporta em campo fixo de `12` bytes);
   - Mantém o estado *working* se subagentes em background continuarem ativos após o turno principal;
   - Campos internos de roteamento (socket path, terminal id) usam `json:"-"` e nunca são persistidos.
4. **Mapeamento de ações (`harnessOf`):** `send(e, key)`, `interrupt(e)`, `focus(e)` e `hide(e)`.
5. **Contrato e Segurança:** atualizar o comentário de `Agent.app` em `proto/agentsdeck/link/v1/link.proto`, nunca enfraquecer as regras de `protocol.md`, nunca alterar configurações do harness sem consentimento explícito do usuário e manter testes unitários com cliente fake.
