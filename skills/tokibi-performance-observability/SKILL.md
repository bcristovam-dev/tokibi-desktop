---
name: tokibi-performance-observability
description: Orienta a redução de consumo de RAM, CPU e processos ociosos e define padrões leves de observabilidade para o Tokibi Desktop no Windows, Rust, WebView2 e frontend.
---

# Performance e Observabilidade do Tokibi

Use esta skill ao revisar, otimizar ou criar fluxos em segundo plano, sidecars, WebViews, timers, coletores Win32/WinRT, canais IPC e instrumentação operacional. O objetivo é manter o aplicativo leve em RAM e CPU para qualquer usuário sem quebrar funcionalidades existentes.

## 1. Orçamento de processos, RAM e GPU/WebView2

1. **Zero processos sem consumidor ativo**: sidecars (`TokibiWallpaperHost`, `TokibiAgentHost`), conexões WebSocket/seriais e threads auxiliares não devem permanecer rodando nem fazendo polling ativo quando nenhum recurso ligado depende deles.
2. **Pausa real fora da tela**: quando a janela principal estiver minimizada/oculta (`document.visibilityState !== "visible"`) ou o wallpaper estiver coberto, suspenda animações, timers não essenciais e alocação de bitmaps/framebuffers (`canvas` `1×1`).
3. **Sem buffers ou caches duplicados**: reutilize coletores, hashes e assinaturas estruturais em memória em vez de recomputar snapshots completos ou manter múltiplas cópias de bitmaps e listas grandes.

## 2. Polling sob demanda e repouso real (`Condvar` e back-off)

1. **Nunca faça polling cego de alta frequência**: sempre que um worker depender de consumidores opcionais (ex.: áudio WASAPI em `media_wave.rs`, ponte de mídia em `media_smtc.rs`, abas ocultas do frontend), bloqueie em `Condvar` / canal com espera longa e só desperte por evento ou comando explícito.
2. **Eventos nativos primeiro**: priorize notificações do sistema (`WinRT`, `UIA`, `WM_*`, eventos Tauri direcionados) como gatilho primário; use timers periódicos apenas como reconciliador de baixa frequência com back-off em repouso.
3. **Não bloqueie a UI**: consultas Win32, WMI, Registro, HTTP ou disco rodam fora da thread principal e com limites rígidos de tempo e memória.

## 3. Higiene de IPC e mutações DOM

1. **Prefira `emit_to` direcionado em vez de `emit` global**: eventos de alta frequência ou específicos de um módulo (como telemetria do Gadgets Hub ou mídia do Notch) devem alcançar apenas as janelas que realmente os consomem, evitando acordar WebView2 auxiliares para descartar JSON.
2. **Filtre antes de emitir e antes de tocar o DOM**: compare assinatura estrutural no backend antes de serializar/emitir e compare `textContent`/atributos no frontend antes de mutar o DOM.
3. **Abas inativas ficam quietas**: listeners de aba ou preview só devem rodar intervalos periódicos quando a aba/painel correspondente estiver aberto e visível, disparando uma leitura imediata ao entrar em foco.

## 4. Observabilidade leve e segura

1. **Custo próximo de zero**: use contadores atômicos lock-free (`AtomicU64` com `Ordering::Relaxed`) para medir ciclos executados vs. ciclos pulados em repouso (`idle_skips` / `idle_parks`), sem alocar strings nem escrever em disco por tick.
2. **Medição sob demanda**: exponha o snapshot de consumo real (`WorkingSet` em MiB, uptime, estado ativo/ocioso dos workers e economia acumulada) apenas via comando nomeado restrito à janela `main`, consultando APIs Win32 (`GetProcessMemoryInfo` / ToolHelp) sob demanda.
3. **Respeite a segurança**: nunca grave tokens, caminhos pessoais, títulos de abas/arquivos do usuário nem conteúdo de tela em contadores ou no `OperationalLogger`. Eventos discretos de ciclo de vida e degradação continuam usando códigos fechados em [`operational_logging.rs`](../../apps/windows/src-tauri/src/operational_logging.rs) com limite de `4 MiB` e rotação.

## Checklist de revisão

- [ ] Algum timer `setInterval` / `thread::sleep` roda quando a janela está oculta ou a aba/recurso está desativado?
- [ ] Existe `emit(...)` global acordando WebViews que não escutam aquele evento?
- [ ] Trabalhos periódicos liberam handles COM/GDI e caches quando entram em repouso?
- [ ] Há como verificar objetivamente o ganho (contadores atômicos de repouso e snapshot de RAM sob demanda)?
