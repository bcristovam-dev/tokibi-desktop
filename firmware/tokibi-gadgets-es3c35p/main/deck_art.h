#pragma once

#include <cstddef>
#include <cstdint>

/// Largura e altura, em células, da caixa do Diabrete (viewBox -3 -3 23 18 da prévia v14).
constexpr int kDiabreteCols = 23;
constexpr int kDiabreteRows = 18;

/// Bytes do buffer que `draw_diabrete` preenche (dois de cor RGB565 e um de alfa por pixel).
/// @param[in] scale Pixels por célula, de 1 a 6.
constexpr size_t diabrete_bytes(int scale)
{
    return size_t(kDiabreteCols) * scale * size_t(kDiabreteRows) * scale * 3;
}

/// Desenha o Diabrete (mesmo desenho da função pet() da prévia v14) em pixels, pronto para `LV_IMG_CF_TRUE_COLOR_ALPHA`.
/// A arte é procedural e própria do Tokibi: nada aqui vem de pacote comprado.
/// @param[out] out Buffer com pelo menos `diabrete_bytes(scale)` bytes, sobrescrito por inteiro.
/// @param[in] scale Pixels por célula, de 1 a 6.
/// @param[in] folder Nome do projeto em ASCII; define chapéu e cor a partir do nível 10. Pode ser vazio.
/// @param[in] pose "wait", "err", "idle", "read", "bash", "think", "web", "plan", "compact", "hungry", "run", "party" ou outro (sem marca).
/// @param[in] level Nível: 0 é o ovo; 1 a 9 filhote; 10 a 19 jovem; 20 ou mais adulto (aura, e cores por faixa).
/// @param[in] dim Verdadeiro para agentes parados (menos cor e brilho).
void draw_diabrete(uint8_t *out, int scale, const char *folder, const char *pose, int level, bool dim);
