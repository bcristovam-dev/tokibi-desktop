#include "dock_receiver.h"

#include <atomic>
#include <cstring>
#include <memory>

#include "cJSON.h"
#include "driver/usb_serial_jtag.h"
#include "driver/usb_serial_jtag_vfs.h"
#include "esp_err.h"
#include "esp_log.h"
#include "esp_rom_crc.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"

namespace {
constexpr const char *kTag = "tokibi_usb";
constexpr char kMagic[] = "TKB1";
constexpr size_t kHeaderSize = 19;
constexpr size_t kMaxPayload = 4096;
constexpr uint32_t kFullFrameBytes = 480 * 320 * 2;
constexpr int64_t kTimeoutUs = 800000;

/// Estado do enquadramento, mantido exclusivamente pela tarefa USB.
struct Receiver {
    uint8_t header[kHeaderSize];
    uint8_t payload[kMaxPayload + 1]; ///< O byte extra termina a string após o payload.
    size_t header_used;
    size_t payload_used;
    uint32_t payload_size;
    uint32_t discard; ///< Bytes restantes de um pacote legado RGB565 ignorado.
    uint32_t sequence;
    uint32_t accepted;
    uint32_t rejected;
    uint32_t legacy;
    uint32_t timeouts;
};

Receiver receiver{};
QueueHandle_t inbox;
std::atomic<DockReceiverState> state{DockReceiverState::Starting};

/// Lê dois bytes little endian sem exigir alinhamento.
/// @param[in] bytes Intervalo emprestado de pelo menos dois bytes.
uint16_t le16(const uint8_t *bytes)
{
    return bytes[0] | (bytes[1] << 8);
}

/// Lê quatro bytes little endian do cabeçalho.
/// @param[in] bytes Intervalo emprestado de pelo menos quatro bytes.
uint32_t le32(const uint8_t *bytes)
{
    return le16(bytes) | (static_cast<uint32_t>(le16(bytes + 2)) << 16);
}

/// Reinicia o enquadramento conservando os contadores de diagnóstico.
/// @param[in,out] rx Único leitor da conexão USB, pertencente à tarefa USB.
void reset_frame(Receiver &rx)
{
    rx.header_used = rx.payload_used = rx.payload_size = rx.discard = 0;
}

/// Limita a profundidade antes de entregar o JSON ao parser recursivo.
/// @param[in] bytes Payload emprestado, de 1 a 4096 bytes.
/// @param[in] count Comprimento exato do payload em bytes.
/// @return Falso quando há NUL, chave/colchete sem par ou mais de seis níveis.
bool bounded_json(const uint8_t *bytes, size_t count)
{
    char stack[6];
    size_t depth = 0;
    bool quoted = false, escaped = false;
    // Acompanha delimitadores até o último byte e ignora os que estão em strings.
    for (size_t i = 0; i < count; ++i) {
        const char c = static_cast<char>(bytes[i]);
        if (!c) return false;
        if (quoted) {
            if (escaped) escaped = false;
            else if (c == '\\') escaped = true;
            else if (c == '"') quoted = false;
        } else if (c == '"') {
            quoted = true;
        } else if (c == '{' || c == '[') {
            if (depth == sizeof(stack)) return false;
            stack[depth++] = c;
        } else if (c == '}' || c == ']') {
            if (!depth || stack[--depth] != (c == '}' ? '{' : '[')) return false;
        }
    }
    return depth == 0 && !quoted;
}

/// Mapeia uma letra latina com acento de dois bytes para a fonte compacta.
/// @param[in] tail Segundo byte da sequência UTF-8 iniciada por C3.
/// @return Caractere ASCII ou interrogação para letra fora do conjunto.
char fold_latin(uint8_t tail)
{
    constexpr char table[] = "AAAAAA?CEEEEIIIIDNOOOOO?OUUUUY?saaaaaa?ceeeeiiiidnooooo?ouuuuy?y";
    static_assert(sizeof(table) == 65);
    return tail >= 0x80 && tail <= 0xbf ? table[tail - 0x80] : '?';
}

/// Copia texto plano de um campo JSON para um buffer fixo com fonte ASCII.
/// @param[in] object Objeto JSON emprestado, válido durante a leitura.
/// @param[in] name Nome literal do campo.
/// @param[out] dest Buffer fixo do chamador, terminado em NUL no sucesso.
/// @return Falso quando o campo não é texto. O texto pode ser truncado.
template <size_t Capacity>
bool copy_text(const cJSON *object, const char *name, char (&dest)[Capacity])
{
    const auto *p = reinterpret_cast<const uint8_t *>(
        cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(object, name)));
    if (!p) return false;
    size_t written = 0;
    // Consome até o NUL ou o limite da tela, substituindo controles e acentos.
    while (*p && written + 1 < Capacity) {
        const auto c = *p++;
        if (c >= 32 && c <= 126) dest[written++] = static_cast<char>(c);
        else if (c < 32) dest[written++] = ' ';
        else if (c == 0xc3 && *p >= 0x80 && *p <= 0xbf) dest[written++] = fold_latin(*p++);
        else if (c >= 0xc0) dest[written++] = '?';
    }
    dest[written] = '\0';
    return true;
}

/// Lê uma porcentagem inteira dentro do contrato do Dock.
/// @param[in] object Objeto JSON emprestado.
/// @param[in] name Nome literal do campo.
/// @param[out] value Porcentagem de zero a cem preenchida no sucesso.
bool percent(const cJSON *object, const char *name, uint8_t &value)
{
    const auto *item = cJSON_GetObjectItemCaseSensitive(object, name);
    if (!cJSON_IsNumber(item) || item->valuedouble < 0 || item->valuedouble > 100 ||
        item->valuedouble != item->valueint) return false;
    value = static_cast<uint8_t>(item->valueint);
    return true;
}

/// Verifica a hora fixa recebida do PC antes de mostrá-la.
/// @param[in] clock String emprestada e terminada em NUL no buffer de seis bytes.
bool valid_clock(const char *clock)
{
    return std::strlen(clock) == 5 && clock[2] == ':' &&
        clock[0] >= '0' && clock[0] <= '2' && clock[1] >= '0' && clock[1] <= '9' &&
        (clock[0] != '2' || clock[1] <= '3') &&
        clock[3] >= '0' && clock[3] <= '5' && clock[4] >= '0' && clock[4] <= '9';
}

/// Valida o payload inteiro e publica um resumo somente quando todos os campos passam.
/// @param[in,out] rx Leitor com cabeçalho e payload completos. Atualiza a sequência.
/// @return Verdadeiro quando o snapshot foi publicado.
bool publish(Receiver &rx)
{
    if (esp_rom_crc32_le(0, rx.payload, rx.payload_size) != le32(rx.header + 15) ||
        !bounded_json(rx.payload, rx.payload_size)) return false;
    rx.payload[rx.payload_size] = 0;
    using Json = std::unique_ptr<cJSON, decltype(&cJSON_Delete)>;
    Json root(cJSON_ParseWithLengthOpts(reinterpret_cast<char *>(rx.payload),
                                        rx.payload_size + 1, nullptr, true), cJSON_Delete);
    DockSnapshot snapshot{};
    if (!cJSON_IsObject(root.get()) ||
        !copy_text(root.get(), "pageName", snapshot.page) ||
        !percent(root.get(), "cpuPercent", snapshot.cpu) ||
        !percent(root.get(), "memoryUsedPercent", snapshot.memory)) return false;
    const auto *clock = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(root.get(), "clock"));
    if (!clock || !valid_clock(clock)) return false;
    std::memcpy(snapshot.clock, clock, sizeof(snapshot.clock));
    const auto *widgets = cJSON_GetObjectItemCaseSensitive(root.get(), "widgets");
    const int count = cJSON_GetArraySize(widgets);
    if (!cJSON_IsArray(widgets) || count < 0 || count > 6) return false;
    // Preenche no máximo seis cartões e descarta o resumo inteiro se algum falhar.
    for (int i = 0; i < count; ++i) {
        const auto *widget = cJSON_GetArrayItem(widgets, i);
        if (!cJSON_IsObject(widget) || !copy_text(widget, "label", snapshot.cards[i].label) ||
            !copy_text(widget, "value", snapshot.cards[i].value)) return false;
    }
    snapshot.sequence = ++rx.sequence;
    snapshot.received_us = esp_timer_get_time();
    snapshot.outfit = rx.header[9];
    snapshot.count = count;
    return xQueueOverwrite(inbox, &snapshot) == pdPASS;
}

/// Consome um byte do fluxo, buscando a assinatura e respeitando os limites do cabeçalho.
/// @param[in,out] rx Receptor da tarefa USB, incluindo o pacote em montagem.
/// @param[in] byte Próximo octeto recebido pela porta.
void consume(Receiver &rx, uint8_t byte)
{
    if (rx.discard) {
        if (--rx.discard == 0) reset_frame(rx);
        return;
    }
    if (rx.header_used < kHeaderSize) {
        if (rx.header_used < 4 && byte != kMagic[rx.header_used]) {
            rx.header_used = byte == kMagic[0] ? 1 : 0;
            if (rx.header_used) rx.header[0] = byte;
            return;
        }
        rx.header[rx.header_used++] = byte;
        if (rx.header_used < kHeaderSize) return;
        const uint8_t type = rx.header[4];
        const uint32_t size = le32(rx.header + 11);
        if (le16(rx.header + 5) == 480 && le16(rx.header + 7) == 320) {
            if (type == 1 && size == kFullFrameBytes) {
                rx.discard = size;
                ++rx.legacy;
                return;
            }
            if (type == 3 && size && size <= kMaxPayload && rx.header[9] <= 3 && rx.header[10] <= 5) {
                rx.payload_size = size;
                return;
            }
        }
        ++rx.rejected;
        reset_frame(rx);
        return;
    }
    rx.payload[rx.payload_used++] = byte;
    if (rx.payload_used == rx.payload_size) {
        if (publish(rx)) ++rx.accepted;
        else ++rx.rejected;
        reset_frame(rx);
    }
}

/// Instala o driver USB no núcleo 0 e publica resumos sem chamar o LVGL.
/// @param[in] unused Parâmetro nulo exigido pelo FreeRTOS.
void receive_task(void *unused)
{
    (void)unused;
    usb_serial_jtag_driver_config_t cfg{.tx_buffer_size = 1024, .rx_buffer_size = 8192};
    const auto status = usb_serial_jtag_driver_install(&cfg);
    if (status != ESP_OK) {
        state.store(DockReceiverState::Unavailable);
        ESP_LOGW(kTag, "event=unavailable code=%s", esp_err_to_name(status));
        vTaskDelete(nullptr);
        return;
    }
    usb_serial_jtag_vfs_use_driver();
    state.store(DockReceiverState::Ready);
    ESP_LOGI(kTag, "event=rx_ready transport=usb max_bytes=%u", unsigned(kMaxPayload));
    uint8_t chunk[256];
    int64_t last_data = 0, last_log = 0;
    // Lê blocos curtos até o reset. Timeouts liberam o quadro incompleto.
    for (;;) {
        const int size = usb_serial_jtag_read_bytes(chunk, sizeof(chunk), pdMS_TO_TICKS(25));
        const auto now = esp_timer_get_time();
        if (receiver.header_used && now - last_data > kTimeoutUs) {
            ++receiver.timeouts;
            reset_frame(receiver);
        }
        if (size > 0) last_data = now;
        // Analisa somente os bytes devolvidos pelo driver nesta leitura.
        for (int i = 0; i < size; ++i) consume(receiver, chunk[i]);
        if (now - last_log >= 2000000 &&
            (receiver.accepted || receiver.rejected || receiver.legacy || receiver.timeouts)) {
            ESP_LOGI(kTag, "event=rx_summary seq=%u accepted=%u rejected=%u legacy=%u timeout=%u",
                     unsigned(receiver.sequence), unsigned(receiver.accepted), unsigned(receiver.rejected),
                     unsigned(receiver.legacy), unsigned(receiver.timeouts));
            receiver.accepted = receiver.rejected = receiver.legacy = receiver.timeouts = 0;
            last_log = now;
        }
        if (size > 0) vTaskDelay(1);
    }
}
}

/// Cria a fila de um elemento e a tarefa USB, sem interromper os módulos locais em falha.
void start_dock_receiver()
{
    inbox = xQueueCreate(1, sizeof(DockSnapshot));
    if (inbox && xTaskCreatePinnedToCore(receive_task, "dock_usb", 8192, nullptr, 3, nullptr, 0)
                    == pdPASS) return;
    if (inbox) vQueueDelete(inbox);
    inbox = nullptr;
    state.store(DockReceiverState::Unavailable);
    ESP_LOGW(kTag, "event=unavailable code=no_resources");
}

/// Retorna a disponibilidade publicada pela tarefa USB.
DockReceiverState dock_receiver_state()
{
    return state.load();
}

/// Consulta a fila sem bloquear, mantendo somente a versão mais recente.
/// @param[out] snapshot Recebe uma cópia completa do último resumo em caso de sucesso.
bool latest_dock_snapshot(DockSnapshot &snapshot)
{
    return inbox && xQueuePeek(inbox, &snapshot, 0) == pdPASS;
}
