# Ferramentas de arte do Tokibi

O inventário acompanha o [mapa de reorganização](../docs/reorganizacao-do-tokibi.md). Nas tabelas, `public/` fica em `apps/windows/frontend/public/` e `main/` se refere a `firmware/tokibi-gadgets-es3c35p/main/`.

## Arquivos usados no app e no firmware

| Ferramenta | Entrada e saída | Consumidor e decisão |
| --- | --- | --- |
| [Cenas do Deck](export_deck_scene.py) | `main/deck_assets/src/enseada_{entardecer,luar}.png` → `main/deck_assets/deck_scene_{dusk,night}.bin`. | O perfil Deck da ES3C35P embute os dois binários. Manter as fontes e os derivados versionados juntos. |
| [Lago do pet](export_pet_scenes_board.py) | `public/deck/pet-lago-{0,1,2}.png` → `main/deck_assets/pet_lago_{0,1,2}.rgb565`. | O Deck do Windows carrega os PNGs e o firmware embute os três RGB565, cada um com 34.240 bytes. Manter o PNG promovido como fonte da conversão. |
| [Ícones e comidas do pet](export_pet_ui_board.py) | Desenhos no próprio script → `main/deck_assets/pet_ui.bin` e uma prancha em `/tmp/pet_ui_preview.png`. | O firmware embute o BIN. Manter o destino do BIN e revisar o caminho da prancha para uso no Windows. A prancha é gravada depois do BIN. |
| [Boot animado original](export_es3c35p_boot.py) | GIF de origem em `previews-pixel-arts/` ou em `--source` → `main/tokibi_boot.tkb`, PNG/GIF de revisão e relatório em `target/es3c35p-boot-assets/`. | `TOKIBI_BOOT_ANIMATION=ON` seleciona esse pacote por padrão. O GIF de origem está disponível no checkout irmão `tokibi-dock-ai`. |
| [Boot da Succubus](boot-succubus/pack_succubus_boot.py) | [Prévia HTML local](../previews/esp32-s3-boot/succubus-boot-preview.html) → [quadros PNG](boot-succubus/render_succubus_boot_frames.py) → `main/tokibi_boot_succubus.tkb`. O empacotador usa `tools/` deste checkout por padrão, com opção de indicar outro diretório. | O pacote fica fora do Git. O build o seleciona com `TOKIBI_BOOT_SUCCUBUS=ON`. O empacotador reserva `main/tokibi_boot.tkb` para o original. |
| [Arte do Hub](export_es3c35p_hub_art.py) | PNG do boot e pack em `previews/tokibi-gadgets-esp32-pack/` → `main/hub_scene.rgb565`, `main/hub_idle.idx4` e pranchas em `previews-pixel-arts/tokibi-esp32-s3-hub-arts/`. | O perfil Hub sem Deck embute os binários versionados. O PNG de origem e o manifesto do pack estavam ausentes em 15/12/2026. Recuperar as fontes antes de mudar a cadeia. |
| [Folhas da Succubus](export_succubus_board.py) | `public/pets/succubus/` → `pet_pack/succubus.tkpet` na pasta do firmware. | Pets e Deck usam as folhas no Windows. O firmware lê o TKPET1 da partição `pet`. Manter folhas e pacote nos caminhos locais excluídos do Git. |
| [Bloodmoon do Windows](pets/export_bloodmoon_taskbar_fx.py) e [Bloodmoon da placa](export_bloodmoon_board.py) | HTMLs locais de ações e auras → atlas PNG por efeito e `manifest.json` em `public/pets/succubus/bloodmoon/` → `pet_pack/bloodmoon.tkfx`. | A barra e o Deck do Windows carregam o atlas pelo mesmo módulo. O Deck na placa lê o TKFX1 opcional da partição `pet`. Os dois destinos de arte continuam locais. |
| [Retratos](gen_portraits.py), [Imp](gen_imp.py) e [Joyquest](gen_emoji_joy.py) | `assets/portraits/`, `assets/imp/` e `assets/emojis/` → `public/pets/portraits/`, `imp.png` e `emojis-joy.png`, além de `main/pet_portraits.inc`, `pet_imp.inc` e `pet_emoji_joy.inc`. | O Deck do Windows lê os PNGs. O firmware inclui os arquivos `.inc` quando presentes. Manter insumos e derivados nas exclusões atuais. |

O [CMake da ES3C35P](../firmware/tokibi-gadgets-es3c35p/main/CMakeLists.txt) declara os arquivos embutidos. O [leitor da partição do pet](../firmware/tokibi-gadgets-es3c35p/main/pet_screen.cpp) e o [script de gravação](flash_pet_pack.ps1) tratam os dois pacotes flash separados do build. As exclusões dos packs e derivados estão no [.gitignore](../.gitignore).

### Evidências do boot e das revisões de arte

- O pacote padrão de 193.325 bytes foi restaurado com o mesmo conteúdo de `fe8842d`. O pacote local da Succubus continua com 437.921 bytes. O build inclui somente a variante selecionada. [README do firmware](../firmware/tokibi-gadgets-es3c35p/README.md#boot-animado-do-tokibi)
- No checkout irmão `tokibi-dock-ai`, foram localizados o GIF original, o PNG RGB565 e os dois insumos do pack do Hub (`manifest.json` e `include/tokibi_maguinho_sprites_idx4.h`). Esses caminhos permitem recuperar as fontes quando a variante e seu destino forem definidos.
- O README do firmware registra a aprovação do boot original de 48 quadros na placa em 01/12/2026. O diário registra a revisão do despertar da Succubus na placa e a extensão posterior para 80 quadros. A entrada dos 80 quadros deixa o teste físico pendente. [Diário](../dev_diary.md)
- O roteiro da Succubus registra a aprovação do ovo e das evoluções em 09/12/2026. O diário também registra a aprovação do desenho da interface do Deck v14. Essas aprovações identificam as revisões correspondentes. A ficha local do Bloodmoon concentra as referências de licença e crédito do pack. [Diário](../dev_diary.md) · [Roteiro da Succubus](../docs/pets/roteiros-succubus/README.md) · [Ficha do Bloodmoon](../docs/vfx/bloodmoon-grimoire/README.md)

## Bancadas e material de revisão

| Ferramenta | Destino e uso |
| --- | --- |
| [Lago Carmesim](gen_lago_carmesim.py) e [Lago do pet](gen_lago_carmesim_pet.py) | Geram PNGs de trabalho em 1× e 3×. O app aponta para os PNGs promovidos em `public/deck/`. Os nomes de trabalho podem servir para comparar versões antes de uma nova promoção. |
| [Fonte pixel](build_pixel_font.py) | Grava `apps/windows/assets/fonts/tokibi-pixel-rpg.ttf` e `previews-pixel-arts/test_pixel_font.png`. A fonte estava ausente e a busca pelo nome em código de app e firmware não encontrou consumidor. |
| [ESP32-C3](build_tokibi_c3_previews.py) | Gera pranchas em `previews-pixel-arts/tokibi-esp32-c3-supermini-arts/` e espelha os recursos da bancada em `previews/tokibi-esp32-c3-supermini/`. |
| [Guardiões](build_guardioes_brasil_previews.py), [Showcase](build_tokibi_showcase.py) e [ComfyUI](comfyui/) | Produzem pranchas, comparações, estudos e recursos do HTML de prévia. Manter as referências de cada revisão no acervo respectivo. |
| [Creature & Pet Collection v8](pets/creature_pet_collection/preview_v8/) e [Monster Tamer](pets/monster_tamer_anim/) | Bancadas de revisão dos packs. Preservar roteiros, auditorias e pranchas associados às versões aprovadas. |

## Ferramentas dos Guardiões

As ferramentas dos Guardiões foram copiadas de `tokibi-dock-ai/tools` em 8 de dezembro de 2026 para evoluir a arte neste repositório.

### Curupira vivo

```
python tools/curupira_vivo.py
```

Lê os cels v9 e grava em `previews-pixel-arts/tokibi-guardioes-brasil-arts/curupira-vivo-v10/` o ovo, a Faísca, a Chaminha, as animações de vigília, corrida e comemoração, a prancha de evolução e o GIF comparativo. Requer Pillow, numpy e scipy (`tools/comfyui/requirements.txt`).

### Artes completas

A pasta `previews-pixel-arts/` fica fora do Git. Este comando copia o histórico de arte que falta neste checkout.

```powershell
robocopy "H:\.Projetos\tokibi-dock-ai\previews-pixel-arts\tokibi-guardioes-brasil-arts" "H:\.Projetos\tokibi-desktop\previews-pixel-arts\tokibi-guardioes-brasil-arts" /E /XO /XD __pycache__
```

### Dependências locais

- O sprite do Tokibi e as pranchas que incluem os cinco Guardiões dependem das folhas oficiais em `tokibi-dock-ai/apps/windows/assets/`.
- Os scripts de `comfyui/` que geram imagem precisam do ComfyUI local em execução.

## Documentação

| Ferramenta | Entrada e saída | Uso |
| --- | --- | --- |
| [Guia dos widgets](gerar-guia-widgets.mjs) | `apps/windows/frontend/src/state/widget-manual.ts` e o catálogo → `docs/guia/`. | Rodar depois de mudar uma opção ou um texto do guia. `--conferir` só diz se a pasta está em dia. |
