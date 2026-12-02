# Arquitetura do Tokibi Desktop

**Estado:** ativação experimental no monitor principal. A janela de gerenciamento recebe o estado real do helper.  
**Plataforma alvo:** Windows.  
**Produto:** aplicativo Tokibi independente para wallpapers vivos. A moldura Notch OLED Bento do Tokibi Dock AI é só uma referência visual.

## Ponto de partida

O produto tem shell Tauri 2 próprio, frontend TypeScript/HTML/CSS, quatro cenas vetoriais dark gothic e preferências da prévia salvas localmente. **Ativar no desktop** inicia o helper C#/.NET 10, que prepara a cena em WebView2 e tenta encaixar sua janela atrás dos ícones.

Tokibi Desktop é independente do Tokibi Dock AI. Deskland é referência técnica para o host; moldura, cenas, contratos, configurações, marca e estado do produto são do Tokibi Desktop.

## Componentes

| Componente | Tecnologia | Responsabilidade |
|---|---|---|
| Janela de gerenciamento | Tauri 2, TypeScript, HTML e CSS | Moldura Tokibi, catálogo e prévia local |
| Core | Rust | Allowlist, validação, ciclo de vida do helper e eventos para a UI |
| Host de wallpaper | C#/.NET 10, WinForms, WebView2 e Win32 | Processo separado, cena local, comandos de pausa e camada primária do desktop |
| Renderizador | HTML, CSS, JavaScript e SVG local no WebView2 | Desenho dark gothic sem rede ou conteúdo externo |
| IPC | JSON Lines UTF-8 via stdin/stdout | Comandos e eventos versionados, limitados e fechados |

## Fluxo

```mermaid
flowchart LR
  UI[Tokibi Desktop · Tauri/TypeScript] -->|invoke fechado| CORE[Core Rust]
  CORE -->|JSON Lines por pipes| HOST[TokibiWallpaperHost · C#]
  HOST --> WIN[Progman ou WorkerW]
  HOST --> WEB[WebView2 local]
  WEB --> ART[Cena dark gothic embarcada]
  HOST -->|eventos JSON| CORE
  CORE -->|wallpaper-status · fase e grupos| UI
```

O preview standalone em [Tokibi Vivo](../previews/tokibi-vivo/tokibi-vivo-preview.html) explica a intenção do produto. O fluxo de ativação está disponível para experimentação na build de desenvolvimento.

## Responsabilidades e limites

### Interface

- Mantém barra superior, navegação em cápsula, cena persistente e viewport no padrão visual Tokibi.
- Persiste tema, intensidade e movimento reduzido da prévia no WebView local.
- Ativa, pausa, retoma e desativa o wallpaper. Ela atualiza tema, intensidade, movimento reduzido e títulos de grupo quando o host está ativo.
- Detecta grupos pela proximidade dos retângulos e oferece edição dos rótulos na lista do Tokibi; a camada de wallpaper permanece click-through.
- Não recebe permissões genéricas de filesystem, processo ou shell.

### Core Rust

- Expõe `wallpaper_status`, `wallpaper_start`, `wallpaper_pause`, `wallpaper_set_theme`, `wallpaper_set_intensity`, `wallpaper_set_clearance`, `wallpaper_set_motion`, `wallpaper_set_group_titles` e `wallpaper_stop`.
- Valida tema e intensidade, inicia um executável em caminhos fixos sem shell, redireciona stdin/stdout/stderr e drena mensagens de tamanho limitado.
- Publica o estado validado no canal Tauri `wallpaper-status`.
- Valida resumos de até 32 grupos e publica centros, contagens e IDs espaciais temporários junto ao estado em `wallpaper-status`.
- Em shutdown, pede encerramento e termina o processo se exceder 3 segundos.
- Não persiste as preferências finais nativamente nesta etapa.

### Host C#

- Recebe IDs da allowlist (`city`, `scriptorium`, `forest`, `harbor`), intensidade (30–100), pausa/retomada e encerramento.
- Abre uma cena HTML própria via WebView2. O conteúdo e os scripts estão embarcados; não há chamadas de rede.
- Detecta a disposição atual do Explorer. Em Progman, ancora a própria janela abaixo da camada de ícones. Na disposição clássica, busca um WorkerW do Explorer atrás dos ícones.
- Limita-se ao monitor primário. Consulta somente os retângulos de acessibilidade dos ícones visíveis e entrega coordenadas normalizadas e efêmeras ao renderer; não consulta nomes, caminhos, tipos ou conteúdos, nem altera seleção ou posição.
- O renderer envia ao Core somente centro e quantidade dos grupos formados por proximidade. Os títulos escolhidos ficam no armazenamento local do Tokibi junto com uma âncora normalizada; nenhum identificador de arquivo é lido ou guardado.
- Falha no primeiro `start` encerra o helper para destruir uma janela parcialmente anexada.

### IPC

O contrato completo está em [protocolo-host-wallpaper.md](protocolo-host-wallpaper.md). Schema v1, linhas de até 4 KiB, IDs positivos e campos fechados. O stdout é reservado aos eventos JSON; stderr é drenado sem persistência. Evento `ack` confirma processamento, mas sozinho não é suficiente para habilitar a ação da UI.

## Dados e privacidade

- Sem conta, telemetria, rede, serviço remoto ou importação de temas.
- Nomes, caminhos, tipos, valores e conteúdos de arquivos não são lidos pelo host. A geometria individual dos ícones é processada em memória para compor a cena e não é persistida; apenas o centro normalizado associado aos títulos de grupo é salvo localmente.
- Não há leitura de memória nem injeção no Explorer.
- O helper roda como o usuário atual, sem administrador.
- A página WebView2 usa somente a cena distribuída no aplicativo.

## Deskland e licenciamento

Deskland ajudou a identificar a separação entre aplicação e host, o uso do WebView2 e as rotas Progman/WorkerW. A implementação atual foi escrita para Tokibi e não inclui código ou assets do repositório Deskland. Se código upstream for portado numa próxima etapa, a GPL-3.0, autoria e redistribuição da fonte deverão ser avaliadas antes de distribuir o helper. O fato de Tokibi ter código próprio permanece compatível com a análise da licença de componentes que venham a ser derivados.

Fontes consultadas: [README Deskland](https://github.com/BLEZZ0102/Deskland/blob/main/README.md), [LICENSE upstream](https://github.com/BLEZZ0102/Deskland/blob/main/LICENSE), [FAQ GNU sobre distribuição comercial](https://www.gnu.org/licenses/gpl-faq.html#GPLCommercially) e [FAQ GNU sobre programas combinados](https://www.gnu.org/licenses/gpl-faq.html#GPLPlugins).

## Portão de validação

Antes de distribuir, confirmar a interação atrás dos ícones, foco, clique, seleção, arraste, DPI, sessão bloqueada, tela cheia, reinício do Explorer e encerramento abrupto. Validar as duas disposições do desktop em versões distintas do Windows.

Após essa validação, implementar pausa automática, avaliar múltiplos monitores e preparar o pacote do helper.

## Referências visuais

- [Direção de arte dark gothic](direcao-de-arte-dark-gothic.md).
- [Preview Notch de Tokibi Vivo](../previews/tokibi-vivo/tokibi-vivo-preview.html).
- O padrão visual do Tokibi Dock AI é somente referência; este aplicativo vive em outro checkout e não depende do Dock AI em runtime.
