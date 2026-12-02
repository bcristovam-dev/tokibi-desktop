# Handoff do Tokibi Desktop

Registre ao final do arquivo uma entrada por entrega, com a data, as mudanças feitas, as validações realizadas e o próximo passo. Assim, as entradas novas dão contexto à mensagem de commit e à retomada do trabalho.

## 2026-12-02 — Instalador Windows x64

### O que mudou

- Adicionei o comando `npm run tauri:package` em `apps/windows` para gerar o instalador NSIS do Tokibi Desktop.
- O pacote inclui o host do wallpaper, o runtime .NET 10 e os arquivos das cenas, incluindo as versões QHD. O instalador baixa o WebView2 quando ele está ausente.
- Separei a publicação Release do fluxo de desenvolvimento. `npm run tauri:dev` continua usando o host Debug.

### O que foi conferido

- O build Release concluiu e gerou `Tokibi Desktop_0.1.0_x64-setup.exe` (92,2 MiB) em `apps/windows/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`.
- O manifesto do instalador inclui o executável do host, o runtime e os arquivos da Enseada do Sonho.

### Próximo passo

- Validar o instalador em um Windows sem o ambiente de desenvolvimento. Abrir o Tokibi instalado, ativar a Enseada do Sonho e conferir a pausa automática e a retomada no monitor principal.
