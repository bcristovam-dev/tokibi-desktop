# Integração no Windows

Os caminhos abaixo partem da raiz do Tokibi Desktop. As abreviações `frontend` e `src-tauri` ficam dentro de `apps/windows`.

| Camada | Onde integrar |
|---|---|
| Catálogo, descrição e prévia | `apps/windows/frontend/index.html`, `frontend/src/main.ts` e os estilos da cena |
| Arte local | `apps/windows/frontend/public/scenes`. Guarde materiais pequenos do terreno junto ao módulo de renderização em `frontend/src/assets`. |
| Renderizador de produção | `apps/windows/platform/windows/TokibiWallpaperHost/wallpaper.html` |
| Arquivos servidos offline no WebView2 | Inclua as pinturas e os módulos no `TokibiWallpaperHost.csproj` e confirme as saídas sob `WallpaperSite`. |
| Identificadores de tema | Catálogo TypeScript, lista do HTML do host, `src-tauri/src/wallpaper.rs` e `JsonLineProtocol.cs`. Para terreno interativo, confira os temas atendidos pelo monitor de arraste em `WallpaperWindow.cs`. |

Escolha a arte padrão ou QHD pela resolução física do monitor principal. Mantenha o recorte da pintura e os efeitos ambientais no mesmo sistema de coordenadas. O terreno usa posições da área de trabalho. Confirme que máscaras, textura, decorações e títulos acompanham o grupo sem ocupar o lugar dos ícones.

## Como conferir

1. Compile o frontend e o host. Em desenvolvimento, `npm run tauri:dev` chama `npm run host:build` e o Tauri procura o executável Debug em `platform/windows/TokibiWallpaperHost/bin/Debug/net10.0-windows`. O host Release permite compilar enquanto o Debug está em uso. A compilação Release por si só não atualiza a sessão de desenvolvimento.
2. Confira se página, módulos e imagens em `WallpaperSite` correspondem aos arquivos fonte no diretório do **helper que o app realmente usa**. Ao reiniciar para carregar uma nova versão, confira o PID ou horário de início da nova sessão e a ativação no Explorer.
3. Na prévia e no wallpaper, confira tema, QHD, pausa e movimento reduzido. Se houver terreno interativo, confira arraste, união, divisão e títulos. Uma simulação de layout verifica o renderizador. O arraste físico em ícones do Explorer exige uma verificação separada com o tema ativo. Preserve a organização do desktop do usuário.
4. Se medir recursos, registre resolução, trecho de execução, se havia movimento e quais processos entram na amostra. O tamanho do JPEG em disco difere da memória da imagem decodificada e da memória total do WebView2.
