#pragma once

/// Monta a interface do Tokibi Gadgets e registra os timers no dono do LVGL.
/// Pode ser chamada após o último DMA do boot e mantém a luz de fundo ativa.
void open_gadgets_hub();
