#include "pet_screen.h"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "dock_receiver.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "nvs.h"
#include "nvs_flash.h"
#include "esp_partition.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "miniz.h"
#include "pet_core.h"

extern const uint8_t pet_lago_0_start[] asm("_binary_pet_lago_0_rgb565_start");
extern const uint8_t pet_lago_1_start[] asm("_binary_pet_lago_1_rgb565_start");
extern const uint8_t pet_lago_2_start[] asm("_binary_pet_lago_2_rgb565_start");
extern const uint8_t pet_ui_start[] asm("_binary_pet_ui_bin_start");
extern const uint8_t pet_ui_end[] asm("_binary_pet_ui_bin_end");

namespace {
constexpr const char *kTag = "tokibi_pet";
constexpr int kSrcW = 160, kSrcH = 107;           ///< Cenário em arte original (3x vira 480x321).
constexpr uint32_t kGoldLight = 0xF3D58A;
constexpr uint32_t kPetPartitionSubtype = 0x40;
constexpr size_t kMaxMap = 6u * 1024 * 1024;
constexpr size_t kFxOffset = 0x500000;   ///< Onde tools/flash_pet_pack.ps1 grava o bloodmoon.tkfx dentro da partição (depois do pacote da Succubus).
constexpr uint32_t kTickMs = 66;   ///< ~15 quadros por segundo; o quadro inteiro é pesado.

struct Ui {
    lv_obj_t *root{}, *canvas{}, *touch{}, *note{};
    lv_obj_t *labels[pet::kMaxLabels]{};
    pet::Label shown[pet::kMaxLabels]{};
    int shown_n{};
    uint16_t *fb{};
    uint16_t *bg[4]{};
    pet::Pet pet;
    bool ok{}, visible{};
    uint32_t revision{UINT32_MAX};
    uint32_t last_energy_ms{};
    uint32_t last_hello_ms{};   ///< Último "hello" enviado ao PC (a cada 3 s enquanto a placa anda sozinha).
    bool linked{};              ///< Ligada ao PC: o estado é dele (ele tem pelo menos o mesmo XP que a placa).
    int64_t cost_us{};
    int cost_n{};
    void (*go_lake)(){};
    uint8_t saved[pet::Pet::kSaveBytes]{};   ///< Último bloco gravado na flash.
    bool have_saved{};
    uint32_t save_ms{};
};

Ui ui;

constexpr const char *kNvsNs = "tokibi", *kNvsKey = "pet";
constexpr uint32_t kSaveEveryMs = 30000;   ///< No máximo uma gravação a cada 30 s (e só se o estado visível mudou).

/// Lê o estado gravado na NVS (se houver) e devolve à Succubus.
void restore_saved()
{
    esp_err_t e = nvs_flash_init();
    if (e == ESP_ERR_NVS_NO_FREE_PAGES || e == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        nvs_flash_erase();
        e = nvs_flash_init();
    }
    if (e != ESP_OK) { ESP_LOGW(kTag, "event=nvs_init_failed err=%d", int(e)); return; }
    nvs_handle_t h;
    if (nvs_open(kNvsNs, NVS_READONLY, &h) != ESP_OK) return;   // primeira vez: nada gravado
    uint8_t buf[pet::Pet::kSaveBytes];
    size_t n = sizeof buf;
    if (nvs_get_blob(h, kNvsKey, buf, &n) == ESP_OK && ui.pet.load(buf, n)) {
        std::memcpy(ui.saved, buf, sizeof buf);
        ui.have_saved = true;
        ESP_LOGI(kTag, "event=pet_restored");
    }
    nvs_close(h);
}

/// Grava o estado se mudou desde a última gravação (limitado por `kSaveEveryMs` para poupar a flash).
void save_if_changed(uint32_t now)
{
    if (now - ui.save_ms < kSaveEveryMs) return;
    ui.save_ms = now;
    uint8_t buf[pet::Pet::kSaveBytes];
    ui.pet.save(buf);
    if (ui.have_saved && std::memcmp(buf, ui.saved, pet::Pet::kSaveCore) == 0) return;
    nvs_handle_t h;
    if (nvs_open(kNvsNs, NVS_READWRITE, &h) != ESP_OK) return;
    if (nvs_set_blob(h, kNvsKey, buf, sizeof buf) == ESP_OK && nvs_commit(h) == ESP_OK) {
        std::memcpy(ui.saved, buf, sizeof buf);
        ui.have_saved = true;
    }
    nvs_close(h);
}

void *psram(size_t bytes)
{
    void *p = heap_caps_calloc(1, bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    return p ? p : heap_caps_calloc(1, bytes, MALLOC_CAP_8BIT);
}

/// Cenário 160x107 (RGB565 little-endian) ampliado 3x para 480x320, já com os bytes trocados do LVGL.
/// Com `dim`, mistura o tom azul-escuro do sono (o mesmo da prévia do app).
uint16_t *make_background(const uint8_t *src, bool dim)
{
    auto *out = static_cast<uint16_t *>(psram(size_t(pet::kW) * pet::kH * 2));
    if (!out) return nullptr;
    for (int y = 0; y < pet::kH; ++y) {
        const int sy = std::min(kSrcH - 1, y / 3);
        for (int x = 0; x < pet::kW; ++x) {
            const uint8_t *p = src + 2 * (sy * kSrcW + x / 3);
            uint16_t v = uint16_t(p[0] | p[1] << 8);
            if (dim) {
                const int r = (v >> 11) & 31, g = (v >> 5) & 63, b = v & 31;
                v = uint16_t(((r * 62 + 38) / 100) << 11 | ((g * 62 + 38) / 100) << 5 | ((b * 62 + 114) / 100));
            }
            out[y * pet::kW + x] = uint16_t((v << 8) | (v >> 8));
        }
    }
    return out;
}

const lv_font_t *font_for(int size)
{
    return size >= 28 ? &lv_font_montserrat_28 : size >= 20 ? &lv_font_montserrat_20 : &lv_font_montserrat_14;
}

/// Abre um bloco zlib dos efeitos (o tinfl é grande demais para a pilha, então fica na RAM interna só durante a chamada).
bool fx_inflate(const uint8_t *src, size_t n, uint8_t *dst, size_t cap)
{
    auto *dec = static_cast<tinfl_decompressor *>(heap_caps_calloc(1, sizeof(tinfl_decompressor), MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT));
    if (!dec) return false;
    tinfl_init(dec);
    size_t in = n, out = cap;
    const auto status = tinfl_decompress(dec, src, &in, dst, dst, &out, TINFL_FLAG_PARSE_ZLIB_HEADER | TINFL_FLAG_USING_NON_WRAPPING_OUTPUT_BUF);
    heap_caps_free(dec);
    return status == TINFL_STATUS_DONE && in == n && out == cap;
}
void *fx_alloc(size_t n) { return heap_caps_malloc(n, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT); }
void fx_free(void *p) { heap_caps_free(p); }

/// Mapeia a partição "pet" no espaço de endereços e abre o pacote da Succubus.
bool open_pack()
{
    const esp_partition_t *part = esp_partition_find_first(ESP_PARTITION_TYPE_DATA,
                                                           static_cast<esp_partition_subtype_t>(kPetPartitionSubtype), "pet");
    if (!part) {
        ESP_LOGW(kTag, "event=no_partition");
        return false;
    }
    const void *ptr = nullptr;
    esp_partition_mmap_handle_t handle{};
    const size_t size = std::min<size_t>(part->size, kMaxMap);
    if (esp_partition_mmap(part, 0, size, ESP_PARTITION_MMAP_DATA, &ptr, &handle) != ESP_OK) {
        ESP_LOGW(kTag, "event=mmap_failed");
        return false;
    }
    if (!ui.pet.init(static_cast<const uint8_t *>(ptr), size, true)) {
        ESP_LOGW(kTag, "event=pack_invalid");   // pacote antigo (sem as linhas de Ações) ou corrompido
        return false;
    }
    // Efeitos do Bloodmoon (opcionais): sem o bloodmoon.tkfx na flash ela patrulha só com as animações.
    if (size > kFxOffset) ui.pet.set_fx(static_cast<const uint8_t *>(ptr) + kFxOffset, size - kFxOffset, fx_inflate, fx_alloc, fx_free);
    ESP_LOGI(kTag, "event=fx_pack ok=%d", ui.pet.fx_ok() ? 1 : 0);
    return true;
}

/// Cenário pela hora do PC quando ele não manda a cena: alvorada de dia, entardecer ao fim da tarde, luar à noite.
int scene_for_hour(int hour)
{
    if (hour >= 19 || hour < 5) return 0;
    if (hour >= 17) return 1;
    return 2;
}

void send(pet::Command c)
{
    switch (c) {
    case pet::Command::Feed: dock_send_pet_command("feed", ui.pet.command_arg()); break;
    case pet::Command::Play: break;   // o Brincar é jogado aqui; só o fim dele ("game") vai ao PC
    case pet::Command::Sleep: dock_send_pet_command("sleep"); break;
    case pet::Command::Wake: dock_send_pet_command("wake"); break;
    case pet::Command::Pet: dock_send_pet_command("pet"); break;
    case pet::Command::GoLake:
        if (ui.go_lake) ui.go_lake();
        break;
    default: break;
    }
}

void on_touch(lv_event_t *)
{
    if (!ui.ok) return;
    lv_indev_t *indev = lv_indev_get_act();
    if (!indev) return;
    lv_point_t p{};
    lv_indev_get_point(indev, &p);
    send(ui.pet.touch(p.x, p.y));
}

/// Passa a lista de rótulos do motor para os rótulos LVGL, mexendo só no que mudou.
void sync_labels()
{
    const pet::Label *l = nullptr;
    const int n = ui.pet.labels(l);
    for (int i = 0; i < n; ++i) {
        pet::Label &old = ui.shown[i];
        lv_obj_t *o = ui.labels[i];
        const bool fresh = i >= ui.shown_n;
        if (fresh || old.size != l[i].size) lv_obj_set_style_text_font(o, font_for(l[i].size), 0);
        if (fresh || old.color != l[i].color) lv_obj_set_style_text_color(o, lv_color_hex(l[i].color), 0);
        if (fresh || old.align != l[i].align)
            lv_obj_set_style_text_align(o, l[i].align == 0 ? LV_TEXT_ALIGN_LEFT : l[i].align == 1 ? LV_TEXT_ALIGN_CENTER : LV_TEXT_ALIGN_RIGHT, 0);
        if (fresh || std::strcmp(old.text, l[i].text) != 0) lv_label_set_text(o, l[i].text);
        if (fresh || old.x != l[i].x || old.y != l[i].y || old.w != l[i].w || old.size != l[i].size || old.align != l[i].align) {
            const int w = l[i].w > 0 ? l[i].w : 200;
            const int lh = lv_font_get_line_height(font_for(l[i].size));
            const int x = l[i].align == 0 ? l[i].x : l[i].align == 1 ? l[i].x - w / 2 : l[i].x - w;
            lv_obj_set_width(o, w);
            lv_obj_set_pos(o, x, l[i].y - lh / 2);
        }
        if (fresh) lv_obj_clear_flag(o, LV_OBJ_FLAG_HIDDEN);
        old = l[i];
    }
    for (int i = n; i < ui.shown_n; ++i) lv_obj_add_flag(ui.labels[i], LV_OBJ_FLAG_HIDDEN);
    ui.shown_n = n;
}

void tick(lv_timer_t *)
{
    if (!ui.ok) return;
    const uint32_t now = lv_tick_get();
    // Estáticos: a pilha da tarefa do LVGL é pequena e estas estruturas são grandes.
    static PetState remote;
    static DockSnapshot snap;
    static AgentsState agents;
    remote = PetState{};
    // Uma só Succubus: com o PC mandando o estado, vale a de mais XP. Se a da placa tem mais, ela não se liga e avisa o PC
    // ("hello"); o app adota o estado dela e passa a mandar o mesmo XP, aí sim ela se liga. Roda também fora desta página.
    const bool raw_remote = latest_pet_state(remote);
    if (!raw_remote) {
        ui.linked = false;
        ui.revision = UINT32_MAX;   // ao religar, o estado do PC é aplicado de novo
    } else if (!ui.linked && remote.tokens >= ui.pet.state().tokens) {
        ui.linked = true;
    }
    if (!ui.linked && now - ui.last_hello_ms >= 3000) {
        ui.last_hello_ms = now;
        const pet::State &own = ui.pet.state();
        dock_send_pet_hello(own.tokens, own.hearts, own.joy, own.energy, own.coins, own.sleep);
    }
    if (!ui.visible) return;
    std::memset(&snap, 0, sizeof(snap));  // sem temporário de vários KB na pilha
    const bool have_snap = latest_dock_snapshot(snap);
    const bool have_remote = ui.linked;
    ui.pet.set_remote(have_remote);
    int game_score = 0;
    if (ui.pet.take_game_report(game_score)) dock_send_pet_command("game", game_score);
    if (have_remote) {
        if (remote.revision != ui.revision) {
            ui.revision = remote.revision;
            pet::State s;
            s.tokens = remote.tokens; s.hearts = remote.hearts; s.joy = remote.joy; s.energy = remote.energy;
            s.coins = remote.coins; s.ai = remote.ai; s.scene = remote.scene; s.sleep = remote.sleep != 0;
            s.last_day = ui.pet.state().last_day; s.streak = ui.pet.state().streak;   // o PC não manda a sequência
            ui.pet.set_state(s);
        }
    } else {
        // Sem o PC: estado de demonstração; a energia volta enquanto ela dorme e a cena segue a hora.
        pet::State s = ui.pet.state();
        bool changed = false;
        if (now - ui.last_energy_ms > 1000) {
            ui.last_energy_ms = now;
            if (s.sleep && s.energy < 100) { s.energy = uint8_t(std::min(100, s.energy + 6)); changed = true; }
        }
        if (have_snap) {
            const int scene = scene_for_hour(std::atoi(snap.clock));
            if (scene != s.scene) { s.scene = uint8_t(scene); changed = true; }
        }
        if (changed) ui.pet.set_state(s);
    }
    // Agentes: o chip e o balão seguem o quadro de agentes quando ele existe.
    agents = AgentsState{};
    if (latest_agents_state(agents)) {
        uint8_t err = 0;
        for (int i = 0; i < agents.count && i < 12; ++i) if (std::strcmp(agents.agents[i].status, "error") == 0) ++err;
        ui.pet.set_link(agents.waiting, agents.running, err);
        ui.pet.set_ai(agents.waiting ? 2 : err ? 3 : agents.running ? 1 : 0);
    } else {
        ui.pet.set_link(0, 0, 0);
    }
    ui.pet.tick(now);
    save_if_changed(now);
    if (ui.pet.can_skip_render()) return;   // painel aberto e nada mudou: não redesenha
    const int64_t t0 = esp_timer_get_time();
    ui.pet.render(ui.fb);
    sync_labels();
    lv_obj_invalidate(ui.canvas);
    // Cede a CPU: sem isso, um quadro lento deixa a tarefa ociosa sem rodar e o watchdog reinicia a placa.
    vTaskDelay(pdMS_TO_TICKS(5));
    ui.cost_us += esp_timer_get_time() - t0;
    if (++ui.cost_n >= 100) {
        ESP_LOGI(kTag, "event=render avg_ms=%d", static_cast<int>(ui.cost_us / ui.cost_n / 1000));
        ui.cost_us = 0;
        ui.cost_n = 0;
    }
}
}  // namespace

void pet_screen_build(lv_obj_t *parent)
{
    ui.root = lv_obj_create(parent);
    lv_obj_remove_style_all(ui.root);
    lv_obj_set_size(ui.root, pet::kW, pet::kH);
    lv_obj_set_pos(ui.root, 0, 0);
    lv_obj_clear_flag(ui.root, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_flag(ui.root, LV_OBJ_FLAG_HIDDEN);

    ui.fb = static_cast<uint16_t *>(psram(size_t(pet::kW) * pet::kH * 2));
    ui.bg[0] = make_background(pet_lago_0_start, false);
    ui.bg[1] = make_background(pet_lago_1_start, false);
    ui.bg[2] = make_background(pet_lago_2_start, false);
    ui.bg[3] = make_background(pet_lago_0_start, true);
    ui.ok = ui.fb && ui.bg[0] && ui.bg[1] && ui.bg[2] && ui.bg[3] && open_pack();

    ui.canvas = lv_canvas_create(ui.root);
    lv_obj_set_pos(ui.canvas, 0, 0);
    lv_obj_clear_flag(ui.canvas, LV_OBJ_FLAG_CLICKABLE);
    if (ui.fb) lv_canvas_set_buffer(ui.canvas, ui.fb, pet::kW, pet::kH, LV_IMG_CF_TRUE_COLOR);

    if (!ui.ok) {
        if (ui.fb) std::memset(ui.fb, 0, size_t(pet::kW) * pet::kH * 2);
        ui.note = lv_label_create(ui.root);
        lv_obj_set_width(ui.note, 400);
        lv_obj_set_pos(ui.note, 40, 120);
        lv_label_set_long_mode(ui.note, LV_LABEL_LONG_WRAP);
        lv_obj_set_style_text_color(ui.note, lv_color_hex(kGoldLight), 0);
        lv_obj_set_style_text_font(ui.note, &lv_font_montserrat_14, 0);
        lv_obj_set_style_text_align(ui.note, LV_TEXT_ALIGN_CENTER, 0);
        lv_label_set_text(ui.note, "Pacote do pet ausente ou antigo.\nRode tools/export_succubus_board.py e grave de novo na particao pet.");
        return;
    }
    ui.pet.set_backgrounds(ui.bg);
    ui.pet.set_ui_assets(pet_ui_start, static_cast<size_t>(pet_ui_end - pet_ui_start));
    ui.pet.set_state(pet::State{});
    restore_saved();

    // Um objeto transparente na tela toda recebe os toques; os rótulos ficam por cima e não são clicáveis.
    ui.touch = lv_obj_create(ui.root);
    lv_obj_remove_style_all(ui.touch);
    lv_obj_set_pos(ui.touch, 0, 0);
    lv_obj_set_size(ui.touch, pet::kW, pet::kH);
    lv_obj_add_flag(ui.touch, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(ui.touch, on_touch, LV_EVENT_CLICKED, nullptr);

    for (auto &o : ui.labels) {
        o = lv_label_create(ui.root);
        lv_label_set_long_mode(o, LV_LABEL_LONG_CLIP);
        lv_obj_clear_flag(o, LV_OBJ_FLAG_CLICKABLE);
        lv_obj_add_flag(o, LV_OBJ_FLAG_HIDDEN);
        lv_label_set_text(o, "");
    }
    lv_timer_create(tick, kTickMs, nullptr);
    ESP_LOGI(kTag, "event=pet_ready");
}

void pet_screen_show(bool on)
{
    if (!ui.root) return;
    ui.visible = on;
    if (on) lv_obj_clear_flag(ui.root, LV_OBJ_FLAG_HIDDEN);
    else lv_obj_add_flag(ui.root, LV_OBJ_FLAG_HIDDEN);
}

void pet_screen_on_go_lake(void (*callback)()) { ui.go_lake = callback; }
