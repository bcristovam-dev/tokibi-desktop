# Protocolo do host Windows-Use e Memória de Rotina

**Versão:** 1.0 (proposta inicial)  
**Estado:** Proposto (ainda não integrado ao runtime Tauri/Rust)  
**Transporte:**
- **UI (WebView) ↔ Core Rust:** comandos e eventos Tauri nomeados e fechados.
- **Core Rust ↔ Sidecar Python (`TokibiAgentHost` / `windows-use`):** JSON Lines UTF-8 por `stdin`/`stdout`.

---

## 1. Visão geral da arquitetura

O `Windows-Use` (`Jeomon/Windows-Use`, Python 3.10+, MIT) executa em um processo sidecar isolado, iniciado sob demanda ou mantido em espera pelo Core Rust. A WebView nunca executa Python, nunca chama shell diretamente e nunca recebe chaves de API.

```mermaid
flowchart LR
  UI["Top Notch / Launcher (WebView)"] -->|"invoke fechado"| CORE["Core Rust (agent.rs)"]
  CORE -->|"Win32 Credenciais"| VAULT["Cofre do Windows"]
  CORE -->|"routine_memory.json / suggestions_cache.json"| STORE["Armazenamento Local"]
  CORE -->|"JSON Lines (stdin/stdout)"| HOST["TokibiAgentHost (Python + windows-use)"]
  HOST -->|"UIA3 / VDM / Input"| WIN["Janelas e Apps do Windows"]
  HOST -->|"HTTPS API ou localhost"| LLM["LLM (Gemini / Claude / Ollama)"]
```

### Atalho global e foco da janela

- **Padrão recomendado:** `Alt + Space` (ou `Ctrl + Shift + Space`) via `RegisterHotKey` no Core Rust, pois `Win + Space` (`MOD_WIN | VK_SPACE`) é reservado pelo Windows para troca de layout de teclado.
- **Kill switch global:** `Esc` cancela imediatamente a tarefa em andamento (`cancelTask`) e interrompe novas ações de mouse/teclado.
- **Gestão de foco:** ao disparar o atalho, o Core Rust expande o Top Notch/Launcher, desliga `ignore_cursor_events` e ativa o foco na janela apenas enquanto o campo de entrada está aberto.

---

## 2. Schema da Memória de Rotina e Cache de Sugestões

O aprendizado ocorre em **três camadas locais** para garantir abertura instantânea do launcher (`< 20 ms`), privacidade e transparência para o usuário.

### 2.1. `routine_memory.json` (fatos aprendidos e preferências)

Armazenado na pasta de dados locais do app (fora do repositório), versionado e editável pelo usuário na interface.

```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-06T10:45:00-03:00",
  "learningConfig": {
    "enabled": true,
    "captureActiveAppName": false,
    "retentionDays": 90
  },
  "facts": [
    {
      "id": "fact-morning-stack",
      "category": "routine",
      "summary": "De manhã costuma abrir VS Code e terminal do projeto no monitor principal.",
      "confidence": 0.86,
      "source": "task_history",
      "timeWindow": "morning",
      "daysOfWeek": ["mon", "tue", "wed", "thu", "fri"],
      "relatedApps": ["Code.exe", "WindowsTerminal.exe"],
      "occurrences": 9,
      "lastSeenAt": "2026-12-06T09:12:00-03:00",
      "pinnedByUser": false
    }
  ],
  "taskHistory": [
    {
      "id": "hist-001",
      "timestamp": "2026-12-06T09:10:00-03:00",
      "mode": "tasks",
      "intentTag": "workspace_setup",
      "promptSummary": "Abrir VS Code e Figma nos monitores de trabalho",
      "outcome": "completed",
      "activeAppAtTrigger": null
    }
  ]
}
```

#### Regras do schema de memória
- `facts`: limite inicial de **64 fatos** ativos (evita inflar o prompt da LLM).
- `category`: `routine` (horário/frequência), `preference` (ferramentas/estilo), `workflow` (sequência de apps/pastas) ou `topic` (interesses de chat).
- `taskHistory`: guarda apenas **resumos sanitizados** da intenção (sem conteúdo de arquivos, senhas, URLs completas ou texto de tela), com retenção automática configurável (`retentionDays`).
- `captureActiveAppName`: desligado por padrão (`false`); quando ativado pelo usuário, registra somente o nome do executável em foco (`Code.exe`, `explorer.exe`), sem título completo da janela nem leitura de UIA em segundo plano.

### 2.2. `suggestions_cache.json` (pré-geradas em background)

Em vez de consultar a LLM quando o usuário aperta o atalho, um worker assíncrono pré-gera um pool de **9 a 12 sugestões** sempre que:
1. Uma tarefa é concluída (ou após N interações);
2. O período do dia muda (`morning`, `afternoon`, `evening`, `night`);
3. O usuário edita/apaga um fato da memória.

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-06T09:00:00-03:00",
  "maturityStage": "mature",
  "candidates": [
    {
      "id": "sug-01",
      "mode": "tasks",
      "slotKind": "habit",
      "title": "Preparar ambiente dev: abrir VS Code e puxar main",
      "prompt": "Abra o VS Code no projeto atual, abra o terminal integrado e verifique o git status.",
      "icon": "routine",
      "requiresConfirmation": true,
      "match": {
        "timeWindows": ["morning"],
        "apps": [],
        "minConfidence": 0.6
      },
      "baseScore": 0.91,
      "dismissedCount": 0
    },
    {
      "id": "sug-02",
      "mode": "tasks",
      "slotKind": "context",
      "title": "Organizar novos PDFs e imagens de Downloads",
      "prompt": "Verifique os arquivos baixados hoje na pasta Downloads e sugira como organizá-los por tipo.",
      "icon": "folder",
      "requiresConfirmation": true,
      "match": {
        "timeWindows": ["morning", "afternoon", "evening"],
        "apps": ["explorer.exe"],
        "minConfidence": 0.4
      },
      "baseScore": 0.84,
      "dismissedCount": 0
    },
    {
      "id": "sug-03",
      "mode": "chat",
      "slotKind": "discovery",
      "title": "Revisar pendências e prioridades da manhã",
      "prompt": "Com base na minha rotina desta semana, o que faz sentido priorizar agora de manhã?",
      "icon": "spark",
      "requiresConfirmation": false,
      "match": {
        "timeWindows": ["morning"],
        "apps": [],
        "minConfidence": 0.3
      },
      "baseScore": 0.72,
      "dismissedCount": 0
    }
  ]
}
```

### 2.3. Ranqueamento local na abertura (`< 20 ms`) e Cold Start

- **Estágio `cold_start` (Dia 0):** enquanto `facts` está vazio, o cache usa sugestões iniciais neutras separadas por período do dia e sem suposições pessoais.
- **Estágio `learning` (Dias 1–5):** combina `taskHistory` recente com horário local.
- **Estágio `mature` (Rotina consolidada):** o Core Rust escolhe **3 sugestões** distintas tentando preencher 1 de cada `slotKind`:
  1. `habit` (rotina do horário/dia da semana);
  2. `context` (ligada ao app em foco, se `captureActiveAppName` estiver ativo, ou ao último contexto usado);
  3. `discovery` (sugestão evolutiva ou de `chat` alinhada ao perfil).
- **Penalização por rejeição:** se o usuário dispensa uma sugestão (`dismissedCount`), o score local cai imediatamente e a próxima atualização em background evita repetir o padrão.

---

## 3. Contrato IPC: WebView ↔ Core Rust (Tauri)

Todos os comandos devem ser declarados em `permissions/desktop.toml` e restritos às janelas autorizadas (`main` e `tokibi-top-notch`).

### Comandos Tauri (`invoke`)

| Comando | Janela autorizada | Payload | Retorno / Efeito |
|---|---|---|---|
| `agent_suggestions` | `tokibi-top-notch` | `{ activeAppHint?: string }` | Retorna `{ stage, suggestions[3] }` direto do cache ranqueado em memória. |
| `agent_run` | `tokibi-top-notch` | `{ mode: "chat" \| "tasks", prompt: string, modelId: string, attachments?: AttachmentRef[] }` | Valida tamanho do prompt, inicia sessão no sidecar ou chat e retorna `{ taskId }`. |
| `agent_cancel` | `tokibi-top-notch`, `main` | `{ taskId: string }` | Envia `cancelTask` ao sidecar e aciona interrupção imediata. |
| `agent_confirm_step` | `tokibi-top-notch` | `{ taskId: string, stepId: string, decision: "allow" \| "deny" }` | Libera ou bloqueia uma ação sensível (`Shell`, `File` destrutivo). |
| `agent_suggestion_feedback` | `tokibi-top-notch` | `{ suggestionId: string, action: "accepted" \| "dismissed" }` | Atualiza score local em `suggestions_cache.json`. |
| `agent_memory_list` | `main` | `—` | Lista fatos aprendidos e preferências de aprendizado (sem credenciais). |
| `agent_memory_upsert` | `main` | `{ id?: string, summary: string, category: string, pinned: boolean }` | Cria ou edita manualmente um fato da rotina. |
| `agent_memory_delete` | `main` | `{ id: string }` | Remove um fato específico (ou `"*"` para limpar tudo). |
| `agent_set_api_key` | `main` | `{ provider: string, secret: string }` | Salva no Cofre do Windows; retorna apenas `{ configured: true }`. |

### Eventos Tauri (`emit`)

- `agent-status`: `{ taskId, phase: "idle" \| "thinking" \| "acting" \| "awaiting_approval" \| "done" \| "cancelled" \| "error", message }`
- `agent-step`: `{ taskId, stepId, tool, summary, index, maxSteps }`
- `agent-approval-request`: `{ taskId, stepId, tool, riskLevel: "medium" \| "high", preview }`
- `agent-chat-delta`: `{ taskId, chunk, done }`
- `agent-suggestions-updated`: `{ stage, updatedAt }`

---

## 4. Contrato IPC: Core Rust ↔ Sidecar Python (`TokibiAgentHost`)

Transporte: **JSON Lines UTF-8** via `stdin`/`stdout` (1 objeto JSON por linha, máximo **64 KiB** por linha, `v: 1`, `id` inteiro positivo monotônico). O `stderr` é drenado em memória pelo Core com redaction e sem persistir segredos.

### 4.1. Comandos (Core Rust → Sidecar Python)

| Comando | Campos | Efeito |
|---|---|---|
| `init` | `provider`, `modelId`, `maxSteps`, `blockedWindowTitles` | Configura o adaptador de LLM (lendo a chave do ambiente/pipe seguro entregue pelo Core em memória, nunca gravada em disco pelo Python) e registra janelas do próprio Tokibi que o agente deve ignorar. |
| `runTask` | `taskId`, `mode` (`"chat"` \| `"tasks"`), `prompt`, `memoryFacts`, `attachments` | Executa consulta de chat ou loop agêntico do `Windows-Use` com lista resumida de fatos da rotina. |
| `approvalResponse` | `taskId`, `stepId`, `decision` (`"allow"` \| `"deny"`) | Desbloqueia ou aborta o passo que aguardava aprovação humana. |
| `cancelTask` | `taskId` | Interrompe o loop do agente antes da próxima ação UIA/input. |
| `refreshSuggestions` | `stage`, `timeWindow`, `memoryFacts`, `recentIntents` | Pede à LLM em background um novo conjunto de até 12 candidatos estruturados em JSON. |
| `summarizeRoutine` | `taskId`, `prompt`, `outcome`, `existingFacts` | Extrai no máximo 1–2 fatos curtos candidatos para `routine_memory.json` após uma tarefa concluída. |
| `shutdown` | — | Encerra sessões e finaliza o processo Python; Core força encerramento após 3 s. |

Exemplo de comando `runTask`:
```json
{"v":1,"id":4,"command":"runTask","taskId":"tsk-91","mode":"tasks","prompt":"Organize os PDFs de Downloads","memoryFacts":["Usa pasta Documentos/Trabalho para PDFs"],"attachments":[]}
```

### 4.2. Eventos (Sidecar Python → Core Rust)

| Evento | Campos | Significado |
|---|---|---|
| `hostReady` | `windowsUseVersion`, `pythonVersion` | Processo Python pronto para receber `init`. |
| `ack` | `id`, `command` | Confirma recebimento do comando. |
| `step` | `taskId`, `stepId`, `tool`, `summary`, `index` | Notifica a ação atual (`Click`, `Type`, `App`, `Shell`, etc.) para exibir na pílula do Top Notch. |
| `approvalRequest` | `taskId`, `stepId`, `tool`, `riskLevel`, `preview` | Pausa o agente antes de executar comando `Shell`, exclusão/sobrescrita em `File` ou atalho destrutivo. |
| `chatDelta` | `taskId`, `chunk`, `done` | Streaming de resposta no modo `Chat`. |
| `taskCompleted` | `taskId`, `summary`, `stepsExecuted` | Concluiu com sucesso. |
| `suggestionsReady` | `id`, `candidates` | Lista validada de candidatos para gravar em `suggestions_cache.json`. |
| `routineFactsExtracted` | `taskId`, `facts` | Fatos sugeridos para persistência local (sujeitos à revisão do usuário). |
| `error` | `id`, `taskId` opcional, `code`, `safeMessage` | Código de erro estável sem stack trace ou segredos. |

---

## 5. Limites e convivência com o desktop Tokibi

- **Exclusão das janelas do próprio Tokibi:** o sidecar recebe os títulos/classes das janelas transparentes do Tokibi (`TokibiWallpaperHost`, `tokibi-taskbar`, `tokibi-top-notch`) para não tentar clicar no wallpaper vivo nem interferir na barra.
- **Modo `Tasks` vs. Ações nativas do Tokibi:** quando o usuário pedir algo do próprio Tokibi (ex.: *"ligar modo foco"* ou *"pausar wallpaper"*), o Core pode expor ferramentas internas seguras em vez de depender de cliques via UIA.
- **Limites de execução:** `maxSteps` padrão limitado (ex.: `25` passos por tarefa no Top Notch, configurável até `50`) para evitar loops longos consumindo tokens ou disputando o mouse.
