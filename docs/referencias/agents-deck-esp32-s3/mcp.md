# Servidor MCP (`docs/mcp.md`)

> Referência traduzida de `docs/mcp.md`.

O `agents-deck` também atua como servidor **MCP (Model Context Protocol)** local para permitir que um agente orquestrador (como o Claude Code) liste os demais agentes, envie ou enfileire tarefas, responda perguntas, interrompa turnos ou inicie novos agentes em projetos.

## Autenticação e Escopos

Funciona **somente neste computador**: via HTTP na interface loopback (`POST http://127.0.0.1:7340/mcp`) ou via `stdio` (`agentctl mcp` com `AGENTSDECK_MCP_TOKEN`).

| Escopo | Permissões | Ferramentas liberadas |
| --- | --- | --- |
| `view` | Somente leitura | `list_agents`, `get_agent`, `list_queue`, `list_projects` |
| `act` *(padrão)* | Pode responder e enviar prompts | Todas de `view` + `send_prompt`, `cancel_queued`, `answer`, `interrupt` |
| `admin` | Pode gerenciar e iniciar agentes | Todas de `act` + `start_agent`, `list_sessions`, `add_session`, `create_project`, `update_project`, `remove_project`, `restart_agent`, `restart_idle_agents` |

- Os tokens têm prefixo `adk_` + `64` dígitos hexadecimais, são mostrados apenas uma vez na criação e armazenados somente como hash **SHA-256** em `mcp-tokens.json` (`0600`).
- Requisições vindas de páginas web com `Origin` diferente do dashboard são bloqueadas.
- Toda chamada mutável é auditada em `audit.log` sob `mcp:<nome_do_token>` (sem registrar o texto completo do prompt).

---

## Ferramentas MCP Disponíveis

| Ferramenta | Escopo | Parâmetros principais | Comportamento |
| --- | --- | --- | --- |
| `list_agents` | `view` | `project` (opcional) | Lista compacta: `id`, `title`, `folder`, `tool`, `runsIn`, `status`, `activity`, `waiting`, `contextPct`, `subagents`, `queued`, `acceptsPrompts` |
| `get_agent` | `view` | `agent_id` | Detalhe completo: pergunta inteira, subagentes, fila, modelo, branch, tokens, custo e turnos |
| `send_prompt` | `act` | `agent_id`, `text`, `mode` (`queue`\|`type`\|`now`\|`interrupt`), `queue_position` (`back`\|`front`) | Digita texto (até `4000` bytes UTF-8, sem caracteres de controle além de quebra de linha e tab) na sessão |
| `list_queue` | `view` | `agent_id` | Lista prompts aguardando na fila (`queue_id`, `position`, `text`, `by`, `queuedAt`) |
| `cancel_queued` | `act` | `agent_id`, `queue_id` | Remove um prompt da fila antes de ser entregue |
| `answer` | `act` | `agent_id`, `prompt_id`, `key` | Escolhe uma opção de pergunta/permissão ativa |
| `interrupt` | `act` | `agent_id` | Envia `Esc` para interromper o turno atual |
| `start_agent` | `admin` | `project`/`folder`, `tool`, `title`, `account`, `prompt` | Inicia novo agente no projeto/pasta |
| `list_sessions` / `add_session` | `admin` | `project` / `session_id` | Lista ou adota sessões Claude iniciadas fora do deck (somente leitura) |
| `list_projects` / `create_project` / `update_project` / `remove_project` | `view` / `admin` | `name`, `folders`, `tool`, `account` | Gerencia projetos (máx. 20 pastas por projeto) |
| `restart_agent` / `restart_idle_agents` | `admin` | `agent_id`, `force`, `dry_run` | Reinicia agente com `claude --resume` preservando a mesma conversa para recarregar MCPs |

---

## Modos de Envio (`send_prompt`) e Fila Persistente

- **`queue` (padrão):** se o agente estiver ocioso e sem fila, envia imediatamente; se estiver ocupado, guarda em `prompt-queue.json` (máx. `20` por agente, sobrevive a reinícios) e digita um por turno assim que `status` voltar a `idle`. Se o agente estiver bloqueado em uma pergunta (`waiting`), a fila aguarda sua resposta sem responder por você.
- **`type`:** digita imediatamente na entrada da ferramenta mesmo enquanto o agente trabalha (para a própria fila interna do Claude Code).
- **`now`:** falha com `409` se o agente estiver ocupado ou aguardando resposta.
- **`interrupt`:** envia `Esc` primeiro e depois digita o prompt.
- Se um prompt entregue da fila não iniciar turno em `1` minuto, ele volta para a frente da fila (`held`) para evitar colisão com diálogos.
