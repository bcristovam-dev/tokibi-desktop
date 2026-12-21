<div align="center">

# Tokibi Desktop

**Um mundo vivo no seu desktop. E um deck de agentes de IA que cabe na sua mesa.**

Aplicativo Windows com wallpapers animados, Notch de widgets, companion em pixel art
e um painel para acompanhar (e aprovar) o que seus agentes de código estão fazendo.

![Windows](https://img.shields.io/badge/Windows-10%2F11-0078D4?logo=windows&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-core-000000?logo=rust&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-UI-3178C6?logo=typescript&logoColor=white)
![ESP32-S3](https://img.shields.io/badge/ESP32--S3-firmware-E7352C?logo=espressif&logoColor=white)
![Status](https://img.shields.io/badge/status-em%20desenvolvimento-orange)

[Comece pela tela Ambientes](#ambientes-wallpaper-vivo) · [Galeria de widgets](#galeria) · [Painel](#painel) · [Configurar o Painel](#configurar-o-painel) · [Pet](#pet) · [ESP32 Deck](#esp32-deck) · [Android](#android) · [Rotinas](#rotinas) · [Notch](#notch) · [Ajustes gerais](#ajustes-gerais)

![Área de trabalho do Windows com a Enseada do Sonho, grupos de atalhos sobre nuvens, Notch e widgets do Tokibi](media/readme/ambientes/enseada-desktop.png)

</div>

---

## O que é

O Tokibi Desktop é o aplicativo próprio do Tokibi para Windows. Ele junta, em uma única janela, quatro ideias:

| | |
|---|---|
| 🌄 **Ambientes** | Wallpapers vivos que se moldam em volta dos seus ícones e pausam quando você precisa de foco. |
| 🧩 **Notch e Barra de Tarefas** | Um Notch com widgets (mídia, calendário, painel dev, foco/Pomodoro, rotinas) e uma barra de tarefas com identidade Tokibi. |
| 🐾 **Companion** | Um pet em pixel art 2D que nasce de um ovo, evolui por níveis e cresce com o seu uso. |
| 🛶 **ESP32 Deck** | Um painel (no PC e numa placa ESP32-S3) onde cada agente de IA é um barco no lago. Quem brilha precisa de você. |

A direção visual é *dark gothic*: pedra antiga, vitrais, névoa âmbar, lua e chuva.

> O Tokibi Desktop é um produto independente. O Tokibi Dock AI é outro produto; só a moldura Notch é referência visual.

---

## Ambientes (wallpaper vivo)

Em **Ambientes**, você escolhe uma cena animada para o desktop. O catálogo reúne **Enseada do Sonho**, **Vila da Virada** e **Natal em São Paulo**.

![Aba Ambientes com Enseada do Sonho selecionada, o seletor de monitor e os três cartões do catálogo](media/readme/ambientes/enseada-catalogo.png)

### Aplicar uma cena ao desktop

1. Selecione um cenário nos cartões abaixo da imagem principal.
2. Use o seletor **Monitor** para editar a cena e as preferências daquela tela. Com vários monitores conectados, o Tokibi guarda uma configuração para cada um.
3. Clique em **Ativar wallpaper** para exibir a cena atrás dos ícones do Windows. Com o wallpaper ativo, trocar o cenário no catálogo atualiza a cena do monitor em edição. **Desativar wallpaper** encerra a exibição do Tokibi.

### Ver área de trabalho

O botão **Ver área de trabalho**, no canto superior da cena, abre uma prévia interativa dentro da aba **Ambientes**. Arraste os ícones de exemplo para testar como a paisagem se adapta ao agrupamento, use **+** para dar um nome ao grupo e clique em **Repor ícones** para restaurar as posições da prévia. **Ver cena limpa** volta à imagem sem os ícones de exemplo.

![Prévia da Enseada do Sonho com os grupos Estudos e Projetos sobre nuvens, Ver cena limpa no topo e Repor ícones na base](media/readme/ambientes/enseada-previa.png)

Abra **Opções da área de trabalho** (`☰`) para acessar **Pausar prévia** e, quando o wallpaper estiver ativo, **Pausar wallpaper**. O menu também reúne **Grupos do desktop** quando os grupos do Windows estão disponíveis. A animação do wallpaper entra em pausa automática quando a janela em foco cobre o monitor e volta quando o desktop reaparece.

A margem dos ícones, a intensidade visual e a opção **Reduzir movimento** ficam em **Ajustes → Ambientes**. [Ajustes de Ambientes](#ajustes-de-ambientes)

Na aba [Área de Trabalho](#área-de-trabalho), você pode configurar a barra de tarefas e os widgets que aparecem sobre o wallpaper.

---

## Área de Trabalho

### Barra de tarefas

Em **Área de Trabalho → Barra de tarefas**, experimente os acabamentos **Dark**, **Glass** e **Natal** e ajuste a altura da barra. Em **Widgets na barra**, adicione widgets, arraste para mudar a ordem e ajuste a largura de cada um. Os widgets que excedem o espaço disponível aparecem no bloco **+N**.

![Tela Barra de tarefas do Tokibi com Dark e Enseada selecionados, prévia de Clima agora e preferências do Windows](media/readme/area-de-trabalho/barra-de-tarefas.png)

<details>
<summary>Comparar os acabamentos Dark, Glass e Natal</summary>

As três prévias usam o formato **Enseada**, a altura **Confortável** e o widget **Clima agora**.

![Dark em carvão fosco, Glass em vidro fumê e Natal em azul-noite com luzes, todos no formato Enseada](media/readme/area-de-trabalho/acabamentos-da-barra.png)

</details>

Os formatos **Enseada**, **Obsidiana**, **Prisma** e **Mosaico** mudam a disposição dos ícones e dos widgets. No **Mosaico**, escolha o tom dos blocos entre **Branco**, **Cinza claro**, **Cinza azulado** e **Grafite**.

![Comparação dos formatos Enseada, Obsidiana, Prisma e Mosaico com o mesmo widget Clima agora](media/readme/area-de-trabalho/formatos-da-barra.png)

#### Temas sazonais

O acabamento **Natal** já está disponível e decora a barra com luzes e enfeites. Acabamentos para **Ano-Novo**, **Carnaval** e outras datas do calendário brasileiro estão previstos para futuras atualizações.

![Widgets na barra com o acabamento Natal aplicado ao formato Mosaico, com árvore, luzes e boneco de neve](media/readme/area-de-trabalho/widgets-na-barra-natal.png)

### Widgets na área

Em **Área de Trabalho → Widgets na área**, escolha um monitor e arraste os cartões pela grade para posicioná-los. A lista **Nesta tela** mostra o tamanho, a coluna e a linha de cada widget. Selecione um cartão na grade ou na lista para abrir seus ajustes. **Clima agora**, por exemplo, aceita os tamanhos **2×1** e **2×2**.

![Grade de Widgets na área com o monitor principal selecionado e os cartões Clima agora, Gráfico de contribuições e Beber água listados em Nesta tela](media/readme/area-de-trabalho/widgets-na-area-grade.png)

Em **Estilo do cartão**, escolha **Vidro**, **Escuro**, **Claro** ou **Colorido**. Ative **Mostrar widgets** para exibir os cartões sobre o wallpaper do monitor escolhido.

<details>
<summary>Comparar os quatro estilos dos cartões</summary>

![Clima agora, Beber água e Gráfico de contribuições no desktop com Enseada do Sonho, nos estilos Vidro, Escuro, Claro e Colorido](media/readme/area-de-trabalho/widgets-na-area-estilos.png)

</details>

Use **Editar na área de trabalho** para mover e redimensionar os cartões direto no desktop e clique em **Concluir** ao terminar. Veja os mesmos três widgets aplicados na [Enseada do Sonho no Windows](media/readme/ambientes/enseada-desktop.png).

### Galeria

Em **Área de Trabalho → Galeria**, use **Buscar widget** ou filtre por categoria para encontrar um cartão. Alterne **Prévia na** entre **Área de trabalho** e **Barra de tarefas** para ver como o widget aparece em cada lugar.

![Galeria de widgets do Tokibi com a busca, as categorias, as prévias e o painel Opções](media/readme/area-de-trabalho/galeria-catalogo.png)

#### Adicionar um widget à área de trabalho e à barra

1. Selecione o **Relógio** na categoria **Relógios**.
2. No painel **Opções**, escolha o tamanho na área de trabalho. Para conferir a largura na barra, alterne **Prévia na** para **Barra de tarefas**.
3. Em **Onde mostrar**, marque **Área de trabalho**, **Barra de tarefas** ou ambos. Clique em **Adicionar**.

![Opções do Relógio no tamanho 2×1 com os dois destinos marcados, seguidas do widget na lista Nesta tela e na barra de tarefas](media/readme/area-de-trabalho/galeria-relogio-configuracao.png)

Na área de trabalho, o **Relógio** mostra a hora e a data sobre o wallpaper. Na barra, clique no widget para abrir o painel com fuso horário, semana e dia do ano.

<details>
<summary>Ver o Relógio no desktop e na barra</summary>

![Relógio sobre a Enseada do Sonho e na barra de tarefas, com o painel de informações aberto](media/readme/area-de-trabalho/galeria-relogio-no-desktop.png)

</details>

---

## Painel

Para organizar os widgets da barra de tarefas, abra [Área de Trabalho → Barra de tarefas](#barra-de-tarefas). O botão **+** da barra do Tokibi abre a **Galeria**.

### Páginas

Em **Painel → Páginas**, monte telas de widgets em uma grade de **12×6**. Use **Editar blocos** para arrastar e redimensionar os cartões ou **Ver como fica** para interagir com a prévia no formato do **Celular**. A **Home** abaixo reúne relógio, mídia e indicadores de CPU, GPU, memória e rede.

![Prévia da página Home no formato Celular com relógio, mídia e indicadores do computador](media/readme/painel/paginas-home-previa.png)

<details>
<summary>Criar uma página e editar seus blocos</summary>

Em **+ Nova página**, escolha **Página em branco** ou um dos modelos. Os modelos já distribuem os blocos na grade.

![Janela Nova página com a opção Página em branco e modelos como Início, Sistema, Foco e Ambiente](media/readme/painel/paginas-modelos.png)

Selecione um cartão em **Editar blocos** para ver seus tamanhos e opções na aba **Bloco**. Na página **Ambiente**, o bloco **Previsão** mostra o ajuste de intervalo para os próximos dias.

![Editor da página Ambiente com Previsão selecionada e o intervalo Diário nos ajustes do bloco](media/readme/painel/paginas-editar-blocos.png)

Na aba **Página**, ajuste o nome, o ícone e a visibilidade no celular. Clique em **Salvar** para aplicar as mudanças.

![Ajustes da página Home com nome, ícone, visibilidade no celular e posição do mascote](media/readme/painel/paginas-ajustes.png)

</details>

### Catálogo

Em **Painel → Catálogo**, pesquise um widget ou filtre por categoria. A prévia mostra o tamanho na grade, a origem dos dados e a compatibilidade com **ESP32-S3**. Cada modo mostra o widget em um contexto diferente.

- **Enquadrado** mostra o widget no **Top Notch**.
- **Tela 12×6** mostra o espaço que o widget ocupa na grade de uma página no celular.
- **ESP32-S3** mostra o visor compacto para widgets compatíveis e informa o espaço ocupado na grade **4×3** da placa.

Selecione uma página em **Páginas**, abra o **Catálogo** e escolha o widget. Confira a **Página ativa** e clique em **+ Adicionar**. Na captura abaixo, o botão indica que o **Relógio** vai para a página **Ambiente**. Volte a **Páginas** para posicionar o bloco e salvar.

![Catálogo do Painel com o Relógio selecionado, a prévia Enquadrado e a ação Adicionar em Ambiente](media/readme/painel/catalogo-relogio.png)

<details>
<summary>Comparar o Relógio nos três modos de exibição</summary>

![O Relógio em Enquadrado no Top Notch, na Tela 12×6 do celular e no visor compacto ESP32-S3](media/readme/painel/catalogo-modos-de-exibicao.png)

</details>

<details>
<summary>Ver o filtro Clima & Céu</summary>

![Catálogo filtrado por Clima e Céu com a prévia do widget Previsão e a página Ambiente selecionada](media/readme/painel/catalogo-clima-e-ceu.png)

</details>

#### Ambiente na prévia do celular

Em **Páginas → Ambiente**, selecione **Celular → Ver como fica** para conferir a composição. O **Relógio analógico** aparece à esquerda, acima de **Ciclo solar**, e a **Previsão** ocupa a direita.

![Página Ambiente na prévia para celular com Relógio analógico, Ciclo solar e Previsão](media/readme/painel/paginas-ambiente-previa.png)

### Configurar o Painel

No cabeçalho do **Painel**, clique em **Configurar**. Em **Geral → Aparência & Tela**, ajuste o estilo dos cartões, a fonte, a cor de destaque e o modo noturno. Use **Abrir prévia** para conferir como a página fica.

![Configurações do Painel em Aparência e Tela, com controles de estilo, proteção OLED e modo noturno](media/readme/painel/configurar-geral-aparencia.png)

<details>
<summary>Ver as outras categorias de Geral</summary>

**Páginas & Retorno** define a página inicial e quanto tempo o Painel espera para voltar a ela ou trocar de página por uma regra.

![Configurações da página inicial, do retorno automático e dos tempos de troca](media/readme/painel/configurar-geral-paginas.png)

**Clima & Rede** configura a cidade, a unidade de temperatura, o modelo de previsão, o destino do ping e os adaptadores monitorados.

![Configurações de clima e rede com os controles do Open-Meteo, do ping e dos adaptadores](media/readme/painel/configurar-geral-clima.png)

**Companion** escolhe o personagem, o traje e as reações a música, IA e Pomodoro.

![Preferências do Companion com seleção de personagem, traje e reações](media/readme/painel/configurar-geral-companion.png)

**IA & Hooks** reúne provedores, exibição de cotas e a prévia das alterações nos hooks dos clientes CLI.

![Preferências de provedores de IA, cotas e hooks de clientes CLI](media/readme/painel/configurar-geral-ia.png)

**Dispositivos** reúne a conexão do Android por USB, o transporte do ESP32-S3 e as permissões de dispositivos pareados.

![Conexão Android por USB, configuração da ponte ESP32-S3 e permissões de dispositivos registrados](media/readme/painel/configurar-geral-dispositivos.png)

</details>

<details>
<summary>Atalhos</summary>

Selecione uma tecla da grade para editar seu rótulo, ícone, cor e ação. O exemplo usa **Terminal** para abrir o Windows Terminal no PC.

![Grade de Atalhos e formulário da tecla Terminal, com ação do tipo programa](media/readme/painel/configurar-atalhos.png)

</details>

<details>
<summary>Regras</summary>

Cada regra associa um gatilho a uma ação. Por exemplo, uma sessão de IA que precisa de atenção pode abrir a página **Sessões**. Em **+ Nova regra**, comece por um dos modelos rápidos ou por uma regra vazia.

![Lista de regras com o menu Nova regra aberto e os modelos rápidos disponíveis](media/readme/painel/configurar-regras.png)

</details>

<details>
<summary>Webhooks</summary>

Acompanhe os valores e avisos recebidos de programas e dispositivos. A aba também reúne os testes de integração e os controles para conectar o celular pelo Wi‑Fi.

![Integrações e automações com status de conexão, configuração do celular pelo Wi-Fi e valores recebidos pelo Painel](media/readme/painel/configurar-webhooks.png)

</details>

<details>
<summary>Avançado</summary>

Consulte o diagnóstico local e use o **Editor JSON** para copiar ou aplicar a configuração do Painel. **Manutenção** reúne a restauração das preferências de fábrica.

![Diagnóstico local, manutenção e editor JSON para exportar ou importar a configuração](media/readme/painel/configurar-avancado.png)

</details>

### Pet

Em **Painel → Pet**, escolha entre **Pet do Desktop** e **Pet do Deck**.

#### Pet do Desktop

A prévia **Patrulha na barra de tarefas** mostra a Succubus e permite ajustar o tamanho, a velocidade, a presença do Imp e as cenas da patrulha. A barra de **Progresso** mostra o XP, que aumenta com o tempo de uso e com tarefas concluídas pelo agente.

Em **Evoluções**, você pode escolher qualquer uma das cinco formas para patrulhar a barra de tarefas e aparecer no Painel. A escolha preserva o nível e o XP. Use **Seguir evolução** para voltar à forma correspondente ao nível atual.

![Pet do Desktop com a Succubus e o Imp na prévia da patrulha, barra de XP e seletor de evoluções](media/readme/painel/pet-desktop-patrulha.png)

A Succubus nasce na forma **Humana** e passa por quatro evoluções.

| Humana | Humana Diaba | Humana Diaba (Morena) | Diaba Roxa | Diaba Vermelha |
| :---: | :---: | :---: | :---: | :---: |
| ![Humana na patrulha com o Imp](media/readme/painel/pet-desktop-forma-humana.png) | ![Humana Diaba na patrulha com o Imp](media/readme/painel/pet-desktop-forma-humana-diaba.png) | ![Humana Diaba (Morena) na patrulha com o Imp](media/readme/painel/pet-desktop-forma-morena.png) | ![Diaba Roxa na patrulha com o Imp](media/readme/painel/pet-desktop-forma-roxa.png) | ![Diaba Vermelha na patrulha com o Imp](media/readme/painel/pet-desktop-forma-vermelha.png) |
| Nível 1 | Nível 10 | Nível 20 | Nível 30 | Nível 40 |

<details>
<summary>Galeria de animações</summary>

Selecione um cartão para reproduzir a animação no palco da patrulha. Os dois recortes mostram as 30 animações da forma **Humana Diaba (Morena)**, com quatro linhas em cada imagem.

![Primeiras quatro linhas da galeria de animações da Succubus, com Base, Mover, Poses e Ar](media/readme/painel/pet-desktop-galeria.png)

![Quatro linhas seguintes da galeria de animações da Succubus, com Chão, Ação, Cenas e transformações](media/readme/painel/pet-desktop-galeria-acao.png)

</details>

<details>
<summary>Ferramentas de teste</summary>

Use os controles para testar ganhos de XP, avanço de nível e cenas de evolução. As ações deste painel alteram o nível e o XP salvos do Pet do Desktop.

![Ferramentas de teste do Pet do Desktop com controles de XP, nível, evolução e retorno ao ovo](media/readme/painel/pet-desktop-testes.png)

</details>

<sub>Arte da Succubus por GandalfHardcore. Efeitos de Bloodmoon Grimoire por NogitsuneGurl.</sub>

#### Pet do Deck

Em **Painel → Pet → Pet do Deck → Cuidar do pet**, o visor mostra a Succubus e o Imp. O cartão **Estado do pet** reúne a forma, o nível, o progresso, os corações, a alegria, a energia e as moedas.

![Pet do Deck na tela Cuidar do pet com a Succubus, o Imp e o cartão Estado do pet](media/readme/painel/pet-deck-visao-geral.png)

<details>
<summary>Alimentar, brincar e descansar</summary>

Em **Comer**, cada alimento mostra seu custo em moedas e quantos corações recupera. **Brincar** abre um minijogo e **Dormir** permite recuperar energia. Os cuidados também contribuem para o XP da Succubus.

![Menu Comer no visor do Deck com seis opções, preços em moedas e corações recuperados](media/readme/painel/pet-deck-comer.png)

</details>

<details>
<summary>Evolução e simulação</summary>

Dentro do visor, toque em **Evolução** para abrir o **Caminho da Evolução** da Succubus. Ali aparecem a forma atual, o XP total e a próxima forma. A aba **Evolução**, ao lado de **Cuidar do pet**, abre a simulação do Diabrete, com um contador de tokens e os estágios mostrados abaixo.

![Aba Evolução com o selo Simulação, o contador de tokens e as fases do Diabrete](media/readme/painel/pet-deck-simulacao.png)

</details>

<details>
<summary>Na placa ESP32-S3</summary>

Com a placa conectada ao PC, o visor acompanha o estado dos agentes reais, incluindo atividade e pedidos de atenção. O ganho de XP pela atividade dos agentes é demonstrado no **Modo de exemplo** do app.

![Foto da placa ESP32-S3 com a Succubus, o Imp e o indicador Conectado na tela Pet](media/readme/painel/pet-deck-esp32-s3.png)

</details>

---

## ESP32 Deck

Abra **Painel → Dispositivos → ESP32 Deck** para acompanhar agentes, explorar a prévia do visor e encontrar os controles de conexão da placa.

### Lago Carmesim

Sessões detectadas de **Claude Code**, **Codex** e **Antigravity** aparecem como barcos. O Lago indica quem está trabalhando, quem terminou, quem deu erro e quem está esperando. Use **Dia** ou **Noite** para trocar a iluminação. A captura mostra o estado inicial **Nenhum agente no Lago** e o botão **Ver exemplo**.

![Lago Carmesim com o modo Dia selecionado e o cartão Nenhum agente no Lago](media/readme/painel/deck-lago.png)

### Sessões

A aba **Sessões** mostra um histórico de exemplo com busca por título, pasta ou branch. **Retomar** demonstra a reabertura de uma sessão no Lago em modo de exemplo. O cartão **Pelo terminal** lista comandos propostos.

![Sessões anteriores com busca, registros de exemplo, botões Retomar e propostas de comandos](media/readme/painel/deck-sessoes.png)

### Placa

Em **Placa**, o **visor simulado** abre na janela do Tokibi. Escolha uma tela como **Lago**, **Pet**, **Do PC** ou **Ambiente** na faixa abaixo do visor. A captura usa **Lago** no formato **ES3C35P de 3,5″ · 480 × 320**.

![Prévia do visor ES3C35P com o Lago selecionado, seletor de telas e ajustes de formato, capa e brilho](media/readme/painel/deck-visor.png)

<details>
<summary>Formatos do visor e gestos</summary>

Em **Ajustes do visor**, compare os formatos, altere a capa e ajuste o brilho da prévia. Abra **Gestos e aprovação** para ver os controles de simulação por toque.

![Menu Formato aberto com cinco opções e o painel Gestos e aprovação expandido](media/readme/painel/deck-formatos-visor.png)

</details>

Para alimentar, brincar e acompanhar a Succubus, abra [Pet do Deck](#pet-do-deck).

<details>
<summary><b>Como a aprovação funciona (e por que é segura)</b></summary>

```
CLI pede permissão
  → hook PermissionRequest (tokibi.exe --agent-hook <provedor>)
  → servidor local 127.0.0.1 → broker de aprovações
  → pacote enviado à placa pela porta serial
  → você toca (negar) ou segura 0,6 s (permitir)
  → a decisão volta ao CLI
```

- Tudo roda **localmente**. Sem login de conta e sem chave de API do provedor.
- Os hooks são **opt-in**: o instalador mostra um diff, faz backup e não apaga hooks de terceiros.
- Falhas sempre são em **modo aberto**: se a placa está offline ou o tempo esgota (85 s), o CLI mostra o diálogo normal no PC.
- Resumos enviados à placa mascaram segredos (tokens, senhas, credenciais em URL) e são truncados.

</details>

#### Gerenciar placa

Em **Placa**, clique em **Gerenciar placa** para abrir **Conexão**, **Rede**, **Atualizações** e **OpenBot**.

Em **Conexão**, o botão **Configurar conexão e envio** leva ao formulário **Configurar → Geral → Dispositivos**, onde você escolhe o transporte e envia a página do Painel ao ESP32-S3. Os cartões **Placas de exemplo** ilustram estados e tipos de conexão.

![Tela Gerenciar placa em Conexão com o botão Configurar conexão e envio e o catálogo de placas de exemplo](media/readme/painel/deck-gerenciar-conexao.png)

<details>
<summary>Rede</summary>

A tela **Rede** simula o envio das configurações de Wi-Fi, a lista de placas na rede e a mensagem que aparece no visor durante a conexão.

![Simulação de Rede com formulário de Wi-Fi, lista de placas e prévia da conexão no visor](media/readme/painel/deck-gerenciar-rede.png)

</details>

<details>
<summary>Atualizações</summary>

A tela **Atualizações** simula avisos de novas versões do aplicativo e exibe estados de firmware para as placas de exemplo.

![Simulação de Atualizações com aviso de versão, opções de aviso e estados de firmware das placas de exemplo](media/readme/painel/deck-gerenciar-atualizacoes.png)

</details>

<details>
<summary>OpenBot</summary>

O leitor do **OpenBot** mostra quando um agente tem um pedido pendente. Os hooks opcionais reportam o início, a atividade e a conclusão de sessões do **Claude Code** e do **Codex**. Use **Ver o que muda** para conferir a prévia da configuração dos hooks.

![Configuração do OpenBot no Deck com leitor ligado, seleção de Claude Code ou Codex e estado dos hooks](media/readme/painel/deck-gerenciar-openbot.png)

</details>

### Ajustes da prévia

Em **Ajustes da prévia → Geral**, compare brilho, escurecimento por inatividade, cenário e os controles simulados de aprovação e guarda de CPU. O cartão **Resultado na prévia** alterna entre **Pedido**, **Ociosa** e **Em uso**. A captura mostra **Pedido** com o selo **Simulação**.

![Ajustes da prévia com controles de brilho, escurecimento, cenário e um pedido de aprovação simulado](media/readme/painel/deck-ajustes-previa.png)

---

## Android

Em **Painel → Dispositivos → Android**, escolha entre **APK e conexão USB** e **Parear por QR**. Os dois atalhos abrem o formulário correspondente em **Configurações do Painel**.

![Tokibi para Android com os botões APK e conexão USB e Parear por QR](media/readme/painel/android-atalhos.png)

<details>
<summary>APK e conexão USB</summary>

O atalho abre **Geral → Dispositivos → Android via Cabo USB**. O cartão mostra a detecção do ADB, o celular conectado, a instalação do Tokibi Companion e o estado do túnel USB. Se o celular for detectado e o aplicativo ainda estiver por instalar, use **Instalar App e Conectar USB**.

![Configurações de Dispositivos com o Tokibi Companion instalado e o túnel USB ativo](media/readme/painel/configurar-geral-dispositivos.png)

</details>

<details>
<summary>Parear por QR</summary>

O atalho abre **Webhooks → Conectar celular pelo Wi-Fi**. Com o Tokibi Companion instalado e os dois dispositivos na mesma rede, ligue o acesso pelo Wi-Fi, selecione **Android** e use **Mostrar QR Code** para parear pela câmera do celular.

![Webhooks com o cartão Conectar celular pelo Wi-Fi, Android selecionado e o botão Mostrar QR Code](media/readme/painel/configurar-webhooks.png)

</details>

### Painel no celular

A **Home** do **Tokibi Companion** em paisagem reúne relógio, clima, reprodução de mídia e indicadores de CPU, GPU, memória e rede do PC. Na parte inferior aparecem os controles para navegar entre as páginas do Painel.

![Foto da Home do Tokibi Companion em um celular Android na horizontal, com relógio, clima, mídia e métricas do PC](media/readme/painel/android-home.png)

---

## Rotinas

Em **Minhas tarefas**, escolha um dia, adicione tarefas e marque o que já concluiu. Os widgets **Lista de tarefas**, **Próxima tarefa** e **Contagem** refletem o progresso salvo em **Rotinas**.

![Rotinas com três tarefas do dia, uma concluída e o assistente Windows-Use ao lado](media/readme/rotinas/tarefas-do-dia.png)

**Usar no assistente** leva o título da tarefa a um rascunho no **Windows-Use**. Use **Chat** para conversar ou **Tarefa no Windows** para pedir uma ação no computador. O botão **Configurar agente** abre os ajustes de acesso, provedor e modelo. [Ajustes do agente](#agente-windows-use)

Quando o Windows-Use conclui um pedido, a aba **Rotinas** do **Top Notch** mostra **Tarefa concluída**. No exemplo, a resposta terminou no modo **Chat**.

![Top Notch em Rotinas com o aviso Tarefa concluída após uma resposta no modo Chat](media/readme/rotinas/top-notch-conclusao.png)

---

## Notch

Na aba **Notch**, use a **Prévia da área de trabalho** para abrir o painel do topo, o da barra de tarefas ou os dois. Em **Configurar Notch**, escolha qual deles editar.

### Top Notch

O painel no topo da tela reúne controles de mídia, agenda e foco. Em **Abas**, escolha quais aparecem e em que ordem. Use **Widgets do Painel** para adicionar cartões do catálogo e **Comportamento** para escolher o estado inicial.

![Top Notch aberto na prévia da área de trabalho, com mídia, agenda e foco, ao lado da configuração de abas](media/readme/notch/top-notch.png)

### Taskbar Notch

Com o visual Tokibi ativo, o **Taskbar Notch** abre um painel compacto a partir da barra de tarefas, com controles de mídia e acesso às abas. Na prévia, selecione **Barra de tarefas** para vê-lo aberto. Em **Configurar Notch → Taskbar Notch → Comportamento**, escolha como abrir o painel e onde posicionar o atalho na barra.

![Taskbar Notch aberto acima da barra de tarefas, com controles de mídia e atalhos para as abas](media/readme/notch/taskbar-notch.png)

<details>
<summary>Mídia do navegador</summary>

A extensão **Tokibi · Mídia** detecta abas com áudio e envia ao Tokibi Desktop o título e o ícone do site. Com **Capas da mídia** ativado, também pode mostrar a capa do álbum ou o pôster do vídeo quando a página disponibiliza a imagem.

![Extensão Tokibi · Mídia conectada ao Desktop, com opções de ícones dos sites e capas da mídia](media/readme/notch/extensao-midia.png)

Veja como instalar e parear a extensão em [Tokibi Desktop · Mídia](apps/windows/browser-extension/README.md).

</details>

---

## Ajustes gerais

Abra **Ajustes** pela engrenagem no canto superior direito da janela do Tokibi.

### Ajustes de Ambientes

Em **Configurar tema**, ajuste a margem dos ícones, a intensidade visual e a opção **Reduzir movimento** para o monitor selecionado. **Wallpaper e monitor** mostra o estado da cena e da pausa automática. Em **Restauração**, você pode repor as posições dos ícones da prévia ou restaurar as opções visuais do monitor.

![Ajustes de Ambientes na Enseada do Sonho com opções do tema, estado do monitor e restauração](media/readme/ajustes/ambientes.png)

### Atalho do Notch

Em **Ajustes → Notch**, escolha a combinação global para abrir o painel pelo teclado. O app recomenda **Alt + Espaço**. **Abrir aba Notch** leva à prévia e aos controles de exibição. [Aba Notch](#notch)

![Ajustes do Notch com Alt + Space selecionado e o botão Abrir aba Notch](media/readme/ajustes/notch.png)

### Agente Windows-Use

Em **Conexão do agente**, escolha o modo de acesso, o provedor e o modelo. **O que o Tokibi aprendeu** reúne a memória local usada nas sugestões de rotina. Ali você pode controlar o aprendizado, autorizar a leitura do nome do app em foco e adicionar ou limpar os fatos salvos.

![Ajustes do Agente Windows-Use com provedor, modelo, status das conexões e controles da memória local](media/readme/ajustes/agente-windows-use.png)

### Dados e privacidade

**Dados do wallpaper** informa onde as preferências ficam salvas. O Tokibi guarda essas preferências neste PC, sem conta ou sincronização. [Dados usados pelo wallpaper](docs/seguranca/wallpaper.md)

![Ajustes de Dados e privacidade com o cartão Dados do wallpaper e o estado das preferências locais](media/readme/ajustes/dados-e-privacidade.png)

---

## Companion em pixel art

A Succubus começa como um ovo. Em **Painel → Pet**, escolha como acompanhar sua evolução.

- No **Pet do Desktop**, escolha a forma que patrulha a barra de tarefas e experimente as animações na galeria. [Pet do Desktop](#pet-do-desktop)
- No **Pet do Deck**, acompanhe o progresso e cuide dela no visor do ESP32-S3. [Pet do Deck](#pet-do-deck)

> A arte de packs comprados é usada com licença e o fluxo de pixel art do projeto segue as skills em [`skills/`](skills/).

---

## Como funciona por baixo

```
┌─────────────────────────────┐        JSON Lines        ┌───────────────────────────┐
│  Tauri 2 (Rust + TS/HTML)   │ ───────────────────────▶ │ Host do wallpaper (C#/.NET │
│  janela, Notch, Deck, Pets  │                          │ + WebView2, cena offline)  │
└──────────────┬──────────────┘                          └───────────────────────────┘
               │ 127.0.0.1 (hooks)         serial / USB
               ▼                                  ▼
   Claude Code · Codex · Antigravity        Placa ESP32-S3 (LVGL)
```

| Pasta | Conteúdo |
|---|---|
| `apps/windows` | Aplicativo Tauri 2 (frontend em TypeScript, core em Rust) |
| `apps/windows/platform/windows` | Host do wallpaper em C#/.NET com WebView2 |
| `firmware/` | Firmware das placas ESP32 (deck 3,5" e chaveiro C3) |
| `crates/` | Crates Rust compartilhados |
| `skills/` | Skills locais (pixel art, segurança, comentários de código etc.) |
| `tools/` | Ferramentas de geração de arte e firmware |

---

## Começando

### Requisitos

Windows 10/11, Node.js, **.NET 10 SDK**, Rust (toolchain MSVC) e Microsoft C++ Build Tools. Veja os [pré-requisitos do Tauri 2](https://v2.tauri.app/start/prerequisites/).

### Rodar em desenvolvimento

```powershell
cd apps/windows
npm install
npm run tauri:dev
```

Na tela **Ambientes**, escolha um cenário e clique em **Ativar wallpaper**.

### Gerar o instalador

```powershell
cd apps/windows
npm run tauri:package
```

O instalador NSIS de 64 bits sai em `apps/windows/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`. Mais detalhes no [README do app Windows](apps/windows/README.md).

### Android via USB (ADB)

Para abrir o Painel no Tokibi Companion por cabo, instale o **Android SDK Platform Tools** (`adb.exe`):

- Baixe em https://developer.android.com/tools/releases/platform-tools ou use `winget install Google.PlatformTools`.
- No aparelho, ative **Opções do desenvolvedor › Depuração USB** e aceite a confirmação ao conectar.
- Se o `adb.exe` estiver fora do `PATH`, informe o caminho em **Painel → Configurar → Geral → Dispositivos → Opções avançadas**.

> Para conectar o celular pelo Wi-Fi, abra **Painel → Configurar → Webhooks** e escolha **Android** ou **iPhone ou navegador**.

---

## Documentação

- [Índice da documentação](docs/README.md)
- [Segurança](SECURITY.md)
- [Código de Conduta](CODE_OF_CONDUCT.md)
- [Contribuição](CONTRIBUTING.md)
- [Licença](LICENSE)
- [Créditos e licenças de terceiros](THIRD_PARTY_NOTICES.md)
- [Reorganização do Tokibi e mapa do projeto](docs/reorganizacao-do-tokibi.md)
- [Trilha de apresentação e capturas do README](docs/trilha-midia-readme.md)
- [ADR-0001: produto próprio](docs/decisoes/ADR-0001-produto-proprio.md)
- [Acervo local de planos, protocolos e referências](docs/README.md#acervo-local)

## Status

Em desenvolvimento ativo. O wallpaper vivo está em ativação experimental no monitor principal. O firmware do ESP32 Deck inclui agentes, aprovação de permissões e a Succubus com evolução e minijogo.

---

<div align="center"><sub>Feito com carinho no Brasil 🇧🇷 · Repositório e produto privados</sub></div>
