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

O perfil `TOKIBI_BOOT_ANIMATION=ON` reproduz os 48 quadros de 80 ms produzidos por [build_tokibi_gadgets_esp32_previews.py](../../tools/build_tokibi_gadgets_esp32_previews.py). São 3,84 s em `480×320`. O último quadro permanece no painel até o próximo reset. [Referência e previews RGB565](../../previews-pixel-arts/tokibi-esp32-s3-boot-arts/README.md).

O [exportador](../../tools/export_es3c35p_boot.py) recebe o GIF com Pillow 12.2.0. Gira os pixels no computador, usa RGB565 na ordem do painel, alinha as regiões em múltiplos de quatro pixels e compacta cada quadro com zlib. O firmware embute os 193.325 bytes na flash, descompacta um quadro por vez em PSRAM e usa as faixas existentes em SRAM para o DMA. O pacote se recompôs sem divergência de pixels nas 48 exposições. O exportador registra a evidência em `target/es3c35p-boot-assets/export.json`.

O build ESP-IDF 5.4.5 gerou uma aplicação de 629.136 bytes, com 59% livres na partição. A gravação foi verificada na COM3 e a primeira execução foi medida.

Para regenerar os derivados, rode `python tools/export_es3c35p_boot.py` com Pillow disponível. O pacote `main/tokibi_boot.tkb` já está no projeto para compilar sem instalar o Pillow.

### Compilar e medir o boot

No **ESP-IDF Command Prompt**, use:

```bat
set "TOKIBI_ROOT=H:\.Projetos\tokibi-dock-ai"
cd /d "%TOKIBI_ROOT%"
idf.py -C firmware\tokibi-gadgets-es3c35p -B "%TOKIBI_ROOT%\target\es3c35p-boot-backlight" -DTOKIBI_FULL_FRAME=OFF -DTOKIBI_BOOT_ANIMATION=ON build
```

Após a autorização de gravação, confira a COM3 e use o mesmo comando com `-p COM3 flash monitor` no lugar de `build`. Com o monitor aberto, pressione **RESET** para repetir a cena desde o começo.

- `event=complete` registra quadros concluídos, duração, maior latência de renderização, maior intervalo, prazos perdidos e bytes de pixels enviados.
- Cada linha `frame=` informa o tempo de descompactação e o tempo total até o DMA daquele quadro. As linhas são emitidas depois da animação.
- Os **12,5 quadros/s** são a cadência do GIF. Compare `max_render_us` com o prazo de **80.000 µs** por quadro e observe o painel para verificar fluidez, cores e enquadramento. O teste do quadrado segue disponível no build com `TOKIBI_BOOT_ANIMATION=OFF`.

### Primeira execução na placa

Em 01/12/2026 foram registrados os 48 quadros por serial. O ciclo levou 3,840 s depois da primeira apresentação, incluindo a permanência programada do último quadro. Latência média até a conclusão do DMA de 12,018 ms e máxima de 29,764 ms. Nenhum quadro ultrapassou o prazo de sua exposição e o LCD recebeu 4.789.248 bytes de pixels.

O maior intervalo entre conclusões do DMA foi 108,585 ms na transição do primeiro para o segundo quadro. Os demais ficaram entre 56,598 e 87,335 ms. Esses intervalos refletem o tempo de preparar e enviar cada transição. Evidência local em `target/es3c35p-boot/serial-boot-20261201T171748Z.log`.

O usuário confirmou o boot no painel e observou um flash preto no início. A revisão assume o GPIO 41 em nível baixo antes de configurar o LCD e mantém o PWM em zero até o DMA concluir o primeiro quadro. Os eventos seriais `backlight_off`, `lcd_ready` e `backlight_on` indicam a ordem em microssegundos desde a partida. A serial informa o momento em que o firmware assume o pino. Build da revisão concluído com ESP-IDF 5.4.5 (629.584 bytes e 59% livres na partição). A observação no painel, ao pressionar RESET e ao ligar pelo USB, determina se o flash desapareceu.

Revisão gravada e verificada na COM3. A serial registrou luz apagada em 48,027 ms, LCD pronto em 338,011 ms, primeiro DMA concluído em 368,319 ms e luz acesa em 368,446 ms. Os 48 quadros completaram o ciclo de 3,840 s sem perder prazos. Evidência em `target/es3c35p-boot-backlight/serial-backlight-20261201T175304Z.log`. O usuário aprovou o boot na placa em 01/12/2026 e aceitou o flash inicial como observação.

## Perfil Hub após o boot

`TOKIBI_HUB=ON` mantém a animação e a sequência de luz de fundo do boot e abre a interface de toque ao final. Veja a [composição](../../previews-pixel-arts/tokibi-esp32-s3-hub-arts/README.md) e o [mapa de módulos, contrato e roteiro de validação](../../docs/arquitetura/tokibi-gadgets-es3c35p-hub.md).

No **ESP-IDF Command Prompt**:

```bat
cd /d H:\.Projetos\tokibi-dock-ai
idf.py -C firmware\tokibi-gadgets-es3c35p -B H:\.Projetos\tokibi-dock-ai\target\es3c35p-hub -DTOKIBI_HUB=ON -DTOKIBI_BOOT_ANIMATION=ON -DTOKIBI_FULL_FRAME=OFF build
```

Após autorização específica para a gravação, use o mesmo comando com `-p COM3 flash monitor` no lugar de `build`. O Hub foi gravado e verificado na COM3 em 01/12/2026. O monitor serial precisa liberar a porta antes do envio pelo Dock. Para regenerar o cenário e o idle embutidos, rode `python tools/export_es3c35p_hub_art.py` com Pillow e o pack de sprites disponível.
