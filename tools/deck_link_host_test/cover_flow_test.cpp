// Simula o envio da capa (25 KB) pela USB até o `receive_task` real, com o buffer do ESP-IDF 5.4.5:
// quando ele enche, o driver descarta os bytes sem avisar.
#include <algorithm>
#include <cassert>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <deque>
#include <vector>
#include "freertos/FreeRTOS.h"
#include "driver/usb_serial_jtag.h"

int64_t fake_now_us = 1000000;

namespace sim {
struct Finished {};
std::deque<uint8_t> ring;          ///< Buffer de recepção do driver.
size_t capacity;                   ///< Tamanho pedido pelo firmware ao instalar o driver.
std::vector<uint8_t> wire;         ///< Bytes que o PC vai enviar.
size_t sent, dropped, burst;       ///< `burst`: bytes por escrita do PC; 0 envia tudo de uma vez.
double rate, credit;               ///< Velocidade da USB em bytes por microssegundo.
int64_t pause_us, blocked_until, stall_at, stall_us;

/// Avança o relógio em `us`, entregando ao buffer o que a USB transporta nesse tempo.
void advance(int64_t us)
{
    for (int64_t i = 0; i < us; ++i) {
        ++fake_now_us;
        if (sent >= wire.size() || fake_now_us < blocked_until) continue;
        credit += rate;
        while (credit >= 1 && sent < wire.size()) {
            credit -= 1;
            if (ring.size() < capacity) ring.push_back(wire[sent]); else ++dropped;
            ++sent;
            if (burst && sent % burst == 0) { blocked_until = fake_now_us + pause_us; break; }
        }
    }
}
}  // namespace sim

int usb_serial_jtag_write_bytes(const void *, size_t size, TickType_t) { return static_cast<int>(size); }
int usb_serial_jtag_driver_install(usb_serial_jtag_driver_config_t *cfg) { sim::capacity = cfg->rx_buffer_size; return 0; }
int usb_serial_jtag_read_bytes(void *dst, uint32_t size, TickType_t ticks)
{
    // Uma parada da tarefa (outra tarefa ocupando o núcleo) acontece uma vez, no meio da capa.
    if (sim::stall_us && sim::sent >= static_cast<size_t>(sim::stall_at)) {
        const int64_t stall = sim::stall_us;
        sim::stall_us = 0;
        fake_now_us += stall;  // a USB também espera: nada chega nem se perde durante a parada
        sim::ring.push_back(sim::wire[sim::sent++]);
    }
    for (int64_t waited = 0; sim::ring.empty() && waited < static_cast<int64_t>(ticks) * 1000; waited += 50) sim::advance(50);
    if (sim::ring.empty()) {
        if (sim::sent >= sim::wire.size()) throw sim::Finished{};
        return 0;
    }
    const size_t count = std::min<size_t>(size, sim::ring.size());
    std::copy_n(sim::ring.begin(), count, static_cast<uint8_t *>(dst));
    sim::ring.erase(sim::ring.begin(), sim::ring.begin() + count);
    return static_cast<int>(count);
}

#define vTaskDelay stub_task_delay
#include "freertos/task.h"
#undef vTaskDelay
inline void vTaskDelay(TickType_t ticks) { sim::advance(ticks * 1000 - fake_now_us % 1000); }
#ifndef RECEIVER
#define RECEIVER "../../firmware/tokibi-gadgets-es3c35p/main/dock_receiver.cpp"
#endif
#include RECEIVER

/// Envia uma capa e informa se ela chegou inteira à tela.
/// @param kbps Velocidade da USB em KB/s. @param burst Bytes por escrita; 0 desliga o ritmo.
/// @param pause_us Espera entre escritas. @param stall_us Parada da tarefa no meio da capa.
bool deliver(int kbps, size_t burst = 0, int64_t pause_us = 0, int64_t stall_us = 0)
{
    static uint32_t id = 0;
    ++id;
    std::vector<uint8_t> payload(kCoverBytes);
    std::memcpy(payload.data(), &id, 4);
    for (size_t i = 4; i < payload.size(); ++i) payload[i] = static_cast<uint8_t>(i * 31 + id);
    const uint32_t size = payload.size(), crc = esp_rom_crc32_le(0, payload.data(), size);
    // Antes da capa seguem o estado e os agentes; aqui, texto que o receptor ignora, do mesmo tamanho.
    sim::wire.assign(1500, '.');
    const uint8_t head[11] = {'T', 'K', 'B', '1', 8, 0xE0, 1, 0x40, 1, 0, 0};
    sim::wire.insert(sim::wire.end(), head, head + 11);
    const auto *raw = reinterpret_cast<const uint8_t *>(&size);
    sim::wire.insert(sim::wire.end(), raw, raw + 4);
    raw = reinterpret_cast<const uint8_t *>(&crc);
    sim::wire.insert(sim::wire.end(), raw, raw + 4);
    sim::wire.insert(sim::wire.end(), payload.begin(), payload.end());
    sim::ring.clear();
    sim::sent = sim::dropped = 0;
    sim::credit = 0;
    sim::rate = kbps * 1024 / 1e6;
    sim::burst = burst;
    sim::pause_us = pause_us;
    sim::blocked_until = 0;
    sim::stall_us = stall_us;
    sim::stall_at = 12000;
    reset_frame(receiver);
    try { receive_task(nullptr); } catch (const sim::Finished &) {}
    return cover_ready_id == id;
}

int main()
{
    start_dock_receiver();
    int failures = 0;
    const auto show = [&](const char *name, bool ok) { printf("%-46s %s (perdidos %zu)\n", name, ok ? "chegou" : "PERDIDA", sim::dropped); failures += !ok; };
    // Percorre velocidades reais da USB Full Speed, sem e com o ritmo do PC.
    for (int kbps : {200, 300, 400, 500, 700, 900, 1100}) {
        char name[64];
        std::snprintf(name, sizeof name, "direto, %d KB/s", kbps);
        show(name, deliver(kbps));
    }
    for (int kbps : {500, 700, 1100}) {
        char name[64];
        std::snprintf(name, sizeof name, "ritmo do PC (12 KiB + 10 ms), %d KB/s", kbps);
        show(name, deliver(kbps, 12288, 10000));
    }
    show("tarefa parada por 1 s, com a USB esperando", deliver(200, 0, 0, 1000000));
    // O PC parou de enviar no meio da capa. O quadro vence no prazo, mesmo que novos bytes cheguem durante a espera da leitura.
    const bool expired = !deliver(700, 12000, 810000);
    printf("%-46s %s\n", "envio interrompido por 810 ms", expired ? "descartado" : "JUNTOU DOIS ENVIOS");
    failures += !expired;
    printf("falhas=%d\n", failures);
    return failures ? 1 : 0;
}
