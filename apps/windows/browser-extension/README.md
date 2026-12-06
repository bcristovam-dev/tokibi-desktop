# Tokibi Desktop · Mídia

A extensão envia ao Top Notch o favicon que o navegador informa para cada aba com áudio. Na lista de origens, o Tokibi usa o domínio da aba. A extensão não depende de domínios cadastrados no Desktop.

## Instalar no Brave

1. No Tokibi Desktop, abra **Notch → Mídia do navegador → Instalar extensão**. Se o Brave for o padrão do Windows, a tela abre `brave://extensions` e mostra o caminho da extensão. Também é possível abrir essa página diretamente no Brave.
2. Ative **Modo do desenvolvedor**, clique em **Carregar sem compactação** e selecione a pasta que o app informou. Em uma instalação empacotada do Tokibi Desktop, ela se chama `TokibiBrowserExtension`.
3. Clique no ícone do **Tokibi** na barra do navegador e clique em **Conectar com 1 clique** (e depois em **Permitir conexão** caso o Tokibi Desktop peça confirmação, ou abra **Pareamento** no app antes de clicar na extensão).
4. Reproduza áudio em uma página. A aba pode ficar em segundo plano.

Se preferir o pareamento manual, abra **Pareamento → Copiar código** no Tokibi Desktop e use a seção **Usar código manual** no popup da extensão.
5. Reproduza áudio em uma página. A aba pode ficar em segundo plano.

Se a extensão já estiver carregada, clique em **Recarregar** no cartão dela em `brave://extensions`. O código salvo continua válido. O cartão **Ícone da aba de mídia** na tela Notch informa quando o Desktop recebeu e selecionou o favicon.

Para ver capas, abra o popup e clique em **Mostrar capas no Top Notch** uma vez. Com essa permissão, a extensão consulta a imagem publicada pela mídia da aba. Se a mídia não oferecer uma imagem compatível, o player usa o espaço de capa neutro.

No Prime Video, a extensão também busca a capa na ficha pública do filme ou da série quando a janela de reprodução não informa uma imagem. Use a versão 0.1.4 ou posterior para os IDs de catálogo de 26 caracteres. A consulta aproveita a permissão de capas existente.

A partir da 0.1.5, a última capa confirmada fica disponível durante a sessão do navegador, inclusive quando ele pausa e reativa o processo em segundo plano da extensão. A imagem só é reutilizada quando o ID ou o título na mesma aba continua correspondendo. O popup informa quando a capa foi enviada ao Top Notch.

Em outros navegadores Chromium, use o mesmo fluxo na página de extensões do navegador. No Firefox, para desenvolvimento, use **about:debugging → Este Firefox → Carregar extensão temporária** e selecione `manifest.json`. A instalação permanente do Firefox exige uma extensão assinada. O pacote usa as APIs WebExtensions de abas, permissões, armazenamento e alarmes.

## O que é compartilhado

Somente título, domínio, favicon e capa reduzida da aba audível são enviados ao app via `127.0.0.1`. Abas privadas e silenciadas ficam fora dessa leitura. No Brave e em outros navegadores Chromium compatíveis, a extensão solicita acesso ao cache de ícones. Se o cache não entregar a imagem, o popup permite autorizar a leitura do endereço do favicon. A opção de capas habilita um script que lê apenas a arte publicada pela mídia, o poster do vídeo ou a imagem de mídia em Open Graph. O Tokibi mantém o código no Gerenciador de Credenciais do Windows. Para revogar todos os pareamentos, use **Gerar novo código** no app.
