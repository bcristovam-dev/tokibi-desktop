#include "boot_scene.h"

#include <algorithm>
#include <cstring>
#include <inttypes.h>
#include <memory>

#include "bsp_display.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "miniz.h"

extern const uint8_t boot_start[] asm("_binary_tokibi_boot_tkb_start");
extern const uint8_t boot_end[] asm("_binary_tokibi_boot_tkb_end");

namespace {
constexpr const char *kTag = "tokibi_boot";
constexpr int kPanelWidth = 320;
constexpr int kPanelHeight = 480;
constexpr size_t kMaxRegions = 30;
constexpr size_t kMaxRegionPixels = 7680;
/// Limite de quadros do pacote. A contagem real vem do cabeçalho: 48 no boot do mago e 80 no da Succubus.
constexpr size_t kMaxFrames = 96;
constexpr size_t kFrameMs = 80;
constexpr size_t kMaxRaw = kPanelWidth * kPanelHeight * 2 + kMaxRegions * 8;

/// Intervalo emprestado e somente de leitura, consumido da frente pelo decodificador.
struct Bytes {
    const uint8_t *data;
    size_t size;
};

/// Evidência de um quadro lógico, coletada após descompactação e conclusão do DMA.
struct FrameMetrics {
    uint32_t render_us;
    uint32_t decode_us;
    uint32_t gap_us;
    uint32_t bytes;
};

/// Consome n bytes apenas se a região ainda os contiver.
/// @param[in,out] bytes Vista emprestada e avançada no sucesso.
/// @param[in] n Quantidade em bytes. Pode ser zero.
/// @return Primeiro byte emprestado ou nulo se o pedido exceder o intervalo.
const uint8_t *take(Bytes &bytes, size_t n)
{
    if (n > bytes.size) return nullptr;
    const auto *data = bytes.data;
    bytes.data += n;
    bytes.size -= n;
    return data;
}

/// Lê o inteiro little-endian do pacote sem depender de alinhamento.
/// @param[in] p Ponteiro emprestado para dois bytes já validados pelo chamador.
uint16_t read16(const uint8_t *p)
{
    return static_cast<uint16_t>(p[0] | (p[1] << 8));
}

/// Lê o tamanho little-endian de uma seção do pacote.
/// @param[in] p Ponteiro emprestado para quatro bytes já validados pelo chamador.
uint32_t read32(const uint8_t *p)
{
    return read16(p) | (static_cast<uint32_t>(read16(p + 2)) << 16);
}

/// Envia as regiões de um quadro em retrato e espera a confirmação do último DMA.
/// @param[in] decoded Região emprestada do buffer de descompactação.
/// @param[in] count Quantidade de regiões declaradas, de zero a 30.
/// @param[out] transferred Recebe os bytes RGB565 enfileirados neste quadro.
/// @return Erro para dimensões, comprimento, submissão ou espera inválidos.
esp_err_t show_frame(Bytes decoded, size_t count, uint32_t &transferred)
{
    // Percorre as regiões declaradas, validando limites e dados até consumir o quadro.
    for (size_t i = 0; i < count; ++i) {
        const auto *window = take(decoded, 8);
        if (!window) return ESP_ERR_INVALID_SIZE;
        const BootRect rect{read16(window), read16(window + 2),
                            read16(window + 4), read16(window + 6)};
        if (!rect.width || !rect.height ||
            ((rect.x | rect.y | rect.width | rect.height) & 3) != 0 ||
            rect.x + rect.width > kPanelWidth || rect.y + rect.height > kPanelHeight ||
            static_cast<size_t>(rect.width) * rect.height > kMaxRegionPixels) {
            return ESP_ERR_INVALID_SIZE;
        }
        const size_t size = rect.width * rect.height * 2;
        const auto *pixels = take(decoded, size);
        if (!pixels) return ESP_ERR_INVALID_SIZE;
        const esp_err_t status = send_boot_rect(rect, pixels);
        if (status != ESP_OK) return status;
        transferred += size;
    }
    if (decoded.size) return ESP_ERR_INVALID_SIZE;
    return wait_boot_dma();
}

/// Aguarda o relógio monotônico alcançar o próximo prazo da animação.
/// @param[in] deadline_us Prazo absoluto em microssegundos do esp_timer.
void wait_until(int64_t deadline_us)
{
    // Cede a CPU até o prazo; relê o relógio para absorver arredondamento do tick.
    while (const int64_t remaining = deadline_us - esp_timer_get_time()) {
        if (remaining <= 0) break;
        vTaskDelay(pdMS_TO_TICKS((remaining + 999) / 1000));
    }
}
}

/// Reproduz as exposições do pacote embutido. Libera o buffer e o estado do
/// descompactador ao retornar, preservando o último quadro no LCD no sucesso.
/// @return ESP_OK após o último DMA, ou o código de falha de pacote, memória ou LCD.
esp_err_t play_boot_scene()
{
    Bytes source{boot_start, static_cast<size_t>(boot_end - boot_start)};
    const auto *header = take(source, 16);
    if (!header || std::memcmp(header, "TKBBOOT1", 8) ||
        read16(header + 8) != kPanelWidth || read16(header + 10) != kPanelHeight ||
        !read16(header + 12) || read16(header + 12) > kMaxFrames || read16(header + 14) != 0) {
        return ESP_ERR_INVALID_VERSION;
    }
    const size_t frame_count = read16(header + 12);
    using Buffer = std::unique_ptr<uint8_t, decltype(&heap_caps_free)>;
    Buffer raw{static_cast<uint8_t *>(heap_caps_malloc(kMaxRaw, MALLOC_CAP_SPIRAM)), heap_caps_free};
    using Decoder = std::unique_ptr<tinfl_decompressor, decltype(&heap_caps_free)>;
    Decoder decoder{static_cast<tinfl_decompressor *>(
        heap_caps_calloc(1, sizeof(tinfl_decompressor), MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT)), heap_caps_free};
    if (!raw || !decoder) return ESP_ERR_NO_MEM;

    FrameMetrics metrics[kMaxFrames]{};
    uint32_t missed_deadlines = 0;
    int64_t visible_start = 0;
    int64_t due = 0;
    int64_t last_complete = 0;
    ESP_LOGI(kTag, "event=start frames=%u planned_ms=%u", unsigned(frame_count), unsigned(frame_count * kFrameMs));
    // Reproduz cada quadro na ordem do pacote, mantém os 80 ms autorais e para no último.
    for (size_t i = 0; i < frame_count; ++i) {
        if (i) wait_until(due);
        const int64_t started = esp_timer_get_time();
        const auto *frame = take(source, 12);
        if (!frame) return ESP_ERR_INVALID_SIZE;
        const size_t duration = read16(frame);
        const size_t regions = read16(frame + 2);
        const size_t raw_size = read32(frame + 4);
        const size_t packed_size = read32(frame + 8);
        const auto *packed = take(source, packed_size);
        if (duration != kFrameMs || regions > kMaxRegions || raw_size > kMaxRaw || !packed ||
            (regions == 0 ? raw_size || packed_size : !raw_size || !packed_size) ||
            (i == 0 && regions == 0)) {
            return ESP_ERR_INVALID_SIZE;
        }
        if (regions) {
            size_t in = packed_size;
            size_t out = raw_size;
            tinfl_init(decoder.get());
            const auto status = tinfl_decompress(decoder.get(), packed, &in, raw.get(), raw.get(), &out,
                TINFL_FLAG_PARSE_ZLIB_HEADER | TINFL_FLAG_USING_NON_WRAPPING_OUTPUT_BUF);
            if (status != TINFL_STATUS_DONE || in != packed_size || out != raw_size) {
                return ESP_ERR_INVALID_CRC;
            }
        }
        metrics[i].decode_us = esp_timer_get_time() - started;
        const auto status = show_frame({raw.get(), raw_size}, regions, metrics[i].bytes);
        if (status != ESP_OK) return status;
        const int64_t complete = esp_timer_get_time();
        metrics[i].render_us = complete - started;
        if (i == 0) {
            if (metrics[i].bytes != kPanelWidth * kPanelHeight * 2) return ESP_ERR_INVALID_SIZE;
            bsp_display_set_brightness(65);
            visible_start = esp_timer_get_time();
            due = visible_start;
            ESP_LOGI(kTag, "event=backlight_on first_dma_us=%" PRId64 " uptime_us=%" PRId64,
                     complete, visible_start);
        } else {
            metrics[i].gap_us = complete - last_complete;
        }
        last_complete = complete;
        due += duration * 1000;
        missed_deadlines += complete > due;
    }
    if (source.size) return ESP_ERR_INVALID_SIZE;
    wait_until(due);
    const auto elapsed_ms = static_cast<unsigned>((esp_timer_get_time() - visible_start) / 1000);
    uint32_t max_render = 0, total_bytes = 0, max_gap = 0;
    // Imprime os dados já coletados depois da animação para que a serial não altere a cadência.
    for (size_t i = 0; i < frame_count; ++i) {
        const auto &m = metrics[i];
        max_render = std::max(max_render, m.render_us);
        max_gap = std::max(max_gap, m.gap_us);
        total_bytes += m.bytes;
        ESP_LOGI(kTag, "frame=%u render_us=%u decode_us=%u gap_us=%u bytes=%u",
                 unsigned(i), unsigned(m.render_us), unsigned(m.decode_us), unsigned(m.gap_us), unsigned(m.bytes));
    }
    ESP_LOGI(kTag, "event=complete frames=%u elapsed_ms=%u max_render_us=%u max_gap_us=%u late=%u bytes=%u",
             unsigned(frame_count), elapsed_ms, unsigned(max_render), unsigned(max_gap),
             unsigned(missed_deadlines), unsigned(total_bytes));
    return ESP_OK;
}
