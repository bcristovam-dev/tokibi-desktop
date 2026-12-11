#pragma once

#include "lvgl.h"

/// Cria a página Pet (Succubus) dentro de `parent`, escondida. Só chamar com o LVGL travado/no dono do LVGL.
/// A arte vem do pacote gravado na partição "pet" (tools/export_succubus_board.py); sem ele a página avisa.
/// A página desenha a tela inteira (moldura, botões e painéis), igual à aba ESP32 Deck do app.
void pet_screen_build(lv_obj_t *parent);

/// Mostra ou esconde a página; a animação só roda enquanto visível.
void pet_screen_show(bool on);

/// Função chamada quando o usuário toca em "Enseada" (volta ao Lago).
void pet_screen_on_go_lake(void (*callback)());
