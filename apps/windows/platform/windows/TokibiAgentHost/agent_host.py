"""Sidecar Python do Tokibi Desktop para orquestrar o Windows-Use via JSON Lines UTF-8."""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import uuid
from dataclasses import dataclass, field
from typing import Any

# Evita downloads e telemetria em segundo plano ao carregar provedores do windows_use.
os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")
os.environ.setdefault("ANONYMIZED_TELEMETRY", "False")

MAX_LINE_BYTES = 65_536
VALID_PROVIDERS = {"gemini", "anthropic", "openai", "ollama"}
VALID_MODES = {"chat", "tasks"}
SECRET_PATTERN = re.compile(
    r"(AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9\-_]{16,}|Bearer\s+[A-Za-z0-9\-_.=]+)"
)
SENSITIVE_HINTS = (
    "powershell",
    "pwsh",
    "cmd.exe",
    "remove-item",
    "move-item",
    "del ",
    "rm ",
    "rmdir",
    "reg add",
    "reg delete",
    "format ",
    "taskkill",
    "stop-process",
    "shutdown",
)
TOOL_LABELS: dict[str, str] = {
    "click_tool": "Clicando na tela",
    "type_tool": "Digitando texto",
    "app_tool": "Abrindo ou alternando janela",
    "shell_tool": "Executando comando",
    "shortcut_tool": "Executando atalho",
    "scroll_tool": "Rolando janela",
    "move_tool": "Movendo cursor",
    "wait_tool": "Aguardando janela",
    "scrape_tool": "Lendo conteúdo da tela",
    "desktop_tool": "Gerenciando áreas de trabalho",
    "file_tool": "Organizando arquivos",
    "memory_tool": "Consultando memória local",
    "multi_select_tool": "Selecionando itens",
    "multi_edit_tool": "Editando múltiplos itens",
}

WRITE_LOCK = threading.Lock()


def format_tool_step(tool_name: str, tool_params: Any) -> str:
    """Traduz nome e parâmetros seguros de uma ferramenta do Windows-Use para exibição ao vivo.

    Parâmetros:
    - tool_name: identificador técnico da ferramenta (`click_tool`, `app_tool`, etc.).
    - tool_params: dicionário de parâmetros emitido pelo agente.

    Retorno:
    - Resumo curto em português sem vazar conteúdo sensível.
    """
    label = TOOL_LABELS.get(tool_name, f"Executando {tool_name}")
    if not isinstance(tool_params, dict):
        return label
    detail = ""
    if tool_name == "app_tool" and tool_params.get("name"):
        detail = str(tool_params["name"]).strip()
    elif tool_name == "shortcut_tool" and tool_params.get("shortcut"):
        detail = str(tool_params["shortcut"]).strip()
    elif tool_name == "desktop_tool" and tool_params.get("action"):
        detail = str(tool_params["action"]).strip()
    if detail:
        safe_detail = redact_secrets(" ".join(detail.split()))[:36]
        return f"{label} ({safe_detail})"
    return label


class _ApprovalAbort(BaseException):
    """Interrupção imediata do loop do `Agent` quando o usuário nega ou cancela um passo sensível."""


def classify_sensitive_tool(tool_name: str, tool_params: Any) -> tuple[str, str, str] | None:
    """Identifica chamadas de ferramentas que exigem aprovação humana antes da execução.

    Parâmetros:
    - tool_name: identificador da ferramenta selecionada pelo agente.
    - tool_params: dicionário de parâmetros proposto para a chamada.

    Retorno:
    - Tupla `(tool_label, risk_level, preview)` quando há risco; `None` para ações rotineiras.
    """
    params = tool_params if isinstance(tool_params, dict) else {}

    if tool_name == "shell_tool":
        command = " ".join(str(params.get("command", "")).split())[:240]
        return ("Shell Tool", "high", f"Executar comando PowerShell: {command or '(vazio)'}")

    if tool_name == "file_tool":
        mode = str(params.get("mode", "")).lower()
        target = " ".join(str(params.get("path", "")).split())[:180]
        dest = " ".join(str(params.get("destination", "")).split())[:120]
        if mode in {"delete", "move"}:
            verb = "Apagar" if mode == "delete" else "Mover"
            detail = f"{verb} {target}" + (f" -> {dest}" if dest else "")
            return ("File Tool", "high", detail)
        if mode in {"write", "copy"}:
            verb = "Gravar" if mode == "write" else "Copiar"
            detail = f"{verb} {target}" + (f" -> {dest}" if dest else "")
            return ("File Tool", "medium", detail)
        return None

    if tool_name == "multi_edit_tool":
        return ("Multi-Edit Tool", "high", "Aplicar múltiplas edições ou movimentos em lote.")

    if tool_name == "app_tool":
        mode = str(params.get("mode", "")).lower()
        name = str(params.get("name", "")).strip()
        lowered_name = name.lower()
        if mode == "launch" and any(
            token in lowered_name
            for token in ("powershell", "pwsh", "cmd", "terminal", "regedit", "diskpart")
        ):
            return ("App / Shell", "high", f"Abrir ferramenta de sistema/terminal: {name}")
        return None

    if tool_name == "shortcut_tool":
        keys = str(params.get("shortcut", "")).lower()
        if any(token in keys for token in ("f4", "del", "delete", "win+r")):
            return ("Atalho de sistema", "high", f"Executar atalho sensível: {keys}")
        return None

    if tool_name == "type_tool":
        typed = str(params.get("text", "")).lower()
        if any(hint in typed for hint in SENSITIVE_HINTS):
            return ("Entrada sensível", "high", f"Digitar comando potencialmente destrutivo: {params.get('text', '')[:120]}")

    return None


def redact_secrets(text: str) -> str:
    """Remove padrões conhecidos de chaves e tokens antes de emitir mensagens ou logs.

    Parâmetros:
    - text: texto bruto que pode conter credenciais acidentais de stderr ou exceções.

    Retorno:
    - Texto higienizado com tokens substituídos por marcador fixo.
    """
    return SECRET_PATTERN.sub("[REDACTED]", text)


def emit_event(payload: dict[str, Any]) -> None:
    """Escreve um único evento JSON Lines no stdout de forma thread-safe.

    Parâmetros:
    - payload: dicionário serializável com `type` e demais campos do contrato v1.
    """
    envelope = {"v": 1, **payload}
    line = json.dumps(envelope, ensure_ascii=False)
    with WRITE_LOCK:
        sys.stdout.write(line + "\n")
        sys.stdout.flush()


@dataclass
class ApprovalWaiter:
    """Sincroniza a pausa do agente até o Core Rust responder com allow/deny ou cancelar."""

    event: threading.Event = field(default_factory=threading.Event)
    allowed: bool = False


@dataclass
class HostConfig:
    """Configuração ativa entregue pelo comando `init` do Core Rust em memória."""

    auth_mode: str = "subscription"
    provider: str = "gemini"
    model_id: str = "gemini-2.5-flash"
    cli_path: str | None = None
    max_steps: int = 25
    blocked_window_titles: list[str] = field(
        default_factory=lambda: [
            "Tokibi Desktop",
            "Tokibi Top Notch",
            "Barra do Tokibi",
            "TokibiWallpaperHost",
        ]
    )


class CliSubscriptionLLM:
    """Adaptador `BaseChatLLM` que delega inferência aos CLIs oficiais autenticados por assinatura."""

    def __init__(self, provider: str, model_id: str, cli_path: str) -> None:
        """Inicializa o adaptador apontando apenas para o binário oficial resolvido pelo Core.

        Parâmetros:
        - provider: `"gemini"` (Gemini CLI) ou `"openai"` (Codex CLI).
        - model_id: identificador do modelo configurado pelo usuário.
        - cli_path: caminho absoluto do CLI validado pelo Core Rust.
        """
        self._provider = provider
        self._model = model_id
        self._cli_path = cli_path

    @property
    def model_name(self) -> str:
        """Retorna o nome do modelo ativo para telemetria local do agente."""
        return self._model

    @property
    def provider(self) -> str:
        """Retorna o identificador do provedor ativo."""
        return self._provider

    def get_metadata(self) -> Any:
        """Informa metadados mínimos compatíveis com `BaseChatLLM`."""
        from windows_use.providers.views import Metadata

        return Metadata(name=self._model, context_window=128_000, owned_by=self._provider)

    def _serialize_messages(self, messages: Any, tools: list[Any]) -> str:
        """Converte mensagens e esquemas de ferramentas em um único prompt estruturado.

        Parâmetros:
        - messages: lista de mensagens (`SystemMessage`, `HumanMessage`, `AIMessage`, `ToolMessage`).
        - tools: lista de ferramentas do `Windows-Use` disponíveis na etapa atual.
        """
        parts: list[str] = []
        # Resume o histórico recente mantendo contexto de sistema e o último estado da área de trabalho.
        for msg in list(messages)[-10:]:
            role = type(msg).__name__.replace("Message", "").upper()
            content = getattr(msg, "content", "") or ""
            name = getattr(msg, "name", None)
            if name:
                params = getattr(msg, "params", {})
                parts.append(f"[{role} {name}({params})]: {str(content)[:1200]}")
            else:
                parts.append(f"[{role}]: {str(content)[:3500]}")

        if tools:
            tool_lines = []
            # Descreve cada ferramenta permitida do Windows-Use com seus parâmetros principais.
            for tool in tools:
                schema = getattr(tool, "schema", {}) or {}
                t_name = schema.get("name", getattr(tool, "name", "tool"))
                t_desc = str(schema.get("description", ""))[:160]
                props = list(((schema.get("parameters") or {}).get("properties") or {}).keys())
                tool_lines.append(f"- {t_name}({', '.join(props)}): {t_desc}")
            parts.append(
                "\n[FERRAMENTAS DISPONÍVEIS]\n"
                + "\n".join(tool_lines)
                + '\n\nResponda EXCLUSIVAMENTE com um único objeto JSON válido no formato: '
                + '{"thought": "breve raciocínio", "tool": "nome_da_ferramenta", "params": {...}}'
            )
        return "\n\n".join(parts)

    def _bounded_cli_prompt(self, prompt_text: str, max_chars: int = 24_000) -> str:
        """Limita o tamanho do prompt enviado por linha de comando no Windows preservando início e fim.

        Parâmetros:
        - prompt_text: texto completo serializado com contexto e ferramentas.
        - max_chars: limite seguro abaixo do teto de 32 KB do `CreateProcessW`.

        Retorno:
        - Prompt completo ou resumido no miolo mantendo instruções iniciais e estado atual.
        """
        if len(prompt_text) <= max_chars:
            return prompt_text
        head = prompt_text[:8_000]
        tail = prompt_text[-(max_chars - 8_100) :]
        return f"{head}\n\n[... histórico intermediário omitido ...]\n\n{tail}"

    def _run_cli(self, prompt_text: str) -> str:
        """Executa o CLI oficial em modo não interativo e extrai a resposta textual.

        Parâmetros:
        - prompt_text: texto completo já formatado para o CLI.

        Retorno:
        - Resposta textual extraída da saída JSON/JSONL do CLI.
        """
        creationflags = 0x0800_0000 if os.name == "nt" else 0
        is_agy = "agy" in os.path.basename(self._cli_path).lower()
        cli_input: str | None = prompt_text
        cli_cwd: str | None = None

        if is_agy:
            # O Antigravity CLI recebe o prompt diretamente via `-p=<texto>` e não lê stdin em modo texto.
            bounded_prompt = self._bounded_cli_prompt(prompt_text)
            cli_args = [
                self._cli_path,
                "--output-format",
                "json",
                "--disable-slash-commands",
                "--sandbox",
            ]
            if self._model and not self._model.startswith("gemini-2."):
                cli_args.extend(["--model", self._model])
            cli_args.append(f"-p={bounded_prompt}")
            cli_input = None
            agy_ctx_dir = os.path.join(tempfile.gettempdir(), "tokibi-agy-ctx")
            os.makedirs(agy_ctx_dir, exist_ok=True)
            cli_cwd = agy_ctx_dir
        elif self._provider == "gemini":
            cli_args = [
                self._cli_path,
                "-p",
                "Siga exatamente as instruções e o contexto fornecidos na entrada padrão.",
                "--output-format",
                "json",
                "-m",
                self._model,
            ]
        else:
            cli_args = [
                self._cli_path,
                "exec",
                "--json",
                "--skip-git-repo-check",
                "--sandbox",
                "read-only",
            ]
            if self._model and self._model != "gpt-5.2-codex":
                cli_args.extend(["-m", self._model])
            cli_args.append("-")

        # Scripts .cmd/.bat instalados por npm precisam passar por cmd.exe no Windows sem abrir janela.
        if os.name == "nt" and self._cli_path.lower().endswith((".cmd", ".bat")):
            cmd = ["cmd.exe", "/d", "/s", "/c", *cli_args]
        else:
            cmd = cli_args

        proc = subprocess.run(
            cmd,
            cwd=cli_cwd,
            input=cli_input,
            text=True,
            encoding="utf-8",
            errors="replace",
            capture_output=True,
            timeout=120,
            creationflags=creationflags,
        )
        if proc.returncode != 0:
            err = redact_secrets((proc.stderr or proc.stdout or "").strip())[:220]
            if "auth" in err.lower() or "login" in err.lower() or "credential" in err.lower():
                raise RuntimeError(f"hook_auth_required:Faça login no CLI oficial em Ajustes ({err}).")
            raise RuntimeError(f"hook_cli_failed:CLI retornou erro ({err or proc.returncode}).")

        stdout_text = (proc.stdout or "").strip()
        if self._provider == "gemini":
            try:
                start = stdout_text.find("{")
                parsed = json.loads(stdout_text[start:]) if start >= 0 else {}
                if isinstance(parsed, dict):
                    for key in ("response", "result", "content", "text"):
                        if key in parsed and parsed[key]:
                            return str(parsed[key])
            except json.JSONDecodeError:
                pass
            return stdout_text

        # Para Codex CLI (`--json`), coleta a última mensagem de texto emitida no stream JSONL.
        last_message = ""
        for line in stdout_text.splitlines():
            line = line.strip()
            if not line.startswith("{"):
                continue
            try:
                item = json.loads(line)
            except json.JSONDecodeError:
                continue
            if item.get("type") == "item.completed":
                inner = item.get("item") or {}
                if inner.get("type") == "agent_message" and inner.get("text"):
                    last_message = str(inner["text"])
            elif item.get("type") == "agent_message" and item.get("content"):
                last_message = str(item["content"])
        return last_message or stdout_text

    def invoke(
        self,
        messages: Any,
        tools: list[Any] | None = None,
        structured_output: Any = None,
        json_mode: bool = False,
    ) -> Any:
        """Executa uma rodada síncrona de inferência via CLI oficial e devolve `LLMEvent`.

        Parâmetros:
        - messages: histórico de mensagens da conversa ou loop do agente.
        - tools: ferramentas do `Windows-Use` quando rodando no modo `Tasks`.
        - structured_output: parâmetro mantido por compatibilidade de protocolo.
        - json_mode: parâmetro mantido por compatibilidade de protocolo.
        """
        from windows_use.providers.events import LLMEvent, LLMEventType, Thinking, ToolCall
        from windows_use.providers.views import TokenUsage

        active_tools = list(tools or [])
        prompt_text = self._serialize_messages(messages, active_tools)
        raw_reply = self._run_cli(prompt_text)

        if not active_tools:
            return LLMEvent(
                type=LLMEventType.TEXT,
                content=raw_reply,
                usage=TokenUsage(),
            )

        # Extrai o JSON da chamada de ferramenta mesmo quando o modelo envolve em bloco ```json.
        tool_name = "done_tool"
        tool_params: dict[str, Any] = {"answer": raw_reply}
        thought = ""
        start = raw_reply.find("{")
        end = raw_reply.rfind("}")
        if start >= 0 and end > start:
            try:
                parsed = json.loads(raw_reply[start : end + 1])
                if isinstance(parsed, dict) and isinstance(parsed.get("tool"), str):
                    tool_name = parsed["tool"]
                    raw_params = parsed.get("params")
                    tool_params = raw_params if isinstance(raw_params, dict) else {}
                    thought = str(parsed.get("thought", ""))
            except json.JSONDecodeError:
                pass

        if thought and "thought" not in tool_params:
            tool_params = {"thought": thought, **tool_params}

        return LLMEvent(
            type=LLMEventType.TOOL_CALL,
            thinking=Thinking(content=thought) if thought else None,
            tool_call=ToolCall(
                id=f"cli-{uuid.uuid4().hex[:8]}",
                name=tool_name,
                params=tool_params,
            ),
            usage=TokenUsage(),
        )

    async def ainvoke(
        self,
        messages: Any,
        tools: list[Any] | None = None,
        structured_output: Any = None,
        json_mode: bool = False,
    ) -> Any:
        """Versão assíncrona compatível com `BaseChatLLM` executando em thread separada."""
        import asyncio

        return await asyncio.to_thread(self.invoke, messages, tools, structured_output, json_mode)


class TokibiAgentHost:
    """Gerencia o ciclo de vida das tarefas, aprovação humana e integração opcional com Windows-Use."""

    def __init__(self) -> None:
        """Inicializa estado em memória sem ler ou gravar credenciais em disco."""
        self.config = HostConfig()
        self._lock = threading.Lock()
        self._cancel_flags: dict[str, threading.Event] = {}
        self._approvals: dict[str, ApprovalWaiter] = {}

    def handle_command(self, message: dict[str, Any]) -> bool:
        """Valida e despacha um comando JSON Lines vindo do Core Rust.

        Parâmetros:
        - message: objeto JSON já decodificado do stdin.

        Retorno:
        - `False` quando o comando `shutdown` solicita encerramento limpo; `True` caso contrário.
        """
        cmd_id = message.get("id")
        command = message.get("command")
        if not isinstance(cmd_id, int) or cmd_id <= 0 or not isinstance(command, str):
            emit_event(
                {
                    "type": "error",
                    "id": cmd_id if isinstance(cmd_id, int) else 0,
                    "code": "invalid_command",
                    "safeMessage": "Envelope de comando inválido.",
                }
            )
            return True

        if command == "shutdown":
            self._cancel_all()
            emit_event({"type": "ack", "id": cmd_id, "command": "shutdown"})
            return False

        if command == "init":
            self._apply_init(cmd_id, message)
            return True

        if command == "cancelTask":
            task_id = str(message.get("taskId", ""))
            self._cancel_task(task_id)
            emit_event({"type": "ack", "id": cmd_id, "command": "cancelTask"})
            return True

        if command == "approvalResponse":
            self._resolve_approval(
                str(message.get("stepId", "")),
                str(message.get("decision", "deny")) == "allow",
            )
            emit_event({"type": "ack", "id": cmd_id, "command": "approvalResponse"})
            return True

        if command == "runTask":
            emit_event({"type": "ack", "id": cmd_id, "command": "runTask"})
            worker = threading.Thread(
                target=self._run_task_worker,
                args=(cmd_id, message),
                daemon=True,
            )
            worker.start()
            return True

        if command == "refreshSuggestions":
            emit_event({"type": "ack", "id": cmd_id, "command": "refreshSuggestions"})
            worker = threading.Thread(
                target=self._refresh_suggestions_worker,
                args=(cmd_id, message),
                daemon=True,
            )
            worker.start()
            return True

        if command == "summarizeRoutine":
            emit_event({"type": "ack", "id": cmd_id, "command": "summarizeRoutine"})
            worker = threading.Thread(
                target=self._summarize_routine_worker,
                args=(cmd_id, message),
                daemon=True,
            )
            worker.start()
            return True

        emit_event(
            {
                "type": "error",
                "id": cmd_id,
                "code": "unsupported_command",
                "safeMessage": f"Comando não suportado: {command}",
            }
        )
        return True

    def _apply_init(self, cmd_id: int, message: dict[str, Any]) -> None:
        """Atualiza provedor, modelo e janelas bloqueadas a partir do comando `init`.

        Parâmetros:
        - cmd_id: identificador único do comando recebido.
        - message: payload contendo `provider`, `modelId`, `maxSteps` e `blockedWindowTitles`.
        """
        provider = str(message.get("provider", "gemini")).lower()
        if provider not in VALID_PROVIDERS:
            emit_event(
                {
                    "type": "error",
                    "id": cmd_id,
                    "code": "invalid_provider",
                    "safeMessage": "Provedor não suportado.",
                }
            )
            return

        max_steps = message.get("maxSteps", 25)
        if not isinstance(max_steps, int) or not (1 <= max_steps <= 50):
            max_steps = 25

        blocked = message.get("blockedWindowTitles")
        blocked_titles = (
            [str(item)[:80] for item in blocked[:16]]
            if isinstance(blocked, list)
            else self.config.blocked_window_titles
        )

        auth_mode = str(message.get("authMode", "subscription")).lower()
        if auth_mode not in {"subscription", "api_key"}:
            auth_mode = "subscription"
        cli_path = message.get("cliPath")
        clean_cli_path = str(cli_path) if isinstance(cli_path, str) and cli_path.strip() else None

        with self._lock:
            self.config = HostConfig(
                auth_mode=auth_mode,
                provider=provider,
                model_id=str(message.get("modelId", self.config.model_id))[:80],
                cli_path=clean_cli_path,
                max_steps=max_steps,
                blocked_window_titles=blocked_titles,
            )
        emit_event({"type": "ack", "id": cmd_id, "command": "init"})

    def _cancel_task(self, task_id: str) -> None:
        """Sinaliza cancelamento imediato de uma tarefa e desbloqueia aprovações pendentes.

        Parâmetros:
        - task_id: identificador da tarefa a interromper.
        """
        with self._lock:
            cancel_event = self._cancel_flags.get(task_id)
            if cancel_event is not None:
                cancel_event.set()
            # Desbloqueia qualquer waiter pendente para evitar thread presa após Esc.
            for waiter in self._approvals.values():
                waiter.allowed = False
                waiter.event.set()

    def _cancel_all(self) -> None:
        """Cancela todas as tarefas ativas durante o desligamento do processo."""
        with self._lock:
            for cancel_event in self._cancel_flags.values():
                cancel_event.set()
            for waiter in self._approvals.values():
                waiter.allowed = False
                waiter.event.set()

    def _resolve_approval(self, step_id: str, allowed: bool) -> None:
        """Libera a thread pausada aguardando decisão humana para um passo sensível.

        Parâmetros:
        - step_id: identificador do passo aguardando confirmação.
        - allowed: `True` quando o usuário clicou em Permitir; `False` para negar.
        """
        with self._lock:
            waiter = self._approvals.get(step_id)
        if waiter is not None:
            waiter.allowed = allowed
            waiter.event.set()

    def _request_approval(
        self, task_id: str, tool: str, risk_level: str, preview: str, cancel_event: threading.Event
    ) -> bool:
        """Emite `approvalRequest` ao Core Rust e bloqueia até aprovação, negação ou cancelamento.

        Parâmetros:
        - task_id: identificador da tarefa dona do passo.
        - tool: nome da ferramenta (`Shell Tool`, `File Tool`, etc.).
        - risk_level: `"medium"` ou `"high"`.
        - preview: resumo legível da ação proposta para exibição ao usuário.
        - cancel_event: sinalizador de cancelamento global (`Esc`).

        Retorno:
        - `True` somente quando o usuário aprova explicitamente e a tarefa não foi cancelada.
        """
        step_id = f"stp-{uuid.uuid4().hex[:10]}"
        waiter = ApprovalWaiter()
        with self._lock:
            self._approvals[step_id] = waiter

        emit_event(
            {
                "type": "approvalRequest",
                "taskId": task_id,
                "stepId": step_id,
                "tool": tool,
                "riskLevel": risk_level,
                "preview": redact_secrets(preview)[:512],
            }
        )

        # Aguarda em intervalos curtos para responder prontamente ao cancelamento via Esc.
        while not waiter.event.wait(timeout=0.15):
            if cancel_event.is_set():
                waiter.allowed = False
                break

        with self._lock:
            self._approvals.pop(step_id, None)
        return waiter.allowed and not cancel_event.is_set()

    def _build_llm(self) -> Any:
        """Instancia o provedor nativo do `windows_use` ou o adaptador CLI por assinatura.

        Retorno:
        - Instância `BaseChatLLM` compatível com `Agent` e chamadas de texto do modo Chat.

        Erros:
        - Levanta `RuntimeError` com código estável se faltar assinatura/CLI ou chave no cofre.
        """
        provider = self.config.provider
        model_id = self.config.model_id
        auth_mode = self.config.auth_mode

        if provider == "ollama":
            from windows_use.providers.ollama import ChatOllama

            return ChatOllama(model=model_id)

        if auth_mode == "subscription":
            if provider in {"gemini", "openai"}:
                if not self.config.cli_path or not os.path.isfile(self.config.cli_path):
                    raise RuntimeError(
                        f"hook_not_installed:CLI oficial de {provider} não encontrado. Configure em Ajustes."
                    )
                return CliSubscriptionLLM(provider=provider, model_id=model_id, cli_path=self.config.cli_path)
            raise RuntimeError(
                "hook_unsupported:Anthropic/Claude requer Chave de API no Cofre ou troque para Gemini/OpenAI/Ollama."
            )

        if provider == "gemini":
            api_key = os.environ.get("TOKIBI_AGENT_API_KEY") or os.environ.get("GOOGLE_API_KEY")
            if not api_key:
                raise RuntimeError("missing_api_key:Chave do provedor Gemini não configurada em Ajustes.")
            from windows_use.providers.google import ChatGoogle

            return ChatGoogle(model=model_id, api_key=api_key)

        if provider == "anthropic":
            api_key = os.environ.get("TOKIBI_AGENT_API_KEY") or os.environ.get("ANTHROPIC_API_KEY")
            if not api_key:
                raise RuntimeError("missing_api_key:Chave do provedor Claude não configurada em Ajustes.")
            from windows_use.providers.anthropic import ChatAnthropic

            return ChatAnthropic(model=model_id, api_key=api_key)

        api_key = os.environ.get("TOKIBI_AGENT_API_KEY") or os.environ.get("OPENAI_API_KEY")
        if not api_key:
            raise RuntimeError("missing_api_key:Chave do provedor OpenAI não configurada em Ajustes.")
        from windows_use.providers.openai import ChatOpenAI

        return ChatOpenAI(model=model_id, api_key=api_key)

    def _invoke_text(self, llm: Any, system_text: str, user_text: str) -> str:
        """Executa uma chamada simples de texto no provedor `BaseChatLLM` do `windows_use`.

        Parâmetros:
        - llm: instância do provedor (`ChatGoogle`, `ChatAnthropic`, `ChatOpenAI` ou `ChatOllama`).
        - system_text: instrução de sistema enviada antes da pergunta.
        - user_text: texto principal do usuário.

        Retorno:
        - Conteúdo textual retornado pelo modelo.
        """
        from windows_use.messages import HumanMessage, SystemMessage
        from windows_use.providers.events import LLMEventType

        event = llm.invoke(
            [
                SystemMessage(content=system_text),
                HumanMessage(content=user_text),
            ]
        )
        if getattr(event, "type", None) == LLMEventType.ERROR:
            raise RuntimeError(f"llm_error:{getattr(event, 'content', 'Falha na resposta da IA.')}")
        return str(getattr(event, "content", "") or "")

    def _run_task_worker(self, cmd_id: int, message: dict[str, Any]) -> None:
        """Executa modo `chat` ou `tasks` em thread dedicada sem bloquear o loop de stdin.

        Parâmetros:
        - cmd_id: identificador do comando `runTask`.
        - message: payload contendo `taskId`, `mode`, `prompt` e `memoryFacts`.
        """
        task_id = str(message.get("taskId", f"tsk-{cmd_id}"))
        mode = str(message.get("mode", "tasks"))
        prompt = str(message.get("prompt", "")).strip()
        facts = message.get("memoryFacts") or []

        if mode not in VALID_MODES or not prompt:
            emit_event(
                {
                    "type": "error",
                    "id": cmd_id,
                    "taskId": task_id,
                    "code": "invalid_task",
                    "safeMessage": "Modo ou prompt inválido.",
                }
            )
            return

        cancel_event = threading.Event()
        with self._lock:
            self._cancel_flags[task_id] = cancel_event

        try:
            llm = self._build_llm()
            facts_text = "\n".join(f"- {str(item)[:180]}" for item in facts[:16])

            if mode == "chat":
                system_ctx = (
                    "Você é o assistente do Tokibi Desktop no modo Chat. "
                    "Responda em português do Brasil de forma concisa sem alterar janelas do Windows.\n"
                    f"Contexto da rotina do usuário:\n{facts_text}"
                )
                content = self._invoke_text(llm, system_ctx, prompt)
                if not cancel_event.is_set():
                    emit_event({"type": "chatDelta", "taskId": task_id, "chunk": content, "done": True})
                    emit_event(
                        {
                            "type": "taskCompleted",
                            "taskId": task_id,
                            "summary": "Resposta concluída no modo Chat.",
                            "stepsExecuted": 1,
                        }
                    )
                return

            emit_event(
                {
                    "type": "step",
                    "taskId": task_id,
                    "stepId": "stp-init",
                    "tool": "UIA3",
                    "summary": "Conectando ao Windows-Use e mapeando janelas visíveis...",
                    "index": 1,
                }
            )

            try:
                from windows_use.agent import Agent, EventType
            except ImportError:
                emit_event(
                    {
                        "type": "error",
                        "id": cmd_id,
                        "taskId": task_id,
                        "code": "windows_use_not_installed",
                        "safeMessage": "Pacote windows-use não encontrado no ambiente Python do TokibiAgentHost.",
                    }
                )
                return

            if cancel_event.is_set():
                return

            blocked = ", ".join(self.config.blocked_window_titles)
            extra_instructions = [
                f"Nunca clique nem feche as janelas próprias do Tokibi: {blocked}.",
                "Responda ao usuário em português do Brasil ao finalizar.",
            ]
            if facts_text:
                extra_instructions.append(f"Fatos da rotina do usuário:\n{facts_text}")

            steps_counter = [0]

            def on_agent_event(ev: Any) -> None:
                """Encaminha passos ao vivo do Windows-Use para a pílula do Top Notch sem escrever no stdout bruto."""
                if cancel_event.is_set():
                    return
                ev_type = getattr(ev, "type", None)
                data = getattr(ev, "data", {}) or {}
                if ev_type == EventType.THOUGHT:
                    raw_thought = " ".join(str(data.get("thought", "")).split())
                    if raw_thought:
                        emit_event(
                            {
                                "type": "step",
                                "taskId": task_id,
                                "stepId": f"stp-t-{steps_counter[0]}",
                                "tool": "Pensamento",
                                "summary": redact_secrets(raw_thought)[:96],
                                "index": steps_counter[0] + 1,
                            }
                        )
                elif ev_type == EventType.TOOL_CALL:
                    steps_counter[0] += 1
                    tool_name = str(data.get("tool_name", "tool"))
                    summary = format_tool_step(tool_name, data.get("tool_params"))
                    emit_event(
                        {
                            "type": "step",
                            "taskId": task_id,
                            "stepId": f"stp-{steps_counter[0]}",
                            "tool": tool_name,
                            "summary": summary,
                            "index": steps_counter[0],
                        }
                    )
                elif ev_type == EventType.TOOL_RESULT and data.get("is_success") is False:
                    emit_event(
                        {
                            "type": "step",
                            "taskId": task_id,
                            "stepId": f"stp-r-{steps_counter[0]}",
                            "tool": "Ajuste",
                            "summary": "Ação não concluiu; tentando próximo passo...",
                            "index": max(1, steps_counter[0]),
                        }
                    )

            # Desativa log_to_console para evitar que Rich escreva texto fora do protocolo JSON Lines em stdout.
            agent = Agent(
                instructions=extra_instructions,
                llm=llm,
                max_steps=self.config.max_steps,
                use_vision=False,
                log_to_console=False,
                log_to_file=False,
                event_subscriber=on_agent_event,
            )

            # Intercepta ferramentas sensíveis no momento real da decisão do modelo antes de executá-las.
            orig_execute = agent.registry.execute

            def guarded_execute(tool_name: str, tool_params: dict[str, Any], desktop: Any = None) -> Any:
                """Solicita confirmação humana antes de executar ferramentas destrutivas ou de shell."""
                sensitive = classify_sensitive_tool(tool_name, tool_params)
                if sensitive is not None:
                    tool_label, risk_level, preview = sensitive
                    approved = self._request_approval(task_id, tool_label, risk_level, preview, cancel_event)
                    if not approved:
                        cancel_event.set()
                        emit_event(
                            {
                                "type": "error",
                                "id": cmd_id,
                                "taskId": task_id,
                                "code": "approval_denied",
                                "safeMessage": "Execução recusada ou cancelada pelo usuário.",
                            }
                        )
                        raise _ApprovalAbort()
                return orig_execute(tool_name=tool_name, tool_params=tool_params, desktop=desktop)

            agent.registry.execute = guarded_execute
            result = agent.invoke(task=prompt)

            if not cancel_event.is_set():
                if getattr(result, "is_done", False):
                    summary = getattr(result, "content", None) or "Tarefa concluída."
                    emit_event(
                        {
                            "type": "taskCompleted",
                            "taskId": task_id,
                            "summary": redact_secrets(str(summary))[:500],
                            "stepsExecuted": max(1, steps_counter[0]),
                        }
                    )
                else:
                    err_text = getattr(result, "error", None) or "Não foi possível concluir a tarefa."
                    emit_event(
                        {
                            "type": "error",
                            "id": cmd_id,
                            "taskId": task_id,
                            "code": "agent_incomplete",
                            "safeMessage": redact_secrets(str(err_text))[:240],
                        }
                    )
        except _ApprovalAbort:
            return
        except RuntimeError as err:
            raw = str(err)
            code, _, msg = raw.partition(":")
            emit_event(
                {
                    "type": "error",
                    "id": cmd_id,
                    "taskId": task_id,
                    "code": code or "runtime_error",
                    "safeMessage": redact_secrets(msg or raw)[:240],
                }
            )
        except Exception as err:
            emit_event(
                {
                    "type": "error",
                    "id": cmd_id,
                    "taskId": task_id,
                    "code": "agent_execution_failed",
                    "safeMessage": redact_secrets(f"Falha ao executar tarefa: {type(err).__name__}: {err}")[:240],
                }
            )
        finally:
            with self._lock:
                self._cancel_flags.pop(task_id, None)

    def _refresh_suggestions_worker(self, cmd_id: int, message: dict[str, Any]) -> None:
        """Solicita em background novas sugestões estruturadas à LLM quando disponível.

        Parâmetros:
        - cmd_id: identificador do comando `refreshSuggestions`.
        - message: contexto contendo `stage`, `timeWindow`, `memoryFacts` e `recentIntents`.
        """
        try:
            llm = self._build_llm()
            facts = message.get("memoryFacts") or []
            recent = message.get("recentIntents") or []
            time_window = str(message.get("timeWindow", "morning"))
            prompt = (
                "Gere até 6 sugestões curtas de rotina para o launcher Tokibi Desktop em JSON puro.\n"
                "Formato obrigatório: lista de objetos com chaves id, mode ('chat'|'tasks'), "
                "slotKind ('habit'|'context'|'discovery'), title (até 72 chars), prompt, icon, timeWindows (lista), apps (lista).\n"
                f"Turno atual: {time_window}\nFatos: {facts}\nPedidos recentes: {recent}"
            )
            raw_text = self._invoke_text(llm, "Responda apenas com JSON válido.", prompt)
            start = raw_text.find("[")
            end = raw_text.rfind("]")
            candidates = json.loads(raw_text[start : end + 1]) if start >= 0 and end > start else []
            if isinstance(candidates, list):
                emit_event({"type": "suggestionsReady", "id": cmd_id, "candidates": candidates[:12]})
        except Exception:
            # Falhas em atualização assíncrona preservam o cache local existente sem interromper o usuário.
            emit_event({"type": "suggestionsReady", "id": cmd_id, "candidates": []})

    def _summarize_routine_worker(self, cmd_id: int, message: dict[str, Any]) -> None:
        """Extrai até 2 fatos curtos após uma tarefa concluída para sugerir atualização na memória.

        Parâmetros:
        - cmd_id: identificador do comando `summarizeRoutine`.
        - message: resumo da tarefa concluída e fatos já salvos.
        """
        task_id = str(message.get("taskId", ""))
        try:
            llm = self._build_llm()
            prompt_text = str(message.get("prompt", ""))[:240]
            existing = message.get("existingFacts") or []
            query = (
                "Resuma no máximo 1 hábito útil e curto (até 110 caracteres) observado nesta tarefa, "
                "em JSON com chave 'facts' (lista de strings). Se não houver padrão relevante, retorne {\"facts\": []}.\n"
                f"Tarefa: {prompt_text}\nFatos já existentes: {existing[:16]}"
            )
            raw_text = self._invoke_text(llm, "Responda apenas com JSON válido.", query)
            start = raw_text.find("{")
            end = raw_text.rfind("}")
            parsed = json.loads(raw_text[start : end + 1]) if start >= 0 and end > start else {}
            facts = parsed.get("facts", []) if isinstance(parsed, dict) else []
            emit_event({"type": "routineFactsExtracted", "taskId": task_id, "facts": facts[:2]})
        except Exception:
            emit_event({"type": "routineFactsExtracted", "taskId": task_id, "facts": []})


def main() -> None:
    """Loop principal de leitura JSON Lines UTF-8 do stdin até `shutdown` ou EOF."""
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    host = TokibiAgentHost()
    win_use_ver = "not-installed"
    try:
        import importlib.metadata

        win_use_ver = importlib.metadata.version("windows-use")
    except Exception:
        pass

    emit_event(
        {
            "type": "hostReady",
            "windowsUseVersion": win_use_ver,
            "pythonVersion": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        }
    )

    # Lê comandos linha a linha do stdin até receber `shutdown` ou fechamento do pipe pelo Core Rust.
    for raw_line in sys.stdin:
        if len(raw_line.encode("utf-8", errors="ignore")) > MAX_LINE_BYTES:
            emit_event(
                {
                    "type": "error",
                    "id": 0,
                    "code": "line_too_large",
                    "safeMessage": "Linha acima do limite de 64 KiB.",
                }
            )
            continue
        stripped = raw_line.strip()
        if not stripped:
            continue
        try:
            message = json.loads(stripped)
        except json.JSONDecodeError:
            emit_event(
                {
                    "type": "error",
                    "id": 0,
                    "code": "invalid_json",
                    "safeMessage": "JSON malformado no stdin.",
                }
            )
            continue
        if not isinstance(message, dict) or not host.handle_command(message):
            break


if __name__ == "__main__":
    main()
