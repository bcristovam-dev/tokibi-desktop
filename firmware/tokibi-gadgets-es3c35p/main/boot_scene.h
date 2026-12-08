#pragma once

#include <cstdint>
#include "esp_err.h"

/// Janela em retrato nativo do painel, com campos em pixels e fim exclusivo.
struct BootRect {
    int x;
    int y;
    int width;
    int height;
};

/// Enfileira uma janela nativa usando as mesmas faixas protegidas por DMA.
/// @param[in] rect Janela validada, em pixels físicos do painel.
/// @param[in] payload RGB565 em ordem do painel. O chamador mantém os bytes até o retorno.
/// @return ESP_OK ao enfileirar, ou erro do driver ou de espera pelo DMA.
esp_err_t send_boot_rect(const BootRect &rect, const uint8_t *payload);

/// Aguarda o envio que estiver em voo. Retorna ESP_ERR_TIMEOUT se passar do limite.
esp_err_t wait_boot_dma();

/// Reproduz o boot embutido uma vez e mantém o último quadro na tela.
/// Retorna um erro se o pacote, a memória ou o transporte estiver indisponível.
esp_err_t play_boot_scene();
