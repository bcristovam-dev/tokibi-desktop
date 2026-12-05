# Prévia HTML

As prévias desta pasta são estudos locais e interativos para revisar direção visual e fluxo de produto. Elas não são builds do Tokibi nem representam integração funcional com o Windows.

## Tokibi Vivo

- **Arquivo:** [Tokibi Vivo — Preview Notch](tokibi-vivo/tokibi-vivo-preview.html)
- **Objetivo:** visualizar o módulo Ambientes dentro da moldura Notch do Tokibi e comparar as quatro referências dark gothic.
- **Referências:** padrão de frame consultado em H:\.Projetos\tokibi-dock-ai\docs\design\tokibi-frame-standard.md, tokens em H:\.Projetos\tokibi-dock-ai\docs\design\tokens.json, arquivos reais de tokibi-dock-ai/apps/windows/frontend/src/styles/main-frame.css e as imagens preservadas em docs/referencias/dark-gothic/.
- **Como usar:** abra o HTML em um navegador com os assets locais ao lado do repositório. Se o navegador bloquear imagens em file://, inicie um servidor HTTP local na raiz do projeto e abra /previews/tokibi-vivo/tokibi-vivo-preview.html.
- **Interações:** trocar ambiente, ajustar intensidade, ativar/pausar a simulação e alternar layouts de ícones demonstrativos.
- **Data:** 1 de dezembro de 2026.

O preview usa as imagens de referência fornecidas pelo usuário, com caminhos relativos. Os botões simulam o fluxo e não controlam o Tokibi nem o papel de parede do sistema.

## Barra de tarefas Tokibi

- Abra a [prévia interativa](tokibi-taskbar/tokibi-taskbar-preview.html) diretamente no navegador, mantendo os arquivos na pasta do projeto.
- Selecione **Dark**, **Glass** ou **Natal** acima da cena. Em **Ajustes da prévia**, escolha o formato Enseada (flutuante), Obsidiana (contínua) ou Prisma (modular), a altura e os módulos.
- O tema **Natal** usa um cordão de lâmpadas com brilho suave, ramos espaçados e neve sobre a borda das molduras. A barra recebe uma árvore com estrela, bolas e presentes, além do Papai Noel. A bandeja tem azevinho e uma pilha de presentes. A animação respeita a preferência de movimento reduzido. Os seis PNGs transparentes somam cerca de 4,4 KiB. Para regenerá-los com o gerador do Tokibi Dock e Pillow disponíveis, execute `python -B previews/tokibi-taskbar/build_christmas_assets.py`. Use `--dock-root` quando o Tokibi Dock estiver em outro local.
- Use o **+** dentro da barra para adicionar ou remover Música, Foco e Relógio. Na bandeja, use **Fixar** para colocar um ícone na faixa visível.
- Abra a **Central rápida** pela rede, som e bateria para experimentar mídia, brilho e volume. O relógio abre **Notificações e calendário**, com navegação mensal e o mesmo temporizador de foco dos widgets.
- Clique no **Top Notch** no centro da borda superior para expandir o player. Faixa, reprodução e volume são compartilhados com a Central rápida. A opção **Top Notch** em Ajustes da prévia permite ocultá-lo.
- Use **Expandir** para ocupar a janela do navegador com a Enseada. O Top Notch reúne Música, Foco e Companion. Ao passar o mouse, o ícone cresce a partir do centro do botão e um reflexo suave acompanha o ponteiro pelos botões vizinhos.
- É uma simulação de 3 de dezembro de 2026 sobre a arte da Enseada, com o sprite Marfim Solar trazido de `tokibi-dock-ai/apps/windows-setup/frontend/assets/sprites/tokibi_marfim_solar_64_idle.png`. Os enfeites de Natal são exportados de `tokibi-dock-ai/tools/build_christmas_scene_preview.py`. Os estados do Windows são fictícios.
- Conferi Dark, Glass e Natal no navegador, além da expansão da cena, Foco e os controles de formato, altura e Companion. As decorações de Natal aparecem nos formatos Enseada, Obsidiana e Prisma, sem cobrir os controles.

## Menu principal com Barra de Tarefas

- **Arquivo:** [Prévia navegável do menu](tokibi-taskbar-menu/tokibi-taskbar-menu-preview.html)
- **Objetivo:** revisar as três áreas do menu principal — **Ambientes**, **Barra de Tarefas** e **Widgets e Gadgets** — mantendo Ajustes como atalho no topo.
- **Origem:** navegação real em `apps/windows/frontend/index.html` e `apps/windows/frontend/src/styles/frame.css`; conteúdo de demonstração inspirado pela bancada `previews/tokibi-taskbar/`.
- **Interações:** alternar os módulos, abrir o atalho de Ajustes, alternar cena limpa/ícones, escolher acabamento da barra e configurar widgets e gadgets em página separada. Essas escolhas refletem na miniatura da barra. Todas as ações são locais à prévia.
- **Como abrir:** abra `tokibi-taskbar-menu/tokibi-taskbar-menu-preview.html` no navegador. O wallpaper usa arte local de `apps/windows/frontend/public/scenes/`.
- **Data e estado:** 3 de dezembro de 2026; galeria refinada conforme o retorno. Inspeção visual pendente porque o navegador bloqueou abertura direta do HTML local. A nova aba ainda é uma proposta e não foi integrada ao app.

## Notch

- [Top Notch](tokibi-notch/tokibi-top-notch-preview.html). Abra o HTML com o CSS do Calendário e o script de ícones climáticos na mesma pasta. Compare Automático, Compacto, Hover e Painel aberto. O Calendário segue a grade e as ilustrações da janela do Tokibi Dock. A bancada usa dados de exemplo, e o Top Notch nativo usa a previsão do Open-Meteo. Atualizado em 4 de dezembro de 2026. Conferência visual pendente.

- [Widget Tokibi na barra de tarefas](tokibi-notch/tokibi-taskbar-notch-widget-preview.html). Abra no navegador a partir do repositório para comparar Enseada, Obsidiana e Prisma em Resumo ou Detalhes, com acabamentos Dark, Glass e Natal e alturas Compacta e Confortável. A bancada usa o recorte de `#taskbar-preview-template`, ícones e estilos do frontend do Tokibi, com o Taskbar Notch aprovado e dados locais. Atualizado em 4 de dezembro de 2026.

- A aba Notch usa a área de trabalho e o widget inferior de [tokibi-notch-preview.html](tokibi-notch/tokibi-notch-preview.html), com o recorte dedicado do Top Notch sobre o cenário.

- [Configurações do Notch no menu principal](tokibi-notch/tokibi-notch-settings-preview.html). Abra o HTML com `assets/` ao lado para comparar repouso, Top Notch, notch da barra e ambos sobre o cenário da Enseada. Os ajustes de ativação, abertura e módulo inicial valem na sessão. A cápsula permite explorar os módulos sem alterar o padrão. Proposta de 4 de dezembro de 2026 baseada no menu de `apps/windows/frontend/index.html` e na prévia aprovada do Dock.

- Abra a [prévia interativa da tela Notch](tokibi-notch/tokibi-notch-preview.html) diretamente no navegador. É um HTML autocontido, sem pasta de recursos adicional.
- A composição parte do preview aprovado do Top Notch. A vista inicial reproduz a captura enviada: player Música com faixa e capa demonstrativas, fila de execução e a navegação do notch-widget da barra. O Top Notch e o widget compartilham a seleção entre sete módulos, incluindo Rotinas.
- Clique na cápsula superior para recolher ou expandir, use a navegação para trocar de módulo e abra **Tokibi** na barra inferior para ver o notch-widget. Reprodução, fila, volume, agenda, rituais, foco e rotinas usam apenas dados locais de exemplo.
- **Origem:** `tokibi-dock-ai/previews/tokibi-top-notch/tokibi-top-notch-preview.html` como base visual; `#dock-surface` e `#taskbar-hover-card` em `tokibi-dock-ai/apps/windows/frontend/index.html`, com comportamento em `src/components/dock.ts` e estilos em `src/styles/dock.css` e `src/styles/taskbar-hover-card.css`.
- **Modo e estado:** simulação local de 4 de dezembro de 2026. As capturas do Edge mostram o estado inicial em desktop e o notch-widget aberto. A inspeção manual em 375 px e dos controles no navegador ficou pendente: a política do CUA bloqueou a URL `file://` e não permite contornar a restrição por outra superfície de navegador. Os controles não se conectam aos serviços do Dock.
