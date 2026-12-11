# Tools dos Guardiões

Copiadas do `tokibi-dock-ai/tools` em 8 de dezembro de 2026 (somente o que se refere aos Guardiões), para evoluir a arte a partir daqui. A origem não foi alterada.

## Curupira vivo

```
python tools/curupira_vivo.py
```

Lê os cels v9 e grava em `previews-pixel-arts/tokibi-guardioes-brasil-arts/curupira-vivo-v10/` o ovo, a Faísca, a Chaminha, as animações de vigília, corrida e comemoração, a prancha de evolução e o GIF comparativo. Requer Pillow, numpy e scipy (`tools/comfyui/requirements.txt`).

## Artes completas

A pasta `previews-pixel-arts/` fica fora do Git. Para trazer o histórico inteiro de artes (só copia, não apaga):

```powershell
robocopy "H:\.Projetos\tokibi-dock-ai\previews-pixel-arts\tokibi-guardioes-brasil-arts" "H:\.Projetos\tokibi-desktop\previews-pixel-arts\tokibi-guardioes-brasil-arts" /E /XO /XD __pycache__
```

## Limites da cópia

- `build_pixel_font.py` tinha o caminho fixo do repositório antigo; agora usa o caminho relativo.
- O sprite do Tokibi (e as pranchas que incluem os cinco Guardiões) depende das folhas oficiais em `tokibi-dock-ai/apps/windows/assets/`, não copiadas.
- `export_es3c35p_*.py` seguem como referência de formato; esperam arquivos de firmware e de previews do `tokibi-dock-ai`.
- Os scripts de `comfyui/` que geram imagem precisam do ComfyUI local em execução.
