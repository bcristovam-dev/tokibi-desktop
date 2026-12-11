#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <inttypes.h>

#include "bsp_display.h"
#include "bsp_i2c.h"
#include "bsp_touch.h"
#include "esp_err.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "lvgl.h"
#if TOKIBI_BOOT_ANIMATION
#include "boot_scene.h"
#include "driver/gpio.h"
#endif
#if TOKIBI_HUB
#include "dock_receiver.h"
#if TOKIBI_DECK
#include "deck_screen.h"
#else
#include "hub_screen.h"
#endif
#endif

namespace {
constexpr int kWidth = 480;
constexpr int kHeight = 320;
constexpr int kStripeRows = 16;
constexpr int kStripePixels = kWidth * kStripeRows;
constexpr int kStripeBytes = kStripePixels * sizeof(lv_color_t);
constexpr int kDrawPixels = TOKIBI_FULL_FRAME ? kWidth * kHeight : kStripePixels;
constexpr int kDmaTimeoutMs = 100;
constexpr int64_t kFrameBudget45Us = 22222;
constexpr const char *kTag = "tokibi_gfx";
constexpr const char *kMode = TOKIBI_DECK ? "deck" : TOKIBI_HUB ? "hub" : TOKIBI_FULL_FRAME ? "full" : "partial";
static_assert(sizeof(lv_color_t) == 2 && LV_COLOR_16_SWAP == 1);
static_assert(kWidth % 4 == 0 && kHeight % 4 == 0 && kStripeRows % 4 == 0);

/// Descreve a única transferência em voo. O semáforo protege a troca da
/// descrição entre a tarefa de renderização e a interrupção do LCD.
struct Flight {
    int64_t started_us; ///< Instante monotônico da submissão, em microssegundos.
    uint32_t bytes;
    bool ends_area;    ///< Libera o buffer de desenho do LVGL somente nesta conclusão.
    bool ends_frame;   ///< Conta apenas a última região do quadro lógico.
};

/// Agrupa contadores de uma janela de medição, protegidos por stats_lock.
struct GraphicsStats {
    uint32_t frames;
    uint32_t transfers;
    uint32_t bytes;
    uint32_t late_frames;     ///< Intervalos entre quadros acima de 22.222 µs.
    uint32_t max_frame_us;    ///< Maior intervalo entre conclusões na janela.
    uint64_t rotation_us;     ///< Tempo acumulado da rotação na CPU.
    uint64_t transfer_us;     ///< Tempo acumulado da submissão à conclusão.
};

/// Último toque amostrado. A fila copia o valor e nunca faz o LVGL esperar pelo I²C.
struct TouchSample {
    int16_t x; ///< Coordenada horizontal em pixels, em paisagem.
    int16_t y; ///< Coordenada vertical em pixels, em paisagem.
    bool pressed;
};

/// Recursos de vida útil do firmware. A tarefa principal é dona do LVGL;
/// a interrupção pode apenas concluir envios e atualizar os contadores.
struct Display {
    esp_lcd_panel_handle_t panel;
    lv_disp_drv_t driver;
    lv_disp_draw_buf_t draw;
    lv_color_t *transport[2]; ///< Faixas em SRAM interna, alternadas a cada submissão.
    SemaphoreHandle_t available; ///< Indica que a transferência anterior terminou.
    unsigned next_buffer;
    Flight flight;
    GraphicsStats stats;
    portMUX_TYPE stats_lock = portMUX_INITIALIZER_UNLOCKED;
    int64_t previous_frame_us;
};
Display display{};
QueueHandle_t touch_samples;

/// Alinha a janela física do ST77922 a grupos de quatro pixels.
/// @param[in] driver Driver LVGL registrado, emprestado e válido durante a chamada.
/// @param[in,out] area Região inclusiva em pixels lógicos, válida durante a chamada.
void align_area(lv_disp_drv_t *driver, lv_area_t *area)
{
    area->x1 &= ~3;
    area->y1 &= ~3;
    area->x2 = std::min<int>(area->x2 | 3, driver->hor_res - 1);
    area->y2 = std::min<int>(area->y2 | 3, driver->ver_res - 1);
}

/// Libera a faixa após o DMA e conta um quadro somente na última região.
/// @param[in] io Handle emprestado pelo driver; a interrupção não o usa.
/// @param[in] event Evento do driver; não precisa ser preenchido para esta operação.
/// @param[in,out] context Display estático registrado junto ao callback, nunca nulo.
/// @return Verdadeiro quando a entrega do semáforo pede troca de tarefa.
bool color_done(esp_lcd_panel_io_handle_t io, esp_lcd_panel_io_event_data_t *event, void *context)
{
    (void)io;
    (void)event;
    auto &lcd = *static_cast<Display *>(context);
    const Flight finished = lcd.flight;
    const int64_t now = esp_timer_get_time();
    portENTER_CRITICAL_ISR(&lcd.stats_lock);
    lcd.stats.bytes += finished.bytes;
    ++lcd.stats.transfers;
    lcd.stats.transfer_us += now - finished.started_us;
    if (finished.ends_frame) {
        ++lcd.stats.frames;
        if (lcd.previous_frame_us != 0) {
            const auto gap = static_cast<uint32_t>(now - lcd.previous_frame_us);
            lcd.stats.max_frame_us = std::max(lcd.stats.max_frame_us, gap);
            lcd.stats.late_frames += gap > kFrameBudget45Us;
        }
        lcd.previous_frame_us = now;
    }
    portEXIT_CRITICAL_ISR(&lcd.stats_lock);

    if (finished.ends_area) {
        lv_disp_flush_ready(&lcd.driver);
    }
    BaseType_t woke = pdFALSE;
    xSemaphoreGiveFromISR(lcd.available, &woke);
    return woke == pdTRUE;
}

/// Gira um retângulo de paisagem para a memória em retrato, usando coordenadas
/// locais ao buffer para funcionar também fora da origem.
/// @param[in] source Pixels RGB565 emprestados do LVGL, válidos até o fim da chamada.
/// @param[out] target Faixa RGB565 de DMA do Display, livre até a submissão.
/// @param[in] width Largura positiva da faixa lógica, em pixels.
/// @param[in] rows Altura positiva da faixa lógica, em pixels; width × rows cabe na faixa.
void rotate_stripe(const lv_color_t *source, lv_color_t *target, int width, int rows)
{
    // Percorre as colunas para gravar linhas físicas contíguas na faixa de saída.
    for (int x = 0; x < width; ++x) {
        auto *destination = target + x * rows;
        // Gira a coluna corrente de baixo para cima; para após escrever rows pixels.
        for (int y = 0; y < rows; ++y) {
            destination[y] = source[(rows - 1 - y) * width + x];
        }
    }
}

/// Submete a faixa preparada sem reutilizar sua memória antes da conclusão.
/// @param[in,out] lcd Display persistente, dono das faixas e do semáforo.
/// @param[in] x Origem horizontal em pixels físicos.
/// @param[in] y Origem vertical em pixels físicos.
/// @param[in] width Largura em pixels, positiva e dentro do tamanho da faixa.
/// @param[in] height Altura em pixels, positiva e dentro do tamanho da faixa.
/// @param[in] ends_area Sinaliza se esta faixa libera a área do LVGL.
/// @param[in] ends_frame Sinaliza se esta faixa conclui um quadro da bancada LVGL.
/// @return ESP_OK ou erro do driver ou de espera pelo DMA anterior.
esp_err_t submit_transport(Display &lcd, int x, int y, int width, int height, bool ends_area, bool ends_frame)
{
    if (xSemaphoreTake(lcd.available, pdMS_TO_TICKS(kDmaTimeoutMs)) != pdTRUE) return ESP_ERR_TIMEOUT;
    lcd.flight = {esp_timer_get_time(), static_cast<uint32_t>(width * height * sizeof(lv_color_t)),
                  ends_area, ends_frame};
    const auto status = esp_lcd_panel_draw_bitmap(lcd.panel, x, y, x + width, y + height,
                                                  lcd.transport[lcd.next_buffer]);
    if (status == ESP_OK) lcd.next_buffer ^= 1;
    return status;
}

/// Submete uma área LVGL em faixas alinhadas e reutiliza cada faixa só após o DMA.
/// @param[in,out] driver Driver registrado com contexto Display estático e válido.
/// @param[in] area Caixa inclusiva em pixels lógicos de paisagem, alinhada pelo LVGL.
/// @param[in] pixels RGB565 da caixa, mantidos pelo LVGL até color_done liberar a área.
/// @note Falha ou timeout interrompe a aplicação. Uma faixa em voo nunca é reutilizada.
void flush_area(lv_disp_drv_t *driver, const lv_area_t *area, lv_color_t *pixels)
{
    auto &lcd = *static_cast<Display *>(driver->user_data);
    const int width = lv_area_get_width(area);
    const int height = lv_area_get_height(area);
    const int max_rows = (kStripePixels / width) & ~3;
    const bool last = lv_disp_flush_is_last(driver);

    // Divide somente se a área exceder a faixa física. Cada passo avança até height.
    for (int row = 0; row < height;) {
        const int rows = std::min(max_rows, height - row);
        const bool end = row + rows == height;
        auto *out = lcd.transport[lcd.next_buffer];
        const int64_t rotate_started = esp_timer_get_time();
        rotate_stripe(pixels + row * width, out, width, rows);
        const int64_t rotated_us = esp_timer_get_time() - rotate_started;
        portENTER_CRITICAL(&lcd.stats_lock);
        lcd.stats.rotation_us += rotated_us;
        portEXIT_CRITICAL(&lcd.stats_lock);

        const int physical_x = kHeight - area->y1 - row - rows;
        ESP_ERROR_CHECK(submit_transport(lcd, physical_x, area->x1, rows, width, end, end && last));
        row += rows;
    }
}

/// Cede CPU enquanto o LVGL espera um DMA anterior, com limite de espera.
/// @param[in] driver Driver registrado com contexto Display estático e válido.
void wait_area(lv_disp_drv_t *driver)
{
    const auto &lcd = *static_cast<Display *>(driver->user_data);
    ESP_ERROR_CHECK(esp_timer_get_time() - lcd.flight.started_us <= kDmaTimeoutMs * 1000LL
                    ? ESP_OK : ESP_ERR_TIMEOUT);
    vTaskDelay(1);
}

/// Consulta o touch no outro núcleo para que as transações I²C não atrasem o LVGL.
/// @param[in] unused Argumento da tarefa, sempre nulo.
void poll_touch(void *unused)
{
    (void)unused;
    TouchSample sample{};
    // Publica somente a amostra mais recente a cada consulta; a tarefa vive até o reset.
    for (;;) {
        touch_data_t points{};
        bsp_touch_read();
        sample.pressed = bsp_touch_get_coordinates(&points);
        if (sample.pressed) {
            sample.x = std::min<int>(points.coords[0].x, kWidth - 1);
            sample.y = std::min<int>(points.coords[0].y, kHeight - 1);
        }
        xQueueOverwrite(touch_samples, &sample);
        vTaskDelay(pdMS_TO_TICKS(10));
    }
}

/// Entrega ao LVGL a amostra pronta, sem aguardar I²C nem remover a amostra.
/// @param[in] driver Dispositivo LVGL emprestado, sem dados privados neste callback.
/// @param[out] data Estado e coordenadas em pixels; o LVGL é dono da estrutura.
void read_touch(lv_indev_drv_t *driver, lv_indev_data_t *data)
{
    (void)driver;
    TouchSample sample{};
    xQueuePeek(touch_samples, &sample, 0);
    data->point.x = sample.x;
    data->point.y = sample.y;
    data->state = sample.pressed ? LV_INDEV_STATE_PR : LV_INDEV_STATE_REL;
}

#if !TOKIBI_HUB
/// Move a peça que produz a mesma carga nos dois perfis.
/// @param[in,out] target Objeto LVGL da animação, válido enquanto ela estiver ativa.
/// @param[in] x Coordenada horizontal de 20 a 390 pixels.
void move_sample(void *target, int32_t x)
{
    lv_obj_set_x(static_cast<lv_obj_t *>(target), x);
}

/// Alterna a legenda do botão após um toque válido para conferir coordenadas.
/// @param[in] event Evento LV_EVENT_CLICKED emprestado pelo LVGL; user_data contém a legenda.
void confirm_touch(lv_event_t *event)
{
    static bool checked = false;
    checked = !checked;
    lv_label_set_text(static_cast<lv_obj_t *>(lv_event_get_user_data(event)),
                      checked ? "Toque confirmado" : "Testar toque");
}

/// Monta o painel de diagnóstico com formas nativas do LVGL e movimento contínuo.
void make_scene()
{
    auto *screen = lv_scr_act();
    lv_obj_clear_flag(screen, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_set_style_bg_color(screen, lv_color_hex(0x111827), 0);
    auto *title = lv_label_create(screen);
    lv_label_set_text(title, "Tokibi Gadgets 3.5");
    lv_obj_set_style_text_color(title, lv_color_white(), 0);
    lv_obj_align(title, LV_ALIGN_TOP_MID, 0, 25);

    auto *sample = lv_obj_create(screen);
    lv_obj_remove_style_all(sample);
    lv_obj_clear_flag(sample, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_set_size(sample, 64, 64);
    lv_obj_set_pos(sample, 20, 108);
    lv_obj_set_style_bg_color(sample, lv_color_hex(0x39D9A7), 0);
    lv_obj_set_style_bg_opa(sample, LV_OPA_COVER, 0);

    auto *button = lv_btn_create(screen);
    lv_obj_set_size(button, 170, 44);
    lv_obj_align(button, LV_ALIGN_BOTTOM_MID, 0, -25);
    auto *label = lv_label_create(button);
    lv_label_set_text(label, "Testar toque");
    lv_obj_center(label);
    lv_obj_add_event_cb(button, confirm_touch, LV_EVENT_CLICKED, label);

    lv_anim_t motion;
    lv_anim_init(&motion);
    lv_anim_set_var(&motion, sample);
    lv_anim_set_exec_cb(&motion, move_sample);
    lv_anim_set_values(&motion, 20, 390);
    lv_anim_set_time(&motion, 1000);
    lv_anim_set_playback_time(&motion, 1000);
    lv_anim_set_repeat_count(&motion, LV_ANIM_REPEAT_INFINITE);
    lv_anim_start(&motion);
}
#endif

/// Aloca pixels para toda a execução; falha cedo se a memória pedida não estiver disponível.
/// @param[in] pixels Número positivo de palavras RGB565.
/// @param[in] caps Requisitos do alocador ESP-IDF para SRAM com DMA ou PSRAM.
/// @return Buffer do Display, alinhado a quatro bytes, válido até o reset.
lv_color_t *allocate_pixels(size_t pixels, uint32_t caps)
{
    auto *out = static_cast<lv_color_t *>(heap_caps_aligned_alloc(4, pixels * sizeof(lv_color_t), caps));
    ESP_ERROR_CHECK(out ? ESP_OK : ESP_ERR_NO_MEM);
    return out;
}

/// Registra o LCD do fabricante e configura os buffers escolhidos para o build.
void initialize_display()
{
    constexpr uint32_t dma_caps = MALLOC_CAP_INTERNAL | MALLOC_CAP_DMA;
    auto *draw_a = allocate_pixels(kDrawPixels, TOKIBI_FULL_FRAME ? MALLOC_CAP_SPIRAM : dma_caps);
    auto *draw_b = TOKIBI_FULL_FRAME ? nullptr : allocate_pixels(kDrawPixels, dma_caps);
    display.transport[0] = allocate_pixels(kStripePixels, dma_caps);
    display.transport[1] = allocate_pixels(kStripePixels, dma_caps);
    display.available = xSemaphoreCreateBinary();
    ESP_ERROR_CHECK(display.available ? ESP_OK : ESP_ERR_NO_MEM);
    xSemaphoreGive(display.available);

    esp_lcd_panel_io_handle_t io = nullptr;
    bsp_display_init(&io, &display.panel, kStripeBytes);
    esp_lcd_panel_io_callbacks_t callbacks{};
    callbacks.on_color_trans_done = color_done;
    ESP_ERROR_CHECK(esp_lcd_panel_io_register_event_callbacks(io, &callbacks, &display));

    lv_disp_draw_buf_init(&display.draw, draw_a, draw_b, kDrawPixels);
    lv_disp_drv_init(&display.driver);
    display.driver.hor_res = kWidth;
    display.driver.ver_res = kHeight;
    display.driver.draw_buf = &display.draw;
    display.driver.full_refresh = TOKIBI_FULL_FRAME;
    display.driver.rounder_cb = align_area;
    display.driver.flush_cb = flush_area;
    display.driver.wait_cb = wait_area;
    display.driver.user_data = &display;
    ESP_ERROR_CHECK(lv_disp_drv_register(&display.driver) ? ESP_OK : ESP_ERR_NO_MEM);
}

/// Publica um resumo serial da janela, sem armazenar dados de toque ou conteúdo da tela.
/// @param[in] elapsed_us Duração positiva da janela, em microssegundos monotônicos.
void report_stats(int64_t elapsed_us)
{
    portENTER_CRITICAL(&display.stats_lock);
    const auto stats = display.stats;
    display.stats = {};
    portEXIT_CRITICAL(&display.stats_lock);
#if TOKIBI_HUB
    static bool first_reported = false;
    if (!first_reported && stats.frames) {
        first_reported = true;
        ESP_LOGI("tokibi_hub", "event=first_frame_complete");
    }
#endif
    ESP_LOGI(kTag, "mode=%s window_ms=%" PRId64 " frames=%" PRIu32 " fps=%.2f bytes=%" PRIu32
             " transfers=%" PRIu32 " rotate_us=%" PRIu64 " transfer_us=%" PRIu64
             " max_gap_us=%" PRIu32 " gaps_over_22ms=%" PRIu32,
             kMode, elapsed_us / 1000, stats.frames, stats.frames * 1000000.0 / elapsed_us,
             stats.bytes, stats.transfers, stats.rotation_us, stats.transfer_us,
             stats.max_frame_us, stats.late_frames);
}
}

#if TOKIBI_BOOT_ANIMATION
/// Assume o GPIO do backlight em nível baixo antes de inicializar o LCD.
/// O PWM do BSP começa com duty zero e mantém a luz apagada até o primeiro DMA.
static void prepare_boot_backlight()
{
    // Carrega o nível baixo antes de selecionar a função GPIO e habilitar sua saída.
    ESP_ERROR_CHECK(gpio_set_level(EXAMPLE_PIN_LCD_BL, 0));
    gpio_config_t dark{};
    dark.pin_bit_mask = 1ULL << EXAMPLE_PIN_LCD_BL;
    dark.mode = GPIO_MODE_OUTPUT;
    dark.pull_up_en = GPIO_PULLUP_DISABLE;
    dark.pull_down_en = GPIO_PULLDOWN_DISABLE;
    dark.intr_type = GPIO_INTR_DISABLE;
    ESP_ERROR_CHECK(gpio_config(&dark));
    bsp_display_brightness_init();
    ESP_LOGI("tokibi_boot", "event=backlight_off gpio=%d uptime_us=%" PRId64,
             EXAMPLE_PIN_LCD_BL, esp_timer_get_time());
}

/// Copia a janela já girada na exportação para a faixa livre de SRAM.
/// @param[in] rect Janela física já validada, com dimensões em pixels.
/// @param[in] payload Bytes RGB565 com byte alto primeiro, válidos durante a cópia.
/// @return Estado da submissão. A faixa em voo só volta a ficar disponível no callback.
esp_err_t send_boot_rect(const BootRect &rect, const uint8_t *payload)
{
    std::memcpy(display.transport[display.next_buffer], payload, rect.width * rect.height * 2);
    return submit_transport(display, rect.x, rect.y, rect.width, rect.height, false, false);
}

/// Espera até 100 ms pela última faixa do quadro, preservando o semáforo para o próximo.
/// @return ESP_OK ao concluir ou ESP_ERR_TIMEOUT.
esp_err_t wait_boot_dma()
{
    if (xSemaphoreTake(display.available, pdMS_TO_TICKS(kDmaTimeoutMs)) != pdTRUE) return ESP_ERR_TIMEOUT;
    xSemaphoreGive(display.available);
    return ESP_OK;
}
#endif

/// Inicializa a placa e roda o perfil de boot ou a bancada interativa até o reset.
extern "C" void app_main()
{
#if TOKIBI_BOOT_ANIMATION
    prepare_boot_backlight();
#endif
    lv_init();
    initialize_display();
#if TOKIBI_BOOT_ANIMATION
    ESP_LOGI("tokibi_boot", "event=lcd_ready uptime_us=%" PRId64, esp_timer_get_time());
    const esp_err_t status = play_boot_scene();
    if (status != ESP_OK) {
        ESP_LOGE("tokibi_boot", "event=failed code=%s", esp_err_to_name(status));
        // O boot pode ter falhado com transferência em voo. O reset impede o reuso prematuro.
        ESP_ERROR_CHECK(status);
    }
#if !TOKIBI_HUB
    return;
#endif
#endif
    const auto bus = bsp_i2c_init();
    bsp_touch_init(bus, kWidth, kHeight, 1);
    touch_samples = xQueueCreate(1, sizeof(TouchSample));
    ESP_ERROR_CHECK(touch_samples ? ESP_OK : ESP_ERR_NO_MEM);
    ESP_ERROR_CHECK(xTaskCreatePinnedToCore(poll_touch, "touch_i2c", 4096, nullptr, 3, nullptr, 0)
                    == pdPASS ? ESP_OK : ESP_ERR_NO_MEM);
    static lv_indev_drv_t touch_driver;
    lv_indev_drv_init(&touch_driver);
    touch_driver.type = LV_INDEV_TYPE_POINTER;
    touch_driver.read_cb = read_touch;
    ESP_ERROR_CHECK(lv_indev_drv_register(&touch_driver) ? ESP_OK : ESP_ERR_NO_MEM);
#if TOKIBI_HUB
    start_dock_receiver();
#if TOKIBI_DECK
    open_agents_deck();
#else
    open_gadgets_hub();
#endif
    // O boot já drenou o DMA. Começa uma janela de medição só da interface.
    portENTER_CRITICAL(&display.stats_lock);
    display.stats = {};
    display.previous_frame_us = 0;
    portEXIT_CRITICAL(&display.stats_lock);
#else
    make_scene();
    bsp_display_brightness_init();
    bsp_display_set_brightness(65);
#endif
    ESP_LOGI(kTag, "mode=%s qspi_hz=%d stripe_bytes=%d", kMode, EXAMPLE_LCD_PIXEL_CLOCK_HZ, kStripeBytes);

    int64_t tick_time = esp_timer_get_time();
    int64_t report_time = tick_time;
    // Avança os temporizadores pela passagem real de tempo e agrega métricas a cada segundo.
    // A tarefa principal permanece neste laço até o reset.
    for (;;) {
        const int64_t now = esp_timer_get_time();
        const auto elapsed_ms = static_cast<uint32_t>((now - tick_time) / 1000);
        tick_time += elapsed_ms * 1000LL;
        lv_tick_inc(elapsed_ms);
        const auto delay_ms = lv_timer_handler();
        if (now - report_time >= 1000000) {
            report_stats(now - report_time);
            report_time = now;
        }
        vTaskDelay(pdMS_TO_TICKS(std::clamp<uint32_t>(delay_ms, 1, 5)));
    }
}
