# Roadmap e critérios de aceite

**Estado:** ativação experimental conectada à interface no monitor principal.

## Progresso atual — 01/12/2026

- Tokibi Desktop é um app independente para wallpaper vivo; Dock AI é só referência da moldura Notch.
- Shell Tauri 2 com moldura, navegação, quatro cenas locais e preferências da prévia.
- Host próprio C#/.NET 10 + WinForms/WebView2 com cena HTML local; fluxo previsto de Progman/WorkerW e monitor primário.
- Core Rust com comandos fechados e protocolo JSON Lines v1 por stdin/stdout. Sem shell, rede, nomes de arquivos ou path vindo da UI.
- `npm run tauri:dev` compila o host antes de abrir Vite/Tauri.
- **Ativar no desktop** inicia o host quando disponível. O estado ativo é confirmado pela cena carregada e pela camada do Explorer.
- O helper adapta a composição a retângulos anônimos dos ícones, usando somente o monitor primário; a margem da cena é ajustável.
- A interface detecta grupos por proximidade, permite nomeá-los e mostra os títulos sobre a cena. Só a âncora normalizada e o título definido pelo usuário ficam salvos localmente.

## Próximas fases

### Fase 1 — Validar o host no Windows

1. Compilar e iniciar o helper Tokibi numa máquina de validação.
2. Confirmar Progman no Windows 11 24H2+ e WorkerW numa versão anterior.
3. Verificar que os ícones mantêm foco, clique, seleção, arraste e menus de contexto.
4. Verificar DPI, fullscreen, janela maximizada, sessão bloqueada, Explorer reiniciado e encerramento abrupto.
5. Confirmar que a preferência de wallpaper do Windows continua intacta.

**Saída:** capturas e registro por versão do Windows, decisões sobre fallback e correções no host.

### Fase 2 — Refinar a integração dos ícones reais

- Validar margem e áreas atmosféricas com ícones reais em diferentes configurações de escala e monitor.
- Validar a correspondência espacial dos títulos quando o usuário move os grupos de ícones.
- Sincronizar tema, movimento, margem e títulos entre controles e cena ativa.
- Medir animação, consumo de CPU/GPU/memória e comportamento ao cobrir o desktop.

**Saída:** um tema com ciclo de vida recuperável e controles Tokibi conectados.

### Fase 3 — Empacotar o MVP

- Incluir helper e runtime necessário no bundle Tauri com caminho e versão estáveis.
- Revisar licenças e proveniência de cada dependência e arte.
- Validar instalação, atualização, remoção e recuperação após queda do Explorer.
- Implementar pausa automática e modo estático antes de distribuição pública.

**Saída:** build instalável com logs de validação e rollback.

### Fase 4 — Expandir

- Vários monitores e escalas distintas.
- Novos ambientes dark gothic originais e variações visuais.
- Importação de temas locais só depois de sandbox offline, política de conteúdo e limites de pacote.

## Critérios de aceite do MVP

### Produto e fluxo

- Ativar, pausar e trocar tema a partir das configurações Tokibi.
- Prévia funciona sem iniciar o wallpaper.
- Arte embarcada tem autoria e proveniência registradas.
- Modo estático ou redução de movimento é fácil de localizar.

### Desktop e compatibilidade

- Ícones mantêm foco, clique, seleção, arraste, menus e atalhos normais do Windows.
- Wallpaper não recebe foco nem intercepta cliques no desktop vazio.
- DPI e dimensões de cada monitor são corretos.
- Fullscreen, janela maximizada sobre o desktop, tela bloqueada e pausa manual interrompem renderização.
- Encerrar Tokibi ou reiniciar Explorer não deixa janela órfã, fundo preto ou wallpaper do sistema perdido.

### Privacidade e desempenho

- Sem rede ou telemetria do wallpaper.
- Nomes, conteúdo, caminhos e identificadores permanentes de arquivo não são lidos nem persistidos.
- Só geometrias temporárias necessárias à cena podem ser usadas no futuro.
- Animação limitada a 30 FPS no MVP e interrompida quando pausada.
- CPU, GPU, memória e bateria medidos numa máquina de referência.

### Distribuição

- Dependências e assets têm licença e proveniência verificadas.
- O helper é empacotado sem caminhos de desenvolvimento.
- Desinstalação remove o host e mantém intacta a configuração de wallpaper do Windows.
