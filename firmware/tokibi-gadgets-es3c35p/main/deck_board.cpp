// Grade 4×3 da página "Do PC": cartões no estilo do Mapa de widgets, nos tamanhos escolhidos no app.
// Cada cartão é um objeto só, pintado inteiro em `draw_card`; o desenho espelha
// `apps/windows/frontend/src/components/gadgets-board-screen.ts`. Mudou aqui, mude lá.
// Música, volume, pomodoro e atalhos respondem ao toque: `layout` diz onde fica cada botão e o toque vai ao
// PC pela USB (pacote 0x12).
#include "deck_board.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "esp_heap_caps.h"
#include "tk_fonts.h"

namespace {

constexpr int kMaxTiles = 12;
constexpr int kAreaY = 40;                    ///< A grade fica entre o cabeçalho e o menu de baixo.
constexpr int kAreaH = 228;
constexpr int kStepX = 116, kStepY = 77;      ///< Passo de uma célula (largura/altura + respiro).

constexpr uint32_t kCardBg = 0x15161A, kCardLine = 0x2A2C32, kTitle = 0xF4F5F7, kSub = 0x9A9DA6;
constexpr uint32_t kContext = 0x8B8E97, kTrack = 0x2A2E38, kDark = 0x101114;
constexpr uint32_t kIce = 0xB5DBFC, kSky = 0x7DC8FF, kViolet = 0xB8B1FF, kMint = 0x65DCCC;
constexpr uint32_t kLeaf = 0xB6DC82, kLilac = 0xDFADFF, kRose = 0xEFA9CF, kCoral = 0xFF9EA1;
constexpr uint32_t kSolar = 0xF7D783, kBlue = 0x91ADFF, kPlain = 0xC3C9D8, kRed = 0xFF7B7B;
constexpr uint32_t kSun = 0xFBBF24, kMoon = 0xF5E6B3, kCloud = 0xC7D2E0, kCloudDark = 0x8B97A8;
constexpr uint32_t kGold = 0xE3B96A;

/// Desenho escolhido pelo PC para o cartão.
enum class Icon : uint8_t {
    Dot, Sun, Moon, Partly, Night, Cloud, Rain, Storm, Snow, Wind, Fog, Clock,
    Cpu, Gpu, Ram, Net, Battery, Eq, Note, Volume, Mute, Focus, Agents, Game, Library,
    Home, Star, Bell, Chip, Globe, Bot,
};

struct Tile {
    lv_obj_t *root{};
    DockBoardCard data{};
    float shown{};          ///< Porcentagem desenhada, seguindo o valor real aos poucos.
    lv_area_t moving{};     ///< Trecho animado, relativo ao cartão (vazio quando x2 < x1).
    lv_color_t *picture{};  ///< Capa redimensionada para este cartão (PSRAM).
    int picture_w{}, picture_h{};
    uint32_t picture_id{};
    lv_img_dsc_t image{};
    int8_t pressed{-1};   ///< Botão sob o dedo (índice em `Controls`), -1 sem toque.
    uint8_t holding{};    ///< Campos mudados pelo toque que ainda não voltaram do PC (`kHold*`).
    uint32_t held_at{};   ///< Quando o toque mudou o cartão.
    uint32_t sent_at{};   ///< Último volume enviado durante o arraste.
    int8_t sent{-1};
};

constexpr uint8_t kHoldLevel = 1, kHoldMute = 2, kHoldLive = 4;
constexpr uint32_t kHoldMs = 1500;  ///< Tempo que o valor tocado vale antes de voltar a seguir o PC.

struct Board {
    lv_obj_t *area{};
    lv_obj_t *dots{};
    lv_obj_t *head{};          ///< Ícone da página, ao lado do título.
    Icon head_icon{Icon::Dot};
    bool head_shown{};
    Tile tiles[kMaxTiles]{};
    int count{};
    uint8_t page_index{};
    uint8_t page_count{};
};

Board board;
uint16_t *cover_pixels{};  ///< Última capa recebida (RGB565), copiada do receptor.
uint32_t cover_id{}, cover_version{};

// ---------------------------------------------------------------- Primitivas

void disc(lv_draw_ctx_t *ctx, float cx, float cy, float r, uint32_t color, lv_opa_t opa = LV_OPA_COVER)
{
    lv_draw_rect_dsc_t dsc;
    lv_draw_rect_dsc_init(&dsc);
    dsc.bg_color = lv_color_hex(color);
    dsc.bg_opa = opa;
    dsc.radius = LV_RADIUS_CIRCLE;
    const int radius = static_cast<int>(lroundf(r));
    const int x = static_cast<int>(lroundf(cx)), y = static_cast<int>(lroundf(cy));
    const lv_area_t area = {static_cast<lv_coord_t>(x - radius), static_cast<lv_coord_t>(y - radius),
                            static_cast<lv_coord_t>(x + radius), static_cast<lv_coord_t>(y + radius)};
    lv_draw_rect(ctx, &dsc, &area);
}

/// Retângulo de (x1,y1) até (x2,y2), sem incluir a borda de fim, como no SVG do editor.
void box(lv_draw_ctx_t *ctx, float x1, float y1, float x2, float y2, int radius, uint32_t color,
         lv_opa_t opa = LV_OPA_COVER)
{
    if (x2 - x1 < 1.0f || y2 - y1 < 1.0f) return;
    lv_draw_rect_dsc_t dsc;
    lv_draw_rect_dsc_init(&dsc);
    dsc.bg_color = lv_color_hex(color);
    dsc.bg_opa = opa;
    dsc.radius = radius;
    const lv_area_t area = {static_cast<lv_coord_t>(lroundf(x1)), static_cast<lv_coord_t>(lroundf(y1)),
                            static_cast<lv_coord_t>(lroundf(x2) - 1), static_cast<lv_coord_t>(lroundf(y2) - 1)};
    lv_draw_rect(ctx, &dsc, &area);
}

void line(lv_draw_ctx_t *ctx, float x1, float y1, float x2, float y2, int width, uint32_t color)
{
    lv_draw_line_dsc_t dsc;
    lv_draw_line_dsc_init(&dsc);
    dsc.color = lv_color_hex(color);
    dsc.width = width;
    dsc.round_start = 1;
    dsc.round_end = 1;
    const lv_point_t a = {static_cast<lv_coord_t>(lroundf(x1)), static_cast<lv_coord_t>(lroundf(y1))};
    const lv_point_t b = {static_cast<lv_coord_t>(lroundf(x2)), static_cast<lv_coord_t>(lroundf(y2))};
    lv_draw_line(ctx, &dsc, &a, &b);
}

/// Arco em graus (0° às 3 horas, sentido horário). `sweep` de 360 desenha o anel inteiro.
void arc(lv_draw_ctx_t *ctx, float cx, float cy, float r, int width, int start, int sweep, uint32_t color)
{
    if (sweep <= 0) return;
    lv_draw_arc_dsc_t dsc;
    lv_draw_arc_dsc_init(&dsc);
    dsc.color = lv_color_hex(color);
    dsc.width = width;
    dsc.rounded = 1;
    const lv_point_t center = {static_cast<lv_coord_t>(lroundf(cx)), static_cast<lv_coord_t>(lroundf(cy))};
    const uint16_t from = sweep >= 360 ? 0 : static_cast<uint16_t>(start % 360);
    const uint16_t to = sweep >= 360 ? 360 : static_cast<uint16_t>((start + sweep) % 360);
    lv_draw_arc(ctx, &dsc, &center, static_cast<uint16_t>(lroundf(r)), from, to);
}

// ---------------------------------------------------------------- Texto

int width_of(const lv_font_t *font, const char *text, size_t length)
{
    return lv_txt_get_width(text, static_cast<uint32_t>(length), font, 0, LV_TEXT_FLAG_NONE);
}

int width_of(const lv_font_t *font, const char *text)
{
    return width_of(font, text, std::strlen(text));
}

/// Volta até o começo de um caractere UTF-8.
size_t char_start(const char *text, size_t at)
{
    while (at > 0 && (static_cast<uint8_t>(text[at]) & 0xC0) == 0x80) --at;
    return at;
}

/// Copia `text` para `out`, cortando com "..." o que passar de `max` pixels.
void fit(const lv_font_t *font, const char *text, size_t length, int max, char *out, size_t capacity, bool more)
{
    size_t keep = LV_MIN(length, capacity - 4);
    keep = keep < length ? char_start(text, keep) : keep;
    if (!more && keep == length && width_of(font, text, keep) <= max) {
        std::memcpy(out, text, keep);
        out[keep] = '\0';
        return;
    }
    const int dots = width_of(font, "...");
    while (keep > 0 && width_of(font, text, keep) + dots > max) keep = char_start(text, keep - 1);
    while (keep > 0 && text[keep - 1] == ' ') --keep;
    std::memcpy(out, text, keep);
    std::memcpy(out + keep, "...", 4);
}

enum class Align : uint8_t { Left, Center, Right };

/// Uma linha de texto apoiada na linha de base `baseline`, com no máximo `w` pixels a partir de `x`.
int text(lv_draw_ctx_t *ctx, int x, int baseline, int w, const lv_font_t *font, uint32_t color,
         const char *value, Align align = Align::Left)
{
    if (w < 8 || !value[0]) return 0;
    char shown[72];
    fit(font, value, std::strlen(value), w, shown, sizeof(shown), false);
    const int used = width_of(font, shown);
    if (align == Align::Center) x += (w - used) / 2;
    if (align == Align::Right) x += w - used;
    lv_draw_label_dsc_t dsc;
    lv_draw_label_dsc_init(&dsc);
    dsc.font = font;
    dsc.color = lv_color_hex(color);
    const int top = baseline - (font->line_height - font->base_line);
    const lv_area_t area = {static_cast<lv_coord_t>(x), static_cast<lv_coord_t>(top),
                            static_cast<lv_coord_t>(x + used + 8),
                            static_cast<lv_coord_t>(top + font->line_height - 1)};
    lv_draw_label(ctx, &dsc, &area, shown, nullptr);
    return used;
}

/// Texto em até duas linhas, quebrando entre palavras. @return Linhas usadas.
int text2(lv_draw_ctx_t *ctx, int x, int baseline, int w, int step, const lv_font_t *font, uint32_t color,
          const char *value, Align align = Align::Left)
{
    const size_t length = std::strlen(value);
    if (!length) return 0;
    if (width_of(font, value) <= w) {
        text(ctx, x, baseline, w, font, color, value, align);
        return 1;
    }
    size_t split = 0;
    for (size_t i = 1; i < length && i < 70; ++i) {
        if (value[i] == ' ' && width_of(font, value, i) <= w) split = i;
    }
    if (!split) {
        text(ctx, x, baseline, w, font, color, value, align);
        return 1;
    }
    char first[72];
    std::memcpy(first, value, split);
    first[split] = '\0';
    text(ctx, x, baseline, w, font, color, first, align);
    text(ctx, x, baseline + step, w, font, color, value + split + 1, align);
    return 2;
}

/// Indica se o texto só tem os sinais das fontes de números grandes.
bool numeric(const char *value)
{
    if (!value[0]) return false;
    for (const char *p = value; *p; ++p) {
        const auto c = static_cast<uint8_t>(*p);
        if ((c >= '0' && c <= '9') || std::strchr(" %+,-./:C", c)) continue;
        if (c == 0xC2 && static_cast<uint8_t>(p[1]) == 0xB0) {
            ++p;
            continue;
        }
        return false;
    }
    return true;
}

/// Dado principal: número grande quando couber, senão texto. @return Largura usada.
int headline(lv_draw_ctx_t *ctx, int x, int baseline, int w, int size, const char *value,
             Align align = Align::Left)
{
    if (numeric(value)) {
        const lv_font_t *fonts[] = {&tk_num_68, &tk_num_44, &tk_num_28};
        const int sizes[] = {68, 44, 28};
        for (int i = 0; i < 3; ++i) {
            if (sizes[i] > size || width_of(fonts[i], value) > w) continue;
            return text(ctx, x, baseline, w, fonts[i], kTitle, value, align);
        }
    }
    // Texto com unidade ("1,8 MB/s"): a maior fonte que couber inteira.
    const lv_font_t *fallback[] = {&tk_font_24, &tk_font_18, &tk_font_14};
    int pick = size >= 28 ? 0 : 1;
    while (pick < 2 && width_of(fallback[pick], value) > w) ++pick;
    return text(ctx, x, baseline, w, fallback[pick], kTitle, value, align);
}

// ---------------------------------------------------------------- Ícones

/// Nuvem formada por três círculos e uma base arredondada. `w` é a largura total.
void cloud(lv_draw_ctx_t *ctx, float cx, float cy, float w, uint32_t color)
{
    disc(ctx, cx - 0.22f * w, cy, 0.18f * w, color);
    disc(ctx, cx + 0.02f * w, cy - 0.09f * w, 0.26f * w, color);
    disc(ctx, cx + 0.25f * w, cy + 0.02f * w, 0.17f * w, color);
    box(ctx, cx - 0.40f * w, cy - 0.01f * w, cx + 0.42f * w, cy + 0.19f * w, LV_RADIUS_CIRCLE, color);
}

void sun(lv_draw_ctx_t *ctx, float cx, float cy, float r, uint32_t now)
{
    const int width = LV_MAX(2, static_cast<int>(r / 5));
    const float spin = now / 2400.0f;
    disc(ctx, cx, cy, r, kSun);
    // Oito raios girando devagar em volta do disco.
    for (int i = 0; i < 8; ++i) {
        const float a = spin + i * 0.7853982f;
        line(ctx, cx + cosf(a) * r * 1.35f, cy + sinf(a) * r * 1.35f, cx + cosf(a) * r * 1.75f,
             cy + sinf(a) * r * 1.75f, width, kSun);
    }
}

void moon(lv_draw_ctx_t *ctx, float cx, float cy, float r, uint32_t now)
{
    disc(ctx, cx, cy, r, kMoon);
    disc(ctx, cx + r * 0.45f, cy - r * 0.28f, r * 0.82f, kCardBg);
    // Três estrelas piscando em tempos diferentes.
    for (int i = 0; i < 3; ++i) {
        const float twinkle = 0.5f + 0.5f * sinf(now / 420.0f + i * 2.1f);
        disc(ctx, cx + r * (0.9f + 0.28f * i), cy - r * (0.9f - 0.55f * i), 1.0f + twinkle * r * 0.08f, kMoon);
    }
}

/// Gotas ou flocos caindo abaixo da nuvem.
void falling(lv_draw_ctx_t *ctx, float x, float y, float s, uint32_t now, bool snow)
{
    const float top = y + 0.62f * s, height = 0.32f * s;
    for (int i = 0; i < 4; ++i) {
        const uint32_t period = snow ? 2200 : 850;
        const float f = ((now + i * period / 4 + (i % 2) * 130) % period) / static_cast<float>(period);
        const float px = x + s * (0.24f + 0.17f * i) + (snow ? sinf(now / 500.0f + i) * s * 0.04f : -f * s * 0.05f);
        const float py = top + f * height;
        if (snow) disc(ctx, px, py, LV_MAX(1.5f, s * 0.033f), kTitle);
        else line(ctx, px, py, px - s * 0.03f, py + s * 0.07f, LV_MAX(2, static_cast<int>(s / 26)), kSky);
    }
}

void draw_weather(lv_draw_ctx_t *ctx, Icon kind, float x, float y, float s, uint32_t now)
{
    const float drift = sinf(now / 1100.0f) * s * 0.055f;
    switch (kind) {
    case Icon::Sun:
        sun(ctx, x + s * 0.5f, y + s * 0.5f, s * 0.24f, now);
        break;
    case Icon::Moon:
        moon(ctx, x + s * 0.45f, y + s * 0.52f, s * 0.30f, now);
        break;
    case Icon::Partly:
        sun(ctx, x + s * 0.62f, y + s * 0.36f, s * 0.17f, now);
        cloud(ctx, x + s * 0.44f + drift, y + s * 0.62f, s * 0.74f, kCloud);
        break;
    case Icon::Night:
        moon(ctx, x + s * 0.56f, y + s * 0.34f, s * 0.20f, now);
        cloud(ctx, x + s * 0.44f + drift, y + s * 0.62f, s * 0.74f, kCloudDark);
        break;
    case Icon::Rain:
    case Icon::Snow:
        cloud(ctx, x + s * 0.5f + drift, y + s * 0.38f, s * 0.82f, kind == Icon::Rain ? kCloudDark : kCloud);
        falling(ctx, x, y, s, now, kind == Icon::Snow);
        break;
    case Icon::Storm: {
        cloud(ctx, x + s * 0.5f + drift, y + s * 0.36f, s * 0.82f, kCloudDark);
        const uint32_t t = now % 1900;
        const bool flash = t < 240 || (t > 340 && t < 460);
        const uint32_t color = flash ? kSun : 0x7C6A2A;
        const int width = LV_MAX(2, static_cast<int>(s / 18));
        line(ctx, x + s * 0.55f, y + s * 0.54f, x + s * 0.44f, y + s * 0.73f, width, color);
        line(ctx, x + s * 0.44f, y + s * 0.73f, x + s * 0.56f, y + s * 0.73f, width, color);
        line(ctx, x + s * 0.56f, y + s * 0.73f, x + s * 0.46f, y + s * 0.93f, width, color);
        break;
    }
    case Icon::Wind:
    case Icon::Fog: {
        if (kind == Icon::Fog) cloud(ctx, x + s * 0.5f, y + s * 0.34f, s * 0.70f, kCloudDark);
        const float first = kind == Icon::Fog ? 0.62f : 0.30f;
        const float gap = kind == Icon::Fog ? 0.13f : 0.20f;
        for (int i = 0; i < 3; ++i) {
            const float shift = sinf(now / 600.0f + i * 1.7f) * s * 0.09f;
            line(ctx, x + s * (0.18f + 0.05f * i) + shift, y + s * (first + gap * i),
                 x + s * (0.72f + 0.05f * (i % 2)) + shift, y + s * (first + gap * i),
                 LV_MAX(2, static_cast<int>(s / 16)), kCloud);
        }
        break;
    }
    default:
        cloud(ctx, x + s * 0.60f - drift, y + s * 0.40f, s * 0.56f, kCloudDark);
        cloud(ctx, x + s * 0.43f + drift, y + s * 0.60f, s * 0.76f, kCloud);
        break;
    }
}

void triangle(lv_draw_ctx_t *ctx, float x1, float y1, float x2, float y2, float x3, float y3, uint32_t color);

Icon icon_of(const char *name)
{
    static const struct { const char *name; Icon icon; } table[] = {
        {"clear_day", Icon::Sun}, {"clear_night", Icon::Moon}, {"partly_cloudy", Icon::Partly},
        {"night_cloudy", Icon::Night}, {"cloudy", Icon::Cloud}, {"rain", Icon::Rain}, {"storm", Icon::Storm},
        {"snow", Icon::Snow}, {"wind", Icon::Wind}, {"fog", Icon::Fog}, {"clock", Icon::Clock},
        {"cpu", Icon::Cpu}, {"gpu", Icon::Gpu}, {"ram", Icon::Ram}, {"net", Icon::Net},
        {"battery", Icon::Battery}, {"eq", Icon::Eq}, {"note", Icon::Note}, {"volume", Icon::Volume},
        {"mute", Icon::Mute}, {"focus", Icon::Focus}, {"agents", Icon::Agents}, {"game", Icon::Game},
        {"library", Icon::Library}, {"home", Icon::Home}, {"star", Icon::Star}, {"bell", Icon::Bell},
        {"chip", Icon::Chip}, {"globe", Icon::Globe}, {"bot", Icon::Bot},
    };
    for (const auto &entry : table) {
        if (std::strcmp(name, entry.name) == 0) return entry.icon;
    }
    return Icon::Dot;
}

/// Desenha o ícone no quadrado de lado `s` em (x, y). `live` liga os movimentos.
void icon(lv_draw_ctx_t *ctx, Icon kind, float x, float y, float s, const DockBoardCard &data, uint32_t tone)
{
    const float cx = x + s / 2, cy = y + s / 2;
    const uint32_t now = lv_tick_get();
    const int stroke = LV_MAX(2, static_cast<int>(s / 14));
    const bool live = data.live;
    switch (kind) {
    case Icon::Sun: case Icon::Moon: case Icon::Partly: case Icon::Night: case Icon::Cloud:
    case Icon::Rain: case Icon::Storm: case Icon::Snow: case Icon::Wind: case Icon::Fog:
        draw_weather(ctx, kind, x, y, s, now);
        break;
    case Icon::Clock: {
        arc(ctx, cx, cy, s * 0.46f, stroke, 0, 360, tone);
        const int hour = std::atoi(data.value);
        const char *colon = std::strchr(data.value, ':');
        const int minute = colon ? std::atoi(colon + 1) : 0;
        const float h = ((hour % 12) + minute / 60.0f) * 0.5235988f - 1.5707963f;
        const float m = minute * 0.1047198f - 1.5707963f;
        const float sec = (now % 60000) / 60000.0f * 6.2831853f - 1.5707963f;
        line(ctx, cx, cy, cx + cosf(h) * s * 0.22f, cy + sinf(h) * s * 0.22f, stroke + 1, kTitle);
        line(ctx, cx, cy, cx + cosf(m) * s * 0.33f, cy + sinf(m) * s * 0.33f, stroke, kTitle);
        disc(ctx, cx + cosf(sec) * s * 0.34f, cy + sinf(sec) * s * 0.34f, LV_MAX(2.0f, s * 0.04f), kSun);
        disc(ctx, cx, cy, stroke, kTitle);
        break;
    }
    case Icon::Eq:
        for (int i = 0; i < 4; ++i) {
            const float level = live ? 0.25f + 0.55f * fabsf(sinf(now / (170.0f + 37.0f * i) + i * 1.3f)) : 0.3f;
            const float left = x + s * (0.08f + 0.23f * i);
            box(ctx, left, y + s * (0.90f - level), left + s * 0.14f, y + s * 0.90f, 2, tone);
        }
        break;
    case Icon::Note:
        disc(ctx, x + s * 0.30f, y + s * 0.74f, s * 0.14f, tone);
        disc(ctx, x + s * 0.72f, y + s * 0.66f, s * 0.14f, tone);
        line(ctx, x + s * 0.42f, y + s * 0.74f, x + s * 0.42f, y + s * 0.24f, stroke, tone);
        line(ctx, x + s * 0.84f, y + s * 0.66f, x + s * 0.84f, y + s * 0.16f, stroke, tone);
        line(ctx, x + s * 0.42f, y + s * 0.24f, x + s * 0.84f, y + s * 0.16f, stroke + 2, tone);
        break;
    case Icon::Volume:
    case Icon::Mute: {
        box(ctx, x + s * 0.08f, cy - s * 0.12f, x + s * 0.24f, cy + s * 0.12f, 2, kTitle);
        for (int i = 0; i <= 8; ++i) {
            const float half = s * (0.12f + 0.022f * i);
            line(ctx, x + s * (0.22f + 0.022f * i), cy - half, x + s * (0.22f + 0.022f * i), cy + half, 3, kTitle);
        }
        if (kind == Icon::Mute) {
            line(ctx, x + s * 0.56f, cy - s * 0.16f, x + s * 0.88f, cy + s * 0.16f, stroke + 1, kRed);
            line(ctx, x + s * 0.56f, cy + s * 0.16f, x + s * 0.88f, cy - s * 0.16f, stroke + 1, kRed);
        } else {
            // Ondas que acendem uma depois da outra.
            const int step = static_cast<int>((now / 320) % 4);
            for (int i = 0; i < 3; ++i) {
                arc(ctx, x + s * 0.42f, cy, s * (0.18f + 0.13f * i), stroke, 320, 80, i < step ? tone : kTrack);
            }
        }
        break;
    }
    case Icon::Battery: {
        // O miolo acompanha a carga. No cabeçalho da página, sem leitura, a bateria aparece cheia.
        const bool reading = data.kind[0] != 0;
        const float level = reading ? LV_CLAMP(0, static_cast<int>(data.percent), 100) / 100.0f : 1.0f;
        const float left = x + s * 0.06f, right = x + s * 0.84f, half = s * 0.24f;
        const float gap = stroke + 1.0f;
        box(ctx, left, cy - half, right, cy + half, static_cast<int>(s * 0.10f), tone);
        box(ctx, left + stroke, cy - half + stroke, right - stroke, cy + half - stroke, static_cast<int>(s * 0.06f), kCardBg);
        box(ctx, right + s * 0.03f, cy - s * 0.10f, right + s * 0.10f, cy + s * 0.10f, 2, tone);
        if (level > 0) {
            box(ctx, left + gap, cy - half + gap, left + gap + LV_MAX(2.0f, (right - left - gap * 2) * level), cy + half - gap, 1,
                reading && data.percent <= 15 ? kRed : tone);
        }
        break;
    }
    case Icon::Focus:
        arc(ctx, cx, cy, s * 0.42f, stroke + 1, 0, 360, kTrack);
        arc(ctx, cx, cy, s * 0.42f, stroke + 1, live ? static_cast<int>(now / 12) : 270, 100, tone);
        disc(ctx, cx, cy, s * 0.13f, tone);
        break;
    case Icon::Agents:
        for (int i = 0; i < 3; ++i) {
            const float jump = live ? fabsf(sinf(now / 260.0f + i * 0.9f)) * s * 0.20f : 0.0f;
            disc(ctx, x + s * (0.22f + 0.28f * i), y + s * 0.64f - jump, s * 0.12f, live ? tone : kCloudDark);
        }
        break;
    case Icon::Game: {
        const float bob = live ? sinf(now / 450.0f) * s * 0.04f : 0.0f;
        box(ctx, x + s * 0.06f, y + s * 0.28f + bob, x + s * 0.94f, y + s * 0.74f + bob, LV_RADIUS_CIRCLE, tone);
        line(ctx, x + s * 0.20f, cy + bob, x + s * 0.40f, cy + bob, stroke, kCardBg);
        line(ctx, x + s * 0.30f, cy - s * 0.10f + bob, x + s * 0.30f, cy + s * 0.10f + bob, stroke, kCardBg);
        const bool blink = live && (now / 500) % 2;
        disc(ctx, x + s * 0.66f, cy + s * 0.05f + bob, s * 0.06f, blink ? kTitle : kCardBg);
        disc(ctx, x + s * 0.78f, cy - s * 0.06f + bob, s * 0.06f, blink ? kCardBg : kTitle);
        break;
    }
    case Icon::Library:
        for (int i = 0; i < 4; ++i) {
            const float left = x + s * (0.10f + 0.21f * i);
            box(ctx, left, y + s * (0.14f + 0.08f * (i % 2)), left + s * 0.15f, y + s * 0.88f, 2,
                i % 2 ? kViolet : tone);
        }
        break;
    case Icon::Home:
        // Telhado em triângulo, corpo e porta (só para o ícone de página).
        triangle(ctx, x + s * 0.50f, y + s * 0.08f, x + s * 0.04f, y + s * 0.50f, x + s * 0.96f, y + s * 0.50f, tone);
        box(ctx, x + s * 0.20f, y + s * 0.48f, x + s * 0.80f, y + s * 0.92f, 2, tone);
        box(ctx, x + s * 0.42f, y + s * 0.62f, x + s * 0.58f, y + s * 0.92f, 1, kCardBg);
        break;
    case Icon::Star:
        // Estrela de cinco pontas feita com dois triângulos sobrepostos.
        triangle(ctx, x + s * 0.50f, y + s * 0.04f, x + s * 0.12f, y + s * 0.70f, x + s * 0.88f, y + s * 0.70f, tone);
        triangle(ctx, x + s * 0.50f, y + s * 0.96f, x + s * 0.06f, y + s * 0.34f, x + s * 0.94f, y + s * 0.34f, tone);
        break;
    case Icon::Bell:
        disc(ctx, cx, y + s * 0.42f, s * 0.30f, tone);
        box(ctx, x + s * 0.20f, y + s * 0.42f, x + s * 0.80f, y + s * 0.72f, 2, tone);
        box(ctx, x + s * 0.12f, y + s * 0.70f, x + s * 0.88f, y + s * 0.80f, 3, tone);
        disc(ctx, cx, y + s * 0.90f, s * 0.09f, tone);
        break;
    case Icon::Chip:
        // Pastilha com três pinos de cada lado.
        for (int i = 0; i < 3; ++i) {
            const float p = y + s * (0.34f + 0.16f * i), q = x + s * (0.34f + 0.16f * i);
            line(ctx, x + s * 0.08f, p, x + s * 0.28f, p, stroke, tone);
            line(ctx, x + s * 0.72f, p, x + s * 0.92f, p, stroke, tone);
            line(ctx, q, y + s * 0.08f, q, y + s * 0.28f, stroke, tone);
            line(ctx, q, y + s * 0.72f, q, y + s * 0.92f, stroke, tone);
        }
        box(ctx, x + s * 0.22f, y + s * 0.22f, x + s * 0.78f, y + s * 0.78f, 4, tone);
        box(ctx, x + s * 0.38f, y + s * 0.38f, x + s * 0.62f, y + s * 0.62f, 2, kCardBg);
        break;
    case Icon::Globe:
        arc(ctx, cx, cy, s * 0.42f, stroke, 0, 360, tone);
        line(ctx, x + s * 0.08f, cy, x + s * 0.92f, cy, stroke, tone);
        line(ctx, cx, y + s * 0.08f, cx, y + s * 0.92f, stroke, tone);
        line(ctx, x + s * 0.20f, y + s * 0.30f, x + s * 0.80f, y + s * 0.30f, 1, tone);
        line(ctx, x + s * 0.20f, y + s * 0.70f, x + s * 0.80f, y + s * 0.70f, 1, tone);
        break;
    case Icon::Bot:
        // Cabeça de robô com antena, olhos e orelhas.
        line(ctx, cx, y + s * 0.28f, cx, y + s * 0.12f, stroke, tone);
        disc(ctx, cx, y + s * 0.10f, s * 0.07f, tone);
        box(ctx, x + s * 0.04f, y + s * 0.46f, x + s * 0.14f, y + s * 0.68f, 2, tone);
        box(ctx, x + s * 0.86f, y + s * 0.46f, x + s * 0.96f, y + s * 0.68f, 2, tone);
        box(ctx, x + s * 0.16f, y + s * 0.28f, x + s * 0.84f, y + s * 0.88f, 6, tone);
        disc(ctx, x + s * 0.36f, y + s * 0.54f, s * 0.08f, kCardBg);
        disc(ctx, x + s * 0.64f, y + s * 0.54f, s * 0.08f, kCardBg);
        box(ctx, x + s * 0.36f, y + s * 0.72f, x + s * 0.64f, y + s * 0.77f, 1, kCardBg);
        break;
    default:
        disc(ctx, cx, cy, s * 0.22f, tone);
        break;
    }
}

// ---------------------------------------------------------------- Botões

enum class Act : uint8_t { None, Prev, Play, Next, Mute, Slider, Focus, Reset, Key, Level, LevelMute };

/// Área tocável dentro do cartão, em coordenadas do próprio cartão.
struct Zone {
    int16_t x, y, w, h;
    Act act;
    uint8_t index;  ///< Posição da tecla nos cartões de atalho ou da linha nos cartões de barras.
};

struct Controls {
    Zone zone[12];
    int count{};

    void add(Act act, int x, int y, int w, int h, int index = 0)
    {
        if (count >= static_cast<int>(sizeof(zone) / sizeof(zone[0]))) return;
        zone[count++] = {static_cast<int16_t>(x), static_cast<int16_t>(y), static_cast<int16_t>(w),
                         static_cast<int16_t>(h), act, static_cast<uint8_t>(index)};
    }
    const Zone *find(Act act) const
    {
        for (int i = 0; i < count; ++i) {
            if (zone[i].act == act) return &zone[i];
        }
        return nullptr;
    }
};

/// Colunas e teclas de um cartão de atalhos; o PC usa a mesma conta para numerar as teclas.
void key_grid(int cols_used, int rows_used, int &columns, int &capacity)
{
    static const int single[] = {1, 3, 4, 6};
    if (rows_used <= 1) {
        columns = capacity = single[LV_CLAMP(1, cols_used, 4) - 1];
        return;
    }
    columns = LV_CLAMP(1, cols_used, 4);
    capacity = LV_MIN(columns * rows_used, 8);
}

/// Linhas de barra que cabem num cartão de controles; o PC usa a mesma conta ao montar o cartão.
int level_capacity(int rows_used)
{
    return rows_used <= 1 ? 1 : (rows_used == 2 ? 3 : 5);
}

/// Onde começa a área da barra: depois do ícone de mudo, ou perto da borda quando a linha não silencia.
int level_left(const DockRow &row)
{
    return (row.flags & 1) ? 40 : 4;
}

/// Altura de cada linha de um cartão de barras.
int level_row_height(int h, int count)
{
    return LV_CLAMP(28, (h - 26) / LV_MAX(1, count), 50);
}

/// Onde fica cada botão. Serve ao desenho e ao toque, para os dois nunca discordarem.
void layout(const DockBoardCard &c, int w, int h, Controls &out)
{
    const bool low = c.h == 1, narrow = c.w == 1;
    auto is = [&](const char *name) { return std::strcmp(c.kind, name) == 0; };
    if (is("media")) {
        if (low && narrow) {
            out.add(Act::Play, 0, 0, w, h);
        } else if (low) {
            if (c.w == 2) {
                out.add(Act::Play, w - 44, 14, 36, 44);
            } else {
                out.add(Act::Prev, w - 116, 14, 36, 44);
                out.add(Act::Play, w - 80, 14, 36, 44);
                out.add(Act::Next, w - 44, 14, 36, 44);
            }
        } else if (narrow) {
            const int top = c.h == 2 ? 104 : 148;
            out.add(Act::Prev, 5, top, 33, 38);
            out.add(Act::Play, 38, top, 34, 38);
            out.add(Act::Next, 72, top, 33, 38);
            if (c.h > 2) {
                out.add(Act::Mute, 3, h - 34, 30, 30);
                out.add(Act::Slider, 34, h - 34, w - 39, 30);
            }
        } else if (c.h == 2) {
            const int top = h - 46;
            if (c.w == 2) {
                out.add(Act::Prev, 24, top, 44, 42);
                out.add(Act::Play, 72, top, 46, 42);
                out.add(Act::Next, 122, top, 44, 42);
                out.add(Act::Mute, 176, top, 40, 42);
            } else {
                out.add(Act::Prev, 8, top, 42, 42);
                out.add(Act::Play, 50, top, 44, 42);
                out.add(Act::Next, 94, top, 42, 42);
                out.add(Act::Mute, 144, top, 36, 42);
                out.add(Act::Slider, 182, top + 6, w - 182 - 52, 30);
            }
        } else {
            const int cx = w / 2;
            out.add(Act::Prev, cx - 76, h - 68, 46, 40);
            out.add(Act::Play, cx - 25, h - 68, 50, 40);
            out.add(Act::Next, cx + 30, h - 68, 46, 40);
            out.add(Act::Mute, 8, h - 30, 34, 28);
            out.add(Act::Slider, 44, h - 30, w - 44 - 54, 28);
        }
    } else if (is("volume")) {
        if (low && narrow) {
            out.add(Act::Mute, 0, 0, w, 40);
            out.add(Act::Slider, 4, 42, w - 8, 28);
        } else if (low) {
            out.add(Act::Mute, 6, 8, 52, 56);
            out.add(Act::Slider, 60, 42, w - 68, 28);
        } else if (narrow) {
            out.add(Act::Mute, 0, 22, w, h - 72);
            out.add(Act::Slider, 6, h - 34, w - 12, 30);
        } else {
            out.add(Act::Mute, w - 74, 6, 66, 66);
            out.add(Act::Slider, 8, h - 38, w - 16, 32);
        }
    } else if (is("timer")) {
        if (low && narrow) {
            out.add(Act::Focus, 0, 0, w, h);
        } else if (low) {
            out.add(Act::Focus, w - 44, 14, 36, 44);
            if (c.w > 2) out.add(Act::Reset, w - 84, 14, 36, 44);
        } else if (narrow) {
            out.add(Act::Focus, 8, h - 40, 46, 36);
            out.add(Act::Reset, 56, h - 40, 46, 36);
        } else {
            const int left = LV_MIN(LV_MIN(h - 44, w / 2) + 24, w - 98);
            out.add(Act::Focus, left, h - 46, 46, 40);
            out.add(Act::Reset, left + 48, h - 46, 46, 40);
        }
    } else if (is("levels") && c.row_count) {
        const int count = LV_MIN(static_cast<int>(c.row_count), level_capacity(c.h));
        const int step = level_row_height(h, count);
        for (int i = 0; i < count; ++i) {
            const int top = 24 + i * step;
            const int left = level_left(c.rows[i]);
            if (c.rows[i].flags & 1) out.add(Act::LevelMute, 2, top, 36, step, i);
            if (!(c.rows[i].flags & 4)) out.add(Act::Level, left, top, w - left - 6, step, i);
        }
    } else if (is("keys") && c.row_count) {
        int columns = 1, capacity = 1;
        key_grid(c.w, c.h, columns, capacity);
        const int rows = (capacity + columns - 1) / columns;
        const int gx = low ? 6 : 8, gy = low ? 6 : 26;
        const int cell_w = (w - gx * 2 - (columns - 1) * 6) / columns;
        const int cell_h = (h - gy - (low ? 6 : 8) - (rows - 1) * 6) / rows;
        for (int i = 0; i < c.row_count && i < capacity; ++i) {
            out.add(Act::Key, gx + (i % columns) * (cell_w + 6), gy + (i / columns) * (cell_h + 6), cell_w, cell_h, i);
        }
    }
}

enum class Glyph : uint8_t { Play, Pause, Prev, Next, Reset };

void triangle(lv_draw_ctx_t *ctx, float x1, float y1, float x2, float y2, float x3, float y3, uint32_t color)
{
    lv_draw_rect_dsc_t dsc;
    lv_draw_rect_dsc_init(&dsc);
    dsc.bg_color = lv_color_hex(color);
    const lv_point_t points[3] = {{static_cast<lv_coord_t>(lroundf(x1)), static_cast<lv_coord_t>(lroundf(y1))},
                                  {static_cast<lv_coord_t>(lroundf(x2)), static_cast<lv_coord_t>(lroundf(y2))},
                                  {static_cast<lv_coord_t>(lroundf(x3)), static_cast<lv_coord_t>(lroundf(y3))}};
    lv_draw_polygon(ctx, &dsc, points, 3);
}

/// Desenho de um botão de player, centrado em (cx, cy); `s` é a meia altura.
void glyph(lv_draw_ctx_t *ctx, Glyph kind, float cx, float cy, float s, uint32_t color)
{
    switch (kind) {
    case Glyph::Play:
        triangle(ctx, cx - s * 0.6f, cy - s, cx + s, cy, cx - s * 0.6f, cy + s, color);
        break;
    case Glyph::Pause:
        box(ctx, cx - s * 0.75f, cy - s, cx - s * 0.2f, cy + s, 2, color);
        box(ctx, cx + s * 0.2f, cy - s, cx + s * 0.75f, cy + s, 2, color);
        break;
    case Glyph::Prev:
    case Glyph::Next: {
        const float d = kind == Glyph::Next ? 1.0f : -1.0f;
        triangle(ctx, cx - d * s * 0.8f, cy - s * 0.8f, cx + d * s * 0.4f, cy, cx - d * s * 0.8f, cy + s * 0.8f,
                 color);
        box(ctx, cx + d * s * 0.55f - 1.5f, cy - s * 0.8f, cx + d * s * 0.55f + 1.5f, cy + s * 0.8f, 1, color);
        break;
    }
    case Glyph::Reset:
        arc(ctx, cx, cy, s, 3, 320, 280, color);
        triangle(ctx, cx + s * 0.15f, cy - s * 1.45f, cx + s * 0.95f, cy - s * 0.75f, cx + s * 0.05f, cy - s * 0.35f,
                 color);
        break;
    }
}

// ---------------------------------------------------------------- Peças dos cartões

uint32_t tone_of(const DockBoardCard &card, Icon kind)
{
    if (card.accent) return card.accent;
    static const struct { const char *kind; uint32_t color; } table[] = {
        {"media", kLilac}, {"time", kIce}, {"weather", kSky}, {"forecast", kSky}, {"volume", kMint},
        {"timer", kCoral}, {"list", kSolar}, {"quotas", kViolet}, {"meters", kMint}, {"calendar", kRose},
    };
    if (std::strcmp(card.kind, "chart") == 0) {
        if (kind == Icon::Gpu || kind == Icon::Battery) return kLeaf;
        if (kind == Icon::Ram) return kViolet;
        if (kind == Icon::Net) return kBlue;
        return kMint;
    }
    for (const auto &entry : table) {
        if (std::strcmp(card.kind, entry.kind) == 0) return entry.color;
    }
    return kind == Icon::Dot ? kPlain : kBlue;
}

/// Medidas do cartão na tela e o trecho que se mexe.
struct Frame {
    int x, y, w, h;
    bool low;     ///< Uma linha de altura.
    bool narrow;  ///< Uma coluna de largura.
    Tile *tile;
    lv_draw_ctx_t *ctx;

    void animate(int left, int top, int width, int height) const
    {
        tile->moving = {static_cast<lv_coord_t>(left), static_cast<lv_coord_t>(top),
                        static_cast<lv_coord_t>(left + width - 1), static_cast<lv_coord_t>(top + height - 1)};
    }
    void context(const char *value, int width, int left = -1) const
    {
        const int from = left < 0 ? (low && narrow ? 8 : 10) : left;
        text(ctx, x + from, y + 17, width, &tk_font_12, kContext, value);
    }
    void symbol(Icon kind, int left, int top, int size, uint32_t tone) const
    {
        icon(ctx, kind, x + left, y + top, size, tile->data, tone);
        animate(left - 2, top - 2, size + 4, size + 4);
    }
    /// Botão redondo no meio da área tocável; `primary` pinta com a cor do cartão.
    void button(const Zone &z, Glyph kind, uint32_t tone, bool primary) const
    {
        const float cx = x + z.x + z.w / 2.0f, cy = y + z.y + z.h / 2.0f;
        const int radius = LV_MIN(LV_MIN(z.w, z.h) / 2 - 1, primary ? 21 : 17);
        disc(ctx, cx, cy, radius, primary ? tone : kTrack);
        glyph(ctx, kind, cx, cy, radius * 0.45f, primary ? kDark : kTitle);
    }
    /// Controle deslizante ocupando a largura da área tocável.
    void slider(const Zone &z, float share, uint32_t tone) const
    {
        const int left = z.x + 7, width = z.w - 14, top = z.y + z.h / 2 - 3;
        bar(left, top, width, 6, share, tone);
        disc(ctx, x + left + width * share / 100.0f, y + top + 3, 7, kTitle);
    }
    void bar(int left, int top, int width, int thick, float share, uint32_t tone) const
    {
        box(ctx, x + left, y + top, x + left + width, y + top + thick, thick / 2, kTrack);
        if (share > 0.5f) {
            box(ctx, x + left, y + top, x + left + LV_MAX(thick, width * share / 100.0f), y + top + thick,
                thick / 2, tone);
        }
    }
    void ring(int cx, int cy, int radius, int thick, float share, uint32_t tone) const
    {
        arc(ctx, x + cx, y + cy, radius, thick, 0, 360, kTrack);
        arc(ctx, x + cx, y + cy, radius, thick, 270, static_cast<int>(share * 3.6f), tone);
    }
    /// Barras do histórico; a mais nova à direita, em cor cheia.
    void bars(int left, int top, int width, int height, const uint8_t *samples, int count, uint32_t tone) const
    {
        const int fit_count = LV_MIN(count, (width + 2) / 5);
        if (fit_count <= 0 || height < 4) return;
        const float step = (width + 2.0f) / fit_count;
        for (int i = 0; i < fit_count; ++i) {
            const int value = samples[count - fit_count + i];
            const float tall = LV_MAX(2.0f, value * height / 100.0f);
            box(ctx, x + left + i * step, y + top + height - tall, x + left + i * step + step - 2, y + top + height, 1,
                tone, i == fit_count - 1 ? LV_OPA_COVER : LV_OPA_60);
        }
    }
};

void clock_text(uint32_t seconds, char *out, size_t capacity)
{
    std::snprintf(out, capacity, "%u:%02u", unsigned(seconds / 60), unsigned(seconds % 60));
}

// ---------------------------------------------------------------- Capa do álbum

/// Prepara a capa no tamanho pedido (preenchendo e cortando o excesso). @return Falso sem capa da faixa.
bool picture(Tile &tile, int w, int h)
{
    if (!tile.data.art || tile.data.art != cover_id || !cover_pixels || w < 8 || h < 8) return false;
    if (tile.picture && tile.picture_w == w && tile.picture_h == h && tile.picture_id == cover_id) return true;
    if (!tile.picture || tile.picture_w != w || tile.picture_h != h) {
        if (tile.picture) heap_caps_free(tile.picture);
        tile.picture = static_cast<lv_color_t *>(
            heap_caps_malloc(static_cast<size_t>(w) * h * sizeof(lv_color_t), MALLOC_CAP_SPIRAM));
        if (!tile.picture) return false;
        tile.picture_w = w;
        tile.picture_h = h;
    }
    const int edge = kDockCoverEdge;
    const float scale = LV_MAX(w, h) / static_cast<float>(edge);
    const float off_x = (edge * scale - w) / 2.0f, off_y = (edge * scale - h) / 2.0f;
    // Ampliada, a imagem é suavizada entre os quatro pontos vizinhos. Reduzida, basta o mais próximo.
    const bool smooth = scale > 1.2f;
    for (int y = 0; y < h; ++y) {
        if (smooth) {
            const float fy = LV_MAX(0.0f, (y + off_y + 0.5f) / scale - 0.5f);
            const int top = LV_MIN(edge - 1, static_cast<int>(fy)), low = LV_MIN(edge - 1, top + 1);
            for (int x = 0; x < w; ++x) {
                const float fx = LV_MAX(0.0f, (x + off_x + 0.5f) / scale - 0.5f);
                const int left = LV_MIN(edge - 1, static_cast<int>(fx)), right = LV_MIN(edge - 1, left + 1);
                const uint16_t a = cover_pixels[top * edge + left], b = cover_pixels[top * edge + right];
                const uint16_t c = cover_pixels[low * edge + left], d = cover_pixels[low * edge + right];
                /// Mistura um canal de cor, com `shift` e `mask` no formato RGB565, e devolve 0 a 255.
                auto channel = [&](int shift, int mask) {
                    const float up = ((a >> shift) & mask) * (1.0f - (fx - left)) + ((b >> shift) & mask) * (fx - left);
                    const float down = ((c >> shift) & mask) * (1.0f - (fx - left)) + ((d >> shift) & mask) * (fx - left);
                    return static_cast<uint8_t>((up + (down - up) * (fy - top)) * 255.0f / mask + 0.5f);
                };
                tile.picture[y * w + x] = lv_color_make(channel(11, 31), channel(5, 63), channel(0, 31));
            }
            continue;
        }
        const int sy = LV_MIN(edge - 1, static_cast<int>((y + off_y + 0.5f) / scale));
        for (int x = 0; x < w; ++x) {
            const int sx = LV_MIN(edge - 1, static_cast<int>((x + off_x + 0.5f) / scale));
            const uint16_t v = cover_pixels[sy * edge + sx];
            tile.picture[y * w + x] = lv_color_make(((v >> 11) & 31) * 255 / 31, ((v >> 5) & 63) * 255 / 63,
                                                    (v & 31) * 255 / 31);
        }
    }
    tile.picture_id = cover_id;
    tile.image = {};
    tile.image.header.cf = LV_IMG_CF_TRUE_COLOR;
    tile.image.header.w = w;
    tile.image.header.h = h;
    tile.image.data_size = static_cast<uint32_t>(w) * h * sizeof(lv_color_t);
    tile.image.data = reinterpret_cast<const uint8_t *>(tile.picture);
    lv_img_cache_invalidate_src(&tile.image);
    return true;
}

/// Desenha a imagem já preparada no cartão, com cantos arredondados.
void paint_picture(const Frame &f, const lv_area_t &area, int radius)
{
    lv_draw_mask_radius_param_t mask;
    lv_draw_mask_radius_init(&mask, &area, radius, false);
    const int16_t id = lv_draw_mask_add(&mask, nullptr);
    lv_draw_img_dsc_t dsc;
    lv_draw_img_dsc_init(&dsc);
    lv_draw_img(f.ctx, &dsc, &area, &f.tile->image);
    lv_draw_mask_free_param(&mask);
    lv_draw_mask_remove_id(id);
}

/// Capa com cantos arredondados; sem imagem, um quadrado lilás com a nota.
void cover(const Frame &f, int left, int top, int w, int h, int radius)
{
    const lv_area_t area = {static_cast<lv_coord_t>(f.x + left), static_cast<lv_coord_t>(f.y + top),
                            static_cast<lv_coord_t>(f.x + left + w - 1), static_cast<lv_coord_t>(f.y + top + h - 1)};
    if (picture(*f.tile, w, h)) {
        paint_picture(f, area, radius);
        return;
    }
    box(f.ctx, f.x + left, f.y + top, f.x + left + w, f.y + top + h, radius, 0x3A2E4A);
    const int size = LV_MIN(w, h) * 6 / 10;
    f.symbol(f.tile->data.live ? Icon::Eq : Icon::Note, left + (w - size) / 2, top + (h - size) / 2, size, kLilac);
}

// ---------------------------------------------------------------- Cartões

/// Botões do player: os que o `layout` previu para este tamanho.
void player_controls(const Frame &f, const DockBoardCard &c, uint32_t tone, const Controls &controls)
{
    for (int i = 0; i < controls.count; ++i) {
        const Zone &z = controls.zone[i];
        if (z.act == Act::Prev) f.button(z, Glyph::Prev, tone, false);
        if (z.act == Act::Next) f.button(z, Glyph::Next, tone, false);
        if (z.act == Act::Play) f.button(z, c.live ? Glyph::Pause : Glyph::Play, tone, true);
        if (z.act == Act::Mute) {
            icon(f.ctx, c.muted ? Icon::Mute : Icon::Volume, f.x + z.x + z.w / 2 - 12, f.y + z.y + z.h / 2 - 12, 24, c,
                 tone);
        }
        if (z.act == Act::Slider) f.slider(z, f.tile->shown, c.muted ? kContext : tone);
    }
}

/// Número do volume à direita do controle deslizante, nos cartões de música largos.
void volume_readout(const Frame &f, const DockBoardCard &c, const Controls &controls)
{
    const Zone *slider = controls.find(Act::Slider);
    if (!slider || f.narrow || c.percent < 0) return;
    char level[12];
    std::snprintf(level, sizeof(level), "%d%%", static_cast<int>(c.percent));
    text(f.ctx, f.x + f.w - 50, f.y + slider->y + slider->h / 2 + 5, 40, &tk_font_12, kSub, c.muted ? "Mudo" : level,
         Align::Right);
}

void media_card(const Frame &f, const DockBoardCard &c, uint32_t tone, const Controls &controls)
{
    const float share = c.dur ? c.pos * 100.0f / c.dur : 0.0f;
    char pos[12] = "", dur[12] = "";
    if (c.dur) {
        clock_text(c.pos, pos, sizeof(pos));
        clock_text(c.dur, dur, sizeof(dur));
    }
    if (f.low && f.narrow) {
        const bool art = picture(*f.tile, f.w - 2, f.h - 2);
        if (art) {
            cover(f, 1, 1, f.w - 2, f.h - 2, 13);
            box(f.ctx, f.x + 1, f.y + 1, f.x + f.w - 1, f.y + f.h - 1, 13, 0x000000, LV_OPA_60);
        }
        disc(f.ctx, f.x + f.w - 17, f.y + 15, 11, tone);
        glyph(f.ctx, c.live ? Glyph::Pause : Glyph::Play, f.x + f.w - 17, f.y + 15, 5, kDark);
        f.context(c.label, f.w - 40);
        text2(f.ctx, f.x + 8, f.y + 40, f.w - 16, 16, &tk_font_14, kTitle, c.value);
        if (c.dur) f.bar(8, f.h - 8, f.w - 16, 4, share, tone);
    } else if (f.low) {
        cover(f, 8, 8, 56, 56, 10);
        const Zone *first = controls.find(c.w == 2 ? Act::Play : Act::Prev);
        const int left = 74, edge = first ? first->x - 4 : f.w - 10, room = edge - left;
        f.context(c.label, room, left);
        text(f.ctx, f.x + left, f.y + 36, room, &tk_font_18, kTitle, c.value);
        text(f.ctx, f.x + left, f.y + 53, room, &tk_font_12, kSub, c.sub);
        if (c.dur) f.bar(left, f.h - 11, room, 4, share, tone);
        player_controls(f, c, tone, controls);
    } else if (f.narrow) {
        const bool tall = f.h > 160;
        const int side = tall ? 84 : 56;
        cover(f, (f.w - side) / 2, 8, side, side, 10);
        const int under = 8 + side;
        if (tall) {
            const int lines = text2(f.ctx, f.x + 8, f.y + under + 18, f.w - 16, 15, &tk_font_14, kTitle, c.value,
                                    Align::Center);
            text(f.ctx, f.x + 8, f.y + under + 18 + lines * 15, f.w - 16, &tk_font_12, kSub, c.sub, Align::Center);
        } else {
            text(f.ctx, f.x + 8, f.y + under + 17, f.w - 16, &tk_font_14, kTitle, c.value, Align::Center);
            text(f.ctx, f.x + 8, f.y + under + 32, f.w - 16, &tk_font_12, kSub, c.sub, Align::Center);
        }
        if (c.dur) f.bar(10, tall ? f.h - 39 : f.h - 6, f.w - 20, 3, share, tone);
        player_controls(f, c, tone, controls);
    } else if (f.h <= 160) {
        f.context(c.label, f.w - 20);
        cover(f, 10, 24, 58, 58, 10);
        const int left = 78, room = f.w - left - 10;
        text(f.ctx, f.x + left, f.y + 40, room, &tk_font_18, kTitle, c.value);
        text(f.ctx, f.x + left, f.y + 57, room, &tk_font_12, kSub, c.sub);
        if (c.dur) {
            text(f.ctx, f.x + left, f.y + 80, 40, &tk_font_12, kSub, pos);
            f.bar(left + 42, 73, room - 84, 5, share, tone);
            text(f.ctx, f.x + f.w - 50, f.y + 80, 40, &tk_font_12, kSub, dur, Align::Right);
        }
        player_controls(f, c, tone, controls);
        volume_readout(f, c, controls);
    } else {
        const bool wide = c.w > 2;
        f.context(c.label, wide ? f.w / 2 - 20 : f.w - 20);
        // Saída de áudio no alto, à direita, quando há largura para os dois textos.
        if (wide) text(f.ctx, f.x + f.w / 2, f.y + 17, f.w / 2 - 10, &tk_font_12, kContext, c.extra, Align::Right);
        const int side = wide ? 100 : 80;
        cover(f, 12, 26, side, side, 12);
        const int left = side + 24, room = f.w - left - 10;
        const lv_font_t *font = room < 140 ? &tk_font_14 : &tk_font_18;
        const int step = room < 140 ? 17 : 21;
        const int lines = text2(f.ctx, f.x + left, f.y + 46, room, step, font, kTitle, c.value);
        text(f.ctx, f.x + left, f.y + 48 + lines * step, room, &tk_font_12, kSub, c.sub);
        if (c.live && wide) f.symbol(Icon::Eq, left, 100, 24, tone);
        if (c.dur) {
            f.bar(12, f.h - 93, f.w - 24, 5, share, tone);
            text(f.ctx, f.x + 12, f.y + f.h - 74, 60, &tk_font_12, kSub, pos);
            text(f.ctx, f.x + f.w - 72, f.y + f.h - 74, 60, &tk_font_12, kSub, dur, Align::Right);
        }
        player_controls(f, c, tone, controls);
        volume_readout(f, c, controls);
    }
}

void time_card(const Frame &f, const DockBoardCard &c, uint32_t tone)
{
    if (f.low && f.narrow) {
        f.context(c.label, f.w - 16);
        headline(f.ctx, f.x + 8, f.y + 48, f.w - 16, 28, c.value);
        text(f.ctx, f.x + 8, f.y + 64, f.w - 16, &tk_font_12, kSub, c.sub);
    } else if (f.low) {
        f.symbol(Icon::Clock, 12, 12, 48, tone);
        const int used = headline(f.ctx, f.x + 72, f.y + 50, f.w - 82, 44, c.value);
        text(f.ctx, f.x + 72, f.y + 66, f.w - 82, &tk_font_12, kSub, c.sub);
        if (f.w - used - 100 > 80) {
            text(f.ctx, f.x + used + 90, f.y + 34, f.w - used - 100, &tk_font_14, kSub, c.extra, Align::Right);
        }
    } else if (f.narrow) {
        f.context(c.label, f.w - 16);
        const int side = LV_MIN(f.w - 32, f.h - 82);
        f.symbol(Icon::Clock, (f.w - side) / 2, 26, side, tone);
        headline(f.ctx, f.x + 8, f.y + f.h - 28, f.w - 16, 28, c.value, Align::Center);
        text(f.ctx, f.x + 8, f.y + f.h - 10, f.w - 16, &tk_font_12, kSub, c.sub, Align::Center);
    } else {
        f.context(c.label, f.w - 60);
        f.symbol(Icon::Clock, f.w - 40, 8, 30, tone);
        const int base = f.h > 160 ? 120 : 92;
        headline(f.ctx, f.x + 10, f.y + base, f.w - 20, 68, c.value);
        text(f.ctx, f.x + 10, f.y + base + 24, f.w - 20, &tk_font_14, kTitle, c.sub);
        text(f.ctx, f.x + 10, f.y + f.h - 10, f.w - 20, &tk_font_12, kSub, c.extra);
    }
}

void weather_card(const Frame &f, const DockBoardCard &c, Icon kind, uint32_t tone)
{
    if (f.low && f.narrow) {
        f.context(c.label, f.w - 34);
        f.symbol(kind, f.w - 27, 4, 22, tone);
        headline(f.ctx, f.x + 8, f.y + 48, f.w - 16, 28, c.value);
        text(f.ctx, f.x + 8, f.y + 64, f.w - 16, &tk_font_12, kSub, c.sub);
    } else if (f.low) {
        f.symbol(kind, 10, 10, 52, tone);
        f.context(c.label, f.w - 84, 72);
        const int used = headline(f.ctx, f.x + 72, f.y + 58, f.w - 82, 44, c.value);
        const int left = 72 + used + 10, room = f.w - left - 10;
        if (room > 56 && width_of(&tk_font_14, c.sub) > room) {
            // Condição longa ("Parcialmente nublado") ocupa duas linhas no lugar de máxima e mínima.
            text2(f.ctx, f.x + left, f.y + 38, room, 17, &tk_font_12, kTitle, c.sub);
        } else if (room > 56) {
            text(f.ctx, f.x + left, f.y + 40, room, &tk_font_14, kTitle, c.sub);
            text(f.ctx, f.x + left, f.y + 58, room, &tk_font_12, kSub, c.extra);
        }
    } else if (f.narrow) {
        f.context(c.label, f.w - 16);
        const int side = LV_MIN(f.w - 30, f.h - 82);
        f.symbol(kind, (f.w - side) / 2, 26, side, tone);
        headline(f.ctx, f.x + 8, f.y + f.h - 28, f.w - 16, 28, c.value, Align::Center);
        text(f.ctx, f.x + 8, f.y + f.h - 10, f.w - 16, &tk_font_12, kSub, c.sub, Align::Center);
    } else {
        f.context(c.label, f.w - 100);
        const int side = f.h > 160 ? 96 : 72;
        f.symbol(kind, f.w - side - 10, 8, side, tone);
        const int base = f.h > 160 ? 126 : 90;
        headline(f.ctx, f.x + 10, f.y + base, f.w - 20, 68, c.value);
        text(f.ctx, f.x + 10, f.y + base + 24, f.w - 20, &tk_font_18, kTitle, c.sub);
        text(f.ctx, f.x + 10, f.y + f.h - 10, f.w - 20, &tk_font_12, kSub, c.extra);
    }
}

void chart_card(const Frame &f, const DockBoardCard &c, uint32_t tone)
{
    const float share = f.tile->shown;
    const bool history = c.sample_count > 0;
    if (f.low && f.narrow) {
        f.context(c.label, f.w - 16);
        headline(f.ctx, f.x + 8, f.y + 46, f.w - 16, 28, c.value);
        if (history) f.bars(8, 52, f.w - 16, 12, c.samples, c.sample_count, tone);
        else f.bar(8, 56, f.w - 16, 6, share, tone);
    } else if (f.low) {
        const int half = f.w / 2 - 6;
        f.context(c.label, half);
        headline(f.ctx, f.x + 10, f.y + 49, half, 28, c.value);
        text(f.ctx, f.x + 10, f.y + 65, half, &tk_font_12, kSub, c.sub);
        if (history) f.bars(f.w / 2 + 4, 12, f.w / 2 - 14, f.h - 24, c.samples, c.sample_count, tone);
        else f.bar(f.w / 2 + 4, f.h / 2 - 4, f.w / 2 - 14, 8, share, tone);
    } else if (history) {
        f.context(c.label, f.w - 20);
        const int base = f.narrow ? 50 : 62;
        headline(f.ctx, f.x + 10, f.y + base, f.w - 20, f.narrow ? 28 : 44, c.value);
        text(f.ctx, f.x + 10, f.y + base + 18, f.w - 20, &tk_font_12, kSub, c.sub);
        const int top = base + 28;
        f.bars(10, top, f.w - 20, f.h - top - 10, c.samples, c.sample_count, tone);
    } else {
        f.context(c.label, f.w - 20);
        const int side = LV_MIN(f.w - 24, f.h - 52);
        const int cx = f.w / 2, cy = 24 + side / 2;
        f.ring(cx, cy, side / 2, LV_MAX(6, side / 10), share, tone);
        headline(f.ctx, f.x + cx - side / 2 + 8, f.y + cy + 10, side - 16, side > 120 ? 44 : 28, c.value,
                 Align::Center);
        text(f.ctx, f.x + 8, f.y + f.h - 9, f.w - 16, &tk_font_12, kSub, c.sub, Align::Center);
    }
}

void volume_card(const Frame &f, const DockBoardCard &c, Icon kind, uint32_t tone, const Controls &controls)
{
    const Zone *slider = controls.find(Act::Slider);
    if (f.low && f.narrow) {
        f.context(c.label, f.w - 16);
        headline(f.ctx, f.x + 8, f.y + 43, f.w - 16, 28, c.value);
    } else if (f.low) {
        f.symbol(kind, 10, 14, 44, tone);
        f.context(c.label, f.w - 76, 64);
        headline(f.ctx, f.x + 64, f.y + 44, f.w - 76, 28, c.value);
    } else if (f.narrow) {
        f.context(c.label, f.w - 16);
        const int side = LV_MIN(f.w - 44, f.h - 100);
        f.symbol(kind, (f.w - side) / 2, 28, side, tone);
        headline(f.ctx, f.x + 8, f.y + f.h - 44, f.w - 16, 28, c.value, Align::Center);
    } else {
        f.context(c.label, f.w - 90);
        f.symbol(kind, f.w - 66, 12, 54, tone);
        const int base = f.h > 160 ? 126 : 86;
        headline(f.ctx, f.x + 10, f.y + base, f.w - 20, 68, c.value);
        text(f.ctx, f.x + 10, f.y + base + 20, f.w - 20, &tk_font_12, kSub, c.sub);
    }
    if (slider) f.slider(*slider, f.tile->shown, c.muted ? kContext : tone);
}

void timer_card(const Frame &f, const DockBoardCard &c, uint32_t tone, const Controls &controls)
{
    const float share = c.percent >= 0 ? f.tile->shown : 0.0f;
    auto buttons = [&]() {
        for (int i = 0; i < controls.count; ++i) {
            const Zone &z = controls.zone[i];
            if (z.act == Act::Focus) f.button(z, c.live ? Glyph::Pause : Glyph::Play, tone, true);
            if (z.act == Act::Reset) f.button(z, Glyph::Reset, tone, false);
        }
    };
    if (f.low && f.narrow) {
        f.context(c.label, f.w - 36);
        disc(f.ctx, f.x + f.w - 17, f.y + 15, 11, tone);
        glyph(f.ctx, c.live ? Glyph::Pause : Glyph::Play, f.x + f.w - 17, f.y + 15, 5, kDark);
        headline(f.ctx, f.x + 8, f.y + 48, f.w - 16, 28, c.value);
        f.bar(8, 58, f.w - 16, 5, share, tone);
    } else if (f.low) {
        const Zone *first = controls.find(c.w > 2 ? Act::Reset : Act::Focus);
        const int edge = first ? first->x - 4 : f.w - 10;
        f.context(c.label, edge - 10);
        const int used = headline(f.ctx, f.x + 10, f.y + 54, edge - 14, c.w > 2 ? 44 : 28, c.value);
        const int left = 10 + used + 12;
        if (edge - left > 100) text(f.ctx, f.x + left, f.y + 46, edge - left, &tk_font_12, kSub, c.sub);
        f.bar(10, f.h - 9, edge - 14, 4, share, tone);
        buttons();
    } else {
        f.context(c.label, f.w - 20);
        const int side = f.narrow ? LV_MIN(f.w - 16, f.h - 74) : LV_MIN(f.h - 44, f.w / 2);
        const int cx = f.narrow ? f.w / 2 : 12 + side / 2;
        const int cy = 26 + side / 2;
        f.ring(cx, cy, side / 2, 7, share, tone);
        headline(f.ctx, f.x + cx - side / 2 + 6, f.y + cy + (side > 120 ? 16 : 8), side - 12,
                 side > 150 ? 44 : (side > 90 ? 28 : 18), c.value, Align::Center);
        if (c.live) f.animate(cx - side / 2, 26, side, side);
        if (!f.narrow) {
            const int left = side + 24, room = f.w - left - 10;
            const int lines = text2(f.ctx, f.x + left, f.y + 46, room, 17, &tk_font_14, kTitle, c.sub);
            if (lines < 2 || f.h > 160) {
                text(f.ctx, f.x + left, f.y + 46 + lines * 17 + 4, room, &tk_font_12, kSub, c.extra);
            }
        }
        buttons();
    }
}

/// Grade de atalhos: cada tecla com a inicial na cor escolhida no Painel.
void keys_card(const Frame &f, const DockBoardCard &c, const Controls &controls)
{
    if (!f.low) f.context(c.label, f.w - 20);
    if (!controls.count) {
        text2(f.ctx, f.x + 10, f.y + (f.low ? 32 : f.h / 2), f.w - 20, 17, &tk_font_14, kSub, c.value, Align::Center);
        return;
    }
    for (int i = 0; i < controls.count; ++i) {
        const Zone &z = controls.zone[i];
        const DockRow &key = c.rows[z.index];
        const uint32_t tone = key.text[0] == '#' ? static_cast<uint32_t>(std::strtoul(key.text + 1, nullptr, 16)) : kSky;
        const int x = f.x + z.x, y = f.y + z.y;
        box(f.ctx, x, y, x + z.w, y + z.h, 11, tone, key.value ? LV_OPA_COVER : LV_OPA_20);
        char initial[5] = {};
        // Primeiro caractere inteiro do nome (acentos ocupam mais de um byte em UTF-8).
        size_t bytes = key.label[0] ? 1 : 0;
        while (bytes && bytes < 4 && (static_cast<uint8_t>(key.label[bytes]) & 0xC0) == 0x80) ++bytes;
        std::memcpy(initial, key.label, bytes);
        if (initial[0] >= 'a' && initial[0] <= 'z') initial[0] -= 32;
        const bool named = z.h >= 44;
        const uint32_t ink = key.value ? kDark : tone;
        text(f.ctx, x + 2, y + (named ? z.h / 2 : z.h / 2 + 8), z.w - 4, &tk_font_24, ink, initial, Align::Center);
        if (named) {
            text(f.ctx, x + 4, y + z.h - 7, z.w - 8, &tk_font_12, key.value ? kDark : kTitle, key.label, Align::Center);
        }
    }
}

/// Cartão de barras arrastáveis: cada linha tem ícone (silencia), nome, leitura e a barra.
void levels_card(const Frame &f, const DockBoardCard &c, uint32_t tone)
{
    f.context(c.label, f.w - 20);
    const int count = LV_MIN(static_cast<int>(c.row_count), level_capacity(c.h));
    if (!count) {
        text2(f.ctx, f.x + 10, f.y + f.h / 2, f.w - 20, 17, &tk_font_14, kSub, c.value, Align::Center);
        return;
    }
    const int step = level_row_height(f.h, count);
    for (int i = 0; i < count; ++i) {
        const DockRow &row = c.rows[i];
        const int top = 24 + i * step;
        const bool muted = row.flags & 2, mutable_row = row.flags & 1, locked = row.flags & 4;
        const uint32_t ink = muted || locked ? kSub : tone;
        if (mutable_row) {
            const int size = LV_MIN(22, step - 8);
            icon(f.ctx, muted ? Icon::Mute : Icon::Volume, f.x + 6, f.y + top + (step - size) / 2, size, c, ink);
        }
        const int left = level_left(row) + 7, width = f.w - level_left(row) - 6 - 14;
        const int readout = f.narrow ? 34 : 56;
        text(f.ctx, f.x + left - 3, f.y + top + 13, width - readout, &tk_font_12, kTitle, row.label);
        text(f.ctx, f.x + left + width - readout, f.y + top + 13, readout, &tk_font_12, kSub, row.text, Align::Right);
        f.bar(left, top + step - 17, width, 6, muted ? 0 : row.value, ink);
        if (!locked) {
            disc(f.ctx, f.x + left + width * LV_CLAMP(0, muted ? 0 : row.value, 100) / 100.0f,
                 f.y + top + step - 14, 6, kTitle);
        }
    }
}

void list_card(const Frame &f, const DockBoardCard &c, uint32_t tone)
{
    f.context(c.label, f.w - (f.narrow ? 36 : 50));
    f.symbol(Icon::Agents, f.w - 28, 4, 20, tone);
    text(f.ctx, f.x + 10, f.y + 39, f.w - 20, &tk_font_18, kTitle, c.value);
    if (f.low) {
        text(f.ctx, f.x + 10, f.y + 59, f.w - 20, &tk_font_12, kSub, c.sub);
        return;
    }
    const int fits = LV_MIN(static_cast<int>(c.row_count), (f.h - 50) / 19);
    for (int i = 0; i < fits; ++i) {
        const int base = 62 + i * 19;
        disc(f.ctx, f.x + 14, f.y + base - 4, 3, tone);
        const int state = f.narrow ? 0 : 76;
        text(f.ctx, f.x + 24, f.y + base, f.w - 34 - state, &tk_font_12, kTitle, c.rows[i].label);
        if (state) text(f.ctx, f.x + f.w - state - 8, f.y + base, state, &tk_font_12, kSub, c.rows[i].text,
                        Align::Right);
    }
    if (!fits) text(f.ctx, f.x + 10, f.y + 60, f.w - 20, &tk_font_12, kSub, c.sub);
}

/// Linha com nome, porcentagem e barra, usada nas cotas e nos medidores estreitos.
void share_row(const Frame &f, int top, const char *name, int value, int thick, uint32_t tone)
{
    char share[8];
    std::snprintf(share, sizeof(share), "%d%%", value);
    text(f.ctx, f.x + 10, f.y + top + 10, f.w - 60, &tk_font_12, kTitle, name);
    text(f.ctx, f.x + f.w - 50, f.y + top + 10, 40, &tk_font_12, kSub, share, Align::Right);
    f.bar(10, top + 14, f.w - 20, thick, value, tone);
}

void quotas_card(const Frame &f, const DockBoardCard &c)
{
    static const uint32_t tones[] = {kViolet, kMint, kCoral};
    f.context(c.label, f.w - 20);
    const int count = LV_MIN(static_cast<int>(c.row_count), 3);
    if (!count) {
        text(f.ctx, f.x + 10, f.y + 42, f.w - 20, &tk_font_14, kSub, "Sem cotas");
        return;
    }
    if (f.narrow) {
        const int step = f.low ? 22 : LV_MIN(34, (f.h - 28) / count);
        const int fits = f.low ? LV_MIN(count, 2) : count;
        for (int i = 0; i < fits; ++i) share_row(f, 23 + i * step, c.rows[i].label, c.rows[i].value, 4, tones[i]);
        return;
    }
    if (!f.low) text(f.ctx, f.x + f.w - 90, f.y + 17, 80, &tk_font_12, kSub, c.sub, Align::Right);
    const int column = (f.w - 12) / count;
    const int radius = f.low ? 18 : LV_MIN(LV_MIN(column / 2 - 8, (f.h - 72) / 2), 44);
    const int cy = f.low ? 40 : 28 + radius + (f.h - 72 - 2 * radius) / 2;
    for (int i = 0; i < count; ++i) {
        const int cx = 6 + column * i + column / 2;
        char share[8];
        std::snprintf(share, sizeof(share), "%d%%", c.rows[i].value);
        f.ring(cx, cy, radius, f.low ? 4 : 6, c.rows[i].value, tones[i]);
        text(f.ctx, f.x + cx - radius, f.y + cy + 5, radius * 2, radius > 26 ? &tk_font_18 : &tk_font_12, kTitle,
             share, Align::Center);
        const int under = f.low ? 68 : cy + radius + 17;
        text(f.ctx, f.x + cx - column / 2 + 2, f.y + under, column - 4, &tk_font_12, kTitle, c.rows[i].label,
             Align::Center);
        if (!f.low) {
            text(f.ctx, f.x + cx - column / 2 + 2, f.y + under + 15, column - 4, &tk_font_12, kSub, c.rows[i].text,
                 Align::Center);
        }
    }
}

void meters_card(const Frame &f, const DockBoardCard &c)
{
    static const uint32_t tones[] = {kViolet, kMint, kBlue, kLeaf, kSolar};
    f.context(c.label, f.w - 20);
    if (f.narrow) {
        const int fits = f.low ? 2 : LV_MIN(static_cast<int>(c.row_count), (f.h - 26) / 24);
        for (int i = 0; i < fits && i < c.row_count; ++i) {
            share_row(f, 22 + i * (f.low ? 23 : 24), c.rows[i].label, c.rows[i].value, 4, tones[i % 5]);
        }
        return;
    }
    const int fits = LV_MIN(static_cast<int>(c.row_count), f.low ? 2 : 5);
    const int step = f.low ? 22 : (f.h - 30) / LV_MAX(fits, 1);
    for (int i = 0; i < fits; ++i) {
        const int middle = 26 + i * step + step / 2;
        char share[8];
        std::snprintf(share, sizeof(share), "%d%%", c.rows[i].value);
        text(f.ctx, f.x + 10, f.y + middle + 4, 46, &tk_font_12, kTitle, c.rows[i].label);
        const int thick = f.h > 160 ? 9 : 7;
        f.bar(60, middle - thick / 2, f.w - 112, thick, c.rows[i].value, tones[i % 5]);
        text(f.ctx, f.x + f.w - 48, f.y + middle + 4, 38, &tk_font_12, kSub, share, Align::Right);
    }
}

void calendar_card(const Frame &f, const DockBoardCard &c, uint32_t tone)
{
    if (!c.row_count) {
        f.context(c.label, f.w - 20);
        return;
    }
    // Com a semana na segunda, a primeira coluna anda um dia.
    const int shift = c.rows[0].flags & 1;
    const int first = (std::atoi(c.rows[0].label) + 6 * shift) % 7;
    const int today = c.rows[0].value;
    const int days = std::atoi(c.rows[0].text);
    char day[8];
    std::snprintf(day, sizeof(day), "%d", today);
    if (f.low && f.narrow) {
        f.context(c.sub, f.w - 16);
        headline(f.ctx, f.x + 8, f.y + 48, f.w - 16, 28, day);
        text(f.ctx, f.x + 8, f.y + 64, f.w - 16, &tk_font_12, tone, c.value);
    } else if (f.low) {
        const int used = headline(f.ctx, f.x + 14, f.y + 52, 80, 44, day);
        const int left = 14 + used + 14;
        text(f.ctx, f.x + left, f.y + 32, f.w - left - 10, &tk_font_18, kTitle, c.sub);
        text(f.ctx, f.x + left, f.y + 52, f.w - left - 10, &tk_font_12, tone, c.value);
    } else if (f.narrow) {
        f.context(c.sub, f.w - 16);
        headline(f.ctx, f.x + 8, f.y + f.h / 2 + 26, f.w - 16, 68, day, Align::Center);
        text(f.ctx, f.x + 8, f.y + f.h - 14, f.w - 16, &tk_font_12, tone, c.value, Align::Center);
    } else {
        static const char *const initials[] = {"D", "S", "T", "Q", "Q", "S", "S"};
        text(f.ctx, f.x + 10, f.y + 18, f.w - 90, &tk_font_14, kTitle, c.value);
        text(f.ctx, f.x + f.w - 80, f.y + 18, 70, &tk_font_12, tone, c.sub, Align::Right);
        const int column = (f.w - 16) / 7;
        const int left = (f.w - column * 7) / 2;
        const int rows = (first + days + 6) / 7;
        const int row_h = (f.h - 40) / rows;
        for (int i = 0; i < 7; ++i) {
            text(f.ctx, f.x + left + i * column, f.y + 34, column, &tk_font_12, kContext, initials[(i + shift) % 7], Align::Center);
        }
        for (int d = 1; d <= days; ++d) {
            const int slot = first + d - 1;
            const int cx = left + (slot % 7) * column, cy = 38 + (slot / 7) * row_h + row_h / 2;
            char number[12];
            std::snprintf(number, sizeof(number), "%d", d);
            if (d == today) {
                box(f.ctx, f.x + cx + column / 2 - 11, f.y + cy - LV_MIN(9, row_h / 2),
                    f.x + cx + column / 2 + 11, f.y + cy + LV_MIN(9, row_h / 2), 6, tone);
            }
            text(f.ctx, f.x + cx, f.y + cy + 4, column, &tk_font_12, d == today ? kDark : kTitle, number,
                 Align::Center);
        }
    }
}

void forecast_card(const Frame &f, const DockBoardCard &c, uint32_t tone)
{
    f.context(c.label, f.w - 20);
    const int rows = c.row_count;
    if (!rows) {
        text(f.ctx, f.x + 10, f.y + 42, f.w - 20, &tk_font_14, kSub, "Sem previsão");
        return;
    }
    char temp[12];
    if (f.narrow && !f.low) {
        const int fits = LV_MIN(rows, (f.h - 26) / 30);
        const int step = (f.h - 26) / fits;
        for (int i = 0; i < fits; ++i) {
            const int middle = 24 + i * step + step / 2;
            std::snprintf(temp, sizeof(temp), "%d°", c.rows[i].value);
            text(f.ctx, f.x + 8, f.y + middle + 4, 40, &tk_font_12, kSub, c.rows[i].label);
            icon(f.ctx, icon_of(c.rows[i].text), f.x + 46, f.y + middle - 12, 24, c, tone);
            text(f.ctx, f.x + 70, f.y + middle + 5, f.w - 78, &tk_font_14, kTitle, temp, Align::Right);
        }
        f.animate(44, 22, 28, f.h - 26);
        return;
    }
    if (!f.low) text(f.ctx, f.x + 10, f.y + 38, f.w - 20, &tk_font_14, kTitle, c.value);
    const int columns = LV_MIN(rows, (f.w - 12) / 42);
    const int column = (f.w - 12) / columns;
    const int size = f.low ? 22 : LV_MIN(column - 8, f.h > 160 ? 56 : 40);
    const int top = f.low ? 31 : 44 + (f.h - 44 - (size + 38)) / 2 + 14;
    for (int i = 0; i < columns; ++i) {
        const int left = 6 + i * column;
        std::snprintf(temp, sizeof(temp), "%d°", c.rows[i].value);
        text(f.ctx, f.x + left, f.y + top - 2, column, &tk_font_12, kSub, c.rows[i].label, Align::Center);
        icon(f.ctx, icon_of(c.rows[i].text), f.x + left + (column - size) / 2, f.y + top, size, c, tone);
        text(f.ctx, f.x + left, f.y + top + size + (f.low ? 13 : 20), column, f.low ? &tk_font_14 : &tk_font_18,
             kTitle, temp, Align::Center);
    }
    f.animate(6, top, f.w - 12, size);
}

void info_card(const Frame &f, const DockBoardCard &c, Icon kind, uint32_t tone)
{
    if (f.low && f.narrow) {
        f.context(c.label, f.w - 36);
        f.symbol(kind, f.w - 28, 4, 20, tone);
        text2(f.ctx, f.x + 8, f.y + 36, f.w - 16, 15, &tk_font_14, kTitle, c.value);
        text(f.ctx, f.x + 8, f.y + 65, f.w - 16, &tk_font_12, kSub, c.sub);
    } else if (f.low) {
        f.symbol(kind, 10, 12, 48, tone);
        const int left = 70, room = f.w - left - 10;
        f.context(c.label, room, left);
        text(f.ctx, f.x + left, f.y + 40, room, &tk_font_18, kTitle, c.value);
        text(f.ctx, f.x + left, f.y + 59, room, &tk_font_12, kSub, c.sub);
    } else {
        f.context(c.label, f.w - 20);
        const int side = LV_MIN(f.w - 40, f.h - 96);
        f.symbol(kind, f.narrow ? (f.w - side) / 2 : f.w - side - 12, 24, side, tone);
        const int lines = text2(f.ctx, f.x + 10, f.y + f.h - 46, f.w - 20, 18,
                                f.narrow ? &tk_font_14 : &tk_font_18, kTitle, c.value);
        text(f.ctx, f.x + 10, f.y + f.h - 46 + lines * 18, f.w - 20, &tk_font_12, kSub, c.sub);
    }
}

/// Foto no cartão inteiro, com a legenda embaixo. Sem imagem, o cartão mostra o aviso enviado pelo PC.
void photo_card(const Frame &f, const DockBoardCard &c, Icon kind, uint32_t tone)
{
    const int w = f.w - 2, h = f.h - 2;
    // Na troca de foto, a anterior fica na tela até a nova chegar.
    const bool ready = picture(*f.tile, w, h) ||
                       (c.art && f.tile->picture && f.tile->picture_w == w && f.tile->picture_h == h);
    if (!ready) {
        info_card(f, c, kind, tone);
        return;
    }
    const lv_area_t area = {static_cast<lv_coord_t>(f.x + 1), static_cast<lv_coord_t>(f.y + 1),
                            static_cast<lv_coord_t>(f.x + w), static_cast<lv_coord_t>(f.y + h)};
    paint_picture(f, area, 13);
    if (!c.value[0]) return;
    box(f.ctx, f.x + 1, f.y + f.h - 27, f.x + f.w - 1, f.y + f.h - 1, 13, 0x000000, LV_OPA_60);
    text(f.ctx, f.x + 10, f.y + f.h - 9, f.w - 20, &tk_font_12, kTitle, c.value);
}

void draw_card(lv_event_t *event)
{
    lv_obj_t *obj = lv_event_get_target(event);
    Tile &tile = board.tiles[reinterpret_cast<intptr_t>(lv_event_get_user_data(event))];
    const DockBoardCard &c = tile.data;
    lv_area_t a;
    lv_obj_get_coords(obj, &a);
    const Frame f{a.x1, a.y1, lv_area_get_width(&a), lv_area_get_height(&a), c.h == 1, c.w == 1, &tile,
                  lv_event_get_draw_ctx(event)};
    tile.moving = {0, 0, -1, -1};

    lv_draw_rect_dsc_t frame;
    lv_draw_rect_dsc_init(&frame);
    frame.bg_color = lv_color_hex(kCardBg);
    frame.border_color = lv_color_hex(kCardLine);
    frame.border_width = 1;
    frame.radius = 14;
    lv_draw_rect(f.ctx, &frame, &a);

    const Icon kind = icon_of(c.icon);
    const uint32_t tone = tone_of(c, kind);
    Controls controls;
    layout(c, f.w, f.h, controls);
    auto is = [&](const char *name) { return std::strcmp(c.kind, name) == 0; };
    if (is("media")) media_card(f, c, tone, controls);
    else if (is("photo")) photo_card(f, c, kind, tone);
    else if (is("time")) time_card(f, c, tone);
    else if (is("weather")) weather_card(f, c, kind, tone);
    else if (is("chart")) chart_card(f, c, tone);
    else if (is("volume")) volume_card(f, c, kind, tone, controls);
    else if (is("timer")) timer_card(f, c, tone, controls);
    else if (is("keys")) keys_card(f, c, controls);
    else if (is("levels")) levels_card(f, c, tone);
    else if (is("list")) list_card(f, c, tone);
    else if (is("quotas")) quotas_card(f, c);
    else if (is("meters")) meters_card(f, c);
    else if (is("calendar")) calendar_card(f, c, tone);
    else if (is("forecast")) forecast_card(f, c, tone);
    else info_card(f, c, kind, tone);
    // Brilho no botão que está sob o dedo.
    if (tile.pressed >= 0 && tile.pressed < controls.count && controls.zone[tile.pressed].act != Act::Slider &&
        controls.zone[tile.pressed].act != Act::Level) {
        const Zone &z = controls.zone[tile.pressed];
        box(f.ctx, f.x + z.x, f.y + z.y, f.x + z.x + z.w, f.y + z.y + z.h, 12, 0xFFFFFF, LV_OPA_20);
    }
}

// ---------------------------------------------------------------- Toque

/// Marca o campo como mudado pelo toque, para o próximo envio do PC não desfazer a resposta na tela.
void hold(Tile &tile, uint8_t what)
{
    tile.holding |= what;
    tile.held_at = lv_tick_get();
}

/// Atualiza o texto e o desenho do volume depois de arrastar ou silenciar.
void show_level(DockBoardCard &c)
{
    if (std::strcmp(c.kind, "volume") != 0) return;
    if (c.muted) std::snprintf(c.value, sizeof(c.value), "Mudo");
    else std::snprintf(c.value, sizeof(c.value), "%d%%", static_cast<int>(c.percent));
    std::snprintf(c.icon, sizeof(c.icon), "%s", c.muted ? "mute" : "volume");
}

/// Texto da linha de barra depois de mexer: só as leituras em porcentagem acompanham o dedo.
void show_row(DockRow &row)
{
    const size_t length = std::strlen(row.text);
    if (row.flags & 2) std::snprintf(row.text, sizeof(row.text), "Mudo");
    else if (length && row.text[length - 1] == '%') std::snprintf(row.text, sizeof(row.text), "%d%%", int(row.value));
}

/// Arraste de uma barra: a tela segue o dedo na hora; o PC recebe no máximo ~8 valores por segundo.
/// No cartão de volume a barra é o próprio cartão; nos cartões de barras ela é a linha `z.index`.
void drag(Tile &tile, const Zone &z, int x, bool last)
{
    const int width = LV_MAX(1, z.w - 14);
    const int level = LV_CLAMP(0, (x - z.x - 7) * 100 / width, 100);
    const bool rows = z.act == Act::Level;
    if (rows) {
        DockRow &row = tile.data.rows[z.index];
        row.value = static_cast<int16_t>(level);
        show_row(row);
    } else {
        tile.data.percent = static_cast<int8_t>(level);
        tile.shown = static_cast<float>(level);
        show_level(tile.data);
    }
    hold(tile, kHoldLevel);
    lv_obj_invalidate(tile.root);
    if (level == tile.sent || (!last && lv_tick_elaps(tile.sent_at) < 120)) return;
    char json[64];
    if (rows) {
        std::snprintf(json, sizeof(json), "{\"a\":\"lvl\",\"p\":%u,\"c\":%u,\"r\":%u,\"k\":%u,\"v\":%d}",
                      unsigned(board.page_index), unsigned(tile.data.col), unsigned(tile.data.row), unsigned(z.index),
                      level);
    } else {
        std::snprintf(json, sizeof(json), "{\"a\":\"vol\",\"v\":%d}", level);
    }
    if (dock_send_board_action(json)) tile.sent = static_cast<int8_t>(level);
    tile.sent_at = lv_tick_get();
}

/// Envia a ação do botão e já mostra o resultado esperado.
void fire(Tile &tile, const Zone &z)
{
    DockBoardCard &c = tile.data;
    char json[64];
    switch (z.act) {
    case Act::Prev: dock_send_board_action("{\"a\":\"prev\"}"); break;
    case Act::Next: dock_send_board_action("{\"a\":\"next\"}"); break;
    case Act::Play:
        if (dock_send_board_action("{\"a\":\"play\"}")) {
            c.live = !c.live;
            std::snprintf(c.icon, sizeof(c.icon), "%s", c.live ? "eq" : "note");
            hold(tile, kHoldLive);
        }
        break;
    case Act::Mute:
        if (dock_send_board_action("{\"a\":\"mute\"}")) {
            c.muted = !c.muted;
            hold(tile, kHoldMute);
            show_level(c);
        }
        break;
    case Act::LevelMute:
        std::snprintf(json, sizeof(json), "{\"a\":\"lvm\",\"p\":%u,\"c\":%u,\"r\":%u,\"k\":%u}",
                      unsigned(board.page_index), unsigned(c.col), unsigned(c.row), unsigned(z.index));
        if (dock_send_board_action(json)) {
            c.rows[z.index].flags ^= 2;
            show_row(c.rows[z.index]);
            hold(tile, kHoldMute);
            lv_obj_invalidate(tile.root);
        }
        break;
    case Act::Focus: dock_send_board_action("{\"a\":\"focus\"}"); break;
    case Act::Reset: dock_send_board_action("{\"a\":\"focus_reset\"}"); break;
    case Act::Key:
        std::snprintf(json, sizeof(json), "{\"a\":\"key\",\"p\":%u,\"c\":%u,\"r\":%u,\"k\":%u}",
                      unsigned(board.page_index), unsigned(c.col), unsigned(c.row), unsigned(z.index));
        dock_send_board_action(json);
        break;
    default: break;
    }
}

/// Arrasto de lado pela tela: acompanha o dedo e, ao soltar, diz se foi um gesto de troca de página.
struct Swipe {
    bool tracking{};         ///< O toque começou num lugar que aceita o gesto (fora de barras deslizantes).
    lv_point_t start{}, last{};
    uint32_t sent_at{};      ///< Instante do último gesto enviado, para não repetir no mesmo arrasto.
    bool sent_once{};
};
Swipe swipe;
constexpr int kSwipeMinX = 56;       ///< Deslocamento lateral mínimo, em pixels.
constexpr uint32_t kSwipeGapMs = 350; ///< Intervalo mínimo entre dois gestos.

/// Acompanha um toque e, ao soltar, envia "página seguinte/anterior" ao PC quando foi um arrasto lateral.
/// @param code Evento do LVGL (PRESSED, PRESSING, RELEASED ou PRESS_LOST).
/// @param allowed No início do toque: falso quando o dedo caiu numa barra deslizante, que só ajusta o valor.
/// @return Verdadeiro quando o toque foi um gesto de página (o botão sob o dedo não deve disparar).
bool swipe_track(lv_event_code_t code, bool allowed)
{
    if (code == LV_EVENT_PRESS_LOST) {
        swipe.tracking = false;
        return false;
    }
    lv_indev_t *indev = lv_indev_get_act();
    if (indev && (code == LV_EVENT_PRESSED || code == LV_EVENT_PRESSING)) {
        lv_indev_get_point(indev, &swipe.last);  // o último ponto com o dedo na tela; ao soltar alguns toques zeram
    }
    if (code == LV_EVENT_PRESSED) {
        swipe.start = swipe.last;
        swipe.tracking = allowed;
        return false;
    }
    if (code != LV_EVENT_RELEASED || !swipe.tracking) return false;
    swipe.tracking = false;
    const int dx = swipe.last.x - swipe.start.x, dy = swipe.last.y - swipe.start.y;
    if (std::abs(dx) < kSwipeMinX || std::abs(dx) < 2 * std::abs(dy)) return false;
    if (board.page_count < 2) return true;  // uma página só: o arrasto não faz nada, mas também não aperta botão
    if (swipe.sent_once && lv_tick_elaps(swipe.sent_at) < kSwipeGapMs) return true;
    swipe.sent_once = true;
    swipe.sent_at = lv_tick_get();
    // Dedo para a esquerda leva à página seguinte, como no celular.
    dock_send_board_action(dx < 0 ? "{\"a\":\"page_next\"}" : "{\"a\":\"page_prev\"}");
    return true;
}

/// Toques fora de qualquer botão (vãos entre cartões, cartões só de leitura): só o gesto de página.
void touch_area(lv_event_t *event)
{
    swipe_track(lv_event_get_code(event), true);
}

void touch_card(lv_event_t *event)
{
    Tile &tile = board.tiles[reinterpret_cast<intptr_t>(lv_event_get_user_data(event))];
    const lv_event_code_t code = lv_event_get_code(event);
    if (code == LV_EVENT_PRESS_LOST) {
        swipe_track(code, false);
        tile.pressed = -1;
        lv_obj_invalidate(tile.root);
        return;
    }
    if (code != LV_EVENT_PRESSED && code != LV_EVENT_PRESSING && code != LV_EVENT_RELEASED) return;
    lv_indev_t *indev = lv_indev_get_act();
    if (!indev) return;
    lv_point_t point;
    lv_indev_get_point(indev, &point);
    lv_area_t at;
    lv_obj_get_coords(tile.root, &at);
    const int x = point.x - at.x1, y = point.y - at.y1;
    Controls controls;
    layout(tile.data, lv_area_get_width(&at), lv_area_get_height(&at), controls);
    auto inside = [&](const Zone &z) { return x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h; };

    if (code == LV_EVENT_PRESSED) {
        tile.pressed = -1;
        for (int i = 0; i < controls.count; ++i) {
            if (inside(controls.zone[i])) tile.pressed = static_cast<int8_t>(i);
        }
        tile.sent = -1;
        const bool on_slider = tile.pressed >= 0 && (controls.zone[tile.pressed].act == Act::Slider ||
                                                     controls.zone[tile.pressed].act == Act::Level);
        swipe_track(code, !on_slider);
        if (on_slider) drag(tile, controls.zone[tile.pressed], x, false);
        lv_obj_invalidate(tile.root);
        return;
    }
    if (code == LV_EVENT_PRESSING) swipe_track(code, false);
    // Arrasto lateral troca de página e cancela o botão que estava sob o dedo.
    if (code == LV_EVENT_RELEASED && swipe_track(code, false)) {
        tile.pressed = -1;
        lv_obj_invalidate(tile.root);
        return;
    }
    if (tile.pressed < 0 || tile.pressed >= controls.count) return;
    const Zone z = controls.zone[tile.pressed];
    if (z.act == Act::Slider || z.act == Act::Level) {
        drag(tile, z, x, code == LV_EVENT_RELEASED);
    } else if (code == LV_EVENT_RELEASED && inside(z)) {
        fire(tile, z);
    }
    if (code == LV_EVENT_RELEASED) {
        tile.pressed = -1;
        lv_obj_invalidate(tile.root);
    }
}

/// Indica se o trecho marcado no último desenho precisa ser repintado a cada quadro.
bool moves(const Tile &tile)
{
    switch (icon_of(tile.data.icon)) {
    case Icon::Dot: case Icon::Note: case Icon::Mute: case Icon::Library:
        return tile.data.row_count > 0 && std::strcmp(tile.data.kind, "forecast") == 0;
    case Icon::Cpu: case Icon::Gpu: case Icon::Ram: case Icon::Battery: case Icon::Net:
        return false;
    case Icon::Focus: case Icon::Agents: case Icon::Game: case Icon::Eq:
        return tile.data.live;
    default:
        return true;
    }
}

void draw_head(lv_event_t *event)
{
    lv_obj_t *obj = lv_event_get_target(event);
    lv_draw_ctx_t *ctx = lv_event_get_draw_ctx(event);
    lv_area_t a;
    lv_obj_get_coords(obj, &a);
    const DockBoardCard none{};
    icon(ctx, board.head_icon, static_cast<float>(a.x1), static_cast<float>(a.y1), 20.0f, none, kGold);
}

void draw_dots(lv_event_t *event)
{
    lv_obj_t *obj = lv_event_get_target(event);
    lv_draw_ctx_t *ctx = lv_event_get_draw_ctx(event);
    lv_area_t a;
    lv_obj_get_coords(obj, &a);
    const int count = LV_MIN(board.page_count, static_cast<uint8_t>(12));
    const float start = (a.x1 + a.x2) / 2.0f - (count - 1) * 6.0f;
    for (int i = 0; count > 1 && i < count; ++i) {
        disc(ctx, start + i * 12.0f, (a.y1 + a.y2) / 2.0f, 3, i == board.page_index ? kGold : 0x3A4250);
    }
}

void invalidate(const Tile &tile, const lv_area_t &part)
{
    if (part.x2 < part.x1) return;
    lv_area_t at;
    lv_obj_get_coords(tile.root, &at);
    const lv_area_t area = {static_cast<lv_coord_t>(at.x1 + part.x1), static_cast<lv_coord_t>(at.y1 + part.y1),
                            static_cast<lv_coord_t>(at.x1 + part.x2), static_cast<lv_coord_t>(at.y1 + part.y2)};
    lv_obj_invalidate_area(tile.root, &area);
}

/// Copia a capa nova, se chegou outra, e repinta os cartões de mídia e de foto.
void refresh_cover()
{
    if (!cover_pixels) {
        cover_pixels = static_cast<uint16_t *>(
            heap_caps_malloc(kDockCoverEdge * kDockCoverEdge * sizeof(uint16_t), MALLOC_CAP_SPIRAM));
        if (!cover_pixels) return;
    }
    if (!latest_dock_cover(cover_version, cover_id, cover_pixels)) return;
    for (int i = 0; i < board.count; ++i) {
        Tile &t = board.tiles[i];
        if (std::strcmp(t.data.kind, "media") != 0 && std::strcmp(t.data.kind, "photo") != 0) continue;
        t.picture_id = 0;
        lv_obj_invalidate(t.root);
    }
}

/// Avança as animações; só trabalha enquanto a grade está na tela.
void animate_board(lv_timer_t *timer)
{
    (void)timer;
    if (!lv_obj_is_visible(board.area)) return;
    refresh_cover();
    for (int i = 0; i < board.count; ++i) {
        Tile &t = board.tiles[i];
        const float target = t.data.percent >= 0 ? static_cast<float>(t.data.percent) : t.shown;
        if (fabsf(target - t.shown) > 0.4f) {
            t.shown += (target - t.shown) * 0.3f;
            lv_obj_invalidate(t.root);
        } else if (moves(t)) {
            invalidate(t, t.moving);
        }
    }
}

void create_tile(int index, const DockBoardCard &card)
{
    Tile &t = board.tiles[index];
    t.data = card;
    t.shown = card.percent >= 0 ? static_cast<float>(card.percent) : 0.0f;
    t.moving = {0, 0, -1, -1};
    t.root = lv_obj_create(board.area);
    lv_obj_remove_style_all(t.root);
    lv_obj_clear_flag(t.root, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_clear_flag(t.root, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_set_pos(t.root, 11 + card.col * kStepX, card.row * kStepY);
    lv_obj_set_size(t.root, card.w * kStepX - 6, card.h * kStepY - 5);
    lv_obj_add_event_cb(t.root, draw_card, LV_EVENT_DRAW_MAIN, reinterpret_cast<void *>(static_cast<intptr_t>(index)));
    lv_obj_add_event_cb(t.root, touch_card, LV_EVENT_ALL, reinterpret_cast<void *>(static_cast<intptr_t>(index)));
    // Arrastar o volume não pode rolar a tela nem virar gesto do aparelho.
    lv_obj_clear_flag(t.root, LV_OBJ_FLAG_SCROLL_CHAIN);
    lv_obj_clear_flag(t.root, LV_OBJ_FLAG_GESTURE_BUBBLE);
}

/// Só cartões com botão reagem ao toque.
void arm(Tile &t)
{
    Controls controls;
    layout(t.data, t.data.w * kStepX - 6, t.data.h * kStepY - 5, controls);
    if (controls.count) lv_obj_add_flag(t.root, LV_OBJ_FLAG_CLICKABLE);
    else lv_obj_clear_flag(t.root, LV_OBJ_FLAG_CLICKABLE);
}

void clear_tiles()
{
    for (auto &t : board.tiles) {
        if (t.root) lv_obj_del(t.root);
        if (t.picture) heap_caps_free(t.picture);
        t = Tile{};
    }
    board.count = 0;
}

bool same_place(const DockBoardCard &a, const DockBoardCard &b)
{
    return a.col == b.col && a.row == b.row && a.w == b.w && a.h == b.h && std::strcmp(a.kind, b.kind) == 0;
}

}  // namespace

void deck_board_build(lv_obj_t *parent)
{
    board.area = lv_obj_create(parent);
    lv_obj_remove_style_all(board.area);
    // Clicável só para receber o arrasto de página nos vãos e nos cartões que não têm botão.
    lv_obj_add_flag(board.area, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_clear_flag(board.area, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_clear_flag(board.area, LV_OBJ_FLAG_GESTURE_BUBBLE);
    lv_obj_add_event_cb(board.area, touch_area, LV_EVENT_ALL, nullptr);
    lv_obj_set_pos(board.area, 0, kAreaY);
    lv_obj_set_size(board.area, 480, kAreaH);
    lv_obj_add_flag(board.area, LV_OBJ_FLAG_HIDDEN);

    board.dots = lv_obj_create(parent);
    lv_obj_remove_style_all(board.dots);
    lv_obj_clear_flag(board.dots, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_pos(board.dots, 180, 14);
    lv_obj_set_size(board.dots, 150, 12);
    lv_obj_add_event_cb(board.dots, draw_dots, LV_EVENT_DRAW_MAIN, nullptr);
    lv_obj_add_flag(board.dots, LV_OBJ_FLAG_HIDDEN);

    board.head = lv_obj_create(parent);
    lv_obj_remove_style_all(board.head);
    lv_obj_clear_flag(board.head, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_pos(board.head, 14, 12);
    lv_obj_set_size(board.head, 20, 20);
    lv_obj_add_event_cb(board.head, draw_head, LV_EVENT_DRAW_MAIN, nullptr);
    lv_obj_add_flag(board.head, LV_OBJ_FLAG_HIDDEN);

    lv_timer_create(animate_board, 80, nullptr);
}

void deck_board_show(const DockSnapshot &snap)
{
    const int count = LV_MIN(static_cast<int>(snap.board_count), kMaxTiles);
    bool same = count == board.count;
    for (int i = 0; same && i < count; ++i) same = same_place(board.tiles[i].data, snap.board[i]);
    if (!same) {
        clear_tiles();
        for (int i = 0; i < count; ++i) {
            create_tile(i, snap.board[i]);
            arm(board.tiles[i]);
        }
        board.count = count;
    } else {
        // Mesma disposição: troca só o conteúdo, sem recriar, para as animações não reiniciarem.
        for (int i = 0; i < count; ++i) {
            Tile &t = board.tiles[i];
            DockBoardCard next = snap.board[i];
            // O que o usuário acabou de tocar vale por um instante, até o PC devolver o estado novo.
            if (t.holding && lv_tick_elaps(t.held_at) < kHoldMs) {
                if (t.holding & kHoldLevel) next.percent = t.data.percent;
                if (t.holding & kHoldMute) next.muted = t.data.muted;
                if (t.holding & kHoldLive) next.live = t.data.live;
                if (t.holding & kHoldLive) std::memcpy(next.icon, t.data.icon, sizeof(next.icon));
                // Cartão de barras: a linha mexida mantém o valor tocado, o resto segue o PC.
                if (std::strcmp(next.kind, "levels") == 0 && next.row_count == t.data.row_count) {
                    std::memcpy(next.rows, t.data.rows, sizeof(next.rows));
                }
                show_level(next);
            } else {
                t.holding = 0;
            }
            if (std::memcmp(&t.data, &next, sizeof(DockBoardCard)) == 0) continue;
            t.data = next;
            arm(t);
            lv_obj_invalidate(t.root);
        }
    }
    lv_obj_clear_flag(board.area, LV_OBJ_FLAG_HIDDEN);
    refresh_cover();
    if (board.page_index != snap.page_index || board.page_count != snap.page_count) {
        board.page_index = snap.page_index;
        board.page_count = snap.page_count;
        lv_obj_invalidate(board.dots);
    }
    lv_obj_clear_flag(board.dots, LV_OBJ_FLAG_HIDDEN);
    // Ícone da página: só aparece quando o nome do ícone é conhecido.
    const Icon wanted = snap.page_icon[0] ? icon_of(snap.page_icon) : Icon::Dot;
    board.head_shown = wanted != Icon::Dot;
    if (board.head_shown) {
        if (board.head_icon != wanted) {
            board.head_icon = wanted;
            lv_obj_invalidate(board.head);
        }
        lv_obj_clear_flag(board.head, LV_OBJ_FLAG_HIDDEN);
    } else {
        lv_obj_add_flag(board.head, LV_OBJ_FLAG_HIDDEN);
    }
}

void deck_board_hide()
{
    lv_obj_add_flag(board.area, LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(board.dots, LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(board.head, LV_OBJ_FLAG_HIDDEN);
    board.head_shown = false;
}

bool deck_board_head_icon_shown()
{
    return board.head_shown;
}
