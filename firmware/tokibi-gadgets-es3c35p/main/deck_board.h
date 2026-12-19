#pragma once

#include "dock_receiver.h"
#include "lvgl.h"

/// Cria a área da grade 4×3 (e os pontos de página) dentro da página "Do PC". Começa escondida.
/// @param[in] parent Página "Do PC", com 480×320.
void deck_board_build(lv_obj_t *parent);

/// Mostra o layout recebido do PC. Só recria os blocos quando posição, tamanho ou tipo mudam,
/// para as animações não reiniciarem a cada envio.
/// @param[in] snap Resumo com `board_count` maior que zero.
void deck_board_show(const DockSnapshot &snap);

/// Esconde a grade (sem layout próprio ou sem dados do PC).
void deck_board_hide();

/// Diz se o título da página está com um ícone ao lado, para a tela deslocar o texto.
bool deck_board_head_icon_shown();
