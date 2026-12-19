#pragma once

#include "lvgl.h"

#ifdef __cplusplus
extern "C" {
#endif

/// Montserrat com acentos (Latin-1), para os cartões da placa.
extern const lv_font_t tk_font_12;
extern const lv_font_t tk_font_14;
extern const lv_font_t tk_font_18;
extern const lv_font_t tk_font_24;
/// Só dígitos e sinais, em seminegrito, para os números grandes.
extern const lv_font_t tk_num_28;
extern const lv_font_t tk_num_44;
extern const lv_font_t tk_num_68;

#ifdef __cplusplus
}
#endif
