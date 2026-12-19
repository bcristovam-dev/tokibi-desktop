# Tokibi Gadgets 3,5″ · ES3C35P

Bancada em paisagem `480×320` RGB565 com animação contínua e um botão para conferir o toque. Os dois perfis usam a mesma cena, rotação, leitura de touch e período de atualização. A meta de 45–60 FPS depende da medição na placa.

## Hardware e dependências

- ST77922 em QSPI a 80 MHz. `CS=10`, `CLK=12`, `D0=11`, `D1=13`, `D2=14`, `D3=9`, backlight no GPIO 41 e reset pelo EN. Este comparativo não usa o sinal TE no GPIO 42.
- Touch ST77922 em I²C a 400 kHz no endereço `0x55`, com `SDA=38`, `SCL=39`, `RST=48` e `INT=47`. A tarefa de touch no núcleo 0 mantém só a última amostra, sem bloquear a renderização no núcleo 1. Áudio e telemetria ainda não são inicializados.
- ESP32-S3 com 16 MB de flash e 8 MB de PSRAM octal. Usa ESP-IDF 5.4.x a partir de 5.4.2, LVGL 8.4.0 e `esp_lcd_st77922` 1.0.3.
- O CMake copia o componente `esp_bsp` do [pacote oficial da placa](https://www.lcdwiki.com/3.5inch_ESP32-S3_Display#Data_pack_download) para a pasta de build. Se o pacote estiver em outro local, indique o componente do exemplo ESP-IDF com `-DTOKIBI_VENDOR_BSP=...`.

## Compilar

No **ESP-IDF Command Prompt**, a partir da raiz do repositório:

```bat
set "TOKIBI_ROOT=H:\.Projetos\tokibi-dock-ai"
cd /d "%TOKIBI_ROOT%"
idf.py -C firmware\tokibi-gadgets-es3c35p -B "%TOKIBI_ROOT%\target\es3c35p-full" -DTOKIBI_FULL_FRAME=ON build
idf.py -C firmware\tokibi-gadgets-es3c35p -B "%TOKIBI_ROOT%\target\es3c35p-partial" -DTOKIBI_FULL_FRAME=OFF build
```

Os dois perfis foram compilados com ESP-IDF 5.4.5. Cada aplicação tem 460.816 bytes e ocupa 30% da partição de 1.500 KiB. Os dois perfis foram medidos na ES3C35P. O perfil `partial` ficou gravado. O usuário confirmou a fluidez da animação e a resposta do botão de toque.

| Perfil | Desenho LVGL | Envio ao LCD |
| --- | --- | --- |
| `full` | Um framebuffer de 300 KiB em PSRAM. Redesenha o quadro inteiro. | Gira na CPU e envia o quadro em faixas. |
| `partial` | Dois buffers de 15 KiB em SRAM. Redesenha as regiões alteradas, alinhadas em múltiplos de quatro pixels. | Gira só as regiões que serão enviadas. O LVGL pode desenhar no outro buffer enquanto o LCD recebe pixels. |

Ambos usam duas faixas de DMA de 15 KiB em SRAM. O semáforo impede reutilizar a faixa em voo. Uma falha de envio ou espera superior a 100 ms interrompe a execução com erro, mantendo a regra de posse do buffer.

## Perfil do deck (o que roda na placa do Tokibi Desktop)

Os perfis acima são só de medição. O firmware do deck (cartões do Painel, pet, boot da Succubus) liga `TOKIBI_DECK`, `TOKIBI_HUB`, `TOKIBI_BOOT_ANIMATION` e `TOKIBI_BOOT_SUCCUBUS`; compilado sem eles, a placa grava a tela de demonstração. A raiz é o repositório `tokibi-desktop`:

```bat
set "TOKIBI_ROOT=H:\.Projetos\tokibi-desktop"
cd /d "%TOKIBI_ROOT%"
idf.py -C firmware\tokibi-gadgets-es3c35p -B "%TOKIBI_ROOT%\target\es3c35p-deck-succubus" -DTOKIBI_FULL_FRAME=OFF -DTOKIBI_DECK=ON -DTOKIBI_HUB=ON -DTOKIBI_BOOT_ANIMATION=ON -DTOKIBI_BOOT_SUCCUBUS=ON -p COM3 flash monitor
```

## Medir no hardware

Confira a porta no Gerenciador de Dispositivos e guarde o backup da flash original antes de gravar. Após aprovação da gravação, use o comando do perfil no mesmo terminal. O exemplo usa a COM3. Para fechar o monitor, pressione **Ctrl+]**.

```bat
idf.py -C firmware\tokibi-gadgets-es3c35p -B "%TOKIBI_ROOT%\target\es3c35p-full" -DTOKIBI_FULL_FRAME=ON -p COM3 flash monitor
idf.py -C firmware\tokibi-gadgets-es3c35p -B "%TOKIBI_ROOT%\target\es3c35p-partial" -DTOKIBI_FULL_FRAME=OFF -p COM3 flash monitor
```

1. Em cada perfil, confira paisagem, cores e o botão **Testar toque**. Reinicie antes de medir.
2. Ignore os primeiros cinco segundos. Registre 60 segundos da animação sem tocar na tela, com o mesmo cabo e alimentação. Confira `mode=full` e `mode=partial` na serial.
3. Calcule o FPS médio por `1000 × soma(frames) / soma(window_ms)`. Compare `max_gap_us` e `gaps_over_22ms` para identificar pausas. Compare também `bytes` e `rotate_us` para verificar quanto trabalho foi evitado. `transfer_us` soma o tempo entre submissão e callback do LCD. Cada linha resume uma janela medida por relógio monotônico.
4. Filme o movimento, de preferência a 120 ou 240 FPS, para procurar cortes, rastro e travamentos. O DMA conta quadros entregues ao controlador. A filmagem verifica o que o painel exibiu.

O demo original fotografado mostrou 18 FPS no indicador do LVGL. A comparação de desempenho usa os dois perfis Tokibi acima, que compartilham a carga e o método de contagem.

### Resultados na ES3C35P

Medição em 01/12/2026 pela COM3. Cada perfil tem 60 janelas válidas depois de descartar cinco iniciais.

| Medida | Quadro inteiro | Atualização parcial |
| --- | ---: | ---: |
| Quadros concluídos | 2.039 | 3.752 |
| Duração | 61,444 s | 60,088 s |
| FPS médio | 33,185 | 62,442 |
| FPS mínimo e máximo por janela | 32,10–34,08 | 61,88–63,00 |
| Bytes por quadro | 307.200 | 13.254,9 |
| Rotação na CPU por quadro | 8,495 ms | 0,121 ms |
| Tempo de envio acumulado por quadro | 9,816 ms | 0,518 ms |
| Maior intervalo entre quadros | 35,130 ms | 19,207 ms |
| Intervalos acima de 22,222 ms | 2.039 | 0 |

A taxa medida subiu cerca de 88,2% e o volume enviado caiu 95,7%. Rotação e envio podem se sobrepor. O contador mede a entrega ao controlador do LCD. Na observação do usuário, o quadrado se moveu de um lado para o outro sem cortes de imagem nem travamentos, e o botão mudou de **Testar toque** para **Toque confirmado**.

Evidência serial local em `target/es3c35p-full/serial-full-20261201T165210Z.log` e `target/es3c35p-partial/serial-partial-20261201T165533Z.log`.

## Boot animado do Tokibi

O perfil `TOKIBI_BOOT_ANIMATION=ON` usa por padrão o boot original do Tokibi de 48 quadros, em `main/tokibi_boot.tkb`. Cada quadro dura 80 ms, totalizando 3,84 s. O último quadro permanece no painel até a próxima tela ou o próximo reset, conforme o perfil.

Para usar o boot da Succubus de 80 quadros (6,4 s), mantenha o pacote local em `main/tokibi_boot_succubus.tkb` e configure o build com `-DTOKIBI_BOOT_SUCCUBUS=ON`. A configuração exige o arquivo local e `TOKIBI_BOOT_ANIMATION=ON`. O pacote da Succubus fica fora do Git. [Fontes e histórico das duas variantes](../../tools/README.md)

O [exportador do boot original](../../tools/export_es3c35p_boot.py) converte o GIF de origem para RGB565 e grava em `main/tokibi_boot.tkb`. O firmware descompacta um quadro por vez em PSRAM e usa as faixas existentes em SRAM para o DMA.

O pacote original de 193.325 bytes se recompôs sem divergência de pixels nas 48 exposições. O build ESP-IDF 5.4.5 dessa versão gerou uma aplicação de 629.136 bytes, com 59% livres na partição. A gravação foi verificada na COM3 e a primeira execução foi medida.

### Compilar e medir o boot

No **ESP-IDF Command Prompt**, a partir da raiz do Tokibi Desktop, execute o build:

```bat
set "TOKIBI_ROOT=%CD%"
idf.py -C firmware\tokibi-gadgets-es3c35p -B "%TOKIBI_ROOT%\target\es3c35p-boot-backlight" -DTOKIBI_FULL_FRAME=OFF -DTOKIBI_BOOT_ANIMATION=ON -DTOKIBI_BOOT_SUCCUBUS=OFF build
```

Para compilar o Deck com o boot local da Succubus, use um diretório de build próprio:

```bat
idf.py -C firmware\tokibi-gadgets-es3c35p -B "%TOKIBI_ROOT%\target\es3c35p-deck-succubus" -DTOKIBI_HUB=ON -DTOKIBI_DECK=ON -DTOKIBI_BOOT_ANIMATION=ON -DTOKIBI_BOOT_SUCCUBUS=ON build
```

Se reutilizar um diretório de build, passe `-DTOKIBI_BOOT_SUCCUBUS=OFF` para voltar ao original. O CMake guarda o valor da opção no cache daquele diretório.

Após a autorização de gravação, confira a COM3 e use o mesmo comando com `-p COM3 flash monitor` no lugar de `build`. Com o monitor aberto, pressione **RESET** para repetir a cena desde o começo.

- `event=complete` registra quadros concluídos, duração, maior latência de renderização, maior intervalo, prazos perdidos e bytes de pixels enviados.
- Cada linha `frame=` informa o tempo de descompactação e o tempo total até o DMA daquele quadro. As linhas são emitidas depois da animação.
- Os **12,5 quadros/s** são a cadência do pacote. Compare `max_render_us` com o prazo de **80.000 µs** por quadro e observe o painel para verificar fluidez, cores e enquadramento. O teste do quadrado segue disponível no build com `TOKIBI_BOOT_ANIMATION=OFF`.

### Primeira execução do boot original na placa

Em 01/12/2026 foram registrados os 48 quadros por serial. O ciclo levou 3,840 s depois da primeira apresentação, incluindo a permanência programada do último quadro. Latência média até a conclusão do DMA de 12,018 ms e máxima de 29,764 ms. Nenhum quadro ultrapassou o prazo de sua exposição e o LCD recebeu 4.789.248 bytes de pixels.

O maior intervalo entre conclusões do DMA foi 108,585 ms na transição do primeiro para o segundo quadro. Os demais ficaram entre 56,598 e 87,335 ms. Esses intervalos refletem o tempo de preparar e enviar cada transição. Evidência local em `target/es3c35p-boot/serial-boot-20261201T171748Z.log`.

O usuário confirmou o boot no painel e observou um flash preto no início. A revisão assume o GPIO 41 em nível baixo antes de configurar o LCD e mantém o PWM em zero até o DMA concluir o primeiro quadro. Os eventos seriais `backlight_off`, `lcd_ready` e `backlight_on` indicam a ordem em microssegundos desde a partida. A serial informa o momento em que o firmware assume o pino. Build da revisão concluído com ESP-IDF 5.4.5 (629.584 bytes e 59% livres na partição). A observação no painel, ao pressionar RESET e ao ligar pelo USB, determina se o flash desapareceu.

Revisão gravada e verificada na COM3. A serial registrou luz apagada em 48,027 ms, LCD pronto em 338,011 ms, primeiro DMA concluído em 368,319 ms e luz acesa em 368,446 ms. Os 48 quadros completaram o ciclo de 3,840 s sem perder prazos. Evidência em `target/es3c35p-boot-backlight/serial-backlight-20261201T175304Z.log`. O usuário aprovou o boot na placa em 01/12/2026 e aceitou o flash inicial como observação.

## Perfil Hub após o boot

`TOKIBI_HUB=ON` mantém a animação e a sequência de luz de fundo do boot e abre a interface de toque ao final. O inventário lista os arquivos de composição e os insumos necessários para regenerar o perfil. O mapa histórico do Hub está em `docs/arquitetura/tokibi-gadgets-es3c35p-hub.md` no checkout irmão `tokibi-dock-ai`. [Ferramentas de arte](../../tools/README.md)

No **ESP-IDF Command Prompt**, a partir da raiz do Tokibi Desktop, execute o build:

```bat
set "TOKIBI_ROOT=%CD%"
idf.py -C firmware\tokibi-gadgets-es3c35p -B "%TOKIBI_ROOT%\target\es3c35p-hub" -DTOKIBI_HUB=ON -DTOKIBI_BOOT_ANIMATION=ON -DTOKIBI_BOOT_SUCCUBUS=OFF -DTOKIBI_FULL_FRAME=OFF build
```

Após autorização específica para a gravação, use o mesmo comando com `-p COM3 flash monitor` no lugar de `build`. O Hub foi gravado e verificado na COM3 em 01/12/2026. O monitor serial precisa liberar a porta antes do envio pelo Dock. Para regenerar o cenário e o idle embutidos, rode `python tools/export_es3c35p_hub_art.py` com Pillow e o pack de sprites disponível.

## Pet (Succubus) na placa — Etapa 2A

A página **Pet** do Deck tem o mesmo visual da aba *ESP32 Deck* do app: moldura dourada com ornamentos, topo TOKIBI com a fase e o progresso, corações, Alegria, Energia, moedas, chip dos agentes, cenário animado (estrelas, reflexos, névoa, braseiro) e a barra de botões **Enseada | Comer | Brincar | Dormir | Ações | Evolução**. O PC calcula tudo (tokens, nível, humor) e envia pelo USB; a placa só desenha. Sem o PC, a página roda com um estado de demonstração.

- **Comer**: painel com as 6 comidas (custo em moedas); a comida voa até a boca da Succubus.
- **Ações**: *Automático* (ela patrulha o cais sozinha: anda, corre, pula, voa, chuta, deita…) ou uma de 8 ações simples — Chicote, Correr, Pular, Sentada, Inclinada, Provocar, Agachada, Deitar (Sentada, Inclinada e Agachada são as Cenas D, E e F da folha, só a partir da Humana Diaba). A ação repete até voltar ao *Automático*. O botão **Roupa** alterna *Coberta* / *Sem sutiã* nas formas diabas (na placa volta a *Coberta* ao reiniciar). Comer, Dormir e Brincar cancelam a ação manual. As 36 linhas (33 do catálogo + Cenas D–F) continuam no pacote; o painel só mostra as 8 mais úteis.
- **Evolução**: caminho Ovo → Humana → Humana Diaba → Morena → Diaba Roxa → Diaba Vermelha.
- **Enseada** volta à página do Lago; o dock Lago | Pet | Do PC some enquanto a página Pet está aberta.

**Como é desenhado.** O motor (`main/pet_core.*`) pinta o quadro inteiro 480x320 a cada 50 ms e devolve uma lista de textos; o LVGL (`pet_screen.cpp`) mostra o quadro num canvas e põe os textos por cima. Os toques voltam ao motor, que decide o que foi tocado. O log `event=render avg_ms=` mostra o custo médio do quadro.

**Partições.** O firmware usa `partitions.csv` (app de 3 MB + partição `pet` de 8 MB no deslocamento `0x310000`). Como a tabela mudou, apague a pasta de build antes de compilar (ou rode `idf.py fullclean`) e grave tudo de novo com `flash`.

**Packs da Succubus e do Bloodmoon.** O conversor da Succubus gera `pet_pack/succubus.tkpet` a partir das folhas locais em `apps/windows/frontend/public/pets/succubus/`. O arquivo conferido em 15/12/2026 tem 4.890.324 bytes, 9 formas e 36 linhas. As folhas e os dois packs da partição `pet` ficam fora do Git. [Fontes e saídas](../../tools/README.md)

```bat
python tools\export_succubus_board.py
powershell -File tools\flash_pet_pack.ps1 -Port COM3
```

O segundo comando grava a Succubus na partição `pet` e inclui `pet_pack/bloodmoon.tkfx` quando o arquivo existe. O firmware carrega esse pacote opcional para desenhar os efeitos do Bloodmoon. Regenere o pacote da Succubus quando o formato mudar. A página Pet mostra um aviso se receber um pacote incompatível.

**Ícones e comidas (arte própria, vão no Git).** `main/deck_assets/pet_ui.bin` (ícones 32x32 e as 6 comidas com 5 mordidas) é gerado por `python tools\export_pet_ui_board.py` e embutido no firmware.

**Cenários.** Os três fundos (luar, entardecer, alvorada) são arte própria e vão no app (`main/deck_assets/pet_lago_*.rgb565`). Para regenerar: `python tools\export_pet_scenes_board.py`. Dormindo, a placa usa o luar escurecido.

**Protocolo USB (TKB1).** Pacote `0x07` (PC → placa), JSON: `{"t":tokens,"h":0-4,"j":0-100,"e":0-100,"c":moedas,"a":0-3,"s":0-2,"z":0|1}` (`a`: 0 calmo, 1 trabalhando, 2 esperando você, 3 erro; `s`: cena; `z`: dormindo). Pacote `0x11` (placa → PC), JSON: `{"cmd":"feed|play|sleep|wake|pet"}`; em `feed` vai também `"arg"` com o índice da comida (0 a 5). O PC decide o resultado e devolve o estado novo.

**Teste no PC (sem placa).** O motor do pet (`main/pet_core.*`) não depende de ESP-IDF nem de LVGL:

```bash
g++ -std=c++17 -O2 -Imain tools/pet_host_test.cpp main/pet_core.cpp -o pet_host_test
pet_host_test pet_pack/succubus.tkpet main/deck_assets/pet_ui.bin fundo.rgb565 saida
```

**XP da Succubus (app e placa, mesmas regras).** O XP total é `50.000 × 1,18^(nível−1)` (nível 1 = 50 mil; 10 ≈ 222 mil; 20 ≈ 1,2 mi; 30 ≈ 6 mi; 40 ≈ 32 mi). Os Diabretes dos agentes seguem com a curva antiga (1,25). Fontes de XP, todas somando no mesmo número (o campo `tokens` do estado):
- **Tokens** (com o PC): 1 XP por token, como antes; também rendem moedas (1 a cada 10 mil) e corações (1 a cada 20 mil).
- **Companhia** (sozinha): 20 XP por minuto acordada (o ovo também, e só com coração > 0); +1 moeda a cada 15 min; −1 coração a cada 12 h acordada (fome, só na placa sozinha).
- **Cuidados**: comer (300 + 150 por coração da comida), carinho (10), acordar descansada (800) e o **mini-jogo caça-chamas** (Brincar: 12 s, até 3 chamas por vez que somem em ~2 s; chama dourada vale 3; combo x2/x3 a cada 4 acertos; 300 + 60 por ponto; 1 moeda a cada 4 pontos; custa 12 de energia). Esses ganhos saem de uma *reserva* de até 6000 XP que enche 7 por minuto (≈ 10 mil por dia), para não dar para "fazer fazenda" de XP.
- **Sequência diária**: no primeiro uso de cada dia, 1000 XP × dias seguidos (máx. 7) e moedas (máx. 5). No app o dia vem do relógio do PC (`localStorage`); no motor da placa é `Pet::set_today(dia)` (dias desde 1970), que o código do aparelho chama quando tiver hora (PC ou Wi-Fi). Sem hora, a sequência fica desligada.
Simulação do motor (jogador dedicado, 16 h acordada por dia): ≈ 29–37 mil XP por dia → forma Pálida (nível 10) no 7º dia; só ligada, sem cuidar, o ovo choca em ~1,5 dia e a fome zera os corações em ~3 dias. O motor não grava nada: o estado (`State`, com `last_day` e `streak`) é uma estrutura simples para o código do aparelho salvar na flash (o ESP32-C3 reaproveita este mesmo `pet_core`).

Fica para a Etapa 2B: evoluções com os efeitos do Bloodmoon, ovo animado e tokens reais por agente.

## Persistência (não perde mais tudo ao reiniciar)

A placa grava o estado da Succubus na NVS (partição `nvs`, namespace `tokibi`, chave `pet`, bloco de 35 bytes): XP, corações, alegria, energia, moedas, sono, roupa (coberta/sem sutiã), sequência diária e os contadores de companhia/fome/reserva de cuidados. A gravação acontece no máximo a cada 30 s e só se algo visível mudou (poupa a flash); numa queda de energia perde-se no máximo esse trecho. Ao ligar, `restore_saved()` em `pet_screen.cpp` devolve o estado antes do primeiro quadro; com o PC conectado, o estado do PC passa a valer (e a placa guarda o espelho). Bloco de outra versão ou estragado é ignorado (começa do zero). No app do PC o mesmo estado fica no `localStorage` (`tokibi.deck.pet`), gravado a cada 5 s e ao fechar. A sequência diária da placa sozinha ainda precisa de uma fonte de data (`Pet::set_today`).

## Perfil da Succubus

Tocar no nome (topo, "TOKIBI · forma · nível") abre o perfil, com duas abas. **Perfil**: retrato da forma atual (humana, diaba para Pálida e Morena, roxa, vermelha; o ovo mostra o coração), nível, barra e total de XP, corações, moedas, tempo juntos, sequência, recorde no Brincar, refeições e uma historinha curta por forma. **Marcos**: 10 conquistas (Despertar, Primeira refeição, Hora de brincar, 20 pontos no Brincar, 1 e 10 horas juntos, sequência de 3 dias, níveis 10, 20 e 40), calculadas dos números gravados. Os números do perfil (`Pet::Stats`) são gravados com o resto do estado (bloco `TKS` versão 2, 48 bytes; o bloco da versão 1 é ignorado uma vez). Com o PC conectado a placa só conta o que acontece nela.

Os retratos são arte comprada e **não vão ao Git**. Copie os do pack para `assets/portraits/` (os `Succubus Portrait 64x64..67.png`) e rode `python tools/gen_portraits.py`: ele gera `apps/windows/frontend/public/pets/portraits/*.png` (app) e `main/pet_portraits.inc` (placa). Sem o `.inc` a placa compila e mostra só a moldura vazia.

## Imp, o mascote

Um Imp (Hell Asset Pack) voa perto da Succubus, em app e placa. Ele paira ao lado dela (do lado do centro da tela), segue quando ela anda, fica baixo e escurecido quando ela dorme e tem balão próprio (escuro, com borda dourada). O que faz:
- **Avisa dos agentes**: com um agente esperando ou com erro ele abre as asas e mostra um balão fixo ("Tem agente chamando!" / "Agente com erro!"); tocar nele ou no balão abre os agentes (Enseada). O aviso saiu do balão dela.
- **Ajuda no Brincar**: voa até cada chama nova (como se a acendesse), comemora cada acerto, grita "Dourada!" na dourada e comenta a pontuação no fim.
- **Reage ao toque**: tocar nele faz ele zombar e falar (5 toques seguidos rendem uma bronca).
- **Provoca e conversa**: uma fala a cada 20 a 50 s, sem pisar nas dela, conforme o momento (dormindo, com fome, agentes trabalhando, ovo ou conversa à toa).

A arte é comprada e **não vai ao Git**: copie `Imp.png` do pack (`GandalfHardcore The Damned Enemies and NPCs`) para `assets/imp/` e rode `python tools/gen_imp.py`; ele gera `apps/windows/frontend/public/pets/imp.png` (app) e `main/pet_imp.inc` (placa). Sem o `.inc` a placa compila e o Imp simplesmente não aparece.
