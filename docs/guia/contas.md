<!-- Gerado por tools/gerar-guia-widgets.mjs. Para mudar um texto, edite apps/windows/frontend/src/state/widget-manual.ts e gere de novo. -->

# Contas, aparelhos e permissões

[← Voltar ao guia](README.md)

Cada conta é ligada uma vez e vale para todos os widgets. Quase todas também ficam em **Painel › Configurar › Conexões**.

- [Escolher a cidade](#escolher-a-cidade)
- [Ligar a sua agenda](#ligar-a-sua-agenda)
- [Ligar o seu GitHub](#ligar-o-seu-github)
- [Ligar o Claude Code](#ligar-o-claude-code)
- [Ligar os seus serviços de IA](#ligar-os-seus-serviços-de-ia)
- [Acompanhar as sessões ao vivo](#acompanhar-as-sessões-ao-vivo)
- [Ligar o OBS](#ligar-o-obs)
- [Ligar o Discord](#ligar-o-discord)
- [Ligar o Spotify](#ligar-o-spotify)
- [Ligar o Plex](#ligar-o-plex)
- [Ligar a Steam](#ligar-a-steam)
- [Ligar o Home Assistant](#ligar-o-home-assistant)
- [Cadastrar uma câmera](#cadastrar-uma-câmera)
- [Criar um atalho](#criar-um-atalho)
- [Dar a permissão](#dar-a-permissão)
- [Autorizar um script](#autorizar-um-script)
- [Enviar dados de outro programa](#enviar-dados-de-outro-programa)
- [Criar uma regra](#criar-uma-regra)
- [Conectar o celular](#conectar-o-celular)

## Escolher a cidade

1. Escreva em **Nome da cidade** e clique em **Buscar**.
2. Clique na sua cidade, na lista que aparece.
3. Se preferir, clique em **Localizar**, e o Tokibi acha a cidade pela internet.

**Dicas**

- A cidade vale para o app inteiro: celular, placa, Notch, barra e área de trabalho.

## Ligar a sua agenda

1. Clique em **Ligar o Google Agenda** ou em **Ligar o Outlook**. A página do serviço abre no navegador.
2. Siga os passos que aparecem no Tokibi e copie o endereço que eles indicam.
3. Pronto. O Tokibi percebe a cópia e liga a agenda sozinho.

**Dicas**

- Se o botão for **Entrar com o Google** ou **Entrar com a Microsoft**, basta entrar na conta e autorizar.
- Usa iCloud, Proton ou outro serviço? Abra **Outro calendário**, cole o endereço que termina em .ics e clique em **Ligar**.
- A agenda é ligada uma vez e vale para todos os widgets. O Tokibi só lê os compromissos.

## Ligar o seu GitHub

1. No **Painel**, clique em **Configurar** e abra **Conexões**.
2. Clique em **Ligar o meu GitHub**. A página do GitHub abre com o código já copiado.
3. Cole o código com Ctrl + V e autorize.

**Dicas**

- Se faltar o programa oficial do GitHub, o Tokibi instala. O Windows pode pedir a sua permissão.
- O botão some quando a conta está ligada.

## Ligar o Claude Code

1. No **Painel**, clique em **Configurar** e abra **Conexões**.
2. Clique em **Mostrar os meus limites**. O Claude Code abre em outra janela.
3. Se ele pedir, entre na sua conta. Quando a tela de uso aparecer, os números vão sozinhos para o Tokibi.

**Dicas**

- Se o Claude Code não estiver no PC, o Tokibi instala.

## Ligar os seus serviços de IA

1. No **Painel**, clique em **Configurar** e abra **Conexões**.
2. **Claude:** clique em **Mostrar os meus limites** e espere a tela de uso aparecer.
3. **Codex e ChatGPT:** abra o Codex neste PC e entre na sua conta.
4. **Antigravity:** abra o programa neste PC, já com a sua conta.
5. Em **Geral › IA & Hooks**, deixe marcados só os serviços que você usa.

**Dicas**

- Um serviço sem dados mostra o motivo no próprio widget.

## Acompanhar as sessões ao vivo

1. No **Painel**, clique em **Configurar** e abra **Geral › IA & Hooks**.
2. Ao lado do programa que você usa, clique em **Instalar hooks**.
3. Abra uma sessão nova nesse programa. Ela aparece no widget.

**Dicas**

- O Tokibi guarda uma cópia do arquivo de ajustes do programa antes de mudar.
- Para desfazer, clique em **Remover Tokibi**, no mesmo lugar.

## Ligar o OBS

1. No OBS, abra **Ferramentas › Configurações do servidor WebSocket**, ative o servidor e copie a senha.
2. No Tokibi, em **Conexão com o OBS deste PC**, cole a senha e clique em **Conectar**. O número 4455 já vem certo.
3. Deixe o OBS aberto enquanto usa o widget.

**Dicas**

- A conexão é feita uma vez e vale para todos os widgets do OBS.
- **Senha recusada?** Copie de novo no OBS e clique em **Conectar**.

## Ligar o Discord

1. Entre em discord.com/developers/applications com a sua conta e crie um aplicativo. O nome pode ser qualquer um.
2. Em OAuth2, acrescente o redirecionamento `http://localhost`.
3. Copie o **Client ID** e o **Client Secret** para o Tokibi e clique em **Conectar**.
4. O Discord pergunta se você autoriza. Confirme.

**Dicas**

- O Discord só libera esse acesso ao dono do aplicativo, por isso cada pessoa cria o seu.
- Só quer silenciar e ensurdecer? O widget **Controles do Discord** funciona sem nada disso.

## Ligar o Spotify

1. Entre em developer.spotify.com com a sua conta Premium e crie um aplicativo.
2. Nele, cadastre o endereço de retorno `http://127.0.0.1:8888/callback`.
3. Copie o **Client ID** para o Tokibi e clique em **Conectar**.
4. Autorize no navegador.

**Dicas**

- O Spotify exige conta Premium e pede uma nova autorização a cada seis meses.
- Para ver a música, a capa e os botões, use o **Tocando agora**. Ele não precisa de conta.

## Ligar o Plex

1. Clique em **Entrar no Plex**. A página do Plex abre no navegador.
2. Entre na sua conta e volte ao Tokibi.
3. Deixe o player do Plex aberto.

## Ligar a Steam

1. Entre em steamcommunity.com/dev/apikey e crie a sua chave gratuita.
2. Cole em **Chave da Web API** e clique em **Conectar**. O campo do perfil pode ficar vazio.
3. Na privacidade do seu perfil da Steam, deixe a lista de amigos pública.

**Dicas**

- **A Steam recusou a chave?** Copie de novo e confira se não sobrou espaço no fim.

## Ligar o Home Assistant

1. No Home Assistant, abra o seu perfil e a aba Segurança. Crie um token de longa duração e copie.
2. No Tokibi, escreva o endereço do Home Assistant, cole o token e clique em **Conectar**.
3. Clique em **Mostrar as entidades da casa** e marque o que deve aparecer.

## Cadastrar uma câmera

1. Procure no aplicativo ou no manual da câmera o endereço de vídeo dela. Ele começa com `rtsp://` ou `http://`.
2. No Tokibi, escreva um nome, como Garagem, cole o endereço e clique em **Guardar**.
3. Marque a câmera na lista.

**Dicas**

- O endereço fica cifrado neste PC.
- Endereços que começam com `rtsp://` precisam do programa ffmpeg instalado.

## Criar um atalho

1. No **Painel**, clique em **Configurar** e abra **Atalhos**.
2. Clique em **Novo atalho**.
3. Em **O que ele faz**, escolha entre abrir um programa, abrir um site, controlar o PC ou apertar teclas. O campo de baixo muda conforme a escolha.
4. Escolha o programa na lista, escreva o site, escolha o comando ou marque as teclas.
5. Escreva um **Nome** e clique em **Testar** para ver se funciona. Depois, clique em **Salvar**.

**Dicas**

- O atalho vale para todos os widgets de atalho.
- **Ou comece de um modelo** já preenche tudo.
- Se o programa não estiver na lista, abra o menu Iniciar e veja se ele aparece lá. A lista mostra os mesmos programas.

## Dar a permissão

1. Clique em **Abrir permissões**, no aviso laranja do widget. Ela também fica em **Configurar › Conexões**, em **Permissões do PC**.
2. Marque a permissão que ele pede.
3. Clique em **Salvar**.

**Dicas**

- As permissões começam desligadas, para ninguém comandar o seu PC sem você querer.

## Autorizar um script

1. Clique em **Autorizar um script** e escolha o arquivo na janela do Windows. Servem .bat, .cmd e .ps1.
2. Marque o script na lista do widget.
3. Ligue **Permitir executar por este cartão** e clique em **Salvar**.

**Dicas**

- Se o arquivo mudar, ele para de rodar até você autorizar de novo.
- Autorize só arquivos que você conhece. Um script pode mudar coisas no PC.

## Enviar dados de outro programa

1. Isto é para quem já usa automações ou sabe programar.
2. No **Painel**, clique em **Configurar** e abra **Webhooks**.
3. Copie um dos exemplos prontos e use no seu programa ou script.

## Criar uma regra

1. No **Painel**, clique em **Configurar** e abra **Regras**.
2. Clique em **Nova regra** e escolha um dos modelos.
3. Ajuste o que ela faz e clique em **Salvar**.

## Conectar o celular

1. No **Painel**, clique em **Configurar** e abra **Webhooks**.
2. Em **Conectar celular pelo Wi-Fi**, clique em **Ligar agora**.
3. Escolha **Android** ou **iPhone ou navegador**.
4. Clique em **Mostrar QR Code** e aponte a câmera do celular.

**Dicas**

- O celular e o PC precisam estar na mesma rede Wi-Fi.
- Se o Windows perguntar sobre o Firewall, permita o Tokibi em redes privadas.
- No Android, o cabo USB também serve, em **Configurar › Geral › Dispositivos**.
