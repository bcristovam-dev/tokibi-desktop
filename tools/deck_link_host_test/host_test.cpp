#include <cstdint>
#include <string>
#include <cstddef>
#include "freertos/FreeRTOS.h"
#include "driver/usb_serial_jtag.h"
#include <cassert>
#include <cstdio>
#include <vector>
#include <fstream>
#include <iterator>
int64_t fake_now_us = 1000000;
std::vector<uint8_t> tx_log;
int usb_serial_jtag_write_bytes(const void *src, size_t size, TickType_t) { auto *p=(const uint8_t*)src; tx_log.insert(tx_log.end(), p, p+size); return (int)size; }
int usb_serial_jtag_read_bytes(void*, uint32_t, TickType_t){ return 0; }
int usb_serial_jtag_driver_install(usb_serial_jtag_driver_config_t*){ return 0; }
#include "../../firmware/tokibi-gadgets-es3c35p/main/dock_receiver.cpp"

static std::vector<uint8_t> load(const char *path){ std::ifstream f(path, std::ios::binary); return std::vector<uint8_t>(std::istreambuf_iterator<char>(f), {}); }
static void feed(const std::vector<uint8_t> &b){ for (auto c : b) consume(receiver, c); }

int main() {
    start_dock_receiver();   // cria as filas (tarefa USB é stub)
    PermState st{};
    assert(!latest_permission_state(st));
    // log de texto antes do pacote não pode quebrar o enquadramento
    const char *noise = "I (12) tokibi_usb: event=rx_ready\r\n";
    for (const char *c = noise; *c; ++c) consume(receiver, (uint8_t)*c);
    feed(load("/tmp/tokibi_deck_link/req7.bin"));
    assert(latest_permission_state(st));
    printf("count=%u id=%llu provider=%s project=%s tool=%s summary=%s\n", st.count, (unsigned long long)st.items[0].id, st.items[0].provider, st.items[0].project, st.items[0].tool, st.items[0].summary);
    assert(st.count == 1 && st.items[0].id == 7);
    assert(std::string(st.items[0].tool) == "Bash");
    assert(st.items[0].deadline_us == 1000000 + 85LL*1000000);
    feed(load("/tmp/tokibi_deck_link/req8.bin"));
    feed(load("/tmp/tokibi_deck_link/req7.bin")); // duplicado: atualiza, não duplica
    latest_permission_state(st);
    assert(st.count == 2 && st.items[1].id == 8);
    // resposta do deck -> bytes para o Rust
    state.store(DockReceiverState::Ready);
    assert(dock_send_permission_answer(7, true));
    assert(dock_send_permission_answer(8, false));
    { std::ofstream o("/tmp/tokibi_deck_link/tx.bin", std::ios::binary); o.write((const char*)tx_log.data(), tx_log.size()); }
    feed(load("/tmp/tokibi_deck_link/clear7.bin"));
    latest_permission_state(st);
    assert(st.count == 1 && st.items[0].id == 8);
    assert(st.notice_seq == 0);  // "answered" (resposta do próprio deck) não gera aviso
    // PC encerra o pedido 8 porque o usuário respondeu no terminal: o deck precisa ser avisado
    feed(load("/tmp/tokibi_deck_link/clear8pc.bin"));
    latest_permission_state(st);
    assert(st.count == 0 && st.notice_seq == 1 && st.notice_kind == PermNotice::ResolvedPc);
    assert(std::string(st.notice_project) == "api" && std::string(st.notice_tool) == "Write");
    // pedido que expira
    feed(load("/tmp/tokibi_deck_link/req9.bin"));
    feed(load("/tmp/tokibi_deck_link/clear9.bin"));
    latest_permission_state(st);
    assert(st.count == 0 && st.notice_seq == 2 && st.notice_kind == PermNotice::Expired);
    // limpar um pedido que já não existe não gera aviso
    feed(load("/tmp/tokibi_deck_link/clear9.bin"));
    latest_permission_state(st);
    assert(st.notice_seq == 2);
    feed(load("/tmp/tokibi_deck_link/req7.bin"));  // volta a ter 1 pedido para o teste do pacote corrompido
    // pacote corrompido é rejeitado e não afeta a fila
    auto bad = load("/tmp/tokibi_deck_link/req7.bin"); bad[bad.size()-3] ^= 0x55; feed(bad);
    latest_permission_state(st);
    assert(st.count == 1);
    // pacote de estado (tipo 3) continua funcionando
    feed(load("/tmp/tokibi_deck_link/state.bin"));
    DockSnapshot snap{};
    assert(latest_dock_snapshot(snap) && snap.count == 1 && std::string(snap.page) == "Principal");
    // quadro de agentes (tipo 6): ordem wait > work > done; nome só ASCII; contadores
    AgentsState ag{};
    assert(!latest_agents_state(ag));
    feed(load("/tmp/tokibi_deck_link/agents.bin"));
    assert(latest_agents_state(ag));
    printf("agents=%u waiting=%u running=%u first=%s/%s/%s second=%s third=%s\n", ag.count, ag.waiting, ag.running,
           ag.agents[0].name, ag.agents[0].status, ag.agents[0].pose, ag.agents[1].name, ag.agents[2].name);
    assert(ag.count == 3 && ag.waiting == 1 && ag.running == 1);
    assert(std::string(ag.agents[0].name) == "tokibi-desktop" && std::string(ag.agents[0].status) == "wait");
    assert(std::string(ag.agents[1].status) == "done" && std::string(ag.agents[2].status) == "work");  // ordem: wait > error > done > work > idle
    assert(ag.agents[0].level == 12 && std::string(ag.agents[0].provider) == "claude");
    const uint32_t rev = ag.revision;
    feed(load("/tmp/tokibi_deck_link/agents.bin"));   // mesmo conteúdo: revisão não muda
    latest_agents_state(ag);
    assert(ag.revision == rev);
    auto badag = load("/tmp/tokibi_deck_link/agents.bin"); badag[badag.size()-2] ^= 0x33; feed(badag);
    latest_agents_state(ag);
    assert(ag.count == 3 && ag.revision == rev);       // corrompido é rejeitado
    printf("FIRMWARE HOST TEST OK (tx=%zu bytes)\n", tx_log.size());
    return 0;
}
