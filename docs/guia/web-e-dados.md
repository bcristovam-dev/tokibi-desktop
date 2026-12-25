<!-- Gerado por tools/gerar-guia-widgets.mjs. Para mudar um texto, edite apps/windows/frontend/src/state/widget-manual.ts e gere de novo. -->

# Web e dados

[← Voltar ao guia](README.md)

Estes widgets vão no celular e, quando indicado, na placa. As opções ficam em **Painel › Páginas**: clique no bloco e abra a aba **Bloco**. Depois de mudar, clique em **Salvar**.

- [HTML personalizado](#html-personalizado)
- [Home Assistant](#home-assistant)
- [Valor enviado](#valor-enviado)
- [Notificações](#notificações)
- [Feeds de notícias](#feeds-de-notícias)
- [Hacker News](#hacker-news)
- [Taxas de câmbio](#taxas-de-câmbio)
- [Preços de cripto](#preços-de-cripto)
- [Imagem](#imagem)
- [Câmera](#câmera)

## HTML personalizado

Seu próprio HTML, CSS e JavaScript, em um quadro isolado e sem rede, com dados do PC, da mídia e do clima.

*Onde aparece: Celular.*

1. Este widget é para quem sabe HTML.
2. Escreva o código no campo. Ele roda isolado, sem acesso à internet.

<details><summary>Todas as opções (3)</summary>

- **HTML, com \<style\> e \<script\>:** escreva o texto. Até 8.000 caracteres. Use tokibi.on('state', fn), 'media' ou 'weather' para receber os dados.
- **Sem fundo do cartão:** liga ou desliga. Começa desligado.
- **Permitir que o código acione atalhos e troque de página:** liga ou desliga. Começa desligado.

</details>

## Home Assistant

Mostra luzes, interruptores, sensores, fechaduras e cenas do Home Assistant. Pode ligar, desligar e ajustar cada item.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Ligar o Home Assistant](contas.md#ligar-o-home-assistant).

1. Ligue o Home Assistant.
2. Para ligar e desligar coisas pelo widget, ligue **Permitir comandar pelas telas**.

**Dicas**

- Fechaduras e portões pedem um segundo toque.

<details><summary>Todas as opções (4)</summary>

- **Título (vazio = padrão):** o nome no alto do widget. Vazio, fica o nome padrão.
- **Conexão com o Home Assistant:** veja [Ligar o Home Assistant](contas.md#ligar-o-home-assistant).
- **Entidades:** veja [Ligar o Home Assistant](contas.md#ligar-o-home-assistant).
- **Permitir comandar pelas telas:** liga ou desliga. Começa desligado. Fechaduras e portões pedem um segundo toque e não aparecem como teclas na placa.

</details>

## Valor enviado

Mostra um valor enviado por outro programa ou script deste PC.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Enviar dados de outro programa](contas.md#enviar-dados-de-outro-programa).

1. Envie um valor de outro programa.
2. Em **Chave**, escreva o nome que você usou no envio. Vazia, ela mostra o envio mais recente.
3. Em **Estilo**, escolha como o valor aparece.

<details><summary>Todas as opções (6)</summary>

- **Chave:** escreva o texto. O nome usado no envio. Vazia, mostra o envio mais recente.
- **Título (vazio = a partir dos dados):** o nome no alto do widget. Vazio, fica o nome padrão.
- **Estilo:** escolha entre Automático, Cartão numérico, Medidor circular e Texto simples.
- **Unidade:** escreva o texto.
- **Mínimo do medidor:** um número. Começa em 0.
- **Máximo do medidor:** um número. Começa em 100.

</details>

Na placa, valem só: **Chave**, **Título (vazio = a partir dos dados)** e **Unidade**.

## Notificações

Os avisos das suas regras e de outros programas, com a hora e o nível.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Criar uma regra](contas.md#criar-uma-regra).

1. Os avisos chegam de uma regra do Tokibi ou de outro programa. A regra é o jeito mais fácil.
2. Em **Quais avisos**, escolha entre todos, só atenção e erro ou só erro.

<details><summary>Todas as opções (2)</summary>

- **Quais avisos:** escolha entre Todos, Só atenção e erro e Só erro.
- **Só os que têm este texto:** escreva o texto. Deixe em branco para mostrar todos.

</details>

## Feeds de notícias

As manchetes dos sites que você escolher, por RSS.

*Onde aparece: Celular e Placa.*

1. Em **Sites**, escreva o endereço de um site, como tecnoblog.net, e clique em **Procurar**.
2. Clique no resultado para pôr na lista. Repita para cada site. Também dá para escolher em **+ Usar um pronto…**.
3. Para ler no PC ao tocar, ligue **Abrir artigos no navegador do PC ao tocar**.

**Dicas**

- Se a busca não achar nada, procure no rodapé do site um endereço com o nome RSS e use **+ Escrever um endereço**.

<details><summary>Todas as opções (6)</summary>

- **Título:** o nome no alto do widget. Vazio, fica o nome padrão.
- **Sites:** monte a lista com os botões do próprio campo. Escreva o endereço do site e clique em Procurar. O Tokibi acha as notícias dele.
- **Mostrar o nome do feed:** liga ou desliga. Começa ligado.
- **Mostrar há quanto tempo cada manchete foi publicada:** liga ou desliga. Começa ligado.
- **Linhas por manchete:** escolha entre 1 linha por item, 2 linhas por item e 3 linhas por item.
- **Abrir artigos no navegador do PC ao tocar:** liga ou desliga. Começa desligado.

</details>

Na placa, valem só: **Título**, **Sites** e **Mostrar há quanto tempo cada manchete foi publicada**.

## Hacker News

As notícias da primeira página do Hacker News, atualizadas a cada 15 minutos.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **Ordem das notícias**, escolha entre as mais votadas e as mais novas.
- Para ler no PC ao tocar, ligue **Abrir artigos no navegador do PC ao tocar**.

<details><summary>Todas as opções (4)</summary>

- **Título:** o nome no alto do widget. Vazio, fica o nome padrão.
- **Ordem das notícias:** escolha entre Mais votadas primeiro e Mais novas primeiro.
- **Mostrar há quanto tempo cada manchete foi publicada:** liga ou desliga. Começa ligado.
- **Abrir artigos no navegador do PC ao tocar:** liga ou desliga. Começa desligado.

</details>

Na placa, valem só: **Título**, **Ordem das notícias** e **Mostrar há quanto tempo cada manchete foi publicada**.

## Taxas de câmbio

Quanto custa cada moeda na sua, com a variação do dia e a tendência de 30 dias. Referência do Banco Central Europeu.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **Ver preços em**, escolha a sua moeda.
- Em **Moedas**, marque as que você quer acompanhar.

<details><summary>Todas as opções (2)</summary>

- **Ver preços em:** escolha entre Real, Dólar americano, Euro, Libra, Iene, Yuan, Dólar canadense, Dólar australiano, Franco suíço, Peso mexicano, Rupia indiana, Won sul-coreano e outras 9.
- **Moedas:** marque entre Real, Dólar americano, Euro, Libra, Iene, Yuan, Dólar canadense, Dólar australiano, Franco suíço, Peso mexicano, Rupia indiana, Won sul-coreano e outras 9.

</details>

## Preços de cripto

Preços com a variação de 24 horas e a tendência de 7 dias.

*Onde aparece: Celular e Placa.*

Já funciona ao ser colocado. Se quiser mudar algo:

- Em **Moedas**, marque as que você quer acompanhar.
- Em **Moeda**, escolha em que dinheiro o preço aparece.

<details><summary>Todas as opções (2)</summary>

- **Moedas:** marque entre Bitcoin, Ethereum, Solana, Tether, USD Coin, BNB, XRP, Cardano, Dogecoin, TRON, Avalanche, Chainlink e outras 6.
- **Moeda:** escolha entre Dólar (USD), Real (BRL) e Euro (EUR).

</details>

## Imagem

Uma imagem da internet, por endereço https, recarregada no intervalo escolhido.

*Onde aparece: Celular e Placa.*

1. Em **Endereço da imagem**, cole um endereço que começa com `https://` e abre direto a imagem.
2. **Recarregar a cada** serve para imagens que mudam, como a de uma previsão.

**Dicas**

- No navegador, clique na imagem com o botão direito e copie o endereço dela.

<details><summary>Todas as opções (4)</summary>

- **Endereço da imagem (https://…):** escreva o texto. Precisa ser público e apontar direto para a imagem, até 8 MB. Câmeras da rede local não entram aqui.
- **Recarregar a cada (minutos, 0 = nunca):** um número, de 0 a 1440. Começa em 0.
- **Ajustar:** escolha entre Preencher o cartão e Mostrar a imagem inteira.
- **Legenda:** escreva o texto.

</details>

Na placa, valem só: **Endereço da imagem (https://…)**, **Recarregar a cada (minutos, 0 = nunca)** e **Legenda**.

## Câmera

Mostra a imagem de uma câmera da rede local, renovada no intervalo escolhido.

*Onde aparece: Celular e Placa.*

**Antes de começar:** [Cadastrar uma câmera](contas.md#cadastrar-uma-câmera).

1. Cadastre a câmera.
2. **Segundos entre as imagens** define de quanto em quanto tempo ela muda.

<details><summary>Todas as opções (4)</summary>

- **Câmera:** veja [Cadastrar uma câmera](contas.md#cadastrar-uma-câmera).
- **Segundos entre as imagens:** um número, de 2 a 300. Começa em 5.
- **Ajuste:** escolha entre Preencher (cortar sobras) e Ajustar inteiro (sem corte).
- **Legenda (vazio = nenhuma):** escreva o texto.

</details>

Na placa, valem só: **Câmera**, **Segundos entre as imagens** e **Legenda (vazio = nenhuma)**.
