#include "deck_screen.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "bsp_display.h"
#include "deck_art.h"
#include "deck_board.h"
#include "tk_fonts.h"
#include "dock_receiver.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "lvgl.h"
#include "pet_screen.h"

extern const uint8_t deck_scene_dusk_start[] asm("_binary_deck_scene_dusk_bin_start");
extern const uint8_t deck_scene_dusk_end[] asm("_binary_deck_scene_dusk_bin_end");
extern const uint8_t deck_scene_night_start[] asm("_binary_deck_scene_night_bin_start");
extern const uint8_t deck_scene_night_end[] asm("_binary_deck_scene_night_bin_end");

namespace {
constexpr const char *kTag = "tokibi_deck";
constexpr int64_t kSecond = 1000000;
constexpr int64_t kHoldUs = 600000;               ///< Tempo de segurar para permitir.
constexpr int64_t kPermRetryUs = 1500000;         ///< Reenvia a resposta se o PC não encerrou o pedido.
constexpr int64_t kPermBarUs = 85 * kSecond;      ///< Janela só para a barra de tempo; o PC decide a expiração.
constexpr int64_t kNoticeUs = 5000000;            ///< Quanto tempo a faixa de aviso fica na tela.
constexpr int64_t kLinkLostUs = 10 * kSecond;     ///< Sem pacote do PC por este tempo = "Sem o computador".
constexpr int64_t kDropUs = 7 * kSecond;          ///< Painel do agente fecha sozinho.
constexpr int kSlots = 8;                         ///< Barcos por página da Enseada.
constexpr int kBoatScale = 3;                     ///< 69×54 px por Diabrete no barco.
constexpr int kDeckCards = 12;                    ///< Máximo de Diabretes no baralho da permissão.
constexpr int kBoatW = 112, kBoatH = 112, kBoatOy = 14;

// Paleta da prévia v14.
constexpr uint32_t kBg = 0x08090B, kPanel = 0x0D0B10, kLine = 0x3A3328, kText = 0xF1E3C4, kMute = 0x9C9176;
constexpr uint32_t kGold = 0xD9A441, kGoldLight = 0xF3D58A, kGoldBg = 0x2A2117, kGoldLine = 0x7A603D;
constexpr uint32_t kEmerald = 0x35D07F, kSea = 0x7FD8C4, kBad = 0xFF9D90, kBadBg = 0x2B1A1E;

/// Coordenadas dos barcos em % da tela (LCD_SPOTS.es3 da prévia v14).
constexpr int kSpots[kSlots][2] = {{13, 33}, {38, 40}, {63, 37}, {87, 40}, {15, 66}, {39, 68}, {63, 66}, {87, 68}};

enum class Page : uint8_t { Lake, Pc, Pet };

/// Aparência de um Diabrete: se igual à anterior, o desenho não precisa ser refeito.
struct Look {
    char name[15];
    char pose[7];
    uint8_t level;
    bool dim;
    bool operator==(const Look &o) const
    {
        return level == o.level && dim == o.dim && std::memcmp(name, o.name, sizeof(name)) == 0 &&
               std::memcmp(pose, o.pose, sizeof(pose)) == 0;
    }
};

/// Um barco da Enseada: Diabrete sobre o casco, nome e balão de pedido.
struct Boat {
    lv_obj_t *root{};
    lv_obj_t *glow{};
    lv_obj_t *glow_core{};
    lv_obj_t *ripple{};
    lv_obj_t *sprite{};
    lv_obj_t *tag{};
    lv_obj_t *tag_label{};
    lv_obj_t *bubble{};
    lv_img_dsc_t image{};
    uint8_t *pixels{};
    Look look{};
    bool shown{};
    bool waiting{};
    int shift{};
    int base_y{};
};

/// Uma célula do baralho (miniatura de Diabrete) na tela de permissão.
struct Card {
    lv_obj_t *root{};
    lv_obj_t *sprite{};
    lv_img_dsc_t image{};
    uint8_t *pixels{};
    Look look{};
    bool shown{};
    bool waiting{};
};

struct Deck {
    Page page{Page::Lake};
    lv_obj_t *scene{};
    lv_img_dsc_t scene_dusk{};
    lv_img_dsc_t scene_night{};
    bool night{};
    lv_obj_t *lake{};            ///< Grupo da Enseada (barcos, ilha, pager).
    lv_obj_t *island{};
    lv_obj_t *island_label{};
    lv_obj_t *pager{};
    lv_obj_t *pager_label{};
    lv_obj_t *empty{};           ///< Cartão central: sem computador / nenhum agente.
    lv_obj_t *empty_title{};
    lv_obj_t *empty_text{};
    std::array<Boat, kSlots> boats{};
    int lake_page{};
    lv_obj_t *drop{};            ///< Painel do agente tocado.
    lv_obj_t *drop_title{};
    lv_obj_t *drop_meta{};
    lv_obj_t *drop_text{};
    char drop_name[15]{};
    int64_t drop_until_us{};
    lv_obj_t *pc{};              ///< Página Do PC.
    lv_obj_t *pc_title{};
    lv_obj_t *pc_clock{};
    lv_obj_t *pc_note{};
    std::array<lv_obj_t *, 6> pc_tiles{};
    std::array<lv_obj_t *, 6> pc_titles{};
    std::array<lv_obj_t *, 6> pc_values{};
    lv_obj_t *dock_lake{};
    lv_obj_t *dock_pc{};
    lv_obj_t *dock_pet{};
    lv_obj_t *dock_badge{};
    uint32_t pc_sequence{UINT32_MAX};
    char clock[6]{};
    AgentsState agents{};
    bool agents_present{};
    bool link_ok{};
    uint32_t agents_revision{UINT32_MAX};
    uint8_t link_state{UINT8_MAX};
    // Permissão.
    lv_obj_t *perm{};
    lv_obj_t *perm_kicker{};
    lv_obj_t *perm_title{};
    lv_obj_t *perm_code{};
    lv_obj_t *perm_time{};
    lv_obj_t *perm_hold{};
    lv_obj_t *perm_hint{};
    lv_obj_t *perm_count{};
    lv_obj_t *perm_head_sprite{};
    lv_img_dsc_t perm_head_image{};
    uint8_t *perm_head_pixels{};
    Look perm_head_look{};
    std::array<lv_obj_t *, 2> next_cards{};
    std::array<lv_obj_t *, 2> next_names{};
    std::array<lv_obj_t *, 2> next_tools{};
    std::array<size_t, 2> next_index{};
    std::array<Card, kDeckCards> deck{};
    PermState perm_state{};
    uint32_t perm_revision{UINT32_MAX};
    uint64_t perm_drawn_id{};
    uint64_t perm_sent_id{};
    size_t perm_index{};
    int64_t perm_hold_start_us{};
    int64_t perm_sent_us{};
    uint8_t perm_sent_tries{};
    bool perm_sent_allow{};
    bool perm_dismissed{};
    lv_obj_t *notice{};
    lv_obj_t *notice_title{};
    lv_obj_t *notice_text{};
    uint32_t notice_seq{};
    int64_t notice_until_us{};
};

Deck deck{};

/// Aloca um buffer de pixels (preferindo PSRAM) e o zera, para virar imagem transparente.
uint8_t *alloc_pixels(size_t bytes)
{
    void *p = heap_caps_calloc(1, bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!p) p = heap_caps_calloc(1, bytes, MALLOC_CAP_8BIT);
    return static_cast<uint8_t *>(p);
}

/// Prepara um descritor de imagem LVGL com cor e alfa sobre um buffer de Diabrete.
void init_image(lv_img_dsc_t &dsc, uint8_t *pixels, int scale)
{
    dsc = {};
    dsc.header.cf = LV_IMG_CF_TRUE_COLOR_ALPHA;
    dsc.header.w = kDiabreteCols * scale;
    dsc.header.h = kDiabreteRows * scale;
    dsc.data_size = uint32_t(diabrete_bytes(scale));
    dsc.data = pixels;
}

void set_pos(lv_obj_t *obj, int x, int y, int w, int h)
{
    lv_obj_set_pos(obj, x, y);
    lv_obj_set_size(obj, w, h);
}

/// Superfície opaca ou translúcida sem rolagem; o ponto de partida de todo bloco da tela.
void surface(lv_obj_t *obj, uint32_t fill, lv_opa_t opa, uint32_t edge, int border, int radius)
{
    lv_obj_remove_style_all(obj);
    lv_obj_set_style_bg_color(obj, lv_color_hex(fill), 0);
    lv_obj_set_style_bg_opa(obj, opa, 0);
    lv_obj_set_style_border_color(obj, lv_color_hex(edge), 0);
    lv_obj_set_style_border_width(obj, border, 0);
    lv_obj_set_style_radius(obj, radius, 0);
    lv_obj_clear_flag(obj, LV_OBJ_FLAG_SCROLLABLE);
}

/// Torna o objeto invisível ao toque, para o pai receber o clique.
void inert(lv_obj_t *obj)
{
    lv_obj_clear_flag(obj, LV_OBJ_FLAG_CLICKABLE);
}

lv_obj_t *block(lv_obj_t *parent, int x, int y, int w, int h, uint32_t fill, lv_opa_t opa = LV_OPA_COVER,
                uint32_t edge = kLine, int border = 0, int radius = 0)
{
    auto *obj = lv_obj_create(parent);
    surface(obj, fill, opa, edge, border, radius);
    set_pos(obj, x, y, w, h);
    inert(obj);
    return obj;
}

lv_obj_t *label(lv_obj_t *parent, const char *text, int x, int y, int w, uint32_t color = kText,
                const lv_font_t *font = &lv_font_montserrat_14)
{
    auto *obj = lv_label_create(parent);
    lv_obj_set_width(obj, w);
    lv_label_set_long_mode(obj, LV_LABEL_LONG_DOT);
    lv_label_set_text(obj, text);
    lv_obj_set_pos(obj, x, y);
    lv_obj_set_style_text_color(obj, lv_color_hex(color), 0);
    lv_obj_set_style_text_font(obj, font, 0);
    lv_obj_clear_flag(obj, LV_OBJ_FLAG_CLICKABLE);
    return obj;
}

void center_text(lv_obj_t *obj)
{
    lv_obj_set_style_text_align(obj, LV_TEXT_ALIGN_CENTER, 0);
}

/// Botão com borda; o estado pressionado clareia a borda.
lv_obj_t *button(lv_obj_t *parent, int x, int y, int w, int h, uint32_t fill, uint32_t edge, int radius = 10)
{
    auto *obj = lv_obj_create(parent);
    surface(obj, fill, LV_OPA_COVER, edge, 1, radius);
    set_pos(obj, x, y, w, h);
    lv_obj_add_flag(obj, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_style_border_color(obj, lv_color_hex(kGoldLight), LV_STATE_PRESSED);
    lv_obj_set_style_bg_color(obj, lv_color_hex(kGoldBg), LV_STATE_PRESSED);
    return obj;
}

lv_obj_t *button_text(lv_obj_t *button_obj, const char *text, uint32_t color, int width,
                      const lv_font_t *font = &lv_font_montserrat_14)
{
    auto *caption = label(button_obj, text, 0, 0, width, color, font);
    center_text(caption);
    lv_obj_align(caption, LV_ALIGN_CENTER, 0, 0);
    return caption;
}

/// Copia em ASCII e corta no tamanho do destino.
void copy_ascii(char *dst, size_t size, const char *src)
{
    size_t i = 0;
    for (; i + 1 < size && src[i]; ++i) dst[i] = src[i];
    std::memset(dst + i, 0, size - i);
}

// ---------------------------------------------------------------- Enseada

const DeckAgent *agent_at(int index)
{
    return index >= 0 && index < deck.agents.count ? &deck.agents.agents[index] : nullptr;
}

Look look_of(const DeckAgent &a)
{
    Look look{};
    copy_ascii(look.name, sizeof(look.name), a.name);
    copy_ascii(look.pose, sizeof(look.pose), a.pose);
    look.level = a.level;
    look.dim = std::strcmp(a.status, "idle") == 0;
    return look;
}

int pages_count()
{
    return std::max(1, (int(deck.agents.count) + kSlots - 1) / kSlots);
}

void show_drop(const DeckAgent &a);
void open_permission_for(const char *project);

void boat_clicked(lv_event_t *event)
{
    const int slot = int(reinterpret_cast<intptr_t>(lv_event_get_user_data(event)));
    const auto *agent = agent_at(deck.lake_page * kSlots + slot);
    if (!agent) return;
    if (std::strcmp(agent->status, "wait") == 0 && deck.perm_state.count) {
        open_permission_for(agent->name);
        return;
    }
    show_drop(*agent);
}

void build_boat(int slot)
{
    Boat &b = deck.boats[slot];
    const int cx = kSpots[slot][0] * 480 / 100, cy = kSpots[slot][1] * 320 / 100;
    b.base_y = cy - 60 - kBoatOy;
    b.root = lv_obj_create(deck.lake);
    surface(b.root, 0, LV_OPA_TRANSP, 0, 0, 0);
    set_pos(b.root, cx - kBoatW / 2, b.base_y, kBoatW, kBoatH);
    lv_obj_add_flag(b.root, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(b.root, boat_clicked, LV_EVENT_CLICKED, reinterpret_cast<void *>(intptr_t(slot)));
    const int ox = (kBoatW - 96) / 2;
    b.glow = block(b.root, ox + 4, kBoatOy - 6, 88, 84, 0xFFB04A, LV_OPA_20, 0, 0, LV_RADIUS_CIRCLE);
    b.glow_core = block(b.root, ox + 16, kBoatOy + 2, 64, 60, 0xFFD48A, LV_OPA_20, 0, 0, LV_RADIUS_CIRCLE);
    b.ripple = block(b.root, ox - 6, kBoatOy + 57, 108, 26, 0, LV_OPA_TRANSP, 0xBFF3E9, 1, LV_RADIUS_CIRCLE);
    lv_obj_set_style_border_opa(b.ripple, LV_OPA_30, 0);
    b.pixels = alloc_pixels(diabrete_bytes(kBoatScale));
    init_image(b.image, b.pixels, kBoatScale);
    b.sprite = lv_img_create(b.root);
    lv_img_set_src(b.sprite, &b.image);
    lv_obj_set_pos(b.sprite, ox + (96 - kDiabreteCols * kBoatScale) / 2, kBoatOy + 2);
    inert(b.sprite);
    // Casco: madeira com a borda de cima mais clara.
    auto *hull = block(b.root, ox + 6, kBoatOy + 47, 84, 23, 0x8A5530, LV_OPA_COVER, 0, 0, 9);
    lv_obj_set_style_bg_grad_color(hull, lv_color_hex(0x432412), 0);
    lv_obj_set_style_bg_grad_dir(hull, LV_GRAD_DIR_VER, 0);
    block(b.root, ox + 8, kBoatOy + 47, 80, 3, 0xDDA263, LV_OPA_COVER, 0, 0, 1);
    b.tag = block(b.root, ox + 2, kBoatOy + 75, 92, 21, kBg, LV_OPA_90, kLine, 1, 10);
    b.tag_label = label(b.tag, "", 0, 1, 86, kText);
    center_text(b.tag_label);
    lv_obj_align(b.tag_label, LV_ALIGN_CENTER, 0, 0);
    b.bubble = block(b.root, ox + 20, 0, 56, 18, 0xF8E6C9, LV_OPA_COVER, 0, 0, 9);
    auto *bubble_text = label(b.bubble, "posso?", 0, 0, 52, 0x2A1C08);
    center_text(bubble_text);
    lv_obj_align(bubble_text, LV_ALIGN_CENTER, 0, 0);
    lv_obj_add_flag(b.root, LV_OBJ_FLAG_HIDDEN);
}

/// Mostra o agente no barco, refazendo o Diabrete só quando a aparência muda.
void apply_boat(int slot, const DeckAgent *agent)
{
    Boat &b = deck.boats[slot];
    if (!agent) {
        if (b.shown) {
            lv_obj_add_flag(b.root, LV_OBJ_FLAG_HIDDEN);
            b.shown = false;
        }
        return;
    }
    if (!b.shown) {
        lv_obj_clear_flag(b.root, LV_OBJ_FLAG_HIDDEN);
        b.shown = true;
        b.look = {};
    }
    const Look look = look_of(*agent);
    if (!(look == b.look)) {
        b.look = look;
        draw_diabrete(b.pixels, kBoatScale, look.name, look.pose, look.level, look.dim);
        lv_obj_invalidate(b.sprite);
    }
    const bool waiting = std::strcmp(agent->status, "wait") == 0;
    const bool working = std::strcmp(agent->status, "work") == 0;
    b.waiting = waiting;
    lv_label_set_text(b.tag_label, agent->name);
    lv_obj_set_style_text_color(b.tag_label, lv_color_hex(waiting ? kGoldLight : kText), 0);
    lv_obj_set_style_border_color(b.tag, lv_color_hex(waiting ? kGold : kLine), 0);
    if (waiting) {
        lv_obj_clear_flag(b.glow, LV_OBJ_FLAG_HIDDEN);
        lv_obj_clear_flag(b.glow_core, LV_OBJ_FLAG_HIDDEN);
        lv_obj_clear_flag(b.bubble, LV_OBJ_FLAG_HIDDEN);
    } else {
        lv_obj_add_flag(b.glow, LV_OBJ_FLAG_HIDDEN);
        lv_obj_add_flag(b.glow_core, LV_OBJ_FLAG_HIDDEN);
        lv_obj_add_flag(b.bubble, LV_OBJ_FLAG_HIDDEN);
    }
    lv_obj_set_style_border_opa(b.ripple, working ? LV_OPA_50 : LV_OPA_20, 0);
}

void pager_clicked(lv_event_t *event)
{
    (void)event;
    deck.lake_page = (deck.lake_page + 1) % pages_count();
    deck.agents_revision = UINT32_MAX;  // força redesenho dos barcos
}

void island_clicked(lv_event_t *event)
{
    (void)event;
    if (deck.agents.waiting && deck.perm_state.count) {
        deck.perm_dismissed = false;
        lv_obj_clear_flag(deck.perm, LV_OBJ_FLAG_HIDDEN);
    }
}

void build_lake(lv_obj_t *root)
{
    deck.scene = lv_img_create(root);
    deck.scene_dusk.header.cf = LV_IMG_CF_INDEXED_8BIT;
    deck.scene_dusk.header.w = 480;
    deck.scene_dusk.header.h = 320;
    deck.scene_dusk.data_size = uint32_t(deck_scene_dusk_end - deck_scene_dusk_start);
    deck.scene_dusk.data = deck_scene_dusk_start;
    deck.scene_night = deck.scene_dusk;
    deck.scene_night.data_size = uint32_t(deck_scene_night_end - deck_scene_night_start);
    deck.scene_night.data = deck_scene_night_start;
    lv_img_set_src(deck.scene, &deck.scene_dusk);
    lv_obj_set_pos(deck.scene, 0, 0);
    inert(deck.scene);

    deck.lake = lv_obj_create(root);
    surface(deck.lake, 0, LV_OPA_TRANSP, 0, 0, 0);
    set_pos(deck.lake, 0, 0, 480, 268);
    lv_obj_clear_flag(deck.lake, LV_OBJ_FLAG_CLICKABLE);
    for (int i = 0; i < kSlots; ++i) build_boat(i);

    // "Ilha" do topo: resumo e atalho para o pedido.
    deck.island = lv_obj_create(deck.lake);
    surface(deck.island, 0x0C0A08, LV_OPA_90, kGoldLine, 1, 13);
    set_pos(deck.island, 90, 4, 300, 26);
    lv_obj_add_flag(deck.island, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(deck.island, island_clicked, LV_EVENT_CLICKED, nullptr);
    deck.island_label = label(deck.island, "", 0, 0, 280, kText);
    center_text(deck.island_label);
    lv_obj_align(deck.island_label, LV_ALIGN_CENTER, 0, 0);

    deck.pager = lv_obj_create(deck.lake);
    surface(deck.pager, 0x0C0A08, LV_OPA_90, kLine, 1, 13);
    set_pos(deck.pager, 410, 4, 58, 26);
    lv_obj_add_flag(deck.pager, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(deck.pager, pager_clicked, LV_EVENT_CLICKED, nullptr);
    deck.pager_label = label(deck.pager, "1/1", 0, 0, 50, kMute);
    center_text(deck.pager_label);
    lv_obj_align(deck.pager_label, LV_ALIGN_CENTER, 0, 0);
    lv_obj_add_flag(deck.pager, LV_OBJ_FLAG_HIDDEN);

    // Cartão central para "sem computador" e "nenhum agente".
    deck.empty = block(deck.lake, 70, 100, 340, 78, 0x0C0A08, LV_OPA_90, kGoldLine, 1, 14);
    deck.empty_title = label(deck.empty, "", 12, 10, 316, kGoldLight, &lv_font_montserrat_20);
    center_text(deck.empty_title);
    deck.empty_text = label(deck.empty, "", 12, 40, 316, kMute);
    lv_label_set_long_mode(deck.empty_text, LV_LABEL_LONG_WRAP);
    lv_obj_set_height(deck.empty_text, 34);
    center_text(deck.empty_text);

    // Painel do agente tocado.
    deck.drop = lv_obj_create(deck.lake);
    surface(deck.drop, 0x040406, LV_OPA_COVER, kGoldLine, 1, 14);
    set_pos(deck.drop, 14, 36, 452, 92);
    lv_obj_add_flag(deck.drop, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(
        deck.drop, [](lv_event_t *) { deck.drop_until_us = 1; }, LV_EVENT_CLICKED, nullptr);
    deck.drop_title = label(deck.drop, "", 14, 8, 420, kGoldLight, &lv_font_montserrat_20);
    deck.drop_meta = label(deck.drop, "", 14, 36, 420, kMute);
    deck.drop_text = label(deck.drop, "", 14, 58, 420, kText);
    lv_obj_add_flag(deck.drop, LV_OBJ_FLAG_HIDDEN);
}

void show_drop(const DeckAgent &a)
{
    copy_ascii(deck.drop_name, sizeof(deck.drop_name), a.name);
    lv_label_set_text(deck.drop_title, a.name);
    lv_label_set_text_fmt(deck.drop_meta, "%s  |  nivel %u  |  ha %u min", a.provider, unsigned(a.level),
                          unsigned(a.minutes));
    lv_label_set_text(deck.drop_text, a.doing[0] ? a.doing : "Sem atividade");
    lv_obj_clear_flag(deck.drop, LV_OBJ_FLAG_HIDDEN);
    lv_obj_move_foreground(deck.drop);
    deck.drop_until_us = esp_timer_get_time() + kDropUs;
}

void refresh_lake(int64_t now)
{
    if (deck.drop_until_us && now >= deck.drop_until_us) {
        deck.drop_until_us = 0;
        lv_obj_add_flag(deck.drop, LV_OBJ_FLAG_HIDDEN);
    }
    const int pages = pages_count();
    if (deck.lake_page >= pages) deck.lake_page = 0;
    if (pages > 1) {
        lv_obj_clear_flag(deck.pager, LV_OBJ_FLAG_HIDDEN);
        lv_label_set_text_fmt(deck.pager_label, "%d/%d", deck.lake_page + 1, pages);
    } else {
        lv_obj_add_flag(deck.pager, LV_OBJ_FLAG_HIDDEN);
    }
    for (int i = 0; i < kSlots; ++i) apply_boat(i, deck.link_ok ? agent_at(deck.lake_page * kSlots + i) : nullptr);
    // Cartão central e resumo da ilha.
    if (!deck.link_ok) {
        lv_label_set_text(deck.empty_title, "Sem o computador");
        lv_label_set_text(deck.empty_text, "Abra o Tokibi no PC com o USB conectado.");
        lv_obj_clear_flag(deck.empty, LV_OBJ_FLAG_HIDDEN);
        lv_label_set_text(deck.island_label, "Aguardando o PC");
        lv_obj_set_style_text_color(deck.island_label, lv_color_hex(kMute), 0);
    } else if (deck.agents.count == 0) {
        lv_label_set_text(deck.empty_title, "Enseada vazia");
        lv_label_set_text(deck.empty_text, "Abra o Claude Code ou o Codex: cada sessao vira um Diabrete.");
        lv_obj_clear_flag(deck.empty, LV_OBJ_FLAG_HIDDEN);
        lv_label_set_text(deck.island_label, "Nenhum agente agora");
        lv_obj_set_style_text_color(deck.island_label, lv_color_hex(kMute), 0);
    } else {
        lv_obj_add_flag(deck.empty, LV_OBJ_FLAG_HIDDEN);
        const unsigned w = deck.agents.waiting, r = deck.agents.running;
        if (w) lv_label_set_text_fmt(deck.island_label, "%u esperando voce  -  %u navegando", w, r);
        else if (r) lv_label_set_text_fmt(deck.island_label, "%u navegando", r);
        else lv_label_set_text(deck.island_label, "Tudo calmo");
        lv_obj_set_style_text_color(deck.island_label, lv_color_hex(w ? kGoldLight : kText), 0);
        lv_obj_set_style_border_color(deck.island, lv_color_hex(w ? kGold : kGoldLine), 0);
    }
    if (!deck.link_ok) lv_obj_set_style_border_color(deck.island, lv_color_hex(kLine), 0);
}

/// Flutuação suave dos barcos e piscar do brilho de quem espera, 4 vezes por segundo.
void animate(lv_timer_t *timer)
{
    (void)timer;
    if (deck.page != Page::Lake) return;
    const float t = float(esp_timer_get_time() / 1000) / 5000.0f;
    for (int i = 0; i < kSlots; ++i) {
        Boat &b = deck.boats[i];
        if (!b.shown) continue;
        const float phase = t + float(i) * 0.14f;
        const int shift = int(std::lround(2.5f * (1.0f - std::cos(6.2831853f * phase))));
        if (shift != b.shift) {
            b.shift = shift;
            lv_obj_set_y(b.root, b.base_y + shift);
        }
        if (b.waiting) {
            const bool bright = (int(t * 4.0f / 1.3f) + i) % 2;
            lv_obj_set_style_bg_opa(b.glow, bright ? LV_OPA_10 : LV_OPA_20, 0);
            lv_obj_set_style_bg_opa(b.glow_core, bright ? LV_OPA_10 : LV_OPA_30, 0);
        }
    }
}

// ---------------------------------------------------------------- Do PC

void build_pc(lv_obj_t *root)
{
    deck.pc = lv_obj_create(root);
    surface(deck.pc, kBg, LV_OPA_COVER, 0, 0, 0);
    set_pos(deck.pc, 0, 0, 480, 320);
    lv_obj_clear_flag(deck.pc, LV_OBJ_FLAG_CLICKABLE);
    deck.pc_title = label(deck.pc, "Do PC", 14, 10, 160, kText, &tk_font_18);
    lv_obj_set_height(deck.pc_title, 24);  // altura fixa: nome comprido de página ganha reticências
    deck_board_build(deck.pc);
    deck.pc_clock = label(deck.pc, "", 330, 14, 136, kMute);
    lv_obj_set_style_text_align(deck.pc_clock, LV_TEXT_ALIGN_RIGHT, 0);
    for (size_t i = 0; i < deck.pc_tiles.size(); ++i) {
        const int x = 12 + int(i % 3) * 154, y = 44 + int(i / 3) * 112;
        deck.pc_tiles[i] = block(deck.pc, x, y, 148, 104, kPanel, LV_OPA_COVER, kLine, 1, 12);
        deck.pc_titles[i] = label(deck.pc_tiles[i], "", 12, 10, 124, kGold);
        deck.pc_values[i] = label(deck.pc_tiles[i], "", 12, 44, 124, kText, &lv_font_montserrat_28);
        lv_obj_add_flag(deck.pc_tiles[i], LV_OBJ_FLAG_HIDDEN);
    }
    deck.pc_note = label(deck.pc, "Sem dados do PC.", 14, 120, 452, kMute, &tk_font_14);
    center_text(deck.pc_note);
    lv_obj_add_flag(deck.pc, LV_OBJ_FLAG_HIDDEN);
}

void refresh_pc(const DockSnapshot *snap)
{
    if (!snap) {
        lv_label_set_text(deck.pc_note, "Sem dados do PC.");
        lv_obj_clear_flag(deck.pc_note, LV_OBJ_FLAG_HIDDEN);
        for (auto *tile : deck.pc_tiles) lv_obj_add_flag(tile, LV_OBJ_FLAG_HIDDEN);
        deck_board_hide();
        lv_obj_set_x(deck.pc_title, 14);
        lv_obj_set_width(deck.pc_title, 160);
        lv_label_set_text(deck.pc_title, "Do PC");
        return;
    }
    if (snap->sequence == deck.pc_sequence) return;
    deck.pc_sequence = snap->sequence;
    lv_label_set_text(deck.pc_clock, snap->clock);
    lv_obj_add_flag(deck.pc_note, LV_OBJ_FLAG_HIDDEN);
    // Páginas próprias da placa: nome da escolhida e os cartões onde o usuário os colocou.
    if (snap->has_board) {
        for (auto *tile : deck.pc_tiles) lv_obj_add_flag(tile, LV_OBJ_FLAG_HIDDEN);
        lv_label_set_text(deck.pc_title, snap->page_count ? snap->page : "Do PC");
        deck_board_show(*snap);
        // Com ícone desenhado ao lado, o título começa mais à direita.
        const bool with_icon = deck_board_head_icon_shown();
        lv_obj_set_x(deck.pc_title, with_icon ? 40 : 14);
        lv_obj_set_width(deck.pc_title, with_icon ? 134 : 160);
        if (!snap->board_count) {
            lv_label_set_text(deck.pc_note, snap->page_count
                ? "Página vazia. Adicione widgets no app, em Painel > Placa ESP32."
                : "Nenhuma página para a placa. Crie uma no app, em Painel > Placa ESP32.");
            lv_obj_clear_flag(deck.pc_note, LV_OBJ_FLAG_HIDDEN);
        }
        return;
    }
    deck_board_hide();
    lv_obj_set_x(deck.pc_title, 14);
    lv_obj_set_width(deck.pc_title, 160);
    lv_label_set_text(deck.pc_title, "Do PC");
    char cpu[8], mem[8];
    std::snprintf(cpu, sizeof(cpu), "%u%%", unsigned(snap->cpu));
    std::snprintf(mem, sizeof(mem), "%u%%", unsigned(snap->memory));
    for (size_t i = 0; i < deck.pc_tiles.size(); ++i) {
        const char *title = nullptr, *value = nullptr;
        if (i < snap->count) {
            title = snap->cards[i].label;
            value = snap->cards[i].value;
        } else if (snap->count == 0 && i < 2) {
            title = i == 0 ? "CPU" : "Memoria";
            value = i == 0 ? cpu : mem;
        }
        if (!title) {
            lv_obj_add_flag(deck.pc_tiles[i], LV_OBJ_FLAG_HIDDEN);
            continue;
        }
        lv_label_set_text(deck.pc_titles[i], title);
        lv_label_set_text(deck.pc_values[i], value);
        lv_obj_clear_flag(deck.pc_tiles[i], LV_OBJ_FLAG_HIDDEN);
    }
}

// ---------------------------------------------------------------- Dock

void select_page(Page page)
{
    deck.page = page;
    const bool lake = page == Page::Lake, pc = page == Page::Pc, pet = page == Page::Pet;
    auto show = [](lv_obj_t *obj, bool on) {
        if (on) lv_obj_clear_flag(obj, LV_OBJ_FLAG_HIDDEN);
        else lv_obj_add_flag(obj, LV_OBJ_FLAG_HIDDEN);
    };
    show(deck.lake, lake);
    show(deck.pc, pc);
    pet_screen_show(pet);
    // Na página Pet a tela tem a própria barra de botões (Enseada, Comer, Brincar...), então o dock some.
    show(deck.dock_lake, !pet);
    show(deck.dock_pet, !pet);
    show(deck.dock_pc, !pet);
    auto style = [](lv_obj_t *btn, bool active) {
        lv_obj_set_style_bg_color(btn, lv_color_hex(active ? kGoldBg : kBg), 0);
        lv_obj_set_style_border_color(btn, lv_color_hex(active ? kGoldLine : kLine), 0);
    };
    style(deck.dock_lake, lake);
    style(deck.dock_pet, pet);
    style(deck.dock_pc, pc);
}

void build_dock(lv_obj_t *root)
{
    deck.dock_lake = button(root, 12, 274, 146, 40, kBg, kLine, 20);
    button_text(deck.dock_lake, "Lago", kGoldLight, 130);
    lv_obj_add_event_cb(
        deck.dock_lake, [](lv_event_t *) { select_page(Page::Lake); }, LV_EVENT_CLICKED, nullptr);
    deck.dock_pet = button(root, 166, 274, 146, 40, kBg, kLine, 20);
    button_text(deck.dock_pet, "Pet", kGoldLight, 130);
    lv_obj_add_event_cb(
        deck.dock_pet, [](lv_event_t *) { select_page(Page::Pet); }, LV_EVENT_CLICKED, nullptr);
    deck.dock_pc = button(root, 320, 274, 146, 40, kBg, kLine, 20);
    button_text(deck.dock_pc, "Do PC", kGoldLight, 130);
    lv_obj_add_event_cb(
        deck.dock_pc, [](lv_event_t *) { select_page(Page::Pc); }, LV_EVENT_CLICKED, nullptr);
}

// ---------------------------------------------------------------- Permissão

const PermRequest *current_perm()
{
    if (!deck.perm_state.count) return nullptr;
    if (deck.perm_index >= deck.perm_state.count) deck.perm_index = deck.perm_state.count - 1;
    return &deck.perm_state.items[deck.perm_index];
}

void perm_answer(bool allow)
{
    const auto *cur = current_perm();
    if (!cur || deck.perm_sent_id == cur->id) return;
    const bool sent = dock_send_permission_answer(cur->id, allow);
    ESP_LOGI(kTag, "event=perm_answer id=%u allow=%d sent=%d", unsigned(cur->id), int(allow), int(sent));
    if (!sent) {
        lv_label_set_text(deck.perm_hint, "USB indisponivel. Responda no PC.");
        return;
    }
    deck.perm_sent_id = cur->id;
    deck.perm_sent_allow = allow;
    deck.perm_sent_us = esp_timer_get_time();
    deck.perm_sent_tries = 1;
    lv_label_set_text(deck.perm_hint, allow ? "Permitido. Enviando ao PC..." : "Negado. Enviando ao PC...");
}

void perm_hold_tick(lv_timer_t *timer)
{
    (void)timer;
    if (!deck.perm_hold_start_us) return;
    const int64_t held = esp_timer_get_time() - deck.perm_hold_start_us;
    lv_bar_set_value(deck.perm_hold, int(std::min<int64_t>(100, held * 100 / kHoldUs)), LV_ANIM_OFF);
    if (held < kHoldUs) return;
    deck.perm_hold_start_us = 0;
    lv_bar_set_value(deck.perm_hold, 0, LV_ANIM_OFF);
    perm_answer(true);
}

void perm_release()
{
    deck.perm_hold_start_us = 0;
    lv_bar_set_value(deck.perm_hold, 0, LV_ANIM_OFF);
}

void open_permission_for(const char *project)
{
    for (uint8_t i = 0; i < deck.perm_state.count; ++i) {
        if (std::strncmp(deck.perm_state.items[i].project, project, 14) == 0) {
            deck.perm_index = i;
            deck.perm_drawn_id = 0;
            break;
        }
    }
    deck.perm_dismissed = false;
}

void perm_step(lv_event_t *event)
{
    const auto step = reinterpret_cast<intptr_t>(lv_event_get_user_data(event));
    const int next = int(deck.perm_index) + int(step);
    if (next < 0 || next >= int(deck.perm_state.count)) return;
    deck.perm_index = size_t(next);
    deck.perm_drawn_id = 0;
}

void perm_jump(lv_event_t *event)
{
    const auto slot = size_t(reinterpret_cast<intptr_t>(lv_event_get_user_data(event)));
    const size_t target = deck.next_index[slot];
    if (target >= deck.perm_state.count) return;
    deck.perm_index = target;
    deck.perm_drawn_id = 0;
}

void perm_card_clicked(lv_event_t *event)
{
    const int idx = int(reinterpret_cast<intptr_t>(lv_event_get_user_data(event)));
    const auto *agent = agent_at(idx);
    if (agent && std::strcmp(agent->status, "wait") == 0) open_permission_for(agent->name);
}

void notice_clicked(lv_event_t *event)
{
    (void)event;
    deck.notice_until_us = 0;
    lv_obj_add_flag(deck.notice, LV_OBJ_FLAG_HIDDEN);
}

void show_notice(const PermState &state, int64_t now)
{
    if (state.notice_seq == deck.notice_seq) return;
    deck.notice_seq = state.notice_seq;
    if (state.notice_kind == PermNotice::None) return;
    const char *title = "Respondido no PC";
    const char *hint = "Nao precisa responder aqui.";
    if (state.notice_kind == PermNotice::Expired) {
        title = "Pedido expirou";
        hint = "Responda no PC.";
    } else if (state.notice_kind == PermNotice::Cancelled) {
        title = "Pedido encerrado pelo PC";
        hint = "Veja o terminal.";
    }
    lv_label_set_text(deck.notice_title, title);
    lv_label_set_text_fmt(deck.notice_text, "%s / %s. %s", state.notice_project, state.notice_tool, hint);
    deck.notice_until_us = now + kNoticeUs;
    lv_obj_clear_flag(deck.notice, LV_OBJ_FLAG_HIDDEN);
    lv_obj_move_foreground(deck.notice);
    perm_release();
}

void build_permission(lv_obj_t *root)
{
    deck.perm = lv_obj_create(root);
    surface(deck.perm, 0x0A090D, LV_OPA_COVER, kGoldLine, 1, 0);
    set_pos(deck.perm, 0, 0, 480, 320);
    lv_obj_clear_flag(deck.perm, LV_OBJ_FLAG_CLICKABLE);

    // Coluna principal.
    deck.perm_head_pixels = alloc_pixels(diabrete_bytes(2));
    init_image(deck.perm_head_image, deck.perm_head_pixels, 2);
    deck.perm_head_sprite = lv_img_create(deck.perm);
    lv_img_set_src(deck.perm_head_sprite, &deck.perm_head_image);
    lv_obj_set_pos(deck.perm_head_sprite, 12, 10);
    inert(deck.perm_head_sprite);
    deck.perm_kicker = label(deck.perm, "", 66, 10, 250, kGold);
    deck.perm_title = label(deck.perm, "", 66, 28, 250, kText, &lv_font_montserrat_20);
    auto *code = block(deck.perm, 14, 54, 302, 98, kPanel, LV_OPA_COVER, kLine, 1, 8);
    deck.perm_code = label(code, "", 8, 6, 286, 0xD8D5CD);
    lv_label_set_long_mode(deck.perm_code, LV_LABEL_LONG_WRAP);
    lv_obj_set_height(deck.perm_code, 84);
    deck.perm_time = lv_bar_create(deck.perm);
    set_pos(deck.perm_time, 14, 158, 302, 4);
    lv_obj_set_style_bg_color(deck.perm_time, lv_color_hex(kLine), LV_PART_MAIN);
    lv_obj_set_style_bg_color(deck.perm_time, lv_color_hex(kGold), LV_PART_INDICATOR);
    lv_bar_set_range(deck.perm_time, 0, 100);

    // Permitir: segurar 0,6 s. Negar: toque.
    auto *allow = button(deck.perm, 14, 170, 302, 52, kGoldBg, kGoldLine, 12);
    auto *allow_text = label(allow, "Permitir uma vez", 0, 8, 286, kGoldLight);
    center_text(allow_text);
    lv_obj_align(allow_text, LV_ALIGN_TOP_MID, 0, 8);
    auto *allow_hint = label(allow, "segure para confirmar", 0, 28, 286, kMute);
    center_text(allow_hint);
    lv_obj_align(allow_hint, LV_ALIGN_TOP_MID, 0, 28);
    deck.perm_hold = lv_bar_create(allow);
    set_pos(deck.perm_hold, 0, 0, 300, 50);
    lv_obj_clear_flag(deck.perm_hold, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_style_bg_opa(deck.perm_hold, LV_OPA_TRANSP, LV_PART_MAIN);
    lv_obj_set_style_bg_color(deck.perm_hold, lv_color_hex(kGold), LV_PART_INDICATOR);
    lv_obj_set_style_bg_opa(deck.perm_hold, LV_OPA_30, LV_PART_INDICATOR);
    lv_obj_set_style_radius(deck.perm_hold, 10, LV_PART_MAIN);
    lv_obj_set_style_radius(deck.perm_hold, 10, LV_PART_INDICATOR);
    lv_bar_set_range(deck.perm_hold, 0, 100);
    lv_obj_add_event_cb(allow, [](lv_event_t *) { deck.perm_hold_start_us = esp_timer_get_time(); }, LV_EVENT_PRESSED, nullptr);
    lv_obj_add_event_cb(allow, [](lv_event_t *) { perm_release(); }, LV_EVENT_RELEASED, nullptr);
    lv_obj_add_event_cb(allow, [](lv_event_t *) { perm_release(); }, LV_EVENT_PRESS_LOST, nullptr);

    auto *deny = button(deck.perm, 14, 230, 302, 44, kBadBg, kBad, 12);
    button_text(deny, "Negar", kBad, 280);
    lv_obj_add_event_cb(deny, [](lv_event_t *) { perm_answer(false); }, LV_EVENT_CLICKED, nullptr);

    deck.perm_hint = label(deck.perm, "", 14, 290, 190, kMute);
    auto *focus = button(deck.perm, 210, 282, 106, 32, kBg, kLine, 16);
    button_text(focus, "Focar no PC", kText, 98);
    lv_obj_add_event_cb(focus, [](lv_event_t *) { deck.perm_dismissed = true; }, LV_EVENT_CLICKED, nullptr);

    // Coluna lateral: navegação, baralho e próximos da fila.
    auto *prev = button(deck.perm, 330, 8, 34, 28, kBg, kLine, 14);
    button_text(prev, "<", kText, 28);
    lv_obj_add_event_cb(prev, perm_step, LV_EVENT_CLICKED, reinterpret_cast<void *>(intptr_t(-1)));
    deck.perm_count = label(deck.perm, "1 de 1", 366, 14, 66, kMute);
    center_text(deck.perm_count);
    auto *next = button(deck.perm, 432, 8, 34, 28, kBg, kLine, 14);
    button_text(next, ">", kText, 28);
    lv_obj_add_event_cb(next, perm_step, LV_EVENT_CLICKED, reinterpret_cast<void *>(intptr_t(1)));

    label(deck.perm, "O BARALHO", 330, 44, 136, kMute);
    for (int i = 0; i < kDeckCards; ++i) {
        Card &c = deck.deck[i];
        c.root = lv_obj_create(deck.perm);
        surface(c.root, kPanel, LV_OPA_COVER, kLine, 1, 6);
        set_pos(c.root, 330 + (i % 4) * 35, 62 + (i / 4) * 30, 33, 28);
        lv_obj_add_flag(c.root, LV_OBJ_FLAG_CLICKABLE);
        lv_obj_add_event_cb(c.root, perm_card_clicked, LV_EVENT_CLICKED, reinterpret_cast<void *>(intptr_t(i)));
        c.pixels = alloc_pixels(diabrete_bytes(1));
        init_image(c.image, c.pixels, 1);
        c.sprite = lv_img_create(c.root);
        lv_img_set_src(c.sprite, &c.image);
        lv_obj_align(c.sprite, LV_ALIGN_CENTER, 0, 0);
        inert(c.sprite);
        lv_obj_add_flag(c.root, LV_OBJ_FLAG_HIDDEN);
    }
    label(deck.perm, "NA FILA", 330, 156, 136, kMute);
    for (int i = 0; i < 2; ++i) {
        deck.next_cards[i] = button(deck.perm, 330, 174 + i * 52, 136, 46, kPanel, kLine, 8);
        lv_obj_add_event_cb(deck.next_cards[i], perm_jump, LV_EVENT_CLICKED, reinterpret_cast<void *>(intptr_t(i)));
        deck.next_names[i] = label(deck.next_cards[i], "", 8, 4, 120, kText);
        deck.next_tools[i] = label(deck.next_cards[i], "", 8, 24, 120, kMute);
        lv_obj_add_flag(deck.next_cards[i], LV_OBJ_FLAG_HIDDEN);
    }
    lv_obj_add_flag(deck.perm, LV_OBJ_FLAG_HIDDEN);
    lv_timer_create(perm_hold_tick, 30, nullptr);

    // Faixa de aviso no topo, sobre tudo. Tocar a fecha.
    deck.notice = lv_obj_create(root);
    surface(deck.notice, 0x120F0A, LV_OPA_COVER, kGold, 2, 0);
    set_pos(deck.notice, 0, 0, 480, 52);
    lv_obj_add_flag(deck.notice, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(deck.notice, notice_clicked, LV_EVENT_CLICKED, nullptr);
    deck.notice_title = label(deck.notice, "", 12, 4, 450, kGoldLight, &lv_font_montserrat_20);
    deck.notice_text = label(deck.notice, "", 12, 28, 450, kMute);
    lv_obj_add_flag(deck.notice, LV_OBJ_FLAG_HIDDEN);
}

/// Redesenha o baralho e a coluna lateral conforme os agentes e a fila.
void refresh_deck_cards(const PermRequest *cur)
{
    for (int i = 0; i < kDeckCards; ++i) {
        Card &c = deck.deck[i];
        const DeckAgent *agent = agent_at(i);
        if (!agent) {
            if (c.shown) lv_obj_add_flag(c.root, LV_OBJ_FLAG_HIDDEN);
            c.shown = false;
            continue;
        }
        if (!c.shown) {
            lv_obj_clear_flag(c.root, LV_OBJ_FLAG_HIDDEN);
            c.shown = true;
            c.look = {};
        }
        const Look look = look_of(*agent);
        if (!(look == c.look)) {
            c.look = look;
            draw_diabrete(c.pixels, 1, look.name, look.pose, look.level, look.dim);
            lv_obj_invalidate(c.sprite);
        }
        const bool waiting = std::strcmp(agent->status, "wait") == 0;
        const bool current = cur && std::strncmp(cur->project, agent->name, 14) == 0;
        lv_obj_set_style_border_color(c.root, lv_color_hex(current ? kGoldLight : waiting ? kGold : kLine), 0);
        lv_obj_set_style_border_width(c.root, current ? 2 : 1, 0);
        lv_obj_set_style_bg_color(c.root, lv_color_hex(waiting ? kGoldBg : kPanel), 0);
    }
}

void refresh_permission()
{
    static PermState incoming;
    const int64_t now = esp_timer_get_time();
    if (latest_permission_state(incoming) && incoming.revision != deck.perm_revision) {
        if (incoming.count > deck.perm_state.count) deck.perm_dismissed = false;
        deck.perm_state = incoming;
        deck.perm_revision = incoming.revision;
        show_notice(incoming, now);
    }
    if (deck.notice_until_us && now >= deck.notice_until_us) {
        deck.notice_until_us = 0;
        lv_obj_add_flag(deck.notice, LV_OBJ_FLAG_HIDDEN);
    }
    // Descarta localmente os vencidos; o PC também envia o encerramento.
    for (uint8_t i = 0; i < deck.perm_state.count;) {
        if (deck.perm_state.items[i].deadline_us > now) {
            ++i;
            continue;
        }
        std::memmove(&deck.perm_state.items[i], &deck.perm_state.items[i + 1],
                     sizeof(PermRequest) * (deck.perm_state.count - i - 1));
        --deck.perm_state.count;
    }
    const auto *cur = current_perm();
    if (deck.perm_sent_id) {
        bool pending = false;
        for (uint8_t i = 0; i < deck.perm_state.count; ++i)
            if (deck.perm_state.items[i].id == deck.perm_sent_id) pending = true;
        if (!pending) {
            deck.perm_sent_id = 0;
            deck.perm_sent_tries = 0;
            deck.perm_drawn_id = 0;
        } else if (now - deck.perm_sent_us >= kPermRetryUs && deck.perm_sent_tries < 3) {
            dock_send_permission_answer(deck.perm_sent_id, deck.perm_sent_allow);
            deck.perm_sent_us = now;
            ++deck.perm_sent_tries;
        }
    }
    if (!cur || deck.perm_dismissed) {
        if (!lv_obj_has_flag(deck.perm, LV_OBJ_FLAG_HIDDEN)) {
            lv_obj_add_flag(deck.perm, LV_OBJ_FLAG_HIDDEN);
            perm_release();
            deck.perm_drawn_id = 0;
        }
        return;
    }
    if (lv_obj_has_flag(deck.perm, LV_OBJ_FLAG_HIDDEN)) {
        lv_obj_clear_flag(deck.perm, LV_OBJ_FLAG_HIDDEN);
        lv_obj_move_foreground(deck.perm);
        lv_obj_move_foreground(deck.notice);
        deck.perm_drawn_id = 0;
    }
    if (deck.perm_drawn_id != cur->id) {
        deck.perm_drawn_id = cur->id;
        lv_label_set_text_fmt(deck.perm_kicker, "%s  |  %s", cur->project, cur->provider);
        lv_label_set_text_fmt(deck.perm_title, "Permitir %s?", cur->tool);
        lv_label_set_text(deck.perm_code, cur->summary);
        lv_label_set_text(deck.perm_hint, deck.perm_sent_id == cur->id ? "Enviando ao PC..." : "Sem resposta, volta ao PC.");
        // Cabeçalho: o Diabrete do projeto, se estiver no quadro; senão um genérico com o nome.
        Look head{};
        copy_ascii(head.name, sizeof(head.name), cur->project);
        copy_ascii(head.pose, sizeof(head.pose), "wait");
        head.level = 12;
        for (int i = 0; i < deck.agents.count; ++i)
            if (std::strncmp(cur->project, deck.agents.agents[i].name, 14) == 0) {
                head = look_of(deck.agents.agents[i]);
                break;
            }
        head.dim = false;
        if (!(head == deck.perm_head_look)) {
            deck.perm_head_look = head;
            draw_diabrete(deck.perm_head_pixels, 2, head.name, head.pose, head.level, false);
            lv_obj_invalidate(deck.perm_head_sprite);
        }
        // Próximos da fila: os dois pedidos seguintes ao atual, em ordem circular.
        for (int i = 0; i < 2; ++i) {
            const size_t count = deck.perm_state.count;
            const size_t idx = (deck.perm_index + 1 + size_t(i)) % std::max<size_t>(count, 1);
            if (count > size_t(i) + 1 && idx != deck.perm_index) {
                deck.next_index[i] = idx;
                lv_label_set_text(deck.next_names[i], deck.perm_state.items[idx].project);
                lv_label_set_text(deck.next_tools[i], deck.perm_state.items[idx].tool);
                lv_obj_clear_flag(deck.next_cards[i], LV_OBJ_FLAG_HIDDEN);
            } else {
                lv_obj_add_flag(deck.next_cards[i], LV_OBJ_FLAG_HIDDEN);
            }
        }
    }
    refresh_deck_cards(cur);
    lv_label_set_text_fmt(deck.perm_count, "%u de %u", unsigned(deck.perm_index + 1), unsigned(deck.perm_state.count));
    const int64_t left = cur->deadline_us - now;
    lv_bar_set_value(deck.perm_time, int(std::clamp<int64_t>(left * 100 / kPermBarUs, 0, 100)), LV_ANIM_OFF);
}

// ---------------------------------------------------------------- Ciclo

void refresh(lv_timer_t *timer)
{
    (void)timer;
    const int64_t now = esp_timer_get_time();
    static DockSnapshot snap;  // fora da pilha do LVGL; só este timer usa
    std::memset(&snap, 0, sizeof(snap));  // sem temporário de vários KB na pilha
    const bool have_snap = latest_dock_snapshot(snap);
    const bool link_ok = have_snap && now - snap.received_us < kLinkLostUs;
    AgentsState agents{};
    const bool have_agents = latest_agents_state(agents);
    bool changed = link_ok != deck.link_ok;
    deck.link_ok = link_ok;
    if (have_agents && agents.revision != deck.agents_revision) {
        deck.agents = agents;
        deck.agents_revision = agents.revision;
        changed = true;
    } else if (!have_agents && deck.agents.count) {
        deck.agents = {};
        changed = true;
    }
    deck.agents_present = have_agents;
    if (have_snap && std::strncmp(snap.clock, deck.clock, sizeof(deck.clock)) != 0) {
        std::snprintf(deck.clock, sizeof(deck.clock), "%s", snap.clock);
        const int hour = std::atoi(deck.clock);
        const bool night = hour >= 19 || hour < 6;
        if (night != deck.night) {
            deck.night = night;
            lv_img_set_src(deck.scene, night ? &deck.scene_night : &deck.scene_dusk);
        }
    }
    if (changed || deck.page == Page::Lake) refresh_lake(now);
    if (deck.page == Page::Pc) refresh_pc(have_snap ? &snap : nullptr);
    refresh_permission();
}
}  // namespace

void open_agents_deck()
{
    auto *root = lv_scr_act();
    surface(root, kBg, LV_OPA_COVER, 0, 0, 0);
    lv_obj_clear_flag(root, LV_OBJ_FLAG_CLICKABLE);
    build_lake(root);
    build_pc(root);
    pet_screen_build(root);
    pet_screen_on_go_lake([]() { select_page(Page::Lake); });
    build_dock(root);
    build_permission(root);
    select_page(Page::Lake);
    lv_timer_create(animate, 250, nullptr);
    lv_timer_create(refresh, 200, nullptr);
    lv_mem_monitor_t mon;
    lv_mem_monitor(&mon);
    ESP_LOGI(kTag, "event=ui_created lv_free=%u lv_used_pct=%u", unsigned(mon.free_size), unsigned(mon.used_pct));
}
