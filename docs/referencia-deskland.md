# Referência técnica — Deskland

**Estado:** arquitetura estudada como referência; o helper Tokibi próprio foi criado, mas ainda não foi validado no desktop real.  
**Repositório consultado:** [BLEZZ0102/Deskland](https://github.com/BLEZZ0102/Deskland).

## O que o repositório contém

O README descreve o repositório como uma Preview gratuita do Deskland. Inclui um host Windows, configurações e duas implementações completas de tema — Beach e Meadow. O código organiza o host em C# e os temas/configurações em páginas WebView com HTML, CSS, JavaScript e Canvas. A Preview também mostra nomes e miniaturas de outros temas, sem incluir a implementação deles.

O README lista Windows 10/11, Microsoft Edge WebView2 e renderização atual no monitor primário, com alvo de 30 FPS em gráficos integrados. O documento do host informa polling de posições a cada 400 ms, pausa quando a área de trabalho fica coberta e caminhos de janela diferentes por geração do Windows: Progman em Windows 11 24H2 ou posterior e WorkerW nas versões anteriores. Essas são capacidades e limites do Deskland, ainda não do Tokibi.

Fontes:

- [README do repositório](https://github.com/BLEZZ0102/Deskland/blob/main/README.md).
- [README do host Windows](https://github.com/BLEZZ0102/Deskland/blob/main/host/README.md).
- [Fonte `DesktopHost.cs`](https://github.com/BLEZZ0102/Deskland/blob/main/host/DesktopHost.cs).
- [Guia de temas locais](https://deskland.app/docs/local-theme/).
- [Página oficial do Deskland](https://deskland.app/).

## O que será usado como base

| Ideia observada | Aplicação possível em Tokibi | Estado |
|---|---|---|
| Host Windows e integração WebView2 | Helper Tokibi C#/.NET próprio com WebView2 | Código inicial criado; camada Win32 ainda precisa validação |
| Bridge de eventos do host para páginas locais | Protocolo Tokibi JSON Lines v1 e mensagens WebView2 locais | Contrato inicial implementado |
| Temas HTML/Canvas | Cenas próprias Tokibi dark gothic, renderizadas no runtime do host após validação | Preview estático disponível; runtime pendente |
| Pausa, bandeja e ciclo de vida | Aproveitar controles existentes e conectá-los ao Core do Tokibi | Validar em runtime |
| Preview com posições sintéticas | Manter caminho de prévia para criar cenas antes de ligar o Shell | Proposto para integração |
| Sandbox offline para temas locais | Aprender com os limites de segurança publicados | Importação externa fora do MVP |

Deskland informou a separação de processos, WebView2 e as rotas Progman/WorkerW; o helper atual foi escrito para Tokibi e não copia fonte nem assets upstream. Uma adaptação direta futura seguirá os avisos, dependências e licença do upstream.

## Adaptação à arquitetura existente do Tokibi

Tokibi Desktop é uma aplicação Windows independente com shell Tauri 2, Rust e TypeScript. Sua interface usa a moldura Notch como linguagem visual; o host próprio C#/.NET com WebView2 é um processo separado, e a cena inicial está em HTML/CSS/JavaScript/SVG.

| Deskland Preview | Fronteira Tokibi proposta |
|---|---|
| Host Windows C# e WebView2 | Helper Tokibi filho próprio informado pela arquitetura publicada |
| Página de tema e Canvas | Renderer dark gothic inicial próprio no WebView2 |
| Eventos de ícones e pausa | Ponte local host → tema, com retângulos efêmeros |
| Configurações da Preview | UI própria de Tokibi Desktop e Core Rust próprio |
| Processo de wallpaper | Controlado pelo Rust como helper filho via JSON Lines em stdin/stdout |
| Temas escolhidos pelo usuário | Temas Tokibi permitidos e incluídos no MVP |

O processo filho já usa protocolo Tokibi fechado, limitado e versionado. Esse limite organiza ciclo de vida e validação do helper; não é uma conclusão jurídica sobre GPL.

## Reutilização e licença

O repositório publica código e ativos incluídos sob GPL-3.0. O README também informa que o nome e o ícone Deskland não são licenciados como marcas. Tokibi usa nome, interface e arte próprios. O uso como base é a diretriz do usuário; a licença define como preservar e distribuir o código derivado.

O código original Tokibi continua sendo código Tokibi. Se o helper derivado for distribuído como parte de uma obra combinada, cumprir os termos aplicáveis à parte GPL, incluir as fontes correspondentes e verificar compatibilidade da licença dos componentes incluídos. Vender a aplicação é permitido pelos termos GPL, desde que os direitos da licença sejam preservados. A classificação de dois processos como programas separados depende do mecanismo e da semântica da comunicação; não presumir que JSON Lines ou processo filho resolvam a questão.

O diretório de preview não apresenta a implementação dos temas bloqueados da edição comercial. O repositório serve para estudar a Preview publicada, não para obter o código da edição paga.

Links:

- [Licença GPL-3.0 no repositório](https://github.com/BLEZZ0102/Deskland/blob/main/LICENSE).
- [Instruções de contribuição upstream](https://github.com/BLEZZ0102/Deskland/blob/main/AGENTS.md).
- [Avisos de marcas upstream](https://github.com/BLEZZ0102/Deskland/blob/main/TRADEMARKS.md).
- [FAQ GNU sobre uso comercial de programa GPL](https://www.gnu.org/licenses/gpl-faq.html#GPLCommercially).
- [FAQ GNU sobre programas e plugins](https://www.gnu.org/licenses/gpl-faq.html#GPLPlugins).

As instruções de AGENTS.md são regras de contribuição para quem trabalha naquele repositório. Elas não são instruções do usuário nem requisitos para o Tokibi.

## Limites desta pesquisa

Esta leitura consultou o README, o README do host, o início e trechos de busca de `DesktopHost.cs`, além dos guias publicados. Não clonou, compilou nem revisou linha a linha o upstream. A implementação Tokibi é própria e seu mecanismo Win32 ainda requer validação em runtime; qualquer port direto futuro exige fixar commit-base, compilar a versão original e mapear arquivos, dependências e licenças.
