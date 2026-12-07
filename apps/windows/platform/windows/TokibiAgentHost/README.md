# TokibiAgentHost (Sidecar Windows-Use)

Processo Python isolado acionado pelo Core Rust (`apps/windows/src-tauri/src/agent.rs`) por **JSON Lines UTF-8** via `stdin`/`stdout`.

## Configuração local de desenvolvimento

Na pasta `apps/windows/platform/windows/TokibiAgentHost/`:

```powershell
uv sync
```

Ou, usando `venv` padrão com Python 3.10+:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install windows-use langchain-google-genai langchain-anthropic langchain-openai langchain-ollama
```

## Segurança

- Não crie arquivos `.env` com chaves nesta pasta.
- As chaves de API são armazenadas pelo Core Rust no **Gerenciador de Credenciais do Windows** e entregues apenas em memória ao processo quando o usuário executa uma tarefa.
- Ações sensíveis (`Shell`, exclusões/movimentações em `File`) pausam e exigem confirmação explícita no Notch antes de prosseguir.
