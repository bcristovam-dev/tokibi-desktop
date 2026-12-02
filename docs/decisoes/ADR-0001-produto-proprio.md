# ADR-0001 — Tokibi Desktop com Deskland como base técnica

**Estado:** produto independente aceito; shell e helper Windows inicializados; camada do Shell pendente de validação.  
**Data:** 1 de dezembro de 2026.

## Contexto

O usuário pediu adaptar ao Tokibi a ideia apresentada como Deskland. A descrição pública do Deskland apresenta um wallpaper que reorganiza paisagens ao redor dos ícones, pausa quando a área de trabalho não está visível e evita ler nomes ou conteúdos de arquivos. O projeto de prévia publicado no GitHub declara licença GPL-3.0 para código e ativos incluídos.

O usuário também indicou preferência pela estética dark gothic e forneceu quatro referências visuais: cidade gótica chuvosa, interior com vitral, floresta âmbar e porto lunar. Essas imagens orientam atmosfera e composição. Elas não prescrevem reproduzir as cenas literalmente.

O usuário esclareceu que Tokibi Desktop é um produto separado do Tokibi Dock AI, voltado a wallpapers vivos. Tokibi Dock AI serve como referência da moldura Notch, não como repositório-alvo ou dependência. Deskland será usado como base técnica do wallpaper com melhorias substanciais; o preview atual não importa fonte nem assets do Deskland.

O vídeo enviado pelo usuário não pôde ser aberto neste fluxo porque a política do navegador bloqueou acesso ao caminho local. A decisão se baseia na descrição pública e nos guias técnicos acessíveis; não presume detalhes visuais específicos do vídeo.

## Decisão para a etapa atual

Desenvolver Tokibi Desktop como aplicativo Windows independente para wallpapers vivos, preservando a identidade, o Core e o runtime próprios do Tokibi. Seguir a linguagem da moldura Notch do Tokibi Dock AI somente na apresentação da janela. Estudar a arquitetura do host Windows e WebView2 do Deskland como base técnica para a camada wallpaper e evoluir o produto com código, temas e experiência próprios. O shell é Tauri, Rust e TypeScript; o helper inicial foi criado em C#/.NET com WinForms e WebView2.

O limite de processo organiza o ciclo de vida: o Core Rust já tem comandos e fronteira JSON Lines para iniciar e controlar o host C#; a UI ainda não chama esses comandos. Tokibi Desktop continua sendo o produto Tokibi, não Tokibi Dock AI nem Deskland. Temas, arte, marca, janela, configurações e experiência serão próprios. A licença upstream continua valendo para qualquer fonte derivada que venha a ser incluída no pacote.

O primeiro pacote deve conter somente temas incluídos pelo Tokibi. Importação externa fica fora do MVP até haver decisão de segurança, sandbox, tamanho, formato e licença. As instruções do repositório Deskland não substituem as instruções do Tokibi.

## Razões

- A marca e os personagens Tokibi precisam ter expressão própria, com atmosfera dark gothic guiada pelas imagens fornecidas pelo usuário.
- O Tokibi mantém sua própria aplicação e identidade; a arquitetura publicada no upstream informa o host e o runtime WebView2 sem impedir a autoria própria do produto.
- A edição Preview do upstream contém os temas Beach e Meadow, não os temas bloqueados da edição Wallpaper. Tokibi criará cenas próprias.
- A licença GPL-3.0 cobre o código e os ativos incluídos no Preview. O README informa que a marca e o ícone Deskland não são licenciados como marcas.
- O risco técnico principal não é a animação, mas sustentar uma janela dinâmica atrás dos ícones sem depender de integração instável com o Explorer.

## Consequências

- A moldura da janela Tokibi Desktop segue a linguagem Notch OLED Bento documentada no Tokibi Dock AI, sem integrar os dois produtos.
- A direção visual precisa ser produzida para Tokibi e passar por validação de coesão com o padrão gráfico existente.
- Qualquer código Deskland portado precisa preservar avisos, autoria, dependências e obrigações GPL aplicáveis na distribuição; o helper inicial Tokibi foi escrito de forma própria.
- A prova de viabilidade Windows precede qualquer compromisso de wallpaper dinâmico no roadmap.
- A aplicação Tokibi contém código próprio. Antes de portar fonte upstream ou distribuir, revisar a relação entre componentes, avisos e fontes correspondentes exigidas pela licença.

## Referências

- [Site Deskland](https://deskland.app/).
- [Repositório público Deskland](https://github.com/BLEZZ0102/Deskland).
- [Guia de temas locais Deskland](https://deskland.app/docs/local-theme/).
- [IFolderView::GetItemPosition — Microsoft Learn](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-ifolderview-getitemposition).
- [IDesktopWallpaper — Microsoft Learn](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nn-shobjidl_core-idesktopwallpaper).
