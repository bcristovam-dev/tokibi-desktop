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
| `setGroupTitles` | `groupTitles` | Atualiza até 32 rótulos; cada item contém somente `{x, y, title}` com coordenadas normalizadas e título de até 32 caracteres. |
| `shutdown` | — | Fecha WebView2 e processo; o Core encerra o helper se ele exceder o prazo de 3 s. |

Envelope comum: `{"v":1,"id":1,"command":"start","themeId":"city","intensity":76,"clearance":20}`. `id` é positivo e único dentro do processo.

## Eventos

| Evento | Campos | Significado |
|---|---|---|
| `hostReady` | — | O processo abriu o protocolo e pode receber comandos. |
| `ack` | `id`, `command` | O host terminou de processar aquele comando. |
| `wallpaperState` | `state`, opcionais `layer` e `diagnostics` | Estado do host e rota usada (`progman` ou `workerw`). Com o wallpaper ativo, `diagnostics` informa `width` e `height` em pixels físicos, `artwork` (`standard`, `qhd` ou `procedural`) e `automaticPaused`. A pausa automática mantém `state` como `active`; `paused` representa a pausa manual. |
| `desktopLayout` | `groups` | Resumo de até 32 grupos, cada um com ID espacial temporário, centro normalizado e quantidade de ícones. O Core inclui os grupos em `wallpaper-status`. O campo ainda está nulo antes da primeira leitura. |
| `error` | `id`, `code` | Falha estável; não inclui exceção, caminho nem dados do usuário. |

Exemplo: `{"v":1,"type":"ack","id":1,"command":"start"}`. O Core inclui `monitorId` nos estados enviados pelo canal Tauri `wallpaper-status`. A interface usa `wallpaper_monitors` para descobrir os monitores e a disponibilidade do host. As ações e `wallpaper_status` recebem o `monitorId` do destino.

## Geometria do desktop

Depois de ativado, o helper consulta a interface [IAccessible do Windows](https://learn.microsoft.com/en-us/windows/win32/api/oleacc/nn-oleacc-iaccessible) no `SysListView32` do Explorer. [`AccessibleChildren`](https://learn.microsoft.com/en-us/windows/win32/api/oleacc/nf-oleacc-accessiblechildren) pode retornar cada item como ID simples ou objeto acessível; o helper trata as duas formas e consulta somente seus retângulos físicos via [`accLocation`](https://learn.microsoft.com/en-us/windows/win32/api/oleacc/nf-oleacc-iaccessible-acclocation). As coordenadas são normalizadas pelo monitor da sessão e enviadas ao WebView2 numa mensagem `desktopLayout` em memória. A cena agrupa retângulos próximos e desenha áreas atmosféricas discretas em volta deles. A leitura se repete a cada 900 ms e os dados não são gravados.

O leitor não solicita nome, caminho, tipo, valor, seleção ou conteúdo de arquivo. O renderer resume proximidade e retângulos em centros de grupos; IDs são calculados a partir da posição e quantidade e não identificam arquivos. A interface guarda localmente apenas o texto escolhido pelo usuário e a posição normalizada usada para reencontrar o grupo. Se o Explorer não expuser os retângulos, o layout visual permanece vazio e o wallpaper continua ativo.

Como a janela do wallpaper é transparente a cliques e arrastes, a edição do título fica na lista **Grupos do desktop**, acessível no topo da cena enquanto o wallpaper estiver ativo. Cada linha exibe a contagem de ícones, a posição aproximada e um botão para dar título ou editar. O título salvo aparece junto ao grupo. A ligação é espacial e pode precisar de novo ajuste se os ícones forem movidos para outra região do monitor.

## Fronteiras implementadas

- IDs permitidos no protocolo: `city`, `scriptorium`, `forest`, `harbor`, `sanctuary`, `cloister`, `lagoon`.
- WebView2 recebe HTML embarcado e não busca conteúdo de rede.
- Sem plugin de shell, comando arbitrário, path externo, telemetria ou leitura de memória do Explorer.
- Uma sessão por monitor ativado. Os retângulos dos ícones são recortados e normalizados pelas dimensões do monitor da sessão. Desconectar o monitor encerra a sessão correspondente.
- O botão **Ativar no desktop** usa os comandos Tauri quando o helper está disponível. A navegação no navegador fica em modo de prévia.

## Limites conhecidos

A ligação `Progman`/`WorkerW` usa comportamento do Explorer que varia por versão do Windows. O host verifica a relação entre a janela de ícones e a camada de fundo antes de se anexar. Se a camada desaparecer durante a sessão, o helper encerra e a interface permite tentar novamente. A leitura da acessibilidade e o layout ainda precisam de validação com diferentes versões do Windows, escalas DPI, vários monitores, tela cheia e reinício do Explorer.

A interface apresenta o wallpaper como ativo somente após o estado `active`. No encerramento, aguarda a saída do processo antes de liberar uma nova ativação.
