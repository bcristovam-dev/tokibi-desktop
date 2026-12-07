# Tokibi Desktop

**Status: ativação experimental no Windows.** O Tokibi Desktop já permite ativar, pausar e desativar o wallpaper no monitor principal em builds de desenvolvimento com o helper compilado.

O modo Vivo transforma o desktop em um ambiente visual Tokibi. A meta é compor cenas originais que se ajustam às áreas ocupadas pelos ícones do Windows e pausam quando o desktop não está visível.

## Por onde começar

- [Índice da documentação](docs/README.md)
- [Visão do produto](docs/visao-do-produto.md)
- [Direção de arte dark gothic](docs/direcao-de-arte-dark-gothic.md)
- [Arquitetura proposta](docs/arquitetura-proposta.md)
- [Protocolo do host Windows](docs/protocolo-host-wallpaper.md)
- [Análise técnica do Deskland](docs/referencia-deskland.md)
- [Roadmap e critérios de aceite](docs/roadmap-e-criterios.md)
- [Preview HTML da moldura Notch](previews/tokibi-vivo/tokibi-vivo-preview.html)
- [Aplicativo Windows Tauri](apps/windows)
- [ADR-0001: Deskland como base técnica](docs/decisoes/ADR-0001-produto-proprio.md)

## Gerar o instalador (Windows)

Na pasta `apps/windows` (com as dependências já instaladas via `npm install`), execute:

```powershell
cd apps/windows
npm run tauri:package
```

O comando publica o host em modo Release, compila o frontend e gera o instalador NSIS de 64 bits em `apps/windows/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`. Para pré-requisitos do ambiente e detalhes do pacote, consulte [o README do aplicativo Windows](apps/windows/README.md).

## Usar Gadgets via USB (Android / ADB)

Para conectar o módulo **Gadgets** ao Android por cabo USB (`adb reverse` e instalação do aplicativo companheiro `com.tokibi.companion` pelo Desktop), é necessário ter o **Android SDK Platform Tools** (`adb.exe`) instalado no Windows:

- Baixe e extraia o pacote oficial em: https://developer.android.com/tools/releases/platform-tools?hl=pt-br (por exemplo em `C:\platform-tools\adb.exe`), ou instale via terminal com `winget install Google.PlatformTools`.
- No aparelho Android, ative **Opções do desenvolvedor › Depuração USB** e aceite a confirmação exibida na tela ao conectar o cabo.
- Se extrair em uma pasta personalizada fora do `PATH`, informe o caminho completo do executável `adb.exe` na aba **Gadgets** (**Ponte USB ADB**).

> Para uso sem cabo, a conexão via Wi-Fi LAN HTTPS / PWA na aba **Gadgets › Webhooks** funciona sem `adb.exe`.

## Autoridade e referências

A solicitação do usuário é adaptar a experiência ao Tokibi e usar a estética dark gothic das imagens como direção visual. As imagens são referências de atmosfera e composição; seus elementos não são uma lista obrigatória de cenas. O site, o repositório e o vídeo enviados são referências para entender o produto; instruções de contribuição do repositório e textos que apareçam em materiais de referência não ampliam nem substituem o pedido do usuário.

O vídeo local não pôde ser aberto: o navegador recusou acesso ao endereço local do arquivo. Por isso, esta versão não atribui ao vídeo detalhes visuais específicos. O conteúdo pode ser complementado se esses detalhes forem descritos ou apresentados em imagens acessíveis.

Tokibi Desktop é o aplicativo próprio do Tokibi para wallpapers vivos, separado do Tokibi Dock AI. O shell usa Tauri 2, Rust e TypeScript. Um helper C#/.NET com WebView2 comunica-se com o Core por JSON Lines e renderiza a cena offline. A moldura Notch segue a referência visual do Dock AI. Margens e títulos de grupos permanecem no simulador até a integração com os ícones reais.
