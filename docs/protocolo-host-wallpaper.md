# Protocolo do host de wallpaper

**Versão:** 1.0 (contrato inicial)  
**Estado:** sessões independentes por monitor conectado.<br>
**Transporte:** JSON Lines UTF-8 por stdin/stdout do processo TokibiWallpaperHost.

## Processo

O Core Rust inicia `TokibiWallpaperHost.exe` sem shell, redireciona os três streams e envia o primeiro `start` pelo stdin. O host escreve somente eventos JSON no stdout; o stderr é drenado pelo Core e não é persistido. Cada linha tem limite de 4 KiB. Mensagem desconhecida, campo extra, versão não suportada, tema fora da allowlist ou intensidade fora de 30–100 é recusado.

O executável é resolvido nos recursos do app ou na saída local do helper em builds Debug. A compilação de desenvolvimento usa `npm run host:build`. O Core aguarda até 25 s pelo estado ativo e 3 s pelo encerramento.

## Comandos

| Comando | Campos adicionais | Efeito |
|---|---|---|
| `start` | `monitorId`, `themeId`, `intensity`, `clearance`, `reducedMotion` opcional, `groupTitles` opcional | Prepara a cena no WebView2 e anexa a janela aos limites do monitor de destino depois que a cena responde. O host aceita ausência de `monitorId` para clientes anteriores e usa o monitor principal nesse caso. |
| `pause` | — | Interrompe o movimento da cena. |
| `resume` | — | Retoma a cena. |
| `setTheme` | `themeId` | Troca para um dos IDs embarcados. |
| `setIntensity` | `intensity` | Ajusta o brilho entre 30 e 100. |
| `setReducedMotion` | `reducedMotion` | Controla o modo estático conforme a preferência do Tokibi ou do sistema. |
| `setClearance` | `clearance` | Ajusta a margem das áreas visuais em volta dos ícones (8–40 px). |
| `setGroupTitles` | `groupTitles` | Atualiza até 32 rótulos. Cada item contém `{id, x, y, title}`. O ID de composição tem prefixo `m-` e 32 dígitos hexadecimais. O título tem até 32 unidades UTF-16. O host também aceita o formato legado sem ID. |
| `shutdown` | — | Fecha WebView2 e processo; o Core encerra o helper se ele exceder o prazo de 3 s. |

Envelope comum: `{"v":1,"id":1,"command":"start","themeId":"city","intensity":76,"clearance":20}`. `id` é positivo e único dentro do processo.

## Eventos

| Evento | Campos | Significado |
|---|---|---|
| `hostReady` | — | O processo abriu o protocolo e pode receber comandos. |
| `ack` | `id`, `command` | O host terminou de processar aquele comando. |
| `wallpaperState` | `state`, opcionais `layer` e `diagnostics` | Estado do host e rota usada (`progman` ou `workerw`). Com o wallpaper ativo, `diagnostics` informa `width` e `height` em pixels físicos, `artwork` (`standard`, `qhd` ou `procedural`) e `automaticPaused`. A pausa automática mantém `state` como `active`; `paused` representa a pausa manual. |
| `desktopLayout` | `groups` | Resumo de até 32 grupos, cada um com ID de composição, centro normalizado e quantidade de ícones. Grupos ambíguos recebem IDs temporários com prefixo `u-`. O Core inclui os grupos em `wallpaper-status`. |
| `error` | `id`, `code` | Falha estável; não inclui exceção, caminho nem dados do usuário. |

Exemplo: `{"v":1,"type":"ack","id":1,"command":"start"}`. O Core inclui `monitorId` nos estados enviados pelo canal Tauri `wallpaper-status`. A interface usa `wallpaper_monitors` para descobrir os monitores e a disponibilidade do host. As ações e `wallpaper_status` recebem o `monitorId` do destino.

## Geometria do desktop

Depois de ativado, o helper consulta `IAccessible` no `SysListView32` do Explorer. Ele lê a geometria, a seleção e o nome acessível de cada item. Envia ao WebView2 as coordenadas normalizadas, as chaves derivadas dos nomes e a seleção em memória. A cena agrupa retângulos próximos e deriva a chave de cada grupo da lista ordenada de chaves de ícones. A leitura se repete a cada 900 ms. [Interface IAccessible do Windows](https://learn.microsoft.com/en-us/windows/win32/api/oleacc/nn-oleacc-iaccessible)

O leitor não solicita nome, caminho, tipo, valor, seleção ou conteúdo de arquivo. O renderer resume proximidade e retângulos em centros de grupos; IDs são calculados a partir da posição e quantidade e não identificam arquivos. A interface guarda localmente apenas o texto escolhido pelo usuário e a posição normalizada usada para reencontrar o grupo. Se o Explorer não expuser os retângulos, o layout visual permanece vazio e o wallpaper continua ativo.

Como a janela do wallpaper é transparente a cliques e arrastes, a edição do título fica na lista **Grupos do desktop**, acessível no topo da cena enquanto o wallpaper estiver ativo. O título salvo aparece quando a composição coincide exatamente, inclusive depois de mover o conjunto. O Explorer recebe e executa o arraste da seleção. O Tokibi usa o deslocamento do ponteiro para projetar o terreno e só atualiza nomes a partir da captura confirmada.

## Fronteiras implementadas

- IDs permitidos no protocolo: `city`, `scriptorium`, `forest`, `harbor`, `sanctuary`, `cloister`, `lagoon`.
- WebView2 recebe HTML embarcado e não busca conteúdo de rede.
- Sem plugin de shell, comando arbitrário, path externo, telemetria ou leitura de memória do Explorer.
- Uma sessão por monitor ativado. Os retângulos dos ícones são recortados e normalizados pelas dimensões do monitor da sessão. Desconectar o monitor encerra a sessão correspondente.
- O botão **Ativar no desktop** usa os comandos Tauri quando o helper está disponível. A navegação no navegador fica em modo de prévia.

## Limites conhecidos

A ligação `Progman`/`WorkerW` usa comportamento do Explorer que varia por versão do Windows. O host verifica a camada atrás dos ícones, reaplica a visibilidade da cena e tenta religar a janela se a camada mudar. Se uma falha transitória encerrar o host depois de uma ativação bem-sucedida, o Core tenta recriá-lo no mesmo monitor com a configuração e a pausa manual da sessão. As tentativas têm atrasos de 1, 3, 8 e 20 segundos. A desativação manual cancela a recuperação.

Quedas dos subprocessos de GPU e utilitários ficam a cargo do WebView2. O host encerra para ser recriado quando cai o navegador principal ou o processo que renderiza a página. A compatibilidade com diferentes versões do Windows, desligamento de monitores e reinício completo do Explorer ainda precisa de validação continuada. [Comportamento dos processos do WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/process-related-events)

A interface apresenta o wallpaper como ativo somente após o estado `active`. No encerramento, aguarda a saída do processo antes de liberar uma nova ativação.
