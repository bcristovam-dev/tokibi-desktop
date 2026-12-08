# App de Celular — Nota de Design (`docs/phone.md`)

> Referência traduzida de `docs/phone.md` (nota de arquitetura do `agents-deck`).

O objetivo é reutilizar o mesmo pacote Flutter do painel de mesa e barra de menu para parear um smartphone via rede local usando o modelo de certificados por dispositivo de `protocolo-api.md`.

## O Problema da Confiança Inicial ("Ovo e Galinha")

Embutir um certificado ou segredo fixo dentro do pacote do app publicado não garante autenticidade: qualquer pessoa poderia extrair o segredo do APK/IPA. O app deve carregar apenas **código**, nunca identidade fixa. A identidade nasce no telefone e a confiança é estabelecida por algo que você vê na tela do computador: um **QR Code**.

## Fluxo de Pareamento Seguro

1. No computador (`agentctl pair phone --qr`): exibe um QR Code contendo `3` dados:
   - Endereço do listener (`https://...:7341`);
   - Impressão digital (*fingerprint* SHA-256) da CA do deck;
   - Código único temporário (validade de `2 minutos`, uso único).
2. O aplicativo lê o QR Code e gera seu próprio par de chaves assimétricas **dentro do hardware seguro do aparelho** (*Secure Enclave* no iOS, *StrongBox/Keystore* no Android), marcado como não-exportável.
3. O app conecta ao endereço, verifica se o certificado do servidor encadeia exatamente com a CA do *fingerprint* lido no QR (bloqueando servidores falsos na rede Wi-Fi) e envia `POST /v1/pair {"code", "csr"}`.
4. O deck valida o código, assina a requisição (CSR), registra o telefone em `devices.json` com seu escopo e devolve o certificado assinado.

## Camadas Futuras

- **Atestação do aplicativo:** verificação opcional via *Apple App Attest* / *Google Play Integrity* em cima do pareamento.
- **Acesso remoto fora de casa:** recomendação explícita de usar **VPN privada** (*Tailscale* ou *WireGuard*) até o mesmo listener local — **nunca abrir a porta `:7341` diretamente para a internet pública**.

> **Nota no Tokibi Desktop:** o `tokibi-desktop` já implementa esse conceito em produção no módulo `Gadgets Hub` (`apps/android` + `webhook_server.rs` com listener TLS `rustls`, QR ticket temporário, pinning SHA-256 em tempo constante e túnel USB ADB).
