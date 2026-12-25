<!-- Gerado por tools/gerar-guia-widgets.mjs. Para mudar um texto, edite apps/windows/frontend/src/state/widget-manual.ts e gere de novo. -->

# Computador

[← Voltar ao guia](README.md)

Estes widgets vão no celular e, quando indicado, na placa. As opções ficam em **Painel › Páginas**: clique no bloco e abra a aba **Bloco**. Depois de mudar, clique em **Salvar**.

- [Bloco de métrica](#bloco-de-métrica)
- [Medidor](#medidor)
- [Gráfico](#gráfico)
- [Memória & discos](#memória--discos)
- [Detalhes da GPU](#detalhes-da-gpu)
- [Principais processos](#principais-processos)
- [Processos](#processos)
- [Tocando agora](#tocando-agora)
- [Letras sincronizadas](#letras-sincronizadas)
- [Volume](#volume)
- [Barras de áudio](#barras-de-áudio)
- [Grade de atalhos](#grade-de-atalhos)
- [Botão grande](#botão-grande)
- [Trackpad](#trackpad)
- [Docker](#docker)
- [Discord](#discord)
- [Amigos da Steam](#amigos-da-steam)
- [Atividade de amigos da Steam](#atividade-de-amigos-da-steam)
- [Jogando agora · Steam](#jogando-agora--steam)
- [Biblioteca da Steam](#biblioteca-da-steam)
- [Todos os aplicativos](#todos-os-aplicativos)
- [OBS Studio](#obs-studio)
- [Console de aplicativo](#console-de-aplicativo)
- [Ditado](#ditado)
- [Comando](#comando)
- [Baterias de dispositivos](#baterias-de-dispositivos)
- [No ar](#no-ar)
- [Regras](#regras)
- [Cuidado com a bateria](#cuidado-com-a-bateria)

## Bloco de métrica

Um valor ao vivo com um minigráfico.

*Onde aparece: Celular, Placa e Notch.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **Métrica**, escolha o que ele mede, como processador, memória ou placa de vídeo.

<details><summary>Todas as opções (1)</summary>

- **Métrica:** escolha entre Processador (CPU), Placa de vídeo (GPU), Memória (RAM), Rede (RX/TX) e Bateria.

</details>

Na placa, a escolha principal fica logo abaixo do tamanho do bloco.

Também existe no [Notch](notch.md#bloco-de-métrica--processador-cpu), com opções próprias.

## Medidor

Medidor em anel para uma métrica.

*Onde aparece: Celular, Placa, Barra de tarefas e Área de trabalho.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **Métrica**, escolha o que o anel mede.

<details><summary>Todas as opções (1)</summary>

- **Métrica:** escolha entre Processador (CPU), Placa de vídeo (GPU), Memória (RAM) e Bateria.

</details>

Na placa, a escolha principal fica logo abaixo do tamanho do bloco.

Também existe na barra e na área: [Atividade](area-e-barra.md#atividade), com opções próprias.

## Gráfico

Histórico recente de uma ou mais métricas.

*Onde aparece: Celular, Placa, Barra de tarefas e Área de trabalho.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **Série**, marque uma ou mais leituras. Cada uma vira uma linha do gráfico.

<details><summary>Todas as opções (1)</summary>

- **Série:** marque entre CPU, GPU, RAM e Rede.

</details>

Na placa, a escolha principal fica logo abaixo do tamanho do bloco.

Também existe na barra e na área: [Rede](area-e-barra.md#rede), com opções próprias.

## Memória & discos

Barras de uso da memória, da placa de vídeo e dos discos que você escolher, e há quanto tempo o PC está ligado.

*Onde aparece: Celular, Placa, Barra de tarefas e Área de trabalho.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **O que mostrar**, marque a memória, a memória de vídeo e os discos que interessam. Com **Tudo**, aparecem todos.

**Dicas**

- Um disco externo desconectado some do widget e volta quando for ligado.

<details><summary>Todas as opções (1)</summary>

- **O que mostrar:** marque os que interessam. A lista mostra o que o PC tem agora.

</details>

Também existe na barra e na área: [Armazenamento](area-e-barra.md#armazenamento), com opções próprias.

## Detalhes da GPU

Placa de vídeo: carga, histórico, VRAM dedicada e memória compartilhada.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Se o PC tiver mais de uma placa, escolha em **Placa de vídeo**.

<details><summary>Todas as opções (1)</summary>

- **Placa de vídeo:** escolha na lista, que mostra o que o PC tem agora.

</details>

## Principais processos

Os aplicativos mais pesados e a quantidade de instâncias de cada um.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **Ordenar por**, escolha o que põe um programa no topo da lista.

<details><summary>Todas as opções (1)</summary>

- **Ordenar por:** escolha entre Uso de CPU (%) e Memória (MB).

</details>

Na placa, a escolha principal fica logo abaixo do tamanho do bloco.

## Processos

Os programas mais pesados. Com a permissão em Conexões, fecha ou encerra um deles com segundo toque.

*Onde aparece: Celular e Placa.*

**Se precisar:** [Dar a permissão](contas.md#dar-a-permissão).

Já funciona ao ser colocado. Se quiser mudar algo:

- Para fechar programas por ele, dê a permissão.
- Em **Ao fechar um programa**, escolha entre pedir para fechar e encerrar na hora.

**Dicas**

- Encerrar na hora não salva o que está aberto no programa.

<details><summary>Todas as opções (1)</summary>

- **Ao fechar um programa:** escolha entre Pedir para fechar, como o botão X e Encerrar na hora, sem salvar.

</details>

Na placa, a escolha principal fica logo abaixo do tamanho do bloco.

## Tocando agora

Faixa, capa, controles e volume da sessão de mídia do PC.

*Onde aparece: Celular, Placa, Notch, Barra de tarefas e Área de trabalho.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Toque uma música ou um vídeo no PC. A capa e os botões aparecem sozinhos.
- **Mostrar jogo da Steam quando não houver música tocando** aproveita o espaço quando nada toca.

<details><summary>Todas as opções (1)</summary>

- **Mostrar jogo da Steam quando não houver música tocando:** liga ou desliga. Começa ligado. Mostra a capa e o tempo do jogo aberto na Steam enquanto nada toca.

</details>

Também existe na barra e na área: [Tocando agora](area-e-barra.md#tocando-agora) e no [Notch](notch.md#tocando-agora), com opções próprias.

## Letras sincronizadas

A letra da música que toca no computador, com a linha cantada em destaque enquanto toca. A busca vem desligada. Ao ligar, o Tokibi pede a letra ao LRCLIB (gratuito, sem conta).

*Onde aparece: Celular e Placa.*

1. Ligue **Buscar letras no LRCLIB**. O Tokibi envia o título e o artista a esse serviço gratuito.
2. Toque uma música no PC.

**Dicas**

- **A letra está fora do tempo?** Mude **Ajuste de tempo em ms**. Com 500, a linha aparece meio segundo antes.

<details><summary>Todas as opções (4)</summary>

- **Título:** o nome no alto do widget. Vazio, fica o nome padrão.
- **Buscar letras no LRCLIB (envia título e artista da música):** liga ou desliga. Começa desligado.
- **Mostrar letras sem sincronia quando não houver sincronizadas:** liga ou desliga. Começa ligado.
- **Ajuste de tempo em ms (positivo mostra as linhas antes):** um número. Começa em 0.

</details>

Na placa, valem só: **Título**, **Buscar letras no LRCLIB (envia título e artista da música)** e **Ajuste de tempo em ms (positivo mostra as linhas antes)**.

## Volume

Controle deslizante de volume do PC (arraste), mudo e passos. Vertical quando alto.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **Dispositivo**, escolha outra saída de som, como o fone. Sem escolha, ele controla o volume do PC.

<details><summary>Todas as opções (1)</summary>

- **Dispositivo:** escolha na lista, que mostra o que está ligado ou aberto agora.

</details>

## Barras de áudio

Barras com os picos recentes do som que o PC está tocando. Não separa graves e agudos.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Ele se mexe com o som que toca no PC.
- **Barras**, **Cores** e **Barras segmentadas** mudam o desenho.

<details><summary>Todas as opções (5)</summary>

- **Barras:** um número, de 4 a 48. Começa em 24.
- **Cores:** escolha entre Clássico verde/âmbar, Tokibi Menta, Dourado Notch e Violeta Neon.
- **Barras segmentadas (estilo LED):** liga ou desliga. Começa ligado.
- **Topo de pico:** liga ou desliga. Começa ligado.
- **Título (vazio = nenhum):** o nome no alto do widget. Vazio, fica o nome padrão.

</details>

Na placa, valem só: **Título (vazio = nenhum)**.

## Grade de atalhos

Teclas que executam os atalhos cadastrados. Segurar aciona o segundo atalho, quando houver.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Criar um atalho](contas.md#criar-um-atalho).

1. Crie os seus atalhos.
2. Marque os atalhos que devem aparecer. Sem nada marcado, aparecem todos os que servem.
3. **Colunas** define quantas teclas cabem por linha.

<details><summary>Todas as opções (2)</summary>

- **Colunas:** um número, de 1 a 8. Começa em 4.
- **Atalhos (nenhum selecionado = todos):** veja [Criar um atalho](contas.md#criar-um-atalho).

</details>

Na placa, valem só: **Atalhos (nenhum selecionado = todos)**.

## Botão grande

Um atalho como uma tecla grande.

*Onde aparece: Celular, Placa, Barra de tarefas e Área de trabalho.*

**Antes de começar:** [Criar um atalho](contas.md#criar-um-atalho).

1. Crie um atalho.
2. Em **Atalho**, escolha o que a tecla faz.

<details><summary>Todas as opções (2)</summary>

- **Atalho:** veja [Criar um atalho](contas.md#criar-um-atalho).
- **Mostrar o rótulo:** liga ou desliga. Começa ligado.

</details>

Na placa, a escolha principal fica logo abaixo do tamanho do bloco.

Também existe na barra e na área: [Atalho](area-e-barra.md#atalho), com opções próprias.

## Trackpad

Controla o mouse do PC pelo celular. Um toque clica, dois dedos fazem o clique direito ou rolam a página, e segurar arrasta.

*Onde aparece: Celular.*

**Antes de começar:** [Dar a permissão](contas.md#dar-a-permissão).

1. Dê a permissão de mouse.
2. Nas opções do widget, ligue **Permitir controlar o mouse pelo telefone** e salve.
3. No celular, passe o dedo para mover o ponteiro. Um toque clica, e dois dedos rolam a página.

**Dicas**

- Ponteiro lento ou rápido demais? Mude **Sensibilidade do ponteiro**.

<details><summary>Todas as opções (10)</summary>

- **Permitir controlar o mouse pelo telefone:** liga ou desliga. Começa desligado. Também precisa da permissão de mouse e ditado, em Conexões.
- **Sensibilidade do ponteiro:** um número, de 0.2 a 5. Começa em 1.
- **Aceleração do ponteiro:** liga ou desliga. Começa ligado.
- **Duração do toque prolongado para arrastar (ms):** um número, de 150 a 1500. Começa em 350.
- **Velocidade de rolagem:** um número, de 0.2 a 5. Começa em 1.
- **Rolagem natural:** liga ou desliga. Começa desligado.
- **Barra de rolagem na borda:** escolha entre Borda direita, Borda esquerda e Oculta.
- **Largura da barra de rolagem (px):** um número, de 20 a 90. Começa em 36.
- **Feedback tátil:** escolha entre Desligado, Leve, Normal e Forte.
- **Vibração leve ao rolar:** liga ou desliga. Começa desligado.

</details>

## Docker

Mostra os containers do Docker ou do Podman deste PC, com situação, CPU e memória. Pode iniciar, parar e reiniciar cada um.

*Onde aparece: Celular e Placa.*

1. Abra o Docker Desktop ou o Podman neste PC.
2. Para ligar e desligar containers por ele, ligue **Permitir iniciar, parar e reiniciar**.

**Dicas**

- Este widget é para quem já usa containers.

<details><summary>Todas as opções (4)</summary>

- **Título:** o nome no alto do widget. Vazio, fica o nome padrão.
- **Apenas containers cujo nome ou projeto Compose contém:** escreva o texto.
- **Mostrar containers parados:** liga ou desliga. Começa ligado.
- **Permitir iniciar, parar e reiniciar:** liga ou desliga. Começa desligado.

</details>

Na placa, valem só: **Título**, **Apenas containers cujo nome ou projeto Compose contém** e **Mostrar containers parados**.

## Discord

Mostra o canal de voz, quem está nele, os canais para entrar e as notificações recentes, com botões de silenciar, ensurdecer e sair. Usa o aplicativo do Discord aberto no PC.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Ligar o Discord](contas.md#ligar-o-discord).

1. Ligue o Discord, e deixe o aplicativo dele aberto no PC.
2. Para usar os botões pelo celular, ligue **Permitir silenciar, ensurdecer, sair e entrar pelo telefone**.

<details><summary>Todas as opções (4)</summary>

- **Seu aplicativo do Discord:** veja [Ligar o Discord](contas.md#ligar-o-discord).
- **Mostrar os canais de voz para entrar:** liga ou desliga. Começa ligado.
- **Mostrar notificações recentes:** liga ou desliga. Começa ligado.
- **Permitir silenciar, ensurdecer, sair e entrar pelo telefone:** liga ou desliga. Começa desligado.

</details>

Na placa, valem só: **Seu aplicativo do Discord**.

## Amigos da Steam

Amigos da Steam online, com retrato, situação e jogo atual.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Ligar a Steam](contas.md#ligar-a-steam).

1. Ligue a Steam.
2. Em **Ordenar por**, escolha quem aparece primeiro.

<details><summary>Todas as opções (5)</summary>

- **Título (vazio = padrão):** o nome no alto do widget. Vazio, fica o nome padrão.
- **Conexão com a Steam:** veja [Ligar a Steam](contas.md#ligar-a-steam).
- **Mostrar amigos offline:** liga ou desliga. Começa desligado.
- **Ordenar por:** escolha entre Em jogo primeiro, Online primeiro e Ordem alfabética.
- **Mostrar os totais no topo:** liga ou desliga. Começa ligado.

</details>

Na placa, valem só: **Título (vazio = padrão)**, **Conexão com a Steam**, **Mostrar amigos offline** e **Ordenar por**.

## Atividade de amigos da Steam

Mostra quando os amigos entram, saem, abrem ou fecham um jogo, desde que o Tokibi abriu.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Ligar a Steam](contas.md#ligar-a-steam).

1. Ligue a Steam.
2. Em **Eventos mostrados**, escolha entre jogos, entradas e saídas ou tudo.

**Dicas**

- A lista começa vazia e se enche enquanto o Tokibi está aberto.

<details><summary>Todas as opções (4)</summary>

- **Título (vazio = padrão):** o nome no alto do widget. Vazio, fica o nome padrão.
- **Conexão com a Steam:** veja [Ligar a Steam](contas.md#ligar-a-steam).
- **Eventos mostrados:** escolha entre Todos, Só jogos e Só online e offline.
- **Mostrar há quanto tempo:** liga ou desliga. Começa ligado.

</details>

Na placa, valem só: **Título (vazio = padrão)**, **Conexão com a Steam** e **Eventos mostrados**.

## Jogando agora · Steam

Jogo aberto na Steam, com capa, tempo de sessão, horas totais e uso de GPU e CPU.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Abra um jogo pela Steam. O widget percebe sozinho.
- Em **Quando nenhum jogo estiver em execução**, escolha o que ele mostra.
- Para abrir jogos por ele, ligue **Permitir abrir jogo selecionado com 1 clique pelo card**.

<details><summary>Todas as opções (6)</summary>

- **Exibir capa oficial do jogo:** liga ou desliga. Começa ligado.
- **Mostrar cronômetro da sessão atual:** liga ou desliga. Começa ligado.
- **Mostrar horas totais jogadas:** liga ou desliga. Começa ligado.
- **Exibir carga de GPU, VRAM e CPU durante o jogo:** liga ou desliga. Começa ligado.
- **Quando nenhum jogo estiver em execução:** escolha entre Mostrar último jogo jogado, Mostrar os 3 últimos jogos e Aguardar próxima partida.
- **Permitir abrir jogo selecionado com 1 clique pelo card:** liga ou desliga. Começa desligado.

</details>

Na placa, valem só: **Mostrar cronômetro da sessão atual**, **Mostrar horas totais jogadas** e **Quando nenhum jogo estiver em execução**.

## Biblioteca da Steam

Até 12 jogos instalados, com capa, horas e espaço em disco. Os favoritos aparecem primeiro.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **Jogos favoritos**, escolha os jogos na lista. Eles aparecem primeiro, na ordem que você deixar.
- Para abrir jogos por ele, ligue **Permitir abrir jogos**.

<details><summary>Todas as opções (7)</summary>

- **Mostrar capas:** liga ou desliga. Começa ligado.
- **Título:** o nome no alto do widget. Vazio, fica o nome padrão.
- **Jogos favoritos:** monte a lista com os botões do próprio campo. Eles aparecem primeiro, nesta ordem.
- **Mostrar só os jogos favoritos:** liga ou desliga. Começa desligado.
- **Jogos mostrados:** um número, de 1 a 12. Começa em 8.
- **Permitir abrir jogos:** liga ou desliga. Começa desligado.
- **Pedir um segundo toque para abrir:** liga ou desliga. Começa ligado.

</details>

Na placa, valem só: **Título**, **Jogos favoritos** e **Mostrar só os jogos favoritos**.

## Todos os aplicativos

Lista os aplicativos do menu Iniciar, com busca, e abre no PC o que você tocar.

*Onde aparece: Celular e Placa.*

1. Ligue **Permitir abrir aplicativos por este cartão**.
2. Em **Aplicativos mostrados primeiro**, escolha os seus preferidos na lista de programas deste PC.

**Dicas**

- Com **Perguntar antes de abrir** ligado, o primeiro toque escolhe e o segundo abre.

<details><summary>Todas as opções (5)</summary>

- **Título:** o nome no alto do widget. Vazio, fica o nome padrão.
- **Permitir abrir aplicativos por este cartão:** liga ou desliga. Começa desligado.
- **Mostrar a caixa de busca:** liga ou desliga. Começa ligado.
- **Perguntar antes de abrir (toque duas vezes no aplicativo):** liga ou desliga. Começa ligado.
- **Aplicativos mostrados primeiro:** monte a lista com os botões do próprio campo. Escolha na lista de programas deste PC. Na placa, aparecem só os escolhidos aqui.

</details>

Na placa, valem só: **Título**, **Permitir abrir aplicativos por este cartão**, **Perguntar antes de abrir (toque duas vezes no aplicativo)** e **Aplicativos mostrados primeiro**.

## OBS Studio

A cena atual, os tempos de gravação e transmissão e os botões principais do OBS.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Ligar o OBS](contas.md#ligar-o-obs).

1. Ligue o OBS.
2. Para usar os botões, ligue **Permitir controlar o OBS por este cartão**.

**Dicas**

- Entrar e sair do ar pede um segundo toque.

<details><summary>Todas as opções (3)</summary>

- **Conexão com o OBS deste PC:** veja [Ligar o OBS](contas.md#ligar-o-obs).
- **Mostrar os botões de cena:** liga ou desliga. Começa ligado.
- **Permitir controlar o OBS por este cartão:** liga ou desliga. Começa desligado. Entrar e sair do ar pede um segundo toque.

</details>

Na placa, valem só: **Conexão com o OBS deste PC**.

## Console de aplicativo

Teclas que acompanham o aplicativo em primeiro plano no PC, com conjuntos para navegadores e editores de código.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Deixe **Enviar teclas para o computador** ligado.
- Use um programa no PC. As teclas mudam conforme o que está na frente, como um navegador ou um editor.

<details><summary>Todas as opções (2)</summary>

- **Enviar teclas para o computador:** liga ou desliga. Começa ligado.
- **Mostrar as teclas de zoom:** liga ou desliga. Começa ligado.

</details>

## Ditado

Toque e fale: o texto é digitado na janela em uso no PC. No Android, a voz é reconhecida pelo serviço do aparelho. No iPhone, pelo ditado do teclado.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Dar a permissão](contas.md#dar-a-permissão).

1. Dê a permissão de mouse e ditado.
2. Nas opções do widget, ligue **Digitar o texto no computador** e salve.
3. No PC, clique onde o texto deve entrar. No celular, toque e fale.

<details><summary>Todas as opções (5)</summary>

- **Digitar o texto no computador:** liga ou desliga. Começa desligado. Também precisa da permissão de mouse e ditado, em Conexões.
- **Microfone:** escolha entre Do celular e Do PC (ditado do Windows).
- **Pressionar Enter após o texto:** liga ou desliga. Começa desligado.
- **Idioma:** escolha entre O do telefone, Português (Brasil), Português (Portugal), Inglês (Estados Unidos), Inglês (Reino Unido), Espanhol (Espanha), Espanhol (México), Francês, Alemão, Italiano, Japonês, Coreano e outras 1.
- **Reconhecer apenas no telefone (Android 12+, com o idioma offline dele):** liga ou desliga. Começa desligado. Desligado, o serviço de voz do Android pode enviar o áudio à internet.

</details>

Na placa, valem só: **Digitar o texto no computador**.

## Comando

Roda um script autorizado de tempos em tempos e mostra o que ele escreve. Toque para rodar na hora.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Autorizar um script](contas.md#autorizar-um-script).

1. Autorize um script.
2. Em **A cada (segundos)**, escolha de quanto em quanto tempo ele roda.
3. O widget mostra o que o script escreve.

<details><summary>Todas as opções (4)</summary>

- **Título:** o nome no alto do widget. Vazio, fica o nome padrão.
- **Script deste cartão:** cadastre e marque na lista. Só arquivos .ps1, .bat e .cmd escolhidos na janela do Windows podem rodar. Se o arquivo mudar, ele para até você autorizar de novo.
- **Permitir executar por este cartão:** liga ou desliga. Começa desligado.
- **A cada (segundos):** um número, de 5 a 86400. Começa em 30.

</details>

## Baterias de dispositivos

Carga dos fones, mouses e outros aparelhos Bluetooth do PC, da bateria do PC e do celular.

*Onde aparece: Celular, Placa, Barra de tarefas e Área de trabalho.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Ligue fones, mouses e outros aparelhos ao Bluetooth do PC. Os que informam a carga aparecem sozinhos.
- Em **Baixo abaixo de (%)**, escolha quando a carga fica em destaque.

<details><summary>Todas as opções (3)</summary>

- **Título:** o nome no alto do widget. Vazio, fica o nome padrão.
- **Incluir o telefone do painel:** liga ou desliga. Começa ligado.
- **Baixo abaixo de (%):** um número, de 1 a 100. Começa em 20.

</details>

Na placa, valem só: **Título** e **Incluir o telefone do painel**.

Também existe na barra e na área: [Bateria](area-e-barra.md#bateria), com opções próprias.

## No ar

Acende enquanto o microfone ou a câmera está em uso, ou enquanto um valor enviado está ativo.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **Acender por**, escolha entre o microfone, a câmera ou os dois.
- Em **Texto**, escreva o que o aviso diz.

<details><summary>Todas as opções (3)</summary>

- **Acender por:** escolha entre Microfone ou câmera, Só microfone, Só câmera e Só o valor enviado.
- **…ou enquanto este valor enviado estiver ativo (vazio = nenhum):** escreva o texto.
- **Texto:** escreva o texto.

</details>

## Regras

Estado de cada regra cadastrada e botão para pausar as automações por 1 hora.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Criar uma regra](contas.md#criar-uma-regra).

1. Crie uma regra.
2. O widget mostra cada regra e pausa todas por 1 hora.

<details><summary>Todas as opções (1)</summary>

- **Título:** o nome no alto do widget. Vazio, fica o nome padrão.

</details>

## Cuidado com a bateria

Bateria do celular, ou do PC quando não houver leitura, com aviso ao sair da faixa escolhida.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **Carregar abaixo de (%)** e **Tirar do carregador acima de (%)**, escolha a faixa que você quer manter.

<details><summary>Todas as opções (2)</summary>

- **Carregar abaixo de (%):** um número, de 0 a 100. Começa em 20.
- **Tirar do carregador acima de (%):** um número, de 0 a 100. Começa em 80.

</details>
