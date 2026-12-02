# Visão do produto — Tokibi Desktop

**Estado:** produto e direção definidos; shell inicial e wallpaper experimental em desenvolvimento.  
**Data:** 1 de dezembro de 2026.  
**Nome:** provisório.

## Resumo

Tokibi Desktop é um aplicativo Windows independente para wallpapers vivos da identidade Tokibi. Seu modo Vivo transforma o papel de parede em uma cena que considera as áreas ocupadas pelos ícones e se reorganiza suavemente quando eles mudam de lugar. O ambiente permanece em segundo plano, sem atrapalhar o uso normal do desktop. O Tokibi Dock AI é outro produto; sua moldura Notch serve apenas como referência visual para a janela de configurações.

A referência funcional é o Deskland: o produto descreve temas que se ajustam às posições dos ícones, mudam quando o usuário move ou cria arquivos e pausam diante de janelas maximizadas ou em tela cheia. A adaptação do Tokibi deve preservar essa intenção de produto e criar arte, linguagem visual, nomes e implementação próprios.

## Para quem e para quê

Para quem usa o Tokibi e quer levar seus personagens e mundos para o espaço entre as tarefas, sem transformar o desktop em uma interface que disputa atenção.

**Promessa proposta:** “O mundo Tokibi cresce ao redor do seu desktop e fica quieto quando você precisa de foco.”

## Experiência principal

1. A pessoa escolhe um ambiente Tokibi nas configurações do aplicativo.
2. A cena aparece como wallpaper, atrás dos ícones e das janelas.
3. Quando um ícone muda de posição, o cenário muda de forma gradual para manter a área de interação legível.
4. Quando uma janela cobre o desktop, o computador bloqueia a sessão ou o usuário pausa o ambiente, a animação suspende o trabalho gráfico.
5. Ao encerrar ou desativar a função, o wallpaper original do Windows continua disponível.

O wallpaper não recebe foco de teclado, não intercepta seleção, arraste, menus de contexto nem cliques nos ícones.

## Adaptação para a identidade Tokibi

| Padrão da referência | Adaptação proposta |
|---|---|
| Paisagem que se molda em torno de ícones | Cenários dark gothic próprios do Tokibi, com arquitetura, natureza, luz e partículas que respeitam as áreas dos ícones |
| Catálogo de temas | Coleção Tokibi com personagens, biomas e variações de horário; identidade visual e nomes próprios |
| Resposta ao movimento dos ícones | Transições suaves baseadas apenas em retângulos de posição |
| Animação de baixo impacto | Limite de quadros, pausa quando coberto, modo estático e redução de movimento |
| Privacidade local | Nenhum nome ou conteúdo de arquivo é necessário para compor a cena; posições são processadas localmente |

As referências visuais anexadas pelo usuário passam a orientar a proposta dark gothic: cidade antiga sob lua e chuva, vitrais e interiores de estudo, floresta envolta em neblina âmbar e porto noturno iluminado pela lua. A direção completa e as imagens preservadas estão em [Direção de arte dark gothic](direcao-de-arte-dark-gothic.md).

Uma primeira cena candidata é um scriptorium gótico do universo Tokibi, com vitral, livros, pedra antiga e uma presença familiar discreta. Cidade, floresta e porto podem formar outros ambientes. Esses nomes descrevem estudos possíveis, não temas aprovados para lançamento.

O tratamento das referências ainda pede um estudo de integração: as imagens enviadas têm acabamento de pintura digital, enquanto a identidade visual existente do Tokibi utiliza Hi-Bit Pixel Art 2D para personagens e cenas. A proposta inicial deve preservar a atmosfera, a paleta e a composição dark gothic e validar uma versão coerente com a arte atual antes de fixar o acabamento final.

## Escopo recomendado para o MVP

- Windows, com um monitor na primeira entrega.
- Um tema original incluído no próprio Tokibi.
- Ajuste visual às posições dos ícones.
- Configurações básicas: ativar, pausar, escolher tema, brilho/intensidade e reduzir movimento.
- Pausa quando o desktop deixa de estar visível e retomada controlada.
- Prévia dentro das configurações antes de aplicar.
- Processamento local, sem conta, telemetria, download de temas ou serviço remoto.
- O wallpaper atual do Windows é preservado e pode ser restaurado ao sair.

## Fora do MVP

- Importar HTML ou JavaScript de terceiros.
- Loja, comunidade, compartilhamento de cenas ou conta Tokibi.
- Leitura de nomes, conteúdo, caminhos ou datas dos arquivos do desktop.
- Interação que abra arquivos, execute comandos ou altere a posição de ícones.
- Suporte a vários monitores antes de validar escala, coordenadas, desempenho e ciclo de vida em um monitor.
- Promessa de compatibilidade com macOS ou Linux.

## Princípios de experiência

- **O desktop continua sendo do usuário:** ícones e janelas têm prioridade sobre a cena.
- **Calmo por padrão:** movimento sutil, sem áudio e sem notificações.
- **Controlável:** há pausa manual, modo estático e preferência persistente.
- **Identidade própria:** utilizar arte e personagens Tokibi aprovados; não reproduzir temas, composição, marca ou ativos do Deskland.
- **Honesto sobre limites:** a função só é anunciada como wallpaper dinâmico real depois que a integração com a camada do desktop passar pelo gate técnico.

## Fontes e limites

- [Deskland — descrição pública do produto](https://deskland.app/).
- [Deskland — guia de temas locais](https://deskland.app/docs/local-theme/).
- O site é evidência da experiência anunciada pelo Deskland, não um conjunto de requisitos de autoridade para o Tokibi.
- O vídeo informado pelo usuário não foi visualmente analisado nesta versão, pois o acesso local foi bloqueado pelo navegador. Nenhuma característica específica foi atribuída a ele.
