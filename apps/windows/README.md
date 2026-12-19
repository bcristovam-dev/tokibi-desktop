# Tokibi Desktop para Windows

Este é o aplicativo independente do Tokibi para wallpapers vivos. O Tokibi Dock AI é somente a referência visual da moldura Notch; Deskland é a referência técnica para o host de wallpaper. Este repositório contém código próprio e ainda não inclui código nem assets do Deskland.

## Estado atual

- Shell Tauri 2 com Rust e interface TypeScript/HTML/CSS.
- Janela independente com moldura Tokibi e os cenários **Enseada do Sonho**, **Vila da Virada** e **Natal em São Paulo** no catálogo de Ambientes. O host também reconhece **Santuário das Águas Azuis**, **Claustro do Eclipse** e quatro estudos vetoriais.
- Tema, intensidade e redução de movimento salvos localmente pela prévia.
- Host separado em C#/.NET 10 + WinForms/WebView2, com cena local e protocolo JSON Lines versionado.
- Core Rust com comandos fechados para iniciar, pausar, retomar, trocar tema/intensidade e encerrar o helper.
- Ativação experimental no monitor principal pelas builds de desenvolvimento com o helper compilado.
- A cena ativa usa a posição, a seleção e chaves locais dos ícones do Explorer para adaptar as áreas atmosféricas.
- Com o wallpaper ativo, abra **Grupos do desktop** no topo da cena e escolha **Dar título** ao lado do grupo desejado. A posição aproximada ajuda a localizar o grupo e o texto aparece junto aos ícones no desktop.
- O título é salvo localmente para o conjunto de ícones. Ele acompanha o grupo quando a composição muda de lugar e reaparece ao reunir os mesmos ícones. Para mover o conjunto, selecione os ícones no desktop com Ctrl e arraste a seleção. O posicionamento segue as opções de organização do Explorer.
- As chaves são derivadas dos nomes acessíveis fornecidos pelo Explorer. Renomear um ícone pode mudar sua chave. Quando há nomes iguais na captura, o Tokibi mantém o terreno e deixa o grupo sem associação de título até identificá-lo de forma única. Títulos antigos por posição aparecem como sugestão no editor.

## Preparar o ambiente

No Windows, instale Node.js, .NET 10 SDK, Rust com toolchain MSVC e Microsoft C++ Build Tools. Tauri e o helper usam WebView2; versões recentes do Windows normalmente já incluem o runtime. Consulte os [pré-requisitos oficiais do Tauri 2](https://v2.tauri.app/start/prerequisites/) para os passos atuais.

Na pasta `apps/windows`:

```powershell
npm install
npm run tauri:dev
```

Para gerar somente os arquivos frontend:

```powershell
npm run build
```

`npm run tauri:dev` compila o helper com o SDK .NET e inicia Vite/Tauri. Na tela **Ambientes**, escolha um cenário e use **Ativar no desktop**. A interface confirma a ativação quando a cena está pronta e a janela do host foi encaixada no desktop.

Quando o terminal mostra `VITE … ready`, o servidor da interface já está pronto. Em seguida, o Tauri compila o aplicativo com Cargo. `npm run dev` e `npm run build` carregam a configuração do Vite diretamente e recorrem ao resolvedor padrão de caminhos do Node se a API nativa do Windows recusar a unidade do projeto.

### Executar junto com o Tokibi Dock

No modo de desenvolvimento, o Desktop usa `http://127.0.0.1:1430` e o Dock usa `http://127.0.0.1:1420`. Se o Desktop ainda estiver aberto por uma sessão antiga iniciada na porta `1420`, encerre essa sessão e execute `npm run tauri:dev` de novo em cada projeto. Os instaladores usam os arquivos embarcados e não dependem dessas portas.

Escolha **Santuário das Águas Azuis** para ver o primeiro cenário pintado de cima. Os reflexos da água continuam em ciclos independentes. **Reduzir movimento** conserva a pintura estática. A ficha no acervo local descreve os limites de renderização e a origem da arte. [Santuário das Águas Azuis](../../docs/outros/cenario-santuario-das-aguas-azuis.md)

O Santuário e o Claustro do Eclipse oferecem arte até QHD (2560 × 1440) no monitor principal. Até 1920 × 1080, o wallpaper usa o arquivo menor. A resolução do canvas de animação tem o mesmo limite nas duas opções. [Ficha local do Claustro do Eclipse](../../docs/outros/cenario-claustro-do-eclipse.md)

A Enseada do Sonho também oferece arte até QHD. A canoa deriva e balança, com sombra e ondas na popa. **Reduzir movimento** mostra a pintura estática. [Ficha local da Enseada do Sonho](../../docs/outros/plano-cenario-enseada-do-sonho.md)

Na Enseada, os grupos de ícones acompanham o contorno do terreno em terra firme e formam nuvens sobre a água. Abra **Ver área de trabalho** para experimentar na prévia.

Na **Vila da Virada**, a espuma avança pela praia, os lampiões cintilam no casario e pequenos fogos de Réveillon aparecem sobre o mar em intervalos. Os grupos de ícones usam a textura do calçadão de pedra portuguesa. O host inclui uma versão QHD (2560 × 1440) redimensionada da pintura de 1672 × 941.

Em **Natal em São Paulo**, a árvore do Ibirapuera e a Ponte Estaiada aparecem na mesma composição artística. As ondulações movem os reflexos do lago, com um brilho que acompanha a estrela. A iluminação sobe pela árvore até a estrela e percorre os cabos da ponte em um ciclo de 14 segundos. Pares de faróis e lanternas percorrem três vias com rastros que acompanham as curvas. Uma estrela e um cordão de luzes brilham suavemente em duas fachadas. Os enfeites continuam visíveis com movimento reduzido. Um cordão de luz e um sombreado translúcido delimitam os grupos de ícones. A arte QHD vem do refinamento da pintura original no ComfyUI, com super-resolução Real-ESRGAN x2 e detalhes retrabalhados pelo SDXL em recortes sobrepostos.

Arraste um ícone para perto de outro para ver as plataformas de pedra se juntarem. Ao separar os ícones, a margem se divide. **Margem dos ícones** ajusta o espaço do terreno ao redor deles. O fluxo também está disponível na área de trabalho simulada.

Use **Pausar wallpaper** para congelar a animação ou **Desativar wallpaper** para retirar a cena. Fechar a janela mantém o Tokibi na bandeja do sistema sem interromper o wallpaper; escolha **Sair** no menu da bandeja para encerrar o aplicativo e o helper. O Tokibi sobrepõe uma janela de wallpaper ao fundo do Explorer, sem gravar uma nova preferência de papel de parede no Windows.

Se a compilação do helper encontrar o executável em uso, desative o wallpaper pela janela atual antes de recompilar.

## Gerar o instalador Windows

Em `apps/windows`, execute `npm run tauri:package`. O comando gera um instalador NSIS de 64 bits em `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`.

O pacote inclui o host do wallpaper, o runtime .NET e os arquivos das cenas. O instalador baixa o WebView2 se ele estiver ausente. A geração do pacote usa uma publicação Release independente do host Debug usado por `npm run tauri:dev`.

A versão do instalador segue `package.json` e os manifestos sincronizados. Consulte [Releases do Windows](../../docs/releases-windows.md) para preparar a publicação ou registrar a próxima versão.

## Gerar o SBOM

Em `apps/windows`, execute `npm run sbom` após a preparação dos hosts Windows x64. O comando gera o inventário CycloneDX em `target/sbom/`, na raiz do repositório. [Pré-requisitos, fontes e cobertura](../../docs/seguranca/sbom.md)

## Estrutura

- `frontend/`: janela, cenas SVG e interações da prévia.
- `src-tauri/`: bootstrap Rust e configuração da janela Tauri.
- `platform/windows/TokibiWallpaperHost/`: helper WinForms/WebView2, protocolo JSON Lines e página HTML do wallpaper.
- `../../docs/`: arquitetura, direção de arte, decisões, pesquisa Deskland e critérios do MVP.

## Próxima fatia

Validar o instalador no Windows, a integração com os ícones, DPI e os caminhos `Progman` e `WorkerW` em versões diferentes do sistema. Depois, medir o desempenho com o wallpaper instalado.
