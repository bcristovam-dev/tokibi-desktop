#include "hub_screen.h"

#include <algorithm>
#include <array>
#include <cstdint>
#include <cstring>

#include "bsp_display.h"
#include "dock_receiver.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "lvgl.h"

extern const uint8_t hub_scene_start[] asm("_binary_hub_scene_rgb565_start");
extern const uint8_t hub_scene_end[] asm("_binary_hub_scene_rgb565_end");
extern const uint8_t hub_idle_start[] asm("_binary_hub_idle_idx4_start");
extern const uint8_t hub_idle_end[] asm("_binary_hub_idle_idx4_end");

namespace {
constexpr const char *kTag = "tokibi_hub";
constexpr int kSceneWidth = 172, kSceneHeight = 132, kSprite = 80, kIdleFrames = 24;
constexpr int kIdleFrameMs = 85;
constexpr size_t kFrameBytes = kSprite * kSprite / 2;
constexpr size_t kPaletteBytes = 4 * 16 * 2;
constexpr int64_t kSecond = 1000000;
constexpr int64_t kWorkUs = 25 * 60 * kSecond, kBreakUs = 5 * 60 * kSecond;
constexpr int64_t kDockStaleUs = 120 * kSecond;
constexpr int64_t kNoticeUs = 5000000;  ///< Quanto tempo a faixa de aviso fica na tela.
constexpr uint32_t kBackground = 0x080C0E, kCard = 0x11191B, kBorder = 0x293733;
constexpr uint32_t kInset = 0x0D1517, kText = 0xEFF1E5, kMuted = 0xA5B6B0;
constexpr uint32_t kMint = 0x83E2B5, kGold = 0xDDC289, kActive = 0x214137;
constexpr uint32_t kDenyFill = 0x2B1A1E, kDenyEdge = 0xD97A84;
/// Tempo que o usuário segura "Permitir" para evitar toque acidental em um comando.
constexpr int64_t kHoldUs = 600000;
/// Reenvio da resposta se o PC ainda mostrar o pedido (um byte perdido entre logs e pacote).
constexpr int64_t kPermRetryUs = 1500000;
/// Janela usada só para desenhar a barra de tempo; o PC decide a expiração real.
constexpr int64_t kPermBarUs = 85 * kSecond;

/// Abas fixas para módulos embarcados e resumos vindos do Dock.
enum class Page : uint8_t { Home, Focus, Desktop, Settings, Count };

/// Estados do contador do Gadgets, independentes da aba em exibição.
enum class FocusPhase : uint8_t { Ready, Running, Paused, Done };

/// Sessão local em RAM, com prazos no relógio monotônico do ESP32-S3.
struct FocusSession {
    FocusPhase phase{FocusPhase::Ready};
    int64_t remaining_us{kWorkUs};
    int64_t deadline_us{};
    bool resting{};
};

/// Objetos pertencentes ao LVGL e estado mantido na tarefa de renderização.
struct Hub {
    Page page{Page::Home};
    std::array<lv_obj_t *, size_t(Page::Count)> pages{};
    std::array<lv_obj_t *, size_t(Page::Count)> tabs{};
    std::array<lv_obj_t *, size_t(Page::Count)> tab_labels{};
    lv_obj_t *link{};
    lv_obj_t *home_usb{};
    lv_obj_t *dock_page{};
    lv_obj_t *dock_summary{};
    std::array<lv_obj_t *, 6> dock_cards{};
    std::array<lv_obj_t *, 6> dock_titles{};
    std::array<lv_obj_t *, 6> dock_values{};
    lv_obj_t *phase_label{};
    lv_obj_t *time_label{};
    lv_obj_t *progress{};
    lv_obj_t *focus_action{};
    lv_obj_t *brightness{};
    lv_obj_t *motion{};
    lv_obj_t *sprite{};
    lv_obj_t *perm{};          ///< Tela cheia de permissão, sobre as quatro abas.
    lv_obj_t *perm_count{};
    lv_obj_t *perm_origin{};
    lv_obj_t *perm_tool{};
    lv_obj_t *perm_summary{};
    lv_obj_t *perm_time{};
    lv_obj_t *perm_hold{};
    lv_obj_t *perm_hint{};
    PermState perm_state{};    ///< Cópia local da fila publicada pela tarefa USB.
    uint32_t perm_revision{UINT32_MAX};
    uint64_t perm_drawn_id{};  ///< Pedido cujo texto já está nos rótulos.
    uint64_t perm_sent_id{};   ///< Pedido já respondido, aguardando o PC encerrá-lo.
    size_t perm_index{};
    int64_t perm_hold_start_us{};
    int64_t perm_sent_us{};
    uint8_t perm_sent_tries{};
    bool perm_sent_allow{};
    bool perm_dismissed{};
    lv_obj_t *perm_notice{};   ///< Faixa "Respondido no PC", acima de tudo, por alguns segundos.
    lv_obj_t *perm_notice_title{};
    lv_obj_t *perm_notice_text{};
    uint32_t perm_notice_seq{};
    int64_t perm_notice_until_us{};
    lv_img_dsc_t scene_image{};
    lv_img_dsc_t sprite_image{};
    FocusSession focus{};
    unsigned displayed_seconds{UINT32_MAX};
    unsigned frame{};
    uint8_t outfit{};
    uint32_t last_sequence{};
    uint8_t last_link{UINT8_MAX};
    bool art_ready{};
};

Hub hub{};
// Um quadro de sprite pronto para o LVGL, com dois bytes RGB565 e um byte de alfa.
alignas(4) uint8_t sprite_pixels[kSprite * kSprite * 3];

/// Posiciona um objeto LVGL em coordenadas locais ao pai, sem reescalar a tela.
/// @param[in,out] obj Objeto já criado, pertencente ao LVGL.
/// @param[in] x Origem horizontal em pixels.
/// @param[in] y Origem vertical em pixels.
/// @param[in] w Largura positiva em pixels.
/// @param[in] h Altura positiva em pixels.
void bounds(lv_obj_t *obj, int x, int y, int w, int h)
{
    lv_obj_set_pos(obj, x, y);
    lv_obj_set_size(obj, w, h);
}

/// Aplica uma superfície opaca para tornar a composição e o DMA previsíveis.
/// @param[in,out] obj Objeto LVGL com vida útil igual à da tela.
/// @param[in] fill Cor de fundo RGB888, sem alfa.
/// @param[in] edge Cor da borda RGB888, sem alfa.
/// @param[in] border Largura não negativa da borda, em pixels.
void surface(lv_obj_t *obj, uint32_t fill, uint32_t edge, int border)
{
    lv_obj_remove_style_all(obj);
    lv_obj_set_style_bg_color(obj, lv_color_hex(fill), 0);
    lv_obj_set_style_bg_opa(obj, LV_OPA_COVER, 0);
    lv_obj_set_style_border_color(obj, lv_color_hex(edge), 0);
    lv_obj_set_style_border_width(obj, border, 0);
    lv_obj_set_style_radius(obj, border ? 7 : 0, 0);
    lv_obj_clear_flag(obj, LV_OBJ_FLAG_SCROLLABLE);
}

/// Cria um cartão de fundo com limites explícitos.
/// @param[in,out] parent Objeto pai mantido pelo LVGL.
/// @param[in] x Origem horizontal em pixels.
/// @param[in] y Origem vertical em pixels.
/// @param[in] w Largura positiva em pixels.
/// @param[in] h Altura positiva em pixels.
/// @param[in] color Fundo RGB888.
/// @return Cartão que o LVGL libera com seu pai.
lv_obj_t *card(lv_obj_t *parent, int x, int y, int w, int h, uint32_t color = kCard)
{
    auto *obj = lv_obj_create(parent);
    surface(obj, color, kBorder, 1);
    bounds(obj, x, y, w, h);
    return obj;
}

/// Cria texto de uma linha e limita conteúdo variável ao espaço reservado.
/// @param[in,out] parent Pai LVGL, nunca nulo.
/// @param[in] text String de entrada copiada pelo LVGL.
/// @param[in] x Origem horizontal em pixels.
/// @param[in] y Origem vertical em pixels.
/// @param[in] w Largura positiva em pixels.
/// @param[in] color Cor RGB888.
/// @param[in] font Fonte estática da aplicação.
/// @return Rótulo mantido pelo LVGL.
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
    return obj;
}

/// Cria um alvo de toque com confirmação visual ao pressionar.
/// @param[in,out] parent Pai LVGL, nunca nulo.
/// @param[in] x Origem horizontal em pixels.
/// @param[in] y Origem vertical em pixels.
/// @param[in] w Largura positiva em pixels.
/// @param[in] h Altura positiva em pixels.
/// @return Botão mantido pelo LVGL, sem ação até receber um callback.
lv_obj_t *button(lv_obj_t *parent, int x, int y, int w, int h)
{
    auto *obj = lv_btn_create(parent);
    surface(obj, kCard, kBorder, 1);
    bounds(obj, x, y, w, h);
    lv_obj_set_style_bg_color(obj, lv_color_hex(kActive), LV_STATE_PRESSED);
    lv_obj_set_style_border_color(obj, lv_color_hex(kMint), LV_STATE_PRESSED);
    return obj;
}

/// Centraliza um rótulo no controle.
/// @param[in,out] parent Botão LVGL já dimensionado.
/// @param[in] text Texto inicial terminado em NUL, copiado pelo LVGL.
/// @param[in] w Largura útil do rótulo, em pixels.
/// @return Rótulo para atualizações posteriores da mesma ação.
lv_obj_t *button_label(lv_obj_t *parent, const char *text, int w)
{
    auto *caption = label(parent, text, 0, 0, w);
    lv_obj_set_style_text_align(caption, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_center(caption);
    return caption;
}

/// Mostra somente a aba escolhida e destaca seu botão na navegação persistente.
/// @param[in] page Índice válido do enum Page.
void select_page(Page page)
{
    hub.page = page;
    // Atualiza as quatro abas e suas áreas de conteúdo até a última entrada.
    for (size_t i = 0; i < hub.pages.size(); ++i) {
        const bool current = i == size_t(page);
        if (current) lv_obj_clear_flag(hub.pages[i], LV_OBJ_FLAG_HIDDEN);
        else lv_obj_add_flag(hub.pages[i], LV_OBJ_FLAG_HIDDEN);
        lv_obj_set_style_bg_color(hub.tabs[i], lv_color_hex(current ? kActive : kCard), 0);
        lv_obj_set_style_border_color(hub.tabs[i], lv_color_hex(current ? kMint : kBorder), 0);
        lv_obj_set_style_text_color(hub.tab_labels[i], lv_color_hex(current ? kMint : kMuted), 0);
    }
    ESP_LOGI(kTag, "event=module_opened module=%u", unsigned(page));
}

/// Navega para a aba escolhida pelo botão.
/// @param[in] event Evento de clique com índice Page no contexto do LVGL.
void navigate(lv_event_t *event)
{
    const auto index = reinterpret_cast<uintptr_t>(lv_event_get_user_data(event));
    if (index < size_t(Page::Count)) select_page(static_cast<Page>(index));
}

/// Liga um botão a uma página do Hub.
/// @param[in,out] obj Botão LVGL emprestado que receberá o callback.
/// @param[in] page Identificador válido da aba.
void link_page(lv_obj_t *obj, Page page)
{
    lv_obj_add_event_cb(obj, navigate, LV_EVENT_CLICKED, reinterpret_cast<void *>(size_t(page)));
}

/// Expande apenas a pose atual do Maguinho e invalida sua área de 80×80.
void update_sprite()
{
    if (!hub.art_ready) return;
    const uint8_t *clut = hub_idle_start + hub.outfit * 32;
    const uint8_t *indices = hub_idle_start + kPaletteBytes + hub.frame * kFrameBytes;
    // Converte os índices compactos em pixels com alfa até completar o quadro.
    for (size_t pixel = 0; pixel < kSprite * kSprite; ++pixel) {
        const uint8_t packed = indices[pixel / 2];
        const size_t index = pixel & 1 ? packed & 15 : packed >> 4;
        auto *out = sprite_pixels + pixel * 3;
        out[0] = clut[index * 2];
        out[1] = clut[index * 2 + 1];
        out[2] = index ? LV_OPA_COVER : LV_OPA_TRANSP;
    }
    lv_obj_invalidate(hub.sprite);
}

/// Avança a animação somente quando o Hub está visível e o movimento está ativo.
/// @param[in] timer Handle emprestado pelo LVGL, dispensado nesta rotina.
void animate(lv_timer_t *timer)
{
    (void)timer;
    if (hub.page != Page::Home || !lv_obj_has_state(hub.motion, LV_STATE_CHECKED)) return;
    hub.frame = (hub.frame + 1) % kIdleFrames;
    update_sprite();
}

/// Cria a cena do Hub e os acessos rápidos aos dois primeiros módulos.
void build_home()
{
    auto *page = hub.pages[size_t(Page::Home)];
    auto *guardian = card(page, 0, 0, 178, 204);
    hub.art_ready = hub_scene_end - hub_scene_start == kSceneWidth * kSceneHeight * 2 &&
                    hub_idle_end - hub_idle_start == kPaletteBytes + kFrameBytes * kIdleFrames;
    if (hub.art_ready) {
        hub.scene_image.header.cf = LV_IMG_CF_TRUE_COLOR;
        hub.scene_image.header.w = kSceneWidth;
        hub.scene_image.header.h = kSceneHeight;
        hub.scene_image.data_size = kSceneWidth * kSceneHeight * 2;
        hub.scene_image.data = hub_scene_start;
        auto *art = lv_img_create(guardian);
        lv_img_set_src(art, &hub.scene_image);
        lv_obj_set_pos(art, 2, 2);
        hub.sprite_image.header.cf = LV_IMG_CF_TRUE_COLOR_ALPHA;
        hub.sprite_image.header.w = kSprite;
        hub.sprite_image.header.h = kSprite;
        hub.sprite_image.data_size = sizeof(sprite_pixels);
        hub.sprite_image.data = sprite_pixels;
        hub.sprite = lv_img_create(guardian);
        lv_img_set_src(hub.sprite, &hub.sprite_image);
        lv_obj_set_pos(hub.sprite, 48, 48);
        update_sprite();
    } else {
        ESP_LOGW(kTag, "event=art_unavailable code=asset_size");
    }
    label(guardian, "Tokibi", 12, 145, 144, kGold, &lv_font_montserrat_20);
    label(guardian, "Em repouso", 12, 173, 144, kMuted);

    auto *focus = button(page, 190, 0, 266, 96);
    label(focus, "Foco", 14, 12, 226, kMint, &lv_font_montserrat_20);
    label(focus, "Sessao de 25 min", 14, 46, 226);
    label(focus, "Abrir Pomodoro", 14, 67, 226, kMuted);
    link_page(focus, Page::Focus);

    auto *dock = button(page, 190, 108, 266, 96);
    label(dock, "Do PC", 14, 12, 226, kGold, &lv_font_montserrat_20);
    hub.home_usb = label(dock, "Aguardando envio por USB", 14, 46, 226);
    label(dock, "Abrir resumo do Dock", 14, 67, 226, kMuted);
    link_page(dock, Page::Desktop);
}

/// Calcula o tempo restante e fecha a etapa quando o relógio atinge o prazo.
/// @param[in] now Instante monotônico atual em microssegundos.
/// @return Tempo restante em microssegundos, clamped ao mínimo zero.
int64_t advance_focus(int64_t now)
{
    if (hub.focus.phase == FocusPhase::Running) {
        hub.focus.remaining_us = std::max<int64_t>(0, hub.focus.deadline_us - now);
        if (hub.focus.remaining_us == 0) {
            hub.focus.phase = FocusPhase::Done;
            ESP_LOGI(kTag, "event=focus_complete resting=%d", int(hub.focus.resting));
        }
    }
    return hub.focus.remaining_us;
}

/// Atualiza os rótulos e a barra do módulo Foco a partir da sessão existente.
/// @param[in] force Verdadeiro quando a ação mudou o estado sem mudar os segundos.
void refresh_focus(bool force)
{
    const int64_t us = advance_focus(esp_timer_get_time());
    const unsigned seconds = (us + kSecond - 1) / kSecond;
    if (!force && seconds == hub.displayed_seconds) return;
    hub.displayed_seconds = seconds;
    const bool resting = hub.focus.resting;
    const unsigned total = (resting ? kBreakUs : kWorkUs) / kSecond;
    lv_label_set_text_fmt(hub.time_label, "%02u:%02u", seconds / 60, seconds % 60);
    lv_bar_set_value(hub.progress, 100 - (seconds * 100 / total), LV_ANIM_OFF);
    const char *stage = resting ? "Intervalo" : "Sessao de foco";
    const char *action = "Iniciar";
    switch (hub.focus.phase) {
    case FocusPhase::Ready: break;
    case FocusPhase::Running: action = "Pausar"; break;
    case FocusPhase::Paused: action = "Retomar"; stage = "Sessao pausada"; break;
    case FocusPhase::Done:
        action = resting ? "Novo foco" : "Iniciar pausa";
        stage = resting ? "Pausa concluida" : "Foco concluido";
        break;
    }
    lv_label_set_text(hub.phase_label, stage);
    lv_label_set_text(hub.focus_action, action);
}

/// Inicia, pausa ou retoma o Pomodoro local. Uma etapa concluída permite começar a seguinte.
/// @param[in] event Clique emprestado do LVGL.
void focus_toggle(lv_event_t *event)
{
    (void)event;
    const int64_t now = esp_timer_get_time();
    advance_focus(now);
    if (hub.focus.phase == FocusPhase::Running) {
        hub.focus.phase = FocusPhase::Paused;
    } else {
        if (hub.focus.phase == FocusPhase::Done) {
            hub.focus.resting = !hub.focus.resting;
            hub.focus.remaining_us = hub.focus.resting ? kBreakUs : kWorkUs;
        }
        hub.focus.phase = FocusPhase::Running;
        hub.focus.deadline_us = now + hub.focus.remaining_us;
    }
    ESP_LOGI(kTag, "event=focus_changed phase=%u resting=%d", unsigned(hub.focus.phase),
             int(hub.focus.resting));
    refresh_focus(true);
}

/// Volta ao início do ciclo de foco local.
/// @param[in] event Clique do botão Reiniciar, emprestado do LVGL.
void focus_reset(lv_event_t *event)
{
    (void)event;
    hub.focus = {};
    ESP_LOGI(kTag, "event=focus_reset");
    refresh_focus(true);
}

/// Monta o Pomodoro com comandos de toque e estado independente da navegação.
void build_focus()
{
    auto *page = hub.pages[size_t(Page::Focus)];
    auto *panel = card(page, 0, 0, 456, 204);
    hub.phase_label = label(panel, "Sessao de foco", 22, 12, 398, kMint);
    hub.time_label = label(panel, "25:00", 22, 40, 398, kText, &lv_font_montserrat_28);
    label(panel, "25 min de foco  /  5 min de pausa", 22, 89, 398, kMuted);
    hub.progress = lv_bar_create(panel);
    bounds(hub.progress, 22, 113, 410, 7);
    lv_obj_set_style_bg_color(hub.progress, lv_color_hex(kBorder), LV_PART_MAIN);
    lv_obj_set_style_bg_color(hub.progress, lv_color_hex(kMint), LV_PART_INDICATOR);
    auto *primary = button(panel, 22, 143, 195, 44);
    hub.focus_action = button_label(primary, "Iniciar", 175);
    lv_obj_add_event_cb(primary, focus_toggle, LV_EVENT_CLICKED, nullptr);
    auto *reset = button(panel, 230, 143, 202, 44);
    button_label(reset, "Reiniciar", 175);
    lv_obj_add_event_cb(reset, focus_reset, LV_EVENT_CLICKED, nullptr);
    refresh_focus(true);
}

/// Reserva seis espaços independentes para os resumos enviados pelo Tokibi Dock.
void build_dock()
{
    auto *page = hub.pages[size_t(Page::Desktop)];
    hub.dock_page = label(page, "Tokibi Dock via USB", 0, 1, 456, kText, &lv_font_montserrat_20);
    hub.dock_summary = label(page, "Envie a pagina no formato Estado compacto JSON.", 0, 29, 456, kMuted);
    // Reserva até seis cartões em duas colunas, ocultos até chegar um valor.
    for (size_t i = 0; i < hub.dock_cards.size(); ++i) {
        auto *widget = card(page, (i % 2) * 232, 50 + (i / 2) * 51, 224, 48);
        hub.dock_cards[i] = widget;
        hub.dock_titles[i] = label(widget, "", 8, 4, 204, kGold);
        hub.dock_values[i] = label(widget, "", 8, 24, 204);
        lv_obj_add_flag(widget, LV_OBJ_FLAG_HIDDEN);
    }
}

/// Aplica um snapshot novo e marca os dados antigos após dois minutos.
void refresh_dock()
{
    static DockSnapshot snapshot;  // fora da pilha: o layout da placa deixou o resumo maior
    std::memset(&snapshot, 0, sizeof(snapshot));  // sem temporário de vários KB na pilha
    const bool present = latest_dock_snapshot(snapshot);
    const bool stale = present && esp_timer_get_time() - snapshot.received_us >= kDockStaleUs;
    const uint8_t status = present ? stale ? 4 : 3 : uint8_t(dock_receiver_state());
    const bool changed = hub.last_link != status;
    const bool new_snapshot = present && snapshot.sequence != hub.last_sequence;
    if (!changed && !new_snapshot) return;
    hub.last_link = status;
    if (!present) {
        const bool failed = status == uint8_t(DockReceiverState::Unavailable);
        lv_label_set_text(hub.link, failed ? "USB indisponivel" : "USB sem dados");
        lv_label_set_text(hub.home_usb, failed ? "USB indisponivel" : "Aguardando envio por USB");
        lv_label_set_text(hub.dock_summary, failed ? "O receptor USB ficou indisponivel."
                                                   : "Envie a pagina no formato Estado compacto JSON.");
        return;
    }
    lv_label_set_text(hub.link, stale ? "USB dados antigos" : "USB dados recebidos");
    lv_label_set_text_fmt(hub.home_usb, "%s  %s", stale ? "Dados antigos" : "Recebido", snapshot.clock);
    lv_label_set_text(hub.dock_page, snapshot.page[0] ? snapshot.page : "Tokibi Dock via USB");
    lv_label_set_text_fmt(hub.dock_summary, "CPU %u%%  |  RAM %u%%  |  Envio %s%s",
                          unsigned(snapshot.cpu), unsigned(snapshot.memory), snapshot.clock,
                          stale ? "  (antigo)" : "");
    if (!new_snapshot) return;
    hub.last_sequence = snapshot.sequence;
    hub.outfit = snapshot.outfit;
    update_sprite();
    // Renova apenas os cartões da página aceita e esconde os espaços sem valor.
    for (size_t i = 0; i < hub.dock_cards.size(); ++i) {
        if (i >= snapshot.count) {
            lv_obj_add_flag(hub.dock_cards[i], LV_OBJ_FLAG_HIDDEN);
            continue;
        }
        lv_label_set_text(hub.dock_titles[i], snapshot.cards[i].label);
        lv_label_set_text(hub.dock_values[i], snapshot.cards[i].value);
        lv_obj_clear_flag(hub.dock_cards[i], LV_OBJ_FLAG_HIDDEN);
    }
}

/// Atualiza o percentual durante o arraste e aplica o brilho ao soltar.
/// @param[in] event Evento do slider com valor de 15 a 100, emprestado pelo LVGL.
void brightness_changed(lv_event_t *event)
{
    auto *slider = lv_event_get_target(event);
    const auto value = lv_slider_get_value(slider);
    lv_label_set_text_fmt(hub.brightness, "%d%%", int(value));
    if (lv_event_get_code(event) == LV_EVENT_RELEASED) bsp_display_set_brightness(value);
}

/// Monta os controles locais de brilho e movimento em memória.
void build_settings()
{
    auto *page = hub.pages[size_t(Page::Settings)];
    auto *display = card(page, 0, 0, 456, 95);
    label(display, "Brilho da tela", 16, 10, 330);
    hub.brightness = label(display, "65%", 382, 10, 44, kMint);
    auto *slider = lv_slider_create(display);
    bounds(slider, 22, 50, 409, 18);
    lv_slider_set_range(slider, 15, 100);
    lv_slider_set_value(slider, 65, LV_ANIM_OFF);
    lv_obj_set_style_bg_color(slider, lv_color_hex(kBorder), LV_PART_MAIN);
    lv_obj_set_style_bg_color(slider, lv_color_hex(kMint), LV_PART_INDICATOR);
    lv_obj_set_style_bg_color(slider, lv_color_hex(kGold), LV_PART_KNOB);
    lv_obj_set_ext_click_area(slider, 13);
    lv_obj_add_event_cb(slider, brightness_changed, LV_EVENT_VALUE_CHANGED, nullptr);
    lv_obj_add_event_cb(slider, brightness_changed, LV_EVENT_RELEASED, nullptr);

    auto *companion = card(page, 0, 106, 456, 98);
    label(companion, "Movimento do Tokibi", 16, 14, 314);
    label(companion, "Mantem o personagem animado no Hub.", 16, 49, 320, kMuted);
    hub.motion = lv_switch_create(companion);
    bounds(hub.motion, 368, 23, 64, 44);
    constexpr auto checked_indicator = lv_style_selector_t(LV_PART_INDICATOR) | lv_style_selector_t(LV_STATE_CHECKED);
    lv_obj_set_style_bg_color(hub.motion, lv_color_hex(kActive), checked_indicator);
    lv_obj_add_state(hub.motion, LV_STATE_CHECKED);
}

/// Pedido exibido agora, com o índice limitado ao tamanho atual da fila.
/// @return Ponteiro para a cópia local ou nulo quando não há pedido.
const PermRequest *current_perm()
{
    if (!hub.perm_state.count) return nullptr;
    if (hub.perm_index >= hub.perm_state.count) hub.perm_index = hub.perm_state.count - 1;
    return &hub.perm_state.items[hub.perm_index];
}

/// Envia a decisão do usuário ao PC e trava novos envios para o mesmo pedido.
/// @param[in] allow Verdadeiro para permitir uma vez, falso para negar.
void perm_answer(bool allow)
{
    const auto *cur = current_perm();
    if (!cur || hub.perm_sent_id == cur->id) return;
    const bool sent = dock_send_permission_answer(cur->id, allow);
    ESP_LOGI(kTag, "event=perm_answer id=%u allow=%d sent=%d", unsigned(cur->id), int(allow), int(sent));
    if (!sent) {
        lv_label_set_text(hub.perm_hint, "USB indisponivel. Responda no PC.");
        return;
    }
    hub.perm_sent_id = cur->id;
    hub.perm_sent_allow = allow;
    hub.perm_sent_us = esp_timer_get_time();
    hub.perm_sent_tries = 1;
    lv_label_set_text(hub.perm_hint, allow ? "Permitido. Enviando ao PC..." : "Negado. Enviando ao PC...");
}

/// Toque em Negar: resposta imediata, sem exigir toque longo.
void perm_deny_clicked(lv_event_t *event)
{
    (void)event;
    perm_answer(false);
}

/// Início do toque em Permitir: começa a contar o tempo de segurar.
void perm_allow_pressed(lv_event_t *event)
{
    (void)event;
    hub.perm_hold_start_us = esp_timer_get_time();
}

/// Soltar (ou arrastar para fora) cancela a permissão antes de completar o tempo.
void perm_allow_released(lv_event_t *event)
{
    (void)event;
    hub.perm_hold_start_us = 0;
    lv_bar_set_value(hub.perm_hold, 0, LV_ANIM_OFF);
}

/// Avança a barra de "segurar" e responde Permitir quando completa 0,6 s.
/// @param[in] timer Handle do LVGL, dispensado nesta rotina.
void perm_hold_tick(lv_timer_t *timer)
{
    (void)timer;
    if (!hub.perm_hold_start_us) return;
    const int64_t held = esp_timer_get_time() - hub.perm_hold_start_us;
    lv_bar_set_value(hub.perm_hold, int(std::min<int64_t>(100, held * 100 / kHoldUs)), LV_ANIM_OFF);
    if (held < kHoldUs) return;
    hub.perm_hold_start_us = 0;
    lv_bar_set_value(hub.perm_hold, 0, LV_ANIM_OFF);
    perm_answer(true);
}

/// Navega entre os pedidos da fila (dado de usuário: -1 anterior, +1 próximo).
/// @param[in] event Clique com o passo no contexto do LVGL.
void perm_step(lv_event_t *event)
{
    const auto step = reinterpret_cast<intptr_t>(lv_event_get_user_data(event));
    const int next = int(hub.perm_index) + int(step);
    if (next < 0 || next >= int(hub.perm_state.count)) return;
    hub.perm_index = size_t(next);
    hub.perm_drawn_id = 0;
}

/// Fecha a tela sem responder: o pedido continua valendo até o PC desistir e voltar ao diálogo normal.
void perm_dismiss(lv_event_t *event)
{
    (void)event;
    hub.perm_dismissed = true;
}

/// Fecha a faixa de aviso ao toque.
void perm_notice_clicked(lv_event_t *event)
{
    (void)event;
    hub.perm_notice_until_us = 0;
    lv_obj_add_flag(hub.perm_notice, LV_OBJ_FLAG_HIDDEN);
}

/// Mostra a faixa quando o PC encerrou um pedido que o deck não respondeu (respondido no PC, expirado ou cancelado).
/// @param[in] state Fila recebida; `notice_seq` só avança quando há aviso novo.
/// @param[in] now Instante monotônico atual, em microssegundos.
void show_perm_notice(const PermState &state, int64_t now)
{
    if (state.notice_seq == hub.perm_notice_seq) return;
    hub.perm_notice_seq = state.notice_seq;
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
    lv_label_set_text(hub.perm_notice_title, title);
    lv_label_set_text_fmt(hub.perm_notice_text, "%s / %s. %s", state.notice_project, state.notice_tool, hint);
    hub.perm_notice_until_us = now + kNoticeUs;
    lv_obj_clear_flag(hub.perm_notice, LV_OBJ_FLAG_HIDDEN);
    lv_obj_move_foreground(hub.perm_notice);
    // Se o pedido encerrado estava aberto para resposta, não deixa o usuário tocar em algo já resolvido.
    hub.perm_hold_start_us = 0;
    lv_bar_set_value(hub.perm_hold, 0, LV_ANIM_OFF);
}

/// Cria a tela cheia de permissão (oculta até chegar um pedido). Fica por último para cobrir as abas.
/// @param[in,out] root Tela principal do LVGL.
void build_permission(lv_obj_t *root)
{
    hub.perm = lv_obj_create(root);
    surface(hub.perm, kBackground, kBackground, 0);
    bounds(hub.perm, 0, 0, 480, 320);
    label(hub.perm, "Permissao pedida", 12, 14, 200, kGold, &lv_font_montserrat_20);
    auto *prev = button(hub.perm, 226, 6, 44, 36);
    button_label(prev, "<", 30);
    lv_obj_add_event_cb(prev, perm_step, LV_EVENT_CLICKED, reinterpret_cast<void *>(intptr_t(-1)));
    hub.perm_count = label(hub.perm, "1 de 1", 274, 15, 66, kMuted);
    lv_obj_set_style_text_align(hub.perm_count, LV_TEXT_ALIGN_CENTER, 0);
    auto *next = button(hub.perm, 344, 6, 44, 36);
    button_label(next, ">", 30);
    lv_obj_add_event_cb(next, perm_step, LV_EVENT_CLICKED, reinterpret_cast<void *>(intptr_t(1)));
    auto *close = button(hub.perm, 424, 6, 44, 36);
    button_label(close, "X", 30);
    lv_obj_add_event_cb(close, perm_dismiss, LV_EVENT_CLICKED, nullptr);
    auto *rule = lv_obj_create(hub.perm);
    surface(rule, kBorder, kBorder, 0);
    bounds(rule, 12, 46, 456, 1);

    auto *panel = card(hub.perm, 12, 56, 456, 146);
    hub.perm_origin = label(panel, "", 14, 8, 428, kMint);
    hub.perm_tool = label(panel, "", 14, 32, 428, kText, &lv_font_montserrat_20);
    hub.perm_summary = label(panel, "", 14, 64, 428);
    lv_label_set_long_mode(hub.perm_summary, LV_LABEL_LONG_WRAP);
    lv_obj_set_height(hub.perm_summary, 72);
    hub.perm_time = lv_bar_create(hub.perm);
    bounds(hub.perm_time, 12, 210, 456, 6);
    lv_obj_set_style_bg_color(hub.perm_time, lv_color_hex(kBorder), LV_PART_MAIN);
    lv_obj_set_style_bg_color(hub.perm_time, lv_color_hex(kGold), LV_PART_INDICATOR);
    lv_bar_set_range(hub.perm_time, 0, 100);

    auto *deny = button(hub.perm, 12, 226, 150, 60);
    surface(deny, kDenyFill, kDenyEdge, 1);
    button_label(deny, "Negar", 130);
    lv_obj_add_event_cb(deny, perm_deny_clicked, LV_EVENT_CLICKED, nullptr);

    auto *allow = button(hub.perm, 174, 226, 294, 60);
    surface(allow, kActive, kMint, 1);
    auto *allow_text = label(allow, "Segure para permitir", 0, 10, 270, kMint);
    lv_obj_set_style_text_align(allow_text, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_align(allow_text, LV_ALIGN_TOP_MID, 0, 10);
    hub.perm_hold = lv_bar_create(allow);
    bounds(hub.perm_hold, 14, 42, 264, 8);
    lv_obj_clear_flag(hub.perm_hold, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_style_bg_color(hub.perm_hold, lv_color_hex(kBorder), LV_PART_MAIN);
    lv_obj_set_style_bg_color(hub.perm_hold, lv_color_hex(kMint), LV_PART_INDICATOR);
    lv_bar_set_range(hub.perm_hold, 0, 100);
    lv_obj_add_event_cb(allow, perm_allow_pressed, LV_EVENT_PRESSED, nullptr);
    lv_obj_add_event_cb(allow, perm_allow_released, LV_EVENT_RELEASED, nullptr);
    lv_obj_add_event_cb(allow, perm_allow_released, LV_EVENT_PRESS_LOST, nullptr);

    hub.perm_hint = label(hub.perm, "", 12, 296, 456, kMuted);
    lv_obj_add_flag(hub.perm, LV_OBJ_FLAG_HIDDEN);
    lv_timer_create(perm_hold_tick, 30, nullptr);

    // Faixa de aviso no topo, acima da tela de permissão. Tocar nela a fecha.
    hub.perm_notice = lv_obj_create(root);
    surface(hub.perm_notice, kCard, kGold, 2);
    bounds(hub.perm_notice, 0, 0, 480, 52);
    lv_obj_add_event_cb(hub.perm_notice, perm_notice_clicked, LV_EVENT_CLICKED, nullptr);
    hub.perm_notice_title = label(hub.perm_notice, "", 12, 4, 450, kGold, &lv_font_montserrat_20);
    hub.perm_notice_text = label(hub.perm_notice, "", 12, 28, 450, kMuted);
    lv_obj_add_flag(hub.perm_notice, LV_OBJ_FLAG_HIDDEN);
}

/// Sincroniza a tela de permissão com a fila vinda do PC: mostra, esconde, reenvia respostas e desenha o prazo.
void refresh_permission()
{
    static PermState incoming;
    const int64_t now = esp_timer_get_time();
    if (latest_permission_state(incoming) && incoming.revision != hub.perm_revision) {
        // Pedido novo reabre a tela mesmo que o usuário a tenha fechado antes.
        if (incoming.count > hub.perm_state.count) hub.perm_dismissed = false;
        hub.perm_state = incoming;
        hub.perm_revision = incoming.revision;
        show_perm_notice(incoming, now);
    }
    if (hub.perm_notice_until_us && now >= hub.perm_notice_until_us) {
        hub.perm_notice_until_us = 0;
        lv_obj_add_flag(hub.perm_notice, LV_OBJ_FLAG_HIDDEN);
    }
    // Descarta localmente os vencidos; o PC também envia o encerramento.
    for (uint8_t i = 0; i < hub.perm_state.count;) {
        if (hub.perm_state.items[i].deadline_us > now) {
            ++i;
            continue;
        }
        std::memmove(&hub.perm_state.items[i], &hub.perm_state.items[i + 1],
                     sizeof(PermRequest) * (hub.perm_state.count - i - 1));
        --hub.perm_state.count;
    }
    const auto *cur = current_perm();
    if (hub.perm_sent_id) {
        bool pending = false;
        // O PC encerra o pedido ao receber a resposta; se ele ainda existe, reenvia algumas vezes.
        for (uint8_t i = 0; i < hub.perm_state.count; ++i)
            if (hub.perm_state.items[i].id == hub.perm_sent_id) pending = true;
        if (!pending) {
            hub.perm_sent_id = 0;
            hub.perm_sent_tries = 0;
            hub.perm_drawn_id = 0;
        } else if (now - hub.perm_sent_us >= kPermRetryUs && hub.perm_sent_tries < 3) {
            dock_send_permission_answer(hub.perm_sent_id, hub.perm_sent_allow);
            hub.perm_sent_us = now;
            ++hub.perm_sent_tries;
        }
    }
    if (!cur || hub.perm_dismissed) {
        if (!lv_obj_has_flag(hub.perm, LV_OBJ_FLAG_HIDDEN)) {
            lv_obj_add_flag(hub.perm, LV_OBJ_FLAG_HIDDEN);
            hub.perm_hold_start_us = 0;
            hub.perm_drawn_id = 0;
        }
        return;
    }
    if (lv_obj_has_flag(hub.perm, LV_OBJ_FLAG_HIDDEN)) lv_obj_clear_flag(hub.perm, LV_OBJ_FLAG_HIDDEN);
    if (hub.perm_drawn_id != cur->id) {
        hub.perm_drawn_id = cur->id;
        lv_label_set_text_fmt(hub.perm_origin, "%s  /  %s", cur->provider, cur->project);
        lv_label_set_text(hub.perm_tool, cur->tool);
        lv_label_set_text(hub.perm_summary, cur->summary);
        lv_label_set_text(hub.perm_hint, hub.perm_sent_id == cur->id ? "Enviando ao PC..." : "Expira e volta ao PC se ninguem responder.");
    }
    lv_label_set_text_fmt(hub.perm_count, "%u de %u", unsigned(hub.perm_index + 1), unsigned(hub.perm_state.count));
    const int64_t left = cur->deadline_us - now;
    lv_bar_set_value(hub.perm_time, int(std::clamp<int64_t>(left * 100 / kPermBarUs, 0, 100)), LV_ANIM_OFF);
}

/// Atualiza relógio local e estado USB sem bloquear o ciclo de renderização.
/// @param[in] timer Handle do LVGL, dispensado nesta rotina.
void refresh(lv_timer_t *timer)
{
    (void)timer;
    refresh_focus(false);
    refresh_dock();
    refresh_permission();
}
}

/// Cria a tela persistente de 480×320 sobre o LCD que já mostrou o boot.
void open_gadgets_hub()
{
    auto *root = lv_scr_act();
    surface(root, kBackground, kBackground, 0);
    label(root, "Tokibi Gadgets", 12, 13, 259, kText, &lv_font_montserrat_20);
    hub.link = label(root, "USB sem dados", 278, 17, 190, kMint);
    lv_obj_set_style_text_align(hub.link, LV_TEXT_ALIGN_RIGHT, 0);
    auto *rule = lv_obj_create(root);
    surface(rule, kBorder, kBorder, 0);
    bounds(rule, 12, 46, 456, 1);
    constexpr const char *names[] = {"Hub", "Foco", "Do PC", "Ajustes"};
    // Monta as quatro superfícies e os quatro alvos de navegação, com altura de 44 pixels.
    for (size_t i = 0; i < hub.pages.size(); ++i) {
        hub.pages[i] = lv_obj_create(root);
        surface(hub.pages[i], kBackground, kBackground, 0);
        bounds(hub.pages[i], 12, 55, 456, 204);
        hub.tabs[i] = button(root, 12 + i * 116, 268, 108, 44);
        hub.tab_labels[i] = button_label(hub.tabs[i], names[i], 96);
        link_page(hub.tabs[i], static_cast<Page>(i));
    }
    build_home();
    build_focus();
    build_dock();
    build_settings();
    build_permission(root);
    select_page(Page::Home);
    lv_timer_create(animate, kIdleFrameMs, nullptr);
    lv_timer_create(refresh, 200, nullptr);
    ESP_LOGI(kTag, "event=ui_created modules=4");
}
