#include "dock_receiver.h"

#include <atomic>
#include <cinttypes>
#include <cstdio>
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
    uint8_t kind;     ///< Tipo do pacote em montagem: 3 estado, 4 pedido, 5 encerramento.
    uint32_t sequence;
    uint32_t accepted;
    uint32_t rejected;
    uint32_t legacy;
    uint32_t timeouts;
};

Receiver receiver{};
QueueHandle_t inbox;
QueueHandle_t perm_inbox;
QueueHandle_t agents_inbox;
QueueHandle_t pet_inbox;
PetState pet_state{};  ///< Último estado do pet aceito; só a tarefa USB escreve.
std::atomic<int64_t> pet_rx_us{0};  ///< Quando o último pacote 0x07 chegou (mesmo repetido); o PC reenvia a cada ~1,5 s.
constexpr int64_t kPetLinkTimeoutUs = 15'000'000;  ///< Sem 0x07 por este tempo, o PC sumiu e a placa volta a andar sozinha.
AgentsState agents_state{};  ///< Último quadro de agentes aceito; só a tarefa USB escreve.
PermState perm{};  ///< Fila local mantida somente pela tarefa USB; a tela recebe cópias.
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

/// Lê um identificador de pedido enviado como número JSON.
/// @param[in] object Objeto JSON emprestado.
/// @param[out] id Identificador positivo preenchido no sucesso.
bool read_perm_id(const cJSON *object, uint64_t &id)
{
    const auto *item = cJSON_GetObjectItemCaseSensitive(object, "id");
    if (!cJSON_IsNumber(item) || item->valuedouble < 1 || item->valuedouble > 9e15) return false;
    id = static_cast<uint64_t>(item->valuedouble);
    return true;
}

/// Publica uma cópia da fila de pedidos para a tela.
void publish_perm_state()
{
    ++perm.revision;
    if (perm_inbox) xQueueOverwrite(perm_inbox, &perm);
}

/// Aceita um pedido novo (ou atualiza o existente) e publica a fila.
/// @param[in] root Objeto JSON do pacote 0x04, já validado quanto a CRC e profundidade.
/// @return Verdadeiro quando o pedido foi aceito.
bool publish_permission(const cJSON *root)
{
    PermRequest request{};
    if (!cJSON_IsObject(root) || !read_perm_id(root, request.id) ||
        !copy_text(root, "provider", request.provider) || !copy_text(root, "project", request.project) ||
        !copy_text(root, "tool", request.tool) || !copy_text(root, "summary", request.summary)) return false;
    const auto *wait = cJSON_GetObjectItemCaseSensitive(root, "wait");
    const int seconds = cJSON_IsNumber(wait) && wait->valueint >= 1 && wait->valueint <= 600 ? wait->valueint : 85;
    request.deadline_us = esp_timer_get_time() + int64_t(seconds) * 1000000;
    // Atualiza um pedido já conhecido em vez de duplicá-lo (o PC pode reenviar).
    for (uint8_t i = 0; i < perm.count; ++i) {
        if (perm.items[i].id == request.id) {
            perm.items[i] = request;
            publish_perm_state();
            return true;
        }
    }
    // Fila cheia: descarta o mais antigo; o PC já limita a seis pedidos simultâneos.
    if (perm.count == sizeof(perm.items) / sizeof(perm.items[0])) {
        std::memmove(&perm.items[0], &perm.items[1], sizeof(PermRequest) * (perm.count - 1));
        --perm.count;
    }
    perm.items[perm.count++] = request;
    publish_perm_state();
    return true;
}

/// Remove da fila o pedido encerrado pelo PC (respondido, expirado ou resolvido no terminal).
/// Quando o encerramento não veio de uma resposta deste deck, registra um aviso para a tela mostrar.
/// @param[in] root Objeto JSON do pacote 0x05.
/// @return Verdadeiro quando o pacote era válido, mesmo que o pedido já não existisse.
bool clear_permission(const cJSON *root)
{
    uint64_t id = 0;
    if (!cJSON_IsObject(root) || !read_perm_id(root, id)) return false;
    const char *reason = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(root, "reason"));
    for (uint8_t i = 0; i < perm.count; ++i) {
        if (perm.items[i].id != id) continue;
        PermNotice notice = PermNotice::None;
        if (reason && std::strcmp(reason, "answered") != 0) {
            if (std::strcmp(reason, "resolved_pc") == 0) notice = PermNotice::ResolvedPc;
            else if (std::strcmp(reason, "timeout") == 0) notice = PermNotice::Expired;
            else notice = PermNotice::Cancelled;
        }
        if (notice != PermNotice::None) {
            ++perm.notice_seq;
            perm.notice_kind = notice;
            std::memcpy(perm.notice_project, perm.items[i].project, sizeof(perm.notice_project));
            std::memcpy(perm.notice_tool, perm.items[i].tool, sizeof(perm.notice_tool));
        }
        std::memmove(&perm.items[i], &perm.items[i + 1], sizeof(PermRequest) * (perm.count - i - 1));
        --perm.count;
        publish_perm_state();
        break;
    }
    return true;
}

/// Lê um número inteiro opcional do JSON, limitado a [lo, hi]; devolve `fallback` se faltar ou não for número.
int bounded_int(const cJSON *object, const char *name, int lo, int hi, int fallback)
{
    const auto *item = cJSON_GetObjectItemCaseSensitive(object, name);
    if (!cJSON_IsNumber(item)) return fallback;
    const double v = item->valuedouble;
    return v < lo ? lo : v > hi ? hi : static_cast<int>(v);
}

/// Aceita o quadro de agentes (pacote 0x06). Descarta o quadro inteiro se algum campo obrigatório falhar.
/// @param[in] root Objeto JSON do pacote, já validado quanto a CRC e profundidade.
/// @return Verdadeiro quando o quadro foi aceito, mesmo que idêntico ao anterior.
bool publish_agents(const cJSON *root)
{
    if (!cJSON_IsObject(root)) return false;
    const auto *list = cJSON_GetObjectItemCaseSensitive(root, "a");
    const int count = cJSON_GetArraySize(list);
    if (!cJSON_IsArray(list) || count < 0 || count > 12) return false;
    AgentsState next{};
    for (int i = 0; i < count; ++i) {
        const auto *item = cJSON_GetArrayItem(list, i);
        DeckAgent &agent = next.agents[i];
        if (!cJSON_IsObject(item) || !copy_text(item, "n", agent.name) || !copy_text(item, "s", agent.status) ||
            !copy_text(item, "p", agent.pose)) return false;
        copy_text(item, "d", agent.doing);      // opcionais: ficam vazios se faltarem
        copy_text(item, "k", agent.provider);
        agent.level = static_cast<uint8_t>(bounded_int(item, "l", 0, 99, 12));
        agent.minutes = static_cast<uint16_t>(bounded_int(item, "m", 0, 9999, 0));
    }
    next.count = static_cast<uint8_t>(count);
    next.waiting = static_cast<uint8_t>(bounded_int(root, "w", 0, 12, 0));
    next.running = static_cast<uint8_t>(bounded_int(root, "r", 0, 12, 0));
    next.revision = agents_state.revision;
    // Só avisa a tela quando algo mudou; o PC reenvia o mesmo quadro a cada poucos segundos.
    if (agents_state.revision != 0 && std::memcmp(&next, &agents_state, sizeof(next)) == 0) return true;
    next.revision = agents_state.revision + 1;
    agents_state = next;
    if (agents_inbox) xQueueOverwrite(agents_inbox, &agents_state);
    return true;
}

/// Aceita o estado do pet (pacote 0x07): {"t":tokens,"h":0-4,"j":0-100,"e":0-100,"c":moedas,"a":0-3,"s":0-2,"z":0|1}.
/// @param[in] root Objeto JSON do pacote, já validado quanto a CRC e profundidade.
/// @return Verdadeiro quando o estado foi aceito, mesmo que idêntico ao anterior.
bool publish_pet(const cJSON *root)
{
    if (!cJSON_IsObject(root)) return false;
    const auto *tokens = cJSON_GetObjectItemCaseSensitive(root, "t");
    if (!cJSON_IsNumber(tokens)) return false;
    PetState next{};
    next.tokens = tokens->valuedouble < 0 ? 0 : tokens->valuedouble > 4e9 ? 4000000000u : static_cast<uint32_t>(tokens->valuedouble);
    next.hearts = static_cast<uint8_t>(bounded_int(root, "h", 0, 4, 3));
    next.joy = static_cast<uint8_t>(bounded_int(root, "j", 0, 100, 70));
    next.energy = static_cast<uint8_t>(bounded_int(root, "e", 0, 100, 80));
    next.coins = static_cast<uint16_t>(bounded_int(root, "c", 0, 999, 0));
    next.ai = static_cast<uint8_t>(bounded_int(root, "a", 0, 3, 0));
    next.scene = static_cast<uint8_t>(bounded_int(root, "s", 0, 2, 0));
    next.sleep = static_cast<uint8_t>(bounded_int(root, "z", 0, 1, 0));
    pet_rx_us.store(esp_timer_get_time());
    next.revision = pet_state.revision;
    if (pet_state.revision != 0 && std::memcmp(&next, &pet_state, sizeof(next)) == 0) return true;
    next.revision = pet_state.revision + 1;
    pet_state = next;
    if (pet_inbox) xQueueOverwrite(pet_inbox, &pet_state);
    return true;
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
    if (rx.kind == 4) return publish_permission(root.get());
    if (rx.kind == 5) return clear_permission(root.get());
    if (rx.kind == 6) return publish_agents(root.get());
    if (rx.kind == 7) return publish_pet(root.get());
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
            if ((type == 3 || type == 4 || type == 5 || type == 6 || type == 7) && size && size <= kMaxPayload &&
                rx.header[9] <= 3 && rx.header[10] <= 5) {
                rx.kind = type;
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
    perm_inbox = xQueueCreate(1, sizeof(PermState));
    agents_inbox = xQueueCreate(1, sizeof(AgentsState));
    pet_inbox = xQueueCreate(1, sizeof(PetState));
    if (inbox && perm_inbox && agents_inbox && pet_inbox && xTaskCreatePinnedToCore(receive_task, "dock_usb", 8192, nullptr, 3, nullptr, 0)
                    == pdPASS) return;
    if (inbox) vQueueDelete(inbox);
    if (perm_inbox) vQueueDelete(perm_inbox);
    if (agents_inbox) vQueueDelete(agents_inbox);
    if (pet_inbox) vQueueDelete(pet_inbox);
    pet_inbox = nullptr;
    inbox = nullptr;
    perm_inbox = nullptr;
    agents_inbox = nullptr;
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

/// Consulta a fila de pedidos sem bloquear.
/// @param[out] state Recebe uma cópia completa da fila em caso de sucesso.
bool latest_permission_state(PermState &state)
{
    return perm_inbox && xQueuePeek(perm_inbox, &state, 0) == pdPASS;
}

/// Consulta o quadro de agentes sem bloquear.
/// @param[out] state Recebe uma cópia completa do quadro em caso de sucesso.
bool latest_agents_state(AgentsState &state)
{
    return agents_inbox && xQueuePeek(agents_inbox, &state, 0) == pdPASS;
}

/// Consulta o estado do pet sem bloquear.
/// @param[out] state Recebe uma cópia completa do estado em caso de sucesso.
bool latest_pet_state(PetState &state)
{
    if (!pet_inbox || esp_timer_get_time() - pet_rx_us.load() > kPetLinkTimeoutUs) return false;
    return xQueuePeek(pet_inbox, &state, 0) == pdPASS;
}

/// Envia a decisão ao PC. O mesmo pacote pode ser reenviado: o PC ignora respostas repetidas.
/// @param[in] id Identificador do pedido.
/// @param[in] allow Verdadeiro para permitir uma vez.
bool dock_send_permission_answer(uint64_t id, bool allow)
{
    if (state.load() != DockReceiverState::Ready) return false;
    char payload[80];
    const int length = std::snprintf(payload, sizeof(payload), "{\"id\":%" PRIu64 ",\"decision\":\"%s\"}", id,
                                     allow ? "allow" : "deny");
    if (length <= 0 || length >= int(sizeof(payload))) return false;
    uint8_t packet[kHeaderSize + sizeof(payload)];
    std::memcpy(packet, kMagic, 4);
    packet[4] = 0x10;
    packet[5] = 480 & 0xff, packet[6] = 480 >> 8;
    packet[7] = 320 & 0xff, packet[8] = 320 >> 8;
    packet[9] = 0, packet[10] = 0;
    const uint32_t size = static_cast<uint32_t>(length);
    const uint32_t crc = esp_rom_crc32_le(0, reinterpret_cast<const uint8_t *>(payload), size);
    for (int i = 0; i < 4; ++i) {
        packet[11 + i] = (size >> (8 * i)) & 0xff;
        packet[15 + i] = (crc >> (8 * i)) & 0xff;
    }
    std::memcpy(packet + kHeaderSize, payload, size);
    const int total = static_cast<int>(kHeaderSize + size);
    return usb_serial_jtag_write_bytes(packet, total, pdMS_TO_TICKS(100)) == total;
}

/// Monta e envia um pacote TKB1 tipo 0x11 (placa -> PC) com o JSON dado.
/// @param[in] wait Quanto esperar o driver USB; 0 não bloqueia (usado no `hello`, que vai mesmo sem PC ligado).
static bool send_pet_payload(const char *payload, int length, TickType_t wait)
{
    if (state.load() != DockReceiverState::Ready || length <= 0 || length > 120) return false;
    uint8_t packet[kHeaderSize + 120];
    std::memcpy(packet, kMagic, 4);
    packet[4] = 0x11;
    packet[5] = 480 & 0xff, packet[6] = 480 >> 8;
    packet[7] = 320 & 0xff, packet[8] = 320 >> 8;
    packet[9] = 0, packet[10] = 0;
    const uint32_t size = static_cast<uint32_t>(length);
    const uint32_t crc = esp_rom_crc32_le(0, reinterpret_cast<const uint8_t *>(payload), size);
    for (int i = 0; i < 4; ++i) {
        packet[11 + i] = (size >> (8 * i)) & 0xff;
        packet[15 + i] = (crc >> (8 * i)) & 0xff;
    }
    std::memcpy(packet + kHeaderSize, payload, size);
    const int total = static_cast<int>(kHeaderSize + size);
    return usb_serial_jtag_write_bytes(packet, total, wait) == total;
}

/// Envia ao PC um toque no pet (ou o fim do Brincar). O PC é quem decide o resultado e devolve o estado novo (pacote 0x07).
/// @param[in] command Texto curto ASCII: feed, play, sleep, wake, pet ou game.
/// @param[in] arg Índice da comida em "feed", pontos em "game"; negativo = sem argumento.
bool dock_send_pet_command(const char *command, int arg)
{
    if (!command) return false;
    char payload[48];
    const int length = arg >= 0 ? std::snprintf(payload, sizeof(payload), "{\"cmd\":\"%.12s\",\"arg\":%d}", command, arg % 100000)
                                : std::snprintf(payload, sizeof(payload), "{\"cmd\":\"%.12s\"}", command);
    if (length <= 0 || length >= int(sizeof(payload))) return false;
    return send_pet_payload(payload, length, pdMS_TO_TICKS(100));
}

/// Avisa o PC do estado da Succubus da placa enquanto ela anda sozinha, para o app decidir qual vale (a de mais XP).
bool dock_send_pet_hello(uint32_t tokens, uint8_t hearts, uint8_t joy, uint8_t energy, uint16_t coins, bool sleep)
{
    char payload[96];
    const int length = std::snprintf(payload, sizeof(payload),
                                     "{\"cmd\":\"hello\",\"t\":%" PRIu32 ",\"h\":%u,\"j\":%u,\"e\":%u,\"c\":%u,\"z\":%u}", tokens,
                                     unsigned(hearts), unsigned(joy), unsigned(energy), unsigned(coins), sleep ? 1u : 0u);
    if (length <= 0 || length >= int(sizeof(payload))) return false;
    return send_pet_payload(payload, length, 0);
}
